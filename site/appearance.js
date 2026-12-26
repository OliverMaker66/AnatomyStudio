import {Vector3,FrontSide,DoubleSide} from './vendor/three.module.min.js'

export const styleNames={real:'写实',sketch:'素描',line:'扁平'}

// Display-space swatches. Group anatomical subdivisions and both sides
// together so a muscle keeps its identity through every joint pose.
const coral=0xfa948e,mint=0xc1f7be,peach=0xffcbb3,blue=0xaedfff,
      cyan=0xc4f6fa,rose=0xeeb2da,violet=0xaaa3f4,indigo=0x839feb,ivory=0xfff8d6
const regions=[
  [/trapezius|rectus abdominis|sartorius|brachioradialis|sternocleidomastoid/i,coral],
  [/deltoid|abdominal oblique|temporalis|biceps femoris|fibularis|tensor fasciae/i,mint],
  [/pectoralis|infraspinatus|semimembranosus|semitendinosus|tibialis|masseter|adductor/i,peach],
  [/latissimus|gastrocnemius|iliotibial|subscapularis/i,rose],
  [/gluteus maximus|coracobrachialis|pectineus|extensor carpi|gluteus minimus/i,violet],
  [/serratus|triceps brachii|soleus|gluteus medius|digitorum/i,cyan],
  [/biceps brachii|rectus femoris|vastus|pronator/i,blue],
  [/teres|brachialis|gracilis|scalenus|extensor|rhomboid/i,indigo],
  [/tendon|tendinous|aponeurosis|calcaneal/i,ivory]
]
function pigment(name,mus,y0){
  if(!mus){
    if(/scapula|patella/i.test(name))return 0xf6926f
    if(/humerus|tibia|fibula/i.test(name))return 0x81cbd0
    if(/clavicle|femur/i.test(name))return 0xf5ce83
    if(/radius|sacrum|sternum/i.test(name))return blue
    if(/ulna|hip bone/i.test(name))return mint
    return ivory
  }
  if(y0>1460&&!/temporalis muscle|masseter|sternocleidomastoid/i.test(name))return ivory
  const match=regions.find(([test])=>test.test(name))
  if(match)return match[1]
  let id=0
  for(const ch of name.replace(/\.[lr]$/,''))id=(id*31+ch.charCodeAt(0))>>>0
  return [mint,peach,blue,rose,indigo,cyan,violet,coral][id%8]
}

export function swatch(name,mus,y0){
  const rgb=pigment(name,mus,y0)
  return new Vector3(rgb>>16,(rgb>>8)&255,rgb&255).multiplyScalar(1/255)
}

export function surfaceMode(o,style,colour,ghost){
  const m=o.material,u=m.uniforms
  u.style.value=style==='line'?2:style==='sketch'?1:0
  u.colour.value=colour?1:0
  const see=!!(o.userData.mus&&ghost)
  if(m.transparent!==see){
    m.transparent=see
    m.depthWrite=!see
    m.side=see?FrontSide:DoubleSide
    m.needsUpdate=true
  }
  u.opacity.value=see?.30:1
}
