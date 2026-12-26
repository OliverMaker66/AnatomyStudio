import {Vector3,MathUtils} from './vendor/three.module.min.js'
import {guardFaces} from './shoulder-surface.js'
import {constrain,limits} from './shoulder-rig.js'
const {smoothstep:s}=MathUtils

export function fitAxis({plane,elevation},arm){
 const lean=s(plane,8,88)*.62-.11-.24*s(elevation,120,170)-1.65*s(-plane,4,53)
 return new Vector3(-1,.1,lean).normalize().applyQuaternion(arm.q)
}
export function fitOffsets(rows){
 const parts=rows.filter(r=>['lat','chestA','chestS','deltA','deltP','biLong','biShort','coraco','triLat','triLong'].includes(r.part.id))
 const offsets=[]
 for(const {start,mobile} of parts)for(let j=0;j<mobile.length;j++)if(mobile[j])offsets.push(start+j*3)
 return {parts,offsets}
}
export function fitWeights(input,add){
 const {plane:p,elevation:e,roll}=constrain(input)
 const first=Math.floor(e/2),u=e/2-first
 const bridge=Math.max(s(p,40,60)*(1-s(p,70,90)),s(p,0,18)*(1-s(p,22,40)))
 const w=(1-.9*bridge)*(1-s(Math.abs(roll),0,22))*(1-s(p,90,110))
 function track(start,k){
   if(!(w*k))return
   add(start+first,w*k*(1-u))
   if(u)add(start+first+1,w*k*u)
 }
 if(p<0){
   const v=p/limits(e).minPlane
   track(273,v);track(0,1-v)
 }else if(p<40){
   track(0,1-p/40);track(91,p/40)
 }else{
   const v=Math.min(1,(p-40)/50)
   track(91,1-v);track(182,v)
 }
}
export function fitShoulder(rows,buffer,tag){
 const {parts,offsets}=fitOffsets(rows)
 const size=offsets.length
 const header=[0x31544946,1,tag,364,size,128]
 if(![273,364].includes((buffer.byteLength-24)/(2*size))||
    new Uint32Array(buffer,0,6).some((v,j)=>v!==header[j]))
   throw Error('Incompatible shoulder contour data')
 const values=new Int16Array(buffer,24),d=new Float32Array(size)
 const delta=new Float32Array(3*size),guard=guardFaces(parts,offsets,true,true)
 function add(i,w){
   if(i*size>=values.length)throw Error('Missing fit track')
   for(let j=0;j<size;j++)d[j]+=values[i*size+j]*(w/128)
 }
 return (input,arm,points,reference)=>{
   d.fill(0)
   fitWeights(input,add)
   const axis=fitAxis(constrain(input),arm)
   for(let j=0;j<size;j++){
     delta[3*j]=axis.x*d[j]
     delta[3*j+1]=axis.y*d[j]
     delta[3*j+2]=axis.z*d[j]
   }
   guard(points,delta,reference)
 }
}
