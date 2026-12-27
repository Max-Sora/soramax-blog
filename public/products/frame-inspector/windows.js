const SPIKE = 1000/30;

function checkRange(data, range) {
    const [lo,hi] = range;
    if (!Number.isSafeInteger(lo) || !Number.isSafeInteger(hi) ||
        lo<0 || hi>data.duration_us || hi-lo<50000) throw Error("窗口须在记录内且至少 50 ms");
}

function around(data, center, width=2000000) {
    width = Math.min(width,data.duration_us);
    const left = Math.max(0,Math.min(data.duration_us-width,Math.round(center-width/2)));
    return [left,left+width];
}

function initial(data) {
    const worst = data.frames.reduce((a,b)=>a.ms>=b.ms?a:b);
    return {a:around(data,worst.us),b:[7500000,9500000],cursor:worst.us,mode:"aligned"};
}

function validate(data, s) {
    checkRange(data,s.a);
    checkRange(data,s.b);
    if (!Number.isSafeInteger(s.cursor) || s.cursor<s.a[0] || s.cursor>s.a[1] ||
        !["aligned","raw"].includes(s.mode)) throw Error("游标或时钟模式无效");
    return s;
}

function inside(t,[a,b]) {
    return t!==null && (t>a || (a===0 && t===0)) && t<=b;
}

function values(track, mode) {
    if (mode==="aligned" && track.clock.status!=="aligned") return [];
    if (!["aligned","raw"].includes(mode)) throw Error("时钟模式无效");
    return track.points.filter(p=>p.value!=null && p[mode+"_us"]!=null)
        .map(p=>[p[mode+"_us"],p.value]);
}

function inspect(data,t,mode="aligned") {
    const frame = data.frames.find(f=>f.us>=t);
    const state = data.intervals.find(i=>inside(t,[i.start_us,i.end_us]));
    const readings = {};
    for (const [key,stream] of Object.entries(data.streams)) {
        let best=null;
        for (const [us,v] of values(stream,mode)) {
            if (us<0 || us>data.duration_us || Math.abs(us-t)>stream.period_us) continue;
            if (!best || Math.abs(us-t)<Math.abs(best.lag)) best={lag:us-t,value:v};
        }
        readings[key]=best;
    }
    return {frame,state:mode==="aligned"?state:null,readings};
}

function summarize(data,range,mode="aligned") {
    checkRange(data,range);
    const frames = data.frames.filter(f=>inside(f.us,range)).sort((a,b)=>b.ms-a.ms||a.id-b.id);
    const events = data.events.filter(e=>inside(e.us,range));
    const metrics = {};
    for (const [k,track] of Object.entries(data.streams)) {
        const pts=values(track,mode).filter(([t])=>inside(t,range));
        const peak=pts.reduce((p,q)=>!p||p[1]<q[1]?q:p,null);
        const missing=track.clock.status!=="aligned" || !pts.length ||
            pts[0][0]-range[0]>track.period_us*1.5 || range[1]-pts.at(-1)[0]>track.period_us*1.5 ||
            pts.some(([t],i)=>i>0 && t-pts[i-1][0]>track.period_us*1.5);
        metrics[k]={peak:peak?.[1]??null,peak_us:peak?.[0]??null,count:pts.length,missing,
            mean:pts.length?pts.reduce((n,p)=>n+p[1],0)/pts.length:null};
    }
    const gpu={};
    if(mode==="aligned"){
        for(const r of data.intervals){
            const n=Math.min(r.end_us,range[1])-Math.max(r.start_us,range[0]);
            if(n>0) gpu[r.state]=(gpu[r.state]||0)+n;
        }
    }
    const spikes=frames.filter(f=>f.ms>=SPIKE);
    return {range,events,metrics,gpu,spikes,n:frames.length,worst:frames[0]??null,
        p99:frames[Math.floor(frames.length/100)]?.ms??null,
        spikeRate:frames.length?spikes.length/frames.length:null};
}

function compare(data,s) {
    validate(data,s);
    const a=summarize(data,s.a,s.mode), b=summarize(data,s.b,s.mode);
    const flags=[];
    if(s.mode==="raw") flags.push("原始时钟仅供检查偏移，已停用跨源判断");
    if(s.a[1]>s.b[0] && s.b[1]>s.a[0]) flags.push("两个窗口重叠，无法独立对照");
    if(!a.n || !b.n) flags.push("存在无呈现帧的窗口");
    if(b.spikes.length) flags.push("基线也含尖峰");
    if(b.gpu.possible_limit) flags.push("基线包含可能受限区间");
    if(a.gpu.unknown || b.gpu.unknown) flags.push("GPU 有证据不足的区间");
    if(s.mode==="aligned"){
        for(const [k,v] of Object.entries(data.streams)){
            if(v.clock.status!=="aligned") flags.push(k+" 对时被拒绝");
            else if(a.metrics[k].missing || b.metrics[k].missing) flags.push(k+" 覆盖不完整");
        }
    }
    if([...a.events,...b.events].some(e=>!e.device)) flags.push("HOST 事件无法归属设备");
    if([...a.events,...b.events].some(e=>e.bounded===false)) flags.push("有复位记录缺少两侧采样");
    const blocked=s.mode==="raw" || Object.values(data.streams).some(t=>t.clock.status!=="aligned");
    return {a,b,flags,root_cause:"unknown",
        evidence:blocked?"暂停跨源判断":flags.length?"证据有限":"仅时间共现",
        worstState:blocked || !a.worst ? null : inspect(data,a.worst.us,s.mode).state,
        p99Delta:a.n && b.n ? a.p99-b.p99:null};
}
