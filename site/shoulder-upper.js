import {Vector3,MathUtils} from './vendor/three.module.min.js'
import {volume6} from './soft-tissue.js'
import {guardFaces} from './shoulder-surface.js'

const {smoothstep:s}=MathUtils
// Shoulder elevation in degrees and brush strength. Ease into the neck
// before the scapular angle starts to carry the levator across the sheet.
const keys=[[12,0],[26,.04],[42,.04],[54,.1],[64,.24],[74,.52],[82,.58],[100,.62],
            [120,.75],[145,.79],[160,.89],[180,1.03]]
function strength(e){
 for(let i=1;i<keys.length;i++){
   const [a,x]=keys[i-1], [b,y]=keys[i]
   if(e<=b)return x+(y-x)*Math.max(0,(e-a)/(b-a))
 }
 return keys.at(-1)[1]
}

export function upperShoulder(rows){
 const upper=rows.find(r=>r.part.id==='upper')
 const deep=rows.find(r=>r.part.id==='levator')
 const offsets=[],strokes=[],rim=[],glide=[]
 // Offset the posterior edge where the two trapezius sheets meet.
 const seam=new Set([1,7,11,21,53,71,87,107,125,133,166,179,199,206])
 // Use the area-weighted rest normals to thin only the broad outer wall.
 // Keep the volume helper's scratch array separate from the live solver.
 const normals=new Float32Array(upper.part.rest.length)
 volume6({indices:upper.part.indices,correction:normals},upper.part.rest)
 const a=new Vector3()
 const axis=new Vector3(-.7,.5,-.5)
 const p=new Vector3()
 for(const row of [upper,deep]){
   const {part,start,mobile}=row
   for(let i=0;i<mobile.length;i++){
     if(!mobile[i])continue
     const j=3*i,idx=start+j
     const {x,y,z}=p.fromArray(part.rest,j)
     if(row===upper){
       // Continue the clavicular footprint to the medial tip. Blend
       // into the rising fibres above it, preserving the atlas offset.
       const pin=s(-x,78,83)*(1-s(y,1421,1431))*(1-s(-z,16,29))
       if(pin){
         rim.push({inner:[68,69,77].includes(i),idx,at:offsets.length*3,pin,rest:p.clone()})
         offsets.push(idx)
         continue
       }
       // Lift the lateral slope without disturbing the seam with the
       // transverse part along the scapular spine.
       const outside=s(a.fromArray(normals,j).normalize().dot(axis),0,.75)
       const w=s(y,1420,1443)*(1-s(y,1481,1529))*s(-x,12,40)*(1-s(-z,48,68))
       const edge=seam.has(i) ? .66 : 0
       const slim=outside*s(y,1423,1450)*(1-s(y,1520,1550))*s(-z,41,66)
       if(!w&&!edge&&!slim)continue
       strokes.push({at:offsets.length*3,edge,slim,x:-22*w,y:20*w,z:-(5+4*s(-z,40,52))*w})
     }else{
       // The lower portion travels with the scapula. Roll the middle
       // of the belly medially under the trapezius, tapering toward C1–4.
       if(y>1510)continue
       glide.push({at:offsets.length*3,idx})
     }
     offsets.push(idx)
   }
 }
 // The mobile corners at the anterior deltoid origin slide
 // across the same patch during forward elevation.
 const anterior=rows.find(r=>r.part.id==='deltA')
 const end=offsets.length*3
 for(const i of [305,306,303,307])offsets.push(anterior.start+3*i)
 const guard=guardFaces([upper,deep,anterior],offsets,true,true)
 const delta=new Float32Array(3*offsets.length)
 return (e,plane,clavicle,points)=>{
   const f=strength(e)
   // Return thickness as the shoulder reaches overhead.
   const thin=f*(1.4-.61*s(e,126,180))
   for(const {at,x,y,z,edge,slim} of strokes){
     delta[at]=x*f+2*thin*slim;delta[at+1]=y*f-thin*slim;delta[at+2]=z*f+edge+3*thin*slim
   }
   for(const {idx,at} of glide){
     const y=points[idx+1]
     delta[at]=5*s(e,124,164)*s(y,1400,1440)*(1-s(y,1459,1488))
   }
   for(const {idx,at,pin:weight,rest,inner} of rim){
     // Leave the deep return clear of omohyoid early in the arc.
     const pin=inner?weight*s(e,31,53):weight
     p.copy(rest).applyQuaternion(clavicle.q).add(clavicle.offset)
     delta[at]=pin*(p.x-points[idx])
     delta[at+1]=pin*(p.y-points[idx+1])
     delta[at+2]=pin*(p.z-points[idx+2])
   }
   const forward=s(plane,60,86)*(s(e,4,13)*(1-s(e,25,35))+s(e,42,55)*(1-s(e,81,93)))
   for(let j=end;j<delta.length;j+=3){
     const w=j<end+6?forward:.38*forward
     delta[j]=-3.2*w;delta[j+1]=-1.5*w;delta[j+2]=3.2*w
   }
   guard(points,delta)
 }
}
