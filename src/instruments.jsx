import React from 'react'
import {motion,useReducedMotion} from 'motion/react'
import {DndContext,PointerSensor,KeyboardSensor,useSensor,useSensors,closestCenter} from '@dnd-kit/core'
import {SortableContext,verticalListSortingStrategy,useSortable,arrayMove,sortableKeyboardCoordinates} from '@dnd-kit/sortable'
import {CSS} from '@dnd-kit/utilities'
import {ResponsiveContainer,AreaChart,Area,XAxis,YAxis,Tooltip,ReferenceLine} from 'recharts'
import {toast} from 'sonner'
import {GripVertical,Check} from './icons'
import {STEP,speedFor,names} from './engine'
import {pop} from './controls'

function FleetRow({id,index,children}){
  const {attributes,listeners,setNodeRef,setActivatorNodeRef,transform,transition,isDragging}=useSortable({id})
  const reduced=useReducedMotion()
  return <div ref={setNodeRef} className={'fleet-row'+(isDragging?' lifting':'')}
    style={{transform:CSS.Translate.toString(transform),transition:reduced?'none':transition}}>
    <motion.div className="row-body" initial={reduced?false:{y:13,scale:.94,opacity:0}} animate={{y:0,scale:1,opacity:1}} transition={{...pop,delay:index*.045}}>
      <motion.button ref={setActivatorNodeRef} type="button" className="grip" {...attributes} {...listeners}
        whileTap={{scale:1.16}} aria-label={'调整 '+id+' 显示顺序'} title="拖动调整显示顺序"><GripVertical size={15}/></motion.button>
      {children}
    </motion.div>
  </div>
}

export function FleetOrder({order,setOrder,children}){
  const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:5}}),useSensor(KeyboardSensor,{coordinateGetter:sortableKeyboardCoordinates}))
  function drop({active,over}){
    if(!over||active.id===over.id)return
    setOrder(arrayMove(order,order.indexOf(active.id),order.indexOf(over.id)))
    toast.success('编队显示顺序已调整',{id:'fleet',action:{label:'撤销',onClick:()=>setOrder(order)}})
  }
  return <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={drop}
    accessibility={{screenReaderInstructions:{draggable:'按空格选择，用上下方向键排序，空格放下，Esc 取消。'}}}>
    <SortableContext items={order} strategy={verticalListSortingStrategy}>
      <div className="vehicles">{order.map((id,i)=><FleetRow key={id} index={i} id={id}>{children[names.indexOf(id)]}</FleetRow>)}</div>
    </SortableContext>
  </DndContext>
}

const curve=Array.from({length:45},(_,i)=>({flow:200+i*50,speed:speedFor(200+i*50)}))
export function SpeedCurve({flow,color,onChange,series=curve,speed=speedFor(flow)}){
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

export function Steps({s}){
  const done=s.phase==='end'
  return <ol className="steps" aria-label="任务进度">{STEP.map((title,i)=>{
    const active=i===s.step&&!done
    const completed=done?(s.confirmed||!i||i===2&&s.drones[0].done):s.step>i
    return <li key={title} className={completed?'finished':active?'current':''} aria-current={active?'step':undefined}>
      {i>0&&<span className="step-track"><motion.i animate={{scaleX:completed||active?1:0}} transition={{duration:.4}}/></span>}
      <motion.span className="dot" initial={false} animate={{scale:active?1.16:1}} transition={pop}>
        {completed&&<motion.span initial={{scale:.2}} animate={{scale:1}}><Check size={11}/></motion.span>}
        {active&&<motion.i className="step-halo" layoutId="step-halo" transition={pop}/>}
      </motion.span>
      {title}
    </li>
  })}</ol>
}
