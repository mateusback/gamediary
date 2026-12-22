<script lang="ts">
  import { nomeAtalho } from '../lib/atalho'
  import { tx } from '../lib/idioma'
  import { app, ir, matiz } from '../lib/estado.svelte'
  import NovaTarefa from './NovaTarefa.svelte'
  import Tarefa from './Tarefa.svelte'

  let feitas = $state(false)
  const ver = $derived((l: import('../lib/api').Tarefa[]) => l.filter((t) => t.feita === feitas))
  const entrada = $derived(ver(app.bib?.entrada ?? []))
  const grupos = $derived((app.bib?.jogos ?? []).map((j) => ({ j, l: ver(j.tarefas) })).filter((g) => g.l.length))
</script>

<div class="pagina">
  <header>
    <h1>{tx('Para fazer')}</h1>
    <div class="abas" role="group" aria-label={tx('Mostrar')}>
      <button aria-pressed={!feitas} onclick={() => (feitas = false)}>{tx('Abertas')}</button>
      <button aria-pressed={feitas} onclick={() => (feitas = true)}>{tx('Feitas')}</button>
    </div>
  </header>
  <NovaTarefa escolher dica={tx('Uma dica, um link, algo para tentar')} />

  {#if entrada.length}
    <section>
      <h2>{tx('Caixa de entrada')}</h2>
      <ul>{#each entrada as t (t.arquivo + t.linha + t.bruto)}<Tarefa {t} mover />{/each}</ul>
    </section>
  {/if}
  {#each grupos as { j, l } (j.id)}
    <section style:--h={matiz(j)}>
      <h2><button onclick={() => ir({ tipo: 'jogo', jogo: j.id })}>{j.nome}</button></h2>
      <ul>{#each l as t (t.arquivo + t.linha + t.bruto)}<Tarefa {t} jogo={j.id} />{/each}</ul>
    </section>
  {/each}
  {#if !entrada.length && !grupos.length}
    <p class="vazio">
      {feitas
        ? tx('O que você marcar como feito aparece aqui')
        : app.atalhos.anotar.atalho
          ? tx('Viu algo legal sobre um jogo? Cole o link aqui, ou aperte {atalho} de qualquer lugar do Windows', { atalho: nomeAtalho(app.atalhos.anotar.atalho) })
          : tx('Viu algo legal sobre um jogo? Cole o link aqui')}
    </p>
  {/if}
</div>

<style>
  .pagina { max-width: 800px; margin: 0 auto; padding: 40px 32px 80px; }
  header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 24px; }
  .abas { display: flex; gap: 2px; padding: 4px; border-radius: 10px; background: var(--alto); }
  .abas button { height: 28px; padding: 0 12px; border-radius: 6px; font-size: 14px; color: var(--suave); }
  .abas [aria-pressed='true'] { background: var(--marcado); color: var(--texto); }
  section { margin-top: 40px; }
  h2 { margin-bottom: 8px; }
  h2 button:hover { color: var(--acento); }
  ul { padding: 0; }
  .vazio { margin-top: 40px; }
</style>
