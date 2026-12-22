// Links colados viram cartão. O site é de mentira, neste PC.
//   node testes/links.mjs <gamediary.exe> [pasta das telas]
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const [exe, telas] = process.argv.slice(2)
const base = mkdtempSync(join(tmpdir(), 'gamediary-links-'))
const cofre = join(base, 'diario')
const dir = join(cofre, 'Jogos', 'Celeste')
for (const d of [join(dir, 'Diário'), join(cofre, 'Anexos'), join(base, 'cfg'), join(base, 'steam'), join(base, 'modelos')]) mkdirSync(d, { recursive: true })
if (telas) mkdirSync(telas, { recursive: true })
writeFileSync(join(base, 'cfg', 'pasta.txt'), cofre)
writeFileSync(join(dir, 'Jogo.md'), '---\nnome: Celeste\nstatus: jogando\n---\n\n')
writeFileSync(join(cofre, 'Foco.md'), '---\njogo: Celeste\ndesde: 2020-01-01T10:00\nmeta: 9\n---\n\n')

const porta = 9000 + Math.floor(Math.random() * 90)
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
const cena = async (cor, w = 900, h = 420) =>
  Buffer.from(await p.evaluate(([cor, w, h]) => {
    const c = document.createElement('canvas')
    c.width = w; c.height = h
    const x = c.getContext('2d')
    x.fillStyle = cor; x.fillRect(0, 0, w, h)
    x.fillStyle = 'rgba(255,255,255,.35)'
    for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(i * 180 - 60, h); x.lineTo(i * 180 + 60, h * 0.35); x.lineTo(i * 180 + 180, h); x.fill() }
    return c.toDataURL('image/png').split(',')[1]
  }, [cor, w, h]), 'base64')
const ed = p.locator('.folha .cm-content')
const pasta = join(dir, 'Diário')
let atual = ''
const novaPagina = async () => {
  const antes = readdirSync(pasta)
  await p.locator('nav').getByRole('button', { name: 'Celeste', exact: true }).click()
  await botao('Escrever', { exact: true }).click()
  await p.getByLabel('Título').waitFor()
  atual = readdirSync(pasta).find((f) => !antes.includes(f))
  await ed.click()
}
const cru = () => readFileSync(join(pasta, atual), 'utf8').split('---\n').slice(2).join('---\n').replace(/^\n/, '').trimEnd()
const ate = async (esperado) => {
  for (let i = 0; i < 50 && cru() !== esperado; i++) await p.waitForTimeout(100)
  assert.equal(cru(), esperado)
}
const colar = (texto) => p.evaluate((texto) => {
  const dt = new DataTransfer()
  dt.setData('text/plain', texto)
  document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
}, texto)

await botao('Jogar', { exact: true }).waitFor()
const png = await cena('#3b5b7a')
const pedidos = []
let noAr = true
const site = createServer((q, r) => {
  pedidos.push(q.url)
  if (!noAr) return void r.writeHead(503).end()
  if (q.url === '/arte.png') return void r.writeHead(200, { 'content-type': 'image/png' }).end(png)
  if (q.url === '/vai') return void r.writeHead(302, { location: '/guia' }).end()
  if (q.url === '/lento') return void setTimeout(() => r.writeHead(200, { 'content-type': 'text/html' }).end('<title>Lento</title>'), 1500)
  if (q.url === '/nada') return void r.writeHead(200, { 'content-type': 'text/html' }).end('<p>oi')
  r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  r.end(`<html><head><title>x</title><meta property="og:title" content="Guia de ${q.url} &amp; &lt;b&gt;segredos&lt;/b&gt; do Hollow Knight, com um título comprido para ver onde corta">
    <meta property="og:site_name" content="Wiki"><meta property="og:image" content="/arte.png"></head></html>`)
})
await new Promise((ok) => site.listen(0, '127.0.0.1', ok))
const S = `http://127.0.0.1:${site.address().port}`
const cartao = p.locator('.folha .cartao-link')
const quantos = async (n) => {
  for (let i = 0; i < 50 && (await cartao.count()) !== n; i++) await p.waitForTimeout(100)
  assert.equal(await cartao.count(), n)
}

try {
  await botao('Jogar', { exact: true }).waitFor()
  await novaPagina()
  await p.keyboard.type('Antes')
  await p.keyboard.press('Enter')
  await colar(`${S}/guia`)
  await quantos(1)
  assert.match(await cartao.innerText(), /^Guia de \/guia & <b>segredos<\/b>[^]*Wiki$/)
  assert.ok(await cartao.locator('img').evaluate((i) => i.complete && i.naturalWidth === 480))
  await p.keyboard.type('Depois')
  await ate(`Antes\n${S}/guia\nDepois`)
  await foto('l1-cartao')
  passo('colado numa linha vazia vira cartão, e a nota guarda só o link')

  const n = pedidos.length
  await p.keyboard.type(` veja `)
  await colar(`${S}/frase`)
  await p.waitForTimeout(500)
  await ate(`Antes\n${S}/guia\nDepois veja ${S}/frase`)
  await quantos(1)
  assert.equal(pedidos.length, n)
  passo('no meio da frase continua link, e nem acessa o site')

  // Como foto: escrever encostado, mover, apagar em duas vezes, desfazer.
  await p.keyboard.press('Control+Home')
  await p.keyboard.press('ArrowDown')
  await p.keyboard.press('End')
  await p.keyboard.type('Z')
  await ate(`Antes\n${S}/guia\nZ\nDepois veja ${S}/frase`)
  await cartao.hover()
  await foto('l2-botoes')
  await botao('Subir link').click()
  await ate(`${S}/guia\nAntes\nZ\nDepois veja ${S}/frase`)
  const c = await cartao.boundingBox()
  const z = await p.locator('.folha .cm-line').nth(2).boundingBox()
  await p.mouse.move(c.x + 250, c.y + 30)
  await p.mouse.down()
  await p.mouse.move(c.x + 250, c.y + 60, { steps: 3 })
  await p.mouse.move(c.x + 250, z.y + z.height - 2, { steps: 6 })
  await p.mouse.up()
  await ate(`Antes\nZ\n${S}/guia\nDepois veja ${S}/frase`)
  await p.keyboard.press('Control+Home')
  await p.keyboard.press('ArrowDown')
  await p.keyboard.press('ArrowDown')
  await p.keyboard.press('ArrowDown')
  await p.keyboard.press('Home')
  await p.keyboard.press('Backspace')
  assert.equal(await p.locator('.cm-marcada .cartao-link').count(), 1)
  await p.keyboard.press('Backspace')
  await ate(`Antes\nZ\nDepois veja ${S}/frase`)
  await p.keyboard.press('Control+z')
  await quantos(1)
  passo('mover por botão e arraste, apagar em duas vezes e desfazer')

  // Fora do ar: o cartão guardado aparece mesmo assim, até depois de recarregar.
  noAr = false
  await p.waitForTimeout(900)
  const m = pedidos.length
  await p.reload()
  await botao('Jogar', { exact: true }).waitFor()
  const abrir = () => p.locator('main').getByText('Antes').first().click()
  await abrir()
  await quantos(1)
  assert.equal(pedidos.length, m)
  passo('reabre sem internet e sem acessar o site')

  await cartao.hover()
  await botao('Só o link').click()
  await quantos(0)
  await foto('l3-so-link')
  await botao('Mostrar prévia').click()
  await p.getByText(/Não consegui a prévia/).waitFor()
  await quantos(0)
  noAr = true
  await botao('Mostrar prévia').click()
  await quantos(1)
  await ate(`Antes\nZ\n${S}/guia\nDepois veja ${S}/frase`)
  passo('só o link, falha avisada e nova tentativa')

  await novaPagina()
  await colar(`${S}/lento`)
  await botao('Buscando prévia').waitFor()
  await p.keyboard.type('sigo escrevendo')
  await quantos(1)
  await p.keyboard.type(' aqui')
  await ate(`${S}/lento\nsigo escrevendo aqui`)
  await p.keyboard.press('Enter')
  await colar(`${S}/nada`)
  await botao('Mostrar prévia').waitFor()
  await colar(`dois\n${S}/vai\n${S}/arte.png`)
  await quantos(3)
  assert.match(await cartao.nth(2).innerText(), /^arte\.png\n+127\.0\.0\.1$/)
  await ate(`${S}/lento\nsigo escrevendo aqui\n${S}/nada\ndois\n${S}/vai\n${S}/arte.png`)
  passo('site lento não prende a escrita, sem prévia fica o link, redirecionamento e imagem direta')

  await p.locator('nav').getByRole('button', { name: 'Celeste', exact: true }).click()
  await p.locator('.notas .cm-content').click()
  await colar(`${S}/guia`)
  await p.locator('.notas .cartao-link').waitFor()
  assert.ok(await p.locator('main').evaluate((x) => x.scrollWidth <= x.clientWidth))
  await p.locator('.notas .cartao-link').hover()
  await foto('l4-notas')
  await p.locator('nav').getByRole('button', { name: 'Configurações' }).click()
  await p.getByText('Claro', { exact: true }).click()
  await p.locator('nav').getByRole('button', { name: 'Celeste', exact: true }).click()
  await foto('l5-tema')
  await botao('Já joguei').click()
  await p.locator('.folha .cm-content').click()
  await colar(`${S}/guia`)
  await quantos(1)
  await foto('l6-fim')
  passo('cabe nas anotações do jogo e no fim da sessão')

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
