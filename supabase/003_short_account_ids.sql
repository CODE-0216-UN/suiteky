begin;

create function suiteky_private.short_login_id()
returns text
language sql
volatile
security invoker
set search_path = ''
as $$
  with draw as materialized (
    select ('x' || left(replace(gen_random_uuid()::text, '-', ''), 9))::bit(36)::bigint as bits
  )
  select 'SK-' || string_agg(
    substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ', 1 + ((draw.bits >> (position * 5)) & 31)::integer, 1),
    '' order by position desc
  )
  from draw cross join generate_series(0, 6) as digits(position);
$$;

revoke all on function suiteky_private.short_login_id() from public, anon;
grant execute on function suiteky_private.short_login_id() to authenticated;

alter table public.suiteky_accounts
  add column short_login_id text unique check (short_login_id ~ '^SK-[2-9A-HJ-NP-Z]{7}$');

alter table public.suiteky_accounts
  alter column short_login_id set default suiteky_private.short_login_id();

do $$
declare
  account record;
begin
  for account in select owner_id from public.suiteky_accounts where short_login_id is null loop
    for attempt in 1..8 loop
      begin
        update public.suiteky_accounts
        set short_login_id = suiteky_private.short_login_id()
        where owner_id = account.owner_id and short_login_id is null;
        exit;
      exception when unique_violation then
        if attempt = 8 then raise; end if;
      end;
    end loop;
  end loop;
end;
$$;

alter table public.suiteky_accounts alter column short_login_id set not null;

create or replace function public.suiteky_id_login_target(p_login_id text)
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
  where account.login_id = p_login_id or account.short_login_id = p_login_id;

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

commit;
