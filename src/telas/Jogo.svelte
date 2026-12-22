<script lang="ts">
  import { ask } from '@tauri-apps/plugin-dialog'
  import Image from '@lucide/svelte/icons/image'
  import Mic from '@lucide/svelte/icons/mic'
  import PenLine from '@lucide/svelte/icons/pen-line'
  import Play from '@lucide/svelte/icons/play'
  import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal'
  import Trash2 from '@lucide/svelte/icons/trash-2'
  import { api } from '../lib/api'
  import { anexo, app, aoSair, avisar, escrever, foco, ir, jaJoguei, jogoDe, querJogar, tentar } from '../lib/estado.svelte'
  import { criarEditor } from '../lib/editor'
  import { dataCurta, duracao, nomeStatus, plural, slot } from '../lib/formato'
  import NovaTarefa from './NovaTarefa.svelte'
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
    const ed = criarEditor(el, inicial, 'Builds, segredos, mapa, o que quiser guardar', (t) => {
      novo = t
      clearTimeout(espera)
      espera = window.setTimeout(() => void tentar(salvar), 600)
    })
    const sair = aoSair(salvar)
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
    const sim = await ask(`${plural(j.sessoes.length, 'sessão vai', 'sessões vão')} junto. Dá para recuperar pela Lixeira do Windows.`, {
      title: `Apagar ${j.nome}`, kind: 'warning', okLabel: 'Apagar', cancelLabel: 'Cancelar',
    })
    if (!sim) return
    await ir({ tipo: 'continuar' })
    if (await tentar(() => api.apagar(id, null))) {
      await ir({ tipo: 'continuar' })
      avisar('Jogo na Lixeira')
    }
  }
</script>

{#if j}
  <div class={['palco', { semarte: !j.fundo }]}>
    {#if j.fundo}<img src={anexo(j.fundo)} alt="" />{/if}
  </div>
  <div class="pagina">
    <header>
      {#if j.capa}<img class="capa" src={anexo(j.capa)} alt="" />{/if}
      <div>
        <h1>{j.nome}</h1>
        <p class="meta">
          {[f ? `Jogo da vez, ${f.feitas} de ${f.meta}` : nomeStatus(j.status), j.plataforma, plural(j.sessoes.length, 'sessão', 'sessões'), total ? duracao(total) : ''].filter(Boolean).join(', ')}
        </p>
      </div>
      <div class="acoes">
        <button class="icone" onclick={() => (app.ficha = id)} aria-label="Editar jogo" title="Editar jogo"><SlidersHorizontal size={16} /></button>
        <button class="icone" onclick={apagar} aria-label="Apagar jogo" title="Apagar jogo"><Trash2 size={16} /></button>
        {#if !app.relogio}<button class="botao quieto" onclick={() => jaJoguei(j)}>Já joguei</button>{/if}
        {#if app.relogio?.jogo !== id}
          <button class="botao" onclick={() => querJogar(j)}><Play size={16} />{f ? 'Jogar' : 'Jogar este'}</button>
        {/if}
        <button class="botao forte" onclick={() => escrever(id)}><PenLine size={16} />Escrever</button>
      </div>
    </header>

    <div class="colunas">
      <section>
        <h2>Diário</h2>
        {#each j.sessoes as s (s.id)}
          <button class="sessao" onclick={() => ir({ tipo: 'sessao', jogo: id, sessao: s.id })}>
            <span class="slot">{slot(s.numero)}</span>
            <span class="corpo">
              <strong>{s.titulo || dataCurta(s.data)}</strong>
              {#if s.resumo}<span class="resumo">{s.resumo}</span>{/if}
              <span class="mono">
                {[s.titulo ? dataCurta(s.data) : '', s.minutos ? duracao(s.minutos) : '', s.como_foi ?? ''].filter(Boolean).join('  ')}
                {#if s.audios}<Mic size={16} aria-label="Tem áudio" />{/if}
                {#if s.fotos.length}<Image size={16} aria-label="Tem foto" />{/if}
              </span>
            </span>
            {#if s.fotos[0]}<img src={anexo(s.fotos[0])} alt="" loading="lazy" />{/if}
          </button>
        {:else}
          <p class="vazio">Cada sessão vira uma página aqui. A primeira pode ser uma linha só</p>
        {/each}
      </section>
      <aside>
        <section>
          <h2>Para fazer</h2>
          <NovaTarefa jogo={id} />
          <ul>{#each abertas as t (t.arquivo + t.linha + t.bruto)}<Tarefa {t} jogo={id} />{/each}</ul>
          {#if feitas.length}
            <button class="mais" aria-expanded={verFeitas} onclick={() => (verFeitas = !verFeitas)}>
              {verFeitas ? 'Esconder feitas' : plural(feitas.length, 'feita', 'feitas')}
            </button>
            {#if verFeitas}<ul>{#each feitas as t (t.arquivo + t.linha + t.bruto)}<Tarefa {t} jogo={id} />{/each}</ul>{/if}
          {/if}
        </section>
        <section>
          <h2>Anotações</h2>
          <div class="notas" {@attach notas}></div>
        </section>
      </aside>
    </div>
  </div>
{:else}
  <p class="sumiu vazio">Esse jogo não está mais na pasta do diário</p>
{/if}

<style>
  .palco { position: relative; height: 240px; background: oklch(0.25 0.035 var(--h)); }
  .palco.semarte { height: 96px; }
  .palco img { width: 100%; height: 100%; object-fit: cover; object-position: 50% 25%; }
  .palco::after { content: ''; position: absolute; inset: 0; background: linear-gradient(to top, #141415, rgb(20 20 21 / 0.1)); }
  .pagina { position: relative; max-width: 1120px; margin: -64px auto 0; padding: 0 32px 80px; }
  header { display: flex; align-items: flex-end; gap: 20px; margin-bottom: 40px; }
  header > div:nth-last-child(2) { flex: 1; min-width: 0; }
  header .meta { margin-top: 4px; color: var(--suave); }
  .capa { width: 96px; height: 144px; object-fit: cover; border-radius: 10px; }
  .acoes { display: flex; align-items: center; gap: 8px; }
  .colunas { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 48px; }
  h2 { margin-bottom: 12px; }
  .sessao { display: flex; align-items: flex-start; gap: 16px; width: calc(100% + 24px); margin: 0 -12px; padding: 16px 12px; border-radius: 12px; transition: background-color 140ms var(--curva); }
  .sessao:hover { background: var(--cartao); }
  .sessao:hover .slot { background: var(--acento); color: #141415; }
  .corpo { flex: 1; min-width: 0; display: grid; gap: 4px; }
  .corpo strong { font-weight: 500; }
  .resumo { color: var(--suave); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .corpo .mono { display: flex; align-items: center; gap: 8px; color: var(--apagado); white-space: pre; }
  .sessao img { width: 112px; height: 72px; object-fit: cover; border-radius: 8px; flex: none; }
  aside { display: grid; gap: 40px; align-content: start; }
  ul { padding: 0; margin-top: 8px; }
  .mais { font-size: 14px; color: var(--apagado); padding-top: 8px; }
  .mais:hover { color: var(--texto); }
  .notas { padding: 12px 16px; border-radius: 12px; background: var(--cartao); box-shadow: inset 0 0 0 1px var(--fio); }
  .notas :global(.cm-editor) { font-size: 15px; line-height: 24px; }
  .notas :global(.cm-content) { min-height: 96px; }
  .sumiu { padding: 40px 32px; }
  @media (max-width: 1160px) { .colunas { grid-template-columns: minmax(0, 1fr); } }
</style>
