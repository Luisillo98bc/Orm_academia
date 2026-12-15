import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/infrastructure/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/infrastructure/strategies/current-user.decorator';
import type { AuthenticatedUser } from '../auth/infrastructure/strategies/authenticated-user.type';
import {
  DevicePushEndpointDto,
  DevicePushService,
  DevicePushSubscriptionDto,
} from './device-push.service';

@Controller('communication/device-push')
@UseGuards(JwtAuthGuard)
export class DevicePushController {
  constructor(private readonly push: DevicePushService) {}

  @Get()
  configuration() {
    return this.push.configuration();
  }

  @Post('subscription')
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  subscribe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: DevicePushSubscriptionDto,
  ) {
    return this.push.subscribe(user.id, dto);
  }

  @Post('subscription/status')
  @HttpCode(200)
  status(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: DevicePushEndpointDto,
  ) {
    return this.push.status(user.id, dto);
  }

  @Delete('subscription')
  unsubscribe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: DevicePushEndpointDto,
  ) {
    return this.push.unsubscribe(user.id, dto);
  }

  @Post('test')
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  async test(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: DevicePushEndpointDto,
  ) {
    if (!(await this.push.status(user.id, dto)).active)
      return { accepted: false };
    await new Promise((resolve) => setTimeout(resolve, 5000));
    return this.push.test(user.id, dto);
  }
}
