<script lang="ts">
import {
	type HardwareModuleId,
	hardwareModules,
} from "@/lib/ee-intelligence/hardware";

export let selected: HardwareModuleId;
export let onSelect: (id: HardwareModuleId) => void;
export let preview = false;
export let faultIds: readonly HardwareModuleId[] = [];
export let highlightedIds: ReadonlySet<HardwareModuleId> | undefined =
	undefined;

const previewIds: HardwareModuleId[] = ["cpu", "gpu", "ram", "storage", "fans"];
const layers: HardwareModuleId[] = [
	"motherboard",
	"cpu",
	"cooling",
	"ram",
	"storage",
	"gpu",
	"psu",
	"display",
	"fans",
];
const parts = layers.flatMap((id) =>
	hardwareModules.filter((module) => module.id === id),
);

function activate(event: KeyboardEvent, id: HardwareModuleId) {
	if (event.key === "Enter" || event.key === " ") {
		event.preventDefault();
		onSelect(id);
	}
}
</script>

{#snippet fan(cx: number, cy: number, radius: number)}
	<g transform={`translate(${cx} ${cy}) scale(${radius / 27})`} class="fan">
		<circle r="27" />
		{#each [0, 60, 120, 180, 240, 300] as angle}
			<path d="M 1 -5 Q 4 -24 16 -18 Q 25 -11 7 1 Z" transform={`rotate(${angle})`} />
		{/each}
		<circle r="5" class="hub" />
	</g>
{/snippet}

<figure class="chassis-figure">
	<svg viewBox="0 0 600 462" role="group" aria-label="Interactive ATX PC chassis, viewed from the open side">
		<path d="M 48 49 Q 48 38 61 38 H 557 Q 571 38 571 52 V 431 Q 571 443 558 443 H 62 Q 48 443 48 430 Z" class="frame" />
		<path d="M 65 67 H 557 V 356 H 65 Z" class="interior" />
		<path d="M 65 357 H 553 V 438 H 65 Z" class="bay" />
		<path d="M 78 443 v 9 h 45 v -9 M 491 443 v 9 h 45 v -9" class="foot" />
		<path d="M 49 58 H 569 M 566 69 V 427 M 86 69 V 260 M 86 324 V 427" class="rail" />
		<text x="66" y="24" class="frame-label">REAR · EXHAUST</text>
		<text x="554" y="24" text-anchor="end" class="frame-label">FRONT · INTAKE</text>

		{#each parts as module (module.id)}
			{@const id = module.id}
			{@const { x, y, w, h } = module.visualPosition}
			{@const interactive = !preview || previewIds.includes(id)}
			<g
				transform={`translate(${x} ${y})`}
				class="part"
				class:interactive
				class:selected={selected === id}
				class:faulted={faultIds.includes(id)}
				class:dimmed={highlightedIds && !highlightedIds.has(id)}
				data-part={id}
				role={interactive ? "button" : undefined}
				tabindex={interactive ? 0 : undefined}
				aria-label={interactive ? `Select ${module.name}` : undefined}
				aria-pressed={interactive ? selected === id : undefined}
				on:click={interactive ? () => onSelect(id) : undefined}
				on:keydown={interactive ? (event) => activate(event, id) : undefined}
			>
				{#if id === "motherboard"}
					<rect width={w} height={h} rx="6" class="body pcb" />
					<path d="M 17 53 H 55 L 69 34 H 205 M 22 64 H 59 L 72 49 M 199 66 H 211 L 224 82 H 319 M 198 77 H 205 L 216 92 H 323 M 52 177 H 316 M 52 254 H 314 M 304 116 V 167 L 343 189 V 249" class="trace" />
					{#each [[14, 14], [352, 14], [14, 263], [352, 263], [212, 263]] as [cx, cy]}
						<circle {cx} {cy} r="3" class="screw" />
					{/each}
					<rect x="16" y="87" width="48" height="48" rx="3" class="detail" />
					<rect x="314" y="219" width="32" height="27" rx="2" class="detail" />
					<rect x="312" y="45" width="15" height="75" rx="2" class="detail" />
					<text x="351" y="264" text-anchor="end" class="micro">ATX BOARD</text>
				{:else if id === "cpu"}
					<rect width={w} height={h} rx="6" class="body socket" />
					<text x={w / 2} y="79" text-anchor="middle" class="part-label">CPU SOCKET</text>
				{:else if id === "cooling"}
					<rect width={w} height={h} rx="5" class="body heatsink" />
					<path d="M 11 8 V 55 M 19 8 V 55 M 27 8 V 55 M 76 8 V 55 M 84 8 V 55 M 92 8 V 55" class="trace" />
					{@render fan(51.5, 32, 24)}
				{:else if id === "ram"}
					<rect width={w} height={h} rx="4" class="body dimm-bank" />
					{#each [5, 23, 41, 59] as slot}
						<rect x={slot} y="6" width="14" height="111" rx="2" class:stick={slot === 23 || slot === 59} class="dimm" />
						<path d={`M ${slot + 2} 18 h 10 M ${slot + 2} 102 h 10`} class="trace" />
					{/each}
					<text x={w / 2} y="145" text-anchor="middle" class="part-label">RAM</text>
				{:else if id === "storage"}
					<rect width={w} height={h} rx="4" class="body drive" />
					<rect x="3" y="3" width="13" height={h - 6} rx="2" class="socket" />
					<path d="M 17 8 h 7 m -7 5 h 7 m -7 5 h 7 m -7 5 h 7 m -7 5 h 7" class="contacts" />
					<rect x="30" y="8" width="22" height="21" rx="2" class="detail" />
					<circle cx={w - 8} cy={h / 2} r="3" class="screw" />
					<text x="61" y="23" class="part-label">M.2 SSD</text>
				{:else if id === "gpu"}
					<path d="M 46 -6 H 223 V 3 H 46 Z" class="slot" />
					<path d="M 56 -3 H 189" class="contacts" />
					<rect width={w} height={h} rx="7" class="body gpu" />
					<path d="M 55 4 H 317 M 55 58 H 317" class="trace" />
					{@render fan(126, 31, 22)}
					{@render fan(191, 31, 22)}
					<text x="19" y="36" class="part-label">GPU</text>
					<text x={w - 15} y="36" text-anchor="end" class="micro">PCIe x16</text>
				{:else if id === "psu"}
					<rect width={w} height={h} rx="5" class="body power" />
					<path d="M 12 14 H 61 M 12 22 H 61 M 12 30 H 61 M 12 38 H 61" class="trace" />
					<text x="77" y="31" class="part-label">PSU</text>
					<text x={w - 11} y="31" text-anchor="end" class="micro">LOWER BAY</text>
				{:else if id === "display"}
					<rect width={w} height={h} rx="4" class="body bracket" />
					<path d="M 10 12 H 27 L 32 17 V 25 H 10 Z M 10 33 H 32 V 44 H 10 Z" class="ports" />
					<path d="M 40 1 V 55" class="trace" />
					<text x="-20" y="76" class="micro">GPU I/O</text>
				{:else}
					<rect width={w} height={h} rx="5" class="body mount" />
					<rect y="81" width={w} height={h} rx="5" class="body mount" />
					<rect x="-452" width={w} height={h} rx="5" class="body mount" />
					{@render fan(32.5, 32.5, 27)}
					{@render fan(32.5, 113.5, 27)}
					{@render fan(-419.5, 32.5, 27)}
					<text x="32.5" y="168" text-anchor="middle" class="micro">CASE FANS</text>
				{/if}
			</g>
		{/each}
		<path d="M 588 135 H 548 M 556 127 l -8 8 8 8 M 588 216 H 548 M 556 208 l -8 8 8 8 M 48 135 H 20 M 28 127 l -8 8 8 8" class="airflow" />
	</svg>
	<figcaption>Simplified ATX Layout — Educational Illustration</figcaption>
</figure>

<style>
	.chassis-figure { margin: 0; min-width: 0; }
	svg { display: block; width: 100%; max-height: 450px; }
	figcaption { margin-top: .3rem; text-align: center; color: inherit; font-size: .7rem; }
	text, .trace, .rail, .contacts, .airflow { pointer-events: none; }
	.frame { fill: #142732; stroke: #567283; stroke-width: 2; }
	.interior { fill: #0b1b27; stroke: #345363; }
	.bay { fill: #0c1620; stroke: #547480; }
	.foot { fill: #324f5e; }
	.rail { fill: none; stroke: #507082; stroke-width: 1.5; }
	.airflow { fill: none; stroke: #7fd8ed; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
	.frame-label, .part-label, .micro { fill: #e3f5fc; font: 700 15px ui-monospace, monospace; }
	.micro { fill: #b9d4df; font-size: 12px; }
	.body { stroke: #7298a8; stroke-width: 1.5; }
	.pcb { fill: #123936; stroke: #417e76; }
	.trace { stroke: #78aba7; stroke-width: 1; opacity: .67; fill: none; }
	.detail, .screw { fill: #142631; stroke: #72a09d; }
	.socket, .slot { fill: #2e3a4f; stroke: #9caad4; }
	.heatsink { fill: #304959; stroke-dasharray: 3 2; }
	.fan { pointer-events: none; }
	.fan circle { fill: #0d1d29; stroke: #7b9bad; }
	.fan path { fill: #4e7388; }
	.fan .hub { fill: #b4ced7; stroke: none; }
	.dimm-bank { fill: #183036; }
	.dimm { fill: #081a23; stroke: #507481; }
	.dimm.stick { fill: #285e58; stroke: #95c9b9; }
	.drive { fill: #25514d; }
	.contacts { fill: none; stroke: #e5bb74; stroke-width: 1.3; }
	.gpu { fill: #173c4c; }
	.mount { fill: #1c3343; stroke: #588399; }
	.power { fill: #242e3b; }
	.bracket { fill: #405465; }
	.ports { fill: #0a1720; stroke: #c2dce6; }
	.interactive { cursor: pointer; outline: none; }
	.interactive .body { transition: stroke .16s, fill .16s; }
	.interactive:hover .body, .interactive:focus-visible .body, .selected .body { stroke: #72f2df; stroke-width: 3; }
	.interactive:focus-visible .body { stroke: #fff; stroke-dasharray: 4 3; }
	.faulted .body { stroke: #ffc477; stroke-width: 3; }
	.dimmed { opacity: .55; }
	.part:not(.interactive) { pointer-events: none; }
	@media (prefers-reduced-motion: reduce) { .interactive .body { transition: none; } }
</style>
