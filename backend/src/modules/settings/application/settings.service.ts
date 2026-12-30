import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/infrastructure/prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { extname } from 'node:path';
import { ACADEMY_NAME } from '../../../shared/brand';
import { StorageService } from '../../../shared/infrastructure/storage/storage.service';
import type { UpdateSettingsDto } from './dtos/update-settings.dto';
import {
  CertificateTemplateSettings,
  PlatformSettingsEntity,
  PublicPlatformSettings,
} from '../domain/platform-settings.entity';

export type LogoFiles = Partial<
  Record<'logoUrl' | 'darkLogoUrl' | 'signatureImage', Express.Multer.File[]>
>;

const logoMimeTypes: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
};

const signatureMimeTypes: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
};

export const DEFAULT_CERTIFICATE_TEMPLATE: CertificateTemplateSettings = {
  version: 'v2',
  primaryColor: '#064883',
  academyLabel: ACADEMY_NAME,
  completionTitle: 'CERTIFICADO DE FINALIZACIÓN',
  gradesTitle: 'CERTIFICADO DE NOTAS',
  signerName: '',
  signatureLabel: 'Director Académico',
  signatureImageUrl: '',
  signatureScale: 135,
  autoIssueEnabled: false,
};

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async getSettings(): Promise<PlatformSettingsEntity> {
    const where = { isCurrent: true };
    let settings = await this.prisma.platformSettings.findUnique({ where });
    if (!settings) {
      try {
        settings = await this.prisma.platformSettings.create({
          data: { isCurrent: true, academyName: ACADEMY_NAME },
        });
      } catch (error) {
        if (
          !(error instanceof Prisma.PrismaClientKnownRequestError) ||
          error.code !== 'P2002'
        )
          throw error;
        settings = await this.prisma.platformSettings.findUnique({ where });
        if (!settings) throw error;
      }
    }
    if (
      settings.whatsappNumber === '51999999999' ||
      settings.supportEmail === 'soporte@academia.com'
    ) {
      settings = await this.prisma.platformSettings.update({
        where: { id: settings.id },
        data: {
          whatsappNumber:
            settings.whatsappNumber === '51999999999'
              ? null
              : settings.whatsappNumber,
          supportEmail:
            settings.supportEmail === 'soporte@academia.com'
              ? null
              : settings.supportEmail,
        },
      });
    }
    return this.toEntity(settings, {
      ...DEFAULT_CERTIFICATE_TEMPLATE,
      ...((settings.certificateTemplate as Partial<CertificateTemplateSettings> | null) ??
        {}),
    });
  }

  async getPublicSettings(): Promise<PublicPlatformSettings> {
    const settings = await this.getSettings();
    return {
      academyName: settings.academyName,
      legalName: settings.legalName,
      tagline: settings.tagline,
      description: settings.description,
      logoUrl: settings.logoUrl,
      darkLogoUrl: settings.darkLogoUrl,
      faviconUrl: settings.faviconUrl,
      primaryColor: settings.primaryColor,
      whatsappNumber: settings.whatsappNumber,
      supportEmail: settings.supportEmail,
      facebookUrl: settings.facebookUrl,
      instagramUrl: settings.instagramUrl,
      linkedinUrl: settings.linkedinUrl,
      youtubeUrl: settings.youtubeUrl,
      tiktokUrl: settings.tiktokUrl,
      xUrl: settings.xUrl,
      heroEyebrow: settings.heroEyebrow,
      heroTitle: settings.heroTitle,
      heroSubtitle: settings.heroSubtitle,
      termsUrl: settings.termsUrl,
      privacyUrl: settings.privacyUrl,
      certificateTemplate: settings.certificateTemplate
        ? {
            version: settings.certificateTemplate.version,
            primaryColor: settings.certificateTemplate.primaryColor,
            academyLabel: settings.certificateTemplate.academyLabel,
            completionTitle: settings.certificateTemplate.completionTitle,
            gradesTitle: settings.certificateTemplate.gradesTitle,
            signerName: settings.certificateTemplate.signerName ?? '',
            signatureLabel: settings.certificateTemplate.signatureLabel,
            signatureImageUrl:
              settings.certificateTemplate.signatureImageUrl ?? '',
            signatureScale: settings.certificateTemplate.signatureScale ?? 135,
          }
        : undefined,
    };
  }

  async getPaymentInstructions() {
    const { yapeNumber, yapeHolder, plinNumber, plinHolder } =
      await this.getSettings();
    return {
      yape:
        yapeNumber && yapeHolder
          ? { number: yapeNumber, holder: yapeHolder }
          : null,
      plin:
        plinNumber && plinHolder
          ? { number: plinNumber, holder: plinHolder }
          : null,
    };
  }

  async updateSettings(data: {
    academyName?: string;
    legalName?: string;
    taxId?: string;
    tagline?: string;
    description?: string;
    logoUrl?: string;
    darkLogoUrl?: string;
    faviconUrl?: string;
    primaryColor?: string;
    whatsappNumber?: string;
    yapeNumber?: string;
    yapeHolder?: string;
    plinNumber?: string;
    plinHolder?: string;
    supportEmail?: string;
    salesEmail?: string;
    address?: string;
    facebookUrl?: string;
    instagramUrl?: string;
    linkedinUrl?: string;
    youtubeUrl?: string;
    tiktokUrl?: string;
    xUrl?: string;
    heroEyebrow?: string;
    heroTitle?: string;
    heroSubtitle?: string;
    termsUrl?: string;
    privacyUrl?: string;
    certificateTemplate?: Partial<CertificateTemplateSettings>;
  }): Promise<PlatformSettingsEntity> {
    const settings = await this.getSettings();
    const { academyName, ...optionalFields } = data;
    const clean = Object.fromEntries(
      Object.entries(optionalFields).map(([key, value]) => [
        key,
        typeof value === 'string' ? value.trim() || null : value,
      ]),
    ) as Prisma.PlatformSettingsUpdateInput;
    const name = academyName?.trim();
    if (name) clean.academyName = name;
    if (data.certificateTemplate) {
      clean.certificateTemplate = {
        ...DEFAULT_CERTIFICATE_TEMPLATE,
        ...data.certificateTemplate,
        version: 'v2',
      };
    }
    const updated = await this.prisma.platformSettings.update({
      where: { id: settings.id },
      data: clean,
    });
    return this.toEntity(updated, {
      ...DEFAULT_CERTIFICATE_TEMPLATE,
      ...((updated.certificateTemplate as Partial<CertificateTemplateSettings> | null) ??
        {}),
    });
  }

  async updateWithLogos(data: UpdateSettingsDto, files: LogoFiles) {
    const settings = { ...data };
    const uploaded: string[] = [];
    try {
      for (const key of ['logoUrl', 'darkLogoUrl'] as const) {
        const file = files[key]?.[0];
        if (!file) continue;
        const mimetype =
          logoMimeTypes[extname(file.originalname).toLowerCase()];
        if (!mimetype) {
          throw new BadRequestException('El formato del logotipo no es válido');
        }
        // Reuse the provisioned bucket for public site images across storage providers.
        const reference = await this.storage.uploadFile(
          { ...file, mimetype },
          'courses',
        );
        uploaded.push(reference);
        settings[key] = reference;
      }
      const signatureFile = files.signatureImage?.[0];
      if (signatureFile) {
        const mimetype =
          signatureMimeTypes[extname(signatureFile.originalname).toLowerCase()];
        if (!mimetype) {
          throw new BadRequestException(
            'La firma debe ser una imagen PNG o JPG',
          );
        }
        const reference = await this.storage.uploadFile(
          { ...signatureFile, mimetype },
          'courses',
        );
        uploaded.push(reference);
        settings.certificateTemplate = {
          ...(settings.certificateTemplate ?? {}),
          signatureImageUrl: reference,
        };
      }
      return await this.updateSettings(settings);
    } catch (error) {
      await Promise.allSettled(
        uploaded.map((reference) => this.storage.deleteFile(reference)),
      );
      throw error;
    }
  }

  private toEntity(
    row: Prisma.PlatformSettingsGetPayload<Prisma.PlatformSettingsDefaultArgs>,
    certificateTemplate: CertificateTemplateSettings,
  ): PlatformSettingsEntity {
    return {
      id: row.id,
      academyName: row.academyName,
      legalName: row.legalName ?? undefined,
      taxId: row.taxId ?? undefined,
      tagline: row.tagline ?? undefined,
      description: row.description ?? undefined,
      logoUrl: row.logoUrl ?? undefined,
      darkLogoUrl: row.darkLogoUrl ?? undefined,
      faviconUrl: row.faviconUrl ?? undefined,
      primaryColor: row.primaryColor ?? undefined,
      whatsappNumber: row.whatsappNumber ?? undefined,
      yapeNumber: row.yapeNumber ?? undefined,
      yapeHolder: row.yapeHolder ?? undefined,
      plinNumber: row.plinNumber ?? undefined,
      plinHolder: row.plinHolder ?? undefined,
      supportEmail: row.supportEmail ?? undefined,
      salesEmail: row.salesEmail ?? undefined,
      address: row.address ?? undefined,
      facebookUrl: row.facebookUrl ?? undefined,
      instagramUrl: row.instagramUrl ?? undefined,
      linkedinUrl: row.linkedinUrl ?? undefined,
      youtubeUrl: row.youtubeUrl ?? undefined,
      tiktokUrl: row.tiktokUrl ?? undefined,
      xUrl: row.xUrl ?? undefined,
      heroEyebrow: row.heroEyebrow ?? undefined,
      heroTitle: row.heroTitle ?? undefined,
      heroSubtitle: row.heroSubtitle ?? undefined,
      termsUrl: row.termsUrl ?? undefined,
      privacyUrl: row.privacyUrl ?? undefined,
      certificateTemplate,
      updatedAt: row.updatedAt,
    };
  }
}
