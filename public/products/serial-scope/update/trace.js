/* Offline event adapter for UART uart-replay. A = actions, B = durable state observations. */
(function(root){
  'use strict'
  const M=typeof module==='object'?require('./core.js'):root.ABUpdate
  function witness(s){
    const record=r=>r?[r.seq,r.active,r.mode,Number(r.valid)].join('.'):'none'
    const slots=['A','B'].map(k=>[s.slots[k].seal,...s.slots[k].pages].join('.'))
    return [s.phase,s.index,...slots,...s.records.map(record)].join('|')
  }
  function capture(actions){
    const chunks=[]
    const row=(uart,t,text)=>chunks.push({uart,t_us:t,hex:Array.from(text,
      c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('')})
    let s=M.initial()
    for(const [i,action] of actions.entries()){
      s=M.step(s,action)
      const t=i*100
      row('A',t,'#'+i+':'+action+'\n')
      const frame='#'+i+':'+witness(s)+'\n'
      row('B',t+1,frame.slice(0,5))
      row('B',t+2,frame.slice(5))
    }
    const n=actions.length
    row('A',n*100,'#'+n+':end\n')
    row('B',n*100+2,'#'+n+':'+witness(s)+'\n')
    return {offset_us:{A:0,B:0},chunks}
  }
  function decode(report){
    const events=report?.events
    if(!Array.isArray(events)||events.length<2||events.length%2)throw Error('缺少配对记录')
    const actions=[]
    let state=M.initial()
    for(let j=0;j<events.length;j+=2){
      const a=events[j],b=events[j+1],i=j/2
      if(!a||!b||a.kind!=='frame'||b.kind!=='frame'||a.uart!=='A'||b.uart!=='B'||
        a.sample!==i||b.sample!==i||typeof a.text!=='string'||!a.text.startsWith('#'+i+':'))
        throw Error('串口记录缺失或乱序，序号 '+i)
      const action=a.text.slice(a.text.indexOf(':')+1)
      if(j===events.length-2){
        if(action!=='end')throw Error('结束记录缺失')
      }else{
        if(!M.actions(state).includes(action))throw Error('不允许的动作，序号 '+i)
        state=M.step(state,action)
        actions.push(action)
      }
      if(b.text!=='#'+i+':'+witness(state))throw Error('状态不一致，序号 '+i)
    }
    return {actions,state}
  }
  const api={witness,capture,decode}
  if(typeof module==='object'&&module.exports)module.exports=api
  else root.ABTrace=api
})(globalThis)
