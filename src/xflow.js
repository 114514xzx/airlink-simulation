import data from '../assets/xflow-4m.json' with {type:'json'}

export const xflow=data
export const bays=[
  {label:'前中',color:'#087c72',caseId:'U1'},
  {label:'左后',color:'#285ddb',caseId:'U2'},
  {label:'右后',color:'#a348c0',caseId:'U3'}
]
export const lastFrame=data.frames.length-1
export const toFrame=time=>Math.min(lastFrame,Math.max(0,Math.round(time*data.fps)))
export const colorStops=['#27359e','#1664ea','#19bddb','#90e5d4','#faf9cd','#ffc64a','#ff852f','#ee3829','#a90f47']
export const colorLimit=250
const decode=(text,Type)=>new Type(Uint8Array.from(atob(text),c=>c.charCodeAt(0)).buffer)
let cache
export function modelData(){
  if(!cache){
    const m=data.mesh
    cache={
      positions:Float32Array.from(decode(m.positions,Int16Array),n=>n/10000),
      indices:decode(m.indices,Uint16Array),node:decode(m.vertexNode,Uint16Array),
      values:decode(data.fields,Int16Array),count:m.nodeCount
    }
  }
  return cache
}

export function pressureField(index,bay){
  if(index.fields)return index.fields[bay]
  const {values,count}=modelData()
  const first=(index*3+bay)*count
  return values.subarray(first,first+count)
}
export function pressureColor(p){
  const f=Math.max(0,Math.min(1,.5+p/(2*colorLimit)))*(colorStops.length-1)
  const i=Math.min(Math.floor(f),colorStops.length-2)
  const channel=(s,n)=>Number.parseInt(s.slice(n,n+2),16)
  return [1,3,5].map(n=>Math.round(channel(colorStops[i],n)*(1-f+i)+channel(colorStops[i+1],n)*(f-i)))
}
