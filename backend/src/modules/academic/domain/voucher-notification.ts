import type { PaymentStatus } from '@prisma/client';

export type VoucherOutcome =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'UNAVAILABLE';

export function voucherNotificationUrl(
  paymentId: string,
  installment?: number,
) {
  const query = new URLSearchParams({ voucher: paymentId });
  if (installment !== undefined) query.set('installment', String(installment));
  return `/dashboard/admissions?${query}`;
}

export function voucherNotificationTarget(notification: {
  type: string | null;
  title: string;
  actionUrl: string | null;
}) {
  if (notification.type !== 'admissions_enrollment' || !notification.actionUrl)
    return null;

  const [path, query] = notification.actionUrl.split('?', 2);
  const params = new URLSearchParams(query);
  const legacy =
    path === '/dashboard/payments' &&
    notification.title === 'Comprobante de pago recibido' &&
    params.get('view') === 'pending';
  if (path !== '/dashboard/admissions' && !legacy) return null;
  const paymentId = params.get(legacy ? 'search' : 'voucher');
  if (
    !paymentId ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      paymentId,
    )
  )
    return null;

  const installment = Number(params.get('installment'));
  return {
    paymentId,
    installment:
      Number.isSafeInteger(installment) && installment > 0
        ? installment
        : undefined,
    legacy,
  };
}

export function voucherOutcome(
  payment: {
    installmentNumber: number;
    totalInstallments: number;
    paidInstallments: number;
    status: PaymentStatus;
    voucherUrl: string | null;
  },
  installment?: number,
): VoucherOutcome {
  const requested = installment ?? (payment.totalInstallments === 1 ? 1 : 0);
  if (requested < 1 || requested > payment.installmentNumber)
    return 'UNAVAILABLE';
  if (requested <= payment.paidInstallments) return 'APPROVED';
  if (requested !== payment.installmentNumber) return 'UNAVAILABLE';
  if (payment.status === 'COMPLETED') return 'APPROVED';
  if (payment.status === 'REJECTED') return 'REJECTED';
  return payment.voucherUrl ? 'PENDING' : 'UNAVAILABLE';
}
