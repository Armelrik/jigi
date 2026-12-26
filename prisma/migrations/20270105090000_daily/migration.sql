CREATE TYPE "ActionStatus" AS ENUM ('TODO', 'DOING', 'DONE');
CREATE TABLE dailies (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL,
  days integer[] NOT NULL,
  due_time text NOT NULL CHECK (due_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  timezone text NOT NULL,
  questions text[] NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT dailies_tenant_id_conversation_id_fkey FOREIGN KEY (tenant_id, conversation_id) REFERENCES conversations(tenant_id, id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX dailies_tenant_id_id_key ON dailies (tenant_id, id);
CREATE UNIQUE INDEX dailies_tenant_id_conversation_id_key ON dailies (tenant_id, conversation_id);

-- Une journée garde ses propres questions : modifier le Daily n'altère jamais les anciens résultats.
CREATE TABLE daily_runs (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  daily_id uuid NOT NULL,
  day date NOT NULL,
  due_at timestamptz NOT NULL,
  questions text[] NOT NULL,
  CONSTRAINT daily_runs_tenant_id_daily_id_fkey FOREIGN KEY (tenant_id, daily_id) REFERENCES dailies(tenant_id, id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX daily_runs_tenant_id_id_key ON daily_runs (tenant_id, id);
CREATE UNIQUE INDEX daily_runs_daily_id_day_key ON daily_runs (daily_id, day);

CREATE TABLE daily_responses (
  tenant_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  run_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  absent boolean NOT NULL DEFAULT false,
  answers text[] NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (run_id, membership_id),
  CONSTRAINT daily_responses_tenant_id_run_id_fkey FOREIGN KEY (tenant_id, run_id) REFERENCES daily_runs(tenant_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT daily_responses_tenant_id_membership_id_fkey FOREIGN KEY (tenant_id, membership_id) REFERENCES memberships(tenant_id, id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE actions (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  daily_id uuid NOT NULL,
  title text NOT NULL,
  assignee_id uuid NOT NULL,
  due_on date,
  status "ActionStatus" NOT NULL DEFAULT 'TODO',
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  done_at timestamptz,
  CONSTRAINT actions_tenant_id_daily_id_fkey FOREIGN KEY (tenant_id, daily_id) REFERENCES dailies(tenant_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT actions_tenant_id_assignee_id_fkey FOREIGN KEY (tenant_id, assignee_id) REFERENCES memberships(tenant_id, id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX actions_daily_id_status_idx ON actions (daily_id, status);
CREATE INDEX actions_tenant_id_assignee_id_status_idx ON actions (tenant_id, assignee_id, status);
CREATE INDEX files_tenant_id_created_at_idx ON files (tenant_id, created_at);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['dailies', 'daily_runs', 'daily_responses', 'actions'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = jigi.tenant()) WITH CHECK (tenant_id = jigi.tenant())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO jigi_app', t);
  END LOOP;
END $$;
