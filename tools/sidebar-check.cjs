// A local five-stop draft, with no requests to a map provider or saved keys.
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const path=require('node:path')

// A transient scrollbar can move the hovered target away from the pointer.
// Check every animation frame, including the overshoot after the pointer stops.
async function checkScrollBounds(page,selector,interact){
  const box=page.locator(selector)
  await box.evaluate(el=>{
    const measure=()=>[el.clientWidth,el.clientHeight,el.scrollWidth,el.scrollHeight,el.scrollLeft,el.scrollTop]
    const first=measure()
    const trace=el.traceBounds={first,frames:0}
    function sample(){
      const now=measure()
      trace.frames++
      if(!trace.changed&&now.some((v,i)=>v!==first[i]))trace.changed=now
      trace.frame=requestAnimationFrame(sample)
    }
    sample()
  })
  await interact()
  await page.waitForTimeout(520)
  const {first,changed,frames}=await box.evaluate(el=>{
    const trace=el.traceBounds
    cancelAnimationFrame(trace.frame)
    delete el.traceBounds
    return trace
  })
  assert.ok(frames>1)
  assert.equal(first[0],first[2],selector+' has horizontal overflow')
  assert.ok(!changed,selector+' changed scroll bounds '+JSON.stringify({first,changed,frames}))
}

async function check(){
  const {sites,hub}=await import('../src/cityNetwork.js')
  const browser=await chromium.launch({channel:'msedge',headless:true,ignoreDefaultArgs:['--hide-scrollbars']})
  const errors=[]
  try{
    const p=await browser.newPage({viewport:{width:1536,height:960},deviceScaleFactor:1.5})
    await require('./returning-user.cjs')(p)
    p.on('pageerror',e=>errors.push(e.message))
    p.setDefaultTimeout(4500)
    const base='http://127.0.0.1:9036'
    await p.route('**/*',r=>{
      const url=r.request().url()
      if(url===base+'/')return r.fulfill({path:path.resolve('index.html')})
      if(url===base+'/api/map')return r.fulfill({json:{provider:'amap',key:''}})
      return r.abort()
    })
    const layout={locations:[...sites,{name:'新站1',xy:[1460,917]}],center:hub.xy,range:1250}
    const setup=async data=>{
      await p.evaluate(data=>localStorage.setItem('airlink.city.stations.v1',JSON.stringify(data)),data)
      await p.reload()
      await p.locator('.site-move').first().waitFor()
      await p.waitForTimeout(570)
    }
    const click=sel=>p.locator(sel).first().click()
    const shot=async name=>{
      await p.mouse.move(3,3)
      await p.waitForTimeout(480)
      await p.locator('aside').screenshot({path:'qa/sidebar-'+name+'.png'})
    }
    await p.goto(base+'/')
    await setup(layout)
    assert.equal(await p.locator('.site-move').count(),5)
    assert.equal(await p.locator('.site-item button:visible').count(),10)
    assert.deepEqual(await p.locator('.site-name').allTextContents(),await p.locator('.city-site .site-label').allTextContents())
    assert.ok(await p.locator('.site-window').evaluate(el=>el.scrollHeight<=el.clientHeight+1),'five stops fit below the overview at 1536 × 960')
    await shot('stations')
    await p.screenshot({path:'qa/sidebar-desktop.png'})
    const rows=p.locator('.site-item')
    await checkScrollBounds(p,'.site-window',async()=>{
      const first=await rows.first().boundingBox()
      for(const i of [0,4,1,3,4,1]){
        await p.mouse.move(first.x+73,first.y+(i+.5)*first.height)
        await p.waitForTimeout(110)
      }
      await p.locator('.site-grid .glide-plate').waitFor()
      await p.mouse.move(first.x+first.width-4,first.y+1.5*first.height)
      await p.waitForTimeout(240)
      await rows.nth(1).locator('.site-move').click()
      await rows.nth(1).locator('.site-more').hover()
      await p.mouse.move(3,3)
    })
    await rows.nth(1).locator('.site-move').click()
    await click('.site-item .site-more')
    await shot('commands')
    await checkScrollBounds(p,'.floating[role=menu]',async()=>{
      await p.keyboard.press('Home')
      await p.waitForTimeout(360)
      await p.keyboard.press('End')
    })
    assert.equal(await p.locator('.site-menu :focus').innerText(),'删除驿站')
    await p.keyboard.press('Escape')
    assert.ok(await p.locator('.site-item .site-more').first().evaluate(el=>el===document.activeElement))
    await click('.site-move')
    await p.locator('.world.selecting').waitFor()
    await click('.flight-settings .side-toggle')
    await p.locator('.world.selecting').waitFor({state:'detached'})
    await shot('parameters')
    assert.equal(await p.locator('.city-plan [aria-expanded=true].side-toggle').count(),1)
    await click('.plan-info .side-toggle')
    await p.locator('.plan-info .fold-content').waitFor()
    await click('.site-editor .side-toggle')
    await p.waitForTimeout(550)
    assert.equal(await p.locator('.site-move').count(),5)
    await setup({...layout,locations:[...layout.locations,...Array.from({length:10},(_,i)=>({name:'较长的自定义配送站点名称测试'+i,xy:[1250+i*4,1050]}))]})
    for(const [width,height] of [[1440,900],[1366,768],[1280,720],[1024,768],[390,844],[320,700]]){
      await p.setViewportSize({width,height})
      await p.waitForTimeout(290)
      const info=await p.evaluate(()=>{
        const q=s=>document.querySelector(s)
        const box=s=>q(s).getBoundingClientRect()
        return {width:document.body.scrollWidth,overflow:q('.side-scroll').scrollWidth-q('.side-scroll').clientWidth,
          region:q('.site-window').clientHeight,row:box('.site-item').height,
          footer:box('.plan-footer').bottom,info:box('.plan-info').bottom,cta:box('.plan-footer').top,
          lastTool:box('.pressure-open').right}
      })
      assert.ok(info.width<=width&&info.overflow<=1&&info.info<=info.cta+1&&info.lastTool<=width,JSON.stringify({width,info}))
      if(width>960){
        assert.ok(info.footer<=height+1&&info.region>=info.row,JSON.stringify(info))
        assert.ok(Math.abs(info.region/info.row-Math.round(info.region/info.row))<.03)
        assert.ok(await p.locator('.site-window').evaluate(el=>el.scrollHeight>el.clientHeight&&el.scrollWidth===el.clientWidth))
        await p.locator('.site-item .site-more').last().click()
        await p.locator('.site-menu').waitFor()
        assert.ok(await p.locator('.site-window').evaluate(el=>el.scrollTop>0))
        await p.keyboard.press('Escape')
        await p.waitForTimeout(170)
      }
    }
    await p.setViewportSize({width:390,height:844})
    await setup(layout)
    await shot('phone')
    assert.deepEqual(errors,[])
    console.log('OK: stable hover and menu scroll bounds, keyboard menu, map edit cancellation, accordion, 15 long labels, visible planning controls, 320–1536 px.')
  }finally{await browser.close()}
}
check().catch(e=>{console.error(e);process.exitCode=1})
