// O botão "Passar para texto" conta o andamento, a pergunta antes de apagar é do app e os sentimentos ruins vão para a nota.
//   node testes/conversao.mjs <gamediary.exe> <pasta com o modelo já baixado> [pasta das telas]
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const [exe, modelos, telas] = process.argv.slice(2)
const base = mkdtempSync(join(tmpdir(), 'gamediary-conversao-'))
const jogo = join(base, 'diario', 'Jogos', 'Hollow Knight')
const anexos = join(base, 'diario', 'Anexos')
for (const d of [join(jogo, 'Diário'), anexos, join(base, 'cfg'), join(base, 'steam'), ...(telas ? [telas] : [])]) mkdirSync(d, { recursive: true })
writeFileSync(join(base, 'cfg', 'pasta.txt'), join(base, 'diario'))
writeFileSync(join(jogo, 'Jogo.md'), '---\nnome: Hollow Knight\nstatus: jogando\n---\n\n')
const nota = join(jogo, 'Diário', '2026-01-02 2130.md')
writeFileSync(nota, '---\ndata: 2026-01-02T21:30\ntitulo: Cidade das Lágrimas\nminutos: 95\n---\n\nAntes\n![[longo.wav]]\nMeio\n![[curto.wav]]\nFim\n')

// O mesmo som, uma vez e por mais de um minuto.
const curto = join(anexos, 'curto.wav')
execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(import.meta.dirname, 'falar.ps1'), curto])
const wav = readFileSync(curto)
const inicio = wav.indexOf('data') + 8
const som = wav.subarray(inicio)
const longo = Buffer.concat([wav.subarray(0, inicio), ...Array(8).fill(som)])
longo.writeUInt32LE(longo.length - 8, 4)
longo.writeUInt32LE(longo.length - inicio, inicio - 4)
writeFileSync(join(anexos, 'longo.wav'), longo)

const porta = 9700 + Math.floor(Math.random() * 90)
const proc = spawn(exe, {
  env: {
    ...process.env,
    GAMEDIARY_CONFIG: join(base, 'cfg'), GAMEDIARY_STEAM: join(base, 'steam'), GAMEDIARY_MODELOS: modelos,
    WEBVIEW2_USER_DATA_FOLDER: join(base, 'wv'),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${porta} --lang=pt-BR`,
  },
  stdio: 'inherit',
})
const limite = setTimeout(() => (console.error('passou do tempo'), proc.kill(), process.exit(1)), 110_000)
let nav
for (let i = 0; !nav; i++) {
  try {
    nav = await chromium.connectOverCDP(`http://127.0.0.1:${porta}`)
  } catch (e) {
    if (i > 60) throw e
    await new Promise((r) => setTimeout(r, 300))
  }
}
const p = nav.contexts()[0].pages()[0]
p.setDefaultTimeout(8000)
const erros = []
p.on('pageerror', (e) => erros.push(e.message))
p.on('console', (m) => m.type() === 'error' && erros.push(m.text()))
const botao = (n, o = {}) => p.getByRole('button', { name: n, ...o })
const foto = async (n) => telas && p.screenshot({ path: join(telas, `${n}.png`) })
const voz = (i) => p.locator('.cm-voz').nth(i)

try {
  await botao(/Guardados/).click().catch(() => {})
  await p.locator('nav').getByRole('button', { name: 'Hollow Knight' }).click()
  await botao(/Cidade das Lágrimas/).click()
  await voz(1).waitFor()
  await foto('v1-parado')
  await voz(0).click()
  await p.waitForFunction(() => /escrevendo/.test(document.querySelector('.cm-voz').className))
  await voz(1).click()
  await p.waitForFunction(() => document.querySelectorAll('.cm-voz')[1].className.includes('fila'))
  const vistos = []
  let tirou = false
  for (;;) {
    const t = await voz(0).innerText()
    const pct = Number(t.match(/(\d+)%/)?.[1])
    if (/Escrevendo/.test(t) && pct !== vistos.at(-1)) vistos.push(pct)
    if (pct > 40 && !tirou) (tirou = true), await foto('v2-escrevendo')
    if (/Pronto/.test(t)) break
    await p.waitForTimeout(80)
  }
  await foto('v3-pronto')
  console.log('andamento', vistos.join(' '))
  assert.ok(vistos.length > 25, 'a barra andou aos saltos')
  assert.ok(vistos.every((v, i) => !i || v - vistos[i - 1] < 12), 'a barra deu um salto')
  assert.ok(vistos.every((v, i) => !i || v > vistos[i - 1]), 'a barra andou para trás')

  // Longe do áudio, quem conta é o aviso do canto; o texto chega na nota mesmo assim.
  await p.waitForFunction(() => /escrevendo/.test(document.querySelectorAll('.cm-voz')[1].className))
  assert.equal(await p.locator('.voz').count(), 0)
  await p.locator('nav').getByRole('button', { name: 'Calendário' }).click()
  await p.locator('.voz').getByText(/\d+%/).waitFor()
  await foto('v4-canto')
  await p.locator('.voz').waitFor({ state: 'detached', timeout: 30_000 })
  await p.waitForTimeout(500)
  const md = readFileSync(nota, 'utf8')
  assert.match(md, /longo\.wav\]\]\n.*ferreiro.*\nMeio\n!\[\[curto\.wav\]\]\n.*ferreiro.*\n+Fim/i)
  console.log('ok andamento')

  await p.locator('nav').getByRole('button', { name: 'Hollow Knight' }).click()
  await botao(/Cidade das Lágrimas/).click()
  await voz(1).getByText('Passar de novo').waitFor()
  await voz(1).click()
  await p.getByText('O texto já está embaixo do áudio').waitFor({ timeout: 30_000 })
  await botao('Entediante').click()
  await foto('v5-sentimentos')
  await p.waitForTimeout(1200)
  assert.match(readFileSync(nota, 'utf8'), /como_foi: entediante/)
  assert.equal(readFileSync(nota, 'utf8').match(/ferreiro/gi).length, md.match(/ferreiro/gi).length)
  console.log('ok sentimento, sem texto repetido')

  const janela = p.getByRole('alertdialog')
  await botao('Apagar sessão').click()
  await janela.getByText(/Cidade das Lágrimas, /).waitFor()
  await p.waitForTimeout(300)
  await foto('v6-apagar')
  assert.equal(await p.evaluate(() => document.activeElement.textContent), 'Cancelar')
  await p.keyboard.press('Control+k')
  assert.equal(await p.getByLabel('Buscar no diário').count(), 0)
  await p.keyboard.press('Escape')
  await janela.waitFor({ state: 'detached' })
  assert.ok(existsSync(nota))
  await botao('Apagar sessão').click()
  await janela.getByRole('button', { name: 'Apagar' }).click()
  await p.getByText('Sessão na Lixeira').waitFor()
  assert.equal(readdirSync(join(jogo, 'Diário')).length, 0)
  await botao('Apagar jogo').click()
  await janela.getByText('Apagar Hollow Knight?').waitFor()
  await foto('v7-apagar-jogo')
  await janela.getByRole('button', { name: 'Cancelar' }).click()
  assert.ok(existsSync(join(jogo, 'Jogo.md')))
  assert.deepEqual(erros, [])
  console.log('ok apagar pergunta dentro do app')
} catch (e) {
  await foto('v-falha').catch(() => {})
  console.error('erros na página:', erros)
  throw e
} finally {
  clearTimeout(limite)
  await nav.close().catch(() => {})
  proc.kill()
}
process.exit(0)
