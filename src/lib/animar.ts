export const MOLA = 'linear(0, 0.009, 0.035 2.1%, 0.141 4.4%, 0.723 12.9%, 0.938 16.7%, 1.017 19.4%, 1.067 22.6%, 1.071 26.4%, 1.012 38.4%, 0.993 47.4%, 1)'
export const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Leva o elemento de outro lugar da tela até o dele. Com `direction: 'reverse'`, faz o caminho de volta. */
export function voar(e: Element, de: DOMRect, o: KeyframeAnimationOptions) {
  const g = e.getBoundingClientRect()
  const x = de.left + de.width / 2 - g.left - g.width / 2
  const y = de.top + de.height / 2 - g.top - g.height / 2
  const a = e.animate(
    [{ transform: `translate(${x}px, ${y}px) scale(${de.width / g.width}) rotate(3deg)` }, { transform: 'none' }],
    calmo() ? { ...o, duration: 1 } : o,
  )
  return a.finished.then(() => {}, () => {})
}
