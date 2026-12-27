(function(root) {
  'use strict';
  const names = {
    mixed: '综合诊断 · 3 类故障',
    normal: '寄存器回读 · 含毛刺',
    address: '故障 A · 地址 NACK',
    data: '故障 B · 数据 NACK',
    timeout: '故障 C · SCL 超时',
    truncated: '采集截断 · 5 位残帧',
    ten: '10 位地址 · 重复起始',
    context: '10 位孤立读 · 叠加超时'
  };
  function simulate(name = 'mixed') {
    if (!Object.hasOwn(names, name)) throw Error('未知样例');
    let t = 0, scl = 1, sda = 1;
    const rows = [{t,scl,sda}];
    function step(dt, c = scl, d = sda) {
      t += dt;
      scl = c;
      sda = d;
      rows.push({ t, scl, sda });
    }
    function start() { step(8000,1,0); step(4000,0); }
    function restart() { step(1000,0,1); step(4000,1); step(4000,1,0); step(4000,0); }
    function stop() { step(1000,0,0); step(4000,1); step(4000,1,1); }
    function bit(b, extra = 0) {
      step(1000,0,b);
      step(4000 + extra,1);
      step(5000,0);
    }
    function send(v, ack = true, extra = 0) {
      for (let i=7; i>=0; i--) bit((v>>i)&1, i===5 ? extra : 0);
      bit(ack ? 0 : 1);
    }
    function read() {
      step(2000,1,0); step(80,1,1); // idle SDA spike
      start();
      step(300,1); step(90,0); // short SCL pulse inside the first low
      send(0xa0); send(0x12); restart(); send(0xa1);
      send(0x39,true,13000); send(0xc4,false); stop();
    }
    const cases = {
      normal: read,
      address() { start(); send(0x78,false); stop(); },
      data() { start(); send(0x50); send(0x08); send(0x6e,false); stop(); },
      timeout() { start(); send(0xd0); send(0x01,true,47000); stop(); },
      context() { start(); send(0xf5,true,40000); stop(); },
      truncated() { start(); send(0x44); for (const b of [1,0,0,1,1]) bit(b); },
      ten() { start(); send(0xf4); send(0xaa); restart(); send(0xf5); send(0xbd,false); stop(); }
    };
    if (name === 'mixed') {
      read(); cases.address(); cases.data(); cases.timeout();
    } else cases[name]();
    step(name === 'truncated' ? 2000 : 9000);
    return rows;
  }
  function csv(name) {
    return 'time_ns,SCL,SDA\n' + simulate(name).map(r => [r.t,r.scl,r.sda].join(',')).join('\n') + '\n';
  }
  const api = { names, simulate, csv };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Samples = api;
})(globalThis);
