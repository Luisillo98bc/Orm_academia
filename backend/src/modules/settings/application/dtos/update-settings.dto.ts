import {
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class UpdateSettingsDto {
  @IsOptional()
  @IsString()
  @MaxLength(150)
  academyName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  legalName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  taxId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  tagline?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10_000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2_000)
  logoUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2_000)
  darkLogoUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2_000)
  faviconUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  primaryColor?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  whatsappNumber?: string;

  @IsOptional()
  @Matches(/^(?:\+?\d{8,15})?$/, {
    message: 'Ingresa el número de Yape sin espacios',
  })
  yapeNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  yapeHolder?: string;

  @IsOptional()
  @Matches(/^(?:\+?\d{8,15})?$/, {
    message: 'Ingresa el número de Plin sin espacios',
  })
  plinNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  plinHolder?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  supportEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  salesEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2_000)
  facebookUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2_000)
  instagramUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2_000)
  linkedinUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2_000)
  youtubeUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2_000)
  tiktokUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2_000)
  xUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  heroEyebrow?: string;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  heroTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10_000)
  heroSubtitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2_000)
  termsUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2_000)
  privacyUrl?: string;

  @IsOptional()
  @IsObject()
  certificateTemplate?: Record<string, unknown>;
}
