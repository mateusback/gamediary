import { tx } from './idioma'
import { api, type Jogo } from './api'
import { diaISO } from './formato'
import { programasDe } from './programas'
import { app, atual, guardarRelogio, jogoDe, pelaSteam, recarregar } from './estado.svelte'
import { falaDepois, juntarNaPagina } from './voz'

/** Um print com a voz por cima. Qualquer um dos dois pode faltar. */
export interface Momento {
  foto: string | null
  audio: string | null
}
/** O que a janela do print mostra no fim. */
export type Resposta = { nome: string } | { erro: string }

export const linhas = (m: Momento) => [m.foto, m.audio].filter(Boolean).map((a) => `![[${a}]]`).join('\n')

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** O jogo em sessão, o que está aberto no PC ou o da vez. */
export function destino(): Jogo | undefined {
  if (app.relogio) return jogoDe(app.relogio.jogo)
  const aberto = app.bib?.jogos.find((j) =>
    app.rodando ? pelaSteam(j) === app.rodando : programasDe(j).some((p) => app.programas.includes(p)),
  )
  return aberto ?? atual()
}

/** A tela de fim de sessão, se estiver aberta. Devolve se o texto entrou. */
let noFim: ((texto: string) => boolean) | null = null
export function fimAberto(f: (texto: string) => boolean) {
  noFim = f
  return () => {
    if (noFim === f) noFim = null
  }
}

/** Guarda o momento no lugar certo e devolve o nome do jogo. */
export async function receber(m: Momento): Promise<string> {
  for (let i = 0; i < 50 && !app.bib; i++) await esperar(100)
  // Fechando a sessão: entra na folha que está na tela ou, se ela já foi guardada, segue para a página.
  for (let i = 0; i < 50 && app.relogio?.fim; i++) {
    const nome = jogoDe(app.relogio.jogo)?.nome ?? app.relogio.jogo
    if (noFim?.(linhas(m))) return nome
    await esperar(100)
  }
  const r = app.relogio
  if (r && !r.fim) {
    guardarRelogio({ ...r, momentos: [...(r.momentos ?? []), m] })
    return jogoDe(r.jogo)?.nome ?? r.jogo
  }
  await recarregar()
  const j = destino()
  if (!j) throw new Error(tx('Escolha um jogo primeiro. O print ficou na pasta Anexos'))
  // A página de hoje, se já houver uma; senão, uma nova.
  const deHoje = j.sessoes[0]?.data.startsWith(diaISO(new Date())) ? j.sessoes[0].id : null
  const sessao = deHoje ?? (await api.criarSessao(j.id, 0))
  await juntarNaPagina(j.id, sessao, linhas(m))
  // Com um jogo aberto o processador é dele: o botão no áudio continua lá para depois.
  if (m.audio && app.voz.pronta && !app.rodando && !app.programas.length) void falaDepois(j.id, sessao, m.audio)
  return j.nome
}
