<script lang="ts">
  import { tx } from '../lib/idioma'
  import { onMount } from 'svelte'
  import type { Gravacao } from '../lib/audio'
  import { app } from '../lib/estado.svelte'

  let { gravacao }: { gravacao: Gravacao } = $props()
  const seg = $derived(Math.max(0, Math.floor((app.agora - gravacao.comecou) / 1000)))
  let tela: HTMLCanvasElement
  let aviso = $state('')

  const PASSO = 60
  const LARGO = 3
  const VAO = 2
  // Abaixo disto é o silêncio de um microfone desligado, não de um quarto quieto.
  const SILENCIO = 0.0005
  /** Em decibéis, como o ouvido percebe: fala baixa já aparece, grito não estoura. */
  const altura = (pico: number) => Math.min(1, Math.max(0, (20 * Math.log10(pico || 1e-6) + 52) / 46))

  onMount(() => {
    const picos: number[] = []
    let ouviu = false
    let ultimo = Date.now()
    const x = tela.getContext('2d')!
    // setInterval e não o relógio da animação: a pessoa pode pedir menos movimento.
    const id = setInterval(() => {
      const medido = gravacao.pico()
      const pico = medido ?? 0
      // Depois da primeira fala, só o zero absoluto é suspeito: pensar em silêncio é normal.
      if (medido === null || pico > (ouviu ? 0 : SILENCIO)) {
        ultimo = Date.now()
        ouviu ||= medido !== null
      }
      const calado = Date.now() - ultimo
      aviso = !ouviu && calado > 3000
        ? (gravacao.microfone ? tx('Não estou ouvindo nada em {mic}. Veja se o microfone está mudo', { mic: gravacao.microfone }) : tx('Não estou ouvindo nada. Veja se o microfone está mudo'))
        : ouviu && calado > 10_000 ? tx('Sem som há um tempo. Se você está falando, veja o microfone') : ''
      const { clientWidth: w, clientHeight: h } = tela
      const d = devicePixelRatio
      if (tela.width !== Math.round(w * d) || tela.height !== Math.round(h * d)) {
        tela.width = Math.round(w * d)
        tela.height = Math.round(h * d)
      }
      const cabem = Math.ceil(w / (LARGO + VAO))
      picos.push(altura(pico))
      if (picos.length > cabem) picos.splice(0, picos.length - cabem)
      x.setTransform(d, 0, 0, d, 0, 0)
      x.clearRect(0, 0, w, h)
      x.fillStyle = getComputedStyle(tela).color
      x.beginPath()
      for (let i = 0; i < cabem; i++) {
        // O som novo entra pela direita; onde ainda não houve, fica a linha de pontos.
        const alto = Math.max(LARGO, (picos[picos.length - 1 - i] ?? 0) * h)
        x.roundRect(w - (i + 1) * (LARGO + VAO) + VAO, (h - alto) / 2, LARGO, alto, LARGO / 2)
      }
      x.fill()
    }, PASSO)
    return () => clearInterval(id)
  })
</script>

<div class="onda">
  <div class="linha">
    <canvas class={{ calado: aviso }} bind:this={tela} aria-hidden="true"></canvas>
    <span class="num">{tx('Gravando {tempo}', { tempo: `${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, '0')}` })}</span>
  </div>
  <p class="meta" role="status">{aviso}</p>
</div>

<style>
  .onda { flex: 1; min-width: 0; margin-left: 12px; }
  .linha { display: flex; align-items: center; gap: 12px; height: 36px; }
  canvas { flex: 1; min-width: 0; width: 0; height: 32px; color: var(--acento); }
  .calado { color: var(--apagado); }
  .num { color: var(--erro); font-size: 14px; min-width: 104px; text-align: right; }
  .meta { color: var(--texto); }
</style>
