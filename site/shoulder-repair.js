import {frontEdges} from './front-edges.js'
import {blendRelief,reliefPoses} from './shoulder-relief.js'
import {Vector3,MathUtils} from './vendor/three.module.min.js'
import {constrain,limits} from './shoulder-rig.js'
import {guardFaces} from './shoulder-surface.js'
import {rolledEdges,bellyArc} from './shoulder-turns.js'

// v5 retains the original 2-degree corrections inside the front sector.
// The final sparse layer has its own 3 x 61 editable keys.
let size=0
const frontIndex=Int32Array.from(reliefPoses,p=>p.plane>=0&&p.plane<=90&&!p.roll?size++:-1)
// The long tendon needs a humerus-local target: a world-space difference
// against the old path would inherit its folds between two painted poses.
export function repairShoulder(rows,buffer,tag){
 const invalid=()=>{throw Error('Incompatible shoulder repair data')}
 if(buffer.byteLength<24)invalid()
 const [magic,version,layout,count,n,scale]=new Uint32Array(buffer,0,6)
 const front=version>=5,stride=91
 const samples=front?size:reliefPoses.length
 const masks=version>=3?samples*4:0
 if(magic!==0x31525053||![1,2,3,4,5,6].includes(version)||layout!==tag||count!==(front?273:364)||!n||n>65535||
    scale!==256)invalid()
 const end=24+n*(4+count*6)+(version>=2?58*6*samples:0)
 const tail=end+masks+end%4
 if(buffer.byteLength<tail+(front?8:0)||(!front&&buffer.byteLength!==tail))invalid()
 const refine=front&&frontLayer(rows,buffer,tail,invalid,version===6)
 const entries=new Uint16Array(buffer,24,n*2)
 const keys=new Int16Array(buffer,24+n*4)
 const trim=version>=2?keys.subarray(n*3*count):null
 const seam=masks?new Float32Array(buffer,end+end%4,samples):null
 if(seam?.some(v=>!(v>=0&&v<=1)))invalid()
 const offsets=[],parts=new Set(),targets=[],pins=new Set([313,314,317,318,321])
 let last=-1
 for(let k=0;k<n;k++){
   const id=entries[2*k],j=entries[2*k+1],row=rows[id]
   if(!row||j>=row.mobile.length||id*65536+j<=last)invalid()
   last=id*65536+j
   if(row.part.id==='biLong'){
     if(j<188)invalid()
     targets.push({offset:row.start+3*j,j,weight:MathUtils.smoothstep(row.part.rest[3*j+1],1386,1406)})
   }else{
     if(!row.mobile[j])invalid()
     parts.add(row)
     offsets.push(row.start+j*3)
   }
 }
 if(targets.length!==148)invalid()
 // Untouched tissues are never sent through a second face guard.
 const ids=[],local=[],posterior=[],rim=[]
 const border={
   deltP:new Set([193,261,262,284,265,312,295,315,196,267,287,325,304]),
   triLong:new Set([208,210,261,272,202,239,240,250,207,259])
 }
 for(let k=0;k<n;k++){
   const id=rows[entries[2*k]].part.id
   if(id==='biLong')local.push(3*k)
   else{
     ids.push(3*k)
     posterior.push(id==='deltP'||id==='triLong')
     rim.push(border[id]?.has(entries[2*k+1]))
   }
 }
 const guard=parts.size&&guardFaces([...parts],offsets,true,true)
 const turns=!front&&version>=3&&rolledEdges(rows)
 const arc=!front&&version>=4&&bellyArc(local)
 let reference
 const d=new Float32Array(n*3),changes=new Float32Array(ids.length*3)
 const center=new Vector3(-167.2,1317.8,-26.8),p=new Vector3(),shift=new Vector3()
 function add(index,w){
   if(!w)return
   const start=index*d.length
   for(let k=0;k<d.length;k++)d[k]+=keys[start+k]*(w/scale)
 }
 return (input,arm,points)=>{
   const pose=constrain(input)
   if(front&&(pose.roll||pose.plane<0||pose.plane>90))return
   if(front)input={elevation:pose.elevation,plane:MathUtils.clamp(pose.plane,0,90),roll:0}
   const {plane,elevation,roll}=front?input:pose
   const y=elevation/2,low=Math.floor(y),u=y-low
   function track(first,w){
     add(first+low,w*(1-u))
     if(u)add(first+low+1,w*u)
   }
   d.fill(0)
   if(plane<0){
     const w=plane/limits(elevation).minPlane
     track(273,w);track(0,1-w)
   }else if(plane<40){
     track(0,1-plane/40);track(stride,plane/40)
   }else{
     const w=Math.min(1,(plane-40)/50)
     track(stride,1-w);track(2*stride,w)
   }
   // Respect the actual scapular attachment in off-plane and rolled poses.
   shift.set(0,0,0)
   const target=k=>p.fromArray(d,local[k]).add(center).applyQuaternion(arm.q).add(arm.offset)
   for(let k=0;k<targets.length;k++){
     const {j,offset}=targets[k]
     if(pins.has(j)){
       shift.sub(target(k))
       shift.add(p.fromArray(points,offset))
     }
   }
   shift.multiplyScalar(1/pins.size)
   let release=0
   if(trim)blendRelief(input,(id,w)=>{
     if(front)id=frontIndex[id]
     if(seam)release+=w*seam[id]
     const base=local[278-188]
     for(let k=0;k<174;k++)d[base+k]+=trim[174*id+k]*(w/512)
   })
   const margin=front?Math.max(release,frontEdges(plane,elevation,d,local)):release
   if(arc)arc(plane,elevation,roll,d)
   for(let k=0;k<targets.length;k++){
     const {offset,j,weight}=targets[k]
     if(!pins.has(j))target(k).addScaledVector(shift,weight).toArray(points,offset)
   }
   const turning=turns&&(roll<-4||plane>90)&&elevation<154
   if(turning){
     reference??=new Float32Array(points.length)
     reference.set(points)
   }
   if(guard){
     const gain=1/(1+(roll/24)**2+(Math.max(0,plane-90)/22)**2)
     for(let k=0;k<ids.length;k++){
       const weight=posterior[k]?gain*(1-(rim[k]?margin:release)):gain
       for(let c=0;c<3;c++)changes[k*3+c]=d[ids[k]+c]*weight
     }
     guard(points,changes)
   }
   if(turning)turns({plane,elevation,roll},arm,points,reference)
   if(refine)refine(plane,elevation,points)
 }
}

// v6 keeps the 11a layer intact. Guard the new posterior contour
// against that exact surface, including its very thin folded margins.
function frontLayer(rows,buffer,start,invalid,withOutline=false){
 if(buffer.byteLength<start+8)invalid()
 const [n,count]=new Uint32Array(buffer,start,2)
 const end=start+8+n*(4+183*6)+10*count
 if(!n||n>65535||end>buffer.byteLength||(!withOutline&&end!==buffer.byteLength))invalid()
 const outline=withOutline&&frontLayer(rows,buffer,Math.ceil(end/4)*4,invalid)
 const pairs=new Uint16Array(buffer,start+8,n*2)
 const keys=new Int16Array(buffer,start+8+4*n,183*n*3)
 // A few isolated reversals belong to the inherited 2-degree keys.
 // Apply their edits under the same face guard as the 3-degree brush.
 const edits=new Int16Array(buffer,keys.byteOffset+keys.byteLength,count*5)
 const corrections=Array.from({length:273},()=>[])
 for(let k=0;k<edits.length;k+=5){
   const pose=edits[k],index=edits[k+1]&65535
   if(pose<0||pose>=273||index>=n)invalid()
   corrections[pose].push({offset:3*index,k:k+2})
 }
 const parts=new Set(),offsets=[]
 let last=-1
 for(let k=0;k<n;k++){
   const id=pairs[2*k],j=pairs[2*k+1],r=rows[id]
   if(!r?.mobile[j]||id*65536+j<=last)invalid()
   last=id*65536+j
   offsets.push(r.start+j*3)
   parts.add(r)
 }
 const apply=guardFaces([...parts],offsets,true,true)
 const d=new Float32Array(n*3)
 return (p,e,points)=>{
   const y=e/3,i=Math.min(59,Math.floor(y)),v=y-i
   const s=p<=40?0:61,w=p<=40?p/40:(p-40)/50
   const a=(s+i)*d.length,b=a+61*d.length
   for(let k=0;k<d.length;k++){
     const l=keys[a+k]*(1-v)+keys[a+d.length+k]*v
     const r=keys[b+k]*(1-v)+keys[b+d.length+k]*v
     d[k]=(l*(1-w)+r*w)/256
   }
   const t=e/2,i0=Math.min(89,Math.floor(t)),f=t-i0
   function touch(i,w){
     for(const {offset,k} of corrections[i]){
       for(let c=0;c<3;c++)d[offset+c]+=edits[k+c]*w/256
     }
   }
   const left=i0+(p<=40?0:91)
   touch(left,(1-f)*(1-w));touch(left+1,f*(1-w))
   touch(left+91,(1-f)*w);touch(left+92,f*w)
   apply(points,d)
   if(outline)outline(p,e,points)
 }
}
