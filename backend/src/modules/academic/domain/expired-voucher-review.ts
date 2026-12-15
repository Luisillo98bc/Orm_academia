import type { Prisma } from '@prisma/client';

export function expiredVoucherWhere(now: Date): Prisma.PaymentWhereInput {
  return {
    status: 'PENDING',
    method: { in: ['YAPE', 'PLIN', 'EFECTIVO'] },
    paidInstallments: 0,
    voucherUrl: { not: null },
    chargeAttemptKey: null,
    culqiOrderId: null,
    culqiChargeId: null,
    culqiReviewRequiredAt: null,
    enrollment: {
      deletedAt: null,
      status: 'PENDING_PAYMENT',
      reservationExpiresAt: { lte: now },
    },
  };
}
