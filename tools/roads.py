from geo import *
from collections import defaultdict
from shapely.geometry import shape, box, mapping
from shapely.affinity import affine_transform
from shapely.ops import unary_union,linemerge
import pickle
def geom():
 fn=cache/'scene.pickle'
 if fn.exists():return pickle.loads(fn.read_bytes())
 parts=defaultdict(list)
 for x in range(13601,13612):
  for y in range(6952,6960):
   d=vectors(x,y,14)
   X=(x-13600)*96
   Y=(y-6948)*96
   for layer in d:
    for f in d[layer]['features']:
     p=f['properties']
     kind=p.get('class')
     g=shape(f['geometry'])
     if not g.is_valid:g=g.buffer(0)
     g=g.intersection(box(0,0,4096,4096))
     if g.is_empty:continue
     g=affine_transform(g,[96/4096,0,0,96/4096,X,Y])
     parts[layer].append((g,p))
 fn.write_bytes(pickle.dumps(parts))
 return parts
if __name__=='__main__':
 data=geom()
 print({k:len(v) for k,v in data.items()})
 print(set((p.get('ref'),p.get('name')) for g,p in data['transportation_name']))
 for g,p in data['place']:
  if 360<g.centroid.x<900 and 510<g.centroid.y<940:print(p.get('name'),round(g.centroid.x,1),round(g.centroid.y,1))
 for g,p in data['transportation']:
  if p.get('class')=='motorway' and 735<g.centroid.y<834 and 300<g.centroid.x<875:
   print([round(a,2) for a in g.bounds],p.get('brunnel'),round(g.length),g.geom_type)
