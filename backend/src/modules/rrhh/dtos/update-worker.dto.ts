import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { normalizeMoneyInput } from './money-input';

const MONEY_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;

export class UpdateWorkerDto {
  @IsString()
  @MaxLength(100)
  @IsOptional()
  position?: string;

  @IsString()
  @MaxLength(50)
  @IsOptional()
  department?: string;

  @Transform(normalizeMoneyInput)
  @Matches(MONEY_PATTERN, {
    message: 'baseSalary debe tener máximo 2 decimales',
  })
  @IsOptional()
  baseSalary?: string;

  @IsString()
  @IsOptional()
  status?: string;

  @IsString()
  @MaxLength(20)
  @IsOptional()
  personalPhone?: string | null;
}
