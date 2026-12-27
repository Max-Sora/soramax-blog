import {qualifyCases} from '../lib/eligibility.mjs';
import {adaptTraining} from '../lib/case-adapter.mjs';import {inspect} from '../lib/workshop.mjs';
import {render} from '../lib/book-view.mjs';import {attachAudit} from '../lib/audit-view.mjs';import {validateTraining} from './training.mjs';
export function generatePortfolio(input,language='zh'){
 if(!['zh','en'].includes(language))throw Error('Unknown report language');
 const training=validateTraining(input),adapted=adaptTraining(training.workshop);
 adapted.audit.checkpoints=training.checkpoints.map((p,index)=>({index,event:p.event,guess:p.record.guess,feedback:inspect(p.record).feedback,analysis:inspect(p.record).analysis,history:inspect(p.record).suppliedHistory,observations:p.record.observations}));
 // No Python in a static browser. All categorical evidence stays explicitly unmeasured/review.
 let cases=adapted.casebookInput.cases.map((c,i)=>({...c,id:`CASE-${String(i+1).padStart(2,'0')}`,closed:false,reports:null,evidence:c.evidence.map((e,j)=>({id:`E${j+1}`,source:e.source,status:'review',quantity:null,value:null,unit:null})),timeline:c.timeline.map((t,j)=>({...t,id:`T${j+1}`}))}));
 const qualified=qualifyCases(cases,adapted.audit,training.workshop.historyScenario);cases=qualified.cases;adapted.audit=qualified.audit;
 let html=attachAudit(render(cases),adapted.audit);
 html=html.replace('</style>','.training-audit{background:#fffef9;border:1px solid #c5d0c8;padding:20px;margin:20px 0;overflow-wrap:anywhere}.training-audit pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px}@media print{.training-audit{break-before:page}}</style>');
 html=html.replace('<main class="wrap">','<main class="wrap"><p class="training-boundary"><span class="zh">纯合成训练复盘；分类证据未测。浏览器没有执行Python读数规范化器；不是实物维修或确认结论。</span><span class="en">Synthetic training retrospective only; categorical evidence is unmeasured. No Python reading normalizer ran in this browser. No physical repair or confirmed cause.</span></p>');
 html=html.replace('</body>','<script>const trainingAuditNode=document.getElementById("training-audit");const trainingKindSelector=document.getElementById("kind");function updateTrainingAudit(){trainingAuditNode.hidden=trainingKindSelector.value!=="simulation";}trainingKindSelector.addEventListener("change",updateTrainingAudit);updateTrainingAudit();</script></body>');
 html=html.replace(/<p class="foot">[\s\S]*?<\/p>/,'<p class="foot"><span class="zh">本页为浏览器生成的合成复盘。证据分类未测，Python读数规范化器及机主报告生成器未运行。完整证据与检查点来自显式导入或本轮选择。</span><span class="en">This is a browser-generated synthetic retrospective. Categorical evidence is unmeasured. The Python reading normalizer and owner-report generator were not run. Evidence and checkpoints come from explicit import or this session.</span></p>');
 if(language==='en')html=html.replace('lang="zh-CN"','lang="en"').replace('aria-label="Switch language">English','aria-label="Switch language">中文');
 return {html,cases,audit:adapted.audit,mode:'synthetic',normalizer:'not-run-in-browser'};
}
