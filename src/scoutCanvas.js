import {Matrix4,Vector3} from 'three'

// A small software renderer for projection laptops with WebGL disabled. The camera,
// road and vehicle transforms are shared with the WebGL scene.
export function scoutCanvas(canvas,road,paints){
  const c=canvas.getContext('2d',{alpha:false}), clip=new Matrix4(),v=new Vector3()
  const instance=new Matrix4()
  let w,h
  function project([x,y,z]){
    v.set(x,y,z).applyMatrix4(clip)
    return [(1+v.x)*w/2,(1-v.y)*h/2,v.z]
  }
  function face(color,points){
    if(points.some(p=>p[2]>1||p[2]<-1))return
    c.fillStyle=color;c.beginPath()
    points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y))
    c.closePath();c.fill()
  }
  function strip(a,b,y,start,end,color){
    const edge=[]
    for(let s=start;s<end;s+=3)edge.push(s)
    edge.push(end)
    face(color,[...edge.map(s=>project(road.at(s,a,y))),...edge.reverse().map(s=>project(road.at(s,b,y)))])
  }
  function render(scene,camera){
    camera.updateMatrixWorld()
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    const center=-camera.position.z
    const start=Math.floor((center-55)/12)*12,end=start+240
    c.fillStyle='#547456';c.fillRect(0,0,w,h)
    // Split strips to avoid crossing the near clipping plane.
    for(let s=end;s>=start;s-=12){
      strip(-130,-32,-3,s,s+12.03,'#488895')
      strip(-12.4,12.4,0,s,s+12.03,'#4b555e')
      strip(-1,1,.1,s,s+12.03,'#91a17d')
      for(const sign of [-1,1]){
        for(const x of [1.15,5.2,9.1,12.1]){
          const u=x*sign
          strip(u-.115,u+.115,x===12.1?.65:.05,s,s+(x===5.2?6:12),x===1.15?'#ffce5c':'#eee')
        }
      }
    }
    const vehicles=[]
    scene.children.forEach(mesh=>{
      if(!mesh.isInstancedMesh)return
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,instance)
        const [x,y,z]=project(v.setFromMatrixPosition(instance).toArray())
        if(z>1||x<-w*.2||x>w*1.2||y<-h*.3||y>h*1.3)continue
        vehicles.push({matrix:instance.clone(),z,id:mesh.userData.model})
      }
    })
    for(const {matrix,id} of vehicles.sort((a,b)=>b.z-a.z)){
      const color='#'+paints[id%paints.length].toString(16).padStart(6,'0')
      function box(x,y,z,width,height,depth,ink){
        const corners=[[1,1],[-1,1],[-1,-1],[1,-1]]
        const rim=dy=>corners.map(([u,d])=>project(v.set(x+u*width/2,y+dy,z+d*depth/2).applyMatrix4(matrix).toArray()))
        const a=rim(0),b=rim(height)
        for(let j=0;j<4;j++){
          const k=(j+1)%4
          face(ink,[a[j],a[k],b[k],b[j]])
          face('rgba(8,18,29,.25)',[a[j],a[k],b[k],b[j]])
        }
        face(ink,b)
      }
      const truck=id>=12,len=truck?8.4:4.55
      box(.35,0,-.25,truck?2.65:2,.02,len,'#2a3543')
      box(0,.14,0,truck?2.35:1.9,.72,len,color)
      box(0,.87,truck?-3:.12,truck?2.3:1.68,.59,truck?2:3.07,'#283e52')
      box(0,1.47,truck?-3:.18,truck?2.33:1.53,.09,2.07,color)
      if(truck)box(0,.85,1.26,2.4,2.4,5.88,'#d2dce1')
      for(const side of [-1,1])box(side*.66,.5,len/2,.42,.18,.05,'#ff5544')
    }
    for(const [z,x] of scene.userData.incident.cones){
      face('#fa7a0a',[[z,x-.42,.05],[z,x+.42,.05],[z,x,1.1]].map(pt=>project(road.at(...pt))))
    }
    for(const [z,x] of scene.userData.incident.people){
      strip(x-.22,x+.22,.2,z-.55,z+.1,'#ffc251')
      strip(x-.16,x+.16,.2,z-.85,z-.55,'#e8aa88')
      for(const side of [-1,1])strip(x+side*.16-.08,x+side*.16+.08,.2,z+.1,z+.85,'#1c3259')
    }
  }
  return {render,dispose(){},setSize(width,height){canvas.width=w=width;canvas.height=h=height}}
}
