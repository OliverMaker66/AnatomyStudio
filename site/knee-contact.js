import {matchSheet} from './sheet.js'
import {Vector3,MathUtils} from './vendor/three.module.min.js'
import {exclude,recoverVolume,clearance} from './soft-tissue.js'

// The distal quadriceps spans a convex surface on long, irregular
// triangles. A vertex-only SDF solve leaves chords inside the condyles.
// Sample the *deformed* triangle and scatter contact to its free nodes.
const probe=new Vector3(),base=new Vector3()
export function drapeExtensors(part,out,contacts,registration=false){
 const {w,rest,indices:f,correction:g}=part
 const count=part.contactWeight??=new Float32Array(w.length)
 const femur=contacts.find(([f])=>f.key==='femur')
 const patella=contacts.find(([f])=>f.key==='patella')
 function push(i,j,k,A,B,C){
   const x=out[i]*A+out[j]*B+out[k]*C,y=out[i+1]*A+out[j+1]*B+out[k+1]*C,z=out[i+2]*A+out[j+2]*B+out[k+2]*C
   if(y>630||y<420||z>19||z< -70)return
   probe.set(x,y,z)
   exclude(femur[0],femur[1],femur[2],probe,1.12)
   if(probe.x===x&&probe.y===y&&probe.z===z)return
   probe.sub(base.set(x,y,z))
   if(!w[i/3]||w[i/3]===255)A=0
   if(!w[j/3]||w[j/3]===255)B=0
   if(!w[k/3]||w[k/3]===255)C=0
   const s=1/Math.max(.16,A*A+B*B+C*C)
   add(i,A,s);add(j,B,s);add(k,C,s)
 }
 function add(i,u,s){
   if(!u)return
   const h=s*u*u
   g[i]+=probe.x*h;g[i+1]+=probe.y*h;g[i+2]+=probe.z*h
   count[i/3]+=u
 }
 function length(i,j){
   const x=out[i]-out[j],y=out[i+1]-out[j+1],z=out[i+2]-out[j+2]
   return Math.sqrt(x*x+y*y+z*z)
 }
 for(let pass=registration?6:0;pass<10;pass++){
   if(pass<6)matchSheet(part,out,.77)
   if(pass<8&&part.wrapTarget)for(let i=0;i<w.length;i++){
     const k=i*3,y=rest[k+1]
     if(y<=445||y>=540||rest[k]<=-77)continue
     const factor=.34*Math.min(1,(y-445)/17,(540-y)/43,(rest[k]+77)/14)
     for(let d=k;d<k+3;d++)out[d]+=(part.wrapTarget[d]-out[d])*factor
   }
   if(!registration&&pass<8)recoverVolume(part,out)
   if(!registration&&pass>=5)for(let j=0;j<w.length;j++){
     if(!w[j]||w[j]===255)continue
     const i=3*j
     probe.fromArray(out,i)
     for(const [field,tx,inv] of contacts)exclude(field,tx,inv,probe,.96)
     probe.toArray(out,i)
   }
   if(pass<5&&pass%2===1)continue
   count.fill(0);g.fill(0)
   for(let r=0;r<f.length;r+=3){
     const i=f[r]*3,j=f[r+1]*3,k=f[r+2]*3
     if(Math.min(out[i+1],out[j+1],out[k+1])>630||Math.max(out[i+1],out[j+1],out[k+1])<420||Math.min(out[i+2],out[j+2],out[k+2])>19)continue
     const n=Math.min(8,Math.max(2,Math.ceil(Math.max(length(i,j),length(j,k),length(k,i))/5)))
     // Shared edges are covered by one oriented face each.
     for(let a=0;a<=n;a++)for(let b=0;b<=n-a;b++){
       if(!registration&&(!a&&j>k||!b&&k>i||a+b===n&&i>j))continue
       push(i,j,k,a/n,b/n,(n-a-b)/n)
     }
   }
   for(let j=0;j<w.length;j++){
     if(!count[j])continue
     const i=3*j,s=1.12/count[j]
     probe.fromArray(out,i).addScaledVector(base.fromArray(g,i),s)
     exclude(patella[0],patella[1],patella[2],probe,.75)
     probe.toArray(out,i)
   }
 }
}

// Static atlas occlusion describes the buried tendon in the original
// standing scan. Re-evaluate proximity in the moving bone frames along
// the deformed surface normal. Retain the original fibre/tendon data.
export function shadeExtensors(mesh,fields,pose,left){
 const {finish,normal,position,rest}=mesh.geometry.attributes
 const standing=mesh.userData.standingFinish??=finish.array.slice()
 const original=mesh.userData.contactLight||standing
 const frames=fields.map(f=>[f,pose[f.key].offset,pose[f.key].q.clone().invert()])
 const {smoothstep}=MathUtils
 for(let j=0;j<normal.count;j++){
   const y=rest.getY(j)
   if(y<=378||y>=612)continue
   const mix=smoothstep(y,378,410)*(1-smoothstep(y,530,612))
   let visibility=1
   for(const [field,offset,inv] of frames){
     probe.fromBufferAttribute(position,j)
     base.fromBufferAttribute(normal,j)
     if(left){probe.x*=-1;base.x*=-1}
     probe.sub(offset).applyQuaternion(inv)
     base.applyQuaternion(inv)
     probe.addScaledVector(base,5)
     const d=clearance(field,probe.x,probe.y,probe.z)
     visibility=Math.min(visibility,smoothstep(d,-1.8,5))
   }
   const k=2*j+1
   finish.array[k]=Math.round(original[k]*(1-mix)+mix*(58+184*visibility))
 }
 finish.needsUpdate=true
}

// Apply once in the femoral frame, before the seat's rigid rotation.
export function seatTendon(part,t,out){
 if(!part.seat||t.e>=85)return
 const v=probe.set(0,0,-(1-MathUtils.smoothstep(t.e,15,85))).applyQuaternion(t.patella.q)
 for(let j=0;j<part.seat.length;j++){
   const u=part.seat[j]
   if(u){out[3*j]+=u*v.x;out[3*j+1]+=u*v.y;out[3*j+2]+=u*v.z}
 }
}
