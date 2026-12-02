-- ============================================================================
-- Conqueror of Kingdoms · Bloque R2 · Mapa grande (≥500 jugadores) + castillos en vivo + admin del dueño
-- EJECUTAR: Supabase → SQL Editor (idempotente). Requiere haber ejecutado supabase_reino_r1.sql.
-- Mapa: 87×87, centro (43,43). Zonas por distancia (Chebyshev) al centro: Nv.1 = 36..43 · Nv.2 = 28..35 · Nv.3 = 20..27.
-- Los castillos nacen en una REJILLA de paso 3 (así no se solapan): 654 casillas → capacidad ≥ 500 jugadores.
-- Para ampliar más adelante: actualizar la fila de realm_settings y las constantes REALM_* del juego.
-- ============================================================================

create table if not exists public.realm_settings (
  id int primary key default 1 check (id = 1),
  size int not null,            -- lado del mapa (casillas)
  center int not null,          -- casilla central
  spawn_min_d int not null,     -- distancia mínima al centro para nacer (zona Nv.3 hacia fuera)
  move_min_d int not null,      -- distancia mínima para trasladarse (zona Nv.2 hacia fuera)
  reserved jsonb not null default '[]'::jsonb   -- casillas fijas del catálogo [[r,c],...] donde nunca nace nadie
);
insert into public.realm_settings(id, size, center, spawn_min_d, move_min_d, reserved)
values (1, 87, 43, 20, 28, '[[12,18],[18,74],[68,12],[74,68],[37,80],[31,31],[31,55],[55,31],[55,61]]'::jsonb)
on conflict (id) do update set size = excluded.size, center = excluded.center, spawn_min_d = excluded.spawn_min_d,
  move_min_d = excluded.move_min_d, reserved = excluded.reserved;
alter table public.realm_settings enable row level security;
drop policy if exists realm_settings_read on public.realm_settings;
create policy realm_settings_read on public.realm_settings for select to authenticated using (true);

-- Los castillos del mapa antiguo (57×57) ya no sirven
delete from public.realm_castles;
alter table public.realm_castles drop constraint if exists realm_castles_r_check;
alter table public.realm_castles drop constraint if exists realm_castles_c_check;
alter table public.realm_castles add constraint realm_castles_r_check check (r between 0 and 254);
alter table public.realm_castles add constraint realm_castles_c_check check (c between 0 and 254);

-- Tiempo real: los demás jugadores ven aparecer/moverse los castillos
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'realm_castles') then
    alter publication supabase_realtime add table public.realm_castles;
  end if;
end $$;

create or replace function public.realm_claim_castle(p_server text, p_name text default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  s public.realm_settings;
  mname text; rec public.realm_castles; pr int; pc int; created boolean := false;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select * into s from public.realm_settings where id = 1;
  select m.player_name into mname from public.server_members m where m.user_id = uid and m.server_id = p_server;
  if mname is null then raise exception 'not_member'; end if;
  mname := left(coalesce(nullif(btrim(p_name), ''), mname), 40);

  perform pg_advisory_xact_lock(hashtext('realm:' || p_server));
  delete from public.realm_castles where server_id = p_server and last_seen < now() - interval '30 days' and user_id <> uid;

  select * into rec from public.realm_castles where server_id = p_server and user_id = uid;
  if found then
    update public.realm_castles set last_seen = now(), name = mname where server_id = p_server and user_id = uid returning * into rec;
  else
    -- Rejilla de paso 3 alineada con el centro; primero la zona exterior (Nv.1), luego Nv.2 y Nv.3.
    select t.r, t.c into pr, pc from (
      select gr as r, gc as c,
             greatest(abs(gr - s.center), abs(gc - s.center)) as d
      from generate_series(0, s.size - 1) gr, generate_series(0, s.size - 1) gc
      where (gr - s.center) % 3 = 0 and (gc - s.center) % 3 = 0
        and greatest(abs(gr - s.center), abs(gc - s.center)) >= s.spawn_min_d
        and not exists (select 1 from jsonb_array_elements(s.reserved) rv
                        where abs((rv->>0)::int - gr) < 3 and abs((rv->>1)::int - gc) < 3)
        and not exists (select 1 from public.realm_castles x
                        where x.server_id = p_server and abs(x.r - gr) < 3 and abs(x.c - gc) < 3)
    ) t order by (case when t.d >= s.move_min_d + 8 then 0 when t.d >= s.move_min_d then 1 else 2 end), random() limit 1;
    if pr is null then raise exception 'realm_full'; end if;
    insert into public.realm_castles(server_id, user_id, r, c, name, shield_until)
      values (p_server, uid, pr, pc, mname, now() + interval '3 days') returning * into rec;
    created := true;
  end if;

  return jsonb_build_object('r', rec.r, 'c', rec.c, 'name', rec.name, 'shield_until', rec.shield_until,
                            'server_now', now(), 'created', created, 'size', s.size);
end $$;

create or replace function public.realm_move_castle(p_server text, p_r int, p_c int)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := (select auth.uid()); s public.realm_settings; d int;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select * into s from public.realm_settings where id = 1;
  if p_r is null or p_c is null or p_r not between 0 and s.size - 1 or p_c not between 0 and s.size - 1 then raise exception 'bad_tile'; end if;
  d := greatest(abs(p_r - s.center), abs(p_c - s.center));
  if d < s.move_min_d then raise exception 'zone_not_allowed'; end if;
  perform pg_advisory_xact_lock(hashtext('realm:' || p_server));
  if exists (select 1 from public.realm_castles x
             where x.server_id = p_server and x.user_id <> uid and abs(x.r - p_r) < 3 and abs(x.c - p_c) < 3)
    then raise exception 'tile_taken'; end if;
  update public.realm_castles set r = p_r, c = p_c, last_seen = now() where server_id = p_server and user_id = uid;
  if not found then raise exception 'no_castle'; end if;
  return jsonb_build_object('r', p_r, 'c', p_c);
end $$;

revoke all on function public.realm_claim_castle(text, text) from public, anon;
revoke all on function public.realm_move_castle(text, int, int) from public, anon;
grant execute on function public.realm_claim_castle(text, text) to authenticated;
grant execute on function public.realm_move_castle(text, int, int) to authenticated;

-- ============================================================================
-- ADMIN DEL DUEÑO: solo las cuentas escritas en app_admins ven el modo Admin del juego.
-- Nadie puede escribir en esta tabla desde el juego (solo tú, desde el SQL Editor de Supabase).
-- Para añadirte:  insert into public.app_admins(user_id) select id from auth.users where email = 'TU_CORREO';
-- ============================================================================
create table if not exists public.app_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;
drop policy if exists app_admins_self on public.app_admins;
create policy app_admins_self on public.app_admins for select to authenticated using (user_id = (select auth.uid()));
