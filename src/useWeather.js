import {useEffect,useRef,useState} from 'react'
import {toast} from 'sonner'

// An explicit import of model wind. Never poll a service during playback.
export function useWeather(point,update,limit){
  const [loading,setLoading]=useState(false)
  const request=useRef(null)
  useEffect(()=>()=>request.current?.abort(),[])
  async function getWeather(){
    const controller=new AbortController()
    request.current=controller
    const timeout=setTimeout(()=>controller.abort('timeout'),7500)
    setLoading(true)
    try{
      const [lat,lng]=point()
      const url='https://api.open-meteo.com/v1/forecast?latitude='+lat.toFixed(4)+'&longitude='+lng.toFixed(4)+'&current=wind_speed_10m,wind_direction_10m&wind_speed_unit=ms&timezone=Asia%2FShanghai'
      const response=await fetch(url,{signal:controller.signal})
      if(!response.ok)throw new Error('weather')
      const {current}=await response.json()
      if(!Number.isFinite(current.wind_speed_10m)||current.wind_speed_10m<0||!Number.isFinite(current.wind_direction_10m)||!current.time)throw new Error('missing')
      if(current.wind_speed_10m>limit){toast.warning('当地风速超过滑块量程，已保留当前参数');return}
      const next={wind:Math.round(current.wind_speed_10m*10)/10,dir:Math.round(current.wind_direction_10m)%360,weather:current.time.replace('T',' ').slice(5)}
      if(!controller.signal.aborted){update(next);toast.success('已导入当地风况')}
    }catch{
      if(!controller.signal.aborted||controller.signal.reason==='timeout')toast.warning('暂时无法读取当地风况，已保留当前参数')
    }finally{
      clearTimeout(timeout);setLoading(false)
    }
  }
  return {getWeather,loading}
}
