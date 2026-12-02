-- ============================================================================
-- Conqueror of Kingdoms · Bloque R1 · Castillos de jugadores + Escudo de novato
-- QUÉ ES:   Tabla realm_castles (un castillo por jugador y servidor), asignación de casilla
--           libre por el SERVIDOR y escudo de novato de 3 días medido con la hora del servidor.
-- EJECUTAR: Supabase → SQL Editor (idempotente: se puede ejecutar varias veces).
-- NO TOCAR: Nombres de tablas/columnas/funciones (los usa realm.js).
-- Mapa: 57×57, centro (28,28), Corazón = distancia 0..3 del centro (Chebyshev).
--   Zona Nv.1 = distancia 24..28 · Nv.2 = 19..23 (las casillas nuevas se reparten primero en Nv.1).
-- ============================================================================

create table if not exists public.realm_castles (
  server_id    text        not null references public.game_servers(id) on delete cascade,
  user_id      uuid        not null references auth.users(id) on delete cascade,
  r            smallint    not null check (r between 0 and 56),
  c            smallint    not null check (c between 0 and 56),
  name         text        not null default 'Castillo',
  level        integer     not null default 1  check (level between 1 and 99),
  power        bigint      not null default 0  check (power >= 0),
  guild_tag    text,
  shield_until timestamptz not null,
  created_at   timestamptz not null default now(),
  last_seen    timestamptz not null default now(),
  primary key (server_id, user_id),
  unique (server_id, r, c)
);
create index if not exists realm_castles_user_idx on public.realm_castles(user_id);

alter table public.realm_castles enable row level security;

-- Solo lectura para miembros del servidor; las escrituras van SOLO por las funciones de abajo.
drop policy if exists realm_castles_read on public.realm_castles;
create policy realm_castles_read on public.realm_castles for select to authenticated
  using (exists (select 1 from public.server_members m
                 where m.user_id = (select auth.uid()) and m.server_id = realm_castles.server_id));

-- ---------------------------------------------------------------------------
-- realm_claim_castle: crea (o recupera) MI castillo. Devuelve casilla, escudo y hora del servidor.
-- ---------------------------------------------------------------------------
create or replace function public.realm_claim_castle(p_server text, p_name text default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  mname text;
  rec public.realm_castles;
  pr int; pc int;
  created boolean := false;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select m.player_name into mname from public.server_members m where m.user_id = uid and m.server_id = p_server;
  if mname is null then raise exception 'not_member'; end if;
  mname := left(coalesce(nullif(btrim(p_name), ''), mname), 40);

  perform pg_advisory_xact_lock(hashtext('realm:' || p_server));

  -- Libera casillas de jugadores inactivos (30 días sin conectarse)
  delete from public.realm_castles where server_id = p_server and last_seen < now() - interval '30 days' and user_id <> uid;

  select * into rec from public.realm_castles where server_id = p_server and user_id = uid;
  if found then
    update public.realm_castles set last_seen = now(), name = mname
      where server_id = p_server and user_id = uid returning * into rec;
  else
    -- Elige casilla libre al azar: primero zona Nv.1, si está llena zona Nv.2.
    -- Separación: ningún otro castillo a menos de 3 casillas (Chebyshev) para que no se solapen.
    select t.r, t.c into pr, pc from (
      select gr as r, gc as c, (greatest(abs(gr-28), abs(gc-28)) >= 24) as outer_ring
      from generate_series(0,56) gr, generate_series(0,56) gc
      where greatest(abs(gr-28), abs(gc-28)) between 19 and 28
        and not (gr = 24 and gc = 52)                       -- casilla reservada (Fuerte Draven del catálogo)
        and not exists (select 1 from public.realm_castles x
                        where x.server_id = p_server and abs(x.r-gr) < 3 and abs(x.c-gc) < 3)
    ) t order by t.outer_ring desc, random() limit 1;
    if pr is null then raise exception 'realm_full'; end if;
    insert into public.realm_castles(server_id, user_id, r, c, name, shield_until)
      values (p_server, uid, pr, pc, mname, now() + interval '3 days') returning * into rec;
    created := true;
  end if;

  return jsonb_build_object('r', rec.r, 'c', rec.c, 'name', rec.name, 'shield_until', rec.shield_until,
                            'server_now', now(), 'created', created);
end $$;

-- ---------------------------------------------------------------------------
-- realm_touch_castle: latido (nivel/poder solo para mostrar; el escudo NO se toca desde el cliente).
-- ---------------------------------------------------------------------------
create or replace function public.realm_touch_castle(p_server text, p_level int, p_power bigint, p_guild_tag text default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := (select auth.uid()); rec public.realm_castles;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  update public.realm_castles
     set last_seen = now(), level = least(greatest(coalesce(p_level,1),1),99),
         power = least(greatest(coalesce(p_power,0),0), 9000000000000),
         guild_tag = left(nullif(btrim(p_guild_tag), ''), 8)
   where server_id = p_server and user_id = uid returning * into rec;
  if not found then raise exception 'no_castle'; end if;
  return jsonb_build_object('shield_until', rec.shield_until, 'server_now', now());
end $$;

-- ---------------------------------------------------------------------------
-- realm_move_castle: traslado validado (solo zonas Nv.1-2, casilla libre, separación mínima).
-- ---------------------------------------------------------------------------
create or replace function public.realm_move_castle(p_server text, p_r int, p_c int)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := (select auth.uid()); d int;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if p_r is null or p_c is null or p_r not between 0 and 56 or p_c not between 0 and 56 then raise exception 'bad_tile'; end if;
  d := greatest(abs(p_r-28), abs(p_c-28));
  if d < 19 then raise exception 'zone_not_allowed'; end if;
  perform pg_advisory_xact_lock(hashtext('realm:' || p_server));
  if exists (select 1 from public.realm_castles x
             where x.server_id = p_server and x.user_id <> uid and abs(x.r-p_r) < 3 and abs(x.c-p_c) < 3)
    then raise exception 'tile_taken'; end if;
  update public.realm_castles set r = p_r, c = p_c, last_seen = now() where server_id = p_server and user_id = uid;
  if not found then raise exception 'no_castle'; end if;
  return jsonb_build_object('r', p_r, 'c', p_c);
end $$;

-- Permisos: solo usuarios con sesión pueden llamarlas
revoke all on function public.realm_claim_castle(text, text) from public, anon;
revoke all on function public.realm_touch_castle(text, int, bigint, text) from public, anon;
revoke all on function public.realm_move_castle(text, int, int) from public, anon;
grant execute on function public.realm_claim_castle(text, text) to authenticated;
grant execute on function public.realm_touch_castle(text, int, bigint, text) to authenticated;
grant execute on function public.realm_move_castle(text, int, int) to authenticated;
