-- Messages épinglés, sondages et envoi programmé.
ALTER TYPE "MessageKind" ADD VALUE IF NOT EXISTS 'POLL';
ALTER TABLE messages ADD COLUMN pinned_at TIMESTAMPTZ, ADD COLUMN pinned_by UUID;
CREATE INDEX messages_pinned ON messages (conversation_id, pinned_at) WHERE pinned_at IS NOT NULL;

CREATE TABLE polls (
  message_id UUID PRIMARY KEY, tenant_id UUID NOT NULL, multiple BOOLEAN NOT NULL, anonymous BOOLEAN NOT NULL, closed_at TIMESTAMPTZ,
  UNIQUE (tenant_id, message_id), FOREIGN KEY (tenant_id, message_id) REFERENCES messages (tenant_id, id) ON DELETE CASCADE
);
CREATE TABLE poll_options (
  id UUID PRIMARY KEY, tenant_id UUID NOT NULL, message_id UUID NOT NULL, position INTEGER NOT NULL, label TEXT NOT NULL CHECK (char_length(label) BETWEEN 1 AND 120),
  UNIQUE (message_id, position), UNIQUE (tenant_id, id), FOREIGN KEY (tenant_id, message_id) REFERENCES polls (tenant_id, message_id) ON DELETE CASCADE
);
CREATE TABLE poll_votes (
  option_id UUID NOT NULL, membership_id UUID NOT NULL, tenant_id UUID NOT NULL, PRIMARY KEY (option_id, membership_id),
  FOREIGN KEY (tenant_id, option_id) REFERENCES poll_options (tenant_id, id) ON DELETE CASCADE, FOREIGN KEY (tenant_id, membership_id) REFERENCES memberships (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX poll_votes_tenant_id_membership_id_idx ON poll_votes (tenant_id, membership_id);
CREATE TABLE scheduled_messages (
  id UUID PRIMARY KEY, tenant_id UUID NOT NULL, conversation_id UUID NOT NULL, sender_id UUID NOT NULL, body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 8000), send_at TIMESTAMPTZ NOT NULL,
  failed BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (tenant_id, conversation_id) REFERENCES conversations (tenant_id, id) ON DELETE CASCADE, FOREIGN KEY (tenant_id, sender_id) REFERENCES memberships (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX scheduled_messages_tenant_id_send_at_idx ON scheduled_messages (tenant_id, send_at);
CREATE INDEX scheduled_messages_conversation_id_sender_id_idx ON scheduled_messages (conversation_id, sender_id);

DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['polls', 'poll_options', 'poll_votes', 'scheduled_messages'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t); EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = jigi.tenant()) WITH CHECK (tenant_id = jigi.tenant())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO jigi_app', t);
  END LOOP;
END $$;
