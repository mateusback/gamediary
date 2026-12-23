<script lang="ts">
  import { tx } from '../lib/idioma'
  import Mic from '@lucide/svelte/icons/mic'
  import { calmo } from '../lib/animar'
  import { nomeAtalho } from '../lib/atalho'
  import { api } from '../lib/api'
  import { anexo, app, descartarSessao, ir, jogado, jogoDe, parar, tentar, trocarFoto } from '../lib/estado.svelte'
  import { relogio } from '../lib/formato'
  import Foto from './Foto.svelte'
  import FotoGrande from './FotoGrande.svelte'
  import NovaTarefa from './NovaTarefa.svelte'
  import Tarefa from './Tarefa.svelte'

  const r = $derived(app.relogio!)
  const j = $derived(jogoDe(r.jogo))
  const ms = $derived(jogado(r))
  const parte = $derived(r.alvo ? Math.min(1, ms / (r.alvo * 60_000)) : 0)
  const abertas = $derived(j?.tarefas.filter((t) => !t.feita && !t.link && t.texto !== r.objetivo).slice(0, 4) ?? [])
  const demorou = $derived(!r.desde && app.agora - r.comecou > 45_000)

  // -------------------------------------------------- as fotos na mesa
  /** Centro e giro, em porcentagem do espaço livre. As mais novas caem por cima. */
  const LUGARES = [[32, 24, -5], [70, 38, 5], [30, 58, 3], [70, 74, -4], [50, 46, -8], [36, 80, 6]]
  const MAXIMO = 8
  const fotos = $derived((r.momentos ?? []).map((m, i) => ({ ...m, i })).slice(-MAXIMO))
  let lugares = $state<Record<number, { x: number; y: number; z: number }>>({})
  let frente = $state(100)
  let mao = $state<number | null>(null)
  let aberta = $state<number | null>(null)
  let grande = $state<FotoGrande>()
  const els: Record<number, HTMLElement | null> = {}
  const daAberta = $derived(aberta === null ? null : r.momentos?.[aberta])

  const lugar = (i: number) => lugares[i] ?? { x: LUGARES[i % LUGARES.length][0], y: LUGARES[i % LUGARES.length][1], z: i }
  const giro = (i: number) => LUGARES[i % LUGARES.length][2]
  // svelte-ignore state_referenced_locally
  const primeiras = new Set(fotos.map((f) => f.i))
  /** Vem de cima e de perto, bate na mesa e assenta. */
  function cair(i: number) {
    return (e: HTMLElement) => {
      if (calmo()) return
      const g = giro(i)
      const ordem = primeiras.has(i) ? fotos.findIndex((f) => f.i === i) : -1
      e.animate([
        { opacity: 0, transform: `translateY(-65%) rotate(${g * 4}deg) scale(1.7)` },
        { opacity: 1, transform: `rotate(${g * 0.4}deg) scale(0.97)`, offset: 0.62 },
        { transform: `rotate(${g * 1.25}deg) scale(1.015)`, offset: 0.8 },
        { transform: `rotate(${g}deg)` },
      ], { duration: 620, delay: ordem < 0 ? 0 : 400 + ordem * 150, easing: 'cubic-bezier(0.3, 0.1, 0.3, 1)', fill: 'backwards' })
    }
  }

  let arrasto: { dx: number; dy: number; x: number; y: number; andou: boolean } | null = null
  function pegar(e: PointerEvent, i: number) {
    if (e.button !== 0) return
    const li = els[i]!
    arrasto = { dx: e.clientX - li.offsetLeft, dy: e.clientY - li.offsetTop, x: e.clientX, y: e.clientY, andou: false }
  }
  function levar(e: PointerEvent, i: number) {
    if (!arrasto) return
    if (!arrasto.andou) {
      if (Math.hypot(e.clientX - arrasto.x, e.clientY - arrasto.y) < 5) return
      arrasto.andou = true
      mao = i
      frente++
      ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
    }
    const m = els[i]!.parentElement!
    const dentro = (v: number, max: number) => (Math.min(max, Math.max(0, v)) / max) * 100
    lugares[i] = { x: dentro(e.clientX - arrasto.dx, m.clientWidth), y: dentro(e.clientY - arrasto.dy, m.clientHeight), z: frente }
  }
  function abrir(i: number) {
    // O clique que termina um arrasto não abre a foto.
    if (arrasto?.andou) return void (arrasto = null)
    arrasto = null
    if (r.momentos?.[i]?.foto) aberta = i
  }

  // -------------------------------------------------- a poeira no ar
  /** Com o jogo na frente nada se mexe: a placa de vídeo é dele. */
  let naFrente = $state(document.hasFocus())
  let ar = $state<HTMLCanvasElement>()
  const graos = Array.from({ length: 60 }, () => ({ x: Math.random(), y: Math.random(), z: 0.3 + Math.random() * 0.7, f: Math.random() * 7 }))
  $effect(() => {
    if (!ar || !naFrente || calmo()) return
    const c = ar.getContext('2d')!
    const cor = getComputedStyle(ar).color
    let antes = performance.now()
    let id = requestAnimationFrame(function soprar(t) {
      id = requestAnimationFrame(soprar)
      const dt = Math.min(50, Math.max(0, t - antes)) / 1000
      antes = t
      const { clientWidth: w, clientHeight: h } = ar!
      if (ar!.width !== w || ar!.height !== h) [ar!.width, ar!.height] = [w, h]
      c.clearRect(0, 0, w, h)
      c.fillStyle = cor
      for (const g of graos) {
        g.y = (g.y - dt * g.z * 0.022 + 1) % 1
        g.x = (g.x + dt * Math.sin(t / 2600 + g.f) * 0.008 + 1) % 1
        c.globalAlpha = (0.15 + 0.5 * g.z) * (0.55 + 0.45 * Math.sin(t / 900 + g.f))
        c.beginPath()
        c.arc(g.x * w, g.y * h, g.z * 2, 0, 7)
        c.fill()
      }
    })
    return () => cancelAnimationFrame(id)
  })
</script>

<svelte:window onfocus={() => (naFrente = true)} onblur={() => (naFrente = false)} />

<div class={['tela mundo', { parado: !naFrente }]}>
  <div class="cenario" aria-hidden="true">
    {#if j?.fundo}<img src={anexo(j.fundo)} alt="" />{/if}
    <i class="sombra"></i>
    <canvas bind:this={ar}></canvas>
  </div>

  <div class="coluna"><div class="painel">
    <p class="nome">{j?.nome ?? r.jogo}</p>
    <h1>{r.objetivo || tx('Só jogue')}</h1>
    {#if r.desde}
      <div class="tempo">
        <span class="num" role="timer">{relogio(ms)}</span>
        {#if r.alvo}<div class="barra" style:--p={parte}><i></i></div>{/if}
      </div>
      <p class="meta">
        {parte >= 1 ? tx('Deu o tempo. Ache um bom ponto de parada') : r.steam || r.viu ? tx('Quando você fechar o jogo, eu volto') : tx('Pode minimizar, o tempo continua contando')}
      </p>
    {:else}
      <p class="meta">{tx('Esperando a Steam abrir o jogo. O tempo só conta com ele aberto')}</p>
      {#if demorou && r.steam}
        <button class="botao" onclick={() => tentar(() => api.jogarSteam(r.steam!))}>{tx('Abrir de novo')}</button>
      {/if}
    {/if}
    {#if !fotos.length && app.atalhos.print.atalho && !app.atalhos.print.erro}
      <p class="meta">{tx('{atalho} tira um print e grava a sua voz por cima', { atalho: nomeAtalho(app.atalhos.print.atalho) })}<button class="troca" onclick={() => ir({ tipo: 'config' })}>{tx('Trocar')}</button></p>
    {/if}
    {#if app.atalhos.caderno.atalho && !app.atalhos.caderno.erro}
      <p class="meta">{tx('{atalho} abre o caderno por cima do jogo', { atalho: nomeAtalho(app.atalhos.caderno.atalho) })}</p>
    {/if}

    <div class="lembrou">
      <NovaTarefa jogo={r.jogo} dica={tx('Lembrou de algo ou de um vídeo? Deixe aqui e volte para o jogo')} />
      <ul>{#each abertas as t (t.arquivo + t.linha + t.bruto)}<Tarefa {t} />{/each}</ul>
    </div>

    <div class="acoes">
      <button class="botao forte" onclick={parar}>{tx('Parei de jogar')}</button>
      <button class="botao quieto" onclick={() => ir({ tipo: 'jogo', jogo: r.jogo })}>{tx('Ver minhas anotações')}</button>
      <button class="botao quieto" onclick={descartarSessao}>{tx('Cancelar sessão')}</button>
    </div>
  </div></div>

  {#if fotos.length}
    <ul class="momentos" aria-label={tx('Prints desta sessão')}>
      {#each fotos as f (f.i)}
        <li bind:this={els[f.i]} class={{ mao: mao === f.i, fora: aberta === f.i }}
          style:left="{lugar(f.i).x}%" style:top="{lugar(f.i).y}%"
          style:z-index={lugar(f.i).z} style:--r="{giro(f.i)}deg">
          <button class="foto" {@attach cair(f.i)} disabled={!f.foto} aria-label={tx('Ver a foto {n}', { n: f.i + 1 })}
            onpointerdown={(e) => pegar(e, f.i)} onpointermove={(e) => levar(e, f.i)}
            onpointerup={() => { mao = null; if (!arrasto?.andou) arrasto = null }}
            onpointercancel={() => { mao = null; arrasto = null }} onclick={() => abrir(f.i)}>
            {#if f.foto}<Foto nome={f.foto} />{/if}
            {#if f.audio}<span title={tx('Tem áudio')}><Mic size={16} /></span>{/if}
          </button>
        </li>
      {/each}
    </ul>
  {/if}

  {#if daAberta?.foto}
    <dialog {@attach (d) => d.showModal()} oncancel={(e) => { e.preventDefault(); void grande?.voltar() }}
      onclick={(e) => { if (e.target === e.currentTarget) void grande?.voltar() }} aria-label={tx('Foto aberta')}>
      <FotoGrande bind:this={grande} nome={daAberta.foto} audio={daAberta.audio} de={() => els[aberta!]?.firstElementChild} fechar={() => (aberta = null)}
        riscar={() => {
          const nome = daAberta!.foto!
          app.riscar = { nome, trocar: (novo) => trocarFoto(nome, novo) }
        }} />
    </dialog>
  {/if}
</div>

<style>
  .tela { position: relative; height: 100%; overflow: hidden; background: var(--fundo); }
  .cenario { position: absolute; inset: 0; }
  .cenario > * { position: absolute; inset: 0; width: 100%; height: 100%; }
  .cenario img { object-fit: cover; object-position: 50% 25%; animation: passear 40s ease-in-out infinite alternate; }
  @keyframes passear { to { transform: scale(1.1) translate(-1.5%, 1.2%); } }
  .sombra {
    background:
      linear-gradient(90deg, color-mix(in oklch, var(--fundo) 88%, transparent), transparent min(70%, 900px)),
      linear-gradient(0deg, var(--fundo), transparent 62%);
  }
  canvas { color: var(--acento); }
  .parado * { animation-play-state: paused; }

  .coluna { position: relative; height: 100%; width: min(620px, 62%); display: flex; flex-direction: column; overflow-y: auto; }
  .painel { margin-top: auto; padding: 48px 24px 48px clamp(28px, 4.5vw, 72px); }
  .painel > * { animation: chegar 700ms var(--curva) backwards; }
  .painel > :nth-child(2) { animation-delay: 70ms; }
  .painel > :nth-child(3) { animation-delay: 140ms; }
  .painel > :nth-child(n + 4) { animation-delay: 210ms; }
  @keyframes chegar { from { opacity: 0; transform: translateY(24px); } }
  .nome { font-size: 17px; line-height: 26px; font-weight: 500; }
  h1 { font-size: clamp(32px, 4vw, 54px); font-weight: 600; line-height: 1.08; letter-spacing: -0.025em; margin: 4px 0 20px; overflow-wrap: anywhere; text-wrap: balance; }
  .tempo { display: flex; align-items: center; gap: 16px; font-size: 20px; line-height: 28px; margin-bottom: 4px; }
  .barra { width: 180px; height: 4px; border-radius: 2px; background: color-mix(in oklch, var(--texto) 24%, transparent); overflow: hidden; }
  .barra i { display: block; height: 100%; background: var(--acento); transform-origin: 0 0; transform: scaleX(var(--p)); }
  .meta { color: var(--suave); }
  .painel > .botao { margin: 12px 0; }
  .troca { margin-left: 8px; text-decoration: underline; text-underline-offset: 3px; }
  .troca:hover { color: var(--texto); }
  .lembrou { margin: 28px 0 24px; }
  .lembrou ul { padding: 0; margin-top: 8px; }
  .acoes { display: flex; flex-wrap: wrap; gap: 8px; }

  .momentos { position: absolute; inset: 0 0 0 max(38%, min(620px, 62%)); padding: 0; list-style: none; pointer-events: none; }
  .momentos li { position: absolute; width: clamp(150px, 46%, 320px); translate: -50% -50%; transition: scale 200ms var(--curva); }
  .momentos .mao { scale: 1.06; }
  .fora { visibility: hidden; }
  .foto {
    position: relative; display: block; width: 100%; aspect-ratio: 16 / 9.4; padding: 6px; border-radius: 4px; background: #fbfaf6; opacity: 1;
    transform: rotate(var(--r)); box-shadow: 0 1px 2px rgb(0 0 0 / 0.4), 0 12px 28px rgb(0 0 0 / 0.4);
    pointer-events: auto; cursor: grab; touch-action: none;
  }
  .mao .foto { cursor: grabbing; box-shadow: 0 2px 4px rgb(0 0 0 / 0.3), 0 30px 50px rgb(0 0 0 / 0.5); }
  .foto span { position: absolute; right: 12px; bottom: 12px; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 14px; background: rgb(15 15 16 / 0.8); color: #fff; }

  dialog { width: 100vw; height: 100vh; max-width: none; max-height: none; margin: 0; padding: 40px; background: none; box-shadow: none; animation: none; overflow: hidden; }
  dialog[open] { display: grid; place-items: center; }
  dialog::backdrop { background: rgb(8 8 9 / 0.72); animation: escurecer 260ms ease-out; }
  @keyframes escurecer { from { opacity: 0; } }
</style>
