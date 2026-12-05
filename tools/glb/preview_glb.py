"""Vista previa: pinta varios GLB en una rejilla con el mismo ángulo de cámara del juego (inclinación 55°, FOV 35°).
Uso: python3 tools/glb/preview_glb.py salida.png ruta1.glb ruta2.glb ... [--cols 3]  (rutas relativas a la raíz del repo)"""
import threading, http.server, socketserver, sys, os, json
from playwright.sync_api import sync_playwright
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..'))
args=[a for a in sys.argv[1:]]; cols=3
if '--cols' in args: i=args.index('--cols'); cols=int(args[i+1]); del args[i:i+2]
out=args[0]; files=args[1:]
page=os.path.join(ROOT,'_prev_glb.html')
open(page,'w').write('''<!doctype html><body style="margin:0;background:#86a98a"><canvas id=c></canvas><script type=module>
import * as T from './vendor/three/three.module.min.js'; import {GLTFLoader} from './vendor/three/GLTFLoader.js';
const files=%s, cols=%d, W=innerWidth, H=innerHeight, S=22;
const r=new T.WebGLRenderer({canvas:c,antialias:true}); r.setSize(W,H); r.setClearColor(0x86a98a);
const sc=new T.Scene(); sc.add(new T.HemisphereLight(0xffffff,0x6a7a5a,1.1)); const d=new T.DirectionalLight(0xfff2d8,1.6); d.position.set(-30,50,40); sc.add(d);
const rows=Math.ceil(files.length/cols); const cam=new T.PerspectiveCamera(35,W/H,1,2000);
const ld=new GLTFLoader(); const gs=[];
for(let i=0;i<files.length;i++){ const g=await ld.loadAsync(files[i]); const root=g.scene; const b=new T.Box3().setFromObject(root), sz=b.getSize(new T.Vector3()), ct=b.getCenter(new T.Vector3());
  const k=16.2/Math.max(sz.x,sz.z); const h=new T.Group(); root.position.set(-ct.x,-b.min.y,-ct.z); h.add(root); h.scale.setScalar(k);
  h.position.set(((i%%cols)-(cols-1)/2)*S,0,(Math.floor(i/cols)-(rows-1)/2)*S); sc.add(h); }
const dist=Math.max(cols*S*1.05, rows*S*1.5)/(2*Math.tan(35*Math.PI/360)*(W/H>1?W/H:1))*1.45; const el=55*Math.PI/180;
cam.position.set(0,Math.sin(el)*dist,Math.cos(el)*dist); cam.lookAt(0,4,0); r.render(sc,cam); document.title='done';
</script>''' % (json.dumps(files),cols))
class Q(http.server.SimpleHTTPRequestHandler):
    def __init__(self,*a,**k): super().__init__(*a,directory=ROOT,**k)
    def log_message(self,*a): pass
srv=socketserver.TCPServer(('127.0.0.1',0),Q); port=srv.server_address[1]; threading.Thread(target=srv.serve_forever,daemon=True).start()
try:
  with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg=b.new_page(viewport={'width':1100,'height':760}); errs=[]
    pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto(f'http://127.0.0.1:{port}/_prev_glb.html'); pg.wait_for_function("document.title=='done'",timeout=60000)
    pg.screenshot(path=out); b.close(); print('ok',out,errs[:2])
finally:
  os.remove(page)
