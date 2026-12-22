// A nota como folha: cada linha é um bloco, e foto, áudio e cartão de link têm sempre a linha só para eles.
import { isolateHistory } from '@codemirror/commands'
import {
  type EditorState, type Extension, EditorState as Estado, Prec, StateEffect, StateField, type Text, type TransactionSpec,
} from '@codemirror/state'
import { Decoration, EditorView, keymap, ViewPlugin, WidgetType } from '@codemirror/view'
import type { Previa } from './api'
import { tx } from './idioma.ts'

const ANEXO = /^\s*!\[\[[^\]]+\]\]\s*$/
export const LINK = /^\s*https?:\/\/[^\s<>]+\s*$/
/** Links que têm prévia. Sozinhos na linha, viram cartão; no arquivo continuam sendo só o link. */
export const cartoes = new Map<string, Previa>()
export const ehAnexo = (linha: string) => ANEXO.test(linha) || cartoes.has(linha.trim())
const ITEM = /^(\s*)(?:[-*+]|\d+[.)])\s/
const ESTRUTURA = /^\s*(?:#{1,6}\s|>|[-*+]\s|\d+[.)]\s)/
const so = isolateHistory.of('full')

export interface Bloco { de: number; ate: number }

/** Uma linha por bloco; item de lista leva os subitens, e código vai inteiro. */
export function blocos(doc: Text): Bloco[] {
  const l: Bloco[] = []
  for (let n = 1; n <= doc.lines; n++) {
    const linha = doc.line(n)
    if (!linha.text.trim()) continue
    let fim = n
    const cerca = linha.text.match(/^\s*(`{3,}|~{3,})/)?.[1]
    const item = linha.text.match(ITEM)
    if (cerca) {
      do fim++
      while (fim < doc.lines && !doc.line(fim).text.trim().startsWith(cerca))
      fim = Math.min(fim, doc.lines)
    } else if (item)
      while (fim < doc.lines) {
        const t = doc.line(fim + 1).text
        if (!t.trim() || t.match(/^\s*/)![0].length <= item[1].length) break
        fim++
      }
    l.push({ de: linha.from, ate: doc.line(fim).to })
    n = fim
  }
  return l
}
export const blocoEm = (doc: Text, pos: number) => blocos(doc).findIndex((b) => pos >= b.de && pos <= b.ate)

/** Troca blocos de lugar. As linhas em branco entre eles ficam onde estão, então nada se funde. */
export function moverBloco(state: EditorState, i: number, j: number): TransactionSpec | null {
  const bs = blocos(state.doc)
  if (i === j || !bs[i] || !bs[j]) return null
  const ordem = bs.map((_, k) => k)
  ordem.splice(j, 0, ...ordem.splice(i, 1))
  const [a, b] = [Math.min(i, j), Math.max(i, j)]
  let insert = ''
  let novo = 0
  const lugares = state.field(reservas, false) ?? []
  const effects: StateEffect<unknown>[] = [EditorView.announce.of(tx('Posição {n} de {total}', { n: j + 1, total: bs.length }))]
  for (let k = a; k <= b; k++) {
    const o = bs[ordem[k]]
    const agora = bs[a].de + insert.length
    if (ordem[k] === i) novo = agora
    // O lugar de uma gravação em andamento vai junto com o bloco dele.
    for (const r of lugares) if (r.pos >= o.de && r.pos <= o.ate) effects.push(guardarLugar.of({ ...r, pos: agora + r.pos - o.de }))
    insert += state.sliceDoc(o.de, o.ate)
    if (k < b) {
      const vao = bs[a].de + insert.length
      for (const r of lugares) if (r.pos > bs[k].ate && r.pos < bs[k + 1].de) effects.push(guardarLugar.of({ ...r, pos: vao + r.pos - bs[k].ate }))
      insert += state.sliceDoc(bs[k].ate, bs[k + 1].de)
    }
  }
  const { anchor, head, from, to } = state.selection.main
  const dentro = from >= bs[i].de && to <= bs[i].ate
  const inteiro = ehAnexo(state.sliceDoc(bs[i].de, bs[i].ate)) ? novo + bs[i].ate - bs[i].de : novo
  return {
    changes: { from: bs[a].de, to: bs[b].ate, insert },
    selection: dentro ? { anchor: anchor - bs[i].de + novo, head: head - bs[i].de + novo } : { anchor: novo, head: inteiro },
    annotations: so,
    effects,
    scrollIntoView: true,
    userEvent: 'move',
  }
}
export function mover(v: EditorView, i: number, j: number) {
  const t = moverBloco(v.state, i, j)
  if (t) v.dispatch(t)
  return !!t
}

/** Onde um anexo entra quando pedido em `pos`, e onde o cursor fica depois. */
export function ondeEntra(doc: Text, pos: number, marca: string) {
  const l = doc.lineAt(Math.min(pos, doc.length))
  const em = (from: number, to: number, insert: string, cursor = from + insert.length) => ({ changes: { from, to, insert }, cursor })
  if (!l.text.trim()) return em(l.from, l.to, `${marca}\n`)
  const antes = l.text.slice(0, pos - l.from)
  const depois = l.text.slice(pos - l.from)
  if (!antes.trim()) return em(l.from, l.from, `${marca}\n`)
  if (!depois.trim() || ESTRUTURA.test(l.text) || ehAnexo(l.text)) {
    const vaga = l.number < doc.lines && !doc.line(l.number + 1).text.trim()
    return vaga ? em(l.to, l.to, `\n${marca}`, l.to + marca.length + 2) : em(l.to, l.to, `\n${marca}\n`)
  }
  return em(l.from + antes.trimEnd().length, l.to - depois.trimStart().length, `\n${marca}\n`)
}

// ---------------------------------------------------------------- lugar guardado

interface Reserva { id: number; pos: number; rotulo: string }
const guardarLugar = StateEffect.define<Reserva>()
const soltarLugar = StateEffect.define<number>()
class Lugar extends WidgetType {
  rotulo: string
  constructor(rotulo: string) {
    super()
    this.rotulo = rotulo
  }
  eq(o: Lugar) { return o.rotulo === this.rotulo }
  toDOM() {
    const e = document.createElement('span')
    e.className = 'cm-lugar'
    e.textContent = this.rotulo
    return e
  }
}
/** Marca na tela, nunca no arquivo, o ponto onde a foto ou o áudio em andamento vai entrar. */
const reservas = StateField.define<Reserva[]>({
  create: () => [],
  update(l, tr) {
    if (tr.docChanged) l = l.map((r) => ({ ...r, pos: tr.changes.mapPos(r.pos, -1) }))
    for (const e of tr.effects) {
      if (e.is(guardarLugar)) l = [...l.filter((r) => r.id !== e.value.id), e.value]
      else if (e.is(soltarLugar)) l = l.filter((r) => r.id !== e.value)
    }
    return l
  },
  provide: (f) =>
    EditorView.decorations.from(f, (l) =>
      Decoration.set(l.map((r) => Decoration.widget({ widget: new Lugar(r.rotulo), side: -1 }).range(r.pos)), true)),
})
let proxima = 0
export function reservar(v: EditorView, rotulo: string, pos = v.state.selection.main.head) {
  const id = ++proxima
  v.dispatch({ effects: guardarLugar.of({ id, rotulo, pos: Math.min(pos, v.state.doc.length) }) })
  return id
}
export const soltar = (v: EditorView, id: number) => v.dispatch({ effects: soltarLugar.of(id) })

/** Põe o anexo no lugar guardado. Com `segue`, o lugar passa para depois dele. */
export function ocupar(v: EditorView, id: number, nome: string, segue = false) {
  const r = v.state.field(reservas).find((x) => x.id === id)
  const { main } = v.state.selection
  const pos = r?.pos ?? main.head
  const { changes, cursor } = ondeEntra(v.state.doc, pos, `![[${nome}]]`)
  v.dispatch({
    changes,
    // Quem já foi escrever em outro ponto não é puxado de volta.
    selection: main.empty && main.head === pos ? { anchor: cursor } : undefined,
    scrollIntoView: main.head === pos,
    annotations: so,
    effects: segue && r ? guardarLugar.of({ ...r, pos: cursor }) : soltarLugar.of(id),
  })
}

// -------------------------------------------------------------- escrever em volta

/** Digitar encostado na foto abre uma linha; com ela selecionada, escreve embaixo em vez de apagá-la. */
const linhaPropria = Estado.transactionFilter.of((tr) => {
  // No meio de um acento ou ditado, mexer no texto duplicaria a letra: `separar` arruma no fim.
  if (!tr.docChanged || !tr.isUserEvent('input') || tr.isUserEvent('input.type.compose')) return tr
  const trocas: { a: number; b: number; texto: string }[] = []
  tr.changes.iterChanges((a, b, _c, _d, t) => trocas.push({ a, b, texto: t.toString() }))
  if (trocas.length !== 1 || !trocas[0].texto) return tr
  const { a, b, texto } = trocas[0]
  const l = tr.startState.doc.lineAt(a)
  if (!ehAnexo(l.text) || b > l.to) return tr
  const por = (from: number, insert: string, anchor: number) => ({
    changes: { from, insert }, selection: { anchor }, scrollIntoView: true, userEvent: 'input.type',
  })
  const embaixo = texto.startsWith('\n') ? texto : `\n${texto}`
  if (a < b) return a <= l.from && b >= l.to ? por(l.to, embaixo, l.to + embaixo.length) : tr
  if (a === l.to && !texto.startsWith('\n')) return por(a, embaixo, a + embaixo.length)
  if (a === l.from && !texto.endsWith('\n')) return por(a, `${texto}\n`, a + texto.length)
  return tr
})

/** Editores no meio de um acento ou ditado junto de um anexo: o texto dele, e se estava marcado. */
const compondo = new WeakMap<EditorView, { anexo: string; marcado: boolean }>()
const separar = EditorView.domEventHandlers({
  compositionstart(_, v) {
    const { from, to, head } = v.state.selection.main
    const l = v.state.doc.lineAt(head)
    if (ehAnexo(l.text)) compondo.set(v, { anexo: l.text.trim(), marcado: from <= l.from && to >= l.to })
  },
  compositionend(_, v) {
    const c = compondo.get(v)
    if (!c) return
    compondo.delete(v)
    // Mudar algo antes do fim cancelaria a composição.
    setTimeout(() => {
      if (!v.dom.isConnected) return
      const { head } = v.state.selection.main
      const l = v.state.doc.lineAt(head)
      const i = l.text.indexOf(c.anexo)
      if (i < 0) {
        if (!c.marcado) return
        // A letra entrou no lugar da foto marcada: a foto volta, acima dela.
        const insert = `${c.anexo}\n`
        return v.dispatch({ changes: { from: l.from, insert }, selection: { anchor: head + insert.length } })
      }
      const antes = l.text.slice(0, i).trim()
      const fim = i + c.anexo.length
      if (!antes && !l.text.slice(fim).trim()) return
      v.dispatch({ changes: { from: l.from + (antes ? i : fim), insert: '\n' }, selection: { anchor: antes ? head : head + 1 } })
    }, 30)
  },
})

/** Texto colado que traz foto ou áudio: cada um continua na linha dele. Um link sozinho, só se a linha estiver vazia. */
export function colarBlocos(v: EditorView, texto: string) {
  const t = texto.replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '')
  const { from, to, empty } = v.state.selection.main
  const l = v.state.doc.lineAt(from)
  const link = LINK.test(t) && empty && !l.text.trim()
  if (!link && !t.split('\n').some((x) => ANEXO.test(x))) return false
  if (!empty && !(from === l.from && to === l.to && ehAnexo(l.text))) v.dispatch(v.state.replaceSelection(''))
  const { changes, cursor } = ondeEntra(v.state.doc, v.state.selection.main.head, t)
  v.dispatch({ changes, selection: { anchor: cursor }, scrollIntoView: true, userEvent: 'paste' })
  return true
}

/** Leva o cursor para escrever acima ou abaixo da linha `pos`, abrindo espaço só se preciso. */
export function escreverPerto(v: EditorView, pos: number, acima: boolean) {
  const { doc } = v.state
  const l = doc.lineAt(pos)
  const n = l.number + (acima ? -1 : 1)
  const vizinha = n >= 1 && n <= doc.lines ? doc.line(n) : null
  if (vizinha && !ehAnexo(vizinha.text))
    v.dispatch({ selection: { anchor: acima ? vizinha.to : vizinha.from }, scrollIntoView: true })
  else
    v.dispatch({
      changes: { from: acima ? l.from : l.to, insert: '\n' }, selection: { anchor: acima ? l.from : l.to + 1 }, scrollIntoView: true,
    })
  v.focus()
}

export function selecionar(v: EditorView, pos: number) {
  const l = v.state.doc.lineAt(pos)
  v.dispatch({ selection: { anchor: l.from, head: l.to } })
  v.focus()
}
export function tirarLinha(v: EditorView, pos: number) {
  const { doc } = v.state
  const l = doc.lineAt(pos)
  const from = l.to === doc.length ? Math.max(0, l.from - 1) : l.from
  const to = Math.min(doc.length, l.to + 1)
  v.dispatch({ changes: { from, to }, selection: { anchor: from }, annotations: so, userEvent: 'delete' })
  v.focus()
}

/** Troca o arquivo de uma foto sem mexer no resto da marca. Se ela aparece mais de uma vez, vale a mais perto de `pos`. */
export function trocarAnexo(v: EditorView, velho: string, novo: string, pos: number) {
  const achados = [...v.state.doc.toString().matchAll(/!\[\[([^\]|]+)(?=[\]|])/g)].filter((m) => m[1].trim() === velho)
  const m = achados.sort((a, b) => Math.abs(a.index - pos) - Math.abs(b.index - pos))[0]
  if (!m) return false
  const from = m.index + 3
  v.dispatch({ changes: { from, to: from + m[1].length, insert: novo }, annotations: so })
  return true
}

/** Apagar junto da foto primeiro a seleciona; só a segunda vez tira. */
const apagar = (tras: boolean) => (v: EditorView) => {
  const { doc, selection } = v.state
  const { from, to, empty } = selection.main
  const l = doc.lineAt(from)
  if (!empty) {
    if (!ehAnexo(l.text) || from !== l.from || to !== l.to) return false
    tirarLinha(v, from)
    return true
  }
  const nela = ehAnexo(l.text)
  if (nela && from === (tras ? l.to : l.from)) return selecionar(v, from), true
  if (from !== (tras ? l.from : l.to)) return false
  const n = l.number + (tras ? -1 : 1)
  if (n < 1 || n > doc.lines) return false
  const vizinha = doc.line(n)
  if (ehAnexo(vizinha.text)) return selecionar(v, vizinha.from), true
  if (!nela || !vizinha.text) return false
  v.dispatch({ selection: { anchor: tras ? vizinha.to : vizinha.from } })
  return true
}

const andar = (n: number) => (v: EditorView) => {
  const { doc, selection } = v.state
  const bs = blocos(doc)
  const i = bs.findIndex((b) => selection.main.head >= b.de && selection.main.head <= b.ate)
  // Num subitem ou em várias linhas vale o atalho comum, que move só o selecionado.
  if (i < 0 || doc.lineAt(selection.main.head).from !== bs[i].de || selection.main.to > bs[i].ate || selection.main.from < bs[i].de) return false
  mover(v, i, i + n)
  return true
}

// ------------------------------------------------------------------------- alça

const ALCA = '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><circle cx="6" cy="4" r="1.2"/><circle cx="10" cy="4" r="1.2"/><circle cx="6" cy="8" r="1.2"/><circle cx="10" cy="8" r="1.2"/><circle cx="6" cy="12" r="1.2"/><circle cx="10" cy="12" r="1.2"/></svg>'

class Alca {
  v: EditorView
  botao = document.createElement('div')
  destino = document.createElement('div')
  bloco = -1
  largar: (() => void) | null = null
  constructor(v: EditorView) {
    this.v = v
    this.botao.className = 'cm-alca'
    this.botao.innerHTML = ALCA
    this.botao.title = tx('Arraste para mudar de lugar. No teclado, Alt com as setas')
    this.botao.setAttribute('aria-hidden', 'true')
    this.botao.onpointerdown = (e) => this.pegar(e, this.bloco)
    this.destino.className = 'cm-destino'
    v.dom.append(this.botao, this.destino)
    v.dom.addEventListener('mousemove', this.olhar)
    v.dom.addEventListener('mouseleave', this.sumir)
  }
  update(u: { docChanged: boolean }) {
    if (u.docChanged) {
      this.largar?.()
      this.sumir()
    }
  }
  destroy() {
    this.largar?.()
    this.v.dom.removeEventListener('mousemove', this.olhar)
    this.v.dom.removeEventListener('mouseleave', this.sumir)
    this.botao.remove()
    this.destino.remove()
  }
  /** Topo e base do bloco, na tela. */
  caixa(b: Bloco) {
    const t = this.v.documentTop
    return [this.v.lineBlockAt(b.de).top + t, this.v.lineBlockAt(b.ate).bottom + t]
  }
  sumir = () => { if (!this.largar) this.botao.classList.remove('visivel') }
  olhar = (e: MouseEvent) => {
    if (this.largar) return
    const bs = blocos(this.v.state.doc)
    this.bloco = bs.findIndex((b) => { const [a, z] = this.caixa(b); return e.clientY >= a && e.clientY < z })
    if (this.bloco < 0 || bs.length < 2) return this.sumir()
    this.botao.style.top = `${this.caixa(bs[this.bloco])[0] - this.v.dom.getBoundingClientRect().top}px`
    this.botao.classList.add('visivel')
  }
  /** Arrasta um bloco. Sem movimento é um clique, e só o seleciona. */
  pegar(e: PointerEvent, i: number) {
    const { v } = this
    const bs = blocos(v.state.doc)
    if (e.button !== 0 || !bs[i] || this.largar) return
    e.preventDefault()
    const rola = v.dom.closest('main')
    const y0 = e.clientY
    let y = y0
    let mexeu = false
    let para = i
    const mirar = () => {
      const meios = bs.map((b) => { const [a, z] = this.caixa(b); return (a + z) / 2 })
      const vao = meios.filter((m) => m < y).length
      para = vao > i ? vao - 1 : vao
      const linha = vao < bs.length ? this.caixa(bs[vao])[0] : this.caixa(bs[bs.length - 1])[1]
      this.destino.style.top = `${linha - v.dom.getBoundingClientRect().top - 1}px`
      this.destino.classList.toggle('visivel', para !== i)
    }
    const andou = (ev: PointerEvent) => {
      y = ev.clientY
      if (!mexeu && Math.abs(y - y0) < 6) return
      mexeu = true
      document.documentElement.classList.add('arrastando')
      mirar()
    }
    const borda = window.setInterval(() => {
      const r = rola?.getBoundingClientRect()
      if (!mexeu || !r) return
      const passo = y < r.top + 48 ? -16 : y > r.bottom - 48 ? 16 : 0
      if (passo) { rola!.scrollBy(0, passo); mirar() }
    }, 30)
    const fim = (vale: boolean) => {
      this.largar = null
      clearInterval(borda)
      window.removeEventListener('pointermove', andou)
      window.removeEventListener('pointerup', soltou)
      window.removeEventListener('pointercancel', desistir)
      window.removeEventListener('blur', desistir)
      window.removeEventListener('keydown', tecla, true)
      document.documentElement.classList.remove('arrastando')
      this.destino.classList.remove('visivel')
      if (!vale) return
      if (!mexeu) v.dispatch({ selection: { anchor: bs[i].de, head: bs[i].ate } })
      else mover(v, i, para)
      v.focus()
    }
    const soltou = () => fim(true)
    const desistir = () => fim(false)
    const tecla = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return
      ev.preventDefault()
      ev.stopPropagation()
      fim(false)
    }
    this.largar = desistir
    window.addEventListener('pointermove', andou)
    window.addEventListener('pointerup', soltou)
    window.addEventListener('pointercancel', desistir)
    window.addEventListener('blur', desistir)
    window.addEventListener('keydown', tecla, true)
  }
}
const alca = ViewPlugin.fromClass(Alca)
export const pegar = (v: EditorView, e: PointerEvent, pos: number) => v.plugin(alca)?.pegar(e, blocoEm(v.state.doc, pos))

export const folha: Extension = [
  reservas,
  linhaPropria,
  separar,
  alca,
  Prec.highest(keymap.of([
    { key: 'Backspace', run: apagar(true) },
    { key: 'Delete', run: apagar(false) },
    { key: 'Alt-ArrowUp', run: andar(-1) },
    { key: 'Alt-ArrowDown', run: andar(1) },
  ])),
]
