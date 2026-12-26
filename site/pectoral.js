// The three closed meshes of this atlas share a fan and a humeral tendon.
// Determine material coordinates once, before changing the pose.
import {Vector3,MathUtils,Triangle,Quaternion} from './vendor/three.module.min.js'
import {clearance,exclude,volume6,recoverVolume,relax} from './soft-tissue.js'
import {neighbours,orientSheet,matchSheet} from './sheet.js'
const {smoothstep}=MathUtils
const a=new Vector3(),b=new Vector3(),c=new Vector3(),d=new Vector3()
const origin=new Vector3(-185,1331,-14)
const fixed={q:new Quaternion(),offset:new Vector3()}

function bindSlip(pair,fields){
 const {name,rest:x}=pair,indices=pair.right.geometry.index.array
 const clav=name.startsWith('Clavicular'),abd=name.includes('Abdominal')
 const n=x.length/3,w=new Uint8Array(n),guide=new Float32Array(x.length)
 const arm=new Float32Array(n),collar=new Float32Array(n),tip=new Float32Array(n)
 const edges=[],lengths=[]
 for(let i=0;i<indices.length;i++){
   const j=indices[i],k=indices[i%3===2?i-2:i+1]
   if(j>=k)continue
   edges.push(j*3,k*3)
   lengths.push(a.fromArray(x,j*3).distanceTo(b.fromArray(x,k*3)))
 }
 for(let i=0;i<n;i++){
   a.fromArray(x,i*3)
   const u=-a.x,y=a.y,z=a.z
   const dist=f=>clearance(fields[f],a.x,y,z)
   // Only the portion of the tendon apposed to the bicipital groove
   // moves rigidly. Preserve origins at the sternum, ribs and aponeurosis.
   if(u>167&&z<-8&&dist('arm')<2.5){w[i]=255;continue}
   if(clav&&u<101&&y>1390&&dist('clavicle')<2.5){collar[i]=1;continue}
   if(!clav&&(u<25||y<1195||y<1310&&u<113&&dist('ribs')<2.5))continue
   // Fan fibres leave the chest obliquely. Use the same longitudinal
   // coordinate on either side of both cuts in the source mesh.
   const enter=23+80*(1-smoothstep(y,1190,1330))
   const fascia=abd?smoothstep(y,1194,1248):1
   const shoulder=smoothstep(u,28,49)*(1-smoothstep(u,80,158))
   collar[i]=shoulder*smoothstep(y,1354,1400)
   arm[i]=fascia*smoothstep(u,enter,195)*(1-.82*shoulder*smoothstep(y,1310,1385))
   tip[i]=smoothstep(u,140,182)*(1-smoothstep(z,-9,28))
   w[i]=1+Math.round(253*(.56*arm[i]+.44*tip[i]))
 }
 const border=[]
 for(let k=0;k<edges.length;k+=2){
   const i=edges[k],j=edges[k+1]
   if(w[i/3]===255&&w[j/3]!==255)border.push(i,j)
   if(w[j/3]===255&&w[i/3]!==255)border.push(j,i)
 }
 const slip={pair,rest:x,pinned:x.slice(),indices,w,arm,collar,tip,guide,edges,lengths,border,correction:new Float32Array(x.length)}
 for(let i=0;i<n;i++)if(w[i]===255||(!w[i]&&collar[i])){
   a.fromArray(x,i*3)
   exclude(w[i]===255?fields.arm:fields.clavicle,fixed,fixed.q,a,.72)
   a.toArray(slip.pinned,i*3)
 }
 pair.chest={w,collar,arm,tip}
 slip.sheet=neighbours(slip,22)
 slip.volume=volume6(slip,x)
 return slip
}

// Couple a rim to its nearest point on the neighbouring sheet. Vertex
// sampling alone leaves holes where the two triangulations don't match.
function rim(s,t,sulcus=false){
 const f=t.indices,q=t.pair.rest,triangle=new Triangle(),links=[]
 for(let i=0;i<s.w.length;i++){
   const j=i*3
   a.fromArray(s.pair.rest,j)
   if(sulcus&&(a.y<1325||a.z< -5))continue
   let limit=sulcus?14*14:5*5,face=-1
   for(let k=0;k<f.length;k+=3){
     triangle.a.fromArray(q,3*f[k]);triangle.b.fromArray(q,3*f[k+1]);triangle.c.fromArray(q,3*f[k+2])
     triangle.closestPointToPoint(a,b)
     const dist=a.distanceToSquared(b)
     if(dist>=limit)continue
     limit=dist;face=k;triangle.getBarycoord(b,c)
   }
   if(face<0)continue
   const points=[j,...[0,1,2].map(l=>3*f[face+l])]
   const weights=[1,-c.x,-c.y,-c.z].map((v,k)=>{
     const w=(k?t:s).w[points[k]/3]
     return w>0&&w<255?v:0
   })
   const norm=weights.reduce((n,v)=>n+v*v,0)
   if(norm>.04)links.push({points,weights:weights.map(v=>v/norm),u:c.x,v:c.y,w:c.z,max:Math.sqrt(limit)+.35})
 }
 return ()=>{
   const x=s.pair.output,y=t.pair.output
   for(const {points,weights,u,v,w,max} of links){
     const [i,j,k,l]=points
     d.fromArray(x,i).addScaledVector(a.fromArray(y,j),-u).addScaledVector(b.fromArray(y,k),-v).addScaledVector(c.fromArray(y,l),-w)
     const length=d.length()
     if(length<=max)continue
     d.multiplyScalar(.68*(max/length-1))
     for(let h=0;h<4;h++){
       if(!weights[h])continue
       const at=points[h],p=h?y:x
       p[at]+=weights[h]*d.x;p[at+1]+=weights[h]*d.y;p[at+2]+=weights[h]*d.z
     }
   }
 }
}

export function bindPectoral(group,rig){
 const fields=Object.fromEntries(rig.fields.map(f=>[f.key,f]))
 const parts=group.filter(pair=>pair.kind==='chest').map(pair=>bindSlip(pair,fields))
 const sternum=parts.find(s=>s.pair.name.startsWith('Sternocostal'))
 const links=parts.filter(s=>s!==sternum).flatMap(s=>[rim(s,sternum),rim(sternum,s)])
 const deltoid=group.find(p=>p.part?.id==='deltA')
 // A unilateral distance limit keeps the groove, without welding
 // the deltoid to the pectoral rim or moving its calibrated vertices.
 links.push(rim(parts.find(p=>p.pair.name.startsWith('Clavicular')),
   {pair:deltoid,indices:deltoid.right.geometry.index.array,w:[]},true))
 function anchors(t,frame){
   for(const {pair,w,collar,pinned} of parts){
     const {start}=pair
     for(let k=0;k<w.length;k++){
       if(w[k]&&w[k]!==255)continue
       a.fromArray(pinned,k*3)
       const tx=w[k]===255?t.arm:collar[k]===1?t.clavicle:null
       if(tx)a.applyQuaternion(tx.q).add(tx.offset)
       a.toArray(frame,start+3*k)
     }
   }
 }
 // A long edge between two clear vertices can still cut across the
 // humeral ridge. Project its interior, correcting the mobile end only.
 function drape(t,frame){
   const inv=t.arm.q.clone().invert()
   for(const {pair,border} of parts){
     for(let k=0;k<border.length;k+=2){
       const i=pair.start+border[k],j=pair.start+border[k+1]
       a.fromArray(frame,i)
       b.fromArray(frame,j)
       for(const u of [.25,.5,.75]){
         c.lerpVectors(a,b,u)
         exclude(fields.arm,t.arm,inv,d.copy(c),.7)
         b.addScaledVector(d.sub(c),1/u)
       }
       b.toArray(frame,j)
     }
   }
 }
 function solve(t,frame){
   anchors(t,frame)
   const delta=t.arm.point(origin).sub(origin)
   const blockers=rig.fields.map(f=>{
     const tx=t[f.key]||fixed
     return [f,tx,tx.q.clone().invert()]
   })
   for(const s of parts){
     const {pair,w,guide,arm,collar,tip}=s
     orientSheet(s,fixed,t.arm,1)
     const {rest,output:x}=pair
     for(let k=0;k<w.length;k++)if(w[k]&&w[k]!==255){
       const i=k*3,f=arm[k]
       a.fromArray(rest,i)
       b.copy(a).lerp(c.copy(a).applyQuaternion(t.clavicle.q).add(t.clavicle.offset),collar[k])
       b.addScaledVector(delta,f)
       // Turn transverse offsets toward the tangent of the elevated
       // tendon. A translation-only fan collapses in the overhead arc.
       const u=-a.x
       const arc=smoothstep(delta.y,48,176)*smoothstep(u,52,157)
       const transverse=a.y-(1390-.58*(u-80))
       b.x+=arc*transverse*.61
       b.y-=arc*transverse*.35
       b.z+=smoothstep(t.upward,1,44)*10*f*(1-f)*4
       b.lerp(c.copy(a).applyQuaternion(t.arm.q).add(t.arm.offset),tip[k])
       b.toArray(x,i)
     }
     guide.set(x)
   }
   for(let pass=0;pass<30;pass++){
     for(const s of parts){
       const {pair,w,guide}=s,x=pair.output
       for(let i=0;i<x.length;i++)if(w[i/3|0]&&w[i/3|0]!==255)x[i]+=.02*(guide[i]-x[i])
       relax(s,x,pass)
       matchSheet(s,x,pass<25?.82:.36)
       if(pass%2)recoverVolume(s,x,.83)
       if(pass>=25)recoverVolume(s,x,1)
     }
     for(const project of links)project()
     for(const {pair,w} of parts){
       const x=pair.output
       for(let k=0;k<w.length;k++)if(w[k]&&w[k]!==255){
         a.fromArray(x,k*3)
         for(const [f,tx,inv] of blockers)exclude(f,tx,inv,a,f.key==='arm'?2.4:.95)
         a.toArray(x,k*3)
       }
     }
     drape(t,frame)
   }
 }
 // Refit the interpolated belly to the exact rigid frame. Keep the tendon
 // and sternocostal origins fixed, even at the moving roll boundaries.
 function refit(t,frame){
   const blockers=rig.fields.map(f=>{
     const tx=t[f.key]||fixed
     return [f,tx,tx.q.clone().invert()]
   })
   for(const s of parts){
     const {pair,w}=s
     const x=frame.subarray(pair.start,pair.start+pair.rest.length)
     recoverVolume(s,x,.9)
     for(let k=0;k<w.length;k++)if(w[k]&&w[k]!==255){
       a.fromArray(x,k*3)
       for(const [f,tx,inv] of blockers)exclude(f,tx,inv,a,f.key==='arm'?2.4:.95)
       a.toArray(x,k*3)
     }
   }
   drape(t,frame)
 }
 return {anchors,solve,drape,refit}
}
