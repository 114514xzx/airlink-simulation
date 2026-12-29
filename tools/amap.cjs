// Convert AMap WebService data to the app's GCJ-02 map and driving model.
function coord(p){
  if(!Number.isFinite(p?.lng)||!Number.isFinite(p?.lat)||Math.abs(p.lng)>180||Math.abs(p.lat)>90)throw Error('invalid')
  return p.lng.toFixed(6)+','+p.lat.toFixed(6)
}
async function send(path,params,key){
  if(!key)throw Error('amapWeb')
  const url=new URL(path,'https://restapi.amap.com')
  url.search=new URLSearchParams({...params,key,output:'json'}).toString()
  const response=await fetch(url.href,{signal:AbortSignal.timeout(12000),redirect:'error'})
  const body=await response.json()
  if(String(body.status)!=='1')throw Error('高德服务错误 '+(Number(body.infocode)||0))
  return body
}
function places(response){
  return (response.pois||[]).flatMap(p=>{
    if(typeof p.location!=='string')return []
    const [lng,lat]=p.location.split(',').map(Number)
    if(!Number.isFinite(lng)||!Number.isFinite(lat)||!p.name)return []
    const address=[p.cityname,p.adname,p.address].filter(v=>typeof v==='string').join('')
    return [{name:p.name,address,lng,lat}]
  })
}
function decode(paths,city){
  for(const path of paths||[]){
    if(!path.steps?.length)continue
    if(city&&(Number(path.cost?.tolls)>0||path.steps.some(s=>/高速|快速路|隧道|匝道|盘山路|林道/.test(s.road_name||s.road))))continue
    const line=[],speeds=[]
    for(const step of path.steps){
      const start=Math.max(0,line.length-1)
      if(!step.polyline)throw Error('badGeometry')
      for(const pt of step.polyline.split(';')){
        if(!pt)continue
        const [lng,lat]=pt.split(',').map(Number)
        if(!Number.isFinite(lng)||!Number.isFinite(lat)||Math.abs(lng)>180||Math.abs(lat)>90)throw Error('badGeometry')
        if(line.at(-1)?.[0]!==lng||line.at(-1)?.[1]!==lat)line.push([lng,lat])
      }
      const speed=Number(step.step_distance)*3.6/Number(step.cost?.duration)
      if(city&&Number.isFinite(speed)&&speed>0&&start<line.length-1)speeds.push({start,end:line.length-1,speed})
    }
    if(line.length>=2)return {line,speeds,duration:Number(path.cost?.duration)||0}
  }
  throw Error(city?'noCity':'badGeometry')
}
async function api(type,d,query){
  if(type==='/api/search'&&typeof d.q==='string'&&d.q.trim()&&d.q.length<=80){
    return places(await query('/v5/place/text',{keywords:d.q.trim(),page_size:10,page_num:1}))
  }
  if(type==='/api/city'||type==='/api/drive'){
    const city=type==='/api/city'
    const params={origin:coord(d.from),destination:coord(d.to),strategy:city?40:32,ferry:1,show_fields:'cost,polyline'}
    if(city){
      if(!Array.isArray(d.via)||!d.via.length||d.via.length>8)throw Error('invalid')
      params.waypoints=d.via.map(coord).join(';')
    }
    const response=await query('/v5/direction/driving',params)
    return decode(response.route?.paths,city)
  }
  if(type==='/api/stops'){
    const points=d.path||[d.sw,d.ne],page=d.page??1
    if(!Array.isArray(points)||points.length<2||points.length>64||!Number.isInteger(page)||page<1||page>10)throw Error('invalid')
    points.forEach(coord)
    const xs=points.map(q=>q.lng),ys=points.map(q=>q.lat)
    // The client snaps the candidates to the road and keeps the 850 m corridor.
    const polygon=coord({lng:Math.min(...xs)-.012,lat:Math.max(...ys)+.012})+'|'+
      coord({lng:Math.max(...xs)+.012,lat:Math.min(...ys)-.012})
    const rows=[],more=[]
    for(const keywords of ['服务区','停车区']){
      if(page>1&&!d.more?.includes(keywords))continue
      try{
        const response=await query('/v5/place/polygon',{keywords,polygon,page_size:25,page_num:page})
        rows.push(...places(response))
        if(response.pois?.length===25||Number(response.count)>25*page)more.push(keywords)
      }catch(e){
        if(!rows.length)throw e
        return {rows,partial:true,reason:'incomplete'}
      }
    }
    return {rows,more,partial:more.length>0}
  }
  throw Error('invalid')
}
module.exports={send,api}
