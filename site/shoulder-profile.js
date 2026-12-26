// Final shoulder contours in world millimetres, before left/right mirroring.
// The input pose alone determines the result, including fractional frames.
import {MathUtils,Vector3} from './vendor/three.module.min.js'
import {guardFaces} from './shoulder-surface.js'

const {smoothstep:s,degToRad}=MathUtils
// Preserve the cervical contacts of the thin slips next to the vertebrae.
const cervical=new Set([254,276,277,278,282,296,299,304,305,307,312])

// Round the free edge of the middle head. Read the entire ring from the
// same deformed pose so traversal order cannot pull a ridge to one side.
function capRings({part,start},offsets){
 const lookup=new Map(offsets.map((j,i)=>[j,3*i]))
 const rings=new Map(),faces=part.indices
 for(let i=0;i<faces.length;i+=3)for(let k=i;k<i+3;k++){
   const j=start+3*faces[k]
   if(!lookup.has(j))continue
   if(!rings.has(j))rings.set(j,new Set())
   for(let l=i;l<i+3;l++)if(l!==k)rings.get(j).add(start+3*faces[l])
 }
 const entries=Array.from(rings,([j,set])=>({
   j,h:lookup.get(j),neighbors:Array.from(set,b=>({b,d:lookup.get(b)}))
 }))
 const change=new Float32Array(entries.length*3)
 return (points,delta,weights)=>{
   let n=0
   for(const {j,h,neighbors} of entries){
     const w=weights[h/3]
     if(!w)continue
     for(let k=0;k<3;k++){
       let total=0
       for(const {b,d} of neighbors)total+=points[b+k]+(d===undefined?0:delta[d+k])
       change[n++]=w*(total/neighbors.length-points[j+k]-delta[h+k])
     }
   }
   n=0
   for(const {h} of entries)if(weights[h/3])for(let k=0;k<3;k++)delta[h+k]+=change[n++]
 }
}

export function shoulderProfile(rows){
 const get=id=>rows.find(r=>r.part.id===id)
 const parts=['upper','levator','deltM','deltA','deltP'].map(get)
 const offsets=[],patches=[]
 for(const {start,part,mobile} of parts){
   const first=offsets.length
   for(let i=0;i<mobile.length;i++){
     if(!mobile[i]||part.id==='levator'&&cervical.has(i))continue
     offsets.push(start+3*i)
   }
   patches.push({first,end:offsets.length,id:part.id})
 }
 const delta=new Float32Array(3*offsets.length),weights=new Float32Array(offsets.length)
 const round=capRings(get('deltM'),offsets)
 const guard=guardFaces(parts,offsets,true,true)
 const center=new Vector3()
 return ({elevation:e,plane,roll},arm,points)=>{
   if(plane<0||plane>90||roll)return
   const lift=.32*s(e,26,86)+.68*s(e,86,179)
   const shrug=s(e,49,79)*(1-s(e,85,126))
   const collar=3.2*s(e,54,71)*(1-s(e,73,85))+3.9*s(e,98,120)*(1-s(e,130,174))
   const reach=s(e,20,80)*(1-s(e,108,158))*(.18+.82*s(plane,20,90))
   if(!lift&&!reach)return
   center.set(-167.2,1381.8,-26.8).applyQuaternion(arm.q).add(arm.offset)
   const p=degToRad(plane),a=degToRad(e)
   const cp=Math.cos(p),sp=Math.sin(p),ca=Math.cos(a),sa=Math.sin(a)
   for(const {first,end,id} of patches)for(let i=first;i<end;i++){
     const j=offsets[i],x=points[j],y=points[j+1],z=points[j+2]
     let dx=0,dy=0,dz=0
     if(id==='upper'||id==='levator'){
       // Draw the neck inward between the fixed skull and shoulder ends.
       // The deep layer follows the same arc below the trapezius.
       const bend=lift*s(y,1443,1485)*(1-s(y,1490,1518))
       if(id==='levator'){
         dx=16.8*bend*s(-z,12,34)
       }else{
         dx=18.5*bend*s(-x,8,49)*s(-z,12,36)
         dz=-6*bend*s(-z,46,67)*s(-x,4,30)
         dy=-2.5*lift*s(y,1448,1461)*(1-s(y,1461,1480))*s(-x,60,75)
       }
       // Let the outer neck slope rise without carrying the free edge
       // sideways. Keep the levator under the same curve as the trapezius.
       const slope=s(y,1438,1466)*(1-s(y,1469,1496))
       const turn=collar*s(y,1458,1478)*(1-s(y,1483,1502))
       dx+=(shrug*(10.5+3.4*s(plane,5,80))*slope+turn)*s(-x,11,45)*s(-z,7,30)
     }else if(reach){
       // Use the plane of elevation, independent of camera and humeral
       // twist. All heads share the same field across their boundaries.
       const u=x-center.x,v=y-center.y,w=z-center.z
       const side=-sp*u-cp*w,across=-cp*u+sp*w
       const radial=ca*across+sa*v,along=sa*across-ca*v
       const cover=reach*s(along,-22,0)*(1-s(along,76,126))
       const crown=cover*s(radial,30,76),outer=s(side,-16,6)
       const collar=s(along,-35,-16)*(1-s(along,-8,15))
       const down=-(5+6.1*outer)*crown
         -3.7*reach*s(radial,39,53)*collar*outer
         -3.2*cover*s(radial,39,53)*(1-outer)*(1-s(along,15,46))
         -3.3*cover*s(side,13,31)*s(radial,40,54)*s(along,12,55)
       // Redistribute the cap over the shaft as the crest flattens.
       const spread=cover*s(radial,30,52)
       const taper=s(along,32,72)*s(side,5,26)*reach*s(radial,30,47)
       const out=.445*(side-7)*spread*s(side,-15,1)*(1-s(along,40,84))-6*taper
         -2.3*cover*s(side,20,31)*s(along,12,46)*s(radial,40,52)
       const slide=.36*(along-36)*spread*outer
       if(id==='deltM')weights[i]=cover*s(radial,38,55)*(.28+.44*s(side,11,27))
       dx=-sp*out-cp*(ca*down+sa*slide)
       dy=sa*down-ca*slide
       dz=-cp*out+sp*(ca*down+sa*slide)
     }
     delta[i*3]=dx;delta[i*3+1]=dy;delta[i*3+2]=dz
   }
   if(reach)round(points,delta,weights)
   guard(points,delta)
 }
}
