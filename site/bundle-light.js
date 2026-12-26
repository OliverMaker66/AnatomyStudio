import {BufferAttribute,Vector3,MathUtils} from './vendor/three.module.min.js'

// A closed mesh has a rim turning down into each artificial subdivision.
// Estimate a shared tangent from exposed neighbours across that rim. Keep
// the original normals for the solver, picking and isolated inspection.
const {smoothstep}=MathUtils
const p=new Vector3(),q=new Vector3(),mean=new Vector3(),n=new Vector3()

function bind(meshes,strength){
 const samples=[],edges=[],buffers=[]
 for(const o of meshes){
   const deltoid=/Acromial part of deltoid|Scapular spinal part of deltoid/.test(o.name)
   const {position,normal,finish}=o.geometry.attributes
   const join=new BufferAttribute(new Float32Array(position.count*4),4)
   o.geometry.setAttribute('bundleJoin',join)
   o.material.defines.BUNDLE_JOIN=1
   buffers.push(join)
   for(let j=0;j<position.count;j++)samples.push({deltoid,position,normal,finish,join,j})
 }
 // Bind in the calibrated standing frame. Unrelated surfaces meeting
 // during elevation must not acquire new smoothing links.
 const surface=samples.filter(s=>s.finish.getY(s.j)>.5)
 for(const s of samples){
   p.fromBufferAttribute(s.position,s.j)
   const near=[]
   let shared=false
   for(const t of surface){
     if(p.distanceToSquared(q.fromBufferAttribute(t.position,t.j))>24*24)continue
     near.push(t)
     if(s.position!==t.position)shared=true
   }
   if(shared)edges.push({s,near})
 }
 return (gain=strength,cap=0)=>{
   for(const {s,near} of edges){
     const {position,normal,finish,join,j}=s
     p.fromBufferAttribute(position,j)
     mean.set(0,0,0)
     let total=0,exposure=0,across=0,contact=0
     for(const t of near){
       const d=p.distanceToSquared(q.fromBufferAttribute(t.position,t.j))
       if(d>=22*22)continue
       const light=t.finish.getY(t.j)
       const w=(1-d/(22*22))**2*smoothstep(light,.3,.9)
       if(t.position!==position){
         across=Math.max(across,w)
         if(cap&&s.deltoid&&t.deltoid)contact=Math.max(contact,w)
       }
       mean.addScaledVector(n.fromBufferAttribute(t.normal,t.j),w)
       total+=w;exposure+=w*light
     }
     if(!across){join.setXYZW(j,0,0,0,0);continue}
     mean.normalize()
     n.fromBufferAttribute(normal,j)
     // Fade as the two sheets part or the surface turns to its deep side.
     // Both heads roll under at their common seam. Use their shared
     // tangent only at close contact, retaining isolated mesh normals.
     const edge=cap*smoothstep(contact,.01,.46)
     const blend=(gain+(1.-gain)*edge)*smoothstep(across,.015,.48-.28*edge)*smoothstep(n.dot(mean),-.72-.26*edge,.12-.7*edge)
     const light=blend*Math.max(0,exposure/total-finish.getY(j))
     mean.sub(n).multiplyScalar(blend)
     join.setXYZW(j,mean.x,mean.y,mean.z,light)
   }
   for(const buffer of buffers)buffer.needsUpdate=true
 }
}

export function bindBundleLight(group){
 const result={}
 for(const side of ['right','left']){
   const part=id=>group.find(pair=>pair.part?.id===id)[side]
   const back=bind(['upper','middle','lower'].map(part),.75)
   const shoulder=bind(['deltA','deltM','deltP'].map(part),.45)
   result[side[0]]=(e=0,plane=0,roll=0)=>{
     back()
     const contact=roll||plane<0?0:smoothstep(e,92,115)*(1-smoothstep(e,122,153))*(1-smoothstep(plane,6,48))
     shoulder(.45+.32*smoothstep(e,18,73)*(1-smoothstep(e,128,176)),contact)
   }
   result[side[0]]()
 }
 return result
}

// Both surfaces are in the same femur frame. Shade only facing points
// across the posterior fold, never the front of the stretched tendon.
export function bindFoldLight(parts){
 const sides={}
 for(const side of ['left','right']){
   const buffers=[],thigh=[],calf=[]
   for(const pair of parts){
     const id=pair.part.id,lower=id==='gl'||id==='gm'
     if(!lower&&id!=='bl'&&id!=='sm')continue
     const mesh=pair[side],g=mesh.geometry
     const {rest,position,normal}=g.attributes
     const join=new BufferAttribute(new Float32Array(4*rest.count),4)
     g.setAttribute('bundleJoin',join)
     mesh.material.defines.BUNDLE_JOIN=1
     buffers.push(join)
     for(let i=0;i<rest.count;i++){
       const h=rest.getY(i)
       if(lower?h>295&&h<465:h>428&&h<640)
         (lower?calf:thigh).push({position,normal,join,i,z:0})
     }
   }
   sides[side[0]]=(e=0)=>{
     for(const b of buffers){b.array.fill(0);b.needsUpdate=true}
     const strength=.29*smoothstep(e,45,111)
     if(!strength)return
     for(const b of calf)b.z=b.position.getZ(b.i)
     for(const a of thigh){
       p.fromBufferAttribute(a.position,a.i)
       n.fromBufferAttribute(a.normal,a.i)
       for(const b of calf){
         if(Math.abs(b.z-p.z)>=24)continue
         q.fromBufferAttribute(b.position,b.i).sub(p)
         const d2=q.lengthSq()
         if(d2>=24*24)continue
         const distance=Math.sqrt(d2)
         q.multiplyScalar(1/Math.max(1,distance))
         const facing=smoothstep(n.dot(q),-.15,.66)*smoothstep(-mean.fromBufferAttribute(b.normal,b.i).dot(q),-.15,.66)
         const shade=-strength*facing*(1-smoothstep(distance,3,24))
         if(shade<a.join.getW(a.i))a.join.setW(a.i,shade)
         if(shade<b.join.getW(b.i))b.join.setW(b.i,shade)
       }
     }
   }
 }
 return sides
}
