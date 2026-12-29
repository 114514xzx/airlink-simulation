const {chromium}=require('playwright-core')
const {pathToFileURL}=require('node:url')
const path=require('node:path')
const assert=require('node:assert/strict')
;(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true})
  const file=pathToFileURL(path.resolve(process.argv[2]||'index.html')).href
  try{
    for(const test of ['offline','403','block image','online']){
      const page=await browser.newPage({viewport:{width:1366,height:768},offline:test==='offline'})
      const errors=[],responses=[]
      page.on('pageerror',e=>errors.push(e.message))
      page.on('response',r=>{if(r.url().includes('openfreemap.org'))responses.push(r.status())})
      if(test==='403'||test==='block image'){
        await page.route('https://tiles.openfreemap.org/planet',route=>route.fulfill({json:{tiles:['https://tiles.openfreemap.org/planet/test/{z}/{x}/{y}.pbf']}}))
        await page.route('**/*.pbf',route=>test==='403'?route.fulfill({status:403,body:'Access blocked'}):route.fulfill({contentType:'image/png',path:'assets/truck.png'}))
      }
      await page.goto(file+'#local')
      await page.locator('.layer-btn').click()
      await page.getByText('在线街道',{exact:true}).click()
      await page.mouse.click(547,415)
      const expected=test==='online'?'online':'local'
      await page.locator('canvas.leaflet-tile-loaded[data-source='+expected+']').first().waitFor({timeout:14000})
      if(test!=='online')await page.getByText(/已使用内置街道路网/).waitFor({timeout:5000})
      await page.waitForTimeout(test==='online'?2800:400)
      const tiles=await page.locator('.leaflet-tile-loaded').evaluateAll(els=>els.map(el=>el.dataset.source))
      assert(tiles.length>0&&tiles.every(v=>v===expected))
      assert.equal(await page.locator('.leaflet-tile-pane img.leaflet-tile').count(),0)
      const panes=await page.locator('aside .panel,.playbar').evaluateAll(els=>els.map(el=>getComputedStyle(el).backdropFilter))
      assert(panes.every(v=>v.includes('blur(')))
      await page.screenshot({path:'qa/street-'+test.replace(' ','-')+'.png'})
      await page.locator('[aria-label=放大地图]').click()
      await page.waitForTimeout(250)
      await page.locator('.layer-btn').click();await page.getByText('山地地形',{exact:true}).click()
      assert.equal(await page.locator('canvas.leaflet-tile').count(),0)
      assert.deepEqual(errors,[])
      console.log(test,tiles.length,'tiles',expected,'HTTP',responses.length,[...new Set(responses)],'glass panels:',panes.length)
      await page.close()
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
