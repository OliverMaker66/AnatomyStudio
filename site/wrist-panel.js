import {english,tr} from './i18n.js'
import {wristLimit} from './wrist-rig.js'
const $=id=>document.getElementById(id)
const dial=$('rotationDial'),entry=$('rotation')
const rad=Math.PI/180
// Unroll the radial sweep into a signed angle control, with the ulna
// as the fixed reference. The display conventions do not flip by side.
function draw(angle){
 const ctx=dial.getContext('2d')
 ctx.setTransform(2,0,0,2,240,191)
 ctx.clearRect(-120,-96,240,136)
 const graphite='#3e4142',red='#9f3823',teal='#276873'
 const xy=(a,r)=>[Math.sin(a*rad)*r,-Math.cos(a*rad)*r]
 function line(a,b,color,width=1){
   ctx.strokeStyle=color;ctx.lineWidth=width
   ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke()
 }
 function text(s,x,y,ink,font='12px Microsoft YaHei'){
   ctx.fillStyle=ink;ctx.font=font;ctx.textAlign='center';ctx.fillText(s,x,y)
 }
 function arc(r,start,end,color,width){
   ctx.beginPath()
   ctx.arc(0,0,r,(start-90)*rad,(end-90)*rad)
   ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()
 }
 arc(66,-80,80,'#27262948',1)
 arc(66,Math.min(0,angle),Math.max(0,angle),red,2.5)
 for(let a=-80;a<=80;a+=5)line(xy(a,70),xy(a,a%20?73:77),a%20?'#29272872':graphite)
 text(english?'Neutral':'中立',0,-82,graphite)
 text(english?'Sup.':'旋后',-94,-10,graphite)
 text(english?'Pron.':'旋前',94,-10,graphite)
 text('−80°',-94,5,graphite,'12px Arial')
 text('+80°',94,5,graphite,'12px Arial')
 line([0,0],xy(angle,66),graphite,1.4)
 for(const [x,y,r,ink] of [[0,0,9,teal],[...xy(angle,66),10,red]]){
   ctx.fillStyle=ink;ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill()
   ctx.strokeStyle='#f5f3ee';ctx.lineWidth=2;ctx.stroke()
 }
 text('● '+tr('桡骨'),-34,29,red)
 text('● '+tr('尺骨'),34,29,teal)
}
export function syncWrist(state){
 const e=Math.round(state.e),angle=Math.abs(e)+'°'
 const title=tr(e<0?'前臂旋后':e>0?'前臂旋前':'旋转中立位')
 $('angleTitle').textContent=$('rotationName').textContent=title
 $('angle').textContent=$('rotationAngle').textContent=angle
 $('wristReadout').textContent=title+' '+angle
 $('towardSupination').disabled=e<=-wristLimit
 $('towardPronation').disabled=e>=wristLimit
 if(document.activeElement!==entry)entry.value=e
 if(dial.getAttribute('aria-valuenow')!==String(e)){
   dial.setAttribute('aria-valuenow',e)
   dial.setAttribute('aria-valuetext',title+' '+angle)
   $('elevation').setAttribute('aria-valuetext',title+' '+angle)
   $('wristHint').textContent=tr(e>15?'桡骨从尺骨前方斜跨过去。留意小指侧突出的尺骨头。':
     e< -15?'桡骨与尺骨趋于平行。沿肘窝内侧向桡骨中段追踪旋前圆肌。':
     '双臂下垂时拇指朝前。翻掌时，近、远侧桡尺关节一起转动，腕部屈伸角度保持不变。')
 }
 draw(state.e)
}
export function setupWrist(drag,change,pause){
 function pick(e){
   const r=dial.getBoundingClientRect()
   const x=(e.clientX-r.left)*240/r.width-120,y=95.5-(e.clientY-r.top)*135/r.height
   if(y>=-7&&x*x+y*y>90)change(Math.round(Math.atan2(x,Math.max(0,y))/rad))
 }
 drag(dial,pick,pick)
 dial.onkeydown=e=>{
   if(!e.key.startsWith('Arrow'))return
   e.preventDefault()
   change(+dial.getAttribute('aria-valuenow')+(['ArrowUp','ArrowRight'].includes(e.key)?1:-1)*(e.shiftKey?5:1))
 }
 entry.onfocus=()=>{pause();entry.select()}
 entry.onkeydown=e=>{if(e.key==='Enter')entry.blur()}
 entry.onchange=()=>{
   if(Number.isFinite(entry.valueAsNumber))change(Math.round(entry.valueAsNumber))
   entry.value=dial.getAttribute('aria-valuenow')
 }
 $('towardSupination').onclick=()=>change(+dial.getAttribute('aria-valuenow')-1)
 $('towardPronation').onclick=()=>change(+dial.getAttribute('aria-valuenow')+1)
}
