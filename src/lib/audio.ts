import { tx } from './idioma'
const relogio = (s: number) =>
  Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00'

const TOCAR = '<svg viewBox="0 0 16 16" width="16" height="16"><path d="M5 3.2v9.6L12.6 8z" fill="currentColor"/></svg>'
const PAUSAR = '<svg viewBox="0 0 16 16" width="16" height="16"><path d="M4.5 3.5h2.4v9H4.5zM9.1 3.5h2.4v9H9.1z" fill="currentColor"/></svg>'

/** Tocador pequeno. Gravações webm não trazem a duração, então ela é descoberta aqui. */
export function criarTocador(src: string) {
  const el = document.createElement('span')
  el.className = 'tocador'
  const botao = document.createElement('button')
  botao.type = 'button'
  const barra = document.createElement('input')
  barra.type = 'range'
  barra.min = '0'
  barra.max = '1000'
  barra.value = '0'
  barra.setAttribute('aria-label', tx('Posição no áudio'))
  const tempo = document.createElement('span')
  tempo.className = 'num tempo'
  tempo.textContent = '0:00'
  el.append(botao, barra, tempo)

  const a = new Audio()
  a.preload = 'metadata'
  let medindo = false
  const icone = () => {
    botao.innerHTML = a.paused ? TOCAR : PAUSAR
    botao.setAttribute('aria-label', a.paused ? tx('Tocar') : tx('Pausar'))
  }
  const pintar = () => {
    if (medindo) return
    const d = a.duration
    const p = Number.isFinite(d) && d > 0 ? a.currentTime / d : 0
    barra.value = String(Math.round(p * 1000))
    barra.style.setProperty('--p', `${p * 100}%`)
    tempo.textContent = relogio(a.currentTime > 0 ? a.currentTime : d)
  }
  a.onloadedmetadata = () => {
    if (a.duration === Infinity) {
      medindo = true
      a.currentTime = 1e9
    } else pintar()
  }
  a.ondurationchange = () => {
    if (medindo && Number.isFinite(a.duration)) {
      medindo = false
      a.currentTime = 0
      pintar()
    }
  }
  a.ontimeupdate = pintar
  a.onplay = a.onpause = icone
  a.onended = () => {
    a.currentTime = 0
    icone()
  }
  a.onerror = () => {
    tempo.textContent = tx('Áudio não encontrado')
    botao.disabled = barra.disabled = true
  }
  botao.onclick = () => (a.paused ? void a.play().catch(() => {}) : a.pause())
  barra.oninput = () => {
    if (Number.isFinite(a.duration)) a.currentTime = (Number(barra.value) / 1000) * a.duration
  }
  icone()
  a.src = src
  return { el, parar: () => (a.pause(), a.removeAttribute('src')) }
}

/** Em decibéis, como o ouvido percebe: fala baixa já aparece, grito não estoura. */
export const altura = (pico: number) => Math.min(1, Math.max(0, (20 * Math.log10(pico || 1e-6) + 52) / 46))

const LARGO = 3
const VAO = 2
/** Desenha as últimas alturas, na cor do texto. O som novo entra pela direita. */
export function desenharOnda(tela: HTMLCanvasElement, alturas: number[]) {
  const x = tela.getContext('2d')!
  const { clientWidth: w, clientHeight: h } = tela
  const d = devicePixelRatio
  if (tela.width !== Math.round(w * d) || tela.height !== Math.round(h * d)) {
    tela.width = Math.round(w * d)
    tela.height = Math.round(h * d)
  }
  const cabem = Math.ceil(w / (LARGO + VAO))
  if (alturas.length > cabem) alturas.splice(0, alturas.length - cabem)
  x.setTransform(d, 0, 0, d, 0, 0)
  x.clearRect(0, 0, w, h)
  x.fillStyle = getComputedStyle(tela).color
  x.beginPath()
  for (let i = 0; i < cabem; i++) {
    // Onde ainda não houve som, fica a linha de pontos.
    const alto = Math.max(LARGO, (alturas[alturas.length - 1 - i] ?? 0) * h)
    x.roundRect(w - (i + 1) * (LARGO + VAO) + VAO, (h - alto) / 2, LARGO, alto, LARGO / 2)
  }
  x.fill()
}

export type Gravacao = Awaited<ReturnType<typeof gravar>>

/** Grava do microfone até `parar`. `aoCair` avisa se ele for desconectado no meio. */
export async function gravar(aoCair: () => void) {
  let fluxo: MediaStream
  try {
    fluxo = await navigator.mediaDevices.getUserMedia({ audio: true })
  } catch (e) {
    throw new Error(
      (e as DOMException).name === 'NotFoundError'
        ? tx('Não encontrei um microfone conectado')
        : tx('O microfone está bloqueado. Libere em Configurações do Windows, Privacidade, Microfone'),
    )
  }
  const faixa = fluxo.getAudioTracks()[0]
  const partes: Blob[] = []
  const r = new MediaRecorder(fluxo, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 64000 })
  r.ondataavailable = (e) => e.data.size && partes.push(e.data)
  const fechou = new Promise<void>((ok) => (r.onstop = () => ok()))
  r.start(1000)
  faixa.onended = aoCair

  // Só para desenhar a onda. Se falhar, a gravação segue sem ela.
  let som: AudioContext | null = null
  let ouvido: AnalyserNode | null = null
  try {
    som = new AudioContext()
    ouvido = som.createAnalyser()
    ouvido.fftSize = 4096
    som.createMediaStreamSource(fluxo).connect(ouvido)
    void som.resume().catch(() => {})
  } catch {
    ouvido = null
  }
  const amostra = new Float32Array(4096)

  return {
    comecou: Date.now(),
    microfone: faixa.label,
    /** O pico do som nos últimos instantes, de 0 a 1; nulo se não dá para medir. */
    pico: () => {
      if (!ouvido || som?.state !== 'running') return null
      if (faixa.muted) return 0
      ouvido.getFloatTimeDomainData(amostra)
      return amostra.reduce((m, x) => Math.max(m, Math.abs(x)), 0)
    },
    parar: async () => {
      if (r.state !== 'inactive') r.stop()
      await fechou
      fluxo.getTracks().forEach((t) => t.stop())
      void som?.close().catch(() => {})
      return new Blob(partes, { type: 'audio/webm' })
    },
  }
}
