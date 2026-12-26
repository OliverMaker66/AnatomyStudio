import {Vector3,Quaternion,MathUtils} from './vendor/three.module.min.js'
import {proximal,distal} from './assets/wrist-fields.js'
import {forearmClip,intervals as samples} from './forearm-clip.js'
import {binary} from './detail-grid.js'
import {identify} from './anatomy.js'
import {wristMuscles} from './wrist-muscles.js'
import {wristSculpt} from './wrist-sculpt.js'

const {clamp,degToRad}=MathUtils
const V=(...args)=>new Vector3(...args)
const head=V(...proximal),ulna=V(...distal),axis=head.clone().sub(ulna).normalize()
// Distal-most vertex of Radius.r (styloid tip).
const styloid=V(-286.03125,856.3125,17.875)
const fixed={q:new Quaternion(),offset:V()}
export const wristLimit=80
// The atlas is scanned palm forward. Input is relative to mid-rotation,
// positive towards pronation. Reflect the entire transform on the left.
export function wristPose(value){
 const e=clamp(value,-wristLimit,wristLimit)
 const angle=degToRad(wristLimit+e)
 const q=new Quaternion().setFromAxisAngle(axis,angle)
 const offset=head.clone().sub(head.clone().applyQuaternion(q))
 const point=p=>p.clone().applyQuaternion(q).add(offset)
 return {e,angle,q,offset,point,head,ulna,tip:point(styloid)}
}

// Muscle names are the atlas identifiers. The two heads of pronator teres
// and the two biceps meshes are inspected together at their common insertion.
export const rotators={
 teres:['rotators','旋前圆肌','肱骨内上髁、尺骨冠突 → 桡骨中段外侧。斜跨肘窝，协助旋前和屈肘。'],
 square:['rotators','旋前方肌','尺骨远端前面 → 桡骨远端前面。深层横向肌束牵引桡骨旋前，帮助稳定远侧桡尺关节。'],
 supinator:['rotators','旋后肌','肱骨外上髁、环状韧带及尺骨旋后肌嵴等 → 桡骨近端。肌束包绕桡骨上段，带动前臂旋后。'],
 biceps:['rotators','肱二头肌','肩胛骨盂上结节、喙突 → 桡骨粗隆及前臂筋膜。旋前时远端肌腱绕向桡骨深面。屈肘时是有力的旋后肌。']
}
export const wristCatalog={}
for(const [id,[layer,cn,note]] of Object.entries(rotators))wristCatalog[id]=[layer,cn,null,null,null,note]
const guides={
 'Brachioradialis muscle':'肱骨外侧髁上嵴 → 桡骨茎突近侧。主要屈肘，也可帮助前臂回到中立位。',
 'Flexor carpi radialis':'肱骨内上髁 → 第 2、3 掌骨底。屈腕并使手向桡侧偏。',
 'Palmaris longus muscle':'肱骨内上髁 → 屈肌支持带、掌腱膜。腕掌侧的细长肌腱可作造型标志。',
 'Extensor carpi radialis longus':'肱骨外侧髁上嵴 → 第 2 掌骨底背面。伸腕并使手向桡侧偏。',
 'Extensor carpi radialis brevis':'肱骨外上髁 → 第 3 掌骨底背面。伸腕并使手向桡侧偏。',
 'Flexor pollicis longus':'桡骨前面及骨间膜 → 拇指远节指骨底。屈拇指指间关节。',
 'Extensor pollicis longus':'尺骨后面及骨间膜 → 拇指远节指骨底。肌腱绕过桡骨背侧结节。',
 'Extensor pollicis brevis':'桡骨后面及骨间膜 → 拇指近节指骨底。',
 'Abductor pollicis longus':'桡、尺骨后面及骨间膜 → 第 1 掌骨底。外展拇指。',
 'Extensor indicis':'尺骨后面及骨间膜 → 示指指背腱膜。',
 'Extensor digiti minimi':'肱骨外上髁 → 小指指背腱膜。',
 'Extensor digitorum':'肱骨外上髁 → 第 2 至 5 指指背腱膜。观察手背分开的四条肌腱。',
 'Flexor digitorum profundus':'尺骨及骨间膜 → 第 2 至 5 指远节指骨底。',
 'Anconeus muscle':'肱骨外上髁 → 尺骨鹰嘴外侧及尺骨后面。协助伸肘。'
}
export function muscleId(name){
 if(/pronator teres/.test(name))return 'teres'
 if(/biceps brachii/.test(name))return 'biceps'
 if(name==='Supinator')return 'supinator'
 if(name==='Pronator quadratus')return 'square'
 return name
}
function boneNote(name){
 if(name==='Radius')return '桡骨位于拇指侧。近端的桡骨头在环状韧带内转动，远端带着手绕尺骨头画弧。红点标记桡骨茎突附近。'
 if(name==='Ulna')return '尺骨位于小指侧。观察远端较圆的尺骨头。旋前时，桡骨斜跨过尺骨，尺骨头在腕背侧更突出。'
 if(name==='Humerus')return '在本例中肱骨保持不动，可在肘外侧观察桡骨头相对肱骨小头的旋转。'
 if(/Scaphoid|Lunate|Pisiform|Triquetrum/.test(name))return '近排腕骨。手舟骨和月骨与桡骨远端相接。尺骨头与腕骨之间隔有关节盘。'
 if(/Trapezi|Trapezoid|Capitate|Hamate/.test(name))return '远排腕骨，位于掌骨底和近排腕骨之间。翻掌时随桡骨远端一起转动。'
 return '本例保持手指姿势，手随桡骨远端整体转动。'
}
function guide(name){
 if(/flexor carpi ulnaris/.test(name))return '肱骨内上髁、鹰嘴及尺骨后缘 → 豌豆骨，再经韧带连至钩骨和第 5 掌骨底。'
 if(/extensor carpi ulnaris/.test(name))return '肱骨外上髁、尺骨后缘 → 第 5 掌骨底背面。伸腕并使手向尺侧偏。'
 if(/flexor digitorum superficialis/.test(name))return '肱骨内上髁、尺骨冠突及桡骨前缘 → 第 2 至 5 指中节指骨两侧。'
 return guides[name]||''
}

const probe=V()
// Sparse tendon offsets in the same local frame as the forearm clip.
// Apply after the palm-side lift and before shoulder composition or reflection.
function palmarisSculpt(buffer,paths,surface){
 const [magic,tag,steps,count]=new Uint32Array(buffer,0,4)
 if(magic!==0x314d4c50||tag!==new Uint32Array(paths,0,2)[1]||steps!==samples+1||
    !count||buffer.byteLength!==16+2*count+6*steps*count)throw Error('Stale palmaris sculpt')
 const ids=new Uint16Array(buffer,16,count),delta=new Int16Array(buffer,16+2*count)
 for(let i=0;i<count;i++){
   const y=surface.rest[3*ids[i]+1]
   if(!(y>872&&y<965)||i&&ids[i]<=ids[i-1])throw Error('Invalid palmaris tendon index')
 }
 return (x,k,u)=>{
   const stride=3*count
   for(let i=0;i<count;i++){
     const j=3*ids[i],a=k*stride+3*i
     for(let c=0;c<3;c++)x[j+c]+=(delta[a+c]*(1-u)+delta[a+stride+c]*u)/1000
   }
 }
}
function samplePath(p,t){
 const f=(t.e+wristLimit)*samples/(2*wristLimit),k=Math.min(samples-1,Math.floor(f)),u=f-k
 const a=p.path[k],b=p.path[k+1]
 for(let i=0;i<p.w.length;i++){
   const j=i*3
   if(p.w[i]===255){
     probe.fromArray(p.rest,j).applyQuaternion(t.q).add(t.offset).toArray(p.out,j)
   }else for(let m=j;m<j+3;m++)p.out[m]=a[m]+(b[m]-a[m])*u
 }
 if(p.support){
   const {ids,start,count,lift}=p.support
   const normal=probe.set(0,.2,1).normalize().applyQuaternion(t.q)
   for(let i=0;i<ids.length;i++){
     const j=ids[i]*3,offset=start+k*count+i
     const height=(lift[offset]*(1-u)+lift[offset+count]*u)/10
     p.out[j]+=normal.x*height
     p.out[j+1]+=normal.y*height
     p.out[j+2]+=normal.z*height
   }
 }
 p.sculpt?.(p.out,k,u)
}
function transform(o,parent,local,left){
 o.position.copy(local.offset).applyQuaternion(parent.q).add(parent.offset)
 o.quaternion.multiplyQuaternions(parent.q,local.q)
 if(left){o.position.x*=-1;o.quaternion.y*=-1;o.quaternion.z*=-1}
}

export function bindWrist(shoulder,writeSurface){
 const pairs=[]
 for(const src of shoulder){
   const {kind,name,right,left,rest,soft}=src
   if(!['forearm','arm','cross'].includes(kind))continue
   const d=right.userData,hand=kind==='forearm'&&(d.mus?d.y1<861:!['Radius','Ulna'].includes(name))
   const id=d.mus?muscleId(name):name
   if(!wristCatalog[id])wristCatalog[id]=[d.mus?'all':'bone',identify(right).cn||name,name,null,null,d.mus?guide(name):boneNote(name)]
   const shade=name==='Radius'?2:name==='Ulna'?3:hand&&!d.mus&&d.y0>825?4:0
   for(const o of [right,left])Object.assign(o.userData,{wrist:true,wristId:id,wristShade:shade})
   pairs.push({right,left,name,id,rest,kind,soft,start:src.start,rigid:hand||name==='Radius',
     twist:(kind==='forearm'&&d.mus&&!hand)||name==='Long head of biceps brachii'})
 }
 let loading,current=null
 const parents={},original={}
 function prepare(){
   return loading??=Promise.all([
     binary('wrist-quadratus'),binary('wrist-forearm'),binary('wrist-palmaris'),binary('wrist-sculpt')
   ]).then(([clip,paths,sculpt,refined])=>{
     const objects=pairs.map(p=>p.right)
     const {square,supports}=wristMuscles(clip,objects,samples+1)
     const surfaces=forearmClip(paths,objects,wristLimit,supports)
     const palmaris=surfaces['Palmaris longus muscle']
     palmaris.sculpt=palmarisSculpt(sculpt,paths,palmaris)
     wristSculpt(refined,paths,clip,surfaces,square,samples+1)
     for(const pair of pairs)if(pair.twist){
       pair.surface=pair.id==='square'?square:surfaces[pair.name]
       if(!pair.surface)throw Error('Missing forearm path for '+pair.name)
       if(pair.id==='square')for(const o of [pair.right,pair.left])o.geometry.userData.cells=square.cells
     }
   }).catch(err=>{loading=null;throw err})
 }
 // Capture only the small set of non-rigid upper-arm surfaces which span
 // the elbow. The shoulder library's reusable output buffers cannot be kept.
 function shoulderFrame(side,frame,packed){
   parents[side]=frame
   const saved=original[side]??={}
   if(packed)for(const p of pairs)if(p.soft){
     const data=saved[p.name]??=new Float32Array(p.rest.length)
     data.set(packed.subarray(p.start,p.start+p.rest.length))
   }
 }
 const tmp=V(),base=V()
 function apply(side){
   const left=side==='l',frame=parents[side]
   const engaged=current&&(current.side===side||current.side==='both')
   for(const p of pairs){
     const o=left?p.left:p.right
     if(!p.soft){
       const parent=frame?.[p.kind]||fixed
       transform(o,parent,engaged&&p.rigid?current.t:fixed,left)
       if(p.twist)writeSurface(o,engaged?p.surface.out:o.geometry.attributes.rest.array,engaged&&left)
       continue
     }
     // Biceps runs from the shoulder to the radial tuberosity. Keep the
     // proximal surface from that shoulder pose and carry only the distal
     // correction in its forearm frame.
     const source=frame?original[side][p.name]:p.rest
     let out=source
     if(engaged&&p.twist){
       out=p.surface.out
       if(frame){
         out=p.composed??=new Float32Array(p.rest.length)
         for(let i=0;i<out.length;i+=3){
           tmp.fromArray(p.surface.out,i).sub(base.fromArray(p.rest,i)).applyQuaternion(frame.forearm.q)
           tmp.add(base.fromArray(source,i)).toArray(out,i)
         }
       }
     }
     transform(o,fixed,fixed,left)
     if(!frame&&!(engaged&&p.twist))writeSurface(o,o.geometry.attributes.rest.array,false)
     else writeSurface(o,out,left)
   }
 }
 function update(side,e){
   if(current?.side===side&&current.t.e===e)return current.t
   const t=wristPose(e)
   for(const p of pairs)if(p.twist)samplePath(p.surface,t)
   const last=current
   current={side,t}
   for(const which of ['r','l'])if(side==='both'||side===which||side!==last?.side)apply(which)
   return t
 }
 // Axis and trail points share the forearm transform used by the ulna.
 function worldPoint(point,side){
   const parent=parents[side]?.forearm||fixed
   const out=point.clone().applyQuaternion(parent.q).add(parent.offset)
   if(side==='l')out.x*=-1
   return out
 }
 function reset(){
   const was=current
   current=null
   for(const side of ['r','l']){
     parents[side]=original[side]=null
     if(was)apply(side)
   }
 }
 function release(){
   loading=null
   for(const p of pairs)if(p.twist){
     p.surface=p.composed=null
     if(p.id==='square')for(const o of [p.right,p.left])delete o.geometry.userData.cells
   }
 }
 return {prepare,update,worldPoint,reset,shoulderFrame,release,
   follow(side){if(current)apply(side)}}
}
