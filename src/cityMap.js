import L from 'leaflet'
import {sdk,mountBasemap,mapName} from './mapSources'
import {localPoint} from './trip'
import {toLL,clamp} from './engine'
import {world,geographic,cityCameraTarget} from './camera'
import {zone,activeFlights,roofPads} from './cityEngine'
import {scenePoint,fromTencent,hub,metres,scaleAt,mapData,roadPieces,heading} from './cityNetwork'

const fills={wood:'#c9e4d3',grass:'#d8edd9',farmland:'#e5edda',sand:'#fbf0d6',residential:'#ebf0f5',industrial:'#e1e7ed',school:'#f9f0db',pitch:'#c1e6d6',water:'#a4d4f3',building:'#d5dfea'}
const widths={waterway:1.6,rail:1,service:1.2,minor:2,tertiary:3.5,secondary:4.5,primary:5.5,trunk:5,motorway:5}
function offlineStreets(){
  const paths={}
  for(const [type,lines] of Object.entries(mapData.features)){
    const path=paths[type]=new Path2D()
    for(const line of lines){
      line.forEach(([x,y],i)=>i?path.lineTo(x,y):path.moveTo(x,y))
      if(fills[type])path.closePath()
    }
  }
  return (c,project,k)=>{
    const a=project(hub.xy)
    c.save();c.translate(a.x,a.y);c.scale(k,k);c.translate(-hub.xy[0],-hub.xy[1])
    for(const [id,color] of Object.entries(fills)){
      if(paths[id]){c.fillStyle=color;c.fill(paths[id])}
    }
    for(const casing of [true,false])for(const [id,width] of Object.entries(widths)){
      if(!paths[id])continue
      c.lineWidth=(width+(casing?1.8:0))*Math.sqrt(k/3)/k
      c.strokeStyle=casing?'#d1dce5':({waterway:'#a4d4f3',rail:'#bfcdd6',primary:'#fff6d7',motorway:'#ffdfa2',trunk:'#ffefcc'})[id]||'#fff'
      c.stroke(paths[id])
    }
    c.restore()
    const used=[]
    function text(label,xy,angle,size,color){
      const {x,y}=project(xy)
      if(used.some(q=>Math.abs(x-q.x)<83&&Math.abs(y-q.y)<39))return
      used.push({x,y});c.save();c.translate(x,y);c.rotate(angle*Math.PI/180)
      c.textAlign='center';c.lineWidth=3;c.strokeStyle='#ffffffcb';c.fillStyle=color
      c.font='550 '+size+'px NotoLocal, Microsoft YaHei, sans-serif'
      c.strokeText(label,0,0);c.fillText(label,0,0);c.restore()
    }
    text('闽    江',[1314,1047],26,18,'#397caa')
    text('甘蔗街道',[1353,975],0,15,'#708a9c')
    text('竹岐乡',[1197,993],0,15,'#708a9c')
    text('荆溪镇',[1510,1078],0,15,'#708a9c')
    if(k>1.7)for(const [n,q,a] of mapData.labels)text(n,q,a,11,'#798fa3')
  }
}
export function cityMap(el,canvas,live,markers,status,onReady){
  let map,lib,disposed=false,frame,dirty=true,follow=false,last=0,view,target,drag,project,background
  const space=el.parentElement.querySelector('.usable')
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const point=q=>lib?localPoint(q):geographic({x:(3400+q[0]/384)/16,y:(1737+q[1]/384)/16})
  const invalidate=()=>{dirty=true}
  const manual=()=>{follow=false;view=target=null;live.current.onFollow(false)}
  const down=e=>{drag=[e.clientX,e.clientY]}
  const move=e=>{if(drag&&e.buttons&&Math.hypot(e.clientX-drag[0],e.clientY-drag[1])>3){drag=null;manual()}}
  el.addEventListener('wheel',manual,{passive:true})
  el.addEventListener('pointerdown',down)
  el.addEventListener('pointermove',move)
  el.addEventListener('dblclick',manual)
  el.addEventListener('keydown',manual)
  const bounds=(points,cap=16.8)=>{
    const w=space.clientWidth,h=space.clientHeight
    const xs=points.map(q=>q[0]),ys=points.map(q=>q[1])
    const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys)
    const scale=Math.min(Math.max(130,w-180)/Math.max(1,right-left),
      Math.max(120,h-215)/Math.max(1,bottom-top))
    return {xy:[(left+right)/2,(top+bottom)/2],z:clamp(Math.log2(Math.max(.0001,scale)*1.5)+12,3,cap)}
  }
  function fit(){
    manual()
    const s=live.current.s
    if(!s.stations.length){target={xy:s.center,z:13.6};return}
    target=bounds([s.center,...s.stations.flatMap(st=>[st.xy,...st.homes.map(o=>o.xy)]),...s.g.path.map(e=>e.a)])
  }
  function tracking(){
    return cityCameraTarget(live.current.s,space.clientWidth,space.clientHeight)
  }
  function camera(now){
    if(follow&&live.current.s.running)target=tracking()
    if(!target||now-last<32)return
    const next=target,dt=Math.min(100,now-last)
    last=now
    if(!view||reduced.matches)view=next
    else{
      // Shorten the pan delay in fast-forward so the truck cannot outrun it.
      const speed=live.current.p.speed
      const pan=1-Math.exp(-dt/(follow?280/Math.max(1,speed/2):130))
      const zoom=1-Math.exp(-dt/(follow?460:130))
      view={xy:view.xy.map((v,i)=>v+(next.xy[i]-v)*pan),z:view.z+(next.z-view.z)*zoom}
      if(metres(next.xy,view.xy)<1&&Math.abs(next.z-view.z)<.006)view=next
    }
    const {xy,z}=view
    const origin=world(point(xy)),factor=2**z
    const center=geographic({x:origin.x+(el.clientWidth/2-space.clientWidth*.475)/factor,
      y:origin.y+(el.clientHeight/2-space.offsetTop-space.clientHeight*(follow?.566:.53))/factor})
    if(lib)map.setView(center,z)
    else map.setView([center.lat,center.lng],z,{animate:false})
    if(view===target)target=null
    invalidate()
  }
  const observer=new ResizeObserver(()=>{
    if(!map)return
    if(!lib)map.invalidateSize()
    if(follow)target=tracking()
    else if(live.current.s.phase==='ready')fit()
    invalidate()
  })
  observer.observe(el)
  function leaflet(){
    lib=null;el.replaceChildren()
    map=L.map(el,{attributionControl:false,zoomControl:false,zoomSnap:0,zoomAnimation:false,minZoom:3,maxZoom:18})
    background=offlineStreets()
    map.on('move zoom resize',invalidate)
    map.on('click',e=>live.current.pick?.(scenePoint(e.latlng)))
    project=q=>map.latLngToContainerPoint(toLL(q))
  }
  async function init(){
    try{
      lib=await sdk()
      if(disposed)return
      if(lib){
        map=mountBasemap(lib,el,localPoint(live.current.s.center),14,q=>live.current.pick?.(fromTencent(q)),invalidate)
        project=q=>map.project(localPoint(q))
        status(mapName+'地图')
      }else{leaflet();status('离线街道')}
    }catch{
      if(disposed)return
      leaflet();status(mapName+'底图不可用 · 离线街道')
    }
    if(follow)target=tracking()
    else fit()
    frame=requestAnimationFrame(draw)
  }
  function place(key,q,offset=0,scale=1,dx=0){
    const node=markers.current[key]
    if(!node)return
    const {x,y}=project(q)
    node.style.transform='translate3d('+Math.round(x+dx)+'px,'+Math.round(y+offset)+'px,0) scale('+scale+')'
    const pin=key==='hub'||key.startsWith('site')
    const top=key==='hub'?148:85
    node.style.visibility=pin&&(y<top||y>space.offsetTop+space.clientHeight-16||x<45||x>space.clientWidth-42)?'hidden':'visible'
  }
  const c=canvas.getContext('2d')
  let base,baseG,rotation=0
  function draw(now){
    frame=requestAnimationFrame(draw)
    const {s,p,layers,draft,placing}=live.current
    if(follow&&s.phase==='end')fit()
    camera(now)
    if(!s.running&&!dirty&&s.g===baseG)return
    const w=el.clientWidth,h=el.clientHeight,ratio=Math.min(2,devicePixelRatio)
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
      canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);dirty=true
    }
    c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,w,h)
    c.lineJoin=c.lineCap='round'
    const k=2**(map.getZoom()-12)/1.5
    if(background){
      if(dirty||!base){
        base??=document.createElement('canvas')
        base.width=canvas.width;base.height=canvas.height
        const ctx=base.getContext('2d');ctx.scale(ratio,ratio)
        background(ctx,project,k)
      }
      c.drawImage(base,0,0,w,h)
    }
    const dot=(a,r,fill,stroke,width=1.5)=>{
      c.beginPath();c.arc(a.x,a.y,r,0,Math.PI*2);c.fillStyle=fill;c.fill()
      if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke()}
    }
    function line(pts,color,size,dashes=[]){
      c.beginPath();c.setLineDash(dashes);c.lineDashOffset=-s.time*.28
      pts.forEach(({x,y},i)=>i?c.lineTo(x,y):c.moveTo(x,y))
      c.lineWidth=size;c.strokeStyle=color;c.stroke();c.setLineDash([])
    }
    const center=project(s.center)
    const labels=[center,{x:center.x,y:center.y-47}]
    for(const st of s.stations){
      const pos=project(st.xy),sent=st.homes.length&&st.signed===st.homes.length
      if(layers.zones){
        const ink=sent?'#00896c':'#3379e2'
        c.setLineDash([4,5]);dot(pos,k*zone/scaleAt(st.xy[1]),ink+'12',ink+'85',1.6);c.setLineDash([])
        for(const home of st.homes){
          const pt=project(home.xy)
          dot(pt,7,home.done?'#00896c':'white',home.done?'white':ink)
          const pts=home.done?[[-3,0],[-1,2],[3,-2]]:[[-3,0],[0,-3],[3,0],[3,3],[-3,3],[-3,0]]
          line(pts.map(([x,y])=>({x:pt.x+x,y:pt.y+y})),home.done?'white':ink,1.4)
        }
      }
      if(!placing&&!s.issue&&layers.lines&&(!st.received||!st.landed)){
        const launch=project(st.launch||s.g.at(st.gate))
        if(!st.received)line([launch,pos],'#277aeaab',2,[6,6])
        if(!st.cargos)dot(launch,5,'#2175e3','#fff',2)
        if(st.prediction&&st.spares[0].mode==='incoming'){
          const aim=project(st.prediction.xy)
          dot(aim,10,'#ee811b35','#df7614');dot(aim,4,'#f58620','#fff')
        }
      }
      // Keep the geographic anchor visible when neighbouring sites share a label area.
      let offset=0
      for(const dy of [0,42,-42,84,-84,126,-126,168,-168]){
        const y=pos.y+dy
        if(y<85||y>space.offsetTop+space.clientHeight-16)continue
        if(labels.every(pt=>Math.abs(pt.x-pos.x)>126||Math.abs(pt.y-y)>37)){
          offset=dy;break
        }
      }
      if(offset){
        line([pos,{x:pos.x,y:pos.y+offset}],'#2869ba96',1.8)
        dot(pos,4,'#2869ba','#fff')
      }
      labels.push({x:pos.x,y:pos.y+offset})
      place('site'+st.id,st.xy,offset)
    }
    if(dirty||s.g!==baseG){
      baseG=s.g
      live.current.road=[...s.g.path.map(e=>project(e.a)),project(s.g.at(s.g.length))]
      dirty=false
    }
    const road=placing?[]:live.current.road
    line(road,'#18495530',12);line(road,'#ffffff',9)
    // Draw in travel order so the next pass stays visible on shared roads.
    for(const {i,from,to,color} of placing?[]:roadPieces(s.g,s.x,p,s.time)){
      const edge=s.g.path[i]
      const a=from===edge.m?road[i]:project(s.g.at(from))
      const b=to===edge.m+edge.len?road[i+1]:project(s.g.at(to))
      line([a,b],color,5.8)
    }
    if(draft){
      const [a,b]=[draft.from,draft.to].map(v=>v===''?null:clamp(Number(v)*1000,0,s.g.length))
      if(a!=null&&b!=null){
        const from=Math.min(a,b),to=Math.max(a,b)
        const section=road.filter((_,i)=>s.g.path[i]?.m>from&&s.g.path[i].m<to)
        line([project(s.g.at(from)),...section,project(s.g.at(to))],'#dc383ba6',10)
      }
      for(const m of [a,b])if(m!=null)dot(project(s.g.at(m)),7,'#da3737','white',2.5)
    }
    for(let m=210;!placing&&m<s.g.length;m+=scaleAt(s.truck[1])*69/k){
      const a=project(s.g.at(m-28)),b=project(s.g.at(m+28)),pos=project(s.g.at(m))
      c.save();c.translate(pos.x,pos.y);c.rotate(Math.atan2(b.y-a.y,b.x-a.x))
      line([{x:-3,y:-2},{x:1,y:0},{x:-3,y:2}],'white',1.65);c.restore()
    }
    place('hub',s.center)
    if(layers.range&&s.phase!=='end'){
      c.setLineDash([6,6]);dot(project(s.truck),k*p.range/scaleAt(s.truck[1]),'#00ae8f09','#008b7960');c.setLineDash([])
    }
    place('truck',s.truck)
    const delta=heading(s.g,s.x)-rotation
    rotation+=Math.atan2(Math.sin(delta),Math.cos(delta))
    markers.current.heading?.style.setProperty('transform','rotate('+rotation+'rad)')
    const truckPt=project(s.truck)
    const launch=s.launchChart&&s.stations.find(st=>st.dispatch===s.launchChart.start)
    // Account for both the resting card and its spring overshoot. The map and
    // the marker layer use local pixels, including when the page is scrolled.
    const card=launch&&space.parentElement.querySelector('.launch-card')
    const panel=card?.getBoundingClientRect(),origin=panel&&el.getBoundingClientRect()
    const left=panel&&Math.min(card.offsetLeft,panel.left-origin.left)
    const top=panel&&Math.min(card.offsetTop+space.offsetTop,panel.top-origin.top)
    for(const d of activeFlights(s)){
      const landing=d.mode==='landing',incoming=d.mode==='incoming',out=d.mode==='out'
      const grouped=landing||incoming||out
      const ink=landing||incoming?'#d67212':out?'#216fea':'#8050d2'
      const pt=project(d.xy)
      // Display the common formation as a screen-space chevron. On touchdown
      // each marker contracts to its own bay on the oriented vehicle.
      const spread=landing?d.alt:grouped?Math.min(1,d.alt*2):0
      const [padX,padY]=roofPads[d.slot],shrink=(1-spread)*.925
      const slotX=(padX*Math.cos(rotation)-padY*Math.sin(rotation))*shrink
      const slotY=(padX*Math.sin(rotation)+padY*Math.cos(rotation))*shrink
      const lift=landing?103*d.alt:incoming?d.alt*(48+55*clamp(1-metres(d.xy,s.truck)/275,0,1)):out?d.alt*74:26*d.alt
      // Keep outbound badges clear of the incoming group, the truck and
      // the wind panel. A dotted leader points to the simulated position.
      let shift=0,raise=0
      if(incoming&&launch?.spares.includes(d)){
        // Both groups cross the same corridor. Separate their screen
        // positions during approach, keeping the actual flight paths fixed.
        const gap=Math.hypot(pt.x-truckPt.x,pt.y-truckPt.y)
        const separation=clamp((s.time-launch.dispatch)/1.1,0,1)*clamp((320-gap)/115,0,1)
        const side=launch.xy[0]>=launch.launch[0]?1:-1
        const lane=side>0?-Math.min(gap,98):0
        shift=(truckPt.x+lane-pt.x)*separation
        raise=Math.max(0,pt.y-truckPt.y+103-lift)*separation
      }
      if(out){
        const side=d.aim[0]>=d.launch[0]?1:-1
        const gap=(pt.x-truckPt.x)*side
        const near=clamp(2-Math.abs(pt.y-lift-truckPt.y)/125,0,1)*clamp(1+gap/120,0,1)
        shift=side*Math.max(0,136-gap)*near*spread
      }
      if(panel&&(out||incoming)){
        // The outer two markers spread out before the formation has climbed.
        // Lift all three badges equally; leave the real flight path untouched.
        const margin=24*shrink+26*(.32+.68*spread)+6
        const right=pt.x+shift+42*spread+margin
        const bottom=pt.y-lift+23*spread+margin
        const nearCard=clamp(1+(right-left)/40,0,1)
        if(pt.y-lift<panel.bottom-origin.top+margin)
          raise=Math.max(raise,Math.min(bottom-top,pt.y-lift-78)*nearCard)
      }
      const dx=grouped?([0,-42,42][d.slot]*spread+slotX+shift):0
      const dy=(grouped?slotY+(d.slot?23:-4)*spread:0)-lift-raise
      if(d.aim&&layers.lines&&(!grouped||!d.slot)){
        line([pt,project(d.aim)],'white',5)
        line([pt,project(d.aim)],ink,3,[7,6])
      }
      if(lift>6&&(!grouped||!d.slot))line([pt,{x:pt.x+dx,y:pt.y+dy}],ink+'c9',1.8,[2,3])
      place(d.id,d.xy,dy,grouped?.32+.68*spread:1,dx)
    }
    // Enable the reveal only after drawing the map and placing its markers.
    if(onReady){onReady();onReady=null}
  }
  init()
  return {fit,invalidate,follow(value){
    follow=value;live.current.onFollow(value)
    target=value?tracking():null
  },locate(xy,z=16.6){manual();target={xy,z}},
  zoom(n){manual();if(map)map.setZoom(clamp(map.getZoom()+n,3,18))},
  destroy(){
    disposed=true;cancelAnimationFrame(frame);observer.disconnect()
    el.removeEventListener('wheel',manual);el.removeEventListener('pointerdown',down)
    el.removeEventListener('pointermove',move);el.removeEventListener('dblclick',manual)
    el.removeEventListener('keydown',manual)
    if(map)lib?map.destroy():map.remove()
  }}
}
