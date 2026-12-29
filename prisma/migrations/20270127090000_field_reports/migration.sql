-- Rapports de terrain : un message d'une conversation, rattaché à un site, avec une position facultative.
ALTER TYPE "MessageKind" ADD VALUE IF NOT EXISTS 'REPORT';
CREATE TABLE sites (
  id UUID PRIMARY KEY, tenant_id UUID NOT NULL REFERENCES organizations (id) ON DELETE CASCADE, conversation_id UUID NOT NULL, name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  archived_at TIMESTAMPTZ, created_by UUID NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, id), FOREIGN KEY (tenant_id, conversation_id) REFERENCES conversations (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX sites_conversation_id_idx ON sites (conversation_id);
CREATE TABLE field_reports (
  message_id UUID PRIMARY KEY, tenant_id UUID NOT NULL, site_id UUID NOT NULL, problem BOOLEAN NOT NULL DEFAULT false, taken_at TIMESTAMPTZ NOT NULL,
  latitude DOUBLE PRECISION CHECK (latitude BETWEEN -90 AND 90), longitude DOUBLE PRECISION CHECK (longitude BETWEEN -180 AND 180), accuracy INTEGER, CHECK ((latitude IS NULL) = (longitude IS NULL)),
  UNIQUE (tenant_id, message_id), FOREIGN KEY (tenant_id, message_id) REFERENCES messages (tenant_id, id) ON DELETE CASCADE, FOREIGN KEY (tenant_id, site_id) REFERENCES sites (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX field_reports_tenant_id_taken_at_idx ON field_reports (tenant_id, taken_at);
CREATE INDEX field_reports_site_id_taken_at_idx ON field_reports (site_id, taken_at);
DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['sites', 'field_reports'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t); EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = jigi.tenant()) WITH CHECK (tenant_id = jigi.tenant())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO jigi_app', t);
  END LOOP;
END $$;
