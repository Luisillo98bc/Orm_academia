-- Restore the default RRHH permissions when roles were seeded after migrations.
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "assigned_at")
SELECT gen_random_uuid(), roles.id, permissions.id, NOW()
FROM "roles" AS roles
JOIN "permissions" AS permissions
  ON permissions.subject = 'rrhh' AND permissions.action IN ('read', 'update') AND permissions.deleted_at IS NULL
WHERE roles.name = 'RRHH' AND roles.deleted_at IS NULL
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
