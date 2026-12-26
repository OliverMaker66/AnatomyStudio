// The same ordered meshes and axis are used to bake and validate the wrist clip.
import {proximal,distal} from './assets/wrist-fields.js'

const flexors=[
 'Flexor digitorum profundus','Flexor pollicis longus',
 'Humero-ulnar head of flexor digitorum superficialis',
 'Radial head of flexor digitorum superficialis',
 'Flexor carpi radialis','Palmaris longus muscle'
]
export const contactMuscles=['Pronator quadratus','Ulna','Radius',...flexors]
export function wristLayout(objects){
 const parts={}
 let tag=2166136261,count=0
 const mix=n=>tag=Math.imul(tag^n,16777619)>>>0
 for(const v of [...proximal,...distal])mix(Math.round(1e4*v))
 for(const name of contactMuscles){
   const g=objects.find(o=>o.name===name+'.r').geometry
   const points=g.attributes.rest.array,faces=g.index.array
   for(const v of points)mix(Math.round(v*64))
   for(const i of faces)mix(i)
   const ids=[]
   if(flexors.includes(name))for(let j=0;j<points.length;j+=3){
     if(points[j+1]>845&&points[j+1]<966)ids.push(j/3)
   }
   parts[name]={points,faces,ids}
   count+=ids.length
 }
 return {tag,parts,count}
}

export function wristMuscles(buffer,objects,steps){
 const {tag,parts,count}=wristLayout(objects)
 const n=parts['Pronator quadratus'].points.length/3
 const header=[0x32515057,tag,n,steps,count]
 const stride=6*n+count,bytes=4*(header.length+1)
 const size=buffer.byteLength>=bytes?new Uint32Array(buffer,0,header.length+1)[header.length]:0
 if(!size||buffer.byteLength!==bytes+n+4*size+steps*stride||
    new Uint32Array(buffer,0,header.length).some((v,i)=>v!==header[i]))
   throw Error('Wrist clip does not match the registered forearm')
 const w=new Uint8Array(buffer,bytes,n)
 const cells=new Uint8Array(buffer,bytes+n,4*size)
 if(cells.some(i=>i>=n)||w.some(v=>v!==0&&v!==1&&v!==255))throw Error('Invalid wrist mesh')
 const packed=new Int16Array(buffer,bytes+n+cells.length,steps*n*3)
 const origin=[-245,890,10]
 const path=Array.from({length:steps},(_,k)=>{
   const x=new Float32Array(n*3)
   for(let i=0;i<x.length;i++)x[i]=packed[x.length*k+i]/256+origin[i%3]
   return x
 })
 const lift=new Uint8Array(buffer,packed.byteOffset+packed.byteLength)
 let start=0
 const supports={}
 for(const name of flexors){
   const {ids}=parts[name]
   supports[name]={ids,start,count,lift}
   start+=ids.length
 }
 return {square:{w,path,rest:path[0],out:path[0].slice(),cells},supports}
}
