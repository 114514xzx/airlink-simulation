import {clamp, jamLimit, METERS, onRoad, position, stops, toLL, trafficZone, truckPosition} from './engine.js'

// Zoom-zero Web Mercator pixels. The target is the usable map, excluding
// the sidebar, controls and playback bar, not the whole browser window.
export function world({lng,lat}){
  return {x:(lng+180)*256/360,y:128*(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)}
}
export function geographic({x,y}){
  return {lng:x*360/256-180,lat:Math.atan(Math.sinh(Math.PI*(1-y/128)))*180/Math.PI}
}
const scene=pt=>{
  const [lat,lng]=toLL(pt)
  return {lat,lng}
}
function bounds(points){
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
  for(const {x,y} of points){
    left=Math.min(left,x);right=Math.max(right,x)
    top=Math.min(top,y);bottom=Math.max(bottom,y)
  }
  return {left,right,top,bottom}
}
const zones=new WeakMap()
function queueBounds(trip){
  if(!zones.has(trip)){
    const {g,a,b}=trip
    const pts=[g.at(a),...g.pts.filter(q=>q.m>a&&q.m<b),g.at(b)]
    const {left,right,top,bottom}=bounds(pts.map(world))
    zones.set(trip,[{x:left,y:top},{x:right,y:bottom}])
  }
  return zones.get(trip)
}
const mix=(a,b,t)=>a+(b-a)*t
// Keep the truck as the fixed centre. Only an open rendezvous may
// change the zoom. Neither the next address nor its station moves the view.
export function cityCameraTarget(s,w,h){
  const xy=s.truck
  let cap=15.35,fit=Infinity
  const halfWidth=Math.max(90,w*.44-115),halfHeight=Math.max(58,h*.43-92)
  for(const st of s.stations){
    if(st.landed)continue
    const approaching=st.spares[0].mode==='incoming'||st.spares[0].mode==='landing'
    if(approaching){
      const gap=Math.hypot(st.spares[0].xy[0]-xy[0],st.spares[0].xy[1]-xy[1])*METERS
      const t=clamp(1-gap/480,0,1)
      cap=Math.max(cap,mix(15.35,17,t*t*(3-2*t)))
    }
    for(const d of [st.spares[0],st.cargos?.[0]]){
      if(!d||!['incoming','landing','out'].includes(d.mode))continue
      const dx=Math.abs(d.xy[0]-xy[0]),dy=Math.abs(d.xy[1]-xy[1])
      fit=Math.min(fit,halfWidth/Math.max(1,dx),halfHeight/Math.max(1,dy))
    }
  }
  return {xy,z:clamp(12+Math.log2(fit*1.5),12.5,cap)}
}

export function cameraTarget(s,p,w,h,terrainZoom){
  const trip=s.trip
  const truck=trip?s.truck:scene(truckPosition(s))
  const center=world(truck)
  const length=trip?.g.length??17000
  const frame={truck:center,w,h}
  const mpp=156543.034*Math.cos(truck.lat*Math.PI/180)
  // At normal cruise the map covers about 120 km across on long trips.
  const cruise=terrainZoom??clamp(Math.log2(w*mpp/clamp(length*.78,11000,120000)),8,14)
  const {begin,end}=trafficZone(p)
  const toQueue=trip?trip.a-s.x:(begin-s.x)*METERS
  const inside=trip?s.x<trip.b:s.x<end
  const approach=trip?clamp(length*.045,500,10000):540
  const focus=p.flow>=jamLimit&&inside&&toQueue<approach
  const delivering=s.drones.slice(1).some(d=>['rise','out','work'].includes(d.mode))
  const recovering=s.drones.some(d=>['return','standby','land'].includes(d.mode))
  if(!focus&&!delivering&&!recovering)return {...frame,...center,z:cruise,mode:'cruise'}
  const points=[center]
  if(delivering||recovering){
    // Frame actual aircraft positions, not a distant predicted rendezvous.
    // During overlapping sorties keep the outbound destinations in view too.
    const destinations=[]
    for(const d of s.drones){
      if(d.mode==='aboard')continue
      points.push(world(trip?d.xy:scene(position(s,d))))
      if(d.i&&['rise','out','work'].includes(d.mode))destinations.push(world(trip?d.aim:scene(stops[d.i-1].pos)))
    }
    if(recovering)frame.formation=bounds(points)
    points.push(...destinations)
  }else if(trip)points.push(...queueBounds(trip))
  else for(let x=begin;x<=end;x++)points.push(world(scene(onRoad(x))))
  const box=bounds(points)
  const spanX=box.right-box.left,spanY=box.bottom-box.top
  const close=recovering&&!delivering
  const maxZoom=close&&trip&&!trip.g.g70?17.8:16
  const z=clamp(Math.log2(Math.min(w*.47/(spanX||1e-9),h*(recovering ? .36 : .44)/(spanY||1e-9))),3,maxZoom)
  const progress=(delivering||recovering)?1:clamp(1-toQueue/approach,0,1)
  const t=progress*progress*(3-2*progress)
  return {
    ...frame,x:mix(center.x,(box.left+box.right)/2,t),y:mix(center.y,(box.top+box.bottom)/2,t),
    z:mix(cruise,z,t),mode:delivering?'delivery':recovering?'recovery':'queue'
  }
}

// Time-based damping works at all playback rates. Animate the focus point
// independently from scale so the sidebar offset never causes a zoom jump.
export function cameraMotion(reduced){
  let current,time
  return {
    clear(){current=null},
    step(target,now){
      const dt=clamp((now-time)/1000,0,.15)
      time=now
      if(!current||reduced.matches)current={...target}
      else{
        const pan=1-Math.exp(-dt*14),zoom=1-Math.exp(-dt*6)
        current.x=mix(current.x,target.x,pan)
        current.y=mix(current.y,target.y,pan)
        current.z=mix(current.z,target.z,zoom)
        if(Math.abs(current.z-target.z)<.015)current.z=target.z
      }
      // Compressed time can advance several kilometres in a single frame.
      // Do not let zoom-out lag leave the vehicle outside the visible map.
      const {truck,w,h,formation}=target
      if(formation){
        // Pan and zoom settle at different rates. Constrain the damped frame
        // too, including after a recall, a change of target or fast playback.
        const {left,right,top,bottom}=formation
        current.z=Math.min(current.z,Math.log2(Math.min(w*.54/(right-left||1e-9),h*.40/(bottom-top||1e-9))))
        const dx=w*.27*2**-current.z,dy=h*.20*2**-current.z
        current.x=clamp(current.x,right-dx,left+dx)
        current.y=clamp(current.y,bottom-dy,top+dy)
        return {x:current.x,y:current.y,z:current.z,mode:target.mode}
      }
      const unit=2**-current.z
      const dx=w*unit*.25,dy=h*unit*.24
      current.x=clamp(current.x,truck.x-dx,truck.x+dx)
      current.y=clamp(current.y,truck.y-dy,truck.y+dy)
      return {x:current.x,y:current.y,z:current.z,mode:target.mode}
    }
  }
}
