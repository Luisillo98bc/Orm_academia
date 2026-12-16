import {
  Controller,
  Post,
  Get,
  Patch,
  Body,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  Req,
  Query,
  Logger,
} from '@nestjs/common';
import type { Request } from 'express';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../auth/infrastructure/guards/jwt-auth.guard';
import { RolesGuard } from '../../../auth/infrastructure/guards/roles.guard';
import { Roles } from '../../../auth/infrastructure/guards/roles.decorator';
import { CurrentUser } from '../../../auth/infrastructure/strategies/current-user.decorator';
import { Public } from '../../../auth/infrastructure/decorators/public.decorator';
import { PaymentsService } from '../../application/services/payments.service';
import { FileInterceptor } from '@nestjs/platform-express';
import { voucherMulterConfig } from '../../../../shared/infrastructure/multer/multer.config';

import { StorageService } from '../../../../shared/infrastructure/storage/storage.service';
import { Permissions } from '../../../auth/infrastructure/guards/permissions.decorator';
import { PermissionsGuard } from '../../../auth/infrastructure/guards/permissions.guard';
import { AuditService } from '../../../audit/audit.service';
import type { AuthenticatedUser } from '../../../auth/infrastructure/strategies/authenticated-user.type';
import { CheckoutDto } from '../../application/dtos/checkout.dto';
import {
  ApprovePaymentDto,
  ChargeTokenDto,
  CreateCulqiOrderDto,
  NextInstallmentDto,
  RejectPaymentDto,
  ResolveCulqiReviewDto,
  ResolveExpiredVoucherDto,
} from '../../application/dtos/payments-operations.dto';
import {
  MyPaymentsQueryDto,
  PaymentsQueryDto,
} from '../../application/dtos/payments-query.dto';

@ApiTags('Payments')
@ApiBearerAuth()
@Controller('payments')
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
export class PaymentsController {
  private readonly logger = new Logger(PaymentsController.name);
  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly storageService: StorageService,
    private readonly audit: AuditService,
  ) {}

  // ─── 1. Checkout: crear enrollment + payment ────────────────────────────
  @Post('checkout')
  @Roles('ESTUDIANTE', 'ADMIN')
  @ApiOperation({ summary: 'Crear matrícula y registro de pago' })
  async checkout(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CheckoutDto,
  ) {
    const onlineMode = process.env.PAYMENTS_MODE?.toLowerCase() === 'online';
    const allowedMethods = onlineMode
      ? ['TARJETA', 'YAPE', 'PLIN', 'EFECTIVO', 'YAPE_ONLINE', 'PLIN_QR']
      : ['EFECTIVO', 'YAPE', 'PLIN'];
    if (!allowedMethods.includes(body.method)) {
      throw new BadRequestException(
        onlineMode
          ? 'El método de pago online no está disponible'
          : 'Actualmente el pago con tarjeta en línea está deshabilitado; elige Efectivo, Yape o Plin',
      );
    }
    return this.paymentsService.checkout(
      user.id,
      body.cohortId,
      body.method,
      body.analyticsSessionId,
      body.idempotencyKey,
    );
  }

  @Get('checkout/:cohortId')
  @Roles('ESTUDIANTE', 'ADMIN')
  @ApiOperation({ summary: 'Recuperar mi reserva vigente de una cohorte' })
  async getCheckoutReservation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('cohortId', ParseUUIDPipe) cohortId: string,
  ) {
    return this.paymentsService.getCheckoutReservation(user.id, cohortId);
  }

  @Get('checkout-options')
  @Roles('ESTUDIANTE', 'ADMIN', 'DOCENTE', 'RRHH')
  getCheckoutOptions() {
    return this.paymentsService.getCheckoutOptions();
  }

  @Get(':id/online-status')
  @Roles('ESTUDIANTE', 'ADMIN')
  getOnlineStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.paymentsService.getOnlinePaymentStatus(id, user.id);
  }

  // ─── 2. Crear Orden en Culqi (para Yape, PagoEfectivo, etc.) ───────────
  @Post('create-order')
  @Roles('ESTUDIANTE', 'ADMIN')
  @ApiOperation({
    summary: 'Crear orden de pago en Culqi (necesario para PagoEfectivo/Yape)',
  })
  async createOrder(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateCulqiOrderDto,
  ) {
    if (!body.paymentId) {
      throw new BadRequestException('paymentId es requerido');
    }
    return this.paymentsService.createCulqiOrder(
      body.paymentId,
      user.id,
      user.email,
      'Estudiante',
      '',
      body.phone || '',
    );
  }

  // ─── 3. Procesar cargo con Token de Culqi (tarjeta/Yape) ───────────────
  @Post('charge')
  @Roles('ESTUDIANTE', 'ADMIN')
  @ApiOperation({
    summary: 'Procesar cargo con token de Culqi Checkout (Tarjeta/Yape)',
  })
  async processCharge(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: ChargeTokenDto,
  ) {
    if (!body.paymentId || !body.tokenId) {
      throw new BadRequestException('paymentId y tokenId son requeridos');
    }
    return this.paymentsService.processChargeWithToken(
      body.paymentId,
      body.tokenId,
      user.email,
      user.id,
    );
  }

  // ─── 4. Subir comprobante (voucher manual para Yape/Plin/Efectivo) ─────
  @Post(':id/voucher')
  @Roles('ESTUDIANTE', 'ADMIN')
  @ApiOperation({ summary: 'Subir comprobante de pago (Voucher)' })
  @UseInterceptors(FileInterceptor('file', voucherMulterConfig))
  async uploadVoucher(
    @Param('id', ParseUUIDPipe) paymentId: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (!file) throw new BadRequestException('Archivo no subido');
    const previous = await this.paymentsService.assertVoucherUploadAllowed(
      paymentId,
      user.id,
    );
    const voucherUrl = await this.storageService.uploadFile(file, 'vouchers');
    let payment;
    try {
      payment = await this.paymentsService.uploadVoucher(
        paymentId,
        voucherUrl,
        user.id,
      );
    } catch (error) {
      await this.storageService
        .deleteFile(voucherUrl)
        .catch((cleanupError) =>
          this.logger.error(
            'No se pudo retirar el comprobante rechazado',
            cleanupError,
          ),
        );
      throw error;
    }
    if (
      previous.voucherUrl?.startsWith('storage://') &&
      previous.voucherUrl !== voucherUrl
    ) {
      await this.storageService
        .deleteFile(previous.voucherUrl)
        .catch((cleanupError) =>
          this.logger.error(
            'No se pudo retirar el comprobante reemplazado',
            cleanupError,
          ),
        );
    }
    return payment;
  }

  // ─── 4b. Habilitar siguiente cuota / mensualidad ───────────────────────
  @Post(':id/next-installment')
  @Roles('ESTUDIANTE', 'ADMIN')
  @ApiOperation({
    summary:
      'Habilitar el pago de la siguiente mensualidad o cambiar método de la cuota pendiente',
  })
  async startNextInstallment(
    @Param('id', ParseUUIDPipe) paymentId: string,
    @Body() body: NextInstallmentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.paymentsService.startNextInstallment(
      paymentId,
      user.id,
      body?.method,
    );
  }

  // ─── 5. Aprobar pago manual (Admin/RRHH) ───────────────────────────────
  @Patch(':id/approve')
  @Roles('ADMIN', 'RRHH')
  @Permissions('payments:update')
  @ApiOperation({ summary: 'Aprobar pago manualmente (Admin/RRHH)' })
  async approvePayment(
    @Param('id', ParseUUIDPipe) paymentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Body() body?: ApprovePaymentDto,
  ) {
    const payment = await this.paymentsService.approvePayment(
      paymentId,
      body?.approvalVersion,
    );
    await this.audit.log(
      {
        userId: user.id,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      },
      'APPROVE_PAYMENT',
      'Payment',
      paymentId,
      undefined,
      payment,
    );
    return payment;
  }

  @Patch(':id/reject')
  @Roles('ADMIN', 'RRHH')
  @Permissions('payments:update')
  @ApiOperation({ summary: 'Rechazar un pago pendiente indicando el motivo' })
  async rejectPayment(
    @Param('id', ParseUUIDPipe) paymentId: string,
    @Body() body: RejectPaymentDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    const payment = await this.paymentsService.rejectPayment(
      paymentId,
      body.reason,
    );
    await this.audit.log(
      {
        userId: user.id,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      },
      'REJECT_PAYMENT',
      'Payment',
      paymentId,
      undefined,
      { status: payment.status, reason: payment.rejectionReason },
    );
    return payment;
  }

  // ─── 6. Mis pagos ────────────────────────────────────────────────────────
  @Get('my-payments')
  @Roles('ESTUDIANTE', 'ADMIN', 'DOCENTE', 'RRHH')
  @ApiOperation({ summary: 'Ver mis pagos' })
  async getMyPayments(
    @CurrentUser() user: AuthenticatedUser,
    @Query() pagination: MyPaymentsQueryDto,
  ) {
    return this.paymentsService.getMyPayments(
      user.id,
      pagination.page,
      pagination.limit,
      ...(pagination.paymentId ? [pagination.paymentId] : []),
    );
  }

  // ─── 7. Pagos pendientes (Admin) ───────────────────────────────────────
  @Get('pending')
  @Roles('ADMIN', 'RRHH')
  @Permissions('payments:read')
  @ApiOperation({ summary: 'Listar todos los pagos pendientes de validación' })
  async getAllPendingPayments(@Query() pagination: PaymentsQueryDto) {
    if (pagination.search || pagination.method)
      return this.paymentsService.getAllPendingPayments(
        pagination.page,
        pagination.limit,
        false,
        { search: pagination.search, method: pagination.method },
      );
    return this.paymentsService.getAllPendingPayments(
      pagination.page,
      pagination.limit,
    );
  }

  @Get('expired-vouchers')
  @Roles('ADMIN', 'RRHH')
  @Permissions('payments:read')
  listExpiredVouchers(@Query() query: PaymentsQueryDto) {
    return this.paymentsService.getAllPendingPayments(
      query.page,
      query.limit,
      false,
      {
        expiredVouchers: true,
        search: query.search,
        method: query.method,
      },
    );
  }

  @Get(':id/voucher-review')
  @Roles('ADMIN', 'RRHH')
  @Permissions('payments:read')
  getVoucherReview(
    @Param('id', ParseUUIDPipe) paymentId: string,
    @Query('installment', new ParseIntPipe({ optional: true }))
    installment?: number,
  ) {
    return this.paymentsService.getVoucherReview(paymentId, installment);
  }

  @Patch(':id/expired-voucher')
  @Roles('ADMIN', 'RRHH')
  @Permissions('payments:update')
  resolveExpiredVoucher(
    @Param('id', ParseUUIDPipe) paymentId: string,
    @Body() body: ResolveExpiredVoucherDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.paymentsService.resolveExpiredVoucher(
      paymentId,
      body.decision,
      {
        approvalVersion: body.approvalVersion,
        note: body.note,
        reviewerId: user.id,
      },
    );
  }

  @Get('culqi-review')
  @Roles('ADMIN', 'RRHH')
  @Permissions('payments:read')
  @ApiOperation({ summary: 'Listar cobros de Culqi que requieren revisión' })
  async getCulqiReview(@Query() pagination: PaymentsQueryDto) {
    return this.paymentsService.getAllPendingPayments(
      pagination.page,
      pagination.limit,
      true,
      {
        search: pagination.search,
        method: pagination.method,
        review: true,
      },
    );
  }

  @Get('due')
  @Roles('ADMIN', 'RRHH')
  @Permissions('payments:read')
  @ApiOperation({ summary: 'Listar mensualidades por cobrar' })
  getDuePayments(@Query() pagination: PaymentsQueryDto) {
    return this.paymentsService.getAllPendingPayments(
      pagination.page,
      pagination.limit,
      false,
      { search: pagination.search, method: pagination.method, due: true },
    );
  }

  @Patch(':id/culqi-review')
  @Roles('ADMIN', 'RRHH')
  @Permissions('payments:update')
  @ApiOperation({
    summary: 'Registrar cómo se atendió un cargo tardío de Culqi',
  })
  async resolveCulqiReview(
    @Param('id', ParseUUIDPipe) paymentId: string,
    @Body() body: ResolveCulqiReviewDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    const resolution = await this.paymentsService.resolveCulqiReview(
      paymentId,
      body.resolution,
    );
    await this.audit.log(
      {
        userId: user.id,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      },
      'RESOLVE_CULQI_PAYMENT_REVIEW',
      'Payment',
      paymentId,
      undefined,
      resolution,
    );
    return resolution;
  }

  @Get('history')
  @Roles('ADMIN', 'RRHH')
  @Permissions('payments:read')
  @ApiOperation({ summary: 'Historial de pagos aprobados y rechazados' })
  async getPaymentHistory(@Query() pagination: PaymentsQueryDto) {
    return this.paymentsService.getAllPendingPayments(
      pagination.page,
      pagination.limit,
      true,
      ...(pagination.search || pagination.method
        ? [{ search: pagination.search, method: pagination.method }]
        : []),
    );
  }

  // ─── 8. Webhook de Culqi (público, sin auth) ──────────────────────────
  @Public()
  @Post('webhook/culqi')
  @ApiOperation({
    summary: 'Webhook de Culqi para pagos asíncronos (PagoEfectivo)',
  })
  async culqiWebhook(@Body() body: Record<string, unknown>) {
    return this.paymentsService.handleCulqiWebhook(body);
  }
}
