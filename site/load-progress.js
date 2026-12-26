import {watchLoad} from './asset-data.js'
import {english} from './i18n.js'

// Both the stage card and the small slider notice use the same meter.
// The native indeterminate state also covers startup before the manifest loads.
export function showLoad(box,title,group,mask=0,base=true){
 const label=document.createElement('label'),caption=document.createElement('span')
 const percent=document.createElement('b'),bar=document.createElement('progress')
 bar.max=100
 percent.setAttribute('aria-hidden','true')
 label.append(caption,percent,bar)
 box.replaceChildren(label)
 const language=document.getElementById('language')
 let preparing=false,slow=false,timer
 function refresh(){
   caption.textContent=slow?(english?'Slow network · Loading…':'网络较慢，正在加载…'):preparing?(english?'Preparing model…':'正在准备模型…'):title()
 }
 const stop=watchLoad(group,mask,base,value=>{
   clearTimeout(timer)
   slow=false
   preparing=value===100
   if(!preparing&&value!==null)timer=setTimeout(()=>{slow=true;refresh()},9000)
   if(value===null||preparing)bar.removeAttribute('value')
   else bar.value=value
   percent.textContent=value===null||preparing?'':value+'%'
   refresh()
 })
 language.addEventListener('change',refresh)
 return ()=>{
   clearTimeout(timer)
   stop()
   language.removeEventListener('change',refresh)
 }
}
