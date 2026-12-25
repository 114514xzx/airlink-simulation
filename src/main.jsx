import '@ant-design/v5-patch-for-react-19'
import React,{useState,useRef,useEffect} from 'react'
import {createRoot} from 'react-dom/client'
import {Button,ConfigProvider,Slider,Switch,Segmented,Dropdown,Select,Tooltip,Popover,Modal,Drawer,Timeline,Steps,theme,Empty,App as AntApp} from 'antd'
import {motion,AnimatePresence,MotionConfig,useReducedMotion} from 'motion/react'
import {MapPinned,Route,Wind,CloudDownload,ChevronDown,RotateCcw,SlidersHorizontal,Drone,Car,ArrowUp,Package,Check,LocateFixed,Plus,Minus,Layers,TriangleAlert,MapPin,Maximize,Minimize,CircleHelp,Pause,Play,History,ChevronRight,Radio,Navigation,Waypoints,ShieldAlert,CheckCircle2} from 'lucide-react'
import {AnimatedGroup} from './components/animated-group'
import {AnimatedNumber} from './components/animated-number'
import {Tabs} from '@animate-ui/react/primitives/base-ui/tabs'
import {Tabs as BaseTabs} from '@base-ui/react/tabs'
import {AnimatedBackground} from './components/animated-background'
import SpotlightCard from './components/SpotlightCard'
import {mapEngine} from './map'
import ScoutView from './ScoutView'
import {defaults,dirs,colors,jobs,names,limit,stops,STEP,level,speedFor,blank,stamp,start,tick,modeLabel,truckLabel,truckPosition,inYard,snapshot,position,onRoad,toLL,flightPath,airSpeed,targets,note} from './engine'
import truck from '../assets/truck.png'
import u1 from '../assets/u1.png'
import u2 from '../assets/u2.png'
import u3 from '../assets/u3.png'
import 'leaflet/dist/leaflet.css'
import '../assets/fonts/cn.css'
import './styles.css'

const pics=[truck,u1,u2,u3],trafficNames=['畅通','缓行','拥堵'],trafficColors=['#36e6af','#ffbd50','#ff7368']
const tabs=[['main','协同仿真',MapPinned],['traffic','交通路况',Route],['wind','低空风场',Wind]]
const layerNames={traffic:'交通流量',flights:'飞行航线',wind:'风场粒子',labels:'地形标注'}
const units=['G70 福银高速','前方路况巡查','汤院村 · 物资配送','梧桐下村 · 物资配送']
const bearing=deg=>dirs[Math.round(deg/45)%8]
const primary='#43e7c5'
const themeData={
  algorithm:theme.darkAlgorithm,
  token:{colorPrimary:primary,colorInfo:primary,colorBgElevated:'#182430',colorText:'#f1f6fb',colorTextSecondary:'#a9b8c8',
    colorBorder:'#344351',colorBorderSecondary:'#2d3a47',colorBgContainer:'#111b27',borderRadius:9,controlHeight:38,
    fontFamily:'Manrope,NotoLocal,"Microsoft YaHei","PingFang SC",sans-serif',fontSize:14},
  components:{Button:{primaryColor:'#082c29',colorPrimary:primary,colorPrimaryHover:'#74f5d9',colorPrimaryActive:'#28c5ac',defaultShadow:'none'},
    Switch:{colorPrimary:primary,colorPrimaryHover:'#69f2d4',handleBg:'#f1fffc'},
    Tabs:{itemSelectedColor:primary,inkBarColor:primary,itemColor:'#a4b2c2',itemHoverColor:'#edfaff',horizontalItemGutter:30},
    Slider:{handleSize:14,handleSizeHover:16,handleLineWidth:3,handleLineWidthHover:4,railSize:5,railBg:'#354450',railHoverBg:'#4e6276',
      trackBg:primary,trackHoverBg:primary,handleColor:primary,handleActiveColor:primary},
    Segmented:{trackBg:'#0c1521',itemSelectedBg:'#263948',itemSelectedColor:primary},Select:{optionSelectedBg:'#1d4647'}}
}

function IconBtn({title,icon:Icon,...props}){
  return <Tooltip title={title}><Button type="text" aria-label={title} icon={<Icon size={19}/>} {...props}/></Tooltip>
}
function Brand(){
  return <div className="brand"><svg viewBox="0 0 48 40" aria-hidden="true"><defs><linearGradient id="wing" x2="1" y2="1"><stop stopColor="#7affdf"/><stop offset="1" stopColor="#16d6bb"/></linearGradient></defs><path fill="url(#wing)" d="M1 29 18 4h11L12 29zM14 35 35 4h11L25 35z"/><path fill="#ecfffc" d="M30 35 45 13l2 12-7 10z"/></svg><b>翼路智联</b><span>车机协同仿真平台</span></div>
}
function Clock(){
  const [now,set]=useState(new Date())
  useEffect(()=>{const timer=setInterval(()=>set(new Date()),1000);return ()=>clearInterval(timer)},[])
  return <time>{now.toTimeString().slice(0,8)}</time>
}
function Header({tab,open}){
  const reduced=useReducedMotion()
  const [full,setFull]=useState(false)
  useEffect(()=>{const fn=()=>setFull(!!document.fullscreenElement);document.addEventListener('fullscreenchange',fn);return ()=>document.removeEventListener('fullscreenchange',fn)},[])
  return <header>
    <Brand/>
    <BaseTabs.List className="nav" aria-label="仿真视图" activateOnFocus>
      <AnimatedBackground defaultValue={tab} className="nav-selection"
        transition={{ease:'easeInOut',duration:reduced?0:0.2}}>
        {tabs.map(([key,label,Icon])=><Tabs.Tab key={key} value={key} data-id={key} className="nav-option">
          <Icon size={17} aria-hidden="true"/>{label}
        </Tabs.Tab>)}
      </AnimatedBackground>
    </BaseTabs.List>
    <div className="head-tools"><span className="status"><i/>仿真模式</span><Clock/><div className="divider"/>
    <IconBtn title="任务日志" icon={History} onClick={()=>open('log')}/><IconBtn title="使用说明" icon={CircleHelp} onClick={()=>open('help')}/>
    {document.fullscreenEnabled&&<IconBtn className="full" title={full?'退出全屏':'全屏'} icon={full?Minimize:Maximize} onClick={()=>full?document.exitFullscreen():document.documentElement.requestFullscreen()}/>}</div>
  </header>
}
function Range({flow=false,p,update}){
  const val=flow?p.flow:p.wind
  const title=flow?'交通流量':'环境风速'
  const reduced=useReducedMotion()
  return <div className={flow?'range flow':'range'}>
    <div className="field"><label>{flow?<Car/>:<Wind/>}{title}</label>
      <strong style={{color:flow?(level(val)===2?'var(--alert-ink,#ff7368)':trafficColors[level(val)]):val>=limit?'#ffbc52':primary}}>
      {flow&&!reduced?<AnimatedNumber value={val} springOptions={{stiffness:320,damping:33}}/>:flow?val.toLocaleString():val.toFixed(1)}
      <small>{flow?'辆/h':'m/s'}</small></strong>
    </div>
    <Slider ariaLabelForHandle={title} min={flow?200:0} max={flow?2400:15} step={flow?50:.1} value={val}
      onChange={v=>update(flow?{flow:v}:{wind:v})} tooltip={{formatter:v=>flow?v+' 辆/h':v+' m/s'}}/>
    <div className="ticks">{(flow?['畅通','缓行','拥堵']:['0','5','10','15']).map(t=><span key={t}>{t}</span>)}</div>
  </div>
}
function Direction({dir}){
  return <span className="direction"><ArrowUp size={16} style={{transform:'rotate('+(dir+180)+'deg)'}}/>{bearing(dir)}风</span>
}
function Params({p,s,update,reset,tab}){
  return <SpotlightCard spotlightColor="#69fce0" intensity={.125} spotlightSize={255} softness={.8} borderGlow={.5} flare={false} className="panel settings">
    <div className="title"><h2><SlidersHorizontal/>仿真参数</h2>
      <Button type="text" className="reset" onClick={reset} icon={<RotateCcw size={15}/>}>重置</Button>
    </div>
    <Range flow p={p} update={update}/>
    <Range p={p} update={update}/>
    <div className="field"><label><Navigation/>风向</label>
      <Select aria-label="风向" className="wind-dir" value={p.dir} onChange={dir=>update({dir})} options={[...(p.dir%45?[p.dir]:[]),...dirs.map((_,i)=>i*45)].map(dir=>({value:dir,label:<Direction dir={dir}/>}))}/>
    </div>
    <div className="field auto"><label><Waypoints/>自动调度<Tooltip title="发现拥堵后自动巡查，确认拥堵后派出两架配送机。关闭后需手动确认放飞。"><CircleHelp className="hint" tabIndex={0}/></Tooltip></label>
      <Switch aria-label="自动调度" checked={p.auto} onChange={auto=>update({auto})}/></div>
  </SpotlightCard>
}
function Fleet({s,open}){
  const reduced=useReducedMotion()
  return <SpotlightCard spotlightColor="#69fce0" intensity={.125} spotlightSize={255} softness={.8} borderGlow={.5} flare={false} className="panel fleet"><div className="title"><h2><Drone/>车机编队</h2><span className="count">1 车 <i/> 3 机</span></div>
    <AnimatedGroup preset={reduced?'fade':'blur-slide'} className="vehicles">
    {names.map((id,i)=>{
      const d=s.drones[i-1],status=i?modeLabel(d):truckLabel(s)
      const busy=i&&d.mode!=='aboard'
      return <Button type="text" className="vehicle" key={id} onClick={()=>open(i)}>
        <img src={pics[i]} alt=""/>
        <div className="vinfo"><b>{id} <span>{jobs[i]}</span></b><small>{busy?d.speed.toFixed(1)+' m/s · '+(i===1?'巡查':stops[i-2].name):i===0&&s.phase!=='ready'?(inYard(s)?'模拟接驳场':Math.round(s.truckSpeed)+' km/h · '+(s.ramp?'出口匝道':'G70')):units[i]}</small></div>
        <span className="state" style={{color:busy?colors[i]:i&&!d.done?'#bbcad9':primary}}><i/><motion.span key={status} initial={reduced?false:{opacity:0,y:4}} animate={{opacity:1,y:0}} transition={{duration:.25}}>{status}</motion.span></span>
        <ChevronRight className="detail" size={15}/>
      </Button>
    })}</AnimatedGroup>
  </SpotlightCard>
}
function RoadPanel({s,p,update}){
  const lv=level(p.flow)
  return <SpotlightCard spotlightColor="#69fce0" intensity={.125} spotlightSize={255} softness={.8} borderGlow={.5} flare={false} className="panel extra">
    <div className="title"><h2><Route/>路段模拟</h2><span style={{color:trafficColors[lv]}}>{trafficNames[lv]}</span></div>
    <p>G70 福银高速 · 闽江沿线</p>
    <div className="readout">路段车速 <b>{speedFor(p.flow)} <small>km/h</small></b></div>
    <Segmented block size="large" value={lv} onChange={i=>update({flow:[650,1300,1850][i]})} options={trafficNames.map((label,value)=>({label,value}))}/>
    <div className="field"><label>监测路段</label><Select className="section-select" aria-label="监测路段" value={p.point} disabled={!['ready','end'].includes(s.phase)} onChange={point=>update({point})}
      options={['南下村附近','大目埕村附近','源口村附近'].map((label,i)=>({label,value:[626,680,749][i]}))}/></div>
    <p className="explain">{!['ready','end'].includes(s.phase)?'本轮监测位置已锁定，可随时调整车流。':'车流达到 1,600 辆/h 时，触发拥堵识别。'}</p>
  </SpotlightCard>
}
function WindPanel({s,p,update}){
  const [loading,setLoading]=useState(false)
  const {message}=AntApp.useApp()
  const request=useRef(null)
  useEffect(()=>()=>request.current?.abort(),[])
  async function getWeather(){
    const controller=new AbortController()
    request.current=controller
    const timeout=setTimeout(()=>controller.abort('timeout'),7500)
    setLoading(true)
    try{
      const [lat,lng]=toLL(onRoad(p.point))
      const url='https://api.open-meteo.com/v1/forecast?latitude='+lat.toFixed(4)+'&longitude='+lng.toFixed(4)+'&current=wind_speed_10m,wind_direction_10m&wind_speed_unit=ms&timezone=Asia%2FShanghai'
      const response=await fetch(url,{signal:controller.signal})
      if(!response.ok)throw new Error('weather')
      const {current}=await response.json()
      if(!Number.isFinite(current.wind_speed_10m)||!Number.isFinite(current.wind_direction_10m)||!current.time)throw new Error('missing')
      if(current.wind_speed_10m>15){message.warning('当地风速超过滑块量程，已保留当前参数');return}
      const next={wind:Math.round(current.wind_speed_10m*10)/10,dir:Math.round(current.wind_direction_10m)%360,weather:current.time.replace('T',' ').slice(5)}
      if(!controller.signal.aborted)update(next)
    }catch(e){
      if(!controller.signal.aborted||controller.signal.reason==='timeout')message.warning('暂时无法读取当地风况，已保留当前参数')
    }finally{
      clearTimeout(timeout);setLoading(false)
    }
  }
  return <SpotlightCard spotlightColor="#69fce0" intensity={.125} spotlightSize={255} softness={.8} borderGlow={.5} flare={false} className="panel extra">
    <div className="title"><h2><Wind/>风场模拟</h2><span style={{color:p.wind>=limit?'#ffc066':primary}}>{p.wind>=limit?'暂停放飞':'风速未超限'}</span></div>
    <div className="windrow"><div className="rose">N<motion.span animate={{rotate:p.dir+180}} transition={{type:'spring',damping:20}}><ArrowUp size={38}/></motion.span></div>
      <div><b>{p.wind?bearing(p.dir)+'风 · '+p.dir+'°':'静风'}</b><p>{p.weather||'模拟来风方向'}</p></div>
      <Tooltip title="联网读取监测路段附近的 Open-Meteo 10 米模型风，保留一位小数"><Button className="weather" size="small" loading={loading} icon={<CloudDownload size={15}/>} onClick={getWeather}>当地风况</Button></Tooltip></div>
    <Segmented block size="large" value={p.wind===0?0:p.wind>=10?2:1} onChange={v=>update({wind:[0,4.5,12][v]})} options={['静风','常风','强风'].map((label,value)=>({label,value}))}/>
    <div>{stops.map((st,i)=><div key={st.name} className="wind-item">{st.name} · 去程初始地速<b>{airSpeed(truckPosition(s),flightPath(truckPosition(s),i+1,p).points[1],p,false).toFixed(1)} m/s</b></div>)}</div>
    <small>{p.weather?<><a target="_blank" rel="noreferrer" href="https://open-meteo.com/">Open-Meteo</a> · 监测路段附近 10 米模型风</>:'风速达到 10 m/s 时暂停放飞。此值仅用于演示。'}</small>
  </SpotlightCard>
}
function Playback({s,p,toggle,replay,update,release}){
  const done=s.phase==='end',ready=s.phase==='ready'
  const desc=s.hold?'强风暂缓起飞，请将风速调至 10 m/s 以下':s.pending?'自动调度已关闭，请确认下一步':s.note
  return <>
    <AnimatePresence>{!ready&&<motion.div key="live" role="status" initial={{opacity:0,y:6}} animate={{opacity:1,y:0}} exit={{opacity:0}} className={'event'+(s.hold?' warning':'')}>
      {s.hold?<ShieldAlert size={18}/>:done?<CheckCircle2 size={18}/>:<Radio size={18}/>}
      <motion.span key={desc} initial={{opacity:.2,y:4}} animate={{opacity:1,y:0}} transition={{duration:.23}}>{desc}</motion.span>
      {s.pending&&<Button size="small" type="primary" onClick={release}>{s.phase==='detect'?'派出巡查机':'确认配送'}</Button>}
    </motion.div>}</AnimatePresence>
    <motion.div className="playbar panel" initial={{opacity:0,y:16}} animate={{opacity:1,y:0}} transition={{type:"spring",stiffness:170,damping:21}}>
      <Button type="primary" size="large" className="play" icon={s.running?<Pause fill="currentColor" size={17}/>:<Play size={17} fill="currentColor"/>} onClick={toggle}>
        {ready?'开始仿真':done?'再次仿真':s.running?'暂停仿真':'继续仿真'}</Button>
      <IconBtn title="回到起点" icon={RotateCcw} onClick={replay}/>
      <div className="divider"/>
      <Steps className="steps" size="small" current={done?5:s.step} responsive={false} labelPlacement="vertical"
        progressDot items={STEP.map((title,i)=>({title,status:done&&!s.confirmed&&i>0?'wait':undefined}))}/>
      <span className="mobile-step">{done?'已结束':STEP[s.step]}</span>
      <div className="timing"><span>{stamp(s.time)}</span>
        <Dropdown menu={{items:[.5,1,2,4].map(key=>({key:String(key),label:key+'×'})),onClick:e=>update({speed:+e.key})}} trigger={['click']}>
          <Button type="text" aria-label="仿真倍速">{p.speed}× <ChevronDown size={14}/></Button></Dropdown>
      </div>
    </motion.div>
  </>
}

function MapUI({s,p,open,engine,nodes,layers,setLayers,tab,change}){
  const grade=level(p.flow)
  const ref=id=>el=>nodes.current[id]=el
  const options=['全局视野','运输货车','拥堵监测点',...stops.map(a=>a.name)]
  const points=[null,truckPosition(s),...targets(p)]
  const layerBox=<div className="layers">
    <Segmented block value={+layers.street} options={[{value:0,label:'山地地形'},{value:1,label:'在线街道'}]} onChange={v=>{engine.current.setBase(!!v);setLayers({...layers,street:!!v})}}/>
    {Object.entries(layerNames).map(([id,text])=><div className="field" key={id}>{text}
      <Switch aria-label={text} disabled={id===tab} checked={id===tab||layers[id]} onChange={v=>setLayers({...layers,[id]:v})}/>
    </div>)}
  </div>
  return <>
    <div className="map-ui">
      <div className="map-top">
        <Dropdown trigger={['click']} menu={{items:options.map((label,i)=>({label,key:i})),onClick:e=>+e.key?engine.current.locate(points[+e.key],true):engine.current.reset()}}>
          <Button className="glass place" icon={<MapPin size={18}/>}>福州 · 闽江沿线 <ChevronDown size={15}/></Button>
        </Dropdown>
        <Popover trigger="click" placement="bottomLeft" content={layerBox}>
          <Button className="glass layer-btn" icon={<Layers size={18}/>} aria-label="地图图层"><span>图层</span></Button>
        </Popover>
      </div>
      <div className="compass" title="地图正北"><b>N</b><svg viewBox="0 0 36 48" aria-hidden="true"><path d="m18 1 11 28-11-6-11 6z" fill="#eef8ff"/><path d="m18 47 11-18-11-6-11 6z" fill="#647c91"/></svg></div>
      <div className="zoom glass"><IconBtn title="放大地图" icon={Plus} onClick={()=>engine.current.zoom(1)}/><IconBtn title="缩小地图" icon={Minus} onClick={()=>engine.current.zoom(-1)}/>
        <IconBtn title="恢复全局视野" icon={LocateFixed} onClick={()=>engine.current.reset()}/></div>
      <div className="legend glass">
        {trafficNames.map((l,i)=><span key={l}><i style={{background:trafficColors[i]}}/>{l}</span>)}<em/>
        <span><u/>巡查航线</span><span><u/>配送航线</span>
      </div>
      <button className="attrib" onClick={()=>open('sources')}>© OpenStreetMap · OpenFreeMap · © OpenMapTiles{layers.street?'':' · USGS'}</button>
    </div>
    <div className="markers">
      {stops.map(({name},i)=>{
        const sent=s.drones[i+1].done
        return <div className={'pin stop-pin'+(s.drones[i+1].mode==='out'&&s.drones[i+1].t>.72||s.drones[i+1].mode==='work'?' arriving':'')} key={name} ref={ref(i?'B':'A')} style={{'--accent':colors[i+2]}}>
          <Button type="text" aria-label={name+'配送点'} className="destination" onClick={()=>open(i+2)}>
            <span className="package">{sent?<Check size={22}/>:<Package size={22}/>}</span>
            <span className="destname"><b>{name}</b><small>{sent?'已送达':'配送点 '+(i?'B':'A')}</small></span>
          </Button>
        </div>
      })}
      <div className="pin" ref={ref('jam')} style={{'--accent':trafficColors[grade]}}>
        <Button type="text" className="bottleneck" onClick={()=>change('traffic')}>
          {grade===2?<TriangleAlert size={17}/>:<Car size={17}/>} {trafficNames[grade]}路段 <span>{speedFor(p.flow)} km/h</span>
        </Button>
      </div>
      <div className="pin" ref={ref('truck')}>
        <Button type="text" className="map-truck" onClick={()=>open(0)}><img src={truck} alt="运输车"/><span>T-01{s.phase!=='ready'&&<> · {inYard(s)?'场内等候':Math.round(s.truckSpeed)+' km/h'}</>}</span></Button>
      </div>
      {s.drones.map((d,i)=><div className="pin" key={i} ref={ref('d'+i)} style={{'--accent':colors[i+1]}}>
        <Button type="text" className="flying" onClick={()=>open(i+1)}><img src={pics[i+1]} alt=""/><span>{names[i+1]}</span></Button>
      </div>)}
    </div>
  </>
}

function Details({open,close,s,p,engine}){
  const idx=typeof open==='number'?open:-1
  const d=s.drones[idx-1]
  const pt=d?position(s,d):truckPosition(s)
  const [lat,lng]=toLL(pt)
  return <>
    <Drawer width={386} placement="right" title="任务日志" open={open==='log'} onClose={close}>
      {s.logs.length?<Timeline items={s.logs.map((l,i)=>({color:i?'#485d71':primary,children:<div className="log"><b>{l.time}</b> {l.msg}</div>}))}/>:<Empty description="开始仿真后，这里会记录调度事件"/>}
    </Drawer>
    <Modal open={idx!==-1} title="编队详情" footer={null} onCancel={close} width={392} centered>
      {idx!==-1&&<div className="vehicle-detail">
        <img src={pics[idx]} alt={jobs[idx]}/>
        <h2>{names[idx]} · {jobs[idx]}</h2>
        <div>当前状态<b>{idx?modeLabel(d):truckLabel(s)}</b></div>
        <div>任务<b>{idx===0&&s.meetAtYard?'出口外接驳':units[idx]}</b></div>
        {s.phase!=='ready'&&s.phase!=='end'&&(idx===0||d?.mode!=='aboard')&&<div>回收目标<b>{s.meetAtYard?'出口外 · 模拟接驳场':'随车移动 · T-01'}</b></div>}
        <div>模拟地速<b>{idx?d.speed.toFixed(1)+' m/s':Math.round(s.truckSpeed)+' km/h'}</b></div>
        {d&&<div>累计航程<b>{(d.travel/1000).toFixed(2)} km</b></div>}
        <div>当前位置<b>{lat.toFixed(4)}° N · {lng.toFixed(4)}° E</b></div>
        <Button type="primary" block icon={<LocateFixed size={16}/>} onClick={()=>{engine.current.locate(pt,true);close()}}>在地图上定位</Button>
      </div>}
    </Modal>
    <Modal open={open==='help'||open==='sources'} title={open==='help'?'演示说明':'地图来源'} onCancel={close} footer={null} centered>
      <article>
      {open==='help'&&<>
        <h3>货车受阻后，三架无人机如何协作？</h3>
        <p>点击「开始仿真」，货车沿 G70 行驶。模拟车流达到 1,600 辆/h 时，货车减速跟车，U-01 随车起飞。U-01 巡查确认后，U-02 和 U-03 分别前往汤院村和梧桐下村，完成投送后追踪货车回收。若货车提前驶离拥堵区，机组改在出口外的模拟接驳场会合。</p>
        <p>巡查期间，点击地图右下角的「3D 巡查」展开模拟机载视角。可切换斜视和俯视，按 Esc 或点「返回地图」收起。巡查结束后自动关闭画面，显示配送航线。道路周边为示意建模，画面随模拟车流变化。</p>
        <p>试着把车流调至畅通，或把风速调至 10 m/s 以上。风速超限时系统暂停起飞并召回在空机组。关闭自动调度可手动确认巡查与配送。</p>
        <p>滚轮缩放、拖动地图，或用左上角菜单定位。时间按演示速度压缩，1× 下 1 秒对应 24 秒模拟时间。重置会恢复初始参数并清空本轮记录。</p>
        <p>路况、任务点、随车起降和接驳场均为仿真假设。风况默认由滑块设定，可在「低空风场」点「当地风况」导入监测路段附近的 10 米模型风。航线用于展示调度过程，未考虑空域、地形净空与续航限制。仅供软件演示。</p>
      </>}
      <p>地图数据来自 <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>（ODbL），离线地形使用 <a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> · <a href="https://openmaptiles.org" target="_blank" rel="noreferrer">© OpenMapTiles</a> 矢量路网。街道图优先显示本地路网，联网时由 OpenFreeMap 更新可见区域。</p>
      <p><a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noreferrer">Mapzen Terrain Tiles</a> · Global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey.</p>
      </article>
    </Modal>
  </>
}

function Platform(){
  const live=useRef({s:blank(),p:{...defaults},tab:'main',layers:{traffic:true,wind:true,flights:true,labels:true,street:false}})
  const [s,setS]=useState(()=>snapshot(live.current.s,defaults))
  const [p,setP]=useState({...defaults})
  const [tab,setTab]=useState('main'),[dialog,open]=useState(null),[layers,setLayerState]=useState(live.current.layers)
  const engine=useRef(),nodes=useRef({}),el=useRef(),canvas=useRef()
  const {message}=AntApp.useApp()
  const refresh=()=>setS(snapshot(live.current.s,live.current.p))
  function setLayers(v){live.current.layers=v;setLayerState(v)}
  useEffect(()=>{
    engine.current=mapEngine(el.current,canvas.current,live,nodes,()=>{
      message.info('在线街道暂不可用，已使用内置街道路网')
    })
    let handle,prev=performance.now(),last=0
    function loop(now){
      const {s,p}=live.current
      let left=Math.min((now-prev)/1000,.12)*p.speed
      prev=now
      if(s.running){
        while(left>0){const dt=Math.min(left,.025);tick(s,dt,p);left-=dt}
        if(!s.running||now-last>105){last=now;refresh()}
      }
      handle=requestAnimationFrame(loop)
    }
    handle=requestAnimationFrame(loop)
    return ()=>{cancelAnimationFrame(handle);engine.current.destroy()}
  },[])
  function update(values){
    const curr=live.current
    const next={...curr.p,...values}
    if(('dir' in values||'wind' in values||'point' in values)&&!values.weather)delete next.weather
    if(values.wind!=null&&curr.s.running&&(next.wind>=limit)!==(curr.p.wind>=limit))
      note(curr.s,next.wind>=limit?'风速达到放飞限制':'风速已降至放飞阈值以下')
    curr.p=next;setP(next);refresh()
  }
  function change(key){live.current.tab=key;setTab(key);engine.current.reset()}
  function replay(){live.current.s=blank();refresh();engine.current.reset()}
  function reset(){
    replay();update(defaults);message.success('已恢复默认参数和起点',1.2)
  }
  function toggle(){
    const m=live.current
    if(m.s.phase==='end')replay()
    if(m.s.phase==='ready'){start(m.s);engine.current.reset()}
    else m.s.running=!m.s.running
    refresh()
  }
  function release(){live.current.s.manual=true;live.current.s.running=true;refresh()}
  useEffect(()=>{
    if(s.phase==='deliver'){
      if(live.current.tab!=='main')change('main')
      else engine.current.reset()
    }
  },[s.phase])
  return <Tabs.Root value={tab} onValueChange={change} className={layers.street?"shell street":"shell"}>
    <Header {...{tab,open}}/>
    <main>
      <div className={"world layer-"+tab}>
        <div className="leaf" ref={el} aria-label="福州市闽江沿线交互地图"/>
        <canvas ref={canvas} aria-hidden="true"/>
        <div className="usable"/>
        <MapUI {...{s,p,open,engine,nodes,layers,setLayers,tab,change}}/>
        <Playback {...{s,p,toggle,replay,update,release}}/>
        <AnimatePresence>{s.phase==='scout'&&<ScoutView key="scout" {...{live,s,p}}/>}</AnimatePresence>
      </div>
      <aside>
        <Params {...{s,p,tab,update,reset}}/>
        <div className="module">
          <Tabs.Panel value="main"><Fleet {...{s,open}}/></Tabs.Panel>
          <Tabs.Panel value="traffic"><RoadPanel {...{s,p,update}}/></Tabs.Panel>
          <Tabs.Panel value="wind"><WindPanel {...{s,p,update}}/></Tabs.Panel>
        </div>
      </aside>
      <Details open={dialog} close={()=>open(null)} {...{s,p,engine}}/>
    </main>
  </Tabs.Root>
}
createRoot(document.getElementById('root')).render(<ConfigProvider theme={themeData} button={{autoInsertSpace:false}}>
  <MotionConfig reducedMotion="user"><AntApp><Platform/></AntApp></MotionConfig>
</ConfigProvider>)


