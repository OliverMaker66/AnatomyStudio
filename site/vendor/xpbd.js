// JavaScript adaptation of XPBD::solve_DistanceConstraint in
// InteractiveComputerGraphics/PositionBasedDynamics, PositionBasedDynamics/XPBD.cpp
// (blob 1efa560e6caf7e44d2140e9dd6c5717b78b1bf0f).
// Copyright (c) 2015-present, PositionBasedDynamics contributors.
// MIT, see PositionBasedDynamics-LICENSE.txt.
// Here the two ends can be fixed. Use independent unilateral strain limits
// instead of an equality spring. A scrub is a fresh quasi-static solve.
// alpha is compliance / dt^2 in solver units, not a measured material value.
export function solveEdges(part,points,iteration,limit=false){
 const {edges,lengths,w}=part
 const lambda=part.lambda??=new Float32Array(lengths.length)
 if(!iteration)lambda.fill(0)
 // Alternate sweep direction to limit ordering bias in Gauss-Seidel.
 const step=(iteration&1)?-1:1
 const alpha=limit ? .08 : (part.kind==='band' ? .12 : .32)
 for(let k=step>0?0:lengths.length-1;k>=0&&k<lengths.length;k+=step){
   const i=edges[2*k],j=edges[2*k+1]
   const a=w[i/3],b=w[j/3]
   const wi=a>0&&a<255?1:0,wj=b>0&&b<255?1:0
   if(!wi&&!wj)continue
   const x=points[i]-points[j],y=points[i+1]-points[j+1],z=points[i+2]-points[j+2]
   const d=Math.sqrt(x*x+y*y+z*z)
   const l=lengths[k],min=limit?0:.88*l,max=limit?Math.max(1.6*l,3):1.14*l
   if(d<1e-6){lambda[k]=0;continue}
   const prev=lambda[k]
   if(!prev&&d>=min&&d<=max)continue
   const bound=d>max?max:d<min?min:prev<0?max:min
   const next=prev-(d-bound+alpha*prev)/(wi+wj+alpha)
   const applied=bound===max?Math.min(next,0):Math.max(next,0)
   lambda[k]=applied
   const s=(applied-prev)/d
   const dx=s*x,dy=s*y,dz=s*z
   if(wi){points[i]+=dx;points[i+1]+=dy;points[i+2]+=dz}
   if(wj){points[j]-=dx;points[j+1]-=dy;points[j+2]-=dz}
 }
}
// A second, less permissive guard for regions where collision projection
// overwhelms the tissue constraints. Restart the multipliers for this solve.
export function limitStretch(part,points,pass){
 solveEdges(part,points,pass,true)
}
