import {Vector3} from './vendor/three.module.min.js'
import {createVisibilityMap} from './detail-labels.js'

const bones={
 shoulder:/^(Scapula|Humerus|Clavicle)\./,
 knee:/^(Femur|Patella|Tibia|Fibula)\./,
 wrist:/^(Radius|Ulna)\./
}

// Only the active joint competes for label space. Unrelated surfaces still
// participate in depth testing so leaders cannot land on a covering muscle.
export function createMotionLabels(parts,motion){
 const surface=createVisibilityMap(),skeleton=createVisibilityMap()
 const point=new Vector3(),corner=new Vector3()
 let cache
 function follow(r,camera,w,h){
   const {obj,anchor:{face,u,v}}=r
   const g=obj.geometry,p=g.attributes.position,f=g.index.array
   point.fromBufferAttribute(p,f[face]).multiplyScalar(1-u-v)
     .addScaledVector(corner.fromBufferAttribute(p,f[face+1]),u)
     .addScaledVector(corner.fromBufferAttribute(p,f[face+2]),v)
     .applyMatrix4(obj.matrixWorld).project(camera)
   r.x=(1+point.x)*w/2;r.y=(1-point.y)*h/2
 }
 return function sample(camera,width,height,top,bottom,mode,tags,spot){
   const {joint,side,angle,playing}=motion
   const key=[joint,side,mode,motion.focused,playing,tags.bone,tags.muscle,width,height,top,bottom,
     ...camera.projectionMatrix.elements,...camera.matrixWorldInverse.elements].join()
   // The attachment follows the moving triangle every frame. Refresh the
   // occlusion map on a view change, a pause or a few degrees of motion.
   if(playing&&cache?.key===key&&Math.abs(angle-cache.angle)<5){
     for(const r of cache.local)if(r.anchor)follow(r,camera,width,height)
     return cache
   }
   const sample=(map,list)=>map(list,camera,width,height,top,bottom,spot,playing)
   const records=sample(surface,parts)
   const local=[]
   const sameSide=o=>side==='both'||o.name.endsWith('.'+side)
   const isBone=o=>!o.userData.mus&&(bones[joint].test(o.name)||joint==='wrist'&&o.userData.wristShade===4)
   if(tags.muscle)for(const r of records){
     const o=r.obj
     if(!o.userData.mus||!motion.partName(o)||(!sameSide(o)&&mode!=='split'))continue
     r.priority=sameSide(o)?1:0
     if(joint==='wrist'&&o.userData.y1<861)r.priority-=1
     local.push(r)
   }
   let throughBones
   if(tags.bone){
     const exposed=new Map(records.filter(r=>isBone(r.obj)).map(r=>[r.obj,r]))
     throughBones=mode==='bone'?[...exposed.values()]:sample(skeleton,parts.filter(o=>isBone(o)&&sameSide(o)))
     for(const r of throughBones){
       const o=r.obj,visible=exposed.get(o),core=bones[joint].test(o.name)
       if(!sameSide(o))continue
       const deep=mode!=='ghost'&&mode!=='bone'&&!(visible?.count>=6)
       if(!core&&deep)continue
       const target=mode==='ghost'||deep?r:visible
       if(!target?.count)continue
       target.deep=deep
       target.priority=(core?2.4:-.7)-(deep ? .65 : 0)
       if(o.name.startsWith('Patella.'))target.priority+=1.5
       local.push(target)
     }
   }
   if(playing&&cache?.key===key){
     // Retain the landmark if it still projects onto the same tissue.
     const last=new Map(cache.local.map(r=>[r.obj,r]))
     for(const r of local){
       const old=last.get(r.obj)
       if(!old?.anchor||!r.count||r.deep!==old.deep)continue
       follow(old,camera,width,height)
       const map=(r.deep||mode==='ghost'&&!r.obj.userData.mus)?throughBones:records
       if(map?.ownerAt(old.x,old.y)===r.obj){
         r.anchor=old.anchor;r.x=old.x;r.y=old.y
       }
     }
   }
   cache={key,angle,local,records}
   return cache
 }
}
