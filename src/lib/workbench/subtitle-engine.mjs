// Offline subtitle modules, isolated from window and the page router.
const Retime = (() => {
	function time(s) {
		const m = /^(\d+):(\d{2}):(\d{2})[,.](\d{3})$/.exec(s.trim());
		if (!m || +m[2] > 59 || +m[3] > 59) throw Error("无效时间戳");
		return +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000;
	}
	function parse(s) {
		const blocks = s
			.replace(/^\uFEFF/, "")
			.replace(/\r\n?/g, "\n")
			.trim()
			.split(/\n\s*\n/);
		return blocks.map((block) => {
			const lines = block.split("\n");
			const i = lines.findIndex((x) => x.includes("-->"));
			if (i < 0) throw Error("缺少时间轴");
			const parts = lines[i].split(/\s*-->\s*/);
			if (parts.length !== 2 || i + 1 >= lines.length) throw Error("无效字幕");
			const start = time(parts[0]);
			const end = time(parts[1]);
			if (end <= start) throw Error("字幕结束时间必须晚于开始时间");
			return { start, end, content: lines.slice(i + 1).join("\n") };
		});
	}
	function transform(cues, sourceStart, sourceEnd, targetStart, targetEnd) {
		if (
			![sourceStart, sourceEnd, targetStart, targetEnd].every(
				Number.isFinite,
			) ||
			sourceStart < 0 ||
			targetStart < 0 ||
			sourceEnd <= sourceStart ||
			targetEnd <= targetStart
		)
			throw Error("锚点必须非负且依次递增");
		const scale = (targetEnd - targetStart) / (sourceEnd - sourceStart);
		return cues.map((c) => {
			const start = targetStart + (c.start - sourceStart) * scale;
			const end = targetStart + (c.end - sourceStart) * scale;
			if (
				!Number.isFinite(start) ||
				!Number.isFinite(end) ||
				start < -1e-9 ||
				end <= start
			)
				throw Error("校正后出现负时间或无效字幕，请调整锚点");
			return { ...c, start: Math.max(0, start), end };
		});
	}
	function stamp(t) {
		if (!Number.isFinite(t) || t < 0) throw Error("无效时间");
		let ms = Math.round(t * 1000);
		let h = Math.floor(ms / 3600000);
		ms %= 3600000;
		const m = Math.floor(ms / 60000);
		ms %= 60000;
		const s = Math.floor(ms / 1000);
		ms %= 1000;
		return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
	}
	function srt(cues) {
		return cues
			.map((c, i) => {
				if (
					!Number.isFinite(c.start) ||
					!Number.isFinite(c.end) ||
					c.start < 0 ||
					c.end < 0 ||
					Math.round(c.end * 1000) <= Math.round(c.start * 1000)
				)
					throw Error(`第 ${i + 1} 条字幕在毫秒取整后时长为零或负数`);
				return `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.content}\n`;
			})
			.join("\n");
	}
	const api = { parse, transform, srt, stamp };
	return api;
})();
const Bilingual = (() => {
	// Keep the original row objects so confirmations remain attached to the
	// same pairing. Equal start times retain their original alignment order.
	function chronological(rows) {
		return rows
			.map((row, index) => ({ row, index }))
			.sort((a, b) => a.row.start - b.row.start || a.index - b.index)
			.map((x) => x.row);
	}
	function align(a, b) {
		const n = a.length;
		const m = b.length;
		if ((n + 1) * (m + 1) > 250000 || n + m > 10000)
			throw Error(
				"字幕数量过大：动态规划最多 250000 格且合计最多 10000 条，请分段处理",
			);
		for (const cues of [a, b])
			for (let i = 0; i < cues.length; i++) {
				const c = cues[i];
				if (
					!Number.isFinite(c.start) ||
					!Number.isFinite(c.end) ||
					c.start < 0 ||
					c.end <= c.start ||
					(i && c.start < cues[i - 1].start)
				)
					throw Error("字幕时间无效或未按开始时间排序");
			}
		const dp = Array.from({ length: n + 1 }, () =>
			Array(m + 1).fill(Number.POSITIVE_INFINITY),
		);
		const prev = Array.from({ length: n + 1 }, () => Array(m + 1));
		dp[0][0] = 0;
		const span = (x) => ({
			start: Math.min(...x.map((c) => c.start)),
			end: Math.max(...x.map((c) => c.end)),
		});
		for (let i = 0; i <= n; i++)
			for (let j = 0; j <= m; j++) {
				if (!Number.isFinite(dp[i][j])) continue;
				for (const [x, y] of [
					[1, 0],
					[0, 1],
					[1, 1],
					[1, 2],
					[2, 1],
				]) {
					if (i + x > n || j + y > m) continue;
					// Every cue in a merged group must overlap an opposite cue by at
					// least 10% of its own duration. A group span alone can bridge a
					// long silent gap and hide an untranslated cue.
					if (x + y > 2) {
						const left = a.slice(i, i + x);
						const right = b.slice(j, j + y);
						const supported = (c, others) =>
							others.some(
								(o) =>
									Math.max(
										0,
										Math.min(c.end, o.end) - Math.max(c.start, o.start),
									) >= Math.max(0.001, (c.end - c.start) * 0.1),
							);
						if (
							!left.every((c) => supported(c, right)) ||
							!right.every((c) => supported(c, left))
						)
							continue;
					}
					let cost = 1.15;
					let confidence = 0;
					if (x && y) {
						const p = span(a.slice(i, i + x));
						const q = span(b.slice(j, j + y));
						const overlap = Math.max(
							0,
							Math.min(p.end, q.end) - Math.max(p.start, q.start),
						);
						const union = Math.max(p.end, q.end) - Math.min(p.start, q.start);
						const gap = Math.max(
							0,
							Math.max(p.start, q.start) - Math.min(p.end, q.end),
						);
						confidence = overlap / union;
						cost = 1 - confidence + Math.min(gap, 4) * 0.6 + 0.12 * (x + y - 2);
					}
					if (dp[i][j] + cost < dp[i + x][j + y]) {
						dp[i + x][j + y] = dp[i][j] + cost;
						prev[i + x][j + y] = { i, j, x, y, confidence };
					}
				}
			}
		const out = [];
		let i = n;
		let j = m;
		while (i || j) {
			const p = prev[i][j];
			if (!p) throw Error("无法对齐");
			const left = a.slice(p.i, i);
			const right = b.slice(p.j, j);
			const all = [...left, ...right];
			out.push({
				left,
				right,
				start: Math.min(...all.map((c) => c.start)),
				end: Math.max(...all.map((c) => c.end)),
				confidence: p.confidence,
				confirmed: false,
			});
			i = p.i;
			j = p.j;
		}
		return chronological(out.reverse());
	}
	function exportCues(rows) {
		return chronological(rows).map((r, i) => {
			if (r.left.length && r.right.length && r.confidence < 0.5 && !r.confirmed)
				throw Error(`第 ${i + 1} 组低置信配对尚未确认`);
			return {
				start: r.start,
				end: r.end,
				content: [
					r.left.map((c) => c.content).join(" "),
					r.right.map((c) => c.content).join(" "),
				]
					.filter(Boolean)
					.join("\n"),
			};
		});
	}
	const api = { align, exportCues, chronological };
	return api;
})();
const CaptionDelivery = (() => {
	const retime = Retime;
	const plain = (s) => s.replace(/<[^>]*>/g, "");
	function measures(s) {
		const text = plain(s);
		return {
			zh: (text.match(/\p{Script=Han}/gu) || []).length,
			en: (text.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g) || []).length,
			lines: text.split("\n").length,
		};
	}
	function check(cues, opts = {}) {
		const { zhCps = 5, enWpm = 180, minGap = 0.1, maxLines = 2 } = opts;
		if (
			![zhCps, enWpm, minGap, maxLines].every(Number.isFinite) ||
			zhCps <= 0 ||
			enWpm <= 0 ||
			minGap < 0 ||
			maxLines < 1
		)
			throw Error("检查参数无效");
		return cues.map((c, i) => {
			if (
				!Number.isFinite(c.start) ||
				!Number.isFinite(c.end) ||
				c.start < 0 ||
				c.end <= c.start ||
				(i && c.start < cues[i - 1].start)
			)
				throw Error(`第 ${i + 1} 条时间无效或未排序`);
			const x = measures(c.content);
			const durMs = Math.round(c.end * 1000) - Math.round(c.start * 1000);
			const warnings = [];
			if (durMs <= 0) throw Error(`第 ${i + 1} 条量化后时长无效`);
			if (durMs < Math.ceil((x.zh / zhCps) * 1000)) warnings.push("中文语速");
			if (durMs < Math.ceil(((x.en * 60) / enWpm) * 1000))
				warnings.push("英语语速");
			if (x.lines > maxLines) warnings.push("行数");
			if (
				i &&
				Math.round(c.start * 1000) - Math.round(cues[i - 1].end * 1000) <
					Math.ceil(minGap * 1000)
			)
				warnings.push("间隙过短或重叠");
			return { index: i + 1, ...x, warnings };
		});
	}
	function optimize(cues, opts = {}) {
		check(cues, opts);
		if (!cues.length) return [];
		const zhCps = opts.zhCps ?? 5;
		const enWpm = opts.enWpm ?? 180;
		const gap = Math.ceil((opts.minGap ?? 0.1) * 1000);
		const start = Math.round(cues[0].start * 1000);
		const end = Math.round(cues.at(-1).end * 1000);
		const durations = cues.map((c) => {
			const m = measures(c.content);
			return Math.max(
				1,
				Math.ceil(Math.max(m.zh / zhCps, (m.en * 60) / enWpm) * 1000),
			);
		});
		const needed =
			durations.reduce((a, b) => a + b, 0) + gap * (cues.length - 1);
		if (needed > end - start) throw Error("固定首尾锚点内无满足语速和间隙的解");
		let remaining = end - start - needed;
		const result = [];
		let t = start;
		for (let i = 0; i < cues.length; i++) {
			const extra =
				i === cues.length - 1
					? remaining
					: Math.min(
							remaining,
							Math.max(
								0,
								Math.round((cues[i].end - cues[i].start) * 1000) - durations[i],
							),
						);
			remaining -= extra;
			result.push({
				...cues[i],
				start: t / 1000,
				end: (t + durations[i] + extra) / 1000,
			});
			t += durations[i] + extra + gap;
		}
		return result;
	}
	function parse(text) {
		const s = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
		if (/^WEBVTT(?:\s|$)/.test(s)) {
			const body = s.replace(/^WEBVTT[^\n]*\n/, "").trim();
			if (!body) return [];
			if (/^(NOTE|STYLE|REGION)(?:\s|$)/m.test(body))
				throw Error("暂不支持 VTT 元数据块");
			return retime.parse(
				body.replace(
					/^(\d+:\d{2}:\d{2})\.(\d{3})(\s*-->\s*)(\d+:\d{2}:\d{2})\.(\d{3})$/gm,
					"$1,$2$3$4,$5",
				),
			);
		}
		return retime.parse(s);
	}
	function render(cues, format) {
		const s = retime.srt(cues);
		if (format === "srt") return s;
		if (format === "vtt")
			return (
				"WEBVTT\n\n" +
				s.replace(
					/^(\d+:\d{2}:\d{2}),(\d{3})(\s*-->\s*)(\d+:\d{2}:\d{2}),(\d{3})$/gm,
					"$1.$2$3$4.$5",
				)
			);
		throw Error("不支持格式");
	}
	const api = { check, optimize, parse, render, measures };
	return api;
})();
const SubtitleKit = (() => {
	const r = Retime;
	const b = Bilingual;
	const d = CaptionDelivery;
	const api = {
		parse: d.parse,
		calibrate: (c, anchors) => r.transform(c, ...anchors),
		align: b.align,
		check: (rows, opts) => d.check(b.exportCues(rows), opts),
		export: (rows, format, opts = {}) => {
			const c = b.exportCues(rows);
			return d.render(opts.optimize ? d.optimize(c, opts) : c, format);
		},
	};
	return api;
})();
export default SubtitleKit;
