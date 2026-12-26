import {Vector3,Quaternion,MathUtils} from './vendor/three.module.min.js'
import {guardFaces} from './shoulder-surface.js'
import {pose} from './shoulder-rig.js'
const bell=(x,w)=>Math.exp(-x*x/(w*w))
const {smoothstep}=MathUtils

// At full elevation the arm points up for every plane. Share a single
// sculpted belly, transporting its ends with the live girdle and humerus.
// The forward column is available even before the other tracks load.
export function overheadDeltoid(rows){
 const heads=rows.filter(r=>r.part.id.startsWith('delt'))
 const offsets=[]
 for(const {start,mobile} of heads)for(const [i,w] of mobile.entries())if(w)offsets.push(start+3*i)
 const delta=new Float32Array(3*offsets.length),guard=guardFaces(heads,offsets,true,true)
 const input={plane:90,elevation:180,roll:0},ref=pose(input)
 const up=new Vector3(0,1,0),swing=new Quaternion(),arm=new Quaternion(),q=new Quaternion()
 const p=new Vector3(),a=new Vector3(),b=new Vector3(),shift=new Vector3()
 const end=Math.max(...heads.map(({start,part})=>start+part.rest.length))
 const guide=new Float32Array(end)
 let base
 return ({elevation,plane,roll},sample)=>{
   if(elevation<=158||roll||plane<0||plane>90)return
   base??=sample(input,ref).slice(0,end)
   const strength=.92*smoothstep(elevation,158,180)
   const lateral=1-smoothstep(plane,0,60)
   const oblique=smoothstep(plane,0,59)*(1-smoothstep(plane,56,108))
   return (frame,points)=>{
     let n=0
     swing.setFromUnitVectors(up,shift.subVectors(frame.elbow,frame.shoulder).normalize())
     arm.copy(ref.arm.q).invert().premultiply(frame.arm.q)
     for(const {start,pair:{part:{w,from,id}}} of heads){
       const root=frame[from],origin=ref[from]
       q.copy(origin.q).invert().premultiply(root.q)
       for(let i=0;i<w.length;i++){
         const j=start+3*i
         // Turn the face guides with the belly. Testing against the old
         // plane alone can repeatedly retract an already rotated triangle.
         for(let k=j;k<j+3;k++)guide[k]=points[k]+strength*.85*(base[k]-points[k])
         if(!w[i]||w[i]===255)continue
         const weight=w[i]/255
         p.fromArray(base,j)
         a.copy(p).sub(origin.offset).applyQuaternion(q).add(root.offset)
         p.sub(ref.shoulder)
         b.copy(p).applyQuaternion(arm).add(frame.shoulder)
         // The fibre tips follow humeral twist. Carry the swing component
         // farther up the belly so the final degrees of raising stay smooth.
         a.lerp(b,id==='deltP'?weight**4.5:weight**2)
         shift.copy(p).applyQuaternion(swing).sub(p)
         a.addScaledVector(shift,1.95*weight*(1-weight))
         if(id==='deltM'){
           // Ease the neck-facing edge while keeping the rear arc convex.
           const ease=oblique*smoothstep(p.x,2,22)*smoothstep(-p.z,28,53)*bell(p.y-60,24)
           a.x-=ease*5.75+lateral*4.5*bell(p.y-68,34)*smoothstep(p.x,10,32)*smoothstep(-p.z,20,43)
           a.z+=ease*5.75
           a.x-=lateral*3.7*bell(p.y-80,18)*smoothstep(p.x,11,36)
           a.z-=lateral*3.5*bell(p.y-65,18)*smoothstep(-p.z,27,53)
         }
         // Retain the live contact patch against the lateral triceps.
         const gain=id==='deltP' ? strength*(1-smoothstep(p.y,64,94))*.8 : strength
         a.sub(p.fromArray(points,j)).multiplyScalar(gain).toArray(delta,n)
         n+=3
       }
     }
     guard(points,delta,guide)
   }
 }
}
