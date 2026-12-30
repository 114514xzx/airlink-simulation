import React from 'react'
import {motion,useReducedMotion} from 'motion/react'
import {ResponsiveContainer,AreaChart,Area,XAxis,YAxis,Tooltip,ReferenceLine} from 'recharts'
import {pop} from './controls'

export function SpeedCurve({flow,color,onChange,series,speed}){
  const reduced=useReducedMotion()
  return <div className="curve" role="group" aria-label="模拟车流与车速曲线，点击曲线调整流量">
    <ResponsiveContainer width="100%" height="100%" minWidth={1}>
      <AreaChart data={series} margin={{top:5,right:6,left:6,bottom:3}}
        onClick={e=>{if(e?.activeIndex!=null&&series[e.activeIndex])onChange(series[e.activeIndex].flow)}}>
        <defs><linearGradient id="flow-wash" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#39e2ca" stopOpacity=".38"/><stop offset="100%" stopColor="#39e2ca" stopOpacity=".02"/></linearGradient></defs>
        <XAxis hide dataKey="flow" type="number" domain={[200,2400]}/>
        <YAxis hide domain={[0,90]}/>
        <Tooltip cursor={{stroke:'#d3e9ff66',strokeDasharray:'3 3'}} isAnimationActive={!reduced} animationDuration={100}
          content={({active,payload})=>active&&payload?.length?<div className="curve-tip">{payload[0].payload.flow} 辆/h · {payload[0].value} km/h</div>:null}/>
        <Area dataKey="speed" type="linear" fill="url(#flow-wash)" stroke="#51eacb" strokeWidth={2}
          activeDot={{r:4,fill:'#83ffe7'}} isAnimationActive={!reduced} animationDuration={450}/>
        <ReferenceLine x={1600} stroke="#ffad85" strokeDasharray="3 3"/>
      </AreaChart>
    </ResponsiveContainer>
    <motion.i aria-hidden="true" animate={{left:'calc(6px + (100% - 12px) * '+((flow-200)/2200)+')',
      top:'calc(5px + (100% - 8px) * '+(1-speed/90)+')',backgroundColor:color}} transition={pop}/>
  </div>
}
