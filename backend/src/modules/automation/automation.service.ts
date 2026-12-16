import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../shared/infrastructure/prisma/prisma.service';
import { NotificationsService } from '../communication/notifications.service';
import { SchedulerLockService } from '../../shared/infrastructure/scheduler/scheduler-lock.service';

@Injectable()
export class AutomationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AutomationService.name);
  private timer: NodeJS.Timeout | null = null;
  private nextRunAt: Date | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
    private readonly lock: SchedulerLockService,
  ) {}

  onModuleInit() {
    if (
      this.config.get('NODE_ENV', 'development') === 'test' ||
      this.config.get('ENABLE_SCHEDULED_JOBS', 'true') === 'false' ||
      this.config.get('SCHEDULED_JOBS_MODE', 'inline') !== 'inline'
    )
      return;
    const interval = Math.max(
      60_000,
      Number(this.config.get('AUTOMATION_INTERVAL_MS', 3_600_000)) || 3_600_000,
    );
    void this.run();
    this.nextRunAt = new Date(Date.now() + interval);
    this.timer = setInterval(() => {
      this.nextRunAt = new Date(Date.now() + interval);
      void this.run();
    }, interval);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.nextRunAt = null;
  }

  private run() {
    return this.runOnce().catch((error: unknown) => {
      this.logger.error(
        'No se pudieron ejecutar las automatizaciones',
        error instanceof Error ? error.stack : String(error),
      );
    });
  }

  async runOnce() {
    const result = {
      prospects: 0,
      payments: 0,
      inactiveStudents: 0,
      notificationRetries: 0,
    };
    const key = 'academia:scheduled:automations';
    let started = false;
    let acquired: boolean;
    try {
      acquired = await this.lock.runExclusive(key, async () => {
        started = true;
        const retries = await this.notifications.retryFailedDeliveries(25);
        result.notificationRetries = retries.sent;
        result.prospects = await this.followUpProspects();
        result.payments = await this.remindPendingPayments();
        result.inactiveStudents = await this.remindInactiveStudents();
      });
    } catch (error) {
      await this.prisma.automationRun
        .create({ data: { executed: started, failed: true, result } })
        .catch(() =>
          this.logger.warn('No se pudo guardar la ejecución fallida'),
        );
      throw error;
    }
    if (!acquired) this.lock.logSkipped(key);
    const run = await this.prisma.automationRun.create({
      data: { executed: acquired, result },
    });
    return {
      executed: acquired,
      ...result,
      lastRunAt: run.createdAt.toISOString(),
    };
  }

  async status() {
    const rows = await this.prisma.automationRun.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 20,
    });
    const history = rows.map((run) => ({
      id: run.id,
      at: run.createdAt.toISOString(),
      executed: run.executed,
      failed: run.failed,
      result: run.result as Record<string, number>,
    }));
    return {
      enabled: this.timer !== null,
      lastRunAt: history[0]?.at ?? null,
      lastResult:
        history.find((run) => run.executed && !run.failed)?.result ?? null,
      nextRunAt: this.nextRunAt?.toISOString() || null,
      history,
    };
  }

  private async alreadyNotified(userId: string, title: string) {
    return (
      (await this.prisma.notification.count({
        where: {
          userId,
          title,
          createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) },
        },
      })) > 0
    );
  }

  private async followUpProspects() {
    const admins = await this.prisma.user.findMany({
      where: { isActive: true, roles: { some: { role: { name: 'ADMIN' } } } },
      select: { id: true },
      take: 10,
    });
    let afterId: string | undefined;
    let sent = 0;
    while (true) {
      const prospects = await this.prisma.prospect.findMany({
        where: {
          ...(afterId ? { id: { gt: afterId } } : {}),
          nextFollowUpAt: { lte: new Date() },
          status: { in: ['NEW', 'CONTACTED', 'INTERESTED'] },
        },
        select: {
          id: true,
          name: true,
          assignedToId: true,
          nextFollowUpAt: true,
        },
        orderBy: { id: 'asc' },
        take: 200,
      });
      for (const prospect of prospects) {
        if (!prospect.nextFollowUpAt) continue;
        const query = new URLSearchParams({
          prospect: prospect.id,
          seguimiento: prospect.nextFollowUpAt.toISOString(),
        });
        const actionUrl = `/dashboard/prospects?${query}`;
        const recipients = prospect.assignedToId
          ? [prospect.assignedToId]
          : admins.map((admin) => admin.id);
        for (const userId of recipients) {
          const sentForFollowUp = await this.prisma.notification.count({
            where: { userId, type: 'prospect', actionUrl },
          });
          if (!sentForFollowUp) {
            await this.notifications.createNotification({
              userId,
              title: `Seguimiento pendiente: ${prospect.name}`.slice(0, 200),
              message:
                'Este prospecto tiene una actividad de seguimiento vencida.',
              type: 'prospect',
              actionUrl,
            });
            sent++;
          }
        }
      }
      if (prospects.length < 200) break;
      afterId = prospects[prospects.length - 1].id;
    }
    return sent;
  }

  private async remindPendingPayments() {
    let afterId: string | undefined;
    let sent = 0;
    while (true) {
      const payments = await this.prisma.payment.findMany({
        where: {
          ...(afterId ? { id: { gt: afterId } } : {}),
          status: 'PENDING',
          createdAt: { lte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
        select: {
          id: true,
          enrollment: {
            select: { userId: true, cohort: { select: { name: true } } },
          },
        },
        orderBy: { id: 'asc' },
        take: 200,
      });
      for (const payment of payments) {
        const title = `Pago pendiente: ${payment.enrollment.cohort.name}`;
        if (!(await this.alreadyNotified(payment.enrollment.userId, title))) {
          await this.notifications.createNotification({
            userId: payment.enrollment.userId,
            title,
            message:
              'Tu pago está pendiente de validación. Revisa el estado de tu matrícula.',
            type: 'payment',
            actionUrl: `/dashboard/my-payments?paymentId=${payment.id}`,
          });
          sent++;
        }
      }
      if (payments.length < 200) break;
      afterId = payments[payments.length - 1].id;
    }
    return sent;
  }

  private async remindInactiveStudents() {
    const since = new Date(Date.now() - 14 * 86_400_000);
    let afterId: string | undefined;
    let sent = 0;
    while (true) {
      const enrollments = await this.prisma.enrollment.findMany({
        where: {
          ...(afterId ? { id: { gt: afterId } } : {}),
          status: 'ACTIVE',
          deletedAt: null,
        },
        select: {
          id: true,
          userId: true,
          cohortId: true,
          cohort: { select: { name: true } },
          user: {
            select: {
              materialProgress: {
                orderBy: { updatedAt: 'desc' },
                take: 1,
                select: { updatedAt: true },
              },
            },
          },
        },
        orderBy: { id: 'asc' },
        take: 500,
      });
      for (const enrollment of enrollments) {
        const last = enrollment.user.materialProgress[0]?.updatedAt;
        if (last && last >= since) continue;
        const title = `Retoma tu aprendizaje: ${enrollment.cohort.name}`;
        if (!(await this.alreadyNotified(enrollment.userId, title))) {
          await this.notifications.createNotification({
            userId: enrollment.userId,
            title,
            message:
              'Hace varios días que no registramos avance. Vuelve al aula y continúa donde quedaste.',
            type: 'academic',
            actionUrl: `/dashboard/my-courses/${enrollment.cohortId}?resume=1`,
          });
          sent++;
        }
      }
      if (enrollments.length < 500) break;
      afterId = enrollments[enrollments.length - 1].id;
    }
    return sent;
  }
}
