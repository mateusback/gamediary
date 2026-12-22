<script lang="ts">
  import { humorDe } from '../lib/humor'

  let { valor, comNome = false }: { valor: string; comNome?: boolean } = $props()
  const h = $derived(humorDe(valor))
</script>

{#if h}
  <span class={['humor selo', { cinza: h.matiz === null, nomeado: comNome }]} style:--m={h.matiz ?? 0} title={h.nome}>
    <h.Icone size={14} aria-hidden="true" />{#if comNome}{h.nome}{/if}
  </span>
{:else if comNome}{valor}{/if}

<style>
  .selo { display: inline-grid; place-items: center; width: 24px; height: 24px; flex: none; border-radius: 12px; background: var(--banho); color: var(--tinta); }
  .nomeado { display: inline-flex; align-items: center; gap: 4px; width: auto; padding: 0 8px 0 6px; font-size: 13px; }
</style>
