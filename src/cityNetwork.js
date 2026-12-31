import data from '../assets/city.json' with {type:'json'}
import {clamp, distance} from './engine.js'
import {toWgs,localPoint} from './trip.js'

// Web Mercator scene units shrink with latitude. Convert at the local latitude
// for distances, flight velocities and the physical scale of the range circles.
export const scaleAt=y=>(40075016.686/(4096*384))/Math.cosh(Math.PI*(1-2*(1737+y/384)/4096))
export const metres=(a,b)=>distance(a,b)*scaleAt((a[1]+b[1])/2)
export const mix=(a,b,u)=>[a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u]
export const mapData=data
export const defaultsCity={flow:1100,cruise:42,range:1200,air:17,speed:1,wind:2.5,dir:135,jams:[]}
export const rangeLimits={min:250,max:5000,step:50}
export const sites=[
  {name:'青歧',xy:[1215,936]},
  {name:'陈店湖',xy:[1334,914]},
  {name:'关口',xy:[1504,993]},
  {name:'昙石',xy:[1447,1065]}
]
// Deduplicate the two sides of vector tile seams within 2 m, preserving
// directed carriageways. The centre and stations are the only input sites.
const vertices=[]
function vertex(q){
  const old=vertices.find(v=>metres(v.xy,q)<2)
  if(old)return old
  const v={xy:q,id:vertices.length,edges:[]}
  vertices.push(v)
  return v
}
export function link(a,b,kind){
  const [x,y]=mix(a,b,.5)
  return {a,b,kind,len:metres(a,b),load:1+.27*Math.sin(x*.065+y*.12)+.14*Math.cos(x*.14-y*.08)}
}
for(const [a,b,kind] of data.edges){
  const start=vertex(a),end=vertex(b)
  if(start!==end)start.edges.push({...link(start.xy,end.xy,kind),end})
}
export const hub=vertices.reduce((v,w)=>metres(v.xy,[1381,1003])<metres(w.xy,[1381,1003])?v:w)
export function traffic(e,p,time,m=e.m){
  const density=clamp((p.flow/2100)*e.load*(1+.1*Math.sin(time/130+e.a[0]/17)),0,1.32)
  const limit=e.kph||({primary:52,secondary:44,tertiary:34})[e.kind]
  let speed=Math.min(p.cruise,limit)/(1+2.1*density**3)
  // Mileage belongs to the chosen circuit, not the raw graph. If two
  // restrictions coincide the slower one applies.
  for(const jam of p.jams||[])if(m>=jam.from&&m<jam.to)speed=Math.min(speed,jam.speed)
  return speed
}
export const roadColors=['#909aa6','#008c7c','#e89b19','#e44d43']
export function roadPieces(g,x,p,time){
  const parts=[],cuts=[x,...(p.jams||[]).flatMap(j=>[j.from,j.to])].sort((a,b)=>a-b)
  for(const [i,e] of g.path.entries()){
    const end=e.m+e.len
    let a=e.m
    function add(b){
      if(b<=a)return
      const v=traffic(e,p,time,(a+b)/2)
      const color=roadColors[b<=x?0:v<14?3:v<26?2:1]
      parts.push({i,from:a,to:b,color})
      a=b
    }
    for(const cut of cuts)if(cut>e.m&&cut<end)add(cut)
    add(end)
  }
  return parts
}
export function snapMileage(g,q,x){
  let best=Infinity,result
  for(const e of g.path){
    const u=nearest(e,q),m=e.m+u*e.len
    const delta=metres(q,mix(e.a,e.b,u))
    // Prefer the next pass when a road is traversed more than once.
    if(delta<best-.01||Math.abs(delta-best)<=.01&&result<x&&m>=x){
      best=delta;result=m
    }
  }
  return result
}
export function heading(g,x){
  if(!g.path.length)return 0
  const a=g.at(x-5),b=g.at(x+5)
  const e=g.edgeAt(x)
  return Math.atan2(...(metres(a,b)<.01?[e.b[1]-e.a[1],e.b[0]-e.a[0]]:[b[1]-a[1],b[0]-a[0]]))
}
export const nearest=(e,q)=>{
  const [x,y]=e.a,dx=e.b[0]-x,dy=e.b[1]-y
  return clamp(((q[0]-x)*dx+(q[1]-y)*dy)/(dx*dx+dy*dy),0,1)
}
export function proximity(e,q){
  return metres(mix(e.a,e.b,nearest(e,q)),q)
}

// A road can participate in a circuit iff it can be reached from the
// centre and leads back to it. This depends on road direction alone.
const reachable=new Set([hub]),incoming=new Map()
for(const v of reachable)for(const e of v.edges){
  reachable.add(e.end)
  if(!incoming.has(e.end))incoming.set(e.end,[])
  incoming.get(e.end).push(v)
}
const returns=new Set([hub])
for(const v of returns)for(const u of incoming.get(v)||[])returns.add(u)
const roads=vertices.map(v=>returns.has(v)?v.edges.filter(e=>returns.has(e.end)):[])

export function depotCovers(stations,p){
  return stations.length>0&&stations.every(st=>metres(st.xy,p.center||hub.xy)<=p.range)
}
// A saved custom layout needs a new driving route unless all stations
// can be served from the depot. The bundled example includes its roads.
export function canStartCity(p,locations){
  return depotCovers(locations,p)||(metres(p.center,hub.xy)<.1&&locations.length===sites.length&&
    locations.every((q,i)=>metres(q.xy,sites[i].xy)<.1))
}
function atDepot(p){
  return {stationary:true,source:'中心放飞',path:[],length:0,at:()=>p.center||hub.xy}
}

// Rebuild coverage and travel costs from the user's coordinates, independently
// of any preceding route. The truck only needs to enter each launch circle.
export function recommend(stations,p,time=0){
  if(depotCovers(stations,p))return atDepot(p)
  if(p.center&&metres(p.center,hub.xy)>.1)throw Error('自定义集运中心需使用在线驾车规划')
  if(!stations.length)throw Error('点击「新增驿站」，在地图上布设第一座驿站')
  const nearestRoad=stations.map(()=>Infinity)
  const links=roads.map(edges=>edges.map(e=>{
    const covers=[]
    stations.forEach((s,i)=>{
      const d=proximity(e,s.xy)
      nearestRoad[i]=Math.min(nearestRoad[i],d)
      if(d<=p.range)covers.push(i)
    })
    return {e,covers,cost:e.len*3.6/traffic(e,p,time)}
  }))
  const missing=stations.flatMap((s,i)=>nearestRoad[i]>p.range?
    [(s.name||'驿站 '+(i+1))+'（距路 '+Math.ceil(nearestRoad[i])+' m）']:[])
  if(missing.length){
    const message=missing.slice(0,2).join('、')+(missing.length>2?'等 '+missing.length+' 站':'')
    const need=Math.ceil(Math.max(...nearestRoad)/rangeLimits.step)*rangeLimits.step
    const hint=need<=rangeLimits.max?'可将射程调至 '+need+' m':'本地路网在当前射程内无法覆盖'
    throw Error(message+' 超出普通道路可达范围。'+hint)
  }
  if(stations.length<=8){
    for(const edges of links)for(const l of edges)l.mask=l.covers.reduce((a,i)=>a|(1<<i),0)
    return route(search(links,hub,(1<<stations.length)-1,hub))
  }
  // Avoid exponential memory and bit-mask overflow for larger layouts.
  // Each pass takes the least-time path that reaches any unserved circle.
  const left=new Set(stations.keys()),path=[]
  let start=hub
  while(left.size){
    for(const edges of links)for(const l of edges)l.mask=Number(l.covers.some(i=>left.has(i)))
    const leg=search(links,start,1,null)
    path.push(...leg)
    start=leg.at(-1).end
    for(const i of left)if(proximity(leg.at(-1),stations[i].xy)<=p.range)left.delete(i)
  }
  for(const edges of links)for(const l of edges)l.mask=0
  return route(path.concat(search(links,start,0,hub)))
}

// Dijkstra on (intersection, visited radio zones). No precomputed visit order,
// departure times or handoff waypoints.
function search(links,start,target,goal){
  const n=vertices.length
  const best=new Float64Array(n*(target+1)).fill(Infinity),prev=new Int32Array(best.length),via=[]
  const queue=[]
  function push(key,value){
    let i=queue.length
    while(i>0){
      const parent=(i-1)>>1
      if(queue[parent].value<=value)break
      queue[i]=queue[parent];i=parent
    }
    queue[i]={key,value}
  }
  function pop(){
    const top=queue[0],last=queue.pop()
    if(queue.length){
      let i=0
      while(i*2+1<queue.length){
        let j=i*2+1
        if(j+1<queue.length&&queue[j+1].value<queue[j].value)j++
        if(queue[j].value>=last.value)break
        queue[i]=queue[j];i=j
      }
      queue[i]=last
    }
    return top
  }
  best[start.id]=0;push(start.id,0)
  while(queue.length){
    const {key,value}=pop()
    if(value!==best[key])continue
    const v=vertices[key%n],mask=Math.floor(key/n)
    if((!goal||v===goal)&&mask===target){
      const path=[]
      for(let k=key;k!==start.id;k=prev[k])path.push(via[k])
      return path.reverse()
    }
    for(const {e,mask:cover,cost} of links[v.id]){
      const next=(mask|cover)*n+e.end.id
      const t=value+cost
      if(t>=best[next])continue
      best[next]=t;prev[next]=key;via[next]=e;push(next,t)
    }
  }
  throw Error('部分驿站超出普通道路可达范围，请增加射程或调整站址')
}
export function route(edges,source='本地路网'){
  if(!edges.length)throw Error('找不到有效的配送环线')
  let length=0
  const path=edges.map(e=>{
    const part={...e,m:length}
    length+=e.len
    return part
  })
  function edgeAt(m){
    let a=0,b=path.length
    while(b-a>1){const i=(a+b)>>1;if(path[i].m<=m)a=i;else b=i}
    return path[a]
  }
  function at(m){
    const e=edgeAt(m)
    return mix(e.a,e.b,clamp((m-e.m)/e.len,0,1))
  }
  return {path,length,at,edgeAt,source}
}

// First intersection with the range circle, including entries between samples.
export function entry(g,q,radius){
  if(g.stationary&&metres(g.at(0),q)<=radius)return 0
  for(const e of g.path){
    const dist=metres(e.a,q)
    if(dist<=radius)return e.m
    const t=nearest(e,q)
    if(metres(mix(e.a,e.b,t),q)>radius)continue
    let lo=0,hi=t
    for(let j=0;j<18;j++){
      const mid=(lo+hi)/2
      if(metres(mix(e.a,e.b,mid),q)>radius)lo=mid
      else hi=mid
    }
    return e.m+e.len*hi
  }
  return Infinity
}

export function scenePoint({lat,lng}){
  return [((lng+180)*4096/360-3400)*384,((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*2048-1737)*384]
}
export function fromTencent(pt){
  let q=scenePoint(toWgs(pt))
  // Refine the inverse transform near the loop seam.
  const back=scenePoint(localPoint(q)),goal=scenePoint(pt)
  return q.map((v,i)=>v+goal[i]-back[i])
}
// The station is a delivery destination for aircraft only. Start with an
// insertion tour to order the launch circles, then remove crossings.
function orderedCircles(stations,p){
  const center=p.center||hub.xy
  const tour=[center,center]
  const points=stations.map(st=>st.xy).sort((a,b)=>metres(b,center)-metres(a,center))
  for(const q of points){
    if(tour.some(a=>metres(a,q)<.5))continue
    if(metres(q,center)<=p.range)continue
    let best=Infinity,at=1
    for(let i=1;i<tour.length;i++){
      const a=tour[i-1],b=tour[i],extra=metres(a,q)+metres(q,b)-metres(a,b)
      if(extra<best){best=extra;at=i}
    }
    tour.splice(at,0,q)
  }
  for(let pass=0;pass<4;pass++){
    let changed=false
    for(let i=1;i<tour.length-2;i++)for(let j=i+1;j<tour.length-1;j++){
      const a=tour[i-1],b=tour[i],c=tour[j],d=tour[j+1]
      if(metres(a,c)+metres(b,d)+1<metres(a,b)+metres(c,d)){
        tour.splice(i,j-i+1,...tour.slice(i,j+1).reverse())
        changed=true
      }
    }
    if(!changed)break
  }
  return tour
}

// Minimise the two neighbouring legs subject to being inside q's circle.
// If the chord misses, the optimum lies on the arc facing the chord.
function approach(a,b,q,radius){
  const target=metres(a,b)<.1?a:mix(a,b,nearest({a,b},q))
  if(metres(q,target)<=radius)return target
  const point=t=>{
    const u=mix(a,b,t)
    return mix(q,u,radius/metres(q,u))
  }
  const cost=m=>metres(m,a)+metres(m,b)
  let lo=0,hi=1
  for(let i=0;i<20;i++){
    const m=(hi-lo)/3
    if(cost(point(lo+m))<=cost(point(hi-m)))hi-=m
    else lo+=m
  }
  return point((lo+hi)/2)
}

// Remove a pin if the remaining legs still serve every circle. Maintain
// coverage counts so removing two neighbours cannot silently lose a station.
function simplify(chain,points,radius,onRoad=false){
  const covers=(a,b)=>points.map(q=>Number(
    metres(a,q)<=radius+.1||metres(b,q)<=radius+.1||!onRoad&&metres(a,b)>.1&&proximity({a,b},q)<=radius+.1
  ))
  let counts=points.map(()=>0)
  const legs=chain.slice(1).map((b,i)=>covers(chain[i],b))
  for(const leg of legs)leg.forEach((v,j)=>counts[j]+=v)
  for(let i=1;i<chain.length-1&&chain.length>3;){
    const merged=covers(chain[i-1],chain[i+1])
    const next=counts.map((n,j)=>n-legs[i-1][j]-legs[i][j]+merged[j])
    if(next.some(n=>n<1)){i++;continue}
    counts=next
    chain.splice(i,1)
    legs.splice(i-1,2,merged)
  }
  return chain.slice(1,-1)
}
function launchPins(stations,p){
  const tour=orderedCircles(stations,p)
  const radius=p.range-Math.min(40,p.range*.1)
  // Start at the depot-facing rim so overlapping circles don't trap both
  // pins at a station centre when the truck could have turned back earlier.
  const chain=tour.map(q=>q===tour[0]?q:mix(q,tour[0],radius/metres(q,tour[0])))
  for(let pass=0;pass<8;pass++){
    for(let i=1;i<chain.length-1;i++)chain[i]=approach(chain[i-1],chain[i+1],tour[i],radius)
  }
  return simplify(chain,tour.slice(1,-1),radius)
}
export function viaPoints(stations,p){
  return launchPins(stations,p).map(localPoint)
}

export function drivingLegs(stations,p){
  return splitLegs(launchPins(stations,p),p)
}
function splitLegs(pins,p){
  const center=localPoint(p.center||hub.xy)
  const chain=[center,...pins.map(localPoint),center]
  if(chain.length<3)return []
  // At most eight via points per request. Balance the last two legs so
  // there is never an empty waypoints field, even with nine stops.
  const legs=[]
  for(let start=0;start<chain.length-1;){
    const remaining=chain.length-1-start
    const end=start+(remaining===10?8:Math.min(9,remaining))
    legs.push({from:chain[start],to:chain[end],via:chain.slice(start+1,end)})
    start=end
  }
  return legs
}

async function requestRoad(pins,p,drive,provider){
  const legs=splitLegs(pins,p)
  const line=[],speeds=[]
  for(const leg of legs){
    const result=await drive(leg)
    if(!Array.isArray(result?.line)||result.line.length<2)throw Error(provider+'未返回完整驾车路线')
    const offset=Math.max(0,line.length-1)
    if(line.length){
      const read=([lng,lat])=>fromTencent({lng,lat})
      if(metres(read(line.at(-1)),read(result.line[0]))>35)throw Error(provider+'分段路线未衔接，请调整交界处的站址')
    }
    for(const s of result.speeds||[])speeds.push({...s,start:s.start+offset,end:s.end+offset})
    for(let i=line.length?1:0;i<result.line.length;i++)line.push(result.line[i])
  }
  return decodeRoad({line,speeds},p,provider)
}

function decodeRoad(result,p,provider){
  const center=p.center||hub.xy
  const points=result.line.map(([lng,lat])=>{
    if(!Number.isFinite(lng)||!Number.isFinite(lat)||Math.abs(lng)>180||Math.abs(lat)>85)throw Error(provider+'路线坐标异常')
    return fromTencent({lng,lat})
  })
  if(points.length<3||metres(points[0],center)>200||metres(points.at(-1),center)>200)
    throw Error(provider+'路线未接回集运中心，请将中心设在可通车道路附近')
  // Keep actual road entrances for a depot inside a large compound.
  if(metres(points[0],center)<1)points[0]=center
  if(metres(points.at(-1),center)<1)points[points.length-1]=center
  const edges=[]
  for(let i=1;i<points.length;i++){
    const e=link(points[i-1],points[i],'secondary')
    if(!Number.isFinite(e.len)||e.len>5000)throw Error(provider+'路线坐标异常')
    if(e.len<.1)continue
    const speed=result.speeds?.find(seg=>seg.start<=i-1&&i-1<seg.end)?.speed
    if(speed>0)e.kph=clamp(speed,8,55)
    edges.push(e)
  }
  return route(edges,provider+'驾车')
}
function checkCoverage(g,stations,p,provider){
  const missing=stations.filter(s=>!Number.isFinite(entry(g,s.xy,p.range)))
  if(missing.length)throw Error(provider+'路线未覆盖 '+missing.map(s=>s.name).join('、')+'，请调整放飞射程或站址')
  return g
}
export function drivingRoute(result,stations,p,provider='腾讯'){
  return checkCoverage(decodeRoad(result,p,provider),stations,p,provider)
}
export const tencentRoute=drivingRoute

// Use real road positions for the second pass. Each station can be served
// near the first entry or the last exit, even on a different leg of the trip.
// A missed circle gets a new pin further inside, toward the nearest road.
function roadOptions(g,stations,p){
  const reverse=route(g.path.slice().reverse().map(e=>({a:e.b,b:e.a,len:e.len})))
  const radius=p.range-Math.min(18,p.range*.05)
  return stations.map(({xy})=>{
    const gate=entry(g,xy,p.range)
    if(gate===0)return null
    const first=entry(g,xy,radius)
    if(Number.isFinite(first)){
      const last=entry(reverse,xy,radius)
      return {gate,points:[g.at(first),reverse.at(last)]}
    }
    let closest=Infinity,pin,m
    for(const e of g.path){
      const t=nearest(e,xy),q=mix(e.a,e.b,t),d=metres(q,xy)
      if(d<closest){closest=d;pin=q;m=e.m+t*e.len}
    }
    if(!Number.isFinite(gate))return {gate:m,points:[mix(xy,pin,.5*p.range/closest)],missing:true}
    return {gate,points:[pin]}
  }).filter(Boolean).sort((a,b)=>a.gate-b.gate)
}

// Shortest sequence through the sets of road positions in launch order.
// The straight-line costs are only for choosing pins. Driving and comparing
// circuits always uses the complete provider polyline, including legal turns.
function roadPins(options,center){
  let states=[{xy:center,cost:0}]
  for(const {points} of [...options,{points:[center]}]){
    states=points.map(xy=>{
      let best
      for(const prev of states){
        const cost=prev.cost+metres(prev.xy,xy)
        if(!best||cost<best.cost)best={xy,cost,prev}
      }
      return best
    })
  }
  const pins=[]
  for(let q=states[0].prev;q.prev;q=q.prev){
    if(!pins.length||metres(pins.at(-1),q.xy)>1)pins.push(q.xy)
  }
  return pins.reverse()
}

export async function driveCircuit(stations,p,drive,provider='腾讯'){
  if(!stations.length)throw Error('请先设置一座驿站')
  if(depotCovers(stations,p))return atDepot(p)
  const center=p.center||hub.xy,pins=launchPins(stations,p)
  const g=await requestRoad(pins,p,drive,provider)
  const options=roadOptions(g,stations,p)
  const missing=options.some(o=>o.missing)
  const chain=[center,...pins,center]
  const direct=chain.slice(1).reduce((sum,b,i)=>sum+metres(chain[i],b),0)
  if(!missing&&g.length<=direct+60)return g
  const road=roadPins(options,center)
  // In this round only merge pins covered by another actual road position.
  // A hypothetical chord could lead back onto the very spur we want to skip.
  const candidate=missing?road:simplify([center,...road,center],stations.map(s=>s.xy),p.range,true)
  if(!candidate.length)return checkCoverage(g,stations,p,provider)
  // One extra round at most. A failed or longer shortcut must never replace
  // an already valid circuit. Never dispatch on an incomplete fallback.
  try{
    const other=await requestRoad(candidate,p,drive,provider)
    checkCoverage(other,stations,p,provider)
    if(missing||other.length<g.length)return other
  }catch(error){
    if(missing||error.message.includes('地图配置已更新'))throw error
  }
  return g
}
