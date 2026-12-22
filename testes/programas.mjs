// Jogos de fora da Steam: percebe abrir e fechar, e ignora o que não é jogo.
//   node testes/programas.mjs <gamediary.exe> [pasta das telas]
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const [exe, telas] = process.argv.slice(2)
const base = mkdtempSync(join(tmpdir(), 'gamediary-programas-'))
const cofre = join(base, 'diario')
const dir = join(cofre, 'Jogos', 'Valorant')
for (const d of [join(dir, 'Diário'), join(cofre, 'Anexos'), join(base, 'cfg'), join(base, 'steam'), join(base, 'modelos')]) mkdirSync(d, { recursive: true })
if (telas) mkdirSync(telas, { recursive: true })
writeFileSync(join(base, 'cfg', 'pasta.txt'), cofre)
writeFileSync(join(dir, 'Jogo.md'), '---\nnome: Valorant\nplataforma: PC\nstatus: jogando\n---\n\n')
mkdirSync(join(cofre, 'Jogos', 'Jogo Meu'), { recursive: true })
writeFileSync(join(cofre, 'Jogos', 'Jogo Meu', 'Jogo.md'), '---\nnome: Jogo Meu\nstatus: jogando\n---\n\n')
writeFileSync(join(cofre, 'Foco.md'), '---\njogo: Valorant\ndesde: 2020-01-01T10:00\nmeta: 9\n---\n\n')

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
const pasta = join(dir, 'Diário')
const abertos = (...l) => writeFileSync(join(base, 'steam', 'programas.txt'), l.join('\n'))
const DISCORD = 'Discord.exe|Discord'
const VAVA = 'VALORANT-Win64-Shipping.exe|VALORANT  '
const relogio = p.getByRole('timer')
const naLive = async (nome) => {
  const le = () => JSON.parse(readFileSync(join(base, 'cfg', 'jogando.js'), 'utf8').replace('window.gamediary = ', '')).jogo
  for (let i = 0; i < 60 && le() !== nome; i++) await p.waitForTimeout(100)
  assert.equal(le(), nome)
}

try {
  await botao('Jogar', { exact: true }).waitFor()
  abertos(DISCORD, 'chrome.exe|YouTube', 'Planilha.exe|Contas', 'RiotClientServices.exe|Riot Client')
  await p.waitForTimeout(3500)
  assert.equal(await relogio.count(), 0)
  assert.equal(await p.locator('.aviso').count(), 0)
  passo('Discord, navegador, launcher e outros programas não são jogo')

  abertos(DISCORD, VAVA)
  await relogio.waitFor()
  await p.getByText('Quando você fechar o jogo, eu volto').waitFor()
  await naLive('Valorant')
  await foto('p1-jogando')
  // Fechar e abrir logo em seguida é a mesma sessão.
  abertos(DISCORD)
  await p.waitForTimeout(3000)
  abertos(DISCORD, VAVA)
  await p.waitForTimeout(5000)
  assert.equal(await relogio.count(), 1)
  abertos(DISCORD)
  await p.getByRole('heading', { name: 'O que aconteceu' }).waitFor({ timeout: 12000 })
  await botao('Guardar sessão').click()
  await botao('Jogar', { exact: true }).waitFor()
  assert.equal(readdirSync(pasta).length, 1)
  await naLive('')
  passo('Valorant é percebido sozinho ao abrir e ao fechar')

  // Quem clica em Jogar antes também é acompanhado.
  await botao('Jogar', { exact: true }).first().click()
  await relogio.waitFor()
  await p.waitForTimeout(3000)
  assert.equal(await relogio.count(), 1)
  abertos(VAVA)
  await p.getByText('Quando você fechar o jogo, eu volto').waitFor()
  abertos('')
  await p.getByRole('heading', { name: 'O que aconteceu' }).waitFor({ timeout: 12000 })
  await botao('Não contar esta').click()
  await botao('Jogar', { exact: true }).waitFor()
  passo('Jogar pelo botão e fechar o jogo depois')

  abertos('LeagueClientUx.exe|League of Legends')
  await p.getByRole('heading', { name: 'Registrar League of Legends?' }).waitFor()
  await p.getByText('O jogo da vez é Valorant').waitFor()
  assert.equal(await relogio.count(), 0)
  passo('outro jogo conhecido só lembra do jogo da vez')

  // Jogo que o app não conhece: a pessoa mostra qual é.
  abertos(DISCORD, 'explorer.exe|Pasta', 'MeuJogo.exe|Meu Jogo Indie')
  await botao(/^Guardados/).click()
  await p.locator('nav').getByRole('button', { name: 'Jogo Meu', exact: true }).click()
  await p.locator('main').getByRole('button', { name: /ditar/ }).click()
  await botao('diga qual é o programa').click()
  await p.locator('.programas li').first().waitFor()
  assert.equal(await p.locator('.programas li').count(), 1)
  await foto('p2-escolher')
  await botao(/Meu Jogo Indie/).click()
  await p.getByText('Percebo sozinho quando este jogo').waitFor()
  await foto('p3-ligado')
  await botao('Salvar', { exact: true }).click()
  await p.getByRole('heading', { name: 'Registrar Jogo Meu?' }).waitFor()
  await botao('Agora não').click()
  assert.match(readFileSync(join(cofre, 'Jogos', 'Jogo Meu', 'Jogo.md'), 'utf8'), /programa: MeuJogo\.exe/)
  passo('jogo desconhecido é ligado ao programa certo, sem mostrar o que não é jogo')

  // Fora da Steam, a capa vem da loja do Xbox (usa a internet).
  await p.locator('nav').getByRole('button', { name: 'Valorant', exact: true }).click()
  await p.locator('main').getByRole('button', { name: /ditar/ }).click()
  await botao('Buscar capa').click()
  await foto('p4-busca')
  await p.locator('dialog li button').getByText('VALORANT', { exact: true }).click({ timeout: 20000 })
  await foto('p5-escolhida')
  await p.getByText('Percebo sozinho quando este jogo').waitFor()
  await botao('Salvar', { exact: true }).click()
  await p.locator('dialog').waitFor({ state: 'detached', timeout: 40000 })
  assert.match(readFileSync(join(dir, 'Jogo.md'), 'utf8'), /capa: capa 9NKCCHCFTHV2[^]*fundo: fundo 9NKCCHCFTHV2[^]*cor: \d+/)
  await p.waitForTimeout(500)
  await foto('p6-com-capa')
  passo('capa do Valorant pela loja do Xbox')

  // O jogo fechou enquanto o Gamediary estava fechado.
  await p.locator('nav').getByRole('button', { name: 'Continuar' }).click()
  abertos(VAVA)
  await relogio.waitFor()
  await p.waitForTimeout(500)
  abertos('')
  await p.reload()
  await p.getByRole('heading', { name: 'O que aconteceu' }).waitFor()
  passo('fechou sem o Gamediary ver: pergunta ao reabrir')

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
