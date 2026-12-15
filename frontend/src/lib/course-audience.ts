export function courseAudienceLabel(audience?: string | null) {
  const text = audience?.trim();
  if (!text) return null;
  const ageRange = text.match(/\b(\d{1,2})\s*(?:a|–|-)\s*(\d{1,2})\s+años\b/i);
  return ageRange ? `De ${ageRange[1]} a ${ageRange[2]} años` : text;
}
