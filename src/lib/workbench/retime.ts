type Inputs = Record<string, string>;
export function num(
	s: Inputs,
	k: string,
	max = 1e12,
	min = 0,
	integer = false,
): number {
	const n = Number(s[k]);
	if (
		!/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s[k]) ||
		!Number.isFinite(n) ||
		n < min ||
		n > max ||
		(integer && !Number.isInteger(n))
	)
		throw Error(
			k +
				": use " +
				(integer ? "a whole number" : "a number") +
				" from " +
				min +
				" to " +
				max +
				".",
		);
	return n;
}

export function retime(s: Inputs) {
	const [a, b, c, d] = ["sourceA", "sourceB", "targetA", "targetB"].map((k) =>
		num(s, k, 360000),
	);
	if (b <= a || d <= c) throw Error("Both anchor pairs must increase.");
	const scale = (d - c) / (b - a);
	const adjust = (stamp: string) => {
		const m = /^(\d+):([0-5]\d):([0-5]\d)[,.](\d{3})$/.exec(stamp.trim());
		if (!m) throw Error("Expected HH:MM:SS,mmm.");
		const t = +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000;
		const mapped = c + (t - a) * scale;
		if (!Number.isFinite(mapped) || mapped < -1e-9 || mapped > 3600000)
			throw Error("Adjusted time out of range.");
		return Math.max(0, Math.round(mapped * 1000));
	};
	const pad = (n: number, len = 2) => String(Math.floor(n)).padStart(len, "0");
	const fmt = (n: number) =>
		pad(n / 3600000) +
		":" +
		pad((n / 60000) % 60) +
		":" +
		pad((n / 1000) % 60) +
		"," +
		pad(n % 1000, 3);
	const cues = s.srt
		.replace(/\r\n?/g, "\n")
		.trim()
		.split(/\n\s*\n/)
		.map((block, i) => {
			const lines = block.split("\n");
			const idx = lines.findIndex((l) => l.includes("-->"));
			if (idx === -1 || idx + 1 >= lines.length)
				throw Error("Missing timestamp or subtitle in block " + (i + 1));
			const stamps = lines[idx].split("-->").map(adjust);
			if (stamps.length !== 2 || stamps[1] <= stamps[0])
				throw Error("Check duration after rounding in block " + (i + 1));
			return (
				i +
				1 +
				"\n" +
				fmt(stamps[0]) +
				" --> " +
				fmt(stamps[1]) +
				"\n" +
				lines.slice(idx + 1).join("\n") +
				"\n"
			);
		});
	return { scale, count: cues.length, output: cues.join("\n") };
}
