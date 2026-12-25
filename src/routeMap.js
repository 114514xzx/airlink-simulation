import L from 'leaflet'
import {point,demo} from './trip'
import truck from '../assets/truck.png'
import scout from '../assets/u1.png'
import drone from '../assets/u2.png'
import droneB from '../assets/u3.png'

export const online=location.protocol==='http:'&&location.hostname==='127.0.0.1'
const cache=new Map()
export async function api(name,body={}){
  const id=name+JSON.stringify(body)
  if(cache.has(id))return cache.get(id)
  const result=await fetch('/api/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).then(r=>r.json()).catch(()=>{throw Error('请双击「启动腾讯地图.cmd」开启在线服务')})
  if(result.error)throw Error(result.error.includes('121')?'腾讯今日配额已用尽（121）':result.error)
  if(name!=='map')cache.set(id,result)
  return result
}
async function sdk(){
  if(!online)return null
  if(window.TMap?.Map)return window.TMap
  const {key}=await api('map')
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script')
    const id=setTimeout(()=>reject(Error('腾讯底图加载超时')),12000)
    script.onload=()=>{clearTimeout(id);resolve(window.TMap)}
    script.onerror=()=>{clearTimeout(id);reject(Error('腾讯底图未能加载'))}
    script.src='https://map.qq.com/api/gljs?v=1.exp&key='+encodeURIComponent(key)
    document.head.appendChild(script)
  })
}
const ll=q=>[q.lat,q.lng]
const icons=[truck,scout,drone,droneB].map(url=>{const img=new Image();img.src=url;return img})
export function createMap(el,canvas,live,click,status){
  let map,qq,frame,dirty=true,track=false,disposed=false,project,last,context,route,path,jam,clip
  const invalidate=()=>{dirty=true}
  const size=()=>[el.clientWidth,el.clientHeight]
  const tp=q=>new qq.LatLng(q.lat,q.lng)
  function view(q,z){
    if(!map)return
    if(qq){map.setCenter(tp(q));map.setZoom(z)}
    else map.setView(ll(q),z,{animate:false})
    dirty=true
  }
  function fit(g){
    if(!g||!map)return
    const lng=g.pts.map(q=>q.lng),lat=g.pts.map(q=>q.lat)
    const [w,h]=size(),east=Math.max(...lng),west=Math.min(...lng),south=Math.min(...lat),north=Math.max(...lat)
    const zoom=Math.min(16,Math.log2(360/256*Math.min((w-180)/(east-west||.001),(h-270)*Math.cos(north*Math.PI/180)/(north-south||.001))))
    view({lat:(north+south)/2-(north-south)*36/Math.max(100,h-270),lng:(east+west)/2},Math.max(3,zoom))
  }
  function leaflet(){
    qq=null
    el.replaceChildren()
    map=L.map(el,{attributionControl:false,zoomControl:false,zoomSnap:.1,zoomAnimation:false,minZoom:4,maxZoom:18})
    map.on('click',e=>click(e.latlng));map.on('move zoom resize',invalidate)
    project=q=>map.latLngToContainerPoint(ll(q))
  }
  async function init(){
    try{
      qq=await sdk()
      if(disposed)return
      if(qq){
        map=new qq.Map(el,{center:tp(demo.at(0)),zoom:8,viewMode:'2D',showControl:false})
        project=q=>map.projectToContainer(tp(q))
        map.on('click',e=>click(point([e.latLng.getLng(),e.latLng.getLat()])))
        for(const ev of ['center_changed','zoom_changed','bounds_changed','tilesloaded'])map.on(ev,invalidate)
        status('腾讯地图')
      }else{leaflet();status('离线路网示意')}
    }catch(e){
      if(disposed)return
      leaflet();status((e.message||'腾讯底图不可用')+' · 线路示意')
    }
    fit(live.current.s.trip.g)
    frame=requestAnimationFrame(draw)
  }
  const ro=new ResizeObserver(()=>{invalidate();if(map&&!qq)map.invalidateSize()})
  ro.observe(el)
  function draw(now){
    frame=requestAnimationFrame(draw)
    const {s,p,first}=live.current
    const {g,a,b,drops}=s.trip
    if(track&&s.running&&now-(last||0)>380){
      last=now;view(s.truck||g.at(0),s.phase==='scout'||s.phase==='deliver'?12:11)
    }
    if(!dirty&&!s.running&&context===s&&route===s.trip&&clip===first)return
    context=s;clip=first
    const [w,h]=size(),ratio=Math.min(2,devicePixelRatio)
    const c=canvas.getContext('2d')
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
      canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)
    }
    c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,w,h)
    if(dirty||route!==s.trip){
      dirty=false;route=s.trip
      path=g.pts.map(project)
      jam=[g.at(a),...g.pts.filter(q=>q.m>a&&q.m<b),g.at(b)].map(project)
    }
    function stroke(points,color,width,dash=[]){
      c.beginPath();c.lineJoin='round';c.lineCap='round';c.setLineDash(dash);c.lineDashOffset=-s.time*.13
      points.forEach(({x,y},i)=>i?c.lineTo(x,y):c.moveTo(x,y))
      c.strokeStyle=color;c.lineWidth=width;c.stroke();c.setLineDash([])
    }
    if(!qq&&g!==demo)stroke(demo.pts.map(project),'#556a7a',3)
    stroke(path,'#0b364e',8);stroke(path,'#30dec1',4)
    stroke(jam,'#542f3b',10);stroke(jam,p.flow>=1600?'#ff6857':'#fabe53',6)
    const labels=[]
    function pin(q,color,text,side=1,offset=0){
      const {x,y}=project(q)
      if(x<-20||y<-20||x>w+20||y>h+20)return
      c.beginPath();c.arc(x,y,5,0,Math.PI*2);c.fillStyle=color;c.fill();c.lineWidth=2;c.strokeStyle='#0a2639';c.stroke()
      if(!text)return
      c.font='600 12px "Microsoft YaHei", sans-serif'
      const width=c.measureText(text).width+20
      const left=Math.max(4,Math.min(w-width-4,x+(side===1?13:-width-13)))
      let top=y-13+offset
      for(let k=0;k<16&&labels.some(r=>r[0]<left+width&&left<r[0]+r[2]&&Math.abs(top-r[1])<29);k++)top+=29
      if(top>h-28||top<0)return
      labels.push([left,top,width])
      stroke([{x,y},{x:left+(side===1?0:width),y:top+13}],color,1.5)
      c.fillStyle='#082535ee';c.beginPath();c.roundRect(left,top,width,26,9);c.fill()
      c.fillStyle=color;c.fillText(text,left+10,top+17)
    }
    pin(g.at(0),'#68f6da','起点',-1);pin(g.at(g.length),'#b1cdff','终点',-1)
    pin(g.at(a),'#ffa171',map.getZoom()>=11?'队尾':'',-1)
    pin(g.at(b),'#ff9e8e',s.report?'已回传定位':'拥堵前端',1,-22)
    if(first!=null)pin(g.at(first),'#ffec8a','区间端点',-1)
    drops.forEach((q,i)=>pin(q,'#87e9f9','配送 '+(i+1),-1,i*14-13))
    for(const q of g.stops)pin(g.at(q.m),'#ffe2a4',q.name,1)
    for(const d of s.drones)if(d.mode!=='aboard'&&d.aim)stroke([project(d.xy),project(d.aim)],['#f79e32','#159789','#5086f2'][d.i],3,[7,7])
    function sprite(q,i){
      const {x,y}=project(q),img=icons[i],k=i?46:52
      if(img.naturalWidth){
        c.shadowColor='#001521ab';c.shadowBlur=7
        c.drawImage(img,x-k/2,y-k*.31,k,k*.62)
        c.shadowBlur=0
      }
    }
    sprite(s.truck||g.at(0),0)
    for(const d of s.drones)if(d.mode!=='aboard')sprite(d.xy,d.i+1)
  }
  init()
  return {fit,focus:(q,z=14)=>view(q,z),zoom:n=>map&&view(qq?point([map.getCenter().getLng(),map.getCenter().getLat()]):map.getCenter(),map.getZoom()+n),
    follow:v=>{track=v;last=null},invalidate,
    destroy(){disposed=true;cancelAnimationFrame(frame);ro.disconnect();if(map)qq?map.destroy():map.remove()}}
}
