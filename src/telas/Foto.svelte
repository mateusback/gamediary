<script lang="ts">
  // Uma foto impressa. Com `riscar`, os riscos guardados se desenham de novo por cima do original.
  import { anexo } from '../lib/estado.svelte'
  import { grossura, riscosDe, tracos } from '../lib/riscos'

  let { nome, riscar = false }: { nome: string; riscar?: boolean } = $props()
  const feito = $derived(riscar ? riscosDe(nome) : null)
  const g = $derived(feito ? grossura(feito.w, feito.h) : 1)
  /** Um risco depois do outro; a ponta da seta espera a haste chegar. */
  const linhas = $derived((feito?.riscos ?? []).flatMap((r, i) => tracos(r, g).map((d, k) => ({ d, cor: r.cor, em: 450 + i * 420 + k * 380, dura: k ? 160 : 520 }))))
</script>

<div class="papel">
  <img src={anexo(feito?.de ?? nome)} alt="" draggable="false" />
  {#if feito}
    <svg viewBox="0 0 {feito.w} {feito.h}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {#each linhas as l}
        <g style:animation-delay="{l.em}ms" style:animation-duration="{l.dura}ms">
          <path pathLength="1" d={l.d} stroke="rgb(0 0 0 / 0.55)" stroke-width={g * 1.6} />
          <path pathLength="1" d={l.d} stroke={l.cor} stroke-width={g} />
        </g>
      {/each}
    </svg>
  {/if}
</div>

<style>
  .papel { position: relative; width: 100%; height: 100%; overflow: hidden; border-radius: 2px; background: #d9d7cf; }
  img { display: block; width: 100%; height: 100%; object-fit: cover; user-select: none; }
  svg { position: absolute; inset: 0; width: 100%; height: 100%; fill: none; stroke-linecap: round; stroke-linejoin: round; }
  g { stroke-dasharray: 1; animation: riscar 520ms ease-in-out both; }
  @keyframes riscar { from { stroke-dashoffset: 1; opacity: 0; } 1% { opacity: 1; } to { stroke-dashoffset: 0; } }
</style>
