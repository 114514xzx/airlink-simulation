// Keep the existing SVG positions (including any unfinished spring) and
// animate the vehicles in local units, measured against the viewport.
export function departScene(setup,finish){
  const art=setup.querySelector('.setup-art')
  const truck=art.querySelector('.setup-drive')
  if(!art.animate||!art.clientWidth){finish();return}
  const compact=getComputedStyle(art).position==='absolute'&&innerWidth<=900
  const lead=compact?260:0
  const animations=[]
  function play(el,keyframes,delay,duration,easing='ease-out'){
    animations.push(el.animate(keyframes,{delay,duration,easing,fill:'both'}))
  }
  play(setup.querySelector('.setup-copy'),[
    {opacity:1,transform:'none'},{opacity:0,transform:'translateY(14px) scale(.95)'}
  ],0,230)
  if(compact)play(art,[{opacity:0},{opacity:1}],110,190)
  for(const path of art.querySelectorAll('.setup-dash')){
    play(path,[{opacity:1},{opacity:0}],lead,180)
  }
  art.querySelectorAll('.setup-flight').forEach((plane,i)=>{
    const {a:scale,f:cy}=plane.getScreenCTM()
    const dx=innerWidth*[-.32,-.035,.21][i]/scale
    const dy=-cy/scale-140
    const bank=[-12,-3,12][i]
    const pose=(x,y,angle,size)=>`translate(${x}px,${y}px) rotate(${angle}deg) scale(${size})`
    play(plane,[
      {transform:pose(0,0,0,1),easing:'ease-out'},
      {transform:pose(-bank,9,-bank*.35,1.03),offset:.16,easing:'ease-in'},
      {transform:pose(dx*.24,dy*.35,bank,1.07),offset:.59,easing:'cubic-bezier(.35,.25,.72,.62)'},
      {transform:pose(dx,dy,bank*.5,.78)}
    ],lead+[0,55,95][i],750,'linear')
  })

  // Extend the straight part of the road to the edge before the truck
  // reaches the bend. Its shadow travels on the same projected axis.
  const distance=(innerWidth-truck.getBoundingClientRect().left)/truck.getScreenCTM().a+80
  const road=art.querySelector('.setup-exit-road')
  play(road,[
    {transform:'scaleX(0)',opacity:0},
    {transform:'scaleX('+distance/800+')',opacity:1}
  ],lead+180,300,'cubic-bezier(.32,0,.28,1)')
  play(truck,[
    {transform:'translate(0,0)'},
    {transform:`translate(${distance}px,${distance*.26}px)`}
  ],lead+220,760,'cubic-bezier(.42,0,.75,.56)')
  play(art.querySelector('.setup-town'),[
    {opacity:1,transform:'none'},
    {opacity:0,transform:'translateY(58px) scale(.82)'}
  ],lead+980,320,'cubic-bezier(.45,0,.35,1)')
  let disposed=false
  Promise.allSettled(animations.map(a=>a.finished)).then(()=>{if(!disposed)finish()})
  return ()=>{disposed=true;animations.forEach(a=>a.cancel())}
}

// The map stays underneath, in its final position. Clip the
// entire setup layer, including its sky, lettering and confetti.
function capsule(x,y,span,r){
  const left=x-span,right=x+span,top=y-r,bottom=y+r,k=r*.552285
  return `M ${left} ${top} H ${right}
    C ${right+k} ${top} ${right+r} ${y-k} ${right+r} ${y}
    C ${right+r} ${y+k} ${right+k} ${bottom} ${right} ${bottom} H ${left}
    C ${left-k} ${bottom} ${left-r} ${y+k} ${left-r} ${y}
    C ${left-r} ${y-k} ${left-k} ${top} ${left} ${top} Z`
}

export function revealHome(setup,city,reduced,finish){
  function done(){
    setup.style.visibility='hidden'
    finish()
  }
  if(reduced||!setup.animate||!CSS.supports('clip-path','path(evenodd, "M0 0H1V1Z")')){
    done()
    return
  }

  const button=setup.querySelector('.prism-hit')
  const rect=button.getBoundingClientRect()
  const {left,top,width,height}=setup.getBoundingClientRect()
  const x=rect.left-left+rect.width/2,y=rect.top-top+rect.height/2
  const press=.93,r=rect.height*press/2,span=(rect.width-rect.height)*press/2
  const far=Math.hypot(width,height)/2+6
  const screen=`M-1 -1 H${width+1} V${height+1} H-1 Z`
  const animations=[]
  function play(el,keyframes,delay,duration,easing='linear'){
    const a=el.animate(keyframes,{delay,duration,easing,fill:'both'})
    animations.push(a)
    return a
  }

  // The label lifts off during the hold. Remove the button from its rim
  // inwards, rounding the same opening as it travels to screen centre.
  play(button,[{transform:'scale(1)'},{transform:'scale('+press+')'}],0,52,'ease-out')
  play(button.querySelector('.prism-caption'),[{opacity:1},{opacity:0}],53,52)
  play(button.querySelector('.prism'),[{opacity:1},{opacity:0}],82,92)
  const aperture=(offset,travel,growth,straight,core,easing)=>{
    const cx=x+(width/2-x)*travel,cy=y+(height/2-y)*travel
    const outer=capsule(cx,cy,span*straight,r+(far-r)*growth)
    const inner=capsule(cx,cy,span*core,r*core)
    return {offset,easing,clipPath:`path(evenodd, "${screen} ${outer} ${inner}")`.replace(/\s+/g,' ')}
  }
  const reveal=play(setup,[
    aperture(0,0,0,1,1,'ease-in'),
    aperture(.084,0,.008,1,0,'cubic-bezier(.4,.04,.72,.56)'),
    aperture(.2,.12,.195,.17,0,'cubic-bezier(.33,.4,.67,.74)'),
    aperture(.34,.47,.50,0,0,'cubic-bezier(.20,.46,.38,1)'),
    aperture(1,1,1,0,0)
  ],122,730)
  // Only the exposed area sees this tint. No outline and no page crossfade.
  play(setup.parentElement.querySelector('.reveal-mist'),[{opacity:.94},{opacity:0}],163,197,'ease-in-out')

  // Keep the street layer fixed. The controls settle as one group around
  // the screen centre, using each element's own local coordinate system.
  for(const el of city.querySelectorAll('header,.city-pins,.map-ui,aside,.playbar,.trip-source')){
    const box=el.getBoundingClientRect()
    // On a phone the lower panel replaces the map below the fold.
    // Keep it behind the aperture so it never opens onto an empty page.
    if(el.matches('aside')&&box.width>width*.75){
      play(el,[{scale:'1.12',opacity:.68},{scale:'1',opacity:1}]
        .map(frame=>({...frame,transformOrigin:'50% 0'})),330,380,'cubic-bezier(.2,.65,.27,1)')
      continue
    }
    const origin=(width/2-box.left)+'px '+(height/2-box.top)+'px'
    play(el,[
      {transformOrigin:origin,scale:'1.36',opacity:0,offset:0,easing:'ease-out'},
      {transformOrigin:origin,scale:'1.15',opacity:1,offset:.23,easing:'cubic-bezier(.15,.73,.23,1)'},
      {transformOrigin:origin,scale:'1',opacity:1,offset:1}
    ],394,410)
  }
  let disposed=false
  function settle(){if(!disposed)done()}
  reveal.finished.then(settle,settle)
  return ()=>{disposed=true;animations.forEach(a=>a.cancel())}
}
