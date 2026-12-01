-- Conqueror of Kingdoms · Fase 1: cuentas, perfiles y pertenencia a servidores.
-- Ejecutar en Supabase SQL Editor. No borra la tabla jugadores ni los datos existentes.

create table if not exists public.player_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 3 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.game_servers (
  id text primary key,
  name text not null,
  status text not null default 'open' check (status in ('open','maintenance','closed')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.server_members (
  user_id uuid not null references auth.users(id) on delete cascade,
  server_id text not null references public.game_servers(id) on delete restrict,
  player_name text not null check (char_length(player_name) between 1 and 40),
  joined_at timestamptz not null default now(),
  primary key (user_id, server_id)
);

insert into public.game_servers (id, name, status, sort_order)
values ('S1', 'S1 · Valoria', 'open', 1)
on conflict (id) do nothing;

alter table public.player_profiles enable row level security;
alter table public.game_servers enable row level security;
alter table public.server_members enable row level security;

-- Cada cuenta solo puede leer y modificar su propio perfil.
drop policy if exists "profile_select_own" on public.player_profiles;
create policy "profile_select_own" on public.player_profiles
for select to authenticated using (auth.uid() = user_id);
drop policy if exists "profile_insert_own" on public.player_profiles;
create policy "profile_insert_own" on public.player_profiles
for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "profile_update_own" on public.player_profiles;
create policy "profile_update_own" on public.player_profiles
for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Los clientes autenticados pueden ver servidores abiertos, pero no crear ni editar servidores.
drop policy if exists "servers_read_open" on public.game_servers;
create policy "servers_read_open" on public.game_servers
for select to authenticated using (status = 'open');

-- Cada jugador solo puede registrarse a sí mismo en un servidor abierto.
drop policy if exists "members_read_own" on public.server_members;
create policy "members_read_own" on public.server_members
for select to authenticated using (auth.uid() = user_id);
drop policy if exists "members_insert_own_open_server" on public.server_members;
create policy "members_insert_own_open_server" on public.server_members
for insert to authenticated with check (
  auth.uid() = user_id
  and exists (select 1 from public.game_servers s where s.id = server_id and s.status = 'open')
);
drop policy if exists "members_update_own" on public.server_members;
create policy "members_update_own" on public.server_members
for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

revoke all on public.player_profiles, public.game_servers, public.server_members from anon;
grant select, insert, update on public.player_profiles to authenticated;
grant select on public.game_servers to authenticated;
grant select, insert, update on public.server_members to authenticated;
