import convert from 'coordtransform'
import {toLL} from './engine.js'

// Shared conversion between the offline street grid and provider coordinates.
const point=([lng,lat])=>({lng,lat})
export const toWgs=q=>point(convert.gcj02towgs84(q.lng,q.lat))
export function localPoint(xy){
  const [lat,lng]=toLL(xy)
  return point(convert.wgs84togcj02(lng,lat))
}
