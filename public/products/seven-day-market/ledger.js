(function (root) {
  'use strict'
  const E=root.EconomySandbox
  const schema='market-ledger/1'
  const sample=['人数,1,1,1','1,入账,1,25,5,3','1,入账,2,18,3,2','1,交易,2,1,40,4',
    '1,核对,1291,2,2,0','2,入账,3,36,6,2','2,交易,1,3,80,8','3,交易,3,2,60,6',
    '4,入账,1,18,3,1','5,交易,3,1,45,5','6,入账,2,25,5,1','7,交易,2,3,81,9'].join('\n')
  const sum=a=>a.reduce((a,b)=>a+b,0)
  function check(ok,message) { if(!ok) throw new Error(message) }
  function verify(text) {
    check(typeof text==='string' && new TextEncoder().encode(text).length<=131072,'流水限 128 KiB。')
    const lines=text.trim().split(/\r?\n/)
    check(lines.length>=2 && lines.length<=2001,'请提供人数行和 1 至 2000 行流水。')
    let row=1
    function ok(test,msg) {check(test,'第 '+row+' 行 · '+msg)}
    function number(s,lo=0,hi=1000000) {
      ok(/^(0|[1-9]\d{0,9})$/.test(s) && Number(s)>=lo && Number(s)<=hi,'需要 '+lo+' 至 '+hi+' 的整数。')
      return Number(s)
    }
    const cols=line=>line.split(/[,，]/).map(v=>v.trim())
    const [header,...people]=cols(lines[0])
    ok(header==='人数' && people.length===3,'首行请写 人数,1,1,1')
    const counts=people.map(n=>number(n,1,16))
    const roles=counts.flatMap((n,i)=>Array(n).fill(i))
    const wallets=roles.map(()=>E.start),stock=roles.map(()=>0)
    const events=[],days=[],records=['人数,'+counts.join(',')]
    let previous=0,sealed=false
    const groups=Array.from({length:7},()=>[])
    for (row=2;row<=lines.length;row++) {
      const parts=cols(lines[row-1])
      ok(parts.length===6,'每行应有六列。')
      const d=number(parts[0],1,7)
      ok(d>=previous && !(d===previous && sealed),'按日递增，同日核对必须放在最后。')
      previous=d
      sealed=parts[1]==='核对'
      groups[d-1].push({row,parts})
      records.push(parts.join(','))
    }
    let minted=0,upkeep=0,fees=0,turnover=0,sold=0
    for(const [k,group] of groups.entries()) {
      const day=k+1, initial=sum(wallets), before=events.length
      let issued=0,charges=0,tax=0,units=0,stated=false
      const inventory=()=>[0,1,2].map(g=>sum(stock.filter((_,i)=>roles[i]===g)))
      const opening=inventory(),made=[0,0,0],used=[0,0,0]
      for(const rec of group) {
        row=rec.row
        const [,kind,a,b,c,d]=rec.parts
        if(kind==='核对') {
          ok([a,b,c,d].map(v=>number(v,0,3000000000)).every((v,i)=>v===[sum(wallets),...inventory()][i]),
             '声明的日终点数或分物品库存与实算不一致。')
          stated=true
          continue
        }
        const id=number(a,1,roles.length)-1
        if(kind==='入账') {
          const mint=number(b), cost=number(c), amount=number(d)
          ok(wallets[id]+mint>=cost,'维护费超过余额。')
          wallets[id]+=mint-cost
          stock[id]+=amount
          made[roles[id]]+=amount
          issued+=mint
          charges+=cost
          events.push({day,type:'open',id,mint,upkeep:cost,units:amount})
        } else {
          ok(kind==='交易','行类型仅限入账、交易、核对。')
          const seller=number(b,1,roles.length)-1,price=number(c,1),fee=number(d,0,price)
          const g=roles[seller]
          ok(g!==roles[id],'买卖双方须为不同类型。')
          ok(stock[seller]>0,'卖家库存不足。')
          ok(wallets[id]>=price,'买家余额不足。')
          wallets[id]-=price
          wallets[seller]+=price-fee
          stock[seller]--
          used[g]++
          units++
          tax+=fee
          turnover+=price
          events.push({day,type:'trade',g,buyer:id,seller,price,fee,ask:price,bid:price})
        }
      }
      const end=inventory(),total=sum(wallets)
      const cashGap=initial+issued-charges-tax-total
      const itemGap=sum(end.map((v,i)=>Math.abs(opening[i]+made[i]-used[i]-v)))
      check(cashGap===0 && itemGap===0,'守恒复验失败。')
      days.push({day,before,after:events.length,initial,issued,charges,tax,units,total,end,cashGap,itemGap,stated})
      minted+=issued
      upkeep+=charges
      fees+=tax
      sold+=units
    }
    check(events.length>0,'至少需要一条入账或交易记录。')
    const summary={initial:roles.length*E.start,final:sum(wallets),minted,upkeep,fees,turnover,sold}
    const run={events,summary,days}
    for (const d of days) {
      const folded=E.replay(run,counts,d.after)
      check(folded.total===d.total && d.end.every((v,g)=>v===folded.goodsMade[g]-folded.used[g]),'回放日终复验失败。')
    }
    const out={schema,records:records.join('\n'),days,summary}
    return {out,counts,run}
  }

  function fromRun(run,counts) {
    const lines=['人数,'+counts.join(',')]
    for(const e of run.events) {
      if(e.type==='open') lines.push([e.day,'入账',e.id+1,e.mint,e.upkeep,e.units].join(','))
      if(e.type==='trade') lines.push([e.day,'交易',e.buyer+1,e.seller+1,e.price,e.fee].join(','))
      if(e.type==='close' && e.g===2) {
        const d=run.days[e.day-1]
        lines.push([e.day,'核对',d.money.total,...d.endStock].join(','))
      }
    }
    const data=verify(lines.join('\n'))
    check(Object.keys(data.out.summary).every(k=>data.out.summary[k]===run.summary[k]),'方案汇总与流水不符。')
    return data
  }
  function equal(x,y) {
    if(x===y) return true
    if(!x||!y||typeof x!=='object'||typeof y!=='object'||Array.isArray(x)!==Array.isArray(y)) return false
    return Object.keys(x).length===Object.keys(y).length &&
      Object.keys(x).every(k=>Object.hasOwn(y,k)&&equal(x[k],y[k]))
  }
  function restore(obj) {
    check(obj?.schema===schema,'流水版本不支持。')
    const data=verify(obj.records)
    check(equal(data.out,obj),'流水与导出汇总不一致。')
    return data
  }
  root.MarketLedger={verify,fromRun,sample,restore,schema}
})(globalThis)
