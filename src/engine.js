// Flat local Web Mercator coordinates. One z12 tile spans 384 scene units.
export const toLL = ([x,y]) => [Math.atan(Math.sinh(Math.PI*(1-2*(1737+y/384)/4096)))*180/Math.PI, (3400+x/384)*360/4096-180]
export const METERS=22.87
export const dirs=['北','东北','东','东南','南','西南','西','西北']
export const clamp=(v,min,max)=>Math.min(Math.max(min,v),max)
export const windVec=p=>[-Math.sin(p.dir*Math.PI/180)*p.wind,Math.cos(p.dir*Math.PI/180)*p.wind]
export const distance=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1])
export const stamp=t=>[Math.floor(t/60),Math.floor(t%60)].map(x=>String(x).padStart(2,'0')).join(':')
export function note(s,msg){
  s.note=msg
  s.logs.unshift({time:stamp(s.time),msg})
}
