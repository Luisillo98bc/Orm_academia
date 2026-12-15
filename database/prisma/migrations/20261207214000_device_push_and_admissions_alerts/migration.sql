BEGIN;

CREATE TABLE "web_push_subscriptions" (
  "id" UUID NOT NULL PRIMARY KEY,
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "endpoint" VARCHAR(2048) NOT NULL UNIQUE,
  "p256dh" VARCHAR(100) NOT NULL,
  "auth" VARCHAR(30) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "web_push_subscriptions_user_id_idx" ON "web_push_subscriptions" ("user_id");

CREATE TABLE "admissions_alerts" (
  "id" UUID NOT NULL PRIMARY KEY,
  "user_id" UUID UNIQUE REFERENCES "users"("id") ON DELETE CASCADE,
  "prospect_id" UUID UNIQUE REFERENCES "prospects"("id") ON DELETE CASCADE,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "notified_at" TIMESTAMP(3),
  "whatsapp_status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  CHECK (("user_id" IS NOT NULL) <> ("prospect_id" IS NOT NULL))
);
CREATE INDEX "admissions_alerts_notified_at_created_at_idx" ON "admissions_alerts" ("notified_at", "created_at");
CREATE INDEX "admissions_alerts_whatsapp_status_created_at_idx" ON "admissions_alerts" ("whatsapp_status", "created_at");

COMMIT;
