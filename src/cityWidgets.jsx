import React from 'react'
import {motion,AnimatePresence} from 'motion/react'
import {MapPin,Plus,X} from './icons'
import {Button,pop,Select} from './controls'
import {roofPads} from './cityEngine'

// The cab points east at zero rotation. Keep the nameplate level while
// turning the body and the three individual roof pads together.
export function TruckGlyph({roof,headingRef}){
  return <svg ref={headingRef} className="truck-body" viewBox="-40 -22 80 44" aria-hidden="true">
    <defs>
      <linearGradient id="truck-box" x2="0" y2="1"><stop stopColor="#b4cbd5"/><stop offset=".18" stopColor="#fff"/><stop offset=".76" stopColor="#f6fbfe"/><stop offset="1" stopColor="#b6cbd3"/></linearGradient>
      <linearGradient id="truck-cab" x2="0" y2="1"><stop stopColor="#00665d"/><stop offset=".35" stopColor="#25cdb0"/><stop offset="1" stopColor="#00786e"/></linearGradient>
    </defs>
    <rect x="-34" y="-14" width="69" height="28" rx="6" fill="#163847"/>
    {[-24,-14,25].map(x=><rect key={x} x={x} y="-17" width="8" height="34" rx="2" fill="#19333d"/>)}
    <rect x="-37" y="-15" width="52" height="30" rx="3" fill="url(#truck-box)" stroke="#446778" strokeWidth="1.3"/>
    <path d="M-33 -11H12M-33 11H12" stroke="#0a9686" strokeWidth="2"/>
    <path d="M-37 -12v6M-37 6v6" stroke="#ff5740" strokeWidth="2.4"/>
    <rect x="16" y="-14" width="21" height="28" rx="5" fill="url(#truck-cab)" stroke="#16404e"/>
    <path d="M27 -12Q35 -10 34 0Q35 10 27 12Q31 0 27 -12M19 -12h6l2 3h-8M19 12h6l2 -3h-8" fill="#16394d"/>
    <path d="M36 -10v5M36 5v5" stroke="#fff0ad" strokeWidth="3.5"/>
    <path d="M26 -14v-5M26 14v5" stroke="#183941" strokeWidth="3" strokeLinecap="round"/>
    {roof.map((d,i)=><g key={i} transform={'translate('+roofPads[i].join(' ')+')'}>
      <circle r="5.9" fill={d?'#007e72':'#b7cbd4'} stroke="#fff"/>
      {d&&<path d="M-3 -3L3 3M-3 3L3 -3" stroke="#fff" strokeWidth="2.2" strokeLinecap="round"/>}
    </g>)}
  </svg>
}

export function JamEditor({s,p,update,draft,edit,busy}){
  const max=s.g.length/1000
  const from=Number(draft?.from),to=Number(draft?.to)
  const valid=draft&&draft.from!==''&&draft.to!==''&&Math.min(from,to)>=0&&Math.max(from,to)<=Math.ceil(max*1000)/1000&&Math.abs(to-from)>=.00999
  const distance=v=>Math.min(s.g.length,Math.round(v*1000))
  function apply(){
    const jam={from:distance(Math.min(from,to)),to:distance(Math.max(from,to)),speed:draft.speed}
    update({jams:[...p.jams,jam]})
    edit(null)
  }
  return <div className="jam-editor">
    <div className="field"><span>拥堵路段</span>
      <Button size="small" className="jam-add" disabled={busy} icon={draft?<X size={15}/>:<Plus size={15}/>} onClick={()=>edit(draft?null:{from:'',to:'',speed:8})}>{draft?'取消':'地图选段'}</Button>
    </div>
    <AnimatePresence initial={false}>
      {draft&&<motion.div className="jam-form" key="edit" initial={{opacity:0,y:-8,scale:.92}} animate={{opacity:1,y:0,scale:1}} exit={{opacity:0,height:0}} transition={pop}>
        <small><MapPin size={14}/> {draft.from===''?'点击路线起点':draft.to===''?'再点路线终点':'已选路段，可修改里程'}，或输入里程（km）</small>
        <div className="jam-fields">
          {['from','to'].map((key,i)=><input key={key} type="number" inputMode="decimal" min={0} max={Math.ceil(max*1000)/1000} step=".01" value={draft[key]} aria-label={i?'终点里程':'起点里程'} placeholder={i?'终点':'起点'} onChange={e=>edit({...draft,[key]:e.target.value})}/>)}
          <Select aria-label="拥堵车速上限" value={draft.speed} options={[5,8,12,18,22].map(value=>({label:value+' km/h',value}))} onChange={speed=>edit({...draft,speed})}/>
        </div>
        <Button block type="primary" className="jam-apply" disabled={!valid||busy} onClick={apply}>{valid?'应用路段限速':'范围 0–'+max.toFixed(3)+' km · 至少 10 m'}</Button>
      </motion.div>}
      {p.jams.map((j,i)=><motion.div className="field jam-item" key={[j.from,j.to,j.speed,i].join('-')} initial={{opacity:0,x:20}} animate={{opacity:1,x:0}} exit={{opacity:0,x:-20}} transition={pop}>
        <span>{(j.from/1000).toFixed(3)} – {(j.to/1000).toFixed(3)} km</span><b>{j.speed} km/h</b>
        <Button size="small" aria-label={'移除拥堵路段 '+(i+1)} icon={<X size={15}/>} onClick={()=>update({jams:p.jams.filter((_,k)=>k!==i)})}/>
      </motion.div>)}
    </AnimatePresence>
  </div>
}
