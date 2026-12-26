// Non-uniform rotation grids include the actual boundary of every pose.
// All coordinates are millimetres in the rig frame, before left reflection.
import {limits} from './shoulder-rig.js'
import {asset,rowIndex} from './asset-data.js'
function knots(lo,hi,step){
 const row=[lo]
 for(let x=(Math.floor(lo/step)+1)*step;x<hi-.0001;x+=step)if(x>lo+.0001)row.push(x)
 row.push(hi)
 return row
}
function interval(row,x){
 const hi=row.length-1
 let l=0,r=hi
 while(r>l+1){const m=(l+r)>>1;if(row[m]>x)r=m;else l=m}
 const u=Math.max(0,Math.min(1,(x-row[l])/(row[r]-row[l])))
 return u===0?[[l,1]]:u===1?[[r,1]]:[[l,1-u],[r,u]]
}
export function detailGrid(joint){
 const knee=joint==='knee'
 const poses=[],levels=knots(0,knee?120:180,knee?1:3)
 const rows=levels.map(e=>{
   const lim=limits(e)
   const planes=knee?[0]:knots(lim.minPlane,lim.maxPlane,10)
   const rolls=knee?[-5,-2.5,0,2.5,5]:knots(lim.minRoll,lim.maxRoll,7.5)
   const start=poses.length
   for(const plane of planes)for(const roll of rolls)
     poses.push(knee?{e,trim:roll}:{elevation:e,plane,roll})
   return {planes,rolls,start}
 })
 function blend(input,add){
   const lim=knee?null:limits(input.elevation)
   for(const [i,a] of interval(levels,knee?input.e:input.elevation)){
     const {planes,rolls,start}=rows[i]
     // Follow the moving envelope between adjacent elevations. Otherwise
     // a boundary pose in one layer samples an interior pose in the next.
     function follow(row,x,min,max){
       const scale=x<0?(min?row[0]/min:1):row.at(-1)/max
       return interval(row,x*scale)
     }
     const ps=knee?[[0,1]]:follow(planes,input.plane,lim.minPlane,lim.maxPlane)
     const rs=knee?interval(rolls,input.trim||0):follow(rolls,input.roll||0,lim.minRoll,lim.maxRoll)
     for(const [j,b] of ps)for(const [k,c] of rs)add(start+j*rolls.length+k,a*b*c)
   }
 }
 return {poses,blend,center:knee?470:1300}
}
export function detailLayout(joint,parts,poses){
 let tag=2166136261
 const mix=n=>tag=Math.imul(tag^n,16777619)>>>0
 for(const pose of poses)for(const v of Object.values(pose))mix(Math.round(v*1e4))
 const offsets=[]
 for(const {start,rest,name,part,chest} of parts){
   mix(start)
   for(const c of name)mix(c.charCodeAt(0))
   for(let i=0;i<rest.length;i+=3){
     const w=chest?.w[i/3]
     if(w===0||w===255)continue // reattached analytically
     for(let k=0;k<3;k++){mix(Math.round(rest[i+k]*128));offsets.push(start+i+k)}
   }
 }
 const header=Uint32Array.of(0x414e4431,joint==='knee'?1:2,tag,poses.length,offsets.length)
 return {header,offsets:Uint32Array.from(offsets)}
}


export async function binary(path){
 return asset(path+'.bin')
}
export async function loadGrid(joint,parts,read=asset){
 const buffer=await read('detail-'+joint+'.bin')
 const {poses,blend,center}=detailGrid(joint)
 const {offsets,header}=detailLayout(joint,parts,poses)
 const n=offsets.length
 if(new Uint32Array(buffer,0,header.length).some((x,i)=>x!==header[i]))
   throw Error('Detail grid does not match '+joint+' geometry')
 if(joint==='knee'&&buffer.byteLength!==header.byteLength+2*n*poses.length){
   // Constant coordinates occur only once. Preserve the original float
   // rounding order even at fractional elevation and axial rotation.
   const m=new Uint32Array(buffer,20,1)[0]
   const start=24+2*(n+m)
   if(m>n||buffer.byteLength!==start+2*m*poses.length)throw Error('Invalid knee columns')
   const fixed=new Int16Array(buffer,24,n),ids=new Uint16Array(buffer,24+2*n,m)
   const values=new Int16Array(buffer,start)
   if(ids.some((id,i)=>id>=n||i&&id<=ids[i-1]))throw Error('Invalid knee column index')
   const scratch=new Float32Array(n)
   return (input,out)=>{
     scratch.fill(0)
     blend(input,(index,gain)=>{
       for(let j=0;j<n;j++)scratch[j]+=gain*fixed[j]
       const base=index*m
       for(let j=0;j<m;j++)scratch[ids[j]]+=gain*values[base+j]
     })
     for(let i=0;i<n;i++)out[offsets[i]]=scratch[i]/64+(i%3===1?center:0)
   }
 }
 const row=rowIndex(buffer,header.byteLength,2*n,poses,true)
 const data=new Int16Array(buffer,header.byteLength)
 const scratch=new Float32Array(n)
 return (input,out)=>{
   scratch.fill(0)
   blend(input,(index,gain)=>{
     const base=n*row(index)
     for(let i=0;i<n;i++)scratch[i]+=gain*data[base+i]
   })
   for(let i=0;i<n;i+=3){
     const j=offsets[i]
     out[j]=scratch[i]/64
     out[j+1]=center+scratch[i+1]/64
     out[j+2]=scratch[i+2]/64
   }
 }
}
