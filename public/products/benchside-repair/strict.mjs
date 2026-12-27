// Shared strict file parser from the stock reconciliation module.
const need=(v,m)=>{if(!v)throw Error(m)}
const exact=(v,n)=>need(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===n.split(' ').sort().join('|'),'字段缺失或多余')
const bytes=s=>new TextEncoder().encode(s).length
export function strict(text,limit=5000000){
  need(typeof text==='string'&&bytes(text)<=limit,'文本无效或超过限制')
  const stack=[]
  for(const [token] of text.matchAll(/"(?:\\.|[^"\\])*"\s*:?|[{}\[\]]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g)){
    if(token==='{'||token==='['){stack.push(new Set());need(stack.length<32,'嵌套过深')}
    else if(token==='}'||token===']')stack.pop()
    else if(token.endsWith(':')){
      const key=JSON.parse(token.slice(0,-1))
      need(stack.length&&!stack.at(-1).has(key)&&!['__proto__','prototype','constructor'].includes(key),'重复字段或非法属性')
      stack.at(-1).add(key)
    }else if(!token.startsWith('"'))need(/^-?\d{1,16}(\.\d{1,2})?$/.test(token)&&Math.abs(+token)<=Number.MAX_SAFE_INTEGER,'数值精度或范围无效')
  }
  try{return JSON.parse(text)}catch{throw Error('JSON 格式无效')}
}
