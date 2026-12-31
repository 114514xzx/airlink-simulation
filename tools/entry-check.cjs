const {chromium} = require('playwright-core')
const {pathToFileURL} = require('node:url')
const {resolve} = require('node:path')
const assert = require('node:assert/strict')

async function verify(browser, file) {
  const page = await browser.newPage({offline:true, viewport:{width:1366,height:768}})
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0,300)) })
  page.setDefaultTimeout(10000)
  try {
    const url=pathToFileURL(resolve(file)).href
    for(const hash of ['#route','#local','']){
      await page.goto(url+hash)
      if(hash==='#route')await page.locator('.setup-skip').click()
      await page.locator('.city').waitFor()
      await page.reload()
      await page.locator('.city .van-pin').waitFor()
      assert.equal(await page.locator('.map-top button').count(),3)
      assert.equal(await page.locator('.route-open,.regional,.map-truck').count(),0)
      await page.locator('.pressure-open').waitFor()
    }
    const play = page.locator('.play')
    await play.waitFor()
    await page.locator('.geo.leaflet-container').waitFor()
    await play.click()
    await page.locator('.play', {hasText:'暂停仿真'}).waitFor()
    const clock = page.locator('.timing>span')
    await clock.waitFor()
    await page.waitForFunction(() => document.querySelector('.timing>span').innerText !== '00:00')
    await play.click()
    await page.locator('.play', {hasText:'继续仿真'}).waitFor()
    const paused = await clock.innerText()
    await page.waitForTimeout(300)
    assert.equal(await clock.innerText(), paused)
    if (file === 'index.html') await page.screenshot({path:'qa/entry.png'})
    assert.deepEqual(errors, [])
    console.log('Offline open, legacy bookmarks, city map, start and pause OK:', file)
  } catch (e) {
    console.error(file, errors)
    throw e
  } finally {
    await page.close()
  }
}

;(async () => {
  const browser = await chromium.launch({channel:'msedge',headless:true})
  try {
    for (const file of ['index.html','dist/index.html',...process.argv.slice(2)]) {
      await verify(browser, file)
    }
  } finally {
    await browser.close()
  }
})().catch(e => { console.error(e); process.exitCode=1 })
