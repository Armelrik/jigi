-- Langue de la personne : écrans, e-mails et notifications.
ALTER TABLE users ADD COLUMN locale text NOT NULL DEFAULT 'fr' CHECK (locale IN ('fr', 'en'));
