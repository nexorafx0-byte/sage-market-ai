ALTER TABLE public.marketmind_memberships ADD COLUMN lifetime_payment_intent text UNIQUE;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.marketmind_has_access() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.marketmind_owner WHERE user_id_hash = encode(sha256(convert_to(auth.uid()::text, 'UTF8')), 'hex')) OR
    EXISTS (SELECT 1 FROM public.marketmind_memberships
            WHERE user_id = auth.uid() AND (lifetime_payment_intent IS NOT NULL OR trial_ends_at > now() OR paid_until > now()))
  );
$$;
CREATE OR REPLACE FUNCTION public.marketmind_access_status() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'kind', CASE
      WHEN EXISTS (SELECT 1 FROM public.marketmind_owner WHERE user_id_hash = encode(sha256(convert_to(auth.uid()::text, 'UTF8')), 'hex')) THEN 'owner'
      WHEN m.lifetime_payment_intent IS NOT NULL THEN 'lifetime'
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
