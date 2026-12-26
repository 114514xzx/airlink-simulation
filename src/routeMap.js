import {cameraMotion,cameraTarget,geographic,world} from './camera'
import L from 'leaflet'
import {point,demo,toWgs,fromWgs,gap} from './trip'
import {toLL,jamLimit} from './engine'
import ground from '../assets/terrain.webp'
import truck from '../assets/truck.png'
import scout from '../assets/u1.png'
import drone from '../assets/u2.png'
import droneB from '../assets/u3.png'

export const online=location.protocol==='http:'&&location.hostname==='127.0.0.1'
const cache=new Map()
export async function api(name,body={}){
  const id=name+JSON.stringify(body)
  if(cache.get(id)?.until>Date.now())return cache.get(id).result
  const result=await fetch('/api/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).then(r=>r.json()).catch(()=>{throw Error('请双击「启动腾讯地图.cmd」开启在线服务')})
  if(result.error)throw Error(result.error.includes('121')?'腾讯今日配额已用尽（121）':result.error)
  if(name!=='map'&&name!=='usage')cache.set(id,{until:Date.now()+1800000,result})
  return result
}
let loading
function sdk(){
  return loading??=loadSDK().catch(e=>{loading=null;throw e})
}
async function loadSDK(){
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
// Light basemap uses dark type on white labels. Keep all scene geometry intact.
const mapInk={
  '#68f6da':'#007869','#b1cdff':'#275baf','#ffa171':'#a84d0e',
  '#ff9e8e':'#bd392a','#ffec8a':'#8a5406','#87e9f9':'#096c87','#ffe2a4':'#86550c'
}
const ll=q=>[q.lat,q.lng]
const icons=[truck,scout,drone,droneB].map(url=>{const img=new Image();img.src=url;return img})
export function createMap(el,canvas,live,click,status,open){
  let map,qq,frame,dirty=true,track=false,disposed=false,project,last,context,route,path,jam,clip
  const terrain=live.current.s.trip.g.g70
  const motion=cameraMotion(matchMedia('(prefers-reduced-motion: reduce)'))
  const space=el.parentElement.querySelector('.usable')
  let lastView,drag
  function follow(v){
    track=v;last=0;lastView=null;motion.clear()
    live.current.onFollow(v)
    if(v&&map)moveCamera(performance.now(),true)
  }
  const stop=()=>follow(false)
  const down=e=>{drag=[e.clientX,e.clientY]}
  const move=e=>{
    if(drag&&e.buttons&&Math.hypot(e.clientX-drag[0],e.clientY-drag[1])>4){drag=null;stop()}
  }
  el.addEventListener('wheel',stop,{passive:true})
  el.addEventListener('pointerdown',down)
  el.addEventListener('pointermove',move)
  el.addEventListener('dblclick',stop)
  const invalidate=()=>{dirty=true}
  const size=()=>[el.clientWidth,el.clientHeight]
  const tp=q=>new qq.LatLng(q.lat,q.lng)
  function view(q,z,tracking=false){
    if(!map)return
    if(terrain)q=toWgs(q)
    const origin=world(q)
    const targetX=space.clientWidth*(tracking ? .445 : .5)
    const targetY=tracking?space.offsetTop+space.clientHeight*.51:el.clientHeight/2
    const factor=2**z
    q=geographic({x:origin.x+(el.clientWidth/2-targetX)/factor,y:origin.y+(el.clientHeight/2-targetY)/factor})
    if(qq){
      if(Math.abs(map.getZoom()-z)>.008)map.setZoom(z)
      map.setCenter(tp(q))
    }
    else map.setView(ll(q),z,{animate:false})
    dirty=true
  }
  function moveCamera(now,force=false){
    const {s,p}=live.current
    if(!s.trip||!map||!space.clientWidth)return
    const next=motion.step(cameraTarget(s,p,space.clientWidth,space.clientHeight),now)
    const factor=2**next.z
    // Do not refresh the SDK for imperceptible subpixel movement.
    if(!force&&lastView&&Math.hypot(next.x-lastView.x,next.y-lastView.y)*factor<.65&&Math.abs(next.z-lastView.z)<.012)return
    lastView=next;last=now
    view(geographic(next),next.z,true)
  }
  function fit(g){
    stop()
    if(!g||!map)return
    const lng=g.pts.map(q=>q.lng),lat=g.pts.map(q=>q.lat)
    const w=el.parentElement.querySelector('.usable').clientWidth,h=el.clientHeight,east=Math.max(...lng),west=Math.min(...lng),south=Math.min(...lat),north=Math.max(...lat)
    const zoom=Math.min(16,Math.log2(360/256*Math.min((w-180)/(east-west||.001),(h-345)*Math.cos(north*Math.PI/180)/(north-south||.001))))
    view({lat:(north+south)/2-(north-south)*4/Math.max(100,h-345),lng:(east+west)/2},Math.max(3,zoom))
  }
  function leaflet(){
    qq=null
    el.replaceChildren()
    map=L.map(el,{attributionControl:false,zoomControl:false,zoomSnap:0,zoomAnimation:false,minZoom:4,maxZoom:18})
    if(terrain)L.imageOverlay(ground,L.latLngBounds(toLL([96,384]),toLL([1152,1152]))).addTo(map)
    map.on('click',e=>pick(terrain?fromWgs(e.latlng.lat,e.latlng.lng):e.latlng));map.on('move zoom resize',invalidate)
    project=q=>map.latLngToContainerPoint(ll(terrain?toWgs(q):q))
  }
  // The icon moves vertically during descent while its geographic position
  // stays on the roof. Use the same screen coordinates for hit testing.
  function spritePoint(q,d){
    const {x,y}=project(q)
    if(d?.mode==='land')return {x:x+((d.i-1)*20-6)*(1-d.alt),y:y-54*d.alt-11*(1-d.alt)}
    if(d?.mode==='return'){
      const near=Math.max(0,1-gap(q,live.current.s.truck)/260)
      return {x,y:y-54*d.alt*near*near*(3-2*near)}
    }
    return {x,y}
  }
  function pick(q){
    const {s}=live.current
    if(live.current.pick){click(q);return}
    const target=project(q)
    const units=[s.truck,...s.drones.map(d=>d.mode==='aboard'?null:d.xy)]
    for(let i=units.length-1;i>=0;i--){
      if(!units[i])continue
      const pos=spritePoint(units[i],s.drones[i-1])
      if(Math.hypot(pos.x-target.x,pos.y-target.y)<26){open(i);break}
    }
  }
  async function init(){
    try{
      qq=terrain?null:await sdk()
      if(disposed)return
      if(qq){
        map=new qq.Map(el,{center:tp(demo.at(0)),zoom:8,viewMode:'2D',showControl:false})
        project=q=>map.projectToContainer(tp(q))
        map.on('click',e=>pick(point([e.latLng.getLng(),e.latLng.getLat()])))
        for(const ev of ['center_changed','zoom_changed','bounds_changed','tilesloaded'])map.on(ev,invalidate)
        status('腾讯地图')
      }else{leaflet();status(terrain?'闽江沿线地形 · © OpenStreetMap · USGS':'离线路网示意')}
    }catch(e){
      if(disposed)return
      leaflet();status((e.message||'腾讯底图不可用')+' · 线路示意')
    }
    if(!live.current.s.trip)return
    if(track)moveCamera(performance.now(),true)
    else fit(live.current.s.trip.g)
    frame=requestAnimationFrame(draw)
  }
  const ro=new ResizeObserver(()=>{invalidate();lastView=null;if(map&&!qq)map.invalidateSize()})
  ro.observe(el)
  function draw(now){
    frame=requestAnimationFrame(draw)
    const {s,p,first,tab,layers}=live.current
    if(!s.trip)return
    const {g,a,b,drops}=s.trip
    if(track&&(s.running||s.phase==='end')&&now-last>=32)moveCamera(now)
    const windy=(layers.wind||tab==='wind')&&p.wind>0
    if(!windy&&!dirty&&!s.running&&context===s&&route===s.trip&&clip===first)return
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
    if(!qq&&!terrain&&g!==demo)stroke(demo.pts.map(project),'#556a7a',3)
    if(qq){
      stroke(path,'#ffffffeb',8)
      stroke(path,'#008f83',4.5)
    }else{stroke(path,'#0b364e',8);stroke(path,'#30dec1',4)}
    if(layers.traffic||tab==='traffic'){
      stroke(jam,qq?'#fff':'#542f3b',10)
      const traffic=qq?['#008f83','#df8a0b','#e34b3e']:['#30dec1','#fabe53','#ff6857']
      stroke(jam,traffic[p.flow>=jamLimit?2:p.flow>=1000?1:0],6)
      stroke(jam,'#ffffffaa',2,[2,18])
    }
    if(windy){
      const rad=p.dir*Math.PI/180,dx=-Math.sin(rad),dy=Math.cos(rad)
      const n=tab==='wind'?240:65
      for(let i=0;i<n;i++){
        const t=now*.005*p.wind+i*31
        const x=((i*137+dx*t)%w+w)%w,y=((i*177+dy*t)%h+h)%h
        stroke([{x,y},{x:x+dx*(6+p.wind),y:y+dy*(6+p.wind)}],qq?(tab==='wind'?'#27769374':'#447d9026'):'#a7dcfa55',1.5)
      }
    }
    const labels=[]
    function pin(q,color,text,side=1,offset=0){
      const {x,y}=project(q)
      if(x<-20||y<-20||x>w+20||y>h+20)return
      const ink=qq?mapInk[color]:color
      c.beginPath();c.arc(x,y,5,0,Math.PI*2);c.fillStyle=ink;c.fill();c.lineWidth=2;c.strokeStyle=qq?'white':'#0a2639';c.stroke()
      if(!text||!layers.labels)return
      c.font='600 12px "Microsoft YaHei", sans-serif'
      const width=c.measureText(text).width+20
      const left=Math.max(4,Math.min(w-width-4,x+(side===1?13:-width-13)))
      let top=y-13+offset
      for(let k=0;k<16&&labels.some(r=>r[0]<left+width&&left<r[0]+r[2]&&Math.abs(top-r[1])<29);k++)top+=29
      if(top>h-28||top<0)return
      labels.push([left,top,width])
      stroke([{x,y},{x:left+(side===1?0:width),y:top+13}],ink,1.5)
      c.save()
      c.beginPath();c.roundRect(left,top,width,26,9)
      if(qq){
        c.shadowColor='#24456138';c.shadowBlur=7;c.shadowOffsetY=2
        c.fillStyle='#fffffff7';c.fill();c.shadowColor='transparent'
        c.lineWidth=1;c.strokeStyle=ink+'38';c.stroke()
      }else{c.fillStyle='#082535ee';c.fill()}
      c.fillStyle=ink;c.fillText(text,left+10,top+17)
      c.restore()
    }
    pin(g.at(0),'#68f6da','起点',-1);pin(g.at(g.length),'#b1cdff','终点',-1)
    const congested=p.flow>=jamLimit
    if(congested||live.current.pick){
      pin(g.at(a),'#ffa171',map.getZoom()>=11?'队尾':'',-1,-44)
    }
    if(congested||live.current.pick||s.report)pin(g.at(b),'#ff9e8e',s.report?'已回传定位':'拥堵前端',1,-38)
    if(first!=null)pin(g.at(first),'#ffec8a','区间端点',-1)
    drops.forEach((q,i)=>pin(q,'#87e9f9','配送 '+(i+1),-1,i*14-13))
    for(const q of g.stops)pin(g.at(q.m),'#ffe2a4',q.name,1)
    const close=Math.min(1,Math.max(0,(map.getZoom()-14)/3))
    const ink=['#f79e32','#159789','#5086f2']
    if(layers.flights)for(const d of s.drones)if(d.mode!=='aboard'&&d.aim)
      stroke([spritePoint(d.xy,d),project(d.aim)],ink[d.i],3,[7,7])
    function sprite(q,i){
      const d=s.drones[i-1],{x,y}=spritePoint(q,d),img=icons[i]
      const landing=d?.mode==='land'
      const k=i?(46+close*26)*(landing ? .4+.6*d.alt : 1):52+close*58
      if(img.naturalWidth){
        c.shadowColor='#001521ab';c.shadowBlur=7
        c.drawImage(img,x-k/2,y-k*.31,k,k*.62)
        c.shadowBlur=0
      }
      if((d?.mode==='return'||landing)&&layers.labels){
        const label='U-0'+i+(landing?' · 降落中':'')
        c.save()
        c.font='600 12px "Microsoft YaHei", sans-serif';c.textAlign='center'
        const width=c.measureText(label).width+18
        const left=x-width/2,top=y-k*.31-32
        c.fillStyle=qq?'#fffffff7':'#082535f5';c.shadowColor='#05203638';c.shadowBlur=7
        c.beginPath();c.roundRect(left,top,width,24,8);c.fill()
        c.shadowBlur=0;c.fillStyle=qq?'#103649':'#e2f9ff'
        c.fillText(label,x,top+16)
        if(landing){
          c.lineWidth=3;c.lineCap='round';c.strokeStyle=ink[i-1]
          c.beginPath();c.moveTo(left+6,top+24);c.lineTo(left+6+(width-12)*(1-d.alt),top+24);c.stroke()
        }
        c.restore()
      }
    }
    if(layers.flights&&s.phase==='ready'){
      for(const [i,q] of drops.entries())stroke([project(g.at(b)),project(q)],i%2?'#5086f2':'#159789',2,[6,5])
    }
    sprite(s.truck||g.at(0),0)
    for(const d of s.drones)if(d.mode!=='aboard')sprite(d.xy,d.i+1)
  }
  init()
  function focus(q,z=14){stop();view(q,z)}
  return {fit,focus,locate:q=>focus(q),reset:()=>fit(live.current.s.trip.g),
    zoom:n=>{stop();if(map)map.setZoom(map.getZoom()+n)},
    follow,invalidate,
    destroy(){disposed=true;cancelAnimationFrame(frame);ro.disconnect();el.removeEventListener('wheel',stop);el.removeEventListener('pointerdown',down);el.removeEventListener('pointermove',move);el.removeEventListener('dblclick',stop);if(map)qq?map.destroy():map.remove()}}
}
