const {chromium}=require('playwright-core')
const {pathToFileURL}=require('node:url')
const path=require('node:path')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
 const page=await browser.newPage()
 await require('./returning-user.cjs')(page)
 page.on('console',msg=>{if(msg.type()!=='debug')console.log(msg.type(),msg.text().slice(0,200))})
 page.on('pageerror',e=>console.log(e))
 await page.context().setOffline(true)
 const url=pathToFileURL(path.resolve('dist/index.html')).toString()
 for(const dim of process.argv.slice(2)){
  const [width,height]=dim.split('x').map(Number)
  await page.setViewportSize({width,height})
  await page.goto(url)
  await page.waitForTimeout(1350)
  await page.screenshot({path:'qa/'+dim+'.png',fullPage:true})
  console.log(dim, await page.evaluate(()=>[document.body.scrollWidth,document.body.scrollHeight,document.querySelector('aside')?.scrollHeight,document.querySelector('aside')?.clientHeight]))
 }
 }finally{await browser.close()}
})()
