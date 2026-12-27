export const SCHEMA='ee-project/1';
const fail=message=>{throw Error(message);};
const keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&Object.keys(o).every(x=>k.includes(x));
function token(s){return typeof s==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/.test(s)&&!/^([a-z]:|https?:)/i.test(s)&&!['__proto__','constructor','prototype'].includes(s);}
// Reject duplicate object fields before JSON.parse; no executable expression parsing.
function parseUnique(text){
 let i=0;const ws=()=>{while(/\s/.test(text[i]??'')&&i<text.length)i++;};
 function string(){const start=i++;while(i<text.length){if(text[i]==='\\'){i+=2;continue;}if(text[i++]==='"')return JSON.parse(text.slice(start,i));}fail('Invalid JSON string');}
 function value(depth){if(depth>20)fail('JSON nesting limit');ws();const c=text[i];if(c==='"'){string();return;}if(c==='{'||c==='['){const object=c==='{',end=object?'}':']',seen=new Set();i++;ws();if(text[i]===end){i++;return;}for(;;){if(object){ws();if(text[i]!=='"')fail('Invalid object key');const k=string();if(seen.has(k)||['__proto__','constructor','prototype'].includes(k))fail('Duplicate or unsafe key');seen.add(k);ws();if(text[i++]!==':')fail('Invalid JSON');}value(depth+1);ws();if(text[i]===end){i++;return;}if(text[i++]!==',')fail('Invalid JSON');}}const match=text.slice(i).match(/^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/);if(!match)fail('Invalid JSON value');i+=match[0].length;}
 value(0);ws();if(i!==text.length)fail('Invalid JSON tail');return JSON.parse(text);
}
export function validateProject(input){
 if(typeof input==='string'){if(new TextEncoder().encode(input).length>1048576)fail('1 MiB maximum');input=parseUnique(input);}
 if(!keys(input,['schema','projectId','records'])||input.schema!==SCHEMA||!token(input.projectId)||!Array.isArray(input.records)||input.records.length>5000)fail('Invalid project schema or record limit');
 const seen=new Set();for(const r of input.records){const fields=['id','kind','unit','value','source',...(r?.condition!==undefined?['condition']:[])];if(!keys(r,fields)||![r.id,r.kind,r.unit,r.source].every(token)||(r.condition!==undefined&&!token(r.condition))||(r.kind==='ratio'&&r.unit!=='1')||typeof r.value!=='number'||!Number.isFinite(r.value)||seen.has(r.id))fail('Invalid record, explicit unit required, or duplicate ID');seen.add(r.id);}
 if(new TextEncoder().encode(JSON.stringify(input)).length>1048576)fail('1 MiB maximum');return structuredClone(input);
}
export function mergeProjects(current,incoming){const a=validateProject(current),b=validateProject(incoming);if(a.projectId!==b.projectId)fail('Project mixing refused');const map=new Map(a.records.map(r=>[r.id,r]));for(const r of b.records){const prior=map.get(r.id);if(prior&&['kind','unit','source','value','condition'].some(k=>prior[k]!==r[k]))fail(`Conflicting record: ${r.id}`);if(!prior){a.records.push(r);map.set(r.id,r);}}return validateProject(a);}
export function appendRecords(project,records){return mergeProjects(project,{schema:SCHEMA,projectId:project.projectId,records});}
export const MAX_BYTES=1048576;
export function exportProject(project){
 const payload=JSON.stringify(validateProject(project));
 if(new TextEncoder().encode(payload).byteLength>MAX_BYTES)throw Error('1 MiB maximum');
 return payload;
}
export const record=(id,kind,value,unit,source)=>({id,kind,value,unit,source});
