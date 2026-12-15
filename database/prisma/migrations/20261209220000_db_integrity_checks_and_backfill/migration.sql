-- Backfill missing admissions alerts for historical prospects (silently marked SKIPPED/notified)
INSERT INTO "admissions_alerts" ("id", "prospect_id", "created_at", "notified_at", "whatsapp_status")
SELECT gen_random_uuid(), p."id", p."created_at", NOW(), 'SKIPPED'
FROM "prospects" p
WHERE NOT EXISTS (
  SELECT 1 FROM "admissions_alerts" a WHERE a."prospect_id" = p."id"
);

-- Integrity constraints on cohorts, payments, evaluations, grades, teacher evaluations and costs
ALTER TABLE "cohorts"
  ADD CONSTRAINT "cohorts_dates_valid" CHECK ("end_date" >= "start_date"),
  ADD CONSTRAINT "cohorts_max_students_positive" CHECK ("max_students" > 0),
  ADD CONSTRAINT "cohorts_installments_positive" CHECK ("installments" >= 1),
  ADD CONSTRAINT "cohorts_discount_range" CHECK ("discount_percentage" >= 0 AND "discount_percentage" <= 100);

ALTER TABLE "payments"
  ADD CONSTRAINT "payments_installments_valid" CHECK (
    "installment_number" >= 1
    AND "total_installments" >= 1
    AND "paid_installments" >= 0
    AND "paid_installments" <= "total_installments"
  );

ALTER TABLE "evaluations"
  ADD CONSTRAINT "evaluations_bounds_valid" CHECK (
    "weight" >= 0 AND "weight" <= 100
    AND "max_score" > 0
    AND "max_attempts" >= 1
  );

ALTER TABLE "grades"
  ADD CONSTRAINT "grades_score_nonnegative" CHECK ("score" >= 0);

ALTER TABLE "teacher_evaluations"
  ADD CONSTRAINT "teacher_evaluations_score_range" CHECK ("score" >= 1 AND "score" <= 5);

ALTER TABLE "operating_costs"
  ADD CONSTRAINT "operating_costs_amount_nonnegative" CHECK ("amount" >= 0);

-- Foreign key and index on guardian authorization verifier
CREATE INDEX IF NOT EXISTS "enrollment_guardian_authorizations_verified_by_idx"
  ON "enrollment_guardian_authorizations"("verified_by");

ALTER TABLE "enrollment_guardian_authorizations"
  ADD CONSTRAINT "enrollment_guardian_authorizations_verified_by_fkey"
  FOREIGN KEY ("verified_by") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
