CREATE TYPE "NotifyLevel" AS ENUM ('ALL', 'DIRECT', 'NONE');
ALTER TABLE memberships ADD COLUMN notify "NotifyLevel" NOT NULL DEFAULT 'DIRECT', ADD COLUMN notify_preview boolean NOT NULL DEFAULT false;

-- Appareil d'une personne (pas d'une organisation), comme les sessions : le droit de recevoir est revérifié à chaque envoi.
CREATE TABLE push_subscriptions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  seen_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX push_subscriptions_endpoint_key ON push_subscriptions (endpoint);
CREATE INDEX push_subscriptions_user_id_idx ON push_subscriptions (user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON push_subscriptions TO jigi_app;
