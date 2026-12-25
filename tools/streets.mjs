import {readFileSync,writeFileSync} from 'node:fs'
import {VectorTile} from '@mapbox/vector-tile'
import {PbfReader} from 'pbf'

// Preserve the scene footprint already used by terrain.py for offline demonstrations.
const tiles={}, places=[]
for (let x=13601;x<13612;x++) for(let y=6952;y<6960;y++) {
  const data=readFileSync('tools/cache/14_'+x+'_'+y+'.pbf')
  tiles[x+'/'+y]=data.toString('base64')
  const layer=new VectorTile(new PbfReader(data)).layers.place
  if(!layer)continue
  for(let i=0;i<layer.length;i++){
    const f=layer.feature(i), point=f.loadGeometry()[0][0]
    const name=f.properties['name:zh']||f.properties.name
    if(!name||point.x<0||point.y<0||point.x>=f.extent||point.y>=f.extent)continue
    places.push([name,Math.round((x-13600+point.x/f.extent)*96),Math.round((y-6948+point.y/f.extent)*96)])
  }
}
writeFileSync('assets/streets.json',JSON.stringify({tiles,places}))
console.log(Object.keys(tiles).length,'tiles;',places.length,'place names')
