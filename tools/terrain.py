from roads import *
import scipy.ndimage as ndi
from shapely.geometry import Point
from math import hypot
data=geom()
root=cache.parent.parent/'assets'
left,top,W,H=96,384,1056,768
scale=3
w,h=W*scale,H*scale
rng=np.random.default_rng(267)
def noise(f):
 return ndi.zoom(rng.normal(size=(round(h/f),round(w/f))).astype('float32'),(h/round(h/f),w/round(w/f)),order=1,grid_mode=True,mode='nearest')
def relief():
 dem=np.block([[getdem(x,y) for x in range(3400,3403)] for y in range(1738,1740)]).astype('float32')[:,64:]
 el=ndi.zoom(dem,scale*1.5,order=3,grid_mode=True,mode='nearest')
 rugged=np.clip((el-15)/120,.04,1)
 el+=rugged*(noise(5)*2.0+noise(2.7)*1.25+noise(1.45)*.9)
 a,b=np.gradient(el)
 steep=np.hypot(a,b)
 a=a/6
 b=b/6
 lighting=(.46+.78*b+.5*a)/np.sqrt(1+a*a+b*b)
 occ=np.zeros_like(el)
 for r in [5,20,60]:
  dh=(el-ndi.gaussian_filter(el,r))/(r*3.5)
  occ+=np.clip(dh,-1,1)/3
 grain=noise(1)
 forests=noise(16)*1.5+noise(60)*2+noise(5)*.85+grain*1.9
 l=lighting*20+occ*34+0+forests*1.05+np.clip(el/400,0,1)*5
 contour=np.minimum(el%45,45-el%45)
 l+=9*np.clip(1-contour/np.maximum(steep*.74,.1),0,1)*rugged
 l=np.clip(l,-15,34)
 colors=np.stack([15+l*.72,28+l*1.05,38+l*1.24],axis=-1)
 return Image.fromarray(np.clip(colors,0,255).astype(np.uint8))
def xy(x,y):
 return (round((x-left)*scale),round((y-top)*scale))
def coords(g):
 return [xy(x,y) for x,y in g.coords]
def pieces(g):
 return g.geoms if g.geom_type.startswith('Multi') else [g]
def draw(img):
 d=ImageDraw.Draw(img,'RGBA')
 for g,p in data['landuse']:
  for poly in pieces(g):
   if poly.geom_type!='Polygon':continue
   d.polygon(coords(poly.exterior),(57,70,80,90))
   for _ in range(min(900,round(poly.area*.45))):
    a,b,c,e=poly.bounds
    x,y=rng.uniform(a,c),rng.uniform(b,e)
    if not poly.contains(Point(x,y)):continue
    ax,ay=xy(x,y)
    d.rectangle((ax,ay,ax+int(rng.uniform(1,6)),ay+int(rng.uniform(1,4))),(126,147,152,int(rng.uniform(30,90))))
 for g,p in data['waterway']:
  for l in pieces(g):
   if l.geom_type=='LineString':d.line(coords(l),'#254962',width=3)
 water=unary_union([g for g,p in data['water']])
 for a in pieces(water):
  if a.geom_type!='Polygon':continue
  edge=coords(a.exterior)
  d.line(edge,'#17283a',width=7)
  d.polygon(edge,'#185174')
  d.line(edge,'#276889',width=2)
  for i in a.interiors:d.polygon(coords(i),'#1e343a')
  for i,col in [(1.1,'#1a5479'),(2.4,'#19547e'),(4,'#1a537c'),(5.7,'#1a5179')]:
   for b in pieces(a.buffer(-i)):
    if not b.is_empty and b.geom_type=='Polygon': d.polygon(coords(b.exterior),fill=col)
 for g,p in sorted(data['transportation'],key=lambda t:t[1]['class']):
  typ=p['class']
  color,width={'motorway':('#8295a5',6),'primary':('#70808e',4),'trunk':('#6e8292',4),'tertiary':('#465866',3),'secondary':('#506474',3),'rail':('#465560',2),'path':('#374856',1),'service':('#495864',2)}.get(typ,('#41515c',2))
  for l in pieces(g):
   if l.geom_type!='LineString':continue
   line=coords(l)
   if width>=3:d.line(line,'#14232f',width=width+3,joint='curve')
   d.line(line,color,width=width,joint='curve')
   if typ=='rail':d.line(line,fill='#1b2d37',width=1)
def paths():
 curves=[]
 for g,p in data['transportation']:
  if p['class']!='motorway':continue
  for l in pieces(g):
   if l.geom_type=='LineString' and 700<l.centroid.y<990:curves.append(l)
 lines=linemerge(curves)
 for g in sorted(lines.geoms,key=lambda g:-g.length)[:10]:
  print(round(g.length),g.bounds,g.coords[0],g.coords[-1])
def route():
 # Eastbound corridor along G70
 pts=[(78,849),(132,862),(158,858),(178,844),(218,788),(236,773),(260,766),(285,758),(309,741),(322,738.8),(334,742),(349,757),(361,763),(380,764),(416,763),(438,764.5),(465,769),(478,769),(503,763.8),(516,764),(532,773),(542,773),(549,767),(556,758),(566,754),(576,755.5),(585,761),(594,771),(606,783),(616,786),(625,786.8),(644,785),(654,788),(671,799),(684,800.5),(698,795),(718,786.5),(732,781),(743,781),(755,786),(769,799),(791,816),(801,822),(820,826),(837,836),(853,848),(873,855),(894,867),(917,897),(944,918),(968,924),(992,933),(999,966),(1014,980),(1051,984),(1080,999),(1110,1021),(1160,1035)]
 from scipy.interpolate import CubicSpline
 x,y=zip(*pts)
 k=CubicSpline(x,y)
 path=[[i,round(float(k(i)),2)] for i in range(100,1151,2)]
 # Snap smoothed spine to the two mapped road centerlines
 segments=[g for g,p in data['transportation'] if p['class']=='motorway']
 from shapely.geometry import LineString
 for j,(x,y) in enumerate(path):
  hits=[]
  if 220<x<1125:
   for g in segments:
    if g.bounds[0]<=x<=g.bounds[2]:
     cross=LineString([(x,y-22),(x,y+22)]).intersection(g)
     if not cross.is_empty:
      hits.extend(a.y for a in pieces(cross) if a.geom_type=='Point')
  if hits:
   m=min(hits,key=lambda b:abs(b-y))
   path[j][1]=round(float(np.mean([b for b in hits if abs(b-m)<3])),2)
 (root/'route.js').write_text('export const ROUTE='+json.dumps(path,separators=(',',':'))+';\n')
if __name__=='__main__':
 img=relief()
 draw(img)
 img.save(root/'terrain.webp',quality=91)
 img.resize((1584,1152),Image.Resampling.LANCZOS).save(cache/'color.png')
 route()

