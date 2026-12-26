// One registered right forearm. Pose this before shoulder composition,
// mirroring, and thickness changes. Each head is a separate atlas mesh.
import {proximal,distal,grids} from './assets/wrist-fields.js'
import {contactMuscles} from './wrist-muscles.js'

export const coupled=[
 'Humeral head of flexor carpi ulnaris','Ulnar head of flexor carpi ulnaris',
 'Extensor digitorum','Ulnar head of extensor carpi ulnaris',
 'Humeral head of extensor carpi ulnaris','Brachioradialis muscle',
 'Extensor carpi radialis longus','Extensor carpi radialis brevis',
 'Extensor digiti minimi','Abductor pollicis longus','Extensor indicis',
 'Extensor pollicis brevis','Extensor pollicis longus'
]
export const guided=[
 'Superficial head of pronator teres','Deep head of pronator teres',
 ...contactMuscles.slice(3),'Anconeus muscle','Supinator','Long head of biceps brachii'
]
export const intervals=64
export function wristFields(buffer){
 let cursor=0
 const fields=grids.map(([x,y,z,w,d,t,h])=>{
   const data=new Uint8Array(buffer,cursor,w*d*t)
   cursor+=data.length
   return {x,y,z,w,d,t,h,data}
 })
 if(cursor!==buffer.byteLength)throw Error('Invalid forearm fields')
 return fields
}
export function forearmLayout(objects,limit){
 let tag=2166136261,count=0
 const mix=n=>tag=Math.imul(tag^n,16777619)>>>0
 for(const v of [...proximal,...distal,limit])mix(Math.round(1e4*v))
 const parts=[...coupled,...guided].map(name=>{
   const g=objects.find(o=>o.name===name+'.r').geometry
   const rest=g.attributes.rest.array,faces=g.index.array
   for(const c of name)mix(c.charCodeAt(0))
   mix(rest.length)
   for(const v of rest)mix(Math.round(v*64))
   for(const i of faces)mix(i)
   count+=rest.length/3
   return {name,rest,faces}
 })
 return {tag,parts,count}
}

// The first pose is exactly the atlas. Store deltas only for moving points.
// 0 = stationary, 1 = sampled, 255 = analytic radius/hand attachment.
export function forearmClip(buffer,objects,limit,supports){
 const {tag,parts,count}=forearmLayout(objects,limit)
 const header=[0x314d5241,tag,intervals,count]
 const bytes=4*header.length,offset=bytes+count+(count%2)
 if(buffer.byteLength<offset||new Uint32Array(buffer,0,header.length).some((v,i)=>v!==header[i]))
   throw Error('Stale forearm clip')
 const flags=new Uint8Array(buffer,bytes,count)
 let active=0
 for(const flag of flags){
   if(flag===1)active++
   else if(flag!==0&&flag!==255)throw Error('Invalid forearm attachment')
 }
 if(buffer.byteLength!==offset+active*intervals*6)throw Error('Invalid forearm paths')
 const data=new Int16Array(buffer,offset),surfaces={}
 let first=0,start=0
 for(const {name,rest} of parts){
   const w=flags.subarray(first,first+rest.length/3)
   first+=w.length
   const path=[rest]
   let end=start
   for(let k=0;k<intervals;k++){
     const x=rest.slice()
     end=start
     for(let i=0;i<w.length;i++)if(w[i]===1){
       for(let j=3*i;j<3*i+3;j++)x[j]+=data[k*3*active+end++]/256
     }
     path.push(x)
   }
   start=end
   surfaces[name]={rest,w,path,out:rest.slice(),support:supports[name]}
 }
 return surfaces
}
