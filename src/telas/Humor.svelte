<script lang="ts">
  import { tx } from '../lib/idioma'
  import { HUMORES } from '../lib/humor'

  let { valor, mudar }: { valor: string | null; mudar: (v: string | null) => void } = $props()
</script>

<div class="humores" role="group" aria-label={tx('Como foi')}>
  {#each [false, true] as ruim}
    <div>
      {#each HUMORES.filter((h) => !!h.ruim === ruim) as h (h.valor)}
        <button
          type="button" class={['humor', { cinza: h.matiz === null }]} style:--m={h.matiz ?? 0}
          aria-pressed={valor === h.valor} title={h.dica}
          onclick={() => mudar(valor === h.valor ? null : h.valor)}
        ><h.Icone size={16} />{h.nome}</button>
      {/each}
    </div>
  {/each}
</div>

<style>
  .humores { display: grid; gap: 8px; }
  .humores > div { display: flex; flex-wrap: wrap; gap: 8px; }
  button {
    display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 8px; border-radius: 16px;
    font-size: 13px; color: var(--suave); box-shadow: inset 0 0 0 1px var(--fio);
    transition: background-color 140ms var(--curva), color 140ms var(--curva);
  }
  button :global(svg) { color: var(--tinta); }
  button:hover { background: var(--alto); color: var(--texto); }
  button[aria-pressed='true'] { background: var(--banho); color: var(--tinta); font-weight: 500; box-shadow: inset 0 0 0 1px var(--tinta); }
</style>
