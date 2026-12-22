import { tx } from './idioma'
import { convertFileSrc } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { dataHora, noPC } from './formato'
import { CONHECIDOS, programasDe } from './programas'
import { api, type Biblioteca, type Instalado, type Jogo, type Tarefa } from './api'

export type Tela =
  | { tipo: 'continuar' }
  | { tipo: 'fazer' }
  | { tipo: 'calendario' }
  | { tipo: 'jogo'; jogo: string }
  | { tipo: 'sessao'; jogo: string; sessao: string }

export interface Rascunho {
  cumprido: string | null
  texto: string
  proximo: string
  anexos: string[]
  como_foi?: string | null
  /** Só nas sessões registradas depois de jogar. */
  data?: string
}
/** A sessão em andamento. Fica no localStorage para sobreviver a fechar o app. */
export interface Relogio {
  jogo: string
  objetivo: string
  /** Minutos que a pessoa quer jogar; zero é sem limite. */
  alvo: number
  /** Tempo já contado, em ms, fora o trecho aberto em `desde`. */
  acumulado: number
  desde: number | null
  visto: number
  comecou: number
  steam: number | null
  /** Jogo de fora da Steam: os programas dele, e se algum já foi visto aberto nesta sessão. */
  programas?: string[]
  viu?: boolean
  avisou: boolean
  fim: Rascunho | null
}

const CHAVE = 'gamediary.sessao'
const ALVO = 'gamediary.alvo'
const VIGIAR = 'gamediary.vigiar'
function lerRelogio(): Relogio | null {
  try {
    return JSON.parse(localStorage.getItem(CHAVE) ?? 'null')
  } catch {
    return null
  }
}

const TEMA = 'gamediary.tema'
export type Tema = 'auto' | 'claro' | 'escuro'
const temaSalvo = localStorage.getItem(TEMA)

export const app = $state({
  tema: (temaSalvo === 'claro' || temaSalvo === 'escuro' ? temaSalvo : 'auto') as Tema,
  bib: null as Biblioteca | null,
  tela: { tipo: 'continuar' } as Tela,
  relogio: lerRelogio(),
  agora: Date.now(),
  /** Mês visto no calendário; nulo acompanha o de hoje, mesmo se ele virar com o app aberto. */
  mes: null as string | null,
  aviso: null as { texto: string; erro: boolean; desfazer?: () => void } | null,
  captura: false,
  paleta: false,
  /** 'novo' ou o id do jogo em edição. */
  ficha: null as string | null,
  /** Jogo que está sendo escolhido como o da vez; '' abre as três opções. */
  escolha: null as string | null,
  /** Pausa antes de trocar; '' quando ainda não há destino. */
  troca: null as string | null,
  alvo: Number(localStorage.getItem(ALVO) ?? 60),
  vigiar: localStorage.getItem(VIGIAR) !== 'nao',
  instalados: [] as Instalado[],
  /** Jogo aberto agora na Steam; zero é nenhum. */
  rodando: 0,
  /** Programas de jogos de fora da Steam abertos agora. */
  programas: [] as string[],
  /** Versão nova disponível. */
  versao: null as string | null,
  atualizando: false,
  comWindows: false,
  voz: { pronta: false, baixando: null as number | null, fila: 0 },
})

/** `auto` segue o Windows. A barra da janela muda junto. */
export function mudarTema(t: Tema) {
  app.tema = t
  localStorage.setItem(TEMA, t)
  document.documentElement.dataset.tema = t
  void getCurrentWindow()
    .setTheme(t === 'auto' ? null : t === 'claro' ? 'light' : 'dark')
    .catch(() => {})
}

let fimAviso = 0
export function avisar(texto: string, erro = false, desfazer?: () => void) {
  app.aviso = { texto, erro, desfazer }
  clearTimeout(fimAviso)
  fimAviso = window.setTimeout(() => (app.aviso = null), desfazer ? 8000 : erro ? 7000 : 2600)
}

/** Roda e mostra o erro em vez de engolir. Devolve se deu certo. */
export async function tentar(f: () => Promise<unknown>) {
  try {
    await f()
    return true
  } catch (e) {
    avisar(e instanceof Error ? e.message : String(e), true)
    return false
  }
}

/** Editores abertos registram aqui como gravar o que ainda não foi ao disco. */
const pendentes = new Set<() => Promise<void>>()
export function aoSair(f: () => Promise<void>) {
  pendentes.add(f)
  return () => pendentes.delete(f)
}
export const gravarPendentes = () => tentar(() => Promise.all([...pendentes].map((f) => f())))

export async function recarregar() {
  await tentar(async () => {
    app.bib = await api.biblioteca()
  })
}

export async function ir(tela: Tela) {
  // Se não gravou, fica na tela para a pessoa não perder o texto.
  if (!(await gravarPendentes())) return
  await recarregar()
  app.escolha = null
  app.tela = tela
}

export const jogoDe = (id: string): Jogo | undefined => app.bib?.jogos.find((j) => j.id === id)
export const anexo = (nome: string) => convertFileSrc(`${app.bib?.pasta ?? ''}/Anexos/${nome}`)
export const matiz = (j?: Jogo | null) =>
  j?.cor ?? (j ? [...j.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7) : 78)

export const foco = () => app.bib?.foco ?? null
export const jogoDaVez = () => (app.bib?.foco ? jogoDe(app.bib.foco.jogo) : undefined)

/** O que está sendo jogado, o jogo da vez ou, sem nenhum dos dois, o último. */
export function atual(): Jogo | undefined {
  const js = app.bib?.jogos ?? []
  const recente = (j: Jogo) => j.sessoes[0]?.data ?? j.criado
  return (
    (app.relogio && jogoDe(app.relogio.jogo)) ??
    jogoDaVez() ??
    [...js].sort((a, b) => recente(b).localeCompare(recente(a)))[0]
  )
}

/** Jogo da tela aberta, usado como destino padrão. */
export const daTela = () => ('jogo' in app.tela ? jogoDe(app.tela.jogo) : undefined)

export async function escrever(jogo: string, minutos = 0) {
  return tentar(async () => {
    const sessao = await api.criarSessao(jogo, minutos)
    await ir({ tipo: 'sessao', jogo, sessao })
  })
}

// ------------------------------------------------------------------- sessão

export function guardarRelogio(r: Relogio | null) {
  app.relogio = r
  // Outra sessão começou: a descartada não volta mais.
  if (r && app.aviso?.desfazer) app.aviso = null
  if (r) localStorage.setItem(CHAVE, JSON.stringify(r))
  else localStorage.removeItem(CHAVE)
}
const mexer = (m: Partial<Relogio>) => app.relogio && guardarRelogio({ ...app.relogio, ...m })

export const jogado = (r: Relogio) => r.acumulado + (r.desde ? Math.max(0, app.agora - r.desde) : 0)

export function mudarAlvo(min: number) {
  app.alvo = min
  localStorage.setItem(ALVO, String(min))
}
export function mudarVigia(sim: boolean) {
  app.vigiar = sim
  localStorage.setItem(VIGIAR, sim ? 'sim' : 'nao')
}

/** Um jogo de console pode usar a capa da Steam sem ser aberto por ela. */
export const pelaSteam = (j: Jogo) => (j.steam && noPC(j.plataforma) ? j.steam : null)

const abertoAgora = (programas: string[] = []) => programas.some((p) => app.programas.includes(p))
/** Se o jogo da sessão está aberto no PC. */
const aberto = (r: Relogio) => (r.steam ? app.rodando === r.steam : abertoAgora(r.programas))

function abrirRelogio(j: Jogo, jaAberto: boolean) {
  const agora = (app.agora = Date.now())
  guardarRelogio({
    jogo: j.id,
    objetivo: j.proximo ?? '',
    alvo: app.alvo,
    acumulado: 0,
    // Pela Steam o tempo só corre com o jogo aberto.
    desde: pelaSteam(j) && !jaAberto ? null : agora,
    visto: agora,
    comecou: agora,
    steam: jaAberto ? j.steam : pelaSteam(j),
    programas: programasDe(j),
    viu: abertoAgora(programasDe(j)),
    avisou: false,
    fim: null,
  })
}

/** Joga agora. Quem chama já resolveu se este é o jogo da vez. */
export async function jogar(j: Jogo) {
  if (app.relogio) return void ir({ tipo: 'continuar' })
  await ir({ tipo: 'continuar' })
  abrirRelogio(jogoDe(j.id) ?? j, false)
  const id = pelaSteam(j)
  if (id) await tentar(() => api.jogarSteam(id))
}

/** Porta de entrada de qualquer botão Jogar: passa pelo combinado. */
export async function querJogar(j: Jogo) {
  const f = foco()
  if (app.relogio || f?.jogo === j.id) await jogar(j)
  else if (f) app.troca = j.id
  else {
    await ir({ tipo: 'continuar' })
    app.escolha = j.id
  }
}

/** Registra uma sessão que já aconteceu, no console ou longe do PC. */
export async function jaJoguei(j: Jogo) {
  if (app.relogio || !(await gravarPendentes())) return
  await recarregar()
  const d = new Date()
  guardarRelogio({
    jogo: j.id, objetivo: jogoDe(j.id)?.proximo ?? '', alvo: 0, acumulado: (app.alvo || 60) * 60_000,
    desde: null, visto: d.getTime(), comecou: d.getTime(), steam: null, avisou: true,
    fim: { cumprido: null, texto: '', proximo: '', anexos: [], data: dataHora(d) },
  })
}

let fechando = 0
let parando = false
export async function parar() {
  clearTimeout(fechando)
  fechando = 0
  const r = app.relogio
  if (!r || r.fim || parando) return
  parando = true
  // O tempo para já; a tela só muda depois que a página aberta foi para o disco, áudio e fotos inclusive.
  app.agora = Date.now()
  mexer({ acumulado: jogado(r), desde: null })
  const guardou = await gravarPendentes()
  parando = false
  if (guardou) mexer({ desde: null, fim: { cumprido: null, texto: '', proximo: '', anexos: [] } })
}
export const cancelarSessao = () => guardarRelogio(null)
/** Joga a sessão fora, com uns segundos para mudar de ideia. */
export function descartarSessao() {
  const r = app.relogio
  if (!r) return
  cancelarSessao()
  avisar(tx('Sessão descartada'), false, () => {
    if (app.relogio) return
    guardarRelogio(r)
    app.tela = { tipo: 'continuar' }
    if (r.fim || !(r.steam || r.viu)) return
    // O jogo pode ter aberto ou fechado enquanto não havia relógio.
    if (r.desde && !aberto(r)) void parar()
    else if (!r.desde && aberto(r)) mexer({ desde: Date.now(), visto: Date.now() })
  })
}

export async function lerSteam() {
  app.instalados = await api.steamInstalados().catch(() => [])
}

/** Acompanha a sessão em andamento. Devolve se há uma, e então abrir outro jogo não muda nada. */
async function seguirSessao(aoAbrir: boolean) {
  const r = app.relogio
  if (!r) return false
  if (r.fim || !(r.steam || r.programas?.length)) return true
  if (aberto(r)) {
    clearTimeout(fechando)
    fechando = 0
    if (!r.desde || !r.viu) mexer({ desde: r.desde ?? Date.now(), visto: Date.now(), viu: true })
  } else if (r.desde && (r.steam || r.viu)) {
    if (aoAbrir) {
      // O jogo fechou com o Gamediary fechado: conta só até onde ele viu.
      mexer({ acumulado: r.acumulado + Math.max(0, r.visto - r.desde), desde: null })
      await parar()
    } else if (!fechando) {
      // Alguns jogos fecham o lançador antes de abrir de verdade.
      fechando = window.setTimeout(() => {
        void parar().then(() => api.chamar())
      }, 5000)
    }
  }
  return true
}

async function comecarSozinho(j: Jogo) {
  await ir({ tipo: 'continuar' })
  if (!app.relogio) abrirRelogio(jogoDe(j.id) ?? j, true)
}
async function lembrarDaVez(j: Jogo, outro: string) {
  const f = foco()!
  const falta = Math.max(0, f.meta - f.feitas)
  const texto = j.proximo ? tx('Seu próximo passo lá: {passo}', { passo: j.proximo }) : tx('Faltam {n} do combinado', { n: falta })
  avisar(tx('Você abriu {outro}. O jogo da vez é {nome}', { outro, nome: j.nome }))
  await api.notificar(tx('O jogo da vez é {nome}', { nome: j.nome }), texto).catch(() => {})
}

/** A Steam avisou que o jogo aberto mudou (zero: nenhum). */
export async function steamMudou(id: number, aoAbrir = false) {
  app.rodando = id
  if (id && !app.instalados.some((x) => x.id === id)) void lerSteam()
  if ((await seguirSessao(aoAbrir)) || !id) return
  const j = jogoDaVez()
  if (!j) return
  if (j.steam === id) await comecarSozinho(j)
  else if (app.vigiar) {
    if (!app.instalados.some((x) => x.id === id)) await lerSteam()
    const outro = app.instalados.find((x) => x.id === id)
    if (outro) await lembrarDaVez(j, outro.nome)
  }
}

/** Só estes são vigiados: os jogos do diário e os que o app já conhece. Nenhum outro programa importa. */
export const aVigiar = () => {
  const vistos = new Map([...(app.bib?.jogos ?? []).flatMap(programasDe), ...CONHECIDOS.flatMap((c) => c.programas)].map((p) => [p.toLowerCase(), p]))
  return [...vistos.values()]
}
const nomeDoPrograma = (p: string) =>
  app.bib?.jogos.find((j) => programasDe(j).includes(p))?.nome ?? CONHECIDOS.find((c) => c.programas.includes(p))?.nome

/** Mudou quais jogos de fora da Steam estão abertos. */
export async function programasMudaram(lista: string[], aoAbrir = false) {
  const novos = lista.filter((p) => !app.programas.includes(p))
  app.programas = lista
  // Com um jogo da Steam aberto, quem manda é ela.
  if ((await seguirSessao(aoAbrir)) || !novos.length || app.rodando) return
  const j = jogoDaVez()
  if (!j) return
  const dele = programasDe(j)
  if (novos.some((p) => dele.includes(p))) return comecarSozinho(j)
  const outro = nomeDoPrograma(novos[0])
  if (app.vigiar && outro && !abertoAgora(dele)) await lembrarDaVez(j, outro)
}

/** O que aparece na live: a sessão em andamento ou o jogo aberto no PC. */
export function nomeJogando() {
  const r = app.relogio
  if (r && !r.fim) return jogoDe(r.jogo)?.nome ?? ''
  return app.instalados.find((x) => x.id === app.rodando)?.nome ?? (app.programas[0] && nomeDoPrograma(app.programas[0])) ?? ''
}

export async function procurarAtualizacao() {
  // Sem internet não é erro: tenta de novo mais tarde.
  app.versao = await api.procurarAtualizacao().catch(() => app.versao)
}
export async function atualizar() {
  if (app.atualizando || app.relogio || !(await gravarPendentes())) return
  app.atualizando = true
  await tentar(api.atualizar)
  app.atualizando = false
}

export function pulsar() {
  app.agora = Date.now()
  const r = app.relogio
  if (!r || r.fim || !r.desde) return
  if (app.agora - r.visto > 30_000) mexer({ visto: app.agora })
  if (r.alvo && !r.avisou && jogado(r) >= r.alvo * 60_000) {
    mexer({ avisou: true })
    const nome = jogoDe(r.jogo)?.nome ?? tx('jogo')
    void api
      .notificar(tx('Deu o tempo de {nome}', { nome }), tx('Ache um bom ponto de parada e volte para anotar'))
      .catch(() => {})
  }
}

export async function marcar(t: Tarefa) {
  if (await tentar(() => api.marcarTarefa(t, !t.feita))) await recarregar()
}

export function dados(j: Jogo) {
  const { nome, status, plataforma, steam, programa, capa, fundo, cor } = j
  return { nome, status, plataforma, steam, programa, capa, fundo, cor }
}

export async function abrirJogoPorNome(nome: string) {
  const n = nome.toLowerCase()
  const j = app.bib?.jogos.find((x) => x.nome.toLowerCase() === n || x.id.toLowerCase() === n)
  if (j) await ir({ tipo: 'jogo', jogo: j.id })
  else avisar(tx('Não achei um jogo chamado {nome}', { nome }), true)
}
