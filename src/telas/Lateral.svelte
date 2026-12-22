<script lang="ts">
  import { open } from '@tauri-apps/plugin-dialog'
  import ChevronRight from '@lucide/svelte/icons/chevron-right'
  import FolderOpen from '@lucide/svelte/icons/folder-open'
  import ListChecks from '@lucide/svelte/icons/list-checks'
  import NotebookPen from '@lucide/svelte/icons/notebook-pen'
  import Play from '@lucide/svelte/icons/play'
  import Plus from '@lucide/svelte/icons/plus'
  import Search from '@lucide/svelte/icons/search'
  import Square from '@lucide/svelte/icons/square'
  import { api, type Jogo } from '../lib/api'
  import {
    anexo, app, daTela, gravarPendentes, ir, jogado, jogoDaVez, jogoDe, matiz, parar, recarregar, tentar,
  } from '../lib/estado.svelte'
  import { dataCurta, duracao, slot } from '../lib/formato'

  const jogos = $derived(app.bib?.jogos ?? [])
  const vez = $derived(jogoDaVez())
  const guardados = $derived(jogos.filter((j) => j.id !== vez?.id))
  // Fechado de propósito: os outros jogos ficam a um clique, não na cara.
  let verGuardados = $state(false)
  const abertas = $derived(
    [...(app.bib?.entrada ?? []), ...jogos.flatMap((j) => j.tarefas)].filter((t) => !t.feita).length,
  )
  let abertos = $state<Record<string, boolean>>({})
  $effect(() => {
    const j = daTela()
    if (!j) return
    abertos[j.id] = true
    if (j.id !== vez?.id) verGuardados = true
  })
  const correndo = $derived(app.relogio && jogoDe(app.relogio.jogo))
  const minutos = $derived(app.relogio ? Math.floor(jogado(app.relogio) / 60000) : 0)

  async function trocarPasta() {
    const pasta = await open({ directory: true, title: 'Onde guardar o diário' })
    if (!pasta || !(await gravarPendentes())) return
    if (await tentar(() => api.trocarPasta(pasta))) {
      app.tela = { tipo: 'continuar' }
      await recarregar()
    }
  }
</script>

<nav aria-label="Diário">
  <div class="logo">
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
      <path d="M4 1h9l4 4v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2z" fill="var(--acento)" />
      <path d="M5 4h2v3H5zM8.500 4h2v3h-2zM5 11h9v1.500H5zM5 14.500h6V16H5z" fill="#0f0f10" />
    </svg>
    Gamediary
  </div>

  <button class="linha busca" onclick={() => (app.paleta = true)}>
    <Search size={16} /><span>Buscar</span><kbd>Ctrl K</kbd>
  </button>
  <button class={['linha', { ativa: app.tela.tipo === 'continuar' }]} onclick={() => ir({ tipo: 'continuar' })}>
    <Play size={16} /><span>Continuar</span>
  </button>
  <button class={['linha', { ativa: app.tela.tipo === 'fazer' }]} onclick={() => ir({ tipo: 'fazer' })}>
    <ListChecks size={16} /><span>Para fazer</span>{#if abertas}<i class="mono">{abertas}</i>{/if}
  </button>
  <button class="linha" onclick={() => (app.captura = true)} title="Funciona com o app minimizado">
    <NotebookPen size={16} /><span>Anotar rápido</span><kbd>Ctrl Alt G</kbd>
  </button>

  <div class="arvore">
    {#snippet arvoreDe(j: Jogo)}
        <div
          class={['linha jogo', { ativa: app.tela.tipo === 'jogo' && app.tela.jogo === j.id }]}
          style:--h={matiz(j)}
        >
          <button
            class="seta"
            aria-label={abertos[j.id] ? `Fechar ${j.nome}` : `Abrir ${j.nome}`}
            aria-expanded={!!abertos[j.id]}
            onclick={() => (abertos[j.id] = !abertos[j.id])}
          >
            <ChevronRight size={16} style={abertos[j.id] ? 'transform:rotate(90deg)' : ''} />
          </button>
          <button class="nome" onclick={() => ir({ tipo: 'jogo', jogo: j.id })}>
            {#if j.capa}<img src={anexo(j.capa)} alt="" />{:else}<b></b>{/if}
            <span>{j.nome}</span>
          </button>
        </div>
        {#if abertos[j.id]}
          {#each j.sessoes as s (s.id)}
            <button
              class={['linha sessao', { ativa: app.tela.tipo === 'sessao' && app.tela.jogo === j.id && app.tela.sessao === s.id }]}
              onclick={() => ir({ tipo: 'sessao', jogo: j.id, sessao: s.id })}
            >
              <i class="mono">{slot(s.numero)}</i><span>{s.titulo || dataCurta(s.data)}</span>
            </button>
          {:else}
            <p class="meta nada">Nenhuma sessão ainda</p>
          {/each}
        {/if}
    {/snippet}
    {#if vez}
      <h2>Jogo da vez</h2>
      {@render arvoreDe(vez)}
    {/if}
    {#if guardados.length}
      <button class="grupo" aria-expanded={verGuardados} onclick={() => (verGuardados = !verGuardados)}>
        Guardados<i class="mono">{guardados.length}</i>
      </button>
      {#if verGuardados}{#each guardados as j (j.id)}{@render arvoreDe(j)}{/each}{/if}
    {/if}
    <button class="linha novo" onclick={() => (app.ficha = 'novo')}><Plus size={16} /><span>Adicionar jogo</span></button>
  </div>

  {#if correndo}
    <div class="relogio" style:--h={matiz(correndo)}>
      <div><span>{correndo.nome}</span><b class="mono">{duracao(minutos)}</b></div>
      <button class="botao forte" onclick={parar}><Square size={16} />Parei de jogar</button>
    </div>
  {/if}

  <div class="pe">
    <button class="linha" onclick={trocarPasta} title={app.bib?.pasta}>
      <span>{app.bib?.pasta.split(/[\\/]/).pop()}</span><em>Trocar</em>
    </button>
    <button class="icone" onclick={() => tentar(api.abrirPasta)} aria-label="Abrir a pasta das notas" title="Abrir a pasta das notas">
      <FolderOpen size={16} />
    </button>
  </div>
</nav>

<style>
  nav {
    width: 264px; flex: none; display: flex; flex-direction: column; gap: 2px; padding: 16px 12px 12px;
    background: var(--fundo-0); box-shadow: inset -1px 0 0 var(--fio); min-height: 0;
  }
  .logo { display: flex; align-items: center; gap: 8px; padding: 0 8px 16px; font: 600 17px/20px var(--titulo); }
  .linha {
    display: flex; align-items: center; gap: 8px; width: 100%; height: 32px; flex: none; padding: 0 8px; border-radius: 8px;
    font-size: 14px; color: var(--suave); transition: background-color 140ms var(--curva), color 140ms var(--curva);
  }
  .linha:hover { background: #1a1a1c; color: var(--texto); }
  .ativa, .ativa:hover { background: var(--alto); color: var(--texto); }
  .linha span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .linha i { font-style: normal; color: var(--apagado); }
  .busca { margin-bottom: 8px; box-shadow: inset 0 0 0 1px var(--fio); }
  .arvore { flex: 1; min-height: 0; overflow-y: auto; margin: 0 -12px; padding: 0 12px 12px; display: flex; flex-direction: column; gap: 2px; }
  h2 { font-size: 13px; line-height: 16px; color: var(--apagado); padding: 24px 8px 8px; font-weight: 400; }
  .grupo { display: flex; justify-content: space-between; padding: 24px 8px 8px; font-size: 13px; line-height: 16px; color: var(--apagado); }
  .grupo:hover { color: var(--texto); }
  .grupo i { font-style: normal; }
  .jogo { padding: 0; gap: 0; }
  .seta { width: 28px; height: 32px; display: grid; place-items: center; color: var(--apagado); }
  .seta :global(svg) { transition: transform 160ms var(--curva); }
  .nome { flex: 1; min-width: 0; height: 32px; display: flex; align-items: center; gap: 8px; padding-right: 8px; }
  .nome img, .nome b { width: 16px; height: 24px; border-radius: 3px; object-fit: cover; flex: none; }
  .nome b { background: oklch(0.45 0.07 var(--h)); }
  .sessao { padding-left: 28px; height: 28px; font-size: 13px; }
  .nada { padding: 4px 8px 4px 28px; }
  .novo { margin-top: 8px; color: var(--apagado); }
  .relogio {
    display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 12px; margin: 8px 0; border-radius: 12px;
    background: var(--cartao); box-shadow: inset 0 0 0 1px var(--fio);
  }
  .relogio div { flex: 1 0 100%; display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 14px; }
  .relogio div span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .relogio b { color: var(--acento); flex: none; }
  .relogio .botao { flex: 1; justify-content: center; }
  .pe { display: flex; align-items: center; gap: 4px; padding-top: 8px; box-shadow: 0 -1px 0 var(--fio); }
  .pe .linha { flex: 1; min-width: 0; width: auto; }
  .pe em { font-style: normal; font-size: 13px; color: var(--apagado); }
</style>
