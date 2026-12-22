<script lang="ts">
  // A janela transparente por cima do jogo: a tela congela, a foto voa para a bolinha, e a bolinha ouve.
  import { tx } from '../lib/idioma'
  import { onMount, tick } from 'svelte'
  import { emitTo, listen } from '@tauri-apps/api/event'
  import Check from '@lucide/svelte/icons/check'
  import Gamepad from '@lucide/svelte/icons/gamepad-2'
  import Mic from '@lucide/svelte/icons/mic'
  import MicOff from '@lucide/svelte/icons/mic-off'
  import { api } from '../lib/api'
  import { lerAtalho, nomeAtalho } from '../lib/atalho'
  import { altura, desenharOnda, gravar, type Gravacao } from '../lib/audio'
  import type { Aviso } from '../lib/estado.svelte'
  import type { Momento, Resposta } from '../lib/momento'

  type Fase = 'nada' | 'voo' | 'ouvindo' | 'pergunta' | 'guardando' | 'pronto' | 'erro'
  let fase = $state<Fase>('nada')
  let foto = $state('')
  let titulo = $state('')
  let texto = $state('')
  let segundos = $state(0)
  /** Quanto falta para fechar sozinho por silêncio, de 1 a 0; nulo não mostra. */
  let sobra = $state<number | null>(null)
  let nivel = $state(0)
  let cor = $state(78)

  let img = $state<HTMLImageElement>()
  let palco = $state<HTMLElement>()
  let bolinha = $state<HTMLElement>()
  let painel = $state<HTMLElement>()
  let tela = $state<HTMLCanvasElement>()

  const PASSO = 60
  /** Acima disto alguém está falando; o quarto quieto fica bem abaixo. */
  const VOZ = 0.015
  const SEM_FALAR = 6000
  const PAUSA = 12_000
  const MAXIMO = 300_000
  const FAISCAS = 12
  const VOO = 620
  const CONGELA = 380
  const MOLA = 'cubic-bezier(0.34, 1.56, 0.64, 1)'
  const SAI = 'cubic-bezier(0.22, 1, 0.36, 1)'

  const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
  const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches

  function mexe(el: Element | null | undefined, q: Keyframe[], o: KeyframeAnimationOptions) {
    const a = el?.animate(q, { fill: 'both', ...o, ...(calmo() ? { duration: 1, delay: 0 } : {}) })
    // Com o jogo pesando, a animação pode atrasar, mas nunca segura a gravação.
    return Promise.race([a?.finished.then(() => {}, () => {}), dormir(Number(o.duration ?? 0) + Number(o.delay ?? 0) + 400)])
  }
  const um = (s: string) => palco?.querySelector(s)

  /** O congelamento: clarão, a tela vira foto e segura um instante. */
  async function congelar() {
    void mexe(um('.clarao'), [{ opacity: 0.9 }, { opacity: 0 }], { duration: 320, easing: 'ease-out' })
    void mexe(um('.sombra'), [{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' })
    void mexe(um('.f0 .foto'), [{ transform: 'scale(1)' }, { transform: 'scale(0.93)' }], { duration: 260, easing: SAI })
    void mexe(um('.f0 .borda'), [{ opacity: 0 }, { opacity: 1 }], { duration: 120 })
    void mexe(bolinha, [{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: 420, delay: 160, easing: MOLA })
    await dormir(calmo() ? 200 : CONGELA)
  }

  /** O voo: cada eixo tem o seu ritmo, e por isso o caminho é uma curva. Os rastros saem logo atrás. */
  async function voar() {
    const b = um('.alvo')!.getBoundingClientRect()
    const dx = b.left + b.width / 2 - innerWidth / 2
    const dy = b.top + b.height / 2 - innerHeight / 2
    void mexe(um('.sombra'), [{ opacity: 1 }, { opacity: 0 }], { duration: VOO, easing: 'ease-in' })
    if (calmo()) return
    const voos = [0, 1, 2].map((i) => {
      const o = { duration: VOO, delay: i * 42 }
      const f = um(`.f${i}`)
      void mexe(f, [{ transform: 'translateX(0)' }, { transform: `translateX(${dx}px)` }], { ...o, easing: 'cubic-bezier(0.45, 0, 0.7, 1)' })
      void mexe(f?.firstElementChild, [{ transform: 'translateY(0)' }, { transform: `translateY(${dy}px)` }], { ...o, easing: 'cubic-bezier(0.6, -0.35, 0.8, 0.75)' })
      const some = i ? [0, 0.34 / i, 0.34 / i, 0] : [1, 1, 1, 0]
      void mexe(f?.querySelector('.foto'), some.map((opacity, k) => ({ opacity, offset: [0, 0.15, 0.9, 1][k] })), o)
      return mexe(f?.querySelector('.foto'), [
        { transform: 'scale(0.93) rotate(0deg)' },
        { transform: 'scale(0.42) rotate(-5deg)', offset: 0.45 },
        { transform: 'scale(0.03) rotate(14deg)' },
      ], { ...o, easing: 'cubic-bezier(0.4, 0, 0.6, 1)' })
    })
    await voos[0]
  }

  /** A bolinha engole a foto: estica, solta faíscas, e a foto fica dentro dela. */
  function engolir() {
    void mexe(um('.dentro'), [{ opacity: 0, transform: 'scale(0.3)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 300, easing: SAI })
    if (calmo()) return
    void mexe(bolinha, [
      { transform: 'scale(1)' }, { transform: 'scale(1.34, 0.8)', offset: 0.18 }, { transform: 'scale(0.86, 1.2)', offset: 0.42 },
      { transform: 'scale(1.08, 0.95)', offset: 0.68 }, { transform: 'scale(1)' },
    ], { duration: 560, easing: 'ease-out' })
    void mexe(um('.anel'), [{ transform: 'scale(0.9)', opacity: 1 }, { transform: 'scale(2.3)', opacity: 0 }], { duration: 620, easing: SAI })
    palco?.querySelectorAll('.faisca').forEach((f, i) => {
      const gira = `rotate(${(360 / FAISCAS) * i}deg)`
      void mexe(f, [
        { transform: `${gira} translateY(-30px) scaleY(1)`, opacity: 1 },
        { transform: `${gira} translateY(${i % 2 ? -62 : -80}px) scaleY(0.2)`, opacity: 0 },
      ], { duration: 520, easing: SAI })
    })
  }

  const abrirPainel = (delay = 0) =>
    mexe(painel, [
      { clipPath: 'inset(0 0 0 100% round 36px)', opacity: 0 },
      { clipPath: 'inset(0 0 0 0% round 36px)', opacity: 1 },
    ], { duration: 420, delay, easing: SAI })

  async function sumir() {
    void mexe(painel, [{ clipPath: 'inset(0 0 0 0% round 36px)', opacity: 1 }, { clipPath: 'inset(0 0 0 100% round 36px)', opacity: 0 }], { duration: 240, easing: 'ease-in' })
    await mexe(bolinha, [{ transform: 'scale(1)' }, { transform: 'scale(1.12)', offset: 0.35 }, { transform: 'scale(0)' }], { duration: 340, delay: 100, easing: 'ease-in' })
  }

  /** Avisa que o atalho foi apertado de novo. */
  let parar: () => void = () => {}

  /** Ouve até a pessoa apertar de novo ou parar de falar. Devolve se vale guardar o áudio. */
  async function ouvir(g: Gravacao, parou: Promise<void>, caiu: Promise<void>) {
    const alturas: number[] = []
    const comecou = Date.now()
    let calado = Date.now()
    let falou = 0
    let maior = 0
    let mediu = false
    let pronto = () => {}
    const cansou = new Promise<void>((r) => (pronto = r))
    const id = setInterval(() => {
      const pico = g.pico()
      const agora = Date.now()
      mediu ||= pico !== null
      maior = Math.max(maior, pico ?? 0)
      // Sem conseguir medir o som, ninguém é cortado por silêncio.
      if (pico === null || pico > VOZ) {
        calado = agora
        falou++
      }
      nivel = altura(pico ?? 0)
      alturas.push(nivel)
      if (tela) desenharOnda(tela, alturas)
      segundos = Math.floor((agora - g.comecou) / 1000)
      const limite = falou > 1 ? PAUSA : SEM_FALAR
      const resta = limite - (agora - calado)
      sobra = resta < 5000 ? Math.max(0, resta / 5000) : null
      texto = dica(falou > 1)
      if (resta <= 0 || agora - g.comecou > MAXIMO) pronto()
    }, PASSO)
    await Promise.race([parou, caiu, cansou])
    clearInterval(id)
    sobra = null
    nivel = 0
    // Voz muito baixa não some: na dúvida, o áudio fica.
    return !mediu || falou > 1 || (Date.now() - comecou > 2500 && maior > VOZ / 4)
  }
  function dica(falou: boolean) {
    const a = lerAtalho('print')
    if (!a) return tx('Fale, eu guardo quando você parar')
    return tx(falou ? '{atalho} para guardar' : 'Fale, ou aperte {atalho}', { atalho: nomeAtalho(a) })
  }

  /** Entrega ao app, que sabe em que página do diário isto entra. */
  async function entregar(m: Momento): Promise<Resposta> {
    let responder: (r: Resposta) => void = () => {}
    const resposta = new Promise<Resposta>((r) => (responder = r))
    const solta = await listen<Resposta>('momento-guardado', (e) => responder(e.payload))
    await emitTo('main', 'momento-novo', m)
    const r = await Promise.race([resposta, dormir(15_000).then(() => ({ erro: tx('O print ficou na pasta Anexos') }))])
    solta()
    return r
  }

  const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e))

  const ESPERA = 15_000
  let retirar: () => void = () => {}
  /** Pergunta se é para registrar o jogo que abriu. O anel esvazia, e o silêncio é um não. */
  async function questionar(q: Aviso, sim: Promise<void>, pulou: Promise<void>, respondeu: () => void) {
    ;[cor, titulo, texto, sobra] = [q.cor, q.titulo, q.texto, 1]
    fase = 'pergunta'
    await tick()
    const saiu = new Promise<boolean>((r) => (retirar = () => r(false)))
    await mexe(bolinha, [{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: 420, easing: MOLA })
    engolir()
    void abrirPainel()
    const ate = Date.now() + ESPERA
    const id = setInterval(() => (sobra = Math.max(0, (ate - Date.now()) / ESPERA)), PASSO)
    const aceitou = await Promise.race([sim.then(() => true), saiu, dormir(ESPERA).then(() => false)])
    clearInterval(id)
    retirar = () => {}
    sobra = null
    respondeu()
    if (aceitou) {
      await emitTo('main', 'momento-sim')
      ;[fase, titulo, texto] = ['pronto', tx('Registrando'), tx('Bom jogo')]
      await tick()
      engolir()
      void mexe(um('.simbolo'), [{ transform: 'scale(0.3)' }, { transform: 'scale(1)' }], { duration: 360, easing: MOLA })
      await Promise.race([pulou, dormir(1500)])
    }
    await Promise.race([pulou, sumir()])
  }

  let ocupado = false
  /** Chegou um quadro novo antes de este acabar de se despedir. */
  let outro = false
  async function disparar() {
    if (ocupado) return void (outro = true)
    ocupado = true
    outro = false
    /** Já guardou: apertar agora é pedir o próximo print, sem esperar a despedida. */
    let guardou = false
    let repetir = false
    let pular = () => {}
    const pulou = new Promise<void>((r) => (pular = r))
    // Antes de qualquer espera: o segundo aperto pode vir logo atrás do primeiro.
    let apertou = false
    const parou = new Promise<void>((r) => (parar = () => {
      if (guardou) { repetir = true; pular() }
      else { apertou = true; r() }
    }))
    let gravando: Promise<Gravacao | null> | null = null
    try {
      const bmp = await api.momentoQuadro()
      if (!bmp.byteLength) {
        const q = await api.momentoPergunta()
        if (q) await questionar(JSON.parse(q), parou, pulou, () => (guardou = true))
        else guardou = true
        return
      }
      const preto = bmp.byteLength === 1
      cor = Number(localStorage.getItem('gamediary.cor') ?? 78)
      segundos = 0
      titulo = ''
      texto = dica(false)
      let cair = () => {}
      const caiu = new Promise<void>((r) => (cair = r))
      // Tudo ao mesmo tempo: a foto vai para o disco e o microfone abre enquanto a animação roda.
      let semFoto = ''
      const nome = preto ? Promise.resolve(null) : api.momentoFoto().catch((e) => ((semFoto = mensagem(e)), null))
      let semMic = ''
      gravando = gravar(() => cair()).catch((e) => ((semMic = mensagem(e)), null))

      foto = preto ? '' : URL.createObjectURL(new Blob([bmp], { type: 'image/bmp' }))
      fase = 'voo'
      await tick()
      if (foto) {
        await img?.decode().catch(() => {})
        await congelar()
        await voar()
      } else await mexe(bolinha, [{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: 420, easing: MOLA })
      engolir()

      let audio: string | null = null
      let semAudio = ''
      const g = await gravando
      if (g) {
        let vale = false
        if (!apertou) {
          fase = 'ouvindo'
          await tick()
          void abrirPainel(80)
          vale = await ouvir(g, parou, caiu)
        }
        const blob = await g.parar()
        gravando = null
        if (vale) audio = await api.salvarAnexo(blob, 'audio.webm').catch((e) => ((semAudio = mensagem(e)), null))
      }
      const jaAberto = fase === 'ouvindo'
      titulo = tx('Guardando')
      texto = ''
      fase = 'guardando'
      await tick()
      if (!jaAberto) void abrirPainel()

      const m = { foto: await nome, audio }
      const r: Resposta | null = m.foto || m.audio ? await entregar(m) : null
      const falhou = semFoto || semAudio
      if (r && 'erro' in r) [fase, titulo, texto] = ['erro', tx('Não consegui guardar'), r.erro]
      else if (falhou) [fase, titulo, texto] = ['erro', tx('Não consegui guardar'), falhou]
      else if (preto) [fase, titulo, texto] = ['erro', tx('O print saiu preto'), tx('Deixe o jogo em janela sem bordas')]
      else if (semMic) [fase, titulo, texto] = ['erro', tx('Guardei só o print'), semMic]
      else [fase, titulo, texto] = ['pronto', tx(audio ? 'Print e voz guardados' : 'Print guardado'), r && 'nome' in r ? r.nome : '']
      guardou = true
      const erro = fase === ('erro' as Fase)
      await tick()
      void mexe(um('.simbolo'), [{ transform: 'scale(0.3)' }, { transform: 'scale(1)' }], { duration: 360, easing: MOLA })
      await Promise.race([pulou, dormir(erro ? 4500 : 1300)])
      if (!repetir) await Promise.race([pulou, sumir()])
    } catch (e) {
      console.error(e)
    } finally {
      void gravando?.then((g) => g?.parar())
      guardou = true
      fase = 'nada'
      if (foto) URL.revokeObjectURL(foto)
      foto = ''
      await tick()
      // Um respiro para a janela ficar vazia: senão o próximo print abriria com o resto deste.
      await dormir(50)
      await api.momentoFim().catch(() => {})
      parar = () => {}
      ocupado = false
      if (outro) void disparar()
      else if (repetir) void api.momentoTirar().catch(() => {})
    }
  }

  onMount(() => {
    const novo = listen('momento', () => void disparar())
    const para = listen('momento-parar', () => parar())
    // O atalho pode ter criado esta janela: o quadro já está esperando.
    const fim = listen('momento-pergunta-fim', () => retirar())
    void Promise.all([novo, para, fim]).then(disparar)
    return () => {
      void novo.then((f) => f())
      void para.then((f) => f())
      void fim.then((f) => f())
    }
  })
</script>

{#if fase !== 'nada'}
  <div class="palco" bind:this={palco} style:--h={cor} data-fase={fase}>
    {#if fase === 'voo' && foto}
      <div class="sombra"></div>
      {#each [2, 1, 0] as i (i)}
        <div class="camada f{i}"><div class="camada"><div class={['camada foto', { rastro: i }]}>
          {#if i}<img src={foto} alt="" />{:else}<img bind:this={img} src={foto} alt="" /><i class="borda"></i>{/if}
        </div></div></div>
      {/each}
      <div class="clarao"></div>
    {/if}

    <div class="canto">
      {#if fase !== 'voo'}
        <div class="painel" bind:this={painel} role="status">
          {#if fase === 'ouvindo'}
            <div class="som"><canvas bind:this={tela} aria-hidden="true"></canvas><span class="num">{Math.floor(segundos / 60)}:{String(segundos % 60).padStart(2, '0')}</span></div>
          {:else}
            <strong>{titulo}</strong>
          {/if}
          {#if texto}<p>{texto}</p>{/if}
        </div>
      {/if}
      <div class="alvo">
        <i class="anel"></i>
        {#each { length: FAISCAS } as _}<i class="faisca"></i>{/each}
        <div class="bolinha" bind:this={bolinha}>
          <i class="halo" style:transform="scale({1 + nivel * 0.42})"></i>
          <div class="miolo">
            {#if foto}<img class="dentro" src={foto} alt="" />{/if}
            <span class="simbolo">
              {#if fase === 'pronto'}<Check size={28} />{:else if fase === 'erro'}<MicOff size={28} />{:else if fase === 'pergunta'}<Gamepad size={28} />{:else}<Mic size={28} />{/if}
            </span>
          </div>
          <svg viewBox="0 0 72 72" aria-hidden="true">
            <circle cx="36" cy="36" r="34" pathLength="1" style:stroke-dashoffset={sobra === null ? 0 : 1 - sobra} />
          </svg>
        </div>
      </div>
    </div>
  </div>
{/if}

<style>
  .palco { --acento: oklch(0.8 0.11 var(--h)); position: fixed; inset: 0; overflow: hidden; color: #f4f4f2; pointer-events: none; user-select: none; }
  .camada, .sombra, .clarao { position: absolute; inset: 0; }
  .camada { will-change: transform; }
  .sombra { background: rgb(8 8 9 / 0.55); }
  .clarao { background: #fff; opacity: 0; }
  .foto { border-radius: 20px; overflow: hidden; }
  .foto img { display: block; width: 100%; height: 100%; }
  .rastro { opacity: 0; }
  .borda { position: absolute; inset: 0; border: 10px solid #fff; border-radius: 20px; opacity: 0; }

  .canto { position: absolute; top: 32px; right: 32px; height: 72px; }
  .alvo { position: absolute; top: 0; right: 0; width: 72px; height: 72px; }
  .bolinha { position: absolute; inset: 0; transform: scale(0); }
  .halo { position: absolute; inset: 0; border-radius: 50%; background: var(--acento); opacity: 0.4; transition: transform 90ms ease-out; }
  .miolo { position: absolute; inset: 0; border-radius: 50%; overflow: hidden; background: #1a1a1b; display: grid; place-items: center; }
  .dentro { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0; filter: brightness(0.38); }
  .simbolo { position: relative; display: grid; }
  .simbolo :global(.lucide) { stroke-width: 2; }
  svg { position: absolute; inset: 0; }
  .bolinha > svg { transform: rotate(-90deg); }
  circle { fill: none; stroke: var(--acento); stroke-width: 3; stroke-dasharray: 1; }
  .anel { position: absolute; inset: 0; border-radius: 50%; border: 3px solid var(--acento); opacity: 0; }
  .faisca { position: absolute; left: 34px; top: 30px; width: 4px; height: 12px; border-radius: 2px; background: var(--acento); opacity: 0; }

  .painel {
    position: absolute; top: 0; right: 0; width: 340px; height: 72px; padding: 0 92px 0 28px; border-radius: 36px;
    display: flex; flex-direction: column; justify-content: center; gap: 2px;
    background: rgb(26 26 27 / 0.95); clip-path: inset(0 0 0 100% round 36px);
  }
  .painel strong, .painel p { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .painel strong { font-size: 15px; line-height: 22px; font-weight: 500; }
  .painel p { font-size: 13px; line-height: 18px; color: #c4c4c1; }
  :is([data-fase='erro'], [data-fase='pergunta']) .painel { width: 440px; }
  :is([data-fase='erro'], [data-fase='pergunta']) .painel p { white-space: normal; }
  .som { display: flex; align-items: center; gap: 12px; height: 26px; }
  canvas { flex: 1; min-width: 0; width: 0; height: 26px; color: var(--acento); }
  .num { font-size: 14px; }
</style>
