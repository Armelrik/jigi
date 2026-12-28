-- Lien d'invitation de l'espace, à partager (WhatsApp, SMS…). Un seul actif par espace ; il se renouvelle et se retire.
CREATE TABLE join_links (
  tenant_id UUID PRIMARY KEY REFERENCES organizations (id) ON DELETE CASCADE, token TEXT NOT NULL UNIQUE, created_by UUID NOT NULL,
  uses INTEGER NOT NULL DEFAULT 0, expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE join_links ENABLE ROW LEVEL SECURITY; ALTER TABLE join_links FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON join_links USING (tenant_id = jigi.tenant()) WITH CHECK (tenant_id = jigi.tenant());
CREATE POLICY by_token ON join_links FOR SELECT USING (token = jigi.lookup());
GRANT SELECT, INSERT, UPDATE, DELETE ON join_links TO jigi_app;
