import { idioma, tx, type Frase } from './idioma'
export const STATUS = [
  ['jogando', tx('Jogando')],
  ['quero jogar', tx('Quero jogar')],
  ['pausado', tx('Pausado')],
  ['zerado', tx('Zerado')],
  ['largado', tx('Larguei')],
] as const
export const nomeStatus = (s: string) => STATUS.find(([v]) => v === s)?.[1] ?? s

/** Nestas o PC consegue abrir o jogo e contar o tempo; nas outras, não. */
const NO_PC = ['', 'pc', 'steam deck', 'windows']
export const noPC = (plataforma: string | null) => NO_PC.includes((plataforma ?? '').trim().toLowerCase())

export function duracao(min: number) {
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  if (idioma === 'en') return m ? `${h}h ${m}m` : `${h}h`
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`
}

/** 1:02:03, para o tempo que está correndo. */
export function relogio(ms: number) {
  const s = Math.floor(ms / 1000)
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n, i) => (i ? String(n).padStart(2, '0') : n)).join(':')
}

const MESES = idioma === 'pt'
  ? ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
  : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export const diaISO = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const dataHora = (d: Date) =>
  `${diaISO(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

export function dataCurta(iso: string) {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number)
  if (!a || !m || !d) return iso
  const esteAno = a === new Date().getFullYear()
  if (idioma === 'en') return `${MESES[m - 1]} ${d}${esteAno ? '' : `, ${a}`}`
  return `${d} ${MESES[m - 1]}${esteAno ? '' : ` ${a}`}`
}

export function faz(iso: string) {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number)
  if (!a || !m || !d) return ''
  const hoje = new Date()
  const dias = Math.round(
    (Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()) - Date.UTC(a, m - 1, d)) / 864e5,
  )
  if (dias <= 0) return tx('hoje')
  if (dias === 1) return tx('ontem')
  if (dias < 14) return tx('há {n} dias', { n: dias })
  if (dias < 60) return tx('há {n} semanas', { n: Math.round(dias / 7) })
  if (dias < 365) return tx('há {n} meses', { n: Math.round(dias / 30) })
  return dataCurta(iso)
}

/** Página escrita sem jogar não conta como sessão, igual ao combinado. */
export const joguei = (s: { minutos: number }) => s.minutos > 0

/** O que ficou numa página sem texto: "1 áudio e 2 fotos". */
export const deixou = (s: { audios: number; fotos: string[] }) =>
  [s.audios && plural(s.audios, 'áudio', 'áudios'), s.fotos.length && plural(s.fotos.length, 'foto', 'fotos')].filter(Boolean).join(` ${tx('e')} `)

export const plural = (n: number, um: Frase, varios: Frase) => `${n} ${tx(n === 1 ? um : varios)}`

export function dominio(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
