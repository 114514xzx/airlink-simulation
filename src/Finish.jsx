import React,{useEffect,useLayoutEffect,useRef} from 'react'
import {motion} from 'motion/react'
import {pop,bounce} from './controls'
import {Check,LoaderCircle} from './icons'

const foil=['#fb498a','#ff8054','#f7b52a','#12bf8b','#24bbdc','#4c83ff','#9b67ff']

// One finite burst. Position is a function of time, so the tails follow
// the same trajectory on a busy GPU and on a high-refresh-rate display.
export function Confetti(){
  const canvas=useRef()
  useEffect(()=>{
    const el=canvas.current,ctx=el.getContext('2d')
    if(!ctx)return
    const scale=Math.min(devicePixelRatio,2)
    const pieces=Array.from({length:innerWidth<690?92:168},(_,i)=>{
      const rand=Math.random,side=i%2
      return {side,color:foil[i%7],ribbon:i%9===0,delay:rand()*.5,
        lift:.68+rand()*.84,reach:.16+rand()*.75,base:.67+rand()*.24,
        spin:(rand()-.5)*17,angle:rand()*6.28,unit:4.2+rand()*5.5,wind:rand()*4+2}
    })
    let frame,begin,w,h
    function resize(){
      w=el.clientWidth;h=el.clientHeight
      el.width=w*scale;el.height=h*scale
      ctx.setTransform(scale,0,0,scale,0,0)
    }
    function draw(now){
      begin??=now
      const time=(now-begin)/1000
      ctx.clearRect(0,0,w,h)
      if(time>4.8)return
      for(const p of pieces){
        const t=time-p.delay
        if(t<0)continue
        const phase=t*p.wind+p.angle
        const x=w*(p.side+(1-2*p.side)*(p.reach*(1-Math.exp(-1.95*t))-.025))+Math.sin(phase)*18
        const y=h*(p.base-p.lift*(1-Math.exp(-2.9*t))+.28*t+.052*t*t)+10*Math.cos(phase)
        if(y>h+120||y<-140)continue
        const size=p.unit*(w<690?.76:1)
        ctx.save()
        ctx.translate(x,y)
        ctx.globalAlpha=Math.min(1,Math.max(0,4.8-time))
        if(p.ribbon){
          ctx.rotate(.48*Math.sin(phase))
          for(let i=0;i<30;i++){
            const a=i*.43+phase
            ctx.strokeStyle=Math.cos(a)>0?p.color:'#ffffff'
            ctx.lineWidth=size*(.42+.26*Math.abs(Math.cos(a)))
            ctx.lineCap='round'
            ctx.beginPath()
            ctx.moveTo(Math.sin(a)*size,i*size*.36)
            ctx.lineTo(Math.sin(a+.43)*size,(i+1)*size*.36)
            ctx.stroke()
          }
        }else{
          ctx.rotate(p.spin*t+p.angle)
          ctx.scale(.18+.82*Math.abs(Math.sin(phase)),1)
          ctx.fillStyle=p.color
          ctx.fillRect(-size*.46,-size*.84,size*.92,size*1.68)
          ctx.fillStyle='rgba(255,255,255,'+(.28+.27*Math.sin(phase*2))+')'
          ctx.fillRect(-size*.46,-size*.84,size*.64,size*.52)
        }
        ctx.restore()
      }
      frame=requestAnimationFrame(draw)
    }
    resize()
    const observer=new ResizeObserver(resize)
    observer.observe(el)
    frame=requestAnimationFrame(draw)
    return ()=>{observer.disconnect();cancelAnimationFrame(frame)}
  },[])
  return <canvas className="finish-confetti" ref={canvas} aria-hidden="true"/>
}

export function Finish({mapReady,plan,start,launching,reduced,paused,glint}){
  const button=useRef()
  const still=paused||reduced
  useLayoutEffect(()=>{
    if(mapReady)button.current.focus({preventScroll:true})
  },[mapReady])
  function light(e){
    if(!glint||still||launching)return
    const el=e.currentTarget,r=el.getBoundingClientRect()
    const x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height
    el.style.setProperty('--spec-x',x*100+'%')
    el.style.setProperty('--spec-y',y*100+'%')
    el.style.setProperty('--tilt-x',(y-.5)*-13+'deg')
    el.style.setProperty('--tilt-y',(x-.5)*12+'deg')
  }
  function reset(e){
    for(const key of ['--tilt-x','--tilt-y','--spec-x','--spec-y'])e.currentTarget.style.removeProperty(key)
  }
  return <div className="finish-panel">
    <div className="finish-message" role="status">
      <motion.div className="finish-seal" initial={still?false:{scale:.32,rotate:-38}} animate={{scale:1,rotate:0}} transition={bounce}>
        <Check size={32} strokeWidth={3.2}/>
      </motion.div>
      <motion.h1 initial={still?false:{opacity:0,y:22,scale:.94}} animate={{opacity:1,y:0,scale:1}} transition={{...pop,delay:.06}}>配置完成</motion.h1>
      <motion.p initial={still?false:{opacity:0,y:14}} animate={{opacity:1,y:0}} transition={{...pop,delay:.12}}>
        {plan?'去地图上布设站点，规划配送路线。':'车队已就绪，准备出发。'}
      </motion.p>
    </div>
    <div className="finish-action">
      <div className="prism-hit">
        <button type="button" className="prism" ref={button} onClick={start}
          disabled={!mapReady||launching} aria-busy={!mapReady}
          onPointerMove={light} onPointerLeave={reset} onPointerCancel={reset}>
          <span className="prism-body" aria-hidden="true">
            <span className="prism-film"/>
            <span className="prism-shine"/>
          </span>
          <span className="prism-caption">{mapReady?'进入主页':'正在准备地图'}
            {mapReady?<svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 12h17m-7-7 7 7-7 7"/></svg>:<LoaderCircle className="spinner" size={20}/>}
          </span>
          <i aria-hidden="true"/><i aria-hidden="true"/>
        </button>
      </div>
    </div>
  </div>
}
