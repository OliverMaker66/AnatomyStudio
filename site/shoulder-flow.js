import {MathUtils,Vector3} from './vendor/three.module.min.js'
import {guardFaces} from './shoulder-surface.js'

// Interpolate the prefiltered grid in pose space. No dependence on playback
// direction or history, including pauses, seeks and switching sides.
export function cubic(x,last,visit){
 const i=Math.min(last-1,Math.floor(x)),t=x-i
 const a=-.5*t*(1-t)*(1-t),b=-.5*t*t*(1-t)
 visit(Math.max(0,i-1),a)
 visit(i,1-t-2*a+b)
 visit(i+1,t+a-2*b)
 visit(Math.min(last,i+2),b)
}
// Retain the solver's exact contact surfaces under the levator and
// posterior deltoid. Keep the same vertex ordering in the offline bake.
export function flowParts(rows){
 const contact={
   upper:[91,92,96,102,118,122,128,131,137,139,140,143,146,148,150,151,
     156,157,161,163,167,171,173,175,181,182,183,188],
   triLong:[181,196,202,205,206,207,208,210,221,231,232,239,240,241,245,
     250,259,261,271,272,275,281,282,294,295,297,304,306,307,323,334,335,340,341,343],
   triLat:[241,270,280,299,311]
 }
 return ['upper','triLong','triLat','triMed'].map(id=>{
   const row=rows.find(r=>r.part.id===id)
   const ids=[]
   for(const [i,w] of row.mobile.entries())if(w&&!contact[id]?.includes(i))ids.push(i)
   return {row,ids}
 })
}
export function shoulderFlow(rows,buffer,tag){
 const parts=flowParts(rows)
 const offsets=[],rest=[],weights=[],rim=[]
 const armStart=parts[0].ids.length
 for(const {row:{part,mobile,start},ids} of parts){
   for(const i of ids){
     const k=i*3
     if(part.id==='triLong'&&[344,358,365].includes(i))rim.push(offsets.length*3)
     offsets.push(start+k)
     rest.push(...part.rest.subarray(k,k+3))
     const y=part.rest[k+1]
     // Leave the clavicular footprint and both ends of the arm in place.
     weights.push(part.id==='upper'?MathUtils.smoothstep(y,1420,1438):Math.min(1,4*mobile[i]))
   }
 }
 const n=rest.length,rank=72,grid=19*61
 if(buffer.byteLength!==16+4*rank*(grid+n)||
    new Uint32Array(buffer,0,4).some((v,i)=>v!==[0x31574c46,tag,n,rank][i]))
   throw Error('Incompatible shoulder motion grid')
 const keys=new Float32Array(buffer,16,grid*rank)
 const basis=new Float32Array(buffer,16+4*grid*rank)
 const factors=new Float64Array(rank),delta=new Float32Array(n)
 const guard=guardFaces(parts.map(p=>p.row),offsets,true)

 const p=new Vector3()
 return ({plane,elevation,roll},arm,points)=>{
   if(plane<0||plane>90||roll)return
   factors.fill(0)
   cubic(plane/5,18,(x,u)=>cubic(elevation/3,60,(y,v)=>{
     const j=(61*x+y)*rank
     for(let k=0;k<rank;k++)factors[k]+=keys[j+k]*u*v
   }))
   delta.fill(0)
   for(let k=0;k<rank;k++){
     const f=factors[k],j=k*n
     for(let i=0;i<n;i++)delta[i]+=f*basis[j+i]
   }
   for(let k=0;k<offsets.length;k++){
     const i=k*3,j=offsets[k],w=weights[k]
     p.set(rest[i]+delta[i],rest[i+1]+delta[i+1],rest[i+2]+delta[i+2])
     if(k>=armStart)p.applyQuaternion(arm.q).add(arm.offset)
     delta[i]=w*(p.x-points[j])
     delta[i+1]=w*(p.y-points[j+1])
     delta[i+2]=w*(p.z-points[j+2])
   }
   // The thin lower edge folds against vertex 335 at low azimuth.
   // Ease off before its signed-area guard retracts the entire patch.
   const strength=1-.83*(1-MathUtils.smoothstep(plane,14,28))*
     MathUtils.smoothstep(elevation,38,59)*(1-MathUtils.smoothstep(elevation,106,127))
   for(const i of rim)for(let j=i;j<i+3;j++)delta[j]*=strength
   guard(points,delta)
 }
}
