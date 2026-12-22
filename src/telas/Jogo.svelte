<script lang="ts">
  import { tx } from '../lib/idioma'
  import type { EditorView } from '@codemirror/view'
  import { ask } from '@tauri-apps/plugin-dialog'
  import Image from '@lucide/svelte/icons/image'
  import Mic from '@lucide/svelte/icons/mic'
  import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal'
  import Trash2 from '@lucide/svelte/icons/trash-2'
  import { api } from '../lib/api'
  import { anexo, app, aoSair, avisar, escrever, foco, ir, jaJoguei, jogoDe, querJogar, tentar } from '../lib/estado.svelte'
  import { criarEditor, falaNaNota, prontos } from '../lib/editor'
  import { dataCurta, deixou, duracao, joguei, nomeStatus, plural } from '../lib/formato'
  import NovaTarefa from './NovaTarefa.svelte'
  import Selo from './Selo.svelte'
  import Tarefa from './Tarefa.svelte'

  let { id }: { id: string } = $props()
  const j = $derived(jogoDe(id))
  const abertas = $derived(j?.tarefas.filter((t) => !t.feita) ?? [])
  const feitas = $derived(j?.tarefas.filter((t) => t.feita) ?? [])
  const f = $derived(foco()?.jogo === id ? foco() : null)
  const total = $derived(j?.sessoes.reduce((a, s) => a + s.minutos, 0) ?? 0)
  let verFeitas = $state(false)

  function notas(el: HTMLElement) {
    // Lido uma vez só: recarregar a biblioteca não pode mexer no que está sendo escrito.
    let novo: string | null = null
    let espera = 0
    const salvar = async () => {
      clearTimeout(espera)
      if (novo === null) return
      const t = novo
      await api.salvarNotas(id, t)
      if (novo === t) novo = null
    }
    const ed: EditorView = criarEditor(el, inicial, tx('Builds, segredos, mapa, o que quiser guardar'), (t) => {
      novo = t
      clearTimeout(espera)
      espera = window.setTimeout(() => void tentar(salvar), 600)
    }, { falar: falaNaNota(() => ed, id) })
    const sair = aoSair(async () => {
      await prontos(ed)
      await salvar()
    })
    return () => {
      sair()
      clearTimeout(espera)
      ed.destroy()
    }
  }
  // svelte-ignore state_referenced_locally
  const inicial = jogoDe(id)?.notas ?? ''

  async function apagar() {
    if (!j) return
    const sim = await ask(tx('{sessoes} junto. Dá para recuperar pela Lixeira do Windows.', { sessoes: plural(j.sessoes.length, 'sessão vai', 'sessões vão') }), {
      title: tx('Apagar {nome}', { nome: j.nome }), kind: 'warning', okLabel: tx('Apagar'), cancelLabel: tx('Cancelar'),
    })
    if (!sim) return
    await ir({ tipo: 'continuar' })
    if (await tentar(() => api.apagar(id, null))) {
      await ir({ tipo: 'continuar' })
      avisar(tx('Jogo na Lixeira'))
    }
  }
</script>

{#if j}
  <div class="pagina">
    {#if j.fundo}<img class="arte" src={anexo(j.fundo)} alt="" />{/if}
    <header>
      {#if !j.fundo && j.capa}<img class="capa" src={anexo(j.capa)} alt="" />{/if}
      <div>
        <h1>{j.nome}</h1>
        <p class="meta">
          {[f ? tx('Jogo da vez, {n} de {total}', { n: f.feitas, total: f.meta }) : nomeStatus(j.status), j.plataforma, plural(j.sessoes.filter(joguei).length, 'sessão', 'sessões'), total ? duracao(total) : ''].filter(Boolean).join(', ')}
        </p>
      </div>
      <div class="acoes">
        <button class="icone" onclick={() => (app.ficha = id)} aria-label={tx('Editar jogo')} title={tx('Editar jogo')}><SlidersHorizontal size={16} /></button>
        <button class="icone" onclick={apagar} aria-label={tx('Apagar jogo')} title={tx('Apagar jogo')}><Trash2 size={16} /></button>
        {#if !app.relogio}<button class="botao quieto" onclick={() => jaJoguei(j)}>{tx('Já joguei')}</button>{/if}
        <button class="botao" onclick={() => escrever(id)}>{tx('Escrever')}</button>
        {#if app.relogio?.jogo !== id}
          <button class="botao forte" onclick={() => querJogar(j)}>{f ? tx('Jogar') : tx('Jogar este')}</button>
        {/if}
      </div>
    </header>

    <div class="colunas">
      <section>
        <h2>{tx('Diário')}</h2>
        {#each j.sessoes as s (s.id)}
          <button class="sessao" onclick={() => ir({ tipo: 'sessao', jogo: id, sessao: s.id })}>
            <span class="dia">{dataCurta(s.data)}</span>
            <span class="corpo">
              {#if s.titulo}<strong>{s.titulo}</strong>{/if}
              {#if s.resumo}<span class="resumo">{s.resumo}</span>{:else if !s.titulo}<span class="resumo">{deixou(s) || tx('Sem texto')}</span>{/if}
              <span class="meta num">
                {s.minutos ? duracao(s.minutos) : ''}
                {#if s.como_foi}<Selo valor={s.como_foi} comNome />{/if}
                {#if s.audios}<Mic size={16} aria-label={tx('Tem áudio')} />{/if}
                {#if s.fotos.length}<Image size={16} aria-label={tx('Tem foto')} />{/if}
              </span>
            </span>
            {#if s.fotos[0]}<img src={anexo(s.fotos[0])} alt="" loading="lazy" />{/if}
          </button>
        {:else}
          <p class="vazio">{tx('Cada sessão vira uma página aqui. A primeira pode ser uma linha só')}</p>
        {/each}
      </section>
      <aside>
        <section>
          <h2>{tx('Para fazer')}</h2>
          <NovaTarefa jogo={id} />
          <ul>{#each abertas as t (t.arquivo + t.linha + t.bruto)}<Tarefa {t} jogo={id} />{/each}</ul>
          {#if feitas.length}
            <button class="mais" aria-expanded={verFeitas} onclick={() => (verFeitas = !verFeitas)}>
              {verFeitas ? tx('Esconder feitas') : plural(feitas.length, 'feita', 'feitas')}
            </button>
            {#if verFeitas}<ul>{#each feitas as t (t.arquivo + t.linha + t.bruto)}<Tarefa {t} jogo={id} />{/each}</ul>{/if}
          {/if}
        </section>
        <section>
          <h2>{tx('Anotações')}</h2>
          <div class="notas" {@attach notas}></div>
        </section>
      </aside>
    </div>
  </div>
{:else}
  <p class="sumiu vazio">{tx('Esse jogo não está mais na pasta do diário')}</p>
{/if}

<style>
  .pagina { max-width: 1040px; margin: 0 auto; padding: 24px 32px 80px; }
  .arte { display: block; width: 100%; height: 200px; object-fit: cover; object-position: 50% 25%; border-radius: 16px; margin-bottom: 24px; }
  header { display: flex; align-items: center; gap: 20px; margin-bottom: 48px; }
  header > div:nth-last-child(2) { flex: 1; min-width: 0; }
  .capa { width: 64px; height: 96px; object-fit: cover; border-radius: 8px; }
  .acoes { display: flex; align-items: center; gap: 8px; }
  @media (max-width: 1080px) { header { flex-wrap: wrap; } header > div:nth-last-child(2) { flex-basis: 320px; } }
  .colunas { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 64px; }
  h2 { margin-bottom: 12px; }
  .sessao { display: flex; align-items: flex-start; gap: 16px; width: calc(100% + 24px); margin: 0 -12px; padding: 16px 12px; border-radius: 12px; transition: background-color 140ms var(--curva); }
  .sessao:hover { background: color-mix(in oklch, var(--alto) 50%, transparent); }
  .dia { width: 56px; flex: none; color: var(--apagado); font-size: 14px; }
  .corpo { flex: 1; min-width: 0; display: grid; gap: 4px; }
  .corpo strong { font-weight: 500; }
  .resumo { color: var(--suave); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .corpo .num { display: flex; align-items: center; gap: 8px; }
  .sessao img { width: 112px; height: 72px; object-fit: cover; border-radius: 8px; flex: none; }
  aside { display: grid; grid-template-columns: minmax(0, 1fr); gap: 40px; align-content: start; }
  ul { padding: 0; margin-top: 8px; }
  .mais { font-size: 14px; color: var(--apagado); padding-top: 8px; }
  .mais:hover { color: var(--texto); }
  .notas { --foto: 240px; --alca: -44px; padding: 12px 16px; border-radius: 12px; background: var(--cartao); box-shadow: inset 0 0 0 1px var(--fio); }
  .notas :global(.cm-editor) { font-size: 15px; line-height: 24px; }
  .notas :global(.cm-content) { min-height: 96px; }
  .sumiu { padding: 40px 32px; }
  @media (max-width: 1160px) { .colunas { grid-template-columns: minmax(0, 1fr); } }
</style>
