/* ┌─ GUÍA · auth.js
   │ QUÉ ES:       Login/registro, selector de servidor y menú de cuenta (Supabase). Expone window.COKAuth = {client, ready}.
   │ ✏️ EDITAR:     SUPABASE_URL y SUPABASE_PUBLISHABLE_KEY (solo clave publishable). Textos de la pantalla de acceso.
   │ 🔁 REEMPLAZAR: El archivo completo manteniendo window.COKAuth.ready (el boot la espera).
   │ ⛔ NO TOCAR:   Tablas usadas: player_profiles, server_members, game_servers (deben existir en Supabase con RLS).
   └────────────────────────────────────────────────────────── */
/* Conqueror of Kingdoms · acceso y cuenta (fase 1)
   Cargar después de supabase-js, Game.js y map.js, antes del script de boot. */
(() => {
  'use strict';
  const SUPABASE_URL = 'https://irufnbzujueqohwlgyqe.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_IRL17H1GPi2oQSV_Y4VVow_r1iuz17W';
  if (!window.supabase?.createClient) {
    console.error('Supabase JS no se cargó antes de auth.js.');
    return;
  }
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  let resolveReady;
  const ready = new Promise(resolve => { resolveReady = resolve; });
  let mode = 'login';
  let activeUser = null;
  let servers = [];
  let busy = false;

  const style = document.createElement('style');
  style.textContent = `
    #cok-auth-gate{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:18px;background:radial-gradient(ellipse at top,#243b35,#080e0d 72%);color:#f5f5f4;font-family:system-ui,sans-serif}
    #cok-auth-card{box-sizing:border-box;width:min(440px,100%);max-height:92vh;overflow:auto;background:#111b19;border:1px solid #53635c;border-radius:18px;padding:22px;box-shadow:0 18px 60px #000b}
    #cok-auth-card h1{font-size:23px;margin:0 0 5px;text-align:center}#cok-auth-card p{color:#b8c4be;font-size:13px;line-height:1.45;text-align:center}
    #cok-auth-card label{display:block;font-size:12px;color:#cbd5d1;margin:12px 0 5px}#cok-auth-card input,#cok-auth-card select{box-sizing:border-box;width:100%;padding:12px;border-radius:9px;border:1px solid #52625b;background:#0b1210;color:#fff;font:inherit}
    #cok-auth-card button{width:100%;padding:12px;border:0;border-radius:9px;background:#16804f;color:white;font-weight:700;margin-top:10px;font:inherit;cursor:pointer}#cok-auth-card button.alt{background:#26342f;border:1px solid #52625b}#cok-auth-card button:disabled{opacity:.5}
    #cok-auth-message{min-height:38px;margin-top:10px;color:#fcd34d;font-size:12px;white-space:pre-wrap;text-align:center}#cok-auth-switch{color:#a7d7bd;text-decoration:underline;background:none!important;padding:4px!important}
    #cok-account-control{position:fixed;right:12px;top:12px;z-index:1000000;font:13px system-ui,sans-serif;color:#fff}
    #cok-account-toggle{background:#182720;color:#fff;border:1px solid #84958b;border-radius:10px;padding:9px 12px;font-weight:700;cursor:pointer}
    #cok-account-panel{display:none;position:absolute;right:0;top:44px;width:230px;background:#111b19;border:1px solid #53635c;border-radius:12px;padding:12px;box-shadow:0 10px 30px #000b}
    #cok-account-panel.open{display:block}#cok-account-panel strong{display:block;overflow-wrap:anywhere;margin-bottom:5px}#cok-account-panel small{color:#b8c4be}#cok-account-panel button{width:100%;padding:9px;margin-top:8px;border:1px solid #52625b;border-radius:8px;background:#26342f;color:#fff;cursor:pointer}
  `;
  document.head.appendChild(style);

  const gate = document.createElement('div');
  gate.id = 'cok-auth-gate';
  gate.innerHTML = `<section id="cok-auth-card" aria-live="polite"><h1>⚔️ Conqueror of Kingdoms</h1><p>Inicia sesión para entrar a tu reino. Tu sesión permanecerá abierta en este dispositivo hasta que cierres sesión.</p><div id="cok-auth-form-area"><label for="cok-email">Correo electrónico</label><input id="cok-email" type="email" autocomplete="email" placeholder="tu@correo.com"><label for="cok-password">Contraseña</label><input id="cok-password" type="password" autocomplete="current-password" placeholder="Tu contraseña"><div id="cok-name-wrap" hidden><label for="cok-player-name">Nombre de cuenta</label><input id="cok-player-name" type="text" maxlength="40" placeholder="Tu nombre de cuenta" autocomplete="name"></div><button id="cok-submit">Iniciar sesión</button><button id="cok-forgot" class="alt">Olvidé mi contraseña</button><button id="cok-auth-switch" class="alt">¿No tienes cuenta? Crear cuenta</button></div><div id="cok-server-area" hidden><label for="cok-server">Selecciona tu servidor</label><select id="cok-server"></select><button id="cok-enter-world">Entrar al mundo</button><button id="cok-signout-picker" class="alt">Cerrar sesión / Cambiar cuenta</button></div><div id="cok-auth-message"></div></section>`;
  document.body.appendChild(gate);
  const $ = id => document.getElementById(id);
  const msg = value => { $('cok-auth-message').textContent = value || ''; };
  const setBusy = value => {
    busy = value;
    ['cok-submit','cok-forgot','cok-auth-switch','cok-enter-world','cok-signout-picker'].forEach(id => { const el=$(id); if(el) el.disabled=!!value; });
  };
  const safeText = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const accountName = user => (user.user_metadata?.nombre || user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || 'Jugador').slice(0,40);
  const randomCastleName = () => {
    const a=['Valiente','Dorado','Antiguo','Silente','Fuerte','Eterno','Noble','Brumoso'];
    const b=['León','Cuervo','Dragón','Roble','Lobo','Fénix','Halcon','Ciervo'];
    return `Castillo ${a[Math.floor(Math.random()*a.length)]} ${b[Math.floor(Math.random()*b.length)]}`;
  };
  const redirectUrl = () => `${window.location.origin}${window.location.pathname}`;

  async function showServerPicker(user) {
    activeUser = user;
    msg('Comprobando los servidores disponibles…');
    const {data,error} = await sb.from('game_servers').select('id,name,status').eq('status','open').order('sort_order');
    if(error) throw new Error('No se pudieron cargar los servidores. Revisa la instalación SQL. Detalle: '+error.message);
    servers = data || [];
    if(!servers.length) throw new Error('No hay servidores abiertos. Revisa la tabla game_servers.');
    $('cok-auth-form-area').hidden = true;
    $('cok-server-area').hidden = false;
    $('cok-server').innerHTML = servers.map(s => `<option value="${safeText(s.id)}">${safeText(s.name)}</option>`).join('');
    msg('Tu cuenta está reconocida. Selecciona el servidor para entrar.');
  }

  async function finishLogin() {
    const server = servers.find(s => String(s.id) === $('cok-server').value);
    if(!server || !activeUser) throw new Error('Selecciona un servidor válido.');
    setBusy(true); msg('Preparando tu cuenta…');
    const displayName = accountName(activeUser);
    const {error:profileError} = await sb.from('player_profiles').upsert({user_id:activeUser.id,display_name:displayName},{onConflict:'user_id'});
    if(profileError) throw new Error('No se pudo guardar tu perfil: '+profileError.message);
    const {data:existing,error:lookupError} = await sb.from('server_members').select('player_name').eq('user_id',activeUser.id).eq('server_id',server.id).maybeSingle();
    if(lookupError) throw new Error('No se pudo consultar tu castillo: '+lookupError.message);
    const castleName = existing?.player_name || randomCastleName();
    const {error:memberError} = await sb.from('server_members').upsert({user_id:activeUser.id,server_id:server.id,player_name:castleName},{onConflict:'user_id,server_id'});
    if(memberError) throw new Error('No se pudo registrar tu castillo en el servidor: '+memberError.message);
    msg('Acceso correcto. Abriendo el reino…');
    gate.remove();
    mountAccountMenu(activeUser,displayName,server);
    resolveReady({user:activeUser,server,displayName,castleName});
  }

  async function signOutAndReload() {
    if(busy) return;
    setBusy(true); msg('Cerrando sesión…');
    const {error} = await sb.auth.signOut();
    if(error) { setBusy(false); msg('No se pudo cerrar sesión: '+error.message); return; }
    window.location.replace(redirectUrl());
  }

  function mountAccountMenu(user,displayName,server) {
    const root=document.createElement('div'); root.id='cok-account-control';
    root.innerHTML=`<button id="cok-account-toggle" type="button">☰ Mi cuenta</button><div id="cok-account-panel"><strong>${safeText(displayName)}</strong><small>${safeText(user.email)}<br>${safeText(server.name)}</small><button id="cok-account-change" type="button">Cambiar cuenta</button><button id="cok-account-logout" type="button">Cerrar sesión</button></div>`;
    document.body.appendChild(root);
    $('cok-account-toggle').addEventListener('click',()=> $('cok-account-panel').classList.toggle('open'));
    $('cok-account-change').addEventListener('click',signOutAndReload);
    $('cok-account-logout').addEventListener('click',signOutAndReload);
  }

  $('cok-auth-switch').addEventListener('click',()=>{
    mode = mode==='login' ? 'signup' : 'login';
    $('cok-submit').textContent = mode==='login' ? 'Iniciar sesión' : 'Crear cuenta';
    $('cok-password').autocomplete = mode==='login' ? 'current-password' : 'new-password';
    $('cok-name-wrap').hidden = mode==='login';
    $('cok-forgot').hidden = mode!=='login';
    $('cok-auth-switch').textContent = mode==='login' ? '¿No tienes cuenta? Crear cuenta' : 'Ya tengo cuenta · Iniciar sesión';
    msg(mode==='signup' ? 'Usa un correo válido. Te enviaremos el enlace de confirmación a GitHub Pages.' : '');
  });
  $('cok-submit').addEventListener('click',async()=>{
    if(busy) return;
    setBusy(true); msg('Conectando con Supabase…');
    try {
      const email=$('cok-email').value.trim(); const password=$('cok-password').value;
      if(!email || !password) throw new Error('Escribe tu correo y contraseña.');
      let result;
      if(mode==='signup') {
        const nombre=$('cok-player-name').value.trim();
        if(nombre.length<3) throw new Error('El nombre de cuenta debe tener al menos 3 caracteres.');
        result=await sb.auth.signUp({email,password,options:{data:{nombre,full_name:nombre},emailRedirectTo:redirectUrl()}});
        if(result.error) throw result.error;
        if(!result.data.session) { msg('Cuenta creada. Revisa tu correo y confirma el enlace. Después vuelve a esta página e inicia sesión.'); return; }
      } else {
        result=await sb.auth.signInWithPassword({email,password});
        if(result.error) throw result.error;
      }
      await showServerPicker(result.data.user);
    } catch(e) { msg(e.message || 'No se pudo completar el acceso.'); }
    finally { setBusy(false); }
  });
  $('cok-forgot').addEventListener('click',async()=>{
    if(busy) return;
    const email=$('cok-email').value.trim();
    if(!email) { msg('Escribe primero tu correo para enviarte el enlace de recuperación.'); return; }
    setBusy(true); msg('Enviando recuperación de contraseña…');
    try {
      const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:redirectUrl()});
      if(error) throw error;
      msg('Si el correo está registrado, recibirás un enlace para restablecer la contraseña.');
    } catch(e) { msg(e.message || 'No se pudo enviar el correo.'); }
    finally { setBusy(false); }
  });
  $('cok-enter-world').addEventListener('click',async()=>{
    if(busy) return;
    try { await finishLogin(); } catch(e) { msg(e.message || 'No se pudo entrar al servidor.'); setBusy(false); }
  });
  $('cok-signout-picker').addEventListener('click',signOutAndReload);

  (async()=>{
    try {
      msg('Comprobando si ya tienes una sesión…');
      const {data,error}=await sb.auth.getSession();
      if(error) throw error;
      if(data.session?.user) await showServerPicker(data.session.user);
      else msg('Inicia sesión o crea una cuenta para continuar.');
    } catch(e) { msg(e.message || 'No se pudo comprobar la sesión.'); }
  })();

  window.COKAuth={client:sb,ready};
})();
