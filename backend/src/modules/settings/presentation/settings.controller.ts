import {
  BadRequestException,
  Controller,
  Get,
  Patch,
  Body,
  UseGuards,
  Req,
  UploadedFiles,
  UseInterceptors,
  ValidationPipe,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import {
  SettingsService,
  type LogoFiles,
} from '../application/settings.service';
import { JwtAuthGuard } from '../../auth/infrastructure/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/infrastructure/guards/roles.guard';
import { Roles } from '../../auth/infrastructure/guards/roles.decorator';
import { Permissions } from '../../auth/infrastructure/guards/permissions.decorator';
import { PermissionsGuard } from '../../auth/infrastructure/guards/permissions.guard';
import { AuditService } from '../../audit/audit.service';
import { UpdateSettingsDto } from '../application/dtos/update-settings.dto';
import { logoMulterConfig } from '../../../shared/infrastructure/multer/multer.config';

@Controller('settings')
export class SettingsController {
  private readonly settingsValidation = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });
  constructor(
    private readonly settingsService: SettingsService,
    private readonly audit: AuditService,
  ) {}

  @Get('public')
  async getPublicSettings() {
    return this.settingsService.getPublicSettings();
  }

  @Get('payment-instructions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ESTUDIANTE', 'ADMIN')
  getPaymentInstructions() {
    return this.settingsService.getPaymentInstructions();
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
  @Roles('ADMIN')
  @Permissions('settings:update')
  async getSettings() {
    return this.settingsService.getSettings();
  }

  @Patch()
  @UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
  @Roles('ADMIN')
  @Permissions('settings:update')
  async updateSettings(
    @Body() body: UpdateSettingsDto,
    @Req() request: Request & { user: { id: string } },
  ) {
    return this.saveSettings(request, () =>
      this.settingsService.updateSettings(body),
    );
  }
  @Patch('with-logos')
  @UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
  @Roles('ADMIN')
  @Permissions('settings:update')
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'logoUrl', maxCount: 1 },
        { name: 'darkLogoUrl', maxCount: 1 },
        { name: 'signatureImage', maxCount: 1 },
      ],
      logoMulterConfig,
    ),
  )
  async updateWithLogos(
    @Body('settings') rawSettings: string,
    @UploadedFiles() files: LogoFiles,
    @Req() request: Request & { user: { id: string } },
  ) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawSettings) as unknown;
    } catch {
      throw new BadRequestException('Configuración de logotipos inválida');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new BadRequestException('Configuración de logotipos inválida');
    }
    const body = (await this.settingsValidation.transform(parsed, {
      type: 'body',
      metatype: UpdateSettingsDto,
    })) as UpdateSettingsDto;
    return this.saveSettings(request, () =>
      this.settingsService.updateWithLogos(body, files ?? {}),
    );
  }

  private async saveSettings(
    request: Request & { user: { id: string } },
    update: () => ReturnType<SettingsService['updateSettings']>,
  ) {
    const previous = await this.settingsService.getSettings();
    const updated = await update();
    await this.audit.log(
      {
        userId: request.user.id,
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      },
      'UPDATE_SETTINGS',
      'PlatformSettings',
      updated.id,
      previous,
      updated,
    );
    return updated;
  }
}
