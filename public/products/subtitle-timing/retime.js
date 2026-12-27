(function (root) {
  function time(s) {
    const m = /^(\d+):(\d{2}):(\d{2})[,.](\d{3})$/.exec(s.trim());
    if (!m || +m[2] > 59 || +m[3] > 59) throw Error('无效时间戳');
    return +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000;
  }
  function parse(s) {
    const blocks = s.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim().split(/\n\s*\n/);
    return blocks.map((block) => {
      const lines = block.split('\n');
      const i = lines.findIndex(x => x.includes('-->'));
      if (i < 0) throw Error('缺少时间轴');
      const parts = lines[i].split(/\s*-->\s*/);
      if (parts.length !== 2 || i + 1 >= lines.length) throw Error('无效字幕');
      const start = time(parts[0]), end = time(parts[1]);
      if (end <= start) throw Error('字幕结束时间必须晚于开始时间');
      return { start, end, content: lines.slice(i + 1).join('\n') };
    });
  }
  function transform(cues, sourceStart, sourceEnd, targetStart, targetEnd) {
    if (![sourceStart, sourceEnd, targetStart, targetEnd].every(Number.isFinite) || sourceStart < 0 || targetStart < 0 || sourceEnd <= sourceStart || targetEnd <= targetStart) throw Error('锚点必须非负且依次递增');
    const scale = (targetEnd - targetStart) / (sourceEnd - sourceStart);
    return cues.map(c => {
      const start = targetStart + (c.start - sourceStart) * scale;
      const end = targetStart + (c.end - sourceStart) * scale;
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < -1e-9 || end <= start) throw Error('校正后出现负时间或无效字幕，请调整锚点');
      return { ...c, start: Math.max(0, start), end };
    });
  }
  function stamp(t) {
    if (!Number.isFinite(t) || t < 0) throw Error('无效时间');
    let ms = Math.round(t * 1000), h = Math.floor(ms / 3600000); ms %= 3600000;
    let m = Math.floor(ms / 60000); ms %= 60000; let s = Math.floor(ms / 1000); ms %= 1000;
    return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')},${String(ms).padStart(3,'0')}`;
  }
  function srt(cues) { return cues.map((c,i) => {
    if (!Number.isFinite(c.start) || !Number.isFinite(c.end) || c.start < 0 || c.end < 0 || Math.round(c.end * 1000) <= Math.round(c.start * 1000)) throw Error(`第 ${i + 1} 条字幕在毫秒取整后时长为零或负数`);
    return `${i+1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.content}\n`;
  }).join('\n'); }
  const api = { parse, transform, srt, stamp };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Retime = api;
})(globalThis);
