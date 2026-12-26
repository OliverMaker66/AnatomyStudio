import {showLoad} from './load-progress.js'
import {kneeMask,shoulderMask} from './asset-data.js'
import {shoulderDisplay} from './shoulder-display.js'
import {styleNames} from './appearance.js'
import {drawGround} from './illustration.js'
import {paths,excursion} from './excursion.js'
import * as T from 'three'
import {pose,landmark} from './shoulder-rig.js'
import {seatedPose} from './seated.js'
import {createStool} from './stool.js'
import {catalogs} from './body-rig.js'
import {icon} from './icons.js'
import {tr,english} from './i18n.js'
import {drawGlobe,globePick,globeRadius} from './trackball.js'
import {wristPose,wristLimit} from './wrist-rig.js'
import {setupWrist,syncWrist} from './wrist-panel.js'
import {drawHinge} from './hinge.js'
import {kneeView,wristView} from './joint-view.js'
const $=id=>document.getElementById(id)
const items=q=>[...document.querySelectorAll(q)]
const {clamp}=T.MathUtils
const straightTip=seatedPose(0).local.tip
const pressed=(b,on)=>b.setAttribute('aria-pressed',String(on))
const chosen=(key,val)=>items('button[data-'+key.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())+']').forEach(b=>pressed(b,b.dataset[key]===val))

export function createMotion({body,scene,camera,canvas,controls,redraw,setDisplay,turn,stopTurn,tags,rendering}){
 const stool=createStool()
 scene.add(stool)
 const defaults=knee=>({mode:knee?'knee':'front',side:knee?'r':'both',frame:knee?'close':'torso',
   e:knee?90:0,p:90,roll:0,speed:1,playing:false,auto:false,focus:''})
 const wristDefaults=()=>({...defaults(false),mode:'wrist',e:-wristLimit,side:'r',frame:'close'})
 const states={shoulder:defaults(false),knee:defaults(true),wrist:wristDefaults()}
 let state,joint,isKnee,isWrist,mode,anatomy,previous=0,dir=1
 const views=['back','profile','front']
let w,h,modelWidth,room,cx,cy,unit,track=[],dirty=true
let shot=null,framingZoom=1

const trace=$('trace').getContext('2d')

const point=p=>{const a=p.clone().project(camera);return [(a.x+1)*w/2,(1-a.y)*h/2]}
function active(side){return state.side==='both'||state.side===side}
function effective(s=state){
  return {elevation:clamp(s.e,0,180),plane:s.mode==='front'?90:s.mode==='side'?0:clamp(s.p,0,90),roll:0}
}
function axisPosition(e,p){
  return {x:clamp(Math.round(p),0,90),y:clamp(Math.round(e),0,180),
    horizontal:{min:0,max:90},vertical:{min:0,max:180}}
}

function setCamera(view,instant=false){
  const end=view==='back'?Math.PI:view==='front'?0:(state.side==='l'?1:-1)*(view==='oblique'?Math.PI*.34:Math.PI/2)
  turn(end,view==='oblique'?.10:0,instant)
}

function center(){
 if(shot)return shot.target
 const side=state.side==='both'?0:state.side==='r'?-1:1
 if(state.frame==='all'){
   if(isKnee)return new T.Vector3(0,1015,215)
   return new T.Vector3(0,isWrist?860:1065,0)
 }
 return new T.Vector3(side*(state.frame==='close'?105:98),state.frame==='close'?1355:1335,state.frame==='close'?-35:0)
}
function reframe(reset=true){
 const relativeZoom=reset?1:camera.zoom/framingZoom
 if(reset){
   shot=null
   if(state.frame==='close'){
     if(isKnee)shot=kneeView(state.side)
     if(isWrist)shot=wristView(body,state.side)
   }
   stopTurn()
   camera.position.sub(controls.target)
   controls.target.copy(center())
   camera.position.add(controls.target)
 }
 const close=state.frame==='close',all=state.frame==='all'
 const fullHeight=isKnee?1550:isWrist?1850:2240
 const fullWidth=isKnee?1350:isWrist?1100:1950
 const vertical=all||shot?fullHeight:close?494:880
 const horizontal=all||shot?fullWidth:close?(state.side==='both'?465:395):state.mode==='front'?665:1100
 unit=Math.max(vertical/room,horizontal/modelWidth)
 framingZoom=shot?unit/Math.max(shot.height/room,shot.width/modelWidth):1
 camera.zoom=clamp(relativeZoom*framingZoom,controls.minZoom,controls.maxZoom)
 camera.left=-w*unit/2;camera.right=w*unit/2;camera.top=h*unit/2;camera.bottom=-h*unit/2
 camera.setViewOffset(w,h,w/2-cx,h/2-cy,w,h)
 camera.updateProjectionMatrix()
 redraw()
}
function faceJoint(instant=false){
 if(shot)turn(shot.az,shot.el,instant)
 else setCamera(isWrist?'front':isKnee?'oblique':'back',instant)
}
function frameJoint(frame){
 state.frame=frame
 display()
 reframe()
 faceJoint()
}
function resize(reset=false){
  const stage=$('stage')
  w=stage.clientWidth;h=stage.clientHeight
  const rect=id=>$(id).getBoundingClientRect()
  const bounds=stage.getBoundingClientRect()
  const top=w<=660?55:Math.max(18,h*.037)
  const base=rect('player').top-bounds.top-9
  const gutter=window.innerWidth<=660?6:Math.max(64,w*.075)
  stage.style.setProperty('--fade-top',(top-34)+'px')
  stage.style.setProperty('--fade-end',(base-14)+'px')
  cx=w/2
  cy=(top+base)/2;room=Math.max(80,base-top);modelWidth=Math.max(120,w-2*gutter)
  const ratio=Math.min(2,Math.max(1.5,devicePixelRatio))

  $('trace').width=Math.round(w*ratio);$('trace').height=Math.round(h*ratio)
  trace.setTransform(ratio,0,0,ratio,0,0)
  reframe(reset)
}
function setPlay(on){
  if(on)cancelEdit()
  state.playing=on
  $('play').innerHTML=icon(on?'pause':'play')
  $('play').setAttribute('aria-label',tr(on?'暂停':'播放'))
  previous=performance.now()
  redraw()
}
function pause(){if(state.playing)setPlay(false)}

// Keep the last complete pose visible. A drag can produce many inputs during
// one fetch, but only its latest edit belongs to the current workspace.
const status=$('motionStatus')
let pendingEdit,noticeTimer,loadTimer
function cancelEdit(){
  clearTimeout(loadTimer)
  clearTimeout(noticeTimer)
  status.hidden=true
  if(pendingEdit){
    pendingEdit.stop()
    pendingEdit=null
    sync()
  }
}
function edit(level,apply){
  if(pendingEdit?.level===level){pendingEdit.apply=apply;return}
  cancelEdit()
  if(body.viewReady(joint,level)){apply();return}
  pause()
  const request=pendingEdit={level,apply}
  const title=()=>isKnee?(english?'knee rotation':'胫骨旋转'):level===shoulderMask(0)?(english?'side raise':'侧举'):(english?'free motion':'自由角度')
  request.stop=showLoad(status,()=>english?'Loading '+title()+'…':'正在加载'+title()+'数据…',joint,level,false)
  status.hidden=false
  // Skip intermediate ranges while the pointer crosses the slider.
  loadTimer=setTimeout(()=>body.extendView(joint,level).then(()=>{
    if(request!==pendingEdit)return
    request.stop()
    pendingEdit=null
    status.hidden=true
    request.apply()
  },err=>{
    if(request!==pendingEdit)return
    console.warn('Could not load motion data',err)
    cancelEdit()
    status.textContent=english?'Load failed. Repeat the adjustment to retry.':'加载失败，请再次操作重试'
    status.hidden=false
    noticeTimer=setTimeout(()=>status.hidden=true,3500)
  }),80)
}
const planeLevel=mode=>shoulderMask(effective({...state,mode}).plane)
function savedMask(key){
  const saved=states[key]
  return key==='shoulder'?shoulderMask(effective(saved).plane):key==='knee'?legMask(saved.e,saved.roll):0
}
function prepare(key){return body.prepareView(key,savedMask(key))}

function coordinates(){
  const a=effective()
  return axisPosition(a.elevation,a.plane)
}
function setMode(mode){
  pause()
  if(mode==='free'){
    const {x,y}=coordinates()
    state.p=x
    state.e=y
  }else{
    state.e=0;state.roll=0;state.p=mode==='side'?0:90
  }
  state.mode=mode;dir=1
  chosen('motion',mode)
  dirty=true;sync()
}
function setFree(e,p){
  if(joint!=='shoulder')return
  const {x,y,vertical}=axisPosition(e,p)
  edit(shoulderMask(x),()=>{
    if(state.mode!=='free'){setMode('free');reframe()}
    pause()
    if(state.p!==x)dirty=true
    state.e=y;state.p=x
    if(y===vertical.max)dir=-1
    if(y===vertical.min)dir=1
    sync()
  })
}
function adjust(axis,value){
  const {x,y,horizontal,vertical}=coordinates()
  if(!Number.isFinite(value))value=axis==='x'?x:y
  if(axis==='x')setFree(y,clamp(value,horizontal.min,horizontal.max))
  else setFree(clamp(value,vertical.min,vertical.max),x)
}
function syncAxis(axis,value,{min,max}){
  updateRange($(axis+'Axis'),min,max,value)
  const entry=$(axis+'Degrees')
  entry.min=min;entry.max=max
  if(entry!==document.activeElement)entry.value=value
  const [minus,plus]=entry.closest('.axis').querySelectorAll('button')
  minus.disabled=value<=min;plus.disabled=value>=max
}
function setupAxes(){
  for(const row of items('[data-axis]')){
    const axis=row.dataset.axis
    const entry=$(axis+'Degrees')
    $(axis+'Axis').oninput=e=>adjust(axis,e.target.valueAsNumber)
    for(const button of row.querySelectorAll('button')){
      button.onclick=()=>adjust(axis,coordinates()[axis]+Number(button.dataset.step))
    }
    entry.onfocus=()=>{pause();entry.select()}
    entry.onblur=()=>{
      if(Number.isFinite(entry.valueAsNumber)&&entry.valueAsNumber!==coordinates()[axis]){
        adjust(axis,entry.valueAsNumber)
      }
      entry.value=coordinates()[axis]
    }
    entry.onkeydown=e=>{
      if(e.key==='Escape')entry.value=coordinates()[axis]
      if(e.key==='Enter'||e.key==='Escape')entry.blur()
      if(e.key==='ArrowUp'||e.key==='ArrowDown'){
        e.preventDefault()
        adjust(axis,coordinates()[axis]+(e.key==='ArrowUp'?1:-1)*(e.shiftKey?5:1))
        entry.value=coordinates()[axis]
      }
    }
  }
}
function updateRange(input,min,max,value){
  input.min=min;input.max=max;input.value=Math.round(value)
  input.style.setProperty('--fill',(max===min?50:100*(value-min)/(max-min))+'%')
}

function sync(){
  const {min,max}=isWrist?{min:-wristLimit,max:wristLimit}:isKnee?{min:0,max:120}:{min:0,max:180}
  state.e=clamp(state.e,min,max)
  updateRange($('elevation'),min,max,state.e)
  const ticks=$('ticks')
  if(ticks.dataset.range!==min+','+max){
    ticks.dataset.range=min+','+max
    ticks.replaceChildren()
    for(const angle of [...new Set([min,...(min<0?[0]:[]),...(isKnee?[30,60,90]:min<75&&max>110?[90]:[]),max])]){
      const b=document.createElement('button')
      b.style.left=(angle-min)/(max-min)*100+'%'
      b.textContent=isWrist?tr(angle<0?'旋后 80°':angle>0?'旋前 80°':'中立 0°'):angle+'°'
      b.onclick=()=>{changeAngle(angle)}
      ticks.append(b)
    }
  }

  if(isWrist){syncWrist(state);redraw();return}
  if(isKnee){
    const input=$('flexion')
    if(document.activeElement!==input)input.value=Math.round(state.e)
    $('less').disabled=state.e<=0
    $('more').disabled=state.e>=120
    $('angleTitle').textContent=tr('膝屈曲')
    $('angle').textContent=Math.round(state.e)+'°'
    const span=Math.floor(5*T.MathUtils.smoothstep(state.e,0,65))
    state.roll=clamp(state.roll,-span,span)
    updateRange($('roll'),-span,span,state.roll)
    $('roll').disabled=!span
    $('roll').title=tr(span?'以联动姿势为基准微调，屈膝越深范围越大':'接近伸直时不开放旋转微调')
    drawHinge($('hinge'),state.e,state.side==='l')
    $('rollValue').textContent=(state.roll>0?'+':'')+state.roll+'°'
    redraw();return
  }
  state.roll=0
  const a=effective()
  const {x,y,horizontal,vertical}=coordinates()
  syncAxis('x',x,horizontal)
  syncAxis('y',y,vertical)
  const title=state.mode==='free'?'上臂抬高':state.mode==='side'?'上臂侧举':'上臂前举'
  $('angleTitle').textContent=tr(title)
  $('angle').textContent=Math.round(Math.abs(state.e))+'°'
  $('direction').textContent=state.mode==='free'?Math.abs(a.plane)<.5?tr('正侧方'):tr('向前')+' '+Math.round(Math.abs(a.plane))+'°':tr(title.slice(2)+'方向')
  const reference=a.elevation>=30&&a.elevation<=120&&[0,40,90].includes(a.plane)
  $('basis').textContent=tr(reference?'研究参考段':'模型估算段')
  $('basis').classList.toggle('reference',reference)
  drawGlobe($('globe'),a)
  redraw()
}

function changeAngle(n){
 pause()
 const next=clamp(n,+$('elevation').min,+$('elevation').max)
 edit(isKnee?legMask(next,state.roll):0,()=>{
   state.e=next
   if(state.e===+$('elevation').max)dir=-1
   if(state.e===+$('elevation').min)dir=1
   sync()
 })
}
function legInput(e,roll=state.roll){
 const scale=5*T.MathUtils.smoothstep(e,0,65)
 return {e,trim:scale>0?roll*5/scale:0}
}
function legMask(e,roll){
 const span=Math.floor(5*T.MathUtils.smoothstep(e,0,65))
 return kneeMask(legInput(e,clamp(roll,-span,span)).trim)
}
function buildTrail(){
  dirty=false
  track=[]
  for(const side of ['r','l']){
    if(!active(side))continue
    const path=[]
    for(let i=0;i<=50;i++){
      const e=Number($('elevation').min)+(Number($('elevation').max)-Number($('elevation').min))*i/50
      const p=isWrist?wristPose(e).tip:isKnee?seatedPose(e,legInput(e).trim).tip:landmark(effective({...state,e}),false)
      path.push(isWrist?body.wristPoint(p,side):side==='l'?body.mirror(p):p)
    }
    track.push({side,path})
  }
}
function overlay(poses){
  trace.clearRect(0,0,w,h)
  if(tags.bone||tags.muscle){
    if(dirty)buildTrail()
    for(const {side,path} of track){
      if(isWrist){
        const from=point(body.wristPoint(poses.head,side)),to=point(body.wristPoint(poses.ulna,side))
        trace.setLineDash([6,5]);trace.beginPath();trace.moveTo(...from);trace.lineTo(...to)
        trace.lineWidth=2.6;trace.strokeStyle='#fff9edc9';trace.stroke()
        trace.lineWidth=1.25;trace.strokeStyle='#266975';trace.stroke()
        trace.setLineDash([])
        for(const p of [from,to]){
          trace.beginPath();trace.arc(...p,4,0,Math.PI*2);trace.fillStyle='#266975';trace.fill()
          trace.strokeStyle='#fff9ed';trace.stroke()
        }
      }
      trace.beginPath()
      path.forEach((v,i)=>{
        const [x,y]=point(v)
        i?trace.lineTo(x,y):trace.moveTo(x,y)
      })
      trace.setLineDash([4,4])
      trace.lineWidth=3;trace.strokeStyle='#fffcf0bc';trace.stroke()
      trace.lineWidth=1.5;trace.strokeStyle='#9e432c';trace.stroke()
      trace.setLineDash([])
      const [x,y]=point(isWrist?body.wristPoint(poses.tip,side):side==='l'?body.mirror(poses.tip):poses.tip)
      trace.beginPath();trace.arc(x,y,w<700?3.5:4.6,0,2*Math.PI)
      trace.fillStyle='#9f4029';trace.fill()
      trace.lineWidth=1.7;trace.strokeStyle='#fffdf6';trace.stroke()
    }
  }
  if(isWrist){$('handle').hidden=true;return}
  const side=handleSide()
  const handle=isKnee?poses.ankle:poses.elbow
  const [x,y]=point(side==='l'?body.mirror(handle):handle)
  $('handle').hidden=(!isKnee&&state.mode!=='free')||x<0||y<0||x>w||y>h||isKnee&&y>cy+room/2
  $('handle').style.left=x+'px';$('handle').style.top=y+'px'
}
function handleSide(){return state.side==='l'?'l':'r'}
function animate(now){
  const input=$('elevation'),min=Number(input.min),max=Number(input.max)
  const dt=clamp((now-previous)/1000,0,.2)*state.speed
  const travel=(state.e-min)/(max-min)
  const velocity=(max-min)/(state.mode==='front'?5:4)*Math.PI*Math.sqrt(Math.max(.0005,travel*(1-travel)))
  const next=state.e+dir*dt*velocity
  if(isKnee){
    const mask=legMask(clamp(next,min,max),state.roll)
    if(!body.viewReady(joint,mask)){
      edit(mask,()=>setPlay(true))
      return
    }
  }
  state.e=next
  if(state.e>=max){state.e=max;dir=-1}
  if(state.e<=min&&dir<0){
    state.e=min;dir=1
    if(state.auto){
      const az=controls.getAzimuthalAngle()
      const current=Math.cos(az)<-.7?0:Math.cos(az)>.7?2:1
      setCamera(views[(current+1)%3])
    }
  }
  sync()
}

// Keep the plot on the same angular scale as the scrubber. The vertical
// scale is per path. Never imply OpenSim has data for free axial trim.
function pathReadout(){
 const chart=$('pathStudy'),note=$('pathNote')
 const key=state.focus
 const active=isKnee&&Object.hasOwn(paths,key)&&mode!=='bone'
 note.hidden=!active||!state.roll
 chart.hidden=!active||!!state.roll
 if(chart.hidden)return
 const values=paths[key],span=values[120]-values[0]
 const y=mm=>16.5+Math.sign(span)*11-22*mm/Math.abs(span)
 if(chart.dataset.part!==key){
   chart.dataset.part=key
   chart.style.color=span>0?'#973e2c':'#206a61'
   $('pathBase').setAttribute('d','M4 '+y(0)+'H100')
   $('pathCurve').setAttribute('d',values.map((v,i)=>(i?'L':'M')+(4+i*.8).toFixed(1)+' '+y(v-values[0]).toFixed(2)).join(''))
 }
 const change=excursion(key,state.e)
 $('pathDot').setAttribute('cx',4+state.e*.8)
 $('pathDot').setAttribute('cy',y(change))
 const delta=Math.round(change*10)/10
 $('pathDelta').textContent=(delta>0?'+':'')+delta.toFixed(1)+' mm'
}
// Finish an interrupted entrance in the same pose as an uninterrupted one.
let arrival=null
function approachSeat(t){
  const slide=T.MathUtils.smoothstep(t,.32,.94)
  stool.position.z=-540*(1-slide)
  stool.visible=slide>0
  for(const part of stool.children)if(part.isMesh){
    part.material.transparent=slide<1
    part.material.opacity=T.MathUtils.smoothstep(slide,0,.68)
  }
  $('kneeDiagram').querySelector('small').textContent=t===1?tr('坐姿屈伸 · 髋屈曲 90°'):tr('屈髋就坐')+' · '+Math.round(90*t)+'°'
}
function currentInput(){
  return isWrist?{e:state.e}:isKnee?legInput(state.e):effective()
}
function settle(){
  if(!arrival)return
  state.e=arrival.angle;state.roll=arrival.roll
  if(isKnee)approachSeat(1)
  arrival=null
  sync()
  body.viewFrame(joint,state.side,currentInput())
}
function render(now,progress=1){
  let sit=1
  if(arrival){
    const {angle,roll}=arrival
    if(isKnee){
      // Sit with both knees bent before resuming the selected side's
      // saved angle. The other foot stays below its knee throughout.
      const seatedAt=angle===90&&!roll ? .94 : .68
      sit=T.MathUtils.smoothstep(progress,.09,seatedAt)
      const resume=T.MathUtils.smoothstep(progress,seatedAt,1)
      state.e=90*T.MathUtils.smoothstep(progress,.18,seatedAt)+(angle-90)*resume
      state.roll=Math.round(roll*resume)
      approachSeat(sit)
    }else{
      const nudge=angle>150?-14:14
      state.e=angle+nudge*Math.sin(Math.PI*progress)**2
    }
    if(progress>=1){state.e=angle;state.roll=roll;arrival=null}
    sync()
  }else if(state.playing&&!document.hidden)animate(now)
  previous=now
  pathReadout()
  const t=sit<1?body.viewFrame('knee','both',{e:state.e,trim:0,sit}):
    body.viewFrame(joint,state.side,currentInput())
  if(isKnee){
    stool.support(sit<1?'both':state.side,state.e)
    $('lift').textContent=t.flex.toFixed(1)+'°'
    $('spinAngle').textContent=t.local.tip.distanceTo(straightTip).toFixed(1)+' mm'
    $('scapLabel').textContent=tr(t.rotation<0?'胫骨外旋':'胫骨内旋')
    $('upward').textContent=Math.abs(t.rotation).toFixed(1)+'°'
  }else if(!isWrist){
    const {upward,lift,spin}=t
    $('lift').textContent=lift.toFixed(1)+'°'
    $('spinAngle').textContent=spin.toFixed(1)+'°'
    $('scapLabel').textContent=tr(upward<0?'肩胛下回旋':'肩胛上回旋')
    $('upward').textContent=Math.abs(Math.round(upward))+'°'
  }
  camera.updateMatrixWorld()
  if(progress===1)overlay(t)
  if(state.playing)redraw()
}
function drag(target,onStart,onMove){
 let pointer
 target.onpointerdown=e=>{
   if(!e.isPrimary||e.button!==0)return
   target.setPointerCapture(e.pointerId)
   pointer=e.pointerId
   pause();stopTurn();onStart(e)
 }
 target.onpointermove=e=>{if(e.pointerId===pointer)onMove(e)}
 target.onlostpointercapture=()=>{pointer=null}
}
function setupDrag(){
 const globe=$('globe')
 let origin,from
 drag(globe,e=>{
   from=effective();origin=[e.clientX,e.clientY]
   const rect=globe.getBoundingClientRect()
   const picked=globePick((e.clientX-rect.left)*240/rect.width,(e.clientY-rect.top)*204/rect.height,from)
   if(picked){
     setFree(picked.elevation,picked.plane)
     from={elevation:picked.elevation,plane:picked.plane}
   }else edit(planeLevel('free'),()=>setMode('free'))
 },e=>{
   const k=90*240/(globeRadius*globe.clientWidth)
   setFree(from.elevation+(origin[1]-e.clientY)*k,from.plane+(e.clientX-origin[0])*k)
 })
 globe.onkeydown=e=>{
   const d={ArrowUp:['y',1],ArrowDown:['y',-1],ArrowRight:['x',1],ArrowLeft:['x',-1]}[e.key]
   if(d){e.preventDefault();adjust(d[0],coordinates()[d[0]]+d[1]*(e.shiftKey?5:1))}
 }
 // Fit the elbow to the pointer in the current view; use the previous pose to break depth ties.
 drag($('handle'),()=>{},e=>{
   const rect=canvas.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top
   if(isKnee){
     let best=Infinity,value=state.e
     for(let i=0;i<=120;i++){
       const foot=seatedPose(i,legInput(i).trim).ankle
       const [u,v]=point(handleSide()==='l'?body.mirror(foot):foot)
       const cost=(u-x)**2+(v-y)**2+.01*(i-state.e)**2
       if(cost<best){best=cost;value=i}
     }
     changeAngle(value);return
   }
   let score=Infinity,best,dx=0,dy=0
   const left=handleSide()==='l'
   const attempt=(elevation,plane)=>{
     const a={elevation:clamp(elevation,0,180),plane:clamp(plane,0,90),roll:0}
     const [px,py]=point(landmark(a,left,true))
     const cost=(px+dx-x)**2+(py+dy-y)**2+.023*((state.e-a.elevation)**2+(state.p-a.plane)**2)
     if(cost<score){score=cost;best=a}
   }
   attempt(state.e,state.p)
   for(let i=0;i<=180;i+=12)for(let j=0;j<=90;j+=10)attempt(i,j)
   for(const step of [4,1]){
     const current=best
     if(step===1){
       // The glide changes slowly over this 3° neighbourhood. Solve it
       // once at the centre rather than for each of the 49 candidates.
       const [u,v]=point(pose(current,left).elbow)
       const [a,b]=point(landmark(current,left,true))
       dx=u-a;dy=v-b;score=Infinity
     }
     for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++)attempt(current.elevation+i*step,current.plane+j*step)
   }
   setFree(best.elevation,best.plane)
 })
}


 const label=$('muscleName')
 const pins=$('pins')
 const coverControls=items('[data-cover]')
 for(const box of coverControls)box.onchange=()=>{
   body.kneeLayers.shown[box.dataset.cover]=box.checked
   if(state.focus)setTissue()
   else display()
 }
 pins.onclick=()=>{state.attachments=!state.attachments;display()}
 function labels(){
   $('key').hidden=!tags.bone||!rendering.colour
   label.hidden=true
 }
 function partTitle(id){
   const [,cn,en]=anatomy[id]
   return english&&(isWrist||isKnee)&&en?en.replace(/ muscle$/,''):tr(cn)
 }
 function display(){
   stool.visible=isKnee
   $('kneeLayers').hidden=!isKnee
   if(isKnee)for(const box of coverControls){
     box.disabled=mode==='bone'
     box.checked=body.kneeLayers.shown[box.dataset.cover]
   }
   $('framing').hidden=!isKnee&&!isWrist
   chosen('frame',state.frame)
   if(isWrist)chosen('rotator',state.focus)
   body.display(joint,mode,'all',state.focus,mode==='ghost',rendering.colour,state.side,state.frame,state.attachments,rendering.style)
   pins.hidden=isWrist||isKnee||!state.focus||mode==='bone'
   pressed(pins,!!state.attachments)
   labels()
   $('handle').classList.toggle('small',state.frame==='all')
   pressed($('sequence'),state.auto)
   chosen('side',state.side);chosen('motion',state.mode)
   $('speed').textContent=state.speed+'×'
   $('tissueInfo').hidden=!state.focus||mode==='bone'&&anatomy[state.focus][0]!=='bone'
   $('focusName').textContent=state.focus?partTitle(state.focus):''
   $('attachment').textContent=state.focus?tr(anatomy[state.focus][5]):''
   $('attachment').hidden=!$('attachment').textContent
   label.hidden=true
   redraw()
 }
 function setTissue(focus=''){
   state.focus=focus
   if(focus&&anatomy[focus][0]!=='bone'&&(mode==='bone'||mode==='split'))mode='muscle'
   setDisplay(mode)
   display()
 }
 $('clearTissue').onclick=()=>setTissue()
 function localizeControls(){
   if(isKnee)$('kneeDiagram').querySelector('small').textContent=tr('坐姿屈伸 · 髋屈曲 90°')
   $('jointTitle').textContent=tr(isWrist?'前臂旋转':isKnee?'膝关节控制':'肩部控制')
   $('neutral').title=tr(isWrist?'恢复前臂中立位':isKnee?'恢复坐姿，双膝屈曲 90°':'当前动作归零')
   $('neutral').setAttribute('aria-label',tr(isWrist?'恢复前臂中立位':isKnee?'恢复坐姿':'动作归零'))
   if(isKnee)$('rollTitle').textContent=tr('胫骨旋转微调')
   $('elevation').setAttribute('aria-label',tr(isWrist?'前臂旋转角度滑条':isKnee?'屈膝角度滑条':'抬臂角度'))
   $('handle').title=tr(isKnee?'拖动踝部屈伸膝盖':'拖动肘部控制上臂')
   $('handle').setAttribute('aria-label',$('handle').title)
   $('clavicleAngles').firstElementChild.firstChild.nodeValue=tr(isKnee?'髌骨屈曲':'锁骨上提')+' '
   $('clavicleAngles').lastElementChild.firstChild.nodeValue=tr(isKnee?'位移':'后旋')+' '
   $('clavicleAngles').title=tr(isKnee?'髌骨相对伸直位的角度变化与中心直线位移':'锁骨相对下垂位的角度变化')
   $('scapLabel').parentElement.title=tr(isKnee?'胫骨相对股骨的轴向旋转变化':'肩胛冈方向相对下垂位的变化')
   if(isKnee)items('.range-ends span').forEach((el,i)=>el.textContent=tr(['外旋','内旋'][i]))
   items('[data-side]').forEach((el,i)=>el.textContent=english?['Left','Both','Right'][i]:['左','双','右'][i]+(isWrist?'手':isKnee?'膝':'肩'))
   items('#key span').forEach((el,i)=>el.textContent=tr((isWrist?['桡骨','尺骨','腕骨']:isKnee?['髌骨','胫腓骨','股骨']:['肩胛骨','肱骨','锁骨'])[i]))
 }
 function leaveCase(){
   cancelEdit()
   if(joint)pause()
   // Each tab remembers its own controls. The shared meshes always start
   // from the registered atlas before a different case is applied.
   if(joint)body.reset()
   stool.visible=false
 }
 function show(key,baseMode,side,travel=false){
   leaveCase()
   joint=key;mode=baseMode;isKnee=key==='knee';isWrist=key==='wrist'
   anatomy=catalogs[key]
   state=states[key]
   const seen=state.visited
   state.visited=true
   state.frame=isKnee||isWrist||side?'close':'torso'
   if(side)state.side=side
   if(mode==='bone'||mode==='split')state.focus=''
   dir=(isWrist?state.e>=wristLimit:isKnee?state.e>0:state.e===180)?-1:1;dirty=true
   document.body.dataset.motion=key
   document.body.classList.add('in-motion')
   $('atlasHelp').hidden=true;$('motionHelp').hidden=false
   $('wristPanel').hidden=$('wristHelp').hidden=!isWrist
   $('elevation').removeAttribute('aria-valuetext')
   $('rotationDial').removeAttribute('aria-valuenow')
   $('kneeHelp').hidden=!isKnee;$('shoulderHelp').hidden=isKnee||isWrist
   for(const id of ['motions','globe-wrap','axes'])$(id).hidden=isKnee||isWrist
   $('kneeDiagram').hidden=!isKnee
   $('roll').closest('.roll-block').hidden=!isKnee
   localizeControls()
   pressed($('exitMotion'),false);chosen('joint',key)
   setPlay(!isWrist&&!isKnee&&!seen&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
   arrival=travel&&!state.playing&&!isWrist?{angle:state.e,roll:state.roll}:null
   display();sync();resize(true)
   faceJoint(true)
 }
 function hide(){
   leaveCase();stopTurn();joint=null
   $('motionHelp').hidden=true;$('atlasHelp').hidden=false
   document.body.classList.remove('in-motion')
   delete document.body.dataset.motion
   pressed($('exitMotion'),true);chosen('joint','')
   body.display(null,mode,'all','',false,false,'both')
 }
 const displayShoulder=shoulderDisplay(body.shoulderDomain.rows)
 function withSurface(draw){
   return joint==='shoulder'?displayShoulder(draw):draw()
 }
 const ray=new T.Raycaster(),mouse=new T.Vector2()
 function hitObject(e){
   const rect=canvas.getBoundingClientRect()
   mouse.set(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height)
   ray.setFromCamera(mouse,camera)
   // Let clicks pass through translucent sheets to the muscle below.
   return withSurface(()=>ray.intersectObjects(scene.children.filter(o=>o.isMesh&&o.visible&&
     !(o.userData.kneeLayer&&o.material.transparent&&!state.focus)),false).find(h=>mode!=='split'||!h.object.userData.mus||h.point.x<=0)?.object.userData)
 }
 function partId(hit){
   return isWrist?hit?.wristId:hit?.joint===joint?hit.part:null
 }
 function clickCanvas(e){
   const hit=hitObject(e)
   if(!hit){
     // A non-selectable bone or the seat is not empty space.
     if(state.focus&&!(stool.visible&&ray.intersectObject(stool,true).length))setTissue()
     return
   }
   const id=partId(hit)
   if(id)setTissue(state.focus===id?'':id)
 }
 let hoverTime=0
 canvas.addEventListener('pointerdown',()=>{label.hidden=true})
 canvas.addEventListener('pointermove',e=>{
   if(!joint||!(tags.bone||tags.muscle)||e.buttons||e.pointerType!=='mouse'||performance.now()-hoverTime<45)return
   hoverTime=performance.now()
   const id=partId(hitObject(e))
   label.hidden=!id||!tags[anatomy[id][0]==='bone'?'bone':'muscle']
   if(label.hidden)return
   label.textContent=partTitle(id)
   const r=canvas.getBoundingClientRect()
   label.style.left=clamp(e.clientX-r.left+12,5,w-label.offsetWidth-6)+'px'
   label.style.top=Math.max(4,e.clientY-r.top-36)+'px'
 })
 canvas.addEventListener('pointerleave',()=>{label.hidden=true})

 items('[data-rotator]').forEach(b=>b.onclick=()=>setTissue(state.focus===b.dataset.rotator?'':b.dataset.rotator))
 items('[data-motion]').forEach(b=>b.onclick=()=>edit(planeLevel(b.dataset.motion),()=>{
   setMode(b.dataset.motion)
   reframe()
   if(state.mode!=='free')setPlay(true)
 }))
 items('[data-frame]').forEach(b=>b.onclick=()=>frameJoint(b.dataset.frame))
 items('[data-side]').forEach(b=>b.onclick=()=>{
   state.side=b.dataset.side;chosen('side',state.side)
   if(state.side==='both')state.p=Math.min(90,state.p)
   dirty=true;reframe();sync();display()
   if(shot)faceJoint()
   else if(isKnee&&Math.abs(Math.abs(controls.getAzimuthalAngle())-Math.PI*.34)<.07)setCamera('oblique')
   else if(Math.abs(Math.cos(controls.getAzimuthalAngle()))<.08)setCamera('profile')
 })
 $('sequence').onclick=()=>{state.auto=!state.auto;pressed($('sequence'),state.auto);if(state.auto){setCamera('back');setPlay(true)}}
 $('neutral').onclick=()=>{cancelEdit();pause();state.e=isKnee?90:0;state.p=Math.min(90,state.p);state.roll=0;dir=isKnee?-1:1;dirty=true;sync()}
 $('zeroRoll').onclick=()=>{cancelEdit();state.roll=0;dirty=true;sync()}
 $('elevation').oninput=e=>{pause();changeAngle(Number(e.target.value))}
 $('roll').oninput=e=>{
   if(!isKnee)return
   pause()
   const value=Number(e.target.value)
   edit(legMask(state.e,value),()=>{state.roll=value;dirty=true;sync()})
 }
 $('play').onclick=()=>setPlay(!state.playing)
 $('speed').onclick=()=>{
   const speeds=[1,.5,.25,1.5]
   state.speed=speeds[(speeds.indexOf(state.speed)+1)%speeds.length]
   $('speed').textContent=state.speed+'×'
 }

 const dial=$('hinge'),entry=$('flexion')
 const pick=e=>{
   const r=dial.getBoundingClientRect(),x=(state.side==='l'?r.right-e.clientX:e.clientX-r.left)*220/r.width-85,y=(e.clientY-r.top)*175/r.height-46
   if(x*x+y*y>64)changeAngle(Math.round(Math.atan2(Math.max(0,y),x)*180/Math.PI))
 }
 drag(dial,pick,pick)
 dial.onkeydown=e=>{
   if(!e.key.startsWith('Arrow'))return
   e.preventDefault();changeAngle(Math.round(state.e)+(['ArrowUp','ArrowLeft'].includes(e.key)?1:-1)*(e.shiftKey?5:1))
 }
 entry.onfocus=()=>{pause();entry.select()}
 entry.onkeydown=e=>{if(e.key==='Enter')entry.blur()}
 entry.onchange=()=>{if(Number.isFinite(entry.valueAsNumber))changeAngle(entry.valueAsNumber);entry.value=Math.round(state.e)}
 $('less').onclick=()=>changeAngle(Math.round(state.e)-1)
 $('more').onclick=()=>changeAngle(Math.round(state.e)+1)

 setupAxes();setupDrag();setupWrist(drag,changeAngle,pause)
 return {withSurface,prepare,savedMask,cancelEdit,show,hide,render,resize,pause,settle,
   get active(){return !!joint},
   get playing(){return !!joint&&state.playing},
   get angle(){return state.e},
   get side(){return state.side},
   get joint(){return joint},
   setMode(value){mode=value;if(mode==='bone'||mode==='split')state.focus='';display()},
   home(){frameJoint(isKnee||isWrist?'all':'torso')},
   refocus(){if(isKnee||isWrist)frameJoint('close')},
   get zoom(){return camera.zoom/framingZoom},
   labels,clickCanvas,refresh:display,
   localize(){
     localizeControls()
     $('ticks').dataset.range=''
     $('rotationDial').removeAttribute('aria-valuenow')
     $('play').setAttribute('aria-label',tr(state.playing?'暂停':'播放'))
     display()
     sync()
   },
   get left(){return !!joint&&state.side==='l'},
   get focused(){return state.focus},
   get labelArea(){return {inset:(w-modelWidth)/2+12,top:cy-room/2+32,bottom:cy+room/2-25}},
   selectPart(obj){
     const id=isWrist?obj.userData.wristId:obj.userData.part
     if(id)setTissue(state.focus===id?'':id)
   },
   partName(obj){return isWrist?obj.userData.wristId&&anatomy[obj.userData.wristId][1]:obj.userData.joint===joint&&obj.userData.partName},
   inspect(obj){
     pause()
     const side=obj.name.endsWith('.l')?'l':'r'
     const part=isWrist?obj.userData.wristId:obj.userData.part
     if(state.side!==side)document.querySelector('[data-side="'+side+'"]').click()
     setTissue(part)
   },
   save,help(){pause();$('guide').showModal()}
 }
function save(drawLabels){
 pause()
 const out=document.createElement('canvas')
 const ratio=canvas.width/w,ctx=out.getContext('2d')
 out.width=Math.round(modelWidth*ratio);out.height=Math.round(room*ratio)
 drawGround(ctx,out.width,out.height)
 for(const layer of [canvas,$('trace')])ctx.drawImage(layer,out.width/2-cx*ratio,out.height/2-cy*ratio)
 drawLabels?.(ctx,ratio,out.width/2-cx*ratio,out.height/2-cy*ratio)
 ctx.fillStyle='#594d46';ctx.font='20px Microsoft YaHei'
 ctx.fillText($('angleTitle').textContent+' '+$('angle').textContent+(isWrist?'   ·   '+tr(({r:'右手',l:'左手',both:'双手'})[state.side]):'   ·   '+$('scapLabel').textContent+(english?' ≈ ':' 约')+$('upward').textContent),18,32,out.width-36)
 ctx.font='15px Georgia';ctx.fillText('Z-Anatomy / BodyParts3D · CC BY-SA 4.0',18,out.height-14)
 const filename=tr(isWrist?'手腕旋转':isKnee?'膝盖运动':'肩胛骨运动')+'-'+$('angleTitle').textContent+(english?' ':'')+$('angle').textContent+'-'+tr(styleNames[rendering.style])+'.png'
 out.toBlob(blob=>{
   const link=document.createElement('a');link.href=URL.createObjectURL(blob)
   link.download=filename
   link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000)
 })
}

}
