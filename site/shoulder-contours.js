import {MathUtils} from './vendor/three.module.min.js'
import {pose,constrain} from './shoulder-rig.js'
import {guardFaces} from './shoulder-surface.js'
import {upperShoulder} from './shoulder-upper.js'

const {smoothstep:s}=MathUtils
const band=(x,a,b,c,d)=>s(x,a,b)*(1-s(x,c,d))
const bell=x=>Math.exp(-x*x)

// The two lower slips of SCM were bound to a single moving clavicle.
// In the atlas they are separate below the fork at y ~1420 mm.
export function shoulderContours(rows){
 const upper=upperShoulder(rows)
 const get=id=>rows.find(r=>r.part.id===id)
 const neck=get('scm')
 // Slide over the two deep straps without pulling the surface through
 // the clavicle. The lower bend follows the rising collar, the upper
 // bend gives the omohyoid room behind the neck.
 const shaft=[],weights=[],bowing=[]
 for(let j=0;j<neck.part.rest.length;j+=3){
   const y=neck.part.rest[j+1],mobile=neck.mobile[j/3]
   if(y>1413&&mobile){
     shaft.push(j)
     weights.push(s(y,1417,1448)*mobile)
     bowing.push(mobile*s(y,1413,1431)*(4*bell((y-1431)/16)+5*bell((y-1463)/28)))
   }
 }
 const glide=guardFaces([{...neck,start:0}],shaft,true,true)
 const release=new Float32Array(3*shaft.length)
 const pins=[]
 for(let j=0;j<neck.part.rest.length;j+=3){
   const [x,y,z]=neck.part.rest.subarray(j,j+3)
   if(y>=1429||x<=-25)continue
   const lateral=s(-x,21,25)
   pins.push({j,x,y,z,
     base:(1-s(y,1404,1424))*(1-lateral),bow:Math.max(0,Math.min(1,(y-1389)/23))})
 }
 const flex=pins.filter(a=>a.y>1393)
 const movable=new Set(flex.map(a=>a.j))
 const face=[],indices=neck.part.indices
 for(let k=0;k<indices.length;k+=3){
   const f=indices.slice(k,k+3)
   if(f.some(j=>movable.has(3*j)))face.push(...f)
 }
 const settle=guardFaces([{start:0,part:{...neck.part,indices:face}}],flex.map(a=>a.j),true,true)
 const zero=new Float32Array(3*flex.length)
 const previous=new Float32Array(neck.part.rest.length)
 const muscles=['middle','lower','deltM','deltA','biLong'].map(get)
 const offsets=[],brush=[]
 for(const {part,start,mobile} of muscles)for(let i=0;i<mobile.length;i++){
   if(!mobile[i])continue
   const j=start+3*i
   offsets.push(j)
   brush.push({id:part.id,j,ry:part.rest[3*i+1]})
 }
 // Both walls of the lower trapezius ridge should travel together.
 const lower=get('lower')
 const ridge=[93,108,109,133,142,143].map(i=>lower.start+3*i)
 const ease=guardFaces([lower],ridge,true,true)
 const turn=new Float32Array(ridge.length*3)
 const guard=guardFaces(muscles,offsets,true,true)
 const delta=new Float32Array(3*offsets.length)
 return (input,x)=>{
   const {elevation:e,plane,roll}=constrain(input)
   const {shoulder,clavicle}=pose(input)
   upper(e,plane,clavicle,x)
   const scm=x.subarray(neck.start,neck.start+previous.length)
   // Let the middle of SCM slide over the infrahyoid muscles as the
   // clavicle rises. Keep the clavicular and sternal origins independent.
   const free=s(e,20,102)
   if(free){
     for(let i=0;i<shaft.length;i++){
       const j=shaft[i],gain=free*weights[i]
       for(let c=0;c<3;c++)release[3*i+c]=gain*(neck.part.rest[j+c]-scm[j+c])
       release[3*i+1]+=free*bowing[i]*1.6
       release[3*i+2]+=free*bowing[i]
     }
     glide(scm,release)
   }
   previous.set(scm)
   // The medial lip follows the anterior manubrial surface. Keep that
   // footprint stationary and let the neck clear the raised clavicle.
   const lift=.58+.42*s(e,36,166)
   for(const a of pins){
     const {j,base,bow}=a
     const arc=bow*lift,lip=1-bow
     scm[j]+=base*(a.x+1.35*lip+5.6*arc-scm[j])
     scm[j+1]+=base*(a.y-scm[j+1])
     scm[j+2]+=base*(a.z+.42*lip+4.8*arc-scm[j+2])
   }
   // Long thin triangles across the fork can reverse relative to either
   // shape. Only the transition is free, never the manubrial footprint.
   for(let k=0;k<5;k++){
     settle(scm,zero,previous)
     settle(scm,zero,neck.part.rest)
   }
   const crest=band(e,86,92,101,107)*s(plane,67,90)*(1-s(Math.abs(roll),0,8))
   if(crest){
     const w=s(e,94,100)
     const depth=crest*Math.max(0,x[ridge[1]+2]+119.65)
     for(const [i,f] of [.82,1,.79,.94,.28+.66*w,.95+.22*w].entries())turn[3*i+2]=-depth*f
     ease(x,turn)
   }
   if(e<=120)return
   const high=s(e,120,178)
   const amount=high*(1-s(Math.abs(roll),3,24))
   let k=0
   for(const {id,j,ry} of brush){
     const a=x[j],y=x[j+1],z=x[j+2],h=y-shoulder.y,u=a-shoulder.x
     let dx=0,dy=0,dz=0
     if(id==='biLong'){
       // Extend the taper toward the belly at the upper arm silhouette.
       const w=amount*bell((h-124)/34)*s(u,19,44)*(1-s(Math.abs(z),16,34))
       dx=-3.8*w
       dz=Math.max(0,z+3)*.18*w
       dy=(h-124)*.15*w
     }else if(id==='deltM'||id==='deltA'){
       // Sculpt the anterior and acromial contours together.
       const mid=id==='deltM'
       const w=amount*s(u,mid?29:34,54)*band(h,27,54,81,115)*(mid?1:1-s(z,-15,-5))
       dx=(mid?-4.25:-5.1)*w
       dz=mid?Math.min(0,(z+40)*.21)*w-2.4*amount*band(h,14,58,80,113)*s(-z,53,75)*s(u,8,28):(z+20)*.16*w
       dy=(h-62)*.25*w
     }else{
       const w=high*band(-a,67,106,116,143)
       // Continue the lower fibres up the scapular spine. Ease the
       // turn into the tendon along the lower edge of the middle slip.
       const rim=w*band(y,1370,1393,1404,1436)*(id==='lower'?s(ry,1394,1404):1)
       dy=(1.75+2.2*s(-a,92,130))*rim
       dz=-.9*rim
     }
     delta[k++]=dx;delta[k++]=dy;delta[k++]=dz
   }
   guard(x,delta)
 }
}
