-- Dossiers communs à l'espace. Classer un fichier ne change pas qui peut le lire : les droits restent ceux de sa conversation.
CREATE TABLE folders (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX folders_tenant_id_name_key ON folders (tenant_id, lower(name));
ALTER TABLE files ADD COLUMN folder_id uuid;
ALTER TABLE files ADD CONSTRAINT files_tenant_id_folder_id_fkey FOREIGN KEY (tenant_id, folder_id) REFERENCES folders (tenant_id, id);
CREATE INDEX files_folder_id_idx ON files (folder_id);
ALTER TABLE folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE folders FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON folders USING (tenant_id = jigi.tenant()) WITH CHECK (tenant_id = jigi.tenant());
GRANT SELECT, INSERT, UPDATE, DELETE ON folders TO jigi_app;
