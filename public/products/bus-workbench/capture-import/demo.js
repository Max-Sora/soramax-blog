(function(root){
  'use strict';
  const Samples=typeof module==='undefined'?root.Samples:require('../samples.js');
  function sample(format) {
    const rows=Samples.simulate('mixed');
    if (format==='csv') {
      const text=['# BUS LAB · 自造数字采集','"Time [s]","D0","D1","触发,辅助"'];
      rows.forEach(({t,scl,sda},i)=>{
        const stamp=[(t/1e9).toFixed(9),t+' ns',(t/1000).toFixed(3)+' µs',t*1000+' ps',(t/1e6).toFixed(6)+' ms'][i%5];
        text.push([stamp,sda,scl,i%2].join(','));
      });
      return '\uFEFF'+text.join('\r\n')+'\r\n';
    }
    const text=['$comment 自造逻辑采集 $end','$timescale','  100 ps','$end','$scope module bench $end',
      '$var wire 1 ! D1 $end','$var wire 1 " D0 $end','$var wire 8 * bus [7:0] $end',
      '$upscope $end','$enddefinitions $end'];
    rows.forEach(({t,scl,sda},i)=>{
      text.push('#'+t*10);
      if (!i) text.push('$dumpvars','bxxxxxxxx *');
      if (scl!==rows[i-1]?.scl) text.push(scl+'!');
      if (sda!==rows[i-1]?.sda) text.push(sda+'"');
      if (!i) text.push('$end');
    });
    return text.join('\n')+'\n';
  }
  if (typeof module==='undefined') root.DemoCapture=sample;
  else module.exports=sample;
})(globalThis);
