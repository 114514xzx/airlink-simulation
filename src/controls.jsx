import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {AnimatePresence,motion,useReducedMotion} from 'motion/react'
import {RippleButton} from './magicui/ripple-button'
import {MagicCard} from './magicui/magic-card'
import {BlurFade} from './magicui/blur-fade'
import {NumberTicker} from './magicui/number-ticker'
import {Check,ChevronDown,LoaderCircle,X} from './icons'

export {BlurFade}
export const pop={type:'spring',stiffness:430,damping:32,mass:.82}
export function Count({value,decimals=0}){
  const initial=useRef(value)
  const reduced=useReducedMotion()
  return reduced?value.toLocaleString('en-US',{minimumFractionDigits:decimals}):
    <NumberTicker value={value} decimalPlaces={decimals} startValue={initial.current}/>
}
export function Panel({children,className}){
  return <MagicCard className={'panel magic '+className} gradientColor="#5bf3db" gradientFrom="#7affec55"
    gradientTo="#1e9eb831" gradientSize={260} gradientOpacity={.12}>{children}</MagicCard>
}
const Ripple=motion.create(RippleButton)
export function Button({type,size,icon,loading,block,disabled,className='',children,ref,...props}){
  const pin=['destination','bottleneck','map-truck','flying','open-camera'].includes(className)
  const Element=pin?motion.button:Ripple
  return <Element ref={ref} type="button" disabled={disabled||loading}
    className={['control',!pin&&'ripple',!children&&icon&&'icon-only',type,size,block&&'block',className].filter(Boolean).join(' ')}
    whileHover={disabled?undefined:{scale:pin?1.055:1.026}} whileTap={{scale:pin?.94:.955}}
    transition={pop} {...(!pin?{rippleColor:'#8bffe599',duration:'450ms'}:{})} {...props}>
    {loading?<LoaderCircle size={16} className="spinner"/>:icon}{children}
  </Element>
}

// Motion overlays render outside the blurred and scrollable panels.
function anchorBox(node,width,height,align){
  const r=node.getBoundingClientRect()
  const above=r.bottom+height+16>innerHeight&&r.top>height+16
  const left=align==='end'?r.right-width:align==='center'?r.left+(r.width-width)/2:r.left
  return {position:'fixed',top:above?r.top-height-8:r.bottom+8,left:Math.max(8,Math.min(innerWidth-width-8,left)),width,transformOrigin:above?'bottom':'top'}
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
      initial={{opacity:0,y:3}} animate={{opacity:1,y:0}} exit={{opacity:0}} transition={{duration:.14}}>{title}</motion.div>}</AnimatePresence>,document.body)}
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
      style={pos||{position:'fixed',width,visibility:'hidden'}} initial={{opacity:0,scale:.945,y:-4}} animate={{opacity:1,scale:1,y:0}}
      exit={{opacity:0,scale:.96,y:-3,pointerEvents:'none'}} transition={{duration:.16,ease:'easeOut'}}>
      {typeof content==='function'?content(()=>hide(true)):content}
    </motion.div>}</AnimatePresence>,document.body)}
  </>
}
export function Dropdown({children,items,value,onChange,width=175,align}){
  return <Popover width={width} align={align} menu content={close=>items.map((item,i)=>
    <motion.button type="button" className="option" key={item.value}
      role={value===undefined?'menuitem':'menuitemradio'} aria-checked={value===undefined?undefined:item.value===value}
      initial={{opacity:0,x:-3}} animate={{opacity:1,x:0}} transition={{duration:.12,delay:i*.014}}
      whileTap={{scale:.955}} onClick={()=>{onChange(item.value);close()}}>
      {item.label}{value===item.value&&<Check size={15}/>}
    </motion.button>
  )}>{children}</Popover>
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
    e.preventDefault();e.currentTarget.children[j].focus();onChange(entries[j].value)
  }
  return <div role={nav?'tablist':'radiogroup'} className={nav?'nav':'segments '+className} aria-label={props['aria-label']} onKeyDown={keys}>
    {entries.map(o=>{
      const checked=o.value===value
      return <motion.button key={o.value} type="button" data-id={o.value} className={nav?'nav-option':'segment'}
        role={nav?'tab':'radio'} aria-selected={nav?checked:undefined} aria-checked={nav?undefined:checked}
        id={nav?'tab-'+o.value:undefined} aria-controls={nav?'module':undefined} tabIndex={checked?0:-1}
        onClick={()=>onChange(o.value)} whileTap={{scale:.965}} whileHover={{y:-.5}} transition={pop}>
        {checked&&<motion.span layoutId={id} className={nav?'nav-selection':'segment-active'} transition={{duration:.2,ease:'easeInOut'}}/>}
        <span className="segment-text">{o.label}</span>
      </motion.button>
    })}
  </div>
}
export function Switch({checked,onChange,disabled,...props}){
  return <motion.button type="button" role="switch" className="toggle" aria-checked={checked} disabled={disabled}
    {...props} onClick={()=>onChange(!checked)} whileTap={{scale:.92}} whileHover={{scale:1.05}}>
    <motion.span animate={{x:checked?21:0}} transition={pop}/>
  </motion.button>
}
export function Slider({min,max,step,value,onChange,title,unit}){
  const [show,set]=useState(false)
  const fraction=(value-min)/(max-min)
  const left='calc('+fraction*100+'% + '+(7-fraction*14)+'px)'
  return <div className="slide" onPointerEnter={()=>set(true)} onPointerLeave={()=>set(false)}>
    <div className="rail"><motion.div animate={{width:fraction*100+'%'}} transition={{duration:.09}}/></div>
    <motion.div className="thumb" animate={{left,scale:show?1.18:1}} transition={{left:{duration:show?.035:.18},scale:pop}}/>
    <motion.input aria-label={title} aria-valuenow={value} aria-valuetext={value+' '+unit} type="range" min={min} max={max} step={step}
      value={value} onChange={e=>onChange(e.target.valueAsNumber)} onFocus={()=>set(true)} onBlur={()=>set(false)} onPointerDown={()=>set(true)} onPointerUp={()=>set(false)} onKeyDown={()=>set(true)}/>
    <AnimatePresence>{show&&<motion.div className="slide-tip" style={{left:"clamp(32px,"+left+",100% - 32px)"}} initial={{opacity:0,y:5}} animate={{opacity:1,y:0}} exit={{opacity:0,y:5}}>{value} {unit}</motion.div>}</AnimatePresence>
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
