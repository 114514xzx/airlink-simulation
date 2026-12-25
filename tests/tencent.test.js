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
