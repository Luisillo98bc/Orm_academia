BEGIN;

ALTER TABLE "admissions_alerts" ADD COLUMN "is_follow_up" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "admissions_alerts_prospect_id_idx" ON "admissions_alerts"("prospect_id");
ALTER TABLE "admissions_alerts" DROP CONSTRAINT "admissions_alerts_prospect_id_key";

ALTER TABLE "prospect_notes" ALTER COLUMN "author_id" DROP NOT NULL;

CREATE UNIQUE INDEX "teacher_evaluations_cohort_id_teacher_id_student_id_key"
  ON "teacher_evaluations"("cohort_id", "teacher_id", "student_id");
DROP INDEX "teacher_evaluations_cohort_id_student_id_key";

COMMIT;
