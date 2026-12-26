import {swatch} from './appearance.js'
import {asset} from './asset-data.js'
import * as T from './vendor/three.module.min.js'

import {fascicles,bindFan} from './fascicles.js'

// Shared, deterministic 3-D grain. Material-space lookup keeps individual
// strands stable through a camera move, a morph or a pose change.
function grainVolume(){
  const n=64,bytes=new Uint8Array(n**3)
  let seed=8317
  for(let i=0;i<bytes.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    bytes[i]=seed>>>24
  }
  const tex=new T.Data3DTexture(bytes,n,n,n)
  tex.format=T.RedFormat
  tex.minFilter=tex.magFilter=T.LinearFilter
  tex.wrapS=tex.wrapT=tex.wrapR=T.RepeatWrapping
  tex.needsUpdate=true
  return tex
}
const grain=grainVolume()

const vertexShader = `
attribute vec2 finish;
attribute vec3 rest;
attribute vec3 strand;
#ifdef FAN
attribute vec3 gradU, gradV;
varying vec4 chartU,chartV;
varying vec3 posed;
#endif
varying vec3 materialPoint;
attribute vec2 attachmentMask;
#ifdef BUNDLE_JOIN
attribute vec4 bundleJoin;
uniform float isolated, opacity;
#endif
varying vec2 footprint;
varying vec2 detail;
varying vec3 normalV, point, currentPoint;
void main(){
  currentPoint=position;
  detail = finish;
  materialPoint = strand;
  #ifdef FAN
  posed = position;
  chartU = vec4(gradU,-dot(gradU,posed));
  chartV = vec4(gradV,-dot(gradV,posed));
  #endif
  footprint = attachmentMask;
  point = rest;
  vec3 surfaceNormal = normal;
  #ifdef BUNDLE_JOIN
  if(isolated<.5 && opacity>.99){
    surfaceNormal += bundleJoin.xyz;
    detail.y += bundleJoin.w;
  }
  #endif
  normalV = normalMatrix * surfaceNormal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
}`
const fragmentShader = `
varying vec2 detail;
varying vec3 normalV, point, currentPoint;
uniform float tissue;
uniform float muscle, phase, selected, split, arrangement, style, study, opacity;
uniform float showAttachments, isolated, colour;
uniform vec3 pigment;
varying vec3 materialPoint;
uniform highp sampler3D grain;
#ifdef FAN
varying vec4 chartU,chartV;
varying vec3 posed;
#endif
float noiseAt(vec3 p){
  // Smooth interpolation at voxel boundaries without additional fetches.
  vec3 f=fract(p);
  return texture(grain,(floor(p)+f*f*(3.-2.*f)+.5)/64.).r-.5;
}
float filament(vec3 p,float pitch,float span,float pixel){
  float visible=1.-smoothstep(.38,1.65,pixel/pitch);
  return noiseAt(p/vec3(pitch,pitch,span))*visible;
}
vec3 muscleSurface(vec3 red,vec3 ivory,float spec,float tendon,float stretch,out float graphite){
  vec3 p=materialPoint;
  float seam=0.;
  #ifdef FAN
  vec4 at=vec4(posed,1.);
  vec2 d=vec2(dot(chartU,at),dot(chartV,at));
  p.xy+=.49*d*inversesqrt(1.+dot(d,d)/144.);
  #endif
  if(arrangement>4.5){
    p=vec3(length(p.xy),0.,p.z);
  }else if(arrangement>3.5){
    p=vec3(p.z*atan(p.x,max(p.y,8.)),0.,length(p.xy));
  }else if(arrangement>1.5 && arrangement<2.5){
    // A continuous transverse coordinate keeps neighbouring groups
    // ordered. Bound the offset to avoid folding at the septa.
    float t=p.z;
    float a=.254*p.x+.38*sin(.102*p.x+.009*t);
    float belly=1.-smoothstep(36.,88.,abs(t));
    p.x+=1.55*sin(a)*sin(.032*t+.37)*belly;
    seam=.46*pow(.5+.5*cos(a),12.)*belly;
  }else if(arrangement>.5){
    // Paired fascicles meet along the central aponeurosis.
    float x=p.x;
    float slope=.23;
    if(arrangement<1.5){
      slope=.115+.084*smoothstep(-145.,68.,p.z);
      x+=1.45*sin(.062*x+.021*p.z);
    }else slope=-.21;
    float dist=sqrt(x*x+1.2);
    seam=(1.-smoothstep(1.,2.25,dist))*smoothstep(-100.,22.,p.z);
    p.x=dist+slope*p.z;
    p.y+=materialPoint.x*(arrangement<1.5?.085:.14);
  }
  // Shift the sampling plane off the noise lattice.
  p.y+=23.37;
  float pixel=max(length(dFdx(p.xy)),length(dFdy(p.xy)));
  float group=filament(p,5.25,62.,pixel);
  p.x+=group*1.72+noiseAt(p/vec3(14.,14.,39.))*1.05;
  float bundle=filament(p,1.68,38.,pixel);
  p.x+=bundle*.30;
  float thread=filament(p,.615,23.,pixel);
  float silk=filament(p,.254,9.8,pixel);
  float strands=.142*group+.148*bundle+.182*thread+.137*silk;
  float fascia=.12*seam+.14*smoothstep(.24,.52,thread+.43*bundle+.34*silk);
  float junction=clamp(tendon+strands*1.55*tendon*(1.-tendon),0.,1.);
  // Leave intermittent dark strokes along the same fascicle paths as the
  // coloured fibres. Vary both length and pressure in material coordinates.
  float lead=filament(p,.88,18.,pixel);
  graphite=.33*smoothstep(.14,.43,lead-.34*bundle)-.24*bundle-.22*group-.14*seam-.23*thread;
  graphite*=1.-.68*junction;
  float sheen=spec*(.121+.21*thread+.155*bundle+.135*group);
  if(tissue>.5){
    // Break up the repeated lacquer highlight with broader translucent
    // fibre groups. Tension brightens the aponeurosis, not the whole belly.
    float veil=noiseAt(materialPoint/vec3(13.,17.,46.));
    float border=4.*junction*(1.-junction);
    junction=clamp(junction+border*(.18*veil+.11*stretch),0.,1.);
    red*=vec3(.985,.986,.97)+vec3(.052,.10,.11)*(veil+phase-.5);
    strands*=.70+.15*veil+.08*stretch;
    fascia*=.62;
    sheen*=.48+.21*veil+.18*stretch;
  }
  red*=1.+vec3(.75,1.,1.1)*strands;
  red+=vec3(1.,.85,.79)*strands*.49+vec3(.93,.94,1.)*sheen;
  vec3 pearl=ivory*vec3(.99,.956,.94)+strands*.53+spec*(.065+.17*thread);
  if(tissue>.5)pearl=mix(pearl,red,.095+.055*group-.04*stretch);
  return mix(red,pearl,mix(fascia,.96,junction));
}
varying vec2 footprint;
void main(){
  if(muscle>.5 && split>.5 && point.x>0.) discard;
  vec3 n=normalize(normalV);
  if(!gl_FrontFacing)n=-n;
  vec3 light=normalize(vec3(-.46,.93,.66));
  float diffuse=dot(n,light);
  vec3 color;
  if(style>1.5){
    // No lighting or fibre gradients in the diagram. Only broad tendon
    // insertions interrupt each muscle's flat wash.
    // Use the same boundaries in monochrome. The line pass removes
    // the wash only after it has traced adjacent anatomical regions.
    color=study>3.5?vec3(.961,.808,.514):study>2.5?vec3(.506,.796,.816):study>1.5?vec3(.965,.573,.435):pigment;
    if(muscle>.5)color=mix(color,vec3(1.,.977,.851),smoothstep(.43,.79,detail.x));
  }else{
    float facing=clamp(n.z,0.,1.);
    float halfDot=max(dot(n,normalize(light+vec3(0.,0.,1.))),0.);
    float spec=pow(halfDot,26.);
    float ao=clamp(detail.y,0.,1.);
    if(isolated>.5)ao=mix(ao,1.,.48);
    float tendon=smoothstep(.14,.88,detail.x);
    float shade=smoothstep(-.56,1.04,diffuse);
    float grazing=1.-facing;
    float kicker=smoothstep(.25,1.,dot(n,normalize(vec3(.93,.34,-.28))));
    float bounce=max(0.,-n.y)*(.54+.46*facing);
    float grainScale=max(length(dFdx(point)),length(dFdy(point)));
    float mottling=noiseAt(point*.09);
    float pore=noiseAt(point*1.44)*(1.-smoothstep(.35,1.35,grainScale));
    // Warm broad key, softer reflected light below, cool grazing light.
    vec3 bone=mix(vec3(.36,.284,.241),vec3(.993,.952,.866),shade*.85+.15*facing);
    bone+=.046*mottling+.066*pore+spec*.045;
    float wrap=.4*shade+.6*shade*shade;
    vec3 red=mix(vec3(.217,.047,.071),vec3(.842,.409,.359),vec3(wrap,shade*shade,shade*shade));
    red*=.958+.082*phase+.071*mottling;
    red+=vec3(.048,.025,.025)*facing;
    float graphite=0.;
    color=bone;
    float stretch=0.;
    if(tissue>.5){
      float restArea=length(cross(dFdx(point),dFdy(point)));
      float area=length(cross(dFdx(currentPoint),dFdy(currentPoint)));
      stretch=(area-restArea)/max(area+restArea,.0001);
    }
    if(muscle>.5)color=muscleSurface(red,bone,spec,tendon,stretch,graphite);
    color+=vec3(.099,.058,.043)*bounce+vec3(.214,.21,.224)*kicker+vec3(.18,.144,.12)*pow(max(n.y,0.),5.);
    color+=vec3(.08,.095,.12)*grazing*grazing*(.46+.54*shade);
    color+=vec3(.37,.294,.21)*pow(grazing,3.)*smoothstep(.18,.94,dot(n,vec3(-.80,.60,0.)));
    color*=mix(vec3(.29,.208,.18),vec3(1.02),pow(ao,.72));
    if(tissue>.5){
      // Soft, warm reflected light in the crease. Leave real occlusion
      // intact while reducing the bright rim around each subdivision.
      float rim=pow(grazing,2.);
      color+=vec3(.108,.043,.032)*(1.-ao)*(.72+.28*facing);
      color+=vec3(.062,.027,.021)*(1.-shade)*(1.-tendon);
      color-=vec3(.065,.052,.046)*rim*ao;
      color-=vec3(.095,.077,.065)*pow(max(n.y,0.),5.);
    }
    if(style>.5){
      // Lay in the large planes before the fine pencil work. Bone and tendon
      // reserve more of the paper, with chalk picked out on the lit planes.
      float white=muscle>.5?clamp(tendon-graphite*1.8*tendon*(1.-tendon),0.,1.):1.;
      float value=.29+.495*shade+.095*facing+.08*kicker+.046*bounce;
      value+=white*(.155-.072*shade)+.066*spec;
      value*=mix(.36,1.,pow(ao,.72));
      value-=.24*pow(grazing,2.)+.025*mottling+.045*pore;
      // Sanguine over a warm ground, with thin pale streaks at the
      // tendon junction. Keep this wash separate from the pencil pass.
      float wash=clamp(value,0.,1.);
      vec3 sienna=mix(vec3(.215,.064,.058),vec3(.688,.346,.279),smoothstep(.1,.77,wash));
      sienna=mix(sienna,vec3(.971,.813,.677),smoothstep(.63,1.04,wash));
      vec3 chalk=mix(vec3(.226,.165,.142),vec3(.992,.97,.889),wash);
      color=mix(sienna,chalk,white);
      color-=vec3(.6,.44,.36)*graphite;
    }
    if(colour>.5){
      float tone=dot(color,vec3(.32,.54,.14));
      float lum=muscle>.5?.58+.82*tone:.37+.68*tone;
      color=mix(color,pigment*lum,muscle>.5?.84*(1.-.72*tendon):.74);
    }
    if(study>.5){
      float value=dot(color,vec3(.32,.54,.14));
      if(study<1.5) color=mix(color,vec3(value*.94,value*.94,value*.93),.65)*.89+.09;
      else if(study<2.5) color=vec3(1.11,.54,.35)*value+vec3(.085,.015,.005)+spec*.09;
      else if(study<3.5) color=vec3(.50,.79,.82)*value+vec3(.01,.055,.072)+spec*.08;
      else color=vec3(1.06,.82,.46)*value;
    }
  }
  color=mix(color,color*vec3(1.03,.65,.3)+vec3(.32,.145,.027),selected);
  if(showAttachments>.5){
    vec2 w=smoothstep(vec2(.25),vec2(.68),footprint);
    float lit=.81+.19*max(0.,diffuse);
    color=mix(color,vec3(.10,.78,.74)*lit,w.x);
    color=mix(color,vec3(1.,.74,.18)*lit,w.y);
  }
  gl_FragColor=vec4(color,opacity);
}`
export async function loadModel(include=()=>true){
  const [parts,bytes,registration]=await Promise.all(['index.json','atlas.bin','rest-clearance.bin'].map(asset))
  const shifts=new DataView(registration)
  let offset=0,vertex=0,record=0
  return parts.map(([name,mus,n,m,x0,y0,z0,x1,y1,z1],id)=>{
    const start=vertex
    vertex+=n
    while(record<shifts.byteLength&&shifts.getUint32(record,true)<start)record+=7
    if(!include(name,mus,{x0,y0,z0,x1,y1,z1})){offset+=n*8+m*6;return null}
    const packed=new Int16Array(bytes,offset,n*4),data=new Uint8Array(bytes,offset,n*8)
    const pos=new Float32Array(n*3),attrs=new Uint8Array(n*2)
    for(let i=0;i<n;i++){
      pos[i*3]=packed[i*4]/32
      pos[i*3+1]=packed[i*4+1]/32+850
      pos[i*3+2]=packed[i*4+2]/32
      attrs[i*2]=data[i*8+6]
      attrs[i*2+1]=data[i*8+7]
    }
    while(record<shifts.byteLength&&shifts.getUint32(record,true)<vertex){
      const j=(shifts.getUint32(record,true)-start)*3
      for(let d=0;d<3;d++)pos[j+d]+=shifts.getInt8(record+4+d)/64
      record+=7
    }
    offset+=n*8
    const g=new T.BufferGeometry()
    const flow=mus?fascicles(name,pos):null
    if(flow)g.setAttribute('strand',new T.BufferAttribute(flow.coords,3))
    g.setAttribute('position',new T.BufferAttribute(pos,3))
    g.setAttribute('rest',new T.BufferAttribute(mus?pos.slice():pos,3))
    g.setAttribute('finish',new T.BufferAttribute(attrs,2,true))
    g.setIndex(new T.BufferAttribute(new Uint16Array(bytes,offset,m*3),1))
    offset+=m*6
    g.computeVertexNormals()
    g.computeBoundingBox()
    const mat=new T.ShaderMaterial({vertexShader,fragmentShader,side:T.DoubleSide,
      uniforms:{pigment:{value:swatch(name,mus,y0)},colour:{value:0},opacity:{value:1},muscle:{value:mus},study:{value:0},selected:{value:0},split:{value:1},style:{value:0},phase:{value:id*.618%1},arrangement:{value:flow?.type||0},grain:{value:grain}}})
    const smoothChart=/deltoid|trapezius|Latissimus|biceps femoris|gastrocnemius|Rectus femoris|Vastus medialis/.test(name)
    if(flow&&(smoothChart||(flow.type===4&&/pectoralis major/.test(name)))){
      mat.defines.FAN=1
      g.userData.updateFan=bindFan(g)
    }
    mat.uniforms.showAttachments={value:0}
    mat.uniforms.isolated={value:0}
    mat.uniforms.tissue={value:0}
    mat.defaultAttributeValues.strand=[0,0,0]
    mat.defaultAttributeValues.attachmentMask=[0,0]
    const obj=new T.Mesh(g,mat)
    obj.name=name
    obj.userData={mus,x0,y0,z0,x1,y1,z1}
    return obj
  }).filter(Boolean)
}
