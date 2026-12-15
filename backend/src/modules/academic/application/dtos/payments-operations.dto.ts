import { PaymentMethod } from '@prisma/client';
import {
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateCulqiOrderDto {
  @IsString()
  @IsNotEmpty({ message: 'paymentId es requerido' })
  @MaxLength(64)
  readonly paymentId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  readonly phone?: string;
}

export class ChargeTokenDto {
  @IsString()
  @IsNotEmpty({ message: 'paymentId es requerido' })
  @MaxLength(64)
  readonly paymentId!: string;

  @IsString()
  @IsNotEmpty({ message: 'tokenId es requerido' })
  @MaxLength(128)
  readonly tokenId!: string;
}

export class NextInstallmentDto {
  @IsOptional()
  @IsEnum(PaymentMethod, {
    message: 'Método de pago inválido',
  })
  readonly method?: PaymentMethod;
}

export class RejectPaymentDto {
  @IsString()
  @IsNotEmpty({ message: 'El motivo de rechazo es obligatorio' })
  @MaxLength(500)
  readonly reason!: string;
}

export class ApprovePaymentDto {
  @IsOptional()
  @Matches(/^[0-9a-f]{64}$/, { message: 'La versión del pago no es válida' })
  readonly approvalVersion?: string;
}

export class ResolveCulqiReviewDto {
  @IsString()
  @MaxLength(500)
  readonly resolution!: string;
}

export class ResolveExpiredVoucherDto {
  @IsIn(['ACTIVATE', 'CLOSE'])
  readonly decision!: 'ACTIVATE' | 'CLOSE';

  @Matches(/^[0-9a-f]{64}$/, { message: 'La versión del pago no es válida' })
  readonly approvalVersion!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(500)
  readonly note!: string;
}
