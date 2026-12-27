import { dualTrace } from "../measure";
export const mixed =
	"Time [us],CH1 [mV],CH2 [µV]\n0,0,0\n10,1.800214,1800.214\n20,2.4,1800\n30,1.8,2000\n40,1.8,1800";
export function summarize(text: string) {
	const series = dualTrace(text);
	const [a, b] = series;
	const metrics = series.map((t) => {
		const values = t.points.map((p) => p[1]);
		const min = Math.min(...values);
		const max = Math.max(...values);
		const rms = Math.hypot(...values) / Math.sqrt(values.length);
		if (!Number.isFinite(max - min) || !Number.isFinite(rms))
			throw Error("Amplitude outside the display range.");
		return { min, max, rms, peakToPeak: max - min };
	});
	const span = a.points[a.points.length - 1][0] - a.points[0][0];
	if (!Number.isFinite(span)) throw Error("Time outside the display range.");
	const csv =
		"Time [s],CH1 [V],CH2 [V]\n" +
		a.points.map(([t, v], i) => [t, v, b.points[i][1]].join(",")).join("\n");
	return { series, metrics, span, csv };
}
export function capture(text: string) {
	const { metrics, csv, span, series } = summarize(text);
	return {
		schema: "soramax.scope/1",
		units: ["s", "V", "V"],
		count: series[0].points.length,
		span,
		metrics,
		csv,
	};
}
export function readCapture(text: string) {
	if (!text.trimStart().startsWith("{")) {
		summarize(text);
		return text;
	}
	const p = JSON.parse(text);
	if (
		typeof p?.csv !== "string" ||
		JSON.stringify(capture(p.csv)) !== JSON.stringify(p)
	)
		throw Error("Capture does not match the normalized samples.");
	return p.csv;
}
