ALTER TABLE "refresh_sessions" ADD COLUMN "idle_expires_at" TIMESTAMP(3);

UPDATE "refresh_sessions"
SET "idle_expires_at" = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') + INTERVAL '30 minutes'
WHERE "revoked_at" IS NULL AND "expires_at" > (CURRENT_TIMESTAMP AT TIME ZONE 'UTC');
