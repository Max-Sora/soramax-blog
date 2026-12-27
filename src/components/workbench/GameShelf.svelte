<script lang="ts">
import { games } from "@/lib/arcade/games";
export let compact = false;
</script>

<section class:compact class="arcade" aria-label="Games and simulations">
  {#if compact}
    <div class="rail"><strong>Games & simulations</strong><a href="/games/" data-no-swup>All games →</a></div>
  {/if}
  <div class="shelf">
    {#each games as game, i}
      <a href={game.href} class={game.id} data-astro-reload data-no-swup>
        <div class="poster">
          <svg viewBox="0 0 204 82" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round">
            {#if i===0}
              <path d="M6 72h192M37 62V44h-9l18-15 21 15h-9v18M147 62V33h-7l16-11 17 11h-6v29M79 70V17h48v53M87 17v-7h29v7" opacity=".65"/>
              <path d="M108 22 89 46h12l-3 17 19-25h-13z" fill="currentColor"/>
              <path d="M8 29h20l6-7h35m65 24h11M166 38h28m-162 14H11m154 3h22" stroke-dasharray="6 4"/>
            {:else if i===1}
              <g stroke-linecap="round"><path d="M4 19h40v28h19m-59 9h22v10h37M145 41h31V21h22M80 22h23a19 19 0 0 1 0 38H80zM63 47V33h17m-17 33V50h17M131 41h14"/>
              <circle cx="126" cy="41" r="4"/><circle cx="44" cy="19" r="4" fill="currentColor"/>
              <path d="M145 62h14V48h11v14h12V48h15" opacity=".55"/></g>
            {:else if i===2}
              <path d="M7 65h191M35 65l21-18h93l20 18M101 45v20M14 40Q55-7 92 44T165 20" stroke-dasharray="5 4"/>
              <path d="M143 52l-14 19-6-4 14-20" stroke-width="4"/>
              <ellipse cx="151" cy="34" rx="16" ry="23" transform="rotate(36 151 34)" fill="currentColor"/>
              <circle cx="79" cy="29" r="6" fill="#fff" stroke="none"/>
            {:else}
              {#each [19,78,137] as x,j}
                <g transform={"translate("+x+",0)"}>
                  <path d="M0 71V14h46v57Z" opacity=".65"/>
                  {#each [22,36,50] as y,r}
                    <path d={"M6 "+y+"h34v9H6Z"} opacity={r+j===3?1:.45}/>
                    <circle cx="34" cy={y+4.5} r="1.3" fill="currentColor"/>
                  {/each}
                </g>
              {/each}
            {/if}
          </svg>
          <span>{game.genre} / 0{i+1}</span>
        </div>
        <div class="label">
          <strong>{game.title}</strong><span lang="zh-CN">{game.cn}</span>
          {#if !compact}<p>{game.purpose}</p>{/if}
          <div class="play"><small>{game.length}</small><b>Play ↗</b></div>
        </div>
      </a>
    {/each}
  </div>
  {#if !compact}
    <p class="note">Chinese game interfaces · Keyboard or touch · No account needed</p>
    {#each games as game}
      <details>
        <summary>{game.title} / Controls & saves</summary>
        <ol>{#each game.steps as step}<li>{step}</li>{/each}</ol>
        <p lang="zh-CN">{game.save}</p>
        <a href={game.href} data-no-swup>Play {game.title} →</a>
      </details>
    {/each}
  {/if}
</section>

<style>
  .arcade {--wb-ink:var(--content-primary);--wb-line:var(--line-divider);--wb-fill:var(--card-bg);--wb-muted:var(--content-meta);--wb-accent:var(--primary);margin:1.25rem 0;color:var(--wb-ink);container-type:inline-size}
  .rail,.play {display:flex;align-items:center;justify-content:space-between;gap:.5rem;flex-wrap:wrap}
  .rail {font-size:.96rem;line-height:1.5;margin-bottom:.65rem}
  .rail a,details a {color:var(--wb-accent);font-size:.88rem;font-weight:650}
  .shelf {display:grid;gap:.9rem;grid-template-columns:repeat(2,minmax(0,1fr))}
  .shelf a {display:flex;flex-direction:column;min-width:0;border:1px solid var(--wb-line);border-radius:10px;overflow:hidden;color:inherit;background:var(--wb-fill);text-decoration:none}
  .shelf a:hover,.shelf a:focus-visible {border-color:var(--wb-accent);outline:2px solid var(--wb-accent);outline-offset:2px}
  .last-light {--sky:#172644;--lit:#ffcc6d}
  .pulse-run {--sky:#113d43;--lit:#77ebc4}
  .landing-club {--sky:#20273e;--lit:#ff9765}
  .night-shift {--sky:#152940;--lit:#9dcffe}
  .poster {background:linear-gradient(125deg,var(--sky),#0b1421);color:var(--lit);position:relative;padding:1.6rem .2rem .5rem}
  .poster:before {position:absolute;inset:0;content:"";background:radial-gradient(currentColor .65px,transparent .9px) 0 0/11px 11px;opacity:.2}
  .poster svg {display:block;width:100%;height:clamp(72px,23cqi,130px)}
  .poster span {position:absolute;top:.6rem;left:.75rem;font:600 .68rem/1.3 Consolas,monospace;text-transform:uppercase;letter-spacing:.07em}
  .label {padding:.9rem;display:flex;flex:1;flex-direction:column;gap:.3rem}
  .label strong {font-size:1.2rem;line-height:1.3;letter-spacing:-.025em}
  .label span {color:var(--wb-muted);font-size:.84rem}
  .play {padding-top:.65rem;margin-top:auto;color:var(--wb-accent);font-size:.85rem;border-top:1px solid var(--wb-line)}
  .play small {font-size:.72rem}
  .label p {padding:.35rem 0 .8rem}
  .compact .poster svg {height:clamp(56px,11cqi,92px)}
  .compact .label {padding:.65rem;gap:.25rem}
  .compact .label strong {font-size:1rem}
  .compact .play {margin-top:.35rem;padding-top:.45rem}
  .note,details {padding:.85rem 0}
  details {border-top:1px solid var(--wb-line)}
  summary {font-weight:650;cursor:pointer}
  @container (min-width:760px) {.compact .shelf {grid-template-columns:repeat(4,minmax(0,1fr))}}
  @container (max-width:480px) {
    .shelf {grid-template-columns:1fr;gap:.7rem}
    .compact .shelf {grid-template-columns:repeat(2,minmax(0,1fr));gap:.55rem}
    .compact .poster span {font-size:.58rem;left:.45rem}
    .compact .play small {display:none}
  }
</style>
