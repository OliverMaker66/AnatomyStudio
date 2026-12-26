import {english,tr,initLanguage} from './i18n.js'
import {surfaceMode,styleNames} from './appearance.js'
import {createIllustration,drawGround} from './illustration.js'
import {createTravel} from './travel.js'
import {createMotionLabels} from './motion-labels.js'
import {createVisibilityMap,detailLayout,armFocus} from './detail-labels.js'
import {setupFinder} from './finder.js'
import {bindBody} from './body-rig.js'
import {createMotion} from './motion.js'
import * as T from 'three'
import {OrbitControls} from './vendor/OrbitControls.js'
import {loadModel} from './model.js'
import {regions,place,singleLimb,inRegion} from './regions.js'
import {groups,names,identify} from './anatomy.js'
import {icon} from './icons.js'
import {showLoad} from './load-progress.js'

const $=id=>document.getElementById(id)
const all=q=>[...document.querySelectorAll(q)]
const pressed=(el,on)=>el.setAttribute('aria-pressed',String(on))
const clamp=T.MathUtils.clamp
const V=T.Vector3
let toastId
function tell(msg){
  clearTimeout(toastId)
  $('toast').textContent=tr(msg)
  $('toast').hidden=false
  toastId=setTimeout(()=>$('toast').hidden=true,2100)
}
$('help').onclick=()=>$('guide').showModal()
$('dismiss').onclick=()=>$('guide').close()
for(const dialog of all('dialog'))dialog.onclick=e=>{
  const r=dialog.getBoundingClientRect()
  if(e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dialog.close()
}
const drawer=matchMedia('(max-width:800px),(max-height:580px)')
function fold(on){
  document.body.classList.toggle('folded',on)
  $('unfold').setAttribute('aria-expanded',String(!on))
  document.querySelector('main').inert=drawer.matches&&!on
}
fold(drawer.matches)
drawer.onchange=()=>fold(drawer.matches)
$('fold').onclick=$('scrim').onclick=()=>{fold(true);$('unfold').focus()}
$('unfold').onclick=()=>{fold(false);$('fold').focus()}
$('regions').innerHTML=regions.map(([label],i)=>'<button aria-pressed="'+(i===0)+'"><img draggable="false" src="'+new URL('./assets/region'+i+'.webp',import.meta.url)+'" alt="">'+label+'</button>').join('')

const language=initLanguage()
const stopAtlas=showLoad($('loading'),()=>tr('正在加载人体模型'),'atlas')

// Measure the exact face used for English labels. Split unusually long
// names at a word boundary only when they would crowd the model.
const pen=document.createElement('canvas').getContext('2d')
const sizes=new Map()
function labelSize({cn,en},mobile,width){
 if(!english)return {text:cn,width:cn.length*(mobile?12:15)+4}
 const limit=Math.min(mobile?160:280,width*(mobile ? .30 : .32))
 const key=[en,mobile,limit].join()
 if(sizes.has(key))return sizes.get(key)
 pen.font='bold '+(mobile?12:14)+'px Arial'
 const measure=s=>Math.ceil(pen.measureText(s).width)+4
 let text=en,w=measure(en)
 if(w>limit)for(let i=en.indexOf(' ');i>0;i=en.indexOf(' ',i+1)){
   const left=en.slice(0,i),right=en.slice(i+1)
   const split=Math.max(measure(left),measure(right))
   if(split<w){w=split;text=left+'\n'+right}
 }
 const size={text,width:w}
 sizes.set(key,size)
 return size
}

async function start(){
 const stage=$('stage'),canvas=$('model')
 const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:false,depth:false,preserveDrawingBuffer:true})
 const paint=createIllustration(renderer)
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,12000)
 const controls=new OrbitControls(camera,canvas)
 controls.enableDamping=false
 controls.screenSpacePanning=true
 controls.zoomToCursor=true
 controls.rotateSpeed=.8
 controls.zoomSpeed=1.3
 controls.minZoom=.42
 controls.maxZoom=20
 const parts=await loadModel(),body=await bindBody(parts),lookup=new Map(parts.map(o=>[o.name,o]))
 scene.add(...parts,...body.kneeLayers.meshes)
 let area=0,mode='split',selected=null,solo=false,width,height,mobile,short,top,bottom,span
 const tags={bone:true,muscle:true}
 const tagButtons=all('[data-label-kind]')
 const enabled=obj=>obj.userData.mus?tags.muscle:tags.bone
 let frame=0,tween=null,last=0,marks=[],markKey='',visible=[],shadow
 let originalView=null
 const ray=new T.Raycaster()
 const tints={real:false,sketch:false,line:true}
 const rendering={style:'real',get colour(){return tints[this.style]}}
 const motion=createMotion({body,scene,camera,canvas,controls,redraw:invalidate,setDisplay,turn,stopTurn,tags,rendering})
 const travel=createTravel(camera,controls,stage)
 function finishTravel(){
   if(!travel.active)return
   travel.end()
   motion.settle()
   invalidate()
 }
 // A new tab can redirect a running shot. Other input takes control immediately.
 document.addEventListener('pointerdown',e=>{
   if(!e.target.closest('.modes,.render-choice,#boneColor,#language'))finishTravel()
 },true)
 canvas.addEventListener('wheel',finishTravel,{passive:true})
 document.addEventListener('keydown',e=>{
   if(!/^[qe]$/i.test(e.key)&&(!e.target.closest('.modes,.render-choice,#boneColor,#language')||!['Enter',' '].includes(e.key)))finishTravel()
 },true)
 let limbSide='r',preferredMode=mode
 const switchSide=$('limbSide')
 function limbName(side){
   const right=side==='r'
   return english?(right?'Right ':'Left ')+tr(regions[area][0]).toLowerCase()
     :(right?'右':'左')+regions[area][0].replace('部','')
 }
 function syncSide(){
   switchSide.hidden=!singleLimb(area)
   if(switchSide.hidden)return
   const current=limbName(limbSide),other=limbName(limbSide==='r'?'l':'r')
   switchSide.lastElementChild.textContent=current
   switchSide.title=english?'Switch to '+other.toLowerCase():'切换到'+other
   switchSide.setAttribute('aria-label',current+' · '+switchSide.title)
 }
 function setDisplay(next){
   preferredMode=next
   // Split compares the two halves of the body. Preserve that preference
   // outside the limb view without clipping the left limb's muscles.
   mode=singleLimb(area)&&next==='split'?'muscle':next
   all('[data-mode]').forEach(b=>{
     b.hidden=singleLimb(area)&&b.dataset.mode==='split'
     pressed(b,b.dataset.mode===mode)
   })
 }
 function setArea(i){
   area=i
   anchors.clear();spot=null
   syncSide()
   setDisplay(preferredMode)
   $('currentArea').textContent=tr(regions[i][0])
   all('#regions button').forEach((b,index)=>pressed(b,index===i))
 }
 const joints={shoulder:['肩部','肩胛运动'],knee:['膝部','膝盖运动'],wrist:['前臂','手腕旋转']}
 const prepared=new Set()
 // Quick switches reuse the in-memory tables. Longer absences leave the
 // compressed data in the browser cache and free the decoded arrays.
 const expiry=new Map()
 function expireInactive(){
   for(const joint of Object.keys(joints)){
     if(joint===motion.joint||joint===pendingJoint?.joint||!prepared.has(joint)){
       clearTimeout(expiry.get(joint))
       expiry.delete(joint)
     }else if(!expiry.has(joint)){
       expiry.set(joint,setTimeout(()=>{
         expiry.delete(joint)
         if(joint===motion.joint||joint===pendingJoint?.joint)return
         body.releaseView(joint)
         prepared.delete(joint)
       },20000))
     }
   }
 }
 // Do not start the camera shot with a lower-quality surface while the
 // local FEM data is loading. A newer tab choice cancels the pending shot.
 let pendingJoint=null
 function cancelJoint(){
   if(!pendingJoint)return
   clearTimeout(pendingJoint.timer)
   pendingJoint.stop()
   pendingJoint=null
   $('loading').hidden=true
 }
 async function openJoint(joint,side,initial=false){
   cancelJoint()
   motion.cancelEdit()
   if(motion.joint===joint){finishTravel();motion.refocus();return}
   if(!prepared.has(joint)){
     const [part,title]=joints[joint]
     const stop=showLoad($('loading'),()=>english?'Loading '+tr(part)+' muscles':'正在加载'+part+'肌肉数据',joint,motion.savedMask(joint))
     const request={joint,stop,timer:setTimeout(()=>$('loading').hidden=false,180)}
     pendingJoint=request
     try{await motion.prepare(joint);prepared.add(joint)}
     catch(err){console.warn('Motion data unavailable',err)}
     if(request!==pendingJoint){expireInactive();return}
     cancelJoint()
     if(!prepared.has(joint)){
       if(initial)history.replaceState(null,'',location.pathname)
       tell(english?'Could not load '+tr(part)+' muscles. Select '+tr(title)+' to retry.':part+'肌肉数据加载失败，请点击「'+title+'」重试')
       return
     }
   }
   if(!initial)travel.begin(joint)
   motion.settle()
   tween=null;if(!motion.active){
     clearSelection(false)
     setArea(0)
     for(const o of parts)o.position.set(0,0,0)
   }
   if(drawer.matches)fold(true)
   $('currentArea').textContent=tr('动作设置')
   $('sidebar').scrollTop=0
   motion.show(joint,mode,side,travel.active)
   expireInactive()
   history.replaceState(null,'',location.pathname+'?motion='+joint)
 }
 function leave(){
   cancelJoint()
   if(!motion.active)return
   travel.begin('atlas')
   motion.settle()
   if(drawer.matches)fold(true)
   $('currentArea').textContent=tr(regions[area][0])
   motion.hide()
   expireInactive()
   history.replaceState(null,'',location.pathname)
   anchors.clear();projection();updateVisibility()
   home(true)
 }
 $('exitMotion').onclick=leave
 all('[data-joint]').forEach(b=>b.onclick=()=>openJoint(b.dataset.joint))
 const tabs=all('.modes [aria-pressed]')
 function cycle(delta){
   const current=tabs.findIndex(b=>pendingJoint?b.dataset.joint===pendingJoint.joint:b.getAttribute('aria-pressed')==='true')
   tabs[(current+delta+tabs.length)%tabs.length].click()
 }
 all('[data-cycle]').forEach(button=>button.onclick=()=>cycle(Number(button.dataset.cycle)))
 $('help').onclick=()=>motion.active?motion.help():$('guide').showModal()
 function invalidate(){if(!frame)frame=requestAnimationFrame(draw)}
 function projection(){
   const region=regions[area]
   const room=height-top-bottom
   const fraction=singleLimb(area)&&mobile ? .65 : .54
   const available=area===0?width-(mobile?16:148):Math.max(width-480,width*fraction)
   const scale=Math.max(region[4]/room,region[5]/available)
   span=height*scale
   camera.left=-width*scale/2;camera.right=width*scale/2
   camera.top=span/2;camera.bottom=-span/2
   updateFraming()
   markKey=''
   invalidate()
 }
 // Reserve the detail panel only for explicit focus and isolation.
 function updateFraming(){
   let right=0,below=0
   if(originalView&&selected){
     const info=$('info').getBoundingClientRect(),rect=stage.getBoundingClientRect()
     if(drawer.matches&&!matchMedia("(max-height:580px)").matches)below=rect.bottom-info.top-bottom+14
     else right=Math.max(0,rect.right-info.left-width*.13)
   }
   camera.setViewOffset(width,height,right/2,(bottom+below-top)/2,width,height)
   camera.updateProjectionMatrix()
   return Math.min(height-top-bottom-below,width-right)
 }
 function pixelRatio(moving){
   const requested=moving?Math.min(1.25,devicePixelRatio):Math.min(2,Math.max(1.4,devicePixelRatio))
   return Math.min(requested,Math.sqrt(9000000/Math.max(1,width*height)))
 }
 function resize(){
   sizes.clear()
   width=stage.clientWidth;height=stage.clientHeight
   mobile=drawer.matches||width<650
   short=height<470
   top=short?12:mobile?60:Math.max(24,height*.045)
   bottom=short?50:mobile?70:Math.max(70,height*.10)
   renderer.setPixelRatio(pixelRatio(motion.playing||travel.active))
   renderer.setSize(width,height,false)
   if(motion.active)motion.resize()
   else projection()
 }
 function updateVisibility(){
   visible=[]
   for(const o of parts){
     const inside=place(o,area,limbSide),d=o.userData
     const showMuscle=mode==='muscle'||mode==='ghost'||(mode==='split'&&d.x0<0)
     o.visible=solo ? o===selected||(!d.mus&&!!selected.userData.mus&&inside)
                    : inside&&(!d.mus||showMuscle)
     const u=o.material.uniforms
     u.split.value=mode==='split'&&!solo?1:0
     u.selected.value=o===selected&&!solo?1:0
     u.isolated.value=solo&&o===selected&&d.mus?1:0
     u.study.value=0
     surfaceMode(o,rendering.style,rendering.colour,mode==='ghost')
     if(o.visible)visible.push(o)
   }
   markKey=''
   invalidate()
 }

 function aim(az,el,center=controls.target,zoom=camera.zoom,instant=false){
   const a=controls.getAzimuthalAngle(),e=Math.PI/2-controls.getPolarAngle()
   const turn=Math.atan2(Math.sin(az-a),Math.cos(az-a))
   tween={start:performance.now(),a,e,turn,el,from:controls.target.clone(),to:center.clone(),z:camera.zoom,zoom:clamp(zoom,.42,20),duration:instant||matchMedia('(prefers-reduced-motion:reduce)').matches?0:330}
   invalidate()
 }
 function home(instant=false){
   const [,x,y,z]=regions[area]
   aim(0,area===6?1.03:area===4?.12:0,new V(x,y,z),1,instant)
 }
 // Navigation is shared by the atlas, animation player and orientation cube.
 function stopTurn(){tween=null}
 function turn(az,el,instant=false){
   aim(az,el,controls.target,camera.zoom,instant)
 }
 function goFace(id){
   if(id==='oblique'){
     turn((motion.left?1:-1)*Math.PI*.34,.10)
     return
   }
   const elev=id>3?(id===4?1.569:-1.569):area===6?1.03:0
   turn(id>3?0:id*Math.PI/2,elev)
 }
 function zoom(factor){
   tween=null
   camera.zoom=clamp(factor?camera.zoom*factor:1,.42,20)
   camera.updateProjectionMatrix()
   invalidate()
 }
 function project(v){
   const n=v.clone().project(camera)
   return [(n.x+1)*width/2,(1-n.y)*height/2]
 }
 const anchors=new Map()
 const sampleVisibility=createVisibilityMap()
 const motionLabels=createMotionLabels(parts,motion)
 let frameMuscles=[],spot=null
 canvas.addEventListener('wheel',e=>{
   const rect=stage.getBoundingClientRect()
   spot={x:e.clientX-rect.left,y:e.clientY-rect.top}
 },{passive:true})
 canvas.addEventListener('pointermove',e=>{if(e.buttons)spot=null})
 controls.addEventListener('start',()=>{spot=null})
 const labelCache=new Map()
 function detailed(level){
   const bounds=stage.getBoundingClientRect()
   const localBottom=id=>$(id).getBoundingClientRect().bottom-bounds.top
   const exportArea=motion.active?motion.labelArea:null
   const safeTop=Math.max(top,exportArea?.top||0,localBottom('search')+6,
     singleLimb(area)&&width<=660&&tags.muscle?localBottom('search')+43:0,
     motion.active&&!$('key').hidden?localBottom('key')+5:0,
     motion.active&&!$('tissueInfo').hidden?localBottom('tissueInfo')+5:0)
   const safeEnd=exportArea?.bottom??(height-bottom)
   const inset=Math.max(exportArea?.inset||0,width<=660?9:Math.ceil(bounds.right-document.querySelector('.tools').getBoundingClientRect().left)+8)
   const sampleTop=motion.active?Math.max(16,safeTop-85):Math.min(top,safeTop)
   let arm=null,records,local
   if(motion.active){
     const projected=motionLabels(camera,width,height,sampleTop,safeEnd,mode,tags,spot)
     records=projected.records
     local=projected.local
   }else{
     const sample=list=>sampleVisibility(list,camera,width,height,sampleTop,safeEnd,spot)
     // Sample the full scene last so it owns the coverage map used for text.
     const bones=mode==='ghost'&&tags.bone?sample(visible.filter(o=>!o.userData.mus)):null
     records=sample(visible)
     const eligible=records.filter(r=>enabled(r.obj)&&(!bones||r.obj.userData.mus))
     if(bones)eligible.push(...bones)
     arm=area===3||area===4||level>.12?armFocus(eligible,Math.min(90,width*.12)):null
     local=arm||eligible
   }
   frameMuscles=(motion.active?records:local).filter(r=>r.obj.userData.mus)
   $('inFrame').hidden=!tags.muscle||!frameMuscles.length||motion.active&&(level===0||!!motion.focused)
   const scope=tr('视野肌肉')+' · '+frameMuscles.length
   if($('inFrame').textContent!==scope)$('inFrame').textContent=scope
   const previous=motion.playing?new Map(marks.map(m=>[m.obj,m.side])):null
   const upcoming=detailLayout(local,{arm,previous,moving:motion.active,mode:tags.muscle?mode:'bone',width,height,top:safeTop,bottom:safeEnd,inset,level,mobile,measure:labelSize,english})
   if(markKey!=='detail'){
     $('labels').replaceChildren();$('lines').replaceChildren()
     markKey='detail'
   }
   const keep=new Set(upcoming.map(m=>m.obj))
   for(const m of marks)if(!keep.has(m.obj)){m.el.remove();m.line.remove()}
   marks=upcoming
   for(const m of marks){
     const {obj,side,x,y,tx,ty}=m
     if(!labelCache.has(obj)){
       const el=document.createElement('button')
       el.append(document.createElement('span'))
       el.onclick=()=>{
         if(motion.active)motion.selectPart(obj)
         else select(obj)
       }
       const line=document.createElementNS('http://www.w3.org/2000/svg','g')
       line.innerHTML='<path/><circle class="'+(obj.userData.mus?'red':'')+'"/>'
       for(const event of ['pointerenter','pointerleave','focus','blur'])el.addEventListener(event,()=>{
         line.classList.toggle('active',el.matches(':hover,:focus-visible'))
       })
       labelCache.set(obj,{el,line})
     }
     const {el,line}=labelCache.get(obj)
     m.el=el;m.line=line
     el.disabled=motion.active&&!motion.partName(obj)
     line.classList.toggle('deep',!!m.deep)
     el.className='label detailed'+(side<0?' west':'')
     if(el.firstChild.textContent!==m.text)el.firstChild.textContent=m.text
     el.style.left=tx+'px';el.style.top=ty+'px'
     line.firstChild.setAttribute('d',m.path)
     line.lastChild.setAttribute('cx',x);line.lastChild.setAttribute('cy',y);line.lastChild.setAttribute('r',mobile?3:3.7)
     if(!el.isConnected){$('labels').append(el);$('lines').append(line)}
   }

   const darkMuscles=rendering.style!=='line'&&!rendering.colour
   for(const m of marks){
     const w=m.el.offsetWidth,h=m.el.offsetHeight
     m.lightLine=darkMuscles&&records.muscleCoverage(m.tx-(m.side<0?w:0),m.ty-h/2,w,h)>=.45
   }
   for(const m of marks){
     m.line.classList.toggle('on-muscle',m.lightLine)
   }
 }
 function labelLayout(az,el){
   const threshold=motion.active?1.2:area?1.12:1.38
   const zoom=motion.active?motion.zoom:camera.zoom
   const detail=motion.active||zoom>threshold
   const show=(tags.bone||tags.muscle)&&!selected&&height>295&&
     (detail||Math.abs(el)<1.28)&&!travel.active
   $('labels').style.display=$('lines').style.display=show?'':'none'
   $('inFrame').hidden=true
   if(!show)return
   if(detail){
     const level=clamp((zoom-threshold)/(area?1.2:2.2),0,1)
     detailed(level)
   }else layout(az,el)
 }
 function drawLabels(ctx,ratio=1,dx=0,dy=0){
   if($('labels').style.display==='none')return
   ctx.save();ctx.translate(dx,dy);ctx.scale(ratio,ratio)
   for(const m of marks.filter(m=>m.show)){
     if(m.deep)ctx.setLineDash([4,4])
     ctx.strokeStyle=m.lightLine?'#fff9ebc9':'#736e66';ctx.lineWidth=1;ctx.stroke(new Path2D(m.path))
     if(m.deep)ctx.setLineDash([])
     ctx.beginPath();ctx.arc(m.x,m.y,3.8,0,Math.PI*2);ctx.fillStyle=m.obj.userData.mus?'#ac4d35':'#725e49';if(!m.deep)ctx.fill()
     ctx.strokeStyle='white';ctx.lineWidth=1.5;ctx.stroke()
     if(m.deep){ctx.strokeStyle='#8c581b';ctx.lineWidth=1;ctx.stroke()}
     const style=getComputedStyle(m.el),lines=m.text.split('\n')
     ctx.textAlign=m.side<0?'right':'left';ctx.fillStyle='#000';ctx.textBaseline='middle'
     ctx.strokeStyle='#ffffffb3';ctx.lineWidth=2;ctx.lineJoin='round'
     ctx.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily
     lines.forEach((s,i)=>{
       const y=m.ty+(i-(lines.length-1)/2)*parseFloat(style.lineHeight)
       ctx.strokeText(s,m.tx,y);ctx.fillText(s,m.tx,y)
     })
   }
   ctx.restore()
 }
 function anchor(obj,k,side,rear){
   const code=obj.name+k+side+rear
   if(!anchors.has(code)){
     const pos=obj.geometry.attributes.position
     const {x0,x1,y0,y1,z0,z1}=obj.userData
     const y=names[k][3]??(y0+y1)*.5
     const x=x0<0&&x1>0?side*(x1-x0)*.23:(x0+x1)*.5
     let min=Infinity,idx=0
     for(let i=0;i<pos.count;i++){
       const metric=Math.abs(pos.getY(i)-y)*1.5+Math.abs(pos.getX(i)-x)*.54+Math.abs(pos.getZ(i)-(rear?z0:z1))*.72
       if(metric<min){min=metric;idx=i}
     }
     anchors.set(code,idx)
   }
   return new V().fromBufferAttribute(obj.geometry.attributes.position,anchors.get(code)).applyQuaternion(obj.quaternion).add(obj.position)
 }
 function makeMarks(rear,sideView,az){
   const key=[mode,area,limbSide,rear,sideView,Math.sin(az)>0,mobile,tags.bone,tags.muscle].join()
   if(markKey===key)return
   markKey=key;marks=[]
   $('labels').replaceChildren();$('lines').replaceChildren()
   const set=groups[area][+rear]
   const layer=mode==='ghost'&&tags.bone!==tags.muscle?(tags.bone?'bone':'muscle'):mode
   for(const side of [-1,1]){
     const bodySide=sideView&&!singleLimb(area)?Math.sign(Math.sin(az)):rear?-side:side
     const isMus=layer==='muscle'||((layer==='split'||layer==='ghost')&&bodySide<0)
     const second=sideView?side>0:layer==='bone'?bodySide<0:layer==='muscle'&&bodySide>0
     const keys=set[(isMus?0:2)+Number(second)].split(' ')
     for(const [i,k] of keys.entries()){
       const [name,cn,en]=names[k]
       const suffix=singleLimb(area)?limbSide:bodySide<0?'r':'l'
       const obj=lookup.get(name+'.'+suffix)||lookup.get(name)
       if(!obj?.visible||!enabled(obj)||marks.some(v=>v.obj===obj))continue
       if(sideView&&(i%2===1&&keys.length>3))continue
       const el=document.createElement('button')
       el.className='label'+(side<0?' west':'')
       const {text}=labelSize({cn,en},mobile,width)
       el.append(document.createElement('span'))
       el.firstChild.textContent=text
       el.onclick=()=>select(obj)
       $('labels').append(el)
       const line=document.createElementNS('http://www.w3.org/2000/svg','g')
       for(const event of ['pointerenter','pointerleave','focus','blur'])el.addEventListener(event,()=>{
         line.classList.toggle('active',el.matches(':hover,:focus-visible'))
       })
       line.innerHTML='<path/><circle r="'+(mobile?3.4:4.1)+'" class="'+(obj.userData.mus?'red':'')+'"/>'
       $('lines').append(line)
       marks.push({obj,el,line,side,text,point:anchor(obj,k,bodySide,rear),w:el.offsetWidth,i,count:keys.length})
     }
   }
 }
 function layout(az,el){
   const sideView=Math.abs(Math.cos(az))<.47
   makeMarks(Math.cos(az)<-.01,sideView,az)
   const half=(height-top-bottom)/2
   const sep=mobile||short?37:Math.min(83,half*.25)
   for(const m of marks){
     const [x,y]=project(m.point)
     m.x=x;m.y=y
   }
   // The label lists originally described a pair. Distribute the visible
   // landmarks of one limb across both margins, including after rotation.
   if(singleLimb(area)){
     const sorted=marks.slice().sort((a,b)=>a.x-b.x)
     const pivot=Math.floor(sorted.length/2)
     sorted.forEach((m,i)=>{
       const middle=i===pivot&&sorted.length%2===1
       m.side=i<pivot||(middle&&m.x<width/2) ? -1 : 1
       m.el.classList.toggle('west',m.side<0)
     })
   }
   for(const side of [-1,1]){
     const inset=width<=660?9:singleLimb(area)&&side>0?82:22
     const items=marks.filter(m=>m.side===side).sort((a,b)=>a.y-b.y)
     let next=top+(mobile?14:18)
     const near=mobile&&!short?width*.32:Math.max(half*.53,Math.min(width*.222,half*.86))
     const clearance=[0,90,230,142,72,114,88][area]*height/span
     const margin=mobile&&!short?12:28
     const reach=Math.max(near,clearance+margin)
     const labelWidth=Math.max(0,...items.map(m=>m.w))
     const extent=Math.min(reach,width/2-inset-labelWidth)
     if(side<0){
       const quick=document.querySelector('.quick').getBoundingClientRect()
       const bounds=stage.getBoundingClientRect()
       if(width/2-extent-labelWidth<quick.right-bounds.left+8)
         next=Math.max(next,quick.bottom-bounds.top+(mobile?14:24))
     }
     for(let j=0;j<items.length;j++){
       const m=items[j],{x,y,line,el}=m
       const distance=english?Math.min(reach,width/2-inset-m.w):extent
       const end=width/2+side*distance
       const space=(end-x)*side
       const ok=x*side-width/2*side>-width*.16&&space>(mobile?6:18)&&y>=top-6&&y<=height-bottom+8&&x>5&&x<width-5&&distance>0
       m.show=ok
       el.hidden=!ok;line.style.display=ok?'':'none'
       if(!ok)continue
       let dy=0
       if(!area&&!sideView){
         dy=(m.i/Math.max(1,m.count-1)-.5)*half*.29
         if(m.i===0&&y<top+half*.18)dy=0
       }else if(items.length>1||!singleLimb(area))dy=(j/Math.max(1,items.length-1)-.5)*half*.32
       m.ty=clamp(y+dy,next,height-bottom-(mobile?0:8))
       m.tx=end
       next=m.ty+sep
     }
     let limit=height-bottom-(mobile?2:8)
     for(const m of items.filter(m=>m.show).reverse()){
       m.ty=Math.min(limit,m.ty);limit=m.ty-sep
       const {x,y,tx,ty,el,line}=m
       el.style.left=tx+'px';el.style.top=ty+'px'
       const gap=mobile?5:12
       const bend=x+(tx-side*gap-x)*.44
       m.path='M'+x+' '+y+' L'+bend+' '+ty+' H'+(tx-gap*side)
       line.firstChild.setAttribute('d',m.path)
       line.lastChild.setAttribute('cx',x);line.lastChild.setAttribute('cy',y)
     }
   }
 }
 const views=all('[data-view]')
 const diagnostics=new URLSearchParams(location.search).has('perf')?document.createElement('output'):null
 if(diagnostics){
   diagnostics.style.cssText='position:fixed;bottom:3px;left:4px;z-index:80;background:#faf8f2;color:#64564a;padding:6px;font-size:12px;pointer-events:none'
   document.body.append(diagnostics)
 }
 let fullRatio=true,begin=0,frames=0,cost=0,submit=0
 function draw(now){
   frame=0
   const progress=travel.advance(now)
   const moving=travel.active||motion.playing
   if(travel.active)invalidate()
   if(fullRatio===moving){
     fullRatio=!moving
     renderer.setPixelRatio(pixelRatio(moving))
   }
   if(tween){
     const t=tween,s=t.duration?clamp((now-t.start)/t.duration,0,1):1,f=s*s*(3-2*s)
     const a=t.a+t.turn*f,e=T.MathUtils.lerp(t.e,t.el,f)
     controls.target.lerpVectors(t.from,t.to,f)
     camera.position.setFromSphericalCoords(4000,Math.PI/2-e,a).add(controls.target)
     camera.zoom=T.MathUtils.lerp(t.z,t.zoom,f)
     camera.updateProjectionMatrix()
     if(s>=1)tween=null
   }
   controls.update(Math.min((now-last)/1000,.06));last=now
   const az=controls.getAzimuthalAngle(),el=Math.PI/2-controls.getPolarAngle()
   $('cube').style.transform='rotateX('+(-.31-el)+'rad) rotateY('+(-.4-az)+'rad)'
   const oblique=Math.abs(Math.abs(az)-Math.PI*.34)<.07&&Math.abs(el-.10)<.08
   views.forEach((b,i)=>pressed(b,b.dataset.view==='oblique'?oblique:Math.cos(az-i*Math.PI/2)>.995&&Math.abs(el)<1.25))
   if(tween)invalidate()
   if(motion.active){
     const t=performance.now()
     motion.render(now,progress)
     const updated=performance.now()
     motion.withSurface(()=>{
       paint(scene,travel.compose(progress),rendering)
       labelLayout(az,el)
     })
     if(diagnostics&&motion.playing){
       if(!begin||now-begin>3000){begin=now;frames=cost=submit=0}
       frames++;cost+=updated-t;submit+=performance.now()-updated
       if(now-begin>1000){
         diagnostics.value=Math.round((frames-1)*1000/(now-begin))+(english?' FPS · Update ':' FPS · 更新 ')+(cost/frames).toFixed(1)+(english?' ms · Submit ':' ms · 提交 ')+(submit/frames).toFixed(1)+' ms · '+renderer.info.render.calls+(english?' draws':' 次绘制')
         begin=0
       }
     }else begin=0
     return
   }
   paint(scene,travel.compose(progress),rendering)
   labelLayout(az,el)
   const [x,y]=project(new V(0,7,15))
   shadow=(!area||area===5||area===6)&&!solo&&Math.abs(el)<.55?{x,y,w:height/span*(area?220:515)*camera.zoom}:null
   $('shadow').hidden=!shadow
   if(shadow)Object.assign($('shadow').style,{left:x+'px',top:y+'px',width:shadow.w+'px'})
 }
 function select(o){
   if(!o){if(selected)clearSelection();return}
   if(solo)return
   selected=o
   selectionText(o)
   $('info').hidden=false
   for(const b of tagButtons)pressed(b,false)
   updateVisibility()
 }
 function selectionText(o){
   const joint=o.userData.wrist&&!/brachialis|triceps|^Humerus/i.test(o.name)?'wrist':o.userData.joint
   const study=$('studyPart')
   study.hidden=!joint
   study.textContent=joint?tr(joints[joint][1])+(english?' close-up':'特写'):''
   study.onclick=()=>openJoint(joint,o.name.endsWith('.l')?'l':'r')
   const {cn,en,note}=identify(o)
   const side=/\.l$/.test(o.name)?'左侧':/\.r$/.test(o.name)?'右侧':''
   $('kind').textContent=tr(o.userData.mus?'肌肉与肌腱':'骨骼与软骨')+(side?' · '+tr(side):'')
   $('name').textContent=english?en:o.userData.partName||cn||en
   $('note').textContent=tr(note||'')
   soloText()
 }
 function soloText(){
   $('solo').innerHTML=icon('box')+tr(solo?'恢复整体':'单独查看')
 }
 language.addEventListener('change',()=>{
   markKey=''
   syncSide()
   $('toast').hidden=true
   $('currentArea').textContent=tr(motion.active?'动作设置':regions[area][0])
   if(motion.active)motion.localize()
   if(selected)selectionText(selected)
   invalidate()
 })
 function clearSelection(restore=true){
   selected=null;solo=false;$('info').hidden=true
   for(const b of tagButtons)pressed(b,tags[b.dataset.labelKind])
   if(restore&&originalView)aim(originalView.az,originalView.el,originalView.target,originalView.zoom)
   if(originalView){originalView=null;updateFraming()}
   updateVisibility()
 }
 function focus(){
   if(!selected)return
   const b=selected.geometry.boundingBox,center=b.getCenter(new V()).applyQuaternion(selected.quaternion).add(selected.position)
   const size=b.getSize(new V()).length()
   if(!originalView)originalView={az:controls.getAzimuthalAngle(),el:Math.PI/2-controls.getPolarAngle(),target:controls.target.clone(),zoom:camera.zoom}
   const room=updateFraming()
   aim(controls.getAzimuthalAngle(),Math.PI/2-controls.getPolarAngle(),center,span/Math.max(size,20)*room/height/1.36)
 }
 $('focusPart').onclick=focus
 $('close').onclick=()=>clearSelection()
 $('solo').onclick=()=>{
   solo=!solo
   soloText()
   updateVisibility()
   if(solo)focus()
   else if(originalView){
     aim(originalView.az,originalView.el,originalView.target,originalView.zoom)
     originalView=null
     updateFraming()
   }
 }
 // The atlas and motion views share one tap gesture. A drag that returns
 // to its origin is still a drag, and a second finger cancels the tap.
 let pointer=null
 const moved=e=>Math.hypot(e.clientX-pointer.x,e.clientY-pointer.y)>4
 canvas.addEventListener('pointerdown',e=>{
   tween=null
   pointer=e.isPrimary&&e.button===0?{id:e.pointerId,x:e.clientX,y:e.clientY}:null
 })
 canvas.addEventListener('pointermove',e=>{
   if(pointer&&moved(e))pointer=null
 })
 canvas.addEventListener('pointercancel',()=>{pointer=null})
 canvas.addEventListener('wheel',()=>{tween=null;pointer=null},{passive:true})
 canvas.addEventListener('pointerup',e=>{
   const tap=pointer&&pointer.id===e.pointerId&&e.button===0&&!moved(e)
   pointer=null
   if(!tap)return
   if(motion.active){motion.clickCanvas(e);return}
   const box=canvas.getBoundingClientRect()
   ray.setFromCamera(new T.Vector2((e.clientX-box.left)/width*2-1,1-(e.clientY-box.top)/height*2),camera)
   const hit=ray.intersectObjects(visible,false).find(h=>solo||mode!=='split'||!h.object.userData.mus||h.point.x<=0)
   select(hit?.object)
 })
 all('[data-mode]').forEach(button=>button.onclick=()=>{
   setDisplay(button.dataset.mode)
   if(motion.active){motion.setMode(mode);return}
   clearSelection(true)
 })
 function changeSide(side){
   if(!singleLimb(area)||limbSide===side)return
   limbSide=side
   anchors.clear();spot=null
   syncSide()
   // Reflect the point of interest, keeping the viewing angle and zoom.
   for(const target of [controls.target,originalView?.target,tween?.from,tween?.to]){
     if(target)target.x*=-1
   }
   camera.position.x+=2*controls.target.x
   if(selected){
     const other=lookup.get(selected.name.slice(0,-1)+side)
     if(!other||!inRegion(other,area)){clearSelection();return}
     selected=other
     selectionText(other)
   }
   updateVisibility()
 }
 switchSide.onclick=()=>changeSide(limbSide==='r'?'l':'r')
 all('#regions button').forEach((button,i)=>button.onclick=()=>{
   setArea(i)
   if(drawer.matches)fold(true)
   clearSelection(false);projection();home(true)
 })
 setupFinder([...parts,...body.kneeLayers.meshes],obj=>{
   if(motion.active&&motion.partName(obj)){motion.inspect(obj);return}
   if(motion.active){leave();finishTravel();tween=null}
   if(selected)clearSelection(false)
   if(singleLimb(area)&&inRegion(obj,area)&&/\.[lr]$/.test(obj.name))changeSide(obj.name.slice(-1))
   else if(area!==0&&!visible.includes(obj))$('regions').firstElementChild.click()
   if(obj.userData.mus&&(!obj.visible||mode==='split'&&obj.name.endsWith('.l')))setDisplay('muscle')
   select(obj)
   $('solo').click()
   $('solo').focus({preventScroll:true})
 },motion,()=>frameMuscles)
 views.forEach(b=>b.onclick=()=>goFace(b.dataset.view==='oblique'?'oblique':Number(b.dataset.view)))
 all('[data-face]').forEach((b,i)=>b.onclick=()=>goFace(i))
 function stepView(delta){
   const current=views.findIndex(b=>b.getAttribute('aria-pressed')==='true')
   const index=current<0?(Math.round(controls.getAzimuthalAngle()*2/Math.PI)+4)%4:current
   views[(index+delta+views.length)%views.length].click()
 }
 $('prev').onclick=()=>stepView(-1)
 $('next').onclick=()=>stepView(1)
 for(const b of tagButtons)b.onclick=()=>{
   const kind=b.dataset.labelKind
   tags[kind]=selected?true:!tags[kind]
   pressed(b,tags[kind])
   if(motion.active)motion.labels()
   else if(selected)clearSelection()
   invalidate()
 }
 const styles=all('[data-render]')
 const pref='pose.renderStyle'
 function syncStyle(){
   styles.forEach(b=>pressed(b,b.dataset.render===rendering.style))
   pressed($('boneColor'),rendering.colour)
   if(motion.active)motion.refresh()
   else updateVisibility()
 }
 try{
   const saved=localStorage.getItem(pref)
   if(Object.hasOwn(styleNames,saved))rendering.style=saved
 }catch{}
 styles.forEach(b=>b.onclick=()=>{
   rendering.style=b.dataset.render
   try{localStorage.setItem(pref,rendering.style)}catch{}
   syncStyle()
 })
 $('boneColor').onclick=()=>{
   tints[rendering.style]=!rendering.colour
   syncStyle()
 }
 function resetView(){
   if(motion.active)motion.home()
   else{clearSelection(false);home()}
 }
 window.addEventListener('keydown',e=>{
   if($('guide').open||$('finder').open||e.isComposing||e.ctrlKey||e.metaKey||e.altKey)return
   if(e.key==='Escape'&&pendingJoint){cancelJoint();return}
   if(e.key==='Escape'&&drawer.matches&&!document.body.classList.contains('folded')){
     $('fold').click();return
   }
   if(/^[qe]$/i.test(e.key)&&!e.target.matches('input,select,textarea')){
     if(!e.repeat)cycle(e.key.toLowerCase()==='q'?-1:1)
     return
   }
   if(e.code==='Space'&&e.target.matches('[data-label-kind]'))return
   if(e.key==='/'&&!e.target.matches('input[type=number],select')){
     e.preventDefault()
     if(drawer.matches)fold(true)
     $('search').click();return
   }
   if(motion.active){
     if(e.target.matches('input[type=number],select')||e.code==='Space'&&e.target.matches('[data-lang],input[type=radio]'))return
     if(e.key==='Escape'){leave();return}
     if(e.code==='Space'){e.preventDefault();if(!e.repeat)$('play').click();return}
   }
   if(e.key==='Escape'&&selected)clearSelection()
   if(e.key.toLowerCase()==='r')resetView()
   if(e.key==='+'||e.key==='=')zoom(1.25)
   if(e.key==='-')zoom(.8)
 })
 $('save').onclick=()=>{
   // A keyboard shortcut can follow a mode change before its first frame.
   if(frame){cancelAnimationFrame(frame);draw(performance.now())}
   if(motion.active){motion.save(drawLabels);return}
   const out=document.createElement('canvas')
   out.width=width*2;out.height=height*2
   const ctx=out.getContext('2d')
   ctx.scale(2,2);drawGround(ctx,width,height)
   if(stage.classList.contains('grid')){
     ctx.fillStyle='#87775c0c'
     for(let x=(width-42)/2%42;x<width;x+=42)ctx.fillRect(x,0,1,height)
     for(let y=(height-42)/2%42;y<height;y+=42)ctx.fillRect(0,y,width,1)
   }
   if(shadow){
     ctx.save();ctx.translate(shadow.x,shadow.y);ctx.scale(shadow.w/2,13)
     const g=ctx.createRadialGradient(0,0,0,0,0,1)
     g.addColorStop(0,'#61432e30');g.addColorStop(1,'#61432e00');ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore()
   }
   ctx.drawImage(canvas,0,0,width,height)
   drawLabels(ctx)
   ctx.fillStyle='#756e66';ctx.font='11px Georgia';ctx.textAlign='right'
   ctx.fillText('Z-Anatomy / BodyParts3D · CC BY-SA 4.0',width-14,height-12)
   const part=singleLimb(area)?limbName(limbSide):tr(regions[area][0])
   const filename=tr('艺用解剖')+'-'+part+'-'+tr('肌肉')+(english?' ':'')+document.querySelector('[data-mode][aria-pressed=true]').textContent.trim()+'-'+tr(styleNames[rendering.style])+'.png'
   out.toBlob(blob=>{
     if(!blob)return tell('保存失败，请重试')
     const link=document.createElement('a')
     link.href=URL.createObjectURL(blob);link.download=filename
     link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000)
   })
 }
 controls.addEventListener('change',invalidate)
 new ResizeObserver(resize).observe(stage)
 resize();syncStyle();home(true)
 const query=new URLSearchParams(location.search)
 stopAtlas()
 const target=query.get('motion'),side=query.get('side')
 if(!Object.hasOwn(joints,target))$('loading').hidden=true
 if(Object.hasOwn(joints,target))await openJoint(target,['r','l'].includes(side)?side:null,true)
}
start().catch(e=>{
 stopAtlas()
 console.error(e)
 const error=location.protocol==='file:'?'请双击“启动网站.cmd”打开本地网站。':'模型加载失败，请刷新页面并检查浏览器是否支持 WebGL 2。'
 const showError=()=>$('loading').textContent=tr(error)
 language.addEventListener('change',showError)
 showError()
})
