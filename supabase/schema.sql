-- HisaabPro Multi-Device Cloud Sync + 3-Device Seat Enforcement Schema (Supabase Postgres)
-- Run this once inside your Supabase Project -> SQL Editor.

create extension if not exists pgcrypto;

-- 1. Registered active devices per authenticated account (max 3 devices enforced via RPC)
create table if not exists public.user_device_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  device_id text not null,
  device_label text not null,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, device_id)
);

alter table public.user_device_sessions enable row level security;

drop policy if exists "Users read own devices" on public.user_device_sessions;
create policy "Users read own devices"
  on public.user_device_sessions
  for select
  using (auth.uid() = user_id);

drop policy if exists "Users delete own devices" on public.user_device_sessions;
create policy "Users delete own devices"
  on public.user_device_sessions
  for delete
  using (auth.uid() = user_id);

-- 2. Account-level cross-device cloud snapshots (protected by RLS: only same OTP-verified user)
create table if not exists public.account_sync_snapshots (
  user_id uuid primary key references auth.users (id) on delete cascade,
  company_id text not null,
  company_name text not null,
  snapshot_json jsonb not null,
  updated_by_device text not null,
  updated_at timestamptz not null default now()
);

alter table public.account_sync_snapshots enable row level security;

drop policy if exists "Users manage own snapshot" on public.account_sync_snapshots;
create policy "Users manage own snapshot"
  on public.account_sync_snapshots
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 3. RPC: Enforces strictly <= 3 devices per account after Email OTP login
create or replace function public.register_device_session(
  p_device_id text,
  p_device_label text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_exists boolean;
  v_count integer;
  v_devices jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('allowed', false, 'error', 'UNAUTHENTICATED');
  end if;

  select exists(
    select 1 from public.user_device_sessions
    where user_id = v_uid and device_id = p_device_id
  ) into v_exists;

  select count(*) into v_count
  from public.user_device_sessions
  where user_id = v_uid;

  if not v_exists and v_count >= 3 then
    select coalesce(jsonb_agg(jsonb_build_object(
      'device_id', device_id,
      'device_label', device_label,
      'last_seen_at', last_seen_at,
      'created_at', created_at
    ) order by created_at asc), '[]'::jsonb)
    into v_devices
    from public.user_device_sessions
    where user_id = v_uid;

    return jsonb_build_object(
      'allowed', false,
      'error', 'DEVICE_LIMIT_REACHED',
      'seats_used', v_count,
      'max_seats', 3,
      'devices', v_devices
    );
  end if;

  insert into public.user_device_sessions (user_id, device_id, device_label, last_seen_at)
  values (v_uid, p_device_id, p_device_label, now())
  on conflict (user_id, device_id)
  do update set
    device_label = excluded.device_label,
    last_seen_at = now();

  select count(*) into v_count
  from public.user_device_sessions
  where user_id = v_uid;

  select coalesce(jsonb_agg(jsonb_build_object(
    'device_id', device_id,
    'device_label', device_label,
    'last_seen_at', last_seen_at,
    'created_at', created_at
  ) order by created_at asc), '[]'::jsonb)
  into v_devices
  from public.user_device_sessions
  where user_id = v_uid;

  return jsonb_build_object(
    'allowed', true,
    'seats_used', v_count,
    'max_seats', 3,
    'devices', v_devices
  );
end;
$$;

-- 4. RPC: Remove/revoke an old device seat so a new device can log in
create or replace function public.revoke_device_session(p_device_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_count integer;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'UNAUTHENTICATED');
  end if;

  delete from public.user_device_sessions
  where user_id = v_uid and device_id = p_device_id;

  select count(*) into v_count
  from public.user_device_sessions
  where user_id = v_uid;

  return jsonb_build_object('ok', true, 'seats_used', v_count, 'max_seats', 3);
end;
$$;

grant execute on function public.register_device_session(text, text) to authenticated;
grant execute on function public.revoke_device_session(text) to authenticated;
