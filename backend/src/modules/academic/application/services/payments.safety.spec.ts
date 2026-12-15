import { ConflictException } from '@nestjs/common';
import axios from 'axios';
import { PaymentsService } from './payments.service';
import { expiredVoucherWhere } from '../../domain/expired-voucher-review';

describe('payment safety regressions', () => {
  const oldMode = process.env.PAYMENTS_MODE;
  const oldKey = process.env.CULQI_SECRET_KEY;
  beforeEach(() => {
    process.env.PAYMENTS_MODE = 'online';
    process.env.CULQI_SECRET_KEY = 'sk_test_fixture';
  });
  afterEach(() => {
    jest.restoreAllMocks();
    if (oldMode === undefined) delete process.env.PAYMENTS_MODE;
    else process.env.PAYMENTS_MODE = oldMode;
    if (oldKey === undefined) delete process.env.CULQI_SECRET_KEY;
    else process.env.CULQI_SECRET_KEY = oldKey;
  });
  const payment = () => ({
    id: 'payment-1',
    status: 'PENDING',
    amount: '100.00',
    createdAt: new Date(),
    enrollmentId: 'enrollment-1',
    enrollment: {
      userId: 'student-1',
      reservationExpiresAt: new Date(Date.now() + 86_400_000),
      cohort: { name: 'Cohorte', course: { name: 'Curso' } },
    },
  });

  it('recupera la reserva o comprobante vencido del estudiante y la cohorte solicitada', async () => {
    const stored = {
      ...payment(),
      method: 'PLIN',
      totalInstallments: 3,
      voucherUrl: 'storage://local/vouchers/fixture.pdf',
    };
    const findFirst = jest
      .fn()
      .mockResolvedValueOnce(stored)
      .mockResolvedValueOnce(null);
    const service = new PaymentsService(
      { payment: { findFirst } } as never,
      {} as never,
      {} as never,
      {} as never,
    );
    await expect(
      service.getCheckoutReservation('student-1', 'cohort-1'),
    ).resolves.toMatchObject({
      reservation: {
        paymentId: stored.id,
        method: 'PLIN',
        amount: '100.00',
        totalInstallments: 3,
        voucherUploaded: true,
        expiresAt: stored.enrollment.reservationExpiresAt,
      },
    });
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: 'PENDING',
          enrollment: {
            userId: 'student-1',
            cohortId: 'cohort-1',
            deletedAt: null,
          },
          OR: [
            {
              enrollment: {
                status: 'PENDING_PAYMENT',
                reservationExpiresAt: { gt: expect.any(Date) as Date },
              },
            },
            {
              paidInstallments: { gt: 0 },
              enrollment: {
                status: { in: ['ACTIVE', 'PENDING_AUTHORIZATION'] },
              },
            },
            expect.objectContaining({
              ...expiredVoucherWhere(new Date()),
              enrollment: expect.objectContaining({
                status: 'PENDING_PAYMENT',
                reservationExpiresAt: { lte: expect.any(Date) as Date },
              }) as jest.AsymmetricMatcher,
            }) as jest.AsymmetricMatcher,
          ],
        },
      }),
    );
    await expect(
      service.getCheckoutReservation('student-2', 'cohort-1'),
    ).resolves.toEqual({ reservation: null });
  });

  it('registra un cargo conciliado tardío sin activar la matrícula', async () => {
    const stored = {
      ...payment(),
      chargeAttemptKey: 'attempt',
      enrollment: {
        ...payment().enrollment,
        reservationExpiresAt: new Date(Date.now() - 1000),
      },
    };
    const tx = {
      payment: {
        findUnique: jest.fn().mockResolvedValue(stored),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      enrollment: { update: jest.fn() },
    };
    const prisma = {
      payment: { findUnique: jest.fn().mockResolvedValue(stored) },
      $transaction: jest.fn((callback: (value: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    jest.spyOn(axios, 'get').mockResolvedValue({
      data: {
        data: [
          {
            id: 'charge-1',
            amount: 10000,
            currency_code: 'PEN',
            metadata: { paymentId: 'payment-1' },
          },
        ],
      },
    });
    const service = new PaymentsService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const reconcile = (
      service as unknown as {
        reconcileCulqiPayment: (id: string) => Promise<unknown>;
      }
    ).reconcileCulqiPayment.bind(service);
    await expect(reconcile('payment-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(tx.payment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'REJECTED',
          culqiChargeId: 'charge-1',
        }) as jest.AsymmetricMatcher,
      }),
    );
    expect(tx.enrollment.update).not.toHaveBeenCalled();
  });

  it('no reactiva un pago rechazado al recibir un webhook de cargo', async () => {
    const prisma = {
      payment: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({ ...payment(), status: 'REJECTED' }),
        update: jest.fn(),
      },
      $transaction: jest.fn(),
    };
    const service = new PaymentsService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
    );
    jest.spyOn(service as never, 'verifyCulqiEvent').mockResolvedValue({
      type: 'charge.creation.succeeded',
      data: { id: 'charge-1', metadata: { paymentId: 'payment-1' } },
    } as never);
    await expect(
      service.handleCulqiWebhook({ id: 'event-1' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.payment.update).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('never charges again when a stale attempt cannot be reconciled', async () => {
    const stored = {
      ...payment(),
      chargeAttemptKey: 'previous-attempt',
      chargeStartedAt: new Date(Date.now() - 3_600_000),
    };
    const prisma = {
      payment: {
        findUnique: jest.fn().mockResolvedValue(stored),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      $transaction: jest.fn(),
    };
    jest.spyOn(axios, 'get').mockResolvedValue({ data: { data: [] } });
    const post = jest.spyOn(axios, 'post');
    const service = new PaymentsService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
    );
    await expect(
      service.processChargeWithToken(
        'payment-1',
        'new-token',
        's@example.com',
        'student-1',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(post).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each([500, 502, 503, 504])(
    'keeps the charge attempt after an uncertain HTTP %i response',
    async (status) => {
      const tx = {
        payment: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      };
      const prisma = {
        payment: {
          findUnique: jest.fn().mockResolvedValue(payment()),
          update: jest.fn(),
        },
        $transaction: jest.fn((callback: (value: typeof tx) => unknown) =>
          callback(tx),
        ),
      };
      jest.spyOn(axios, 'post').mockRejectedValue({
        isAxiosError: true,
        response: { status, data: {} },
      });
      const service = new PaymentsService(
        prisma as never,
        {} as never,
        {} as never,
        {} as never,
      );
      await expect(
        service.processChargeWithToken(
          'payment-1',
          'token',
          's@example.com',
          'student-1',
        ),
      ).rejects.toThrow();
      expect(prisma.payment.update).not.toHaveBeenCalled();
    },
  );

  it('does not let concurrent approval and rejection overwrite each other', async () => {
    let status = 'PENDING';
    let enrollmentStatus = 'PENDING_PAYMENT';
    const tx = {
      payment: {
        findUnique: jest
          .fn()
          .mockImplementation(() => Promise.resolve({ ...payment(), status })),
        update: jest
          .fn()
          .mockImplementation(
            ({
              where,
              data,
            }: {
              where: { status?: string };
              data: { status: string };
            }) => {
              if (where.status && where.status !== status)
                return Promise.reject(new Error('State changed'));
              status = data.status;
              return Promise.resolve({ ...payment(), status });
            },
          ),
      },
      enrollment: {
        updateMany: jest
          .fn()
          .mockImplementation(({ data }: { data: { status: string } }) => {
            enrollmentStatus = data.status;
            return Promise.resolve({ count: 1 });
          }),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      user: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const prisma = {
      $transaction: jest.fn((callback: (value: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = new PaymentsService(
      prisma as never,
      {} as never,
      {} as never,
      { markPayment: jest.fn() } as never,
    );
    const results = await Promise.allSettled([
      service.approvePayment('payment-1'),
      service.rejectPayment('payment-1', 'Comprobante incorrecto'),
    ]);
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(status).toBe('COMPLETED');
    expect(enrollmentStatus).toBe('ACTIVE');
  });

  it('sends confirmations only after commit and keeps a successful approval if analytics fails', async () => {
    let committed = false;
    const tx = {
      payment: {
        findUnique: jest.fn().mockResolvedValue(payment()),
        update: jest
          .fn()
          .mockResolvedValue({ id: 'payment-1', status: 'COMPLETED' }),
      },
      enrollment: {
        updateMany: jest.fn(),
        findUnique: jest.fn().mockResolvedValue(payment().enrollment),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'student-1',
          email: 's@example.com',
          firstName: 'Ana',
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn(
        async (callback: (value: typeof tx) => Promise<unknown>) => {
          const result = await callback(tx);
          committed = true;
          return result;
        },
      ),
    };
    const publish = jest.fn(() => expect(committed).toBe(true));
    const notifications = {
      stagePaymentConfirmation: jest.fn(() => {
        expect(committed).toBe(false);
        return Promise.resolve(publish);
      }),
    };
    const analytics = {
      markPayment: jest.fn().mockRejectedValue(new Error('analytics down')),
    };
    const service = new PaymentsService(
      prisma as never,
      {} as never,
      {} as never,
      analytics as never,
      notifications as never,
    );
    await expect(service.approvePayment('payment-1')).resolves.toMatchObject({
      status: 'COMPLETED',
    });
    expect(notifications.stagePaymentConfirmation).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it('exige revisar el comprobante vigente y conserva el estado de la matrícula al cobrar otra cuota', async () => {
    const stored = {
      ...payment(),
      method: 'YAPE',
      updatedAt: new Date(),
      installmentNumber: 2,
      totalInstallments: 3,
      paidInstallments: 1,
      voucherUrl: null as string | null,
      enrollment: { ...payment().enrollment, status: 'SUSPENDED' },
    };
    const paymentModel = {
      findUnique: jest.fn().mockResolvedValue(stored),
      findMany: jest.fn().mockResolvedValue([stored]),
      count: jest.fn().mockResolvedValue(1),
      update: jest
        .fn()
        .mockResolvedValue({ id: stored.id, status: 'COMPLETED' }),
    };
    const tx = {
      payment: paymentModel,
      enrollment: {
        updateMany: jest.fn(),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      user: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const prisma = {
      payment: paymentModel,
      $transaction: (callback: (client: typeof tx) => unknown) => callback(tx),
    };
    const service = new PaymentsService(
      prisma as never,
      {} as never,
      {} as never,
      { markPayment: jest.fn() } as never,
    );

    await expect(service.approvePayment(stored.id)).rejects.toThrow(
      'necesita un comprobante',
    );
    stored.voucherUrl = 'storage://local/vouchers/first.pdf';
    const first = (await service.getAllPendingPayments()).data[0];
    stored.voucherUrl = 'storage://local/vouchers/replacement.pdf';
    await expect(
      service.approvePayment(stored.id, first.approvalVersion),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(paymentModel.update).not.toHaveBeenCalled();

    const reviewed = (await service.getAllPendingPayments()).data[0];
    await expect(
      service.approvePayment(stored.id, reviewed.approvalVersion),
    ).resolves.toMatchObject({ status: 'COMPLETED' });
    expect(paymentModel.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          voucherUrl: stored.voucherUrl,
          installmentNumber: 2,
        }) as jest.AsymmetricMatcher,
      }),
    );
    expect(tx.enrollment.updateMany).not.toHaveBeenCalled();
  });

  it('rota los pagos sin coincidencia y concilia cargos fuera de la primera página', async () => {
    const stale = new Date(Date.now() - 3_600_000);
    const rows = Array.from({ length: 51 }, (_, i) => ({
      ...payment(),
      id: 'payment-' + i,
      chargeAttemptKey: 'active',
      chargeStartedAt: stale,
      chargeReconcileAfter: new Date(0),
    }));
    const model = {
      findMany: jest.fn(() =>
        Promise.resolve(
          rows
            .filter((row) => row.chargeReconcileAfter.getTime() <= Date.now())
            .slice(0, 50),
        ),
      ),
      findUnique: jest.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(rows.find((row) => row.id === where.id)),
      ),
      updateMany: jest.fn(
        ({
          where,
          data,
        }: {
          where: { id: string };
          data: { chargeReconcileAfter?: Date };
        }) => {
          const row = rows.find((item) => item.id === where.id);
          if (row && data.chargeReconcileAfter)
            row.chargeReconcileAfter = data.chargeReconcileAfter;
          return Promise.resolve({ count: Number(!!row) });
        },
      ),
    };
    const tx = { payment: model, enrollment: { updateMany: jest.fn() } };
    const prisma = {
      payment: model,
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const provider = jest
      .spyOn(axios, 'get')
      .mockResolvedValue({ data: { data: [] } });
    const service = new PaymentsService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
    );
    await expect(service.reconcilePendingCulqiPayments()).resolves.toEqual({
      inspected: 50,
      reconciled: 0,
      failed: 0,
    });
    provider.mockResolvedValueOnce({
      data: {
        data: [],
        paging: { next: 'next', cursors: { after: 'cursor-next' } },
      },
    });
    provider.mockResolvedValueOnce({
      data: {
        data: [
          {
            id: 'charge-50',
            amount: 10000,
            currency_code: 'PEN',
            metadata: { paymentId: 'payment-50' },
          },
        ],
      },
    });
    await expect(service.reconcilePendingCulqiPayments()).resolves.toEqual({
      inspected: 1,
      reconciled: 1,
      failed: 0,
    });
    expect(provider).toHaveBeenLastCalledWith(
      expect.stringContaining('after=cursor-next'),
      expect.any(Object),
    );
    expect(tx.enrollment.updateMany).toHaveBeenCalledTimes(1);
  });
});
