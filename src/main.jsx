import RouteEditor from './RouteEditor'
import {mission,driveTrip,plan,demo as planGeo,tripUnit,tripTask,tripLabel,km,gap,toWgs} from './trip'
import {createMap} from './routeMap'
import {Dispatch,Atmosphere} from './Dispatch'
import {holdReason} from './vision'
import React,{useState,useRef,useEffect} from 'react'
import {createRoot} from 'react-dom/client'
import {Button,Tooltip,Segmented,Slider,Select,Switch,Dropdown,Popover,Dialog,Panel,Count,BlurFade,pop} from './controls'
import {FleetOrder,SpeedCurve,Steps} from './instruments'
import {toast,Toaster} from 'sonner'
import {Symbols} from './icons'
import {motion,AnimatePresence,MotionConfig,useReducedMotion} from 'motion/react'
import {MapPinned,Route,Wind,CloudDownload,ChevronDown,RotateCcw,SlidersHorizontal,Drone,Car,ArrowUp,Package,Check,LocateFixed,Plus,Minus,Layers,TriangleAlert,MapPin,Maximize,Minimize,CircleHelp,Pause,Play,History,ChevronRight,Radio,Navigation,Waypoints,ShieldAlert,CheckCircle2} from './icons'
import {mapEngine} from './map'
import ScoutView from './ScoutView'
import {defaults,dirs,colors,jobs,names,limit,stops,STEP,level,speedFor,blank,stamp,start,tick,modeLabel,truckLabel,truckPosition,distance,METERS,parked,serviceBay,snapshot,position,onRoad,toLL,flightPath,airSpeed,targets,note} from './engine'
import truck from '../assets/truck.png'
import u1 from '../assets/u1.png'
import u2 from '../assets/u2.png'
import u3 from '../assets/u3.png'
import 'leaflet/dist/leaflet.css'
import '../assets/fonts/cn.css'
import './styles.css'
import './tencent.css'

const pics=[truck,u1,u2,u3],trafficNames=['畅通','缓行','拥堵'],trafficColors=['var(--free,#36e6af)','var(--slow,#ffbd50)','var(--jam,#ff7368)']
const tabs=[['main','协同仿真',MapPinned],['traffic','交通路况',Route],['wind','低空风场',Wind]]
const layerNames={traffic:'交通流量',flights:'飞行航线',wind:'风场粒子',labels:'地形标注'}
function rangeToRecovery(s,d){
  const meters=s.trip?gap(d.xy,d.toService?d.aim:s.truck):distance(position(s,d),d.toService?serviceBay:truckPosition(s))*METERS
  return meters>=1000?(meters/1000).toFixed(2)+' km':Math.round(meters)+' m'
}
const units=['G70 福银高速','前方路况巡查','汤院村 · 物资配送','梧桐下村 · 物资配送']
const bearing=deg=>dirs[Math.round(deg/45)%8]
const primary='var(--mint)'
function IconBtn({title,icon:Icon,...props}){
  return <Tooltip title={title}><Button type="text" aria-label={title} icon={<Icon key={title} size={19} initial={{opacity:.5,scale:.8}} animate={{opacity:1,scale:1}} transition={pop}/>} {...props}/></Tooltip>
}
function Brand(){
  return <div className="brand"><svg viewBox="0 0 48 40" aria-hidden="true"><defs><linearGradient id="wing" x2="1" y2="1"><stop stopColor="#7affdf"/><stop offset="1" stopColor="#16d6bb"/></linearGradient></defs><path fill="url(#wing)" d="M1 29 18 4h11L12 29zM14 35 35 4h11L25 35z"/><path fill="#ecfffc" d="M30 35 45 13l2 12-7 10z"/></svg><b>翼路智联</b><span>车机协同仿真平台</span></div>
}
function Clock(){
  const [now,set]=useState(new Date())
  useEffect(()=>{const timer=setInterval(()=>set(new Date()),1000);return ()=>clearInterval(timer)},[])
  return <time>{now.toTimeString().slice(0,8)}</time>
}
function Header({tab,open,change}){
  const reduced=useReducedMotion()
  const [full,setFull]=useState(false)
  useEffect(()=>{const fn=()=>setFull(!!document.fullscreenElement);document.addEventListener('fullscreenchange',fn);return ()=>document.removeEventListener('fullscreenchange',fn)},[])
  return <header>
    <BlurFade delay={.035} duration={.32}><Brand/></BlurFade>
    <Segmented className="nav" aria-label="仿真视图" options={tabs.map(([value,label,Icon])=>({value,
      label:<><Icon size={17} animate={tab===value&&!reduced?{rotate:[-7,4,0],scale:[.88,1.1,1]}:{rotate:0,scale:1}} transition={{duration:.3}}/>{label}</>
    }))} value={tab} onChange={change}/>
    <div className="head-tools"><span className="status"><i/>仿真模式</span><Clock/><div className="divider"/>
    <IconBtn title="任务日志" icon={History} onClick={()=>open('log')}/><IconBtn title="使用说明" icon={CircleHelp} onClick={()=>open('help')}/>
    {document.fullscreenEnabled&&<IconBtn className="full" title={full?'退出全屏':'全屏'} icon={full?Minimize:Maximize} onClick={()=>(full?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(()=>toast.error("浏览器未允许切换全屏"))}/>}</div>
  </header>
}
function Range({flow=false,p,update}){
  const val=flow?p.flow:p.wind
  const title=flow?'交通流量':'环境风速'
  return <div className={flow?'range flow':'range'}>
    <div className="field"><label>{flow?<Car/>:<Wind/>}{title}</label>
      <strong style={{color:flow?(level(val)===2?'var(--alert-ink,#ff7368)':trafficColors[level(val)]):val>=limit?'var(--slow,#ffbc52)':primary}}>
      <Count value={val} decimals={flow?0:1}/>
      <small>{flow?'辆/h':'m/s'}</small></strong>
    </div>
    <Slider title={title} unit={flow?'辆/h':'m/s'} min={flow?200:0} max={flow?2400:15} step={flow?50:.1} value={val}
      onChange={v=>update(flow?{flow:v}:{wind:v})}/>
    <div className="ticks">{(flow?['畅通','缓行','拥堵']:['0','5','10','15']).map(t=><span key={t}>{t}</span>)}</div>
  </div>
}
function Direction({dir}){
  return <span className="direction"><ArrowUp size={16} animate={{rotate:dir+180}} transition={{type:'spring',stiffness:200,damping:24}}/>{bearing(dir)}风</span>
}
function Params({p,s,update,reset,tab}){
  return <Panel className="settings">
    <div className="title"><h2><SlidersHorizontal/>仿真参数</h2>
      <Button type="text" className="reset" onClick={reset} icon={<RotateCcw size={15}/>}>重置</Button>
    </div>
    <Range flow p={p} update={update}/>
    <Range p={p} update={update}/>
    <div className="field"><label><Navigation/>风向</label>
      <Select aria-label="风向" className="wind-dir" value={p.dir} onChange={dir=>update({dir})} options={[...(p.dir%45?[p.dir]:[]),...dirs.map((_,i)=>i*45)].map(dir=>({value:dir,label:<Direction dir={dir}/>}))}/>
    </div>
    <div className="field auto"><label><Waypoints/>自动调度<Tooltip title="发现拥堵后自动巡查，确认拥堵后派出两架配送机。关闭后需手动确认放飞。"><CircleHelp className="hint" tabIndex={0} role="img" aria-hidden={false} aria-label="自动调度说明"/></Tooltip></label>
      <Switch aria-label="自动调度" checked={p.auto} onChange={auto=>{update({auto});toast(auto?'已开启自动调度':'已切换至手动确认',{id:'dispatch'})}}/></div>
  </Panel>
}
const unitStatus=(s,i)=>(s.trip&&tripLabel(s,i))||(i?modeLabel(s.drones[i-1]):truckLabel(s))
const taskName=(s,i)=>s.trip?tripTask(s,i):units[i]
function Fleet({s,open,order,setOrder}){
  const reduced=useReducedMotion()
  return <Panel className="fleet"><div className="title"><h2><Drone/>车机编队</h2><span className="count">1 车 <i/> 3 机</span></div>
    <FleetOrder order={order} setOrder={setOrder}>
    {names.map((id,i)=>{
      const d=s.drones[i-1],status=unitStatus(s,i)
      const busy=i&&d.mode!=='aboard'
      let detail=taskName(s,i)
      if(!i&&!s.trip&&s.phase!=='ready')detail=parked(s)?'竹岐服务区 · 停妥':Math.round(s.truckSpeed)+' km/h · '+(s.lane?'场内' :'G70')
      if(busy)detail=d.mode==='land'?(s.wait||parked(s)?'停靠点 · 车顶降落':'随车同步降落'):d.mode==='standby'?'竹岐服务区':d.mode==='return'?(d.toService?'距服务区 ':'距货车 ')+rangeToRecovery(s,d):d.speed.toFixed(1)+' m/s · '+(i===1?'巡查':s.trip?d.task:stops[i-2].name)
      return <motion.button type="button" whileHover={{x:2}} whileTap={{scale:.97}} className="vehicle" key={id} onClick={()=>open(i)}>
        <img src={pics[i]} alt=""/>
        <div className="vinfo"><b>{id} <span>{jobs[i]}</span></b><small>{detail}</small></div>
        <span className="state" style={{color:busy?'var(--unit-'+i+','+colors[i]+')':i&&!d.done?'var(--idle,#bbcad9)':primary}}><i/><motion.span key={status} initial={reduced?false:{opacity:0,y:4}} animate={{opacity:1,y:0}} transition={{duration:.25}}>{status}</motion.span></span>
        <ChevronRight className="detail" size={15}/>
      </motion.button>
    })}</FleetOrder>
  </Panel>
}
function RoadPanel({s,p,update}){
  const lv=level(p.flow)
  return <Panel className="extra traffic-extra">
    <div className="title"><h2><Route/>路段模拟</h2><span style={{color:trafficColors[lv]}}>{trafficNames[lv]}</span></div>
    <p>{s.trip?'拥堵区间　'+km(s.trip.a)+' — '+km(s.trip.b) :'G70 福银高速 · 闽江沿线'}</p>
    <div className="readout">路段车速 <b><Count value={speedFor(p.flow)}/> <small>km/h</small></b></div>
    <SpeedCurve flow={p.flow} color={trafficColors[lv]} onChange={flow=>update({flow})}/>
    <Segmented aria-label="模拟路况" value={lv} onChange={i=>update({flow:[650,1300,1850][i]})} options={trafficNames.map((label,value)=>({label,value}))}/>
    {!s.trip&&<div className="field"><label>监测路段</label><Select className="section-select" aria-label="监测路段" value={p.point} disabled={!['ready','end'].includes(s.phase)} onChange={point=>update({point})}
      options={['南下村附近','大目埕村附近','源口村附近'].map((label,i)=>({label,value:[626,680,749][i]}))}/></div>}
    <p className="explain">{!['ready','end'].includes(s.phase)?'本轮监测位置已锁定，可随时调整车流。':'车流达到 1,600 辆/h 时，触发拥堵识别。'}</p>
  </Panel>
}
function WindPanel({s,p,update}){
  const [loading,setLoading]=useState(false)
  const request=useRef(null)
  useEffect(()=>()=>request.current?.abort(),[])
  async function getWeather(){
    const controller=new AbortController()
    request.current=controller
    const timeout=setTimeout(()=>controller.abort('timeout'),7500)
    setLoading(true)
    try{
      const q=s.trip&&toWgs(s.trip.g.at(s.trip.b))
      const [lat,lng]=q?[q.lat,q.lng]:toLL(onRoad(p.point))
      const url='https://api.open-meteo.com/v1/forecast?latitude='+lat.toFixed(4)+'&longitude='+lng.toFixed(4)+'&current=wind_speed_10m,wind_direction_10m&wind_speed_unit=ms&timezone=Asia%2FShanghai'
      const response=await fetch(url,{signal:controller.signal})
      if(!response.ok)throw new Error('weather')
      const {current}=await response.json()
      if(!Number.isFinite(current.wind_speed_10m)||!Number.isFinite(current.wind_direction_10m)||!current.time)throw new Error('missing')
      if(current.wind_speed_10m>15){toast.warning('当地风速超过滑块量程，已保留当前参数');return}
      const next={wind:Math.round(current.wind_speed_10m*10)/10,dir:Math.round(current.wind_direction_10m)%360,weather:current.time.replace('T',' ').slice(5)}
      if(!controller.signal.aborted){update(next);toast.success('已导入当地风况')}
    }catch(e){
      if(!controller.signal.aborted||controller.signal.reason==='timeout')toast.warning('暂时无法读取当地风况，已保留当前参数')
    }finally{
      clearTimeout(timeout);setLoading(false)
    }
  }
  return <Panel className="extra">
    <div className="title"><h2><Wind/>风场模拟</h2><span style={{color:holdReason(p)?'var(--slow,#ffc066)':primary}}>{holdReason(p)?'暂停放飞':'风速未超限'}</span></div>
    <div className="windrow"><div className="rose">N<motion.span animate={{rotate:p.dir+180}} transition={{type:'spring',damping:20}}><ArrowUp size={38}/></motion.span></div>
      <div><b>{p.wind?bearing(p.dir)+'风 · '+p.dir+'°':'静风'}</b><p>{p.weather||'模拟来风方向'}</p></div>
      <Tooltip title="联网读取监测路段附近的 Open-Meteo 10 米模型风，保留一位小数"><Button className="weather" size="small" loading={loading} icon={<CloudDownload size={15}/>} onClick={getWeather}>当地风况</Button></Tooltip></div>
    <Segmented aria-label="模拟风力" value={p.wind===0?0:p.wind>=10?2:1} onChange={v=>update({wind:[0,4.5,12][v]})} options={['静风','常风','强风'].map((label,value)=>({label,value}))}/>
    <div>{s.trip?<div className="wind-item">模拟静风基准空速<b>巡查 19 · 配送 16 m/s</b></div>:stops.map((st,i)=><div key={st.name} className="wind-item">{st.name} · 去程初始地速<b>{airSpeed(truckPosition(s),flightPath(truckPosition(s),i+1,p).points[1],p,false).toFixed(1)} m/s</b></div>)}</div>
    <small>{p.weather?<><a target="_blank" rel="noreferrer" href="https://open-meteo.com/">Open-Meteo</a> · 监测路段附近 10 米模型风</>:'风速达到 10 m/s 时暂停放飞。此值仅用于演示。'}</small>
  </Panel>
}
function Playback({s,p,toggle,replay,update,release}){
  const done=s.phase==='end',ready=s.phase==='ready'
  const desc=s.hold?holdReason(p):s.pending?'自动调度已关闭，请确认下一步':s.note
  return <>
    <AnimatePresence>{!ready&&<motion.div key="live" role="status" initial={{opacity:0,y:6}} animate={{opacity:1,y:0}} exit={{opacity:0}} className={'event'+(s.hold?' warning':'')}>
      {s.hold?<ShieldAlert size={18}/>:done?<CheckCircle2 size={18}/>:<Radio size={18}/>}
      <motion.span key={desc} initial={{opacity:.2,y:4}} animate={{opacity:1,y:0}} transition={{duration:.23}}>{desc}</motion.span>
      {s.pending&&<Button size="small" type="primary" onClick={release}>{s.phase==='detect'?'派出巡查机':'确认配送'}</Button>}
    </motion.div>}</AnimatePresence>
    <motion.div className="playbar panel" initial={{opacity:0,y:16}} animate={{opacity:1,y:0}} transition={{type:"spring",stiffness:170,damping:21}}>
      <Button type="primary" size="large" className="play" icon={<motion.span className="play-icon" key={"icon-"+s.running} initial={{rotate:-32,scale:.6}} animate={{rotate:0,scale:1}}>{s.running?<Pause fill="currentColor" size={17}/>:<Play size={17} fill="currentColor"/>}</motion.span>} onClick={toggle}>
        <motion.span key={ready?'start':done?'done':String(s.running)} initial={{opacity:0,y:4}} animate={{opacity:1,y:0}}>{ready?'开始仿真':done?'再次仿真':s.running?'暂停仿真':'继续仿真'}</motion.span></Button>
      <IconBtn title="回到起点" icon={RotateCcw} onClick={replay}/>
      <div className="divider"/>
      <Steps s={s}/>
      <span className="mobile-step">{done?'已结束':STEP[s.step]}</span>
      <div className="timing"><span>{stamp(s.time)}</span>
        <Dropdown align="end" width={115} items={[.5,1,2,4].map(value=>({value,label:value+'×'}))} value={p.speed} onChange={speed=>update({speed})}>
          <Button type="text" aria-label="仿真倍速"><motion.span key={p.speed} initial={{y:4,opacity:0}} animate={{y:0,opacity:1}}>{p.speed}×</motion.span> <ChevronDown size={14}/></Button></Dropdown>
      </div>
    </motion.div>
  </>
}

function MapUI({update,routes,editing,following,s,p,open,engine,nodes,layers,setLayers,tab,change}){
  const grade=level(p.flow)
  const ref=id=>el=>nodes.current[id]=el
  const t=s.trip
  const options=t?['全局视野','跟随货车','拥堵前端',...t.drops.map(q=>q.name)]:['全局视野','跟随货车','拥堵监测点',...stops.map(a=>a.name)]
  const points=t?[null,s.truck,t.g.at(t.b),...t.drops]:[null,truckPosition(s),...targets(p)]
  const layerBox=<div className="layers">
    {!t&&<Segmented aria-label="底图" value={+layers.street} options={[{value:0,label:'山地地形'},{value:1,label:'在线街道'}]} onChange={v=>{engine.current.setBase(!!v);setLayers({...layers,street:!!v})}}/>}
    {Object.entries(layerNames).map(([id,text])=><div className="field" key={id}>{text}
      <Switch aria-label={text} disabled={id===tab} checked={id===tab||layers[id]} onChange={v=>setLayers({...layers,[id]:v})}/>
    </div>)}
  </div>
  return <>
    <div className="map-ui">
      <div className="map-top">
        <Dropdown items={options.map((label,value)=>({label,value}))} onChange={i=>i===1?engine.current.follow(true):i?engine.current.locate(points[i],true):engine.current.reset(true)}>
          <Button className="glass place" icon={<MapPin size={18}/>}>{following?'跟随货车 · '+Math.round(s.truckSpeed)+' km/h':t?km(t.g.length)+' · 全线':'福州 · 闽江沿线'} <ChevronDown size={15}/></Button>
        </Dropdown>
        <Popover content={layerBox}>
          <Button className="glass layer-btn" icon={<Layers size={18}/>} aria-label="地图图层"><span>图层</span></Button>
        </Popover>
        <Button className="glass" icon={<Route size={17}/>} aria-pressed={editing} onClick={routes}>路线规划</Button>
        <Dispatch {...{p,s,update}} locate={()=>engine.current.locate(points[2],true)}/>
      </div>
      <div className="compass"  title="地图正北"><b>N</b><svg viewBox="0 0 36 48" aria-hidden="true"><path d="m18 1 11 28-11-6-11 6z" fill="#eef8ff"/><path d="m18 47 11-18-11-6-11 6z" fill="#647c91"/></svg></div>
      <div className="zoom glass"><IconBtn title="放大地图" icon={Plus} onClick={()=>engine.current.zoom(1)}/><IconBtn title="缩小地图" icon={Minus} onClick={()=>engine.current.zoom(-1)}/>
        {s.phase!=='ready'&&<IconBtn title={following?'暂停跟随货车':'跟随货车'} aria-pressed={following} className="follow-truck" icon={Navigation} onClick={()=>engine.current.follow(!following)}/>}
        <IconBtn title="恢复全局视野"  icon={LocateFixed} onClick={()=>engine.current.reset(true)}/></div>
      <div className="legend glass">
        {trafficNames.map((l,i)=><span key={l}><i style={{background:trafficColors[i]}}/>{l}</span>)}<em/>
        <span><u/>巡查航线</span><span><u/>配送航线</span>
      </div>
      {!t&&<motion.button whileHover={{opacity:.8}} whileTap={{scale:.98}} className="attrib" onClick={()=>open('sources')}>© OpenStreetMap · OpenFreeMap · © OpenMapTiles{layers.street?'':' · USGS'}</motion.button>}
    </div>
    {!t&&<div className="markers">
      {stops.map(({name},i)=>{
        const drone=s.drones[i+1],sent=drone.done
        const near=drone.mode==='work'||drone.mode==='out'&&drone.t>.72||
          drone.mode==='return'&&distance(drone.xy,stops[i].pos)<65
        return <div className={'pin stop-pin'+(near?' arriving':'')} key={name} ref={ref(i?'B':'A')} style={{'--accent':colors[i+2]}}>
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
        <Button type="text" className="map-truck" onClick={()=>open(0)}><img src={truck} alt="运输车"/><span>T-01{s.phase!=='ready'&&<> · {parked(s)?'服务区停妥':(s.lane?'进场 ':'')+Math.round(s.truckSpeed)+' km/h'}</>}</span></Button>
      </div>
      {s.drones.map((d,i)=><div className="pin" key={i} ref={ref('d'+i)} style={{'--accent':colors[i+1]}}>
        <Button type="text" className="flying" onClick={()=>open(i+1)}><img src={pics[i+1]} alt=""/><span>{names[i+1]}{d.mode==='land'?' · 降落中':''}</span></Button>
      </div>)}
    </div>}
  </>
}

function Details({open,close,s,p,engine}){
  const idx=typeof open==='number'?open:-1
  const d=s.drones[idx-1]
  const pt=s.trip?tripUnit(s,Math.max(idx,0)):d?position(s,d):truckPosition(s)
  const [lat,lng]=s.trip?[pt.lat,pt.lng]:toLL(pt)
  return <>
    <Dialog drawer title="任务日志" open={open==='log'} close={close}>
      {s.logs.length?<ol className="timeline">{s.logs.map((l,i)=>
        <motion.li layout="position" key={s.logs.length-i} className="log" initial={{opacity:0,x:12}} animate={{opacity:1,x:0}} transition={{duration:.22,delay:Math.min(i,6)*.035}}>
          <b>{l.time}</b>{l.msg}
        </motion.li>)}</ol>:<p className="empty">开始仿真后，这里会记录调度事件</p>}
    </Dialog>
    <Dialog open={idx!==-1} title="编队详情" close={close}>
      {idx!==-1&&<div className="vehicle-detail">
        <img src={pics[idx]} alt={jobs[idx]}/>
        <h2>{names[idx]} · {jobs[idx]}</h2>
        <div>当前状态<b>{unitStatus(s,idx)}</b></div>
        <div>任务<b>{idx===0&&s.service?'G70 · 竹岐服务区':taskName(s,idx)}</b></div>
        {s.phase!=='ready'&&s.phase!=='end'&&(idx===0||d?.mode!=='aboard')&&<div>回收目标<b>{s.trip?idx===0?'沿规划路线行驶':d.stop?.name||'随车移动 · T-01':idx===0?(s.service?'竹岐服务区':'沿 G70 行驶'):d.toService?'竹岐服务区':d.mode==='return'||d.mode==='land'?'随车移动 · T-01':'返航时评估'}</b></div>}
        {d?.mode==='return'&&<div>{d.toService?'距服务区':'距货车'}<b>{rangeToRecovery(s,d)}</b></div>}
        {d?.mode==='return'&&d.meetTime!=null&&<div>预计追上货车<b>{stamp(Math.max(0,d.meetTime-s.time))} 后</b></div>}
        <div>模拟地速<b>{idx?d.speed.toFixed(1)+' m/s':Math.round(s.truckSpeed)+' km/h'}</b></div>
        {d&&<div>累计航程<b>{(d.travel/1000).toFixed(2)} km</b></div>}
        <div>当前位置<b>{s.lane&&(!idx||d?.mode==='aboard'||d?.mode==='land')||d?.mode==='standby'?'竹岐服务区（示意）':lat.toFixed(4)+'° N · '+lng.toFixed(4)+'° E'}</b></div>
        <Button type="primary" block icon={<LocateFixed size={16}/>} onClick={()=>{engine.current.locate(pt,true);close()}}>在地图上定位</Button>
      </div>}
    </Dialog>
    <Dialog open={open==='help'||open==='sources'} title={open==='help'?'演示说明':'地图来源'} close={close}>
      <article>
      {open==='help'&&<>
        <h3>货车受阻后，三架无人机如何协作？</h3>
        <p>点「路线规划」在当前地图设置起终点并确认，或选择福厦走廊示例。配送点与拥堵区间可直接在地图上选取。编辑完成后使用下方播放条。长线巡航会自动快进，追车失败时使用前方候选停靠点或终点会合。</p>
        {!s.trip&&<><p>点击「开始仿真」，货车沿 G70 行驶。模拟车流达到 1,600 辆/h 时，货车减速跟车，U-01 随车起飞。U-01 巡查确认后，U-02 和 U-03 分别前往汤院村和梧桐下村，完成投送后主动返航。</p>
        <p>解堵后货车随车流恢复巡航。每架返航机根据风向、风速和货车行驶路线预判会合位置，优先追车。只有来不及在入口前会合的无人机才飞往竹岐服务区。进场前若都能追上，货车继续沿 G70 行驶。服务区入口、车道与机位均为示意。</p></>}
        <p>巡查期间，点击地图右下角的「3D 巡查」展开模拟机载视角。可切换斜视和俯视，按 Esc 或点「返回地图」收起。巡查结束后自动关闭画面，显示配送航线。道路周边为示意建模，画面随模拟车流变化。</p>
        <p>试着把车流调至畅通，或把风速调至 10 m/s 以上。风速超限时系统暂停起飞并召回在空机组。关闭自动调度可手动确认巡查与配送。</p>
        <p>开始后自动跟随货车，接近拥堵区时放大，返航时保持车机同框，接近货车后拉近展示车顶回收。拖动、缩放或定位会暂停跟随，可点导航箭头或从左上角菜单选择「跟随货车」恢复。时间按演示速度压缩，长线巡航会自动快进。重置会恢复初始参数并清空本轮记录。</p>
        <p>路况、任务点和随车起降均为仿真假设。风况默认由滑块设定，可在「低空风场」点「当地风况」导入监测路段附近的 10 米模型风。航线用于展示调度过程，未考虑空域、地形净空与续航限制。仅供软件演示。</p>
      </>}
      <p>地图数据来自 <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>（ODbL），离线地形使用 <a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> · <a href="https://openmaptiles.org" target="_blank" rel="noreferrer">© OpenMapTiles</a> 矢量路网。街道图优先显示本地路网，联网时由 OpenFreeMap 更新可见区域。</p>
      <p><a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noreferrer">Mapzen Terrain Tiles</a> · Global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey.</p>
      </article>
    </Dialog>
  </>
}

// Position the light reflection on the active pane without rerendering the map.
function reflectLight(e){
  if(e.pointerType==='touch')return
  const pane=e.target.closest('.nav,.playbar,.map-top .glass,aside .magic.panel,.legend,.zoom,.event')
  if(!pane)return
  const bounds=pane.getBoundingClientRect()
  pane.style.setProperty('--glint-x',(e.clientX-bounds.left)+'px')
  pane.style.setProperty('--glint-y',(e.clientY-bounds.top)+'px')
}
function Platform(){
  const live=useRef({s:blank(),p:{...defaults},tab:'main',layers:{traffic:true,wind:true,flights:true,labels:true,street:false}})
  const [s,setS]=useState(()=>{
    if(location.hash==='#route')live.current.s=mission(plan())
    return snapshot(live.current.s,defaults)
  })
  const [following,setFollowing]=useState(false)
  live.current.onFollow=setFollowing
  const [editing,edit]=useState(false),[source,setSource]=useState('')
  const routes=()=>edit(v=>!v)
  function apply(trip){
    const old=live.current.s.trip
    engine.current.follow(false)
    live.current.s=trip?mission(trip):blank()
    if(old&&trip&&!!old.g.g70===!!trip.g.g70&&old.g!==trip.g)engine.current.fit(trip.g)
    engine.current.invalidate?.()
    refresh()
  }
  const [p,setP]=useState({...defaults})
  const [tab,setTab]=useState('main'),[dialog,open]=useState(null),[layers,setLayerState]=useState(live.current.layers)
  const [order,setOrder]=useState(names)
  const engine=useRef(),nodes=useRef({}),el=useRef(),canvas=useRef()
  const refresh=()=>setS(live.current.s.trip?{...live.current.s,drones:live.current.s.drones.map(d=>({...d}))}:snapshot(live.current.s,live.current.p))
  const reduced=useReducedMotion()
  function revealLayer(){
    if(!reduced)canvas.current.animate([{opacity:.48},{opacity:1}],{duration:260,easing:'ease-out'})
  }
  function setLayers(v){
    engine.current.invalidate?.()
    if(v.street===live.current.layers.street)revealLayer()
    live.current.layers=v;setLayerState(v)
  }
  useEffect(()=>{
    if(s.trip){
      setSource('加载地图中')
      engine.current=createMap(el.current,canvas.current,live,q=>live.current.pick?.(q),setSource,open)
    }else{
      engine.current=mapEngine(el.current,canvas.current,live,nodes,()=>{
        toast.info('在线街道暂不可用，已使用内置街道路网')
      })
      if(live.current.layers.street)engine.current.setBase(true)
    }
    return ()=>engine.current.destroy()
  },[!!s.trip,!!s.trip?.g.g70])
  useEffect(()=>{
    let handle,prev=performance.now(),last=0
    function loop(now){
      const {s,p}=live.current
      let left=Math.min((now-prev)/1000,.12)*p.speed
      prev=now
      if(s.running){
        while(left>0){const dt=Math.min(left,.025);if(s.trip)driveTrip(s,dt,p);else tick(s,dt,p);left-=dt}
        if(!s.running||now-last>105){last=now;refresh()}
      }
      handle=requestAnimationFrame(loop)
    }
    handle=requestAnimationFrame(loop)
    return ()=>cancelAnimationFrame(handle)
  },[])
  function update(values){
    const curr=live.current
    const next={...curr.p,...values}
    if(('dir' in values||'wind' in values||'point' in values)&&!values.weather)delete next.weather
    if(values.wind!=null&&curr.s.running&&(next.wind>=limit)!==(curr.p.wind>=limit))
      note(curr.s,next.wind>=limit?'风速达到放飞限制':'风速已降至放飞阈值以下')
    curr.p=next;setP(next);engine.current.invalidate?.();refresh()
  }
  function change(key){
    edit(false);engine.current.invalidate?.()
    if(key!==live.current.tab)revealLayer()
    live.current.tab=key;setTab(key);if(!live.current.s.trip&&live.current.s.phase==='ready')engine.current.reset(true)
  }
  function replay(silent=false){
    apply(live.current.s.trip);engine.current.reset(true)
    if(silent!==true)toast('已回到起点，保留仿真参数',{id:'replay'})
  }
  function reset(){
    toast.dismiss("fleet");replay(true);setOrder(names);update(defaults);toast.success('已恢复默认参数和起点',{id:'reset'})
  }
  function toggle(){
    const m=live.current
    if(m.s.phase==='end')replay(true)
    edit(false)
    if(m.s.phase==='ready'){
      if(m.s.trip){
        m.s.phase='drive';m.s.running=true;note(m.s,'T-01 出发 · 巡航路段自动快进');engine.current.follow(true)
      }else{start(m.s);engine.current.follow(true)}
    }
    else m.s.running=!m.s.running
    refresh()
  }
  function release(){live.current.s.manual=true;live.current.s.running=true;refresh()}
  useEffect(()=>{
    if(!s.trip&&s.phase==='deliver'){
      if(live.current.tab!=='main')change('main')
    }
  },[s.phase])
  const light=!!s.trip&&!s.trip.g.g70&&source==='腾讯地图'
  return <div onPointerMove={light&&!reduced?reflectLight:undefined} className={'shell'+(s.trip?' trip-map'+(light?' tencent':''):layers.street?' street':'')}>
    <Symbols/>
    <Toaster theme={light?'light':'dark'} position="top-center" offset={74} duration={2100} visibleToasts={2} toastOptions={{className:'air-toast'}}/>
    <Header {...{tab,open,change}}/>
    <main>
      <div className={"world layer-"+tab}>
        <div key={s.trip?'geo':'local'} className={s.trip?'geo':'leaf'} ref={el} aria-label={s.trip?'路线地图':'福州市闽江沿线交互地图'}/>
        {s.trip&&<button className="trip-source" onClick={()=>open('sources')}>{source}{s.trip.g===planGeo||s.trip.g.local||s.trip.g.osm?' · © OpenStreetMap · OSRM':''}</button>}
        <canvas ref={canvas} aria-hidden="true"/>
        <div className="usable"/>
        <Atmosphere sky={p.sky}/>
        <MapUI {...{update,routes,editing,following,s,p,open,engine,nodes,layers,setLayers,tab,change}}/>
        <Playback {...{s,p,toggle,replay,update,release}}/>
        <AnimatePresence>{s.phase==='scout'&&<ScoutView key="scout" {...{live,s,p}}/>}</AnimatePresence>
      </div>
      <aside>
        {editing?<RouteEditor {...{s,p,live,engine,apply,source}} close={()=>edit(false)}/>:<>
        <Params {...{s,p,tab,update,reset}}/>
        <div className="module" role="tabpanel" id="module" aria-labelledby={'tab-'+tab}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={tab} className="module-body" initial={{opacity:0,x:10}} animate={{opacity:1,x:0}} exit={{opacity:0,x:-8}} transition={{duration:.15}}>
              {tab==='main'?<Fleet {...{s,open,order,setOrder}}/>:tab==='traffic'?<RoadPanel {...{s,p,update}}/>:<WindPanel {...{s,p,update}}/>}
            </motion.div>
          </AnimatePresence>
        </div>
        </>}
      </aside>
      <Details open={dialog} close={()=>open(null)} {...{s,p,engine}}/>
    </main>
  </div>
}
createRoot(document.getElementById('root')).render(<MotionConfig reducedMotion="user"><Platform/></MotionConfig>)
