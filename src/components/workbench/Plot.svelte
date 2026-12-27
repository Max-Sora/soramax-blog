<script lang="ts">
import { precise, type Series } from "@/lib/workbench/measure";
export let series: Series[];
$: xs = series.flatMap((t) => t.points.map((p) => p[0]));
$: ys = series.flatMap((t) => t.points.map((p) => p[1]));
$: left = Math.min(...xs);
$: bottom = Math.min(...ys);
$: dx = Math.max(...xs) - left;
$: dy = Math.max(...ys) - bottom;
$: coords = series.map((t) =>
	t.points
		.map(
			([x, y]) =>
				(8 + 584 * ((x - left) / dx)).toFixed(2) +
				"," +
				(dy ? 192 - 184 * ((y - bottom) / dy) : 100).toFixed(2),
		)
		.join(" "),
);
</script>
<figure class="wb-plot">
  <figcaption>{#each series as t}<span>{t.name}</span>{/each}</figcaption>
  <small>{precise(bottom+dy)} V</small>
  <svg viewBox="0 0 600 200" role="img" aria-label="Voltage over time; channel A is solid, channel B is dashed">
    {#each [0,1,2,3,4,5] as i}
      <path d={"M"+(8+i*116.8)+" 8V192 M8 "+(8+i*36.8)+"H592"} stroke="currentColor" opacity=".16" />
    {/each}
    {#each coords as points,i}
      <polyline {points} fill="none" stroke={i?"#ffbe68":"#6de2e8"} stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-dasharray={i?"6 4":undefined}/>
    {/each}
  </svg>
  <div class="wb-top"><small>{precise(bottom)} V</small><small>{precise(left)} to {precise(left+dx)} s</small></div>
</figure>
