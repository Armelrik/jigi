-- Réponse vocale à une question du Daily : un fichier audio rattaché à la journée ; « position » est le numéro de la question.
ALTER TABLE files ADD COLUMN daily_run_id uuid;
ALTER TABLE files ADD CONSTRAINT files_tenant_id_daily_run_id_fkey FOREIGN KEY (tenant_id, daily_run_id) REFERENCES daily_runs (tenant_id, id) ON DELETE CASCADE;
ALTER TABLE files ADD CONSTRAINT files_one_owner CHECK (daily_run_id IS NULL OR message_id IS NULL);
CREATE INDEX files_daily_run_id_idx ON files (daily_run_id);
