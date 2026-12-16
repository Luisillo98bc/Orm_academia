import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AdmissionsAlert } from '@prisma/client';
import { PrismaService } from '../../shared/infrastructure/prisma/prisma.service';
import { SchedulerLockService } from '../../shared/infrastructure/scheduler/scheduler-lock.service';
import { NotificationsService } from './notifications.service';
import { getAdmissionsWhatsAppConfig } from './admissions-whatsapp.config';

const maxWhatsAppAttempts = 3;
const alertLifetimeMs = 86_400_000;

@Injectable()
export class AdmissionsAlertsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AdmissionsAlertsService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
    private readonly lock: SchedulerLockService,
  ) {}

  onModuleInit() {
    if (this.config.get('NODE_ENV') === 'test') return;
    this.timer = setInterval(
      () =>
        void this.process().catch(() => {
          this.logger.warn(
            'No se pudo procesar la bandeja de alertas de admisión',
          );
        }),
      5000,
    );
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async process() {
    if (this.running) return;
    this.running = true;
    try {
      await this.lock.runExclusive('academia:admissions-alerts', async () => {
        const staleAttempt = new Date(Date.now() - 2 * 60_000);
        await this.prisma.admissionsAlert.updateMany({
          where: {
            whatsappStatus: 'SENDING',
            OR: [
              { whatsappAttemptedAt: { lt: staleAttempt } },
              { whatsappAttemptedAt: null, createdAt: { lt: staleAttempt } },
            ],
          },
          data: {
            whatsappStatus: 'UNCERTAIN',
            whatsappLastError: 'El intento quedó sin confirmación',
          },
        });
        const pending = await this.prisma.admissionsAlert.findMany({
          where: {
            OR: [
              { notifiedAt: null },
              {
                whatsappStatus: 'PENDING',
                OR: [
                  { whatsappNextAttemptAt: null },
                  { whatsappNextAttemptAt: { lte: new Date() } },
                ],
              },
            ],
          },
          orderBy: { createdAt: 'asc' },
          take: 20,
        });
        for (const alert of pending) {
          try {
            await this.deliver(alert);
          } catch {
            this.logger.warn('No se pudo procesar una alerta de admisión');
          }
        }
      });
    } finally {
      this.running = false;
    }
  }

  private async deliver(alert: AdmissionsAlert) {
    const prospect = Boolean(alert.prospectId);
    const type = prospect ? 'admissions_prospect' : 'admissions_signup';
    const title = alert.isFollowUp
      ? 'Un prospecto volvió a solicitar información'
      : prospect
        ? 'Nueva solicitud de información'
        : 'Nuevo registro en la academia';
    const actionUrl = prospect
      ? `/dashboard/prospects?prospect=${alert.prospectId}`
      : `/dashboard/users?user=${alert.userId}`;

    if (!alert.notifiedAt) {
      const dispatches = await this.prisma.$transaction(async (tx) => {
        const recipients = await tx.user.findMany({
          where: {
            isActive: true,
            deletedAt: null,
            roles: {
              some: {
                role: {
                  isActive: true,
                  deletedAt: null,
                  OR: [
                    { name: 'ADMIN' },
                    ...(prospect
                      ? [
                          {
                            name: 'RRHH',
                            permissions: {
                              some: {
                                permission: {
                                  subject: 'prospects',
                                  action: 'read',
                                  deletedAt: null,
                                },
                              },
                            },
                          },
                        ]
                      : []),
                  ],
                },
              },
            },
          },
          select: { id: true },
        });
        const jobs = await Promise.all(
          recipients.map(({ id }) =>
            this.notifications.stageAdmissionsAlert(tx, {
              userId: id,
              title,
              message: prospect
                ? 'Abre la ficha del prospecto para continuar el seguimiento.'
                : 'Abre la ficha del usuario para revisar su registro.',
              type,
              actionUrl,
            }),
          ),
        );
        await tx.admissionsAlert.update({
          where: { id: alert.id },
          data: { notifiedAt: new Date() },
        });
        return jobs;
      });
      dispatches.forEach((dispatch) => dispatch?.());
    }

    if (
      alert.whatsappStatus === 'PENDING' &&
      (!alert.whatsappNextAttemptAt ||
        alert.whatsappNextAttemptAt <= new Date())
    )
      await this.sendWhatsApp(alert, title, actionUrl);
  }

  private async sendWhatsApp(
    alert: AdmissionsAlert,
    title: string,
    actionUrl: string,
  ) {
    const whatsapp = getAdmissionsWhatsAppConfig(this.config);
    const id = alert.id;
    const where = {
      id,
      whatsappStatus: 'PENDING',
      whatsappAttempts: alert.whatsappAttempts,
    };
    if (!whatsapp || Date.now() - alert.createdAt.getTime() > alertLifetimeMs) {
      await this.prisma.admissionsAlert.updateMany({
        where,
        data: {
          whatsappStatus: 'SKIPPED',
          whatsappNextAttemptAt: null,
          whatsappLastError: whatsapp
            ? 'La alerta de admisión venció'
            : 'Proveedor no configurado',
        },
      });
      return;
    }

    const { recipient, phoneId, token, version, template, language, website } =
      whatsapp;
    const link = new URL(actionUrl, website).href;
    // Mark the attempt before contacting the provider to avoid duplicate sends on restart.
    const attempts = alert.whatsappAttempts + 1;
    const claim = await this.prisma.admissionsAlert.updateMany({
      where,
      data: {
        whatsappStatus: 'SENDING',
        whatsappAttempts: attempts,
        whatsappAttemptedAt: new Date(),
        whatsappNextAttemptAt: null,
      },
    });
    if (!claim.count) return;

    let status = 'UNCERTAIN';
    let error: string | null = 'WhatsApp no confirmó el envío';
    let nextAttemptAt: Date | null = null;
    try {
      const response = await fetch(
        `https://graph.facebook.com/${version}/${phoneId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(8000),
          redirect: 'error',
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: recipient,
            type: 'template',
            template: {
              name: template,
              language: { code: language },
              components: [
                {
                  type: 'body',
                  parameters: [
                    { type: 'text', text: title },
                    { type: 'text', text: link },
                  ],
                },
              ],
            },
          }),
        },
      );
      if (response.ok) {
        status = 'SENT';
        error = null;
      } else {
        const transient = response.status === 429 || response.status === 503;
        status =
          transient && attempts < maxWhatsAppAttempts ? 'PENDING' : 'FAILED';
        error = `WhatsApp rechazó el envío (HTTP ${response.status})`;
        if (status === 'PENDING') {
          const retryAfter = response.headers.get('retry-after');
          const seconds = Number(retryAfter);
          const retryDelay =
            retryAfter && Number.isFinite(seconds)
              ? seconds * 1000
              : retryAfter
                ? Date.parse(retryAfter) - Date.now()
                : 0;
          const next =
            Date.now() +
            Math.max(60_000 * 2 ** (attempts - 1), retryDelay || 0);
          if (next < alert.createdAt.getTime() + alertLifetimeMs) {
            nextAttemptAt = new Date(next);
          } else {
            status = 'FAILED';
          }
        }
      }
      if (response.body) void response.body.cancel().catch(() => undefined);
    } catch {
      this.logger.warn(
        'WhatsApp no confirmó el envío de una alerta de admisión',
      );
    }
    await this.prisma.admissionsAlert.updateMany({
      where: { id, whatsappStatus: 'SENDING', whatsappAttempts: attempts },
      data: {
        whatsappStatus: status,
        whatsappNextAttemptAt: nextAttemptAt,
        whatsappLastError: error,
      },
    });
  }
}
