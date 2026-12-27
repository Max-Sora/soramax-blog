/* Pure, local seven-day market. All point and inventory postings are integers. */
(function(root) {
  'use strict'
  const groups = ['采集者','工匠','探索者']
  const goods = ['方片','圆环','棱晶']
  const anchors = [40,60,80]
  const start = 420
  const trials = 24
  const defaults = {
    seed: 731, counts:[10,8,6],
    base:{grant:75, upkeep:6, fee:3, support:0, yield:[195,240,135]},
    revision:{grant:65, upkeep:25, fee:35, support:100, yield:[195,240,350]}
  }
  const metrics = ['growth','gini','deviation','shortage','unfilled']
  const modes = ['base','revision']
  const sum = a => a.reduce((x,y)=>x+y,0)
  const mean = a => a.length ? sum(a)/a.length : null
  const clamp = (x,lo,hi) => Math.max(lo, Math.min(x,hi))
  const pct = (x,n) => n ? 100*x/n : null
  const tri = fn => [0,1,2].map(fn)
  const zero = () => [0,0,0]
  function requireThat(ok) {
    if (!ok) throw Error('参数、账本或回放文件不符合当前模型。')
  }
  function keys(x,names) {
    requireThat(x && typeof x==='object' && !Array.isArray(x) &&
      Object.keys(x).length===names.length && names.every(k=>Object.hasOwn(x,k)))
  }
  function integer(x,min,max) {
    requireThat(Number.isSafeInteger(x) && x>=min && x<=max)
    return x
  }
  function triple(a,lo,hi) {
    requireThat(Array.isArray(a) && a.length===3)
    return tri(i=>integer(a[i],lo,hi))
  }
  function validate(input) {
    keys(input,['seed','counts',...modes])
    const result = {seed:integer(input.seed,1,999999999),counts:triple(input.counts,1,16)}
    for (const m of modes) {
      const p = input[m]
      keys(p,['grant','upkeep','fee','support','yield'])
      result[m]={grant:integer(p.grant,0,200),upkeep:integer(p.upkeep,0,200),
        fee:integer(p.fee,0,40),support:integer(p.support,0,100),yield:triple(p.yield,0,600)}
    }
    return result
  }

  // Draw all shocks before matching. A policy cannot change subsequent draws.
  function weather(counts,seed) {
    let x = seed >>> 0
    function draw(n) {
      x = (Math.imul(x,1664525)+1013904223)>>>0
      return Math.floor((x/4294967296)*n)
    }
    const roles = counts.flatMap((n,r)=>Array(n).fill(r))
    const days = Array.from({length:7},()=>roles.map(role=>({
      role, productivity:draw(100), reward:70+draw(61), offer:86+draw(25),
      tie:draw(1e6), needs:tri(g=>g===role ? 0 : (draw(100)<25 ? 2 : 1)),
      bids:tri(()=>88+draw(35))
    })))
    return {roles,days}
  }

  function distribution(wallets,roles) {
    const sorted = [...wallets].sort((a,b)=>a-b)
    const n = sorted.length, total = sum(sorted)
    const quant = q => sorted[Math.floor((n-1)*q)]
    return {total, p10:quant(.1),median:quant(.5),p90:quant(.9),
      gini:total ? sum(sorted.map((v,i)=>(2*i+1-n)*v))/(n*total) : null,
      byGroup:tri(r=>{
        const points = wallets.filter((_,i)=>roles[i]===r)
        return {total:sum(points),average:mean(points),share:pct(sum(points),total)}
      })}
  }

  function simulate(shocks,p,record=true) {
    const {roles} = shocks
    const wallets = roles.map(()=>start), stock = roles.map(()=>0)
    const events = [], days = []
    let reference = [...anchors]
    const post = e => {if (record) events.push(e)}
    for (const [idx,actors] of shocks.days.entries()) {
      const day = idx+1
      const initial = sum(wallets), opening = tri(g=>sum(stock.filter((_,i)=>roles[i]===g)))
      let minted=0, upkeep=0, fees=0, turnover=0
      const produced=zero(), consumed=zero()
      const rewards=actors.map(a=>Math.round(p.grant*a.reward/100))
      const pooled=rewards.map(v=>Math.floor(v*p.support/100))
      const fund=sum(pooled)
      // Raise the poorest balances first. Resolve whole-point ties by the day's draw.
      const afterBase=wallets.map((v,id)=>v+rewards[id]-pooled[id])
      const order=actors.map((a,id)=>id).sort((a,b)=>afterBase[a]-afterBase[b] || actors[a].tie-actors[b].tie)
      const support=actors.map(()=>0)
      let left=fund, level=afterBase[order[0]]
      for (let n=1; n<=order.length; n++) {
        const next=afterBase[order[n]]
        if (n===order.length || (next-level)*n>left) {
          for (let j=0;j<n;j++) {
            const id=order[j]
            support[id]=level-afterBase[id]+Math.floor(left/n)+(j<left%n ? 1 : 0)
          }
          break
        }
        left-=(next-level)*n
        level=next
      }
      requireThat(sum(support)===fund)
      actors.forEach((a,id)=>{
        const amount = rewards[id]-pooled[id]+support[id]
        const charge = Math.min(wallets[id]+amount,p.upkeep)
        const units = Math.floor((p.yield[a.role]+a.productivity)/100)
        wallets[id] += amount-charge
        stock[id] += units
        minted+=amount
        upkeep+=charge
        produced[a.role]+=units
        post({day,type:'open',id,mint:amount,support:support[id],upkeep:charge,units})
      })
      // Independent envelopes for the two other goods. Same-day receipts stay locked.
      const envelopes = wallets.map(v=>Math.floor(v/2))
      const markets = tri(g=>{
        const sellers=[], buyers=[]
        actors.forEach((a,id)=>{
          if (a.role===g && stock[id]) {
            const discount = Math.min(12,Math.max(0,stock[id]-3)*2)
            sellers.push({id,tie:a.tie,ask:Math.round(reference[g]*(a.offer-discount)/100)})
          }
          if (a.needs[g]) buyers.push({id,tie:a.tie,left:a.needs[g],funds:envelopes[id],
            bid:Math.round(reference[g]*a.bids[g]/100)})
        })
        sellers.sort((a,b)=>a.ask-b.ask || a.tie-b.tie)
        buyers.sort((a,b)=>b.bid-a.bid || a.tie-b.tie)
        const supply=opening[g]+produced[g], demand=sum(buyers.map(b=>b.left))
        let revenue=0, at=0
        for (const b of buyers) {
          while (b.left && at<sellers.length) {
            const s=sellers[at], limit=Math.min(b.bid,b.funds)
            if (limit<s.ask) break
            const price=Math.floor((limit+s.ask)/2)
            const fee=Math.floor(price*p.fee/100)
            wallets[b.id]-=price
            wallets[s.id]+=price-fee
            stock[s.id]--
            consumed[g]++
            b.left--
            b.funds-=price
            revenue+=price
            turnover+=price
            fees+=fee
            post({day,type:'trade',g,buyer:b.id,seller:s.id,price,fee,ask:s.ask,bid:limit})
            if (!stock[s.id]) at++
          }
        }
        const sold=consumed[g]
        const price=sold ? revenue/sold : null
        const shortage=Math.max(0,demand-supply)
        const pressure=(demand-supply)/Math.max(1,demand+supply)
        const next=clamp(Math.round((.6*reference[g]+.4*(price??reference[g]))*(1+.32*pressure)),
                         Math.round(anchors[g]*.35),anchors[g]*3)
        const market={g,reference:reference[g],supply,demand,sold,price,next,shortage,
          unmatched:Math.min(supply,demand)-sold}
        post({day,type:'close',...market})
        return market
      })
      reference=markets.map(m=>m.next)
      const endStock=tri(g=>sum(stock.filter((_,i)=>roles[i]===g)))
      requireThat(wallets.every(v=>Number.isSafeInteger(v)&&v>=0) && stock.every(v=>v>=0))
      requireThat(sum(wallets)===initial+minted-upkeep-fees &&
        endStock.every((v,g)=>v===opening[g]+produced[g]-consumed[g]))
      requireThat(minted===sum(rewards))
      days.push({day,initial,minted,support:fund,upkeep,fees,turnover,produced,consumed,endStock,markets,
        money:distribution(wallets,roles)})
    }
    const markets=days.flatMap(d=>d.markets)
    const prices=markets.filter(m=>m.price!==null)
    const demand=sum(markets.map(m=>m.demand))
    const end=days[6].money, initial=roles.length*start
    const summary={initial,final:end.total,growth:pct(end.total-initial,initial),gini:end.gini,
      minted:sum(days.map(d=>d.minted)),support:sum(days.map(d=>d.support)),upkeep:sum(days.map(d=>d.upkeep)),fees:sum(days.map(d=>d.fees)),
      turnover:sum(days.map(d=>d.turnover)),observed:prices.length,
      deviation:mean(prices.map(m=>100*Math.abs(m.price/anchors[m.g]-1))),
      demand,sold:sum(markets.map(m=>m.sold)),shortage:pct(sum(markets.map(m=>m.shortage)),demand),
      unfilled:pct(sum(markets.map(m=>m.demand-m.sold)),demand)}
    return {summary,days,events}
  }

  // Fold any event prefix for playback. At full length also verify each daily close.
  function replay(run,counts,limit=run.events.length) {
    const roles=counts.flatMap((n,r)=>Array(n).fill(r))
    const wallets=roles.map(()=>start), stock=roles.map(()=>0)
    const opening=roles.length*start
    const goodsMade=zero(),used=zero()
    let minted=0,upkeep=0,fees=0,turnover=0
    integer(limit,0,run.events.length)
    for (let i=0;i<limit;i++) {
      const e=run.events[i]
      if (e.type==='open') {
        minted+=e.mint
        upkeep+=e.upkeep
        wallets[e.id]+=e.mint-e.upkeep
        stock[e.id]+=e.units
        goodsMade[roles[e.id]]+=e.units
        requireThat(wallets[e.id]>=0)
      } else if (e.type==='trade') {
        requireThat(roles[e.seller]===e.g && roles[e.buyer]!==e.g && e.price>=e.ask &&
          e.price<=e.bid && e.fee>=0 && e.fee<=e.price)
        stock[e.seller]--
        used[e.g]++
        wallets[e.buyer]-=e.price
        wallets[e.seller]+=e.price-e.fee
        fees+=e.fee
        turnover+=e.price
        requireThat(stock[e.seller]>=0 && wallets[e.buyer]>=0)
      } else {
        requireThat(e.type==='close' && e.sold<=Math.min(e.supply,e.demand) &&
          e.sold+e.unmatched+e.shortage===e.demand)
        if (e.g===2) {
          const day=run.days[e.day-1]
          requireThat(sum(wallets)===day.money.total && sum(wallets)===opening+minted-upkeep-fees &&
            day.endStock.every((n,g)=>n===goodsMade[g]-used[g]))
        }
      }
    }
    const total=sum(wallets)
    requireThat(total===opening+minted-upkeep-fees &&
      goodsMade.every((n,g)=>n-used[g]===sum(stock.filter((_,i)=>roles[i]===g))))
    if (limit===run.events.length) {
      const s=run.summary
      requireThat(s.minted===minted && s.fees===fees && s.upkeep===upkeep && s.final===total &&
        s.sold===sum(used) && s.turnover===turnover)
    }
    return {total,minted,fees,upkeep,turnover,wallets,stock,roles,goodsMade,used}
  }

  function bands(pairs) {
    const out={}
    for (const key of metrics) {
      const valid=pairs.filter(pair=>pair.every(r=>r[key]!==null))
      const band=i=>{
        const a=valid.map(pair=>pair[i][key]).sort((x,y)=>x-y)
        return {average:mean(a),p10:a[Math.floor((a.length-1)*.1)]??null,p90:a[Math.floor((a.length-1)*.9)]??null}
      }
      const diff=valid.map(([a,b])=>key==='growth' ? Math.abs(b[key])-Math.abs(a[key]) : b[key]-a[key])
      out[key]={base:band(0),revision:band(1),n:valid.length,
        better:diff.filter(d=>d<0).length,worse:diff.filter(d=>d>0).length,tied:diff.filter(d=>d===0).length}
    }
    return out
  }

  function compare(input=defaults) {
    const params=validate(input)
    const pairs=[], runs={}
    for(let i=0;i<trials;i++) {
      const shocks=weather(params.counts,params.seed+i)
      pairs.push(modes.map(m=>{
        const run=simulate(shocks,params[m],i===0)
        if (!i) {
          replay(run,params.counts)
          runs[m]=run
        }
        return run.summary
      }))
    }
    return {schema:'economy-sandbox/1',params,runs,trials,bands:bands(pairs)}
  }

  function restore(text) {
    requireThat(typeof text==='string' && text.length<=1048576)
    let raw
    try {raw=JSON.parse(text)} catch {throw Error('无法解析回放 JSON。')}
    requireThat(raw?.schema==='economy-sandbox/1')
    const computed=compare(validate(raw.params))
    function equal(x,y) {
      if (x===y) return true
      if (!x || !y || typeof x!=='object' || typeof y!=='object' || Array.isArray(x)!==Array.isArray(y)) return false
      const ks=Object.keys(x)
      return ks.length===Object.keys(y).length && ks.every(k=>Object.hasOwn(y,k)&&equal(x[k],y[k]))
    }
    requireThat(equal(computed,raw))
    return computed
  }
  const api={compare,restore,replay,defaults,metrics,groups,goods,anchors,start,trials}
  if(typeof module!=='undefined' && module.exports) module.exports=api
  else root.EconomySandbox=api
})(globalThis)
