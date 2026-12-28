-- Discussion de réunion conservée, et droits de parole ou de partage décidés par l'hôte.
CREATE TABLE meeting_messages (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  meeting_id uuid NOT NULL,
  attendee_id uuid NOT NULL REFERENCES attendees(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (tenant_id, meeting_id) REFERENCES meetings (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX meeting_messages_meeting_id_created_at_idx ON meeting_messages (meeting_id, created_at);
CREATE INDEX meeting_messages_attendee_id_idx ON meeting_messages (attendee_id);
CREATE INDEX meeting_messages_tenant_id_created_at_idx ON meeting_messages (tenant_id, created_at);
ALTER TABLE meeting_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE meeting_messages FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON meeting_messages USING (tenant_id = jigi.tenant()) WITH CHECK (tenant_id = jigi.tenant());
GRANT SELECT, INSERT, UPDATE, DELETE ON meeting_messages TO jigi_app;

ALTER TABLE meetings ADD COLUMN mics_open BOOLEAN NOT NULL DEFAULT true, ADD COLUMN share_open BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE attendees ADD COLUMN can_speak BOOLEAN NOT NULL DEFAULT false;
