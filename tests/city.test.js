import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {sites,defaultsCity as p,recommend,hub,metres,entry,roadPieces,roadColors,snapMileage,traffic,heading,viaPoints,driveCircuit,drivingLegs,fromTencent,tencentRoute} from '../src/cityNetwork.js'
import {depart,city,planCity,stepCity,windSample,predict,zone,activeFlights,onWater} from '../src/cityEngine.js'
import {localPoint} from '../src/trip.js'
import {cityCameraTarget} from '../src/camera.js'

test('city camera stays with the truck through doorstep deliveries, returns and overlapping handoffs',()=>{
  const settings={...p,range:1800,flow:250,wind:8,dir:90,air:14,cruise:55}
  const s=city(settings)
  const frame=state=>cityCameraTarget(state,980,610)
  const cruise=frame(s).z
  const seen=new Set()
  depart(s)
  for(let i=0;i<5000&&s.running;i++){
    stepCity(s,settings,1)
    const target=frame(s)
    assert.deepEqual(target.xy,s.truck)
    const flights=activeFlights(s)
    assert.equal(new Set(flights.map(d=>d.id)).size,flights.length)
    const lastMile=flights.filter(d=>['home','back'].includes(d.mode))
    if(lastMile.length){
      for(const d of lastMile)seen.add(d.mode)
      const withoutRelay={...s,stations:s.stations.filter(st=>!st.cargos?.some(d=>lastMile.includes(d)))}
      assert.deepEqual(target,frame(withoutRelay))
      if(!s.stations.some(st=>!st.landed&&(st.cargos||st.spares[0].mode==='incoming'))){
        assert.equal(target.z,cruise)
        seen.add('cruise')
      }else seen.add('overlap')
    }
    if(flights.some(d=>d.mode==='landing')&&target.z>cruise)seen.add('zoom')
  }
  assert.deepEqual(seen,new Set(['home','back','overlap','cruise','zoom']))
})

test('ordinary-road route is a connected circuit computed from coverage, road weights and enabled districts',()=>{
  const g=recommend(sites,p)
  assert.deepEqual(g.at(0),hub.xy)
  assert.deepEqual(g.at(g.length),hub.xy)
  for(const [i,e] of g.path.entries()){
    assert.ok(['primary','secondary','tertiary'].includes(e.kind))
    assert.ok(e.len>0)
    if(i)assert.deepEqual(g.path[i-1].b,e.a)
  }
  for(const st of sites){
    const gate=entry(g,st.xy,p.range)
    assert.ok(gate>0&&gate<g.length)
    assert.ok(metres(g.at(gate),st.xy)<=p.range)
    assert.ok(metres(g.at(gate-1),st.xy)>p.range)
  }
  assert.notEqual(g.length,recommend(sites,{...p,flow:1700}).length)
  assert.ok(g.length>recommend(sites,{...p,range:1500}).length)
  assert.ok(g.length>recommend(sites.slice(1),p).length)
  assert.throws(()=>recommend([...sites,{xy:[1180,840]}],p),/可达范围/)
})

test('a user-defined layout off the old circuit drives the road search without moving sites',()=>{
  const custom=[{name:'西北',xy:[1160,884]},{name:'东南',xy:[1594,1100]},{name:'东北',xy:[1590,910]}]
  const original=structuredClone(custom)
  const old=recommend(sites,p)
  assert.ok(custom.every(st=>entry(old,st.xy,p.range)===Infinity))
  const s=planCity(p,custom,1)
  assert.ok(!s.issue)
  assert.deepEqual(s.g.at(0),hub.xy)
  assert.deepEqual(s.g.at(s.g.length),hub.xy)
  assert.equal(s.g.length,recommend([...custom].reverse(),p).length)
  assert.ok(s.stations.every(st=>st.xy===custom[st.id].xy&&Number.isFinite(st.gate)))
  depart(s);stepCity(s,p,12000)
  assert.equal(s.phase,'end')
  assert.ok(s.stations.every(st=>st.signed===3&&metres(st.launch,st.xy)<=p.range+1e-7))
  assert.deepEqual(custom,original)
})

test('empty and uncovered drafts cannot depart and recover without losing the coordinates',()=>{
  const custom=[{name:'北坡',xy:[1180,840]}]
  for(const stations of [[],custom]){
    const s=planCity(p,stations,1)
    assert.ok(s.issue)
    assert.equal(s.g.path.length,0)
    assert.deepEqual(s.stations.map(({name,xy})=>({name,xy})),stations)
    depart(s);stepCity(s,p,100)
    assert.equal(s.phase,'ready')
    assert.equal(s.time,0)
  }
  assert.match(planCity(p,custom).issue,/北坡.*距路/)
  assert.ok(!planCity({...p,range:5000},custom).issue)
})

test('near-centre and overlapping stations receive different trios, even at the same gate',()=>{
  const custom=[0,1,2].map(i=>({name:'社区'+i,xy:[hub.xy[0]+i*2,hub.xy[1]]}))
  const s=planCity(p,custom,1)
  assert.equal(s.g.length,0)
  assert.ok(s.stations.every(st=>st.gate===0))
  depart(s);stepCity(s,p,1500)
  assert.equal(s.phase,'end')
  for(const [i,st] of s.stations.entries()){
    assert.ok(st.preflight<st.dispatch&&st.dispatch<st.dock)
    if(i)assert.ok(st.dispatch>=s.stations[i-1].dock)
    assert.equal(st.signed,3)
    assert.deepEqual(st.launch,hub.xy)
  }
})

test('large user layouts cover more than 32 stations without a fixed station mask',()=>{
  const custom=Array.from({length:35},(_,i)=>{
    const [x,y]=sites[i%sites.length].xy
    return {name:'支站'+i,xy:[x+i*.25,y-i*.1]}
  })
  const s=planCity(p,custom,1)
  assert.ok(!s.issue)
  assert.ok(s.stations.every(st=>Number.isFinite(st.gate)))
  depart(s);stepCity(s,p,15000)
  assert.equal(s.phase,'end')
  assert.deepEqual(s.truck,hub.xy)
  assert.ok(s.stations.every(st=>st.signed===3&&st.landed))
  assert.equal(new Set([...s.roof,...s.stations.flatMap(st=>st.cargos)]).size,108)
})

test('dispatch happens at measured range, after preflight, followed by physical landing and on-site charging',()=>{
  const s=city(p)
  depart(s)
  const st=s.stations[0]
  while(!st.cargos&&s.time<600)stepCity(s,p,.25)
  assert.ok(st.preflight<st.dispatch)
  assert.ok(metres(st.launch,st.xy)<=p.range)
  assert.ok(metres(st.launch,st.xy)>p.range-4)
  assert.deepEqual(st.cargos.map(d=>d.id),['U-01','U-02','U-03'])
  assert.ok(st.cargos.every(d=>d.mode==='out'&&d.started===st.dispatch&&d.aim===st.xy))
  assert.ok(st.spares.every(d=>d.started===st.preflight&&d.mode==='incoming'))
  assert.deepEqual(s.roof,[null,null,null])
  assert.equal(st.landed,false)
  while(!st.landed&&s.time<700){
    stepCity(s,p,.25)
    if(st.spares[0].mode==='landing')assert.ok(st.spares.every(d=>d.mode==='landing'&&d.xy===s.truck))
  }
  assert.deepEqual(s.roof,st.spares)
  assert.ok(st.dock>st.dispatch)
  while(!st.received&&s.time<800)stepCity(s,p,.25)
  assert.equal(st.cargos[0].mode,'charge')
  const charge=st.cargos[0].energy
  stepCity(s,p,10)
  assert.ok(st.cargos[0].energy>charge)
  assert.deepEqual(st.cargos[0].xy,st.xy)
  assert.equal(st.signed,0)
})

test('live traffic changes interception time and point without moving the truck off the chosen road',()=>{
  const s=city(p)
  depart(s)
  while(!s.stations[0].preflight&&s.time<500)stepCity(s,p,.25)
  stepCity(s,p,9)
  const st=s.stations[0],origin=s.truck,path=s.g
  assert.equal(st.spares[0].mode,'incoming')
  predict(s,{...p,flow:350})
  const fast=st.prediction
  const congested={...p,flow:2300,cruise:24}
  predict(s,congested)
  assert.ok(st.prediction.seconds>fast.seconds)
  assert.ok(metres(st.prediction.xy,fast.xy)>15)
  assert.equal(origin,s.truck)
  for(let i=0;i<1800&&!st.landed;i++){
    stepCity(s,congested,.5)
    assert.deepEqual(s.truck,path.at(s.x))
  }
  assert.ok(st.landed)
  s.running=false
  const x=s.x,t=s.time
  stepCity(s,p,100)
  assert.equal(s.x,x);assert.equal(s.time,t)
})

test('closed loop conserves fifteen airframes, each package is signed once and aircraft stay at stations',()=>{
  for(const [range,flow,wind,dir,air,cruise] of [[1200,1100,2.5,135,17,42],[1100,2250,8,270,14,25],[1800,250,8,90,14,55],[1400,1900,0,45,22,50]]){
    const settings={...p,range,flow,wind,dir,air,cruise}
    const s=city(settings)
    depart(s)
    stepCity(s,settings,22000)
    assert.equal(s.phase,'end')
    assert.equal(s.running,false)
    assert.equal(s.x,s.g.length)
    assert.deepEqual(s.truck,hub.xy)
    assert.equal(activeFlights(s).length,0)
    const aircraft=[...s.roof,...s.stations.flatMap(st=>st.cargos)]
    assert.equal(new Set(aircraft.map(d=>d.id)).size,15)
    assert.ok(aircraft.every(d=>d.energy>0&&d.energy<=100))
    for(const t of s.stations){
      assert.ok(t.preflight<t.dispatch&&t.dispatch<t.dock)
      assert.ok(t.received&&t.landed)
      assert.equal(t.cargos.length,3)
      assert.ok(t.cargos.every(d=>d.mode==='charge'&&d.xy===t.xy))
      assert.equal(t.signed,t.homes.length)
      assert.ok(t.homes.every(h=>h.done&&h.at>t.arrive&&metres(h.xy,t.xy)<=zone&&!onWater(h.xy)))
    }
    assert.equal(s.logs.filter(l=>l.msg.includes('户签收，')).length,12)
  }
})

test('nearby launch gates hold the truck on route until all three replacements can depart together',()=>{
  const g=recommend(sites,p)
  const s=city(p,[sites[0],{name:'临近站',xy:[1263.92,908.79]}],g,2)
  const [a,b]=s.stations
  assert.ok(b.gate-a.gate<55&&metres(a.xy,b.xy)>1200)
  depart(s)
  let held=false
  while(s.running&&s.time<3000){
    const x=s.x
    stepCity(s,p,.5)
    assert.ok(s.x>=x)
    if(s.x===b.gate&&!a.landed&&s.velocity===0)held=true
    assert.ok([0,3].includes(s.roof.filter(Boolean).length))
  }
  assert.ok(held)
  assert.ok(b.dispatch>=a.dock)
  assert.deepEqual(b.cargos,a.spares)
  assert.deepEqual(s.roof,b.spares)
  assert.equal(s.phase,'end')
})

test('mileage splits one edge at the truck and each restriction, including overlapping caps',()=>{
  const g=recommend(sites,p),e=g.path.find(e=>e.len>70),a=e.m
  const local={...p,flow:200,jams:[{from:a+20,to:a+45,speed:18},{from:a+30,to:a+55,speed:7}]}
  const pieces=roadPieces(g,a+10,local,0).filter(part=>g.path[part.i]===e)
  assert.deepEqual(pieces.map(part=>part.color),[0,1,2,3,3,1].map(i=>roadColors[i]))
  assert.equal(traffic(e,local,0,a+30),7)
  assert.ok(traffic(e,local,0,a+55)>26)
  assert.ok(metres(g.at(snapMileage(g,g.at(a+21),0)),g.at(a+21))<.1)
  assert.ok(g.path.some(e=>Math.abs(heading(g,e.m)-heading(g,0))>.5))
  assert.ok(roadPieces(g,g.length,local,0).every(part=>part.color===roadColors[0]))
})

test('custom congestion delays intercept and changes truck motion on the same circuit',()=>{
  const s=city(p);depart(s)
  while(!s.stations[0].preflight&&s.time<500)stepCity(s,p,.25)
  const st=s.stations[0],fast=st.prediction
  const jam={...p,jams:[{from:s.x,to:s.x+125,speed:6}]}
  predict(s,jam)
  assert.ok(st.prediction.at>fast.at)
  stepCity(s,jam,10)
  assert.ok(Math.abs(s.velocity*3.6-6)<.01)
  stepCity(s,jam,5000)
  assert.equal(s.phase,'end')
})

test('launch telemetry is derived from ground velocity and wind and expires after takeoff',()=>{
  const wind={...p,wind:5,dir:270}
  assert.ok(Math.abs(windSample(wind,[15,0],0).pressure-61.25)<1e-8)
  const s=city(p);depart(s)
  while(!s.stations[0].preflight&&s.time<500)stepCity(s,p,.25)
  assert.ok(!s.launchChart)
  while(!s.stations[0].dispatch&&s.time<600)stepCity(s,p,.25)
  const initial=s.launchChart.samples[0]
  assert.equal(initial.elapsed,0)
  stepCity(s,p,7)
  const samples=s.launchChart.samples
  assert.ok(samples.length>20&&samples.at(-1).relative>initial.relative)
  stepCity(s,wind,1)
  assert.equal(samples.at(-1).wind,5)
  assert.notEqual(samples.at(-1).pressure,samples.at(-5).pressure)
  stepCity(s,p,30)
  assert.equal(s.launchChart,null)
})

test('Tencent coordinates round trip and returned driving path must cover all stations and return to the configured centre',()=>{
  const g=recommend(sites,p)
  const via=viaPoints(sites,p)
  assert.equal(via.length,sites.length)
  assert.ok(metres(hub.xy,fromTencent(localPoint(hub.xy)))<.1)
  const line=[...g.path.map(e=>e.a),hub.xy].map(q=>{const {lat,lng}=localPoint(q);return [lng,lat]})
  const qq=tencentRoute({line,speeds:[{start:0,end:3,speed:23}]},sites,p)
  assert.equal(qq.path[0].kph,23)
  assert.equal(qq.source,'腾讯驾车')
  assert.ok(Math.abs(qq.length-g.length)<1)
  assert.throws(()=>tencentRoute({line:line.slice(0,5)},sites,p))
  assert.throws(()=>tencentRoute({line:[line[0],[120,27],line[0]]},sites,p))
  assert.throws(()=>tencentRoute({line:[line[0],line[1],line[0]]},sites,p),/未覆盖/)
  const s=city(p,sites,qq);depart(s);stepCity(s,p,12000)
  assert.equal(s.phase,'end')
})

test('stations beyond the tiles can request a checked driving circuit without an old local route',()=>{
  const far=[{name:'城东',xy:[1710,1070]}]
  const draft=planCity(p,far)
  assert.ok(draft.issue)
  const via=viaPoints(far,p)
  assert.equal(via.length,1)
  assert.ok(metres(fromTencent(via[0]),far[0].xy)<p.range)
  const path=recommend(far,{...p,range:1800}).path.map(e=>e.a)
  const i=path.findIndex(q=>q[0]===1632)
  assert.ok(i>0)
  const line=()=>[...path,hub.xy].map(q=>{
    const {lat,lng}=localPoint(q)
    return [lng,lat]
  })
  assert.throws(()=>tencentRoute({line:line()},far,p),/未覆盖/)
  path.splice(i+1,0,[1650,1076],[1670,1075],[1650,1076],path[i])
  const g=tencentRoute({line:line()},far,p)
  assert.ok(Number.isFinite(entry(g,far[0].xy,p.range)))
  assert.deepEqual(g.at(g.length),hub.xy)
})

test('Tencent planning starts and ends at an independently positioned depot, in another city',async()=>{
  const center=fromTencent({lat:39.927,lng:116.45}),settings={...p,center}
  const stops=[{name:'南',xy:[center[0],center[1]+125]},{name:'西',xy:[center[0]-120,center[1]]}]
  let calls=0
  const g=await driveCircuit(stops,settings,async({from,to,via})=>{
    calls++
    assert.deepEqual(from,to)
    assert.ok(metres(fromTencent(from),center)<.2)
    return {line:[from,...via,to].map(q=>[q.lng,q.lat])}
  })
  assert.equal(calls,1)
  assert.equal(g.source,'腾讯驾车')
  const s=city(settings,stops,g,1)
  assert.deepEqual(s.center,center)
  assert.deepEqual(s.truck,center)
  assert.ok(s.roof.every(d=>metres(d.xy,center)<.01))
  depart(s);stepCity(s,settings,5000)
  assert.equal(s.phase,'end')
  assert.deepEqual(s.truck,center)
  assert.ok(s.stations.every(st=>st.landed&&st.signed===3))
  assert.ok(metres(s.truck,hub.xy)>500000)
})

test('Tencent legs share endpoints, retain speed offsets, and reject a broken join or failed request',async()=>{
  // Keep the circles separated so even a 35-station layout needs multiple requests.
  const center=fromTencent({lat:30.271,lng:120.18}),settings={...p,center,range:250}
  for(const n of [9,10,18,19,35]){
    const stops=Array.from({length:n},(_,i)=>({name:'支站'+i,
      xy:[center[0]+166*Math.cos(i*2*Math.PI/n),center[1]+166*Math.sin(i*2*Math.PI/n)]}))
    const legs=drivingLegs(stops,settings)
    assert.ok(legs.length>1)
    assert.deepEqual(legs[0].from,legs.at(-1).to)
    for(const [i,leg] of legs.entries()){
      assert.ok(leg.via.length>0&&leg.via.length<=8)
      if(i)assert.deepEqual(leg.from,legs[i-1].to)
    }
    const fixture=({from,to,via},k)=>({line:[from,...via,to].map(q=>[q.lng,q.lat]),
      speeds:[{start:0,end:via.length+1,speed:25+k}]})
    let calls=0
    const route=await driveCircuit(stops,settings,async leg=>fixture(leg,calls++))
    assert.equal(calls,legs.length)
    assert.equal(route.path.at(-1).kph,25+calls-1)
    assert.ok(stops.every(st=>Number.isFinite(entry(route,st.xy,settings.range))))
    calls=0
    await assert.rejects(()=>driveCircuit(stops,settings,async leg=>{
      const result=fixture(leg,calls++)
      if(calls===2)result.line[0][0]+=.05
      return result
    }),/未衔接/)
    calls=0
    await assert.rejects(()=>driveCircuit(stops,settings,async leg=>{
      if(++calls===2)throw Error('121')
      return fixture(leg,calls)
    }),/121/)
    assert.equal(calls,2)
  }
})

const offset=(x,y=0)=>[hub.xy[0]+x,hub.xy[1]+y]
function roadFixture(points,speed=30){
  const line=points.map(q=>{const {lng,lat}=localPoint(q);return [lng,lat]})
  return {line,speeds:[{start:0,end:line.length-1,speed}]}
}
test('a depot that covers every station dispatches trios without a road request or a dummy loop',async()=>{
  const center=fromTencent({lat:30.27,lng:120.18}),settings={...p,center}
  const stops=[5,15,40].map(x=>({xy:[center[0]+x,center[1]],name:'社区'+x}))
  assert.deepEqual(drivingLegs(stops,settings),[])
  const g=await driveCircuit(stops,settings,()=>assert.fail('unneeded route request'))
  const s=city(settings,stops,g,1)
  depart(s);stepCity(s,settings,1500)
  assert.equal(s.phase,'end')
  assert.equal(g.length,0)
  assert.ok(s.stations.every(st=>st.landed&&st.signed===3&&st.launch===center))
})

test('the truck turns at the far launch rim, skipping covered stations along its way',async()=>{
  const stops=[{xy:offset(10),name:'中心附近'},{xy:offset(70,-39),name:'湖边'},{xy:offset(160),name:'远站'}]
  const pins=viaPoints(stops,p).map(fromTencent)
  assert.equal(pins.length,1)
  assert.ok(Math.abs(metres(pins[0],stops[2].xy)-p.range)<45)
  assert.ok(metres(pins[0],offset(0))>metres(fromTencent(viaPoints(stops,{...p,range:1600})[0]),offset(0)))
  const g=await driveCircuit(stops,p,async({from,via,to})=>roadFixture([from,...via,to].map(fromTencent)))
  assert.ok(g.path.every(e=>Math.abs(e.b[1]-hub.xy[1])<.01))
  const s=city(p,stops,g,2)
  depart(s);stepCity(s,p,4000)
  assert.equal(s.phase,'end')
  assert.ok(s.stations.every(st=>st.landed&&st.signed===3&&metres(st.xy,st.launch)<=p.range))
})

test('after road snapping creates a lakeside spur, keep the shorter complete provider route and its speeds',async()=>{
  const stops=[{xy:offset(70,-42),name:'湖边'},{xy:offset(160),name:'西站'}]
  const detour=roadFixture([hub.xy,offset(70),offset(70,-38),offset(70),offset(115),hub.xy],12)
  const through=roadFixture([hub.xy,offset(65),offset(111),offset(80,4),hub.xy],32)
  for(const provider of ['腾讯','高德']){
    let calls=0
    const g=await driveCircuit(stops,p,async({via})=>{
      if(++calls===1)return detour
      assert.ok(via.every(q=>Math.abs(fromTencent(q)[1]-hub.xy[1])<.01))
      return through
    },provider)
    assert.equal(calls,2)
    assert.deepEqual(g.path,tencentRoute(through,stops,p,provider).path)
    assert.ok(g.length<tencentRoute(detour,stops,p).length-1600)
    assert.equal(g.source,provider+'驾车')
    assert.ok(g.path.every(e=>e.kph===32))
  }
})

test('a shorter road missing a station, a longer road or a failed optimisation cannot replace a valid loop',async()=>{
  const stops=[{xy:offset(150),name:'北坡'}]
  const first=roadFixture([hub.xy,offset(140),hub.xy])
  for(const second of [roadFixture([hub.xy,offset(60),hub.xy]),roadFixture([hub.xy,offset(166),hub.xy]),null]){
    let calls=0
    const g=await driveCircuit(stops,p,async()=>{
      if(++calls===1)return first
      if(!second)throw Error('121')
      return second
    })
    assert.equal(calls,2)
    assert.deepEqual(g.path,tencentRoute(first,stops,p).path)
  }
})

test('after a missed launch zone, retry once further inside and refuse a second miss',async()=>{
  const stops=[{xy:offset(150),name:'北坡'}]
  const missed=roadFixture([hub.xy,offset(90),hub.xy])
  let calls=0
  const g=await driveCircuit(stops,p,async({via})=>{
    if(++calls===1)return missed
    const pin=fromTencent(via[0])
    assert.ok(metres(pin,stops[0].xy)<p.range*.6)
    return roadFixture([hub.xy,pin,hub.xy])
  })
  assert.ok(Number.isFinite(entry(g,stops[0].xy,p.range)))
  calls=0
  await assert.rejects(()=>driveCircuit(stops,p,async()=>{calls++;return missed}),/未覆盖 北坡/)
  assert.equal(calls,2)
})

test('city request opts out of highways, keeps waypoints and reuses a decoded cached response safely',async t=>{
  process.env.TENCENT_MAP_KEY='fixture-key'
  process.env.TENCENT_MAP_SECRET='fixture-secret'
  const {api}=createRequire(import.meta.url)('../tools/tencent.cjs')
  const center=localPoint(hub.xy),data={from:center,to:center,via:viaPoints(sites,p)}
  let calls=0
  t.mock.method(globalThis,'fetch',async url=>{
    calls++
    const q=new URL(url).searchParams
    assert.match(q.get('policy'),/AVOID_HIGHWAY/)
    assert.match(q.get('policy'),/REAL_TRAFFIC/)
    assert.equal(q.get('waypoints').split(';').length,sites.length)
    return Response.json({status:0,result:{routes:[{polyline:[26,119,100,200,-100,-200],speed:[{polyline_idx:[0,5],speed:28}]}]}})
  })
  const a=await api('/api/city',data),b=await api('/api/city',data)
  assert.deepEqual(a,b)
  assert.equal(calls,1)
  assert.equal(a.speeds[0].speed,28)
  assert.deepEqual(a.line.at(-1),[119,26])
  await assert.rejects(()=>api('/api/city',{...data,via:[]}))
})
