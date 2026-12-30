import test from 'node:test'
import assert from 'node:assert/strict'
import {cityCameraTarget,geographic,world} from '../src/camera.js'
import {localPoint,toWgs} from '../src/trip.js'
import {toLL} from '../src/engine.js'

test('map and camera projections round-trip user locations in different cities',()=>{
  for(const point of [{lng:119.29,lat:26.08},{lng:118.09,lat:24.48},{lng:104.07,lat:30.67}]){
    const recovered=geographic(world(point))
    assert.ok(Math.abs(point.lng-recovered.lng)<1e-8)
    assert.ok(Math.abs(point.lat-recovered.lat)<1e-8)
  }
  for(const xy of [[1430,996],[0,0],[3840,3072]]){
    const [lat,lng]=toLL(xy),q=toWgs(localPoint(xy))
    assert.ok(Math.abs(lng-q.lng)<.0001&&Math.abs(lat-q.lat)<.0001)
  }
})

test('the follow camera frames an active handoff and ignores completed station flights',()=>{
  const truck=[1200,950]
  const drone={xy:[1270,965],mode:'incoming'}
  const station={spares:[drone],landed:false}
  const state={truck,stations:[station]}
  const measure=()=>cityCameraTarget(state,1000,680)
  const far=measure()
  drone.xy=[1201,950]
  const close=measure()
  assert.deepEqual(far.xy,truck)
  assert.ok(close.z>far.z)
  station.landed=true
  drone.xy=[1400,1230]
  assert.deepEqual(measure(),cityCameraTarget({truck,stations:[]},1000,680))
})
