CREATE TABLE public.marketmind_owner (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  user_id_hash text NOT NULL UNIQUE CHECK (user_id_hash ~ '^[0-9a-f]{64}$')
);
INSERT INTO public.marketmind_owner (user_id_hash) VALUES ('5c796c18e506b39158d17241aa7fcf8b40fe46bf5b2fc0ca557f91774eb8d9e9');
CREATE TABLE public.marketmind_memberships (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  trial_ends_at timestamptz,
  stripe_customer_id text UNIQUE,
  paid_until timestamptz,
  billing_checked_at timestamptz,
  checkout_lease_until timestamptz
);
ALTER TABLE public.marketmind_owner ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketmind_memberships ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketmind_owner, public.marketmind_memberships FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.marketmind_owner, public.marketmind_memberships TO service_role;
--> statement-breakpoint
CREATE FUNCTION public.marketmind_has_access() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.marketmind_owner WHERE user_id_hash = encode(sha256(convert_to(auth.uid()::text, 'UTF8')), 'hex')) OR
    EXISTS (SELECT 1 FROM public.marketmind_memberships
            WHERE user_id = auth.uid() AND (trial_ends_at > now() OR paid_until > now()))
  );
$$;
CREATE FUNCTION public.marketmind_access_status() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'kind', CASE
      WHEN EXISTS (SELECT 1 FROM public.marketmind_owner WHERE user_id_hash = encode(sha256(convert_to(auth.uid()::text, 'UTF8')), 'hex')) THEN 'owner'
      WHEN m.paid_until > now() THEN 'paid'
      WHEN m.trial_ends_at > now() THEN 'trial'
      WHEN m.trial_ends_at IS NOT NULL THEN 'expired'
      ELSE 'eligible'
    END,
    'trialEndsAt', m.trial_ends_at,
    'paidUntil', m.paid_until,
    'hasBilling', m.stripe_customer_id IS NOT NULL
  )
  FROM (SELECT auth.uid() AS user_id) AS caller
  LEFT JOIN public.marketmind_memberships AS m USING (user_id);
$$;
CREATE FUNCTION public.start_marketmind_trial() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET timezone = 'UTC' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM auth.users WHERE id = auth.uid() AND email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'A verified email is required to start a trial' USING ERRCODE = '42501';
  END IF;
  IF public.marketmind_has_access() THEN RETURN; END IF;
  INSERT INTO public.marketmind_memberships (user_id, trial_ends_at)
  VALUES (auth.uid(), now() + interval '1 month')
  ON CONFLICT (user_id) DO UPDATE SET trial_ends_at = excluded.trial_ends_at
  WHERE marketmind_memberships.trial_ends_at IS NULL
    AND (marketmind_memberships.paid_until IS NULL OR marketmind_memberships.paid_until <= now());
END;
$$;
REVOKE ALL ON FUNCTION public.marketmind_has_access(), public.marketmind_access_status(),
  public.start_marketmind_trial() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marketmind_has_access(), public.marketmind_access_status(),
  public.start_marketmind_trial() TO authenticated;
--> statement-breakpoint
CREATE POLICY "MARKETMIND access required" ON public.trading_accounts
  AS RESTRICTIVE FOR ALL TO authenticated USING (public.marketmind_has_access()) WITH CHECK (public.marketmind_has_access());
CREATE POLICY "MARKETMIND access required" ON public.backtests
  AS RESTRICTIVE FOR ALL TO authenticated USING (public.marketmind_has_access()) WITH CHECK (public.marketmind_has_access());
CREATE POLICY "MARKETMIND access required" ON public.ai_bias_reports
  AS RESTRICTIVE FOR ALL TO authenticated USING (public.marketmind_has_access()) WITH CHECK (public.marketmind_has_access());
REVOKE SELECT ON public.economic_events, public.economic_calendar_sources FROM PUBLIC, anon, authenticated;
