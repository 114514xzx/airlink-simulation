// Loopback only. Serve the browser key for GL. Keep WebService signing here.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http')
const {createHash}=require('node:crypto')
const root=path.resolve(__dirname,'..')
const env=path.join(root,'.env.local')
if(fs.existsSync(env))process.loadEnvFile(env)
const {TENCENT_MAP_KEY:key,TENCENT_MAP_SECRET:secret}=process.env
// Cache identical requests across tabs, including requests still in flight.
// Only aggregate counts are exposed. No API keys or locations enter the log.
const pending=new Map(),cache=new Map(),blocked=new Map()
const counts={drive:0,search:0,stops:0,hits:0,prevented:0}
function query(endpoint,data){
  const type=endpoint.includes('driving')?'drive':endpoint.includes('suggestion')?'search':'stops'
  const id=JSON.stringify([endpoint,data])
  const hit=cache.get(id),now=Date.now()
  if(hit?.expires>now){counts.hits++;return hit.value}
  if(pending.has(id)){counts.hits++;return pending.get(id)}
  if(blocked.get(type)>now){counts.prevented++;throw new Error('腾讯位置服务错误 121')}
  counts[type]++
  const task=send(endpoint,data).then(value=>{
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
async function send(endpoint,data){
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
  if(!key)throw new Error('missing')
  if(type==='/api/map')return {key}
  if(type==='/api/search'&&typeof d.q==='string'&&d.q.length<=80&&d.q.trim()){
    return places(await query('/ws/place/v1/suggestion',{keyword:d.q.trim(),page_size:10}))
  }
  if(type==='/api/drive'){
    const result=await query('/ws/direction/v1/driving/',{from:loc(d.from),to:loc(d.to)})
    const route=result.result.routes[0]
    const poly=route.polyline
    for(let i=2;i<poly.length;i++)poly[i]=poly[i-2]+poly[i]/1e6
    const line=[]
    for(let i=0;i<poly.length;i+=2)line.push([poly[i+1],poly[i]])
    return {line,duration:route.duration}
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
        const result=await query('/ws/place/v1/search',{keyword,boundary,page_size:20,page_index:page})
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
      res.end(JSON.stringify({error:e.message==='busy'?'请稍后再试':e.message==='missing'?'本机尚未配置腾讯地图 Key':/^腾讯位置服务错误 \d+$/.test(e.message)?e.message:'请求失败，请检查网络或地点'}))
    }
  }).listen(port,'127.0.0.1')
}
if(require.main===module){
  const server=serve(0)
  server.on('listening',()=>{
    const url='http://127.0.0.1:'+server.address().port+'/'
    console.log('Airlink  '+url+'   Ctrl+C to stop')
    if(process.argv.includes('--open'))require('node:child_process').spawn('explorer.exe',[url],{windowsHide:true})
  })
}
module.exports={serve,api}
