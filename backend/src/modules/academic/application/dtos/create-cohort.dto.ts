import {
  ArrayMinSize,
  IsArray,
  IsDate,
  IsNotEmpty,
  IsDecimal,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { Transform, type TransformFnParams } from 'class-transformer';

function normalizeDecimal({ value }: TransformFnParams): unknown {
  return typeof value === 'string' || typeof value === 'number'
    ? String(value)
    : value;
}

export class CreateCohortDto {
  @IsUUID()
  @IsNotEmpty()
  courseId: string;

  @IsArray()
  @ArrayMinSize(1)
  @IsUUID(4, { each: true })
  teacherIds: string[];

  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name: string;

  @IsString()
  @IsOptional()
  @MaxLength(40)
  modality?: string;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  schedule?: string;

  @IsInt()
  @Min(1)
  @Max(10000)
  maxStudents: number;

  @IsInt()
  @Min(1)
  @Max(36)
  @IsOptional()
  installments?: number;

  @Transform(normalizeDecimal)
  @IsDecimal({ decimal_digits: '0,2' })
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, {
    message: 'price debe ser positivo y tener máximo 2 decimales',
  })
  @IsOptional()
  price?: string;

  @IsDate()
  startDate: Date;

  @IsDate()
  endDate: Date;

  @IsNumber()
  @Min(0)
  @Max(100)
  @IsOptional()
  discountPercentage?: number;

  @Transform(({ value }: TransformFnParams): unknown =>
    value === '' || value === null ? null : value,
  )
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsDate()
  discountEndsAt?: Date | null;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  imageUrl?: string;
}
