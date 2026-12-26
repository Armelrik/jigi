-- Double authentification (TOTP) : secret chiffré par l'application, codes de secours hachés, dernier code utilisé retenu.
ALTER TABLE users
  ADD COLUMN totp_secret text,
  ADD COLUMN totp_enabled_at timestamptz,
  ADD COLUMN totp_last_step integer NOT NULL DEFAULT 0,
  ADD COLUMN recovery_codes text[] NOT NULL DEFAULT '{}';
