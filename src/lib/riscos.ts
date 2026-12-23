// Os riscos por cima de uma foto: caneta, círculo e seta, em pixels da própria foto.
export type Ferramenta = 'caneta' | 'circulo' | 'seta'
export type Ponto = [x: number, y: number]
export interface Risco { ferramenta: Ferramenta; cor: string; pontos: Ponto[] }

/** A grossura acompanha a foto: o risco parece o mesmo num recorte e numa tela 4K. */
export const grossura = (largura: number, altura: number) => Math.max(3, Math.max(largura, altura) / 240)

/** Um clique sem arrastar é um ponto de caneta, mas não um círculo nem uma seta. */
export function vale({ ferramenta, pontos }: Risco, g: number) {
  const [a, b] = [pontos[0], pontos[pontos.length - 1]]
  return ferramenta === 'caneta' || Math.hypot(b[0] - a[0], b[1] - a[1]) > g * 2
}

/** Os caminhos do risco, no formato do SVG. A seta tem dois: a haste e a ponta. */
export function tracos({ ferramenta, pontos }: Risco, g: number): string[] {
  const n = (v: number) => v.toFixed(1)
  const linha = (ps: Ponto[]) => `M${ps.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}`
  const [x, y] = pontos[0]
  const [fx, fy] = pontos[pontos.length - 1]
  if (ferramenta === 'circulo') {
    const [e, d, meio] = [Math.min(x, fx), Math.max(x, fx), (y + fy) / 2]
    const raio = `${n((d - e) / 2)} ${n(Math.abs(fy - y) / 2)} 0 0 1`
    return [`M${n(e)} ${n(meio)}A${raio} ${n(d)} ${n(meio)}A${raio} ${n(e)} ${n(meio)}Z`]
  }
  if (ferramenta === 'caneta') return [linha(pontos.length > 1 ? pontos : [pontos[0], pontos[0]])]
  const rumo = Math.atan2(fy - y, fx - x)
  const ponta = Math.min(g * 5, Math.hypot(fx - x, fy - y) * 0.6)
  const lado = (l: number): Ponto => [fx - ponta * Math.cos(rumo + l), fy - ponta * Math.sin(rumo + l)]
  return [linha([[x, y], [fx, fy]]), linha([lado(-0.5), [fx, fy], lado(0.5)])]
}

const CHAVE = 'gamediary.riscos'
const MAXIMO = 60
/** Uma foto riscada: de qual original ela saiu, o tamanho e os riscos, para se desenharem de novo. */
export interface Riscada { de: string; w: number; h: number; riscos: Risco[] }
function guardados(): [string, Riscada][] {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}
export const riscosDe = (nome: string) => guardados().find(([n]) => n === nome)?.[1] ?? null
/** Só enfeite: a foto riscada já está inteira no disco. Sem espaço, ela apenas aparece pronta. */
export function guardarRiscos(nome: string, r: Riscada) {
  // Riscar uma já riscada soma por cima do mesmo original.
  const antes = riscosDe(r.de)
  const todos = antes ? { ...antes, riscos: [...antes.riscos, ...r.riscos] } : r
  try {
    localStorage.setItem(CHAVE, JSON.stringify([...guardados(), [nome, todos]].slice(-MAXIMO), (_, v) => (typeof v === 'number' ? Math.round(v) : v)))
  } catch {
    localStorage.removeItem(CHAVE)
  }
}

export function desenhar(c: CanvasRenderingContext2D, riscos: Risco[], g: number) {
  c.lineCap = c.lineJoin = 'round'
  for (const r of riscos) {
    const p = new Path2D(tracos(r, g).join(''))
    // Um contorno escuro por baixo, para aparecer em mapa claro e em mapa escuro.
    c.strokeStyle = 'rgb(0 0 0 / 0.55)'
    c.lineWidth = g * 1.6
    c.stroke(p)
    c.strokeStyle = r.cor
    c.lineWidth = g
    c.stroke(p)
  }
}
