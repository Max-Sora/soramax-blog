// Pure presentation/data contract: evidence rows and converted attempts are different units.
export function scopeContext(history){
 if(!history?.replayScope)return null;
 const r=history.replayScope,s=history.scope;
 return {
  originalEvidence:{unit:'evidence-records',included:r.includedRecords,total:r.totalRecords,partial:r.partial},
  convertedAttempts:{unit:'observed-session-attempts',included:s.included,total:s.total,partial:s.partial},
  transformation:'observed-sessions-to-unknown-attempts',
  completeOriginalHistory:false,
  statements:{
   zh:[`原始证据 ${r.includedRecords}/${r.totalRecords}${r.partial?' · 片段范围':' · 已提交证据范围'}。`,`转换尝试 ${s.included}/${s.total} · 仅已见会话，不表示原始历史完整。`,'支持/反对假设不是启动成功/失败；未提供独立观测时长与结果，尝试保持未知。','阈值、测量条件及人工确认未由此交接提供；来源仅声明为合成。不能据此放行或确认故障。'],
   en:[`Original evidence ${r.includedRecords}/${r.totalRecords}${r.partial?' · partial fragment':' · submitted evidence scope'}.`,`Converted attempts ${s.included}/${s.total} · observed sessions only; original history completeness is unknown.`,'Hypothesis support/opposition is not boot success/failure. Independent duration and outcome were not supplied; attempts remain unknown.','This handoff supplies no threshold, measurement condition or human confirmation; provenance is declared synthetic only. It cannot authorize a pass or confirm a fault.']
  }
 };
}
export function scopeLines(history,language='zh'){
 const context=scopeContext(history);return context?context.statements[language]:[];
}
