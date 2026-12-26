// Atlas coordinates in millimetres. On the broad part of the back the
// posterior direction is -Z. A depth test in this anatomical frame sees
// intersections inside long triangles, independent of the orbit camera.
function grid(x,y,w,h){
 return {x,y,w,h,depth:new Float32Array(w*h).fill(Infinity)}
}
function scan(map,v,faces,side,visit){
 const {x,y,w,h,depth}=map
 for(let k=0;k<faces.length;k+=3){
   const a=3*faces[k],b=3*faces[k+1],c=3*faces[k+2]
   const u=v[a]-x,t=v[a+1]-y
   const i0=Math.ceil(Math.max(0,Math.min(u,v[b]-x,v[c]-x)))
   const i1=Math.min(w-1,Math.max(u,v[b]-x,v[c]-x))
   const j0=Math.ceil(Math.max(0,Math.min(t,v[b+1]-y,v[c+1]-y)))
   const j1=Math.min(h-1,Math.max(t,v[b+1]-y,v[c+1]-y))
   if(i1<i0||j1<j0)continue
   const bx=v[b]-v[a],by=v[b+1]-v[a+1],cx=v[c]-v[a],cy=v[c+1]-v[a+1]
   const det=bx*cy-cx*by
   if(!det||side*det<0)continue
   for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
     const B=((i-u)*cy-(j-t)*cx)/det,C=((j-t)*bx-(i-u)*by)/det,A=1-B-C
     if(A<0||B<0||C<0)continue
     const d=A*v[a+2]+B*v[b+2]+C*v[c+2],idx=j*w+i
     if(visit)visit(a/3,b/3,c/3,A,B,C,d-depth[idx],idx)
     else if(d<depth[idx])depth[idx]=d
   }
 }
}
// Static posterior inferior serratus. Include its thin slips as actual
// triangles, not as an enlarged rib cage.
export function backSupport(vertices,faces){
 const map=grid(-156,1000,160,252)
 scan(map,vertices,faces,0)
 return map
}

// Both faces of the latissimus must slide as one. A field of posterior
// displacement over the torso distributes contact through its thickness.
function slide(part,out,map){
 const {w:width,h,depth,x,y}=map
 const lift=map.lift??=new Float32Array(depth.length)
 lift.fill(0)
 scan(map,out,part.indices,1,(a,b,c,A,B,C,gap,i)=>{
   if(gap>-.78)lift[i]=Math.max(lift[i],Math.min(10,gap+.78))
 })
 const slope=.085
 for(let j=0;j<h;j++){
   const k=j*width
   for(let i=k+1;i<k+width;i++)lift[i]=Math.max(lift[i],lift[i-1]-slope)
   for(let i=k+width-2;i>=k;i--)lift[i]=Math.max(lift[i],lift[i+1]-slope)
 }
 for(let i=width;i<lift.length;i++)lift[i]=Math.max(lift[i],lift[i-width]-slope)
 for(let i=lift.length-width-1;i>=0;i--)lift[i]=Math.max(lift[i],lift[i+width]-slope)
 for(let j=0;j<part.w.length;j++){
   if(!part.w[j]||part.w[j]===255)continue
   const i=3*j,u=out[i]-x,v=out[i+1]-y
   if(u<0||v<0||u>=width-1||v>=h-1)continue
   const r=u|0,s=v|0,k=s*width+r,U=u-r,V=v-s
   const d=(lift[k]*(1-U)+lift[k+1]*U)*(1-V)+(lift[k+width]*(1-U)+lift[k+width+1]*U)*V
   const taper=Math.min(1,u/25,(width-u)/10,Math.max(0,(v-63)/41),(h-v)/28)
   out[i+2]-=d*taper
 }
}
function outerSurface(part){
 const {indices:f,rest:v,w}=part
 const area=new Float32Array(w.length)
 for(let k=0;k<f.length;k+=3){
   const i=f[k]*3,j=f[k+1]*3,l=f[k+2]*3
   const z=(v[j]-v[i])*(v[l+1]-v[i+1])-(v[j+1]-v[i+1])*(v[l]-v[i])
   area[i/3]+=z;area[j/3]+=z;area[l/3]+=z
 }
 return Uint8Array.from(area,(n,i)=>n<0&&w[i]&&w[i]!==255?1:0)
}
export function separateBack(part,out,rig){
 if(part.id==='lat'){
   if(rig.posterior)slide(part,out,rig.posterior)
   return
 }
 unfoldBack(part,out)
}
// In the offline pass, inspect the medial latissimus separately from
// thoracic support. Avoid transferring corrections between closed slips.
export function unfoldBack(part,out){
 const lat=part.id==='lat'
 const map=part.backGrid??=(lat?grid(-89,1116,74,60):grid(-119,1118,113,225))
 const mobile=part.exterior??=outerSurface(part)
 const {w,indices,edges,lengths,den:lift,target:tmp}=part
 function liftFace(a,b,c,A,B,C,overlap){
   const d=overlap+(lat ? .18 : .55)
   if(d<=0)return
   A*=mobile[a];B*=mobile[b];C*=mobile[c]
   const s=d/Math.max(.25,A*A+B*B+C*C)
   lift[a]=Math.max(lift[a],s*A)
   lift[b]=Math.max(lift[b],s*B)
   lift[c]=Math.max(lift[c],s*C)
 }
 map.depth.fill(Infinity)
 scan(map,out,indices,1)
 for(let pass=0;pass<(lat?2:3);pass++){
   lift.fill(0)
   scan(map,out,indices,-1,liftFace)
   for(let step=0;step<(lat?1:2);step++){
     tmp.set(lift)
     for(let k=0;k<part.meshEdges;k++){
       const a=edges[k*2]/3,b=edges[k*2+1]/3,drop=lengths[k]*.17
       tmp[a]=Math.max(tmp[a],lift[b]-drop)
       tmp[b]=Math.max(tmp[b],lift[a]-drop)
     }
     for(let i=0;i<w.length;i++)if(mobile[i])lift[i]=tmp[i]
   }
   for(let j=0;j<w.length;j++)if(lift[j])out[j*3+2]-=Math.min(lat?1.55:3,lift[j])*.86
 }
}
