// Fala de verdade: grava, baixa o modelo, transcreve e guarda na nota.
//   node testes/voz.mjs <gamediary.exe> [pasta das telas] [pasta com o modelo já baixado]
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const [exe, telas, modelos] = process.argv.slice(2)
const base = mkdtempSync(join(tmpdir(), 'gamediary-voz-'))
const jogo = join(base, 'diario', 'Jogos', 'Hollow Knight')
mkdirSync(jogo, { recursive: true })
mkdirSync(join(base, 'cfg'))
mkdirSync(join(base, 'steam'))
if (telas) mkdirSync(telas, { recursive: true })
writeFileSync(join(base, 'cfg', 'pasta.txt'), join(base, 'diario'))
writeFileSync(join(jogo, 'Jogo.md'), '---\nnome: Hollow Knight\nstatus: jogando\nproximo: Falar com o ferreiro\n---\n\n')
writeFileSync(join(base, 'diario', 'Foco.md'), '---\njogo: Hollow Knight\ndesde: 2026-01-01T10:00\nmeta: 3\n---\n\n')
const fala = join(base, 'fala.wav')
execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(import.meta.dirname, 'falar.ps1'), fala])

const porta = 9900 + Math.floor(Math.random() * 90)
const proc = spawn(exe, {
  env: {
    ...process.env,
    GAMEDIARY_CONFIG: join(base, 'cfg'),
    GAMEDIARY_STEAM: join(base, 'steam'),
    GAMEDIARY_MODELOS: modelos ?? join(base, 'modelos'),
    WEBVIEW2_USER_DATA_FOLDER: join(base, 'wv'),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${porta} --use-fake-device-for-media-stream --use-fake-ui-for-media-stream --use-file-for-fake-audio-capture=${fala}`,
  },
  stdio: 'inherit',
})
const limite = setTimeout(() => (console.error('passou do tempo'), proc.kill(), process.exit(1)), 240_000)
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
const ate = async (f, s) => {
  for (let i = 0; i < s * 5; i++) {
    if (await f()) return
    await p.waitForTimeout(200)
  }
  throw new Error(`não aconteceu em ${s} s: ${f}`)
}
const texto = () => p.getByLabel('O que aconteceu').inputValue()

try {
  await botao('Jogar', { exact: true }).click()
  await botao('Parei de jogar').click()
  await botao('Contar em áudio').click()
  const t0 = Date.now()
  await botao('Parar de gravar').waitFor()
  console.log('microfone abriu em', Date.now() - t0, 'ms')
  const t1 = Date.now()
  await p.waitForTimeout(9000)
  await botao('Parar de gravar').click()
  const falado = (Date.now() - t1) / 1000
  const mono = p.locator('.tocador .tempo')
  await ate(async () => /0:0[1-9]|0:1/.test(await mono.innerText()), 10)
  const [m, seg] = (await mono.innerText()).split(':').map(Number)
  console.log('gravado', falado, 's; no arquivo', m * 60 + seg, 's')
  assert.ok(m * 60 + seg >= falado - 1.2, 'a gravação perdeu um pedaço')
  if (!modelos) {
    await botao(/baixa 264 MB/).click()
    await p.getByText(/Baixando o reconhecimento de voz, [1-9]/).waitFor({ timeout: 40_000 })
    await foto('voz-1-baixando')
  }
  // Com o modelo pronto ninguém precisa pedir: o texto vem sozinho.
  await ate(async () => /chefe da floresta[\s\S]*ferreiro/i.test(await texto()), modelos ? 40 : 200)
  console.log('ok', JSON.stringify(await texto()))
  await foto('voz-2-texto')
  await botao('Guardar e escrever mais').click()
  await p.getByLabel('Título').waitFor()
  await p.locator('.texto .cm-content').click()
  await p.keyboard.press('Control+End')
  await botao('Gravar áudio').click()
  await p.waitForTimeout(6000)
  await botao('Parar', { exact: true }).click()
  await ate(async () => (await p.locator('.texto .cm-content').innerText()).match(/ferreiro|floresta/gi)?.length >= 4, 40)
  await foto('voz-3-pagina')
  // Sai antes de o texto ficar pronto: ele tem que ir para o arquivo.
  await botao('Gravar áudio').click()
  await p.waitForTimeout(6000)
  await botao('Parar', { exact: true }).click()
  await p.locator('nav').getByRole('button', { name: 'Continuar' }).click()
  await botao('Jogar', { exact: true }).waitFor()
  const dir = join(jogo, 'Diário')
  const ler = () => readFileSync(join(dir, readdirSync(dir)[0]), 'utf8')
  assert.doesNotMatch(ler().split('![[').pop(), /ferreiro|floresta/i)
  await ate(() => /ferreiro|floresta/i.test(ler().split('![[').pop()), 40)
  const nota = ler()
  assert.equal(nota.match(/!\[\[Audio/g).length, 3)
  console.log(nota)
  assert.deepEqual(erros, [])
  console.log('ok transcrição no fim da sessão e na página, sem erros no console')
} catch (e) {
  await foto('voz-falha').catch(() => {})
  console.error('erros na página:', erros)
  throw e
} finally {
  clearTimeout(limite)
  await nav.close().catch(() => {})
  proc.kill()
}
process.exit(0)
