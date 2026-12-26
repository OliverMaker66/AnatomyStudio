// Two-degree relief keys, relative to the humerus. Fractional plane
// and roll coordinates follow the shrinking workspace near the apex.
import {Vector3,MathUtils} from './vendor/three.module.min.js'
import {constrain,limits} from './shoulder-rig.js'
import {rowIndex} from './asset-data.js'
import {guardFaces} from './shoulder-surface.js'
const bell=(x,y,z)=>Math.exp(-x*x-y*y-z*z)
const planes=[0,10,20,30,40,52.5,65,77.5,90]
const grid=[]
export const reliefPoses=[]
for(let elevation=0;elevation<=180;elevation+=2){
 const {minPlane:a,maxPlane:b,minRoll:l,maxRoll:r}=limits(elevation)
 const row=[]
 for(const plane of new Set([a,a*2/3,a/3,...planes,b])){
   row.push({plane,id:reliefPoses.length})
   for(const roll of [l,l*.5,0,r*.5,r])reliefPoses.push({elevation,plane,roll})
 }
 grid.push(row)
}
export function reliefAxis(input,arm){
 const {plane,elevation}=input
 const smooth=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)}
 const rear=smooth(-plane/35)*smooth((elevation-40)/35)
 const high=smooth((elevation-97)/58)
 const tilt=.83-.30*rear-.08*high
 return new Vector3(-tilt,1,-.25-.35*(high+(1-high)*rear)).normalize().applyQuaternion(arm.q)
}
export function blendRelief(input,add){
 const {elevation:e,plane:p,roll}=constrain(input)
 const {minPlane:a,maxPlane:b,minRoll:l,maxRoll:r}=limits(e)
 const y=e/2,lo=Math.floor(y),v=2+2*roll/(roll<0?-l:r),j=Math.min(3,Math.floor(v)),u=v-j
 for(let i=lo;i<=Math.ceil(y);i++){
   const row=grid[i],limit=limits(i*2)
   const x=p<0?p/a*limit.minPlane:p>90?90+(p-90)/(b-90)*(limit.maxPlane-90):p
   let q=1
   while(q<row.length-1&&row[q].plane<x)q++
   const start=row[q-1],end=row[q]
   const s=Math.min(1,Math.max(0,(x-start.plane)/(end.plane-start.plane)))
   const w=1-Math.abs(y-i)
   for(const pt of [start,end]){
     const t=w*(pt===start?1-s:s)
     if(t*(1-u))add(pt.id+j,t*(1-u))
     if(t*u)add(pt.id+j+1,t*u)
   }
 }
}

export function reliefOffsets(rows){
 const parts=rows.filter(({part})=>['deltM','deltP','triLat'].includes(part.id))
 const offsets=[]
 for(const {mobile,start} of parts)for(let j=0;j<mobile.length;j++)if(mobile[j])offsets.push(start+3*j)
 return {parts,offsets}
}

export function reliefHeader(tag,size){
 return [0x31464c52,1,tag,reliefPoses.length,size,128]
}

export function decodeRelief(layout,rows,buffer){
 const {parts,offsets}=reliefOffsets(rows)
 const header=reliefHeader(layout.header[2],offsets.length),bytes=4*header.length
 const sampleRow=rowIndex(buffer,bytes,2*offsets.length,reliefPoses)
 if(new Uint32Array(buffer,0,header.length).some((v,j)=>v!==header[j]))
   throw Error('Incompatible deltoid relief data')
 const shape=insertionStroke(rows)
 const values=new Int16Array(buffer,bytes),d=new Float32Array(offsets.length)
 // Span the interval between the two heads without translating their
 // tendons. These are mesh-local vertices along the facing borders.
 const long=rows.find(r=>r.part.id==='triLong')
 const guarded=offsets.slice()
 for(let j=0;j<long.mobile.length;j++)if(long.mobile[j])guarded.push(long.start+3*j)
 const delta=new Float32Array(3*guarded.length),guard=guardFaces([...parts,long],guarded,true,true)
 function border(row,weights,x,y,z){
   const ids=Object.entries(weights).map(([j,w])=>{
     const k=guarded.indexOf(row.start+3*Number(j))
     if(k<0)throw Error('Invalid triceps border')
     return [k*3,w]
   })
   const vector=new Vector3()
   return (arm,gain)=>{
     vector.set(x,y,z).applyQuaternion(arm.q).multiplyScalar(gain)
     for(const [i,w] of ids){
       delta[i]+=vector.x*w
       delta[i+1]+=vector.y*w
       delta[i+2]+=vector.z*w
     }
   }
 }
 const lateralEdge=border(parts.find(r=>r.part.id==='triLat'),
   {368:1,352:.8,355:.75,353:.55,326:.5,364:.4,340:.3},10,0,-3)
 const longEdge=border(long,{201:.8,188:1,190:1,179:1,192:.8,200:.45,162:.2},-6,1,1)
 const innerEdge=border(long,{201:1,188:.9,190:.7,179:1,192:.45,200:.35,235:.55,177:.25},-2,5,2)
 // Let the distal rim of the posterior deltoid drape over the
 // humerus, tapering to zero at its immobile insertion.
 const rear=rows.find(r=>r.part.id==='deltP'),rim=[]
 for(let j=0;j<rear.mobile.length;j++)if(rear.mobile[j]){
   const [x,y,z]=rear.part.rest.subarray(3*j,3*j+3)
   const w=bell((x+221)/9,(y-1262)/14,(z+41)/6)
   if(w>.001)rim.push([3*offsets.indexOf(rear.start+j*3),w])
 }
 const edge=new Vector3()
 // During cross-body reach and extension the contact patch travels
 // across the inner face of the deltoid between sampled planes.
 const strokes=parts.filter(r=>r.part.id!=='triLat').map(({part,mobile,start})=>{
   const mid=part.id==='deltM'
   const [x,y,z]=mid?[-204,1331,-6]:[-201,1316,-56]
   const brush=[]
   for(let j=0;j<mobile.length;j++)if(mobile[j]){
     const [a,b,c]=part.rest.subarray(3*j,3*j+3)
     const w=Math.exp(-(((a-x)/14)**2+((b-y)/22)**2+((c-z)/13)**2))
     if(w>.005)brush.push([offsets.indexOf(start+3*j),w])
   }
   return ({plane,elevation,roll})=>{
     const {smoothstep:s}=MathUtils
     const amount=mid?
       10*s(plane,90,106)*s(elevation,25,50)*(1-s(elevation,68,100)):
       2*s(-plane,22,55)*s(elevation,46,72)*(1-s(elevation,90,125))
     const gain=amount*s(-roll,5,29)
     if(gain)for(const [i,w] of brush)d[i]+=gain*w
   }
 })
 function add(index,weight){
   const start=sampleRow(index)*d.length
   for(let j=0;j<d.length;j++)d[j]+=values[start+j]*(weight/header[5])
 }
 return (input,arm,points,reference)=>{
   shape(input,arm,points)
   d.fill(0)
   blendRelief(input,add)
   const pose=constrain(input)
   for(const stroke of strokes)stroke(pose)
   const axis=reliefAxis(pose,arm)
   for(let j=0;j<d.length;j++){
     delta[3*j]=axis.x*d[j]
     delta[3*j+1]=axis.y*d[j]
     delta[3*j+2]=axis.z*d[j]
   }
   edge.set(-1.2,-1,-3).applyQuaternion(arm.q)
   for(const [i,w] of rim){
     delta[i]+=edge.x*w
     delta[i+1]+=edge.y*w
     delta[i+2]+=edge.z*w
   }
   delta.fill(0,3*d.length)
   const {smoothstep:s}=MathUtils
   const reach=s(pose.elevation,22,70)*s(pose.plane,-40,0)*(1-s(Math.abs(pose.roll),0,23))
   const front=s(pose.plane,42,90),high=s(pose.elevation,145,175)
   const middle=s(pose.elevation,55,86)*(1-s(pose.elevation,112,142))
   lateralEdge(arm,reach*(1-.28*front))
   longEdge(arm,reach*(1-.55*front))
   innerEdge(arm,reach*(middle+high)*(1-front))
   guard(points,delta,reference)
 }
}


// Carry the lateral head behind the fixed deltoid insertion. The second
// lobe broadens the deep edge as the arm reaches overhead. All coordinates
// describe the original right-arm mesh, in mm.
export function insertionStroke(rows){
 const {part,start,mobile}=rows.find(r=>r.part.id==='triLat')
 const brush=[]
 for(let j=0;j<mobile.length;j++){
   if(!mobile[j])continue
   const [x,y,z]=part.rest.subarray(3*j,3*j+3)
   const distal=6.2*bell((x+215)/21,(y-1260)/26,(z+40)/15)
   const deep=8.5*bell((x+190)/16,(y-1297)/18,(z+68)/18)
   if(distal+deep>.001)brush.push({i:start+j*3,distal,deep})
 }
 const back=new Vector3()
 return (input,arm,points)=>{
   const high=MathUtils.smoothstep(input.elevation,149,177)
   back.set(0,0,-1).applyQuaternion(arm.q)
   for(const {i,distal,deep} of brush){
     const w=distal+high*deep
     points[i]+=back.x*w
     points[i+1]+=back.y*w
     points[i+2]+=back.z*w
   }
 }
}
