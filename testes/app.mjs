// Abre o app de verdade num diário temporário e percorre o uso do dia a dia.
//   node testes/app.mjs <gamediary.exe> [pasta das capturas de tela]
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const [exe, telas] = process.argv.slice(2)
const base = mkdtempSync(join(tmpdir(), 'gamediary-'))
const cofre = join(base, 'diario')
mkdirSync(cofre)
mkdirSync(join(base, 'cfg'))
// Steam de mentira: nada é aberto no PC de quem testa.
const steam = join(base, 'steam')
mkdirSync(join(steam, 'steamapps'), { recursive: true })
mkdirSync(join(steam, 'userdata', '1', 'config'), { recursive: true })
const agora = Math.floor(Date.now() / 1000)
const biblioteca = [
  [367520, 'Hollow Knight', 340, 95], [504230, 'Celeste', 610, 4], [753640, 'Outer Wilds', 0, null],
  [1145360, 'Hades', 1900, 12], [632470, 'Disco Elysium', 95, 210], [413150, 'Stardew Valley', 12, 400],
]
for (const [id, nome] of biblioteca)
  writeFileSync(join(steam, 'steamapps', `appmanifest_${id}.acf`), `"AppState"\n{\n"appid" "${id}"\n"name" "${nome}"\n}\n`)
writeFileSync(
  join(steam, 'userdata', '1', 'config', 'localconfig.vdf'),
  `"UserLocalConfigStore" { "Software" { "Valve" { "Steam" { "apps" { ${biblioteca
    .filter((b) => b[3] !== null)
    .map(([id, , min, dias]) => `"${id}" { "Playtime" "${min}" "LastPlayed" "${agora - dias * 86400}" }`)
    .join(' ')} } } } } }`,
)
const abrirNaSteam = (id) => writeFileSync(join(steam, 'rodando.txt'), String(id))
writeFileSync(join(base, 'cfg', 'pasta.txt'), cofre)
if (telas) mkdirSync(telas, { recursive: true })

const porta = 9300 + Math.floor(Math.random() * 500)
const proc = spawn(exe, {
  env: {
    ...process.env,
    GAMEDIARY_CONFIG: join(base, 'cfg'),
    GAMEDIARY_STEAM: steam,
    WEBVIEW2_USER_DATA_FOLDER: join(base, 'wv'),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${porta} --lang=pt-BR --use-fake-device-for-media-stream --use-fake-ui-for-media-stream`,
  },
  stdio: 'inherit',
})
const limite = setTimeout(() => (console.error('passou de 90 s'), proc.kill(), process.exit(1)), 90_000)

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
const foto = async (n) => telas && (await p.waitForTimeout(350), await p.screenshot({ path: join(telas, `${n}.png`) }))
const ler = (...x) => readFileSync(join(cofre, ...x), 'utf8')
// waitForFunction depende de eval, que a CSP do app bloqueia (e deve bloquear).
const ate = async (f) => {
  for (let i = 0; i < 80; i++) {
    if (await p.evaluate(f)) return
    await p.waitForTimeout(100)
  }
  throw new Error(`não aconteceu: ${f}`)
}
// O que o overlay da live leria.
const naLive = async (nome) => {
  const le = () => JSON.parse(readFileSync(join(base, 'cfg', 'jogando.js'), 'utf8').replace('window.gamediary = ', ''))
  for (let i = 0; i < 60 && le().jogo !== nome; i++) await new Promise((r) => setTimeout(r, 100))
  assert.equal(le().jogo, nome)
  assert.ok(Math.abs(Date.now() - le().quando) < 60_000)
}
const passo = (n) => console.log('ok', n)
const botao = (n, o = {}) => p.getByRole('button', { name: n, ...o })

try {
  // Escolher: três opções com motivo, nunca a lista toda.
  await p.getByRole('heading', { name: 'Um jogo por vez' }).waitFor()
  await ate(() => document.querySelectorAll('.tres button').length === 3)
  await ate(() => [...document.querySelectorAll('.tres img')].every((i) => i.complete))
  await foto('01-escolha')
  const tres = await p.locator('.tres strong').allTextContents()
  assert.deepEqual(tres, ['Celeste', 'Hollow Knight', 'Stardew Valley'])
  assert.match(await p.locator('.tres').innerText(), /10 h 10 jogadas, há 4 dias[\s\S]*5 h 40 jogadas/)
  await botao('Outros três').click()
  assert.notDeepEqual(await p.locator('.tres strong').allTextContents(), tres)
  await p.getByLabel('Procurar pelo nome').fill('hollow')
  await botao(/^Hollow Knight/).click()
  await p.getByLabel('Por onde você começa').fill('Chegar na Cidade das Lágrimas')
  await foto('02-combinado')
  await botao('Vai ser esse').click()
  await botao('Jogar', { exact: true }).waitFor({ timeout: 40000 })
  await ate(() => document.querySelector('.arte')?.naturalWidth > 0)
  assert.match(ler('Jogos', 'Hollow Knight', 'Jogo.md'), /steam: 367520[\s\S]*capa: [\s\S]*cor: \d+[\s\S]*proximo: Chegar na Cidade/)
  assert.match(ler('Foco.md'), /jogo: Hollow Knight[\s\S]*comecei Hollow Knight, 3 sessões/)
  await foto('03-inicio')
  passo('escolha entre três e combinado, com capa da Steam')

  // Jogar: um clique, o tempo só conta com o jogo aberto, e o app volta sozinho no fim.
  await botao('Jogar', { exact: true }).click()
  await p.getByRole('timer').waitFor()
  assert.equal(await p.locator('nav').count(), 0)
  await naLive('Hollow Knight')
  await p.getByLabel('Lembrou de algo').fill('Vídeo da lore https://www.youtube.com/watch?v=lore')
  await p.keyboard.press('Enter')
  await p.getByLabel('Lembrou de algo').fill('Comprar o mapa')
  await p.keyboard.press('Enter')
  await p.getByText('Comprar o mapa').waitFor()
  assert.equal(await p.getByText('Vídeo da lore').count(), 0)
  await foto('04-jogando')
  await p.evaluate(() => {
    const k = 'gamediary.sessao'
    const r = JSON.parse(localStorage.getItem(k))
    localStorage.setItem(k, JSON.stringify({ ...r, desde: r.desde - 42 * 60000 }))
  })
  await p.reload()
  await p.getByRole('timer').getByText(/^0:42:/).waitFor()
  abrirNaSteam(0)
  await p.getByRole('heading', { name: 'O que aconteceu' }).waitFor({ timeout: 15000 })
  await naLive('')
  passo('fechar o jogo na Steam abre o fim da sessão')

  await p.getByText('Em parte').click()
  await p.getByLabel('O que aconteceu').fill('Achei o elevador, mas morri na volta.')
  await botao('Gravar áudio').click()
  await p.waitForTimeout(1300)
  await botao('Parar de gravar').click()
  await p.locator('.tocador').waitFor()
  await p.reload()
  assert.match(await p.getByLabel('O que aconteceu').innerText(), /^Achei o elevador, mas morri na volta\./)
  await p.locator('.tocador').waitFor()
  await botao('Comprar o mapa').click()
  await foto('05-fim')
  await botao('Guardar sessão').click()
  await p.getByText('1 de 3 sessões').waitFor()
  assert.equal(await p.getByLabel('Próximo passo').inputValue(), 'Comprar o mapa')
  await p.getByText('Vídeo da lore').waitFor()
  await foto('06-depois')
  const primeira = readdirSync(join(cofre, 'Jogos', 'Hollow Knight', 'Diário'))[0]
  assert.match(
    ler('Jogos', 'Hollow Knight', 'Diário', primeira),
    /minutos: 42\n---\n\n> Fui para: Chegar na Cidade das Lágrimas, e consegui em parte\n\nAchei o elevador, mas morri na volta\.\n!\[\[Audio .*\.webm\]\]\n$/,
  )
  passo('fim da sessão vira página, com rascunho a salvo e links só depois')

  // Abrir outro jogo lembra do combinado; abrir o jogo da vez pela Steam começa a sessão.
  abrirNaSteam(1145360)
  await p.getByRole('heading', { name: 'Registrar Hades?' }).waitFor()
  await p.getByText('O jogo da vez é Hollow Knight').waitFor()
  assert.equal(await p.getByRole('timer').count(), 0)
  abrirNaSteam(367520)
  await p.getByRole('timer').waitFor()
  await botao('Cancelar sessão').click()
  abrirNaSteam(0)
  passo('lembrete ao abrir outro jogo e início automático')

  await p.locator('nav').getByRole('button', { name: 'Hollow Knight', exact: true }).click()
  await p.getByRole('heading', { name: 'Hollow Knight', level: 1 }).waitFor()
  await p.getByLabel('O que você quer fazer nesse jogo').fill('Achar o mapa do Ninho Profundo https://www.youtube.com/watch?v=x')
  await p.keyboard.press('Enter')
  await p.getByText('Achar o mapa do Ninho Profundo').waitFor()
  await p.locator('.notas .cm-content').click()
  await p.keyboard.type('Build de **mago**: Alma Xamã')

  await botao('Escrever', { exact: true }).click()
  await p.getByLabel('Título').fill('Cidade das Lágrimas')
  await p.getByLabel('Minutos').fill('95')
  await botao('Boa', { exact: true }).click()
  assert.match(ler('Jogos', 'Hollow Knight', 'Jogo.md'), /Build de \*\*mago\*\*: Alma Xamã/)
  passo('anotação gravada ao trocar de tela')

  await p.locator('.texto .cm-content').click()
  await p.keyboard.type('# Sentei no banco e chovia\nMatei os **Cavaleiros Vigias** na oitava tentativa. Parecido com [[Hollow Knight]] de ontem.\n')
  await botao('Checklist').click()
  await p.keyboard.type('Voltar com o pulo duplo')
  await p.keyboard.press('Enter')
  await p.keyboard.type('Comprar a lanterna')
  await p.keyboard.press('Enter')
  await p.keyboard.press('Enter')
  await p.locator('.texto .caixa').first().click()
  await ate(() => document.querySelector('.texto .cm-feita'))
  await p.keyboard.press('Control+End')
  const png = Buffer.from(
    (await p.evaluate(() => {
      const c = document.createElement('canvas')
      c.width = 960
      c.height = 400
      const x = c.getContext('2d')
      x.fillStyle = '#27405c'
      x.fillRect(0, 0, 960, 400)
      x.fillStyle = '#9fc3dd'
      for (let i = 0; i < 90; i++) x.fillRect((i * 137) % 960, (i * 71) % 400, 2, 28)
      return c.toDataURL('image/png').split(',')[1]
    })),
    'base64',
  )
  await p.locator('.folha input[type=file]').setInputFiles({ name: 'chuva.png', mimeType: 'image/png', buffer: png })
  await ate(() => document.querySelector('.cm-anexo img')?.naturalWidth === 960)
  passo('foto na nota')

  await botao('Gravar áudio').click()
  await p.getByText('Gravando 0:02').waitFor()
  await botao('Parar de gravar').click()
  await ate(() => /^0:0[1-4]$/.test(document.querySelector('.tocador .tempo')?.textContent ?? ''))
  await botao('Tocar').click()
  await botao('Pausar').waitFor()
  await botao('Pausar').click()
  passo('áudio gravado, com duração, tocando')
  await foto('11-pagina')

  // Sai gravando: o áudio não pode se perder.
  await botao('Gravar áudio').click()
  await p.getByText('Gravando 0:01').waitFor()
  await p.locator('nav').getByRole('button', { name: 'Hollow Knight', exact: true }).click()
  await p.getByRole('heading', { name: 'Hollow Knight', level: 1 }).waitFor()
  const diario = join('Jogos', 'Hollow Knight', 'Diário')
  const arq = readdirSync(join(cofre, diario)).find((a) => a !== primeira)
  const nota = ler(diario, arq)
  assert.match(nota, /^---\ndata: \d{4}-\d\d-\d\dT\d\d:\d\d\ntitulo: Cidade das Lágrimas\nminutos: 95\ncomo_foi: boa\n---\n\n# Sentei/)
  assert.match(nota, /- \[x\] Voltar com o pulo duplo ✅ \d{4}-\d\d-\d\d\n- \[ \] Comprar a lanterna\n/)
  assert.equal(nota.match(/!\[\[Audio .*?\.webm\]\]/g).length, 2)
  for (const m of nota.matchAll(/!\[\[(.+?)\]\]/g)) assert.ok(existsSync(join(cofre, 'Anexos', m[1])), m[1])
  passo('nota em Markdown no disco')
  await foto('12-jogo')

  await p.getByLabel('Comprar a lanterna').click()
  await p.getByText('2 feitas').waitFor()
  assert.match(ler(diario, arq), /- \[x\] Comprar a lanterna ✅/)
  passo('checklist do diário marcada pela página do jogo')

  await botao('Adicionar jogo').click()
  await p.getByLabel('Nome').fill('Celeste')
  await botao('Adicionar', { exact: true }).click()
  await p.getByRole('heading', { name: 'Celeste', level: 1 }).waitFor()
  assert.match(ler('Jogos', 'Celeste', 'Jogo.md'), /status: quero jogar/)
  await botao('Anotar rápido').click()
  const d = p.getByRole('dialog')
  await d.getByLabel('Uma dica, um link').fill('Trilha que todo mundo recomenda https://exemplo.com/a')
  await d.getByLabel('Jogo').selectOption({ label: 'Caixa de entrada' })
  await d.getByRole('button', { name: 'Anotar' }).click()
  await d.waitFor({ state: 'detached' })
  await p.locator('nav').getByRole('button', { name: /Para fazer/ }).click()
  await foto('13-fazer')
  await p.getByLabel('Mover para um jogo').selectOption({ label: 'Celeste' })
  await p.getByLabel('Mover para um jogo').waitFor({ state: 'detached' })
  assert.match(ler('Jogos', 'Celeste', 'Para fazer.md'), /- \[ \] Trilha que todo mundo/)
  assert.equal(ler('Caixa de entrada.md').trim(), '')
  passo('captura rápida e mover para o jogo')

  await p.keyboard.press('Control+k')
  await p.getByRole('combobox', { name: 'Buscar no diário' }).fill('vigias')
  await p.getByRole('option', { name: /Cidade das Lágrimas/ }).waitFor()
  await foto('14-busca')
  await p.keyboard.press('Enter')
  await ate(() => document.querySelector('.titulo')?.value === 'Cidade das Lágrimas')
  passo('busca')

  // Trocar passa por uma pausa, que se pode atravessar.
  await p.locator('nav').getByRole('button', { name: 'Celeste', exact: true }).click()
  await botao('Jogar este').click()
  await p.getByRole('heading', { name: 'Antes de sair de Hollow Knight' }).waitFor()
  assert.ok(await botao('Trocar', { exact: true }).last().isDisabled())
  await p.getByText('Só bateu vontade de outro').click()
  await foto('07-troca')
  await botao('Fico com Hollow Knight').click()
  await p.getByText('2 de 3 sessões').waitFor()
  await botao('Escrever no diário').click()
  await p.getByLabel('Minutos').fill('30')
  await p.locator('nav').getByRole('button', { name: 'Continuar' }).click()
  await p.getByRole('heading', { name: 'Combinado cumprido' }).waitFor()
  await foto('08-cumprido')
  await botao('Mais 5 sessões').click()
  await p.getByText('0 de 5 sessões').waitFor()
  passo('pausa antes de trocar, combinado cumprido e renovado')

  // Console: capa da loja, mas nada abre no PC, e dá para registrar depois.
  await botao('Adicionar jogo').click()
  await p.getByLabel('Nome').fill('hades')
  await p.getByLabel('Plataforma').fill('PlayStation 5')
  await botao('Buscar capa').click()
  await botao('Hades', { exact: true }).click({ timeout: 20000 })
  await p.getByText('sem abrir nada no PC').waitFor()
  await botao('Adicionar', { exact: true }).click()
  await p.getByRole('heading', { name: 'Hades', level: 1 }).waitFor({ timeout: 40000 })
  const rodando = readFileSync(join(steam, 'rodando.txt'), 'utf8')
  await botao('Jogar este').click()
  await botao('Só hoje, sem trocar').click()
  await p.getByRole('timer').waitFor()
  assert.equal(readFileSync(join(steam, 'rodando.txt'), 'utf8'), rodando)
  await botao('Cancelar sessão').click()
  await botao(/^Guardados/).click()
  await p.locator('nav').getByRole('button', { name: 'Hades', exact: true }).click()
  await botao('Já joguei').click()
  await p.getByLabel('Quando foi').fill('2026-01-15T22:10')
  await p.getByLabel('Minutos jogados').fill('90')
  await p.getByLabel('O que aconteceu').fill('Joguei no sofá')
  await foto('15-ja-joguei')
  await botao('Guardar sessão').click()
  await p.getByRole('heading', { name: 'O que aconteceu' }).waitFor({ state: 'detached' })
  const noConsole = ler('Jogos', 'Hades', 'Diário', readdirSync(join(cofre, 'Jogos', 'Hades', 'Diário'))[0])
  assert.match(noConsole, /data: 2026-01-15T22:10\nminutos: 90\n[\s\S]*Joguei no sofá/)
  await p.getByText('0 de 5 sessões').waitFor()
  passo('jogo de console e sessão registrada depois')

  await p.locator('nav').getByRole('button', { name: 'Hollow Knight', exact: true }).click()
  await p.setViewportSize({ width: 860, height: 700 }).catch(() => {})
  await foto('09-estreito')
  await p.locator('nav').getByRole('button', { name: 'Continuar' }).click()
  await foto('10-inicio-estreito')
  await p.locator('nav').getByRole('button', { name: 'Hollow Knight', exact: true }).click()

  // Liga e desliga o início com o Windows, com um nome só do teste no registro.
  const noRegistro = () => {
    try {
      return execFileSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'Gamediary (teste)'], { encoding: 'utf8', stdio: 'pipe' })
    } catch {
      return ''
    }
  }
  const ateRegistro = async (f) => {
    for (let i = 0; i < 40 && !f(noRegistro()); i++) await p.waitForTimeout(100)
    assert.ok(f(noRegistro()), noRegistro())
  }
  const config = () => p.locator('nav').getByRole('button', { name: 'Configurações' }).click()
  await config()
  await p.getByText('Versão 0.').waitFor()
  await foto('19-config')
  const inicio = p.getByLabel('Abrir com o Windows')
  assert.equal(await inicio.isChecked(), false)
  await inicio.check()
  await ateRegistro((r) => /"[^"]+gamediary\.exe" --escondido/i.test(r))
  await inicio.uncheck()
  await ateRegistro((r) => r === '')
  passo('abrir com o Windows liga e desliga')

  // Tema: segue o Windows até a pessoa escolher, e a escolha fica.
  const fundo = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor)
  await p.setViewportSize({ width: 1320, height: 860 }).catch(() => {})
  await p.getByText('Claro', { exact: true }).click()
  assert.equal(await fundo(), 'rgb(251, 250, 248)')
  await p.locator('nav').getByRole('button', { name: 'Hollow Knight', exact: true }).click()
  await foto('20-claro-jogo')
  await p.locator('nav').getByRole('button', { name: 'Continuar' }).click()
  await foto('21-claro-inicio')
  await p.locator('nav').getByRole('button', { name: 'Calendário' }).click()
  await p.locator('.lista').getByRole('button', { name: /^Cidade das Lágrimas/ }).click()
  await foto('22-claro-pagina')
  await p.reload()
  await config()
  assert.ok(await p.getByRole('radio', { name: 'Claro' }).isChecked())
  await p.getByText('Escuro', { exact: true }).click()
  assert.equal(await fundo(), 'rgb(26, 26, 27)')
  await foto('23-escuro-config')
  await p.locator('nav').getByRole('button', { name: 'Hollow Knight', exact: true }).click()
  await foto('24-escuro-jogo')
  passo('tema claro e escuro')

  // Sem sessão, vale o jogo aberto na Steam, mesmo fora do diário.
  abrirNaSteam(1145360)
  await naLive('Hades')
  passo('jogo aberto aparece para o overlay')

  // Fecha a janela no X logo depois de digitar, antes do salvamento automático.
  await p.locator('.notas .cm-content').click()
  await p.keyboard.press('Control+End')
  await p.keyboard.type(' ultima palavra')
  const visivel = () => p.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:window|is_visible', { label: 'main' }))
  assert.equal(await visivel(), true)
  execFileSync('powershell', ['-NoProfile', '-Command', `[void](Get-Process -Id ${proc.pid}).CloseMainWindow()`])
  for (let i = 0; i < 80 && (await visivel()); i++) await new Promise((r) => setTimeout(r, 100))
  assert.equal(await visivel(), false)
  assert.match(ler('Jogos', 'Hollow Knight', 'Jogo.md'), /Alma Xamã ultima palavra$/)
  // Escondido na bandeja, continua vendo os jogos.
  abrirNaSteam(504230)
  await naLive('Celeste')
  passo('o X esconde na bandeja e o app continua vendo os jogos')

  // O Sair da bandeja encerra de verdade.
  const saiu = new Promise((r) => proc.once('exit', r))
  await p.evaluate(() => void window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'sair', payload: null }))
  await Promise.race([saiu, new Promise((_, r) => setTimeout(() => r(new Error('o app não encerrou')), 8000).unref())])
  await naLive('')
  passo('sair encerra e limpa o overlay')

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
