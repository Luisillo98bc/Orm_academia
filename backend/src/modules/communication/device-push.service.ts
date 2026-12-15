import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../shared/infrastructure/prisma/prisma.service';
import { IsString, Length, Matches, MaxLength } from 'class-validator';
import * as webPush from 'web-push';
import { randomUUID } from 'node:crypto';
import type {
  NotificationDelivery,
  Prisma,
  WebPushSubscription,
} from '@prisma/client';

export class DevicePushEndpointDto {
  @IsString()
  @MaxLength(2048)
  endpoint!: string;
}

export class DevicePushSubscriptionDto extends DevicePushEndpointDto {
  @Matches(/^[A-Za-z0-9_-]+$/)
  @Length(87, 87)
  p256dh!: string;

  @Matches(/^[A-Za-z0-9_-]+$/)
  @Length(22, 22)
  auth!: string;
}

function supportedEndpoint(endpoint: string) {
  try {
    const url = new URL(endpoint);
    const host = url.hostname;
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.hash &&
      url.href === endpoint &&
      (host === 'fcm.googleapis.com' ||
        host === 'updates.push.services.mozilla.com' ||
        host === 'web.push.apple.com' ||
        host.endsWith('.push.apple.com') ||
        host === 'wns.windows.com' ||
        host.endsWith('.notify.windows.com'))
    );
  } catch {
    return false;
  }
}

const safeTitles: Record<string, string> = {
  admissions_prospect: 'Nueva solicitud de información',
  admissions_signup: 'Nuevo registro en la academia',
  admissions_enrollment: 'Nuevo aviso de matrícula o pago',
  payment: 'Novedades de tu matrícula o pago',
  support: 'Novedades de soporte',
  message: 'Nuevo mensaje en el campus',
  device_test: 'Aviso de prueba de la academia',
};

const pushLifetimeMs = 60 * 60_000;
const pushMaxAttempts = 3;
const pushClaimMs = 60_000;
type PushNotification = {
  id: string;
  type?: string | null;
  actionUrl?: string | null;
};
type PushResult = {
  status: 'SENT' | 'SKIPPED' | 'FAILED';
  errorMessage?: string;
  retryable?: boolean;
};

@Injectable()
export class DevicePushService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DevicePushService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit() {
    if (!this.vapidDetails || this.config.get('NODE_ENV') === 'test') return;
    this.timer = setInterval(() => {
      void this.processPending().catch(() => {
        this.logger.warn(
          'No se pudo procesar la cola de avisos para dispositivos',
        );
      });
    }, 10_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  private get vapidDetails() {
    const publicKey = this.config.get<string>('WEB_PUSH_PUBLIC_KEY')?.trim();
    const privateKey = this.config.get<string>('WEB_PUSH_PRIVATE_KEY')?.trim();
    const subject = this.config.get<string>('WEB_PUSH_SUBJECT')?.trim();
    return publicKey && privateKey && subject
      ? { publicKey, privateKey, subject }
      : undefined;
  }

  configuration() {
    return { publicKey: this.vapidDetails?.publicKey ?? null };
  }

  async subscribe(userId: string, dto: DevicePushSubscriptionDto) {
    if (!this.vapidDetails)
      throw new ServiceUnavailableException(
        'Los avisos de dispositivo no están disponibles',
      );
    if (
      !supportedEndpoint(dto.endpoint) ||
      Buffer.from(dto.p256dh, 'base64url')[0] !== 4
    ) {
      throw new BadRequestException('Suscripción de dispositivo no válida');
    }
    const { endpoint, p256dh, auth } = dto;
    const updated = { userId, p256dh, auth };
    await this.prisma.webPushSubscription.upsert({
      where: { endpoint },
      create: { endpoint, ...updated },
      update: updated,
    });
    return { active: true };
  }

  async unsubscribe(userId: string, { endpoint }: DevicePushEndpointDto) {
    await this.prisma.webPushSubscription.deleteMany({
      where: { userId, endpoint },
    });
    return { active: false };
  }

  async status(userId: string, { endpoint }: DevicePushEndpointDto) {
    const subscription = await this.prisma.webPushSubscription.findFirst({
      where: { userId, endpoint },
      select: { id: true },
    });
    return { active: Boolean(subscription) };
  }

  async stageDeliveries(db: Prisma.TransactionClient, userId: string) {
    if (!this.vapidDetails) return [];
    const subscriptions = await db.webPushSubscription.findMany({
      where: { userId, user: { isActive: true, deletedAt: null } },
      select: { id: true },
    });
    const nextAttemptAt = new Date();
    return subscriptions.map(
      ({ id }): Prisma.NotificationDeliveryCreateManyNotificationInput => ({
        userId,
        channel: 'PUSH',
        recipient: id,
        nextAttemptAt,
      }),
    );
  }

  async processPending(notificationId?: string) {
    if (!this.vapidDetails) return;
    const jobs = await this.prisma.notificationDelivery.findMany({
      where: {
        channel: 'PUSH',
        status: 'PENDING',
        notificationId,
        nextAttemptAt: { lte: new Date() },
      },
      include: {
        notification: { select: { id: true, type: true, actionUrl: true } },
      },
      orderBy: { nextAttemptAt: 'asc' },
      take: 20,
    });
    const results = await Promise.allSettled(
      jobs.map((job) => this.processDelivery(job)),
    );
    if (results.some((result) => result.status === 'rejected'))
      this.logger.warn('No se pudo actualizar un aviso para dispositivo');
  }

  private async processDelivery(
    delivery: NotificationDelivery & { notification: PushNotification | null },
  ) {
    const now = new Date();
    const where = {
      id: delivery.id,
      status: 'PENDING' as const,
      attempts: delivery.attempts,
      nextAttemptAt: delivery.nextAttemptAt,
    };
    if (
      now.getTime() - delivery.createdAt.getTime() >= pushLifetimeMs ||
      delivery.attempts >= pushMaxAttempts ||
      !delivery.notification
    ) {
      await this.prisma.notificationDelivery.updateMany({
        where,
        data: {
          status: 'FAILED',
          nextAttemptAt: null,
          errorMessage: 'Plazo o intentos de entrega agotados',
        },
      });
      return;
    }

    const attempts = delivery.attempts + 1;
    const claimedUntil = new Date(now.getTime() + pushClaimMs);
    const claim = await this.prisma.notificationDelivery.updateMany({
      where,
      data: { attempts, nextAttemptAt: claimedUntil },
    });
    if (!claim.count) return;

    const subscription = await this.prisma.webPushSubscription.findFirst({
      where: {
        id: delivery.recipient,
        userId: delivery.userId,
        user: { isActive: true, deletedAt: null },
      },
    });
    const preferences =
      subscription &&
      (await this.prisma.notificationPreference.findUnique({
        where: { userId: delivery.userId },
        select: { pushEnabled: true },
      }));
    const result: PushResult =
      subscription && preferences?.pushEnabled !== false
        ? await this.deliver(subscription, delivery.notification)
        : {
            status: 'SKIPPED',
            errorMessage: 'Dispositivo desactivado o avisos deshabilitados',
          };
    const retry = result.retryable && attempts < pushMaxAttempts;
    await this.prisma.notificationDelivery.updateMany({
      where: { ...where, attempts, nextAttemptAt: claimedUntil },
      data: {
        status: retry ? 'PENDING' : result.status,
        nextAttemptAt: retry
          ? new Date(Date.now() + 30_000 * 2 ** (attempts - 1))
          : null,
        sentAt: result.status === 'SENT' ? new Date() : null,
        errorMessage: result.errorMessage ?? null,
      },
    });
  }

  private async deliver(
    subscription: WebPushSubscription,
    notification: PushNotification,
  ): Promise<PushResult> {
    const vapidDetails = this.vapidDetails;
    const { id, userId, endpoint, p256dh, auth } = subscription;
    if (!vapidDetails || !supportedEndpoint(endpoint)) {
      return {
        status: 'SKIPPED',
        errorMessage: 'Proveedor o suscripción de dispositivo no disponible',
      };
    }
    const action = notification.actionUrl;
    const payload = JSON.stringify({
      title:
        safeTitles[notification.type ?? ''] ?? 'Nuevo aviso de la academia',
      body: 'Abre el campus para ver el detalle.',
      url:
        action?.startsWith('/dashboard/') && !action.includes('\\')
          ? action
          : '/dashboard/notifications',
      tag: notification.id,
    });
    try {
      await webPush.sendNotification(
        { endpoint, keys: { p256dh, auth } },
        payload,
        {
          vapidDetails,
          TTL: pushLifetimeMs / 1000,
          urgency: 'high',
          timeout: 8000,
        },
      );
      return { status: 'SENT' };
    } catch (error: unknown) {
      const status = (error as { statusCode?: number } | null)?.statusCode;
      if (status === 404 || status === 410) {
        await this.prisma.webPushSubscription.deleteMany({
          where: { id, endpoint, userId, p256dh, auth },
        });
        return {
          status: 'SKIPPED',
          errorMessage: 'Suscripción de dispositivo vencida',
        };
      }
      return {
        status: 'FAILED',
        errorMessage: status
          ? `Web Push HTTP ${status}`
          : 'Web Push sin respuesta',
        retryable: !status || status === 429 || status >= 500,
      };
    }
  }

  async test(userId: string, { endpoint }: DevicePushEndpointDto) {
    if (!this.vapidDetails) return { accepted: false };
    const subscription = await this.prisma.webPushSubscription.findFirst({
      where: { userId, endpoint, user: { isActive: true, deletedAt: null } },
    });
    if (!subscription) return { accepted: false };
    const result = await this.deliver(subscription, {
      id: randomUUID(),
      type: 'device_test',
    });
    return { accepted: result.status === 'SENT' };
  }
}
