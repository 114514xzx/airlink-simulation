import React,{useEffect,useMemo,useRef,useState} from 'react'
import {motion,useReducedMotion} from 'motion/react'
import {LineChart,Line,XAxis,YAxis,ResponsiveContainer,ReferenceLine} from 'recharts'
import {Button,Segmented,Select,Slider,Switch,Dialog,bounce,Count,Popover} from './controls'
import {Info,ArrowUp,Wind,Maximize2,Pause,Play,RotateCcw,Plus,Minus} from './icons'
import {dirs,clamp} from './engine'
import {xflow,bays,lastFrame,colorStops,colorLimit} from './xflow'
import {resolvePressure} from './windPressure'
import {climbSeconds} from './cityEngine'
import {pressureScene} from './pressureScene'
import './pressure.css'

const initialPose={yaw:-.46,pitch:.49,zoom:1}
const value=n=>Math.abs(n)<.05?'0.0':n.toFixed(1)
const palette={background:'linear-gradient(90deg,'+colorStops.join(',')+')'}
const curve=xflow.frames.map(f=>({t:f.t,values:f.stations.map(v=>v.mean)}))

const phase=t=>t<1?'离车前':t<4?'规定上升':'上升结束'

function PressureCanvas({frame,slot=-1,pose=initialPose,setPose,cargo=true,rotors=true}){
  const canvas=useRef(),scene=useRef(),drag=useRef()
  const [software,fallback]=useState(false)
  const [tip,showTip]=useState(null)
  useEffect(()=>showTip(null),[slot,pose,cargo,rotors])
  useEffect(()=>{
    const el=canvas.current
    const lost=()=>fallback(true)
    el.addEventListener('webglcontextlost',lost)
    try{scene.current=pressureScene(el,software)}
    catch(e){if(!software)lost();else throw e}
    return ()=>{
      el.removeEventListener('webglcontextlost',lost)
      scene.current?.dispose()
      scene.current=null
    }
  },[software])
  useEffect(()=>{scene.current?.render({frame,slot,...pose,cargo,rotors})},[frame,slot,pose,cargo,rotors,software])
  function move(dx,dy,origin){
    setPose({...origin,yaw:origin.yaw-dx*.012,pitch:clamp(origin.pitch+dy*.012,-1.49,1.49)})
  }
  return <><canvas className="pressure-model" key={String(software)} ref={canvas} data-frame={typeof frame==='number'?frame:'live'} data-sample={frame.t}
    aria-label={setPose?'机身静压三维模型，拖动或按方向键旋转':'三机静压着色预览'}
    tabIndex={setPose?0:undefined}
    onPointerDown={e=>{
      if(!setPose)return
      e.currentTarget.setPointerCapture(e.pointerId)
      drag.current={x:e.clientX,y:e.clientY,pose}
    }}
    onPointerMove={e=>{
      if(!setPose)return
      const a=drag.current
      if(a){move(e.clientX-a.x,e.clientY-a.y,a.pose);return}
      const r=e.currentTarget.getBoundingClientRect(),x=e.clientX-r.x,y=e.clientY-r.y
      const hit=scene.current?.probe(x/r.width,y/r.height)
      showTip(hit?{...hit,left:clamp(x,82,r.width-82),top:Math.max(8,y-40)}:null)
    }}
    onPointerLeave={()=>showTip(null)}
    onLostPointerCapture={()=>{drag.current=null}}
    onKeyDown={e=>{
      const d={ArrowLeft:[-16,0],ArrowRight:[16,0],ArrowUp:[0,16],ArrowDown:[0,-16]}[e.key]
      if(d&&setPose){e.preventDefault();move(...d,pose)}
    }}/>
    {tip&&<span className="pressure-tip" style={{left:tip.left,top:tip.top}}>{bays[tip.bay].label} · 插值 {value(tip.read(frame))} Pa</span>}</>
}

function Scale({limit=colorLimit}){
  return <div className="pressure-scale"><span>≤ −{limit}</span><i style={palette}/><span>0</span><span>≥ {limit} Pa</span></div>
}
const angle=n=>Math.round(n)%360+'°'
const windLabel=f=>f.wind?dirs[Math.round(f.dir/45)%8]+'风 '+f.wind.toFixed(1)+' m/s':'静风'
const direction=f=>f.relative<.001?'无相对风':Math.abs(f.yaw)<.5?'正迎风':Math.abs(f.yaw)>179.5?'正尾风':(f.yaw>0?'右':'左')+angle(Math.abs(f.yaw))
const roofIds=s=>s.roof.map(d=>d?.id||'空位')
function Traces({f,large=false,slot=-1,history,roof=false}){
  const reference=!history
  const end=roof?0:reference?6:climbSeconds
  const start=roof?-36:0
  const data=roof?history.map(p=>({t:p.t-f.t,values:p.values})):history||curve
  const bound=Math.max(1,...data.flatMap(row=>row.values.map(Math.abs)))
  const top=Math.max(2,Math.ceil(bound/(bound>10?5:1))*(bound>10?5:1))
  const ticks=roof?[-36,-24,-12,0]:Array.from({length:end+1},(_,i)=>i)
  const tick={fill:'#4b657b',fontSize:large?11:10}
  return <div className="pressure-plot" aria-label="三个机位的静压均值曲线">
    <ResponsiveContainer width="100%" height="100%" minWidth={1}>
      <LineChart data={data} margin={{left:0,right:large?16:13,top:6,bottom:0}}>
        <XAxis dataKey="t" type="number" domain={[start,end]} ticks={ticks} tickFormatter={v=>roof&&v===0?'现在':v+'s'} height={18} tick={tick} tickLine={false} axisLine={false}/>
        <YAxis domain={reference?[-180,80]:[-top,top]} ticks={reference?[-160,-80,0,80]:[-top,0,top]} width={large?35:26} tick={tick} tickLine={false} axisLine={false}/>
        <ReferenceLine y={0} stroke="#687f9159" strokeDasharray="3 3"/>
        {bays.map((bay,i)=><Line key={i} dataKey={'values['+i+']'} stroke={bay.color} strokeWidth={slot===i?2.6:large?1.9:1.45} opacity={slot<0||slot===i?1:.25} dot={data.length===1?{r:2}:false} isAnimationActive={false}/>)}
        {!roof&&<ReferenceLine x={f.t} stroke="#213e55" strokeWidth={1.8}/>}
      </LineChart>
    </ResponsiveContainer>
  </div>
}

export function LaunchPanel({s,inspect}){
  const reduced=useReducedMotion()
  const st=s.stations.find(st=>st.dispatch===s.launchChart.start)
  const lifting=st.lift.at(-1).t<climbSeconds
  const history=lifting?st.lift:s.roofPressure
  const ids=lifting?s.launchChart.ids:roofIds(s)
  const sample=history.at(-1)
  const f=useMemo(()=>resolvePressure(sample),[sample])
  const expand=i=>inspect(i,lifting?'lift':'roof')
  return <motion.section className="launch-card glass" aria-label="三机起飞风压图"
    initial={reduced?false:{opacity:0,scale:.64,y:22}} animate={{opacity:1,scale:1,y:0}}
    exit={{opacity:0,scale:reduced?1:.89,transition:{duration:.22}}} transition={bounce}>
    <div className="field"><h2><Wind size={17}/>{lifting?'离车估算':'车顶估算'}</h2>
      <small>{Math.abs(f.yaw)>90?'尾风近似':direction(f)} · {f.relative.toFixed(1)} m/s</small>
      <Button size="small" aria-label="展开三机风压" onClick={()=>expand(-1)} icon={<Maximize2 size={15}/>}/>
    </div>
    <div className="mini-pressure">
      <PressureCanvas frame={f}/>
      <div className="bay-preview">{bays.map((b,i)=><motion.button key={b.caseId} style={{'--bay':b.color}}
        aria-label={'查看'+b.label+'机位 '+ids[i]} whileHover={{y:-2,scale:1.035}} whileTap={{scale:.91}} transition={bounce} onClick={()=>expand(i)}>
        <span><i/>{b.label} · {ids[i]}</span><strong><Count live value={Number(value(f.stations[i].mean))} decimals={1}/> <small>Pa</small></strong>
      </motion.button>)}</div>
    </div>
    <Scale limit={f.limit}/>
    <Traces f={f} history={history} roof={!lifting}/>
    <div className="field launch-wind">
      <span>{lifting?'地速 '+f.groundSpeed.toFixed(1)+' m/s':'车速 '+(f.speed*3.6).toFixed(1)+' km/h'} · {angle(f.bodyBearing)}</span>
      <span><ArrowUp size={13} animate={{rotate:f.dir+180}} transition={bounce}/>{windLabel(f)}</span>
    </div>
  </motion.section>
}

function Viewer({initial,s,p,freeze,toggle,update}){
  const [mode,setMode]=useState(initial.mode)
  const [frame,seek]=useState(xflow.fps),[playing,play]=useState(false)
  const [slot,select]=useState(initial.slot),[pose,setPose]=useState(initialPose)
  const [cargo,setCargo]=useState(true),[rotors,setRotors]=useState(true)
  const [station,choose]=useState(null),[cursor,point]=useState(null)
  const launches=s.stations.filter(st=>st.lift)
  const current=launches.find(st=>st.id===station)||launches.at(-1)
  const reference=mode==='ref',roof=mode==='roof'
  const history=reference?null:roof?s.roofPressure:current.lift
  const sample=history?.[cursor??history.length-1]
  const f=useMemo(()=>reference?xflow.frames[frame]:resolvePressure(sample),[reference,frame,sample])
  const ids=reference?bays.map(b=>b.caseId):roof?roofIds(s):current.cargos.map(d=>d.id)
  useEffect(()=>{
    if(!playing)return
    const start=performance.now(),first=frame===lastFrame?0:frame
    let handle
    function tick(now){
      const next=Math.min(lastFrame,first+Math.floor((now-start)*xflow.fps/1000))
      seek(next)
      if(next<lastFrame)handle=requestAnimationFrame(tick)
      else play(false)
    }
    handle=requestAnimationFrame(tick)
    return ()=>cancelAnimationFrame(handle)
  },[playing])
  function switchMode(next){
    play(false);setMode(next);point(null);choose(null)
    freeze(next==='ref')
  }
  function selectLaunch(id){
    const rows=launches.find(st=>st.id===id).lift
    // Sampling times may differ with playback speed. Match elapsed time
    // when switching stations to compare equivalent points in the climb.
    const closest=rows.reduce((best,row,i)=>Math.abs(row.t-f.t)<Math.abs(rows[best].t-f.t)?i:best,0)
    choose(id);point(closest);freeze(true)
  }
  function scrub(index){play(false);seek(index)}
  function zoom(factor){setPose({...pose,zoom:clamp(pose.zoom*factor,.65,2.8)})}
  const options=[{value:-1,label:'三机对比'},...bays.map((b,value)=>({value,label:b.label+'机位'}))]
  const StationChoice=launches.length>4||launches.some(st=>st.name.length>5)?Select:Segmented
  const modes=[{value:'roof',label:'车顶实时'},...(current?[{value:'lift',label:'离车记录'}]:[]),{value:'ref',label:'XFlow 原算例'}]
  return <div className="pressure-view" data-mode={mode}>
    <div className="pressure-heading">
      <Segmented className="pressure-mode" aria-label="风压来源" options={modes} value={mode} onChange={switchMode}/>
      <div className="model-switches">
        <Popover width={Math.min(342,window.innerWidth-32)} align="end" content={close=><div className="pressure-about">
          <div className="field"><b>数据说明</b><Button size="small" onClick={close}>收起</Button></div>
      <p className="pressure-note">{reference?'1–4 秒规定上升 4 米。按机身附近的静压插值着色。灰色附件仅作示意，地图风况不改变原算例。':
      <>{roof?'按车速、车头朝向和环境风估算三个机位，空位显示假设放置无人机时的压差。':'离车时继承货车速度，随后按无人机地速、航向与上升高度估算。'}基于 XFlow 0°–90° 风向差值与 4 米起飞数据。比例、机位布局不同，大侧风受边界影响，结果仅供趋势参考。{Math.abs(f.yaw)>90&&<b> 尾部来流超出算例范围，采用镜像近似。</b>}</>}</p>
        </div>}>
          <Button className="pressure-info" aria-label="风压数据说明" icon={<Info size={16}/>}>数据说明</Button>
        </Popover>
        <span>货运层</span><Switch aria-label="显示货运层" checked={cargo} onChange={setCargo}/>
        <span>旋翼</span><Switch aria-label="显示旋翼" checked={rotors} onChange={setRotors}/>
      </div>
    </div>
    <div className="pressure-heading">
      <Segmented aria-label="对比机位" options={options} value={slot} onChange={select}/>
      {reference?<small>3U_TAKEOFF_4M · 40 帧/秒</small>:roof?
        <span className="roof-motion">车速 {(f.speed*3.6).toFixed(1)} km/h · 车头 {angle(f.bearing)} · {windLabel(f)}</span>:
        <StationChoice className="lift-stations" aria-label="起飞驿站" options={launches.map(st=>({value:st.id,label:st.name}))} value={current.id} onChange={selectLaunch}/>}
    </div>
    <div className="pressure-stage">
      <div className="field">{reference?<><span>{phase(f.t)} · 上升 {f.rise.toFixed(2)} m</span><span>纵向来流 {xflow.wind} m/s</span></>:
        <><span>相对来流 {f.relative.toFixed(2)} m/s · {direction(f)}{Math.abs(f.yaw)>90?' · 尾风近似':''}</span><span>动压 {value(f.pressure)} Pa{!roof?' · 上升 '+f.rise.toFixed(2)+' m':''}</span></>}</div>
      <PressureCanvas frame={reference?frame:f} {...{slot,pose,setPose,cargo,rotors}}/>
      <div className="field stage-bottom"><small>拖动旋转 · 悬停测压</small><Scale limit={f.limit}/>
        <div className="pressure-tools">
          <Button size="small" aria-label="缩小机身" icon={<Minus size={15}/>} onClick={()=>zoom(.83)}/>
          <Button size="small" aria-label="放大机身" icon={<Plus size={15}/>} onClick={()=>zoom(1.2)}/>
          <Button size="small" aria-label="恢复三维视角" icon={<RotateCcw size={15}/>} onClick={()=>setPose(initialPose)}/>
        </div>
      </div>
    </div>
    <div className="pressure-rows">{bays.map((b,i)=>{
      const d=f.stations[i]
      return <motion.button key={i} aria-pressed={slot===i} style={{'--bay':b.color}} onClick={()=>select(slot===i?-1:i)}
        whileHover={{y:-2}} whileTap={{scale:.95}} transition={bounce}>
        <div><b><i/>{b.label} · {ids[i]}</b><strong><Count live value={Number(value(d.mean))} decimals={1}/> Pa</strong></div>
        {reference?<><div><span>静压范围</span><span>{value(d.low)} 至 {value(d.high)} Pa</span></div>
          <div><span>机身竖向力</span><span>{d.fy.toFixed(2)} N</span></div></>:
          <div><span>估算范围</span><span>{value(d.low)} 至 {value(d.high)} Pa</span></div>}
      </motion.button>
    })}</div>
    <div className="field curve-caption"><b>{reference?'平均静压':'平均压差估算'}（Pa）</b>
      <span>{reference?'第 '+(frame+1)+' / '+(lastFrame+1)+' 帧 · '+f.t.toFixed(3)+' s':roof?'最近 36 模拟秒':current.name+'站 · 离车 '+f.t.toFixed(2)+' s'}</span>
    </div>
    <Traces large {...{f,slot,history,roof}}/>
    {reference?<div className="pressure-player">
      <Button type="primary" size="small" icon={playing?<Pause size={14}/>:<Play size={14}/>} onClick={()=>play(!playing)}>{playing?'暂停回放':'播放算例'}</Button>
      <Slider title="XFlow 算例时间" min={0} max={6} step={.025} unit="s" value={f.t} onChange={v=>scrub(Math.round(v*xflow.fps))}/>
      <Button size="small" onClick={()=>scrub(xflow.fps)}>上升起点</Button>
    </div>:roof?<div className="pressure-player roof-controls">
      {s.phase==='drive'?<Button type="primary" size="small" icon={s.running?<Pause size={14}/>:<Play size={14}/>} onClick={toggle}>{s.running?'暂停仿真':'继续仿真'}</Button>:<b>{s.phase==='ready'?'待发车':'已回场'}</b>}
      <span>风速 <Count value={p.wind} decimals={1}/> m/s</span><Slider title="实时环境风速" min={0} max={8} step={.1} unit="m/s" value={p.wind} onChange={wind=>update({wind})}/>
      <span>风向 {p.dir}°</span><Slider title="实时环境风向" min={0} max={359} step={1} unit="°" value={p.dir} onChange={dir=>update({dir})}/>
    </div>:<div className="pressure-player">
      <Button size="small" onClick={()=>{point(0);freeze(true)}}>放飞时刻</Button>
      {history.length>1&&<Slider title="离车记录采样点" min={0} max={history.length-1} step={1} unit="点" value={cursor??history.length-1} onChange={i=>{point(i);freeze(true)}}/>}
      <span>{windLabel(f)} · 航向 {angle(f.bodyBearing)} · 地速 {f.groundSpeed.toFixed(1)} m/s</span>
    </div>}

  </div>
}

export function PressureDialog({initial,close,...props}){
  return <Dialog open={!!initial} close={close} title="三机风压 · XFlow">
    {initial&&<Viewer initial={initial} {...props}/>}
  </Dialog>
}
