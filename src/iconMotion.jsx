import React,{useState} from 'react'
import {motion} from 'motion/react'
import {AnimateIcon,useAnimateIconContext,useIconVariants} from '@animate-ui/react/icons'
import symbols from '../assets/symbols.svg?raw'

// Adapted from Animate UI's Lucide registry (Elliot Sutton).
// Keep Airlink's sprite as the single source for both animated and static
// glyphs. A numbered key addresses a stroke in its original SVG paint order.
const pop={type:'spring',stiffness:460,damping:19,mass:.76}
function move(initial,animate,transition=pop){
  return {initial:{...initial,transition:pop},animate:{...animate,transition}}
}
const slide=(x,y)=>move({x:0,y:0},{x,y})
const turn=(rotate,delay=0)=>move({rotate:0},{rotate},{duration:.39,delay,ease:'easeInOut'})
const pulse=(key,values,duration=.55,delay=0)=>move({[key]:values[0]},{[key]:values},{duration,delay,ease:'easeInOut'})
const draw=(delay=0)=>move({pathLength:1,opacity:1},{pathLength:[.05,1],opacity:[0,1]},
  {duration:.55,delay,ease:'easeInOut',opacity:{duration:.06,delay}})
const pin=move({scale:1,rotate:0,y:0},{scale:[1,.8,1.08,1],rotate:[0,20,-9,0],y:[0,-5,1,0]},
  {duration:.62,ease:'easeInOut'})
const mark=pulse('y',[0,-2,0,-.8,0])
const corners=sign=>[[-1,-1],[1,-1],[-1,1],[1,1]].map(([x,y])=>slide(1.7*x*sign,1.7*y*sign))
const variants={
  Settings:{group:pulse('rotate',[0,90,180],.74)},
  History:{2:turn(-360)}, CircleHelp:{1:mark,2:mark}, Info:{1:mark,2:mark},
  Maximize:corners(1),Minimize:corners(-1),
  Maximize2:{0:slide(1.5,-1.5),1:slide(1.5,-1.5),2:slide(-1.5,1.5),3:slide(-1.5,1.5)},
  Plus:{0:turn(180),1:turn(180,.065)},Minus:{0:turn(180)},
  X:{0:turn(90),1:turn(90,.07)},RotateCcw:{group:turn(-360)},
  MapPin:{group:pin},MapPinned:{0:pin,2:pin},Map:{1:draw(),2:draw(.09)},
  Layers:{0:slide(0,3.6),2:slide(0,-3.6)},
  Route:{0:draw()},Waypoints:{0:draw(),1:draw(.08),2:draw(.13)},
  Wind:{0:draw(.14),1:draw(.07),2:draw()},
  Navigation:{group:pulse('rotate',[0,14,-12,5,0])},
  LocateFixed:{group:turn(90),5:pulse('scale',[1,.4,1.24,1])},
  Car:{0:pulse('y',[0,-2,.5,-1,0])},
  CloudDownload:{0:slide(0,2),2:slide(0,2)},
  Check:{0:draw()},ChevronRight:{0:slide(3,0)},ArrowUpRight:{group:slide(2,-2)},
  Play:{group:pulse('x',[0,2,-.6,0],.4)},Pause:{0:slide(1.5,0),1:slide(-1.5,0)},
  Search:{group:pulse('rotate',[0,17,-10,5,-1,0],.58)},
  Palette:Object.fromEntries([1,2,3,4].map(i=>[i,pulse('opacity',[1,.08,1],.35,(i-1)*.075)])),
  Eye:{group:pulse('scaleY',[1,.12,1],.36)},EyeOff:{3:draw()},
  Link:{0:slide(1,-1),1:slide(-1,1),2:draw(.08)},
  BookOpen:{1:pulse('scaleX',[1,.72,1.03,1])}
}
const drawings=new Map()
const source=new DOMParser().parseFromString(symbols,'image/svg+xml')
for(const [name,strokes] of Object.entries(variants)){
  const symbol=source.getElementById('icon-'+name)
  if(!symbol)continue
  const parts=Array.from(symbol.children,el=>({
    Shape:motion[el.localName],
    props:Object.fromEntries(Array.from(el.attributes,a=>[a.name,a.value]))
  }))
  drawings.set(name,{parts,animations:{default:strokes}})
}
export const hasIconMotion=name=>drawings.has(name)

// Animate the paths from the entire hit area, including touch and keyboard.
// asChild keeps the original button, accessible name, tab stop and tooltip.
export function IconAction({children,onFocus,onBlur,...props}){
  const [focus,setFocus]=useState(false)
  return <AnimateIcon asChild animateOnHover animateOnTap completeOnStop animate={focus} {...props}
    onFocus={e=>{setFocus(e.target.matches(':focus-visible'));onFocus?.(e)}}
    onBlur={e=>{setFocus(false);onBlur?.(e)}}>
    {children}
  </AnimateIcon>
}
function Strokes({name,controls}){
  const {parts,animations}=drawings.get(name)
  const v=useIconVariants(animations)
  const bind=variants=>variants?{variants,initial:'initial',animate:controls}:null
  return <motion.g {...bind(v.group)}>
    {parts.map(({Shape,props},i)=><Shape key={i} {...props} {...bind(v[i])}
      style={name==='History'&&i===2?{transformOrigin:'12px 12px'}:undefined}/>)}
  </motion.g>
}
export function Drawing({name}){
  const {controls}=useAnimateIconContext()
  return controls&&hasIconMotion(name)?<Strokes name={name} controls={controls}/>:<use href={'#icon-'+name}/>
}
