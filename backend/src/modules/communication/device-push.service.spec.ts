import { ConfigService } from '@nestjs/config';
import * as webPush from 'web-push';
import { DevicePushService } from './device-push.service';
import { voucherNotificationUrl } from '../academic/domain/voucher-notification';

jest.mock('web-push', () => ({ sendNotification: jest.fn() }));

describe('DevicePushService delivery queue', () => {
  const config = new ConfigService({
    WEB_PUSH_PUBLIC_KEY: 'public-test',
    WEB_PUSH_PRIVATE_KEY: 'private-test',
    WEB_PUSH_SUBJECT: 'mailto:push@example.invalid',
  });
  const prisma = {
    webPushSubscription: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      deleteMany: jest.fn(),
    },
    notificationDelivery: { findMany: jest.fn(), updateMany: jest.fn() },
    notificationPreference: { findUnique: jest.fn() },
  };
  const service = new DevicePushService(prisma as never, config);
  const now = new Date('2026-12-14T16:00:00Z');
  const notification = {
    id: 'notification-id',
    type: 'admissions_prospect',
    actionUrl: '/dashboard/prospects',
  };
  const job = {
    id: 'delivery-id',
    userId: 'user-id',
    recipient: 'subscription-id',
    attempts: 0,
    createdAt: now,
    nextAttemptAt: now,
    notification,
  };
  const subscription = {
    id: 'subscription-id',
    userId: 'user-id',
    endpoint: 'https://fcm.googleapis.com/fcm/send/example',
    p256dh: 'p256dh',
    auth: 'auth',
  };
  const sender = jest.mocked(webPush.sendNotification);

  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers().setSystemTime(now);
    prisma.webPushSubscription.findMany.mockResolvedValue([subscription]);
    prisma.webPushSubscription.findFirst.mockResolvedValue(subscription);
    prisma.notificationPreference.findUnique.mockResolvedValue(null);
    prisma.notificationDelivery.findMany.mockResolvedValue([job]);
    prisma.notificationDelivery.updateMany.mockResolvedValue({ count: 1 });
  });

  afterEach(() => jest.useRealTimers());

  it('stores a job per device without exposing the push endpoint in the delivery', async () => {
    await expect(
      service.stageDeliveries(prisma as never, job.userId),
    ).resolves.toEqual([
      {
        userId: job.userId,
        channel: 'PUSH',
        recipient: subscription.id,
        nextAttemptAt: now,
      },
    ]);
  });

  it('schedules a retry for a temporary rejection and records a later acceptance', async () => {
    sender.mockRejectedValueOnce({ statusCode: 503 });
    await service.processPending(notification.id);
    const retryAt = new Date(now.getTime() + 30_000);
    expect(prisma.notificationDelivery.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: {
          status: 'PENDING',
          nextAttemptAt: retryAt,
          sentAt: null,
          errorMessage: 'Web Push HTTP 503',
        },
      }),
    );
    jest.setSystemTime(retryAt);
    prisma.notificationDelivery.findMany.mockResolvedValueOnce([
      { ...job, attempts: 1, nextAttemptAt: retryAt },
    ]);
    await service.processPending();
    expect(prisma.notificationDelivery.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: {
          status: 'SENT',
          nextAttemptAt: null,
          sentAt: retryAt,
          errorMessage: null,
        },
      }),
    );
    const tags = sender.mock.calls.map(
      ([, payload]) => (JSON.parse(payload as string) as { tag: string }).tag,
    );
    expect(tags).toEqual([notification.id, notification.id]);
  });

  it('suppresses a delivery already claimed by another process', async () => {
    prisma.notificationDelivery.updateMany.mockResolvedValueOnce({ count: 0 });
    await service.processPending();
    expect(sender).not.toHaveBeenCalled();
  });

  it('keeps the exact voucher and installment in the device link', async () => {
    const actionUrl = voucherNotificationUrl(
      'ae96f458-e440-46d1-8073-aa49c6bcd7d9',
      2,
    );
    prisma.notificationDelivery.findMany.mockResolvedValueOnce([
      {
        ...job,
        notification: {
          ...notification,
          type: 'admissions_enrollment',
          actionUrl,
        },
      },
    ]);
    await service.processPending();
    const [, payload] = sender.mock.calls[0];
    expect(JSON.parse(payload as string) as { url: string }).toMatchObject({
      url: '/dashboard/admissions?voucher=ae96f458-e440-46d1-8073-aa49c6bcd7d9&installment=2',
      body: 'Abre el campus para ver el detalle.',
    });
  });

  it('retires expired subscriptions and stops retrying them', async () => {
    sender.mockRejectedValueOnce({ statusCode: 410 });
    await service.processPending();
    expect(prisma.webPushSubscription.deleteMany).toHaveBeenCalledWith({
      where: subscription,
    });
    expect(prisma.notificationDelivery.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: {
          status: 'SKIPPED',
          nextAttemptAt: null,
          sentAt: null,
          errorMessage: 'Suscripción de dispositivo vencida',
        },
      }),
    );
  });
});
