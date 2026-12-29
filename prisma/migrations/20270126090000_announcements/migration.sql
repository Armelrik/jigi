-- Annonces : un message que chaque membre de la conversation doit confirmer.
ALTER TYPE "MessageKind" ADD VALUE IF NOT EXISTS 'ANNOUNCE';
CREATE TABLE announcement_receipts (
  message_id UUID NOT NULL, membership_id UUID NOT NULL, tenant_id UUID NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (message_id, membership_id),
  FOREIGN KEY (tenant_id, message_id) REFERENCES messages (tenant_id, id) ON DELETE CASCADE, FOREIGN KEY (tenant_id, membership_id) REFERENCES memberships (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX announcement_receipts_tenant_id_membership_id_idx ON announcement_receipts (tenant_id, membership_id);
ALTER TABLE announcement_receipts ENABLE ROW LEVEL SECURITY; ALTER TABLE announcement_receipts FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON announcement_receipts USING (tenant_id = jigi.tenant()) WITH CHECK (tenant_id = jigi.tenant());
GRANT SELECT, INSERT, UPDATE, DELETE ON announcement_receipts TO jigi_app;
