import {paths} from './assets/knee-paths.js'

// Total muscle-tendon path excursion in the reference model. Hip flexed 90 degrees,
// ankle neutral, coupled knee motion. No independent axial correction or EMG.
export function excursion(id,degrees){
 const values=Object.hasOwn(paths,id)?paths[id]:null
 if(!values)return null
 const e=Math.max(0,Math.min(120,degrees)),i=Math.min(119,Math.floor(e))
 return (values[i]-values[0])+(values[i+1]-values[i])*(e-i)
}
export {paths}
