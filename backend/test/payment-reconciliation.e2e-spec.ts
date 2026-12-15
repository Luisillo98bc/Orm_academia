import { PrismaClient } from '@prisma/client';
import axios from 'axios';
import { ConfigService } from '@nestjs/config';
import { NotificationsService } from '../src/modules/communication/notifications.service';
import { PaymentsService } from '../src/modules/academic/application/services/payments.service';

describe('Conciliación concurrente con PostgreSQL', () => {
  it('mantiene un único estado al competir un webhook y una conciliación', async () => {
    const db = new PrismaClient();
    const suffix = Date.now();
    const user = await db.user.create({
      data: {
        email: `race-${suffix}@example.invalid`,
        firstName: 'Prueba',
        lastName: 'Prueba',
        passwordHash: 'fixture',
      },
    });
    const course = await db.course.create({
      data: { code: `R${suffix}`, name: 'Prueba' },
    });
    const cohort = await db.cohort.create({
      data: {
        courseId: course.id,
        name: 'Prueba',
        startDate: new Date(),
        endDate: new Date(Date.now() + 86400000),
        price: 100,
      },
    });
    const enrollment = await db.enrollment.create({
      data: {
        userId: user.id,
        cohortId: cohort.id,
        status: 'PENDING_PAYMENT',
        reservationExpiresAt: new Date(Date.now() + 3600000),
      },
    });
    const payment = await db.payment.create({
      data: {
        enrollmentId: enrollment.id,
        amount: 100,
        method: 'TARJETA',
        status: 'PENDING',
        chargeAttemptKey: 'attempt',
      },
    });
    const oldMode = process.env.PAYMENTS_MODE;
    const oldKey = process.env.CULQI_SECRET_KEY;
    process.env.PAYMENTS_MODE = 'online';
    process.env.CULQI_SECRET_KEY = 'sk_test_fixture';
    const gateway = {
      sendNotificationToUser: jest.fn().mockResolvedValue(undefined),
    };
    const mail = { sendTransactionalEmail: jest.fn().mockResolvedValue(true) };
    const notifications = new NotificationsService(
      db as never,
      gateway as never,
      mail as never,
      new ConfigService(),
    );
    const service = new PaymentsService(
      db as never,
      {} as never,
      {} as never,
      { markPayment: jest.fn() } as never,
      notifications,
    );
    const charge = {
      id: 'charge-race',
      amount: 10000,
      currency_code: 'PEN',
      metadata: { paymentId: payment.id },
    };
    const listCharges = jest
      .spyOn(axios, 'get')
      .mockResolvedValue({ data: { data: [charge] } });
    jest.spyOn(service as never, 'verifyCulqiEvent').mockResolvedValue({
      type: 'charge.creation.succeeded',
      data: charge,
    } as never);
    try {
      const reconcile = (
        service as unknown as {
          reconcileCulqiPayment: (id: string) => Promise<unknown>;
        }
      ).reconcileCulqiPayment.bind(service);
      await Promise.allSettled([
        reconcile(payment.id),
        service.handleCulqiWebhook({ id: 'event-race' }),
      ]);
      expect(
        (await db.payment.findUniqueOrThrow({ where: { id: payment.id } }))
          .status,
      ).toBe('COMPLETED');
      expect(
        (
          await db.enrollment.findUniqueOrThrow({
            where: { id: enrollment.id },
          })
        ).status,
      ).toBe('ACTIVE');
      expect(
        await db.notification.count({
          where: { userId: user.id, title: 'Pago aprobado' },
        }),
      ).toBe(1);
      expect(
        await db.notificationDelivery.count({
          where: { userId: user.id, channel: 'EMAIL' },
        }),
      ).toBe(1);
      await db.enrollment.update({
        where: { id: enrollment.id },
        data: {
          status: 'PENDING_PAYMENT',
          reservationExpiresAt: new Date(Date.now() - 60_000),
        },
      });
      await db.payment.update({
        where: { id: payment.id },
        data: {
          status: 'PENDING',
          culqiChargeId: null,
          culqiEventId: null,
          chargeAttemptKey: 'late-attempt',
          paidInstallments: 0,
        },
      });
      listCharges.mockResolvedValueOnce({
        data: {
          data: [
            {
              ...charge,
              id: 'charge-late',
              metadata: { paymentId: payment.id, attemptKey: 'late-attempt' },
            },
          ],
        },
      });
      await expect(reconcile(payment.id)).rejects.toThrow(
        'requiere revisión manual',
      );
      const queue = await service.getAllPendingPayments(1, 20, true, {
        review: true,
      });
      expect(queue.data.map((item) => item.id)).toContain(payment.id);
      await expect(
        service.resolveCulqiReview(
          payment.id,
          'Devolución confirmada en Culqi',
        ),
      ).resolves.toMatchObject({
        culqiReviewResolution: 'Devolución confirmada en Culqi',
      });
      await expect(
        service.resolveCulqiReview(payment.id, 'Resolución duplicada'),
      ).rejects.toThrow('ya fue atendido');
      const remaining = await service.getAllPendingPayments(1, 20, true, {
        review: true,
      });
      expect(remaining.data.map((item) => item.id)).not.toContain(payment.id);
    } finally {
      jest.restoreAllMocks();
      if (oldMode === undefined) delete process.env.PAYMENTS_MODE;
      else process.env.PAYMENTS_MODE = oldMode;
      if (oldKey === undefined) delete process.env.CULQI_SECRET_KEY;
      else process.env.CULQI_SECRET_KEY = oldKey;
      await db.payment.delete({ where: { id: payment.id } });
      await db.enrollment.delete({ where: { id: enrollment.id } });
      await db.cohort.delete({ where: { id: cohort.id } });
      await db.course.delete({ where: { id: course.id } });
      await db.user.delete({ where: { id: user.id } });
      await db.$disconnect();
    }
  });
});
