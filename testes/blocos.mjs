// Regras da folha, sem abrir o app: node testes/blocos.mjs
import assert from 'node:assert/strict'
import { EditorState, Text } from '@codemirror/state'

// O idioma da interface fica no navegador, que aqui não existe.
globalThis.localStorage = { getItem: () => 'pt' }
const { blocos, cartoes, colarBlocos, folha, moverBloco, ondeEntra } = await import('../src/lib/blocos.ts')

// `|` é o cursor.
const entra = (t) => {
  const pos = t.indexOf('|')
  const doc = Text.of(t.replace('|', '').split('\n'))
  const { changes, cursor } = ondeEntra(doc, pos, '![[a]]')
  const s = EditorState.create({ doc }).update({ changes }).state.doc.toString()
  return `${s.slice(0, cursor)}|${s.slice(cursor)}`
}
for (const [de, para] of [
  ['|', '![[a]]\n|'], ['|p1', '![[a]]\n|p1'], ['ab|cd', 'ab\n![[a]]\n|cd'], ['ab | cd', 'ab\n![[a]]\n|cd'], ['p1|', 'p1\n![[a]]\n|'],
  ['p1|\n\np2', 'p1\n![[a]]\n|\np2'], ['![[1]]|\nB', '![[1]]\n![[a]]\n|\nB'], ['|![[1]]', '![[a]]\n|![[1]]'], ['- [ ] co|isa', '- [ ] coisa\n![[a]]\n|'],
]) assert.equal(entra(de), para, de)

const doc = (t, selection) => EditorState.create({ doc: t, selection, extensions: [folha] })
const move = (t, i, j, sel) => {
  const s = doc(t, sel)
  const x = moverBloco(s, i, j)
  return x ? s.update(x).state : null
}
assert.equal(move('A\n![[1]]\nB', 1, 0).doc.toString(), '![[1]]\nA\nB')
assert.equal(move('A\n\nB\n\n\nC\n', 2, 0).doc.toString(), 'C\n\nA\n\n\nB\n')
assert.equal(move('- a\n  - b\n  - c\n- d', 0, 1).doc.toString(), '- d\n- a\n  - b\n  - c')
assert.equal(move('```\nx\n\ny\n```\nfim', 1, 0).doc.toString(), 'fim\n```\nx\n\ny\n```')
assert.equal(move('A', 0, -1), null)
const seg = move('A\n![[1]]\nBcd', 2, 1, { anchor: 11 })
assert.equal(seg.doc.toString(), 'A\nBcd\n![[1]]')
assert.equal(seg.selection.main.head, 4)
assert.equal(blocos(Text.of(['```', 'sem fim'])).length, 1)
assert.equal(blocos(Text.of(['```'])).length, 1)

// Digitar encostado na foto.
const digita = (t, de, ate, texto) => {
  const s = doc(t, { anchor: de, head: ate })
  const n = s.update({ changes: { from: de, to: ate, insert: texto }, selection: { anchor: de + texto.length }, userEvent: 'input.type' }).state
  return `${n.sliceDoc(0, n.selection.main.head)}|${n.sliceDoc(n.selection.main.head)}`
}
assert.equal(digita('![[1]]\n![[2]]', 6, 6, 'Y'), '![[1]]\nY|\n![[2]]')
assert.equal(digita('![[1]]', 0, 0, 'X'), 'X|\n![[1]]')
assert.equal(digita('![[1]]\nB', 0, 6, 'Z'), '![[1]]\nZ|\nB')
assert.equal(digita('![[1]]', 0, 6, '\n'), '![[1]]\n|')
assert.equal(digita('texto', 2, 2, 'X'), 'teX|xto')
// Link com cartão se comporta como foto; sem cartão, é texto.
const u = 'https://a.b/c'
assert.equal(digita(u, 13, 13, 'X'), `${u}X|`)
const cola = (t, pos) => {
  let state = doc(t, { anchor: pos })
  const v = { get state() { return state }, dispatch(x) { state = state.update(x).state } }
  return colarBlocos(v, u) && `${state.sliceDoc(0, state.selection.main.head)}|${state.sliceDoc(state.selection.main.head)}`
}
assert.equal(cola('', 0), `${u}\n|`)
assert.equal(cola('veja ', 5), false)
cartoes.set(u, {})
assert.equal(digita(u, 13, 13, 'X'), `${u}\nX|`)
assert.equal(digita(u, 0, 13, 'X'), `${u}\nX|`)
assert.equal(cola('veja ', 5), false)
assert.equal(digita(`veja ${u}`, 18, 18, 'X'), `veja ${u}X|`)
console.log('ok regras da folha')
