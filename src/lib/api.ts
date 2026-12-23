import { invoke as chamar } from '@tauri-apps/api/core'
import type { Qual } from './atalho'
import { txErro } from './idioma'

const invoke = <T>(...a: Parameters<typeof chamar>) =>
  chamar<T>(...a).catch((e) => Promise.reject(typeof e === 'string' ? txErro(e) : e))

export interface Tarefa {
  arquivo: string
  linha: number
  bruto: string
  texto: string
  feita: boolean
  feita_em: string | null
  link: string | null
  anexo: string | null
  sessao: string | null
}
export interface Sessao {
  id: string
  numero: number
  titulo: string
  data: string
  minutos: number
  como_foi: string | null
  resumo: string
  fotos: string[]
  audios: number
}
export interface DadosJogo {
  nome: string
  status: string
  plataforma: string | null
  steam: number | null
  /** Programa do jogo no Windows, para os de fora da Steam. */
  programa: string | null
  capa: string | null
  fundo: string | null
  cor: number | null
}
export interface Jogo extends DadosJogo {
  id: string
  criado: string
  notas: string
  proximo: string | null
  sessoes: Sessao[]
  tarefas: Tarefa[]
}
export interface Biblioteca {
  pasta: string
  jogos: Jogo[]
  entrada: Tarefa[]
  foco: Foco | null
}
export interface Foco {
  jogo: string
  desde: string
  meta: number
  feitas: number
}
export interface Fim {
  data: string | null
  minutos: number
  objetivo: string
  cumprido: string | null
  como_foi: string | null
  corpo: string
  proximo: string
}
export interface Instalado {
  id: number
  nome: string
  minutos: number
  ultima: number
}
export interface SessaoAberta {
  titulo: string
  data: string
  minutos: number
  como_foi: string | null
  corpo: string
}
export interface Achado {
  jogo: string
  sessao: string | null
  titulo: string
  trecho: string
}
export interface Artes {
  capa: string | null
  fundo: string | null
  cor: number | null
}
/** Da loja do Xbox, para jogos que não estão na Steam. */
export interface JogoXbox {
  id: string
  nome: string
  miniatura: string
}
export interface JogoSteam {
  id: number
  nome: string
  miniatura: string
}

export interface Janela {
  programa: string
  titulo: string
}
/** Um monitor ligado agora. */
export interface TelaPC {
  id: string
  largura: number
  altura: number
  principal: boolean
}
export interface Previa {
  url: string
  titulo: string
  site: string
  imagem: string | null
  video: boolean
}

const ref = ({ arquivo, linha, bruto }: Tarefa) => ({ arquivo, linha, bruto })

export const api = {
  biblioteca: () => invoke<Biblioteca>('biblioteca'),
  criarJogo: (dados: DadosJogo) => invoke<string>('criar_jogo', { dados }),
  editarJogo: (id: string, dados: DadosJogo) => invoke<void>('editar_jogo', { id, dados }),
  salvarNotas: (id: string, notas: string) => invoke<void>('salvar_notas', { id, notas }),
  criarSessao: (jogo: string, minutos: number) => invoke<string>('criar_sessao', { jogo, minutos }),
  abrirSessao: (jogo: string, id: string) => invoke<SessaoAberta>('abrir_sessao', { jogo, id }),
  salvarSessao: (jogo: string, id: string, sessao: SessaoAberta) =>
    invoke<void>('salvar_sessao', { jogo, id, sessao }),
  apagar: (jogo: string, sessao: string | null) => invoke<void>('apagar', { jogo, sessao }),
  novaTarefa: (jogo: string | null, texto: string, anexo: string | null) =>
    invoke<void>('nova_tarefa', { jogo, texto, anexo }),
  marcarTarefa: (t: Tarefa, feita: boolean) => invoke<void>('marcar_tarefa', { ...ref(t), feita }),
  apagarTarefa: (t: Tarefa) => invoke<void>('apagar_tarefa', ref(t)),
  moverTarefa: (t: Tarefa, jogo: string) => invoke<void>('mover_tarefa', { ...ref(t), jogo }),
  focar: (jogo: string | null, meta: number, motivo = '') => invoke<void>('focar', { jogo, meta, motivo }),
  definirProximo: (id: string, passo: string) => invoke<void>('definir_proximo', { id, passo }),
  terminarSessao: (jogo: string, fim: Fim) => invoke<string>('terminar_sessao', { jogo, fim }),
  steamInstalados: () => invoke<Instalado[]>('steam_instalados'),
  steamRodando: () => invoke<number>('steam_rodando'),
  vigiarProgramas: (lista: string[]) => invoke<string[]>('vigiar_programas', { lista }),
  programasAbertos: () => invoke<Janela[]>('programas_abertos'),
  notificar: (titulo: string, texto: string) => invoke<void>('notificar', { titulo, texto }),
  jogando: (nome: string) => invoke<void>('jogando', { nome }),
  procurarAtualizacao: () => invoke<string | null>('procurar_atualizacao'),
  atualizar: () => invoke<void>('atualizar'),
  esconder: () => invoke<void>('esconder'),
  comWindows: () => invoke<boolean>('com_windows'),
  mudarComWindows: (sim: boolean) => invoke<void>('mudar_com_windows', { sim }),
  mudarIdioma: (ingles: boolean) => invoke<void>('mudar_idioma', { ingles }),
  sair: () => invoke<void>('sair'),
  chamar: () => invoke<void>('chamar'),
  vozPronta: () => invoke<boolean>('voz_pronta'),
  juntarFala: (jogo: string, sessao: string, anexo: string, texto: string) =>
    invoke<void>('juntar_fala', { jogo, sessao, anexo, texto }),
  juntarNoFim: (jogo: string, sessao: string, texto: string) => invoke<void>('juntar_no_fim', { jogo, sessao, texto }),
  mudarAtalho: (qual: Qual, atalho: string) => invoke<void>('mudar_atalho', { qual, atalho }),
  momentoTirar: () => invoke<void>('momento_tirar'),
  momentoTelas: () => invoke<TelaPC[]>('momento_telas'),
  momentoMudarTela: (id: string) => invoke<void>('momento_mudar_tela', { id }),
  momentoPreparar: () => invoke<void>('momento_preparar'),
  momentoQuadro: () => invoke<ArrayBuffer>('momento_quadro'),
  momentoFoto: () => invoke<string>('momento_foto'),
  momentoPerguntar: (pergunta: string) => invoke<boolean>('momento_perguntar', { pergunta }),
  momentoPergunta: () => invoke<string | null>('momento_pergunta'),
  momentoFim: () => invoke<void>('momento_fim'),
  cadernoPreparar: () => invoke<void>('caderno_preparar'),
  cadernoAberto: () => invoke<boolean>('caderno_aberto'),
  cadernoFechar: () => invoke<void>('caderno_fechar'),
  cadernoSumir: () => invoke<void>('caderno_sumir'),
  vozBaixar: () => invoke<void>('voz_baixar'),
  transcrever: (wav: Uint8Array, jogo: string, nome: string) =>
    invoke<string>('transcrever', wav, { headers: { 'x-jogo': encodeURIComponent(jogo), 'x-nome': encodeURIComponent(nome) } }),
  buscarPrevia: (url: string) => invoke<Previa>('buscar_previa', { url }),
  previasGuardadas: (urls: string[]) => invoke<(Previa | null)[]>('previas_guardadas', { urls }),
  esquecerPrevia: (url: string) => invoke<void>('esquecer_previa', { url }),
  buscar: (termo: string) => invoke<Achado[]>('buscar', { termo }),
  steamBuscar: (termo: string) => invoke<JogoSteam[]>('steam_buscar', { termo }),
  steamArtes: (id: number) => invoke<Artes>('steam_artes', { id }),
  xboxBuscar: (termo: string) => invoke<JogoXbox[]>('xbox_buscar', { termo }),
  xboxArtes: (id: string) => invoke<Artes>('xbox_artes', { id }),
  corDoAnexo: (nome: string) => invoke<number | null>('cor_do_anexo', { nome }),
  abrirPasta: () => invoke<void>('abrir_pasta'),
  trocarPasta: (pasta: string) => invoke<void>('trocar_pasta', { pasta }),
  jogarSteam: (id: number) => invoke<void>('jogar_steam', { id }),
  async salvarAnexo(arquivo: Blob, nome = '') {
    const audio = arquivo.type.startsWith('audio/') || /\.(webm|mp3|m4a|ogg|wav|flac|opus)$/i.test(nome)
    const doTipo = arquivo.type.split('/')[1]?.split(';')[0] ?? ''
    const ext = nome.includes('.') ? nome.split('.').pop()! : doTipo
    return invoke<string>('salvar_anexo', new Uint8Array(await arquivo.arrayBuffer()), {
      headers: { 'x-prefixo': audio ? 'Audio' : 'Foto', 'x-ext': ext.replace(/[^a-z0-9]/gi, '') },
    })
  },
}
