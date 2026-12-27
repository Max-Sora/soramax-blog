// Closed formula catalogue. No parser, eval, Function constructor or user-supplied AST.
export const UNITS=Object.freeze({
 '1':{scale:1,d:[0,0,0]},V:{scale:1,d:[1,0,0]},mV:{scale:.001,d:[1,0,0]},A:{scale:1,d:[0,1,0]},mA:{scale:.001,d:[0,1,0]},
 Hz:{scale:1,d:[0,0,-1]},kHz:{scale:1000,d:[0,0,-1]},H:{scale:1,d:[1,-1,1]},uH:{scale:1e-6,d:[1,-1,1]},
 F:{scale:1,d:[-1,1,1]},uF:{scale:1e-6,d:[-1,1,1]},ohm:{scale:1,d:[1,-1,0]},mohm:{scale:.001,d:[1,-1,0]},sqrtW:{scale:1,d:[.5,.5,0]}
});
const v=name=>({op:'var',name}),n=value=>({op:'num',value});
const op=(op,...args)=>({op,args});
const add=(a,b)=>op('add',a,b),sub=(a,b)=>op('sub',a,b),mul=(a,b)=>op('mul',a,b),div=(a,b)=>op('div',a,b);
const matrix=rows=>({op:'matrix',rows});
const p=(value,unit)=>({value,unit});
const input=(name,unit,value)=>({name,unit,example:p(value,unit)});
const power=[input('Vout','V',5),input('Vin','V',10.8),input('L','uH',12),input('f','kHz',500)];
const current=div(mul(v('Vout'),sub(n(1),div(v('Vout'),v('Vin')))),mul(v('L'),v('f')));
const delta=input('dI','A',.4475308641975309),cap=input('C','uF',28),freq=input('f','kHz',500),esr=input('ESR','mohm',2);
const capTree=div(v('dI'),mul(n(8),mul(v('f'),v('C')))),esrTree=mul(v('dI'),v('ESR'));
const make=(id,group,zh,en,symbol,formula,inputs,tree,unit,source,anchor,note)=>({id,group,title:{zh,en},symbol,formula,inputs,tree,unit,source,anchor,note});
export const FORMULAS=[
 make('inductor','power','电感纹波（CCM）','Inductor ripple (CCM)','ΔI','Vout × (1 − Vout/Vin) / (L × f)',power,current,'A','power','corners','CCM analytical model; not valid for a DCM corner.'),
 make('capacitor','power','电容纹波项','Capacitor ripple term','ΔVc','ΔI / (8 × f × C)',[delta,freq,cap],capTree,'mV','power','corners','CCM triangular-current approximation.'),
 make('esr','power','ESR纹波项','ESR ripple term','ΔVesr','ΔI × ESR',[delta,esr],esrTree,'mV','power','corners','Analytical contribution; not a measured ripple.'),
 make('total','power','纹波上界相加','Ripple bound sum','ΔVbound','ΔI / (8 × f × C) + ΔI × ESR',[delta,freq,cap,esr],add(capTree,esrTree),'mV','power','corners','Sum of bounds; no phase cancellation assumed.'),
 make('gain','adc','两点校准斜率','Two-point calibration gain','g','(y1 − y0) / (x1 − x0)',[input('y1','V',5.2124),input('y0','V',4.8116),input('x1','V',5.2),input('x0','V',4.8)],div(sub(v('y1'),v('y0')),sub(v('x1'),v('x0'))),'1','adc','bias12','Synthetic calibration fit excludes the holdout.'),
 make('offset','adc','校准截距','Calibration intercept','b','y0 − g × x0',[input('y0','V',4.8116),input('g','1',1.002),input('x0','V',4.8)],sub(v('y0'),mul(v('g'),v('x0'))),'V','adc','bias12','Synthetic calibration fit.'),
 make('corrected','adc','校正电压','Corrected voltage','Vcorrected','(raw − b) / g',[input('raw','V',5.0122),input('b','V',.002),input('g','1',1.002)],div(sub(v('raw'),v('b')),v('g')),'V','adc','bias12','Synthetic held-out voltage; not applied to agreement pairs.'),
 make('difference','adc','配对电压差','Paired difference','d','ADC − DMM',[input('ADC','V',5.0436),input('DMM','V',5.0316)],sub(v('ADC'),v('DMM')),'mV','adc','bias12','Output scaling converts V to mV.'),
 make('bias','adc','三对样例平均偏差','Mean bias of three example pairs','bias','(d1 + d2 + d3) / 3',[input('d1','mV',12),input('d2','mV',12),input('d3','mV',12)],div(add(add(v('d1'),v('d2')),v('d3')),n(3)),'mV','adc','bias12','Three-pair teaching subset, not the full 60-pair result.'),
 make('gamma','rf','实阻抗反射系数','Real-impedance reflection coefficient','Γ','(ZL − Z0) / (ZL + Z0)',[input('ZL','ohm',100),input('Z0','ohm',50)],div(sub(v('ZL'),v('Z0')),add(v('ZL'),v('Z0'))),'1','rf','tolerance','Real positive impedances only; no complex input support.'),
 make('return-loss','rf','回波损耗','Return loss','RL','−20 × log10(|Γ|)',[input('gamma','1',1/3)],mul(n(-20),op('log10',op('abs',v('gamma')))),'dB','rf','tolerance','0 < |Γ| < 1. Ideal match is infinite and explicitly rejected.'),
 make('vswr','rf','电压驻波比','Voltage standing-wave ratio','VSWR','(1 + |Γ|) / (1 − |Γ|)',[input('gamma','1',1/3)],div(add(n(1),op('abs',v('gamma'))),sub(n(1),op('abs',v('gamma')))),'1','rf','tolerance','Passive real-valued teaching substitution: |Γ| < 1.'),
 make('wave-matrix','rf','二端口波矩阵','Two-port wave matrix','[b1; b2]','[S11 S12; S21 S22] × [a1; a2]',[input('S11','1',.2),input('S12','1',.1),input('S21','1',2),input('S22','1',.3),input('a1','sqrtW',1),input('a2','sqrtW',.5)],op('matmul',matrix([[v('S11'),v('S12')],[v('S21'),v('S22')]]),matrix([[v('a1')],[v('a2')]])),'sqrtW','rf','tolerance','Equivalent matrix form of b_i = Σ S_ij a_j. Self-made real S values, not original transistor data; complex phase is unsupported.')
];
// Public catalogue copies prevent an embedder from modifying the closed evaluator trees.
const catalogue=structuredClone(FORMULAS);
export function getFormula(id){const f=catalogue.find(f=>f.id===id);if(!f)throw Error('Unknown formula');return structuredClone(f);}
export function exampleInput(id){return Object.fromEntries(getFormula(id).inputs.map(i=>[i.name,{...i.example}]));}
const equal=(a,b)=>a.every((x,i)=>Math.abs(x-b[i])<1e-10);
const scalar=(value,d)=>({value,d});
function evaluate(node,values){
 if(node.op==='num')return scalar(node.value,[0,0,0]);
 if(node.op==='var')return values[node.name];
 if(node.op==='matrix')return {matrix:node.rows.map(row=>row.map(cell=>evaluate(cell,values)))};
 const a=evaluate(node.args[0],values), b=node.args[1]?evaluate(node.args[1],values):null;
 if(node.op==='matmul')return {matrix:a.matrix.map(row=>b.matrix[0].map((_,j)=>row.map((cell,k)=>calc('mul',cell,b.matrix[k][j])).reduce((x,y)=>calc('add',x,y))))};
 return calc(node.op,a,b);
}
function calc(op,a,b){
 if(op==='abs')return scalar(Math.abs(a.value),a.d);
 if(op==='log10'){if(!equal(a.d,[0,0,0])||a.value<=0)throw Error('Logarithm domain / unit error');return scalar(Math.log10(a.value),a.d);}
 if(op==='add'||op==='sub'){if(!equal(a.d,b.d))throw Error('Incompatible dimensions');return scalar(op==='add'?a.value+b.value:a.value-b.value,a.d);}
 if(op==='div'&&b.value===0)throw Error('Zero denominator');
 return scalar(op==='mul'?a.value*b.value:a.value/b.value,a.d.map((x,i)=>x+(op==='mul'?1:-1)*b.d[i]));
}
export function calculate(id,input){
 const f=getFormula(id);
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==f.inputs.length||Object.keys(input).some(k=>!f.inputs.some(v=>v.name===k)))throw Error('Unexpected input fields');
 const values={};
 for(const item of f.inputs){const p=input[item.name],u=UNITS[p?.unit];if(!p||Object.keys(p).some(k=>!['value','unit'].includes(k))||typeof p.value!=='number'||!Number.isFinite(p.value)||!u||!equal(u.d,UNITS[item.unit].d))throw Error('Numeric value or unit mismatch');values[item.name]=scalar(p.value*u.scale,u.d);}
 if(f.group==='power'){for(const item of Object.values(values))if(item.value<=0)throw Error('Positive power-model input required');if(id==='inductor'&&values.Vout.value>=values.Vin.value)throw Error('Require Vout < Vin');}
 if(['gain','corrected'].includes(id)&&((id==='gain'&&values.x1.value<=values.x0.value)||(id==='corrected'&&values.g.value<=0)))throw Error('Invalid calibration range or gain');
 if(id==='gamma'&&(values.Z0.value<=0||values.ZL.value<=0))throw Error('Positive real impedances required');
 if(['return-loss','vswr'].includes(id)&&Math.abs(values.gamma.value)>=1)throw Error('Require |gamma| < 1');
 const result=evaluate(f.tree,values),outUnit=UNITS[f.unit]??UNITS['1'];
 const convert=cell=>{if(!equal(cell.d,outUnit.d)||!Number.isFinite(cell.value))throw Error('Result unit / range error');return cell.value/outUnit.scale;};
 return {id,mode:'analytical-or-synthetic',value:result.matrix?result.matrix.map(row=>row.map(convert)):convert(result),unit:f.unit,unitCheck:'passed',note:f.note};
}
