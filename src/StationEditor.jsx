import React,{useState} from 'react'
import {motion,AnimatePresence} from 'motion/react'
import {Button,Dialog,bounce,Count} from './controls'
import {Check,MapPin,Warehouse,Move,Plus,RotateCcw,X} from './icons'
import {localPoint} from './trip'
import {api,online,mapName} from './mapSources'
import {fromTencent,hub,sites,rangeLimits,defaultsCity} from './cityNetwork'

const validPair=q=>Array.isArray(q)&&q.length===2&&q.every(Number.isFinite)
const storageKey='airlink.city.stations.v1'
export function loadLayout(){
  try{
    const layout=JSON.parse(localStorage.getItem(storageKey))
    if(Array.isArray(layout?.locations)&&layout.locations.every(q=>typeof q?.name==='string'&&q.name.trim()&&
      validPair(q.xy))&&
      Number.isFinite(layout.range)&&layout.range>=rangeLimits.min&&layout.range<=rangeLimits.max)
      return {...layout,center:validPair(layout.center)?layout.center:hub.xy}
  }catch{/* A local file may have storage disabled. */}
  return {locations:sites,range:defaultsCity.range,center:hub.xy}
}
export function saveLayout(locations,range,center){
  try{localStorage.setItem(storageKey,JSON.stringify({locations,range,center}));return true}
  catch{return false}
}
export function nextName(locations){
  const used=new Set(locations.map(q=>q.name))
  let i=1
  while(used.has('新站'+i))i++
  return '新站'+i
}

function StationForm({locations,index,apply,close,center}){
  const depot=index==='center'
  const site=depot?{xy:center}:locations[index]
  const point=site&&localPoint(site.xy)
  const [name,rename]=useState(site?.name||nextName(locations))
  const [lat,setLat]=useState(point?.lat.toFixed(6)||'')
  const [lng,setLng]=useState(point?.lng.toFixed(6)||'')
  const [error,warn]=useState('')
  const [keyword,type]=useState(''),[results,show]=useState([]),[loading,load]=useState(false)
  async function search(){
    if(!keyword.trim()||loading)return
    load(true);warn('');show([])
    try{
      const rows=await api('search',{q:keyword.trim()})
      if(!rows.length)warn('未找到地点，请加上城市名再搜')
      show(rows)
    }catch(e){warn(e.message)}
    finally{load(false)}
  }
  function choose(row){
    setLat(row.lat.toFixed(6));setLng(row.lng.toFixed(6))
    if(!depot)rename(row.name.slice(0,24))
    type(row.name);show([]);warn('')
  }
  function submit(e){
    e.preventDefault()
    if(!depot&&!name.trim())return warn('请填写站名')
    if(!lat.trim()||!lng.trim()||!(Math.abs(Number(lat))<=85&&Math.abs(Number(lng))<=180))
      return warn('请输入有效的纬度和经度')
    const same=point&&point.lat.toFixed(6)===lat&&point.lng.toFixed(6)===lng
    const xy=same?site.xy:fromTencent({lat:Number(lat),lng:Number(lng)})
    if(depot){apply(locations,{center:xy,focus:true});close();return}
    const next=locations.slice()
    next[index]={name:name.trim(),xy}
    apply(next,{fit:!same})
    close()
  }
  return <form className="station-form" onSubmit={submit} onKeyDown={e=>{
    if(e.key==='Enter'&&!e.nativeEvent.isComposing&&e.target.tagName==='INPUT'){
      e.preventDefault()
      if(e.target.type==='search')search()
      else submit(e)
    }
  }}>
    {online&&<section className="place-search">
      <div><input type="search" autoFocus aria-label="搜索地点" placeholder="输入城市和地点" maxLength={80} value={keyword} onChange={e=>type(e.target.value)}/>
        <Button loading={loading} disabled={!keyword.trim()} onClick={search}>搜索</Button></div>
      {!!results.length&&<ul>{results.map((row,i)=><li key={i}><motion.button type="button" onClick={()=>choose(row)} whileTap={{scale:.94}} transition={bounce}>
        <b>{row.name}</b><small>{row.address}</small>
      </motion.button></li>)}</ul>}
    </section>}
    {!depot&&<label>站名<input autoFocus={!online} aria-label="站名" maxLength={24} value={name} onChange={e=>rename(e.target.value)}/></label>}
    <small>{mapName}地图坐标 · GCJ-02</small>
    <div>
      <label>纬度<input aria-label="纬度" inputMode="decimal" placeholder="26.…" value={lat} onChange={e=>setLat(e.target.value)}/></label>
      <label>经度<input aria-label="经度" inputMode="decimal" placeholder="119.…" value={lng} onChange={e=>setLng(e.target.value)}/></label>
    </div>
    {error&&<small role="alert">{error}</small>}
    <Button type="primary" block icon={<Check size={16}/>} onClick={submit}>{depot?'设置集运中心':'保存驿站'}</Button>
  </form>
}

export function StationEditor({locations,apply,editing,setEditing,undo,locate,center,finish}){
  const [index,select]=useState(null)
  const adding=editing==='add',moving=editing==='center'
  const point=localPoint(center)
  const close=()=>select(null)
  function edit(i){setEditing(null);select(i)}
  return <>
    <div className="hub-editor">
      <Button className="hub-move" aria-pressed={moving} icon={<Warehouse size={18}/>} onClick={()=>setEditing(moving?null:'center')}>
        <span><b>{moving?'点地图设置中心':'集运中心 · 选址'}</b><small>{point.lat.toFixed(5)}, {point.lng.toFixed(5)}</small></span>
      </Button>
      <Button className="hub-coordinate" onClick={()=>edit('center')}>{online?'搜索 / 坐标':'坐标'}</Button>
      <Button aria-label="定位集运中心" icon={<MapPin size={15}/>} onClick={()=>locate(center)}/>
    </div>
    <div className="station-actions">
      <Button className="add-site" aria-pressed={adding} icon={adding?<Check size={16}/>:<Plus size={16}/>}
        onClick={()=>adding?finish():setEditing('add')}>{adding?'完成布点':'新增驿站'}</Button>
      <Button className="by-coordinate" icon={<MapPin size={15}/>} onClick={()=>edit(locations.length)}>输入坐标</Button>
      <Button disabled={!undo} aria-label="撤销上次布站操作" title="撤销" icon={<RotateCcw size={16}/>} onClick={undo}/>
    </div>
    <div className="field site-count">
        <b>我的驿站 · <Count value={locations.length}/></b>
      <span><Button size="small" onClick={()=>apply(sites,{fit:true,center:hub.xy,example:true})}>恢复示例</Button>
        <Button size="small" disabled={!locations.length} onClick={()=>apply([],{mode:'add'})}>清空重布</Button></span>
    </div>
    <motion.div layoutScroll className="site-grid">
      <AnimatePresence initial={false}>
        {locations.map(({xy,name},i)=><motion.div key={i} layout="position" className="site-item" transition={bounce}
          initial={{opacity:0,x:-16,scale:.93}} animate={{opacity:1,x:0,scale:1}} exit={{opacity:0,scale:.84,transition:{duration:.1}}}>
          <Button className="site-move" title={'在地图上移动'+name} aria-pressed={editing===i}
            onClick={()=>setEditing(editing===i?null:i)} icon={<Move size={15}/>}><span>{name}驿站</span></Button>
          <Button size="small" aria-label={'编辑'+name+'驿站'} onClick={()=>edit(i)}>编辑</Button>
          <Button aria-label={'定位'+name+'驿站'} icon={<MapPin size={15}/>} onClick={()=>locate(xy)}/>
          <Button aria-label={'删除'+name+'驿站'} icon={<X size={15}/>} onClick={()=>apply(locations.filter((_,j)=>i!==j))}/>
        </motion.div>)}
      </AnimatePresence>
    </motion.div>
    <Dialog open={index!==null} title={index==='center'?'集运中心选址':index===locations.length?'按坐标新增驿站':'编辑驿站'} close={close}>
      {index!==null&&<StationForm {...{locations,index,apply,close,center}}/>}
    </Dialog>
  </>
}
