import {gapFor,skies,incidentLayout} from './vision.js'
import * as T from 'three'
import {scoutCanvas} from './scoutCanvas'
import {roadY, METERS, CLOCK, clamp, speedFor, jamLimit} from './engine'

// Local road coordinates: s increases in the direction of travel, x is lateral, y is height.
// Smooth the sampled G70 centreline so both lanes and the camera follow the same bend.
function corridor(point){
  function smooth(s){
    let y=0
    for(let i=-4;i<=4;i++)y+=roadY(point+(s+i*17)/METERS)*(5-Math.abs(i))
    return y*METERS/25
  }
  const origin=smooth(0)
  const samples=Array.from({length:161},(_,i)=>smooth((i-80)*5)-origin)
  function bend(s){
    const n=clamp(s/5+80,0,159.999),i=Math.floor(n)
    return samples[i]+(samples[i+1]-samples[i])*(n-i)
  }
  function heading(s){return -Math.atan((bend(s+5)-bend(s-5))/10)}
  function at(s,x,y){
    const a=heading(s)
    return [bend(s)+x*Math.cos(a),y,-s-x*Math.sin(a)]
  }
  return {at,heading}
}

function seeded(seed){
  return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
}

// Batch coloured faces into one geometry per reusable object.
class Model {
  vertices=[];colors=[]
  triangle(a,b,c,color){
    const rgb=new T.Color(color).toArray()
    this.vertices.push(...a,...b,...c)
    this.colors.push(...rgb,...rgb,...rgb)
  }
  quad(a,b,c,d,color){
    this.triangle(a,b,d,color);this.triangle(b,c,d,color)
  }
  ring(x,y,z,w,d,cut=0){
    const a=w/2,b=d/2,k=Math.min(a,b,cut)
    return [[-a+k,-b],[a-k,-b],[a,-b+k],[a,b-k],[a-k,b],[-a+k,b],[-a,b-k],[-a,-b+k]].map(([dx,dz])=>[x+dx,y,z+dz])
  }
  join(bottom,top,col){
    bottom.forEach((v,i)=>{
      const j=(i+1)%bottom.length
      this.quad(v,top[i],top[j],bottom[j],Array.isArray(col)?col[i]:col)
    })
  }
  cap(points,color){
    for(let i=2;i<points.length;i++)this.triangle(points[0],points[i],points[i-1],color)
  }
  box(x,y,z,w,h,d,col){
    const rect=height=>[[x-w/2,height,z-d/2],[x+w/2,height,z-d/2],[x+w/2,height,z+d/2],[x-w/2,height,z+d/2]]
    const a=rect(y-h/2),b=rect(y+h/2)
    this.join(a,b,col);this.cap(b,col);this.cap(a.reverse(),col)
  }
  geometry(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.vertices,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3))
    g.computeVertexNormals()
    return g
  }
}

const paints=[0xfdfbf0,0xc8d4df,0x344151,0x88a6bc,0xdf4833,0xffffff,0x233248,0xe8eceb,0x2084a8,0xe4b160]
function vehicle(type,paint){
  const m=new Model(),truck=type===2,suv=type===1
  const length=truck?8.4:suv?4.88:4.37,width=truck?2.4:1.85,h=suv?1.68:1.45
  const low=m.ring(0,.23,0,width-.18,length-.15,.2)
  const waist=m.ring(0,.74,0,width,length,.21)
  m.join(low,waist,paint);m.cap(waist,paint)
  m.box(0,.26,0,width-.08,.18,length-.25,0x202930)
  const glass=0x243c50
  if(truck){
    m.box(0,1.26,-2.94,2.26,1.56,2.29,paint)
    m.box(0,1.93,-3.12,2.32,.76,1.95,glass)
    m.box(0,2.39,-3.02,2.35,.18,2.17,paint)
    m.box(0,2.6,-2.84,2.14,.35,1.64,paint)
    m.box(0,1.98,1.28,2.44,2.62,5.79,0xdde2df)
    m.box(0,2.0,4.19,2.4,2.5,.035,0x9dafb9)
    for(const x of [-.89,-.15,.15,.89])m.box(x,2.0,4.23,.055,2.4,.08,0xe5ebef)
    for(const x of [-1.22,1.22])m.box(x,1.02,1.26,.04,.38,5.77,paint)
  }else{
    const lower=m.ring(0,.92,.22,width-.15,length-.94,.16)
    const upper=m.ring(0,h,.26,width-.38,length-(suv?1.7:2.2),.16)
    m.join(waist,lower,paint)
    m.join(lower,upper,[0x42617a,paint,glass,paint,0x273e54,paint,glass,paint])
    m.cap(upper,paint)
    m.box(0,h+.015,.27,width-.54,.04,suv?2.86:1.93,paint)
    if(suv)m.box(0,h+.042,.15,1.15,.012,1.57,glass)
    for(const sign of [-1,1]){
      m.box(sign*.79,1.13,.31,.066,.48,.1,0x152637)
      m.box(sign*.98,.92,-.95,.21,.12,.16,paint)
    }
  }
  for(const sign of [-1,1]){
    for(const z of truck?[-3.1,1.9,2.97]:[-length*.31,length*.31]){
      const r=truck?.46:.337
      m.box(sign*(width/2-.078),r,z,.23,r*1.8,r*1.78,0x18232b)
      m.box(sign*(width/2+.047),r,z,.024,r,r,0x96a5ad)
    }
    m.box(sign*width*.33,.63,length*.5,.42,.17,.075,0xff2818)
    m.box(sign*width*.33,.65,-length*.5,.42,.14,.065,0xfffbe0)
  }
  m.box(0,.49,length*.5,.39,.13,.05,0x387bac)
  return m.geometry()
}

function highway(scene,road,material){
  const m=new Model(),{at,heading}=road
  function strip(left,right,y1,y2,color,start=-290,end=380,step=4){
    for(let s=start;s<end;s+=step){
      const b=Math.min(s+step,end)
      m.quad(at(s,left,y1),at(s,right,y2),at(b,right,y2),at(b,left,y1),color)
    }
  }
  strip(-14,14,-.14,-.14,0x63696a)
  strip(-12.25,12.25,0,0,0x4a5159)
  strip(-1.03,1.03,.04,.04,0x8a9669)
  for(const side of [-1,1]){
    const line=(offset,w,y,c,start,end)=>strip(side*offset-w/2,side*offset+w/2,y,y,c,start,end)
    line(1.36,.16,.032,0xffcd52)
    line(9.04,.2,.028,0xfaf8e7)
    line(10.68,2.95,.009,0x515961)
    for(let s=-290;s<375;s+=12)line(5.18,.21,.038,0xfffdee,s,s+6)
    for(const x of [2.45,4.1,6.26,8.03])line(x,.45,.016,0x464d55)
    for(const x of [1.02,12.2]){
      const dx=side*x
      strip(dx,dx,.48,.85,0xc5cfd2)
      line(x,.17,.85,0xe6e8e1)
      for(let s=-290;s<375;s+=4){
        m.box(...at(s,dx,.408),.13,.9,.14,0x939fa2)
        if(s%12===-2||s%12===10)m.box(...at(s,dx,.91),.16,.14,.17,0xffcf58)
      }
    }
    for(let s=-280;s<370;s+=56){
      m.box(...at(s,side*12.96,3.56),.14,7.3,.14,0x8a989c)
      m.box(...at(s,side*11.83,7.21),2.42,.13,.13,0xacb8bd)
      m.box(...at(s,side*10.36,7.19),.91,.16,.34,0x596775)
    }
  }
  const structure=new T.Mesh(m.geometry(),material)
  structure.castShadow=true;structure.receiveShadow=true
  scene.add(structure)
  const c=document.createElement('canvas')
  c.width=768;c.height=240
  const ctx=c.getContext('2d')
  ctx.fillStyle='#137654';ctx.fillRect(0,0,768,240)
  ctx.strokeStyle='#f7fffa';ctx.lineWidth=8;ctx.strokeRect(7,7,754,226)
  ctx.fillStyle='#fff';ctx.font='bold 82px "Microsoft YaHei", sans-serif'
  ctx.fillText('G70   福银高速',54,112)
  ctx.font='bold 50px Manrope,sans-serif';ctx.fillText('Fuyin Expressway',55,186)
  ctx.font='bold 124px sans-serif';ctx.fillText('↑',602,157)
  const signTexture=new T.CanvasTexture(c);signTexture.colorSpace=T.SRGBColorSpace
  const sign=new T.MeshBasicMaterial({map:signTexture})
  for(const s of [-46,99]){
    const pole=new Model()
    pole.box(...at(s,12.98,3.93),.27,7.87,.27,0xbbc8ca)
    for(const h of [5.9,7.5]){
      const arm=new T.Mesh(new T.BoxGeometry(10,.18,.19),new T.MeshLambertMaterial({color:0xd3dadd}))
      arm.position.set(...at(s,8.1,h));arm.rotation.y=heading(s);arm.castShadow=true;scene.add(arm)
    }
    scene.add(new T.Mesh(pole.geometry(),material))
    const panel=new T.Mesh(new T.PlaneGeometry(7.75,2.42),sign)
    panel.position.set(...at(s-.16,6.7,6.91));panel.rotation.y=heading(s)
    scene.add(panel)
  }
}

function valley(scene,road,material){
  const rand=seeded(549)
  const m=new Model(),{at}=road
  const height=(s,x)=>{
    if(x<0)return Math.max(-4,-.22-(Math.abs(x)-14)*.14)
    const k=Math.max(0,x-16)
    return -.22+Math.min(k*.56,36+12*Math.sin(s*.026))*(.72+.11*Math.sin(x*.085)+.12*Math.cos(s*.057+x*.04))
  }
  const ground=(s,x)=>at(s,x,height(s,x))
  for(const sign of [-1,1]){
    for(let s=-280;s<380;s+=5)for(let x=13;x<(sign===1?132:47);x+=5){
      const a=x*sign,b=(x+5)*sign
      const shade=rand()*.08+.225+.04*Math.sin(s*.06+x*.124)
      const col=new T.Color().setHSL(.257,.32,shade,T.SRGBColorSpace)
      m.quad(ground(s,a),ground(s,b),ground(s+5,b),ground(s+5,a),col)
    }
  }
  const water=new T.Mesh(new T.PlaneGeometry(1800,1800),new T.MeshPhongMaterial({color:0x3e8891,specular:0x739999,shininess:35}))
  water.rotation.x=-Math.PI/2;water.position.y=-3.77;water.receiveShadow=true
  scene.add(water)
  for(let j=0;j<1500;j++){
    const s=rand()*570-230,x=-rand()*175-48
    m.box(...at(s,x,-3.755),rand()*2.8+.15,.007,.08,rand()<.65?0x529597:0x83b8b7)
  }
  for(let j=0;j<44;j++){
    const geo=new T.IcosahedronGeometry(1,2)
    const hill=new T.Mesh(geo,new T.MeshLambertMaterial({color:j%2?0x396f58:0x4c7960,flatShading:true}))
    const a=j*.55
    hill.position.set(Math.cos(a)*343,-59,Math.sin(a)*440-56)
    hill.scale.set(118+rand()*86,100+rand()*121,130+rand()*72)
    scene.add(hill)
  }
  const surroundings=new T.Mesh(m.geometry(),material)
  surroundings.receiveShadow=true;scene.add(surroundings)
  const trees=[],trunks=new Model()
  for(let i=0;i<2240;i++){
    const s=-231+rand()*529, x=rand()<.28?-18-rand()*19:18+rand()*67
    const y=height(s,x), [u,,v]=at(s,x,y)
    const scale=(x>24?1:.8)*(.48+rand()*.96)
    const tone=.184+rand()*.184
    const hue=.206+rand()*.122
    trunks.box(u,y+1.28*scale,v,.28*scale,3.6*scale,.28*scale,0x574b38)
    trees.push({u,v,y:y+3.64*scale,scale,tone,hue})
  }
  const trunkMesh=new T.Mesh(trunks.geometry(),material)
  scene.add(trunkMesh)
  const foliage=new T.InstancedMesh(new T.DodecahedronGeometry(1,0),new T.MeshLambertMaterial({flatShading:true}),trees.length*3)
  const obj=new T.Object3D()
  trees.forEach(({u,v,y,scale,tone,hue},i)=>{
    for(let j=0;j<3;j++){
      obj.position.set(u+(j===0?0:j===1?-1.35:1.35)*scale,y+(j===0?.88:0)*scale,v+scale*(rand()-.5)*2)
      const extent=scale*(j===0?2.19:1.76)
      obj.scale.set(extent,extent*(1+rand()*.68),extent)
      obj.rotation.y=rand()*6.28;obj.updateMatrix()
      foliage.setMatrixAt(i*3+j,obj.matrix)
      foliage.setColorAt(i*3+j,new T.Color().setHSL(hue,.27+rand()*.21,tone+(j===0?.025:0),T.SRGBColorSpace))
    }
  })
  foliage.castShadow=true;foliage.receiveShadow=true;scene.add(foliage)
}

function traffic(scene,road,material,layout){
  const pool=[],rand=seeded(6819)
  for(let i=0;i<15;i++){
    const mesh=new T.InstancedMesh(vehicle(i<8?0:i<12?1:2,paints[i%10]),material,150)
    mesh.userData.model=i
    mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false
    scene.add(mesh);pool.push(mesh)
  }
  const lanes=[3.23,7.12,-3.25,-7.08].map((x,index)=>{
    const vehicles=Array.from({length:96},(_,i)=>{
      const truck=i%9===(index%2?1:7)
      return {model:truck?12+Math.floor(rand()*3):Math.floor(rand()*12),size:truck?8.4:4.88,jitter:rand()*.14-.07}
    })
    return {x,vehicles,distance:index*13.4}
  })
  const obj=new T.Object3D()
  let last
  return (time,flow,center,p)=>{
    const dt=last===undefined?0:Math.max(0,time-last)/CLOCK
    last=time
    for(const mesh of pool)mesh.count=0
    for(const lane of lanes){
      const forward=lane.x>0,dir=forward?1:-1
      const speed=forward?speedFor(flow):Math.abs(lane.x)<5?83:70
      const space=forward?gapFor(flow):Math.abs(lane.x)<5?30:24
      // Vehicles keep their order and never draw through another body.
      lane.distance+=dt*speed/3.6
      const total=lane.vehicles.reduce((sum,v)=>sum+v.size+space,0)
      let pos=((lane.distance+total/2)%total)-total/2
      for(const v of lane.vehicles){
        let s=pos+v.size*.5
        pos+=v.size+space
        if(s>total*.5)s-=total
        s*=dir
        if(forward&&p.cause!=='traffic'&&s>-6)continue
        if(s<center-91||s>center+240)continue
        const mesh=pool[v.model]
        obj.position.set(...road.at(s,lane.x+v.jitter,.04))
        obj.rotation.y=road.heading(s)+(forward?0:Math.PI)
        obj.updateMatrix();mesh.setMatrixAt(mesh.count++,obj.matrix)
      }
    }
    if(p.cause==='crash'){
      for(const [model,z,x,angle] of layout.vehicles){
        const mesh=pool[model]
        obj.position.set(...road.at(z,x,.05));obj.rotation.y=road.heading(z)+angle
        obj.updateMatrix();mesh.setMatrixAt(mesh.count++,obj.matrix)
      }
    }
    for(const mesh of pool)mesh.instanceMatrix.needsUpdate=true
  }
}

export function scoutScene(canvas,live,software){
  const road=corridor(live.current.p.point)
  const context=!software&&canvas.getContext('webgl2',{antialias:true,alpha:false})
  const renderer=context?new T.WebGLRenderer({canvas,context,antialias:true}):scoutCanvas(canvas,road,paints)
  canvas.dataset.renderer=context?'webgl':'canvas'
  const scene=new T.Scene()
  scene.background=new T.Color(0xb5d5e0)
  scene.fog=new T.FogExp2(0xc7deea,.0049)
  const camera=new T.PerspectiveCamera(50,1,.24,728)
  const sun=new T.DirectionalLight(0xfff1d7,2.15)
  sun.castShadow=true;sun.shadow.mapSize.set(1536,1536)
  Object.assign(sun.shadow.camera,{left:-89,right:89,top:89,bottom:-89,near:1,far:325})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias=.037;sun.shadow.bias=-.00024;sun.shadow.radius=2
  scene.add(sun,sun.target,new T.HemisphereLight(0xe1f1ff,0x9aaba0,1.8))
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  if(context){
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=T.PCFShadowMap
    highway(scene,road,material)
    valley(scene,road,material)
  }
  const layout=incidentLayout(live.current.p)
  scene.userData.incident=layout
  for(const [z,x] of layout.cones){
    const cone=new T.Mesh(new T.ConeGeometry(.39,1.15,10),new T.MeshLambertMaterial({color:0xff7611}))
    cone.position.set(...road.at(z,x,.57));scene.add(cone)
  }
  for(const [z,x] of layout.people){
    const figure=new T.Group()
    const part=(geom,color,x,z,angle=0)=>{
      const mesh=new T.Mesh(geom,new T.MeshLambertMaterial({color}))
      mesh.rotation.set(Math.PI/2,0,angle)
      mesh.position.set(x,0,z);mesh.castShadow=true;figure.add(mesh)
    }
    part(new T.SphereGeometry(.145,10,8),0xdba383,0,-.68)
    part(new T.BoxGeometry(.44,.3,.62),0xffbe38,0,-.18)
    for(const sign of [-1,1]){
      part(new T.CapsuleGeometry(.085,.46,4,8),0xffa43a,sign*.34,-.16,-sign*.24)
      part(new T.CapsuleGeometry(.105,.59,4,8),0x18355b,sign*.15,.5,-sign*.12)
    }
    figure.position.set(...road.at(z,x,.18));figure.rotation.y=road.heading(z)+.18;scene.add(figure)
  }
  const cars=traffic(scene,road,material,layout)
  let view=0,previous=0,lastTime,lastFlow,lastSky,resize=true,frame
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const ro=new ResizeObserver(()=>{resize=true})
  ro.observe(canvas)
  function render(now){
    frame=requestAnimationFrame(render)
    const {s,p}=live.current
    const vertical=canvas.dataset.angle==='down'?1:0
    if(s.phase!=='scout')return
    if(!resize&&s.time===lastTime&&p.flow===lastFlow&&p.sky===lastSky&&vertical===view)return
    if(!resize&&now-previous<1000/(context?(canvas.clientWidth>420?50:30):24))return
    if(resize){
      const w=canvas.clientWidth,h=canvas.clientHeight
      if(!w||!h)return
      const ratio=Math.min(devicePixelRatio||1,2,Math.sqrt(2100000/(w*h)))
      renderer.setSize(Math.round(w*ratio),Math.round(h*ratio),false)
      camera.aspect=w/h;camera.updateProjectionMatrix()
      resize=false
    }
    const dt=Math.min(.08,(now-previous)/1000)
    previous=now
    view=reduced.matches?vertical:T.MathUtils.lerp(view,vertical,1-Math.exp(-dt*9))
    if(Math.abs(vertical-view)<.002)view=vertical
    lastTime=s.time;lastFlow=p.flow;lastSky=p.sky
    const d=s.drones[0],elevation=d.alt*d.alt*(3-2*d.alt)
    const progress=reduced.matches?1:d.t
    const close=d.mode==='work'&&p.cause==='crash'?Math.min(1,d.age/1.6):0
    const center=-119+progress*119+close*1.7
    scene.fog.density=skies[p.sky]?.fog||.0049
    sun.intensity=p.sky==='clear'?2.15:1.15
    const lift=reduced.matches?1:elevation
    const tilt=1-view
    const height=((10+lift*19+progress*5)*tilt+view*48)*(1-close*.64)
    const lateral=tilt*(5+lift*9+progress*7-close*12)+view*3.3
    const distance=tilt*(14+lift*15-close*19)+view*.8
    camera.position.set(...road.at(center-distance,lateral,height))
    camera.lookAt(...road.at(center,3.3+close*3,0))
    const target=road.at(center,0,0)
    sun.target.position.set(...target)
    sun.position.set(target[0]-64,102,target[2]+42)
    cars(s.time,p.flow,center,p)
    renderer.render(scene,camera)
  }
  frame=requestAnimationFrame(render)
  return ()=>{
    ro.disconnect();cancelAnimationFrame(frame)
    const disposable=new Set()
    scene.traverse(node=>{
      if(node.isInstancedMesh)node.dispose()
      if(node.geometry)disposable.add(node.geometry)
      if(node.material){disposable.add(node.material);if(node.material.map)disposable.add(node.material.map)}
    })
    for(const asset of disposable)asset.dispose()
    sun.shadow.dispose();renderer.dispose()
  }
}
