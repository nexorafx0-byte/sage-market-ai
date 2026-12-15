create table public.pine_scripts (
 id uuid primary key default gen_random_uuid(),
 owner uuid not null references auth.users on delete cascade,
 title text not null, code text not null, shared boolean not null default false,
 created_at timestamptz not null default now()
);
create index pine_owner on public.pine_scripts(owner,created_at desc);
create table public.pine_usage (
 owner uuid references auth.users on delete cascade, period date, action text, used integer not null,
 primary key(owner,period,action)
);
alter table public.pine_scripts enable row level security;
alter table public.pine_usage enable row level security;
revoke all on public.pine_scripts, public.pine_usage from public,anon,authenticated;
grant all on public.pine_scripts, public.pine_usage to service_role;
create function public.pine_claim(uid uuid, op text, cap integer, label text, script text)
returns boolean language plpgsql set search_path = public,pg_temp as $$
begin
 if op='Save' then
  perform pg_advisory_xact_lock(hashtext(uid::text));
  if cap>0 and (select count(*) from pine_scripts where owner=uid)>=cap then return false; end if;
  insert into pine_scripts(owner,title,code) values(uid,label,script);
 else
  insert into pine_usage values(uid,date_trunc('month',now() at time zone 'UTC')::date,op,1)
  on conflict(owner,period,action) do update set used=pine_usage.used+1 where pine_usage.used<cap;
  return found;
 end if;
 return true;
end $$;
revoke execute on function public.pine_claim(uuid,text,integer,text,text) from public,anon,authenticated;
grant execute on function public.pine_claim(uuid,text,integer,text,text) to service_role;
