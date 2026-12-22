// A interface em inglês: percorre as telas e acusa qualquer texto em português.
//   node testes/idioma.mjs <gamediary.exe> [pasta das telas]
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { EN, ERROS } from '../src/lib/ingles.ts'

const passo = (n) => console.log('ok', n)

// Sem abrir o app: marcas iguais nos dois lados e todo erro do Rust com tradução.
const marcas = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join()
for (const [pt, en] of Object.entries(EN)) assert.equal(marcas(pt), marcas(en), pt)
const rust = new URL('../src-tauri/src/', import.meta.url)
for (const f of readdirSync(rust)) {
  const t = readFileSync(new URL(f, rust), 'utf8').split('#[cfg(test)]')[0]
  for (const l of t.split('\n').filter((l) => /Err\(|map_err|ok_or|erro\("|=> Err|\.to_string\(\)$|format!\("Não/.test(l) && !/eprintln|teste:/.test(l)))
    for (const [, s] of l.matchAll(/"([A-ZÀ-Ú][^"]+ [^"]+)"/g)) assert.ok(ERROS[s.split(': {')[0]], `${f}: sem tradução: ${s}`)
}
passo('dicionário completo')

const [exe, telas] = process.argv.slice(2)
const base = mkdtempSync(join(tmpdir(), 'gamediary-idioma-'))
const cofre = join(base, 'diario')
const dir = join(cofre, 'Jogos', 'Celeste')
for (const d of [join(dir, 'Diário'), join(cofre, 'Jogos', 'Hades'), join(cofre, 'Anexos'), join(base, 'cfg'), join(base, 'steam'), join(base, 'modelos')]) mkdirSync(d, { recursive: true })
if (telas) mkdirSync(telas, { recursive: true })
writeFileSync(join(base, 'cfg', 'pasta.txt'), cofre)
writeFileSync(join(dir, 'Jogo.md'), '---\nnome: Celeste\nstatus: jogando\nplataforma: PC\nproximo: Reach the summit\n---\n\n')
writeFileSync(join(cofre, 'Jogos', 'Hades', 'Jogo.md'), '---\nnome: Hades\nstatus: zerado\nplataforma: Switch\n---\n\n')
const d = new Date()
const hoje = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
writeFileSync(join(dir, 'Diário', '2020-01-01 0001.md'), `---\ndata: ${hoje}T00:01\nminutos: 75\ncomo_foi: boa\ntitulo: First climb\n---\n\nIt was cold.\n- [ ] Try the B side\n- [x] Old one ✅ 2020-01-05\n`)
writeFileSync(join(cofre, 'Foco.md'), '---\njogo: Celeste\ndesde: 2020-01-01T10:00\nmeta: 5\n---\n\n')

const porta = 9200 + Math.floor(Math.random() * 90)
const proc = spawn(exe, {
  env: {
    ...process.env, GAMEDIARY_CONFIG: join(base, 'cfg'), GAMEDIARY_STEAM: join(base, 'steam'), GAMEDIARY_MODELOS: join(base, 'modelos'),
    WEBVIEW2_USER_DATA_FOLDER: join(base, 'wv'),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${porta} --lang=en-US --use-fake-device-for-media-stream --use-fake-ui-for-media-stream`,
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
const botao = (n, o = {}) => p.getByRole('button', { name: n, ...o })
const menu = (n) => p.locator('nav').getByRole('button', { name: n }).click()

const portugues = new Set(Object.entries(EN).filter(([pt, en]) => pt !== en && !pt.includes('{')).map(([pt]) => pt.toLowerCase()))
/** Todo texto e rótulo da tela atual, um por um. */
async function conferir(tela) {
  await p.waitForTimeout(250)
  if (telas) await p.screenshot({ path: join(telas, `${tela}.png`) })
  const textos = await p.evaluate(() => {
    const l = []
    const anda = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (anda.nextNode()) if (!anda.currentNode.parentElement.closest('script,style')) l.push(anda.currentNode.data)
    for (const el of document.querySelectorAll('*')) for (const a of ['aria-label', 'title', 'placeholder', 'alt', 'data-placeholder', 'aria-placeholder']) if (el.hasAttribute(a)) l.push(el.getAttribute(a))
    return l.map((s) => s.trim()).filter(Boolean)
  })
  const ruins = textos.filter((s) => portugues.has(s.toLowerCase()) || /[ãõçáéíóúâêôà]/i.test(s) || /\{\w+\}/.test(s))
  assert.deepEqual(ruins, [], tela)
  passo(tela)
}

try {
  await botao('Play', { exact: true }).waitFor()
  assert.equal(await p.evaluate(() => document.documentElement.lang), 'en-US')
  await conferir('home')
  await menu('Calendar')
  await conferir('calendar')
  await menu('To do')
  await conferir('to-do')
  await botao('Done', { exact: true }).click()
  await conferir('to-do-done')
  await menu('Quick note')
  await conferir('quick-note')
  await p.keyboard.press('Escape')
  await menu('Settings')
  await conferir('settings')
  await menu('Search')
  await conferir('search')
  await p.keyboard.type('zzzz')
  await p.getByText('Nothing with that text').waitFor()
  await p.keyboard.press('Escape')
  await menu('Add game')
  await conferir('add-game')
  await p.keyboard.press('Escape')

  await menu('Celeste')
  await botao('1 done').click()
  await conferir('game')
  await botao('Edit game').click()
  await conferir('edit-game')
  await p.keyboard.press('Escape')
  await botao(/First climb/).click()
  await p.getByLabel('Title').waitFor()
  await p.locator('.folha .cm-content').click()
  await p.keyboard.press('Control+End')
  await p.locator('.folha input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkqGr4DwAD8gHkC2YzWQAAAABJRU5ErkJggg==', 'base64') })
  await p.locator('.cm-anexo img').waitFor()
  await botao('Record audio').click()
  await p.getByText('Recording 0:01').waitFor()
  await conferir('recording')
  await botao('Stop recording').click()
  await p.locator('.tocador').waitFor()
  await conferir('session-page')

  await menu('Continue')
  await botao('Switch games').click()
  await p.getByText('Just in the mood for another').click()
  await conferir('switch')
  await botao("I'll stay with Celeste").click()

  await botao('Play', { exact: true }).click()
  await p.getByRole('timer').waitFor()
  await conferir('playing')
  await botao('I stopped playing').click()
  await p.getByText('I did it').click()
  await p.getByLabel('What happened').fill('Made it.')
  await conferir('wrap-up')
  await botao('Save session').click()
  await p.getByText('Session 2 of 5 saved').waitFor()
  await conferir('saved')
  const notas = readdirSync(join(dir, 'Diário')).map((f) => readFileSync(join(dir, 'Diário', f), 'utf8'))
  assert.ok(notas.some((t) => t.includes('> I set out to: Reach the summit, and I did it\n\nMade it.')))
  assert.ok(notas.some((t) => t.includes('como_foi: boa')))
  passo('a nota sai em inglês e os valores guardados continuam os mesmos')

  await botao('Switch games').click()
  await p.getByText("It's not clicking").click()
  await botao('Change', { exact: true }).last().click()
  await p.getByRole('heading', { name: 'One game at a time' }).waitFor()
  await conferir('pick')
  assert.match(readFileSync(join(cofre, 'Foco.md'), 'utf8'), /stopped Celeste \(not clicking\)/)
  assert.match(readFileSync(join(dir, 'Jogo.md'), 'utf8'), /status: largado/)
  const erro = await p.evaluate(() => window.__TAURI_INTERNALS__.invoke('abrir_sessao', { jogo: 'x', id: 'y' }).catch((e) => e))
  assert.ok(ERROS[erro.split(': ')[0]], erro)

  // Trocar o idioma vale na hora e fica.
  await botao(/^Language/).click()
  await p.getByRole('heading', { name: 'Um jogo por vez' }).waitFor()
  await p.reload()
  await p.getByRole('heading', { name: 'Um jogo por vez' }).waitFor()
  await botao(/^Idioma/).click()
  await p.getByRole('heading', { name: 'One game at a time' }).waitFor()
  passo('trocar o idioma e lembrar da escolha')
  assert.deepEqual(erros, [])
} catch (e) {
  if (telas) await p.screenshot({ path: join(telas, 'falha.png') }).catch(() => {})
  console.error('erros na página:', erros)
  throw e
} finally {
  clearTimeout(limite)
  await nav.close().catch(() => {})
  proc.kill()
}
process.exit(0)
