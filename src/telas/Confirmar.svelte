<script lang="ts">
  import { tx } from '../lib/idioma'
  import type { Confirmacao } from '../lib/estado.svelte'

  let { titulo, oque, texto, sim, responder }: Confirmacao & { responder: (sim: boolean) => void } = $props()
</script>

<dialog {@attach (d) => d.showModal()} onclose={() => responder(false)} onmousedown={(e) => e.target === e.currentTarget && responder(false)}
  role="alertdialog" aria-labelledby="t-confirmar" aria-describedby="d-confirmar">
  <div class="dentro">
    <h2 id="t-confirmar">{titulo}</h2>
    <div id="d-confirmar">
      {#if oque}<p class="oque">{oque}</p>{/if}
      <p>{texto}</p>
    </div>
    <footer>
      <!-- O Enter cai no lado seguro. -->
      <!-- svelte-ignore a11y_autofocus -->
      <button type="button" class="botao quieto" autofocus onclick={() => responder(false)}>{tx('Cancelar')}</button>
      <button type="button" class="botao perigo" onclick={() => responder(true)}>{sim}</button>
    </footer>
  </div>
</dialog>

<style>
  dialog { width: min(440px, calc(100vw - 48px)); margin-top: 24vh; }
  .dentro { padding: 24px; display: grid; gap: 12px; }
  h2 { font: 500 22px/28px 'Instrument Sans Variable', sans-serif; overflow-wrap: anywhere; }
  p { color: var(--suave); }
  .oque { margin-bottom: 4px; color: var(--texto); font-weight: 500; overflow-wrap: anywhere; }
  footer { display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px; }
  .perigo { background: var(--erro); color: var(--cartao); }
  .perigo:hover:not(:disabled) { background: color-mix(in oklch, var(--erro) 86%, var(--texto)); }
</style>
