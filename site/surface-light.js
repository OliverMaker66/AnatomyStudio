import {constrain} from './shoulder-rig.js'
import {asset} from './asset-data.js'

// Standing registration is shared. Sample each moving side independently.
export const planes=[-90,-45,0,45,90,122]
export const step=30
export const poses=[null]
for(let elevation=0;elevation<=180;elevation+=step)
 for(const plane of planes)poses.push({elevation,plane,roll:0})
for(let e=0;e<=120;e+=step)poses.push({e,trim:0})
export const kneeStart=poses.findIndex(p=>p&&'e' in p)
const angles=poses.slice(1,kneeStart).map(p=>constrain(p).plane)
// Limits narrow near the end of the arc. Samples at the limits can
// coincide; interpolate between their actual directions on each row.
function span(row,plane){
 const first=row*planes.length,last=first+planes.length-1
 let i=first
 while(i<last-1&&angles[i+1]<plane)i++
 const gap=angles[i+1]-angles[i]
 return [i+1,gap?Math.min(1,Math.max(0,(plane-angles[i])/gap)):0]
}

// Each row stores only the vertices whose original (pre-registration)
// occlusion is too dark. The first column is always the standing atlas.
export async function loadSurfaceLight(objects){
 const bytes=new Uint8Array(await asset('surface-light.bin'))
 const words=new Uint16Array(bytes.buffer)
 if(words[0]!==0x4c53||words[1]!==2||words[2]!==objects.length||words[3]!==poses.length)
   throw Error('Surface light version mismatch')
 const targets={shoulder:{l:[],r:[]},knee:{l:[],r:[]}}
 let k=4
 while(k<words.length){
   const id=words[k++],count=words[k++],n=words[k++],flags=words[k++]
   const leg=flags&1,side=flags&2?'l':'r',contact=flags&4
   const o=objects[id],finish=o?.geometry.attributes.finish
   const indices=words.subarray(k,k+n)
   k+=n
   const end=k*2+n*(leg?poses.length-kneeStart+1:kneeStart)
   if(!o?.userData.mus||!n||finish.count!==count||indices[n-1]>=count||end>bytes.length||flags>7)
     throw Error('Surface light mesh mismatch')
   const light=bytes.subarray(k*2,end)
   k=Math.ceil(end/2)
   targets[leg?'knee':'shoulder'][side].push({o,finish,indices,light,contact})
 }
 function update(joint,side,pose){
   let lo=0,hi=0,h=0,u=0,w=0,v=0
   if(pose&&joint==='shoulder'){
     const {elevation,plane}=constrain(pose)
     const row=Math.min(180/step-1,Math.floor(elevation/step))
     ;[lo,u]=span(row,plane)
     ;[hi,w]=span(row+1,plane)
     h=1
     v=elevation/step-row
   }else if(pose){
     const f=Math.min(120,Math.max(0,pose.e))/step
     lo=1+Math.min(120/step-1,Math.floor(f))
     hi=lo+1
     v=f-(lo-1)
   }
   for(const {o,finish,indices,light,contact} of targets[joint][side]){
     // Supply a separate reference inside the moving patellar band.
     // Its final shading still comes from the live bone contact solver.
     const dst=contact&&pose?(o.userData.contactLight??=finish.array.slice()):finish.array
     const n=indices.length
     for(let i=0;i<n;i++){
       const a=lo*n+i,b=hi*n+i
       const first=light[a]+u*(light[a+h*n]-light[a])
       const last=light[b]+w*(light[b+h*n]-light[b])
       dst[indices[i]*2+1]=Math.round(first+(last-first)*v)
     }
     finish.needsUpdate=true
   }
 }
 for(const joint in targets)for(const side of ['l','r'])update(joint,side,null)
 return update
}
