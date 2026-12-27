-- Console de gestion : espaces, demandes d'offre et factures.
ALTER TABLE organizations ADD COLUMN billing BOOLEAN NOT NULL DEFAULT false, ADD COLUMN billing_months INTEGER NOT NULL DEFAULT 1, ADD COLUMN billing_details TEXT;

CREATE TABLE operators (user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE offer_requests (
  id UUID PRIMARY KEY, space_id UUID REFERENCES organizations(id) ON DELETE SET NULL, kind TEXT NOT NULL CHECK (kind IN ('COMPANY', 'KUDI', 'OTHER')), company TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL,
  phone TEXT, users INTEGER, message TEXT, state TEXT NOT NULL DEFAULT 'NEW' CHECK (state IN ('NEW', 'CONTACTED', 'WON', 'LOST')), created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX offer_requests_created_at_idx ON offer_requests (created_at);
CREATE TABLE billing_settings (id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1), name TEXT NOT NULL, details TEXT NOT NULL, payment TEXT NOT NULL, tax_rate DECIMAL(5,2) NOT NULL CHECK (tax_rate BETWEEN 0 AND 100), tax_note TEXT NOT NULL);
CREATE TABLE invoice_counters (year INTEGER PRIMARY KEY, last INTEGER NOT NULL);
CREATE TABLE invoices (
  id UUID PRIMARY KEY, space_id UUID REFERENCES organizations(id) ON DELETE SET NULL, number TEXT NOT NULL, issuer JSONB NOT NULL, customer JSONB NOT NULL, users INTEGER NOT NULL, months INTEGER NOT NULL CHECK (months > 0),
  period_start DATE NOT NULL, period_end DATE NOT NULL CHECK (period_end > period_start), monthly INTEGER NOT NULL, net INTEGER NOT NULL CHECK (net = monthly * months), tax_rate DECIMAL(5,2) NOT NULL, tax INTEGER NOT NULL, total INTEGER NOT NULL CHECK (total = net + tax),
  state TEXT NOT NULL DEFAULT 'DUE' CHECK (state IN ('DUE', 'PAID', 'CANCELLED')), due_on DATE NOT NULL, paid_on DATE, method TEXT, reference TEXT, reminders INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((state = 'PAID') = (paid_on IS NOT NULL))
);
CREATE UNIQUE INDEX invoices_number_key ON invoices (number);
CREATE INDEX invoices_space_id_period_start_idx ON invoices (space_id, period_start);
-- Jamais deux factures en cours pour la même période.
CREATE UNIQUE INDEX invoices_period ON invoices (space_id, period_start) WHERE state <> 'CANCELLED';

-- L'application pose app.operator_id après contrôle de la session ; la base revérifie que cette personne est inscrite.
CREATE FUNCTION jigi.operator() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS (SELECT 1 FROM public.operators WHERE user_id = nullif(current_setting('app.operator_id', true), '')::uuid) $$;
GRANT EXECUTE ON FUNCTION jigi.operator() TO jigi_app;
GRANT SELECT ON operators TO jigi_app;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON operators FROM jigi_app;
GRANT SELECT, INSERT, UPDATE ON billing_settings, invoice_counters, invoices TO jigi_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON offer_requests TO jigi_app;

-- Lecture de la liste des espaces et de leurs membres, jamais des messages, fichiers ou réunions.
CREATE POLICY operator_read ON organizations FOR SELECT USING (jigi.operator());
CREATE POLICY operator_read ON memberships FOR SELECT USING (jigi.operator());

ALTER TABLE offer_requests ENABLE ROW LEVEL SECURITY; ALTER TABLE offer_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY anyone_asks ON offer_requests FOR INSERT WITH CHECK (state = 'NEW');
CREATE POLICY operator_all ON offer_requests USING (jigi.operator()) WITH CHECK (jigi.operator());
ALTER TABLE billing_settings ENABLE ROW LEVEL SECURITY; ALTER TABLE billing_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY read_all ON billing_settings FOR SELECT USING (true);
CREATE POLICY operator_all ON billing_settings USING (jigi.operator()) WITH CHECK (jigi.operator());
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY; ALTER TABLE invoices FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON invoices USING (space_id = jigi.tenant()) WITH CHECK (space_id = jigi.tenant());
CREATE POLICY operator_all ON invoices USING (jigi.operator()) WITH CHECK (jigi.operator());
