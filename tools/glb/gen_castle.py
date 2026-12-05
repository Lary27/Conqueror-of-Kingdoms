"""Bloque A de la guía (GUIA_GLB_A_CASTILLO.md): castillo en 6 etapas, bajo polígono. Uso: python3 tools/glb/gen_castle.py"""
import os, sys, math
sys.path.insert(0, os.path.dirname(__file__))
from glblib import Model
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'models', 'procedural', 'castle')
# etapa ← niveles del castillo (PLAN_M3D_SUBBLOQUES M3D-5): 1:1–4  2:5–9  3:10–14  4:15–19  5:20–24  6:25
PLATE = 12.4          # plataforma idéntica en las 6 etapas → misma huella → el juego aplica la MISMA escala y no hay salto de tamaño
W = 5.0               # medio lado del recinto amurallado
CORNERS = [(-W,-W),(W,-W),(-W,W),(W,W)]

def walls(m, h, thick=0.8, gate=1.3, crenel=False, cap=None):
    m.box(0,0.3,-W, 2*W+thick,h,thick,'piedra'); m.box(-W,0.3,0,thick,h,2*W,'piedra'); m.box(W,0.3,0,thick,h,2*W,'piedra')
    segw=W-gate; cx=(W+gate)/2
    m.box(-cx,0.3,W,segw,h,thick,'piedra'); m.box(cx,0.3,W,segw,h,thick,'piedra')       # muro frontal con hueco de puerta
    m.box(0,0.3+h-0.4,W,2*gate+0.2,0.4,thick,'piedra_osc')                              # dintel sobre la puerta
    if crenel: m.crenels(-W,W,-W,W,0.3+h,0.5,0.5,'piedra')
    if cap: m.box(0,0.3+h,-W,2*W+thick,0.12,thick+0.1,cap)

def tower(m, x, z, r, h, roof, rh, trim=None, dome=False):
    m.cyl(x,0.3,z,r,h,'piedra',14); m.cyl(x,0.3+h-0.5,z,r+0.15,0.5,'piedra_osc',14)    # cuerpo + collar
    if trim: m.cyl(x,0.3+h*0.45,z,r+0.05,0.22,trim,14)
    if dome: m.dome(x,0.3+h,z,r+0.15,roof,2)
    else: m.cone(x,0.3+h,z,r+0.25,rh,roof,14)

def keep(m, w, h, roof, rh, tiers=(), crenel=False):
    m.box(0,0.3,-0.4,w,h,w,'piedra'); y=0.3+h; ww=w
    for (tw,th) in tiers: m.box(0,y,-0.4,tw,th,tw,'piedra'); y+=th; ww=tw
    if crenel: m.crenels(-ww/2,ww/2,-0.4-ww/2,-0.4+ww/2,y,0.4,0.4,'piedra_osc'); 
    return y, ww

def door(m, gate=1.3, h=2.0, color='madera'):
    m.box(0,0.3,W-0.15,gate*1.6,h,0.2,color)

def stage(n):
    m = Model(f'castle_s{n}'); m.box(0,0,0,PLATE,0.3,PLATE,'suelo')
    roof = {1:'techo_rojo',2:'techo_rojo',3:'techo_rojo',4:'techo_azul',5:'techo_azul',6:'oro'}[n]
    cloth = 'tela_roja' if n<=3 else 'tela_azul'
    trim = 'oro' if n>=5 else None
    if n==1:
        walls(m,1.7); keep(m,4.2,4.6,roof,2.2); door(m)
        y=0.3+4.6; m.pyramid(0,y,-0.4,4.8,4.8,2.4,roof); m.flag(0,y+2.4,-0.4,1.6,cloth)
        for x,z in CORNERS: m.box(x,0.3,z,1.1,2.4,1.1,'piedra_osc'); m.pyramid(x,2.7,z,1.4,1.4,0.9,roof)
    if n==2:
        walls(m,2.3); keep(m,4.6,5.6,roof,2.4); door(m)
        y=0.3+5.6; m.pyramid(0,y,-0.4,5.2,5.2,2.8,roof); m.flag(0,y+2.8,-0.4,1.8,cloth)
        for x,z in CORNERS: tower(m,x,z,0.95,3.8,roof,1.8)
        m.box(-3.0,0.3,-2.6,2.0,1.6,2.6,'madera'); m.roof(-3.0,1.9,-2.6,2.4,3.0,1.0,'paja')       # casita de madera en el patio
    if n==3:
        walls(m,2.7,crenel=True); y,ww=keep(m,5.0,5.6,roof,2.4,tiers=[(3.2,2.4)]); door(m)
        m.pyramid(0,y,-0.4,3.8,3.8,2.8,roof); m.flag(0,y+2.8,-0.4,2.0,cloth)
        for x,z in CORNERS: tower(m,x,z,0.95,4.8,roof,2.0); m.flag(x,0.3+4.8+2.0,z,1.0,cloth,0.7,0.4)
        for sx in (-1,1): m.box(sx*1.9,0.3,W+0.2,1.0,3.6,1.0,'piedra_osc'); m.pyramid(sx*1.9,3.9,W+0.2,1.3,1.3,0.9,roof)   # garita de la puerta
        m.roof(-3.2,0.3,-2.6,2.6,3.0,1.2,'techo_rojo'); m.box(-3.2,0.3,-2.6,2.4,1.6,2.8,'madera')
    if n==4:
        walls(m,3.0,crenel=True); y,ww=keep(m,5.2,6.2,roof,2.4,tiers=[(3.6,3.0)],crenel=False); door(m,h=2.3,color='madera_osc')
        m.pyramid(0,y,-0.4,4.2,4.2,3.4,roof); m.flag(0,y+3.4,-0.4,2.2,cloth)
        for tx,tz in [(-1.9,-2.3),(1.9,-2.3),(-1.9,1.5),(1.9,1.5)]: m.cyl(tx,0.3+6.2,tz,0.45,2.2,'piedra',10); m.cone(tx,0.3+8.4,tz,0.65,1.3,roof,10)   # torretas sobre el torreón
        for x,z in CORNERS: tower(m,x,z,0.95,5.6,roof,2.3,trim=None); m.flag(x,0.3+5.6+2.3,z,1.1,cloth,0.8,0.45)
        for sx in (-1,1): m.box(sx*1.9,0.3,W+0.2,1.1,4.0,1.1,'piedra_osc'); m.pyramid(sx*1.9,4.3,W+0.2,1.5,1.5,1.1,roof)
        for sx in (-1,1): m.box(sx*3.1,0.3,-1.4,2.0,2.2,3.6,'piedra'); m.roof(sx*3.1,2.5,-1.4,2.4,3.8,1.3,'techo_azul')    # salones laterales
    if n==5:
        walls(m,3.2,crenel=True,cap='oro'); y,ww=keep(m,5.4,7.0,roof,2.4,tiers=[(3.8,3.4)]); door(m,h=2.4,color='madera_osc')
        m.box(0,0.3+7.0-0.35,-0.4+2.7,5.6,0.35,0.15,'oro')
        m.pyramid(0,y,-0.4,4.4,4.4,3.6,roof); m.cyl(0,y+3.6,-0.4,0.12,2.2,'oro',6); m.flag(0,y+4.6,-0.4,1.3,cloth,1.0,0.55)
        for tx,tz in [(-2.0,-2.4),(2.0,-2.4),(-2.0,1.6),(2.0,1.6)]: m.cyl(tx,0.3+7.0,tz,0.5,2.6,'piedra',10); m.cone(tx,0.3+9.6,tz,0.72,1.5,roof,10); m.sphere(tx,0.3+11.15,tz,0.14,'oro',1)
        for x,z in CORNERS: tower(m,x,z,0.95,6.4,roof,2.5,trim='oro'); m.cyl(x,0.3+6.4,z,0.12,1.0,'oro',6) if False else None; m.flag(x,0.3+6.4+2.5,z,1.2,cloth,0.9,0.5)
        for sx in (-1,1): m.box(sx*1.9,0.3,W+0.2,1.1,4.4,1.1,'piedra_osc'); m.pyramid(sx*1.9,4.7,W+0.2,1.5,1.5,1.2,roof); m.box(sx*1.9,3.2,W+0.8,0.5,0.5,0.1,'oro')
        for sx in (-1,1): m.box(sx*3.1,0.3,-1.4,2.0,2.6,3.6,'piedra'); m.roof(sx*3.1,2.9,-1.4,2.4,3.8,1.4,'techo_azul')
    if n==6:
        walls(m,3.4,crenel=True,cap='oro'); y,ww=keep(m,5.6,7.4,roof,2.4,tiers=[(4.0,3.6)]); door(m,h=2.5,color='madera_osc')
        m.box(0,0.3,W-0.05,2*1.3+0.5,0.25,0.9,'oro'); m.box(-1.55,0.3,W,0.3,3.0,0.9,'oro'); m.box(1.55,0.3,W,0.3,3.0,0.9,'oro'); m.box(0,3.0,W,3.4,0.3,0.9,'oro')    # arco dorado de la puerta
        m.pyramid(0,y,-0.4,4.6,4.6,3.4,'oro'); m.cyl(0,y+3.4,-0.4,0.14,2.6,'oro',6); m.sphere(0,y+6.1,-0.4,0.3,'oro',2); m.flag(0,y+4.2,-0.4,1.2,'tela_azul',1.1,0.6)
        for tx,tz in [(-2.1,-2.5),(2.1,-2.5),(-2.1,1.7),(2.1,1.7)]: m.cyl(tx,0.3+7.4,tz,0.52,2.8,'piedra',10); m.dome(tx,0.3+10.2,tz,0.7,'oro',2); m.cyl(tx,0.3+10.9,tz,0.06,0.9,'oro',6)
        for x,z in CORNERS: tower(m,x,z,0.95,7.0,'oro',2.6,trim='oro',dome=True); m.cyl(x,0.3+7.0+1.1,z,0.07,1.2,'oro',6); m.flag(x,0.3+7.0+1.1+0.4,z,0.9,'tela_azul',0.8,0.4)
        for sx in (-1,1): m.box(sx*1.9,0.3,W+0.2,1.1,4.8,1.1,'piedra_osc'); m.dome(sx*1.9,5.1,W+0.2,0.75,'oro',2)
        for sx in (-1,1): m.box(sx*3.2,0.3,-1.4,2.0,3.0,3.8,'piedra'); m.roof(sx*3.2,3.3,-1.4,2.4,4.0,1.5,'oro'); m.box(sx*3.2,2.6,-1.4+1.95,1.2,0.3,0.1,'oro')
    return m

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for n in range(1, 7):
        info = stage(n).export(os.path.join(OUT, f'castle_s{n}.glb')); print(n, info)
