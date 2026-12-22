import { tx } from './idioma'
import { api } from './api'
import { anexo, app, avisar, recarregar, tentar } from './estado.svelte'

export const rotuloVoz = () => (app.voz.pronta ? tx('Passar para texto') : tx('Passar para texto (baixa 264 MB uma vez)'))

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

/** Áudios sendo passados para texto agora, para não pedir o mesmo duas vezes. */
export const falando = new Set<string>()

/** Texto falado num anexo de áudio; vazio quando não há fala. */
export async function transcrever(nome: string, jogo: string) {
  falando.add(nome)
  let naFila = false
  try {
    await preparar()
    app.voz.fila++
    naFila = true
    const r = await fetch(anexo(nome))
    if (!r.ok) throw new Error(tx('Não encontrei esse áudio na pasta Anexos'))
    return await api.transcrever(await paraWav(await r.arrayBuffer()), jogo)
  } finally {
    falando.delete(nome)
    if (naFila) app.voz.fila--
  }
}
