import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerLockService } from '../../shared/infrastructure/scheduler/scheduler-lock.service';
import { ClassroomService } from './application/services/classroom.service';

export const QUIZ_EXPIRATION_INTERVAL_MS = 60_000;

@Injectable()
export class QuizExpirationSchedulerService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(QuizExpirationSchedulerService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly classroom: ClassroomService,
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

    const run = () => {
      void this.runOnce().catch((error: unknown) => {
        this.logger.error(
          'No se pudieron cerrar los cuestionarios vencidos',
          error,
        );
      });
    };
    run();
    this.timer = setInterval(run, QUIZ_EXPIRATION_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async runOnce() {
    if (
      this.config.get('ENABLE_SCHEDULED_JOBS', 'true') === 'false' ||
      this.config.get('SCHEDULED_JOBS_MODE', 'inline') === 'disabled'
    )
      return;

    const lockName = 'academia:scheduled:quiz-expiration';
    const acquired = await this.lock.runExclusive(lockName, async () => {
      const closed = await this.classroom.closeExpiredQuizzes();
      if (closed) this.logger.log(`Cuestionarios vencidos cerrados: ${closed}`);
    });
    if (!acquired) this.lock.logSkipped(lockName);
  }
}
