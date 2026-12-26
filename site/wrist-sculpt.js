// Palm-side tendon segment above the pisiform. Its base motion is still
// analytic, but the distal ulna requires sliding above the insertion.
export function slidingTendon(name,surface,i){
 return name==='Humeral head of flexor carpi ulnaris'&&surface.w[i]===255&&
   surface.rest[i*3+1]>856&&surface.rest[i*3+1]<874
}

// Each sample holds displacement and the second difference of the final
// position. The Hermite term rounds key transitions without shifting keys.
function attach(surface,ids,values){
 const stride=6*ids.length
 surface.sculpt=(x,k,u)=>{
   const left=1-u,bend=-.5*left*u
   for(let i=0;i<ids.length;i++){
     const a=k*stride+6*i,b=a+stride,j=3*ids[i]
     for(let c=0;c<3;c++){
       const delta=left*values[a+c]+u*values[b+c]
       const curvature=left*values[a+c+3]+u*values[b+c+3]
       x[j+c]+=(delta+bend*curvature)/1024
     }
   }
 }
}

export function wristSculpt(buffer,paths,quadratus,surfaces,square,steps){
 const invalid=()=>{throw Error('Invalid wrist sculpt clip')}
 if(buffer.byteLength<20)invalid()
 const [magic,forearmTag,squareTag,samples,count]=new Uint32Array(buffer,0,5)
 if(magic!==0x31535257||forearmTag!==new Uint32Array(paths,0,2)[1]||
    squareTag!==new Uint32Array(quadratus,0,2)[1]||samples!==steps||count!==22)invalid()
 const names=new Set(),decoder=new TextDecoder()
 let cursor=20
 for(let r=0;r<count;r++){
   if(cursor+6>buffer.byteLength)invalid()
   const [size,n,total]=new Uint16Array(buffer,cursor,3)
   cursor+=6
   if(!n||cursor+size>buffer.byteLength)invalid()
   const name=decoder.decode(new Uint8Array(buffer,cursor,size))
   cursor+=size+(size%2)
   const surface=name==='Pronator quadratus'?square:surfaces[name]
   if(!surface?.w||surface.w.length!==total||names.has(name)||surface.sculpt||
      cursor+2*n+12*steps*n>buffer.byteLength)invalid()
   names.add(name)
   const ids=new Uint16Array(buffer,cursor,n)
   for(let j=0;j<n;j++){
     const i=ids[j]
     if(i>=total||(j>0&&i<=ids[j-1])||
        (surface.w[i]!==1&&!slidingTendon(name,surface,i)))invalid()
   }
   cursor+=2*n
   const values=new Int16Array(buffer,cursor,6*steps*n)
   cursor+=values.byteLength
   attach(surface,ids,values)
 }
 if(cursor!==buffer.byteLength)invalid()
}
