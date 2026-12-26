import {neighbours,orientSheet,matchSheet} from './sheet.js'
import {asset} from './asset-data.js'
import {drapeExtensors} from './knee-contact.js'
import {excursion} from './excursion.js'
import {Vector3,Quaternion,MathUtils} from './vendor/three.module.min.js'
import {track} from './assets/knee-track.js'
import {exclude,volume6,relax,recoverVolume} from './soft-tissue.js'

const V=(...a)=>new Vector3(...a),{degToRad,clamp,smoothstep}=MathUtils
const axis=V(1,-.043,-.028).normalize(),up=V(0,1,0)
const origin=V(-76,454,-34),pat=V(-84,444,7)
const fixed={q:new Quaternion(),offset:V()}
function rigid(from,to,q){
 const offset=to.clone().sub(from.clone().applyQuaternion(q))
 return {q,offset,point:v=>v.clone().applyQuaternion(q).add(offset)}
}
export function kneePose(e,trim=0){
 e=clamp(e,0,120)
 trim=clamp(trim,-5,5)
 const i=Math.min(23,Math.floor(e/5)),f=e/5-i
 const row=j=>track[j][1].map((x,k)=>x+(track[j][trim<0?0:2][k]-x)*Math.abs(trim)/5)
 const a=row(i),b=row(i+1)
 const [rotation,flex,x,y,z,u,v,w]=a.map((n,k)=>n+(b[k]-n)*f)
 const q=new Quaternion().setFromAxisAngle(axis,degToRad(e)).multiply(new Quaternion().setFromAxisAngle(up,degToRad(rotation)))
 const leg=rigid(origin,V(x,y,z),q)
 const tip=V(u,v,w)
 const patella=rigid(pat,tip,new Quaternion().setFromAxisAngle(axis,degToRad(flex)).multiply(new Quaternion().setFromAxisAngle(up,degToRad(rotation*.27))))
 return {leg,patella,femur:fixed,tip,e,rotation,flex,ankle:leg.point(V(-84,82,-20))}
}
// Group, display name, source mesh, attachment guide, deformation family.
const quad='股四头肌腱 → 髌骨 → 髌韧带 → 胫骨粗隆'
export const kneeParts={
 rf:['quad','股直肌','Rectus femoris muscle','髂前下棘等 → '+quad,'ext'],
 vl:['quad','股外侧肌','Vastus lateralis muscle','股骨大转子、粗线等 → 髌骨及髌外侧支持带','ext'],
 vm:['quad','股内侧肌','Vastus medialis muscle','股骨粗线内侧唇等 → 髌骨及髌内侧支持带','ext'],
 vi:['quad','股中间肌','Vastus intermedius muscle','股骨前外侧面 → '+quad,'ext'],
 bl:['ham','股二头肌长头','Long head of biceps femoris','坐骨结节 → 腓骨头','biceps'],
 bs:['ham','股二头肌短头','Short head of biceps femoris','股骨粗线外侧唇等 → 腓骨头','biceps'],
 sm:['ham','半膜肌','Semimembranosus muscle','坐骨结节 → 胫骨内侧髁后方','inner'],
 st:['ham','半腱肌','Semitendinosus muscle','坐骨结节 → 胫骨内侧鹅足','inner'],
 sa:['ham','缝匠肌','Sartorius muscle','髂前上棘 → 胫骨内侧鹅足','inner'],
 gr:['ham','股薄肌','Gracilis muscle','耻骨下支等 → 胫骨内侧鹅足','inner'],
 gm:['calf','腓肠肌内侧头','Medial head of gastrocnemius','股骨内侧髁上方 → 跟腱 → 跟骨','calf'],
 gl:['calf','腓肠肌外侧头','Lateral head of gastrocnemius','股骨外侧髁 → 跟腱 → 跟骨','calf'],
 plant:['calf','跖肌','Plantaris muscle','股骨外侧髁上嵴 → 跟骨附近','calf'],
 pop:['calf','腘肌','Popliteus muscle','股骨外侧髁 → 胫骨后面','pop'],
 band:['band','髂胫束','Iliotibial tract','髂嵴、阔筋膜张肌与臀大肌 → 胫骨外侧','band']
}
export function kneeFields(meta,bytes){
 const fields=Object.entries(meta.fields).map(([key,[offset,h,x,y,z,w,d,t]])=>({key,h,x,y,z,w,d,t,data:bytes.subarray(offset,offset+w*d*t)}))
 fields.surface=meta.surface
 fields.registration=meta.registration
 return fields
}
export async function loadKnee(){
 const [meta,buf]=await Promise.all(['knee-fields.json','knee-fields.bin'].map(asset))
 return kneeFields(meta,new Uint8Array(buf))
}
const a=V(),b=V(),p=V(),rot=new Quaternion()
export function bindKnee(id,positions,indices,fields){
 const kind=kneeParts[id][4],rest=positions.slice()
 const name=kneeParts[id][2]
 const patch=fields.surface[name]||{}
 for(const [i,v] of Object.entries(patch))rest.set(v,3*Number(i))
 // Keep a finite thickness over the patella. In this atlas the legacy
 // patch snapped both sides of the rectus tendon to the same envelope.
 if(id==='rf')for(let i=0;i<rest.length;i+=3){
   const y=positions[i+1]
   if(y>400&&y<499){
     const lift=(17+1.8*smoothstep(y,428,447))*smoothstep(y,400,436)*(1-smoothstep(y,454,499))
     rest[i+2]=positions[i+2]+lift
   }
 }
 const source=rest.slice()
 for(const [i,v] of Object.entries(fields.registration?.[name]||{}))rest.set(v,3*Number(i))
 const n=rest.length/3,w=new Uint8Array(n),degrees=new Float32Array(n)
 const edges=[],lengths=[],seen=new Set()
 for(let k=0;k<indices.length;k++){
   const i=indices[k],j=indices[k%3===2?k-2:k+1],key=Math.min(i,j)*n+Math.max(i,j)
   if(seen.has(key))continue
   seen.add(key)
   const d=a.fromArray(rest,3*i).distanceTo(b.fromArray(rest,3*j))
   if(d<.02)continue
   edges.push(3*i,3*j);lengths.push(d);degrees[i]++;degrees[j]++
 }
 // Fix the far ends of each slip to the appropriate moving segment.
 // In the atlas the patellar tendon is part of the quadriceps mesh.
 for(let i=0;i<n;i++){
   const y=source[3*i+1]
   let blend
   // The intermedius mesh ends on the deep side of the shared
   // distal tendon above the tuberosity. Couple that end to the shank.
   if(kind==='ext')blend=y<=(id==='vi'?403:394)?1:y>=720?0:.5
   if(kind==='calf')blend=1-smoothstep(y,310,id==='gl'?487:500)
   if(kind==='pop')blend=1-smoothstep(y,389,455)
   if(kind==='inner')blend=1-smoothstep(y,id==='sm'?412:398,578)
   if(kind==='biceps')blend=1-smoothstep(y,418,560)
   if(kind==='band')blend=1-smoothstep(y,410,560)
   w[i]=Math.round(blend*255)
 }
 const part={id,kind,indices,w,rest,degrees,edges:new Uint16Array(edges),lengths:new Float32Array(lengths),correction:new Float32Array(rest.length)}
 // Link opposing walls so the lateral band bends as a thin sheet
 // around the condyle. Keep the bone exclusion pass after matching.
 if(kind==='band'){
   part.sheet=neighbours(part,18)
   part.rotation=w
 }
 if(kind==='ext'){
   // Register the neutral pose with the same face constraints, so the
   // first degrees of flexion start on the registered surface.
   drapeExtensors(part,rest,fields.map(f=>[f,fixed,fixed.q]),true)
   for(let h=0;h<lengths.length;h++)part.lengths[h]=a.fromArray(rest,edges[2*h]).distanceTo(b.fromArray(rest,edges[2*h+1]))
   part.sheet=neighbours(part,22)
   part.rotation=Uint8Array.from(w,(_,i)=>{
     const y=rest[3*i+1]
     const f=.63+.37*(1-smoothstep(y,394,433))-.63*smoothstep(y,464,529)
     return Math.round(255*f)
   })
 }
 if(id==='rf'){
   // Move the entire cross section, retaining the thickness of the
   // superficial tendon and fading out at the tibial attachment.
   part.seat=new Float32Array(n)
   for(let i=0;i<n;i++){
     const y=positions[i*3+1],lateral=smoothstep(Math.abs(positions[i*3]+81),5,22)
     part.seat[i]=(1.15+3.2*lateral+1.1*(1-smoothstep(y,432,449))+2*smoothstep(y,454,470))
       *smoothstep(y,401,427)*(1-smoothstep(y,468,499))
   }
 }
 part.volume=volume6(part,rest)
 return part
}
function guide(part,t,out){
 const {leg,patella,e}=t,{w,rest,kind}=part
 const travelMM=excursion(part.id,e)
 const bend=degToRad(e),shift=leg.point(origin).sub(origin)
 for(let i=0;i<w.length;i++){
   const k=i*3
   a.fromArray(rest,k)
   b.copy(a).applyQuaternion(leg.q).add(leg.offset)
   if(w[i]===0){a.toArray(out,k);continue}
   if(w[i]===255){b.toArray(out,k);continue}
   const u=w[i]/255
   if(kind==='ext'){
     // Proximal tendon follows the moving patella around the femoral
     // trochlea. Above its superior pole, carry excursion into the thigh.
     p.copy(a).applyQuaternion(patella.q).add(patella.offset)
     const y=a.y
     if(y<=457){
       p.lerp(b,1-smoothstep(y,393,424))
     }else{
       const z=a.z,travel=smoothstep(y,457,530)
       const d=1-smoothstep(y,457,715)
       // Transfer a fraction of reference MTU excursion to the
       // transition from patellar track to the extensor belly.
       const lift=.62*travelMM*d
       const axisY=y-lift
       const angle=(1-travel)*degToRad(t.flex)
       p.y-=Math.max(0,y-457)*(1-Math.cos(angle))*.21
       const fwd=z+Math.max(0,5-z)*smoothstep(e,0,60)*.45
       p.lerp(b.set(a.x,axisY,fwd),travel)
       p.lerp(a,1-d)
     }
     // Keep depth through the bend by moving the full tendon cross-section
     // before the contact solve. Lateral fibres clear the femoral ridges
     // earlier than the central slip which follows the patella.
     const extent=part.id==='rf'?4:part.id==='vm'?21:13
     const angle=degToRad(t.flex)*(1-smoothstep(y,466,529))
     const arch=extent*Math.pow(e/120,1.32)*smoothstep(y,438,471)*(1-smoothstep(y,485,545))
     p.y-=arch*Math.sin(angle)
     p.z+=arch*Math.cos(angle)
   }else if(kind==='calf'||kind==='pop'){
     // Move calf cross-sections with the tibia. The two gastrocnemius
     // origins stay on the femur. Distribute their relative displacement
     // down the shank, including the change in posterior muscle length.
     const pop=kind==='pop',top=pop?455:part.id==='gl'?487:500,base=pop?389:310
     const v=clamp((top-a.y)/(top-base),0,1)
     const z0=pop?-43:-47,z1=pop?-57:-76
     const dz=a.z-(z0+(z1-z0)*v)
     p.set(a.x,top,z0)
     b.set(a.x,base,z1).applyQuaternion(leg.q).add(leg.offset)
     p.lerp(b,v)
     if(travelMM!==null){
       // For the knee-crossing gastrocnemius, guide the upper belly
       // along the shank while preserving both attachment regions.
       p.add(b.set(0,-travelMM*.1*4*v*(1-v),0).applyQuaternion(leg.q))
     }
     rot.identity().slerp(leg.q,smoothstep(v,0,pop?.54:.30))
     p.add(b.set(0,0,dz).applyQuaternion(rot))
     const depth=4*v*(1-v)*Math.sin(.5*bend)*(pop?9:4)
     p.add(b.set(0,0,-depth).applyQuaternion(rot))
   }else{
     // The hamstring insertions follow tibia/fibula; proximal calf slips
     // remain on the femoral condyles. Preserve the outside of the bend.
     rot.identity().slerp(leg.q,u)
     p.copy(a).sub(origin).applyQuaternion(rot).add(origin)
     p.addScaledVector(shift,u)
     const mid=4*u*(1-u)
     const front=kind==='band'?0:kind==='inner'?1:kind==='biceps'?-1:0
     p.x+=front*mid*6*Math.sin(bend*.7)
     if(travelMM!==null){
       // The proximal part of the free span takes up part of the
       // shortening. The insertion still follows the original bone.
       p.y-=travelMM*.22*mid*(1-u)
     }

   }
   p.toArray(out,k)
 }
}
export function deformKnee(part,fields,t,out){
 const {w,rest,kind}=part
 if(!t.e){out.set(rest);return out}
 guide(part,t,out)
 const contacts=fields.map(f=>[f,t[f.key],t[f.key].q.clone().invert()])
 if(part.id==='vm')(part.wrapTarget??=new Float32Array(rest.length)).set(out)
 if(part.sheet)orientSheet({...part,w:part.rotation},fixed,t.leg,1)
 const gain=smoothstep(t.e,0,10)
 for(let pass=0;pass<14;pass++){
   relax(part,out,pass)
   if(part.sheet)matchSheet(part,out,.86)
   if(t.e>30&&pass>3&&pass%2===0&&kind!=='band'&&!part.sheet){
     // Light surface fairing for compressed posterior fibres and thin
     // tendons. Keep both attachment regions pinned through every pass.
     const {edges,correction:g,degrees}=part
     const strength=(kind==='calf'?.39:.24)*smoothstep(t.e,30,110)
     g.fill(0)
     for(let k=0;k<edges.length;k+=2){
       const i=edges[k],j=edges[k+1]
       for(let n=0;n<3;n++){
         g[i+n]+=out[j+n]
         g[j+n]+=out[i+n]
       }
     }
     for(let j=0;j<w.length;j++){
       if(!w[j]||w[j]===255||!degrees[j])continue
       for(let i=j*3;i<j*3+3;i++)out[i]+=(g[i]/degrees[j]-out[i])*strength
     }
   }
   if(pass%3!==1)continue
   if(kind!=='band')recoverVolume(part,out)
   for(let j=0;j<w.length;j++){
     if(!w[j]||w[j]===255)continue
     const k=3*j
     p.fromArray(out,k)
     if(kind==='ext'&&rest[k+1]>416&&rest[k+1]<470){
       b.fromArray(rest,k).applyQuaternion(t.patella.q).add(t.patella.offset)
       p.lerp(b,smoothstep(rest[k+1],416,433)*(1-smoothstep(rest[k+1],457,470))*(part.id==='rf'?.64:.24))
     }
     for(const [field,tx,inv] of contacts)exclude(field,tx,inv,p,kind==='calf'&&field.key==='leg'?2.65:1.15)
     p.toArray(out,k)
   }
 }
 if(kind==='ext')drapeExtensors(part,out,contacts)
 // Fade in the atlas registration so the first degree never pops.
 if(gain<1){
   const free=new Float32Array(rest.length)
   guide(part,t,free)
   for(let i=0;i<out.length;i++)out[i]=free[i]+(out[i]-free[i])*gain
 }
 return out
}
