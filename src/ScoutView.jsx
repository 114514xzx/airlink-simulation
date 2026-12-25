import {Readings,Atmosphere} from './Dispatch'
import {causes} from './vision'
import React,{useEffect,useRef,useState} from 'react'
import {Button,Segmented} from './controls'
import {motion,useReducedMotion} from 'motion/react'
import {Maximize2,Map as MapIcon,ScanLine,VideoOff,ChevronRight} from './icons'
import {level,speedFor,modeLabel} from './engine'
import {scoutScene} from './scoutScene'
import './scout.css'

export default function ScoutView({live,s,p}){
  const [expanded,expand]=useState(false)
  const [angle,setAngle]=useState('oblique')
  const [software,setSoftware]=useState(false)
  const [failed,fail]=useState(false)
  const small=useRef(),back=useRef(),canvas=useRef()
  const reduced=useReducedMotion()
  useEffect(()=>{
    const el=canvas.current
    const lost=()=>setSoftware(true)
    el.addEventListener('webglcontextlost',lost)
    let cleanup
    try{cleanup=scoutScene(el,live,software)}
    catch(error){console.warn('U-01 3D',error.message);if(software)fail(true);else lost()}
    return ()=>{el.removeEventListener('webglcontextlost',lost);cleanup?.()}
  },[live,software])
  useEffect(()=>{
    if(!expanded)return
    back.current?.focus({preventScroll:true})
    const key=e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open],.floating'))collapse()}
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  },[expanded])
  function collapse(){
    expand(false)
    requestAnimationFrame(()=>small.current?.focus({preventScroll:true}))
  }
  const grade=level(p.flow)
  return <motion.section aria-label="U-01 巡查画面" layout={!reduced}
    className={'scout-view '+(expanded?'wide':'mini')}
    initial={{opacity:0,y:reduced?0:16}} animate={{opacity:1,y:0}} exit={{opacity:0,y:reduced?0:12}}
    transition={{layout:{type:'spring',stiffness:330,damping:34},opacity:{duration:.2}}}>
    <canvas key={String(software)} className="scout-canvas" ref={canvas} data-angle={angle} aria-label="双向车流 3D 仿真"/>
    {failed?<div className="no-webgl"><VideoOff size={20}/>3D 视角需开启浏览器硬件加速</div>:<div className="reticle" aria-hidden="true"/>}
    <Atmosphere sky={p.sky}/>
    {expanded&&s.stats&&<div className="vision-hud"><b>车流识别 · 模拟俯视拼图</b><Readings v={s.stats}/>{s.report&&<p>{causes[s.report.cause]} · {s.report.people!==null?'疑似伤员 '+s.report.people+' 人，待核实':s.report.advice}</p>}</div>}
    <div className="scout-top">
      <span className="camera-id"><i/> U-01 <b>{s.running?modeLabel(s.drones[0]):'已暂停'}</b></span>
      {expanded?<Button ref={back} className="map-return" icon={<MapIcon size={16}/>} onClick={collapse}>返回地图</Button>:<Maximize2 size={17}/>}
    </div>
    <div className="scout-foot">
      <div>
        {expanded&&<div className="camera-road"><ScanLine size={17}/> {s.trip?"路线示意":"G70 福银高速"} · 3D 巡查</div>}
        <div className="camera-data"><b className={'grade g'+grade}>{['畅通','缓行','拥堵'][grade]}</b>
          <strong>{s.stats?.speed??speedFor(p.flow)} <small>km/h</small></strong>
          {expanded&&<strong>{p.flow.toLocaleString()} <small>辆/h</small></strong>}
        </div>
      </div>
      {expanded?<Segmented className="angle" aria-label="镜头视角" options={[{value:'oblique',label:'斜视'},{value:'down',label:'俯视'}]}
        value={angle} onChange={setAngle}/>:<span className="camera-link">3D 巡查 <ChevronRight size={15}/></span>}
    </div>
    {!expanded&&<Button type="text" ref={small} aria-label="展开无人机 3D 视角" className="open-camera" onClick={()=>expand(true)}/>}
  </motion.section>
}
