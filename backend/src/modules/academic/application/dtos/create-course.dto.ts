import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export enum CourseLevelEnum {
  BEGINNER = 'BEGINNER',
  INTERMEDIATE = 'INTERMEDIATE',
  ADVANCED = 'ADVANCED',
}

export class CreateCourseDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  code: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @IsString()
  @IsOptional()
  @MaxLength(4000)
  description?: string;

  @IsEnum(CourseLevelEnum)
  level: CourseLevelEnum;

  @IsNumber()
  durationHours: number;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  promotionalVideoUrl?: string;

  @IsString()
  @IsOptional()
  @MaxLength(4000)
  whatYouWillLearn?: string;

  @IsString()
  @IsOptional()
  @MaxLength(4000)
  requirements?: string;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  targetAudience?: string;
}
