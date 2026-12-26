// Additive poses in the same femoral frame as knee-coupled. The belly
// above the old bone blend is independent of the two attachment patches.
import {excursion} from './excursion.js'
import {glideLayout} from './joint-glide.js'
import {kneeAreaGuard} from './knee-flexors.js'
import {MathUtils} from './vendor/three.module.min.js'
import {volume6} from './soft-tissue.js'

// Shape the seated posterior fold in femur space, before mirroring.
// Rest heights select the belly, posed coordinates locate the contact.
function seatedFold(parts){
 const {smoothstep:s}=MathUtils
 const bell=(d,w)=>Math.exp(-d*d/(w*w))
 const patches=[]
 for(const {part,start,right} of parts){
   const {id,w,indices}=part
   const calf=id==='gl'||id==='gm'
   if(!calf&&id!=='bl'&&id!=='sm'&&id!=='band')continue
   const rest=right.geometry.attributes.rest.array,free=[]
   for(let i=0;i<w.length;i++){
     if(!w[i]||w[i]===255)continue
     const j=3*i,h=rest[j+1]
     const weight=calf?s(h,297,351)*(1-s(h,416,474)):
       id==='band'?s(h,442,492)*(1-s(h,521,570)):s(h,427,478)*(1-s(h,527,577))
     if(weight)free.push({j,weight,flank:0})
   }
   const correction=new Float32Array(rest.length)
   patches.push({id,start,calf,free,indices,correction})
 }
 return (input,points)=>{
   const amount=s(input.sit??1,0,1)*s(input.e,24,115)
   if(!amount)return
   const press=amount*s(input.e,72,118)
   for(const patch of patches){
     const {id,start,free,calf,correction:n}=patch
     const p=points.subarray(start,start+n.length)
     const volume=volume6(patch,p)
     for(const cell of free){
       const {j,weight}=cell
       const x=p[j],y=p[j+1],z=p[j+2]
       cell.flank=weight*(calf?s((id==='gl'?-1:1)*(x+84),10,38):1)
       if(calf){
         // The back of the calf flattens beneath the thigh. Move the
         // crest distally and give the displaced tissue room at the sides.
         const outside=s(Math.abs(x+84),10,54)
         const top=s(y,498,564)
         p[j]+=weight*(x+84)*(.015*amount+.115*press)*outside
         p[j+1]+=weight*(1.8*amount-press*(7*top-3*bell(z+142,37)))
         p[j+2]-=weight*press*(2+3*top)*bell(z+116,39)
       }else if(id==='band'){
         // Carry the facing sheet around the outer condyle.
         p[j]-=weight*amount*2.8*bell(y-475,39)
       }else{
         const rear=weight*s(-z,38,66)
         p[j]+=(id==='bl'?-1:1)*rear*press*4.2
         p[j+2]+=rear*(press*4.6*bell(y-528,38)-3*amount*bell(y-570,36))
       }
     }
     if(id==='band')continue
     // Restore the displaced volume through the free flanks. The
     // attachments and flattened contact surface must not balloon.
     for(let pass=0;pass<3;pass++){
       const loss=volume-volume6(patch,p)
       let area=0
       for(const {j,flank} of free)area+=flank*n[j]*n[j]
       const gain=loss/Math.max(area,1)
       for(const {j,flank} of free)p[j]+=flank*MathUtils.clamp(gain*n[j],-2,2)
     }
   }
 }
}

// The shaft portion of the tract is above the knee blend. Shift both
// faces together along the lateral axis in the posed femur frame (mm).
function thighWrap(parts){
 const {part,start,right}=parts.find(p=>p.part.id==='band')
 const rest=right.geometry.attributes.rest.array
 const {smoothstep:s}=MathUtils,indices=[],weights=[]
 for(let i=0;i<part.w.length;i++){
   const h=rest[3*i+1]
   if(h<=560||h>=830)continue
   indices.push(start+3*i)
   weights.push(s(h,560,575)*(1-s(h,790,830)))
 }
 function fit(input,x){
   const seated=s(input.sit??1,0,1),flex=.85*s(input.e,72,106)
   if(!seated)return
   const mid=.14*s(input.e,29,49)*(1-s(input.e,58,86))
   for(let j=0;j<indices.length;j++){
     const k=indices[j],y=x[k+1],z=x[k+2]
     const front=s(z,-12,13)
     const distal=1.35*s(y,564,584)*(1-s(y,578,614))*(1-s(z,0,10))
     const lift=3.6*s(y,560,608)+4.7*s(y,593,656)+1.65*s(y,590,651)*(1-front)+distal
     // Release the anterior edge where the tract turns into the hip.
     const hip=(1-s(y,706,802))*(1-s(y,706,751)*s(z,-16,-3))
     // The outer quadriceps already fills the distal seam in deep flexion.
     const room=1-flex*(1-s(y,585,645))*s(z,-9,7)
     // Keep the folded posterior rim clear of the lower sheet. Leave
     // room for the moving crest of vastus lateralis at mid flexion.
     const back=1-(1-s(y,585,683))*(1-s(z,-14,-2))
     const crest=1-mid*s(z,-1,13)*(1-s(y,628,665))
     x[k]+=seated*weights[j]*Math.max(0,lift-front)*hip*room*back*crest*s(z,-44,-22)
   }
 }
 return {indices,fit}
}

// Distribute some of the knee excursion along each thigh belly. Preserve
// the baked patellar path, the shank attachments and the seated hip fold.
function thighMotion(parts){
 const {smoothstep:s}=MathUtils,indices=[],patches=[]
 // Travel at 90 degrees, start of the release toward the hip, end of belly.
 const targets={
   rf:[17,603,852],vl:[15,603,825],vm:[14,595,773],vi:[14,595,788],
   bl:[6,631,782],bs:[6,562,677],sm:[12,593,778],st:[14,591,786],
   gr:[9,592,815],sa:[6,594,843],band:[4,600,844]
 }
 for(const {part,start,right} of parts){
   const {id}=part
   if(!targets[id])continue
   const [travel,peak,end]=targets[id],cells=[]
   const quad=part.kind==='ext',tract=id==='band'
   const rest=right.geometry.attributes.rest.array
   for(let j=0;j<rest.length;j+=3){
     const h=rest[j+1]
     const weight=s(h,quad?496:488,peak)*(1-s(h,peak,end))
     if(!weight)continue
     const k=start+j
     indices.push(k)
     cells.push({k,weight})
   }
   // Centre each transverse section on its own line of pull.
   for(const cell of cells){
     const j=cell.k-start
     let a=0,b=0,m=0
     for(let i=0;i<rest.length;i+=3){
       const d=(rest[i+1]-rest[j+1])/26
       if(Math.abs(d)>2)continue
       const w=Math.exp(-d*d)
       a+=w*rest[i];b+=w*rest[i+2];m+=w
     }
     cell.x=cell.weight*(rest[j]-a/m)
     cell.z=cell.weight*(rest[j+2]-b/m)
   }
   patches.push({id,quad,tract,travel,cells,start,indices:part.indices,correction:new Float32Array(rest.length)})
 }
 return {indices,apply(input,x){
   const seat=s(input.sit??1,0,1)
   if(!seat)return
   for(const patch of patches){
     const {id,quad,tract,travel,cells,start,correction:n}=patch
     const p=x.subarray(start,start+n.length)
     const volume=tract?0:volume6(patch,p)
     // Flexors start lengthened. Centre the quadriceps glide near mid-flexion
     // so neither end of the arc bears the entire additional displacement.
     const phase=tract?(input.e-60)/90:(excursion(id,input.e)-excursion(id,quad?56:0))/excursion(id,90)
     for(const {k,weight} of cells){
       const u=seat*phase*weight,z=x[k+2]
       x[k+1]+=u*((tract||quad)?-travel:travel)
       if(quad){
         x[k+2]-=u*4.4*s(z,-8,46)
         if(id==='rf')x[k+2]+=seat*weight*1.8*s(input.e,52,119)
         x[k]+=u*1.9*s(-x[k],107,157)
       }else if(tract){
         x[k+2]-=u*4
         x[k]+=u*1.8
       }else{
         x[k+2]-=u*4.2*s(-z,28,74)
         if(id==='sa')x[k+2]+=(u*2.6+seat*weight*2.7)*s(z,-14,30)
       }
     }
     if(tract)continue
     // Recover volume across the belly, never through either attachment.
     const loss=volume-volume6(patch,p)
     let area=0
     for(const c of cells)area+=c.x*n[c.k-start]+c.z*n[c.k-start+2]
     const gain=MathUtils.clamp(loss/(area||1),-.12,.12)
     for(const c of cells){
       x[c.k]+=gain*c.x
       x[c.k+2]+=gain*c.z
     }
   }
 }}
}

export function sculptLayout(parts){
 const {poses,blend,header}=glideLayout('knee',parts)
 const offsets=[]
 for(const {part,start,right} of parts){
   const y=right.geometry.attributes.rest.array
   for(let i=0;i<part.w.length;i++){
     const h=y[3*i+1],w=part.w[i]
     if(w>0&&w<255||part.id==='bl'&&h>=550&&h<750)offsets.push(start+3*i)
   }
 }
 return {poses,blend,offsets,header:Uint32Array.of(0x314c534b,header[2],poses.length,offsets.length,1024)}
}

export function decodeKneeSculpt(parts,buffer){
 const {header,offsets,blend}=sculptLayout(parts)
 const stride=3*offsets.length
 if(buffer.byteLength!==header.byteLength+2*stride*header[2]||
    new Uint32Array(buffer,0,header.length).some((x,i)=>x!==header[i]))
   throw Error('Incompatible knee sculpt data')
 const wrap=thighWrap(parts)
 const fold=seatedFold(parts)
 const thigh=thighMotion(parts)
 const guard=kneeAreaGuard(parts,offsets.concat(wrap.indices,thigh.indices))
 const data=new Int16Array(buffer,header.byteLength)
 const delta=new Float32Array(stride)
 let base
 return (input,x)=>{
   base??=new Float32Array(x.length)
   base.set(x)
   delta.fill(0)
   blend(input,(row,w)=>{
     const start=row*stride,gain=w/header[4]
     for(let i=0;i<stride;i++)delta[i]+=data[start+i]*gain
   })
   for(let j=0;j<offsets.length;j++){
     const k=offsets[j],a=3*j
     x[k]+=delta[a];x[k+1]+=delta[a+1];x[k+2]+=delta[a+2]
   }
   wrap.fit(input,x)
   fold(input,x)
   thigh.apply(input,x)
   guard(base,x)
 }
}
