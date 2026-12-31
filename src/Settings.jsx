import React,{useEffect,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {AnimatePresence,motion} from 'motion/react'
import {AutoHeight} from '@animate-ui/react/primitives/effects/auto-height'
import {IconAction} from './iconMotion'
import {Button,Slider,Switch,bounce,pop,Count,HighlightRows,BusyText} from './controls'
import {Map,MapPin,Navigation,Palette,Info,Search,X,Check,ChevronRight,KeyRound,Eye,EyeOff,ArrowUpRight,ShieldCheck,UserRound,Link,BookOpen,RotateCcw,Settings as Gear,LoaderCircle} from './icons'
import {api,localService,online,mapName,setOfflineMap} from './mapSources'
import {useLook,standardLook,changeLook,markSettings,markSetup} from './uiPreferences'
import avatar from '../assets/developer-avatar.jpg'
import './settings.css'

const pages=[
  {id:'map',title:'地图服务',icon:Map,words:'地图来源 腾讯 高德 搜索 路线 Key 密钥 API 腾讯位置服务 安全密钥 Web 服务'},
  {id:'look',title:'外观与动效',icon:Palette,words:'玻璃 模糊 高光 弹性 动画 减弱动态效果 首次设置 开箱 引导 OOBE'},
  {id:'about',title:'关于',icon:Info,words:'翼路智联 Airlink 开发者 114514xzx GitHub 链接 项目 反馈'}
]
export const sources={
  tencent:{title:'腾讯地图',icon:MapPin,url:'https://lbs.qq.com/dev/console/application/mine',fields:[
    ['jsKey','地图 Key','底图与 Web 服务共用时，只需填这一项'],
    ['webKey','WebService Key','使用独立的 Web 服务 Key 时填写'],
    ['secret','签名密钥 SK','开启签名校验时填写']
  ]},
  amap:{title:'高德地图',icon:Navigation,url:'https://console.amap.com/dev/key/app',fields:[
    ['jsKey','Web 端 JS API Key','加载地图与交互图层'],
    ['webKey','Web 服务 Key','地点搜索、驾车规划与停靠点'],
    ['secret','JS API 安全密钥','与 Web 端 Key 配对的安全密钥']
  ]}
}
const project='https://github.com/114514xzx/airlink-simulation'

function Dock({page,choose}){
  const [hover,setHover]=useState(false),[focus,setFocus]=useState(false)
  const expanded=hover||focus
  return <motion.nav aria-label="设置分类" className="prefs-dock" data-expanded={expanded}
    onPointerEnter={e=>{if(e.pointerType!=='touch')setHover(true)}} onPointerLeave={()=>setHover(false)}
    onFocus={e=>setFocus(e.target.matches(':focus-visible'))} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocus(false)}}
    initial={false} animate={{width:expanded?166:60}} transition={pop}>
    {pages.map(({id,title,icon:Icon})=><IconAction key={id}><motion.button aria-label={title} aria-current={id===page?'page':undefined}
      onClick={()=>choose(id)} whileTap={{scale:.88}} whileHover={{x:2}} transition={bounce}>
      {id===page&&<motion.i layoutId="prefs-page" transition={pop}/>}
      <Icon size={19} animate={id===page?{rotate:[-12,7,0],scale:[.9,1.16,1]}:{rotate:0,scale:1}}/>
      <motion.span initial={false} animate={{opacity:expanded?1:0,x:expanded?0:-8}} transition={{duration:.13}}>{title}</motion.span>
    </motion.button></IconAction>)}
  </motion.nav>
}

export function Credentials({provider,stored,draft,edit,keepSaved=false,invalid}){
  const [reveal,setReveal]=useState(null)
  return <div className="prefs-group key-fields">
    {sources[provider].fields.map(([id,title,hint])=>{
      const filled=stored?.[id],value=draft[id],visible=reveal===id
      const placeholder=value===''&&filled?'保存后清除':filled?'已配置 · 留空保留':'输入'+title
      return <div key={id} className="prefs-row">
        <label htmlFor={'map-'+id}><b>{title}</b><small id={'hint-'+id}>{hint}</small></label>
        <div className={'credential'+(filled&&value===undefined?' saved':'')}>
          <input id={'map-'+id} aria-label={title} aria-invalid={invalid===id||undefined}
            aria-describedby={'hint-'+id+(invalid===id?' setup-error':'')} type={visible?'text':'password'} autoComplete="new-password" spellCheck={false}
            maxLength={160} placeholder={placeholder} value={value||''}
            onChange={e=>edit(id,e.target.value.trim()||undefined)}/>
          {!!value&&<IconAction><button type="button" aria-label={(visible?'隐藏':'显示')+title} onClick={()=>setReveal(visible?null:id)}>
            {visible?<EyeOff size={16}/>:<Eye size={16}/>}</button></IconAction>}
          {((filled&&!keepSaved)||value)&&<IconAction><button type="button" title={value!==undefined?'撤销修改':'清除配置'} aria-label={(value!==undefined?'撤销修改':'清除')+title}
            onClick={()=>{edit(id,value!==undefined?undefined:'');setReveal(null)}}>
            {value!==undefined?<RotateCcw size={15}/>:<X size={15}/>}</button></IconAction>}
        </div>
      </div>
    })}
  </div>
}

function MapSettings({config,provider,select,drafts,edit,save,saving,error,dirty}){
  const source=sources[provider]
  return <div className="prefs-maps">
    <div className="prefs-heading"><h3>地图来源</h3></div>
    <div className="provider-options" role="group" aria-label="地图来源">
      {Object.entries(sources).map(([id,{title,icon:Icon}])=>
        <IconAction key={id}><motion.button type="button" className={'provider-option '+id} aria-label={title} aria-pressed={provider===id}
          whileTap={{scale:.935}} whileHover={{y:-2}} transition={bounce} onClick={()=>select(id)}>
          {provider===id&&<motion.i className="provider-ring" layoutId="selected-map" transition={pop}/>}
          <span className="provider-icon"><Icon size={24} fill="currentColor" strokeWidth={1.5}/></span>
          <span className="provider-name"><b>{title}</b><small>{online&&config?.provider===id?'当前使用':config?.[id].jsKey?'已配置':'未配置'}</small></span>
          <span className="provider-check">{provider===id&&<Check size={14} initial={{scale:.3}} animate={{scale:1}} transition={bounce}/>}</span>
        </motion.button></IconAction>)}
    </div>
    <div className="prefs-heading"><h3><KeyRound size={17}/>{source.title}密钥</h3>
      <a href={source.url} target="_blank" rel="noreferrer">前往控制台 <ArrowUpRight size={15}/></a></div>
    {config?<motion.div key={provider} initial={{opacity:.6,y:6}} animate={{opacity:1,y:0}} transition={bounce}>
      <Credentials {...{provider,stored:config[provider],draft:drafts[provider],edit}}/>
    </motion.div>:<div className="prefs-group prefs-unavailable">{error||(!online?'双击项目中的「启动地图服务.cmd」，即可配置密钥和切换地图。':<BusyText>正在读取本机配置…</BusyText>)}</div>}
    <div className="prefs-actions">
      <small role="status" className={error?'prefs-error':''}>{config&&error?error:config&&!online?'正在使用离线街道。保存后启用在线地图。':dirty?'保存后重新加载仿真，保留中心和站址。':
        config&&<span className="prefs-note"><ShieldCheck size={16}/>密钥仅保存在本机，已保存的值不会回显。</span>}</small>
      <Button type="primary" className="save-config" disabled={!config||(online&&!dirty)||saving} loading={saving} icon={<Check size={16}/>} onClick={save}>保存并重载</Button>
    </div>
  </div>
}

export function Appearance({update=changeLook}){
  const look=useLook()
  return <>
    <div className="prefs-heading"><h3>玻璃效果</h3><Button size="small" icon={<RotateCcw size={14}/>} onClick={()=>update(standardLook)}>恢复默认</Button></div>
    <div className="prefs-group">
      <div className="prefs-row"><label><b>背景模糊</b></label>
        <div className="prefs-blur"><Slider min={10} max={44} step={1} title="背景模糊" unit="px" value={look.blur} onChange={blur=>update({blur})}/><b><Count value={look.blur}/> px</b></div>
      </div>
      <div className="prefs-row"><label htmlFor="follow-glint"><b>跟随高光</b></label>
        <Switch id="follow-glint" aria-label="跟随高光" checked={look.glint} onChange={glint=>update({glint})}/></div>
    </div>
    <div className="prefs-heading"><h3>界面动画</h3></div>
    <div className="prefs-group"><div className="prefs-row"><label htmlFor="reduce-motion"><b>减弱动态效果</b><small>保留车辆和无人机的运动</small></label>
      <Switch id="reduce-motion" aria-label="减弱动态效果" checked={look.reduce} onChange={reduce=>update({reduce})}/></div></div>
  </>
}
function About(){
  return <div className="prefs-about">
    <div className="product">
      <motion.div className="app-mark" initial={{scale:.6,rotate:-14}} animate={{scale:1,rotate:0}} whileHover={{scale:1.08,rotate:5}} transition={bounce}>
        <svg viewBox="0 0 48 40" aria-hidden="true"><path fill="white" d="M1 29 18 4h11L12 29zM14 35 35 4h11L25 35z"/><path fill="#b3ffea" d="M30 35 45 13l2 12-7 10z"/></svg>
      </motion.div>
      <h2>翼路智联 <span>Airlink</span></h2>
      <p>车机协同仿真平台</p>
    </div>
    <motion.a className="prefs-group developer-card" href="https://github.com/114514xzx" target="_blank" rel="noreferrer"
      aria-label="开发者 114514xzx 的 GitHub 主页" initial="rest" animate="rest" whileHover="hover" whileFocus="hover"
      variants={{rest:{y:0},hover:{y:-2}}} whileTap={{scale:.975}} transition={bounce}>
      <motion.img src={avatar} alt="114514xzx 的头像" width={64} height={64}
        variants={{rest:{scale:1,rotate:0},hover:{scale:1.09,rotate:-5}}} transition={bounce}/>
      <span className="developer-name"><strong>114514xzx</strong><small><UserRound size={14}/>开发者</small></span>
      <span className="developer-link">GitHub 主页<ArrowUpRight size={17}
        variants={{rest:{x:0,y:0},hover:{x:2,y:-2}}} transition={bounce}/></span>
    </motion.a>
    <div className="prefs-group"><HighlightRows className="about-links">
      {[[Link,'项目主页','GitHub',project],[BookOpen,'使用说明','README',project+'#readme'],[Info,'问题反馈','Issues',project+'/issues']].map(([Icon,label,name,url])=>
        <IconAction key={label}><motion.a className="prefs-row" href={url} rel="noreferrer" target="_blank" whileTap={{scale:.985}} transition={bounce}>
          <b><Icon size={17}/>{label}</b><span>{name}<ArrowUpRight size={16}/></span>
        </motion.a></IconAction>)}
    </HighlightRows></div>
  </div>
}

const hasChanges=patch=>Object.values(patch).some(group=>Object.values(group).some(v=>v!==undefined))
export function useMapForm(){
  const [config,configure]=useState(null),[provider,setProvider]=useState(mapName==='高德'?'amap':'tencent')
  const [error,warn]=useState('')
  const [drafts,write]=useState({amap:{},tencent:{}})
  const dirty=!!config&&(provider!==config.provider||hasChanges(drafts))
  useEffect(()=>{
    let active=true
    if(localService)api('settings').then(result=>{
      if(active){configure(result);setProvider(result.provider)}
    }).catch(e=>{if(active)warn(e.message)})
    return ()=>{active=false}
  },[])
  function select(id){warn('');setProvider(id)}
  function edit(field,value){
    warn('')
    write(prev=>({...prev,[provider]:{...prev[provider],[field]:value}}))
  }
  // During setup only the chosen provider is committed. Trying another
  // provider and then going back must leave its stored keys alone.
  async function commit(selectedOnly=false){
    const patch=selectedOnly?{[provider]:drafts[provider]}:drafts
    if(config.provider!==provider||hasChanges(patch))
      await api('settings/save',{...patch,provider,revision:config.revision})
    else if(!config[provider].jsKey)throw Error('请填写所选地图的浏览器 Key')
    setOfflineMap(false)
  }
  return {config,provider,error,warn,drafts,dirty,select,edit,commit}
}

function SettingsWindow({close}){
  const dialog=useRef(),body=useRef(),input=useRef()
  const [page,setPage]=useState('map'),[query,setQuery]=useState('')
  const form=useMapForm()
  const {warn,dirty}=form
  const [saving,setSaving]=useState(false),[confirm,ask]=useState(false)
  const results=pages.filter(p=>(p.title+p.words).toLowerCase().includes(query.toLowerCase().trim()))
  const current=pages.find(p=>p.id===page)
  useLayoutEffect(()=>{
    const node=dialog.current,prior=document.activeElement
    markSettings(true);node.showModal()
    return ()=>{markSettings(false);node.close();prior?.focus?.({preventScroll:true})}
  },[])
  function choose(id){
    setPage(id);setQuery('');ask(false)
    body.current.scrollTop=0
  }
  function leave(){
    if(saving)return
    if(query){setQuery('');return}
    if(dirty&&!confirm){ask(true);return}
    close()
  }
  function select(id){ask(false);form.select(id)}
  function edit(field,value){ask(false);form.edit(field,value)}
  async function save(){
    if(saving)return
    warn('');setSaving(true)
    try{
      await form.commit()
      location.reload()
    }catch(e){warn(e.message);setSaving(false)}
  }
  return <motion.dialog className="prefs-dialog" aria-label="设置" ref={dialog}
    onClick={e=>{if(e.target===e.currentTarget)leave()}}
    onCancel={e=>{e.preventDefault();leave()}}
    onKeyDown={e=>{if((e.ctrlKey||e.metaKey)&&e.key==='k'){e.preventDefault();input.current.focus()}}}
    initial={{y:16,scale:.94}} animate={{y:0,scale:1}} exit={{y:10,scale:.97,opacity:0,transition:{duration:.16}}} transition={pop}>
    <Dock {...{page,choose}}/>
    <div className="prefs-sheet">
      <div className="prefs-top">
        <div className="prefs-crumb"><Gear size={18}/>设置<ChevronRight size={15}/><b>{current.title}</b></div>
        <IconAction><div className="prefs-search">
          <Search size={16}/><input ref={input} type="text" aria-label="搜索设置" placeholder="搜索设置" value={query} onChange={e=>setQuery(e.target.value)}
            onKeyDown={e=>{if(e.key==='Enter'&&results.length)choose(results[0].id)}}/>
          {query&&<button aria-label="清除搜索" onClick={()=>setQuery('')}><X size={14}/></button>}
          {query.trim()&&<motion.div className="prefs-results" initial={{y:-4,scale:.96}} animate={{y:0,scale:1}} transition={bounce}>
            <AutoHeight transition={pop}><HighlightRows>
              {results.map(({title,id,icon:Icon})=><IconAction key={id}><button onClick={()=>choose(id)}><Icon size={16}/>{title}<ChevronRight size={15}/></button></IconAction>)}
            </HighlightRows>
            {!results.length&&<small>未找到相关设置</small>}</AutoHeight>
          </motion.div>}
        </div></IconAction>
        <Button className="prefs-close" aria-label="关闭设置" icon={<X size={17}/>} onClick={leave}/>
      </div>
      <div className="prefs-body" ref={body}>
        <motion.div key={page} initial={{y:10,opacity:.58}} animate={{y:0,opacity:1}} transition={bounce}>
          {page==='map'?<MapSettings {...form} {...{select,edit,save,saving}}/>:page==='look'?<>
            <Appearance/>
            <div className="prefs-row replay-row">
              <label><b>首次设置</b><small>{dirty?'请先保存或撤销地图更改':'重新加载会结束当前仿真，保留站点和偏好。'}</small></label>
              <Button disabled={dirty||saving} icon={<RotateCcw size={16}/>} onClick={()=>{markSetup(false);location.reload()}}>重新打开引导</Button>
            </div>
          </>:<About/>}
        </motion.div>
      </div>
      {confirm&&<motion.div role="alert" className="prefs-confirm" initial={{y:20}} animate={{y:0}} transition={bounce}>
        <b>放弃未保存的地图设置？</b><Button onClick={()=>ask(false)}>继续编辑</Button><Button onClick={close}>放弃更改</Button>
      </motion.div>}
    </div>
  </motion.dialog>
}

export default function Settings({visible,close}){
  return createPortal(<AnimatePresence>{visible&&<SettingsWindow close={close}/>}</AnimatePresence>,document.body)
}
