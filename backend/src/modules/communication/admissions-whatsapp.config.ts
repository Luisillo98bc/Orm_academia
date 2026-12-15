import type { ConfigService } from '@nestjs/config';

export function getAdmissionsWhatsAppConfig(config: ConfigService) {
  const read = (key: string) => config.get<string>(key)?.trim() ?? '';
  const recipient = read('ADMISSIONS_WHATSAPP_RECIPIENT').replace(/^\+/, '');
  const phoneId = read('ADMISSIONS_WHATSAPP_PHONE_NUMBER_ID');
  const token = read('ADMISSIONS_WHATSAPP_TOKEN');
  const version = read('ADMISSIONS_WHATSAPP_GRAPH_VERSION');
  const template = read('ADMISSIONS_WHATSAPP_TEMPLATE');
  const language = read('ADMISSIONS_WHATSAPP_LANGUAGE') || 'es';
  const website = URL.parse(read('FRONTEND_URL'));

  if (
    !/^\d{8,15}$/.test(recipient) ||
    !/^\d+$/.test(phoneId) ||
    !token ||
    !/^v\d+\.\d+$/.test(version) ||
    !/^[a-z0-9_]+$/.test(template) ||
    website?.protocol !== 'https:'
  )
    return null;

  return { recipient, phoneId, token, version, template, language, website };
}
