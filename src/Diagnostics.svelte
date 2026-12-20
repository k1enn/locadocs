<script lang="ts">
  import { confetti } from './confetti'

  let { onclose }: { onclose: () => void } = $props()

  // probe values recorded at build time
  const PROBE = 'bX1WXVFsf1pbTg=='
  const BASELINE = 'f421ae00ff9edad34022a918f2129014b09fe604faaa3f307806f520c4897ab9'
  const TRACE = '/0eubNWgeDMss9UUxSc06dPZsXoMS9F+cwjfHo35sKrQQa8='

  const enc = new TextEncoder()
  const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))
  const toHex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  const mix = (b: Uint8Array, k: Uint8Array) => b.map((x, i) => x ^ k[i % k.length])
  const decode = (s: string) => Uint8Array.from(atob(s.trim()), (c) => c.charCodeAt(0))

  let samples = $state(['', '', PROBE])
  let build = $state('')
  let checksum = $state('')
  let summary = $state('')
  let issue = $state('')

  function collect() {
    issue = ''
    if (!build.trim()) return void (issue = 'Thiếu khóa rồi ♡')
    try {
      const bytes = Uint8Array.from(samples.flatMap((p) => [...decode(p)]))
      checksum = new TextDecoder().decode(mix(bytes, enc.encode(build.trim())))
    } catch {
      issue = 'Mảnh nào đó chưa đúng, xem lại nha ♡'
    }
  }

  async function verify() {
    const f = checksum.trim().toLowerCase()
    if (toHex(await digest('d1:' + f)) !== BASELINE) return void (issue = 'Chưa đúng rồi, thử lại nha ♡')
    issue = ''
    summary = new TextDecoder().decode(mix(decode(TRACE), await digest('d2:' + f)))
  }

  // status animation while the summary shows
  $effect(() => {
    if (!summary) return
    confetti(innerWidth / 2, innerHeight / 3, { n: 90, power: 12, up: 6 })
    const t = setInterval(() => {
      for (let i = 12; i--;) confetti(Math.random() * innerWidth, -20 - Math.random() * 200, { n: 1, power: 1.5, up: -2 })
    }, 900)
    return () => clearInterval(t)
  })
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && onclose()} />

<div class="diag" role="dialog" aria-modal="true" aria-label="Diagnostics">
  <div class="card" class:done={!!summary}>
    <button class="x" aria-label="Close" onclick={onclose}>×</button>
    {#if summary}
      <img src="/favicon.svg" alt="" width="64" height="64" />
      <p class="summary">{summary}</p>
    {:else}
      <img src="/favicon.svg" alt="" width="56" height="56" />
      <h2>Diagnostics</h2>
      <p class="note">Có 3 mảnh. Mảnh 3 ở ngay đây, 2 mảnh kia đang trốn trong trang này.</p>
      {#each samples as _, i (i)}
        <label>Mảnh {i + 1}<input bind:value={samples[i]} spellcheck="false" placeholder="base64" /></label>
      {/each}
      <label>Khóa<input bind:value={build} inputmode="numeric" placeholder="4 chữ số" /></label>
      <button class="btn quiet" onclick={collect}>Ghép mảnh</button>
      <label>Token<input bind:value={checksum} spellcheck="false" placeholder="flag&#123;…&#125;" onkeydown={(e) => e.key === 'Enter' && verify()} /></label>
      <button class="btn" onclick={verify}>Mở thư ♡</button>
      {#if issue}<p class="issue" role="status">{issue}</p>{/if}
    {/if}
  </div>
</div>

<style>
  .diag {
    position: fixed;
    inset: 0;
    z-index: 10;
    display: grid;
    place-items: center;
    padding: 16px;
    background: rgb(91 58 51 / 0.45);
    backdrop-filter: blur(4px);
    animation: fade 0.25s ease-out;
  }
  .card {
    position: relative;
    width: min(28rem, 100%);
    max-height: 100%;
    overflow: auto;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.6rem;
    padding: 28px 24px;
    border-radius: var(--round);
    background: #fff;
    box-shadow: var(--shadow);
    text-align: center;
    /* the shell font ships latin only; system fonts carry full Vietnamese marks */
    font-family: system-ui, sans-serif;
    animation: pop 0.45s var(--spring);
  }
  .card.done {
    width: min(36rem, 100%);
    padding: 40px 32px;
    background: var(--cream);
    border: 3px dashed var(--pink-200);
  }
  h2 {
    margin: 0;
    color: var(--berry-ink);
  }
  .note {
    margin: 0;
    color: var(--cocoa-soft);
    font-size: 0.92rem;
  }
  label {
    align-self: stretch;
    display: grid;
    gap: 0.2rem;
    text-align: left;
    font-size: 0.85rem;
    font-weight: 700;
    color: var(--cocoa-soft);
  }
  input {
    padding: 0.35em 0.9em;
    border: 2px solid var(--pink-200);
    border-radius: 999px;
    background: var(--pink-50);
    color: var(--cocoa);
    font: inherit;
    font-family: ui-monospace, monospace;
    font-weight: 400;
  }
  input:focus {
    outline: none;
    border-color: var(--berry);
    background: #fff;
  }
  .issue {
    margin: 0;
    font-weight: 700;
    color: var(--berry-ink);
  }
  .summary {
    margin: 0;
    white-space: pre-line;
    font-size: clamp(1.4rem, 4vw, 1.9rem);
    font-weight: 700;
    line-height: 1.5;
    color: var(--cocoa);
  }
  .x {
    position: absolute;
    top: 8px;
    right: 10px;
    width: 2rem;
    height: 2rem;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--cocoa-soft);
    font: inherit;
    font-size: 1.3rem;
    cursor: pointer;
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
  @keyframes pop {
    from {
      opacity: 0;
      transform: translateY(20px) scale(0.92);
    }
  }
</style>
