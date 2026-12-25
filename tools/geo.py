from urllib.request import urlopen,Request
from concurrent.futures import ThreadPoolExecutor
import math, gzip, json, time
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw,ImageFont
from scipy.ndimage import gaussian_filter
import mapbox_vector_tile
cache=Path(__file__).resolve().parent/"cache"
def load(path,url):
 if not path.exists():
  for i in range(3):
   try:
    a=urlopen(Request(url,headers={'User-Agent':'Minshan-Logistics-Demo/1.0'}),timeout=20).read()
    if a[:2]==b'\x1f\x8b':a=gzip.decompress(a)
    path.write_bytes(a)
    break
   except Exception as e:
    if i==2:raise e
    time.sleep(1)
 return path
def fetch(x,y,z,typ):
 if typ=='dem':
  return load(cache/f'{z}_{x}_{y}.dem',f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png')
 url=json.loads(load(cache/'data.json','https://tiles.openfreemap.org/planet').read_text(encoding='utf-8'))['tiles'][0]
 return load(cache/f'{z}_{x}_{y}.pbf',url.format(z=z,x=x,y=y))
def batch(rx,ry,z,mode):
 with ThreadPoolExecutor(4) as pool:
  list(pool.map(lambda a:fetch(*a),[(x,y,z,m) for x in rx for y in ry for m in mode]))
def getdem(x,y):
 d=np.asarray(Image.open(fetch(x,y,12,'dem'))).astype(float)
 return d[...,0]*256+d[...,1]+d[...,2]/256-32768
def vectors(x,y,z=12):
 return mapbox_vector_tile.decode(fetch(x,y,z,'vec').read_bytes(),default_options={"y_coord_down": True})
if __name__=='__main__':
 rx,ry=range(3400,3404),range(1737,1741)
 batch(rx,ry,12,['dem','vec'])
 h=np.block([[getdem(x,y) for x in rx] for y in ry])
 a,b=np.gradient(gaussian_filter(h,0.8))
 img=Image.fromarray(np.clip(60+(a+b)*2,0,155).astype('uint8')).convert('RGB').resize((1536,1536))
 dr=ImageDraw.Draw(img)
 font=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',14)
 for layer in ('water','transportation','place'):
  for x in rx:
   for y in ry:
    for f in vectors(x,y).get(layer,{}).get('features',[]):
     g=f['geometry']
     p=f['properties']
     def pt(a):
      return ((x-rx.start+a[0]/4096)*384,(y-ry.start+a[1]/4096)*384)
     if layer=='place':
      if g['type']=='Point':
       dr.text(pt(g['coordinates']),p.get('name',''),fill='#fafafa',font=font,anchor='mm',stroke_width=2,stroke_fill='#222')
     if layer=='water':
      if g['type']=='Polygon':dr.polygon([pt(a) for a in g['coordinates'][0]],fill='#007faa')
     if layer=='transportation':
      if g['type']=='LineString':
       dr.line([pt(a) for a in g['coordinates']],fill={'motorway':'#fd7962','trunk':'#f8db94','primary':'#7ceeb8'}.get(p.get('class'),'#878787'),width=2 if p.get('class') in ('primary','trunk','motorway') else 1)
 for a in range(0,1536,96):
  dr.text((a,4),str(a))
  dr.text((0,a),str(a))
  dr.line([(a,25),(a,1536)],fill='#445066')
  dr.line([(25,a),(1536,a)],fill='#445066')
 img.save(cache/'overview.png')
