import React,{useImperativeHandle,useLayoutEffect,useRef,useState} from 'react'
import {motion,useReducedMotion,useSpring} from 'motion/react'
import {Button,Count,bounce,pop} from './controls'
import {Check,ChevronRight,Map,MapPinned,Route,ArrowUpRight,ShieldCheck,Layers,Pause,Play} from './icons'
import {Brand,reflectLight} from './Header'
import {Appearance,Credentials,sources,useMapForm} from './Settings'
import {localService,online,setOfflineMap} from './mapSources'
import {changeLook,useLook} from './uiPreferences'
import {loadLayout} from './StationEditor'
import {canStartCity} from './cityNetwork'
import DispatchScene from './DispatchScene'
import {Finish,Confetti} from './Finish'
import {departScene} from './finishMotion'

const steps=['欢迎','地图','外观','启用']
const titles=['欢迎使用','选择地图','调整界面','准备出发']
const maps={offline:{title:'离线街道',icon:Layers},...sources}

function Progress({step,reduced,onBack}){
  return <ol className="setup-progress" aria-label="设置进度">
    {steps.map((name,i)=>{
      const done=i<step
      const label=<>
        <span className="setup-dot">{done?<Check size={14} initial={reduced||!onBack?false:{scale:0}} animate={{scale:1}} transition={bounce}/>:i+1}</span>
        <span>{name}</span>
      </>
      return <li key={name} aria-current={step===i?'step':undefined} data-done={done}>
        {i>0&&<span className="setup-track"><motion.i initial={false} animate={{scaleX:i<=step?1:0}} transition={reduced?{duration:0}:pop}/></span>}
        {done&&onBack?<motion.button type="button" className="setup-step" aria-label={'返回'+name}
          onClick={()=>onBack(i)} whileHover={reduced?undefined:{y:-1,scale:1.05}}
          whileTap={reduced?undefined:{scale:.93}} transition={bounce}>{label}</motion.button>
          :<span className="setup-step">{label}</span>}
      </li>
    })}
  </ol>
}

function MapChoice({form,mode,choose,invalid}){
  const source=maps[mode]
  const {config,provider,drafts,error,edit}=form
  return <>
    {config&&<div className="setup-sources" role="group" aria-label="地图来源">
      {Object.entries(maps).map(([id,{title,icon:Icon}])=>
        <motion.button key={id} type="button" aria-pressed={mode===id} onClick={()=>choose(id)}
          whileHover={{y:-2}} whileTap={{scale:.93}} transition={bounce}>
          {mode===id&&<motion.i layoutId="setup-source" transition={pop}/>}
          <Icon size={18}/>{title}
        </motion.button>)}
    </div>}
    {mode==='offline'?<div className="setup-local">
      <div className="setup-row"><span className="setup-icon"><Map size={24}/></span>
        <div><b>{config?'内置示例路网':'使用离线街道'}</b><p>无需 Key，可体验四站接力配送。</p></div>
      </div>
      <div className="setup-row"><span className="setup-icon"><Route size={24}/></span>
        <div><b>跨城市布点与算路</b>
          <p role="status">{!localService?'双击项目里的「启动地图服务.cmd」，即可配置腾讯或高德地图。':
            config?'选择腾讯或高德地图，按真实路网规划路线。以后也可在设置中切换。':
              error?'未连接地图服务，可先离线体验。':'正在读取本机地图配置…'}</p>
        </div>
      </div>
    </div>:<>
      <div className="prefs-heading"><h3>{source.title}密钥</h3>
        <a target="_blank" rel="noreferrer" href={source.url}>前往控制台 <ArrowUpRight size={15}/></a>
      </div>
      <Credentials key={provider} provider={provider} stored={config[provider]} draft={drafts[provider]} edit={edit} keepSaved invalid={error?invalid:null}/>
      <p className="setup-note"><ShieldCheck size={17}/>仅保存所选地图，留空保留原值。</p>
    </>}
  </>
}

function Destination({plan,select,count,mode,ready}){
  return <>
    <p className="setup-summary">{maps[mode].title} · 1 座集运中心 · <Count value={count}/> 座驿站</p>
    <div className="setup-places" role="group" aria-label="进入页面">
      {[[false,MapPinned,'协同仿真',ready?'查看配送任务与三机交接。':'请先完成站点布设与算路。'],[true,Route,'驿站与路线','调整站点，规划配送路线。']].map(([id,Icon,name,detail])=>
        <motion.button type="button" key={name} className="setup-row" disabled={!id&&!ready} aria-pressed={plan===id} onClick={()=>select(id)}
          whileTap={{scale:.96}} whileHover={{x:3}} transition={bounce}>
          {plan===id&&<motion.i layoutId="setup-destination" transition={pop}/>}
          <span className="setup-icon"><Icon size={23}/></span>
          <span><b>{name}</b><span>{detail}</span></span>
          <span className="setup-tick">{plan===id&&<Check size={16} initial={{scale:.1}} animate={{scale:1}} transition={bounce}/>}</span>
        </motion.button>)}
    </div>
    {!ready&&<p className="setup-note">已保留现有布点，完成规划后即可仿真。</p>}
  </>
}

export default function Welcome({enter,complete,ready:mapReady,launching,start,ref}){
  const [step,go]=useState(0),[direction,slide]=useState(1)
  const [busy,wait]=useState(false),[paused,pause]=useState(false)
  const [departed,setDeparted]=useState(false)
  const [offline,chooseOffline]=useState(null)
  const [invalid,setInvalid]=useState(null)
  const [layout]=useState(loadLayout)
  const count=layout.locations.length,ready=canStartCity(layout,layout.locations)
  const [plan,select]=useState(!ready)
  const form=useMapForm()
  const {config,provider,drafts,error,warn}=form
  const useLocal=!config||(offline??(!online||!config[provider].jsKey))
  const mode=useLocal?'offline':provider
  const look=useLook(),original=useRef(look)
  const reduced=useReducedMotion()||look.reduce
  const departing=complete&&!departed
  const finished=complete&&departed
  const heading=useRef(),container=useRef()
  useImperativeHandle(ref,()=>container.current,[])
  const changed=form.dirty||offline!==null||Object.keys(look).some(k=>look[k]!==original.current[k])
  const x=useSpring(0,{stiffness:100,damping:18})
  const y=useSpring(0,{stiffness:100,damping:18})
  function track(e){
    if(e.pointerType==='touch'||reduced||complete)return
    if(look.glint)reflectLight(e)
    if(paused||innerWidth<=900)return
    x.set((e.clientX/innerWidth-.5)*21)
    y.set((e.clientY/innerHeight-.5)*15)
  }
  useLayoutEffect(()=>{
    container.current.scrollTop=0
    heading.current?.focus({preventScroll:true})
  },[step,finished])
  useLayoutEffect(()=>{
    if(!departing)return
    if(reduced||paused){setDeparted(true);return}
    return departScene(container.current,()=>setDeparted(true))
  },[departing,reduced,paused])
  function move(target){
    slide(target>step?1:-1)
    go(target)
  }
  function choose(id){
    chooseOffline(id==='offline')
    if(id!=='offline')form.select(id)
    else warn('')
  }
  function validate(){
    if(mode==='offline')return true
    for(const [id,label] of sources[provider].fields){
      const value=drafts[provider][id]
      if((id==='jsKey'&&!value&&!config[provider][id])||(value&&!/^[A-Za-z0-9_.-]+$/.test(value))){
        setInvalid(id)
        warn(!value?'请填写'+label+'，或选择离线街道。':label+' 含有无效字符，请检查后重试。')
        document.getElementById('map-'+id)?.focus()
        return false
      }
    }
    setInvalid(null)
    return true
  }
  async function finish(skip){
    if(busy)return
    wait(true)
    try{
      if(skip)changeLook(original.current,false)
      else{
        if(mode==='offline')setOfflineMap(true)
        else await form.commit(true)
        changeLook(look)
      }
      await enter(!skip&&plan,skip)
    }catch(e){
      wait(false)
      warn(e.message)
      move(1)
    }
  }
  function next(){
    if(busy||step===1&&(!validate()||localService&&!config&&!error))return
    if(step===3)finish(false)
    else move(step+1)
  }
  const loading=step===1&&localService&&!config&&!error
  return <motion.div className="shell tencent setup" data-step={finished?'done':departing?'depart':step} data-launching={launching}
    data-paused={paused} ref={container} inert={launching}
    exit={{opacity:0,transition:{duration:complete||reduced?0:.28}}}
    onPointerMove={track}
    onKeyDown={e=>{
      if(e.isComposing||e.repeat||busy||e.defaultPrevented)return
      if(e.key==='Escape'&&step){e.preventDefault();move(step-1)}
      if(e.key==='Enter'&&(e.target===heading.current||e.target.closest('.credential input'))){e.preventDefault();next()}
    }}>
    <div className="setup-sky"/>
    {finished&&!reduced&&!paused&&<Confetti/>}
    <div className="setup-frame">
      <div className="setup-head">
        <Brand subtitle="Airlink"/>
        <Progress step={complete?steps.length:step} reduced={reduced} onBack={busy||complete?undefined:move}/>
        {!complete&&(step===0?<Button className="setup-skip" disabled={busy} onClick={()=>finish(true)}>
          {changed?'放弃更改并跳过':'跳过设置'}<ChevronRight size={16}/></Button>:
          <Button className="setup-back" disabled={busy} onClick={()=>move(step-1)}><ChevronRight size={16}/>上一步</Button>)}
      </div>
      <div className="setup-stage">
        {!finished&&<DispatchScene {...{step,mode,reduced,paused,x,y,plan}}/>}
        {finished?<Finish {...{plan,reduced,paused,mapReady,launching,start}} glint={look.glint}/>:
        <div className="setup-copy" inert={departing}>
          <div className={step?'setup-pane glass':'setup-pane'} aria-busy={busy}>
            <motion.div key={step} initial={reduced||!step?false:{x:direction*26,y:9,opacity:.2,scale:.97}}
              animate={{x:0,y:0,opacity:1,scale:1}} transition={{...pop,damping:24,opacity:{duration:.18}}}>
              <h1 ref={heading} tabIndex={-1} className="setup-title">{titles[step]}
                {step===0&&<strong>翼路智联</strong>}
              </h1>
              {step===0?<p className="setup-intro">从集运中心到家门口，<br/>体验货车与三架无人机的接力配送。</p>:
                step===1?<MapChoice {...{form,mode,choose,invalid}}/>:
                step===2?<Appearance update={values=>changeLook(values,false)}/>:<Destination {...{plan,select,count,mode,ready}}/>}
              {step===1&&mode!=='offline'&&error&&<p id="setup-error" role="alert" className="setup-error">{error}</p>}
              <div className="setup-actions">
                <Button type="primary" className="setup-next" disabled={loading} loading={busy} onClick={next}>
                  {busy?(step===3?'正在保存…':'正在进入…'):step===0?'开始设置':step===3?'完成配置':'下一步'}
                  {!busy&&(step===3?<Check size={20}/>:<ChevronRight size={21}/>)}
                </Button>
              </div>
            </motion.div>
          </div>
        </div>}
      </div>
      {!complete&&!reduced&&<Button className="scene-toggle" aria-label={paused?'播放场景动画':'暂停场景动画'}
        icon={paused?<Play size={17}/>:<Pause size={17}/>} onClick={()=>pause(!paused)}/>}
    </div>
  </motion.div>
}
