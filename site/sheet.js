import {Vector3,Quaternion} from './vendor/three.module.min.js'
// Couple adjacent layers in material space. Edge constraints alone do
// not see the opposite face of a thin muscle. Neighbourhoods are fixed in
// the registered rest geometry and have no dependence on playback order.
export function neighbours(part,radius){
 const {rest:x,w}=part,links=[],strength=[],den=new Float32Array(w.length)
 const max2=radius*radius
 for(let i=0;i<w.length;i++){
   const a=i*3
   for(let j=i+1;j<w.length;j++){
     // A link with both vertices pinned cannot move either wall.
     if((w[i]===0||w[i]===255)&&(w[j]===0||w[j]===255))continue
     const b=j*3
     const dy=x[a+1]-x[b+1]
     if(Math.abs(dy)>radius)continue
     const sq=dy*dy+(x[a]-x[b])**2+(x[a+2]-x[b+2])**2
     if(sq>max2||sq<.001)continue
     const coeff=(1-sq/max2)**2/Math.max(4,sq)
     links.push(a,b)
     strength.push(coeff)
     den[i]+=coeff
     den[j]+=coeff
   }
 }
 return {frames:Array.from({length:511},()=>new Quaternion()),target:new Float32Array(3*strength.length),links:new Uint16Array(links),strength:new Float32Array(strength),den}
}

// Transport the rest frame using the adjacent attachments. Interpolated
// rotation keeps fibres oriented with the blade as it rotates on the ribs.
export function orientSheet(part,a,b,blend){
 const {rest:x,w,sheet:{links,target,frames}}=part
 const v=new Vector3(),identity=new Quaternion()
 for(let i=0;i<frames.length;i++){
   frames[i].slerpQuaternions(a.q,b.q,i/510)
   if(blend<1)frames[i].slerp(identity,1-blend)
 }
 for(let k=0;k<links.length;k+=2){
   const i=links[k],j=links[k+1]
   const q=frames[w[i/3]+w[j/3]]
   v.set(x[j]-x[i],x[j+1]-x[i+1],x[j+2]-x[i+2]).applyQuaternion(q).toArray(target,3*k/2)
 }
}

// Laplacian regularization in the transported frame. Endpoints
// serve as boundary conditions, and are never modified by the projection.
export function matchSheet(part,out,factor){
 const {w,correction:c,sheet:{links,strength,den,target}}=part
 c.fill(0)
 for(let k=0;k<strength.length;k++){
   const a=links[k*2],b=links[k*2+1],weight=strength[k]
   for(let j=0;j<3;j++){
     const d=(out[b+j]-out[a+j]-target[3*k+j])*weight
     c[a+j]+=d;c[b+j]-=d
   }
 }
 for(let i=0;i<w.length;i++){
   if(!den[i]||!w[i]||w[i]===255)continue
   const a=i*3,t=factor/den[i]
   out[a]+=t*c[a];out[a+1]+=t*c[a+1];out[a+2]+=t*c[a+2]
 }
}
