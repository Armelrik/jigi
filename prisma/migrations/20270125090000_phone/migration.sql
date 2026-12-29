-- Connexion avec un numéro de téléphone (format international, +22670123456), à la place ou en plus de l'e-mail.
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE users ADD COLUMN phone text UNIQUE CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'), ADD COLUMN phone_verified_at timestamptz;
ALTER TABLE users ADD CONSTRAINT users_contact CHECK (email IS NOT NULL OR phone IS NOT NULL);
