-- Personnage affiché en réunion quand la caméra est coupée : cinq chiffres, voir src/domain/avatar.ts.
ALTER TABLE users ADD COLUMN avatar TEXT CHECK (avatar ~ '^[0-9]{5}$');
