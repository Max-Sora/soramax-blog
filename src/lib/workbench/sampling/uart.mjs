import samples from "./uart-fixture.txt?raw";
export function mount(host) {
	const shadow = host.attachShadow({ mode: "open" });
	const kit = { CaptureSamples: JSON.parse(samples) };
	let closeView;
	let exportSource;
	shadow.innerHTML =
		'<style>*{box-sizing:border-box}\n:host{font:14px/1.5 "Segoe UI","Microsoft YaHei",sans-serif;color:#192f40;background:#f2f5f7;--line:#dae2e8;--muted:#607586;--accent:#096f6b}\nbody,h1,h2,p{margin:0}.wrap{max-width:1510px;padding:0 3.4vw;margin:auto}.line{display:flex;align-items:center;gap:9px;flex-wrap:wrap}.right{margin-left:auto}\nheader{background:#fff;border-bottom:1px solid var(--line);color:#536978}header .wrap{min-height:63px;padding-block:10px}header b{font-size:17px;color:#142c3e}.slash{color:#b9c8d1;margin:0 4px}header small{color:#39716b;padding-right:10px}header i{display:inline-block;width:7px;height:7px;background:#1e9a7d;border-radius:50%}\nbutton,select{font:inherit;font-weight:500;font-size:13px;line-height:1.45;border:1px solid #cfdbe2;background:white;padding:7px 12px;min-height:34px;border-radius:7px;cursor:pointer;color:#233d4e;max-width:100%}\nbutton:hover,select:hover{border-color:#458c8e;color:#08675e;background:#f0faf7}button:disabled{opacity:.52;cursor:default}button:focus-visible,select:focus-visible,input:focus-visible{outline:3px solid #39b7a1;outline-offset:2px}\n.primary,.primary:hover{color:white;background:var(--accent);border-color:var(--accent)}.primary:hover{background:#06534f}.hero{padding:22px 0 19px}.hero p,footer,#total{color:var(--muted);font-size:13px}.hero .line{gap:7px}h1{font-size:25px;letter-spacing:.3px;margin-bottom:3px}h2{font-size:16px}\n#metrics{display:grid;grid-template-columns:repeat(8,1fr);background:white;border:1px solid var(--line);border-radius:12px;margin-bottom:14px;padding:15px 0}\n.metric{border-left:1px solid var(--line);padding:0 1.5vw;font-size:12px;color:var(--muted)}.metric:first-child{border:0}.metric b{display:block;font-size:24px;font-weight:600;color:#1c394b;line-height:1.3}.metric.bad b{color:#b3403e}.metric small{font:12px/1.5 Consolas,monospace}.metric small:empty{display:none}\n.panel{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:white;min-width:0}.tools,.heading{padding:13px 16px}.tools{gap:6px}.jump{background:#fff7f3;border-color:#efcfc5;color:#a44027}#in,#out,#prev,#next{font-size:19px;padding:1px 11px}\n#plots,.navigator,.legend{background:#102637;color:#d6e6ee}.plothead{padding:10px 17px 0;font-size:12px;color:#a5c6d2}.plothead strong{font-weight:600;color:#f4fafc;margin-right:12px}.plothead.active:before{content:"";display:inline-block;width:7px;height:7px;border-radius:50%;background:#54dfc1;margin-right:8px}\nsvg.plot{display:block;width:100%;touch-action:pan-y;cursor:crosshair;user-select:none}svg.plot text{font:11px Consolas,"Microsoft YaHei",monospace;fill:#afc7d4}\nsvg.plot [data-i]{cursor:pointer}svg.plot [data-i]:hover{stroke:white;stroke-width:2px}.navigator,.legend{padding:8px 18px;font-size:12px}.navigator{font:12px Consolas,monospace;color:#aac4d2}.navigator input{flex:1;min-width:60px;accent-color:#4bc6bb;cursor:pointer}.legend{padding-bottom:14px;gap:16px;color:#a2c1d3}.legend small{font-size:12px}.cyan{color:#4ad5c2}.blue{color:#8ebeff}.red{color:#ff877d}.amber{color:#ffd079}\n.lower{display:grid;grid-template-columns:1.12fr 1fr;gap:15px;margin-top:15px}.heading{border-bottom:1px solid var(--line);min-height:58px}\n#list{max-height:345px;overflow:auto}.row{border:none;display:grid;width:100%;grid-template-columns:46px minmax(80px,1fr) 64px minmax(90px,1fr) 20px;gap:4px;border-radius:0;text-align:left;font-size:13px;padding:10px 15px;border-bottom:1px solid #eff2f4;align-items:center}\n.row.selected{background:#e2f5f0;box-shadow:inset 3px 0 var(--accent)}.row.loss{color:#aa3736}.row time{font:13px Consolas,monospace}.row em{color:#9b5d09;font-style:normal}\n#inspect,.empty{padding:16px 18px}#inspect b{font-size:16px}#inspect p{margin:8px 0;color:#496172;overflow-wrap:anywhere}.warn{color:#9a5919;background:#fff4db;padding:5px 8px;border-radius:5px}.chain button{font-size:12px;margin:3px 5px 2px 0;padding:4px 7px}.chain button.sel{color:#08675e;background:#e3f5f1;border-color:#8dc9bb}#message{padding:11px 15px;color:#8c301d;background:#ffebe5;margin-bottom:12px;border-radius:8px;overflow-wrap:anywhere}\nfooter{padding:14px 0 24px}.empty{color:#647686}#inspect code{overflow-wrap:anywhere;font-size:12px;color:#486377}\n@container(max-width:900px){.lower{grid-template-columns:1fr}.hero .right{margin-left:0}#metrics{grid-template-columns:repeat(4,1fr);row-gap:14px}.metric:nth-child(5){border:0}.metric{padding:0 10px}.legend small{display:none}.tools .right{margin-left:0}}\n@container(max-width:500px){.wrap{padding-inline:10px}.hero{padding-block:15px}header small,header .slash,header span{display:none}header .primary{margin-left:auto}.tools,.heading{padding:10px}.metric b{font-size:20px}.metric{font-size:11px;padding:0 6px}.row{grid-template-columns:34px 1fr 58px 90px 12px;padding-inline:8px;font-size:12px}.row time{font-size:11px}.legend{gap:9px}.navigator{padding:6px 10px}.line.hero button{font-size:12px}}\n\n.kit{margin:0 0 14px}.kit .overflow{overflow:auto;max-height:320px}.kit table{border-collapse:collapse;width:100%;font-size:13px;font-variant-numeric:tabular-nums;text-align:left;white-space:nowrap}.kit td,.kit th{padding:5px 14px;border-bottom:1px solid #e7edf2}.kit th{position:sticky;top:0;background:#e5edf1;color:#385069}.kit tr.hit{background:#ffeed9;color:#8b361d;font-weight:600}.kit td button{min-height:23px;padding:1px 7px}.kit p{font-size:12px;color:#516878;margin:8px 16px}.kit a{color:#006c67}.kit h2{font-size:15px}\n\n:host{display:block;container-type:inline-size;color-scheme:light;overflow-wrap:anywhere}\n.wrap,main,section,aside,.panel,.line,.grid,.lower,.tools,.flex,.buttons,.chart,.plot{min-width:0;max-width:100%}\n.wrap{padding-inline:10px}button,select,input{max-width:100%}\n#plot,.overflow,#plots,.scope,#map,.kit,#list,#inspect{max-width:100%;overflow:auto}\n@container (max-width:780px){.grid,.lower{display:block}.right{margin-left:0}header .wrap{height:auto}.hero,.line,.flex,.buttons{flex-wrap:wrap}#metrics,#summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}h1{font-size:1.45rem}.plot{min-width:580px}}\n</style>\n<header><div class="wrap line">\n<svg width="35" height="35" viewBox="0 0 36 36" aria-hidden="true"><rect width="36" height="36" rx="10" fill="#0b7774"/><path d="M5 20h7l3-12 5 20 3-12 2 4h6" fill="none" stroke="white" stroke-width="2.5" stroke-linejoin="round"/></svg>\n<b>信号实验室</b><span class="slash">/</span><span>串口与 DMA</span>\n<small class="right"><i></i> 本地离线</small>\n<button id="export" class="primary">↓ 导出脱敏报告</button>\n</div></header>\n<main class="wrap">\n<div class="line hero"><div><h1>离线串口证据包</h1><p>按各次运行的相对时间对齐　·　仅在本机读取 JSON</p></div>\n<div class="line right"><select id="preset" aria-label="打开示例"><option value="primary">本次分析</option><option value="baseline">同流对照</option><option value="replay">原始回放</option><option value="local" disabled>本地文件</option></select>\n<button id="open">回读主报告</button><button id="other">回读对照</button><button id="toggle">＋ 对比示例</button>\n<input type="file" id="file" accept=".json,application/json" hidden><input type="file" id="file2" accept=".json,application/json" hidden></div></div>\n<div id="message" role="alert" hidden></div>\n<section id="metrics" aria-label="运行指标"></section>\n<section class="panel kit">\n  <div class="line heading"><h2 id="contextTitle">触发前后证据</h2>\n    <button id="mark" class="right">以选中点触发</button><button id="restore">恢复规则</button><button id="focus">定位触发</button>\n  </div>\n  <div class="overflow"><table><thead><tr><th>轨迹</th><th>距触发 µs</th><th>路 / 帧</th><th>操作</th><th>设备 µs</th><th>校准 µs</th><th>接收区间 µs</th><th>说明</th></tr></thead><tbody id="contextRows"></tbody></table></div>\n  <p>点 T 序号联动时间轴。按操作顺序取窗口，同微秒保留原顺序。接收区间属于该帧末字节，不能当作 DMA 覆盖时刻的误差带。</p>\n  <p>下载离线套件后可在 example 文件夹中查看完整校准图和管线结果。</p>\n</section>\n<div class="panel scope">\n<div class="tools line">\n<button id="play" aria-label="逐事件播放">▶ 播放</button><button id="prev" aria-label="上个事件">‹</button><button id="next" aria-label="下个事件">›</button>\n<button id="first" class="jump">定位首处丢帧证据</button>\n<select id="port" aria-label="筛选通道"><option value="all">双路</option><option value="A">UART A</option><option value="B">UART B</option></select>\n<select id="kind" aria-label="筛选事件"><option value="all">全部事件</option><option value="loss">丢帧证据</option><option value="overwrite">生产覆盖</option><option value="fifo_full">队列拒收</option><option value="truncated">传输截断</option><option value="uart_error">串口坏帧</option><option value="clock">时钟与缺号</option><option value="uncertain">不确定</option></select>\n<div class="line right"><button id="out" aria-label="缩小">−</button><button id="in" aria-label="放大">＋</button><button id="fit">全览</button></div></div>\n<div id="plots"></div>\n<div class="navigator line"><span id="time"></span><input id="pan" type="range" min="0" max="1000" value="0" aria-label="平移时间窗口"><span id="width"></span></div>\n<div class="legend line"><span class="cyan">● UART</span><span class="blue">■ DMA / 处理</span><span class="red">◆ 故障证据</span><span class="amber">○ 不确定</span><span>━ 校准区间</span><small class="right">滚轮缩放 · 拖动平移 · 选点查看</small></div>\n</div>\n<div class="lower">\n<section class="panel"><div class="line heading"><h2>事件索引</h2><span id="total" class="right"></span></div>\n<div id="list"></div></section>\n<section class="panel"><div class="line heading"><h2>证据详情</h2><button class="right" id="band">放大误差带</button></div><div id="inspect"></div></section>\n</div>\n<footer>坏帧与缺号可能重叠。区间标在接收时刻，DMA 为模型输出。独立 UART 回放无校准区间或 DMA 结论。报告覆盖整次运行。</footer>\n</main>';
	/* File-friendly local API. Pure projection of replay and pipeline results. */
	((root) => {
		const ports = ["A", "B"];
		const clockOps = ["wrap", "reset", "gap", "jitter", "break"];
		const rxOps = ["enqueue", "truncated", "uart_error", "fifo_full"];
		const dmaOps = [
			"write",
			"overwrite",
			"read_start",
			"read_ok",
			"read_stale",
		];
		const lossOps = ["truncated", "uart_error", "fifo_full", "overwrite"];
		const outcomes = [
			"processed",
			"overwrite",
			"fifo_full",
			"truncated",
			"uart_error",
		];
		const labels = Object.freeze({
			wrap: "计数回绕",
			reset: "时钟重启",
			gap: "时钟断点",
			jitter: "时钟回退",
			break: "显式分段",
			unknown: "无证据缺号",
			enqueue: "进入队列",
			truncated: "传输截断",
			uart_error: "串口坏帧",
			fifo_full: "队列拒收",
			write: "写入 DMA",
			overwrite: "生产覆盖",
			read_start: "开始读取",
			read_ok: "处理完成",
			read_stale: "失效读结束",
			received: "有效帧",
			processed: "处理完成",
		});
		function check(ok, path) {
			if (!ok) throw new Error("缺失、无效或不一致的字段 · " + path);
		}
		function object(v, fields, path) {
			check(v && typeof v === "object" && !Array.isArray(v), path);
			for (const k of fields.split(" "))
				check(Object.hasOwn(v, k), path + "." + k);
		}
		function list(v, path) {
			check(Array.isArray(v), path);
			return v;
		}
		function int(v, path, min = Number.MIN_SAFE_INTEGER) {
			check(Number.isSafeInteger(v) && v >= min, path);
			return v;
		}
		function ref(v, array, path) {
			int(v, path, 0);
			check(v < array.length, path);
			return array[v];
		}
		function interval(v, path) {
			if (v === null) return;
			check(Array.isArray(v) && v.length === 2, path);
			int(v[0], path);
			int(v[1], path, v[0]);
		}
		const hex = (v) => typeof v === "string" && /^(?:[\da-f]{2})+$/i.test(v);
		function validateUART(u, pipeline) {
			object(u, "offset_us chunks events stats", "uart");
			object(u.stats, "A B", "stats");
			check(
				u.offset_us &&
					typeof u.offset_us === "object" &&
					!Array.isArray(u.offset_us),
				"offset_us",
			);
			for (const [port, value] of Object.entries(u.offset_us)) {
				check(ports.includes(port), "offset_us");
				int(value, "offset_us");
			}
			const chunks = list(u.chunks, "chunks");
			chunks.forEach((c, i) => {
				const p = "chunks[" + i + "]";
				object(c, "id uart t_us sync_us hex note clamped_us", p);
				check(
					c.id === i &&
						ports.includes(c.uart) &&
						hex(c.hex) &&
						typeof c.note === "string",
					p,
				);
				int(c.t_us, p + ".t_us", 0);
				int(c.sync_us, p + ".sync_us");
				int(c.clamped_us, p + ".clamped_us", 0);
				if (pipeline) {
					object(
						c,
						"play_us calibrated_us interval_us transition segment unwrapped_us extrapolated play_delay_us",
						p,
					);
					check(
						[null, "start", ...clockOps].includes(c.transition),
						p + ".transition",
					);
					int(c.segment, p + ".segment", 0);
					int(c.unwrapped_us, p + ".unwrapped_us", 0);
					int(c.play_us, p + ".play_us");
					int(c.calibrated_us, p + ".calibrated_us");
					interval(c.interval_us, p + ".interval_us");
				}
			});
			let previous = Number.NEGATIVE_INFINITY;
			list(u.events, "events").forEach((e, i) => {
				const p = "events[" + i + "]";
				object(e, "uart kind sync_us raw_hex sources notes byte", p);
				check(ports.includes(e.uart) && hex(e.raw_hex), p);
				int(e.sync_us, p + ".sync_us");
				int(e.byte, p + ".byte", 0);
				list(e.notes, p + ".notes");
				const src = list(e.sources, p + ".sources");
				check(src.length, p + ".sources");
				const bytes = src
					.map((s) => {
						object(s, "chunk start stop", p + ".sources");
						const c = ref(s.chunk, chunks, p + ".chunk");
						int(s.start, p + ".start", 0);
						int(s.stop, p + ".stop", s.start + 1);
						check(
							c.uart === e.uart && s.stop * 2 <= c.hex.length,
							p + ".source",
						);
						return c.hex.slice(s.start * 2, s.stop * 2);
					})
					.join("");
				check(bytes.toLowerCase() === e.raw_hex.toLowerCase(), p + ".raw_hex");
				const c = chunks[src.at(-1).chunk];
				check(c.sync_us === e.sync_us, p + ".sync_us");
				if (e.kind === "frame") {
					int(e.sample, p + ".sample", 0);
					check(typeof e.text === "string", p + ".text");
				} else {
					check(
						e.kind === "error" && list(e.issues, p + ".issues").length,
						p + ".kind",
					);
				}
				if (pipeline) {
					object(
						e,
						"id t_us calibrated_us interval_us play_us outcome cross_segment segment unwrapped_us",
						p,
					);
					check(
						typeof e.cross_segment === "boolean" &&
							e.segment === c.segment &&
							e.unwrapped_us === c.unwrapped_us,
						p + ".segment",
					);
					check(e.id === i && outcomes.includes(e.outcome), p + ".id/outcome");
					check(
						e.t_us === c.t_us &&
							e.play_us === c.play_us &&
							e.calibrated_us === c.calibrated_us,
						p + ".clock",
					);
					interval(e.interval_us, p + ".interval_us");
					check(
						JSON.stringify(e.interval_us) === JSON.stringify(c.interval_us),
						p + ".interval_us",
					);
					if (e.kind === "error")
						check(
							e.outcome ===
								(e.issues.includes("truncated") ? "truncated" : "uart_error"),
							p + ".outcome",
						);
					else {
						check(
							["processed", "overwrite", "fifo_full"].includes(e.outcome),
							p + ".outcome",
						);
						int(e.queue_before, p + ".queue_before", 0);
						int(e.eligible_tick, p + ".eligible_tick", 1);
						if (e.outcome === "processed" || e.read) {
							object(e.read, "sample start end ok", p + ".read");
							check(
								e.read.sample === e.dma_id &&
									e.read.ok === (e.outcome === "processed"),
								p + ".read",
							);
						}
						if (e.outcome !== "fifo_full") {
							int(e.dma_id, p + ".dma_id", 0);
							int(e.write_tick, p + ".write_tick", 1);
							check(
								typeof e.slot === "string" && /^[AB]\[\d+\]$/.test(e.slot),
								p + ".slot",
							);
						}
						if (e.outcome === "overwrite") {
							object(e.loss, "tick sample incoming", p + ".loss");
							const incoming = ref(e.incoming_id, u.events, p + ".incoming_id");
							check(
								e.loss.sample === e.dma_id &&
									incoming.dma_id === e.loss.incoming &&
									incoming.write_tick === e.loss.tick &&
									incoming.slot === e.slot,
								p + ".loss",
							);
						}
					}
				}
				const at = pipeline ? e.play_us : e.sync_us;
				check(at >= previous, p + ".order");
				previous = at;
			});
			for (const port of ports) {
				const s = u.stats[port];
				object(s, "unique frames errors lost missing", "stats." + port);
				for (const k of ["unique", "frames", "errors", "lost"])
					int(s[k], "stats." + port + "." + k, 0);
				check(
					list(s.missing, "missing").every(
						(a) => Array.isArray(a) && a.length === 2,
					),
					"missing",
				);
				for (const [a, b] of s.missing) {
					int(a, "missing", 0);
					int(b, "missing", a);
				}
				check(
					s.frames ===
						u.events.filter((e) => e.uart === port && e.kind === "frame")
							.length &&
						s.errors ===
							u.events.filter((e) => e.uart === port && e.kind === "error")
								.length,
					"stats." + port,
				);
			}
		}

		function validatePipeline(r) {
			object(
				r,
				"schema settings origin_us summary missing_ranges unbounded_clock uart dma sensitivity trace",
				"pipeline",
			);
			check(r.schema === 1, "schema");
			int(r.origin_us, "origin_us");
			object(r.settings, "rate size cost poll mode fifo", "settings");
			for (const k of ["size", "cost", "poll", "fifo"])
				int(r.settings[k], "settings." + k, 1);
			check(["irq", "poll"].includes(r.settings.mode), "settings.mode");
			check(
				(typeof r.settings.rate === "string" && r.settings.rate.trim()) ||
					(Number.isSafeInteger(r.settings.rate) && r.settings.rate > 0),
				"settings.rate",
			);
			object(r.uart, "models config", "uart");
			object(
				r.uart.config,
				"anchors breaks modulus_us max_gap_us jitter_us bound_us max_ppm",
				"config",
			);
			for (const m of list(r.uart.models, "models"))
				object(
					m,
					"uart segment first last status ppm ppm_range accepted rejected unresolved",
					"models",
				);
			object(r.dma, "engine reads losses mode", "dma");
			check(
				["original", "sparse", "empty"].includes(r.dma.engine) &&
					r.dma.mode === r.settings.mode,
				"dma.engine",
			);
			if (r.dma.engine !== "empty")
				object(r.dma.config, "size blocks cost poll", "dma.config");
			for (const read of list(r.dma.reads, "dma.reads"))
				object(read, "sample start end ok", "dma.reads");
			for (const loss of list(r.dma.losses, "dma.losses"))
				object(loss, "tick sample incoming", "dma.losses");
			for (const part of list(r.unbounded_clock, "unbounded_clock"))
				object(part, "uart first_chunk last_chunk status", "unbounded_clock");
			for (const gap of list(r.missing_ranges, "missing_ranges"))
				object(
					gap,
					"uart first last count reason header_event previous_id next_id",
					"missing_ranges",
				);
			const { events, chunks } = r.uart;
			const changed = new Set();
			if (r.sensitivity !== null) {
				object(r.sensitivity, "early late", "sensitivity");
				for (const side of ["early", "late"]) {
					const s = r.sensitivity[side];
					object(s, "changed_ids counts", "sensitivity." + side);
					for (const id of list(s.changed_ids, "changed_ids")) {
						check(
							ref(id, events, "changed_ids").kind === "frame",
							"changed_ids",
						);
						changed.add(id);
					}
				}
			}
			const counts = Object.fromEntries(outcomes.map((k) => [k, 0]));
			for (const e of events) counts[e.outcome]++;
			let previous = r.origin_us;
			let wraps = 0;
			let unknown = 0;
			const ops = events.map(() => []);
			list(r.trace, "trace").forEach((t, i) => {
				const p = "trace[" + i + "]";
				object(t, "at_us op uart tick", p);
				int(t.at_us, p + ".at_us", previous);
				previous = t.at_us;
				check(ports.includes(t.uart), p + ".uart");
				if (t.op === "unknown") {
					int(t.first, p + ".first", 0);
					int(t.last, p + ".last", t.first);
					check(
						ref(t.next_id, events, p + ".next_id").uart === t.uart,
						p + ".next_id",
					);
					unknown += t.last - t.first + 1;
				} else if (clockOps.includes(t.op)) {
					const c = ref(t.chunk, chunks, p + ".chunk");
					check(
						c.transition === t.op && c.uart === t.uart && c.play_us === t.at_us,
						p + ".clock",
					);
					if (t.op === "wrap") wraps++;
				} else {
					check([...rxOps, ...dmaOps].includes(t.op), p + ".op");
					object(
						t,
						"event_id sample chunk dma_id slot outcome t_us calibrated_us play_us",
						p,
					);
					const e = ref(t.event_id, events, p + ".event_id");
					check(
						t.uart === e.uart &&
							t.outcome === e.outcome &&
							t.chunk === e.sources.at(-1).chunk &&
							t.sample === (e.sample ?? null) &&
							t.dma_id === (e.dma_id ?? null) &&
							t.slot === (e.slot ?? null) &&
							t.play_us === e.play_us &&
							t.t_us === e.t_us &&
							t.calibrated_us === e.calibrated_us,
						p + ".event",
					);
					if (rxOps.includes(t.op)) {
						check(
							t.at_us === e.play_us &&
								t.raw_hex === e.raw_hex &&
								t.queue_before === (e.queue_before ?? null),
							p + ".arrival",
						);
					} else int(t.tick, p + ".tick", 1);
					if (t.op === "overwrite")
						check(
							t.incoming_id === e.incoming_id && t.tick === e.loss?.tick,
							p + ".incoming_id",
						);
					if (t.op === "write") check(t.tick === e.write_tick, p + ".tick");
					ops[t.event_id].push(t.op);
				}
			});
			events.forEach((e, i) => {
				const expected =
					e.outcome === "processed"
						? ["enqueue", "write", "read_start", "read_ok"]
						: e.outcome === "overwrite"
							? [
									"enqueue",
									"write",
									...(e.read ? ["read_start", "read_stale"] : []),
									"overwrite",
								]
							: [e.outcome];
				check(
					expected.sort().join() === ops[i].sort().join(),
					"trace ↔ events[" + i + "]",
				);
			});
			counts.valid_frames =
				counts.processed + counts.overwrite + counts.fifo_full;
			counts.wraps = wraps;
			counts.unknown_samples = unknown;
			object(r.summary, Object.keys(counts).join(" "), "summary");
			for (const k of Object.keys(counts))
				check(r.summary[k] === counts[k], "summary." + k);
			check(r.dma.losses.length === counts.overwrite, "dma.losses");
			return changed;
		}
		function track(op, port) {
			if (clockOps.includes(op) || op === "unknown") return "clock";
			if (op === "fifo_full") return "fifo";
			if (["write", "overwrite"].includes(op)) return "dma";
			if (op.startsWith("read_")) return "cpu";
			return port;
		}
		function normalize(input) {
			const r =
				typeof input === "string"
					? JSON.parse(input.replace(/^\uFEFF/, ""))
					: input;
			check(r && typeof r === "object", "JSON");
			const pipeline = "schema" in r || "trace" in r || "uart" in r;
			const u = pipeline ? r.uart : r;
			validateUART(u, pipeline);
			const changed = pipeline ? validatePipeline(r) : new Set();
			const origin = pipeline ? r.origin_us : (u.events[0]?.sync_us ?? 0);
			const trace = pipeline
				? r.trace
				: u.events.map((e, id) => ({
						at_us: e.sync_us,
						uart: e.uart,
						event_id: id,
						chunk: e.sources.at(-1).chunk,
						op:
							e.kind === "frame"
								? "received"
								: e.issues.includes("truncated")
									? "truncated"
									: "uart_error",
					}));
			const points = trace.map((row, index) => {
				const { op, uart: port, event_id: id } = row;
				const e = u.events[id];
				const c = u.chunks[row.chunk];
				const rx = rxOps.includes(op) || op === "received";
				const time = int(row.at_us - origin, "relative_us", 0);
				const band =
					pipeline && (rx || clockOps.includes(op)) && c?.interval_us
						? c.interval_us.map((t) => int(t - origin, "interval_us"))
						: null;
				const affected = changed.has(id);
				const reason =
					op === "unknown"
						? "缺少丢失时刻"
						: !pipeline
							? "无校准区间"
							: !c?.interval_us
								? "缺少参考时钟"
								: affected
									? "端点试算结果变化"
									: e?.cross_segment
										? "跨越时钟段"
										: c.play_us !== c.calibrated_us
											? "回放时间已钳制"
											: c.extrapolated
												? "区间外推"
												: r.sensitivity === null
													? "全局时序未验证"
													: null;
				return {
					index,
					time,
					op,
					port,
					id,
					track: track(op, port),
					sample: e?.sample ?? null,
					band,
					reason,
					affected,
					loss: lossOps.includes(op),
					event: e,
					chunk: c,
					row,
				};
			});
			const count = (op) => points.reduce((n, p) => n + (p.op === op), 0);
			const metrics = {
				frames: u.stats.A.frames + u.stats.B.frames,
				truncated: count("truncated"),
				uart_error: count("uart_error"),
				overwrite: pipeline ? count("overwrite") : null,
				fifo_full: pipeline ? count("fifo_full") : null,
				processed: pipeline ? count("read_ok") : null,
				missing: u.stats.A.lost + u.stats.B.lost,
				affected: pipeline && r.sensitivity !== null ? changed.size : null,
			};
			return {
				pipeline,
				origin,
				points,
				metrics,
				settings: pipeline ? r.settings : null,
				duration: points.at(-1)?.time ?? 0,
				events: u.events,
				stats: u.stats,
			};
		}

		function select(
			run,
			{
				port = "all",
				kind = "all",
				start = Number.NEGATIVE_INFINITY,
				end = Number.POSITIVE_INFINITY,
			} = {},
		) {
			return run.points.filter(
				(p) =>
					p.time >= start &&
					p.time <= end &&
					(port === "all" || p.port === port) &&
					(kind === "all" ||
						(kind === "loss" && p.loss) ||
						(kind === "uncertain" && p.reason) ||
						(kind === "clock" && p.track === "clock") ||
						p.op === kind),
			);
		}
		function firstLoss(run, port = "all") {
			return (
				run.points.find((p) => p.loss && (port === "all" || p.port === port)) ??
				null
			);
		}
		function windowAt(rawTotal, rawWidth, center) {
			const total = Math.max(1, rawTotal);
			const width = Math.max(1, Math.min(total, Math.round(rawWidth)));
			const start = Math.max(
				0,
				Math.min(total - width, Math.round(center - width / 2)),
			);
			return { start, end: start + width };
		}
		function counterpart(other, p) {
			if (!p || p.sample === null) return null;
			const matches = other.points.filter(
				(q) =>
					q.port === p.port &&
					q.sample === p.sample &&
					(rxOps.includes(q.op) || q.op === "received"),
			);
			return matches.length === 1 ? matches[0] : null;
		}
		function compare(a, b) {
			const diff = {};
			for (const k of Object.keys(a.metrics)) {
				const x = a.metrics[k];
				const y = b.metrics[k];
				diff[k] = x === null || y === null ? null : y - x;
			}
			return diff;
		}
		// 只导出封闭枚举、相对时间和汇总数字，禁止透传输入对象。
		function report(a, b = null) {
			function describe(run) {
				const first = firstLoss(run);
				const causes = lossOps
					.map((code) => {
						const hits = run.points.filter((p) => p.op === code);
						if (!hits.length) return null;
						return {
							code,
							count: hits.length,
							first_delta_us: hits[0].time,
							uncertain: hits.filter((p) => p.reason).length,
						};
					})
					.filter(Boolean);
				return {
					format: run.pipeline ? "pipeline-v1" : "uart-replay",
					metrics: run.metrics,
					first: first
						? {
								code: first.op,
								delta_us: first.time,
								uncertain: !!first.reason,
							}
						: null,
					causes,
					unknown_samples: run.pipeline
						? run.points.reduce(
								(n, p) =>
									n + (p.op === "unknown" ? p.row.last - p.row.first + 1 : 0),
								0,
							)
						: null,
				};
			}
			return {
				schema: "capture-summary-1",
				scope: "full-run",
				basis: "offline-replay",
				primary: describe(a),
				secondary: b ? describe(b) : null,
				delta: b ? compare(a, b) : null,
				caveat:
					"时间相对各自起点。坏帧与缺号可能重叠。DMA 为模型结果，空值表示无证据。",
			};
		}
		const api = {
			normalize,
			select,
			firstLoss,
			windowAt,
			counterpart,
			compare,
			report,
			labels,
		};
		root.CaptureViewer = api;
	})(kit);

	/* Read only normalized points. Never infer absent samples or DMA completion times. */
	((root) => {
		const C = root.CaptureViewer;
		function extract(run, spec = {}, manual = null) {
			const { op = "first_loss", port = "all", before = 3, after = 4 } = spec;
			if (
				![
					"first_loss",
					"overwrite",
					"fifo_full",
					"truncated",
					"uart_error",
					"unknown",
					"wrap",
					"reset",
				].includes(op) ||
				!["all", "A", "B"].includes(port) ||
				![before, after].every((n) => Number.isInteger(n) && n >= 0 && n <= 100)
			)
				throw Error("无效触发条件或窗口长度");
			const hit =
				manual ??
				(op === "first_loss"
					? C.firstLoss(run, port)
					: C.select(run, { port, kind: op })[0]);
			const result = {
				op: manual ? "manual" : op,
				port: manual ? manual.port : port,
				before,
				after,
				trigger: null,
				actualBefore: 0,
				actualAfter: 0,
				rows: [],
			};
			if (!hit) return result;
			if (run.points[hit.index] !== hit) throw Error("触发点不属于当前记录");
			const start = Math.max(0, hit.index - before);
			const end = Math.min(run.points.length, hit.index + 1 + after);
			result.trigger = hit.index;
			result.actualBefore = hit.index - start;
			result.actualAfter = end - hit.index - 1;
			for (const p of run.points.slice(start, end)) {
				const e = p.event;
				result.rows.push({
					index: p.index,
					offset: p.index - hit.index,
					delta_us: p.time - hit.time,
					at_us: p.row.at_us,
					op: p.op,
					uart: p.port,
					event: p.id ?? null,
					sample: p.sample,
					source_chunks: e
						? e.sources.map((s) => s.chunk)
						: p.chunk
							? [p.chunk.id]
							: [],
					raw_us: p.chunk?.t_us ?? null,
					calibrated_us: run.pipeline ? (p.chunk?.calibrated_us ?? null) : null,
					rx_interval_us: run.pipeline ? (p.chunk?.interval_us ?? null) : null,
					reason: p.reason,
					slot: p.row.slot ?? null,
					incoming: p.row.incoming_id ?? null,
					gap: p.op === "unknown" ? [p.row.first, p.row.last] : null,
				});
			}
			return result;
		}

		function analyze(data) {
			const run = C.normalize(data.primary);
			const raw = C.normalize(data.replay);
			const baseline = C.normalize(data.baseline);
			return {
				evidence: extract(run, data.trigger),
				summary: C.report(run),
				comparison: C.report(run, baseline),
				rawMetrics: raw.metrics,
			};
		}

		const anchor = new WeakMap();
		function panel(run, chosen, go) {
			const $ = (id) => shadow.getElementById(id);
			const el = (tag, content) => {
				const n = document.createElement(tag);
				n.textContent = content;
				return n;
			};
			const view = extract(run, root.CaptureSamples.trigger, anchor.get(run));
			const trigger = view.trigger === null ? null : run.points[view.trigger];
			$("mark").disabled = !chosen;
			$("mark").onclick = () => {
				anchor.set(run, chosen);
				panel(run, chosen, go);
			};
			$("restore").onclick = () => {
				anchor.delete(run);
				panel(run, chosen, go);
			};
			$("focus").disabled = !trigger;
			$("focus").onclick = () => go(trigger);
			$("contextTitle").textContent = trigger
				? "触发 T" +
					trigger.index +
					" · " +
					C.labels[trigger.op] +
					"  /  前 " +
					view.actualBefore +
					" · 后 " +
					view.actualAfter
				: "没有匹配的触发证据，可手动标记当前事件";
			const body = $("contextRows");
			body.replaceChildren();
			for (const r of view.rows) {
				const tr = el("tr", "");
				if (!r.offset) tr.className = "hit";
				const jump = el("button", "T" + r.index);
				jump.onclick = () => go(run.points[r.index]);
				const cell = el("td", "");
				cell.append(jump);
				tr.append(cell);
				const ref = r.event === null ? "" : " E" + r.event;
				const interval = r.rx_interval_us
					? "[" + r.rx_interval_us.join(", ") + "]"
					: "未知";
				const more =
					r.incoming != null
						? "覆盖者 E" + r.incoming
						: r.gap
							? "缺号 " + r.gap.join("–")
							: r.slot || "";
				for (const value of [
					(r.delta_us > 0 ? "+" : "") + r.delta_us,
					r.uart + ref + (r.sample === null ? "" : " #" + r.sample),
					C.labels[r.op],
					r.raw_us ?? "—",
					r.calibrated_us ?? "—",
					interval,
					[more, r.reason].filter(Boolean).join(" · ") || "—",
				]) {
					tr.append(el("td", value));
				}
				body.append(tr);
			}
		}
		const api = { extract, analyze, panel };
		root.KitEvidence = api;
	})(kit);

	(() => {
		const C = kit.CaptureViewer;
		const samples = kit.CaptureSamples;
		const $ = (id) => shadow.getElementById(id);
		const titles = {
			frames: "有效帧",
			processed: "处理完成",
			overwrite: "生产覆盖",
			fifo_full: "入口拒收",
			truncated: "传输截断",
			uart_error: "其他坏帧",
			missing: "缺号总数",
			affected: "时序敏感帧",
		};
		const lanes = {
			A: "UART A",
			B: "UART B",
			fifo: "FIFO",
			dma: "DMA",
			cpu: "CPU",
			clock: "时钟 / 缺号",
		};
		const format = (n) => n.toLocaleString("en-US");
		const num = (n) => (n === null ? "—" : format(n));
		const name = (k) => (k === 0 ? "主运行" : "对照");
		const label = (p) =>
			p.op === "unknown"
				? "缺号 " + p.row.first + "–" + p.row.last
				: C.labels[p.op];
		const frame = (p) => p.port + (p.sample === null ? "" : " #" + p.sample);
		const node = (tag, text, cls) => {
			const el = document.createElement(tag);
			if (text !== undefined) el.textContent = text;
			if (cls) el.className = cls;
			return el;
		};
		let runs = [];
		let chosen = null;
		let active = 0;
		let view;
		let extent;
		let timer = null;
		const filtered = (k, visible = true) =>
			C.select(runs[k], {
				port: $("port").value,
				kind: $("kind").value,
				...(visible ? view : {}),
			});
		const width = () => view.end - view.start;
		function message(text = "") {
			$("message").hidden = !text;
			$("message").textContent = text;
		}
		function stop() {
			clearInterval(timer);
			timer = null;
			$("play").textContent = "▶ 播放";
		}
		function reset() {
			stop();
			message();
			extent = Math.max(1, ...runs.map((r) => r.duration));
			view = { start: 0, end: extent };
			$("port").value = $("kind").value = "all";
			active = 0;
			chosen = C.firstLoss(runs[0]) || runs[0].points[0] || null;
			$("toggle").textContent = runs.length === 2 ? "关闭对照" : "＋ 对比示例";
			$("toggle").disabled = runs.length === 1 && $("preset").value === "local";
			drawMetrics();
			render();
		}
		function drawMetrics() {
			const diff = runs.length === 2 ? C.compare(...runs) : null;
			$("metrics").replaceChildren();
			for (const [k, title] of Object.entries(titles)) {
				const value = runs[0].metrics[k];
				const el = node(
					"div",
					title,
					"metric" +
						(value > 0 &&
						["overwrite", "truncated", "fifo_full", "uart_error"].includes(k)
							? " bad"
							: ""),
				);
				el.append(node("b", num(value)));
				if (diff)
					el.append(
						node(
							"small",
							"对照 " +
								num(runs[1].metrics[k]) +
								"  Δ " +
								(diff[k] > 0 ? "+" : "") +
								num(diff[k]),
						),
					);
				$("metrics").append(el);
			}
		}
		function pick(k, p, focus = false) {
			if (!p) return;
			active = k;
			chosen = p;
			message();
			if (focus || p.time < view.start || p.time > view.end)
				view = C.windowAt(
					extent,
					focus ? Math.min(width(), Math.max(3, extent / 5)) : width(),
					p.time,
				);
			render();
		}
		function zoom(factor, ratio = 0.5) {
			stop();
			const w = Math.max(1, Math.min(extent, width() * factor));
			view = C.windowAt(
				extent,
				w,
				view.start + ratio * width() + (0.5 - ratio) * w,
			);
			render();
		}
		function drawPlot(k) {
			const run = runs[k];
			const settings = run.settings;
			const head = node(
				"div",
				undefined,
				"plothead" + (active === k ? " active" : ""),
			);
			head.append(
				node(
					"strong",
					name(k) + "  /  " + (run.pipeline ? "UART → DMA" : "UART 回放"),
				),
			);
			head.append(
				document.createTextNode(
					settings
						? settings.rate +
								" Hz　FIFO " +
								settings.fifo +
								"　2 × " +
								settings.size +
								" 槽　读 " +
								settings.cost +
								" 拍　" +
								settings.mode.toUpperCase() +
								(run.metrics.affected === null ? "　无完整时钟参考" : "")
						: "无校准区间 · 无 DMA 记录",
				),
			);
			$("plots").append(head);
			const W = Math.max(300, $("plots").clientWidth);
			const L = W < 550 ? 74 : 108;
			const R = W - 22;
			const tracks = run.pipeline ? Object.keys(lanes) : ["A", "B"];
			const step = runs.length === 2 ? 29 : 36;
			const H = tracks.length * step + 44;
			const x = (t) => L + ((t - view.start) / width()) * (R - L);
			const y = (track) => 45 + tracks.indexOf(track) * step;
			const pieces = [
				'<svg class="plot" role="img" aria-label="' +
					name(k) +
					'多轨时间轴" viewBox="0 0 ' +
					W +
					" " +
					H +
					'">',
			];
			const line = (a, b, c, d, color, w = 1) =>
				pieces.push(
					'<line x1="' +
						a +
						'" y1="' +
						b +
						'" x2="' +
						c +
						'" y2="' +
						d +
						'" stroke="' +
						color +
						'" stroke-width="' +
						w +
						'"/>',
				);
			for (const track of tracks) {
				const cy = y(track);
				pieces.push(
					'<text x="14" y="' + (cy + 4) + '">' + lanes[track] + "</text>",
				);
				line(L, cy, R, cy, "#294455");
			}
			const divisions = Math.max(
				1,
				Math.min(width(), Math.floor((R - L) / 110)),
			);
			for (let i = 0; i <= divisions; i++) {
				const t = Math.round(view.start + (width() * i) / divisions);
				const cx = x(t);
				line(cx, 26, cx, H - 6, "#284353");
				pieces.push(
					'<text x="' +
						cx +
						'" y="18" text-anchor="' +
						(i === 0 ? "start" : i === divisions ? "end" : "middle") +
						'">' +
						format(t) +
						"</text>",
				);
			}
			if (chosen && chosen.time >= view.start && chosen.time <= view.end)
				line(x(chosen.time), 24, x(chosen.time), H - 6, "#d7eeef");
			const marks = filtered(k);
			for (const p of marks) {
				if (p.band) {
					const a = Math.max(L, x(p.band[0]));
					const b = Math.min(R, x(p.band[1]));
					if (b >= a)
						line(a, y(p.track), Math.max(a + 1, b), y(p.track), "#56979c", 15);
				}
			}
			for (const p of marks) {
				const cx = x(p.time);
				const cy = y(p.track);
				const fill = p.loss
					? "#ff8178"
					: p.track === "clock"
						? "#ffcc75"
						: ["dma", "cpu"].includes(p.track)
							? "#8dbfff"
							: "#51d7c4";
				const title =
					"<title>" +
					frame(p) +
					" · " +
					label(p) +
					" · " +
					p.time +
					" µs" +
					(p.reason ? " · " + p.reason : "") +
					"</title>";
				if (p.op === "enqueue" || p.op === "fifo_full") {
					const h =
						(step - 9) *
						(p.op === "fifo_full"
							? 1
							: (p.row.queue_before + 1) / settings.fifo);
					const by = y("fifo") + step / 2 - 4;
					pieces.push(
						'<rect data-i="' +
							p.index +
							'" x="' +
							(cx - 2) +
							'" y="' +
							(by - h) +
							'" width="4" height="' +
							h +
							'" fill="' +
							fill +
							'">' +
							title +
							"</rect>",
					);
				}
				if (p.reason)
					pieces.push(
						'<circle cx="' +
							cx +
							'" cy="' +
							cy +
							'" r="7" fill="none" stroke="#ffcc75"/>',
					);
				if (p === chosen && k === active)
					pieces.push(
						'<circle cx="' +
							cx +
							'" cy="' +
							cy +
							'" r="10" fill="none" stroke="white" stroke-width="2"/>',
					);
				const data = ' data-i="' + p.index + '" fill="' + fill + '"';
				if (p.loss)
					pieces.push(
						"<path" +
							data +
							' d="M' +
							cx +
							" " +
							(cy - 6) +
							'l6 6-6 6-6-6Z">' +
							title +
							"</path>",
					);
				else if (p.track === "dma" || p.track === "cpu")
					pieces.push(
						"<rect" +
							data +
							' x="' +
							(cx - 3) +
							'" y="' +
							(cy - 3) +
							'" width="6" height="6">' +
							title +
							"</rect>",
					);
				else
					pieces.push(
						"<circle" +
							data +
							' cx="' +
							cx +
							'" cy="' +
							cy +
							'" r="4">' +
							title +
							"</circle>",
					);
			}
			pieces.push("</svg>");
			// All SVG text above comes from fixed labels or validated integer fields.
			const host = node("div");
			host.innerHTML = pieces.join("");
			$("plots").append(host);
			const svg = host.firstElementChild;
			const ratio = (ev) =>
				Math.max(
					0,
					Math.min(
						1,
						(ev.clientX - svg.getBoundingClientRect().left - L) / (R - L),
					),
				);
			svg.addEventListener(
				"wheel",
				(ev) => {
					ev.preventDefault();
					zoom(ev.deltaY > 0 ? 1.6 : 0.625, ratio(ev));
				},
				{ passive: false },
			);
			svg.onpointerdown = (ev) => {
				if (ev.button !== 0) return;
				stop();
				const id = ev.target.closest("[data-i]")?.dataset.i;
				const down = ev.clientX;
				svg.setPointerCapture(ev.pointerId);
				svg.onpointerup = (e) => {
					svg.onpointerup = null;
					const dx = down - e.clientX;
					if (Math.abs(dx) > 5) {
						view = C.windowAt(
							extent,
							width(),
							view.start + width() * (0.5 + dx / (R - L)),
						);
						render();
					} else if (id !== undefined) pick(k, run.points[+id]);
					else if (marks.length) {
						const t = view.start + ratio(e) * width();
						pick(
							k,
							marks.reduce((best, p) =>
								Math.abs(p.time - t) < Math.abs(best.time - t) ? p : best,
							),
						);
					}
				};
			};
		}
		function drawList() {
			const rows = runs
				.flatMap((r, k) => filtered(k).map((p) => ({ k, p })))
				.sort((a, b) => a.p.time - b.p.time);
			const index = rows.findIndex((r) => r.p === chosen && r.k === active);
			const offset = Math.max(0, Math.min(index - 200, rows.length - 500));
			$("total").textContent =
				rows.length + " 条" + (rows.length > 500 ? " · 仅列附近 500 条" : "");
			const list = $("list");
			list.replaceChildren();
			if (!rows.length)
				list.append(
					node("div", "当前窗口无匹配项，请更换筛选或点击全览。", "empty"),
				);
			let target;
			for (const { k, p } of rows.slice(offset, offset + 500)) {
				const selected = chosen === p && active === k;
				const row = node(
					"button",
					undefined,
					"row" + (selected ? " selected" : "") + (p.loss ? " loss" : ""),
				);
				row.append(
					node("span", k ? "对照" : "主"),
					node("time", format(p.time) + " µs"),
					node("span", frame(p)),
					node("span", label(p)),
					node("em", p.reason ? "?" : ""),
				);
				row.onclick = () => {
					stop();
					pick(k, p);
				};
				if (selected) target = row;
				list.append(row);
			}
			list.scrollTop = target
				? Math.max(0, target.offsetTop - list.offsetTop - 105)
				: 0;
		}
		function drawDetail() {
			const box = $("inspect");
			const p = chosen;
			box.replaceChildren();
			$("band").disabled = !p?.event?.interval_us || !runs[active].pipeline;
			if (!p) {
				box.append(node("p", "请选择一个事件。"));
				return;
			}
			const e = p.event;
			box.append(
				node("b", name(active) + "  /  " + frame(p) + "　" + label(p)),
				node(
					"p",
					"相对 " +
						format(p.time) +
						" µs　" +
						(p.id === undefined ? "时钟或缺号标记" : "E" + p.id) +
						"　" +
						(p.time < view.start || p.time > view.end ? "当前窗口外" : ""),
				),
			);
			if (p.reason) box.append(node("span", p.reason, "warn"));
			if (p.op === "unknown")
				box.append(node("p", "仅在后继记录处定位，缺失原因与时刻未知。"));
			if (p.chunk)
				box.append(
					node(
						"p",
						"采集块 " +
							p.row.chunk +
							"　设备 " +
							p.chunk.t_us +
							" → 回放 " +
							(p.chunk.play_us ?? p.chunk.sync_us) +
							" µs",
					),
				);
			if (e) {
				if (e.interval_us)
					box.append(
						node(
							"p",
							"接收校准区间 [" +
								e.interval_us.join(", ") +
								"] µs　宽度 " +
								(e.interval_us[1] - e.interval_us[0]) +
								" µs",
						),
					);
				if (e.dma_id !== undefined)
					box.append(
						node(
							"p",
							"DMA #" +
								e.dma_id +
								"　槽 " +
								e.slot +
								"　写入拍 " +
								e.write_tick,
						),
					);
				if (e.outcome === "fifo_full")
					box.append(
						node(
							"p",
							"入队前占用 " +
								e.queue_before +
								" / " +
								runs[active].settings.fifo +
								"，该帧未进入 DMA。",
						),
					);
				if (e.kind === "error")
					box.append(
						node(
							"code",
							"坏帧原文（仅本地） " +
								e.raw_hex.slice(0, 96) +
								(e.raw_hex.length > 96 ? "…" : ""),
						),
					);
				const chain = node("div", undefined, "chain");
				const link = (q, text) => {
					const b = node("button", text, q === p ? "sel" : "");
					b.onclick = () => {
						stop();
						$("port").value = $("kind").value = "all";
						pick(active, q);
					};
					chain.append(b);
				};
				for (const q of runs[active].points)
					if (q.id === p.id) link(q, label(q) + " +" + q.time);
				if (e.outcome === "overwrite") {
					const q = runs[active].points.find(
						(t) => t.id === e.incoming_id && t.op === "write",
					);
					if (q) link(q, "覆盖者 E" + q.id + " ↗");
				}
				box.append(chain);
				if (runs.length === 2 && p.sample !== null) {
					const other = 1 - active;
					const peer = C.counterpart(runs[other], p);
					if (peer && C.counterpart(runs[active], p)) {
						const b = node(
							"button",
							name(other) +
								"同号帧 · " +
								(runs[other].pipeline
									? C.labels[peer.event.outcome]
									: "有效帧") +
								" ↗",
						);
						b.onclick = () => {
							stop();
							$("kind").value = "all";
							pick(other, peer);
						};
						box.append(b);
					} else box.append(node("p", "另一运行没有同号帧，或同号帧不唯一。"));
				}
			}
		}
		function render() {
			$("plots").replaceChildren();
			runs.forEach((_, k) => {
				drawPlot(k);
			});
			$("pan").disabled = width() === extent;
			$("pan").value =
				width() === extent
					? 0
					: Math.round((1000 * view.start) / (extent - width()));
			$("time").textContent = format(view.start) + " µs";
			$("width").textContent = "跨度 " + format(width()) + " µs";
			drawList();
			drawDetail();
			kit.KitEvidence.panel(runs[active], chosen, (p) => {
				stop();
				$("port").value = $("kind").value = "all";
				pick(active, p, true);
			});
		}
		function step(dir) {
			const all = filtered(active, false);
			let i = all.indexOf(chosen);
			if (i === -1) i = dir > 0 ? -1 : all.length;
			if (!all[i + dir]) {
				stop();
				return;
			}
			pick(active, all[i + dir]);
		}
		$("first").onclick = () => {
			stop();
			const p = C.firstLoss(runs[active], $("port").value);
			if (!p) {
				message("当前运行与通道没有直接丢帧证据。");
				return;
			}
			$("kind").value = "all";
			pick(active, p, true);
		};
		$("next").onclick = () => {
			stop();
			step(1);
		};
		$("prev").onclick = () => {
			stop();
			step(-1);
		};
		$("play").onclick = () => {
			if (timer) {
				stop();
				return;
			}
			const all = filtered(active, false);
			if (!all.length) {
				message("当前运行没有可播放的匹配事件。");
				return;
			}
			if (!all.includes(chosen) || chosen === all.at(-1)) pick(active, all[0]);
			$("play").textContent = "Ⅱ 暂停";
			timer = setInterval(() => step(1), 600);
		};
		$("fit").onclick = () => {
			stop();
			view = { start: 0, end: extent };
			render();
		};
		$("out").onclick = () => zoom(2);
		$("in").onclick = () =>
			zoom(
				0.5,
				chosen
					? Math.min(1, Math.max(0, (chosen.time - view.start) / width()))
					: 0.5,
			);
		$("pan").oninput = () => {
			stop();
			view = C.windowAt(
				extent,
				width(),
				width() / 2 + ((extent - width()) * $("pan").value) / 1000,
			);
			render();
		};
		$("band").onclick = () => {
			stop();
			const [a, b] = chosen.event.interval_us;
			view = C.windowAt(
				extent,
				Math.max(12, (b - a) * 5),
				(a + b) / 2 - runs[active].origin,
			);
			const arrival = runs[active].points.find((q) => q.id === chosen.id);
			$("kind").value = "all";
			chosen = arrival;
			render();
		};
		$("port").onchange = $("kind").onchange = () => {
			stop();
			message();
			const items = filtered(active);
			if (!items.includes(chosen)) chosen = items[0] ?? null;
			render();
		};
		$("preset").onchange = () => {
			runs = [C.normalize(samples[$("preset").value])];
			reset();
		};
		$("toggle").onclick = () => {
			if (runs.length === 2) runs.pop();
			else
				runs.push(
					C.normalize(
						$("preset").value === "primary"
							? samples.baseline
							: samples.primary,
					),
				);
			reset();
		};
		async function load(input, slot) {
			const file = input.files[0];
			if (!file) return;
			input.value = "";
			stop();
			try {
				if (file.size > 2097152)
					throw Error("Use a synthetic example under 2 MiB.");
				const item = JSON.parse(await file.text());
				const key = ["primary", "baseline", "replay"].find(
					(k) => JSON.stringify(samples[k]) === JSON.stringify(item),
				);
				if (!key)
					throw Error(
						"Only the three kit example reports are supported on this page.",
					);
				const run = C.normalize(samples[key]);
				if (slot === 0) {
					runs = [run];
					$("preset").value = "local";
				} else runs[1] = run;
				reset();
			} catch (err) {
				message(
					"导入失败，保留原运行。" +
						(err instanceof SyntaxError ? "JSON 语法错误" : err.message),
				);
			}
		}
		$("open").onclick = () => $("file").click();
		$("other").onclick = () => $("file2").click();
		$("file").onchange = () => load($("file"), 0);
		$("file2").onchange = () => load($("file2"), 1);
		$("export").onclick = () => {
			const blob = new Blob([JSON.stringify(C.report(...runs), null, 2)], {
				type: "application/json",
			});
			const url = URL.createObjectURL(blob);
			const a = node("a");
			a.href = url;
			a.download = "capture-summary.json";
			a.click();
			setTimeout(() => URL.revokeObjectURL(url), 1000);
		};
		window.addEventListener("resize", render);
		closeView = () => {
			stop();
			window.removeEventListener("resize", render);
			shadow.replaceChildren();
		};
		exportSource = () => ({
			primary: samples.primary,
			baseline: samples.baseline,
			replay: samples.replay,
		});
		runs = [C.normalize(samples.primary)];
		reset();
	})();

	return { close: closeView, source: exportSource };
}
