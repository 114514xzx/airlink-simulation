import React,{useRef,useState,useEffect} from 'react'
import {Button,Select,Slider,Segmented,Dialog} from './controls'
import {Symbols,Route,MapPin,LocateFixed,Play,Pause,Plus,Minus,RotateCcw,History,Navigation,X} from './icons'
import {motion,AnimatePresence} from 'motion/react'
import {toast,Toaster} from 'sonner'
import ScoutView from './ScoutView'
import {Dispatch,Atmosphere} from './Dispatch'
import {defaults,dirs,note,stamp} from './engine'
import {holdReason} from './vision'
import {demo,plan,mission,driveTrip,geometry,candidates,boxes,section,localPlaces,toWgs,osmGeometry} from './trip'
import {api,createMap,online} from './routeMap'
import './route.css'

const roles=['起点','终点','配送点','拥堵区间']
const km=m=>(m/1000).toFixed(1)+' km'
const initial=[localPlaces[0],localPlaces.at(-1)]
const offline='双击「启动腾讯地图.cmd」可用在线地图和全国搜索'
export default function RouteLab({back}){
  const [p,setP]=useState({...defaults}),[s,setS]=useState(()=>mission(plan()))
  const {g,a,b,drops}=s.trip
  const [source,setSource]=useState('正在加载底图'),[busy,setBusy]=useState(''),[status,setStatus]=useState('')
  const [ends,setEnds]=useState(initial),[mode,setMode]=useState(null),[tab,setTab]=useState(0)
  const [query,setQuery]=useState(''),[results,setResults]=useState([]),[first,mark]=useState(null)
  const [alt,setAlt]=useState(false),[consent,ask]=useState(false)
  const [logs,show]=useState(false),[follow,setFollow]=useState(false)
  const live=useRef({s,p}),el=useRef(),canvas=useRef(),map=useRef(),action=useRef(),token=useRef(0)
  const refresh=()=>setS({...live.current.s})
  const ready=s.phase==='ready',local=g.local||g===demo
  function update(values){
    live.current.p={...live.current.p,...values};setP(live.current.p);map.current.invalidate()
  }
  function reset(trip=s.trip){
    live.current.s=mission(trip)
    refresh();map.current.invalidate()
  }
  function track(v){map.current.follow(v);setFollow(v)}
  function overview(geo=g){track(false);map.current.fit(geo)}
  function focus(q,z){track(false);map.current.focus(q,z)}
  function choose(m){
    ++token.current;setMode(m);setResults([]);setQuery('');mark(null)
  }
  useEffect(()=>{
    map.current=createMap(el.current,canvas.current,live,q=>action.current(q),setSource)
    let frame,prev=performance.now(),last=0
    function loop(now){
      const {s,p}=live.current
      let left=Math.min(.125,(now-prev)/1000)*p.speed
      prev=now
      if(s.running){
        while(left>0){const dt=Math.min(.025,left);driveTrip(s,dt,p);left-=dt}
        if(!s.running||now-last>95){last=now;refresh();map.current.invalidate()}
      }
      frame=requestAnimationFrame(loop)
    }
    frame=requestAnimationFrame(loop)
    return ()=>{++token.current;cancelAnimationFrame(frame);map.current.destroy()}
  },[])
  live.current.first=first
  async function search(){
    const q=query.trim()
    if(!q||busy||mode===null)return
    const id=++token.current
    const list=localPlaces.filter(x=>x.name.includes(q))
    setBusy('查找地点');setResults([])
    try{
      const coords=q.trim().split(/[,，\s]+/).map(Number)
      const direct=coords.length===2&&coords.every(Number.isFinite)&&Math.abs(coords[0])<=90&&Math.abs(coords[1])<=180
      const rows=direct?[{lat:coords[0],lng:coords[1],name:q}]:online?await api('search',{q}):list
      if(id===token.current){
        setResults(rows)
        if(!rows.length)toast(online?'未找到地点，请补充城市名称':offline)
      }
    }catch(e){toast.error(e.message);setResults(list)}
    finally{setBusy('')}
  }
  async function route(next,force=false,useAlt=alt){
    const id=++token.current
    const [from,to]=next
    setBusy('计算路线');setStatus('');setResults([])
    let geo,msg='',fallback=false
    try{
      if(online&&useAlt){
        setBusy('OSRM 路线与沿线停车区检索')
        const r=await api('alternative',{from:toWgs(from),to:toWgs(to)})
        geo=osmGeometry(r)
        if(r.partial)msg='备用路线已就绪，沿途停靠点不完整'
      }else if(online){
        try{
          const r=await api('drive',{from:{lat:from.lat,lng:from.lng},to:{lat:to.lat,lng:to.lng}})
          geo=geometry(r.line);geo.stops=[]
        }catch(e){
          msg=e.message;fallback=true
          if(force){setStatus(msg+' · 已保留原路线');return}
        }
      }
      if(!geo){
        geo=section(from,to);geo.local=true
        if(msg)msg+=' · 已匹配至福厦走廊'
      }else if(!geo.osm){
        setBusy('沿线检索服务区与停车区')
        const rows=[]
        for(const box of boxes(geo)){
          if(id!==token.current)return
          try{
            const r=await api('stops',box)
            rows.push(...r.rows)
            if(r.partial)msg='部分区段超过检索上限'
          }catch(e){msg=e.message+' · 沿途停靠点不完整';break}
        }
        geo.stops=candidates(geo,msg?[...rows,...demo.stops]:rows)
      }
      if(id!==token.current)return
      const kept=drops.filter(q=>!q.example||geo.snap(q).dist<=15000)
      if(kept.length<drops.length)msg+=' 已移除远离新路线的示例点。'
      setEnds(next);reset({...plan(geo),drops:kept});overview(geo);choose(null);setStatus(msg)
      toast.success('路线已更新 · '+km(geo.length)+' · '+geo.stops.length+' 处候选停靠点')
    }catch(e){setStatus((fallback?msg+' · ':'')+e.message);toast.error('未更改原路线')}
    finally{setBusy('')}
  }
  function pick(q){
    if(mode===null||busy||!ready)return
    const place={lng:q.lng,lat:q.lat,name:q.name||'地图选点 '+q.lat.toFixed(4)+', '+q.lng.toFixed(4)}
    if(mode<2){const arr=ends.slice();arr[mode]=place;route(arr);return}
    if(mode===2){
      if(g.snap(q).dist>15000)toast.warning('该点距路线较远，演示会延长')
      reset({...s.trip,drops:[...drops,place]});toast.success('已添加配送点 '+(drops.length+1))
    }else{
      const snap=g.snap(q)
      if(snap.dist>5000){toast.warning('请在路线 5 公里内选择区间端点');return}
      if(first===null){mark(snap.m);toast('已吸附到线路，请再选一个端点');setQuery('');setResults([]);return}
      if(Math.abs(snap.m-first)<100){toast.warning('区间长度需达到 100 米');return}
      reset({...s.trip,a:Math.min(snap.m,first),b:Math.max(snap.m,first)})
      toast.success('拥堵区间已更新')
    }
    choose(null)
  }
  action.current=pick
  function toggle(){
    if(s.phase==='end'){reset();overview();return}
    const state=live.current.s
    if(ready){
      choose(null);setTab(1);track(true)
      state.phase='drive';note(state,'T-01 出发 · 空闲路段自动快进')
    }
    state.running=!state.running;refresh()
  }
  const edit=ready&&!busy&&source!=='正在加载底图'
  return <div className="shell lab">
    <Symbols/><Toaster theme="dark" position="top-center" offset={80} duration={2600} toastOptions={{className:'air-toast'}}/>
    <div className={'atlas '+(mode!==null?'picking':'')}>
      <div className="geo" ref={el} aria-label="路线地图"/>
      <canvas ref={canvas}/><Atmosphere sky={p.sky}/>
      <div className="lab-top">
        <Button className="glass" onClick={back} icon={<Route size={17}/>}>返回协同仿真</Button>
        <Dispatch {...{p,s,update}} locate={()=>focus(g.at(b))}/>
      </div>
      <div className="lab-tools glass">
        <Button aria-label="放大" icon={<Plus size={18}/>} onClick={()=>{track(false);map.current.zoom(1)}}/>
        <Button aria-label="缩小" icon={<Minus size={18}/>} onClick={()=>{track(false);map.current.zoom(-1)}}/>
        <Button aria-label="路线全览" icon={<LocateFixed size={18}/>} onClick={()=>overview()}/>
      </div>
      <div className="lab-play glass">
        <div className="lab-note">{busy||(!ready&&holdReason(p))||(mode===null?s.note:'单击地图选择'+(mode===3?(first===null?'拥堵区间第一端':'拥堵区间第二端'):roles[mode]))}</div>
        <div className="line">
          <Button className="lab-go" type="primary" onClick={toggle} disabled={!!busy||source==='正在加载底图'} icon={s.running?<Pause size={16}/>:<Play size={16}/>}>{s.running?'暂停':ready?'开始仿真':s.phase==='end'?'重新规划':'继续'}</Button>
          <Button aria-label="重置任务" icon={<RotateCcw size={17}/>} onClick={()=>{reset();overview();choose(null)}} disabled={!!busy}/>
          <Button aria-pressed={follow} onClick={()=>{if(follow)overview();else{track(true);map.current.focus(s.truck||g.at(0),12)}}} icon={<Navigation size={15}/>}>{follow?'跟随中':'跟随'}</Button>
          <span>{stamp(s.time)}　{s.truckSpeed.toFixed(0)} km/h</span>
          <Select aria-label="演示速度" value={p.speed} options={[1,2,4,8].map(value=>({value,label:value+'×'}))} onChange={speed=>update({speed})}/>
          <Button aria-label="任务记录" icon={<History size={17}/>} onClick={()=>show(true)}/>
        </div>
        <motion.div className="road-progress" animate={{scaleX:s.x/g.length}}/>
      </div>
      <AnimatePresence>{s.phase==='scout'&&<ScoutView key="scout" {...{live,s,p}}/>}</AnimatePresence>
    </div>
    <div className="workspace">
      <div className="line route-title"><h2><Route/>路线调度</h2><b>{km(g.length)}</b></div>
      <div className="source">{source} · {local?'福厦走廊示例':g.osm?'OSRM 驾车路线':'腾讯驾车规划'}</div>
      <Segmented aria-label="调度面板" value={tab} options={['路线编辑','仿真参数']} onChange={v=>{if(!busy){setTab(v);choose(null)}}}/>
      <div className="lab-scroll">
        <motion.div className="lab-content" key={tab} initial={{opacity:0,y:7}} animate={{opacity:1,y:0}}>
        {tab===0?<>{!ready&&<small>重置任务后可更改路线与点位</small>}
          <div className="endpoints">{ends.map((q,i)=><Button key={i} disabled={!edit} aria-pressed={mode===i} onClick={()=>choose(mode===i?null:i)}><i/>{roles[i]}<strong>{q.name}</strong><MapPin size={16}/></Button>)}</div>
          <div className="line actions">{[2,3].map(i=><Button key={i} disabled={!edit} aria-pressed={mode===i} onClick={()=>choose(mode===i?null:i)} icon={i===2?<Plus size={15}/>:<Route size={16}/>}>{roles[i]}</Button>)}</div>
          {mode!==null&&<motion.div className="finder" initial={{opacity:0,height:0}} animate={{opacity:1,height:'auto'}}>
            <form onSubmit={e=>{e.preventDefault();search()}}><input autoFocus value={query} aria-label="搜索地点" placeholder={online?'输入地点或直接点击地图':'搜索沿线站点或点击地图'} onChange={e=>setQuery(e.target.value)}/><Button disabled={!!busy||!query.trim()} type="primary" onClick={search}>搜索</Button></form>
            {results.map((q,i)=><Button key={i} disabled={!edit} onClick={()=>pick(q)}><strong>{q.name}<small>{q.address}</small></strong></Button>)}
          </motion.div>}
          {online&&<div className="line alt-options">
            <Button className="online-drive" disabled={!edit} onClick={()=>{setAlt(false);route(ends,true,false)}}>腾讯驾车规划</Button>
            <Button disabled={!edit} aria-pressed={alt} onClick={()=>ask(true)}>备用路线{alt?' · 已开启':''}</Button>
          </div>}
          {status&&<p className="notice">{status}</p>}
          <div className="line"><b>拥堵区间</b><Button size="small" onClick={()=>focus(g.at((a+b)/2),Math.min(16,Math.max(6,Math.log2(50000000/(b-a)))))}>{km(a)} — {km(b)}</Button></div>
          <b>配送点　{drops.length}</b>
          {drops.some(q=>g.snap(q).dist>15000)&&<small>有配送点距路线超过 15 km，请检查后再演示。</small>}
          {drops.map((q,i)=><div key={i} className="line entry"><Button onClick={()=>focus(q)}><strong>{i+1}　{q.name}</strong></Button>
            <Button disabled={!edit} aria-label={'删除配送点'+(i+1)} icon={<X size={16}/>} onClick={()=>reset({...s.trip,drops:drops.filter((_,j)=>j!==i)})}/></div>)}
          <b>沿途候选停靠点　{g.stops.length}</b>
          <small>按里程排列，合并邻近结果。入口方向与可用性需核实。</small>
          {g.stops.map(q=><Button className="rest" key={q.m} onClick={()=>focus(q)}><strong>{q.name}</strong><small>{km(q.m)}</small></Button>)}
          {!g.stops.length&&<small>未检索到候选点，追不上时在终点会合。</small>}
        </>:<>
          <b>行车进度　{km(s.x)} / {km(g.length)}</b>
          <small>空闲路段自动快进，当前每秒推进 {(s.rate||0)*p.speed} 秒。已投送 {s.delivered} / {drops.length} 处。</small>
          <div className="line"><b>交通流量</b><span>{p.flow} 辆/h</span></div>
          <Slider title="交通流量" min={200} max={2400} step={50} value={p.flow} unit="辆/h" onChange={flow=>update({flow})}/>
          <div className="line"><b>环境风速</b><span>{p.wind} m/s</span></div>
          <Slider title="环境风速" min={0} max={15} step={.5} value={p.wind} unit="m/s" onChange={wind=>update({wind})}/>
          <div className="line"><b>风向</b><Select value={p.dir} onChange={dir=>update({dir})} options={dirs.map((d,i)=>({label:d+'风',value:i*45}))}/></div>
          <b>调度记录</b>
          {s.logs.slice(0,6).map((l,i)=><small key={s.logs.length-i}>{l.time}　{l.msg}</small>)}
        </>}
        </motion.div>
      </div>
      <small>{!online&&offline}{(local||g.osm)&&<>　路线 © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a> · OSRM</>}</small>
    </div>
    <Dialog title="启用备用路线" open={consent} close={()=>ask(false)}>
      <div className="conditions">
        <p>适用于腾讯驾车配额不足时的非商业演示。</p>
        <span>本次及后续更换起终点时，会把起终点坐标交给 OSRM、路线范围交给 Overpass 检索停靠点。请仅使用公开地点。</span>
        <small>底图和地点搜索仍使用腾讯。点「腾讯驾车规划」可切回，刷新后恢复默认设置。公共演示服务可能限速。</small>
        <Button type="primary" onClick={()=>{ask(false);setAlt(true);route(ends,true,true)}}>启用并规划</Button>
      </div>
    </Dialog>
    <Dialog drawer title="任务记录"  open={logs} close={()=>show(false)}><div className="conditions">{s.logs.length?s.logs.map((l,i)=><span key={i}>{l.time}　{l.msg}</span>):'暂无记录'}</div></Dialog>
  </div>
}
