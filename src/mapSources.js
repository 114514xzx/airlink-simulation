export const localService=location.protocol==='http:'&&location.hostname==='127.0.0.1'
const offlineKey='airlink.offline.v1'
export let online=localService
try{if(localStorage.getItem(offlineKey)==='1')online=false}catch{}
export function setOfflineMap(offline){
  online=localService&&!offline
  if(localService)try{localStorage.setItem(offlineKey,offline?'1':'0')}catch{}
}
const cache=new Map()
let browser=null,loading
export let mapName='腾讯'
export async function api(name,body={}){
  const data=name==='map'||name.startsWith('settings')?body:{
    ...body,sourceId:browser?.provider||'tencent',mapRevision:browser?.revision||0
  }
  const cached=['search','drive','stops','city','alternative'].includes(name)
  const id=cached?name+JSON.stringify(data):null
  if(cached&&cache.get(id)?.until>Date.now())return cache.get(id).result
  const result=await fetch('/api/'+name,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),
    signal:AbortSignal.timeout(name==='map'||name==='settings'?3500:35000)
  }).then(r=>r.json()).catch(()=>{throw Error('请双击「启动地图服务.cmd」开启在线服务')})
  if(result.error)throw Error(result.error.includes('121')?'腾讯今日配额已用尽（121）':result.error)
  if(cached)cache.set(id,{until:Date.now()+1800000,result})
  return result
}
export async function prepareMaps(){
  if(!online)return
  try{
    browser=await api('map')
    mapName=browser.provider==='amap'?'高德':'腾讯'
  }catch{browser=null}
}
export function sdk(){
  if(!online)return null
  if(!browser?.key)throw Error('请在设置中配置'+mapName+'地图 Key')
  return loading??=loadSDK().catch(e=>{loading=null;throw e})
}
function loadSDK(){
  const gaode=browser.provider==='amap'
  const read=()=>gaode?window.AMap:window.TMap
  if(read()?.Map)return Promise.resolve(read())
  if(gaode&&browser.proxy)window._AMapSecurityConfig={serviceHost:location.origin+'/_AMapService'}
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script')
    const fail=()=>{clearTimeout(timer);script.remove();reject(Error(mapName+'底图未能加载，请检查 Key'))}
    const timer=setTimeout(fail,14000)
    script.onload=()=>{if(!read()?.Map)return fail();clearTimeout(timer);resolve(read())}
    script.onerror=fail
    script.src=(gaode?'https://webapi.amap.com/maps?v=2.0&key=':'https://map.qq.com/api/gljs?v=1.exp&key=')+encodeURIComponent(browser.key)
    document.head.appendChild(script)
  })
}
// Both SDKs consume GCJ-02. The rest of the simulator uses named lat/lng
// fields so the two SDKs' opposite constructor orders never leak into routing.
export function mountBasemap(lib,el,center,zoom,pick,redraw){
  const gaode=browser.provider==='amap'
  const point=q=>gaode?new lib.LngLat(q.lng,q.lat):new lib.LatLng(q.lat,q.lng)
  const map=new lib.Map(el,{center:point(center),zoom,viewMode:'2D',showControl:false,
    rotateEnable:false,pitchEnable:false,pitch:0,rotation:0,...(gaode?{zooms:[3,20],resizeEnable:true,animateEnable:false,doubleClickZoom:false}:{})})
  // AMap coalesces rapid clicks into a zoom gesture, even at separate
  // locations. Resolve each tap independently while leaving drags to the SDK.
  const listeners=new AbortController()
  if(gaode){
    let down
    const on=(type,fn)=>el.addEventListener(type,fn,{capture:true,signal:listeners.signal})
    on('pointerdown',e=>{
      down=e.isPrimary&&e.button===0?{x:e.clientX,y:e.clientY,id:e.pointerId}:null
    })
    const moved=e=>Math.hypot(e.clientX-down.x,e.clientY-down.y)>5
    on('pointermove',e=>{if(down&&moved(e))down=null})
    on('pointercancel',()=>{down=null})
    on('pointerup',e=>{
      if(!down||down.id!==e.pointerId||moved(e))return
      down=null
      const box=el.getBoundingClientRect()
      const q=map.containerToLngLat(new lib.Pixel(e.clientX-box.left,e.clientY-box.top))
      pick({lat:q.getLat(),lng:q.getLng()})
    })
  }else map.on('click',({latLng:q})=>pick({lat:q.getLat(),lng:q.getLng()}))
  const events=gaode?['mapmove','zoomchange','resize','complete','moveend']:['center_changed','zoom_changed','bounds_changed','tilesloaded']
  for(const name of events)map.on(name,redraw)
  return {
    getZoom:()=>map.getZoom(),
    setZoom:z=>gaode?map.setZoom(z,true):map.setZoom(z),
    setView(q,z){
      if(gaode)map.setZoomAndCenter(z,point(q),true)
      else{
        if(Math.abs(map.getZoom()-z)>.008)map.setZoom(z)
        map.setCenter(point(q))
      }
    },
    project(q){
      const pixel=gaode?map.lngLatToContainer(point(q)):map.projectToContainer(point(q))
      return {x:pixel.x??pixel.getX(),y:pixel.y??pixel.getY()}
    },
    destroy:()=>{listeners.abort();map.destroy()}
  }
}
