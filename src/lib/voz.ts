import { api } from './api'
import { anexo, app } from './estado.svelte'

export const rotuloVoz = () => (app.voz.pronta ? 'Passar para texto' : 'Passar para texto (baixa 264 MB uma vez)')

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
  await preparar()
  app.voz.fila++
  try {
    const r = await fetch(anexo(nome))
    if (!r.ok) throw new Error('Não encontrei esse áudio na pasta Anexos')
    return await api.transcrever(await paraWav(await r.arrayBuffer()), jogo)
  } finally {
    app.voz.fila--
  }
}
