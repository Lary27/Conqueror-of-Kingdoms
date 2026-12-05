# M3D-4.4 · el 3D refleja el nivel REAL del castillo (getCastleLv) sin inventar modelos. Chromium sin pantalla + página mínima que imita el juego.
import threading, http.server, socketserver, sys, os
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.abspath(__file__)); HTML=ROOT+'/_m3d44_test.html'
def page(lv):
    open(HTML,'w').write('''<!doctype html><meta name=viewport content="width=device-width,initial-scale=1">
<body style="margin:0;background:#123"><div id=viewport style="position:absolute;inset:0;overflow:hidden"><div id=world style="width:100%;height:100%;background:#444">2D</div></div>
<script>
const CONFIG={maxCastleLv:25};
let state={grid:Array.from({length:225},()=>null)}; state.grid[112]={kind:'plot',bld:'castle',lv:__LV__};
function getCastleLv(){const c=state.grid.find(x=>x&&x.bld==='castle');return c?(c.lv||1):1;}
</script><script type=module src=world3d.js></script>'''.replace('__LV__',str(lv)))
class Q(http.server.SimpleHTTPRequestHandler):
    def __init__(self,*a,**k): super().__init__(*a,directory=ROOT,**k)
    def log_message(self,*a): pass
srv=socketserver.TCPServer(('127.0.0.1',0),Q); port=srv.server_address[1]
threading.Thread(target=srv.serve_forever,daemon=True).start()
res=[]; errs=[]; warns=[]
def ok(c,m): res.append(bool(c)); print(('  ✓ ' if c else '  ✗ ')+m)
def new_page(b,lv):
    page(lv); ctx=b.new_context(viewport={'width':390,'height':630},has_touch=True); pg=ctx.new_page()
    pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.on('console',lambda m: (errs.append(m.text) if m.type=='error' else (warns.append(m.text) if m.type=='warning' else None)))
    pg.goto(f'http://127.0.0.1:{port}/_m3d44_test.html?m3d=1'); pg.wait_for_function('window.World3D')
    pg.evaluate("window.__ev=[];addEventListener('world3d:castlelevel',e=>__ev.push(e.detail))"); return ctx,pg
def open3d(pg): pg.click('#world3dToggle'); pg.wait_for_function('World3D.isOn()',timeout=60000); pg.wait_for_timeout(500)
def setlv(pg,v): pg.evaluate(f"state.grid[112].lv={v}")
try:
  with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    print('── A. Nivel inicial y cambios (2, 4, 5…)')
    ctx,pg=new_page(b,1); open3d(pg); s=pg.evaluate('World3D.castle()'); print('   ',s)
    ok(s['lv']==1 and s['lvValid'] and s['lvShown']==1 and s['stage']==1,'nivel inicial 1 → etapa 1')
    ok(s['modelStage']==1 and s['instances']==1,'el modelo sigue siendo el único GLB base (modelStage 1) y 1 instancia')
    C0=pg.evaluate('World3D.castleInfo()')
    for lv,stage in [(2,1),(4,1),(5,2)]:
        setlv(pg,lv); pg.wait_for_function(f'World3D.castle().lvShown=={lv}',timeout=4000); s=pg.evaluate('World3D.castle()')
        ok(s['lv']==lv and s['stage']==stage and s['modelStage']==1,f'mejora a nivel {lv} detectada sin tocar nada → etapa visual {stage}, modelo base')
    ev=pg.evaluate('__ev'); ok([e['lv'] for e in ev]==[1,2,4,5] and ev[-1]['prev']==4 and ev[-1]['stage']==2,f"evento world3d:castlelevel emitido solo en cambios: {[e['lv'] for e in ev]}")
    pg.wait_for_timeout(2200); ok(len(pg.evaluate('__ev'))==4,'sin cambios de nivel no se emiten más eventos')
    C1=pg.evaluate('World3D.castleInfo()'); ok(all(abs(C0[k]-C1[k])<1e-9 for k in 'xyz') and C1['min']==C0['min'] and C1['max']==C0['max'],'el castillo no cambió de posición ni de tamaño al subir de nivel')
    # límites de etapa de la función pura
    st={}
    for lv in [9,10,14,15,19,20,24,25]:
        setlv(pg,lv); st[lv]=pg.evaluate('World3D.refresh()') and pg.evaluate('World3D.castle().stage')
    ok(st=={9:2,10:3,14:3,15:4,19:4,20:5,24:5,25:6},f'límites de etapa (1–4,5–9,10–14,15–19,20–24,25): {st}')
    # refresh() manual
    setlv(pg,3); ok(pg.evaluate('World3D.refresh()')==3,'World3D.refresh() lee el nivel real al instante')
    # oculto: no sondea; al volver a mostrar se pone al día
    pg.evaluate('World3D.hide()'); n=len(pg.evaluate('__ev')); setlv(pg,8); pg.wait_for_timeout(1600)
    ok(len(pg.evaluate('__ev'))==n,'con el 3D oculto no se sondea (ahorro de batería)')
    pg.evaluate('World3D.show()'); pg.wait_for_timeout(500); ok(pg.evaluate('World3D.castle().lvShown')==8,'al volver a mostrar se actualiza al nivel real (8)')
    ctx.close()
    print('── B. Recarga con otro nivel')
    ctx,pg=new_page(b,12); open3d(pg); s=pg.evaluate('World3D.castle()')
    ok(s['lv']==12 and s['lvShown']==12 and s['stage']==3,'partida cargada en nivel 12 → 3D muestra 12 / etapa 3 desde el primer momento')
    ok(pg.evaluate('__ev[0].lv')==12,'evento inicial con el nivel real')
    print('── C. Valores inválidos: visual seguro + aviso no fatal')
    warns.clear()
    pg.evaluate('World3D.refresh()')
    setlv(pg,"'x'"); pg.evaluate('World3D.refresh()'); s=pg.evaluate('World3D.castle()')
    ok(s['lvShown']==12 and not s['lvValid'] and s['instances']==1,"nivel 'x': se conserva el último válido (12), lvValid=false, castillo intacto")
    setlv(pg,999); pg.evaluate('World3D.refresh()'); ok(pg.evaluate('World3D.castle().lvShown')==12,'nivel 999 (> máximo 25): se conserva 12')
    setlv(pg,2.5); pg.evaluate('World3D.refresh()'); ok(pg.evaluate('World3D.castle().lvShown')==12,'nivel 2.5 (no entero): se conserva 12')
    ok(sum('nivel del castillo no válido' in w for w in warns)>=1 and pg.evaluate('World3D.isOn()'),'aviso en consola y el 3D sigue activo')
    n=len([w for w in warns if 'no válido' in w]); pg.evaluate('World3D.refresh()'); pg.evaluate('World3D.refresh()')
    ok(len([w for w in warns if 'no válido' in w])==n,'el aviso se da una sola vez mientras siga inválido (no inunda la consola)')
    setlv(pg,13); pg.evaluate('World3D.refresh()'); ok(pg.evaluate('World3D.castle().lvShown')==13 and pg.evaluate('World3D.castle().lvValid'),'se recupera al volver un valor válido (13)')
    ctx.close()
    print('── D. Sin función del juego (getCastleLv no existe)')
    page(1); h=open(HTML).read().replace('function getCastleLv','function _x'); open(HTML,'w').write(h)
    ctx=b.new_context(viewport={'width':390,'height':630},has_touch=True); pg=ctx.new_page(); pg.goto(f'http://127.0.0.1:{port}/_m3d44_test.html?m3d=1'); pg.wait_for_function('window.World3D'); open3d(pg); s=pg.evaluate('World3D.castle()')
    print('   ',s); ok(s['present'] and s['instances']==1 and s['lv']==1 and not s['lvValid'],'sin getCastleLv: castillo visible, nivel seguro 1, sin romper')
    ctx.close()
    ok(not [e for e in errs if 'GPU stall' not in e and 'GL Driver' not in e and 'swiftshader' not in e.lower()],'sin errores de JavaScript: '+str(errs[:3]))
    b.close()
finally:
  try: os.remove(HTML)
  except OSError: pass
print(f"\n{sum(res)} ✓ / {len(res)-sum(res)} ✗"); sys.exit(0 if all(res) else 1)
