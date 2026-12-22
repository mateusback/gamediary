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

function caminho({ ferramenta, pontos }: Risco, g: number) {
  const p = new Path2D()
  const [x, y] = pontos[0]
  const [fx, fy] = pontos[pontos.length - 1]
  if (ferramenta === 'circulo') p.ellipse((x + fx) / 2, (y + fy) / 2, Math.abs(fx - x) / 2, Math.abs(fy - y) / 2, 0, 0, Math.PI * 2)
  else {
    p.moveTo(x, y)
    if (ferramenta === 'caneta') for (const q of pontos) p.lineTo(...q)
    else {
      p.lineTo(fx, fy)
      const rumo = Math.atan2(fy - y, fx - x)
      const ponta = Math.min(g * 5, Math.hypot(fx - x, fy - y) * 0.6)
      for (const lado of [-0.5, 0.5]) {
        p.moveTo(fx, fy)
        p.lineTo(fx - ponta * Math.cos(rumo + lado), fy - ponta * Math.sin(rumo + lado))
      }
    }
  }
  return p
}

export function desenhar(c: CanvasRenderingContext2D, riscos: Risco[], g: number) {
  c.lineCap = c.lineJoin = 'round'
  for (const r of riscos) {
    const p = caminho(r, g)
    // Um contorno escuro por baixo, para aparecer em mapa claro e em mapa escuro.
    c.strokeStyle = 'rgb(0 0 0 / 0.55)'
    c.lineWidth = g * 1.6
    c.stroke(p)
    c.strokeStyle = r.cor
    c.lineWidth = g
    c.stroke(p)
  }
}
