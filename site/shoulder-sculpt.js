import {shoulderSilhouette} from './shoulder-silhouette.js'
import {shoulderBlend} from './shoulder-blend.js'
import {shoulderProfile} from './shoulder-profile.js'
import {shoulderFlow} from './shoulder-flow.js'
import {fitShoulder} from './shoulder-fit.js'
import {repairShoulder} from './shoulder-repair.js'
import {shoulderContours} from './shoulder-contours.js'
import {decodeRelief} from './shoulder-relief.js'
import {constrain,limits} from './shoulder-rig.js'
import {guardFaces} from './shoulder-surface.js'

// Offsets in right-side world millimetres, before reflection. Tracks share
// the exact same free-vertex ordering as the surface guard.
function decoder(layout,buffer,fold){
 const stride=layout.offsets.length*3
 const header=[fold?0x31444c46:0x31504353,1,layout.header[2],364,layout.offsets.length,fold?128:24]
 const bytes=4*header.length
 const tracks=(buffer.byteLength-bytes)/(stride*(fold?2:1)*91)
 if((tracks!==4&&tracks!==3)||
    new Uint32Array(buffer,0,header.length).some((v,i)=>v!==header[i]))
   throw Error('Incompatible shoulder sculpt data')
 const keys=fold?new Int16Array(buffer,bytes):new Int8Array(buffer,bytes)
 const delta=new Float32Array(stride)
 function track(first,elevation,weight){
   if(!weight)return
   if(first>=tracks*91)throw Error('Missing sculpt track')
   const pos=elevation*.5,i=Math.floor(pos),u=pos-i
   const a=(first+i)*stride,b=u?a+stride:a
   const left=weight*(1-u),right=weight*u
   for(let k=0;k<stride;k++)delta[k]+=left*keys[a+k]+right*keys[b+k]
 }
 return (input,points,protect)=>{
   const {elevation:e,plane:p,roll}=constrain(input)
   // Free controls can depart from all four sculpted paths. Fade the
   // correction away from the sampled rotation and forward plane.
   const weight=1/(header[5]*(1+(roll/31)**2+(Math.max(0,p-90)/27)**2))
   delta.fill(0)
   if(p<0){
     const w=p/Math.min(-1,limits(e).minPlane)
     track(0,e,weight*(1-w))
     track(273,e,weight*w)
   }else if(p<40){
     track(0,e,weight*(1-p/40))
     track(91,e,weight*p/40)
   }else{
     const u=Math.min(1,(p-40)/50)
     track(91,e,weight*(1-u))
     track(182,e,weight*u)
   }
   // The long tendon must stay on the same side of the latissimus
   // even when the arm rotates away from the sampled plane.
   if(fold){
     // Beyond forward elevation the tendon swings past the opposite
     // edge. Return to the base route before cross-body adduction.
     const u=Math.min(1,Math.max(0,p-90)/16)
     const scale=(1-u*u*(3-2*u))/(weight*header[5]*(1+(roll/100)**2))
     for(let k=layout.tendonStart;k<layout.tendonEnd;k++)delta[k]*=scale
   }
   protect(points,delta)
 }
}

export function decodeSculpt(layout,buffer,rows,foldData,reliefData,fitData,repairData,flowData,blendData){
 const primary=decoder(layout,buffer,false)
 if(!foldData)return primary
 const relief=reliefData&&decodeRelief(layout,rows,reliefData)
 const fit=relief&&fitData&&fitShoulder(rows,fitData,layout.header[2])
 const repair=fit&&repairData&&repairShoulder(rows,repairData,layout.header[2])
 const contours=repair&&shoulderContours(rows)
 const silhouette=blendData&&shoulderSilhouette(rows)
 const blend=blendData&&shoulderBlend(rows,blendData,layout.header[2])
 const profile=flowData&&shoulderProfile(rows)
 const flow=flowData&&shoulderFlow(rows,flowData,layout.header[2])
 // Fold strokes use the first sculpt as their reference. Check them
 // against that surface, and leave all unrelated partitions untouched.
 const selected=rows.filter(({part})=>['lat','chestA','chestS','deltM','deltA','deltP','biLong','biShort','coraco','triLat','triLong'].includes(part.id))
 const offsets=[]
 let tendonStart,tendonEnd
 for(const {part,mobile,start} of selected){
   if(part.id==='biLong')tendonStart=3*offsets.length
   for(let i=0;i<mobile.length;i++)if(mobile[i])offsets.push(start+3*i)
   if(part.id==='biLong')tendonEnd=3*offsets.length
 }
 const fold=decoder({offsets,header:layout.header,tendonStart,tendonEnd},foldData,true)
 const protectFold=guardFaces(selected,offsets,true,true)
 let reference
 const applyFold=(points,delta)=>protectFold(points,delta,reference)
 return (input,points,protect,arm)=>{
   // Two individually small rotations can add up to a flipped face.
   reference??=new Float32Array(points.length)
   reference.set(points)
   primary(input,points,protect)
   fold(input,points,applyFold)
   relief?.(input,arm,points,reference)
   fit?.(input,arm,points,reference)
   repair?.(input,arm,points)
   contours?.(input,points)
   flow?.(input,arm,points)
   profile?.(input,arm,points)
   blend?.(input,arm,points)
   silhouette?.(input,arm,points)
 }
}
