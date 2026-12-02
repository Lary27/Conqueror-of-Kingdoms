-- ═══════════════════════════════════════════════════════════════════════
-- PRISIÓN / HÉROE LÍDER / CHAT DE ATAQUES · Conqueror of Kingdoms  (Bloque P3)
-- Idempotente: se puede ejecutar varias veces en Supabase → SQL Editor.
-- ═══════════════════════════════════════════════════════════════════════
-- 1) Registro append-only de eventos de capturas/liberaciones/ejecuciones/asaltos (auditoría + base para PvP real)
create table if not exists public.leader_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  server_id text not null references public.game_servers(id),
  client_id text not null,
  event_type text not null check (event_type in ('leader_capture','leader_release','leader_execute','my_leader_captured','my_leader_freed','my_leader_executed','my_leader_revived','castle_assault','castle_raid')),
  payload jsonb not null default '{}'::jsonb check (pg_column_size(payload) <= 4096),
  created_at timestamptz not null default now(),
  unique (user_id, client_id)
);
create index if not exists leader_events_user_idx on public.leader_events (user_id, created_at desc);

-- 2) Estado público del Líder de cada jugador (lo leen los demás jugadores del servidor)
create table if not exists public.player_leaders (
  user_id uuid not null references auth.users(id) on delete cascade,
  server_id text not null references public.game_servers(id),
  hero_id text,
  status text not null default 'free' check (status in ('free','captured','dead')),
  captor_name text, captor_tag text, captor_kingdom text,
  captured_until timestamptz,
  burned boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, server_id)
);

-- 3) Chat de Ataques compartido (mensajes épicos de capturas / batallas)
create table if not exists public.attack_feed (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  server_id text not null references public.game_servers(id),
  author text not null check (char_length(author) between 1 and 40),
  kind text not null check (kind in ('capture','victory','defeat','defended')),
  body text not null check (char_length(body) between 1 and 320),
  created_at timestamptz not null default now()
);
create index if not exists attack_feed_server_idx on public.attack_feed (server_id, created_at desc);

alter table public.leader_events enable row level security;
alter table public.player_leaders enable row level security;
alter table public.attack_feed   enable row level security;

drop policy if exists le_select_own on public.leader_events;
create policy le_select_own on public.leader_events for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists le_insert_own on public.leader_events;
create policy le_insert_own on public.leader_events for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.server_members m where m.user_id = (select auth.uid()) and m.server_id = leader_events.server_id));

drop policy if exists pl_select_server on public.player_leaders;
create policy pl_select_server on public.player_leaders for select to authenticated
  using (exists (select 1 from public.server_members m where m.user_id = (select auth.uid()) and m.server_id = player_leaders.server_id));
drop policy if exists pl_insert_own on public.player_leaders;
create policy pl_insert_own on public.player_leaders for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.server_members m where m.user_id = (select auth.uid()) and m.server_id = player_leaders.server_id));
drop policy if exists pl_update_own on public.player_leaders;
create policy pl_update_own on public.player_leaders for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists af_select_server on public.attack_feed;
create policy af_select_server on public.attack_feed for select to authenticated
  using (exists (select 1 from public.server_members m where m.user_id = (select auth.uid()) and m.server_id = attack_feed.server_id));
drop policy if exists af_insert_own on public.attack_feed;
create policy af_insert_own on public.attack_feed for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.server_members m where m.user_id = (select auth.uid()) and m.server_id = attack_feed.server_id));
-- (sin UPDATE/DELETE para leader_events ni attack_feed: son registros inmutables)
