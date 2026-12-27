"use strict";
// One computer, multiple anonymized disks. No free text or actual source clock.
const shareCases=[
 "trace1,synthetic,D01,1,2032-06-01T00:00:00Z,capacity_gb,512,",
 "trace1,synthetic,D01,2,2032-06-01T00:00:00Z,health_percent,96,",
 "trace1,synthetic,D01,3,2032-06-01T00:00:00Z,power_on_hours,30,",
 "trace1,synthetic,D02,4,2032-06-01T00:00:00Z,capacity_gb,256,",
 "trace1,synthetic,D02,5,2032-06-01T00:00:00Z,health_percent,92,",
 "trace1,synthetic,D01,6,2032-06-01T00:00:00Z,sample,255,",
 "trace1,synthetic,D02,7,2032-06-01T00:00:00Z,sample,10,",
 "trace1,synthetic,D01,8,2032-06-01T00:00:01Z,controller_reset,,",
 "trace1,synthetic,D01,9,2032-06-01T00:00:02Z,sample,1,1",
 "trace1,synthetic,D02,10,2032-06-01T00:00:02Z,sample,11,",
 "trace1,synthetic,D02,11,2032-06-01T00:00:02Z,sample,12,",
 "trace1,synthetic,D01,12,2032-06-01T00:00:03Z,sample,,",
 "trace1,synthetic,D01,13,2032-06-01T00:00:05Z,sample,2,",
 "trace1,synthetic,D02,14,2032-06-01T00:00:05Z,sample,13,",
 "trace1,synthetic,D01,15,2032-06-01T00:00:06Z,capacity_gb,512,",
 "trace1,synthetic,D01,16,2032-06-01T00:00:06Z,health_percent,78,",
 "trace1,synthetic,D01,17,2032-06-01T00:00:06Z,power_on_hours,31,",
 "trace1,synthetic,D02,18,2032-06-01T00:00:06Z,capacity_gb,256,",
 "trace1,synthetic,D02,19,2032-06-01T00:00:06Z,health_percent,91,"
];
const transferDemo=[header,...shareCases].join("\n")+"\n";
function snapshotRounds(d){
 const snapshotsByTime=new Map();
 for(const e of d.events.filter(e=>snapshots.includes(e.kind))){
  if(!snapshotsByTime.has(e.us))snapshotsByTime.set(e.us,new Map());
  const group=snapshotsByTime.get(e.us);
  if(!group.has(e.device))group.set(e.device,{});
  group.get(e.device)[e.kind]=e.quality||d.blocked.includes(e.device)?null:e.value;
 }
 return [...snapshotsByTime.values()];
}
function snapshotDisks(d,round){
 const ids=d.format==="batch"?d.devices.filter(dev=>round.has(dev)):d.devices;
 return ids.map(dev=>Object.fromEntries(snapshots.map(k=>[k,round.get(dev)?.[k]??null])));
}
function batchFile(d,o){
 const r=calculate(d,o);
 ensure(d.devices.length>0&&d.devices.length<=16,"匿名验机批次仅支持 1–16 块磁盘，请分开导入");
 const rounds=snapshotRounds(d);
 if(!rounds.length)rounds.push(new Map());
 ensure(rounds.length<=12,"一次只交接最多 12 轮磁盘读数");
 const inspections=rounds.map((round,i)=>({
   at:new Date(Date.UTC(2000,0,1,0,i)).toISOString(),
   pc:{disks:snapshotDisks(d,round)}
 }));
 const score=qualitySummary(d,o).map(({device, ...q})=>q);
 const summary={schema:"budget-summary/1",frame_count:r.total.n,p99_ms:r.total.p99,
      target_fps:o.fps,over_frames:r.total.over,stall_ms:r.total.stall_ms,
      evidence:r.total.n<100||r.clock_breaks?"insufficient":r.total.p99*o.fps>1000?"over":"within",
      root_cause:"unknown",disks:score};
 return {schema:"inspection-batch/1",devices:[{inspections}],performance:summary};
}
function receiveBatch(x){
 ensure(Array.isArray(x.devices)&&x.devices.length===1,"本工具只复核单机批次，请勿合并设备");
 const rounds=x.devices[0]?.inspections;
 ensure(Array.isArray(rounds)&&rounds.length&&rounds.length<=12,"验机批次轮数无效");
 const p=projection();let seq=0;
 rounds.forEach((r,i)=>{
   const disks=r?.pc?.disks;
   ensure(Array.isArray(disks)&&disks.length&&disks.length<=16,"批次缺少可核对的磁盘");
   disks.forEach((disk,n)=>{
    ensure(disk&&typeof disk==="object"&&!Array.isArray(disk),"批次磁盘格式无效");
    for(const k of snapshots){
     const value=disk[k]??null;
     ensure(value===null||validReading(k,value),
       "第 "+(i+1)+" 轮，第 "+(n+1)+" 盘 · "+nativeKinds[k]+" 须为范围内数字，最多六位小数，未测填 null。未替换已有报告。");
     p.push("D"+String(n+1).padStart(2,"0"),++seq,
       new Date(Date.UTC(2000,0,1,0,i)).toISOString(),k,value,0,i+1);
    }
   });
 });
 return {...p,format:"batch",source:"anonymous"};
}
function diskChecks(d){
 const disks=snapshotDisks(d,snapshotRounds(d).at(-1)??new Map());
 // Sum millionths of GB as safe integers. At most 99 slots at 10^7 GB each.
 const total=disks.length&&disks.every(d=>d.capacity_gb!=null)
   ?disks.reduce((sum,d)=>sum+Math.round(d.capacity_gb*1e6),0)/1e6:null;
 return {count:disks.length,total,
   review:disks.some(d=>d.health_percent!==null&&d.health_percent<80),missing:disks.filter(d=>d.health_percent===null).length};
}
