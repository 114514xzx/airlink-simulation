import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
const require=createRequire(import.meta.url)
const {settings,proxy}=require('../tools/map-settings.cjs')
const amap=require('../tools/amap.cjs')
const fixture={jsKey:'test-js',secret:'test-secret',webKey:'test-web'}
function configFixture(t){
  const dir=mkdtempSync(join(tmpdir(),'airlink-maps-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'settings.json')
  const env={TENCENT_MAP_KEY:'existing',TENCENT_MAP_SECRET:'private'}
  return {config:settings(file,env),read:()=>settings(file,env),file}
}

test('map settings preserve each source across restart and never return server credentials',t=>{
  const {config,read,file}=configFixture(t)
  assert.equal(config.provider,'tencent')
  const flags=config.save({provider:'amap',revision:0,amap:fixture})
  assert.deepEqual(flags.amap,{jsKey:true,secret:true,webKey:true})
  assert.ok(!JSON.stringify(flags).includes('test-'))
  assert.deepEqual(config.browser(),{key:'test-js',provider:'amap',revision:1,proxy:true})
  assert.ok(!readFileSync(file,'utf8').includes('private'))
  assert.equal(read().provider,'amap')
  assert.deepEqual(read().get(),fixture)
  config.save({provider:'tencent',revision:1,amap:{webKey:'replacement'}})
  assert.equal(read().get().jsKey,'existing')
  assert.equal(read().get('amap').webKey,'replacement')
  assert.equal(read().get('amap').secret,fixture.secret)
  assert.throws(()=>config.save({provider:'amap',revision:1}),/outdated/)
  assert.throws(()=>config.save({provider:'amap',revision:2,amap:{secret:'line\nbreak'}}),/format/)
  assert.throws(()=>config.save({provider:'amap',revision:2,amap:{jsKey:''}}),/noBrowserKey/)
  assert.equal(read().provider,'tencent')
})

test('settings server rejects external or originless writes and hides local files',async()=>{
  const {serve}=require('../tools/tencent.cjs')
  const server=serve(0)
  await once(server,'listening')
  try{
    const origin='http://127.0.0.1:'+server.address().port
    for(const other of ['', 'https://invalid.example']){
      const r=await fetch(origin+'/api/settings/save',{method:'POST',headers:{'Content-Type':'application/json',Origin:other},body:'{}'})
      assert.equal(r.status,403)
    }
    assert.equal((await fetch(origin+'/map-settings.local.json')).status,404)
  }finally{server.close()}
})

test('AMap SDK proxy attaches the security code at the loopback boundary only',async t=>{
  const {config}=configFixture(t)
  config.save({provider:'amap',amap:fixture,revision:0})
  let called=0,status
  t.mock.method(globalThis,'fetch',async url=>{
    const u=new URL(url)
    assert.equal(u.origin,'https://restapi.amap.com')
    assert.equal(u.searchParams.get('jscode'),fixture.secret)
    assert.equal(u.searchParams.get('key'),fixture.jsKey)
    called++
    return Response.json({ok:true})
  })
  const res={writeHead(n){status=n},end(){}}
  await proxy({method:'GET',url:'/_AMapService/v3/test?key=test-js'},res,config)
  assert.equal(status,200)
  await proxy({method:'GET',url:'/_AMapService/v3/test?key=wrong'},res,config)
  assert.equal(status,403)
  assert.equal(called,1)
})

test('AMap place search and service area search normalize coordinates and paging',async t=>{
  t.mock.method(globalThis,'fetch',async url=>{
    const u=new URL(url)
    assert.equal(u.searchParams.get('key'),fixture.webKey)
    const name=u.searchParams.get('keywords')
    return Response.json({status:'1',count:'1',pois:[{name,location:'119.1,26.2',address:'北路'}]})
  })
  const q=(url,p)=>amap.send(url,p,fixture.webKey)
  const [row]=await amap.api('/api/search',{q:'中心'},q)
  assert.deepEqual(row,{name:'中心',address:'北路',lat:26.2,lng:119.1})
  const result=await amap.api('/api/stops',{path:[row,{lng:119.5,lat:26.1}]},q)
  assert.deepEqual(result.rows.map(x=>x.name),['服务区','停车区'])
  await assert.rejects(()=>amap.send('/v5/place/text',{},''),/amapWeb/)
})

test('AMap driving preserves waypoint order, skips highways and stitches step speeds',async()=>{
  const from={lat:26,lng:119},via=[{lat:26.1,lng:119.1},{lat:26.2,lng:119.2}]
  const segment=(polyline,road_name)=>({polyline,road_name,step_distance:'100',cost:{duration:'12'}})
  const paths=[
    {steps:[segment('119,26;119.1,26.1','高速')]},
    {cost:{duration:'30'},steps:[segment('119,26;119.1,26.1','西路'),segment('119.1,26.1;119.2,26.2;119,26','东路')]}
  ]
  const drive=await amap.api('/api/city',{from,to:from,via},async(url,p)=>{
    assert.equal(url,'/v5/direction/driving')
    assert.equal(p.strategy,40)
    assert.equal(p.origin,p.destination)
    assert.equal(p.waypoints,'119.100000,26.100000;119.200000,26.200000')
    return {route:{paths}}
  })
  assert.equal(drive.line.length,4)
  assert.deepEqual(drive.speeds,[{start:0,end:1,speed:30},{start:1,end:3,speed:30}])
  assert.equal(drive.duration,30)
  await assert.rejects(()=>amap.api('/api/city',{from,to:from,via},async()=>({route:{paths:paths.slice(0,1)}})),/noCity/)
})
