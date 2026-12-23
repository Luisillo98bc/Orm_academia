import {
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateTestimonialPublishDto {
  @IsBoolean({ message: 'isPublished debe ser booleano' })
  isPublished?: boolean;
}

export class DuplicateCohortDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  startDate: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  endDate: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  price?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  maxStudents?: number;
}

export class StudentCohortActionDto {
  @IsUUID()
  @IsNotEmpty()
  studentId: string;

  @IsUUID()
  @IsNotEmpty()
  cohortId: string;
}

export class MarkAttendanceDto {
  @IsUUID()
  @IsNotEmpty()
  studentId: string;

  @IsUUID()
  @IsNotEmpty()
  sessionId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  date: string;

  @IsBoolean()
  isPresent: boolean;

  @IsOptional()
  @IsBoolean()
  isExcused?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  observation?: string;
}

export class AttendanceRecordItemDto {
  @IsUUID()
  @IsNotEmpty()
  studentId: string;

  @IsBoolean()
  isPresent: boolean;

  @IsOptional()
  @IsBoolean()
  isExcused?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  observation?: string;
}

export class MarkAttendanceBulkDto {
  @IsUUID()
  @IsNotEmpty()
  sessionId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  date: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AttendanceRecordItemDto)
  records: AttendanceRecordItemDto[];
}

export class ImportGradeRowDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  studentEmail: string;

  @Type(() => Number)
  @IsNumber()
  score: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  feedback?: string;
}

export class ImportGradesDto {
  @IsUUID()
  @IsNotEmpty()
  evaluationId: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ImportGradeRowDto)
  rows: ImportGradeRowDto[];
}

export class EvaluateTeacherDto {
  @IsOptional()
  @IsUUID()
  teacherId?: string;

  @Type(() => Number)
  @IsNumber()
  score: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comment?: string;
}

export class SetMaterialProgressDto {
  @IsBoolean({ message: 'completed debe ser booleano' })
  completed: boolean;
}
