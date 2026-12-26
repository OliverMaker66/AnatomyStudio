// Material charts in the registered atlas frame (mm). X is lateral on
// either side, Y superior, Z anterior. The first two coordinates label a
// strand, the third measures travel along it. They are never recomputed
// from the posed bounding box or camera. These are surface illustrations.
import {Vector3,MathUtils,BufferAttribute} from './vendor/three.module.min.js'
const {smoothstep,clamp}=MathUtils
const {atan2,hypot}=Math

// A family of rays softened at the insertion so the last few millimetres
// do not collapse to a singularity. "across" and "along" are in the local
// plane of the sheet, not necessarily the coronal plane of the body.
function fan(across,along,scale){
  // Project after interpolation in the fragment shader. Interpolating
  // precomputed polar angles would kink lines at every triangle edge.
  return [across,along,scale,4]
}
function sheet(u,s){return [u,0,s]}
const wrap=(x,z)=>130*atan2(z,x) // increasing towards the front of the ribs

function chart(name){
  if(/Clavicular head of pectoralis major/.test(name))
    return (x,y,z)=>sheet((y-1400+.38*(x-65)+.0019*(x-65)**2)*.85,x-.38*z)
  if(/Sternocostal head of pectoralis major/.test(name))
    return (x,y,z)=>fan(y-1335,217-x+.18*z,141)
  if(/Abdominal part of pectoralis major/.test(name))
    return (x,y,z)=>fan(x-197-.10*z,1373-y,115)
  if(/Pectoralis minor/.test(name))return (x,y,z)=>fan(x-128-.24*z,1415-y,104)
  if(/Latissimus/.test(name))
    // Unroll the chest wall before converging toward the axilla. A planar
    // projection doubles back where the sheet rounds the lateral ribs.
    return (x,y,z)=>fan(16-wrap(x,z-7),1376-y,224)
  // "Ascending" is the upper sheet in this atlas. Follow its turn
  // around the neck toward the lateral clavicle. Measuring from the midline
  // keeps the turn gradual across the base of the neck.
  if(/Ascending part of trapezius/.test(name))
    return (x,y,z)=>{
      const h=y-1440
      return sheet((x+13+.21*(z+60))*(h+59)/112,y-.66*x)
    }
  if(/Transverse part of trapezius/.test(name))
    return (x,y)=>fan(y-1411,231-x,161)
  if(/Descending part of trapezius/.test(name))
    return (x,y)=>fan(x-96,1430-y,139)
  if(/Rhomboid/.test(name))return (x,y)=>sheet(.75*x+.69*y,x-y)
  if(/Serratus anterior/.test(name))
    return (x,y,z)=>sheet(y+.35*wrap(x,z)*(1-smoothstep(y,1240,1415)),wrap(x,z))
  if(/Serratus posterior/.test(name))
    return (x,y)=>sheet(y+(/inferior/.test(name)?-.48:.55)*x,x)
  if(/intercostals/.test(name)){
    const side=name.startsWith('External')?1:-1
    return (x,y,z)=>sheet(.72*(y+side*wrap(x,z)),y)
  }
  if(/External abdominal oblique/.test(name))
    return (x,y,z)=>sheet(.74*(wrap(x,z)+.8*(y-1100))-.0006*(y-1100)**2,y)
  if(/Internal abdominal oblique/.test(name))
    return (x,y,z)=>sheet(.74*(wrap(x,z)-.88*(y-1000)),y)
  if(/Transversus abdominis/.test(name))
    return (x,y,z)=>sheet(y+.0015*(x-90)**2,wrap(x,z))
  if(/Rectus abdominis/.test(name))
    return (x,y,z)=>sheet(x/(.77+.23*smoothstep(y,850,1150)),y)
  if(/Diaphragm/.test(name))
    return (x,y,z)=>fan(x-45,1300-y+.4*Math.abs(z),110)
  if(/Clavicular part of deltoid/.test(name))
    return (x,y,z)=>fan(x-222-.42*(z+8),y-1244,107)
  if(/Scapular spinal part of deltoid/.test(name))
    return (x,y,z)=>{
      // Turn from the spinal border onto the back of the arm. Keep a
      // finite fan width above the insertion, even when the arm is down.
      const u=.73*(x-216)+.48*(z+35)+.54*(y-1260)
      return fan(u,130+.83*(y-1260)-.24*(z+35),192)
    }
  if(/Acromial part of deltoid/.test(name))
    return (x,y,z)=>{
      // The proximal sheet rides over the cap. Use arc travel there
      // instead of letting longitudinal distance stall at its summit.
      const cap=smoothstep(y,1350,1415)
      const s=y-1340+.34*cap*(220-x)
      const u=z+25+cap*(2+.23*(x-211))
      return [u/(.66+.34*smoothstep(y,1260,1360)),.014*(x-220),s]
    }
  if(/Infraspinatus|Subscapularis/.test(name))
    return (x,y,z)=>fan(y-1371,205-x-.24*(z+30),102)
  if(/Supraspinatus/.test(name))return (x,y)=>sheet(y+.09*x,x)
  if(/Teres (minor|major)/.test(name))
    return (x,y,z)=>sheet(.77*y-.41*x-.40*z,x+z)
  if(/Gluteus maximus/.test(name))
    return (x,y,z)=>sheet(.79*y+.51*x+.26*z,x+.45*z)
  if(/Gluteus (minimus|medius)/.test(name))
    return (x,y,z)=>fan(z+21+.32*(x-114),y-803,111)
  if(/Iliacus/.test(name))return (x,y,z)=>fan(x-73+.29*z,y-745,131)
  if(/Vastus medialis/.test(name))
    return (x,y,z)=>{
      // More oblique distally, approaching the medial patellar edge.
      const h=y-510
      // As the belly turns onto the anterior thigh, its lateral rim
      // curls away from the camera. Carry the chart around that rim.
      const rim=smoothstep(x,55,78)*smoothstep(y,492,565)
      const across=.81*x+.46*z-.68*(z-44)*rim
      return sheet(across+.26*h-.47*(hypot(h,23)-h)*.5-.0011*Math.min(0,h)**2,y)
    }
  if(/Vastus lateralis/.test(name))
    return (x,y,z)=>sheet(.75*x-.63*z-.34*(y-560)+.00036*(y-560)**2,y)
  if(/Vastus intermedius/.test(name))return (x,y,z)=>[x-.11*(y-550),.32*z,y]
  if(/Rectus femoris/.test(name))
    return (x,y,z)=>[x-85-31*smoothstep(y,425,710),.07*(z-36),y-665]
  if(/Long head of biceps femoris/.test(name))
    return (x,y,z)=>{
      const h=y-535
      const u=x-104+.13*h-9*(1-smoothstep(y,443,522))
      const v=z+51-6*smoothstep(y,600,728)+10*smoothstep(y,736,822)
      return [.88*v-.26*u,.34*u,y]
    }
  if(/Short head of biceps femoris/.test(name))
    return (x,y,z)=>{
      const u=x-101-20*(1-smoothstep(y,431,542))
      const v=z+45-25*smoothstep(y,433,668)
      return [.84*v-.29*u,.36*u,y]
    }
  if(/Semimembranosus/.test(name))
    return (x,y,z)=>[x-.17*(y-575),.62*z-.16*(y-575),y]
  if(/Adductor magnus/.test(name))
    return (x,y,z)=>fan(x-17+.21*z,859-y,158)
  if(/Adductor (brevis|longus)/.test(name))
    return (x,y,z)=>fan(x-11+.22*z,868-y,121)
  if(/gastrocnemius/.test(name)){
    const medial=name.startsWith('Medial')
    return (x,y,z)=>{
      const u=x-(medial?58:108)+(medial?-.045:.065)*(y-350)
      const v=z+(medial?71:85)-.00097*Math.max(0,y-295)**2
      const turn=medial?-1:1
      return [.65*u+turn*.71*v,.28*(v-turn*u),y]
    }
  }
  if(/Soleus/.test(name))return (x,y,z)=>[x-91,.25*z,y-260]
  if(/Iliotibial tract/.test(name))return (x,y,z)=>[z+.08*(y-680),x*.48,y]
  if(/Temporalis/.test(name))return (x,y,z)=>fan(z-41,y-1532,82)
  if(/orbicularis oculi/i.test(name))
    return (x,y,z)=>[.82*(x-31),y-1592,z,5]
  if(/Orbicularis oris/.test(name))
    return (x,y,z)=>[.55*x,y-1532,z,5]
  if(/External anal sphincter/.test(name))
    return (x,y,z)=>sheet(hypot(x,z+56),y)
  if(/Frontalis|Occipitalis/.test(name))return (x,y,z)=>sheet(x,y-z)
  if(/Bucinator|Risorius/.test(name))return (x,y,z)=>sheet(y,x-z)
  if(/Interosse|interosse|Lumbricals/.test(name))
    return /foot/.test(name)?(x,y,z)=>[x,.5*y,z]:(x,y,z)=>[x,.5*z,y]
}

// For long, curved bellies such as sartorius use both transverse axes.
// A projection onto just one axis would turn into rings on a side view.
// Smooth nearby sections along the principal axis to follow the centre
// line, without following every change in surface relief.
function longitudinal(pos,sign){
  const n=pos.length/3,mean=new Vector3(),p=new Vector3()
  const read=i=>p.set(pos[i]*sign,pos[i+1],pos[i+2])
  for(let i=0;i<pos.length;i+=3)mean.add(read(i))
  mean.divideScalar(n)
  let xx=0,yy=0,zz=0,xy=0,xz=0,yz=0
  for(let i=0;i<pos.length;i+=3){
    const {x,y,z}=read(i).sub(mean)
    xx+=x*x;yy+=y*y;zz+=z*z;xy+=x*y;xz+=x*z;yz+=y*z
  }
  const axis=new Vector3()
  axis.setComponent(xx>yy&&xx>zz?0:yy>zz?1:2,1)
  for(let it=0;it<10;it++){
    const {x,y,z}=axis
    axis.set(xx*x+xy*y+xz*z,xy*x+yy*y+yz*z,xz*x+yz*y+zz*z).normalize()
  }
  const u=new Vector3(0,0,1)
  if(Math.abs(axis.z)>.85)u.set(0,1,0)
  u.cross(axis).normalize()
  const v=new Vector3().crossVectors(axis,u)
  let lo=Infinity,hi=-Infinity
  for(let i=0;i<pos.length;i+=3){
    const h=read(i).dot(axis)
    lo=Math.min(lo,h);hi=Math.max(hi,h)
  }
  const count=clamp(Math.round((hi-lo)/24),4,22)
  const bins=Array.from({length:count},()=>({x:0,y:0,n:0}))
  const section=h=>(h-lo)/Math.max(.01,hi-lo)*(count-1)
  for(let i=0;i<pos.length;i+=3){
    const b=bins[Math.round(section(read(i).dot(axis)))]
    b.x+=p.dot(u);b.y+=p.dot(v);b.n++
  }
  return (x,y,z)=>{
    p.set(x,y,z)
    const h=p.dot(axis),t=section(h)
    let a=0,b=0,sum=0
    for(let i=0;i<count;i++){
      const bin=bins[i]
      if(!bin.n)continue
      const weight=Math.exp(-.32*(i-t)**2)
      a+=weight*bin.x/bin.n;b+=weight*bin.y/bin.n;sum+=weight
    }
    return [p.dot(u)-a/sum,p.dot(v)-b/sum,h]
  }
}

export function fascicles(name,pos){
  const sign=name.endsWith('.r')?-1:1
  const map=chart(name)||longitudinal(pos,sign)
  const coords=new Float32Array(pos.length)
  let type=/Rectus femoris/.test(name)?1:/Acromial part of deltoid/.test(name)?2:/Soleus/.test(name)?3:0
  for(let i=0;i<pos.length;i+=3){
    const q=map(sign*pos[i],pos[i+1],pos[i+2])
    coords[i]=q[0];coords[i+1]=q[1];coords[i+2]=q[2]
    if(q[3])type=q[3]
  }
  return {coords,type}
}

// Blend the local tangent-plane estimates with barycentric coordinates.
// This softens kinks across sparse animated triangles while leaving each
// material label exactly fixed at its vertex. Broad moving fans and selected curved bellies
// need the extra attributes. A collapsed face contributes no gradient.
export function bindFan(g){
  const {strand,position}=g.attributes
  const count=position.count,tri=g.index.array
  const weight=new Float32Array(count)
  const gu=new BufferAttribute(new Float32Array(count*3),3)
  const gv=new BufferAttribute(new Float32Array(count*3),3)
  g.setAttribute('gradU',gu);g.setAttribute('gradV',gv)
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),n=new Vector3()
  const e=new Vector3(),f=new Vector3(),u=new Vector3(),v=new Vector3()
  function add(j,w){
    const k=3*j,x=gu.array,y=gv.array
    x[k]+=u.x;x[k+1]+=u.y;x[k+2]+=u.z
    y[k]+=v.x;y[k+1]+=v.y;y[k+2]+=v.z
    weight[j]+=w
  }
  function update(){
    gu.array.fill(0);gv.array.fill(0);weight.fill(0)
    for(let t=0;t<tri.length;t+=3){
      const i=tri[t],j=tri[t+1],k=tri[t+2]
      a.fromBufferAttribute(position,i)
      b.fromBufferAttribute(position,j).sub(a)
      c.fromBufferAttribute(position,k).sub(a)
      n.crossVectors(b,c)
      const area=n.length()
      if(area<.01)continue
      n.divideScalar(area)
      e.crossVectors(c,n)
      f.crossVectors(n,b)
      const x=strand.getX(i),y=strand.getY(i)
      u.copy(e).multiplyScalar(strand.getX(j)-x).addScaledVector(f,strand.getX(k)-x)
      v.copy(e).multiplyScalar(strand.getY(j)-y).addScaledVector(f,strand.getY(k)-y)
      const w=Math.min(1,2*area/Math.max(.01,u.length(),v.length()))
      u.multiplyScalar(w);v.multiplyScalar(w)
      add(i,area);add(j,area);add(k,area)
    }
    for(let k=0;k<count;k++){
      const r=1/Math.max(.01,weight[k])
      for(let j=k*3;j<k*3+3;j++){gu.array[j]*=r;gv.array[j]*=r}
    }
    gu.needsUpdate=gv.needsUpdate=true
  }
  update()
  return update
}
