'use strict'
// Port of the original inference path. No event, PWM, speed, time, channel or truth inputs.
globalThis.Classify=(()=>{
 const N=500,tau=2*Math.PI, {bins,scales,model}=fixture
 const sum=xs=>xs.reduce((a,x)=>a+x,0)
 const hann=Array.from({length:N},(_,i)=>.5-.5*Math.cos(tau*i/N))
 function spectrum(v){
   const mean=sum(v)/N,ac=v.map(x=>x-mean)
   const rms=Math.sqrt(sum(ac.map(x=>x*x))/N)
   if(rms<.001)return [rms,0,0,0]
   const window=ac.map((x,i)=>x*hann[i])
   function power(f){
     const c=2*Math.cos(tau*f/1000)
     let a=0,b=0
     for(const x of window){const t=x+c*a-b;b=a;a=t}
     return Math.max(0,a*a+b*b-c*a*b)
   }
   const powers=bins.map(power),peak=Math.max(...powers)
   const strength=2*peak/(N*sum(window.map(x=>x*x)))||0
   const freq=strength>=.06?bins[powers.indexOf(peak)]:0
   let harm=0
   if(freq)for(let k=-12;k<=12;k+=2)harm+=power(5*freq+k)
   return [rms,freq,strength,harm/sum(powers)||0]
 }
 const valid=(arr,p)=>Array.isArray(arr)&&arr.length===N&&Array.from(arr).every(p)
 function predict(v,o,mode='fusion'){
   if(!Object.hasOwn(scales,mode))throw Error('未知分类模式')
   const reject=(reason,features=null)=>({label:'reject',reason,features})
   let rms,hz,strength,harm,features,ratio
   if(mode!=='tach'){
     if(!valid(v,x=>Number.isFinite(x)&&Math.abs(x)<=2))return reject('invalid_vibration')
     ;[rms,hz,strength,harm]=spectrum(v)
     if(rms<.001)return reject('flat_sensor')
     if(rms<=.02){
       if(Math.max(...v)-Math.min(...v)>12*rms)return reject('impulsive_noise')
       if(strength>=.06)return reject('weak_tone')
       hz=0
     }else if(rms<.055||strength<.10||hz<=14||hz>=94)return reject('unclear_spectrum')
     else if(harm<.008||harm>.35)return reject('unsupported_tone')
     features=[rms,hz,strength]
   }
   if(mode!=='vibration'){
     if(!valid(o,x=>x===0||x===1))return reject('invalid_tach')
     const loc=o.flatMap((x,i)=>x?[i]:[]),rate=loc.length*2
     if(mode==='tach'){
       if(loc.length<4)return reject('ambiguous_silence')
       const mean=(loc.at(-1)-loc[0])/(loc.length-1)
       features=[rate,sum(loc.slice(1).map((x,i)=>Math.abs(x-loc[i]-mean)))/N]
     }else{
       if(!hz&&loc.length)return reject('quiet_with_pulses')
       ratio=hz?rate/(2*hz):0
       if(hz&&ratio>1.22)return reject('inconsistent_rate')
       if(.62<ratio&&ratio<.82)return reject('ambiguous_ratio')
       features.push(rate,ratio)
     }
   }
   const dist=model[mode].map(([label,...row])=>[Math.sqrt(sum(row.map((x,i)=>((x-features[i])/scales[mode][i])**2))),label])
   dist.sort((a,b)=>a[0]-b[0]||(a[1]<b[1]?-1:a[1]>b[1]?1:0))
   const detail=features.map(x=>Number(x.toFixed(5)))
   if(dist.length<5||dist[4][0]>1.35)return reject('outside_support',detail)
   const counts={}
   for(const [,key] of dist.slice(0,5))counts[key]=(counts[key]||0)+1
   const [label,votes]=Object.entries(counts).sort((a,b)=>b[1]-a[1])[0]
   if(votes<4)return reject('split_vote',detail)
   if(mode==='fusion'&&label!==(!hz?'stall':ratio<=.62?'loss':'normal'))return reject('sensor_vote_conflict',detail)
   return {label,reason:votes+'/5',features:detail}
 }
 // Conditions only veto a decision. They cannot supply a positive class.
 function diagnose({vibration,observed},conditions){
   const raw=predict(vibration,observed)
   const onlyV=predict(vibration,observed,'vibration'),onlyT=predict(vibration,observed,'tach')
   const reasons=[]
   if(conditions?.fs!==1000||conditions?.ppr!==2)reasons.push('unsupported_sampling')
   for(const key of ['drive','sensor','isolated','single'])if(conditions?.[key]!==true)reasons.push(key)
   if(raw.label==='reject')reasons.push(raw.reason)
   return {raw,onlyV,onlyT,reasons,decision:reasons.length?'unknown':raw.label}
 }
 return {predict,diagnose,spectrum}
})()
