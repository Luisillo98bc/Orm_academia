BEGIN;

ALTER TABLE "platform_settings" ADD COLUMN "is_current" BOOLEAN;

-- Keep older configurations for recovery and mark only the most recent one as current.
UPDATE "platform_settings"
SET "is_current" = true
WHERE "id" = (
  SELECT "id" FROM "platform_settings"
  ORDER BY "updated_at" DESC, "id" ASC
  LIMIT 1
);

ALTER TABLE "platform_settings"
  ALTER COLUMN "is_current" SET DEFAULT true,
  ADD CONSTRAINT "platform_settings_current_or_archived" CHECK ("is_current" IS DISTINCT FROM false);

CREATE UNIQUE INDEX "platform_settings_is_current_key" ON "platform_settings" ("is_current");

COMMIT;
