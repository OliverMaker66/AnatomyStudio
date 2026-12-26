import {Vector3,MathUtils} from './vendor/three.module.min.js'
import {wristPose} from './wrist-rig.js'
import {seatedPose} from './seated.js'

const V=(...p)=>new Vector3(...p)
const {smoothstep}=MathUtils
const {head,ulna}=wristPose(0)

export function kneeView(side){
 const both=side==='both',sign=side==='l'?1:-1
 // Keep a fixed centre through flexion. The patella travels in this frame.
 const target=seatedPose(90).tip.clone()
 target.set(both?0:sign*Math.abs(target.x),target.y+5,target.z-37)
 return {target,az:both?-.42:sign*Math.PI/2,el:both?.23:0,
   width:both?375:266,height:both?385:310}
}

export function wristView(body,side){
 const at=body.wristPoint
 const both=side==='both',which=both?'r':side
 const center=s=>at(ulna,s).lerp(at(head,s),-.055)
 const sides=both?['r','l']:[which]
 const wrists=sides.map(s=>center(s))
 const axes=wrists.map((w,i)=>at(head,sides[i]).sub(w).normalize())
 const axis=axes[0],target=wrists[0].clone()
 let az=0,el=0
 if(both){
   target.lerp(wrists[1],.5)
   // Look down on a bilateral forward reach, keeping both hands separated.
   const mostForward=axes.reduce((a,b)=>Math.abs(a.z)>Math.abs(b.z)?a:b)
   el=smoothstep(Math.abs(mostForward.z),.55,.97)*(mostForward.y*mostForward.z>0?-1:1)
 }else{
   // A frontal shot of a forward reach would look straight down the radius.
   // Swing towards the outside of that arm to keep the rotation visible.
   const sign=which==='l'?1:-1
   const sideOn=smoothstep(Math.abs(axis.z),.28,.9)
   const direction=V(sign*sideOn,0,1-sideOn)
   direction.addScaledVector(axis,-direction.dot(axis))
   if(direction.lengthSq()<.18)direction.crossVectors(axis,V(0,1,0))
   if(direction.x*sign<0&&direction.z<.35)direction.negate()
   direction.normalize()
   az=Math.atan2(direction.x,direction.z)
   el=Math.asin(MathUtils.clamp(direction.y,-.93,.93))
 }
 const right=V(Math.cos(az),0,-Math.sin(az))
 const up=V().crossVectors(V().setFromSphericalCoords(1,Math.PI/2-el,az),right)
 // Project the envelope of the extended fingers around the forearm axis.
 // Fixed limits prevent the lens from pumping as the hand turns.
 function span(across){
   return 2*Math.max(...wrists.map((w,i)=>{
     const a=Math.min(1,Math.abs(axes[i].dot(across)))
     const radius=169*a+84*Math.sqrt(1-a*a)
     return Math.abs(w.clone().sub(target).dot(across))+radius+21
   }))
 }
 return {target,az,el,width:Math.max(245,span(right)),height:Math.max(290,span(up))}

}
