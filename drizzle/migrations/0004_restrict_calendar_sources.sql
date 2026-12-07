DROP POLICY IF EXISTS "Public calendar source health read" ON public.economic_calendar_sources;
REVOKE SELECT ON public.economic_calendar_sources FROM anon, authenticated;
GRANT ALL ON public.economic_calendar_sources TO service_role;