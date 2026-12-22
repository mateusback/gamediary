import { EN, ERROS } from './ingles.ts'

export type Frase = keyof typeof EN
export type Idioma = 'pt' | 'en'

const CHAVE = 'gamediary.idioma'
const salvo = localStorage.getItem(CHAVE)

/** Segue o Windows até a pessoa escolher. Vale até recarregar a página, então nenhuma tela precisa acompanhar a troca. */
export const idioma: Idioma =
  salvo === 'pt' || salvo === 'en' ? salvo : navigator.language.toLowerCase().startsWith('pt') ? 'pt' : 'en'
export const LOCAL = idioma === 'pt' ? 'pt-BR' : 'en-US'

/** O texto no idioma da interface. Uma frase sem tradução não passa no `npm run check`. */
export function tx(frase: Frase, valores: Record<string, string | number> = {}): string {
  return (idioma === 'pt' ? frase : EN[frase]).replace(/\{(\w+)\}/g, (m, k: string) => String(valores[k] ?? m))
}

/** Erro do núcleo em Rust; o detalhe técnico depois dos dois-pontos fica como veio. */
export function txErro(erro: string) {
  if (idioma === 'pt') return erro
  if (ERROS[erro]) return ERROS[erro]
  const [inicio, ...resto] = erro.split(': ')
  return ERROS[inicio] ? [ERROS[inicio], ...resto].join(': ') : erro
}

export function trocarIdioma() {
  localStorage.setItem(CHAVE, idioma === 'pt' ? 'en' : 'pt')
  location.reload()
}
