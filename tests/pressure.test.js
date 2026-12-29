import test from 'node:test'
import assert from 'node:assert/strict'
import {xflow,modelData,pressureField,toFrame,lastFrame,pressureColor} from '../src/xflow.js'
import {city,depart,stepCity,refreshPressure} from '../src/cityEngine.js'
import {livePressure,resolvePressure} from '../src/windPressure.js'
import {defaultsCity} from '../src/cityNetwork.js'

test('embedded XFlow recording covers every 40 Hz frame and three independently sampled bodies',()=>{
  assert.equal(xflow.case,'3U_TAKEOFF_4M')
  assert.equal(xflow.wind,13.89)
  assert.equal(xflow.fps,40)
  assert.equal(lastFrame,240)
  const mesh=modelData()
  assert.equal(mesh.values.length,241*3*mesh.count)
  assert.equal(mesh.positions.length,mesh.node.length*3)
  assert.ok(mesh.indices.every(i=>i<mesh.node.length))
  assert.ok(mesh.node.every(n=>n<mesh.count))
  for(const [index,f] of xflow.frames.entries()){
    assert.equal(f.t,index/40)
    assert.equal(f.stations.length,3)
    for(const [i,d] of f.stations.entries()){
      assert.ok(d.n>300&&d.low<=d.mean&&d.mean<=d.high&&Number.isFinite(d.fy))
      assert.ok(pressureField(index,i).every(v=>v/10>=d.low-.051&&v/10<=d.high+.051))
    }
  }
  assert.deepEqual(xflow.frames[40].stations.map(d=>d.mean),[41.728,-42.922,-47.983])
  assert.deepEqual(xflow.frames[40].stations.map(d=>d.fy),[18.2408,24.6909,26.4325])
  assert.ok(Math.abs(xflow.frames[toFrame(2.5)].rise-2)<.001)
  assert.equal(xflow.frames[toFrame(4)].rise,4)
  for(const i of [0,1,2]){
    assert.notDeepEqual(pressureField(40,i),pressureField(40,(i+1)%3))
    assert.notDeepEqual(pressureField(40,i),pressureField(120,i))
  }
  assert.deepEqual(pressureColor(-500),pressureColor(-250))
  assert.deepEqual(pressureColor(500),pressureColor(250))
  assert.notDeepEqual(pressureColor(-120),pressureColor(120))
})

test('each launch retains its actual bay IDs and distinct measured wind conditions',()=>{
  const s=city(defaultsCity)
  depart(s)
  const launches=new Set()
  while(s.running&&s.time<4000){
    stepCity(s,defaultsCity,1)
    const c=s.launchChart
    if(c&&!launches.has(c.start)){
      const i=launches.size
      const group=s.stations[i].cargos
      assert.deepEqual(c.ids,group.map(d=>d.id))
      if(i)assert.deepEqual(c.ids,s.stations[i-1].spares.map(d=>d.id))
      assert.equal(new Set(c.ids).size,3)
      launches.add(c.start)
    }
  }
  assert.equal(launches.size,4)
  assert.equal(s.phase,'end')
  assert.equal(new Set(s.stations.map(st=>st.lift[0].values[0].toFixed(2))).size,4)
  for(const st of s.stations){
    assert.equal(st.lift.at(-1).rise,4)
    assert.equal(st.lift[0].rise,0)
    assert.equal(st.lift[0].t,0)
    assert.ok(st.lift.every((v,i)=>!i||v.t>st.lift[i-1].t))
  }
})

test('apparent flow uses the current vehicle heading, from-bearing and ground speed',()=>{
  const east=(wind,dir,speed=8)=>livePressure({wind,dir},speed,0,0)
  const head=east(5,90),tail=east(5,270)
  assert.equal(head.relative,13)
  assert.equal(tail.relative,3)
  assert.equal(head.bearing,90)
  assert.equal(head.yaw,0)
  const northbound=livePressure({wind:5,dir:90},8,-Math.PI/2,0)
  assert.equal(northbound.bearing,0)
  assert.ok(Math.abs(northbound.relative-Math.hypot(8,5))<1e-9)
  assert.ok(northbound.yaw>30&&northbound.yaw<33)
  assert.notDeepEqual(head.values,northbound.values)
  const left=east(5,0),right=east(5,180)
  assert.ok(Math.abs(left.yaw+right.yaw)<1e-9)
  assert.ok(Math.abs(left.relative-right.relative)<1e-9)
  assert.ok(left.values[1]<left.values[2]&&right.values[1]>right.values[2])
  const calm=east(8,270)
  assert.equal(calm.pressure,0)
  assert.ok(resolvePressure(calm).fields.every(arr=>arr.every(v=>v===0)))
  assert.equal(east(8,270,4).yaw,180)
})

test('the 0-degree, 13.89 m/s anchor matches XFlow nodes, and doubling speed quadruples pressure',()=>{
  const at=v=>resolvePressure(livePressure({wind:0,dir:90},v,.7,1))
  const full=at(13.89),half=at(13.89/2)
  for(let bay=0;bay<3;bay++){
    const ref=pressureField(40,bay)
    assert.ok(full.fields[bay].every((p,k)=>Math.abs(p-ref[k])<.001))
    assert.ok(Math.abs(full.stations[bay].mean-4*half.stations[bay].mean)<1e-6)
    assert.ok(full.fields[bay].every((p,k)=>Math.abs(p-4*half.fields[bay][k])<.001))
  }
})

test('yaw interpolation is continuous across knots and the statistics use exactly the painted nodes',()=>{
  // At rest the wind bearing sweeps through the full vehicle-relative range.
  const response=angle=>resolvePressure(livePressure({dir:90+angle,wind:8},0,0,1))
  const samples=[-180,-90,-60,-30,0,30,60,90,180]
  for(const angle of samples){
    const a=response(angle),b=response(angle-.0001),c=response(angle+.0001)
    for(const [i,field] of a.fields.entries()){
      const d=a.stations[i]
      assert.ok(Math.abs(d.mean-field.reduce((k,x)=>k+x,0)/(10*field.length))<.0001)
      assert.equal(d.low,Math.min(...field)/10)
      assert.equal(d.high,Math.max(...field)/10)
      assert.ok(field.every((x,k)=>Math.abs(b.fields[i][k]-c.fields[i][k])<.2))
    }
  }
  for(const angle of [15,45,75]){
    response(angle).values.forEach((x,i)=>{
      assert.ok(Math.abs(x-(response(angle-15).values[i]+response(angle+15).values[i])/2)<.00001)
    })
  }
})

test('paused edits replace only the current estimate, leaving release history intact',()=>{
  const s=city(defaultsCity)
  depart(s);stepCity(s,defaultsCity,300)
  assert.ok(s.roofPressure.length>10)
  assert.ok(s.roofPressure.at(-1).t-s.roofPressure[0].t<=36)
  const saved=structuredClone(s.stations[0].lift)
  const prior=s.roofPressure.at(-1)
  s.running=false
  refreshPressure(s,{...defaultsCity,wind:7,dir:179})
  const length=s.roofPressure.length
  refreshPressure(s,{...defaultsCity,wind:3,dir:92})
  assert.equal(s.roofPressure.length,length)
  assert.notDeepEqual(s.roofPressure.at(-1).values,prior.values)
  assert.deepEqual(s.stations[0].lift,saved)
})
