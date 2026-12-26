// Subdivide the posed surface, leaving the control mesh used by the solver
// and the binary pose tracks intact. Stencils depend only on connectivity.
import {BufferAttribute,BufferGeometry,Sphere,MathUtils} from './vendor/three.module.min.js'

function subdivision(index,count,strength=1){
 const neighbours=Array.from({length:count},()=>[])
 const edgeIds=new Map(),edges=[],faces=new Uint16Array(4*index.length)
 function edge(i,j,k){
   const a=Math.min(i,j),b=Math.max(i,j),key=a*count+b
   let id=edgeIds.get(key)
   if(id===undefined){
     id=edges.length
     edgeIds.set(key,id)
     edges.push([a,b,k])
     neighbours[a].push(b)
     neighbours[b].push(a)
   }else edges[id].push(k)
   return count+id
 }
 for(let i=0;i<index.length;i+=3){
   const a=index[i],b=index[i+1],c=index[i+2]
   const ab=edge(a,b,c),bc=edge(b,c,a),ca=edge(c,a,b)
   faces.set([a,ab,ca,b,bc,ab,c,ca,bc,ab,bc,ca],4*i)
 }
 const size=count+edges.length
 if(size>65535)throw Error('Shoulder display index overflow')
 const sources=[],weights=[],ends=new Uint32Array(size)
 function add(i,w){sources.push(i);weights.push(w)}
 for(const [i,ring] of neighbours.entries()){
   const n=ring.length
   const scale=n<3?0:strength*(5/8-(3/8+Math.cos(2*Math.PI/n)/4)**2)
   add(i,1-scale)
   for(const j of ring)add(j,scale/n)
   ends[i]=sources.length
 }
 for(const [i,e] of edges.entries()){
   if(e.length===4){
     const t=strength/8
     add(e[0],.5-t);add(e[1],.5-t);add(e[2],t);add(e[3],t)
   }else{
     add(e[0],.5);add(e[1],.5)
   }
   ends[count+i]=sources.length
 }
 const ids=Uint16Array.from(sources),w=Float32Array.from(weights)
 // Positions and both fibre gradients share this packed xyz path.
 function xyz(input,output){
   let j=0
   for(let i=0;i<size;i++){
     let x=0,y=0,z=0
     for(;j<ends[i];j++){
       const k=3*ids[j],a=w[j]
       x+=a*input[k];y+=a*input[k+1];z+=a*input[k+2]
     }
     output[3*i]=x;output[3*i+1]=y;output[3*i+2]=z
   }
 }
 function apply(input,output,stride){
   if(stride===3)return xyz(input,output)
   let first=0
   for(let i=0;i<size;i++){
     const end=ends[i]
     for(let c=0;c<stride;c++){
       let sum=0
       for(let j=first;j<end;j++)sum+=w[j]*input[stride*ids[j]+c]
       output[i*stride+c]=sum
     }
     first=end
   }
 }
 return {apply,faces,size}
}

// Use the atlas control indices at the lateral triceps ridge and along
// both lips of the anterior axillary fold. Positive gains soften a crest.
// Negative gains restore the clavicular lip over the sternocostal fan.
// Repeated controls carry double weight. Never feed back a previous pose.
function edgeControls(id,n){
 const out=new Float32Array(n*3)
 const edits=id==='triLat'?[
   [355,.6,326,353,356,369,370],[340,.72,317,326,356,341,357,290,353],
   [341,.63,317,340,342,357,320,370],[357,.55,342,338,341,356,340,320],
   [342,.37,338,327,320,317,357,341],[370,.32,355,369,339,354,356],
   [317,.5,300,290,305,326,320,340,342,341],[356,.38,340,326,355,339,338,370,357]
 ]:id==='chestS'?[
   [41,.96,17,16,44,52,50,31,16],[46,.68,16,26,52,45,76],
   [51,.89,47,57,85,45,75],[57,.53,51,47,42,85,84,92],
   [16,.37,41,46,12],[47,.25,51,57,26]
 ]:[
   [32,.55,14,28,43,57,57],[35,.37,18,32,57],
   [57,-.39,39,52,45],[65,-.32,52,64,62],[43,-.14,45,64,62],
   [74,-.26,69,81]
 ]
 const patch=edits.map(([i,gain,...near])=>{
   if(i>=n||near.some(j=>j>=n))throw Error('Incompatible shoulder display mesh '+id)
   return {i,gain,near}
 })
 return p=>{
   out.set(p)
   for(const {i,gain,near} of patch)for(let c=0;c<3;c++){
     let sum=0
     for(const j of near)sum+=p[3*j+c]
     out[3*i+c]+=gain*(sum/near.length-p[3*i+c])
   }
   return out
 }
}

// Area weighted normals on indexed triangles. Avoid attribute getters on
// this dense, non-interleaved mesh. The original rig keeps its own normals.
function updateNormals(g){
 const f=g.index.array,p=g.attributes.position.array,normal=g.attributes.normal,n=normal.array
 n.fill(0)
 for(let i=0;i<f.length;i+=3){
   const a=3*f[i],b=3*f[i+1],c=3*f[i+2]
   const u=p[b]-p[a],v=p[b+1]-p[a+1],w=p[b+2]-p[a+2]
   const r=p[c]-p[a],s=p[c+1]-p[a+1],t=p[c+2]-p[a+2]
   const x=v*t-w*s,y=w*r-u*t,z=u*s-v*r
   n[a]+=x;n[a+1]+=y;n[a+2]+=z
   n[b]+=x;n[b+1]+=y;n[b+2]+=z
   n[c]+=x;n[c+1]+=y;n[c+2]+=z
 }
 for(let i=0;i<n.length;i+=3){
   const x=n[i],y=n[i+1],z=n[i+2],inv=1/(Math.sqrt(x*x+y*y+z*z)||1)
   n[i]=x*inv;n[i+1]=y*inv;n[i+2]=z*inv
 }
 normal.needsUpdate=true
}

// Keep both sides on the same triangulation. The source chest has a
// different diagonal on the left, even when all controls are mirrored.
function topology({id,indices,rest}){
 // The middle and lower trapezius meet along a narrow seam.
 // Retain part of the linear edge to avoid pulling the two sheets apart.
 // Thin coracobrachialis loses thickness under two full passes.
 const strength=({middle:.48,lower:.48,coraco:.48,chestA:.9})[id]??1
 const first=subdivision(indices,rest.length/3,strength)
 const second=/^(chest[AS]|delt[MP]|triLat|triLong|coraco)$/.test(id)?subdivision(first.faces,first.size,strength):null
 return {first,second}
}

// Narrow ridges in the lateral triceps catch the key light as the arm rises.
// Filter the lighting normals over the belly, with a longer radius along
// the arm. Bind in rest space so the patch follows the fibres on both sides.
// Original vertices occupy the first slots after each subdivision pass.
function tricepsNormals(source,first,second){
 const rest=source.attributes.rest
 const rows=[],coarse=new Float32Array(3*rest.count)
 const tmp=new Float32Array(3*first.size),wide=new Float32Array(3*second.size)
 const gain=new Float32Array(second.size)
 const {smoothstep}=MathUtils
 first.apply(rest.array,tmp,3)
 second.apply(tmp,wide,3)
 for(let i=0;i<gain.length;i++){
   const y=wide[3*i+1]
   gain[i]=.82*smoothstep(y,1135,1182)*(1-smoothstep(y,1292,1328))
 }
 for(let i=0;i<rest.count;i++){
   const row=[]
   for(let j=0;j<rest.count;j++){
     const dx=(rest.getX(i)-rest.getX(j))/13
     const dy=(rest.getY(i)-rest.getY(j))/19
     const dz=(rest.getZ(i)-rest.getZ(j))/13
     const d=dx*dx+dy*dy+dz*dz
     if(d<2.5)row.push({j:3*j,w:Math.exp(-1.6*d)})
   }
   rows.push(row)
 }
 return surface=>{
   const n=surface.attributes.normal.array
   for(let i=0;i<rows.length;i++){
     let x=0,y=0,z=0
     for(const {j,w} of rows[i]){
       x+=w*n[j];y+=w*n[j+1];z+=w*n[j+2]
     }
     const inv=1/(Math.sqrt(x*x+y*y+z*z)||1)
     coarse[3*i]=x*inv;coarse[3*i+1]=y*inv;coarse[3*i+2]=z*inv
   }
   first.apply(coarse,tmp,3)
   second.apply(tmp,wide,3)
   for(let i=0;i<n.length;i+=3){
     if(!gain[i/3])continue
     // Preserve the turn into the deep surface and the tendon margins.
     const dot=n[i]*wide[i]+n[i+1]*wide[i+1]+n[i+2]*wide[i+2]
     const w=gain[i/3]*smoothstep(dot,.45,.85)
     const x=n[i]+w*(wide[i]-n[i]),y=n[i+1]+w*(wide[i+1]-n[i+1]),z=n[i+2]+w*(wide[i+2]-n[i+2])
     const inv=1/(Math.sqrt(x*x+y*y+z*z)||1)
     n[i]=x*inv;n[i+1]=y*inv;n[i+2]=z*inv
   }
 }
}

function refine(source,id,{first,second},reflect){
 const base=source.attributes.position
 const adjust=(id==='chestS'||id==='chestA'||id==='triLat')&&edgeControls(id,base.count)
 const final=second||first
 const tmp=second&&new Float32Array(first.size*4)
 const surface=new BufferGeometry()
 const faces=reflect?final.faces.slice():final.faces
 if(reflect)for(let j=0;j<faces.length;j+=3){
   const t=faces[j+1]
   faces[j+1]=faces[j+2]
   faces[j+2]=t
 }
 surface.setIndex(new BufferAttribute(faces,1))
 surface.setAttribute('normal',new BufferAttribute(new Float32Array(final.size*3),3))
 const updates=[]
 for(const [name,attr] of Object.entries(source.attributes)){
   if(name==='normal')continue
   const dim=attr.itemSize
   const out=new BufferAttribute(new attr.array.constructor(final.size*dim),dim,attr.normalized)
   surface.setAttribute(name,out)
   let version=-1
   updates.push(()=>{
     if(version===attr.version)return
     version=attr.version
     first.apply(adjust&&attr===base?adjust(attr.array):attr.array,tmp||out.array,dim)
     if(second)second.apply(tmp,out.array,dim)
     out.needsUpdate=true
   })
 }
 const soften=id==='triLat'&&tricepsNormals(source,first,second)
 let pose=-1
 return ()=>{
   for(const update of updates)update()
   if(pose!==base.version){
     pose=base.version
     updateNormals(surface)
     if(soften)soften(surface)
     // Convex subdivision stays inside the original bounds. Only the
     // corrective extension of the clavicular lip can exceed them.
     if(id==='chestA'){
       surface.computeBoundingBox()
       surface.boundingBox.getBoundingSphere(surface.boundingSphere??=new Sphere())
     }else{
       surface.boundingBox=source.boundingBox
       surface.boundingSphere=source.boundingSphere
     }
   }
   return surface
 }
}

// Rendering, label occlusion and pointer hits use the same triangles.
// Restore the original geometry before the next animation or atlas update.
export function shoulderDisplay(rows){
 const meshes=rows.flatMap(({part,pair})=>{
   let shared
   return [pair.right,pair.left].map(obj=>{
     const source=obj.geometry
     let update
     return {obj,source,show(){
       shared??=topology(part)
       update??=refine(source,part.id,shared,obj===pair.left)
       obj.geometry=update()
     }}
   })
 })
 return draw=>{
   try{
     for(const mesh of meshes)if(mesh.obj.visible)mesh.show()
     return draw()
   }finally{
     for(const {obj,source} of meshes)obj.geometry=source
   }
 }
}
