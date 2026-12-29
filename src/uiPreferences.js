import {useSyncExternalStore} from 'react'

const key='airlink.appearance.v1'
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
export function changeLook(values){
  look={...look,...values}
  try{localStorage.setItem(key,JSON.stringify(look))}catch{}
  reflect()
  for(const listener of listeners)listener()
}
function subscribe(listener){listeners.add(listener);return ()=>listeners.delete(listener)}
export const useLook=()=>useSyncExternalStore(subscribe,()=>look)
export let settingsVisible=false
export function markSettings(visible){settingsVisible=visible}
