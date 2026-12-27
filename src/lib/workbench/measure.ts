export type Point = [number, number];
export type Series = { name: string; points: Point[] };
export const precise = (n: number): string => String(Number(n.toPrecision(6)));

function spoken(value: string): string {
	const digit = (v: string) => "零一二三四五六七八九".indexOf(v);
	const parts = value.replaceAll("两", "二").split("点");
	const [whole, fraction] = parts;
	if (
		!whole ||
		parts.length > 2 ||
		(parts.length === 2 && !/^[零一二三四五六七八九]+$/.test(fraction))
	)
		return "";
	let n = digit(whole);
	if (whole.length !== 1 || n < 0) {
		const match =
			/^(?:([一二三四五六七八九])千)?(?:([一二三四五六七八九])百)?(?:(零)?([一二三四五六七八九])?十)?(?:(零)?([一二三四五六七八九]))?$/.exec(
				whole,
			);
		if (!match) return "";
		const [, q, b, z, t, z2, u] = match;
		const tens = whole.includes("十");
		if (
			(!q && !b && !tens) ||
			(tens && !t && (q || b)) ||
			(z && !q && !b) ||
			(u && !tens && (q || b) && !z2) ||
			(z2 && (tens || (!q && !b))) ||
			(q && !b && tens && !z)
		)
			return "";
		n =
			(q ? digit(q) * 1000 : 0) +
			(b ? digit(b) * 100 : 0) +
			(tens ? (t ? digit(t) : 1) * 10 : 0) +
			(u ? digit(u) : 0);
	}
	return String(n) + (fraction ? "." + [...fraction].map(digit).join("") : "");
}

// Decimal string shifts keep trailing precision from the meter display.
function shift(s: string, by: number): string {
	// Decimal multiplication keeps the operands' combined scale, even for 1000.
	const [whole, fraction = ""] = s.replace(/^[+-]/, "").split(".");
	const sign = s.startsWith("-") ? "-" : "";
	let digits = (whole + fraction).replace(/^0+/, "") || "0";
	if (by === 3 && digits !== "0") digits += "000";
	let scale = fraction.length + (by === -3 ? 3 : 0);
	// Match the reference Decimal context: 28 significant digits, ties to even.
	if (digits.length > 28) {
		const tail = digits.slice(28);
		const head = digits.slice(0, 28);
		const round =
			tail[0] > "5" ||
			(tail[0] === "5" &&
				(/[1-9]/.test(tail.slice(1)) || Number(head[27]) % 2 === 1));
		scale -= tail.length;
		digits = String(BigInt(head) + (round ? 1n : 0n));
		if (digits.length > 28) {
			digits = digits.slice(0, 28);
			scale--;
		}
	}
	if (scale <= 0) return sign + digits + "0".repeat(-scale);
	digits = digits.padStart(scale + 1, "0");
	return sign + digits.slice(0, -scale) + "." + digits.slice(-scale);
}

export function reading(raw: string) {
	const text = raw.trim();
	const review = (reason: string, status = "review") => ({
		raw,
		status,
		quantity: status === "review" ? null : "unknown",
		value: null,
		unit: null,
		reason,
	});
	if (!text) return review("Empty reading");
	if (/^(?:OL|O\.L\.?|开路|断路|无穷大)$/i.test(text))
		return review("Check range / open circuit", "open_or_overrange");
	let clean = text
		.replace(/^(?:读数|显示|大约|约|是)\s*[:：]?\s*/, "")
		.replace(/\s*(?:左右|上下)\s*$/, "");
	const words =
		/^([零一二两三四五六七八九十百千点]+?)\s*(千欧姆|千欧|欧姆|欧|毫伏特|毫伏|伏特|伏|[kK]Ω|Ω|mV|V|v)$/.exec(
			clean,
		);
	if (words) clean = spoken(words[1]) + words[2];
	const m = /^([+-]?\d+(?:\.\d+)?)\s*(.+?)$/.exec(clean);
	if (!m) return review("Confirm decimal and unit");
	const [, num, u] = m;
	const kilo = /^(?:[kK][Ω欧]|千欧姆?|[kK][oO][hH][mM])$/.test(u);
	const milli = /^(?:mV|毫伏特?)$/.test(u);
	const ohms = kilo || /^(?:Ω|欧姆?|[oO][hH][mM])$/.test(u);
	if (!ohms && !milli && !/^(?:V|v|伏特?)$/.test(u))
		return review("Check unit or range");
	return {
		raw,
		status: "ok",
		quantity: ohms ? "resistance" : "voltage",
		value: shift(num, kilo ? 3 : milli ? -3 : 0),
		unit: ohms ? "Ω" : "V",
		reason: "",
	};
}

export function csvRows(text: string): string[][] {
	const rows = text
		.replace(/^\uFEFF/, "")
		.trimEnd()
		.split(/\r?\n/);
	if (rows.length > 10001) throw Error("Use up to 10,000 samples per file.");
	const separator = rows[0].includes("\t")
		? "\t"
		: rows[0].includes(";")
			? ";"
			: ",";
	return rows.map((line, i) => {
		const values: string[] = [];
		let field = "";
		let quoted = false;
		let closed = false;
		for (let j = 0; j < line.length; j++) {
			const c = line[j];
			if (quoted) {
				if (c !== '"') field += c;
				else if (line[j + 1] === '"') {
					field += c;
					j++;
				} else {
					quoted = false;
					closed = true;
				}
			} else if (c === separator) {
				values.push(field);
				field = "";
				closed = false;
			} else if (c === '"' && !field && !closed) quoted = true;
			else if (closed || c === '"')
				throw Error("Unexpected CSV quote on line " + (i + 1));
			else field += c;
		}
		if (quoted) throw Error("Unclosed CSV quote on line " + (i + 1));
		values.push(field);
		return values;
	});
}

export function readings(text: string): string[] {
	if (!text.trim()) throw Error("Enter at least one reading.");
	const lines = text
		.replace(/^\uFEFF/, "")
		.replace(/\r?\n$/, "")
		.split(/\r?\n/);
	if (lines.length > 2001) throw Error("Use up to 2,000 readings.");
	if (!/(^|[,;\t])\s*"?reading"?\s*($|[,;\t])/.test(lines[0])) return lines;
	const [header, ...rows] = csvRows(text);
	const keys = header.map((h) => h.trim());
	if (
		!rows.length ||
		new Set(keys).size !== keys.length ||
		rows.some((r) => r.length !== keys.length)
	)
		throw Error("Check the reading CSV columns and data rows.");
	return rows.map((row) => row[keys.indexOf("reading")]);
}

const voltageScales = new Map([
	["V", 1],
	["mV", 1e-3],
	["uV", 1e-6],
	["nV", 1e-9],
]);
const timeScales = new Map([
	["s", 1],
	["ms", 1e-3],
	["us", 1e-6],
	["ns", 1e-9],
	["ps", 1e-12],
]);
const numberCell = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const timeColumn = /^(time|timestamp|horizontal|x|t|时间)(?=$|[\s_(/[])(.*)$/i;
const cleanUnit = (s: string) =>
	s
		.trim()
		.replace(/^[_/]\s*/, "")
		.replace(/^\[([^[\]]+)\]$|^\(([^()]+)\)$/, "$1$2")
		.trim()
		.replace(/[µμ]/g, "u");
function voltageHeader(header: string): string {
	const h = cleanUnit(header);
	if (voltageScales.has(h)) return h;
	if (
		/^(?:CH(?:annel)?\s*\d+|Voltage|Amplitude|Signal|A|B|Y|Value|Trace[ _]?[AB])$/i.test(
			h,
		)
	)
		return "";
	const label = h.match(
		/^(?:CH(?:annel)?\s*\d+|Voltage|Amplitude|Signal|A|B|Y|Value|Trace[ _]?[AB]|V)\s*(\[.+\]|\(.+\)|[_/: ]\s*[a-zA-Z]+)$/i,
	);
	if (label) {
		const k = cleanUnit(label[1].replace(/^[:/ _]/, ""));
		if (voltageScales.has(k)) return k;
	}
	throw Error("Use a voltage column in V, mV, uV, µV, μV or nV.");
}
function columns(csv: string, names: string[]): Series[] {
	const [header, ...body] = csvRows(csv);
	const keys = header.map((h) => h.trim());
	const rows = body.filter((row) => row.length !== 1 || row[0].trim());
	const time = keys.findIndex((h) => timeColumn.test(h));
	if (
		keys.length !== names.length + 1 ||
		time < 0 ||
		keys.filter((h) => timeColumn.test(h)).length !== 1
	)
		throw Error(
			"Use one time column and " + names.length + " voltage column(s).",
		);
	const signals = keys.map((_, i) => i).filter((i) => i !== time);
	const units = keys.map((k, i) =>
		i === time ? cleanUnit(k.match(timeColumn)?.[2] ?? "") : voltageHeader(k),
	);
	if (rows.length && !numberCell.test(rows[0][time]?.trim() ?? "")) {
		const extra = rows.shift()!;
		if (extra.length !== keys.length || !extra.some((s) => s.trim()))
			throw Error("Invalid unit row.");
		extra.forEach((cell, i) => {
			const u = cleanUnit(cell);
			if (u && units[i] && units[i] !== u)
				throw Error("Conflicting units. Check both header and unit row.");
			if (u) units[i] = u;
			if (i !== time && !units[i]) throw Error("Missing voltage unit.");
		});
	}
	const scale = timeScales.get(units[time]);
	if (!scale)
		throw Error("Specify s, ms, us, ns or ps in the time header or unit row.");
	const factors = signals.map((i) => {
		const k = voltageScales.get(units[i] || "V");
		if (!k) throw Error("Unsupported voltage unit. Use V, mV, uV or nV.");
		return k;
	});
	const result: Series[] = names.map((name) => ({ name, points: [] }));
	let previous = Number.NEGATIVE_INFINITY;
	for (const row of rows) {
		if (
			row.length !== keys.length ||
			row.some((v) => !numberCell.test(v.trim()))
		)
			throw Error("Invalid numeric row.");
		const t = Number(row[time]) * scale;
		if (!Number.isFinite(t) || t <= previous)
			throw Error("Time must increase and samples must be finite.");
		previous = t;
		signals.forEach((index, j) => {
			const raw = Number(row[index]);
			const v = raw * factors[j];
			if (!Number.isFinite(v) || (raw !== 0 && v === 0))
				throw Error("Voltage outside supported range.");
			result[j].points.push([t, v]);
		});
	}
	if (rows.length < 2) throw Error("Provide at least two samples.");
	return result;
}
export function trace(csv: string, name: string): Series {
	return columns(csv, [name])[0];
}
export function dualTrace(csv: string): Series[] {
	return columns(csv, ["CH1", "CH2"]);
}

export function response(
	vin: number,
	rs: number,
	rl: number,
	cl: number,
	rp = Number.POSITIVE_INFINITY,
	cp = 0,
) {
	if (![vin, rs, rl, rp].every((x) => x > 0) || cl < 0 || cp < 0)
		throw Error(
			"Use positive voltage and resistances; capacitance cannot be negative.",
		);
	const base = Math.min(rs, rl, rp);
	const total = base / rs + base / rl + base / rp;
	const final = (vin * (base / rs)) / total;
	const tau = (base / total) * (cl + cp);
	if (
		!final ||
		!Number.isFinite(8 * tau) ||
		(cl + cp && !(((cl + cp) * base) / total / 50))
	)
		throw Error("Outside the supported model range.");
	return { final, tau };
}

export function simulateSteps(
	before: ReturnType<typeof response>,
	after: ReturnType<typeof response>,
): Series[] {
	const times = new Set([0]);
	for (const step of [before, after])
		if (step.tau) for (let i = 1; i <= 400; i++) times.add(step.tau * (i / 50));
	if (times.size === 1) times.add(1e-6);
	if (!before.tau || !after.tau) {
		const positive = [...times].filter((t) => t > 0);
		times.add(-Math.max(...positive) / 10);
		times.add(-Math.min(...positive));
	}
	const axis = [...times].sort((a, b) => a - b);
	return [before, after].map(({ final, tau }, i) => ({
		name: i ? "With probe" : "Unloaded",
		points: axis.map(
			(t) =>
				[t, t < 0 ? 0 : tau ? -final * Math.expm1(-t / tau) : final] as Point,
		),
	}));
}
