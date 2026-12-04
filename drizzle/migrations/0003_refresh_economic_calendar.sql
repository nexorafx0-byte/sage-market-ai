CREATE FUNCTION public.replace_economic_calendar_schedule(
  p_source text, p_events jsonb, p_today date
) RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF jsonb_array_length(p_events) = 0 THEN
    RAISE EXCEPTION 'Cannot replace an official calendar with an empty schedule';
  END IF;

  INSERT INTO public.economic_events (
    id, source_key, event_time_utc, event_date, time_confirmed, currency, event_name,
    indicator, impact, source_name, source_url, release_url, actual, previous, unit, reference_period
  )
  SELECT e.id, p_source, e.event_time_utc, e.event_date, e.time_confirmed, e.currency,
    e.event_name, e.indicator, e.impact, e.source_name, e.source_url, e.release_url,
    e.actual, e.previous, coalesce(e.unit, ''), e.reference_period
  FROM jsonb_populate_recordset(NULL::public.economic_events, p_events) AS e
  ON CONFLICT (source_key, event_name, event_date) DO UPDATE SET
    event_time_utc = excluded.event_time_utc,
    time_confirmed = excluded.time_confirmed,
    indicator = excluded.indicator,
    impact = excluded.impact,
    release_url = coalesce(excluded.release_url, economic_events.release_url),
    actual = coalesce(excluded.actual, economic_events.actual),
    previous = coalesce(excluded.previous, economic_events.previous),
    unit = coalesce(nullif(excluded.unit, ''), economic_events.unit),
    reference_period = coalesce(excluded.reference_period, economic_events.reference_period),
    updated_at = now();

  DELETE FROM public.economic_events AS stored
  WHERE stored.source_key = p_source
    AND stored.event_date >= p_today
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_populate_recordset(NULL::public.economic_events, p_events) AS e
      WHERE e.event_date = stored.event_date AND e.event_name = stored.event_name
    );
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.replace_economic_calendar_schedule(text,jsonb,date) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.replace_economic_calendar_schedule(text,jsonb,date) TO service_role;
