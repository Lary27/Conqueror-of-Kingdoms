import threading, http.server, socketserver, functools, json, sys, os
from playwright.sync_api import sync_playwright
ROOT='/home/claude/Conqueror-of-Kingdoms-main'
OUT='/home/claude/shots'; os.makedirs(OUT,exist_ok=True)
open(ROOT+'/_m3d_test.html','w').write('''<!doctype html><meta name=viewport content="width=device-width,initial-scale=1">
<body style="margin:0;background:#123"><div id=viewport style="position:absolute;inset:0;overflow:hidden"><div id=world style="width:100%;height:100%;background:#444">2D</div></div>
<script type=module src=world3d.js></script>''')
class Q(http.server.SimpleHTTPRequestHandler):
    def __init__(self,*a,**k): super().__init__(*a,directory=ROOT,**k)
    def log_message(self,*a): pass
srv=socketserver.TCPServer(('127.0.0.1',0),Q); port=srv.server_address[1]
threading.Thread(target=srv.serve_forever,daemon=True).start()
res=[]; 
def ok(c,m): res.append(bool(c)); print(('  ✓ ' if c else '  ✗ ')+m)
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    ctx=b.new_context(viewport={'width':390,'height':630},has_touch=True,device_scale_factor=1)
    pg=ctx.new_page()
    pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.goto(f'http://127.0.0.1:{port}/_m3d_test.html?m3d=1')
    pg.wait_for_function('window.World3D')
    ok(pg.query_selector('#world3dToggle') is not None,'botón 🧊 3D con ?m3d=1')
    # ---- contrato de cuadrícula
    L=pg.evaluate('''()=>{const W=World3D,o={info:W.info(),lay:{N:W.layout.N,CELL:W.layout.CELL,MID:W.layout.MID,OFF:W.layout.OFF}};
      let rt=true;for(let i=0;i<225;i++){const g=W.layout.legacyToGrid(i);if(!g||W.layout.gridToLegacy(g.r,g.c)!==i||W.layout.cellType(g.r,g.c)==='void')rt=false;}
      o.rt=rt;o.c0=W.layout.gridToLegacy(0,0);o.cen=W.layout.legacyToGrid(112);o.l202=W.layout.legacyToGrid(202);o.bad=[W.layout.legacyToGrid(-1),W.layout.legacyToGrid(225)];
      o.types=[[10,10],[10,18],[18,10],[18,9],[2,2],[12,12],[13,10],[14,14],[0,0],[20,10],[25,3]].map(a=>W.layout.cellType(...a));
      o.xz=W.layout.cellCenter(10,10);o.xz2=W.layout.cellCenter(12,13);return o}''')
    c=L['info']['counts']; print('   conteo',c)
    ok(L['lay']=={'N':21,'CELL':6,'MID':10,'OFF':3},'N=21, CELL=6, centro=10, desfase antiguo→nuevo=3')
    ok(c=={'free':195,'road':23,'castle':9,'wall':63,'gate':1,'outside':150} and sum(c.values())==441,'441 celdas = 195 libres + 23 camino + 9 castillo + 63 muralla + 1 puerta + 150 exterior')
    ok(L['rt'],'las 225 celdas antiguas ↔ nuevas son un viaje de ida y vuelta exacto y caen dentro del terreno')
    ok(L['c0']==-1 and L['bad']==[None,None],'celdas fuera de la zona antigua → idx −1; índices antiguos fuera de rango → null')
    ok(L['cen']=={'r':10,'c':10,'gidx':220},'castillo antiguo idx 112 → celda nueva (10,10), idx nuevo 220')
    print('   muralla antigua idx 202 →',L['l202'])
    exp=['castle','wall','gate','wall','wall','road','road','free','outside','road','void']
    ok(L['types']==exp,f"tipos de celda esperados {L['types']}")
    ok(L['xz']=={'x':0,'z':0} and L['xz2']=={'x':18,'z':12},'cellCenter: (10,10)→(0,0); (12,13)→x=18,z=12')
    # ---- mostrar 3D
    pg.click('#world3dToggle'); pg.wait_for_function('World3D.isOn()',timeout=60000); pg.wait_for_timeout(800)
    ok(pg.query_selector('#world3dCanvas') is not None,'canvas 3D presente')
    ok(pg.evaluate("getComputedStyle(document.getElementById('world')).visibility")=='hidden','mapa 2D solo oculto')
    pg.screenshot(path=OUT+'/01_inicial_390x630.png')
    v0=pg.evaluate('World3D.getView()'); ok(abs(v0['d']-105)<1e-6 and v0['x']==0 and v0['z']==0,'vista inicial: centro, distancia 105')
    pr=pg.evaluate('World3D.project(0,0,6)'); ok(0<pr['x']<390 and 0<pr['y']<630,f'castillo visible en la vista inicial {pr}')
    inf=pg.evaluate('World3D.info()'); print('   render',inf.get('triangles'),'tri,',inf.get('calls'),'llamadas,',inf.get('textures'),'texturas')
    # ---- gestos
    def drag(x0,y0,x1,y1,steps=8):
        cdp=ctx.new_cdp_session(pg)
        cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x0,'y':y0,'id':1}]})
        for i in range(1,steps+1):
            cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x0+(x1-x0)*i/steps,'y':y0+(y1-y0)*i/steps,'id':1}]})
        cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
        pg.wait_for_timeout(150)
    def tap(x,y):
        cdp=ctx.new_cdp_session(pg)
        cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y,'id':1}]})
        cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]}); pg.wait_for_timeout(150)
    pg.evaluate("window.__taps=[];addEventListener('world3d:tap',e=>__taps.push(e.detail))")
    def tapcell(r,c):
        q=pg.evaluate(f"(()=>{{const p=World3D.layout.cellCenter({r},{c});return World3D.project(p.x,p.z,0)}})()"); tap(q['x'],q['y']); return pg.evaluate('__taps[__taps.length-1]')
    t=tapcell(10,10); ok(t['type']=='castle' and t['idx']==112 and t['gidx']==220 and not t['buildable'],f"toque en el centro → castillo, idx antiguo 112, idx nuevo 220")
    t=tapcell(12,12) ; ok(t['type']=='road' and not t['buildable'],'toque en el anillo-plaza → camino, no construible')
    for i in range(4): pg.mouse.move(195,300); pg.mouse.wheel(0,200)
    pg.wait_for_timeout(200)
    t=tapcell(14,14); ok(t['type']=='free' and t['buildable'] and t['idx']==(14-3)*15+(14-3),f"toque en celda libre (14,14) → construible, idx antiguo {(14-3)*15+(14-3)}")
    pg.screenshot(path=OUT+'/02_celda_libre_resaltada.png')
    pg.evaluate('World3D.center()'); pg.wait_for_timeout(100)
    # zoom
    dir0=pg.evaluate('World3D.getView().dir')
    for i in range(30): pg.mouse.move(195,300); pg.mouse.wheel(0,200)
    pg.wait_for_timeout(200); v=pg.evaluate('World3D.getView()'); ok(abs(v['d']-190)<1e-6,f"zoom mínimo tope 190 (d={v['d']:.1f})")
    pg.screenshot(path=OUT+'/03_zoom_lejos.png')
    for i in range(60): pg.mouse.wheel(0,-200)
    pg.wait_for_timeout(200); v=pg.evaluate('World3D.getView()'); ok(abs(v['d']-28)<1e-6,f"zoom máximo tope 28 (d={v['d']:.1f})")
    pg.screenshot(path=OUT+'/04_zoom_cerca.png')
    pg.evaluate('World3D.center()'); pg.wait_for_timeout(100)
    # pan: arrastrar mucho en 4 direcciones
    lim=21*6/2-12
    for (a,name) in [((330,300,60,300),'izq'),((60,300,330,300),'der'),((195,560,195,70),'arr'),((195,70,195,560),'abj')]:
        for k in range(10): drag(*a)
        v=pg.evaluate('World3D.getView()'); print('   pan',name,round(v['x'],1),round(v['z'],1))
        ok(abs(v['x'])<=lim+1e-6 and abs(v['z'])<=lim+1e-6,f'pan {name}: el punto de mira no sale del terreno (±{lim:.0f})')
        pg.screenshot(path=OUT+f'/05_pan_{name}.png')
    dir1=pg.evaluate('World3D.getView().dir'); ok(all(abs(a-b)<1e-9 for a,b in zip(dir0,dir1)),'la dirección de la cámara no cambia tras mover, zoom y límites (sin giro)')
    pg.evaluate('World3D.center()')
    # tapa la muralla y exterior con zoom lejos
    for i in range(30): pg.mouse.wheel(0,200)
    pg.wait_for_timeout(150)
    t=tapcell(2,10); ok(t['type']=='wall' and t['idx']==-1,'toque en la muralla norte (2,10) → muralla; fuera de la zona antigua idx −1')
    t=tapcell(18,10); ok(t['type']=='gate','toque en la puerta sur (18,10) → puerta')
    t=tapcell(19,10); ok(t['type']=='outside' or t['type']=='road','celda exterior (19,10)')
    pg.screenshot(path=OUT+'/06_muralla_puerta.png')
    # volver a 2D
    pg.click('#world3dToggle'); pg.wait_for_timeout(200)
    ok(not pg.evaluate('World3D.isOn()') and pg.evaluate("getComputedStyle(document.getElementById('world')).visibility")!='hidden','vuelve al 2D')
    # tamaños de pantalla
    for (w,h) in [(360,640),(412,915),(800,360)]:
        pg.set_viewport_size({'width':w,'height':h}); pg.click('#world3dToggle'); pg.wait_for_timeout(600)
        q=pg.evaluate('World3D.project(0,0,6)'); ok(0<q['x']<w and 0<q['y']<h,f'{w}×{h}: castillo visible en la vista inicial'); pg.screenshot(path=OUT+f'/07_{w}x{h}.png')
        pg.click('#world3dToggle'); pg.wait_for_timeout(150)
    ok(not [e for e in errs if 'GPU stall' not in e and 'GL Driver' not in e and 'swiftshader' not in e.lower()],'sin errores de JavaScript: '+str([e for e in errs][:3]))
    b.close()
os.remove(ROOT+'/_m3d_test.html')
print(f"\n{sum(res)} ✓ / {len(res)-sum(res)} ✗"); sys.exit(0 if all(res) else 1)
