import convert from 'coordtransform'
import corridor from '../assets/corridor.json' with {type:'json'}
import {clamp,blank,airSpeed,note,speedFor,survey} from './engine.js'
import {holdReason} from './vision.js'

// Online geometry and the overlay always use GCJ-02, metres along route.
export const point=([lng,lat],name)=>({lng,lat,name})
const delta=(a,b)=>[(b.lng-a.lng)*111195*Math.cos((a.lat+b.lat)*Math.PI/360),(a.lat-b.lat)*111195]
export const gap=(a,b)=>Math.hypot(...delta(a,b))
const lerp=(a,b,t)=>({lng:a.lng+(b.lng-a.lng)*t,lat:a.lat+(b.lat-a.lat)*t})
export function geometry(line){
  if(line.length<2)throw Error('未找到可通行的驾车路线')
  const pts=[]
  let length=0
  for(const [lng,lat] of line){
    const q={lng,lat}
    if(pts.length){
      const step=gap(pts.at(-1),q)
      if(step<.1)continue
      length+=step
    }
    pts.push({...q,m:length})
  }
  if(length<200)throw Error('路线过短，请选取相距至少 200 米的地点')
  function at(m){
    m=clamp(m,0,length)
    let a=0,b=pts.length-1
    while(b-a>1){const i=(a+b)>>1;if(pts[i].m>m)b=i;else a=i}
    return {...lerp(pts[a],pts[b],(m-pts[a].m)/(pts[b].m-pts[a].m)),m}
  }
  function snap(q){
    let best={dist:Infinity}
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i],[x,y]=delta(a,b),[u,v]=delta(a,q)
      const t=clamp((x*u+y*v)/(x*x+y*y),0,1)
      const dist=Math.hypot(u-x*t,v-y*t)
      if(dist<best.dist)best={...lerp(a,b,t),dist,m:a.m+(b.m-a.m)*t}
    }
    return best
  }
  return {pts,length,at,snap}
}
export function candidates(g,rows){
  const list=[]
  for(const q of rows){
    if(!/(服务区|停车区)([（(].*?[)）])?$/.test(q.name)||/加油|充电|厕所|餐厅|便利店|汽修|入口|出口/.test(q.name))continue
    const {m,dist}=g.snap(q)
    if(dist>850||m<30||m>g.length-30)continue
    const i=list.findIndex(o=>Math.abs(o.m-m)<500)
    if(i===-1)list.push({...q,m,dist})
    else if(list[i].dist>dist)list[i]={...q,m,dist}
  }
  return list.sort((a,b)=>a.m-b.m)
}
const gcj=(lng,lat)=>convert.wgs84togcj02(lng,lat)
export const toWgs=q=>point(convert.gcj02towgs84(q.lng,q.lat))
export function osmGeometry(r){
  const g=geometry(r.line.map(q=>gcj(...q)))
  g.stops=candidates(g,[...r.rows.map(q=>point(gcj(q.lng,q.lat),q.name)),...demo.stops])
  g.osm=true
  return g
}
export const demo=geometry(corridor.line.map(([x,y])=>gcj(x,y)))
demo.stops=candidates(demo,corridor.stops.map(o=>point(gcj(o.lng,o.lat),o.name)))
export const localPlaces=[{...demo.at(0),name:'福州市区'},...demo.stops,{...demo.at(demo.length),name:'厦门市区'}]
export function section(a,b){
  const from=demo.snap(a),to=demo.snap(b)
  if(Math.max(from.dist,to.dist)>4000)throw Error('离线起终点仅支持福厦走廊沿线，请靠近线路选取')
  const mid=demo.pts.filter(q=>q.m>Math.min(from.m,to.m)&&q.m<Math.max(from.m,to.m))
  const g=geometry([from,...(from.m>to.m?mid.reverse():mid),to].map(q=>[q.lng,q.lat]))
  g.stops=candidates(g,demo.stops)
  return g
}
export function boxes(g){
  const result=[]
  for(let m=0;m<g.length;m+=60000){
    const pts=[g.at(m),...g.pts.filter(q=>q.m>m&&q.m<m+60000),g.at(m+60000)]
    const sw={lat:90,lng:180},ne={lat:-90,lng:-180}
    for(const q of pts)for(const k of ['lat','lng']){
      sw[k]=Math.min(sw[k],q[k]-.012);ne[k]=Math.max(ne[k],q[k]+.012)
    }
    result.push({sw,ne})
  }
  return result
}
export function plan(g=demo){
  const a=g.length*.32,b=a+Math.min(3800,g.length*.24)
  const pt=g.at(b)
  return {g,a,b,drops:g===demo?[{lng:pt.lng-.016,lat:pt.lat+.008,name:'配送点 A',example:true},{lng:pt.lng+.012,lat:pt.lat-.006,name:'配送点 B',example:true}]:[]}
}
export function mission(trip){
  return {...blank(),trip,x:0,truckSpeed:0,queue:trip.drops.slice(),delivered:0,note:'路线就绪，开始后自动巡查拥堵区间'}
}
function launch(s,d,target){
  Object.assign(d,{mode:'rise',xy:s.truck,aim:target,age:0,alt:0,t:0,done:false,toService:false,next:0})
  d.range=gap(d.xy,target)
  note(s,d.i?'U-0'+(d.i+1)+' 起飞 · '+target.name:'U-01 起飞，沿队列向前巡查')
}
function eta(a,b,p,d){
  return gap(a,b)/airSpeed([0,0],delta(a,b),p,d.i===0)
}
function forecast(s,d,p){
  const {g,a,b}=s.trip
  const stop=g.stops.find(q=>q.m>s.x+1&&q.m>b)||{...g.at(g.length),name:'终点'}
  let time=0,x=s.x
  // Solve the earliest moving rendezvous up to the next usable stop.
  while(x<stop.m){
    const boundary=x<a?a:x<b?b:stop.m
    const speed=x>=a&&x<b?Math.min(72,speedFor(p.flow)):72
    const step=Math.min(stop.m-x,boundary-x,time<90?5:50)
    const q=g.at(x+step)
    time+=step*3.6/speed
    if(eta(d.xy,q,p,d)<=time)return {q,stop:null}
    x+=step
  }
  return {q:g.at(stop.m),stop}
}
function move(d,sec,p){
  const t=eta(d.xy,d.aim,p,d),fraction=t?Math.min(1,sec/t):1
  d.xy=lerp(d.xy,d.aim,fraction)
  return fraction===1
}
function home(s,d,p,sec){
  if(!s.wait&&(d.next<=s.time||d.key!==[p.flow,p.wind,p.dir,p.sky].join())){
    const {q,stop}=forecast(s,d,p)
    if(!d.aim||!!d.stop!==!!stop)note(s,'U-0'+(1+d.i)+(stop?' 无法追上，前往'+stop.name:' 主动追车'))
    d.stop=stop;d.toService=!!stop;d.aim=q;d.next=s.time+12;d.key=[p.flow,p.wind,p.dir,p.sky].join()
  }
  if(s.wait||d.aim.m<=s.x)d.aim=s.truck
  if(move(d,sec,p)&&gap(d.xy,s.truck)<Math.max(12,sec*22)){
    d.mode='aboard';d.alt=0;d.aim=d.stop=null;d.toService=false
    note(s,'U-0'+(1+d.i)+' 已随车回收')
  }
}
function recall(d){
  d.mode='return';d.next=0;d.aim=null
}
export function driveTrip(s,dt,p){
  if(!s.running)return
  const {g,a,b}=s.trip,scout=s.drones[0]
  const jam=p.flow>=1600
  const active=s.drones.some(d=>d.mode!=='aboard')
  const hold=holdReason(p)
  const inJam=s.x>=a&&s.x<b
  // Fast-forward only uneventful road segments, never skip a queue boundary.
  s.rate=active?(s.phase==='scout'?24:55):inJam?65:500
  let sec=dt*s.rate
  s.truckSpeed=s.wait?0:inJam?Math.min(72,speedFor(p.flow)):72
  const next=s.drones.find(d=>d.stop)?.stop
  const bound=Math.min(s.x<a?a:s.x<b?b:g.length,next?.m??Infinity)
  if(s.truckSpeed){
    sec=Math.min(sec,Math.max(0,bound-s.x)*3.6/s.truckSpeed)
    s.x=Math.min(bound,s.x+s.truckSpeed*sec/3.6)
    if(bound-s.x<.001)s.x=bound
    if(s.x===g.length||next&&s.x===next.m){
      s.wait=true;s.truckSpeed=0
      note(s,'已到达'+(next?.name||'终点')+'停靠位置')
    }
  }
  s.time+=sec;s.truck=g.at(s.x)
  if(hold&&s.drones.some(d=>['rise','out','work'].includes(d.mode))){
    for(const d of s.drones)if(['rise','out','work'].includes(d.mode)){
      if(d.i)s.queue.unshift(d.aim)
      recall(d)
    }
    s.phase='recall';note(s,hold+'，召回在空机组')
  }
  if(!hold&&jam&&s.x>=a&&s.x<b){
    if(!s.confirmed&&scout.mode==='aboard'&&!s.report){
      s.phase='scout';launch(s,scout,g.at(b))
    }else if(s.confirmed){
      for(const d of s.drones.slice(1))if(d.mode==='aboard'&&s.queue.length){
        s.phase='deliver';launch(s,d,s.queue.shift())
      }
    }
  }
  if(s.phase==='scout'){
    const q=g.at(b)
    survey(s,p,b-a,[q.lat,q.lng],'GCJ-02')
  }
  for(const d of s.drones){
    if(d.mode==='aboard')continue
    d.age+=sec/24
    if(d.mode==='rise'){
      d.alt=clamp(d.age,0,1);d.xy=s.truck
      if(d.alt===1)d.mode='out'
    }else if(d.mode==='out'){
      if(move(d,sec,p)){d.mode='work';d.age=0}
      d.t=clamp(1-gap(d.xy,d.aim)/Math.max(d.range,1),0,1)
    }else if(d.mode==='work'&&d.age>(d.i?1:s.report?.cause==='crash'?4:2.5)){
      if(!d.i){
        s.confirmed=s.stats.queued;s.phase='return'
        note(s,s.confirmed?'巡查确认拥堵，准备分送':'拥堵缓解，巡查机返航')
      }else{
        s.delivered++;note(s,d.aim.name+' 已送达')
      }
      d.done=true;recall(d)
    }else if(d.mode==='return')home(s,d,p,sec)
  }
  if(s.drones.every(d=>d.mode==='aboard')){
    if(s.x>=g.length){
      s.phase='end';s.running=false;note(s,'已到达终点 · 空投 '+s.delivered+' 处'+(s.queue.length?'，其余 '+s.queue.length+' 处转公路配送':''))
    }else{
      if(s.wait)note(s,'完成回收，继续沿原路线行驶')
      s.wait=false;s.phase='drive'
    }
  }
}
