// Post-process in the rig's own coordinate frame, before reflection.
// Regions with explicit sheet constraints keep those solutions intact.
import {MathUtils,Vector3,Quaternion} from './vendor/three.module.min.js'
import {seatTendon} from './knee-contact.js'
import {exclude,volume6} from './soft-tissue.js'
const {smoothstep,clamp}=MathUtils
const pt=new Vector3(),tmp=new Vector3()
function mobility(pair,i){
 const {part,kind,rest}=pair
 const y=rest[i+1]
 if(pair.hip&&pair.hip[i]===0&&pair.hip[i+1]===0&&pair.hip[i+2]===0&&y>720)return 0
 if(part){
   const w=part.w[i/3]
   if(part.kind==='ext'||part.kind==='calf')return part.id==='rf'?smoothstep(y,645,715)*(1-smoothstep(y,770,860)):0
   if(part.kind&&y>720)return 1-smoothstep(y,730,773)
   if(!w||w===255)return 0
   return Math.min(1,w/14,(255-w)/14)
 }
 if(kind==='neck')return smoothstep(y,1300,1370)*(1-smoothstep(y,1430,1480))
 if(kind==='cross')return smoothstep(y,1115,1180)*(1-smoothstep(y,1320,1370))
 if(kind==='hip')return smoothstep(y,560,650)*(1-smoothstep(y,800,840))
 return 0
}
function profile(pair){
 const {rest,part}=pair,indices=pair.right.geometry.index.array
 const x=part?.rest||rest
 const weight=Float32Array.from({length:x.length/3},(_,i)=>mobility(pair,3*i))
 const offsets=new Float32Array(x.length),sum=new Float32Array(weight.length)
 // Inverse edge length limits the influence of very long skinny faces.
 const factor=new Float32Array(indices.length)
 for(let k=0;k<indices.length;k++){
   const a=indices[k]*3,b=indices[k%3===2?k-2:k+1]*3
   factor[k]=1/Math.max(2,pt.fromArray(x,a).distanceTo(tmp.fromArray(x,b)))
   sum[a/3]+=factor[k]
   sum[b/3]+=factor[k]
 }
 return {indices,factor,weight,sum,correction:offsets}
}
function relaxFolds(pair,g,amount,passes){
 const x=pair.output,{indices:f,factor,weight,sum,correction:d}=g
 const initial=volume6(g,x)
 for(let pass=0;pass<passes;pass++){
   d.fill(0)
   for(let k=0;k<f.length;k++){
     const i=f[k]*3,j=f[k%3===2?k-2:k+1]*3
     const u=factor[k]
     for(let m=0;m<3;m++){
       const c=(x[j+m]-x[i+m])*u
       d[i+m]+=c;d[j+m]-=c
     }
   }
   for(let j=0;j<weight.length;j++){
     if(!weight[j]||!sum[j])continue
     const u=amount*weight[j]/sum[j],i=j*3
     x[i]+=u*d[i];x[i+1]+=u*d[i+1];x[i+2]+=u*d[i+2]
   }
 }
 // Recover only smoothing-induced loss, using the volume gradient. Do
 // not re-inflate collapsed folds or change bone attachment footprints.
 const lost=initial-volume6(g,x)
 let magnitude=0
 for(let i=0;i<x.length;i+=3)magnitude+=weight[i/3]*Math.sqrt(d[i]**2+d[i+1]**2+d[i+2]**2)
 const step=clamp(lost/Math.max(1,magnitude),-.8,.8)
 for(let i=0;i<x.length;i+=3){
   const u=step*weight[i/3]/Math.max(4,Math.sqrt(d[i]**2+d[i+1]**2+d[i+2]**2))
   x[i]+=u*d[i];x[i+1]+=u*d[i+1];x[i+2]+=u*d[i+2]
 }
}
// A lateral depth envelope covers the femoral shaft and quadriceps
// where the IT band slides over the outside of the thigh.
function lateralBand(group){
 const band=group.find(p=>p.part?.id==='band')
 const vl=group.find(p=>p.part?.id==='vl')
 const depth=new Float32Array(100*136),lift=depth.slice()
 return ()=>{
   const {output:x}=band
   depth.fill(0)
   for(let i=0;i<vl.output.length;i+=3){
     const v=vl.output
     const y=Math.round((v[i+1]-395)/4),z=Math.round((v[i+2]+133)/3)
     if(y<1||y>=135||z<1||z>=99)continue
     depth[y*100+z]=Math.max(depth[y*100+z],-v[i])
   }
   for(let i=100;i<depth.length;i++)depth[i]=Math.max(depth[i],depth[i-100]-1.85)
   for(let i=depth.length-101;i>=0;i--)depth[i]=Math.max(depth[i],depth[i+100]-1.85)
   for(let i=1;i<depth.length;i++)depth[i]=Math.max(depth[i],depth[i-1]-1.55)
   for(let i=depth.length-2;i>=0;i--)depth[i]=Math.max(depth[i],depth[i+1]-1.55)
   lift.fill(0)
   for(let i=0;i<x.length;i+=3){
     const y=(x[i+1]-395)/4,z=(x[i+2]+133)/3
     if(y<1||y>=135||z<1||z>=99)continue
     const u=y%1,v=z%1,k=100*(y|0)+(z|0)
     const r=(depth[k]*(1-v)+depth[k+1]*v)*(1-u)+(depth[k+100]*(1-v)+depth[k+101]*v)*u
     lift[k]=Math.max(lift[k],Math.min(14,r+2.5+x[i]))
   }
   // Transfer one continuous displacement through both surfaces of the
   // narrow band. Independent clamping flattens it to zero thickness.
   for(let i=100;i<lift.length;i++)lift[i]=Math.max(lift[i],lift[i-100]-.38)
   for(let i=lift.length-101;i>=0;i--)lift[i]=Math.max(lift[i],lift[i+100]-.38)
   for(let i=1;i<lift.length;i++)lift[i]=Math.max(lift[i],lift[i-1]-.32)
   for(let i=lift.length-2;i>=0;i--)lift[i]=Math.max(lift[i],lift[i+1]-.32)
   for(let i=0;i<x.length;i+=3){
     const y=(x[i+1]-395)/4,z=(x[i+2]+133)/3
     if(y<1||y>=135||z<1||z>=99)continue
     const u=y%1,v=z%1,k=100*(y|0)+(z|0)
     const d=(lift[k]*(1-v)+lift[k+1]*v)*(1-u)+(lift[k+100]*(1-v)+lift[k+101]*v)*u
     const materialY=band.part.rest[i+1]
     const gain=smoothstep(materialY,410,475)*(1-smoothstep(materialY,770,862))
     x[i]-=d*gain
   }
 }
}
export function makeContacts(group,rig,knee){
 const work=group.filter(p=>p.soft&&p.kind!=='chest'&&!['lat','lower','middle','upper'].includes(p.part?.id)).map(p=>[p,profile(p)])
 const band=knee?lateralBand(group):null
 const neutral={q:new Quaternion(),offset:new Vector3()}
 return function project(t){
   const fields=knee?[]:rig.fields.map(f=>{
     const tx=t[f.key]||neutral
     return [f,tx,tx.q.clone().invert()]
   })
   for(const [pair,g] of work){
     const {kind,part,output:x}=pair
     const peak=knee?kind==='hip'?1:smoothstep(t.local.e,0,95):smoothstep(t.upward,0,44)
     const amount=kind==='hip'?.4:kind==='neck'?.35:part?.id==='serratus'?.26:.32
     if(peak>0&&part?.id!=='band')relaxFolds(pair,g,peak*amount,kind==='hip'?5:4)
     if(knee){
       if(part)seatTendon(part,t.local,x)
       continue
     }
     for(let i=0;i<x.length;i+=3){
       const u=g.weight[i/3]
       if(!u)continue
       pt.fromArray(x,i)
       if(part?.id==='rMajor'||part?.id==='rMinor'){
         rig.chest(pt)
         // In the overhead range the muscle spans multiple ribs.
         // Carry the sheet outward together where it turns laterally.
         const arc=part.id==='rMajor'?smoothstep(t.upward,18,42)*smoothstep(-pt.x,24,70)*(1-smoothstep(-pt.x,105,143)):0
         pt.z-=(2.8+7.2*arc)*u
         pt.x-=3.5*arc*u
       }
       for(const [f,tx,inv] of fields){
         if(f.key==='ribs'&&(part?.id==='rMajor'||part?.id==='rMinor'))continue
         exclude(f,tx,inv,pt,.8*u)
       }
       pt.toArray(x,i)
     }
   }
   if(band)band()
 }
}
