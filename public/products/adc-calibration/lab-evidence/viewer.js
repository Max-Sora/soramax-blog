'use strict';
(() => {
  const $=id=>document.getElementById(id);
  const set=(id,text)=>{$(id).textContent=text;};
  const ids=['corners','bias12','tolerance'],modes=['pitch','deep','followup'];
  let id,lang,mode,session,version=0,deadline=0,remaining=60000,expires=0,reportUntil=0;
  const tr=(en,zh)=>lang==='zh'?zh:en;
  const link=(l,i,m)=>'#'+[l,i,m].join('/');
  const stamp=ms=>new Date(ms).toISOString();
  const say=s=>set('message',s);
  const clock=n=>Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
  function reset(){
    remaining=60000;deadline=0;set('clock','1:00');set('start',tr('Start','开始'));
  }
  function clear(){
    version++;reset();reportUntil=0;
    $('app').hidden=true;
    $('manual').hidden=true;$('manual').value='';
    for(const k of ['story','proof','topic','evidence','hashes','verdict'])set(k,'');
    $('download').disabled=$('copy').disabled=true;
  }
  function lock(message){
    session?.invalidate();clear();set('state',tr('Locked','已锁定'));
    say(message||tr('Results are locked. Verify the loaded inputs again before using a claim.','结论已锁定，请重新核验已加载的输入。'));
  }
  function ready(){
    if(!session?.current()){lock();return false;}
    return true;
  }
  function protect(fn){
    if(!ready())return;
    try{return fn();}catch{lock();}
  }
  function route(){
    const [a,b,c]=location.hash.slice(1).split('/');
    lang=a==='zh'?'zh':'en';id=ids.includes(b)?b:ids[0];mode=modes.includes(c)?c:modes[0];
    document.documentElement.lang=lang==='zh'?'zh-CN':'en';
    set('home',tr('← Engineering Lab','← 工程实验室'));
    set('title',tr('Interview practice','工程面试答辩'));
    document.title=$('title').textContent+' · EE';
    for(const l of ['en','zh']){
      $(l).href=link(l,id,mode);
      $(l).setAttribute('aria-current',lang===l?'page':'false');
    }
    set('verify',tr('Verify again','重新核验'));
    set('limits',tr('The page checks the loaded snapshot.','页面核验已加载的快照。'));
  }
  function nav(key,list,names,chosen){
    $(key).innerHTML=list.map((v,i)=>`<a href="${key==='projects'?link(lang,v,mode):link(lang,id,v)}" aria-current="${v===chosen?'page':'false'}">${names[i]}</a>`).join('');
  }
  function trace(key){
    const v=session.view(id,lang,mode);
    const claim=v.claims[key];
    $('proof').innerHTML=`<div class="result"><b>${claim.label}</b><strong>${claim.text}</strong></div>
      <h4>${tr('Calculation or rule','计算或判据')}</h4><code>${claim.formula}</code>
      <h4>${tr('Input selection','输入定位')}</h4><code>${claim.inputs}</code>
      <h4>${tr('API replay','接口复算')}</h4><code>analyze('${id}', read('${id}'))</code>
      <p>${tr('Indices start at zero. Calculations use unrounded inputs.','索引从零开始。计算使用未舍入的输入。')}</p>`;
    for(const el of document.querySelectorAll('[data-key]'))el.setAttribute('aria-pressed',String(el.dataset.key===key));
  }
  function render(){
    clear();
    const v=session.view(id,lang,mode);
    expires=v.until;
    nav('projects',ids,tr(['Buck ripple','ADC bias','RF match'],['降压纹波','ADC 偏差','射频匹配']),id);
    nav('modes',modes,tr(['60 s pitch','Deep dive','Follow-ups'],['60 秒口述','技术深挖','面试追问']),mode);
    set('topic',v.title);set('evidence',v.evidence);
    $('timer').hidden=mode!=='pitch';
    set('reset',tr('Reset','重置'));
    $('story').innerHTML=v.sections.map((s,i)=>{
      const body=s.parts.map(p=>p.key?`<button class="number" data-key="${p.key}" title="${v.claims[p.key].label}">${p.text}</button>`:p.text).join('');
      if(mode==='followup')return `<details ${i===0?'open':''}><summary>${s.heading}</summary><p>${body}</p></details>`;
      return `<section><h3>${s.heading}</h3><p>${body}</p></section>`;
    }).join('');
    set('trace',tr('Show the calculation','复算证据'));
    set('hint',tr('Select a highlighted value to see its inputs.','点击讲稿中高亮的数值，查看输入与计算。'));
    set('copy',tr('Copy script','复制讲稿'));
    set('download',tr('Export de-identified JSON','导出去标识 JSON'));
    set('lab',tr('Inspect the experiment ↗','查看原实验 ↗'));
    $('lab').href='../engineering-lab/index.html#'+id;
    set('provTitle',tr('Input fingerprints and validity','输入指纹和有效期'));
    $('hashes').innerHTML=`<p>${tr('Source output','来源文件')} · SHA-256</p><code>${v.sourceSha256}</code>
      <p>${tr('Combined excerpt','组合摘录')} · SHA-256</p><code>${v.excerptSha256}</code>
      <p>UTC · ${stamp(v.checked)} → ${stamp(v.until)}</p>
      <p>${tr('Verification lasts 15 minutes. Changed inputs or results block reuse. Recheck any exported file before relying on it.','本次核验有效期 15 分钟。输入或计算结果变化后禁止复用，请在使用导出文件前重新校验。')}</p>`;
    set('importLabel',tr('Check a saved evidence report','核验已保存的证据报告'));
    trace(Object.keys(v.claims)[0]);
    $('app').hidden=false;
    $('download').disabled=$('copy').disabled=false;
    say('');tick();
  }
  function tick(){
    if($('app').hidden||!ready())return;
    const t=Date.now();
    if(reportUntil&&t>=reportUntil){
      reportUntil=0;set('verdict',tr('Saved report expired.','已保存的报告已过期。'));
    }
    set('state',tr('Verified · ','已核验 · ')+clock(Math.ceil((expires-t)/1000)));
    if(deadline){
      remaining=Math.max(0,deadline-t);
      set('clock',clock(Math.ceil(remaining/1000)));
      if(!remaining){deadline=0;set('start',tr('Restart','再练一次'));say(tr('Time. Did you explain the evidence limit?','时间到。有没有说清证据的边界？'));}
    }
  }
  async function verify(){
    clear();const own=version;
    set('state',tr('Checking…','核验中…'));say('');
    try{
      await session.verify();
      if(own===version)render();
    }catch(e){
      if(own!==version)return;
      lock(e.message==='DIGEST_UNAVAILABLE'?
        tr('Web Crypto is unavailable. Run node defend.mjs locally.','浏览器缺少 Web Crypto，请在本地运行 node defend.mjs。'):
        tr('Verification failed. Check adjacent lab files and the reviewed version. Changed inputs require a new review.','核验失败。请检查同级实验文件和已审阅版本。输入变化后需重新审阅。'));
    }
  }
  function manual(){
    protect(()=>{
      $('manual').value=session.copy(id,lang,mode);$('manual').hidden=false;$('manual').select();
      say(tr('Script selected. Use your keyboard to copy.','讲稿已选中，请使用键盘复制。'));
    });
  }
  $('copy').onclick=()=>protect(()=>{
    const own=version;
    if(!navigator.clipboard?.writeText){manual();return;}
    navigator.clipboard.writeText(session.copy(id,lang,mode)).then(()=>{
      if(own===version&&ready())say(tr('Script copied.','已复制讲稿。'));
    },()=>{if(own===version)manual();});
  });
  $('download').onclick=()=>protect(()=>{
    const json=JSON.stringify(session.report(id,lang,mode),null,2);
    const a=document.createElement('a'), url=URL.createObjectURL(new Blob([json],{type:'application/json'}));
    a.href=url;a.download=`evidence-${id}-${lang}-${mode}.json`;a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1500);
  });
  $('import').onchange=async e=>{
    const file=e.target.files[0], own=version;reportUntil=0;set('verdict','');
    e.target.value='';
    if(!file||!ready())return;
    try{
      if(file.size>128*1024)throw new Error();
      const input=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
      if(own!==version||!ready())return;
      session.validate(input);reportUntil=input.until;
      set('verdict',tr('Valid report for ','报告核验通过 ')+[input.id,input.lang,input.mode].join(' / '));
    }catch{
      if(own===version&&ready())set('verdict',tr('Rejected. Expired, altered or incompatible report.','已拒绝。报告已过期、被修改或格式不兼容。'));
    }
  };
  $('story').onclick=e=>{
    const el=e.target.closest('[data-key]');
    if(el)protect(()=>{trace(el.dataset.key);if(innerWidth<850)$('proof').scrollIntoView({block:'nearest'});});
  };
  $('start').onclick=()=>protect(()=>{
    if(deadline){remaining=Math.max(0,deadline-Date.now());deadline=0;set('start',tr('Resume','继续'));}
    else{deadline=Date.now()+(remaining||60000);set('start',tr('Pause','暂停'));say('');}
    tick();
  });
  $('reset').onclick=()=>{reset();say('');};
  $('verify').onclick=verify;
  document.addEventListener('copy',e=>{if(!$('app').hidden&&!ready())e.preventDefault();});
  window.addEventListener('hashchange',()=>{route();protect(render);});
  window.addEventListener('pageshow',tick);
  document.addEventListener('visibilitychange',tick);
  route();
  try{
    const m=globalThis.LabEngine;
    session=globalThis.createEvidence({
      read:k=>structuredClone(globalThis.LabSnapshot.data[k]),
      source:k=>globalThis.LabSnapshot.manifest.sources[k],
      analyze:(k,x)=>({corners:m.power,bias12:m.bias,tolerance:m.rf})[k](x),
      ripple:m.ripple
    },globalThis.DefenseBook);
    verify();setInterval(tick,1000);
  }catch{lock(tr('Missing local files. Keep Engineering Lab beside this folder.','缺少本地文件，请保留同级 engineering-lab 目录。'));}
})();
