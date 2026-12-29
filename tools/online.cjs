const {chromium}=require('playwright-core')
const {pathToFileURL}=require('node:url')
const path=require('node:path')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
 const page=await browser.newPage({viewport:{width:1280,height:800}})
 page.on('pageerror',e=>console.log(e.message))
 const seen={}
 page.on('response',r=>{if(r.url().startsWith('https://tiles.'))seen[r.status()]=(seen[r.status()]||0)+1})
 await page.goto(pathToFileURL(path.resolve('dist/index.html')).toString()+'#local')
 await page.waitForTimeout(700)
 await page.locator('.layer-btn').click()
 await page.getByText('在线街道',{exact:true}).click()
 await page.locator('.leaflet-tile-loaded[data-source=online]').first().waitFor({timeout:12000});await page.waitForTimeout(3000)
 await page.mouse.click(548,420)
 await page.waitForTimeout(420)
 await page.screenshot({path:'qa/online.png'})
 console.log(seen)
 console.log('online tiles',await page.locator('.leaflet-tile-loaded[data-source=online]').count())
 await page.locator('.nav button').nth(2).click()
 await page.locator('.weather').click()
 await page.waitForTimeout(3800)
 console.log('weather',await page.locator('.windrow').innerText())
 await page.screenshot({path:'qa/weather.png'})
 }finally{await browser.close()}
})()


