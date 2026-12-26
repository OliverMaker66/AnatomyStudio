import * as T from './vendor/three.module.min.js'

// Work in display colours, like the atlas material. Read orthographic depth
// in mm so a close-up and the full figure have comparable contact shading.
const fragmentShader=`
uniform sampler2D paint;
uniform highp sampler2D depthMap;
uniform float depthSpan, mm, ratio;
uniform vec2 texel;
uniform bool sketch, lineArt, tinted;
varying vec2 vUv;

float hash(vec2 p){
  vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float surface(vec2 offset){
  return texture2D(depthMap,vUv+offset*texel).r*depthSpan;
}
// An opposed pair cancels planar slopes, even on steeply tilted surfaces.
// A single large step casts a short shadow on the farther surface only.
float contact(float z,vec2 dir,float radius){
  vec2 delta=z-vec2(surface(dir),surface(-dir));
  float valley=smoothstep(.09,.95,(delta.x+delta.y)/radius);
  vec2 weight=smoothstep(vec2(.04),vec2(1.3),delta/radius)*
               (1.-smoothstep(vec2(1.8),vec2(7.),delta/radius));
  return dot(weight,vec2(.5))*(.5+.5*valley);
}
float edge(float z,vec2 dir){
  vec2 delta=vec2(surface(dir),surface(-dir))-z;
  return smoothstep(1.45,5.5,max(delta.x,delta.y)/mm);
}
float hatch(vec2 p,float jitter){
  float line=p.x+.54*jitter+noise(p*vec2(.25,.058))*1.16;
  float lead=smoothstep(.43,.98,cos(line*1.94));
  return lead*smoothstep(.15,.64,noise(vec2(floor(line*.309+.5),p.y*.053)));
}
// Draw the near side of a depth break. Opposite neighbours cancel
// smooth slopes so broad curved forms remain flat. Also outline touching
// colour fields where there is no step in depth.
float boundary(float z,vec4 c,vec2 dir){
  vec2 dz=(vec2(surface(dir),surface(-dir))-z)/mm;
  vec4 a=texture2D(paint,vUv+dir*texel);
  vec4 b=texture2D(paint,vUv-dir*texel);
  float fold=smoothstep(1.15,4.6,dz.x+dz.y);
  float change=max(length(c-a),length(c-b));
  return max(fold*.69,smoothstep(.10,.31,change)*.47);
}
void main(){
  vec4 sampleColor=texture2D(paint,vUv);
  if(sampleColor.a<.002){gl_FragColor=vec4(0.);return;}
  vec3 color=sampleColor.rgb/sampleColor.a;
  float z=surface(vec2(0.));
  if(lineArt){
    vec2 dx=vec2(1.,0.);
    float stroke=max(boundary(z,sampleColor,dx),boundary(z,sampleColor,dx.yx));
    if(ratio>1.45){
      stroke=max(stroke,.44*max(boundary(z,sampleColor,2.*dx),boundary(z,sampleColor,2.*dx.yx)));
    }
    // Keep selection and attachment markers recognisable on plain paper.
    if(!tinted&&min(color.r,min(color.g,color.b))>.38)color=vec3(.994,.989,.967);
    vec3 ink=vec3(.155,.134,.172);
    gl_FragColor=vec4(mix(color,ink,stroke)*sampleColor.a,sampleColor.a);
    return;
  }
  float reach=clamp(6.5/mm,2.,14.*ratio);
  vec2 d=vec2(.91,.41)*reach;
  vec2 e=vec2(.35,.94)*max(1.,reach*.44);
  float occ=contact(z,d,reach*mm)+contact(z,vec2(-d.y,d.x),reach*mm)
           +contact(z,e,.44*reach*mm)+contact(z,vec2(-e.y,e.x),.44*reach*mm);
  if(!sketch){
    color*=1.-vec3(.135,.177,.183)*min(occ,2.8);
  }else{
    vec2 p=gl_FragCoord.xy/ratio;
    float tooth=hash(gl_FragCoord.xy)-.5;
    float rough=noise(p*.84)-.5;
    float drift=noise(p*.054)-.5;
    float width=max(1.,ratio*(1.02+.44*rough+.58*drift));
    float outline=max(edge(z,vec2(width,0.)),edge(z,vec2(0.,width)));
    float pressure=clamp(.69+.32*rough+.36*drift+.24*tooth,.25,1.);
    float v=dot(color,vec3(.30,.56,.14));
    float shade=clamp(1.-v+.11*occ,0.,1.);
    float jitter=3.*drift+.56*rough;
    float marks=hatch(mat2(.78,-.626,.626,.78)*p,jitter)*smoothstep(.08,.46,shade);
    marks+=hatch(mat2(.87,.493,-.493,.87)*p*.89,jitter)*smoothstep(.37,.79,shade);
    float lead=marks*.165+.105*occ+.036*drift+(.11*rough+.10*tooth)*smoothstep(0.,.32,shade);
    vec3 wash=color+.024*rough+.028*tooth;
    vec3 ink=vec3(.129,.072,.057);
    color=mix(wash,ink,clamp(lead,-.14,.86));
    color=mix(color,ink,outline*pressure*.65);
  }
  gl_FragColor=vec4(color*sampleColor.a,sampleColor.a);
}`

export function createIllustration(renderer){
  const depth=new T.DepthTexture(1,1,T.UnsignedIntType)
  const target=new T.WebGLRenderTarget(1,1,{
    depthTexture:depth,samples:Math.min(4,renderer.capabilities.maxSamples),
    minFilter:T.NearestFilter,magFilter:T.NearestFilter
  })
  const size=new T.Vector2()
  const uniforms={
    paint:{value:target.texture},depthMap:{value:depth},depthSpan:{value:1},
    texel:{value:new T.Vector2()},mm:{value:1},ratio:{value:1},sketch:{value:false},lineArt:{value:false},tinted:{value:false}
  }
  const pass=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms,fragmentShader,blending:T.NoBlending,depthWrite:false,depthTest:false,
    vertexShader:`varying vec2 vUv;
      void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`
  }))
  pass.frustumCulled=false
  const screen=new T.Camera()
  renderer.info.autoReset=false
  return function paint(scene,camera,{style,colour}){
    renderer.info.reset()
    renderer.getDrawingBufferSize(size)
    if(!size.x||!size.y)return
    // Keep multisampling on silhouettes at normal window sizes. Dense
    // high-DPI buffers already supersample the final CSS image.
    const samples=size.x*size.y>5000000?0:Math.min(4,renderer.capabilities.maxSamples)
    if(target.samples!==samples){
      target.dispose()
      target.samples=samples
    }
    target.setSize(size.x,size.y)
    uniforms.texel.value.set(1/size.x,1/size.y)
    uniforms.depthSpan.value=camera.far-camera.near
    uniforms.mm.value=2/(camera.projectionMatrix.elements[5]*size.y)
    uniforms.ratio.value=renderer.getPixelRatio()
    uniforms.tinted.value=colour
    uniforms.sketch.value=style==='sketch'
    uniforms.lineArt.value=style==='line'
    renderer.setRenderTarget(target)
    renderer.render(scene,camera)
    renderer.setRenderTarget(null)
    renderer.render(pass,screen)
  }
}

// A common light ground for exports, independent of the material.
export function drawGround(ctx,w,h){
  ctx.fillStyle='#f7f6f1'
  ctx.fillRect(0,0,w,h)
}
