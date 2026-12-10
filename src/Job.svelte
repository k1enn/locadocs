<script lang="ts">
  import { flow } from './Convert.svelte'
  import type { Job } from './convert'
  import { extsOf, kindOf } from './kind'
  import { bytes, save } from './files'
  import { confetti } from './confetti'

  let { job, dragging }: { job: Job; dragging: boolean } = $props()

  let files = $state<File[]>([])
  let done = $state<File[] | null>(null)
  let busy = $state(false)
  let status = $state('')
  let progress = $state<{ frac: number; label: string } | null>(null)

  const accept = $derived(extsOf(job.from))
  const verb = $derived(job.id === 'merge' || job.id === 'img-pdf' ? 'Merge' : 'Convert')

  async function add(list?: FileList | null) {
    const picked = [...(list ?? [])]
    const ok = await Promise.all(picked.map(async (f) => job.from.includes((await kindOf(f))!)))
    const bad = picked.filter((_, i) => !ok[i])
    files.push(...picked.filter((_, i) => ok[i]))
    done = null
    status = bad.length ? `Skipped ${bad.map((f) => f.name).join(', ')}: not ${job.from.join(' or ')}` : ''
  }

  async function run(btn: HTMLElement) {
    busy = true
    status = ''
    progress = { frac: 0, label: `Working on ${files.length} file${files.length > 1 ? 's' : ''}…` }
    try {
      const out = await job.run([...files], (frac, label) => (progress = { frac, label }))
      save(out)
      if (out.length) {
        const r = btn.getBoundingClientRect()
        confetti(r.left + r.width / 2, r.top, { n: 80, power: 10, up: 6 })
      }
      done = out
      status = out.length ? '' : 'Nothing made, the conversion was cancelled.'
    } catch (e) {
      status = e instanceof Error ? e.message : String(e)
    } finally {
      busy = false
      progress = null
    }
  }

  const reset = () => {
    files = []
    done = null
    status = ''
  }
</script>

<svelte:window ondrop={(e) => add(e.dataTransfer?.files)} />

<section class="sheet tool">
  <a class="back" href="#convert">← All tools</a>
  {@render flow(job)}
  <h1>{job.title}</h1>
  <p class="note">{job.note}</p>

  {#if done?.length}
    <ul class="files">
      {#each done as f}
        <li>
          <span class="chip">{f.name.split('.').pop()}</span>
          <span class="fname">{f.name}</span>
          <span class="meta">{bytes(f.size)}</span>
          <button class="btn quiet" onclick={() => save([f])}>Save again</button>
        </li>
      {/each}
    </ul>
    <button class="btn" onclick={reset}>Convert more</button>
  {:else}
    <div class="drop" class:over={dragging}>
      <p class="big">{dragging ? 'Let go, I got it ♡' : 'Drop files here'}</p>
      <p>or <label class="btn">Choose files<input class="sr" type="file" {accept} multiple onchange={(e) => add(e.currentTarget.files)} /></label></p>
    </div>

    {#if files.length}
      <ul class="files">
        {#each files as f, i}
          <li>
            <span class="chip">{f.name.split('.').pop()}</span>
            <span class="fname">{f.name}</span>
            <span class="meta">{bytes(f.size)}</span>
            <button class="x" aria-label="Remove {f.name}" disabled={busy} onclick={() => files.splice(i, 1)}>×</button>
          </li>
        {/each}
      </ul>
      <button class="btn" disabled={busy} onclick={(e) => run(e.currentTarget)}>{verb} {files.length} file{files.length > 1 ? 's' : ''}</button>
    {/if}
  {/if}

  {#if progress}
    <label class="progress">
      <span class="plabel">{progress.label}</span>
      <span class="pct" aria-hidden="true">{Math.round(progress.frac * 100)}%</span>
      <progress max="1" value={progress.frac}></progress>
    </label>
  {/if}
  <p class="status" role="status">{status}</p>
</section>

<style>
  .tool { display: flex; flex-direction: column; align-items: flex-start; gap: 0.5rem; padding: 24px 28px; }
  .back { font-size: 0.9rem; color: var(--cocoa-soft); }
  h1 { margin: 0; font-size: clamp(1.4rem, 3vw, 1.9rem); color: var(--pink-ink); line-height: 1.3; }
  p { margin: 0; }
  .note { color: var(--cocoa-soft); }

  .drop {
    align-self: stretch;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.4rem;
    margin: 0.8rem 0;
    padding: 32px 16px;
    text-align: center;
    border: 3px dashed var(--pink-200);
    border-radius: var(--round);
    transition: background 0.2s, border-color 0.2s;
  }
  .drop.over { background: var(--pink-50); border-color: var(--pink-400); border-style: solid; }
  .big { font-size: 1.4rem; font-weight: 700; color: var(--pink-ink); }

  .files { align-self: stretch; max-width: 40rem; margin: 0.4rem 0; padding: 0; list-style: none; }
  .files li { display: flex; align-items: center; gap: 0.7rem; padding: 0.3rem 0.6rem; border-radius: 14px; }
  .files li:hover { background: var(--pink-50); }
  .chip { flex: none; min-width: 3.6em; padding: 0.1em 0.9em; border-radius: 999px; background: var(--pink-100); text-align: center; font-size: 0.75rem; font-weight: 700; text-transform: uppercase; }
  .fname { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .meta { flex: none; font-size: 0.82rem; color: var(--cocoa-soft); }
  .x { flex: none; width: 2rem; height: 2rem; border: 0; border-radius: 50%; background: none; color: var(--cocoa-soft); font: inherit; font-size: 1.2rem; line-height: 1; cursor: pointer; }
  .x:hover { color: var(--pink-ink); }
  .progress { align-self: stretch; max-width: 40rem; display: grid; grid-template-columns: 1fr auto; gap: 0.3rem 0.8rem; font-size: 0.92rem; }
  .plabel { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pct { font-weight: 700; color: var(--pink-ink); font-variant-numeric: tabular-nums; }
  progress { grid-column: 1 / -1; width: 100%; height: 14px; appearance: none; border: 2px solid var(--pink-200); border-radius: 999px; background: var(--pink-50); overflow: hidden; }
  progress::-webkit-progress-bar { background: var(--pink-50); }
  progress::-webkit-progress-value { background: var(--candy); background-size: 16px 16px; border-radius: 999px; animation: candy 0.6s linear infinite; }
  progress::-moz-progress-bar { background: var(--candy); background-size: 16px 16px; border-radius: 999px; animation: candy 0.6s linear infinite; }
  progress { --candy: linear-gradient(45deg, rgb(255 255 255 / 0.4) 25%, transparent 25% 50%, rgb(255 255 255 / 0.4) 50% 75%, transparent 75%), var(--pink-400); }
  @keyframes candy { to { background-position: 16px 0; } }
  .status:empty { display: none; }
  .status { padding: 0.2em 0.9em; border-radius: 14px; background: var(--butter); font-size: 0.92rem; }
</style>
