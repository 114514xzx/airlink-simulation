import React,{useLayoutEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {AnimatePresence,MotionConfig,useReducedMotion} from 'motion/react'
import City from './City'
import Welcome from './Welcome'
import {revealHome} from './finishMotion'
import {Symbols} from './icons'
import {useLook,needsSetup,markSetup} from './uiPreferences'
import {prepareMaps} from './mapSources'
import 'leaflet/dist/leaflet.css'
import '../assets/fonts/cn.css'
import './styles.css'
import './tencent.css'
import './city.css'
import './interface.css'
import './welcome.css'
import './finish.css'

function Shell({firstRun}){
  const look=useLook()
  const [phase,setPhase]=useState(firstRun?'configure':'home')
  const [planning,plan]=useState(false)
  const [ready,setReady]=useState(false)
  const scene=useRef(),city=useRef()
  const reduced=useReducedMotion()||look.reduce
  const setup=phase!=='home',complete=phase==='celebrate'||phase==='launch'
  async function enter(startPlanning,skip){
    await prepareMaps()
    markSetup(true)
    plan(startPlanning)
    setPhase(skip?'home':'celebrate')
  }
  useLayoutEffect(()=>{
    if(phase!=='launch')return
    return revealHome(scene.current,city.current,reduced,()=>setPhase('home'))
  },[phase,reduced])
  useLayoutEffect(()=>{
    if(firstRun&&!setup)city.current?.querySelector('[role=tab][aria-selected=true]')?.focus({preventScroll:true})
  },[firstRun,setup])
  return <MotionConfig reducedMotion={look.reduce?'always':'user'}>
    <Symbols/>
    {phase!=='configure'&&<City ref={city} startPlanning={planning} inert={setup} onReady={setup?()=>setReady(true):undefined}/>}
    {phase==='launch'&&!reduced&&<div className="reveal-mist" aria-hidden="true"/>}
    <AnimatePresence>{setup&&<Welcome ref={scene} {...{enter,complete,ready}} launching={phase==='launch'}
      start={()=>setPhase('launch')}/>}</AnimatePresence>
  </MotionConfig>
}

async function start(){
  const firstRun=needsSetup()
  if(!firstRun)await prepareMaps()
  createRoot(document.getElementById('root')).render(<Shell firstRun={firstRun}/>)
}
start()
