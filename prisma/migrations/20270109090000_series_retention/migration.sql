-- Réunions répétées : chaque date est une réunion à part entière, reliée aux autres par sa série.
ALTER TABLE meetings ADD COLUMN series_id uuid;
CREATE INDEX meetings_series_id_idx ON meetings (series_id);
-- Conservation des messages et fichiers, en jours ; null = sans limite.
ALTER TABLE organizations ADD COLUMN retention_days integer CHECK (retention_days >= 90);
