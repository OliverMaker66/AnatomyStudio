// Final, pose-local residuals from the coupled surface solve. The two
// joints reuse their exact FEM sampling domains, including ROM boundaries.
import {detailGrid} from './detail-grid.js'
import {rowIndex} from './asset-data.js'
import {samples,blendShoulder} from './shoulder-cache.js'

export function glideLayout(joint,parts){
 const knee=joint==='knee'
 const {poses,blend}=knee?detailGrid(joint):{poses:samples,blend:blendShoulder}
 let tag=2166136261
 const mix=n=>tag=Math.imul(tag^n,16777619)>>>0
 const offsets=[]
 for(const pose of poses)for(const v of Object.values(pose))mix(Math.round(v*1e4))
 for(const {part,start} of parts){
   mix(start)
   for(const c of part.id)mix(c.charCodeAt(0))
   for(const v of part.rest)mix(Math.round(v*128))
   for(const v of part.indices)mix(v)
   for(let j=0;j<part.w.length;j++){
     const w=part.w[j]
     mix(w)
     if(w!==0&&w!==255)offsets.push(start+3*j)
   }
 }
 return {poses,blend,offsets,header:[0x31444c47,knee?1:2,tag,poses.length,offsets.length,20]}
}

// Interpolating two safe samples can still flip a thin face. Compare
// oriented areas in the actual frame (including a paused worker result).
export function areaRatio(x,y,a,b,c,offset=0){
 const i=offset+a,j=offset+b,k=offset+c
 const ax=x[j]-x[i],ay=x[j+1]-x[i+1],az=x[j+2]-x[i+2]
 const bx=x[k]-x[i],by=x[k+1]-x[i+1],bz=x[k+2]-x[i+2]
 const nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx
 const ux=y[b]-y[a],uy=y[b+1]-y[a+1],uz=y[b+2]-y[a+2]
 const vx=y[c]-y[a],vy=y[c+1]-y[a+1],vz=y[c+2]-y[a+2]
 const dot=nx*(uy*vz-uz*vy)+ny*(uz*vx-ux*vz)+nz*(ux*vy-uy*vx)
 const area=nx*nx+ny*ny+nz*nz
 return area?dot/area:1
}

function guardFaces(parts,dst){
 const touched=new Set(dst),list=[]
 for(const {part,start} of parts){
   const f=part.indices
   for(let i=0;i<f.length;i+=3){
     const a=start+3*f[i],b=start+3*f[i+1],c=start+3*f[i+2]
     if(touched.has(a)||touched.has(b)||touched.has(c))list.push(a,b,c)
   }
 }
 const faces=Uint32Array.from(list)
 let trial
 return (x,delta)=>{
   trial??=new Float32Array(x.length)
   trial.set(x)
   for(let i=0;i<dst.length;i++){
     const a=dst[i]
     for(let j=0;j<3;j++)trial[a+j]+=delta[3*i+j]
   }
   for(let pass=0;pass<8;pass++){
     let clear=true
     for(let i=0;i<faces.length;i+=3){
       const ratio=areaRatio(x,trial,faces[i],faces[i+1],faces[i+2])
       if(ratio>=.08)continue
       clear=false
       // Only reduce the change of this face. Recheck its neighbours
       // before committing anything to the active muscle surface.
       const gain=pass<4 ? .90/(1-ratio) : 0
       for(let k=i;k<i+3;k++){
         const a=faces[k]
         for(let j=a;j<a+3;j++)trial[j]=x[j]+gain*(trial[j]-x[j])
       }
     }
     if(clear){x.set(trial);return}
   }
   // On failure retain the untouched FEM frame.
 }
}
export function decodeGlide(joint,parts,buffer){
 const {blend,poses,header,offsets}=glideLayout(joint,parts)
 const bytes=(header.length+1)*4
 const count=buffer.byteLength>=bytes?new Uint32Array(buffer,0,header.length+1)[header.length]:0
 const row=rowIndex(buffer,bytes+2*count,3*count,poses)
 if(!count||count>offsets.length||
    new Uint32Array(buffer,0,header.length).some((v,i)=>v!==header[i]))
   throw Error('Incompatible muscle glide data for '+joint)
 const ids=new Uint16Array(buffer,bytes,count)
 const dst=Uint32Array.from(ids,(j,i)=>{
   if(j>=offsets.length||i&&j<=ids[i-1])throw Error('Invalid muscle glide index')
   return offsets[j]
 })
 const apply=guardFaces(parts,dst)
 const data=new Int8Array(buffer,bytes+2*count),delta=new Float32Array(3*count)
 return (input,output,gain=1)=>{
   if(gain<=0)return
   delta.fill(0)
   blend(input,(k,w)=>{
     if(!w)return
     const base=row(k)*delta.length,f=w*gain/header[5]
     for(let i=0;i<delta.length;i++)delta[i]+=data[base+i]*f
   })
   apply(output,delta)
 }
}
