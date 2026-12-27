"use strict";
const fields={disk_busy_pct:"磁盘忙碌 %",read_latency_ms:"读取延迟 ms",background_cpu_pct:"后台 CPU %",vram_pct:"显存 %",util_pct:"GPU 利用率 %",power_w:"功耗 W",core_mhz:"核心 MHz",temp_c:"温度 °C"};
const kinds={io_retry:"I/O 重试",controller_reset:"控制器复位",io_warning:"I/O 警告",sample:"计数采样",surprise_removal:"意外移除"};
const header="schema,source,device,seq,utc,kind,value,wrap";
const limit=2097152;
const ensure=(ok,msg)=>{if(!ok)throw Error(msg)};
const exact=(o,keys)=>o && typeof o==="object" && Object.keys(o).sort().join()===keys.slice().sort().join();
function utc(s){
 const m=/^((?:20\d\d)-\d\d-\d\d)T([0-9]{2}:[0-9]{2}:[0-9]{2})(?:\.(\d{1,6}))?(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(s);
 if(!m||m[4]==="-00:00")return NaN;
 const bare=m[1]+"T"+m[2],check=Date.parse(bare+"Z");
 if(!Number.isFinite(check)||new Date(check).toISOString().slice(0,19)!==bare)return NaN;
 return Date.parse(bare+m[4])*1000+Number((m[3]||"").padEnd(6,"0"));
}
function stamp(t){return new Date(Math.floor(t/1000)).toISOString().slice(0,19)+"."+String(t%1000000).padStart(6,"0")+"Z"}
function defaults(d){
 const w=d.frames.reduce((a,b)=>!a||a.ms<b.ms?b:a,null);
 const span=Math.min(d.duration_us,2000000,Math.max(50000,Math.floor(d.duration_us/4)));
 const fixed=d.builtin||d.fixedFixture;
 const {gap,modulus}=d.suggested;
 return {fps:60,gap:fixed?12:Number.isInteger(gap)&&gap>=1&&gap<=3600?gap:null,window:150,
   modulus:fixed?256:Number.isInteger(modulus)&&modulus>=2&&modulus<=4294967296?modulus:null,device:d.devices[0]||"HOST",warmup:0,
   a:around(d,w?.us??d.duration_us/2,span),b:d.builtin?[7500000,9500000]:[0,span]};
}
function distribution(d,range,fps){
 const selection=summarize(d,range),f=selection.n;
 let duration=0,streak=0,longest=0,count=0;
 const sorted=selection.spikes;
 const all=d.frames.filter(x=>inside(x.us,range));
 const lost=new Set(d.interruptions);
 for(const x of all){
  if(lost.has(x.us))streak=0;
  if(x.ms*fps>1000+1e-8){duration+=x.ms;count++;streak+=x.ms;longest=Math.max(longest,streak)}
  else streak=0;
 }
 const rank=all.map(x=>x.ms).sort((a,b)=>a-b);
 return {n:f,p95:f?rank[Math.ceil(f*.95)-1]:null,p99:selection.p99,worst:selection.worst,
    over:count,over_ms:+duration.toFixed(3),longest_ms:+longest.toFixed(3),stalls:sorted.length,
    stall_ms:+sorted.reduce((s,v)=>s+v.ms,0).toFixed(3)};
}
function calculate(d,o){
 ensure(exact(o,["fps","gap","window","modulus","device","warmup","a","b",...["warmUnit","traceWindow"].filter(k=>Object.hasOwn(o,k))]),"报告配置字段无效");
 for(const [k,min,max] of [["fps",15,360],["gap",1,3600],["window",0,5000],["modulus",2,4294967296],["warmup",0,86400]])
    ensure((o[k]===null&&(k==="modulus"||k==="gap"))||(Number.isInteger(o[k])&&o[k]>=min&&o[k]<=max),k+" 须为 "+min+" 至 "+max+" 的整数");
 ensure((d.devices.length?d.devices:["HOST"]).includes(o.device),"未知设备分组");

 for(const k of ["a","b"]){
  ensure(Array.isArray(o[k])&&o[k].length===2,"时间窗格式错误");
  checkRange(d,o[k]);
 }
 ensure(o.warmUnit===undefined||["seconds","frames"].includes(o.warmUnit),"预热单位错误");
 ensure(o.traceWindow===undefined||Number.isInteger(o.traceWindow)&&o.traceWindow>=0&&o.traceWindow<=3600,"配对半窗须为 0–3600 整秒");
 const byFrames=o.warmUnit==="frames";
 if(byFrames&&o.warmup)ensure(o.warmup<d.frames.length,"预热帧数超出记录");
 const start=byFrames?(o.warmup?d.frames[o.warmup-1].us:0):o.warmup*1e6;
 ensure(start<d.duration_us&&(!o.warmup||d.frames.some(f=>f.us>start)),"预热已覆盖整条记录");
 const frames=d.frames.filter(f=>f.us>start),series={...d,frames};
 const ab=compare(series,{a:o.a,b:o.b,cursor:o.a[0],mode:"aligned"});
 const a=distribution(series,o.a,o.fps),b=distribution(series,o.b,o.fps),total=distribution(series,[0,d.duration_us],o.fps);
 const warmup={unit:o.warmUnit??"seconds",cut_us:start,excluded:d.frames.length-frames.length,
   original:start?distribution(d,[0,d.duration_us],o.fps):total,
   pre:distribution({...d,frames:d.frames.filter(f=>f.us<=start)},[0,d.duration_us],o.fps)};
 const spans=pairIntervals(d,o),records=d.events.filter(e=>e.device===o.device||!e.device);
 const discrete=records.filter(e=>e.kind!=="sample"&&!snapshots.includes(e.kind)&&!e.quality);
 const tolerance=o.window*1000;
 const spike=a.worst, t=spike?.us;
 const near=spike?discrete.filter(e=>Math.abs(e.us-t)<=tolerance):[];
 const reading=spike?inspect(series,t):null;
 const candidates=[],warnings=[...ab.flags];
 const val=k=>reading?.readings[k]?.value;
 const load=val("disk_busy_pct"), latency=val("read_latency_ms");
 if(spike&&spike.ms*o.fps>1000){
  if(load>=80&&latency>=15)candidates.push("存储拥塞");
  if(val("background_cpu_pct")>=75)candidates.push("后台 CPU 高负载");
  if(val("vram_pct")>=90)candidates.push("显存占用偏高");
  if(reading.state?.state==="possible_limit")candidates.push("GPU 可能受限");
  else if(!d.builtin&&val("util_pct")>=90)candidates.push("GPU 高负载");
  if(!d.blocked.includes(o.device)&&!d.blocked.includes('SYS')&&near.some(e=>e.device))candidates.push("邻近存储事件");
 }
 if(d.capture){
  for(const [key,v] of Object.entries(d.streams))if(v.clock.status!=="aligned")
   warnings.push(fields[key]+" 校正不可用 · "+clockReasons[v.clock.status]);
 }else if(!d.builtin)warnings.push("时钟仅依赖输入声明，未套用样例 GPU 分类");
 if(d.issues.length)warnings.push("有 "+d.issues.length+" 条质量提示，请按设备复核");
 if(d.blocked.includes(o.device))warnings.push("设备顺序或来源不确定，禁止区间关联");
 if(spans.some(r=>r.delta==null))warnings.push("区间变化无法确定");
 if(spans.length&&o.gap===null)warnings.push("缺口阈值未核实，关联未知");
 if(spans.some(r=>r.wrap)&&o.modulus===null)warnings.push("请核实原始计数模数，回绕增量未知");
 if(spans.some(r=>r.gap))warnings.push("存在 SSD 采样缺口");
 if(!spans.length)warnings.push("SSD 计数覆盖不足");
 if(spike&&(load==null||latency==null))warnings.push("目标帧缺少存储读数");
 if(d.interruptions.length)warnings.push("帧间时间不连续，需补采");
 if(total.n<100)warnings.push("正式帧少于 100，P99 样本不足");
 if(o.a[0]<start||o.b[0]<start)warnings.push("观察窗含预热段，已剔除预热帧");
 const frameDecision=total.n<100||d.interruptions.length?"需补测":total.p99*o.fps>1000?"超出预算":"满足预算";
 const blocked=!a.n||!b.n||d.interruptions.length||(o.a[1]>o.b[0]&&o.b[1]>o.a[0]);
 const advice={"存储拥塞":"对照相同路线的空闲磁盘窗口，复核延迟峰值","邻近存储事件":"按设备行号核实复位与计数两侧采样","GPU 可能受限":"对照相同负载下的温度、功耗和核心频率","GPU 高负载":"固定帧率与画质后复测","后台 CPU 高负载":"固定后台负载重复同一路线","显存占用偏高":"降低纹理占用后重复同一段"};
 const ssd_window=spans.find(z=>z.from<t&&t<=z.to)??null;
 if(!ssd_window&&spike)warnings.push("目标不在计数采样覆盖内");
 return {warmup,trace:traceReview(d,o,spans),...(d.capture?{clock_review:clockReview(d,spike)}:{}),quality:qualitySummary(d,o),issues:d.issues,disk_checks:diskChecks(d),ssd_window,retest:candidates.map(v=>advice[v]),frameDecision,budget_ms:1000/o.fps,total,a,b,p99_delta_ms:blocked?null:ab.p99Delta,
    spans,near,reading,candidates,warnings:[...new Set(warnings)],duplicates:d.duplicates,clock_breaks:d.interruptions.length,
    device:o.device,epoch:stamp(d.epoch),source:d.source,root_cause:"unknown"};
}
