\set ON_ERROR_STOP on
BEGIN;
SELECT pg_advisory_xact_lock(711231);
CREATE TABLE IF NOT EXISTS schema_migrations (
  version integer PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);
SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version = 1) AS applied \gset
\if :applied
  \echo Migration 1 already applied
\else
  \ir 001_circulation.sql
  INSERT INTO schema_migrations (version) VALUES (1);
\endif
COMMIT;
