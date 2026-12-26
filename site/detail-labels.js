import {Matrix4,MathUtils,Box3} from './vendor/three.module.min.js'
import {identify} from './anatomy.js'

const {clamp}=MathUtils
const meta=new WeakMap()
function title(obj){
 let info=meta.get(obj)
 if(!info){
   const {cn,en}=identify(obj)
   info={cn:obj.userData.partName||cn||en,en:en.replace(/ muscle$/,'')}
   meta.set(obj,info)
 }
 return info
}

// An orthographic ID/depth buffer on a coarse CSS-pixel grid. Use the actual
// posed triangles for occlusion. No readback from the four-sample GL canvas.
// Record covered meshes too, so deep fibres can be reached from the finder.
export function createVisibilityMap(){
 const screen=new Matrix4(),matrix=new Matrix4(),bounds=new Box3()
 let depth=new Float32Array(),owner=new Int32Array(),radius=new Uint16Array(),vertices=new Float32Array()
 let triangle=new Int32Array(),weights=new Float32Array()
 return function sample(objects,camera,width,height,top,bottom,spot,track=false){
   const step=Math.max(2.3,width/440,height/360)
   const cols=Math.ceil(width/step),rows=Math.ceil(height/step),n=cols*rows
   const yMin=Math.max(1,Math.ceil(top/step)),yMax=Math.min(rows-2,Math.floor(bottom/step))
   if(n>depth.length){depth=new Float32Array(n);owner=new Int32Array(n);radius=new Uint16Array(n)}
   if(track&&triangle.length<n){triangle=new Int32Array(n);weights=new Float32Array(n*2)}
   depth.fill(Infinity,0,n);owner.fill(-1,0,n)
   screen.set(width/(2*step),0,0,width/(2*step),0,-height/(2*step),0,height/(2*step),0,0,1,0,0,0,0,1)
     .multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse)
   const records=[]
   for(const obj of objects){
     if(!obj.visible||!obj.isMesh)continue
     const g=obj.geometry
     matrix.multiplyMatrices(screen,obj.matrixWorld)
     bounds.copy(g.boundingBox).applyMatrix4(matrix)
     if(bounds.min.x>=cols-1||bounds.max.x<1||bounds.min.y>yMax||bounds.max.y<yMin)continue
     const p=g.attributes.position.array,f=g.index.array,m=matrix.elements
     const split=obj.userData.mus&&obj.material.uniforms.split.value&&obj.userData.x1>0
     const rest=g.attributes.rest.array
     if(p.length>vertices.length)vertices=new Float32Array(p.length)
     const v=vertices,id=records.length
     const rec={obj,count:0,covered:false,sx:0,sy:0,score:-Infinity,distance:Infinity,left:width,right:0}
     records.push(rec)
     for(let i=0;i<p.length;i+=3){
       const x=p[i],y=p[i+1],z=p[i+2]
       v[i]=x*m[0]+y*m[4]+z*m[8]+m[12]
       v[i+1]=x*m[1]+y*m[5]+z*m[9]+m[13]
       v[i+2]=x*m[2]+y*m[6]+z*m[10]+m[14]
     }
     for(let k=0;k<f.length;k+=3){
       const a=f[k]*3,b=f[k+1]*3,c=f[k+2]*3
       const ax=v[a],ay=v[a+1],bx=v[b],by=v[b+1],cx=v[c],cy=v[c+1]
       const l=Math.max(1,Math.ceil(Math.min(ax,bx,cx))),r=Math.min(cols-2,Math.floor(Math.max(ax,bx,cx)))
       if(r<l)continue
       const t=Math.max(yMin,Math.ceil(Math.min(ay,by,cy))),d=Math.min(yMax,Math.floor(Math.max(ay,by,cy)))
       if(d<t)continue
       const det=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax)
       if(Math.abs(det)<1e-6)continue
       const ux=(cy-ay)/det,uy=(ax-cx)/det,vx=(ay-by)/det,vy=(bx-ax)/det
       for(let y=t;y<=d;y++){
         let u=ux*(l-ax)+uy*(y-ay),s=vx*(l-ax)+vy*(y-ay),j=y*cols+l
         for(let x=l;x<=r;x++,j++,u+=ux,s+=vx){
           if(u<0||s<0||u+s>1)continue
           if(split&&rest[a]+u*(rest[b]-rest[a])+s*(rest[c]-rest[a])>0)continue
           rec.covered=true
           const z=v[a+2]+u*(v[b+2]-v[a+2])+s*(v[c+2]-v[a+2])
           if(z<depth[j]){
             owner[j]=id;depth[j]=z
             if(track){triangle[j]=k;weights[2*j]=u;weights[2*j+1]=s}
           }
         }
       }
     }
   }
   // Choose the interior of the widest visible patch. A centroid alone
   // can land in a gap, on a covering muscle, or between two fingers.
   const fx=spot?.x??width/2,fy=spot?.y??height/2
   for(let y=yMin;y<=yMax;y++)for(let x=1,j=y*cols+1;x<cols-1;x++,j++){
     const id=owner[j]
     if(id===-1)continue
     const r=records[id]
     r.count++;r.sx+=x;r.sy+=y
     r.distance=Math.min(r.distance,(x*step-fx)**2+(y*step-fy)**2)
     r.left=Math.min(r.left,x*step);r.right=Math.max(r.right,x*step)
     radius[j]=1+Math.min(owner[j-1]===id?radius[j-1]:0,owner[j-cols]===id?radius[j-cols]:0)
   }
   for(let y=yMax;y>=yMin;y--)for(let x=cols-2,j=y*cols+x;x>=1;x--,j--){
     const id=owner[j]
     if(id===-1)continue
     const r=records[id]
     radius[j]=Math.min(radius[j],1+(owner[j+1]===id?radius[j+1]:0),1+(owner[j+cols]===id?radius[j+cols]:0))
     const dx=x-r.sx/r.count,dy=y-r.sy/r.count
     const score=radius[j]-.00065*(dx*dx+dy*dy)
     if(score>r.score){r.score=score;r.x=x*step;r.y=y*step;r.cell=j}
   }
   const list=records.filter(r=>r.covered)
   // Keep barycentric coordinates on the actual posed face between depth passes.
   if(track)for(const r of list)if(r.count){
     const j=r.cell
     r.anchor={face:triangle[j],u:weights[2*j],v:weights[2*j+1]}
   }
   list.ownerAt=(x,y)=>{
     const i=Math.round(x/step),j=Math.round(y/step)
     if(i>=0&&i<cols&&j>=yMin&&j<=yMax)return records[owner[j*cols+i]]?.obj
   }
   // Sample the tissue under the text, independently of the leader's target.
   list.muscleCoverage=(x,y,w,h)=>{
     let muscle=0,total=0
     for(let j=Math.max(yMin,Math.ceil(y/step));j<=Math.min(yMax,(y+h)/step);j++)
       for(let i=Math.max(1,Math.ceil(x/step));i<=Math.min(cols-2,(x+w)/step);i++){
         total++
         if(records[owner[j*cols+i]]?.obj.userData.mus)muscle++
       }
     return total?muscle/total:0
   }
   return list
 }
}

export function armFocus(records,threshold){
 const nearest=records.reduce((a,r)=>!a||r.distance<a.distance?r:a,null)
 if(!nearest||nearest.distance>threshold**2)return null
 const arm=obj=>obj.userData.wrist||obj.name.includes('deltoid muscle')
 if(!arm(nearest.obj))return null
 const side=nearest.obj.name.slice(-2)
 return records.filter(r=>arm(r.obj)&&r.obj.name.endsWith(side))
}

export function detailLayout(records,{mode,width,height,top,bottom,inset,level,mobile,arm,measure,english=false,moving=false,previous}){
 const room=bottom-top
 if(room<24)return []
 const compact=mobile||width<870||room<420
 const gap=compact?(english?32:26):46
 const capacity=Math.max(1,Math.floor(room/gap))
 const maxPerSide=Math.min(capacity,Math.ceil(5+level*(capacity-5)),mobile?Math.ceil(5+level*6):Infinity)
 const limits=[[],[]],placed=[],seen=new Set()
 const visible=records.filter(r=>r.count>=4)
 const left=Math.min(width,...visible.map(r=>r.left))
 const right=Math.max(0,...visible.map(r=>r.right))
 const center=arm?clamp((left+right)/2,width*.32,width*.68):width/2
 for(const r of records){
   const dx=Math.abs(r.x-center)/width,dy=Math.abs(r.y-height*.5)/height
   r.lastSide=previous?.get(r.obj)
   r.importance=(r.priority||0)+(r.lastSide ? .7 : 0)+Math.log(1+r.count)-dx*5-dy*1.6-Math.sqrt(r.distance)/width*3
 }
 const ranked=records.filter(r=>r.count>=(level>.7?3:6)).sort((a,b)=>b.importance-a.importance)
 for(const r of ranked){
   const {obj,x,y}=r,d=obj.userData
   if(!moving&&!d.mus&&mode!=='bone'&&mode!=='ghost'&&!(mode==='split'&&obj.name.endsWith('.l')))continue
   const {cn,en}=title(obj)
   const key=english?en:cn
   if(seen.has(key))continue
   if(placed.some(a=>(a.x-x)**2+(a.y-y)**2<(compact?8:11)**2))continue
   const {text,width:minWidth}=measure?measure({cn,en},mobile,width):{text:cn,width:cn.length*(mobile?12:15)+4}
   const choices=[]
   for(let index=0;index<2;index++){
     const side=index?1:-1,group=limits[index]
     if(group.length>=maxPerSide)continue
     const space=index?width-inset-x:x-inset
     if(english&&minWidth>(index?width-center:center)-inset-4)continue
     if(space<minWidth+17||space>width*.69)continue
     // Favour the nearer margin, distributing dense centreline bundles
     // between both columns when several anchors are at the same height.
     const crowd=group.reduce((cost,m)=>cost+Math.max(0,1-Math.abs(m.y-y)/(gap*1.8)),0)
     const cost=side*(center-x)/width+crowd*.095+group.length*.018-(side===r.lastSide ? .13 : 0)
     choices.push({side,group,cost})
   }
   if(!choices.length)continue
   const {side,group}=choices.sort((a,b)=>a.cost-b.cost)[0]
   const mark={obj,cn,en,text,x,y,side,minWidth,show:true,deep:r.deep}
   seen.add(key);placed.push(mark);group.push(mark)
 }
 for(const group of limits){
   if(!group.length)continue
   const side=group[0].side
   const reach=Math.min(width*.31,Math.max(width*.17,...group.map(m=>side*(m.x-center)+50)))
   const edge=side<0?inset:width-inset
   const reserve=Math.max(...group.map(m=>m.minWidth),Math.min(compact?0:182,width*.21))
   const column=Math.min(reach,Math.abs(edge-center)-reserve)
   group.sort((a,b)=>a.y-b.y)
   const sep=Math.min(room/group.length,compact?(english?34:32):group.length<7?67:50)
   // Pool overlapping runs. This minimizes total squared leader travel
   // with a minimum gap, even when many insertions cluster around a joint.
   const runs=[]
   for(const [i,m] of group.entries()){
     const target=clamp(Math.max(column,(m.x-center)*side+25),0,Math.abs(edge-center)-m.minWidth)
     m.tx=center+side*target
     m.maxWidth=Math.abs(edge-m.tx)
     m.compact=compact||m.maxWidth<100
     let sum=m.y-i*sep,count=1
     while(runs.length&&runs.at(-1).mean>sum/count){
       const prev=runs.pop();sum+=prev.sum;count+=prev.count
     }
     runs.push({sum,count,mean:sum/count})
   }
   let i=0
   for(const run of runs)for(let j=0;j<run.count;j++){
     const m=group[i]
     m.ty=clamp(run.mean,top+gap/2,bottom-gap/2-(group.length-1)*sep)+i++*sep
     m.end=m.tx-side*(mobile?5:10)
     m.bend=m.x+(m.end-m.x)*.62
   }
   // Neighbouring anchors may be at very different distances from the
   // margin. Swap text slots only when that reduces line intersections.
   untangle(group)
   for(const m of group)m.path='M'+m.x+' '+m.y+' L'+m.bend+' '+m.ty+' H'+m.end
 }
 return placed
}

function untangle(group){
 // Both segments are monotone in x. Check their relative heights at
 // the common ends and bends, where the difference can change slope.
 function height(m,x){
   return m.y+(m.ty-m.y)*Math.min(1,(x-m.x)/(m.bend-m.x))
 }
 function crosses(a,b){
   if(a===b)return false
   const start=a.side<0?Math.min(a.x,b.x):Math.max(a.x,b.x)
   const end=a.side<0?Math.max(a.end,b.end):Math.min(a.end,b.end)
   if((end-start)*a.side<=0)return false
   let lo=Infinity,hi=-Infinity
   for(const x of [start,end,a.bend,b.bend]){
     if((x-start)*(x-end)>0)continue
     const dy=height(a,x)-height(b,x)
     lo=Math.min(lo,dy);hi=Math.max(hi,dy)
   }
   return lo<0&&hi>0
 }
 const count=(a,b)=>group.reduce((n,m)=>n+crosses(a,m)+crosses(b,m),0)
 for(let i=0;i<group.length;i++)for(let j=i+1;j<group.length;j++){
   const a=group[i],b=group[j]
   if(!crosses(a,b))continue
   const before=count(a,b)
   const y=a.ty;a.ty=b.ty;b.ty=y
   if(count(a,b)>=before){b.ty=a.ty;a.ty=y}
 }
}
