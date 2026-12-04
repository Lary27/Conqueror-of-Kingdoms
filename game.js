/* ┌─ GUÍA RÁPIDA DE ESTE ARCHIVO ──────────────────────────────────────────
   │ QUÉ ES:       Cliente Supabase (tabla `jugadores`) + estado + reglas del juego (Secciones 4 y 5).
   │ ✏️ EDITAR:     Claves/URL de Supabase en las 2 primeras líneas (solo clave PUBLISHABLE, nunca service_role).
   │ 🔁 REEMPLAZAR: Cualquier función por otra con el mismo nombre y parámetros.
   │ ⛔ NO TOCAR:   `db` y guardarJugador (las usa el juego). Las cuentas/login viven en auth.js (window.COKAuth).
   │ NOTA:         Hay dos clientes Supabase (aquí `db` y `COKAuth.client` en auth.js). Funciona; para unificar,
   │               usa `window.COKAuth.client` en llamadas nuevas.
   └────────────────────────────────────────────────────────── */
const SUPABASE_URL = "https://irufnbzujueqohwlgyqe.supabase.co";
const SUPABASE_KEY = "sb_publishable_IRL17H1GPi2oQSV_Y4VVow_r1iuz17W";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

async function guardarJugador(nombre, comida) {
  const { data, error } = await db
    .from("jugadores")
    .insert([{ nombre, comida }])
    .select();

  if (error) {
    console.error("Error al guardar:", error.message);
    return null;
  }
  return data[0];
}


/* ╔══════════════════════════════════════════════════════════════════════╗
   ║ game.js · Lógica central: estado, guardado, jugador (ID y nombre), poder,
   ║ edificios, recursos, almacén, tropas, marchas, héroes, aventura, Coliseo,
   ║ misiones, Trono/Buzón/Chat/Títulos y reglas del juego.
   ╚══════════════════════════════════════════════════════════════════════╝
   Orden de carga en index.html:
     1) script principal (UI_TEXT, CONFIG y catálogos)  2) game.js (este archivo)
     3) script de render y controles                    4) map.js
     5) script de arranque (boot)
   Usa las constantes de los catálogos (RES, BLD, TROOPS, HEROES, CONFIG...). Las
   funciones de dibujo (renderHUD, renderMap, toast, showModal...) se llaman en
   tiempo de ejecución, nunca al cargar este archivo. */

/* ╔══════════════════════════════════════════════════════════════════════╗
   ║ SECCIÓN 4 · ESTADO DEL JUEGO (variables vivas, guardado y carga)
   ╚══════════════════════════════════════════════════════════════════════╝
   QUÉ ES:        Todo lo que cambia mientras juegas: state (recursos, cuadrícula, colas, héroes…), variables de interfaz, guardado en localStorage y migración de partidas antiguas.
   ✏️ EDITAR:      Para cambiar valores INICIALES edita defaultState() (o CONFIG.startItems en Catálogos). Para añadir un dato nuevo guardable, inclúyelo en defaultState() y en migrateState().
   🔁 REEMPLAZAR:  Si cambias la forma de state, sube la versión de SAVE_KEY o añade migración; así no se rompen partidas guardadas.
   ↕️ MOVER:       Va DESPUÉS de Catálogos y ANTES de Reglas: `let state = loadState()` se ejecuta al cargar y usa los catálogos.
   NO TOCAR:      SAVE_KEY sin migración, ni el orden: las constantes que usan sanitizeState/loadState deben existir antes de `let state = loadState()`.
   ──────────────────────────────────────────────────────────────────────── */

/* ┌─ 4.0 Utilidades base
   │ $ = querySelector corto; _limaFmt = formateador de hora de Perú.
   └────────────────────────────────────────────────────────── */


/* ---------- Hora de Perú (Intl con timeZone 'America/Lima') ---------- */
const _limaFmt = new Intl.DateTimeFormat('en-CA', {timeZone: CONFIG.timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'});

const $ = (s) => document.querySelector(s);
/* ┌─ 4.1 Variables de partida, interfaz y guardado
   └────────────────────────────────────────────────────────── */


let heroesDirty = true;      // fuerza redibujar el panel de Héroes
let heroModalId = null;

/* ---------- Invocación: Pergamino de Leva y Estandarte Real ---------- */
function ensureSummonState(){
  if(!state.items || typeof state.items !== 'object') state.items = {...CONFIG.startItems};
  Object.keys(CONFIG.startItems).forEach(k => { if(typeof state.items[k] !== 'number') state.items[k] = CONFIG.startItems[k]; });
  if(!state.summon || typeof state.summon !== 'object') state.summon = {date: '', levaFree: 0, nextLevaAt: 0, royalFree: 0, pity: 0};
  const s = state.summon, today = limaDateKey(gameNow());
  if(s.date !== today){ s.date = today; s.levaFree = 0; s.nextLevaAt = 0; s.royalFree = 0; }
  s.pity = Math.max(0, Number(s.pity) || 0);
  return s;
}

/* ┌─ GUÍA · Aventura (catálogo de niveles)
   │ QUÉ ES:       Datos de los niveles del Modo Aventura.
   │ ✏️ EDITAR:     Textos, enemigos y recompensas de cada nivel.
   │ 🔁 REEMPLAZAR: Una lista de niveles completa con los mismos campos.
   │ ⛔ NO TOCAR:   Los ids de nivel guardados en state.
   └────────────────────────────────────────────────────────── */
/* ---------- Aventura (10 niveles) ---------- */
const adventureUI = {open: false, view: 'list', level: 1, picked: []};
function ensureAdventureState(){
  if(!state.adventure || typeof state.adventure !== 'object') state.adventure = {cleared: 0};
  state.adventure.cleared = Math.max(0, Math.min(CONFIG.adventure.levels, Number(state.adventure.cleared) || 0));
  return state.adventure;
}

function natureDeco(r, c){
  if((r <= 1 && c >= 12) || (r >= 11 && r <= 13 && c >= 13)) return '🌊';
  const h = (r * 31 + c * 17 + ((r * c) % 7)) % 11;
  return ['🌲','🌳','🌲','🌿','⛰️','🪨','🌲','🌳','🌿','🌲','🌳'][h];
}

function makeInitialGrid(){
  const arr = [];
  const slotAt = {};
  SLOT_LAYOUT.forEach(s => { slotAt[s.r + ',' + s.c] = s; });
  const cb = CASTLE_BLOCK;
  for(let r = 0; r < GRID_SIZE; r++){
    for(let c = 0; c < GRID_SIZE; c++){
      const key = `${r},${c}`;
      const inCastle = r >= cb.r0 && r < cb.r0 + cb.size && c >= cb.c0 && c < cb.c0 + cb.size;
      const inRing = r >= WALL_MIN && r <= WALL_MAX && c >= WALL_MIN && c <= WALL_MAX;
      const onRing = inRing && (r === WALL_MIN || r === WALL_MAX || c === WALL_MIN || c === WALL_MAX);
      if(r === LAYOUT.castle_plot.r && c === LAYOUT.castle_plot.c){
        arr.push({r, c, kind:'plot', slot:'castle', need:1, outer:false, bld:'castle', lv:1, ghost:null});
      }else if(inCastle){
        arr.push({r, c, kind:'castlepart'});
      }else if(r === WALL_GATE.r && c === WALL_GATE.c){
        arr.push({r, c, kind:'plot', slot:'wall', need:CONFIG.wallCastle, outer:false, bld:null, lv:0, ghost:'wall'});
      }else if(onRing){
        arr.push({r, c, kind:'wall', corner:(r === WALL_MIN || r === WALL_MAX) && (c === WALL_MIN || c === WALL_MAX)});
      }else if(slotAt[key]){
        const sl = slotAt[key];
        arr.push({r, c, kind:'plot', slot:sl.slot, need:sl.need, outer:false, bld:null, lv:0, ghost:sl.slot});
      }else if(inRing){
        const road = (c === LAYOUT.roads.col && (r <= LAYOUT.roads.colEndTop || r >= LAYOUT.roads.colStartBottom)) || r === LAYOUT.roads.row;
        arr.push({r, c, kind:'ground', deco:''});   // sin caminos ni decoraciones
      }else{
        arr.push({r, c, kind:'ground', deco:''});   // sin árboles, estatuas ni adornos
      }
    }
  }
  return arr;
}

// Partidas antiguas (cuadrícula 11x11): se llevan los edificios a las parcelas nuevas de su tipo
let gridIdxMap = null;
function migrateGrid(p, fresh){
  if(Array.isArray(p.grid) && p.grid.length === fresh.length && p.grid.some(c => c && c.slot)) return p.grid;
  if(!Array.isArray(p.grid) || p.grid.length !== 121) return fresh;
  gridIdxMap = {};
  const g = fresh.map(c => ({...c}));
  p.grid.forEach((old, oi) => {
    if(!old || !old.bld || (old.lv || 0) <= 0) return;
    if(old.bld === 'castle'){
      const ci = g.findIndex(c => c.bld === 'castle');
      g[ci].lv = old.lv; gridIdxMap[oi] = ci; return;
    }
    const ni = g.findIndex(c => c.kind === 'plot' && c.slot === old.bld && !c.bld);
    if(ni >= 0){ g[ni].bld = old.bld; g[ni].lv = old.lv; gridIdxMap[oi] = ni; }
  });
  return g;
}

const SAVE_KEY = 'ConquerorofKingdoms_interactive_v7';

function defaultState(){
  return {
    res:{food:160, wood:160, stone:120, gold:90},
    gems:50,
    grid:makeInitialGrid(),
    combatBooks: 0,   // el Libro de guerra solo se compra en la tienda
    tutorial: {active:true, step:0, phase:'dialog', msg:0},
    adventure: {cleared:0},
    campaign: {cleared:0, bossClaimed:{}, wins:0, losses:0},
    energy: {cur:ENERGY_CFG.base, at:0},
    leader: {heroId:null, status:'free', cap:null, deadAt:0, burned:false},
    prisoners: [],
    npcLeaders: {},
    assaultCd: {},
    npcRaid: {next:0, shield:0},
    syncQueue: [],
    walletQueue: [],
    troopOutbox: [],   // R4.2c: tropas que vuelven y el servidor aún no ha confirmado (troops.js)
    resOutbox: [],     // R4.3b: ganancias de recursos aún sin confirmar por el servidor (resources.js)
    guildReward: false,   // recompensa única «Únete a un gremio» (alliance.js; también se valida en Supabase)
    freeExp: 0,
    mail: [], chat: [], chatGuild: [], chatAtk: [], rallies: [],
    socialNext: {chat:0, attack:0, rally:0},
    vaultSeals: 10,
    bankDeposit: null, // {amount, days, rate, endAt, startAt}
    troops:{
      infantry:2, cavalry:0, artillery:0, siege:0,
      infantry2:0, cavalry2:0, artillery2:0, siege2:0,
      infantry3:0, cavalry3:0, artillery3:0, siege3:0,
      infantry4:0, cavalry4:0, artillery4:0, siege4:0,
      infantry5:0, cavalry5:0, artillery5:0, siege5:0
    },
    tech:{squad1:0, atkLv1:0, defLv1:0, hpLv1:0, tier2Unlock:0, tier3Unlock:0, tier4Unlock:0, tier5Unlock:0, army_t2:0, army_t3:0, army_t4:0, army_t5:0},
    row2Unlocked:false,
    buildQueues:[null, null],
    trainQueues:{infantry:null, cavalry:null, artillery:null, siege:null},
    bags:{food:{}, wood:{}, stone:{}, gold:{}},
    qstats:null,
    research:null,
    wallHeroes:[],
    heroRoster:null,
    coliseum:null,
    nodeTimer:0,
    clockOffsetMs:0,
    claimedQuests:[],
    questTab:'main',
    buildCat:'resources',
    lastTick:Date.now()
  };
}

function loadState(){
  try{
    const raw = localStorage.getItem(SAVE_KEY);
    if(!raw) return defaultState();
    const p = JSON.parse(raw);
    const d = defaultState();
    const tech = {...d.tech, ...(p.tech || {})};
    [['army_t2','tier2Unlock'],['army_t3','tier3Unlock'],['army_t4','tier4Unlock'],['army_t5','tier5Unlock']].forEach(([nodeId, unlockId]) => {
      const level = Math.max(Number(tech[nodeId] || 0) || 0, Number(tech[unlockId] || 0) || 0);
      tech[nodeId] = level;
      tech[unlockId] = level;
    });
    const out = {
      ...d,
      ...p,
      res:{...d.res, ...(p.res || {})},
      grid:migrateGrid(p, d.grid),
      troops:{...d.troops, ...(p.troops || {})},
      tech,
      buildQueues:Array.isArray(p.buildQueues) ? [p.buildQueues[0] || null, p.buildQueues[1] || null] : [null, null],
      claimedQuests:Array.isArray(p.claimedQuests) ? p.claimedQuests : []
    };
    migrateState(out, p);
    sanitizeState(out);
    return out;
  }catch(_){
    return defaultState();
  }
}

function migrateState(st, p){
  st.trainQueues = {infantry:null, cavalry:null, artillery:null, siege:null, ...(p.trainQueues || {})};
  // partidas antiguas: una sola cola de entrenamiento -> cola por tipo de tropa
  if(p.trainQueue && p.trainQueue.troopId){
    const cat = troopCategory(p.trainQueue.troopId);
    if(!st.trainQueues[cat]) st.trainQueues[cat] = p.trainQueue;
  }
  delete st.trainQueue;
  // si la cuadrícula se migró, las obras en curso apuntan a su nueva parcela
  if(gridIdxMap){
    st.buildQueues = st.buildQueues.map(q => {
      if(!q) return null;
      let ni = gridIdxMap[q.idx];
      if(ni == null) ni = st.grid.findIndex(c => c.kind === 'plot' && c.slot === q.bld && !c.bld);
      return ni >= 0 ? {...q, idx:ni} : null;
    });
    gridIdxMap = null;
  }
  st.research = p.research || null;
  st.wallHeroes = Array.isArray(p.wallHeroes) ? p.wallHeroes : [];
  st.heroRoster = p.heroRoster && typeof p.heroRoster === 'object' ? p.heroRoster : null;
  st.coliseum = p.coliseum && typeof p.coliseum === 'object' ? p.coliseum : null;
  st.bags = {food:{}, wood:{}, stone:{}, gold:{}};
  if(p.bags){
    Object.keys(st.bags).forEach(k => { st.bags[k] = {...(p.bags[k] || {})}; });
  }
  st.clockOffsetMs = Number(p.clockOffsetMs) || 0;
  [[7, 11, 'coliseum', CONFIG.coliseumUnlockCastle], [5, 9, 'soulforge', CONFIG.forgeCastle], [9, 11, 'prison', CONFIG.prisonCastle]].forEach(([r, c, slot, need]) => {
    const gc = st.grid[r * GRID_SIZE + c];
    if(gc && gc.kind === 'ground') st.grid[r * GRID_SIZE + c] = {r, c, kind:'plot', slot, need, outer:false, bld:null, lv:0, ghost:slot};
  });
  st.grid.forEach((gc, i) => {
    // parcelas de un tipo que ya no existe -> terreno normal (evita errores con partidas antiguas)
    if(gc && gc.kind === 'ground') gc.deco = '';   // sin adornos dentro de la ciudad
    if(gc && gc.kind === 'plot' && gc.slot && !BLD[gc.slot]) st.grid[i] = {r:gc.r, c:gc.c, kind:'ground', deco:''};
    if(gc && gc.slot === 'techlab' && !gc.bld) gc.need = CONFIG.researchCastle;
    if(gc && gc.slot === 'warhall' && !gc.bld) gc.need = CONFIG.warhallCastle;
    if(gc && gc.bld === 'wall' && (gc.lv || 0) < CONFIG.wallCastle) gc.lv = CONFIG.wallCastle;   // la Muralla nace en Nv. 6
  });
  if(!['resources', 'forces'].includes(st.buildCat)) st.buildCat = 'resources';
  st.milestonesSeen = Array.isArray(p.milestonesSeen) ? p.milestonesSeen : [];
  const _cc = st.grid.find(x => x && x.bld === 'castle');
  const _progressed = (_cc && _cc.lv > 1) || st.grid.some(x => x && x.bld && x.bld !== 'castle' && (x.lv || 0) > 0);
  if(!p.tutorial) st.tutorial = _progressed ? {active:false, step:99, phase:'dialog', msg:0} : {active:true, step:0, phase:'dialog', msg:0};
  st.adventure = (p.adventure && typeof p.adventure === 'object') ? p.adventure : {cleared:0};
}

/* ═══════════════════════════════════════════════════════════════════════
   CONSTANTES SOCIALES Y DE CAMPAÑA
   Deben existir ANTES de `let state = loadState()`: sanitizeState() las usa al cargar la partida.
   ═══════════════════════════════════════════════════════════════════════ */
/* ---- Buzón: 3 categorías ---- */
const MAIL_CATS = [
  {id:'sistema', ico:'⚙️', name:'Sistema'},
  {id:'alianza', ico:'🤝', name:'Alianza'},
  {id:'informe', ico:'📋', name:'Informe'}
];
const MAIL_SUBS = {batalla:'⚔️ Batalla', recoleccion:'⛏️ Recolección', retiro:'🏛️ Retiro de tropas del Trono'};   // subtipos de «Informe»
const MAIL_MAX_PER_CAT = 40;

/* ---- Chats: 3 canales (Mundial y Gremio escriben · Ataques es de solo lectura con reacciones) ---- */
const CHAT_CHANNELS = [
  {id:'world',  key:'chat',      ico:'🌍', name:'Mundial', canWrite:true},
  {id:'guild',  key:'chatGuild', ico:'🛡️', name:'Gremio',  canWrite:true},
  {id:'attack', key:'chatAtk',   ico:'⚔️', name:'Ataques', canWrite:false}
];
const CHAT_MAX = 100;
const GUILD_DEMO = {name:'Guardianes del Alba', tag:'GDA', rank:1};
const SOCIAL_NPC_NAMES = ['Lia', 'Solis', 'Brann', 'Isolde', 'Ulfgar', 'Meliora', 'Kael', 'Vex', 'Draven'];
const SOCIAL_WORLD_LINES = ['¡Buenas! ¿Alguien para farmear nodos?', 'El Trono abre pronto, preparad tropas.', 'Busco gremio activo en S1.', 'Ese Bastión del Hierro está duro…', 'GG a todos los que atacaron hoy.', '¿Cuánto cuesta subir el Castillo a Nv.10?'];
const SOCIAL_GUILD_LINES = ['Convoco Agrupación en cuanto haya tropas.', 'Recordad dejar tropas en el Trono antes del cierre.', 'Necesito recursos para el Castillo, ¿alguien?', 'Buen trabajo en el último ataque, equipo.', 'Revisad el icono rojo: hay Agrupación abierta.'];
const SOCIAL_ATTACK_VERBS = ['⚔️ atacó a', '🔥 saqueó', '🏴 asedió', '🛡️ rompió las defensas de'];
const SOCIAL_ATTACK_TARGETS = ['Bastión del Alba', 'Bastión de Hierro', 'Campamento Bárbaro Nv.4', 'Ciudad de Roca', 'Bastión Real', 'Trono del Soberano'];

/* ---- Rallies (Agrupación): tiempos exactos según objetivo ---- */
const RALLY_TIMES = {
  structure: [{s:180, l:'3 min'}, {s:300, l:'5 min'}, {s:600, l:'10 min'}, {s:900, l:'15 min'}],        // ciudades · bastiones · centro
  player:    [{s:300, l:'5 min'}, {s:600, l:'10 min'}, {s:3600, l:'1 hora'}, {s:28800, l:'8 horas'}]    // jugadores
};
const RALLY_TYPES = {
  city:    {name:'Ciudad',  ico:'🏰', times:'structure', cap:'city'},
  bastion: {name:'Bastión', ico:'🛡️', times:'structure', cap:'city'},
  center:  {name:'Centro',  ico:'🏛️', times:'structure', cap:'capital'},
  player:  {name:'Jugador', ico:'⚔️', times:'player',    cap:'capital'}
};
const RALLY_NPC_CITIES = [
  {id:'roca',   name:'Ciudad de Roca',  ico:'🏰', lv:5},
  {id:'marfil', name:'Puerto Marfil',   ico:'⚓', lv:7},
  {id:'ceniza', name:'Villa Ceniza',    ico:'🌋', lv:9},
  {id:'gris',   name:'Fortaleza Gris',  ico:'🏯', lv:11}
];
const RALLY_KEEP_DONE = 6;
const RALLY_LOSS = {win:0.08, lose:0.30};   // % de tropas propias que se pierden al resolverse

/* ---- Campaña (Modo Aventura plano): 25 etapas, Jefe cada 5 ---- */
const CAMPAIGN_CFG = {maxHeroes:5, maxTime:150, ultMax:100, ultPerAttack:12, ultPerHit:5, baseInterval:1.3, minInterval:0.5, ultDmgK:0.6, bossFragments:10};
const CAMPAIGN_MECH = {
  shield: {name:'Coraza de Piedra',  desc:'Cada 12 s se envuelve en un escudo del 6% de su vida máxima.'},
  summon: {name:'Enjambre',          desc:'Cada 10 s convoca una cría (máximo 3 a la vez).'},
  enrage: {name:'Furia',             desc:'Bajo el 50% de vida gana +60% de daño y ruge cada 8 s dañando a todo tu equipo.'},
  pulse:  {name:'Pulso del Vacío',   desc:'Cada 9 s golpea a todo tu equipo y aturde 1.5 s a un héroe.'},
  heal:   {name:'Regeneración',      desc:'Cada 10 s recupera el 8% de su vida máxima.'}
};
/* [nombre de etapa, historia, enemigo, icono] · las etapas 5, 10, 15, 20 y 25 son Jefes (campo boss) */
const CAMPAIGN_STAGES = [
  {n:1,  name:'Aldea Quemada',        story:'Los humos aún suben de la aldea. Tu consejero Eldrin te pide limpiar el camino de saqueadores antes de que caiga la noche.', foe:'Saqueador', ico:'🪓'},
  {n:2,  name:'Sendero de Espinas',   story:'Los saqueadores huyeron hacia el bosque. Sus huellas se mezclan con las de algo más grande.', foe:'Lobo Hambriento', ico:'🐺'},
  {n:3,  name:'Puente Roto',          story:'Un puente de piedra cortado a propósito. Alguien no quiere que tu ejército cruce el río.', foe:'Centinela Bandido', ico:'🏹'},
  {n:4,  name:'Campamento Sombrío',   story:'Antorchas apagadas y tiendas vacías. Entre las lonas, los bandidos esperan en silencio.', foe:'Asaltante', ico:'🗡️'},
  {n:5,  name:'Guarida del Coloso',   story:'Detrás del campamento se abre una cueva y un rugido sacude la tierra. El Guardián de Piedra protege el tesoro de los bandidos.', foe:'Fragmento de Roca', ico:'🪨', boss:{name:'Guardián de Piedra', ico:'🗿', mechs:['shield'], hero:'thane'}},
  {n:6,  name:'Valle de las Brumas',  story:'Más allá de la cueva, un valle cubierto de niebla. Voces extrañas llaman a tus tropas por su nombre.', foe:'Espectro de Niebla', ico:'👻'},
  {n:7,  name:'Ruinas del Oráculo',   story:'Un templo caído guarda un mapa de las tierras del norte. Sus guardianes no lo ceden sin pelear.', foe:'Guardián Antiguo', ico:'🛡️'},
  {n:8,  name:'Pantano Venenoso',     story:'Burbujas verdes y un aire que quema los ojos. Las criaturas del pantano defienden su territorio.', foe:'Sapo Tóxico', ico:'🐸'},
  {n:9,  name:'Torre del Vigía',      story:'Desde la torre se ve el mar de ceniza. El vigía enciende la alarma: el enemigo sabe que vienes.', foe:'Vigía Corrupto', ico:'🔭'},
  {n:10, name:'Nido de la Reina',     story:'Bajo la torre se extiende un nido enorme. La Reina del Enjambre convoca a sus crías sin descanso.', foe:'Cría de Enjambre', ico:'🐛', boss:{name:'Reina del Enjambre', ico:'🦂', mechs:['summon'], hero:'zanis'}},
  {n:11, name:'Montañas Heladas',     story:'El viento corta como cuchillas. Una caravana abandonada revela que algo cazó a sus guardias.', foe:'Yeti Salvaje', ico:'❄️'},
  {n:12, name:'Cañón del Eco',        story:'Cada paso resuena mil veces. Los arqueros fantasma aprovechan el eco para ocultar su posición.', foe:'Arquero Fantasma', ico:'🏹'},
  {n:13, name:'Fortín Olvidado',      story:'Un fuerte sin bandera, con las puertas selladas desde dentro. Hay soldados que nunca salieron.', foe:'Soldado Caído', ico:'💀'},
  {n:14, name:'Río de Ceniza',        story:'El agua es gris y caliente. Al otro lado, un coloso de hierro bloquea el único vado.', foe:'Golem de Ceniza', ico:'🌋'},
  {n:15, name:'Trono del Titán',      story:'El Titán Colérico despierta cuando tus banderas cruzan el vado. Cuanto más herido, más peligroso se vuelve.', foe:'Eco del Titán', ico:'🔥', boss:{name:'Titán Colérico', ico:'👹', mechs:['enrage'], hero:'tulen'}},
  {n:16, name:'Bosque Sin Luz',       story:'Los árboles se cierran sobre tu ejército. Algo observa desde arriba y no parpadea.', foe:'Acechador', ico:'🕷️'},
  {n:17, name:'Costa de los Naufragios', story:'Mástiles rotos y gaviotas negras. Los piratas de la marea alta cobran peaje con acero.', foe:'Pirata de Marea', ico:'🏴‍☠️'},
  {n:18, name:'Catacumbas Reales',    story:'Bajo la capital vieja duermen los reyes de otra era. Tu llegada interrumpe su descanso.', foe:'Rey Esqueleto', ico:'☠️'},
  {n:19, name:'Puerta del Vacío',     story:'Una grieta en el aire, fría y violeta. De ella salen soldados que nunca vieron la luz del sol.', foe:'Soldado del Vacío', ico:'🌀'},
  {n:20, name:'Santuario del Hechicero', story:'El Hechicero del Vacío abre la grieta desde su santuario. Cada pulso de su magia sacude a tu escuadrón.', foe:'Acólito del Vacío', ico:'🔮', boss:{name:'Hechicero del Vacío', ico:'🧙', mechs:['pulse'], hero:'raz'}},
  {n:21, name:'Llanuras Carmesí',     story:'Con la grieta cerrada, el ejército enemigo se dispersa. Pero sus capitanes juraron venganza.', foe:'Capitán Carmesí', ico:'⚔️'},
  {n:22, name:'Muralla Ennegrecida',  story:'La última muralla antes de la Ciudadela. Sus almenas están llenas de ballesteros.', foe:'Ballestero Negro', ico:'🎯'},
  {n:23, name:'Foso de Fuego',        story:'Un foso de brasas rodea la Ciudadela. Solo los más resistentes cruzan sin quemarse.', foe:'Salamandra', ico:'🦎'},
  {n:24, name:'Salón de los Espejos', story:'Cada espejo muestra un ejército distinto: el tuyo, cansado; el suyo, interminable. Rompe los reflejos.', foe:'Reflejo Oscuro', ico:'🪞'},
  {n:25, name:'Ciudadela del Soberano Ceniza', story:'Al final del camino, el Soberano Ceniza espera sobre un trono de brasas. Se regenera y se enfurece: esta es la batalla que decide la campaña.', foe:'Guardia de Ceniza', ico:'🛡️', boss:{name:'Soberano Ceniza', ico:'👑', mechs:['heal', 'enrage'], hero:'capheny'}}
];

/* ┌─ GUÍA · Energía, EXP y Hooks (constantes)
   │ QUÉ ES:       Números de balance de la Energía, EXP de héroes y Barridas + GameHooks (eventos para sprites/.glb).
   │ ✏️ EDITAR:     Cualquier número de ENERGY_CFG / HERO_XP_CFG / SWEEP_CFG.
   │ 🔁 REEMPLAZAR: El bloque entero conservando los nombres.
   │ ⛔ NO TOCAR:   Debe ir ANTES de `let state = loadState()` (sanitizeState los usa al cargar).
   └────────────────────────────────────────────────────────── */
/* ═══════════════════════════════════════════════════════════════════════
   BLOQUE FINAL · constantes de Energía, EXP, Hooks visuales y Prisión/Líder
   (antes de `let state = loadState()` porque sanitizeState() las usa al cargar)
   ═══════════════════════════════════════════════════════════════════════ */
/* ---- Energía ---- */
const ENERGY_CFG = {
  base:200,            // máximo base
  perCastle:8,         // +8 por cada nivel de Castillo por encima del 1
  perHero:2,           // +2 por héroe poseído
  perHeroEvo:1,        // +1 por cada evolución de cada héroe poseído
  perResearchLv:0.5,   // +0.5 por cada nivel de investigación completado
  regenSec:360,        // 1 de energía cada 6 min
  hardCapMult:2,       // las recargas con ítems/diamantes pueden llegar hasta 2× el máximo
  stageCost:12,        // coste de un combate de Campaña
  sweepCost:12,        // coste de 1 barrida (10 barridas = 120)
  sweepBatch:10,
  items:[25, 50, 100, 200],
  shopGems:{25:40, 50:75, 100:140, 200:260}   // recarga directa con diamantes
};
/* ---- EXP de héroes ---- */
const HERO_XP_CFG = {base:55, exp:1.5, tomeFrac:0.2, tomeMin:45, stageBase:45, stageExp:1.45, sweepFrac:0.4};
const EXP_ITEMS = [10000, 15000, 50000, 100000];
const EXP_SHOP_GEMS = {10000:30, 15000:42, 50000:140, 100000:260};
/* ---- Barridas (Campaña) ---- */
const SWEEP_CFG = {gemFrac:0.25, tomeChance:0.10, bossFragChance:0.25, bossFragQty:1};
/* ---- Hooks: la lógica emite eventos y la capa visual (index.html / map.js) se suscribe ---- */
const GameHooks = {
  list:{},
  on(name, fn){ (this.list[name] = this.list[name] || []).push(fn); return () => this.off(name, fn); },
  off(name, fn){ if(this.list[name]) this.list[name] = this.list[name].filter(f => f !== fn); },
  emit(name, payload){ (this.list[name] || []).slice().forEach(f => { try{ f(payload); }catch(e){ console.error('[hook ' + name + ']', e); } }); }
};
/* Eventos: onAdventureStepMove · onBasicAttack · onUltimateAim · onUltimateCast ·
            onEnergyChange (los de Líder llegan con el bloque de Prisión) */
const VISUAL_ANIM_STATES = ['idle', 'walk', 'attack', 'ult_aim', 'ult_cast', 'hit', 'death'];
const VISUAL_REG = {hero:{}, boss:{}, leader:{}};
function getVisualDef(kind, id){
  const reg = VISUAL_REG[kind] || (VISUAL_REG[kind] = {});
  if(!reg[id]){
    const anims = {}; VISUAL_ANIM_STATES.forEach(s => { anims[s] = null; });   // p. ej. {clip:'Attack01', sprite:'img/..png', fx:null}
    reg[id] = {kind, id, sprite:null, model:null /* ruta .glb */, scale:1, anchor:[0.5, 1], tint:null, anims};
  }
  return reg[id];
}
function registerVisual(kind, id, patch){ const d = getVisualDef(kind, id); Object.assign(d, patch || {}); if(patch && patch.anims) Object.assign(d.anims, patch.anims); return d; }
/* Estados visuales diferenciados de captura / liberación del Líder (sustituibles por sprites o .glb) */
const LEADER_VISUAL_STATES = {
  capture: {id:'capture', ico:'⛓️', cls:'lm-capture', sprite:null, model:null, anim:'drag',   fx:null},
  release: {id:'release', ico:'🕊️', cls:'lm-release', sprite:null, model:null, anim:'return', fx:null}
};


/* ┌─ GUÍA · Prisión y Héroe Líder (constantes)
   │ QUÉ ES:       Números de balance del Líder y de la Prisión (estilo Lords Mobile).
   │ ✏️ EDITAR:     PRISON_CFG / LEADER_CFG. Tiempos en segundos.
   │ ⛔ NO TOCAR:   Debe ir ANTES de `let state = loadState()`.
   └────────────────────────────────────────────────────────── */
const LEADER_CFG = {specBoost:1.5};   // el Líder libre multiplica ×1.5 sus especialidades; cautivo/caído → 0
const PRISON_CFG = {
  buildCastle: CONFIG.prisonCastle,   // Castillo necesario para construir la Prisión
  execCastle: 15,                     // Castillo necesario para EJECUTAR (por debajo solo se puede liberar)
  holdSec: 28800,                     // 8 h: pasado ese tiempo el preso es liberado solo
  travelSec: 14,                      // viaje del Líder capturado hasta el castillo del captor (visible en el mapa)
  enterSec: 5,                        // paseo del castillo al edificio Prisión
  maxPrisoners: 3,                    // celdas
  ransomGems: 300,                    // rescate: el dueño paga para liberar a su Líder
  reviveGems: 500,                    // Elixir de Resurrección (compra directa en Tienda, no se apila)
  npcRecoverSec: 3600,                // un Líder NPC ejecutado vuelve tras este tiempo
  captureRatio: 1.5,                  // poder atacante / defensor necesario para derrotar POR COMPLETO las defensas (único caso en que se captura)
  assaultCdSec: 600,                  // enfriamiento para volver a asaltar el mismo castillo
  raidMinCastle: 12,                  // Castillo mínimo para recibir asaltos de NPC
  raidEverySec: [2400, 5400],         // intervalo aleatorio entre asaltos NPC (solo con el juego abierto)
  raidFirstDelaySec: 1800,            // gracia tras abrir el juego
  shieldSec: 21600                    // escudo de paz tras ser asaltado (6 h)
};

/* sanitizeState se declara más abajo (function hoisted): se usa ya en loadState */
let state = loadState();
let sheetMode = null;
let selectedPlot = null;
let depositNeed = null;      // coste que no se pudo pagar (para resaltar lo que falta en el Depósito)
let depositReturn = null;    // panel al que volver desde el Depósito
let offlineReport = null;
const trainQty = {};         // cantidad elegida por tropa (vive aquí para no perderse al refrescar el panel)

function saveState(){
  try{
    sanitizeState(state);
    state.lastTick = Date.now();
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  }catch(_){}
}
function ensureQuestStats(){
  const k = periodKeys();
  const zero = () => ({food:0, wood:0, stone:0, gold:0});
  const zeroT = () => ({infantry:0, cavalry:0, artillery:0, siege:0});
  let q = state.qstats;
  if(!q) q = state.qstats = {day:k.day, week:k.week, dayCol:zero(), weekCol:zero(), dayClaimed:[], weekClaimed:[], dayGather:zero(), dayTrain:zeroT(), dayColiseum:0};
  if(!q.dayGather) q.dayGather = zero();
  if(!q.dayTrain) q.dayTrain = zeroT();
  if(typeof q.dayColiseum !== 'number') q.dayColiseum = 0;
  if(q.day !== k.day){ q.day = k.day; q.dayCol = zero(); q.dayClaimed = []; q.dayGather = zero(); q.dayTrain = zeroT(); q.dayColiseum = 0; }
  if(q.week !== k.week){ q.week = k.week; q.weekCol = zero(); q.weekClaimed = []; }
  return q;
}

// 0 = Corazón del Dominio (bloqueado), 1..5 = nivel de la zona
// Cuadrante (Noroeste/Noreste/Suroeste/Sureste) de una casilla: sirve para repartir los nodos con equidad
function spawnRealmNode(res, lv, tiles = state.realm){
  const nodes = tiles.filter(t => t.kind === 'node');
  const fixed = tiles.filter(t => t && t.kind !== 'empty' && t.kind !== 'node' && t.kind !== 'core');   // castillos, bárbaros, bastiones
  const qCount = [0, 0, 0, 0];
  nodes.forEach(n => { if(n.lv === lv && n.res === res) qCount[realmQuadrant(n.r, n.c)]++; });
  const minQ = Math.min(...qCount);
  let best = null;
  for(let k = 0; k < 500; k++){
    const r = Math.floor(Math.random() * REALM_SIZE), c = Math.floor(Math.random() * REALM_SIZE);
    if(realmZoneLv(r, c) !== lv) continue;
    const i = r * REALM_SIZE + c;
    if(tiles[i].kind !== 'empty') continue;
    if(realmDist(r, c) < REALM_CORE_HALF + 3) continue;   // los nodos (más grandes ahora) no se pegan al Trono
    if(fixed.some(f => Math.max(Math.abs(f.r - r), Math.abs(f.c - c)) < 4)) continue;   // ni a castillos/bastiones
    if(nodes.some(n => Math.max(Math.abs(n.r - r), Math.abs(n.c - c)) < REALM_NODE_SPACING)) continue;
    const q = qCount[realmQuadrant(r, c)];
    if(!best || q < best.q) best = {r, c, i, q};
    if(best.q <= minQ) break;   // ya está en el cuadrante menos poblado: equidad entre bloques
  }
  if(!best) return false;
  const d = NODE_DEFS[res];
  tiles[best.i] = {r:best.r, c:best.c, kind:'node', res, lv, amt:nodeAmtFor(res, lv), name:d.name, ico:d.ico};
  return true;
}

// Rellena hasta el tope por zona y recurso; devuelve true si creó algo. onlyOne = crea 1 por llamada (reaparición gradual)
function fillRealmNodes(tiles, onlyOne = false){
  let made = false;
  for(const z of REALM_ZONES){
    for(const r of RES){
      const n = tiles.filter(t => t.kind === 'node' && t.lv === z.lv && t.res === r.id).length;
      for(let k = n; k < REALM_NODE_CAP[z.lv]; k++){
        if(!spawnRealmNode(r.id, z.lv, tiles)) break;
        made = true;
        if(onlyOne) return true;
      }
    }
  }
  return made;
}
function makeInitialRealm(){
  const tiles = [], at = {};
  const put = (id, t) => { at[t.r * REALM_SIZE + t.c] = {...t, id}; };
  Object.keys(REALM_TILES).forEach(id => { if(id !== 'my_castle') put(id, REALM_TILES[id]); });
  Object.keys(REALM_CITIES).forEach(id => put(id, REALM_CITIES[id]));
  BASTION_DEFS.forEach(b => put(b.id, {kind:'bastion', r:REALM_CENTER + b.dr, c:REALM_CENTER + b.dc, name:b.name, ico:b.ico, bonus:b.bonus, lv:5, holder:null}));
  for(let r = 0; r < REALM_SIZE; r++){
    for(let c = 0; c < REALM_SIZE; c++){
      if(realmZoneLv(r, c) === 0) tiles.push({r, c, kind:'core', center: r === REALM_CENTER && c === REALM_CENTER, name:REALM_CORE.name, ico:REALM_CORE.ico, locked:true});
      else{
        const e = at[r * REALM_SIZE + c];
        if(e){ const {r: _r, c: _c, ...rest} = e; tiles.push({r, c, ...rest}); }
        else tiles.push({r, c, kind:'empty'});
      }
    }
  }
  // Tu castillo: casilla libre al azar dentro de la zona Nv. 1
  const free = [];
  tiles.forEach((t, i) => { if(t.kind === 'empty' && realmZoneLv(t.r, t.c) === 1) free.push(i); });
  const i = free[Math.floor(Math.random() * free.length)];
  const {r: _r, c: _c, ...mine} = REALM_TILES.my_castle;
  tiles[i] = {r:tiles[i].r, c:tiles[i].c, ...mine, id:'my_castle'};
  fillRealmNodes(tiles);
  return tiles;
}

// Copia los TEXTOS editables (name, owner, bonus, ico) del catálogo a las casillas guardadas, una vez por carga.
function syncRealmFromCatalog(){
  if(!Array.isArray(state.realm)) return;
  state.realm.forEach(t => {
    if(!t || t.kind === 'empty') return;
    if(t.kind === 'core'){ t.name = REALM_CORE.name; t.ico = REALM_CORE.ico; return; }
    if(t.kind === 'node'){ if(NODE_DEFS[t.res]){ t.name = NODE_DEFS[t.res].name; t.ico = NODE_DEFS[t.res].ico; } return; }
    const e = t.id && REALM_TILES[t.id];
    if(e) ['name', 'owner', 'bonus', 'ico'].forEach(f => { if(f in e) t[f] = e[f]; });
  });
}


function ensureRealmState(){
  if(!state.mapView) state.mapView = 'castle';
  if(!Array.isArray(state.realm) || state.realm.length !== REALM_TOTAL){
    (state.marches || []).forEach(m => returnMarchTroops(m));   // mapa nuevo: las tropas de marchas antiguas vuelven al castillo
    state.realm = makeInitialRealm();
    state.marches = [];   // mapa nuevo: las marchas antiguas ya no tienen nodo
  }
  if(!ensureRealmState.synced){ ensureRealmState.synced = true; syncRealmFromCatalog(); }
  if(typeof state.relocateScrolls !== 'number'){
    state.relocateScrolls = 2;
  }
  ensureThroneState();
  ensurePlayerState();
}

/* ┌─ GUÍA · Trono del Soberano
   │ QUÉ ES:       Ciclo del trono, ocupante actual y envío al Buzón.
   │ ✏️ EDITAR:     Duraciones y textos del ciclo.
   │ 🔁 REEMPLAZAR: Funciones del trono con mismo nombre/parámetros.
   │ ⛔ NO TOCAR:   Los campos state.throne* (se guardan).
   └────────────────────────────────────────────────────────── */
/* ---------- Trono del Soberano · ciclo, ocupante, Buzón ---------- */
function throneCycleInfo(now = gameNow()){
  const k = Math.floor((now - THRONE_EPOCH) / THRONE_CYCLE_MS), start = THRONE_EPOCH + k * THRONE_CYCLE_MS;
  const open = (now - start) < THRONE_OPEN_MS;
  return {open, cycle:k, start, msLeft: open ? start + THRONE_OPEN_MS - now : start + THRONE_CYCLE_MS - now};
}
function fmtCountdown(ms){
  let s = Math.max(0, Math.floor(ms / 1000)); const d = Math.floor(s / 86400); s %= 86400;
  const p = n => String(n).padStart(2, '0');
  return (d ? d + 'd ' : '') + p(Math.floor(s / 3600)) + ':' + p(Math.floor(s % 3600 / 60)) + ':' + p(s % 60);
}
function throneRivalFor(cycle){
  if(((cycle % 3) + 3) % 3 === 2) return null;   // algunos ciclos el Trono queda libre
  const p = THRONE_RIVALS[((cycle % THRONE_RIVALS.length) + THRONE_RIVALS.length) % THRONE_RIVALS.length];
  return {...p, mine:false, garrisonPower:p.power};
}
function throneTitle(o){ return !o ? 'Trono vacante' : (o.server === state.serverName ? 'Soberano del Reino' : 'Conquistador de Reinos'); }
function throneTimerText(){ const i = throneCycleInfo(); return i.open ? '⚔️ Batalla · ' + fmtCountdown(i.msLeft) : '🛡️ Escudo · abre en ' + fmtCountdown(i.msLeft); }
/* ┌─ GUÍA · Buzón (Sistema · Alianza · Informe)
   │ QUÉ ES:       Notificaciones clasificadas en 3 categorías.
   │ ✏️ EDITAR:     Textos y límites de mensajes por categoría.
   │ 🔁 REEMPLAZAR: Cada función mailPush… / readMail… por otra equivalente.
   │ ⛔ NO TOCAR:   Los nombres de categoría 'sistema'/'alianza'/'informe' que usa la UI.
   └────────────────────────────────────────────────────────── */
/* ═══════════ BUZÓN · 3 categorías: Sistema · Alianza · Informe ═══════════
   Informe agrupa batallas, recolección y retiros de tropas del Trono (campo sub). La interfaz vive en index.html (renderMailSheet). */
let mailUI = {tab:'sistema'};
function socialId(prefix){ return prefix + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36); }
function mailCatDef(id){ return MAIL_CATS.find(c => c.id === id) || MAIL_CATS[0]; }
function mailsOf(cat){ return (state.mail || []).filter(m => m.cat === cat); }
function addMail(title, body, cat, sub){
  if(!Array.isArray(state.mail)) state.mail = [];
  const c = MAIL_CATS.some(x => x.id === cat) ? cat : 'sistema';
  state.mail.unshift({id:socialId('m'), ts:gameNow(), title:String(title), body:String(body), read:false, cat:c, sub:(c === 'informe' && MAIL_SUBS[sub]) ? sub : null});
  let n = 0;   // máximo por categoría: se descartan los más antiguos de esa categoría
  state.mail = state.mail.filter(m => (m.cat !== c) || (++n <= MAIL_MAX_PER_CAT));
}
function updateMailBadge(){
  const b = document.getElementById('mailHudBadge'); if(!b) return;
  const n = (state.mail || []).filter(m => !m.read).length;
  if(b._n !== n){ b._n = n; b.textContent = String(n); b.classList.toggle('show', n > 0); }
}
function setMailTab(id){ mailUI.tab = mailCatDef(id).id; renderMailSheet(true); }
function markMailRead(){ mailsOf(mailUI.tab).forEach(m => { m.read = true; }); saveState(); renderMailSheet(true); updateMailBadge(); }
function clearMail(){ state.mail = (state.mail || []).filter(m => m.cat !== mailUI.tab); saveState(); renderMailSheet(true); updateMailBadge(); }
function ensureThroneState(){
  if(!Array.isArray(state.realm)) return null;
  if(!state.serverName) state.serverName = 'S1 · Valoria';
  if(!state.guild || typeof state.guild !== 'object') state.guild = {name:'Sin gremio', tag:'—', rank:0};
  if(!Array.isArray(state.mail)) state.mail = [];
  if(!state.throne || typeof state.throne !== 'object') state.throne = {phase:'closed', cycle:-1, occupant:null, garrison:{}, shield:true};
  const th = state.throne;
  if(!th.garrison) th.garrison = {};
  if(ensureThroneState._for !== state.realm){   // una vez por mapa cargado: coloca los 6 Bastiones en partidas ya guardadas
    ensureThroneState._for = state.realm;
    BASTION_DEFS.forEach(b => {
      const r = REALM_CENTER + b.dr, c = REALM_CENTER + b.dc, i = r * REALM_SIZE + c, t = state.realm[i];
      if(t && t.kind === 'bastion'){ t.id = b.id; t.name = b.name; t.ico = b.ico; t.bonus = b.bonus; return; }
      if(!t || !(t.kind === 'empty' || t.kind === 'node')) return;
      if(t.kind === 'node' && t.marchId){ const m = (state.marches || []).find(x => x.id === t.marchId); if(m){ returnMarchTroops(m); state.marches = state.marches.filter(x => x.id !== m.id); } }
      state.realm[i] = {r, c, kind:'bastion', id:b.id, name:b.name, ico:b.ico, bonus:b.bonus, lv:5, holder:null};
    });
    state.realm.forEach((t, i) => {   // despeja nodos sin marcha que ahora tapan el Trono o un Bastión
      if(t && t.kind === 'node' && !t.marchId && (realmDist(t.r, t.c) < REALM_CORE_HALF + 3 || BASTION_DEFS.some(b => Math.max(Math.abs(t.r - REALM_CENTER - b.dr), Math.abs(t.c - REALM_CENTER - b.dc)) < 4)))
        state.realm[i] = {r:t.r, c:t.c, kind:'empty'};
    });
  }
  const info = throneCycleInfo();
  if(th.cycle < 0){ th.cycle = info.cycle; th.phase = info.open ? 'open' : 'closed'; th.shield = !info.open; }
  if(!state.titles || typeof state.titles !== 'object') state.titles = {};
  if(!th.rw) th.rw = {chest:-1, gracia:-1, merced:{cycle:-1, given:{}}};
  return th;
}
function closeThrone(){
  const th = state.throne; th.phase = 'closed'; th.shield = true;
  let n = 0; const back = {};
  Object.keys(th.garrison || {}).forEach(id => { const q = th.garrison[id] || 0; if(q > 0){ state.troops[id] = (state.troops[id] || 0) + q; n += q; back[id] = q; } });
  if(n > 0 && typeof troopsRelease === 'function') troopsRelease('throne', back);   // R4.2c-2: la guarnición vuelve al inventario del servidor
  th.garrison = {};
  if(th.occupant && th.occupant.mine) th.occupant.garrisonPower = 0;
  addMail('🛡️ El Trono se ha cerrado', n > 0
    ? `Terminaron las 2 horas de batalla. El escudo protector está activo y <b>${fmtNum(n)} tropas</b> fueron retiradas automáticamente del Trono; ya están de vuelta en tu castillo. Volverá a abrir en 7 días.`
    : 'Terminaron las 2 horas de batalla. El escudo protector está activo. No tenías tropas dentro, así que no hubo retiro. Volverá a abrir en 7 días.', 'informe', 'retiro');
  toast('🛡️ El Trono se cerró · escudo activo');
  saveState();
}
function tickThrone(){
  if(!Array.isArray(state.realm)) return;
  const th = ensureThroneState(); if(!th) return;
  const info = throneCycleInfo(); let changed = false;
  if(info.open && th.phase !== 'open'){
    th.phase = 'open'; th.cycle = info.cycle; th.shield = false;
    if(!(th.occupant && th.occupant.mine)){ th.occupant = throneRivalFor(info.cycle); state.titles = {}; th.message = null; if(th.occupant) seedNpcTitles(); }
    addMail('⚔️ ¡El Trono del Soberano está abierto!', 'Durante 2 horas puedes disputar el Trono. Después se cerrará con escudo y tus tropas serán retiradas.', 'sistema');
    toast('⚔️ ¡El Trono del Soberano se ha abierto!'); saveState(); changed = true;
  }else if(!info.open && th.phase === 'open'){ closeThrone(); changed = true; }
  if(changed && state.mapView === 'realm') renderMap();
}
function realmPlayerProfile(){
  const my = state.realm[getMyRealmIndex()] || {r:0, c:0}, g = state.guild || {};
  const name = ensurePlayerState().name;
  return {name, avatar:'👑', server:state.serverName, guild:g.name || 'Sin gremio', king:(g.rank >= 5 ? name : '—'), r:my.r, c:my.c};
}
let throneBusy = false;
async function occupyThrone(){
  if(throneBusy) return;
  const th = ensureThroneState(), info = throneCycleInfo(), o = th.occupant;
  if(!info.open){ toast('🛡️ El Trono está cerrado y protegido por el escudo'); return; }
  const total = getTotalTroops();
  if(total < 3){ toast('⚔️ Necesitas al menos 3 tropas para entrar al Trono'); return; }
  if(!(o && o.mine) && o && total <= (o.garrisonPower || 0)){ toast(`⚔️ Tu ejército (${fmtNum(total)}) no supera a la guarnición rival (${fmtNum(o.garrisonPower)})`); return; }
  const send = {}; Object.keys(state.troops).forEach(id => { const q = Math.floor(state.troops[id] || 0); if(q > 0) send[id] = q; });
  // R4.2c-2: el SERVIDOR retiene las tropas que entran al Trono (ref 'throne'; refuerzos se suman). Sin sesión: modo local.
  throneBusy = true;
  let locked = false;
  try{ locked = (typeof troopsLock === 'function') ? await troopsLock('throne', 'throne', send) : true; }
  finally{ throneBusy = false; }
  if(!locked) return;
  if(!throneCycleInfo().open || !rallyHaveAll(send)){
    if(typeof troopsRelease === 'function') troopsRelease('throne', send);
    toast('⚠️ El Trono ya no estaba disponible · tropas devueltas'); return;
  }
  Object.keys(send).forEach(id => { th.garrison[id] = (th.garrison[id] || 0) + send[id]; state.troops[id] = Math.max(0, (state.troops[id] || 0) - send[id]); });
  const inside = Object.values(th.garrison).reduce((a, b) => a + b, 0);
  if(!(o && o.mine)){ state.titles = {}; th.message = null; }
  th.occupant = {...realmPlayerProfile(), mine:true, garrisonPower:inside};
  postAttackEvent(realmPlayerProfile().name, REALM_CORE.name, '🏛️ ocupó el', true);
  saveState(); renderMap(); renderHUD();
  toast(`🏛️ Ocupas el Trono como ${throneTitle(th.occupant)} · ${fmtNum(inside)} tropas dentro`);
}
function openThroneInfo(){
  showModal(`<div style="text-align:center;font-size:36px">🏛️</div><div style="text-align:center;font-size:16px;font-weight:900;margin:2px 0 8px">Trono del Soberano</div>
    <div class="rules-box">${THRONE_RULES_HTML}</div><button type="button" class="btn" style="margin-top:10px" onclick="closeInfoModal()">Cerrar</button>`);
}
function throneSheetHtml(){
  const th = ensureThroneState(), info = throneCycleInfo(), o = th.occupant, same = o && o.server === state.serverName;
  const inside = Object.values(th.garrison || {}).reduce((a, b) => a + b, 0);
  const row = (a, b) => `<div class="info-row"><span>${a}</span><b>${b}</b></div>`;
  return `
    <div class="sh-head"><div class="bigico" style="background:#78350f">🏛️</div>
      <div><h2>${REALM_CORE.name}</h2><p>${throneTitle(o)} · ${info.open ? '⚔️ Abierto' : '🛡️ Cerrado'}</p></div>
      <button type="button" class="x" onclick="closeSheet()">✕</button></div>
    <div class="info-box">
      ${row('Estado', throneTimerText())}
      ${o ? row('Ocupante', `${o.avatar} ${o.name}${o.mine ? ' (tú)' : ''}`) + row('Título', throneTitle(o)) + row('Servidor', o.server) + row('Gremio', o.guild) + (same ? row('Rey (R5 del gremio)', o.king || '—') : '') + row('Coordenadas', `Fila ${o.r + 1}, Col ${o.c + 1}`) : row('Ocupante', 'Nadie · Trono libre')}
      ${o && o.mine ? row('Tropas dentro', fmtNum(inside)) : ''}
    </div>
    ${throneActionsHtml(o, info)}`;
}

/* ┌─ GUÍA · Títulos del Soberano
   │ QUÉ ES:       Títulos otorgables y su duración.
   │ ✏️ EDITAR:     Nombres y bonificaciones.
   │ 🔁 REEMPLAZAR: El bloque entero con las mismas funciones.
   │ ⛔ NO TOCAR:   Los ids de título guardados.
   └────────────────────────────────────────────────────────── */
/* ---------- BLOQUE 2 · Títulos ---------- */
const esc = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'})[c]);
function titleDef(id){ return TITLES.find(t => t.id === id) || null; }
function titleIdOf(key){ const m = state.titles || {}; return Object.keys(m).find(id => m[id] === key) || null; }
function titleMod(kind){ const d = titleDef(titleIdOf('me')); return d && d.mods[kind] ? d.mods[kind] : 0; }
function titleSig(key){ return key ? (titleIdOf(key) || '') : ''; }
function titleBadge(key){ const d = key && titleDef(titleIdOf(key)); return d ? `<span class="rm-lbl ${d.good ? 'good' : 'bad'}">${d.ico} ${d.name}</span>` : ''; }
function tileHolderKey(t){ return !t ? null : (t.kind === 'my_castle' ? 'me' : ((t.kind === 'ally_castle' || t.kind === 'enemy_castle') && t.id ? t.id : null)); }
function holderTile(key){ return !Array.isArray(state.realm) ? null : (key === 'me' ? state.realm[getMyRealmIndex()] : state.realm.find(t => t && t.id === key && (t.kind === 'ally_castle' || t.kind === 'enemy_castle'))); }
function holderName(key){ const t = holderTile(key); return key === 'me' ? realmPlayerProfile().name + ' (tú)' : (t ? String(t.owner || t.name).split(' [')[0] : key); }
function seedNpcTitles(){ state.titles = {erudito:'ally_solis', arquitecto:'ally_lia', bufon:'enemy_kael', pregonero:'enemy_vex'}; }
function isKing(){ const o = state.throne && state.throne.occupant; return !!(o && o.mine); }
function canAssign(id){ const o = state.throne && state.throne.occupant; return isKing() || (!!o && titleIdOf('me') === 'regente' && id !== 'regente'); }
function setTitle(id, key){
  if(!canAssign(id)){ toast('⚜️ Solo el Rey o el Regente Supremo pueden asignar títulos'); return; }
  Object.keys(state.titles).forEach(k => { if(state.titles[k] === key) delete state.titles[k]; });   // un título por jugador
  state.titles[id] = key;
  const d = titleDef(id); saveState(); closeInfoModal();
  toast(`${d.ico} ${d.name} → ${holderName(key)}`);
  if(state.mapView === 'realm') renderMap();
  renderThroneScreen(); renderHUD();
}
function removeTitle(id){
  if(!canAssign(id)){ toast('⚜️ No tienes facultad para quitar este título'); return; }
  delete state.titles[id]; saveState(); toast('Título retirado');
  if(state.mapView === 'realm') renderMap();
  renderThroneScreen(); renderHUD();
}
function assignTitleModal(id){
  const d = titleDef(id), keys = ['me', ...state.realm.filter(t => t && (t.kind === 'ally_castle' || t.kind === 'enemy_castle') && t.id).map(t => t.id)];
  showModal(`<div style="font-size:15px;font-weight:900;margin-bottom:6px">${d.ico} Asignar «${d.name}»</div><div style="font-size:11.5px;color:var(--mute);margin-bottom:8px">${d.fx}</div>
    <div style="display:grid;gap:6px;max-height:50vh;overflow-y:auto;touch-action:pan-y">${keys.map(k => `<button type="button" class="btn sm" onclick="setTitle('${id}','${k}')">${esc(holderName(k))}${titleIdOf(k) ? ' · ' + titleDef(titleIdOf(k)).ico : ''}</button>`).join('')}</div>
    <button type="button" class="btn sm dim" style="margin-top:8px" onclick="closeInfoModal()">Cancelar</button>`);
}
function focusTitleHolder(key){
  const t = holderTile(key); if(!t) return;
  closeThroneScreen(); closeSheet();
  if(state.mapView !== 'realm'){ state.mapView = 'realm'; renderMap(); renderHUD(); }
  centerOnRealmTile(holderTile(key));   // coordenadas leídas en este instante (el portador pudo moverse)
}
function updateTitleCoords(){
  document.querySelectorAll('#throneScreen [data-hk]').forEach(b => {
    const t = holderTile(b.dataset.hk), txt = t ? `📍 Fila ${t.r + 1}, Col ${t.c + 1}` : '📍 —';
    if(b._t !== txt){ b._t = txt; b.textContent = txt; }
  });
}

/* ---------- Recompensas ---------- */
function applySpeedupBank(){   // los aceleradores banqueados reducen las obras/investigación activas (siempre dejan ≥1 s)
  let secs = (state.speedupMin || 0) * 60; if(secs <= 0) return;
  [...((typeof resServerMode === 'function' && resServerMode()) ? [] : (state.buildQueues || [])), ((typeof techServerMode === 'function' && techServerMode()) ? null : state.research)].forEach(q =>   /* R4.3c-2: en modo servidor las obras no se aceleran en local */ { if(q && q.rem > 1 && secs > 0){ const u = Math.min(q.rem - 1, secs); q.rem -= u; secs -= u; } });
  state.speedupMin = secs / 60;
}
/* R4.4e: la fecha UTC del lunes en que empieza el ciclo del Trono (el servidor acepta solo lunes recientes) */
function throneCycleKey(cy){ return new Date(THRONE_EPOCH + cy * THRONE_CYCLE_MS).toISOString().slice(0, 10); }
function grantReward(r, key, period){   // R4.4e: key = clave del catálogo del servidor (throne:chest|merced|gracia:N); el servidor pone el importe y paga 1 vez por ciclo
  if(!state.depositPool) state.depositPool = {food:0, wood:0, stone:0, gold:0};
  RES.forEach(x => { state.depositPool[x.id] = (state.depositPool[x.id] || 0) + r.res; });
  if(key) walletClaim(key, r.gems, period); state.speedupMin = (state.speedupMin || 0) + r.speed;
  saveState(); renderHUD();
}
const rewardText = r => `💎 ${r.gems} · 🌾🪵🪨🪙 ${fmtNum(r.res)} c/u · ⏩ ${r.speed} min`;
function isGuildMember(){ const o = state.throne.occupant, g = state.guild || {}; return !!o && (o.mine || (g.name && g.name !== 'Sin gremio' && g.name === o.guild)); }
function graciaTier(){ let t = GRACIA_TIERS[0]; GRACIA_TIERS.forEach(x => { if(getCastleLv() >= x.minLv) t = x; }); return t; }
function claimChest(){ const th = state.throne, cy = throneCycleInfo().cycle;
  if(!isKing()) return toast('👑 Solo el líder (R5) del gremio ocupante puede reclamarlo');
  if(th.rw.chest === cy) return toast('Ya reclamaste el Cofre de este ciclo');
  th.rw.chest = cy; grantReward(REWARD_CHEST, 'throne:chest', throneCycleKey(cy)); toast('🎁 Cofre del Soberano reclamado'); renderThroneScreen(); }
function claimGracia(){ const th = state.throne, cy = throneCycleInfo().cycle;
  if(!isGuildMember()) return toast('🛡️ Solo los miembros del gremio ocupante pueden reclamarla');
  if(th.rw.gracia === cy) return toast('Ya reclamaste la Gracia de este ciclo');
  th.rw.gracia = cy; { const gt = graciaTier(); grantReward(gt, 'throne:gracia:' + gt.minLv, throneCycleKey(cy)); } toast('✨ Gracia del Reino reclamada'); renderThroneScreen(); }
function mercedState(){ const th = state.throne, cy = throneCycleInfo().cycle; if(th.rw.merced.cycle !== cy) th.rw.merced = {cycle:cy, given:{}}; return th.rw.merced; }
function giveLot(i){ const m = mercedState(), n = Object.keys(m.given).length;
  if(!isKing()) return toast('👑 Solo el líder (R5) reparte la Merced Real');
  if(m.given[i] || n >= 20) return toast(n >= 20 ? 'Ya repartiste los 20 lotes' : 'Ese miembro ya recibió su lote');
  m.given[i] = true; if(i === 0) grantReward(REWARD_LOT, 'throne:merced', throneCycleKey(throneCycleInfo().cycle)); else saveState();
  toast(`🎁 Lote entregado${i === 0 ? ' · +recompensa para ti' : ''} (${n + 1}/20)`); renderThroneScreen(); }

/* ---------- Mensaje del Rey, banner y chat ---------- */
/* ┌─ GUÍA · Chats (Mundial · Gremio · Ataques)
   │ QUÉ ES:       Canales, mensajes y reacciones Like/X.
   │ ✏️ EDITAR:     Límite de mensajes y textos de ejemplo.
   │ 🔁 REEMPLAZAR: Funciones de chat conservando nombres.
   │ ⛔ NO TOCAR:   Los ids de canal ('world','guild','attack') que usa index.html.
   └────────────────────────────────────────────────────────── */
/* ═══════════ CHATS · Mundial · Gremio · Ataques ═══════════
   Mundial (state.chat) y Gremio (state.chatGuild) permiten escribir. Ataques (state.chatAtk) es SOLO LECTURA para texto:
   únicamente se puede reaccionar con 👍 «Like» o ✖ «X» a cada evento de ataque (una reacción por evento, se puede cambiar o quitar). */
let chatUI = {tab:'world'};
function chatChannel(id){ return CHAT_CHANNELS.find(c => c.id === id) || CHAT_CHANNELS[0]; }
function chatList(id){ const ch = chatChannel(id); if(!Array.isArray(state[ch.key])) state[ch.key] = []; return state[ch.key]; }
function hasGuild(){ const g = state.guild || {}; return !!(g.name && g.name !== 'Sin gremio'); }
function setChatTab(id){ chatUI.tab = chatChannel(id).id; renderChatSheet(true); }
function postChat(name, text, sys, channel, tag){   // V10: 5.º parámetro opcional = tag del gremio del autor (se ve en el chat del HUD)
  const list = chatList(channel || 'world');
  const m = {id:socialId('c'), ts:gameNow(), name:String(name), text:String(text), sys:!!sys};
  if(tag) m.tag = String(tag).slice(0, 6);
  list.push(m); if(list.length > CHAT_MAX) list.shift();
  return m;
}
function postAttackEvent(attacker, target, verb, mine){
  const m = postChat(attacker, `${verb} ${target}`, false, 'attack');
  m.kind = 'attack'; m.mine = !!mine; m.likes = 0; m.xs = 0; m.react = null;
  return m;
}
function reactAttack(id, kind){
  if(kind !== 'like' && kind !== 'x') return;
  const m = chatList('attack').find(x => x.id === id); if(!m) return;
  const fld = k => k === 'like' ? 'likes' : 'xs';
  if(m.react === kind){ m[fld(kind)] = Math.max(0, (m[fld(kind)] || 0) - 1); m.react = null; }
  else{
    if(m.react) m[fld(m.react)] = Math.max(0, (m[fld(m.react)] || 0) - 1);
    m[fld(kind)] = (m[fld(kind)] || 0) + 1; m.react = kind;
  }
  saveState(); renderChatSheet(true);
}
function sendChat(){
  const ch = chatChannel(chatUI.tab);
  if(!ch.canWrite){ toast('🔒 El Chat de Ataques es de solo lectura: reacciona con 👍 o ✖'); return; }
  if(ch.id === 'guild' && !hasGuild()){ toast('🛡️ Únete a un gremio para usar este chat'); return; }
  const i = $('#chatIn'), t = i && i.value.trim(); if(!t) return;
  postChat(realmPlayerProfile().name, t.slice(0, 140), false, ch.id, (state.guild && state.guild.tag) || '');
  i.value = ''; saveState(); renderChatSheet(true);
}
function joinDemoGuild(){
  if(hasGuild()){ toast('🛡️ Ya perteneces a un gremio'); return; }
  state.guild = {...GUILD_DEMO};
  postChat('Sistema', `Te uniste a ${GUILD_DEMO.name} [${GUILD_DEMO.tag}]. ¡Bienvenido!`, true, 'guild');
  addMail('🤝 Bienvenido a ' + GUILD_DEMO.name, `Ahora eres miembro de <b>${esc(GUILD_DEMO.name)}</b> [${esc(GUILD_DEMO.tag)}]. Podrás usar el Chat de Gremio y las Agrupaciones.`, 'alianza');
  ensureSocialState(); state.socialNext.rally = gameNow() + 4000;
  spawnNpcRally();
  saveState(); renderHUD();
  if(sheetMode === 'chat') renderChatSheet(true);
  if(sheetMode === 'rally') renderRallySheet(true);
  toast('🛡️ Te uniste a ' + GUILD_DEMO.name);
}
function updateKingBanner(){
  const el = $('#kingBanner'); if(!el) return;
  const m = state.throne && state.throne.message, show = !!(m && gameNow() - m.ts < 86400000);
  if(el._s !== show){ el._s = show; el.style.display = show ? 'block' : 'none'; }
  if(show && el._t !== m.ts){ el._t = m.ts; el.textContent = '📯 El Rey ha hablado'; }
}
function openKingMessage(){
  const m = state.throne && state.throne.message; if(!m) return;
  showModal(`<div style="text-align:center;font-size:36px">📯</div><div style="text-align:center;font-size:16px;font-weight:900;margin:2px 0 8px">El Rey ha hablado</div>
    <div class="info-box" style="text-align:left;white-space:pre-wrap">${esc(m.text)}</div><div style="font-size:11px;color:var(--mute);margin:6px 0">— ${esc(m.author)} · ${new Date(m.ts).toLocaleString()}</div>
    <button type="button" class="btn" onclick="closeInfoModal()">Cerrar</button>`);
}
function confirmKingMessage(){
  const th = state.throne, ta = document.getElementById('kingMsgIn'), text = ta && ta.value.trim();
  if(!isKing()) return toast('👑 Solo el ocupante puede publicar un anuncio');
  if(!text) return toast('Escribe un mensaje antes de confirmar');
  th.message = {text:text.slice(0, 240), author:th.occupant.name, ts:gameNow()};
  postChat('El Rey ha hablado', th.message.text, true);
  saveState(); updateKingBanner(); toast('📯 Anuncio publicado en todo el Reino'); renderThroneScreen();
}

/* ---------- Acciones del Trono y pantalla «Ver» ---------- */
function throneActionsHtml(o, info){
  const b = (l, f, c = '', d = '') => `<button type="button" class="btn sm ${c}" ${d} onclick="${f}">${l}</button>`;
  const atk = info.open ? b(o && o.mine ? '⚔️ Reforzar' : '⚔️ Atacar', 'occupyThrone()', 'gold') : b('🛡️ Atacar (escudo activo)', '', 'dim', 'disabled');
  if(!o) return `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">${atk}${b('🤝 Agrupación', 'rallyThrone()')}${b('🔭 Explorar', 'exploreThrone()')}${b('👁 Ver', 'openThroneScreen()', 'gem')}</div><div style="margin-top:8px">${b('❓ Reglas del Trono', 'openThroneInfo()')}</div>`;
  return `${atk}<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px">${b('👁 Ver', 'openThroneScreen()', 'gem')}${b('❓ Reglas', 'openThroneInfo()')}</div>`;
}
/* ┌─ GUÍA · Rallies (Agrupación)
   │ QUÉ ES:       Convocatorias con tiempos exactos, participantes, tropas y héroes.
   │ ✏️ EDITAR:     Tiempos permitidos por objetivo y porcentajes de NPC.
   │ 🔁 REEMPLAZAR: Funciones de rally manteniendo nombres.
   │ ⛔ NO TOCAR:   Los campos state.rallies y los botones 'Unirse'.
   └────────────────────────────────────────────────────────── */
/* ═══════════ RALLIES · Agrupación ═══════════
   Tiempos exactos por objetivo (RALLY_TIMES). Cada Rally guarda participantes con tropas, héroes y estado (✅ Listo / 🚶 En camino).
   El Rally termina por reloj de juego (endAt): se resuelve aunque el juego estuviera cerrado. La interfaz vive en index.html (renderRallySheet). */
let rallyUI = {view:'list', id:null, type:'city', key:null, time:0, pct:50, partsOpen:true};
function rallyTypeInfo(t){ return RALLY_TYPES[t] || RALLY_TYPES.city; }
function rallyTimeOptions(type){ return RALLY_TIMES[rallyTypeInfo(type).times]; }
function rallyTimeLabel(sec){
  const all = [...RALLY_TIMES.structure, ...RALLY_TIMES.player], o = all.find(x => x.s === sec);
  return o ? o.l : fmtCountdown(sec * 1000);
}
function ensureRallies(){ if(!Array.isArray(state.rallies)) state.rallies = []; return state.rallies; }
function rallyById(id){ return ensureRallies().find(r => r.id === id) || null; }
function rallyMine(r){ return (r.participants || []).find(p => p.mine) || null; }
function troopsPowerOf(map){
  return TROOPS.reduce((a, t) => a + (Number(map && map[t.id]) || 0) * (TROOP_POWER_BY_TIER[t.tier] || 0), 0) * POWER_CFG.kTroop;
}
function rallyTargets(type){
  const realm = Array.isArray(state.realm) ? state.realm : [], out = [];
  if(type === 'city'){
    RALLY_NPC_CITIES.forEach(c => out.push({key:'city:' + c.id, type:'city', name:c.name, ico:c.ico, lv:c.lv, garrison:3000 + 2800 * c.lv}));
    realm.forEach(t => { if(t && t.kind === 'city' && t.name) out.push({key:'tile:' + t.r + ',' + t.c, type:'city', name:t.name, ico:t.ico || '🏰', lv:t.lv || 5, garrison:3000 + 2800 * (t.lv || 5)}); });
  }else if(type === 'bastion'){
    BASTION_DEFS.forEach(b => {
      const t = realm.find(x => x && x.kind === 'bastion' && x.id === b.id), lv = (t && t.lv) || 5;
      out.push({key:b.id, type:'bastion', name:b.name, ico:b.ico, lv, garrison:9000 + 3500 * lv, holder:(t && t.holder) || null});
    });
  }else if(type === 'center'){
    const o = state.throne && state.throne.occupant;
    out.push({key:'center', type:'center', name:REALM_CORE.name, ico:REALM_CORE.ico, lv:0, free:!o || !!o.mine, garrison:(o && !o.mine) ? 20000 + (Number(o.garrisonPower) || 0) * 150 : 0});
  }else{
    realm.forEach(t => {
      if(!t || t.kind !== 'enemy_castle') return;
      const s = String(t.power || '0'), pw = (parseFloat(s) || 0) * (/k/i.test(s) ? 1000 : 1) * 0.5;
      out.push({key:'castle:' + (t.id || (t.r + ',' + t.c)), type:'player', name:String(t.owner || t.name).split(' [')[0], ico:t.ico || '🖤', lv:t.lv || 0, garrison:Math.round(pw)});
    });
    THRONE_RIVALS.forEach(p => out.push({key:'rival:' + p.name, type:'player', name:p.name, ico:p.avatar, lv:0, garrison:p.power * 200}));
  }
  return out;
}
function rallyTarget(type, key){ return rallyTargets(type).find(t => t.key === key) || null; }
function rallyHeroesAvail(n){
  ensureHeroState();
  return ownedHeroes().map(h => { const r = state.heroRoster[h.id] || {}; return {id:h.id, sc:(r.lv || 1) * 10 + (r.evo || 0)}; }).sort((a, b) => b.sc - a.sc).slice(0, n).map(x => x.id);
}
/* R4.2c-2 · peekRallyTroops calcula qué tropas aportarías SIN descontarlas (el servidor debe retenerlas antes).
   takeRallyTroops = peek + descontar (se mantiene por compatibilidad). */
function peekRallyTroops(pct, maxQty){
  const p = Math.max(0, Math.min(100, Number(pct) || 0));
  let want = Math.min(Math.floor(getTotalTroops() * p / 100), Math.max(0, Math.floor(maxQty)));
  const out = {}; let got = 0;
  [...TROOPS].sort((a, b) => b.tier - a.tier).forEach(t => {
    if(got >= want) return;
    const have = Math.floor(state.troops[t.id] || 0), q = Math.min(have, want - got);
    if(q > 0){ out[t.id] = q; got += q; }
  });
  return {troops:out, total:got};
}
function deductRallyTroops(map){ Object.keys(map || {}).forEach(id => { state.troops[id] = Math.max(0, (state.troops[id] || 0) - map[id]); }); }
function takeRallyTroops(pct, maxQty){ const t = peekRallyTroops(pct, maxQty); deductRallyTroops(t.troops); return t; }
function rallyHaveAll(map){ return Object.keys(map || {}).every(id => (state.troops[id] || 0) >= map[id]); }
let rallyBusy = false;   // evita doble toque mientras el servidor responde
function rallyUsedCap(r){ return (r.participants || []).reduce((a, p) => a + (p.total || 0), 0); }
function rallyArrived(p, now){ return (p.arriveAt || 0) <= (now == null ? gameNow() : now); }
function rallyTotals(r, now){
  const n = now == null ? gameNow() : now, heroes = [];
  let troops = 0, power = 0, ready = 0;
  (r.participants || []).forEach(p => {
    if(!rallyArrived(p, n)) return;
    ready++; troops += p.total || 0; power += troopsPowerOf(p.troops);
    (p.heroes || []).forEach(h => heroes.push(h));
  });
  return {troops, power:Math.round(power), ready, heroes, count:(r.participants || []).length};
}
function rallyJoinable(r){
  return !!r && r.status === 'gathering' && gameNow() < r.endAt && !rallyMine(r) && rallyUsedCap(r) < r.cap;
}
function makeNpcParticipant(name, total, arriveAt, leader){
  const q = Math.max(1, Math.floor(total)), inf = Math.floor(q * 0.5), cav = Math.floor(q * 0.3);
  const pool = HEROES.map(h => h.id), heroes = [];
  for(let i = 0; i < 1 + Math.floor(Math.random() * 2); i++){ const id = pool[Math.floor(Math.random() * pool.length)]; if(id && !heroes.includes(id)) heroes.push(id); }
  return {name, mine:false, leader:!!leader, troops:{infantry:inf, cavalry:cav, artillery:Math.max(0, q - inf - cav)}, total:q, heroes, arriveAt};
}
function pickNpcNames(n){ const a = [...SOCIAL_NPC_NAMES].sort(() => Math.random() - 0.5); return a.slice(0, n); }
function createRallyObject(type, tg, durSec, cap, leaderName, leaderMine){
  const now = gameNow();
  return {id:socialId('r'), type, targetKey:tg.key, targetName:tg.name, targetIco:tg.ico, garrison:Math.max(0, Math.round(tg.garrison)), durSec, createdAt:now, endAt:now + durSec * 1000,
    cap:Math.max(1, cap), leader:leaderName, leaderMine:!!leaderMine, status:'gathering', result:null, participants:[]};
}
function addNpcJoiners(r, count){
  const names = pickNpcNames(count), now = r.createdAt;
  names.forEach((nm, i) => r.participants.push(makeNpcParticipant(nm, r.cap * (0.04 + Math.random() * 0.06), now + r.durSec * 1000 * (0.2 + 0.65 * (i + 1) / count), false)));
}
function openRally(){ rallyUI.view = 'list'; rallyUI.id = null; openSheet('rally'); }
function openRallyCreate(type){
  rallyUI.view = 'create'; rallyUI.type = RALLY_TYPES[type] ? type : 'city'; rallyUI.key = null; rallyUI.time = rallyTimeOptions(rallyUI.type)[0].s; rallyUI.pct = 50;
  openSheet('rally');
}
function openRallyDetail(id){ rallyUI.view = 'detail'; rallyUI.id = id; rallyUI.pct = 50; renderRallySheet(true); }
function rallySetType(t){ if(!RALLY_TYPES[t]) return; rallyUI.type = t; rallyUI.key = null; rallyUI.time = rallyTimeOptions(t)[0].s; renderRallySheet(true); }
function rallySetKey(k){ rallyUI.key = k; renderRallySheet(true); }
function rallySetTime(s){ if(rallyTimeOptions(rallyUI.type).some(o => o.s === s)) rallyUI.time = s; renderRallySheet(true); }
function rallySetPct(p){ rallyUI.pct = Math.max(5, Math.min(100, Number(p) || 50)); renderRallySheet(true); }
function rallyTogglePartsOpen(){ rallyUI.partsOpen = !rallyUI.partsOpen; renderRallySheet(true); }
function rallyThrone(){ openRallyCreate('center'); }   // botón «Agrupación» del Trono
async function createRally(type, key, durSec, pct){
  if(rallyBusy) return null;
  if(!hasGuild()){ toast('🤝 Necesitas un gremio para convocar una Agrupación'); return null; }
  const info = rallyTypeInfo(type), opt = rallyTimeOptions(type).find(o => o.s === durSec);
  if(!opt){ toast('⏱️ Elige un tiempo válido'); return null; }
  const tg = rallyTarget(type, key); if(!tg){ toast('🎯 Elige un objetivo'); return null; }
  if(type === 'center'){
    if(!throneCycleInfo().open){ toast('🛡️ El Trono está cerrado: no se puede agrupar'); return null; }
    if(tg.free){ toast('🏛️ El Trono está libre o ya es tuyo: usa «Atacar»'); return null; }
  }
  if(type === 'bastion' && tg.holder && tg.holder.mine){ toast('🛡️ Ese Bastión ya es de tu gremio'); return null; }
  if(ensureRallies().some(r => r.status === 'gathering' && r.leaderMine)){ toast('🚩 Ya tienes una Agrupación en curso'); return null; }
  const cap = getRallyCap(info.cap), take = peekRallyTroops(pct, Math.min(Math.floor(cap * 0.35), getMarchMaxTroops()));   // el líder aporta hasta el 35% de la capacidad: queda espacio para el gremio
  if(take.total < 1){ toast('⚔️ No tienes tropas disponibles'); return null; }
  const me = realmPlayerProfile(), r = createRallyObject(type, tg, durSec, cap, me.name, true), ref = 'ral:' + r.id;
  // R4.2c-2: el SERVIDOR retiene las tropas antes de que salgan (sin sesión devuelve true: modo local)
  rallyBusy = true;
  let locked = false;
  try{ locked = (typeof troopsLock === 'function') ? await troopsLock('rally', ref, take.troops) : true; }
  finally{ rallyBusy = false; }
  if(!locked) return null;
  // Tras la espera el estado pudo cambiar: si ya no se puede, las tropas vuelven al inventario oficial
  if(ensureRallies().some(x => x.status === 'gathering' && x.leaderMine) || !rallyHaveAll(take.troops) || !hasGuild()){
    if(typeof troopsRelease === 'function') troopsRelease(ref, take.troops);
    toast('⚠️ La Agrupación ya no era posible · tropas devueltas'); return null;
  }
  deductRallyTroops(take.troops);
  r.participants.push({name:me.name + ' (tú)', mine:true, leader:true, troops:take.troops, total:take.total, heroes:rallyHeroesAvail(3), arriveAt:r.createdAt});
  addNpcJoiners(r, 2 + Math.floor(Math.random() * 3));
  state.rallies.unshift(r);
  postChat('Sistema', `🚩 ${me.name} convocó una Agrupación contra ${tg.name} (${opt.l}).`, true, 'guild');
  addMail(`🚩 Convocaste una Agrupación`, `Objetivo: <b>${esc(tg.name)}</b> (${info.name}) · Tiempo: <b>${opt.l}</b>. Tu gremio puede unirse hasta que termine el reloj.`, 'alianza');
  postAttackEvent(me.name, tg.name, `🚩 convoca Agrupación (${opt.l}) contra`, true);
  rallyUI.view = 'detail'; rallyUI.id = r.id;
  saveState(); renderHUD(); toast(`🚩 Agrupación convocada · ${opt.l}`);
  return r;
}
async function joinRally(id, pct){
  if(rallyBusy) return;
  const r = rallyById(id); if(!r) return;
  if(!hasGuild()){ toast('🤝 Necesitas un gremio para unirte'); return; }
  if(r.status !== 'gathering' || gameNow() >= r.endAt){ toast('⏱️ Esa Agrupación ya terminó'); return; }
  if(rallyMine(r)){ toast('✅ Ya estás en esta Agrupación'); return; }
  const room = r.cap - rallyUsedCap(r); if(room <= 0){ toast('🚩 La Agrupación está llena'); return; }
  const take = peekRallyTroops(pct == null ? 100 : pct, Math.min(room, getMarchMaxTroops()));
  if(take.total < 1){ toast('⚔️ No tienes tropas disponibles'); return; }
  const ref = 'ral:' + r.id;
  // R4.2c-2: el SERVIDOR retiene las tropas antes de unirte (sin sesión devuelve true: modo local)
  rallyBusy = true;
  let locked = false;
  try{ locked = (typeof troopsLock === 'function') ? await troopsLock('rally', ref, take.troops) : true; }
  finally{ rallyBusy = false; }
  if(!locked) return;
  if(r.status !== 'gathering' || gameNow() >= r.endAt || rallyMine(r) || (r.cap - rallyUsedCap(r)) < take.total || !rallyHaveAll(take.troops)){
    if(typeof troopsRelease === 'function') troopsRelease(ref, take.troops);
    toast('⚠️ Ya no era posible unirse · tropas devueltas'); return;
  }
  deductRallyTroops(take.troops);
  r.participants.push({name:realmPlayerProfile().name + ' (tú)', mine:true, leader:false, troops:take.troops, total:take.total, heroes:rallyHeroesAvail(3), arriveAt:gameNow()});
  postChat('Sistema', `🚩 ${realmPlayerProfile().name} se unió a la Agrupación contra ${r.targetName}.`, true, 'guild');
  saveState(); renderHUD(); if(sheetMode === 'rally') renderRallySheet(true);
  toast(`🚩 Te uniste con ${fmtNum(take.total)} tropas`);
}
function resolveRally(r){
  const T = rallyTotals(r, r.endAt), won = r.garrison <= 0 ? true : T.power >= r.garrison, me = rallyMine(r);
  r.status = 'done'; r.result = {won, power:T.power, troops:T.troops, at:gameNow()};
  (r.participants || []).forEach(p => { if(p.arriveAt > r.endAt) p.arriveAt = r.endAt; });
  const info = rallyTypeInfo(r.type);
  let effect = '';
  if(me && won){
    if(r.type === 'bastion'){
      const t = (state.realm || []).find(x => x && x.kind === 'bastion' && x.id === r.targetKey);
      if(t){ t.holder = {guild:(state.guild && state.guild.name) || 'Sin gremio', tag:(state.guild && state.guild.tag) || '—', mine:true}; effect = 'Tu gremio controla ahora el Bastión.'; }
    }else if(r.type === 'center'){
      const th = state.throne, o = th && th.occupant;
      if(o && !o.mine){ o.garrisonPower = Math.floor((Number(o.garrisonPower) || 0) * 0.3); effect = 'La guarnición del Trono quedó muy debilitada.'; }
    }
  }
  if(me){
    let kept = 0, lost = 0; const loss = won ? RALLY_LOSS.win : RALLY_LOSS.lose;
    const keptMap = {};
    Object.keys(me.troops || {}).forEach(id => { const q = me.troops[id] || 0, k = Math.ceil(q * (1 - loss)); state.troops[id] = (state.troops[id] || 0) + k; kept += k; lost += q - k; if(k > 0) keptMap[id] = k; });
    if(typeof troopsRelease === 'function') troopsRelease('ral:' + r.id, keptMap);   // R4.2c-2: el servidor devuelve a su inventario lo que vuelve (como máximo lo que salió)
    (me.heroes || []).forEach(h => grantHeroXp(h, won ? 20 : 5));
    heroesDirty = true;
    const gems = won ? ({center:25, bastion:15, player:12, city:8}[r.type] || 8) : 0;
    if(gems > 0) walletBattle('rally:' + (['center','bastion','player','city'].includes(r.type) ? r.type : 'city'), gems);   // R4.4d: el servidor pone el importe por tipo, el ritmo y el tope diario
    addMail(`${won ? '🏆' : '💀'} Informe de Agrupación · ${esc(r.targetName)}`,
      `${won ? '<b>¡Victoria!</b>' : '<b>Derrota.</b>'} Poder reunido <b>${fmtNum(T.power)}</b> vs defensa <b>${fmtNum(r.garrison)}</b>. Participantes: ${r.participants.length}. Tus tropas: ${fmtNum(kept)} regresaron, ${fmtNum(lost)} cayeron.${gems ? ` Botín: +${gems} 💎.` : ''} ${effect}`, 'informe', 'batalla');
    postAttackEvent(r.leader, r.targetName, won ? '🏆 conquistó con Agrupación a' : '💀 fracasó con Agrupación contra', r.leaderMine);
    toast(`${won ? '🏆' : '💀'} Agrupación contra ${r.targetName} terminada`);
  }else if(hasGuild()){
    addMail(`🤝 Agrupación finalizada · ${esc(r.targetName)}`, `La Agrupación de <b>${esc(r.leader)}</b> contra <b>${esc(r.targetName)}</b> terminó en ${won ? 'victoria' : 'derrota'} (${fmtNum(T.power)} vs ${fmtNum(r.garrison)}). No participaste.`, 'alianza');
  }
  saveState();
}
function tickRallies(){
  if(!Array.isArray(state.rallies) || !state.rallies.length) return;
  const now = gameNow(); let changed = false;
  state.rallies.filter(r => r.status === 'gathering' && now >= r.endAt).forEach(r => { resolveRally(r); changed = true; });
  const done = state.rallies.filter(r => r.status === 'done').sort((a, b) => ((b.result && b.result.at) || 0) - ((a.result && a.result.at) || 0)).slice(0, RALLY_KEEP_DONE);
  const keep = state.rallies.filter(r => r.status === 'gathering').concat(done);
  if(keep.length !== state.rallies.length){ state.rallies = keep; changed = true; }
  if(changed){ updateRallyBadge(); if(sheetMode === 'rally') renderRallySheet(true); }
}
function updateRallyBadge(){
  const b = document.getElementById('rallyHudBadge'), btn = document.getElementById('openRallyBtn'); if(!b) return;
  const act = (state.rallies || []).filter(r => r.status === 'gathering'), n = act.length, joinable = act.some(rallyJoinable);
  if(b._n !== n){ b._n = n; b.textContent = String(n); b.classList.toggle('show', n > 0); }
  if(btn) btn.classList.toggle('hot', joinable);
}
function spawnNpcRally(){
  if(!hasGuild()) return null;
  const types = ['city', 'bastion', 'player'], type = types[Math.floor(Math.random() * types.length)];
  const list = rallyTargets(type).filter(t => !(t.holder && t.holder.mine)); if(!list.length) return null;
  const tg = list[Math.floor(Math.random() * list.length)], opts = rallyTimeOptions(type), opt = opts[Math.floor(Math.random() * Math.min(opts.length, 3))];
  const cap = getRallyCap(rallyTypeInfo(type).cap), leader = pickNpcNames(1)[0] || 'Lia';
  const r = createRallyObject(type, tg, opt.s, cap, leader, false);
  r.participants.push(makeNpcParticipant(leader, cap * 0.2, r.createdAt, true));
  addNpcJoiners(r, 2 + Math.floor(Math.random() * 2));
  ensureRallies().unshift(r);
  postChat(leader, `¡Agrupación contra ${tg.name}! Uníos antes de que termine (${opt.l}).`, false, 'guild');
  addMail(`🚩 ${esc(leader)} convocó una Agrupación`, `Objetivo: <b>${esc(tg.name)}</b> (${rallyTypeInfo(type).name}) · Tiempo: <b>${opt.l}</b>. Pulsa el icono rojo de Rally y elige «Unirse».`, 'alianza');
  postAttackEvent(leader, tg.name, `🚩 convoca Agrupación (${opt.l}) contra`, false);
  return r;
}
/* ---- Actividad simulada de otros jugadores (chat, ataques, rallies) · como máximo un evento por tipo y llamada ---- */
function tickSocial(){
  if(!state.socialNext || !Array.isArray(state.rallies) || !Array.isArray(state.mail)) ensureSocialState();
  const nx = state.socialNext, now = gameNow(), rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
  let changed = false;
  if(!nx.chat) nx.chat = now + 15000;
  if(!nx.attack) nx.attack = now + 5000;
  if(!nx.rally) nx.rally = now + 20000;
  if(now >= nx.chat){
    postChat(pick(SOCIAL_NPC_NAMES), pick(SOCIAL_WORLD_LINES), false, 'world');
    if(hasGuild()) postChat(pick(SOCIAL_NPC_NAMES.slice(0, 6)), pick(SOCIAL_GUILD_LINES), false, 'guild');
    nx.chat = now + rnd(60000, 150000); changed = true;
  }
  if(now >= nx.attack || !chatList('attack').length){
    const m = postAttackEvent(pick(SOCIAL_NPC_NAMES), pick(SOCIAL_ATTACK_TARGETS), pick(SOCIAL_ATTACK_VERBS), false);
    m.likes = Math.floor(Math.random() * 6); m.xs = Math.floor(Math.random() * 3);
    nx.attack = now + rnd(45000, 120000); changed = true;
  }
  if(now >= nx.rally){
    if(hasGuild() && state.rallies.filter(r => r.status === 'gathering' && !r.leaderMine).length < 2){ spawnNpcRally(); changed = true; }
    nx.rally = now + rnd(240000, 480000);
  }
  if(changed){
    if(sheetMode === 'chat') renderChatSheet();
    if(sheetMode === 'rally') renderRallySheet();
    updateRallyBadge(); updateMailBadge();
  }
}
function sanitizeSocial(st){
  const n = (v, d = 0) => { v = Number(v); return Number.isFinite(v) ? v : d; };
  const int = (v, d = 0) => Math.max(0, Math.floor(n(v, d)));
  const arr = k => { st[k] = Array.isArray(st[k]) ? st[k].filter(x => x && typeof x === 'object') : []; return st[k]; };
  arr('mail').forEach(m => {
    m.id = m.id ? String(m.id) : socialId('m'); m.ts = n(m.ts); m.title = String(m.title == null ? '' : m.title); m.body = String(m.body == null ? '' : m.body); m.read = !!m.read;
    if(!MAIL_CATS.some(c => c.id === m.cat)) m.cat = /Trono se ha cerrado/.test(m.title) ? 'informe' : 'sistema';
    if(m.cat === 'informe' && !MAIL_SUBS[m.sub]) m.sub = /Trono se ha cerrado/.test(m.title) ? 'retiro' : null;
    if(m.cat !== 'informe') m.sub = null;
  });
  CHAT_CHANNELS.forEach(ch => arr(ch.key).forEach(m => {
    m.id = m.id ? String(m.id) : socialId('c'); m.ts = n(m.ts); m.name = String(m.name == null ? '' : m.name); m.text = String(m.text == null ? '' : m.text); m.sys = !!m.sys; m.tag = m.tag ? String(m.tag).slice(0, 6) : '';
    if(ch.id === 'attack'){ m.kind = 'attack'; m.mine = !!m.mine; m.likes = int(m.likes); m.xs = int(m.xs); if(m.react !== 'like' && m.react !== 'x') m.react = null; }
  }));
  st.rallies = arr('rallies').filter(r => Array.isArray(r.participants) && r.id).map(r => {
    r.status = r.status === 'gathering' ? 'gathering' : 'done'; r.endAt = n(r.endAt); r.createdAt = n(r.createdAt); r.durSec = int(r.durSec); r.cap = Math.max(1, int(r.cap, 1)); r.garrison = int(r.garrison);
    r.type = RALLY_TYPES[r.type] ? r.type : 'city'; r.targetName = String(r.targetName || '—'); r.targetIco = String(r.targetIco || '🎯'); r.leader = String(r.leader || '—'); r.leaderMine = !!r.leaderMine;
    r.participants = r.participants.filter(p => p && typeof p === 'object').map(p => {
      p.name = String(p.name || '—'); p.mine = !!p.mine; p.leader = !!p.leader; p.arriveAt = n(p.arriveAt);
      p.troops = (p.troops && typeof p.troops === 'object') ? p.troops : {}; Object.keys(p.troops).forEach(k => { p.troops[k] = int(p.troops[k]); });
      p.total = Object.keys(p.troops).reduce((a, k) => a + p.troops[k], 0);
      p.heroes = Array.isArray(p.heroes) ? p.heroes.filter(h => typeof h === 'string') : [];
      return p;
    });
    return r;
  });
  const nx = (st.socialNext && typeof st.socialNext === 'object') ? st.socialNext : {};
  st.socialNext = {chat:n(nx.chat), attack:n(nx.attack), rally:n(nx.rally)};
  return st;
}
function ensureSocialState(){ return sanitizeSocial(state); }

/* ═══════════════════════════════════════════════════════════════════════
   CAMPAÑA · Modo Aventura plano (25 etapas · Jefe cada 5)
   Combate semi-automático: ataques básicos automáticos, definitiva cargable que el jugador apunta.
   Todo estado/temporizador nace en 0 (campaignNewUnit) y se sanea con num(); el combate usa un PRNG con semilla (verificable).
   La interfaz vive en index.html (renderCampaignScreen).
   ═══════════════════════════════════════════════════════════════════════ */
const campaignUI = {open:false, view:'path', stage:1, picked:[], battle:null, aim:null, lastPerf:0};
function ensureCampaignState(){ return sanitizeCampaign(state).campaign; }
function sanitizeCampaign(st){
  const n = (v, d = 0) => { v = Number(v); return Number.isFinite(v) ? v : d; };
  const c = (st.campaign && typeof st.campaign === 'object') ? st.campaign : {};
  c.cleared = Math.max(0, Math.min(CAMPAIGN_STAGES.length, Math.floor(n(c.cleared))));
  c.wins = Math.max(0, Math.floor(n(c.wins))); c.losses = Math.max(0, Math.floor(n(c.losses)));
  const bc = (c.bossClaimed && typeof c.bossClaimed === 'object' && !Array.isArray(c.bossClaimed)) ? c.bossClaimed : {};
  Object.keys(bc).forEach(k => { if(!bc[k]) delete bc[k]; else bc[k] = true; });
  c.bossClaimed = bc;
  st.campaign = c;
  return st;
}
function campaignStage(n){ return CAMPAIGN_STAGES[n - 1] || null; }
function campaignIsBoss(n){ const s = campaignStage(n); return !!(s && s.boss); }
function campaignStageState(n){ const c = ensureCampaignState(); return n <= c.cleared ? 'done' : (n === c.cleared + 1 ? 'current' : 'locked'); }
function campaignRand(b){ b.seed = (Math.imul(b.seed || 1, 1664525) + 1013904223) >>> 0; return b.seed / 4294967296; }   // PRNG con semilla
function campaignInterval(spd){ const s = Number(spd); return Math.max(CAMPAIGN_CFG.minInterval, CAMPAIGN_CFG.baseInterval / (Number.isFinite(s) && s > 0 ? s : 1)); }
function campaignNewUnit(o){
  const num = (v, d = 0) => { v = Number(v); return Number.isFinite(v) ? v : d; };
  const hp = Math.max(1, Math.round(num(o.hp, 1)));
  return {id:String(o.id), side:o.side, heroId:o.heroId || null, name:String(o.name || '?'), ico:String(o.ico || '❔'), boss:!!o.boss, minion:!!o.minion,
    hp, maxHp:hp, atk:Math.max(1, Math.round(num(o.atk, 1))), def:Math.max(0, Math.round(num(o.def))), spd:Math.max(0.1, num(o.spd, 1)),
    atkT:0, stunT:0, ult:0, shield:0, dmgDealt:0, hitFlash:0, castFlash:0, enraged:false, mechT:{}, alive:true};
}
/* Calibración por etapa (perfil de héroe de referencia: Nv.1 en las etapas 1-4, Nv.10 en la 5, Nv.20 en la 10, Nv.30 en la 15, Nv.45 en la 20, Nv.60 en la 25):
   vida total del encuentro y daño por segundo del enemigo crecen con la etapa; la defensa del equipo de referencia se interpola de una tabla. */
function campaignStageHp(n){ return 2200 * Math.pow(1 + 0.3 * (n - 1), 1.5); }
function campaignStageDps(n){ return 60 + 18 * (n - 1); }
function campaignAllyDefRef(n){
  const T = [[1, 30], [5, 60], [10, 110], [15, 160], [20, 250], [25, 364]];
  for(let i = 1; i < T.length; i++){ if(n <= T[i][0]){ const a = T[i - 1], b = T[i]; return a[1] + (b[1] - a[1]) * (n - a[0]) / (b[0] - a[0]); } }
  return T[T.length - 1][1];
}
function campaignEnemyDefs(n){
  const st = campaignStage(n); if(!st) return [];
  const out = [], def = 8 + 2 * n, hpK = 1 + def / 100, hpTot = campaignStageHp(n), dpsTot = campaignStageDps(n), dFac = 100 / (100 + campaignAllyDefRef(n));
  const mk = (id, name, ico, hp, share, boss, spd, defK) => {
    const atk = dpsTot * share * (CAMPAIGN_CFG.baseInterval / spd) / dFac;
    return campaignNewUnit({id, side:'enemy', name, ico, boss, hp:hp * hpK, atk, def:def * defK, spd});
  };
  if(st.boss){
    const minions = Math.min(2, Math.floor(n / 10));
    out.push(mk('e0', st.boss.name, st.boss.ico, hpTot * 3, minions ? 0.6 : 1, true, 0.9, 1.3));
    for(let i = 0; i < minions; i++) out.push(mk('e' + (i + 1), st.foe, st.ico, hpTot * 0.25, 0.2, false, 1, 1));
  }else{
    const count = Math.min(4, 1 + Math.floor((n + 1) / 4));
    for(let i = 0; i < count; i++) out.push(mk('e' + i, st.foe, st.ico, hpTot / count, 1 / count, false, 0.85 + 0.05 * (i % 3), 1));
  }
  return out;
}
function campaignAvailableHeroes(){ ensureHeroState(); return ownedHeroes(); }
function campaignDefaultPick(){
  return campaignAvailableHeroes().map(h => { const r = state.heroRoster[h.id] || {}; return {id:h.id, sc:(r.lv || 1) * 10 + (r.evo || 0)}; }).sort((a, b) => b.sc - a.sc).slice(0, CAMPAIGN_CFG.maxHeroes).map(x => x.id);
}
function campaignOpenStage(n){
  const s = campaignStageState(n);
  if(s === 'locked'){ toast('🔒 Supera la etapa anterior'); return; }
  if(!campaignAvailableHeroes().length){ toast('🦸 Necesitas al menos 1 héroe: construye la Forja de Almas e invoca'); return; }
  campaignUI.stage = n; campaignUI.picked = campaignDefaultPick(); campaignUI.view = 'prep'; campaignUI.battle = null; campaignUI.aim = null;
  renderCampaignScreen();
}
function campaignTogglePick(id){
  const p = campaignUI.picked, i = p.indexOf(id);
  if(i >= 0) p.splice(i, 1); else if(p.length < CAMPAIGN_CFG.maxHeroes) p.push(id); else toast(`Máximo ${CAMPAIGN_CFG.maxHeroes} héroes`);
  renderCampaignScreen();
}
function campaignStart(){
  const n = campaignUI.stage, st = campaignStage(n);
  if(!st) return;
  if(!campaignUI.picked.length){ toast('⚠️ Elige al menos 1 héroe'); return; }
  const allies = campaignUI.picked.filter(id => isHeroOwned(id)).map((id, i) => {
    const h = getHeroById(id), s = getHeroStats(id);
    return campaignNewUnit({id:'a' + i, side:'ally', heroId:h.id, name:h.name, ico:h.ico, hp:s.hp, atk:s.atk, def:s.def, spd:s.spd});
  });
  if(!allies.length){ toast('⚠️ Elige héroes que poseas'); return; }
  if(!spendEnergy(ENERGY_CFG.stageCost)){ toast(`⚡ Necesitas ${ENERGY_CFG.stageCost} de energía (tienes ${getEnergy()})`); return; }
  campaignUI.battle = {stage:n, seed:(n * 7919 + 17) >>> 0, time:0, active:true, finished:false, won:null, allies, enemies:campaignEnemyDefs(n), log:[], floatQ:[], buffT:0, buffPct:0, rewardSummary:'', structVer:1, uid:100};
  campaignUI.aim = null; campaignUI.view = 'battle'; campaignUI.lastPerf = 0;
  campaignFx(null, `⚔️ ¡Etapa ${n}: ${st.name}!`, '#fde68a');
  renderCampaignScreen();
}
function campaignFx(u, text, color){ const b = campaignUI.battle; if(b) b.floatQ.push({id:u ? u.id : 'scene', text, color:color || '#fff'}); }
function campaignFirstAlive(list){ return list.find(u => u.alive) || null; }
function campaignDealDamage(b, from, to, raw){
  if(!to || !to.alive) return 0;
  let dmg = Math.max(1, Math.round(raw * (100 / (100 + to.def)) * (0.92 + campaignRand(b) * 0.16)));
  if(from && from.side === 'ally' && b.buffT > 0) dmg = Math.round(dmg * (1 + b.buffPct));
  let hit = dmg;
  if(to.shield > 0){ const ab = Math.min(to.shield, hit); to.shield -= ab; hit -= ab; }
  to.hp = Math.max(0, to.hp - hit); to.hitFlash = 0.25;
  if(from) from.dmgDealt += dmg;
  campaignFx(to, '-' + dmg, to.side === 'ally' ? '#fca5a5' : '#fde68a');
  if(to.side === 'ally') to.ult = Math.min(CAMPAIGN_CFG.ultMax, to.ult + CAMPAIGN_CFG.ultPerHit);
  if(to.hp <= 0){ to.alive = false; to.hp = 0; to.ult = 0; b.structVer++; }
  return dmg;
}
function campaignBossMechanics(b, u, dt){
  const mechs = (campaignStage(b.stage).boss || {}).mechs || [];
  const timer = (k, every) => { u.mechT[k] = (u.mechT[k] || 0) + dt; if(u.mechT[k] >= every){ u.mechT[k] -= every; return true; } return false; };
  mechs.forEach(k => {
    if(k === 'shield' && timer('shield', 12)){ u.shield += Math.round(u.maxHp * 0.06); campaignFx(u, '🛡️ Coraza', '#93c5fd'); }
    else if(k === 'summon' && timer('summon', 10)){
      const minions = b.enemies.filter(e => e.alive && e.minion).length;
      if(minions < 3){
        const hpTot = campaignStageHp(b.stage), dpsTot = campaignStageDps(b.stage), dFac = 100 / (100 + campaignAllyDefRef(b.stage));
        const m = campaignNewUnit({id:'e' + (b.uid++), side:'enemy', name:'Cría de Enjambre', ico:'🐛', minion:true, hp:hpTot * 0.12, atk:dpsTot * 0.12 * (CAMPAIGN_CFG.baseInterval / 1.1) / dFac, def:(8 + 2 * b.stage) * 0.6, spd:1.1});
        b.enemies.push(m); b.structVer++; campaignFx(u, '🐛 Convoca', '#86efac');
      }
    }else if(k === 'enrage'){
      if(!u.enraged && u.hp <= u.maxHp * 0.5){ u.enraged = true; u.atk = Math.round(u.atk * 1.6); campaignFx(u, '💢 ¡Furia!', '#f87171'); }
      if(u.enraged && timer('roar', 8)){ b.allies.filter(a => a.alive).forEach(a => campaignDealDamage(b, u, a, u.atk * 0.2)); campaignFx(u, '🔊 Rugido', '#f87171'); }
    }else if(k === 'pulse' && timer('pulse', 9)){
      const live = b.allies.filter(a => a.alive);
      live.forEach(a => campaignDealDamage(b, u, a, u.atk * 0.8));
      if(live.length){ const t = live[Math.floor(campaignRand(b) * live.length)]; t.stunT = 1.5; campaignFx(t, '💫 Aturdido', '#c4b5fd'); }
      campaignFx(u, '🌀 Pulso', '#c4b5fd');
    }else if(k === 'heal' && timer('heal', 10)){
      const h = Math.round(u.maxHp * 0.08); u.hp = Math.min(u.maxHp, u.hp + h); campaignFx(u, '+' + h, '#86efac');
    }
  });
}
/* dt en segundos. Con el modo de apuntado activo el tiempo se detiene (la escena queda quieta mientras eliges objetivo). */
function campaignTick(dt){
  const b = campaignUI.battle; dt = Number(dt);
  if(!b || !b.active || !Number.isFinite(dt) || dt <= 0) return;
  if(campaignUI.aim && campaignUI.aim.active) return;
  dt = Math.min(dt, 0.25);
  b.time += dt;
  if(b.buffT > 0) b.buffT = Math.max(0, b.buffT - dt);
  [...b.allies, ...b.enemies].forEach(u => {
    if(!u.alive) return;
    u.hitFlash = Math.max(0, u.hitFlash - dt); u.castFlash = Math.max(0, u.castFlash - dt);
    if(u.stunT > 0){ u.stunT = Math.max(0, u.stunT - dt); return; }
    if(u.boss) campaignBossMechanics(b, u, dt);
    u.atkT -= dt;
    if(u.atkT <= 0){
      const foes = u.side === 'ally' ? b.enemies : b.allies;
      let target = null;
      if(u.side === 'ally' && b.focusId){ target = foes.find(f => f.alive && f.id === b.focusId) || null; }
      if(!target) target = campaignFirstAlive(foes);
      if(target){
        campaignDealDamage(b, u, target, u.atk);
        GameHooks.emit('onBasicAttack', {side:u.side, from:u.id, heroId:u.heroId || null, to:target.id});
        if(u.side === 'ally') u.ult = Math.min(CAMPAIGN_CFG.ultMax, u.ult + CAMPAIGN_CFG.ultPerAttack);
      }
      u.atkT = campaignInterval(u.spd);
    }
  });
  if(!b.enemies.some(e => e.alive)) campaignFinish(true);
  else if(!b.allies.some(a => a.alive)) campaignFinish(false);
  else if(b.time >= CAMPAIGN_CFG.maxTime) campaignFinish(false);
}
/* ---- Definitiva: apuntado ---- */
function campaignUltReady(i){ const b = campaignUI.battle, u = b && b.allies[i]; return !!(b && b.active && u && u.alive && u.stunT <= 0 && u.ult >= CAMPAIGN_CFG.ultMax); }
function campaignBeginAim(i){
  if(!campaignUltReady(i)) return false;
  campaignUI.aim = {active:true, hero:i}; GameHooks.emit('onUltimateAim', {heroIndex:i, heroId:campaignUI.battle.allies[i].heroId}); renderCampaignScreen(); return true;
}
function campaignCancelAim(){ if(!campaignUI.aim) return; campaignUI.aim = null; campaignUI.lastPerf = 0; renderCampaignScreen(); }
function campaignCastUlt(i, targetId){
  const b = campaignUI.battle; if(!campaignUltReady(i)) return false;
  const u = b.allies[i], h = getHeroById(u.heroId), ult = h.ult || {};
  const target = b.enemies.find(e => e.alive && e.id === targetId) || campaignFirstAlive(b.enemies);
  if(!target) return false;
  const isSupport = !!ult.healMult && !ult.mult;
  if(isSupport){
    const live = b.allies.filter(a => a.alive);
    live.forEach(a => { const heal = Math.round(u.atk * ult.healMult + a.maxHp * 0.1); a.hp = Math.min(a.maxHp, a.hp + heal); a.shield += Math.round(a.maxHp * (ult.shieldPct || 0)); campaignFx(a, '+' + heal, '#86efac'); });
    if(ult.fx && ult.fx.teamBuff){ b.buffPct = ult.fx.teamBuff.pct || 0.15; b.buffT = ult.fx.teamBuff.t || 5; }
  }else{
    const total = u.atk * (ult.mult || 2) * Math.max(1, ult.hits || 1) * CAMPAIGN_CFG.ultDmgK;
    campaignDealDamage(b, u, target, total);
    if(ult.stun && target.alive) target.stunT = Math.max(target.stunT, ult.stun);
  }
  u.ult = 0; u.castFlash = 0.6; u.atkT = Math.max(u.atkT, 0.4);
  campaignFx(u, '✨ ' + (ult.name || 'Definitiva'), '#fde68a');
  GameHooks.emit('onUltimateCast', {heroIndex:i, heroId:u.heroId, target:target.id, ult:ult.name || null});
  b.log.unshift(`${b.time.toFixed(1)}s · ${u.name} lanzó ${ult.name || 'su definitiva'}`);
  campaignUI.aim = null; campaignUI.lastPerf = 0;
  if(!b.enemies.some(e => e.alive)) campaignFinish(true); else renderCampaignScreen();
  return true;
}
function campaignSetFocus(id){ const b = campaignUI.battle; if(b && b.active) b.focusId = id; }
/* ---- Fin del combate y recompensas ---- */
function campaignFinish(won){
  const b = campaignUI.battle; if(!b || b.finished) return;
  b.active = false; b.finished = true; b.won = !!won; campaignUI.aim = null;
  const C = ensureCampaignState(), n = b.stage, st = campaignStage(n), parts = [];
  if(won){
    const first = n > C.cleared;
    if(first) C.cleared = n;
    C.wins++;
    const gems = Math.round((10 + 2 * n) * (first ? 1 : 0.25));
    walletProgress('campaign', n, gems); parts.push(`+${gems} 💎`);   // R4.4b: el servidor valida el orden y el ritmo y pone el importe (10+2n, ×0.25 si repites)
    const xpWin = Math.round(campaignXpFor(n) * (first ? 1 : HERO_XP_CFG.sweepFrac));
    b.allies.forEach(a => grantHeroXp(a.heroId, xpWin)); parts.push(`+${fmtNum(xpWin)} EXP/héroe`);
    if(st.boss && !C.bossClaimed[n]){
      C.bossClaimed[n] = true;
      const r = addHeroFragments(st.boss.hero, CAMPAIGN_CFG.bossFragments);
      parts.push(`+${CAMPAIGN_CFG.bossFragments} 🧩 fragmentos de ${heroName(st.boss.hero)}${r.unlocked ? ' (¡héroe desbloqueado!)' : ''}`);
      walletClaim('boss:' + n, 50); parts.push('+50 💎 (primer Jefe)');   // R4.4a: el servidor pone el importe; R4.4b: y solo si ya ve esa etapa superada
    }
    if(first) parts.push('¡Camino abierto!');
  }else{
    C.losses++; const xpLoss = Math.max(8, Math.round(campaignXpFor(n) * 0.15)); b.allies.forEach(a => grantHeroXp(a.heroId, xpLoss)); parts.push(`Sin recompensa · +${fmtNum(xpLoss)} EXP de entrenamiento`);
  }
  heroesDirty = true;
  b.rewardSummary = parts.join(' · ');
  addMail(`${won ? '🏆' : '💀'} Informe de Campaña · Etapa ${n}: ${esc(st.name)}`, `${won ? '<b>Victoria.</b>' : '<b>Derrota.</b>'} ${esc(b.rewardSummary)}`, 'informe', 'batalla');
  saveState(); renderHUD(); renderCampaignScreen();
}
function campaignContinue(){
  const b = campaignUI.battle, won = b && b.won;
  campaignUI.battle = null; campaignUI.aim = null; campaignUI.view = 'path'; campaignUI.justAdvanced = !!won;
  if(won && b) GameHooks.emit('onAdventureStepMove', {from:b.stage, to:Math.min(CAMPAIGN_STAGES.length, ensureCampaignState().cleared + 1)});
  renderCampaignScreen();
}
function campaignSurrender(){ campaignFinish(false); }

function exploreThrone(){ const i = throneCycleInfo();
  toast(i.open ? '🔭 Exploración: el Trono está libre y sin guarnición' : `🔭 Trono libre y protegido por el escudo · abre en ${fmtCountdown(i.msLeft)}`); }
let throneUI = {open:false, tab:'home'};
function openThroneScreen(tab){ closeSheet(); throneUI.open = true; throneUI.tab = tab || 'home'; $('#throneScreen').classList.add('open'); renderThroneScreen(); }
function closeThroneScreen(){ throneUI.open = false; $('#throneScreen').classList.remove('open'); }
function throneGo(tab){ throneUI.tab = tab; renderThroneScreen(); }
function renderThroneScreen(){
  if(!throneUI.open) return;
  const th = ensureThroneState(), o = th.occupant, tab = throneUI.tab, cy = throneCycleInfo().cycle;
  const power = x => x.mine ? getTotalPower() : x.power * 1000, box = (h, inner) => `<div class="ts-box"><h3>${h}</h3>${inner}</div>`;
  let body = '';
  if(tab === 'home'){
    body = `<div class="ts-hero"><div class="ts-av ${o ? '' : 'empty'}">${o ? o.avatar : '👤'}</div><div class="ts-name">${o ? esc(o.name) : 'Trono libre'}</div><div class="ts-title">${throneTitle(o)}</div>
      <div class="ts-meta">${o ? `<span>🛡️ ${esc(o.guild)}</span><span>🌐 ${esc(o.server)}</span><span>⚔️ Poder ${fmtNum(power(o))}</span>` : '<span>Nadie ocupa el Trono</span>'}</div></div>
      <div class="ts-grid">${[['titles', '👑', 'Títulos'], ['rewards', '🎁', 'Recompensas'], ['msg', '📯', 'Mensaje'], ['prisoners', '⛓️', 'Prisioneros']].map(([t, i, l]) => `<button type="button" class="ts-card" onclick="throneGo('${t}')"><span>${i}</span>${l}</button>`).join('')}</div>`;
  }else if(tab === 'titles'){
    const row = d => { const key = state.titles[d.id], t = key && holderTile(key);
      return box(`${d.ico} ${d.name}`, `<div class="${d.good ? 'good' : 'bad'}">${d.fx}</div>
        <div style="margin-top:4px">${key ? `Portador: <b>${esc(holderName(key))}</b><br><button type="button" class="ts-coord" data-hk="${key}" onclick="focusTitleHolder('${key}')">${t ? `📍 Fila ${t.r + 1}, Col ${t.c + 1}` : '📍 —'}</button>` : '<i>Sin portador</i>'}</div>
        ${canAssign(d.id) ? `<button type="button" class="ts-act" onclick="assignTitleModal('${d.id}')">${key ? 'Reasignar' : 'Asignar'}</button> ${key ? `<button type="button" class="ts-act" onclick="removeTitle('${d.id}')">Quitar</button>` : ''}` : ''}`); };
    body = `<div class="ts-box">Solo el Rey (R5 del gremio ocupante) y el Regente Supremo asignan o quitan títulos. Toca una coordenada para ir al portador.</div>
      <div class="ts-title">✨ Títulos positivos</div>${TITLES.filter(d => d.good).map(row).join('')}<div class="ts-title">💀 Títulos negativos</div>${TITLES.filter(d => !d.good).map(row).join('')}`;
  }else if(tab === 'rewards'){
    const g = graciaTier(), chestDone = th.rw.chest === cy, gDone = th.rw.gracia === cy;
    body = box('🏆 Cofre del Soberano', `Reclamable por el líder (R5) del gremio ocupante.<br>${rewardText(REWARD_CHEST)}<br><button type="button" class="ts-act" ${isKing() && !chestDone ? '' : 'disabled'} onclick="claimChest()">${chestDone ? 'Reclamado' : 'Reclamar'}</button>`)
      + box('📜 Merced Real (Reparto a 20)', `El líder reparte hasta 20 lotes entre los miembros del gremio.<br>${rewardText(REWARD_LOT)} por lote<br><button type="button" class="ts-act" onclick="throneGo('merced')">Abrir lista de miembros</button>`)
      + box('✨ Gracia del Reino (Todo el Gremio)', `Cualquier miembro del gremio ocupante la reclama sin reparto. Escala con tu Castillo (Nv.${getCastleLv()}).<br>${rewardText(g)}<br><button type="button" class="ts-act" ${isGuildMember() && !gDone ? '' : 'disabled'} onclick="claimGracia()">${gDone ? 'Reclamada' : 'Reclamar'}</button>`)
      + (o ? '' : '<div class="ts-box">El Trono está libre: no hay recompensas que reclamar.</div>');
  }else if(tab === 'merced'){
    const m = mercedState(), n = Object.keys(m.given).length, me = realmPlayerProfile().name;
    body = box('📜 Merced Real', `Lotes repartidos: <b>${n} / 20</b> · ${rewardText(REWARD_LOT)}${isKing() ? '' : '<br><i>Solo el líder (R5) del gremio ocupante puede repartir.</i>'}`)
      + [me, ...MERCED_NAMES].map((nm, i) => `<div class="ts-box" style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span>${i === 0 ? '👑' : '🧑'} ${esc(nm)}${i === 0 ? ' (tú)' : ''}</span>${m.given[i] ? '<b class="good">Entregado ✔</b>' : `<button type="button" class="ts-act" style="margin:0" ${isKing() && n < 20 ? '' : 'disabled'} onclick="giveLot(${i})">Dar lote</button>`}</div>`).join('');
  }else if(tab === 'msg'){
    const mm = th.message, live = mm && gameNow() - mm.ts < 86400000;
    body = !o ? box('📯 Mensaje', '<i>Vacío: el Trono no tiene ocupante.</i>')
      : box('📯 Mensaje del Rey', (live ? `<div style="white-space:pre-wrap">${esc(mm.text)}</div><small>— ${esc(mm.author)}</small>` : '<i>Aún no hay anuncio.</i>')
        + (isKing() ? `<textarea id="kingMsgIn" maxlength="240" placeholder="Escribe tu anuncio al Reino…"></textarea><button type="button" class="ts-act" onclick="confirmKingMessage()">Confirmar anuncio</button>` : '<br><i>Solo el ocupante puede escribir el anuncio.</i>'));
  }else{
    body = box('⛓️ Prisioneros', '<i>No hay prisioneros. Los héroes y comandantes capturados al defender el Trono aparecerán aquí.</i>');
  }
  $('#throneScreen').innerHTML = `<div class="ts-top"><button type="button" class="ts-btn" onclick="${tab === 'home' ? 'closeThroneScreen()' : "throneGo('home')"}">←</button><h1>🏛️ Trono del Soberano</h1><button type="button" class="ts-btn" onclick="throneGo('msg')">📯 Mensaje</button></div><div class="ts-body">${body}</div>`;
}
setInterval(() => { if(throneUI.open && throneUI.tab === 'titles') updateTitleCoords(); }, 1000);   // coordenadas de portadores en tiempo real

function bastionSheetHtml(t){
  const held = state.realm.filter(x => x && x.kind === 'bastion' && x.holder).length, g = state.guild || {};
  const row = (a, b) => `<div class="info-row"><span>${a}</span><b>${b}</b></div>`;
  return `
    <div class="sh-head"><div class="bigico" style="background:#4c1d95">${t.ico}</div>
      <div><h2>${t.name}</h2><p>Bastión secundario · inferior al Trono del Soberano</p></div>
      <button type="button" class="x" onclick="closeSheet()">✕</button></div>
    <div class="info-box">
      ${row('Bonificación de reino', t.bonus)}
      ${row('Controlado por', t.holder ? `${t.holder.guild} [${t.holder.tag}]` : 'Libre')}
      ${row('Bastiones ocupados', `${held} / ${BASTION_DEFS.length}`)}
      ${row('Coordenadas', `Fila ${t.r + 1}, Col ${t.c + 1}`)}
    </div>
    <div class="info-box">Hasta 6 gremios pueden disputar los Bastiones (uno cada uno). Tu gremio: <b>${g.name || 'Sin gremio'}</b>${g.name && g.name !== 'Sin gremio' ? '' : ' — únete a una Alianza para poder disputarlos.'}</div>`;
}



let queuesDrawerOpen = false;
let queuesDrawerTab = 'recinto';

let guideAction = null;

// Mapa deslizable (pan/arrastre)


let activeTechBranch = 'prod';
let techScreenOpen = false;

let selectedTechId = null;

let combatState = {
  tab: 'coliseum',
  selectedHeroId: 'violet',
  pvp: null
};

let coliseumUI = {
  open: false,
  tab: 'squad', // 'squad' | 'rivals' | 'arena' | 'ranking' | 'rewards' | 'history'
  searchQuery: '',
  selectedHistoryId: null,
  battle: null
};

function todayKeyStr(){
  return limaDateKey(gameNow());   // día de juego = día en hora de Perú
}

/* ┌─ GUÍA · Héroes · especialidades, sinergias e historias
   │ QUÉ ES:       Bonos por héroe, aliados/enemigos y capítulos de historia.
   │ ✏️ EDITAR:     Números y textos de cada héroe.
   │ 🔁 REEMPLAZAR: Entradas con los mismos ids de héroe.
   │ ⛔ NO TOCAR:   Los ids de héroe (se guardan en las partidas).
   └────────────────────────────────────────────────────────── */
/* ═══════════════ Especialidades de héroes (ciudad, reino y asaltos) ═══════════════
   Cada héroe que posees aporta sus bonos: valor = base + (max − base) × evolución / maxEvo. Se suman entre héroes. */
function heroSpecValue(spec, evo){ return spec.base + (spec.max - spec.base) * Math.max(0, evo || 0) / CONFIG.maxEvo; }
function heroSpecPctOf(id, type){
  ensureHeroState();
  const h = getHeroById(id), r = state.heroRoster[h.id];
  if(!r || !isHeroOwned(h.id)) return 0;
  if(leaderDisabled(h.id)) return 0;   // Líder capturado o caído: beneficios anulados
  const base = (h.spec || []).reduce((a, s) => a + (s.type === type ? heroSpecValue(s, r.evo) : 0), 0);
  return isLeaderHero(h.id) ? base * LEADER_CFG.specBoost : base;
}
function getHeroSpecPct(type){
  if(!state.heroes || !Array.isArray(state.heroes.unlocked) || !state.heroRoster) return 0;
  let t = 0;
  HEROES.forEach(h => { if(state.heroes.unlocked.includes(h.id)) t += heroSpecPctOf(h.id, type); });
  return t;
}
function trainCostOf(unitCost, qty){ return Math.ceil(unitCost * qty * (1 - Math.min(0.4, getHeroSpecPct('train_cost') / 100))); }
/* Capacidad de Rally (tropas que caben en un rally): ciudades capturables y ciudad principal (Corazón del Dominio) */
const RALLY_BASE = 100, RALLY_PER_CASTLE_LV = 20;
function getRallyCap(kind){ return Math.round((RALLY_BASE + RALLY_PER_CASTLE_LV * getCastleLv()) * (1 + getHeroSpecPct('rally_' + kind) / 100)); }

/* ═══════════════ Aliados (sinergia) y Enemigos (rivalidad) ═══════════════ */
const SYNERGY_ATK = 0.12, SYNERGY_DEF_HP = 0.10, RIVAL_DMG = 0.20;
function countSynergyPairs(ids){
  const set = new Set((ids || []).filter(Boolean));
  let n = 0;
  set.forEach(id => { const a = getHeroById(id).ally; if(a && set.has(a) && id < a) n++; });
  return n;
}
function applySynergy(units){
  units.forEach(u => {
    const ally = getHeroById(u.heroId).ally;
    const mate = ally && units.find(x => x !== u && x.heroId === ally);
    if(!mate) return;
    u.atk = Math.round(u.atk * (1 + SYNERGY_ATK));
    u.def = Math.round(u.def * (1 + SYNERGY_DEF_HP));
    u.maxHp = Math.round(u.maxHp * (1 + SYNERGY_DEF_HP));
    u.hp = u.maxHp;
    u.synergy = mate.name;
  });
}
function applyHeroDamageMods(b, a, t, raw, opts){
  if(a.buffTimer > 0) raw *= 1 + a.buffPct;
  if(a.heroId === 'zanis') raw *= 1 + 0.5 * (1 - a.hp / Math.max(1, a.maxHp));   // Furia del Guerrero
  if(t.markTimer > 0) raw *= 1.12;                                               // Marca del Cazador
  if(a.skillBonus && !opts.basic) raw *= 1 + a.skillBonus;                       // especialidad: daño de habilidades
  const H = getHeroById(a.heroId);
  if(H && H.enemy && H.enemy === t.heroId){                                      // Enemigo asignado: +20% de daño directo
    raw *= 1 + RIVAL_DMG;
    if(!a.rivalFx || b.elapsed - a.rivalFx > 2){ a.rivalFx = Math.max(0.01, b.elapsed); addBattleFloat(b, t.x, t.y - 12, '🔥 Rival +20%', '#fb923c'); }
  }
  return raw;
}
// Efectos únicos de las habilidades (campo fx de cada habilidad)
function applyHeroFx(b, u, sk, foes, friends, target){
  u.pierce = false;
  const fx = sk && sk.fx;
  const tg = u.fxTarget || target;
  u.fxTarget = null;
  if(!fx) return;
  const lowest = [...friends].sort((a, c) => (a.hp / a.maxHp) - (c.hp / c.maxHp))[0];
  if(fx.bleed && tg && tg.hp > 0){ tg.dotTimer = fx.bleed.t; tg.dotDps = Math.max(1, Math.round(u.atk * fx.bleed.dps)); tg.dotAcc = 0; }
  if(fx.execute && tg && tg.hp > 0 && tg.hp <= tg.maxHp * fx.execute.thr){
    dealColiseumDamage(b, u, tg, u.atk * fx.execute.bonus * (sk.mult || 1.5), {crit:true});
    logColiseumEvent(b, `☠️ ${u.name} remata a ${tg.name}`);
  }
  if(fx.mark && tg) tg.markTimer = fx.mark;
  if(fx.markAll) foes.forEach(f => { f.markTimer = fx.markAll; });
  if(fx.selfHealPct){ const h = Math.round(u.maxHp * fx.selfHealPct); u.hp = Math.min(u.maxHp, u.hp + h); u.healingDone += h; addBattleFloat(b, u.x, u.y - 6, `+${h}💚`, '#4ade80'); }
  if(fx.selfShield) u.shield += Math.round(u.maxHp * fx.selfShield);
  if(fx.dr){ u.drTimer = fx.dr.t; u.drPct = fx.dr.pct; }
  if(fx.selfBuff){ u.buffTimer = fx.selfBuff.t; u.buffPct = fx.selfBuff.pct; }
  if(fx.teamBuff) friends.forEach(f => { f.buffTimer = Math.max(f.buffTimer, fx.teamBuff.t); f.buffPct = Math.max(f.buffPct, fx.teamBuff.pct); });
  if(fx.teamEnergy) friends.forEach(f => { f.energy = Math.min(100, f.energy + fx.teamEnergy); });
  if(fx.teamHaste) friends.forEach(f => { f.rageTimer = Math.max(f.rageTimer, fx.teamHaste); });
  if(fx.cleanse && lowest){ lowest.stunTimer = 0; lowest.slowTimer = 0; lowest.weakTimer = 0; lowest.dotTimer = 0; addBattleFloat(b, lowest.x, lowest.y - 10, '✨ Purificado', '#a7f3d0'); }
  if(fx.chain && tg){
    const second = foes.find(f => f !== tg && f.hp > 0);
    if(second) dealColiseumDamage(b, u, second, u.atk * (sk.mult || 1) * fx.chain);
  }
  if(fx.weakAoe) foes.filter(f => Math.hypot((f.x - u.x) * 3.4, (f.y - u.y) * 2.2) < 95).forEach(f => { f.weakTimer = Math.max(f.weakTimer, fx.weakAoe); });
  if(fx.magicGain) u.magicBonus = Math.min(0.4, u.magicBonus + fx.magicGain);
}

/* ═══════════════ Historias: 5 capítulos por héroe (★1 … ★5) con recompensa de Diamantes ═══════════════ */
function heroChapterUnlocked(id, k){ ensureHeroState(); return isHeroOwned(id) && (state.heroRoster[id].evo || 0) >= k + 1; }
function claimHeroStory(id, k){
  ensureHeroState();
  const r = state.heroRoster[id];
  if(!heroChapterUnlocked(id, k)) return toast(`🔒 Alcanza ★${k + 1} para desbloquear este capítulo`);
  if(r.story[k]) return toast('✅ Capítulo ya reclamado');
  r.story[k] = true;
  walletClaim('story:' + id + ':' + k, HERO_STORY_GEMS[k]);   // R4.4a: el servidor pone el importe
  saveState(); renderHUD(); refreshHeroModal();
  toast(`📖 ${heroName(id)} · Capítulo ${k + 1}: +${HERO_STORY_GEMS[k]} 💎`);
}

/* ═══════════════ Migración de héroes antiguos al nuevo elenco ═══════════════ */
function migrateLegacyHeroes(){
  if(state.heroVer === 2) return;
  state.heroVer = 2;
  const valid = id => HEROES.some(h => h.id === id);
  const M = id => HERO_LEGACY_MAP[id] || id;
  if(state.heroRoster && typeof state.heroRoster === 'object'){
    Object.keys(state.heroRoster).forEach(old => {
      const nw = HERO_LEGACY_MAP[old]; if(!nw) return;
      const o = state.heroRoster[old] || {}, n = state.heroRoster[nw] || (state.heroRoster[nw] = {});
      if((o.lv || 1) > (n.lv || 1)){ n.lv = o.lv; n.xp = o.xp || 0; }
      n.evo = Math.max(n.evo || 0, o.evo || 0);
      n.frags = Math.max(n.frags || 0, o.frags || 0);
    });
    Object.keys(state.heroRoster).forEach(k => { if(!valid(k)) delete state.heroRoster[k]; });
  }
  if(state.heroes && Array.isArray(state.heroes.unlocked)){
    state.heroes.unlocked = state.heroes.unlocked.map(M).filter((id, i, a) => valid(id) && a.indexOf(id) === i);
    const asg = state.heroes.assigned || {};
    const def = {infantry:'thane', cavalry:'nakroth', artillery:'violet', siege:'aya'};
    Object.keys(def).forEach(c => { asg[c] = valid(M(asg[c])) ? M(asg[c]) : def[c]; });
    state.heroes.assigned = asg;
  }
  if(Array.isArray(state.wallHeroes)) state.wallHeroes = state.wallHeroes.map(M).filter((id, i, a) => valid(id) && a.indexOf(id) === i);
}
function migrateColiseumHeroes(col){
  if(col.heroVer === 2) return;
  col.heroVer = 2;
  const valid = id => HEROES.some(h => h.id === id);
  col.squad = col.squad.map(id => { const n = id && (HERO_LEGACY_MAP[id] || id); return n && valid(n) ? n : null; }).map((id, i, a) => (id && a.indexOf(id) === i) ? id : null);
  (col.bots || []).forEach(bt => {   // los rivales usan los 12 héroes nuevos (misma cantidad por puesto)
    const size = (bt.squad && bt.squad.length) || 1, rot = (bt.rank || 1) % HEROES.length;
    bt.squad = HEROES.slice(rot).concat(HEROES.slice(0, rot)).slice(0, size).map(h => h.id);
  });
  col.rivals = [];   // se regeneran con los nuevos escuadrones
}

function ensureHeroState(){
  if(!state.heroRoster || typeof state.heroRoster !== 'object') state.heroRoster = {};
  migrateLegacyHeroes();
  HEROES.forEach(h => {
    const r = state.heroRoster[h.id] || (state.heroRoster[h.id] = {});
    r.lv = Math.max(1, Number(r.lv) || 1);
    r.xp = Math.max(0, Number(r.xp) || 0);
    r.evo = Math.max(0, Math.min(CONFIG.maxEvo, Number(r.evo) || 0));
    r.frags = Math.max(0, Math.min(CONFIG.maxFragments, Number(r.frags) || 0));
    if(!Array.isArray(r.story)) r.story = [false, false, false, false, false];
    r.story = [0, 1, 2, 3, 4].map(k => !!r.story[k]);
  });
  if(!state.heroes || !Array.isArray(state.heroes.unlocked)){
    state.heroes = {
      unlocked: HEROES.filter(h => CONFIG.initialHeroes.includes(h.id)).map(h => h.id),
      assigned: {infantry:'thane', cavalry:'nakroth', artillery:'violet', siege:'aya'}
    };
  }
}

function ensureColiseumState(){
  ensureHeroState();
  const today = todayKeyStr();
  if(!state.coliseum || typeof state.coliseum !== 'object'){
    state.coliseum = {
      playerName: ensurePlayerState().name,
      rank: 1000,
      score: 1000,
      squad: [null, null, null, null, null], // Empieza completamente vacío
      dailyAttemptsLeft: 5,
      dailyDate: today,
      dailyRewardClaimedDate: '',
      bots: buildColiseumBots(),
      rivals: [],
      history: []
    };
  }
  const col = state.coliseum;
  if(!Array.isArray(col.squad) || col.squad.length !== 5){
    const prev = Array.isArray(col.squad) ? col.squad : [];
    col.squad = [prev[0]||null, prev[1]||null, prev[2]||null, prev[3]||null, prev[4]||null];
  }
  if(!Array.isArray(col.bots) || col.bots.length < 999){
    col.bots = buildColiseumBots();
  }
  migrateColiseumHeroes(col);
  if(col.botsVer !== 2){ col.bots.forEach(b => { if(b && b.isBot){ const sc = botScaling(b.rank); b.heroLv = sc.heroLv; b.heroEvo = sc.heroEvo; } }); col.botsVer = 2; }
  if(!Array.isArray(col.pending)) col.pending = [];
  if(col.dailyDate !== today){
    if(col.dailyDate && !col.pending.some(x => x.day === col.dailyDate)) col.pending.push({day:col.dailyDate, rank:col.rank, gems:getDailyRewardForRank(col.rank).gems});
    col.pending = col.pending.slice(-7);
    col.dailyDate = today;
    col.dailyAttemptsLeft = 5;
  }
  if(!Array.isArray(col.history)) col.history = [];
  if(!Array.isArray(col.rivals) || col.rivals.length === 0){
    refreshColiseumRivals(true);
  }
  return col;
}

/* ╔══════════════════════════════════════════════════════════════════════╗
   ║ SECCIÓN 5 · REGLAS / LÓGICA (mecánicas del juego)
   ╚══════════════════════════════════════════════════════════════════════╝
   QUÉ ES:        Producción, costes, tiempos de construcción, cola de tropas, misiones, héroes, invocación, Coliseo, Aventura, tutorial, PvP. Aquí NO hay textos de nombres: se leen del catálogo por id (bldName(), itemName(), resName()…).
   ✏️ EDITAR:      Los números de balance están en CONFIG / catálogos; aquí solo toca editar si quieres cambiar la fórmula.
   🔁 REEMPLAZAR:  Una función puede reemplazarse por otra con el mismo nombre y parámetros.
   ↕️ MOVER:       Las funciones pueden cambiar de orden libremente dentro de la sección (se elevan al cargar). Debe ir después de Estado y antes de Render/Controles.
   NO TOCAR:      Nombres y parámetros de funciones (los llaman render, controles y map.js) ni las funciones envueltas `X = function`.
   ──────────────────────────────────────────────────────────────────────── */

function limaParts(ms){
  const o = {};
  _limaFmt.formatToParts(new Date(ms)).forEach(x => { if(x.type !== 'literal') o[x.type] = x.value; });
  return {y: +o.year, mo: +o.month, d: +o.day, h: (+o.hour) % 24, mi: +o.minute, s: +o.second};
}
function limaDateKey(ms){
  const p = limaParts(ms);
  return `${p.y}-${String(p.mo).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}
function limaSecondsToMidnight(){
  const p = limaParts(gameNow());
  return 86400 - (p.h * 3600 + p.mi * 60 + p.s);
}

/* ---------- Héroes: propiedad, nivel máximo, fragmentos y evolución ---------- */
function isHeroOwned(id){ ensureHeroState(); return hasBuiltType('soulforge') && state.heroes.unlocked.includes(id); }
function ownedHeroes(){ return HEROES.filter(h => isHeroOwned(h.id)); }
function heroLvCap(){
  const c = getCastleLv();
  if(c < CONFIG.forgeCastle) return 1;
  return Math.min(CONFIG.heroMaxLv, 10 + Math.round((c - CONFIG.forgeCastle) * 50 / (CONFIG.maxCastleLv - CONFIG.forgeCastle)));   // Nv10 en Castillo 6 -> Nv60 en Castillo 25
}

function addHeroFragments(id, qty){
  ensureHeroState();
  const r = state.heroRoster[id];
  const before = r.frags;
  r.frags = Math.min(CONFIG.maxFragments, r.frags + qty);
  let unlocked = false;
  if(!isHeroOwned(id) && r.frags >= CONFIG.heroUnlockFrags){
    state.heroes.unlocked.push(id);
    unlocked = true;
  }
  return {added: r.frags - before, unlocked};
}

function evolveHero(id){
  ensureHeroState();
  const r = state.heroRoster[id];
  if(!isHeroOwned(id)) return toast('🔒 Aún no tienes este héroe');
  if(r.evo >= CONFIG.maxEvo) return toast('⭐ Evolución máxima alcanzada');
  const cost = CONFIG.evoCost[r.evo];
  if(r.frags < cost) return toast(`🧩 Faltan ${cost - r.frags} fragmentos para la Evo ${r.evo + 1}`);
  r.frags -= cost;
  r.evo++;
  saveState();
  heroesDirty = true;
  toast(`⭐ ${heroName(id)} evolucionó a ★${r.evo}`);
  renderHeroModal();
  renderHUD();
}

function summonLabels(){
  const s = ensureSummonState(), L = CONFIG.summon.leva, R = CONFIG.summon.royal, now = gameNow();
  const o = {};
  const left = L.freePerDay - s.levaFree;
  if(left <= 0){
    o.levaFree = false;
    o.levaStatus = `🎁 Gratis agotado · reinicia en ${fmtHMS(limaSecondsToMidnight())} (00:00 Perú)`;
  }else if(now < s.nextLevaAt){
    o.levaFree = false;
    o.levaStatus = `⏱ Próximo gratis en ${fmtHMS((s.nextLevaAt - now) / 1000)} · quedan ${left}/${L.freePerDay}`;
  }else{
    o.levaFree = true;
    o.levaStatus = `🎁 Giro gratis disponible · quedan ${left}/${L.freePerDay} hoy`;
  }
  o.leva1 = o.levaFree ? '🎁 1 giro · GRATIS' : `1 giro · ${L.cost1} ${itemArt(L.item)}`;
  o.leva10 = `10 giros · ${L.cost10} ${itemArt(L.item)}`;
  if(s.royalFree >= R.freePerDay){
    o.royalFree = false;
    o.royalStatus = `🎁 Gratis agotado · reinicia en ${fmtHMS(limaSecondsToMidnight())} (00:00 Perú)`;
  }else{
    o.royalFree = true;
    o.royalStatus = '🎁 Giro gratis disponible hoy';
  }
  o.royal1 = o.royalFree ? '🎁 1 giro · GRATIS' : `1 giro · ${R.cost1} ${itemArt(R.item)}`;
  o.royal10 = `10 giros · ${R.cost10} ${itemArt(R.item)}`;
  o.pity = `SSR garantizado en: ${s.pity}/${R.pityMax}`;
  return o;
}
function goBuySummonItems(){
  closeSummonScreen();
  openSheet('summon_shop');
}

function weightedPick(list){
  let t = list.reduce((a, x) => a + x.w, 0), r = Math.random() * t;
  for(const x of list){ if((r -= x.w) < 0) return x; }
  return list[list.length - 1];
}
function heroPool(rars){
  const p = HEROES.filter(h => rars.includes(h.rarity));
  return p.length ? p : HEROES;
}

function pullOne(kind, ten){
  const C = CONFIG.summon[kind], s = state.summon;
  let ssr = false;
  if(kind === 'royal'){
    s.pity++;
    if(s.pity >= C.pityMax) ssr = true;
    else if(Math.random() < (ten ? C.ssrChance10 : C.ssrChance1)) ssr = true;
    if(ssr) s.pity = 0;
  }
  let hero, qty;
  if(ssr){
    const pool = heroPool(C.ssrRarities);
    hero = pool[Math.floor(Math.random() * pool.length)];
    qty = C.ssrFrags;
  }else{
    const pool = heroPool(C.rarities);
    hero = pool[Math.floor(Math.random() * pool.length)];
    qty = weightedPick(ten ? C.qty10 : C.qty1).q;
  }
  const res = addHeroFragments(hero.id, qty);
  return {id: hero.id, qty, ssr, unlocked: res.unlocked};
}

function doPull(kind, n){
  const s = ensureSummonState(), C = CONFIG.summon[kind], now = gameNow();
  let free = false, cost = 0;
  if(n === 1){
    free = kind === 'leva' ? (s.levaFree < C.freePerDay && now >= s.nextLevaAt) : (s.royalFree < C.freePerDay);
    if(!free) cost = C.cost1;
  }else cost = C.cost10;
  if(cost > 0 && (state.items[C.item] || 0) < cost){
    toast(`⚠️ Te faltan ${itemName(C.item)}. Toca "+" para comprar con 💎`);
    return;
  }
  if(free){
    if(kind === 'leva'){ s.levaFree++; s.nextLevaAt = now + C.freeCooldownSec * 1000; }
    else s.royalFree++;
  }else state.items[C.item] -= cost;
  const results = [];
  for(let i = 0; i < n; i++) results.push(pullOne(kind, n === 10));
  saveState();
  heroesDirty = true;
  renderSummonScreen();
  renderHUD();
  showSummonResults(kind, results);
}

async function buyShopItem(item, qty, gems){
  ensureSummonState();
  if((state.gems || 0) < gems){ toast('⚠️ No tienes suficientes 💎'); return; }
  if(!(await walletSpend(gems, 'shop_item'))) return;
  state.items[item] = (state.items[item] || 0) + qty;
  saveState();
  toast(`✅ +${qty} ${itemName(item)}`);
  renderHUD();
}

/* ┌─ GUÍA · Tutorial
   │ QUÉ ES:       Pasos guiados, omitir/continuar y reproducir de nuevo.
   │ ✏️ EDITAR:     Textos y pasos en el catálogo de tutorial.
   │ 🔁 REEMPLAZAR: tutStart/tutSkip/replayTutorial por versiones equivalentes.
   │ ⛔ NO TOCAR:   El acceso «Ayuda» del menú Más (replayTutorial) y state.tutorial.
   └────────────────────────────────────────────────────────── */
/* ---------- Tutorial ---------- */
function isTutLocked(){ return !!(state && state.tutorial && state.tutorial.active); }
function tutStepDef(){ return CONFIG.tutorial.steps[state.tutorial.step]; }
function tutTargetIdx(){
  if(!isTutLocked()) return -1;
  const st = tutStepDef();
  if(!st) return -1;
  if(st.kind === 'build') return state.grid.findIndex(c => c && c.kind === 'plot' && c.slot === st.bld && !c.bld);
  if(st.kind === 'castle') return state.grid.findIndex(c => c && c.bld === 'castle');
  return -1;
}
function tutNext(){
  const t = state.tutorial, st = tutStepDef();
  if(!t || !t.active || t.phase !== 'dialog') return;
  if(t.msg < st.msgs.length - 1){ t.msg++; }
  else if(st.kind === 'intro'){
    t.step++; t.msg = 0; t.phase = 'dialog';
    if(t.step >= CONFIG.tutorial.steps.length) t.active = false;
  }
  else{ t.phase = 'wait'; }
  saveState();
  renderTutorial(); tutMark();
}
function tutCheck(){
  const t = state.tutorial;
  if(!t || !t.active || t.phase !== 'wait') return;
  const st = tutStepDef();
  const ok = st.kind === 'build' ? hasBuiltType(st.bld) : getCastleLv() >= st.toLv;
  if(ok){ t.phase = 'claim'; saveState(); renderTutorial(); tutMark(); }
}
function tutClaim(){
  const t = state.tutorial, st = tutStepDef();
  if(!t || !t.active || t.phase !== 'claim') return;
  if(st.reward) resEarn(st.reward, 'quest_reward', 'tut:' + t.step);   // R4.3b: el servidor valida la recompensa
  if(st.gems) walletClaim('tut:' + t.step, st.gems);   // R4.4a: el servidor pone el importe
  toast('🎁 Recompensa reclamada');
  t.step++; t.msg = 0; t.phase = 'dialog';
  if(t.step >= CONFIG.tutorial.steps.length){ t.active = false; }
  saveState();
  renderTutorial(); renderMap(); renderHUD();
}
function tutSkip(){
  const t = state.tutorial;
  if(!t || !t.active) return;
  if(!window.confirm('¿Quieres terminar el tutorial ahora? Podrás seguir jugando, pero no recibirás las recompensas de las lecciones que falten.')) return;
  t.active = false; t.step = CONFIG.tutorial.steps.length; t.msg = 0; t.phase = 'dialog';
  saveState(); renderTutorial(); renderMap(); renderHUD();
}
function replayTutorial(){
  if(state.tutorial && state.tutorial.active){ renderTutorial(); return; }
  if(!window.confirm('¿Quieres volver a empezar el tutorial? No se borrará tu progreso ni tus edificios.')) return;
  state.tutorial = {active:true, step:0, phase:'dialog', msg:0};
  saveState(); renderTutorial(); renderMap(); renderHUD();
}

function advEnemies(level){
  const n = CONFIG.adventure.enemyCounts[level - 1] || 1;
  const t = (level - 1) / (CONFIG.adventure.levels - 1);
  const ids = [];
  for(let i = 0; i < n; i++) ids.push(CONFIG.adventure.enemyOrder[(level - 1 + i) % CONFIG.adventure.enemyOrder.length]);
  return {ids, lv: Math.max(1, Math.round(1 + t * (CONFIG.heroMaxLv - 1))), evo: Math.round(t * CONFIG.maxEvo)};
}
function advOpenLevel(lv){
  const A = ensureAdventureState();
  if(lv > A.cleared + 1){ toast('🔒 Supera el nivel anterior'); return; }
  adventureUI.level = lv; adventureUI.picked = []; adventureUI.view = 'prep';
  renderAdventureScreen();
}
function advTogglePick(id){
  const p = adventureUI.picked, i = p.indexOf(id);
  if(i >= 0) p.splice(i, 1);
  else if(p.length < CONFIG.adventure.maxHeroes) p.push(id);
  else toast(`Máximo ${CONFIG.adventure.maxHeroes} héroes`);
  renderAdventureScreen();
}
function advStart(){
  const U = adventureUI;
  if(!U.picked.length){ toast('⚠️ Elige al menos 1 héroe'); return; }
  const possible = Math.min(CONFIG.adventure.maxHeroes, ownedHeroes().length);
  if(U.picked.length < possible){
    showModal(`<div style="text-align:center"><div style="font-size:15px;font-weight:900">Aún puedes añadir más héroes</div>
      <div style="font-size:12.5px;color:var(--mute);margin:6px 0 10px">Llevas ${U.picked.length}/${possible} héroes disponibles.</div>
      <div style="display:flex;gap:8px"><button type="button" class="btn" onclick="closeInfoModal()">Añadir más</button><button type="button" class="btn gold" onclick="closeInfoModal();advLaunch()">Iniciar igual</button></div></div>`);
    return;
  }
  advLaunch();
}
function advLaunch(){
  const U = adventureUI, e = advEnemies(U.level);
  coliseumUI.battle = {
    mode: 'adventure', advLevel: U.level, active: true, finished: false, won: null, elapsed: 0,
    maxDuration: CONFIG.adventure.maxDuration, rivalRank: 0, rivalName: `Aventura ${U.level}`, rivalIsBot: true, rivalAvatar: '🗺️',
    units: [...spawnBattleSide(U.picked, 'ally', null), ...spawnBattleSide(e.ids, 'enemy', e.lv, e.evo)],
    floats: [], banner: `⚔️ ¡Aventura · Nivel ${U.level}!`, events: [`0.0s · Inicio de Aventura ${U.level}`], rewardSummary: ''
  };
  U.view = 'battle';
  renderAdventureScreen();
}
function finishAdventureBattle(won){
  const b = coliseumUI.battle;
  if(!b) return;
  b.active = false; b.finished = true; b.won = !!won;
  const A = ensureAdventureState(), C = CONFIG.adventure, lv = b.advLevel;
  const allies = b.units.filter(u => u.side === 'ally');
  if(won){
    const first = lv > A.cleared;
    if(first) A.cleared = lv;
    const gems = C.gemsPerLevel * lv * (first ? 1 : 0.25) | 0, tomes = Math.max(1, Math.round(C.tomesPerLevel * lv * (first ? 1 : 0.25)));
    ensureSummonState();
    walletProgress('tower', lv, gems);   // R4.4b: el servidor valida el orden y el ritmo y pone el importe (20·nivel, ×0.25 si repites)
    state.items.valor_tome = (state.items.valor_tome || 0) + tomes;
    const hid = allies[Math.floor(Math.random() * allies.length)].heroId, fq = 1 + Math.floor(lv / 3);
    addHeroFragments(hid, fq);
    allies.forEach(a => grantHeroXp(a.heroId, 30));
    b.rewardSummary = `+${gems} 💎 · +${tomes} ${itemName('valor_tome')} · +${fq} ${itemName('evo_fragment')} de ${heroName(hid)}${first ? ' · ¡Nivel superado!' : ''}`;
  }else{
    allies.forEach(a => grantHeroXp(a.heroId, 10));
    b.rewardSummary = 'Sin recompensa · +10 XP de entrenamiento';
  }
  heroesDirty = true;
  addMail(`${won ? '🏆' : '💀'} Informe de Aventura · Nivel ${lv}`, `${won ? '<b>Victoria.</b>' : '<b>Derrota.</b>'} ${esc(b.rewardSummary)}`, 'informe', 'batalla');
  saveState(); renderHUD(); renderAdventureScreen();
}
function checkMilestones(){
  if(!state || !state.grid || isTutLocked() || document.getElementById('infoModal').classList.contains('open')) return;
  if(!Array.isArray(state.milestonesSeen)) state.milestonesSeen = [];
  const c = getCastleLv();
  const reached = CONFIG.milestones.filter(m => c >= m && !state.milestonesSeen.includes(m));
  if(!reached.length) return;
  const m = reached[reached.length - 1];
  state.milestonesSeen.push(...reached);
  saveState();
  const list = (CONFIG.castleUnlocks[m] || []).map(u => `<li>${u.b ? bldArt(u.b) + ' ' + bldName(u.b) : u.t}</li>`).join('');
  showModal(`<div style="text-align:center"><div style="font-size:46px">🏆</div>
    <div style="font-size:19px;font-weight:900;color:var(--gold)">¡Felicidades!</div>
    <div style="font-size:14px;font-weight:800;margin:4px 0 8px">${bldName('castle')} Nv. ${m}</div>
    <ul style="text-align:left;font-size:13px;line-height:1.5;margin:0 0 10px 18px;padding:0">${list}</ul>
    <button type="button" class="btn gold" onclick="closeInfoModal()">¡Continuar!</button></div>`);
}
function isColiseumBuilt(){
  return state.grid.some(c => c && c.bld === 'coliseum' && (c.lv || 0) > 0);
}

// Poder de los bots según su puesto: el Top 3 lo tiene todo al máximo (nivel y evolución)
function botScaling(rank){
  if(rank <= 3) return {heroLv: CONFIG.heroMaxLv, heroEvo: CONFIG.maxEvo};
  const t = Math.max(0, Math.min(1, (1000 - rank) / 1000));
  return {
    heroLv: Math.max(1, Math.round(1 + t * (CONFIG.heroMaxLv - 12))),
    heroEvo: Math.round(t * (CONFIG.maxEvo - 1))
  };
}
// 10 tropas de cada tipo al inicio; +10 por cada nivel de tropa (T2, T3, T4, T5) que desbloqueas
function getDailyTrainTarget(){
  const t = state.tech || {};
  const tiers = 1 + (t.tier2Unlock > 0 ? 1 : 0) + (t.tier3Unlock > 0 ? 1 : 0) + (t.tier4Unlock > 0 ? 1 : 0) + (t.tier5Unlock > 0 ? 1 : 0);
  return 10 * tiers;
}
function isQuestVisible(q){
  if(q.type === 'gather' && !isRealmUnlocked()) return false;   // recolectar en el Mapa Reino exige tenerlo desbloqueado
  return !q.needCastle || getCastleLv() >= q.needCastle;
}


function isResourceProducer(bldId){
  return ['farm','sawmill','quarry','mint'].includes(bldId);
}

function isBarracksBuilding(bldId){
  return ['barracks_inf','barracks_cav','barracks_art','barracks_siege'].includes(bldId);
}

function countResourceProducers(){
  let n = 0;
  state.grid.forEach(c => {
    if(c && isResourceProducer(c.bld) && (c.lv || 0) > 0) n++;
  });
  state.buildQueues.forEach(q => {
    if(q && isResourceProducer(q.bld) && q.targetLv === 1) n++;
  });
  return n;
}

function countBuildingsOfType(bldId){
  let n = 0;
  state.grid.forEach(c => {
    if(c && c.bld === bldId && (c.lv || 0) > 0) n++;
  });
  state.buildQueues.forEach(q => {
    if(q && q.bld === bldId && q.targetLv === 1) n++;
  });
  return n;
}

function getWarHallLv(){
  let best = 0;
  state.grid.forEach(x => {
    if(x && x.bld === 'warhall' && (x.lv || 0) > best) best = x.lv;
  });
  return best;
}

function getWarHallRows(){
  const lv = getWarHallLv();
  if(lv <= 0) return 0;
  if(lv >= 15) return 4;
  if(lv >= 10) return 3;
  if(lv >= 5) return 2;
  return 1;
}

function getTreasuryLv(){
  let best = 0;
  state.grid.forEach(x => {
    if(x && x.bld === 'treasury' && (x.lv || 0) > best) best = x.lv;
  });
  return best;
}

function getTreasuryMaxDeposit(){
  const lv = getTreasuryLv();
  if(lv <= 0) return 0;
  return 1000 + (lv - 1) * 1500;
}

function getSpecialItemCost(bldId, targetLv){
  if(bldId === 'warhall') return 5 * Math.pow(2, Math.max(0, targetLv - 1));
  if(bldId === 'treasury') return 5 * Math.pow(2, Math.max(0, targetLv - 1));
  return 0;
}

/* ---------- Reloj de juego (acelerable desde Admin) ---------- */
function gameNow(){ return Date.now() + (state.clockOffsetMs || 0); }

/* ---------- Reglas de generadores y cuarteles ---------- */
function getProducersAllowed(){
  return getCastleLv() >= PRODUCERS_SECOND_CASTLE_LV ? PRODUCERS_PER_TYPE_LATE : PRODUCERS_PER_TYPE_EARLY;
}
function getBarracksAllowed(){
  const lv = getCastleLv();
  if(lv < BARRACKS_UNLOCK_CASTLE) return 0;
  return Math.min(MAX_BARRACKS_PER_TYPE, 1 + Math.floor((lv - BARRACKS_UNLOCK_CASTLE) / 2));   // Nv8:1, 10:2, 12:3, 14:4, 16:5
}
// Un solo criterio de desbloqueo de tier: acepta tierNUnlock y army_tN (nombres antiguos)
function isTierUnlocked(n){ const t = (state && state.tech) || {}; return n <= 1 || (Number(t['tier' + n + 'Unlock']) || 0) > 0 || (Number(t['army_t' + n]) || 0) > 0; }
function troopCategory(troopId){ return String(troopId).replace(/\d+$/, ''); }
function getBarracksLvForType(cat){
  const bid = TROOP_TYPE_INFO[cat] && TROOP_TYPE_INFO[cat].bld;
  let best = 0;
  state.grid.forEach(c => { if(c && c.bld === bid && (c.lv || 0) > best) best = c.lv; });
  return best;
}
function getTrainBatchSize(cat){
  return TROOPS_PER_BARRACKS_LV * Math.max(1, getBarracksLvForType(cat)) + Math.max(0, Number(state.tech?.log_cap || 0));
}

/* ---------- Poder ---------- */
/* ---------- Muralla y héroes defensores ---------- */
function getWallLv(){
  const c = state.grid.find(x => x && x.bld === 'wall' && (x.lv || 0) > 0);
  return c ? (c.lv || CONFIG.wallCastle) : 0;
}
// Cupos de héroes defensores según el nivel de la Muralla (Nv.6 = 1 solo héroe)
function getWallSlots(lv = getWallLv()){
  let n = 0;
  CONFIG.wallHeroSlots.forEach(t => { if(lv >= t.lv) n = t.n; });
  return n;
}
function getNextWallSlotInfo(){
  const lv = getWallLv();
  return CONFIG.wallHeroSlots.find(t => t.lv > lv) || null;
}
function getWallHeroes(){
  if(!Array.isArray(state.wallHeroes)) state.wallHeroes = [];
  const legacyMap = HERO_LEGACY_MAP;
  state.wallHeroes = state.wallHeroes.map(id => legacyMap[id] || id).filter((id, i, a) => HEROES.some(h => h.id === id) && a.indexOf(id) === i).slice(0, getWallSlots());
  return state.wallHeroes;
}
function getWallDefense(){
  const lv = getWallLv();
  if(lv <= 0) return 0;
  let d = lv * 120;
  getWallHeroes().forEach(id => {
    const h = getHeroStats(id);
    d += Math.round((h.atk + h.def) * lv * 0.5 + h.hp * 0.1);
  });
  return d;
}

/* ┌─ BLOQUE 3 · SISTEMA DE PODER ───────────────────────────────────────────
   │ Edificios: CADA nivel aporta poder propio (bldBase + bldPow·nivel^1.5) × peso del edificio, acumulado.
   │ Tropas: cantidad × TROOP_POWER_BY_TIER[tier]. Héroes: stats (nivel/evolución) + estrellas + fragmentos + historia.
   │ Investigaciones: cada nivel de cada nodo. Aventura: cada nivel superado.
   │ CALIBRACIÓN: el «perfil de referencia» de refProfile(lv) con Castillo Nv.10 ≈ 1.000.000 (powerDebug.table() lo imprime).
   └────────────────────────────────────────────────────────── */
const POWER_CFG = {
  kBld:1.2, kTroop:1.17, kHero:3.6, kRes:1.15, kAdv:1.1,
  bldBase:240, bldPow:70,
  bldW:{castle:3.2, techlab:1.5, barracks:1.25, farm:.85, sawmill:.85, quarry:.85, mint:.85, storage:.7, wall:1.1, treasury:1.0, warhall:1.4, soulforge:1.6, coliseum:1.6, prison:1.4},
  heroAtk:2.2, heroDef:1.8, heroHp:.16, heroEvoMul:.10, heroEvoFlat:600, heroFrag:4, heroStory:1200,
  resBase:1700, resStep:300, resMil:1.5,
  advBase:4000, advStep:900
};
const pwSafe = v => (Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
function bldWeight(id){ const W = POWER_CFG.bldW; return typeof isBarracksBuilding === 'function' && isBarracksBuilding(id) ? W.barracks : (W[id] || 1); }
function bldCumPower(id, lv){   // poder acumulado de un edificio al nivel lv (cada nivel suma, nunca 0)
  lv = Math.max(0, Math.floor(Number(lv) || 0)); let p = 0; const w = bldWeight(id);
  for(let k = 1; k <= lv; k++) p += w * (POWER_CFG.bldBase + POWER_CFG.bldPow * Math.pow(k, 1.5));
  return pwSafe(p * POWER_CFG.kBld);
}
function getBuildingsPower(){
  let p = 0;
  (state.grid || []).forEach(c => { if(c && c.bld && (c.lv || 0) > 0) p += bldCumPower(c.bld, c.lv); });
  return pwSafe(p);
}
function getTroopsPower(){
  return pwSafe(TROOPS.reduce((a, t) => a + (Number(state.troops && state.troops[t.id]) || 0) * (TROOP_POWER_BY_TIER[t.tier] || 0), 0) * POWER_CFG.kTroop);
}
function heroPowerOf(id, lv, evo, frags, stories){
  const s = getHeroStats(id, lv, evo), C = POWER_CFG;
  const base = (Number(s.atk) || 0) * C.heroAtk + (Number(s.def) || 0) * C.heroDef + (Number(s.hp) || 0) * C.heroHp;
  const e = Number(s.evo) || 0;
  return pwSafe((base * (1 + C.heroEvoMul * e) + e * C.heroEvoFlat + (frags || 0) * C.heroFrag + (stories || 0) * C.heroStory) * C.kHero);
}
function getHeroesPower(){
  ensureHeroState();
  let p = 0, best = null, bestP = -1;
  ((state.heroes && state.heroes.unlocked) || []).forEach(id => {
    if(!HEROES.some(h => h.id === id)) return;
    const r = state.heroRoster[id] || {}, hp = heroPowerOf(id, null, null, r.frags, (r.story || []).filter(Boolean).length);
    p += hp; if(hp > bestP){ bestP = hp; best = id; }
  });
  getHeroesPower.best = best;
  return pwSafe(p);
}
function researchCum(k, mil){ let p = 0; for(let i = 1; i <= k; i++) p += POWER_CFG.resBase + POWER_CFG.resStep * i; return p * (mil ? POWER_CFG.resMil : 1) * POWER_CFG.kRes; }
function getResearchPower(){
  let p = 0; const t = state.tech || {};
  BRANCH_NODES.forEach(n => { p += researchCum(Math.max(0, Math.min(n.maxLv || 0, Number(t[n.id]) || 0)), !!n.mil); });
  return pwSafe(p);
}
function advCum(c){ let p = 0; for(let i = 1; i <= c; i++) p += POWER_CFG.advBase + POWER_CFG.advStep * i; return pwSafe(p * POWER_CFG.kAdv); }
function getAdventurePower(){ return advCum(ensureAdventureState().cleared); }
function getPowerBreakdown(){
  const b = {buildings:getBuildingsPower(), troops:getTroopsPower(), heroes:getHeroesPower(), research:getResearchPower(), adventure:getAdventurePower()};
  b.total = pwSafe(b.buildings + b.troops + b.heroes + b.research + b.adventure);
  b.mainHero = getHeroesPower.best;
  return b;
}
function getTotalPower(){ return getPowerBreakdown().total; }

/* Perfil de referencia por nivel de Castillo: sirve para calibrar y para el poder de los castillos NPC del mapa */
function refProfile(lv){
  lv = Math.max(1, Math.min(CONFIG.maxCastleLv, Math.round(lv || 1)));
  const lo = d => Math.max(1, lv - d), two = lv >= 4 ? 2 : 1;
  let bl = bldCumPower('castle', lv);
  ['farm', 'sawmill', 'quarry', 'mint'].forEach(id => { bl += two * bldCumPower(id, lo(1)); });
  bl += bldCumPower('storage', lo(1));
  if(lv >= CONFIG.researchCastle) bl += bldCumPower('techlab', lo(2));
  if(lv >= CONFIG.wallCastle) bl += bldCumPower('wall', lo(3)) + bldCumPower('soulforge', 1);
  if(lv >= 8) bl += bldCumPower('treasury', lo(3));
  if(lv >= BARRACKS_UNLOCK_CASTLE) bl += 4 * Math.min(MAX_BARRACKS_PER_TYPE, 1 + Math.floor((lv - BARRACKS_UNLOCK_CASTLE) / 2)) * bldCumPower('barracks_inf', lo(2));
  if(lv >= 10) bl += bldCumPower('coliseum', 1);
  if(lv >= CONFIG.warhallCastle) bl += bldCumPower('warhall', lo(4));
  const S = [0, 5, 8, 11, 15], K = [16, 60, 220, 300, 500], E = [1.7, 1.45, 1.4, 1.35, 1.3];
  let tr = 0;
  [1, 2, 3, 4, 5].forEach(t => { const n = t === 1 ? K[0] * Math.pow(lv, E[0]) : (lv > S[t - 1] ? K[t - 1] * Math.pow(lv - S[t - 1], E[t - 1]) : 0); tr += Math.round(n) * TROOP_POWER_BY_TIER[t]; });
  const ids = [...CONFIG.initialHeroes, ...HEROES.map(h => h.id).filter(i => !CONFIG.initialHeroes.includes(i))];
  const nH = 5 + (lv >= 10 ? 2 : 0) + (lv >= 16 ? 2 : 0) + (lv >= 22 ? 2 : 0);
  const hl = Math.min(CONFIG.heroMaxLv, lv * CONFIG.heroLvPerCastleLv), he = Math.min(CONFIG.maxEvo, Math.floor(lv / 3));
  let hr = 0; ids.slice(0, nH).forEach((id, i) => { hr += heroPowerOf(id, i < 5 ? hl : Math.max(1, Math.round(hl * .6)), i < 5 ? he : Math.floor(he / 2), 0, i < 5 ? Math.min(5, Math.floor(lv / 2)) : 0); });
  const tot = lv >= CONFIG.researchCastle ? Math.min(123, Math.round(7 * (lv - 4))) : 0, used = Math.min(BRANCH_NODES.length, Math.max(1, Math.ceil(tot / 2.5)));
  let rs = 0; for(let i = 0; tot > 0 && i < used; i++) rs += researchCum(Math.floor(tot / used) + (i < tot % used ? 1 : 0), i % 4 === 0);
  const ad = advCum(Math.min(CONFIG.adventure.levels, Math.floor(lv * 0.6)));
  const o = {buildings:pwSafe(bl * 1), troops:pwSafe(tr * POWER_CFG.kTroop), heroes:pwSafe(hr), research:pwSafe(rs), adventure:ad};
  o.total = o.buildings + o.troops + o.heroes + o.research + o.adventure;
  return o;
}
function npcCastlePower(tile){   // poder numérico de un castillo NPC (variación fija ±8% por castillo)
  const key = String(tile.id || tile.name || ''); let h = 0; for(let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 997;
  return pwSafe(refProfile(Number(tile.lv) || 1).total * (0.92 + (h % 17) / 100));
}
window.powerDebug = {
  table(){ const out = []; for(let l = 1; l <= CONFIG.maxCastleLv; l++){ const r = refProfile(l); out.push([l, r.total, r.buildings, r.troops, r.heroes, r.research, r.adventure].join(' | ')); } return out.join('\n'); },
  ref:refProfile
};

/* ┌─ GUÍA · Identidad del jugador
   │ QUÉ ES:       playerId y nombre editable; base para sincronizar con Supabase.
   │ ✏️ EDITAR:     Validación del nombre.
   │ 🔁 REEMPLAZAR: Funciones de identidad con mismo nombre.
   │ ⛔ NO TOCAR:   playerId: no regenerar, identifica la cuenta.
   └────────────────────────────────────────────────────────── */
/* ---------- Identidad del jugador (playerId + nombre editable) ---------- */
function makePlayerId(){
  try{ if(window.crypto && crypto.randomUUID) return crypto.randomUUID(); }catch(e){}
  return 'p-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
}
function ensurePlayerState(){
  if(!state.player || typeof state.player !== 'object') state.player = {};
  const p = state.player;
  if(!p.id) p.id = makePlayerId();
  if(!p.name || typeof p.name !== 'string') p.name = 'Player' + String(1 + Math.floor(Math.random() * 9999999)).padStart(7, '0');
  p.nameChanges = Math.max(0, Math.floor(Number(p.nameChanges) || 0));
  if(!p.createdAt) p.createdAt = Date.now();
  if(state.coliseum && state.coliseum.playerName !== p.name) state.coliseum.playerName = p.name;
  return p;
}
function playerShortId(){ return String(ensurePlayerState().id).replace(/[^a-z0-9]/gi, '').slice(0, 8).toUpperCase(); }
function renameCost(){ const n = ensurePlayerState().nameChanges; return n <= 0 ? 0 : 500 * n; }   // 1.ª gratis; luego 500, 1000, 1500…
function mainHeroInfo(){ const id = getPowerBreakdown().mainHero || state.heroes.unlocked[0], h = HEROES.find(x => x.id === id) || HEROES[0]; return h; }
function openProfile(){
  const p = ensurePlayerState(), h = mainHeroInfo(), bd = getPowerBreakdown();
  showModal(`<div class="pf-box" id="pfBox">
    <div style="font-size:11px;color:var(--mute);margin-bottom:6px">Héroe principal · ${esc(h.name)}</div>
    <div class="pf-av">${h.ico}</div>
    <div class="pf-name"><span>${esc(p.name)}</span><button type="button" class="pf-pencil" onclick="pfPencil()">✏️</button></div>
    <div id="pfMenu"></div>
    <div class="info-box" style="text-align:left;margin-top:8px">
      <div class="info-row"><span>ID de jugador</span><b>${playerShortId()}</b></div>
      <div class="info-row"><span>Poder total</span><b>⚡ ${fmtNum(bd.total)}</b></div>
      <div class="info-row"><span>${bldName('castle')}</span><b>Nv.${getCastleLv()}</b></div>
      <div class="info-row"><span>👑 VIP</span><b style="color:var(--gold)">Próximamente</b></div>
      <div class="info-row"><span>Servidor / Gremio</span><b>${esc(state.serverName || '—')} · ${esc((state.guild && state.guild.name) || 'Sin gremio')}</b></div>
    </div>
    <button type="button" class="btn sm" style="margin-top:8px" onclick="openPowerBreakdown()">📊 Desglose de poder</button>
    <button type="button" class="btn sm dim" style="margin-top:8px" onclick="openVipSoon()">👑 Sistema VIP · Próximamente</button>
    <button type="button" class="btn sm gold" style="margin-top:8px" onclick="openLeaderPicker()">👑 Héroe Líder · ${esc(leaderHeroName())}</button>
    <button type="button" class="btn sm dim" style="margin-top:8px" onclick="closeInfoModal()">Cerrar</button></div>`);
}
/* VIP (marcador de posición): QUÉ ES: aviso «disponible próximamente». NO tiene niveles, estado ni servidor todavía.
   EDITAR: el texto de abajo. REEMPLAZAR: cuando se defina el sistema VIP real. NO TOCAR: openProfile() lo llama por nombre. */
function openVipSoon(){
  showModal(`<div style="text-align:center">
    <div class="sum-bigico">👑</div>
    <div style="font-size:16px;font-weight:900;margin:6px 0 4px">Sistema VIP</div>
    <div style="font-size:12.5px;color:var(--gold);font-weight:900;margin-bottom:6px">¡Disponible próximamente!</div>
    <div style="font-size:12.5px;color:var(--mute);line-height:1.35">Estamos preparando los beneficios y niveles VIP. Pronto podrás verlos aquí.</div>
    <button type="button" class="btn" style="margin-top:12px" onclick="openProfile()">Volver</button>
  </div>`);
}
/* Servidor (marcador de posición, V4): QUÉ ES: aviso «Próximamente» al tocar el chip del servidor del HUD (#serverChip).
   EDITAR: el texto. REEMPLAZAR: cuando exista cambio/información de servidor. NO TOCAR: index.html lo llama por nombre. */
function openServerSoon(){
  const nm = window.COKServerName || state.serverName || '—';
  showModal(`<div style="text-align:center">
    <div class="sum-bigico">🌐</div>
    <div style="font-size:16px;font-weight:900;margin:6px 0 4px">Servidor</div>
    <div style="font-size:13px;color:var(--gold);font-weight:900;margin-bottom:6px">${esc(nm)}</div>
    <div style="font-size:12.5px;color:var(--gold);font-weight:900;margin-bottom:6px">¡Disponible próximamente!</div>
    <div style="font-size:12.5px;color:var(--mute);line-height:1.35">Aquí podrás ver la información de tu servidor y cambiar de reino.</div>
    <button type="button" class="btn" style="margin-top:12px" onclick="closeInfoModal()">Cerrar</button>
  </div>`);
}
function pfPencil(){ const m = $('#pfMenu'); if(m) m.innerHTML = `<button type="button" class="btn sm gold" onclick="pfRenameForm()">✏️ Cambiar nombre</button>`; }
function pfRenameForm(){
  const c = renameCost(), box = $('#pfBox'); if(!box) return;
  box.innerHTML = `<div style="font-size:16px;font-weight:900">Cambiar nombre</div>
    <div style="font-size:12px;color:var(--mute);margin:4px 0">${c === 0 ? '✨ La primera vez es <b>gratis</b>. Después, cada cambio cuesta 500 💎 y sube +500 cada vez.' : `Este cambio cuesta <b>${fmtNum(c)} 💎</b> (sube +500 en cada cambio).`}</div>
    <input id="pfNameIn" class="pf-inp" maxlength="16" autocomplete="off" placeholder="Nuevo nombre (3–16)" value="${esc(ensurePlayerState().name)}">
    <button type="button" class="btn sm gold" onclick="applyRename()">${c === 0 ? 'Confirmar (gratis)' : 'Confirmar · ' + fmtNum(c) + ' 💎'}</button>
    <button type="button" class="btn sm dim" style="margin-top:8px" onclick="openProfile()">Cancelar</button>`;
  setTimeout(() => { const i = $('#pfNameIn'); if(i){ i.focus(); i.select(); } }, 60);   // abre el teclado
}
async function applyRename(){
  const p = ensurePlayerState(), i = $('#pfNameIn'), nm = i ? i.value.trim().replace(/\s+/g, ' ') : '', c = renameCost();
  if(nm.length < 3 || nm.length > 16) return toast('El nombre debe tener entre 3 y 16 caracteres');
  if(!/^[\p{L}\p{N}_ .\-]+$/u.test(nm)) return toast('Solo letras, números, espacios, _ . -');
  if(nm === p.name) return toast('Ese ya es tu nombre');
  if(c > 0 && (state.gems || 0) < c) return toast(`💎 Necesitas ${fmtNum(c)} gemas para cambiar el nombre`);
  if(c > 0 && !(await walletSpend(c, 'rename'))) return;
  p.name = nm; p.nameChanges++; ensurePlayerState(); saveState();
  if(state.throne && state.throne.occupant && state.throne.occupant.mine) state.throne.occupant.name = nm;
  if(state.mapView === 'realm') renderMap();
  renderHUD(); toast(`✅ Nombre cambiado a ${nm}`); openProfile();
}
function powerBreakdownHtml(){
  const b = getPowerBreakdown(), rows = [['🏗️ Edificios', b.buildings], ['⚔️ Tropas', b.troops], ['🦸 Héroes', b.heroes], ['🔬 Investigaciones', b.research], ['🗺️ Aventura', b.adventure]];
  return `<div id="pwBd"><div style="text-align:center;font-size:12px;color:var(--mute)">Poder total</div><div class="pw-big">⚡ ${fmtNum(b.total)}</div>
    ${rows.map(([n, v]) => { const pc = b.total > 0 ? Math.round(v / b.total * 100) : 0; return `<div class="pw-row"><div><span>${n}</span><span>${fmtNum(v)} · ${pc}%</span></div><div class="pw-bar"><i style="width:${pc}%"></i></div></div>`; }).join('')}
    <div style="font-size:11px;color:var(--mute);text-align:center">Se actualiza en tiempo real.</div></div>`;
}
function openPowerBreakdown(){ showModal(`<div style="font-size:16px;font-weight:900;text-align:center;margin-bottom:6px">📊 Desglose de poder</div>${powerBreakdownHtml()}<button type="button" class="btn sm dim" style="margin-top:10px" onclick="closeInfoModal()">Cerrar</button>`); }
function refreshPowerUI(){
  const b = getPowerBreakdown(), t = $('#topPowerText');
  if(t && t._v !== b.total){
    const up = t._v != null && b.total > t._v; t._v = b.total; t.textContent = fmtNum(b.total);
    const chip = $('#topPowerBtn'); if(up && chip){ chip.classList.remove('pop'); void chip.offsetWidth; chip.classList.add('pop'); }
  }
  const pb = $('#profileBtn'), h = mainHeroInfo(); if(pb && pb._h !== h.id){ pb._h = h.id; pb.textContent = h.ico; }
  if(document.getElementById('pwBd')) document.getElementById('pwBd').outerHTML = powerBreakdownHtml();
}
const NPC_GUILDS = {ALL:'Alianza Libre', WAR:'Horda de Guerra'};
function castleSheetHtml(tile, idx){
  const mine = tile.kind === 'my_castle', enemy = tile.kind === 'enemy_castle', my = getTotalPower();
  const pw = mine ? my : npcCastlePower(tile), lv = mine ? getCastleLv() : tile.lv;
  const tag = (String(tile.owner || '').match(/\[(\w+)\]/) || [])[1];
  const owner = mine ? ensurePlayerState().name : String(tile.owner || '').replace(/\s*\[.*\]/, '');
  const guild = mine ? ((state.guild && state.guild.name) || 'Sin gremio') : (NPC_GUILDS[tag] || 'Sin gremio');
  const row = (a, b) => `<div class="info-row"><span>${a}</span><b>${b}</b></div>`;
  const cmp = mine ? '' : row('Comparado contigo', `${my >= pw ? '🟢' : '🔴'} ${fmtNum(my)} vs ${fmtNum(pw)} (${pw > 0 ? Math.round(my / pw * 100) : 0}%)`);
  const acts = mine
    ? `<button type="button" class="btn sm" onclick="closeSheet();state.mapView='castle';renderMap();renderHUD()">🏰 Entrar al Mapa del ${bldName('castle')}</button>
       <button type="button" class="btn sm gem" style="margin-top:8px" onclick="closeSheet();openPowerBreakdown()">📊 Desglose de poder</button>
       <button type="button" class="btn sm" style="margin-top:8px" onclick="closeSheet();openProfile()">✏️ Perfil / cambiar nombre</button>`
    : `<button type="button" class="btn sm gold" onclick="relocateCastleNextTo(${idx})">📜 Trasladar mi ${bldName('castle')} aquí al lado (1 Pergamino)</button>
       ${enemy ? `<button type="button" class="btn sm gold" style="margin-top:8px" onclick="openAssaultModal(${idx})">🏴 Asaltar castillo</button>
       <button type="button" class="btn sm gem" style="margin-top:8px" onclick="closeSheet();openSheet('combat')">⚔️ Ir a Combate</button>` : ''}`;
  return `<div class="sh-head"><div class="bigico" style="background:${mine ? '#b47812' : enemy ? '#7f1d1d' : '#1e3a8a'}">${mine ? '🏰' : tile.ico}</div>
      <div><h2>${esc(mine ? 'Tu ' + bldName('castle') : tile.name)}</h2><p>${esc(owner)} · ⚡ Poder ${fmtNum(pw)}</p></div>
      <button type="button" class="x" onclick="closeSheet()">✕</button></div>
    <div class="info-box">${row('Nombre', esc(owner))}${row('Nivel de castillo', 'Nv.' + lv)}${row('⚡ Poder total', fmtNum(pw))}${row('Gremio', esc(guild))}${cmp}${row('Ubicación', `Fila ${tile.r + 1}, Col ${tile.c + 1}`)}${row('Tus Pergaminos de Traslado', '📜 ' + (state.relocateScrolls || 0))}</div>${acts}`;
}

/* ---------- Bolsas del Depósito ---------- */
function addBag(resId, size, n = 1){
  if(!state.bags) state.bags = {food:{}, wood:{}, stone:{}, gold:{}};
  if(!state.bags[resId]) state.bags[resId] = {};
  state.bags[resId][size] = (state.bags[resId][size] || 0) + n;
}
function getBagCount(resId, size){ return Number(state.bags?.[resId]?.[size] || 0); }
function getTotalBags(){
  let n = 0;
  RES.forEach(r => BAG_SIZES.forEach(sz => { n += getBagCount(r.id, sz); }));
  return n;
}
function useBag(resId, size, silent = false){
  if(getBagCount(resId, size) <= 0) return false;
  state.bags[resId][size] -= 1;
  resEarn({[resId]: size}, 'bag');      // las bolsas pueden superar el tope del almacén (R4.3b: el servidor lo valida)
  if(!silent){
    saveState();
    const r = RES.find(x => x.id === resId);
    toast(`🎒 +${fmtNum(size)} ${r ? r.name : resId}`);
    renderHUD();
  }
  return true;
}
function autoUseBags(){
  if(!depositNeed) return;
  let used = 0;
  RES.forEach(r => {
    let deficit = (depositNeed[r.id] || 0) - (state.res[r.id] || 0);
    while(deficit > 0){
      const avail = BAG_SIZES.filter(sz => getBagCount(r.id, sz) > 0);
      if(!avail.length) break;
      const pick = avail.find(sz => sz >= deficit) || avail[avail.length - 1];
      useBag(r.id, pick, true);
      deficit -= pick; used++;
    }
  });
  saveState(); renderHUD();
  toast(used ? `🎒 ${used} bolsa${used > 1 ? 's' : ''} usada${used > 1 ? 's' : ''}` : '🎒 No tienes bolsas para cubrir lo que falta');
}

/* ┌─ GUÍA · Misiones diarias/semanales
   │ QUÉ ES:       Reinicio por periodo (hora de Perú) y recompensas.
   │ ✏️ EDITAR:     Lista y metas de misiones.
   │ 🔁 REEMPLAZAR: Funciones de misiones conservando nombres.
   │ ⛔ NO TOCAR:   limaDateKey/limaParts (calculan el reinicio).
   └────────────────────────────────────────────────────────── */
/* ---------- Misiones: periodos diario / semanal ---------- */
function periodKeys(){
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const m = new Date(d);
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));   // lunes de esta semana
  const week = `${m.getFullYear()}-${pad(m.getMonth() + 1)}-${pad(m.getDate())}`;
  return {day, week};
}
function isQuestClaimed(q){
  if(q.period === 'daily') return ensureQuestStats().dayClaimed.includes(q.id);
  if(q.period === 'weekly') return ensureQuestStats().weekClaimed.includes(q.id);
  return state.claimedQuests.includes(q.id);
}
function adminAllowed(){ return false; }   // admin.js la reemplaza: solo el dueño (tabla app_admins) es admin
let adminQuestForce = false;   // Admin: marca todas las misiones como cumplidas
function getQuestProgress(q){
  const goal = q.amtFn ? q.amtFn() : q.amt;
  if(adminQuestForce) return [goal || q.lv || 1, goal || q.lv || 1];   // modo Admin: todas listas
  if(q.type === 'coliseum') return [Math.floor(ensureQuestStats().dayColiseum || 0), goal];
  if(q.type === 'res') return [Math.floor(state.res[q.res] || 0), goal];
  if(q.type === 'anyBldLv') return [Math.max(0, ...state.grid.map(c => (c && c.bld) ? (c.lv || 0) : 0)), q.lv];
  if(q.type === 'troops') return [getTotalTroops(), goal];
  if(q.type === 'castleLv') return [getCastleLv(), q.lv];
  if(q.type === 'bldCount') return [state.grid.filter(c => c && c.bld && (c.lv || 0) > 0).length, goal];
  if(q.type === 'gather') return [Math.floor(ensureQuestStats().dayGather[q.res] || 0), goal];
  if(q.type === 'train') return [Math.floor(ensureQuestStats().dayTrain[q.cat] || 0), q.amtFn()];
  if(q.type === 'collect' || q.type === 'collectAll'){
    const st = ensureQuestStats();
    const col = q.period === 'weekly' ? st.weekCol : st.dayCol;
    if(q.type === 'collect') return [Math.floor(col[q.res] || 0), goal];
    return [Math.floor(Math.min(...RES.map(r => col[r.id] || 0))), goal];
  }
  return [0, 1];
}

function getBuildingLimitError(bldId, targetLv){
  if(isTutLocked() && bldId !== 'castle' && bldId !== (CONFIG.tutorial.steps[state.tutorial.step] || {}).bld) return 'Completa el tutorial primero';
  const castleLv = getCastleLv();
  if(bldId === 'wall' && castleLv < CONFIG.wallCastle){
    return `La ${BLD.wall.name} se desbloquea al ${bldName('castle')} Nv. ${CONFIG.wallCastle}`;
  }
  if(targetLv === 1){
    if(bldId === 'techlab' && castleLv < CONFIG.researchCastle){
      return `El ${BLD.techlab.name} se desbloquea al ${bldName('castle')} Nv. ${CONFIG.researchCastle}`;
    }
    if(bldId === 'prison' && castleLv < CONFIG.prisonCastle){
      return `La ${BLD.prison.name} se desbloquea al ${bldName('castle')} Nv. ${CONFIG.prisonCastle}`;
    }
    if(bldId === 'soulforge' && castleLv < CONFIG.forgeCastle){
      return `La ${BLD.soulforge.name} se desbloquea al ${bldName('castle')} Nv. ${CONFIG.forgeCastle}`;
    }
    if(bldId === 'treasury' && castleLv < 8){
      return ('La ' + bldName('treasury') + ' se desbloquea al ' + bldName('castle') + ' Nv. 8');
    }
    if(bldId === 'warhall' && castleLv < CONFIG.warhallCastle){
      return `El ${BLD.warhall.name} se desbloquea al ${bldName('castle')} Nv. ${CONFIG.warhallCastle}`;
    }
    if((bldId === 'techlab' || bldId === 'treasury' || bldId === 'warhall' || bldId === 'soulforge' || bldId === 'coliseum' || bldId === 'prison') && countBuildingsOfType(bldId) >= 1){
      return `Solo puedes construir 1 ${BLD[bldId].name}`;
    }
    if(isResourceProducer(bldId)){
      const allowed = getProducersAllowed();
      if(countBuildingsOfType(bldId) >= allowed){
        return castleLv < PRODUCERS_SECOND_CASTLE_LV
          ? `Solo puedes tener 1 ${BLD[bldId].name}. Sube el ${bldName('castle')} a Nv. ${PRODUCERS_SECOND_CASTLE_LV} para tener 1 más de cada recurso`
          : `Máximo ${allowed} ${BLD[bldId].name}`;
      }
    }
    if(isBarracksBuilding(bldId)){
      if(castleLv < BARRACKS_UNLOCK_CASTLE){
        return `Los cuarteles se desbloquean en ${bldName('castle')} Nv. ${BARRACKS_UNLOCK_CASTLE}`;
      }
      const allowed = getBarracksAllowed();
      if(countBuildingsOfType(bldId) >= allowed){
        return allowed >= MAX_BARRACKS_PER_TYPE
          ? `Máximo ${MAX_BARRACKS_PER_TYPE} cuarteles de este tipo de tropa`
          : `Con ${bldName('castle')} Nv. ${castleLv} puedes tener ${allowed} cuartel${allowed > 1 ? 'es' : ''} de este tipo. Sube el ${bldName('castle')} para construir más`;
      }
    }
  }
  if(bldId === 'prison' && targetLv > 1) return `La ${BLD.prison.name} no se mejora de nivel`;
  if(bldId === 'soulforge' && targetLv > 1) return `La ${BLD.soulforge.name} no se mejora de nivel`;
  if(bldId === 'warhall'){
    const needBooks = getSpecialItemCost('warhall', targetLv);
    if((state.combatBooks || 0) < needBooks){
      return `Necesitas ${needBooks} Libros de guerra (tienes ${state.combatBooks || 0})`;
    }
  }
  if(bldId === 'treasury'){
    const needSeals = getSpecialItemCost('treasury', targetLv);
    if((state.vaultSeals || 0) < needSeals){
      return `Necesitas ${needSeals} Sellos de Bóveda (tienes ${state.vaultSeals || 0})`;
    }
  }
  return null;
}

// Nivel con el que nace un edificio: la Muralla se construye directamente en Nv. 6
function getFirstLevel(bldId){ return bldId === 'wall' ? CONFIG.wallCastle : 1; }

function getCastleLv(){
  const c = state.grid.find(x => x && x.bld === 'castle');
  return c ? (c.lv || 1) : 1;
}

function getTechLabLv(){
  let best = 0;
  state.grid.forEach(x => {
    if(x && x.bld === 'techlab' && (x.lv || 0) > best) best = x.lv;
  });
  return best;
}

/* ┌─ GUÍA · Almacén
   │ QUÉ ES:       Capacidad protegida por nivel.
   │ ✏️ EDITAR:     Base 500 y factor 1,75 en la fórmula.
   │ 🔁 REEMPLAZAR: La función de capacidad con igual firma.
   │ ⛔ NO TOCAR:   El orden: se usa en recolección y saqueo.
   └────────────────────────────────────────────────────────── */
/* ┌─ Almacén 🛡️ · capacidad por nivel de Almacén = 500 × 1,75^(Nv-1). Con los 3 Almacenes en Nv. 20 ya supera los 60 M y en Nv. 21 los 100 M.
   │ + aporte del Castillo + investigación 'log_store'. Protege los recursos ante ataques enemigos.
   └────────────────────────────────────────────────────────── */
const STORAGE_CAP_GROWTH = 1.75;
function storageCapAtLv(lv){ return Math.round(500 * Math.pow(STORAGE_CAP_GROWTH, Math.max(1, lv) - 1)); }
function getMaxCap(){
  let cap = 600;
  state.grid.forEach(c => {
    if(!c || !c.bld || c.lv <= 0) return;
    const info = BLD[c.bld];
    if(!info) return;
    if(c.bld === 'castle') cap += Math.round(storageCapAtLv(c.lv) * 0.25);
    else if(c.bld === 'storage') cap += storageCapAtLv(c.lv);
    else cap += c.lv * 40;
  });
  return Math.round(cap * (1 + getResearchPct('log_store') / 100));
}
// Producción por nivel: lineal al inicio y cada vez más fuerte en niveles medios/altos
function prodLevelMult(lv){ lv = Math.max(0, lv); return lv <= 1 ? lv : lv * (1 + 0.1 * Math.pow(lv - 1, 1.35)); }
function getProdRates(){
  const rates = {food:0, wood:0, stone:0, gold:0};
  // el Castillo produce un poco de cada recurso: 1/s en Nv.1 y creciente con el nivel
  const L = getCastleLv() - 1;
  const castleBase = 1 + 0.5 * L + 0.15 * L * L;
  RES.forEach(r => { rates[r.id] += castleBase; });
  state.grid.forEach(c => {
    if(!c || !c.bld || c.lv <= 0) return;
    const info = BLD[c.bld];
    if(info && info.prod){
      const bonusPct = getResearchPct(`prod_${info.prod}`);
      rates[info.prod] += prodLevelMult(c.lv) * info.baseProd * (1 + bonusPct / 100);
    }
  });
  RES.forEach(r => { rates[r.id] *= (1 + getHeroSpecPct('prod_' + r.id) / 100) * (1 + titleMod('prod')); });   // especialidad de héroes: producción
  return rates;
}


function getTotalTroops(){
  return Object.values(state.troops || {}).reduce((acc, v) => acc + (Number(v) || 0), 0);
}

function getBuildDuration(bldId, targetLv){
  if(isTutLocked()) return CONFIG.tutorial.buildSec;   // tutorial: 5 segundos
  const lv = Math.max(1, Number(targetLv) || 1);
  const techReduction = Math.min(0.45, getResearchPct('log_build') / 100);
  const labReduction = Math.min(0.35, getTechLabLv() * 0.03);
  const totalReduction = Math.min(0.75, techReduction + labReduction + getHeroSpecPct('build_time') / 100 + titleMod('build'));
  const lateBoost = lv >= 4 ? (1 + (lv - 3) * 0.45) : 1;

  if(bldId === 'castle'){
    const raw = Math.round(25 * Math.pow(1.48, lv - 1) * lateBoost);
    return Math.max(4, Math.round(raw * (1 - totalReduction)));
  }
  const baseByBld = {
    quarry: 14, mint: 12, sawmill: 10, farm: 9, storage: 11,
    barracks_inf: 12, barracks_cav: 13, barracks_art: 13, barracks_siege: 15,
    warhall: 18, treasury: 18, techlab: 16
  };
  const baseSec = baseByBld[bldId] || 8;
  const raw = Math.round(baseSec * Math.pow(1.36, lv - 1) * lateBoost);
  return Math.max(4, Math.round(raw * (1 - totalReduction)));
}

function getSkipGemCost(task){
  if(!task) return 0;
  const lv = task.targetLv || 1;
  if(lv <= 5) return 5;
  return Math.max(5, 5 + (lv - 5) * 8 + Math.ceil((task.rem || 0) / 1800) * 5);
}

/* ┌─ Costes de edificios: interpolación geométrica del Nv. 1 al Nv. 25 (bajos al inicio, altos al final).
   │ Castillo Nv. 25 ≈ 30 M de comida/madera/piedra y 50 M de oro. Resto de edificios: su recurso más caro llega a ≈ 18 M en Nv. 25.
   └────────────────────────────────────────────────────────── */
const CASTLE_FINAL_COST = {food:30000000, wood:30000000, stone:30000000, gold:50000000};
const BUILDING_FINAL_MAX_COST = 18000000;
function getBuildCost(bldId, targetLv){
  if(isTutLocked()) return {};   // tutorial: sin gasto de recursos
  const base = BLD[bldId].cost || {};
  const k = (Math.max(1, targetLv) - 1) / Math.max(1, MAX_CASTLE_LV - 1);
  const out = {};
  if(bldId === 'castle'){
    Object.keys(base).forEach(r => { out[r] = Math.ceil(base[r] * Math.pow((CASTLE_FINAL_COST[r] || 30000000) / base[r], k)); });
  }else{
    const mx = Math.max(1, ...Object.values(base));
    const mult = Math.pow(BUILDING_FINAL_MAX_COST / mx, k);
    Object.keys(base).forEach(r => { out[r] = Math.ceil(base[r] * mult); });
  }
  const heroRed = 1 - Math.min(0.4, getHeroSpecPct('build_cost') / 100);   // especialidad de héroes: menor coste de construcción
  if(heroRed < 1) Object.keys(out).forEach(r => { out[r] = Math.ceil(out[r] * heroRed); });
  return out;
}


function hasRes(cost){
  if(!cost) return true;
  return Object.keys(cost).every(k => (state.res[k] || 0) >= cost[k]);
}

function payRes(cost){
  if(!cost) return;
  Object.keys(cost).forEach(k => {
    state.res[k] = Math.max(0, (state.res[k] || 0) - cost[k]);
  });
}

function getUpgradeBlocker(cell, targetLv){
  if(!cell) return 'Casilla inválida';
  if(cell.slot && !cell.bld && (cell.need || 1) > getCastleLv()){
    return `Sube el ${bldName('castle')} a Nv. ${cell.need} para usar esta parcela`;
  }
  if(cell.bld === 'castle'){
    const miss = getRequiredBuildings('castle', targetLv).find(r => r.focus && !r.ok);
    if(miss) return `Para mejorar el ${bldName('castle')}, ${miss.label} (${miss.curText})`;
  }
  if(cell.bld && cell.bld !== 'castle' && targetLv > getCastleLv()){
    return `Mejora el ${bldName('castle')} a Nv. ${targetLv} antes de subir ${BLD[cell.bld].name}`;
  }
  return null;
}

function hasBuiltType(bldId){
  return state.grid.some(c => c && c.bld === bldId && (c.lv || 0) > 0);
}

function clearGhostIfBuilt(bldId){
  if(!hasBuiltType(bldId)) return;
  state.grid.forEach(c => {
    if(c && !c.bld && c.ghost === bldId){
      c.ghost = null;
    }
  });
}

function isQuestReady(q){
  if(!isQuestVisible(q) || isQuestClaimed(q)) return false;
  const [cur, goal] = getQuestProgress(q);
  return cur >= goal;
}

function getFreeBuildQueueIndex(){
  if(!state.buildQueues[0]) return 0;
  if(state.row2Unlocked && !state.buildQueues[1]) return 1;
  return -1;
}

function isPlotBusy(idx){
  return state.buildQueues.some(q => q && q.idx === idx);
}

function finishBuildTask(qIdx){
  const task = state.buildQueues[qIdx];
  if(!task) return;
  if(typeof resServerMode === 'function' && resServerMode()){ buildClaim(); return; }   // R4.3c-2: el SERVIDOR decide si ya terminó y sube el nivel
  state.buildQueues[qIdx] = null;
  const cell = state.grid[task.idx];
  if(cell){
    cell.bld = task.bld;
    cell.lv = task.targetLv;
    cell.ghost = null;
  }
  clearGhostIfBuilt(task.bld);
  toast(`✅ ${BLD[task.bld].name} Nv.${task.targetLv} listo`);
  renderMap();
}

// El Mapa del Reino permanece bloqueado hasta que la Muralla esté construida (se desbloquea con Castillo Nv. 6)
function isRealmUnlocked(){ return hasBuiltType('wall'); }
function realmLockMsg(){
  return getCastleLv() < CONFIG.wallCastle
    ? `🔒 Mapa del Reino bloqueado: sube el ${bldName('castle')} a Nv. ${CONFIG.wallCastle} y construye la ${bldName('wall')}`
    : `🔒 Mapa del Reino bloqueado: construye la ${bldName('wall')}`;
}

function getMyRealmIndex(){
  ensureRealmState();
  const idx = state.realm.findIndex(t => t && t.kind === 'my_castle');
  return idx >= 0 ? idx : 0;
}

function relocateCastleNextTo(targetIdx){
  ensureRealmState();
  const target = state.realm[targetIdx];
  if(!target || !['ally_castle','enemy_castle'].includes(target.kind)){
    toast('Selecciona otro castillo en el mapa');
    return;
  }
  if((state.relocateScrolls || 0) <= 0){
    toast('📜 No tienes Pergaminos de Traslado (cómpralos en la Tienda)');
    return;
  }
  const dirs = [
    [-1,0],[1,0],[0,-1],[0,1],
    [-1,-1],[-1,1],[1,-1],[1,1]
  ];
  let spotIdx = -1;
  for(const [dr, dc] of dirs){
    const nr = target.r + dr;
    const nc = target.c + dc;
    if(nr >= 0 && nr < REALM_SIZE && nc >= 0 && nc < REALM_SIZE && realmZoneLv(nr, nc) >= 1 && realmZoneLv(nr, nc) <= REALM_RELOCATE_MAX_LV){
      const cand = nr * REALM_SIZE + nc;
      if(state.realm[cand] && state.realm[cand].kind === 'empty'){   // nunca sobre nodos, centro ni zonas restringidas
        spotIdx = cand;
        break;
      }
    }
  }
  if(spotIdx < 0){
    toast('⚠️ No hay casilla libre pegada a ese castillo');
    return;
  }
  const applyMove = () => {   // aplica el traslado (después de que el servidor lo valide)
    const oldIdx = getMyRealmIndex();
    const myCastleObj = {...state.realm[oldIdx]};
    state.realm[oldIdx] = {r: state.realm[oldIdx].r, c: state.realm[oldIdx].c, kind:'empty'};
    state.realm[spotIdx] = {...state.realm[spotIdx], ...myCastleObj, r: state.realm[spotIdx].r, c: state.realm[spotIdx].c};
    state.relocateScrolls = Math.max(0, (state.relocateScrolls || 0) - 1);
    saveState();
    closeSheet();
    renderMap();
    renderHUD();
    SoundEngine.initFromState();
    toast(`📜 ¡${bldName('castle')} trasladado al lado de ${target.name}!`);
  };
  if(typeof realmServerMove === 'function'){
    const sp = state.realm[spotIdx];
    realmServerMove(sp.r, sp.c).then(ok => ok ? applyMove() : toast('⚠️ El servidor no permite trasladar el castillo ahí'));
  } else applyMove();
}

/* ┌─ GUÍA · Marchas y recolección
   │ QUÉ ES:       Salida, trabajo y regreso de tropas.
   │ ✏️ EDITAR:     Velocidades en CONFIG.
   │ 🔁 REEMPLAZAR: Funciones de marcha conservando nombres.
   │ ⛔ NO TOCAR:   Los campos state.marches.
   └────────────────────────────────────────────────────────── */
/* ---------- Recolección por marchas ---------- */
let marchDraft = null;
function ensureMarches(){
  if(!Array.isArray(state.marches)) state.marches = [];
  state.marches.forEach(m => {
    if(m.phase) return;   // partidas antiguas: marcha con un solo temporizador → se convierte a fases
    const total = Math.max(1, Number(m.total) || 1), rem = Math.max(0, Number(m.rem) || 0);
    m.phase = 'gather'; m.gatherSecs = total; m.t = Math.max(0, total - rem);
    m.rate = (m.gain || 0) / total; m.gathered = Math.min(m.gain || 0, m.rate * m.t);
    m.travel = 1; m.speed = 1; m.dist = 1; m.from = getMyRealmIndex(); m.ico = m.ico || '🚩';
  });
  return state.marches;
}
function troopGatherRate(id){ const t = TROOPS.find(x => x.id === id); return t ? GATHER_BASE_RATE * (GATHER_TYPE_MULT[troopCategory(id)] || 0) * (GATHER_TIER_MULT[t.tier] || 0) : 0; }
function troopGatherCap(id){ return troopGatherRate(id) * GATHER_SIEGE_T5_SECS; }
function getGatherMult(resId, heroN){
  return (1 + GATHER_CASTLE_BONUS * (getCastleLv() - 1)) * (1 + getResearchPct(`gath_${resId}`) / 100) * (1 + GATHER_HERO_BONUS * heroN) * (1 + getHeroSpecPct('gather_speed') / 100);
}
function getMarchMaxTroops(){ return Math.round((MARCH_BASE_TROOPS + MARCH_TROOPS_PER_CASTLE_LV * getCastleLv()) * (1 + (getResearchPct('march_cap') + getHeroSpecPct('march_cap')) / 100)); }
// Reparte qty tropas de un tipo usando siempre el tier más alto disponible primero
function allocTroops(cat, qty){
  const out = []; let left = Math.max(0, Math.floor(qty || 0));
  TROOPS.filter(t => troopCategory(t.id) === cat).sort((a, b) => b.tier - a.tier).forEach(t => {
    const n = Math.min(left, state.troops[t.id] || 0);
    if(n > 0){ out.push({id:t.id, qty:n}); left -= n; }
  });
  return out;
}
/* ┌─ Movimiento de marchas · casillas por segundo = velocidad del tipo × factor del tier × investigación 'log_speed'.
   │ T5 es más lento que T1 y el Asedio T5 es la tropa más lenta (la marcha va a la velocidad de su tropa más lenta).
   └────────────────────────────────────────────────────────── */
const MARCH_TYPE_SPEED = {cavalry:0.8, infantry:0.6, artillery:0.45, siege:0.32};
const MARCH_TIER_SPEED = {1:1, 2:0.92, 3:0.84, 4:0.76, 5:0.68};
function troopMarchSpeed(id){
  const t = TROOPS.find(x => x.id === id);
  return t ? (MARCH_TYPE_SPEED[troopCategory(id)] || 0.45) * (MARCH_TIER_SPEED[t.tier] || 1) : 0;
}
function getMarchSpeedMult(){ return Math.max(0.1, 1 + (getResearchPct('log_speed') + getHeroSpecPct('march_speed')) / 100 + titleMod('march')); }
function marchDistance(idx){
  ensureRealmState();
  const a = state.realm[getMyRealmIndex()], b = state.realm[idx];
  if(!a || !b) return 1;
  return Math.max(1, Math.hypot(a.r - b.r, a.c - b.c));
}
function getGatherYield(resId, amt){ return fmtNum(amt); }
function marchStats(resId, perType, heroN, nodeAmt, idx){
  let rate = 0, cap = 0, n = 0, spd = Infinity;
  TROOP_TYPES.forEach(cat => allocTroops(cat, perType[cat]).forEach(a => {
    rate += troopGatherRate(a.id) * a.qty; cap += troopGatherCap(a.id) * a.qty; n += a.qty;
    if(a.qty > 0) spd = Math.min(spd, troopMarchSpeed(a.id));
  }));
  const m = getGatherMult(resId, heroN);
  rate *= m * (1 + titleMod('gather')); cap *= m * (1 + titleMod('carry'));
  const gain = Math.min(nodeAmt, Math.floor(cap + 1e-6));
  const gatherSecs = rate > 0 ? gain / rate : 0;
  const speed = (n > 0 && isFinite(spd)) ? spd * getMarchSpeedMult() : 0;   // casillas por segundo (la tropa más lenta manda)
  const dist = idx != null ? marchDistance(idx) : 0;
  const travel = speed > 0 ? dist / speed : 0;
  return {n, rate, cap, gain, secs: gatherSecs, gatherSecs, speed, dist, travel, total: travel * 2 + gatherSecs};
}
function gatherRealmNode(idx){ openMarchPanel(idx); }
function openMarchPanel(idx){
  ensureRealmState(); ensureMarches();
  const tile = state.realm[idx];
  if(!tile || tile.kind !== 'node' || tile.marchId) return;
  if(state.marches.length >= MARCH_SLOTS){ toast(`⏳ Máximo ${MARCH_SLOTS} marchas a la vez`); return; }
  marchDraft = {idx, troops:{infantry:0, cavalry:0, artillery:0, siege:0}, heroes:[null, null, null, null, null], pick:false, menu:false};
  sheetMode = 'march'; selectedPlot = idx;
  $('#sheetWrap').classList.add('open');
  renderMarchSheet();
}
function marchSelTotal(){ return TROOP_TYPES.reduce((a, c) => a + (marchDraft.troops[c] || 0), 0); }
function marchSet(cat, v){
  const d = marchDraft; if(!d) return;
  const others = marchSelTotal() - (d.troops[cat] || 0);
  const mx = Math.max(0, Math.min(getTroopCountByCat(cat), getMarchMaxTroops() - others));
  d.troops[cat] = Math.max(0, Math.min(mx, Math.floor(Number(v) || 0)));
  marchRefresh();
}
function marchAdj(cat, dlt){ marchSet(cat, (marchDraft.troops[cat] || 0) + dlt); }
// Actualiza números sin re-dibujar el panel (así el deslizador y el teclado no pierden el foco)
function marchRefresh(){
  const d = marchDraft; if(!d) return;
  const tile = state.realm[d.idx], st = marchStats(tile.res, d.troops, d.heroes.filter(Boolean).length, tile.amt, d.idx);
  const max = getMarchMaxTroops(), sel = marchSelTotal();
  const set = (id, fn) => { const e = document.getElementById(id); if(e) fn(e); };
  set('mCount', e => { e.textContent = `${fmtNum(sel)} / ${fmtNum(max)}`; });
  set('mStats', e => { e.innerHTML = marchStatsHtml(st, tile); });
  TROOP_TYPES.forEach(cat => {
    const mx = Math.max(0, Math.min(getTroopCountByCat(cat), max - (sel - (d.troops[cat] || 0))));
    set('mNum_' + cat, e => { if(document.activeElement !== e) e.value = d.troops[cat] || 0; });
    set('mRng_' + cat, e => { e.max = mx; e.value = d.troops[cat] || 0; });
  });
}
function marchStatsHtml(st, tile){
  const r = RES.find(x => x.id === tile.res) || RES[0];
  return `<div class="info-row"><span>Recolectarás</span><b>${r.ico} ${fmtNum(st.gain)} / ${fmtNum(tile.amt)}</b></div>
          <div class="info-row"><span>Distancia · velocidad</span><b>${st.dist ? st.dist.toFixed(1) + ' casillas' : '—'} · ${st.speed ? st.speed.toFixed(2) + '/s' : '—'}</b></div>
          <div class="info-row"><span>Viaje de ida</span><b>${st.travel ? '🚩 ' + fmtTime(st.travel) : '—'}</b></div>
          <div class="info-row"><span>Recolección</span><b>${st.gatherSecs ? '⏱️ ' + fmtTime(st.gatherSecs) : '—'}</b></div>
          <div class="info-row"><span>Total (ida + recolección + vuelta)</span><b>${st.n ? '⌛ ' + fmtTime(st.total) : '—'}</b></div>`;
}
function marchPickHero(id){
  const h = marchDraft.heroes, i = h.indexOf(id);
  if(i >= 0) h[i] = null;
  else { const free = h.indexOf(null); if(free >= 0) h[free] = id; else toast('Máximo 5 héroes'); }
  renderMarchSheet();
}
function marchAuto(mode){
  const d = marchDraft, tile = state.realm[d.idx], max = getMarchMaxTroops();
  const m = getGatherMult(tile.res, d.heroes.filter(Boolean).length);
  const pool = {}; let top = 0;
  TROOP_TYPES.forEach(cat => {
    pool[cat] = TROOPS.filter(t => troopCategory(t.id) === cat).sort((a, b) => b.tier - a.tier).map(t => ({id:t.id, tier:t.tier, left:state.troops[t.id] || 0})).filter(u => u.left > 0);
    pool[cat].forEach(u => { top = Math.max(top, u.tier); });
  });
  if(!top){ toast('⚔️ No tienes tropas disponibles'); return; }
  // 'highest': solo el tier más alto que el jugador posea (ej. T3 o T5) y únicamente las tropas necesarias para vaciar el nodo
  if(mode === 'highest') TROOP_TYPES.forEach(cat => { pool[cat] = pool[cat].filter(u => u.tier === top); });
  const t = {infantry:0, cavalry:0, artillery:0, siege:0};
  let n = 0, cap = 0;
  const nextUnit = cat => pool[cat].find(u => u.left > 0);
  const take = cat => { const u = nextUnit(cat); if(!u) return false; u.left--; t[cat]++; n++; cap += troopGatherCap(u.id) * m; return true; };
  const order = ['siege', 'artillery', 'cavalry', 'infantry'];
  const need = () => cap < tile.amt - 1e-6;
  if(mode === 'highest'){
    for(const cat of order){ while(need() && n < max && take(cat)); }
  }else if(mode === 'max'){   // llena hasta la capacidad máxima de marcha con las mejores tropas disponibles
    while(n < max){
      const best = order.filter(c => nextUnit(c)).sort((a, b) => troopGatherCap(nextUnit(b).id) - troopGatherCap(nextUnit(a).id))[0];
      if(!best || !take(best)) break;
    }
  }else{   // balanced: una de cada tipo por vuelta, solo lo necesario
    let any = true;
    while(any && need() && n < max){ any = false; for(const cat of order){ if(need() && n < max && take(cat)) any = true; } }
  }
  d.troops = t; d.menu = false;
  renderMarchSheet();
}
function renderMarchSheet(){
  const d = marchDraft; if(!d) return;
  const tile = state.realm[d.idx]; if(!tile || tile.kind !== 'node') return closeSheet();
  const r = RES.find(x => x.id === tile.res) || RES[0];
  const sh = $('#sheet');
  if(d.pick){
    const owned = ownedHeroes();
    sh.innerHTML = `<div class="sh-head"><div class="bigico" style="background:#4c1d95">🦸</div><div><h2>Héroes de la marcha</h2><p>+${Math.round(GATHER_HERO_BONUS * 100)}% de recolección por héroe · máx. 5</p></div><button type="button" class="x" onclick="marchDraft.pick=false;renderMarchSheet()">✕</button></div>
      ${owned.length ? `<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px">${owned.map(h => `<button type="button" class="btn sm ${d.heroes.includes(h.id) ? '' : 'dim'}" onclick="marchPickHero('${h.id}')">${h.ico || '🦸'}<br><small>${h.name}</small></button>`).join('')}</div>` : '<div class="info-box">Aún no tienes héroes (invócalos en la Forja de Almas).</div>'}
      <button type="button" class="btn sm" style="margin-top:8px" onclick="marchDraft.pick=false;renderMarchSheet()">Listo</button>`;
    return;
  }
  const rows = TROOP_TYPES.map(cat => {
    const info = TROOP_TYPE_INFO[cat] || {}, best = TROOPS.filter(x => troopCategory(x.id) === cat && (state.troops[x.id] || 0) > 0).sort((a, b) => b.tier - a.tier)[0];
    const av = getTroopCountByCat(cat), n = d.troops[cat] || 0;
    return `<div style="display:flex;align-items:center;gap:6px;margin:6px 0">
      <div style="font-size:24px;width:34px;text-align:center" title="${info.name || cat}">${best ? best.ico : (info.ico || '⚔️')}</div>
      <button type="button" class="btn sm" style="padding:2px 9px" onclick="marchAdj('${cat}',-1)">−</button>
      <div style="flex:1;text-align:center">
        <input id="mNum_${cat}" type="number" inputmode="numeric" pattern="[0-9]*" min="0" value="${n}" style="width:84px;text-align:center;font-weight:900;border-radius:8px;border:1px solid var(--gold);background:#0b1220;color:#fff" onchange="marchSet('${cat}',this.value)" onfocus="this.select()">
        <div style="font-size:9.5px;color:var(--mute)">de ${fmtNum(av)} ${info.name || cat}${best ? ' · T' + best.tier : ''}</div>
        <input id="mRng_${cat}" type="range" min="0" max="${Math.min(av, getMarchMaxTroops())}" value="${n}" style="width:100%" oninput="marchSet('${cat}',this.value)">
      </div>
      <button type="button" class="btn sm" style="padding:2px 9px" onclick="marchAdj('${cat}',1)">+</button>
    </div>`;
  }).join('');
  sh.innerHTML = `
    <div class="sh-head"><div class="bigico" style="background:#265b7a">${r.ico}</div>
      <div><h2>${tile.name} Nv.${tile.lv}</h2><p>Enviar marcha a recolectar</p></div>
      <button type="button" class="x" onclick="marchDraft=null;closeSheet()">✕</button></div>
    <div class="info-box"><div class="info-row"><span>Tropas seleccionadas / Capacidad máxima de marcha</span><b id="mCount">0 / 0</b></div></div>
    <div style="display:flex;gap:6px;justify-content:center;margin:8px 0">
      ${d.heroes.map(h => { const H = h && HEROES.find(x => x.id === h); return `<button type="button" class="btn sm ${H ? '' : 'dim'}" style="width:46px;height:46px;padding:0;font-size:22px" onclick="marchDraft.pick=true;renderMarchSheet()">${H ? (H.ico || '🦸') : '＋'}</button>`; }).join('')}
    </div>
    <button type="button" class="btn sm" style="width:100%" onclick="marchDraft.pick=true;renderMarchSheet()">🦸 Añadir héroes</button>
    <div style="display:flex;gap:8px;align-items:flex-start;margin-top:8px">
      <div style="flex:1">${rows}</div>
      <div style="width:104px">
        <button type="button" class="btn sm gold" style="width:100%" onclick="marchDraft.menu=!marchDraft.menu;renderMarchSheet()">⚡ Autocompletar ▾</button>
        ${d.menu ? `<div style="display:flex;flex-direction:column;gap:4px;margin-top:4px">
          <button type="button" class="btn sm" onclick="marchAuto('highest')">🏅 Mayor tier (solo lo necesario)</button>
          <button type="button" class="btn sm" onclick="marchAuto('max')">📦 Llenar al máximo</button>
          <button type="button" class="btn sm" onclick="marchAuto('balanced')">⚖️ Repartir equilibrado</button></div>` : ''}
      </div>
    </div>
    <div class="info-box" id="mStats"></div>
    <button type="button" class="btn sm" style="width:100%;margin-top:6px" onclick="marchGo()">⛏️ Recolectar</button>`;
  marchRefresh();
}
let marchGoBusy = false;   // evita doble toque mientras el servidor retiene las tropas (R4.2c)
async function marchGo(){
  if(marchGoBusy) return;
  const d = marchDraft; if(!d) return;
  const tile = state.realm[d.idx]; ensureMarches();
  if(!tile || tile.kind !== 'node' || tile.marchId){ toast('Ese nodo ya no está disponible'); return closeSheet(); }
  if(state.marches.length >= MARCH_SLOTS){ toast(`⏳ Máximo ${MARCH_SLOTS} marchas a la vez`); return; }
  const heroes = d.heroes.filter(Boolean);
  const st = marchStats(tile.res, d.troops, heroes.length, tile.amt, d.idx);
  if(st.n <= 0){ toast('⚔️ Selecciona al menos 1 tropa'); return; }
  if(st.n > getMarchMaxTroops()){ toast('Excedes la capacidad de marcha'); return; }
  const troops = [];
  TROOP_TYPES.forEach(cat => allocTroops(cat, d.troops[cat]).forEach(a => troops.push(a)));   // reparto: aún no se descuenta
  const mid = 'mr' + Date.now() + Math.floor(Math.random() * 999);
  // R4.2c: el SERVIDOR retiene las tropas antes de que salgan (sin sesión devuelve true: modo local)
  marchGoBusy = true;
  let locked = false;
  try{ locked = (typeof troopsLock === 'function') ? await troopsLock('march', mid, troopsListToMap(troops)) : true; }
  finally{ marchGoBusy = false; }
  if(!locked) return;
  // Tras la espera, el estado pudo cambiar: si ya no se puede salir, las tropas vuelven al inventario oficial
  if(marchDraft !== d || tile.marchId || state.marches.length >= MARCH_SLOTS || !troops.every(a => (state.troops[a.id] || 0) >= a.qty)){
    if(typeof troopsRelease === 'function') troopsRelease(mid, troopsListToMap(troops));
    toast('⚠️ La marcha ya no era posible · tropas devueltas'); return;
  }
  troops.forEach(a => { state.troops[a.id] -= a.qty; });
  const lead = troops.slice().sort((a, b) => troopMarchSpeed(a.id) - troopMarchSpeed(b.id))[0];   // la tropa más lenta da el icono de la marcha
  const leadT = lead && TROOPS.find(x => x.id === lead.id);
  const m = {id:mid, idx:d.idx, from:getMyRealmIndex(), res:tile.res, lv:tile.lv, gain:st.gain, troops, heroes,
    ico: leadT ? leadT.ico : '🚩', phase:'go', t:0, travel:st.travel, speed:st.speed, dist:st.dist, rate:st.rate, gatherSecs:st.gatherSecs, gathered:0};
  state.marches.push(m);
  tile.marchId = m.id;
  marchDraft = null; saveState(); closeSheet(); renderMap(); renderHUD();
  toast(`🚩 Marcha en camino · llega en ${fmtTime(m.travel)}`);
}
function returnMarchTroops(m){
  (m.troops || []).forEach(a => { state.troops[a.id] = (state.troops[a.id] || 0) + a.qty; });
  if(typeof troopsRelease === 'function') troopsRelease(m.id, troopsListToMap(m.troops));   // R4.2c: el servidor devuelve a su inventario lo que salió (como máximo)
}
function freeMarchNode(m){ const t = state.realm[m.idx]; if(t && t.marchId === m.id) delete t.marchId; return t; }
function finishMarch(m){
  const tile = freeMarchNode(m);
  returnMarchTroops(m);
  state.marches = state.marches.filter(x => x.id !== m.id);
  if(!state.depositPool) state.depositPool = {food:0, wood:0, stone:0, gold:0};
  state.depositPool[m.res] = (state.depositPool[m.res] || 0) + m.gain;
  { const dg = ensureQuestStats().dayGather; dg[m.res] = (dg[m.res] || 0) + m.gain; }
  if(tile && tile.kind === 'node'){
    tile.amt -= m.gain;
    if(tile.amt <= 0){ state.realm[m.idx] = {r:tile.r, c:tile.c, kind:'empty'}; spawnRealmNode(m.res, m.lv); }   // desaparece y reaparece otro en su zona
  }
  addMail('⛏️ Recolección completada', `Tu marcha trajo <b>${fmtNum(m.gain)} ${esc(resName(m.res))}</b> al Depósito. Las tropas ya están de regreso en tu castillo.`, 'informe', 'recoleccion');
  toast(`⛏️ +${fmtNum(m.gain)} ${resName(m.res)} al Depósito · tropas de regreso`);
  if(state.mapView === 'realm' && !sheetMode) renderMap();
}
function recallMarch(id){
  const m = ensureMarches().find(x => x.id === id); if(!m) return;
  const part = m.phase === 'gather' ? Math.floor(Math.min(m.gain, m.gathered || 0)) : (m.phase === 'back' ? m.gain : 0);   // lo ya recolectado no se pierde
  const tile = freeMarchNode(m); returnMarchTroops(m);
  state.marches = state.marches.filter(x => x.id !== id);
  if(part > 0){
    if(!state.depositPool) state.depositPool = {food:0, wood:0, stone:0, gold:0};
    state.depositPool[m.res] = (state.depositPool[m.res] || 0) + part;
    if(tile && tile.kind === 'node') tile.amt = Math.max(1, tile.amt - part);
  }
  saveState(); closeSheet(); renderMap(); renderHUD(); toast('↩️ Marcha cancelada · tropas devueltas' + (part > 0 ? ` · +${fmtNum(part)} al Depósito` : ''));
}
// Fases de una marcha: 'go' (ida) → 'gather' (recolecta en el nodo) → 'back' (vuelta al castillo) → entrega al Depósito
function tickMarches(dt){
  ensureMarches();
  [...state.marches].forEach(m => {
    let left = dt, guard = 0;
    while(left > 0 && guard++ < 6 && state.marches.indexOf(m) >= 0){
      if(m.phase === 'go'){
        const need = Math.max(0, m.travel - m.t);
        if(left >= need){ left -= need; m.phase = 'gather'; m.t = 0; } else { m.t += left; left = 0; }
      }else if(m.phase === 'gather'){
        const need = Math.max(0, m.gatherSecs - m.t);
        if(left >= need){ left -= need; m.gathered = m.gain; m.phase = 'back'; m.t = 0; }
        else { m.t += left; m.gathered = Math.min(m.gain, m.rate * m.t); left = 0; }
      }else{
        const need = Math.max(0, m.travel - m.t);
        if(left >= need){ left -= need; finishMarch(m); } else { m.t += left; left = 0; }
      }
    }
  });
}
function marchBusyHtml(tile){
  const m = ensureMarches().find(x => x.id === tile.marchId);
  if(!m) return '';
  const r = RES.find(x => x.id === m.res) || RES[0];
  const line = m.phase === 'go' ? `<span>🚩 En camino al nodo</span><b>⏱️ ${fmtTime(Math.max(0, m.travel - m.t))}</b>`
    : m.phase === 'gather' ? `<span>${r.ico} Recolectando ${fmtNum(m.gathered || 0)} / ${fmtNum(m.gain)}</span><b>⏱️ ${fmtTime(Math.max(0, m.gatherSecs - m.t))}</b>`
    : `<span>↩️ Regresando al castillo</span><b>⏱️ ${fmtTime(Math.max(0, m.travel - m.t))}</b>`;
  return `<div class="info-box"><div class="info-row">${line}</div></div>
    <button type="button" class="btn sm danger" onclick="recallMarch('${m.id}')">↩️ Cancelar marcha</button>`;
}

function tickRealmNodes(dt){
  ensureRealmState();
  state.nodeTimer = (state.nodeTimer || 0) + dt;
  let changed = false;
  while(state.nodeTimer >= 10){ state.nodeTimer -= 10; if(fillRealmNodes(state.realm, true)) changed = true; else { state.nodeTimer = 0; break; } }
  if(changed && state.mapView === 'realm' && !sheetMode) renderMap();
}

function huntRealmBarb(idx){
  ensureRealmState();
  const tile = state.realm[idx];
  if(!tile || tile.kind !== 'barb') return;
  const totalT = getTotalTroops();
  if(totalT < 3){
    toast('⚔️ Entrena al menos 3 tropas en Cuarteles para cazar');
    return;
  }
  if(!state.depositPool) state.depositPool = {food:0, wood:0, stone:0, gold:0};
  const bonusAmt = 160 * (tile.lv || 1);
  RES.forEach(r => { state.depositPool[r.id] = (state.depositPool[r.id] || 0) + bonusAmt; });
  walletBattle('camp:' + (tile.lv || 0), tile.gems || 10);   // R4.4e: el servidor pone el importe por nivel de campamento (camp:2/3/4/6), el ritmo y el tope diario
  tile.kind = 'empty';
  saveState();
  closeSheet();
  renderMap();
  renderHUD();
  toast(`🏆 ¡Campamento derrotado! +${bonusAmt} recursos a Depósito y +${tile.gems || 10} 💎`);
}

function getUpgradeCandidate(){
  for(let i = 0; i < state.grid.length; i++){
    const c = state.grid[i];
    if(!c || !c.bld || (c.lv || 0) <= 0 || isPlotBusy(i)) continue;
    const next = c.lv + 1;
    if(next > MAX_CASTLE_LV) continue;
    if(getUpgradeBlocker(c, next)) continue;
    if(getBuildingLimitError(c.bld, next)) continue;
    if(getRequiredBuildings(c.bld, next).some(r => !r.ok)) continue;
    if(!hasRes(getBuildCost(c.bld, next))) continue;
    return {idx:i, cell:c, next};
  }
  return null;
}

function onPlotClick(idx){
  if(isTutLocked() && (state.tutorial.phase !== 'wait' || idx !== tutTargetIdx())) return;
  const cell = state.grid[idx];
  if(!cell) return;
  if(cell.slot && !cell.bld && (cell.need || 1) > getCastleLv()){
    toast(`🔒 Sube el ${bldName('castle')} a Nv. ${cell.need} para construir ${BLD[cell.slot].name}`);
    return;
  }
  if(cell.bld === 'coliseum' && (cell.lv || 0) > 0){
    openColiseumScreen('squad');
    return;
  }
  if(cell.bld === 'prison' && (cell.lv || 0) > 0){
    openPrisonScreen();
    return;
  }
  if(cell.bld === 'wall' && (cell.lv || 0) > 0){
    openSheet('plot', idx);
    return;
  }
  if(cell.bld && (cell.lv || 0) > 0){
    openSheet('plot', idx);
  }else{
    if(cell.slot && BLD[cell.slot]) state.buildCat = BLD[cell.slot].cat;
    openSheet('build', idx);
  }
}

async function startBuild(idx, bldId){
  const cell = state.grid[idx];
  if(!cell) return;
  if(cell.slot && cell.slot !== bldId){
    toast(`📍 Esta parcela es solo para ${BLD[cell.slot].name}`);
    return;
  }
  if(isPlotBusy(idx)){
    toast('⏳ Esta casilla ya está en construcción');
    return;
  }
  const qIdx = getFreeBuildQueueIndex();
  if(qIdx < 0){
    toast('🏗️ Todas las filas de construcción están ocupadas');
    return;
  }
  const targetLv = (cell.bld === bldId && (cell.lv || 0) > 0) ? (cell.lv || 0) + 1 : getFirstLevel(bldId);
  if(targetLv > MAX_CASTLE_LV){
    toast(`👑 Nivel máximo (${MAX_CASTLE_LV}) alcanzado`);
    return;
  }
  const blocker = getUpgradeBlocker(cell, targetLv);
  if(blocker){
    toast(`⚠️ ${blocker}`);
    return;
  }
  if(bldId !== 'castle' && targetLv > getCastleLv()){
    toast(`⚠️ Mejora el ${bldName('castle')} a Nv. ${targetLv} antes`);
    return;
  }
  const limErr = getBuildingLimitError(bldId, targetLv);
  if(limErr){
    toast(`⚠️ ${limErr}`);
    return;
  }
  const cost = getBuildCost(bldId, targetLv);
  if(!hasRes(cost)){
    toast('❌ Recursos insuficientes · mira tu Depósito 🎒');
    openDepositFor(cost);
    return;
  }
  if(resServerMode()){   // R4.3c-2: el SERVIDOR cobra, pone la hora de fin y guarda la obra (no se descuenta nada aquí)
    const sd = await buildStart(idx, bldId, {instant:false});
    if(!sd) return;
    if(!sd.ok){ toast(`⚠️ ${buildErrorText(sd)}`); if(sd.error === 'insufficient_resources') openDepositFor(cost); renderHUD(); return; }
    if(bldId === 'warhall') state.combatBooks = Math.max(0, (state.combatBooks||0) - getSpecialItemCost('warhall', targetLv));
    if(bldId === 'treasury') state.vaultSeals = Math.max(0, (state.vaultSeals||0) - getSpecialItemCost('treasury', targetLv));
    state.mapView = 'castle';
    saveState(); closeSheet(); renderMap(); renderHUD();
    return;
  }
  if(!(await resSpend('build', cost))) return;   // R4.3b: el servidor cobra ANTES de empezar la obra
  if(state.buildQueues[qIdx] || isPlotBusy(idx)){ resRefund(cost); toast('⏳ Esa obra ya estaba ocupada: recursos devueltos'); renderHUD(); return; }   // algo cambió durante la espera
  if(bldId === 'warhall') state.combatBooks = Math.max(0, (state.combatBooks||0) - getSpecialItemCost('warhall', targetLv));
  if(bldId === 'treasury') state.vaultSeals = Math.max(0, (state.vaultSeals||0) - getSpecialItemCost('treasury', targetLv));
  const dur = getBuildDuration(bldId, targetLv);
  state.mapView = 'castle';
  if(dur <= 1){
    cell.bld = bldId;
    cell.lv = targetLv;
    cell.ghost = null;
    clearGhostIfBuilt(bldId);
    saveState();
    closeSheet();
    renderMap();
    renderHUD();
    toast(`🏗️ ${BLD[bldId].name} Nv.${targetLv} construido`);
    return;
  }
  state.buildQueues[qIdx] = {idx, bld:bldId, targetLv, rem:dur, total:dur};
  saveState();
  closeSheet();
  renderMap();
  renderHUD();
}

async function skipBuildQueue(qIdx){
  const task = state.buildQueues[qIdx];
  if(!task) return;
  if(isTutLocked()){ toast('⏳ Solo son 5 segundos, ¡espera un momento!'); return; }
  const gemCost = getSkipGemCost(task);
  if((state.gems || 0) < gemCost){
    toast(`💎 Necesitas ${gemCost} diamantes para omitir`);
    return;
  }
  if(resServerMode()){   // R4.3c-2: el servidor calcula el precio, cobra los 💎 y termina la obra
    const sd = await buildSkip(qIdx);
    if(!sd) return;
    if(!sd.ok) toast(`⚠️ ${buildErrorText(sd)}`);
    saveState(); renderMap(); renderHUD();
    return;
  }
  if(!(await walletSpend(gemCost, 'speedup'))) return;
  if(state.buildQueues[qIdx] !== task) return;
  task.rem = 0;
  finishBuildTask(qIdx);
  saveState();
  renderHUD();
}

async function unlockRow2(){
  if(state.row2Unlocked) return;
  if(getCastleLv() < 10){
    toast(('🏰 Debes alcanzar ' + bldName('castle') + ' Nivel 10 primero'));
    return;
  }
  if((state.gems || 0) < ROW2_GEM_COST){
    toast(`💎 Necesitas ${ROW2_GEM_COST} diamantes`);
    return;
  }
  if(resServerMode()){   // R4.3c-2: el servidor comprueba Castillo Nv. 10 y cobra los 💎
    const sd = await buildUnlockRow2();
    if(!sd) return;
    if(!sd.ok){ toast(`⚠️ ${buildErrorText(sd)}`); return; }
    saveState(); toast('🎉 ¡Segunda fila de construcción desbloqueada!'); renderHUD();
    return;
  }
  if(!(await walletSpend(ROW2_GEM_COST, 'row2_unlock'))) return;
  state.row2Unlocked = true;
  saveState();
  toast('🎉 ¡Segunda fila de construcción desbloqueada!');
  renderHUD();
}

function getEffectText(info, lv){
  if(info.prod){
    return `+${lv * info.baseProd}/s de ${RES.find(r => r.id === info.prod)?.name || info.prod}`;
  }
  if(bldIsTechLab(info)){
    return `Acelera investigación, construcciones, ataque y enfermería`;
  }
  if(info.name === 'Sala de Combate'){
    const rows = lv >= 15 ? 4 : (lv >= 10 ? 3 : (lv >= 5 ? 2 : 1));
    return `Habilita ${rows} fila(s) de combate y desbloquea tropas T4`;
  }
  if(info.name === bldName('treasury')){
    const maxDep = 1000 + (lv - 1) * 1500;
    return `Depósito máx. ${fmtNum(maxDep)} 💎 (+${(lv-1)*2}% interés extra)`;
  }
  if(info.name === bldName('wall')) return `Defensa de la ciudad · ${getWallSlots(lv)} cupo(s) de héroe defensor`;
  if(info.cat === 'forces'){
    return `Entrena tropas (una cola por tipo; el lote máx. es 5 por nivel)`;
  }
  return `+${lv * 250} capacidad de almacén`;
}

function bldIsTechLab(info){
  return info.id === 'techlab';
}

function getRequiredBuildings(bldId, targetLv){
  const reqs = [];
  const castleLv = getCastleLv();
  if(bldId !== 'castle'){
    let needCastle = Math.max(1, targetLv);
    if(bldId === 'techlab') needCastle = Math.max(needCastle, CONFIG.researchCastle);
    if(bldId === 'warhall') needCastle = Math.max(needCastle, CONFIG.warhallCastle);
    if(bldId === 'soulforge') needCastle = Math.max(needCastle, CONFIG.forgeCastle);
    if(bldId === 'prison') needCastle = Math.max(needCastle, CONFIG.prisonCastle);
    if(bldId === 'wall') needCastle = Math.max(needCastle, CONFIG.wallCastle);
    if(bldId === 'treasury') needCastle = Math.max(needCastle, 8);
    reqs.push({
      label: `${bldName('castle')} Nv. ${needCastle}`,
      ok: castleLv >= needCastle,
      curText: `Actual: Nv.${castleLv}`
    });
  }
  if(bldId === 'castle'){
    ['techlab', 'wall'].forEach(id => {
      const c = state.grid.find(x => x && x.bld === id && (x.lv || 0) > 0);
      if(!c) return;
      reqs.push({label: `${bldName(id)} Nv. ${castleLv}`, ok: (c.lv || 0) >= castleLv, curText: `Actual: Nv.${c.lv}`, focus: id});
    });
  }
  if(bldId === 'warhall'){
    const needBooks = getSpecialItemCost('warhall', targetLv);
    const haveBooks = state.combatBooks || 0;
    reqs.push({
      label: `📕 Libros de guerra (${needBooks})`,
      ok: haveBooks >= needBooks,
      curText: `Tienes: ${haveBooks}`
    });
  }
  if(bldId === 'treasury'){
    const needSeals = getSpecialItemCost('treasury', targetLv);
    const haveSeals = state.vaultSeals || 0;
    reqs.push({
      label: `🔏 Sellos de Bóveda (${needSeals})`,
      ok: haveSeals >= needSeals,
      curText: `Tienes: ${haveSeals}`
    });
  }
  return reqs;
}

function getInstantGemCost(cost, dur){
  const resSum = Object.values(cost || {}).reduce((a,b) => a + Number(b || 0), 0);
  return Math.max(10, Math.round(resSum * 0.12) + Math.ceil((dur || 1) * 1.5));
}

async function instantBuildOrUpgrade(idx, bldId){
  if(isTutLocked()){ toast('⏳ En el tutorial todo es gratis y tarda solo 5 segundos'); return; }
  const cell = state.grid[idx];
  if(!cell) return;
  if(cell.slot && cell.slot !== bldId){
    toast(`📍 Esta parcela es solo para ${BLD[cell.slot].name}`);
    return;
  }
  const targetLv = (cell.bld === bldId && (cell.lv || 0) > 0) ? (cell.lv || 0) + 1 : getFirstLevel(bldId);
  if(targetLv > MAX_CASTLE_LV){
    toast(`👑 Nivel máximo (${MAX_CASTLE_LV}) alcanzado`);
    return;
  }
  const limErr = getBuildingLimitError(bldId, targetLv);
  if(limErr){
    toast(`⚠️ ${limErr}`);
    return;
  }
  const reqs = getRequiredBuildings(bldId, targetLv);
  if(reqs.some(r => !r.ok)){
    toast('⚠️ Cumple primero las construcciones requeridas');
    return;
  }
  const cost = getBuildCost(bldId, targetLv);
  if(!hasRes(cost)){
    toast('❌ Recursos insuficientes · mira tu Depósito 🎒');
    openDepositFor(cost);
    return;
  }
  const dur = getBuildDuration(bldId, targetLv);
  const gemCost = getInstantGemCost(cost, dur);
  if((state.gems || 0) < gemCost){
    toast(`💎 Necesitas ${gemCost} diamantes para completar ahora`);
    return;
  }
  if(resServerMode()){   // R4.3c-2: el servidor cobra recursos y 💎 en la misma operación y sube el nivel
    const sd = await buildStart(idx, bldId, {instant:true});
    if(!sd) return;
    if(!sd.ok){ toast(`⚠️ ${buildErrorText(sd)}`); if(sd.error === 'insufficient_resources') openDepositFor(cost); renderHUD(); return; }
    if(bldId === 'warhall') state.combatBooks = Math.max(0, (state.combatBooks||0) - getSpecialItemCost('warhall', targetLv));
    if(bldId === 'treasury') state.vaultSeals = Math.max(0, (state.vaultSeals||0) - getSpecialItemCost('treasury', targetLv));
    state.mapView = 'castle';
    saveState(); closeSheet();
    toast(`⚡ ${BLD[bldId].name} Nv.${targetLv} completado al instante`);
    renderMap(); renderHUD();
    return;
  }
  if(!(await resSpend('instant_build', cost))) return;   // R4.3b: primero los recursos (servidor)…
  if(!(await walletSpend(gemCost, 'speedup'))){ resRefund(cost); renderHUD(); return; }   // …y si los 💎 fallan se devuelven
  if(bldId === 'warhall') state.combatBooks = Math.max(0, (state.combatBooks||0) - getSpecialItemCost('warhall', targetLv));
  if(bldId === 'treasury') state.vaultSeals = Math.max(0, (state.vaultSeals||0) - getSpecialItemCost('treasury', targetLv));
  state.mapView = 'castle';
  cell.bld = bldId;
  cell.lv = targetLv;
  cell.ghost = null;
  clearGhostIfBuilt(bldId);
  saveState();
  closeSheet();
  toast(`⚡ ${BLD[bldId].name} Nv.${targetLv} completado al instante`);
  renderMap();
  renderHUD();
}


function withdrawFromDeposit(resId, amt){
  if(!state.depositPool) state.depositPool = {food:0, wood:0, stone:0, gold:0};
  const avail = Math.floor(state.depositPool[resId] || 0);
  const take = Math.min(avail, Math.max(1, Math.floor(Number(amt) || 0)));
  if(take <= 0){
    toast('📭 No hay recursos disponibles en este depósito');
    return;
  }
  state.depositPool[resId] = avail - take;
  resEarn({[resId]: take}, 'gather');   // R4.3b: el servidor valida el botín recolectado
  saveState();
  renderHUD();
  const rInfo = RES.find(r => r.id === resId);
  toast(`📦 Retirados +${take} ${rInfo ? rInfo.name : resId} del Depósito`);
}

function getBarracksKeyForTroop(troopId){
  return TROOP_TYPE_INFO[troopCategory(troopId)].bld;
}

function isTierLocked(t){
  return (t.tier === 2 && !(isTierUnlocked(2))) ||
    (t.tier === 3 && !(isTierUnlocked(3))) ||
    (t.tier === 4 && (!(isTierUnlocked(4)) || getWarHallLv() <= 0)) ||
    (t.tier === 5 && !(isTierUnlocked(5)));
}

function goToResearch(){
  activeTechBranch = 'army';
  if(!hasBuiltType('techlab')){ focusSlot('techlab'); return; }
  closeSheet();
  openSheet('tech');
}

function getTrainQty(t){
  const max = getTrainBatchSize(troopCategory(t.id));
  const q = Math.floor(Number(trainQty[t.id]) || 1);
  return Math.min(max, Math.max(1, q));
}

function adjTrainQty(troopId, delta){
  const t = TROOPS.find(x => x.id === troopId);
  if(!t) return;
  trainQty[troopId] = Math.min(getTrainBatchSize(troopCategory(troopId)), Math.max(1, getTrainQty(t) + delta));
  renderHUD();
}

function maxTrainQty(troopId){
  trainQty[troopId] = getTrainBatchSize(troopCategory(troopId));
  renderHUD();
}

function finishTrain(cat){
  const tq = state.trainQueues[cat];
  if(!tq) return;
  // R4.2b: con sesión, el SERVIDOR entrega las tropas (troops.js) y solo si ya pasó el tiempo. Sin sesión: modo local.
  if(typeof troopsServerMode === 'function' && troopsServerMode()){ troopsClaim(cat); return; }
  applyTrainedTroops(cat, tq.troopId, tq.qty);
}

/* Entrega un lote ya entrenado: quita la cola, suma las tropas y cuenta para misiones (lo usan finishTrain y troops.js). */
function applyTrainedTroops(cat, troopId, qty){
  qty = Math.max(0, Math.floor(Number(qty) || 0));
  state.trainQueues[cat] = null;
  state.troops[troopId] = (state.troops[troopId] || 0) + qty;
  { const dt = ensureQuestStats().dayTrain; dt[cat] = (dt[cat] || 0) + qty; }
  const tInfo = TROOPS.find(x => x.id === troopId);
  toast(`⚔️ +${qty} ${tInfo ? tInfo.name : 'Tropas'} entrenadas`);
  renderMap();
}

function getTrainSkipGems(tq){
  return Math.max(2, Math.ceil((tq ? tq.rem : 0) / 20));
}

async function skipTrain(cat){
  const tq = state.trainQueues[cat];
  if(!tq) return;
  // R4.2b: con sesión, el servidor calcula el precio, cobra los 💎 y entrega el lote (troops.js)
  if(typeof troopsServerMode === 'function' && troopsServerMode()){ await troopsSkip(cat); return; }
  const gems = getTrainSkipGems(tq);
  if((state.gems || 0) < gems){
    toast(`💎 Necesitas ${gems} diamantes para acelerar`);
    return;
  }
  if(!(await walletSpend(gems, 'speedup'))) return;
  finishTrain(cat);
  saveState();
  renderHUD();
}

async function startTrain(troopId, qty){
  const t = TROOPS.find(x => x.id === troopId);
  if(!t) return;
  const cat = troopCategory(troopId);
  qty = Math.floor(Number(qty != null ? qty : getTrainQty(t)) || 1);
  qty = Math.min(getTrainBatchSize(cat), Math.max(1, qty));
  if(state.trainQueues[cat]){
    toast(`⏳ Ya se están entrenando ${TROOP_TYPE_INFO[cat].name.toLowerCase()} en tus cuarteles. Solo puedes acelerar con 💎`);
    return;
  }
  const reqBld = getBarracksKeyForTroop(troopId);
  if(countBuildingsOfType(reqBld) <= 0){
    toast(getCastleLv() < BARRACKS_UNLOCK_CASTLE
      ? `🏗️ Los cuarteles se desbloquean en ${bldName('castle')} Nv. ${BARRACKS_UNLOCK_CASTLE}`
      : `🏗️ Construye primero un ${BLD[reqBld].name}`);
    return;
  }
  if(t.tier === 2 && !(isTierUnlocked(2))){ toast('🔬 Investiga Tropas T2 en la Sala de Tecnología'); return; }
  if(t.tier === 3 && !(isTierUnlocked(3))){ toast('🔬 Investiga Tropas T3 en la Sala de Tecnología'); return; }
  if(t.tier === 4 && (!(isTierUnlocked(4)) || getWarHallLv() <= 0)){ toast('🎖️ Construye la Sala de Combate e investiga Tropas T4'); return; }
  if(t.tier === 5 && !(isTierUnlocked(5))){ toast('🔬 Investiga Tropas T5 en la Sala de Tecnología'); return; }
  const cost = {};
  Object.keys(t.cost).forEach(k => { cost[k] = trainCostOf(t.cost[k], qty); });
  if(!hasRes(cost)){
    toast('❌ Recursos insuficientes · mira tu Depósito 🎒');
    openDepositFor(cost);
    return;
  }
  if(!(await resSpend('train', cost))) return;   // R4.3b: el servidor cobra los recursos ANTES de encolar
  if(state.trainQueues[cat]){ resRefund(cost); toast('⏳ Ya se están entrenando tropas de ese tipo: recursos devueltos'); renderHUD(); return; }   // algo cambió durante la espera
  const dur = getTrainDuration(t, qty);
  // R4.2b: con sesión, el servidor acepta o rechaza el lote y pone la hora. Si lo rechaza, se devuelven los recursos.
  if(typeof troopsServerMode === 'function' && troopsServerMode()){
    const r = await troopsStart(troopId, qty, dur);
    if(!r){
      resRefund(cost);   // R4.3b: devolución validada por el servidor
      saveState(); renderHUD();
      return;
    }
    state.trainQueues[cat] = {troopId, qty:r.qty, rem:r.rem, total:r.total};
    saveState(); renderMap(); renderHUD();
    return;
  }
  state.trainQueues[cat] = {troopId, qty, rem:dur, total:dur};
  saveState();
  renderMap();
  renderHUD();
}

function getTrainDuration(troop, qty){
  const reduction = Math.min(0.75, getResearchPct('log_train') / 100 + getHeroSpecPct('train_time') / 100);
  return Math.max(1, Math.ceil(troop.timePerUnit * qty * (1 - reduction)));
}

function claimQuest(id){
  const all = [...QUESTS.main, ...QUESTS.daily, ...QUESTS.weekly];
  const q = all.find(x => x.id === id);
  if(!q || !isQuestReady(q)) return;
  const st = ensureQuestStats();
  if(q.period === 'daily') st.dayClaimed.push(id);
  else if(q.period === 'weekly') st.weekClaimed.push(id);
  else state.claimedQuests.push(id);
  walletClaim('q:' + id, q.gems || 0, q.period === 'daily' ? periodKeys().day : q.period === 'weekly' ? periodKeys().week : null);   // R4.4a: el servidor pone el importe y comprueba requisitos; diarias/semanales con su día/lunes
  (q.bags || []).forEach(([rid, sz]) => addBag(rid, sz, 1));
  saveState();
  toast(`🎁 ${q.gems ? `+${q.gems} 💎` : '¡Recompensa!'}${q.bags && q.bags.length ? ` · ${q.bags.length} bolsa${q.bags.length > 1 ? 's' : ''} al Depósito 🎒` : ''}`);
  renderHUD();
}

function getBankTotalRate(plan){
  const extra = Math.max(0, getTreasuryLv() - 1) * 0.02;
  return plan.baseRate + extra;
}

async function investInBank(days, amount){
  const tLv = getTreasuryLv();
  if(tLv <= 0){ toast(('🏦 Construye primero la ' + bldName('treasury') + ' (' + bldName('castle') + ' Nv. 8)')); return; }
  if(state.bankDeposit){ toast('⏳ Ya tienes un depósito activo en la Tesorería'); return; }
  const plan = BANK_PLANS.find(p => p.days === days);
  if(!plan) return;
  const maxDep = getTreasuryMaxDeposit();
  const investAmt = Math.min(maxDep, Math.max(50, Math.floor(Number(amount) || 0)));
  if((state.gems || 0) < investAmt){
    toast(`💎 Necesitas ${investAmt} diamantes`);
    return;
  }
  const bankRef = 'bk' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  if(!(await walletSpend(investAmt, 'bank_deposit', bankRef))) return;
  const rate = getBankTotalRate(plan);
  const now = gameNow();
  // En el simulador 1 día = 60s reales para que puedas probarlo (y también permite cobrar al vencer)
  const durMs = days * 60 * 1000;
  state.bankDeposit = {
    ref: bankRef,
    amount: investAmt,
    days,
    rate,
    payout: Math.round(investAmt * (1 + rate)),
    startAt: now,
    endAt: now + durMs
  };
  saveState();
  toast(`🏦 Invertidos ${investAmt} 💎 a ${days} días (recibirás ${state.bankDeposit.payout} 💎)`);
  renderHUD();
}

async function claimBankDeposit(){
  const dep = state.bankDeposit;
  if(!dep) return;
  if(gameNow() < dep.endAt){
    toast('⏳ El plazo del depósito aún no ha finalizado');
    return;
  }
  if(!dep.ref){ toast('⚠️ Este depósito es anterior a la validación del servidor y no se puede cobrar'); return; }
  if(dep.claiming) return;
  dep.claiming = true;
  walletBank(dep.ref, dep.payout);   // R4.4f: el servidor exige el depósito real, el plazo y paga hasta 3× (RPC bank_claim)
  state.bankDeposit = null;
  saveState();
  toast(`💎 ¡Has reclamado ${dep.payout} diamantes de la Tesorería!`);
  renderHUD();
}

async function buySpecialItem(kind, qty, gemCost){
  if((state.gems || 0) < gemCost){
    toast(`💎 Necesitas ${fmtNum(gemCost)} diamantes`);
    return;
  }
  if(!(await walletSpend(gemCost, 'shop_special'))) return;
  if(kind === 'books'){
    state.combatBooks = (state.combatBooks || 0) + qty;
    toast(`📕 +${fmtNum(qty)} Libros de guerra adquiridos`);
  }else{
    state.vaultSeals = (state.vaultSeals || 0) + qty;
    toast(`🔏 +${fmtNum(qty)} Sellos de Bóveda adquiridos`);
  }
  saveState();
  renderHUD();
}

async function buyGemPack(kind){
  const cap = getMaxCap();
  if(kind === 'res'){
    if((state.gems || 0) < 25){ toast('💎 Necesitas 25 diamantes'); return; }
    if(!(await walletSpend(25, 'gem_pack'))) return;
    const gain = {}; RES.forEach(r => { const cur = state.res[r.id] || 0; gain[r.id] = Math.max(0, Math.min(cap, cur + 250) - cur); });
    resEarn(gain, 'gem_pack');   // R4.3b: el servidor valida el paquete
    toast('📦 +250 de cada recurso');
  }else if(kind === 'troops'){
    if((state.gems || 0) < 35){ toast('💎 Necesitas 35 diamantes'); return; }
    if(typeof troopsServerMode === 'function' && troopsServerMode()){   // R4.2d: el SERVIDOR cobra y entrega el paquete
      const d = await troopsBuyPack(); if(!d) return;
      toast(('⚔️ +' + d.infantry + ' ' + troopTypeName('infantry') + ' y +' + d.artillery + ' ' + troopTypeName('artillery')));
    }else{
      if(!(await walletSpend(35, 'gem_pack'))) return;
      state.troops.infantry = (state.troops.infantry || 0) + 6;
      state.troops.artillery = (state.troops.artillery || 0) + 4;
      toast(('⚔️ +6 ' + troopTypeName('infantry') + ' y +4 ' + troopTypeName('artillery')));
    }
  }
  saveState();
  renderHUD();
}

async function adminAddRes(){ if(!adminAllowed()) return;
  if(typeof resServerMode === 'function' && resServerMode()){   // R4.3b: lo concede el SERVIDOR (solo app_admins)
    if(await resAdminGrant(1000000)) toast('💎 +1M de cada recurso');
    return;
  }
  RES.forEach(r => { state.res[r.id] = (state.res[r.id] || 0) + 1000000; });   // puede superar el tope del almacén
  saveState(); renderHUD(); toast('💎 +1M de cada recurso');
}
function adminAddBags(){ if(!adminAllowed()) return;
  RES.forEach(r => BAG_SIZES.forEach(sz => addBag(r.id, sz, 1)));
  saveState(); renderHUD(); toast('🎒 +1 bolsa de cada tamaño y recurso');
}
function adminFinishTimers(){ if(!adminAllowed()) return;
  let n = 0;
  if(!(typeof resServerMode === 'function' && resServerMode())) [0, 1].forEach(i => { if(state.buildQueues[i]){ finishBuildTask(i); n++; } });   // R4.3c-2: en modo servidor las obras se aceleran con 💎
  TROOP_TYPES.forEach(cat => { if(state.trainQueues[cat]){ finishTrain(cat); n++; } });
  if(state.research && !(typeof techServerMode === 'function' && techServerMode())){ finishResearch(); n++; }   // R4.3d-2: en modo servidor la investigación se acelera con 💎
  if(state.techCooldowns){
    Object.keys(state.techCooldowns).forEach(k => {
      if(state.techCooldowns[k] > gameNow()){ state.techCooldowns[k] = 0; n++; }
    });
  }
  saveState(); renderMap(); renderHUD();
  toast(n ? `⏩ ${n} temporizador(es) terminado(s)` : '⏩ No hay temporizadores activos');
}
function adminCastle(v, absolute = false){ if(!adminAllowed()) return;
  const c = state.grid.find(x => x && x.bld === 'castle');
  if(!c) return;
  c.lv = Math.max(1, Math.min(MAX_CASTLE_LV, absolute ? v : (c.lv || 1) + v));
  saveState(); renderMap(); renderHUD(); toast(`🏰 ${bldName('castle')} Nv.${c.lv}`);
}
function adminToggleHudBtn(){ if(!adminAllowed()) return;
  const on = !document.body.classList.contains('admin-on');
  document.body.classList.toggle('admin-on', on);
  try{ localStorage.setItem('ConquerorofKingdoms_admin', on ? '1' : '0'); }catch(_){}
  renderHUD(); toast(on ? '🛠️ Botón Admin fijo en pantalla' : 'Botón Admin oculto');
}
function adminForceQuests(){ if(!adminAllowed()) return;
  adminQuestForce = !adminQuestForce; renderHUD();
  toast(adminQuestForce ? '📜 Todas las misiones listas para reclamar' : '📜 Misiones con progreso real');
}
function adminResetQuests(){ if(!adminAllowed()) return;
  const st = ensureQuestStats(); st.dayClaimed = []; st.weekClaimed = []; st.dayColiseum = 0; state.claimedQuests = [];
  saveState(); renderHUD(); toast('📜 Misiones reiniciadas (diarias, semanales y principales)');
}
function adminColiseumAttempts(){ if(!adminAllowed()) return;
  const col = ensureColiseumState(); col.dailyAttemptsLeft = 99;
  saveState(); renderHUD(); if(typeof renderColiseumScreen === 'function') try{ renderColiseumScreen(); }catch(_){}
  toast('🏟️ 99 intentos de Coliseo');
}
function adminColiseumRank(r){ if(!adminAllowed()) return;
  const col = ensureColiseumState(); const old = col.rank;
  const other = col.bots.find(b => b.rank === r); if(other) other.rank = old;
  col.rank = r; refreshColiseumRivals(true);
  saveState(); renderHUD(); if(typeof renderColiseumScreen === 'function') try{ renderColiseumScreen(); }catch(_){}
  toast(`🏟️ Puesto del Coliseo: #${r}`);
}
function adminFinishMarches(){ if(!adminAllowed()) return;
  const n = ensureMarches().length; [...state.marches].forEach(finishMarch);
  saveState(); renderMap(); renderHUD(); toast(n ? `🚩 ${n} marcha(s) completadas` : '🚩 No hay marchas activas');
}
async function adminAllTroops(){ if(!adminAllowed()) return;
  if(typeof troopsServerMode === 'function' && troopsServerMode()){   // R4.2d: con sesión, las concede el SERVIDOR (troops_admin_grant)
    if(await troopsAdminGrantAll()){ renderHUD(); toast('⚔️ +1,000 tropas de cada tipo y tier (servidor)'); }
    return;
  }
  TROOPS.forEach(t => { state.troops[t.id] = (state.troops[t.id] || 0) + 1000; });
  saveState(); renderHUD(); toast('⚔️ +1,000 tropas de cada tipo y tier');
}
function adminToggleSpeed(){ if(!adminAllowed()) return;
  DEBUG.speed = DEBUG.speed > 1 ? 1 : 100;
  document.body.classList.toggle('speed100', DEBUG.speed > 1);
  renderHUD(); toast(DEBUG.speed > 1 ? '⏩ Velocidad 100x activada' : 'Velocidad normal');
}
/* QUÉ ES: Pergamino de Traslado (150 💎). Antes era un onclick suelto en index.html; ahora cobra el servidor. */
async function buyRelocateScroll(){
  if((state.gems || 0) < 150){ toast('💎 Necesitas 150 diamantes'); return; }
  if(!(await walletSpend(150, 'shop_item'))) return;
  state.relocateScrolls = (state.relocateScrolls || 0) + 1; saveState(); renderHUD(); toast('📜 +1 Pergamino de Traslado');
}
async function addTestGems(){ if(!adminAllowed()) return;
  if(await walletAdminGrant(2000)) toast('💎 +2,000 diamantes');
}
function resetGame(){
  localStorage.removeItem(SAVE_KEY);
  state = defaultState();
  depositNeed = null; depositReturn = null;
  saveState();
  centerOnCastle();
  renderMap();
  renderHUD();
  closeSheet();
  toast('🔄 Reiniciado');
}

function getMilitaryDone(){ return MIL_NODE_IDS.reduce((a, id) => a + Math.min(MIL_MAXLV, Number(state.tech[id] || 0)), 0); }
function isMilitaryTreeDone(){ return getMilitaryDone() >= MIL_TOTAL_LEVELS; }

function getNodeValueAtLv(node, lv){
  if(lv <= 0) return 0;
  let total = 0;
  for(let i = 1; i <= lv; i++){
    total += (node.basePct || 1) + (i - 1) * (node.stepPct || 0);
  }
  return total;
}

function getResearchPct(nodeId){
  const milAvg = (prefix) => MIL_TYPES.reduce((a, t) => a + getResearchPct(prefix + '_' + t.k), 0) / MIL_TYPES.length;
  if(nodeId === 'army_atk') return Math.round(getResearchPct('sq_atk') + milAvg('atk'));
  if(nodeId === 'army_def') return Math.round(milAvg('def'));
  if(nodeId === 'army_hp') return Math.round(milAvg('hp'));
  const node = BRANCH_NODES.find(n => n.id === nodeId);
  return node ? getNodeValueAtLv(node, Number(state.tech?.[nodeId] || 0)) : 0;
}

function isBranchNodeUnlocked(node){
  const t = state.tech || {};
  if(node.reqMilitary && !isMilitaryTreeDone()) return false;
  if(node.reqParent){
    const par = BRANCH_NODES.find(n => n.id === node.reqParent);
    if(!par || (t[par.id] || 0) < par.maxLv) return false;
  }
  if(node.reqNode && !(t[node.reqNode] > 0)) return false;
  if(node.reqWarHall && getWarHallLv() <= 0) return false;
  return true;
}

// Costes de investigación: suben con el nivel y con el escalón (tier) del nodo; los niveles finales cuestan millones
function getNodeCostForLv(node, nextLv){
  const c = getNodeCostForLvBase(node, nextLv), f = 1 - Math.min(0.4, getHeroSpecPct('research_cost') / 100);   // especialidad de héroes: menor coste de investigación
  if(f < 1) Object.keys(c).forEach(k => { c[k] = Math.ceil(c[k] * f); });
  return c;
}
function getNodeCostForLvBase(node, nextLv){
  const tier = node.tier || (node.mil ? 1 + (node.row || 0) : 1);
  if(node.cost){
    const mult = Math.pow(1.38, Math.max(0, nextLv - 1)) * (tier >= 2 ? Math.pow(tier, 3) * 10 : 1);
    return Object.fromEntries(Object.entries(node.cost).map(([key, value]) => [key, Math.ceil(value * mult)]));
  }
  const rKey = node.resKey || 'food';
  const secKey = rKey === 'food' ? 'wood' : (rKey === 'wood' ? 'stone' : 'gold');
  const mult = 300 * Math.pow(3.4, tier - 1) * Math.pow(4, Math.max(0, nextLv - 1));
  return {
    [rKey]: Math.ceil(mult),
    [secKey]: Math.ceil(mult * 0.6)
  };
}

// Duración de una investigación (una sola a la vez)
function getTechCooldownSec(nextLv){
  const red = Math.min(0.7, getResearchPct('log_tech') / 100 + getHeroSpecPct('research_time') / 100 + titleMod('research'));
  return Math.max(10, Math.round(25 * Math.pow(1.5, Math.max(0, nextLv - 1)) * (1 - red)));
}

function getActiveTechCooldown(nodeId){
  const r = state.research;
  return (r && r.nodeId === nodeId) ? Math.max(0, Math.ceil(r.rem)) : 0;
}

function getResearchSkipGems(r){
  return Math.max(3, Math.ceil((r ? r.rem : 0) / 10));
}

function finishResearch(){
  const r = state.research;
  if(!r) return;
  if(typeof techServerMode === 'function' && techServerMode()){ techClaim(); return; }   // R4.3d-2: el SERVIDOR decide si ya terminó y sube el nivel
  state.research = null;
  const node = BRANCH_NODES.find(n => n.id === r.nodeId);
  if(!node) return;
  state.tech[r.nodeId] = r.nextLv;
  const unlockKey = ({army_t2:'tier2Unlock', army_t3:'tier3Unlock', army_t4:'tier4Unlock', army_t5:'tier5Unlock'})[r.nodeId];
  if(unlockKey) state.tech[unlockKey] = r.nextLv;
  toast(`✅ ${node.name} Nv.${r.nextLv} completado`);
  if(techScreenOpen) renderTechScreen();
  if(selectedTechId) renderTechDetailModal();
}

async function skipResearch(){
  const r = state.research;
  if(!r) return;
  const gems = getResearchSkipGems(r);
  if((state.gems || 0) < gems){
    toast(`💎 Necesitas ${gems} diamantes para acelerar`);
    return;
  }
  if(typeof techServerMode === 'function' && techServerMode()){   // R4.3d-2: el servidor calcula el precio, cobra los 💎 y termina la investigación
    const sd = await techSkip();
    if(!sd) return;
    if(!sd.ok) toast(`⚠️ ${techErrorText(sd)}`);
    saveState(); renderHUD(); techRefreshScreens();
    return;
  }
  if(!(await walletSpend(gems, 'speedup'))) return;
  finishResearch();
  saveState();
  renderHUD();
  if(techScreenOpen) renderTechScreen();
}

async function doResearchNode(nodeId, instant = false){
  const node = BRANCH_NODES.find(n => n.id === nodeId);
  if(!node) return;
  if(!isBranchNodeUnlocked(node)){
    toast(node.reqWarHall && getWarHallLv() <= 0
      ? '🔒 Construye primero la Sala de Combate'
      : '🔒 Completa los requisitos de esta investigación');
    return;
  }
  const curLv = state.tech[nodeId] || 0;
  if(curLv >= node.maxLv){
    toast('✨ Ya alcanzó su nivel máximo');
    return;
  }
  if(state.research){
    const cur = BRANCH_NODES.find(n => n.id === state.research.nodeId);
    toast(`⏳ Ya estás investigando «${cur ? cur.name : 'otra tecnología'}». Solo puedes hacer una a la vez`);
    return;
  }
  const nextLv = curLv + 1;
  const cost = getNodeCostForLv(node, nextLv);
  if(!hasRes(cost)){
    toast('❌ Recursos insuficientes · mira tu Depósito 🎒');
    openDepositFor(cost);
    return;
  }
  const dur = getTechCooldownSec(nextLv);
  const gemCost = 10 + nextLv * 5 + Math.ceil(dur / 10);
  if(instant){
    if((state.gems || 0) < gemCost){
      toast(`💎 Necesitas ${gemCost} diamantes`);
      return;
    }
  }
  if(typeof techServerMode === 'function' && techServerMode()){   // R4.3d-2: el servidor comprueba requisitos, cobra recursos y 💎 en la misma operación
    const sd = await techStart(nodeId, {instant});
    if(!sd) return;
    if(!sd.ok){
      toast(`⚠️ ${techErrorText(sd)}`);
      if(sd.error === 'insufficient_resources') openDepositFor(cost);
      renderHUD(); techRefreshScreens();
      return;
    }
    if(instant) toast(`⚡ ${node.name} Nv.${nextLv} completado al instante`);
    else toast(`🔬 Investigando ${node.name} Nv.${nextLv} · ${fmtTime(sd.total || dur)}`);
    saveState(); renderHUD(); renderTechScreen(); renderTechDetailModal();
    return;
  }
  if(!(await resSpend('research', cost))) return;   // R4.3b: primero los recursos (servidor)
  if(state.research){ resRefund(cost); toast('⏳ Ya hay una investigación en curso: recursos devueltos'); renderHUD(); return; }   // algo cambió durante la espera
  if(instant && !(await walletSpend(gemCost, 'speedup'))){ resRefund(cost); renderHUD(); return; }   // si los 💎 fallan se devuelven los recursos
  state.research = {nodeId, nextLv, rem:dur, total:dur};
  if(instant) finishResearch();
  else toast(`🔬 Investigando ${node.name} Nv.${nextLv} · ${fmtTime(dur)}`);
  saveState();
  renderHUD();
  renderTechScreen();
  renderTechDetailModal();
}

function getHeroById(id){
  const legacyMap = HERO_LEGACY_MAP;
  const cleanId = legacyMap[id] || id;
  return HEROES.find(h => h.id === cleanId) || HEROES[0];
}

function getHeroXpNeeded(lv){   // progresivo por nivel: base × nivel^exp (ver HERO_XP_CFG)
  return Math.max(1, Math.round(HERO_XP_CFG.base * Math.pow(Math.max(1, Number(lv) || 1), HERO_XP_CFG.exp)));
}

function getHeroStats(heroId, customLv = null, customEvo = null){
  ensureHeroState();
  const h = getHeroById(heroId);
  const prog = state.heroRoster[h.id] || {lv:1, xp:0, evo:0};
  const lv = customLv != null ? Math.max(1, customLv) : prog.lv;
  const evo = customEvo != null ? customEvo : (prog.evo || 0);
  const m = 1 + CONFIG.evoStatBonus * evo;
  const multLv = lv - 1;
  return {
    ...h,
    lv,
    evo,
    xp: prog.xp,
    xpNext: getHeroXpNeeded(lv),
    atk: Math.round((h.base.atk + h.growth.atk * multLv) * m),
    def: Math.round((h.base.def + h.growth.def * multLv) * m),
    hp: Math.round((h.base.hp + h.growth.hp * multLv) * m),
    spd: Number((h.base.spd + h.growth.spd * multLv).toFixed(2))
  };
}

function grantHeroXp(heroId, amount){
  ensureHeroState();
  const prog = state.heroRoster[heroId];
  if(!prog) return false;
  prog.xp += amount;
  let leveled = false;
  while(prog.xp >= getHeroXpNeeded(prog.lv) && prog.lv < heroLvCap()){
    prog.xp -= getHeroXpNeeded(prog.lv);
    prog.lv++;
    leveled = true;
  }
  return leveled;
}

function trainHeroWithBook(heroId){
  ensureHeroState(); ensureSummonState();
  if(!isHeroOwned(heroId)) return toast('🔒 Aún no tienes este héroe');
  if(state.heroRoster[heroId].lv >= heroLvCap()){
    toast(`⬆️ Nivel máximo para ${bldName('castle')} Nv.${getCastleLv()} (${heroLvCap()}). Sube el ${bldName('castle')}.`);
    return;
  }
  if((state.items.valor_tome || 0) <= 0){
    toast(`⚠️ Necesitas ${itemArt('valor_tome')} ${itemName('valor_tome')}`);
    return;
  }
  state.items.valor_tome--;
  const h = getHeroById(heroId);
  const up = grantHeroXp(heroId, 45);
  saveState();
  toast(up ? `🎉 ¡${h.name} subió a Nv.${state.heroRoster[heroId].lv}!` : `${itemArt('valor_tome')} ${h.name} ganó +45 XP`);
  if(coliseumUI.open) renderColiseumScreen();
  heroesDirty = true;
  refreshHeroModal();
  renderHUD();
}

function getColiseumUnlockedSlots(castleLv = getCastleLv()){
  return CONFIG.coliseumSlots;   // 5 espacios independientes del Castillo
}

function getSlotRequiredCastleLv(slotIdx){
  return 1;
}

function buildColiseumBots(){
  const prefixes = ['Sir','Lord','Duque','Barón','Conde','Capitán','Maestre','Guardia','Paladín','Comandante','Vanguardia','Caballero','Centinela','Heraldo','Templario'];
  const names = ['Aldric','Gideon','Rowan','Vaelen','Thorne','Cassian','Draven','Beric','Caelum','Orin','Garrick','Lucian','Soren','Kael','Roderick','Tarian','Magnus','Cedric','Valen','Darian','Corvus','Alaric','Bram','Gawain','Tristan'];
  const bots = [];
  for(let rank = 1; rank <= 999; rank++){
    const tier = Math.max(0, Math.floor((1000 - rank) / 100)); // 0..9
    const squadSize = rank <= 60 ? 5 : rank <= 220 ? 4 : rank <= 500 ? 3 : rank <= 820 ? 2 : 1;
    const {heroLv, heroEvo} = botScaling(rank);
    const pool = [...HEROES];
    // determinista pero variado por puesto
    const rot = rank % pool.length;
    const rotated = pool.slice(rot).concat(pool.slice(0, rot));
    const squad = rotated.slice(0, squadSize).map(h => h.id);
    const pName = `${prefixes[(rank * 7) % prefixes.length]} ${names[(rank * 13) % names.length]} #${rank}`;
    const score = 1000 + (1000 - rank) * 3;
    bots.push({
      id: `bot_${rank}`,
      isBot: true,
      name: pName,
      rank,
      score,
      heroLv,
      heroEvo,
      squad
    });
  }
  return bots;
}

function getActiveColiseumSquad(){
  const col = ensureColiseumState();
  const unlocked = getColiseumUnlockedSlots();
  const active = [];
  for(let i = 0; i < unlocked; i++){
    if(col.squad[i]) active.push(col.squad[i]);
  }
  return active;
}

function moveColiseumSlot(slotIdx, dir){
  const col = ensureColiseumState();
  const unlocked = getColiseumUnlockedSlots();
  const target = slotIdx + dir;
  if(slotIdx < 0 || slotIdx >= unlocked || target < 0 || target >= unlocked) return;
  const tmp = col.squad[slotIdx];
  col.squad[slotIdx] = col.squad[target];
  col.squad[target] = tmp;
  saveState();
  renderColiseumScreen();
}
function avatarOfEntry(e){ return e.id === 'player' ? '👑' : BOT_AVATARS[(parseInt(String(e.id).slice(4)) * 7) % BOT_AVATARS.length]; }
function getRankingEntryByRank(rank){
  const col = ensureColiseumState();
  if(rank === col.rank){
    return {
      id:'player',
      isBot:false,
      name: col.playerName || 'Comandante',
      rank: col.rank,
      score: col.score,
      squad: getActiveColiseumSquad()
    };
  }
  const bot = col.bots.find(b => b.rank === rank);
  if(bot) return bot;
  return col.bots[col.bots.length - 1];
}

function refreshColiseumRivals(silent = false){
  const col = state.coliseum;
  const myRank = col.rank;
  if(myRank <= 1){
    // Puesto 1 puede desafiar a los puestos 2, 3, 4 y 5 para defender su trono
    col.rivals = [2, 3, 4, 5].filter(r => r <= 1000);
    if(!silent) toast(('🔄 Rivales del ' + bldName('coliseum') + ' actualizados'));
    return;
  }
  // El primer rival debe estar como máximo 10 puestos por encima del jugador
  const minRank = Math.max(1, myRank - 10);
  const candidates = [];
  for(let r = minRank; r < myRank; r++) candidates.push(r);
  // Mezclar candidatos cercanos
  for(let i = candidates.length - 1; i > 0; i--){
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  const picked = candidates.slice(0, 4).sort((a, b) => a - b);
  // Garantizar estrictamente que el primero esté <= 10 puestos arriba
  if(picked.length > 0 && (myRank - picked[0]) > 10){
    picked[0] = minRank;
  }
  for(let r = myRank + 1; picked.length < 4 && r <= 1000; r++) picked.push(r);
  col.rivals = picked;
  saveState();
  if(!silent){
    toast('🔄 Lista de 4 rivales actualizada');
    renderColiseumScreen();
  }
}

function getDailyRewardForRank(rank){
  return COLISEUM_DAILY_REWARDS.find(t => rank >= t.min && rank <= t.max) || COLISEUM_DAILY_REWARDS[COLISEUM_DAILY_REWARDS.length - 1];
}

function claimColiseumDailyReward(){
  const col = ensureColiseumState();
  const list = col.pending || [];
  if(!list.length){ toast('✅ Sin recompensas pendientes. Se entregan al cierre diario (00:00)'); return; }
  const total = list.reduce((a, x) => a + x.gems, 0);
  col.pending = [];
  // R4.4e: una reclamación por día pendiente; el servidor pone el importe por tramo de puesto (cold:1..9), acepta días de los últimos 14 y paga 1 por día
  list.forEach(x => { const ti = COLISEUM_DAILY_REWARDS.findIndex(t => (Number(x.rank) || 1001) >= t.min && (Number(x.rank) || 1001) <= t.max); walletClaim('cold:' + ((ti < 0 ? COLISEUM_DAILY_REWARDS.length : ti + 1)), x.gems, x.day); });
  saveState(); renderHUD();
  toast(`🏆 Recompensa del ${bldName('coliseum')}: +${total} 💎`);
  renderColiseumScreen();
}

function getColiseumUnitPower(heroId, lv, evo){
  const st = getHeroStats(heroId, lv, evo);
  return Math.round(st.atk * 3.2 + st.def * 2.5 + st.hp * 0.45);
}

function spawnBattleSide(heroIds, side, customLv = null, customEvo = null){
    const count = heroIds.length;
    const units = heroIds.map((hid, idx) => {
      const st = getHeroStats(hid, customLv, customEvo);
      const yStep = 100 / (count + 1);
      return {
        uid: `${side}_${idx}_${hid}`,
        side,
        heroId: st.id,
        name: st.name,
        role: st.role,
        ico: st.ico,
        color: st.color,
        lv: st.lv,
        range: st.range,
        maxHp: st.hp,
        hp: st.hp,
        atk: st.atk,
        def: st.def,
        baseSpd: st.spd,
        energy: 25,
        shield: 0,
        stunTimer: 0,
        slowTimer: 0,
        rageTimer: 0,
        magicBonus: 0,
        basicCount: 0,
        passiveShieldUsed: false,
        cd1: 1.4 + idx * 0.35,
        cd2: 2.8 + idx * 0.4,
        atkTimer: 0.4 + idx * 0.15,
        x: side === 'ally' ? 14 : 86,
        y: Math.round(yStep * (idx + 1)),
        anim: '',
        fxText: '',
        dmgDealt: 0,
        healingDone: 0,
        skillsUsed: [],
        dodge: 0, weakTimer: 0, hitT: 0, nextShot: 0, stacks: 0, combo: 0, lastT: 0,
        dotTimer: 0, dotDps: 0, dotAcc: 0, buffTimer: 0, buffPct: 0, drTimer: 0, drPct: 0, markTimer: 0, auraT: 0, rivalFx: 0,
        pierce: false, fxTarget: null,
        skillBonus: side === 'ally' ? heroSpecPctOf(st.id, 'skill_dmg') / 100 : 0,   // especialidad: daño de habilidades (solo tu bando)
        synergy: ''
      };
    });
    applySynergy(units);
    return units;
}

function startColiseumBattle(rivalRank){
  const col = ensureColiseumState();
  const activeIds = getActiveColiseumSquad();
  if(activeIds.length === 0){
    toast(('⚠️ Selecciona al menos 1 héroe en tu escuadrón del ' + bldName('coliseum')));
    coliseumUI.tab = 'squad';
    renderColiseumScreen();
    return;
  }
  const rival = getRankingEntryByRank(rivalRank);
  if(!rival) return;

  // Cada ataque (bot o jugador) consume intentos del Coliseo; se reinician a las 00:00 hora de Perú
  if(col.dailyAttemptsLeft < CONFIG.coliseumAttemptCost){
    toast('⏳ Sin intentos hoy. Se reinician a las 00:00 (hora de Perú)');
    return;
  }
  col.dailyAttemptsLeft -= CONFIG.coliseumAttemptCost;
  saveState();

  const spawnSide = spawnBattleSide;

  const allies = spawnSide(activeIds, 'ally', null);
  const enemies = spawnSide(rival.squad, 'enemy', rival.heroLv || 1, rival.heroEvo || 0);

  coliseumUI.battle = {
    active: true,
    finished: false,
    won: null,
    elapsed: 0,
    maxDuration: 60,
    rivalRank: rival.rank,
    rivalName: rival.name,
    rivalIsBot: !!rival.isBot,
    rivalAvatar: avatarOfEntry(rival),
    units: [...allies, ...enemies],
    floats: [],
    banner: `⚔️ ¡Inicia el duelo contra ${rival.name} (Puesto #${rival.rank})!`,
    events: [`0.0s · Inicio del combate vs ${rival.name} (#${rival.rank})`],
    rewardSummary: ''
  };
  coliseumUI.tab = 'arena';
  renderColiseumScreen();
}

function logColiseumEvent(b, text){
  const t = `${b.elapsed.toFixed(1)}s · ${text}`;
  b.banner = text;
  b.events.unshift(t);
  if(b.events.length > 40) b.events.pop();
}

function dealColiseumDamage(b, attacker, target, rawDmg, opts = {}){
  if(!target || target.hp <= 0) return 0;
  if(target.dodge > 0){ addBattleFloat(b, target.x, target.y - 4, '💨 Esquiva', '#c4b5fd'); return 0; }
  if(attacker.weakTimer > 0) rawDmg *= 0.8;
  rawDmg = applyHeroDamageMods(b, attacker, target, rawDmg, opts);
  const defFactor = (opts.ignoreDef || attacker.pierce) ? 0.7 : 1.0;
  const effDef = target.def * defFactor;
  const magicMult = 1 + (attacker.magicBonus || 0);
  let dmg = Math.max(8, Math.round((rawDmg * magicMult) * (100 / (100 + effDef * 1.35))));

  if(target.heroId === 'thane') dmg = Math.round(dmg * (target.hp <= target.maxHp * 0.5 ? 0.8 : 0.88));   // Muralla de Piedra
  if(target.drTimer > 0) dmg = Math.max(1, Math.round(dmg * (1 - target.drPct)));
  target.hitT = 0.3;
  if(target.shield > 0){
    const abs = Math.min(target.shield, dmg);
    target.shield -= abs;
    dmg -= abs;
    if(abs > 0) addBattleFloat(b, target.x, target.y - 8, `🛡️-${abs}`, '#93c5fd');
  }
  target.hp = Math.max(0, target.hp - dmg);
  attacker.dmgDealt += dmg;
  target.energy = Math.min(100, target.energy + 9);
  if(dmg > 0){
    addBattleFloat(b, target.x, target.y - 4, `${opts.crit ? '💥' : '-'}${dmg}`, opts.crit ? '#fde047' : '#fca5a5');
  }

  // Contragolpe Magistral (Florentino)
  if(target.heroId === 'florentino' && dmg > 0 && target.hp > 0 && attacker.hp > 0 && !opts.noCounter && Math.random() < 0.2){
    addBattleFloat(b, target.x, target.y - 10, '↩️ Contragolpe', '#7dd3fc');
    dealColiseumDamage(b, target, attacker, target.atk * 0.6, {noCounter:true});
  }
  // Pasiva Thane: escudo al caer bajo 50% HP
  if(target.heroId === 'thane' && !target.passiveShieldUsed && target.hp > 0 && target.hp <= target.maxHp * 0.5){
    target.passiveShieldUsed = true;
    const sh = Math.round(target.maxHp * 0.22);
    target.shield += sh;
    target.fxText = '🛡️ Voluntad';
    logColiseumEvent(b, `🛡️ Pasiva de Thane activada (+${sh} Escudo)`);
  }

  if(target.hp <= 0){
    target.fxText = '💀 Caído';
    logColiseumEvent(b, `💀 ${target.name} (${target.side === 'ally' ? 'Aliado' : 'Rival'}) ha sido derrotado`);
  }
  return dmg;
}

function tickColiseumBattle(dt){
  const b = coliseumUI.battle;
  if(!b || !b.active || b.finished) return;

  b.elapsed += dt;
  if(!b.synLogged){   // sinergias de aliados y rivalidades, visibles en el registro del combate
    b.synLogged = true;
    b.units.forEach(u => {
      if(u.synergy) logColiseumEvent(b, `🤝 Sinergia: ${u.name} + ${u.synergy} (+${Math.round(SYNERGY_ATK * 100)}% ATK, +${Math.round(SYNERGY_DEF_HP * 100)}% DEF/Vida)`);
      const en = getHeroById(u.heroId).enemy;
      const foe = en && b.units.find(x => x.side !== u.side && x.heroId === en);
      if(foe) logColiseumEvent(b, `🔥 Rivalidad: ${u.name} vs ${foe.name} (+${Math.round(RIVAL_DMG * 100)}% de daño)`);
    });
  }
  b.floats.forEach(f => f.ttl -= dt);
  if(b.ultFx){ b.ultFx.ttl -= dt; if(b.ultFx.ttl <= 0) b.ultFx = null; }
  b.floats = b.floats.filter(f => f.ttl > 0);

  const allies = b.units.filter(u => u.side === 'ally' && u.hp > 0);
  const enemies = b.units.filter(u => u.side === 'enemy' && u.hp > 0);

  if(allies.length === 0 || enemies.length === 0 || b.elapsed >= b.maxDuration){
    finishColiseumBattle(allies.length > 0 && enemies.length === 0);
    return;
  }

  b.units.forEach(u => {
    if(u.hp <= 0) return;
    u.cd1 = Math.max(0, u.cd1 - dt);
    u.cd2 = Math.max(0, u.cd2 - dt);
    if(u.stunTimer > 0) u.stunTimer = Math.max(0, u.stunTimer - dt);
    if(u.slowTimer > 0) u.slowTimer = Math.max(0, u.slowTimer - dt);
    if(u.rageTimer > 0) u.rageTimer = Math.max(0, u.rageTimer - dt);
    if(u.weakTimer > 0) u.weakTimer = Math.max(0, u.weakTimer - dt);
    if(u.buffTimer > 0) u.buffTimer = Math.max(0, u.buffTimer - dt);
    if(u.drTimer > 0) u.drTimer = Math.max(0, u.drTimer - dt);
    if(u.markTimer > 0) u.markTimer = Math.max(0, u.markTimer - dt);
    if(u.dotTimer > 0){   // sangrado
      u.dotTimer = Math.max(0, u.dotTimer - dt); u.dotAcc += dt;
      if(u.dotAcc >= 1){
        u.dotAcc -= 1; u.hp = Math.max(0, u.hp - u.dotDps);
        addBattleFloat(b, u.x, u.y - 4, `🩸-${u.dotDps}`, '#f87171');
        if(u.hp <= 0){ u.fxText = '💀 Caído'; logColiseumEvent(b, `💀 ${u.name} (${u.side === 'ally' ? 'Aliado' : 'Rival'}) cae desangrado`); return; }
      }
    }
    if(u.heroId === 'rouie'){   // Melodía Vital: cura al aliado más herido cada 3s
      u.auraT += dt;
      if(u.auraT >= 3){
        u.auraT -= 3;
        const low = b.units.filter(x => x.side === u.side && x.hp > 0).sort((a, c) => (a.hp / a.maxHp) - (c.hp / c.maxHp))[0];
        if(low && low.hp < low.maxHp){ const hh = Math.round(low.maxHp * 0.03); low.hp = Math.min(low.maxHp, low.hp + hh); u.healingDone += hh; addBattleFloat(b, low.x, low.y - 6, `+${hh}🎵`, '#5eead4'); }
      }
    }
    if(u.hitT > 0) u.hitT = Math.max(0, u.hitT - dt);
    if(u.dodge > 0){
      u.dodge -= dt; u.fxText = '💨 Esquiva';
      if(u.dodge <= 0){
        u.dodge = 0;
        const ft = b.units.filter(x => x.side !== u.side && x.hp > 0).sort((a, c) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(c.x - u.x, c.y - u.y))[0];
        if(ft){ dealColiseumDamage(b, u, ft, u.atk * getHeroById(u.heroId).s2.mult, {crit:true}); u.rageTimer = 2; logColiseumEvent(b, `⚡ ${u.name} contraataca tras esquivar`); }
      }
      return;
    }

    if(u.stunTimer > 0){
      u.fxText = '💫 Aturdido';
      return;
    }else if(u.slowTimer > 0){
      u.fxText = '❄️ Lento';
    }else if(u.shield > 0){
      u.fxText = `🛡️ ${u.shield}`;
    }else if(u.rageTimer > 0){
      u.fxText = '⚡ Furia';
    }else{
      u.fxText = '';
    }

    const foes = b.units.filter(x => x.side !== u.side && x.hp > 0);
    const friends = b.units.filter(x => x.side === u.side && x.hp > 0);
    if(foes.length === 0) return;

    // Elegir objetivo más cercano
    foes.sort((a, c) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(c.x - u.x, c.y - u.y));
    const target = foes[0];
    const distPx = Math.hypot((target.x - u.x) * 3.4, (target.y - u.y) * 2.2);

    // Movimiento hacia rango de ataque
    if(distPx > u.range * 0.42){
      const dirX = u.side === 'ally' ? 1 : -1;
      const moveStep = (u.range < 100 ? 18 : 10) * dt * (u.heroId === 'aya' ? 1.25 : 1) * (u.slowTimer > 0 ? 0.7 : 1);
      u.x = Math.max(10, Math.min(90, u.x + dirX * moveStep));
      const dy = target.y - u.y;
      u.y += Math.sign(dy) * Math.min(Math.abs(dy), 12 * dt);
      return;
    }

    const heroCfg = getHeroById(u.heroId);

    // 1. Habilidad Definitiva (100 Energía)
    if(u.energy >= 100){
      u.energy = 0;
      u.anim = 'ulting';
      setTimeout(() => { u.anim = ''; }, 350);
      u.skillsUsed.push(heroCfg.ult.name);
      u.pierce = !!(heroCfg.ult.fx && heroCfg.ult.fx.ignoreDef);
      b.ultFx = {ico:heroArt(u.heroId), name:heroCfg.ult.name, hero:u.name, ttl:1.3};
      if(u.heroId === 'veera') u.magicBonus = Math.min(0.4, u.magicBonus + 0.08);

      if(heroCfg.ult.zone){
        foes.forEach(f => { dealColiseumDamage(b, u, f, u.atk * heroCfg.ult.mult); f.slowTimer = Math.max(f.slowTimer, heroCfg.ult.slow); f.weakTimer = heroCfg.ult.weak; });
        logColiseumEvent(b, `🌌 ${u.name} abre ${heroCfg.ult.name}: enemigos lentos y debilitados`);
      }else if(heroCfg.ult.healMult){
        const healAmt = Math.round(u.atk * heroCfg.ult.healMult);
        friends.forEach(f => {
          f.hp = Math.min(f.maxHp, f.hp + healAmt);
          f.shield += Math.round(f.maxHp * (heroCfg.ult.shieldPct || 0.15));
          u.healingDone += healAmt;
          addBattleFloat(b, f.x, f.y - 6, `+${healAmt}💚`, '#4ade80');
        });
        logColiseumEvent(b, `🌟 ${u.name} usa DEF: ${heroCfg.ult.name} (Cura + Escudo grupal)`);
      }else if(heroCfg.ult.aoe){
        foes.forEach(f => { dealColiseumDamage(b, u, f, u.atk * heroCfg.ult.mult, {crit:true}); if(heroCfg.ult.stun) f.stunTimer = Math.max(f.stunTimer, heroCfg.ult.stun); });
        logColiseumEvent(b, `🌟 ${u.name} desata DEF en área: ${heroCfg.ult.name}`);
      }else{
        const hits = heroCfg.ult.hits || 1;
        for(let i = 0; i < hits; i++) dealColiseumDamage(b, u, target, u.atk * heroCfg.ult.mult / hits, {crit:true});
        if(heroCfg.ult.stun) target.stunTimer = Math.max(target.stunTimer, heroCfg.ult.stun);
        logColiseumEvent(b, `🌟 ${u.name} ejecuta DEF: ${heroCfg.ult.name} sobre ${target.name}`);
      }
      applyHeroFx(b, u, heroCfg.ult, foes, friends, target);
      return;
    }

    // 2. Habilidad Normal 2
    if(u.cd2 <= 0){
      u.cd2 = heroCfg.s2.cd;
      u.energy = Math.min(100, u.energy + 22);
      u.anim = 'acting';
      setTimeout(() => { u.anim = ''; }, 240);
      u.skillsUsed.push(heroCfg.s2.name);
      u.pierce = !!(heroCfg.s2.fx && heroCfg.s2.fx.ignoreDef);
      if(u.heroId === 'veera') u.magicBonus = Math.min(0.4, u.magicBonus + 0.08);

      if(heroCfg.s2.teamShield){
        friends.forEach(f => {
          const sh = Math.round(f.maxHp * (heroCfg.s2.shieldPct || 0.14));
          f.shield += sh;
          addBattleFloat(b, f.x, f.y - 6, `+${sh}🛡️`, '#60a5fa');
        });
      }
      if(heroCfg.s2.dodge){ u.dodge = heroCfg.s2.dodge; }
      else if(heroCfg.s2.aoeNear){
        foes.filter(f => Math.hypot((f.x - u.x) * 3.4, (f.y - u.y) * 2.2) < 95).forEach(f => { dealColiseumDamage(b, u, f, u.atk * heroCfg.s2.mult); if(heroCfg.s2.slow) f.slowTimer = Math.max(f.slowTimer, heroCfg.s2.slow); });
      }else if(heroCfg.s2.mult){
        dealColiseumDamage(b, u, target, u.atk * heroCfg.s2.mult);
      }
      if(heroCfg.s2.lift) addBattleFloat(b, target.x, target.y - 10, '⬆️', '#f9a8d4');
      if(heroCfg.s2.slow) target.slowTimer = Math.max(target.slowTimer, heroCfg.s2.slow);
      if(heroCfg.s2.stun) target.stunTimer = Math.max(target.stunTimer, heroCfg.s2.stun);
      applyHeroFx(b, u, heroCfg.s2, foes, friends, target);
      logColiseumEvent(b, `✨ ${u.name} lanza ${heroCfg.s2.name}`);
      return;
    }

    // 3. Habilidad Normal 1
    if(u.cd1 <= 0){
      u.cd1 = heroCfg.s1.cd;
      u.energy = Math.min(100, u.energy + 18);
      u.anim = 'acting';
      setTimeout(() => { u.anim = ''; }, 240);
      u.skillsUsed.push(heroCfg.s1.name);
      u.pierce = !!(heroCfg.s1.fx && heroCfg.s1.fx.ignoreDef);
      if(u.heroId === 'veera') u.magicBonus = Math.min(0.4, u.magicBonus + 0.08);

      if(heroCfg.s1.roll){
        u.nextShot = heroCfg.s1.roll;
        u.x = Math.max(10, Math.min(90, u.x + (u.side === 'ally' ? -9 : 9)));
        logColiseumEvent(b, `🌀 ${u.name} rueda y potencia su siguiente disparo`);
      }else if(heroCfg.s1.healMult){
        const lowest = [...friends].sort((a, c) => (a.hp/a.maxHp) - (c.hp/c.maxHp))[0];
        const healAmt = Math.round(u.atk * heroCfg.s1.healMult);
        lowest.hp = Math.min(lowest.maxHp, lowest.hp + healAmt);
        u.healingDone += healAmt;
        addBattleFloat(b, lowest.x, lowest.y - 6, `+${healAmt}💚`, '#4ade80');
        logColiseumEvent(b, `💚 ${u.name} cura a ${lowest.name} (+${healAmt} HP)`);
      }else if(heroCfg.s1.aoe){
        foes.forEach(f => dealColiseumDamage(b, u, f, u.atk * heroCfg.s1.mult));
        logColiseumEvent(b, `🔮 ${u.name} lanza ${heroCfg.s1.name} en área`);
      }else{
        const chosen = heroCfg.s1.targetBack ? foes[foes.length - 1] : target;
        u.fxTarget = chosen;
        if(heroCfg.s1.charge){ u.x = chosen.x + (u.side === 'ally' ? -5 : 5); u.y = chosen.y; }
        dealColiseumDamage(b, u, chosen, u.atk * heroCfg.s1.mult);
        if(heroCfg.s1.stun) chosen.stunTimer = Math.max(chosen.stunTimer, heroCfg.s1.stun);
        if(heroCfg.s1.interrupt){ chosen.cd1 += 1.5; chosen.cd2 += 1.5; chosen.energy = Math.max(0, chosen.energy - 20); }
        if(heroCfg.s1.shieldPct){
          u.shield += Math.round(u.maxHp * heroCfg.s1.shieldPct);
        }
        logColiseumEvent(b, `⚔️ ${u.name} usa ${heroCfg.s1.name} contra ${chosen.name}`);
      }
      applyHeroFx(b, u, heroCfg.s1, foes, friends, target);
      return;
    }

    // 4. Ataque Básico
    const spdMult = (u.slowTimer > 0 ? 0.65 : 1) * (u.rageTimer > 0 ? 1.25 : 1);
    const interval = Math.max(0.45, 1.35 / (u.baseSpd * spdMult * (1 + 0.06 * (u.stacks || 0))));
    u.atkTimer -= dt;
    if(u.atkTimer <= 0){
      u.atkTimer = interval;
      u.basicCount++;
      u.energy = Math.min(100, u.energy + 14);
      u.anim = 'acting';
      setTimeout(() => { u.anim = ''; }, 160);

      const isCrit = Math.random() < (u.heroId === 'nakroth' || u.heroId === 'violet' ? 0.28 : 0.14);
      if(isCrit && u.heroId === 'nakroth') u.rageTimer = 2.0;

      let mult = isCrit ? 1.5 : 1.0;
      if(u.nextShot){ mult *= u.nextShot; u.nextShot = 0; }
      if(u.heroId === 'nakroth'){ if(u.lastT === target.uid) u.combo = Math.min(5, (u.combo || 0) + 1); else { u.lastT = target.uid; u.combo = 0; } mult *= 1 + 0.07 * u.combo; }
      if(u.heroId === 'violet') u.stacks = Math.min(5, (u.stacks || 0) + 1);
      const bOpts = {crit: isCrit, basic: true};
      if(u.heroId === 'elsu' && u.basicCount % 4 === 0){ mult *= 1.6; bOpts.ignoreDef = true; addBattleFloat(b, u.x, u.y - 6, '🎯 Perforante', '#fca5a5'); }
      if(u.heroId === 'raz' && u.basicCount % 2 === 0){ mult *= 1.25; bOpts.ignoreDef = true; }
      if(u.heroId === 'capheny') target.markTimer = 4;
      dealColiseumDamage(b, u, target, u.atk * mult, bOpts);
      if(u.heroId === 'tulen' && u.basicCount % 3 === 0){ const second = foes.find(f => f !== target && f.hp > 0); if(second) dealColiseumDamage(b, u, second, u.atk * 0.6, {basic:true}); }
      if(u.heroId === 'aya'){ const lowE = friends.filter(f => f !== u).sort((a, c) => a.energy - c.energy)[0]; if(lowE) lowE.energy = Math.min(100, lowE.energy + 4); }
    }
  });
}

function finishColiseumBattle(playerWon){
  const b = coliseumUI.battle;
  if(!b || b.finished) return;
  b.active = false;
  b.finished = true;
  b.won = !!playerWon;
  if(b.mode === 'adventure'){ finishAdventureBattle(playerWon); return; }
  ensureQuestStats().dayColiseum += 1;   // misión diaria «Gloria en el Coliseo»

  const col = ensureColiseumState();
  const prevRank = col.rank;
  let newRank = prevRank;
  let rewardText = '';

  if(playerWon){
    // Actualizar puesto si el rival estaba por encima
    if(b.rivalRank < prevRank){
      const displacedBot = col.bots.find(bot => bot.rank === b.rivalRank);
      if(displacedBot) displacedBot.rank = prevRank;
      col.rank = b.rivalRank;
      newRank = col.rank;
    }
    col.score += 25;
    walletBattle('coliseum', 12);   // R4.4d: el servidor pone el importe (12), el ritmo y el tope diario

    // Otorgar XP a los héroes participantes
    const allies = b.units.filter(u => u.side === 'ally');
    allies.forEach(a => grantHeroXp(a.heroId, 30));

    rewardText = `+12 💎 · +30 XP/héroe${newRank < prevRank ? ` · ¡Ascendiste al Puesto #${newRank}!` : ''}`;
    refreshColiseumRivals(true);
  }else{
    col.score = Math.max(800, col.score - 8);
    const allies = b.units.filter(u => u.side === 'ally');
    allies.forEach(a => grantHeroXp(a.heroId, 10));
    rewardText = `Sin cambio de puesto (#${prevRank}) · +10 XP de entrenamiento`;
  }

  b.rewardSummary = rewardText;
  addMail(`${playerWon ? '🏆' : '💀'} Informe de Coliseo · vs ${esc(b.rivalName)}`, `${playerWon ? '<b>Victoria.</b>' : '<b>Derrota.</b>'} ${esc(rewardText)}`, 'informe', 'batalla');
  postAttackEvent(realmPlayerProfile().name, b.rivalName, playerWon ? '🏆 venció en el Coliseo a' : '💀 cayó en el Coliseo ante', true);
  logColiseumEvent(b, playerWon ? `🏆 ¡VICTORIA! ${rewardText}` : `💀 DERROTA. ${rewardText}`);

  const report = {
    id: `rep_${Date.now()}`,
    date: new Date(gameNow()).toLocaleString([], {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'}),
    rivalAvatar: b.rivalAvatar, rivalIsBot: b.rivalIsBot,
    won: !!playerWon,
    rivalName: b.rivalName,
    rivalRank: b.rivalRank,
    prevRank,
    newRank,
    duration: b.elapsed.toFixed(1),
    rewardSummary: rewardText,
    allies: b.units.filter(u => u.side === 'ally').map(u => ({
      name: u.name, ico: u.ico, role: u.role, lv: u.lv,
      hpLeft: u.hp, maxHp: u.maxHp, dmgDealt: u.dmgDealt,
      healingDone: u.healingDone, skillsUsed: u.skillsUsed.length
    })),
    enemies: b.units.filter(u => u.side === 'enemy').map(u => ({
      name: u.name, ico: u.ico, role: u.role, lv: u.lv,
      hpLeft: u.hp, maxHp: u.maxHp, dmgDealt: u.dmgDealt,
      skillsUsed: u.skillsUsed.length
    })),
    events: b.events.slice(0, 30)
  };
  col.history.unshift(report);
  if(col.history.length > 30) col.history.pop();
  coliseumUI.selectedHistoryId = report.id;

  saveState();
  renderHUD();
  renderColiseumScreen();
}

function getTroopCountByCat(cat){
  const t = state.troops || {};
  if(cat === 'infantry') return (t.infantry || 0) + (t.infantry2 || 0) + (t.infantry3 || 0) + (t.infantry4 || 0) + (t.infantry5 || 0);
  if(cat === 'cavalry') return (t.cavalry || 0) + (t.cavalry2 || 0) + (t.cavalry3 || 0) + (t.cavalry4 || 0) + (t.cavalry5 || 0);
  if(cat === 'artillery') return (t.artillery || 0) + (t.artillery2 || 0) + (t.artillery3 || 0) + (t.artillery4 || 0) + (t.artillery5 || 0);
  if(cat === 'siege') return (t.siege || 0) + (t.siege2 || 0) + (t.siege3 || 0) + (t.siege4 || 0) + (t.siege5 || 0);
  return 0;
}

// Modo 2: Ataque a Jugador (PvP con Tropas + Héroes de Apoyo)
function startPvpBattle(targetIdx){
  ensureHeroState();
  const target = PVP_TARGETS[targetIdx] || PVP_TARGETS[0];
  const targetKey = PVP_TARGETS[targetIdx] ? Number(targetIdx) : 0;   // R4.4d: índice oficial del objetivo (clave pvp:N del servidor)
  const cats = [
    {cat:'infantry',  label:troopTypeName('infantry'), ico:'🗡️'},
    {cat:'cavalry',   label:troopTypeName('cavalry'), ico:'🐎'},
    {cat:'artillery', label:troopTypeName('artillery'), ico:'🎯'},
    {cat:'siege',     label:troopTypeName('siege'),     ico:'🧱'}
  ];

  const squads = cats.map(c => {
    const count = getTroopCountByCat(c.cat);
    const heroId = state.heroes.assigned[c.cat];
    const hero = getHeroById(heroId);
    return {
      cat: c.cat,
      label: c.label,
      ico: c.ico,
      troops: count,
      maxTroops: count,
      heroName: hero.name,
      heroIco: hero.ico,
      heroRole: hero.role,
      heroDefeated: count <= 0,
      supportBuff: count > 0
    };
  });

  const enemyPower = Object.values(target.troops).reduce((a,b) => a + b, 0);

  combatState.pvp = {
    active: true,
    won: null,
    targetName: target.name,
    targetIdx: targetKey,
    enemyTroops: enemyPower,
    maxEnemyTroops: enemyPower,
    reward: target.reward,
    squads,
    lostByTroop: {},
    supportCd: 0,
    logs: [`🏴 Marcha iniciada contra ${target.name}. Los héroes apoyan a sus tropas.`]
  };
}

function usePvpSupportSkill(){
  const pvp = combatState.pvp;
  if(!pvp || !pvp.active) return;
  if(pvp.supportCd > 0){
    toast('⏳ Apoyo en enfriamiento');
    return;
  }
  pvp.supportCd = 5;

  let activeSupporters = 0;
  let bonusDmg = 0;
  pvp.squads.forEach(sq => {
    if(sq.troops > 0 && !sq.heroDefeated){
      activeSupporters++;
      bonusDmg += Math.max(2, Math.round(sq.troops * 0.25));
      if(sq.cat === 'siege'){
        bonusDmg += 4;
      }
    }
  });

  const synPairs = countSynergyPairs(pvp.squads.filter(s => s.troops > 0).map(s => state.heroes.assigned[s.cat]));
  bonusDmg = Math.round(bonusDmg * (1 + 0.1 * synPairs) * (1 + getHeroSpecPct('pvp_dmg') / 100));
  pvp.enemyTroops = Math.max(0, pvp.enemyTroops - Math.max(3, bonusDmg));
  if(synPairs) pvp.logs.unshift(`🤝 Sinergia de aliados: ${synPairs} pareja(s) activa(s) (+${synPairs * 10}% de apoyo).`);
  pvp.logs.unshift(`✨ Habilidades de apoyo activadas (${activeSupporters} héroes activos): -${Math.max(3, bonusDmg)} fuerzas enemigas.`);
  checkPvpEnd();
  renderHUD();
}

function checkPvpEnd(){
  const pvp = combatState.pvp;
  if(!pvp || !pvp.active) return;
  const totalMyTroops = pvp.squads.reduce((acc, s) => acc + s.troops, 0);
  if(pvp.enemyTroops <= 0){
    pvp.active = false;
    pvp.won = true;
    const cap = getMaxCap();
    const lootGain = {};
    RES.forEach(r => {
      if(pvp.reward[r.id]){ const cur = state.res[r.id] || 0; lootGain[r.id] = Math.max(0, Math.min(cap, cur + pvp.reward[r.id]) - cur); }
    });
    resEarn(lootGain, 'battle_loot');   // R4.3b: el servidor valida el botín
    walletBattle('pvp:' + pvp.targetIdx, pvp.reward.gems || 10);   // R4.4d: el servidor pone el importe por objetivo (pvp:0/1/2), el ritmo y el tope diario
    recoverPvpLosses(pvp);
    saveState();
    pvp.logs.unshift(`🏆 ¡Victoria en ${pvp.targetName}! Botín: +${pvp.reward.gems} 💎.`);
  }else if(totalMyTroops <= 0){
    pvp.active = false;
    pvp.won = false;
    recoverPvpLosses(pvp);
    saveState();
    pvp.logs.unshift('🛡️ Todas las tropas cayeron en el asalto.');
  }
}

function removePvpCasualty(category, pvp){
  const troop = TROOPS.find(t => t.id.startsWith(category) && (state.troops[t.id] || 0) > 0);
  if(!troop) return null;
  state.troops[troop.id]--;
  if(!pvp.lostByTroop) pvp.lostByTroop = {};
  pvp.lostByTroop[troop.id] = (pvp.lostByTroop[troop.id] || 0) + 1;
  return troop.id;
}

function recoverPvpLosses(pvp){
  const recoveryPct = Math.min(0.5, getResearchPct('log_heal') / 100);
  // R4.2d: el servidor recibe las bajas del combate y la fracción de curación (la acota y no puede crear tropas)
  if(pvp.lostByTroop && !pvp.reported && typeof troopsReportPvp === 'function'){
    pvp.reported = true;
    troopsReportPvp('pvc:' + Date.now() + Math.floor(Math.random() * 99999), pvp.lostByTroop, Math.max(0, recoveryPct));
  }
  if(recoveryPct <= 0 || !pvp.lostByTroop) return 0;
  let recovered = 0;
  Object.entries(pvp.lostByTroop).forEach(([troopId, lost]) => {
    const amount = Math.floor(lost * recoveryPct);
    if(amount > 0){
      state.troops[troopId] = (state.troops[troopId] || 0) + amount;
      recovered += amount;
    }
  });
  if(recovered > 0) pvp.logs.unshift(`💚 La recuperación salvó ${recovered} tropa(s) tras el combate.`);
  return recovered;
}

function tickPvpCombat(dt){
  const pvp = combatState.pvp;
  if(!pvp || !pvp.active) return;
  pvp.supportCd = Math.max(0, (pvp.supportCd || 0) - dt);

  pvp._step = (pvp._step || 0) + dt;
  if(pvp._step >= 1.5){
    pvp._step = 0;
    let myPower = 0;
    const attackMultiplier = 1 + Math.min(1, getResearchPct('army_atk') / 100) + titleMod('atk');
    const lossReduction = Math.max(-0.5, Math.min(0.65, (getResearchPct('army_def') + getResearchPct('army_hp')) / 100 + titleMod('def')));
    pvp.squads.forEach(sq => {
      if(sq.troops > 0){
        const mult = sq.heroDefeated ? 1 : 1.35;
        myPower += sq.troops * 0.35 * mult * attackMultiplier;
      }
    });

    pvp.enemyTroops = Math.max(0, pvp.enemyTroops - Math.max(1, Math.round(myPower)));

    pvp.squads.forEach(sq => {
      if(sq.troops > 0){
        const loss = Math.min(sq.troops, Math.random() < 0.55 * (1 - lossReduction) ? 1 : 0);
        if(loss > 0){
          const lostTroopId = removePvpCasualty(sq.cat, pvp);
          if(!lostTroopId) return;
          sq.troops -= loss;

          if(sq.troops <= 0 && !sq.heroDefeated){
            sq.heroDefeated = true;
            pvp.logs.unshift(`💔 ¡${sq.label} eliminada! ${sq.heroName} (${sq.heroRole}) muestra animación de derrota, pero la batalla continúa.`);
          }
        }
      }
    });

    checkPvpEnd();
  }
}

/* ┌─ GUÍA · sanitizeState (anti NaN/undefined)
   │ QUÉ ES:       Limpia el estado guardado y el vivo.
   │ ✏️ EDITAR:     Añade ahí cada campo numérico nuevo.
   │ 🔁 REEMPLAZAR: La función completa manteniendo el nombre.
   │ ⛔ NO TOCAR:   Las constantes que usa deben definirse antes de loadState().
   └────────────────────────────────────────────────────────── */
/* ┌─ sanitizeState · evita NaN / undefined / valores negativos en el estado guardado y en vivo
   │ Se ejecuta al cargar la partida y antes de cada guardado. Es idempotente y no cambia valores válidos.
   └────────────────────────────────────────────────────────── */
function sanitizeState(st){
  if(!st || typeof st !== 'object') return st;
  const num = (v, d = 0, min = 0) => { v = Number(v); return Number.isFinite(v) ? Math.max(min, v) : d; };
  const int = (v, d = 0, min = 0) => Math.floor(num(v, d, min));
  const objOf = (o) => (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
  st.res = objOf(st.res);
  RES.forEach(r => { st.res[r.id] = num(st.res[r.id]); });
  st.gems = int(st.gems);
  sanitizeEnergyFor(st);
  st.guildReward = !!st.guildReward;
  sanitizeLeaderFor(st);
  st.vaultSeals = int(st.vaultSeals);
  st.combatBooks = int(st.combatBooks);
  if('relocateScrolls' in st) st.relocateScrolls = int(st.relocateScrolls);
  if('speedupMin' in st) st.speedupMin = num(st.speedupMin);
  if('nodeTimer' in st) st.nodeTimer = num(st.nodeTimer);
  st.clockOffsetMs = num(st.clockOffsetMs, 0, -Infinity);
  st.troops = objOf(st.troops);
  TROOPS.forEach(t => { st.troops[t.id] = int(st.troops[t.id]); });
  st.tech = objOf(st.tech);
  Object.keys(st.tech).forEach(k => {
    const node = BRANCH_NODES.find(n => n.id === k);
    st.tech[k] = node ? Math.min(node.maxLv, int(st.tech[k])) : int(st.tech[k]);
  });
  if(st.items && typeof st.items === 'object') Object.keys(st.items).forEach(k => { st.items[k] = int(st.items[k]); });
  if(st.depositPool){ st.depositPool = objOf(st.depositPool); RES.forEach(r => { st.depositPool[r.id] = num(st.depositPool[r.id]); }); }
  st.bags = objOf(st.bags);
  RES.forEach(r => {
    st.bags[r.id] = objOf(st.bags[r.id]);
    Object.keys(st.bags[r.id]).forEach(sz => { st.bags[r.id][sz] = int(st.bags[r.id][sz]); });
  });
  if(Array.isArray(st.grid)) st.grid.forEach(c => { if(c && 'lv' in c) c.lv = int(c.lv); });
  if(Array.isArray(st.buildQueues)) st.buildQueues = st.buildQueues.map(q => {
    if(!q || typeof q !== 'object') return null;
    q.idx = int(q.idx, 0); q.targetLv = int(q.targetLv, 1, 1); q.total = num(q.total, 1, 1); q.rem = num(q.rem, 0);
    return q;
  });
  st.trainQueues = objOf(st.trainQueues);
  TROOP_TYPES.forEach(cat => {
    const q = st.trainQueues[cat];
    if(!q || typeof q !== 'object' || !q.troopId){ st.trainQueues[cat] = null; return; }
    q.qty = int(q.qty, 1, 1); q.total = num(q.total, 1, 1); q.rem = num(q.rem, 0);
  });
  if(st.research && typeof st.research === 'object'){
    st.research.nextLv = int(st.research.nextLv, 1, 1); st.research.total = num(st.research.total, 1, 1); st.research.rem = num(st.research.rem, 0);
  }else st.research = null;
  if(Array.isArray(st.marches)){
    st.marches = st.marches.filter(m => m && typeof m === 'object' && Array.isArray(m.troops));
    st.marches.forEach(m => {
      ['t', 'travel', 'gatherSecs', 'gain', 'rate', 'gathered', 'speed', 'dist'].forEach(k => { if(k in m) m[k] = num(m[k]); });
      m.troops = m.troops.filter(a => a && a.id).map(a => ({id:a.id, qty:int(a.qty)}));
    });
  }
  if(st.coliseum && typeof st.coliseum === 'object'){
    st.coliseum.rank = int(st.coliseum.rank, 1000, 1);
    st.coliseum.score = int(st.coliseum.score, 1000);
    st.coliseum.dailyAttemptsLeft = int(st.coliseum.dailyAttemptsLeft, 5);
  }
  st.adventure = objOf(st.adventure);
  st.adventure.cleared = Math.min(CONFIG.adventure.levels, int(st.adventure.cleared));
  if(st.player && typeof st.player === 'object') st.player.nameChanges = int(st.player.nameChanges);
  sanitizeSocial(st);
  sanitizeCampaign(st);
  return st;
}

/* ┌─ GUÍA · ENERGÍA · EXP · BARRIDAS
   │ QUÉ ES:       Energía (máx. por Castillo/héroes/investigación, regen cada 6 min), EXP libre e ítems, y Barridas de etapas ya superadas.
   │ ✏️ EDITAR:     Números en ENERGY_CFG / HERO_XP_CFG / SWEEP_CFG (arriba). Fórmula de EXP: getHeroXpNeeded().
   │ 🔁 REEMPLAZAR: Cada función por otra con el mismo nombre. La interfaz vive en index.html (renderEnergySheet).
   │ ⛔ NO TOCAR:   Los ids de ítems 'energy_25/50/100/200' y 'exp_10k/15k/50k/100k' (se guardan en state.items).
   └────────────────────────────────────────────────────────── */
/* ═══════════════════════════════════════════════════════════════════════
   ENERGÍA · EXP de héroes · Barridas
   La interfaz (chip del HUD, hoja de Energía, Depósito, Tienda) vive en index.html y map.js.
   ═══════════════════════════════════════════════════════════════════════ */
function sanitizeEnergyFor(st){
  const n = (v, d = 0) => { v = Number(v); return Number.isFinite(v) ? v : d; };
  const e = (st.energy && typeof st.energy === 'object') ? st.energy : {};
  e.cur = Math.max(0, n(e.cur, ENERGY_CFG.base)); e.at = Math.max(0, n(e.at, 0));
  st.energy = e;
  st.freeExp = Math.max(0, Math.floor(n(st.freeExp)));
  return st;
}
function ensureEnergyState(){ sanitizeEnergyFor(state); if(!state.energy.at) state.energy.at = gameNow(); return state.energy; }
function energyResearchLevels(){ return BRANCH_NODES.reduce((a, nd) => a + Math.max(0, Math.floor(Number(state.tech && state.tech[nd.id]) || 0)), 0); }
function energyBreakdown(){
  ensureHeroState();
  const castle = ENERGY_CFG.perCastle * Math.max(0, getCastleLv() - 1);
  let heroes = 0; ownedHeroes().forEach(h => { heroes += ENERGY_CFG.perHero + ENERGY_CFG.perHeroEvo * ((state.heroRoster[h.id] && state.heroRoster[h.id].evo) || 0); });
  const research = Math.floor(energyResearchLevels() * ENERGY_CFG.perResearchLv);
  return {base:ENERGY_CFG.base, castle, heroes, research, total:ENERGY_CFG.base + castle + heroes + research};
}
function energyMax(){ return energyBreakdown().total; }
function energyHardCap(){ return Math.floor(energyMax() * ENERGY_CFG.hardCapMult); }
function energyTick(){
  const e = ensureEnergyState(), now = gameNow(), max = energyMax();
  if(e.cur >= max){ e.at = now; return e.cur; }
  const gain = Math.max(0, (now - e.at) / 1000) / ENERGY_CFG.regenSec;
  if(gain > 0){
    const before = Math.floor(e.cur);
    e.cur = Math.min(max, e.cur + gain);
    e.at = e.cur >= max ? now : e.at + Math.floor(gain) * ENERGY_CFG.regenSec * 1000;
    if(Math.floor(e.cur) !== before) GameHooks.emit('onEnergyChange', {cur:Math.floor(e.cur), max});
  }
  return e.cur;
}
function getEnergy(){ return Math.floor(energyTick()); }
function energyNextSec(){ const e = ensureEnergyState(), max = energyMax(); if(e.cur >= max) return 0; return Math.max(0, Math.ceil(ENERGY_CFG.regenSec - (gameNow() - e.at) / 1000)); }
function spendEnergy(n){
  n = Math.max(0, Math.floor(Number(n) || 0)); energyTick();
  const e = state.energy; if(Math.floor(e.cur) < n) return false;
  const wasFull = e.cur >= energyMax(); e.cur -= n; if(wasFull) e.at = gameNow();
  GameHooks.emit('onEnergyChange', {cur:Math.floor(e.cur), max:energyMax()}); return true;
}
function addEnergy(n){   // recargas con ítems / diamantes: pueden superar el máximo hasta el tope duro
  energyTick(); const e = state.energy, cap = energyHardCap();
  const room = Math.max(0, cap - Math.floor(e.cur)), add = Math.min(room, Math.max(0, Math.floor(n)));
  if(add <= 0) return 0;
  e.cur += add; GameHooks.emit('onEnergyChange', {cur:Math.floor(e.cur), max:energyMax()}); return add;
}
async function buyEnergyWithGems(n){
  const cost = ENERGY_CFG.shopGems[n]; if(!cost) return;
  energyTick();
  if(Math.floor(state.energy.cur) >= energyHardCap()){ toast('⚡ Energía al máximo permitido'); return; }
  if((state.gems || 0) < cost){ toast('⚠️ No tienes suficientes 💎'); return; }
  if(!(await walletSpend(cost, 'shop_energy'))) return; const add = addEnergy(n);
  saveState(); renderHUD(); toast(`⚡ +${add} energía`);
  if(sheetMode === 'energy' || sheetMode === 'shop') renderHUD();
}
function useEnergyItem(n){
  ensureSummonState();
  const id = 'energy_' + n; if(!ENERGY_CFG.items.includes(n)) return;
  if((state.items[id] || 0) <= 0){ toast('⚠️ No tienes ese ítem de energía'); return; }
  energyTick();
  if(Math.floor(state.energy.cur) >= energyHardCap()){ toast('⚡ Energía al máximo permitido'); return; }
  state.items[id]--; const add = addEnergy(n);
  saveState(); renderHUD(); toast(`⚡ +${add} energía`);
}
async function buyEnergyItemWithGems(n){   // compra un ítem de energía para el Depósito
  ensureSummonState();
  const cost = ENERGY_CFG.shopGems[n]; if(!cost) return;
  if((state.gems || 0) < cost){ toast('⚠️ No tienes suficientes 💎'); return; }
  if(!(await walletSpend(cost, 'shop_energy'))) return; state.items['energy_' + n] = (state.items['energy_' + n] || 0) + 1; saveState(); renderHUD(); toast(`🎒 +1 Energía ${n} al Depósito`);
}
/* ---- EXP: fórmula progresiva, EXP libre e ítems de Depósito ---- */
function getHeroXpNeeded(lv){ return Math.max(1, Math.round(HERO_XP_CFG.base * Math.pow(Math.max(1, Number(lv) || 1), HERO_XP_CFG.exp))); }
function heroExpToCap(id){
  ensureHeroState(); const r = state.heroRoster[id], cap = heroLvCap(); if(!r || r.lv >= cap) return 0;
  let t = -Math.max(0, r.xp || 0); for(let l = r.lv; l < cap; l++) t += getHeroXpNeeded(l); return Math.max(0, t);
}
function campaignXpFor(n){ return Math.round(HERO_XP_CFG.stageBase * Math.pow(Math.max(1, n), HERO_XP_CFG.stageExp)); }
function addFreeExp(n){ state.freeExp = Math.max(0, Math.floor((state.freeExp || 0) + Math.max(0, Number(n) || 0))); }
function useExpItem(size){
  ensureSummonState();
  if(!EXP_ITEMS.includes(size)) return;
  const id = 'exp_' + (size / 1000) + 'k';
  if((state.items[id] || 0) <= 0){ toast('⚠️ No tienes ese ítem de EXP'); return; }
  state.items[id]--; addFreeExp(size); saveState(); renderHUD(); toast(`✨ +${fmtNum(size)} EXP libre`);
}
async function buyExpItemWithGems(size){
  ensureSummonState();
  const cost = EXP_SHOP_GEMS[size]; if(!cost) return; const id = 'exp_' + (size / 1000) + 'k';
  if((state.gems || 0) < cost){ toast('⚠️ No tienes suficientes 💎'); return; }
  if(!(await walletSpend(cost, 'shop_exp'))) return; state.items[id] = (state.items[id] || 0) + 1; saveState(); renderHUD(); toast(`🎒 +1 EXP ${fmtNum(size)} al Depósito`);
}
function spendFreeExp(heroId, amount){   // amount: número o 'max'
  ensureHeroState();
  if(!isHeroOwned(heroId)){ toast('🔒 Aún no tienes este héroe'); return 0; }
  const toCap = heroExpToCap(heroId);
  if(toCap <= 0){ toast(`⬆️ Nivel máximo para ${bldName('castle')} Nv.${getCastleLv()} (${heroLvCap()}). Sube el ${bldName('castle')}.`); return 0; }
  const pool = Math.floor(state.freeExp || 0); if(pool <= 0){ toast('✨ No tienes EXP libre'); return 0; }
  const want = amount === 'max' ? pool : Math.max(0, Math.floor(Number(amount) || 0));
  const spend = Math.min(pool, toCap, want); if(spend <= 0) return 0;
  state.freeExp = pool - spend;
  const up = grantHeroXp(heroId, spend); heroesDirty = true; saveState();
  toast(up ? `🎉 ${getHeroById(heroId).name} subió a Nv.${state.heroRoster[heroId].lv} (−${fmtNum(spend)} EXP libre)` : `✨ ${getHeroById(heroId).name} +${fmtNum(spend)} EXP`);
  refreshHeroModal(); renderHUD(); return spend;
}
/* ---- Barridas (solo etapas completadas) ---- */
function campaignSquadForXp(){
  const C = ensureCampaignState();
  const ids = (C.squad || []).filter(id => isHeroOwned(id));
  return ids.length ? ids : campaignDefaultPick();
}
function campaignSweep(n, times){
  ensureSummonState();
  const C = ensureCampaignState(), st = campaignStage(n); times = Number(times) === ENERGY_CFG.sweepBatch ? ENERGY_CFG.sweepBatch : 1;
  if(!st || n > C.cleared){ toast('🔒 Solo puedes barrer etapas completadas'); return null; }
  const cost = ENERGY_CFG.sweepCost * times;
  if(getEnergy() < cost){ toast(`⚡ Necesitas ${cost} de energía (tienes ${getEnergy()})`); return null; }
  const squad = campaignSquadForXp(); if(!squad.length){ toast('🦸 Necesitas al menos 1 héroe'); return null; }
  spendEnergy(cost);
  const per = {gems:Math.max(1, Math.floor((10 + 2 * n) * SWEEP_CFG.gemFrac)), xp:Math.round(campaignXpFor(n) * HERO_XP_CFG.sweepFrac)};
  const tot = {gems:0, xp:0, tomes:0, frags:0};
  for(let i = 0; i < times; i++){
    tot.gems += per.gems; tot.xp += per.xp;
    if(Math.random() < SWEEP_CFG.tomeChance) tot.tomes++;
    if(st.boss && Math.random() < SWEEP_CFG.bossFragChance) tot.frags += SWEEP_CFG.bossFragQty;
  }
  walletSweep(n, times, tot.gems);   // R4.4c: el servidor valida etapa superada, lote, tope diario e importe
  state.items.valor_tome = (state.items.valor_tome || 0) + tot.tomes;
  squad.forEach(id => grantHeroXp(id, tot.xp));
  if(tot.frags > 0) addHeroFragments(st.boss.hero, tot.frags);
  C.sweeps = (C.sweeps || 0) + times; heroesDirty = true;
  const text = `🧹 ${times} barrida(s) · Etapa ${n}: +${tot.gems} 💎 · +${fmtNum(tot.xp)} EXP/héroe${tot.tomes ? ` · +${tot.tomes} 📖` : ''}${tot.frags ? ` · +${tot.frags} 🧩 ${heroName(st.boss.hero)}` : ''} · −${cost} ⚡`;
  addMail(`🧹 Informe de Barrida · Etapa ${n}`, esc(text), 'informe', 'batalla');
  saveState(); renderHUD(); renderCampaignScreen(); toast(text);
  return {times, cost, ...tot};
}

/* ┌─ GUÍA · HÉROE LÍDER Y PRISIÓN (lógica)
   │ QUÉ ES:       Líder (1 héroe elegido en el Perfil), cautiverio, celdas de la Prisión, liberar / ejecutar / rescatar / resucitar.
   │ ✏️ EDITAR:     Números en PRISON_CFG / LEADER_CFG. Textos de Buzón en cada función.
   │ 🔁 REEMPLAZAR: Cada función por otra con el mismo nombre. La interfaz vive en index.html (renderPrisonSheet).
   │ ⛔ NO TOCAR:   Nombres de hooks (onLeader*) y la forma de state.leader / state.prisoners / state.syncQueue.
   │ HOOKS:        onLeaderCapture · onLeaderArrive · onLeaderEnterPrison · onLeaderRelease · onLeaderExecute · onLeaderRevive
   │               (distintos para captura y liberación; la capa visual/map.js se suscribe con GameHooks.on).
   └────────────────────────────────────────────────────────── */
function sanitizeLeaderFor(st){
  const L = st.leader && typeof st.leader === 'object' ? st.leader : {};
  const cap = L.cap && typeof L.cap === 'object' ? L.cap : null;
  st.leader = {
    heroId: typeof L.heroId === 'string' ? L.heroId : null,
    status: ['free', 'captured', 'dead'].includes(L.status) ? L.status : 'free',
    cap: cap ? {by:String(cap.by || '—'), tag:String(cap.tag || ''), kingdom:String(cap.kingdom || ''), castleLv:Math.max(1, Math.floor(Number(cap.castleLv) || 1)), since:Number(cap.since) || 0, until:Number(cap.until) || 0, phase:['travel', 'prison'].includes(cap.phase) ? cap.phase : 'prison', travelEnd:Number(cap.travelEnd) || 0, fromIdx:Number(cap.fromIdx) || 0, toIdx:Number(cap.toIdx) || 0} : null,
    deadAt: Number(L.deadAt) || 0,
    burned: !!L.burned
  };
  if(st.leader.status !== 'captured') st.leader.cap = null;
  if(st.leader.status === 'captured' && !st.leader.cap) st.leader.status = 'free';
  st.prisoners = (Array.isArray(st.prisoners) ? st.prisoners : []).filter(p => p && typeof p === 'object').slice(0, 12).map(p => ({
    id:String(p.id || ('p' + Math.random().toString(36).slice(2, 8))), name:String(p.name || 'Líder enemigo'), owner:String(p.owner || '—'), tag:String(p.tag || ''),
    ico:String(p.ico || '🦹'), castleLv:Math.max(1, Math.floor(Number(p.castleLv) || 1)), npcId:p.npcId ? String(p.npcId) : null,
    since:Number(p.since) || 0, until:Number(p.until) || 0, travelEnd:Number(p.travelEnd) || 0, enterEnd:Number(p.enterEnd) || 0,
    phase:['travel', 'enter', 'prison'].includes(p.phase) ? p.phase : 'prison', fromIdx:Number(p.fromIdx) || 0, toIdx:Number(p.toIdx) || 0 }));
  if(!st.npcLeaders || typeof st.npcLeaders !== 'object') st.npcLeaders = {};
  if(!st.assaultCd || typeof st.assaultCd !== 'object') st.assaultCd = {};
  st.npcRaid = {next:Number(st.npcRaid && st.npcRaid.next) || 0, shield:Number(st.npcRaid && st.npcRaid.shield) || 0};
  if(!Array.isArray(st.syncQueue)) st.syncQueue = [];
  if(!Array.isArray(st.walletQueue)) st.walletQueue = [];   // R4.1: ganancias de 💎 aún sin confirmar por el servidor
  st.walletQueue = st.walletQueue.filter(q => q && typeof q.ref === 'string' && typeof q.reason === 'string' && Number(q.amount) > 0).slice(-60);
  if(!Array.isArray(st.troopOutbox)) st.troopOutbox = [];   // R4.2c: vueltas de tropas pendientes de confirmar
  st.troopOutbox = st.troopOutbox.filter(q => q && typeof q.ref === 'string' && (
    (q.op === 'loss' && typeof q.kind === 'string' && Number(q.frac) > 0) ||
    (q.op === 'pvp' && q.lost && typeof q.lost === 'object') ||
    (!q.op && q.returned && typeof q.returned === 'object'))).slice(-60);   // R4.2d: vueltas (unlock), bajas (loss) y combates PvP (pvp)
  if(!Array.isArray(st.resOutbox)) st.resOutbox = [];   // R4.3b: ganancias de recursos pendientes de confirmar
  st.resOutbox = st.resOutbox.filter(q => q && typeof q.ref === 'string' && typeof q.reason === 'string' && q.amounts && typeof q.amounts === 'object').slice(-60);
  st.syncQueue = st.syncQueue.slice(-60);
  return st;
}
function ensureLeaderState(){ if(!state.leader || typeof state.leader !== 'object' || !Array.isArray(state.prisoners)) sanitizeLeaderFor(state); return state.leader; }
function isLeaderHero(id){ return !!state.leader && !!id && state.leader.heroId === id; }
function leaderDisabled(id){ return !!state.leader && !!id && state.leader.heroId === id && state.leader.status !== 'free'; }
function leaderHeroName(){ const L = ensureLeaderState(), h = L.heroId && HEROES.find(x => x.id === L.heroId); return h ? h.name : 'Sin elegir'; }
function leaderHeroDef(){ const L = ensureLeaderState(); return (L.heroId && HEROES.find(x => x.id === L.heroId)) || null; }
function prisonBuilt(){ return hasBuiltType('prison'); }
function leaderSyncPush(type, payload){   // cola lista para Supabase (se vacía con el bloque de sincronización)
  ensureLeaderState();
  state.syncQueue.push({id:'q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), type, at:Date.now(), payload:payload || {}});
  state.syncQueue = state.syncQueue.slice(-60);
}
function openLeaderPicker(){
  ensureHeroState();
  const L = ensureLeaderState(), owned = HEROES.filter(h => isHeroOwned(h.id));
  const locked = L.status !== 'free';
  showModal(`<div style="text-align:center"><div style="font-size:16px;font-weight:900">👑 Héroe Líder</div>
    <div style="font-size:11.5px;color:var(--mute);margin:4px 0 8px">Tu Líder potencia sus especialidades ×${LEADER_CFG.specBoost}. Si lo capturan o cae, <b>pierde todos sus beneficios</b> hasta que lo rescates o resucites.</div>
    ${locked ? `<div class="prereq-box">🔒 No puedes cambiar de Líder mientras esté ${L.status === 'captured' ? 'capturado' : 'caído'}.</div>` : ''}
    ${owned.length ? owned.map(h => `<button type="button" class="btn sm ${L.heroId === h.id ? 'gold' : ''}" style="margin-top:6px" ${locked ? 'disabled' : ''} onclick="setLeaderHero('${h.id}')">${h.ico} ${esc(h.name)}${L.heroId === h.id ? ' · ✔ Líder' : ''}</button>`).join('') : '<div class="info-box">Aún no tienes héroes. Invoca uno en la Forja de Almas.</div>'}
    <button type="button" class="btn sm dim" style="margin-top:8px" onclick="openProfile()">← Volver</button></div>`);
}
function setLeaderHero(id){
  const L = ensureLeaderState();
  if(L.status !== 'free') return toast('🔒 Tu Líder no está disponible');
  if(!isHeroOwned(id)) return toast('⚠️ Ese héroe no está disponible');
  L.heroId = id; saveState(); renderHUD();
  toast('👑 ' + leaderHeroName() + ' es tu Líder'); openLeaderPicker();
}
/* ---- Captura de un Líder enemigo → viaja a MI castillo → pasa a la Prisión ---- */
function npcLeaderInfo(tile){   // datos del Líder de un castillo NPC del Reino
  const owner = String(tile.owner || tile.name || 'Líder').replace(/\s*\[.*\]/, ''), tag = (String(tile.owner || '').match(/\[(\w+)\]/) || [])[1] || '';
  return {npcId:tile.id || null, name:owner, owner, tag, ico:tile.ico || '🦹', castleLv:tile.lv || 1};
}
function captureEnemyLeader(info, fromIdx){
  ensureLeaderState();
  if(!prisonBuilt()){ toast('🔒 Necesitas la Prisión para retener Líderes'); return null; }
  if(state.prisoners.length >= PRISON_CFG.maxPrisoners){ toast('⛓️ Todas las celdas están ocupadas'); return null; }
  if(info.npcId && state.npcLeaders[info.npcId] && state.npcLeaders[info.npcId].status !== 'free'){ toast('⚠️ Ese Líder ya está retenido o caído'); return null; }
  const now = Date.now(), p = {id:'p' + now.toString(36), name:info.name, owner:info.owner, tag:info.tag || '', ico:info.ico || '🦹', castleLv:info.castleLv || 1, npcId:info.npcId || null,
    since:now, travelEnd:now + PRISON_CFG.travelSec * 1000, enterEnd:0, until:now + PRISON_CFG.holdSec * 1000, phase:'travel', fromIdx:Number(fromIdx) || 0, toIdx:getMyRealmIndex()};
  state.prisoners.push(p);
  if(p.npcId) state.npcLeaders[p.npcId] = {status:'captured', at:now};
  leaderSyncPush('leader_capture', {prisoner:p.id, target:p.name, castleLv:p.castleLv});
  GameHooks.emit('onLeaderCapture', {dir:'to_castle', prisoner:p, fromIdx:p.fromIdx, toIdx:p.toIdx, visual:LEADER_VISUAL_STATES.capture});
  saveState(); renderHUD();
  return p;
}
function prisonerRemaining(p){ return Math.max(0, Math.ceil((p.until - Date.now()) / 1000)); }
function tickLeaders(dt){
  if(!state.prisoners) return;
  const now = Date.now(); let dirty = false;
  state.prisoners.slice().forEach(p => {
    if(p.phase === 'travel' && now >= p.travelEnd){ p.phase = 'enter'; p.enterEnd = now + PRISON_CFG.enterSec * 1000; dirty = true; GameHooks.emit('onLeaderArrive', {prisoner:p, at:'castle'}); }
    else if(p.phase === 'enter' && now >= p.enterEnd){ p.phase = 'prison'; dirty = true; GameHooks.emit('onLeaderEnterPrison', {prisoner:p}); }
    else if(p.phase === 'prison' && now >= p.until){ leaderRelease(p.id, true); dirty = true; }
  });
  const L = state.leader;
  if(L && L.status === 'captured' && L.cap && L.cap.phase === 'travel' && now >= L.cap.travelEnd){ L.cap.phase = 'prison'; dirty = true; GameHooks.emit('onLeaderArrive', {mine:true, at:'enemy_castle', cap:L.cap}); }
  if(L && L.status === 'captured' && L.cap && L.cap.phase === 'prison' && L.cap.until && now >= L.cap.until){ leaderFreeMine('Tu captor te liberó tras el tiempo de cautiverio.', true); dirty = true; }
  Object.keys(state.npcLeaders || {}).forEach(k => { const n = state.npcLeaders[k]; if(n && n.status === 'dead' && now - n.at >= PRISON_CFG.npcRecoverSec * 1000){ delete state.npcLeaders[k]; dirty = true; } });
  tickRaids();
  if(dirty){ saveState(); if(sheetMode === 'prison') renderHUD(); }
}
function prisonerById(id){ return (state.prisoners || []).find(p => p.id === id) || null; }
function leaderRelease(id, auto){
  const p = prisonerById(id); if(!p) return false;
  state.prisoners = state.prisoners.filter(x => x.id !== id);
  if(p.npcId) delete state.npcLeaders[p.npcId];
  leaderSyncPush('leader_release', {prisoner:p.id, target:p.name, auto:!!auto});
  GameHooks.emit('onLeaderRelease', {dir:'to_home', prisoner:p, auto:!!auto, visual:LEADER_VISUAL_STATES.release});
  addMail('🕊️ Líder liberado', `${esc(p.name)} fue ${auto ? 'liberado automáticamente al cumplirse el tiempo de cautiverio' : 'liberado de tu Prisión'}.`, 'informe');
  saveState(); renderHUD(); toast('🕊️ ' + p.name + ' liberado');
  return true;
}
function prisonerCanExecute(p){ return getCastleLv() >= PRISON_CFG.execCastle; }
function leaderExecute(id){
  const p = prisonerById(id); if(!p) return false;
  if(p.phase !== 'prison') return toast('⏳ Espera a que llegue a la celda'), false;
  if(!prisonerCanExecute(p)) return toast(`🔒 Ejecutar requiere ${bldName('castle')} Nv. ${PRISON_CFG.execCastle}`), false;
  state.prisoners = state.prisoners.filter(x => x.id !== id);
  if(p.npcId) state.npcLeaders[p.npcId] = {status:'dead', at:Date.now()};
  leaderSyncPush('leader_execute', {prisoner:p.id, target:p.name, owner:p.owner});   // el servidor avisa por correo al dueño real
  GameHooks.emit('onLeaderExecute', {prisoner:p});
  addMail('⚔️ Líder ejecutado', `Ejecutaste a <b>${esc(p.name)}</b>. Su Líder queda inutilizado hasta que lo resuciten.`, 'informe');
  saveState(); renderHUD(); toast('⚔️ ' + p.name + ' fue ejecutado');
  return true;
}
function askLeaderRelease(id){ const p = prisonerById(id); if(p) allianceAskSafe(`¿Liberar a <b>${esc(p.name)}</b>?`, () => leaderRelease(id)); }
function askLeaderExecute(id){ const p = prisonerById(id); if(p) allianceAskSafe(`¿<b>Ejecutar</b> a ${esc(p.name)}? Su Líder quedará inutilizado hasta que lo resuciten.`, () => leaderExecute(id)); }
function allianceAskSafe(msg, fn){   // confirmación reutilizable (modal)
  window.__askFn = fn;
  showModal(`<div style="text-align:center"><div style="font-size:34px">❓</div><div style="font-size:13.5px;margin:8px 0;line-height:1.4">${msg}</div><div class="grid2"><button type="button" class="btn dim" onclick="closeInfoModal()">Cancelar</button><button type="button" class="btn gold" onclick="closeInfoModal();window.__askFn && window.__askFn()">Confirmar</button></div></div>`);
}
/* ---- MI Líder capturado / caído (los ataques de otros llegan con el siguiente bloque) ---- */
function captureMyLeader(by, tag, castleLv, kingdom, fromIdx, toIdx){
  const L = ensureLeaderState();
  if(!L.heroId || L.status !== 'free') return false;
  const now = Date.now();
  L.status = 'captured'; L.burned = true;
  L.cap = {by:by || 'Enemigo', tag:tag || '', kingdom:kingdom || '', castleLv:castleLv || 10, since:now, travelEnd:now + PRISON_CFG.travelSec * 1000, until:now + PRISON_CFG.holdSec * 1000, phase:'travel', fromIdx:Number(fromIdx) || getMyRealmIndex(), toIdx:Number(toIdx) || 0};
  leaderSyncPush('my_leader_captured', {by:L.cap.by, tag:L.cap.tag});
  GameHooks.emit('onLeaderCapture', {dir:'to_enemy', mine:true, cap:L.cap, hero:L.heroId, visual:LEADER_VISUAL_STATES.capture});
  addMail('⛓️ ¡Tu Líder fue capturado!', `<b>${esc(leaderHeroName())}</b> fue capturado por <b>${esc(L.cap.by)}</b>${L.cap.tag ? ' [' + esc(L.cap.tag) + ']' : ''}. Sus beneficios están anulados. Puedes pagar un rescate o esperar a que lo liberen.`, 'informe');
  saveState(); renderHUD();
  return true;
}
function leaderFreeMine(msg, auto){
  const L = ensureLeaderState(); if(L.status !== 'captured') return false;
  const cap = L.cap; L.status = 'free'; L.cap = null; L.burned = false;
  leaderSyncPush('my_leader_freed', {auto:!!auto});
  GameHooks.emit('onLeaderRelease', {dir:'to_home', mine:true, cap, auto:!!auto, visual:LEADER_VISUAL_STATES.release});
  addMail('🕊️ Tu Líder está libre', esc(msg || 'Tu Líder volvió a tu castillo.'), 'informe');
  saveState(); renderHUD(); return true;
}
async function leaderRansom(){
  const L = ensureLeaderState(); if(L.status !== 'captured') return;
  if((state.gems || 0) < PRISON_CFG.ransomGems) return toast(`💎 Necesitas ${PRISON_CFG.ransomGems} para el rescate`);
  if(!(await walletSpend(PRISON_CFG.ransomGems, 'ransom'))) return; leaderFreeMine('Pagaste el rescate y tu Líder regresó.', false); toast('🕊️ Líder rescatado');
}
function leaderKilledMine(by){
  const L = ensureLeaderState(); if(!L.heroId || L.status === 'dead') return false;
  L.status = 'dead'; L.cap = null; L.deadAt = Date.now(); L.burned = true;
  leaderSyncPush('my_leader_executed', {by:by || '—'});
  GameHooks.emit('onLeaderExecute', {mine:true, by});
  addMail('☠️ Tu Líder fue ejecutado', `<b>${esc(leaderHeroName())}</b> fue ejecutado${by ? ' por <b>' + esc(by) + '</b>' : ''}. Queda <b>inutilizado</b> hasta que uses el Elixir de Resurrección (Tienda).`, 'informe');
  saveState(); renderHUD(); return true;
}
/* Elixir de Resurrección: compra DIRECTA en la Tienda (no se apila ni se guarda en el Depósito) */
async function buyLeaderRevive(){
  const L = ensureLeaderState();
  if(L.status !== 'dead') return toast('⚠️ Tu Líder no está caído: el Elixir no se puede comprar ahora');
  if((state.gems || 0) < PRISON_CFG.reviveGems) return toast(`💎 Necesitas ${PRISON_CFG.reviveGems}`);
  if(!(await walletSpend(PRISON_CFG.reviveGems, 'shop_item'))) return; L.status = 'free'; L.cap = null; L.burned = false; L.deadAt = 0;
  leaderSyncPush('my_leader_revived', {});
  GameHooks.emit('onLeaderRevive', {hero:L.heroId});
  addMail('✨ Líder resucitado', `<b>${esc(leaderHeroName())}</b> volvió a la vida y recuperó todos sus beneficios.`, 'sistema');
  saveState(); renderHUD(); toast('✨ Líder resucitado');
}
function useReviveFromDeposit(){ toast('❌ El Elixir de Resurrección no se guarda en el Depósito: cómpralo en la Tienda cuando tu Líder haya caído'); }
/* Prueba (solo Admin): simula capturas para ver la Prisión */
function adminLeaderTest(kind){ if(!adminAllowed()) return;
  ensureLeaderState();
  if(kind === 'enemy'){ const t = (state.realm || []).find(x => x && x.kind === 'enemy_castle' && !(state.npcLeaders[x.id])); if(t) captureEnemyLeader(npcLeaderInfo(t), state.realm.indexOf(t)); else toast('Sin castillos enemigos libres'); }
  if(kind === 'mine'){ if(!L_ok()) return; captureMyLeader('Vex', 'WAR', 16, 'Kael'); }
  if(kind === 'kill'){ if(!L_ok()) return; leaderKilledMine('Vex [WAR]'); }
  function L_ok(){ if(!state.leader.heroId){ toast('Elige primero un Líder en tu Perfil'); return false; } return true; }
}

/* ┌─ GUÍA · ASALTOS A CASTILLOS · CAPTURA DE LÍDERES (Bloque P2)
   │ QUÉ ES:       Resolución de batallas de castillo (tú → NPC y NPC → tú), bajas de ambos bandos, 4 resultados, informes de Buzón
   │               y mensajes épicos en el Chat de Ataques (con etiqueta de gremio, reino y bajas).
   │ REGLA CLAVE:  El Líder SOLO se captura si las defensas quedan DERROTADAS POR COMPLETO (ratio ≥ PRISON_CFG.captureRatio).
   │ RESULTADOS:   capture (defensas aniquiladas → Líder capturado) · victory (ganas, quedan defensores) · defeat (pierdes) · defended (defensa exitosa).
   │ ✏️ EDITAR:     Umbrales en PRISON_CFG; fórmulas de bajas en resolveCastleBattle(); textos en castleEpicText().
   │ ⛔ NO TOCAR:   Los nombres de los resultados ('capture','victory','defeat','defended') y de los hooks.
   └────────────────────────────────────────────────────────── */
function npcKingdomOf(tile){ return String((tile && tile.kingdom) || 'Valoria'); }
function resolveCastleBattle(attPower, defPower){
  const r = defPower > 0 ? attPower / defPower : 99;
  let outcome, attLoss, defLoss;
  if(r < 1){ outcome = 'defeat'; attLoss = Math.min(0.85, 0.35 + 0.45 * (1 - r)); defLoss = 0.10 + 0.35 * r; }
  else if(r < PRISON_CFG.captureRatio){ const k = (r - 1) / (PRISON_CFG.captureRatio - 1); outcome = 'victory'; attLoss = 0.25 - 0.10 * k; defLoss = 0.45 + 0.30 * k; }
  else{ outcome = 'capture'; attLoss = 0.10; defLoss = 1; }
  return {ratio:r, outcome, attLoss, defLoss, defRemaining:Math.max(0, 1 - defLoss)};
}
function powerToTroops(p){ return Math.max(1, Math.round((Number(p) || 0) / 9)); }
/* quita esa fracción de TODAS mis tropas (en el hogar). R4.2d: kind = raid | assault | pvp_in y ref único del suceso:
   el servidor aplica la MISMA fracción (acotada) sobre su inventario oficial, una sola vez por ref. */
function applyTroopLoss(frac, kind, ref){
  let lost = 0;
  TROOPS.forEach(t => { const have = Math.floor(state.troops[t.id] || 0), l = Math.min(have, Math.round(have * frac)); if(l > 0){ state.troops[t.id] = have - l; lost += l; } });
  if(lost > 0 && typeof troopsReportLoss === 'function') troopsReportLoss(kind || 'raid', ref || (String(kind || 'raid') + ':' + Date.now() + Math.floor(Math.random() * 99999)), frac);
  return lost;
}
function castleEpicText(kind, A, D, res){
  const at = `<b>${esc(A.name)}</b>${A.tag ? ' [' + esc(A.tag) + ']' : ''} (${esc(A.kingdom)})`, dt = `<b>${esc(D.name)}</b>${D.tag ? ' [' + esc(D.tag) + ']' : ''} (${esc(D.kingdom)})`;
  const loss = `Bajas: ${esc(A.name)} −${fmtNum(res.aLost)} · ${esc(D.name)} −${fmtNum(res.dLost)}`;
  const T = {
    capture:  [`⛓️ ¡${at} aplastó las defensas de ${dt} y CAPTURÓ a su Líder! ${loss}`, `🔥 Las murallas de ${dt} cayeron. ${at} se lleva a su Líder encadenado. ${loss}`],
    victory:  [`⚔️ ${at} venció a ${dt}, pero quedan defensores en pie (${Math.round(res.defRemaining * 100)}%). ${loss}`, `🛡️ Batalla feroz: ${at} se impone ante ${dt} sin romper del todo la defensa. ${loss}`],
    defeat:   [`💀 ${at} fue repelido por ${dt} y huyó con grandes pérdidas. ${loss}`, `🏹 ${dt} resistió el asalto de ${at}. ${loss}`],
    defended: [`🏰 ¡${dt} defendió con éxito su castillo ante ${at}! ${loss}`, `✨ ${at} se estrelló contra la defensa de ${dt}. ${loss}`]
  };
  const arr = T[kind] || T.victory; return arr[Math.floor(Math.random() * arr.length)];
}
function castleReport(kind, A, D, res, extra){
  const titles = {capture:'⛓️ Líder capturado', victory:'⚔️ Victoria', defeat:'💀 Derrota', defended:'🏰 Defensa exitosa'};
  const row = (l, a, d) => `<tr><td>${l}</td><td style="text-align:right">${a}</td><td style="text-align:right">${d}</td></tr>`;
  addMail(`${titles[kind] || 'Batalla'} · ${esc(D.name)}`,
    `<b>${esc(A.name)}</b>${A.tag ? ' [' + esc(A.tag) + ']' : ''} (${esc(A.kingdom)}) <b>vs</b> <b>${esc(D.name)}</b>${D.tag ? ' [' + esc(D.tag) + ']' : ''} (${esc(D.kingdom)})<br>
     <table style="width:100%;font-size:12px;margin-top:6px"><tr><td></td><td style="text-align:right"><b>Atacante</b></td><td style="text-align:right"><b>Defensor</b></td></tr>
     ${row('⚡ Poder', fmtNum(A.power), fmtNum(D.power))}${row('🪖 Tropas', fmtNum(A.troops), fmtNum(D.troops))}${row('☠️ Bajas', '−' + fmtNum(res.aLost), '−' + fmtNum(res.dLost))}${row('🛡️ Defensores restantes', '—', Math.round(res.defRemaining * 100) + '%')}</table>${extra ? '<br>' + extra : ''}`, 'informe', 'batalla');
  const m = postChat(A.name, castleEpicText(kind, A, D, res).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&quot;/g, '"'), false, 'attack');   // el chat muestra texto plano m.kind = 'attack'; m.mine = (A.me || D.me) ? true : false; m.likes = 0; m.xs = 0; m.react = null;
  GameHooks.emit('onAttackFeed', {kind, author:A.name, text:m.text, id:m.id});   // sync.js lo publica en Supabase
}
/* ---- Yo ataco un castillo NPC ---- */
function assaultStatus(tile){
  const cd = Math.max(0, Math.ceil(((state.assaultCd[tile.id] || 0) - Date.now()) / 1000));
  return {cd, hasTroops:getTroopsPower() > 0, canCapture:prisonBuilt() && state.prisoners.length < PRISON_CFG.maxPrisoners && !(state.npcLeaders[tile.id])};
}
function assaultOutcomeLabel(o){ return {capture:'🟣 Captura', victory:'🟢 Victoria', defeat:'🔴 Derrota'}[o] || o; }
function openAssaultModal(idx){
  ensureLeaderState(); ensureRealmState();
  const tile = state.realm[idx]; if(!tile || tile.kind !== 'enemy_castle') return toast('Selecciona un castillo enemigo');
  if(typeof newbieShieldActive === 'function' && newbieShieldActive()) return toast('🛡️ Escudo de novato activo: no puedes atacar hasta que termine');
  const st = assaultStatus(tile), dp = npcCastlePower(tile), mine = getTotalPower();
  const opts = [50, 75, 100].map(p => { const r = resolveCastleBattle(mine * p / 100, dp); return `<button type="button" class="btn sm ${st.cd || !st.hasTroops ? 'dim' : (r.outcome === 'capture' ? 'gold' : '')}" style="margin-top:6px" onclick="startCastleAssault(${idx},${p})">⚔️ Enviar ${p}% · ${assaultOutcomeLabel(r.outcome)}<br><small>${fmtNum(mine * p / 100)} vs ${fmtNum(dp)} · ratio ${r.ratio.toFixed(2)}</small></button>`; }).join('');
  showModal(`<div style="text-align:center"><div style="font-size:17px;font-weight:900">🏴 Asaltar ${esc(tile.name)}</div>
    <div style="font-size:12px;color:var(--mute);margin:4px 0">${esc(tile.owner)} · Castillo Nv. ${tile.lv} · ⚡ ${fmtNum(dp)}</div>
    <div class="info-box" style="text-align:left;font-size:11.5px">Para <b>capturar al Líder</b> debes derrotar por completo sus defensas (ratio ≥ ${PRISON_CFG.captureRatio}) y tener la ${bldName('prison')} con una celda libre. Con ratio 1–${PRISON_CFG.captureRatio} ganas pero quedan defensores y no hay captura. Sufres bajas en todos los casos.</div>
    ${!prisonBuilt() ? `<div class="prereq-box">⛓️ Sin ${bldName('prison')}: el Líder enemigo escapará.</div>` : (state.prisoners.length >= PRISON_CFG.maxPrisoners ? '<div class="prereq-box">⛓️ Celdas llenas: libera o ejecuta a alguien primero.</div>' : '')}
    ${st.cd ? `<div class="prereq-box">⏳ Defensas recuperándose: ${fmtClock(st.cd)}</div>` : ''}${!st.hasTroops ? '<div class="prereq-box">🪖 No tienes tropas.</div>' : ''}
    ${opts}<button type="button" class="btn sm dim" style="margin-top:8px" onclick="closeInfoModal()">Cancelar</button></div>`);
}
function startCastleAssault(idx, pct){
  ensureLeaderState(); ensureRealmState();
  const tile = state.realm[idx]; if(!tile || tile.kind !== 'enemy_castle') return;
  if(typeof newbieShieldActive === 'function' && newbieShieldActive()) return toast('🛡️ Escudo de novato activo: no puedes atacar hasta que termine');
  const st = assaultStatus(tile);
  if(st.cd) return toast('⏳ Sus defensas se están recuperando');
  if(!st.hasTroops) return toast('🪖 No tienes tropas');
  const frac = Math.max(0.25, Math.min(1, pct / 100));
  const mine = getTotalPower() * frac, dp = npcCastlePower(tile), res = resolveCastleBattle(mine, dp);
  const aTroops = Math.floor(TROOPS.reduce((a, t) => a + (state.troops[t.id] || 0), 0) * frac), dTroops = powerToTroops(dp);
  const sentLoss = applyTroopLoss(res.attLoss * frac, 'assault');
  res.aLost = sentLoss; res.dLost = Math.round(dTroops * res.defLoss);
  const me = ensurePlayerState(), A = {name:me.name, tag:(state.guild && state.guild.tag && state.guild.id) ? state.guild.tag : '', kingdom:state.serverName || 'Valoria', power:Math.round(mine), troops:aTroops, me:true};
  const D = {name:npcLeaderInfo(tile).name, tag:npcLeaderInfo(tile).tag, kingdom:npcKingdomOf(tile), power:Math.round(dp), troops:dTroops};
  state.assaultCd[tile.id] = Date.now() + PRISON_CFG.assaultCdSec * 1000;
  let extra = '', kind = res.outcome;
  if(res.outcome === 'capture'){
    const p = captureEnemyLeader(npcLeaderInfo(tile), idx);
    extra = p ? `⛓️ <b>${esc(D.name)}</b> será llevado a tu castillo y encerrado en la ${esc(bldName('prison'))}.` : '🏃 El Líder enemigo logró escapar (sin Prisión, celdas llenas o ya retenido).';
  }
  leaderSyncPush('castle_assault', {target:tile.id, outcome:kind, ratio:+res.ratio.toFixed(3), aLost:res.aLost, dLost:res.dLost});
  GameHooks.emit('onCastleBattle', {kind, attacker:A, defender:D, res, mine:true});
  castleReport(kind, A, D, res, extra);
  saveState(); renderHUD(); closeInfoModal();
  showModal(`<div style="text-align:center"><div style="font-size:42px">${{capture:'⛓️', victory:'⚔️', defeat:'💀'}[kind]}</div>
    <div style="font-size:16px;font-weight:900;margin:4px 0">${assaultOutcomeLabel(kind)}</div>
    <div style="font-size:12.5px;line-height:1.5">${esc(A.name)} vs ${esc(D.name)}<br>Tus bajas: <b>−${fmtNum(res.aLost)}</b> · Bajas enemigas: <b>−${fmtNum(res.dLost)}</b><br>Defensores restantes: <b>${Math.round(res.defRemaining * 100)}%</b></div>
    ${extra ? `<div class="info-box" style="margin-top:8px;font-size:12px">${extra}</div>` : ''}
    <button type="button" class="btn gold" style="margin-top:10px" onclick="closeInfoModal()">Entendido</button>${kind === 'capture' && prisonBuilt() ? `<button type="button" class="btn sm" style="margin-top:6px" onclick="closeInfoModal();openPrisonScreen()">⛓️ Ver Prisión</button>` : ''}</div>`);
}
/* ---- Un NPC asalta MI castillo ---- */
function raidActive(){ return getCastleLv() >= PRISON_CFG.raidMinCastle && !!ensureLeaderState(); }
function tickRaids(){
  if(!state.realm || !raidActive()) return;
  if(typeof newbieShieldActive === 'function' && newbieShieldActive()) return;   // escudo de novato: sin incursiones
  const R = state.npcRaid, now = Date.now();
  if(!R.next){ R.next = now + PRISON_CFG.raidFirstDelaySec * 1000; return; }
  if(now < R.next || now < R.shield) return;
  const [a, b] = PRISON_CFG.raidEverySec; R.next = now + (a + Math.random() * (b - a)) * 1000;
  npcRaid();
}
function npcRaid(force){
  ensureRealmState(); ensureLeaderState();
  const enemies = state.realm.filter(t => t && t.kind === 'enemy_castle'); if(!enemies.length) return false;
  const tile = enemies[Math.floor(Math.random() * enemies.length)], idx = state.realm.indexOf(tile);
  const attP = npcCastlePower(tile) * (0.7 + Math.random() * 0.6), defP = Math.max(0, getTroopsPower() + getHeroesPower() * 0.5);
  const r = defP > 0 ? attP / defP : 99;
  // Perspectiva del ATACANTE (NPC): ratio alto = captura; bajo = derrota (para nosotros: defensa exitosa)
  const rr = resolveCastleBattle(attP, defP), info = npcLeaderInfo(tile);
  const myTroops = Math.floor(TROOPS.reduce((a, t) => a + (state.troops[t.id] || 0), 0));
  const dLost = applyTroopLoss(rr.defLoss, 'raid'), aTroops = powerToTroops(attP);
  rr.aLost = Math.round(aTroops * rr.attLoss); rr.dLost = dLost;
  const me = ensurePlayerState(), A = {name:info.name, tag:info.tag, kingdom:npcKingdomOf(tile), power:Math.round(attP), troops:aTroops};
  const D = {name:me.name, tag:(state.guild && state.guild.id) ? state.guild.tag : '', kingdom:state.serverName || 'Valoria', power:Math.round(defP), troops:myTroops, me:true};
  let kind = rr.outcome === 'defeat' ? 'defended' : rr.outcome, extra = '';
  if(rr.outcome === 'capture'){
    if(state.leader.heroId && state.leader.status === 'free'){ captureMyLeader(info.name, info.tag, info.castleLv, npcKingdomOf(tile), getMyRealmIndex(), idx); extra = `⛓️ Tu Líder <b>${esc(leaderHeroName())}</b> fue capturado y llevado a ${esc(info.name)}.`; }
    else extra = state.leader.heroId ? '🛡️ Tu Líder ya estaba fuera de combate.' : '👑 No tenías Líder elegido: no hubo captura (elígelo en tu Perfil).';
    state.leader.burned = state.leader.burned || state.leader.status !== 'free';
  }
  state.npcRaid.shield = Date.now() + PRISON_CFG.shieldSec * 1000;
  leaderSyncPush('castle_raid', {attacker:info.name, outcome:kind, ratio:+r.toFixed(3), aLost:rr.aLost, dLost:rr.dLost});
  GameHooks.emit('onCastleBattle', {kind, attacker:A, defender:D, res:rr, mine:false});
  castleReport(kind, A, D, rr, extra);
  saveState(); renderHUD(); toast({capture:'⛓️ ¡Capturaron a tu Líder!', victory:'⚔️ Te asaltaron y perdiste tropas', defended:'🏰 ¡Defendiste tu castillo!'}[kind] || '⚔️ Asalto');
  return true;
}
function adminRaid(){ if(!adminAllowed()) return; state.npcRaid.shield = 0; npcRaid(true); }
