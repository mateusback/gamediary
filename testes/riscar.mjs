// Riscar uma foto do diário: desenhar, desfazer, guardar e voltar ao original.
//   node testes/riscar.mjs <gamediary.exe> [pasta das telas]
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const [exe, telas] = process.argv.slice(2)
const base = mkdtempSync(join(tmpdir(), 'gamediary-riscar-'))
const cofre = join(base, 'diario')
const dir = join(cofre, 'Jogos', 'Celeste')
for (const d of [join(dir, 'Diário'), join(cofre, 'Anexos'), join(base, 'cfg'), join(base, 'steam'), join(base, 'modelos')]) mkdirSync(d, { recursive: true })
if (telas) mkdirSync(telas, { recursive: true })
writeFileSync(join(base, 'cfg', 'pasta.txt'), cofre)
writeFileSync(join(dir, 'Jogo.md'), '---\nnome: Celeste\nstatus: jogando\n---\n\n')
writeFileSync(join(cofre, 'Foco.md'), '---\njogo: Celeste\ndesde: 2020-01-01T10:00\nmeta: 9\n---\n\n')

const porta = 9100 + Math.floor(Math.random() * 90)
const proc = spawn(exe, {
  env: {
    ...process.env, GAMEDIARY_CONFIG: join(base, 'cfg'), GAMEDIARY_STEAM: join(base, 'steam'), GAMEDIARY_MODELOS: join(base, 'modelos'),
    WEBVIEW2_USER_DATA_FOLDER: join(base, 'wv'),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${porta} --lang=pt-BR --use-fake-device-for-media-stream --use-fake-ui-for-media-stream`,
  },
  stdio: 'inherit',
})
const limite = setTimeout(() => (console.error('passou de 75 s'), proc.kill(), process.exit(1)), 75_000)
let nav
for (let i = 0; !nav; i++) {
  try { nav = await chromium.connectOverCDP(`http://127.0.0.1:${porta}`) } catch (e) {
    if (i > 60) throw e
    await new Promise((r) => setTimeout(r, 300))
  }
}
const p = nav.contexts()[0].pages()[0]
p.setDefaultTimeout(8000)
const erros = []
p.on('pageerror', (e) => erros.push(e.message))
p.on('console', (m) => m.type() === 'error' && erros.push(m.text()))
const foto = async (n) => telas && (await p.waitForTimeout(300), await p.screenshot({ path: join(telas, `${n}.png`) }))
const passo = (n) => console.log('ok', n)
const botao = (n, o = {}) => p.getByRole('button', { name: n, ...o })
const pasta = join(dir, 'Diário')
const nota = join(pasta, '2026-01-02 1000.md')
const anexos = () => readdirSync(join(cofre, 'Anexos')).filter((f) => !f.endsWith('.tmp'))
const ate = async (f) => {
  for (let i = 0; i < 80; i++) {
    if (await f()) return
    await p.waitForTimeout(100)
  }
  throw new Error(`não aconteceu: ${f}`)
}
const refs = () => [...readFileSync(nota, 'utf8').matchAll(/!\[\[([^\]]+)\]\]/g)].map((m) => m[1])
const caixa = (n) => p.locator('.folha .cm-anexo').nth(n)
const abrir = async (n) => {
  await caixa(n).hover()
  await caixa(n).getByRole('button', { name: 'Riscar' }).click()
  await p.locator('canvas.riscos').waitFor()
}
/** Arrasta entre dois pontos, em frações da foto. */
const arrastar = async (...pontos) => {
  const b = await p.locator('canvas.riscos').boundingBox()
  const em = ([x, y]) => [b.x + b.width * x, b.y + b.height * y]
  await p.mouse.move(...em(pontos[0]))
  await p.mouse.down()
  for (const q of pontos.slice(1)) await p.mouse.move(...em(q), { steps: 8 })
  await p.mouse.up()
}
/** A cor num ponto da foto riscada, em frações. */
const cor = (x, y) => p.locator('canvas.riscos').evaluate((c, [x, y]) => [...c.getContext('2d').getImageData(Math.round(c.width * x), Math.round(c.height * y), 1, 1).data], [x, y])

try {
  await botao('Jogar', { exact: true }).waitFor()
  const b64 = await p.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 1920; c.height = 1080
    const x = c.getContext('2d')
    x.fillStyle = '#2f5d46'; x.fillRect(0, 0, 1920, 1080)
    return c.toDataURL('image/jpeg').split(',')[1]
  })
  const original = Buffer.from(b64, 'base64')
  writeFileSync(join(cofre, 'Anexos', 'Mapa.jpg'), original)
  writeFileSync(nota, '---\ntitulo: Mapa\ndata: 2026-01-02T10:00\nminutos: 0\n---\n\nPrimeiro\n![[Mapa.jpg]]\nSegundo\n![[Mapa.jpg|600]]\nFim\n')
  await p.reload()
  await p.locator('nav').getByRole('button', { name: 'Celeste', exact: true }).click()
  await botao(/Mapa/).first().click()
  await p.getByLabel('Título').waitFor()
  await ate(async () => (await p.locator('.folha .cm-anexo img').count()) === 2)

  await abrir(1)
  assert.ok(await botao('Salvar').isDisabled())
  await arrastar([0.3, 0.3], [0.5, 0.6])
  const [r, g, b, a] = await cor(0.4, 0.3)
  assert.ok(r > 240 && g < 80 && b < 80 && a === 255, `o círculo não saiu vermelho: ${[r, g, b, a]}`)
  assert.equal((await cor(0.4, 0.45))[3], 0)
  await p.getByRole('radio', { name: 'Seta' }).check({ force: true })
  await p.getByRole('radio', { name: 'Amarelo' }).check({ force: true })
  await arrastar([0.8, 0.8], [0.55, 0.62])
  await p.getByRole('radio', { name: 'Caneta' }).check({ force: true })
  await arrastar([0.1, 0.8], [0.2, 0.7], [0.3, 0.85])
  assert.ok((await cor(0.1, 0.8))[3] > 0)
  await foto('riscar-1')
  passo('círculo, seta e caneta')

  await p.keyboard.press('Control+z')
  await ate(async () => (await cor(0.1, 0.8))[3] === 0)
  assert.equal((await cor(0.4, 0.3))[3], 255)
  // Um clique com o círculo não deixa nada, e os atalhos do app não trocam a página por baixo.
  await p.getByRole('radio', { name: 'Círculo' }).check({ force: true })
  await arrastar([0.9, 0.1])
  assert.equal((await cor(0.9, 0.1))[3], 0)
  await p.keyboard.press('Control+n')
  await p.keyboard.press('Escape')
  await p.getByText('Jogar fora os riscos?').waitFor()
  await botao('Continuar riscando').click()
  assert.equal((await cor(0.4, 0.3))[3], 255)
  passo('desfazer, e Esc pergunta antes de perder os riscos')

  await botao('Salvar').click()
  await p.locator('canvas.riscos').waitFor({ state: 'detached' })
  await ate(() => refs()[1] !== 'Mapa.jpg|600')
  const [um, dois] = refs()
  assert.equal(um, 'Mapa.jpg')
  assert.match(dois, /^Foto [^|]+\.jpg\|600$/)
  assert.deepEqual(readFileSync(join(cofre, 'Anexos', 'Mapa.jpg')), original)
  assert.equal(anexos().length, 2)
  const nova = readFileSync(join(cofre, 'Anexos', dois.split('|')[0])).toString('base64')
  const [w, h, verm, fundo] = await p.evaluate(async (b64) => {
    const i = new Image()
    i.src = `data:image/jpeg;base64,${b64}`
    await i.decode()
    const c = document.createElement('canvas')
    c.width = i.width; c.height = i.height
    const x = c.getContext('2d')
    x.drawImage(i, 0, 0)
    const em = (a, b) => [...x.getImageData(Math.round(a * i.width), Math.round(b * i.height), 1, 1).data]
    return [i.width, i.height, em(0.4, 0.3), em(0.4, 0.45)]
  }, nova)
  assert.deepEqual([w, h], [1920, 1080])
  assert.ok(verm[0] > 200 && verm[1] < 110, `${verm}`)
  assert.ok(Math.abs(fundo[0] - 0x2f) < 8 && Math.abs(fundo[1] - 0x5d) < 8, `${fundo}`)
  await foto('riscar-2')
  passo('a riscada entra só naquele lugar, do mesmo tamanho, e o original não muda')

  await p.waitForTimeout(300)
  await p.keyboard.press('Control+z')
  await ate(() => refs()[1] === 'Mapa.jpg|600')
  passo('Ctrl Z na nota volta ao original')

  await abrir(0)
  await p.keyboard.press('Escape')
  await p.locator('canvas.riscos').waitFor({ state: 'detached' })
  await abrir(0)
  await arrastar([0.3, 0.3], [0.5, 0.6])
  await botao('Cancelar').click()
  await botao('Jogar fora', { exact: true }).click()
  await p.locator('canvas.riscos').waitFor({ state: 'detached' })
  assert.deepEqual(refs(), ['Mapa.jpg', 'Mapa.jpg|600'])
  assert.equal(anexos().length, 2)
  passo('desistir não muda nada')

  assert.deepEqual(erros, [])
  passo('nenhum erro no console')
} catch (e) {
  await foto('falha').catch(() => {})
  console.error('erros na página:', erros)
  throw e
} finally {
  clearTimeout(limite)
  await nav.close().catch(() => {})
  proc.kill()
}
process.exit(0)
