<script lang="ts">
import { onMount } from "svelte";
import {
	type FailureModeId,
	getFailureMode,
	getHardwareModule,
	getSymptom,
	type HardwareModuleId,
	hardwareModules,
	type SymptomId,
	symptoms,
} from "@/lib/ee-intelligence/hardware";
import { cueLabels, runHardwareTriage } from "@/lib/ee-intelligence/triage";

const base = "/tools/ee-intelligence";
let moduleId: HardwareModuleId | "" = "";
let symptomId: SymptomId | "" = "";
let failureId: FailureModeId | "" = "";
let description = "";
let submitted = false;
let invalidContext = false;

$: candidateFailures = (getSymptom(symptomId)?.relatedFailureModeIds ?? [])
	.map(getFailureMode)
	.filter((failure) => failure !== undefined);
$: result = submitted
	? runHardwareTriage(description, {
			module: moduleId || undefined,
			symptom: symptomId || undefined,
			fault: failureId || undefined,
		})
	: undefined;

onMount(() => {
	const params = new URLSearchParams(window.location.search);
	const module = getHardwareModule(params.get("module"));
	const symptom = getSymptom(params.get("symptom"));
	const failure = getFailureMode(params.get("fault"));
	invalidContext = Boolean(
		(params.get("module") && !module) ||
			(params.get("symptom") && !symptom) ||
			(params.get("fault") && !failure),
	);
	moduleId = module?.id ?? "";
	symptomId = symptom?.id ?? "";
	failureId = failure?.id ?? "";
	submitted = Boolean(module || symptom || failure);
});

function submit() {
	const params = new URLSearchParams();
	if (moduleId) params.set("module", moduleId);
	if (symptomId) params.set("symptom", symptomId);
	if (failureId) params.set("fault", failureId);
	window.history.replaceState(
		window.history.state,
		"",
		`${base}/diagnosis/${params.size ? `?${params}` : ""}`,
	);
	invalidContext = false;
	submitted = true;
}

function evidenceLabels(
	moduleIds: HardwareModuleId[],
	symptomIds: SymptomId[],
	cues: { id: keyof typeof cueLabels }[],
) {
	return [
		...moduleIds.map((id) => getHardwareModule(id)?.name),
		...symptomIds.map((id) => getSymptom(id)?.title),
		...cues.map(({ id }) => cueLabels[id]),
	].join(" · ");
}
</script>

<svelte:head>
	<title>Local Triage · EE Intelligence</title>
	<meta name="description" content="Match hardware symptoms, recent changes and relevant cases with browser-based local triage." />
</svelte:head>

<div class="diagnosis-shell" data-ee-workspace>
	<header class="diagnosis-header">
		<div>
			<span class="eyebrow">EE Intelligence / Local Triage</span>
			<h1>Diagnosis starts with context.</h1>
			<p>Describe the symptom, when it happens and what changed. Local rules match your description to possible causes and synthetic hardware cases.</p>
		</div>
		<div class="header-links"><a href={`${base}/hardware-atlas/`}>← Hardware Atlas</a></div>
	</header>
	{#if invalidContext}
		<div class="invalid-notice" role="status">Some incoming IDs were unknown. You can enter your own description or choose a module and symptom below.</div>
	{/if}
	<section class="diagnosis-grid">
		<div class="context-panel panel">
			<div class="panel-heading"><h2>Describe the problem</h2></div>
			<form class="context-form" on:submit|preventDefault={submit}>
				<label>
					Describe the hardware problem
					<textarea bind:value={description} on:input={() => (submitted = false)} maxlength="2000" placeholder="Example: After swapping GPU, my PC black screens under load."></textarea>
				</label>
				<label><span>Module <small>(optional)</small></span>
					<select bind:value={moduleId} on:change={() => { failureId = ""; submitted = false; }}>
						<option value="">Infer from description</option>
						{#each hardwareModules as item}<option value={item.id}>{item.name} · {item.nameZh}</option>{/each}
					</select>
				</label>
				<label><span>Observed symptom <small>(optional)</small></span>
					<select bind:value={symptomId} on:change={() => { failureId = ""; submitted = false; }}>
						<option value="">Infer from description</option>
						{#each symptoms as item}<option value={item.id}>{item.title}</option>{/each}
					</select>
				</label>
				{#if symptomId || failureId}
					<label><span>Working hypothesis <small>(optional)</small></span>
						<select bind:value={failureId} on:change={() => (submitted = false)}>
							<option value="">Keep hypotheses open</option>
							{#if failureId && !candidateFailures.some((item) => item.id === failureId)}
								<option value={failureId}>{getFailureMode(failureId)?.title}</option>
							{/if}
							{#each candidateFailures as item}<option value={item.id}>{item.title}</option>{/each}
						</select>
					</label>
				{/if}
				<button class="run-button" type="submit">Run local triage <span aria-hidden="true">→</span></button>
			</form>
		</div>
		<aside class="result-panel panel" aria-live="polite" data-testid="triage-results">
			<div class="panel-heading"><h2>Local triage results</h2></div>
			{#if !result}
				<p class="result-summary">Submit a description or select a module and symptom to build an evidence trail.</p>
			{:else}
				{#if result.noTextMatch || !result.hasAnchor}
					<p class="result-summary">
						Insufficient information from the description. Mention a component such as GPU or SSD and what you can observe, such as a black screen or slow reads.
						{#if result.hasAnchor}Results below use the selected context.{/if}
					</p>
				{/if}
				{#if result.modules.length || result.symptoms.length || result.cues.length}
					<div class="result-block">
						<h3>Matched phrases</h3>
						<ul class="findings">
							{#each result.modules as match}<li><strong>{getHardwareModule(match.id)?.name}</strong> · “{match.phrase}”</li>{/each}
							{#each result.symptoms as match}<li><strong>{getSymptom(match.id)?.title}</strong> · “{match.phrase}”</li>{/each}
							{#each result.cues as match}<li><strong>{cueLabels[match.id]}</strong> · “{match.phrase}”</li>{/each}
						</ul>
					</div>
				{/if}
				{#if result.hypotheses.length}
					<div class="result-block">
						<h3>Possible causes</h3>
						<ul class="hypotheses">
							{#each result.hypotheses.slice(0, 5) as entry}
								<li>
									<strong>{entry.failure.title}</strong>
									<span>{evidenceLabels(entry.matchedModules, entry.matchedSymptoms, entry.matchedCues)}{entry.selected ? " · selected hypothesis" : ""}</span>
									<small>{entry.failure.diagnosticIndicators[0]}</small>
								</li>
							{/each}
						</ul>
					</div>
				{/if}
			{/if}
		</aside>
	</section>
	{#if result?.hasAnchor}
		<section class="next-section" aria-label="Related cases">
			<div class="section-heading">
				<div><h2>Related cases</h2><p>Ranked by shared symptoms, modules and conditions. These examples are synthetic.</p></div>
				<a href={`${base}/case-explorer/`} class="secondary">Browse cases ↗</a>
			</div>
			<div class="mini-case-grid">
				{#each result.cases.slice(0, 4) as entry}
					<a class="mini-case" href={`${base}/case-explorer/?case=${entry.item.id}${entry.matchedModules[0] ? `&module=${entry.matchedModules[0]}` : ""}${entry.matchedSymptoms[0] ? `&symptom=${entry.matchedSymptoms[0]}` : ""}`}>
						<span>{entry.item.sourceType}</span>
						<strong>{entry.item.title}</strong>
						<small>{evidenceLabels(entry.matchedModules, entry.matchedSymptoms, entry.matchedCues) || "Selected hypothesis"}</small>
					</a>
				{:else}
					<div class="empty">No related cases were found in the current knowledge base.</div>
				{/each}
			</div>
		</section>
	{/if}
	<footer class="diagnosis-footer">Descriptions are processed in this browser. Use the results to guide further checks. Disconnect power before touching internal components. <a href={`${base}/`}>EE Intelligence dashboard</a></footer>
</div>

<style>
	.diagnosis-shell { --diag-bg: #071017; --diag-panel: #0b1720; --diag-line: rgba(151,203,216,.16); --diag-line-strong: rgba(117,210,224,.42); --diag-ink: #d9edf0; --diag-muted: #8aa4aa; --diag-cyan: #75d2e0; --diag-amber: #e2ae62; --diag-red: #ef716d; width: min(1240px, calc(100% - 2rem)); margin: 0 auto; padding: 1.3rem 0 3.5rem; color: var(--diag-ink); }.diagnosis-shell :is(button,a,input,select,textarea):focus-visible { outline: 2px solid var(--diag-cyan); outline-offset: 3px; }.diagnosis-header { display: flex; justify-content: space-between; gap: 1rem; align-items: start; padding-bottom: 1.3rem; border-bottom: 1px solid var(--diag-line); }.eyebrow { color: var(--diag-cyan); font: 700 .63rem ui-monospace, monospace; letter-spacing: .13em; }.diagnosis-header h1 { margin: .45rem 0 .35rem; font-size: clamp(2.2rem, 5vw, 3.8rem); letter-spacing: -.06em; }.diagnosis-header p { max-width: 44rem; margin: 0; color: var(--diag-muted); font-size: .92rem; line-height: 1.5; }.header-links { display: grid; justify-items: end; gap: .6rem; }.header-links a, .diagnosis-footer a { color: var(--diag-cyan); font: 700 .66rem ui-monospace, monospace; text-decoration: none; }.invalid-notice { border-left: 2px solid var(--diag-red); background: rgba(239,113,109,.08); font-size: .7rem; }.invalid-notice span { color: var(--diag-muted); }.diagnosis-grid { margin-top: 1rem; display: grid; grid-template-columns: minmax(0, .92fr) minmax(20rem, 1.08fr); gap: 1rem; align-items: start; }.panel { border: 1px solid var(--diag-line); background: linear-gradient(135deg, rgba(14,31,42,.96), rgba(7,16,23,.98)); padding: 1rem; }.panel-heading, .section-heading { display: flex; justify-content: space-between; gap: .8rem; align-items: start; }.panel-heading h2, .section-heading h2 { margin: .4rem 0 0; font-size: 1.2rem; }.result-state { color: var(--diag-cyan); font: 700 .59rem ui-monospace, monospace; letter-spacing: .08em; }.result-state { color: var(--diag-amber); }.context-form { display: grid; gap: .7rem; margin-top: 1rem; }.context-form label { display: grid; gap: .35rem; color: var(--diag-muted); font-size: .83rem; }.context-form select, .context-form textarea { border: 1px solid #708890; padding: .65rem; background: var(--diag-bg); color: var(--diag-ink); font-size: .9rem; min-width: 0; color-scheme: dark; }.context-form textarea { min-height: 6.5rem; resize: vertical; line-height: 1.45; }.run-button { display: flex; justify-content: space-between; align-items: center; width: 100%; margin-top: 1rem; border: 1px solid var(--diag-cyan); padding: .62rem .7rem; background: var(--diag-cyan); color: #061017; font: 700 .67rem ui-monospace, monospace; cursor: pointer; }.result-lede { margin: .9rem 0; color: var(--diag-muted); font-size: .9rem; line-height: 1.5; }.result-block { margin-top: 1rem; padding-top: .8rem; border-top: 1px solid var(--diag-line); }.block-heading { display: flex; justify-content: space-between; gap: .5rem; align-items: baseline; }.block-heading h3 { margin: 0; font-size: .8rem; }.block-heading span { color: var(--diag-muted); font: .58rem ui-monospace, monospace; }.result-tags { display: flex; flex-wrap: wrap; gap: .35rem; margin-top: .5rem; }.result-tags a { border: 1px solid var(--diag-line); padding: .35rem .45rem; color: var(--diag-cyan); font-size: .63rem; text-decoration: none; }.result-block ul { display: grid; gap: .45rem; margin: .55rem 0 0; padding-left: 1rem; color: var(--diag-muted); font-size: .68rem; line-height: 1.45; }.result-block li::marker { color: var(--diag-cyan); }.safety-copy { margin: .55rem 0 0; color: var(--diag-muted); font-size: .83rem; line-height: 1.5; }.next-section { margin-top: 1.8rem; }.section-heading p { margin: .35rem 0 0; color: var(--diag-muted); font-size: .74rem; }.secondary { display: flex; justify-content: space-between; gap: .5rem; align-items: center; border: 1px solid var(--diag-line-strong); padding: .55rem .65rem; color: var(--diag-cyan); font: 700 .64rem ui-monospace, monospace; text-decoration: none; white-space: nowrap; }.mini-case-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: .5rem; margin-top: .8rem; }.mini-case { display: grid; gap: .35rem; min-height: 6rem; padding: .65rem; border: 1px solid var(--diag-line); background: var(--diag-panel); color: var(--diag-ink); text-decoration: none; }.mini-case:hover { border-color: var(--diag-cyan); background: rgba(117,210,224,.06); }.mini-case span, .mini-case small { color: var(--diag-muted); font: .58rem ui-monospace, monospace; }.mini-case strong { font-size: .7rem; line-height: 1.3; }.empty { grid-column: 1/-1; padding: 1rem; border: 1px dashed var(--diag-line-strong); color: var(--diag-muted); font-size: .7rem; }.diagnosis-footer { margin-top: 1.4rem; padding-top: .75rem; border-top: 1px solid var(--diag-line); color: var(--diag-muted); font: .6rem ui-monospace, monospace; }
	.diagnosis-shell { padding: 1.3rem 1.3rem 3.5rem; box-sizing: border-box; border: 1px solid rgba(117,210,224,.15); background: radial-gradient(circle at 12% 0%, rgba(35,93,112,.18), transparent 36%), var(--diag-bg); }
	@media (max-width: 800px) { .diagnosis-header { align-items: start; flex-direction: column; }.header-links { justify-items: start; }.diagnosis-grid { grid-template-columns: 1fr; }.mini-case-grid { grid-template-columns: repeat(2, 1fr); } }
	@media (max-width: 560px) { .diagnosis-shell { width: min(100% - 1rem, 760px); }.panel-heading, .section-heading { display: grid; }.secondary { justify-self: start; }.mini-case-grid { grid-template-columns: 1fr; } }

	.context-form label small { margin-inline-start: .2rem; font-size: .76em; }
	.context-form textarea::placeholder { color: var(--diag-muted); opacity: 1; }
	.context-form label:first-child { margin-bottom: .2rem; }
	.run-button { min-height: 2.8rem; font-size: .82rem; }
	.findings { display: grid; gap: .42rem; }
	.findings li { overflow-wrap: anywhere; }
	.findings strong, .hypotheses strong { color: var(--diag-ink); }
	.result-summary { font-size: .9rem; color: var(--diag-muted); line-height: 1.5; margin-top: .8rem; }
	.result-block .hypotheses { list-style: none; padding: 0; }
	.hypotheses li { padding: .6rem .65rem; background: var(--diag-panel); border-left: 2px solid var(--diag-amber); }
	.hypotheses span, .hypotheses small { display: block; margin-top: .25rem; }
	.mini-case strong { font-size: .83rem; }
	.mini-case small { font: .72rem/1.4 system-ui, sans-serif; }
	@media (max-width: 560px) {
		.diagnosis-shell { width: calc(100% - 1rem); padding-inline: .7rem; }
		.diagnosis-header h1 { font-size: 2rem; }
	}
</style>
