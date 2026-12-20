<script lang="ts">
  import { useDocuments, usePageList } from '@embedpdf/svelte/runtime'
  import { useStage, useStageState } from '@embedpdf/svelte/stage'
  import { useInteraction, useInteractionState } from '@embedpdf/svelte/interaction'
  import { usePageEdit } from '@embedpdf/svelte/page-edit'
  import { useHistory, useHistoryState } from '@embedpdf/svelte/history'
  import { useRedaction, useRedactionState } from '@embedpdf/svelte/redaction'
  import { rename, save } from '../files'

  let { name }: { name: string } = $props()

  // The interaction plugin owns the active tool; this is the subset of its ids the bar offers.
  type Mode = 'pointer' | 'highlight' | 'ink' | 'free-text' | 'redact'
  const modes: [Mode, string][] = [
    ['pointer', 'Select'],
    ['highlight', 'Highlight'],
    ['ink', 'Draw'],
    ['free-text', 'Text'],
    ['redact', 'Redact'],
  ]

  const documents = useDocuments()
  const pages = usePageList()
  const stage = useStage()
  const view = useStageState()
  const interaction = useInteraction()
  const tool = useInteractionState()
  const pageEdit = usePageEdit()
  const history = useHistory()
  const past = useHistoryState()
  const redaction = useRedaction()
  const marks = useRedactionState()

  let note = $state('')
  const go = (p: Promise<unknown>) => p.then(() => (note = '')).catch((e) => (note = e instanceof Error ? e.message : String(e)))

  const i = $derived(view.currentPageIndex)
  const page = $derived(pages.current[i]?.ref)
  const count = $derived(pages.current.length)

  const apply = () => {
    if (confirm(`Remove what is under ${marks.pendingCount} mark(s) for good? This cannot be undone.`)) go(redaction.applyAll())
  }
  // rewrite, not incremental: an appended save would keep the redacted original inside the file.
  const download = () =>
    go(
      documents
        .download(undefined, { mode: 'rewrite' })
        .then((b) => save([new File([b as BlobPart], rename(name, '-edited', 'pdf'), { type: 'application/pdf' })])),
    )
</script>

<div class="bar" role="toolbar" aria-label="PDF tools">
  <span class="group">
    <button class="pill" title="Zoom out" aria-label="Zoom out" disabled={!stage.canZoomOut()} onclick={() => stage.zoomOut()}>−</button>
    <span class="zoom">{Math.round(view.zoomLevel * 100)}%</span>
    <button class="pill" title="Zoom in" aria-label="Zoom in" disabled={!stage.canZoomIn()} onclick={() => stage.zoomIn()}>+</button>
  </span>

  <span class="group">
    <span class="zoom">p {i + 1}/{count}</span>
    <button class="pill" title="Rotate page" disabled={!page} onclick={() => go(pageEdit.rotateBy([page!], 90))}>↻ Rotate</button>
    <button
      class="pill"
      title="Move page up"
      aria-label="Move page up"
      disabled={!page || i === 0}
      onclick={() => go(pageEdit.reorder([page!], { before: pages.current[i - 1].ref }))}
    >
      ↑
    </button>
    <button
      class="pill"
      title="Move page down"
      aria-label="Move page down"
      disabled={!page || i >= count - 1}
      onclick={() => go(pageEdit.reorder([page!], { after: pages.current[i + 1].ref }))}
    >
      ↓
    </button>
    <button class="pill" title="Delete page" disabled={!page || count < 2} onclick={() => go(pageEdit.delete([page!]))}>✕ Delete</button>
  </span>

  <span class="group" role="radiogroup" aria-label="Tool">
    {#each modes as [id, label] (id)}
      <button class="pill mode" role="radio" aria-checked={tool.activeToolId === id} onclick={() => interaction.activateTool(id)}>{label}</button>
    {/each}
    {#if marks.pendingCount}
      <button class="pill danger" disabled={marks.applying} onclick={apply}>Apply {marks.pendingCount} redaction{marks.pendingCount > 1 ? 's' : ''}</button>
    {/if}
  </span>

  <span class="group">
    <button class="pill" title="Undo" aria-label="Undo" disabled={!past.canUndo} onclick={() => history.undo()}>↶</button>
    <button class="pill" title="Redo" aria-label="Redo" disabled={!past.canRedo} onclick={() => history.redo()}>↷</button>
  </span>

  {#if note}<span class="note" role="alert">{note}</span>{/if}
  <span class="grow"></span>
  <button class="btn" onclick={download}>Save</button>
</div>

<style>
  .bar {
    position: relative;
    z-index: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    padding: 8px 14px;
    background: #fff;
    border-bottom: 2px solid var(--pink-100);
    font-size: 0.9rem;
  }
  .group {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px;
    border-radius: 999px;
    background: var(--pink-50);
  }
  .group:nth-child(2) {
    background: var(--mint);
  }
  .group:nth-child(3) {
    background: var(--latte);
  }
  .group:nth-child(4) {
    background: var(--butter);
  }
  .pill {
    min-width: 2em;
    padding: 0.15em 0.8em;
    border: 0;
    border-radius: 999px;
    background: #fff;
    color: var(--cocoa);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
    box-shadow: 0 2px 0 rgb(94 68 80 / 0.12);
    transition:
      transform 0.12s,
      background 0.12s;
  }
  .pill:hover:not(:disabled) {
    transform: translateY(-1px);
    background: var(--pink-100);
  }
  .pill:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .mode[aria-checked='true'] {
    background: var(--berry);
    color: #fff;
  }
  .danger {
    background: var(--cocoa);
    color: #fff;
  }
  .zoom {
    min-width: 3.2em;
    text-align: center;
    color: var(--cocoa-soft);
    font-variant-numeric: tabular-nums;
  }
  .note {
    padding: 0 0.8em;
    border-radius: 999px;
    background: var(--butter);
  }
  .grow {
    flex: 1;
  }
</style>
