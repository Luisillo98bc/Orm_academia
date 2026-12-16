import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EnrollmentStatus, Prisma, ProspectStatus } from '@prisma/client';
import { PrismaService } from '../../shared/infrastructure/prisma/prisma.service';
import { expiredVoucherWhere } from '../academic/domain/expired-voucher-review';
import type { AdmissionsQueue } from './dto/admissions-queue-query.dto';
import {
  normalizePagination,
  paginatedResult,
} from '../../shared/pagination/pagination';

interface CreateProspectInput {
  name: string;
  email?: string;
  phone?: string;
  message?: string;
  cohortId?: string;
  source?: string;
  privacyConsent?: boolean;
}

const openProspectStatuses = [
  ProspectStatus.NEW,
  ProspectStatus.CONTACTED,
  ProspectStatus.INTERESTED,
];

const prospectEnrollment = {
  select: { id: true, status: true, deletedAt: true },
} satisfies Prisma.ProspectInclude['enrollment'];

const admissionsCohort = {
  select: { id: true, name: true, course: { select: { name: true } } },
} satisfies Prisma.ProspectInclude['cohort'];

const admissionsAdvisor = {
  select: { id: true, firstName: true, lastName: true },
} satisfies Prisma.ProspectInclude['assignedTo'];

const admissionsPayment = {
  id: true,
  method: true,
  status: true,
  amount: true,
  installmentNumber: true,
  totalInstallments: true,
  voucherUrl: true,
  validatedAt: true,
  rejectedAt: true,
  culqiReviewRequiredAt: true,
  culqiReviewResolvedAt: true,
} satisfies Prisma.PaymentSelect;

function normalizePhone(value?: string | null) {
  const cleaned = value?.replace(/[^0-9+]/g, '') || undefined;
  const mobile = /^(?:\+?51|0051)?(9\d{8})$/.exec(cleaned ?? '')?.[1];
  return mobile ? `+51${mobile}` : cleaned;
}

function normalizeName(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function prospectContact(
  name: string,
  email?: string | null,
  phone?: string | null,
) {
  const normalizedEmail = email?.trim().toLowerCase() || undefined;
  const normalizedPhone = normalizePhone(phone);
  const mobile = /^\+51(9\d{8})$/.exec(normalizedPhone ?? '')?.[1];
  const conditions: Prisma.ProspectWhereInput[] = [];
  if (normalizedEmail) conditions.push({ email: normalizedEmail });
  if (normalizedPhone) {
    conditions.push({
      phone: mobile
        ? { in: [normalizedPhone, mobile, `51${mobile}`, `0051${mobile}`] }
        : normalizedPhone,
    });
  }
  return {
    name,
    email: normalizedEmail,
    phone: normalizedPhone,
    conditions,
  };
}

function matchProspect<T extends { name: string; email?: string | null }>(
  candidates: T[],
  contact: ReturnType<typeof prospectContact>,
) {
  const identity = normalizeName(contact.name);
  if (!identity) return undefined;
  const matches = candidates.filter(
    (candidate) =>
      normalizeName(candidate.name) === identity &&
      (!candidate.email ||
        !contact.email ||
        candidate.email.trim().toLowerCase() === contact.email),
  );
  return matches.length === 1 ? matches[0] : undefined;
}

@Injectable()
export class ProspectsService {
  constructor(private readonly prisma: PrismaService) {}

  private async lockContacts(
    tx: Prisma.TransactionClient,
    cohortId: string | undefined,
    contact: ReturnType<typeof prospectContact>,
    userId?: string,
  ) {
    const scope = `prospects:${cohortId ?? ''}`;
    const keys = [
      ...(contact.email ? [`${scope}:email:${contact.email}`] : []),
      ...(contact.phone ? [`${scope}:phone:${contact.phone}`] : []),
      ...(userId ? [`${scope}:user:${userId}`] : []),
    ].sort();
    for (const key of keys) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    }
  }

  async findOne(id: string) {
    const prospect = await this.prisma.prospect.findUnique({ where: { id } });
    if (!prospect) throw new NotFoundException('Prospecto no encontrado');
    return prospect;
  }

  async findDetailedOne(id: string, viewPayments = false) {
    const prospect = await this.prisma.prospect.findUnique({
      where: { id },
      include: {
        cohort: {
          select: {
            id: true,
            name: true,
            course: { select: { name: true } },
          },
        },
        assignedTo: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        enrollment: {
          select: {
            ...prospectEnrollment.select,
            enrolledAt: true,
            reservationExpiresAt: true,
            firstClassroomAccessAt: true,
            payment: viewPayments ? { select: admissionsPayment } : false,
          },
        },
        notes: {
          orderBy: { createdAt: 'desc' },
          include: {
            author: { select: { id: true, firstName: true, lastName: true } },
          },
        },
      },
    });
    if (!prospect) throw new NotFoundException('Prospecto no encontrado');
    const enrollment = prospect.enrollment;
    const payment = enrollment?.payment;
    return {
      ...prospect,
      enrollment: enrollment
        ? {
            ...enrollment,
            payment: payment
              ? {
                  id: payment.id,
                  method: payment.method,
                  status: payment.status,
                  amount: payment.amount,
                  installmentNumber: payment.installmentNumber,
                  totalInstallments: payment.totalInstallments,
                  hasVoucher: Boolean(payment.voucherUrl),
                  validatedAt: payment.validatedAt,
                  rejectedAt: payment.rejectedAt,
                  needsReview: Boolean(
                    payment.culqiReviewRequiredAt &&
                    !payment.culqiReviewResolvedAt,
                  ),
                }
              : null,
          }
        : null,
    };
  }

  async admissionsQueue(
    kind: AdmissionsQueue,
    query: { page?: number; limit?: number },
    viewPayments: boolean,
  ) {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const now = new Date();
    const contacts: Prisma.ProspectWhereInput = {
      status: { in: openProspectStatuses },
      OR: [
        { status: 'NEW', lastContactAt: null },
        { nextFollowUpAt: { lte: now } },
      ],
      AND: { enrollment: { is: null } },
    };
    const reservations: Prisma.EnrollmentWhereInput = {
      status: 'PENDING_PAYMENT',
      deletedAt: null,
      reservationExpiresAt: {
        gt: now,
        lte: new Date(now.getTime() + 86_400_000),
      },
      payment: { status: 'PENDING', voucherUrl: null },
    };
    const vouchers: Prisma.PaymentWhereInput = {
      status: 'PENDING',
      method: { in: ['YAPE', 'PLIN', 'EFECTIVO'] },
      voucherUrl: { not: null },
      culqiReviewRequiredAt: null,
      enrollment: {
        deletedAt: null,
        OR: [
          { status: 'PENDING_PAYMENT', reservationExpiresAt: { gt: now } },
          { status: { in: ['ACTIVE', 'PENDING_AUTHORIZATION'] } },
        ],
      },
    };
    const expiredVouchers = expiredVoucherWhere(now);
    const [contactCount, reservationCount, voucherCount, expiredVoucherCount] =
      await Promise.all([
        this.prisma.prospect.count({ where: contacts }),
        this.prisma.enrollment.count({ where: reservations }),
        viewPayments
          ? this.prisma.payment.count({ where: vouchers })
          : Promise.resolve(0),
        viewPayments
          ? this.prisma.payment.count({ where: expiredVouchers })
          : Promise.resolve(0),
      ]);
    const counts = {
      contacts: contactCount,
      reservations: reservationCount,
      vouchers: voucherCount,
      'expired-vouchers': expiredVoucherCount,
    };
    if (kind === 'contacts') {
      const rows = await this.prisma.prospect.findMany({
        where: contacts,
        select: {
          id: true,
          name: true,
          source: true,
          status: true,
          nextFollowUpAt: true,
          createdAt: true,
          assignedTo: admissionsAdvisor,
          cohort: admissionsCohort,
        },
        orderBy: [
          { nextFollowUpAt: { sort: 'asc', nulls: 'last' } },
          { assignedToId: { sort: 'asc', nulls: 'first' } },
          { createdAt: 'asc' },
          { id: 'asc' },
        ],
        skip,
        take: limit,
      });
      const data = rows.map(
        ({
          id,
          name,
          cohort,
          assignedTo,
          source,
          status,
          nextFollowUpAt,
          createdAt,
        }) => ({
          id,
          name,
          cohort,
          assignedTo,
          source,
          at: nextFollowUpAt ?? createdAt,
          followUp: Boolean(nextFollowUpAt && nextFollowUpAt <= now),
          unassignedNew: status === 'NEW' && !assignedTo,
          prospectId: id,
        }),
      );
      return {
        ...paginatedResult(data, page, limit, contactCount),
        kind,
        counts,
        canReviewPayments: viewPayments,
      };
    }
    const selectEnrollment = {
      id: true,
      reservationExpiresAt: true,
      user: { select: { firstName: true, lastName: true } },
      cohort: admissionsCohort,
      prospect: {
        select: { id: true, source: true, assignedTo: admissionsAdvisor },
      },
    } satisfies Prisma.EnrollmentSelect;
    const describeEnrollment = (
      enrollment: Prisma.EnrollmentGetPayload<{
        select: typeof selectEnrollment;
      }>,
    ) => ({
      id: enrollment.id,
      name:
        [enrollment.user.firstName, enrollment.user.lastName]
          .filter(Boolean)
          .join(' ') || 'Estudiante',
      cohort: enrollment.cohort,
      prospectId: enrollment.prospect?.id,
      assignedTo: enrollment.prospect?.assignedTo,
      source: enrollment.prospect?.source,
      enrollmentId: enrollment.id,
      expiresAt: enrollment.reservationExpiresAt,
    });
    if (kind === 'reservations') {
      const rows = await this.prisma.enrollment.findMany({
        where: reservations,
        select: selectEnrollment,
        orderBy: [{ reservationExpiresAt: 'asc' }, { id: 'asc' }],
        skip,
        take: limit,
      });
      const data = rows.map(describeEnrollment);
      return {
        ...paginatedResult(data, page, limit, reservationCount),
        kind,
        counts,
        canReviewPayments: viewPayments,
      };
    }
    const rows = viewPayments
      ? await this.prisma.payment.findMany({
          where: kind === 'expired-vouchers' ? expiredVouchers : vouchers,
          select: {
            id: true,
            amount: true,
            method: true,
            updatedAt: true,
            enrollment: { select: selectEnrollment },
          },
          orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
          skip,
          take: limit,
        })
      : [];
    const data = rows.map(({ id, amount, updatedAt, enrollment }) => ({
      ...describeEnrollment(enrollment),
      id,
      paymentId: id,
      amount,
      at: updatedAt,
    }));
    return {
      ...paginatedResult(data, page, limit, counts[kind]),
      kind,
      counts,
      canReviewPayments: viewPayments,
    };
  }

  private parseFollowUpDate(value: Date | string | null | undefined) {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    const parsed = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException('Fecha de seguimiento inválida');
    }
    return parsed;
  }

  async create(input: CreateProspectInput) {
    const name = input.name?.trim();
    const contact = prospectContact(name ?? '', input.email, input.phone);
    const { email, phone, conditions } = contact;
    const cohortId = input.cohortId?.trim() || undefined;
    if (!name || name.length < 2)
      throw new BadRequestException('Ingresa tu nombre');
    if (!email && !phone)
      throw new BadRequestException('Ingresa un correo o teléfono');
    if (input.privacyConsent !== true) {
      throw new BadRequestException(
        'Debes aceptar la política de privacidad para continuar',
      );
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new BadRequestException('Correo inválido');
    if (phone && phone.replace(/\D/g, '').length < 8)
      throw new BadRequestException('Teléfono inválido');

    if (cohortId) {
      const cohortExists = await this.prisma.cohort.count({
        where: { id: cohortId, deletedAt: null },
      });
      if (!cohortExists) throw new BadRequestException('Programa inválido');
    }

    const source =
      input.source?.replace(/[^A-Z0-9_-]/gi, '').slice(0, 50) || 'LANDING';
    const message = input.message?.trim().slice(0, 3000);
    const now = new Date();
    return this.prisma.$transaction(
      async (tx) => {
        await this.lockContacts(tx, cohortId, contact);
        const candidates = await tx.prospect.findMany({
          where: {
            status: { in: openProspectStatuses },
            cohortId: cohortId || null,
            OR: conditions,
            createdAt: { gte: new Date(now.getTime() - 30 * 86_400_000) },
          },
          select: { id: true, name: true, email: true, phone: true },
        });
        const existing = matchProspect(candidates, contact);
        if (existing) {
          await tx.prospect.update({
            where: { id: existing.id },
            data: {
              ...(!existing.email && email ? { email } : {}),
              ...((!existing.phone ||
                normalizePhone(existing.phone) === phone) &&
              phone
                ? { phone }
                : {}),
              privacyConsentAt: now,
              privacyConsentVersion: '2026-09-05',
              notes: {
                create: {
                  content: [
                    `Volvió a solicitar información (${source}).`,
                    message,
                  ]
                    .filter(Boolean)
                    .join('\n\n'),
                },
              },
              admissionsAlerts: { create: { isFollowUp: true } },
            },
          });
          return { received: true, duplicate: true };
        }

        await tx.prospect.create({
          data: {
            name: name.slice(0, 200),
            email,
            phone,
            message,
            cohortId,
            source,
            privacyConsentAt: now,
            privacyConsentVersion: '2026-09-05',
            admissionsAlerts: { create: {} },
          },
        });
        return { received: true, duplicate: false };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async list(
    query: {
      page?: number;
      limit?: number;
      status?: string;
      search?: string;
      assignedToId?: string;
      cohortId?: string;
      overdue?: string;
      unassigned?: string;
    } = {},
  ) {
    const pagination = normalizePagination(query.page, query.limit);
    const { page, limit, skip } = pagination;
    const { status, search, assignedToId, cohortId } = query;
    const validStatus = Object.values(ProspectStatus).includes(
      status as ProspectStatus,
    )
      ? (status as ProspectStatus)
      : undefined;
    const term = search?.trim().slice(0, 100);
    const onlyUnassigned = query.unassigned === 'true';
    const where: Prisma.ProspectWhereInput = {
      status: validStatus ?? (onlyUnassigned ? ProspectStatus.NEW : undefined),
      assignedToId: onlyUnassigned ? null : assignedToId || undefined,
      cohortId: cohortId || undefined,
      ...(query.overdue === 'true' && {
        nextFollowUpAt: { lt: new Date() },
        AND: { status: { in: ['NEW', 'CONTACTED', 'INTERESTED'] } },
      }),
      OR: term
        ? [
            { name: { contains: term, mode: 'insensitive' } },
            { email: { contains: term, mode: 'insensitive' } },
            { phone: { contains: term } },
          ]
        : undefined,
    };
    const include = {
      cohort: {
        select: {
          id: true,
          name: true,
          course: { select: { name: true } },
        },
      },
      assignedTo: {
        select: { id: true, firstName: true, lastName: true, email: true },
      },
      enrollment: prospectEnrollment,
      notes: {
        orderBy: { createdAt: 'desc' as const },
        include: {
          author: { select: { id: true, firstName: true, lastName: true } },
        },
      },
    };

    if (typeof this.prisma.$queryRaw === 'function') {
      const conditions: Prisma.Sql[] = [Prisma.sql`TRUE`];
      const effectiveStatus =
        validStatus ?? (onlyUnassigned ? ProspectStatus.NEW : undefined);
      if (effectiveStatus) {
        conditions.push(Prisma.sql`status::text = ${effectiveStatus}`);
      }
      if (onlyUnassigned) {
        conditions.push(Prisma.sql`assigned_to_id IS NULL`);
      } else if (assignedToId) {
        conditions.push(Prisma.sql`assigned_to_id = ${assignedToId}::uuid`);
      }
      if (cohortId) {
        conditions.push(Prisma.sql`cohort_id = ${cohortId}::uuid`);
      }
      if (query.overdue === 'true') {
        conditions.push(
          Prisma.sql`next_follow_up_at < NOW() AND status::text IN ('NEW', 'CONTACTED', 'INTERESTED')`,
        );
      }
      if (term) {
        const pattern = `%${term}%`;
        conditions.push(
          Prisma.sql`(name ILIKE ${pattern} OR email ILIKE ${pattern} OR phone LIKE ${pattern})`,
        );
      }
      const whereSql = Prisma.join(conditions, ' AND ');
      const [idRows, total] = await Promise.all([
        this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
          SELECT id
          FROM prospects
          WHERE ${whereSql}
          ORDER BY
            CASE
              WHEN status::text IN ('NEW', 'CONTACTED', 'INTERESTED')
                AND next_follow_up_at IS NOT NULL
                AND next_follow_up_at <= NOW() THEN 0
              WHEN status::text = 'NEW' AND assigned_to_id IS NULL THEN 1
              WHEN status::text IN ('NEW', 'CONTACTED', 'INTERESTED') THEN 2
              ELSE 3
            END ASC,
            CASE
              WHEN status::text IN ('NEW', 'CONTACTED', 'INTERESTED')
                AND next_follow_up_at IS NOT NULL
                AND next_follow_up_at <= NOW() THEN next_follow_up_at
            END ASC NULLS LAST,
            CASE
              WHEN status::text = 'NEW' AND assigned_to_id IS NULL THEN created_at
            END ASC NULLS LAST,
            next_follow_up_at ASC NULLS LAST,
            created_at DESC,
            id DESC
          LIMIT ${limit} OFFSET ${skip}
        `),
        this.prisma.prospect.count({ where }),
      ]);
      const pageIds = idRows.map((row) => row.id);
      if (!pageIds.length) {
        return paginatedResult([], page, limit, total);
      }
      const rows = await this.prisma.prospect.findMany({
        where: { id: { in: pageIds } },
        include,
      });
      const order = new Map(pageIds.map((id, index) => [id, index]));
      rows.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
      return paginatedResult(rows, page, limit, total);
    }

    const [prospects, total] = await Promise.all([
      this.prisma.prospect.findMany({
        where,
        include,
        orderBy: [
          { nextFollowUpAt: { sort: 'asc', nulls: 'last' } },
          { assignedToId: { sort: 'asc', nulls: 'first' } },
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        skip,
        take: limit,
      }),
      this.prisma.prospect.count({ where }),
    ]);
    return paginatedResult(prospects, page, limit, total);
  }

  async stats() {
    const [grouped, overdue, sources, confirmed] =
      await this.prisma.$transaction(
        (tx) =>
          Promise.all([
            tx.prospect.groupBy({
              by: ['status'],
              _count: { _all: true },
            }),
            tx.prospect.count({
              where: {
                nextFollowUpAt: { lt: new Date() },
                status: { in: ['NEW', 'CONTACTED', 'INTERESTED'] },
              },
            }),
            tx.prospect.groupBy({ by: ['source'], _count: { _all: true } }),
            tx.prospect.groupBy({
              by: ['source'],
              where: {
                enrollment: {
                  deletedAt: null,
                  status: {
                    in: [EnrollmentStatus.ACTIVE, EnrollmentStatus.COMPLETED],
                  },
                },
              },
              _count: { _all: true },
            }),
          ]),
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
    const confirmedBySource = new Map(
      confirmed.map((row) => [row.source, row._count._all]),
    );
    return {
      byStatus: Object.fromEntries(
        grouped.map((row) => [row.status, row._count._all]),
      ),
      overdue,
      bySource: sources.map((row) => ({
        source: row.source,
        prospects: row._count._all,
        confirmed: confirmedBySource.get(row.source) ?? 0,
      })),
    };
  }

  async update(
    id: string,
    input: {
      status?: string;
      assignedToId?: string | null;
      nextFollowUpAt?: Date | string | null;
      markContacted?: boolean;
    },
  ) {
    const exists = await this.prisma.prospect.count({ where: { id } });
    if (!exists) throw new NotFoundException('Prospecto no encontrado');
    const status =
      typeof input.status === 'string' &&
      Object.values(ProspectStatus).includes(input.status as ProspectStatus)
        ? (input.status as ProspectStatus)
        : undefined;
    const assignedToId =
      input.assignedToId === null || input.assignedToId === ''
        ? null
        : typeof input.assignedToId === 'string'
          ? input.assignedToId
          : undefined;
    if (typeof assignedToId === 'string') {
      const userExists = await this.prisma.user.count({
        where: { id: assignedToId, isActive: true, deletedAt: null },
      });
      if (!userExists) {
        throw new BadRequestException('Asesor comercial inválido');
      }
    }
    const nextFollowUpAt = this.parseFollowUpDate(input.nextFollowUpAt);
    return this.prisma.prospect.update({
      where: { id },
      data: {
        status,
        assignedToId,
        nextFollowUpAt,
        lastContactAt: input.markContacted ? new Date() : undefined,
      },
    });
  }

  async addNote(prospectId: string, authorId: string, content: string) {
    const text = content?.trim();
    if (!text || text.length < 2)
      throw new BadRequestException('Escribe una nota');
    const exists = await this.prisma.prospect.count({
      where: { id: prospectId },
    });
    if (!exists) throw new NotFoundException('Prospecto no encontrado');
    return this.prisma.prospectNote.create({
      data: { prospectId, authorId, content: text.slice(0, 5000) },
      include: {
        author: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  }

  async createManual(input: {
    name: string;
    email?: string;
    phone?: string;
    message?: string;
    cohortId?: string;
    source?: string;
    status?: ProspectStatus;
    assignedToId?: string;
    nextFollowUpAt?: Date | string;
  }) {
    const name = input.name?.trim();
    const email = input.email?.trim().toLowerCase() || undefined;
    const phone = normalizePhone(input.phone);
    if (!name || name.length < 2)
      throw new BadRequestException('Ingresa el nombre del prospecto');
    if (!email && !phone)
      throw new BadRequestException('Ingresa al menos un correo o teléfono');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new BadRequestException('Correo inválido');

    const cohortId = input.cohortId?.trim() || undefined;
    const assignedToId = input.assignedToId?.trim() || undefined;

    if (cohortId) {
      const cohortExists = await this.prisma.cohort.count({
        where: { id: cohortId, deletedAt: null },
      });
      if (!cohortExists) throw new BadRequestException('Programa inválido');
    }

    if (assignedToId) {
      const userExists = await this.prisma.user.count({
        where: { id: assignedToId, isActive: true, deletedAt: null },
      });
      if (!userExists)
        throw new BadRequestException('Asesor comercial inválido');
    }

    const status =
      input.status && Object.values(ProspectStatus).includes(input.status)
        ? input.status
        : ProspectStatus.NEW;

    const nextFollowUpAt =
      this.parseFollowUpDate(input.nextFollowUpAt) ?? undefined;

    return this.prisma.prospect.create({
      data: {
        name: name.slice(0, 200),
        email,
        phone,
        message: input.message?.trim().slice(0, 3000),
        cohortId: cohortId || null,
        source: (input.source || 'MANUAL')
          .replace(/[^A-Z0-9_-]/gi, '')
          .slice(0, 50),
        status,
        assignedToId: assignedToId || null,
        nextFollowUpAt,
        privacyConsentAt: new Date(),
        privacyConsentVersion: 'admin-created',
        admissionsAlerts: { create: {} },
      },
      include: {
        cohort: {
          select: {
            id: true,
            name: true,
            course: { select: { name: true } },
          },
        },
        assignedTo: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        notes: true,
      },
    });
  }

  async recordCheckoutIntent(params: {
    userId: string;
    cohortId: string;
    method: string;
  }) {
    try {
      await this.syncEnrollment(
        params.userId,
        params.cohortId,
        params.method || 'CHECKOUT',
      );
    } catch (err) {
      console.error(
        'Error al registrar intención de checkout en prospectos:',
        err,
      );
    }
  }

  async recordEnrollmentCompleted(params: {
    userId: string;
    email?: string | null;
    phone?: string | null;
    cohortId?: string | null;
  }) {
    if (!params.userId || !params.cohortId) return;
    try {
      await this.syncEnrollment(params.userId, params.cohortId);
    } catch (err) {
      console.error('Error al sincronizar prospecto a matriculado:', err);
    }
  }

  private async syncEnrollment(
    userId: string,
    cohortId: string,
    method?: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { firstName: true, lastName: true, email: true, phone: true },
    });
    if (!user) return;

    const fullName = `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim();
    const contact = prospectContact(fullName, user.email, user.phone);
    await this.prisma.$transaction(async (tx) => {
      await this.lockContacts(tx, cohortId, contact, userId);
      const enrollment = await tx.enrollment.findUnique({
        where: { userId_cohortId: { userId, cohortId } },
        select: { id: true, status: true, deletedAt: true },
      });
      if (!enrollment || enrollment.deletedAt) return;

      const confirmed =
        enrollment.status === EnrollmentStatus.ACTIVE ||
        enrollment.status === EnrollmentStatus.COMPLETED;
      if (!confirmed && !method) return;

      const linked = await tx.prospect.findUnique({
        where: { enrollmentId: enrollment.id },
      });
      const candidates =
        !linked && contact.conditions.length
          ? await tx.prospect.findMany({
              where: {
                cohortId,
                enrollmentId: null,
                status: { in: openProspectStatuses },
                OR: contact.conditions,
              },
            })
          : [];
      const existing = linked ?? matchProspect(candidates, contact);
      const status = confirmed
        ? ProspectStatus.ENROLLED
        : ProspectStatus.INTERESTED;
      const activity =
        method &&
        `Reserva de vacante iniciada en checkout con método ${method}`;
      if (existing) {
        const note =
          activity &&
          existing.message !== activity &&
          !(await tx.prospectNote.findFirst({
            where: { prospectId: existing.id, content: activity },
          }))
            ? { create: { content: activity } }
            : undefined;
        const nextStatus = openProspectStatuses.some(
          (openStatus) => openStatus === existing.status,
        )
          ? status
          : existing.status;
        if (linked && existing.status === nextStatus && !note) return;
        await tx.prospect.update({
          where: { id: existing.id },
          data: {
            enrollmentId: enrollment.id,
            status: nextStatus,
            notes: note,
          },
        });
        return;
      }

      if (!method || !contact.conditions.length) return;
      await tx.prospect.create({
        data: {
          name: (contact.name || 'Alumno').slice(0, 200),
          email: contact.email,
          phone: contact.phone,
          cohortId,
          enrollmentId: enrollment.id,
          source: `CHECKOUT_${method}`.slice(0, 50),
          status,
          message: activity,
          privacyConsentAt: new Date(),
          privacyConsentVersion: 'checkout',
          admissionsAlerts: { create: {} },
        },
      });
    });
  }
}
