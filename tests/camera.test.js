import test from 'node:test'
import assert from 'node:assert/strict'
import {cameraMotion,cameraTarget,geographic,world} from '../src/camera.js'
import {blank,defaults,trafficZone} from '../src/engine.js'
import {mission,plan,geometry} from '../src/trip.js'

const target=(s,params={})=>cameraTarget(s,{...defaults,...params},990,620)
function drive(s,x){
  s.x=x
  s.truck=s.trip.g.at(x)
  return s
}

test('long route cruises with the truck and frames the queue even without launch',()=>{
  const s=mission(plan()),{a,b}=s.trip
  const cruise=target(s)
  assert.equal(cruise.mode,'cruise')
  assert.ok(cruise.z>10&&cruise.z<11)
  const approaching=target(drive(s,a-4200))
  const jam=target(drive(s,a),{auto:false,wind:14})
  assert.equal(jam.mode,'queue')
  assert.ok(approaching.z>cruise.z&&approaching.z<jam.z)
  assert.ok(jam.z-cruise.z>3)
  assert.equal(target(s,{flow:1599}).mode,'cruise')
  assert.equal(target(s,{flow:1600}).mode,'queue')
  assert.equal(target(drive(s,b)).mode,'cruise')
  const center=geographic(target(s))
  for(const k of ['lat','lng'])assert.ok(Math.abs(center[k]-s.truck[k])<1e-8)
})

test('frame the entire bend of a custom queue and the delivery destinations',()=>{
  const g=geometry([[118,26],[118,26.04],[118.01,26.04],[118.01,26]])
  const s=mission({...plan(g),a:100,b:g.length-100})
  drive(s,s.trip.a)
  const assertFits=(frame,q)=>{
    const pt=world(q)
    assert.ok(Math.abs(pt.x-frame.x)*2**frame.z<990*.25)
    assert.ok(Math.abs(pt.y-frame.y)*2**frame.z<620*.24)
  }
  const jam=target(s)
  for(const q of [s.truck,g.pts[1],g.pts[2],g.at(s.trip.b)])assertFits(jam,q)
  const aim={lng:118.13,lat:26.12}
  Object.assign(s.drones[1],{mode:'out',xy:s.truck,aim})
  const delivery=target(s)
  assert.equal(delivery.mode,'delivery')
  assertFits(delivery,aim)
  assertFits(delivery,s.truck)
})

test('G70 uses the same congestion threshold and restores its terrain zoom',()=>{
  const s=blank()
  s.x=trafficZone(defaults).begin
  const jam=cameraTarget(s,defaults,990,620,13)
  assert.equal(jam.mode,'queue')
  assert.ok(jam.z>13)
  assert.equal(cameraTarget(s,{...defaults,flow:900},990,620,13).z,13)
})

test('accelerated cruise cannot outrun the camera while zooming out',()=>{
  const s=mission(plan()),camera=cameraMotion({matches:false})
  const jam=target(drive(s,s.trip.a))
  camera.step(jam,0)
  const next=target(drive(s,s.trip.b+5000))
  const frame=camera.step(next,40)
  assert.ok(frame.z<jam.z&&frame.z>next.z)
  assert.ok(Math.abs(frame.x-next.x)*2**frame.z<990*.26)
  assert.ok(Math.abs(frame.y-next.y)*2**frame.z<620*.25)
  camera.clear()
  assert.equal(camera.step(next,80).z,next.z)
  const reduced=cameraMotion({matches:true})
  reduced.step(jam,0)
  assert.equal(reduced.step(next,40).z,next.z)
})
