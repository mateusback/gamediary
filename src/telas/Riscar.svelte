<script lang="ts">
  import { tx } from '../lib/idioma'
  import { onMount } from 'svelte'
  import Circle from '@lucide/svelte/icons/circle'
  import MoveUpRight from '@lucide/svelte/icons/move-up-right'
  import Pencil from '@lucide/svelte/icons/pencil'
  import Undo from '@lucide/svelte/icons/undo-2'
  import { api } from '../lib/api'
  import { anexo, app, tentar } from '../lib/estado.svelte'
  import { desenhar, grossura, guardarRiscos, vale, type Ferramenta, type Ponto, type Risco } from '../lib/riscos'

  let { nome, trocar }: { nome: string; trocar: (novo: string) => void } = $props()

  const FERRAMENTAS = [['caneta', tx('Caneta'), Pencil], ['circulo', tx('Círculo'), Circle], ['seta', tx('Seta'), MoveUpRight]] as const
  const CORES = [['#ff3b3b', tx('Vermelho')], ['#ffd60a', tx('Amarelo')], ['#35c8ff', tx('Azul')], ['#ffffff', tx('Branco')]] as const

  let ferramenta = $state<Ferramenta>('circulo')
  let cor = $state<string>(CORES[0][0])
  let riscos = $state.raw<Risco[]>([])
  let atual = $state.raw<Risco | null>(null)
  let foto = $state.raw<ImageBitmap | null>(null)
  let salvando = $state(false)
  /** Pediu para fechar com riscos por guardar. */
  let saindo = $state(false)
  let fundo = $state<HTMLCanvasElement>()
  let tela = $state<HTMLCanvasElement>()

  const g = $derived(foto ? grossura(foto.width, foto.height) : 1)
  const fechar = () => (app.riscar = null)

  onMount(() => {
    let saiu = false
    void tentar(async () => {
      const r = await fetch(anexo(nome)).catch(() => null)
      const f = r?.ok ? await createImageBitmap(await r.blob()).catch(() => null) : null
      if (saiu) return f?.close()
      if (!f) throw new Error(tx('Não consegui abrir a foto'))
      foto = f
    }).then((deu) => { if (!deu && !saiu) fechar() })
    return () => {
      saiu = true
      foto?.close()
    }
  })
  $effect(() => { if (foto) fundo?.getContext('2d')?.drawImage(foto, 0, 0) })
  $effect(() => {
    const c = tela?.getContext('2d')
    if (!c || !foto) return
    c.clearRect(0, 0, foto.width, foto.height)
    desenhar(c, atual ? [...riscos, atual] : riscos, g)
  })

  function ponto(e: PointerEvent): Ponto {
    const r = tela!.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * tela!.width, ((e.clientY - r.top) / r.height) * tela!.height]
  }
  function comecar(e: PointerEvent) {
    if (e.button !== 0 || atual || salvando) return
    e.preventDefault()
    tela!.setPointerCapture(e.pointerId)
    saindo = false
    atual = { ferramenta, cor, pontos: [ponto(e)] }
  }
  function seguir(e: PointerEvent) {
    if (!atual) return
    const novos = atual.ferramenta === 'caneta' ? (e.getCoalescedEvents?.() ?? []).map(ponto) : []
    if (!novos.length) novos.push(ponto(e))
    atual = { ...atual, pontos: atual.ferramenta === 'caneta' ? [...atual.pontos, ...novos] : [atual.pontos[0], novos[novos.length - 1]] }
  }
  function soltar() {
    if (atual && vale(atual, g)) riscos = [...riscos, atual]
    atual = null
  }
  const desfazer = () => { if (!atual && !salvando) riscos = riscos.slice(0, -1) }

  function tecla(e: KeyboardEvent) {
    // Anotar rápido pode ter aberto por cima.
    if (app.captura || !e.ctrlKey || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'z') return
    e.preventDefault()
    desfazer()
  }
  function cancelar(e: Event) {
    if (!riscos.length && !salvando) return
    e.preventDefault()
    saindo = !salvando
  }
  function sair() {
    if (riscos.length) saindo = true
    else fechar()
  }

  async function salvar() {
    if (salvando || !foto || !riscos.length) return
    salvando = true
    await tentar(async () => {
      const c = document.createElement('canvas')
      c.width = foto!.width
      c.height = foto!.height
      const x = c.getContext('2d')!
      x.drawImage(foto!, 0, 0)
      desenhar(x, riscos, g)
      // Só o JPEG não tem transparência a perder.
      const jpg = /\.jpe?g$/i.test(nome)
      const b = await new Promise<Blob | null>((r) => c.toBlob(r, jpg ? 'image/jpeg' : 'image/png', 0.92))
      if (!b) throw new Error(tx('Não consegui guardar a foto riscada'))
      const novo = await api.salvarAnexo(b, jpg ? 'riscada.jpg' : 'riscada.png')
      guardarRiscos(novo, { de: nome, w: c.width, h: c.height, riscos })
      trocar(novo)
      fechar()
    })
    salvando = false
  }
</script>

<svelte:window onkeydown={tecla} />

<dialog {@attach (d) => d.showModal()} onclose={fechar} oncancel={cancelar} aria-label={tx('Riscar a foto')}>
  <div class="topo">
    <div class="chips" role="radiogroup" aria-label={tx('Ferramenta')}>
      {#each FERRAMENTAS as [v, n, Icone]}
        <label title={n}><input type="radio" name="ferramenta" value={v} bind:group={ferramenta} aria-label={n} /><Icone size={18} /></label>
      {/each}
    </div>
    <div class="chips cores" role="radiogroup" aria-label={tx('Cor')}>
      {#each CORES as [v, n]}
        <label title={n}><input type="radio" name="cor" value={v} bind:group={cor} aria-label={n} /><i style:background={v}></i></label>
      {/each}
    </div>
    <button class="botao quieto" onclick={desfazer} disabled={!riscos.length || salvando} title="Ctrl Z"><Undo size={16} />{tx('Desfazer')}</button>
  </div>

  <div class="quadro">
    {#if foto}
      <canvas bind:this={fundo} width={foto.width} height={foto.height}></canvas>
      <canvas class="riscos" bind:this={tela} width={foto.width} height={foto.height}
        onpointerdown={comecar} onpointermove={seguir} onpointerup={soltar} onpointercancel={() => (atual = null)}></canvas>
    {/if}
  </div>

  <div class="pe">
    {#if saindo}
      <p role="alert">{tx('Jogar fora os riscos?')}</p>
      <button class="botao quieto" onclick={fechar}>{tx('Jogar fora')}</button>
      <button class="botao" onclick={() => (saindo = false)}>{tx('Continuar riscando')}</button>
    {:else}
      <p class="meta">{tx('O original continua na pasta Anexos')}</p>
      <button class="botao quieto" onclick={sair} disabled={salvando}>{tx('Cancelar')}</button>
      <button class="botao forte" onclick={salvar} disabled={!riscos.length || salvando}>{salvando ? tx('Salvando') : tx('Salvar')}</button>
    {/if}
  </div>
</dialog>

<style>
  dialog { margin: auto; width: fit-content; min-width: min(560px, calc(100vw - 48px)); max-width: calc(100vw - 48px); max-height: none; padding: 16px; overflow: hidden; }
  .topo, .pe { display: flex; align-items: center; gap: 12px; }
  .topo .botao { margin-left: auto; }
  .chips label { padding: 0 12px; }
  .cores i { width: 18px; height: 18px; border-radius: 50%; box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.25); }
  .quadro { position: relative; width: fit-content; min-height: 120px; margin: 16px auto; border-radius: 8px; overflow: hidden; }
  canvas { display: block; max-width: 100%; max-height: calc(100vh - 220px); }
  .riscos { position: absolute; inset: 0; width: 100%; height: 100%; max-height: none; cursor: crosshair; touch-action: none; }
  .pe p { flex: 1; }
</style>
