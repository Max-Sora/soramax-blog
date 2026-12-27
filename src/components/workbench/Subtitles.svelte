<script lang="ts">
import { readLocal, saveLocal } from "@/lib/workbench/offline";
import kit, { type Pair } from "../../lib/workbench/subtitle-engine.mjs";
import Offline from "./Offline.svelte";
import "./workbench.css";

const examples = [
	"1\n00:00:00,000 --> 00:00:01,000\n你好。\n\n2\n00:00:10,000 --> 00:00:11,000\n再见。",
	"1\n00:00:02,000 --> 00:00:03,020\nHello.\n\n2\n00:00:12,200 --> 00:00:13,220\nGoodbye.",
];
const labels = ["Chinese", "English"];
const fields = ["Source A", "Source B", "Target A", "Target B"];
let text = [...examples];
let anchors = ["2", "12.2", "0", "10"];
let calibrate = true;
let missing = false;
let optimize = false;
let rows: Pair[] = [];
let error = "";
let report = "";
let versions = [0, 0];
let pending = [false, false];

function invalidate() {
	rows = [];
	report = "";
	error = "";
	missing = false;
}
function sample() {
	versions = versions.map((n) => n + 1);
	pending = [false, false];
	text = [...examples];
	anchors = ["2", "12.2", "0", "10"];
	calibrate = true;
	optimize = false;
	invalidate();
}
function edit(i: number, value: string) {
	versions[i]++;
	pending[i] = false;
	text[i] = value;
	invalidate();
}
async function load(i: number, input: HTMLInputElement) {
	const file = input.files?.[0];
	input.value = "";
	if (!file) return;
	const version = ++versions[i];
	invalidate();
	pending[i] = true;
	text[i] = "";
	try {
		const content = await readLocal(file);
		if (versions[i] === version) text[i] = content;
	} catch {
		if (versions[i] === version)
			error = "Choose a UTF-8 subtitle file up to 512 KiB.";
	} finally {
		if (versions[i] === version) pending[i] = false;
	}
}
function align() {
	invalidate();
	try {
		const [left, right] = text.map((v) => kit.parse(v));
		if (!left.length || !right.length)
			throw Error("Both tracks must contain subtitles.");
		if (calibrate && anchors.some((v) => !v.trim()))
			throw Error("Fill in all four anchor times.");
		rows = kit.align(
			left,
			calibrate ? kit.calibrate(right, anchors.map(Number)) : right,
		);
	} catch (e) {
		error = e instanceof Error ? e.message : "Unable to align these tracks.";
	}
}
function deliver(format: "srt" | "vtt" | "check") {
	error = "";
	report = "";
	try {
		if (format === "check") {
			const warnings = kit.check(rows).filter((r) => r.warnings.length);
			report = warnings.length
				? warnings
						.map((r) => "#" + r.index + " · " + r.warnings.join(", "))
						.join("\n")
				: "No reading speed, line count or gap warnings.";
		} else
			saveLocal("bilingual." + format, kit.export(rows, format, { optimize }));
	} catch (e) {
		error = e instanceof Error ? e.message : "Review the alignment.";
	}
}
const uncertain = (r: Pair) =>
	r.left.length && r.right.length && r.confidence < 0.5;
$: gaps = rows.filter((r) => !r.left.length || !r.right.length).length;
$: remaining = rows.filter((r) => uncertain(r) && !r.confirmed).length;
</script>
<section class="wb card-base" data-pagefind-body>
  <div class="wb-top"><a href="/tools/" data-no-swup>← All tools</a><span class="wb-mark">Sora Tools / Subtitles</span></div>
  <h1>Bilingual subtitles</h1>
  <p>Match two tracks by time, review unpaired lines and export a bilingual file. No upload, translation or automatic semantic checks.</p>
  <div class="wb-row"><button on:click={sample}>Load example</button><a href="/tools/retime/" data-no-swup>Single-track timing →</a></div>
  <div class="wb-fields">
    {#each labels as label,i}
      <div>
        <label for={"track-"+i}>{label} · SRT or plain WebVTT</label>
        <textarea id={"track-"+i} rows="7" spellcheck="false" maxlength="524288" value={text[i]} on:input={e=>edit(i,e.currentTarget.value)}></textarea>
        <label class="wb-upload">Import {label}<input type="file" accept=".srt,.vtt" on:change={e=>load(i,e.currentTarget)}/></label>
      </div>
    {/each}
  </div>
  <label class="choice"><input type="checkbox" bind:checked={calibrate} on:change={invalidate}/>Calibrate the English track with two anchors (s)</label>
  {#if calibrate}
    <div class="wb-fields">
      {#each fields as label,i}<label>{label}<input inputmode="decimal" bind:value={anchors[i]} on:input={invalidate}/></label>{/each}
    </div>
    <small>Map the source pair to matching times in the Chinese track. Turn off calibration for synchronized files.</small>
  {/if}
  <div class="wb-row"><button class="wb-primary" disabled={pending.some(Boolean)} on:click={align}>Align tracks</button></div>
  {#if rows.length}
    <div class="wb-metrics" aria-live="polite">
      <div><small>Groups</small><strong>{rows.length}</strong></div>
      <div><small>Single-sided</small><strong>{gaps}</strong></div>
      <div><small>Verify</small><strong>{remaining}</strong></div>
    </div>
    <label class="choice"><input type="checkbox" bind:checked={missing}/>Show only single-sided groups</label>
    <div class="pairs">
      {#each rows as row,i}
        {#if !missing || !row.left.length || !row.right.length}
          <article>
            <small>#{i+1} · {row.start.toFixed(3)} to {row.end.toFixed(3)} s · {Math.round(row.confidence*100)}% overlap</small>
            <p lang="zh">{row.left.map(c=>c.content).join(" / ")||"Missing Chinese"}</p>
            <p>{row.right.map(c=>c.content).join(" / ")||"Missing English"}</p>
            {#if uncertain(row)}
              <label class="choice"><input type="checkbox" bind:checked={row.confirmed} on:change={()=>{error="";report="";}}/>I reviewed pair {i+1}</label>
            {/if}
          </article>
        {/if}
      {/each}
      {#if missing && !gaps}<p>No single-sided groups.</p>{/if}
    </div>
    {#if remaining}<p class="wb-guide">Confirm all low-overlap pairs before checking or exporting. These pairs are hidden in single-sided view.</p>{/if}
    <label class="choice"><input type="checkbox" bind:checked={optimize}/>Fit reading time between fixed first and last times</label>
    <div class="wb-row">
      <button disabled={remaining>0} on:click={()=>deliver("check")}>Check readability</button>
      <button disabled={remaining>0} on:click={()=>deliver("srt")}>Export SRT</button>
      <button disabled={remaining>0} on:click={()=>deliver("vtt")}>Export VTT</button>
    </div>
  {/if}
  {#if error}<p role="alert">{error}</p>{/if}
  {#if report}<pre role="status">{report}</pre>{/if}
  <div class="wb-study">Use UTF-8 with HH:MM:SS timestamps and no WebVTT metadata blocks. Alignment is limited to 250,000 matrix cells. Check readability before optimization and review the exported timing manually.</div>
  <h2>Offline edition · 中文</h2>
  <p>Extract the ZIP and open <code>index.html</code> in a modern browser. Select the included zh.srt and en.srt, enable calibration and align. Keep all subfolders together.</p>
  <Offline kit="subtitles"/>
</section>
<style>
  .wb .choice {display:flex;align-items:center;gap:.65rem;cursor:pointer;margin-top:.9rem;font-size:.91rem}
  .wb .choice input {width:1.1rem;height:1.1rem;min-height:0;flex:none;accent-color:#265d80}
  .pairs {max-height:25rem;overflow:auto;margin-top:.5rem}
  .pairs article {border-top:1px solid var(--wb-line);padding:.65rem 0}
  .pairs p {white-space:pre-wrap}
  .wb button:disabled {opacity:.54;cursor:not-allowed}
</style>
