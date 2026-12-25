import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,start,defaults,tick,needRelease,airSpeed,windVec,waitingWind,truckPosition,truckLabel,position,onRoad,recoveryTarget,parked,serviceBay,serviceEntry,speedFor,METERS,distance} from '../src/engine.js'
function scenario(overrides={}){
 const p={...defaults,...overrides},s=blank()
 start(s)
 function wait(check,max=140){
   for(let i=0;i<max*50;i++){
     if(check())return
     tick(s,.02,p)
     for (const d of s.drones)assert.ok(d.t>=0&&d.t<=1&&Number.isFinite(d.speed))
   }
   assert.fail('Expected state not reached from '+s.phase)
 }
 const finish=()=>wait(()=>s.phase==='end')
 return {s,p,wait,finish}
}
test('巡查确认后派双机投送，返航全部回收',()=>{
 const {s,wait,finish}=scenario()
 wait(()=>s.phase==='scout')
 assert.ok(s.drones.slice(1).every(d=>d.mode==='aboard'))
 wait(()=>s.phase==='deliver')
 assert.equal(s.drones[0].done,true)
 finish()
 assert.ok(s.drones.every(d=>d.done&&d.mode==='aboard'&&d.travel>0))
 assert.equal(s.running,false)
})
test('畅通、缓行、未达到阈值都不放飞',()=>{
 for(const flow of [500,1100,1550]){
  const {s,finish}=scenario({flow})
  finish()
  assert.ok(s.drones.every(d=>d.travel===0))
 }
})
test('强风下继续跟车，减风后恢复放飞',()=>{
 const {s,p,wait,finish}=scenario({wind:10})
 wait(()=>waitingWind(s,p))
 assert.equal(s.phase,'detect')
 const x=s.x
 wait(()=>s.x>x+6)
 assert.ok(s.truckSpeed>0&&s.drones.every(d=>!d.travel))
 p.wind=4
 finish()
 assert.ok(s.drones.every(d=>d.done))
})
test('巡查过程中拥堵解除，货车继续行驶',()=>{
 const {s,p,wait,finish}=scenario()
 wait(()=>s.drones[0].t>.4)
 p.flow=650
 finish()
 assert.equal(s.confirmed,false)
 assert.ok(s.drones.slice(1).every(d=>!d.done))
})
test('飞行中突遇强风返航，风速回落后仅补送未完成任务',()=>{
 const {s,p,wait,finish}=scenario()
 wait(()=>s.drones[1].done)
 p.wind=12;p.dir=225
 wait(()=>s.phase==='abort')
 wait(()=>waitingWind(s,p))
 assert.ok(s.drones.every(d=>d.mode==='aboard'))
 const distance=s.drones[1].travel
 p.wind=2.5
 finish()
 assert.equal(distance,s.drones[1].travel)
 assert.ok(s.drones.every(d=>d.done))
})
test('手动调度两次确认，暂停不推进时间',()=>{
 const {s,p,wait,finish}=scenario({auto:false})
 for(const phase of ['detect','release']){
  wait(()=>needRelease(s,p))
  assert.equal(s.phase,phase)
  const saved=s.time,point=truckPosition(s)
  s.running=false;tick(s,.1,p);assert.equal(s.time,saved)
  assert.deepEqual(truckPosition(s),point)
  s.running=true;s.manual=true
 }
 finish()
})
test('巡查、投送、返航时全程低速跟车，降落位置与车顶保持一致',()=>{
 const {s,p,wait}=scenario()
 wait(()=>s.phase==='scout')
 const launch=s.x,landings=new Set()
 for(let i=0;i<6000&&s.running;i++){
  const x=s.x,before=s.drones.map(d=>position(s,d))
  tick(s,.02,p)
  assert.ok(s.x>x)
  assert.equal(s.truckSpeed,9)
  if(s.running)assert.equal(truckLabel(s),'跟车中')
  s.drones.forEach((d,i)=>{
    const now=position(s,d)
    assert.ok(distance(now,before[i])*METERS<13,'无人机不应瞬移')
    if(d.mode==='land'){
      assert.deepEqual(now,truckPosition(s))
      assert.ok(s.x>d.path.a[0])
      landings.add(i)
    }
  })
 }
 assert.equal(landings.size,3)
 assert.ok(!s.running&&s.x>launch+80)
})
test('解堵后货车随车流恢复巡航，主线速度与无人机任务无关，进服务区后才停车',()=>{
 for(const flow of [1050,200,1550]){
  const {s,p,wait}=scenario({wind:5.4})
  wait(()=>s.phase==='deliver'&&s.drones[1].mode==='out')
  p.flow=flow
  const reference=blank()
  start(reference)
  Object.assign(reference,{x:s.x,truckSpeed:s.truckSpeed})
  let cruise=false,lane=false,approach=false
  const startTime=s.time
  wait(()=>{
    if(!s.lane){
      assert.deepEqual(truckPosition(s),onRoad(s.x))
      if(reference.running){
        assert.equal(s.truckSpeed,reference.truckSpeed)
        tick(reference,.02,p)
      }
      if(s.time-startTime>22)assert.ok(s.truckSpeed>=60)
      if(s.x>800&&s.truckSpeed===72)cruise=true
    }else{
      assert.equal(s.x,serviceEntry)
      lane=true
    }
    if(!parked(s))assert.ok(s.truckSpeed>0)
    for(const d of s.drones){
      if(s.service&&d.mode==='return'){
        assert.deepEqual(recoveryTarget(s,d,p),serviceBay)
        approach=true
      }
      if(d.mode==='land')assert.ok(parked(s))
    }
    return !s.running
  },240)
  assert.ok(cruise&&lane&&approach&&parked(s))
  assert.deepEqual(truckPosition(s),serviceBay)
  assert.equal(s.truckSpeed,0)
  assert.ok(s.drones.every(d=>d.done&&d.mode==='aboard'))
 }
})
test('非拥堵路况没有为了等待无人机设定的低速段',()=>{
 for(let flow=200;flow<1600;flow+=50)assert.ok(speedFor(flow)>=60)
})
test('强逆风召回错过放飞窗口，服务区回收后不折返补飞',()=>{
 const {s,p,wait}=scenario()
 wait(()=>s.drones[1].done)
 p.wind=12
 wait(()=>!s.running,300)
 assert.ok(parked(s)&&s.drones.every(d=>d.mode==='aboard'))
 assert.match(s.note,/公路运输/)
})
test('巡查确认后解堵，等待巡查机到服务区再结束，不遗留在空无人机',()=>{
 const {s,p,wait,finish}=scenario()
 wait(()=>s.phase==='release')
 p.flow=1050
 finish()
 assert.ok(parked(s)&&s.drones.every(d=>d.mode==='aboard'))
 assert.equal(s.drones[1].travel,0)
})
test('逆风、强风召回及三个路段均在地图范围内完成会合',()=>{
 for(const point of [626,680,749])for(const wind of [9.9,15])for(const dir of [45,90,135,270]){
  const {s,p,wait}=scenario({point})
  wait(()=>s.drones[1].mode==='work')
  Object.assign(p,{flow:1050,wind,dir})
  let last=s.x
  wait(()=>{
    if(!s.running)return true
    assert.ok(s.x>=last&&s.x<1150&&(s.truckSpeed>0||parked(s)))
    last=s.x
    if(!s.lane)assert.deepEqual(truckPosition(s),onRoad(s.x))
    return false
  },450)
  assert.ok(s.drones.every(d=>d.mode==='aboard')&&s.x<1150)
 }
})
test('手动调度错过放飞路段时不在高速等候或补飞',()=>{
 const {s,p,wait,finish}=scenario({flow:1600,auto:false})
 wait(()=>needRelease(s,p))
 s.manual=true
 wait(()=>s.phase==='release')
 finish()
 assert.ok(!s.service&&s.truckSpeed>0&&s.drones.every(d=>d.mode==='aboard'))
 assert.ok(s.drones.slice(1).every(d=>d.travel===0))
})
test('气象来风按来向解释，顺逆风地速不同',()=>{
 assert.equal(airSpeed([0,0],[1,0],{dir:270,wind:4},false),20)
 assert.equal(airSpeed([0,0],[1,0],{dir:90,wind:4},false),12)
 assert.deepEqual(windVec({dir:0,wind:3})[1],3)
})

