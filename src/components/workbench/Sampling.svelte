<script>
import { onMount } from "svelte";
import { readLocal, saveLocal } from "@/lib/workbench/offline";
import { kits } from "@/lib/workbench/sampling/kits";
import SamplingNav from "./SamplingNav.svelte";
import ScopeLab from "./ScopeLab.svelte";
import "./workbench.css";

export let kind;
const kit = kits.find((k) => k.id === kind);
const scope = kind === "scope-lab";
const adc = kind === "adc-spectrum";
const href = "/offline-kits/" + kit.name;
let viewer;
let source;
let error = "";
let loading = !scope;
onMount(() => {
	let live = true;
	let cleanup;
	if (!scope) {
		(adc
			? import("@/lib/workbench/sampling/adc.mjs")
			: import("@/lib/workbench/sampling/uart.mjs")
		)
			.then((mod) => {
				if (!live) return;
				const api = mod.mount(viewer);
				if (adc) cleanup = api;
				else {
					cleanup = api.close;
					source = api.source;
				}
				loading = false;
			})
			.catch(() => {
				if (live) {
					loading = false;
					error = "Viewer unavailable. Download the offline kit below.";
				}
			});
	}
	return () => {
		live = false;
		cleanup?.();
	};
});
</script>
<section class="wb card-base sampling" data-pagefind-body>
  <div class="wb-top"><a href="/tools/ee-intelligence/" data-no-swup>← EE Intelligence</a><span class="wb-mark">Sampling / Synthetic</span></div>
  <SamplingNav active={kind}/>
  <h1>{kit.title}</h1>
  <p>{kit.desc} No hardware connection. Use anonymous, synthetic examples only.</p>
  {#if scope}
    <ScopeLab/>
  {:else}
    {#if adc}
      <p class="wb-guide">Compare 5,536 Hz with the aliased 60,000 Hz case. Select a harmonic, save Replay JSON and import it to recalculate the bins. The separate ADC bias study is not a waveform.</p>
    {:else}
      <p class="wb-guide">Start at trigger T20, then compare the same stream with a larger FIFO. The interval belongs to the received byte, not the DMA operation. The embedded viewer uses the original Chinese controls.</p>
      {#if source}
        <div class="wb-row">
          <button on:click={()=>saveLocal("pipeline.json",JSON.stringify(source().primary))}>Sample pipeline JSON</button>
          <button on:click={()=>saveLocal("baseline.json",JSON.stringify(source().baseline))}>Sample baseline JSON</button>
          <button on:click={()=>saveLocal("replay.json",JSON.stringify(source().replay))}>Sample replay JSON</button>
        </div>
      {/if}
      <small>Only these three synthetic reports can be reloaded here. Use the offline kit for new raw logs. The exported summary omits the byte stream and is not a replay file.</small>
    {/if}
    {#if loading}<p role="status">Opening local examples…</p>{/if}
    {#if error}<p role="alert">{error}</p>{/if}
    <div class="kit-view" lang={adc?"en":"zh-CN"} bind:this={viewer}></div>
  {/if}
  <div class="wb-guide">
    <div class="wb-top"><h2>Offline kit</h2><small>{(kit.size/1024).toFixed(1)} KiB · {kit.files} files</small></div>
    {#if scope}
      <p>Extract the whole ZIP. In <code>scope-kit/scope-workflow</code> open <code>demo/report.html</code>. To rerun deskew, step and ringing fits use Python 3.12+ (standard library only):</p>
      <pre>python scopekit.py demo/dual.csv --out replay</pre>
      <small>Choose an unused output directory. The full fit needs a calibration preamble, quiet window and ringing step. The five-point example is for unit conversion only.</small>
    {:else if adc}
      <p>Extract the ZIP and open <code>index.html</code> in a modern browser. No installation needed. To independently recalculate a saved replay, place it in that folder and use Python 3.11+:</p>
      <pre>python main.py adc-replay.json</pre>
    {:else}
      <p>Extract the ZIP, open <code>example/index.html</code> for playback and <code>example/clock.svg</code> for the clock fit. New reports need Python and Node.js, not included. No third-party packages.</p>
      <pre>python main.py demo.json -o run{"\n"}python main.py --check run</pre>
      <small>Use a new directory. Keep raw bytes and annotations local. No serial device is accessed.</small>
    {/if}
    <div class="wb-row">
      <a class="wb-chip" data-no-swup {href} download={kit.name}>Download {scope?"scope":adc?"ADC":"UART"} kit</a>
      <a href={href+".sha256"} data-no-swup download={kit.name+".sha256"}>SHA-256</a>
    </div>
    <small class="digest">{kit.sha256}</small>
  </div>
</section>
<style>
  .kit-view{display:block;min-width:0;max-width:100%;overflow:auto;margin-top:1rem;border-radius:.55rem}
  .digest{display:block;margin-top:.6rem;overflow-wrap:anywhere}
  .sampling pre{background:var(--wb-fill);padding:.6rem .7rem;margin:.65rem 0}
  .sampling code{color:var(--wb-accent);font-size:.9em}
  .sampling .wb-guide p{margin-top:.55rem}
</style>
