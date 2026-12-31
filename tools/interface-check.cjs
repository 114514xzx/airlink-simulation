// Check the shared panels across the city views without keys or network access.
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const {resolve}=require('node:path')
const {mkdirSync}=require('node:fs')

async function check(){
  const browser=await chromium.launch({channel:'msedge',headless:true,ignoreDefaultArgs:['--hide-scrollbars']})
  try{
    const desktop={width:1440,height:900}
    const p=await browser.newPage({viewport:desktop,offline:true})
    await require('./returning-user.cjs')(p)
    const errors=[]
    p.on('pageerror',err=>errors.push(err.message))
    p.setDefaultTimeout(5500)
    mkdirSync('qa',{recursive:true})
    const home=pathToFileURL(resolve('index.html')).href
    const click=selector=>p.locator(selector).first().click()
    const settle=()=>p.waitForTimeout(550)
    const escape=async()=>{await p.keyboard.press('Escape');await settle()}
    const checkGlass=async()=>{
      await p.mouse.move(3,3)
      await settle()
      const mismatch=await p.evaluate(()=>{
        const material=el=>{
          const style=getComputedStyle(el)
          return [style.backgroundImage,style.backgroundColor,style.backdropFilter,style.boxShadow,
            style.borderTopColor,style.borderLeftColor,style.borderBottomColor,getComputedStyle(el,'::before').backgroundImage]
        }
        const expected=material(document.querySelector('.playbar'))
        return [...document.querySelectorAll('.nav,.panel,.glass,.event')].filter(el=>
          material(el).some((value,i)=>value!==expected[i])).map(el=>el.className)
      })
      assert.deepEqual(mismatch,[],'map surfaces must match the playback bar')
    }
    const glint=async(selector,enabled)=>{
      const pane=p.locator(selector)
      const {x,y,width}=await pane.boundingBox()
      const read=()=>pane.evaluate(el=>[parseFloat(el.style.getPropertyValue('--glint-x')),+getComputedStyle(el,'::after').opacity])
      await p.mouse.move(x+width*.26,y+12)
      await p.waitForTimeout(330)
      const [left]=await read()
      await p.mouse.move(x+width*.72,y+12)
      const [right,opacity]=await read()
      assert.equal(opacity>0,enabled,selector+' reflection visibility')
      if(enabled)assert.ok(right-left>width*.4,selector+' reflection tracks the pointer')
    }
    // Only inspect visible native scrollbars. Intermediate animation bounds
    // inside a clipped fold must never cause a second scrollable surface.
    await p.addInitScript(()=>{
      window.scrollIssues=new Set()
      function frame(){
        for(const el of document.querySelectorAll('aside,.side-scroll,.site-window,.dialog-content,.floating,.prefs-body')){
          if(!el.clientWidth||!el.clientHeight)continue
          const style=getComputedStyle(el)
          if(style.overflowX==='auto'&&el.scrollWidth>el.clientWidth)scrollIssues.add(el.className+' horizontal')
          if(style.overflowY==='auto'&&el.closest('.city-plan')&&el.scrollHeight>el.clientHeight)
            scrollIssues.add(el.className+' vertical during four-station transition')
        }
        requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    })
    const shot=async(name,sel='.dialog-content')=>{
      await p.mouse.move(3,3)
      await settle()
      const el=p.locator(sel).first()
      await el.screenshot({path:'qa/ui-'+name+'.png'})
      assert.ok(await el.evaluate(e=>e.scrollWidth<=e.clientWidth+1),name+' fits horizontally')
    }
    const fold=async(title,from)=>{
      const button=p.locator('.side-toggle[aria-label="'+title+'"]')
      assert.equal(await button.getAttribute('aria-expanded'),String(from))
      await button.press('Enter')
      await settle()
      assert.equal(await button.getAttribute('aria-expanded'),String(!from))
      assert.equal(await button.evaluate(e=>document.getElementById(e.getAttribute('aria-controls')).inert),from)
    }
    await p.goto(home)
    await checkGlass()
    await glint('.city-summary',true)
    await glint('.station-list',true)
    await glint('.playbar',true)
    await click('#tab-plan')
    await checkGlass()
    for(const sel of ['.flight-settings','.plan-info','.site-editor']){
      await click(sel+' .side-toggle')
      await settle()
    }
    await click('#tab-traffic')
    await checkGlass()
    await click('#tab-main')
    await click('.station-open')
    await shot('station')
    await fold('到户配送',true)
    await escape()
    await click('.van-summary')
    await shot('truck')
    await fold('车顶机位',true)
    await escape()
    await click('[aria-label="使用说明"]')
    await shot('help')
    await fold('布点与算路',true)
    await fold('路况与起飞风压',false)
    await escape()
    await click('.settings-open')
    await shot('maps','.prefs-sheet')
    for(const [label,name] of [['外观与动效','appearance'],['关于','about']]){
      await click('.prefs-dock [aria-label="'+label+'"]')
      await shot(name,'.prefs-sheet')
    }
    await escape()
    await click('.settings-open')
    await click('.prefs-dock [aria-label="外观与动效"]')
    await click('[aria-label="跟随高光"]')
    await escape()
    await glint('.city-summary',false)
    await glint('.playbar',false)
    await click('.settings-open')
    await click('.prefs-dock [aria-label="外观与动效"]')
    await click('[aria-label="跟随高光"]')
    await escape()
    await glint('.station-list',true)
    await click('.pressure-open')
    await shot('pressure')
    await click('.pressure-info')
    await p.locator('.pressure-note').waitFor()
    await escape()
    for(const width of [320,390,650]){
      await p.setViewportSize({width,height:844})
      await settle()
      const fit=await p.locator('.dialog-content').evaluate(e=>e.clientWidth>=e.scrollWidth&&e.clientHeight>=e.scrollHeight)
      assert.ok(fit,'pressure panel, width '+width)
      if(width===390){
        await click('.pressure-mode [data-id=ref]')
        await settle()
        assert.ok(await p.locator('.dialog-content').evaluate(e=>e.clientHeight>=e.scrollHeight),'reference mode fits on phone')
        await click('.pressure-mode .segment')
      }
    }
    await escape()
    await p.setViewportSize(desktop)
    assert.deepEqual(await p.evaluate(()=>[...scrollIssues]),[])
    await click('#tab-traffic')
    await shot('traffic','aside')
    await fold('交接预测',false)
    await fold('交接预测',true)
    await click('#tab-plan')
    await shot('route','aside')
    await click('.flight-settings .side-toggle')
    await shot('wind','aside')
    await click('#tab-main')
    await settle()
    for(const width of [320,390,768,1024]){
      await p.setViewportSize({width,height:800})
      await settle()
      const ok=await p.locator('.map-top button').evaluateAll(els=>els.every(el=>{
        const {left,right,width}=el.getBoundingClientRect()
        return left>=0&&right<=innerWidth&&width>=39
      }))
      assert.ok(ok,'map actions, width '+width)
      assert.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth))
    }
    assert.deepEqual(errors,[])
    assert.deepEqual(await p.evaluate(()=>[...scrollIssues]),[])
    console.log('OK: map material, glint toggle and tracking, scrollbars, city details, help, preferences, pressure, traffic, station planning, wind and mobile map actions.')
  }finally{await browser.close()}
}
check().catch(e=>{console.error(e);process.exitCode=1})
