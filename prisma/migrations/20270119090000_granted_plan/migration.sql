-- Offre accordée par l'éditeur : l'entrée depuis Kudi ne la modifie plus.
ALTER TABLE "organizations" ADD COLUMN "plan_granted" BOOLEAN NOT NULL DEFAULT false;
