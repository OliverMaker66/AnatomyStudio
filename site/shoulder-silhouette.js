// A common field on both sides of the deltoid / triceps boundary.
// s runs across the elevation plane, r follows elevation and t points to the elbow.
import {MathUtils,Vector3} from './vendor/three.module.min.js'
import {guardFaces} from './shoulder-surface.js'
import {volume6} from './soft-tissue.js'
const {smoothstep,degToRad}=MathUtils
const bell=(x,w)=>Math.exp(-x*x/(w*w))
const band=(v,a,b,c,d)=>smoothstep(v,a,b)*(1-smoothstep(v,c,d))
export function shoulderSilhouette(rows){
 const parts=['deltM','deltA','deltP','triLat','triLong','biShort','biLong','brachialis','triMed','coraco'].map(id=>rows.find(r=>r.part.id===id))
 const offsets=[],patches=[],rings=[]
 for(const {part,start,mobile} of parts){
   const first=offsets.length
   for(const [i,w] of mobile.entries())if(w)offsets.push(start+3*i)
   const faces=part.indices
   const ring=Array.from({length:mobile.length},()=>new Set())
   for(let i=0;i<faces.length;i+=3)for(let k=i;k<i+3;k++)
     for(let h=i;h<i+3;h++)if(k!==h)ring[faces[k]].add(start+3*faces[h])
   for(let i=first;i<offsets.length;i++)rings.push([...ring[(offsets[i]-start)/3]])
   patches.push({id:part.id,first,end:offsets.length})
 }
 const middle=parts.findIndex(row=>row.part.id==='deltM')
 const fair=fairBelly(parts[middle],offsets,rings,patches[middle])
 const easeFolds=relaxFolds(parts,offsets,rings,patches)
 const guard=guardFaces(parts,offsets,true,true)
 const delta=new Float32Array(3*offsets.length),center=new Vector3()
 return ({plane:x,elevation:y,roll},arm,points)=>{
   if(roll||x<0||x>90||y<=10)return
   const low=band(y,10,40,55,83)
   const early=smoothstep(x,55,88)*band(y,12,33,46,68)
   const initial=smoothstep(x,60,88)*band(y,10,22,29,38)
   const bridge=band(x,38,65,81,93)*band(y,65,96,134,158)
   const crestLift=18*early*smoothstep(y,18,33)
   const innerReach=smoothstep(y,106,126)
   const outerReach=(14-4*smoothstep(y,119,130))*(1-.5*smoothstep(x,78,87)*smoothstep(y,119,132))
   const mid=band(y,37,78,102,137)
   const level=band(y,39,77,102,145)*(1-smoothstep(x,50,74))
   const crown=band(y,45,68,90,125)*(1-smoothstep(x,8,51))
   const crownCenter=38+14*smoothstep(y,68,91)
   const join=band(y,79,90,104,122)*(1-smoothstep(x,6,42))
   const crossover=16+1.08*(y-90)
   const pastLevel=smoothstep(y,94,105)
   const sweep=band(y,51,77,98,123)*(1-smoothstep(x,4,30))
   const rimLift=(3.4+2.4*smoothstep(y,88,97))*(1-smoothstep(x,2,18))
   const clearance=3.1+3.8*smoothstep(x,0,16)+.75*(1-smoothstep(y,84,94))
   const arc=band(y,22,54,122,153)*(1-smoothstep(x,6,48))
   const rise=smoothstep(y,69,116)
   const fullness=smoothstep(y,65,108)
   const high=smoothstep(y,97,147)
   const lift=smoothstep(x,38,88)*band(y,74,103,121,166)
   const overhead=smoothstep(y,143,180)
   const lateralReach=(1-smoothstep(x,4,42))*smoothstep(y,134,174)
   const overheadFront=smoothstep(x,35,88)*overhead
   const overheadSide=(1-smoothstep(x,0,55))*smoothstep(y,115,158)
   const front=smoothstep(x,30,87)
   const flex=front*band(y,82,120,145,175)
   const fill=band(x,44,70,75,91)*band(y,71,93,101,117)
   const cap=smoothstep(x,57,90)*band(y,30,59,71,107)
   const reach=smoothstep(x,46,86)*smoothstep(y,98,129)
   const tipRoll=1.7*band(y,54,70,74,87)
   const forwardSeat=smoothstep(x,12,76)*band(y,34,62,132,157)
   const frontSeat=(1-smoothstep(x,3,45))*band(y,28,60,95,126)
   const lateralSeat=(1-smoothstep(x,6,41))*band(y,32,65,111,138)
   const tuck=(1-smoothstep(x,3,33))*band(y,121,139,144,159)
   const sideSeat=(1-smoothstep(x,0,40))*band(y,90,113,131,148)

   center.set(-167.2,1381.8,-26.8).applyQuaternion(arm.q).add(arm.offset)
   const p=degToRad(x),a=degToRad(y)
   const cp=Math.cos(p),sp=Math.sin(p),ca=Math.cos(a),sa=Math.sin(a)
   for(const {id,first,end} of patches)for(let i=first;i<end;i++){
     const j=offsets[i],u=points[j]-center.x,v=points[j+1]-center.y,w=points[j+2]-center.z
     const s=-sp*u-cp*w,l=-cp*u+sp*w,r=ca*l+sa*v,t=sa*l-ca*v
     let ds=0,dr=0,dt=0
     const top=smoothstep(r,31,49),outer=smoothstep(s,18,43)
     // Redistribute the shoulder cap along the humerus as it comes level.
     if(mid&&t>-8){
       const crest=bell(t-58,56)
       const span=bell(t-111,26)
       const weight=mid*(1-.70*front)*smoothstep(t,-8,19)
       dr+=top*(id==='deltA' ? .12 : 1)*(-9*weight*crest+3*mid*span-4*mid*bell(t-158,38))
       if(id==='deltM'){
         ds+=weight*.44*(s-2)*bell(s-2,40)*crest*smoothstep(r,31,53)
         dt+=weight*.40*(t-48)*bell(t-48,80)*top
         dr-=weight*top*3.5*bell(t-88,23)
         ds+=weight*top*.08*(s-3)*bell(t-74,40)
         dt+=weight*top*4*bell(t-85,36)
       }
     }
     if(id==='biLong'){
       dr+=(12*mid+11*high)*bell(t-118,33)*smoothstep(r,4,36)*(1-smoothstep(s,0,19))
     }
     if(id==='triLat'){
       const b=(mid+.26*high*(1-smoothstep(y,150,176)))*smoothstep(t,113,144)*bell(t-138,48)*smoothstep(r+.25*s,19,44)
       dt-=11*b
       dr+=.6*b
     }
     if(high&&id==='triLat'){
       const spread=high*(1-smoothstep(y,148,170))*smoothstep(t,109,135)*smoothstep(s,22,36)
       dt-=spread*6*bell(t-132,24)
       dr+=spread*(-1.3*bell(t-132,19)-2*bell(t-151,23))
     }
     // Blend the two crests into the intervening valley during overhead reach.
     if(high){
       const crest=bell(t-70,48),span=bell(t-118,29),armPeak=bell(t-166,33)
       const w=high*smoothstep(r+.40*s,42,59)*smoothstep(t,4,35)
       if(id==='deltM'||id==='deltA'){
         // In an overhead lateral raise, excessive axial stretch pulls
         // the crown into a flat face and a pointed distal edge.
         const lateral=id==='deltM'?overheadSide*smoothstep(s,20,32):0
         const back=w*lateral*smoothstep(s,34,60)
         ds-=back*(3+4.5*bell(t-63,23))
         dt+=back*.35*(t-73)*bell(t-73,45)
         dr+=w*(1-1.03*lateral)*((-6.5+1.5*front)*crest+.5*span)*(id==='deltA' ? .38 : 1)
         ds+=w*(.18*(s-28)-4*outer)*crest
         dt+=w*(1-.90*lateral)*(.59-.09*front)*(t-62)*bell(t-62,69)
         ds+=w*.085*(s-25)*bell(t-65,65)*band(y,98,119,129,151)
         dr-=w*(1-.70*lateral)*2.2*bell(t-99,24)
         ds+=w*.145*(s-25)*bell(t-70,48)
       }
       if(id==='triLat'||id==='deltP'){
         dr+=w*(3.5*span-3.2*armPeak)
         ds+=w*outer*(2.5*span-1.6*armPeak)
         dt+=w*.18*(t-163)*bell(t-163,46)
       }
     }
     if(id==='deltM'){
       ds+=.138*(s-8)*bell(s-8,42)*smoothstep(r,33,57)*(mid+high)*bell(t-56,62)
       dt+=.16*front*(mid+.58*high)*(t-41)*bell(t-41,70)*smoothstep(r,29,53)
     }
     if(flex&&id==='biShort'){
       const b=flex*smoothstep(-s,22,52)
       ds+=b*(6.5*bell(t-128,20)-3*bell(t-92,25)-2*bell(t-166,24))
       dt+=.43*b*(t-128)*bell(t-128,39)
     }
     // Round the posterior edge before the arm reaches shoulder height.
     if(low&&id==='deltP'){
       const k=low*smoothstep(s,24,42)*(.75+.25*front)*smoothstep(r,-9,5)*(1-.4*smoothstep(t,68,93)*(1-front))
       ds+=k*(7*bell(t-69,36)-6.5*bell(t-29,24))
       dr+=k*(5*bell(t-67,35)-3*bell(t-40,25))
       dt+=k*8*bell(t-46,38)
     }
     // Let the lateral head rise under the posterior cap while reducing
     // its outward peak. The long head supports the earlier part of the arc.
     if(low&&id==='triLat'){
       const k=low*smoothstep(s,31,45)*bell(t-108,40)*smoothstep(t,84,105)*(.35+.65*smoothstep(x,10,38))
       ds+=k*((6-13*early)*bell(t-100,26)-3*bell(t-142,25))
       dt-=k*11*(1-.7*early)
       const rise=crestLift*bell(t-101,31)*smoothstep(s,32,43)*bell(r-15,24)
       dr+=rise*sa
       dt-=rise*ca
       const edge=initial*bell(t-101,24)*bell(r-18,18)
       dr+=edge*18*smoothstep(s,41,46)
       ds-=edge*4*smoothstep(s,35,46)
     }
     if(initial&&id==='triLong'){
       const k=initial*smoothstep(s,8,30)*smoothstep(-r,18,30)*bell(t-64,16)*smoothstep(t,50,62)
       ds+=k*11.5
       dr-=k*2
     }
     if(id==='deltP'&&fill){
       const k=fill*bell(t-35,36)*smoothstep(s,24,47)*band(r,-18,-7,10,26)
       dr-=6.5*k
       dt+=3*k
     }
     if(id==='triLong'&&fill){
       const k=fill*bell(t-48,37)*smoothstep(s,19,40)*smoothstep(-r,6,29)
       ds-=7.5*k;dr+=10.5*k
     }
     // Round both sides of the long head, keeping its lower edge in
     // place. Bring the medial head underneath, clear of coracobrachialis.
     if(id==='triLong'&&bridge){
       const k=bridge*bell(t-62,38)*smoothstep(s,14,34)*bell(r+14,16)
       ds-=k*(10-9*smoothstep(s,37,55))
       dr+=k*(4+5*smoothstep(t,46,72))*(1-smoothstep(y,111,130))
       dr+=bridge*outerReach*smoothstep(s,43,58)*bell(t-54,30)*bell(r+17,16)
     }
     if(id==='triMed'&&bridge){
       const k=bridge*bell(t-78,37)*bell(r+6,16)*(1-smoothstep(t,89,116))
       dt-=k*(23+7*innerReach+3*smoothstep(x,72,83))
       ds-=k*4*innerReach*(1-smoothstep(t,78,95))
       dr-=k*(23+3*innerReach)*smoothstep(-r,-10,4)
     }
     // Share the inward glide across all three heads. Taper before the
     // clavicle and spread the anterior belly along the upper arm.
     if(cap&&(id==='deltM'||id==='deltP'||id==='deltA')){
       const side=cap*smoothstep(r,23,40)*smoothstep(s,-56,-24)
       ds-=16*side*bell(t-48,75)*smoothstep(s,-35,13)
       dr+=cap*smoothstep(r,24,57)*(6*bell(t-64,58)-7*bell(t+7,33))*smoothstep(s,-22,0)
       dt+=side*smoothstep(s,-10,26)*band(t,-49,6,58,125)*25
       if(id==='deltA'){
         ds-=side*2.35*bell(t-55,60)
         dt+=side*.46*(t-19)*bell(t-37,82)
         dr+=side*1.3*bell(t-71,38)
       }
     }
     if(id==='deltM'){
       // Shape the longitudinal arc in the posed arm basis, tapering the
       // outer sheet before the fixed insertion. Round the turn into the tendon.
       const along=t+dt
       // Carry the crest closer to the shoulder in forward flexion.
       // Ease the distal slope over the belly, away from the deep surface.
       const shoulder=cap*smoothstep(r+dr,39,53)
       dr+=shoulder*(5*bell(along-23,31)-7*smoothstep(along,17,102))
       dt-=shoulder*3.5*smoothstep(along,70,106)
       const outside=lift*smoothstep(r+dr,41,52)
       dr+=outside*((4.7-3.7*high)*bell(along-53,39)-7.8*smoothstep(along,66,119))
       dt-=lift*smoothstep(along,70,115)*smoothstep(r+dr,25,47)*(2.6+4.8*smoothstep(y,94,112)-4.4*high)
       // Leave clearance for the posterior head under the taper.
       dr+=(lift*1.8+cap*3.2)*bell(along-97,19)*bell(s+ds-8,10)*bell(r+dr-37,7)
       if(overheadFront){
         // In full flexion the fibres run obliquely across the humerus.
         // Round both the posterior profile and the edge facing deltP.
         const across=s+ds+.50*(along-60),height=r+dr
         const edge=smoothstep(across,-32,-3)
         const pad=overheadFront*smoothstep(height,23,51)
         ds+=pad*(edge*(17*bell(along-60,29)-6*bell(along-17,16))-2*bell(along-99,16))
         dr+=pad*(6*bell(along-61,31)-5*bell(along-99,15)-3*bell(along-17,18))
         // Let the deep edge slide inward while keeping the two seams covered.
         ds-=overheadFront*smoothstep(across,-12,0)*smoothstep(height,21,28)*bell(height-27,10)*bell(along-66,22)*9
         ds-=overheadFront*(1-edge)*bell(height-43,15)*bell(along-60,24)*3.8
         ds+=overheadFront*edge*bell(height-34,11)*bell(along-29,13)*3.6
       }
       // Ease the straight posterior edge during lateral elevation.
       const side=overheadSide*smoothstep(y,133,171)*smoothstep(s+ds,31,55)
       ds+=side*(3.45*bell(along-67,20)-5.4*bell(along-45,14)-3.4*bell(along-88,15))
       dt+=side*.075*(along-65)*bell(along-65,42)
     }
     // Near full abduction the elevation axis points toward the neck.
     // Slide the middle and posterior heads together so the medial
     // outline tapers into the anterior head without flattening the belly.
     if(lateralReach&&(id==='deltM'||id==='deltP'||id==='deltA')){
       const along=t+dt, depth=s+ds, height=r+dr
       const end=smoothstep(along,74,110)
       const slide=lateralReach*smoothstep(along,17,42)
       const shift=11.5-4.1*bell(along-80,19)
       const inner=smoothstep(depth,12,43)*(1-.85*end)
       if(id==='deltM'){
         const turn=smoothstep(depth,-7,24)*smoothstep(height-.65*sp*depth,26,41)*end
         dr-=slide*(shift*inner+11*turn)
         dr+=slide*overhead*2.4*bell(along-79,15)*bell(depth-21,14)*smoothstep(height,27,42)
         ds+=slide*bell(along-62,34)*smoothstep(depth,18,52)*3.1
         dt+=slide*.115*(along-70)*bell(along-70,45)
       }else if(id==='deltA'){
         dr+=lateralReach*smoothstep(height,23,44)*(2.7*bell(along-60,28)-1.7*bell(along-25,16)-1.6*bell(along-87,17))
       }else{
         // Limit distal motion to the surface facing the middle head.
         const contact=end*bell(along-93,11)*smoothstep(height,10,27)*smoothstep(depth,8,19)
         dr-=slide*(shift*inner*smoothstep(height,-71,-4)+3.8*contact)
       }
     }
     // At shoulder height the cap folds over the upper arm. Let its
     // visible rim taper down and the outer triceps rise to meet it.
     // Work on the combined pose so the two glides share a reference.
     if(level){
       const along=t+dt,height=r+dr,depth=s+ds
       if(id==='deltM'||id==='deltP'){
         const k=level*smoothstep(height,36,51)
         dr+=k*(2.6*fullness*bell(along-53,31)-6.4*bell(along-113,24))
         dt+=k*(3.6*fullness*bell(along-82,33)-4*bell(along-119,19))
         ds+=k*fullness*.07*(depth+5)*bell(along-71,49)
         // Arch the middle head between the acromion and the taper.
         // Leave the deep surface and the triceps contact line in place.
         if(crown&&id==='deltM'){
           const arch=crown*bell(along-crownCenter,34)
           dr+=7.7*arch*bell(depth+12,28)*smoothstep(height,19,49)
           ds-=.205*arch*(depth+7)*smoothstep(height,27,49)
         }
       }
       if(id==='triLat'){
         const k=level*smoothstep(height,30,41)*smoothstep(depth,14,22)
         dr+=k*(4.7*bell(along-117,26)-2.6*bell(along-164,34))
         ds+=k*2.4*bell(along-109,26)
         dt-=k*3*bell(along-125,36)
       }
       if(id==='deltP'||id==='triLong'){
         const k=level*smoothstep(depth,24,45)*bell(along-65,30)
         ds+=k*2
         if(id==='triLong')dr+=k*1.6
       }
     }
     // Match the anterior and middle slopes as their visible boundary
     // moves down the arm. Slide the anterior fibres clear of the crown.
     if(join&&(id==='deltA'||id==='deltM')){
       const u=t+dt-crossover
       const k=join*smoothstep(r+dr,29,44)*bell(s+ds+7,28)
       if(id==='deltA'){
         dr+=k*((5.1+.65*pastLevel)*bell(u-9,16)-1.8*bell(u+16,19))
         ds-=k*(1.35+1.65*pastLevel)*bell(u-9,23)
       }else dr+=k*4.1*bell(u+10,17)
     }
     // Round the rear-facing surface below the crest. Distribute the bend
     // over the mid-deltoid fibres without pulling the acromial attachment.
     if(sweep&&id==='deltM'){
       const along=t+dt,height=r+dr,depth=s+ds
       const sheet=sweep*smoothstep(depth,8,24)*smoothstep(height,20,36)
       dr-=sheet*7.1*bell(along-13,20)
       dt-=sweep*8*bell(along-6,25)*bell(depth-20,17)*smoothstep(height,11,27)*(1-.8*smoothstep(height,28,44))
       ds-=sweep*2.6*bell(along-26,23)*smoothstep(depth,23,36)*bell(height-30,14)
     }
     if(sweep&&id==='deltA'){
       ds-=sweep*.8*bell(t+dt-9,24)*smoothstep(r+dr,18,35)
     }
     // Adjust the posterior lip along the same contact strip.
     if(sweep&&id==='deltP'){
       const along=t+dt,depth=s+ds
       const lip=sweep*smoothstep(r+dr,10,25)
       dr+=1.55*lip*bell(along-34,30)*smoothstep(depth,34,48)
       dr+=lip*rimLift*bell(along-18,13)*smoothstep(depth,33,43)
       dr-=lip*clearance*bell(along-30,16)*(1-smoothstep(depth,32,42))
     }
     // Bend both faces of the deltoid junction together. The peak
     // travels distally as the arm rises. Fade into the deep surface
     // to avoid moving the crown or dragging the attachment.
     if(arc&&(id==='deltM'||id==='deltP')){
       const along=t+dt, height=r+dr, depth=s+ds
       const rear=smoothstep(depth,4+7*rise,23+8*rise)
       const lip=smoothstep(height,-23,11)
       const bow=bell(along-55-17*rise,32-6*rise)
       dr+=arc*rear*lip*((5.75-.6*rise-.82*mid)*bow-1.1*(1-rise)*bell(along-97,24))
       if(id==='deltP'){
         // Take up the lift across the belly and carry the lip along
         // the humerus so its free edge stays against the arm.
         ds-=arc*bell(along-56-15*rise,40)*smoothstep(depth,29,51)*bell(height-11,30)*(2.85+.75*rise-.36*mid)
         dt+=arc*rise*lip*bell(along-96,26)*smoothstep(depth,10,31)*2.85
       }else{
         dr-=arc*rise*bell(along-105,16)*smoothstep(depth,10,28)*lip*.78
       }
     }
     // As the arm rises, the middle head rolls onto the posterior
     // belly. Turn its tapered edge inward, carry the posterior sheet
     // underneath it and ease the lateral triceps up to the insertion.
     if(arc&&y>92&&(id==='deltM'||id==='deltP'||id==='triLat')){
       const k=arc*smoothstep(y,92,115)
       const along=t+dt, height=r+dr, depth=s+ds
       const tip=bell(along-112,13), contact=bell(along-66,20)
       const back=smoothstep(depth,9,31)
       if(id==='deltM'){
         dr-=k*(1.35*contact*back+3.45*tip*smoothstep(height,30,42))
         ds+=k*(3.7*contact*smoothstep(depth,-32,21)-6.6*tip*smoothstep(depth,2,22))
         dt+=k*tip*(1.9-3.1*back)
       }else if(id==='deltP'){
         dr+=k*(1.02*contact*back*smoothstep(height,6,22)+3.3*tip*smoothstep(height,21,36)*smoothstep(depth,12,25))
         dt+=k*bell(along-107,13)*smoothstep(depth,12,23)*smoothstep(height,22,32)*1.95
         ds+=k*(4*tip*smoothstep(height,17,33)*smoothstep(depth,6,23)-1.9*contact*smoothstep(depth,31,47))
       }else{
         const fill=k*bell(along-123,14)*smoothstep(height,21,36)*smoothstep(depth,20,31)
         dr+=fill*1.65
         dt-=fill*2.2
       }
     }

     // Roll the tip under the middle head in flexion. Follow the insertion
     // with the posterior belly and bring the triceps up beneath it.
     if(forwardSeat&&(id==='deltM'||id==='deltP'||id==='triLat')){
       const along=t+dt, height=r+dr, depth=s+ds
       const tip=id==='triLat'?0:forwardSeat*bell(along-105-6*rise,21)
       if(id==='deltM'){
         const k=tip*bell(depth-4,23)*smoothstep(height,20,37)
         dr-=k*(3.5*bell(height-37,7)+tipRoll)
         ds+=1.7*k
         dt+=k*(.8+4.3*rise)
       }else if(id==='deltP'){
         const k=tip*bell(depth-5,27)*smoothstep(height,12,29)
         ds+=k*(3.8-.85*rise)
         dr+=k*(.7-1.4*rise)
         dt+=k*(1.8+.6*rise)
       }else if(id==='triLat'){
         const k=forwardSeat*bell(along-108-10*rise,25)*smoothstep(height,14,32)*bell(depth-26,16)
         dr+=k*(7.2-2.3*rise)
         dt-=k*(7.6-1.5*rise)
         const upper=forwardSeat*rise*bell(along-119,18)*bell(height-36,11)*bell(depth-13,12)
         dt-=upper*6.1
         dr+=upper*2.25
         ds+=k*.65
         dr-=forwardSeat*3.1*bell(along-157,37)*smoothstep(height,12,32)
       }
     }
     // Keep the anterior deltoid and biceps in contact during abduction.
     if(lateralSeat&&id==='biLong'){
       const k=lateralSeat*bell(t+dt-114,18)*smoothstep(r+dr,6,25)*smoothstep(-s-ds,2,19)
       dr+=k*1.4
       dt-=k*1.5
     }
     // Unroll the proximal edge as the clavicular head comes into view.
     if(tuck&&(id==='deltA'||id==='deltM')){
       const k=tuck*bell(t+dt-36,22)*bell(r+dr-40,19)*bell(s+ds-13,23)
       if(id==='deltA'){
         dr+=k*(4.1-7*smoothstep(s+ds,7,24))
         ds+=k*5.8
       }else{
         dr-=k*3.6
         dt+=k*2.5
       }
     }
     if(frontSeat&&id==='deltA'){
       const k=frontSeat*bell(t+dt-79,21)*smoothstep(r+dr,3,19)*smoothstep(-s-ds,8,25)
       dr+=k*4.8
       dt+=k*1.8
     }
     if(frontSeat&&id==='biLong'){
       const k=frontSeat*bell(t+dt-86,21)*smoothstep(r+dr,-6,13)*smoothstep(-s-ds,7,26)
       dr+=k*4.1
       ds-=k*2.5
     }
     // Ease both triceps heads toward the rear insertion overhead.
     if(sideSeat&&id==='triLat'){
       const k=sideSeat*bell(t+dt-115,15)*bell(s+ds-28,13)*bell(r+dr-26,14)
       dr-=sideSeat*3.8*bell(t+dt-99,17)*bell(r+dr,14)*smoothstep(s+ds,23,41)
       dt-=4.4*k
       dr+=1.3*k
       ds+=1.6*k
     }
     if(sideSeat&&id==='triLong'){
       dr+=sideSeat*6.8*bell(t+dt-90,25)*smoothstep(s+ds,4,24)*bell(r+dr+11,16)
     }
     delta[3*i]=-sp*ds-cp*(ca*dr+sa*dt)
     delta[3*i+1]=sa*dr-ca*dt
     delta[3*i+2]=-cp*ds+sp*(ca*dr+sa*dt)
     // Slide the arm-side fibres past the lower pectoral tendon.
     // The short head clears the fold later than coracobrachialis.
     if(reach&&(id==='coraco'||id==='biShort')){
       const envelope=band(points[j+2],13,47,72,110)
       const glide=id==='coraco'?11.6*(1-smoothstep(y,145,168)):2.8*(1-smoothstep(y,165,180))
       delta[3*i]-=reach*envelope*glide
     }
     // Relax only the outer crest, using the same input for every neighbour.
     let smooth=0
     if(id==='deltP')smooth=low*bell(t-60,35)*smoothstep(s,22,38)*smoothstep(r,-14,1)*.78
     if(id==='deltM')smooth=(.6*mid*bell(t-79,32)+high*.56*bell(t-94,24))*smoothstep(r,39,53)
     if(id==='triLat')smooth=(.62*high+.33*mid)*bell(t-136,31)*smoothstep(r+.35*s,35,50)
     if(id==='deltM')smooth+=level*.38*bell(t-108,22)*smoothstep(r,40,51)
     if(id==='biShort')smooth=flex*bell(t-127,24)*smoothstep(-s,32,52)*.34
     // Relax the deep fold as the middle head slides across the humerus.
     if(id==='deltM'&&lateralReach)smooth+=.75*lateralReach*bell(s-16,7)*bell(r-21,7)*bell(t-68,10)
     if(smooth>.001)for(let c=0;c<3;c++){
       let sum=0
       for(const b of rings[i])sum+=points[b+c]-points[j+c]
       delta[3*i+c]+=smooth*sum/rings[i].length
     }
   }
   const belly=smoothstep(x,35,80)*band(y,28,54,106,141)+.26*smoothstep(x,25,60)*overhead
   fair(points,delta,belly,lift+.38*cap+.7*overheadFront,center,cp,sp,ca,sa)
   easeFolds(points,delta,x,y)
   guard(points,delta)
 }
}

// Relax the final displacement at two compression zones. Anchor the
// attachment vertices and use rest-space masks so a moving crease can't
// switch the correction on and off as it crosses a mesh edge.
function relaxFolds(parts,offsets,rings,patches){
 const zones=[]
 const index=new Map(offsets.map((j,i)=>[j,3*i]))
 for(const [p,{id,first,end}] of patches.entries()){
   if(id!=='deltP'&&id!=='deltA')continue
   const rear=id==='deltP',{part,start,mobile}=parts[p]
   const cells=[]
   for(let i=first;i<end;i++){
     const j=offsets[i],k=j-start
     const x=-part.rest[k],y=part.rest[k+1],z=part.rest[k+2]
     const w=mobile[k/3]*(rear
       ?bell(x-201,29)*bell(y-1317,31)*smoothstep(-z,48,78)
       :bell(x-184,21)*bell(y-1396,20)*bell(z+8,20))
     if(w<.01)continue
     cells.push({i:3*i,j,w,near:rings[i].map(b=>[b,index.get(b)])})
   }
   zones.push({rear,cells,step:new Float32Array(3*cells.length)})
 }
 return (points,delta,plane,elevation)=>{
   for(const {rear,cells,step} of zones){
     const gain=(1-smoothstep(plane,8,46))*(rear
       ?.54*band(elevation,25,48,76,99)
       :.42*band(elevation,106,132,153,176))
     if(!gain)continue
     // Alternate smoothing and inflation to retain the belly volume.
     for(let pass=0;pass<8;pass++){
       const scale=pass%2?-.92*gain:gain
       let n=0
       for(const {i,j,w,near} of cells)for(let c=0;c<3;c++){
         let sum=0
         for(const [b,d] of near)sum+=points[b+c]+(d===undefined?0:delta[d+c])
         step[n++]=scale*w*(sum/near.length-points[j+c]-delta[i+c])
       }
       n=0
       for(const {i} of cells)for(let c=0;c<3;c++)delta[i+c]+=step[n++]
     }
   }
 }
}

// Identify the outer sheet in the undeformed right shoulder. Keep the
// deep contact surface and both attachments fixed through the sweep.
function fairBelly({part,start},offsets,rings,{first,end}){
 const pos=new Float32Array(part.rest.length)
 const normal=new Float32Array(pos.length),move=new Float32Array(pos.length)
 const surface={indices:part.indices,correction:normal}
 // volume6 also writes the area-weighted normals into correction.
 const rest=volume6(surface,part.rest)
 const skin=[]
 for(let i=first;i<end;i++){
   const k=offsets[i]-start
   const length=Math.hypot(normal[k],normal[k+1],normal[k+2])
   const weight=(1-smoothstep(part.rest[k+2],-22,-4))*smoothstep(-normal[k]/(length||1),.25,.82)
   if(weight)skin.push({i,k,weight,gain:0,near:rings[i].map(j=>j-start)})
 }
 return (points,delta,amount,distal,center,cp,sp,ca,sa)=>{
   if(!amount&&!distal)return
   pos.set(points.subarray(start,start+pos.length))
   for(let i=first;i<end;i++){
     const k=offsets[i]-start
     for(let j=0;j<3;j++)pos[k+j]+=delta[3*i+j]
   }
   for(const cell of skin){
     const j=cell.k
     const l=-cp*(pos[j]-center.x)+sp*(pos[j+2]-center.z)
     const t=sa*l-ca*(pos[j+1]-center.y)
     cell.gain=cell.weight*(amount*(1-smoothstep(t,73,104))+.34*distal*smoothstep(t,85,110))
   }
   // Relax the combined pose, never the previous frame. Counteract
   // shrinkage from neighbour averaging with a bounded normal offset.
   for(let pass=0;pass<10;pass++){
     const volume=volume6(surface,pos)
     const pressure=Math.min(1,Math.max(-1,(1-volume/rest)*12))
     for(const {k,gain,near} of skin){
       const len=Math.hypot(normal[k],normal[k+1],normal[k+2])||1
       for(let c=k;c<k+3;c++){
         let d=0
         for(const j of near)d+=pos[j+c-k]-pos[c]
         move[c]=gain*.50*(d/near.length+(.86+pressure)*normal[c]/len)
       }
     }
     for(const {k} of skin)for(let c=k;c<k+3;c++)pos[c]+=move[c]
   }
   for(const {i,k} of skin)for(let j=0;j<3;j++)delta[3*i+j]=pos[k+j]-points[offsets[i]+j]
 }
}
