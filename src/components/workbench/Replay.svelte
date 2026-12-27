<script lang="ts">
import { onMount } from "svelte";
import { readLocal, saveLocal } from "@/lib/workbench/offline";
import type { Controller } from "../../lib/workbench/rtl-view.mjs";
import "./workbench.css";

export let kind: "rtl-replay";

let host: HTMLDivElement;
let api: Controller | undefined;
let digest = "";
let message = "";
let error = "";
let busy = false;
onMount(() => {
	let live = true;

	async function setup() {
		const mod = await import("../../lib/workbench/rtl-view.mjs");
		const bytes = new TextEncoder().encode(mod.source);
		const hash = await crypto.subtle.digest("SHA-256", bytes);
		const actual = Array.from(new Uint8Array(hash), (x) =>
			x.toString(16).padStart(2, "0"),
		).join("");
		if (actual !== mod.pin)
			throw Error("Source snapshot differs from the reviewed revision.");
		if (!live) return;
		const instance = await mod.create(host);
		if (!live) return;
		digest = actual;
		api = instance;
	}
	setup().catch((e) => {
		if (live)
			error = e instanceof Error ? e.message : "Failed to load the local data.";
	});
	return () => {
		live = false;
		host?.replaceChildren();
	};
});
function save() {
	if (!api) return;
	const packet = {
		schema: "soramax.replay/1",
		kind,
		digest,
		simulation: true,
		replay: api.capture(),
	};
	saveLocal(kind + ".json", JSON.stringify(packet, null, 2));
}
async function restore(el: HTMLInputElement) {
	const file = el.files?.[0];
	el.value = "";
	if (!file || !api) return;
	message = "";
	error = "";
	busy = true;
	try {
		const p = JSON.parse(await readLocal(file, 256 * 1024));
		if (
			p?.schema !== "soramax.replay/1" ||
			p.kind !== kind ||
			p.digest !== digest ||
			p.simulation !== true ||
			Object.keys(p).length !== 5
		)
			throw Error(
				"Use a matching replay JSON from Save replay, not a raw export.",
			);
		api.restore(p.replay);
		message =
			"Replay restored. Selection and sampled result match the loaded snapshot.";
	} catch (e) {
		error =
			"Replay rejected. " +
			(e instanceof SyntaxError
				? "Invalid JSON."
				: e instanceof Error
					? e.message
					: "Check the source.");
	} finally {
		busy = false;
	}
}
</script>

<section class="wb card-base" data-pagefind-body>
  <div class="wb-top"><a href="/tools/ee-intelligence/" data-no-swup>← EE Intelligence</a><span class="wb-mark">Portfolio / Simulation</span></div>
  <a href="/products/signal-bench/timing/" data-no-swup>Open the timing lab</a>
  <h1>RTL timing replay</h1>
    <p>Compare the internal timing estimate at 50 MHz across placement seeds, then step through the independent handshake trace. Look for the first input divergence in the D3 recovery case. The frequency slider does not reroute hardware.</p>
  <div class="wb-guide">
    <strong>{api?"Snapshot verified":"Loading local simulation"}</strong>
    {#if digest}<small class="digest">SHA-256 · {digest}</small>{/if}
    <p>D3 and D64 simulated samples plus routing summaries. Seed 17 drives the traces, independent of the timing selector.</p>
  </div>
  <div class="wb-row">
    <button class="wb-primary" on:click={save} disabled={!api||busy}>Save replay</button>
    <label class="wb-upload">Import replay<input type="file" accept=".json" disabled={!api||busy} on:change={e=>restore(e.currentTarget)}/></label>
  </div>
  <small>Use the replay JSON to return to a selection. The analysis pane also exports raw result JSON and SVG for separate analysis. Local checks detect mismatched data, not authorship.</small>
  {#if error}<p role="alert">{error}</p>{/if}
  {#if message}<p role="status">{message}</p>{/if}
  <div class="viewer" lang="zh-CN" bind:this={host}></div>
  <h2>Explain the result</h2>
  <p>What does a positive internal margin omit? Which waveform difference reaches the output, if any?</p>
  <a class="wb-next" href="/products/adc-calibration/engineering-lab/" data-no-swup>Practice with the three verified circuit studies →</a>
</section>
<style>
  .viewer {margin:1rem 0;min-width:0;max-width:100%;overflow:auto}
  .digest {display:block;overflow-wrap:anywhere}
</style>
