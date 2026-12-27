-- Photos de profil (par espace) et logo de l'entreprise (membership_id nul). Petites images, déjà réduites par le navigateur.
CREATE TABLE pictures (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  membership_id uuid,
  mime text NOT NULL,
  data bytea NOT NULL CHECK (octet_length(data) <= 204800),
  FOREIGN KEY (tenant_id, membership_id) REFERENCES memberships (tenant_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX pictures_tenant_id_membership_id_key ON pictures (tenant_id, membership_id);
CREATE UNIQUE INDEX pictures_logo ON pictures (tenant_id) WHERE membership_id IS NULL;
ALTER TABLE pictures ENABLE ROW LEVEL SECURITY;
ALTER TABLE pictures FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON pictures USING (tenant_id = jigi.tenant()) WITH CHECK (tenant_id = jigi.tenant());
GRANT SELECT, INSERT, UPDATE, DELETE ON pictures TO jigi_app;
