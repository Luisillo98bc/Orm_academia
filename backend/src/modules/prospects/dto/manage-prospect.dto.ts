import { ProspectStatus } from '@prisma/client';
import { Transform, type TransformFnParams } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

function emptyToUndefined({ value }: TransformFnParams): unknown {
  return typeof value === 'string' && value.trim() === '' ? undefined : value;
}

function nullableUuid({ value }: TransformFnParams): unknown {
  if (value === null) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  return value;
}

export class CreateManualProspectDto {
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  name!: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(3000)
  message?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsUUID()
  cohortId?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(50)
  source?: string;

  @IsOptional()
  @IsEnum(ProspectStatus)
  status?: ProspectStatus;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsUUID()
  assignedToId?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(40)
  nextFollowUpAt?: string;
}

export class UpdateProspectDto {
  @IsOptional()
  @IsEnum(ProspectStatus)
  status?: ProspectStatus;

  @Transform(nullableUuid)
  @IsOptional()
  @IsUUID()
  assignedToId?: string | null;

  @Transform(nullableUuid)
  @IsOptional()
  @IsString()
  @MaxLength(40)
  nextFollowUpAt?: string | null;

  @IsOptional()
  @IsBoolean()
  markContacted?: boolean;
}
