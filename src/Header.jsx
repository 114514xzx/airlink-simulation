import React,{useState,useEffect} from 'react'
import {Button,Tooltip,Segmented,BlurFade,pop,Count} from './controls'
import Settings from './Settings'
import {Settings as Gear,History,CircleHelp,Maximize,Minimize} from './icons'
import {toast} from 'sonner'
import {useReducedMotion} from 'motion/react'

export function IconBtn({title,icon:Icon,...props}){
  return <Tooltip title={title}><Button type="text" aria-label={title} icon={<Icon key={title} size={19} initial={{opacity:.5,scale:.8}} animate={{opacity:1,scale:1}} transition={pop}/>} {...props}/></Tooltip>
}
export function Brand({subtitle}){
  const id=React.useId()
  return <div className="brand"><svg viewBox="0 0 48 40" aria-hidden="true"><defs><linearGradient id={id} className="wing" x2="1" y2="1"><stop stopColor="#7affdf"/><stop offset="1" stopColor="#16d6bb"/></linearGradient></defs><path fill={'url(#'+id+')'} d="M1 29 18 4h11L12 29zM14 35 35 4h11L25 35z"/><path fill="#ecfffc" d="M30 35 45 13l2 12-7 10z"/></svg><b>翼路智联</b><span>{subtitle||'车机协同仿真平台'}</span></div>
}
function Clock(){
  const [now,set]=useState(new Date())
  useEffect(()=>{const timer=setInterval(()=>set(new Date()),1000);return ()=>clearInterval(timer)},[])
  return <time dateTime={now.toTimeString().slice(0,8)}><Count clock value={now.getHours()}/>:<Count clock value={now.getMinutes()}/>:<Count clock value={now.getSeconds()}/></time>
}
export function Header({tab,open,change,tabs,subtitle}){
  const reduced=useReducedMotion()
  const [full,setFull]=useState(false),[settings,showSettings]=useState(false)
  useEffect(()=>{const fn=()=>setFull(!!document.fullscreenElement);document.addEventListener('fullscreenchange',fn);return ()=>document.removeEventListener('fullscreenchange',fn)},[])
  return <><header>
    <BlurFade delay={.035} duration={.32}><Brand subtitle={subtitle}/></BlurFade>
    <Segmented className="nav" aria-label="仿真视图" options={tabs.map(([value,label,Icon])=>({value,
      label:<><Icon size={17} animate={tab===value&&!reduced?{rotate:[-16,9,-3,0],scale:[.7,1.27,.94,1]}:{rotate:0,scale:1}} transition={{duration:.42}}/>{label}</>
    }))} value={tab} onChange={change}/>
    <div className="head-tools"><span className="status"><i/>仿真模式</span><Clock/><div className="divider"/>
    <IconBtn title="设置" icon={Gear} className="settings-open" onClick={()=>showSettings(true)}/>
    <IconBtn title="任务日志" icon={History} onClick={()=>open('log')}/><IconBtn title="使用说明" icon={CircleHelp} onClick={()=>open('help')}/>
    {document.fullscreenEnabled&&<IconBtn className="full" title={full?'退出全屏':'全屏'} icon={full?Minimize:Maximize} onClick={()=>(full?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(()=>toast.error("浏览器未允许切换全屏"))}/>}</div>
  </header><Settings visible={settings} close={()=>showSettings(false)}/></>
}
// Position the light reflection on the active pane without rerendering the map.
export function reflectLight(e){
  if(e.pointerType==='touch')return
  const pane=e.target.closest('.nav,.panel,.glass,.event')
  if(!pane)return
  const bounds=pane.getBoundingClientRect()
  pane.style.setProperty('--glint-x',(e.clientX-bounds.left)+'px')
  pane.style.setProperty('--glint-y',(e.clientY-bounds.top)+'px')
}
