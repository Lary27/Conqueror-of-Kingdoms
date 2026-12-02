/* ╔══════════════════════════════════════════════════════════════════════╗
   ║ admin.js · MODO ADMIN SOLO PARA EL DUEÑO
   ╚══════════════════════════════════════════════════════════════════════╝
   QUÉ ES:        Comprueba en Supabase (tabla app_admins) si la cuenta que inició sesión es admin. Solo entonces funcionan el
                  panel Admin (5 toques al título), el botón Admin fijo, la prueba de Prisión y los atajos de depuración.
                  Para los demás jugadores todo eso queda apagado (aunque toquen el título o llamen a las funciones).
   ✏️ EDITAR:      Nada aquí. Para dar/quitar admin se usa el SQL Editor (ver supabase_reino_r2.sql, sección ADMIN).
   🔁 REEMPLAZAR:  El archivo completo.
   ↕️ MOVER:       Después de realm.js y antes del boot. Si lo quitas, NADIE es admin (adminAllowed() devuelve false).
   ⛔ NO TOCAR:    El nombre window.adminAllowed (lo llaman las funciones admin* de game.js / index.html).
   ──────────────────────────────────────────────────────────────────────── */
(function(){
  let ok = false;
  window.adminAllowed = function(){ return ok === true; };
  function applyUi(){
    let saved = false; try{ saved = localStorage.getItem('ConquerorofKingdoms_admin') === '1'; }catch(_){}
    document.body.classList.toggle('admin-on', ok && saved);
    if(!ok){ document.body.classList.remove('speed100'); try{ if(typeof DEBUG !== 'undefined') DEBUG.speed = 1; adminQuestForce = false; }catch(_){} }
  }
  if(!window.COKAuth || !window.COKAuth.ready) return;
  window.COKAuth.ready.then(async sess => {
    try{
      const uid = sess && sess.user && sess.user.id;
      if(uid){
        const {data, error} = await window.COKAuth.client.from('app_admins').select('user_id').eq('user_id', uid).maybeSingle();
        ok = !error && !!data && data.user_id === uid;
      }
    }catch(e){ ok = false; }
    applyUi();
  });
})();
