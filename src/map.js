import {cameraMotion,cameraTarget,geographic} from './camera'
import {fromWgs,toWgs} from './trip'
import L from 'leaflet'
import ground from '../assets/terrain.webp'
import {streetLayer,streetPlaces} from './streets'
import {ROUTE} from '../assets/route'
import {level,roadY,windVec,onRoad,position,colors,targets,flightPath,toLL,clamp,trafficZone,truckPosition,recoveryTarget,serviceBay,serviceLane,parked,METERS,distance as gapTo} from './engine'

const labels=[
  ['闽清县',137,620,17],['梅溪镇',225,702,15],['南泉村',228,827],['延洋村',237,926],['塔峰村',226,986],
  ['上湖',380,542],['梅埔村',293,695],['新民村',354,679],['白石垄',377,739],['龙兴',402,810],['上塘山',407,883],
  ['黎碗山',298,899],['大坑村',321,980],['福田村',388,461],['石湖村',416,597],['上西园',394,700],
  ['南坑村',461,1002],['石榴洋村',514,480],['洋石',549,635],['埕头村',569,720],['古洋村',482,820],
  ['南阳',582,807],['院埕村',680,475],['里厝',677,588],['大模村',632,977],['源口村',750,750],['金沙',766,827],
  ['奎石村',748,852],['鸿尾乡',735,894,16],['鸿尾村',674,905],['龙泉',770,971],['牛罗顶',773,1078],
  ['大目溪村',796,540],['上寨村',1024,554],['白沙镇',1049,696,16],['唐举村',1005,751],['火炬村',973,996],
  ['东洋',707,473],['浮山',889,462],['宝桥',755,541],
  ['闽  江',594,687,17,1,.85],['闽  江',890,667,17,1,.06],['闽  江',305,710,16,1,-.28],
  ['G70',333,725,12,2],['G70',848,816,12,2],['G316',515,654,11,2],['S308',827,666,11,2],['X114',731,936,11,2],['S211',744,630,11,2]
]
const nearLabels=[...labels,...streetPlaces.filter(([name])=>!labels.some(([id])=>id===name))]
export function mapEngine(el,canvas,live,refs,fail){
  const map=L.map(el,{zoomControl:false,attributionControl:false,zoomSnap:0,zoomDelta:.45,zoomAnimation:false,
    maxZoom:16,scrollWheelZoom:true,wheelPxPerZoomLevel:125,keyboardPanDelta:95,maxBoundsViscosity:1})
  map.on('click',e=>live.current.pick?.(fromWgs(e.latlng.lat,e.latlng.lng)))
  const bounds=L.latLngBounds(toLL([96,384]),toLL([1152,1152]))
  L.imageOverlay(ground,bounds,{pane:'tilePane',zIndex:0}).addTo(map)
  const online=streetLayer(bounds,fail)
  let street=false,timer,preview='',paths=[],scale=1,w=0,h=0,screen=0,vh=0
  const ctx=canvas.getContext('2d'),reduce=matchMedia('(prefers-reduced-motion: reduce)')
  function setBase(v){
    if(v===street)return
    street=v
    if(!reduce.matches)el.animate([{opacity:.55},{opacity:1}],{duration:320,easing:'ease-out'})
    if(street)online.addTo(map)
    else map.removeLayer(online)
  }
  let defaultZoom,head=0,follow=false,nextPan=0
  const camera=cameraMotion(reduce)
  function setFollow(v){
    follow=v;nextPan=0;camera.clear()
    live.current.onFollow(v)
    if(v){
      map.stop()
      if(!live.current.s.running)trackTruck(performance.now())
    }
  }
  map.on('dragstart dblclick',stopFollow)
  el.addEventListener('wheel',stopFollow,{passive:true})
  function stopFollow(){setFollow(false)}
  function reset(animate=false){
    stopFollow()
    const compact=w>760&&w<=960
    const sx=Math.min(screen/670,vh/367,compact?(vh-245)/180:Infinity)
    const min=Math.max(w/1056,h/768)*1.002
    // Keep the first delivery marker clear of the map controls below the floating tabs.
    const clearance=w<=760?88:126
    const room=Math.min((head+clearance)/210,(screen-59)/312)
    defaultZoom=12+Math.log2(1.5*Math.max(min,sx,room,(w-screen+100)/391))
    map.setMinZoom(12+Math.log2(1.5*min))
    const k=2**(defaultZoom-12)/1.5
    const inset=Math.max(10,clearance-vh/2+111*k)
    const center=toLL([(screen<480?605:594)+(w-screen)/2/k,705+((h-vh)/2-head-inset)/k])
    if(animate&&!reduce.matches){
      if(Math.abs(defaultZoom-map.getZoom())>.001||map.getCenter().distanceTo(center)>5)
        map.flyTo(center,defaultZoom,{duration:.45})
    }else map.setView(center,defaultZoom,{animate:false})
    map.setMaxBounds(bounds)
  }
  function measure(){
    map.invalidateSize(false)
    w=el.clientWidth;h=el.clientHeight
    const area=el.parentNode.querySelector('.usable').getBoundingClientRect()
    screen=area.width;vh=area.height;head=area.y-el.getBoundingClientRect().y
    const d=Math.min(2,window.devicePixelRatio||1)
    canvas.width=Math.floor(w*d);canvas.height=Math.floor(h*d)
    const keep=follow
    ctx.setTransform(d,0,0,d,0,0);reset()
    if(keep)setFollow(true)
  }
  measure()
  const ro=new ResizeObserver(()=>{clearTimeout(timer);timer=setTimeout(measure,60)})
  ro.observe(el)
  function locate(pt,zoom=false){
    stopFollow()
    const z=zoom?Math.min(defaultZoom+.63,15.8):map.getZoom()
    const k=2**(z-12)/1.5
    map.flyTo(toLL([pt[0]+(w-screen)/2/k,pt[1]+((h-vh)/2-head)/k]),z,{animate:!reduce.matches,duration:.65})
  }
  const cars=Array.from({length:112},(_,i)=>({x:120+((i*97.43)%991),lane:i%3===0?-1:1,id:i}))
  const motes=Array.from({length:500},(_,i)=>({x:(i*619.21)%1900,y:(i*437.73)%1100,life:i*.618%1}))
  let t=0,prev=0,frame,ox,oy
  const project=([x,y])=>[ox+x*scale,oy+y*scale]
  function move(id,[x,y],visible=true){
    const node=refs.current[id]
    if(!node)return
    const shown=visible&&x>-90&&x<w+90&&y>-80&&y<h+80
    node.style.visibility=shown?'visible':'hidden'
    if(shown)node.style.transform=`translate3d(${x}px,${y}px,0)`
  }
  function stroke(points,color,width,glow=0,dash=[],offset=0){
    ctx.save();ctx.lineWidth=width;ctx.strokeStyle=color;ctx.lineCap='round';ctx.lineJoin='round'
    if(glow){ctx.shadowColor=color;ctx.shadowBlur=glow}
    if(dash.length){ctx.setLineDash(dash);ctx.lineDashOffset=offset}
    ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));ctx.stroke();ctx.restore()
  }
  function rings(pt,color,r,count=2){
    ctx.save()
    for(let i=0;i<count;i++){
      const f=(t*.46+i/count)%1
      ctx.globalAlpha=.56*(1-f);ctx.strokeStyle=color;ctx.lineWidth=1.3
      ctx.beginPath();ctx.arc(...pt,r*(.42+.58*f),0,Math.PI*2);ctx.stroke()
      ctx.globalAlpha=.08*(1-f);ctx.fillStyle=color;ctx.fill()
    }
    ctx.restore()
  }
  function placeLabels(avoid){
    for (const [name,x,y,size=13,kind,angle=0] of street?nearLabels:labels){
      const [a,b]=project([x,y])
      if(a<22||b<head+10||a>screen-18||b>vh+head-10||avoid.some(([u,v,dx,dy])=>Math.abs(u-a)<dx&&Math.abs(v-b)<dy))continue
      if(scale<1.18&&!kind&&size<15&&(x+y)%2===0)continue
      if(street)avoid.push([a,b,59,21])
      ctx.save();ctx.translate(a,b);ctx.rotate(angle)
      ctx.font=`${size>=15?600:500} ${size}px Manrope,NotoLocal,"Microsoft YaHei",sans-serif`
      ctx.textAlign='center';ctx.textBaseline='middle'
      if(kind===2){
        const width=ctx.measureText(name).width+10
        ctx.beginPath();ctx.roundRect(-width/2,-9,width,18,3)
        ctx.fillStyle=name[0]==='G'?'#154e4b':'#29486c';ctx.fill()
        ctx.strokeStyle=name[0]==='G'?'#439083':'#5c7b98';ctx.stroke()
        ctx.fillStyle='#d5edec'
      }else{
        ctx.strokeStyle=street?'#ffffffe0':kind?'#184c70':'#0a1824bd';ctx.lineWidth=3;ctx.strokeText(name,0,0)
        ctx.fillStyle=street?(kind?'#1f6495':'#3e5865'):kind?'#87c7ef':size>=15?'#cad5de':'#9dabb9'
      }
      ctx.fillText(name,0,0);ctx.restore()
    }
  }
  function traffic(p,dt,focused){
    const l=level(p.flow),{begin:a,end:b}=trafficZone(p)
    const zones=[[100,a-55,0],[a-55,a,l?1:0],[a,b,l],[b,b+43,l?1:0],[b+43,1150,0]]
    const colors=['#28d5a4','#ffc04b','#ff6059']
    const width=clamp(scale*3.9,4.5,11)+(focused?3:0)
    const streetPoints=ROUTE.map(project)
    stroke(streetPoints,'#07131e',width+4)
    for(const [x1,x2,level] of zones){
      const part=streetPoints.slice(Math.max(0,Math.floor((x1-100)/2)),Math.ceil((x2-100)/2)+1)
      stroke(part,colors[level],width,level===2?15:6)
      stroke(part,'#ffffff55',1.1)
    }
    const n=clamp(Math.round(p.flow/23),19,105)
    const dens=1+.002*Math.max(0,p.flow-900)
    for(let i=0;i<n;i++){
      const car=cars[i]
      const approach=car.lane===1?clamp((car.x-a+48)/50,0,1)*clamp((b+20-car.x)/22,0,1):0
      const pace=16-approach*(l===2?14.6:l===1?7:1)
      car.x=102+(1040+car.x-102+dt*pace*car.lane)%1040
      const x=car.x
      const [u,v]=project(onRoad(x))
      if(u<0||u>w||v>h||v<0)continue
      ctx.save();ctx.translate(u,v);ctx.rotate(Math.atan2(roadY(x+1)-roadY(x-1),2))
      if(car.lane<0)ctx.rotate(Math.PI)
      const size=clamp(scale*3.8,5,14)*(focused?1.32:1)
      ctx.fillStyle='#0b1b26'
      ctx.beginPath();ctx.roundRect(-size*.65,width*.2-size*.31,size*1.3,size*.62,1.4);ctx.fill()
      ctx.fillStyle=i%4?'#e7f1fa':'#7f99b0';ctx.fillRect(-size*.5,width*.2-size*.21,size*.94,size*.42)
      ctx.fillStyle='#31455e';ctx.fillRect(size*.14,width*.2-size*.2,size*.2,size*.4)
      ctx.restore()
    }
    if(l===2)for(let x=a+3;x<b;x+=Math.max(5.3,22/dens)){
      const q=x+Math.sin(t*.85+x*.03)*.8
      const [u,v]=project(onRoad(q))
      ctx.save();ctx.translate(u,v);ctx.rotate(Math.atan2(roadY(q+1)-roadY(q-1),2))
      ctx.fillStyle='#8f302e';ctx.fillRect(-3,0,6,3)
      ctx.fillStyle='#ffeedc';ctx.fillRect(-2,.3,4,2);ctx.restore()
    }
  }

  function wind(p,dt,focused){
    const [u,v]=windVec(p)
    if(!p.wind)return
    const n=focused?Math.min(motes.length,Math.ceil(w*h/2250)):108
    ctx.save();ctx.lineWidth=focused?1.95:1.1;ctx.lineCap='round'
    for(let i=0;i<n;i++){
      const wind=motes[i]
      wind.life=(wind.life+dt*.37)%1
      const off=Math.sin(i+t*.4)*.09
      const du=u+off*v,dv=v-off*u
      wind.x=(w+wind.x+du*dt*10)%w;wind.y=(h+wind.y+dv*dt*10)%h
      const {x,y,life}=wind
      const k=(focused?6:3)*(.47+.67*(i%7)/7)*(Math.max(2,p.wind)/p.wind)
      ctx.globalAlpha=(focused?.86:.4)*Math.sin(Math.PI*life)
      const shade=focused?(p.wind>=10?'#ffc287':'#91e8ff'):'#b0d9ec'
      const tail=ctx.createLinearGradient(x,y,x+du*k,y+dv*k)
      tail.addColorStop(0,shade+'00')
      tail.addColorStop(1,shade)
      ctx.strokeStyle=tail
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+du*k,y+dv*k);ctx.stroke()
      if(focused&&i%5===2&&p.wind>=1){
        ctx.beginPath();ctx.moveTo(x+du*k-du*.7+dv*.43,y+dv*k-dv*.7-du*.43)
        ctx.lineTo(x+du*k,y+dv*k);ctx.lineTo(x+du*k-du*.7-dv*.43,y+dv*k-dv*.7+du*.43);ctx.stroke()
      }
    }
    ctx.restore()
  }
  function serviceArea(){
    const [x,y]=project(serviceBay)
    if(x>screen+300||x<0||y<0||y>h+160)return
    ctx.save()
    const lane=serviceLane.map(project)
    // Schematic inset alongside the route. Only the arrival lane is driven.
    const width=clamp(scale*1.55,4,17)
    const connector=Array.from({length:20},(_,i)=>{
      const t=i/19
      return project([serviceBay[0]+12*t,roadY(serviceBay[0]+12*t)+(serviceBay[1]-roadY(serviceBay[0]))*(1-t)**2.5])
    })
    stroke([...lane,...connector],'#091e30',width+4)
    stroke([...lane,...connector],'#587c90',width)
    stroke(lane,'#7bffe2',2,3,[5,4])
    if(scale>3){
      ctx.save();ctx.translate(x,y);ctx.rotate(35*Math.PI/180);ctx.scale(scale,scale)
      ctx.fillStyle='#263f52';ctx.strokeStyle='#89bbca';ctx.lineWidth=.18
      ctx.beginPath();ctx.roundRect(-4,-1.7,8,3.4,.6);ctx.fill();ctx.stroke()
      for(let i=-3;i<4;i++){
        ctx.fillStyle='#bad6de7f';ctx.fillRect(i,.4,.1,1.2)
      }
      ctx.fillStyle='#7bffe2';ctx.fillRect(-3.8,-1.3,7.6,.24)
      ctx.restore()
    }
    if(x>screen-52||y>h-242){ctx.restore();return}
    // Place the label below the bay, away from the mainline and truck label.
    const lx=clamp(x-50,114,screen-122),ly=Math.min(h-153,y+112)
    stroke([[x,y],[lx,ly]],'#97e5df',1.3)
    ctx.translate(lx,ly)
    ctx.fillStyle='#0a2437f2';ctx.strokeStyle='#7ae7d6';ctx.lineWidth=1
    ctx.beginPath();ctx.roundRect(-99,-18,198,36,10);ctx.fill();ctx.stroke()
    ctx.fillStyle='#64f1d3';ctx.beginPath();ctx.roundRect(-89,-10,20,20,5);ctx.fill()
    ctx.font='bold 15px Manrope,sans-serif';ctx.textAlign='center';ctx.fillStyle='#0a2437';ctx.fillText('P',-79,5)
    ctx.font='600 14px NotoLocal,"Microsoft YaHei",sans-serif';ctx.fillStyle='#edfbff';ctx.fillText('竹岐服务区',-24,5)
    ctx.font='500 12px NotoLocal,"Microsoft YaHei",sans-serif';ctx.fillStyle='#a2c8d9';ctx.fillText('场内示意',55,4)
    ctx.restore()
  }
  function flightHeight(d){
    return d.mode==='land'?54:d.mode==='return'?36+18*clamp(1-gapTo(d.xy,truckPosition(live.current.s))*METERS/300,0,1):36
  }
  function trackTruck(now){
    const {s,p}=live.current
    if(s.trip)return
    const target=cameraTarget(s,p,screen,vh,defaultZoom)
    // A truck at the service bay may still be waiting for a distant aircraft.
    // Allow only the part hidden by the sidebar to extend past the terrain.
    if(target.formation){
      if(map.options.maxBounds===bounds)map.setMaxBounds(L.latLngBounds(toLL([96,384]),toLL([1550,1152])))
    }else{
      const room=(w-screen*.52+4)/(1152-s.x)
      target.z=Math.min(16,Math.max(target.z,12+Math.log2(room*1.5)))
    }
    const next=camera.step(target,now)
    // Leaflet enforces its minimum zoom before projecting the tile bounds.
    // Use the same scale here so the east edge cannot slide under the tools.
    next.z=Math.max(next.z,map.getMinZoom())
    const {lat,lng}=geographic(next)
    const at=map.project([lat,lng],next.z)
    const centerPx=at.add([w/2-screen*.46,h/2-head-vh*.53])
    const east=map.project(toLL([1152,768]),next.z).x
    centerPx.x=Math.min(centerPx.x,east+w/2-screen-4)
    const center=map.unproject(centerPx,next.z)
    const delta=map.project(map.getCenter(),next.z).distanceTo(map.project(center,next.z))
    if(delta>.5||Math.abs(next.z-map.getZoom())>.01)map.setView(center,next.z,{animate:false})
  }
  function animate(now){
    frame=requestAnimationFrame(animate)
    if(now-prev<1000/46)return
    const {s,p,tab,layers}=live.current
    const dt=reduce.matches||(!s.running&&s.phase!=='ready')?0:Math.min(.08,(now-prev)/1000)
    prev=now;t+=dt
    if(s.trip)return
    if(follow&&s.running&&now>=nextPan){trackTruck(now);nextPan=now+30}
    const origin=map.latLngToContainerPoint(toLL([96,384]))
    scale=2**(map.getZoom()-12)/1.5;ox=origin.x-96*scale;oy=origin.y-384*scale
    ctx.clearRect(0,0,w,h)
    if(street){ctx.fillStyle='#12203412';ctx.fillRect(0,0,w,h)}
    const current=truckPosition(s),truck=project(current)
    const [site,A,B]=targets(p).map(project)
    const jam=project(onRoad(p.point-38))
    const primary=tab!=='traffic'
    if(layers.labels)placeLabels([[...truck,84,75],[...A,90,75],[...B,90,75],[...jam,104,70]])
    if(layers.wind||tab==='wind')wind(p,dt,tab==='wind')
    if(layers.traffic||tab==='traffic')traffic(p,dt*p.speed,tab==='traffic')
    if(s.service)serviceArea()
    if(layers.flights&&primary&&((level(p.flow)===2&&s.phase!=='end')||s.drones.some(d=>d.mode!=='aboard'))){
      const tag=[...current,p.point].join('/')
      if(preview!==tag){preview=tag;paths=[]}
      s.drones.forEach((d,i)=>{
        const col=colors[i+1],active=d.mode!=='aboard',returning=d.mode==='return'
        if(d.mode==='land'||d.mode==='standby'||(!active&&(s.service||d.done||s.phase==='abort'||s.phase==='clear'||level(p.flow)!==2)))return
        let dest
        if(returning){
          const a=project(position(s,d)),b=project(recoveryTarget(s,d))
          a[1]-=flightHeight(d)*d.alt
          if(Math.hypot(a[0]-b[0],a[1]-b[1])<15)return
          if(!d.toService&&Math.hypot(b[0]-truck[0],b[1]-truck[1])>55){
            // Show the predicted meeting point on the road, separate from T-01.
            ctx.save()
            ctx.fillStyle='#081f30';ctx.strokeStyle=col;ctx.lineWidth=2
            ctx.beginPath();ctx.arc(b[0],b[1],6,0,Math.PI*2);ctx.fill();ctx.stroke()
            ctx.fillStyle=col;ctx.beginPath();ctx.arc(b[0],b[1],2,0,Math.PI*2);ctx.fill()
            ctx.restore()
            rings(b,col,17,2)
          }
          dest=[a,b]
        }else{
          const pa=d.mode==='out'||d.mode==='work'?d.path:(paths[i]??=flightPath(current,i,p))
          dest=pa.points.map(project)
        }
        ctx.save();ctx.globalAlpha=active?1:.86
        stroke(dest,'#07132177',3.8)
        stroke(dest,col,active?2.6:2,active?10:4,[8,7],-t*16)
        if(active&&!returning)stroke(dest.slice(0,1+Math.floor(80*d.t)),col,2.3,7)
        const j=returning?0:47,a=dest[j],b=dest[j+1]
        ctx.translate((a[0]+b[0])/2,(a[1]+b[1])/2);ctx.rotate(Math.atan2(b[1]-a[1],b[0]-a[0]))
        ctx.fillStyle=col;ctx.shadowColor=col;ctx.shadowBlur=9
        ctx.beginPath();ctx.moveTo(8,0);ctx.lineTo(-7,-5);ctx.lineTo(-4,0);ctx.lineTo(-7,5);ctx.fill()
        ctx.restore()
      })
    }
    move('A',A,primary);move('B',B,primary)
    const overlapsTruck=Math.abs(truck[0]-jam[0])<147&&Math.abs(truck[1]-jam[1])<51
    move('jam',jam,(layers.traffic||tab==='traffic')&&!overlapsTruck)
    if(level(p.flow)===2&&primary&&layers.flights)rings(site,colors[1],30)
    rings(truck,colors[0],screen<550?43:64,3)
    move('truck',truck)
    s.drones.forEach((d,i)=>{
      const xy=project(position(s,d))
      if(d.mode!=='aboard'){
        if(d.mode==='work'||(i===0&&d.mode==='out')){
          const radius=d.mode==='work'?83:48
          rings(xy,colors[i+1],radius)
          if(!i){
            ctx.save();ctx.translate(...xy);ctx.rotate(t*2.8)
            const grad=ctx.createConicGradient(0,0,0)
            grad.addColorStop(0,'#ffce5800');grad.addColorStop(.2,'#ffce586b');grad.addColorStop(.202,'#ffce5800')
            ctx.fillStyle=grad;ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);ctx.fill();ctx.restore()
          }
        }
        const landing=d.mode==='land'
        const altitude=flightHeight(d)
        xy[1]-=altitude*d.alt+3*d.alt*Math.sin(t*2.8+i)
        if(landing){
          xy[0]+=((i-1)*20-6)*(1-d.alt)
          xy[1]-=11*(1-d.alt)
        }
        refs.current['d'+i]?.style.setProperty('--air-scale',landing ? .4+.6*d.alt : 1)
        if(d.mode==='standby'){xy[0]+=(i-1)*62;xy[1]-=48}
        if(d.toService&&d.mode==='return'&&parked(s)&&(xy[0]<0||xy[1]<head)){
          const [bx,by]=project(serviceBay)
          const x=clamp(bx,270,screen-272)+(i-1)*164,y=head+118
          ctx.save();ctx.translate(x,y)
          ctx.fillStyle='#091d2ef2';ctx.strokeStyle=colors[i+1];ctx.lineWidth=1
          ctx.beginPath();ctx.roundRect(-74,-15,148,30,15);ctx.fill();ctx.stroke()
          ctx.font='600 13px Manrope,NotoLocal,sans-serif';ctx.fillStyle=colors[i+1];ctx.textAlign='center'
          ctx.fillText('U-0'+(i+1)+'   '+(gapTo(d.xy,serviceBay)*METERS/1000).toFixed(2)+' km',9,5)
          ctx.translate(-56,0);ctx.rotate(Math.atan2(xy[1]-by,xy[0]-bx))
          ctx.beginPath();ctx.moveTo(6,0);ctx.lineTo(-5,5);ctx.lineTo(-3,0);ctx.lineTo(-5,-5);ctx.fill()
          ctx.restore()
        }
      }
      move('d'+i,xy,d.mode!=='aboard')
    })
  }
  frame=requestAnimationFrame(animate)
  return {follow:setFollow,focus(q,z=14){const p=toWgs(q);stopFollow();map.flyTo([p.lat,p.lng],z,{duration:.35})},destroy(){cancelAnimationFrame(frame);clearTimeout(timer);ro.disconnect();el.removeEventListener('wheel',stopFollow);map.remove()},reset,locate,setBase,
    zoom(by){
      stopFollow()
      const anchor=L.point(screen/2,vh/2+head)
      const z=clamp(map.getZoom()+by*.45,map.getMinZoom(),16)
      if(map.getZoom()===z)return
      const projected=map.project(map.containerPointToLatLng(anchor),z)
      const center=map.unproject(projected.subtract(anchor.subtract(map.getSize().divideBy(2))),z)
      map.flyTo(center,z,{animate:!reduce.matches,duration:.28})
    }}
}





