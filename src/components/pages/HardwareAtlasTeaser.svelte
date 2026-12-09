<script lang="ts">
import {
	getHardwareModule,
	getSymptom,
	type HardwareModuleId,
} from "@/lib/ee-intelligence/hardware";
import HardwareChassis from "./HardwareChassis.svelte";

const tools = "/tools/ee-intelligence";
const modules = [
	{ id: "cpu", label: "CPU" },
	{ id: "gpu", label: "GPU" },
	{ id: "ram", label: "RAM" },
	{ id: "storage", label: "SSD" },
	{ id: "fans", label: "Case Fans" },
] as const;
let selected: HardwareModuleId = "gpu";
$: active = getHardwareModule(selected);
</script>

<section id="interactive-atlas" class="teaser" aria-labelledby="interactive-atlas-title">
	<header>
		<div>
			<p class="label"><span aria-hidden="true"></span> Interactive demo · Try it</p>
			<h2 id="interactive-atlas-title">Interactive Hardware Atlas Preview</h2>
		</div>
		<p class="hint">Click any component to explore possible failures.</p>
	</header>
	<div class="workspace">
		<div class="model">
			<HardwareChassis {selected} onSelect={(id) => (selected = id)} preview />
			<div class="selectors" role="group" aria-label="Preview components">
				{#each modules as module}
					<button type="button" aria-pressed={selected === module.id} on:click={() => (selected = module.id)}>
						{module.label}
					</button>
				{/each}
			</div>
		</div>
		<div class="inspector" data-testid="preview-inspector">
			<div aria-live="polite">
				<p class="label">Module Inspector</p>
				<h3>{active?.name} <small>{active?.nameZh}</small></h3>
				<p class="description">{active?.simpleDescription}</p>
			</div>
			<h4>Common symptoms</h4>
			<ul>
				{#each active?.symptomIds.slice(0, 3) ?? [] as id}
					<li><a href={`${tools}/case-explorer/?module=${selected}&symptom=${id}`}>{getSymptom(id)?.title}</a></li>
				{/each}
			</ul>
			<div class="actions">
				<a class="open" href={`${tools}/hardware-atlas/?module=${selected}`}>Open full Atlas <span aria-hidden="true">↗</span></a>
				<a href={`${tools}/diagnosis/?module=${selected}`}>Try Diagnosis <span aria-hidden="true">→</span></a>
			</div>
		</div>
	</div>
</section>

<style>
	.teaser { scroll-margin-top: 6rem; padding: clamp(.8rem, 2.5vw, 1.5rem); border: 1px solid var(--ee-line); border-radius: 1rem; background: var(--ee-surface); }
	header { display: flex; justify-content: space-between; align-items: end; flex-wrap: wrap; gap: .35rem 1rem; margin-bottom: .9rem; }
	h2 { margin: .35rem 0 0; font-size: clamp(1.3rem, 2.6vw, 2rem); line-height: 1.12; letter-spacing: -.035em; }
	.label { display: flex; align-items: center; gap: .5rem; margin: 0; color: var(--ee-accent); text-transform: uppercase; letter-spacing: .09em; font: 700 .73rem/1.3 ui-monospace, monospace; }
	.label span { width: .55rem; height: .55rem; border-radius: 50%; background: var(--ee-accent); animation: signal 2.8s ease-out 2; }
	@keyframes signal { 0%, 100% { box-shadow: 0 0 0 0 transparent; } 38% { box-shadow: 0 0 0 .29rem color-mix(in srgb, var(--ee-accent) 30%, transparent); } }
	.hint, .description { margin: 0; color: var(--ee-muted); font-size: .92rem; line-height: 1.55; }
	.workspace { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(16rem, .9fr); gap: .85rem; }
	.model { min-width: 0; padding: .65rem; color: #c0d8e4; border-radius: .7rem; background: radial-gradient(ellipse at 50% 45%, #193646, #0a1621 78%); }
	.model :global(svg) { max-height: 355px; }
	.selectors { display: flex; justify-content: center; flex-wrap: wrap; gap: .3rem; margin-top: .6rem; }
	button { padding: .25rem .63rem; min-height: 2.75rem; border: 1px solid #698595; border-radius: .35rem; background: #152835; color: #e0eef5; font: 700 .74rem ui-monospace, monospace; cursor: pointer; }
	button[aria-pressed="true"], button:hover { border-color: #72f2df; color: #9dfce9; background: #21443f; }
	.inspector { display: flex; flex-direction: column; min-width: 0; padding: clamp(.9rem, 2.4vw, 1.45rem); border: 1px solid var(--ee-line); border-radius: .7rem; background: var(--ee-raised); }
	h3 { margin: .5rem 0; font-size: clamp(1.45rem, 3.3vw, 2.25rem); letter-spacing: -.045em; }
	h3 small { color: var(--ee-muted); font-size: .7em; }
	h4 { margin: 1rem 0 .35rem; font-size: .82rem; }
	ul { display: flex; flex-wrap: wrap; gap: .3rem; margin: 0 0 .85rem; padding: 0; list-style: none; }
	li a { display: block; padding: .48rem .55rem; border: 1px solid var(--ee-line-strong); border-radius: .3rem; font-size: .78rem; }
	a { color: var(--ee-accent); text-decoration: none; }
	a:hover { text-decoration: underline; }
	.actions { display: flex; align-items: center; flex-wrap: wrap; gap: .35rem .9rem; margin-top: auto; font-size: .85rem; font-weight: 700; }
	.actions a { display: inline-flex; align-items: center; gap: .5rem; min-height: 2.75rem; }
	.open { padding: .5rem .75rem; border-radius: .4rem; background: var(--ee-accent); color: var(--ee-on-accent); }
	@media (max-width: 720px) { .workspace { grid-template-columns: minmax(0, 1fr); } }
	@media (max-width: 420px) { .model { padding: .4rem; } button { padding-inline: .49rem; } }
	@media (prefers-reduced-motion: reduce) { .label span { animation: none; } }
</style>
