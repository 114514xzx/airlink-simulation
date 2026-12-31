const {chromium}=require('playwright-core'),assert=require('node:assert/strict')
const file=require('node:url').pathToFileURL(require('node:path').resolve('dist/index.html')).toString()
;(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
   const page=await browser.newPage({offline:true})
   await require('./returning-user.cjs')(page)
   const errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   for(const [width,height] of [[894,620],[375,812],[768,720],[1366,768],[1440,900]]){
     await page.setViewportSize({width,height})
     await page.goto(file)
     await page.waitForTimeout(750)
     const state=await page.evaluate(()=>{
       const rect=s=>document.querySelector(s).getBoundingClientRect()
       const css=getComputedStyle(document.querySelector('header'))
       const x=(rect('.brand').right+rect('.nav').left)/2
       return {color:css.backgroundColor,filter:css.backdropFilter,shadow:css.boxShadow,top:rect('.geo').top,
         bar:rect('.nav').x+rect('.nav').width/2,visible:document.body.scrollWidth<=innerWidth,
         gap:document.elementFromPoint(x,26)?.closest('.geo')!==null, clearance:Math.round(rect('.legend').top-rect('.van-pin').bottom)}
     })
     console.log(width,state)
     assert.equal(state.color,'rgba(0, 0, 0, 0)')
     assert.equal(state.filter,'none')
     assert.equal(state.shadow,'none')
     assert.ok(state.top===0&&state.visible&&Math.abs(width/2-state.bar)<1)
     if(width>760)assert.ok(state.gap)
     if(width===894)await page.screenshot({path:'qa/header.png',clip:{x:0,y:0,width,height:228}})
     await page.screenshot({path:'qa/'+width+'x'+height+'.png',fullPage:true})
   }
   await page.locator('#tab-plan').click()
   await page.locator('.flight-settings .side-toggle').click()
   await page.locator('.wind-dir').waitFor()
   await page.mouse.move(450,493)
   await page.waitForTimeout(550)
   await page.screenshot({path:'qa/wind.png'})
   await page.locator('.layer-btn').click()
   assert.equal(await page.locator('.layers [role=switch]').count(),3)
   await page.keyboard.press('Escape')
   await page.locator('#tab-main').click()
   await page.locator('.station-open').first().waitFor()
   await page.screenshot({path:'qa/street-nav.png',clip:{x:0,y:0,width:1440,height:170}})
   assert.deepEqual(errors,[])
 }finally{await browser.close()}
})()
