// Classic CAN teaching model. No hardware, clock, browser or filesystem dependencies.
(function (root) {
  'use strict';
  const binary=(n,width)=>n.toString(2).padStart(width,'0');
  const hex=(n,width=3)=>'0x'+n.toString(16).toUpperCase().padStart(width,'0');
  const label=m=>hex(m.id,m.extended?8:3)+(m.remote?' RTR':'');
  function integer(n,min,max,what) {
    if (!Number.isSafeInteger(n)||n<min||n>max) throw Error(what+' 应为 '+min+' 至 '+max+' 的整数');
    return n;
  }
  function frame(m) {
    if (!m || typeof m!=='object') throw Error('报文格式有误');
    for (const k of ['extended','remote'])
      if (m[k]!==undefined && typeof m[k]!=='boolean') throw Error(k+' 应为布尔值');
    const extended=!!m.extended, remote=!!m.remote;
    const id=integer(m.id,0,extended?0x1fffffff:0x7ff,'CAN ID');
    const dlc=integer(m.dlc===undefined?0:m.dlc,0,8,'DLC');
    const fill=integer(m.fill===undefined?0:m.fill,0,255,'填充字节');
    const base=extended?id>>>18:id;
    const arb=binary(base,11)+(extended?'11'+binary(id&0x3ffff,18)+Number(remote):Number(remote)+'0');
    const fields=Array.from({length:11},(_,i)=>'ID-A['+(10-i)+']');
    fields.push(extended?'SRR':'RTR','IDE');
    if (extended) fields.push(...Array.from({length:18},(_,i)=>'ID-B['+(17-i)+']'),'RTR');
    const content='0'+arb+(extended?'00':'0')+binary(dlc,4)+(remote?'':binary(fill,8).repeat(dlc));
    // CRC-15/CAN, initial 0, MSB first. Stuff from SOF through last CRC bit.
    let crc=0;
    for (const bit of content) {
      const feedback=(crc>>14)^Number(bit);
      crc=((crc<<1)&0x7fff)^(feedback?0x4599:0);
    }
    const plain=content+binary(crc,15);
    let run=0, last='', stuffed='';
    const wireIndex=[];
    for (let i=0;i<plain.length;i++) {
      if (i>0 && i<=arb.length) wireIndex.push(stuffed.length+1);
      const bit=plain[i];
      run=bit===last?run+1:1;
      last=bit;
      stuffed+=bit;
      if (run===5) {
        last=bit==='1'?'0':'1';
        stuffed+=last;
        run=1;
      }
    }
    // CRC delimiter, successful ACK, ACK delimiter, seven EOF bits. IFS is separate.
    const bits=stuffed.length+10;
    return {id,base,extended,remote,dlc,fill,arb,fields,wireIndex,crc,
      stuffBits:stuffed.length-plain.length,bits,slotBits:bits+3};
  }

  function unique(frames) {
    if (new Set(frames.map(f=>f.arb)).size!==frames.length)
      throw Error('仲裁字段完全相同，无法分出唯一发送者。请调整 ID、格式或 RTR。');
  }
  function compete(frames,eligible) {
    let active=eligible.slice();
    const losses=[];
    for (let i=0;active.length>1;i++) {
      const dominant=active.some(k=>frames[k].arb[i]==='0');
      if (!dominant) continue;
      active=active.filter(k=>{
        if (frames[k].arb[i]==='0') return true;
        losses.push({node:k,bit:i+1,field:frames[k].fields[i],wireBit:frames[k].wireIndex[i]});
        return false;
      });
    }
    const winner=active[0];
    return {eligible,winner,losses,decision:losses.at(-1)?.bit??0};
  }
  function arbitrate(messages) {
    if (!Array.isArray(messages)||!messages.length) throw Error('至少需要一帧');
    const frames=messages.map(frame);
    unique(frames);
    return compete(frames,frames.map((_,i)=>i));
  }
  function normalize(input) {
    if (!input || ![125,250,500,1000].includes(input.kbps)) throw Error('速率可选 125、250、500、1000 kbit/s');
    const windowUs=integer(input.windowUs,1,10000000,'释放窗口 µs');
    if (!Array.isArray(input.nodes)||input.nodes.length<1||input.nodes.length>12) throw Error('需要 1 至 12 个节点');
    let count=0;
    const nodes=input.nodes.map((m,i)=>{
      const {id,extended,remote,dlc,fill}=frame(m);
      const name=m.name===undefined?'N'+(i+1):m.name;
      if (typeof name!=='string'||!name.trim()||name.length>24||/[\x00-\x1f]/.test(name)) throw Error('节点名应为 1 至 24 个可见字符');
      const phaseUs=integer(m.phaseUs===undefined?0:m.phaseUs,0,10000000,'相位 µs');
      const periodUs=integer(m.periodUs===undefined?0:m.periodUs,0,10000000,'周期 µs');
      const timeoutUs=integer(m.timeoutUs===undefined?0:m.timeoutUs,0,10000000,'心跳超时 µs');
      let mute=null;
      if (m.mute!=null) {
        if (!Array.isArray(m.mute)||m.mute.length!==2) throw Error('静默区间应有起点和终点');
        const from=integer(m.mute[0],0,10000000,'静默起点');
        mute=[from,integer(m.mute[1],from+1,10000001,'静默终点')];
      }
      if (phaseUs<windowUs) count+=periodUs?Math.ceil((windowUs-phaseUs)/periodUs):1;
      return {name:name.trim(),id,extended,remote,dlc,fill,phaseUs,periodUs,timeoutUs,mute};
    });
    if (count>2000) throw Error('窗口超过 2000 次计划释放，请缩短窗口或增大周期');
    if (new Set(nodes.map(n=>n.name)).size!==nodes.length) throw Error('节点名重复');
    return {windowUs,kbps:input.kbps,nodes};
  }
  function heartbeat(node,index,arrivals,until) {
    if (!node.timeoutUs) return [];
    const events=[];
    let deadline=node.timeoutUs;
    for (const t of arrivals) {
      if (t>until) break;
      if (t>deadline) {
        events.push({node:index,t:deadline,state:'offline'},{node:index,t,state:'online'});
      } else if (!events.length) events.push({node:index,t,state:'online'});
      deadline=t+node.timeoutUs;
    }
    if (deadline<=until) events.push({node:index,t:deadline,state:'offline'});
    return events;
  }
  function stateAt(r,node,t) {
    if (!r.config.nodes[node].timeoutUs) return 'unmonitored';
    let state='pending';
    for(const e of r.stats[node].events) {
      if (e.t>t) break;
      state=e.state;
    }
    return state;
  }
  function simulate(input) {
    const config=normalize(input), {windowUs,kbps,nodes}=config;
    const bitUs=1000/kbps;
    const frames=nodes.map(frame);
    unique(frames);
    const stats=nodes.map(()=>({sent:0,skipped:0,losses:0,worst:null,waitSumUs:0,events:[]}));
    const queues=nodes.map((node,k)=>{
      const q=[];
      for(let t=node.phaseUs;t<windowUs;t+=node.periodUs||windowUs) {
        if (node.mute && t>=node.mute[0] && t<node.mute[1]) stats[k].skipped++;
        else q.push(t);
      }
      return q;
    });
    const heads=nodes.map(()=>({priorFree:0,first:null,lostUs:0,losses:0}));
    const timeline=[], arrivals=nodes.map(()=>[]);
    let now=0,worst=null,occupiedUs=0;
    while (true) {
      const release=queues.map((q,i)=>q[stats[i].sent]??Infinity);
      const next=Math.min(...release);
      if (!Number.isFinite(next)) break;
      now=Math.max(next,now);
      const eligible=release.flatMap((t,k)=>t<=now?[k]:[]);
      const round=compete(frames,eligible);
      const k=round.winner, f=frames[k], head=heads[k];
      const end=now+bitUs*f.bits, free=end+3*bitUs;
      for (const j of eligible) {
        heads[j].first??=now;
        if (j!==k) {
          heads[j].lostUs+=free-now;
          heads[j].losses++;
          stats[j].losses++;
        }
      }
      const waitUs=now-release[k];
      const slot={index:timeline.length,...round,instance:stats[k].sent+1,release:release[k],start:now,end,free,waitUs,
        queueUs:Math.max(0,head.priorFree-release[k]),busyUs:head.first-Math.max(release[k],head.priorFree),
        lostUs:head.lostUs,lossCount:head.losses};
      timeline.push(slot);
      occupiedUs+=Math.max(0,Math.min(windowUs,free)-now);
      arrivals[k].push(end);
      if (worst==null || waitUs>timeline[worst].waitUs) worst=slot.index;
      const stat=stats[k];
      if (stat.worst==null || waitUs>timeline[stat.worst].waitUs) stat.worst=slot.index;
      stat.sent++;
      stat.waitSumUs+=waitUs;
      heads[k]={priorFree:free,first:null,lostUs:0,losses:0};
      now=free;
    }
    stats.forEach((s,k)=>{s.events=heartbeat(nodes[k],k,arrivals[k],windowUs);});
    const events=stats.flatMap(s=>s.events).sort((a,b)=>a.t-b.t);
    return {config,bitUs,frames,timeline,stats,events,worst,occupiedUs,spanUs:Math.max(windowUs,now)};
  }
  function csv(r) {
    const rows=['round,node,id,format,type,instance,release_us,start_us,eof_us,free_us,wait_us,queue_us,busy_us,lost_us,loss_count,decision_bit,competitors,loser_at_bit'];
    for (const x of r.timeline) {
      const f=r.frames[x.winner];
      rows.push([x.index+1,x.winner+1,hex(f.id,f.extended?8:3),f.extended?'EXT':'STD',f.remote?'RTR':'DATA',x.instance,
        x.release,x.start,x.end,x.free,x.waitUs,x.queueUs,x.busyUs,x.lostUs,x.lossCount,x.decision,
        x.eligible.map(k=>k+1).join('|'),x.losses.map(l=>(l.node+1)+'@'+l.bit).join('|')].join(','));
    }
    return rows.join('\r\n')+'\r\n';
  }
  const api={frame,arbitrate,simulate,stateAt,csv,label,hex};
  if (typeof module==='undefined') root.CanLab=api;
  else module.exports=api;
})(globalThis);
