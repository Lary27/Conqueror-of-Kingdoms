"""glblib — pequeña librería para crear modelos GLB «bajo polígono» por código (trimesh + numpy).
Convenciones del juego (ver GUIA_MODELOS_GLB.md): Y hacia arriba, base apoyada en y=0, huella centrada en x=0,z=0,
FRENTE (puerta) hacia +Z. Unidades arbitrarias: el juego normaliza el tamaño al cargar (normalizeModel).
"""
import numpy as np, trimesh
from collections import defaultdict

PAL = {  # paleta común para que todos los edificios se vean de la misma familia (hex)
 'piedra':'#b9b3a2','piedra_osc':'#8a867a','suelo':'#6f6a5e','madera':'#7a5535','madera_osc':'#4f3622',
 'techo_rojo':'#a4382c','techo_azul':'#3a5ea8','techo_verde':'#4f7a3a','paja':'#c9a85a',
 'oro':'#e0b13c','tela_roja':'#c23a30','tela_azul':'#3563b8','hierro':'#4a4d55','brasa':'#e8742a','agua':'#4a8fb8','cristal':'#9fd6ff',
}
MET = {'oro':(0.25,0.45),'hierro':(0.6,0.5),'brasa':(0.0,0.6),'cristal':(0.0,0.2)}  # (metalico, rugosidad) especiales

def _rgba(h): h=h.lstrip('#'); return [int(h[i:i+2],16)/255 for i in (0,2,4)]+[1.0]

class Model:
    def __init__(self, name): self.name=name; self.parts=defaultdict(list)
    def _add(self, mesh, color, at=None, rot_y=0.0):
        if rot_y: mesh.apply_transform(trimesh.transformations.rotation_matrix(rot_y,[0,1,0]))
        if at is not None: mesh.apply_translation(at)
        self.parts[color].append(mesh); return self
    def box(self, cx, y0, cz, sx, sy, sz, color, rot_y=0.0):   # caja con la base en y0
        return self._add(trimesh.creation.box(extents=[sx,sy,sz]), color, [cx,y0+sy/2,cz], rot_y) if True else self
    def cyl(self, cx, y0, cz, r, h, color, sections=12):
        m=trimesh.creation.cylinder(radius=r,height=h,sections=sections); m.apply_transform(trimesh.transformations.rotation_matrix(np.pi/2,[1,0,0]))
        return self._add(m, color, [cx,y0+h/2,cz])
    def cone(self, cx, y0, cz, r, h, color, sections=12, rot_y=0.0):   # cono/pirámide (sections=4 → pirámide; rot_y=pi/4 la alinea a los ejes)
        m=trimesh.creation.cone(radius=r,height=h,sections=sections); m.apply_transform(trimesh.transformations.rotation_matrix(-np.pi/2,[1,0,0]))
        return self._add(m, color, [cx,y0,cz], rot_y)
    def pyramid(self, cx, y0, cz, sx, sz, h, color):   # pirámide rectangular alineada a los ejes
        r=1.0; m=trimesh.creation.cone(radius=r,height=h,sections=4); m.apply_transform(trimesh.transformations.rotation_matrix(-np.pi/2,[1,0,0]))
        m.apply_transform(trimesh.transformations.rotation_matrix(np.pi/4,[0,1,0])); m.apply_scale([sx/np.sqrt(2),1,sz/np.sqrt(2)])
        return self._add(m, color, [cx,y0,cz])
    def roof(self, cx, y0, cz, sx, sz, h, color):   # tejado a dos aguas (cumbrera a lo largo de X)
        v=np.array([[-sx/2,0,-sz/2],[sx/2,0,-sz/2],[sx/2,0,sz/2],[-sx/2,0,sz/2],[-sx/2,h,0],[sx/2,h,0]])
        f=np.array([[0,1,5],[0,5,4],[3,4,5],[3,5,2],[0,4,3],[1,2,5],[0,3,2],[0,2,1]])
        m=trimesh.Trimesh(v,f,process=True); m.fix_normals(); return self._add(m, color, [cx,y0,cz])
    def sphere(self, cx, cy, cz, r, color, sub=2):
        return self._add(trimesh.creation.icosphere(subdivisions=sub,radius=r), color, [cx,cy,cz])
    def dome(self, cx, y0, cz, r, color, sub=2):   # media esfera
        m=trimesh.creation.icosphere(subdivisions=sub,radius=r); v=m.vertices.copy(); v[:,1]=np.maximum(v[:,1],0.0); m=trimesh.Trimesh(v,m.faces,process=True); return self._add(m, color, [cx,y0,cz])   # media esfera: aplasta la mitad inferior contra y=0
    def flag(self, cx, y0, cz, h, color_tela, w=1.0, hh=0.6):   # asta + bandera hacia +X
        self.cyl(cx,y0,cz,0.06,h,'madera_osc',6); return self.box(cx+w/2,y0+h-hh,cz,w,hh,0.05,color_tela)
    def crenels(self, x0,x1,z0,z1,y,size=0.45,gap=0.45,color='piedra'):   # almenas a lo largo del borde de un rectángulo
        def line(a,b,fixed,axis):
            n=int((abs(b-a)+gap)/(size+gap)); step=(size+gap); start=min(a,b)+size/2
            for i in range(n):
                p=start+i*step
                if p>max(a,b)-size/2+1e-6: break
                (self.box(p,y,fixed,size,size,size,color) if axis=='x' else self.box(fixed,y,p,size,size,size,color))
        line(x0,x1,z0,'x'); line(x0,x1,z1,'x'); line(z0,z1,x0,'z'); line(z0,z1,x1,'z'); return self
    def build(self):
        sc=trimesh.Scene()
        for color,ms in self.parts.items():
            m=trimesh.util.concatenate(ms); met,rough=MET.get(color,(0.0,0.9))
            m.visual=trimesh.visual.TextureVisuals(material=trimesh.visual.material.PBRMaterial(name=color,baseColorFactor=_rgba(PAL[color]),metallicFactor=met,roughnessFactor=rough))
            sc.add_geometry(m,node_name=f'{self.name}_{color}',geom_name=f'{self.name}_{color}')
        return sc
    def export(self, path):
        sc=self.build(); data=sc.export(file_type='glb'); open(path,'wb').write(data)
        tri=sum(len(g.faces) for g in sc.geometry.values()); b=sc.bounds
        return {'tri':int(tri),'bytes':len(data),'min':b[0].round(2).tolist(),'max':b[1].round(2).tolist(),'materiales':len(sc.geometry)}
