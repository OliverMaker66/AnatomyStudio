import * as T from './vendor/three.module.min.js'
import {padTop} from './seated.js'

// Low-profile exam stool. All dimensions are in the atlas' millimetres.
// It is a visual support, separate from the selectable anatomy.
export function createStool(){
 const g=new T.Group()
 g.name='坐姿支撑'
 g.visible=false
 const light=new T.HemisphereLight(0xfffdf8,0xf4eee6,1.55)
 const key=new T.DirectionalLight(0xfffcf2,1.7)
 key.position.set(-400,800,410)
 g.add(light,key)
 function add(geometry,color,x,y,z){
   const obj=new T.Mesh(geometry,new T.MeshStandardMaterial({color,roughness:.85}))
   // Match the display-space atlas in the offscreen illustration pass.
   obj.material.onBeforeCompile=shader=>{
     shader.fragmentShader=shader.fragmentShader.replace('#include <colorspace_fragment>',
       'gl_FragColor = sRGBTransferOETF(gl_FragColor);')
   }
   obj.position.set(x,y,z)
   obj.raycast=()=>{}
   g.add(obj)
   return obj
 }
 function padded(width,height,depth,r,nx=30,nz=26){
   const geometry=new T.BoxGeometry(width,height,depth,nx,8,nz)
   const pos=geometry.attributes.position,n=geometry.attributes.normal
   const cap=new T.Vector3(width/2-r,height/2-r,depth/2-r),min=cap.clone().negate()
   const p=new T.Vector3(),inner=new T.Vector3()
   for(let i=0;i<pos.count;i++){
     p.fromBufferAttribute(pos,i)
     inner.copy(p).clamp(min,cap)
     p.sub(inner).normalize()
     n.setXYZ(i,p.x,p.y,p.z)
     p.multiplyScalar(r).add(inner)
     pos.setXYZ(i,p.x,p.y,p.z)
   }
   return geometry
 }
 // Lowest plantar surface of the registered atlas at 90° knee flexion
 // and zero trim, in world mm. Keep the cushion at its calibrated hip height.
 const floor=386.656,capHeight=13,z=-26
 const pad=add(cushion(padded(364,41,322,18,40,52),z),0x99b4b1,0,padTop-20.5,z)
 g.support=(side,e)=>{
   pad.morphTargetInfluences[0]=(side==='l'?90:e)/120
   pad.morphTargetInfluences[1]=(side==='r'?90:e)/120
 }
 g.support('both',90)
 add(padded(348,13,310,6),0x7d9998,0,732,z)
 add(padded(327,21,294,9),0xaaa59b,0,716,z)
 for(const x of [-1,1])for(const end of [-1,1]){
   const foot=new T.Vector3(x*161,floor+3.5,z+end*144)
   const top=new T.Vector3(x*134,714,z+end*113)
   const leg=add(new T.CylinderGeometry(15,10,foot.distanceTo(top),20),0xb5b0a7,...foot.clone().lerp(top,.5).toArray())
   leg.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),top.sub(foot).normalize())
   add(new T.CylinderGeometry(10.8,11,capHeight,20),0x7c8581,foot.x,floor+capHeight/2,foot.z)
 }
 return g
}

// The ischial contact stays at padTop. Forward of it the pad recovers
// under the thighs, with independent compression on the two sides.
// Heights are fitted to the seated hamstring envelope in atlas mm.
function cushion(g,zOffset){
 const {smoothstep:s}=T.MathUtils
 const {position,normal}=g.attributes
 const n=new T.Vector3()
 function lift(x,y,z,load){
   const under=s(Math.abs(x),8,46)*(1-s(Math.abs(x),100,146))
   const contact=7.1+(1-load)*(2.3+1.55*s(z,74,120))
   return s(y,-20.5,20.5)*s(z,30,76)*(13.4+(contact-13.4)*under)
 }
 // Transform the rounded surface and its normal together, including the
 // front roll. Morph deltas at the centreline and the rigid base are zero.
 const positions=[position,position.clone(),position.clone()]
 const normals=[normal,normal.clone(),normal.clone()]
 for(let i=0;i<position.count;i++){
   const {x,y,z:local}=n.fromBufferAttribute(position,i),z=local+zOffset
   const {x:a,y:b,z:c}=n.fromBufferAttribute(normal,i)
   for(let k=0;k<3;k++){
     const load=(k===1&&x<0)||(k===2&&x>0)?1:0
     const dx=lift(x+.5,y,z,load)-lift(x-.5,y,z,load)
     const dy=lift(x,y+.5,z,load)-lift(x,y-.5,z,load)
     const dz=lift(x,y,z+.5,load)-lift(x,y,z-.5,load)
     const v=b/(1+dy)
     n.set(a-v*dx,v,c-v*dz).normalize()
     positions[k].setXYZ(i,x,y+lift(x,y,z,load),local)
     normals[k].setXYZ(i,n.x,n.y,n.z)
   }
 }
 g.morphAttributes.position=positions.slice(1)
 g.morphAttributes.normal=normals.slice(1)
 return g
}
