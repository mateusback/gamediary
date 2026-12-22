<script lang="ts">
  import { open } from '@tauri-apps/plugin-dialog'
  import ChevronRight from '@lucide/svelte/icons/chevron-right'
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
    anexo, app, atualizar, daTela, gravarPendentes, ir, jogado, jogoDaVez, jogoDe, matiz, mudarTema, parar, recarregar, tentar,
  } from '../lib/estado.svelte'
  import { dataCurta, duracao } from '../lib/formato'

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

  const tema = $derived(
    {
      auto: { nome: 'Tema do Windows', vai: 'claro', Icone: Monitor },
      claro: { nome: 'Tema claro', vai: 'escuro', Icone: Sun },
      escuro: { nome: 'Tema escuro', vai: 'auto', Icone: Moon },
    }[app.tema] as { nome: string; vai: 'claro' | 'escuro' | 'auto'; Icone: typeof Sun },
  )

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
    <svg viewBox="24 24 464 464" width="24" height="24" aria-hidden="true">
      <rect fill="#f7bf2f" x="24" y="24" width="464" height="464" rx="112" />
      <path fill="#1f1c16" d="M152 112H176V400H152a24 24 0 0 1-24-24V136a24 24 0 0 1 24-24ZM200 112H292a66 66 0 0 1 0 132H200ZM200 268H318a66 66 0 0 1 0 132H200Z" />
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
    <ListChecks size={16} /><span>Para fazer</span>{#if abertas}<i class="num">{abertas}</i>{/if}
  </button>
  <button class="linha" onclick={() => (app.captura = true)} title="Ctrl Alt G, mesmo com o app minimizado">
    <NotebookPen size={16} /><span>Anotar rápido</span>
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
              <span>{s.titulo || dataCurta(s.data)}</span>{#if s.titulo}<i>{dataCurta(s.data)}</i>{/if}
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
        Guardados<i class="num">{guardados.length}</i>
      </button>
      {#if verGuardados}{#each guardados as j (j.id)}{@render arvoreDe(j)}{/each}{/if}
    {/if}
    <button class="linha novo" onclick={() => (app.ficha = 'novo')}><Plus size={16} /><span>Adicionar jogo</span></button>
  </div>

  {#if correndo}
    <div class="relogio" style:--h={matiz(correndo)}>
      <div><span>{correndo.nome}</span><b class="num">{duracao(minutos)}</b></div>
      <button class="botao forte" onclick={parar}><Square size={16} />Parei de jogar</button>
    </div>
  {/if}

  {#if app.versao && !app.relogio}
    <button class="linha nova" onclick={atualizar} disabled={app.atualizando}>
      <span>{app.atualizando ? 'Baixando' : 'Versão'} {app.versao}</span>{#if !app.atualizando}<em>Atualizar</em>{/if}
    </button>
  {/if}
  <div class="pe">
    <button class="icone" onclick={() => mudarTema(tema.vai)} aria-label={tema.nome} title={tema.nome}><tema.Icone size={16} /></button>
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
  .nome b { background: light-dark(oklch(0.75 0.06 var(--h)), oklch(0.5 0.06 var(--h))); }
  .sessao { padding-left: 28px; height: 28px; font-size: 13px; }
  .nada { padding: 4px 8px 4px 28px; }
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
  .pe em { font-style: normal; font-size: 13px; color: var(--apagado); }
</style>
