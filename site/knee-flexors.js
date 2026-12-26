// Large turns of the hamstrings cannot be stored as the small 8-bit
// contact corrections. Bake free points in the same femur frame as the
// active solve, retaining both analytic attachment patches at every angle.
import {Vector3} from './vendor/three.module.min.js'
import {areaRatio,glideLayout} from './joint-glide.js'

const routed=['bl','bs','sm','st','gr','sa','band']
export function flexorLayout(parts){
 const selected=parts.filter(({part})=>routed.includes(part.id))
 const {poses,blend,offsets,header}=glideLayout('knee',selected)
 if(selected.length!==routed.length)throw Error('Missing knee flexors')
 return {poses,blend,offsets,header:[0x32584c46,header[2]|0,poses.length,offsets.length,256,-80,490,-30]}
}

// Normals of the thin deep surface can change rapidly between knots.
// Project only the affected triangle along its signed area gradient.
// Never change its pinned vertices or discard a whole frame of flexion.
export function kneeAreaGuard(parts,offsets){
 const mobile=new Set(offsets),tri=[]
 for(const {start,part} of parts){
   const f=part.indices
   for(let k=0;k<f.length;k+=3){
     const a=start+3*f[k],b=start+3*f[k+1],c=start+3*f[k+2]
     if(mobile.has(a)||mobile.has(b)||mobile.has(c))tri.push(a,b,c)
   }
 }
 const v=new Vector3(),normal=new Vector3(),grad=[new Vector3(),new Vector3(),new Vector3()]
 return (base,x)=>{
   for(let pass=0;pass<8;pass++){
     let ok=true
     for(let j=0;j<tri.length;j+=3){
       const a=tri[j],b=tri[j+1],c=tri[j+2]
       const ratio=areaRatio(base,x,a,b,c)
       if(ratio>=.015)continue
       ok=false
       normal.fromArray(base,b).sub(v.fromArray(base,a))
       normal.cross(grad[0].fromArray(base,c).sub(v))
       let norm=0
       for(let i=0;i<3;i++){
         const g=grad[i].set(0,0,0)
         if(!mobile.has(tri[j+i]))continue
         g.fromArray(x,tri[j+(i+1)%3]).sub(v.fromArray(x,tri[j+(i+2)%3])).cross(normal)
         norm+=g.lengthSq()
       }
       const gain=(.035-ratio)*normal.lengthSq()/Math.max(1e-12,norm)
       for(let i=0;i<3;i++){
         const at=tri[j+i]
         v.fromArray(x,at).addScaledVector(grad[i],gain).toArray(x,at)
       }
     }
     if(ok)return
   }
 }
}

export function decodeFlexors(parts,buffer){
 const {poses,blend,offsets,header}=flexorLayout(parts)
 const stride=3*offsets.length,skip=header.length*4
 if(buffer.byteLength!==skip+2*stride*poses.length||
    new Int32Array(buffer,0,header.length).some((x,i)=>x!==header[i]))
   throw Error('Incompatible knee flexor cache')
 const values=new Int16Array(buffer,skip)
 const dst=new Float32Array(stride)
 const protect=kneeAreaGuard(parts,offsets)
 let base
 return (input,surface)=>{
   base??=new Float32Array(surface.length)
   base.set(surface)
   dst.fill(0)
   blend(input,(index,w)=>{
     const start=index*stride,gain=w/header[4]
     for(let j=0;j<stride;j++)dst[j]+=values[start+j]*gain
   })
   for(let i=0;i<offsets.length;i++){
     const a=offsets[i],b=3*i
     surface[a]=dst[b]+header[5]
     surface[a+1]=dst[b+1]+header[6]
     surface[a+2]=dst[b+2]+header[7]
   }
   protect(base,surface)
 }
}
