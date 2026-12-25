// SVG assets stay embedded for the offline entry. Only Motion renders icon elements.
import React from 'react'
import {motion} from 'motion/react'
import symbols from '../assets/symbols.svg?raw'
export function Symbols(){
  return <div style={{display:'none'}} aria-hidden="true" dangerouslySetInnerHTML={{__html:symbols}}/>
}
function glyph(name){
  return function Icon({size=20,className='',...props}){
    return <motion.svg viewBox="0 0 24 24" aria-hidden="true" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.85} strokeLinecap="round" strokeLinejoin="round" className={'glyph '+className} {...props}><use href={'#icon-'+name}/></motion.svg>
  }
}
export const ArrowUp=glyph('ArrowUp')
export const Car=glyph('Car')
export const Check=glyph('Check')
export const CheckCircle2=glyph('CheckCircle2')
export const ChevronDown=glyph('ChevronDown')
export const ChevronRight=glyph('ChevronRight')
export const CircleHelp=glyph('CircleHelp')
export const CloudDownload=glyph('CloudDownload')
export const Drone=glyph('Drone')
export const GripVertical=glyph('GripVertical')
export const History=glyph('History')
export const Layers=glyph('Layers')
export const ListRestart=glyph('ListRestart')
export const LoaderCircle=glyph('LoaderCircle')
export const LocateFixed=glyph('LocateFixed')
export const Map=glyph('Map')
export const MapPin=glyph('MapPin')
export const MapPinned=glyph('MapPinned')
export const Maximize=glyph('Maximize')
export const Maximize2=glyph('Maximize2')
export const Minimize=glyph('Minimize')
export const Minus=glyph('Minus')
export const Navigation=glyph('Navigation')
export const Package=glyph('Package')
export const Pause=glyph('Pause')
export const Play=glyph('Play')
export const Plus=glyph('Plus')
export const Radio=glyph('Radio')
export const RotateCcw=glyph('RotateCcw')
export const Route=glyph('Route')
export const ScanLine=glyph('ScanLine')
export const ShieldAlert=glyph('ShieldAlert')
export const SlidersHorizontal=glyph('SlidersHorizontal')
export const TriangleAlert=glyph('TriangleAlert')
export const VideoOff=glyph('VideoOff')
export const Waypoints=glyph('Waypoints')
export const Wind=glyph('Wind')
export const X=glyph('X')
