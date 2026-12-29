import * as T from 'three'
import {xflow,modelData,pressureField,pressureColor,colorLimit} from './xflow.js'

const palette=Array.from({length:colorLimit*2+1},(_,i)=>{
  const [r,g,b]=pressureColor(i-colorLimit)
  return new T.Color().setRGB(r/255,g/255,b/255,T.SRGBColorSpace)
})

function aircraft(){
  const {positions,indices,node}=modelData()
  const root=new T.Group()
  const body=new T.BufferGeometry()
  body.setAttribute('position',new T.BufferAttribute(positions,3))
  body.setIndex(new T.BufferAttribute(indices,1))
  body.computeVertexNormals()
  const tint=new T.BufferAttribute(new Float32Array(positions.length),3)
  tint.setUsage(T.DynamicDrawUsage)
  body.setAttribute('color',tint)
  root.add(new T.Mesh(body,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})))
  // Separate uncoloured visual geometry. Neither the parcel nor hardware
  // receives a sample from the simulated UAV surface.
  const cargo=new T.Group()
  root.add(cargo)
  function part(parent,geo,color,pos){
    const mesh=new T.Mesh(geo,new T.MeshLambertMaterial({color,side:T.DoubleSide}))
    mesh.position.set(...pos)
    parent.add(mesh)
    return mesh
  }
  const box=(size,p,color)=>part(cargo,new T.BoxGeometry(...size),color,p)
  box([.366,.017,.243],[0,-.047,0],0x3f5469)
  box([.318,.081,.216],[0,-.097,0],0xd5dee6)
  box([.332,.013,.224],[0,-.136,0],0x5e7589)
  for(const sign of [-1,1]){
    box([.023,.092,.223],[sign*.105,-.094,0],0x465a6b)
    box([.325,.018,.011],[0,-.077,sign*.109],0x8397aa)
    box([.012,.046,.06],[sign*.163,-.088,0],0x526b7a)
    box([.064,.033,.005],[0,-.104,sign*.109],0xf9fcff)
  }
  const rotors=new T.Group()
  root.add(rotors)
  xflow.mesh.rotors.forEach(([x,y,z],i)=>{
    const ring=part(rotors,new T.TorusGeometry(.258,.002,4,52),0x8ea3b3,[x,y+.026,z])
    ring.rotation.x=Math.PI/2
    const vane=part(rotors,new T.BoxGeometry(.49,.005,.019),0x586e83,[x,y+.028,z])
    vane.rotation.y=(i%2?-.41:.41)
    part(rotors,new T.CylinderGeometry(.019,.024,.014,14),0x3b5269,[x,y+.029,z])
  })
  function paint(field,limit=colorLimit){
    for(let i=0;i<node.length;i++){
      const index=Math.round(field[node[i]]*.1*colorLimit/limit)+colorLimit
      const c=palette[Math.max(0,Math.min(palette.length-1,index))]
      tint.setXYZ(i,c.r,c.g,c.b)
    }
    tint.needsUpdate=true
  }
  return {root,cargo,rotors,paint}
}

// CPU fallback projects the same indexed mesh. Cache visible triangles
// and barycentric weights until the user changes the camera or model.
function software(canvas){
  const context=canvas.getContext('2d')
  let key,buffer,visible,lights,weight,triangle,temp
  const inverse=new T.Matrix4(),matrix=new T.Matrix4(),point=new T.Vector3()
  const sun=new T.Vector3(-.4,.9,.55).normalize()
  const srgb=new Uint8ClampedArray(4096)
  for(let i=0;i<srgb.length;i++){
    const c=i/3300
    srgb[i]=255*(c<.0031308?c*12.92:1.055*c**(1/2.4)-.055)
  }
  function project(root,camera,w,h,stamp){
    key=stamp
    const size=w*h,zbuf=new Float32Array(size).fill(Infinity)
    buffer=context.createImageData(w,h)
    weight=new Float32Array(size*2)
    triangle=new Uint16Array(size*3)
    lights=new Float32Array(size)
    temp=new Uint8ClampedArray(size*4)
    visible=[]
    root.updateMatrixWorld();camera.updateMatrixWorld()
    inverse.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    root.traverseVisible(mesh=>{
      if(!mesh.isMesh)return
      const {attributes,index}=mesh.geometry
      const vertices=attributes.position,projected=[]
      matrix.multiplyMatrices(inverse,mesh.matrixWorld)
      for(let i=0;i<vertices.count;i++){
        point.fromBufferAttribute(vertices,i).applyMatrix4(matrix)
        projected.push([(1+point.x)*.5*w,(1-point.y)*.5*h,point.z])
      }
      const ids=index.array
      for(let f=0;f<ids.length;f+=3){
        const ia=ids[f],ib=ids[f+1],ic=ids[f+2]
        const [ax,ay,az]=projected[ia],[bx,by,bz]=projected[ib],[cx,cy,cz]=projected[ic]
        const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
        if(Math.abs(det)<1e-6)continue
        const x1=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),x2=Math.min(w-1,Math.floor(Math.max(ax,bx,cx)))
        const y1=Math.max(0,Math.ceil(Math.min(ay,by,cy))),y2=Math.min(h-1,Math.floor(Math.max(ay,by,cy)))
        if(x1>x2||y1>y2)continue
        const n=point.fromBufferAttribute(attributes.normal,ia).transformDirection(mesh.matrixWorld)
        const light=.64+.43*Math.max(0,sun.dot(n)*(det>0?-1:1))
        const color=mesh.material.color
        for(let y=y1;y<=y2;y++)for(let x=x1;x<=x2;x++){
          const a=((by-cy)*(x-cx)+(cx-bx)*(y-cy))/det,b=((cy-ay)*(x-cx)+(ax-cx)*(y-cy))/det
          if(a<0||b<0||a+b>1)continue
          const k=y*w+x,z=a*az+b*bz+(1-a-b)*cz
          if(z>=zbuf[k])continue
          zbuf[k]=z
          if(attributes.color){
            lights[k]=3300*light;weight[2*k]=a;weight[2*k+1]=b
            triangle[3*k]=ia;triangle[3*k+1]=ib;triangle[3*k+2]=ic
          }else{
            lights[k]=0
            temp[k*4]=srgb[Math.round(color.r*3300*light)]
            temp[k*4+1]=srgb[Math.round(color.g*3300*light)]
            temp[k*4+2]=srgb[Math.round(color.b*3300*light)];temp[k*4+3]=255
          }
        }
      }
    })
    for(let i=0;i<size;i++)if(lights[i])visible.push(i)
  }
  return (model,camera,x,w,h,stamp)=>{
    if(key!==stamp)project(model.root,camera,w,h,stamp)
    const pix=buffer.data,colors=model.root.children[0].geometry.attributes.color.array
    pix.set(temp)
    for(const i of visible){
      const a=weight[2*i],b=weight[2*i+1],l=lights[i]
      const u=triangle[3*i]*3,v=triangle[3*i+1]*3,t=triangle[3*i+2]*3
      for(let c=0;c<3;c++)pix[i*4+c]=srgb[Math.round(l*(a*colors[u+c]+b*colors[v+c]+(1-a-b)*colors[t+c]))]
      pix[i*4+3]=255
    }
    context.putImageData(buffer,x,0)
  }
}

export function pressureScene(canvas,drawCPU=false){
  const scene=new T.Scene(),model=aircraft(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,16)
  const sun=new T.DirectionalLight(0xffffff,1.6)
  sun.position.set(-.4,.9,.55)
  scene.add(model.root,new T.HemisphereLight(0xffffff,0xc7d6e4,2.42),sun)
  let renderer,draw
  const gl=!drawCPU&&canvas.getContext('webgl2',{alpha:true,antialias:true,preserveDrawingBuffer:true})
  if(gl){
    renderer=new T.WebGLRenderer({canvas,context:gl,alpha:true,antialias:true})
    renderer.setScissorTest(true)
  }else draw=software(canvas)
  canvas.dataset.renderer=renderer?'webgl':'software'
  let state
  function render(next=state){
    state=next
    if(!state||!canvas.clientWidth||!canvas.clientHeight)return
    const {frame,slot,yaw,pitch,zoom,cargo,rotors}=state
    const count=slot===-1?3:1
    const ratio=Math.min(2,Math.max(canvas.clientWidth<460?1.6:1,devicePixelRatio))
    const w=Math.round(canvas.clientWidth*ratio/count),h=Math.round(canvas.clientHeight*ratio)
    if(canvas.width!==w*count||canvas.height!==h){
      if(renderer)renderer.setSize(w*count,h,false)
      else{canvas.width=w*count;canvas.height=h}
    }
    // Fit the whole model at any viewing angle at default zoom.
    const vertical=Math.abs(Math.sin(pitch)),horizontal=Math.cos(pitch)
    const fit=rotors?1.5*vertical+.27*horizontal:1.13*vertical+.26*horizontal
    const width=Math.max(rotors?1.54:1.17,w/h*Math.max(rotors?.95:.8,fit))/zoom
    camera.left=-width/2;camera.right=width/2
    const center=rotors?.072*horizontal:0
    camera.top=width*h/w/2+center;camera.bottom=-width*h/w/2+center
    camera.position.set(3*Math.sin(yaw)*Math.cos(pitch),3*Math.sin(pitch),3*Math.cos(yaw)*Math.cos(pitch))
    camera.lookAt(0,0,0);camera.updateProjectionMatrix()
    model.cargo.visible=cargo;model.rotors.visible=rotors
    const stamp=[w,h,yaw,pitch,zoom,cargo,rotors].join(':')
    for(let i=0;i<count;i++){
      model.paint(pressureField(frame,slot===-1?i:slot),frame.limit)
      if(renderer){
        renderer.setScissor(i*w,0,w,h);renderer.setViewport(i*w,0,w,h)
        renderer.render(scene,camera)
      }else draw(model,camera,i*w,w,h,stamp)
    }
  }
  const ray=new T.Raycaster()
  function probe(x,y){
    if(!state||x<0||x>=1||y<0||y>=1)return
    const cols=state.slot===-1?3:1,column=Math.floor(x*cols)
    const bay=cols===1?state.slot:column
    ray.setFromCamera({x:2*(x*cols-column)-1,y:1-2*y},camera)
    const surfaces=[]
    model.root.traverseVisible(m=>{if(m.isMesh)surfaces.push(m)})
    const hit=ray.intersectObjects(surfaces,false)[0]
    if(!hit||hit.object!==model.root.children[0])return
    const weights=hit.barycoord.toArray(),{a,b,c}=hit.face
    const node=modelData().node,indices=[node[a],node[b],node[c]]
    return {bay,read(index){
      const field=pressureField(index,bay)
      return indices.reduce((v,n,i)=>v+field[n]*.1*weights[i],0)
    }}
  }
  const observer=new ResizeObserver(()=>render())
  observer.observe(canvas)
  return {render,probe,dispose(){
    observer.disconnect()
    model.root.traverse(m=>{if(m.isMesh){m.geometry.dispose();m.material.dispose()}})
    renderer?.dispose()
    renderer?.forceContextLoss()
  }}
}
