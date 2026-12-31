import React,{useEffect,useState} from 'react'
import {motion} from 'motion/react'
import truck from '../assets/truck.png'
import drone from '../assets/u2.png'

// Ground coordinates stay in one projected plane. Roofs, roads, windows
// and trees share its two axes, with elevation measured vertically.
const ground='matrix(1 .26 -.66 .47 264 249)'
const at=(u,v,h=0)=>'translate('+(264+u-.66*v)+' '+(249+.26*u+.47*v-h)+')'
const paint=name=>'url(#dispatch-'+name+')'
const colors={
  top:['#fff','#dbf3f8'],wall:['#f7ffff','#c8e6eb'],side:['#b5dae1','#82afc4'],
  road:['#a0bfd0','#7294af'],window:['#a8def2','#68a7ca'],lawn:['#d2f6dd','#92e2bf'],
  leaves:['#a2f3c7','#14a582'],jade:['#49e6bf','#007867'],glass:['#ebfffc','#84d8d3'],
  pin:['#39e6bc','#008474'],edge:['#b9efee','#6ab4c7']
}

function Building({u,v,w,d,h,warehouse=false}){
  const floors=Array.from({length:Math.floor((h-15)/16)},(_,i)=>i*16+12)
  return <>
    <rect width={w+25} height={d+8} rx="8" transform={ground+' translate('+u+' '+v+')'} fill="#408a99" opacity=".16"/>
    <g transform={at(u,v,h)}>
      <g transform={'translate('+(-.66*d)+' '+(.47*d)+') skewY(14.574)'}>
        <rect width={w} height={h} fill={paint('wall')}/>
        {warehouse?<g>
          <rect width={w} height="15" fill={paint('jade')}/>
          {[12,55,98].map(x=><g key={x} transform={'translate('+x+' 28)'}>
            <rect width="35" height={h-28} rx="2" fill="#7696ac"/>
            <rect x="1" y="2" width="32" height={h-32} fill={paint('side')}/>
            {[10,17,24,31].map(y=><path key={y} d={'M1 '+y+'h32'} stroke="#e2f3fc" strokeWidth="1.7"/>)}
          </g>)}
        </g>:floors.map(y=><rect key={y} x="5" y={y} width={w-10} height="8" rx="1.5" fill={paint('window')}/>)}
      </g>
      <g transform={'translate('+w+' '+(.26*w)+') matrix(-.66 .47 0 1 0 0)'}>
        <rect width={d} height={h} fill={paint('side')}/>
        {warehouse?<><rect width={d} height="15" fill="#057f79"/>
          {[14,25,36,49,60,71].map(x=><rect key={x} x={x} y="27" width="7" height="17" fill="#598da6"/>)}</>:
          floors.map(y=><rect key={y} x="5" y={y} width={d-10} height="8" fill="#639abc" opacity=".64"/>)}
      </g>
      <g transform="matrix(1 .26 -.66 .47 0 0)">
        <rect width={w} height={d} fill={paint('top')} stroke="white" strokeWidth="2"/>
        <rect x="5" y="5" width={w-10} height={d-10} fill="none" stroke="#c3e3e9" strokeWidth="2"/>
        {warehouse?<path transform="translate(39 15) scale(1.45)" d="M1 29 18 4h11L12 29zM14 35 35 4h11L25 35zM30 35 45 13l2 12-7 10z" fill={paint('jade')}/>:
          <rect x={w*.29} y={d*.25} width={w*.36} height={d*.4} fill="#bedfe9" stroke="white" strokeWidth="3"/>}
      </g>
    </g>
  </>
}

function Tree({point:[u,v,s=1]}){
  return <g transform={at(u,v)+' scale('+s+')'}>
    <ellipse rx="19" ry="7" cx="6" fill="#378670" opacity=".2"/>
    <rect x="-2.5" y="-19" width="5" height="20" rx="2" fill="#5f968e"/>
    <ellipse cy="-26" rx="15" ry="21" fill={paint('leaves')}/>
  </g>
}

const Town=React.memo(function Town(){
  return <>
    <ellipse cx="398" cy="522" rx="280" ry="41" fill="#267c91" opacity=".32" filter="url(#dispatch-blur)"/>
    {[39,24,7,0].map((h,i)=><g key={h} transform={'translate(0 '+h+') '+ground}>
      <rect width="494" height="375" rx="48" fill={paint(['edge','glass','edge','top'][i])} stroke="#f5ffff" strokeWidth={i===3?5:2}/>
    </g>)}
    <g transform={ground}>
      <rect x="9" y="9" width="476" height="357" rx="40" fill="#d5edee" stroke="#bde1e7" strokeWidth="2"/>
      <rect x="18" y="20" width="256" height="169" rx="24" fill={paint('lawn')}/>
      <rect x="285" y="18" width="188" height="170" rx="24" fill="white"/>
      <rect x="16" y="324" width="457" height="34" rx="16" fill={paint('lawn')}/>
      <path d="M4 259H355Q431 259 431 176V92" stroke="white" strokeWidth="111" fill="none"/>
      <path d="M6 259H355Q431 259 431 176V92" stroke={paint('road')} strokeWidth="97" fill="none"/>
      <path d="M8 259H355Q431 259 431 176V92" stroke="white" strokeDasharray="20 15" strokeWidth="4" fill="none"/>
      <path d="M6 217H355Q389 217 389 173M6 301H355Q473 301 473 181" stroke="#ecfaff" strokeWidth="3" fill="none"/>
      <path d="M14 284H355Q456 284 456 178V133" stroke="#26fff5" strokeWidth="9" fill="none" opacity=".28"/>
      <path d="M14 284H355Q456 284 456 178V133" stroke="#b8ffed" strokeWidth="4" fill="none"/>
      <path className="setup-road" d="M14 284H355Q456 284 456 178V133" stroke="#fff" strokeDasharray="55 560" strokeWidth="4" strokeLinecap="round" fill="none"/>
      {[0,1,2,3,4,5,6].map(i=><rect key={i} x="322" y={221+11*i} width="26" height="6" rx="1" fill="white" opacity=".8"/>)}
      <g transform="translate(350 259)">
        <g className="setup-exit-road">
          <path d="M0 0H800" stroke="white" strokeWidth="111"/>
          <path d="M0 0H800" stroke="#7c9db6" strokeWidth="97"/>
          <path d="M0 -42H800M0 42H800" stroke="#ecfaff" strokeWidth="3"/>
          <path d="M0 0H800" stroke="white" strokeDasharray="20 15" strokeWidth="4"/>
          <path d="M0 25H800" stroke="#b8ffed" strokeWidth="4"/>
        </g>
      </g>
    </g>
    <Building u={56} v={38} w={60} d={55} h={88}/>
    <Building u={137} v={32} w={54} d={58} h={125}/>
    <Building u={203} v={40} w={50} d={61} h={79}/>
    <Building u={80} v={113} w={76} d={49} h={56}/>
    <Building u={307} v={41} w={144} d={89} h={71} warehouse/>
    {[[38,91,.85],[49,137,1.09],[36,171,.64],[187,151,.73],[230,120,1.14],[241,166,.8],[267,148,.85],[302,156,.65],[441,150,.8],
      [60,337,.73],[100,345,1.02],[129,341,.68],[364,339,.63],[398,337,1.06],[446,333,.76]].map(pt=><Tree key={pt[0]} point={pt}/>)}
  </>
})

function Stop({done}){
  return <g transform="translate(588 302)">
    <ellipse cy="12" rx="32" ry="13" fill="#00a996" opacity=".16"/>
    <ellipse className="setup-signal" cy="12" rx="27" ry="11" fill="none" stroke="#008e87" strokeWidth="3"/>
    <g className="setup-marker">
      <path d="M0 1C-4 1-37-37-37-57A37 37 0 1 1 37-57C37-37 4 1 0 1" fill={paint('pin')} stroke="#f2fffe" strokeWidth="3"/>
      <g fill="none" stroke="white" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
        {done?<path d="M-15-55l11 11 20-23" strokeWidth="6"/>:<path d="M0-75l16 9v18L0-39l-16-9v-18zM0-39v-18l16-9M0-57l-16-9M8-61.5l-16-9"/>}
      </g>
    </g>
  </g>
}

const flight=[
  [[149,205,156],[345,117,223],[526,161,143]],
  [[164,167,147],[370,145,199],[566,114,155]],
  [[169,208,170],[366,105,236],[542,163,164]],
  [[240,165,139],[422,137,195],[606,117,142]]
]
function pathFor(step,i,[x,y]){
  const a=157+i*50+step*13,b=284+i*10+step*3.38
  return 'M'+a+' '+b+' Q'+[a-116,a+10,x-96][i]+' '+(y-[12,16,34][i])+' '+x+' '+y
}

export default function DispatchScene({step,mode,plan,reduced,paused,x,y}){
  const still=reduced||paused
  const [airborne,launch]=useState(reduced)
  useEffect(()=>{
    // Let the loaded type and parked vehicles reach the compositor before
    // timing takeoff. A cold browser can use up the whole spring on paint.
    let cancelled=false,frame
    document.fonts.ready.then(()=>{
      if(cancelled)return
      frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(()=>launch(true))})
    })
    return ()=>{cancelled=true;cancelAnimationFrame(frame)}
  },[])
  const flying=airborne||reduced||step>0
  const spring=still?{duration:0}:{type:'spring',stiffness:124,damping:16}
  const marked=step===3&&!plan
  return <div className="setup-art" aria-hidden="true" data-still={still} data-map={mode}>
    <motion.svg viewBox="0 0 800 650" fill="none" style={reduced?undefined:{x,y}}>
      <defs>
        {Object.entries(colors).map(([name,[from,to]])=><linearGradient key={name} id={'dispatch-'+name} x2="1" y2="1">
          <stop stopColor={from}/><stop offset="1" stopColor={to}/>
        </linearGradient>)}
        <filter id="dispatch-blur" x="-50%" y="-150%" width="200%" height="400%"><feGaussianBlur stdDeviation="25"/></filter>
      </defs>
      <motion.g initial={false} animate={{y:flying?0:16,scale:flying?1:.96}} transition={spring}>
        <g className="setup-town">
          <Town/>
          <motion.g initial={false} animate={{opacity:flying?1:0,y:flying?0:35,scale:step===1?1.14:1}} transition={spring}>
            <Stop done={marked}/>
          </motion.g>
        </g>
        <motion.g initial={false} animate={{x:step*13,y:step*3.38}} transition={spring}>
          <g className="setup-drive">
            <ellipse cx="238" cy="407" rx="108" ry="22" transform="rotate(14.57 238 407)" fill="#254869" opacity=".36"/>
            <image href={truck} x="94" y="254" width="284" height="170.4"/>
          </g>
        </motion.g>
        <motion.g strokeLinecap="round" initial={false} animate={{opacity:flying?1:0}} transition={still?{duration:0}:{delay:.2,duration:.35}}>
          {flight[step].map((pt,i)=>{
            const d=pathFor(step,i,pt)
            return <motion.path key={i} initial={false} animate={{d}} transition={spring}
              className="setup-dash" stroke="currentColor" strokeDasharray="6 11" strokeWidth="3"/>
          })}
        </motion.g>
        {flight[step].map(([x,y,w],i)=><motion.g key={i}
          initial={false}
          animate={flying?{x,y,scale:w/200}:{x:157+i*50,y:277+i*10,scale:.24}}
          transition={{...spring,delay:still?0:[.08,.02,.135][i]}}>
          <g className="setup-flight">
            <g className={'setup-copter rotor-'+i}>
              <image href={drone} width="200" height="106.67" x="-100" y="-53"/>
            </g>
          </g>
        </motion.g>)}
      </motion.g>
    </motion.svg>
    {step===2&&<div className="setup-preview glass">
      <span>车顶机位</span>
      <b>3 / 3</b>
      <span>{[0,1,2].map(i=><motion.i key={i} initial={still?false:{scaleY:0}} animate={{scaleY:1}} transition={{...spring,delay:still?0:.12*i}}/>)}</span>
    </div>}
  </div>
}
