import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { normalizeMoneyInput } from './money-input';

export class CreateContractDto {
  @IsString()
  @MaxLength(40)
  type: string;

  @IsDateString()
  startDate: string;

  @IsDateString()
  @IsOptional()
  endDate?: string;

  @Transform(normalizeMoneyInput)
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, {
    message: 'agreedSalary debe tener máximo 2 decimales',
  })
  agreedSalary: string;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  documentUrl?: string;

  @IsString()
  @IsOptional()
  @MaxLength(3000)
  observations?: string;
}
