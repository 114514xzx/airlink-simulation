import React,{useEffect,useLayoutEffect,useRef,useState} from 'react'
import {motion,AnimatePresence,useReducedMotion} from 'motion/react'
import {SwappingText} from '@animate-ui/react/primitives/texts/swapping'
import {IconAction} from './iconMotion'
import {toast,Toaster} from 'sonner'
import {useWeather} from './useWeather'
import {Header,IconBtn,reflectLight} from './Header'
import {Button,Panel,Count,Slider,Dropdown,Popover,Switch,Segmented,Dialog,Select,MapDock,HighlightRows,BusyText,SideGroup,pop,bounce} from './controls'
import {LaunchPanel,PressureDialog} from './PressureView'
import {bays} from './xflow'
import {StationEditor,loadLayout,saveLayout,nextName} from './StationEditor'
import {TruckGlyph,JamEditor} from './cityWidgets'
import {SpeedCurve} from './instruments'
import {Symbols,CloudDownload,MapPinned,Route,MapPin,Layers,Check,Package,Drone,House,Warehouse,ChevronDown,ChevronRight,Radio,RotateCcw,Play,Pause,Navigation,LocateFixed,Plus,Minus,Radar,Wind,Gauge,BatteryCharging,CheckCircle2,Car,ArrowUp} from './icons'
import {stamp,dirs,toLL} from './engine'
import {localPoint} from './trip'
import {settingsVisible} from './uiPreferences'
import {api,online,mapName} from './mapSources'
import {cityMap} from './cityMap'
import {defaultsCity,hub,sites,rangeLimits,depotCovers,traffic,metres,drivingLegs,driveCircuit,snapMileage,roadColors} from './cityNetwork'
import {activeFlights,city,planCity,draftCity,cityPace,refreshPressure,climbSeconds,delivered,depart,phases,predict,snapshotCity,status,stepCity} from './cityEngine'
import truck from '../assets/truck.png'
import incoming from '../assets/u1.png'
import outbound from '../assets/u3.png'
import relay from '../assets/u2.png'

const tabs=[['main','协同仿真',MapPinned],['traffic','交通路况',Car],['plan','驿站与路线',Route]]
const layersList={zones:'驿站辖区与住户',lines:'无人机航线',range:'随车放飞半径'}
const km=m=>(m/1000).toFixed(2)+' km'
const dist=m=>m>=1000?km(m):Math.round(m)+' m'
const speed=s=>Math.round(s.velocity*3.6)
const signed=s=>s.stations.reduce((n,st)=>n+st.signed,0)
const total=s=>s.stations.reduce((n,st)=>n+st.homes.length,0)
const ids=group=>group.map(d=>d.id).join(' / ')
const flightImage=d=>['incoming','landing'].includes(d.mode)?incoming:d.mode==='out'?outbound:relay
const current=s=>s.issue?'待规划':s.phase==='ready'?(s.g.stationary?'待放飞':'待发车'):s.phase==='end'?'已完成':!s.running?'已暂停':s.g.stationary?'中心放飞':s.x===s.g.length?'已回场':s.stations.every(t=>t.cargos)?'返回中心':'配送中'
function PopText({children}){
  return <motion.span key={children} initial={{opacity:.2,y:7,scale:.87}} animate={{opacity:1,y:0,scale:1}} transition={bounce}>{children}</motion.span>
}
function Knob({title,icon:Icon,value,min,max,step,unit,set,flow=false}){
  return <div className={'range'+(flow?' flow':'')}>
    <div className="field"><label><Icon/>{title}</label><strong><Count value={value} decimals={step<1?1:0}/><small>{unit}</small></strong></div>
    <Slider {...{title,value,min,max,step,unit,onChange:set}}/>
  </div>
}
function RoadControls({p,update}){
  return <>
    <Knob flow title="模拟车流" icon={Car} min={200} max={2400} step={50} value={p.flow} unit="辆/h" set={flow=>update({flow})}/>
    <Knob title="货车限速" icon={Gauge} min={20} max={55} step={1} value={p.cruise} unit="km/h" set={cruise=>update({cruise})}/>
  </>
}
function Summary({s,open}){
  return <Panel className="city-summary" orb>
    <div className="title"><h2><Package/>同城配送</h2><div className="live-state"><i/><SwappingText text={current(s)} stagger={.03} transition={pop}/></div></div>
    <div className="city-metrics">
      {[[s.g.length/1000,'环线里程','km'],[s.stations.filter(st=>st.landed).length,'车机交接','/ '+s.stations.length],[signed(s),'到户签收','/ '+total(s)]].map(([value,label,unit],i)=>
        <div key={label}><small>{label}</small><b><Count value={value} decimals={i?0:2}/> <em>{unit}</em></b></div>)}
    </div>
    <IconAction><motion.button className="van-summary" onClick={()=>open('truck')} whileTap={{scale:.94}} whileHover={{x:3}} transition={bounce}>
      <motion.img whileHover={{x:4,rotate:-5}} transition={bounce} src={truck} alt="运输车"/><div><b>T-01 <span><Count live value={speed(s)}/> km/h</span></b>
      <small>车顶机位　<Count value={s.roof.filter(Boolean).length}/> / 3</small></div>
      <div className="bay">{s.roof.map((d,i)=><motion.i key={i} animate={{opacity:d?1:.3,scaleY:d?1:.55}} transition={bounce}/>)}</div>
      <ChevronRight size={16}/>
    </motion.button></IconAction>
  </Panel>
}
function StationList({s,open,locate,change}){
  return <SideGroup initial title="驿站接力" summary={<><Count value={s.stations.length}/> 站</>}
    actions={s.phase==='ready'&&<Button size="small" className="manage-sites" onClick={()=>change('plan')}>布设驿站</Button>}>
    {s.issue&&<small role="status" className="plan-warning">{s.issue}</small>}
    <div className="station-rows"><HighlightRows className="station-track">
      {s.stations.map((st,i)=>{
        const done=delivered(st)
        const active=!done&&(st.cargos||st.spares[0].mode!=='idle')
        const sub=st.spares[0].mode==='incoming'?'约 '+Math.max(0,Math.ceil(st.prediction.at-s.time))+' 秒会合':
          st.received?st.signed+' / '+st.homes.length+' 户签收':st.cargos?'距站 '+dist(metres(st.cargos[0].xy,st.xy)):''
        return <motion.div layout="position" key={st.id} className={'station-row'+(done?' complete':active?' active':'')} transition={pop}>
          <motion.button aria-label={'定位'+st.name+'驿站'} title="地图定位" className="station-no" onClick={()=>locate(st.xy)} whileHover={{scale:1.22,rotate:-8}} whileTap={{scale:.78}} transition={bounce}>
            <PopText>{done?'✓':String(i+1).padStart(2,'0')}</PopText>
          </motion.button>
          <IconAction><motion.button className="station-open" onClick={()=>open(st.id)} whileTap={{scale:.94}} whileHover={{x:2}} transition={bounce}>
            <div><b>{st.name}驿站</b>{active&&sub&&<small>{sub}</small>}</div>
            {s.phase!=='ready'&&<div className="st-state">{active||done?<SwappingText text={status(st)} stagger={.026} transition={pop}/>:'距放飞 '+dist(Math.max(0,st.gate-s.x))}</div>}
            <ChevronRight size={15}/>
          </motion.button></IconAction>
        </motion.div>
      })}
    </HighlightRows></div>
  </SideGroup>
}
function FlowPanel({s,p,update,draft,edit,busy}){
  if(s.issue)return <><h2><Route/>尚无配送环线</h2><small>请先在「驿站与路线」完成布站。{s.issue}</small></>
  if(s.g.stationary)return <><h2><Radar/>中心放飞</h2><small>全部驿站都在射程内，货车无需上路。</small></>
  const e=s.g.edgeAt(s.x)
  const estimate=flow=>Math.round(traffic(e,{...p,flow},s.time,s.x))
  const series=Array.from({length:45},(_,i)=>({flow:200+i*50,speed:estimate(200+i*50)}))
  const forecast=s.stations.find(st=>!st.landed)
  return <>
    <SideGroup title="路段模拟" initial onToggle={shown=>{if(!shown&&draft)edit(null)}}>
      <Segmented aria-label="模拟路况" value={p.flow<1000?0:p.flow<1600?1:2} options={['畅通','缓行','拥堵']} onChange={i=>update({flow:[550,1250,1950][i]})}/>
      <RoadControls {...{p,update}}/>
      <JamEditor {...{s,p,update,draft,edit,busy}}/>
    </SideGroup>
    <SideGroup title="交接预测" initial={s.phase!=='ready'}>
      {forecast?<div>
        <div className="field intercept"><span>{forecast.name}驿站 · 三机接车</span><b>{forecast.spares[0].mode==='landing'?'降落中':forecast.prediction?'约 '+Math.max(0,Math.ceil(forecast.prediction.at-s.time))+' 秒后':'尚未接近'}</b></div>
        {forecast.prediction&&<small>距交接点 {dist(Math.max(0,forecast.prediction.x-s.x))} · 飞行需 {Math.ceil(forecast.prediction.eta)} 秒</small>}
      </div>:<p>全部接替机已上车</p>}
    </SideGroup>
    <SideGroup title="车速曲线" summary={<><Count live value={estimate(p.flow)}/> km/h</>}>
      <SpeedCurve series={series} speed={estimate(p.flow)} flow={p.flow} color="#008b7e" onChange={flow=>update({flow})}/>
      <small>畅通 ≥ 26，缓行 14 至 26，拥堵低于 14 km/h。限速重叠时取较低值。</small>
    </SideGroup>
  </>
}
const sampleLayout=(p,locations)=>metres(p.center,hub.xy)<.1&&locations.length===sites.length&&locations.every((q,i)=>metres(q.xy,sites[i].xy)<.1)
const layoutState=(p,locations,seed)=>sampleLayout(p,locations)||depotCovers(locations,p)?planCity(p,locations,seed):
  draftCity(p,locations,seed,locations.length?undefined:'请添加驿站再完成布设')
function Planner({s,p,update,editing,setEditing,request,busy,source,usage,checkUsage,change,locations,apply,undo,locate}){
  const locked=s.phase!=='ready'
  const point=localPoint(s.center)
  const [group,select]=useState(locked?'flight':'sites')
  function section(id){
    return {open:group===id,onToggle:shown=>{
      if(editing!==null)setEditing(null)
      select(shown?id:null)
    }}
  }
  const legs=React.useMemo(()=>locked?0:drivingLegs(locations,p).length,[locked,locations,p.center,p.range])
  const access=Math.max(metres(s.center,s.g.at(0)),metres(s.center,s.g.at(s.g.length)))
  const {getWeather,loading}=useWeather(()=>toLL(s.truck),update,8)
  const directions=dirs.map((n,i)=>({value:i*45,label:<><ArrowUp size={15} animate={{rotate:i*45+180}} transition={bounce}/>{n}风</>}))
  if(p.dir%45)directions.unshift({value:p.dir,label:dirs[Math.round(p.dir/45)%8]+'风 · '+p.dir+'°'})
  const routeLabel=busy?'算路中':s.issue?'待布设完成':s.g.source
  return <>
    <div className="side-scroll" inert={busy}>
      {!locked&&<StationEditor {...{locations,stations:s.stations,apply,editing,setEditing,undo,locate,center:s.center,finish:request}} {...section('sites')}/>}
      {locked&&!busy&&<small>回到起点后可重新布站。</small>}
      <SideGroup title="飞行参数" className="flight-settings" {...section('flight')}
        summary={group!=='flight'&&<>射程 <Count value={p.range}/> m</>}
        actions={group==='flight'&&<Button size="small" icon={<CloudDownload size={15}/>} loading={loading} onClick={getWeather}>当地风况</Button>}>
        {!locked&&<Knob icon={Radar} title="载货放飞射程" value={p.range} {...rangeLimits} unit="m" set={range=>update({range})}/>}
        <Knob title="无人机空速" icon={Drone} min={14} max={23} step={1} value={p.air} unit="m/s" set={air=>update({air})}/>
        <Knob title="环境风速" icon={Wind} min={0} max={8} step={.5} value={p.wind} unit="m/s" set={wind=>update({wind})}/>
        <div className="field"><span>风向</span><Select aria-label="风向" className="wind-dir" value={p.dir} options={directions} onChange={dir=>update({dir})}/></div>
        {p.weather&&<small><a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> · 10 米模型风 · {p.weather}</small>}
      </SideGroup>
      <SideGroup title="路线信息" className="plan-info" summary={<span aria-live="polite">{routeLabel}</span>} {...section('route')}>
        <div className="field"><span>底图</span><b>{source}</b></div>
        <div className="field"><span>集运中心</span><span>{point.lat.toFixed(5)}, {point.lng.toFixed(5)}</span></div>
        {s.g.stationary?<p>全部驿站在射程内，货车留在中心放飞。</p>:
          <p>{s.issue?'完成布设后按真实路网计算回场路线。':'进入射程即可放飞，货车最后返回集运中心。'}
            {!s.issue&&access>1&&'中心出入口距选址最远 '+Math.ceil(access)+' m。'}{legs>1&&'首轮分 '+legs+' 段算路。'}</p>}
        {online&&<Button size="small" onClick={checkUsage}>本机请求次数</Button>}
        {usage&&<small>驾车 {usage.drive} · 搜索 {usage.search} · 停靠 {usage.stops} · 不含底图</small>}
        {!s.issue&&online&&!locked&&!s.g.stationary&&<Button block className="plan-done" onClick={()=>change('main')} icon={<Check size={16}/>}>返回仿真</Button>}
      </SideGroup>
    </div>
    <div className="plan-footer">
      {s.problem&&!busy&&<p role="status" className="plan-warning">{s.problem}</p>}
      {busy?<div role="status" className="planning"><BusyText>{mapName+'正在规划回场路线…'}</BusyText></div>:
        !locked&&online&&!s.g.stationary?<Button type="primary" className="tencent-plan" block disabled={!locations.length} onClick={request} icon={<Route size={17}/>}>
          {s.g.source===mapName+'驾车'?'重新规划':mapName+'自动算路'}
        </Button>:s.issue?<p role="status">启动地图服务后即可算路</p>:
          <Button type="primary" block className="plan-done" onClick={()=>change('main')} icon={<Check size={16}/>}>返回仿真</Button>}
    </div>
  </>
}
function MapTools({s,following,engine,layers,setLayers,inspect,tab,editing,setEditing,locations,request}){
  const places=['配送全图','跟随货车','集运中心',...s.stations.map(st=>st.name+'驿站')]
  return <div className="map-ui">
    <div className="map-top">
      <Dropdown width={190} items={places.map((label,value)=>({label,value}))} onChange={i=>i===0?engine.current.fit():i===1?engine.current.follow(true):engine.current.locate(i===2?s.center:s.stations[i-3].xy)}>
        <Button className="glass place" icon={<MapPin size={18}/>}>{following?<>跟随货车<span className="follow-speed">· <Count live value={speed(s)}/> km/h</span></>:places[0]} <ChevronDown size={15}/></Button>
      </Dropdown>
      <Popover content={<div className="layers">{Object.entries(layersList).map(([k,v])=><div key={k} className="field">{v}<Switch aria-label={v} disabled={k===tab} checked={layers[k]||k===tab} onChange={on=>setLayers({...layers,[k]:on})}/></div>)}</div>}>
        <Button className="glass layer-btn" icon={<Layers size={17}/>} aria-label="地图图层">图层</Button>
      </Popover>
      <Button className="glass pressure-open" icon={<Wind size={17}/>} onClick={()=>inspect(-1)} aria-label="查看起飞风压">起飞风压</Button>
    </div>
    <div className="compass"><b>N</b><svg viewBox="0 0 36 48"><path d="m18 1 11 28-11-6-11 6z"/><path d="m18 47 11-18-11-6-11 6z"/></svg></div>
    <MapDock>
      <IconBtn title="放大地图" icon={Plus} onClick={()=>engine.current.zoom(1)}/>
      <IconBtn title="缩小地图" icon={Minus} onClick={()=>engine.current.zoom(-1)}/>
      <IconBtn title={following?'暂停跟随货车':'跟随货车'} aria-pressed={following} className="follow-truck" icon={Navigation} onClick={()=>engine.current.follow(!following)}/>
      <IconBtn title="恢复全局视野" icon={LocateFixed} onClick={()=>engine.current.fit()}/>
    </MapDock>
    {editing!==null?<motion.div className="legend glass placing-bar" initial={{scale:.75,opacity:0}} animate={{scale:1,opacity:1}} transition={bounce}>
      <MapPin size={16}/>{editing==='center'?'点击地图放置集运中心':editing==='add'?'点击地图连续布站 · '+locations.length+' 站':'点击地图移动「'+locations[editing]?.name+'」'}
      <Button size="small" onClick={()=>editing==='add'?request():setEditing(null)}>{editing==='add'?'完成布点':'取消'}</Button>
    </motion.div>:<div className="legend glass">
      {['已行驶','畅通','缓行','拥堵','载货','接车','到户'].map((text,i)=><span key={i}><i style={{'--key':[...roadColors,'#216fea','#d67212','#8050d2'][i]}}/>{text}</span>)}
    </div>}
    <AnimatePresence>{s.launchChart&&<LaunchPanel s={s} inspect={inspect} key={s.launchChart.start}/>}</AnimatePresence>
  </div>
}
function Markers({s,refs,open}){
  const ref=id=>node=>refs.current[id]=node
  return <div className="markers city-pins">
    {s.stations.map((st,i)=><div ref={ref('site'+st.id)} className="pin" key={st.id}>
      <motion.button className={'city-site'+(st.received?' received':'')} aria-label={st.name+'驿站详情'} initial={{scale:.45,opacity:0}} animate={{scale:1,opacity:1}} transition={{...bounce,delay:Math.min(6,i)*.045}} whileHover={{y:-4,scale:1.1}} whileTap={{scale:.84}} onClick={()=>open(st.id)}>
        <span><PopText>{st.homes.length&&st.signed===st.homes.length?'✓':String(i+1).padStart(2,'0')}</PopText></span><b className="site-label">{st.name}驿站</b>
      </motion.button>
    </div>)}
    <div ref={ref('hub')} className="pin"><motion.button className="city-hub" whileHover={{scale:1.09}} whileTap={{scale:.87}} transition={bounce} onClick={()=>open('truck')}><Warehouse size={18}/>集运中心</motion.button></div>
    <div ref={ref('truck')} className="pin"><motion.button className="van-pin" aria-label="T-01 货车详情" whileHover={{scale:1.18}} whileTap={{scale:.82}} transition={bounce} onClick={()=>open('truck')}><TruckGlyph roof={s.roof} headingRef={ref('heading')}/>{s.phase!=='ready'&&<span>T-01 · <Count live value={speed(s)}/> km/h</span>}</motion.button></div>
    {activeFlights(s).map(d=>{
      const st=s.stations.find(st=>!st.landed&&st.spares.includes(d)||st.cargos?.includes(d))
      const grouped=['landing','incoming','out'].includes(d.mode)
      return <div ref={ref(d.id)} className="pin" key={d.id}>
        <motion.button className={'air-pin '+d.mode} aria-label={st.name+'站 '+d.id+' '+phases[d.mode]} title={d.id+' · '+phases[d.mode]} onClick={()=>open(st.id)} initial={{scale:.35}} animate={{scale:1}} whileTap={{scale:.8}} whileHover={{scale:1.15}} transition={bounce}><img src={flightImage(d)} alt=""/>{!d.slot&&grouped&&<span>三机 · {phases[d.mode]}</span>}</motion.button>
      </div>
    })}
  </div>
}
function Playbar({s,p,toggle,replay,update,busy}){
  const done=s.phase==='end',ready=s.phase==='ready'
  const stops=s.issue?['集运中心',s.stations.length+' 座驿站','待算路']:[s.g.stationary?'放飞':'发车',...s.stations.map(st=>st.name),s.g.stationary?'完成':'回场']
  const next=s.stations.findIndex(st=>!st.landed)
  const stage=ready?0:next<0?stops.length-1:next+1
  const first=Math.min(Math.max(0,stage-2),Math.max(0,stops.length-6))
  const incoming=s.stations.find(st=>!st.landed&&st.spares[0].mode==='incoming')
  const forecast=incoming?.prediction
  const start=s.stations[stage-2]?.gate||0,end=s.stations[stage-1]?.gate||s.g.length
  const fraction=Math.min(.98,Math.max(0,(s.x-start)/Math.max(1,end-start)))
  return <>
    <AnimatePresence>{!ready&&<motion.div className="event" role="status" initial={{opacity:0,x:-22,scale:.88}} animate={{opacity:1,x:0,scale:1}} exit={{opacity:0}} transition={pop}>
      {done?<CheckCircle2 size={18}/>:<Radio size={18}/>}
      {forecast&&!incoming.cargos?<span>{incoming.name}站 · 三机接车中，预计 {Math.max(0,Math.ceil(forecast.at-s.time))} 秒后会合</span>:<PopText>{s.note}</PopText>}
    </motion.div>}</AnimatePresence>
    <motion.div className="playbar panel" initial={{opacity:0,y:30}} animate={{opacity:1,y:0}} transition={pop}>
      <Button type="primary" disabled={busy||!!s.issue} className="play" onClick={toggle} icon={<motion.span className="play-icon" key={String(s.running)} initial={{scale:.35,rotate:-45}} animate={{scale:1,rotate:0}} transition={bounce}>{s.running?<Pause size={16} fill="currentColor"/>:<Play size={16} fill="currentColor"/>}</motion.span>}>
        <PopText>{s.issue?'等待规划':ready?'开始仿真':done?'再次仿真':s.running?'暂停仿真':'继续仿真'}</PopText>
      </Button>
      <IconBtn title="回到起点" icon={RotateCcw} onClick={()=>replay()}/>
      <div className="divider"/>
      <ol className="steps" aria-label="交接进度">{stops.map((name,i)=>{
        if(i<first||i>=first+6)return null
        const finished=done||!i&&!ready||s.stations[i-1]?.landed,active=i===stage&&!done
        return <li key={i} title={name} className={finished?'finished':active?'current':''} aria-current={active?'step':undefined}>
          {i>first&&<span className="step-track"><motion.i initial={false} animate={{scaleX:finished?1:active?fraction:0}} transition={pop}/></span>}
          <motion.span className="dot" animate={{scale:active?1.22:1}} transition={bounce}>
            {finished&&<Check size={11} initial={{scale:0}} animate={{scale:1}} transition={bounce}/>}
            {active&&<motion.i layoutId="city-step" className="step-halo" transition={pop}/>}
          </motion.span><span className="step-name">{name}</span>
        </li>
      })}</ol>
      <div className="timing"><span>{stamp(s.time)}</span>
        <Dropdown align="end" width={115} items={[.5,1,2,4,8].map(value=>({value,label:value+'×'}))} value={p.speed} onChange={speed=>update({speed})}>
          <Button aria-label="仿真倍速"><PopText>{p.speed+'×'}</PopText><ChevronDown size={14}/></Button>
        </Dropdown>
      </div>
    </motion.div>
  </>
}
function Details({s,dialog,close,locate,p}){
  const st=s.stations.find(q=>q.id===dialog)
  const pt=localPoint(st?.xy||s.truck)
  return <>
    <Dialog drawer title="任务日志" open={dialog==='log'} close={close}>
      {s.logs.length?<ol className="timeline">{s.logs.map((l,i)=><motion.li layout="position" className="log" key={s.logs.length-i} initial={{opacity:0,x:16}} animate={{opacity:1,x:0}} transition={{...pop,delay:Math.min(i,6)*.025}}><b>{l.time}</b>{l.msg}</motion.li>)}</ol>:<p className="empty">发车后会记录每次起飞、交接和签收。</p>}
    </Dialog>
    <Dialog title={st?st.name+'驿站':'T-01 · 运输货车'} open={!!st||dialog==='truck'} close={close}>
      <div className="vehicle-detail">
        {st?<><div>当前状态<b>{status(st)}</b></div><div>接替机<b>{ids(st.spares)}</b></div>
          {st.prediction&&!st.landed&&st.spares[0].mode!=='landing'&&<div>预计会合<b>{stamp(st.prediction.at)} · 前方 {dist(Math.max(0,st.prediction.x-s.x))}</b></div>}
          <div>进站机<b>{st.cargos?ids(st.cargos):'等待三机放飞'}</b></div>
          <div><span><BatteryCharging size={17}/> 充电位</span><b>{st.cargos?.filter(d=>d.mode==='charge').length||0} / 3</b></div>
          <SideGroup initial title="到户配送" summary={<>{st.signed} / {st.homes.length} 户</>}>
          {st.homes.map((h,i)=>{
            const d=st.cargos?.[i]
            return <div key={i}><span><House size={16}/> {i+1} 号住户 · {dist(metres(st.xy,h.xy))}</span><b className="home-record">{h.done?stamp(h.at)+' 已签收':d?.mode==='home'?'配送中':st.received?'待转发':'待到站'}
              {d&&<small>{d.id} · {phases[d.mode]} · {Math.round(d.energy)}%</small>}</b></div>
          })}
          </SideGroup>
        </>:<><img src={truck} alt="运输货车"/><div>路线来源<b>{s.g.source} · {km(s.g.length)}</b></div>
          <div>行驶里程<b><Count live value={Number((s.x/1000).toFixed(2))} decimals={2}/> km · <Count live value={speed(s)}/> km/h</b></div>
          <div>放飞射程<b>{p.range} m</b></div>
          <SideGroup title="车顶机位" initial>
          {s.roof.map((drone,i)=><div key={i}>{i+1} 号机位 · {bays[i].label}<b>{drone?drone.id+' · '+Math.round(drone.energy)+'%':'等待接替机'}</b></div>)}
          </SideGroup>
        </>}
        <div>{mapName}坐标<b>{pt.lat.toFixed(5)}, {pt.lng.toFixed(5)}</b></div>
        <Button type="primary" block onClick={()=>{locate(st?.xy||s.truck);close()}} icon={<LocateFixed size={16}/>}>在地图上定位</Button>
      </div>
    </Dialog>
    <Dialog title="同城配送说明" open={dialog==='help'||dialog==='sources'} close={close}>
      <article>
        <SideGroup title="布点与算路" initial={dialog!=='sources'}>
        <p>在「驿站与路线」展开「站点布设」。点「集运中心」后在地图上选址，或用右侧的「···」搜索地点和输入坐标。点「新增驿站」连续布点，点站名移站。每行的「···」可编辑、定位或删除，分组标题旁的「···」可清空驿站或恢复示例。</p>
        <p>在「飞行参数」调整射程和风况。点「完成布点」或「{mapName}自动算路」后，系统按射程选择途经点，用{mapName}实际道路检查每站覆盖和回场。遇到绕行或漏站，最多再算一轮，选择覆盖全部驿站的较短环线。途经点较多时分段请求。全部驿站在中心射程内时原地放飞。示例布设也能离线启动。</p>
        </SideGroup>
        <SideGroup title="交接与到户配送"><p>发车后，三架车载机进入射程后各带一件货物同步飞往同一驿站。站内三架空闲机根据模拟车流、车速和风况提前飞往预判位置，每个模拟秒重新计算。机位空出并实际接近后才同步降落。</p>
        <p>三架载货机留站补电后分别配送到三户，再返站充电。点击站名查看电量、住户和签收时间。车机交接与送货到户可以同时进行。</p>
        </SideGroup>
        <SideGroup title="路况与起飞风压"><p>「交通路况」可在环线上点选两端或输入里程，按分段限速模拟拥堵。灰色为已行驶，青绿、橙、红依次表示畅通、缓行和拥堵。重新算路时清除自定义路段。</p>
        <p>起飞时，右下角先显示三机离车受压，离开车顶后显示三个机位当前的来流估算。点「起飞风压」可实时查看、调风、对比各站离车过程或查看 XFlow 原算例。估算按相对风速和来流角变化，货舱和旋翼外观不含压力数据。</p>
        </SideGroup>
        <SideGroup title="播放速度与跟随"><p>1× 时每秒推进 {cityPace.cruise} 个模拟秒，交接时降至 {cityPace.handoff} 个模拟秒，离车上升时为 {cityPace.climb} 个模拟秒。镜头跟随货车，入户配送和返站不改变视角。拖动、缩放和定位会暂停跟随，点导航箭头恢复。</p>
        </SideGroup>
        <SideGroup initial={dialog==='sources'} title="地图数据来源"><p>底图使用{mapName}地图或离线街道，普通道路数据来自 <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a> · OpenFreeMap · © OpenMapTiles。站址、订单、车流、飞行、充电及车顶起降均为软件模拟，仅供演示。</p></SideGroup>
      </article>
    </Dialog>
  </>
}

export default function City(){
  const reduced=useReducedMotion()
  const [layout]=useState(loadLayout)
  const [p,setP]=useState(()=>({...defaultsCity,range:layout.range,center:layout.center}))
  const [s,setS]=useState(()=>layoutState(p,layout.locations))
  const [layers,setLayers]=useState({lines:true,zones:true,range:false})
  const [tab,setTab]=useState(s.issue?'plan':'main'),[dialog,open]=useState(null)
  const [editing,markEditing]=useState(null),[following,onFollow]=useState(false)
  const [source,setSource]=useState('加载地图中'),[busy,setBusy]=useState(false),[usage,setUsage]=useState(null)
  const [draft,setDraft]=useState(null)
  const [pressure,setPressure]=useState(null)
  const pane=useRef()
  useLayoutEffect(()=>{pane.current.querySelector('.side-scroll').scrollTop=0},[tab])
  const el=useRef(),canvas=useRef(),engine=useRef(),refs=useRef({})
  const live=useRef({p,s,layers,tab,locations:layout.locations,history:[],onFollow})
  const m=live.current
  const refresh=()=>{setS(snapshotCity(m.s));engine.current?.invalidate()}
  const locate=q=>engine.current.locate(q)
  function inspect(slot,mode='roof'){
    m.inspecting=false
    setPressure({slot,mode})
  }
  function edit(value){
    if(value&&!m.draft)engine.current.fit()
    m.draft=value;setDraft(value);engine.current.invalidate()
  }
  function clearRestrictions(){
    if(!m.p.jams.length)return
    m.p={...m.p,jams:[]};setP(m.p)
    toast.info('路线已变更，已清除原路段限速',{id:'jams'})
  }
  function setEditing(mode){
    if(m.placing&&mode===null&&m.locations.length)engine.current.fit()
    if(mode!==null&&!m.placing)engine.current.follow(false)
    m.placing=mode!==null
    markEditing(mode)
    engine.current.invalidate()
  }
  function persist(){
    if(!saveLayout(m.locations,m.p.range,m.p.center))toast.warning('浏览器未允许保存，站址仅本次有效',{id:'storage'})
  }
  function apply(locations,{center=m.p.center,mode=null,fit=false,focus=false,remember=true,example=false}={}){
    if(m.s.phase!=='ready'||m.planning)return
    if(remember){
      m.history.push({locations:m.locations,center:m.p.center,range:m.p.range})
      if(m.history.length>50)m.history.shift()
    }
    const moved=center!==m.p.center
    const same=!moved&&locations.length===m.locations.length&&locations.every((q,i)=>q.xy===m.locations[i].xy)
    m.locations=locations
    if(!same||example)clearRestrictions()
    if(moved||example){
      m.p={...m.p,center,range:example?defaultsCity.range:m.p.range}
      setP(m.p)
    }
    if(same&&!example&&!m.s.issue){
      for(const st of m.s.stations)st.name=locations[st.id].name
    }else m.s=layoutState(m.p,locations,m.s.seed)
    setEditing(mode)
    if(focus)engine.current.locate(center,14)
    else if(fit)engine.current.fit()
    refresh();persist()
    const msg=example?'已恢复示例布设':moved?'已设置集运中心':!locations.length?'已清空驿站，可撤销':same?'已保存站名':'站址已更新 · '+locations.length+' 站'
    toast.success(msg,{id:'location'})
  }
  const undo=m.history.length?()=>{
    const prior=m.history.pop()
    m.p={...m.p,range:prior.range};setP(m.p)
    apply(prior.locations,{center:prior.center,fit:true,remember:false})
  }:undefined
  function change(tab){if(tab===m.tab)return;edit(null);m.tab=tab;setTab(tab);setEditing(null);engine.current.invalidate()}
  function replay(reset=false){
    if(m.planning)return
    edit(null)
    if(reset){m.p={...defaultsCity,range:m.p.range,center:m.p.center};setP(m.p)}
    m.s=m.s.issue||reset&&m.s.g.source!==mapName+'驾车'?layoutState(m.p,m.locations):city(m.p,m.locations,m.s.g,m.s.seed)
    engine.current.fit();refresh();setEditing(null)
    toast.success(reset?'已重置调度参数，保留站址和射程':'已回到集运中心，保留本轮参数',{id:'reset'})
  }
  function update(values){
    const next={...m.p,...values}
    if(('dir' in values||'wind' in values)&&!values.weather)delete next.weather
    try{
      const driving=m.s.g.source===mapName+'驾车'
      const replan=next.range!==m.p.range||!driving&&!m.s.issue&&!next.jams.length&&!m.draft&&('flow' in values||'cruise' in values)
      if(m.s.phase==='ready'&&replan){
        // A longer range can eliminate a detour even if the old road still
        // covers all stations. Do not reuse that road or request on each tick.
        m.s=(driving||m.s.issue)&&!depotCovers(m.locations,next)&&m.locations.length?
          draftCity(next,m.locations,m.s.seed,'射程已调整，请重新算路'):layoutState(next,m.locations,m.s.seed)
        clearRestrictions()
        next.jams=[]
      }else if(!('speed' in values))predict(m.s,next)
      if('wind' in values||'dir' in values)refreshPressure(m.s,next)
      m.p=next;setP(next);refresh()
      if('range' in values)persist()
    }catch(e){toast.warning(e.message,{id:'road'})}
  }
  function toggle(){
    if(m.s.issue||busy||m.planning)return
    if(m.s.phase==='end')m.s=city(m.p,m.locations,m.s.g)
    if(m.s.phase==='ready'){
      depart(m.s);change('main');engine.current.follow(true)
    }else m.s.running=!m.s.running
    refresh()
  }
  m.pick=busy?null:draft?xy=>{
    const m0=snapMileage(m.s.g,xy,m.s.x)
    const value=(m0/1000).toFixed(3)
    edit(draft.from===''||draft.to!==''?{...draft,from:value,to:''}:{...draft,to:value})
  }:editing===null?null:xy=>{
    if(editing==='center')apply(m.locations,{center:xy,focus:true})
    else if(editing==='add')apply([...m.locations,{name:nextName(m.locations),xy}],{mode:'add'})
    else apply(m.locations.map((q,i)=>i===editing?{...q,xy}:q))
  }
  async function request(){
    if(m.planning||m.s.phase!=='ready')return
    setEditing(null)
    if(!m.locations.length)return toast.info('请至少添加一座驿站')
    if(m.s.g.stationary)return toast.success('全部驿站在中心射程内，货车原地放飞。',{id:'location'})
    if(!online)return toast.info('请双击「启动地图服务.cmd」使用在线驾车路线')
    m.planning=true;setBusy(true)
    const previous=m.s
    try{
      const g=await driveCircuit(m.locations,m.p,leg=>api('city',leg),mapName)
      if(previous!==m.s||m.s.phase!=='ready')return
      m.s=city(m.p,m.locations,g,m.s.seed)
      clearRestrictions();edit(null);engine.current.fit();refresh()
      toast.success(mapName+'环线已生成 · '+m.locations.length+' 站 · '+km(g.length),{id:'location'})
    }catch(e){
      if(m.s!==previous)return
      m.s.problem=e.message+(m.s.issue?'，已保留全部布点':'，已保留原路线')
      if(m.s.issue)m.s.issue=m.s.problem
      refresh();toast.warning(m.s.problem,{id:'location'})
    }finally{m.planning=false;setBusy(false)}
  }
  async function checkUsage(){
    try{setUsage(await api('usage'))}catch(e){toast.warning(e.message)}
  }
  useEffect(()=>{
    const controller=engine.current=cityMap(el.current,canvas.current,live,refs,setSource)
    let previous=performance.now(),last=0,frame
    function animate(now){
      const dt=Math.min(.12,(now-previous)/1000)
      previous=now
      if(m.s.running&&!m.inspecting&&!settingsVisible){
        const slow=m.s.launchChart||m.s.stations.some(st=>!st.landed&&st.cargos)
        const lifting=m.s.launchChart&&m.s.time-m.s.launchChart.start<climbSeconds
        stepCity(m.s,m.p,dt*m.p.speed*(lifting?cityPace.climb:slow?cityPace.handoff:cityPace.cruise))
        if(!m.s.running||now-last>=100){last=now;refresh()}
      }
      frame=requestAnimationFrame(animate)
    }
    frame=requestAnimationFrame(animate)
    const esc=e=>{if(e.key==='Escape'){setEditing(null);edit(null)}}
    window.addEventListener('keydown',esc)
    return ()=>{cancelAnimationFrame(frame);controller.destroy();window.removeEventListener('keydown',esc)}
  },[])
  return <div className="shell tencent city" onPointerMove={reduced?undefined:reflectLight}>
    <Symbols/>
    <Toaster theme="light" position="top-center" offset={75} duration={2400} visibleToasts={2} toastOptions={{className:'air-toast'}}/>
    <Header {...{tab,open,change,tabs}} subtitle="同城车机协同仿真"/>
    <main>
      <div className={'world'+(editing!==null||draft?' selecting':'')}>
        <div className="geo" ref={el} aria-label="同城配送地图"/>
        <canvas ref={canvas} aria-hidden="true"/>
        <div className="usable"/>
        <Markers {...{s,refs,open}}/>
        <MapTools {...{s,tab,following,engine,layers,inspect,editing,setEditing,locations:m.locations,request}} setLayers={v=>{m.layers=v;setLayers(v);engine.current.invalidate()}}/>
        <button className="trip-source" onClick={()=>open('sources')}>{source} · {s.g.source} · © OpenStreetMap · OpenFreeMap · © OpenMapTiles</button>
        <Playbar {...{s,p,toggle,replay,update,busy}}/>
      </div>
      <aside id="module" role="tabpanel" aria-labelledby={'tab-'+tab}>
        <Summary {...{s,open}}/>
        <div ref={pane} className={'city-body '+tab}>
          <Panel steady className={tab==='main'?'station-list':tab==='traffic'?'city-flow':'city-plan'}>
            <motion.div key={tab} className="city-content" initial={reduced?false:{y:7,opacity:.68}} animate={{y:0,opacity:1}} transition={bounce}>
              {tab==='main'?<div className="side-scroll">
                  <StationList {...{s,open,locate,change}}/>
                  <SideGroup className="city-knobs" title="调度参数">
                    <RoadControls {...{p,update}}/>
                    <Button className="reset" icon={<RotateCcw size={15}/>} onClick={()=>replay(true)}>重置调度参数</Button>
                  </SideGroup>
                </div>:
                tab==='traffic'?<div className="side-scroll"><FlowPanel {...{s,p,update,draft,edit,busy}}/></div>:
                <Planner {...{s,p,editing,setEditing,request,busy,source,usage,checkUsage,change,update,locations:m.locations,apply,undo,locate}}/>}
            </motion.div>
          </Panel>
        </div>
      </aside>
      <PressureDialog initial={pressure} {...{s,p,update,toggle}} freeze={on=>{m.inspecting=on}} close={()=>{m.inspecting=false;setPressure(null)}}/>
      <Details {...{s,p,dialog,locate}} close={()=>open(null)}/>
    </main>
  </div>
}
