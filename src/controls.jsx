import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {AnimatePresence,motion,useMotionValue,useSpring,useTransform,useReducedMotion} from 'motion/react'
import {RippleButton} from './magicui/ripple-button'
import {MagicCard} from './magicui/magic-card'
import {BlurFade} from './magicui/blur-fade'
import NumberFlow,{continuous,useCanAnimate} from '@number-flow/react'
import {Switch as ElasticSwitch} from '@animate-ui/react/primitives/radix-ui/switch'
import {Highlight,HighlightItem} from '@animate-ui/react/primitives/effects/highlight'
import {ShimmeringText} from '@animate-ui/react/primitives/texts/shimmering'
import {IconAction} from './iconMotion'
import {useLook} from './uiPreferences'
import {Check,ChevronDown,ChevronRight,LoaderCircle,X} from './icons'

export {BlurFade}
export const pop={type:'spring',stiffness:510,damping:20,mass:.82}
export const bounce={type:'spring',stiffness:460,damping:15,mass:.76}
// Only animate content inside the glass. Keep the heading and its actions
// separate so activating a menu never toggles the section.
export function SideGroup({title,summary,actions,children,className='',initial=false,open,onToggle}){
  const [expanded,setExpanded]=useState(initial)
  const shown=open??expanded
  const id=useId()
  const look=useLook()
  const reduced=useReducedMotion()||look.reduce
  const transition=reduced?{duration:0}:{...pop,damping:27}
  // A spring can briefly make a fitting list scroll. Ease the actual height
  // to its limit and keep the spring on the heading and its controls.
  const fold=reduced?transition:{...transition,height:{duration:.31,ease:[.22,1,.36,1]}}
  return <section className={'side-group '+className}>
    <div className="title">
      <h2><motion.button type="button" className="side-toggle" aria-expanded={shown} aria-controls={id} aria-label={title}
        whileTap={reduced?undefined:{scale:.96}} transition={pop} onClick={()=>{if(open===undefined)setExpanded(!shown);onToggle?.(!shown)}}>
        <ChevronRight size={17} initial={false} animate={{rotate:shown?90:0}} transition={transition}/>
        {title}{summary&&<small>{summary}</small>}
      </motion.button></h2>
      {actions}
    </div>
    <div id={id} className="side-fold" inert={!shown}>
      <AnimatePresence initial={false}>
        {shown&&<motion.div className="fold-clip" initial={{height:0,opacity:0,'--fold-scroll':'hidden'}}
          animate={{height:'auto',opacity:1,transitionEnd:{'--fold-scroll':'auto'}}}
          exit={{height:0,opacity:0}} transition={fold}>
          <div className="fold-content">{children}</div>
        </motion.div>}
      </AnimatePresence>
    </div>
  </section>
}

export function BusyText({children}){
  return <ShimmeringText text={children} duration={1.25} color="var(--muted)" shimmeringColor="var(--mint)"/>
}

// Share one spring-driven background across the list. Keep it inside the
// scrolling content so it moves with its row and never covers a click target.
export function HighlightRows({children,className=''}){
  const [active,setActive]=useState(null)
  return <Highlight mode="parent" controlledItems containerClassName={'glide-rows '+className}
    click={false} value={active} className="glide-plate" transition={pop} exitDelay={0}>
    {React.Children.map(children,(child,i)=>{
      if(!React.isValidElement(child))return child
      const value='row-'+i
      const enter=()=>setActive(value)
      const leave=()=>setActive(v=>v===value?null:v)
      return <HighlightItem asChild value={value}>
        {React.cloneElement(child,{
          onPointerEnter:e=>{if(e.pointerType!=='touch')enter()},
          onPointerDown:enter,onPointerLeave:leave,onPointerCancel:leave,
          onPointerUp:e=>{if(e.pointerType==='touch')leave()},
          onFocus:e=>{if(e.target.matches(':focus-visible'))enter()},onBlur:leave
        })}
      </HighlightItem>
    })}
  </Highlight>
}
// Vertical Motion dock. Measure against the resting hit areas so that a
// magnified icon cannot push adjacent buttons away from the pointer.
function DockItem({pointer,index,children}){
  const reduced=useReducedMotion()
  const distance=useTransform(pointer,y=>Math.abs(y-index-.5))
  const zoom=useTransform(distance,[0,.5,1.5],[1.23,1.12,1])
  const scale=useSpring(zoom,bounce)
  const lift=useTransform(scale,[1,1.23],[0,-5])
  return <motion.div className="dock-item" style={reduced?undefined:{scale,x:lift}}>{children}</motion.div>
}
export function MapDock({children}){
  const pointer=useMotionValue(-3)
  const buttons=React.Children.toArray(children)
  return <div className="zoom glass" onPointerMove={event=>{
    const rect=event.currentTarget.getBoundingClientRect()
    pointer.set((event.clientY-rect.top)*buttons.length/rect.height)
  }} onPointerLeave={()=>pointer.set(-3)}>
    {buttons.map((item,index)=><DockItem pointer={pointer} key={item.key} index={index}>{item}</DockItem>)}
  </div>
}
// A short overshoot on the digit rolls, less travel on the width change.
// Telemetry can update every 100 ms, so let it settle much faster.
const roll={duration:540,easing:'linear(0,.131,.388,.641,.835,.958,1.021,1.044,1.044,1.034,1.022,1.011,1.004,1,.998,.998,.998,1)'}
const resize={duration:400,easing:'cubic-bezier(.2,1.16,.35,1)'}
const liveRoll={duration:165,easing:'cubic-bezier(.2,.88,.32,1)'}
const fade={duration:150,easing:'ease-out'}
const wheels=[continuous]
const sexagesimal={1:{max:5}}
export const Count=React.memo(function Count({value,decimals=0,live=false,clock=false}){
  const {reduce}=useLook()
  const supported=useCanAnimate()
  const format=React.useMemo(()=>({
    minimumIntegerDigits:clock?2:1,minimumFractionDigits:decimals,maximumFractionDigits:decimals
  }),[clock,decimals])
  const formatter=React.useMemo(()=>new Intl.NumberFormat('en-US',format),[format])
  const label=formatter.format(value)
  if(reduce||!supported)return label
  // Preserve a single, immediately readable value for screen readers, copy
  // and text search. The rotating wheels live in a separate shadow tree.
  return <><data className="count-label" value={value}>{label}</data>
    <NumberFlow aria-hidden="true" value={value} locales="en-US" format={format}
      plugins={clock||live?undefined:wheels} digits={clock?sexagesimal:undefined} trend={clock?1:undefined}
      isolate transformTiming={live?liveRoll:resize} spinTiming={live?liveRoll:roll} opacityTiming={fade}/>
  </>
})
export function Panel({children,className,orb=false,steady=false}){
  const light=orb?{mode:'orb',glowSize:220,glowFrom:'#38e6cd',glowTo:'#639ffa',glowBlur:35,glowOpacity:.19}:
    {gradientColor:'#5bf3db',gradientOpacity:.12}
  return <MagicCard className={'panel magic '+className} {...light} gradientFrom="#7affec55"
    initial={steady?false:{scale:.92,y:14,opacity:0}} animate={{scale:1,y:0,opacity:1}} transition={{...pop,delay:orb?0:.055}}
    gradientTo="#1e9eb831" gradientSize={260}>{children}</MagicCard>
}
const Ripple=motion.create(RippleButton)
export function Button({type,size,icon,loading,block,disabled,className='',children,ref,...props}){
  const pin=['destination','bottleneck','map-truck','flying','open-camera'].includes(className)
  const Element=pin?motion.button:Ripple
  const button=<Element ref={ref} type="button" disabled={disabled||loading}
    className={['control',!pin&&'ripple',!children&&icon&&'icon-only',type,size,block&&'block',className].filter(Boolean).join(' ')}
    whileHover={disabled?undefined:{scale:pin?1.09:children?1.045:1.13,y:-1}} whileTap={{scale:children ? .91 : .80,y:1}}
    transition={bounce} {...(!pin?{rippleColor:'#8bffe599',duration:'450ms'}:{})} {...props}>
    {loading?<LoaderCircle size={16} className="spinner"/>:icon}{children}
  </Element>
  return icon?.type?.hasMotion||className==='play'?<IconAction>{button}</IconAction>:button
}

// Motion overlays render outside the blurred and scrollable panels.
function anchorBox(node,width,height,align){
  const r=node.getBoundingClientRect()
  const above=r.bottom+height+16>innerHeight&&r.top>height+16
  const left=align==='end'?r.right-width:align==='center'?r.left+(r.width-width)/2:r.left
  const top=above?r.top-height-8:Math.min(r.bottom+8,innerHeight-height-8)
  return {position:'fixed',top:Math.max(8,top),left:Math.max(8,Math.min(innerWidth-width-8,left)),width,transformOrigin:above?'bottom':'top'}
}
export function Tooltip({children,title}){
  const timer=useRef(),[box,setBox]=useState(null),id=useId()
  function hide(){clearTimeout(timer.current);setBox(null)}
  function show(e){
    const node=e.currentTarget
    clearTimeout(timer.current)
    timer.current=setTimeout(()=>setBox(anchorBox(node,Math.min(242,title.length*14+35),title.length>15?76:32,'center')),340)
  }
  useEffect(()=>()=>clearTimeout(timer.current),[])
  return <>{React.cloneElement(children,{"aria-describedby":box?id:undefined,onPointerEnter:show,onPointerLeave:hide,onPointerDown:hide,onFocus:e=>{if(e.currentTarget.matches(":focus-visible"))show(e)},onBlur:hide,onKeyDown:hide})}
    {createPortal(<AnimatePresence>{box&&<motion.div id={id} role="tooltip" className="hint-pop" style={box}
      initial={{opacity:0,y:6,scale:.85}} animate={{opacity:1,y:0,scale:1}} exit={{opacity:0}} transition={pop}>{title}</motion.div>}</AnimatePresence>,document.body)}
  </>
}
export function Popover({children,content,align='start',width=230,menu=false}){
  const [visible,set]=useState(false),[pos,place]=useState(null)
  const trigger=useRef(null),body=useRef(null),id=useId()
  function hide(restore=false){
    set(false)
    if(restore)trigger.current?.focus({preventScroll:true})
  }
  useLayoutEffect(()=>{
    if(!visible)return
    const move=()=>{if(body.current&&trigger.current)place(anchorBox(trigger.current,width,body.current.offsetHeight,align))}
    const outside=e=>{if(!trigger.current?.contains(e.target)&&!body.current?.contains(e.target))hide()}
    const key=e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();hide(true)}
      if(e.key==='Tab'){
        const controls=body.current.querySelectorAll('button:not(:disabled):not([tabindex="-1"])')
        if(menu||document.activeElement===controls[e.shiftKey?0:controls.length-1])hide(true)
      }
      if(!menu||!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return
      const items=[...body.current.querySelectorAll('button:not(:disabled)')]
      const i=items.indexOf(document.activeElement)
      e.preventDefault()
      items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus()
    }
    move()
    const frame=requestAnimationFrame(()=>body.current?.querySelector('[aria-checked=true],button:not(:disabled)')?.focus({preventScroll:true}))
    window.addEventListener('resize',move);window.addEventListener('scroll',move,true)
    document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',key,true)
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener('resize',move);window.removeEventListener('scroll',move,true)
      document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',key,true)}
  },[visible,width,align,menu])
  return <>{React.cloneElement(children,{ref:trigger,'aria-haspopup':menu?'menu':'dialog','aria-expanded':visible,'aria-controls':visible?id:undefined,
    onClick:()=>set(v=>!v),onKeyDown:e=>{if(e.key==='ArrowDown'){e.preventDefault();set(true)}}})}
    {createPortal(<AnimatePresence>{visible&&<motion.div ref={body} id={id} className="floating" role={menu?'menu':'dialog'} aria-label={children.props['aria-label']||'地图位置'}
      style={pos||{position:'fixed',width,visibility:'hidden'}} initial={{opacity:0,scale:.8,y:-9}} animate={{opacity:1,scale:1,y:0}}
      exit={{opacity:0,scale:.91,y:-4,pointerEvents:'none',transition:{duration:.12}}} transition={pop}>
      {typeof content==='function'?content(()=>hide(true)):content}
    </motion.div>}</AnimatePresence>,trigger.current?.closest('dialog')||document.body)}
  </>
}
export function Dropdown({children,items,value,onChange,width=175,align}){
  return <Popover width={width} align={align} menu content={close=><HighlightRows>{items.map((item,i)=>
    <motion.button type="button" className="option" key={item.value}
      role={value===undefined?'menuitem':'menuitemradio'} aria-checked={value===undefined?undefined:item.value===value}
      initial={{opacity:0,x:-10}} animate={{opacity:1,x:0}} transition={{...pop,delay:Math.min(i,6)*.025}}
      whileTap={{scale:.94}} onClick={()=>{onChange(item.value);close()}}>
      {item.label}{value===item.value&&<Check size={15}/>}
    </motion.button>
  )}</HighlightRows>}>{children}</Popover>
}
export function Select({options,value,onChange,...props}){
  return <Dropdown items={options} value={value} onChange={onChange} align="end" width={props.className==='wind-dir'?149:182}>
    <Button {...props}><motion.span className="choice" key={value} initial={{y:3,opacity:.4}} animate={{y:0,opacity:1}}>{options.find(x=>x.value===value)?.label}</motion.span>
      <ChevronDown size={15}/></Button>
  </Dropdown>
}
export function Segmented({options,value,onChange,className='',...props}){
  const id=useId(),nav=className==='nav'
  const entries=options.map((o,i)=>typeof o==='string'?{label:o,value:i}:o)
  function keys(e){
    const n=entries.length,i=entries.findIndex(o=>o.value===value)
    const j=({Home:0,End:n-1,ArrowRight:(i+1)%n,ArrowLeft:(i+n-1)%n})[e.key]
    if(j===undefined)return
    e.preventDefault();e.currentTarget.querySelectorAll("button")[j].focus({preventScroll:true});onChange(entries[j].value)
  }
  return <div role={nav?'tablist':'radiogroup'} className={nav?'nav':'segments '+className} aria-label={props['aria-label']} onKeyDown={keys}>
    {nav&&<motion.span className="nav-selection" aria-hidden="true" initial={false}
      style={{width:'calc((100% - 8px) / '+entries.length+')'}}
      animate={{x:entries.findIndex(o=>o.value===value)*100+'%'}}
      transition={{type:'spring',stiffness:495,damping:25,mass:.78}}/>}
    {entries.map(o=>{
      const checked=o.value===value
      const button=<motion.button key={o.value} type="button" data-id={o.value} className={nav?'nav-option':'segment'}
        role={nav?'tab':'radio'} aria-selected={nav?checked:undefined} aria-checked={nav?undefined:checked}
        id={nav?'tab-'+o.value:undefined} aria-controls={nav?'module':undefined} tabIndex={checked?0:-1}
        onClick={()=>onChange(o.value)} whileTap={{scale:.88}} whileHover={{y:-1,scale:1.035}} transition={bounce}>
        {checked&&!nav&&<motion.span layoutId={id} className="segment-active" transition={{type:'spring',stiffness:480,damping:25,mass:.78}}/>}
        <span className="segment-text">{o.label}</span>
      </motion.button>
      return nav?<IconAction key={o.value}>{button}</IconAction>:button
    })}
  </div>
}
export function Switch({checked,onChange,disabled,...props}){
  return <ElasticSwitch.Root className="toggle" checked={checked} disabled={disabled} {...props} onCheckedChange={onChange}>
    <ElasticSwitch.Thumb transition={bounce}/>
  </ElasticSwitch.Root>
}
export function Slider({min,max,step,value,onChange,title,unit}){
  const [show,set]=useState(false)
  const fraction=(value-min)/(max-min)
  const left='calc('+fraction*100+'% + '+(7-fraction*14)+'px)'
  return <div className="slide" onPointerEnter={()=>set(true)} onPointerLeave={()=>set(false)}>
    <div className="rail"><motion.div animate={{width:fraction*100+'%'}} transition={{duration:.09}}/></div>
    <motion.div className="thumb" animate={{left,scale:show?1.4:1}} transition={{left:show?{duration:.035}:pop,scale:bounce}}/>
    <motion.input aria-label={title} aria-valuenow={value} aria-valuetext={value+' '+unit} type="range" min={min} max={max} step={step}
      value={value} onChange={e=>onChange(e.target.valueAsNumber)} onFocus={()=>set(true)} onBlur={()=>set(false)} onPointerDown={()=>set(true)} onPointerUp={()=>set(false)} onKeyDown={()=>set(true)}/>
    <AnimatePresence>{show&&<motion.div className="slide-tip" style={{'--tip-position':left}} initial={{opacity:0,y:9,scale:.6}} animate={{opacity:1,y:0,scale:1}} transition={bounce} exit={{opacity:0,y:5,transition:{duration:.1}}}>{value} {unit}</motion.div>}</AnimatePresence>
  </div>
}

function DialogFrame({drawer,close,title,children}){
  const modal=useRef()
  useLayoutEffect(()=>{
    const node=modal.current,prior=document.activeElement
    node.showModal()
    return ()=>{node.close();prior?.focus?.({preventScroll:true})}
  },[])
  return <motion.dialog ref={modal} className={drawer?'sheet':'detail-dialog'} aria-label={title}
    initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} transition={{duration:.19}}
    onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===e.currentTarget)close()}}>
    <motion.div className="dialog-content" initial={drawer?{x:70}:{y:12,scale:.96}} animate={{x:0,y:0,scale:1}} exit={drawer?{x:60}:{y:8,scale:.965}} transition={pop}>
      <div className="title"><h2>{title}</h2><Button className="close" aria-label="关闭" icon={<X size={19}/>} onClick={close}/></div>
      {children}
    </motion.div>
  </motion.dialog>
}
export function Dialog({open,...props}){
  return <AnimatePresence>{open&&<DialogFrame {...props}/>}</AnimatePresence>
}
