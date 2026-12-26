CREATE TYPE "RecordingState" AS ENUM ('STARTING', 'RECORDING', 'PROCESSING', 'READY', 'EXPIRED', 'FAILED');
CREATE TYPE "TextState" AS ENUM ('NONE', 'RUNNING', 'DONE', 'FAILED');
CREATE TYPE "MinutesState" AS ENUM ('NONE', 'RUNNING', 'DRAFT', 'APPROVED', 'REJECTED', 'FAILED');
-- L'enregistrement est fermé tant qu'un administrateur ne l'a pas ouvert.
ALTER TABLE organizations ADD COLUMN recording_enabled boolean NOT NULL DEFAULT false, ADD COLUMN recording_days integer NOT NULL DEFAULT 30;
-- Une réunion sensible peut l'interdire.
ALTER TABLE meetings ADD COLUMN recordable boolean NOT NULL DEFAULT true;
CREATE TABLE recordings (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  meeting_id uuid NOT NULL,
  started_by uuid NOT NULL,
  video boolean NOT NULL,
  transcribe boolean NOT NULL,
  state "RecordingState" NOT NULL DEFAULT 'STARTING',
  audio_egress text,
  video_egress text,
  audio_size bigint,
  video_size bigint,
  duration_ms integer,
  stop_by timestamptz,
  checked_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  text_state "TextState" NOT NULL DEFAULT 'NONE',
  next_byte bigint NOT NULL DEFAULT 0,
  segments jsonb NOT NULL DEFAULT '[]',
  minutes_state "MinutesState" NOT NULL DEFAULT 'NONE',
  next_line integer NOT NULL DEFAULT 0,
  minutes jsonb,
  approved_by uuid,
  approved_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  lease_until timestamptz,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, meeting_id) REFERENCES meetings (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX recordings_meeting_id_idx ON recordings (meeting_id);
CREATE INDEX recordings_tenant_id_created_at_idx ON recordings (tenant_id, created_at);
-- Un seul enregistrement à la fois par réunion.
CREATE UNIQUE INDEX recordings_active_key ON recordings (meeting_id) WHERE state IN ('STARTING', 'RECORDING');
ALTER TABLE recordings ENABLE ROW LEVEL SECURITY;
ALTER TABLE recordings FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON recordings USING (tenant_id = jigi.tenant()) WITH CHECK (tenant_id = jigi.tenant());
GRANT SELECT, INSERT, UPDATE, DELETE ON recordings TO jigi_app;
-- Une action vient d'un Daily ou d'un compte rendu de réunion.
ALTER TABLE actions ALTER COLUMN daily_id DROP NOT NULL, ADD COLUMN meeting_id uuid;
ALTER TABLE actions ADD CONSTRAINT actions_tenant_id_meeting_id_fkey FOREIGN KEY (tenant_id, meeting_id) REFERENCES meetings (tenant_id, id) ON DELETE CASCADE;
ALTER TABLE actions ADD CONSTRAINT actions_source_check CHECK (num_nonnulls(daily_id, meeting_id) = 1);
CREATE INDEX actions_meeting_id_idx ON actions (meeting_id);
