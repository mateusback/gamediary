import { autocompletion, type CompletionContext } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language'
import { EditorState, Facet, Prec, type Range } from '@codemirror/state'
import {
  Decoration, type DecorationSet, drawSelection, EditorView, keymap, placeholder, ViewPlugin,
  type ViewUpdate, WidgetType,
} from '@codemirror/view'
import { tags as t } from '@lezer/highlight'
import { untrack } from 'svelte'
import { openUrl } from '@tauri-apps/plugin-opener'
import { api } from './api'
import { criarTocador } from './audio'
import { ANEXO, blocoEm, colarBlocos, escreverPerto, folha, mover, ocupar, pegar, reservar, selecionar, soltar, tirarLinha } from './blocos'
import { abrirJogoPorNome, anexo, app, avisar, tentar } from './estado.svelte'
import { dataCurta, diaISO } from './formato'
import { falando, rotuloVoz, transcrever } from './voz'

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
    const oque = eAudio ? 'áudio' : 'foto'
    const onde = () => view.posAtDOM(caixa)
    const botoes = document.createElement('span')
    botoes.className = 'cm-botoes'
    // Mover e tirar têm teclas próprias; o Tab para só no que não tem.
    const botao = (texto: string, titulo: string, f: (b: HTMLButtonElement) => void) => {
      const x = document.createElement('button')
      x.type = 'button'
      x.className = 'cm-tirar'
      if (!eAudio || texto !== rotuloVoz()) x.tabIndex = -1
      if (texto.startsWith('<')) x.innerHTML = texto
      else x.textContent = texto
      x.title = titulo
      if (texto.startsWith('<')) x.setAttribute('aria-label', titulo)
      x.onclick = () => f(x)
      botoes.append(x)
      return x
    }
    if (eAudio) {
      const { el, parar } = criarTocador(anexo(this.nome))
      ;(caixa as HTMLElement & { parar?: () => void }).parar = parar
      caixa.append(el)
      const v = botao(rotuloVoz(), 'Escreve o que foi dito logo abaixo do áudio', () => {
        v.disabled = true
        void view.state.facet(opcoes).falar(this.nome).finally(() => {
          v.disabled = false
          v.textContent = rotuloVoz()
        })
      })
    } else {
      const img = document.createElement('img')
      img.alt = `Foto ${this.nome}`
      img.draggable = false
      const largura = Number(this.ref.split('|')[1]?.match(/^\s*(\d+)/)?.[1])
      if (largura) img.style.width = `${largura}px`
      img.onload = () => view.requestMeasure()
      img.onerror = () => {
        const aviso = document.createElement('span')
        aviso.textContent = `Imagem não encontrada: ${this.nome}`
        img.replaceWith(aviso)
        caixa.classList.add('cm-sumiu')
        view.requestMeasure()
      }
      // Um clique seleciona a foto; segurar e puxar muda de lugar.
      img.onpointerdown = (e) => pegar(view, e, onde())
      img.onmousedown = (e) => e.preventDefault()
      img.src = anexo(this.nome)
      caixa.append(img)
    }
    const andar = (n: number) => () => {
      const i = blocoEm(view.state.doc, onde())
      if (mover(view, i, i + n)) view.focus()
    }
    botao(SOBE, `Subir ${oque}`, andar(-1))
    botao(DESCE, `Descer ${oque}`, andar(1))
    botao('Tirar', `Tira ${eAudio ? 'o áudio' : 'a foto'} da nota. O arquivo continua na pasta Anexos`, () => {
      const de = onde()
      const linha = view.state.doc.lineAt(de)
      if (ANEXO.test(linha.text)) return tirarLinha(view, de)
      const m = linha.text.slice(de - linha.from).match(/^!\[\[[^\]]+\]\]/)
      if (m) view.dispatch({ changes: { from: de, to: de + m[0].length } })
      view.focus()
    })
    caixa.append(botoes)
    for (const acima of [true, false]) {
      const vao = document.createElement('span')
      vao.className = `cm-vao ${acima ? 'acima' : 'abaixo'}`
      vao.title = acima ? 'Escrever acima' : 'Escrever abaixo'
      vao.onclick = () => escreverPerto(view, onde(), acima)
      caixa.append(vao)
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

/** Põe o texto falado logo abaixo do áudio, onde quer que ele esteja agora. */
export function porFala(view: EditorView, nome: string, texto: string) {
  const { doc } = view.state
  for (let n = 1; n <= doc.lines; n++) {
    const l = doc.line(n)
    const i = l.text.indexOf(`![[${nome}`)
    if (i < 0) continue
    const fim = l.from + l.text.indexOf(']]', i) + 2
    return view.dispatch({ changes: { from: fim, insert: fim === l.to && n < doc.lines ? `\n${texto}` : `\n${texto}\n` } })
  }
  avisar('Esse áudio saiu da nota, então o texto dele não entrou')
}

/** Para as notas do jogo, que não têm página própria onde o texto possa chegar depois. */
export const falaNaNota = (view: () => EditorView, jogo: string) => (nome: string) =>
  tentar(async () => {
    if (falando.has(nome)) return
    const texto = await transcrever(nome, jogo)
    if (!texto) return avisar('Não ouvi nenhuma fala nesse áudio')
    if (view().dom.isConnected) porFala(view(), nome, texto)
    else avisar('O texto ficou pronto depois que a página fechou. Peça de novo no áudio')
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

const salvando = new WeakMap<EditorView, Set<Promise<void>>>()
/** Resolve quando não há foto a caminho; falha se alguma não pôde ser salva. */
export async function prontos(v: EditorView) {
  await Promise.all(salvando.get(v) ?? [])
}

/** Guarda os arquivos e os põe, em ordem, onde o cursor estava quando a pessoa pediu. */
export function anexarArquivos(v: EditorView, arquivos: Iterable<File>, pos?: number) {
  const fs = [...arquivos]
  if (!fs.length) return
  const lugar = reservar(v, fs.length > 1 ? 'Guardando as fotos' : 'Guardando a foto', pos)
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
  if (ANEXO.test(l.text)) {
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
        EditorView.contentAttributes.of({ spellcheck: 'true', lang: 'pt-BR', 'aria-label': op.rotulo ?? dica }),
        placeholder(dica),
        markdown({ base: markdownLanguage }),
        syntaxHighlighting(cores),
        aoVivo,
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
            if (el.dataset.url) void tentar(() => openUrl(el.dataset.url!))
            else if (el.dataset.jogo && !guardar) void abrirJogoPorNome(el.dataset.jogo)
            return true
          },
        }),
      ],
    }),
  }))
}
