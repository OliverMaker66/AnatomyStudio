import {separateBack} from './back-contact.js'
import {asset} from './asset-data.js'
import {neighbours,matchSheet,orientSheet} from './sheet.js'
import {limitStretch} from './vendor/xpbd.js'
import {exclude,volume6,relax,recoverVolume} from './soft-tissue.js'
import {Vector3,Quaternion,MathUtils} from './vendor/three.module.min.js'

// Layer, label, attachment A/B, typical line of action in atlas coordinates,
// short attachment guide. The two halves share the same material coordinates.
export const anatomy={
 upper:['surface','斜方肌上束','ribs','clavicle',[-1,-1,.6],'枕骨、项韧带 → 锁骨外侧 1/3'],
 middle:['surface','斜方肌中束','ribs','scapula',[-1,0,.35],'下颈及上胸椎棘突 → 肩峰、肩胛冈上唇'],
 lower:['surface','斜方肌下束','ribs','scapula',[-.42,1,.18],'中下胸椎棘突 → 肩胛冈内侧端'],
 deltA:['surface','三角肌前束','clavicle','arm',[-.45,-1,-.1],'锁骨外侧段 → 肱骨三角肌粗隆'],
 deltM:['surface','三角肌中束','scapula','arm',[-.2,-1,0],'肩峰 → 肱骨三角肌粗隆'],
 deltP:['surface','三角肌后束','scapula','arm',[-.5,-1,.4],'肩胛冈 → 肱骨三角肌粗隆'],
 lat:['surface','背阔肌','ribs','arm',[-.6,1,.25],'下胸椎、胸腰筋膜等 → 肱骨结节间沟底'],
 serratus:['deep','前锯肌','ribs','scapula',[.25,.3,-1],'第 1–9 肋外侧 → 肩胛骨内侧缘肋面及下角'],
 rMajor:['deep','大菱形肌','ribs','scapula',[-.75,-1,0],'T2–T5 棘突 → 肩胛冈根部至下角的内侧缘'],
 rMinor:['deep','小菱形肌','ribs','scapula',[-1,-.9,-.15],'下项韧带、C7–T1 → 肩胛冈根部'],
 levator:['deep','肩胛提肌','ribs','scapula',[-.33,-1,-.45],'C1–C4 横突 → 肩胛骨上角与内侧缘上段'],
 pec:['deep','胸小肌','ribs','scapula',[-.25,1,-.55],'第 3–5 肋 → 肩胛骨喙突'],
 major:['deep','大圆肌','scapula','arm',[-1,.65,.7],'肩胛骨下角背面 → 肱骨结节间沟内侧唇'],
 supra:['cuff','冈上肌','scapula','arm',[-1,.03,.53],'冈上窝 → 肱骨大结节上部'],
 infra:['cuff','冈下肌','scapula','arm',[-1,.38,.6],'冈下窝 → 肱骨大结节中部及上部'],
 minor:['cuff','小圆肌','scapula','arm',[-1,.65,.7],'肩胛骨外侧缘背面 → 肱骨大结节下部'],
 sub:['cuff','肩胛下肌','scapula','arm',[-1,.42,1],'肩胛下窝 → 肱骨小结节']
}
const {clamp,smoothstep}=MathUtils
const V=(...v)=>new Vector3(...v)
const head=V(-167.2,1381.8,-26.8)
const shaft=V(-215,1101,-41).sub(head).normalize()
const radial=V()
const sleeve=V()
const fixed={q:new Quaternion(),offset:V(),point:p=>p.clone()}
const fieldKeys=['ribs','scapula','arm','clavicle']
export async function loadRig(){
 const [meta,buffer]=await Promise.all(['muscle-rig.json','muscle-rig.bin'].map(asset))
 return createRig(meta,new Uint8Array(buffer))
}
export function createRig(meta,data){
 const fields=fieldKeys.map(key=>{
   const [offset,h,x,y,z,w,d,t]=meta.fields[key]
   return {key,data:data.subarray(offset,offset+w*d*t),h,x,y,z,w,d,t}
 })
 return {seating:meta.seating,registration:meta.registration,parts:meta.parts,anchors:meta.anchors,surface:meta.surface,fields,data}
}
const pt=V(),v1=V(),v2=V(),q=new Quaternion()
export function bindPart(rig,name,positions,indices){
 const [id,offset,count]=rig.parts[name]
 if(positions.length!==count*3)throw Error('Unexpected mesh: '+name)
 positions=positions.slice()
 for(const [k,p] of Object.entries(rig.surface[name]))positions.set(p,3*Number(k))
 for(const [k,p] of Object.entries(rig.registration?.[name]||{}))positions.set(p,3*Number(k))
 const w=rig.data.subarray(offset,offset+count)
 const edges=[],lengths=[],degrees=new Float32Array(count),seen=new Set()
 for(let j=0;j<indices.length;j++){
   const i=indices[j],k=indices[j%3===2?j-2:j+1],key=Math.min(i,k)*count+Math.max(i,k)
   if(seen.has(key))continue
   seen.add(key)
   const length=v1.fromArray(positions,3*i).distanceTo(v2.fromArray(positions,3*k))
   if(length<.02)continue
   edges.push(3*i,3*k);lengths.push(length)
   degrees[i]++;degrees[k]++
 }
 const meshEdges=lengths.length
 // The atlas splits latissimus into three closed slips. Tie neighbouring
 // margins with elastic links so different endpoint weights don't open
 // slots in the posterior axillary fold. Keep the bone anchors independent.
 if(id==='lat'){
   const root=Uint16Array.from(w,(_,i)=>i)
   function find(i){
     while(root[i]!==i)i=root[i]
     return i
   }
   for(let k=0;k<edges.length;k+=2)root[find(edges[k]/3)]=find(edges[k+1]/3)
   for(let i=0;i<count;i++)root[i]=find(i)
   for(let i=0;i<count;i++){
     if(!w[i])continue
     v1.fromArray(positions,3*i)
     for(let j=i+1;j<count;j++){
       if(root[i]===root[j]||Math.abs(v1.y-positions[3*j+1])>10)continue
       const d=v1.distanceToSquared(v2.fromArray(positions,j*3))
       if(d>=100||d<.01)continue
       edges.push(3*i,3*j);lengths.push(Math.sqrt(d))
       degrees[i]++;degrees[j]++
     }
   }
 }
 const [layer,,from,to]=anatomy[id]
 const patch=value=>{
   const mean=V()
   let n=0
   for(let j=0;j<count;j++)if(w[j]===value){mean.add(v1.fromArray(positions,3*j));n++}
   return mean.divideScalar(n)
 }
 let attached=null
 if(name in rig.anchors){
   const stream=new DataView(rig.data.buffer,rig.data.byteOffset+rig.anchors[name],count*6)
   attached=Float32Array.from({length:3*count},(_,k)=>stream.getInt16(k*2,true)/16)
 }
 const part={indices,meshEdges,attached,origin:patch(0),end:patch(255),name,id,layer,from,to,w,rest:positions,edges:new Uint16Array(edges),
   lengths:new Float32Array(lengths),degrees,target:new Float32Array(positions.length),den:new Float32Array(count),correction:new Float32Array(positions.length)}
 // The final bearing surface is evaluated in the parent bone frame.
 // Keep the reference mesh for the FE basis and its cache signature.
 part.boneRest=part.rest.slice()
 for(const [j,xyz] of Object.entries(rig.seating?.[id]||{})){
   if(w[j]!==0&&w[j]!==255)throw Error('Free vertex in a rigid footprint')
   part.boneRest.set(xyz,3*Number(j))
 }
 part.volume=volume6(part,positions)
 const radius=({lower:35,middle:19,upper:18,rMajor:23,rMinor:40,lat:22,infra:14,sub:24,supra:22,minor:11,major:13,deltA:18,deltM:18,deltP:18,pec:13,levator:14})[id]
 if(radius)part.sheet=neighbours(part,radius)
 rig.support??={}
 rig.support[id]=part
 part.surface=new Float32Array(positions.length)
 return part
}

function arcWeight(id,u){
 // Keep the belly on its own fossa. The mobile part near the tendon
 // takes up most of the relative rotation of the humeral head.
 return id==='supra'||id==='sub'?u*u*u:u
}
// For muscles passing the shoulder, solve the displaced surface from
// its rotated edge vectors, with the ends as Dirichlet constraints. This
// spreads strain into the belly, even when the humerus turns past 90°.
function restoreShape(part,bones,out){
 const {from,to,w,rest,edges,lengths,correction:c}=part
 const target=part.target, den=part.den
 const deltoid=part.id.startsWith('delt')
 const overhead=deltoid?smoothstep(shaft.clone().applyQuaternion(bones.arm.q).y,.08,.96):0
 const turned=new Quaternion()
 target.fill(0);den.fill(0)
 const a=bones[from],b=bones[to]
 for(let k=0;k<lengths.length;k++){
   const i=edges[2*k],j=edges[2*k+1],u=(w[i/3]+w[j/3])/510
   const amount=1/Math.max(3,lengths[k])
   q.slerpQuaternions(a.q,b.q,arcWeight(part.id,u))
   if(overhead){
     turned.setFromAxisAngle(shaft,1.34*(1-smoothstep(u,.18,.94))).premultiply(b.q)
     q.slerp(turned,overhead*smoothstep(u,.05,.27))
   }
   v1.fromArray(rest,i).sub(v2.fromArray(rest,j)).applyQuaternion(q).multiplyScalar(amount)
   target[i]+=v1.x;target[i+1]+=v1.y;target[i+2]+=v1.z
   target[j]-=v1.x;target[j+1]-=v1.y;target[j+2]-=v1.z
   den[i/3]+=amount;den[j/3]+=amount
 }
 for(let round=0;round<(deltoid?26:18);round++){
   c.set(target)
   for(let k=0;k<lengths.length;k++){
     const i=edges[2*k],j=edges[2*k+1]
     const s=1/Math.max(3,lengths[k])
     c[i]+=s*out[j];c[i+1]+=s*out[j+1];c[i+2]+=s*out[j+2]
     c[j]+=s*out[i];c[j+1]+=s*out[i+1];c[j+2]+=s*out[i+2]
   }
   for(let j=0;j<w.length;j++){
     if(w[j]===0||w[j]===255||!den[j])continue
     const i=j*3,s=.84/den[j]
     out[i]=out[i]*.16+s*c[i]
     out[i+1]=out[i+1]*.16+s*c[i+1]
     out[i+2]=out[i+2]*.16+s*c[i+2]
   }
 }
}

// The rotator cuff wraps around the head. Transport in its moving frame
// rather than interpolating a chord through the joint. Broad thoracic
// muscles slide around the rib cage. Both attachment patches are rigid.
function transport(part,bones,out){
 const {id,from,to,w,rest}=part,a=bones[from],b=bones[to]
 const wrap=from!=='ribs',deltoid=id.startsWith('delt')
 const overhead=deltoid?smoothstep(shaft.clone().applyQuaternion(b.q).y,.08,.96):0
 const raised=id==='lat'?smoothstep(shaft.clone().applyQuaternion(b.q).y,.05,.92):0
 const ca=a.point(head),cb=b.point(head)
 const start=a.point(part.origin),end=b.point(part.end)
 const anchor=V()
 const base=V(),after=V()
 for(let j=0;j<w.length;j++){
   const i=j*3,u=w[j]/255
   pt.fromArray(rest,i)
   v1.copy(pt).applyQuaternion(a.q).add(a.offset)
   v2.copy(pt).applyQuaternion(b.q).add(b.offset)
   if(u===0){v1.toArray(out,i);continue}
   if(u===1){v2.toArray(out,i);continue}
   if(deltoid||id==='major'){
     q.slerpQuaternions(a.q,b.q,u)
     pt.sub(anchor.lerpVectors(part.origin,part.end,u)).applyQuaternion(q)
     pt.add(anchor.lerpVectors(start,end,u))
     if(deltoid){
       const depth=4*u*(1-u)*smoothstep(b.q.angleTo(a.q),.85,2.1)
       pt.z-=depth*(id==='deltA'?5:16)
       // Near overhead, describe the belly in cylindrical coordinates
       // about the raised humerus. Keep the acromial origin in place,
       // then wind around the shaft towards the deltoid tuberosity.
       if(overhead>0){
         sleeve.fromArray(rest,i).sub(head)
         const axial=sleeve.dot(shaft)
         radial.copy(sleeve).addScaledVector(shaft,-axial)
         const proximal=1-smoothstep(axial,-8,110)
         radial.applyAxisAngle(shaft,1.34*proximal)
         const r=radial.length()
         radial.multiplyScalar((.84+4/Math.max(12,r)))
         sleeve.copy(radial).addScaledVector(shaft,axial+39*clamp((112-axial)/148,0,1))
         sleeve.applyQuaternion(b.q).add(cb)
         pt.lerp(sleeve,overhead*smoothstep(u,0,.18)*(1-smoothstep(u,.87,1)))
       }
     }
   }else if(part.attached){
     base.fromArray(part.attached,i)
     after.copy(base).applyQuaternion(b.q).add(b.offset)
     if(id==='serratus'){
       // Carry each rib slip towards its own insertion along the curved
       // chest wall. Use elliptical polar coordinates in the transverse plane.
       const angle=(Math.atan2(after.z,-after.x*.8)-Math.atan2(base.z,-base.x*.8))*u
       const scale=1+u*(Math.hypot(after.x*.8,after.z)/Math.max(1,Math.hypot(base.x*.8,base.z))-1)
       const x=-pt.x*.8,z=pt.z
       pt.x=-(x*Math.cos(angle)-z*Math.sin(angle))*scale/.8
       pt.z=(x*Math.sin(angle)+z*Math.cos(angle))*scale
       pt.y+=u*(after.y-base.y)
     }else{
       pt.addScaledVector(after.sub(base),u)
       if(id==='lat'){
         pt.lerp(v2,smoothstep(u,.72,1))
         // Sweep the axillary fold forward around the rising inferior angle.
         // Atlas-specific guide distances in mm, not measured muscle excursion.
         const arch=smoothstep(u,.04,.38)*(1-smoothstep(u,.66,.99))
         pt.x-=raised*30*arch
         pt.z+=raised*smoothstep(pt.z,-107,-25)*56*arch
       }
       if(id==='middle'||id==='lower'){
         pt.z-=smoothstep(b.q.angleTo(a.q),.25,1)*4*u*(1-u)*(id==='middle'?15:8)
       }
     }
   }else if(wrap){
     q.slerpQuaternions(a.q,b.q,arcWeight(id,u))
     pt.sub(head).applyQuaternion(q).addScaledVector(ca,1-u).addScaledVector(cb,u)
     // Preserve muscle thickness while allowing tissue away from the head
     // to take a straighter path between its moving attachments.
     const linear=arcWeight(id,.12)
     pt.lerp(v1.lerp(v2,u),linear)
   }else{
     pt.lerpVectors(v1,v2,u)
   }
   pt.toArray(out,i)
 }
}

// The blade can pass through the entire sheet in one scrub. An unsigned
// nearest-surface correction alone cannot tell which side the sheet belongs on.
// Sample a one-sided obstacle in height and arc around the thorax (mm).
const pitch=4, arcScale=148, rows=118,cols=124
function surfaceSamples(rig,key){
 const f=rig.fields.find(x=>x.key===key)
 const pts=[]
 for(let k=1;k<f.t-1;k++)for(let j=1;j<f.d-1;j++)for(let i=1;i<f.w-1;i++){
   const s=f.data[(k*f.d+j)*f.w+i]
   if(s>=123&&s<=133)pts.push(V(f.x+i*f.h,f.y+j*f.h,f.z+k*f.h))
 }
 return pts
}
function track(rig,t){
 const map=rig.track??=new Float32Array(rows*cols)
 map.fill(0)
 const p=V()
 function stamp(x,y,z,thickness){
   const u=(Math.atan2(z,-x)*arcScale+260)/pitch,v=(y-1058)/pitch
   if(u<0||v<0||u>=cols-1||v>=rows-1)return
   const r=Math.hypot(z,x)+thickness
   for(let j=v|0;j<=(v|0)+1;j++)for(let i=u|0;i<=(u|0)+1;i++){
     const n=j*cols+i
     map[n]=Math.max(map[n],r-pitch*(Math.abs(v-j)+Math.abs(u-i)))
   }
 }
 // The ribs do not move in this atlas. Reuse their exterior support.
 if(!rig.thorax){
   for(const a of surfaceSamples(rig,'ribs'))stamp(a.x,a.y,a.z,11)
   rig.thorax=map.slice()
 }else map.set(rig.thorax)
 for(const a of rig.blade??=surfaceSamples(rig,'scapula')){
   p.copy(a).applyQuaternion(t.scapula.q).add(t.scapula.offset)
   stamp(p.x,p.y,p.z,14)
 }
 for(const id of ['infra','minor','serratus','major']){
   const deep=rig.support[id]
   const points=deform(deep,rig,t,deep.surface)
   for(let i=0;i<points.length;i+=3)stamp(points[i],points[i+1],points[i+2],id==='serratus'?10:13)
 }
 // Extend the obstacle smoothly beyond its borders, to support the sheet
 // before its edge reaches the bone. Limit fan-out near the axilla.
 for(let j=0;j<rows;j++){
   for(let k=j*cols+1;k<(j+1)*cols;k++)map[k]=Math.max(map[k],map[k-1]-pitch*.85)
   for(let k=(j+1)*cols-2;k>=j*cols;k--)map[k]=Math.max(map[k],map[k+1]-pitch*.85)
 }
 for(let k=cols;k<map.length;k++)map[k]=Math.max(map[k],map[k-cols]-pitch)
 for(let k=map.length-cols-1;k>=0;k--)map[k]=Math.max(map[k],map[k+cols]-pitch)
 const tmp=rig.blur??=new Float32Array(map.length)
 for(let n=0;n<2;n++){
   for(let i=1;i<map.length-1;i++)tmp[i]=(map[i-1]+2*map[i]+map[i+1])*.25
   for(let i=cols;i<map.length-cols;i++)map[i]=(tmp[i-cols]+2*tmp[i]+tmp[i+cols])*.25
 }
 return map
}
function protect(map,p,weight){
 const u=(Math.atan2(p.z,-p.x)*arcScale+260)/pitch,v=(p.y-1058)/pitch
 if(u<0||u>=cols-1||v<0||v>=rows-1)return
 const i=u|0,j=v|0,k=j*cols+i,x=u-i,y=v-j
 const bound=(map[k]*(1-x)+map[k+1]*x)*(1-y)+(map[k+cols]*(1-x)+map[k+cols+1]*x)*y
 const r=Math.hypot(p.x,p.z)
 if(r<.001)return
 const goal=r+Math.max(0,bound-r)*(1-smoothstep(weight,194,244))
 p.x*=goal/r;p.z*=goal/r
}

// Spread the contact displacement over neighbouring fibres before enforcing
// individual contacts. Moving a patch together preserves its thickness.
function drape(part,out,map){
 const {edges,w,den:lift,target:tmp}=part
 const p=V()
 lift.fill(0)
 for(let j=0;j<w.length;j++){
   if(!w[j]||w[j]===255)continue
   p.fromArray(out,3*j)
   const r=Math.hypot(p.x,p.z)
   protect(map,p,w[j])
   lift[j]=Math.max(0,Math.hypot(p.x,p.z)-r)
 }
 for(let pass=0;pass<8;pass++){
   tmp.fill(0,0,w.length)
   for(let k=0;k<edges.length;k+=2){
     const i=edges[k]/3,j=edges[k+1]/3
     const slack=part.lengths[k/2]*.46
     tmp[i]=Math.max(tmp[i],lift[j]-slack)
     tmp[j]=Math.max(tmp[j],lift[i]-slack)
   }
   for(let j=0;j<w.length;j++){
     if(!w[j]||w[j]===255)continue
     lift[j]=Math.max(lift[j],tmp[j]*(1-smoothstep(w[j],178,244)))
   }
 }
 for(let j=0;j<w.length;j++){
   if(!lift[j])continue
   const i=3*j,r=Math.hypot(out[i],out[i+2])
   const k=1+lift[j]/Math.max(1,r)
   out[i]*=k;out[i+2]*=k
 }
}

// Long edges can bridge over a convex obstacle even when both ends clear
// it. Project their midpoints, distributing the normal displacement to the
// two free endpoints. Work in Jacobi form to avoid index-order bias.
function bridge(part,out,map){
 const {edges,w,correction:c,den}=part
 const m=V(),q=V()
 c.fill(0);den.fill(0)
 for(let k=0;k<part.meshEdges;k++){
   const i=edges[k*2],j=edges[k*2+1]
   const a=w[i/3],b=w[j/3]
   if(a+b>396||(!a&&!b))continue
   m.fromArray(out,i);q.fromArray(out,j)
   if(m.distanceToSquared(q)<100)continue
   m.lerp(q,.5)
   protect(map,q.copy(m),(a+b)*.5)
   q.sub(m)
   if(q.lengthSq()<1e-6)continue
   for(let s=0;s<2;s++){
     const h=s?j:i
     if(!w[h/3]||w[h/3]===255)continue
     c[h]+=q.x;c[h+1]+=q.y;c[h+2]+=q.z;den[h/3]++
   }
 }
 for(let j=0;j<w.length;j++)if(den[j]){
   const i=3*j,step=.85/den[j]
   out[i]+=step*c[i];out[i+1]+=step*c[i+1];out[i+2]+=step*c[i+2]
 }
}

export function deform(part,rig,t,out){
 if(t!==part.lastPose){
   solve(part,rig,t,part.surface)
   part.lastPose=t
 }
 if(out!==part.surface)out.set(part.surface)
 return out
}
// A posterior depth envelope bridges the intercostal spaces. The muscle
// slides across adjacent ribs instead of snapping between their surfaces.
function chestWall(rig){
 const f=rig.fields.find(x=>x.key==='ribs')
 const a=new Float32Array(f.w*f.d)
 for(let i=0;i<a.length;i++){
   for(let k=0;k<f.t;k++){
     if(f.data[i+k*a.length]>140)continue
     a[i]=Math.max(0,-(f.z+k*f.h))
     break
   }
 }
 for(let j=0;j<f.d;j++){
   for(let i=1;i<f.w;i++){
     const k=i+j*f.w
     a[k]=Math.max(a[k],a[k-1]-f.h*1.5)
   }
   for(let i=f.w-2;i>=0;i--){
     const k=i+j*f.w
     a[k]=Math.max(a[k],a[k+1]-f.h*1.5)
   }
 }
 for(let k=f.w;k<a.length;k++)a[k]=Math.max(a[k],a[k-f.w]-f.h*.6)
 for(let k=a.length-f.w-1;k>=0;k--)a[k]=Math.max(a[k],a[k+f.w]-f.h*.6)
 return p=>{
   const u=(p.x-f.x)/f.h,v=(p.y-f.y)/f.h
   if(u<0||v<0||u>=f.w-1||v>=f.d-1)return
   const i=u|0,j=v|0,k=j*f.w+i,x=u-i,y=v-j
   const r=(a[k]*(1-x)+a[k+1]*x)*(1-y)+(a[k+f.w]*(1-x)+a[k+f.w+1]*x)*y
   p.z=Math.min(-r,p.z)
 }
}
function solve(part,rig,t,out){
 const bones={ribs:fixed,scapula:t.scapula,arm:t.arm,clavicle:t.clavicle}
 const id=part.id
 const dorsal=['lower','middle','rMajor','rMinor'].includes(id)
 const back=dorsal?(rig.chest??=chestWall(rig)):null
 const frames=rig.fields.filter(f=>id==='lat'?f.key==='arm':!dorsal||f.key!=='ribs').map(f=>[f,bones[f.key],bones[f.key].q.clone().invert()])
 transport(part,bones,out)
 if(part.to==='arm'||part.attached)restoreShape(part,bones,out)
 const p=V()
 // Stop the superficial deltoid from taking two opposite paths
 // through the head under axial rotation. Project its lateral belly
 // toward the lateral cap, then refine with the actual bone SDF.
 const center=id.startsWith('delt')?t.arm.point(head):null
 const axis=center&&shaft.clone().applyQuaternion(t.arm.q)
 const normal=V(),delta=V()
 // The lateral cap is valid for a hanging or level arm. Blend into
 // cylindrical wrapping as the humerus turns toward the overhead pose.
 const lateral=center?1-smoothstep(axis.y,.12,.81):0
 function route(p,i,weight){
   if(!lateral)return
   delta.copy(p).sub(center)
   const height=delta.dot(axis)
   // The clavicular slip is excluded to keep it clear of the clavicle.
   // Past the head, use the reference side of the shaft as a guide.
   // A nearest point inside its centreline can jump to the far side.
   if(id!=='deltA'&&height>6&&height<132){
     normal.fromArray(part.rest,i).sub(head)
     const axial=normal.dot(shaft)
     normal.addScaledVector(shaft,-axial).normalize()
     normal.applyAxisAngle(shaft,1.34*(1-smoothstep(axial,-8,110))*smoothstep(axis.y,.08,.96))
     normal.applyQuaternion(t.arm.q)
     const taper=smoothstep(height,6,34)*(1-smoothstep(height,100,132))*smoothstep(weight,18,80)
     const radius=16+8*(1-smoothstep(height,24,72))
     const diff=radius-delta.dot(normal)
     if(diff>0)p.addScaledVector(normal,Math.min(diff,9)*taper*lateral)
   }
   if(p.x<=center.x-27)return
   const radial=Math.hypot(p.y-center.y,p.z-center.z)
   if(radial>=52)return
   const mask=smoothstep(-part.rest[i],165,195)*smoothstep(weight,0,38)*(1-smoothstep(weight,140,245))
   const cap=center.x-(26-19*smoothstep(radial,0,44))
   p.x-=Math.max(0,p.x-cap)*lateral*mask*(1-smoothstep(radial,26,52))
 }
 const map=part.id==='lat'?track(rig,t):null
 if(map)drape(part,out,map)
 if(part.sheet){
   // Keep the broad proximal cuff aligned to the scapular fossae.
   const target=id==='sub'||id==='supra'?part.from:part.to
   orientSheet(part,bones[part.from],bones[target],map ? .15 : 1)
 }
 // As the subscapularis tendon turns away from the blade, gradually
 // release the broad rest-frame ties to avoid buckling its distal edge.
 const coupling=id==='sub'?1-smoothstep(t.upward,26,49):1
 const passes=map?21:part.to==='arm'?12:10
 for(let pass=0;pass<passes;pass++){
   if(id==='sub')jacobi(part,out)
   else relax(part,out,pass)
   if(part.sheet)matchSheet(part,out,.72*coupling)
   if(pass%3===2||pass>=passes-2)recoverVolume(part,out)
   if(map&&pass>=passes-6)bridge(part,out,map)
   if(pass%3!==0&&pass<passes-2)continue
   for(let j=0;j<part.w.length;j++){
     const weight=part.w[j]
     if(weight===0||weight===255)continue
     const i=j*3
     p.fromArray(out,i)
     if(center)route(p,i,weight)
     if(back)back(p)
     if(id==='lower'||id==='rMinor'){
       // Keep the dorsal insertions on the posterior side of the blade.
       const s=t.scapula
       v1.fromArray(part.rest,i).applyQuaternion(s.q).add(s.offset)
       const hold=smoothstep(weight,80,200)*(id==='lower' ? .55 : .25)
       p.lerp(v1,hold)
     }
     const pad=(part.layer==='surface'?1.6:.7)*smoothstep(Math.min(weight,255-weight),0,38)
     for(const [f,b,inv] of frames)exclude(f,b,inv,p,pad)
     if(map)protect(map,p,weight)
     p.toArray(out,i)
   }
 }
 // Distribute compression near the mobile tendon. Use an angle ramp for
 // both smoothing and pressure so crossing the threshold has no step.
 function fairSheet(strength,steps,factor,withContact){
   if(strength<=0)return
   const {edges,correction:c,w,degrees}=part
   for(let step=0;step<steps;step++){
     if(withContact&&step>=2)recoverVolume(part,out,strength)
     c.fill(0)
     for(let k=0;k<edges.length;k+=2){
       const i=edges[k],j=edges[k+1]
       c[i]+=out[j];c[i+1]+=out[j+1];c[i+2]+=out[j+2]
       c[j]+=out[i];c[j+1]+=out[i+1];c[j+2]+=out[i+2]
     }
     for(let j=0;j<w.length;j++){
       if(!w[j]||w[j]===255||!degrees[j])continue
       const i=3*j
       p.fromArray(out,i).lerp(v1.fromArray(c,i).divideScalar(degrees[j]),factor*strength)
       if(center)route(p,i,w[j])
       if(withContact&&step===steps-1){
         for(let k=0;k<2;k++)for(const [f,b,inv] of frames)exclude(f,b,inv,p,center?1.65:1)
       }
       p.toArray(out,i)
     }
     if(!withContact)recoverVolume(part,out,strength)
   }
 }
 if(center)fairSheet(smoothstep(axis.y,-.18,.86),6,.34,true)
 if(id==='serratus'){
   fairSheet(smoothstep(t.upward,8,34),6,.44,true)
   fairSheet(smoothstep(t.upward,3,18),9,.32,false)
 }
 if(id==='rMinor')fairSheet(smoothstep(t.upward,3,32),6,.36,false)
 if(id==='sub')fairSheet(smoothstep(t.upward,28,47),14,.32,false)
 // Restore the global volume proxy and reproject against bones last.
 const finish=map?3:4
 for(let pass=0;pass<finish;pass++){
   if(!map&&id!=='sub'&&pass<finish-1)limitStretch(part,out,pass)
   if(part.sheet&&pass<finish-1)matchSheet(part,out,.46*coupling)
   recoverVolume(part,out)
   for(let j=0;j<part.w.length;j++){
     const weight=part.w[j]
     if(!weight||weight===255)continue
     const i=3*j
     p.fromArray(out,i)
     if(center)route(p,i,weight)
     if(back)back(p)
     const pad=(part.layer==='surface'?1.6:.7)*smoothstep(Math.min(weight,255-weight),0,38)
     for(const [f,b,inv] of frames)exclude(f,b,inv,p,pad)
     if(map)protect(map,p,weight)
     p.toArray(out,i)
   }
 }
 if(id==='lower'||id==='lat')separateBack(part,out,rig)
 return out
}
// This thin slip is compressed between the scapula and rib cage. Use
// simultaneous corrections here: serial edge projection aggravated
// folding of the distal tendon in overhead poses.
function jacobi(part,out){
 const {w,edges,lengths,correction:c,degrees}=part
 c.fill(0)
 for(let k=0;k<lengths.length;k++){
   const i=edges[2*k],j=edges[2*k+1]
   const x=out[j]-out[i],y=out[j+1]-out[i+1],z=out[j+2]-out[i+2]
   const l=Math.sqrt(x*x+y*y+z*z)
   const rest=lengths[k]
   const strain=(l-clamp(l,.88*rest,1.14*rest))/Math.max(l,.01)
   const d=clamp(strain,-2,.77)
   c[i]+=x*d;c[i+1]+=y*d;c[i+2]+=z*d
   c[j]-=x*d;c[j+1]-=y*d;c[j+2]-=z*d
 }
 for(let j=0;j<w.length;j++){
   if(w[j]===0||w[j]===255)continue
   const i=j*3,s=.86/Math.max(1,degrees[j])
   out[i]+=s*c[i];out[i+1]+=s*c[i+1];out[i+2]+=s*c[i+2]
 }
}
