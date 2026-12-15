import { EnrollmentStatus } from '@prisma/client';
import {
  IsEnum,
  Equals,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  Matches,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { PaginationQueryDto } from '../../../../shared/pagination/pagination-query.dto';

export class VerifyEnrollmentGuardianDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  guardianName!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.replace(/[\s().-]/g, '') : value,
  )
  @Matches(/^\+?\d{8,15}$/)
  guardianPhone!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  evidenceReference!: string;

  @Equals(true)
  verified!: true;
}

export class EnrollmentManagementQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsEnum(EnrollmentStatus)
  status?: EnrollmentStatus;

  @IsOptional()
  @IsUUID()
  cohortId?: string;

  @IsOptional()
  @IsUUID()
  studentId?: string;

  @IsOptional()
  @IsUUID()
  enrollmentId?: string;
}

export class AssistedEnrollmentDto {
  @IsUUID()
  studentId!: string;

  @IsUUID()
  cohortId!: string;

  @IsIn(['YAPE', 'PLIN', 'EFECTIVO'])
  method!: 'YAPE' | 'PLIN' | 'EFECTIVO';
}

export class UpdateEnrollmentStatusDto {
  @IsIn(['ACTIVE', 'SUSPENDED', 'DROPPED', 'COMPLETED'])
  status!: 'ACTIVE' | 'SUSPENDED' | 'DROPPED' | 'COMPLETED';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class EnrollmentCandidatesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsIn(['ESTUDIANTE', 'ALL'])
  role?: 'ESTUDIANTE' | 'ALL';
}
