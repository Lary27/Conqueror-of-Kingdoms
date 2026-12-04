/* ╔══════════════════════════════════════════════════════════════════════╗
   ║ gifts.js · BUZÓN DE REGALOS DE ADMIN (Parte D de PANEL_REGALOS_ADMIN.md)
   ╚══════════════════════════════════════════════════════════════════════╝
   QUÉ ES:        El admin envía regalos por ID desde el panel (RPC admin_gift_send). Aquí el jugador los ve y los RECLAMA (RPC gift_list / gift_claim).
                  💎, recursos y tropas los suma el SERVIDOR y aquí solo se actualiza el espejo; los ítems (acelerador, libros de guerra, sellos
                  de bóveda, bolsas) los devuelve el servidor y se agregan al inventario local (state.speedupMin / combatBooks / vaultSeals / addBag).
   CÓMO SE VE:    Si hay regalos pendientes aparece un botón 🎁 flotante con el número; al tocarlo se abre la lista con «Reclamar». Sin regalos o sin sesión no se ve nada.
   VENTANA GRANDE: Al entrar al juego (una vez por sesión) con regalos pendientes se abre sola una ventana grande con el personaje, un fondo y la lista de regalos.
   🖼️ IMÁGENES:    Súbelas a la MISMA carpeta que index.html del juego (el repositorio del juego), con estos nombres exactos:
                     regalo-personaje.png  → personaje (PNG con fondo transparente, ideal ~600×800 px)
                     regalo-fondo.jpg      → fondo de la ventana (ideal ~800×1200 px)
                   Si una imagen no existe, simplemente no se muestra (no se rompe nada). Para otros nombres/rutas, cambia GIFT_CFG.img y GIFT_CFG.bg.
   ✏️ EDITAR:      GIFT_CFG (intervalo de revisión, posición del botón, rutas de imagen, abrir sola al entrar).
   🔁 REEMPLAZAR:  El archivo completo. Si lo quitas, los regalos quedan en el buzón del servidor (no se pierden) pero el jugador no puede verlos.
   ↕️ MOVER:       Después de resources.js (usa walletApply, resApply, troopsMirrorIfSafe de esos archivos).
   ⛔ NO TOCAR:    Nombres de RPC (gift_list / gift_claim) y los tipos de regalo (gems, resources, troops, item): coinciden con supabase_regalos_admin.sql.
   ──────────────────────────────────────────────────────────────────────── */
const GIFT_CFG = {refreshSec: 180, btnTop: '132px', btnRight: '10px', popupOnEnter: true, img: 'regalo-personaje.png', bg: 'regalo-fondo.jpg'};
let giftSession = null, giftList = [], giftBusy = false, giftOpen = false, giftAutoShown = false;

function giftReady(){ return !!(window.COKAuth && window.COKAuth.client && giftSession && giftSession.user && giftSession.server); }
function giftEsc(t){ return String(t == null ? '' : t).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c])); }
function giftNum(n){ try{ return fmtNum(n); }catch(e){ return String(n); } }

/* Texto legible de un regalo */
function giftLabel(g){
  const p = g.payload || {};
  if(g.kind === 'gems') return `💎 ${giftNum(p.amount)} diamantes`;
  if(g.kind === 'resources'){
    const parts = [['food', '🌾'], ['wood', '🪵'], ['stone', '🪨'], ['gold', '🪙']].filter(x => Number(p[x[0]]) > 0).map(x => `${x[1]} ${giftNum(p[x[0]])}`);
    return parts.join(' · ') || 'Recursos';
  }
  if(g.kind === 'troops'){
    let nm = p.troop_id;
    try{ const t = TROOPS.find(x => x.id === p.troop_id); if(t) nm = (t.ico || '') + ' ' + (t.name || t.id); }catch(e){}
    return `${giftNum(p.qty)} × ${nm}`;
  }
  if(g.kind === 'item'){
    if(p.item === 'speedup') return `⏩ ${giftNum(p.minutes)} min de aceleración`;
    if(p.item === 'books') return `📕 ${giftNum(p.qty)} Libros de guerra`;
    if(p.item === 'seals') return `🔏 ${giftNum(p.qty)} Sellos de Bóveda`;
    if(p.item === 'bag'){ const ico = {food: '🌾', wood: '🪵', stone: '🪨', gold: '🪙'}[p.res] || ''; return `🎒 ${giftNum(p.qty)} × bolsa ${ico} ${giftNum(p.size)}`; }
  }
  return 'Regalo';
}

/* Agrega un ítem recibido al inventario local (los ítems aún no viven en el servidor) */
function giftApplyItem(p){
  if(!p) return;
  if(p.item === 'speedup') state.speedupMin = (state.speedupMin || 0) + Number(p.minutes || 0);
  else if(p.item === 'books') state.combatBooks = (state.combatBooks || 0) + Number(p.qty || 0);
  else if(p.item === 'seals') state.vaultSeals = (state.vaultSeals || 0) + Number(p.qty || 0);
  else if(p.item === 'bag') addBag(p.res, Number(p.size), Number(p.qty || 1));
  try{ saveState(); renderHUD(); }catch(e){}
}

/* ── Interfaz: botón flotante + lista ── */
function giftEnsureUI(){
  if(document.getElementById('cok-gift-btn')) return;
  const st = document.createElement('style');
  st.textContent = `#cok-gift-btn{position:fixed;top:${GIFT_CFG.btnTop};right:${GIFT_CFG.btnRight};z-index:9000;display:none;width:46px;height:46px;border-radius:50%;border:2px solid #d4af37;background:#13294b;color:#fff;font-size:22px;box-shadow:0 2px 8px rgba(0,0,0,.5);cursor:pointer;padding:0}
#cok-gift-btn i{position:absolute;top:-6px;right:-6px;min-width:20px;height:20px;border-radius:10px;background:#d33;color:#fff;font:700 12px/20px sans-serif;text-align:center;font-style:normal}
#cok-gift-ov{position:fixed;inset:0;z-index:9500;display:none;background:rgba(0,0,0,.6);align-items:center;justify-content:center;padding:12px}
#cok-gift-box{width:100%;max-width:440px;max-height:92vh;overflow-y:auto;-webkit-overflow-scrolling:touch;background:linear-gradient(rgba(14,29,54,.55),rgba(14,29,54,.88)),url('${GIFT_CFG.bg}') center/cover no-repeat,#0e1d36;border:3px solid #d4af37;border-radius:16px;padding:16px;color:#f1e6c8;font-family:sans-serif;text-align:center;box-shadow:0 0 30px rgba(212,175,55,.45)}
#cok-gift-box .cok-hero{display:block;margin:0 auto 6px;max-width:80%;max-height:34vh;object-fit:contain;filter:drop-shadow(0 4px 8px rgba(0,0,0,.6))}
#cok-gift-box h2{margin:0 0 12px;font-size:24px;color:#f5d36b;text-shadow:0 2px 6px rgba(0,0,0,.7)}
.cok-gift-row{background:rgba(22,41,74,.88);border:1px solid #2c4a7c;border-radius:10px;padding:10px;margin-bottom:8px;text-align:left}
.cok-gift-row b{display:block;font-size:17px}.cok-gift-row span{display:block;font-size:12px;opacity:.8;margin:3px 0 6px}
.cok-gift-row button,#cok-gift-box .cok-close{background:#d4af37;color:#1a1200;border:0;border-radius:8px;padding:8px 14px;font-weight:700;font-size:14px;min-height:40px}
#cok-gift-box .cok-close{background:#2c4a7c;color:#fff;width:100%;margin-top:4px}
#cok-gift-box .cok-all{width:100%;margin-top:4px;font-size:16px;min-height:46px}`;
  document.head.appendChild(st);
  const b = document.createElement('button'); b.id = 'cok-gift-btn'; b.type = 'button'; b.title = 'Regalos'; b.innerHTML = '🎁<i>0</i>'; b.onclick = giftShow;
  document.body.appendChild(b);
  const ov = document.createElement('div'); ov.id = 'cok-gift-ov'; ov.innerHTML = '<div id="cok-gift-box"></div>';
  ov.addEventListener('click', e => { if(e.target === ov) giftHide(); });
  document.body.appendChild(ov);
}
function giftRender(){
  giftEnsureUI();
  const btn = document.getElementById('cok-gift-btn');
  btn.style.display = giftList.length ? 'block' : 'none';
  btn.querySelector('i').textContent = giftList.length;
  if(!giftOpen) return;
  const box = document.getElementById('cok-gift-box');
  if(!giftList.length){ giftHide(); return; }
  const hero = GIFT_CFG.img ? `<img class="cok-hero" src="${giftEsc(GIFT_CFG.img)}" alt="" onerror="this.style.display='none'">` : '';
  box.innerHTML = hero + '<h2>🎁 ¡Tienes ' + (giftList.length > 1 ? 'regalos' : 'un regalo') + '!</h2>' + giftList.map(g =>
    `<div class="cok-gift-row"><b>${giftEsc(giftLabel(g))}</b>${g.message ? `<span>✉️ ${giftEsc(g.message)}</span>` : '<span>Regalo del equipo del juego</span>'}<button type="button" data-gid="${g.id}">Reclamar</button></div>`).join('')
    + (giftList.length > 1 ? '<button type="button" class="cok-all">Reclamar todo</button>' : '')
    + '<button type="button" class="cok-close">Cerrar</button>';
  box.querySelectorAll('button[data-gid]').forEach(b => { b.onclick = () => giftClaim(Number(b.getAttribute('data-gid'))); });
  const all = box.querySelector('.cok-all'); if(all) all.onclick = giftClaimAll;
  box.querySelector('.cok-close').onclick = giftHide;
}
function giftShow(){ giftOpen = true; document.getElementById('cok-gift-ov').style.display = 'flex'; giftRender(); }
function giftHide(){ giftOpen = false; const ov = document.getElementById('cok-gift-ov'); if(ov) ov.style.display = 'none'; }

/* ── Leer los regalos pendientes ── */
async function giftRefresh(){
  if(!giftReady()) return;
  try{
    const {data, error} = await window.COKAuth.client.rpc('gift_list', {p_server: String(giftSession.server.id)});
    if(error) throw error;
    const before = giftList.length;
    giftList = (data && Array.isArray(data.gifts)) ? data.gifts : [];
    giftRender();
    if(GIFT_CFG.popupOnEnter && !giftAutoShown && giftList.length){
      giftAutoShown = true;
      let seen = false; try{ seen = sessionStorage.getItem('cok-gift-popup') === '1'; sessionStorage.setItem('cok-gift-popup', '1'); }catch(e){}
      if(!seen) giftShow();
    }
    if(giftList.length > before){ try{ toast(`🎁 Tienes ${giftList.length} regalo${giftList.length > 1 ? 's' : ''} por reclamar`); }catch(e){} }
  }catch(e){ console.warn('[gifts] list', e && e.message); }
}

/* ── Reclamar: el servidor marca el regalo (una sola vez) y entrega 💎/recursos/tropas; los ítems se agregan aquí ── */
async function giftClaim(id){
  if(giftBusy || !giftReady()) return;
  giftBusy = true;
  try{
    const g = giftList.find(x => x.id === id);
    const {data, error} = await window.COKAuth.client.rpc('gift_claim', {p_server: String(giftSession.server.id), p_gift_id: id});
    if(error) throw error;
    if(!data || data.ok === false){
      const why = data && data.error;
      try{ toast(why === 'not_found' ? '⚠️ Ese regalo ya no está disponible' : '⚠️ No se pudo reclamar el regalo (' + (why || 'error') + ')'); }catch(e){}
      if(why === 'not_found') giftList = giftList.filter(x => x.id !== id);
    }else{
      giftList = giftList.filter(x => x.id !== id);
      if(!data.duplicate){
        if(data.kind === 'gems' && data.gems != null){ try{ walletApply(data.gems); }catch(e){} }
        else if(data.kind === 'resources'){ try{ resApply(data); }catch(e){} }
        else if(data.kind === 'troops'){ try{ if(!troopsMirrorIfSafe(data.troops)) troopsInit(); }catch(e){} }
        else if(data.kind === 'item'){ giftApplyItem(data.payload); }
        try{ toast('🎁 ¡Regalo recibido! ' + (g ? giftLabel(g) : '')); }catch(e){}
      }
    }
  }catch(e){
    console.warn('[gifts] claim', e && e.message);
    try{ toast('⚠️ Sin conexión: el regalo sigue guardado, inténtalo de nuevo'); }catch(e2){}
  }finally{ giftBusy = false; giftRender(); }
}

/* ── Reclamar todos los regalos pendientes, uno tras otro ── */
async function giftClaimAll(){
  const ids = giftList.map(g => g.id);
  for(const id of ids){ if(!giftReady()) break; await giftClaim(id); }
}

/* ── Arranque: misma sesión que auth.js ── */
(function giftBoot(){
  if(!window.COKAuth || !window.COKAuth.ready) return;
  window.COKAuth.ready.then(sess => {
    giftSession = sess;
    if(!giftReady()) return;
    setTimeout(giftRefresh, 2500);
    setInterval(() => { if(!document.hidden) giftRefresh(); }, GIFT_CFG.refreshSec * 1000);
    document.addEventListener('visibilitychange', () => { if(!document.hidden) giftRefresh(); });
  }).catch(() => {});
})();
