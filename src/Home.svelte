<script lang="ts">
  import { untrack } from 'svelte'
  import { jobs } from './convert'
  import { kindOf, type Kind } from './kind'
  import { bytes, save } from './files'
  import { confetti } from './confetti'
  import Motif from './Motif.svelte'
  import { track } from './telemetry'
  import * as recent from './recent'

  let { early, dragging, active, onview }: { early: File[]; dragging: boolean; active: boolean; onview: (f: File) => void } = $props()

  // `to` is a job id, not the job: $state would proxy the object and break <select> matching
  type Row = { file: File; kind: Kind; to: string; state: 'ready' | 'busy' | 'done' | 'error'; err?: string; outs: File[] }
  let rows = $state<Row[]>([])
  // kept on the row, so removing a row removes its results; a merge keeps its 1 file on the first row
  const outs = $derived(rows.flatMap((r) => r.outs))
  let merge = $state(false)
  let busy = $state(false)
  let finished = $state(false)
  let status = $state('')
  let progress = $state<{ frac: number; label: string } | null>(null)
  let recents = $state<recent.Recent[]>([])

  const byId = new Map(jobs.map((j) => [j.id, j]))
  const joiner = byId.get('merge')!
  // the joiner takes many files at once, so it is the merge switch, not a per file choice
  const choices = (k: Kind) => jobs.filter((j) => j !== joiner && j.from.includes(k))
  const canMerge = $derived(rows.length > 1 && rows.every((r) => joiner.from.includes(r.kind)))
  const merging = $derived(merge && canMerge)
  const todo = $derived(merging ? rows.length : rows.filter((r) => r.to && r.state !== 'done').length)
  // a quarter of the bar per line, so the words move as the work does
  const cute = ['Picking strawberries…', 'Washing them gently…', 'Whipping the cream…', 'Tying the bow…']

  // IDB fails in some private modes; an empty list just hides the section.
  const refresh = () =>
    recent.list().then(
      (r) => (recents = r),
      () => (recents = []),
    )
  $effect(() => {
    if (active) refresh()
  })

  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
  const ago = (t: number) => {
    const s = (t - Date.now()) / 1000
    for (const [unit, n] of [
      ['day', 86400],
      ['hour', 3600],
      ['minute', 60],
    ] as const)
      if (-s >= n) return rtf.format(Math.round(s / n), unit)
    return 'just now'
  }

  async function add(list?: Iterable<File> | null) {
    const picked = [...(list ?? [])]
    const kinds = await Promise.all(picked.map(kindOf))
    const bad: string[] = []
    picked.forEach((file, i) => {
      const k = kinds[i]
      if (!k) return void bad.push(file.name)
      const to = choices(k)[0]
      to?.warm?.()
      rows.push({ file, kind: k, to: to?.id ?? '', state: 'ready', outs: [] })
    })
    finished = false
    status = bad.length ? `Skipped ${bad.join(', ')}: not a file locadocs knows.` : ''
  }
  // picked once, before the app loaded
  untrack(() => early.length && add(early))

  async function run(btn: HTMLElement) {
    busy = true
    status = ''
    const batches = merging ? [{ id: joiner.id, rows }] : rows.filter((r) => r.to && r.state !== 'done').map((r) => ({ id: r.to, rows: [r] }))
    for (const [i, b] of batches.entries()) {
      const job = byId.get(b.id)!
      const t0 = performance.now()
      let ok = false
      for (const r of b.rows) [r.state, r.err] = ['busy', undefined]
      try {
        const out = await job.run(
          b.rows.map((r) => r.file),
          (frac, label) => (progress = { frac: (i + frac) / batches.length, label }),
        )
        ok = true
        save(out)
        b.rows[0].outs.push(...out)
        // an empty result means the user declined the engine download, so the row stays ready to retry
        for (const r of b.rows) r.state = out.length ? 'done' : 'ready'
      } catch (e) {
        for (const r of b.rows) [r.state, r.err] = ['error', e instanceof Error ? e.message : String(e)]
      } finally {
        track({ job: job.id, ok, ms: Math.round(performance.now() - t0), n: b.rows.length })
      }
    }
    busy = false
    progress = null
    if (outs.length) {
      const r = btn.getBoundingClientRect()
      confetti(r.left + r.width / 2, r.top, { n: 80, power: 10, up: 6 })
    }
    // a view only row has nothing to convert, so it never gets done
    finished = outs.length > 0 && rows.every((r) => r.state === 'done' || !r.to)
  }

  const reset = () => {
    rows = []
    merge = finished = false
    status = ''
  }
</script>

<svelte:window
  ondrop={(e) => {
    if (active && !busy) add(e.dataTransfer?.files)
  }}
/>

<!-- the empty state mirrors the static shell in index.html: keep both in step -->
<section class="sheet home" hidden={!active}>
  <div class="hero">
    <h1>Convert &amp; view anything ♡</h1>
    <p class="lede">PDF, Word, Excel, PowerPoint, images and more. Files never leave ur device.</p>
  </div>

  {#if finished}
    <div class="box">
      <p class="big ready">{outs.length > 1 ? `Your ${outs.length} files are ready` : 'Your file is ready'} ♡</p>
      <ul class="files done">
        {#each outs as f, i (f)}
          <li style:--i={i}>
            <span class="chip">{f.name.split('.').pop()}</span>
            <span class="fname">{f.name}</span>
            <span class="meta">{bytes(f.size)}</span>
            <button class="btn quiet sm" onclick={() => save([f])}>Save again</button>
          </li>
        {/each}
      </ul>
      <button class="btn go" onclick={reset}>Convert more</button>
    </div>
  {:else if rows.length}
    <div class="box">
      <ul class="files rows">
        {#each rows as r, i (r)}
          {@const opts = choices(r.kind)}
          <li class:busy={r.state === 'busy'}>
            <span class="chip">{r.file.name.split('.').pop()}</span>
            <span class="fname">{r.file.name}<small>{bytes(r.file.size)}</small></span>
            {#if r.state === 'done'}
              <span class="ok">Done ♡</span>
            {:else if r.state === 'busy'}
              <span class="spin"><Motif name="berry" /></span>
            {:else if merging}
              <span class="meta">into 1 PDF</span>
            {:else if opts.length}
              <label class="to">
                to
                <select bind:value={r.to} disabled={busy} onchange={() => byId.get(r.to)?.warm?.()}>
                  {#each opts as j (j.id)}<option value={j.id}>{j.to} · {j.title}</option>{/each}
                </select>
              </label>
            {:else}
              <span class="meta">view only</span>
            {/if}
            <button class="btn quiet sm" onclick={() => onview(r.file)}>View</button>
            <button class="x" aria-label="Remove {r.file.name}" disabled={busy} onclick={() => rows.splice(i, 1)}>×</button>
            {#if r.err}<span class="rerr">{r.err}</span>{/if}
          </li>
        {/each}
      </ul>
      <div class="actions">
        <label class="btn quiet">+ Add files<input class="sr" type="file" multiple disabled={busy} onchange={(e) => add(e.currentTarget.files)} /></label>
        {#if canMerge}<label class="merge"><input type="checkbox" bind:checked={merge} disabled={busy} /> Merge into 1 PDF</label>{/if}
        <span class="grow"></span>
        <button class="btn go" disabled={busy || !todo} onclick={(e) => run(e.currentTarget)}>
          {merging ? 'Merge' : 'Convert'}
          {todo} file{todo === 1 ? '' : 's'} →
        </button>
      </div>
      {#if progress}
        <label class="progress">
          <span class="plabel">{cute[Math.min(3, Math.floor(progress.frac * 4))]}</span>
          <span class="pct" aria-hidden="true">{Math.round(progress.frac * 100)}%</span>
          <span class="track">
            <progress max="1" value={progress.frac}></progress>
            <span class="rider" style:left="{progress.frac * 100}%"><Motif name="berry" /></span>
          </span>
          <span class="sub">{progress.label}</span>
        </label>
      {/if}
    </div>
  {:else}
    <div class="drop" class:over={dragging}>
      <img class="hop" src="/favicon.svg" alt="" width="72" height="72" />
      <p class="big">{dragging ? 'Let go, I got it ♡' : 'Drop files here'}</p>
      <p>or <label class="btn">Choose files<input class="sr" type="file" multiple onchange={(e) => add(e.currentTarget.files)} /></label></p>
      <ul class="kinds">
        <li>PDF</li>
        <li>Word</li>
        <li>Excel</li>
        <li>PowerPoint</li>
        <li>Markdown</li>
        <li>CSV</li>
        <li>Text</li>
        <li>Images</li>
      </ul>
    </div>
    {#if recents.length}
      <div class="recent">
        <div class="recent-head"><b>Recent</b><button class="link" onclick={() => recent.clear().then(refresh)}>Forget all</button></div>
        <ol>
          {#each recents as r (r.key)}
            <li>
              <button class="open" title="View {r.name}" onclick={() => onview(r.file)}>
                <span class="chip">{r.name.split('.').pop()}</span>
                <span class="fname">{r.name}</span>
                <span class="meta">{bytes(r.size)} · {ago(r.at)}</span>
              </button>
              <button class="x" aria-label="Forget {r.name}" onclick={() => recent.remove(r.key).then(refresh)}>×</button>
            </li>
          {/each}
        </ol>
      </div>
    {/if}
  {/if}
  <p class="status" role="status">{status}</p>
</section>

<style>
  .box {
    width: min(46rem, 100%);
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    animation: rise 0.4s var(--spring) backwards;
  }
  button:not(:global(.btn)) {
    font: inherit;
    color: inherit;
    background: none;
    border: 0;
    cursor: pointer;
  }
  .files {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .files li {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    padding: 0.3rem 0.6rem;
    border-radius: 14px;
  }
  .files li:hover {
    background: var(--pink-50);
  }
  .rows li {
    flex-wrap: wrap;
    padding: 0.55rem 0.7rem;
    border: 2px solid var(--pink-100);
    background: #fff;
    animation: rise 0.35s var(--spring) backwards;
    transition: border-color 0.2s;
  }
  .rows li + li {
    margin-top: 0.5rem;
  }
  .rows li.busy {
    border-color: var(--berry);
  }
  .chip {
    flex: none;
    min-width: 3.6em;
    padding: 0.1em 0.9em;
    border-radius: 999px;
    background: var(--pink-100);
    text-align: center;
    font-size: 0.75rem;
    font-weight: 700;
    text-transform: uppercase;
  }
  .fname {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* on narrow screens the format picker wraps below the name instead of squeezing it */
  .rows .fname {
    flex-basis: 8rem;
  }
  @media (max-width: 520px) {
    .rows :is(.to, .sm, .meta) {
      order: 1;
    }
    .rows .rerr {
      order: 2;
    }
  }
  .fname small {
    margin-left: 0.6em;
    font-size: 0.8rem;
    color: var(--cocoa-soft);
  }
  .meta {
    flex: none;
    font-size: 0.82rem;
    color: var(--cocoa-soft);
  }
  .x {
    flex: none;
    width: 2rem;
    height: 2rem;
    border-radius: 50%;
    font-size: 1.2rem;
    line-height: 1;
    color: var(--cocoa-soft);
  }
  .x:hover,
  .link:hover {
    color: var(--berry-ink);
  }
  .to {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.85rem;
    color: var(--cocoa-soft);
  }
  select {
    max-width: 15rem;
    padding: 0.2em 0.6em;
    border: 2px solid var(--pink-200);
    border-radius: 999px;
    background: var(--pink-50);
    color: var(--cocoa);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .ok {
    font-weight: 700;
    color: #3d7a4e;
  }
  .spin {
    font-size: 1.4rem;
    line-height: 1;
  }
  .spin :global(.motif) {
    display: block;
    animation: bob 0.35s ease-in-out infinite alternate;
  }
  .rerr {
    flex-basis: 100%;
    font-size: 0.85rem;
    color: var(--berry-ink);
  }
  .sm {
    padding-block: 0.05em;
    font-size: 0.85rem;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
  .merge {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    font-weight: 700;
    cursor: pointer;
  }
  .merge input {
    width: 1.1rem;
    height: 1.1rem;
    accent-color: var(--berry);
  }
  .go {
    padding: 0.4em 1.4em;
    font-size: 1.1rem;
  }
  .grow {
    flex: 1;
  }
  .ready,
  .box > .go,
  .done {
    align-self: center;
  }

  .recent {
    width: min(34rem, 100%);
    margin: 1.4rem auto 0;
  }
  .recent-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    padding: 0 0.6rem;
    color: var(--berry-ink);
  }
  .link {
    font-size: 0.85rem;
    color: var(--cocoa-soft);
    text-decoration: underline dotted;
    text-underline-offset: 3px;
  }
  ol {
    margin: 0.3rem 0 0;
    padding: 0;
    list-style: none;
  }
  ol li {
    display: flex;
    align-items: center;
    border-radius: 14px;
    transition: background 0.15s;
  }
  ol li:hover {
    background: var(--pink-50);
  }
  .open {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 0.7rem;
    padding: 0.35rem 0.6rem;
    text-align: left;
  }
  ol li:nth-child(4n + 2) .chip {
    background: var(--mint);
  }
  ol li:nth-child(4n + 3) .chip {
    background: var(--butter);
  }
  ol li:nth-child(4n + 4) .chip {
    background: var(--latte);
  }

  .progress {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 0.3rem 0.8rem;
    font-size: 0.92rem;
  }
  .plabel {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pct {
    font-weight: 700;
    color: var(--berry-ink);
    font-variant-numeric: tabular-nums;
  }
  .track {
    grid-column: 1 / -1;
    position: relative;
    display: block;
    margin-top: 0.6rem;
  }
  .rider {
    position: absolute;
    top: -1.1rem;
    font-size: 1.6rem;
    line-height: 1;
    transform: translateX(-50%);
    transition: left 0.35s ease-out;
  }
  .rider :global(.motif) {
    display: block;
    animation: bob 0.35s ease-in-out infinite alternate;
  }
  @keyframes bob {
    to {
      transform: translateY(-4px) rotate(10deg);
    }
  }
  .sub {
    grid-column: 1 / -1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.8rem;
    color: var(--cocoa-soft);
  }
  progress {
    --candy: linear-gradient(45deg, rgb(255 255 255 / 0.4) 25%, transparent 25% 50%, rgb(255 255 255 / 0.4) 50% 75%, transparent 75%), var(--berry);
    display: block;
    width: 100%;
    height: 14px;
    appearance: none;
    border: 2px solid var(--pink-200);
    border-radius: 999px;
    background: var(--pink-50);
    overflow: hidden;
  }
  progress::-webkit-progress-bar {
    background: var(--pink-50);
  }
  progress::-webkit-progress-value {
    background: var(--candy);
    background-size: 16px 16px;
    border-radius: 999px;
    animation: candy 0.6s linear infinite;
  }
  progress::-moz-progress-bar {
    background: var(--candy);
    background-size: 16px 16px;
    border-radius: 999px;
    animation: candy 0.6s linear infinite;
  }
  @keyframes candy {
    to {
      background-position: 16px 0;
    }
  }

  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(16px) scale(0.95);
    }
  }

  .status:empty {
    display: none;
  }
  .status {
    width: fit-content;
    margin: 1rem auto 0;
    padding: 0.2em 0.9em;
    border-radius: 14px;
    background: var(--butter);
    font-size: 0.92rem;
  }
</style>
