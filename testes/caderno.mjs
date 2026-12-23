// O caderno por cima do jogo: o atalho de verdade, o foco, as tarefas, riscar um print e deixar na tela.
// Aperta Ctrl Alt Shift F7 no PC de quem testa.
// Tira prints da tela de verdade, que ficam só na pasta temporária.
//   node testes/caderno.mjs <gamediary.exe> [pasta das telas]
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const [exe, telas] = process.argv.slice(2)
const base = mkdtempSync(join(tmpdir(), 'gamediary-caderno-'))
const cofre = join(base, 'diario')
const dir = join(cofre, 'Jogos', 'Hollow Knight')
for (const d of [dir, join(base, 'cfg'), join(base, 'steam'), join(base, 'modelos')]) mkdirSync(d, { recursive: true })
if (telas) mkdirSync(telas, { recursive: true })
writeFileSync(join(base, 'cfg', 'pasta.txt'), cofre)
writeFileSync(join(dir, 'Jogo.md'), '---\nnome: Hollow Knight\nstatus: jogando\nproximo: Falar com o ferreiro\ncor: 230\n---\n\n')
writeFileSync(join(cofre, 'Foco.md'), '---\njogo: Hollow Knight\ndesde: 2026-01-01T10:00\nmeta: 3\n---\n\n')
mkdirSync(join(cofre, 'Anexos'), { recursive: true })
mkdirSync(join(dir, 'Diário'))
writeFileSync(join(dir, 'Para fazer.md'), '- [ ] Comprar o mapa\n- [ ] Achar o banco\n')
writeFileSync(join(dir, 'Diário', '2026-01-02 1000.md'), '---\ntitulo: Mapa\ndata: 2026-01-02T10:00\nminutos: 30\n---\n\n![[Mapa.jpg]]\n')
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
const user32 = (codigo) => execFileSync('powershell', ['-NoProfile', '-Command',
  `Add-Type -Name W -Namespace U -MemberDefinition '[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern int GetWindowLong(System.IntPtr h, int i); [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, int f, int e);'; ${codigo}`]).toString().trim()
/** Só a janela do caderno aberta fica por cima de tudo e fora do Alt Tab: 0x88. */
const naFrente = () => user32('[U.W]::GetForegroundWindow().ToInt64()')
const cadernoNaFrente = () => user32('([U.W]::GetWindowLong([U.W]::GetForegroundWindow(), -20) -band 0x88) -eq 0x88') === 'True'
const teclas = () => user32('foreach ($k in 17,18,16,118) { [U.W]::keybd_event($k,0,0,0) }; foreach ($k in 118,16,18,17) { [U.W]::keybd_event($k,0,2,0) }')
const sessao = () => p.evaluate(() => JSON.parse(localStorage.getItem('gamediary.sessao')))
const fazer = () => readFileSync(join(dir, 'Para fazer.md'), 'utf8')
let c
const foto = async (n) => telas && (await c.screenshot({ path: join(telas, `${n}.png`) }))
const arrastar = async (x1, y1, x2, y2) => {
  const b = await c.locator('canvas.riscos').boundingBox()
  await c.mouse.move(b.x + b.width * x1, b.y + b.height * y1)
  await c.mouse.down()
  await c.mouse.move(b.x + b.width * x2, b.y + b.height * y2, { steps: 8 })
  await c.mouse.up()
}

try {
  await botao('Jogar', { exact: true }).waitFor()
  const b64 = await p.evaluate(() => {
    const t = document.createElement('canvas')
    t.width = 1920; t.height = 1080
    const x = t.getContext('2d')
    x.fillStyle = '#2f5d46'; x.fillRect(0, 0, 1920, 1080)
    localStorage.setItem('gamediary.print', 'ctrl+alt+shift+F9')
    localStorage.setItem('gamediary.anotar', 'ctrl+alt+shift+F8')
    localStorage.setItem('gamediary.caderno', 'ctrl+alt+shift+F7')
    return t.toDataURL('image/jpeg').split(',')[1]
  })
  for (const n of ['Mapa.jpg', 'Agora.jpg']) writeFileSync(join(cofre, 'Anexos', n), Buffer.from(b64, 'base64'))
  await p.reload()
  await botao('Jogar', { exact: true }).click()
  await p.getByText('Ctrl Alt Shift F7 abre o caderno').waitFor()
  await p.evaluate(() => {
    const r = JSON.parse(localStorage.getItem('gamediary.sessao'))
    localStorage.setItem('gamediary.sessao', JSON.stringify({ ...r, momentos: [{ foto: 'Agora.jpg', audio: null }] }))
  })
  await p.reload()
  await p.getByRole('timer').waitFor()
  c = await ate(async () => {
    for (const x of ctx.pages()) if ((await x.evaluate(() => document.documentElement.dataset.janela).catch(() => '')) === 'caderno') return x
  })
  vigiar(c)
  c.setDefaultTimeout(8000)
  const cb = (n, o = {}) => c.getByRole('button', { name: n, ...o })
  const aberto = c.locator('.palco.aberto')

  const antes = naFrente()
  teclas()
  await aberto.waitFor()
  await ate(() => c.evaluate(() => document.hasFocus() && document.activeElement?.tagName === 'INPUT'))
  assert.ok(cadernoNaFrente())
  await c.getByRole('heading', { name: 'Falar com o ferreiro' }).waitFor()
  assert.equal(await c.locator('.album li').count(), 2)
  await c.waitForTimeout(900)
  await foto('caderno-1')
  teclas()
  await aberto.waitFor({ state: 'detached' })
  await ate(() => naFrente() === antes)
  passo('o atalho abre com o cursor no campo, fecha, e o foco volta para quem estava na frente')

  teclas()
  await aberto.waitFor()
  await c.waitForTimeout(900)
  await c.keyboard.type('Voltar com a lanterna')
  await c.keyboard.press('Enter')
  await c.locator('.lista').getByText('Voltar com a lanterna').waitFor()
  await c.getByText('Comprar o mapa').click()
  await ate(() => /- \[x\] Comprar o mapa ✅/.test(fazer()) && /- \[ \] Voltar com a lanterna/.test(fazer()))
  assert.ok(await c.getByRole('checkbox', { name: 'Comprar o mapa' }).isChecked())
  // A tela do app acompanha.
  await p.locator('.lembrou').getByText('Voltar com a lanterna').waitFor()
  await ate(async () => (await p.locator('.lembrou').getByText('Comprar o mapa').count()) === 0)
  passo('anotar e marcar vão para o arquivo e para o app')

  await c.locator('.album button').nth(1).click()
  await c.locator('.grande').waitFor()
  assert.equal(await cb('Riscar').count(), 0)
  await c.keyboard.press('Escape')
  await c.locator('.grande').waitFor({ state: 'detached' })
  await c.locator('.album button').first().click()
  await cb('Riscar').click()
  await c.locator('canvas.riscos').waitFor()
  await arrastar(0.3, 0.3, 0.5, 0.6)
  await cb('Salvar').click()
  await c.locator('canvas.riscos').waitFor({ state: 'detached' })
  await ate(async () => (await sessao()).momentos[0].foto !== 'Agora.jpg')
  // Os riscos se desenham de novo por cima do original.
  await c.locator('.grande svg path').first().waitFor()
  assert.match(decodeURIComponent(await c.locator('.grande .papel img').getAttribute('src')), /Agora\.jpg$/)
  await p.waitForTimeout(1300)
  await foto('caderno-2')
  passo('riscar o print de dentro do caderno')

  await cb('Deixar na tela').click()
  await c.locator('.presa').waitFor()
  await c.keyboard.press('Escape')
  await aberto.waitFor({ state: 'detached' })
  await c.waitForTimeout(500)
  assert.equal(await c.locator('.presa').count(), 1)
  assert.ok(!cadernoNaFrente())
  await foto('caderno-3')
  passo('a foto presa fica com o caderno fechado')

  // Na tela do app: arrastar muda a foto de lugar, clicar abre.
  const f = p.locator('.momentos button').first()
  await p.waitForTimeout(1200)
  const b1 = await f.boundingBox()
  await p.mouse.move(b1.x + 60, b1.y + 40)
  await p.mouse.down()
  await p.mouse.move(b1.x + 160, b1.y + 120, { steps: 6 })
  await p.mouse.up()
  await p.waitForTimeout(400)
  const b2 = await f.boundingBox()
  assert.ok(Math.abs(b2.x - b1.x - 100) < 12 && Math.abs(b2.y - b1.y - 80) < 12, JSON.stringify([b1, b2]))
  assert.equal(await p.locator('.grande').count(), 0)
  await f.click()
  await p.locator('.grande').waitFor()
  await p.waitForTimeout(800)
  await p.keyboard.press('Escape')
  await p.locator('.grande').waitFor({ state: 'detached' })
  passo('na tela jogando, arrastar e abrir a foto')

  await botao('Parei de jogar').click()
  await p.getByRole('heading', { name: 'O que aconteceu' }).waitFor()
  await c.locator('.presa').waitFor({ state: 'detached' })
  passo('parar de jogar tira a foto da tela')

  assert.deepEqual(erros, [])
  passo('nenhum erro no console')
} catch (e) {
  await p.waitForTimeout(100)
  if (telas) await p.screenshot({ path: join(telas, 'caderno-falha.png') }).catch(() => {})
  await foto('caderno-falha-2').catch(() => {})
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
