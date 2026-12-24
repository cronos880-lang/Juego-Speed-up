"""Monta los frentes de comercio a partir de panorámicas CC0 de Poly Haven: rectifica la fachada, pone un interior
real detrás del cristal y borra los nombres de negocios.

Uso: python3 herramientas/montar-bajos.py CARPETA, con las panorámicas en CARPETA/pano. Escribe en CARPETA/bajos.
La carpeta `bruto` que deja a medias conserva marcas: no hay que publicarla.
"""
import numpy as np,os,sys
from PIL import Image,ImageDraw
Image.MAX_IMAGE_PIXELS=None
O=sys.argv[1].rstrip('/')+'/'
os.makedirs(O+'bruto',exist_ok=True);os.makedirs(O+'bajos',exist_ok=True)
_c={}
def pano(k):
    if k not in _c:
        f=O+f'pano/{k}.jpg'
        _c.clear();_c[k]=np.asarray(Image.open(f).convert('RGB'))
    return _c[k]
def muestra(p,vx,vy,u):
    h,w=p.shape[:2]
    px=(np.arctan2(vx,1)/(2*np.pi)+u)%1*w-.5;py=np.clip((.5-np.arctan2(vy,np.hypot(vx,1))/np.pi)*h-.5,0,h-1.001)
    x0=np.floor(px).astype(int);y0=np.floor(py).astype(int);fx=(px-x0)[...,None];fy=(py-y0)[...,None];g=lambda j,i:p[j,i%w].astype(np.float32)
    return (g(y0,x0)*(1-fx)+g(y0,x0+1)*fx)*(1-fy)+(g(y0+1,x0)*(1-fx)+g(y0+1,x0+1)*fx)*fy
W,H=1600,900
def vista(k,u,fov,v0=0.,rejilla=True):
    t=np.tan(np.radians(fov/2));X,Y=np.meshgrid(((np.arange(W)+.5)/W*2-1)*t,(1-(np.arange(H)+.5)/H*2)*t*H/W+v0)
    im=Image.fromarray(muestra(pano(k),X,Y,u).clip(0,255).astype(np.uint8))
    if rejilla:
        d=ImageDraw.Draw(im)
        for x in range(0,W,100): d.line([(x,0),(x,H)],fill=(0,255,255) if x%500==0 else (90,140,140));d.text((x+2,2),str(x),fill=(255,0,255))
        for y in range(0,H,100): d.line([(0,y),(W,y)],fill=(0,255,255) if y%500==0 else (90,140,140));d.text((2,y+2),str(y),fill=(255,0,255))
    return im
def recorte(k,u,fov,v0,esq,ancho=1024,alto=512,ss=2):
    """esq: 4 esquinas (si,sd,id,ii) en pixeles de vista()"""
    A,b=[],[]
    for (X,Y),(x,y) in zip([(0,0),(1,0),(1,1),(0,1)],esq):
        A+=[[X,Y,1,0,0,0,-x*X,-x*Y],[0,0,0,X,Y,1,-y*X,-y*Y]];b+=[x,y]
    m=np.append(np.linalg.solve(np.array(A,float),np.array(b,float)),1).reshape(3,3)
    Y,X=np.mgrid[0:alto*ss,0:ancho*ss]+.5;X/=ancho*ss;Y/=alto*ss
    q=np.einsum('ij,jyx->iyx',m,np.stack([X,Y,np.ones_like(X)]));t=np.tan(np.radians(fov/2))
    vx=(q[0]/q[2]/W*2-1)*t;vy=(1-q[1]/q[2]/H*2)*t*H/W+v0
    p=pano(k);r=muestra(p,vx,vy,u).clip(0,255).astype(np.uint8)
    w=p.shape[1];a=np.arctan(vx[alto*ss//2,[0,-1]]);print(k,'px de origen a lo ancho',round((a[1]-a[0])/(2*np.pi)*w))
    return Image.fromarray(r).resize((ancho,alto),Image.LANCZOS)
L={'boutique':('leadenhall_market',.135,75,.1,[(572,165),(1066,-2),(1052,805),(572,735)]),
'bar':('leadenhall_market',.73,85,.1,[(548,30),(1335,20),(1335,760),(548,730)]),
'cafe':('leadenhall_market',.73,85,.1,[(48,72),(468,50),(462,730),(48,712)]),
'tienda':('hansaplatz',.46,60,.05,[(318,441),(740,444),(740,622),(318,626)]),
'restaurante':('hansaplatz',.38,30,.03,[(412,250),(1108,165),(1108,738),(412,690)]),
'regalos':('schadowplatz',.4,95,.1,[(727,308),(1512,285),(1512,648),(727,640)]),
'cristalera':('schadowplatz',.4,95,.1,[(152,240),(727,300),(727,640),(152,668)]),
'arcos':('evening_museum_courtyard',.35,90,.1,[(228,130),(1165,175),(1165,632),(228,642)]),
'escaparate':('cobblestone_street_night',.55,60,.0,[(300,105),(1110,212),(1110,722),(300,842)]),
'portal':('winter_evening',.74,60,.0,[(225,105),(1270,105),(1270,665),(225,665)])}
for n,(k,u,f,v,q) in L.items():
    recorte(k,u,f,v,q).save(O+f'bruto/{n}.png')
from PIL import ImageFilter
B=O+'bruto/';D=O+'bajos/';az=np.random.default_rng(3);f=1024/850
lee=lambda n:np.asarray(Image.open(B+n+'.png')).astype(np.float32)/255
R=lambda q:[int(round(v*f)) for v in q]
def suave(m,r): return np.asarray(Image.fromarray((np.clip(m,0,1)*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32)/255
def interior(k,u,fov,v0,w,h):
    t=np.tan(np.radians(fov/2));X,Y=np.meshgrid(((np.arange(w*2)+.5)/w-1)*t,(1-(np.arange(h*2)+.5)/h)*t*h/w+v0)
    return np.asarray(Image.fromarray(muestra(pano(k),X,Y,u).clip(0,255).astype(np.uint8)).resize((w,h),Image.LANCZOS)).astype(np.float32)/255
def tapar(a,q,n=500):
    """borra un rotulo: difunde los bordes hacia dentro y pone algo de grano"""
    x0,y0,x1,y1=R(q);z=a[y0-1:y1+1,x0-1:x1+1].copy();h,w=z.shape[:2]
    ty=np.linspace(0,1,h)[:,None,None];tx=np.linspace(0,1,w)[None,:,None]
    bl=lambda v:np.stack([np.convolve(np.pad(v[:,c],6,'edge'),np.ones(13)/13,'valid') for c in range(3)],-1)
    V=bl(z[0])[None]*(1-ty)+bl(z[-1])[None]*ty;H=bl(z[:,0])[:,None]*(1-tx)+bl(z[:,-1])[:,None]*tx
    z=(V+H)/2+az.normal(0,.006,z.shape[:2])[...,None];a[y0-1:y1+1,x0-1:x1+1]=z
def cristales(a,ps,dentro,q,gana=1.,reflejo=.25,marco=1.):
    """pone un interior detras de los cristales `ps`; `q` es el rectangulo que ocupa el interior"""
    x0,y0,x1,y1=R(q);I=np.zeros_like(a);I[y0:y1,x0:x1]=interior(*dentro,x1-x0,y1-y0)
    m=np.zeros(a.shape[:2],np.float32)
    for p in ps:
        c=R(p);m[c[1]:c[3],c[0]:c[2]]=1
        # sombra interior del marco
        s=np.zeros_like(m);s[c[1]:c[3],c[0]:c[2]]=1;s=suave(s,7);I[c[1]:c[3],c[0]:c[2]]*=np.clip(s*1.6-.6,.45,1)[c[1]:c[3],c[0]:c[2],None]
    m=suave(m,.7)[...,None]
    ref=np.stack([suave(a[...,k],14) for k in range(3)],-1)*reflejo
    return a*marco*(1-m)+(I**1.35*gana+ref)*m,m
def fin(n,a): Image.fromarray((np.clip(a,0,1)*255).astype(np.uint8)).save(D+n+'.png');print(n,a.mean().round(3))

a=lee('boutique');tapar(a,(327,190,549,236));fin('01_boutique_maniquies',np.clip(a*1.5,0,1)**1.25*1.15)
a=lee('bar');a,_=cristales(a,[(28,25,252,173),(30,183,252,328),(290,14,525,173),(292,181,525,328),(577,140,668,328),(714,140,806,328)],('warm_bar',.7,75,.08),(20,5,815,335),.85,.25,1.5);fin('02_bar_madera',a)
a=lee('cafe');a,_=cristales(a,[(55,24,418,103),(75,146,200,325),(273,146,403,325),(487,15,846,165),(505,178,846,322)],('comfy_cafe',.6,72,.1),(50,5,849,335),1.15,.25,1.35);fin('03_cafe_puerta_roja',a*[1.05,1,.9])
a=lee('tienda');tapar(a,(502,57,672,128));tapar(a,(16,61,273,131));fin('04_tienda_rotulos_luz',a**2.1*[1,.93,.95])
a=lee('restaurante');fin('05_restaurante_esquina',a**2.2*[1,.88,.85])
a=lee('regalos');tapar(a,(92,302,122,323));tapar(a,(692,200,752,217));tapar(a,(205,42,352,74));tapar(a,(438,56,532,92));a,_=cristales(a,[(162,110,252,403),(285,110,378,403)],('comfy_cafe',.36,60,.05),(150,60,390,408),.8,.4,1.7);fin('06_regalos_guirnaldas',a*[1.05,1,.95])
a=lee('cristalera');tapar(a,(656,48,837,90));a,_=cristales(a,[(6,25,213,371),(223,25,427,371),(436,25,633,371),(690,112,832,405)],('warm_restaurant_night',.86,85,.06),(4,20,835,410),1.0,.4,1.5);fin('07_cristalera_restaurante',a)
a=lee('arcos');yy,xx=np.mgrid[0:512,0:1024]/f
g=np.zeros((512,1024),np.float32)
for x0,x1 in ((113,375),(482,747)):
    c=(x0+x1)/2;t=(xx-c)/((x1-x0)/2);g=np.maximum(g,((abs(t)<1)&(yy>95-0+ (12*t*t+0)*1.4-15)&(yy<418)).astype(np.float32))
g=suave(g,1.5)[...,None];fin('08_arcos_cristal',a*[.42,.42,.46]*(1-g)+np.clip((a-.1)*2.0,0,1)**1.0*[1.25,.95,.62]*g)
a=lee('escaparate');b=a**1.9*[.72,.66,.62];b,_=cristales(b,[(169,17,588,368)],('witsand_woolshop',.76,70,.02),(165,14,592,372),1.15,.15);tapar(b,(274,115,324,148));tapar(b,(428,84,508,106));fin('09_escaparate_lanas',b)
a=lee('portal');l=a.mean(-1,keepdims=True);b=(l*[1.12,1,.84]*.62+a*.38);fin('10_portal_madera',np.clip(b,0,1)**1.9*.95)
