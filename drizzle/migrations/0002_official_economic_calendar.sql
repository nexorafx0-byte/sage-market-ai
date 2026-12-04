CREATE TABLE public.economic_events (
 id text PRIMARY KEY,
 source_key text NOT NULL,
 event_time_utc timestamptz,
 event_date date NOT NULL,
 time_confirmed boolean NOT NULL DEFAULT true,
 currency text NOT NULL CHECK (currency IN ('USD','EUR','GBP','JPY','CAD','AUD','NZD','CHF')),
 event_name text NOT NULL,
 indicator text NOT NULL,
 impact text NOT NULL CHECK (impact IN ('High','Medium','Low')),
 actual numeric,
 previous numeric,
 unit text NOT NULL DEFAULT '',
 reference_period text,
 source_name text NOT NULL,
 source_url text NOT NULL CHECK (source_url LIKE 'https://%'),
 release_url text,
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(source_key,event_name,event_date)
);
GRANT SELECT ON public.economic_events TO anon, authenticated;
GRANT ALL ON public.economic_events TO service_role;
ALTER TABLE public.economic_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public official calendar read" ON public.economic_events FOR SELECT TO anon, authenticated USING (true);
CREATE INDEX economic_events_time_idx ON public.economic_events(event_date,currency,impact);
CREATE TABLE public.economic_calendar_sources (
 source_key text PRIMARY KEY,
 source_name text NOT NULL,
 currency text NOT NULL,
 source_url text NOT NULL,
 terms_url text NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ok','unavailable','review')),
 last_attempt_at timestamptz,
 last_success_at timestamptz,
 event_count integer NOT NULL DEFAULT 0,
 message text,
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.economic_calendar_sources TO anon, authenticated;
GRANT ALL ON public.economic_calendar_sources TO service_role;
ALTER TABLE public.economic_calendar_sources ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public calendar source health read" ON public.economic_calendar_sources FOR SELECT TO anon, authenticated USING (true);
CREATE TABLE public.economic_calendar_sync_lock (
 id boolean PRIMARY KEY DEFAULT true CHECK (id),
 locked_until timestamptz NOT NULL DEFAULT '1970-01-01',
 token uuid
);
GRANT ALL ON public.economic_calendar_sync_lock TO service_role;
ALTER TABLE public.economic_calendar_sync_lock ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.claim_economic_calendar_sync(p_token uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 INSERT INTO public.economic_calendar_sync_lock(id,locked_until,token) VALUES(true,now()+interval '10 minutes',p_token)
 ON CONFLICT(id) DO UPDATE SET locked_until=excluded.locked_until,token=excluded.token WHERE economic_calendar_sync_lock.locked_until < now();
 RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_economic_calendar_sync(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_economic_calendar_sync(uuid) TO service_role;