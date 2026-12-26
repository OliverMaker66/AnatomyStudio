// Relative corrections on the active FEM + tendon routes and four sheets.
// Order and reference geometry matter for both halves of the same pose.
import {glideLayout} from './joint-glide.js'
import {kneeAreaGuard} from './knee-flexors.js'

export function equilibriumLayout(parts,meshes){
 const {header,offsets,blend,poses}=glideLayout('knee',parts)
 const sheets=meshes.filter(o=>o.name.endsWith('.r'))
 if(sheets.length!==4)throw Error('Missing knee sheets')
 let tag=header[2],count=0
 const mix=v=>tag=Math.imul(tag^v,16777619)>>>0
 for(const o of sheets){
   const g=o.geometry
   for(const ch of o.userData.part)mix(ch.charCodeAt(0))
   mix(g.attributes.rest.count)
   count+=g.attributes.rest.count
   for(const v of g.attributes.rest.array)mix(Math.round(v*128))
   for(const v of g.index.array)mix(v)
 }
 return {header:Uint32Array.of(0x31454e4b,tag,poses.length,offsets.length,count,2048,448),
   offsets,blend,poses,sheets}
}

export function decodeEquilibrium(parts,meshes,buffer){
 const {header,offsets,blend}=equilibriumLayout(parts,meshes)
 const [, ,rows,n,m,muscleScale,sheetScale]=header
 const stride=3*(n+m)
 if(buffer.byteLength!==header.byteLength+2*rows*stride||
    new Uint32Array(buffer,0,header.length).some((v,i)=>v!==header[i]))
   throw Error('Incompatible knee equilibrium data')
 const values=new Int16Array(buffer,header.byteLength)
 const guard=kneeAreaGuard(parts,offsets)
 const delta=new Float32Array(stride)
 let base,e,trim
 function sample(input){
   if(e===input.e&&trim===input.trim)return
   e=input.e;trim=input.trim
   delta.fill(0)
   blend(input,(row,w)=>{
     const at=row*stride
     for(let j=0;j<stride;j++)delta[j]+=values[at+j]*w
   })
 }
 return {
   muscles(input,x){
     sample(input)
     base??=new Float32Array(x.length)
     base.set(x)
     for(let j=0;j<n;j++){
       const k=offsets[j],a=3*j
       x[k]+=delta[a]/muscleScale
       x[k+1]+=delta[a+1]/muscleScale
       x[k+2]+=delta[a+2]/muscleScale
     }
     guard(base,x)
   },
   sheets(input,x){
     sample(input)
     for(let j=0;j<x.length;j++)x[j]+=delta[3*n+j]/sheetScale
   }
 }
}
