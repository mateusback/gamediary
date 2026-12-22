// A nota como folha: foto, áudio, texto e checklist na ordem da pessoa.
//   node testes/folha.mjs <gamediary.exe> [pasta das telas]
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const [exe, telas] = process.argv.slice(2)
const base = mkdtempSync(join(tmpdir(), 'gamediary-folha-'))
const cofre = join(base, 'diario')
const dir = join(cofre, 'Jogos', 'Celeste')
for (const d of [join(dir, 'Diário'), join(cofre, 'Anexos'), join(base, 'cfg'), join(base, 'steam'), join(base, 'modelos')]) mkdirSync(d, { recursive: true })
if (telas) mkdirSync(telas, { recursive: true })
writeFileSync(join(base, 'cfg', 'pasta.txt'), cofre)
writeFileSync(join(dir, 'Jogo.md'), '---\nnome: Celeste\nstatus: jogando\n---\n\n')
writeFileSync(join(cofre, 'Foco.md'), '---\njogo: Celeste\ndesde: 2020-01-01T10:00\nmeta: 9\n---\n\n')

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
const cena = async (cor, w = 900, h = 420) =>
  Buffer.from(await p.evaluate(([cor, w, h]) => {
    const c = document.createElement('canvas')
    c.width = w; c.height = h
    const x = c.getContext('2d')
    x.fillStyle = cor; x.fillRect(0, 0, w, h)
    x.fillStyle = 'rgba(255,255,255,.35)'
    for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(i * 180 - 60, h); x.lineTo(i * 180 + 60, h * 0.35); x.lineTo(i * 180 + 180, h); x.fill() }
    return c.toDataURL('image/png').split(',')[1]
  }, [cor, w, h]), 'base64')
const arquivos = async (...l) => Promise.all(l.map(async ([n, cor]) => ({ name: `${n}.png`, mimeType: 'image/png', buffer: await cena(cor) })))
const escolher = async (...l) => p.locator('.folha input[type=file]').setInputFiles(await arquivos(...l))
/** Cola ou solta de verdade, com DataTransfer, no elemento dado. */
const entregar = async (tipo, alvo, l, texto = '') => {
  const fs = (await arquivos(...l)).map((f) => ({ nome: f.name, b64: f.buffer.toString('base64') }))
  await alvo.evaluate((el, [tipo, fs, texto]) => {
    const dt = new DataTransfer()
    for (const f of fs) dt.items.add(new File([Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0))], f.nome, { type: 'image/png' }))
    if (texto) dt.setData('text/plain', texto)
    const r = el.getBoundingClientRect()
    el.dispatchEvent(tipo === 'paste'
      ? new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })
      : new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }))
  }, [tipo, fs, texto])
}
const ed = p.locator('.folha .cm-content')
const pasta = join(dir, 'Diário')
let atual = ''
const novaPagina = async () => {
  const antes = readdirSync(pasta)
  await p.locator('nav').getByRole('button', { name: 'Celeste', exact: true }).click()
  await botao('Escrever', { exact: true }).click()
  await p.getByLabel('Título').waitFor()
  atual = readdirSync(pasta).find((f) => !antes.includes(f))
  await ed.click()
}
const nomes = new Map()
const cru = () => readFileSync(join(pasta, atual), 'utf8').split('---\n').slice(2).join('---\n').replace(/^\n/, '')
/** O corpo no disco, com os nomes dos anexos trocados por F1, F2... na ordem em que nasceram. */
const corpo = () => cru().replace(/!\[\[(Foto|Audio)[^\]]*\]\]/g, (m) => {
  if (!nomes.has(m)) nomes.set(m, `${m[3]}${[...nomes.values()].filter((v) => v[0] === m[3]).length + 1}`)
  return nomes.get(m)
})
const ate = async (esperado) => {
  for (let i = 0; i < 50; i++) {
    if (corpo().trimEnd() === esperado) return
    await p.waitForTimeout(100)
  }
  assert.equal(corpo().trimEnd(), esperado)
}
const ateBater = async (re) => {
  for (let i = 0; i < 50 && !re.test(corpo()); i++) await p.waitForTimeout(100)
  assert.match(corpo(), re)
}
const fotos = async (n) => {
  for (let i = 0; i < 80 && (await p.locator('.folha .cm-anexo img').count()) !== n; i++) await p.waitForTimeout(100)
  assert.equal(await p.locator('.folha .cm-anexo img').count(), n)
  await p.waitForTimeout(150)
}
const img = (i) => p.locator('.folha .cm-anexo').nth(i)

try {
  await botao('Jogar', { exact: true }).waitFor()
  await novaPagina()
  await p.keyboard.type('Antes de tudo')
  await escolher(['um', '#3b5b7a'])
  await fotos(1)
  await p.keyboard.type('Entre as duas')
  await entregar('paste', ed, [['dois', '#7a4b3b']])
  await fotos(2)
  await p.keyboard.type('Depois das duas')
  corpo()
  await ate('Antes de tudo\nF1\nEntre as duas\nF2\nDepois das duas')
  await foto('f1-pagina')
  passo('texto, foto, texto, foto, texto, na ordem escrita')

  // Digitou e o diário recarregou: nada do que foi escrito pode voltar atrás.
  await p.keyboard.type(' e mais')
  await p.waitForTimeout(900)
  await p.evaluate(() => window.dispatchEvent(new Event('focus')))
  await p.waitForTimeout(600)
  await p.keyboard.type('!')
  await ate('Antes de tudo\nF1\nEntre as duas\nF2\nDepois das duas e mais!')
  await p.locator('nav').getByRole('button', { name: 'Celeste', exact: true }).click()
  await p.locator('.notas .cm-content').click()
  await p.keyboard.type('![[inexistente.png]]')
  await p.keyboard.press('Enter')
  await p.keyboard.type('nota nova')
  await p.waitForTimeout(900)
  await p.evaluate(() => window.dispatchEvent(new Event('focus')))
  await p.waitForTimeout(600)
  assert.match(await p.locator('.notas .cm-content').innerText(), /nota nova/)
  assert.match(readFileSync(join(dir, 'Jogo.md'), 'utf8'), /nota nova/)
  passo('voltar para a janela não apaga o que foi escrito')

  // Só com teclado: antes, entre e depois de duas fotos seguidas.
  nomes.clear()
  await novaPagina()
  await escolher(['a', '#334'], ['b', '#433'])
  await fotos(2)
  corpo()
  await p.keyboard.press('Control+Home')
  await p.keyboard.type('X')
  await p.keyboard.press('ArrowDown')
  await p.keyboard.press('End')
  await p.keyboard.type('Y')
  await p.keyboard.press('Control+End')
  await p.keyboard.type('Z')
  await ate('X\nF1\nY\nF2\nZ')
  passo('duas de uma vez, em ordem, e escrita em volta pelo teclado')

  // Só com mouse: as beiradas da foto.
  nomes.clear()
  await novaPagina()
  await escolher(['a', '#334'], ['b', '#433'])
  await fotos(2)
  corpo()
  await img(0).locator('.acima').click()
  await p.keyboard.type('X')
  await img(0).locator('.abaixo').click()
  await p.keyboard.type('Y')
  await ate('X\nF1\nY\nF2')
  // Clicar na foto seleciona, e digitar não a apaga.
  await img(0).locator('img').click()
  assert.equal(await p.locator('.cm-marcada').count(), 1)
  await p.keyboard.type('W')
  await ate('X\nF1\nW\nY\nF2')
  await foto('f2-marcada')
  passo('escrita em volta pelo mouse, e digitar com a foto marcada não a apaga')

  // Apagar em dois tempos e desfazer.
  await p.keyboard.press('Home')
  await p.keyboard.press('Backspace')
  await ate('X\nF1\nW\nY\nF2')
  assert.equal(await p.locator('.cm-marcada').count(), 1)
  await p.keyboard.press('Backspace')
  await ate('X\nW\nY\nF2')
  await p.keyboard.press('Control+z')
  await ate('X\nF1\nW\nY\nF2')
  await img(1).hover()
  await img(1).getByRole('button', { name: 'Tirar' }).click()
  await ate('X\nF1\nW\nY')
  await p.keyboard.press('Control+z')
  await ate('X\nF1\nW\nY\nF2')
  passo('apagar pede duas vezes, e desfazer devolve só a foto')

  // Mover: botões, teclado e arraste.
  await img(1).hover()
  await img(1).getByRole('button', { name: 'Subir foto' }).click()
  await ate('X\nF1\nW\nF2\nY')
  await p.keyboard.press('Alt+ArrowUp')
  await ate('X\nF1\nF2\nW\nY')
  await p.keyboard.press('Control+z')
  await ate('X\nF1\nW\nF2\nY')
  await p.locator('.folha .cm-line').first().scrollIntoViewIfNeeded()
  const linha = async (i) => p.locator('.folha .cm-line').nth(i).boundingBox()
  const arrastar = async (de, para, foto1) => {
    await p.mouse.move(...de)
    await p.mouse.down()
    await p.mouse.move(de[0], (de[1] + para[1]) / 2, { steps: 4 })
    await p.mouse.move(...para, { steps: 4 })
    if (foto1) await foto(foto1)
  }
  const f1 = await img(0).locator('img').boundingBox()
  const x = await linha(0)
  await arrastar([f1.x + 200, f1.y + 100], [x.x + 200, x.y + 2], 'f3-arrastando')
  await p.mouse.up()
  await ate('F1\nX\nW\nF2\nY')
  await p.keyboard.press('Control+z')
  await ate('X\nF1\nW\nF2\nY')
  // Um parágrafo, pela alça; e Esc desiste.
  await p.locator('.folha .cm-line').first().scrollIntoViewIfNeeded()
  const t = await linha(0)
  await p.mouse.move(t.x + 40, t.y + 10)
  const alca = await p.locator('.cm-alca').boundingBox()
  const w = await linha(2)
  await arrastar([alca.x + 14, alca.y + 14], [alca.x + 14, w.y + w.height - 2])
  await p.keyboard.press('Escape')
  await p.mouse.up()
  await ate('X\nF1\nW\nF2\nY')
  await p.mouse.move(t.x + 40, t.y + 10)
  await arrastar([alca.x + 14, alca.y + 14], [alca.x + 14, w.y + w.height - 2])
  await p.mouse.up()
  await ate('F1\nW\nX\nF2\nY')
  assert.equal(readdirSync(join(cofre, 'Anexos')).filter((f) => f.startsWith('Foto')).length, 6)
  passo('mover por botão, teclado e arraste, com Esc para desistir')

  // Soltar em cima de uma foto, no meio do texto, e texto vindo do Word.
  nomes.clear()
  await novaPagina()
  await p.keyboard.type('comeco fim')
  for (let i = 0; i < 4; i++) await p.keyboard.press('ArrowLeft')
  await entregar('paste', ed, [['meio', '#264']])
  await fotos(1)
  corpo()
  await p.keyboard.type('o ')
  await ate('comeco\nF1\no fim')
  await entregar('drop', img(0).locator('img'), [['x', '#642'], ['y', '#246'], ['z', '#624']])
  await fotos(4)
  await ateBater(/^comeco\n(F1\nF2\nF3\nF4|F2\nF3\nF4\nF1)\n+o fim\n*$/)
  await p.keyboard.press('Control+End')
  await entregar('paste', ed, [['retrato', '#111']], ' do Word')
  await p.waitForTimeout(400)
  await ateBater(/o fim do Word\n*$/)
  passo('soltar sobre a foto, dividir o texto e colar do Word')

  // Checklist e áudio na mesma folha; o áudio entra onde a gravação começou.
  nomes.clear()
  await novaPagina()
  await p.keyboard.type('Linha um')
  await botao('Gravar áudio').click()
  await p.getByText('Gravando aqui').waitFor()
  await p.getByText('Gravando 0:01').waitFor()
  await foto('f4-gravando')
  await botao('Parar de gravar').click()
  await p.locator('.folha .tocador').waitFor()
  await botao('Checklist').click()
  await p.keyboard.type('Voltar la')
  await ate('Linha um\nA1\n- [ ] Voltar la')
  // Clicar no tocador com o cursor no áudio e pedir checklist não estraga a linha dele.
  await botao('Tocar').click()
  await botao('Pausar').click()
  passo('áudio e checklist na folha')

  // Foto lenta: sair da página espera por ela.
  nomes.clear()
  await novaPagina()
  await p.keyboard.type('Lenta')
  await p.evaluate(() => {
    const f = File.prototype.arrayBuffer
    Blob.prototype.arrayBuffer = File.prototype.arrayBuffer = async function () { await new Promise((r) => setTimeout(r, 1200)); return f.call(this) }
  })
  await escolher(['lenta', '#555'])
  await p.getByText('Guardando a foto').waitFor()
  await p.locator('nav').getByRole('button', { name: 'Continuar' }).click()
  await botao('Jogar', { exact: true }).waitFor()
  await ate('Lenta\nF1')
  passo('sair no meio espera a foto')

  // Recortar e colar uma foto no fim de uma frase, e acento composto encostado nela.
  nomes.clear()
  await novaPagina()
  await escolher(['r', '#357'])
  await fotos(1)
  corpo()
  await p.keyboard.type('frase')
  await img(0).locator('img').click()
  await p.keyboard.press('Control+x')
  await p.locator('.folha .cm-line').last().click()
  await p.keyboard.press('End')
  await p.keyboard.press('Control+v')
  await p.keyboard.type('depois')
  await ateBater(/^\n?frase\nF1\ndepois\n*$/)
  const cdp = await p.context().newCDPSession(p)
  await img(0).locator('img').click()
  await p.keyboard.press('ArrowRight')
  await cdp.send('Input.imeSetComposition', { text: '~', selectionStart: 1, selectionEnd: 1 })
  await cdp.send('Input.imeSetComposition', { text: 'ã', selectionStart: 1, selectionEnd: 1 })
  await cdp.send('Input.insertText', { text: 'ã' })
  await p.waitForTimeout(100)
  await p.keyboard.type('o')
  await ateBater(/^\n?frase\nF1\não\ndepois\n*$/)
  await img(0).locator('img').click()
  await cdp.send('Input.imeSetComposition', { text: '~', selectionStart: 1, selectionEnd: 1 })
  await cdp.send('Input.imeSetComposition', { text: 'é', selectionStart: 1, selectionEnd: 1 })
  await cdp.send('Input.insertText', { text: 'é' })
  await p.waitForTimeout(100)
  await p.keyboard.type('s')
  await ateBater(/^\n?frase\nF1\nés\não\ndepois\n*$/)
  passo('recortar e colar foto, e acento encostado nela')

  // Falar e escrever ao mesmo tempo, mover, e parar de jogar no meio: nada se perde.
  nomes.clear()
  await p.locator('nav').getByRole('button', { name: 'Continuar' }).click()
  await botao('Jogar', { exact: true }).click()
  await botao('Ver minhas anotações').click()
  await novaPagina()
  await p.keyboard.type('um')
  await p.keyboard.press('Enter')
  await p.keyboard.type('dois')
  await botao('Gravar áudio').click()
  await p.keyboard.type(' junto')
  await p.getByText('Gravando 0:01').waitFor()
  await p.keyboard.press('Alt+ArrowUp')
  await p.keyboard.press('Control+End')
  await p.keyboard.type(' e o fim')
  await botao('Parei de jogar').click()
  await p.getByRole('heading', { name: 'O que aconteceu' }).waitFor()
  assert.match(corpo(), /^dois\nA1\njunto\num e o fim\n*$/)
  await botao('Não contar esta').click()
  passo('falar escrevendo, e parar de jogar guarda áudio e texto da página aberta')

  // Notas do jogo: painel estreito.
  await p.locator('nav').getByRole('button', { name: 'Celeste', exact: true }).click()
  await p.locator('.notas .cm-content').click()
  await p.keyboard.press('Control+End')
  const som = readdirSync(join(cofre, 'Anexos')).find((f) => f.startsWith('Audio'))
  const retrato = readdirSync(join(cofre, 'Anexos')).find((f) => f.startsWith('Foto'))
  await p.keyboard.type(`\n![[${som}]]\n![[${retrato}]]`)
  await p.waitForTimeout(400)
  const [lado, notas] = await p.evaluate(() => [document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth, document.querySelector('.notas').offsetWidth])
  assert.ok(lado && notas <= 320, `notas com ${notas}px`)
  await p.locator('.notas .cm-anexo').last().hover()
  await foto('f7-notas')
  passo('notas do jogo cabem no painel')

  // Fim da sessão: a mesma folha.
  nomes.clear()
  nomes.clear()
  await p.locator('nav').getByRole('button', { name: 'Continuar' }).click()
  await botao('Jogar', { exact: true }).click()
  await botao('Parei de jogar').click()
  await p.locator('.folha .cm-focused').waitFor()
  await p.keyboard.type('Cheguei no cume')
  await foto('f5-fim-simples')
  await entregar('paste', ed, [['um', '#3b5b7a']])
  await fotos(1)
  await p.keyboard.type('A parte dificil')
  // Colar com o foco em outro campo também entra na folha.
  await p.locator('#proximo').focus()
  await entregar('paste', p.locator('#proximo'), [['dois', '#7a4b3b']])
  await fotos(2)
  await p.keyboard.type('Final')
  await p.waitForTimeout(300)
  const visivel = await p.evaluate(() => [...document.querySelectorAll('.folha .cm-line')].at(-1).getBoundingClientRect().bottom <= document.querySelector('.folha .barra').getBoundingClientRect().top)
  assert.ok(visivel, 'a linha digitada ficou atrás da barra')
  await foto('f6-fim')
  await p.reload()
  await fotos(2)
  await p.keyboard.press('Tab')
  assert.equal(await p.evaluate(() => document.activeElement.textContent.trim()), 'Gravar áudio')
  await p.keyboard.press('Shift+Tab')
  const antes = readdirSync(pasta)
  await p.keyboard.press('Control+Enter')
  await botao('Jogar', { exact: true }).waitFor()
  const novas = readdirSync(pasta).filter((f) => !antes.includes(f))
  assert.equal(novas.length, 1)
  atual = novas[0]
  await ate('Cheguei no cume\nF1\nA parte dificil\nF2\nFinal')
  passo('fim da sessão: mesma folha, rascunho, Tab e Ctrl+Enter')

  // Rascunho da versão anterior, com os anexos separados.
  const velha = readdirSync(join(cofre, 'Anexos')).find((f) => f.startsWith('Foto'))
  await botao('Já joguei').click()
  await p.getByRole('heading', { name: 'O que aconteceu' }).waitFor()
  await p.evaluate((velha) => {
    const k = 'gamediary.sessao'
    const r = JSON.parse(localStorage.getItem(k))
    r.fim = { ...r.fim, texto: 'De antes', anexos: [velha] }
    localStorage.setItem(k, JSON.stringify(r))
  }, velha)
  await p.reload()
  await fotos(1)
  const tem = readdirSync(pasta)
  await botao('Guardar sessão').click()
  await botao('Jogar', { exact: true }).waitFor()
  atual = readdirSync(pasta).find((f) => !tem.includes(f))
  assert.equal(cru().trimEnd(), `De antes\n![[${velha}]]`)
  passo('rascunho antigo não perde a foto')

  assert.deepEqual(erros.filter((e) => !/500|404|ERR_/.test(e)), [])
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
