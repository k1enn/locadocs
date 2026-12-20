<script lang="ts">
  import { motifs, type MotifName } from './motifs'

  let { name, class: cls = '' }: { name: MotifName; class?: string } = $props()
</script>

<svg class="motif {cls}" viewBox="0 0 32 32" aria-hidden="true">
  {#each motifs[name] as [fill, d] (d)}<path {fill} {d} />{/each}
</svg>

<style>
  .motif {
    width: 1em;
    height: 1em;
    flex: none;
    overflow: visible;
  }
</style>
