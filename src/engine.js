import { ROUTE } from '../assets/route.js'

// Flat local Web Mercator coordinates. One z12 tile spans 384 scene units.
export const toLL = ([x,y]) => [Math.atan(Math.sinh(Math.PI*(1-2*(1737+y/384)/4096)))*180/Math.PI, (3400+x/384)*360/4096-180]
export const METERS=22.87
export const defaults={flow:1850,wind:4.5,dir:135,auto:true,speed:1,point:680}
export const dirs=['北','东北','东','东南','南','西南','西','西北']
export const names=['T-01','U-01','U-02','U-03']
export const jobs=['运输货车','巡查无人机','配送无人机','配送无人机']
export const colors=['#4ef0d0','#ffbf58','#38efc6','#6fa8ff']
export const limit=10, jamLimit=1600
export const stops=[{name:'汤院村',pos:[488.3,593.9]},{name:'梧桐下村',pos:[761.1,580.6]}]
export const STEP=['车辆行驶','拥堵识别','空中巡查','物资配送','返航回收']
export const clamp=(v,min,max)=>Math.min(Math.max(min,v),max)
export const roadY=x=>{
  const f=clamp((x-100)/2,0,ROUTE.length-1.00001),i=Math.floor(f)
  return ROUTE[i][1]+(f-i)*(ROUTE[i+1][1]-ROUTE[i][1])
}
export const onRoad=x=>[x,roadY(x)]
export const trafficZone=p=>({begin:p.point-127,end:p.point+32})
export const level=flow=>flow>=jamLimit?2:flow>=1000?1:0
export const speedFor=flow=>Math.round(flow>=jamLimit?Math.max(3,18-(flow-jamLimit)*.036):flow>=1000?72-(flow-1000)*.02:90-flow*.018)
export const windVec=p=>[-Math.sin(p.dir*Math.PI/180)*p.wind,Math.cos(p.dir*Math.PI/180)*p.wind]
const pointAt=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t)
export function curve(a,b,bend){
  const dx=b[0]-a[0],dy=b[1]-a[1]
  return [(a[0]+b[0])/2+dy*bend,(a[1]+b[1])/2-dx*bend]
}
export function bezier(a,c,b,t){
  return pointAt(pointAt(a,c,t),pointAt(c,b,t),t)
}
export const distance=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1])
// Truck motion and the flight controller share the same G70 centreline.
// G70, near Jinshui Lake. The adjoining service lane and bay are schematic.
export const serviceEntry=1046
export const serviceLane=Array.from({length:15},(_,i)=>{
  const x=serviceEntry+i
  return [x,roadY(x)+6.5*(i/14)**2.1]
})
export const serviceBay=serviceLane.at(-1)
const laneMeters=[0]
for(let i=1;i<serviceLane.length;i++)laneMeters.push(laneMeters[i-1]+METERS*distance(serviceLane[i-1],serviceLane[i]))
const laneLength=laneMeters.at(-1)
export const parked=s=>s.lane>=laneLength
export function truckPosition(s){
  if(!s.lane)return onRoad(s.x)
  if(parked(s))return serviceBay
  const i=laneMeters.findIndex(m=>m>s.lane)
  return pointAt(serviceLane[i-1],serviceLane[i],(s.lane-laneMeters[i-1])/(laneMeters[i]-laneMeters[i-1]))
}
const roadMeters=[0]
for(let i=1;i<ROUTE.length;i++)roadMeters.push(roadMeters[i-1]+METERS*distance(ROUTE[i-1],ROUTE[i]))
function mileage(x){
  const t=clamp((x-100)/2,0,ROUTE.length-1),i=Math.min(Math.floor(t),ROUTE.length-2)
  return roadMeters[i]+(t-i)*(roadMeters[i+1]-roadMeters[i])
}
function advanceOnRoad(x,meters){
  const m=mileage(x)+meters
  let i=clamp(Math.floor((x-100)/2),0,ROUTE.length-2)
  while(i<ROUTE.length-2&&roadMeters[i+1]<m)i++
  return ROUTE[i][0]+2*clamp((m-roadMeters[i])/(roadMeters[i+1]-roadMeters[i]),0,1)
}
export function path(a,b,bend){
  const c=curve(a,b,bend)
  const points=Array.from({length:81},(_,j)=>bezier(a,c,b,j/80))
  let length=0
  const meters=points.map((pt,i)=>{
    if(i)length+=distance(points[i-1],pt)*METERS
    return length
  })
  return {a,b,c,points,meters,length}
}
export const targets=p=>[onRoad(p.point),...stops.map(s=>s.pos)]
export const flightPath=(a,i,p)=>path(a,targets(p)[i],[.32,.31,.20][i])
export function airSpeed(from,to,p,scout){
  const length=distance(from,to)||1
  const [u,v]=windVec(p)
  const parallel=(u*(to[0]-from[0])+v*(to[1]-from[1]))/length
  return Math.max(3,(scout?19:16)+parallel)
}
export const CLOCK=24 // displayed mission seconds per presentation second at 1x
export function blank(){
  return {time:0,phase:'ready',step:0,elapsed:0,running:false,x:449,truckSpeed:0,service:false,lane:0,
    drones:[0,1,2].map(i=>({i,mode:'aboard',t:0,done:false,speed:0,alt:0,travel:0})),
    logs:[],note:'',confirmed:false,manual:false,aborted:false}
}
export const stamp=t=>[Math.floor(t/60),Math.floor(t%60)].map(x=>String(x).padStart(2,'0')).join(':')
export function note(s,msg){
  s.note=msg
  s.logs.unshift({time:stamp(s.time),msg})
}
function phase(s,key,step,msg){
  s.phase=key;s.step=step;s.elapsed=0;s.manual=false
  if(msg)note(s,msg)
}
export const needRelease=(s,p)=>!p.auto&&['detect','release'].includes(s.phase)&&!s.manual&&s.elapsed>=1.1&&p.wind<limit
export const waitingWind=(s,p)=>['detect','release'].includes(s.phase)&&p.wind>=limit
export function start(s){
  s.running=true;s.truckSpeed=72
  phase(s,'drive',0,'T-01 驶入福银高速，开始监测前方车流')
}
function takeoff(s,d){
  d.t=0;d.mode='rise';d.age=0;d.alt=0;d.speed=s.truckSpeed/3.6
}
function flyOut(d,dt,p){
  const {a,b,c,length,meters,points}=d.path
  const u=clamp(d.t+.012,0,1)
  const pos=bezier(a,c,b,d.t)
  d.speed=airSpeed(pos,bezier(a,c,b,u),p,d.i===0)
  const index=Math.min(79,Math.floor(d.t*80))
  const position=meters[index]+(meters[index+1]-meters[index])*(d.t*80-index)
  const next=clamp(position+d.speed*dt*CLOCK,0,length)
  d.travel+=Math.abs(next-position)
  let j=index
  while(j<points.length-2 && meters[j+1]<next)j++
  d.t=(j+(next-meters[j])/(meters[j+1]-meters[j]||1))/80
}
export function position(s,d){
  if(d.mode==='return'||d.mode==='standby')return d.xy
  if(d.mode==='out'||d.mode==='work')return bezier(d.path.a,d.path.c,d.path.b,d.t)
  return truckPosition(s)
}
function recall(s,d){
  d.xy=position(s,d)
  d.mode='return'
}
// Recompute a short lead along the road every tick. Close to the truck,
// match the roof itself, never jump to a future point to complete landing.
export function recoveryTarget(s,d,p){
  if(s.service)return serviceBay
  const truck=truckPosition(s)
  const gap=distance(d.xy,truck)*METERS
  if(gap<30)return truck
  const eta=(gap-30)/airSpeed(d.xy,truck,p,d.i===0)
  const lead=Math.min(40,eta*.85)*s.truckSpeed/3.6
  return onRoad(advanceOnRoad(s.x,lead))
}
function flyHome(s,d,dt,p){
  const truck=s.service?serviceBay:truckPosition(s),target=recoveryTarget(s,d,p)
  const gap=distance(d.xy,truck)*METERS
  d.speed=airSpeed(d.xy,target,p,d.i===0)
  const budget=d.speed*dt*CLOCK
  if(gap>budget){
    const delta=distance(d.xy,target)*METERS
    const step=Math.min(delta,budget)
    d.travel+=step
    if(delta)d.xy=pointAt(d.xy,target,step/delta)
    return
  }
  d.travel+=gap
  d.xy=truck;d.t=0;d.age=0
  if(s.service&&!parked(s)){
    d.mode='standby';d.speed=0
    note(s,`U-0${d.i+1} 先抵达竹岐服务区，等待货车进场`)
  }else{
    d.mode='land';d.speed=s.truckSpeed/3.6
    note(s,`U-0${d.i+1} `+(s.service?'抵达服务区，正在降落':'已追上 T-01，正在同步降落'))
  }
}
function advance(s,d,dt,p){
  if(d.mode==='aboard')return
  d.age+=dt
  if(d.mode==='rise'){
    d.alt=Math.min(1,d.age/1.15)
    d.speed=s.truckSpeed/3.6
    if(d.alt===1){
      d.path=flightPath(truckPosition(s),d.i,p)
      d.mode='out'
    }
  }else if(d.mode==='out'){
    flyOut(d,dt,p)
    if(d.t>=1){
      d.mode='work';d.age=0;d.speed=0
      note(s,d.i?`U-0${d.i+1} 到达${stops[d.i-1].name}，正在投送物资`:'U-01 抵达目标路段，开始扫描车流')
    }
  }else if(d.mode==='return'){
    flyHome(s,d,dt,p)
  }else if(d.mode==='standby'){
    if(parked(s)){d.mode='land';d.age=0}
  }else if(d.mode==='work'&&d.age>=(d.i?1.4:2.5)){
    d.done=true;recall(s,d)
    if(!d.i){
      s.confirmed=level(p.flow)===2
      if(s.confirmed&&!s.service)phase(s,'release',2,`巡查确认拥堵，车速约 ${speedFor(p.flow)} km/h，准备分送物资`)
      else phase(s,'clear',2,'取消空运，巡查机前往竹岐服务区')
    }else note(s,`${stops[d.i-1].name} 物资已送达，U-0${d.i+1} 返航`)
  }else if(d.mode==='land'){
    d.speed=s.truckSpeed/3.6
    d.alt=Math.max(0,d.alt-dt)
    if(!d.alt){d.mode='aboard';d.speed=0;note(s,`U-0${d.i+1} 已回收至车顶`)}
  }
}
function end(s,msg){
  phase(s,'end',4,msg)
  s.running=false
}
// Traffic alone determines mainline speed. Once the slow queue clears,
// change the recovery site instead of forcing the truck to pace a drone.
function drive(s,dt,p,airborne){
  const {begin,end}=trafficZone(p)
  const seconds=dt*CLOCK
  if(parked(s))return
  if(airborne&&!s.service&&(level(p.flow)!==2||s.x>=end)){
    s.service=true
    for(const d of s.drones)if(d.mode==='land')recall(s,d)
    note(s,'T-01 随车流恢复行驶，机组前往竹岐服务区会合')
  }
  const old=s.truckSpeed
  if(s.lane>0||s.service&&s.x>=serviceEntry){
    const left=laneLength-s.lane
    // Deceleration and parking occur on the service lane only.
    const target=Math.min(left>100?30:12,Math.sqrt(2*1.2*left)*3.6)
    s.truckSpeed+=clamp(target-old,-seconds*5.4,seconds*3.6)
    s.lane=Math.min(laneLength,s.lane+(old+s.truckSpeed)*seconds/7.2)
    if(parked(s)){
      s.truckSpeed=0
      note(s,'T-01 已在竹岐服务区停妥，等待机组回收')
    }
    return
  }
  const queueSpeed=speedFor(p.flow)
  const approach=clamp((begin-s.x)/16,0,1)
  const leaving=clamp((s.x-end)/28,0,1)
  const target=Math.min(72,queueSpeed+(72-queueSpeed)*Math.max(approach,leaving))
  s.truckSpeed+=clamp(target-old,-seconds*6,seconds*3.6)
  const meters=(old+s.truckSpeed)*seconds/7.2
  if(s.service&&mileage(s.x)+meters>=mileage(serviceEntry)){
    s.lane=Math.max(0,mileage(s.x)+meters-mileage(serviceEntry))
    s.x=serviceEntry
    note(s,'T-01 驶离 G70 主线，进入竹岐服务区减速车道')
  }else s.x=advanceOnRoad(s.x,meters)
}
export function tick(s,dt,p){
  if(!s.running)return
  s.time+=dt*CLOCK;s.elapsed+=dt
  const jam=level(p.flow)===2
  const grounded=()=>s.drones.every(d=>d.mode==='aboard')
  drive(s,dt,p,!grounded())
  if(s.phase==='drive'){
    if(jam&&s.x>=trafficZone(p).begin&&s.x<p.point&&s.truckSpeed<=18){
      phase(s,'detect',1,'前方车流密集，T-01 减速跟车，准备空中巡查')
    }else if(s.x>=Math.max(785,p.point+46)){
      end(s,'货车已通过目标路段，本轮由公路运输完成')
    }
    return
  }
  if(!grounded()&&p.wind>=limit&&!['abort','recover','clear'].includes(s.phase)){
    phase(s,'abort',4,'风速达到演示阈值，暂停投送，召回在空无人机')
    for(const d of s.drones)if(['rise','out','work'].includes(d.mode))recall(s,d)
  }
  for(const d of s.drones)advance(s,d,dt,p)
  if(s.phase==='detect'||s.phase==='release'){
    const scout=s.phase==='detect'
    if(!jam&&scout){
      phase(s,'drive',0,'拥堵解除，货车恢复行驶')
    }else if(scout&&s.x>=p.point){
      phase(s,'drive',0,'货车已通过监测点，本轮不再派出巡查机')
    }else if(!scout&&(s.service||!jam||s.x>trafficZone(p).end)){
      if(grounded())end(s,'货车已离开拥堵区，剩余任务转由公路运输')
      else phase(s,'clear',4,'取消待发任务，巡查机前往竹岐服务区')
    }else if(s.elapsed>=1.1&&p.wind<limit&&s.truckSpeed<=18&&(p.auto||s.manual)){
      if(scout){
        phase(s,'scout',2,'U-01 从车顶起飞，前往拥堵路段巡查')
        takeoff(s,s.drones[0])
      }else{
        phase(s,'deliver',3,s.drones.slice(1).some(d=>d.done)?'继续投送剩余物资':s.drones[0].mode==='aboard'?'双机分送物资，货车继续跟车':'双机分送物资，U-01 同步返航')
        for(const d of s.drones.slice(1))if(!d.done)takeoff(s,d)
      }
    }
  }else if(s.phase==='deliver'&&s.drones.slice(1).every(d=>d.done)){
    phase(s,'recover',4,'两处物资均已送达，等待机队回收')
  }else if(grounded()){
    if(s.phase==='recover')end(s,'配送完成，三架无人机均已回收'+(parked(s)?' · 竹岐服务区':''))
    if(s.phase==='clear')end(s,'巡查完成，机组已回收，转由公路运输')
    if(s.phase==='abort'){
      if(s.drones.slice(1).every(d=>d.done))end(s,'配送完成，三架无人机均已回收')
      else if(!jam||s.x>=(s.confirmed?trafficZone(p).end:p.point))end(s,'机队已回收，剩余任务转由公路运输')
      else phase(s,s.confirmed?'release':'detect',s.confirmed?3:1,'机队已回收，等待重新放飞')
    }
  }
}
export const modeLabel=(d,s)=>({
  aboard:d.done?'已回收':'待命',rise:'起飞中',out:d.i?'配送中':'巡查中',work:d.i?'投送中':'扫描中',return:s?.service?'返航中':'追车中',standby:'待会合',land:'降落中'
})[d.mode]
export const truckLabel=s=>s.phase==='ready'?'就绪':s.phase==='end'?'已完成':parked(s)?'已停妥':s.lane?'进场中':s.truckSpeed<=18?'跟车中':s.truckSpeed===72?'巡航中':s.truckSpeed<60?'跟车中':'行驶中'
export function snapshot(s,p){
  return {...s,drones:s.drones.map(d=>({...d})),logs:[...s.logs],hold:waitingWind(s,p),pending:needRelease(s,p)}
}

