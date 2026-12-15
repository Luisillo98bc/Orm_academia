ALTER TYPE "NotificationChannel" ADD VALUE IF NOT EXISTS 'PUSH';

ALTER TABLE "notification_deliveries"
    ADD COLUMN "next_attempt_at" TIMESTAMP(3);

CREATE INDEX "notification_deliveries_retry_idx"
    ON "notification_deliveries"("channel", "status", "next_attempt_at");

ALTER TABLE "admissions_alerts"
    ADD COLUMN "whatsapp_attempts" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "whatsapp_attempted_at" TIMESTAMP(3),
    ADD COLUMN "whatsapp_next_attempt_at" TIMESTAMP(3),
    ADD COLUMN "whatsapp_last_error" VARCHAR(500);

CREATE INDEX "admissions_alerts_whatsapp_retry_idx"
    ON "admissions_alerts"("whatsapp_status", "whatsapp_next_attempt_at");
