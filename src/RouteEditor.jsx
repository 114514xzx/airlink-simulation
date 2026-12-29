import React,{useRef,useState,useEffect} from 'react'
import {Button,Panel,Dialog,Segmented} from './controls'
import {Route,MapPin,Plus,X,Check} from './icons'
import {motion} from 'motion/react'
import {toast} from 'sonner'
import {demo,plan,originalPlan,km,geometry,candidates,along,section,localPlaces,toWgs,osmGeometry} from './trip'
import {api,online,mapName} from './mapSources'
import './route.css'

const roles=['起点','终点','配送点','拥堵区间']
export default function RouteEditor({s,p,live,engine,apply,close,source}){
  const trip=s.trip||originalPlan(p)
  const {g,a,b,drops}=trip
  const [ends,setEnds]=useState(trip.ends),[dirty,setDirty]=useState(false)
  const [mode,setMode]=useState(null),[query,setQuery]=useState(''),[results,setResults]=useState([])
  const [status,setStatus]=useState(''),[busy,setBusy]=useState(''),[consent,ask]=useState(false)
  const [usage,showUsage]=useState(null),[first,mark]=useState(null)
  const alive=useRef(true),lock=useRef(false)
  const edit=['ready','end'].includes(s.phase)&&!busy
  useEffect(()=>()=>{alive.current=false;live.current.pick=null;live.current.first=null;engine.current?.invalidate?.()},[])
  function choose(m=null){
    setMode(m);setResults([]);setQuery('');mark(null);live.current.first=null;engine.current.invalidate?.()
  }
  function setRoute(next,msg=''){
    choose();setStatus(msg);setDirty(false);setEnds((next||originalPlan(p)).ends);apply(next)
  }
  function focus(q,z=14){
    engine.current.focus(q,z)
  }
  function pick(q){
    if(mode===null||!edit||lock.current)return
    const place={lng:q.lng,lat:q.lat,name:q.name||q.lat.toFixed(4)+', '+q.lng.toFixed(4)}
    if(mode<2){
      const arr=ends.slice();arr[mode]=place;setEnds(arr);setDirty(true);choose()
      setStatus('可继续修改另一端，确认后只规划一次。')
    }else if(mode===2){
      setRoute({...trip,drops:[...drops,place]},g.snap(q).dist>15000?'配送点距路线超过 15 km，请核对。':'')
    }else{
      const q1=g.snap(q)
      if(q1.dist>5000){toast.warning('请在路线 5 公里内选择区间端点');return}
      if(first===null){
        mark(q1.m);live.current.first=q1.m;engine.current.invalidate?.()
        setQuery('');setResults([]);return
      }
      if(Math.abs(q1.m-first)<100){toast.warning('区间长度需达到 100 米');return}
      setRoute({...trip,a:Math.min(q1.m,first),b:Math.max(q1.m,first)})
    }
  }
  live.current.pick=mode===null?null:pick
  async function run(label,fn){
    if(lock.current)return
    lock.current=true;setBusy(label);setStatus('')
    try{await fn()}catch(e){if(alive.current)setStatus(e.message)}
    finally{lock.current=false;if(alive.current)setBusy('')}
  }
  function search(){
    const q=query.trim()
    if(!q||mode===null)return
    run('查找地点',async()=>{
      const coords=q.split(/[,，\s]+/).map(Number)
      const direct=coords.length===2&&coords.every(Number.isFinite)&&Math.abs(coords[0])<=90&&Math.abs(coords[1])<=180
      let rows=localPlaces.filter(x=>x.name.includes(q))
      if(direct)rows=[{lat:coords[0],lng:coords[1],name:q}]
      else if(online&&!rows.length)rows=await api('search',{q})
      if(!alive.current)return
      setResults(rows)
      if(!rows.length)setStatus(online?'未找到地点，请补充城市名称':'离线仅支持福厦沿线站名、坐标与地图点选')
    })
  }
  function planRoute(alt=false){
    run('正在规划',async()=>{
      const [from,to]=ends
      let geo,msg='',paging
      if(alt){
        const r=await api('alternative',{from:toWgs(from),to:toWgs(to)})
        geo=osmGeometry(r)
        if(r.partial)msg='备用路线已就绪，停靠点可能不完整。'
      }else if(online){
        const coord=({lat,lng})=>({lat,lng})
        const r=await api('drive',{from:coord(from),to:coord(to)})
        if(!alive.current)return
        geo=geometry(r.line)
        setBusy('检索沿途停靠点')
        try{
          const path=along(geo)
          const res=await api('stops',{path})
          geo.stops=candidates(geo,res.rows)
          if(res.more?.length)paging={path,page:2,more:res.more}
          if(res.partial)msg='停靠点仅显示部分结果。'+(res.reason==='121'?'腾讯配额不足。':'')
        }catch(e){
          geo.stops=candidates(geo,demo.stops)
          msg=e.message+' · 沿途检索未完成，已尝试匹配内置停靠点。'
        }
      }else{geo=section(from,to);geo.local=true}
      if(!alive.current)return
      const kept=drops.filter(q=>!q.example||geo.snap(q).dist<=15000)
      if(kept.length<drops.length)msg+=' 已移除远离新路线的示例点。'
      setRoute({...plan(geo),ends,drops:kept,paging},msg)
      toast.success('路线已更新 · '+km(geo.length))
    })
  }
  function more(){
    run('继续检索',async()=>{
      const res=await api('stops',trip.paging)
      if(!alive.current)return
      const paging=res.more?.length&&trip.paging.page<10?{...trip.paging,page:trip.paging.page+1,more:res.more}:null
      const stops=candidates(g,[...g.stops,...res.rows])
      setRoute({...trip,g:{...g,stops},paging},res.partial?'停靠点仅显示部分结果。':'')
    })
  }
  const hint=mode===3?(first==null?'选择拥堵区间第一端':'选择拥堵区间另一端'):mode!==null?'搜索或单击地图选择'+roles[mode]:''
  return <Panel className="planner">
    <div className="title"><h2><Route/>路线规划</h2><b>{km(g.length)}</b>
      <Button aria-label="关闭路线规划" icon={<X size={17}/>} onClick={close}/></div>
    <div className="planner-scroll">
      <small>{s.trip?source:'闽江沿线地形'} · {g.g70?'G70 福银高速':g.osm?'OSRM':g===demo||g.local?'福厦走廊示例':mapName+'驾车路线'}</small>
      {edit&&<Button icon={<Route size={16}/>} onClick={()=>location.hash='city'}>同城配送</Button>}
      {edit&&<Segmented aria-label="预设路线" options={['闽江沿线','福州 → 厦门']} value={g.g70?0:g===demo?1:-1} onChange={i=>setRoute(i?plan():null)}/>}
      {!edit&&!busy&&<small>回到起点后可修改路线。查看停靠点不会重置任务。</small>}
      <div className="endpoints">{ends.map((q,i)=><Button key={i} disabled={!edit} aria-pressed={mode===i} onClick={()=>choose(mode===i?null:i)}><i/>{roles[i]}<strong>{q.name}</strong><MapPin size={16}/></Button>)}</div>
      <div className="line actions">{[2,3].map(i=><Button key={i} disabled={!edit||dirty} aria-pressed={mode===i} onClick={()=>choose(mode===i?null:i)} icon={i===2?<Plus size={15}/>:<Route size={16}/>}>{roles[i]}</Button>)}</div>
      {mode!==null&&<motion.div className="finder" initial={{opacity:0,y:-4}} animate={{opacity:1,y:0}}>
        <small>{hint}</small>
        <form onSubmit={e=>{e.preventDefault();search()}}><input autoFocus value={query} aria-label="搜索地点" placeholder="地点或纬度, 经度" onChange={e=>{setQuery(e.target.value);setResults([])}}/><Button disabled={!!busy||!query.trim()} type="primary" onClick={search}>搜索</Button></form>
        {results.map((q,i)=><Button key={i} disabled={!edit} onClick={()=>pick(q)}><strong>{q.name}<small>{q.address}</small></strong></Button>)}
      </motion.div>}
      {(dirty||online)&&<div className="line actions">
        <Button className="online-drive" disabled={!edit} onClick={()=>planRoute()}>{dirty?'确认起终点':online?mapName+'驾车规划':'规划'}</Button>
        {online&&<Button disabled={!edit} onClick={()=>ask(true)}>备用路线</Button>}
        {dirty&&<Button disabled={!edit} onClick={()=>{setEnds(trip.ends);setDirty(false);setStatus('');choose()}}>撤销</Button>}
      </div>}
      {(busy||status)&&<p role="status" className="notice">{busy||status}</p>}
      <div className="line"><b>拥堵区间</b><Button size="small" onClick={()=>focus(g.at((a+b)/2),Math.min(16,Math.max(6,Math.log2(50000000/(b-a)))))}>{km(a)} — {km(b)}</Button></div>
      <b>配送点　{drops.length}</b>
      {drops.map((q,i)=><div key={i} className="line entry"><Button onClick={()=>focus(q)}><strong>{i+1}　{q.name}</strong></Button>
        <Button disabled={!edit||dirty} aria-label={'删除配送点'+(i+1)} icon={<X size={16}/>} onClick={()=>setRoute({...trip,drops:drops.filter((_,j)=>j!==i)})}/></div>)}
      <b>候选停靠点　{g.stops.length}</b>
      <small>按行车里程排列，入口方向与可用性需核实。</small>
      {g.stops.map(q=><Button className="rest" key={q.m} onClick={()=>focus(q)}><strong>{q.name}</strong><small>{km(q.m)}</small></Button>)}
      {!g.stops.length&&<small>未检索到候选点，追不上时在终点会合。</small>}
      {trip.paging&&<Button disabled={!edit||dirty} onClick={more}>继续查询下一页</Button>}
      {online?<><Button onClick={()=>run('读取本机计数',async()=>showUsage(await api('usage')))}>查看本机请求次数</Button>
        {usage&&<small>本次服务启动以来 · 搜索 {usage.search}　驾车 {usage.drive}　停靠点 {usage.stops}　复用 {usage.hits}　拦截 {usage.prevented}。不含底图。</small>}</>:<small>双击「启动地图服务.cmd」可用在线底图与驾车规划。</small>}
    </div>
    <Button type="primary" block disabled={dirty||!!busy} icon={<Check size={16}/>} onClick={close}>完成</Button>
    <Dialog title="使用备用路线" open={consent} close={()=>ask(false)}>
      <div className="conditions"><p>仅用于非商业演示</p><span>本次将起终点坐标交给 OSRM，路线范围交给 Overpass 检索停靠点。请仅使用公开地点。{mapName}底图和搜索保持不变。</span>
        <Button type="primary" onClick={()=>{ask(false);planRoute(true)}}>仅本次使用</Button></div>
    </Dialog>
  </Panel>
}
