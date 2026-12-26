CREATE TYPE "AiState" AS ENUM ('RUNNING', 'DONE', 'FAILED', 'APPROVED');
ALTER TABLE organizations ADD COLUMN ai_enabled boolean NOT NULL DEFAULT false;
-- Traçabilité sans contenu : ni les réponses ni la synthèse ne sont conservées ici.
CREATE TABLE ai_jobs (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  kind text NOT NULL,
  source_id uuid NOT NULL,
  model text NOT NULL,
  prompt_version integer NOT NULL,
  state "AiState" NOT NULL DEFAULT 'RUNNING',
  tokens_in integer NOT NULL DEFAULT 0,
  tokens_out integer NOT NULL DEFAULT 0,
  requested_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ai_jobs_tenant_id_created_at_idx ON ai_jobs (tenant_id, created_at);
ALTER TABLE ai_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_jobs FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON ai_jobs USING (tenant_id = jigi.tenant()) WITH CHECK (tenant_id = jigi.tenant());
GRANT SELECT, INSERT, UPDATE, DELETE ON ai_jobs TO jigi_app;
