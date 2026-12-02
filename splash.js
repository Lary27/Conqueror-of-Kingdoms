/* ╔══════════════════════════════════════════════════════════════════════╗
   ║ splash.js · PANTALLA INICIAL (Splash + Login) de Conqueror of Kingdoms (Bloque R6.1)
   ╚══════════════════════════════════════════════════════════════════════╝
   QUÉ ES:        Pantalla de bienvenida con video de fondo a pantalla completa, fase 1 (barra de carga con % y mensajes)
                  y fase 2 (botones: Google, Correo, Invitado). Se dibuja ENCIMA del acceso de auth.js, que sigue siendo quien
                  elige servidor y deja entrar al juego. Usa el MISMO cliente de Supabase que auth.js (window.COKAuth.client):
                  aquí NO hay que pegar claves.
   ✏️ EDITAR:      Solo el bloque SPLASH_CFG de abajo (video, textos, mensajes, imágenes a precargar, duración mínima).
   🔁 REEMPLAZAR:  El archivo completo. Si lo quitas, el juego sigue funcionando con el acceso sencillo de auth.js.
   ↕️ MOVER:       Debe cargarse DESPUÉS de auth.js y ANTES del arranque (boot).
   ⛔ NO TOCAR:    window.COKAuth (lo crea auth.js), la clave de sessionStorage 'cok-splash-skip' y los ids que empiezan por «cok-sp-».
   FLUJO:         Google → redirige a Google y vuelve a esta página (auth.js detecta la sesión y muestra el selector de servidor).
                  Correo / Invitado → al conseguir sesión se recarga la página; la pantalla de carga se salta y auth.js muestra el
                  selector de servidor. Si ya tienes sesión guardada, tras la carga la pantalla se desvanece y ves el selector.
   ──────────────────────────────────────────────────────────────────────── */
const SPLASH_CFG = {
  title: 'Conqueror of Kingdoms',
  subtitle: 'Forja tu reino. Conquista el mundo.',
  logoUrl: '',                        // opcional: 'logo.png' (si lo pones, sustituye al título de texto)
  video: 'fondo.mp4',                 // video de fondo (en la MISMA carpeta que index.html)
  videoPortrait: 'fondo-vertical.mp4',// opcional: video para celular vertical. Si no existe se usa «video»
  poster: '',                         // opcional: 'fondo.jpg' (imagen mientras carga el video)
  preload: [                          // imágenes que se descargan durante la barra de carga
    'assets/buildings/castle.png', 'assets/buildings/farm.png'
  ],
  minLoadMs: 3200,                    // la barra tarda al menos esto (para que se aprecie)
  maxLoadMs: 15000,                   // si algo se atasca, a los 15 s se continúa igualmente
  messages: [                         // [desde % , texto]
    [0,  'Verificando versión...'],
    [18, 'Cargando paquetes de recursos...'],
    [45, 'Forjando murallas y torres...'],
    [70, 'Preparando reinos...'],
    [90, 'Reuniendo a tus ejércitos...'],
    [99, '¡Listo para la conquista!']
  ],
  version: 'v1.0'
};

(() => {
  'use strict';

  /* ── Lógica pura (se prueba aparte) ─────────────────────────────────── */
  function splashMessageFor(pct, list){
    let out = list[0][1];
    for(const [from, text] of list){ if(pct >= from) out = text; }
    return out;
  }
  /* Progreso mostrado: avanza suave con el tiempo, pero nunca pasa de 95 % hasta que lo real esté listo, y nunca baja. */
  function splashProgress(elapsedMs, realDone, cfg, prev){
    const t = Math.min(1, elapsedMs / cfg.minLoadMs);
    let p = 100 * (1 - Math.pow(1 - t, 2));               // sube rápido y frena
    if(!realDone) p = Math.min(p, 95);
    if(elapsedMs < cfg.minLoadMs) p = Math.min(p, 99);
    if(realDone && elapsedMs >= cfg.minLoadMs) p = 100;
    return Math.max(prev || 0, Math.floor(p));
  }
  window.COKSplash = {_test: {splashMessageFor, splashProgress}};

  if(typeof document === 'undefined' || !document.body) return;
  const auth = window.COKAuth;
  const sb = auth && auth.client;
  const SKIP_KEY = 'cok-splash-skip';
  const returningFromOAuth = /[#?&](access_token|code|error_description)=/.test(location.hash + location.search);
  let skip = false;
  try{ skip = sessionStorage.getItem(SKIP_KEY) === '1'; sessionStorage.removeItem(SKIP_KEY); }catch(e){}
  if(skip || returningFromOAuth || !sb) return;   // vuelta de Google o recarga tras iniciar sesión: se ve directamente el selector de servidor

  /* ── Estilos ─────────────────────────────────────────────────────────── */
  const css = document.createElement('style');
  css.textContent = `
    #cok-sp{position:fixed;inset:0;width:100%;height:max(100%,var(--cok-vh,0px));-webkit-text-size-adjust:100%;text-size-adjust:100%;z-index:2147483600;overflow:hidden;color:#f8f1dc;font-family:'Trebuchet MS','Segoe UI',system-ui,sans-serif;
      background:radial-gradient(ellipse at 50% 30%,#3a2a12 0%,#150f08 55%,#050403 100%);transition:opacity .7s ease}
    #cok-sp.out{opacity:0;pointer-events:none}
    #cok-sp-video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none;opacity:0;transition:opacity 1.2s ease}
    #cok-sp-video.on{opacity:1}
    #cok-sp-shade{position:absolute;inset:0;background:
      linear-gradient(180deg,rgba(0,0,0,.55) 0%,rgba(0,0,0,.05) 32%,rgba(0,0,0,.15) 55%,rgba(0,0,0,.80) 100%),
      radial-gradient(ellipse at center,transparent 45%,rgba(0,0,0,.6) 100%)}
    #cok-sp-wrap{position:relative;z-index:2;height:100%;overflow-y:auto;overflow-x:hidden;display:flex;flex-direction:column;align-items:center;justify-content:space-between;
      padding:max(26px,env(safe-area-inset-top)) 20px max(28px,env(safe-area-inset-bottom));box-sizing:border-box}
    #cok-sp-brand{margin-top:clamp(8px,6vh,60px);text-align:center;animation:cok-sp-rise 1.2s ease both}
    #cok-sp-brand img{max-width:min(78vw,420px);max-height:30vh;filter:drop-shadow(0 6px 18px #000)}
    #cok-sp-title{margin:0;font-size:clamp(30px,7.2vw,64px);line-height:1.02;font-weight:900;letter-spacing:.04em;text-transform:uppercase;
      background:linear-gradient(180deg,#fff6d2 0%,#f4c95d 45%,#b9791d 100%);-webkit-background-clip:text;background-clip:text;color:transparent;
      filter:drop-shadow(0 3px 0 #3b2306) drop-shadow(0 8px 16px #000)}
    #cok-sp-sub{margin:10px 0 0;font-size:clamp(12px,2.6vw,17px);letter-spacing:.22em;text-transform:uppercase;color:#f3e3b4;text-shadow:0 2px 8px #000}
    #cok-sp-bottom{width:min(520px,100%);display:flex;flex-direction:column;align-items:center;gap:12px;min-height:230px;justify-content:flex-end}
    #cok-sp-load{width:100%;transition:opacity .6s ease,transform .6s ease}
    #cok-sp-load.out{opacity:0;transform:translateY(12px);pointer-events:none;position:absolute;visibility:hidden;transition:opacity .6s,transform .6s,visibility 0s .6s}
    #cok-sp-msg{display:flex;justify-content:space-between;font-size:13px;color:#f3e3b4;margin-bottom:7px;text-shadow:0 1px 6px #000}
    #cok-sp-bar{height:14px;border-radius:9px;background:rgba(0,0,0,.6);border:1px solid #c79a3b;padding:2px;box-shadow:0 0 14px rgba(0,0,0,.7),inset 0 0 6px #000}
    #cok-sp-fill{height:100%;width:0;border-radius:6px;background:linear-gradient(90deg,#8a5a12,#e8b84a 60%,#fff2b8);box-shadow:0 0 10px rgba(244,201,93,.75);transition:width .18s linear}
    #cok-sp-ver{font-size:11px;color:#b9a77a;margin-top:2px;text-align:right}
    #cok-sp-login{width:100%;display:none;flex-direction:column;gap:11px;opacity:0;transform:translateY(14px);transition:opacity .7s ease,transform .7s ease}
    #cok-sp-login.in{display:flex}#cok-sp-login.show{opacity:1;transform:none}
    .cok-sp-btn{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;padding:14px 16px;border-radius:12px;border:1px solid #c79a3b;
      font:inherit;font-size:16px;font-weight:800;letter-spacing:.03em;cursor:pointer;color:#fff6dc;background:linear-gradient(180deg,rgba(60,44,20,.92),rgba(20,14,7,.92));
      box-shadow:0 6px 18px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,236,170,.25);transition:transform .12s ease,filter .12s ease}
    .cok-sp-btn:hover{filter:brightness(1.18)}.cok-sp-btn:active{transform:scale(.98)}.cok-sp-btn:disabled{opacity:.55;cursor:default}
    .cok-sp-btn.main{background:linear-gradient(180deg,#f7d56b,#d79a22 55%,#a8690f);color:#2b1a04;border-color:#fff0b0;font-size:17px;padding:16px;
      box-shadow:0 8px 24px rgba(0,0,0,.65),0 0 18px rgba(244,201,93,.45),inset 0 1px 0 #fff8d6;text-shadow:0 1px 0 rgba(255,255,255,.4)}
    .cok-sp-btn svg{width:22px;height:22px;flex:none}
    #cok-sp-note{min-height:36px;font-size:12.5px;text-align:center;color:#ffd77a;text-shadow:0 1px 6px #000;white-space:pre-wrap}
    #cok-sp-panel{position:absolute;inset:0;z-index:5;display:none;align-items:center;justify-content:center;padding:18px;background:rgba(0,0,0,.62)}
    #cok-sp-panel.open{display:flex}
    #cok-sp-card{box-sizing:border-box;width:min(400px,100%);max-height:92vh;overflow:auto;background:linear-gradient(180deg,#241a0d,#120d06);border:1px solid #c79a3b;
      border-radius:16px;padding:20px;box-shadow:0 18px 60px #000}
    #cok-sp-card h2{margin:0 0 4px;text-align:center;font-size:20px;color:#f4c95d}
    #cok-sp-card label{display:block;font-size:12px;color:#e8d9aa;margin:12px 0 5px}
    #cok-sp-card input{box-sizing:border-box;width:100%;padding:12px;border-radius:9px;border:1px solid #8a6a2b;background:#0b0804;color:#fff;font:inherit;font-size:16px}
    #cok-sp-card .cok-sp-btn{margin-top:12px}
    #cok-sp-card .alt{background:linear-gradient(180deg,#2b2518,#171209)}
    #cok-sp-card .link{background:none;border:0;box-shadow:none;color:#f0d68a;text-decoration:underline;font-weight:600;font-size:13px;padding:6px}
    #cok-sp [hidden]{display:none!important}
    @keyframes cok-sp-rise{from{opacity:0;transform:translateY(-14px)}to{opacity:1;transform:none}}
    @media (orientation:landscape) and (max-height:520px){
      #cok-sp-wrap{flex-direction:row;justify-content:space-around;align-items:center;gap:20px;padding:max(10px,env(safe-area-inset-top)) max(20px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(20px,env(safe-area-inset-left))}
      #cok-sp-brand{margin-top:0;flex:1 1 45%}
      #cok-sp-title{font-size:clamp(22px,6vh,40px)}#cok-sp-sub{font-size:clamp(10px,2.4vh,13px);letter-spacing:.14em}
      #cok-sp-brand img{max-height:40vh}
      #cok-sp-bottom{min-height:0;flex:1 1 50%;width:auto;max-width:420px;justify-content:center}
      .cok-sp-btn{padding:9px 14px;font-size:14px}.cok-sp-btn.main{padding:11px;font-size:15px}#cok-sp-login{gap:7px}#cok-sp-note{min-height:20px}
      #cok-sp-card{max-height:96%}}
    @media (prefers-reduced-motion:reduce){#cok-sp *{animation:none!important;transition:none!important}}
  `;
  document.head.appendChild(css);

  /* ── Girar el teléfono (arreglo R6.2-fix) ─────────────────────────────────
     1) Android/iOS «inflan» el texto al girar si no se les prohíbe → HUD y botones gigantes. Se fija text-size-adjust:100%.
     2) 100dvh puede quedarse con el alto VIEJO justo tras girar → se mide el alto real y se guarda en --cok-vh.
     3) Tras girar se avisa al juego con eventos «resize» para que el mapa y el HUD se vuelvan a medir. */
  const fix = document.createElement('style');
  fix.id = 'cok-sp-fix';
  fix.textContent = 'html,body{-webkit-text-size-adjust:100%;text-size-adjust:100%}'
    + '#cok-auth-gate{visibility:hidden!important}';   // el acceso antiguo de auth.js no se ve mientras esta pantalla esté abierta (se quita en closeSplash)
  document.head.appendChild(fix);
  const syncVh = () => {
    const h = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
    if(h > 0) document.documentElement.style.setProperty('--cok-vh', Math.round(h) + 'px');
  };
  syncVh();

  /* ── Estructura ──────────────────────────────────────────────────────── */
  const G_ICON = '<svg viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.4-4.7 7l7.3 5.7c4.3-4 6.8-9.9 6.8-17.2z"/><path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.3-5.7c-2 1.4-4.7 2.3-8.6 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>';
  const root = document.createElement('div');
  root.id = 'cok-sp';
  root.innerHTML = `
    <video id="cok-sp-video" autoplay loop muted playsinline webkit-playsinline preload="auto" ${SPLASH_CFG.poster ? `poster="${SPLASH_CFG.poster}"` : ''}></video>
    <div id="cok-sp-shade"></div>
    <div id="cok-sp-wrap">
      <div id="cok-sp-brand">${SPLASH_CFG.logoUrl ? `<img src="${SPLASH_CFG.logoUrl}" alt="${SPLASH_CFG.title}">` : `<h1 id="cok-sp-title">${SPLASH_CFG.title}</h1>`}
        <p id="cok-sp-sub">${SPLASH_CFG.subtitle}</p></div>
      <div id="cok-sp-bottom">
        <div id="cok-sp-load">
          <div id="cok-sp-msg"><span id="cok-sp-text">${SPLASH_CFG.messages[0][1]}</span><b id="cok-sp-pct">0%</b></div>
          <div id="cok-sp-bar"><div id="cok-sp-fill"></div></div>
          <div id="cok-sp-ver">${SPLASH_CFG.version}</div>
        </div>
        <div id="cok-sp-login">
          <button type="button" class="cok-sp-btn main" id="cok-sp-google">${G_ICON}<span>Continuar con Google</span></button>
          <button type="button" class="cok-sp-btn" id="cok-sp-mail"><span>✉️ Iniciar sesión / Registrarse con Correo</span></button>
          <button type="button" class="cok-sp-btn" id="cok-sp-guest"><span>🛡️ Entrar como Invitado</span></button>
          <div id="cok-sp-note"></div>
        </div>
      </div>
    </div>
    <div id="cok-sp-panel"><form id="cok-sp-card" novalidate autocomplete="on">
      <h2 id="cok-sp-ptitle">Iniciar sesión</h2>
      <label for="cok-sp-name-in" id="cok-sp-name-l" hidden>Nombre de jugador</label><input id="cok-sp-name-in" type="text" maxlength="30" autocomplete="nickname" hidden>
      <label for="cok-sp-email">Correo</label><input id="cok-sp-email" name="email" type="email" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false">
      <label for="cok-sp-pass">Contraseña</label><input id="cok-sp-pass" name="password" type="password" autocomplete="current-password">
      <button type="submit" class="cok-sp-btn main" id="cok-sp-submit">Iniciar sesión</button>
      <button type="button" class="cok-sp-btn link" id="cok-sp-switch">¿No tienes cuenta? Crear cuenta</button>
      <button type="button" class="cok-sp-btn link" id="cok-sp-forgot">Olvidé mi contraseña</button>
      <button type="button" class="cok-sp-btn alt" id="cok-sp-close">Volver</button>
      <div id="cok-sp-pnote" style="min-height:34px;font-size:12.5px;text-align:center;color:#ffd77a;margin-top:8px;white-space:pre-wrap"></div>
    </form></div>`;
  document.body.appendChild(root);
  const $ = id => document.getElementById(id);

  /* ── Video de fondo (con respaldos: vertical → normal → degradado) ───── */
  const video = $('cok-sp-video');
  const isPortrait = () => (window.matchMedia ? window.matchMedia('(orientation:portrait)').matches : window.innerHeight >= window.innerWidth);
  const sourcesFor = port => (port && SPLASH_CFG.videoPortrait ? [SPLASH_CFG.videoPortrait] : []).concat([SPLASH_CFG.video]);
  let sources = sourcesFor(isPortrait()), curPortrait = isPortrait();
  let srcI = 0, videoReady = false, videoFailed = false, closed = false;
  function loadVideoSource(){
    if(closed) return;
    if(srcI >= sources.length){ videoFailed = true; return; }   // sin video: queda el degradado oscuro
    video.src = sources[srcI++];
    video.load();
    const p = video.play(); if(p && p.catch) p.catch(() => {});
  }
  video.addEventListener('error', loadVideoSource);
  video.addEventListener('canplay', () => { if(closed) return; videoReady = true; video.classList.add('on'); const p = video.play(); if(p && p.catch) p.catch(() => {}); });
  loadVideoSource();
  document.addEventListener('visibilitychange', () => { if(!closed && !document.hidden && videoReady){ const p = video.play(); if(p && p.catch) p.catch(() => {}); } });
  const firstTap = () => { if(videoReady && !closed){ const p = video.play(); if(p && p.catch) p.catch(() => {}); } document.removeEventListener('pointerdown', firstTap); };
  document.addEventListener('pointerdown', firstTap);   // algunos móviles solo dejan arrancar el video tras el primer toque

  /* Al girar: se mide el alto real, se cambia al video vertical/horizontal que toque y se avisa al juego (varias veces, porque
     algunos Android tardan en dar las medidas nuevas). */
  let rotTimers = [];
  function onRotate(){
    syncVh();
    if(!closed){
      const port = isPortrait();
      if(port !== curPortrait){
        curPortrait = port; sources = sourcesFor(port); srcI = 0; videoReady = false; videoFailed = false;
        video.classList.remove('on'); loadVideoSource();
      }else if(videoReady){ const p = video.play(); if(p && p.catch) p.catch(() => {}); }
    }
    rotTimers.forEach(clearTimeout);
    rotTimers = [120, 400, 900].map(ms => setTimeout(() => { syncVh(); try{ window.dispatchEvent(new Event('resize')); }catch(e){} }, ms));
  }
  window.addEventListener('orientationchange', onRotate);
  window.addEventListener('resize', syncVh);
  if(window.visualViewport) window.visualViewport.addEventListener('resize', syncVh);
  if(window.screen && screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', onRotate);

  /* Cierre limpio: el video se DETIENE y se suelta (si no, en algunos móviles su capa queda pintada encima del juego) */
  function closeSplash(){
    if(closed) return; closed = true;
    rotTimers.forEach(clearTimeout);
    root.classList.add('out');
    const fx = document.getElementById('cok-sp-fix'); if(fx) fx.textContent = 'html,body{-webkit-text-size-adjust:100%;text-size-adjust:100%}';   // ya se puede ver el selector de servidor
    const kill = () => {
      try{ video.pause(); video.removeAttribute('src'); video.load(); }catch(e){}
      root.style.display = 'none';
      root.remove();
      document.documentElement.style.removeProperty('--cok-vh');
      window.removeEventListener('orientationchange', onRotate);
      window.removeEventListener('resize', syncVh);
      try{ window.dispatchEvent(new Event('resize')); }catch(e){}   // el HUD y el mapa se miden otra vez ya sin el video
    };
    setTimeout(kill, 750);
  }

  /* ── Fase 1: carga ───────────────────────────────────────────────────── */
  const state = {realDone: false, shown: 0, start: performance.now(), finished: false};
  let hasSession = false;
  const realTasks = [];
  realTasks.push(new Promise(res => { if(document.readyState === 'complete') res(); else window.addEventListener('load', res, {once: true}); }));
  SPLASH_CFG.preload.forEach(url => realTasks.push(new Promise(res => { const im = new Image(); im.onload = im.onerror = () => res(); im.src = url; })));
  realTasks.push(new Promise(res => { setTimeout(res, 2500); video.addEventListener('canplay', () => res(), {once: true}); }));   // espera al video, máx. 2,5 s
  realTasks.push(sb.auth.getSession().then(r => { hasSession = !!(r && r.data && r.data.session); }).catch(() => {}));
  Promise.all(realTasks).then(() => { state.realDone = true; });
  setTimeout(() => { state.realDone = true; }, SPLASH_CFG.maxLoadMs);

  function tick(){
    const el = performance.now() - state.start;
    state.shown = splashProgress(el, state.realDone, SPLASH_CFG, state.shown);
    $('cok-sp-fill').style.width = state.shown + '%';
    $('cok-sp-pct').textContent = state.shown + '%';
    $('cok-sp-text').textContent = splashMessageFor(state.shown, SPLASH_CFG.messages);
    if(state.shown >= 100){ state.finished = true; setTimeout(onLoaded, 450); return; }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  /* ── Fase 2: botones (o, si ya hay sesión, se desvanece y se ve el selector de servidor de auth.js) ── */
  function onLoaded(){
    if(hasSession){ closeSplash(); return; }
    $('cok-sp-load').classList.add('out');
    const login = $('cok-sp-login');
    setTimeout(() => { login.classList.add('in'); requestAnimationFrame(() => requestAnimationFrame(() => login.classList.add('show'))); }, 450);
  }

  /* ── Acciones de acceso (Supabase) ───────────────────────────────────── */
  let busy = false;
  const note = t => { $('cok-sp-note').textContent = t || ''; };
  const pnote = t => { $('cok-sp-pnote').textContent = t || ''; };
  const redirectUrl = () => `${location.origin}${location.pathname}`;
  const setBusy = v => { busy = v; ['cok-sp-google','cok-sp-mail','cok-sp-guest','cok-sp-submit','cok-sp-forgot','cok-sp-switch'].forEach(id => { const el = $(id); if(el) el.disabled = v; }); };
  const reloadLogged = () => { try{ sessionStorage.setItem(SKIP_KEY, '1'); }catch(e){} location.reload(); };
  const friendly = e => {
    const m = String((e && e.message) || e || '');
    if(/anonymous/i.test(m) && /disabled|not enabled/i.test(m)) return 'El acceso como invitado no está activado en Supabase (Authentication → Sign In / Providers → Allow anonymous sign-ins).';
    if(/provider is not enabled|Unsupported provider/i.test(m)) return 'Google no está activado en Supabase (Authentication → Sign In / Providers → Google).';
    if(/Invalid login credentials/i.test(m)) return 'Correo o contraseña incorrectos.';
    if(/Failed to fetch|NetworkError/i.test(m)) return 'Sin conexión con el servidor. Revisa tu internet.';
    return m || 'No se pudo completar el acceso.';
  };

  $('cok-sp-google').addEventListener('click', async () => {
    if(busy) return; setBusy(true); note('Abriendo Google…');
    try{
      const {error} = await sb.auth.signInWithOAuth({provider: 'google', options: {redirectTo: redirectUrl()}});
      if(error) throw error;   // si no hay error, el navegador ya está viajando a Google
    }catch(e){ note(friendly(e)); setBusy(false); }
  });
  $('cok-sp-guest').addEventListener('click', async () => {
    if(busy) return; setBusy(true); note('Creando tu cuenta de invitado…');
    try{
      const {error} = await sb.auth.signInAnonymously();
      if(error) throw error;
      note('¡Bienvenido! Entrando…'); reloadLogged();
    }catch(e){ note(friendly(e)); setBusy(false); }
  });

  let mode = 'login';
  $('cok-sp-card').addEventListener('submit', e => e.preventDefault());   // el envío lo hace el clic de «cok-sp-submit»; esto solo evita recargar la página
  const panel = $('cok-sp-panel');
  $('cok-sp-mail').addEventListener('click', () => { pnote(''); panel.classList.add('open'); setTimeout(() => $('cok-sp-email').focus(), 50); });
  $('cok-sp-close').addEventListener('click', () => panel.classList.remove('open'));
  $('cok-sp-switch').addEventListener('click', () => {
    mode = mode === 'login' ? 'signup' : 'login';
    $('cok-sp-ptitle').textContent = mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta';
    $('cok-sp-submit').textContent = mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta';
    $('cok-sp-name-l').hidden = $('cok-sp-name-in').hidden = mode === 'login';
    $('cok-sp-forgot').hidden = mode !== 'login';
    $('cok-sp-pass').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
    $('cok-sp-switch').textContent = mode === 'login' ? '¿No tienes cuenta? Crear cuenta' : 'Ya tengo cuenta · Iniciar sesión';
    pnote(mode === 'signup' ? 'Usa un correo válido: te enviaremos un enlace de confirmación.' : '');
  });
  $('cok-sp-submit').addEventListener('click', async () => {
    if(busy) return; setBusy(true); pnote('Conectando…');
    try{
      const email = $('cok-sp-email').value.trim(), password = $('cok-sp-pass').value;
      if(!email || !password) throw new Error('Escribe tu correo y contraseña.');
      if(mode === 'signup'){
        const nombre = $('cok-sp-name-in').value.trim();
        if(nombre.length < 3) throw new Error('El nombre debe tener al menos 3 caracteres.');
        if(password.length < 6) throw new Error('La contraseña debe tener al menos 6 caracteres.');
        const r = await sb.auth.signUp({email, password, options: {data: {nombre, full_name: nombre}, emailRedirectTo: redirectUrl()}});
        if(r.error) throw r.error;
        if(!r.data.session){ pnote('Cuenta creada. Revisa tu correo, confirma el enlace y vuelve para iniciar sesión.'); setBusy(false); return; }
      }else{
        const r = await sb.auth.signInWithPassword({email, password});
        if(r.error) throw r.error;
      }
      pnote('¡Bienvenido! Entrando…');
      try{ if(window.PasswordCredential && navigator.credentials && navigator.credentials.store) await navigator.credentials.store(new PasswordCredential({id: email, password, name: email})); }catch(e){}   // ofrece guardar la contraseña en el navegador
      reloadLogged();
    }catch(e){ pnote(friendly(e)); setBusy(false); }
  });
  $('cok-sp-forgot').addEventListener('click', async () => {
    if(busy) return;
    const email = $('cok-sp-email').value.trim();
    if(!email){ pnote('Escribe primero tu correo.'); return; }
    setBusy(true); pnote('Enviando enlace…');
    try{
      const {error} = await sb.auth.resetPasswordForEmail(email, {redirectTo: redirectUrl()});
      if(error) throw error;
      pnote('Si el correo está registrado, recibirás un enlace para restablecer la contraseña.');
    }catch(e){ pnote(friendly(e)); }
    setBusy(false);
  });
  $('cok-sp-forgot').hidden = false;
})();
