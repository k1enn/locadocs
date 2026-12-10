<script lang="ts">
  import type { Attachment } from 'svelte/attachments'
  import { kindOf } from './kind'
  import { bytes } from './files'
  import { viewers } from './viewers'
  import { jobs } from './convert'
  import * as recent from './recent'
  import Convert from './Convert.svelte'
  import Job from './Job.svelte'
  import { confetti } from './confetti'

  let hash = $state(location.hash)
  const view = $derived(hash === '#view')
  const job = $derived(hash.startsWith('#convert/') ? jobs.find((j) => j.id === hash.slice('#convert/'.length)) : undefined)

  let file = $state<File | null>(null)
  let status = $state('')
  let dragging = $state(false)
  let printable = $state(false)
  let recents = $state<recent.Recent[]>([])
  let away = $state(false)

  // IDB fails in some private modes; an empty list just hides the section.
  const refresh = () => recent.list().then((r) => (recents = r), () => (recents = []))
  refresh()

  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
  const ago = (t: number) => {
    const s = (t - Date.now()) / 1000
    for (const [unit, n] of [['day', 86400], ['hour', 3600], ['minute', 60]] as const) if (-s >= n) return rtf.format(Math.round(s / n), unit)
    return 'just now'
  }

  // Starts the viewer chunk fetch the moment a file arrives; a late result for a closed file is cleaned up.
  const show = (f: File): Attachment<HTMLElement> => (el) => {
    let closed = false
    let cleanup: void | (() => void)
    status = 'Loading…'
    printable = false
    kindOf(f)
      .then((k) => {
        if (!k) throw new Error(`Unsupported file: ${f.name}`)
        el.dataset.kind = k
        return viewers[k]()
      })
      .then(async (m) => {
        const c = await m.default(el, f)
        if (!closed) printable = !!m.printable
        return c
      })
      .then((c) => {
        cleanup = c
        if (closed) cleanup?.()
        else {
          status = ''
          recent.put(f).then(refresh, () => {})
          // a hidden viewer has a 0 width rect, so only a visible load sprinkles
          const r = el.getBoundingClientRect()
          if (r.width) confetti(r.left + r.width / 2, r.top, { n: 24, power: 4, up: 1 })
        }
      })
      .catch((e) => {
        if (!closed) status = e instanceof Error ? e.message : String(e)
      })
    return () => {
      closed = true
      cleanup?.()
    }
  }

  const open = (f?: File) => {
    if (!f) return
    file = f
    location.hash = '#view'
  }
</script>

<svelte:window
  onhashchange={() => (hash = location.hash)}
  ondragover={(e) => {
    e.preventDefault()
    dragging = true
  }}
  ondragleave={(e) => {
    if (!e.relatedTarget) dragging = false
  }}
  ondrop={(e) => {
    e.preventDefault()
    dragging = false
    if (e.dataTransfer?.files.length) confetti(e.clientX, e.clientY)
    // A tool screen takes its own drops.
    if (!job) open(e.dataTransfer?.files[0])
  }}
/>
<svelte:document onvisibilitychange={() => (away = document.hidden)} />

<div class="fx float" class:away aria-hidden="true">
  {#each [...'🎀💗✨🎀💗✨🎀💗'] as g, i}<span style:--i={i}>{g}</span>{/each}
</div>

{#snippet opener(text: string, cls = 'btn')}
  <label class={cls}>{text}<input class="sr" type="file" onchange={(e) => open(e.currentTarget.files?.[0])} /></label>
{/snippet}

<header>
  <span class="brand" aria-hidden="true">🎀</span>
  <b>locadocs</b>
  <nav>
    <a href="#convert" aria-current={view ? undefined : 'page'}>Convert</a>
    <a href="#view" aria-current={view ? 'page' : undefined}>View</a>
  </nav>
  {#if view && file}
    <span class="name" title={file.name}>{file.name}</span>
    <span class="status" role="status">{status}</span>
    <span class="grow"></span>
    {#if printable}<button class="btn quiet" onclick={() => window.print()}>Print / PDF</button>{/if}
    {@render opener('Open', 'btn quiet')}
    <button class="btn" onclick={() => (file = null)}>Close</button>
  {:else if view}
    <span class="grow"></span>
    {@render opener('Open file')}
  {:else}
    <span class="grow"></span>
  {/if}
  <a class="ico" href="https://github.com/k1enn/locadocs" target="_blank" rel="noopener noreferrer" aria-label="locadocs on GitHub" title="GitHub">
    <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>
  </a>
  <a class="ico" href="https://k1en.me" target="_blank" rel="noopener noreferrer" aria-label="Author website" title="k1en.me">
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
  </a>
</header>

<!-- stays mounted on other pages so switching tabs keeps the open viewer -->
{#key file}
  {#if file}
    <main class="sheet" hidden={!view} {@attach show(file)}></main>
  {/if}
{/key}

{#if !view}
  {#if job}
    {#key job.id}<Job {job} {dragging} />{/key}
  {:else}
    <Convert />
  {/if}
{:else if !file}
  <section class="sheet drop" class:over={dragging}>
    <p class="big">{dragging ? 'Let go, I got it ♡' : 'Drop a file here'}</p>
    <p>or {@render opener('choose one')}</p>
    <ul class="kinds">
      {#each ['PDF', 'Word', 'Excel', 'PowerPoint', 'Markdown', 'CSV', 'Text', 'Images'] as t (t)}<li>{t}</li>{/each}
    </ul>
    <p class="note">Files never leave ur device.</p>
    {#if recents.length}
      <div class="recent">
        <div class="recent-head"><b>Recent</b><button class="link" onclick={() => recent.clear().then(refresh)}>Forget all</button></div>
        <ol>
          {#each recents as r (r.key)}
            <li>
              <button class="open" title="Open {r.name}" onclick={() => open(r.file)}>
                <span class="chip">{r.name.split('.').pop()}</span>
                <span class="rname">{r.name}</span>
                <span class="meta">{bytes(r.size)} · {ago(r.at)}</span>
              </button>
              <button class="x" aria-label="Forget {r.name}" onclick={() => recent.remove(r.key).then(refresh)}>×</button>
            </li>
          {/each}
        </ol>
      </div>
    {/if}
  </section>
{/if}

<style>
  header {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin: 14px 14px 0;
    padding: 8px 10px 8px 18px;
    background: #fff;
    border: 2px solid var(--pink-100);
    border-radius: 999px;
    box-shadow: var(--shadow);
  }
  .brand { font-size: 1.4rem; line-height: 1; }
  b { font-size: 1.15rem; letter-spacing: 0.02em; color: var(--pink-ink); }
  .name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--cocoa-soft); }
  .status:empty { display: none; }
  .status { flex: none; padding: 0 0.8em; border-radius: 999px; background: var(--butter); font-size: 0.9rem; }
  .grow { flex: 1; }
  nav { display: flex; gap: 4px; padding: 3px; border-radius: 999px; background: var(--pink-50); }
  nav a { padding: 0.1em 0.9em; border-radius: 999px; color: var(--cocoa-soft); font-weight: 700; text-decoration: none; transition: transform 0.25s var(--spring); }
  nav a:hover { color: var(--pink-ink); transform: translateY(-1px); }
  nav a:active { transform: scale(0.94); }
  nav a[aria-current='page'] { background: var(--pink-400); color: #fff; }
  .ico { display: grid; place-items: center; width: 2.1rem; height: 2.1rem; border-radius: 50%; color: var(--cocoa-soft); transition: background 0.15s, color 0.15s; }
  .ico:hover { background: var(--pink-50); color: var(--pink-ink); }
  .ico svg { width: 1.2rem; height: 1.2rem; }

  main { padding: 24px 28px; border: 2px solid var(--pink-100); }
  /* page viewers paint their own white pages, so give them a tinted edge to edge canvas */
  main:global(:is([data-kind='pdf'], [data-kind='pptx'], [data-kind='docx'])) { padding: 0; background: var(--pink-50); }
  main > :global(:first-child) { margin-top: 0; }

  .drop {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: safe center;
    gap: 0.4rem;
    padding: 24px;
    text-align: center;
    border: 3px dashed var(--pink-200);
    transition: background 0.2s, border-color 0.2s, transform 0.2s;
  }
  .drop.over { background: var(--pink-50); border-color: var(--pink-400); border-style: solid; transform: scale(1.01); }
  .big { margin: 0; font-size: clamp(1.6rem, 4vw, 2.4rem); font-weight: 700; color: var(--pink-ink); }
  .drop p { margin: 0; }
  .note { color: var(--cocoa-soft); font-size: 0.9rem; }
  .kinds { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin: 1.2rem 0; padding: 0; list-style: none; }
  .kinds li, .chip { padding: 0.1em 0.9em; border-radius: 999px; font-size: 0.9rem; background: var(--pink-100); }
  .kinds li:nth-child(4n + 2), ol li:nth-child(4n + 2) .chip { background: var(--mint); }
  .kinds li:nth-child(4n + 3), ol li:nth-child(4n + 3) .chip { background: var(--butter); }
  .kinds li:nth-child(4n + 4), ol li:nth-child(4n + 4) .chip { background: var(--lavender); }

  .recent { width: min(34rem, 100%); margin-top: 1.4rem; text-align: left; }
  .recent-head { display: flex; justify-content: space-between; align-items: baseline; padding: 0 0.6rem; color: var(--pink-ink); }
  button { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; }
  .link { font-size: 0.85rem; color: var(--cocoa-soft); text-decoration: underline dotted; text-underline-offset: 3px; }
  .link:hover, .x:hover { color: var(--pink-ink); }
  ol { margin: 0.3rem 0 0; padding: 0; list-style: none; }
  ol li { display: flex; align-items: center; border-radius: 14px; transition: background 0.15s; }
  ol li:hover { background: var(--pink-50); }
  .open { flex: 1; min-width: 0; display: flex; align-items: center; gap: 0.7rem; padding: 0.35rem 0.6rem; text-align: left; }
  .chip { flex: none; min-width: 3.6em; text-align: center; font-size: 0.75rem; font-weight: 700; text-transform: uppercase; }
  .rname { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .meta { flex: none; font-size: 0.82rem; color: var(--cocoa-soft); }
  .x { flex: none; width: 2rem; height: 2rem; border-radius: 50%; font-size: 1.2rem; line-height: 1; color: var(--cocoa-soft); }
  header { flex-wrap: wrap; }

  /* z-index -1 paints above the body gingham but under every sheet */
  .float { z-index: -1; }
  .float span { position: absolute; top: 0; left: calc(var(--i) * 12% + 3%); font-size: 1.2rem; opacity: 0.4; animation: drift calc(18s + var(--i) * 2.5s) linear calc(var(--i) * -4.3s) infinite; }
  .float span:nth-child(odd) { font-size: 1.8rem; opacity: 0.3; }
  .away span { animation-play-state: paused; }
  @keyframes drift {
    from { transform: translate(0, 105vh) rotate(-12deg); }
    50% { transform: translate(28px, 45vh) rotate(12deg); }
    to { transform: translate(0, -10vh) rotate(-12deg); }
  }

  /* viewer output: markdown, text, tables, docx */
  main :global(:is(h1, h2, h3)) { color: var(--pink-ink); line-height: 1.3; }
  main :global(h2:not(:first-child)) { margin-top: 2rem; }
  main :global(pre),
  main :global(code) { font-family: ui-monospace, monospace; font-size: 0.9em; }
  main :global(pre) { margin: 0; padding: 1rem 1.2rem; border-radius: 14px; background: var(--mint); white-space: pre-wrap; overflow-wrap: anywhere; }
  main :global(:not(pre) > code) { padding: 0.1em 0.4em; border-radius: 6px; background: var(--pink-50); }
  main :global(blockquote) { margin: 1rem 0; padding: 0.2rem 1rem; border-left: 4px solid var(--pink-200); background: var(--pink-50); border-radius: 0 12px 12px 0; }
  main :global(img) { max-width: 100%; border-radius: 12px; }
  main :global(hr) { border: 0; border-top: 2px dotted var(--pink-200); }
  main :global(table) { border-collapse: collapse; font-size: 0.92rem; }
  main :global(td) { padding: 4px 10px; border: 1px solid var(--pink-100); }
  main :global(tr:first-child td) { background: var(--pink-100); font-weight: 700; }
  main :global(tr:nth-child(2n + 3) td) { background: var(--cream); }
  main :global(caption) { caption-side: bottom; padding-top: 0.5rem; color: var(--cocoa-soft); }
  main :global(.docx-wrapper) { background: transparent; }
  main :global(.docx-wrapper > section.docx) { border-radius: 8px; box-shadow: var(--shadow); }
</style>
