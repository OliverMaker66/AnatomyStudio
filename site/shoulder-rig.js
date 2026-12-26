import {Vector3, Quaternion, MathUtils} from './vendor/three.module.min.js'

import {headGlide} from './shoulder-contact.js'
const v=(...p)=>new Vector3(...p)
const {clamp,degToRad,smoothstep}=MathUtils
const rotate=(axis,degrees)=>new Quaternion().setFromAxisAngle(axis,degToRad(degrees))
const up=v(0,1,0),front=v(0,0,1),down=v(0,-1,0)
// Right side, millimetres. The humeral centre is a sphere fit to articular vertices.
// Mirror the whole rigid transform, including the rotation axis, for the left side.
const sc=v(-18,1397,38),ac=v(-151,1415,-30),gh=v(-167.2,1381.8,-26.8)
const elbow=v(-215,1101,-41),tip=v(-93.53125,1254.28125,-101.15625)
const shaft=v(-151,1417,-37).sub(sc).normalize()
const raiseAxis=shaft.clone().cross(up).normalize()
// Atlas-specific registration of the medial clavicle. The original meshes
// overlap at the manubrium. Keep the adjusted SC centre fixed in the thorax.
const scCenter=sc.clone().add(v(-5,5.9,4.6))
const neutral=new Quaternion().setFromUnitVectors(elbow.clone().sub(gh).normalize(),down)
function rigid(pivot,target,q){
  const offset=target.clone().sub(pivot.clone().applyQuaternion(q))
  return {q,offset,point:p=>p.clone().applyQuaternion(q).add(offset)}
}
function mirror(t){
  const {x,y,z,w}=t.q
  return rigid(v(),v(-t.offset.x,t.offset.y,t.offset.z),new Quaternion(x,-y,-z,w))
}

// Coupled study envelope, not clinical ROM. The plane is measured forward from abduction.
export function limits(elevation){
  return {
    minPlane:-90*(1-smoothstep(elevation,45,157)),
    maxPlane:90+32*smoothstep(elevation,20,75)*(1-smoothstep(elevation,120,175)),
    minRoll:-50+30*smoothstep(elevation,65,160),
    maxRoll:55-48*smoothstep(elevation,85,170)
  }
}
export function constrain({elevation,plane,roll=0}){
  elevation=clamp(elevation,0,180)
  const {minPlane,maxPlane,minRoll,maxRoll}=limits(elevation)
  return {elevation,plane:clamp(plane,minPlane,maxPlane),roll:clamp(roll,minRoll,maxRoll)}
}
// Integer controller domain. Invert the very same envelope for vertical
// edits so neither end of the slider silently changes the horizontal angle.
const travel=new Map()
for(let plane=-90;plane<=122;plane++){
  const valid=[]
  for(let e=0;e<=180;e++){
    const {minPlane,maxPlane}=limits(e)
    if(plane>=minPlane&&plane<=maxPlane)valid.push(e)
  }
  travel.set(plane,{min:valid[0],max:valid.at(-1)})
}
export function elevationRange(plane){
  return travel.get(clamp(Math.round(plane),-90,122))
}
export function axisPosition(elevation,plane,both){
  const y=clamp(Math.round(elevation),0,180)
  const {minPlane,maxPlane}=limits(y)
  const min=Math.ceil(minPlane),max=both?90:Math.floor(maxPlane)
  const x=clamp(Math.round(plane),min,max)
  return {x,y,horizontal:{min,max},vertical:elevationRange(x)}
}
// Ludewig et al. (2009), SPARTACUS #11, group means on the raising path.
// Rows at 30..120 degrees use the paired measurements. Rest, 150 and 180
// are atlas-specific estimates. The clavicular shaft already slopes upwards.
const restLift=MathUtils.radToDeg(Math.asin(shaft.y))
const start=[10,36,-12,restLift,30,0]
const elevations=[0,30,45,60,75,90,105,120,150,180]
// Shape-preserving cubic interpolation. Zero velocity at a plateau prevents
// dipping below neutral and reversing rotation as the hand starts to rise.
function curve(x,y){
  const last=x.length-1
  const slopes=x.slice(1).map((v,i)=>(y[i+1]-y[i])/(v-x[i]))
  const m=x.map((v,i)=>{
    if(!i||i===last||slopes[i-1]*slopes[i]<=0)return 0
    const a=v-x[i-1],b=x[i+1]-v
    return 3*(a+b)/((a+2*b)/slopes[i-1]+(2*a+b)/slopes[i])
  })
  return value=>{
    let i=0
    while(i<last-1&&value>x[i+1])i++
    const h=x[i+1]-x[i],s=clamp((value-x[i])/h,0,1)
    return y[i]+s*s*(3-2*s)*(y[i+1]-y[i])+h*s*(1-s)*((1-s)*m[i]-s*m[i+1])
  }
}
function coupled(rows){
  // ST upward rotation, internal rotation, posterior tilt, SC elevation,
  // retraction and posterior long-axis rotation. Drive posterior spin from
  // scapular excursion paired with it in this plane, not from SC elevation.
  const columns=start.map((origin,i)=>rows.map(row=>row[i]-origin))
  const motion=columns.slice(0,5).map(y=>curve(elevations,y))
  const posterior=curve(columns[0],columns[5])
  return e=>{
    const values=motion.map(fn=>fn(e))
    values.push(posterior(values[0]))
    return values
  }
}
const side=coupled([start,
  [15.6,31.2,-10.2,14.3,31.3,3.1],[21.1,30.9,-8.1,15.7,34.7,5.9],
  [26.5,30.5,-6.1,16.8,37.3,8.6],[31.5,30.6,-4.2,17.5,39.1,11.8],
  [36.5,30.8,-2.1,18.1,40.6,15.8],[41.7,30.6,1.1,19.2,42.6,19.9],
  [46.4,30.6,3.8,19.5,44,24.8],[55,31,10.5,21,45,30],[61,32,14,22,45,33]])
const oblique=coupled([start,
  [15.5,38.5,-11.2,11.5,24.6,1.9],[20.9,38.7,-9,13.2,26.9,4.7],
  [26,38.8,-6.8,14.4,29,8.2],[30.5,38.9,-4.9,15.2,30.6,11.6],
  [34.4,39,-2.8,15.5,32,15.2],[38.6,39.1,-.7,15.8,33.2,19.5],
  [43.5,37.2,2.7,16.9,36.3,24.3],[54,36,10.5,19,40,30],[61,34,14,21.5,44,33]])
const forward=coupled([start,
  [15.1,44.3,-10.4,10.1,20.4,0],[19.6,45.6,-8,10.8,21.6,2.8],
  [24.4,46.7,-5.7,12,22.7,6.6],[28.7,47.4,-3.6,12.7,23.8,10.2],
  [32.9,47.8,-1.4,13.5,24.8,14.1],[37.4,47.4,1.1,14.1,26.6,19],
  [43.3,43.5,5.4,14.5,31.7,25],[53,39,11.5,18.5,38,30],[61,35,14,21,43,33]])
const outer=v(-1,0,0)
function frame(u,y,t){
  return rotate(up,y).multiply(rotate(front,-u)).multiply(rotate(outer,t))
}
// Approximate acromial angle, spine root and inferior angle on this mesh.
const root=v(-66,1365,-99),axis=v(-166,1400,-68).sub(root).normalize()
const anterior=root.clone().sub(tip).cross(axis).normalize()
const superior=axis.clone().cross(anterior)
const restTilt=Math.atan2(anterior.y,superior.y)
const zero=frame(18.48,17.22,-5.8).invert()
function girdle(e,p){
  const a=(p<40?side:oblique)(e),b=(p<40?oblique:forward)(e)
  const f=p<40?clamp(p/40,0,1):clamp((p-40)/50,0,1)
  const back=Math.sin(degToRad(Math.min(0,p)))**2
  const extension=[-2,-3,-2,2,2,0]
  const values=a.map((x,i)=>MathUtils.lerp(MathUtils.lerp(x,b[i],f),
    extension[i]*Math.min(e/45,1),back))
  const [u,y,t,lift,retract,spin]=values
  // Atlas retargeting gains, estimated against the rib and AC surfaces.
  // These are not additional measured angles or universal scapular ratios.
  const sq=frame(18.48+u*.78+4*smoothstep(e,130,180),
    17.22+y*.56+u*.36+4*smoothstep(e,120,180),-5.8+t*1.38).multiply(zero)
  return {sq,lift,retract:retract*.87+smoothstep(e,0,30)*2+2*smoothstep(e,130,180),spin}
}
// Parallel transport in the glenoid frame. Project each scapular increment
// on the current humeral shaft, instead of treating Euler angles as twist.
function follow(e,p,a){
  let sum=0,prev=new Quaternion()
  for(let i=0;i<e;i+=10){
    const end=Math.min(e,i+10),mid=degToRad((i+end)/2)
    const next=girdle(end,p).sq
    const d=next.clone().multiply(prev.invert())
    sum+=MathUtils.radToDeg(2*(-d.x*Math.cos(a)*Math.sin(mid)-d.y*Math.cos(mid)+d.z*Math.sin(a)*Math.sin(mid)))
    prev=next
  }
  return sum
}
function shoulderGirdle(e,p){
  const {sq,lift,retract,spin}=girdle(e,p)
  const cq=rotate(up,-retract).multiply(rotate(raiseAxis,lift)).multiply(rotate(shaft,spin))
  const clavicle=rigid(sc,scCenter,cq)
  // Bounded AC glide in the clavicular frame to separate the bony surfaces.
  const gap=v(-1.4,-1-3.8*smoothstep(e,135,180),-1)
  const scapula=rigid(ac,clavicle.point(ac.clone().add(gap)),sq)
  return {clavicle,scapula,sq,lift,spin}
}

// Fast path for the tip trail and the coarse pointer search. Only the final
// arm pose needs to solve humeral head contact and axial rotation.
export function landmark(input,left,elbowHint=false){
  const {elevation:e,plane:p}=constrain(input)
  const {scapula}=shoulderGirdle(e,p)
  const point=scapula.point(elbowHint?gh:tip)
  if(elbowHint)point.addScaledVector(down.clone().applyAxisAngle(front,-degToRad(e))
    .applyAxisAngle(up,degToRad(p)),elbow.distanceTo(gh))
  if(left)point.x*=-1
  return point
}
export function pose(input,left=false){
  const {elevation:e,plane:p,roll}=constrain(input)
  const {clavicle,scapula,sq,lift,spin}=shoulderGirdle(e,p)
  // Hand alignment at the beginning and overhead is an artistic estimate.
  // Between 25 and 130 degrees only transport and explicit user roll apply.
  const alignment=-47+smoothstep(e,0,25)*(32-.75*Math.max(0,p))
    -smoothstep(e,130,180)*(.38*Math.max(0,p)+10)
  const auto=follow(e,p,degToRad(p))+alignment
  const hq=rotate(up,p).multiply(rotate(front,-e)).multiply(rotate(down,p+auto+roll)).multiply(neutral)
  const arm=rigid(gh,scapula.point(gh).add(headGlide(sq,hq)),hq)
  const upward=MathUtils.radToDeg(Math.asin(axis.clone().applyQuaternion(sq).y)-Math.asin(axis.y))
  const tilt=MathUtils.radToDeg(Math.atan2(anterior.clone().applyQuaternion(sq).y,
    superior.clone().applyQuaternion(sq).y)-restTilt)
  // The straight-down upper arm of the demonstration is closer to
  // the body than the scanned reference. Let the forearm hang beside
  // the thigh, keeping its length and the common elbow centre fixed.
  const fq=hq.clone().multiply(rotate(v(1,0,0),10))
  const wrist=v(-256,849,-15).sub(elbow).applyQuaternion(fq)
  const reach=arm.point(elbow).x+wrist.x
  const away=clamp((reach+220)/Math.max(170,-wrist.y),0,.21)*(1-smoothstep(e,18,45))
  fq.premultiply(rotate(front,-MathUtils.radToDeg(away)))
  const forearm=rigid(elbow,arm.point(elbow),fq)
  const [C,S,H,F]=left?[clavicle,scapula,arm,forearm].map(mirror):[clavicle,scapula,arm,forearm]
  const point=(t,p)=>t.point(v(left?-p.x:p.x,p.y,p.z))
  return {clavicle:C,scapula:S,arm:H,forearm:F,upward,tilt,lift,spin,
    shoulder:point(H,gh),elbow:point(H,elbow),tip:point(S,tip),ac:point(C,ac)}
}
