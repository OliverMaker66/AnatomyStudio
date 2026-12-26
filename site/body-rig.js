import {surfaceMode} from './appearance.js'
import {motionAssets,published,kneeMask,shoulderMask} from './asset-data.js'
import {loadGrid} from './detail-grid.js'
import {decodeEquilibrium} from './knee-coupling.js'
import {decodeKneeSculpt} from './knee-sculpt.js'
import {decodeFlexors} from './knee-flexors.js'
import {createKneeLayers,layerCatalog} from './knee-layers.js'
import {decodeGlide} from './joint-glide.js'
import {legStress,legContact} from './leg-stress.js'
import {bindPectoral} from './pectoral.js'
import {cachePath,decode,femCaches} from './shoulder-cache.js'
import {shoulderDomain,decodeSurface,surfaceLayout} from './shoulder-surface.js'
import {decodeSculpt} from './shoulder-sculpt.js'
import {overheadDeltoid} from './shoulder-overhead.js'
import {loadSurfaceLight} from './surface-light.js'
import {bindBundleLight,bindFoldLight} from './bundle-light.js'
import {makeContacts} from './contact-pass.js'
import {shadeExtensors,seatTendon} from './knee-contact.js'
import {backSupport} from './back-contact.js'
import {seatedPose,seatRest,followsHip,bindSeat,addHipDisplacement,settleOnPad} from './seated.js'
// One atlas, one set of objects. Right and left share an anatomical
// coordinate frame, reflected through the mid-sagittal plane.
import {Vector3,Quaternion,MathUtils,BufferAttribute,Sphere} from './vendor/three.module.min.js'
import {loadRig,anatomy,bindPart,deform} from './shoulder-muscles.js'
import {loadKnee,kneeParts,bindKnee,deformKnee} from './knee-rig.js'
import {pose} from './shoulder-rig.js'
import {bindWrist,wristCatalog} from './wrist-rig.js'
const {smoothstep}=MathUtils
const fixed={q:new Quaternion(),offset:new Vector3()}
const a=new Vector3(),b=new Vector3(),c=new Vector3(),d=new Vector3(),rot=new Quaternion()
const mirror=v=>new Vector3(-v.x,v.y,v.z)
function segment(name,d){
 if(name==='Scapula')return ['shoulder','scapula',2]
 if(name==='Humerus')return ['shoulder','arm',3]
 if(name==='Clavicle')return ['shoulder','clavicle',4]
 if(name==='Femur')return ['knee','femur',4]
 if(name==='Patella')return ['knee','patella',2]
 if(name==='Tibia'||name==='Fibula')return ['knee','leg',3]
 if(followsHip(name))return ['knee','hip',1]
 if(d.y1<421)return ['knee','leg',1]
 if(/pectoralis major/.test(name))return ['shoulder','chest',1]
 if(/Omohyoid|Sternocleidomastoid|Subclavius/.test(name))return ['shoulder','neck',1]
 if(/biceps brachii|Long head of triceps brachii|Coracobrachialis/.test(name))return ['shoulder','cross',1]
 if(Math.abs(d.x0+d.x1)>359){
   return ['shoulder',d.y1>1250?'arm':'forearm',1]
 }
}
// Adjacent soft tissues on the full atlas need to follow the moving
// shoulder too. These are approximate surface weights, not EMG activity.
function adjacent(kind,name,rest,t,out){
 for(let i=0;i<rest.length;i+=3){
   a.fromArray(rest,i)
   const {x,y,z}=a
   if(kind==='neck'){
     const omo=name.startsWith('Omohyoid'),sub=name.startsWith('Subclavius')
     const joint=omo?t.scapula:t.clavicle
     const w=omo?smoothstep(-x,45,95):sub?smoothstep(y,1383,1404):1-smoothstep(y,1405,1500)
     b.copy(a).applyQuaternion(joint.q).add(joint.offset).lerp(a,1-w)
   }else if(kind==='cross'){
     const u=smoothstep(y,1260,name.startsWith('Long head of triceps')?1365:1395)
     const h=t.arm,s=t.scapula
     rot.slerpQuaternions(h.q,s.q,u)
     c.set(-167,1382,-27)
     b.copy(a).sub(c).applyQuaternion(rot)
     b.add(d.copy(c).applyQuaternion(h.q).add(h.offset).lerp(c.applyQuaternion(s.q).add(s.offset),u))
     if(y<1130)b.lerp(c.copy(a).applyQuaternion(t.forearm.q).add(t.forearm.offset),1-smoothstep(y,1075,1130))
   }
   b.toArray(out,i)
 }
}
export const catalogs={shoulder:anatomy,wrist:wristCatalog,knee:Object.fromEntries(Object.entries(kneeParts).map(([id,[layer,cn,name,guide]])=>[id,[layer,cn,name,null,null,guide]]))}
Object.assign(catalogs.knee,layerCatalog)
export async function bindBody(objects,{lighting=true,finishShoulder=true,flow=true,relief=true,repair=new URLSearchParams(globalThis.location?.search).get('repair')!=='0',fit=new URLSearchParams(globalThis.location?.search).get('fit')!=='0',glide=true,flexors=glide,withKneeLayers=true,coupled=withKneeLayers&&flexors,kneeSculpt=new URLSearchParams(globalThis.location?.search).get('kneeSculpt')!=='0',shoulderContact=glide,solidVersion=2,solid=solidVersion===3||!published&&new URLSearchParams(globalThis.location?.search).get('solid')==='1',sculpt=!solid&&new URLSearchParams(globalThis.location?.search).get('sculpt')!=='0',fold=new URLSearchParams(globalThis.location?.search).get('fold')!=='0'}={}){
 const kneeLayers=createKneeLayers()
 const [rig,kfields,shade]=await Promise.all([loadRig(),loadKnee(),
   lighting&&loadSurfaceLight(objects).catch(error=>{console.warn(error);return null})])
 const lookup=new Map(objects.map(o=>[o.name,o]))
 const posterior=lookup.get('Serratus posterior inferior muscle.r').geometry
 rig.posterior=backSupport(posterior.attributes.rest.array,posterior.index.array)
 const groups={shoulder:[],knee:[]},cache={}
 for(const right of objects){
   if(!right.name.endsWith('.r'))continue
   const name=right.name.slice(0,-2),left=lookup.get(name+'.l')
   if(!left)continue
   const g=right.geometry,pos=g.attributes.position.array
   const key=Object.keys(kneeParts).find(k=>kneeParts[k][2]===name)
   let part,group,kind,shade
   if(key){
     part=bindKnee(key,pos,g.index.array,kfields)
     group='knee'
   }else if(rig.parts[name]){
     part=bindPart(rig,name,pos,g.index.array)
     // Interpolate two independent labels, never a sign or skinning weight.
     const mask=new Uint8Array(part.w.length*2)
     part.w.forEach((w,j)=>{
       if(w===0||w===255)mask[2*j+(w===255?1:0)]=255
     })
     for(const o of [right,left])o.geometry.setAttribute('attachmentMask',new BufferAttribute(mask,2,true))
     group='shoulder'
   }else{
     const seg=segment(name,right.userData)
     if(!seg)continue
     ;[group,kind,shade]=seg
   }
   const soft=!!part||['chest','neck','cross','hip'].includes(kind)
   const pair={right,left,name,kind,part,soft,rest:g.attributes.rest.array,output:null}
   for(const o of [right,left]){
     Object.assign(o.userData,{joint:group,part:part?.id,partName:part&&catalogs[group][part.id]?.[1],shade:shade||1})
   }
   if(group==='knee'&&soft)pair.hip=bindSeat(name,part,pair.rest,kfields.find(f=>f.key==='femur'))
   groups[group].push(pair)
 }
 const buffers={},projectors={}
 for(const [joint,group] of Object.entries(groups)){
   let length=0
   for(const p of group)if(p.soft){p.start=length;length+=p.rest.length}
   buffers[joint]=new Float32Array(length)
   for(const p of group)if(p.soft)p.output=buffers[joint].subarray(p.start,p.start+p.rest.length)
 }
 function solve(joint,t){
   for(const p of groups[joint]){
     if(!p.soft)continue
     const {kind,name,rest,part,output,hip}=p
     if(joint==='knee'){
       if(part)deformKnee(part,kfields,t.local,output)
       else output.set(rest)
       addHipDisplacement(output,hip)
     }else if(part)deform(part,rig,t,output)
     else if(kind!=='chest')adjacent(kind,name,rest,t,output)
   }
   const project=projectors[joint]??=makeContacts(groups[joint],rig,joint==='knee')
   project(t)
   if(joint==='shoulder')pectoral.solve(t,buffers.shoulder)
   return buffers[joint]
 }
 // At rest the arm is in the scanned position, distinct from 0° in
 // the motion controls. Resolve the calibrated sheets in that frame as
 // well, including the inactive side of unilateral demonstrations.
 function register(pair,ref){
   for(const o of [pair.right,pair.left]){
     writeSurface(o,ref,o===pair.left)
     const attr=o.geometry.attributes
     attr.rest.array.set(attr.position.array)
     attr.rest.needsUpdate=true
   }
 }
 const neutral={...fixed,point:p=>p.clone()}
 const standing={upward:0,arm:neutral,scapula:neutral,clavicle:neutral,forearm:neutral}
 for(const pair of groups.shoulder)if(pair.part){
   const x=deform(pair.part,rig,standing,pair.output)
   const {w,boneRest}=pair.part
   for(let j=0;j<w.length;j++)if(!w[j]||w[j]===255)
     a.fromArray(boneRest,3*j).toArray(x,3*j)
   register(pair,x)
 }
 // The plantaris and semimembranosus registrations are specific to
 // knee flexion. Keep their scanned geometry in a standing atlas.
 for(const pair of groups.knee)if(pair.part&&!['plant','sm'].includes(pair.part.id)){
   const {part,output}=pair
   output.set(part.rest)
   seatTendon(part,{e:0,patella:fixed},output)
   register(pair,output)
 }
 const pectoral=bindPectoral(groups.shoulder,rig)
 const domain=shoulderDomain(groups.shoulder,buffers.shoulder.length)
 let applySurface,overhead
 // Offline detail baker: the fan's only cross-muscle dependency is the
 // clavicular deltoid. Solve exactly that constraint island.
 const deltoid=groups.shoulder.find(p=>p.part?.id==='deltA')
 let projectDeltoid
 function sampleChest(input){
   const t=makePose('shoulder',input)
   deform(deltoid.part,rig,t,deltoid.output)
   projectDeltoid??=makeContacts([deltoid],rig,false)
   projectDeltoid(t)
   pectoral.solve(t,buffers.shoulder)
   return buffers.shoulder
 }
 const chestParts=groups.shoulder.filter(p=>p.kind==='chest')
 const kneePartsLive=groups.knee.filter(p=>p.part)
 // The lateral band has its own sliding constraint. All other distal
 // attachments are exactly rigid in the tibial frame, even between knots.
 const shankPins=kneePartsLive.filter(p=>p.part.id!=='band').map(({part,start})=>({
   start,rest:part.rest,indices:Uint32Array.from(part.w.keys()).filter(i=>part.w[i]===255)
 }))
 const joins=shade&&bindBundleLight(groups.shoulder)
 const foldLight=shade?bindFoldLight(kneePartsLive):null
 const makePose=(joint,input)=>joint==='knee'?seatedPose(input.e,input.trim,input.sit):pose(input)
 function sample(joint,input){return solve(joint,makePose(joint,input)).slice()}
 let hanging,restingCalf
 // Transport cached samples with their bone endpoints during free
 // scrubbing. The worker replaces this preview with the exact pose at rest.
 function retarget(joint,dst,input,to){
   const knee=joint==='knee'
   let from=makePose(joint,input)
   // Skin vertices in the pose library are in femur-local coordinates.
   if(knee){from=from.local;to=to.local}
   const changes={}
   for(const name of knee?['leg','patella']:['scapula','arm','clavicle','forearm']){
     const q=to[name].q.clone().multiply(from[name].q.clone().invert())
     changes[name]={q,offset:to[name].offset.clone().sub(from[name].offset.clone().applyQuaternion(q))}
   }
   for(const {soft,part,kind,start,rest,name,chest} of groups[joint]){
     if(!soft||kind==='hip')continue
     if(!knee&&details.shoulder&&enabled&&high&&(part||chest))continue
     const end=start+rest.length
     for(let i=start;i<end;i+=3){
       const j=i-start,y=rest[j+1]
       let u=0,first=fixed,last=fixed
       if(part){
         u=part.w[j/3]/255
         if(knee){
           last=changes.leg
           if(part.kind==='ext'&&u>0&&u<1){
             if(y<435){first=changes.patella;u=1-smoothstep(y,394,424)}
             else {last=changes.patella;u=1-smoothstep(y,457,530)}
           }
         }else{
           first=changes[part.from]||fixed;last=changes[part.to]||fixed
           if(part.id==='supra'||part.id==='sub')u=u*u*u
         }
       }else if(kind==='cross'){
         first=y<1100?changes.forearm:changes.arm;last=changes.scapula
         u=smoothstep(y,1260,name.startsWith('Long head of triceps')?1365:1395)
       }else if(kind==='neck'){
         last=name.startsWith('Omohyoid')?changes.scapula:changes.clavicle
         u=smoothstep(-rest[j],35,94)
       }else if(chest){
         const index=j/3
         last=changes.arm
         const blend=chest.arm[index]
         u=blend+(1-blend)*chest.tip[index]
         first=changes.clavicle
       }
       a.fromArray(dst,i)
       b.copy(a).applyQuaternion(first.q).add(first.offset)
       if(chest)b.lerp(a,1-chest.collar[j/3])
       c.copy(a).applyQuaternion(last.q).add(last.offset)
       b.lerp(c,u).toArray(dst,i)
     }
   }
 }
 function refresh(o,seated=false){
   const geo=o.geometry
   if(seated)settleOnPad(geo.attributes.position.array,geo.attributes.rest.array)
   geo.attributes.position.needsUpdate=true
   geo.userData.updateFan?.()
   geo.computeVertexNormals();geo.computeBoundingBox()
   // Conservative culling sphere from the existing box avoids scanning
   // every moving vertex twice more for an exact radius.
   geo.boundingBox.getBoundingSphere(geo.boundingSphere??=new Sphere())
 }
 function writeSurface(o,out,reflect,extensor=null,seated=false){
   const geo=o.geometry,attr=geo.attributes.position
   attr.array.set(out)
   if(reflect)for(let i=0;i<attr.array.length;i+=3)attr.array[i]*=-1
   refresh(o,seated)
   if(extensor)shadeExtensors(o,kfields,extensor,reflect)
 }
 const wrist=bindWrist(groups.shoulder,writeSurface)
 const arriving=new Float32Array(buffers.knee.length)
 const shoulderParts=groups.shoulder.filter(p=>p.part).map(({part,start})=>({part,start}))
 // A straight blend of two packed poses cuts across the arc of a moving
 // bone. Reconstruct both footprints exactly even in the base preview.
 const attachments=shoulderParts.flatMap(({part:p,start})=>[0,255].map(end=>({
   frame:end?p.to:p.from,start,rest:p.boneRest,
   indices:Uint16Array.from(Array.from(p.w.keys()).filter(j=>p.w[j]===end),j=>3*j)
 })))
 const details={},preparing={},corrections={}
 const tables=motionAssets()
 const binary=name=>tables.read(name+'.bin')
 let activateLeg,contactLeg,routeFlexors,equilibrium,sculptLeg
 const tract=kneePartsLive.find(p=>p.part.id==='band')
 let tractPose
 // The tract slides rather than using the rigid shank pins. The thin
 // sheet needs the same reference normals for interpolation, worker
 // refinement and the inactive seated leg.
 function seatTract(input,output){
   tractPose??=new Float32Array(output.length)
   details.knee(input,tractPose)
   const {start,rest}=tract
   output.set(tractPose.subarray(start,start+rest.length),start)
 }
 function loadDetail(joint){
   if(joint==='wrist')return wrist.prepare()
   if(!preparing[joint]){
     const knee=joint==='knee'
     const finalFit=!knee&&shoulderContact&&sculpt&&!solid&&fold&&relief&&fit
     preparing[joint]=Promise.all([
       loadGrid(joint,knee?kneePartsLive:chestParts,tables.read),
       knee?binary('leg-stress'):null,
       knee?binary('leg-contact'):null,
       glide?binary('glide-'+joint):null,
       knee&&flexors?binary('knee-flexors'):null,
       knee&&withKneeLayers?binary('knee-layers'):null,
       knee&&coupled&&withKneeLayers&&flexors?binary('knee-coupled'):null,
       !knee&&shoulderContact?binary('shoulder-surface'):null,
       !knee&&shoulderContact&&sculpt&&!solid?binary('shoulder-sculpt'):null,
       !knee&&shoulderContact&&sculpt&&!solid&&fold?binary('axillary-fold'):null,
       !knee&&shoulderContact&&sculpt&&!solid&&fold&&relief?binary('shoulder-relief'):null,
       finalFit?binary('shoulder-fit'):null,
       finalFit&&repair?binary('shoulder-repair'):null,
       finalFit&&repair&&flow?binary('shoulder-flow'):null,
       finalFit&&repair&&flow&&finishShoulder?binary('shoulder-blend'):null,
       knee&&coupled&&withKneeLayers&&flexors&&kneeSculpt?binary('knee-sculpt'):null
     ]).then(async ([detail,field,contact,paths,flex,layers,loads,surface,shapes,foldData,reliefData,fitData,repairData,flowData,blendData,legShapes])=>{
       const correction=paths&&decodeGlide(joint,knee?kneePartsLive:shoulderParts,paths)
       if(surface){
         const layout=surfaceLayout(domain.rows)
         const extra=shapes?decodeSculpt(layout,shapes,domain.rows,foldData,reliefData,fitData,repairData,flowData,blendData):solid?await (await import('./solid-cache.js')).loadSolid(layout,surface,solidVersion):null
         const filter=typeof solid==='function'?(...args)=>{if(solid())extra(...args)}:extra
         applySurface=decodeSurface(domain,surface,filter,!!shapes||solidVersion===3||solidVersion==='grid')
         if(blendData)overhead=overheadDeltoid(domain.rows)
       }
       if(knee){
         const route=flex&&decodeFlexors(kneePartsLive,flex)
         if(layers)kneeLayers.load(layers)
         const activate=legStress(kneePartsLive,kfields,field)
         contactLeg=legContact(kneePartsLive,contact)
         if(loads)equilibrium=decodeEquilibrium(kneePartsLive,kneeLayers.meshes,loads)
         if(legShapes)sculptLeg=decodeKneeSculpt(kneePartsLive,legShapes)
         activateLeg=activate
         routeFlexors=route
       }
       corrections[joint]=correction
       details[joint]=detail
     }).catch(err=>{delete preparing[joint];throw err})
   }
   return preparing[joint]
 }
 function pinPreview(t,base,preview){
   if(base!==shoulderOut)shoulderOut.set(base)
   for(const {frame,start,rest,indices} of attachments){
     const tx=t[frame]||fixed
     for(const j of indices)a.fromArray(rest,j).applyQuaternion(tx.q).add(tx.offset).toArray(shoulderOut,start+j)
   }
   // The high-resolution fan is continuous across poses where the direct
   // solver can jump between opposite sides of the humeral ridge.
   if(preview&&details.shoulder){
     details.shoulder(preview,shoulderOut)
     pectoral.anchors(t,shoulderOut)
     pectoral.refit(t,shoulderOut)
     return shoulderOut
   }
   pectoral.anchors(t,shoulderOut)
   pectoral.drape(t,shoulderOut)
   return shoulderOut
 }
 let high=null,loading=null,enabled=true,mode='base'
 const layers=new Map()
 const shoulderOut=new Float32Array(buffers.shoulder.length)
 async function selectShoulderMode(name){
   if(name==='base'){enabled=false;return}
   const [path,version]=name==='standard'?[cachePath,1]:femCaches[name]
   if(!layers.has(name)){
     layers.set(name,tables.read(path.slice('./assets/'.length)).then(buffer=>{
       return decode(shoulderParts,buffer,rig.fields,version,true)
     }).catch(err=>{layers.delete(name);throw err}))
   }
   high=await layers.get(name)
   mode=name
   enabled=true
 }
 function loadShoulderCache(){
   return loading??=selectShoulderMode('active').then(()=>true).catch(err=>{
     loading=null
     console.warn('Active shoulder FEM cache unavailable.',err)
     return false
   })
 }
 // In the public viewer the final layers replace every moving coordinate.
 // Only the seated hip needs a seed, which is invariant across knee angles.
 // The offline tools still have access to the full direct solver.
 async function prepareView(joint,level=joint==='shoulder'?127:15){
   if(joint==='shoulder'){
     await Promise.all([selectShoulderMode('active'),loadDetail(joint)])
   }else{
     await loadDetail(joint)
     if(joint==='knee')hanging??=solve('knee',seatRest).slice()
   }
   await tables.expand(joint,level)
 }
 function viewFrame(joint,side,input){
   if(joint==='wrist')return wrist.update(side,input.e)
   const knee=joint==='knee'
   const level=knee?kneeMask(input.trim):shoulderMask(input.plane)
   if(!tables.ready(joint,level))throw Error('Motion extension not ready: '+joint)
   if(!details[joint]||(knee?!equilibrium:!high||!enabled||mode!=='active'))
     throw Error('Motion data not ready: '+joint)
   return update(joint,side,input,knee?hanging:buffers.shoulder,3)
 }
 function releaseView(joint){
   tables.release(joint)
   if(joint==='shoulder'){
     high=loading=applySurface=overhead=null
     mode='base'
     layers.clear()
   }else if(joint==='knee'){
     activateLeg=contactLeg=routeFlexors=equilibrium=sculptLeg=null
     hanging=restingCalf=null
     kneeLayers.release()
   }else if(joint==='wrist')wrist.release()
   delete preparing[joint]
   delete details[joint]
   delete corrections[joint]
 }
 // All coupled residuals were measured against this same detail grid.
 // Preserve rigid tibial anchors at fractional poses on either leg.
 function sampleLeg(input,t,out){
   details.knee(input,out)
   const {q,offset}=t.local.leg
   for(const {start,rest,indices} of shankPins)for(const i of indices)
     a.fromArray(rest,3*i).applyQuaternion(q).add(offset).toArray(out,start+3*i)
 }
 function finishShoulderSurface(input,t,current){
   corrections.shoulder?.(input,current)
   for(const {pair:p,start} of domain.rows)if(p.kind==='cross'||p.kind==='neck')
     adjacent(p.kind,p.name,p.rest,t,current.subarray(start,start+p.rest.length))
   applySurface?.(input,t.arm,current)
 }
 function overheadReference(input,t){
   const current=pinPreview(t,high(input,t,buffers.shoulder,shoulderOut),input)
   finishShoulderSurface(input,t,current)
   return current
 }
 function update(joint,side,input,surface=null,version=0){
   if(joint==='wrist')return wrist.update(side,input.e)
   const refined=joint==='shoulder'&&enabled&&!!high
   const key=JSON.stringify([side,input,version,!!details[joint],refined?mode:'base',refined&&typeof solid==='function'&&solid()])
   if(cache[joint]?.key===key)return cache[joint].t
   const t=makePose(joint,input),knee=joint==='knee'
   if(knee&&side!=='both'&&!hanging)hanging=solve('knee',seatRest).slice()
   // Both the interactive preview and the worker pass go through the
   // same final layer. Never write into a cached seed or worker buffer.
   const base=surface||solve(joint,t)
   const sitting=knee&&input.sit<1
   // Cached knee surfaces include the final hip fold in femur coordinates.
   // Gradually apply that fold, keeping the live lower-leg deformation.
   if(knee&&(sitting||activateLeg)){
     arriving.set(base)
     if((version===1||equilibrium)&&details.knee)sampleLeg(input,t,arriving)
     else if(routeFlexors)seatTract(input,arriving)
     activateLeg?.(t.local,arriving,input.sit)
     contactLeg?.(input,arriving)
   }
   if(knee&&activateLeg&&corrections.knee)
     corrections.knee(input,arriving,smoothstep(input.sit??1,.68,1))
   // Replace the free spans only. This cache already includes the
   // active stress and glide passes. Use it for the worker surface too.
   if(knee&&routeFlexors)routeFlexors(input,arriving)
   if(knee)equilibrium?.muscles(input,arriving)
   if(knee)sculptLeg?.(input,arriving)
   if(sitting){
     for(const {start,hip} of groups.knee)if(hip){
       for(let i=0;i<hip.length;i++)arriving[start+i]-=hip[i]*(1-input.sit)
     }
   }
   const full=refined&&mode==='active'
   // The one-time overhead sample uses the same scratch buffer. Prepare
   // it before filling that buffer with the requested animation frame.
   const stabilize=full&&overhead?.(input,overheadReference)
   const current=knee?(sitting||activateLeg?arriving:base):pinPreview(t,refined?high(input,t,base,shoulderOut):base,refined||version===1?input:null)
   // Reconstruct auxiliary meshes analytically in both preview and worker
   // frames. Their coarse track interpolation differs at high arm roll.
   if(full){
     finishShoulderSurface(input,t,current)
     stabilize?.(t,current)
   }
   if(current.length!==buffers[joint].length)throw Error('Motion sample has a different mesh layout')
   if(knee&&side!=='both'&&corrections.knee&&!restingCalf){
     restingCalf=hanging.slice()
     if(equilibrium){
       sampleLeg(seatRest,seatRest,restingCalf)
       activateLeg(seatRest.local,restingCalf)
       contactLeg(seatRest,restingCalf)
     }else if(routeFlexors)seatTract({e:90,trim:0},restingCalf)
     corrections.knee({e:90,trim:0},restingCalf)
     routeFlexors?.({e:90,trim:0},restingCalf)
     equilibrium?.muscles(seatRest,restingCalf)
     sculptLeg?.(seatRest,restingCalf)
   }
   const sides={}
   for(const which of ['r','l']){
     const active=side==='both'||side===which,reflect=which==='l'
     sides[which]=active?key:knee?(restingCalf?'seated-glide':'seated'):'standing'
     if(cache[joint]?.sides[which]===sides[which])continue
     const frame=active?t:knee?seatRest:null
     if(knee)kneeLayers.update(which,active?input:seatRest,frame.femur,equilibrium)
     const packed=active?current:knee?restingCalf||hanging:null
     if(shade)shade(joint,which,active?input:knee?seatRest:null)
     for(const pair of groups[joint]){
       const {kind,part,soft,rest,start}=pair
       const o=reflect?pair.left:pair.right
       const tx=knee?(soft?frame.femur:frame[kind]):soft?null:frame?.[kind]||fixed
       if(tx){
         o.position.copy(tx.offset);o.quaternion.copy(tx.q)
         if(reflect){o.position.x*=-1;o.quaternion.y*=-1;o.quaternion.z*=-1}
       }
       if(pair.armSurface){
         const row=pair.armSurface,posed=full&&applySurface&&active
         writeSurface(o,posed?domain.points.subarray(row.start,row.start+rest.length):rest,reflect)
       }
       if(!soft)continue
       if(knee&&!part&&cache.knee&&!sitting&&!cache.knee.sitting)continue
       writeSurface(o,packed?packed.subarray(start,start+rest.length):o.geometry.attributes.rest.array,
         !!packed&&reflect,part?.kind==='ext'?frame.local:null,knee&&!sitting)
     }
     if(knee)foldLight?.[which](active?input.e:90)
     if(!knee){
       wrist.shoulderFrame(which,frame,packed)
       wrist.follow(which)
       if(joins)joins[which](active?input.elevation:0,input.plane,input.roll)
     }
   }
   cache[joint]={key,t,sides,sitting}
   return t
 }
 function resetGroup(group){
   if(group==='knee')kneeLayers.hide()
   if(!cache[group])return
   for(const {right,left,soft,armSurface} of groups[group])for(const o of [right,left]){
     o.position.set(0,0,0);o.quaternion.identity()
     if(soft||armSurface){
       const geo=o.geometry
       if(o.userData.standingFinish){
         geo.attributes.finish.array.set(o.userData.standingFinish)
         geo.attributes.finish.needsUpdate=true
       }
       writeSurface(o,geo.attributes.rest.array,false)
     }
   }
   if(shade)for(const side of ['l','r'])shade(group,side,null)
   if(joins&&group==='shoulder'){joins.r();joins.l()}
   if(foldLight&&group==='knee'){foldLight.r();foldLight.l()}
   delete cache[group]
 }
 // Restore the standing mesh, including the hip fold and contact shading,
 // without touching the independent shoulder and forearm poses.
 function stand(){resetGroup('knee')}
 function reset(){
   wrist.reset()
   for(const group of Object.keys(cache))resetGroup(group)
 }
 function display(joint,mode,layer,focus,translucent,color,side,frame,attachments=false,style="real"){
   kneeLayers.display(joint,mode,layer,focus,color,side,style)
   const options=catalogs[joint]
   const forearm=joint==='wrist'
   for(const o of objects){
     const d=o.userData,m=o.material,u=m.uniforms
     const target=forearm?d.wrist:joint&&d.joint===joint
     const shownSide=side==='both'||o.name.endsWith('.'+side)
     const specific=focus||layer!=='all'
     const id=target&&(forearm?d.wristId:d.part)
     u.isolated.value=focus&&id===focus?1:0
     u.tissue.value=+(!!d.mus&&style==='real'&&!color&&(joint==='shoulder'||joint==='knee'))
     u.showAttachments.value=joint==='shoulder'&&attachments&&focus&&id===focus?1:0
     const showPart=focus?id===focus:options?.[id]?.[0]===layer
     o.visible=!d.mus||mode!=='bone'&&(mode!=='split'||d.x0<0)&&(!specific||!!(showPart&&shownSide))
     const shade=forearm?d.wristShade:d.shade
     u.study.value=color&&!d.mus&&target&&shownSide&&shade>1?shade:0
     u.split.value=mode==='split'?1:0
     surfaceMode(o,style,color,translucent)
     u.selected.value=forearm&&focus&&id===focus&&!d.mus?1:0

   }
 }
 return {update,display,reset,stand,mirror,kneeLayers,wristPoint:wrist.worldPoint,sample,makePose,retarget,shoulderDomain:domain,
   prepareView,viewFrame,releaseView,viewReady:tables.ready,extendView:tables.expand,
   loadDetail,chestParts,kneePartsLive,sampleChest,shoulderParts,loadShoulderCache,selectShoulderMode,get shoulderMode(){return enabled?mode:'base'},get precisionReady(){return !!high},
   get precision(){return enabled},set precision(on){enabled=!!on},
   layout:joint=>buffers[joint].length,get seated(){return !!cache.knee}}
}
