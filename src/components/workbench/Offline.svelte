<script lang="ts">
import { releases } from "@/lib/workbench/downloads";
export let kit: keyof typeof releases;
$: item = releases[kit];
$: href = "/offline-kits/" + item.name;
</script>
<div class="wb-guide">
  <div class="wb-top">
    <strong>{kit==="inspection"?"Windows · Python 3.11+":"Offline · Browser"} / ZIP</strong>
    <small>{(item.size/1024).toFixed(1)} KiB · {item.files} files</small>
  </div>
  <div class="wb-row">
    <a class="wb-chip" data-no-swup download={item.name} {href}>Download {kit==="inspection"?"inspection":"subtitle"} kit ↓</a>
    <a href={href+".sha256"} download={item.name+".sha256"} data-no-swup>SHA-256</a>
  </div>
  <small class="kit-hash">{item.sha256}</small>
</div>
<style>.kit-hash{display:block;font-size:.72rem;overflow-wrap:anywhere;margin-top:.8rem}</style>
