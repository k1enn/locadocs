<script lang="ts" module>
  import { jobs, tags, type Job, type Tag } from './convert'

  export { flow }
  const tint: Record<Tag, string> = { PDF: 'var(--pink-100)', Office: 'var(--mint)', Images: 'var(--butter)', Data: 'var(--lavender)' }

  // Module state so the chosen filter survives a trip into a tool and back.
  let tag = $state<Tag | null>(null)
</script>

{#snippet flow(j: Job)}
  <span class="flow" style:--tint={tint[j.tag]}><span class="kind">{j.from.join(' / ')}</span>→<span class="kind">{j.to}</span></span>
{/snippet}

<section class="sheet page">
  <h1>Convert anything ♡</h1>
  <p class="note">Files never leave ur device.</p>

  <div class="chips">
    <button class="chip" aria-pressed={tag === null} onclick={() => (tag = null)}>All</button>
    {#each tags as t (t)}
      <button class="chip" style:--tint={tint[t]} aria-pressed={tag === t} onclick={() => (tag = t)}>{t}</button>
    {/each}
  </div>

  <ul class="grid">
    {#each jobs.filter((j) => !tag || j.tag === tag) as j, i (j.id)}
      <li style:--i={i}>
        <a class="card" href="#convert/{j.id}" style:--tint={tint[j.tag]}>
          {@render flow(j)}
          <b>{j.title}</b>
          <span class="desc">{j.note}</span>
        </a>
      </li>
    {/each}
  </ul>
</section>

<style>
  .page { padding: 24px 28px; }
  h1 { margin: 0; font-size: clamp(1.4rem, 3vw, 1.9rem); color: var(--pink-ink); }
  .note { margin: 0; color: var(--cocoa-soft); font-size: 0.9rem; }

  .chips { display: flex; flex-wrap: wrap; gap: 8px; margin: 1rem 0 1.2rem; }
  .chip {
    padding: 0.15em 1em;
    border: 2px solid var(--pink-200);
    border-radius: 999px;
    background: #fff;
    color: var(--cocoa);
    font: inherit;
    font-size: 0.9rem;
    font-weight: 700;
    cursor: pointer;
    transition: transform 0.25s var(--spring), border-color 0.15s;
  }
  .chip:hover { border-color: var(--pink-400); transform: translateY(-2px); }
  .chip:active { transform: scale(0.94); }
  .chip[aria-pressed='true'] { background: var(--tint, var(--pink-400)); border-color: var(--pink-400); }
  .chip:first-child[aria-pressed='true'] { color: #fff; }

  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr)); gap: 14px; margin: 0; padding: 0; list-style: none; }
  /* capped so the last card starts within 300ms */
  .grid li { animation: pop 0.35s var(--spring) backwards; animation-delay: calc(min(var(--i), 12) * 25ms); }
  @keyframes pop { from { opacity: 0; transform: translateY(10px) scale(0.94); } }
  .card {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    height: 100%;
    padding: 14px 16px;
    border: 2px solid var(--tint);
    border-radius: 18px;
    background: #fff;
    color: var(--cocoa);
    text-decoration: none;
    transition: transform 0.3s var(--spring), box-shadow 0.15s, background 0.15s;
  }
  .card:hover { transform: translateY(-3px) scale(1.015); box-shadow: var(--shadow); background: var(--pink-50); }
  .card:active { transform: scale(0.98); }
  .card b { color: var(--pink-ink); }
  .desc { color: var(--cocoa-soft); font-size: 0.88rem; line-height: 1.5; }
  .flow { display: flex; align-items: center; gap: 6px; color: var(--cocoa-soft); font-size: 0.8rem; }
  .kind { padding: 0 0.7em; text-transform: uppercase; border-radius: 999px; background: var(--tint); color: var(--cocoa); font-weight: 700; }
</style>
