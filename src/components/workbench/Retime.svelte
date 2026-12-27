<script lang="ts">
import { readLocal, saveLocal } from "@/lib/workbench/offline";
import { retime } from "@/lib/workbench/retime";
import "./workbench.css";

const sample =
	"1\n00:00:01,000 --> 00:00:02,000\nConnect the probe.\n\n2\n00:00:05,000 --> 00:00:07,000\nCompare the traces.";
const fields = [
	["sourceA", "Source start"],
	["sourceB", "Source end"],
	["targetA", "Target start"],
	["targetB", "Target end"],
];
const example = {
	sourceA: "0",
	sourceB: "10",
	targetA: "1",
	targetB: "12",
	srt: sample,
};
let data: Record<string, string> = { ...example };
let error = "";
let version = 0;
let result: ReturnType<typeof retime> | undefined;
function reset() {
	version++;
	error = "";
	result = undefined;
}
async function load(input: HTMLInputElement) {
	const f = input.files?.[0];
	input.value = "";
	if (!f) return;
	reset();
	const rev = version;
	try {
		const text = await readLocal(f);
		if (rev === version) data.srt = text;
	} catch {
		if (rev === version) error = "Choose a UTF-8 SRT file up to 512 KiB.";
	}
}
function run() {
	reset();
	try {
		result = retime(data);
	} catch (e) {
		error = e instanceof Error ? e.message : "Invalid SRT";
	}
}
</script>
<section class="wb card-base" data-pagefind-body>
  <div class="wb-top"><a href="/tools/" data-no-swup>All tools</a><a href="/tools/subtitles/" data-no-swup>Align two tracks</a></div>
  <h1>Subtitle timing</h1>
  <p>Match two timestamps in your subtitle track to the same moments in the video. Enter seconds; keep both pairs in increasing order. Files stay in this tab.</p>
  <div class="anchors">
   {#each fields as [key,label]}
    <label>{label} (s)<input id={key} inputmode="decimal" bind:value={data[key]} on:input={reset}/></label>
   {/each}
  </div>
  <div class="wb-row"><button on:click={()=>{reset();data={...example}}}>Load example</button>
   <label class="wb-upload">Import SRT<input type="file" accept=".srt" on:change={e=>load(e.currentTarget)}/></label>
  </div>
  <label>Original SRT<textarea rows="8" bind:value={data.srt} maxlength="524288" on:input={reset}></textarea></label>
  <div class="wb-row"><button class="wb-primary" on:click={run}>Adjust timing</button>
   {#if result}<button on:click={()=>result&&saveLocal("adjusted.srt",result.output)}>Download SRT</button>{/if}
  </div>
  {#if error}<p role="alert">{error}</p>{/if}
  {#if result}<p role="status">{result.count} cues · Scale {result.scale.toFixed(5)}</p><pre>{result.output}</pre>{/if}
</section>
<style>.anchors {display:grid;gap:.8rem;grid-template-columns:repeat(auto-fit,minmax(min(10rem,100%),1fr))}.anchors label{min-width:0}</style>
