-- Audience des pages publiques (présentation, offre, téléchargement) : compteurs agrégés par jour.
-- Ni adresse IP, ni cookie, ni identifiant : une « visite » est la première page d'une session de navigation.
CREATE TABLE site_audience_daily (
  day DATE NOT NULL,
  path TEXT NOT NULL CHECK (path ~ '^/[a-z0-9/_-]{0,80}$'),
  source TEXT NOT NULL CHECK (length(source) BETWEEN 1 AND 60),
  country TEXT NOT NULL CHECK (country ~ '^([A-Z]{2}|--)$'),
  device TEXT NOT NULL CHECK (device IN ('mobile', 'tablette', 'ordinateur')),
  lang TEXT NOT NULL CHECK (lang IN ('fr', 'en')),
  views INTEGER NOT NULL DEFAULT 0 CHECK (views >= 0),
  visits INTEGER NOT NULL DEFAULT 0 CHECK (visits >= 0 AND visits <= views),
  PRIMARY KEY (day, path, source, country, device, lang)
);
CREATE INDEX site_audience_daily_day_idx ON site_audience_daily (day);

-- L'application ne fait qu'ajouter une vue, par cette fonction ; seule la console lit les compteurs.
ALTER TABLE site_audience_daily ENABLE ROW LEVEL SECURITY; ALTER TABLE site_audience_daily FORCE ROW LEVEL SECURITY;
CREATE POLICY operator_read ON site_audience_daily FOR SELECT USING (jigi.operator());
CREATE POLICY counter_write ON site_audience_daily USING (current_user <> 'jigi_app') WITH CHECK (current_user <> 'jigi_app');
GRANT SELECT ON site_audience_daily TO jigi_app;

CREATE FUNCTION jigi.count_view(p_path TEXT, p_source TEXT, p_country TEXT, p_device TEXT, p_lang TEXT, p_visit BOOLEAN) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  INSERT INTO public.site_audience_daily AS a (day, path, source, country, device, lang, views, visits)
  VALUES ((now() AT TIME ZONE 'UTC')::date, p_path, p_source, p_country, p_device, p_lang, 1, CASE WHEN p_visit THEN 1 ELSE 0 END)
  ON CONFLICT (day, path, source, country, device, lang) DO UPDATE SET views = a.views + 1, visits = a.visits + EXCLUDED.visits
$$;
REVOKE ALL ON FUNCTION jigi.count_view(TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION jigi.count_view(TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO jigi_app;
