import fixtures from "./adc-fixture.txt?raw";

const kit = {};
("use strict");
kit.ADCKit = (() => {
	const limit = 2097152;
	const check = (ok, msg) => {
		if (!ok) throw new Error(msg);
	};
	const number = (x) => Number.isFinite(x) && Math.abs(x) <= 1e12;
	const exact = (r, names) =>
		r &&
		typeof r === "object" &&
		Object.keys(r).length === names.length &&
		names.every((k) => Object.hasOwn(r, k));
	const rnd = (x, p = 6) => +x.toFixed(p);
	const fold = (hz, fs) => {
		const m = hz % fs;
		return Math.min(m, fs - m);
	};
	function validate(r) {
		check(
			exact(r, ["schema", "evidence", "bits", "fs_hz", "tone_hz", "codes"]) &&
				r.schema === "adc-codes/1" &&
				r.evidence === "synthetic",
			"Expected synthetic adc-codes/1",
		);
		const { bits, fs_hz: fs, tone_hz: t, codes } = r;
		check(
			Number.isInteger(bits) && bits >= 2 && bits <= 24,
			"Expected 2–24 bits",
		);
		check(
			number(fs) &&
				fs >= 1 &&
				fs <= 1e9 &&
				number(t) &&
				t > 0 &&
				t <= 1000 * fs,
			"Invalid frequency",
		);
		check(
			Array.isArray(codes) &&
				codes.length >= 128 &&
				codes.length <= 16384 &&
				!(codes.length & (codes.length - 1)),
			"Use 128–16384 samples in a power of two",
		);
		check(
			codes.every((c) => Number.isInteger(c) && c >= 0 && c < 2 ** bits),
			"Unsigned integer codes only",
		);
		return r;
	}
	function amplitudes(x, coherent) {
		const n = x.length;
		const im = new Float64Array(n);
		let scale = 0;
		for (let i = 0; i < n; i++) {
			const w = coherent ? 1 : 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
			scale += w;
			x[i] *= w;
		}
		for (let i = 1, j = 0; i < n; i++) {
			let m = n >> 1;
			while (j & m) {
				j ^= m;
				m >>= 1;
			}
			j ^= m;
			if (i < j) [x[i], x[j]] = [x[j], x[i]];
		}
		for (let m = 2; m <= n; m *= 2) {
			for (let k = 0; k < m / 2; k++) {
				const a = (2 * Math.PI * k) / m;
				const c = Math.cos(a);
				const s = -Math.sin(a);
				for (let i = k; i < n; i += m) {
					const j = i + m / 2;
					const u = x[j] * c - im[j] * s;
					const v = x[j] * s + im[j] * c;
					x[j] = x[i] - u;
					im[j] = im[i] - v;
					x[i] += u;
					im[i] += v;
				}
			}
		}
		return x
			.slice(0, n / 2 + 1)
			.map(
				(v, i) =>
					(Math.hypot(v, im[i]) / scale) * (i === 0 || i === n / 2 ? 1 : 2),
			);
	}
	const ratio = (p, q) =>
		p > 1e-18 && q > 1e-18 ? rnd(10 * Math.log10(p / q)) : null;
	const sum = (a) => a.reduce((s, v) => s + v, 0);
	function analyze(record) {
		const { codes, bits, fs_hz: fs, tone_hz: t } = validate(record);
		const n = codes.length;
		const half = 2 ** (bits - 1);
		const mean = sum(codes) / n;
		const bin_hz = fs / n;
		const folded_hz = fold(t, fs);
		const cycles = folded_hz / bin_hz;
		const k = Math.round(cycles);
		const coherent = Math.abs(cycles - k) <= 1e-8;
		const amp = amplitudes(
			codes.map((v) => (v - mean) / half),
			coherent,
		);
		const p = amp.map((a, i) => (a * a) / (i === 0 || i === n / 2 ? 1 : 2));
		let peak = 1;
		for (let i = 2; i < p.length; i++) if (p[i] > p[peak]) peak = i;
		const rails = codes.filter((c) => c === 0 || c === 2 * half - 1).length;
		const harmonics_hz = [2, 3, 4, 5].map((h) => fold(t * h, fs));
		const bins = harmonics_hz.map((h) => Math.round(h / bin_hz));
		const warnings = [];
		if (t > fs / 2) warnings.push("alias");
		if (rails) warnings.push("rail_contact");
		if (!coherent) warnings.push("off_grid");
		if (k === 0 || k === n / 2) warnings.push("dc_or_nyquist");
		if (p[peak] <= 1e-18) warnings.push("no_ac");
		else if (coherent && p[k] < p[peak] * (1 - 1e-10))
			warnings.push("tone_mismatch");
		const metrics = {
			snr_db: null,
			sinad_db: null,
			thd_dbc: null,
			sfdr_dbc: null,
			enob_bits: null,
		};
		if (
			!warnings.some((w) =>
				["off_grid", "dc_or_nyquist", "no_ac", "tone_mismatch"].includes(w),
			)
		) {
			const signal = p[k];
			const rest = p.filter((_, i) => i && i !== k);
			metrics.sinad_db = ratio(signal, sum(rest));
			metrics.sfdr_dbc = ratio(signal, Math.max(...rest));
			if (metrics.sinad_db !== null && !rails)
				metrics.enob_bits = rnd((metrics.sinad_db - 1.76) / 6.02);
			if (new Set([0, k, n / 2, ...bins]).size !== 7)
				warnings.push("harmonic_collision");
			else {
				metrics.thd_dbc = ratio(sum(bins.map((i) => p[i])), signal);
				metrics.snr_db = ratio(
					signal,
					sum(p.filter((_, i) => ![0, k, ...bins].includes(i))),
				);
			}
		}
		return {
			n,
			bin_hz,
			folded_hz,
			cycles,
			peak_bin: p[peak] > 1e-18 ? peak : null,
			dc_codes: mean - half,
			rails,
			window: coherent ? "rectangular" : "periodic_hann",
			harmonics_hz,
			warnings,
			metrics,
			dbfs: amp.map((a) => rnd(20 * Math.log10(Math.max(a, 1e-9)), 5)),
		};
	}
	const report = (record) => ({
		schema: "adc-report/1",
		record: structuredClone(record),
		analysis: analyze(record),
	});
	function equal(x, y) {
		if (number(x) && number(y)) return Math.abs(x - y) <= 0.00002;
		if (Array.isArray(x))
			return (
				Array.isArray(y) &&
				x.length === y.length &&
				x.every((v, i) => equal(v, y[i]))
			);
		if (x && typeof x === "object")
			return (
				exact(y, Object.keys(x)) &&
				Object.keys(x).every((k) => equal(x[k], y[k]))
			);
		return x === y;
	}
	function parse(text) {
		check(
			typeof text === "string" &&
				new TextEncoder().encode(text).length <= limit,
			"Use UTF-8 files under 2 MiB",
		);
		const s = text.trim();
		if (s.startsWith("{")) {
			let obj;
			try {
				obj = JSON.parse(s);
			} catch {
				throw new Error("Invalid JSON");
			}
			if (obj.schema === "adc-report/1") {
				check(equal(report(obj.record), obj), "Report failed recalculation");
				return obj.record;
			}
			return validate(obj);
		}
		const [head, ...rows] = s.split(/\r?\n/);
		check(
			head === "bits,fs_hz,tone_hz,code" &&
				rows.length >= 128 &&
				rows.length <= 16384,
			"Expected bits,fs_hz,tone_hz,code CSV",
		);
		const meta = rows[0].split(",").slice(0, 3);
		check(
			/^\d+$/.test(meta[0]) &&
				meta.every((x) => /^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(x)),
			"Invalid CSV metadata",
		);
		const codes = rows.map((r) => {
			const fields = r.split(",");
			check(
				fields.length === 4 &&
					meta.every((x, i) => fields[i] === x) &&
					/^\d+$/.test(fields[3]),
				"CSV metadata changed or invalid code",
			);
			return +fields[3];
		});
		return validate({
			schema: "adc-codes/1",
			evidence: "synthetic",
			bits: +meta[0],
			fs_hz: +meta[1],
			tone_hz: +meta[2],
			codes,
		});
	}
	function codeCSV(record) {
		const { bits, fs_hz, tone_hz, codes } = validate(record);
		return (
			"bits,fs_hz,tone_hz,code\n" +
			codes.map((c) => [bits, fs_hz, tone_hz, c].join(",")).join("\n") +
			"\n"
		);
	}
	function spectrumCSV(record) {
		const a = analyze(record);
		return (
			"bin,hz,peak_dbfs\n" +
			a.dbfs.map((v, i) => [i, i * a.bin_hz, v].join(",")).join("\n") +
			"\n"
		);
	}
	return {
		validate,
		parse,
		analyze,
		report,
		codeCSV,
		spectrumCSV,
		fold,
		limit,
	};
})();

kit.ADCExamples = JSON.parse(fixtures);
export function mount(host) {
	const root = host.attachShadow({ mode: "open" });
	root.innerHTML =
		'<style>:host{--ink:#112e40;--teal:#006660;--line:#c8d9dd;--muted:#405b68;--mono:Consolas,ui-monospace,monospace;background:#f5f8f8;color:var(--ink);font:16px/1.55 "Segoe UI",system-ui,sans-serif;font-variant-numeric:tabular-nums}\n*{box-sizing:border-box}\nbody,h1,h2,h3,p{margin:0}\n.wrap{width:min(1150px,94%);margin:auto}\n.flex,nav,.buttons,.cursor{display:flex;align-items:center;flex-wrap:wrap;gap:10px}\n.flex{justify-content:space-between}\nheader{background:var(--ink);color:white;padding:18px 0;font-weight:650}\nheader small{font:.84rem var(--mono);color:#a8e4dc;letter-spacing:.04em}\nh1,h2,h3{letter-spacing:-.04em;line-height:1.15}\nh1{font-size:clamp(2rem,4vw,3.35rem)}\nh2{font-size:1.28rem}\nh3{font-size:1rem;margin:18px 0 8px}\np,footer{margin:9px 0;color:var(--muted)}\n.lead{margin:24px 0 14px}\nbutton,.file{font:600 .95rem "Segoe UI",system-ui,sans-serif;background:white;border-radius:6px;color:var(--teal);border:1px solid #91b3b5;min-height:43px;padding:9px 15px;cursor:pointer}\nbutton[aria-pressed=true],.file,#report{background:var(--teal);color:white;border-color:var(--teal)}\n.file{position:relative;display:inline-flex;align-items:center;overflow:hidden}\n.file input{position:absolute;inset:0;width:100%;cursor:pointer;opacity:0}\nbutton:hover,.file:hover{box-shadow:0 0 0 2px var(--teal)}\n:focus-visible,.file:focus-within{outline:3px solid #cc5628;outline-offset:3px}\n#status{font-weight:600;margin:14px 0}\n#summary{display:grid;grid-template-columns:repeat(5,1fr);gap:14px;background:var(--ink);color:#d1e8e9;border-radius:9px;padding:18px}\n#summary div{padding-left:14px;border-left:1px solid #527583;font:.9rem var(--mono)}\nstrong{display:block;margin-top:6px;color:white;font:600 clamp(1.3rem,2.6vw,1.85rem) var(--mono);letter-spacing:-.04em}\nstrong small{font-size:.86rem;letter-spacing:0}\n.grid{display:grid;grid-template-columns:minmax(0,2fr) minmax(285px,1fr);gap:16px;margin:16px 0}\nsection,aside,details{background:white;border:1px solid var(--line);border-radius:10px;padding:20px;min-width:0}\naside{background:#edf4f4}\naside p,#description{font-size:.94rem}\nsvg{display:block;width:100%}\n#plot{overflow:auto}\n#plot svg{min-width:465px;cursor:crosshair}\nsvg text{fill:var(--muted);font:14px var(--mono)}\n.line{stroke:#d9e4e7}\n.lines,.wave{stroke:var(--teal);stroke-width:1.1;fill:none}\n.wave{stroke-width:2.2}\n.guide{stroke:#ae401a;stroke-width:1.5;stroke-dasharray:4 4}\n.harmonic{fill:#ae401a}\n.signal{fill:#097f75}\n.cursor{font-size:.9rem}\n#bin{flex:1;accent-color:var(--teal)}\noutput{display:block;margin:10px 0 16px;background:#e4f3ee;color:#12524e;padding:10px;font:600 .95rem var(--mono)}\n.tone{min-height:32px;padding:5px 9px}\n.warning{padding:10px;border-left:3px solid #ae401a;background:#fff0dc;color:#773b13}\ntable{border-collapse:collapse;width:100%;font:.9rem var(--mono)}\ntd,th{padding:7px 3px;text-align:right;border-bottom:1px solid var(--line);overflow-wrap:anywhere}\ntd:first-child,th:first-child{text-align:left}\na,summary{color:var(--teal);font-weight:600}\nsummary{cursor:pointer}\ndetails{margin:12px 0;padding:14px 18px;overflow-wrap:anywhere}\n.downloads{margin:20px 0}\nfooter{margin:28px 0;font-size:.9rem}\n@container(max-width:850px){.grid{grid-template-columns:minmax(0,1fr)}#summary{grid-template-columns:repeat(3,1fr)}}\n@container(max-width:560px){\n #summary{grid-template-columns:repeat(2,1fr);padding:12px}\n nav{display:grid;grid-template-columns:1fr 1fr}\n section,aside,details{padding:14px}\n button{padding:8px;font-size:.86rem}\n table{font-size:.79rem}\n .lead{margin-top:16px}\n}\n\n:host{display:block;container-type:inline-size;color-scheme:light;overflow-wrap:anywhere}\n.wrap,main,section,aside,.panel,.line,.grid,.lower,.tools,.flex,.buttons,.chart,.plot{min-width:0;max-width:100%}\n.wrap{padding-inline:10px}button,select,input{max-width:100%}\n#plot,.overflow,#plots,.scope,#map,.kit,#list,#inspect{max-width:100%;overflow:auto}\n@container (max-width:780px){.grid,.lower{display:block}.right{margin-left:0}header .wrap{height:auto}.hero,.line,.flex,.buttons{flex-wrap:wrap}#metrics,#summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}h1{font-size:1.45rem}.plot{min-width:580px}}\n</style>\n  <header><div class="wrap flex">EE Portfolio / ADC lab <small>OFFLINE · SYNTHETIC ONLY</small></div></header>\n  <main class="wrap">\n    <div class="flex lead"><div><h1>ADC spectrum lab</h1><p>Follow a sampled tone from integer codes to its folded harmonics.</p></div>\n      <label class="file">Import CSV or JSON<input type="file" id="file" accept=".json,.csv"></label>\n    </div>\n    <nav id="cases" aria-label="Synthetic examples">\n      <button id="clean">Quantized sine</button><button id="distortion">Harmonic distortion</button>\n      <button id="alias">Above Nyquist</button><button id="offgrid">Off grid</button>\n    </nav>\n    <p role="status" id="status">Enable JavaScript and keep the local kit files together.</p>\n    <div id="summary"></div>\n    <div class="grid">\n      <section>\n        <div class="flex"><h2>One-sided spectrum</h2><button id="zoom">Zoom to tone</button></div>\n        <p id="description"></p>\n        <div id="plot"></div>\n        <label class="cursor">Inspect bin <input id="bin" type="range" min="0" step="1"></label>\n        <output id="readout"></output>\n        <h3>Time domain · first 64 codes</h3><div id="wave"></div>\n      </section>\n      <aside>\n        <h2>Tone map</h2><div id="map"></div>\n        <div id="notes"></div>\n      </aside>\n    </div>\n    <div class="flex downloads"><b>Export locally</b><div class="buttons">\n      <button id="codes">Codes CSV ↓</button><button id="spectrum">Spectrum CSV ↓</button>\n      <button id="report">Replay JSON ↓</button></div></div>\n    <details><summary>Where the DC offset comes from</summary><div id="reference"></div></details>\n    <details><summary>Methods, import format and limits</summary>\n      <p>Import a synthetic unsigned record with 128–16,384 uniformly spaced samples in a power of two. Use the header <code>bits,fs_hz,tone_hz,code</code> and repeat the metadata on every row. Try the Codes CSV export. Report JSON is checked by recalculating every bin.</p>\n      <p>The FFT removes the sample mean. Coherent records use a rectangular window. Off-grid records use a periodic Hann window with amplitude corrected by the sum of its weights. Levels are peak dBFS referenced to half the code range and floored at −180 dBFS for display.</p>\n      <p>H2–H5 are folded into the first Nyquist zone. SNR excludes these bins. SINAD includes all nonfundamental AC power. ENOB = (SINAD − 1.76) / 6.02, without amplitude correction. Estimates depend on input level and record length. No converter performance was measured.</p>\n    </details>\n    \n  </main>\n';
	("use strict");
	(() => {
		const K = kit.ADCKit;
		const { cases, bias } = kit.ADCExamples;
		const $ = (id) => root.getElementById(id);
		const fmt = (n, d = 2) => (n === null ? "—" : n.toFixed(d));
		let record;
		let a;
		let zoom = false;
		let serial = 0;
		const say = (t) => {
			$("status").textContent = t;
		};
		const comments = {
			clean: "A single 90% full-scale cosine with deterministic quantization.",
			distortion:
				"The same cosine with second and third harmonics added before quantization.",
			alias:
				"The 60,000 Hz and 5,536 Hz examples produce identical codes. Frequency alone cannot identify the original tone.",
			offgrid:
				"The tone is 0.375 bin above the nearest line. Inspect the broadened main lobe.",
			local: "Recalculated from your local synthetic input.",
		};
		const warnings = {
			alias:
				"The declared input exceeds Nyquist. The folded frequency is consistent with multiple source tones.",
			rail_contact:
				"At least one sample reaches a rail. Inspect possible clipping. ENOB is withheld.",
			off_grid:
				"Leakage spreads power across bins. Single-bin distortion, SNR, SINAD, SFDR and ENOB are withheld.",
			harmonic_collision:
				"Harmonics overlap each other, DC, Nyquist or the fundamental. SNR and THD are unresolved.",
			no_ac: "No AC tone was detected.",
			dc_or_nyquist: "The predicted tone is at or too close to DC or Nyquist.",
			tone_mismatch:
				"The expected coherent tone is weaker than another AC line. Check the metadata.",
		};
		const table = (headers, rows) =>
			"<table><thead><tr>" +
			headers.map((t) => "<th>" + t + "</th>").join("") +
			"</tr></thead><tbody>" +
			rows
				.map(
					(row) =>
						"<tr>" + row.map((v) => "<td>" + v + "</td>").join("") + "</tr>",
				)
				.join("") +
			"</tbody></table>";
		function draw() {
			const k = +$("bin").value;
			const end = a.n / 2;
			const center = Math.round(a.cycles);
			const lo = zoom ? Math.max(0, center - 12) : 0;
			const hi = zoom ? Math.min(end, center + 12) : end;
			const x = (i) => 52 + (564 * (i - lo)) / (hi - lo);
			const y = (v) => 30 + ((6 - v) * 242) / 186;
			let paths = "";
			let labels = "";
			for (const db of [0, -30, -60, -90, -120, -150, -180]) {
				labels += `<path class="line" d="M52 ${y(db)}H616"/><text x="44" y="${y(db) + 4}" text-anchor="end">${db}</text>`;
			}
			for (let i = 0; i <= 4; i++) {
				const bin = Math.round(lo + ((hi - lo) * i) / 4);
				labels += `<text x="${x(bin)}" y="295" text-anchor="middle">${bin}</text>`;
			}
			for (let i = lo; i <= hi; i++)
				paths += `M${x(i).toFixed(2)} 272V${y(a.dbfs[i]).toFixed(2)}`;
			const tones = [a.folded_hz, ...a.harmonics_hz]
				.map((hz, i) => {
					const b = Math.round(hz / a.bin_hz);
					if (b < lo || b > hi) return "";
					return `<circle cx="${x(b)}" cy="${y(a.dbfs[b])}" r="4" class="${i ? "harmonic" : "signal"}"><title>${i ? "H" + (i + 1) : "Tone"} · bin ${b}</title></circle>`;
				})
				.join("");
			$("plot").innerHTML =
				`<svg viewBox="0 0 650 310" role="img" aria-label="Spectrum in dBFS by bin. Use the slider to inspect each bin.">
      ${labels}<path class="lines" d="${paths}"/>${tones}
      <path class="guide" d="M${x(k)} 22V272"/></svg>`;
			$("plot").querySelector("svg").onclick = (e) => {
				const rect = e.currentTarget.getBoundingClientRect();
				$("bin").value = Math.round(
					lo +
						((((e.clientX - rect.left) * 650) / rect.width - 52) * (hi - lo)) /
							564,
				);
				draw();
			};
			$("readout").textContent =
				`Bin ${k} / ${end} · ${fmt(k * a.bin_hz, 4)} Hz · ${fmt(a.dbfs[k], 4)} dBFS`;
		}
		function range() {
			const center = Math.round(a.cycles);
			$("bin").min = zoom ? Math.max(0, center - 12) : 0;
			$("bin").max = zoom ? Math.min(a.n / 2, center + 12) : a.n / 2;
			$("bin").value = center;
			$("zoom").textContent = zoom ? "Full spectrum" : "Zoom to tone";
			draw();
		}
		function show(r, name) {
			const result = K.analyze(r);
			record = r;
			a = result;
			zoom = false;
			for (const id of Object.keys(cases))
				$(id).setAttribute("aria-pressed", String(id === name));
			say(comments[name]);
			$("summary").innerHTML = [
				["SNR", "snr_db", "dB"],
				["SINAD", "sinad_db", "dB"],
				["THD", "thd_dbc", "dBc"],
				["SFDR", "sfdr_dbc", "dBc"],
				["ENOB", "enob_bits", "bits"],
			]
				.map(
					([label, key, unit]) =>
						`<div>${label}<strong>${fmt(a.metrics[key])} <small>${unit}</small></strong></div>`,
				)
				.join("");
			$("description").textContent =
				`${r.bits}-bit · ${a.n} samples · ${r.fs_hz} Hz · ${fmt(a.bin_hz, 4)} Hz/bin · ${a.window === "rectangular" ? "Rectangular" : "Periodic Hann"}`;
			$("wave").innerHTML =
				`<svg viewBox="0 0 640 96" role="img" aria-label="First 64 codes scaled to the full unsigned range">
      <path class="line" d="M5 48H635"/><polyline class="wave" points="${r.codes
				.slice(0, 64)
				.map((v, i) =>
					[5 + 10 * i, 91 - (86 * v) / (2 ** r.bits - 1)].join(","),
				)
				.join(" ")}"/></svg>`;
			$("map").innerHTML =
				`<p>Declared input <b>${r.tone_hz} Hz</b><br>Nyquist <b>${r.fs_hz / 2} Hz</b><br>Folded cycles <b>${fmt(a.cycles, 5)}</b></p>` +
				table(
					["Order", "Folded Hz", "Bin"],
					[a.folded_hz, ...a.harmonics_hz].map((hz, i) => [
						`<button class="tone" data-bin="${Math.round(hz / a.bin_hz)}">${i ? "H" + (i + 1) : "Tone"}</button>`,
						fmt(hz),
						fmt(hz / a.bin_hz, 3),
					]),
				) +
				`<p>DC from midscale · ${fmt(a.dc_codes, 4)} LSB<br>Rail hits · ${a.rails}</p>`;
			$("notes").innerHTML =
				a.warnings
					.map((k) => `<p class="warning">${warnings[k]}</p>`)
					.join("") ||
				"<p>Coherent record. Each distinct harmonic uses one folded bin.</p>";
			range();
		}
		function save(name, text, type) {
			const url = URL.createObjectURL(new Blob([text], { type }));
			const link = document.createElement("a");
			link.href = url;
			link.download = name;
			link.click();
			setTimeout(() => URL.revokeObjectURL(url), 1500);
		}
		$("report").onclick = () =>
			save(
				"adc-replay.json",
				JSON.stringify(K.report(record)) + "\n",
				"application/json",
			);
		$("codes").onclick = () =>
			save("adc-codes.csv", K.codeCSV(record), "text/csv");
		$("spectrum").onclick = () =>
			save("adc-spectrum.csv", K.spectrumCSV(record), "text/csv");
		$("file").onchange = async (e) => {
			const f = e.target.files[0];
			const ticket = ++serial;
			e.target.value = "";
			if (!f) return;
			try {
				if (f.size > K.limit) throw new Error("Use files up to 2 MiB.");
				const s = await f.text();
				if (ticket === serial) show(K.parse(s), "local");
			} catch (err) {
				if (ticket === serial)
					say(
						"Rejected · " +
							(err.name === "Error" ? err.message : "Check file format.") +
							" · Previous record retained.",
					);
			}
		};
		$("bin").oninput = draw;
		$("zoom").onclick = () => {
			zoom = !zoom;
			range();
		};
		$("map").onclick = (e) => {
			if (e.target.dataset.bin === undefined) return;
			zoom = false;
			range();
			$("bin").value = e.target.dataset.bin;
			draw();
		};
		for (const id of Object.keys(cases))
			$(id).onclick = () => {
				serial++;
				show(cases[id], id);
			};
		const c = bias.calibration;
		$("reference").innerHTML =
			"<p>The original ADC exercise contains 60 synthetic pairs at different loads. It supplies a DC example only. The demos inject the A-1 offset into a new 10 V span at 12 bits, rounded to five codes. These independent waveforms are generated locally.</p>" +
			table(
				["Group", "Mean mV", "Pearson r", "Flags"],
				Object.entries(bias.groups).map(([id, g]) => [
					id,
					fmt(g.bias, 4),
					fmt(g.r, 6),
					g.flags + " / 3",
				]),
			) +
			`<p>Loads are flagged above 5 mV absolute mean error. Independent holdout · ${fmt(c.before, 4)} → ${fmt(c.after, 4)} mV. The calibration fit is separate from both experiments.</p>`;
		show(cases.distortion, "distortion");
	})();

	return () => root.replaceChildren();
}
