-- AegisSEA Phase 1 schema: documents, chunks, roles, forced RLS
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aegis_app') THEN
    CREATE ROLE aegis_app LOGIN PASSWORD 'aegis_app_dev';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aegis_ingest') THEN
    CREATE ROLE aegis_ingest LOGIN PASSWORD 'aegis_ingest_dev';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aegis_eval') THEN
    CREATE ROLE aegis_eval LOGIN PASSWORD 'aegis_eval_dev';
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  source_path TEXT NOT NULL UNIQUE,
  lang TEXT NOT NULL DEFAULT 'en',
  department TEXT NOT NULL,
  allowed_roles TEXT[] NOT NULL,
  checksum TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  chunk_index INT NOT NULL,
  content TEXT NOT NULL,
  lang TEXT NOT NULL DEFAULT 'en',
  department TEXT NOT NULL,
  allowed_roles TEXT[] NOT NULL,
  embedding vector(1024) NOT NULL,
  tsv tsvector GENERATED ALWAYS AS (to_tsvector('simple', content)) STORED,
  UNIQUE (document_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS chunks_embedding_hnsw
  ON chunks USING hnsw (embedding vector_cosine_ops);

CREATE INDEX IF NOT EXISTS chunks_tsv_gin ON chunks USING gin (tsv);
CREATE INDEX IF NOT EXISTS chunks_allowed_roles_gin ON chunks USING gin (allowed_roles);
CREATE INDEX IF NOT EXISTS documents_allowed_roles_gin ON documents USING gin (allowed_roles);

ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents FORCE ROW LEVEL SECURITY;
ALTER TABLE chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE chunks FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS documents_role_read ON documents;
CREATE POLICY documents_role_read ON documents
  FOR SELECT TO aegis_app
  USING (allowed_roles && string_to_array(current_setting('app.roles', true), ','));

DROP POLICY IF EXISTS chunks_role_read ON chunks;
CREATE POLICY chunks_role_read ON chunks
  FOR SELECT TO aegis_app
  USING (allowed_roles && string_to_array(current_setting('app.roles', true), ','));

DROP POLICY IF EXISTS documents_ingest_all ON documents;
CREATE POLICY documents_ingest_all ON documents
  FOR ALL TO aegis_ingest
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS chunks_ingest_all ON chunks;
CREATE POLICY chunks_ingest_all ON chunks
  FOR ALL TO aegis_ingest
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS documents_eval_read ON documents;
CREATE POLICY documents_eval_read ON documents
  FOR SELECT TO aegis_eval
  USING (true);

DROP POLICY IF EXISTS chunks_eval_read ON chunks;
CREATE POLICY chunks_eval_read ON chunks
  FOR SELECT TO aegis_eval
  USING (true);

GRANT USAGE ON SCHEMA public TO aegis_app, aegis_ingest, aegis_eval;
GRANT SELECT ON documents, chunks TO aegis_app, aegis_eval;
GRANT SELECT, INSERT, UPDATE, DELETE ON documents, chunks TO aegis_ingest;
