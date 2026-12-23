import { tx } from './idioma'

export type Qual = 'print' | 'anotar' | 'caderno'
/** No formato do núcleo: `ctrl+alt+KeyS`. Vazio é desligado. */
export const PADRAO: Record<Qual, string> = { print: 'ctrl+alt+KeyS', anotar: 'ctrl+alt+KeyG', caderno: 'ctrl+alt+KeyC' }
export const lerAtalho = (q: Qual) => localStorage.getItem(`gamediary.${q}`) ?? PADRAO[q]
export const guardarAtalho = (q: Qual, a: string) => localStorage.setItem(`gamediary.${q}`, a)

const NOMES: Record<string, string> = { ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', PrintScreen: 'Print Screen', ScrollLock: 'Scroll Lock' }
export const nomeAtalho = (a: string) =>
  a ? a.split('+').map((p) => NOMES[p] ?? p.replace(/^(Key|Digit)/, '')).join(' ') : tx('Desligado')

/** Teclas que não atrapalham o jogo nem a escrita mesmo sozinhas. */
const SOZINHA = /^(F([1-9]|1\d|2[0-4])|PrintScreen|ScrollLock|Pause)$/

/** O atalho que a pessoa apertou, ou nulo se ainda falta uma parte. */
export function doTeclado(e: KeyboardEvent): string | null {
  // O Windows registra pela letra, não pelo lugar da tecla: vale para qualquer teclado.
  const n = e.keyCode
  const tecla = n >= 65 && n <= 90 ? `Key${String.fromCharCode(n)}` : n >= 48 && n <= 57 ? `Digit${n - 48}` : SOZINHA.test(e.code) ? e.code : null
  if (!tecla || e.metaKey) return null
  if (!SOZINHA.test(tecla) && !e.ctrlKey && !e.altKey) return null
  return [e.ctrlKey && 'ctrl', e.altKey && 'alt', e.shiftKey && 'shift', tecla].filter(Boolean).join('+')
}
