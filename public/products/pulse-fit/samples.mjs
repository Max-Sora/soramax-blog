const base={
  format:'numeric-replay/1',model:'window-lab/ms-1',
  timeUnit:'ms',rateUnit:'x',window:[100,200],
  actions:[
    {id:1,start:50,hits:[[50,20],[50,30],[80,40],[130,50],[149,60]]
      .map(([offset,base],i)=>({key:i+1,offset,base,rate:1}))},
    {id:2,start:150,hits:[{key:1,offset:10,base:30,rate:1},{key:2,offset:49,base:25,rate:1}]}
  ]
}
const next=structuredClone(base)
next.actions[0].hits[1].rate=1.2
next.actions[0].hits.splice(2,1)
next.actions[0].hits[2].offset=135
next.actions[0].hits[3].offset=150
next.timeUnit='s'
next.rateUnit='%'
next.window=next.window.map(t=>t/1000)
for(const step of next.actions){
  step.start/=1000
  for(const hit of step.hits){
    hit.offset/=1000
    hit.rate*=100
  }
}
export const samples=[base,next].map(x=>JSON.stringify(x,null,2)+'\n')
