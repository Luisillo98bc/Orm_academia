export class PlatformSettingsEntity {
  id: string;
  academyName: string;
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
  certificateTemplate?: CertificateTemplateSettings | null;
  updatedAt: Date;
}

export type PublicPlatformSettings = Pick<
  PlatformSettingsEntity,
  | 'academyName'
  | 'legalName'
  | 'tagline'
  | 'description'
  | 'logoUrl'
  | 'darkLogoUrl'
  | 'faviconUrl'
  | 'primaryColor'
  | 'whatsappNumber'
  | 'supportEmail'
  | 'facebookUrl'
  | 'instagramUrl'
  | 'linkedinUrl'
  | 'youtubeUrl'
  | 'tiktokUrl'
  | 'xUrl'
  | 'heroEyebrow'
  | 'heroTitle'
  | 'heroSubtitle'
  | 'termsUrl'
  | 'privacyUrl'
  | 'certificateTemplate'
>;

export interface CertificateTemplateSettings {
  version: string;
  primaryColor: string;
  academyLabel: string;
  completionTitle: string;
  gradesTitle: string;
  signerName?: string;
  signatureLabel: string;
  signatureImageUrl?: string;
  signatureScale?: number;
  autoIssueEnabled?: boolean;
}
