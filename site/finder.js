import {english,tr,englishText} from './i18n.js'
import {identify} from './anatomy.js'

export function setupFinder(parts, choose, motion, inFrame) {
  const dialog=document.querySelector('#finder')
  const input=dialog.querySelector('input')
  const results=dialog.querySelector('#results')
  let scope=null
  const index=parts.map(obj=>{
    const {cn,en}=identify(obj)
    const side=obj.name.endsWith('.r')?'右侧':obj.name.endsWith('.l')?'左侧':''
    const kind=obj.userData.kneeLayer?'结缔组织':obj.userData.mus?'肌肉':'骨骼'
    const title=obj.userData.partName||cn
    return {obj,cn:title,en,side,kind,text:[side,kind,cn,title,en,englishText(title),englishText(side),obj.userData.kneeLayer?(obj.userData.part==='capsule'?'关节囊 capsule':'深层筋膜 deep fascia'):obj.userData.mus?'muscle':'bone'].join(' ').toLowerCase()}
  })
  function refresh(){
    const terms=input.value.trim().toLowerCase().replace(/^([左右])侧?/, '$1侧 ').trim().split(/\s+/)
    results.replaceChildren()
    if(!terms[0]&&!scope){
      const hint=document.createElement('p')
      hint.textContent=tr(motion.active?'搜索全身结构，标有「当前动作」的结构可直接查看，其余结果在图谱中定位':'搜索全身骨骼和肌肉，按 Esc 返回图谱')
      results.append(hint)
      const examples=['肩胛骨','三角肌','股直肌','髌骨']
      for(const name of examples.map(tr)){
        const suggestion=document.createElement('button')
        suggestion.textContent=name
        suggestion.onclick=()=>{input.value=name;refresh();input.focus()}
        results.append(suggestion)
      }
      return
    }
    const matches=index.filter(item=>(!item.obj.userData.kneeLayer||motion.joint==='knee')&&(!scope||scope.has(item.obj))&&terms.every(t=>item.text.includes(t)))
    if(!scope&&motion.active)matches.sort((a,b)=>Number(!!motion.partName(b.obj))-Number(!!motion.partName(a.obj)))
    if(scope)matches.sort((a,b)=>scope.get(b.obj)-scope.get(a.obj))
    for(const {obj,cn,en,side,kind} of matches){
      const button=document.createElement('button')
      const name=document.createElement('span')
      name.textContent=english?en:cn||en
      const meta=document.createElement('small')
      meta.textContent=[side,scope?(scope.get(obj)?'表面可见':'被遮挡'):kind,motion.active?(motion.partName(obj)?'当前动作':'图谱'):''].filter(Boolean).map(tr).join(' · ')
      button.append(name,meta)
      button.onclick=()=>{dialog.close();choose(obj)}
      results.append(button)
    }
    if(!matches.length){
      const message=document.createElement('p')
      message.textContent=tr('未找到匹配的结构，试试更短的名称')
      results.append(message)
    }
    results.scrollTop=0
  }
  function open(filtered){
    scope=filtered?new Map(inFrame().map(r=>[r.obj,r.count])):null
    dialog.setAttribute('aria-label',tr(scope?'视野肌肉':'全局搜索'))
    input.placeholder=scope?(english?'Filter '+scope.size+' muscles in view':'视野内的 '+scope.size+' 个肌肉分部，输入名称筛选'):tr('输入中文或英文名称')
    if(motion.active)motion.pause()
    input.value=''
    refresh()
    dialog.showModal()
  }
  document.querySelector('#search').onclick=()=>open(false)
  document.querySelector('#inFrame').onclick=()=>open(true)
  document.querySelector('#cancelSearch').onclick=()=>dialog.close()
  input.oninput=refresh
  dialog.onkeydown=e=>{
    if(e.isComposing)return
    if(e.key==='Enter'&&e.target===input){
      e.preventDefault()
      results.querySelector('button')?.click()
    }
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault()
      const next=e.target===input?results.querySelector('button'):
        e.key==='ArrowDown'?e.target.nextElementSibling:e.target.previousElementSibling
      if(next?.matches('button'))next.focus()
      else if(e.key==='ArrowUp')input.focus()
    }
  }
}
