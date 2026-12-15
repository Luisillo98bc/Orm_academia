ALTER TABLE "prospects" ADD COLUMN "enrollment_id" UUID;

CREATE UNIQUE INDEX "prospects_enrollment_id_key" ON "prospects"("enrollment_id");

ALTER TABLE "prospects" ADD CONSTRAINT "prospects_enrollment_id_fkey"
    FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
