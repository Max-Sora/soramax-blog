// Four coupled cell-centred sheets. Geometry in mm, equations in SI units.
const gap=[.00018,.00108,.00018],depth=[.00009,.00063,.00063,.00009],foil=.000035
const vec=n=>new Float64Array(n),ints=n=>new Int32Array(n)
function guard(ok){if(!ok)throw Error('矩阵或热量核验失败，未应用结果。')}

// Order independent halves before their separator, interleaving the four layers.
function ordering(w,h){
  const n=w*h,order=ints(4*n)
  let i=0
  function visit(x,y,a,b){
    if(!a||!b)return
    if(a>1&&b>1){
      if(a>=b){
        const k=a>>1
        visit(x,y,k,b);visit(x+k+1,y,a-k-1,b);visit(x+k,y,1,b)
      }else{
        const k=b>>1
        visit(x,y,a,k);visit(x,y+k+1,a,b-k-1);visit(x,y+k,a,1)
      }
    }else for(let j=y;j<y+b;j++)for(let k=x;k<x+a;k++)for(let l=0;l<4;l++)order[i++]=j*w+k+l*n
  }
  visit(0,0,w,h)
  return order
}

// Sparse LDLᵀ. Each lower row reaches its earlier columns along the elimination tree.
function factorizer(w,h,diagonal,edges,mass){
  const N=diagonal.length,order=ordering(w,h),rank=ints(N)
  order.forEach((v,i)=>rank[v]=i)
  const row=Array.from({length:N},()=>[])
  for(const [a,b,g] of edges){
    const i=rank[a],j=rank[b]
    row[Math.max(i,j)].push([Math.min(i,j),-g])
  }
  const parent=ints(N).fill(-1),mark=ints(N).fill(-1),ptr=ints(N+1)
  for(let k=0;k<N;k++){
    mark[k]=k
    for(let [j] of row[k]){
      while(mark[j]!==k){
        if(parent[j]===-1)parent[j]=k
        mark[j]=k;ptr[j+1]++;j=parent[j]
      }
    }
  }
  for(let i=0;i<N;i++)ptr[i+1]+=ptr[i]
  guard(ptr[N]<2500000)
  const index=ints(ptr[N]),stack=ints(N),path=ints(N),end=ints(N)
  return (dt=0)=>{
    const val=vec(ptr[N]),diag=vec(N),work=vec(N)
    end.set(ptr.subarray(0,N));mark.fill(-1)
    for(let k=0;k<N;k++){
      let d=diagonal[order[k]]+(dt?mass[order[k]]/dt:0),head=N
      mark[k]=k
      for(let [j,z] of row[k]){
        work[j]+=z
        let len=0
        while(mark[j]!==k){
          path[len++]=j;mark[j]=k;j=parent[j]
        }
        while(len)stack[--head]=path[--len]
      }
      while(head<N){
        const j=stack[head++],y=work[j],stop=end[j]
        work[j]=0
        for(let i=ptr[j];i<stop;i++)work[index[i]]-=y*val[i]
        const l=y/diag[j]
        d-=l*y;index[stop]=k;val[stop]=l;end[j]++
      }
      guard(d>0&&Number.isFinite(d));diag[k]=d
    }
    return (rhs,out=vec(N))=>{
      for(let i=0;i<N;i++)work[i]=rhs[order[i]]
      for(let j=0;j<N;j++){
        const t=work[j],stop=ptr[j+1]
        for(let i=ptr[j];i<stop;i++)work[index[i]]-=val[i]*t
      }
      for(let j=N-1;j>=0;j--){
        let v=work[j]/diag[j]
        const stop=ptr[j+1]
        for(let i=ptr[j];i<stop;i++)v-=work[index[i]]*val[i]
        work[j]=v;out[order[j]]=v
      }
      return out
    }
  }
}
export function board(p,s){
  const [width,height]=p.size_mm,w=width*s,h=height*s,n=w*h,N=n*4,dx=.001/s,A=dx*dx
  const o=p.boundary,k=o.fr4_k,t=o.plating_um*1e-6
  const mass=vec(N),sink=vec(N),edge=vec(N),sheet=vec(N),barrel=vec(n)
  function footprint([x,y,a,b],unit=true){
    const r=vec(n)
    let total=0
    for(let j=0;j<h;j++){
      const dy=Math.min((j+1)/s,y+b/2)-Math.max(j/s,y-b/2)
      if(dy<=0)continue
      for(let i=0;i<w;i++){
        const value=dy*Math.max(0,Math.min((i+1)/s,x+a/2)-Math.max(i/s,x-a/2))
        r[j*w+i]=value;total+=value
      }
    }
    guard(Math.abs(total-a*b)<1e-9)
    for(let i=0;i<n;i++)r[i]*=unit?1/total:s*s
    return r
  }
  const heaters=p.heaters.map(r=>footprint(r))
  for(const [x,y,d,size] of p.holes){
    const f=footprint([x,y,size,size])
    for(let i=0;i<n;i++)barrel[i]+=390*Math.PI*t*(d*.001+t)*f[i]
  }
  for(let l=0;l<4;l++){
    const r=p.copper[l],f=footprint(r,false)
    for(let i=0;i<n;i++){
      const j=l*n+i,cu=r[4]+(r[5]-r[4])*f[i]
      mass[j]=(depth[l]*1.85e6+cu*foil*3.45e6)*A
      sheet[j]=depth[l]*k+cu*foil*390
      edge[j]=o.h_edge*(depth[l]+foil)*dx*((i%w===0||i%w===w-1)+(i<w||i>=n-w))
      sink[j]=edge[j]+(l===0?o.h_top:l===3?o.h_bottom:0)*A
    }
  }
  const diagonal=sink.slice(),edges=[]
  function connect(a,b,g){diagonal[a]+=g;diagonal[b]+=g;edges.push([a,b,g])}
  for(let j=0;j<N;j++){
    const i=j%n,l=Math.floor(j/n)
    if(i%w)connect(j-1,j,2/(1/sheet[j-1]+1/sheet[j]))
    if(i>=w)connect(j-w,j,2/(1/sheet[j-w]+1/sheet[j]))
    if(l<3)connect(j,j+n,k*A/gap[l]+barrel[i]/(gap[l]+foil))
  }
  const factor=factorizer(w,h,diagonal,edges,mass),solve=factor()
  function source({W,spot}){
    const q=vec(N)
    for(let i=0;i<n;i++)q[i]=W[0]*heaters[0][i]+W[1]*heaters[1][i]+W[2]*heaters[2][i]
    if(spot){
      const f=footprint(spot)
      for(let i=0;i<n;i++)q[i]+=spot[4]*f[i]
    }
    return q
  }
  function steady(load){
    const q=source(load),v=solve(q),res=vec(N)
    let input=0,top=0,bottom=0,side=0,local=0
    for(let i=0;i<N;i++){
      res[i]=sink[i]*v[i]-q[i];side+=edge[i]*v[i]
      if(i<n){input+=q[i];top+=v[i]*A*o.h_top;bottom+=v[3*n+i]*A*o.h_bottom}
    }
    for(const [a,b,g] of edges){
      const d=g*(v[a]-v[b]);res[a]+=d;res[b]-=d
    }
    for(let j=0;j<N;j++)local=Math.max(local,Math.abs(res[j]))
    guard(local<1e-10&&Math.abs(input-top-bottom-side)<1e-9)
    const field=Array.from(v.subarray(0,n))
    const level={pitch_mm:1/s,nodes:N,peak_K:Math.max(...field),input_W:input,top_W:top,bottom_W:bottom,
      edge_W:side,local_W:local,pad_means_K:heaters.map(f=>f.reduce((sum,x,i)=>sum+x*v[i],0)),field}
    return {v,q,level}
  }
  function transient({v,q,level},dt){
    const step=factor(dt),init=v.map(x=>x*.1),rhs=vec(N),c=mass.map(x=>x/dt)
    let prev=init.slice(),next=vec(N)
    const rows=[]
    for(let j=0;j<=4/dt;j++){
      const frac=j&&j*dt<=2?1:.1
      let out=0,inc=0,stored=0,peak=0,hot=0,mean=0
      if(j){
        for(let i=0;i<N;i++)rhs[i]=prev[i]*c[i]+q[i]*frac
        step(rhs,next)
        for(let i=0;i<N;i++){
          out+=next[i]*sink[i];inc+=mass[i]*(next[i]-prev[i]);stored+=mass[i]*(next[i]-init[i])
        }
        const tmp=prev;prev=next;next=tmp
      }
      for(let i=0;i<n;i++){
        peak=Math.max(peak,prev[i]);mean+=prev[i];hot+=prev[i]*heaters[0][i]
      }
      rows.push([peak,hot,mean/n,level.input_W*frac,out,inc,stored])
    }
    return rows
  }
  return {steady,transient,n}
}
