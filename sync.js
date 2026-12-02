/* ╔══════════════════════════════════════════════════════════════════════╗
   ║ sync.js · SINCRONIZACIÓN con Supabase: Líder, Prisión y Chat de Ataques
   ╚══════════════════════════════════════════════════════════════════════╝
   QUÉ ES:        Vacía state.syncQueue → tabla leader_events (auditoría, sin duplicados por client_id), refleja el estado de mi Líder
                  en player_leaders y comparte los mensajes épicos del Chat de Ataques con los demás jugadores del servidor
                  (tabla attack_feed). Si no hay sesión/red, TODO sigue funcionando en local y se reintenta luego.
   ✏️ EDITAR:      SYNC_CFG (intervalos y límites).
   🔁 REEMPLAZAR:  El archivo completo. Si lo quitas, el juego funciona igual (solo sin sincronizar).
   ↕️ MOVER:       Después de alliance.js y antes del boot.
   ⛔ NO TOCAR:    Nombres de tablas/columnas (coinciden con supabase_prision.sql) y la forma de state.syncQueue.
   ──────────────────────────────────────────────────────────────────────── */
const SYNC_CFG = {flushEverySec: 20, pullFeedEverySec: 60, feedLimit: 25, batch: 25};
let syncSession = null, syncBusy = false, syncSeenFeed = {};
function syncReady(){ return !!(window.COKAuth && window.COKAuth.client && syncSession && syncSession.user && syncSession.server); }
function syncServer(){ return String(syncSession.server.id); }

/* 1 · Cola → leader_events (+ estado público del Líder) */
async function syncFlush(){
  if(!syncReady() || syncBusy || typeof state === 'undefined' || !Array.isArray(state.syncQueue)) return;
  syncBusy = true;
  const sb = window.COKAuth.client, uid = syncSession.user.id, sid = syncServer();
  try{
    const items = state.syncQueue.slice(0, SYNC_CFG.batch);
    if(items.length){
      const rows = items.map(q => ({user_id: uid, server_id: sid, client_id: String(q.id), event_type: String(q.type), payload: q.payload || {}, created_at: new Date(q.at || Date.now()).toISOString()}));
      const {error} = await sb.from('leader_events').upsert(rows, {onConflict: 'user_id,client_id', ignoreDuplicates: true});
      if(error) throw error;
      const done = new Set(items.map(q => q.id));
      state.syncQueue = state.syncQueue.filter(q => !done.has(q.id));
      saveState();
    }
    const L = state.leader || {}, cap = L.cap || {};
    const {error: e2} = await sb.from('player_leaders').upsert({
      user_id: uid, server_id: sid, hero_id: L.heroId || null, status: L.status || 'free',
      captor_name: cap.by || null, captor_tag: cap.tag || null, captor_kingdom: cap.kingdom || null,
      captured_until: cap.until ? new Date(cap.until).toISOString() : null, burned: !!L.burned, updated_at: new Date().toISOString()
    }, {onConflict: 'user_id,server_id'});
    if(e2) throw e2;
  }catch(e){ console.warn('[sync] flush', e && e.message); }
  syncBusy = false;
}

/* 2 · Chat de Ataques compartido (attack_feed) */
async function syncPushFeed(p){
  if(!syncReady() || !p || window.__noFeedPush) return;
  const text = String(p.text || '').slice(0, 320), author = String(p.author || 'Jugador').slice(0, 40);
  if(!text) return;
  syncSeenFeed['own:' + p.id] = 1;
  const {error} = await window.COKAuth.client.from('attack_feed').insert({user_id: syncSession.user.id, server_id: syncServer(), author, kind: ['capture', 'victory', 'defeat', 'defended'].includes(p.kind) ? p.kind : 'victory', body: text});
  if(error) console.warn('[sync] feed push', error.message);
}
async function syncPullFeed(){
  if(!syncReady() || typeof chatList !== 'function') return;
  const {data, error} = await window.COKAuth.client.from('attack_feed').select('id,user_id,author,kind,body,created_at').eq('server_id', syncServer()).order('created_at', {ascending: false}).limit(SYNC_CFG.feedLimit);
  if(error){ console.warn('[sync] feed pull', error.message); return; }
  const list = chatList('attack'); let added = false;
  (data || []).slice().reverse().forEach(r => {
    if(r.user_id === syncSession.user.id || syncSeenFeed[r.id]) return;   // lo mío ya está en local
    syncSeenFeed[r.id] = 1;
    const m = {id: 'f' + r.id, ts: Date.parse(r.created_at) || Date.now(), name: String(r.author), text: String(r.body), sys: false, kind: 'attack', mine: false, likes: 0, xs: 0, react: null};
    list.push(m); added = true;
  });
  if(added){ list.sort((a, b) => a.ts - b.ts); while(list.length > (typeof CHAT_MAX === 'number' ? CHAT_MAX : 60)) list.shift(); if(typeof renderHUD === 'function') renderHUD(); }
}

/* 3 · Arranque: espera la misma sesión que auth.js (sin tocar el boot) */
(function syncInit(){
  if(typeof GameHooks !== 'undefined') GameHooks.on('onAttackFeed', syncPushFeed);
  if(!window.COKAuth || !window.COKAuth.ready) return;
  window.COKAuth.ready.then(sess => {
    syncSession = sess;
    setTimeout(() => { syncFlush(); syncPullFeed(); }, 2500);
    setInterval(() => { if(!document.hidden) syncFlush(); }, SYNC_CFG.flushEverySec * 1000);
    setInterval(() => { if(!document.hidden) syncPullFeed(); }, SYNC_CFG.pullFeedEverySec * 1000);
    window.addEventListener('pagehide', () => { try{ syncFlush(); }catch(e){} });
  }).catch(() => {});
})();
