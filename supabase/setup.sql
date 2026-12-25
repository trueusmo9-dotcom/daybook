-- Daybook database. Change the TWO values below, then run this whole file once in Supabase > SQL Editor.
-- Safe to run again after an update: it never deletes your data.

create extension if not exists pg_cron;
create extension if not exists pg_net;
create schema if not exists private;
revoke all on schema private from public;
create table if not exists private.config (key text primary key, value text not null);
create table if not exists private.allowed (email text primary key); delete from private.allowed where email = 'you@gmail.com';

-- 1) Your Google email. Only this account can use the app, even if someone else finds the link.
insert into private.allowed values (lower('YOU@GMAIL.COM')) on conflict do nothing;
-- 2) Your project address, from Supabase > Project Settings > Data API.
insert into private.config values ('project_url', 'https://YOUR-PROJECT.supabase.co') on conflict (key) do update set value = excluded.value;

do $$ begin
  if exists (select 1 from private.allowed where email = 'you@gmail.com') or exists (select 1 from private.config where key = 'project_url' and value like '%YOUR-PROJECT%') then
    raise exception 'Change the two values near the top (your email and project address), then run this again.';
  end if;
end $$;

insert into private.config values ('cron_key', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')) on conflict do nothing;

create or replace function public.is_owner() returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and coalesce((auth.jwt() -> 'app_metadata' -> 'providers') ? 'google', false)
    and exists (select 1 from private.allowed a where a.email = lower(auth.jwt() ->> 'email'))
$$;

create table if not exists public.items (id text primary key, user_id uuid not null default auth.uid() references auth.users on delete cascade, data jsonb not null, updated_at timestamptz not null default now());
create table if not exists public.tx (id text primary key, user_id uuid not null default auth.uid() references auth.users on delete cascade, data jsonb not null, updated_at timestamptz not null default now());
create table if not exists public.settings (id text primary key, user_id uuid not null default auth.uid() references auth.users on delete cascade, data jsonb not null, updated_at timestamptz not null default now());
create table if not exists public.alerts (id bigint generated always as identity primary key, user_id uuid not null default auth.uid() references auth.users on delete cascade, item_id text references public.items on delete cascade, fire_at timestamptz not null, title text not null, body text not null default '', sent_at timestamptz, tries int not null default 0, unique (item_id, fire_at));
create table if not exists public.push_subs (endpoint text primary key, user_id uuid not null default auth.uid() references auth.users on delete cascade, p256dh text not null, auth text not null, app_url text not null, created_at timestamptz not null default now());
create table if not exists public.purchase_keys (hash text primary key, user_id uuid not null default auth.uid() references auth.users on delete cascade, created_at timestamptz not null default now());
create index if not exists alerts_due on public.alerts (fire_at) where sent_at is null;

do $$ declare t text; begin
  foreach t in array array['items','tx','settings','alerts','push_subs','purchase_keys'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
    execute format('drop policy if exists mine on public.%I', t);
    execute format('create policy mine on public.%I for all to authenticated using (user_id = (select auth.uid()) and (select public.is_owner())) with check (user_id = (select auth.uid()) and (select public.is_owner()))', t);
  end loop;
end $$;

-- Used only by the two server functions.
create or replace function public.server_config() returns jsonb language sql stable security definer set search_path = '' as $$ select jsonb_object_agg(key, value) from private.config $$;
create or replace function public.server_config_once(k text, v text) returns void language sql security definer set search_path = '' as $$ insert into private.config values (k, v) on conflict do nothing $$;
create or replace function public.claim_alerts() returns table (id bigint, user_id uuid, item_id text, title text, body text) language sql security definer set search_path = '' as $$
  update public.alerts a set sent_at = now(), tries = a.tries + 1
  where a.id in (select b.id from public.alerts b where b.sent_at is null and b.fire_at <= now() and b.fire_at > now() - interval '1 day' and b.tries < 5 order by b.fire_at limit 100 for update skip locked)
  returning a.id, a.user_id, a.item_id, a.title, a.body
$$;
revoke all on function public.server_config(), public.server_config_once(text, text), public.claim_alerts() from public, anon, authenticated;
grant execute on function public.server_config(), public.server_config_once(text, text), public.claim_alerts() to service_role;
revoke all on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated;

-- Every minute: if a reminder is due, wake the sender.
select cron.schedule('daybook-alerts', '* * * * *', $$
  select net.http_post(
    url := (select value from private.config where key = 'project_url') || '/functions/v1/send-alerts',
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron-key', (select value from private.config where key = 'cron_key')),
    body := '{}'::jsonb)
  where exists (select 1 from public.alerts where sent_at is null and fire_at <= now() and fire_at > now() - interval '1 day' and tries < 5)
$$);
-- Nightly: tidy old logs so the free database stays small.
select cron.schedule('daybook-tidy', '17 8 * * *', $$
  delete from cron.job_run_details where end_time < now() - interval '3 days';
  delete from public.alerts where fire_at < now() - interval '30 days';
$$);
