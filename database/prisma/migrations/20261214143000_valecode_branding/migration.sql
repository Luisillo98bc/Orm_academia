BEGIN;

ALTER TABLE "platform_settings"
  ALTER COLUMN "academy_name" SET DEFAULT 'VALECODE',
  ALTER COLUMN "logo_url" SET DEFAULT '/branding/valecode-light.webp',
  ALTER COLUMN "dark_logo_url" SET DEFAULT '/branding/valecode-dark.webp',
  ALTER COLUMN "favicon_url" SET DEFAULT '/branding/valecode-icon-192.png';

UPDATE "platform_settings"
SET "academy_name" = 'VALECODE',
    "logo_url" = '/branding/valecode-light.webp',
    "dark_logo_url" = '/branding/valecode-dark.webp',
    "favicon_url" = '/branding/valecode-icon-192.png',
    "tagline" = regexp_replace("tagline", '(V&M Academy|VM Academy|NTS KIDS)(?![[:space:]]+S[.]?A[.]?C)', 'VALECODE', 'gi'),
    "description" = regexp_replace("description", '(V&M Academy|VM Academy|NTS KIDS)(?![[:space:]]+S[.]?A[.]?C)', 'VALECODE', 'gi'),
    "hero_eyebrow" = regexp_replace("hero_eyebrow", '(V&M Academy|VM Academy|NTS KIDS)(?![[:space:]]+S[.]?A[.]?C)', 'VALECODE', 'gi'),
    "hero_title" = regexp_replace("hero_title", '(V&M Academy|VM Academy|NTS KIDS)(?![[:space:]]+S[.]?A[.]?C)', 'VALECODE', 'gi'),
    "hero_subtitle" = regexp_replace("hero_subtitle", '(V&M Academy|VM Academy|NTS KIDS)(?![[:space:]]+S[.]?A[.]?C)', 'VALECODE', 'gi'),
    "certificate_template" = CASE
      WHEN jsonb_typeof("certificate_template") = 'object'
      THEN "certificate_template" || '{"academyLabel":"VALECODE"}'::jsonb
      ELSE "certificate_template"
    END,
    "updated_at" = CURRENT_TIMESTAMP
WHERE "is_current" IS TRUE;

-- The previous outlines remain available with their original credentials.
UPDATE "courses"
SET "public_outline_url" = replace("public_outline_url", '.pdf', '-valecode.pdf')
WHERE "public_outline_url" IN (
  '/temarios/ai-explorers.pdf',
  '/temarios/python-game-lab.pdf',
  '/temarios/roblox-game-developer.pdf',
  '/temarios/robotech-lab.pdf',
  '/temarios/web-creators-ai.pdf'
);

COMMIT;
