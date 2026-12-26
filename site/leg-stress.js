import {detailGrid,detailLayout} from './detail-grid.js'
// Two independent active stress bases, sampled on the same seated femur.
// These are dimensionless artistic load estimates, not measured forces.
import {Vector3,MathUtils} from './vendor/three.module.min.js'
import {clearance} from './soft-tissue.js'
export const legGroups=[['rf','vl','vm','vi'],['bl','bs','st','sm']]
export function legLayout(parts){
 let width=0,tag=2166136261
 const rows=legGroups.flatMap((ids,group)=>ids.map(id=>{
   const {start,part}=parts.find(p=>p.part.id===id)
   const offset=width
   width+=part.rest.length
   for(const v of part.rest)tag=Math.imul(tag^Math.round(v*128),16777619)>>>0
   return {part,start,offset,group}
 }))
 return {rows,width,header:Uint32Array.of(0x4c454731,width,tag,31)}
}
export function legStress(parts,fields,buffer){
 const {rows,width,header}=legLayout(parts)
 if(buffer.byteLength!==header.byteLength+2*31*width||
    new Uint32Array(buffer,0,header.length).some((n,i)=>n!==header[i]))throw Error('Incompatible leg stress field')
 const data=new Int16Array(buffer,header.byteLength)
 const {smoothstep}=MathUtils
 const p=new Vector3(),delta=new Vector3()
 // Fixed material weights keep the patellar apparatus, ischial origins
 // and distal shank footprints outside the active tissue. Taper only
 // toward the tendon and the seat, never across the bone interface.
 for(const row of rows){
   const {part,group}=row
   row.gain=Float32Array.from(part.w,(_,j)=>{
     const y=part.rest[j*3+1]
     const w=part.w[j]
     if(w===0||w===255)return 0
     return group?smoothstep(y,420,490)*smoothstep(w,0,28):
       smoothstep(y,466,544)*(1-smoothstep(y,675,720))
   })
 }
 return function apply(t,surface,sit=1){
   // Under gravity, a freely suspended lower leg changes torque sign at
   // the vertical. A smoothed dead zone prevents switching at rest.
   const moment=Math.cos(t.e*Math.PI/180)
   const drive=smoothstep(sit,.68,1)*smoothstep(Math.abs(moment),0,.09)*Math.abs(moment)
   if(!drive)return
   const j=Math.min(29,Math.floor(t.e/4)),u=t.e/4-j
   const frames=fields.map(f=>[f,t[f.key].offset,t[f.key].q.clone().invert()])
   for(const {start,offset,group,gain} of rows){
     if(group!==Number(moment<0))continue
     const index=j*width+offset
     for(let i=0;i<gain.length;i++){
       if(!gain[i])continue
       const k=3*i,base=index+k
       const weight=gain[i]*drive/1024
       delta.set(
         data[base]*(1-u)+data[base+width]*u,
         data[base+1]*(1-u)+data[base+width+1]*u,
         data[base+2]*(1-u)+data[base+width+2]*u
       ).multiplyScalar(weight)
       // Use distance to bound the increment itself; a preexisting
       // contact must not be pushed deeper into any rigid bone.
       const length=delta.length()
       if(!length)continue
       let room=length
       for(const [field,off,inv] of frames){
         p.fromArray(surface,start+k).sub(off).applyQuaternion(inv)
         room=Math.min(room,clearance(field,p.x,p.y,p.z)-1.25)
       }
       if(room>0)p.fromArray(surface,start+k).addScaledVector(delta,room/length).toArray(surface,start+k)
     }
   }
 }
}

// Residuals are relative to the active surface. The same pressure field
// follows both preview and independent solves at fractional knee poses.
export function legContact(parts,buffer){
 const {poses,blend}=detailGrid('knee')
 const {header,offsets}=detailLayout('knee',parts,poses)
 const width=new Uint32Array(buffer,header.byteLength,1)[0]
 const start=header.byteLength+4+4*width
 if(!width||width>offsets.length||buffer.byteLength!==start+width*poses.length||
    new Uint32Array(buffer,0,header.length).some((n,i)=>n!==header[i]))throw Error('Incompatible knee contact field')
 const indices=new Uint32Array(buffer,header.byteLength+4,width).map(i=>{
   if(i>=offsets.length)throw Error('Invalid knee contact index')
   return offsets[i]
 })
 const data=new Int8Array(buffer,start)
 return (input,surface)=>{
   if(input.e===90)return
   const weight=MathUtils.smoothstep(input.sit??1,.68,1)/32
   blend(input,(index,gain)=>{
     const base=index*width,f=gain*weight
     for(let j=0;j<width;j++)surface[indices[j]]+=data[base+j]*f
   })
 }
}
