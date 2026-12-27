/* Finite, purely symbolic A/B update model. No files, device or firmware bytes. */
(function(root){
  'use strict'
  const pages=4
  const phases=Object.freeze({
    idle:'稳定运行',erase:'清空候选页',write:'写入前半页',finish:'完成后半页',
    verify:'逐页比对',seal:'标记槽完整',publish:'登记候选',publishCommit:'提交候选记录',
    restart:'等待重启',boot:'选择启动路径',arm:'登记试启次数',armCommit:'提交试启记录',
    launch:'切换到候选',trial:'等待自检结果',confirm:'登记新主槽',confirmCommit:'提交确认',
    rollback:'登记回滚',rollbackCommit:'提交回滚',off:'已断电'
  })
  const labels=Object.freeze({next:'单步',cut:'断电',on:'上电',pass:'自检通过',fail:'自检失败',fault:'注入坏页'})
  const plans=Object.freeze({publish:'pending',arm:'attempted',confirm:'normal',rollback:'normal'})
  const other=slot=>slot==='A'?'B':'A'
  function check(condition,message){if(!condition)throw Error(message)}
  function initial(){
    return {slots:{A:{seal:1,pages:Array(pages).fill(1)},B:{seal:0,pages:Array(pages).fill(0)}},
      records:[{seq:0,active:'A',mode:'normal',valid:true},null],phase:'idle',index:0}
  }
  function usable(slot){
    return [1,2,3].includes(slot.seal) && slot.pages.length===pages && slot.pages.every(p=>p===slot.seal)
  }
  function newest(records){
    const [a,b]=records
    check(a?.valid||b?.valid,'没有已提交的启动记录')
    if(!a?.valid)return 1
    if(!b?.valid)return 0
    // Alternating banks leave two adjacent generations, including 3 -> 0.
    if((a.seq+1)%4===b.seq)return 1
    if((b.seq+1)%4===a.seq)return 0
    throw Error('启动记录代次不相邻')
  }
  function info(s){
    const bank=newest(s.records),record=s.records[bank]
    const {active,mode}=record,target=other(active)
    const running=['off','boot','arm','armCommit','launch','rollback','rollbackCommit'].includes(s.phase)
      ?null:['trial','confirm','confirmCommit'].includes(s.phase)?target:active
    return {bank,active,target,running,mode,version:s.slots[active].seal%3+1,
      available:['A','B'].filter(k=>usable(s.slots[k]))}
  }
  function invariant(s){
    check(Object.hasOwn(phases,s.phase),'未知阶段')
    const {active,target,mode,running,available}=info(s)
    check(available.includes(active),'已确认槽不可用')
    check(!running||available.includes(running),'运行槽不可用')
    check(['normal','pending','attempted'].includes(mode),'无效启动模式')
    if(mode!=='normal')check(available.includes(target),'候选槽未就绪')
    if(['idle','erase','write','finish','verify','seal','publish','publishCommit'].includes(s.phase))
      check(mode==='normal','更新阶段需要稳定主槽')
    if(['restart','arm','armCommit'].includes(s.phase))check(mode==='pending','没有待试启槽')
    if(['launch','trial','confirm','confirmCommit','rollback','rollbackCommit'].includes(s.phase))
      check(mode==='attempted','试启次数未持久化')
    return true
  }
  function actions(s){
    if(s.phase==='off')return ['on']
    const allowed=s.phase==='trial'?['pass','fail']:['next']
    if(s.phase==='verify'&&s.slots[info(s).target].pages[0]!==-2)allowed.push('fault')
    return [...allowed,'cut']
  }
  function step(state,action){
    invariant(state)
    check(actions(state).includes(action),'当前阶段不能执行 '+action)
    const s=structuredClone(state)
    const {bank,active,target,mode,version}=info(s)
    const slot=s.slots[target],phase=s.phase
    function move(to,index=0){s.phase=to;s.index=index}
    if(action==='cut')move('off')
    else if(action==='on')move('boot')
    else if(action==='fault')slot.pages[0]=-2
    else if(Object.hasOwn(plans,phase)){
      // Only the inactive journal bank is written. A draft cannot be selected.
      s.records[1-bank]={seq:(s.records[bank].seq+1)%4,active:phase==='confirm'?target:active,
        mode:plans[phase],valid:false}
      move(phase+'Commit')
    }else if(phase.endsWith('Commit')){
      const op=phase.slice(0,-6),draft=s.records[1-bank]
      check(draft && !draft.valid && draft.seq===(s.records[bank].seq+1)%4 &&
        draft.active===(op==='confirm'?target:active) && draft.mode===plans[op],'草稿与阶段不符')
      draft.valid=true
      move(op==='publish'?'restart':op==='arm'?'launch':'idle')
    }else switch(phase){
      case 'idle':
        slot.seal=0
        move('erase')
        break
      case 'erase':
        slot.pages[s.index]=0
        if(++s.index===pages)move('write')
        break
      case 'write':
        slot.pages[s.index]=-1
        move('finish',s.index)
        break
      case 'finish':
        slot.pages[s.index]=version
        if(++s.index===pages)move('verify')
        else move('write',s.index)
        break
      case 'verify':
        move(slot.pages.every(p=>p===version)?'seal':'idle')
        break
      case 'seal':
        check(slot.pages.every(p=>p===version),'不完整页不能标记完成')
        slot.seal=version
        move('publish')
        break
      case 'restart':move('boot');break
      case 'boot':move(mode==='pending'?'arm':mode==='attempted'?'rollback':'idle');break
      case 'launch':move('trial');break
      case 'trial':move(action==='pass'?'confirm':'rollback');break
      default:throw Error('缺少状态转移')
    }
    invariant(s)
    return s
  }

  function scenario(name){
    const sequence=[]
    let s=initial()
    const take=a=>{sequence.push(a);s=step(s,a)}
    const until=phase=>{
      for(let i=0;i<50&&s.phase!==phase;i++)take('next')
      check(s.phase===phase,'场景未收敛')
    }
    if(name==='half'){until('finish');take('cut');take('on')}
    else if(name==='bad'){until('verify');take('fault')}
    else {
      check(['confirm','failed','interrupted','retry'].includes(name),'未知示例')
      until('trial')
      if(name==='failed'||name==='retry')take('fail')
      else{
        take('pass')
        if(name==='interrupted'){until('confirmCommit');take('cut');take('on')}
      }
      if(name==='retry'){until('idle');until('trial');take('pass')}
    }
    until('idle')
    return sequence
  }
  const api={pages,phases,labels,initial,usable,newest,info,invariant,actions,step,scenario}
  if(typeof module==='object'&&module.exports)module.exports=api
  else root.ABUpdate=api
})(globalThis)
