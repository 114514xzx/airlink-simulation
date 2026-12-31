// Full first-run exercise. Never read the developer's local API keys or
// contact either map provider. Only the local HTML bundle is loaded.
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const {resolve}=require('node:path')
const {pathToFileURL}=require('node:url')
const file=pathToFileURL(resolve('index.html')).href
const origin='http://127.0.0.1:9036'
const desktop={width:1440,height:900}
const layouts=[[320,620],[375,812],[430,932],[768,1024],[844,390],[1024,768],[1366,768],[1440,900]]
const errors=[]
const click=(p,sel)=>p.locator(sel).click()
const done=p=>p.evaluate(()=>localStorage.getItem('airlink.setup.v1'))
const screen=async(p,i)=>{
  await p.locator('.setup[data-step="'+i+'"]').waitFor()
  assert.equal(await p.locator('.setup-progress [aria-current]').count(),1)
  assert.equal(await p.locator('.setup-progress button').count(),i)
  assert.equal(await p.locator('.setup-progress [data-done=false] button').count(),0)
  assert.equal(await p.locator('.city').count(),0)
}
const next=async(p,i)=>{
  await click(p,'.setup-next')
  if(i===4){
    const reduced=await p.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.hasAttribute('data-reduced'))
    if(!reduced)await checkDeparture(p)
    await p.locator('.setup[data-step=done] .prism:enabled').waitFor()
    assert.equal(await p.locator('.setup-art,.scene-toggle,.setup-copy').count(),0)
    const box=await p.locator('.finish-panel').boundingBox()
    assert.ok(Math.abs(box.x+box.width/2-p.viewportSize().width/2)<1)
    assert.ok(Math.abs(box.y+box.height/2-p.viewportSize().height/2)<8)
    assert.equal(await p.locator('.setup-progress button').count(),0)
    await click(p,'.setup-progress li:first-child .setup-dot')
    await p.keyboard.press('Escape')
    assert.equal(await p.locator('.setup').getAttribute('data-step'),'done')
    assert.equal(await p.locator('.city').evaluate(el=>el.inert),true)
    assert.equal(await p.locator('.finish-confetti').count(),reduced?0:1)
    assert.equal(await done(p),'done')
    assert.equal(await p.locator('.setup-back').count(),0)
    await p.locator('.city .van-pin').waitFor()
    const node=await p.locator('.city').elementHandle()
    if(!reduced){
      if(p.url()===file)await shot(p,'celebrate')
      await p.locator('.prism').hover({position:{x:37,y:21}})
      const glint=await p.evaluate(()=>!document.documentElement.hasAttribute('data-no-glint'))
      assert.equal(await p.locator('.prism').evaluate(el=>el.style.getPropertyValue('--spec-x').endsWith('%')),glint)
    }
    await p.locator('.prism').press('Enter')
    if(!reduced){
      await p.locator('.setup[data-launching=true]').waitFor()
      assert.equal(await p.locator('.prism').isDisabled(),true)
      await checkReveal(p)
    }
    await p.locator('.setup').waitFor({state:'detached'})
    assert.ok(await node.evaluate(el=>el.isConnected&&!el.inert&&getComputedStyle(el).transform==='none'))
    await node.dispose()
  }else await screen(p,i)
}
async function checkDeparture(p){
  const flight=await p.locator('.setup[data-step=depart]').evaluate(setup=>{
    const town=setup.querySelector('.setup-town').getAnimations()[0]
    const truck=setup.querySelector('.setup-drive')
    const planes=[...setup.querySelectorAll('.setup-flight')]
    const sample=town.effect.getTiming().delay
    const moving=[truck,...planes].map(el=>el.getAnimations()[0])
    const times=moving.map(a=>a.currentTime)
    for(const a of moving)a.currentTime=sample
    const result={
      locked:setup.querySelector('.setup-copy').inert&&!setup.querySelector('.setup-progress button,.setup-back'),
      hidden:!setup.querySelector('.finish-panel,.finish-confetti'),
      departed:planes.filter(el=>el.getBoundingClientRect().bottom<0).length,
      offRoad:truck.getBoundingClientRect().left>innerWidth
    }
    moving.forEach((a,i)=>{a.currentTime=times[i]})
    return result
  })
  assert.deepEqual(flight,{locked:true,hidden:true,departed:3,offRoad:true})
}
async function checkReveal(p){
  const samples=await p.locator('.setup').evaluate(el=>{
    const city=document.querySelector('.city'),button=el.querySelector('.prism-hit')
    const reveal=el.getAnimations().find(a=>a.effect.getKeyframes().some(k=>k.clipPath))
    const {delay,duration}=reveal.effect.getTiming()
    const panel=city.querySelector('aside'),mist=document.querySelector('.reveal-mist')
    const settle=panel.getAnimations().find(a=>a.effect.getKeyframes().some(k=>k.scale==='1.36'))
    const animations=[reveal,settle,...button.getAnimations(),...mist.getAnimations()]
    animations.forEach(a=>a.pause())
    const context=document.createElement('canvas').getContext('2d')
    function sample(progress){
      for(const a of animations)a.currentTime=delay+duration*progress
      const rect=button.getBoundingClientRect()
      const x=rect.left+rect.width/2,y=rect.top+rect.height/2
      const mask=new Path2D(getComputedStyle(el).clipPath.split('"')[1])
      const covered=(x,y)=>context.isPointInPath(mask,x,y,'evenodd')
      return {
        center:covered(x,y),
        edges:[covered(rect.left,y),covered(rect.right,y),covered(x,rect.top),covered(x,rect.bottom)],
        corners:[[1,1],[innerWidth-1,1],[1,innerHeight-1],[innerWidth-1,innerHeight-1]].map(([a,b])=>covered(a,b)),
        panelScale:Number(getComputedStyle(panel).scale),panelOpacity:Number(getComputedStyle(panel).opacity),
        tint:Number(getComputedStyle(mist).opacity),
        still:getComputedStyle(city).transform==='none'&&getComputedStyle(city).opacity==='1'&&getComputedStyle(el).opacity==='1'
      }
    }
    const states=[0,.045,.23,.53,.997].map(sample)
    for(const a of animations){a.currentTime=delay+duration*.1;a.play()}
    return states
  })
  const [held,rim,open,settling,end]=samples
  assert.ok(samples.every(s=>s.still),'dashboard must stay fixed and opaque')
  assert.ok(held.center&&rim.center&&rim.edges.every(v=>!v),'reveal starts around the entire button rim')
  assert.ok(!open.center&&open.corners.every(Boolean),'center clears while corners still show setup')
  assert.ok(rim.tint>.9&&open.panelOpacity===0&&settling.tint===0,'reveal map before controls')
  assert.ok(settling.panelScale>1&&settling.panelOpacity===1&&end.panelScale===1,'controls settle together')
  assert.ok(end.corners.every(v=>!v),'the opening reaches all four corners')
}
async function shot(p,name){
  await p.mouse.move(4,4)
  await p.waitForTimeout(750)
  await p.screenshot({path:'qa/oobe-'+name+'.png'})
}
async function sizes(p,step){
  for(const [width,height] of layouts){
    await p.setViewportSize({width,height})
    await p.waitForTimeout(80)
    const v=await p.evaluate(()=>{
      const shell=document.querySelector('.setup'),button=shell.querySelector('.setup-next')
      const clipped=[...shell.querySelectorAll('button,input,.setup-pane,.setup-head,.setup-progress,.setup-row')].filter(el=>{
        const r=el.getBoundingClientRect()
        return r.left<-.5||r.right>shell.clientWidth+1
      })
      return {clipped:clipped.map(e=>e.className),x:shell.scrollWidth-shell.clientWidth,bottom:button.getBoundingClientRect().bottom}
    })
    assert.deepEqual(v.clipped,[],width+'px step '+step+' '+JSON.stringify(v))
    assert.equal(v.x,0)
    if(height>=620)assert.ok(v.bottom<=height,width+'px button visible '+v.bottom)
  }
}
async function page(browser,options={}){
  const p=await browser.newPage({viewport:desktop,...options})
  p.setDefaultTimeout(8000)
  p.on('pageerror',e=>errors.push(e.message))
  return p
}
async function offline(browser){
  const p=await page(browser,{offline:true})
  await p.goto(file)
  await screen(p,0)
  assert.equal(await done(p),null)
  await shot(p,'start')
  await sizes(p,0)
  await p.setViewportSize({width:375,height:812})
  await shot(p,'phone')
  await p.setViewportSize(desktop)
  await click(p,'.scene-toggle')
  assert.equal(await p.locator('.setup-copter').first().evaluate(e=>getComputedStyle(e).animationPlayState),'paused')
  await click(p,'.scene-toggle')
  await p.locator('h1').press('Enter')
  await screen(p,1)
  assert.equal(await p.locator('.credential').count(),0)
  await sizes(p,1)
  await p.keyboard.press('Escape')
  await screen(p,0)
  await next(p,1)
  await next(p,2)
  await sizes(p,2)
  await shot(p,'appearance')
  await p.locator('.prefs-blur input').press('End')
  await click(p,'#follow-glint')
  assert.match(await p.locator('.setup-preview').evaluate(e=>getComputedStyle(e).backdropFilter),/44px/)
  assert.equal(await p.evaluate(()=>localStorage.getItem('airlink.appearance.v1')),null)
  await next(p,3)
  await sizes(p,3)
  await click(p,'.setup-places button:last-child')
  await shot(p,'finish')
  await p.getByRole('button',{name:'返回外观'}).press('Enter')
  await screen(p,2)
  assert.equal(await p.locator('.setup-title').evaluate(el=>el===document.activeElement),true)
  assert.equal(await p.locator('.prefs-blur input').inputValue(),'44')
  await next(p,3)
  assert.equal(await p.locator('.setup-places button:last-child').getAttribute('aria-pressed'),'true')
  await next(p,4)
  await p.locator('#tab-plan[aria-selected=true]').waitFor()
  assert.equal(await done(p),'done')
  const prefs=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('airlink.appearance.v1')))
  assert.deepEqual(await prefs(),{blur:44,glint:false,reduce:false})
  await p.reload()
  await p.locator('.settings-open').waitFor()
  assert.equal(await p.locator('.setup').count(),0)
  await click(p,'.settings-open')
  await click(p,'.prefs-dock [aria-label="外观与动效"]')
  await click(p,'.replay-row button')
  await screen(p,0)
  await next(p,1)
  await next(p,2)
  await click(p,'#reduce-motion')
  assert.equal(await p.locator('.setup-copter').first().evaluate(e=>getComputedStyle(e).animationName),'none')
  await click(p,'.setup-back')
  await click(p,'.setup-back')
  await click(p,'.setup-skip')
  await p.locator('.city').waitFor()
  assert.deepEqual(await prefs(),{blur:44,glint:false,reduce:false})
  assert.equal(await p.evaluate(()=>document.documentElement.hasAttribute('data-reduced')),false)
  await p.close()
  console.log('Offline, keyboard, pause, appearance, entry choice, skip, re-open and sizes passed')
}
async function service(browser,{reducedMotion='no-preference'}={}){
  const p=await page(browser,{reducedMotion})
  const state={provider:'tencent',revision:7,tencent:{jsKey:true,secret:true,webKey:false},amap:{jsKey:false,webKey:false,secret:false}}
  const calls=[],saves=[]
  await p.route('**/*',r=>{
    const url=r.request().url()
    if(url===origin+'/')return r.fulfill({path:resolve('index.html')})
    calls.push(url)
    if(url===origin+'/api/settings')return r.fulfill({json:state})
    if(url===origin+'/api/settings/save'){
      const patch=r.request().postDataJSON()
      saves.push(patch)
      if(saves.length===1)return r.fulfill({json:{error:'模拟保存失败'}})
      state.provider=patch.provider
      state.revision++
      return r.fulfill({json:state})
    }
    if(url===origin+'/api/map')return r.fulfill({json:{provider:state.provider,key:''}})
    errors.push('Unexpected map request')
    return r.abort()
  })
  return {p,calls,saves}
}
async function maps(browser){
  const {p,calls,saves}=await service(browser)
  await p.goto(origin)
  await next(p,1)
  await p.locator('.credential').first().waitFor()
  assert.match(await p.locator('.setup-sources [aria-pressed=true]').innerText(),/腾讯/)
  assert.ok(await p.locator('.credential input').evaluateAll(fields=>fields.every(f=>!f.value)))
  assert.equal(await p.locator('.credential.saved').count(),2)
  await shot(p,'maps')
  await sizes(p,1)
  await p.locator('#map-webKey').fill('discard-this')
  await click(p,'.setup-sources button:last-child')
  await click(p,'.setup-next')
  await p.locator('[role=alert]').waitFor()
  assert.equal(await p.evaluate(()=>document.activeElement.id),'map-jsKey')
  assert.equal(await p.locator('#map-jsKey').getAttribute('aria-invalid'),'true')
  await p.locator('#map-jsKey').fill('invalid!')
  await click(p,'.setup-next')
  await screen(p,1)
  const values={jsKey:'fixture-js',webKey:'fixture-web',secret:'fixture-secret'}
  for(const [id,v] of Object.entries(values))await p.locator('#map-'+id).fill(v)
  await next(p,2)
  await next(p,3)
  await click(p,'.setup-progress li:nth-child(2) button span:last-child')
  await screen(p,1)
  for(const [id,v] of Object.entries(values))assert.equal(await p.locator('#map-'+id).inputValue(),v)
  await next(p,2)
  await next(p,3)
  assert.deepEqual(calls,[origin+'/api/settings'])
  await click(p,'.setup-next')
  await screen(p,1)
  assert.match(await p.locator('[role=alert]').innerText(),/模拟保存失败/)
  assert.equal(await p.locator('.finish-confetti,.prism,.city').count(),0)
  assert.equal(await p.locator('#map-secret').inputValue(),values.secret)
  assert.equal(await done(p),null)
  await next(p,2)
  await next(p,3)
  await next(p,4)
  assert.deepEqual(saves,[1,2].map(()=>({provider:'amap',revision:7,amap:values})))
  assert.equal(calls.at(-1),origin+'/api/map')
  assert.doesNotMatch(await p.evaluate(()=>JSON.stringify(localStorage)),/fixture-|discard-this/)
  await p.close()
  console.log('Masked existing keys, both providers, validation, deferred save, retry and SDK ordering passed')
}
async function localPreference(browser){
  const {p,calls,saves}=await service(browser,{reducedMotion:'reduce'})
  const layout={locations:[{name:'自定',xy:[1215,936]}],range:1250,center:[1480,1022]}
  await p.addInitScript(layout=>localStorage.setItem('airlink.city.stations.v1',JSON.stringify(layout)),layout)
  await p.goto(origin)
  await screen(p,0)
  assert.equal(await p.locator('.scene-toggle').count(),0)
  await next(p,1)
  await click(p,'.setup-sources button:first-child')
  await next(p,2)
  await next(p,3)
  assert.equal(await p.locator('.setup-places button:first-child').isDisabled(),true)
  await next(p,4)
  assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('airlink.city.stations.v1'))),layout)
  await p.reload()
  await p.locator('.city .geo.leaflet-container').waitFor()
  assert.deepEqual(calls,[origin+'/api/settings'])
  await click(p,'.settings-open')
  await click(p,'.save-config')
  await p.waitForFunction(()=>localStorage.getItem('airlink.offline.v1')==='0')
  await p.locator('.trip-source:has-text("底图不可用")').waitFor()
  assert.equal(calls.at(-1),origin+'/api/map')
  assert.equal(saves.length,0)
  await p.close()
  console.log('Saved site layout, reduced motion, offline persistence and online recovery passed')
}
async function noStorage(browser){
  const p=await page(browser,{offline:true,hasTouch:true,viewport:{width:320,height:620}})
  await p.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw Error('blocked')}}))
  await p.goto(file)
  await screen(p,0)
  await next(p,1)
  const back=p.getByRole('button',{name:'返回欢迎'})
  const {width,height}=await back.boundingBox()
  assert.ok(width>=44&&height>=44)
  await back.locator('.setup-dot').tap()
  await screen(p,0)
  await click(p,'.setup-skip')
  await p.locator('.city .van-pin').waitFor()
  await p.reload()
  await screen(p,0)
  await p.close()
  console.log('Blocked local storage still allows entering the simulation')
}
;(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,ignoreDefaultArgs:['--hide-scrollbars']})
  try{
    await offline(browser)
    await maps(browser)
    await localPreference(browser)
    await noStorage(browser)
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
