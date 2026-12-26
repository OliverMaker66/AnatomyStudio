import {english} from './i18n.js'
const rad=Math.PI/180
const X=80,Y=101,R=76
export const globeRadius=R
function point(e,p){
 return [X+R*Math.sin(e*rad)*Math.sin(p*rad),Y+R*Math.cos(e*rad)]
}
export function globePick(x,y,from){
 const [a,b]=point(from.elevation,from.plane)
 if(Math.hypot(x-a,y-b)<12||x<X-5||Math.hypot(x-X,y-Y)>R+5)return null
 const angle=Math.acos(Math.min(1,Math.max(-1,(y-Y)/R)))
 const span=R*Math.sin(angle)
 const plane=span<1?from.plane:Math.asin(Math.min(1,Math.max(0,(x-X)/span)))/rad
 return {plane,elevation:angle/rad}
}
export function drawGlobe(canvas,a){
 const c=canvas.getContext('2d')
 c.setTransform(2,0,0,2,0,0)
 c.clearRect(0,0,240,204)
 function circle(x,y,r,color,stroke=null,weight=1){
   c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill()
   if(stroke){c.lineWidth=weight;c.strokeStyle=stroke;c.stroke()}
 }
 const shine=c.createRadialGradient(79,66,4,83,94,87)
 shine.addColorStop(0,'#888985');shine.addColorStop(.68,'#50514f');shine.addColorStop(.88,'#343533');shine.addColorStop(1,'#202022')
 c.beginPath();c.arc(X,Y,R,-Math.PI/2,Math.PI/2);c.closePath()
 c.fillStyle=shine;c.fill()
 c.fillStyle='#66e2cc17';c.fill()
 function line(points,color,width=1){
   c.beginPath()
   points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y))
   c.strokeStyle=color;c.lineWidth=width;c.stroke()
 }
 for(const p of [0,15,30,40,50,65,90]){
   line(Array.from({length:61},(_,j)=>point(j*3,p)),p===40?'#70d2be':p%90?'#9eb6c580':'#637b7e')
 }
 for(let e=30;e<180;e+=30){
   line([point(e,0),point(e,90)],e===90?'#c1dbdf9c':'#9eb6c580')
 }
 const [x,y]=point(a.elevation,a.plane)
 line(Array.from({length:51},(_,j)=>point(a.elevation*j/50,a.plane)),'#ffad7d',2.4)
 c.setLineDash([3,3]);line([[X,Y],[x,y]],'#e8d7bf',1.5);c.setLineDash([])
 circle(X,Y,3,'#e0c390')
 circle(x,y,13,'#57dfc633')
 const ball=c.createRadialGradient(x-3,y-4,0,x,y,10)
 ball.addColorStop(0,'#fff5da');ball.addColorStop(.42,'#e76345');ball.addColorStop(1,'#771d0f')
 circle(x,y,9,ball,'#fff',1.8)
 c.font='14px "Microsoft YaHei"';c.textAlign='center';c.fillStyle='#343436'
 c.fillText(english?'Up':'上',X,15);c.fillText(english?'Down':'下',X,201);c.fillText(english?'Side':'侧',55,106);c.fillText(english?'Front':'前',183,106)
}
