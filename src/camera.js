import {clamp, METERS} from './engine.js'

// Zoom-zero Web Mercator pixels. The target is the usable map, excluding
// the sidebar, controls and playback bar, not the whole browser window.
export function world({lng,lat}){
  return {x:(lng+180)*256/360,y:128*(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)}
}
export function geographic({x,y}){
  return {lng:x*360/256-180,lat:Math.atan(Math.sinh(Math.PI*(1-y/128)))*180/Math.PI}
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
