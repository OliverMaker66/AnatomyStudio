// The independent sheet grid is the reference for the coupled replay.
// Visibility never participates in the physical solve.
import {Mesh,ShaderMaterial,BufferGeometry,BufferAttribute,DoubleSide,FrontSide,Sphere} from './vendor/three.module.min.js'

export const layerCatalog={
 capsule:['cover','膝关节囊','Knee joint capsule',null,null,'纤维囊外层 · 沿股骨、胫骨关节缘和髌骨周缘附着'],
 lata:['cover','阔筋膜（膝周）','Fascia lata (knee)',null,null,'大腿深筋膜的远端 · 向下延续为小腿筋膜'],
 crural:['cover','小腿筋膜（膝周）','Crural fascia (knee)',null,null,'小腿深筋膜的近端 · 与阔筋膜在膝周延续'],
 popliteal:['cover','腘筋膜','Popliteal fascia',null,null,'覆盖腘窝的深筋膜 · 位于膝关节囊后方']
}
const ids=Object.keys(layerCatalog)
const center=[-77,449,-31]
const vertexShader=`
attribute vec3 rest;
varying vec3 p,n;
void main(){
 p=rest;
 n=normalMatrix*normal;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
const fragmentShader=`
float fiber(vec2 q){
 vec2 f=fract(q),v=floor(q);
 f=f*f*(3.-2.*f);
 vec4 seeds=dot(v,vec2(19.13,53.71))+vec4(0.,19.13,53.71,72.84);
 vec4 grain=fract(2316.21*sin(seeds));
 return mix(mix(grain.x,grain.y,f.x),mix(grain.z,grain.w,f.x),f.y)-.5;
}
uniform float opacity,style,colour,isolated,fascia;
varying vec3 p,n;
void main(){
 vec3 N=normalize(n);
 if(!gl_FrontFacing)N=-N;
 float light=smoothstep(-.56,1.,dot(N,normalize(vec3(-.46,.93,.66))));
 float view=clamp(N.z,0.,1.);
 float spec=pow(max(0.,dot(N,normalize(vec3(-.46,.93,1.66)))),24.);
 // Two oblique families of collagen fibres stay fixed in material space.
 vec3 q=vec3(abs(p.x)-77.,p.y-449.,p.z+31.);
 float u=atan(q.x,q.z)*38.;
 vec2 a=mat2(.85,.527,-.527,.85)*vec2(u,q.y);
 vec2 b=mat2(.68,-.733,.733,.68)*vec2(u,q.y);
 a.x+=1.65*fiber(a/17.);
 float line=(fiber(a*vec2(1.2,.06))+.47*fiber(b*vec2(1.45,.088)))*(1.-smoothstep(.58,1.95,fwidth(a.x)));
 float thread=fiber(a*vec2(.37,.036))+.65*fiber(b*vec2(.23,.051));
 float shade=.59+.31*light+.085*view+.06*spec+.137*line+.078*thread;
 vec3 base=mix(vec3(.89,.805,.704),vec3(.977,.943,.856),fascia);
 if(colour>.5)base=mix(base,mix(vec3(.60,.78,.80),vec3(.85,.85,.97),fascia),.62);
 if(style>1.5)shade=.98;
 else if(style>.5)shade+=.03*thread-.075*(1.-view);
 float fade=1.;
 if(fascia>.5&&isolated<.5){
   fade=smoothstep(354.,401.,p.y)*(1.-smoothstep(495.,546.,p.y));
   fade*=clamp(.91+.38*thread+.45*line,.38,1.)*smoothstep(.06,.47,view);
 }
 gl_FragColor=vec4(base*shade,opacity*fade);
}`

function create(id,side){
 const uniforms={}
 for(const name of ['opacity','style','colour','isolated','fascia'])uniforms[name]={value:0}
 uniforms.fascia.value=+(id!=='capsule')
 const mesh=new Mesh(new BufferGeometry(),new ShaderMaterial({vertexShader,fragmentShader,uniforms,side:DoubleSide}))
 mesh.name=layerCatalog[id][2]+'.'+side
 mesh.userData={joint:'knee',part:id,partName:layerCatalog[id][1],mus:1,kneeLayer:true}
 mesh.visible=false
 return mesh
}
function parse(buffer){
 const invalid=()=>{throw Error('Incompatible knee layers')}
 if(buffer.byteLength<56)invalid()
 const header=new Uint32Array(buffer,0,14)
 const [magic,step,rows,columns,count,scale]=header
 if(magic!==0x314d4e4b||step!==3||rows!==41||columns!==3||!count||scale!==128)invalid()
 const sizes=ids.map((_,i)=>[header[6+2*i],header[7+2*i]])
 if(sizes.some(([n,m])=>!n||!m)||sizes.reduce((s,[n])=>s+n,0)!==count)invalid()
 const stride=3*count
 const end=56+4*stride+sizes.reduce((s,[,m])=>s+6*m,0)
 if(end+2*stride*rows*columns!==buffer.byteLength)invalid()
 const data=new Int16Array(buffer,end)
 let at=0,offset=56+stride*4
 const slices=sizes.map(([n,m])=>{
   const index=new Uint16Array(buffer,offset,m*3)
   if(index.some(i=>i>=n))invalid()
   const slice={index,rest:new Float32Array(buffer,56+at*4,n*3),at}
   offset+=6*m;at+=3*n
   return slice
 })
 function sample({e,trim=0},dst){
   const h=Math.min(120,Math.max(0,e))/step,r=1+Math.min(5,Math.max(-5,trim))/5
   const i=Math.min(rows-2,Math.floor(h)),j=Math.min(1,Math.floor(r)),s=h-i,t=r-j
   const a=(columns*i+j)*stride,b=a+stride,c=a+columns*stride,d=c+stride
   for(let k=0;k<stride;k++)dst[k]=center[k%3]+((1-s)*((1-t)*data[a+k]+t*data[b+k])+s*((1-t)*data[c+k]+t*data[d+k]))/scale
 }
 return {sample,slices,points:new Float32Array(stride)}
}

export function createKneeLayers(){
 const sides=Object.fromEntries(['r','l'].map(s=>[s,ids.map(id=>create(id,s))]))
 const meshes=[...sides.r,...sides.l]
 const shown={capsule:true,fascia:true}
 let clip
 function load(buffer){
   const next=parse(buffer)
   for(const [side,objects] of Object.entries(sides))objects.forEach(({geometry:g},i)=>{
     const {index,rest}=next.slices[i]
     const f=index.slice(),x=rest.slice()
     if(side==='l'){
       for(let j=0;j<x.length;j+=3)x[j]*=-1
       for(let j=0;j<f.length;j+=3)[f[j],f[j+1]]=[f[j+1],f[j]]
     }
     g.setAttribute('rest',new BufferAttribute(x,3))
     g.setAttribute('position',new BufferAttribute(x.slice(),3))
     g.setIndex(new BufferAttribute(f,1))
   })
   clip=next
 }
 function update(side,input,frame,equilibrium){
   if(!clip)return
   const {sample,slices,points}=clip
   sample(input,points)
   equilibrium?.sheets(input,points)
   sides[side].forEach((o,i)=>{
     const g=o.geometry,pos=g.attributes.position,x=pos.array
     x.set(points.subarray(slices[i].at,slices[i].at+x.length))
     o.quaternion.copy(frame.q);o.position.copy(frame.offset)
     if(side==='l'){
       o.position.x*=-1;o.quaternion.y*=-1;o.quaternion.z*=-1
       for(let k=0;k<x.length;k+=3)x[k]*=-1
     }
     pos.needsUpdate=true
     g.computeVertexNormals();g.computeBoundingBox()
     g.boundingBox.getBoundingSphere(g.boundingSphere??=new Sphere())
   })
 }
 function display(joint,mode,layer,focus,colour,side,style){
   for(const o of meshes){
     const id=o.userData.part,m=o.material,u=m.uniforms,fascia=id!=='capsule'
     const solo=focus===id
     o.visible=!!clip&&joint==='knee'&&mode!=='bone'&&(mode!=='split'||o.name.endsWith('.r'))&&
       (focus?solo&&(side==='both'||o.name.endsWith('.'+side)):layer==='all'&&shown[fascia?'fascia':'capsule'])
     u.isolated.value=+solo
     u.style.value=style==='line'?2:style==='sketch'?1:0
     u.colour.value=+!!colour
     u.opacity.value=mode==='ghost'?(fascia?.09:.25):fascia&&!solo?.23:1
     m.transparent=u.opacity.value<1
     m.depthWrite=!m.transparent
     const next=fascia&&!solo?FrontSide:DoubleSide
     if(next!==m.side){m.side=next;m.needsUpdate=true}
     o.renderOrder=fascia?2:0
   }
 }
 function hide(){for(const m of meshes)m.visible=false}
 function release(){
   clip=null
   for(const o of meshes){
     o.geometry.dispose()
     o.geometry=new BufferGeometry()
   }
 }
 return {meshes,shown,load,update,display,hide,release}
}
