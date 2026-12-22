<script lang="ts">
  import { tx } from '../lib/idioma'
  import { agoraNao, app, jogoDaVez, jogoDe, nuncaPerguntar, type Pergunta, registrar } from '../lib/estado.svelte'

  let { q }: { q: Pergunta } = $props()
  const correndo = $derived(app.relogio && !app.relogio.fim ? (jogoDe(app.relogio.jogo)?.nome ?? app.relogio.jogo) : '')
  const vez = $derived(jogoDaVez())
</script>

<section aria-labelledby="t-registrar">
  <div class="texto">
  <h2 id="t-registrar">{tx('Registrar {nome}?', { nome: q.nome })}</h2>
  <p>
    {#if correndo}{tx('A sessão de {nome} pausa e volta depois', { nome: correndo })}
    {:else if vez && app.vigiar}{tx('O jogo da vez é {nome}', { nome: vez.nome })}
    {:else}{tx('Conto o tempo e guardo no diário quando você fechar')}{/if}
  </p>
  </div>
  <div class="acoes">
    <button class="botao forte" onclick={registrar}>{tx('Registrar')}</button>
    <button class="botao quieto" onclick={agoraNao}>{tx('Agora não')}</button>
    <button class="botao quieto" onclick={nuncaPerguntar}>{tx('Nunca para este')}</button>
  </div>
</section>

<style>
  section {
    flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 12px 24px; padding: 12px 32px;
    background: var(--cartao); box-shadow: inset 0 1px 0 var(--fio); animation: subir 200ms var(--curva);
  }
  .texto { flex: 1; min-width: 240px; }
  h2 { overflow-wrap: anywhere; }
  p { font-size: 14px; line-height: 20px; color: var(--suave); }
  .acoes { display: flex; flex-wrap: wrap; gap: 4px; }
</style>
