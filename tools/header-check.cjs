const {chromium}=require('playwright-core'),assert=require('node:assert/strict')
const file=require('node:url').pathToFileURL(require('node:path').resolve('dist/index.html')).toString()
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
   const page=await browser.newPage()
   const errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   for(const [width,height] of [[894,620],[375,812],[768,720],[1366,768],[1440,900]]){
     await page.setViewportSize({width,height})
     await page.goto(file+'#local')
     await page.waitForTimeout(750)
     const state=await page.evaluate(()=>{
       const rect=s=>document.querySelector(s).getBoundingClientRect()
       const css=getComputedStyle(document.querySelector('header'))
       const x=(rect('.brand').right+rect('.nav').left)/2
       return {color:css.backgroundColor,filter:css.backdropFilter,shadow:css.boxShadow,top:rect('.leaf').top,
         bar:rect('.nav').x+rect('.nav').width/2,visible:document.body.scrollWidth<=innerWidth,
         gap:document.elementFromPoint(x,26)?.closest('.leaf')!==null, clearance:Math.round(rect('.legend').top-rect('.map-truck span').bottom)}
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
   await page.locator('.nav button').nth(2).click()
   await page.locator('.extra .segment').last().click()
   await page.mouse.move(450,493);await page.waitForTimeout(780)
   await page.screenshot({path:'qa/wind.png'})
   await page.locator('.layer-btn').click()
   await page.getByText('在线街道',{exact:true}).click()
   await page.mouse.click(650,430)
   await page.waitForTimeout(2600)
   console.log('street tiles',await page.locator('.leaflet-tile-loaded').count())
   await page.screenshot({path:'qa/street-nav.png',clip:{x:0,y:0,width:1440,height:170}})
   await page.locator('.weather').click()
   await page.mouse.move(650,430)
   await page.waitForTimeout(3300)
   await page.screenshot({path:'qa/weather.png'})
   assert.deepEqual(errors,[])
 }finally{await browser.close()}
})()
