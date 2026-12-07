begin;

create schema if not exists suiteky_private;
revoke all on schema suiteky_private from public;
grant usage on schema suiteky_private to authenticated;

create function suiteky_private.has_confirmed_email()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users
    where id = (select auth.uid())
      and email is not null
      and email_confirmed_at is not null
  );
$$;

revoke all on function suiteky_private.has_confirmed_email() from public;
grant execute on function suiteky_private.has_confirmed_email() to authenticated;

create table public.suiteky_ledgers (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  revision integer not null check (revision > 0),
  payload jsonb not null check (
    jsonb_typeof(payload) = 'object'
    and payload ?& array['ledger','previous']
    and jsonb_typeof(payload -> 'ledger') = 'object'
    and jsonb_typeof(payload -> 'previous') in ('object', 'null')
    and octet_length(payload::text) <= 12582912
  )
);

alter table public.suiteky_ledgers enable row level security;
revoke all on table public.suiteky_ledgers from public, anon, authenticated;
grant select, insert on table public.suiteky_ledgers to authenticated;
grant update (payload, revision) on table public.suiteky_ledgers to authenticated;

create policy "read own verified ledger"
on public.suiteky_ledgers for select to authenticated
using (owner_id = (select auth.uid()) and (select suiteky_private.has_confirmed_email()));

create policy "create own verified ledger"
on public.suiteky_ledgers for insert to authenticated
with check (owner_id = (select auth.uid()) and (select suiteky_private.has_confirmed_email()));

create policy "update own verified ledger"
on public.suiteky_ledgers for update to authenticated
using (owner_id = (select auth.uid()) and (select suiteky_private.has_confirmed_email()))
with check (owner_id = (select auth.uid()) and (select suiteky_private.has_confirmed_email()));

commit;
