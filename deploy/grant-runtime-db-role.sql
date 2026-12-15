\set ON_ERROR_STOP on
BEGIN;

GRANT CONNECT ON DATABASE academia_virtual TO academia_app;
GRANT USAGE ON SCHEMA public TO academia_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO academia_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO academia_app;

-- Run as the role that owns existing objects and will execute later migrations.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO academia_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO academia_app;

REVOKE ALL ON TABLE public._prisma_migrations FROM academia_app;

COMMIT;
