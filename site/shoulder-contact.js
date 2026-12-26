import {samples,field} from './assets/shoulder-contact.js'
import {Vector3} from './vendor/three.module.min.js'

// Signed distance in mm in the humeral head frame. The neighbouring field
// samples also give a continuous, smoothed contact normal.
function distance(x,y,z){
  if(x<=0||y<=0||z<=0||x>=48||y>=48||z>=48)return 8
  const i=x|0,j=y|0,k=z|0,n=i+49*j+2401*k
  x-=i;y-=j;z-=k
  const a=field[n]*(1-x)+field[n+1]*x
  const b=field[n+49]*(1-x)+field[n+50]*x
  const c=field[n+2401]*(1-x)+field[n+2402]*x
  const d=field[n+2450]*(1-x)+field[n+2451]*x
  return (((1-y)*a+y*b)*(1-z)+((1-y)*c+y*d)*z-128)/16
}

// Resolve contacts by a small translation only. A bounded correction avoids
// pulling the head arbitrarily far from the glenoid in extreme free poses.
export function headGlide(sq,hq){
  const relative=hq.clone().invert().multiply(sq)
  const pt=new Vector3(),normal=new Vector3(),shift=new Vector3(),delta=new Vector3()
  const local=new Float32Array(samples.length)
  for(let j=0;j<samples.length;j+=3){
    pt.fromArray(samples,j).applyQuaternion(relative).multiplyScalar(1/1.5).addScalar(24).toArray(local,j)
  }
  for(let pass=0;pass<6;pass++){
    delta.set(0,0,0)
    let weights=0,peak=0
    for(let j=0;j<local.length;j+=3){
      const x=local[j]-shift.x/1.5,y=local[j+1]-shift.y/1.5,z=local[j+2]-shift.z/1.5
      const depth=.6-distance(x,y,z)
      if(depth<=0)continue
      normal.set(distance(x-1,y,z)-distance(x+1,y,z),
                 distance(x,y-1,z)-distance(x,y+1,z),
                 distance(x,y,z-1)-distance(x,y,z+1)).normalize()
      const weight=depth**3
      delta.addScaledVector(normal,weight)
      weights+=weight
      peak=Math.max(peak,depth)
    }
    if(peak<.035)break
    shift.addScaledVector(delta,peak/weights).clampLength(0,4.5)
  }
  return shift.applyQuaternion(hq)
}
