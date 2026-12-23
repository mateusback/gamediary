import { tx } from './idioma'
import { api } from './api'
import { anexo, app, avisar, recarregar, tentar } from './estado.svelte'

// ------------------------------------------------------------------- andamento

interface Conversa {
  fase: 'baixando' | 'fila' | 'escrevendo'
  /** O último ponto que o motor confirmou, de 0 a 1, e quando. */
  marca: number
  em: number
  /** Quanto cada trecho vale. */
  passo: number
  /** O que a barra mostra: corre atrás da conta, sem saltar. */
  visto: number
}
export type Andamento = { fase: Conversa['fase'] | 'pronto'; pct: number }
/** Áudios sendo passados para texto agora. */
const conversas = new Map<string, Conversa>()
/** Os que já viraram texto desde que o app abriu; o valor é até quando comemorar. */
const feitos = new Map<string, number>()
const ouvintes = new Map<() => void, string>()

/** Quanto o PC demora num trecho de 30 segundos, aprendido a cada uso. */
const RITMO = 'gamediary.voz.ritmo'
let ritmo = Number(localStorage.getItem(RITMO)) || 6000

export const falando = { has: (nome: string) => conversas.has(nome) }
export const jaPassou = (nome: string) => feitos.has(nome)

export function andamento(nome: string): Andamento | null {
  const c = conversas.get(nome)
  if (!c) return (feitos.get(nome) ?? 0) > Date.now() ? { fase: 'pronto', pct: 100 } : null
  if (c.fase === 'baixando') return { fase: c.fase, pct: app.voz.baixando ?? 0 }
  if (c.fase === 'fila') return { fase: c.fase, pct: 0 }
  return { fase: c.fase, pct: Math.min(99, Math.floor(c.visto)) }
}
function conta(c: Conversa) {
  // O motor só avisa no fim de cada trecho. No meio dele é estimativa, que freia antes de chegar à próxima marca.
  const x = (Date.now() - c.em) / ritmo
  const parte = x < 0.8 ? x : 0.8 + 0.18 * (1 - Math.exp((0.8 - x) * 3))
  return (c.marca + c.passo * parte) * 100
}

let relogio = 0
function mostrar() {
  for (const c of conversas.values()) if (c.fase === 'escrevendo') c.visto += Math.max(0, conta(c) - c.visto) * 0.2
  const nomes = [...ouvintes.values()]
  const longe = [...conversas.keys()].filter((n) => !nomes.includes(n))
  const c = longe.map(andamento).find((a) => a && a.fase !== 'fila')
  app.voz.longe = c ? { baixando: c.fase === 'baixando', pct: c.pct } : null
  for (const f of ouvintes.keys()) f()
  const vivo = conversas.size || [...feitos.values()].some((ate) => ate > Date.now())
  if (vivo) relogio ||= window.setInterval(mostrar, 120)
  else {
    clearInterval(relogio)
    relogio = 0
  }
}
/** Chama `f` a cada passo da conversa deste áudio, até o retorno ser chamado. */
export function acompanhar(nome: string, f: () => void) {
  ouvintes.set(f, nome)
  if (conversas.size) mostrar()
  return () => {
    ouvintes.delete(f)
  }
}
/** O que o motor contou: zero é a vez deste áudio chegando. */
export function vozAndou(nome: string, pct: number) {
  const c = conversas.get(nome)
  if (!c) return
  const agora = Date.now()
  if (pct && c.fase === 'escrevendo') {
    ritmo = Math.round(ritmo * 0.4 + (agora - c.em) * 0.6)
    localStorage.setItem(RITMO, String(ritmo))
    // O primeiro trecho mostra quanto cada um vale, já sem os silêncios.
    c.passo = Math.min(c.marca ? c.passo : pct / 100, 1 - pct / 100)
  }
  c.fase = 'escrevendo'
  c.marca = pct / 100
  c.em = agora
  mostrar()
}

let baixando: Promise<void> | null = null
function preparar() {
  if (app.voz.pronta) return Promise.resolve()
  app.voz.baixando ??= 0
  return (baixando ??= api
    .vozBaixar()
    .then(() => void (app.voz.pronta = true))
    .finally(() => {
      baixando = null
      app.voz.baixando = null
    }))
}

/** A página de sessão aberta no editor, por onde o texto entra sem brigar com quem digita. */
interface Pagina {
  por: (nome: string, texto: string) => Promise<void>
  juntar: (texto: string) => Promise<void>
}
let pagina: (Pagina & { chave: string }) | null = null
export function paginaAberta(jogo: string, sessao: string, acoes: Pagina) {
  const p = (pagina = { chave: `${jogo}/${sessao}`, ...acoes })
  return () => {
    if (pagina === p) pagina = null
  }
}

async function noEditor(jogo: string, sessao: string) {
  const naTela = () => app.tela.tipo === 'sessao' && app.tela.jogo === jogo && app.tela.sessao === sessao
  // Abrindo: gravar por baixo agora seria desfeito pelo editor.
  for (let i = 0; i < 50 && naTela() && pagina?.chave !== `${jogo}/${sessao}`; i++) await new Promise((r) => setTimeout(r, 100))
  return pagina?.chave === `${jogo}/${sessao}` ? pagina : null
}

/** Põe a fala abaixo do áudio dela: no editor, se a página estiver aberta, ou direto no arquivo. */
export async function entregarFala(jogo: string, sessao: string, nome: string, texto: string) {
  const aberta = await noEditor(jogo, sessao)
  if (aberta) return aberta.por(nome, texto)
  await api.juntarFala(jogo, sessao, nome, texto)
  await recarregar()
  avisar(tx('O que você falou já está na nota'))
}

/** Põe linhas no fim da página, esteja ela aberta ou não. */
export async function juntarNaPagina(jogo: string, sessao: string, texto: string) {
  const aberta = await noEditor(jogo, sessao)
  if (aberta) return aberta.juntar(texto)
  await api.juntarNoFim(jogo, sessao, texto)
  await recarregar()
}

/** Transcreve sem prender ninguém na tela. `texto` pode já estar a caminho. */
export const falaDepois = (jogo: string, sessao: string, nome: string, texto = transcrever(nome, jogo)) =>
  tentar(async () => {
    const t = await texto
    if (!t) return avisar(tx('Não ouvi nenhuma fala nesse áudio'))
    await entregarFala(jogo, sessao, nome, t)
  })

/** O Whisper lê WAV mono de 16 kHz; o navegador decodifica o resto. */
async function paraWav(dados: ArrayBuffer) {
  const TAXA = 16000
  const som = await new OfflineAudioContext(1, 1, TAXA).decodeAudioData(dados)
  const mix = new OfflineAudioContext(1, Math.max(1, som.length), TAXA)
  const fonte = mix.createBufferSource()
  fonte.buffer = som
  fonte.connect(mix.destination)
  fonte.start()
  const x = (await mix.startRendering()).getChannelData(0)
  const v = new DataView(new ArrayBuffer(44 + x.length * 2))
  const texto = (p: number, s: string) => [...s].forEach((c, i) => v.setUint8(p + i, c.charCodeAt(0)))
  texto(0, 'RIFF')
  v.setUint32(4, 36 + x.length * 2, true)
  texto(8, 'WAVEfmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, TAXA, true)
  v.setUint32(28, TAXA * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  texto(36, 'data')
  v.setUint32(40, x.length * 2, true)
  for (let i = 0; i < x.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true)
  return new Uint8Array(v.buffer)
}

/** Texto falado num anexo de áudio; vazio quando não há fala. */
export async function transcrever(nome: string, jogo: string) {
  const c: Conversa = { fase: app.voz.pronta ? 'fila' : 'baixando', marca: 0, em: Date.now(), passo: 1, visto: 0 }
  conversas.set(nome, c)
  mostrar()
  let naFila = false
  try {
    await preparar()
    c.fase = 'fila'
    app.voz.fila++
    naFila = true
    const r = await fetch(anexo(nome))
    if (!r.ok) throw new Error(tx('Não encontrei esse áudio na pasta Anexos'))
    const wav = await paraWav(await r.arrayBuffer())
    // 32 mil bytes por segundo, em trechos de 30 segundos.
    c.passo = 1 / Math.max(1, Math.ceil(wav.length / 32000 / 30))
    const texto = await api.transcrever(wav, jogo, nome)
    if (texto) feitos.set(nome, Date.now() + 2200)
    return texto
  } finally {
    conversas.delete(nome)
    if (naFila) app.voz.fila--
    mostrar()
  }
}
