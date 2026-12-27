import {amount,money,issues} from './estimate.mjs'
import {titles,readBackup,statusNames,limit} from './ledger.mjs'
import {inspect,proposal,hundredths,reconcile,reasons,demoLedger,submit,differences,readEstimate} from './compare.mjs'


const rangeLabel=pair=>pair?amount(pair):'待定 / TBD'
const signed=n=>(n>0?'+':'')+money(n)
const deltaLabel=pair=>pair ? pair[0]===pair[1]?signed(pair[0]):pair.map(signed).join(' / '):'待定 / TBD'
const labels={diagnostic:'检测 / Diagnostics',travel:'上门 / Travel',labor:'工时 / Labor',parts:'配件 / Parts',extra:'资料迁移 / Transfer'}

export function slip(r) {
  return `<div class="receipt">
    <b>BENCHSIDE　 /　 IRV-${r.id}　 /　 V${r.version}</b>
    <h1>维修结算核对单 <span>Repair settlement</span></h1>
    <p>本地模拟，未付款　·　Offline demo, no payment　·　USD</p>
    <table><tbody>
      <tr><td>初始基础估价 / Initial estimate</td><td>${rangeLabel(r.initial)}</td></tr>
      <tr><td>基础调整（下限 / 上限） / Base change</td><td>${deltaLabel(r.baseChange)}</td></tr>
      ${Object.entries(r.changes).filter(([,pair])=>!pair||pair.some(n=>n!==0)).map(([key,pair])=>`<tr><td>　Δ ${labels[key]}</td><td>${deltaLabel(pair)}</td></tr>`).join('')}
      <tr><td>最新基础估价 / Revised estimate</td><td>${rangeLabel(r.base)}</td></tr>
      <tr><td>追加授权 / Approval #${r.consentSeq}</td><td>+${money(r.lines.extra)}</td></tr>
      <tr><th>授权区间 / Authorized range</th><th>${rangeLabel(r.allowed)}</th></tr>
    </tbody></table>
    <h2>费用明细 / Charges</h2>
    <table><tbody>${Object.entries(r.lines).map(([key,value])=>`<tr><td>${labels[key]}${key==='labor'?' · '+r.hours100/100+' h × '+money(r.hourly)+'/h':''}</td><td>${money(value)}</td></tr>`).join('')}
    <tr><th>结算合计 / Final total</th><th>${money(r.calculated)}</th></tr></tbody></table>
    <p>高于或等于下限 / Above minimum　${money(r.fromLimits[0])}<br>距上限 / Below maximum　${money(Math.abs(r.fromLimits[1]))}</p>
    <small>仅供匿名核对，无付款或收款操作。<br>Anonymous simulation only. No funds were transferred.</small>
  </div>`
}

export function versionTable(report) {
  const {versions,external,order}=report
  return `<table><thead><tr><th>版本与操作</th><th>基础范围</th><th>追加</th><th>方案合计</th></tr></thead>
    <tbody>${versions.map(v=>`<tr><td>V${v.version} · ${titles[v.action]} <small>#${v.seq}${v.matches?' · 估单匹配':''}</small></td>
    <td>${rangeLabel(v.base)}</td><td>${money(v.extra)}</td><td>${rangeLabel(v.total)}</td></tr>`).join('')}</tbody></table>
    ${external?`<p>导入估单 · ${rangeLabel(external.total)} · ${issues[external.issue][0]}。仅比对基础报价，不构成授权。</p>`:''}
    <p>当前状态 · ${statusNames[order.stage]} · ${report.consent?'有效同意记录 #'+report.consent:'无有效追加同意'}</p>`
}

export function changes(report,from) {
  const before=from===-1?report.external:report.order.versions[from].quote
  const after=report.order.quote
  const delta=differences(before,after)
  const lines=Object.entries(delta).filter(([,d])=>!d||d.some(n=>n!==0)).map(([key,d])=>labels[key].split(' /')[0]+' '+deltaLabel(d))
  if(before.issue!==after.issue) lines.unshift(issues[before.issue][0]+' → '+issues[after.issue][0])
  if(!lines.length) lines.push('基础费用不变')
  const previous=from===-1?0:report.versions[from].extra
  lines.push('追加费变化 '+signed(report.versions.at(-1).extra-previous))
  return lines.join('　·　')
}
