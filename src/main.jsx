import React from 'react'
import {createRoot} from 'react-dom/client'
import {MotionConfig} from 'motion/react'
import City from './City'
import {useLook} from './uiPreferences'
import {prepareMaps} from './mapSources'
import 'leaflet/dist/leaflet.css'
import '../assets/fonts/cn.css'
import './styles.css'
import './tencent.css'
import './city.css'
import './interface.css'

function Shell(){
  const look=useLook()
  return <MotionConfig reducedMotion={look.reduce?'always':'user'}><City/></MotionConfig>
}

prepareMaps().then(()=>createRoot(document.getElementById('root')).render(<Shell/>))
