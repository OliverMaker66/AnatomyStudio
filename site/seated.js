import {Vector3,Quaternion,MathUtils} from './vendor/three.module.min.js'
import {kneePose} from './knee-rig.js'
import {clearance} from './soft-tissue.js'

const {smoothstep}=MathUtils
export const padTop=774
// Fit to the medial/superior spherical surface of the right femoral head
// in this atlas (millimetres). Left is reflected in the mid-sagittal plane.
// Adjust the fitted centre by (0, -0.5, 0.5) mm to clear the socket
// at 90° on the triangulated atlas.
export const hipCenter=new Vector3(-83.81,861.09,-4.46)
const xAxis=new Vector3(1,0,0)
const turn=new Quaternion().setFromAxisAngle(xAxis,-Math.PI/2)
const delta=hipCenter.clone().sub(hipCenter.clone().applyQuaternion(turn))
function seatedPoint(p){return p.clone().applyQuaternion(turn).add(delta)}
function lift(t){
 return {q:turn.clone().multiply(t.q),offset:seatedPoint(t.offset),point:p=>seatedPoint(t.point(p))}
}
// Keep the contact solver in its own femur frame. The exact same rigid
// transform carries the kneecap, leg, foot, interaction targets and trail.
export function seatedPose(e,trim=0,sit=1){
 const local=kneePose(e,trim)
 // During the studio's approach to the stool, carry the whole knee rig
 // around the hip socket. The calibrated seated endpoint stays unchanged.
 if(sit<1){
   const q=new Quaternion().setFromAxisAngle(xAxis,-sit*Math.PI/2)
   const offset=hipCenter.clone().sub(hipCenter.clone().applyQuaternion(q))
   const point=p=>p.clone().applyQuaternion(q).add(offset)
   const carry=t=>({q:q.clone().multiply(t.q),offset:point(t.offset),point:p=>point(t.point(p))})
   return {...local,local,femur:{q,offset,point},leg:carry(local.leg),patella:carry(local.patella),
     tip:point(local.tip),ankle:point(local.ankle)}
 }
 return {...local,local,femur:{q:turn,offset:delta,point:seatedPoint},
    leg:lift(local.leg),patella:lift(local.patella),
    tip:seatedPoint(local.tip),ankle:seatedPoint(local.ankle)}
}
export const seatRest=seatedPose(90)
export const straightTip=seatedPose(0).tip

// Muscles on the two sides of the hip require separate attachment zones.
// The deep external rotators run transversely, hence their lateral weights.
const pelvic={
 'Psoas major':([x,y])=>1-smoothstep(y,794,925),
 'Iliacus muscle':([x,y])=>1-smoothstep(y,790,919)
}
const gluteal=/^Gluteus (maximus|medius|minimus) muscle$/
const deep=/^(?:Piriformis muscle|Quadratus femoris muscle|Inferior gemellus muscle|Superior gemellus muscle|Obturator internus|Obturator externus)$/
const adduct=/^(?:Adductor magnus|Adductor longus|Adductor brevis|\(Adductor minimus\)|Pectineus muscle)$/
export function followsHip(name){return gluteal.test(name)||name==='Tensor fasciae latae'||!!pelvic[name]||deep.test(name)||adduct.test(name)}
const spans={rf:[645,896],sa:[665,926],gr:[583,821],bl:[580,817],st:[580,808],sm:[580,801],band:[683,951]}
const p=new Vector3(),r=new Vector3(),mid=new Vector3(),q=new Quaternion()
// Precompute the static hip correction once. For muscles crossing both
// joints the distal end and the knee contact field remain unchanged.
// Corrections are stored in the unrotated femoral frame for additive use.
export function bindSeat(name,part,source,femur){
 const ends=spans[part?.id]
 if(!ends&&!followsHip(name))return null
 const rest=part?.rest||source
 const glute=gluteal.test(name),band=part?.id==='band',tensor=name==='Tensor fasciae latae'
 const base=new Float32Array(rest.length),inv=turn.clone().invert()
 for(let i=0;i<rest.length;i+=3){
   p.fromArray(rest,i)
   const {x,y,z}=p
   let weight
   if(ends)weight=1-smoothstep(y,...ends)
   else if(deep.test(name))weight=smoothstep(-x,65,114)
   else if(adduct.test(name))weight=Math.max(smoothstep(-x,32,93),1-smoothstep(y,595,806))
   else if(!glute&&!tensor)weight=pelvic[name]([x,y,z])
   // Carry the gluteal tuberosity and greater trochanter insertions
   // with the femur. The upper pelvis and sacral origins stay in place.
   let free=1
   if(glute){
     // A single angular field transports the posterior sheets around
     // the greater trochanter without letting one cut through the next.
     const angle=Math.atan2(Math.max(14,hipCenter.z-z),y-hipCenter.y)
     weight=smoothstep(angle,.46,2.06)*smoothstep(-x,20,113)*(1-smoothstep(y,912,955))

     const distal=name.includes('maximus')?805:876
     if(y<distal){
       const d=clearance(femur,x,y,z)
       free=1-(1-smoothstep(d,3,18))*(1-smoothstep(y,distal-13,distal))*smoothstep(-x,92,106)
       weight+=(1-weight)*(1-free)
     }
   }
   if(tensor){
     // Curve from the anterior iliac crest to the lateral tract. Rotate
     // the cross-section with the tangent to preserve its deep surface.
     const u=Math.max(0,(945-y)/144)
     const tilt=Math.atan2(146*u,144*(1-u))
     const offset=(z-34)*(1+.12*Math.sin(u*Math.PI))
     r.set(x-8*u-11*Math.sin(u*Math.PI),945-72*u*(2-u)+offset*Math.sin(tilt),34+73*u*u+offset*Math.cos(tilt))
     r.lerp(p,1-smoothstep(u,0,.16))
     r.sub(delta).applyQuaternion(inv).sub(p).toArray(base,i)
     continue
   }
   if(weight>=1&&(!glute||!free))continue
   r.copy(p).applyQuaternion(turn).add(delta).lerp(p,1-weight)
   // Bring the anterior fan around the hip crease. Posterior origins stay
   // at the ischium while the hamstrings are drawn forward by the thigh.
   if(ends&&['rf','sa','band'].includes(part.id)){
     const [begin,end]=ends
     const f=1-weight
     const d=4*f*weight
     const lift=part.id==='band'?12:part.id==='sa'?32:36
     r.y+=d*lift
     r.z+=d*(end-begin)*.17
     // Keep the proximal rectus above the femoral neck, and route the
     // lateral sheet around the trochanter instead of through the shaft.
     if(part.id==='rf')r.y+=29*smoothstep(y,657,798)*(1-smoothstep(y,818,911))
     if(part.id==='sa')r.y+=21*smoothstep(y,672,799)*(1-smoothstep(y,815,925))
     if(band){
       const lateral=smoothstep(y,704,806)*(1-smoothstep(y,855,955))
       const wrap=lateral*smoothstep(-z,-19,45)
       r.x-=lateral*18*smoothstep(-z,-26,12)
       r.y-=14*wrap
       r.z-=18*wrap
     }
     if(part.id==='sa'){
       // The strap turns from the ASIS onto the front of the thigh.
       // Settle the proximal span onto rectus femoris instead of
       // stretching its upper surface straight across the crease.
       const bend=smoothstep(y,750,836)*(1-smoothstep(y,869,926))
       r.y-=10*bend
       r.z+=4*bend
     }
     if(part.id==='rf'){
       const bend=smoothstep(y,693,780)*(1-smoothstep(y,824,888))
       r.y+=bend*(.36*(z-28)-6)
       r.z+=bend*5
     }
   }else if(['bl','st','sm'].includes(part?.id)){
     // Route the proximal hamstring tendons under the ischium. Linear
     // blending with the femur used to fold them back through the seat.
     const end=ends[1],bend=smoothstep(y,615,752)
     const proximal=smoothstep(y,end-13,end)
     const radius=789+(z+48)*.46
     r.y=MathUtils.lerp(MathUtils.lerp(z-hipCenter.z+hipCenter.y,radius,bend),y,proximal)
     r.z=MathUtils.lerp(hipCenter.z+hipCenter.y-y,z+Math.max(0,end-y),bend)
   }else if(part?.id==='gr'){
     // Gracilis originates low on the pubic ramus. The generic seat
     // floor would pull its upper fibres straight into the pelvis.
     const bend=smoothstep(y,583,785)
     const proximal=smoothstep(y,760,821)
     r.y=(z-hipCenter.z+hipCenter.y-76*bend)*(1-proximal)+y*proximal
     r.z+=65*bend*(1-smoothstep(y,746,821))
   }else if(ends||adduct.test(name)){
     // Keep the posterior sheet under the femur, with no sag through
     // the seat as the distal belly rotates into the horizontal plane.
     const raised=p.z-hipCenter.z+hipCenter.y
     const floor=raised-12
     r.y+=Math.max(0,floor-r.y)*smoothstep(weight,0,.16)
   }
   if(glute||!ends&&y<875&&z<0&&!adduct.test(name)){
     q.setFromAxisAngle(xAxis,-weight*Math.PI/2)
     mid.copy(p).sub(hipCenter).applyQuaternion(q).add(hipCenter)
     r.lerp(mid,glute?.65:.4)
   }
   if(name==='Gluteus maximus muscle'){
     const swing=free*smoothstep(y,728,789)*(1-smoothstep(y,844,950))
     const outer=smoothstep(-x,36,108)
     r.x-=outer*swing*6*smoothstep(-z,23,55)
     r.y-=swing*16*(1-smoothstep(y,785,855))*smoothstep(-z,35,65)
   }
   if(!glute&&r.z>=-185&&r.z<155)r.y+=Math.max(0,padTop+1-r.y)*smoothstep(weight,0,.08)
   r.sub(delta).applyQuaternion(inv).sub(p).toArray(base,i)
 }
 return base
}
// In femoral coordinates the world seat normal is the local +Z axis.
// Use a smooth compression zone after morphology, including both sides.
export function settleOnPad(points,rest){
 for(let i=0;i<points.length;i+=3){
   // Only proximal tissue can load the cushion. In deep flexion the
   // heel can pass under its front edge, in the same projected footprint.
   if(rest[i+1]<590)continue
   const z=hipCenter.z+hipCenter.y-points[i+1]
   if(z< -187||z>179)continue
   const gap=points[i+2]-hipCenter.z+hipCenter.y-padTop
   if(gap>=8)continue
   const depth=gap< -8?-gap:(8-gap)**2/32
   points[i+2]+=depth*(1-smoothstep(z,136,179))
 }
}
export function addHipDisplacement(out,base){
 if(!base)return
 for(let i=0;i<base.length;i++)out[i]+=base[i]
}
