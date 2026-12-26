// One right-side solve in world millimetres, independent of render layers.
// The three humerus-local meshes have no slot in the original pose tracks.
import {Vector3,MathUtils} from './vendor/three.module.min.js'
import {samples,blendShoulder} from './shoulder-cache.js'
import {rowIndex} from './asset-data.js'
import {areaRatio} from './joint-glide.js'

const ids={
 'Sternocleidomastoid muscle':'scm','Omohyoid muscle':'omo','Subclavius muscle':'subclav',
 'Clavicular head of pectoralis major muscle':'chestA',
 'Sternocostal head of pectoralis major muscle':'chestS',
 '(Abdominal part of pectoralis major muscle)':'chestB',
 'Long head of biceps brachii':'biLong','Short head of biceps brachii':'biShort',
 'Coracobrachialis muscle':'coraco','Long head of triceps brachii':'triLong',
 'Brachialis muscle':'brachialis','Medial head of triceps brachii':'triMed',
 'Lateral head of triceps brachii':'triLat'
}
const {smoothstep}=MathUtils
function mobility(pair,id){
 const w=pair.part?.w||pair.chest?.w,r=pair.rest
 let bottom=Infinity,top=-Infinity
 for(let i=1;i<r.length;i+=3){bottom=Math.min(bottom,r[i]);top=Math.max(top,r[i])}
 return Float32Array.from({length:r.length/3},(_,j)=>{
   if(w)return w[j]===0||w[j]===255?0:1
   // Auxiliary meshes lack painted footprints. Lock both ends and
   // feather the transition, retaining the existing elbow/wrist boundary.
   const y=r[3*j+1],u=(y-bottom)/(top-bottom)
   const v=id==='omo'?(-r[3*j]-10)/99:u
   const ends=smoothstep(v,.055,.19)*(1-smoothstep(v,.89,.975))
   return ends*(pair.kind==='arm'||pair.kind==='cross'?smoothstep(y,1150,1225):1)
 })
}
export function shoulderDomain(group,length){
 const rows=[]
 for(const pair of group){
   const id=pair.part?.id||ids[pair.name]
   if(!id&&!pair.soft)continue
   if(!id)throw Error('Missing shoulder tissue '+pair.name)
   const {rest,right,soft}=pair
   const start=soft?pair.start:length
   if(!soft)length+=rest.length
   const part={id,rest,indices:right.geometry.index.array}
   const row={part,pair,start,mobile:mobility(pair,id)}
   if(!soft)pair.armSurface=row
   rows.push(row)
 }
 const points=new Float32Array(length),tmp=new Vector3()
 const arm=rows.filter(r=>!r.pair.soft)
 function gather(base,frame){
   points.set(base)
   for(const {part,start} of arm)for(let i=0;i<part.rest.length;i+=3)
     tmp.fromArray(part.rest,i).applyQuaternion(frame.q).add(frame.offset).toArray(points,start+i)
   return points
 }
 function scatter(base,frame){
   base.set(points.subarray(0,base.length))
   const inv=frame.q.clone().invert()
   for(const {part,start} of arm)for(let i=0;i<part.rest.length;i+=3)
     tmp.fromArray(points,start+i).sub(frame.offset).applyQuaternion(inv).toArray(points,start+i)
 }
 return {rows,gather,scatter,points}
}
export function surfaceLayout(rows){
 let tag=2166136261
 const hash=n=>tag=Math.imul(tag^n,16777619)>>>0
 const offsets=[]
 for(const {part,start,mobile} of rows){
   hash(start)
   for(const c of part.id)hash(c.charCodeAt(0))
   for(const n of part.indices)hash(n)
   for(const v of part.rest)hash(Math.round(v*128))
   for(const [j,m] of mobile.entries()){
     hash(Math.round(m*65536))
     if(m)offsets.push(start+3*j)
   }
 }
 for(const input of samples)for(const v of Object.values(input))hash(Math.round(v*1e4))
 return {offsets,header:[0x31534654,1,tag,samples.length,offsets.length,16]}
}
// A nearly edge-on triangle can reverse on rounding or between knots.
// Project the signed area along the shortest free-vertex gradient, with
// no change to a locked footprint. Backtrack only the offending mesh if
// the local projection cannot converge.
export function guardFaces(rows,offsets,local=false,fold=false,guides=[]){
 const n=new Vector3(),edge=new Vector3()
 const vertices=[new Vector3(),new Vector3(),new Vector3()]
 const gradients=vertices.map(()=>new Vector3())
 const active=new Set(offsets)
 // Sampled guide points move with the pose. Project their neighbours first.
 for(const j of guides)active.delete(j)
 const regions=rows.map(({part,start})=>{
   const faces=Uint32Array.from(part.indices,i=>start+3*i)
   return {extendedSurface:['deltP','pec','serratus'].includes(part.id),faces,start,end:start+part.rest.length}
 })
 let trial
 return (x,delta,reference=x)=>{
   trial??=new Float32Array(x.length)
   trial.set(x)
   for(let i=0;i<offsets.length;i++)for(let c=0;c<3;c++)trial[offsets[i]+c]+=delta[3*i+c]
   for(const {extendedSurface,faces:f,start,end} of regions){
     // Thin surfaces at the posterior shoulder, pec minor and serratus need
     // more projection passes. Retracting the whole muscle causes a jump.
     const extended=fold||(extendedSurface&&!local)
     const stop=extended?96:local?48:24
     for(let pass=0;pass<=stop;pass++){
       let ok=true
       for(let i=0;i<f.length;i+=3){
         const a=f[i],b=f[i+1],c=f[i+2]
         const ratio=areaRatio(reference,trial,a,b,c)
         if(ratio>=.10)continue
         ok=false
         if(!fold&&local&&pass>=12&&pass<36){
           // Only retract the incident patch. A single sliver should not
           // switch off a whole material bundle between two nearby frames.
           for(const v of [a,b,c])if(active.has(v))for(let j=v;j<v+3;j++)
             trial[j]=pass>=30?x[j]:x[j]+.7*(trial[j]-x[j])
           continue
         }
         if(pass>=(extended?84:12))break
         edge.fromArray(reference,a)
         n.fromArray(reference,b).sub(edge).cross(vertices[0].fromArray(reference,c).sub(edge))
         for(let j=0;j<3;j++)vertices[j].fromArray(trial,f[i+j])
         let sum=0
         for(let j=0;j<3;j++)if(active.has(f[i+j])){
           const g=gradients[j].subVectors(vertices[(j+1)%3],vertices[(j+2)%3]).cross(n)
           sum+=g.lengthSq()
         }
         const gain=(.22-ratio)*n.lengthSq()/Math.max(1e-15,sum)
         for(let j=0;j<3;j++)if(active.has(f[i+j]))
           vertices[j].add(gradients[j].multiplyScalar(gain).clampLength(0,.65)).toArray(trial,f[i+j])
       }
       if(ok)break
       if(pass>=stop-12)for(let j=start;j<end;j++)trial[j]=pass===stop?x[j]:x[j]+.65*(trial[j]-x[j])
     }
   }
   x.set(trial)
 }
}
export function decodeSurface(domain,buffer,solid=null,local=false){
 const {offsets,header}=surfaceLayout(domain.rows)
 const bytes=(header.length+1)*4
 const count=buffer.byteLength>=bytes?new Uint32Array(buffer,0,header.length+1)[header.length]:0
 const row=rowIndex(buffer,bytes+2*count,3*count,samples)
 if(!count||count>offsets.length||
    new Uint32Array(buffer,0,header.length).some((v,i)=>v!==header[i]))
   throw Error('Incompatible shoulder contact data')
 const ids=new Uint16Array(buffer,bytes,count)
 const target=Uint32Array.from(ids,(id,i)=>{
   if(id>=offsets.length||i&&id<=ids[i-1])throw Error('Invalid shoulder contact index')
   return offsets[id]
 })
 const data=new Int8Array(buffer,bytes+2*count),delta=new Float32Array(3*count)
 const apply=guardFaces(domain.rows,target)
 const protect=solid&&guardFaces(domain.rows,offsets,local)
 return (input,frame,base)=>{
   delta.fill(0)
   blendShoulder(input,(id,w)=>{
     if(!w)return
     const first=row(id)*delta.length,gain=w/header[5]
     for(let i=0;i<delta.length;i++)delta[i]+=data[first+i]*gain
   })
   apply(domain.gather(base,frame),delta)
   solid?.(input,domain.points,protect,frame)
   domain.scatter(base,frame)
 }
}
