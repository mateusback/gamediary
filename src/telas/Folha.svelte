<script lang="ts">
  import { tx } from '../lib/idioma'
  import { onMount } from 'svelte'
  import type { EditorView } from '@codemirror/view'
  import ImagePlus from '@lucide/svelte/icons/image-plus'
  import ListChecks from '@lucide/svelte/icons/list-checks'
  import Mic from '@lucide/svelte/icons/mic'
  import Square from '@lucide/svelte/icons/square'
  import { api } from '../lib/api'
  import { type Gravacao, gravar } from '../lib/audio'
  import { ocupar, reservar, soltar } from '../lib/blocos'
  import { anexarArquivos, criarEditor, inserirChecklist, porFala, prontos } from '../lib/editor'
  import { app, avisar, tentar } from '../lib/estado.svelte'
  import Onda from './Onda.svelte'

  interface Props {
    inicial: string
    rotulo: string
    dica: string
    /** Dentro de um formulário: o Tab segue adiante e o Ctrl Enter guarda. */
    guardar?: () => void
    focar?: boolean
    mudou: (texto: string) => void
    /** Passa um áudio da folha para texto. */
    falar: (nome: string) => Promise<unknown>
  }
  let { inicial, rotulo, dica, guardar, focar: jaFoco = false, mudou, falar }: Props = $props()

  let ed: EditorView
  let el: HTMLElement
  let arquivos: HTMLInputElement
  let gravacao = $state.raw<Gravacao | null>(null)
  let pedindo = $state(false)
  let saiu = false
  let lugar = 0

  onMount(() => {
    ed = criarEditor(el, inicial, dica, mudou, { rotulo, guardar, falar, rodape: guardar ? 144 : 84 })
    if (jaFoco) ed.focus()
    return () => {
      saiu = true
      void gravacao?.parar()
      ed.destroy()
    }
  })

  let parando: Promise<string | undefined> | null = null
  const pararGravacao = () =>
    (parando ??= (async () => {
      const g = gravacao
      if (!g) return
      // Se não der para salvar, a gravação continua na mão para tentar de novo.
      const nome = await api.salvarAnexo(await g.parar(), 'audio.webm')
      gravacao = null
      ocupar(ed, lugar, nome)
      return nome
    })().finally(() => (parando = null)))

  /** Espera fotos e áudio irem para o disco e para o texto. Devolve o áudio que estava sendo gravado. */
  export async function terminar() {
    await prontos(ed)
    return pararGravacao()
  }
  export const focar = () => ed.focus()
  /** Acrescenta no fim, sem tirar o cursor de onde a pessoa escreve. */
  export function juntar(texto: string) {
    const { doc } = ed.state
    ed.dispatch({ changes: { from: doc.length, insert: `${doc.lineAt(doc.length).text.trim() ? '\n' : ''}${texto}\n` } })
  }
  export const por = (nome: string, texto: string) => porFala(ed, nome, texto)

  const parar = () =>
    tentar(async () => {
      const nome = await pararGravacao()
      if (nome && app.voz.pronta) void falar(nome)
    })
  async function caiu() {
    if (gravacao && !parando && (await parar())) avisar(tx('O microfone desconectou. Guardei o que você gravou até ali'))
  }
  async function audio() {
    // Falar e continuar escrevendo: o cursor nunca sai do texto.
    ed.focus()
    if (gravacao) return void parar()
    if (pedindo) return
    pedindo = true
    const vaga = reservar(ed, tx('Gravando aqui'))
    await tentar(async () => {
      const g = await gravar(() => void caiu())
      if (saiu) return void (await g.parar())
      lugar = vaga
      gravacao = g
    })
    if (!saiu && !gravacao) soltar(ed, vaga)
    pedindo = false
  }

  /** Colar com o foco em outro campo também vale. */
  function colar(e: ClipboardEvent) {
    const fs = [...(e.clipboardData?.files ?? [])]
    if (e.defaultPrevented || !fs.length || e.clipboardData?.getData('text/plain') || document.querySelector('dialog[open]')) return
    e.preventDefault()
    void anexarArquivos(ed, fs)
  }
</script>

<svelte:window onpaste={colar} />

<div class={['folha', { cartao: guardar }]}>
  <div class="texto" bind:this={el}></div>
  <div class="barra">
    <button type="button" class={['botao', gravacao ? 'gravando' : 'quieto']} onclick={audio} disabled={pedindo}>
      {#if gravacao}<Square size={16} />{tx('Parar de gravar')}{:else}<Mic size={16} />{tx('Gravar áudio')}{/if}
    </button>
    {#if gravacao}<Onda {gravacao} />{/if}
    <button type="button" class="botao quieto" onclick={() => arquivos.click()} title={tx('Entra onde está o cursor. Também dá para colar com Ctrl V ou arrastar')}><ImagePlus size={16} />{tx('Foto')}</button>
    <button type="button" class="botao quieto" onclick={() => inserirChecklist(ed)}><ListChecks size={16} />{tx('Checklist')}</button>
    <input bind:this={arquivos} type="file" multiple hidden accept="image/*,audio/*"
      onchange={(e) => { const l = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; void anexarArquivos(ed, l) }} />
  </div>
</div>

<style>
  .folha { flex: 1; display: flex; flex-direction: column; }
  .texto { flex: 1; display: grid; }
  .barra { position: sticky; bottom: 0; z-index: 2; margin: 0 -12px; padding: 16px 0; display: flex; align-items: flex-start; gap: 4px; background: var(--fundo); }
  .gravando { color: var(--erro); }
  .cartao { --borda: var(--fio); border-radius: 12px; background: var(--cartao); box-shadow: inset 0 0 0 1px var(--borda); }
  .cartao:has(:global(.cm-focused)) { --borda: var(--apagado); }
  .cartao .texto { padding: 16px 16px 24px; min-height: 184px; --foto: 280px; --alca: -44px; }
  .cartao .barra { bottom: 76px; margin: 0; padding: 8px 4px; border-radius: 0 0 12px 12px; background: var(--cartao); box-shadow: inset 0 0 0 1px var(--borda); }
</style>
