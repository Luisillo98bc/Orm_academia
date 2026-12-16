import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Inject,
  Logger,
  ServiceUnavailableException,
  ForbiddenException,
  ConflictException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../../../../shared/infrastructure/prisma/prisma.service';
import { COHORT_REPOSITORY } from '../../domain/repositories/cohort.repository.interface';
import type { ICohortRepository } from '../../domain/repositories/cohort.repository.interface';
import { MailService } from '../../../../shared/infrastructure/mail/mail.service';
import axios from 'axios';
import { createHash, randomUUID } from 'node:crypto';
import { moneyToMinorUnits, toMoney } from '../../../../shared/utils/money';
import { ConversionAnalyticsService } from './conversion-analytics.service';
import { EnrollmentStatus, PaymentMethod, Prisma } from '@prisma/client';
import {
  normalizePagination,
  paginatedResult,
} from '../../../../shared/pagination/pagination';
import { NotificationsService } from '../../../communication/notifications.service';
import { ProspectsService } from '../../../prospects/prospects.service';
import { expiredVoucherWhere } from '../../domain/expired-voucher-review';
import {
  voucherNotificationUrl,
  voucherOutcome,
} from '../../domain/voucher-notification';

// ─── Culqi API Base URL ─────────────────────────────────────────────────────
const CULQI_API = 'https://api.culqi.com/v2';
const RESERVATION_TTL_MS = 48 * 60 * 60 * 1000;
const CHARGE_ATTEMPT_STALE_MS = 15 * 60 * 1000;
const CHARGE_RECONCILE_BATCH_SIZE = 50;
const CULQI_CHARGE_PAGE_LIMIT = 100;
const CULQI_CHARGE_MAX_PAGES = 5;
const CULQI_WALLET_METHODS: PaymentMethod[] = ['YAPE_ONLINE', 'PLIN_QR'];
const usesCulqiWallet = (method?: PaymentMethod) =>
  method !== undefined && CULQI_WALLET_METHODS.includes(method);

const clearChargeReconciliation = {
  chargeAttemptKey: null,
  chargeStartedAt: null,
  chargeReconcileAfter: null,
  chargeReconcileCursor: null,
};
const clearCulqiReview = {
  culqiReviewRequiredAt: null,
  culqiReviewResolvedAt: null,
  culqiReviewResolution: null,
};

const activeEnrollmentWhere = (now: Date): Prisma.EnrollmentWhereInput => ({
  deletedAt: null,
  OR: [
    {
      status: {
        in: [
          EnrollmentStatus.ACTIVE,
          EnrollmentStatus.COMPLETED,
          EnrollmentStatus.PENDING_AUTHORIZATION,
        ],
      },
    },
    {
      status: EnrollmentStatus.PENDING_PAYMENT,
      reservationExpiresAt: { gt: now },
    },
  ],
});

function operationNumber(id: string, prefix = 'ORD') {
  return `${prefix}-${id.slice(0, 8).toUpperCase()}`;
}

function paymentApprovalVersion(payment: {
  id: string;
  amount: Prisma.Decimal;
  method: PaymentMethod;
  installmentNumber: number;
  voucherUrl: string | null;
  updatedAt: Date;
}) {
  return createHash('sha256')
    .update(
      JSON.stringify([
        payment.id,
        String(payment.amount),
        payment.method,
        payment.installmentNumber,
        payment.voucherUrl,
        payment.updatedAt,
      ]),
    )
    .digest('hex');
}

interface CulqiWebhookBody {
  id?: unknown;
  type?: unknown;
}

interface CulqiOrderData {
  id?: string;
  state?: string;
  status?: string;
  amount?: number;
  currency_code?: string;
  currency?: string;
  order_number?: string;
  paid_at?: number | null;
  metadata?: {
    paymentId?: string;
    enrollmentId?: string;
    userId?: string;
    channel?: string;
    attemptKey?: string;
  };
  duplicated?: boolean;
}

interface CulqiEvent {
  type?: string;
  data?: CulqiOrderData | string;
}

interface CulqiOrderResponse extends CulqiOrderData {
  id: string;
}

interface CulqiChargeResponse {
  id: string;
  amount?: number;
  currency_code?: string;
  currency?: string;
  outcome?: { type?: string };
  duplicated?: boolean;
  paid?: boolean;
  metadata?: { paymentId?: string; enrollmentId?: string; attemptKey?: string };
}

interface CulqiChargeListResponse {
  data?: Array<CulqiChargeResponse>;
  paging?: { next?: string | null; cursors?: { after?: string } };
}

interface CulqiErrorResponse {
  message?: string;
  user_message?: string;
  merchant_message?: string;
}

interface ExpiredVoucherReview {
  reviewerId: string;
  note: string;
  approvalVersion: string;
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly culqiSecretKey: string;
  private readonly paymentsMode: 'cash' | 'online';
  private readonly orderCreationLocks = new Map<string, Promise<unknown>>();

  constructor(
    private readonly prisma: PrismaService,
    @Inject(COHORT_REPOSITORY)
    private readonly cohortRepository: ICohortRepository,
    private readonly mailService: MailService,
    private readonly conversionAnalytics: ConversionAnalyticsService,
    @Optional() private readonly notificationsService?: NotificationsService,
    @Optional() private readonly prospectsService?: ProspectsService,
  ) {
    this.culqiSecretKey = process.env.CULQI_SECRET_KEY || '';
    this.paymentsMode =
      process.env.PAYMENTS_MODE?.toLowerCase() === 'online' ? 'online' : 'cash';
  }

  private async stagePaymentConfirmation(
    tx: Prisma.TransactionClient,
    payment: {
      id: string;
      amount: Prisma.Decimal;
      enrollment: { userId: string };
    },
    cohortName?: string,
  ) {
    return this.notificationsService?.stagePaymentConfirmation(tx, {
      userId: payment.enrollment.userId,
      title: 'Pago aprobado',
      message:
        'Confirmamos tu pago por S/ ' +
        toMoney(payment.amount).toFixed(2) +
        (cohortName ? ' para ' + cohortName : '') +
        '. Consulta el estado de tu matrícula en Mis pagos.',
      type: 'payment',
      actionUrl:
        '/dashboard/my-payments?paymentId=' + encodeURIComponent(payment.id),
    });
  }

  private async confirmEnrollmentPayment(
    tx: Prisma.TransactionClient,
    payment: {
      enrollmentId: string;
      paidInstallments?: number;
    },
    reviewedExpiry?: Date,
  ) {
    if ((payment.paidInstallments ?? 0) > 0) return;
    const result = await tx.enrollment.updateMany({
      where: {
        id: payment.enrollmentId,
        status: 'PENDING_PAYMENT',
        deletedAt: null,
        ...(reviewedExpiry ? { reservationExpiresAt: reviewedExpiry } : {}),
      },
      data: {
        status: 'ACTIVE',
        reservationExpiresAt: null,
      },
    });
    if (reviewedExpiry && result.count !== 1) {
      throw new ConflictException('La reserva cambió. Vuelve a revisarla.');
    }
  }

  private assertCulqiReviewResolved(payment: {
    culqiReviewRequiredAt?: Date | null;
    culqiReviewResolvedAt?: Date | null;
  }) {
    if (payment.culqiReviewRequiredAt && !payment.culqiReviewResolvedAt) {
      throw new ConflictException(
        'El pago de Culqi requiere revisión antes de iniciar otro intento',
      );
    }
  }

  private async notifyStudent(
    userId: string,
    title: string,
    message: string,
    paymentId?: string,
  ) {
    try {
      await this.notificationsService?.createNotification({
        userId,
        title,
        message,
        type: 'payment',
        actionUrl: paymentId
          ? `/dashboard/my-payments?paymentId=${encodeURIComponent(paymentId)}`
          : '/dashboard/my-payments',
      });
    } catch (error) {
      this.logger.warn(
        `No se pudo crear la notificación de pago: ${String(error)}`,
      );
    }
  }

  private async notifyAdmissionTeam(
    title: string,
    message: string,
    target:
      | { enrollmentId: string }
      | { paymentId: string; review?: 'culqi'; installment?: number },
  ) {
    try {
      const enrollmentId =
        'enrollmentId' in target ? target.enrollmentId : undefined;
      const actionUrl =
        'enrollmentId' in target
          ? `/dashboard/rrhh/enrollments?enrollment=${encodeURIComponent(target.enrollmentId)}`
          : target.installment
            ? voucherNotificationUrl(target.paymentId, target.installment)
            : `/dashboard/payments?view=${target.review === 'culqi' ? 'culqi-review' : 'pending'}&paymentId=${encodeURIComponent(target.paymentId)}&search=${encodeURIComponent(target.paymentId)}`;
      const notifications = this.notificationsService;
      if (!notifications || typeof this.prisma.user?.findMany !== 'function') {
        return;
      }
      const staff = await this.prisma.user.findMany({
        where: {
          isActive: true,
          deletedAt: null,
          OR: [
            { notificationPreference: null },
            { notificationPreference: { paymentAlerts: true } },
          ],
          roles: {
            some: {
              role: {
                isActive: true,
                deletedAt: null,
                OR: [
                  { name: 'ADMIN' },
                  {
                    name: 'RRHH',
                    permissions: {
                      some: {
                        permission: {
                          action: 'read',
                          deletedAt: null,
                          subject: {
                            in: enrollmentId
                              ? ['payments', 'enrollments']
                              : ['payments'],
                          },
                        },
                      },
                    },
                  },
                ],
              },
            },
          },
        },
        select: { id: true },
      });
      await Promise.all(
        staff.map((member) =>
          notifications.createNotification({
            userId: member.id,
            title,
            message,
            type: 'admissions_enrollment',
            actionUrl,
          }),
        ),
      );
    } catch (error) {
      this.logger.warn(
        `No se pudo notificar al equipo de admisión: ${String(error)}`,
      );
    }
  }

  private ensureOnlinePaymentsEnabled() {
    if (this.paymentsMode !== 'online') {
      throw new ServiceUnavailableException(
        'Los pagos en línea están deshabilitados; la academia acepta efectivo',
      );
    }
  }

  getCheckoutOptions() {
    const publicKey = (
      process.env.CULQI_PUBLIC_KEY ||
      process.env.NEXT_PUBLIC_CULQI_PUBLIC_KEY ||
      ''
    ).trim();
    const environment = /^pk_(test|live)_[A-Za-z0-9]+$/.exec(publicKey)?.[1];
    const privateEnvironment = /^sk_(test|live)_[A-Za-z0-9]+$/.exec(
      this.culqiSecretKey,
    )?.[1];
    const configured =
      this.paymentsMode === 'online' &&
      environment &&
      environment === privateEnvironment &&
      !this.culqiSecretKey.includes('xxxxxxxx') &&
      !publicKey.includes('xxxxxxxx') &&
      publicKey !== 'pk_test_configure_me' &&
      (process.env.NODE_ENV !== 'production' || environment === 'live');
    return { culqiPublicKey: configured ? publicKey : null };
  }

  private assertWalletAvailable(method: PaymentMethod, amount: Prisma.Decimal) {
    if (!usesCulqiWallet(method)) return;
    if (!this.getCheckoutOptions().culqiPublicKey) {
      throw new ServiceUnavailableException(
        'Los pagos con Culqi aún no están disponibles',
      );
    }
    if (method === 'PLIN_QR' && (amount.lt(6) || amount.gt(500))) {
      throw new BadRequestException(
        'El pago por QR está disponible para importes de S/ 6 a S/ 500',
      );
    }
  }

  private completedPaymentData(
    payment: {
      id: string;
      amount: Prisma.Decimal;
      method: PaymentMethod;
      installmentNumber?: number;
      totalInstallments?: number;
      paidInstallments?: number;
      installmentHistory?: Prisma.JsonValue | null;
      voucherUrl?: string | null;
    },
    validatedAt: Date,
  ): Prisma.PaymentUpdateManyMutationInput {
    if (
      payment.installmentNumber === undefined &&
      payment.totalInstallments === undefined
    ) {
      return { status: 'COMPLETED', validatedAt };
    }
    const installmentNumber = Math.max(1, payment.installmentNumber ?? 1);
    const totalInstallments = Math.max(1, payment.totalInstallments ?? 1);
    const paidInstallments = Math.max(
      installmentNumber,
      payment.paidInstallments ?? 0,
    );
    const history = Array.isArray(payment.installmentHistory)
      ? (payment.installmentHistory as Prisma.JsonObject[])
      : [];
    return {
      status: 'COMPLETED',
      validatedAt,
      paidInstallments,
      totalInstallments,
      nextDueDate:
        paidInstallments < totalInstallments
          ? new Date(validatedAt.getTime() + 30 * 24 * 60 * 60 * 1000)
          : null,
      installmentHistory: [
        ...history.filter(
          (entry) => Number(entry?.installmentNumber) !== installmentNumber,
        ),
        {
          installmentNumber,
          amount: String(payment.amount),
          method: payment.method,
          voucherUrl: payment.voucherUrl ?? null,
          validatedAt: validatedAt.toISOString(),
          status: 'COMPLETED',
          operationNumber:
            totalInstallments > 1
              ? `${operationNumber(payment.id)}-M${installmentNumber}`
              : operationNumber(payment.id),
        },
      ] as Prisma.InputJsonValue,
    };
  }

  private async trackPaymentEvent(
    paymentId: string,
    event: 'PAYMENT_COMPLETED' | 'VOUCHER_SUBMITTED' | 'CHECKOUT_FAILED',
  ) {
    try {
      await this.conversionAnalytics.markPayment(paymentId, event);
    } catch (error) {
      this.logger.warn(
        `No se pudo registrar la analítica del pago ${paymentId}: ${String(error)}`,
      );
    }
  }

  // ─── Helpers para llamadas a Culqi ──────────────────────────────────────
  private culqiHeaders() {
    if (!this.culqiSecretKey || this.culqiSecretKey.includes('xxxxxxxx')) {
      throw new ServiceUnavailableException(
        'La integración con Culqi no está configurada',
      );
    }

    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this.culqiSecretKey}`,
    };
  }

  /**
   * Reserva un cupo de forma atómica.
   *
   * El bloqueo de la fila de la cohorte se mantiene hasta el commit de la
   * transacción, por lo que dos checkouts concurrentes no pueden observar el
   * mismo cupo disponible y crear matrículas por encima del límite.
   */
  private async reserveCohortSeat(
    tx: Prisma.TransactionClient,
    cohortId: string,
    requireOpenEdition = false,
  ): Promise<void> {
    if (typeof tx.$queryRaw !== 'function') return;
    const lockedCohorts = await tx.$queryRaw<
      Array<{
        id: string;
        maxStudents: number;
        isActive: boolean;
        endDate: Date;
      }>
    >(Prisma.sql`
      SELECT id, max_students AS "maxStudents", is_active AS "isActive",
             end_date AS "endDate"
      FROM "cohorts"
      WHERE id = ${cohortId}::uuid
        AND deleted_at IS NULL
      FOR UPDATE
    `);

    const lockedCohort = lockedCohorts[0];
    if (!lockedCohort) {
      throw new NotFoundException('Cohorte no encontrada');
    }
    if (
      requireOpenEdition &&
      (!lockedCohort.isActive || lockedCohort.endDate < new Date())
    ) {
      throw new BadRequestException('Esta edición ya no admite matrículas');
    }

    const enrollmentCount = await tx.enrollment.count({
      where: { cohortId, ...activeEnrollmentWhere(new Date()) },
    });

    if (enrollmentCount >= lockedCohort.maxStudents) {
      throw new BadRequestException('La cohorte ya no tiene cupos disponibles');
    }
  }

  private reservationExpiry(): Date {
    return new Date(Date.now() + RESERVATION_TTL_MS);
  }

  private assertReservationIsValid(
    expiresAt: Date | null | undefined,
    paidInstallments = 0,
  ) {
    if (paidInstallments > 0) return;
    // Registros previos a la migración se toleran solo durante el despliegue;
    // la migración rellena la fecha para todos los pagos pendientes existentes.
    if (expiresAt === undefined) return;
    if (!expiresAt || expiresAt <= new Date()) {
      throw new BadRequestException(
        'La reserva de 48 horas expiró; el estudiante debe iniciar un nuevo intento',
      );
    }
  }

  // ─── 1. Checkout: Crear enrollment + payment (para todos los métodos) ───
  async checkout(
    userId: string,
    cohortId: string,
    method: string,
    analyticsSessionId?: string,
    idempotencyKey?: string,
  ) {
    const normalizedIdempotencyKey = idempotencyKey?.trim() || undefined;
    if (normalizedIdempotencyKey) {
      const previousPayment = await this.prisma.payment.findUnique({
        where: { idempotencyKey: normalizedIdempotencyKey },
        include: { enrollment: true },
      });
      if (previousPayment) {
        if (previousPayment.enrollment.userId !== userId) {
          throw new ForbiddenException(
            'La clave de idempotencia ya fue utilizada',
          );
        }
        const reservationIsCurrent =
          previousPayment.enrollment.reservationExpiresAt === undefined ||
          (previousPayment.enrollment.reservationExpiresAt &&
            previousPayment.enrollment.reservationExpiresAt > new Date());
        if (previousPayment.status !== 'PENDING' || reservationIsCurrent) {
          return {
            message: 'Checkout idempotente recuperado',
            enrollment: previousPayment.enrollment,
            payment: previousPayment,
            operationNumber: operationNumber(previousPayment.id),
            resumed: true,
          };
        }
      }
    }
    const allowedMethods =
      this.paymentsMode === 'cash'
        ? ['EFECTIVO', 'YAPE', 'PLIN']
        : ['TARJETA', 'YAPE', 'PLIN', 'EFECTIVO', ...CULQI_WALLET_METHODS];
    if (!allowedMethods.includes(method)) {
      throw new BadRequestException(
        this.paymentsMode === 'cash'
          ? 'Actualmente el pago con tarjeta en línea está deshabilitado; elige Efectivo, Yape o Plin'
          : 'El método de pago online no está disponible',
      );
    }
    const paymentMethod = method as PaymentMethod;
    const cohort = await this.cohortRepository.findById(cohortId);
    if (!cohort) throw new NotFoundException('Cohorte no encontrada');

    if (!cohort.isOperational || cohort.endDate < new Date()) {
      throw new BadRequestException('Esta cohorte no admite nuevas matrículas');
    }

    const discountIsActive =
      cohort.discountPercentage > 0 &&
      !!cohort.discountEndsAt &&
      cohort.discountEndsAt > new Date();
    const price = discountIsActive
      ? toMoney(cohort.price)
          .mul(1 - cohort.discountPercentage / 100)
          .toDecimalPlaces(2)
      : toMoney(cohort.price);
    this.assertWalletAvailable(paymentMethod, price);

    const existing = await this.prisma.enrollment.findUnique({
      where: { userId_cohortId: { userId, cohortId } },
      include: { payment: true },
    });
    if (
      existing &&
      !existing.deletedAt &&
      existing.status === 'PENDING_PAYMENT' &&
      existing.reservationExpiresAt &&
      existing.reservationExpiresAt <= new Date() &&
      existing.payment?.status === 'PENDING' &&
      existing.payment.voucherUrl &&
      !existing.payment.paidInstallments
    ) {
      throw new ConflictException(
        'Admisión debe revisar el comprobante de tu reserva vencida. Consulta Mis Pagos antes de volver a pagar.',
      );
    }
    const hasReservedSeat =
      existing &&
      !existing.deletedAt &&
      existing.payment?.status === 'PENDING' &&
      existing.reservationExpiresAt &&
      existing.reservationExpiresAt > new Date();
    if (!cohort.hasCapacity && !hasReservedSeat) {
      throw new BadRequestException('La cohorte ya no tiene cupos disponibles');
    }
    if (
      existing &&
      !existing.deletedAt &&
      (existing.status === 'ACTIVE' || existing.status === 'COMPLETED')
    ) {
      throw new BadRequestException('Ya estás matriculado en esta cohorte');
    }
    if (
      existing &&
      !existing.deletedAt &&
      existing.payment?.status === 'PENDING'
    ) {
      if (existing.payment.chargeAttemptKey)
        throw new ConflictException(
          'El cobro debe conciliarse antes de modificar el pago',
        );
      const reservationIsCurrent =
        existing.reservationExpiresAt === undefined ||
        (existing.reservationExpiresAt &&
          existing.reservationExpiresAt > new Date());
      if (
        existing.payment.culqiOrderId &&
        existing.payment.method === 'PLIN_QR'
      ) {
        const order = await this.readWalletOrder(existing.payment.culqiOrderId);
        if (this.isPaidOrder(order)) {
          await this.confirmWalletOrder(order);
          throw new ConflictException(
            'Consulta el resultado de tu pago en Mis Pagos',
          );
        }
        if (
          !['expired', 'deleted'].includes(order.state ?? order.status ?? '')
        ) {
          if (!reservationIsCurrent || paymentMethod !== 'PLIN_QR') {
            throw new ConflictException(
              'Tienes una orden QR vigente. Consulta su estado en Mis Pagos',
            );
          }
          return {
            message: 'Orden QR pendiente recuperada',
            enrollment: existing,
            payment: existing.payment,
            operationNumber: operationNumber(existing.payment.id),
            resumed: true,
          };
        }
      }
      if (
        usesCulqiWallet(paymentMethod) &&
        existing.payment.voucherUrl &&
        reservationIsCurrent
      ) {
        throw new ConflictException(
          'Ya enviaste un comprobante para esta reserva. Consulta su estado en Mis Pagos',
        );
      }
      if (reservationIsCurrent) {
        const payment = await this.prisma.payment.update({
          where: {
            id: existing.payment.id,
            status: 'PENDING',
            chargeAttemptKey: null,
            AND: [{ culqiOrderId: existing.payment.culqiOrderId }],
          },
          data: {
            method: paymentMethod,
            amount: price,
            idempotencyKey: normalizedIdempotencyKey,
            ...(existing.payment.method === 'PLIN_QR'
              ? { culqiOrderId: null }
              : {}),
          },
        });
        await this.conversionAnalytics.attachPayment(
          analyticsSessionId,
          cohortId,
          payment.id,
        );
        this.prospectsService
          ?.recordCheckoutIntent({ userId, cohortId, method })
          .catch((e) => console.error(e));
        return {
          message: 'Checkout pendiente recuperado',
          enrollment: existing,
          payment,
          operationNumber: operationNumber(payment.id),
          resumed: true,
        };
      }

      this.assertCulqiReviewResolved(existing.payment);
      const resumed = await this.prisma.$transaction(async (tx) => {
        await this.reserveCohortSeat(tx, cohortId);
        const enrollment = await tx.enrollment.update({
          where: { id: existing.id },
          data: {
            status: 'PENDING_PAYMENT',
            deletedAt: null,
            reservationExpiresAt: this.reservationExpiry(),
          },
        });
        const payment = await tx.payment.update({
          where: {
            id: existing.payment!.id,
            status: existing.payment!.status,
            chargeAttemptKey: null,
            updatedAt: existing.payment!.updatedAt,
            voucherUrl: existing.payment!.voucherUrl ?? null,
            AND: [{ culqiOrderId: existing.payment!.culqiOrderId }],
          },
          data: {
            method: paymentMethod,
            amount: price,
            status: 'PENDING',
            rejectedAt: null,
            rejectionReason: null,
            validatedAt: null,
            voucherUrl: null,
            idempotencyKey: normalizedIdempotencyKey,
            culqiOrderId: null,
            culqiChargeId: null,
            culqiEventId: null,
            ...clearChargeReconciliation,
            ...clearCulqiReview,
          },
        });
        return { enrollment, payment };
      });
      await this.conversionAnalytics.attachPayment(
        analyticsSessionId,
        cohortId,
        resumed.payment.id,
      );
      this.prospectsService
        ?.recordCheckoutIntent({ userId, cohortId, method })
        .catch((e) => console.error(e));
      return {
        message: 'Reserva expirada renovada por 48 horas',
        ...resumed,
        operationNumber: operationNumber(resumed.payment.id),
        resumed: true,
      };
    }

    if (existing?.payment?.status === 'REJECTED') {
      this.assertCulqiReviewResolved(existing.payment);
      const resumed = await this.prisma.$transaction(async (tx) => {
        await this.reserveCohortSeat(tx, cohortId);
        const enrollment = await tx.enrollment.update({
          where: { id: existing.id },
          data: {
            status: 'PENDING_PAYMENT',
            deletedAt: null,
            reservationExpiresAt: this.reservationExpiry(),
          },
        });
        const payment = await tx.payment.update({
          where: { id: existing.payment!.id },
          data: {
            method: paymentMethod,
            amount: price,
            status: 'PENDING',
            rejectedAt: null,
            rejectionReason: null,
            validatedAt: null,
            voucherUrl: null,
            idempotencyKey: normalizedIdempotencyKey,
            culqiOrderId: null,
            culqiChargeId: null,
            culqiEventId: null,
            ...clearChargeReconciliation,
            ...clearCulqiReview,
          },
        });
        return { enrollment, payment };
      });
      await this.conversionAnalytics.attachPayment(
        analyticsSessionId,
        cohortId,
        resumed.payment.id,
      );
      this.prospectsService
        ?.recordCheckoutIntent({ userId, cohortId, method })
        .catch((e) => console.error(e));
      return {
        message: 'Pago rechazado reabierto para un nuevo intento',
        ...resumed,
        operationNumber: operationNumber(resumed.payment.id),
        resumed: true,
      };
    }

    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Crear el Enrollment en PENDING_PAYMENT si hay precio, si no ACTIVE
      const status = price.greaterThan(0) ? 'PENDING_PAYMENT' : 'ACTIVE';

      // El cupo se valida bajo bloqueo de fila y queda reservado por la
      // matrícula creada dentro de esta misma transacción.
      await this.reserveCohortSeat(tx, cohortId);

      const enrollment = existing
        ? await tx.enrollment.update({
            where: { id: existing.id },
            data: {
              status,
              deletedAt: null,
              enrolledAt: new Date(),
              completedAt: null,
              reservationExpiresAt: price.greaterThan(0)
                ? this.reservationExpiry()
                : null,
            },
          })
        : await tx.enrollment.create({
            data: {
              userId,
              cohortId,
              status,
              ...(price.greaterThan(0)
                ? { reservationExpiresAt: this.reservationExpiry() }
                : {}),
            },
          });

      // 2. Si cuesta 0, no hay pago que registrar
      if (price.isZero()) {
        const user = await tx.user.findUnique({ where: { id: userId } });
        if (user) {
          this.mailService
            .sendEnrollmentConfirmation(
              user.email,
              user.firstName,
              cohort.courseName || 'Curso',
              cohort.name,
            )
            .catch((e) => console.error(e));
          this.prospectsService
            ?.recordEnrollmentCompleted({
              userId,
              email: user.email,
              phone: user.phone,
              cohortId,
            })
            .catch((e) => console.error(e));
        }
        return {
          message: 'Matrícula exitosa gratuita',
          enrollment,
          operationNumber: operationNumber(enrollment.id, 'MAT'),
        };
      }

      // 3. Crear el registro de Pago en estado PENDING
      const cohortInstallments = Math.max(
        1,
        Number((cohort as { installments?: number }).installments || 1),
      );
      const payment = await tx.payment.create({
        data: {
          enrollmentId: enrollment.id,
          amount: price,
          method: paymentMethod,
          status: 'PENDING',
          validatedAt: null,
          idempotencyKey: normalizedIdempotencyKey,
          ...(cohortInstallments > 1
            ? {
                installmentNumber: 1,
                totalInstallments: cohortInstallments,
                paidInstallments: 0,
              }
            : {}),
        },
      });

      return {
        message: 'Enrollment y pago creados. Proceda con el pago.',
        enrollment,
        payment,
      };
    });
    await this.conversionAnalytics.attachPayment(
      analyticsSessionId,
      cohortId,
      result.payment?.id,
    );
    await this.notifyStudent(
      userId,
      'Matrícula registrada',
      `Tu solicitud para ${cohort.name} quedó registrada. Revisa el estado del pago en Mis pagos.`,
      result.payment?.id,
    );
    await this.notifyAdmissionTeam(
      'Nueva solicitud de matrícula',
      `Se registró una solicitud de matrícula (${paymentMethod}) para ${cohort.name}.`,
      { enrollmentId: result.enrollment.id },
    );
    this.prospectsService
      ?.recordCheckoutIntent({ userId, cohortId, method })
      .catch((e) => console.error(e));
    return {
      ...result,
      operationNumber: result.payment
        ? operationNumber(result.payment.id)
        : operationNumber(result.enrollment.id, 'MAT'),
    };
  }

  // ─── 2. Crear Orden en Culqi (necesario para Yape, PagoEfectivo, etc.) ──
  async createCulqiOrder(
    paymentId: string,
    userId: string,
    userEmail: string,
    userFirstName: string,
    userLastName: string,
    userPhone: string,
  ) {
    const lockKey = `${userId}:${paymentId}`;
    const running = this.orderCreationLocks.get(lockKey);
    if (running) return running;
    const task = this.createCulqiOrderInternal(
      paymentId,
      userId,
      userEmail,
      userFirstName,
      userLastName,
      userPhone,
    );
    this.orderCreationLocks.set(lockKey, task);
    try {
      return await task;
    } finally {
      this.orderCreationLocks.delete(lockKey);
    }
  }

  private async createCulqiOrderInternal(
    paymentId: string,
    userId: string,
    userEmail: string,
    userFirstName: string,
    userLastName: string,
    userPhone: string,
  ) {
    this.ensureOnlinePaymentsEnabled();
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: {
        enrollment: { include: { cohort: { include: { course: true } } } },
      },
    });
    if (!payment) throw new NotFoundException('Pago no encontrado');
    if (payment.enrollment?.userId !== userId) {
      throw new ForbiddenException('No tienes acceso a este pago');
    }
    if (payment.status !== 'PENDING') {
      throw new BadRequestException(
        'Solo se puede crear una orden para un pago pendiente',
      );
    }
    if (payment.method && !['PLIN_QR', 'EFECTIVO'].includes(payment.method)) {
      throw new BadRequestException(
        'Este método de pago no utiliza una orden QR',
      );
    }
    this.assertWalletAvailable(payment.method, toMoney(payment.amount));
    this.assertReservationIsValid(
      payment.enrollment?.reservationExpiresAt,
      payment.paidInstallments,
    );
    const walletOrder = payment.method === 'PLIN_QR';
    let reuseOrder = Boolean(payment.culqiOrderId);
    if (payment.culqiOrderId && walletOrder) {
      const previousOrder = await this.readWalletOrder(payment.culqiOrderId);
      if (this.isPaidOrder(previousOrder)) {
        await this.confirmWalletOrder(previousOrder);
        throw new ConflictException(
          'Culqi ya confirmó este pago. Consulta el resultado en Mis Pagos',
        );
      }
      reuseOrder = !['expired', 'deleted'].includes(
        previousOrder.state ?? previousOrder.status ?? '',
      );
    }
    if (reuseOrder && payment.culqiOrderId) {
      return {
        orderId: payment.culqiOrderId,
        amount: moneyToMinorUnits(payment.amount),
        currency: 'PEN',
        paymentId: payment.id,
        enrollmentId: payment.enrollmentId,
        resumed: true,
      };
    }

    const cohortName = payment.enrollment?.cohort?.name || 'Matrícula';
    const courseName = payment.enrollment?.cohort?.course?.name || 'Curso';

    // Monto en céntimos (Culqi usa la unidad mínima de la moneda)
    const amountInCents = moneyToMinorUnits(payment.amount);
    const expirationDate = Math.floor(
      (
        payment.enrollment.reservationExpiresAt ?? this.reservationExpiry()
      ).getTime() / 1000,
    );
    if (walletOrder && expirationDate - Math.floor(Date.now() / 1000) < 600) {
      throw new BadRequestException(
        'La reserva está por vencer. Consulta el pago en Mis Pagos antes de reintentar',
      );
    }
    const orderNumber = walletOrder
      ? 'VM-' +
        createHash('sha256')
          .update(
            `${paymentId}:${payment.installmentNumber}:${payment.idempotencyKey ?? expirationDate}:${payment.culqiOrderId ?? ''}`,
          )
          .digest('hex')
          .slice(0, 30)
      : `ORD-${paymentId.slice(0, 8)}`;
    const linkWalletOrder = (orderId: string) => {
      if (!/^ord_(test|live)_[A-Za-z0-9]+$/.test(orderId)) {
        throw new ServiceUnavailableException(
          'Culqi no devolvió una orden QR válida',
        );
      }
      return this.prisma.payment.update({
        where: {
          id: payment.id,
          status: 'PENDING',
          method: 'PLIN_QR',
          amount: payment.amount,
          installmentNumber: payment.installmentNumber,
          AND: [{ idempotencyKey: payment.idempotencyKey }],
          OR: [
            { culqiOrderId: payment.culqiOrderId },
            { culqiOrderId: orderId },
          ],
        },
        data: { culqiOrderId: orderId },
      });
    };

    try {
      const { data } = await axios.post<CulqiOrderResponse>(
        `${CULQI_API}/orders`,
        {
          amount: amountInCents,
          currency_code: 'PEN',
          description: `Matrícula: ${cohortName} - ${courseName}`.slice(0, 80),
          order_number: orderNumber,
          client_details: {
            first_name: userFirstName,
            last_name: userLastName,
            email: userEmail,
            phone_number: userPhone || '+51999999999',
          },
          expiration_date: expirationDate,
          metadata: {
            paymentId: payment.id,
            enrollmentId: payment.enrollmentId,
            userId: userId,
            ...(walletOrder ? { channel: 'PLIN_QR' } : {}),
          },
        },
        { headers: this.culqiHeaders(), timeout: 15_000 },
      );

      this.logger.log(`Culqi Order creada: ${data.id}`);

      const linkedPayment = walletOrder
        ? await linkWalletOrder(data.id)
        : typeof this.prisma.payment.update === 'function'
          ? await this.prisma.payment.update({
              where: { id: payment.id },
              data: { culqiOrderId: data.id },
            })
          : undefined;

      return {
        orderId: data.id,
        amount: amountInCents,
        currency: 'PEN',
        paymentId: payment.id,
        enrollmentId: payment.enrollmentId,
        payment: linkedPayment,
      };
    } catch (err: unknown) {
      if (
        walletOrder &&
        axios.isAxiosError(err) &&
        [400, 409, 422].includes(err.response?.status ?? 0)
      ) {
        const recovered = await this.findWalletOrder(
          orderNumber,
          amountInCents,
          payment.id,
        );
        if (recovered) {
          await linkWalletOrder(recovered.id);
          return {
            orderId: recovered.id,
            amount: amountInCents,
            currency: 'PEN',
            paymentId,
            enrollmentId: payment.enrollmentId,
            resumed: true,
          };
        }
      }
      const errorMessage = axios.isAxiosError<CulqiErrorResponse>(err)
        ? err.response?.data?.message || err.message
        : err instanceof Error
          ? err.message
          : String(err);
      const responseData = axios.isAxiosError<CulqiErrorResponse>(err)
        ? err.response?.data
        : undefined;
      this.logger.error(
        'Error creando orden Culqi',
        responseData || errorMessage,
      );
      throw new BadRequestException(
        (axios.isAxiosError<CulqiErrorResponse>(err) &&
          err.response?.data?.user_message) ||
          (axios.isAxiosError<CulqiErrorResponse>(err) &&
            err.response?.data?.merchant_message) ||
          'Error al crear orden en Culqi',
      );
    }
  }

  private async findWalletOrder(
    orderNumber: string,
    amount: number,
    paymentId: string,
  ) {
    try {
      const { data } = await axios.get<{ data?: CulqiOrderResponse[] }>(
        `${CULQI_API}/orders`,
        {
          headers: this.culqiHeaders(),
          params: { amount, limit: 100 },
          timeout: 8_000,
        },
      );
      return data.data?.find(
        (order) =>
          order.order_number === orderNumber &&
          order.amount === amount &&
          order.currency_code === 'PEN' &&
          order.metadata?.paymentId === paymentId &&
          /^ord_(test|live)_[A-Za-z0-9]+$/.test(order.id),
      );
    } catch {
      return undefined;
    }
  }

  private async readWalletOrder(orderId: string) {
    if (!/^ord_(test|live)_[A-Za-z0-9]+$/.test(orderId)) {
      throw new BadRequestException('Orden de Culqi inválida');
    }
    const { data } = await axios
      .get<CulqiOrderResponse>(
        `${CULQI_API}/orders/${encodeURIComponent(orderId)}`,
        {
          headers: this.culqiHeaders(),
          timeout: 8_000,
        },
      )
      .catch(() => {
        throw new ServiceUnavailableException(
          'No pudimos consultar la orden en Culqi. Intenta nuevamente',
        );
      });
    if (data.id !== orderId)
      throw new BadRequestException('Culqi devolvió una orden diferente');
    return data;
  }

  private isPaidOrder(order: CulqiOrderData) {
    return ['paid', 'completed'].includes(order.state ?? order.status ?? '');
  }

  private async confirmWalletOrder(
    order: CulqiOrderResponse,
    eventId?: string,
  ) {
    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { culqiOrderId: order.id },
        include: { enrollment: true },
      });
      if (
        !payment ||
        payment.method !== 'PLIN_QR' ||
        payment.status !== 'PENDING'
      )
        return null;
      if (
        order.metadata?.paymentId !== payment.id ||
        order.metadata?.enrollmentId !== payment.enrollmentId ||
        order.amount !== moneyToMinorUnits(payment.amount) ||
        order.currency_code !== 'PEN'
      ) {
        throw new BadRequestException(
          'La orden verificada no coincide con la matrícula o el importe',
        );
      }
      const expiresAt = payment.enrollment.reservationExpiresAt;
      const late =
        payment.paidInstallments === 0 && (!expiresAt || expiresAt <= now);
      const updated = await tx.payment.updateMany({
        where: {
          id: payment.id,
          method: 'PLIN_QR',
          status: 'PENDING',
          culqiOrderId: order.id,
        },
        data: {
          culqiEventId: eventId,
          ...(late
            ? {
                status: 'REJECTED',
                rejectedAt: now,
                culqiReviewRequiredAt: now,
                rejectionReason:
                  'Culqi confirmó un pago QR después de vencer la reserva. Requiere revisión.',
              }
            : this.completedPaymentData(payment, now)),
        },
      });
      if (!updated.count) return null;
      if (late) return { payment, late, confirmation: undefined };
      await this.confirmEnrollmentPayment(tx, payment);
      return {
        payment,
        late,
        confirmation: await this.stagePaymentConfirmation(tx, payment),
      };
    });
    if (!result) return;
    result.confirmation?.();
    if (result.late) {
      await this.notifyAdmissionTeam(
        'Pago QR para revisar',
        `Culqi confirmó la operación ${operationNumber(result.payment.id)} después de vencer la reserva.`,
        { paymentId: result.payment.id, review: 'culqi' },
      );
      return;
    }
    await this.trackPaymentEvent(result.payment.id, 'PAYMENT_COMPLETED');
    if (this.prospectsService) {
      const { userId, cohortId } = result.payment.enrollment;
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { email: true, phone: true },
      });
      if (user) {
        void this.prospectsService
          .recordEnrollmentCompleted({ ...user, userId, cohortId })
          .catch((error) => this.logger.warn(String(error)));
      }
    }
  }

  async getOnlinePaymentStatus(paymentId: string, userId: string) {
    const where = { id: paymentId, enrollment: { userId } };
    const payment = await this.prisma.payment.findFirst({ where });
    if (!payment || !usesCulqiWallet(payment.method))
      throw new NotFoundException('Pago en línea no encontrado');
    if (
      payment.status === 'PENDING' &&
      payment.method === 'PLIN_QR' &&
      payment.culqiOrderId
    ) {
      const order = await this.readWalletOrder(payment.culqiOrderId);
      if (this.isPaidOrder(order)) await this.confirmWalletOrder(order);
    }
    return this.prisma.payment.findFirstOrThrow({
      where,
      select: {
        status: true,
        chargeAttemptKey: true,
        culqiReviewRequiredAt: true,
        enrollment: { select: { status: true, reservationExpiresAt: true } },
      },
    });
  }

  // ─── 3. Procesar Cargo con Token (tarjeta o Yape vía Checkout) ──────────
  async processChargeWithToken(
    paymentId: string,
    tokenId: string,
    email: string,
    userId: string,
  ) {
    this.ensureOnlinePaymentsEnabled();
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: {
        enrollment: { include: { cohort: { include: { course: true } } } },
      },
    });
    if (!payment) throw new NotFoundException('Pago no encontrado');
    if (payment.enrollment?.userId !== userId) {
      throw new ForbiddenException('No tienes acceso a este pago');
    }
    if (
      payment.method &&
      !['TARJETA', 'YAPE_ONLINE'].includes(payment.method)
    ) {
      throw new BadRequestException(
        'Este método de pago no acepta un cargo directo',
      );
    }
    const isYapeOnline = payment.method === 'YAPE_ONLINE';
    this.assertWalletAvailable(payment.method, toMoney(payment.amount));
    if (
      isYapeOnline &&
      !new RegExp(
        `^ype_${this.culqiSecretKey.split('_')[1]}_[A-Za-z0-9]+$`,
      ).test(tokenId)
    ) {
      throw new BadRequestException(
        'El código de Yape no pudo validarse. Genera otro desde tu aplicación',
      );
    }
    if (payment.status === 'COMPLETED') {
      if (!this.culqiSecretKey) this.culqiHeaders();
      return {
        message: 'Este pago ya fue procesado',
        chargeId: payment.culqiChargeId,
        status: 'COMPLETED',
        duplicate: true,
      };
    }
    this.assertReservationIsValid(
      payment.enrollment?.reservationExpiresAt,
      payment.paidInstallments,
    );

    const attemptKey = `charge:${
      isYapeOnline || (payment.installmentNumber ?? 1) > 1
        ? randomUUID()
        : payment.id
    }`;
    if (payment.chargeAttemptKey && payment.chargeStartedAt) {
      if (
        Date.now() - payment.chargeStartedAt.getTime() <
        CHARGE_ATTEMPT_STALE_MS
      ) {
        throw new ConflictException(
          'El cobro ya está siendo procesado; espera la conciliación de Culqi',
        );
      }
      const reconciled = await this.reconcileCulqiPayment(payment.id);
      if (reconciled) return reconciled;
      throw new ConflictException(
        'El resultado del cobro sigue pendiente de conciliación; no se realizará otro cargo',
      );
    }

    const chargeStartedAt = new Date();
    const claimed = await this.prisma.$transaction(async (tx) => {
      if (typeof tx.payment.updateMany !== 'function') return true;
      const result = await tx.payment.updateMany({
        where: {
          id: payment.id,
          status: 'PENDING',
          chargeAttemptKey: null,
          ...(isYapeOnline
            ? {
                method: 'YAPE_ONLINE',
                installmentNumber: payment.installmentNumber,
                amount: payment.amount,
              }
            : {}),
        },
        data: {
          ...clearChargeReconciliation,
          chargeAttemptKey: attemptKey,
          chargeStartedAt,
          chargeReconcileAfter: new Date(
            chargeStartedAt.getTime() + CHARGE_ATTEMPT_STALE_MS,
          ),
        },
      });
      return result.count === 1;
    });
    if (!claimed) {
      throw new ConflictException(
        'El cobro ya está siendo procesado; espera la conciliación de Culqi',
      );
    }

    const amountInCents = moneyToMinorUnits(payment.amount);
    const cohortName = payment.enrollment?.cohort?.name || 'Matrícula';
    const courseName = payment.enrollment?.cohort?.course?.name || 'Curso';

    try {
      const { data } = await axios.post<CulqiChargeResponse>(
        `${CULQI_API}/charges`,
        {
          amount: amountInCents,
          currency_code: 'PEN',
          email,
          source_id: tokenId,
          description: `Matrícula: ${cohortName} - ${courseName}`,
          metadata: {
            paymentId: payment.id,
            enrollmentId: payment.enrollmentId,
            attemptKey,
          },
        },
        { headers: this.culqiHeaders(), timeout: 15_000 },
      );

      this.logger.log(
        `✅ Cargo Culqi exitoso: ${data.id} — Estado: ${data.outcome?.type}`,
      );

      // Si el cargo fue exitoso, activar matrícula
      if (
        isYapeOnline &&
        (!/^chr_(test|live)_[A-Za-z0-9]+$/.test(data.id) ||
          data.amount !== amountInCents ||
          data.currency_code !== 'PEN' ||
          data.paid === false)
      ) {
        throw new ConflictException(
          'Culqi aún no confirmó el cargo; consulta su estado en Mis Pagos',
        );
      }
      const resolvedAt = new Date();
      const expiresAt = payment.enrollment.reservationExpiresAt;
      const late =
        expiresAt &&
        expiresAt <= resolvedAt &&
        (payment.paidInstallments ?? 0) === 0;
      const confirmation = await this.prisma.$transaction(async (tx) => {
        await tx.payment.update({
          where: {
            id: paymentId,
            status: 'PENDING',
            chargeAttemptKey: attemptKey,
            chargeStartedAt,
          },
          data: {
            ...clearChargeReconciliation,
            culqiChargeId: data.id,
            ...(late
              ? {
                  status: 'REJECTED',
                  rejectedAt: resolvedAt,
                  culqiReviewRequiredAt: resolvedAt,
                  rejectionReason:
                    'Cargo recibido después de expirar la reserva de 48 horas',
                }
              : this.completedPaymentData(payment, resolvedAt)),
          },
        });

        if (late) return undefined;
        await this.confirmEnrollmentPayment(tx, payment);
        return this.stagePaymentConfirmation(tx, payment, cohortName);
      });
      if (late)
        throw new ConflictException(
          'El cargo llegó después de vencer la reserva y requiere revisión manual',
        );
      confirmation?.();
      await this.trackPaymentEvent(paymentId, 'PAYMENT_COMPLETED');

      const user = await this.prisma.user.findUnique({
        where: { id: payment.enrollment?.userId },
      });
      if (user) {
        this.prospectsService
          ?.recordEnrollmentCompleted({
            userId: payment.enrollment.userId,
            email: user.email,
            phone: user.phone,
            cohortId: payment.enrollment?.cohortId,
          })
          .catch((e) => console.error(e));
      }

      return {
        message: '¡Pago procesado exitosamente!',
        chargeId: data.id,
        status: 'COMPLETED',
      };
    } catch (err: unknown) {
      if (err instanceof ConflictException) throw err;
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2025'
      ) {
        const current = await this.prisma.payment.findUnique({
          where: { id: paymentId },
        });
        if (current?.status === 'COMPLETED') {
          return {
            message: 'Este pago ya fue procesado',
            chargeId: current.culqiChargeId,
            status: 'COMPLETED',
            duplicate: true,
          };
        }
      }
      if (
        axios.isAxiosError(err) &&
        err.response &&
        [400, 401, 402, 403, 404, 422].includes(err.response.status)
      ) {
        await this.prisma.payment
          .update({
            where: {
              id: paymentId,
              status: 'PENDING',
              chargeAttemptKey: attemptKey,
              chargeStartedAt,
            },
            data: clearChargeReconciliation,
          })
          .catch(() => undefined);
      }
      const responseData = axios.isAxiosError<CulqiErrorResponse>(err)
        ? err.response?.data
        : undefined;
      this.logger.error(
        'Error procesando cargo Culqi',
        responseData || (err instanceof Error ? err.message : String(err)),
      );
      throw new BadRequestException(
        (axios.isAxiosError<CulqiErrorResponse>(err) &&
          err.response?.data?.user_message) ||
          (axios.isAxiosError<CulqiErrorResponse>(err) &&
            err.response?.data?.merchant_message) ||
          'Error al procesar el pago con Culqi',
      );
    }
  }

  // ─── 4. Webhook de Culqi (para PagoEfectivo y órdenes asíncronas) ──────
  /** Busca un cargo creado antes de un timeout de red y lo vincula al pago. */
  private async reconcileCulqiPayment(paymentId: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { enrollment: true },
    });
    if (!payment || payment.status === 'COMPLETED') {
      return payment?.status === 'COMPLETED'
        ? {
            message: 'Este pago ya fue procesado',
            chargeId: payment.culqiChargeId,
            status: 'COMPLETED',
            duplicate: true,
          }
        : null;
    }
    if (payment.status !== 'PENDING') return null;

    const amount = moneyToMinorUnits(payment.amount);
    const firstChargeDate = payment.chargeStartedAt ?? payment.createdAt;
    let cursor = payment.chargeReconcileCursor ?? undefined;
    let charge: CulqiChargeResponse | undefined;
    for (let page = 0; page < CULQI_CHARGE_MAX_PAGES; page++) {
      const query = new URLSearchParams({
        amount: String(amount),
        limit: String(CULQI_CHARGE_PAGE_LIMIT),
        creation_date_from: String(
          Math.floor(firstChargeDate.getTime() / 1000),
        ),
        ...(cursor ? { after: cursor } : {}),
      });
      const { data } = await axios.get<CulqiChargeListResponse>(
        CULQI_API + '/charges?' + query.toString(),
        { headers: this.culqiHeaders(), timeout: 15_000 },
      );
      const charges = data.data ?? [];
      charge = charges.find(
        (item) =>
          item.metadata?.paymentId === paymentId &&
          !item.duplicated &&
          (!payment.chargeAttemptKey ||
          (payment.method !== 'YAPE_ONLINE' &&
            (payment.paidInstallments ?? 0) === 0 &&
            item.metadata?.attemptKey === undefined)
            ? true
            : item.metadata?.attemptKey === payment.chargeAttemptKey),
      );
      if (charge) break;
      const next = data.paging?.next ? data.paging.cursors?.after : undefined;
      if (!next || next === cursor || !/^[\w-]{1,40}$/.test(next)) {
        cursor = undefined;
        break;
      }
      cursor = next;
    }
    if (!charge) {
      if (payment.chargeAttemptKey) {
        await this.prisma.payment.updateMany({
          where: {
            id: paymentId,
            status: 'PENDING',
            chargeAttemptKey: payment.chargeAttemptKey,
            chargeStartedAt: payment.chargeStartedAt,
          },
          data: { chargeReconcileCursor: cursor ?? null },
        });
      }
      return null;
    }
    if (
      charge.amount !== moneyToMinorUnits(payment.amount) ||
      (charge.currency_code ?? charge.currency) !== 'PEN'
    ) {
      throw new BadRequestException(
        'El importe o la moneda del cargo no coincide con el pago',
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const current = await tx.payment.findUnique({
        where: { id: paymentId },
        include: { enrollment: true },
      });
      if (
        !current ||
        current.status !== 'PENDING' ||
        current.chargeAttemptKey !== payment.chargeAttemptKey ||
        current.chargeStartedAt?.getTime() !==
          payment.chargeStartedAt?.getTime()
      )
        return null;
      const late =
        !!current.enrollment.reservationExpiresAt &&
        current.enrollment.reservationExpiresAt <= new Date();
      const updated = await tx.payment.updateMany({
        where: {
          id: paymentId,
          status: 'PENDING',
          chargeAttemptKey: current.chargeAttemptKey,
          chargeStartedAt: current.chargeStartedAt,
        },
        data: late
          ? {
              ...clearChargeReconciliation,
              culqiReviewRequiredAt: new Date(),
              status: 'REJECTED',
              rejectedAt: new Date(),
              rejectionReason:
                'Cargo conciliado después de vencer la reserva; requiere devolución o regularización manual',
              culqiChargeId: charge.id,
            }
          : {
              ...this.completedPaymentData(current, new Date()),
              culqiChargeId: charge.id,
              ...clearChargeReconciliation,
            },
      });
      if (!updated.count) return null;
      if (late) return { late: true } as const;
      await this.confirmEnrollmentPayment(tx, current);
      return {
        late: false,
        confirmation: await this.stagePaymentConfirmation(tx, current),
      } as const;
    });
    if (result?.late)
      throw new ConflictException(
        'El cargo llegó después de vencer la reserva y requiere revisión manual',
      );
    if (!result) return null;
    result.confirmation?.();
    await this.trackPaymentEvent(paymentId, 'PAYMENT_COMPLETED');
    return {
      message: 'Pago conciliado con Culqi',
      chargeId: charge.id,
      status: 'COMPLETED',
      reconciled: true,
    };
  }

  /** Reconcilia cargos cuyo timeout de red dejó la operación en estado incierto. */
  async reconcilePendingCulqiPayments(): Promise<{
    inspected: number;
    reconciled: number;
    failed: number;
  }> {
    this.ensureOnlinePaymentsEnabled();
    const staleBefore = new Date(Date.now() - CHARGE_ATTEMPT_STALE_MS);
    const pending = await this.prisma.payment.findMany({
      where: {
        status: 'PENDING',
        chargeAttemptKey: { not: null },
        chargeStartedAt: { lt: staleBefore },
        OR: [
          { chargeReconcileAfter: null },
          { chargeReconcileAfter: { lte: new Date() } },
        ],
      },
      select: { id: true, chargeAttemptKey: true, chargeStartedAt: true },
      take: CHARGE_RECONCILE_BATCH_SIZE,
      orderBy: [
        { chargeReconcileAfter: { sort: 'asc', nulls: 'first' } },
        { chargeStartedAt: 'asc' },
        { id: 'asc' },
      ],
    });

    let reconciled = 0;
    let failed = 0;
    for (const payment of pending) {
      try {
        const result = await this.reconcileCulqiPayment(payment.id);
        if (result?.reconciled) reconciled += 1;
      } catch (error: unknown) {
        failed += 1;
        this.logger.warn(
          `No se pudo conciliar el pago ${payment.id}: ${error instanceof Error ? error.message : String(error)}`,
        );
      } finally {
        await this.prisma.payment.updateMany({
          where: {
            id: payment.id,
            status: 'PENDING',
            chargeAttemptKey: payment.chargeAttemptKey,
            chargeStartedAt: payment.chargeStartedAt,
          },
          data: {
            chargeReconcileAfter: new Date(
              Date.now() + CHARGE_ATTEMPT_STALE_MS,
            ),
          },
        });
      }
    }
    return { inspected: pending.length, reconciled, failed };
  }

  private async verifyCulqiEvent(eventId: string) {
    if (!/^evt_(test|live)_[A-Za-z0-9]+$/.test(eventId)) {
      throw new BadRequestException('Identificador de evento Culqi inválido');
    }

    try {
      const { data } = await axios.get<CulqiEvent>(
        `${CULQI_API}/events/${encodeURIComponent(eventId)}`,
        { headers: this.culqiHeaders(), timeout: 15_000 },
      );
      return data;
    } catch (error: unknown) {
      if (error instanceof ServiceUnavailableException) throw error;
      this.logger.warn(`No se pudo verificar el evento Culqi ${eventId}`);
      throw new BadRequestException('El evento Culqi no pudo ser verificado');
    }
  }

  async handleCulqiWebhook(body: CulqiWebhookBody) {
    this.ensureOnlinePaymentsEnabled();
    const eventId = typeof body.id === 'string' ? body.id : '';
    const event = await this.verifyCulqiEvent(eventId);
    const eventType = event?.type;
    let eventData: CulqiOrderData | undefined;
    if (typeof event?.data === 'string') {
      try {
        eventData = JSON.parse(event.data) as CulqiOrderData;
      } catch {
        throw new BadRequestException(
          'El evento de Culqi contiene datos inválidos',
        );
      }
    } else {
      eventData = event?.data;
    }
    this.logger.log(`Webhook Culqi recibido: ${eventType}`);

    const duplicateEvent =
      this.prisma.payment &&
      typeof this.prisma.payment.findUnique === 'function'
        ? await this.prisma.payment.findUnique({
            where: { culqiEventId: eventId },
            select: { id: true },
          })
        : null;
    if (duplicateEvent) return { received: true, duplicate: true };

    // Culqi envía eventos como "order.status.changed"
    if (eventType === 'order.status.changed' || eventType === 'order') {
      const orderData = eventData;
      const orderId = orderData?.id;
      const orderState = orderData?.state || orderData?.status;
      const metadata = orderData?.metadata;

      this.logger.log(`Orden ${orderId} — Estado: ${orderState}`);

      if (
        orderId &&
        (metadata?.channel === 'PLIN_QR' || !metadata?.paymentId)
      ) {
        const linked = await this.prisma.payment.findUnique({
          where: { culqiOrderId: orderId },
          select: { method: true },
        });
        if (linked?.method === 'PLIN_QR') {
          const order = await this.readWalletOrder(orderId);
          if (this.isPaidOrder(order))
            await this.confirmWalletOrder(order, eventId);
          return { received: true };
        }
        if (metadata?.channel === 'PLIN_QR') return { received: true };
      }

      if (orderState === 'paid' || orderState === 'completed') {
        const paymentId = metadata?.paymentId;
        const enrollmentId = metadata?.enrollmentId;

        if (paymentId && enrollmentId && orderId) {
          const result = await this.prisma.$transaction(async (tx) => {
            const payment = await tx.payment.findUnique({
              where: { id: paymentId },
              include: { enrollment: true },
            });

            if (!payment || payment.enrollmentId !== enrollmentId) {
              throw new BadRequestException(
                'El evento no corresponde a un pago registrado',
              );
            }
            if (usesCulqiWallet(payment.method)) {
              throw new BadRequestException(
                'La orden requiere verificación como pago QR',
              );
            }

            if (
              payment.status === 'COMPLETED' ||
              (payment.culqiReviewRequiredAt &&
                payment.culqiOrderId === orderId)
            ) {
              return {
                processed: false,
                late: false,
                user: null,
                enrollmentData: null,
              };
            }

            if (payment.status !== 'PENDING') {
              throw new ConflictException(
                'El pago ya fue cerrado; el cobro requiere revisión manual',
              );
            }

            if (
              !Number.isSafeInteger(orderData?.amount) ||
              orderData?.amount !== moneyToMinorUnits(payment.amount) ||
              (orderData?.currency_code ?? orderData?.currency) !== 'PEN'
            ) {
              throw new BadRequestException(
                'El importe de la orden no coincide con el pago registrado',
              );
            }

            if (
              payment.enrollment?.reservationExpiresAt &&
              payment.enrollment.reservationExpiresAt <= new Date()
            ) {
              await tx.payment.update({
                where: { id: paymentId, status: 'PENDING' },
                data: {
                  ...clearChargeReconciliation,
                  culqiReviewRequiredAt: new Date(),
                  status: 'REJECTED',
                  rejectedAt: new Date(),
                  rejectionReason:
                    'La orden de Culqi fue pagada después de expirar la reserva de 48 horas',
                  culqiOrderId: orderId,
                  culqiEventId: eventId,
                },
              });
              return {
                processed: false,
                late: true,
                user: null,
                enrollmentData: null,
              };
            }

            await tx.payment.update({
              where: { id: paymentId, status: 'PENDING' },
              data: {
                ...this.completedPaymentData(payment, new Date()),
                culqiOrderId: orderId,
                culqiEventId: eventId,
                ...clearChargeReconciliation,
              },
            });

            await this.confirmEnrollmentPayment(tx, payment);

            const user = await tx.user.findUnique({
              where: { id: payment.enrollment?.userId || metadata?.userId },
            });
            const enrollmentData = await tx.enrollment.findUnique({
              where: { id: enrollmentId },
              include: { cohort: { include: { course: true } } },
            });

            const confirmation = await this.stagePaymentConfirmation(
              tx,
              payment,
              enrollmentData?.cohort.name,
            );
            return { processed: true, user, enrollmentData, confirmation };
          });

          if (!result.processed) {
            return result.late
              ? { received: true, late: true }
              : { received: true, duplicate: true };
          }

          result.confirmation?.();
          if (result.user && result.enrollmentData) {
            this.prospectsService
              ?.recordEnrollmentCompleted({
                userId: result.enrollmentData.userId,
                email: result.user.email,
                phone: result.user.phone,
                cohortId: result.enrollmentData.cohortId,
              })
              .catch((e) => console.error(e));
          }

          this.logger.log(
            `Pago de Culqi (PagoEfectivo) validado para la matrícula ${enrollmentId}.`,
          );
          await this.trackPaymentEvent(paymentId, 'PAYMENT_COMPLETED');
        }
      }
    }

    if (eventType === 'charge.creation.succeeded') {
      const chargeData = eventData;
      const paymentId = chargeData?.metadata?.paymentId;
      if (paymentId && chargeData.id) {
        const payment = await this.prisma.payment.findUnique({
          where: { id: paymentId },
          include: { enrollment: true },
        });
        if (!payment)
          throw new BadRequestException('Cargo sin pago registrado');
        if (
          payment.method === 'PLIN_QR' ||
          (payment.method === 'YAPE_ONLINE' &&
            (!payment.chargeAttemptKey ||
              chargeData.metadata?.attemptKey !== payment.chargeAttemptKey))
        ) {
          return { received: true, duplicate: true };
        }
        if (
          payment.status === 'COMPLETED' ||
          (payment.culqiReviewRequiredAt &&
            payment.culqiChargeId === chargeData.id)
        ) {
          return { received: true, duplicate: true };
        }
        if (payment.status !== 'PENDING') {
          throw new ConflictException(
            'El pago ya fue cerrado; el cobro requiere revisión manual',
          );
        }
        if (
          chargeData.amount !== moneyToMinorUnits(payment.amount) ||
          (chargeData.currency_code ?? chargeData.currency) !== 'PEN'
        ) {
          throw new BadRequestException(
            'El importe o la moneda del cargo no coincide con el pago',
          );
        }
        if (
          payment.enrollment.reservationExpiresAt &&
          payment.enrollment.reservationExpiresAt <= new Date()
        ) {
          await this.prisma.payment.update({
            where: { id: paymentId, status: 'PENDING' },
            data: {
              ...clearChargeReconciliation,
              culqiReviewRequiredAt: new Date(),
              status: 'REJECTED',
              rejectedAt: new Date(),
              rejectionReason:
                'Cargo recibido después de expirar la reserva de 48 horas',
              culqiChargeId: chargeData.id,
              culqiEventId: eventId,
            },
          });
          return { received: true, late: true };
        }
        const confirmation = await this.prisma.$transaction(async (tx) => {
          await tx.payment.update({
            where: { id: paymentId, status: 'PENDING' },
            data: {
              ...this.completedPaymentData(payment, new Date()),
              culqiChargeId: chargeData.id,
              culqiEventId: eventId,
              ...clearChargeReconciliation,
            },
          });
          await this.confirmEnrollmentPayment(tx, payment);
          return this.stagePaymentConfirmation(tx, payment);
        });
        confirmation?.();
        await this.trackPaymentEvent(paymentId, 'PAYMENT_COMPLETED');
        if (payment.enrollment?.userId && payment.enrollment?.cohortId) {
          const student = await this.prisma.user.findUnique({
            where: { id: payment.enrollment.userId },
            select: { email: true, phone: true },
          });
          if (student) {
            this.prospectsService
              ?.recordEnrollmentCompleted({
                userId: payment.enrollment.userId,
                email: student.email,
                phone: student.phone,
                cohortId: payment.enrollment.cohortId,
              })
              .catch((e) => console.error(e));
          }
        }
      }
    }

    return { received: true };
  }

  // ─── 5. Subir voucher (Yape/Plin manual) ────────────────────────────────
  async assertVoucherUploadAllowed(paymentId: string, userId: string) {
    const payment = await this.prisma.payment.findFirst({
      where: { id: paymentId, enrollment: { userId } },
      include: { enrollment: true },
    });
    if (!payment) throw new NotFoundException('Pago no encontrado');
    if (payment.status !== 'PENDING') {
      throw new BadRequestException(
        'Solo puedes adjuntar un comprobante a un pago pendiente',
      );
    }
    if (usesCulqiWallet(payment.method) || payment.culqiOrderId) {
      throw new ConflictException(
        'Este pago se verifica directamente con Culqi',
      );
    }
    this.assertReservationIsValid(
      payment.enrollment?.reservationExpiresAt,
      payment.paidInstallments,
    );
    if (payment.chargeAttemptKey) {
      throw new ConflictException(
        'El cobro debe conciliarse antes de modificar el pago',
      );
    }
    return payment;
  }

  async uploadVoucher(paymentId: string, voucherUrl: string, userId: string) {
    const payment = await this.assertVoucherUploadAllowed(paymentId, userId);
    const updated = await this.prisma.payment.update({
      where: {
        id: paymentId,
        status: 'PENDING',
        installmentNumber: payment.installmentNumber,
        voucherUrl: payment.voucherUrl,
        chargeAttemptKey: null,
        method: { notIn: CULQI_WALLET_METHODS },
        AND: [{ culqiOrderId: null }],
      },
      data: { voucherUrl },
    });
    await this.trackPaymentEvent(paymentId, 'VOUCHER_SUBMITTED');
    await this.notifyAdmissionTeam(
      'Comprobante de pago recibido',
      `Un estudiante adjuntó el comprobante de la operación ${operationNumber(paymentId)}. Abre el comprobante para revisar el pago.`,
      { paymentId, installment: updated.installmentNumber },
    );
    return updated;
  }

  // ─── 6. Aprobar pago manualmente (Admin valida voucher) ─────────────────
  async approvePayment(
    paymentId: string,
    approvalVersion?: string,
    review?: ExpiredVoucherReview,
  ) {
    const { updatedPayment, user, enrollmentData, confirmation } =
      await this.prisma.$transaction(async (tx) => {
        const payment = await tx.payment.findUnique({
          where: {
            id: paymentId,
            ...(review ? { AND: [expiredVoucherWhere(new Date())] } : {}),
          },
          include: { enrollment: true },
        });
        if (!payment) {
          if (review)
            throw new ConflictException(
              'El comprobante ya no está pendiente de revisión por reserva vencida',
            );
          throw new NotFoundException('Pago no encontrado');
        }
        if (payment.status !== 'PENDING') {
          throw new BadRequestException(
            'Solo se pueden aprobar pagos pendientes',
          );
        }
        if (
          payment.method === 'TARJETA' ||
          usesCulqiWallet(payment.method) ||
          payment.culqiOrderId
        ) {
          throw new ConflictException(
            'Este pago se verifica directamente con Culqi',
          );
        }
        if (payment.chargeAttemptKey)
          throw new ConflictException(
            'El cobro debe conciliarse antes de modificar el pago',
          );
        if (!review) {
          this.assertReservationIsValid(
            payment.enrollment.reservationExpiresAt,
            payment.paidInstallments,
          );
        }
        if (
          (payment.method === 'YAPE' || payment.method === 'PLIN') &&
          !payment.voucherUrl
        ) {
          throw new BadRequestException(
            'El pago necesita un comprobante para validarse',
          );
        }
        if (
          (payment.voucherUrl || approvalVersion) &&
          approvalVersion !== paymentApprovalVersion(payment)
        ) {
          throw new ConflictException(
            'El pago cambió. Abre el comprobante vigente y vuelve a revisarlo.',
          );
        }

        const reviewedExpiry = review
          ? payment.enrollment.reservationExpiresAt
          : null;
        if (review) {
          if (!reviewedExpiry)
            throw new ConflictException(
              'La reserva cambió. Vuelve a revisarla.',
            );
          await this.reserveCohortSeat(tx, payment.enrollment.cohortId, true);
        }

        const validatedAt = new Date();
        const updatedPayment = await tx.payment
          .update({
            where: {
              id: paymentId,
              status: 'PENDING',
              chargeAttemptKey: null,
              installmentNumber: payment.installmentNumber,
              amount: payment.amount,
              method: payment.method,
              updatedAt: payment.updatedAt,
              voucherUrl: payment.voucherUrl ?? null,
              AND: [{ culqiOrderId: null }],
            },
            data: this.completedPaymentData(payment, validatedAt),
          })
          .catch((error: unknown) => {
            if (
              error instanceof Prisma.PrismaClientKnownRequestError &&
              error.code === 'P2025'
            ) {
              throw new ConflictException(
                'El pago cambió. Vuelve a revisarlo antes de validarlo.',
              );
            }
            throw error;
          });

        await this.confirmEnrollmentPayment(
          tx,
          payment,
          reviewedExpiry ?? undefined,
        );
        if (review) {
          await this.logExpiredVoucherReview(
            tx,
            payment,
            review,
            'APPROVE_EXPIRED_VOUCHER',
          );
        }

        const user = await tx.user.findUnique({
          where: { id: payment.enrollment?.userId },
        });
        const enrollmentData = await tx.enrollment.findUnique({
          where: { id: payment.enrollmentId },
          include: { cohort: { include: { course: true } } },
        });

        const confirmation = await this.stagePaymentConfirmation(
          tx,
          payment,
          enrollmentData?.cohort.name,
        );
        return {
          updatedPayment,
          user,
          enrollmentData,
          confirmation,
        };
      });

    confirmation?.();
    if (user && enrollmentData) {
      this.prospectsService
        ?.recordEnrollmentCompleted({
          userId: enrollmentData.userId,
          email: user.email,
          phone: user.phone,
          cohortId: enrollmentData.cohortId,
        })
        .catch((e) => console.error(e));
    }
    await this.trackPaymentEvent(paymentId, 'PAYMENT_COMPLETED');
    return updatedPayment;
  }

  async resolveExpiredVoucher(
    paymentId: string,
    decision: 'ACTIVATE' | 'CLOSE',
    review: ExpiredVoucherReview,
  ) {
    const note = review.note.trim();
    if (note.length < 5 || note.length > 500) {
      throw new BadRequestException('Describe el resultado de la revisión');
    }
    const details = { ...review, note };
    return decision === 'ACTIVATE'
      ? this.approvePayment(paymentId, review.approvalVersion, details)
      : this.rejectPayment(
          paymentId,
          'Admisión cerró la revisión de tu comprobante. Consulta con Admisión para conocer el resultado.',
          details,
        );
  }

  private async logExpiredVoucherReview(
    tx: Prisma.TransactionClient,
    payment: { id: string; enrollmentId: string; installmentNumber: number },
    review: ExpiredVoucherReview,
    action: 'APPROVE_EXPIRED_VOUCHER' | 'CLOSE_EXPIRED_VOUCHER',
  ) {
    await tx.auditLog.create({
      data: {
        action,
        userId: review.reviewerId,
        entity: 'Payment',
        entityId: payment.id,
        newValue: {
          note: review.note,
          installmentNumber: payment.installmentNumber,
          enrollmentId: payment.enrollmentId,
          approvalVersion: review.approvalVersion,
        },
      },
    });
  }

  async rejectPayment(
    paymentId: string,
    reason: string,
    review?: ExpiredVoucherReview,
  ) {
    const cleanReason = reason?.trim();
    if (!cleanReason || cleanReason.length < 5)
      throw new BadRequestException('Indica un motivo de rechazo válido');
    const { updated, user } = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: {
          id: paymentId,
          ...(review ? { AND: [expiredVoucherWhere(new Date())] } : {}),
        },
        include: { enrollment: true },
      });
      if (!payment) {
        if (review)
          throw new ConflictException(
            'El comprobante ya no está pendiente de revisión por reserva vencida',
          );
        throw new NotFoundException('Pago no encontrado');
      }
      if (payment.status !== 'PENDING')
        throw new BadRequestException(
          'Solo se pueden rechazar pagos pendientes',
        );
      if (usesCulqiWallet(payment.method) || payment.culqiOrderId) {
        throw new ConflictException(
          'Este pago se verifica directamente con Culqi',
        );
      }
      if (payment.chargeAttemptKey)
        throw new ConflictException(
          'El cobro debe conciliarse antes de modificar el pago',
        );
      if (
        review &&
        review.approvalVersion !== paymentApprovalVersion(payment)
      ) {
        throw new ConflictException(
          'El pago cambió. Abre el comprobante vigente y vuelve a revisarlo.',
        );
      }
      if (
        !review &&
        payment.voucherUrl &&
        !payment.paidInstallments &&
        payment.enrollment.status === 'PENDING_PAYMENT' &&
        payment.enrollment.reservationExpiresAt &&
        payment.enrollment.reservationExpiresAt <= new Date()
      ) {
        throw new ConflictException(
          'Registra el resultado en la revisión de la reserva vencida',
        );
      }
      const updated = await tx.payment
        .update({
          where: {
            id: paymentId,
            status: 'PENDING',
            chargeAttemptKey: null,
            method: { notIn: CULQI_WALLET_METHODS },
            ...(review
              ? { updatedAt: payment.updatedAt, voucherUrl: payment.voucherUrl }
              : {}),
            AND: [{ culqiOrderId: null }],
          },
          data: {
            status: 'REJECTED',
            rejectedAt: new Date(),
            rejectionReason: cleanReason.slice(0, 500),
            validatedAt: null,
          },
        })
        .catch((error: unknown) => {
          if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2025'
          ) {
            throw new ConflictException(
              'El pago cambió. Vuelve a revisarlo antes de cerrar la revisión.',
            );
          }
          throw error;
        });
      const paidInstallmentsCount = Number(
        (payment as { paidInstallments?: number }).paidInstallments ?? 0,
      );
      if (paidInstallmentsCount === 0) {
        if (review) {
          const changed = await tx.enrollment.updateMany({
            where: {
              id: payment.enrollmentId,
              status: 'PENDING_PAYMENT',
              deletedAt: null,
              reservationExpiresAt: payment.enrollment.reservationExpiresAt,
            },
            data: { status: 'SUSPENDED' },
          });
          if (!changed.count)
            throw new ConflictException(
              'La reserva cambió. Vuelve a revisarla.',
            );
        } else {
          await tx.enrollment.update({
            where: { id: payment.enrollmentId },
            data: { status: 'SUSPENDED' },
          });
        }
      }
      if (review) {
        await this.logExpiredVoucherReview(
          tx,
          payment,
          review,
          'CLOSE_EXPIRED_VOUCHER',
        );
      }
      const user = await tx.user.findUnique({
        where: { id: payment.enrollment.userId },
        select: { id: true },
      });
      return { updated, user };
    });
    if (user) {
      await this.notifyStudent(
        user.id,
        'Pago rechazado',
        `Tu pago fue rechazado. Motivo: ${cleanReason.slice(0, 500)}`,
        paymentId,
      );
    }
    return updated;
  }

  // ─── 6b. Habilitar siguiente cuota / mensualidad (Estudiante) ───────────
  async startNextInstallment(
    paymentId: string,
    userId: string,
    requestedMethod?: PaymentMethod,
  ) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: {
        enrollment: {
          include: {
            cohort: {
              include: { course: true },
            },
          },
        },
      },
    });
    if (!payment) throw new NotFoundException('Pago no encontrado');
    if (payment.enrollment.userId !== userId) {
      throw new ForbiddenException(
        'No tienes permiso para gestionar este pago',
      );
    }

    const nextMethod = requestedMethod || payment.method;
    const allowedMethods: PaymentMethod[] = [
      'YAPE',
      'PLIN',
      'EFECTIVO',
      'TARJETA',
      ...CULQI_WALLET_METHODS,
    ];
    if (!allowedMethods.includes(nextMethod)) {
      throw new BadRequestException('Método de pago inválido');
    }
    this.assertWalletAvailable(nextMethod, toMoney(payment.amount));

    this.assertCulqiReviewResolved(payment);
    const effectiveTotal = Math.max(1, Number(payment.totalInstallments ?? 1));
    if (payment.chargeAttemptKey) {
      throw new ConflictException(
        'El cobro debe conciliarse antes de modificar el pago',
      );
    }
    if (
      nextMethod === 'TARJETA' &&
      process.env.PAYMENTS_MODE?.toLowerCase() !== 'online'
    ) {
      throw new BadRequestException(
        'El pago con tarjeta en línea está deshabilitado',
      );
    }
    const unchangedPayment = {
      id: paymentId,
      status: payment.status,
      installmentNumber: payment.installmentNumber,
      paidInstallments: payment.paidInstallments,
      chargeAttemptKey: null,
      AND: [{ culqiOrderId: payment.culqiOrderId }],
    };

    // Si el pago ya está PENDING (ej. el alumno solo cambió el método Yape/Plin/Efectivo para su cuota actual)
    if (payment.status === 'PENDING') {
      if (payment.culqiOrderId && payment.method === 'PLIN_QR') {
        if (nextMethod !== payment.method)
          throw new ConflictException('Ya existe una orden QR para esta cuota');
        return { ...payment, operationNumber: operationNumber(payment.id) };
      }
      if (usesCulqiWallet(nextMethod) && payment.voucherUrl) {
        throw new ConflictException(
          'Ya enviaste un comprobante para esta cuota',
        );
      }
      this.assertReservationIsValid(
        payment.enrollment.reservationExpiresAt,
        payment.paidInstallments,
      );
      const updatedPending = await this.prisma.payment.update({
        where: unchangedPayment,
        data: {
          method: nextMethod,
          totalInstallments: effectiveTotal,
        },
        include: {
          enrollment: { include: { cohort: { include: { course: true } } } },
        },
      });
      return {
        ...updatedPending,
        operationNumber: operationNumber(updatedPending.id),
      };
    }

    const paidCount =
      payment.status === 'COMPLETED'
        ? Math.max(
            1,
            Number(payment.paidInstallments ?? 1),
            Number(payment.installmentNumber ?? 1),
          )
        : Number(payment.paidInstallments ?? 0);

    // Si estaba REJECTED en una cuota >= 2, reabrir la misma cuota; si estaba COMPLETED, avanzar a paidCount + 1
    const nextInstallmentNumber =
      payment.status === 'REJECTED'
        ? Math.max(1, Number(payment.installmentNumber ?? paidCount + 1))
        : paidCount + 1;

    if (paidCount >= effectiveTotal || nextInstallmentNumber > effectiveTotal) {
      throw new BadRequestException(
        'Todas las cuotas de esta matrícula ya están pagadas',
      );
    }
    const finalTotalInstallments = effectiveTotal;

    const rawHistory = payment.installmentHistory;
    const existingHistory = Array.isArray(rawHistory)
      ? (rawHistory as Record<string, unknown>[])
      : [];

    const historyWithPrevious =
      payment.status === 'COMPLETED' &&
      !existingHistory.some(
        (item) => Number(item?.installmentNumber) === paidCount,
      )
        ? [
            ...existingHistory,
            {
              installmentNumber: paidCount,
              amount: String(payment.amount),
              method: payment.method,
              voucherUrl: payment.voucherUrl ?? null,
              validatedAt: (
                payment.validatedAt || payment.createdAt
              ).toISOString(),
              status: 'COMPLETED',
              operationNumber: `${operationNumber(payment.id)}-M${paidCount}`,
            },
          ]
        : existingHistory;

    const updated = await this.prisma.$transaction(async (tx) => {
      if (paidCount === 0) {
        await this.reserveCohortSeat(tx, payment.enrollment.cohortId);
        await tx.enrollment.update({
          where: { id: payment.enrollmentId },
          data: {
            status: 'PENDING_PAYMENT',
            reservationExpiresAt: this.reservationExpiry(),
          },
        });
      }

      return tx.payment.update({
        where: unchangedPayment,
        data: {
          status: 'PENDING',
          method: nextMethod,
          installmentNumber: nextInstallmentNumber,
          totalInstallments: finalTotalInstallments,
          paidInstallments: paidCount,
          installmentHistory:
            historyWithPrevious as unknown as Prisma.InputJsonValue,
          voucherUrl: null,
          validatedAt: null,
          rejectedAt: null,
          rejectionReason: null,
          culqiOrderId: null,
          culqiChargeId: null,
          culqiEventId: null,
          ...clearChargeReconciliation,
          ...clearCulqiReview,
        },
        include: {
          enrollment: { include: { cohort: { include: { course: true } } } },
        },
      });
    });

    await this.notifyAdmissionTeam(
      `Nueva mensualidad (${nextInstallmentNumber}/${finalTotalInstallments}) iniciada`,
      `Un estudiante habilitó el pago de la Mensualidad ${nextInstallmentNumber} de ${finalTotalInstallments} (${nextMethod}) para ${payment.enrollment.cohort?.name || 'el curso'}.`,
      { paymentId: updated.id },
    );

    return {
      ...updated,
      operationNumber: operationNumber(updated.id),
    };
  }

  // ─── 7. Mis pagos (Estudiante) ──────────────────────────────────────────
  async getCheckoutReservation(userId: string, cohortId: string) {
    const payment = await this.prisma.payment.findFirst({
      where: {
        status: 'PENDING',
        enrollment: {
          userId,
          cohortId,
          deletedAt: null,
        },
        OR: [
          {
            enrollment: {
              status: 'PENDING_PAYMENT',
              reservationExpiresAt: { gt: new Date() },
            },
          },
          {
            paidInstallments: { gt: 0 },
            enrollment: { status: { in: ['ACTIVE', 'PENDING_AUTHORIZATION'] } },
          },
          expiredVoucherWhere(new Date()),
        ],
      },
      select: {
        id: true,
        method: true,
        amount: true,
        voucherUrl: true,
        totalInstallments: true,
        paidInstallments: true,
        enrollment: { select: { reservationExpiresAt: true } },
      },
    });
    if (!payment) return { reservation: null };
    return {
      reservation: {
        paymentId: payment.id,
        method: payment.method,
        amount: payment.amount,
        totalInstallments: payment.totalInstallments,
        paidInstallments: payment.paidInstallments,
        voucherUploaded: Boolean(payment.voucherUrl),
        expiresAt: payment.enrollment.reservationExpiresAt,
        operationNumber: operationNumber(payment.id),
      },
    };
  }

  async getMyPayments(
    userId: string,
    page = 1,
    limit = 20,
    paymentId?: string,
  ) {
    const pagination = normalizePagination(page, limit);
    const where = {
      enrollment: { userId },
      ...(paymentId ? { id: paymentId } : {}),
    };
    const [payments, total] = await Promise.all([
      this.prisma.payment.findMany({
        where,
        omit: { culqiReviewResolution: true, chargeReconcileCursor: true },
        include: {
          enrollment: { include: { cohort: { include: { course: true } } } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: pagination.skip,
        take: pagination.limit,
      }),
      this.prisma.payment.count({ where }),
    ]);
    return paginatedResult(
      payments.map((payment) => ({
        ...payment,
        operationNumber: operationNumber(payment.id),
      })),
      pagination.page,
      pagination.limit,
      total,
    );
  }

  async resolveCulqiReview(paymentId: string, resolution: string) {
    const note = resolution.trim();
    if (note.length < 5 || note.length > 500)
      throw new BadRequestException('Indica cómo se atendió el cargo de Culqi');
    const resolvedAt = new Date();
    const result = await this.prisma.payment.updateMany({
      where: {
        id: paymentId,
        culqiReviewRequiredAt: { not: null },
        culqiReviewResolvedAt: null,
      },
      data: { culqiReviewResolvedAt: resolvedAt, culqiReviewResolution: note },
    });
    if (!result.count)
      throw new ConflictException(
        'El cargo ya fue atendido o no está en revisión',
      );
    return { culqiReviewResolvedAt: resolvedAt, culqiReviewResolution: note };
  }

  async getVoucherReview(paymentId: string, installment?: number) {
    const result = await this.getAllPendingPayments(1, 1, false, { paymentId });
    const payment = result.data[0];
    if (!payment) throw new NotFoundException('No se encontró el pago');

    const outcome = voucherOutcome(payment, installment);
    const isCurrent =
      (installment ?? (payment.totalInstallments === 1 ? 1 : 0)) ===
      payment.installmentNumber;
    const expiry = payment.enrollment.reservationExpiresAt;
    const expiredReview =
      outcome === 'PENDING' &&
      !payment.paidInstallments &&
      ['YAPE', 'PLIN', 'EFECTIVO'].includes(payment.method) &&
      !payment.chargeAttemptKey &&
      !payment.culqiOrderId &&
      !payment.culqiChargeId &&
      !payment.culqiReviewRequiredAt &&
      payment.enrollment.status === 'PENDING_PAYMENT' &&
      Boolean(expiry && expiry <= new Date());
    return { outcome, expiredReview, payment: isCurrent ? payment : null };
  }

  // ─── 8. Pagos pendientes (Admin) ────────────────────────────────────────
  async getAllPendingPayments(
    page = 1,
    limit = 20,
    history = false,
    filters?: {
      search?: string;
      method?: PaymentMethod;
      review?: boolean;
      due?: boolean;
      expiredVouchers?: boolean;
      paymentId?: string;
    },
  ) {
    const pagination = normalizePagination(page, limit);
    const where: Prisma.PaymentWhereInput = filters?.paymentId
      ? { id: filters.paymentId, enrollment: { deletedAt: null } }
      : history
        ? { status: { in: ['COMPLETED', 'REJECTED'] } }
        : { status: 'PENDING' };
    if (filters?.due) {
      // Match the installment plan saved with the payment, even if the cohort price changed.
      where.status = 'COMPLETED';
      where.totalInstallments = { gt: 1 };
      where.paidInstallments = {
        lt: this.prisma.payment.fields.totalInstallments,
      };
      where.installmentNumber = {
        lt: this.prisma.payment.fields.totalInstallments,
      };
    }
    if (filters?.review) {
      where.culqiReviewRequiredAt = { not: null };
      where.culqiReviewResolvedAt = null;
    }
    const now = new Date();
    const includeSeats = Boolean(
      filters?.expiredVouchers || filters?.paymentId,
    );
    if (filters?.expiredVouchers)
      Object.assign(where, expiredVoucherWhere(now));
    if (filters?.method) where.method = filters.method;
    const search = filters?.search?.trim();
    if (search)
      where.OR = [
        ...Object.values(PaymentMethod)
          .filter((method) => method.includes(search.toUpperCase()))
          .map((method) => ({ method })),
        ...(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          search,
        )
          ? [{ id: search }]
          : []),
        {
          enrollment: {
            user: {
              OR: ['firstName', 'lastName', 'email', 'dni', 'phone'].map(
                (field) => ({
                  [field]: { contains: search, mode: 'insensitive' as const },
                }),
              ),
            },
          },
        },
        {
          enrollment: {
            cohort: {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { course: { name: { contains: search, mode: 'insensitive' } } },
              ],
            },
          },
        },
      ];
    const [payments, total] = await Promise.all([
      this.prisma.payment.findMany({
        where,
        include: {
          enrollment: {
            include: {
              cohort: {
                include: {
                  course: true,
                  ...(includeSeats
                    ? {
                        _count: {
                          select: {
                            enrollments: { where: activeEnrollmentWhere(now) },
                          },
                        },
                      }
                    : {}),
                },
              },
              user: {
                select: {
                  id: true,
                  email: true,
                  firstName: true,
                  lastName: true,
                  phone: true,
                  dni: true,
                },
              },
            },
          },
        },
        orderBy: filters?.review
          ? [{ culqiReviewRequiredAt: 'asc' }, { id: 'asc' }]
          : [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: pagination.skip,
        take: pagination.limit,
      }),
      this.prisma.payment.count({ where }),
    ]);
    return paginatedResult(
      payments.map((payment) => ({
        ...payment,
        operationNumber: operationNumber(payment.id),
        approvalVersion:
          payment.status === 'PENDING'
            ? paymentApprovalVersion(payment)
            : undefined,
        ...(includeSeats
          ? {
              availableSeats:
                payment.enrollment.cohort.isActive &&
                payment.enrollment.cohort.endDate >= now
                  ? Math.max(
                      0,
                      payment.enrollment.cohort.maxStudents -
                        (payment.enrollment.cohort._count?.enrollments ??
                          payment.enrollment.cohort.maxStudents),
                    )
                  : 0,
            }
          : {}),
      })),
      pagination.page,
      pagination.limit,
      total,
    );
  }
}
