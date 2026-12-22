export const STATUS = [
  ['jogando', 'Jogando'],
  ['quero jogar', 'Quero jogar'],
  ['pausado', 'Pausado'],
  ['zerado', 'Zerado'],
  ['largado', 'Larguei'],
] as const
export const nomeStatus = (s: string) => STATUS.find(([v]) => v === s)?.[1] ?? s

/** Nestas o PC consegue abrir o jogo e contar o tempo; nas outras, não. */
const NO_PC = ['', 'pc', 'steam deck', 'windows']
export const noPC = (plataforma: string | null) => NO_PC.includes((plataforma ?? '').trim().toLowerCase())

export function duracao(min: number) {
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

export const diaISO = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const dataHora = (d: Date) =>
  `${diaISO(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

export function dataCurta(iso: string) {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number)
  if (!a || !m || !d) return iso
  return `${d} ${MESES[m - 1]}${a === new Date().getFullYear() ? '' : ` ${a}`}`
}

export function faz(iso: string) {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number)
  if (!a || !m || !d) return ''
  const hoje = new Date()
  const dias = Math.round(
    (Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()) - Date.UTC(a, m - 1, d)) / 864e5,
  )
  if (dias <= 0) return 'hoje'
  if (dias === 1) return 'ontem'
  if (dias < 14) return `há ${dias} dias`
  if (dias < 60) return `há ${Math.round(dias / 7)} semanas`
  if (dias < 365) return `há ${Math.round(dias / 30)} meses`
  return dataCurta(iso)
}

/** Página escrita sem jogar não conta como sessão, igual ao combinado. */
export const joguei = (s: { minutos: number }) => s.minutos > 0

/** O que ficou numa página sem texto: "1 áudio e 2 fotos". */
export const deixou = (s: { audios: number; fotos: string[] }) =>
  [s.audios && plural(s.audios, 'áudio', 'áudios'), s.fotos.length && plural(s.fotos.length, 'foto', 'fotos')].filter(Boolean).join(' e ')

export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

export function dominio(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
