// Loopback only. Serve the browser key for GL. Keep WebService signing here.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http')
const {createHash}=require('node:crypto')
const root=path.resolve(__dirname,'..')
const env=path.join(root,'.env.local')
if(fs.existsSync(env))process.loadEnvFile(env)
const {settings,proxy}=require('./map-settings.cjs')
const config=settings()
const amap=require('./amap.cjs')
// Cache identical requests across tabs, including requests still in flight.
// Only aggregate counts are exposed. No API keys or locations enter the log.
const pending=new Map(),cache=new Map(),blocked=new Map()
const counts={drive:0,search:0,stops:0,hits:0,prevented:0}
function query(endpoint,data){
  const type=endpoint.includes('driving')?'drive':(endpoint.includes('suggestion')||endpoint.endsWith('/text'))?'search':'stops'
  const provider=config.provider
  const id=JSON.stringify([provider,config.revision,endpoint,data])
  const hit=cache.get(id),now=Date.now()
  if(hit?.expires>now){counts.hits++;return hit.value}
  if(pending.has(id)){counts.hits++;return pending.get(id)}
  if(provider==='tencent'&&blocked.get(type)>now){counts.prevented++;throw new Error('腾讯位置服务错误 121')}
  counts[type]++
  const {webKey,jsKey,secret}=config.get()
  const request=provider==='amap'?amap.send(endpoint,data,webKey):send(endpoint,data,webKey||jsKey,secret)
  const task=request.then(value=>{
    if(cache.size>=100)cache.delete(cache.keys().next().value)
    cache.set(id,{value,expires:Date.now()+1800000})
    return value
  }).catch(e=>{
    if(e.message==='腾讯位置服务错误 121'){
      const day=86400000,offset=8*3600000
      blocked.set(type,(Math.floor((now+offset)/day)+1)*day-offset)
    }
    throw e
  }).finally(()=>pending.delete(id))
  pending.set(id,task)
  return task
}
async function send(endpoint,data,key,secret){
  const pairs=Object.entries({...data,key}).sort(([a],[b])=>a<b?-1:a>b?1:0)
  const sign=endpoint+'?'+pairs.map(([k,v])=>k+'='+v).join('&')
  const params=new URLSearchParams(pairs)
  if(secret)params.set('sig',createHash('md5').update(sign+secret).digest('hex'))
  const url='https://apis.map.qq.com'+endpoint+'?'+params.toString().replaceAll('+','%20').replaceAll('%2C',',').replaceAll('%28','(').replaceAll('%29',')')
  const res=await fetch(url,{signal:AbortSignal.timeout(10000),redirect:'error'})
  const body=await res.json()
  if(body.status!==0)throw new Error('腾讯位置服务错误 '+Number(body.status))
  return body
}
function loc(o){
  if(!o||!Number.isFinite(o.lat)||!Number.isFinite(o.lng)||Math.abs(o.lat)>90||Math.abs(o.lng)>180)throw new Error('invalid')
  return o.lat.toFixed(6)+','+o.lng.toFixed(6)
}
const places=r=>r.data.filter(x=>x.location).map(x=>({name:x.title,address:x.address,...x.location}))
// Explicit opt-in only. Never forward any Tencent credential to OSM services.
const osmCache=new Map()
let nextRequest=0
async function alternative(d){
  const points=[d.from,d.to].map(q=>loc(q).split(',').reverse().join(',')).join(';')
  if(osmCache.has(points))return osmCache.get(points)
  if(nextRequest>Date.now())throw new Error('busy')
  nextRequest=Date.now()+1100
  const headers={'User-Agent':'AirlinkSimulation/1.0 (https://github.com/114514xzx/airlink-simulation)'}
  const route=await fetch('https://router.project-osrm.org/route/v1/driving/'+points+'?overview=full&geometries=geojson',{headers,signal:AbortSignal.timeout(14000)})
  const line=(await route.json()).routes[0].geometry.coordinates
  const result={line,rows:[],partial:false}
  try{
    const lat=line.map(q=>q[1]),lng=line.map(q=>q[0])
    const bbox=[Math.min(...lat)-.012,Math.min(...lng)-.012,Math.max(...lat)+.012,Math.max(...lng)+.012]
    if((bbox[2]-bbox[0])*(bbox[3]-bbox[1])>18)throw Error('large')
    const data='[out:json][timeout:20];nwr["highway"~"^(services|rest_area)$"]('+bbox.map((x,i)=>(i<2?Math.floor(x*10):Math.ceil(x*10))/10).join(',')+');out center;'
    const stops=await fetch('https://overpass-api.de/api/interpreter?'+new URLSearchParams({data}),{headers,signal:AbortSignal.timeout(18000)})
    const body=await stops.json()
    result.partial=!!body.remark
    result.rows=body.elements.map(o=>({name:o.tags.name||'沿途停车区',lat:(o.center||o).lat,lng:(o.center||o).lon}))
  }catch{result.partial=true}
  if(osmCache.size>=24)osmCache.delete(osmCache.keys().next().value)
  osmCache.set(points,result)
  return result
}
async function api(type,d){
  if(type==='/api/usage')return {...counts}
  if(type==='/api/alternative')return alternative(d)
  if(type==='/api/settings')return config.status()
  if(type==='/api/settings/save')return config.save(d)
  if(type==='/api/map')return config.browser()
  if(d.sourceId&&d.sourceId!==config.provider||d.mapRevision!==undefined&&d.mapRevision!==config.revision)throw Error('outdated')
  // Bind every request in a batch to the same provider and credential revision.
  const revision=config.revision
  const checked=(url,body)=>{
    if(revision!==config.revision)throw Error('outdated')
    return query(url,body)
  }
  if(config.provider==='amap')return amap.api(type,d,checked)
  if(!config.get().jsKey&&!config.get().webKey)throw new Error('missing')
  if(type==='/api/search'&&typeof d.q==='string'&&d.q.length<=80&&d.q.trim()){
    return places(await checked('/ws/place/v1/suggestion',{keyword:d.q.trim(),page_size:10}))
  }
  if(type==='/api/drive'||type==='/api/city'){
    const city=type==='/api/city'
    const data={from:loc(d.from),to:loc(d.to)}
    if(city){
      if(!Array.isArray(d.via)||!d.via.length||d.via.length>8)throw Error('invalid')
      Object.assign(data,{waypoints:d.via.map(loc).join(';'),policy:'LEAST_TIME,REAL_TRAFFIC,AVOID_HIGHWAY',get_speed:1})
    }
    const result=await checked('/ws/direction/v1/driving/',data)
    const route=result.result.routes[0]
    const poly=route.polyline.slice()
    for(let i=2;i<poly.length;i++)poly[i]=poly[i-2]+poly[i]/1e6
    const line=[]
    for(let i=0;i<poly.length;i+=2)line.push([poly[i+1],poly[i]])
    if(!city)return {line,duration:route.duration}
    if(route.toll>0||route.steps?.some(s=>/高速|快速路|隧道|匝道|盘山路|林道/.test(s.road_name)))throw Error('invalid')
    const speeds=(route.speed||[]).filter(s=>s.speed>0&&Array.isArray(s.polyline_idx))
      .map(s=>({start:Math.floor(s.polyline_idx[0]/2),end:Math.floor(s.polyline_idx[1]/2),speed:s.speed}))
    return {line,duration:route.duration,speeds}
  }
  if(type==='/api/stops'){
    let boundary
    if(Array.isArray(d.path)&&d.path.length>=2&&d.path.length<=64)
      boundary='along('+d.path.map(loc).join(';')+',1000)'
    else boundary='rectangle('+loc(d.sw)+','+loc(d.ne)+')'
    const page=d.page??1
    if(!Number.isInteger(page)||page<1||page>10)throw new Error('invalid')
    const rows=[],more=[]
    for(const keyword of ['服务区','停车区']){
      if(page>1&&!d.more?.includes(keyword))continue
      try{
        const result=await checked('/ws/place/v1/search',{keyword,boundary,page_size:20,page_index:page})
        rows.push(...places(result))
        if(result.count>20*page&&result.data.length>=20)more.push(keyword)
      }catch(error){
        if(!rows.length)throw error
        return {rows,partial:true,reason:error.message.includes('121')?'121':'incomplete'}
      }
    }
    return {rows,more,partial:more.length>0}
  }
  throw new Error('invalid')
}
function serve(port=4387){
  return http.createServer(async(req,res)=>{
    const host='127.0.0.1:'+req.socket.localPort
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Frame-Options','DENY')
    res.setHeader('X-Content-Type-Options','nosniff')
    if(req.headers.host!==host||req.headers.origin&&req.headers.origin!=='http://'+host){
      res.writeHead(403);return res.end()
    }
    if(req.url.startsWith('/_AMapService/'))return proxy(req,res,config)
    if(req.url==='/api/settings/save'&&req.headers.origin!=='http://'+host){res.writeHead(403);return res.end()}
    if(req.method==='GET'&&['/','/index.html'].includes(req.url)){
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
      return fs.createReadStream(path.join(root,'index.html')).pipe(res)
    }
    if(req.method!=='POST'||req.headers['content-type']!=='application/json'||!req.url.startsWith('/api/')){
      res.writeHead(404);return res.end()
    }
    res.setHeader('Content-Type','application/json; charset=utf-8')
    try{
      let body=''
      req.setEncoding('utf8')
      for await(const part of req){body+=part;if(body.length>6144)throw new Error('invalid')}
      res.end(JSON.stringify(await api(req.url,JSON.parse(body))))
    }catch(e){
      res.statusCode=502
      const issues={
        busy:'请稍后再试',missing:'请在设置中填写腾讯地图 Key',amapWeb:'请在设置中填写高德 Web 服务 Key',
        noBrowserKey:'请填写所选地图的浏览器 Key',writeSettings:'无法保存，请检查项目目录的写入权限',
        format:'Key 或密钥的格式不正确',outdated:'地图配置已更新，请刷新后重试',
        noCity:'未找到符合条件的普通道路环线',badGeometry:'地图服务未返回完整路线',
        '高德服务错误 10001':'高德 Key 无效（10001）','高德服务错误 10003':'高德今日配额已用尽（10003）',
        '高德服务错误 10009':'请使用高德 Web 服务类型的 Key（10009）'
      }
      const message=Object.hasOwn(issues,e.message)?issues[e.message]:
        /^(腾讯位置服务|高德服务)错误 \d+$/.test(e.message)?e.message:'请求失败，请检查网络或地点'
      res.end(JSON.stringify({error:message}))
    }
  }).listen(port,'127.0.0.1')
}
if(require.main===module){
  // A stable loopback origin keeps the user's layout available after restart.
  const server=serve(9036)
  server.once('error',error=>{
    if(error.code!=='EADDRINUSE')throw error
    server.listen(0,'127.0.0.1')
  })
  server.on('listening',()=>{
    const url='http://127.0.0.1:'+server.address().port+'/'
    console.log('Airlink  '+url+'   Ctrl+C to stop')
    if(process.argv.includes('--open'))require('node:child_process').spawn('explorer.exe',[url],{windowsHide:true})
  })
}
module.exports={serve,api}
