// Sparse shoulder pose-space deformation (millimetres). Only free
// vertices are stored. Motion of both attachment frames stays analytic.
import {volume6,clearance} from './soft-tissue.js'
import {rowIndex} from './asset-data.js'
import {limits,constrain} from './shoulder-rig.js'
import {Vector3} from './vendor/three.module.min.js'
export const cachePath='./assets/shoulder-volume.bin'
export const femCaches={
 active:['./assets/shoulder-active.bin',2],
 passive:['./assets/shoulder-passive.bin',3]
}
const precision=64
const grid=[],knots=[]
export const samples=[]
for(let e=0;e<=180;e+=e<120?4:2){
 const {minPlane,maxPlane,minRoll,maxRoll}=limits(e)
 const rows=[]
 for(const plane of [...new Set([minPlane,minPlane*2/3,minPlane/3,0,20,40,65,90,maxPlane])]){
   const id=samples.length
   for(const roll of [minRoll,0,maxRoll])samples.push({elevation:e,plane,roll})
   rows.push({plane,id})
 }
 grid.push(rows)
 knots.push(e)
}
const a=new Vector3(),b=new Vector3()
function transport(p,j,t,seated=false){
 const i=j*3
 const from=t[p.from],to=t[p.to]
 a.fromArray(seated&&(!p.w[j]||p.w[j]===255)?p.boneRest:p.rest,i);b.copy(a)
 if(from)a.applyQuaternion(from.q).add(from.offset)
 if(to)b.applyQuaternion(to.q).add(to.offset)
 const w=p.w[j]/255
 return a.lerp(b,p.id==='supra'||p.id==='sub'?w*w*w:w)
}
export function format(parts,version=1){
 let stride=0,tag=2166136261
 function hash(i){tag=Math.imul(tag^i,16777619)>>>0}
 for(const {part:p,start} of parts){
   hash(start)
   for(const c of p.id)hash(c.charCodeAt(0))
   for(const v of p.w){hash(v);if(v&&v!==255)stride+=3}
   for(const v of p.rest)hash(Math.round(v*128))
 }
 for(const p of samples)for(const v of Object.values(p))hash(Math.round(v*1000))
 return {stride,header:new Uint32Array([0x31564353,version,tag,stride,samples.length,precision])}
}
export function encode(parts,frame,surface,stride){
 const out=new Int16Array(stride)
 let k=0
 for(const {part:p,start} of parts)for(let j=0;j<p.w.length;j++){
   if(!p.w[j]||p.w[j]===255)continue
   const t=transport(p,j,frame)
   for(let c=0;c<3;c++){
     const v=Math.round((surface[start+3*j+c]-t.getComponent(c))*precision)
     if(!Number.isFinite(v)||Math.abs(v)>32767)throw Error('Shoulder residual overflow')
     out[k++]=v
   }
 }
 if(k!==stride)throw Error('Shoulder sample layout')
 return out
}
function planesAt(row,p,limit){
 // Boundary planes follow the ROM envelope. This avoids a discontinuity
 // between a negative direction and the coronal plane near 157 degrees.
 if(p<0){
   if(row[0].plane===0)return [row[0],row[0],0]
   const x=3*(1-p/limit.minPlane),i=Math.min(2,Math.floor(x))
   return [row[i],row[i+1],x-i]
 }
 if(p>90){
   const b=row.at(-1)
   return [b.plane===90?b:row.at(-2),b,(p-90)/(limit.maxPlane-90)]
 }
 const j=row.findIndex(pt=>pt.plane>=p)
 if(row[j].plane===p)return [row[j],row[j],0]
 return [row[j-1],row[j],(p-row[j-1].plane)/(row[j].plane-row[j-1].plane)]
}
// Blending two substantially different rotations can shorten the deltoid
// belly. Limit the resulting volume drift without moving the attachments
// or reducing existing clearance from the humeral head.
function restoreBelly(p,x,frame,field){
 const target=p.volume,g=p.correction
 const {q,offset}=frame.arm
 const inverse=q.clone().invert()
 for(let pass=0;pass<4;pass++){
   const error=target-volume6(p,x)
   const missing=error-Math.sign(error)*Math.abs(target)*.035
   if(missing*error<=0)break
   let norm=0
   for(let j=0;j<p.w.length;j++)if(p.w[j]&&p.w[j]!==255)
     norm+=a.fromArray(g,j*3).lengthSq()
   const scale=.87*missing/Math.max(1,norm)
   for(let j=0;j<p.w.length;j++){
     if(!p.w[j]||p.w[j]===255)continue
     const i=3*j
     a.fromArray(x,i).sub(offset).applyQuaternion(inverse)
     const before=clearance(field,a.x,a.y,a.z)
     b.fromArray(g,i).multiplyScalar(scale).clampLength(0,1.25)
     a.add(b.applyQuaternion(inverse))
     if(clearance(field,a.x,a.y,a.z)<Math.min(.9,before))continue
     b.applyQuaternion(q)
     x[i]+=b.x;x[i+1]+=b.y;x[i+2]+=b.z
   }
 }
}
export function blendShoulder(input,add){
 const {elevation:e,plane:p,roll:r}=constrain(input)
 const limit=limits(e),b=Math.max(1,knots.findIndex(x=>x>=e)),a=b-1
 const blend=(e-knots[a])/(knots[b]-knots[a]),roll=r/(r<0?limit.minRoll:limit.maxRoll)
 for(const [row,ew] of [[grid[a],1-blend],[grid[b],blend]]){
   if(!ew)continue
   const [x,y,u]=planesAt(row,p,limit)
   for(const [pt,w] of [[x,ew*(1-u)],[y,ew*u]]){
     add(pt.id+1,w*(1-roll))
     add(pt.id+(r<0?0:2),w*roll)
   }
 }
}
export function decode(parts,buffer,fields,version=1,seated=false){
 const {header,stride}=format(parts,version)
 const row=rowIndex(buffer,header.byteLength,2*stride,samples)
 if(new Uint32Array(buffer,0,header.length).some((v,k)=>header[k]!==v))
   throw Error('Shoulder cache and rig do not match')
 const data=new Int16Array(buffer,header.byteLength)
 const delta=new Float32Array(stride)
 const arm=fields.find(f=>f.key==='arm')
 return (input,frame,src,out)=>{
   out.set(src)
   delta.fill(0)
   function add(i,w){
     if(!w)return
     const gain=w/precision,offset=row(i)*stride
     for(let c=0;c<stride;c++)delta[c]+=data[offset+c]*gain
   }
   blendShoulder(input,add)
   let k=0
   for(const {part,start} of parts)for(let j=0;j<part.w.length;j++){
     // In the viewer, restore volume against the final rigid patches.
     // During baking, retain the reference atlas for the FE basis.
     const t=transport(part,j,frame,seated),i=start+j*3
     if(!part.w[j]||part.w[j]===255){
       t.toArray(out,i)
       continue
     }
     out[i]=t.x+delta[k++]
     out[i+1]=t.y+delta[k++]
     out[i+2]=t.z+delta[k++]
   }
   for(const {part,start} of parts)if(part.id.startsWith('delt')||part.id==='major')
     restoreBelly(part,out.subarray(start,start+part.rest.length),frame,arm)
   return out
 }
}
