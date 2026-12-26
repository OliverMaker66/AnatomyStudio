import {OrthographicCamera,Spherical,MathUtils} from 'three'

const {lerp,clamp}=MathUtils
const reduce=matchMedia('(prefers-reduced-motion: reduce)')

// Let each workspace compose its own final shot. A separate camera travels
// between them, so OrbitControls and the motion player retain their targets.
export function createTravel(camera,controls,stage){
 const lens=new OrthographicCamera(-1,1,1,-1,camera.near,camera.far)
 const focus=controls.target.clone()
 let flight=null
 function shot(cam,center){
   const rect=stage.getBoundingClientRect()
   const angle=new Spherical().setFromVector3(cam.position.clone().sub(center))
   return {
     center:center.clone(),az:angle.theta,polar:angle.phi,
     unit:(cam.top-cam.bottom)/cam.zoom/rect.height,
     x:rect.left+rect.width/2-cam.view.offsetX,
     y:rect.top+rect.height/2-cam.view.offsetY
   }
 }
 function end(){
   flight=null
   document.body.classList.remove('travelling')
   stage.style.removeProperty('--reveal')
   stage.parentElement.style.removeProperty('--chrome')
 }
 function begin(destination){
   if(reduce.matches||!camera.view){end();return}
   stage.parentElement.style.setProperty('--chrome',0)
   const from=flight?.started?shot(lens,focus):shot(camera,controls.target)
   flight={from,elapsed:0,duration:destination==='knee'?1150:destination==='shoulder'?1040:930}
   document.body.classList.add('travelling')
   stage.style.setProperty('--reveal',0)
 }
 function advance(now){
   if(!flight)return 1
   if(flight.started)flight.elapsed+=clamp(now-flight.last,0,110)
   flight.last=now
   const u=reduce.matches?1:clamp(flight.elapsed/flight.duration,0,1)
   stage.parentElement.style.setProperty('--chrome',MathUtils.smoothstep(u,.32,.83))
   if(u===1)end()
   else stage.style.setProperty('--reveal',MathUtils.smoothstep(u,.7,1))
   return u
 }
 function compose(u){
   if(!flight)return camera
   const {from}=flight,to=shot(camera,controls.target)
   const {width,height,left,top}=stage.getBoundingClientRect()
   const t=u*u*(3-2*u),arc=Math.sin(t*Math.PI)
   const delta=to.az-from.az,turn=Math.atan2(Math.sin(delta),Math.cos(delta))
   // Ease back for clearance on close-ups. The shorter arc also works
   // across the -pi/pi seam and when both tabs show a full-body pose.
   const scale=Math.exp(lerp(Math.log(from.unit),Math.log(to.unit),t))*(1+.15*arc)
   focus.lerpVectors(from.center,to.center,t)
   lens.position.setFromSphericalCoords(4000,
     clamp(lerp(from.polar,to.polar,t)-arc*.09,.001,Math.PI-.001),
     from.az+turn*t+arc*.18*(1-Math.min(1,Math.abs(turn))))
   lens.position.add(focus)
   lens.lookAt(focus)
   lens.left=-width*scale/2;lens.right=-lens.left
   lens.top=height*scale/2;lens.bottom=-lens.top
   lens.setViewOffset(width,height,left+width/2-lerp(from.x,to.x,t),top+height/2-lerp(from.y,to.y,t),width,height)
   flight.started=true
   return lens
 }
 return {begin,advance,compose,end,get active(){return !!flight}}
}
