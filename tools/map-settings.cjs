// The SDK receives its browser key only. Service credentials stay in the
// loopback process and are never returned by the settings endpoint.
const fs=require('node:fs'),path=require('node:path')
const providers=['tencent','amap'],fields=['jsKey','secret','webKey']
function settings(file=path.resolve(__dirname,'..','map-settings.local.json'),env=process.env){
  const defaults={
    tencent:{jsKey:env.TENCENT_MAP_KEY||'',secret:env.TENCENT_MAP_SECRET||'',webKey:env.TENCENT_WEB_KEY||''},
    amap:{jsKey:env.AMAP_JS_KEY||'',secret:env.AMAP_SECURITY_CODE||'',webKey:env.AMAP_WEB_KEY||''}
  }
  const initial={provider:env.AIRLINK_MAP_SOURCE==='amap'?'amap':'tencent',tencent:{},amap:{}}
  function merge(current,patch){
    if(!patch||!providers.includes(patch.provider))throw Error('invalid')
    const next={...current,provider:patch.provider}
    for(const id of providers){
      if(!Object.hasOwn(patch,id))continue
      const values=patch[id]
      if(!values||typeof values!=='object'||Array.isArray(values))throw Error('invalid')
      next[id]={...current[id]}
      for(const [name,value] of Object.entries(values)){
        if(!fields.includes(name)||typeof value!=='string'||value.length>160||!/^[A-Za-z0-9_.-]*$/.test(value))throw Error('format')
        next[id][name]=value
      }
    }
    return next
  }
  let current=initial,revision=0
  // Fixture processes never inherit a user's subsequently saved credentials.
  const detached=env.NODE_TEST_CONTEXT&&arguments.length===0
  if(!detached&&fs.existsSync(file))current=merge(initial,JSON.parse(fs.readFileSync(file,'utf8')))
  function get(id=current.provider){return {...defaults[id],...current[id]}}
  function status(){
    const flags=id=>Object.fromEntries(fields.map(name=>[name,!!get(id)[name]]))
    return {provider:current.provider,tencent:flags('tencent'),amap:flags('amap'),revision}
  }
  function save(patch){
    if(detached)throw Error('invalid')
    if(patch.revision!==revision)throw Error('outdated')
    const next=merge(current,patch)
    const selected={...defaults[next.provider],...next[next.provider]}
    if(!selected.jsKey)throw Error('noBrowserKey')
    const temp=file+'.'+process.pid+'.tmp'
    try{
      fs.writeFileSync(temp,JSON.stringify(next,null,2),{mode:0o600,flag:'wx'})
      fs.renameSync(temp,file)
    }catch{throw Error('writeSettings')}
    current=next
    revision++
    return status()
  }
  function browser(){
    const {jsKey,secret}=get()
    if(!revision&&current.provider==='tencent'&&jsKey)return {key:jsKey}
    return {key:jsKey,provider:current.provider,revision,proxy:current.provider==='amap'&&!!secret}
  }
  return {get,status,save,browser,get revision(){return revision},get provider(){return current.provider}}
}

// AMap JS API forwards its signed requests to a fixed, same-origin prefix.
// Only SDK paths go to the two AMap hosts. No arbitrary destination or headers.
async function proxy(req,res,config){
  if(config.provider!=='amap'||!['GET','POST'].includes(req.method)){res.writeHead(404);return res.end()}
  const {secret,jsKey}=config.get()
  const local=new URL(req.url,'http://127.0.0.1')
  const endpoint=local.pathname.slice('/_AMapService'.length)
  if(!secret||!/^\/v[345]\/[a-zA-Z0-9_/.-]+$/.test(endpoint)||local.searchParams.get('key')!==jsKey){
    res.writeHead(403);return res.end()
  }
  const host=endpoint.startsWith('/v4/map/styles')?'https://webapi.amap.com':'https://restapi.amap.com'
  local.searchParams.set('jscode',secret)
  try{
    const opts={method:req.method,redirect:'error',signal:AbortSignal.timeout(12000)}
    if(req.method==='POST'){
      const parts=[];let size=0
      for await(const part of req){if((size+=part.length)>65536)throw Error('size');parts.push(part)}
      opts.body=Buffer.concat(parts)
      opts.headers={'Content-Type':'application/x-www-form-urlencoded'}
    }
    const result=await fetch(host+endpoint+'?'+local.searchParams,opts)
    const body=Buffer.from(await result.arrayBuffer())
    res.writeHead(result.status,{'Content-Type':result.headers.get('content-type')||'application/json'})
    res.end(body)
  }catch{res.writeHead(502);res.end()}
}
module.exports={settings,proxy}
