<script lang="ts">
import { readLocal, saveLocal } from "@/lib/workbench/offline";
import {
	capture,
	mixed,
	readCapture,
	summarize,
} from "@/lib/workbench/sampling/signals";
import Plot from "./Plot.svelte";

let raw = mixed;
let error = "";
let notice = "";
let ticket = 0;
let data: ReturnType<typeof summarize> | null = summarize(mixed);
let cursor = 1;
const fmt = (n: number) => String(Number(n.toPrecision(10)));
function change(text: string, source = "") {
	ticket++;
	raw = text;
	notice = source;
	data = null;
	error = "";
	try {
		data = summarize(text);
		cursor = Math.min(1, data.series[0].points.length - 1);
	} catch (e) {
		error = e instanceof Error ? e.message : "Check this capture.";
		notice = "";
	}
}
async function load(file?: File) {
	const id = ++ticket;
	data = null;
	notice = "";
	error = "";
	try {
		const text = file
			? readCapture(await readLocal(file, 2 * 1024 * 1024))
			: (await import("@/lib/workbench/sampling/dual.txt?raw")).default;
		if (ticket !== id) return;
		change(
			text,
			file
				? "Capture recalculated in seconds and volts."
				: "Kit example · 9,281 synthetic pairs. The first 200 samples are shown initially.",
		);
		if (!file) cursor = 0;
	} catch (e) {
		if (ticket === id) {
			raw = "";
			error =
				e instanceof SyntaxError
					? "Invalid replay JSON."
					: e instanceof Error
						? e.message
						: "Invalid file.";
		}
	}
}
function send() {
	if (!data) return;
	try {
		const [a, b] = data.series.map(
			(t) => "Time [s],V\n" + t.points.map(([x, y]) => x + "," + y).join("\n"),
		);
		if (a.length > 524288 || b.length > 524288) throw Error();
		sessionStorage.setItem("soramax.dual.scope.once", JSON.stringify({ a, b }));
		location.assign("/products/waveform-bench/#from-scope");
	} catch {
		notice = "Transfer unavailable. Try a smaller synthetic capture.";
	}
}
function copyInput(el: HTMLInputElement) {
	const file = el.files?.[0];
	el.value = "";
	if (file) load(file);
}
$: count = data?.series[0].points.length ?? 0;
$: offset = Math.max(0, Math.min(cursor - 100, count - 200));
$: framed =
	data?.series.map((s) => ({
		...s,
		points: s.points.slice(offset, offset + 200),
	})) ?? [];
</script>
<div class="wb-guide">
  <strong>One clock · two channels</strong>
  <p>Use a time column in s, ms, µs, ns or ps and two voltage columns in V, mV, uV, µV, μV or nV. Put units in the header or on the next line. Plain CH1 and CH2 default to volts only without a units row.</p>
  <small>Example: 1.800214 mV and 1800.214 µV both produce 0.001800214 V. Up to 10,000 rows including an optional units line.</small>
</div>
<div class="wb-row">
  <button on:click={()=>change(mixed)}>Mixed units</button>
  <button on:click={()=>load()}>Load kit capture</button>
  <label class="wb-upload">Import CSV or replay<input type="file" accept=".csv,.json" on:change={e=>copyInput(e.currentTarget)}/></label>
</div>
<label class="source">Dual-channel CSV<textarea id="scope-input" rows="5" spellcheck="false" value={raw} on:input={e=>change(e.currentTarget.value)}></textarea></label>
{#if notice}<p role="status">{notice}</p>{/if}
{#if error}<p role="alert">{error}</p>{/if}
{#if data}
  <div class="wb-metrics">
    <div><small>Pairs</small><strong>{count}</strong></div>
    {#each data.metrics as m,i}<div><small>CH{i+1} · peak to peak</small><strong>{fmt(m.peakToPeak)} V</strong><small>RMS {fmt(m.rms)} V</small></div>{/each}
  </div>
  <Plot series={framed}/>
  <label>Sample {cursor+1} of {count}<input type="range" aria-label="Inspect sample" min="0" max={count-1} step="1" bind:value={cursor}/></label>
  <output>{fmt(data.series[0].points[cursor][0])} s · CH1 {fmt(data.series[0].points[cursor][1])} V · CH2 {fmt(data.series[1].points[cursor][1])} V</output>
  <small>Plot shows up to 200 samples around the selection. Metrics and downloads cover the full record. No clock correction or ringing fit is applied here.</small>
  <div class="wb-row">
    <button class="wb-primary" on:click={send}>Send to Waveform</button>
    <button on:click={()=>data&&saveLocal("scope-volts.csv",data.csv)}>Export volts CSV</button>
    <button on:click={()=>saveLocal("scope-replay.json",JSON.stringify(capture(raw)))}>Export scope replay</button>
  </div>
{/if}
<style>
  .source,output {display:block;margin:.95rem 0 .4rem;font-weight:650}
  output {font-family:var(--font-jetbrains-mono,monospace);font-size:.91rem;color:var(--wb-accent)}
  .source textarea{margin-top:.4rem}
  input[type=range]{accent-color:var(--wb-accent)}
</style>
