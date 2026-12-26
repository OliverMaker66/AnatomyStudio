// Local corrections between tracks. Coordinates are (plane, elevation)
// in degrees. Keep the measured tracks outside each brush footprint.
function band(x,a,b,c,d){
 const t=Math.max(0,Math.min(1,(x-a)/(b-a),(d-x)/(d-c)))
 return t*t*(3-2*t)
}
export function frontEdges(p,e,d,local){
 if(e<120||p<29)return 0
 // At the turn over the head the *edge* of the tendon cuts a chord
 // through the cortex even where its three corners remain clear.
 const move=(i,w,x,y,z)=>{
  const k=local[i-188]
  d[k]+=x*w;d[k+1]+=y*w;d[k+2]+=z*w
 }
 let w=band(p,29,32,36,40)*band(e,144,147,152,156)
 if(w){
  move(325,w,-.31,.26,.08);move(327,w,-.25,.14,-.02)
  move(332,w,-.29,.19,.02)
 }
 w=band(p,40,43,49,53)*band(e,138,142,152,156)
 if(w){
  move(325,w,-.44,.43,.12);move(327,w,-.44,.24,.09)
  move(332,w,-.42,.28,.12);move(333,w,-.28,.11,.06)
 }
 w=band(p,63,66,71,75)*band(e,126,130,132,136)
 if(w){
  move(319,w,-.18,.37,.08);move(325,w,-.26,.38,.22)
  move(327,w,-.34,.32,.12)
 }
 w=band(p,67,71,74,78)*band(e,146,149,151,155)
 if(w){
  move(319,w,-.19,.37,.06);move(325,w,-.32,.54,.14)
  move(327,w,-.43,.31,.11)
 }
 w=band(p,77,80,85,89)*band(e,148,152,155,159)
 if(w){
  move(319,w,-.26,.61,.09);move(325,w,-.39,.74,.18)
  move(327,w,-.42,.32,.09)
 }
 // Allow the posterior deltoid edge to follow the pre-sculpt path
 // through the four small arcs where it meets the triceps long head.
 return Math.max(
  .47*band(p,30,32,37,40)*band(e,165,168,173,177),
  .5*band(p,40,45,50,52.5)*band(e,152,155,157,161),
  .82*band(p,77.5,80,85,90)*band(e,121,125,127,131),
  .48*band(p,77.5,81,89,90)*band(e,148,152,157,161))
}
