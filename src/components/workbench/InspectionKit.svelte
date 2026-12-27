<script lang="ts">
import Offline from "./Offline.svelte";
import "./workbench.css";
</script>
<section class="wb card-base" data-pagefind-body>
  <div class="wb-top"><a href="/tools/" data-no-swup>← All tools</a><span class="wb-mark">PC / Offline kit</span></div>
  <h1>PC inspection kit</h1>
  <p>Turn existing exports into three printable reports: a PC checklist, a two-slot RAM test matrix and a comparison across inspections. No hardware scan, remote access or installer.</p>
  <Offline kit="inspection"/>
  <h2>Run the example</h2>
  <ol>
    <li>Install Python 3.11 or newer with the <code>python</code> command on Windows. The web edition contains Python source, not an interpreter or EXE.</li>
    <li>Extract the entire ZIP to a writable folder. Open PowerShell there and check the included files:</li>
  </ol>
  <pre>python -I -B -X utf8 kit.py --check
python -I -B -X utf8 kit.py --demo</pre>
  <p>Or double-click <code>Start.cmd</code>. Before you add an input folder, this runs the synthetic demo. Open the three HTML reports in <code>reports/run-001/</code>. Later runs use new numbered folders.</p>
  <h2 class="mt-4">Use your own exports</h2>
  <p>Copy only the templates you need from <code>examples/</code> into a new <code>input/</code> folder. Replace the sample values, then run <code>Start.cmd</code> again. Once that folder exists the launcher no longer falls back to demo data.</p>
  <div class="wb-table"><table><thead><tr><th>Input</th><th>Report</th></tr></thead><tbody>
    <tr><td>pc.json</td><td>Specifications, disk health and benchmarks</td></tr>
    <tr><td>ram.json or ram.csv</td><td>Stick / slot observations and next check</td></tr>
    <tr><td>review.json</td><td>Compare two or more dated inspections</td></tr>
  </tbody></table></div>
  <p class="wb-guide">Keep your inputs and generated reports private. Review free text manually before sharing. Checksums detect file changes, not publisher identity.</p>
  <a href="/products/benchline/" data-no-swup>Open the browser inspection bench →</a>
</section>
