-- Accès coupé depuis Kudi : distinct d'un retrait décidé dans Jigi, pour permettre le retour par Kudi.
ALTER TABLE memberships ADD COLUMN kudi_suspended_at timestamptz;
-- Personne réinvitée dans Jigi après une suspension Kudi : le rattrapage quotidien ne la coupe plus.
ALTER TABLE memberships ADD COLUMN kudi_detached boolean NOT NULL DEFAULT false;
