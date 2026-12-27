import raw from "./rtl-records.txt?raw";
export const source = raw.trim();
export const pin =
	"3262e78a18e59949a2ff7154bfa6c8488f8889510d6ff26e8ff486fc889bff22";
// No DOM or filesystem dependency. All times and units stay explicit.
export const labels = {
	baseline: "原版 skid",
	registered: "寄存输出",
	candidate: "组合输出",
};
export const scenes = {
	recovery: "D3 · 满载恢复",
	registered: "D64 · 寄存输出",
	baseline: "D64 · 原版 skid",
};
export const events = {
	sink: "出口背压",
	input: "入口背压",
	reset: "复位",
	lead: "入口分歧",
	output: "出口分歧",
	diff: "跨版分歧",
	fmt: "格式错误",
};
export const defaults = {
	name: "registered",
	seed: 17,
	mhz: 50,
	scene: "recovery",
	cursor: 4,
	span: 20,
};
export function points(data, state) {
	return data.timing[state.name].routes.map((r) => ({
		...r,
		margin: Math.round((1000 / state.mhz - r.period_ns) * 1000) / 1000,
	}));
}
export function zone(n, cursor, span) {
	const width = Math.min(n, Math.max(6, Math.round(span)));
	const start = Math.min(
		n - width,
		Math.max(0, cursor - Math.floor(width / 2)),
	);
	return { start, end: start + width, width };
}
export function findEvents(traces, scene) {
	const result = Object.fromEntries(Object.keys(events).map((k) => [k, []]));
	traces[scene].forEach((r, i) => {
		const add = (k, b) => {
			if (b) result[k].push(i);
		};
		add("sink", r.bo && !r.ready);
		add("input", (r.av && !r.ar) || (r.bv && !r.br));
		add("reset", r.reset);
		add("lead", r.av !== r.bv || r.ar !== r.br || (r.av && r.a !== r.b));
		add("output", r.ao !== r.bo || r.ah !== r.bh || r.ac !== r.bc);
		add("fmt", (BigInt(r.bc) >> 32n) & 1n);
		if (scene !== "recovery") {
			const a = traces.baseline[i];
			const b = traces.registered[i];
			add("diff", !a || !b || Object.keys(a).some((k) => a[k] !== b[k]));
		}
	});
	return result;
}
export function nextHit(hits, cursor, first = false) {
	return first ? hits[0] : (hits.find((i) => i > cursor) ?? hits[0]);
}
export function snapshot(data, state) {
	const rows = data.traces[state.scene];
	const area = zone(rows.length, state.cursor, state.span);
	const route = points(data, state).find((x) => x.seed === state.seed);
	return {
		notice: data.notice,
		source: data.sources,
		timing: {
			variant: state.name,
			depth: 64,
			constraint_mhz: 50,
			display_mhz: state.mhz,
			hypothetical: state.mhz !== 50,
			cells: data.timing[state.name].cells,
			all_seeds: points(data, state),
			...route,
		},
		waveform: {
			scene: state.scene,
			seed: 17,
			period_ns: 10,
			area,
			cursor: state.cursor,
			hits: findEvents(data.traces, state.scene),
			samples: rows.slice(area.start, area.end),
		},
	};
}
export function esc(value) {
	return String(value)
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;");
}
export const signed = (n) => (n > 0 ? "+" : "") + n.toFixed(3);
const trackNames = {
	reset: "RST",
	ready: "M_READY",
	bo: "M_VALID",
	av: "A · S_VALID",
	ar: "A · S_READY",
	bv: "B · S_VALID",
	br: "B · S_READY",
	held: "B · HELD",
	fmt: "B · FORMAT",
	crc: "B · CRC_VALID",
};
export const X = 155,
	W = 895;
export function cursorAt(fraction, area) {
	return (
		area.start +
		Math.min(
			area.width - 1,
			Math.max(0, Math.floor(((fraction * 1080 - X) * area.width) / W)),
		)
	);
}
export function waveSvg(data, state, exporting = false) {
	const snap = snapshot(data, state);
	const { area, samples } = snap.waveform;
	const w = W / area.width;
	const x = (i) => X + w * i;
	const offset = exporting ? 138 : 0;
	const ht = 377 + offset;
	const t = (a, b, str, col = "#c6d6e6", size = 13) =>
		`<text x="${a}" y="${b}" fill="${col}" font-size="${size}">${esc(str)}</text>`;
	let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 ${ht}" font-family="Consolas,monospace" role="img" aria-label="逐拍波形，当前第 ${state.cursor} 拍"><rect width="1080" height="${ht}" fill="#101f31"/>`;
	if (exporting) {
		const r = snap.timing;
		out += "<metadata>" + esc(JSON.stringify(snap)) + "</metadata>";
		out += t(20, 26, "EE  /  RTL    " + data.notice, "#7ddbc8", 16);
		out += t(
			20,
			52,
			`D64   ${labels[state.name]}    P&R ${state.seed}    ${r.mhz} MHz    ${r.hypothetical ? "假设" : "约束"} ${state.mhz} MHz    裕量 ${signed(r.margin)} ns`,
		);
		out += t(
			20,
			76,
			`VCD   ${scenes[state.scene]}    激励 17    T = 10 ns    拍 ${area.start}–${area.end - 1}    光标 ${state.cursor}`,
		);
		out += t(
			20,
			100,
			"Simulation · " +
				state.scene +
				" / " +
				state.name +
				" · SHA-256 in metadata",
		);
		const scale = Math.max(1, ...r.all_seeds.map((p) => Math.abs(p.margin)));
		r.all_seeds.forEach((p, i) => {
			const x0 = 20 + 350 * i;
			const center = x0 + 212;
			const width = (Math.abs(p.margin) * 102) / scale;
			const color = p.margin >= 0 ? "#68dfbd" : "#ffb875";
			out += t(
				x0,
				125,
				"#" + p.seed + " " + signed(p.margin) + " ns",
				color,
				12,
			);
			out +=
				'<rect y="115" height="9" fill="' +
				color +
				'" x="' +
				(p.margin < 0 ? center - width : center) +
				'" width="' +
				width +
				'"/><path stroke="white" d="M' +
				center +
				' 111v17"/>';
		});
	}
	out += `<g transform="translate(0 ${offset})">`;
	for (let i = 0; i < samples.length; i++) {
		const r = samples[i];
		if (r.bo && !r.ready)
			out += `<rect x="${x(i)}" y="32" width="${w}" height="310" fill="#ffb44a" opacity=".14"/>`;
		out += `<path d="M${x(i)} 31v312" stroke="#32465b"/>`;
		if (i % Math.ceil(33 / w) === 0)
			out += t(x(i) + 3, 21, r.cycle, "#b2c0d3", 12);
	}
	const cx = x(state.cursor - area.start);
	out += `<rect x="${cx}" y="30" width="${w}" height="312" fill="#62d8ec" opacity=".14"/><path stroke="#8fe8ff" d="M${cx + w / 2} 29v315" stroke-dasharray="3 4"/>`;
	const get = (r, k) =>
		k === "fmt" || k === "crc"
			? Number((BigInt(r.bc) >> (k === "fmt" ? 32n : 34n)) & 1n)
			: r[k];
	Object.entries(trackNames).forEach(([k, name], j) => {
		const y = 57 + j * 31;
		const color = [
			"#ffb875",
			"#a9c5fa",
			"#a9c5fa",
			"#cbacff",
			"#cbacff",
			"#68dfbd",
			"#68dfbd",
			"#ffbe70",
			"#ffbe70",
			"#68dfbd",
		][j];
		out +=
			t(17, y - 3, name, color) +
			t(133, y - 3, get(samples[state.cursor - area.start], k), "white");
		const path = samples
			.map(
				(r, i) =>
					(i ? "V" : "M" + X + " ") + (y - 16 * get(r, k)) + "H" + x(i + 1),
			)
			.join("");
		out += `<path d="${path}" stroke="${color}" stroke-width="2" fill="none"/>`;
	});
	out += t(
		17,
		363,
		"A  裸 FIFO     B  skid     橙底  出口停顿     虚线  当前拍     低 / 高  0 / 1",
		"#c5d3e4",
	);
	return out + "</g></svg>";
}

function mount(host, data) {
	const root = host.attachShadow({ mode: "open" });
	root.innerHTML =
		'<style>\n*{box-sizing:border-box}:host{display:block;container-type:inline-size;color-scheme:light;margin:0;background:#edf1f5;color:#182a40;font:14px/1.55 "Segoe UI","Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums}main{max-width:1196px;padding:22px 26px;margin:auto}header,.line,.controls,.tools{display:flex;align-items:center;gap:12px;flex-wrap:wrap}header,.line{justify-content:space-between}h1,h2,p{margin:0}h1{font-size:26px;letter-spacing:-.6px}h2{font-size:17px}small,.muted,summary{color:#506479;font-size:13px}.brand{font:700 12px Consolas,monospace;letter-spacing:2px;color:#006e65}.tag{font-size:12px;border-radius:4px;background:#d6efe8;color:#075e54;padding:4px 9px}section{background:white;margin-top:15px;padding:18px 21px;border:1px solid #d8e0e8;border-radius:13px;box-shadow:0 3px 8px #20355405}button,select,input{font:inherit;color:inherit;cursor:pointer;accent-color:#007467}button,select{background:#fff;border:1px solid #c5d2dd;border-radius:6px;padding:6px 10px}button:hover,select:hover{border-color:#08796e;background:#effaf7}button.primary,button[aria-pressed=true]{background:#124f50;color:white;border-color:#124f50}button:disabled{opacity:.45;cursor:default}label{display:flex;align-items:center;gap:7px}input{min-width:0}#target{width:112px}.grid{display:grid;grid-template-columns:32% 1fr;gap:20px;align-items:center;margin-top:12px}.stat{font:700 34px/1.3 Consolas,monospace}.ok{color:#00756b}.bad{color:#ac4029}.barrow{display:grid;grid-template-columns:68px 1fr 100px 91px;align-items:center;border:1px solid transparent;padding:4px 9px;width:100%;font:14px/1.45 Consolas,monospace;text-align:right}.barrow[aria-pressed=true]{background:#edf7f6;color:#142d3e;border-color:#a3d8cf}.barrow span:first-child{text-align:left}.axis{position:relative;height:18px;background:linear-gradient(to right,transparent 49.8%,#95abba 49.8%,#95abba 50.2%,transparent 50.2%)}.axis i{position:absolute;height:10px;top:4px;border-radius:2px;background:#098878}.axis i.neg{background:#c55335}.path{overflow-wrap:anywhere;padding-top:10px;border-top:1px solid #e6edf3;margin-top:10px;font-size:13px}.path code{color:#25526b}.tools{gap:6px}.controls{gap:10px}.tools button{padding:5px 9px}.scope{margin:11px 0 9px;overflow-x:auto;border-radius:8px;background:#101f31}#wave{min-width:760px}#wave svg{display:block;width:100%;cursor:crosshair}#pos{flex:1;min-width:95px}.data{font:13px/1.7 Consolas,monospace;overflow-wrap:anywhere;background:#f1f5f8;border-radius:6px;padding:9px 12px;margin:10px 0}#status{font-size:13px;color:#186356}details{margin-top:14px;overflow-wrap:anywhere}summary{cursor:pointer}ol{padding-left:20px}#sources code{font-size:12px}a{color:inherit}#scale{font-family:Consolas,monospace}#position{font-family:Consolas,monospace;min-width:110px}#readout{font-weight:600}#events{margin-top:11px}button:focus-visible,select:focus-visible,input:focus-visible{outline:3px solid #db8e1b;outline-offset:1px}\n@container(max-width:780px){main{padding:11px}section{padding:13px}.grid{grid-template-columns:1fr;gap:9px}.barrow{grid-template-columns:50px 1fr 83px 76px;font-size:12px}h1{font-size:22px}.stat{font-size:28px}.line{gap:8px}}\nmain{padding:14px;min-width:0}section,details,.grid>*,.controls,.tools{min-width:0;max-width:100%}.scope{max-width:100%;overflow:auto}select,input{max-width:100%}.path{overflow-wrap:anywhere} @container (max-width:650px){.grid{display:block}.line{align-items:flex-start}.barrow{font-size:12px;grid-template-columns:40px 1fr 60px 52px;gap:4px}main{padding:8px}section{padding:10px}}</style>\n<main>\n<header><div><div class="brand">EE INTELLIGENCE &nbsp; / &nbsp; RTL LAB</div><h1>时序裕量与逐拍复盘</h1></div>\n<div class="tools"><span class="tag">离线 · 仿真与估计 · 无实板测量</span><button id="json">结果 JSON</button><button id="svg" class="primary">导出 SVG ↓</button></div></header>\n<section>\n<div class="line"><h2>01　深度 64 · 内部时序</h2><div class="controls">\n<label>结构<select id="design"></select></label>\n<label>目标<input id="target" type="range" min="40" max="75" step=".5" value="50"><b id="freq"></b></label><button id="restore">回到 50 MHz</button></div></div>\n<div class="grid"><div><small id="type"></small><div id="margin" class="stat"></div><p id="metric"></p><p class="muted" id="cells"></p></div>\n<div><div class="line muted"><span>点击切换布局种子</span><span id="scale"></span></div><div id="bars"></div></div></div>\n<div class="path" id="path"></div>\n</section>\n<section>\n<div class="line"><h2>02　握手波形 <small>　激励 17 · 10 ns / 拍</small></h2>\n<div class="tools"><label>原始记录<select id="scene"></select></label>\n<button id="zoomOut" aria-label="缩小">−</button><button id="zoomIn" aria-label="放大">＋</button><button id="all">全览</button></div></div>\n<p id="note" class="muted"></p>\n<div class="scope"><div id="wave"></div></div>\n<div class="tools"><button id="prev" aria-label="前一拍">←</button><button id="next" aria-label="后一拍">→</button><input id="pos" type="range" min="0" aria-label="采样拍"><output id="position"></output></div>\n<div id="events" class="tools"><label>查找<select id="kind"></select></label><button id="first">首处</button><button id="jump">下一处</button><span id="status" aria-live="polite"></span></div>\n<div class="data" id="detail"></div><p id="readout"></p>\n</section>\n<details><summary>证据与口径 · 来源标识及 SHA-256</summary>\n<p>固定网表及布线，裕量 = 1000 / 目标 MHz − 路径延迟 ns。50 MHz 以外仅为算术假设。器件为 ECP5 45k，CABGA381，速度级 6，自由引脚。外部 I/O 未签核。</p>\n<p>光标从拍 0 开始。握手和队头取上升沿前，计数、暂存和 CRC 状态取沿后。入口分歧比较 A/B 的 READY、VALID、有效字，出口分歧比较有效位、队头与校验状态。跨版比较 D64 两份记录的全部采样字段。出口背压按 B 的 M_VALID 且非 M_READY 查找。</p>\n<ol id="sources"></ol></details>\n</main>\n';
	const $ = (id) => root.getElementById(id);
	const state = { ...defaults };
	const text = (id, value) => {
		$(id).textContent = value;
	};
	const options = (obj) =>
		Object.entries(obj)
			.map(([k, v]) => `<option value="${k}">${v}</option>`)
			.join("");
	$("design").innerHTML = options(labels);
	$("design").value = state.name;
	$("scene").innerHTML = options(scenes);
	$("scene").value = state.scene;
	$("kind").innerHTML = options(events);
	$("kind").value = "lead";
	$("sources").innerHTML = data.sources
		.map((s) => `<li>${esc(s.file)}　<code>${s.sha256}</code></li>`)
		.join("");
	const rows = () => data.traces[state.scene];
	const area = () => zone(rows().length, state.cursor, state.span);
	const hits = () => findEvents(data.traces, state.scene)[$("kind").value];
	function timing() {
		const routes = points(data, state);
		const r = routes.find((x) => x.seed === state.seed);
		const c = data.timing[state.name].cells;
		const scale = Math.ceil(
			Math.max(1, ...routes.map((r) => Math.abs(r.margin))),
		);
		text("freq", state.mhz + " MHz");
		text(
			"type",
			`种子 ${state.seed} · ${state.mhz === 50 ? "原约束" : "假设目标，未重新布局"} · ${r.margin >= 0 ? "达到" : "未达到"}`,
		);
		text("margin", signed(r.margin) + " ns");
		$("margin").className = "stat " + (r.margin >= 0 ? "ok" : "bad");
		text(
			"metric",
			`内部 ${r.mhz.toFixed(3)} MHz　路径 ${r.period_ns.toFixed(3)} ns`,
		);
		text("cells", `${c.LUT4} LUT4　${c.TRELLIS_FF} FF　${c.DP16KD} BRAM`);
		text("scale", `±${scale} ns　│　内部 MHz　裕量 ns`);
		$("bars").innerHTML = routes
			.map((p) => {
				const w = (Math.abs(p.margin) * 50) / scale;
				return `<button class="barrow" data-seed="${p.seed}" aria-pressed="${p.seed === state.seed}"><span># ${p.seed}</span><span class="axis"><i class="${p.margin < 0 ? "neg" : ""}" style="width:${w}%;left:${p.margin < 0 ? 50 - w : 50}%"></i></span><span>${p.mhz.toFixed(3)}</span><b class="${p.margin < 0 ? "bad" : "ok"}">${signed(p.margin)}</b></button>`;
			})
			.join("");
		$("path").innerHTML =
			`最差路径　<code>${esc(r.first)} → ${esc(r.last)}</code>　布线 ${r.routing_ns.toFixed(3)} ns　其他 ${(r.period_ns - r.routing_ns).toFixed(3)} ns`;
		if (state.name === "candidate")
			$("path").innerHTML +=
				"　<strong>组合比较在输出端，外部延时未知。无该版 VCD。</strong>";
	}
	function status() {
		const h = hits();
		const k = $("kind").value;
		$("first").disabled = $("jump").disabled = !h.length;
		text(
			"status",
			k === "diff" && state.scene === "recovery"
				? "跨版比较仅适用于 D64"
				: h.length
					? `${h.length} 拍命中 · 首处 #${h[0]}${h.includes(state.cursor) ? " · 当前命中" : ""}`
					: "当前记录无匹配",
		);
	}
	function seek(i) {
		state.cursor = Math.max(0, Math.min(i, rows().length - 1));
		const r = rows()[state.cursor];
		$("pos").max = rows().length - 1;
		$("pos").value = state.cursor;
		$("prev").disabled = !state.cursor;
		$("next").disabled = state.cursor === rows().length - 1;
		$("zoomIn").disabled = area().width <= 6;
		$("zoomOut").disabled = area().width === rows().length;
		text("position", `#${r.cycle} · ${10 * r.cycle + 5} ns ↑`);
		$("wave").innerHTML = waveSvg(data, state);
		const d3 = state.scene === "recovery";
		text(
			"note",
			`${rows().length} 拍 · ${d3 ? "CSV 与 VCD 逐字段一致" : "两版 VCD 均匹配原始仿真摘要"}。波形由“原始记录”选择，独立于上方布局种子与结构。`,
		);
		const h = findEvents(data.traces, state.scene);
		const event = r.reset
			? "复位"
			: r.bo
				? r.ready
					? "出口传输"
					: "出口背压"
				: "出口空闲";
		text(
			"detail",
			`${event}　A / B 占用 ${r.an} / ${r.bn}　入口握手 ${r.av & r.ar} / ${r.bv & r.br}　B 队头 ${r.bo ? r.bh : "—"}　B 校验状态 ${r.bc}`,
		);
		const first = (a) => (a.length ? "#" + a[0] : "无");
		text(
			"readout",
			`首处入口分歧 ${first(h.lead)}　·　出口分歧 ${first(h.output)}　·　${d3 ? "第 4 拍 B 多收一字，第 8 拍 A 追平。" : "两版首处分歧 " + first(h.diff)}`,
		);
		status();
	}
	$("bars").onclick = (e) => {
		const b = e.target.closest("[data-seed]");
		if (b) {
			state.seed = +b.dataset.seed;
			timing();
		}
	};
	$("design").onchange = (e) => {
		state.name = e.target.value;
		timing();
	};
	$("target").oninput = (e) => {
		state.mhz = +e.target.value;
		timing();
	};
	$("restore").onclick = () => {
		$("target").value = state.mhz = 50;
		timing();
	};
	$("scene").onchange = (e) => {
		state.scene = e.target.value;
		state.span = 20;
		$("kind").value = state.scene === "recovery" ? "lead" : "sink";
		seek(hits()[0] ?? 0);
	};
	$("pos").oninput = (e) => seek(+e.target.value);
	$("wave").onclick = (e) => {
		const b = $("wave").getBoundingClientRect();
		seek(cursorAt((e.clientX - b.left) / b.width, area()));
	};
	$("prev").onclick = () => seek(state.cursor - 1);
	$("next").onclick = () => seek(state.cursor + 1);
	$("kind").onchange = status;
	$("first").onclick = () =>
		seek(nextHit(hits(), state.cursor, true) ?? state.cursor);
	$("jump").onclick = () => seek(nextHit(hits(), state.cursor) ?? state.cursor);
	const zoom = (n) => {
		state.span = zone(rows().length, state.cursor, n).width;
		seek(state.cursor);
	};
	$("zoomOut").onclick = () => zoom(area().width * 1.6);
	$("zoomIn").onclick = () => zoom(area().width / 1.6);
	$("all").onclick = () => zoom(rows().length);
	function download(type, content, suffix) {
		const url = URL.createObjectURL(new Blob([content], { type }));
		const a = document.createElement("a");
		a.href = url;
		a.download = `rtl-${state.name}-${state.seed}-${state.scene}-${state.cursor}.${suffix}`;
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}
	$("svg").onclick = () =>
		download("image/svg+xml", waveSvg(data, state, true), "svg");
	$("json").onclick = () =>
		download(
			"application/json",
			JSON.stringify(snapshot(data, state), null, 2),
			"json",
		);
	timing();
	seek(state.cursor);
	return {
		capture() {
			return {
				state: { ...state, kind: $("kind").value },
				result: snapshot(data, state),
			};
		},
		restore(input) {
			const s = input?.state;
			if (
				!s ||
				![s.name, s.kind, s.scene].every((k) => typeof k === "string") ||
				!Object.hasOwn(labels, s.name) ||
				!Object.hasOwn(scenes, s.scene) ||
				!Object.hasOwn(events, s.kind) ||
				![17, 42, 73].includes(s.seed) ||
				typeof s.mhz !== "number" ||
				!Number.isInteger(s.mhz * 2) ||
				s.mhz < 40 ||
				s.mhz > 75 ||
				!Number.isInteger(s.cursor) ||
				s.cursor < 0 ||
				s.cursor >= data.traces[s.scene].length ||
				!Number.isInteger(s.span) ||
				s.span < 6 ||
				s.span > Math.max(20, data.traces[s.scene].length)
			)
				throw Error("Invalid RTL selection.");
			const next = {
				name: s.name,
				seed: s.seed,
				mhz: s.mhz,
				scene: s.scene,
				cursor: s.cursor,
				span: s.span,
				kind: s.kind,
			};
			if (
				JSON.stringify({ state: next, result: snapshot(data, next) }) !==
				JSON.stringify(input)
			)
				throw Error("RTL result does not match this capture.");
			Object.assign(state, next);
			$("design").value = next.name;
			$("target").value = next.mhz;
			$("scene").value = next.scene;
			$("kind").value = next.kind;
			timing();
			seek(state.cursor);
		},
	};
}
export function create(host) {
	return mount(host, JSON.parse(source));
}
