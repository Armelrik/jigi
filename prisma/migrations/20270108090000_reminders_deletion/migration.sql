-- Un rappel part une seule fois, même si plusieurs serveurs y pensent en même temps.
ALTER TABLE meetings ADD COLUMN reminded_at timestamptz;
ALTER TABLE dailies ADD COLUMN reminded_on date;
-- Suppression d'un espace par son propriétaire (la RLS limite l'application à l'espace courant).
GRANT DELETE ON organizations TO jigi_app;
