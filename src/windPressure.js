import yaw from '../assets/xflow-wind.json' with {type:'json'}
import {clamp,windVec} from './engine.js'
import {xflow,pressureField} from './xflow.js'

// All field buffers use tenths of Pa, as in the packaged XFlow recording.
// Transfer pressure coefficients, never the model-scale forces.
const unpack=(s,Type)=>new Type(Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer)
const delta=unpack(yaw.delta,Int16Array),flipZ=unpack(yaw.flipZ,Uint16Array),flipX=unpack(yaw.flipX,Uint16Array)
const count=yaw.nodes,referenceQ=.5*xflow.density*xflow.wind**2
if(count!==xflow.mesh.nodeCount||delta.length!==count*9)throw Error('风向与起飞数据的机身节点不一致')
const zero=new Float32Array(count)
const yawTables=Array.from({length:2},(_,negative)=>yaw.angles.map((angle,i)=>
  [0,1,2].map(bay=>{
    if(!angle)return zero
    const source=negative?[0,2,1][bay]:bay
    const start=((i-1)*3+source)*count
    const data=new Float32Array(count)
    for(let k=0;k<count;k++)data[k]=delta[start+(negative?flipZ[k]:k)]/yaw.scale
    return data
  })
))

// On the 4 m prescribed rise, height is monotone from frame 40 to 160.
// Look up by simulated height, without advancing a prerecorded clock.
function heightPair(rise){
  let a=xflow.fps,b=xflow.fps*4
  while(b-a>1){
    const m=(a+b)>>1
    if(xflow.frames[m].rise<=rise)a=m
    else b=m
  }
  return [a,b,clamp((rise-xflow.frames[a].rise)/(xflow.frames[b].rise-xflow.frames[a].rise),0,1)]
}
const baseCache=new Map()
function base(frame,bay,reverse){
  const key=frame*6+bay*2+Number(reverse)
  if(!baseCache.has(key)){
    const raw=pressureField(frame,bay)
    const coeff=new Float32Array(count)
    for(let i=0;i<count;i++)coeff[i]=raw[reverse?flipX[i]:i]/(10*referenceQ)
    baseCache.set(key,coeff)
  }
  return baseCache.get(key)
}
const means=new WeakMap()
function mean(buffer){
  if(!means.has(buffer)){
    let sum=0
    for(const v of buffer)sum+=v
    means.set(buffer,sum/count)
  }
  return means.get(buffer)
}

function coefficients(sample,bay){
  const [lo,hi,t]=heightPair(sample.rise)
  const abs=Math.abs(sample.yaw)
  const bracket=Math.min(2,Math.floor(abs/30)),mix=Math.min(1,abs/30-bracket)
  const corr=yawTables[Number(sample.yaw<0)]
  // For an overtaking tailwind there is no solved case. Blend from the
  // broadside estimate to an X-reflected longitudinal proxy at 180 degrees.
  const rear=clamp((abs-90)/90,0,1),front=1-rear
  const a=base(lo,bay,false),b=base(hi,bay,false)
  return [[a,front*(1-t)],[b,front*t],
    [corr[bracket][bay],front*(1-mix)],[corr[bracket+1][bay],front*mix],
    ...(rear?[[base(lo,bay,true),rear*(1-t)],[base(hi,bay,true),rear*t]]:[])]
}

// Map coordinates point east and south. XFlow +X points toward the tail,
// +Z to vehicle left. Positive yaw therefore means air entering from right.
export function livePressure(p,speed,heading,time,flight=null){
  const [u,v]=windVec(p),c=Math.cos(heading),s=Math.sin(heading)
  const vx=flight?.velocity[0]??speed*c,vy=flight?.velocity[1]??speed*s
  const dir=flight&&Math.hypot(vx,vy)>.001?Math.atan2(vy,vx):heading
  const dx=u-vx,dy=v-vy
  const longitudinal=-dx*Math.cos(dir)-dy*Math.sin(dir)
  const cross=dx*Math.sin(dir)-dy*Math.cos(dir)
  const relative=Math.hypot(dx,dy)
  const yawAngle=relative<1e-7?0:Math.atan2(Math.abs(cross)<1e-9?0:cross,longitudinal)*180/Math.PI
  const sample={
    t:time,speed,bearing:(heading*180/Math.PI+450)%360,wind:p.wind,dir:p.dir,
    relative,pressure:relative<1e-7?0:.5*xflow.density*relative**2,
    yaw:yawAngle,rise:flight?.rise??0,airborne:!!flight,groundSpeed:Math.hypot(vx,vy),
    bodyBearing:(dir*180/Math.PI+450)%360
  }
  // For history we only need the three means. Linearity makes these
  // identical to averaging every node in the displayed field.
  sample.values=[0,1,2].map(bay=>sample.pressure*coefficients(sample,bay)
    .reduce((sum,[field,w])=>sum+w*mean(field),0))
  return sample
}

export function resolvePressure(sample){
  const stations=[]
  const fields=sample.values.map((avg,bay)=>{
    const parts=coefficients(sample,bay)
    const field=new Float32Array(count)
    for(const [cp,w] of parts){
      if(!w)continue
      const scale=10*w*sample.pressure
      for(let i=0;i<count;i++)field[i]+=scale*cp[i]
    }
    let low=Infinity,high=-Infinity
    for(const v of field){low=Math.min(low,v);high=Math.max(high,v)}
    stations.push({mean:avg,low:low/10,high:high/10})
    return field
  })
  // A shared fixed scale lets speed changes show up in the colours and
  // keeps readings comparable between launches, even at very low speed.
  return {...sample,fields,stations,limit:150}
}

export function recordRoof(s,p,angle,replace=false){
  const history=s.roofPressure,last=history.at(-1)
  if(!replace&&last&&s.time-last.t<.25-1e-7)return
  const sample=livePressure(p,s.velocity,angle,s.time)
  if(last?.t===sample.t)history.pop()
  history.push(sample)
  while(history.length>1&&history[0].t<s.time-36)history.shift()
}
