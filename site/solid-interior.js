// Hierarchical correction on a staggered pose lattice. Distances in plane
// space are physical angles so vanishing ROM wedges collapse continuously.
import {limits,constrain} from './shoulder-rig.js'
import {samples,blendShoulder} from './shoulder-cache.js'

export function interiorLayout({maxAngleStep,rollFraction,planeMidpoints}){
 if(!(maxAngleStep>=2&&maxAngleStep<=20&&rollFraction>0&&rollFraction<1))
   throw Error('Invalid interior layout')
 const elevation=[...new Set(samples.map(p=>p.elevation))]
 const rows=[],poses=[]
 const main=[0,20,40,65,90]
 for(let i=0;i<elevation.length-1;i++){
   const e=(elevation[i]+elevation[i+1])/2
   // Increase density in the high-elevation range along with the main atlas.
   const step=Math.min(maxAngleStep,2*(elevation[i+1]-elevation[i]))
   if(rows.length&&e-rows.at(-1).e<step&&i!==elevation.length-2)continue
   const {minPlane:lo,maxPlane:hi,minRoll,maxRoll}=limits(e)
   const planes=main.slice()
   if(planeMidpoints)for(let j=1;j<main.length;j++)planes.push((main[j-1]+main[j])/2)
   if(lo<0)planes.push(lo,lo/2)
   if(hi>90)planes.push(hi)
   planes.sort((a,b)=>a-b)
   const row={e,planes,offset:poses.length}
   rows.push(row)
   for(const plane of planes)for(const roll of [minRoll*rollFraction,0,maxRoll*rollFraction])
      poses.push({elevation:e,plane,roll})
 }
 function bracket(values,x,get,add){
   const b=values.findIndex(v=>get(v)>=x)
   if(b<0)return add(values.length-1,1)
   if(!b||get(values[b])===x)return add(b,1)
   const a=b-1,t=(x-get(values[a]))/(get(values[b])-get(values[a]))
   add(a,1-t);add(b,t)
 }
 function blend(input,add){
   const {elevation:e,plane,roll}=constrain(input),limit=limits(e)
   const r=roll/(roll<0?limit.minRoll:limit.maxRoll)
   const u=Math.min(1,r/rollFraction)
   const falloff=Math.min(1,(1-r)/(1-rollFraction))
   // Suppress the second level at main nodes, fully activate at cell centres.
   let moment=0
   const weights=new Map()
   blendShoulder(input,(i,w)=>weights.set(i,(weights.get(i)||0)+w))
   for(const w of weights.values())moment+=w*w
   const z=Math.min(1,Math.max(0,2*(1-moment)))
   const scale=z*z*(3-2*z)*falloff
   if(scale<1e-12)return
   bracket(rows,e,a=>a.e,(i,w)=>{
      const {planes,offset}=rows[i]
      bracket(planes,plane,p=>p,(j,q)=>{
         const id=offset+3*j+1,g=w*q*scale
         if(u<1)add(id,g*(1-u))
         if(u)add(id+(roll<0?-1:1),g*u)
      })
   })
 }
 let tag=2166136261
 for(const p of poses)for(const v of Object.values(p))tag=Math.imul(tag^Math.round(v*1e5),16777619)>>>0
 return {poses,blend,tag}
}
