// Abrir um jogo que não é o da vez: perguntar, registrar e pausar a sessão que estava correndo.
//   node testes/registrar.mjs <gamediary.exe> [pasta das telas]
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const [exe, telas] = process.argv.slice(2)
const base = mkdtempSync(join(tmpdir(), 'gamediary-registrar-'))
const cofre = join(base, 'diario')
const dir = join(cofre, 'Jogos', 'Hollow Knight')
for (const d of [dir, join(base, 'cfg'), join(base, 'steam'), join(base, 'modelos')]) mkdirSync(d, { recursive: true })
if (telas) mkdirSync(telas, { recursive: true })
writeFileSync(join(base, 'cfg', 'pasta.txt'), cofre)
writeFileSync(join(dir, 'Jogo.md'), '---\nnome: Hollow Knight\nstatus: jogando\nsteam: 367520\nproximo: Falar com o ferreiro\ncor: 230\n---\n\n')
writeFileSync(join(cofre, 'Foco.md'), '---\njogo: Hollow Knight\ndesde: 2026-01-01T10:00\nmeta: 3\n---\n\n')
writeFileSync(join(base, 'steam', 'rodando.txt'), '0')
const programas = (...l) => writeFileSync(join(base, 'steam', 'programas.txt'), l.join('\n'))
const steam = (id) => writeFileSync(join(base, 'steam', 'rodando.txt'), String(id))
const VAVA = 'VALORANT-Win64-Shipping.exe|VALORANT  '
const fala = join(base, 'fala.wav')
execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(import.meta.dirname, 'falar.ps1'), fala])

const porta = 9500 + Math.floor(Math.random() * 90)
const proc = spawn(exe, {
  env: {
    ...process.env, GAMEDIARY_CONFIG: join(base, 'cfg'), GAMEDIARY_STEAM: join(base, 'steam'), GAMEDIARY_MODELOS: join(base, 'modelos'),
    WEBVIEW2_USER_DATA_FOLDER: join(base, 'wv'),
    // Sem --use-fake-ui: a licença do microfone tem que vir do próprio app.
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${porta} --lang=pt-BR --use-fake-device-for-media-stream --use-file-for-fake-audio-capture=${fala}`,
  },
  stdio: 'inherit',
})
const limite = setTimeout(() => (console.error('passou de 80 s'), proc.kill(), process.exit(1)), 80_000)
let nav
for (let i = 0; !nav; i++) {
  try { nav = await chromium.connectOverCDP(`http://127.0.0.1:${porta}`) } catch (e) {
    if (i > 60) throw e
    await new Promise((r) => setTimeout(r, 300))
  }
}
const ctx = nav.contexts()[0]
const p = ctx.pages()[0]
p.setDefaultTimeout(8000)
const erros = []
const vigiar = (x) => {
  x.on('pageerror', (e) => erros.push(e.message))
  x.on('console', (m) => m.type() === 'error' && erros.push(m.text()))
}
vigiar(p)
const passo = (n) => console.log('ok', n)
const botao = (n, o = {}) => p.getByRole('button', { name: n, ...o })
const ate = async (f, s = 10) => {
  for (let i = 0; i < s * 20; i++) {
    const v = await f()
    if (v) return v
    await p.waitForTimeout(50)
  }
  throw new Error(`não aconteceu em ${s} s: ${f}`)
}
/** Vale por apertar o atalho, sem mandar teclas para o PC de quem testa. */
const apertar = () => p.evaluate(() => window.__TAURI_INTERNALS__.invoke('momento_tirar'))
const anexos = () => readdirSync(join(cofre, 'Anexos')).filter((f) => !f.endsWith('.tmp'))
const paginas = () => (existsSync(join(dir, 'Diário')) ? readdirSync(join(dir, 'Diário')).filter((f) => f.endsWith('.md')).map((f) => readFileSync(join(dir, 'Diário', f), 'utf8')) : [])
/** Se a janela da frente é a do print: só ela deixa o clique passar (WS_EX_TRANSPARENT). */
const roubouFoco = () => execFileSync('powershell', ['-NoProfile', '-Command',
  `Add-Type -Name W -Namespace U -MemberDefinition '[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern int GetWindowLong(System.IntPtr h, int i);'; [U.W]::GetWindowLong([U.W]::GetForegroundWindow(), -20) -band 0x20`]).toString().trim() !== '0'

let m
const fase = () => m.evaluate(() => document.querySelector('.palco')?.dataset.fase ?? 'nada').catch(() => 'abrindo')
const foto = async (n) => telas && (await m.screenshot({ path: join(telas, `${n}.png`) }))

try {
  // Teclas só deste teste: as de sempre podem estar com o Gamediary de quem testa.
  await botao('Jogar', { exact: true }).waitFor()
  await p.evaluate(() => {
    localStorage.setItem('gamediary.print', 'ctrl+alt+shift+F7')
    localStorage.setItem('gamediary.anotar', 'ctrl+alt+shift+F6')
    localStorage.setItem('gamediary.caderno', 'ctrl+alt+shift+F7')
  })
  await p.reload()
  await botao('Jogar', { exact: true }).waitFor()
  // O caso real: o jogo da vez aberto e contando, e o Valorant abre por cima.
  await botao('Jogar', { exact: true }).waitFor()
  steam(367520)
  await p.getByRole('timer').waitFor()
  programas(VAVA)
  await p.getByRole('heading', { name: 'Registrar VALORANT?' }).waitFor()
  await p.getByText('A sessão de Hollow Knight pausa e volta depois').waitFor()
  m = await ate(() => ctx.pages().find((x) => x !== p))
  vigiar(m)
  await ate(async () => (await fase()) === 'pergunta')
  await m.waitForTimeout(700)
  assert.match(await m.locator('.painel').innerText(), /Registrar VALORANT\?\s+Ctrl Alt Shift F7 para sim\. O jogo da vez é Hollow Knight/)
  await foto('registrar-1-pergunta')
  if (telas) await p.screenshot({ path: join(telas, 'registrar-2-app.png') })
  assert.ok(!roubouFoco())
  await apertar()
  await p.locator('.nome', { hasText: 'VALORANT' }).waitFor()
  await p.getByText('Quando você fechar o jogo, eu volto').waitFor()
  assert.equal(await p.getByText('Registrar VALORANT?').count(), 0)
  assert.equal(anexos().length, 0, 'responder não é tirar print')
  assert.match(readFileSync(join(cofre, 'Jogos', 'VALORANT', 'Jogo.md'), 'utf8'), /nome: VALORANT/)
  await ate(async () => (await fase()) === 'nada')
  passo('o atalho responde sim: jogo criado, sessão começa')

  // Reabrir o Gamediary no meio não perde a sessão pausada.
  await p.reload()
  await p.locator('.nome', { hasText: 'VALORANT' }).waitFor()
  programas('')
  await p.getByRole('heading', { name: 'O que aconteceu' }).waitFor({ timeout: 12000 })
  await p.getByLabel('O que aconteceu').fill('Duas partidas')
  await botao('Guardar sessão').click()
  await p.locator('.nome', { hasText: 'Hollow Knight' }).waitFor()
  await p.getByRole('timer').waitFor()
  const d = join(cofre, 'Jogos', 'VALORANT', 'Diário')
  assert.match(readFileSync(join(d, readdirSync(d)[0]), 'utf8'), /minutos: 1\n[^]*Duas partidas/)
  passo('guardou o Valorant e o Hollow Knight voltou a contar')

  // O jogo pausado fechou enquanto o outro corria: a sessão dele vai direto para o fim.
  programas(VAVA)
  await botao('Registrar', { exact: true }).click()
  await p.locator('.nome', { hasText: 'VALORANT' }).waitFor()
  steam(0)
  await p.waitForTimeout(2500)
  programas('')
  await p.getByRole('heading', { name: 'VALORANT' }).waitFor({ timeout: 12000 })
  await botao('Guardar sessão').click()
  await p.getByRole('heading', { name: 'Hollow Knight' }).waitFor()
  assert.equal(await p.getByLabel('O que aconteceu').innerText().then((t) => /Duas/.test(t)), false)
  await botao('Guardar sessão').click()
  await botao('Jogar', { exact: true }).waitFor()
  assert.equal(paginas().length, 1)
  passo('uma sessão pausada que acabou também é guardada')

  // Fechou o jogo sem responder: a pergunta some dos dois lugares.
  programas(VAVA)
  await ate(async () => (await fase()) === 'pergunta')
  programas('')
  await p.getByText('Registrar VALORANT?').waitFor({ state: 'detached' })
  await ate(async () => (await fase()) === 'nada')
  programas(VAVA)
  await botao('Nunca para este').click()
  await p.getByText('Não pergunto mais sobre VALORANT').waitFor()
  programas('')
  await p.waitForTimeout(2500)
  programas(VAVA)
  await p.waitForTimeout(3000)
  assert.equal(await p.getByText('Registrar VALORANT?').count(), 0)
  passo('some quando o jogo fecha, e nunca é nunca')

  // Nas configurações dá para voltar atrás.
  await p.locator('nav').getByRole('button', { name: 'Configurações' }).click()
  if (telas) await p.screenshot({ path: join(telas, 'registrar-3-config.png') })
  await botao('Voltar a perguntar').click()
  programas('')
  await p.waitForTimeout(2500)
  programas(VAVA)
  await p.getByText('Registrar VALORANT?').waitFor()
  passo('voltar a perguntar')

  assert.deepEqual(erros, [])
  passo('nenhum erro no console')
} catch (e) {
  if (telas) await p.screenshot({ path: join(telas, 'registrar-falha.png') }).catch(() => {})
  console.error('erros na página:', erros)
  throw e
} finally {
  clearTimeout(limite)
  await nav.close().catch(() => {})
  proc.kill()
  await new Promise((r) => setTimeout(r, 800))
  // Os prints são da tela de quem testou: não ficam para trás.
  rmSync(base, { recursive: true, force: true, maxRetries: 5 })
}
process.exit(0)
