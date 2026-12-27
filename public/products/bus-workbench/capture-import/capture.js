(function (root) {
  'use strict';
  const Bus = typeof module === 'undefined' ? root.Bus : require('../bus.js');
  const Wave = typeof module === 'undefined' ? root.Wave : require('../wave.js');
  const error = (line, message) => { throw Error('第 ' + line + ' 行 · ' + message); };
  const units = Bus.timePowers;
  const canonical = s => s.toLowerCase().replace(/[μµ]/g,'u');

  async function* chunks(source,size) {
    if (typeof source==='string') {
      for(let i=0;i<source.length;i+=size) yield source.slice(i,i+size);
    } else if (typeof Blob!=='undefined' && source instanceof Blob) {
      for(let i=0;i<source.size;i+=size) yield new Uint8Array(await source.slice(i,i+size).arrayBuffer());
    } else if (source instanceof Uint8Array) {
      for(let i=0;i<source.length;i+=size) yield source.subarray(i,i+size);
    } else {
      yield* source;
    }
  }
  async function* lines(source,size=65536) {
    if (!Number.isSafeInteger(size) || size<1) throw Error('分块大小必须为正整数');
    const decoder=new TextDecoder('utf-8',{fatal:true});
    let pending='', line=0;
    for await (const part of chunks(source,size)) {
      const text=pending+(typeof part==='string'?part:decoder.decode(part,{stream:true}));
      let pos=0, end;
      while ((end=text.indexOf('\n',pos))!==-1) {
        if (end-pos>1048576) error(line+1,'单行过长');
        yield {line:++line,text:text.slice(pos,end).replace(/\r$/,'').replace(/^\uFEFF/,'')};
        pos=end+1;
      }
      pending=text.slice(pos);
      if (pending.length>1048576) error(line+1,'单行过长');
    }
    pending+=decoder.decode();
    if (pending) yield {line:++line,text:pending.replace(/^\uFEFF/,'').replace(/\r$/,'')};
  }

  function fields(text,sep,line) {
    const result=[];
    let value='', quoted=false, closed=false;
    for(let i=0;i<text.length;i++) {
      const ch=text[i];
      if (quoted) {
        if (ch!=='"') value+=ch;
        else if (text[i+1]==='"') { value+='"'; i++; }
        else {quoted=false; closed=true;}
      } else if (ch===sep) {
        result.push(value.trim()); value=''; closed=false;
      } else if (ch==='"' && !value.trim() && !closed) quoted=true;
      else if (ch==='"' || (closed && ch.trim())) error(line,'字段引号错误');
      else value+=ch;
    }
    if (quoted) error(line,'引号未闭合，不支持字段跨行');
    result.push(value.trim());
    return result;
  }
  function csvHeader(text,line,options) {
    const sep=text.replace(/"(?:[^"]|"")*"/g,'').match(/[;,\t]/)?.[0];
    if (!sep) error(line,'CSV 需要逗号、分号或制表符');
    const names=fields(text,sep,line);
    if (names.some(n=>!n) || new Set(names).size!==names.length) error(line,'列名为空或重复');
    const timeColumns=names.map(n=>{
      const m=canonical(n).match(/^(?:time(?:stamp)?|t|时间)(?:\s*(?:_\s*([munpf]?s)|\[([munpf]?s)\]|\(([munpf]?s)\)|\s+([munpf]?s)))?$/);
      return m ? (m.slice(1).find(Boolean)||'') : null;
    });
    const candidates=timeColumns.flatMap((m,i)=>m!==null?[i]:[]);
    if (candidates.length!==1) error(line,'需要唯一时间列 Time / Timestamp / t / 时间');
    const index=candidates[0], unit=timeColumns[index] || options.unit || '';
    if (unit && !Object.hasOwn(units,canonical(unit))) error(line,'未知表头单位 '+unit);
    return {format:'csv',channels:names.filter((_,i)=>i!==index),unit,time:names[index],names,sep,index};
  }
  function choose(meta,options,line) {
    const find=(key)=>{
      const matches=meta.channels.filter(n=>n.split('.').at(-1).toLowerCase()===key);
      const name=options[key] || (matches.length===1 ? matches[0] : null);
      if (!meta.channels.includes(name)) error(line,'请选择 '+key.toUpperCase()+' 通道');
      return name;
    };
    const scl=find('scl'), sda=find('sda');
    if (scl===sda || (meta.ids && meta.ids.get(scl)===meta.ids.get(sda))) error(line,'两路不能选择相同信号');
    return {scl,sda};
  }

  async function parse(source,options={},inspectOnly=false) {
    let format=options.format || 'auto', meta, pair, number=0, clock, data;
    const rows=[];
    if (!['auto','csv','vcd'].includes(format)) throw Error('格式须为 auto / csv / vcd');
    function add(t,scl,sda,timeLine,sclLine=timeLine,sdaLine=timeLine) {
      if (rows.length && t<=rows.at(-1).t) error(timeLine,'时间倒退、重复或取整到同一 ns');
      if (rows.length>=500000) error(timeLine,'超过 500000 个时间点，请分段输入');
      rows.push({t,scl,sda,timeLine,sclLine,sdaLine});
    }

    const ids=new Map(), scope=[];
    let command=null, args=[], declLine, scale, factor, wave=false, comment=false, vector=null, dump=false;
    let stamp=null, stampLine, c, d, cLine, dLine, changedC=false, changedD=false;
    function declaration() {
      if (command==='$timescale') {
        const m=/^(1|10|100)(s|ms|us|ns|ps|fs)$/.exec(canonical(args.join('')));
        if (!m || scale) error(declLine,'无效或重复的 VCD timescale');
        factor=Number(m[1]); scale=m[2];
      } else if (command==='$scope') {
        if (!args[1]) error(declLine,'缺少作用域名');
        scope.push(args[1]);
      } else if (command==='$upscope') {
        if (!scope.length) error(declLine,'作用域未匹配');
        scope.pop();
      } else if (command==='$var') {
        if (args.length<4) error(declLine,'不完整的 $var');
        if (args[1]==='1' && !['real','realtime','string','event'].includes(args[0])) {
          const name=[...scope,args.slice(3).join('')].join('.');
          if (ids.has(name)) error(declLine,'重复信号 '+name);
          ids.set(name,args[2]);
        }
      } else if (command==='$enddefinitions') {
        if (!scale || scope.length || ids.size<2) error(declLine,'需要 timescale、闭合作用域和两路 1 位信号');
        meta={format:'vcd',unit:factor+scale,channels:[...ids.keys()],ids};
        wave=true;
        if (!inspectOnly) {
          pair=choose(meta,options,declLine);
          clock=ids.get(pair.scl); data=ids.get(pair.sda);
        }
      }
    }
    function flush() {
      if (stamp===null) return;
      if (c==null || d==null) error(stampLine,'VCD 起始时刻两路必须均已初始化');
      add(Bus.parseTimeNs(stamp,scale,stampLine,false,factor),c,d,stampLine,cLine,dLine);
      changedC=changedD=false;
    }
    function change(id,value,line) {
      if (id!==clock && id!==data) return;
      if (stamp===null) {stamp='0';stampLine=line;}
      if (!/^[01]$/.test(value)) error(line,'选中信号存在未知态、浮空或非单比特值');
      if (id===clock) {
        if (changedC && c!==+value) error(line,'同一时刻 SCL 多次翻转');
        c=+value; cLine=line; changedC=true;
      } else {
        if (changedD && d!==+value) error(line,'同一时刻 SDA 多次翻转');
        d=+value; dLine=line; changedD=true;
      }
    }
    for await (const {line,text} of lines(source,options.chunkSize)) {
      number=line;
      if (!text.trim()) continue;
      if (format==='auto') {
        if (/^\s*(#|\/\/)/.test(text)) continue;
        format=text.trimStart().startsWith('$')?'vcd':'csv';
      }
      if (format==='csv') {
        if (/^\s*(#|\/\/)/.test(text)) continue;
        if (!meta) {
          meta=csvHeader(text,line,options);
          if (inspectOnly) return meta;
          pair=choose(meta,options,line);
          clock=meta.names.indexOf(pair.scl); data=meta.names.indexOf(pair.sda);
        } else {
          const f=fields(text,meta.sep,line);
          if (f.length!==meta.names.length) error(line,'列数与表头不同');
          if (!/^[01]$/.test(f[clock]) || !/^[01]$/.test(f[data])) error(line,'选中通道仅允许 0/1');
          add(Bus.parseTimeNs(f[meta.index],meta.unit,line,true),+f[clock],+f[data],line);
        }
        continue;
      }
      for (const token of text.trim().split(/\s+/)) {
        if (!wave) {
          if (!command) {
            if (!token.startsWith('$')) error(line,'VCD 声明缺少指令');
            command=token; args=[]; declLine=line;
          } else if (token==='$end' && !(command==='$var' && args.length===2)) {
            declaration(); command=null;
            if (wave && inspectOnly) return meta;
          } else if (!['$comment','$date','$version'].includes(command)) args.push(token);
          continue;
        }
        if (comment) {if (token==='$end') comment=false;continue;}
        if (vector!=null) {
          if (/^#\d+$/.test(token)) error(line,'向量缺少标识符');
          change(token,vector,line);vector=null;continue;
        }
        if (token==='$comment') {comment=true;continue;}
        if (token==='$dumpvars'||token==='$dumpall') {
          if (dump) error(line,'嵌套的 VCD dump 块');
          dump=true;continue;
        }
        if (token==='$end') {
          if (!dump) error(line,'VCD $end 不匹配');
          dump=false;continue;
        }
        if (/^#\d+$/.test(token)) {
          if (dump) error(line,'VCD dump 块缺少 $end');
          const next=token.slice(1).replace(/^0+(?=\d)/,'');
          if (next!==stamp) {flush();stamp=next;stampLine=line;}
        } else if (/^[01xXzZ].+/.test(token)) change(token.slice(1),token[0],line);
        else if (/^[bBrRsS].+/.test(token)) vector=token.slice(1);
        else error(line,'不支持或不完整的 VCD 值 '+token.slice(0,32));
      }
    }
    if (!meta) error(number||1,'缺少表头或 $enddefinitions');
    if (format==='vcd') {
      if (comment || dump || vector!=null) error(number,'VCD 末尾截断');
      flush();
    }
    if (rows.length<2) error(number||1,'至少需要两个时刻');
    return {format,unit:meta.unit||'逐行单位',...pair,rows,lineCount:number};
  }

  function locate(capture,result) {
    const rows=capture.rows;
    const byTimeout=new Map(result.stretches.map(s=>[s.t+result.config.timeout,s.t]));
    for (const e of result.issues) {
      const timeout=e.code==='SCL_TIMEOUT';
      const row=rows[Wave.search(rows,timeout?byTimeout.get(e.t):e.t)];
      const boundary=['NO_ADDRESS','PARTIAL_BYTE','MISSING_ACK','TEN_INCOMPLETE','READ_END_ACK','ORPHAN_STOP'].includes(e.code);
      const eof=e.code==='MISSING_STOP' || (boundary && result.segments[e.segment-1]?.endKind==='EOF');
      const line=eof?row.timeLine:boundary?row.sdaLine:row.sclLine;
      e.source={line,timeLine:row.timeLine,sclLine:row.sclLine,sdaLine:row.sdaLine,
        sampleNs:row.t,offsetNs:e.t-row.t};
    }
    return result;
  }
  function decode(capture,glitch=Bus.defaults.glitch) {
    const raw=locate(capture,Bus.analyze(capture.rows,{glitch:0}));
    const filtered=glitch===0?raw:locate(capture,Bus.analyze(capture.rows,{glitch}));
    return {capture,raw,filtered};
  }
  function report(pair) {
    const {rows,...source}=pair.capture;
    return {source:{...source,points:rows.length},raw:Bus.report(pair.raw),filtered:Bus.report(pair.filtered)};
  }
  function csv(result) {
    return 'time_ns,SCL,SDA\n'+result.rows.map(r=>[r.t,r.scl,r.sda].join(',')).join('\n')+'\n';
  }
  async function excerpt(source,target,radius=2) {
    const out=[];
    for await (const row of lines(source)) {
      if (row.line>=target-radius) out.push({line:row.line,text:row.text.slice(0,250)});
      if (row.line>=target+radius) break;
    }
    return out;
  }
  const api={inspect:(source,opts)=>parse(source,opts,true),parse,decode,report,csv,excerpt};
  if (typeof module==='undefined') root.CaptureImport=api;
  else module.exports=api;
})(globalThis);
