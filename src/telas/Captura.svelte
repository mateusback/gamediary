<script lang="ts">
  import { app, atual, daTela } from '../lib/estado.svelte'
  import NovaTarefa from './NovaTarefa.svelte'
  let jogo = $state<string | null>((app.relogio ? atual() : (daTela() ?? atual()))?.id ?? null)
  const fechar = () => (app.captura = false)
</script>

<dialog {@attach (d) => d.showModal()} onclose={fechar} aria-labelledby="t-captura"
  onmousedown={(e) => e.target === e.currentTarget && fechar()}>
  <div>
    <h2 id="t-captura">Anotar para depois</h2>
    <NovaTarefa bind:jogo escolher foco dica="Uma dica, um link, algo para tentar" pronto={fechar} />
  </div>
</dialog>

<style>
  div { padding: 20px; }
  h2 { margin-bottom: 12px; }
</style>
