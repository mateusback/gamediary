<script lang="ts">
  // A foto sai de onde estava e cresce. Quem mostra decide o lugar; aqui ficam a foto e o que dá para fazer com ela.
  import { onMount, type Snippet } from 'svelte'
  import Pause from '@lucide/svelte/icons/pause'
  import Play from '@lucide/svelte/icons/play'
  import { tx } from '../lib/idioma'
  import { anexo, tentar } from '../lib/estado.svelte'
  import { MOLA, voar } from '../lib/animar'
  import { riscosDe } from '../lib/riscos'
  import Foto from './Foto.svelte'

  let { nome, audio = null, legenda = '', de, riscar, fechar, children }: {
    nome: string; audio?: string | null; legenda?: string
    /** O elemento pequeno de onde ela sai e para onde volta. */
    de: () => Element | null | undefined
    riscar?: () => void; fechar: () => void; children?: Snippet
  } = $props()

  let caixa = $state<HTMLElement>()
  let razao = $state(0)
  let tocando = $state(false)
  let saindo = false
  let som: HTMLAudioElement | null = null

  // Só aparece com as medidas certas: a troca do original pela riscada não pode piscar.
  async function medir(n: string) {
    const ler = (x: string) => {
      const i = new Image()
      i.src = anexo(x)
      return i.decode().then(() => i)
    }
    const r = riscosDe(n)
    const [i] = await Promise.all([ler(n), r && ler(r.de)])
    return i.naturalWidth / i.naturalHeight
  }
  onMount(() => {
    void tentar(async () => {
      razao = await medir(nome).catch(() => { throw new Error(tx('Não consegui abrir a foto')) })
    }).then((deu) => { if (!deu) fechar() })
    return () => som?.pause()
  })
  $effect(() => {
    if (!caixa) return
    const r = de()?.getBoundingClientRect()
    if (r?.width) voar(caixa, r, { duration: 650, easing: MOLA })
    caixa.querySelector('button')?.focus({ preventScroll: true })
  })
  export async function voltar() {
    if (saindo) return
    saindo = true
    som?.pause()
    const r = de()?.getBoundingClientRect()
    if (caixa && r?.width) await voar(caixa, r, { duration: 240, easing: 'cubic-bezier(0.5, 0, 0.3, 1)', direction: 'reverse', fill: 'forwards' })
    fechar()
  }
  function ouvir() {
    if (!som) {
      som = new Audio(anexo(audio!))
      som.onplay = () => (tocando = true)
      som.onpause = som.onended = () => (tocando = false)
    }
    if (som.paused) void tentar(() => som!.play())
    else som.pause()
  }
</script>

{#if razao}
  <div class="grande" bind:this={caixa} style:--razao={razao} role="group" aria-label={tx('Foto aberta')}>
    <div class="imagem">{#key nome}<Foto {nome} riscar />{/key}</div>
    <div class="pe">
      <p>{legenda}</p>
      {#if audio}
        <button onclick={ouvir}>{#if tocando}<Pause size={16} />{tx('Pausar')}{:else}<Play size={16} />{tx('Ouvir')}{/if}</button>
      {/if}
      {#if riscar}<button onclick={riscar}>{tx('Riscar')}</button>{/if}
      {@render children?.()}
      <button onclick={() => void voltar()}>{tx('Fechar')}</button>
    </div>
  </div>
{/if}

<style>
  .grande {
    width: min(100%, 1100px, calc((100vh - 200px) * var(--razao))); min-width: min(420px, 100%); padding: 10px; border-radius: 6px;
    background: #fbfaf6; color: #26241f; box-shadow: 0 2px 4px rgb(0 0 0 / 0.4), 0 24px 60px rgb(0 0 0 / 0.5);
  }
  .imagem { aspect-ratio: var(--razao); }
  .pe { display: flex; align-items: center; gap: 4px; padding-top: 10px; }
  p { flex: 1; min-width: 0; padding-left: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pe :global(button) {
    display: inline-flex; align-items: center; gap: 8px; height: 36px; padding: 0 14px; border-radius: 8px;
    font-size: 14px; font-weight: 500; white-space: nowrap; transition: background-color 140ms var(--curva);
  }
  .pe :global(button:hover) { background: #e9e6dc; }
  .pe :global(button:focus-visible) { outline-color: #26241f; }
</style>
