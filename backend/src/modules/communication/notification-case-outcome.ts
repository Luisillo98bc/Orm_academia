import type { Notification } from '@prisma/client';
import type { PrismaService } from '../../shared/infrastructure/prisma/prisma.service';
import {
  voucherNotificationTarget,
  voucherNotificationUrl,
  voucherOutcome,
  type VoucherOutcome,
} from '../academic/domain/voucher-notification';

export type CaseOutcomeStatus = 'PENDING' | 'HANDLED' | 'UNAVAILABLE';

export interface CaseOutcome {
  status: CaseOutcomeStatus;
  label: string;
  detail?: string;
}

export interface NotificationOutcomeScope {
  userId: string;
  payments: boolean;
  prospects: boolean;
  enrollments: boolean;
  supportAll: boolean;
  contractsAll: boolean;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value?: string | null): value is string {
  return Boolean(value && UUID_PATTERN.test(value));
}

function parseTargetUrl(actionUrl: string | null) {
  if (!actionUrl || !actionUrl.startsWith('/dashboard')) return null;
  const [pathname, query = ''] = actionUrl.split('?', 2);
  const path = pathname.split('#', 1)[0];
  return { path, params: new URLSearchParams(query) };
}

function personName(
  user?: {
    firstName: string;
    lastName: string;
  } | null,
) {
  if (!user) return undefined;
  const full = `${user.firstName} ${user.lastName}`.trim();
  return full || undefined;
}

const prospectStatusLabels: Record<string, string> = {
  NEW: 'Nuevo',
  CONTACTED: 'Contactado',
  INTERESTED: 'Interesado',
  ENROLLED: 'Matriculado',
  LOST: 'Descartado',
};

const enrollmentStatusLabels: Record<string, string> = {
  ACTIVE: 'Matrícula activa',
  COMPLETED: 'Curso completado',
  SUSPENDED: 'Matrícula suspendida',
  DROPPED: 'Matrícula retirada',
  PENDING_PAYMENT: 'Pago pendiente',
  PENDING_AUTHORIZATION: 'Matrícula pendiente',
};

const ticketStatusLabels: Record<string, string> = {
  OPEN: 'Abierto',
  IN_PROGRESS: 'En atención',
  WAITING_USER: 'Esperando respuesta',
  RESOLVED: 'Resuelto',
  CLOSED: 'Cerrado',
};

const contractStatusLabels: Record<string, string> = {
  DRAFT: 'En borrador',
  SENT: 'Pendiente de firma',
  SIGNED: 'Firmado · pendiente de aprobación',
  REJECTED: 'Devuelto para corrección',
  APPROVED: 'Contrato aprobado',
  EXPIRED: 'Contrato vencido',
  CANCELLED: 'Contrato cancelado',
};

const voucherOutcomeToCase: Record<
  VoucherOutcome,
  { status: CaseOutcomeStatus; label: string }
> = {
  PENDING: { status: 'PENDING', label: 'Pendiente de revisión' },
  APPROVED: { status: 'HANDLED', label: 'Pago aprobado' },
  REJECTED: { status: 'HANDLED', label: 'Revisión cerrada' },
  UNAVAILABLE: { status: 'UNAVAILABLE', label: 'Comprobante no disponible' },
};

export async function enrichNotificationsWithOutcomes(
  prisma: PrismaService,
  notifications: Notification[],
  scope: NotificationOutcomeScope,
) {
  const voucherTargets = scope.payments
    ? notifications.map(voucherNotificationTarget)
    : notifications.map(() => null);

  const parsed = notifications.map((n) => parseTargetUrl(n.actionUrl));

  const voucherPaymentIds = new Set<string>();
  const adminPaymentIds = new Set<string>();
  const myPaymentIds = new Set<string>();
  const prospectIds = new Set<string>();
  const enrollmentIds = new Set<string>();
  const ticketIds = new Set<string>();
  const contractIds = new Set<string>();
  const myContractIds = new Set<string>();

  notifications.forEach((n, index) => {
    const voucher = voucherTargets[index];
    if (voucher) {
      voucherPaymentIds.add(voucher.paymentId);
      return;
    }
    const target = parsed[index];
    if (!target) return;
    if (target.path === '/dashboard/payments' && scope.payments) {
      const id = target.params.get('paymentId') ?? target.params.get('search');
      if (isUuid(id)) adminPaymentIds.add(id);
    } else if (target.path === '/dashboard/my-payments') {
      const id = target.params.get('paymentId');
      if (isUuid(id)) myPaymentIds.add(id);
    } else if (target.path === '/dashboard/prospects' && scope.prospects) {
      const id = target.params.get('prospect');
      if (isUuid(id)) prospectIds.add(id);
    } else if (
      target.path === '/dashboard/rrhh/enrollments' &&
      scope.enrollments
    ) {
      const id = target.params.get('enrollment');
      if (isUuid(id)) enrollmentIds.add(id);
    } else if (target.path === '/dashboard/support') {
      const id = target.params.get('ticket');
      if (isUuid(id)) ticketIds.add(id);
    } else if (
      target.path === '/dashboard/rrhh/contracts' &&
      scope.contractsAll
    ) {
      const id = target.params.get('contract');
      if (isUuid(id)) contractIds.add(id);
    } else if (target.path === '/dashboard/my-contracts') {
      const id = target.params.get('contract');
      if (isUuid(id)) myContractIds.add(id);
    }
  });

  const allPaymentIds = [
    ...new Set([...voucherPaymentIds, ...adminPaymentIds, ...myPaymentIds]),
  ];

  const [payments, prospects, enrollments, tickets, contracts] =
    await Promise.all([
      allPaymentIds.length && typeof prisma.payment?.findMany === 'function'
        ? prisma.payment.findMany({
            where: {
              id: { in: allPaymentIds },
              enrollment: { deletedAt: null },
            },
            select: {
              id: true,
              installmentNumber: true,
              totalInstallments: true,
              paidInstallments: true,
              status: true,
              voucherUrl: true,
              rejectionReason: true,
              culqiReviewRequiredAt: true,
              culqiReviewResolvedAt: true,
              culqiReviewResolution: true,
              enrollment: { select: { userId: true } },
            },
          })
        : Promise.resolve([]),
      prospectIds.size && typeof prisma.prospect?.findMany === 'function'
        ? prisma.prospect.findMany({
            where: { id: { in: [...prospectIds] } },
            select: {
              id: true,
              status: true,
              lastContactAt: true,
              nextFollowUpAt: true,
              assignedTo: { select: { firstName: true, lastName: true } },
              enrollment: { select: { status: true, deletedAt: true } },
            },
          })
        : Promise.resolve([]),
      enrollmentIds.size && typeof prisma.enrollment?.findMany === 'function'
        ? prisma.enrollment.findMany({
            where: { id: { in: [...enrollmentIds] } },
            select: {
              id: true,
              status: true,
              deletedAt: true,
              payment: { select: { status: true } },
            },
          })
        : Promise.resolve([]),
      ticketIds.size && typeof prisma.supportTicket?.findMany === 'function'
        ? prisma.supportTicket.findMany({
            where: {
              id: { in: [...ticketIds] },
              ...(scope.supportAll ? {} : { requesterId: scope.userId }),
            },
            select: {
              id: true,
              status: true,
              assignee: { select: { firstName: true, lastName: true } },
            },
          })
        : Promise.resolve([]),
      (contractIds.size || myContractIds.size) &&
      typeof prisma.contract?.findMany === 'function'
        ? prisma.contract.findMany({
            where: {
              id: { in: [...new Set([...contractIds, ...myContractIds])] },
              ...(scope.contractsAll
                ? {}
                : { worker: { userId: scope.userId } }),
            },
            select: {
              id: true,
              status: true,
              rejectionReason: true,
              worker: { select: { userId: true } },
            },
          })
        : Promise.resolve([]),
    ]);

  const paymentById = new Map(payments.map((p) => [p.id, p]));
  const prospectById = new Map(prospects.map((p) => [p.id, p]));
  const enrollmentById = new Map(enrollments.map((e) => [e.id, e]));
  const ticketById = new Map(tickets.map((t) => [t.id, t]));
  const contractById = new Map(contracts.map((c) => [c.id, c]));

  return notifications.map((notification, index) => {
    const voucherTarget = voucherTargets[index];
    if (voucherTarget) {
      const payment = paymentById.get(voucherTarget.paymentId);
      const outcome = payment
        ? voucherOutcome(payment, voucherTarget.installment)
        : ('UNAVAILABLE' as const);
      const mapped = voucherOutcomeToCase[outcome];
      return {
        ...notification,
        actionUrl: voucherTarget.legacy
          ? voucherNotificationUrl(voucherTarget.paymentId)
          : notification.actionUrl,
        voucherOutcome: outcome,
        caseOutcome: {
          status: mapped.status,
          label: mapped.label,
          ...(outcome === 'REJECTED' && payment?.rejectionReason
            ? { detail: payment.rejectionReason }
            : {}),
        } satisfies CaseOutcome,
      };
    }

    const target = parsed[index];
    if (!target) return notification;

    let caseOutcome: CaseOutcome | undefined;

    if (target.path === '/dashboard/payments' && scope.payments) {
      const id = target.params.get('paymentId') ?? target.params.get('search');
      if (isUuid(id)) {
        const payment = paymentById.get(id);
        if (!payment) {
          caseOutcome = {
            status: 'UNAVAILABLE',
            label: 'Pago no disponible',
          };
        } else if (payment.culqiReviewRequiredAt) {
          caseOutcome = payment.culqiReviewResolvedAt
            ? {
                status: 'HANDLED',
                label: 'Revisión de Culqi atendida',
                ...(payment.culqiReviewResolution
                  ? { detail: payment.culqiReviewResolution }
                  : {}),
              }
            : { status: 'PENDING', label: 'Requiere revisión Culqi' };
        } else if (payment.status === 'COMPLETED') {
          caseOutcome = { status: 'HANDLED', label: 'Pago aprobado' };
        } else if (payment.status === 'REJECTED') {
          caseOutcome = {
            status: 'HANDLED',
            label: 'Pago rechazado',
            ...(payment.rejectionReason
              ? { detail: payment.rejectionReason }
              : {}),
          };
        } else {
          caseOutcome = { status: 'PENDING', label: 'Pendiente de revisión' };
        }
      }
    } else if (target.path === '/dashboard/my-payments') {
      const id = target.params.get('paymentId');
      if (isUuid(id)) {
        const payment = paymentById.get(id);
        if (payment && payment.enrollment?.userId === scope.userId) {
          if (payment.status === 'COMPLETED') {
            caseOutcome = { status: 'HANDLED', label: 'Pago aprobado' };
          } else if (payment.status === 'REJECTED') {
            caseOutcome = {
              status: 'HANDLED',
              label: 'Pago rechazado',
              ...(payment.rejectionReason
                ? { detail: payment.rejectionReason }
                : {}),
            };
          } else {
            caseOutcome = {
              status: 'PENDING',
              label: payment.voucherUrl
                ? 'Comprobante en validación'
                : 'Pendiente de pago',
            };
          }
        }
      }
    } else if (target.path === '/dashboard/prospects' && scope.prospects) {
      const id = target.params.get('prospect');
      if (isUuid(id)) {
        const prospect = prospectById.get(id);
        if (!prospect) {
          caseOutcome = {
            status: 'UNAVAILABLE',
            label: 'Prospecto no encontrado',
          };
        } else {
          const advisor = personName(prospect.assignedTo);
          const enrolled =
            prospect.status === 'ENROLLED' ||
            (prospect.enrollment &&
              !prospect.enrollment.deletedAt &&
              ['ACTIVE', 'COMPLETED'].includes(prospect.enrollment.status));
          if (enrolled) {
            caseOutcome = {
              status: 'HANDLED',
              label: 'Ya matriculado',
              ...(advisor ? { detail: `Atendido por ${advisor}` } : {}),
            };
          } else if (prospect.status === 'LOST') {
            caseOutcome = {
              status: 'HANDLED',
              label: 'Descartado',
              ...(advisor ? { detail: `Por ${advisor}` } : {}),
            };
          } else if (prospect.status !== 'NEW' || prospect.lastContactAt) {
            caseOutcome = {
              status: 'HANDLED',
              label: `Atendido · ${prospectStatusLabels[prospect.status] ?? prospect.status}`,
              ...(advisor ? { detail: `Responsable: ${advisor}` } : {}),
            };
          } else if (advisor) {
            caseOutcome = {
              status: 'PENDING',
              label: 'Asignado · sin contacto aún',
              detail: `Responsable: ${advisor}`,
            };
          } else {
            caseOutcome = {
              status: 'PENDING',
              label: 'Sin responsable · pendiente de contacto',
            };
          }
        }
      }
    } else if (
      target.path === '/dashboard/rrhh/enrollments' &&
      scope.enrollments
    ) {
      const id = target.params.get('enrollment');
      if (isUuid(id)) {
        const enrollment = enrollmentById.get(id);
        if (!enrollment || enrollment.deletedAt) {
          caseOutcome = {
            status: 'UNAVAILABLE',
            label: 'Matrícula retirada',
          };
        } else if (enrollment.status === 'PENDING_PAYMENT') {
          caseOutcome = {
            status: 'PENDING',
            label:
              enrollment.payment?.status === 'REJECTED'
                ? 'Pago rechazado · pendiente de regularizar'
                : 'Pendiente de pago',
          };
        } else {
          caseOutcome = {
            status: 'HANDLED',
            label:
              enrollmentStatusLabels[enrollment.status] ?? enrollment.status,
          };
        }
      }
    } else if (target.path === '/dashboard/support') {
      const id = target.params.get('ticket');
      if (isUuid(id)) {
        const ticket = ticketById.get(id);
        if (ticket) {
          const assignee = personName(ticket.assignee);
          if (ticket.status === 'RESOLVED' || ticket.status === 'CLOSED') {
            caseOutcome = {
              status: 'HANDLED',
              label: `Ticket ${ticketStatusLabels[ticket.status]?.toLowerCase() ?? ticket.status}`,
              ...(assignee ? { detail: `Atendido por ${assignee}` } : {}),
            };
          } else if (ticket.status === 'OPEN') {
            caseOutcome = {
              status: 'PENDING',
              label: assignee ? 'Asignado · en espera' : 'Ticket abierto',
              ...(assignee ? { detail: `Responsable: ${assignee}` } : {}),
            };
          } else {
            caseOutcome = {
              status: 'HANDLED',
              label: ticketStatusLabels[ticket.status] ?? ticket.status,
              ...(assignee ? { detail: `Atendido por ${assignee}` } : {}),
            };
          }
        }
      }
    } else if (
      (target.path === '/dashboard/rrhh/contracts' && scope.contractsAll) ||
      target.path === '/dashboard/my-contracts'
    ) {
      const id = target.params.get('contract');
      if (isUuid(id)) {
        const contract = contractById.get(id);
        if (
          contract &&
          (scope.contractsAll || contract.worker.userId === scope.userId)
        ) {
          const done = ['APPROVED', 'CANCELLED', 'EXPIRED'].includes(
            contract.status,
          );
          const handledInMyView =
            target.path === '/dashboard/my-contracts' &&
            contract.status === 'SIGNED';
          caseOutcome = {
            status: done || handledInMyView ? 'HANDLED' : 'PENDING',
            label: contractStatusLabels[contract.status] ?? contract.status,
            ...(contract.status === 'REJECTED' && contract.rejectionReason
              ? { detail: contract.rejectionReason }
              : {}),
          };
        }
      }
    }

    return caseOutcome ? { ...notification, caseOutcome } : notification;
  });
}
