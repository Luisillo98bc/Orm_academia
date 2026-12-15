-- Eliminar el bloqueo de autorización del apoderado en matrículas y compras en línea
DROP TRIGGER IF EXISTS "enrollment_guardian_authorization_before_activation" ON "enrollments";
DROP FUNCTION IF EXISTS "require_guardian_authorization_on_activation"();

UPDATE "courses"
SET "requires_guardian" = false
WHERE "requires_guardian" = true;

UPDATE "enrollments"
SET "status" = 'ACTIVE'
WHERE "status" = 'PENDING_AUTHORIZATION';
