import {MathUtils,Vector3} from './vendor/three.module.min.js'
import {guardFaces} from './shoulder-surface.js'
const {smoothstep:s}=MathUtils
function stroke(e,keys){
 for(let i=1;i<keys.length;i++){
   const [x,a]=keys[i-1],[y,b]=keys[i]
   if(e<=y)return a+(b-a)*Math.max(0,(e-x)/(y-x))
 }
 return keys.at(-1)[1]
}
// Axial and cross-body limits. These controls leave the neutral tracks untouched.
export function rolledEdges(rows){
 const offsets=[],marks=[],parts=new Set()
 function paint(name,ids){
   const r=rows.find(r=>r.part.id===name)
   parts.add(r)
   const mask=[]
   for(const [id,value] of ids){
     if(!r.mobile[id])continue
     const k=r.start+3*id
     if(!marks[k]){offsets.push(k);marks[k]=offsets.length}
     mask.push([3*(marks[k]-1),value])
   }
   return (v,w)=>{
     if(!w)return
     for(const [j,g] of mask){
       delta[j]+=v.x*w*g;delta[j+1]+=v.y*w*g;delta[j+2]+=v.z*w*g
     }
   }
 }
 const points=(name,ids)=>paint(name,ids.map(i=>[i,1]))
 const short=rows.find(r=>r.part.id==='biShort')
 const lip=paint('biShort',Array.from({length:70},(_,k)=>{
   const i=199+k,y=short.part.rest[3*i+1]
   return [i,s(y,1280,1355)*(1-.25*s(y,1370,1395))]
 }))
 const tip=paint('biShort',[[251,.51],[253,.5],[257,.42],[258,1],[259,.63],[260,.55],[261,.53],[262,.66],[267,1]])
 const fold=points('deltP',[157,193,203,230,241,261,271,284])
 const inner=points('deltP',[230,241,263,271,285,292])
 const edge=points('deltP',[146,195,196,197,265,267,287])
 const low=points('deltP',[193,195,196,198,204,222,230,261,262,265,267,284,287,288,295,304,306,312,315,325,340,341])
 const cap=points('deltM',[53,54,64,78,86,117,123,134,136,139,149,150])
 const front=points('deltA',[107,108,118,125,128,142,143,150])
 const delta=new Float32Array(offsets.length*3)
 const guard=guardFaces([...parts],offsets,true,true)
 const v=new Vector3()
 return ({plane:p,elevation:e,roll},arm,x,reference=x)=>{
   const inward=s(-roll,4,32),limit=s(-roll,30,49)
   delta.fill(0)
   const span=stroke(e,[[0,8],[10,10],[20,11.5],[34,14],[46,12],[54,10],[70,8.4],[82,7],[94,5.8],[108,2.8],[124,0]])
   const far=stroke(e,[[0,0],[32,0],[48,3.9],[60,5.3],[76,5.9],[90,6],[102,4],[116,1.2],[130,0]])
   lip(v.set(-.45,-.1,1.09).applyQuaternion(arm.q),inward*(span*Math.max(s(p,21,94),stroke(e,[[0,1.15],[6,.86],[12,.43],[22,.09],[32,0]]))+far*s(p,90,115)))
   const reach=stroke(e,[[0,0],[20,0],[32,2.3],[44,6.9],[52,8.4],[60,8.8],[70,7.6],[82,5.8],[94,4.7],[106,3.8],[123,0]])
   lip(v.set(.17+s(roll,0,30)*.32,-.21,.96).applyQuaternion(arm.q),
       reach*s(p,90,110)*(1-inward))
   const arc=stroke(e,[[0,0],[78,0],[94,1.6],[110,3.1],[124,3.4],[138,3.85],[146,1.56],[154,0]])
   tip(v.set(-.47,.65+.17*s(e,115,138),.55-.42*s(e,110,140)).applyQuaternion(arm.q),
       arc*s(-roll,5,24)*(1-s(p,24,54)))
   if(limit){
     low(v.set(-1.2,1.1,-.7),limit*s(-p,67,89)*stroke(e,[[0,.3],[4,.8],[8,1],[12,.7],[18,0]]))
     fold(v.set(-1.99,1.09,.57),limit*s(p,60,82)*stroke(e,[[0,0],[14,0],[20,1],[22,1.13],[28,.83],[36,.25],[40,0],[44,.45],[50,0]]))
     inner(v.set(-1.24,1.81,-.68),limit*s(-p,40,58)*stroke(e,[[0,0],[34,0],[40,.83],[44,1.12],[48,.75],[56,0]]))
     edge(v.set(.34,1.95,1.54),limit*s(-p,27,61)*stroke(e,[[0,0],[34,0],[40,.95],[44,1.24],[48,.97],[54,0],[68,0],[78,.94],[88,1.12],[96,.6],[104,0]]))
     cap(v.set(4.2,3.15,-4.85),limit*s(p,95,116)*stroke(e,[[0,0],[46,0],[54,.54],[66,1.12],[72,1.19],[80,.9],[86,0]]))
     front(v.set(1,.87,-.72),s(-roll,28,33)*s(p,100,121)*stroke(e,[[0,0],[106,0],[112,.78],[114,1],[116,.78],[122,0]]))
   }
   if(delta.some(a=>a!==0))guard(x,delta,reference)
 }
}

// Outer rotation separates the muscular portion from the short head.
// Carry the distal part of the turn across the shaft before entering the groove.
export function bellyArc(indices){
 return (p,e,r,d)=>{
   const outer=s(r,27,54)
   const side=stroke(e,[[0,0],[6,1.2],[16,4.85],[30,7.8],[48,10.2],[64,10.2],[78,10.8],[94,10.7],[112,9.3],[134,8.6],[150,5.1],[162,0]])
   const front=stroke(e,[[0,0],[20,2.9],[42,4.8],[66,6.1],[82,6.9],[100,8.5],[122,9.7],[142,7.6],[158,0]])
   const dx=outer*(side+(front-side)*s(p,7,86))*s(p,-25,3)*s(e,28,65)*(1-s(p,69,104))
   if(!dx)return
   for(let j=0;j<104;j++){
     const k=indices[j],y=d[k+1]-64
     const w=Math.max(0,Math.min((y+133.8)/76,.89,(-35-y)/29))
     // Vertices 249 and 277 form the outer edge. Protect the long
     // triangles from 200, 201 and 215 to the untouched belly.
     const sideEdge=j===61||j===89
     d[k]+=w*dx*(sideEdge?1.1:j===76 ? .87 : (j===12||j===13||j===27) ? .12 : 1)
     d[k+2]+=w*dx*.065
   }
 }
}
