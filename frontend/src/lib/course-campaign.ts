export const courseInquiryAnchor = "solicitar-informacion";

const socialSources = new Map([
  ["facebook", "Facebook"],
  ["instagram", "Instagram"],
  ["tiktok", "TikTok"],
  ["whatsapp", "WhatsApp"],
]);

export function getSocialSourceLabel(value: string | null) {
  return socialSources.get(value?.trim().toLowerCase() ?? "");
}

export function courseCampaignHref(path: string, source: string | null, openInquiry = false) {
  if (!source || !getSocialSourceLabel(source)) return path;
  const query = new URLSearchParams({ utm_source: source.trim().toLowerCase() });
  return `${path}?${query}${openInquiry ? `#${courseInquiryAnchor}` : ""}`;
}

export function cohortInquiryHref(cohortId: string, source: string | null) {
  return `${courseCampaignHref(`/cohorts/${cohortId}`, source)}#${courseInquiryAnchor}`;
}
