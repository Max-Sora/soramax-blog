<script lang="ts">
import { kits } from "@/lib/workbench/sampling/kits";
export let active: string;
const entries = [
	...kits.map((k, i) => [
		k.id,
		["Scope", "ADC spectrum", "UART events"][i],
		"/tools/ee-intelligence/" + k.id + "/",
	]),
	["waveform", "Waveform", "/products/waveform-bench/"],
	["dma", "DMA", "/products/serial-scope/"],
	["engineering-lab", "ADC bias", "/products/adc-calibration/engineering-lab/"],
];
</script>
<nav class="wb-row" aria-label="Sampling experiments">
  {#each entries as [id,title,href]}
    <a class="wb-chip" aria-current={active===id?"page":undefined} data-no-swup {href}>{title}</a>
  {/each}
</nav>
<style>
  .wb-row a[aria-current=page] {box-shadow:inset 0 -3px #b8893c;border-color:var(--wb-accent)}
</style>
