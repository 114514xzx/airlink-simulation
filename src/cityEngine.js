import {clamp,note,windVec} from './engine.js'
import {hub,metres,scaleAt,mix,sites,entry,recommend,traffic,mapData,heading} from './cityNetwork.js'
import {livePressure,recordRoof} from './windPressure.js'

export const zone=580
// Simulated seconds per second at 1×. Physical speeds and predictions
// stay in simulation time regardless of the playback rate.
export const cityPace={cruise:18,handoff:4,climb:1.5}
// Cab faces right at zero heading. The XFlow slot order is front, +Z, -Z.
export const roofPads=[[3,0],[-22,-6.6],[-22,6.6]]
export const phases={idle:'站内待命',incoming:'提前接车',landing:'同步降落',aboard:'随车待命',out:'载货进站',charge:'驻站充电',home:'送货入户',back:'返回驿站'}
const fleet=(prefix,start,xy,mode='idle')=>[0,1,2].map(slot=>({
  id:prefix+'-'+String(start+slot).padStart(2,'0'),slot,xy,mode,energy:100,alt:0,travel:0
}))
const airspeed=(a,b,p)=>{
  const wind=windVec(p),k=1/(Math.hypot(b[0]-a[0],b[1]-a[1])||1)
  return Math.max(6,p.air+((b[0]-a[0])*wind[0]+(b[1]-a[1])*wind[1])*k)
}
export function onWater(q){
  return mapData.features.water.some(polygon=>{
    let inside=false
    for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
      const [x,y]=polygon[i],[u,v]=polygon[j]
      if((y>q[1])!==(v>q[1])&&q[0]<(u-x)*(q[1]-y)/(v-y)+x)inside=!inside
    }
    return inside
  })
}
function orders(xy,seed,count){
  // Synthetic addresses in the service district, not real household data.
  const homes=[]
  for(let i=0;i<count;i++){
    for(let j=0;j<90;j++){
      const a=seed+Math.PI*2*i/count+j*.25,r=(325+180*Math.abs(Math.sin(a*7+seed)))/scaleAt(xy[1])
      const pos=[xy[0]+Math.cos(a)*r,xy[1]+Math.sin(a)*r]
      if(!onWater(pos)&&homes.every(h=>metres(h.xy,pos)>150)){
        homes.push({xy:pos,done:false})
        break
      }
    }
  }
  // A small island or an uncharted service area may lack three usable addresses.
  return homes
}
export function city(p,locations=sites,g=recommend(locations,p),seed=Math.random()*6){
  const stations=locations.map(({name,xy},i)=>({
    id:i,name,xy,gate:entry(g,xy,p.range),homes:orders(xy,seed+i*1.74,3),
    spares:fleet('S',3*i+1,xy),landed:false,received:false,signed:0
  })).sort((a,b)=>a.gate-b.gate)
  const center=p.center||hub.xy,truck=g.at(0)
  const roof=fleet('U',1,truck,'aboard')
  const s={g,center,seed,stations,roof,roofPressure:[],x:0,truck,velocity:0,time:0,logs:[],note:'',running:false,phase:'ready',nextForecast:0}
  refreshPressure(s,p)
  const incomplete=stations.find(st=>st.homes.length<3)
  if(g.issue)return {...s,issue:g.issue}
  if(incomplete)throw Error(incomplete.name+'周围陆地不足，无法生成三户模拟订单')
  if(stations.some(st=>!Number.isFinite(st.gate)))throw Error('存在不可达驿站')
  predict(s,p)
  return s
}
// A draft survives an infeasible route. Never display or dispatch on a stale
// route while the station list, road coverage or launch range is being edited.
export function planCity(p,locations=sites,seed=Math.random()*6){
  try{return city(p,locations,undefined,seed)}
  catch(error){
    return draftCity(p,locations,seed,error.message)
  }
}
export function draftCity(p,locations,seed,issue='布设完成后，按腾讯实际道路生成回场环线'){
  const empty={issue,source:'待规划',path:[],length:0,at:()=>p.center||hub.xy}
  return city(p,locations,empty,seed)
}
export function depart(s){
  if(s.issue)return
  s.running=true
  s.phase='drive'
  note(s,s.g.stationary?'全部驿站在射程内 · 货车留在中心放飞':'T-01 已出发 · '+s.stations.length+' 站货物已装车')
  for(const st of s.stations)if(st.gate===0)preflight(s,st)
}
function advance(g,x,v,t,p,dt){
  if(x>=g.length)return [g.length,0]
  const target=traffic(g.edgeAt(x),p,t,x)/3.6
  const next=v+clamp(target-v,-2*dt,1.45*dt)
  const m=Math.min(g.length,x+(v+next)*.5*dt)
  return [m,m===g.length?0:next]
}
// Roll the same acceleration/road model forward from the measured state.
// The path stays on the selected roads. Only the aircraft pursues the truck.
export function predict(s,p){
  if(s.issue)return
  let x=s.x,v=s.velocity
  const forecast=[{x,xy:s.truck}]
  const pending=s.stations.filter(st=>!st.landed&&st.spares[0].mode!=='landing')
  s.nextForecast=s.time+1
  if(!pending.length)return
  const hold=s.stations.find(st=>!st.cargos)?.gate??s.g.length
  const horizon=Math.ceil(p.range/Math.max(6,p.air-p.wind))+90
  for(let t=1;t<=horizon;t++){
    ;[x,v]=advance(s.g,x,v,s.time+t-1,p,1)
    forecast.push({x,xy:s.g.at(x)})
  }
  for(const st of pending){
    const d=st.spares[0]
    const gate=st.cargos?0:forecast.findIndex(q=>q.x>=st.gate)
    const active=d.mode==='incoming'
    st.prediction=null
    if(gate<0&&!active)continue
    const first=st.cargos?1:gate<0?horizon:Math.min(gate+10,horizon)
    for(let t=first;t<=horizon;t++){
      const {xy,x}=st.cargos&&forecast[t].x>hold?{xy:s.g.at(hold),x:hold}:forecast[t]
      const eta=metres(d.xy,xy)/airspeed(d.xy,xy,p)
      if(eta<=t||t===horizon){
        st.prediction={xy,x,seconds:t,eta,at:s.time+t,lead:t-eta}
        if(active)for(const drone of st.spares)drone.aim=xy
        break
      }
    }
  }
}
function fly(d,to,p,dt,pace=Infinity){
  const dist=metres(d.xy,to)
  const step=Math.min(dist,dt*airspeed(d.xy,to,p),pace*dt)
  d.aim=to
  d.xy=step>=dist?to:mix(d.xy,to,step/dist)
  d.travel+=step
  d.energy=Math.max(0,d.energy-dt*.063-step*.003)
  d.alt=Math.min(1,d.alt+dt/5)
  return step>=dist
}
// All three aircraft share a formation centre until they split at the station.
// Air motion is horizontal, with +x east and +y south in metres per second.
export function windSample(p,velocity,elapsed){
  const [u,v]=windVec(p)
  const relative=Math.hypot(u-velocity[0],v-velocity[1])
  return {elapsed,wind:p.wind,dir:p.dir,relative,pressure:.5*1.225*relative**2}
}
export const launchWindow=36
export const climbSeconds=5
export function refreshPressure(s,p){
  recordRoof(s,p,heading(s.g,s.x),true)
}
function dispatch(s,st,p){
  const angle=heading(s.g,s.x)
  recordRoof(s,p,angle,true)
  st.velocity=[Math.cos(angle)*s.velocity,Math.sin(angle)*s.velocity]
  st.cargos=s.roof
  s.roof=[null,null,null]
  for(const d of st.cargos)Object.assign(d,{mode:'out',xy:s.truck,aim:st.xy,launch:s.truck,alt:0,started:s.time})
  st.dispatch=s.time;st.launch=s.truck
  st.lift=[livePressure(p,s.velocity,angle,0)]
  s.launchChart={name:st.name,start:s.time,ids:st.cargos.map(d=>d.id),samples:[windSample(p,st.velocity,0)]}
  s.nextForecast=0
  note(s,'车载三机携 3 件飞往'+st.name+'站 · 距站 '+Math.round(metres(s.truck,st.xy))+' m')
}
function preflight(s,st){
  const aim=st.prediction?.xy||s.truck
  for(const drone of st.spares)Object.assign(drone,{mode:'incoming',aim,started:s.time})
  st.preflight=s.time
  note(s,st.name+'站 · 三机提前起飞'+(st.prediction?'，预计 '+st.prediction.seconds+' 秒后会合':''))
}
function swap(s,st,p,dt){
  const group=st.spares,d=group[0]
  if(d.mode==='idle'&&st.prediction&&st.prediction.lead<=14)preflight(s,st)
  if(!st.cargos&&s.roof.every(Boolean)&&metres(s.truck,st.xy)<=p.range+1e-7){
    dispatch(s,st,p)
  }
  if(d.mode==='incoming'){
    const q=st.prediction,target=q?.xy||s.truck
    const pace=metres(d.xy,target)/Math.max(.1,(q?.at||0)-s.time)
    for(const drone of group)fly(drone,target,p,dt,Math.max(4,pace))
    if(st.cargos&&group.every(drone=>metres(drone.xy,s.truck)<5)){
      for(const drone of group)Object.assign(drone,{mode:'landing',alt:1,xy:s.truck,aim:null})
      note(s,st.name+'站 · 三机对准 T-01，同步降落')
    }
  }else if(d.mode==='landing'){
    for(const drone of group){
      drone.xy=s.truck;drone.alt=Math.max(0,drone.alt-dt/12)
    }
    if(group.every(drone=>!drone.alt)){
      st.landed=true;st.dock=s.time
      for(const drone of group)drone.mode='aboard'
      s.roof=[...group]
      note(s,st.name+'站 · 三架接替机全部就位')
    }
  }
}
function outbound(s,st,p,dt){
  const age=s.time-st.dispatch
  if(age<=0)return
  const d=st.cargos[0],target=st.xy
  // Leave the roof at truck speed. Blend to the commanded flight velocity
  // over the climb, using the same displacement for telemetry and movement.
  const speed=airspeed(d.xy,target,p),dist=metres(d.xy,target)
  const ratio=clamp(age/climbSeconds,0,1)
  const metresPerUnit=scaleAt(d.xy[1])
  const velocity=target.map((v,i)=>st.velocity[i]*(1-ratio)+(v-d.xy[i])*metresPerUnit/(dist||1)*speed*ratio)
  const arrived=dist<=speed*dt&&ratio===1
  const xy=arrived?target:d.xy.map((v,i)=>v+velocity[i]*dt/metresPerUnit)
  const step=metres(d.xy,xy)
  for(const drone of st.cargos){
    drone.xy=xy;drone.travel+=step;drone.alt=ratio
    drone.energy=Math.max(0,drone.energy-dt*.063-step*.003)
    if(arrived)Object.assign(drone,{mode:'charge',alt:0,aim:null})
  }
  const chart=s.launchChart
  // Use the outgoing formation's own ground velocity after release.
  // Store only its roof-clearance phase, independently for each station.
  const prior=st.lift.at(-1).t
  if(prior<climbSeconds&&(age-prior>=.1||age>=climbSeconds)){
    st.lift.push(livePressure(p,s.velocity,heading(s.g,s.x),Math.min(age,climbSeconds),{velocity,rise:4*ratio}))
  }
  if(chart&&chart.start===st.dispatch&&age<=launchWindow&&!arrived){
    if(age-chart.samples.at(-1).elapsed>=.25)chart.samples.push(windSample(p,velocity,age))
  }
  if(arrived){
    st.received=true;st.arrive=s.time;st.ready=s.time+25
    note(s,st.name+'站收到 3 件 · 三机留站补电')
  }
}
function relay(s,st,p,dt){
  if(!st.cargos)return
  if(!st.received)return outbound(s,st,p,dt)
  for(const d of st.cargos){
    const order=st.homes[d.slot]
    if(d.mode==='charge'){
      d.energy=Math.min(100,d.energy+dt*.17)
      if(!order.done&&s.time>=st.ready&&d.energy>=96){
        d.mode='home';d.aim=order.xy
        if(!st.relayStart){
          st.relayStart=s.time
          note(s,st.name+'站 · 三架驻站机开始分户配送')
        }
      }
    }else if(d.mode==='home'&&fly(d,order.xy,p,dt)){
      order.done=true;order.at=s.time;st.signed++
      d.mode='back';d.aim=st.xy
      note(s,st.name+'站 · '+st.signed+'/'+st.homes.length+' 户签收，'+d.id+' 返站')
    }else if(d.mode==='back'&&fly(d,st.xy,p,dt)){
      d.mode='charge';d.aim=null;d.alt=0
      if(delivered(st))note(s,st.name+'站全部送达 · 三机已返站充电')
    }
  }
}
export function stepCity(s,p,seconds){
  while(s.running&&seconds>1e-8){
    const dt=Math.min(.25,seconds)
    seconds-=dt
    if(s.time>=s.nextForecast)predict(s,p)
    s.time+=dt
    if(s.x<s.g.length){
      const [next,v]=advance(s.g,s.x,s.velocity,s.time,p,dt)
      // Never pass an overlapping service zone while all bays are vacant.
      // Hold on the current road until the previous group is secured.
      const pending=s.stations.find(st=>!st.cargos)
      s.x=pending?Math.min(next,Math.max(s.x,pending.gate)):next
      s.velocity=s.x<next&&(!s.roof[0]||pending?.gate===0)?0:v
      s.truck=s.g.at(s.x)
      if(s.x===s.g.length)note(s,'T-01 已返回集运中心')
    }
    recordRoof(s,p,heading(s.g,s.x))
    for(const d of s.roof)if(d)d.xy=s.truck
    for(const st of s.stations){
      if(!st.landed)swap(s,st,p,dt)
      relay(s,st,p,dt)
    }
    if(s.launchChart&&s.time-s.launchChart.start>launchWindow)s.launchChart=null
    if(s.x===s.g.length&&s.stations.every(t=>t.landed&&delivered(t))){
      s.phase='end';s.running=false
      note(s,s.g.stationary?'中心放飞完成 · 全部住户已签收':'全程完成 · 货车已回场，全部住户已签收')
    }
  }
}
export function delivered(st){
  return !!st.cargos&&st.signed===st.homes.length&&st.cargos.every(d=>d.mode==='charge')
}
export function status(st){
  if(!st.landed&&st.spares[0].mode==='landing')return '同步降落'
  if(!st.cargos)return st.spares[0].mode==='incoming'?'提前接车':'待配送'
  if(!st.received)return '载货进站'
  if(delivered(st))return '已送达'
  if(st.cargos.some(d=>d.mode==='home'))return phases.home
  if(st.cargos.some(d=>d.mode==='back'))return phases.back
  return phases.charge
}
export function activeFlights(s){
  // A landed group can subsequently become another station's outbound group.
  return s.stations.flatMap(st=>[
    ...(!st.landed?st.spares:[]),...(st.cargos||[])
  ].filter(d=>['incoming','landing','out','home','back'].includes(d.mode)))
}
const copy=d=>d&&{...d}
export function snapshotCity(s){
  return {...s,roofPressure:s.roofPressure.slice(),stations:s.stations.map(st=>({...st,lift:st.lift?.slice(),spares:st.spares.map(copy),cargos:st.cargos?.map(copy),
    homes:st.homes.map(copy)})),roof:s.roof.map(copy),logs:[...s.logs],
    launchChart:s.launchChart&&{...s.launchChart,samples:[...s.launchChart.samples]}}
}
