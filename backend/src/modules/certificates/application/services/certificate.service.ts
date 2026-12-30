import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { PrismaService } from '../../../../shared/infrastructure/prisma/prisma.service';
import { MailService } from '../../../../shared/infrastructure/mail/mail.service';
import { StorageService } from '../../../../shared/infrastructure/storage/storage.service';
import * as crypto from 'crypto';
import * as QRCode from 'qrcode';
import {
  certificateEligibility,
  hasCohortEnded,
} from '../../../academic/domain/certificate-eligibility';
import {
  DEFAULT_CERTIFICATE_TEMPLATE,
  SettingsService,
} from '../../../settings/application/settings.service';
import type { CertificateTemplateSettings } from '../../../settings/domain/platform-settings.entity';
import { renderCertificatePdfBuffer } from './certificate-pdf.renderer';

@Injectable()
export class CertificateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
    private readonly settingsService: SettingsService,
    @Optional() private readonly storageService?: StorageService,
  ) {}

  async isAutoIssueEnabled(): Promise<boolean> {
    const template = await this.getTemplate();
    return template.autoIssueEnabled === true;
  }

  /**
   * Genera un certificado manualmente por un Administrador, RRHH o Docente
   */
  async generateManualCertificate(
    enrollmentId: string,
    issuerId: string,
    type: 'COMPLETION' | 'GRADES' = 'COMPLETION',
    issuerRoles: string[] = [],
    options?: { force?: boolean; finalGrade?: number | null },
  ) {
    const enrollment = await this.prisma.enrollment.findUnique({
      where: { id: enrollmentId },
      include: {
        certificates: true,
        user: true,
        cohort: {
          include: { course: true, teachers: { select: { id: true } } },
        },
      },
    });

    if (!enrollment || enrollment.deletedAt || enrollment.cohort.deletedAt) {
      throw new NotFoundException('Matrícula no encontrada');
    }
    if (
      enrollment.certificates.some((certificate) => certificate.type === type)
    )
      throw new BadRequestException(
        'El estudiante ya cuenta con este tipo de certificado para este curso',
      );

    const isAdminOrHr = issuerRoles.some(
      (role) => role === 'ADMIN' || role === 'RRHH',
    );
    if (
      !isAdminOrHr &&
      issuerRoles.includes('DOCENTE') &&
      !enrollment.cohort.teachers.some((teacher) => teacher.id === issuerId)
    ) {
      throw new BadRequestException(
        'Solo el docente asignado a la cohorte puede emitir este certificado.',
      );
    }

    const canForce = Boolean(options?.force) && isAdminOrHr;
    const snapshot = await this.getAcademicSnapshot(enrollment.id);
    const template = await this.getTemplate();
    if (!canForce) {
      if (type === 'GRADES' && !snapshot.readyForGradesCertificate) {
        throw new BadRequestException(
          snapshot.reason || 'Aún no se pueden emitir las notas finales.',
        );
      }
      if (type === 'COMPLETION' && !snapshot.readyForCompletionCertificate) {
        throw new BadRequestException(
          snapshot.reason ||
            'El estudiante todavía no cumple los requisitos de finalización.',
        );
      }
    }

    const resolvedFinalGrade =
      canForce &&
      typeof options?.finalGrade === 'number' &&
      Number.isFinite(options.finalGrade)
        ? Math.round(options.finalGrade * 100) / 100
        : snapshot.finalGrade;

    const code = this.generateUniqueCode();
    const certificate = await this.prisma.$transaction(async (tx) => {
      if (type === 'COMPLETION' && enrollment.status === 'ACTIVE') {
        const updated = await tx.enrollment.updateMany({
          where: { id: enrollmentId, status: 'ACTIVE', deletedAt: null },
          data: { status: 'COMPLETED', completedAt: new Date() },
        });
        if (!updated.count) {
          throw new BadRequestException(
            'La matrícula cambió. Vuelve a revisar su estado.',
          );
        }
      }
      return tx.certificate.create({
        data: {
          code,
          enrollmentId,
          type,
          issuedBy: issuerId,
          finalGrade: resolvedFinalGrade,
          attendanceRate: snapshot.attendanceRate,
          templateVersion: template.version,
        },
      });
    });

    // Enviar email al alumno
    this.mailService
      .sendCertificateEmail(
        enrollment.user.email,
        enrollment.user.firstName,
        enrollment.cohort.course?.name || 'Curso',
        code,
      )
      .catch((e) => console.error(e));

    return certificate;
  }

  /**
   * Genera un certificado automáticamente si cumple los requisitos
   */
  async generateAutoCertificate(enrollmentId: string, studentId?: string) {
    const enrollment = await this.prisma.enrollment.findUnique({
      where: { id: enrollmentId },
      include: {
        certificates: true,
        user: true,
        cohort: {
          include: { course: true, teachers: { select: { id: true } } },
        },
      },
    });

    if (!enrollment || enrollment.deletedAt || enrollment.cohort.deletedAt) {
      throw new NotFoundException('Matrícula no encontrada');
    }
    if (studentId && enrollment.userId !== studentId) {
      throw new ForbiddenException(
        'No puedes emitir un certificado para una matrícula que no te pertenece',
      );
    }
    if (studentId && !(await this.isAutoIssueEnabled())) {
      throw new BadRequestException(
        'La emisión automática está desactivada. Los certificados son emitidos manualmente por la administración.',
      );
    }
    const existing = enrollment.certificates.find(
      (certificate) => certificate.type === 'COMPLETION',
    );
    if (existing) return existing; // Ya lo tiene

    if (enrollment.status !== 'COMPLETED') {
      throw new BadRequestException('La matrícula todavía no está completada.');
    }
    const snapshot = await this.getAcademicSnapshot(enrollment.id);
    const template = await this.getTemplate();
    if (!snapshot.readyForCompletionCertificate) {
      throw new BadRequestException(
        snapshot.reason ||
          'El estudiante todavía no cumple los requisitos de finalización.',
      );
    }

    const code = this.generateUniqueCode();

    const certificate = await this.prisma.certificate.create({
      data: {
        code,
        enrollmentId,
        type: 'COMPLETION',
        issuedBy: null, // Automático
        finalGrade: snapshot.finalGrade,
        attendanceRate: snapshot.attendanceRate,
        templateVersion: template.version,
      },
    });

    // Enviar email al alumno
    this.mailService
      .sendCertificateEmail(
        enrollment.user.email,
        enrollment.user.firstName,
        enrollment.cohort.course?.name || 'Curso',
        code,
      )
      .catch((e) => console.error(e));

    return certificate;
  }

  private getPrimaryFrontendUrl(): string {
    const raw = process.env.FRONTEND_URL || 'http://localhost:3000';
    const origins = raw
      .split(',')
      .map((item) => item.trim().replace(/\/+$/, ''))
      .filter(Boolean);
    return (
      origins.find((origin) => origin.startsWith('https://')) ||
      origins[0] ||
      'http://localhost:3000'
    );
  }

  /**
   * Genera el buffer PDF del certificado con QR de verificación
   */
  async generateCertificatePdf(
    certificateCode: string,
    actor?: { id: string; roles?: string[] },
  ): Promise<Buffer> {
    const cert = await this.verifyCertificate(certificateCode, true);
    if (actor) {
      const roles = actor.roles ?? [];
      const isAdminOrHr = roles.includes('ADMIN') || roles.includes('RRHH');
      if (!isAdminOrHr) {
        const teachers =
          (cert.enrollment.cohort as { teachers?: Array<{ id: string }> })
            .teachers ?? [];
        const isAssignedTeacher =
          roles.includes('DOCENTE') &&
          teachers.some((teacher) => teacher.id === actor.id);
        if (!isAssignedTeacher && cert.enrollment.userId !== actor.id) {
          throw new ForbiddenException(
            'No tienes permisos para descargar este certificado',
          );
        }
      }
    }
    if (cert.revokedAt) {
      throw new BadRequestException('Este certificado fue revocado');
    }
    const template = await this.getTemplate();
    const frontendUrl = this.getPrimaryFrontendUrl();
    const verifyUrl = `${frontendUrl}/verify-certificate/${cert.code}`;
    const signatureImageBuffer = await this.loadSignatureImageBuffer(
      template.signatureImageUrl,
    );

    return renderCertificatePdfBuffer({
      code: cert.code,
      type: cert.type,
      issueDate: cert.issueDate,
      finalGrade: cert.finalGrade ?? null,
      attendanceRate: cert.attendanceRate ?? null,
      studentName: `${cert.enrollment.user.firstName} ${cert.enrollment.user.lastName}`,
      courseName: cert.enrollment.cohort.course?.name || 'Curso',
      cohortName: cert.enrollment.cohort.name,
      durationHours: cert.enrollment.cohort.course?.durationHours ?? null,
      verifyUrl,
      template,
      signatureImageBuffer,
    });
  }

  private async loadSignatureImageBuffer(
    reference?: string | null,
  ): Promise<Buffer | null> {
    const ref = reference?.trim();
    if (!ref || !ref.startsWith('storage://') || !this.storageService) {
      return null;
    }
    try {
      const target = await this.storageService.resolvePublicDownloadTarget(ref);
      let buffer: Buffer | null = null;
      if (target.kind === 'local') {
        buffer = await readFile(target.filePath);
      } else if (target.kind === 'stream') {
        const chunks: Buffer[] = [];
        let total = 0;
        const maxBytes = 3 * 1024 * 1024;
        for await (const chunk of target.body) {
          const part = Buffer.isBuffer(chunk)
            ? chunk
            : typeof chunk === 'string'
              ? Buffer.from(chunk)
              : Buffer.from(chunk as Uint8Array);
          total += part.length;
          if (total > maxBytes) return null;
          chunks.push(part);
        }
        buffer = Buffer.concat(chunks);
      }
      if (!buffer || buffer.length < 8) return null;
      const isPng =
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47;
      const isJpeg =
        buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
      return isPng || isJpeg ? buffer : null;
    } catch {
      return null;
    }
  }

  /**
   * Obtiene los certificados del estudiante actual
   */
  async getMyCertificates(studentId: string) {
    return this.prisma.certificate.findMany({
      where: {
        enrollment: {
          userId: studentId,
        },
      },
      include: {
        enrollment: {
          include: {
            cohort: {
              include: { course: true, teachers: { select: { id: true } } },
            },
          },
        },
      },
      orderBy: { issueDate: 'desc' },
      take: 100,
    });
  }

  /**
   * Verifica un certificado por su código único público
   */
  async verifyCertificate(code: string, includeRevoked = false) {
    const certificate = await this.prisma.certificate.findUnique({
      where: { code },
      include: {
        enrollment: {
          include: {
            user: { select: { firstName: true, lastName: true } },
            cohort: {
              include: { course: true, teachers: { select: { id: true } } },
            },
          },
        },
      },
    });

    if (!certificate || (!includeRevoked && certificate.revokedAt)) {
      throw new NotFoundException(
        'Certificado inválido, revocado o no encontrado',
      );
    }
    return certificate;
  }

  /** Genera el QR público para validar el certificado desde cualquier lector. */
  async generateVerificationQr(code: string): Promise<Buffer> {
    const certificate = await this.verifyCertificate(code);
    const frontendUrl = this.getPrimaryFrontendUrl();
    return QRCode.toBuffer(
      `${frontendUrl}/verify-certificate/${certificate.code}`,
      {
        margin: 2,
        width: 280,
        color: { dark: '#172033', light: '#ffffff' },
      },
    );
  }

  /**
   * Busca un certificado por su ID primario (para descarga PDF)
   */
  async verifyCertificateById(id: string) {
    const certificate = await this.prisma.certificate.findUnique({
      where: { id },
      include: {
        enrollment: {
          include: {
            user: { select: { firstName: true, lastName: true, email: true } },
            cohort: {
              include: { course: true, teachers: { select: { id: true } } },
            },
          },
        },
      },
    });

    if (!certificate) throw new NotFoundException('Certificado no encontrado');
    return certificate;
  }

  /**
   * Lista todos los certificados (para administrador)
   */
  async getAllCertificates() {
    return this.prisma.certificate.findMany({
      include: {
        enrollment: {
          include: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
            cohort: {
              include: {
                course: { select: { id: true, name: true, code: true } },
              },
            },
          },
        },
        issuer: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { issueDate: 'desc' },
      take: 500,
    });
  }

  /**
   * Obtiene matrículas completadas SIN certificado (para emisión)
   */
  async getCompletedEnrollmentsWithoutCertificate(
    afterId?: string,
    limit?: number,
  ) {
    return this.prisma.enrollment.findMany({
      where: {
        status: 'COMPLETED',
        certificates: { none: { type: 'COMPLETION' } },
        deletedAt: null,
        ...(afterId ? { id: { gt: afterId } } : {}),
      },
      include: {
        user: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        cohort: {
          include: { course: { select: { id: true, name: true, code: true } } },
        },
      },
      orderBy: limit ? { id: 'asc' } : { completedAt: 'desc' },
      take: Math.min(limit ?? 500, 500),
    });
  }

  /**
   * Lista matrículas activas o completadas para que el administrador emita certificados manualmente
   */
  async getManualIssuanceEnrollments() {
    return this.prisma.enrollment.findMany({
      where: {
        status: { in: ['ACTIVE', 'COMPLETED'] },
        deletedAt: null,
        cohort: { deletedAt: null },
      },
      include: {
        user: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        cohort: {
          include: {
            course: { select: { id: true, name: true, code: true } },
          },
        },
        certificates: {
          where: { revokedAt: null },
          select: { id: true, code: true, type: true },
        },
      },
      orderBy: [{ status: 'desc' }, { enrolledAt: 'desc' }],
      take: 500,
    });
  }

  async getCertificateTemplates() {
    const template = await this.getTemplate();
    return [
      {
        version: template.version,
        type: 'COMPLETION',
        name: 'Certificado de finalización',
        description:
          'Reconoce que el estudiante completó satisfactoriamente la cohorte.',
      },
      {
        version: template.version,
        type: 'GRADES',
        name: 'Certificado de notas',
        description: 'Muestra la nota final registrada y el curso aprobado.',
      },
    ];
  }

  private async getTemplate(): Promise<CertificateTemplateSettings> {
    const settings = await this.settingsService.getSettings();
    const template =
      settings.certificateTemplate ?? DEFAULT_CERTIFICATE_TEMPLATE;
    return {
      ...DEFAULT_CERTIFICATE_TEMPLATE,
      ...template,
      primaryColor: /^#[0-9a-f]{6}$/i.test(template.primaryColor)
        ? template.primaryColor
        : DEFAULT_CERTIFICATE_TEMPLATE.primaryColor,
    };
  }

  async generateForStudent(
    cohortId: string,
    studentId: string,
    issuerId: string,
    type: 'COMPLETION' | 'GRADES',
    issuerRoles: string[],
  ) {
    const enrollment = await this.prisma.enrollment.findFirst({
      where: { cohortId, userId: studentId, deletedAt: null },
      select: { id: true },
    });
    if (!enrollment)
      throw new NotFoundException(
        'El estudiante no está matriculado en esta cohorte.',
      );
    return this.generateManualCertificate(
      enrollment.id,
      issuerId,
      type,
      issuerRoles,
    );
  }

  private async getAcademicSnapshot(enrollmentId: string) {
    const enrollment = await this.prisma.enrollment.findUnique({
      where: { id: enrollmentId },
      select: {
        userId: true,
        cohortId: true,
        status: true,
        deletedAt: true,
        cohort: { select: { endDate: true, deletedAt: true } },
      },
    });
    if (!enrollment || enrollment.deletedAt || enrollment.cohort.deletedAt) {
      throw new NotFoundException('Matrícula no encontrada');
    }

    const evaluations = await this.prisma.evaluation.findMany({
      where: {
        cohortId: enrollment.cohortId,
        deletedAt: null,
        isPublished: true,
      },
      select: {
        id: true,
        weight: true,
        maxScore: true,
        deliverables: {
          where: { studentId: enrollment.userId, deletedAt: null },
          select: {
            grade: { select: { score: true, status: true, deletedAt: true } },
          },
        },
      },
    });
    const missing = evaluations.filter((evaluation) => {
      const grade = evaluation.deliverables[0]?.grade;
      return (
        !grade ||
        grade.deletedAt ||
        grade.status !== 'PUBLISHED' ||
        grade.score == null
      );
    });
    const totalWeight = evaluations.reduce(
      (sum, evaluation) => sum + evaluation.weight,
      0,
    );
    const weightedScore = evaluations.reduce((sum, evaluation) => {
      const grade = evaluation.deliverables[0]?.grade;
      if (
        !grade ||
        grade.deletedAt ||
        grade.status !== 'PUBLISHED' ||
        grade.score == null
      )
        return sum;
      return (
        sum + (grade.score / (evaluation.maxScore || 20)) * evaluation.weight
      );
    }, 0);
    const finalGrade =
      totalWeight > 0
        ? Math.round((weightedScore / totalWeight) * 20 * 100) / 100
        : null;
    const attendances = await this.prisma.classAttendance.findMany({
      where: { cohortId: enrollment.cohortId, studentId: enrollment.userId },
      select: { isPresent: true },
    });
    const attendanceRate =
      attendances.length > 0
        ? Math.round(
            (attendances.filter((attendance) => attendance.isPresent).length /
              attendances.length) *
              10000,
          ) / 100
        : null;
    return {
      finalGrade,
      attendanceRate,
      ...certificateEligibility({
        enrollmentStatus: enrollment.status,
        cohortEnded: hasCohortEnded(enrollment.cohort.endDate),
        evaluationCount: evaluations.length,
        missingGrades: missing.length,
        finalGrade,
      }),
    };
  }

  private generateUniqueCode(): string {
    // ej: CERT-A1B2C3D4
    const randomHex = crypto.randomBytes(4).toString('hex').toUpperCase();
    return `CERT-${randomHex}`;
  }
}
