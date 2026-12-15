ALTER TABLE "courses"
  ADD COLUMN "public_outline_url" VARCHAR(500),
  ADD COLUMN "requires_guardian" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "enrollment_guardian_authorizations" (
  "enrollment_id" UUID NOT NULL PRIMARY KEY REFERENCES "enrollments"("id") ON DELETE CASCADE,
  "guardian_name" VARCHAR(150) NOT NULL,
  "guardian_phone" VARCHAR(30) NOT NULL,
  "evidence_reference" VARCHAR(200) NOT NULL,
  "verified_by" UUID NOT NULL,
  "verified_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

UPDATE "courses" AS course
SET "requires_guardian" = true, "public_outline_url" = '/temarios/' || summer.filename || '.pdf'
FROM (VALUES
  ('VM-2027-01', 'ai-explorers'),
  ('VM-2027-02', 'python-game-lab'),
  ('VM-2027-03', 'web-creators-ai'),
  ('VM-2027-04', 'robotech-lab'),
  ('VM-2027-05', 'roblox-game-developer')
) AS summer(code, filename)
WHERE course.code = summer.code AND course.deleted_at IS NULL;

CREATE FUNCTION require_guardian_authorization_on_activation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status NOT IN ('ACTIVE', 'COMPLETED') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.status = OLD.status AND NEW.cohort_id = OLD.cohort_id THEN
    RETURN NEW;
  END IF;
  IF EXISTS (
    SELECT 1 FROM cohorts JOIN courses ON courses.id = cohorts.course_id
    WHERE cohorts.id = NEW.cohort_id AND courses.requires_guardian
  ) AND NOT EXISTS (
    SELECT 1 FROM enrollment_guardian_authorizations WHERE enrollment_id = NEW.id
  ) THEN
    RAISE EXCEPTION 'La matrícula requiere una autorización de apoderado verificada'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER enrollment_guardian_authorization_before_activation
BEFORE INSERT OR UPDATE OF status, cohort_id ON enrollments
FOR EACH ROW EXECUTE FUNCTION require_guardian_authorization_on_activation();
