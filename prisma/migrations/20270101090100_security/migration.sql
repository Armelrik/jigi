-- Isolation des organisations (RLS). Le rôle applicatif jigi_app n'est ni propriétaire ni BYPASSRLS.
-- Le contexte est posé par transaction (SET LOCAL) : app.tenant_id, app.user_id, app.lookup.
-- Sans contexte, aucune ligne métier n'est visible.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jigi_app') THEN
    CREATE ROLE jigi_app NOLOGIN NOBYPASSRLS;
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS jigi;
CREATE FUNCTION jigi.tenant() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$;
CREATE FUNCTION jigi.usr() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
CREATE FUNCTION jigi.lookup() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.lookup', true), '') $$;

GRANT USAGE ON SCHEMA public, jigi TO jigi_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA jigi TO jigi_app;

DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'tenant_id' LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = jigi.tenant()) WITH CHECK (tenant_id = jigi.tenant())', t);
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (tenant_id) REFERENCES organizations(id) ON DELETE CASCADE', t, t || '_tenant_fk');
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO jigi_app', t);
  END LOOP;
END $$;

ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON organizations USING (id = jigi.tenant()) WITH CHECK (id = jigi.tenant());
-- Une personne voit la liste de ses organisations, et rien d'autre, hors contexte d'organisation.
CREATE POLICY own_memberships ON memberships FOR SELECT USING (user_id = jigi.usr());
CREATE POLICY own_organizations ON organizations FOR SELECT USING (EXISTS (SELECT 1 FROM memberships m WHERE m.tenant_id = organizations.id AND m.user_id = jigi.usr() AND m.status = 'ACTIVE'));
-- Accès par secret : la valeur exacte est exigée, elle n'est jamais énumérable.
CREATE POLICY by_token ON invitations FOR SELECT USING (token_hash = jigi.lookup());
CREATE POLICY by_code ON meetings FOR SELECT USING (code = jigi.lookup());
CREATE POLICY by_kudi ON organizations FOR SELECT USING (kudi_tenant_id::text = jigi.lookup());

GRANT SELECT, INSERT, UPDATE ON organizations TO jigi_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON users, external_identities, sessions, user_tokens, rate_hits, external_receipts TO jigi_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO jigi_app;

-- Journal d'audit et consommation : ajout seul pour l'application.
REVOKE UPDATE, DELETE ON audit_logs, usage_events FROM jigi_app;

-- Une organisation garde au plus un propriétaire actif.
CREATE UNIQUE INDEX one_owner ON memberships (tenant_id) WHERE role = 'OWNER' AND status = 'ACTIVE';
CREATE INDEX messages_search ON messages USING gin (to_tsvector('simple', body)) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX channel_name ON conversations (tenant_id, lower(name)) WHERE kind = 'CHANNEL';
ALTER TABLE meetings ADD CONSTRAINT meeting_conversation_fk FOREIGN KEY (tenant_id, conversation_id) REFERENCES conversations (tenant_id, id) ON DELETE CASCADE;
ALTER TABLE attendees ADD CONSTRAINT attendee_membership_fk FOREIGN KEY (tenant_id, membership_id) REFERENCES memberships (tenant_id, id) ON DELETE CASCADE;
ALTER TABLE mentions ADD CONSTRAINT mention_membership_fk FOREIGN KEY (tenant_id, membership_id) REFERENCES memberships (tenant_id, id) ON DELETE CASCADE;
ALTER TABLE reactions ADD CONSTRAINT reaction_membership_fk FOREIGN KEY (tenant_id, membership_id) REFERENCES memberships (tenant_id, id) ON DELETE CASCADE;
