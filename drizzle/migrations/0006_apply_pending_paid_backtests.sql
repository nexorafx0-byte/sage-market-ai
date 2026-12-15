-- Preserve existing ownership policies and records after a downgrade.
alter table public.backtests enable row level security;
create policy backtests_require_paid_plan on public.backtests
as restrictive for all to authenticated
using (auth.uid() = user_id and lower(auth.jwt()->'app_metadata'->>'plan') in ('pro','monthly','yearly','lifetime'))
with check (auth.uid() = user_id and lower(auth.jwt()->'app_metadata'->>'plan') in ('pro','monthly','yearly','lifetime'));
revoke all on public.backtests from anon;
