<script lang="ts">
  // O caderno por cima do jogo. É outra janela: lê o mesmo diário, e a sessão vem do app por localStorage.
  import { onMount, tick } from 'svelte'
  import { emitTo, listen } from '@tauri-apps/api/event'
  import Mic from '@lucide/svelte/icons/mic'
  import { api, type Tarefa } from '../lib/api'
  import { MOLA, voar } from '../lib/animar'
  import { lerAtalho, nomeAtalho } from '../lib/atalho'
  import { anexo, app, jogado, jogoDe, matiz, recarregar, relerRelogio, tentar } from '../lib/estado.svelte'
  import { dataCurta, diaISO, relogio } from '../lib/formato'
  import { tx } from '../lib/idioma'
  import Foto from './Foto.svelte'
  import FotoGrande from './FotoGrande.svelte'
  import NovaTarefa from './NovaTarefa.svelte'
  import Riscar from './Riscar.svelte'

  interface Item { nome: string; audio: string | null; legenda: string; daSessao: boolean }

  let aberto = $state(false)
  let destino = $state(localStorage.getItem('gamediary.destino') ?? '')
  let aberta = $state<string | null>(null)
  /** Abrir outra foto recomeça o voo; riscar a mesma, não. */
  let vez = $state(0)
  let presa = $state<string | null>(null)
  let grande = $state<FotoGrande>()
  let caderno = $state<HTMLElement>()
  let elPresa = $state<HTMLElement>()
  const els: Record<string, HTMLElement | null> = {}

  const r = $derived(app.relogio?.fim ? null : app.relogio)
  const j = $derived(jogoDe(r?.jogo ?? destino))
  const objetivo = $derived(r?.objetivo || j?.proximo || tx('Só jogue'))

  // Quem foi marcado hoje fica na lista, para dar para voltar atrás.
  const lista = $derived((j?.tarefas ?? []).filter((t) => !t.link && t.texto !== objetivo && (!t.feita || t.feita_em?.startsWith(diaISO(new Date())))).slice(0, 30))

  /** As desta sessão primeiro, a mais nova no alto; depois as das últimas páginas. */
  const album = $derived.by(() => {
    const v: Item[] = (r?.momentos ?? []).flatMap((m) => (m.foto ? [{ nome: m.foto, audio: m.audio, legenda: tx('Desta sessão'), daSessao: true }] : [])).reverse()
    for (const s of j?.sessoes.slice(0, 6) ?? [])
      for (const f of s.fotos) v.push({ nome: f, audio: null, legenda: [s.titulo, dataCurta(s.data)].filter(Boolean).join(', '), daSessao: false })
    return v.filter((x, i) => v.findIndex((y) => y.nome === x.nome) === i).slice(0, 11)
  })
  const item = $derived(album.find((x) => x.nome === aberta))
  /** As que já estavam aqui não caem de novo a cada abertura. */
  let vistas = new Set<string>()
  const entrar = (nome: string) => (e: HTMLElement) => {
    if (aberto && vistas.size && !vistas.has(nome))
      e.animate([{ opacity: 0, transform: 'translateY(-40px) rotate(-9deg) scale(1.25)' }, { opacity: 1, transform: 'none' }], { duration: 600, easing: MOLA })
    vistas.add(nome)
  }

  // -------------------------------------------------- abrir e fechar
  let relogioId = 0
  async function abrir() {
    if (!app.bib) await recarregar()
    else void recarregar()
    relerRelogio()
    app.agora = Date.now()
    clearInterval(relogioId)
    relogioId = window.setInterval(() => (app.agora = Date.now()), 1000)
    await tick()
    vistas = new Set(album.map((x) => x.nome))
    aberto = true
    await tick()
    caderno?.querySelector<HTMLElement>('.escrever input')?.focus({ preventScroll: true })
  }
  async function fechar() {
    if (!aberto) return
    aberto = false
    app.riscar = null
    aberta = null
    clearInterval(relogioId)
    // O jogo volta a receber as teclas já, sem esperar a animação.
    await api.cadernoFechar().catch(() => {})
    esconder()
  }
  function esconder() {
    setTimeout(() => { if (!aberto && !presa) void api.cadernoSumir().catch(() => {}) }, 340)
  }

  async function prender(nome: string) {
    const de = document.querySelector('.grande')?.getBoundingClientRect()
    presa = nome
    aberta = null
    await tick()
    if (elPresa && de) void voar(elPresa, de, { duration: 650, easing: MOLA })
  }
  function soltar() {
    presa = null
    if (!aberto) esconder()
  }

  const avisarApp = () => void emitTo('main', 'caderno-mudou').catch(() => {})
  async function marcar(t: Tarefa, e: Event) {
    const caixa = e.currentTarget as HTMLInputElement
    if (await tentar(() => api.marcarTarefa(t, caixa.checked))) avisarApp()
    else caixa.checked = t.feita
    await recarregar()
  }
  function riscar(nome: string) {
    app.riscar = {
      nome,
      trocar(novo) {
        // O app é o dono da sessão: ele troca, e a troca volta para cá pelo localStorage.
        vistas.add(novo)
        if (app.relogio) app.relogio.momentos = app.relogio.momentos?.map((m) => (m.foto === nome ? { ...m, foto: novo } : m))
        if (presa === nome) presa = novo
        aberta = novo
        void emitTo('main', 'caderno-riscou', { de: nome, para: novo })
      },
    }
  }

  function tecla(e: KeyboardEvent) {
    if (e.key !== 'Escape' || app.riscar) return
    e.preventDefault()
    if (aberta) void grande?.voltar()
    else void fechar()
  }

  onMount(() => {
    const ouvintes = [
      listen('caderno', () => void abrir()),
      listen('caderno-fechar', () => void fechar()),
    ]
    void Promise.all(ouvintes).then(async () => { if (await api.cadernoAberto()) await abrir() })
    const mudou = (e: StorageEvent) => {
      if (e.key === 'gamediary.idioma') return location.reload()
      if (e.key === 'gamediary.destino') destino = e.newValue ?? ''
      if (e.key !== 'gamediary.sessao') return
      const antes = r?.jogo
      relerRelogio()
      // A partida acabou, ou é outra: a foto presa era daquela.
      if (antes && r?.jogo !== antes) soltar()
    }
    // Foi para outro programa: o caderno não fica no caminho dele.
    const saiu = () => setTimeout(() => { if (!document.hasFocus()) void fechar() }, 150)
    addEventListener('storage', mudou)
    addEventListener('blur', saiu)
    return () => {
      removeEventListener('storage', mudou)
      removeEventListener('blur', saiu)
      clearInterval(relogioId)
      for (const o of ouvintes) void o.then((f) => f())
    }
  })
</script>

<svelte:window onkeydown={tecla} />

<div class={['palco mundo', { aberto }]} style:--h={matiz(j)}>
  {#if presa}
    <div class="presa" bind:this={elPresa}><Foto nome={presa} riscar={false} /></div>
  {/if}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="veu" onclick={() => (aberta ? void grande?.voltar() : void fechar())}></div>

  {#if item}
    <div class="mesa">
      {#key vez}
        <FotoGrande bind:this={grande} nome={item.nome} audio={item.audio} legenda={item.legenda} de={() => els[item.nome]}
          fechar={() => (aberta = null)} riscar={item.daSessao ? () => riscar(item.nome) : undefined}>
          {#if presa === item.nome}<button onclick={soltar}>{tx('Tirar da tela')}</button>
          {:else}<button onclick={() => void prender(item.nome)}>{tx('Deixar na tela')}</button>{/if}
        </FotoGrande>
      {/key}
    </div>
  {/if}

  <aside class="caderno" bind:this={caderno} inert={!aberto} aria-label={tx('Caderno')}>
    <div class="capa">{#if j?.fundo}<img src={anexo(j.fundo)} alt="" />{/if}</div>
    <div class="miolo">
      {#if j}
        <div class="quem"><span>{j.nome}</span>{#if r}<span class="num" role="timer">{relogio(jogado(r))}</span>{/if}</div>
        <h1>{objetivo}</h1>
        {#if lista.length}
          <ul class="lista" aria-label={tx('Para fazer')}>
            {#each lista as t (t.arquivo + t.linha)}
              <li><label>
                <input type="checkbox" checked={t.feita} onchange={(e) => void marcar(t, e)} />
                <svg viewBox="0 0 22 22" aria-hidden="true"><rect x="2" y="2" width="18" height="18" rx="5" /><path pathLength="1" d="M6.5 11.5l3 3 6-7" /></svg>
                <span>{t.texto || tx('Imagem')}</span>
              </label></li>
            {/each}
          </ul>
        {/if}
        {#if album.length}
          <ul class="album" aria-label={tx('Fotos')}>
            {#each album as f, i (f.nome)}
              <li style:--r="{i ? [1.6, -1.8, 1.2, -1.4][i % 4] : -0.8}deg">
                <button bind:this={els[f.nome]} class={{ fora: aberta === f.nome }} {@attach entrar(f.nome)} title={f.legenda}
                  aria-label={tx('Ver a foto {n}', { n: i + 1 })} onclick={() => { vez++; aberta = f.nome }}>
                  <Foto nome={f.nome} />
                  {#if f.audio}<i class="tem"><Mic size={16} /></i>{/if}
                </button>
              </li>
            {/each}
          </ul>
        {:else if lerAtalho('print')}
          <p class="vazio">{tx('Aperte {atalho} e o print aparece aqui', { atalho: nomeAtalho(lerAtalho('print')) })}</p>
        {/if}
      {:else}
        <h1>{tx('Nenhum jogo por aqui')}</h1>
        <p class="vazio">{tx('Escolha um no Gamediary e ele aparece neste caderno')}</p>
      {/if}
    </div>
    {#if app.aviso}<p class={['aviso', { erro: app.aviso.erro }]} role="status">{app.aviso.texto}</p>{/if}
    {#if j}<div class="escrever"><NovaTarefa jogo={j.id} dica={tx('Lembrou de algo? Escreva e aperte Enter')} pronto={avisarApp} /></div>{/if}
  </aside>

  {#if app.riscar}<Riscar {...app.riscar} />{/if}
</div>

<style>
  .palco { position: fixed; inset: 0; overflow: hidden; }
  .veu { position: absolute; inset: 0; background: linear-gradient(90deg, rgb(0 0 0 / 0.35), rgb(0 0 0 / 0.72)); opacity: 0; transition: opacity 300ms; }
  .aberto .veu { opacity: 1; }
  .caderno {
    position: absolute; top: 20px; bottom: 20px; right: 20px; width: min(430px, calc(100% - 40px)); display: flex; flex-direction: column;
    background: var(--fundo); border-radius: 18px; box-shadow: inset 0 0 0 1px var(--fio), 0 24px 64px rgb(0 0 0 / 0.5);
    transform: translateX(calc(100% + 80px)) rotate(4deg); transform-origin: 100% 100%; visibility: hidden;
    transition: transform 280ms cubic-bezier(0.5, 0, 0.8, 0.4), visibility 0s 280ms;
  }
  .aberto .caderno {
    transform: none; visibility: visible;
    transition: transform 720ms linear(0, 0.009, 0.035 2.1%, 0.141 4.4%, 0.723 12.9%, 0.938 16.7%, 1.017 19.4%, 1.067 22.6%, 1.071 26.4%, 1.012 38.4%, 0.993 47.4%, 1);
  }
  .capa { position: relative; flex: none; height: 132px; border-radius: 18px 18px 0 0; overflow: hidden; background: var(--mais-alto); }
  .capa img { width: 100%; height: 100%; object-fit: cover; object-position: 50% 25%; }
  .capa::after { content: ''; position: absolute; inset: 0; background: linear-gradient(transparent 15%, var(--fundo)); }
  .miolo { flex: 1; min-height: 0; overflow-y: auto; margin-top: -48px; padding: 0 24px 24px; position: relative; }
  .aberto .miolo > * { animation: chegar 500ms 140ms var(--curva) backwards; }
  .aberto .miolo > :nth-child(2) { animation-delay: 195ms; }
  .aberto .miolo > :nth-child(3) { animation-delay: 250ms; }
  .aberto .miolo > :nth-child(4) { animation-delay: 305ms; }
  @keyframes chegar { from { opacity: 0; transform: translateY(18px); } }
  .quem { display: flex; justify-content: space-between; gap: 12px; font-weight: 500; }
  h1 { font-size: 28px; font-weight: 600; line-height: 34px; margin: 4px 0 16px; overflow-wrap: anywhere; text-wrap: balance; }

  ul { list-style: none; padding: 0; }
  .lista { margin-bottom: 20px; }
  .lista li { animation: item 420ms var(--curva); }
  @keyframes item { from { opacity: 0; transform: translateX(24px); } }
  .lista label { position: relative; display: flex; align-items: flex-start; gap: 12px; padding: 8px 0; cursor: pointer; }
  .lista input { position: absolute; opacity: 0; }
  .lista svg { flex: none; width: 22px; height: 22px; overflow: visible; fill: none; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .lista rect { stroke: var(--apagado); transition: stroke 200ms, fill 200ms; }
  .lista path { stroke: var(--fundo); stroke-width: 2.6; stroke-dasharray: 1; stroke-dashoffset: 1; opacity: 0; transition: stroke-dashoffset 280ms 60ms ease-out; }
  .lista span { overflow-wrap: anywhere; text-decoration: line-through transparent; transition: color 300ms, text-decoration-color 300ms; }
  .lista :checked ~ svg rect { fill: var(--acento); stroke: var(--acento); }
  .lista :checked ~ svg path { stroke-dashoffset: 0; opacity: 1; }
  .lista :checked ~ span { color: var(--apagado); text-decoration-color: currentColor; }
  .lista label:hover rect { stroke: var(--acento); }
  .lista :focus-visible ~ svg { outline: 2px solid var(--acento); outline-offset: 2px; border-radius: 6px; }

  .album { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 12px; padding: 4px 0 8px; }
  .album li { rotate: var(--r); transition: rotate 350ms var(--curva), scale 350ms var(--curva); }
  .album li:first-child { grid-column: 1 / -1; }
  .album li:is(:hover, :focus-within) { rotate: 0deg; scale: 1.02; }
  .album button { position: relative; display: block; width: 100%; aspect-ratio: 16 / 9.4; }
  .album button, .presa { padding: 6px; border-radius: 4px; background: #fbfaf6; box-shadow: 0 1px 2px rgb(0 0 0 / 0.4), 0 10px 24px rgb(0 0 0 / 0.35); }
  .fora { visibility: hidden; }
  .tem { position: absolute; right: 12px; bottom: 12px; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 14px; background: rgb(15 15 16 / 0.8); color: #fff; }

  .aviso { flex: none; padding: 8px 24px; font-size: 14px; }
  .erro { color: var(--erro); }
  .escrever { flex: none; padding: 12px 16px 16px; border-top: 1px solid var(--fio); }

  .mesa { position: absolute; inset: 20px 490px 20px 40px; display: grid; place-items: center; pointer-events: none; }
  .mesa > :global(*) { pointer-events: auto; }
  .presa { position: absolute; left: 28px; bottom: 28px; width: min(340px, 24vw); aspect-ratio: 16 / 9.3; opacity: 0.95; }
</style>
