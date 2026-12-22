// Refaz as imagens do README: abre o app de verdade num diário de demonstração.
// Precisa de internet, para as capas e as fotos da loja da Steam.
//   node testes/prints.mjs <gamediary.exe> [pasta de saída, docs/img se vazio]
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const [exe, saida = 'docs/img'] = process.argv.slice(2)
const base = mkdtempSync(join(tmpdir(), 'gamediary-prints-'))
const cofre = join(base, 'Gamediary')
const steam = join(base, 'steam')
for (const d of [saida, join(cofre, 'Anexos'), join(base, 'cfg'), join(base, 'modelos'), join(steam, 'steamapps'), join(steam, 'userdata', '1', 'config')])
  mkdirSync(d, { recursive: true })
writeFileSync(join(base, 'cfg', 'pasta.txt'), cofre)

const JOGOS = [
  [367520, 'Hollow Knight', 340, 2], [504230, 'Celeste', 1130, 45], [413150, 'Stardew Valley', 12, 400],
  [1145360, 'Hades', 900, 60], [753640, 'Outer Wilds', 0, null], [632470, 'Disco Elysium', 95, 210],
]
for (const [id, nome] of JOGOS)
  writeFileSync(join(steam, 'steamapps', `appmanifest_${id}.acf`), `"AppState"\n{\n"appid" "${id}"\n"name" "${nome}"\n}\n`)
const s = Math.floor(Date.now() / 1000)
writeFileSync(join(steam, 'userdata', '1', 'config', 'localconfig.vdf'),
  `"UserLocalConfigStore" { "Software" { "Valve" { "Steam" { "apps" { ${JOGOS.filter((j) => j[3] !== null)
    .map(([id, , min, dias]) => `"${id}" { "Playtime" "${min}" "LastPlayed" "${s - dias * 86400}" }`).join(' ')} } } } } }`)

const porta = 9600 + Math.floor(Math.random() * 90)
const proc = spawn(exe, {
  env: {
    ...process.env, GAMEDIARY_CONFIG: join(base, 'cfg'), GAMEDIARY_STEAM: steam, GAMEDIARY_MODELOS: join(base, 'modelos'),
    WEBVIEW2_USER_DATA_FOLDER: join(base, 'wv'),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${porta} --use-fake-device-for-media-stream --use-fake-ui-for-media-stream`,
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
p.setDefaultTimeout(10000)
const cdp = await p.context().newCDPSession(p)
const janela = (height) => cdp.send('Emulation.setDeviceMetricsOverride', { width: 1200, height, deviceScaleFactor: 1.5, mobile: false })
await janela(780)
const foto = async (nome, altura = 780) => {
  await janela(altura)
  await p.mouse.move(1, 1)
  await p.waitForTimeout(700)
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'webp', quality: 90 })
  writeFileSync(join(saida, `${nome}.webp`), Buffer.from(data, 'base64'))
  console.log('ok', nome)
}
const botao = (n, o = {}) => p.getByRole('button', { name: n, ...o })
const menu = (n) => p.locator('nav').getByRole('button', { name: n, exact: true }).click()
const invocar = (c, a) => p.evaluate(([c, a]) => window.__TAURI_INTERNALS__.invoke(c, a), [c, a])
const tema = async (t) => {
  await p.evaluate((t) => localStorage.setItem('gamediary.tema', t), t)
  await p.reload()
}
/** A loja da Steam às vezes responde 503 por uns segundos. */
const baixar = async (url) => {
  for (let i = 0; ; i++) {
    const r = await fetch(url)
    if (r.ok) return r
    if (i === 3) throw new Error(`${r.status} em ${url}`)
    await new Promise((ok) => setTimeout(ok, 2000))
  }
}
const dois = (n) => String(n).padStart(2, '0')
const ha = (n) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`
}
const pagina = (jogo, dias, hora, min, titulo, humor, corpo) =>
  writeFileSync(join(cofre, 'Jogos', jogo, 'Diário', `${ha(dias)} ${hora.replace(':', '')}.md`),
    `---\ntitulo: ${titulo}\ndata: ${ha(dias)}T${hora}\nminutos: ${min}\ncomo_foi: ${humor}\n---\n\n${corpo}\n`)

try {
  await p.getByRole('heading', { name: 'Um jogo por vez' }).waitFor()
  await tema('escuro')
  await p.locator('.tres img').nth(2).waitFor()
  await p.waitForTimeout(2500)
  await foto('pick')

  const status = { 'Hollow Knight': 'jogando', Celeste: 'zerado', 'Stardew Valley': 'pausado', Hades: 'zerado' }
  await Promise.all(JOGOS.filter((j) => status[j[1]]).map(async ([id, nome]) => {
    const artes = await invocar('steam_artes', { id })
    await invocar('criar_jogo', { dados: { nome, status: status[nome], plataforma: 'PC', steam: id, programa: null, ...artes } })
    mkdirSync(join(cofre, 'Jogos', nome, 'Diário'), { recursive: true })
  }))
  const telas = (await (await baixar('https://store.steampowered.com/api/appdetails?appids=367520')).json())['367520'].data.screenshots
  await Promise.all([[0, 'Foto 1.jpg'], [3, 'Foto 2.jpg']].map(async ([i, n]) =>
    writeFileSync(join(cofre, 'Anexos', n), Buffer.from(await (await baixar(telas[i].path_full)).arrayBuffer()))))

  const HK = 'Hollow Knight'
  pagina(HK, 9, '20:40', 85, 'Primeira descida', 'tranquilo', 'Cheguei em Dirtmouth e já desci o poço. O mapa só aparece quando acho o cartógrafo.')
  pagina(HK, 6, '21:10', 70, 'Por um fio', 'boa', '![[Foto 1.jpg]]\nSobrou uma máscara. Corri para o banco com o coração na mão.')
  pagina(HK, 2, '21:30', 95, 'Hornet, na sétima tentativa', 'inesquecível', 'Parei de atacar no susto e comecei a esperar a vez. Aí ela caiu.')
  for (const [d, h, m, t, c] of [[13, '22:00', 60, 'Colheita', 'tranquilo'], [16, '19:30', 45, 'Dia de chuva', 'tranquilo'], [20, '20:00', 80, 'Primeiro inverno', 'boa'], [27, '21:00', 90, 'Mina', 'boa']])
    pagina('Stardew Valley', d, h, m, t, c, 'Reguei tudo e fui dormir cedo.')
  for (const [d, m, t, c] of [[45, 130, 'O cume', 'inesquecível'], [48, 75, 'Quase lá', 'tensa'], [53, 110, 'Templo', 'travado'], [59, 90, 'Hotel', 'boa'], [66, 60, 'Começo', 'boa']])
    pagina('Celeste', d, '21:00', m, t, c, 'Mais uma tela, só mais uma.')
  for (const [d, m, t] of [[60, 50, 'Escapei'], [70, 95, 'Elísio'], [74, 60, 'Asfódelos']]) pagina('Hades', d, '22:00', m, t, 'boa', 'Mais uma fuga.')
  writeFileSync(join(cofre, 'Jogos', HK, 'Para fazer.md'),
    '- [ ] Comprar a lanterna na loja\n- [ ] Voltar no baú atrás da parede quebrada\n- [ ] Falar com o cartógrafo\n- [ ] Lore de Hallownest https://www.youtube.com/watch?v=UAO2urG23S4\n')
  await invocar('definir_proximo', { id: HK, passo: 'Achar a entrada da Cidade das Lágrimas' })
  writeFileSync(join(cofre, 'Foco.md'), `---\njogo: ${HK}\ndesde: ${ha(9)}T20:00\nmeta: 5\nsessoes_antes: 0\n---\n\n`)

  // O mesmo lugar nos dois temas, para o README seguir o do leitor.
  await tema('claro')
  await botao('Jogar', { exact: true }).waitFor()
  await foto('home-light')
  await tema('escuro')
  await botao('Jogar', { exact: true }).waitFor()
  await foto('home-dark')

  // A página completa, escrita pelo próprio app.
  await botao('Escrever no diário').click()
  await p.getByLabel('Título').fill('Entrei na mina errada')
  await p.getByLabel('Minutos').fill('75')
  await botao('Emocionante').click()
  await p.locator('.folha .cm-content').click()
  await p.keyboard.type('Fui procurar a cidade e saí numa mina de cristal. **Me perdi e adorei.**\n')
  await p.locator('.folha input[type=file]').setInputFiles(join(cofre, 'Anexos', 'Foto 2.jpg'))
  await p.locator('.folha .cm-anexo img').waitFor()
  await botao('Gravar áudio').click()
  await p.getByText('Gravando 0:04').waitFor()
  await botao('Parar de gravar').click()
  await p.locator('.folha .tocador').waitFor()
  await botao('Checklist').click()
  await p.keyboard.type('Voltar com o pulo duplo')
  await p.keyboard.press('Enter')
  await p.keyboard.type('Comprar o mapa daqui')
  await p.waitForTimeout(900)
  await p.locator('main').evaluate((m) => m.scrollTo(0, 0))
  await foto('page', 940)

  await menu('Calendário')
  await foto('calendar')
  await menu(HK)
  await foto('game')

  await menu('Continuar')
  await botao('Jogar', { exact: true }).click()
  await p.getByRole('timer').waitFor()
  await p.evaluate(() => {
    const k = 'gamediary.sessao'
    const r = JSON.parse(localStorage.getItem(k))
    localStorage.setItem(k, JSON.stringify({ ...r, desde: r.desde - 42 * 60000 }))
  })
  await p.reload()
  await p.getByRole('timer').waitFor()
  await foto('playing', 830)
  writeFileSync(join(steam, 'rodando.txt'), '0')
  await p.getByRole('heading', { name: 'O que aconteceu' }).waitFor({ timeout: 20000 })
  await p.getByText('Em parte').click()
  await botao('Tensa').click()
  // Ao fechar o jogo a janela vem para a frente, e uma tecla de quem está no PC pode cair nela.
  const contou = 'Achei o elevador, mas morri na volta e perdi tudo.'
  const passo = 'Pegar o que deixei perto do elevador'
  await p.getByLabel('Por onde você começa da próxima vez').fill(passo)
  await p.locator('.folha .cm-content').fill(contou)
  await foto('wrap-up', 860)
  assert.equal((await p.locator('.folha .cm-content').innerText()).trim(), contou)
  assert.equal(await p.getByLabel('Por onde você começa da próxima vez').inputValue(), passo)
  await botao('Não contar esta').click()
} catch (e) {
  await foto('falha').catch(() => {})
  throw e
} finally {
  clearTimeout(limite)
  await nav.close().catch(() => {})
  proc.kill()
}
process.exit(0)
