<script lang="ts">
  import { tx } from '../lib/idioma'
  import { onMount } from 'svelte'
  import { altura, desenharOnda, type Gravacao } from '../lib/audio'
  import { app } from '../lib/estado.svelte'

  let { gravacao }: { gravacao: Gravacao } = $props()
  const seg = $derived(Math.max(0, Math.floor((app.agora - gravacao.comecou) / 1000)))
  let tela: HTMLCanvasElement
  let aviso = $state('')

  const PASSO = 60
  // Abaixo disto é o silêncio de um microfone desligado, não de um quarto quieto.
  const SILENCIO = 0.0005

  onMount(() => {
    const picos: number[] = []
    let ouviu = false
    let ultimo = Date.now()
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
      picos.push(altura(pico))
      desenharOnda(tela, picos)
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
