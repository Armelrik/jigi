-- Équipes. L'accès à un canal reste porté par ses membres : l'équipe les ajoute et les retire, elle n'ouvre rien d'elle-même.
CREATE TABLE teams (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX teams_tenant_id_name_key ON teams (tenant_id, lower(name));
CREATE TABLE team_members (
  tenant_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  team_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  lead boolean NOT NULL DEFAULT false,
  PRIMARY KEY (team_id, membership_id),
  FOREIGN KEY (tenant_id, team_id) REFERENCES teams (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, membership_id) REFERENCES memberships (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX team_members_tenant_id_membership_id_idx ON team_members (tenant_id, membership_id);
ALTER TABLE conversations ADD COLUMN team_id uuid, ADD CONSTRAINT conversations_tenant_id_team_id_fkey FOREIGN KEY (tenant_id, team_id) REFERENCES teams (tenant_id, id);
ALTER TABLE meetings ADD COLUMN team_id uuid, ADD CONSTRAINT meetings_tenant_id_team_id_fkey FOREIGN KEY (tenant_id, team_id) REFERENCES teams (tenant_id, id);
CREATE INDEX conversations_team_id_idx ON conversations (team_id);
CREATE INDEX meetings_team_id_idx ON meetings (team_id);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['teams', 'team_members'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = jigi.tenant()) WITH CHECK (tenant_id = jigi.tenant())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO jigi_app', t);
  END LOOP;
END $$;
