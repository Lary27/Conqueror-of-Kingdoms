-- ============================================================================
-- Conqueror of Kingdoms · Bloque R3 · Ataques entre jugadores validados por el servidor
-- EJECUTAR: Supabase → SQL Editor (idempotente). Requiere supabase_reino_r1.sql y supabase_reino_r2.sql.
-- QUÉ HACE: El SERVIDOR decide si un ataque es válido (escudos, protección tras ser golpeado, cooldowns, mismo gremio)
--           y calcula el resultado (derrota / victoria / captura del Líder). El defensor aplica el resultado en su
--           juego la próxima vez que se conecta (o en vivo) y lo confirma con pvp_ack (se aplica UNA sola vez).
-- LÍMITE:   El poder de cada castillo lo informa el teléfono (realm_touch_castle). Se blindará en R4.
-- ============================================================================

alter table public.realm_castles add column if not exists hit_until timestamptz;   -- protección corta tras ser golpeado

create table if not exists public.pvp_attacks (
  id            uuid primary key default gen_random_uuid(),
  server_id     text not null references public.game_servers(id) on delete cascade,
  attacker_id   uuid not null references auth.users(id) on delete cascade,
  defender_id   uuid not null references auth.users(id) on delete cascade,
  attacker_name text not null,
  defender_name text not null,
  attacker_tag  text,
  defender_tag  text,
  att_power     bigint not null,          -- poder enviado
  def_power     bigint not null,
  ratio         numeric not null,
  outcome       text not null check (outcome in ('defeat','victory','capture')),
  att_loss      numeric not null,         -- fracción de las tropas ENVIADAS que pierde el atacante
  def_loss      numeric not null,         -- fracción de las tropas del defensor que pierde el defensor
  applied       boolean not null default false,   -- el defensor ya aplicó el resultado
  created_at    timestamptz not null default now()
);
create index if not exists pvp_attacks_defender_idx on public.pvp_attacks(defender_id, applied);
create index if not exists pvp_attacks_attacker_idx on public.pvp_attacks(attacker_id, created_at desc);
create index if not exists pvp_attacks_server_idx on public.pvp_attacks(server_id);

alter table public.pvp_attacks enable row level security;
drop policy if exists pvp_attacks_read on public.pvp_attacks;
create policy pvp_attacks_read on public.pvp_attacks for select to authenticated
  using ((select auth.uid()) in (attacker_id, defender_id));

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pvp_attacks') then
    alter publication supabase_realtime add table public.pvp_attacks;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- realm_attack_castle: ataca el castillo de otro jugador. p_pct = % de tu poder que envías (25-100).
-- ---------------------------------------------------------------------------
create or replace function public.realm_attack_castle(p_server text, p_target uuid, p_pct int default 100)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  a public.realm_castles; d public.realm_castles;
  pct numeric := least(100, greatest(25, coalesce(p_pct, 100)));
  att numeric; def numeric; r numeric; k numeric;
  outc text; aloss numeric; dloss numeric; rec public.pvp_attacks;
  atag text; dtag text;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if p_target is null or p_target = uid then raise exception 'bad_target'; end if;
  select * into a from public.realm_castles where server_id = p_server and user_id = uid;
  if not found then raise exception 'no_castle'; end if;
  select * into d from public.realm_castles where server_id = p_server and user_id = p_target for update;
  if not found then raise exception 'target_not_found'; end if;

  if a.shield_until > now() then raise exception 'attacker_shielded'; end if;
  if d.shield_until > now() then raise exception 'target_shielded'; end if;
  if d.hit_until is not null and d.hit_until > now() then raise exception 'target_recovering'; end if;
  if a.power <= 0 then raise exception 'no_power'; end if;
  if exists (select 1 from public.guild_members g1 join public.guild_members g2 on g1.guild_id = g2.guild_id
             where g1.user_id = uid and g2.user_id = p_target) then raise exception 'same_guild'; end if;
  if exists (select 1 from public.pvp_attacks x where x.attacker_id = uid and x.created_at > now() - interval '60 seconds')
    then raise exception 'cooldown'; end if;
  if exists (select 1 from public.pvp_attacks x where x.attacker_id = uid and x.defender_id = p_target and x.created_at > now() - interval '10 minutes')
    then raise exception 'cooldown_target'; end if;

  att := a.power * pct / 100.0;
  def := d.power;
  r := case when def > 0 then att / def * (0.92 + random() * 0.16) else 99 end;
  if r < 1 then
    outc := 'defeat'; aloss := least(0.85, 0.35 + 0.45 * (1 - r)); dloss := 0.10 + 0.35 * r;
  elsif r < 1.5 then
    k := (r - 1) / 0.5; outc := 'victory'; aloss := 0.25 - 0.10 * k; dloss := 0.45 + 0.30 * k;
  else
    outc := 'capture'; aloss := 0.10; dloss := 1;
  end if;

  select gd.tag into atag from public.guild_members gm join public.guilds gd on gd.id = gm.guild_id where gm.user_id = uid and gd.server_id = p_server limit 1;
  select gd.tag into dtag from public.guild_members gm join public.guilds gd on gd.id = gm.guild_id where gm.user_id = p_target and gd.server_id = p_server limit 1;

  insert into public.pvp_attacks(server_id, attacker_id, defender_id, attacker_name, defender_name, attacker_tag, defender_tag,
                                 att_power, def_power, ratio, outcome, att_loss, def_loss)
  values (p_server, uid, p_target, a.name, d.name, atag, dtag, round(att), round(def), round(r, 3), outc, round(aloss, 3), round(dloss, 3))
  returning * into rec;

  if outc <> 'defeat' then   -- protección corta para que no lo repitan sin parar
    update public.realm_castles set hit_until = now() + interval '30 minutes' where server_id = p_server and user_id = p_target;
  end if;

  return jsonb_build_object('id', rec.id, 'outcome', outc, 'ratio', rec.ratio, 'att_power', rec.att_power, 'def_power', rec.def_power,
                            'att_loss', rec.att_loss, 'def_loss', rec.def_loss, 'defender_name', d.name, 'defender_tag', dtag,
                            'defender_level', d.level, 'attacker_name', a.name, 'attacker_tag', atag, 'server_now', now());
end $$;

-- ---------------------------------------------------------------------------
-- pvp_ack: el defensor confirma que aplicó el resultado (devuelve true solo la PRIMERA vez → se aplica una sola vez).
-- ---------------------------------------------------------------------------
create or replace function public.pvp_ack(p_id uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := (select auth.uid()); n int;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  update public.pvp_attacks set applied = true where id = p_id and defender_id = uid and applied = false;
  get diagnostics n = row_count;
  return n > 0;
end $$;

revoke all on function public.realm_attack_castle(text, uuid, int) from public, anon;
revoke all on function public.pvp_ack(uuid) from public, anon;
grant execute on function public.realm_attack_castle(text, uuid, int) to authenticated;
grant execute on function public.pvp_ack(uuid) to authenticated;
