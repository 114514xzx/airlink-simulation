import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,defaults,tick,start,speedFor,airSpeed,trafficZone,toLL,onRoad} from '../src/engine.js'
import {scan,report} from '../src/vision.js'
import {plan,mission,driveTrip,demo,candidates,section,localPlaces,geometry,along} from '../src/trip.js'

test('calibrated panorama tracks speed and extent at different flows',()=>{
  for(const flow of [650,1300,1600,1850,2300]){
    const m=scan({flow},3750,speedFor(flow),134)
    assert.equal(m.speed,speedFor(flow))
    assert.equal(m.queued,flow>=1600)
    if(m.queued){
      assert.ok(Math.abs(m.length-3750)<12)
      assert.ok(m.spread>0&&m.density>200)
    }else assert.equal(m.length,0)
  }
})
test('crash report with immediate location then human confirmation flag',()=>{
  const p={...defaults,cause:'crash',people:4}
  const s=blank();start(s)
  for(let i=0;i<3000&&!s.report;i++)tick(s,.025,p)
  assert.equal(s.report.cause,'crash')
  assert.equal(s.report.people,null)
  assert.deepEqual(s.report.coords,toLL(onRoad(trafficZone(p).end)))
  assert.match(s.report.advice,/110.*120/)
  for(let i=0;i<100;i++)tick(s,.025,p)
  assert.equal(s.report.people,4)
  for(const people of [0,1,6])assert.equal(report({...p,people},s.stats,[0,0],'test',true).people,people)
})
test('weather holds, resumes, recalls and changes cruise speed',()=>{
  const p={...defaults,sky:'storm'}
  assert.ok(airSpeed([0,0],[1,0],p,true)<airSpeed([0,0],[1,0],defaults,true))
  const s=blank();start(s)
  for(let i=0;i<550;i++)tick(s,.025,p)
  assert.equal(s.phase,'detect')
  p.sky='rain'
  for(let i=0;i<90;i++)tick(s,.025,p)
  assert.equal(s.phase,'scout')
  p.sky='fog';tick(s,.025,p)
  assert.equal(s.phase,'abort')
})
test('corridor is reversible, snaps to segments and keeps ordered, deduplicated stops',()=>{
  assert.ok(demo.length>245000&&demo.length<255000)
  assert.ok(demo.stops.length>=5)
  const back=section(localPlaces.at(-1),localPlaces[0])
  assert.equal(back.stops[0].name,demo.stops.at(-1).name)
  const g=geometry([[110,25],[111,25]])
  assert.ok(Math.abs(g.snap({lat:25,lng:110.5}).m-g.length/2)<.01)
  assert.equal(along(g).length,2)
  assert.ok(along(demo).length<=56)
  const here={...g.at(5000),name:'甲服务区'}
  assert.equal(candidates(g,[here,here,{...here,lat:24},{...here,name:'甲服务区便利店'}]).length,1)
})
test('long trip supports multiple sorties, active interception and continued road travel',()=>{
  const t=plan()
  t.drops.push({...t.g.at(t.b),name:'第三站'})
  const s=mission(t);s.running=true
  for(let i=0;i<15000&&s.running;i++)driveTrip(s,.025,{...defaults,cause:'works'})
  assert.equal(s.phase,'end')
  assert.equal(s.report.cause,'works')
  assert.match(s.report.advice,/122/)
  assert.equal(s.delivered,3)
  assert.equal(s.x,t.g.length)
  assert.ok(s.logs.some(l=>l.msg.includes('主动追车')))
})
test('fog on long trip prevents takeoff, weather changes recall drones',()=>{
  for(const first of ['clear','fog']){
    const s=mission(plan());s.running=true
    const p={...defaults,sky:first}
    for(let i=0;i<12000&&s.running;i++){
      if(s.phase==='deliver')p.sky='storm'
      driveTrip(s,.025,p)
    }
    assert.equal(s.phase,'end')
    assert.equal(!!s.report,first==='clear')
    assert.ok(s.drones.every(d=>d.mode==='aboard'))
  }
})

test('manual dispatch waits for both release actions on a custom route',()=>{
  const s=mission(plan()),p={...defaults,auto:false}
  s.running=true
  for(let i=0;i<1500&&!s.pending;i++)driveTrip(s,.025,p)
  assert.equal(s.phase,'detect')
  assert.equal(s.drones[0].mode,'aboard')
  s.manual=true;driveTrip(s,.025,p)
  assert.equal(s.phase,'scout')
  for(let i=0;i<1500&&!s.pending;i++)driveTrip(s,.025,p)
  assert.equal(s.phase,'release')
  assert.equal(s.drones[1].mode,'aboard')
  s.manual=true;driveTrip(s,.025,p)
  assert.equal(s.drones[1].mode,'rise')
})
