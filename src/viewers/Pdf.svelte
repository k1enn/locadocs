<script lang="ts">
  import { engine } from './pdfium'
  import { DocumentGate, Viewer } from '@embedpdf/svelte/runtime'
  import { RenderLayer, renderPlugin } from '@embedpdf/svelte/render'
  import { Stage, stagePlugin } from '@embedpdf/svelte/stage'
  import { interactionPlugin } from '@embedpdf/svelte/interaction'
  import { SelectionClipboard, SelectionLayer, selectionPlugin } from '@embedpdf/svelte/selection'
  import { AnnotationLayer, annotationPlugin } from '@embedpdf/svelte/annotation'
  import { redactionPlugin } from '@embedpdf/svelte/redaction'
  import { pageEditPlugin } from '@embedpdf/svelte/page-edit'
  import { historyPlugin } from '@embedpdf/svelte/history'
  import PdfBar from './PdfBar.svelte'

  let { file }: { file: File } = $props()
  const plugins = [
    stagePlugin(),
    renderPlugin(),
    interactionPlugin(),
    selectionPlugin(),
    // each stroke commits at once, so Undo right after drawing removes that stroke.
    annotationPlugin({ tools: [{ id: 'ink', ink: { groupStrokesMs: 0 } }] }),
    redactionPlugin(),
    pageEditPlugin(),
    historyPlugin(),
  ]
  const source = async () => ({ kind: 'bytes' as const, id: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })
</script>

<Viewer {engine} {plugins} initialDocuments={[{ source }]}>
  {#snippet fallback()}<p>Starting PDF engine…</p>{/snippet}
  {#snippet error(e)}<p>PDF engine failed: {String(e)}</p>{/snippet}
  <DocumentGate>
    {#snippet fallback()}<p>Opening…</p>{/snippet}
    {#snippet locked()}<p>This PDF is locked with a password, so it cannot be opened here.</p>{/snippet}
    {#snippet error(d)}<p>Cannot open PDF: {JSON.stringify(d)}</p>{/snippet}
    <div class="pdf">
      <PdfBar name={file.name} />
      <Stage style="flex: 1; min-height: 0">
        <RenderLayer />
        <SelectionLayer />
        <AnnotationLayer />
      </Stage>
    </div>
    <SelectionClipboard />
  </DocumentGate>
</Viewer>

<style>
  .pdf {
    display: flex;
    flex-direction: column;
    height: 100%;
  }
</style>
