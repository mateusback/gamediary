<script lang="ts">
  let { feitas, meta }: { feitas: number; meta: number } = $props()
</script>

<span class="blocos">
  <span class="fila" aria-hidden="true">
    {#each { length: meta } as _, i}<i class={{ cheio: i < feitas }}></i>{/each}
  </span>
  <span class="mono">{Math.min(feitas, meta)} de {meta} sessões</span>
</span>

<style>
  .blocos { display: inline-flex; align-items: center; gap: 12px; }
  .fila { display: flex; gap: 4px; }
  i { width: 16px; height: 20px; border-radius: 2px; background: rgb(237 237 237 / 0.18); clip-path: polygon(0 0, 11px 0, 100% 5px, 100% 100%, 0 100%); }
  .cheio { background: var(--acento); }
</style>
