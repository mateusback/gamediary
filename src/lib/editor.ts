import { LOCAL, tx } from './idioma'
import { autocompletion, type CompletionContext } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language'
import { EditorState, Facet, Prec, type Range, StateEffect } from '@codemirror/state'
import {
  Decoration, type DecorationSet, drawSelection, EditorView, keymap, placeholder, ViewPlugin,
  type ViewUpdate, WidgetType,
} from '@codemirror/view'
import { tags as t } from '@lezer/highlight'
import { untrack } from 'svelte'
import { openUrl } from '@tauri-apps/plugin-opener'
import { api, type Previa } from './api'
import { criarTocador } from './audio'
import { blocoEm, cartoes, colarBlocos, ehAnexo, escreverPerto, folha, LINK, mover, ocupar, pegar, reservar, selecionar, soltar, tirarLinha, trocarAnexo } from './blocos'
import { abrirJogoPorNome, anexo, app, avisar, tentar } from './estado.svelte'
import { dataCurta, diaISO } from './formato'
import { acompanhar, andamento, falando, jaPassou, transcrever } from './voz'

const AUDIO = /\.(webm|mp3|m4a|ogg|wav|flac|opus)$/i
const FEITA = /\s*✅\s*(\d{4}-\d{2}-\d{2})?\s*$/

interface Opcoes {
  rotulo?: string
  /** Num formulário: o Tab sai do editor e o Ctrl Enter guarda. */
  guardar?: () => void
  falar: (nome: string) => Promise<unknown>
  /** Altura do que fica fixo embaixo, para a linha digitada não se esconder ali. */
  rodape?: number
}
const opcoes = Facet.define<Opcoes, Opcoes>({ combine: (l) => l[0] })

const SOBE = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 13V3M4 7l4-4 4 4"/></svg>'
const DESCE = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 3v10M4 9l4 4 4-4"/></svg>'

const FALA = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6.5v3M5 4v8M8 6v4M11 5h3M11 8h3M11 11h2"/></svg>'
const CERTO = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5l3 3 6-7"/></svg>'

/** O botão que passa o áudio para texto e, enquanto isso, conta em que pé está. */
function botaoDeFala(nome: string, passar: () => void) {
  const el = document.createElement('button')
  el.type = 'button'
  const icone = document.createElement('i')
  const rotulo = document.createElement('span')
  const lado = document.createElement('small')
  el.append(icone, rotulo, lado)
  el.onclick = passar
  let antes = ''
  const pintar = () => {
    const a = andamento(nome)
    const fase = a?.fase ?? (jaPassou(nome) ? 'feito' : 'parado')
    const conta = a?.fase === 'baixando' || a?.fase === 'escrevendo'
    const chave = `${fase} ${a?.pct} ${app.voz.pronta}`
    if (chave === antes) return
    antes = chave
    el.className = `cm-voz ${fase}`
    el.disabled = !!a
    el.style.setProperty('--p', `${conta ? a.pct : 0}%`)
    icone.innerHTML = fase === 'pronto' ? CERTO : FALA
    rotulo.textContent = {
      parado: tx('Passar para texto'), feito: tx('Passar de novo'), baixando: tx('Baixando a voz'), fila: tx('Na fila'),
      escrevendo: tx('Escrevendo'), pronto: tx('Pronto'),
    }[fase]
    lado.textContent = conta ? `${a.pct}%` : fase === 'parado' && !app.voz.pronta ? tx('baixa 264 MB uma vez') : ''
    el.title = a ? '' : tx('Escreve o que foi dito logo abaixo do áudio')
  }
  pintar()
  return { el, soltar: acompanhar(nome, pintar) }
}

const MOLDURA = {
  audio: [tx('Subir áudio'), tx('Descer áudio'), tx('Tira o áudio da nota. O arquivo continua na pasta Anexos')],
  foto: [tx('Subir foto'), tx('Descer foto'), tx('Tira a foto da nota. O arquivo continua na pasta Anexos')],
  link: [tx('Subir link'), tx('Descer link'), tx('Tira o link da nota')],
}
/** O que foto, áudio e cartão de link têm em comum: mover, tirar e escrever em volta. */
function moldura(view: EditorView, caixa: HTMLElement, oque: keyof typeof MOLDURA) {
  const [subir, descer, tirar] = MOLDURA[oque]
  const onde = () => view.posAtDOM(caixa)
  const botoes = document.createElement('span')
  botoes.className = 'cm-botoes'
  // Mover e tirar têm teclas próprias; o Tab só para no que não tem.
  const criar = (texto: string, titulo: string, f: () => void) => {
    const x = document.createElement('button')
    x.type = 'button'
    x.className = 'cm-tirar'
    x.tabIndex = -1
    if (texto.startsWith('<')) {
      x.innerHTML = texto
      x.setAttribute('aria-label', titulo)
    } else x.textContent = texto
    x.title = titulo
    x.onclick = f
    return x
  }
  const andar = (n: number) => () => {
    const i = blocoEm(view.state.doc, onde())
    if (mover(view, i, i + n)) view.focus()
  }
  const sobe = criar(SOBE, subir, andar(-1))
  botoes.append(sobe, criar(DESCE, descer, andar(1)), criar(tx('Tirar'), tirar, () => {
    const de = onde()
    const linha = view.state.doc.lineAt(de)
    if (ehAnexo(linha.text)) return tirarLinha(view, de)
    const m = linha.text.slice(de - linha.from).match(/^!\[\[[^\]]+\]\]/)
    if (m) view.dispatch({ changes: { from: de, to: de + m[0].length } })
    view.focus()
  }))
  caixa.append(botoes)
  for (const acima of [true, false]) {
    const vao = document.createElement('span')
    vao.className = `cm-vao ${acima ? 'acima' : 'abaixo'}`
    vao.title = acima ? tx('Escrever acima') : tx('Escrever abaixo')
    vao.onclick = () => escreverPerto(view, onde(), acima)
    caixa.append(vao)
  }
  return {
    onde,
    /** Um botão a mais, antes dos outros. */
    botao: (texto: string, titulo: string, f: () => void) => {
      const x = criar(texto, titulo, f)
      sobe.before(x)
      return x
    },
  }
}

class Anexo extends WidgetType {
  readonly nome: string
  constructor(readonly ref: string) {
    super()
    this.nome = ref.split('|')[0].trim()
  }
  eq(o: Anexo) {
    return o.ref === this.ref
  }
  toDOM(view: EditorView) {
    const caixa = document.createElement('span')
    caixa.className = 'cm-anexo'
    const eAudio = AUDIO.test(this.nome)
    const { botao, onde } = moldura(view, caixa, eAudio ? 'audio' : 'foto')
    if (eAudio) {
      const { el, parar } = criarTocador(anexo(this.nome))
      const voz = botaoDeFala(this.nome, () => void view.state.facet(opcoes).falar(this.nome))
      ;(caixa as HTMLElement & { parar?: () => void }).parar = () => (parar(), voz.soltar())
      caixa.prepend(el, voz.el)
    } else {
      // Um GIF riscado perderia o movimento.
      const riscar = /\.gif$/i.test(this.nome) ? null : botao(tx('Riscar'), tx('Desenhar por cima da foto'), () => {
        const pos = onde()
        app.riscar = {
          nome: this.nome,
          trocar: (novo) => {
            if (view.dom.isConnected && trocarAnexo(view, this.nome, novo, pos)) setTimeout(() => view.focus())
            else avisar(tx('A foto saiu da nota. A riscada ficou na pasta Anexos'), true)
          },
        }
      })
      const img = document.createElement('img')
      img.alt = tx('Foto {nome}', { nome: this.nome })
      img.draggable = false
      const largura = Number(this.ref.split('|')[1]?.match(/^\s*(\d+)/)?.[1])
      if (largura) img.style.width = `${largura}px`
      img.onload = () => view.requestMeasure()
      img.onerror = () => {
        const aviso = document.createElement('span')
        aviso.textContent = tx('Imagem não encontrada: {nome}', { nome: this.nome })
        img.replaceWith(aviso)
        riscar?.remove()
        caixa.classList.add('cm-sumiu')
        view.requestMeasure()
      }
      // Um clique seleciona a foto; segurar e puxar muda de lugar.
      img.onpointerdown = (e) => pegar(view, e, onde())
      img.onmousedown = (e) => e.preventDefault()
      img.src = anexo(this.nome)
      caixa.prepend(img)
    }
    return caixa
  }
  destroy(dom: HTMLElement) {
    ;(dom as HTMLElement & { parar?: () => void }).parar?.()
  }
  ignoreEvent(e: Event) {
    // Soltar um arquivo em cima da foto ainda é assunto do editor.
    return !/^(drag|drop)/.test(e.type)
  }
}

// ------------------------------------------------------------------------ links

const abrir = (url: string) => void tentar(() => openUrl(url))
const editores = new Set<EditorView>()
const redesenhar = StateEffect.define<null>()
const avisarEditores = () => editores.forEach((v) => v.dispatch({ effects: redesenhar.of(null) }))
/** Links que já se sabe se têm prévia guardada, e os que estão sendo buscados agora. */
const vistos = new Set<string>()
const buscando = new Set<string>()

/** Acessa o site, só porque a pessoa colou ou pediu. */
async function buscarPrevia(url: string) {
  if (cartoes.has(url) || buscando.has(url)) return
  buscando.add(url)
  avisarEditores()
  try {
    cartoes.set(url, await api.buscarPrevia(url))
  } finally {
    buscando.delete(url)
    vistos.add(url)
    avisarEditores()
  }
}

class CartaoLink extends WidgetType {
  constructor(readonly url: string, readonly p: Previa) {
    super()
  }
  eq(o: CartaoLink) {
    return o.p === this.p && o.url === this.url
  }
  toDOM(view: EditorView) {
    const caixa = document.createElement('span')
    caixa.className = 'cm-anexo cm-link'
    const { botao, onde } = moldura(view, caixa, 'link')
    botao(tx('Só o link'), tx('Troca o cartão pelo link escrito'), () => {
      void tentar(async () => {
        await api.esquecerPrevia(this.url)
        cartoes.delete(this.url)
        avisarEditores()
        view.focus()
      })
    })
    const c = document.createElement('span')
    c.className = 'cartao-link'
    c.setAttribute('role', 'link')
    c.setAttribute('aria-label', `${this.p.titulo}, ${this.p.site}`)
    c.tabIndex = 0
    c.title = this.url
    if (this.p.imagem) {
      const quadro = document.createElement('span')
      quadro.className = this.p.video ? 'arte video' : 'arte'
      const img = document.createElement('img')
      img.alt = ''
      img.draggable = false
      img.src = this.p.imagem
      quadro.append(img)
      c.append(quadro)
    }
    const textos = document.createElement('span')
    textos.className = 'textos'
    textos.append(new Texto(this.p.titulo, 'titulo').toDOM(), new Texto(this.p.site, 'site').toDOM())
    c.append(textos)
    // Um clique abre; segurar e puxar muda de lugar, como na foto.
    let y = 0
    c.onpointerdown = (e) => {
      y = e.clientY
      pegar(view, e, onde())
    }
    c.onmousedown = (e) => e.preventDefault()
    c.onclick = (e) => {
      if (Math.abs(e.clientY - y) < 6) abrir(this.url)
    }
    c.onkeydown = (e) => {
      if (e.key === 'Enter') abrir(this.url)
    }
    caixa.prepend(c)
    return caixa
  }
  ignoreEvent(e: Event) {
    return !/^(drag|drop)/.test(e.type)
  }
}

class PedirPrevia extends WidgetType {
  constructor(readonly url: string, readonly indo: boolean) {
    super()
  }
  eq(o: PedirPrevia) {
    return o.url === this.url && o.indo === this.indo
  }
  toDOM() {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'cm-previa'
    b.disabled = this.indo
    b.textContent = this.indo ? tx('Buscando prévia') : tx('Mostrar prévia')
    b.onmousedown = (e) => e.preventDefault()
    b.onclick = () => void tentar(() => buscarPrevia(this.url))
    return b
  }
  ignoreEvent() {
    return true
  }
}

/** Procura no diário as prévias dos links da nota. Nunca acessa a internet. */
const previas = ViewPlugin.fromClass(
  class {
    espera = 0
    constructor(readonly v: EditorView) {
      editores.add(v)
      this.olhar(0)
    }
    update(u: ViewUpdate) {
      if (u.docChanged) this.olhar(400)
    }
    destroy() {
      editores.delete(this.v)
      clearTimeout(this.espera)
    }
    olhar(ms: number) {
      clearTimeout(this.espera)
      this.espera = window.setTimeout(async () => {
        const urls = new Set<string>()
        for (const l of this.v.state.doc.iterLines()) {
          const u = l.trim()
          if (LINK.test(u) && !vistos.has(u) && !cartoes.has(u)) urls.add(u)
        }
        if (!urls.size) return
        const lista = [...urls]
        const achadas = await api.previasGuardadas(lista).catch(() => null)
        if (!achadas) return
        lista.forEach((u, i) => {
          vistos.add(u)
          if (achadas[i]) cartoes.set(u, achadas[i])
        })
        avisarEditores()
      }, ms)
    }
  },
)

/** Põe o texto falado logo abaixo do áudio, onde quer que ele esteja agora. */
export function porFala(view: EditorView, nome: string, texto: string) {
  const { doc } = view.state
  for (let n = 1; n <= doc.lines; n++) {
    const l = doc.line(n)
    const i = l.text.indexOf(`![[${nome}`)
    if (i < 0) continue
    const fim = l.from + l.text.indexOf(']]', i) + 2
    // Pedir de novo não repete o que já está escrito ali.
    if (doc.sliceString(fim, fim + texto.length + 1) === `\n${texto}`) return avisar(tx('O texto já está embaixo do áudio'))
    return view.dispatch({ changes: { from: fim, insert: fim === l.to && n < doc.lines ? `\n${texto}` : `\n${texto}\n` } })
  }
  avisar(tx('Esse áudio saiu da nota, então o texto dele não entrou'))
}

/** Para as notas do jogo, que não têm página própria onde o texto possa chegar depois. */
export const falaNaNota = (view: () => EditorView, jogo: string) => (nome: string) =>
  tentar(async () => {
    if (falando.has(nome)) return
    const texto = await transcrever(nome, jogo)
    if (!texto) return avisar(tx('Não ouvi nenhuma fala nesse áudio'))
    if (view().dom.isConnected) porFala(view(), nome, texto)
    else avisar(tx('O texto ficou pronto depois que a página fechou. Peça de novo no áudio'))
  })

class Caixa extends WidgetType {
  constructor(readonly feita: boolean) {
    super()
  }
  eq(o: Caixa) {
    return o.feita === this.feita
  }
  toDOM(view: EditorView) {
    const c = document.createElement('input')
    c.type = 'checkbox'
    c.className = 'caixa'
    c.checked = this.feita
    c.setAttribute('aria-label', tx('Feito'))
    c.onmousedown = (e) => e.preventDefault()
    c.onclick = (e) => {
      e.preventDefault()
      alternar(view, view.posAtDOM(c))
    }
    return c
  }
  ignoreEvent() {
    return true
  }
}

class Texto extends WidgetType {
  constructor(readonly s: string, readonly classe: string) {
    super()
  }
  eq(o: Texto) {
    return o.s === this.s && o.classe === this.classe
  }
  toDOM() {
    const e = document.createElement('span')
    e.className = this.classe
    e.textContent = this.s
    return e
  }
}

/** Marca ou desmarca o item da linha, com a mesma data que o Rust escreve. */
function alternar(view: EditorView, pos: number) {
  const l = view.state.doc.lineAt(pos)
  const m = l.text.match(/^(\s*[-*+] \[)(.)(\].*)$/)
  if (!m) return false
  const resto = m[3].replace(FEITA, '')
  const novo = m[2] === ' ' ? `${m[1]}x${resto} ✅ ${diaISO(new Date())}` : `${m[1]} ${resto}`
  view.dispatch({ changes: { from: l.from, to: l.to, insert: novo } })
  return true
}

const ESCONDE = new Set(['HeaderMark', 'EmphasisMark', 'StrikethroughMark'])
const some = Decoration.replace({})

function decorar(view: EditorView): { deco: DecorationSet; atomos: DecorationSet } {
  const { state } = view
  const doc = state.doc
  const ativas = new Set<number>()
  if (view.hasFocus && !state.readOnly)
    for (const r of state.selection.ranges)
      for (let n = doc.lineAt(r.from).number; n <= doc.lineAt(r.to).number; n++) ativas.add(n)
  const ativa = (pos: number) => ativas.has(doc.lineAt(pos).number)
  const d: Range<Decoration>[] = []
  const atomos: Range<Decoration>[] = []

  for (const { from, to } of view.visibleRanges) {
    const tomados: [number, number][] = []
    const codigo: [number, number][] = []
    syntaxTree(state).iterate({
      from,
      to,
      enter: (n) => {
        if (n.name === 'FencedCode' || n.name === 'InlineCode') codigo.push([n.from, n.to])
      },
    })
    const emCodigo = (p: number) => codigo.some(([a, b]) => p >= a && p < b)

    for (let pos = from; pos <= to; ) {
      const l = doc.lineAt(pos)
      const url = l.text.trim()
      const soLink = LINK.test(url) && !emCodigo(l.from)
      const p = soLink && cartoes.get(url)
      if (p) {
        const w = Decoration.replace({ widget: new CartaoLink(url, p) }).range(l.from, l.to)
        d.push(w)
        atomos.push(w)
        tomados.push([l.from, l.to])
        const { from: x, to: y } = state.selection.main
        if (x <= l.from && y >= l.to) d.push(Decoration.line({ class: 'cm-marcada' }).range(l.from))
        pos = l.to + 1
        continue
      }
      if (soLink && (buscando.has(url) || vistos.has(url)))
        d.push(Decoration.widget({ widget: new PedirPrevia(url, buscando.has(url)), side: 1 }).range(l.to))
      for (const m of l.text.matchAll(/(!?)\[\[([^\]]+)\]\]|https?:\/\/[^\s)>\]]+/g)) {
        const a = l.from + m.index
        const b = a + m[0].length
        if (emCodigo(a)) continue
        if (m[1]) {
          const w = Decoration.replace({ widget: new Anexo(m[2]) }).range(a, b)
          d.push(w)
          atomos.push(w)
          tomados.push([a, b])
          const { from: x, to: y } = state.selection.main
          if (x <= a && y >= b) d.push(Decoration.line({ class: 'cm-marcada' }).range(l.from))
        } else if (m[2]) {
          tomados.push([a, b])
          if (!ativa(a)) d.push(some.range(a, a + 2), some.range(b - 2, b))
          d.push(Decoration.mark({ class: 'cm-elo', attributes: { 'data-jogo': m[2] } }).range(a + 2, b - 2))
        } else {
          d.push(Decoration.mark({ class: 'cm-elo', attributes: { 'data-url': m[0] } }).range(a, b))
        }
      }
      pos = l.to + 1
    }
    const tomado = (p: number) => tomados.some(([a, b]) => p >= a && p < b)

    syntaxTree(state).iterate({
      from,
      to,
      enter: (n) => {
        const linha = doc.lineAt(n.from)
        if (/^ATXHeading[1-6]$/.test(n.name)) {
          d.push(Decoration.line({ class: `cm-h cm-h${n.name.slice(-1)}` }).range(linha.from))
        } else if (n.name === 'Blockquote' || n.name === 'FencedCode') {
          const classe = n.name === 'Blockquote' ? 'cm-citacao' : 'cm-codigo'
          for (let i = linha.number; i <= doc.lineAt(n.to).number; i++)
            d.push(Decoration.line({ class: classe }).range(doc.line(i).from))
        } else if (n.name === 'Link') {
          const url = n.node.getChild('URL')
          if (!url || tomado(n.from)) return false
          const [abre, fecha] = n.node.getChildren('LinkMark')
          if (!abre || !fecha || linha.to < n.to) return
          d.push(
            Decoration.mark({
              class: 'cm-elo',
              attributes: { 'data-url': doc.sliceString(url.from, url.to) },
            }).range(abre.to, Math.max(fecha.from, abre.to + 1)),
          )
          if (!ativa(n.from)) d.push(some.range(abre.from, abre.to), some.range(fecha.from, n.to))
          return false
        } else if (n.name === 'TaskMarker') {
          const feita = doc.sliceString(n.from + 1, n.from + 2) !== ' '
          const caixa = Decoration.replace({ widget: new Caixa(feita) }).range(n.from, n.to)
          d.push(caixa)
          atomos.push(caixa)
          if (feita) {
            d.push(Decoration.line({ class: 'cm-feita' }).range(linha.from))
            const m = linha.text.match(FEITA)
            if (m && !ativa(n.from)) {
              const a = linha.from + m.index!
              const w = m[1] ? new Texto(tx('feito {dia}', { dia: dataCurta(m[1]) }), 'cm-quando') : undefined
              d.push(Decoration.replace({ widget: w }).range(a, linha.to))
            }
          }
        } else if (n.name === 'ListMark' && n.node.parent?.parent?.name === 'BulletList') {
          if (/^\s*[-*+] \[.\]/.test(linha.text))
            d.push(some.range(n.from, Math.min(n.to + 1, linha.to)))
          else if (!ativa(n.from))
            d.push(Decoration.replace({ widget: new Texto('•', 'cm-ponto') }).range(n.from, n.to))
        } else if (
          !ativa(n.from) && !tomado(n.from) &&
          (ESCONDE.has(n.name) || n.name === 'QuoteMark' ||
            (n.name === 'CodeMark' && n.node.parent?.name === 'InlineCode'))
        ) {
          const espaco = /HeaderMark|QuoteMark/.test(n.name) && doc.sliceString(n.to, n.to + 1) === ' '
          if (n.to > n.from) d.push(some.range(n.from, n.to + (espaco ? 1 : 0)))
        }
      },
    })
  }
  return { deco: Decoration.set(d, true), atomos: Decoration.set(atomos, true) }
}

const aoVivo = ViewPlugin.fromClass(
  class {
    deco: DecorationSet
    atomos: DecorationSet
    constructor(v: EditorView) {
      ;({ deco: this.deco, atomos: this.atomos } = decorar(v))
    }
    update(u: ViewUpdate) {
      if (
        u.transactions.some((t) => t.effects.some((e) => e.is(redesenhar))) ||
        u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged ||
        syntaxTree(u.startState) !== syntaxTree(u.state)
      )
        ({ deco: this.deco, atomos: this.atomos } = decorar(u.view))
    }
  },
  {
    decorations: (p) => p.deco,
    provide: (p) => EditorView.atomicRanges.of((v) => v.plugin(p)?.atomos ?? Decoration.none),
  },
)

const cores = HighlightStyle.define([
  { tag: t.strong, fontWeight: '600', color: 'var(--texto)' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: t.monospace, fontFamily: 'ui-monospace, Consolas, monospace', fontSize: '0.88em' },
  { tag: [t.processingInstruction, t.meta], color: 'var(--apagado)' },
])

function completarJogo(c: CompletionContext) {
  const m = c.matchBefore(/(?<!!)\[\[[^\]]*/)
  if (!m) return null
  return {
    from: m.from + 2,
    options: (app.bib?.jogos ?? []).map((j) => ({
      label: j.nome.replace(/[[\]]/g, ''),
      apply: (v: EditorView, op: { label: string }, de: number, ate: number) => {
        const fecha = v.state.sliceDoc(ate, ate + 2) === ']]' ? 2 : 0
        const insert = `${op.label}]]`
        v.dispatch({
          changes: { from: de, to: ate + fecha, insert },
          selection: { anchor: de + insert.length },
        })
      },
    })),
    validFor: /^[^\]]*$/,
  }
}

function envolver(marca: string) {
  return (v: EditorView) => {
    const { from, to } = v.state.selection.main
    v.dispatch({
      changes: [{ from, insert: marca }, { from: to, insert: marca }],
      selection: { anchor: from + marca.length, head: to + marca.length },
    })
    return true
  }
}

const salvando = new WeakMap<EditorView, Set<Promise<void>>>()
/** Resolve quando não há foto a caminho; falha se alguma não pôde ser salva. */
export async function prontos(v: EditorView) {
  await Promise.all(salvando.get(v) ?? [])
}

/** Guarda os arquivos e os põe, em ordem, onde o cursor estava quando a pessoa pediu. */
export function anexarArquivos(v: EditorView, arquivos: Iterable<File>, pos?: number) {
  const fs = [...arquivos]
  if (!fs.length) return
  const lugar = reservar(v, fs.length > 1 ? tx('Guardando as fotos') : tx('Guardando a foto'), pos)
  if (pos !== undefined) v.dispatch({ selection: { anchor: pos } })
  v.focus()
  const todos = salvando.get(v) ?? new Set()
  salvando.set(v, todos)
  const p = (async () => {
    try {
      for (const f of fs) ocupar(v, lugar, await api.salvarAnexo(f, f.name), true)
    } finally {
      soltar(v, lugar)
    }
  })()
  todos.add(p)
  void tentar(() => p).then(() => todos.delete(p))
}

export function inserirChecklist(v: EditorView) {
  const l = v.state.doc.lineAt(v.state.selection.main.head)
  if (/^\s*[-*+] \[.\]/.test(l.text)) return v.focus()
  if (ehAnexo(l.text)) {
    v.dispatch({ changes: { from: l.to, insert: '\n- [ ] ' }, selection: { anchor: l.to + 7 } })
    return v.focus()
  }
  const recuo = l.text.match(/^\s*(?:[-*+] )?/)![0].length
  v.dispatch({
    changes: { from: l.from, to: l.from + recuo, insert: '- [ ] ' },
    selection: { anchor: l.to - recuo + 6 },
  })
  v.focus()
}

/** Se o link ficou numa linha só dele. No meio de uma frase, continua sendo link. */
function sozinho(v: EditorView, url: string) {
  for (const l of v.state.doc.iterLines()) if (l.trim() === url) return true
  return false
}

export function criarEditor(alvo: HTMLElement, texto: string, dica: string, mudou: (t: string) => void, op: Opcoes) {
  const { guardar } = op
  // Fora do rastreio do Svelte: as fotos leem o diário, e recarregá-lo não pode recriar o editor por cima do que foi escrito.
  return untrack(() => new EditorView({
    parent: alvo,
    state: EditorState.create({
      doc: texto,
      // Foto ou áudio pedidos antes de clicar no texto entram no fim.
      selection: { anchor: texto.length },
      extensions: [
        history(),
        opcoes.of(op),
        EditorView.scrollMargins.of(() => ({ bottom: op.rodape ?? 0 })),
        folha,
        guardar ? Prec.highest(keymap.of([{ key: 'Mod-Enter', run: () => (guardar(), true) }])) : [],
        drawSelection(),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ spellcheck: 'true', lang: LOCAL, 'aria-label': op.rotulo ?? dica }),
        placeholder(dica),
        markdown({ base: markdownLanguage }),
        syntaxHighlighting(cores),
        aoVivo,
        previas,
        autocompletion({ override: [completarJogo], icons: false }),
        keymap.of([
          { key: 'Mod-b', run: envolver('**') },
          { key: 'Mod-i', run: envolver('*') },
          { key: 'Mod-Enter', run: (v) => alternar(v, v.state.selection.main.head) },
          ...(guardar ? [] : [indentWithTab]),
          ...defaultKeymap,
          ...historyKeymap,
        ]),
        EditorView.updateListener.of((u) => u.docChanged && mudou(u.state.doc.toString())),
        EditorView.domEventHandlers({
          paste(e, v) {
            const fs = [...(e.clipboardData?.files ?? [])]
            // Do Word e do Excel vêm o texto e um retrato dele: vale o texto.
            const texto = e.clipboardData?.getData('text/plain')
            // Os sites são acessados só aqui, na hora de colar, e poucos por vez.
            const links = (texto ?? '').split(/\r?\n/).map((l) => l.trim()).filter((l) => LINK.test(l))
            if (links.length) setTimeout(() => {
              for (const u of new Set(links.slice(0, 5))) if (sozinho(v, u)) void buscarPrevia(u).catch(() => {})
            })
            if (texto && colarBlocos(v, texto)) return e.preventDefault(), true
            if (!fs.length || texto) return false
            e.preventDefault()
            anexarArquivos(v, fs)
            return true
          },
          drop(e, v) {
            const fs = [...(e.dataTransfer?.files ?? [])]
            if (!fs.length) return false
            e.preventDefault()
            const pos = v.posAtCoords({ x: e.clientX, y: e.clientY }) ?? v.state.doc.length
            anexarArquivos(v, fs, pos)
            return true
          },
          mousedown(e) {
            const el = (e.target as HTMLElement).closest<HTMLElement>('.cm-elo')
            if (!el || e.button !== 0) return false
            e.preventDefault()
            if (el.dataset.url) abrir(el.dataset.url)
            else if (el.dataset.jogo && !guardar) void abrirJogoPorNome(el.dataset.jogo)
            return true
          },
        }),
      ],
    }),
  }))
}
