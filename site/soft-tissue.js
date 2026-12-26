import {solveEdges as relax} from './vendor/xpbd.js'
import {Vector3} from './vendor/three.module.min.js'
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const probe=new Vector3(),gradient=new Vector3()
function gap(f,x,y,z){
 const i=x|0,j=y|0,k=z|0
 const n=i+f.w*(j+f.d*k),m=f.w,l=m*f.d,b=f.data
 x-=i;y-=j;z-=k
 const a=(b[n]*(1-x)+b[n+1]*x)*(1-y)+(b[n+m]*(1-x)+b[n+m+1]*x)*y
 const c=(b[n+l]*(1-x)+b[n+l+1]*x)*(1-y)+(b[n+l+m]*(1-x)+b[n+l+m+1]*x)*y
 return (a*(1-z)+c*z-128)/8
}
// Millimetres in a bone's rest coordinates. Outside the narrow field
// there is no nearby occluder at the distances used for contact shading.
export function clearance(f,x,y,z){
 x=(x-f.x)/f.h;y=(y-f.y)/f.h;z=(z-f.z)/f.h
 if(x<0||y<0||z<0||x>=f.w-1||y>=f.d-1||z>=f.t-1)return 16
 return gap(f,x,y,z)
}
function exclude(f,t,inv,p,pad){
 probe.copy(p).sub(t.offset).applyQuaternion(inv)
 const x=(probe.x-f.x)/f.h,y=(probe.y-f.y)/f.h,z=(probe.z-f.z)/f.h
 if(x<1||y<1||z<1||x>=f.w-2||y>=f.d-2||z>=f.t-2)return
 const dist=gap(f,x,y,z)
 if(dist>=pad)return
 gradient.set(gap(f,x+1,y,z)-gap(f,x-1,y,z),gap(f,x,y+1,z)-gap(f,x,y-1,z),gap(f,x,y,z+1)-gap(f,x,y,z-1))
 gradient.normalize().applyQuaternion(t.q)
 p.addScaledVector(gradient,Math.min(7,pad-dist))
}
// For closed atlas surfaces, the sum of oriented tetrahedra is an
// inexpensive global volume proxy. It is not a local incompressibility law.
// Use the area-weighted vertex gradient, with bounded steps and fixed ends.
function volume6(part,x){
 const {indices:f,correction:g}=part
 g.fill(0)
 let six=0
 for(let k=0;k<f.length;k+=3){
   const i=f[k]*3,j=f[k+1]*3,l=f[k+2]*3
   const ax=x[j]-x[i],ay=x[j+1]-x[i+1],az=x[j+2]-x[i+2]
   const bx=x[l]-x[i],by=x[l+1]-x[i+1],bz=x[l+2]-x[i+2]
   const nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx
   six+=nx*x[i]+ny*(x[i+1]-1300)+nz*x[i+2]
   g[i]+=nx;g[i+1]+=ny;g[i+2]+=nz
   g[j]+=nx;g[j+1]+=ny;g[j+2]+=nz
   g[l]+=nx;g[l+1]+=ny;g[l+2]+=nz
 }
 return six
}
function recoverVolume(part,out,strength=1){
 const {w,correction:g}=part
 const lost=part.volume-volume6(part,out)
 let sum=0
 for(let i=0;i<g.length;i+=3){
   const u=w[i/3]
   if(!u||u===255)continue
   const a=Math.sqrt(g[i]*g[i]+g[i+1]*g[i+1]+g[i+2]*g[i+2])
   sum+=a
   const inv=1/Math.max(a,12)
   g[i]*=inv;g[i+1]*=inv;g[i+2]*=inv
 }
 const step=strength*clamp(.84*lost/Math.max(1,sum),-1.45,1.45)
 for(let i=0;i<g.length;i+=3){
   const u=w[i/3]
   if(!u||u===255)continue
   out[i]+=step*g[i];out[i+1]+=step*g[i+1];out[i+2]+=step*g[i+2]
 }
}

export {exclude,volume6,relax,recoverVolume}
