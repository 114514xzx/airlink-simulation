"""Build offline streets and an ordinary-road graph, without storing a trip."""
from geo import batch, vectors
from pathlib import Path
from shapely.geometry import shape, box, LineString, Point
from shapely import STRtree
from shapely.affinity import affine_transform
from shapely import get_parts
from collections import defaultdict
import json, math

# Coordinates match engine.toLL. One unit is approximately 22.87 m.
xs, ys = range(13611,13617), range(6956,6961)
batch(xs, ys, 14, ['vec'])
features = defaultdict(list)
edges = set()
names = {}
def xy(pt):
    return tuple(round(a,3) for a in pt[:2])
def lines(g):
    for part in get_parts(g):
        if part.geom_type=='LineString':
            yield list(map(xy,part.coords))
        if part.geom_type=='Polygon':
            yield list(map(xy,part.exterior.coords))

for x in xs:
    for y in ys:
        tile = vectors(x,y,14)
        for layer in ('landcover','landuse','water','waterway','building','transportation','transportation_name'):
            for f in tile.get(layer,{}).get('features',[]):
                p = f['properties']
                kind = p.get('class','')
                g = shape(f['geometry'])
                if not g.is_valid: g=g.buffer(0)
                g=g.intersection(box(0,0,4096,4096))
                if g.is_empty: continue
                g=affine_transform(g,[96/4096,0,0,96/4096,(x-13600)*96,(y-6948)*96])
                if layer=='transportation_name':
                    name=p.get('name:zh') or p.get('name')
                    if name and g.length>names.get(name,[6])[0] and '在建' not in name:
                        a,b=[g.interpolate(t,normalized=True) for t in (.46,.54)]
                        angle=math.degrees(math.atan2(b.y-a.y,b.x-a.x))
                        names[name]=[g.length,xy(g.interpolate(.5,normalized=True).coords[0]),round((angle+90)%180-90)]
                    continue
                if layer=='transportation':
                    if kind not in ('motorway','trunk','primary','secondary','tertiary','minor','service','rail'): continue
                    if kind in ('primary','secondary','tertiary') and not p.get('ramp') and p.get('brunnel')!='tunnel':
                        for line in lines(g):
                            for a,b in zip(line,line[1:]):
                                if a==b:continue
                                if p.get('oneway')!=-1: edges.add((a,b,kind))
                                if not p.get('oneway') or p.get('oneway')==-1: edges.add((b,a,kind))
                elif layer=='landcover':
                    if kind not in ('grass','wood','farmland','sand'): continue
                elif layer=='landuse':
                    if kind not in ('school','industrial','residential','pitch'): continue
                else: kind=layer
                for line in lines(g.simplify(.045)):
                    features[kind].append([[round(a,2),round(b,2)] for a,b in line])
# A vector tile may simplify away the common vertex of two streets. Restore
# T-junctions where an endpoint lands on another centreline (tolerance 1.4 m).
points=[Point(a) for a in sorted({q for a,b,k in edges for q in [a,b]})]
tree=STRtree(points)
graph=set()
for a,b,kind in sorted(edges):
    line=LineString([a,b])
    cuts={0,line.length}
    for i in tree.query(line,predicate='dwithin',distance=.06):
        cuts.add(line.project(points[i]))
    path=[xy(line.interpolate(d).coords[0]) for d in sorted(cuts)]
    for u,v in zip(path,path[1:]):
        if u!=v: graph.add((u,v,kind))
bounds=[(xs.start-13600)*96,(ys.start-6948)*96,(xs.stop-13600)*96,(ys.stop-6948)*96]
data=dict(bounds=bounds,features=features,edges=sorted(graph),labels=[[k,q,a] for k,(_,q,a) in names.items()])
out=Path(__file__).resolve().parents[1]/'assets/city.json'
out.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print(len(graph),'directed links,',out.stat().st_size,'bytes')
