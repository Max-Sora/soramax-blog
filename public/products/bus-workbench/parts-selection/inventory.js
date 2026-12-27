(function(root){
  'use strict';
  const colors=['黑','棕','红','橙','黄','绿','蓝','紫','灰','白','金','银'];
  const english=['black','brown','red','orange','yellow','green','blue','violet','gray','white','gold','silver'];
  const tolerance=[null,1,2,null,null,0.5,0.25,0.1,0.05,null,5,10];
  const same=(x,y)=>Math.abs(x-y)<=1e-12*Math.max(x,y);
  function bands(text){
    const str=String(text).trim().toLowerCase().replace(/grey/g,'gray').replace(/purple/g,'violet');
    const words=/^[黑棕红橙黄绿蓝紫灰白金银]+$/.test(str)?[...str]:str.split(/[-\s/|,]+/);
    const codes=words.map(w=>colors.includes(w)?colors.indexOf(w):english.indexOf(w));
    if(![3,4,5].includes(codes.length)||codes.includes(-1)) throw Error('需要 3、4 或 5 环有效颜色');
    const digits=codes.slice(0,codes.length===5?3:2);
    const mult=codes[digits.length],tol=codes.length===3?20:tolerance[codes.at(-1)];
    if(!digits[0]||digits.some(d=>d>9))throw Error('有效数字不能以黑色开头或含金银');
    if(tol==null)throw Error('不支持此容差环');
    return {value:Number(digits.join(''))*10**(mult===10?-1:mult===11?-2:mult),tol,colors:codes.map(i=>colors[i])};
  }
  const factors={p:1e-12,n:1e-9,u:1e-6,m:1e-3,'':1,k:1e3,M:1e6,G:1e9};
  function quantity(text,type){
    if(!['R','C'].includes(type))throw Error('类型应为 R 或 C');
    const s=String(text).trim().replace(/[µμ]/g,'u').replace(/Ω/g,'ohm');
    const m=/^(\+?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*([pnumkKMG]?)(ohm|Ohm|F)?$/.exec(s);
    if(!m || (m[3] && (m[3]==='F')!==(type==='C')))throw Error('数值或单位与 '+type+' 不符');
    const value=Number(m[1])*factors[m[2]==='K'?'k':m[2]];
    if(!(value>=1e-18 && value<=1e15))throw Error('数值须在 1e-18 至 1e15 基本单位之间');
    return value;
  }
  function marking(text,type){
    const s=String(text).trim();
    const code=/^(\d{2,3})(\d)([JKM]?)$/.exec(s);
    if(code){
      if((type==='C'&&code[1].length!==2)||(type==='R'&&code[3])) throw Error('标记与元件种类不符');
      const value=Number(code[1])*10**Number(code[2])*(type==='C'?1e-12:1);
      return {value,tol:({J:5,K:10,M:20})[code[3]]};
    }
    const decimal=/^(\d*)([RkKMpnuµμ])(\d+)$/.exec(s);
    if(decimal){
      const [,a,unit,b]=decimal;
      if((type==='R')!==/[RkKM]/.test(unit))throw Error('标记前缀与种类不符');
      return {value:quantity((a||'0')+'.'+b+(unit==='R'?'':unit),type)};
    }
    if(/^\d+$/.test(s))throw Error('数字标记须为三位或四位');
    return {value:quantity(s,type)};
  }
  function fields(line,sep) {
    const out=[]; let value='',quoted=false,closed=false;
    for(let i=0;i<line.length;i++) {
      const ch=line[i];
      if(quoted){
        if(ch!=='"')value+=ch;
        else if(line[i+1]==='"'){value+='"';i++;}
        else{quoted=false;closed=true;}
      } else if(ch===sep){
        out.push(value.trim());value='';closed=false;
      } else if(ch==='"'&&!value.trim()&&!closed)quoted=true;
      else if(ch==='"'||(closed&&ch.trim()))throw Error('CSV 引号错误');
      else value+=ch;
    }
    if(quoted)throw Error('CSV 引号未闭合');
    return [...out,value.trim()];
  }
  function parseCSV(text){
    const lines=text.replace(/^\uFEFF/,'').split(/\r\n?|\n/);
    const sep=lines[0].match(/[,;\t]/)?.[0];
    const header=fields(lines[0],sep).map(v=>v.toLowerCase());
    const required=['id','bin','type','value','tol_pct','qty'];
    if(required.some(k=>!header.includes(k)) || new Set(header).size!==header.length ||
        header.some(k=>![...required,'bands','mark'].includes(k)))throw Error('表头需要 id,bin,type,value,tol_pct,qty，可选 bands,mark');
    const ids=new Set(),rows=[];
    for(let i=1;i<lines.length;i++){
      if(!lines[i].trim())continue;
      try {
        if(rows.length>=200)throw Error('最多 200 个库存批次');
        const f=fields(lines[i],sep);
        if(f.length!==header.length)throw Error('列数与表头不符');
        const row=Object.fromEntries(header.map((k,j)=>[k,f[j]]));
        const id=row.id.toUpperCase(),type=row.type.toUpperCase();
        if(!/^[A-Z][A-Z0-9_-]{0,23}$/.test(id)||ids.has(id))throw Error('批次编号无效或重复');
        if(!row.bin||row.bin.length>40||/^[=+@-]|[\x00-\x1f]/.test(row.bin))throw Error('库位缺失或含不支持的字符');
        if(!/^\d+$/.test(row.qty)||Number(row.qty)>100000)throw Error('库存数量须为 0 至 100000 的整数');
        const rawTol=row.tol_pct.replace(/%$/,'');
        if(!/^(?:\d+\.?\d*|\.\d+)$/.test(rawTol)||Number(rawTol)>=100)throw Error('容差百分数须在 [0,100) 内');
        const tol=Number(rawTol),value=quantity(row.value,type);
        function check(decoded,what){
          if(!same(decoded.value,value))throw Error(what+'与标称值不符');
          if(decoded.tol!=null&&!same(decoded.tol,tol))throw Error(what+'与容差不符');
        }
        if(row.bands){
          if(type!=='R')throw Error('色环仅用于电阻');
          check(bands(row.bands),'色环');
        }
        if(row.mark)check(marking(row.mark,type),'标记');
        ids.add(id);
        rows.push({id,bin:row.bin,type,value,tol,qty:Number(row.qty),bands:row.bands||'',mark:row.mark||''});
      }catch(e){throw Error('第 '+(i+1)+' 行 · '+e.message);}
    }
    if(!rows.length)throw Error('库存为空');
    return rows;
  }
  function display(x,type){
    const unit=type==='R'?'Ω':'F';
    if(!x)return '0 '+unit;
    const p=['G','M','k','','m','u','n','p'].find(p=>Math.abs(x)>=factors[p]*(1-1e-12))??'p';
    return Number((x/factors[p]).toPrecision(7))+' '+(p==='u'?'µ':p)+unit;
  }
  const api={colors,tolerance,bands,marking,quantity,parseCSV,display};
  if(typeof module==='undefined')root.DrawerStock=api;
  else module.exports=api;
})(globalThis);
