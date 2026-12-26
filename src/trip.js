import convert from 'coordtransform'
import corridor from '../assets/corridor.json' with {type:'json'}
import {clamp,blank,airSpeed,note,speedFor,survey,onRoad,trafficZone,toLL,stops,serviceEntry} from './engine.js'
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
export const fromWgs=(lat,lng)=>point(gcj(lng,lat))
export const localPoint=xy=>fromWgs(...toLL(xy))
export function originalPlan(p){
  const g=geometry(Array.from({length:serviceEntry-449+22},(_,i)=>{
    const q=localPoint(onRoad(449+i))
    return [q.lng,q.lat]
  }))
  g.g70=true
  const at=x=>g.pts[x-449].m
  g.stops=[{...g.at(at(serviceEntry)),name:'竹岐服务区'}]
  const {begin,end}=trafficZone(p)
  return {g,a:at(begin),b:at(end),ends:[{...g.at(0),name:'闽江沿线西段'},{...g.at(g.length),name:'竹岐附近'}],
    drops:stops.map(q=>({...localPoint(q.pos),name:q.name,example:true}))}
}
export const endpoints=[localPlaces[0],localPlaces.at(-1)]
export const km=m=>(m/1000).toFixed(1)+' km'
// Keep the most significant bends within a bounded GET payload.
export function along(g){
  const pts=g.pts,keep=[0,pts.length-1]
  while(keep.length<56){
    let max=120,best
    for(let k=1;k<keep.length;k++){
      const a=pts[keep[k-1]],b=pts[keep[k]],[x,y]=delta(a,b)
      for(let i=keep[k-1]+1;i<keep[k];i++){
        const [u,v]=delta(a,pts[i])
        const t=clamp((x*u+y*v)/(x*x+y*y||1),0,1)
        const d=Math.hypot(u-t*x,v-t*y)
        if(d>max){max=d;best=[k,i]}
      }
    }
    if(!best)break
    keep.splice(best[0],0,best[1])
  }
  return keep.map(i=>({lat:+pts[i].lat.toFixed(6),lng:+pts[i].lng.toFixed(6)}))
}
export function plan(g=demo){
  const a=g.length*.32,b=a+Math.min(3800,g.length*.24)
  const pt=g.at(b)
  return {g,a,b,ends:endpoints,drops:g===demo?[{lng:pt.lng-.016,lat:pt.lat+.008,name:'配送点 A',example:true},{lng:pt.lng+.012,lat:pt.lat-.006,name:'配送点 B',example:true}]:[]}
}
export function mission(trip){
  return {...blank(),trip,truck:trip.g.at(0),x:0,truckSpeed:0,queue:trip.drops.slice(),delivered:0,note:'路线就绪，开始后自动巡查拥堵区间'}
}
function launch(s,d,target){
  Object.assign(d,{mode:'rise',xy:s.truck,aim:target,age:0,alt:0,t:0,done:false,toService:false,next:0})
  d.task=target.name;d.range=gap(d.xy,target)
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
  const flown=gap(d.xy,d.aim)*fraction
  d.travel+=flown;d.speed=sec?flown/sec:0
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
    // Matching the vehicle's position starts descent. Stay attached to the
    // moving roof until touchdown, without introducing a vehicle stop.
    d.mode='land';d.xy=s.truck;d.speed=s.truckSpeed/3.6
    d.aim=d.stop=null;d.toService=false
    note(s,'U-0'+(1+d.i)+(s.wait?' 抵达停靠点，正在降落':' 已追上 T-01，正在同步降落'))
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
  // Ease out of fast-forward on final approach. The simulation clock is
  // shared by every unit, so their relative speeds and intercept stay intact.
  if(active&&s.drones.every(d=>['aboard','return','land'].includes(d.mode))){
    const far=Math.max(...s.drones.map(d=>d.mode==='return'?gap(d.xy,s.truck):0))
    s.rate=24+31*clamp((far-350)/850,0,1)
  }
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
  const inQueue=jam&&s.x>=a&&s.x<b
  const needScout=!s.confirmed&&scout.mode==='aboard'&&!s.report
  const needDrop=s.confirmed&&s.queue.length&&s.drones.slice(1).some(d=>d.mode==='aboard')
  s.hold=!!hold&&inQueue&&!!(needScout||needDrop)
  s.pending=!p.auto&&!s.manual&&!hold&&inQueue&&!!(needScout||needDrop)
  if(s.pending)s.phase=needScout?'detect':'release'
  if(!hold&&inQueue&&(p.auto||s.manual)){
    s.manual=false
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
      d.alt=clamp(d.age,0,1);d.xy=s.truck;d.speed=s.truckSpeed/3.6
      if(d.alt===1)d.mode='out'
    }else if(d.mode==='out'){
      if(move(d,sec,p)){d.mode='work';d.age=0;d.speed=0}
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
    else if(d.mode==='land'){
      d.xy=s.truck;d.speed=s.truckSpeed/3.6
      d.alt=Math.max(0,d.alt-dt/1.3)
      if(!d.alt){
        d.mode='aboard';d.speed=0
        note(s,'U-0'+(1+d.i)+' 已回收至车顶')
      }
    }
  }
  if(s.drones.every(d=>d.mode==='aboard')){
    if(s.x>=g.length){
      s.phase='end';s.running=false;note(s,'已到达终点 · 空投 '+s.delivered+' 处'+(s.queue.length?'，其余 '+s.queue.length+' 处转公路配送':''))
    }else{
      if(s.wait)note(s,'完成回收，继续沿原路线行驶')
      s.wait=false;if(!s.pending)s.phase='drive'
    }
  }

  s.step=s.phase==='end'?4:s.phase==='detect'||s.hold?1:s.phase==='scout'?2:
    s.drones.slice(1).some(d=>['rise','out','work'].includes(d.mode))||s.phase==='release'?3:
    s.report||s.phase==='recall'?4:0
}
export function tripUnit(s,i){
  const d=s.drones[i-1]
  return d&&d.mode!=='aboard'?d.xy:s.truck
}
export function tripLabel(s,i){
  if(!i)return s.phase==='end'?'已完成':s.wait?'已停妥':s.phase==='ready'?'就绪':s.truckSpeed<60?'跟车中':'巡航中'
  const d=s.drones[i-1]
  if(d.toService)return d.stop?.name==='终点'?'赴终点':'赴停靠点'
}
export function tripTask(s,i){
  if(!i)return km(s.x)+' / '+km(s.trip.g.length)
  if(i===1)return '队首巡查 · '+km(s.trip.b)
  return s.drones[i-1].task||s.trip.drops[i-2]?.name||'暂无配送任务'
}
