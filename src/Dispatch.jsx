import React,{useState,useEffect} from 'react'
import {Button,Dialog,Segmented,Slider} from './controls'
import {motion,AnimatePresence} from 'motion/react'
import {Wind,ScanLine,MapPin} from './icons'
import {skies,holdReason,causes} from './vision'
import {toast} from 'sonner'
import './dispatch.css'

export function Atmosphere({sky}){
  return <AnimatePresence>{sky!=='clear'&&<motion.div key={sky} aria-hidden="true" className={'atmosphere '+sky} initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} transition={{duration:.6}}/>}</AnimatePresence>
}
export function Readings({v}){
  return <div className="readings">
    <svg viewBox="0 0 300 32" aria-label="模拟俯视影像识别结果">
      <path d="M0 16H300" stroke="#daeefa77" strokeDasharray="6 5"/>
      {v.strip.map(({lane,x,end},i)=><rect key={i} x={300-end*2.5} y={lane*16+4} width={(end-x)*5} height={8} rx="2" fill="#8becdb" stroke="#255556"/>)}
    </svg>
    <div><small>排队长度</small>{(v.length/1000).toFixed(2)} km</div>
    <div><small>双车道密度</small>{v.density} 辆/km</div>
    <div><small>平均车速</small>{v.speed??'—'} km/h</div>
    <div><small>队尾蔓延</small>{v.spread>0?'+':''}{v.spread} m/min</div>
  </div>
}
export function Dispatch({p,s,update,locate}){
  const [dialog,set]=useState('')
  const r=s.report,close=()=>set('')
  useEffect(()=>{
    if(r)toast(r.people!==null?'近距复核 · 疑似伤员 '+r.people+' 人，待核实':causes[r.cause]+' · '+r.advice,{id:'report',duration:4800,description:'模拟定位已回传  '+r.coords.map(n=>n.toFixed(5)).join(', '),action:{label:'查看',onClick:()=>set('report')}})
    else toast.dismiss('report')
  },[r])
  const locked=!['ready','end','drive','detect'].includes(s.phase)
  return <>
    <Button className="glass" icon={<Wind size={17}/>} onClick={()=>set('weather')}>{skies[p.sky].name} · {causes[p.cause]}</Button>
    {(r||s.stats)&&<Button className={'glass report-link '+(r?'sent':'')} icon={<ScanLine size={17}/>} onClick={()=>set('report')}>{r?'巡查报告':'视觉分析'}</Button>}
    <Dialog open={dialog==='weather'} title="天气与事件" close={close}>
      <div className="conditions">
        <b>天气模拟</b>
        <Segmented aria-label="天气模拟" options={Object.entries(skies).map(([value,x])=>({value,label:x.name}))} value={p.sky} onChange={sky=>update({sky})}/>
        <motion.p key={p.sky} initial={{opacity:0,y:4}} animate={{opacity:1,y:0}}>{skies[p.sky].rule} · 仿真策略</motion.p>
        <b>拥堵原因</b>
        {locked?<p>本轮已锁定为{causes[p.cause]}，重置后可修改</p>:<>
          <Segmented aria-label="拥堵原因" options={Object.entries(causes).map(([value,label])=>({value,label}))} value={p.cause} onChange={cause=>update({cause})}/>
          {p.cause==='crash'&&<><label>模拟现场可见人数　{p.people} 人</label><Slider title="模拟现场可见人数" unit="人" min={0} max={6} step={1} value={p.people} onChange={people=>update({people})}/></>}
        </>}
        <small>{holdReason(p)||'达到拥堵阈值后启动巡查，气象条件影响放飞与返航。'}</small>
        <Button type="primary" onClick={close}>完成</Button>
      </div>
    </Dialog>
    <Dialog open={dialog==='report'&&!!(r||s.stats)} title="U-01 · 视觉巡查" close={close}>
      <div className="conditions">
        {r&&<b>{causes[r.cause]}　·　{r.severe?'严重拥堵':r.queued?'拥堵':'已缓解'}</b>}
        {(r||s.stats)&&<Readings v={r||s.stats}/>}
        {r?<><p className="advice">{r.advice}{r.cause==='crash'&&<><br/>{r.people===null?'靠近现场复核中':r.people?'疑似伤员 '+r.people+' 人，待人工核实':'未检出可见人员，仍需人工核实'}</>}</p>
          <span>{r.system}　{r.coords.map(n=>n.toFixed(6)).join(', ')}</span>
          <Button type="primary" icon={<MapPin size={17}/>} onClick={()=>{close();locate()}}>定位到拥堵前端</Button></>:<p>正在前往队首，等待现场复核</p>}
        <small>模拟俯视影像 · 双车道合计 · 对比前一分钟的队尾位置。仅回传至本机，未拨号或对外发送。</small>
      </div>
    </Dialog>
  </>
}
