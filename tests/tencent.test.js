import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {once} from 'node:events'
import {createHash} from 'node:crypto'

process.env.TENCENT_MAP_KEY='fixture-key'
process.env.TENCENT_MAP_SECRET='fixture-secret'
const {api,serve}=createRequire(import.meta.url)('../tools/tencent.cjs')

test('loopback server refuses credential files, third-party origins and arbitrary endpoints',async()=>{
  const server=serve(0)
  try{
    await once(server,'listening')
    const base='http://127.0.0.1:'+server.address().port
    assert.equal((await fetch(base+'/.env.local')).status,404)
    const opts={method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}
    const res=await fetch(base+'/api/map',opts)
    assert.deepEqual(await res.json(),{key:'fixture-key'})
    opts.headers.origin='https://example.com'
    assert.equal((await fetch(base+'/api/map',opts)).status,403)
  }finally{server.close()}
})

test('signed search, compressed driving coordinates and both categories of rest stops',async t=>{
  t.mock.method(globalThis,'fetch',async url=>{
    const u=new URL(url)
    assert.equal(u.origin,'https://apis.map.qq.com')
    assert.equal(u.searchParams.get('key'),'fixture-key')
    const sig=u.searchParams.get('sig')
    u.searchParams.delete('sig')
    const raw=[...u.searchParams].map(([k,v])=>k+'='+v).sort().join('&')
    assert.equal(sig,createHash('md5').update(u.pathname+'?'+raw+'fixture-secret').digest('hex'))
    if(u.pathname.includes('driving'))return Response.json({status:0,result:{routes:[{polyline:[26,119,100000,-500000,50000,-10000]}]}})
    if(u.searchParams.get('keyword')==='拒绝')return Response.json({status:121})
    return Response.json({status:0,count:1,data:[{title:u.searchParams.get('keyword'),location:{lat:26,lng:119}}]})
  })
  const from={lat:26,lng:119},to={lat:26.15,lng:118.49}
  const r=await api('/api/drive',{from,to})
  assert.deepEqual(r.line.slice(0,2),[[119,26],[118.5,26.1]])
  assert.ok(Math.abs(r.line[2][1]-to.lat)<.00001)
  assert.equal((await api('/api/search',{q:'福州站'}))[0].name,'福州站')
  assert.deepEqual((await api('/api/stops',{sw:from,ne:to})).rows.map(q=>q.name),['服务区','停车区'])
  await assert.rejects(()=>api('/api/search',{q:'拒绝'}),/121/)
})

test('one custom route uses only three initial upstream calls across concurrent clients, then hits cache',async t=>{
  const path=[{lat:26.07,lng:119.28},{lat:26.09,lng:119.24},{lat:26.12,lng:119.22}]
  const calls=[]
  t.mock.method(globalThis,'fetch',async url=>{
    const u=new URL(url)
    calls.push(u.pathname)
    if(u.pathname.includes('driving'))return Response.json({status:0,result:{routes:[{polyline:[26,119,-1500000,-1000000]}]}})
    assert.match(u.searchParams.get('boundary'),/^along\(/)
    return Response.json({status:0,count:300,data:Array(20).fill({title:'测试服务区',location:{lat:26,lng:119}})})
  })
  async function client(){
    await api('/api/drive',{from:path[0],to:path.at(-1)})
    const result=await api('/api/stops',{path})
    assert.equal(result.partial,true)
    assert.equal(result.more.length,2)
  }
  await Promise.all([client(),client(),client()])
  await client()
  assert.equal(calls.length,3)
  const usage=await api('/api/usage')
  assert.ok(usage.hits>=9)
})
test('quota error stops pagination, second category and retries for that service',async t=>{
  let calls=0
  t.mock.method(globalThis,'fetch',async()=>{calls++;return Response.json({status:121})})
  for(let i=0;i<4;i++){
    await assert.rejects(()=>api('/api/stops',{path:[{lat:26,lng:119},{lat:25+i/10,lng:119}]}),/121/)
  }
  assert.equal(calls,1)
  assert.ok((await api('/api/usage')).prevented>=3)
})
