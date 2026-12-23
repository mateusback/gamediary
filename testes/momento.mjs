// O print com a voz: o atalho, a animação por cima da tela e a chegada no diário.
// Tira prints da tela de verdade, que ficam só na pasta temporária.
//   node testes/momento.mjs <gamediary.exe> [pasta das telas]
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const [exe, telas] = process.argv.slice(2)
const base = mkdtempSync(join(tmpdir(), 'gamediary-momento-'))
const cofre = join(base, 'diario')
const dir = join(cofre, 'Jogos', 'Hollow Knight')
for (const d of [dir, join(base, 'cfg'), join(base, 'steam'), join(base, 'modelos')]) mkdirSync(d, { recursive: true })
if (telas) mkdirSync(telas, { recursive: true })
writeFileSync(join(base, 'cfg', 'pasta.txt'), cofre)
writeFileSync(join(dir, 'Jogo.md'), '---\nnome: Hollow Knight\nstatus: jogando\nproximo: Falar com o ferreiro\ncor: 230\n---\n\n')
writeFileSync(join(cofre, 'Foco.md'), '---\njogo: Hollow Knight\ndesde: 2026-01-01T10:00\nmeta: 3\n---\n\n')
const fala = join(base, 'fala.wav')
execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(import.meta.dirname, 'falar.ps1'), fala])

const porta = 9700 + Math.floor(Math.random() * 90)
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
    localStorage.setItem('gamediary.print', 'ctrl+alt+shift+F9')
    localStorage.setItem('gamediary.anotar', 'ctrl+alt+shift+F8')
    localStorage.setItem('gamediary.caderno', 'ctrl+alt+shift+F7')
  })
  await p.reload()
  await botao('Jogar', { exact: true }).waitFor()
  // Fora de uma sessão a janela nem existe; o primeiro print cria.
  const config = () => p.locator('nav').getByRole('button', { name: 'Configurações' }).click()
  await config()
  await botao('Experimentar').waitFor()
  assert.equal(ctx.pages().length, 1)
  assert.equal(await botao('Ctrl Alt Shift F9').count(), 1)
  await botao('Experimentar').click()
  m = await ate(() => ctx.pages().find((x) => x !== p))
  vigiar(m)
  await ate(async () => (await fase()) === 'ouvindo')
  assert.ok(!roubouFoco(), 'a janela do print roubou o foco')
  await ate(async () => /para guardar/.test(await m.locator('.painel').innerText()))
  await foto('momento-1-ouvindo')
  await p.waitForTimeout(1500)
  await apertar()
  await ate(async () => (await fase()) === 'pronto')
  assert.match(await m.locator('.painel').innerText(), /Print e voz guardados\s+Hollow Knight/)
  await foto('momento-2-pronto')
  await ate(async () => (await fase()) === 'nada')
  assert.equal(paginas().length, 1)
  assert.match(paginas()[0], /!\[\[Foto [^\]]+\.jpg\]\]\n!\[\[Audio [^\]]+\.webm\]\]\n$/)
  assert.doesNotMatch(paginas()[0], /minutos/)
  const jpg = readFileSync(join(cofre, 'Anexos', anexos().find((f) => f.endsWith('.jpg'))))
  assert.deepEqual([...jpg.subarray(0, 3)], [0xff, 0xd8, 0xff])
  assert.ok(jpg.length > 10_000)
  passo('fora da sessão: foto e voz numa página de hoje, sem roubar o foco')

  // Durante o jogo: quadro a quadro, com a janela já pronta.
  await p.locator('nav').getByRole('button', { name: 'Continuar' }).click()
  await botao('Jogar', { exact: true }).click()
  await p.getByRole('timer').waitFor()
  await p.getByText('Ctrl Alt Shift F9 tira um print').waitFor()
  await m.evaluate(() => {
    window.quadros = []
    const olha = (t) => {
      const f = document.querySelector('.f0 .foto img')
      const b = f?.getBoundingClientRect()
      window.quadros.push([Math.round(t), document.querySelector('.palco')?.dataset.fase ?? 'nada', b && Math.round(b.width), b && Math.round(b.x + b.width / 2), b && Math.round(b.y + b.height / 2)])
      if (window.quadros.length < 400) requestAnimationFrame(olha)
    }
    requestAnimationFrame(olha)
  })
  await m.waitForTimeout(100)
  await apertar()
  await ate(async () => (await fase()) === 'ouvindo')
  const q = (await m.evaluate(() => window.quadros)).filter((x) => x[1] === 'voo' && x[2])
  const vaos = q.slice(1).map((x, i) => x[0] - q[i][0]).sort((a, b) => a - b)
  const largo = await m.evaluate(() => innerWidth)
  console.log(`   voo: ${q.length} quadros em ${q.at(-1)[0] - q[0][0]} ms, vão típico ${vaos[vaos.length >> 1]} ms, maior ${vaos.at(-1)} ms`)
  assert.ok(q[0][2] > largo * 0.9 && q.at(-1)[2] < largo * 0.12, `a foto não encolheu: ${q[0][2]} → ${q.at(-1)[2]}`)
  assert.ok(Math.abs(q.at(-1)[3] - (largo - 68)) < 60 && Math.abs(q.at(-1)[4] - 68) < 60, `a foto não chegou na bolinha: ${q.at(-1)}`)
  await p.waitForTimeout(1500)
  await apertar()
  await ate(async () => (await fase()) === 'pronto')
  // Com a confirmação ainda na tela já dá para tirar outro. Duas vezes seguidas: só o print.
  await apertar()
  await ate(async () => (await fase()) === 'voo')
  await apertar()
  await ate(async () => (await fase()) === 'pronto')
  assert.match(await m.locator('.painel').innerText(), /^Print guardado/)
  await ate(async () => (await fase()) === 'nada')
  await ate(async () => (await p.locator('.momentos img').count()) === 2)
  assert.equal(await p.locator('.momentos span').count(), 1)
  assert.equal(paginas().length, 1)
  if (telas) await p.screenshot({ path: join(telas, 'momento-3-jogando.png') })
  passo('durante a sessão: o voo chega na bolinha e os prints esperam')

  // O jogo fechou com a gravação aberta: o que faltava entra na folha do fim.
  await apertar()
  await ate(async () => (await fase()) === 'ouvindo')
  await botao('Parei de jogar').click()
  await p.getByRole('heading', { name: 'O que aconteceu' }).waitFor()
  await ate(async () => (await p.locator('.cm-anexo img').count()) === 2)
  await p.waitForTimeout(1500)
  await apertar()
  await ate(async () => (await p.locator('.cm-anexo img').count()) === 3)
  assert.equal(await p.locator('.tocador').count(), 2)
  await p.waitForTimeout(300)
  if (telas) await p.screenshot({ path: join(telas, 'momento-4-fim.png') })
  await botao('Guardar sessão').click()
  await p.getByText('Sessão 1 de 3 guardada').waitFor()
  assert.equal(paginas().length, 2)
  assert.ok(paginas().some((t) => (t.match(/!\[\[Foto/g) ?? []).length === 3 && (t.match(/!\[\[Audio/g) ?? []).length === 2))
  await ate(async () => (await fase()) === 'nada')
  passo('fechar no meio da gravação não perde nada')

  // Com a página de hoje aberta no editor, entra nela sem apagar o que está sendo escrito.
  await botao(/^Da última vez/).click()
  await p.getByLabel('Título').waitFor()
  await p.locator('.folha .cm-content').click()
  await p.keyboard.press('Control+End')
  await p.keyboard.type('escrevendo agora')
  await apertar()
  await apertar()
  await ate(async () => (await p.locator('.cm-anexo img').count()) === 4)
  await p.keyboard.type(' e segue')
  await p.waitForTimeout(900)
  assert.ok(paginas().some((t) => /escrevendo agora e segue\n!\[\[Foto[^\n]+\n$/.test(t)), paginas().join('\n=====\n'))
  await ate(async () => (await fase()) === 'nada')
  passo('na página aberta, sem brigar com quem digita')

  // Escolher a tela do print.
  await config()
  const tela = p.getByLabel('Tela do print')
  await tela.waitFor()
  assert.equal(await tela.inputValue(), '')
  const ids = await tela.locator('option').evaluateAll((os) => os.map((o) => o.value))
  assert.ok(ids.length > 1)
  await tela.selectOption(ids.at(-1))
  await p.getByText('Sai sempre desta tela').waitFor()
  await p.reload()
  await config()
  await ate(async () => (await tela.inputValue()) === ids.at(-1))
  const [w, h] = (await tela.locator('option').last().innerText()).match(/(\d+) × (\d+)/).slice(1).map(Number)
  await apertar()
  await ate(async () => (await fase()) === 'ouvindo')
  assert.deepEqual(await m.evaluate(() => [innerWidth, innerHeight].map((v) => Math.round(v * devicePixelRatio))), [w, h])
  await apertar()
  await ate(async () => (await fase()) === 'nada')
  // Uma tela que não está mais ligada: avisa e o print continua saindo.
  await p.evaluate(() => localStorage.setItem('gamediary.telaPrint', 'sumiu'))
  await p.reload()
  await config()
  await p.getByText('Não achei a tela escolhida').waitFor()
  if (telas) await p.screenshot({ path: join(telas, 'momento-6-tela.png') })
  await apertar()
  await ate(async () => (await fase()) === 'ouvindo')
  await apertar()
  await ate(async () => (await fase()) === 'nada')
  await tela.selectOption('')
  await p.getByText('Sai da tela em que o jogo estiver').waitFor()
  passo('escolher a tela do print, mesmo se ela sumir')

  // Trocar os atalhos.
  await config()
  await botao('Ctrl Alt Shift F9').click()
  await p.keyboard.press('b')
  await p.getByText('Junte Ctrl ou Alt').waitFor()
  await p.keyboard.press('Control+Alt+Shift+F11')
  await botao('Ctrl Alt Shift F11').waitFor()
  assert.equal(await p.locator('#d-print.erro').count(), 0)
  // O mesmo para os dois não dá: o de anotar continua como estava.
  await p.locator('[aria-describedby="r-anotar d-anotar"]').click()
  await p.keyboard.press('Control+Alt+Shift+F11')
  await p.getByText('Esse atalho já está em uso no Gamediary').waitFor()
  await botao('Ctrl Alt Shift F8').waitFor()
  await botao('Ctrl Alt Shift F8').click()
  await p.keyboard.press('Control+Alt+Shift+F10')
  await botao('Ctrl Alt Shift F10').waitFor()
  if (telas) await p.screenshot({ path: join(telas, 'momento-5-config.png') })
  await p.reload()
  await config()
  await botao('Ctrl Alt Shift F10').waitFor()
  await botao('Ctrl Alt Shift F11').click()
  await p.keyboard.press('Backspace')
  await botao('Desligado').waitFor()
  await botao('Voltar ao original').first().click()
  // Volta ao Ctrl Alt S, ou avisa que ele está ocupado por outro programa.
  await botao('Ctrl Alt S').or(p.getByText('Outro programa já usa esse atalho')).first().waitFor()
  passo('trocar, recusar e desligar o atalho')

  assert.deepEqual(erros, [])
  passo('nenhum erro no console')
} catch (e) {
  if (telas) await p.screenshot({ path: join(telas, 'momento-falha.png') }).catch(() => {})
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
