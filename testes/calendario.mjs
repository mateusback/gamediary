// Calendário, ondas do áudio, dia da sessão e desfazer.
//   node testes/calendario.mjs <gamediary.exe> [pasta das telas] [pasta com capas .jpg]
import { spawn } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const [exe, telas, capas] = process.argv.slice(2)
const base = mkdtempSync(join(tmpdir(), 'gamediary-cal-'))
const cofre = join(base, 'diario')
const dirAnexos = join(cofre, 'Anexos')
mkdirSync(dirAnexos, { recursive: true })
mkdirSync(join(base, 'cfg'))
mkdirSync(join(base, 'steam'))
mkdirSync(join(base, 'modelos'))
if (telas) mkdirSync(telas, { recursive: true })
writeFileSync(join(base, 'cfg', 'pasta.txt'), cofre)
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkqGr4DwAD8gHkC2YzWQAAAABJRU5ErkJggg==', 'base64')
const fotos = capas ? readdirSync(capas).filter((f) => f.endsWith('.jpg')) : []
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const agora = new Date()
const ha = (n) => iso(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - n))
const mes = iso(agora).slice(0, 7)
// Dentro do mês atual, longe de hoje, para as contas não mudarem conforme o dia do teste.
const dia = (n) => `${mes}-${String(((agora.getDate() + n) % 28) + 1).padStart(2, '0')}`
function jogo(nome, sessoes, i, semCapa = false) {
  const dir = join(cofre, 'Jogos', nome)
  mkdirSync(join(dir, 'Diário'), { recursive: true })
  const capa = fotos[i] ? `capa ${i}.jpg` : `capa ${i}.png`
  if (!semCapa) fotos[i] ? copyFileSync(join(capas, fotos[i]), join(dirAnexos, capa)) : writeFileSync(join(dirAnexos, capa), PIXEL)
  writeFileSync(join(dir, 'Jogo.md'), `---\nnome: ${nome}\nstatus: jogando\ncor: ${40 + i * 90}\n${semCapa ? '' : `capa: ${capa}\n`}---\n\n`)
  sessoes.forEach(([data, min, titulo, corpo = 'Texto', humor], n) =>
    writeFileSync(join(dir, 'Diário', `2020-01-01 00${String(n).padStart(2, '0')}.md`),
      `---\ndata: ${data}\n${titulo ? `titulo: ${titulo}\n` : ''}${min ? `minutos: ${min}\n` : ''}${humor ? `como_foi: ${humor}\n` : ''}---\n\n${corpo}\n`))
}
// O mês de seis semanas mais recente, para a janela mais baixa.
let seis = new Date(agora.getFullYear(), agora.getMonth() - 1, 1)
while (seis.getDay() + new Date(seis.getFullYear(), seis.getMonth() + 1, 0).getDate() <= 35) seis = new Date(seis.getFullYear(), seis.getMonth() - 1, 1)
jogo('Hollow Knight', [
  [`${dia(5)}T10:00`, 40, 'Manhã'], [`${dia(5)}T21:00`, 60, 'Noite', 'Texto', 'travado'], [`${dia(5)}T23:00`, 0, 'Só pensei'],
  [`${dia(8)}T20:00`, 30, 'Banco', 'Texto', 'inesquecível'], [`${iso(seis).slice(0, 8)}15T20:00`, 50, 'Antiga'], ['amanhã cedo', 45, 'Data quebrada'],
], 0)
jogo('Celeste', [[`${dia(5)}T15:00`, 180, 'Cume'], [`${dia(11)}T15:00`, 0, 'Plano'], ['2099-03-10T10:00', 20, 'Do futuro']], 1)
jogo('Jogo sem capa', [[`${dia(14)}T12:00`, 25, '', '![[Audio x.webm]]', 'coisa antiga']], 2, true)
writeFileSync(join(cofre, 'Foco.md'), '---\njogo: Hollow Knight\ndesde: 2020-01-01T10:00\nmeta: 9\n---\n\n')

const porta = 9100 + Math.floor(Math.random() * 100)
const proc = spawn(exe, {
  env: {
    ...process.env, GAMEDIARY_CONFIG: join(base, 'cfg'), GAMEDIARY_STEAM: join(base, 'steam'), GAMEDIARY_MODELOS: join(base, 'modelos'),
    WEBVIEW2_USER_DATA_FOLDER: join(base, 'wv'),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${porta} --lang=pt-BR --use-fake-device-for-media-stream --use-fake-ui-for-media-stream`,
  },
  stdio: 'inherit',
})
const limite = setTimeout(() => (console.error('passou de 60 s'), proc.kill(), process.exit(1)), 60_000)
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
p.on('console', (m) => m.type() === 'error' && !/Audio%20x|ERR_FILE|404|500/.test(m.text() + m.location().url) && erros.push(m.text()))
const foto = async (n) => telas && (await p.waitForTimeout(300), await p.screenshot({ path: join(telas, `${n}.png`) }))
const passo = (n) => console.log('ok', n)
const botao = (n, o = {}) => p.getByRole('button', { name: n, ...o })
const cel = (d) => p.locator('.grade .dia').filter({ has: p.locator('.n', { hasText: new RegExp(`^${Number(d.slice(8))}$`) }) })
const titulo = () => p.getByLabel('Título').inputValue()
const paginas = (j) => readdirSync(join(cofre, 'Jogos', j, 'Diário')).map((f) => readFileSync(join(cofre, 'Jogos', j, 'Diário', f), 'utf8'))

const abrirCal = () => p.locator('nav').getByRole('button', { name: 'Calendário' }).click()

try {
  await botao('Jogar', { exact: true }).waitFor()
  await foto('c0-barra')
  assert.equal(await p.locator('nav .dia').count(), 0)
  await abrirCal()
  await cel(dia(5)).waitFor()
  // Dois jogos no dia, duas capas.
  assert.equal(await cel(dia(5)).locator('img').count(), 2)
  assert.match(await cel(dia(5)).getAttribute('aria-label'), /3 sessões, Celeste e Hollow Knight, travada$/)
  assert.equal(await cel(dia(5)).locator('.vezes').innerText(), '3×')
  assert.equal(await cel(dia(8)).locator('.vezes').count(), 0)
  assert.match(await cel(dia(11)).getAttribute('aria-label'), /só escrita$/)
  assert.equal(await cel(dia(11)).locator('img').count(), 0)
  assert.equal(await cel(dia(14)).locator('.semcapa').innerText(), 'J')
  await p.locator('.lista h2').getByText('5 sessões, 5 h 35').waitFor()
  await foto('c1-inicio')
  await cel(dia(5)).click()
  await p.locator('.lista').getByText(/, 3 sessões, 4 h 40/).waitFor()
  assert.equal(await p.locator('.lista .sessao').count(), 4)
  await foto('c2-dia')
  await botao('Ver o mês todo').click()
  passo('capas, quantidade e lista do dia')

  await cel(dia(8)).click()
  await p.getByLabel('Título').waitFor()
  assert.equal(await titulo(), 'Banco')
  // Muda de dia: a capa acompanha sem recarregar.
  await p.locator('input[type=datetime-local]').fill(`${dia(17)}T20:00`)
  await abrirCal()
  await cel(dia(17)).locator('img').waitFor()
  assert.equal(await cel(dia(8)).locator('img').count(), 0)
  await p.locator('nav').getByRole('button', { name: 'Hollow Knight', exact: true }).click()
  await p.getByText('Data quebrada').waitFor()
  await p.getByText('5 sessões', { exact: false }).first().waitFor()
  passo('dia de uma sessão abre a página, e mudar a data move a capa')

  // Teclado: um ponto de parada, setas, PageUp e volta.
  await abrirCal()
  await botao('Mês anterior').click()
  const nomeMes = () => p.locator('main h1').innerText()
  const antes = await nomeMes()
  await p.evaluate(() => window.dispatchEvent(new Event('focus')))
  await p.waitForTimeout(400)
  assert.equal(await nomeMes(), antes)
  await botao('Hoje', { exact: true }).click()
  assert.equal(await p.locator('.grade [tabindex="0"]').count(), 1)
  await p.locator('.grade [tabindex="0"]').focus()
  await p.keyboard.press('PageUp')
  await p.waitForTimeout(100)
  assert.equal(await nomeMes(), antes)
  assert.ok(await p.evaluate(() => document.activeElement.classList.contains('dia')))
  // Ir a outra tela e voltar mantém o mês que estava sendo visto.
  await p.locator('nav').getByRole('button', { name: 'Continuar' }).click()
  await abrirCal()
  assert.equal(await nomeMes(), antes)
  await botao('Hoje', { exact: true }).click()
  // Sessão com data adiante continua alcançável.
  assert.equal(await botao('Próximo mês').isDisabled(), false)
  passo('teclado, voltar para hoje e o mês não pula sozinho')

  // Janela mínima, mês de seis semanas.
  await p.setViewportSize({ width: 860, height: 560 })
  while ((await p.locator('.grade [role=row]').count()) < 7) await botao('Mês anterior').click()
  const cabe = await p.locator('main').evaluate((m) => {
    const c = [...m.querySelectorAll('.dia')].map((d) => d.getBoundingClientRect())
    const r = m.getBoundingClientRect()
    return { lado: m.scrollWidth <= m.clientWidth, sabado: Math.max(...c.map((x) => x.right)) <= r.left + m.clientWidth, fundo: Math.max(...c.map((x) => x.bottom)) - r.bottom }
  })
  console.log(JSON.stringify(cabe))
  assert.ok(cabe.lado && cabe.sabado)
  await foto('c3-pequena')
  await botao('Hoje', { exact: true }).click()
  await cel(dia(5)).click()
  await p.waitForTimeout(200)
  await foto('c4-pequena-dia')
  await p.setViewportSize({ width: 1320, height: 860 })
  passo('cabe na janela mínima')

  // Fim: ondas, clique duplo, dia em que começou, desfazer.
  await p.locator('nav').getByRole('button', { name: 'Continuar' }).click()
  await botao('Jogar', { exact: true }).click()
  await p.getByRole('timer').waitFor()
  await p.evaluate(([ontem]) => {
    const k = 'gamediary.sessao'
    const r = JSON.parse(localStorage.getItem(k))
    localStorage.setItem(k, JSON.stringify({ ...r, comecou: new Date(`${ontem}T22:00`).getTime(), desde: r.desde - 90 * 60000 }))
  }, [ha(1)])
  await p.reload()
  await botao('Cancelar sessão').click()
  await botao('Desfazer').click()
  await p.getByRole('timer').getByText(/^1:30:/).waitFor()
  await botao('Parei de jogar').click()
  await p.evaluate(() => {
    window.pedidos = 0
    const f = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async (x) => (window.pedidos++, await new Promise((r) => setTimeout(r, 300)), f(x))
  })
  await botao('Gravar áudio').evaluate((b) => (b.click(), b.click()))
  await p.locator('.onda canvas').waitFor()
  await p.waitForTimeout(2600)
  assert.equal(await p.evaluate(() => window.pedidos), 1)
  const altos = await p.locator('.onda canvas').evaluate((c) => {
    const { width: w, height: h } = c
    const d = c.getContext('2d').getImageData(0, 0, w, h).data
    const altura = (x) => { let n = 0; for (let y = 0; y < h; y++) if (d[(y * w + x) * 4 + 3] > 100) n++; return n }
    return Math.max(...Array.from({ length: w }, (_, x) => altura(x))) / h
  })
  assert.ok(altos > 0.4, `onda parada: ${altos}`)
  assert.equal(await p.locator('.onda [role=status]').innerText(), '')
  assert.ok(await botao('Foto').isVisible())
  await foto('c5-onda')
  await botao('Parar de gravar').click()
  await p.locator('.tocador').waitFor()
  assert.equal(await p.locator('.tocador').count(), 1)
  passo('ondas se mexem e o clique duplo grava uma vez só')

  await botao('Não contar esta').click()
  await botao('Desfazer').click()
  await p.locator('.tocador').waitFor()
  await botao('Emocionante').click()
  await foto('c5b-como-foi')
  await botao('Guardar sessão').click()
  await botao('Jogar', { exact: true }).waitFor()
  assert.ok(paginas('Hollow Knight').some((t) => t.includes('como_foi: emocionante') && t.includes(`data: ${ha(1)}T22:00`) && /!\[\[Audio/.test(t)))
  passo('desfazer devolve tudo e a sessão fica no dia em que começou')

  // Sem medidor de som a gravação segue; com o microfone calado, avisa.
  await botao('Escrever no diário').click()
  await p.getByLabel('Título').waitFor()
  await p.evaluate(() => { window.AC = window.AudioContext; window.AudioContext = function () { throw new Error('sem som') } })
  await botao('Gravar áudio').click()
  await p.getByText('Gravando 0:04').waitFor()
  assert.equal(await p.locator('.onda [role=status]').innerText(), '')
  await botao('Parar de gravar').click()
  await p.locator('.tocador').waitFor()
  await p.evaluate(() => {
    window.AudioContext = window.AC
    AnalyserNode.prototype.getFloatTimeDomainData = (a) => a.fill(0)
  })
  await botao('Gravar áudio').click()
  await p.getByText(/Não estou ouvindo nada em .+ Veja se o microfone está mudo/).waitFor()
  await foto('c6-mudo')
  await botao('Parar de gravar').click()
  await ate2(() => p.locator('.tocador').count(), 2)
  passo('microfone mudo avisa, e a onda nunca derruba a gravação')

  await p.locator('nav').getByRole('button', { name: 'Hollow Knight', exact: true }).click()
  await foto('c7a-jogo')
  await p.locator('nav').getByRole('button', { name: 'Configurações' }).click()
  await p.getByText('Claro', { exact: true }).click()
  await abrirCal()
  await foto('c7-claro')
  await p.locator('nav').getByRole('button', { name: 'Configurações' }).click()
  await p.getByText('Escuro', { exact: true }).click()
  await abrirCal()
  await foto('c8-escuro')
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

async function ate2(f, valor) {
  for (let i = 0; i < 60 && (await f()) !== valor; i++) await p.waitForTimeout(100)
  assert.equal(await f(), valor)
}
