<script lang="ts">
  import { idioma, tx, txErro } from './lib/idioma'
  import { destino, type Momento, receber, type Resposta } from './lib/momento'
  import { onMount } from 'svelte'
  import { api } from './lib/api'
  import { emitTo, listen } from '@tauri-apps/api/event'
  import { getCurrentWindow } from '@tauri-apps/api/window'
  import Lateral from './telas/Lateral.svelte'
  import Continuar from './telas/Continuar.svelte'
  import Jogo from './telas/Jogo.svelte'
  import Sessao from './telas/Sessao.svelte'
  import ParaFazer from './telas/ParaFazer.svelte'
  import Calendario from './telas/Calendario.svelte'
  import Captura from './telas/Captura.svelte'
  import Paleta from './telas/Paleta.svelte'
  import Ficha from './telas/Ficha.svelte'
  import EmJogo from './telas/EmJogo.svelte'
  import Config from './telas/Config.svelte'
  import Confirmar from './telas/Confirmar.svelte'
  import Fim from './telas/Fim.svelte'
  import Registrar from './telas/Registrar.svelte'
  import Riscar from './telas/Riscar.svelte'
  import Troca from './telas/Troca.svelte'
  import { vozAndou } from './lib/voz'
  import {
    app, atual, aVigiar, avisar, daTela, escrever, gravarPendentes, lerSteam, matiz, mudarAtalho, mudarTelaPrint, mudarTema, nomeJogando,
    procurarAtualizacao, programasMudaram, pulsar, recarregar, registrar, steamMudou, tentar, trocarFoto,
  } from './lib/estado.svelte'

  const BANDEJA = 'gamediary.bandeja'
  mudarTema(app.tema)
  void api.mudarIdioma(idioma === 'en').catch(() => {})

  /** A Steam fala primeiro: um jogo dela não conta de novo como programa. */
  let pronto = $state(false)
  let vigiando = false

  const naLive = $derived(nomeJogando())
  $effect(() => {
    const nome = naLive
    void tentar(() => api.jogando(nome))
  })

  // A janela do print só existe para quem está jogando; fora disso, ela abre no primeiro uso.
  $effect(() => {
    if (naLive && app.atalhos.print.atalho) void api.momentoPreparar().catch(() => {})
  })
  $effect(() => {
    if (naLive && app.atalhos.caderno.atalho) void api.cadernoPreparar().catch(() => {})
  })
  $effect(() => localStorage.setItem('gamediary.destino', app.bib ? (destino()?.id ?? '') : ''))
  const corDoPrint = $derived(app.bib ? matiz(destino()) : 78)
  $effect(() => localStorage.setItem('gamediary.cor', String(corDoPrint)))

  const vigiados = $derived(aVigiar().join('|'))
  $effect(() => {
    if (!pronto) return
    const lista = vigiados.split('|').filter(Boolean)
    const primeira = !vigiando
    vigiando = true
    void api.vigiarProgramas(lista).then((l) => programasMudaram(l, primeira)).catch(() => {})
  })

  onMount(() => {
    void recarregar().then(async () => {
      void lerSteam()
      void api.vozPronta().then((v) => (app.voz.pronta = v))
      await steamMudou(await api.steamRodando(), true)
      pronto = true
    })
    const relogio = setInterval(pulsar, 1000)
    void procurarAtualizacao()
    void api.comWindows().then((v) => (app.comWindows = v))
    const inicio = listen<boolean>('inicio', (e) => (app.comWindows = e.payload))
    const versoes = setInterval(procurarAtualizacao, 6 * 3600_000)
    const steam = listen<number>('steam', (e) => void steamMudou(e.payload))
    const programas = listen<string[]>('programas', (e) => void programasMudaram(e.payload))
    // Notas mudadas em outro editor (ou pelo OneDrive) aparecem ao voltar.
    const foco = () => void recarregar()
    window.addEventListener('focus', foco)
    void mudarTelaPrint(app.telaPrint)
    void mudarAtalho('print', app.atalhos.print.atalho)
    void mudarAtalho('caderno', app.atalhos.caderno.atalho)
    void mudarAtalho('anotar', app.atalhos.anotar.atalho)
    const momento = listen<Momento>('momento-novo', async (e) => {
      const r: Resposta = await receber(e.payload).then((nome) => ({ nome }), (x) => ({ erro: x instanceof Error ? x.message : String(x) }))
      await emitTo('momento', 'momento-guardado', r)
    })
    const sim = listen('momento-sim', () => void registrar())
    const falhou = listen<string>('momento-falhou', (e) => avisar(txErro(e.payload), true))
    const mudou = listen('caderno-mudou', () => void recarregar())
    const riscou = listen<{ de: string; para: string }>('caderno-riscou', (e) => trocarFoto(e.payload.de, e.payload.para))
    const captura = listen('captura', () => abrirCaptura())
    const baixando = listen<number>('voz-baixando', (e) => (app.voz.baixando = e.payload))
    const andou = listen<[string, number]>('voz-andou', (e) => vozAndou(...e.payload))
    const janela = getCurrentWindow()
    const fechar = janela.onCloseRequested(async (e) => {
      // O X só esconde: o app segue na bandeja, vendo os jogos.
      e.preventDefault()
      if (!(await gravarPendentes()) || !(await tentar(api.esconder)) || localStorage.getItem(BANDEJA)) return
      localStorage.setItem(BANDEJA, 'sim')
      await api
        .notificar(tx('O Gamediary continua aberto'), tx('Ele fica perto do relógio. Para encerrar, clique nele com o botão direito e em Sair'))
        .catch(() => {})
    })
    const sair = listen('sair', async () => {
      if (await gravarPendentes()) await api.sair()
      else await api.chamar()
    })
    return () => {
      clearInterval(relogio)
      clearInterval(versoes)
      window.removeEventListener('focus', foco)
      void captura.then((f) => f())
      void momento.then((f) => f())
      void mudou.then((f) => f())
      void riscou.then((f) => f())
      void falhou.then((f) => f())
      void sim.then((f) => f())
      void steam.then((f) => f())
      void programas.then((f) => f())
      void baixando.then((f) => f())
      void andou.then((f) => f())
      void fechar.then((f) => f())
      void sair.then((f) => f())
      void inicio.then((f) => f())
    }
  })

  function abrirCaptura() {
    if (app.ficha !== null || app.troca !== null || app.confirmar) return
    app.paleta = false
    app.captura = true
  }

  function tecla(e: KeyboardEvent) {
    if (!e.ctrlKey || e.altKey || e.shiftKey) return
    const k = e.key.toLowerCase()
    // Riscando uma foto ou respondendo a uma pergunta, nenhum atalho troca a página por baixo.
    if (app.riscar || app.confirmar) {
      if ('knrpfg'.includes(k)) e.preventDefault()
    } else if (k === 'k') {
      e.preventDefault()
      if (!app.captura && app.ficha === null) app.paleta = !app.paleta
    } else if (k === 'n') {
      e.preventDefault()
      const j = daTela() ?? atual()
      if (j) void escrever(j.id)
      else app.ficha = 'novo'
    } else if (['r', 'p', 'f', 'g'].includes(k)) {
      // Atalhos de navegador que recarregariam a página ou abririam a impressão.
      e.preventDefault()
      if (k === 'f') app.paleta = true
    }
  }

  const jogando = $derived(!!app.relogio && !app.relogio.fim && app.tela.tipo === 'continuar')
  const cor = $derived(app.tela.tipo === 'fazer' ? 78 : matiz(daTela() ?? atual()))
</script>

<svelte:window onkeydown={tecla} ondragover={(e) => e.preventDefault()} ondrop={(e) => e.preventDefault()} />

<div class="app" style:--h={app.bib?.jogos.length ? cor : 78}>
  {#snippet pergunta()}{#if app.pergunta}<Registrar q={app.pergunta} />{/if}{/snippet}
  {#if app.bib && app.relogio?.fim}
    <div class="coluna">{#key app.relogio.comecou}<main><Fim /></main>{/key}{@render pergunta()}</div>
  {:else if app.bib}
    {#if !jogando}<Lateral />{/if}
    <div class="coluna"><main>
      {#if app.tela.tipo === 'jogo'}
        {#key app.tela.jogo}<Jogo id={app.tela.jogo} />{/key}
      {:else if app.tela.tipo === 'sessao'}
        {#key app.tela.jogo + '/' + app.tela.sessao}
          <Sessao jogo={app.tela.jogo} id={app.tela.sessao} />
        {/key}
      {:else if app.tela.tipo === 'fazer'}
        <ParaFazer />
      {:else if app.tela.tipo === 'calendario'}
        <Calendario />
      {:else if app.tela.tipo === 'config'}
        <Config />
      {:else if jogando}
        <EmJogo />
      {:else}
        <Continuar />
      {/if}
    </main>{@render pergunta()}</div>
    {#if app.paleta}<Paleta />{/if}
    {#if app.ficha !== null}<Ficha id={app.ficha} />{/if}
    {#if app.troca !== null}<Troca destino={app.troca} />{/if}
  {/if}
  {#if app.confirmar}<Confirmar {...app.confirmar} />{/if}
  {#if app.riscar}<Riscar {...app.riscar} />{/if}
  {#if app.bib && app.captura}<Captura />{/if}
  {#if app.voz.longe}
    <div class="voz" role="status" style:--p="{app.voz.longe.pct}%">
      {app.voz.longe.baixando ? tx('Baixando o reconhecimento de voz') : tx('Escrevendo o que você falou')}
      <span aria-hidden="true">{app.voz.longe.pct}%</span>
    </div>
  {/if}
  {#if app.aviso}
    <div class={['aviso', { erro: app.aviso.erro }]} role="status" popover="manual" {@attach (el) => el.showPopover()}>
      {app.aviso.texto}
      {#if app.aviso.desfazer}<button onclick={app.aviso.desfazer}>{tx('Desfazer')}</button>{/if}
    </div>
  {/if}
</div>

<style>
  .app { display: flex; height: 100%; }
  .coluna { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  main { flex: 1; min-height: 0; overflow-y: auto; }
  .aviso {
    position: fixed; inset: 24px auto auto 50%; transform: translateX(-50%); border: 0; color: var(--texto);
    padding: 12px 16px; border-radius: 10px; background: var(--cartao); font-size: 14px; line-height: 20px;
    box-shadow: inset 0 0 0 1px var(--fio), 0 8px 24px var(--sombra); max-width: 520px;
  }
  .aviso button { margin-left: 12px; font-weight: 500; text-decoration: underline; text-underline-offset: 3px; }
  .voz {
    position: fixed; right: 24px; bottom: 24px; padding: 8px 12px; display: flex; gap: 12px; overflow: hidden; border-radius: 8px; font-size: 13px; line-height: 20px;
    background: var(--alto); color: var(--suave); box-shadow: inset 0 0 0 1px var(--fio); font-variant-numeric: tabular-nums;
  }
  .voz::after { content: ''; position: absolute; left: 0; bottom: 0; height: 2px; width: var(--p); background: var(--acento); transition: width 200ms linear; }
  .erro { color: var(--erro); }
</style>
