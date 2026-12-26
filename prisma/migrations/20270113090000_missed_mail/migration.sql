-- E-mail groupé pour les mentions et discussions privées restées non lues.
ALTER TABLE memberships ADD COLUMN notify_email boolean NOT NULL DEFAULT true, ADD COLUMN mailed_at timestamptz;
-- Dernier message déjà signalé par e-mail : jamais deux fois le même.
ALTER TABLE conversation_members ADD COLUMN mailed_seq integer NOT NULL DEFAULT 0;
