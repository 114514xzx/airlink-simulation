// Local-only optical regression. Use synthetic high contrast stripes behind
// the shipped controls to verify actual blur, not just computed CSS values.
const {chromium}=require('playwright-core')
const {pathToFileURL}=require('node:url')
const {resolve}=require('node:path')
const assert=require('node:assert/strict')
;(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true})
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},offline:true})
    await page.goto(pathToFileURL(resolve('index.html')).href+'#route')
    await page.locator('.geo.leaflet-container').waitFor()
    await page.locator('.shell').evaluate(el=>el.classList.add('tencent'))
    await page.addStyleTag({content:`
      .world{background:var(--sample)!important}
      .world:after,.world>canvas,.geo,.map-top .glass>*,.nav>*,.playbar>*,.settings>*{visibility:hidden}
      .shell *{transition:none!important}
    `})
    await page.waitForTimeout(650)
    assert.match(await page.locator('.flow .rail').evaluate(e=>getComputedStyle(e).backgroundImage),/gradient/)
    async function check(selectors){
      const samples=await page.evaluate(list=>list.map(selector=>{
        const el=document.querySelector(selector),r=el.getBoundingClientRect()
        return {selector,filter:getComputedStyle(el).backdropFilter,x:Math.round(r.x+r.width/2)-20,y:Math.round(r.y+r.height/2)-4}
      }),selectors)
      async function pixels(background){
        await page.evaluate(bg=>document.body.style.setProperty('--sample',bg),background)
        const png=(await page.screenshot()).toString('base64')
        return page.evaluate(async({png,samples})=>{
          const img=new Image();img.src='data:image/png;base64,'+png;await img.decode()
          const canvas=document.createElement('canvas')
          canvas.width=img.width;canvas.height=img.height
          const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0)
          return samples.map(({x,y})=>{
            const v=Array.from(ctx.getImageData(x,y,40,8).data).filter((_,i)=>i%4===1)
            // Compare opposing phases of the 8px pattern within a row.
            // A slow change across the pane is its glass highlight.
            const residual=v.map((value,i)=>i%40>=4&&i%40<36?Math.abs(value-(v[i-4]+v[i+4])/2):0)
            return {ripple:Math.round(Math.max(...residual)),mean:v.reduce((a,b)=>a+b,0)/v.length,contrast:Math.max(...v)-Math.min(...v)}
          })
        },{png,samples})
      }
      const light=await pixels('#fff'),dark=await pixels('#000')
      const stripe=await pixels('repeating-linear-gradient(90deg,black 0 4px,white 4px 8px)')
      samples.forEach(({selector,filter},i)=>{
        const transmit=Math.round((light[i].mean-dark[i].mean)/2.55)
        console.log(selector,filter,'range',stripe[i].contrast,'stripe contrast',stripe[i].ripple,'transmission',transmit+'%')
        assert.match(filter,/blur\(/)
        assert.ok(transmit>20,selector+' is too opaque')
        assert.ok(stripe[i].ripple<14,selector+' leaks sharp edges')
      })
    }
    const tools=Array.from({length:4},(_,i)=>'.map-top .glass:nth-child('+(i+1)+')')
    await check([...tools,'.nav','.playbar','.settings'])
    await page.locator(tools[1]).hover()
    await check([tools[1]])
    await page.locator(tools[2]).click()
    await page.mouse.move(800,400)
    await page.locator('.planner').waitFor()
    await page.addStyleTag({content:'.planner>*{visibility:hidden}'})
    await check([tools[2],'.planner'])
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
