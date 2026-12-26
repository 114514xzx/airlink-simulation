// Observe the rendered truck and queue pins, without exposing app state.
const {chromium}=require('playwright-core')
const {serve}=require('./tencent.cjs')
const assert=require('node:assert/strict')
;(async()=>{
 const http=serve(0),sdk=process.argv.includes('--sdk')
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const page=await browser.newPage({viewport:{width:1366,height:800}})
  const errors=[],calls=[],url='http://127.0.0.1:'+http.address().port
  page.on('pageerror',e=>errors.push(e.name))
  await page.route(url+'/api/**',route=>{
    const type=route.request().url().split('/').pop()
    if(type==='map'&&sdk)return route.continue()
    if(type!=='map')calls.push(type)
    return route.fulfill({json:{error:'离线测试'}})
  })
  await page.addInitScript(()=>{
    const ctx=CanvasRenderingContext2D.prototype
    const {clearRect,arc,drawImage,moveTo,lineTo,stroke,fillText}=ctx
    let pins=[],units=[],start,end,span
    ctx.fillText=function(label,...args){
      if(label==='U-02 · 降落中'&&this.canvas.matches('.world>canvas'))window.frameData.landing=true
      return fillText.call(this,label,...args)
    }
    ctx.moveTo=function(x,y){start={x,y};return moveTo.call(this,x,y)}
    ctx.lineTo=function(x,y){end={x,y};return lineTo.call(this,x,y)}
    ctx.stroke=function(...args){
      if(this.lineWidth===6&&start&&end&&this.canvas.matches('.world>canvas'))span=Math.hypot(start.x-end.x,start.y-end.y)
      return stroke.apply(this,args)
    }
    ctx.clearRect=function(...args){
      if(this.canvas.matches('.world>canvas')){pins=[];units=[]}
      return clearRect.apply(this,args)
    }
    ctx.arc=function(x,y,r,...args){
      if(r===5&&this.canvas.matches('.world>canvas'))pins.push({x,y})
      return arc.call(this,x,y,r,...args)
    }
    ctx.drawImage=function(img,...args){
      if(this.canvas.matches('.world>canvas')){
        const [left,top,width,height]=args
        units.push({x:left+width/2,y:top+height/2,width})
        window.frameData={...units[0],units,pins,span}
      }
      return drawImage.call(this,img,...args)
    }
  })
  page.setDefaultTimeout(20000)
  await page.goto(url+'/#route')
  await page.locator(sdk?'.shell.tencent':'.geo.leaflet-container').waitFor()
  await page.waitForTimeout(900)
  const click=q=>page.locator(q).first().click()
  const shot=async name=>{
    const data=await page.evaluate(()=>({...window.frameData,w:document.querySelector('.usable').clientWidth,h:document.querySelector('.usable').clientHeight}))
    console.log(name,Math.round(data.x),Math.round(data.y),'queue span',Math.round(data.span))
    await page.screenshot({path:'qa/'+(sdk?'':'offline-')+'follow-'+name+'.png'})
    return data
  }
  const checkFocus=d=>{
    assert.ok(Math.abs(d.x/d.w-.46)<.1&&Math.abs(d.y/d.h-.51)<.13,'truck near centre')
  }
  if(process.argv.includes('--recovery')){
    await click('[aria-label="仿真倍速"]')
    await page.getByText('2×',{exact:true}).click()
    await click('.play')
    await page.waitForFunction(()=>['U-02','U-03'].every(id=>[...document.querySelectorAll('.vehicle')].some(el=>el.textContent.includes(id)&&el.textContent.includes('追车中'))),null,{timeout:35000})
    const wide=await shot('return')
    assert.ok(wide.units.length>=3)
    await page.waitForFunction(()=>window.frameData?.landing&&window.frameData.units[1].width<60)
    await page.evaluate(()=>document.querySelector('.play').click())
    const near=await shot('landing')
    assert.ok(near.span>wide.span*2&&near.width>wide.width)
    assert.ok(near.units.length>=2&&near.units[1].y<near.y)
    for(const f of [wide,near])for(const pt of f.units)
      assert.ok(pt.x>40&&pt.x<f.w-45&&pt.y>130&&pt.y<f.h-12,'all aircraft in view')
    await click('.play')
    await page.locator('.vehicle:has-text("U-02"):has-text("已回收")').waitFor()
    assert.deepEqual(calls,[]);assert.deepEqual(errors,[])
    console.log('OK: frame fleet, focus approach, descend and recover')
    return
  }
  await click('.play')
  await page.locator('.follow-truck[aria-pressed=true]').waitFor()
  await page.waitForTimeout(1600)
  const cruise=await shot('cruise')
  checkFocus(cruise)
  await click('[aria-label="放大地图"]')
  await page.locator('.follow-truck[aria-pressed=false]').waitFor()
  await page.waitForTimeout(400)
  await click('.follow-truck')
  await page.waitForTimeout(600)
  checkFocus(await page.evaluate(()=>({...window.frameData,w:document.querySelector('.usable').clientWidth,h:document.querySelector('.usable').clientHeight})))
  await page.locator('.open-camera').waitFor({timeout:32000})
  await page.waitForTimeout(1450)
  const jam=await shot('jam')
  assert.ok(jam.span>175&&jam.span>cruise.span*5,'queue magnified')
  for(const p of [jam,...jam.pins.slice(0,2)])assert.ok(p.x>40&&p.x<jam.w-40&&p.y>110&&p.y<jam.h-50,'truck and queue visible')
  assert.ok(await page.locator('.zoom').evaluate(el=>el.getBoundingClientRect().left>document.querySelector('.usable').clientWidth-75),'zoom stays beside viewport')
  await page.locator('.flow input').press('Home')
  await page.waitForTimeout(1650)
  const clear=await shot('clear')
  checkFocus(clear)
  assert.ok(clear.span<jam.span*.4,'cruise scale restored')
  await page.mouse.move(350,420);await page.mouse.down()
  await page.mouse.move(510,420,{steps:8});await page.mouse.up()
  await page.locator('.follow-truck[aria-pressed=false]').waitFor()
  await click('[aria-label="回到起点"]')
  await page.locator('.follow-truck').waitFor({state:'hidden'})
  assert.deepEqual(calls,[]);assert.deepEqual(errors,[])
  console.log('OK: follow, manual overrides, queue framing, clearing, reset. No WebService requests.')
 }finally{await browser.close();http.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
