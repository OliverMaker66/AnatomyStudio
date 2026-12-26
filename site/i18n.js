import {messages} from './english.js'
import {descriptions} from './descriptions-en.js'

const controls = {
  '上肢、手部、下肢和足部每次显示一侧。点搜索旁的双箭头切换左右，按钮上显示的是当前部位。底部的视角按钮只改变观察方向。':'Arms, hands, legs and feet appear one side at a time. Use the arrows beside Search to switch sides. The button names the current limb. The bottom controls change only the viewing angle.',
  '膝周组织':'Knee tissues','关节囊':'Capsule','深层筋膜':'Deep fascia','结缔组织':'Connective tissue',
  '膝关节囊':'Knee joint capsule','阔筋膜（膝周）':'Fascia lata (knee)','小腿筋膜（膝周）':'Crural fascia (knee)','腘筋膜':'Popliteal fascia',
  '纤维囊外层 · 沿股骨、胫骨关节缘和髌骨周缘附着':'Outer fibrous layer along the femoral and tibial joint margins and the patellar rim',
  '大腿深筋膜的远端 · 向下延续为小腿筋膜':'Distal deep fascia of the thigh, continuous with the crural fascia',
  '小腿深筋膜的近端 · 与阔筋膜在膝周延续':'Proximal deep fascia of the leg, continuous with the fascia lata',
  '覆盖腘窝的深筋膜 · 位于膝关节囊后方':'Deep fascia over the popliteal fossa, posterior to the knee capsule',
  '语言':'Language','。':'.','头颈':'Head & neck','躯干':'Torso','上肢':'Upper limb','手部':'Hand','下肢':'Lower limb','足部':'Foot',
  '动作设置':'Motion','肩部':'shoulder','膝部':'knee','前臂':'forearm','视野肌肉':'Muscles in view',
  '肌肉与肌腱':'Muscles and tendons','骨骼与软骨':'Bones and cartilage','左侧':'Left','右侧':'Right',
  '恢复整体':'Show all','保存失败，请重试':'Save failed. Please try again.',
  '请双击“启动网站.cmd”打开本地网站。':'Open the local website using the launcher in the project folder.',
  '模型加载失败，请刷新页面并检查浏览器是否支持 WebGL 2。':'Model failed to load. Refresh the page and check for WebGL 2 support.',
  '搜索全身结构，标有「当前动作」的结构可直接查看，其余结果在图谱中定位':'Results marked Current motion open here. Other structures open in the atlas.',
  '搜索全身骨骼和肌肉，按 Esc 返回图谱':'Search all bones and muscles. Press Esc to return to the atlas.',
  '三角肌':'Deltoid','股直肌':'Rectus femoris','髌骨':'Patella','骨骼':'Bone','表面可见':'Visible','被遮挡':'Hidden',
  '当前动作':'Current motion','图谱':'Atlas','未找到匹配的结构，试试更短的名称':'No matches. Try a shorter name.',
  '暂停':'Pause','旋后 80°':'Sup. 80°','旋前 80°':'Pron. 80°','中立 0°':'Neutral 0°','膝屈曲':'Knee flexion',
  '以联动姿势为基准微调，屈膝越深范围越大':'Adjust coupled rotation. More flexion allows a wider range.',
  '接近伸直时不开放旋转微调':'Rotation is fixed near full extension',
  '以当前姿势为基准微调':'Fine-tune rotation from the current pose',
  '上臂抬高':'Arm elevation','上臂侧举':'Abduction','上臂后伸':'Extension','正侧方':'Lateral',
  '向后':'Backward','向前':'Forward','侧举方向':'Abduction','后伸方向':'Extension',
  '屈髋就坐':'Sitting down','胫骨外旋':'Tibial ext. rotation','胫骨内旋':'Tibial int. rotation','肩胛下回旋':'Downward rotation',
  '前臂旋转':'Forearm rotation','膝关节控制':'Knee controls','恢复前臂中立位':'Reset to neutral',
  '恢复坐姿，双膝屈曲 90°':'Sit with both knees flexed 90°','当前动作归零':'Reset motion','恢复坐姿':'Reset sitting pose',
  '胫骨旋转微调':'Tibial rotation','前臂旋转角度滑条':'Forearm rotation slider','屈膝角度滑条':'Knee flexion slider',
  '拖动踝部屈伸膝盖':'Drag the ankle to bend or straighten the knee','拖动肘部控制上臂':'Drag the elbow to move the upper arm',
  '髌骨屈曲':'Patellar flexion','位移':'Travel','髌骨相对伸直位的角度变化与中心直线位移':'Patellar angle and linear displacement of its center from full extension',
  '锁骨相对下垂位的角度变化':'Clavicular angles relative to the arm at rest',
  '胫骨相对股骨的轴向旋转变化':'Axial rotation of the tibia relative to the femur',
  '肩胛冈方向相对下垂位的变化':'Change in the angle of the scapular spine from rest',
  '桡骨':'Radius','尺骨':'Ulna','腕骨':'Carpals','胫腓骨':'Tibia & fibula','股骨':'Femur',
  '右手':'Right hand','左手':'Left hand','双手':'Both hands','前臂旋后':'Supination','前臂旋前':'Pronation','旋转中立位':'Neutral',
  '桡骨从尺骨前方斜跨过去。留意小指侧突出的尺骨头。':'The radius crosses in front of the ulna. Look for the ulnar head on the little-finger side.',
  '桡骨与尺骨趋于平行。沿肘窝内侧向桡骨中段追踪旋前圆肌。':'The radius and ulna approach parallel. Trace pronator teres from the inner elbow to the middle of the radius.',
  '双臂下垂时拇指朝前。翻掌时，近、远侧桡尺关节一起转动，腕部屈伸角度保持不变。':'With arms at rest, the thumbs point forward. Both radioulnar joints turn together while wrist flexion stays fixed.',
  '斜方肌上束':'Upper trapezius','斜方肌中束':'Middle trapezius','斜方肌下束':'Lower trapezius',
  '三角肌前束':'Anterior deltoid','三角肌中束':'Middle deltoid','三角肌后束':'Posterior deltoid',
  '前锯肌':'Serratus anterior','大菱形肌':'Rhomboid major','小菱形肌':'Rhomboid minor','肩胛提肌':'Levator scapulae',
  '胸小肌':'Pectoralis minor','大圆肌':'Teres major','冈上肌':'Supraspinatus','冈下肌':'Infraspinatus',
  '小圆肌':'Teres minor','肩胛下肌':'Subscapularis'
}
const dictionary = {...messages,...controls,...descriptions}
export let english=false
try { english=globalThis.localStorage?.getItem('pose.language')==='en' } catch {}

export function englishText(zh){
  return dictionary[zh]??zh
}
export function tr(zh){
  return english ? englishText(zh) : zh
}

// Keep the Chinese sources even after a language change. Update just the
// text nodes so icons, live inputs, event listeners and the 3D scene survive.
export function initLanguage(){
  const group=document.querySelector('#language')
  const buttons=group.querySelectorAll('[data-lang]')
  const bindings=[]
  const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT)
  while(walker.nextNode()){
    const node=walker.currentNode,source=node.data,key=source.trim()
    if(!/[\p{Script=Han}。]/u.test(key)||node.parentElement.closest('#language,script'))continue
    bindings.push(()=>{if(node.isConnected)node.data=source.replace(key,()=>tr(key))})
  }
  for(const el of document.querySelectorAll('[title],[aria-label],[placeholder]')){
    if(el.matches('[data-lang]'))continue
    for(const attr of ['title','aria-label','placeholder']){
      const key=el.getAttribute(attr)
      if(key&&/\p{Script=Han}/u.test(key))bindings.push(()=>el.setAttribute(attr,tr(key)))
    }
  }
  const credits=document.querySelectorAll('a[href="./credits.txt"]')
  function render(){
    const locale=english?'en':'zh-CN'
    document.documentElement.lang=locale
    document.title=tr('艺用解剖')
    for(const button of buttons)button.setAttribute('aria-pressed',String(button.dataset.lang===locale))
    for(const link of credits)link.href=english?'./credits-en.txt':'./credits.txt'
    for(const update of bindings)update()
  }
  for(const button of buttons)button.onclick=()=>{
    const next=button.dataset.lang==='en'
    if(next===english)return
    english=next
    try{localStorage.setItem('pose.language',button.dataset.lang)}catch{}
    render()
    group.dispatchEvent(new Event('change'))
  }
  render()
  return group
}
