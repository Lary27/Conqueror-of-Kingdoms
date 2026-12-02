-- ═══════════════════════════════════════════════════════════════════════
-- ALIANZAS / GREMIOS · Conqueror of Kingdoms
-- Ejecutar UNA vez en Supabase → SQL Editor (es idempotente: se puede repetir).
-- Seguridad: las tablas son de SOLO LECTURA para el cliente; todo cambio pasa por las funciones (RPC) de abajo,
-- que validan rango y pertenencia con auth.uid(). Rangos: 5 = R5 Líder · 4 = R4 Oficial · 1-3 = miembros.
-- ═══════════════════════════════════════════════════════════════════════
create schema if not exists app_private;
grant usage on schema app_private to authenticated;

create table if not exists public.guilds (
  id uuid primary key default gen_random_uuid(),
  server_id text not null references public.game_servers(id),
  name text not null check (char_length(name) between 3 and 24),
  tag text not null check (tag ~ '^[A-Za-z0-9]{2,4}$'),
  motto text not null default '' check (char_length(motto) <= 140),
  announcement text not null default '' check (char_length(announcement) <= 300),
  language text not null default 'es' check (char_length(language) between 2 and 8),
  join_type text not null default 'public' check (join_type in ('public','approval','closed')),
  min_power bigint not null default 0 check (min_power >= 0),
  fund bigint not null default 0 check (fund >= 0),
  max_members int not null default 50 check (max_members between 1 and 100),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create unique index if not exists guilds_server_name_uq on public.guilds (server_id, lower(name));
create unique index if not exists guilds_server_tag_uq  on public.guilds (server_id, lower(tag));

create table if not exists public.guild_members (
  guild_id uuid not null references public.guilds(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  server_id text not null,
  player_name text not null,
  rank smallint not null default 1 check (rank between 1 and 5),
  contrib bigint not null default 0 check (contrib >= 0),
  joined_at timestamptz not null default now(),
  primary key (guild_id, user_id),
  unique (user_id, server_id)            -- un jugador = un gremio por servidor
);
create index if not exists guild_members_guild_idx on public.guild_members (guild_id);

create table if not exists public.guild_requests (
  id uuid primary key default gen_random_uuid(),
  guild_id uuid not null references public.guilds(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  server_id text not null,
  player_name text not null,
  power bigint not null default 0,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  unique (guild_id, user_id)
);

-- Recompensas de un solo uso (p. ej. 'guild_join_500'): la clave primaria impide reclamarla dos veces.
create table if not exists public.player_rewards (
  user_id uuid not null references auth.users(id) on delete cascade,
  reward_id text not null,
  claimed_at timestamptz not null default now(),
  primary key (user_id, reward_id)
);

alter table public.guilds         enable row level security;
alter table public.guild_members  enable row level security;
alter table public.guild_requests enable row level security;
alter table public.player_rewards enable row level security;

-- Ayudantes (schema privado, no expuesto por la API) para evitar recursión en las políticas.
create or replace function app_private.guild_rank(g uuid) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce((select rank::int from public.guild_members where guild_id = g and user_id = auth.uid()), 0)
$$;
grant execute on function app_private.guild_rank(uuid) to authenticated;

drop policy if exists guilds_read on public.guilds;
create policy guilds_read on public.guilds for select to authenticated using (true);
drop policy if exists gm_read on public.guild_members;
create policy gm_read on public.guild_members for select to authenticated
  using (user_id = (select auth.uid()) or app_private.guild_rank(guild_id) > 0);
drop policy if exists gr_read on public.guild_requests;
create policy gr_read on public.guild_requests for select to authenticated
  using (user_id = (select auth.uid()) or app_private.guild_rank(guild_id) >= 4);
drop policy if exists pr_read on public.player_rewards;
create policy pr_read on public.player_rewards for select to authenticated using (user_id = (select auth.uid()));
-- (sin políticas de INSERT/UPDATE/DELETE: el cliente no puede escribir directamente)

-- ───────────── RPC ─────────────
create or replace function public.guild_search(p_server text, p_q text default '')
returns table (id uuid, name text, tag text, motto text, language text, join_type text, min_power bigint, members bigint, max_members int, fund bigint)
language sql stable security definer set search_path = '' as $$
  select g.id, g.name, g.tag, g.motto, g.language, g.join_type, g.min_power,
         (select count(*) from public.guild_members m where m.guild_id = g.id), g.max_members, g.fund
  from public.guilds g
  where auth.uid() is not null and g.server_id = p_server
    and (coalesce(p_q,'') = '' or g.name ilike '%'||p_q||'%' or g.tag ilike p_q)
  order by g.fund desc, g.created_at limit 30
$$;

create or replace function public.guild_create(p_server text, p_name text, p_tag text, p_motto text, p_lang text, p_join_type text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); pname text; gid uuid;
begin
  if uid is null then raise exception 'Sesión requerida'; end if;
  select player_name into pname from public.server_members where user_id = uid and server_id = p_server;
  if pname is null then raise exception 'No perteneces a ese servidor'; end if;
  if exists (select 1 from public.guild_members where user_id = uid and server_id = p_server) then raise exception 'Ya perteneces a un gremio'; end if;
  insert into public.guilds (server_id, name, tag, motto, language, join_type, created_by)
    values (p_server, btrim(p_name), btrim(p_tag), coalesce(p_motto,''), coalesce(p_lang,'es'), p_join_type, uid) returning id into gid;
  insert into public.guild_members (guild_id, user_id, server_id, player_name, rank) values (gid, uid, p_server, pname, 5);
  return gid;
exception when unique_violation then raise exception 'Ese nombre o etiqueta ya está en uso en este servidor';
end $$;

create or replace function public.guild_join(p_guild uuid, p_power bigint default 0)
returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); g public.guilds; pname text; cnt int;
begin
  if uid is null then raise exception 'Sesión requerida'; end if;
  select * into g from public.guilds where id = p_guild for update;
  if g.id is null then raise exception 'Gremio inexistente'; end if;
  select player_name into pname from public.server_members where user_id = uid and server_id = g.server_id;
  if pname is null then raise exception 'No perteneces a ese servidor'; end if;
  if exists (select 1 from public.guild_members where user_id = uid and server_id = g.server_id) then raise exception 'Ya perteneces a un gremio'; end if;
  if g.join_type = 'closed' then raise exception 'Este gremio está cerrado'; end if;
  if coalesce(p_power,0) < g.min_power then raise exception 'Necesitas % de poder para entrar', g.min_power; end if;
  if g.join_type = 'approval' then
    insert into public.guild_requests (guild_id, user_id, server_id, player_name, power, status)
      values (g.id, uid, g.server_id, pname, greatest(0,coalesce(p_power,0)), 'pending')
      on conflict (guild_id, user_id) do update set status = 'pending', power = excluded.power, player_name = excluded.player_name, created_at = now();
    return 'requested';
  end if;
  select count(*) into cnt from public.guild_members where guild_id = g.id;
  if cnt >= g.max_members then raise exception 'El gremio está lleno'; end if;
  insert into public.guild_members (guild_id, user_id, server_id, player_name, rank) values (g.id, uid, g.server_id, pname, 1);
  return 'joined';
end $$;

create or replace function public.guild_quick_join(p_server text, p_power bigint default 0)
returns uuid language plpgsql security definer set search_path = '' as $$
declare gid uuid;
begin
  select g.id into gid from public.guilds g
   where g.server_id = p_server and g.join_type = 'public' and g.min_power <= coalesce(p_power,0)
     and (select count(*) from public.guild_members m where m.guild_id = g.id) < g.max_members
   order by random() limit 1;
  if gid is null then raise exception 'No hay gremios públicos disponibles ahora mismo'; end if;
  perform public.guild_join(gid, p_power);
  return gid;
end $$;

create or replace function public.guild_resolve_request(p_request uuid, p_approve boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare r public.guild_requests; g public.guilds; cnt int;
begin
  select * into r from public.guild_requests where id = p_request and status = 'pending' for update;
  if r.id is null then raise exception 'Solicitud no disponible'; end if;
  if app_private.guild_rank(r.guild_id) < 4 then raise exception 'Solo R4/R5 pueden gestionar solicitudes'; end if;
  if not p_approve then update public.guild_requests set status = 'rejected' where id = r.id; return 'rejected'; end if;
  select * into g from public.guilds where id = r.guild_id for update;
  select count(*) into cnt from public.guild_members where guild_id = g.id;
  if cnt >= g.max_members then raise exception 'El gremio está lleno'; end if;
  if exists (select 1 from public.guild_members where user_id = r.user_id and server_id = g.server_id) then
    update public.guild_requests set status = 'rejected' where id = r.id; raise exception 'El jugador ya entró a otro gremio';
  end if;
  insert into public.guild_members (guild_id, user_id, server_id, player_name, rank) values (g.id, r.user_id, g.server_id, r.player_name, 1);
  update public.guild_requests set status = 'approved' where id = r.id;
  delete from public.guild_requests where user_id = r.user_id and status = 'pending' and id <> r.id;
  return 'approved';
end $$;

create or replace function public.guild_update_settings(p_guild uuid, p_motto text, p_announcement text, p_lang text, p_join_type text, p_min_power bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if app_private.guild_rank(p_guild) < 4 then raise exception 'Solo R4/R5 pueden editar los ajustes'; end if;
  update public.guilds set motto = coalesce(p_motto,''), announcement = coalesce(p_announcement,''), language = coalesce(p_lang,'es'),
         join_type = p_join_type, min_power = greatest(0, coalesce(p_min_power,0)) where id = p_guild;
end $$;

create or replace function public.guild_set_rank(p_guild uuid, p_user uuid, p_rank int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if app_private.guild_rank(p_guild) < 5 then raise exception 'Solo el R5 puede cambiar rangos'; end if;
  if p_rank not between 1 and 4 then raise exception 'Rango inválido (usa Transferir liderazgo para R5)'; end if;
  if p_user = auth.uid() then raise exception 'No puedes cambiar tu propio rango'; end if;
  update public.guild_members set rank = p_rank where guild_id = p_guild and user_id = p_user;
end $$;

create or replace function public.guild_transfer_leader(p_guild uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if app_private.guild_rank(p_guild) < 5 then raise exception 'Solo el R5 puede transferir el liderazgo'; end if;
  if p_user = auth.uid() or not exists (select 1 from public.guild_members where guild_id = p_guild and user_id = p_user) then raise exception 'Miembro inválido'; end if;
  update public.guild_members set rank = 5 where guild_id = p_guild and user_id = p_user;
  update public.guild_members set rank = 4 where guild_id = p_guild and user_id = auth.uid();
end $$;

create or replace function public.guild_kick(p_guild uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare mine int := app_private.guild_rank(p_guild); theirs int;
begin
  select rank into theirs from public.guild_members where guild_id = p_guild and user_id = p_user;
  if theirs is null then raise exception 'Miembro no encontrado'; end if;
  if mine < 4 or mine <= theirs or p_user = auth.uid() then raise exception 'No tienes rango para expulsar a este miembro'; end if;
  delete from public.guild_members where guild_id = p_guild and user_id = p_user;
end $$;

create or replace function public.guild_leave(p_guild uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare mine int := app_private.guild_rank(p_guild); cnt int;
begin
  if mine = 0 then raise exception 'No perteneces a este gremio'; end if;
  select count(*) into cnt from public.guild_members where guild_id = p_guild;
  if mine = 5 and cnt > 1 then raise exception 'Transfiere el liderazgo antes de salir'; end if;
  delete from public.guild_members where guild_id = p_guild and user_id = auth.uid();
  if cnt = 1 then delete from public.guilds where id = p_guild; end if;
end $$;

create or replace function public.guild_disband(p_guild uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if app_private.guild_rank(p_guild) < 5 then raise exception 'Solo el R5 puede disolver el gremio'; end if;
  delete from public.guilds where id = p_guild;
end $$;

create or replace function public.guild_contribute(p_guild uuid, p_amount bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if app_private.guild_rank(p_guild) = 0 then raise exception 'No perteneces a este gremio'; end if;
  if p_amount is null or p_amount < 1 or p_amount > 1000000 then raise exception 'Cantidad inválida'; end if;
  update public.guild_members set contrib = contrib + p_amount where guild_id = p_guild and user_id = auth.uid();
  update public.guilds set fund = fund + p_amount where id = p_guild;
end $$;

-- Recompensa única "Únete a un gremio y obtén 500 diamantes": devuelve TRUE solo la primera vez.
create or replace function public.claim_guild_join_reward()
returns boolean language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if auth.uid() is null or not exists (select 1 from public.guild_members where user_id = auth.uid()) then return false; end if;
  insert into public.player_rewards (user_id, reward_id) values (auth.uid(), 'guild_join_500') on conflict do nothing;
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- Permisos: solo usuarios con sesión pueden llamar a las RPC.
do $$ declare f text; begin
  foreach f in array array[
   'guild_search(text,text)','guild_create(text,text,text,text,text,text)','guild_join(uuid,bigint)','guild_quick_join(text,bigint)',
   'guild_resolve_request(uuid,boolean)','guild_update_settings(uuid,text,text,text,text,bigint)','guild_set_rank(uuid,uuid,int)',
   'guild_transfer_leader(uuid,uuid)','guild_kick(uuid,uuid)','guild_leave(uuid)','guild_disband(uuid)','guild_contribute(uuid,bigint)','claim_guild_join_reward()']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
