<script lang="ts">
  import { tx } from '../lib/idioma'
  let { feitas, meta }: { feitas: number; meta: number } = $props()
</script>

<span class="blocos">
  <span class="fila" aria-hidden="true">
    {#each { length: meta } as _, i}<i class={{ cheio: i < feitas }}></i>{/each}
  </span>
  <span class="num">{tx('{n} de {total} sessões', { n: Math.min(feitas, meta), total: meta })}</span>
</span>

<style>
  .blocos { display: inline-flex; align-items: center; gap: 12px; color: var(--suave); font-size: 14px; line-height: 20px; }
  .fila { display: flex; gap: 4px; }
  i { width: 8px; height: 8px; border-radius: 50%; background: var(--mais-alto); }
  .cheio { background: var(--acento); }
</style>
