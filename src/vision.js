// Calibrated simulated overhead mosaic. Coordinates are metres upstream
// of the queue head. The analyser receives only raster samples + calibration.
export const skies={
  clear:{name:'晴天',factor:1,fog:.0049,rule:'正常巡查与配送'},
  rain:{name:'小雨',factor:.82,fog:.009,rule:'巡航空速降低 18%'},
  snow:{name:'降雪',factor:.68,fog:.013,rule:'巡航空速降低 32%'},
  fog:{name:'浓雾',factor:.6,fog:.032,rule:'能见度不足，暂停起飞并召回'},
  storm:{name:'雷暴',factor:.55,fog:.018,rule:'暂停起飞并召回在空机组'}
}
export const causes={traffic:'车流饱和',works:'道路施工',crash:'车辆碰撞'}
export const holdReason=p=>['fog','storm'].includes(p.sky)?skies[p.sky].name+' · 暂停放飞':p.wind>=10?'风速达到 10 m/s，暂停放飞':''
export const gapFor=flow=>flow>=1600?Math.max(1,2.8-(flow-1600)/350):flow>=1000?11+(1600-flow)/41:31+(1000-flow)/16
const scale=2
function mosaic(length,flow,speed,t,offset){
  const width=Math.ceil((length+240)*scale)
  const data=new Uint8Array(width*2)
  data.fill(44)
  const gap=gapFor(flow)
  const end=length+Math.max(-60,Math.min(150,(flow-1530)*.19))*offset/60
  for(let lane=0;lane<2;lane++){
    let x=lane*3-((t*speed/3.6)%(9*(4.88+gap)+3.52))
    for(let i=0;x<end;i++){
      const size=(i%9===(lane?1:7))?8.4:4.88
      if(x>=0)data.fill(165+(i*23%81),lane*width+Math.round(scale*x),lane*width+Math.round(scale*(x+size)))
      x+=size+gap
    }
  }
  return {data,width}
}
function segment({width,data}){
  const detections=[]
  for(let lane=0;lane<2;lane++){
    const base=width*lane
    let i=0
    while(i<width){
      if(data[base+i]<130){i++;continue}
      const start=i
      while(i<width&&data[base+i]>=130)i++
      if(i-start>=3*scale&&i-start<=10*scale)detections.push({lane,x:(start+i)/2/scale,end:i/scale})
    }
  }
  return detections
}
export function measure(before,now,past,dt){
  const cars=segment(now),prev=segment(before),old=segment(past)
  const extent=list=>list.reduce((m,c)=>Math.max(m,c.end),0)
  const length=extent(cars)
  let sum=0,n=0
  for(let lane=0;lane<2;lane++){
    const a=prev.filter(c=>c.lane===lane)
    let i=0
    for(const c of cars){
      if(c.lane!==lane)continue
      while(a[i]&&a[i].x<c.x-.1)i++
      if(a[i]&&a[i].x-c.x<=dt*32){sum+=a[i++].x-c.x;n++}
    }
  }
  const speed=n?Math.round(sum/n/dt*3.6):null
  const density=length?Math.round(1000*cars.length/length):0
  const queued=speed!==null&&speed<=20&&density>=145
  return {queued,speed,density,count:cars.length,length:queued?Math.round(length):0,
    spread:queued?Math.round(length-extent(old)):0,severe:queued&&(length>=2000||speed<=8),
    strip:cars.filter(c=>c.x<120)}
}
// A second calibrated channel captures the head of the queue. Connected
// silhouettes are scenario props, never a medical inference from real images.
export function incidentLayout(p){
  const crash=p.cause==='crash'
  return {
    vehicles:crash?[[1,1,3,.23],[5,2,7.6,1.48]]:[],
    cones:p.cause==='works'?Array.from({length:7},(_,i)=>[1,2+i*1.25]):[],
    people:crash?Array.from({length:p.people??2},(_,i)=>[1+i*2.5,10.4]):[]
  }
}
function closeup(p){
  const scene=incidentLayout(p)
  const img=new Uint8Array(96*48)
  function rect(x,y,w,h,c){
    x=Math.round(17+5*x-w/2);y=Math.round(y*4-h/2)
    for(let j=y;j<y+h;j++)img.fill(c,j*96+x,j*96+x+w)
  }
  for(const [,x,y,angle] of scene.vehicles){
    const cross=Math.abs(Math.sin(angle))>.7
    rect(x,y,cross?11:24,cross?21:9,180)
  }
  for(const [x,y] of scene.people)rect(x,y,6,3,240)
  for(const [x,y] of scene.cones)rect(x,y,4,4,110)
  return img
}
export function inspect(img){
  const pixels=img.slice()
  let cars=0,turned=false,people=0,cones=0
  for(let i=0;i<pixels.length;i++){
    const v=pixels[i]
    if(!v)continue
    let min=96,max=0,count=0
    const todo=[i];pixels[i]=0
    while(todo.length){
      const k=todo.pop()
      min=Math.min(min,k%96);max=Math.max(max,k%96);count++
      for(const m of [k+1,k-1,k+96,k-96])if(pixels[m]===v){pixels[m]=0;todo.push(m)}
    }
    if(count>200){cars++;if(max-min<16)turned=true}
    if(count>=15&&count<=20&&v>215)people++
    if(v===110&&count===16)cones++
  }
  return {cause:cars>=2&&turned?'crash':cones>=3?'works':'traffic',people}
}
export function scan(p,length,speed,time){
  const dt=speed>20?.15:.5
  const frame=(t,offset)=>mosaic(length,p.flow,speed,t,offset)
  return measure(frame(time-dt,0),frame(time,0),frame(time-60,-60),dt)
}
export function report(p,stats,coords,system,close=false){
  const {cause,people}=inspect(closeup(p))
  const advice=cause==='crash'?'建议立即报警 110 并拨打 120':stats.severe?'建议联系交警 122 疏导交通':'持续观察车流变化'
  return {...stats,coords,system,cause,people:cause==='crash'&&close?people:null,advice}
}
