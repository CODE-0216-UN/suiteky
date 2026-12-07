begin;

create table public.suiteky_accounts (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  login_id text not null unique default ('SK-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 14))),
  constraint suiteky_login_id_format check (login_id ~ '^SK-[0-9A-F]{14}$')
);

alter table public.suiteky_accounts enable row level security;
revoke all on public.suiteky_accounts from public, anon, authenticated;
grant select, insert (owner_id) on public.suiteky_accounts to authenticated;
grant select on public.suiteky_accounts to service_role;

create policy "read own verified account id"
on public.suiteky_accounts for select to authenticated
using (owner_id = (select auth.uid()) and (select suiteky_private.has_confirmed_email()));

create policy "create own verified account id"
on public.suiteky_accounts for insert to authenticated
with check (owner_id = (select auth.uid()) and (select suiteky_private.has_confirmed_email()));

create table suiteky_private.id_login_attempts (
  bucket uuid primary key,
  started_at timestamptz not null,
  attempts integer not null
);

alter table suiteky_private.id_login_attempts enable row level security;
revoke all on suiteky_private.id_login_attempts from public, anon, authenticated;
grant usage on schema suiteky_private to service_role;
grant select, insert, update on suiteky_private.id_login_attempts to service_role;

create function public.suiteky_id_login_target(p_login_id text)
returns table (owner_id uuid, allowed boolean)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  matched_owner uuid;
  current_attempt integer;
  requested_at timestamptz := now();
begin
  select account.owner_id into matched_owner
  from public.suiteky_accounts as account
  where account.login_id = p_login_id;

  insert into suiteky_private.id_login_attempts as previous (bucket, started_at, attempts)
  values (coalesce(matched_owner, '00000000-0000-0000-0000-000000000000'::uuid), requested_at, 1)
  on conflict (bucket) do update set
    started_at = case when previous.started_at <= requested_at - interval '5 minutes'
                    then requested_at else previous.started_at end,
    attempts = case when previous.started_at <= requested_at - interval '5 minutes'
                 then 1 else least(previous.attempts + 1, 9) end
  returning previous.attempts into current_attempt;

  return query select matched_owner, matched_owner is not null and current_attempt <= 8;
end;
$$;

revoke all on function public.suiteky_id_login_target(text) from public, anon, authenticated;
grant execute on function public.suiteky_id_login_target(text) to service_role;

commit;
