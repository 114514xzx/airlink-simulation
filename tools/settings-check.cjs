// Use intercepted credentials and saves. --sdk opts into the current live
// basemap only. --drive additionally opts into one real four-stop circuit.
const {chromium}=require('playwright-core')
const {serve,api}=require('./tencent.cjs')
const assert=require('node:assert/strict')
const sdk=process.argv.includes('--sdk'),drive=process.argv.includes('--drive')
async function check(){
  const server=serve(0)
  await require('node:events').once(server,'listening')
  const url='http://127.0.0.1:'+server.address().port
  const browser=await chromium.launch({channel:'msedge',headless:true})
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  await require('./returning-user.cjs')(page)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.name))
  const state=await api('/api/settings',{})
  const selected=sdk?state.provider:'tencent'
  const primary=selected==='tencent'?'腾讯':'高德',alternate=selected==='tencent'?'高德':'腾讯'
  const target=selected==='tencent'?'amap':'tencent'
  const click=s=>page.locator(s).first().click()
  const shot=async name=>{await page.waitForTimeout(520);await page.screenshot({path:'qa/settings-'+(sdk?'live-':'')+name+'.png'})}
  let saves=0,drives=0
  try{
    page.setDefaultTimeout(9000)
    await page.route(url+'/api/**',route=>{
      const type=new URL(route.request().url()).pathname
      if(type==='/api/settings/save'){
        const draft=route.request().postDataJSON()
        if(draft.provider!==target||draft[target].webKey!=='fixture-web')errors.push('incorrect patch')
        saves++
        return route.fulfill({json:{provider:target}})
      }
      if(type==='/api/map')return sdk&&!saves?route.continue():route.fulfill({json:{provider:saves?target:selected,key:''}})
      if(type==='/api/settings')return route.fulfill({json:{...state,provider:saves?target:selected}})
      if(type==='/api/city'&&drive&&drives++<2)return route.continue()
      errors.push('unexpected API')
      return route.abort()
    })
    await page.goto(url)
    await page.locator(sdk?'.trip-source:has-text("'+primary+'地图")':'.geo.leaflet-container').waitFor({timeout:18000})
    await page.waitForTimeout(sdk?2500:600)
    if(drive){
      await click('#tab-plan')
      await click('.tencent-plan')
      await page.locator('.city-plan:has-text("'+primary+'驾车")').waitFor({timeout:17000})
      await page.waitForTimeout(1400)
      console.log('Driving:',await page.locator('.plan-info .title small').textContent())
      await shot('road')
      await click('#tab-main')
    }
    await click('.settings-open')
    await page.locator('.key-fields').waitFor()
    assert.equal(await page.locator('.credential input').count(),3)
    assert.ok(await page.locator('.credential input').evaluateAll(inputs=>inputs.every(input=>!input.value)))
    await page.mouse.move(35,45)
    await shot('maps')
    const rail=page.locator('.prefs-dock')
    const panel=page.locator('.prefs-sheet')
    if(!sdk)await panel.screenshot({path:'qa/ui-service.png'})
    const start=await panel.boundingBox()
    await rail.locator('[aria-label=外观与动效]').hover()
    await shot('rail')
    assert.ok((await rail.boundingBox()).width>=160)
    await click('.prefs-dock [aria-label=外观与动效]')
    await page.mouse.move(35,45)
    const diff=(await panel.boundingBox()).x-start.x
    assert.ok(Math.abs(diff)<1)
    const blur=page.locator('.prefs-blur input')
    await blur.press('End')
    await click('[aria-label=跟随高光]')
    await shot('appearance')
    assert.ok(await page.evaluate(()=>getComputedStyle(document.querySelector('.nav')).backdropFilter.includes('44px')))
    await click('.prefs-heading button:has-text("恢复默认")')
    await page.locator('[aria-label=搜索设置]').fill('开发者')
    await click('.prefs-results button')
    await page.mouse.move(35,50)
    async function checkDeveloperCard(){
      const card=page.locator('.developer-card')
      const row=page.locator('.prefs-about .prefs-row').first()
      assert.equal(await card.getAttribute('href'),'https://github.com/114514xzx')
      assert.ok(await card.locator('img').evaluate(img=>img.complete&&img.naturalWidth>=128&&img.src.startsWith('data:image/')))
      const box=await card.boundingBox(),link=await row.boundingBox()
      assert.ok(box.height>=link.height*1.45&&box.y+box.height<link.y)
    }
    await shot('about')
    await checkDeveloperCard()
    assert.equal(await page.locator('.prefs-about a[href^="https://github.com/114514xzx"]').count(),4)
    await page.setViewportSize({width:390,height:844})
    await shot('mobile-about')
    await checkDeveloperCard()
    await click('.prefs-dock [aria-label=地图服务]')
    await shot('mobile')
    assert.ok(await page.evaluate(()=>[...document.querySelectorAll('.prefs-body,.prefs-sheet,.prefs-dialog')].every(el=>el.scrollWidth<=el.clientWidth+1)))
    await click('.provider-option.'+target)
    await page.locator('#map-webKey').fill('fixture-web')
    await click('.prefs-close')
    await click('.prefs-confirm button:has-text("放弃更改")')
    assert.equal(saves,0)
    await page.locator('.prefs-dialog').waitFor({state:'detached'})
    await page.setViewportSize({width:1366,height:768})
    await click('.settings-open')
    await page.locator('.key-fields').waitFor()
    await click('.provider-option.'+target)
    await page.locator('#map-webKey').fill('fixture-web')
    await click('.save-config')
    await page.waitForFunction(()=>document.querySelector('.trip-source')?.textContent.includes('底图不可用'))
    await click('#tab-plan')
    await page.locator('.tencent-plan:has-text("'+alternate+'自动算路")').waitFor()
    assert.equal(saves,1)
    assert.deepEqual(errors,[])
    console.log('OK: settings, dock, appearance, search, about, mobile, discard, save and source change. Live basemap:',sdk)
  }catch(e){await shot('failure');throw e}
  finally{await browser.close();server.close()}
}
check().catch(e=>{console.error(e.name,e.message.split('\n')[0].slice(0,160));process.exitCode=1})
