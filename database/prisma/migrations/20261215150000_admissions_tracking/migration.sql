BEGIN;

ALTER TABLE "enrollments" ADD COLUMN "first_classroom_access_at" TIMESTAMP(3);

CREATE INDEX "enrollments_status_reservation_expires_at_idx"
  ON "enrollments" ("status", "reservation_expires_at")
  WHERE "deleted_at" IS NULL AND "reservation_expires_at" IS NOT NULL;

CREATE TABLE "automation_runs" (
  "id" UUID NOT NULL,
  "executed" BOOLEAN NOT NULL,
  "failed" BOOLEAN NOT NULL DEFAULT false,
  "result" JSONB NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "automation_runs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "automation_runs_created_at_idx" ON "automation_runs" ("created_at");

COMMIT;
