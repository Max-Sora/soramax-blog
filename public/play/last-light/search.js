(()=>{
// Independent search. Only the generated scenario is input, never call step inside DFS.
function solve(g,focus='base'){
  if(!['base','radio','bench','street'].includes(focus))throw Error('unknown search goal')
  const q=g.rules, R=q.radio+3*(focus==='radio'), B=q.bench+3*(focus==='bench')
  const tail=[0,0,0,0,0,0,0,0,0].map((_,i)=>g.hours.slice(i).reduce(([x,y],h)=>[x+h.cold,y+h.light],[0,0]))
  const moves=g.hours.map(h=>{
    const list=[]
    for(let k=0;k<81;k++){
      const power=[1,3,9,27].map(d=>Math.floor(k/d)%3)
      const used=power.reduce((s,x)=>s+x,0)
      if(used>q.limit)continue
      const fix=power[h.fault]>0
      // Only effective allocations. Wasting a unit on a fault is handled below.
      const hit=+(power[h.ask]>=h.need)
      const add=(repair,raw,wh,part,cold,light)=>list.push({a:{power:raw,fix:repair},wh,part,
        dc:power[0]*2-h.cold-cold,dl:power[3]*2-h.light-light,
        r:power[1],b:power[2],hit})
      if(!fix)add(false,power,used,0,0,0)
      else {
        add(true,power,used+(h.cost==='cell'),+(h.cost==='part'),+(h.cost==='cold'),+(h.cost==='light'))
        if(power[h.fault]===1&&used<q.limit){
          const raw=[...power]
          raw[h.fault]++
          add(false,raw,used+1,0,0,0)
        }
      }
    }
    return list
  })
  const failed=new Set(), path=[]
  function dfs(i,c,l,r,b,f,e,p){
    if(c<1||l<1||e<0||p<0)return false
    const left=8-i
    if(f>left||r>2*left||b>2*left)return false
    const [dc,dl]=tail[i]
    const bound=r+b+Math.max(0,Math.ceil((dc+1-c)/2))+Math.max(0,Math.ceil((dl+1-l)/2))
    if(bound>e||bound>q.limit*left)return false
    if(!left)return true
    const id=(((((((i*7+c)*6+l)*16+r)*16+b)*10+f)*26+e)*6+p)
    if(failed.has(id))return false
    const options=[]
    for(const m of moves[i]){
      if(m.part>p||m.wh>e||f-m.hit>=left||c+m.dc<=0||l+m.dl<=0)continue
      const score=20*m.hit*(f>0)-9*m.part-5*(m.wh-m.r-m.b)-8*(Math.max(0,m.r-r)+Math.max(0,m.b-b))
        +Math.min(m.r,r)*r+Math.min(m.b,b)*b+Math.min(3,c+m.dc)+Math.min(3,l+m.dl)
      options.push([score,m])
    }
    options.sort((x,y)=>y[0]-x[0])
    for(const [,m] of options){
      path.push(m.a)
      if(dfs(i+1,Math.min(6,c+m.dc),Math.min(5,l+m.dl),Math.max(0,r-m.r),Math.max(0,b-m.b),Math.max(0,f-m.hit),e-m.wh,p-m.part))return true
      path.pop()
    }
    failed.add(id)
    return false
  }
  return dfs(0,4,3,R,B,focus==='street'?8:q.favors,25,q.parts)?path:null
}
if(typeof module!=='undefined')module.exports=solve
else globalThis.searchGrid=solve

})()
