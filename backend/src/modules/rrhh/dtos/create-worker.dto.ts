import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { normalizeMoneyInput } from './money-input';

const MONEY_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;

export class CreateWorkerDto {
  @IsUUID()
  @IsOptional()
  userId?: string;

  @IsEmail()
  @IsOptional()
  @MaxLength(255)
  email?: string;

  @IsString()
  @IsOptional()
  @MaxLength(100)
  firstName?: string;

  @IsString()
  @IsOptional()
  @MaxLength(100)
  lastName?: string;

  @IsString()
  @IsOptional()
  @MaxLength(72)
  password?: string;

  @IsString()
  @IsOptional()
  @MaxLength(40)
  roleName?: string;

  @IsString()
  @MaxLength(32)
  dni: string;

  @IsString()
  @MaxLength(120)
  position: string;

  @IsString()
  @MaxLength(120)
  department: string;

  @Transform(normalizeMoneyInput)
  @Matches(MONEY_PATTERN, {
    message: 'baseSalary debe tener máximo 2 decimales',
  })
  baseSalary: string;

  @IsDateString()
  hireDate: string;

  @IsString()
  @IsOptional()
  @MaxLength(40)
  status?: string;

  @IsString()
  @IsOptional()
  @MaxLength(30)
  personalPhone?: string;
}
