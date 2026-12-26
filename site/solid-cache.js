import {blendShoulder} from './shoulder-cache.js'
import {interiorLayout} from './solid-interior.js'

async function sha256(bytes){
 const digest=await crypto.subtle.digest('SHA-256',bytes)
 return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')
}
async function layer(layout,path,baseHash,version,interior=false){
 const [manifest,response]=await Promise.all([fetch(path+'.json'),fetch(path+'.gz')])
 if(!manifest.ok||!response.ok)throw Error('Missing experimental shoulder cache')
 const meta=await manifest.json(),packed=await response.arrayBuffer()
 if(meta.bytes!==packed.byteLength||await sha256(packed)!==meta.sha256||baseHash!==meta.base)
   throw Error('Shoulder cache checksum mismatch')
 const {header,offsets}=layout
 const correction=interior?interiorLayout(meta.config):null
 const precision=version===2?1024:meta.header[5]
 if(!Number.isInteger(precision)||precision<512||precision>1024)throw Error('Shoulder cache precision mismatch')
 const expected=[0x324c4f53,version,correction?.tag??header[2],correction?.poses.length??header[3],header[4],precision]
 const bytes=expected.length*4,stride=offsets.length*3
 const raw=await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
 if(raw.byteLength!==bytes+2*expected[3]*stride||
    new Uint32Array(raw,0,expected.length).some((v,i)=>v!==expected[i]))throw Error('Shoulder cache version mismatch')
 const data=new Int16Array(raw,bytes),delta=new Float32Array(stride)
 const blend=correction?.blend??blendShoulder
 return {hash:meta.sha256,update(input,x,apply){
   delta.fill(0)
   let changed=false
   blend(input,(id,w)=>{
     if(!w)return
     changed=true
     const scale=w/precision,a=id*stride
     for(let i=0;i<stride;i++)delta[i]+=scale*data[a+i]
   })
   if(changed)apply(x,delta)
 }}
}
export async function loadSolid(layout,base,version=2){
 const v=version==='grid'?3:version
 if(v!==2&&v!==3)throw Error('Unknown shoulder cache')
 const path='./assets/shoulder-solid-v'+v
 const main=await layer(layout,path,await sha256(base),v)
 // The offline exporter uses 'grid' to measure the actual protected primary
 // surface. The user-facing v3 path requires both checksummed layers.
 const aux=version===3?await layer(layout,path+'-interior',main.hash,v,true):null
 let initial
 return (input,x,apply)=>{
   if(aux){
      initial??=new Float32Array(x.length)
      initial.set(x)
   }
   main.update(input,x,apply)
   aux?.update(input,x,(points,delta)=>{
     // Compose with the protected first layer. Test the final orientation
     // against the unmodified viewer geometry, including at non-grid poses.
     for(let i=0;i<layout.offsets.length;i++)for(let j=0;j<3;j++){
       const k=layout.offsets[i]+j
       delta[3*i+j]+=points[k]-initial[k]
     }
     points.set(initial)
     apply(points,delta)
   })
 }
}
