import { autocompletion, type CompletionContext } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language'
import { EditorState, type Range } from '@codemirror/state'
import {
  Decoration, type DecorationSet, drawSelection, EditorView, keymap, placeholder, ViewPlugin,
  type ViewUpdate, WidgetType,
} from '@codemirror/view'
import { tags as t } from '@lezer/highlight'
import { openUrl } from '@tauri-apps/plugin-opener'
import { api } from './api'
import { criarTocador } from './audio'
import { abrirJogoPorNome, anexo, app, avisar, tentar } from './estado.svelte'
import { dataCurta, diaISO } from './formato'
import { rotuloVoz, transcrever } from './voz'

const AUDIO = /\.(webm|mp3|m4a|ogg|wav|flac|opus)$/i
const FEITA = /\s*✅\s*(\d{4}-\d{2}-\d{2})?\s*$/

class Anexo extends WidgetType {
  parar?: () => void
  constructor(readonly nome: string) {
    super()
  }
  eq(o: Anexo) {
    return o.nome === this.nome
  }
  toDOM(view: EditorView) {
    const caixa = document.createElement('span')
    caixa.className = 'cm-anexo'
    if (AUDIO.test(this.nome)) {
      const { el, parar } = criarTocador(anexo(this.nome))
      ;(caixa as HTMLElement & { parar?: () => void }).parar = parar
      caixa.append(el)
    } else {
      const img = document.createElement('img')
      img.alt = this.nome
      img.onload = () => view.requestMeasure()
      img.onerror = () => {
        caixa.textContent = `Imagem não encontrada: ${this.nome}`
        caixa.classList.add('cm-sumiu')
        view.requestMeasure()
      }
      img.src = anexo(this.nome)
      caixa.append(img)
    }
    const x = document.createElement('button')
    x.type = 'button'
    x.className = 'cm-tirar'
    x.textContent = 'Tirar'
    x.title = 'Tira da nota. O arquivo continua na pasta Anexos'
    const botoes = document.createElement('span')
    botoes.className = 'cm-botoes'
    x.onclick = () => {
      const de = view.posAtDOM(caixa)
      const linha = view.state.doc.lineAt(de)
      const m = linha.text.slice(de - linha.from).match(/^!\[\[[^\]]+\]\]/)
      if (m) view.dispatch({ changes: { from: de, to: de + m[0].length } })
      view.focus()
    }
    if (AUDIO.test(this.nome)) {
      const v = document.createElement('button')
      v.type = 'button'
      v.className = 'cm-tirar'
      v.textContent = rotuloVoz()
      v.onclick = () => {
        v.disabled = true
        void escreverFala(view, this.nome).finally(() => {
          v.disabled = false
          v.textContent = rotuloVoz()
        })
      }
      botoes.append(v)
    }
    botoes.append(x)
    caixa.append(botoes)
    return caixa
  }
  destroy(dom: HTMLElement) {
    ;(dom as HTMLElement & { parar?: () => void }).parar?.()
  }
  ignoreEvent() {
    return true
  }
}

/** Transcreve um áudio da nota e põe o texto logo abaixo dele. */
export async function escreverFala(view: EditorView, nome: string) {
  await tentar(async () => {
    const de = app.tela
    const jogo = 'jogo' in de ? de.jogo : ''
    const texto = await transcrever(nome, jogo)
    if (!texto) return avisar('Não ouvi nenhuma fala nesse áudio')
    if (!view.dom.isConnected) {
      const t = app.tela
      // Reaberta em outro editor, gravar por baixo dele seria desfeito.
      if (de.tipo !== 'sessao' || (t.tipo === 'sessao' && t.jogo === de.jogo && t.sessao === de.sessao))
        return avisar('O texto ficou pronto depois que a página fechou. Peça de novo no áudio')
      await api.juntarFala(de.jogo, de.sessao, nome, texto)
      return avisar('O que você falou já está na nota')
    }
    // A nota pode ter mudado enquanto isso: procura o áudio de novo.
    const doc = view.state.doc.toString()
    const marca = `![[${nome}]]`
    const i = doc.indexOf(marca)
    if (i < 0) return
    view.dispatch({ changes: { from: i + marca.length, insert: `\n${texto}\n` } })
  })
}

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
    c.setAttribute('aria-label', 'Feito')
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
      for (const m of l.text.matchAll(/(!?)\[\[([^\]]+)\]\]|https?:\/\/[^\s)>\]]+/g)) {
        const a = l.from + m.index
        const b = a + m[0].length
        if (emCodigo(a)) continue
        if (m[1]) {
          const w = Decoration.replace({ widget: new Anexo(m[2].split('|')[0].trim()) }).range(a, b)
          d.push(w)
          atomos.push(w)
          tomados.push([a, b])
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
              const w = m[1] ? new Texto(`feito ${dataCurta(m[1])}`, 'cm-quando') : undefined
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

/** Põe um anexo numa linha só dele e deixa o cursor na linha de baixo. */
export function inserirAnexo(v: EditorView, nome: string, pos = v.state.selection.main.head) {
  const l = v.state.doc.lineAt(Math.min(pos, v.state.doc.length))
  const insert = `${l.text.trim() ? '\n' : ''}![[${nome}]]\n`
  const de = l.text.trim() ? l.to : l.from
  v.dispatch({
    changes: { from: de, to: l.to, insert },
    selection: { anchor: de + insert.length },
    scrollIntoView: true,
  })
}

export async function anexarArquivos(v: EditorView, arquivos: Iterable<File>, pos?: number) {
  for (const f of arquivos)
    await tentar(async () => {
      const nome = await api.salvarAnexo(f, f.name)
      if (v.dom.isConnected) inserirAnexo(v, nome, pos)
    })
}

export function inserirChecklist(v: EditorView) {
  const l = v.state.doc.lineAt(v.state.selection.main.head)
  if (/^\s*[-*+] \[.\]/.test(l.text)) return v.focus()
  const recuo = l.text.match(/^\s*(?:[-*+] )?/)![0].length
  v.dispatch({
    changes: { from: l.from, to: l.from + recuo, insert: '- [ ] ' },
    selection: { anchor: l.to - recuo + 6 },
  })
  v.focus()
}

export function criarEditor(alvo: HTMLElement, texto: string, dica: string, mudou: (t: string) => void) {
  return new EditorView({
    parent: alvo,
    state: EditorState.create({
      doc: texto,
      extensions: [
        history(),
        drawSelection(),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ spellcheck: 'true', lang: 'pt-BR', 'aria-label': dica }),
        placeholder(dica),
        markdown({ base: markdownLanguage }),
        syntaxHighlighting(cores),
        aoVivo,
        autocompletion({ override: [completarJogo], icons: false }),
        keymap.of([
          { key: 'Mod-b', run: envolver('**') },
          { key: 'Mod-i', run: envolver('*') },
          { key: 'Mod-Enter', run: (v) => alternar(v, v.state.selection.main.head) },
          indentWithTab,
          ...defaultKeymap,
          ...historyKeymap,
        ]),
        EditorView.updateListener.of((u) => u.docChanged && mudou(u.state.doc.toString())),
        EditorView.domEventHandlers({
          paste(e, v) {
            const fs = [...(e.clipboardData?.files ?? [])]
            if (!fs.length) return false
            e.preventDefault()
            void anexarArquivos(v, fs)
            return true
          },
          drop(e, v) {
            const fs = [...(e.dataTransfer?.files ?? [])]
            if (!fs.length) return false
            e.preventDefault()
            const pos = v.posAtCoords({ x: e.clientX, y: e.clientY }) ?? v.state.doc.length
            void anexarArquivos(v, fs, pos)
            return true
          },
          mousedown(e) {
            const el = (e.target as HTMLElement).closest<HTMLElement>('.cm-elo')
            if (!el || e.button !== 0) return false
            e.preventDefault()
            if (el.dataset.url) void tentar(() => openUrl(el.dataset.url!))
            else if (el.dataset.jogo) void abrirJogoPorNome(el.dataset.jogo)
            return true
          },
        }),
      ],
    }),
  })
}
