import {packs,batches} from './assets/manifest.js'
export const published=!!packs

// Invert the byte planes and signed differences in one pass. The first two
// rows in each sequence are absolute and first-order respectively.
export function restore(bytes,offset,step,order){
 if(!order)return bytes.buffer
 const dst=new Int16Array(bytes.buffer,offset)
 const high=bytes.slice(offset+dst.length)
 // Backwards expansion keeps unread low bytes intact.
 for(let i=dst.length-1;i>=0;i--){
   const n=bytes[offset+i]|(high[i]<<8)
   dst[i]=(n>>>1)^-(n&1)
 }
 if(order===2)for(let i=step*2;i<dst.length;i++)dst[i]+=dst[i-step]
 for(let i=step;i<dst.length;i++)dst[i]+=dst[i-step]
 return bytes.buffer
}

// Positions and triangle indices have different strides. Keep each stream
// separate while predicting neighbours, then restore the original layout.
export function atlasDelta(buffer,layout,encode){
 const a=new Int16Array(buffer)
 let pos=0
 function block(count,width){
   const end=pos+count*width
   if(encode){
     for(let i=end-1;i>=pos+width;i--)a[i]-=a[i-width]
   }else{
     for(let i=pos+width;i<end;i++)a[i]+=a[i-width]
   }
   pos=end
 }
 for(const [n,m] of layout){block(n,4);block(m,3)}
 if(pos!==a.length)throw Error('Atlas size mismatch')
}

// Small HTTP caches can evict the atlas during a complete tour. Use one
// disk copy of immutable packs when storage is available. Private browsing
// and plain HTTP must work without granting any storage permission.
let disk
async function openCache(){
 try{
   if(!globalThis.caches)return null
   const base=new URL('./assets/',location.href)
   const cache=await caches.open('anatomy-packs-v1:'+base.pathname)
   const live=new Set(Object.values(packs).flatMap(([parts])=>parts.map(([f])=>new URL(f,base).href)))
   for(const key of await cache.keys())if(!live.has(key.url))await cache.delete(key)
   return cache
 }catch{return null}
}
// Progress counts bytes actually decoded into the model, including cache
// hits. Observe only the packs needed by the current tab or slider position.
const counts=new Map(),observers=new Set()
function record(name,bytes){
 counts.set(name,bytes)
 for(const observer of observers)observer(name)
}
function batchParts(group,mask,base){
 const parts=[]
 for(const file of batches?.[group]||[]){
   if(base)parts.push(...packs[file][0])
   for(let bit=1;bit<=mask;bit*=2){
     const entry=packs[file+'.'+bit]
     if(mask&bit&&entry)parts.push(...entry[0])
   }
 }
 return parts
}
export function watchLoad(group,mask,base,notify){
 const parts=new Map()
 let total=0,loaded=0,previous=-1
 for(const [name,,size] of batchParts(group,mask,base)){
   const done=counts.get(name)||0
   if(done===size)continue
   parts.set(name,done)
   total+=size
   loaded+=done
 }
 function update(name){
   if(name){
     if(!parts.has(name))return
     const done=counts.get(name)
     loaded+=done-parts.get(name)
     parts.set(name,done)
   }
   const percent=total?Math.floor(loaded*100/total):null
   if(percent!==previous){previous=percent;notify(percent)}
 }
 update()
 observers.add(update)
 return ()=>observers.delete(update)
}
// Packs are immutable gzip files served without HTTP content encoding.
// Keep a single inflater and cache entry when a slow connection breaks.
async function networkPack(url,cache){
 const response=await fetch(url,{cache:cache?'no-store':'force-cache'})
 const total=Number(response.headers.get('content-length'))
 if(response.status!==200||!total||response.headers.has('content-encoding')||
    response.headers.get('accept-ranges')!=='bytes')return response
 let reader=response.body.getReader(),offset=0,attempts=0
 const stream=new ReadableStream({
   async pull(controller){
     for(;;){
       try{
         // A half-open connection may never deliver a stream error.
         // Cancel only an idle read. The short-read path resumes at offset.
         const current=reader
         const idle=setTimeout(()=>current.cancel().catch(()=>{}),20000)
         const {done,value}=await current.read().finally(()=>clearTimeout(idle))
         if(done){
           if(offset!==total)throw Error('Short download')
           controller.close()
         }else{
           offset+=value.byteLength
           controller.enqueue(value)
         }
         return
       }catch(error){
         if(offset>=total||attempts>=3)throw error
         await new Promise(resolve=>setTimeout(resolve,400*2**attempts++))
         const part=await fetch(url,{cache:'no-store',headers:{Range:'bytes='+offset+'-'}})
         if(part.status!==206||part.headers.get('content-range')!=='bytes '+offset+'-'+(total-1)+'/'+total){
           await part.body?.cancel()
           throw error
         }
         reader=part.body.getReader()
       }
     }
   },
   cancel(reason){return reader.cancel(reason)}
 })
 return new Response(stream,{headers:response.headers})
}
async function unpack(name,target,retry=false){
 record(name,0)
 const url='./assets/'+name
 const cache=await (disk??=openCache())
 const hit=!retry&&cache&&await cache.match(url).catch(()=>null)
 const res=hit||await networkPack(url,cache)
 if(!res.ok)throw Error(name+' '+res.status)
 const copy=cache&&!hit?res.clone():null
 try{
   const reader=res.body.pipeThrough(new DecompressionStream('gzip')).getReader()
   let at=0
   for(;;){
     const {done,value}=await reader.read()
     if(done)break
     target.set(value,at)
     at+=value.length
     record(name,at)
   }
   if(at!==target.length)throw Error('Incomplete asset '+name)
 }catch(error){
   if(hit){
     await cache.delete(url).catch(()=>{})
     return unpack(name,target,true)
   }
   throw error
 }
 if(copy)cache.put(url,copy).catch(()=>{disk=Promise.resolve(null)})
}

export async function asset(file){
 const entry=packs?.[file]
 if(!entry){
   const res=await fetch('./assets/'+file)
   if(!res.ok)throw Error(file.replace(/\.bin$/,'')+' '+res.status)
   return file.endsWith('.json')?res.json():res.arrayBuffer()
 }
 const [parts,size,offset,step,order,layout]=entry
 const out=new Uint8Array(size)
 await Promise.all(parts.map(([name,start,length])=>unpack(name,out.subarray(start,start+length))))
 const buffer=restore(out,offset,step,order)
 if(layout)atlasDelta(buffer,layout,false)
 return file.endsWith('.json')?JSON.parse(new TextDecoder().decode(buffer)):buffer
}

// Select the interpolation neighbours for a pose. Each bit is independent.
// Knee trim is normalized to the available range at the current flexion.
export function kneeMask(trim){
 if(!trim)return 0
 return trim<0?(trim< -2.5?3:1):(trim>2.5?12:4)
}
export function shoulderMask(p){
 // 1,2,4,8 are the 0/20/40/65 degree planes. 16 supplies fine keys,
 // 32 and 64 the 0/40 endpoints of the coarser 0/40/90 sculpt tracks.
 if(p===90)return 0
 if(p===0)return 1|32
 return 16|64|(p<40?32|2:0)|(p<20?1:0)|(p>40?8:0)|(p>20&&p<65?4:0)
}

// Share the exact byte layout between packer and player. Headers, indices,
// basis vectors and other ranges outside the grids travel with the base pose.
export function eachColumn([,size,sections],bit,copy){
 let end=0
 for(const [start,rows,width,lanes] of sections){
   if(!bit&&start>end)copy(end,start-end)
   end=start
   for(let i=0;i<rows;i++)for(const lane of lanes){
     if(lane===bit)copy(end,width)
     end+=width
   }
 }
 if(!bit&&size>end)copy(end,size-end)
}
export function installColumns(dst,src,spec,bit){
 let at=0
 eachColumn(spec,bit,(pos,width)=>{
   dst.set(src.subarray(at,at+width),pos)
   at+=width
 })
 if(at!==src.length)throw Error('Invalid motion column size')
}

export function motionAssets(){
 const groups=new Map()
 async function read(file){
   const spec=packs?.[file]?.[6]
   if(!spec)return asset(file)
   const [joint,size]=spec
   if(!groups.has(joint))groups.set(joint,{tables:new Map(),jobs:new Map(),loaded:0})
   const group=groups.get(joint)
   const first=new Uint8Array(await asset(file))
   const dst=new Uint8Array(size)
   installColumns(dst,first,spec,0)
   group.tables.set(file,{dst,spec,loaded:0})
   return dst.buffer
 }
 function ready(joint,mask){
   const group=groups.get(joint)
   return !group||(group.loaded&mask)===mask
 }
 async function expand(joint,mask){
   const group=groups.get(joint)
   if(!group)return
   // Drags may overlap. Share in-flight pieces and retry only failed tables.
   const pending=[]
   for(let bit=1;bit<=mask;bit*=2){
     if(!(mask&bit)||group.loaded&bit)continue
     if(!group.jobs.has(bit)){
       const job=Promise.allSettled([...group.tables].map(async ([file,table])=>{
         if(table.loaded&bit||!packs[file+'.'+bit])return
         const src=await asset(file+'.'+bit)
         installColumns(table.dst,new Uint8Array(src),table.spec,bit)
         table.loaded|=bit
       })).then(results=>{
         const failure=results.find(r=>r.status==='rejected')
         if(failure)throw failure.reason
         group.loaded|=bit
       }).finally(()=>group.jobs.delete(bit))
       group.jobs.set(bit,job)
     }
     pending.push(group.jobs.get(bit))
   }
   await Promise.all(pending)
 }
 function release(joint){
   groups.delete(joint)
   for(const [name] of batchParts(joint,127,true))counts.delete(name)
 }
 return {read,ready,expand,release}
}

// For compact releases the original headers remain intact. Map original
// sample IDs to the rows that the viewer can actually request.
export function frontRows(poses,detail=false){
 const map=new Int32Array(poses.length).fill(-1)
 let count=0
 for(let i=0;i<poses.length;i++){
   const {plane,roll}=poses[i]
   // Detail-grid planes follow the elevation-dependent envelope, so the
   // interpolator can also need a neighbour above 90 degrees.
   if(!roll&&plane>=0&&(detail||plane<=90))map[i]=count++
 }
 return {map,count}
}
export function rowIndex(buffer,offset,bytes,poses,detail=false){
 if(buffer.byteLength===offset+bytes*poses.length)return i=>i
 if(!packs||poses[0].plane===undefined)throw Error('Incompatible pose table size')
 const {map,count}=frontRows(poses,detail)
 if(buffer.byteLength!==offset+bytes*count)throw Error('Incompatible pose table size')
 return i=>{
   const index=map[i]
   if(!(index>=0))throw Error('Pose outside the published range')
   return index
 }
}
