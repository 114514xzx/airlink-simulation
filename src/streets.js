import L from 'leaflet'
import {VectorTile} from '@mapbox/vector-tile'
import {PbfReader} from 'pbf'
import local from '../assets/streets.json'

export const streetPlaces=local.places
const source='https://tiles.openfreemap.org/planet'
const roads={
  motorway:['#e4ac78','#fff1b3',3.4], trunk:['#ecbd87','#fff4c6',2.8],
  primary:['#d5be91','#fff6c6',2.8], secondary:['#b3c2c8','#fffdf6',2.2],
  tertiary:['#b9c6c8','#fff',1.9], rail:['#889b9f','#e3e6e7',1.45],
  minor:['#b6c6cd','#fff',1.45],service:['#c6d2d6','#fefefe',1.2]
}
const surface={
  landcover:{wood:'#bbdac5',grass:'#c9e4c6',farmland:'#e2e7c6',sand:'#f3ebd0'},
  landuse:{residential:'#e9e9e4',industrial:'#d9dce0',school:'#faeccb',pitch:'#c7e3cc'},
  building:{}, water:{}
}

function decode(bytes){
  const layers=new VectorTile(new PbfReader(bytes)).layers
  if(!Object.keys(layers).length)throw Error('No vector layers')
  return layers
}

// Base and live layers share the same style, with coordinates aligned to Leaflet's tile grid.
function draw(ctx,layers,x,y,size,z){
  ctx.save()
  ctx.translate(x,y)
  ctx.beginPath();ctx.rect(0,0,size,size);ctx.clip()
  ctx.lineCap='round';ctx.lineJoin='round'
  function paint(name,style){
    const layer=layers[name]
    if(!layer)return
    const k=size/layer.extent
    for(let i=0;i<layer.length;i++){
      const f=layer.feature(i),p=f.properties
      const ink=style(p.class,p)
      if(!ink)continue
      ctx.beginPath()
      for(const line of f.loadGeometry()){
        line.forEach(({x,y},j)=>j?ctx.lineTo(x*k,y*k):ctx.moveTo(x*k,y*k))
        if(f.type===3)ctx.closePath()
      }
      if(f.type===3){ctx.fillStyle=ink;ctx.fill('evenodd')}
      else if(f.type===2){ctx.lineWidth=ink[1];ctx.strokeStyle=ink[0];ctx.stroke()}
    }
  }
  for(const name of Object.keys(surface)){
    const base={landuse:'#e9e8e0',water:'#83c5ea',building:'#c7cdd0'}[name]
    paint(name,cls=>surface[name][cls]||base)
  }
  paint('waterway',cls=>['#8ccae9',cls==='river'?1.65:.8])
  for(const casing of [true,false]){
    paint('transportation',(cls,p)=>{
      const style=roads[cls]
      if(!style)return casing?null:['#a4bab8',.7]
      const width=style[2]*(z===12?.75:z===13?.92:1.25)
      return [p.brunnel==='tunnel'?'#bcc6ce':style[casing?0:1],width+(casing?1.25:0)]
    })
  }
  ctx.restore()
}
function render(canvas,coords,live){
  const ctx=canvas.getContext('2d'),{x,y,z}=coords
  ctx.setTransform(canvas.width/256,0,0,canvas.width/256,0,0)
  ctx.fillStyle='#e0eddf';ctx.fillRect(0,0,256,256)
  if(live)draw(ctx,live,0,0,256,z)
  else {
    const n=2**(14-z),size=256/n
    for(let i=0;i<n;i++)for(let j=0;j<n;j++){
      const chunk=local.tiles[(n*x+i)+'/'+(n*y+j)]
      if(chunk)draw(ctx,decode(Uint8Array.from(atob(chunk),c=>c.charCodeAt(0))),i*size,j*size,size,z)
    }
  }
  canvas.dataset.source=live?'online':'local'
}
async function request(url,signal){
  const r=await fetch(url,{signal})
  if(!r.ok)throw Error('Street data HTTP '+r.status)
  return r
}

export function streetLayer(bounds,notify){
  let base,controller,queue=[],active=0
  const layer=L.gridLayer({bounds,minNativeZoom:12,maxNativeZoom:14,noWrap:true,zIndex:4,keepBuffer:1})
  function stop(){
    controller?.abort()
    base=null
    queue=[]
  }
  function fallback(){
    stop()
    notify()
  }
  function drain(){
    while(base && queue.length && active<4){
      const tile=queue.shift()
      if(!tile.isConnected||tile.cancel.signal.aborted)continue
      active++
      update(tile).finally(()=>{active--;drain()})
    }
  }
  async function update(tile){
    const {x,y,z}=tile.coords, signal=controller.signal
    const url=base.replace('{z}',z).replace('{x}',x).replace('{y}',y)
    try{
      const r=await request(url,AbortSignal.any([signal,AbortSignal.timeout(7000),tile.cancel.signal]))
      if(r.headers.get('content-type')?.startsWith('image/'))throw Error('Unexpected image')
      const data=decode(new Uint8Array(await r.arrayBuffer()))
      if(signal.aborted||!tile.isConnected)return
      // Never pass a server image (including a block notice returned with HTTP 200) to Leaflet.
      const next=document.createElement('canvas')
      next.width=next.height=tile.width
      render(next,tile.coords,data)
      const ctx=tile.getContext('2d')
      ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(next,0,0)
      tile.dataset.source='online'
    }catch{if(!signal.aborted&&!tile.cancel.signal.aborted)fallback()}
  }
  layer.createTile=coords=>{
    const tile=document.createElement('canvas')
    tile.coords=coords;tile.cancel=new AbortController()
    tile.width=tile.height=512
    render(tile,coords)
    if(base)requestAnimationFrame(()=>{if(base){queue.push(tile);drain()}})
    return tile
  }
  layer.on('tileunload',({tile})=>tile.cancel.abort())
  layer.on('add',async()=>{
    controller=new AbortController()
    const {signal}=controller
    try{
      if(!navigator.onLine)throw Error('Offline')
      const r=await request(source,AbortSignal.any([signal,AbortSignal.timeout(5500)]))
      const template=(await r.json()).tiles[0]
      if(signal.aborted)return
      if(!template.startsWith(source+'/')||!template.endsWith('/{z}/{x}/{y}.pbf'))throw Error('Unexpected source')
      base=template
      queue.push(...layer.getContainer().querySelectorAll('canvas'))
      drain()
    }catch{if(!signal.aborted)fallback()}
  })
  layer.on('remove',stop)
  return layer
}
