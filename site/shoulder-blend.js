import {MathUtils,Vector3} from './vendor/three.module.min.js'
import {cubic} from './shoulder-flow.js'
import {guardFaces} from './shoulder-surface.js'

const {smoothstep:s}=MathUtils
const band=(t,a,b,c,d)=>s(t,a,b)*(1-s(t,c,d))

// Reconstruct only the moving vertices of the problematic patches. Use
// world coordinates on the trunk and humeral coordinates on the long head.
export function shoulderBlend(rows,buffer,tag){
 const [magic,model,count,rank,...counts]=new Uint32Array(buffer,0,8)
 const n=3*count,grid=19*61
 if(magic!==0x31444c42||model!==tag||!rank||counts.reduce((a,b)=>a+b)!==count||
    buffer.byteLength!==4*(8+count+n+rank*(grid+n)))throw Error('Incompatible shoulder blend')
 const ids=new Uint32Array(buffer,32,count)
 const center=new Float32Array(buffer,32+4*count,n)
 const keys=new Float32Array(buffer,center.byteOffset+4*n,grid*rank)
 const basis=new Float32Array(buffer,keys.byteOffset+keys.byteLength)
 const offsets=[],weights=[],groups=[]
 const parts=['upper','lower','lat','triLong'].map(id=>rows.find(r=>r.part.id===id))
 for(const [k,{start,mobile,part}] of parts.entries()){
   const first=offsets.length
   for(let j=0;j<counts[k];j++){
     const i=ids[first+j]
     if(!mobile[i]||j&&i<=ids[first+j-1])throw Error('Invalid shoulder patch')
     const x=part.rest[3*i],y=part.rest[3*i+1]
     offsets.push(start+3*i)
     weights.push(k===0?(i===160?1:.48):k===1?band(y,1130,1155,1278,1305):
       k===2?s(-x,128,155)*s(y,1250,1285):1)
   }
   groups.push({first,end:offsets.length})
 }
 // The latissimus tendon turns around this edge. Keep its interpolated
 // trajectory while checking the triangles attached to it.
 const guard=guardFaces(parts,offsets,true,false,[parts[2].start+3*958])
 const factors=new Float64Array(rank),delta=new Float32Array(n),p=new Vector3()
 return ({plane:x,elevation:y,roll},arm,points)=>{
   if(roll||x<0||x>90||y<35)return
   const gain=[
     band(y,133,148,166,180)*band(x,7,18,35,50),
     band(y,70,90,145,170),
     s(y,134,158),
     (band(y,47,64,86,103)*band(x,24,33,42,54)+band(y,119,140,166,179)*band(x,10,22,38,54))
   ]
   if(!gain.some(Boolean))return
   factors.fill(0)
   cubic(x/5,18,(i,u)=>cubic(y/3,60,(j,v)=>{
     const a=(61*i+j)*rank
     for(let k=0;k<rank;k++)factors[k]+=keys[a+k]*u*v
   }))
   delta.fill(0)
   for(const [g,{first,end}] of groups.entries()){
     if(!gain[g])continue
     for(let k=0;k<rank;k++){
       const a=k*n,f=factors[k]
       for(let j=first*3;j<end*3;j++)delta[j]+=f*basis[a+j]
     }
     for(let i=first;i<end;i++){
       const j=i*3,b=offsets[i],w=weights[i]*gain[g]
       p.set(center[j]+delta[j],center[j+1]+delta[j+1],center[j+2]+delta[j+2])
       if(g===3)p.applyQuaternion(arm.q).add(arm.offset)
       delta[j]=w*(p.x-points[b])
       delta[j+1]=w*(p.y-points[b+1])
       delta[j+2]=w*(p.z-points[b+2])
     }
   }
   guard(points,delta)
 }
}
