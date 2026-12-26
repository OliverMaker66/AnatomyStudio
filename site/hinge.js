// Sagittal input dial. The curved track is a control, not a bone trace.
export function drawHinge(canvas,e,left=false){
 const c=canvas.getContext('2d'),r=Math.PI/180
 canvas.setAttribute('aria-valuenow',Math.round(e))
 c.setTransform(2,0,0,2,0,0)
 c.clearRect(0,0,220,175)
 c.save();c.translate(left?135:85,46)
 if(left)c.scale(-1,1)
 const angle=v=>v*r
 function line(x,y,a,b,color,w){
   c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.lineWidth=w;c.strokeStyle=color;c.stroke()
 }
 function dot(x,y,r,fill){
   c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=fill;c.fill()
 }
 function arc(rad,end,color,w){
   c.beginPath();c.arc(0,0,rad,angle(0),angle(end));c.strokeStyle=color;c.lineWidth=w;c.stroke()
 }
 c.lineCap='round'
 c.beginPath();c.moveTo(0,0);c.arc(0,0,72,angle(0),angle(120));c.closePath();c.fillStyle='#464644';c.fill()
 arc(72,120,'#555046',4)
 arc(72,e,'#f5eee0',4)
 c.textAlign='center';c.textBaseline='middle';c.font='12px Arial'
 for(let v=0;v<=120;v+=5){
   const x=Math.cos(angle(v)),y=Math.sin(angle(v)),m=v%30===0
   line(78*x,78*y,(m?84:80)*x,(m?84:80)*y,m?'#545455':'#807665',1)
   if(m){
     c.save()
     if(left)c.scale(-1,1)
     c.fillStyle='#242429'
     c.fillText(v+'°',(left?-1:1)*x*101,y*99)
     c.restore()
   }
 }
 line(0,0,-57,0,'#a78142',10)
 line(0,0,0,72,'#c2ac94',1)
 const x=Math.cos(angle(e)),y=Math.sin(angle(e))
 line(0,0,72*x,72*y,'#56858c',9)
 dot(0,0,10,'#d4a049');dot(0,0,5,'#fffaf1')
 dot(72*x,72*y,11,'#fff');dot(72*x,72*y,8,'#bd412c')
 c.restore()
}
