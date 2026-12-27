
export const compare = (a,b) => b.score-a.score || a.index-b.index
const objectives=['linear','peak','cycle']
const valid=(x,lo,hi)=>Number.isSafeInteger(x)&&x>=lo&&x<=hi
export function sizeOf({axes,objective,target,k}) {
  if(!objectives.includes(objective)||!valid(k,1,1000)||!valid(target,0,60000))
    throw Error('目标、目标中心或 K 不合法')
  if(!Array.isArray(axes)||!valid(axes.length,1,6)) throw Error('需要 1–6 个槽位')
  let size=1
  for(const axis of axes){
    if(!Array.isArray(axis)||!valid(axis.length,1,64)) throw Error('每槽需要 1–64 个候选')
    for(const row of axis){
      if(!Array.isArray(row)||row.length!==3||!Array.from(row).every(x=>valid(x,0,10000)))
        throw Error('每项应含三个 0–10000 的整数')
    }
    size*=axis.length
  }
  if(size>20_000_000) throw Error('组合空间超过 2000 万')
  return size
}

function value(objective,target,p,c,m){
  const base=10*p+6*c+12*m
  if(objective==='linear') return base
  const peak=base-(c-target)**2+(m>=100 && c<=target+20?800:0)
  if(objective==='peak') return peak

  return peak+((p+3*c+m)%17===0?4000:0)
}


function bounds(problem) {
  const {axes,objective,target}=problem
  if(objective!=='linear' && objective!=='peak') return null
  const tail=Array(axes.length+1)
  tail[axes.length]=[0,0,0,0]
  for(let i=axes.length-1;i>=0;i--){
    const [p,cLo,cHi,m]=tail[i+1], a=axes[i]
    const cs=a.map(r=>r[1])
    tail[i]=[p+Math.max(...a.map(r=>r[0])),cLo+Math.min(...cs),
      cHi+Math.max(...cs),m+Math.max(...a.map(r=>r[2]))]
  }
  return (depth,p,c,m)=>{
    const [dp,lo,hi,dm]=tail[depth]
    const base=10*(p+dp)+12*(m+dm)
    if(objective==='linear') return base+6*(c+hi)
    const vertex=Math.max(c+lo,Math.min(c+hi,target+3))
    return base+6*vertex-(vertex-target)**2+(m+dm>=100 && c+lo<=target+20?800:0)
  }
}

export function prefixBound(problem,prefix){
  sizeOf(problem)
  if(!Array.isArray(prefix)||prefix.length>problem.axes.length) throw Error('前缀无效')
  let p=0,c=0,m=0
  for(const [i,j] of prefix.entries()){
    if(!valid(j,0,problem.axes[i].length-1)) throw Error('前缀无效')
    const row=problem.axes[i][j]
    p+=row[0];c+=row[1];m+=row[2]
  }
  return bounds(problem)?.(prefix.length,p,c,m)??null
}

function offer(top,k,score,index,p,c,m){
  const worst=top[k-1]
  if(worst && (score<worst.score || (score===worst.score && index>=worst.index))) return
  const item={score,index,stats:[p,c,m]}
  let l=0,h=top.length
  while(l<h){
    const mid=(l+h)>>>1
    if(compare(top[mid],item)<0) l=mid+1
    else h=mid
  }
  top.splice(l,0,item)
  if(top.length>k) top.pop()
}

export function indices(axes,index){
  const out=[]
  for(let i=axes.length-1;i>=0;i--){
    out[i]=index%axes[i].length
    index=Math.floor(index/axes[i].length)
  }
  return out
}

export function search(problem,{prune=true,from=0,to=sizeOf(problem)}={}){
  const size=sizeOf(problem)
  if(!valid(from,0,size)||!valid(to,from,size)||typeof prune!=='boolean') throw Error('无效分片或剪枝参数')
  const {axes,k,objective,target}=problem
  const upper=prune?bounds(problem):null
  const top=[]
  let witness=null,evaluated=0,pruned=0,cuts=0,checks=0
  function visit(depth,index,length,p,c,m){
    if(depth===axes.length){
      evaluated++
      offer(top,k,value(objective,target,p,c,m),index,p,c,m)
      return
    }
    if(upper && top.length===k){
      checks++
      if(upper(depth,p,c,m)<top[k-1].score){
        witness??={prefix:indices(axes,index).slice(0,depth),upper:upper(depth,p,c,m),threshold:top[k-1].score,from:Math.max(from,index),to:Math.min(to,index+length)}
        pruned+=Math.min(to,index+length)-Math.max(from,index)
        cuts++
        return
      }
    }
    const axis=axes[depth], step=length/axis.length
    const start=Math.max(0,Math.floor((from-index)/step))
    const end=Math.min(axis.length,Math.ceil((to-index)/step))
    for(let j=start;j<end;j++){
      const row=axis[j]
      visit(depth+1,index+j*step,step,p+row[0],c+row[1],m+row[2])
    }
  }
  if(from<to) visit(0,0,size,0,0,0)
  if(evaluated+pruned!==to-from) throw Error('覆盖计数不一致')
  return {from,to,top,...(witness?{witness}:{}),evaluated,pruned,cuts,checks,bound:upper?objective:null,
    fallback:prune&&!upper?'缺少已证明的上界，完整枚举':null}
}
