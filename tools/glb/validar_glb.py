"""Valida los GLB procedurales: base en y=0, huella centrada y MISMA huella en todas las etapas, límites de peso y triángulos.
Uso: python3 tools/glb/validar_glb.py assets/models/procedural/castle/castle_s*.glb   (sale con código 1 si algo falla)"""
import sys, trimesh
MAX_TRI, MAX_BYTES, MAX_H_RATIO = 12000, 400_000, 2.2   # alto máx. = 2,2 × el ancho de la huella
res=[]; foot=None; ok=True
def chk(c,m):
    global ok; ok&=bool(c); print(('  ✓ ' if c else '  ✗ ')+m)
for f in sys.argv[1:]:
    sc=trimesh.load(f); b=sc.bounds; tri=sum(len(g.faces) for g in sc.geometry.values()); import os; size=os.path.getsize(f)
    sx,h,d=(b[1]-b[0]).tolist(); w=sx; print(f)   # ejes del glTF: x=ancho, y=altura, z=fondo
    chk(abs(b[0][1])<0.02,f'base en el suelo (y mín {b[0][1]:.3f})')
    chk(abs((b[0][0]+b[1][0])/2)<0.1 and abs((b[0][2]+b[1][2])/2)<0.1,'huella centrada en x,z')
    chk(tri<=MAX_TRI and size<=MAX_BYTES,f'{tri} triángulos, {size/1024:.0f} KB (máx {MAX_TRI} / {MAX_BYTES//1024} KB)')
    chk(h<=max(w,d)*MAX_H_RATIO,f'altura {h:.1f} ≤ {MAX_H_RATIO}× el ancho {max(w,d):.1f}')
    if foot is None: foot=(round(w,2),round(d,2))
    chk((round(w,2),round(d,2))==foot,f'huella {round(w,2)}×{round(d,2)} igual a la de la primera pieza {foot[0]}×{foot[1]} (misma escala en el juego)')
print('\nTODO OK' if ok else '\nHAY ERRORES'); sys.exit(0 if ok else 1)
