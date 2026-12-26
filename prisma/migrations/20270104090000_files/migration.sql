CREATE TYPE "FileState" AS ENUM ('PENDING', 'READY', 'TRASH');
CREATE TABLE files (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL,
  uploader_id uuid NOT NULL,
  message_id uuid,
  name text NOT NULL,
  mime text NOT NULL,
  size integer NOT NULL CHECK (size > 0),
  state "FileState" NOT NULL DEFAULT 'PENDING',
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT files_tenant_id_conversation_id_fkey FOREIGN KEY (tenant_id, conversation_id) REFERENCES conversations(tenant_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT files_tenant_id_uploader_id_fkey FOREIGN KEY (tenant_id, uploader_id) REFERENCES memberships(tenant_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT files_tenant_id_message_id_fkey FOREIGN KEY (tenant_id, message_id) REFERENCES messages(tenant_id, id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX files_message_id_idx ON files (message_id);
CREATE INDEX files_tenant_id_state_created_at_idx ON files (tenant_id, state, created_at);
ALTER TABLE files ENABLE ROW LEVEL SECURITY;
ALTER TABLE files FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON files USING (tenant_id = jigi.tenant()) WITH CHECK (tenant_id = jigi.tenant());
GRANT SELECT, INSERT, UPDATE, DELETE ON files TO jigi_app;
