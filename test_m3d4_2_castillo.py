import threading, http.server, socketserver, sys, os
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.abspath(__file__)); OUT=os.environ.get('SHOTS','/tmp/shots42'); os.makedirs(OUT,exist_ok=True)
HTML=ROOT+'/_m3d42_test.html'
open(HTML,'w').write('''<!doctype html><meta name=viewport content="width=device-width,initial-scale=1">
<body style="margin:0;background:#123"><div id=viewport style="position:absolute;inset:0;overflow:hidden"><div id=world style="width:100%;height:100%;background:#444">2D</div></div>
<script type=module src=world3d.js></script>''')
class Q(http.server.SimpleHTTPRequestHandler):
    def __init__(self,*a,**k): super().__init__(*a,directory=ROOT,**k)
    def log_message(self,*a): pass
srv=socketserver.TCPServer(('127.0.0.1',0),Q); port=srv.server_address[1]
threading.Thread(target=srv.serve_forever,daemon=True).start()
res=[]; errs=[]
def ok(c,m): res.append(bool(c)); print(('  ✓ ' if c else '  ✗ ')+m)
def same(a,b,t=1e-6): return all(abs(x-y)<=t for x,y in zip(a,b))
try:
  with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    ctx=b.new_context(viewport={'width':390,'height':630},has_touch=True,device_scale_factor=1)
    pg=ctx.new_page()
    pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.goto(f'http://127.0.0.1:{port}/_m3d42_test.html?m3d=1'); pg.wait_for_function('window.World3D')
    ok(pg.evaluate('World3D.castleInfo()') is None,'antes de abrir el 3D no hay castillo (castleInfo → null)')
    pg.click('#world3dToggle'); pg.wait_for_function('World3D.isOn()',timeout=60000); pg.wait_for_timeout(800)
    C0=pg.evaluate('World3D.castleInfo()'); print('   castillo',{k:(v if not isinstance(v,list) else [round(x,2) for x in v]) for k,v in C0.items()})
    cc=pg.evaluate('World3D.layout.cellCenter(World3D.layout.MID,World3D.layout.MID)')
    ok(C0['parentIsScene'],'el castillo cuelga de la escena (no de la cámara)')
    ok(abs(C0['x']-cc['x'])<1e-9 and abs(C0['z']-cc['z'])<1e-9 and C0['y']==0,f"posición mundial = centro de la celda reservada {cc} con Y=0")
    ok(C0['r']==25 and C0['c']==25,'celda lógica del castillo = (25,25)')
    ok(pg.evaluate('World3D.layout.gridToLegacy(25,25)')==112 and pg.evaluate('World3D.layout.cellType(25,25)')=='castle','esa celda es el castillo y equivale al idx antiguo 112')
    ok(abs(C0['min'][1])<0.02,f"base apoyada en el suelo (y mín = {C0['min'][1]:.3f}): no flota ni se hunde")
    half=pg.evaluate('World3D.cfg.castleCells*World3D.cfg.CELL/2')
    ok(C0['min'][0]>=-half and C0['max'][0]<=half and C0['min'][2]>=-half and C0['max'][2]<=half,f"huella dentro de la zona 3×3 (±{half:.0f}): x[{C0['min'][0]:.1f},{C0['max'][0]:.1f}] z[{C0['min'][2]:.1f},{C0['max'][2]:.1f}]")
    fx=C0['max'][0]-C0['min'][0]; fz=C0['max'][2]-C0['min'][2]
    ok(max(fx,fz)<=half*2*0.9+0.02,f'huella máx {max(fx,fz):.2f} ≤ 90 % de 18')
    ok(abs((C0['min'][0]+C0['max'][0])/2-cc['x'])<0.3 and abs((C0['min'][2]+C0['max'][2])/2-cc['z'])<0.3,'huella centrada sobre la celda central')
    def rel():  # relación pantalla castillo ↔ centro de celda: debe ser idéntica siempre
        a=pg.evaluate('World3D.project(0,0,0)'); return a
    def drag(x0,y0,x1,y1,steps=8):
        cdp=ctx.new_cdp_session(pg)
        cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x0,'y':y0,'id':1}]})
        for i in range(1,steps+1): cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x0+(x1-x0)*i/steps,'y':y0+(y1-y0)*i/steps,'id':1}]})
        cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]}); pg.wait_for_timeout(150)
    def castle_same(msg):
        C=pg.evaluate('World3D.castleInfo()')
        ok(same([C['x'],C['y'],C['z']],[C0['x'],C0['y'],C0['z']]) and same(C['min'],C0['min']) and same(C['max'],C0['max']) and C['r']==25 and C['c']==25,msg)
    # pan en 4 direcciones
    for (a,name) in [((330,300,60,300),'izquierda'),((60,300,330,300),'derecha'),((195,560,195,70),'arriba'),((195,70,195,560),'abajo')]:
        for k in range(4): drag(*a)
        v=pg.evaluate('World3D.getView()')
        castle_same(f'pan {name} (cámara en x={v["x"]:.0f}, z={v["z"]:.0f}): el castillo no se mueve en el mundo')
        pr=pg.evaluate('World3D.project(0,0,0)'); print('   pantalla',name,round(pr['x']),round(pr['y']))
    pg.screenshot(path=OUT+'/pan_extremo.png')
    # tras pan, el castillo se desplaza en pantalla (cámara movida) pero sigue siendo el mismo objeto sobre su celda
    pg.evaluate('World3D.center()'); pg.wait_for_timeout(100)
    ok(abs(pg.evaluate('World3D.project(0,0,0)')['x']-195)<1.5,'tras center(): el castillo vuelve al centro horizontal de la pantalla')
    castle_same('World3D.center(): el castillo no se mueve')
    # zoom
    for i in range(30): pg.mouse.move(195,300); pg.mouse.wheel(0,200)
    pg.wait_for_timeout(200); castle_same('zoom al mínimo (480): el castillo no se mueve')
    for i in range(60): pg.mouse.wheel(0,-200)
    pg.wait_for_timeout(200); castle_same('zoom al máximo (28): el castillo no se mueve')
    pg.screenshot(path=OUT+'/zoom_cerca.png')
    pg.evaluate('World3D.center()'); pg.wait_for_timeout(100)
    # toque sobre el castillo después de mover todo
    pg.evaluate("window.__taps=[];addEventListener('world3d:tap',e=>__taps.push(e.detail))")
    q=pg.evaluate('World3D.project(0,0,0)'); cdp=ctx.new_cdp_session(pg)
    cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':q['x'],'y':q['y'],'id':1}]}); cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]}); pg.wait_for_timeout(150)
    t=pg.evaluate('__taps[__taps.length-1]'); ok(t and t['type']=='castle' and t['idx']==112,'tocar el castillo tras mover/zoom → celda castle, idx antiguo 112')
    # resize
    for (w,h) in [(360,640),(412,915),(800,360),(390,630)]:
        pg.set_viewport_size({'width':w,'height':h}); pg.wait_for_timeout(500); pg.evaluate('World3D.center()'); pg.wait_for_timeout(150)
        q=pg.evaluate('World3D.project(0,0,0)'); castle_same(f'{w}×{h}: el castillo no se mueve en el mundo')
        ok(abs(q['x']-w/2)<1.5 and 0<q['y']<h,f'{w}×{h}: castillo centrado en horizontal (x={q["x"]:.1f} ≈ {w/2:.0f}) y visible (y={q["y"]:.0f})')
        pg.screenshot(path=OUT+f'/resize_{w}x{h}.png')
    # ocultar / volver a mostrar: sigue siendo uno solo y en el mismo sitio
    pg.click('#world3dToggle'); pg.wait_for_timeout(200); pg.click('#world3dToggle'); pg.wait_for_timeout(500)
    castle_same('ocultar y mostrar el 3D: el castillo sigue en el mismo sitio')
    ok(not [e for e in errs if 'GPU stall' not in e and 'GL Driver' not in e and 'swiftshader' not in e.lower()],'sin errores de JavaScript: '+str(errs[:3]))
    b.close()
finally:
  try: os.remove(HTML)
  except OSError: pass
print(f"\n{sum(res)} ✓ / {len(res)-sum(res)} ✗"); sys.exit(0 if all(res) else 1)
