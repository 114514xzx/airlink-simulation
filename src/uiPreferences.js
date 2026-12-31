import {useSyncExternalStore} from 'react'

const key='airlink.appearance.v1'
const setupKey='airlink.setup.v1'
export function needsSetup(){
  try{return localStorage.getItem(setupKey)!=='done'}catch{return true}
}
export function markSetup(done){
  try{
    if(done)localStorage.setItem(setupKey,'done')
    else localStorage.removeItem(setupKey)
  }catch{/* With storage disabled the current session still works. */}
}
export const standardLook={blur:28,glint:true,reduce:false}
let look=standardLook
try{
  const stored=JSON.parse(localStorage.getItem(key))
  if(stored&&Number.isInteger(stored.blur)&&stored.blur>=10&&stored.blur<=44)
    look={blur:stored.blur,glint:!!stored.glint,reduce:!!stored.reduce}
}catch{}
function reflect(){
  const root=document.documentElement
  root.style.setProperty('--glass-radius',look.blur+'px')
  root.toggleAttribute('data-no-glint',!look.glint)
  root.toggleAttribute('data-reduced',look.reduce)
}
reflect()
const listeners=new Set()
export function changeLook(values,persist=true){
  look={...look,...values}
  if(persist)try{localStorage.setItem(key,JSON.stringify(look))}catch{}
  reflect()
  for(const listener of listeners)listener()
}
function subscribe(listener){listeners.add(listener);return ()=>listeners.delete(listener)}
export const useLook=()=>useSyncExternalStore(subscribe,()=>look)
export let settingsVisible=false
export function markSettings(visible){settingsVisible=visible}
