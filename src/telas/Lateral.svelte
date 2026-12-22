<script lang="ts">
  import { idioma, trocarIdioma, tx } from '../lib/idioma'
  import { open } from '@tauri-apps/plugin-dialog'
  import CalendarDays from '@lucide/svelte/icons/calendar-days'
  import FolderOpen from '@lucide/svelte/icons/folder-open'
  import ListChecks from '@lucide/svelte/icons/list-checks'
  import NotebookPen from '@lucide/svelte/icons/notebook-pen'
  import Play from '@lucide/svelte/icons/play'
  import Plus from '@lucide/svelte/icons/plus'
  import Monitor from '@lucide/svelte/icons/monitor'
  import Moon from '@lucide/svelte/icons/moon'
  import Sun from '@lucide/svelte/icons/sun'
  import Search from '@lucide/svelte/icons/search'
  import Square from '@lucide/svelte/icons/square'
  import { api, type Jogo } from '../lib/api'
  import {
    anexo, app, atualizar, avisar, gravarPendentes, ir, jogado, jogoDaVez, jogoDe, matiz, mudarTema, parar, recarregar, tentar,
  } from '../lib/estado.svelte'
  import { duracao } from '../lib/formato'

  const jogos = $derived(app.bib?.jogos ?? [])
  const vez = $derived(jogoDaVez())
  const guardados = $derived(jogos.filter((j) => j.id !== vez?.id))
  // Fechado de propósito: os outros jogos ficam a um clique, não na cara.
  let verGuardados = $state(false)
  const abertas = $derived(
    [...(app.bib?.entrada ?? []), ...jogos.flatMap((j) => j.tarefas)].filter((t) => !t.feita).length,
  )
  $effect(() => {
    if (app.tela.tipo === 'jogo' && app.tela.jogo !== vez?.id) verGuardados = true
  })
  const correndo = $derived(app.relogio && jogoDe(app.relogio.jogo))
  const minutos = $derived(app.relogio ? Math.floor(jogado(app.relogio) / 60000) : 0)

  const tema = $derived(
    {
      auto: { nome: tx('Tema do Windows'), vai: 'claro', Icone: Monitor },
      claro: { nome: tx('Tema claro'), vai: 'escuro', Icone: Sun },
      escuro: { nome: tx('Tema escuro'), vai: 'auto', Icone: Moon },
    }[app.tema] as { nome: string; vai: 'claro' | 'escuro' | 'auto'; Icone: typeof Sun },
  )

  async function mudarIdioma() {
    // Recarregar perderia uma transcrição a caminho.
    if (app.voz.fila || app.voz.baixando !== null || app.atualizando) avisar(tx('Espere a transcrição ou o download terminar para mudar o idioma'))
    else if (await gravarPendentes()) trocarIdioma()
  }
  async function trocarPasta() {
    const pasta = await open({ directory: true, title: tx('Onde guardar o diário') })
    if (!pasta || !(await gravarPendentes())) return
    if (await tentar(() => api.trocarPasta(pasta))) {
      app.tela = { tipo: 'continuar' }
      await recarregar()
    }
  }
</script>

<nav aria-label={tx('Diário')}>
  <div class="logo">
    <svg viewBox="24 24 464 464" width="24" height="24" aria-hidden="true">
      <rect fill="#f7bf2f" x="24" y="24" width="464" height="464" rx="112" />
      <path fill="#1f1c16" d="M152 112H176V400H152a24 24 0 0 1-24-24V136a24 24 0 0 1 24-24ZM200 112H292a66 66 0 0 1 0 132H200ZM200 268H318a66 66 0 0 1 0 132H200Z" />
    </svg>
    Gamediary
    <button class="icone idioma" onclick={mudarIdioma} aria-label={tx('Idioma: português. Mudar para inglês')} title={tx('Idioma: português. Mudar para inglês')}>{idioma.toUpperCase()}</button>
  </div>

  <button class="linha busca" onclick={() => (app.paleta = true)}>
    <Search size={16} /><span>{tx('Buscar')}</span><kbd>Ctrl K</kbd>
  </button>
  <button class={['linha', { ativa: app.tela.tipo === 'continuar' }]} onclick={() => ir({ tipo: 'continuar' })}>
    <Play size={16} /><span>{tx('Continuar')}</span>
  </button>
  <button class={['linha', { ativa: app.tela.tipo === 'calendario' }]} onclick={() => ir({ tipo: 'calendario' })}>
    <CalendarDays size={16} /><span>{tx('Calendário')}</span>
  </button>
  <button class={['linha', { ativa: app.tela.tipo === 'fazer' }]} onclick={() => ir({ tipo: 'fazer' })}>
    <ListChecks size={16} /><span>{tx('Para fazer')}</span>{#if abertas}<i class="num">{abertas}</i>{/if}
  </button>
  <button class="linha" onclick={() => (app.captura = true)} title={tx('Ctrl Alt G, mesmo com o app minimizado')}>
    <NotebookPen size={16} /><span>{tx('Anotar rápido')}</span>
  </button>

  {#snippet linhaDe(j: Jogo)}
    <button
      class={['linha jogo', { ativa: app.tela.tipo === 'jogo' && app.tela.jogo === j.id }]}
      style:--h={matiz(j)}
      onclick={() => ir({ tipo: 'jogo', jogo: j.id })}
    >
      {#if j.capa}<img src={anexo(j.capa)} alt="" />{:else}<b></b>{/if}
      <span>{j.nome}</span>
      {#if j.id === vez?.id}<i aria-hidden="true">{tx('da vez')}</i>{/if}
    </button>
  {/snippet}
  {#if vez}<section class="vez" aria-label={tx('Jogo da vez')}>{@render linhaDe(vez)}</section>{/if}

  <div class="meio">
    {#if guardados.length}
      <button class="grupo" aria-expanded={verGuardados} onclick={() => (verGuardados = !verGuardados)}>
        {tx('Guardados')}<i class="num">{guardados.length}</i>
      </button>
      {#if verGuardados}{#each guardados as j (j.id)}{@render linhaDe(j)}{/each}{/if}
    {/if}
    <button class="linha novo" onclick={() => (app.ficha = 'novo')}><Plus size={16} /><span>{tx('Adicionar jogo')}</span></button>
  </div>

  {#if correndo}
    <div class="relogio" style:--h={matiz(correndo)}>
      <div title={correndo.nome}><span>{correndo.nome}</span><b class="num">{duracao(minutos)}</b></div>
      <button class="botao forte" onclick={parar}><Square size={16} />{tx('Parei de jogar')}</button>
    </div>
  {/if}

  {#if app.versao && !app.relogio}
    <button class="linha nova" onclick={atualizar} disabled={app.atualizando}>
      <span>{app.atualizando ? tx('Baixando') : tx('Versão')} {app.versao}</span>{#if !app.atualizando}<em>{tx('Atualizar')}</em>{/if}
    </button>
  {/if}
  <div class="pe">
    <button class="icone" onclick={() => mudarTema(tema.vai)} aria-label={tema.nome} title={tema.nome}><tema.Icone size={16} /></button>
    <button class="linha" onclick={trocarPasta} title={app.bib?.pasta}>
      <span>{app.bib?.pasta.split(/[\\/]/).pop()}</span><em>{tx('Trocar')}</em>
    </button>
    <button class="icone" onclick={() => tentar(api.abrirPasta)} aria-label={tx('Abrir a pasta das notas')} title={tx('Abrir a pasta das notas')}>
      <FolderOpen size={16} />
    </button>
  </div>
</nav>

<style>
  nav {
    width: 256px; flex: none; display: flex; flex-direction: column; gap: 2px; padding: 16px 12px 12px;
    background: var(--fundo-0); min-height: 0;
  }
  .logo { display: flex; align-items: center; gap: 8px; padding: 4px 8px 20px; font: 600 16px/20px 'Instrument Sans Variable', sans-serif; }
  .linha {
    display: flex; align-items: center; gap: 8px; width: 100%; height: 32px; flex: none; padding: 0 8px; border-radius: 8px;
    font-size: 14px; color: var(--suave); transition: background-color 140ms var(--curva), color 140ms var(--curva);
  }
  .linha:hover { background: color-mix(in oklch, var(--alto) 60%, transparent); color: var(--texto); }
  .ativa, .ativa:hover { background: var(--alto); color: var(--texto); }
  .linha span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nova em { font-style: normal; font-weight: 500; }
  .nova { box-shadow: inset 0 0 0 1px var(--fio); margin-top: 8px; color: var(--texto); }
  .linha i { font-style: normal; font-size: 13px; color: var(--apagado); }
  .busca kbd { opacity: 0; transition: opacity 140ms var(--curva); }
  .busca:is(:hover, :focus-visible) kbd { opacity: 1; }
  .vez { margin-top: 16px; }
  .meio { flex: 1; min-height: 0; overflow-y: auto; margin: 0 -12px; padding: 0 12px 12px; display: flex; flex-direction: column; gap: 2px; }
  .grupo { display: flex; justify-content: space-between; padding: 24px 8px 8px; font-size: 13px; line-height: 16px; color: var(--apagado); }
  .grupo:hover { color: var(--texto); }
  .grupo i { font-style: normal; }
  .jogo img, .jogo b { width: 16px; height: 24px; border-radius: 3px; object-fit: cover; flex: none; }
  .jogo b { background: light-dark(oklch(0.75 0.06 var(--h)), oklch(0.5 0.06 var(--h))); }
  .novo { margin-top: 8px; color: var(--apagado); }
  .relogio {
    display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 12px; margin: 8px 0; border-radius: 12px;
    background: var(--cartao); box-shadow: inset 0 0 0 1px var(--fio);
  }
  .relogio div { flex: 1 0 100%; display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 14px; }
  .relogio div span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .relogio b { font-weight: 500; flex: none; }
  .relogio .botao { flex: 1; justify-content: center; }
  .pe { display: flex; align-items: center; gap: 4px; padding-top: 8px; }
  .pe .linha { flex: 1; min-width: 0; width: auto; }
  .idioma { margin-left: auto; font-size: 12px; font-weight: 500; }
  .pe em { font-style: normal; font-size: 13px; color: var(--apagado); }
  @media (max-height: 719px) {
    .logo { padding-bottom: 8px; }
    .relogio { flex-wrap: nowrap; padding: 8px 8px 8px 12px; }
    .relogio div { flex: none; }
    .relogio div span { display: none; }
  }
</style>
