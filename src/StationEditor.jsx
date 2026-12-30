import React,{useState} from 'react'
import {motion} from 'motion/react'
import {Button,Dialog,bounce,Count,Popover,HighlightRows,SideGroup} from './controls'
import {IconAction} from './iconMotion'
import {AutoHeight} from '@animate-ui/react/primitives/effects/auto-height'
import {Check,MapPin,Warehouse,Plus,RotateCcw,X,LocateFixed,Search,ListRestart} from './icons'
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
      <AutoHeight transition={bounce}>{!!results.length&&<ul>{results.map((row,i)=><li key={i}><motion.button type="button" onClick={()=>choose(row)} whileTap={{scale:.94}} transition={bounce}>
        <b>{row.name}</b><small>{row.address}</small>
      </motion.button></li>)}</ul>}</AutoHeight>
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

function SiteMenu({label,items}){
  return <Popover width={168} menu align="end" content={close=><HighlightRows className="site-menu">
    {items.map(({text,icon:Icon,action,disabled,aria,css})=>
      <IconAction key={text}><motion.button type="button" role="menuitem" disabled={disabled} aria-label={aria}
        className={'option '+(css||'')} whileTap={{scale:.94}} transition={bounce}
        onClick={()=>{close();action()}}>
        <Icon size={16}/>{text}
      </motion.button></IconAction>)}
  </HighlightRows>}>
    <Button className="site-more" aria-label={label} title={label}>
      <span className="site-dots" aria-hidden="true"><i/><i/><i/></span>
    </Button>
  </Popover>
}

export function StationEditor({locations,stations,apply,editing,setEditing,undo,locate,center,finish,open,onToggle}){
  const [index,select]=useState(null)
  const adding=editing==='add',moving=editing==='center'
  const point=localPoint(center)
  const close=()=>select(null)
  function edit(i){setEditing(null);select(i)}
  const tools=<div className="station-tools">
    {undo&&<Button aria-label="撤销上次布站操作" title="撤销" icon={<RotateCcw size={16}/>} onClick={undo}/>}
    <SiteMenu label="布站选项" items={[
      {text:'恢复示例',icon:ListRestart,action:()=>apply(sites,{fit:true,center:hub.xy,example:true})},
      {text:'清空重布',icon:X,disabled:!locations.length,action:()=>apply([],{mode:'add'})}
    ]}/>
  </div>
  return <>
    <SideGroup title="站点布设" className="site-editor" open={open} onToggle={onToggle}
      summary={<span className="site-count"><Count value={locations.length}/> 站</span>} actions={open&&tools}>
      <div className="hub-editor">
        <motion.button type="button" className="hub-move" aria-pressed={moving} whileTap={{scale:.96}} transition={bounce}
          title={point.lat.toFixed(5)+', '+point.lng.toFixed(5)} onClick={()=>setEditing(moving?null:'center')}>
          <Warehouse size={18}/><b>集运中心</b><span>{moving?'选择位置中':'地图选址'}</span>
        </motion.button>
        <SiteMenu label="集运中心选项" items={[
          {text:online?'搜索或输入坐标':'输入坐标',icon:Search,css:'hub-coordinate',action:()=>edit('center')},
          {text:'地图定位',aria:'定位集运中心',icon:LocateFixed,action:()=>locate(center)}
        ]}/>
      </div>
      <div className="site-space" style={{'--stations':stations.length}}><div className="site-window">
        <HighlightRows className="site-grid">
          {stations.map(({id,xy,name},order)=>{
            const label=name+'驿站'
            return <motion.div key={id} className="site-item" layout="position" transition={bounce}>
              <motion.button type="button" className="site-move" title={'在地图上移动'+label} aria-pressed={editing===id}
                whileTap={{scale:.96}} transition={bounce} onClick={()=>setEditing(editing===id?null:id)}>
                <span className="site-number">{String(order+1).padStart(2,'0')}</span><span className="site-name">{label}</span>
                {editing===id&&<small>选择位置中</small>}
              </motion.button>
              <SiteMenu label={label+'选项'} items={[
                {text:'编辑驿站',aria:'编辑'+label,icon:MapPin,action:()=>edit(id)},
                {text:'地图定位',aria:'定位'+label,icon:LocateFixed,action:()=>locate(xy)},
                {text:'删除驿站',aria:'删除'+label,icon:X,action:()=>apply(locations.filter((_,j)=>id!==j))}
              ]}/>
            </motion.div>
          })}
        </HighlightRows>
      </div></div>
      <div className="station-actions">
        <Button className="add-site" aria-pressed={adding} icon={adding?<Check size={17}/>:<Plus size={17}/>}
          onClick={()=>adding?finish():setEditing('add')}>{adding?'完成布点':'新增驿站'}</Button>
        <Button className="by-coordinate" icon={<MapPin size={15}/>} onClick={()=>edit(locations.length)}>{online?'搜索 / 坐标':'输入坐标'}</Button>
      </div>
    </SideGroup>
    <Dialog open={index!==null} title={index==='center'?'集运中心选址':index===locations.length?'按坐标新增驿站':'编辑驿站'} close={close}>
      {index!==null&&<StationForm {...{locations,index,apply,close,center}}/>}
    </Dialog>
  </>
}
