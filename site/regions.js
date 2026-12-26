export const regions = [
  // 名称、视图中心、视野高度、宽度（毫米）
  ['全身',0,857,0,1702,680],
  ['头颈',0,1548,0,351,272],
  ['躯干',0,1125,0,708,490],
  ['上肢',0,1061,-3,766,346,210],
  ['手部',0,781,53,200,192,280],
  ['下肢',0,510,13,1050,300,81],
  ['足部',0,51,23,272,255,100]
]
// Last entry is the lateral distance of the limb from the body's midline.
export const singleLimb=area=>!!regions[area][6]
export function inRegion(obj,area){
  const {x0,x1,y0,y1}=obj.userData
  const x=Math.abs((x0+x1)/2),y=(y0+y1)/2
  const arm=x>178 || /deltoid muscle|brachii|coracobrachialis|brachialis muscle|^Humerus/i.test(obj.name)
  const leg=!arm&&(y1<837||y0<755||/gluteus|piriformis|gemellus|obturator|quadratus femoris|tensor fasciae|iliacus/i.test(obj.name))
  const head=y>1450&&y0>1360
  if(area===1)return head
  if(area===2)return !head&&!leg&&(!arm||obj.name.includes('deltoid muscle'))&&y1>775&&y1<1480&&!obj.name.startsWith('Psoas major')
  if(area===3||area===4)return arm&&(area===3||y1<880)
  if(area===5)return leg||obj.name.startsWith('Hip bone')
  if(area===6)return y1<125
  return true
}

export function place(obj,area,side='r'){
  obj.position.set(0,0,0)
  if(!inRegion(obj,area))return false
  if(singleLimb(area)){
    if(!obj.name.endsWith('.'+side))return false
    obj.position.x=(side==='r'?1:-1)*regions[area][6]
  }
  return true
}
