<script lang="ts" module>
  const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)
</script>

<script lang="ts">
  import { rename, save } from '../files'
  import { FORMATS, MAX, encode, heightFor, type Format, type Settings } from '../imagekit'

  let { file }: { file: File } = $props()
  const url = $derived(URL.createObjectURL(file))
  $effect(() => () => URL.revokeObjectURL(url))

  let img = $state<HTMLImageElement>()
  let ready = $state(false)
  let s = $state<Settings>({ format: 'png', quality: 80, width: 0 })
  let busy = $state(false)
  let result = $state<{ text: string; tone: 'good' | 'meh' | 'bad' } | null>(null)

  const valid = $derived(Number.isInteger(s.width) && s.width >= 1 && s.width <= MAX)

  async function download(e: SubmitEvent) {
    e.preventDefault()
    if (!img || !valid) return
    busy = true
    result = null
    try {
      const blob = await encode(img, s)
      save([new File([blob], rename(file.name, '', s.format === 'jpeg' ? 'jpg' : s.format), { type: blob.type })])
      const r = blob.size / file.size
      result =
        r < 1
          ? { text: `${size(blob.size)}, ${Math.round((1 - r) * 100)}% smaller`, tone: 'good' }
          : { text: `${size(blob.size)}, ${r < 2 ? `${Math.round((r - 1) * 100)}%` : `${r.toFixed(1)}×`} bigger`, tone: 'meh' }
    } catch (err) {
      result = { text: err instanceof Error ? err.message : String(err), tone: 'bad' }
    } finally {
      busy = false
    }
  }
</script>

<div class="wrap">
  <figure>
    <div class="stage">
      <img
        bind:this={img}
        src={url}
        alt={file.name}
        onload={() => {
          if (!img) return // closed before the image finished loading
          const src = file.type.split('/')[1] as Format
          s.format = FORMATS.includes(src) ? src : 'png'
          s.width = img.naturalWidth
          ready = true
        }}
      />
    </div>
    <figcaption>
      {#if ready && img}{img.naturalWidth} × {img.naturalHeight} px ·{/if}
      {size(file.size)}
    </figcaption>
  </figure>

  <form class="panel" onsubmit={download} oninput={() => (result = null)}>
    <h2>Export ♡</h2>

    <label class="field">
      <span>Width</span>
      <span class="row">
        <input type="number" min="1" max={MAX} step="1" required bind:value={s.width} disabled={!ready} />
        <small>px</small>
      </span>
      <small class="hint">Height {ready && img && valid ? heightFor(img, s.width) : '…'} px, ratio kept</small>
    </label>

    <fieldset>
      <legend>Format</legend>
      <div class="pills">
        {#each FORMATS as f (f)}
          <label class="pill" class:on={s.format === f}>
            <input class="sr" type="radio" name="format" value={f} bind:group={s.format} />{f.toUpperCase()}
          </label>
        {/each}
      </div>
    </fieldset>

    {#if s.format !== 'png'}
      <label class="field">
        <span>Quality <b>{s.quality}</b></span>
        <input type="range" min="1" max="100" bind:value={s.quality} />
      </label>
    {/if}

    <button class="btn" type="submit" disabled={!ready || !valid || busy}>{busy ? 'Encoding…' : 'Download'}</button>

    {#if result}<p class="result {result.tone}" role="status">{result.text}</p>{/if}
  </form>
</div>

<style>
  .wrap {
    display: flex;
    gap: 20px;
    height: 100%;
    min-height: 320px;
  }
  figure {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
  }
  /* soft pastel checker so transparent pixels read as transparent */
  .stage {
    position: relative;
    flex: 1;
    min-height: 200px;
    border-radius: var(--round);
    background: repeating-conic-gradient(var(--pink-50) 0 25%, #fff 0 50%) 0 0 / 24px 24px;
    border: 2px dashed var(--pink-200);
  }
  .stage img {
    position: absolute;
    inset: 0;
    margin: auto;
    max-width: calc(100% - 32px);
    max-height: calc(100% - 32px);
    border-radius: 8px;
    box-shadow: var(--shadow);
  }
  figcaption {
    text-align: center;
    color: var(--cocoa-soft);
    font-size: 0.9rem;
  }

  .panel {
    flex: none;
    width: 290px;
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 18px 20px;
    border-radius: var(--round);
    background: var(--pink-50);
    border: 2px solid var(--pink-100);
  }
  h2 {
    margin: 0;
    font-size: 1.15rem;
  }
  .field,
  fieldset {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0;
    padding: 0;
    border: 0;
  }
  .field > span:first-child,
  legend {
    padding: 0;
    font-weight: 700;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .hint,
  small {
    color: var(--cocoa-soft);
    font-size: 0.85rem;
  }
  input[type='number'] {
    width: 100%;
    padding: 0.35em 0.9em;
    border: 2px solid var(--pink-200);
    border-radius: 999px;
    background: #fff;
    color: var(--cocoa);
    font: inherit;
  }
  input[type='number']:focus {
    outline: none;
    border-color: var(--berry);
  }
  input[type='number']:invalid {
    border-color: var(--berry-ink);
    background: var(--butter);
  }
  input[type='range'] {
    width: 100%;
    accent-color: var(--berry);
  }

  .pills {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
    margin-top: 4px;
  }
  .pill {
    padding: 0.15em 0;
    text-align: center;
    border: 2px solid var(--pink-200);
    border-radius: 999px;
    background: #fff;
    font-size: 0.9rem;
    font-weight: 700;
    cursor: pointer;
    transition:
      background 0.12s,
      border-color 0.12s;
  }
  .pill:hover {
    border-color: var(--berry);
  }
  .pill.on {
    background: var(--berry);
    border-color: var(--berry);
    color: #fff;
  }
  .pill:has(:focus-visible) {
    outline: 3px solid var(--berry);
    outline-offset: 2px;
  }

  .btn {
    justify-content: center;
  }
  .result {
    margin: 0;
    padding: 0.3em 0.9em;
    border-radius: 14px;
    text-align: center;
    font-weight: 700;
    font-size: 0.92rem;
  }
  .good {
    background: var(--mint);
  }
  .meh {
    background: var(--butter);
  }
  .bad {
    background: var(--latte);
    color: var(--berry-ink);
  }

  @media (max-width: 720px) {
    .wrap {
      flex-direction: column;
      height: auto;
    }
    .stage {
      min-height: 50vh;
    }
    .panel {
      width: auto;
    }
  }
</style>
