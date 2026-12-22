<script lang="ts">
  import { onMount } from 'svelte'
  import type { EditorView } from '@codemirror/view'
  import { ask } from '@tauri-apps/plugin-dialog'
  import ImagePlus from '@lucide/svelte/icons/image-plus'
  import ListChecks from '@lucide/svelte/icons/list-checks'
  import Mic from '@lucide/svelte/icons/mic'
  import Square from '@lucide/svelte/icons/square'
  import Trash2 from '@lucide/svelte/icons/trash-2'
  import { api, type SessaoAberta } from '../lib/api'
  import { gravar } from '../lib/audio'
  import { anexarArquivos, criarEditor, escreverFala, inserirAnexo, inserirChecklist } from '../lib/editor'
  import { aoSair, app, avisar, ir, jogoDe, tentar } from '../lib/estado.svelte'
  import { COMO_FOI, slot } from '../lib/formato'

  let { jogo, id }: { jogo: string; id: string } = $props()
  const j = $derived(jogoDe(jogo))
  const numero = $derived(j?.sessoes.find((s) => s.id === id)?.numero)

  let s = $state<SessaoAberta | null>(null)
  let falhou = $state(false)
  let sujo = false
  let espera = 0
  let ed: EditorView | undefined
  let arquivos = $state<HTMLInputElement>()

  let gravacao = $state.raw<Awaited<ReturnType<typeof gravar>> | null>(null)
  let pedindo = $state(false)
  let comecou = $state(0)
  const segundos = $derived(Math.max(0, Math.floor((app.agora - comecou) / 1000)))

  async function salvar() {
    clearTimeout(espera)
    if (!sujo || !s) return
    sujo = false
    try {
      await api.salvarSessao(jogo, id, $state.snapshot(s))
      const naLista = j?.sessoes.find((x) => x.id === id)
      if (naLista && s) naLista.titulo = s.titulo
    } catch (e) {
      sujo = true
      throw e
    }
  }
  function mudou() {
    sujo = true
    clearTimeout(espera)
    espera = window.setTimeout(() => void tentar(salvar), 600)
  }

  async function terminarAudio() {
    const g = gravacao
    if (!g || !ed) return
    gravacao = null
    const nome = await api.salvarAnexo(await g.parar(), 'audio.webm')
    inserirAnexo(ed, nome)
    return nome
  }
  async function audio() {
    if (gravacao)
      return void tentar(async () => {
        const nome = await terminarAudio()
        if (nome && ed && app.voz.pronta) void escreverFala(ed, nome)
      })
    pedindo = true
    await tentar(async () => {
      const g = await gravar()
      comecou = app.agora = Date.now()
      gravacao = g
    })
    pedindo = false
  }

  onMount(() => {
    const sair = aoSair(async () => {
      await terminarAudio()
      await salvar()
    })
    void tentar(async () => {
      s = await api.abrirSessao(jogo, id)
    }).then((ok) => (falhou = !ok))
    return () => {
      sair()
      clearTimeout(espera)
      void gravacao?.parar()
    }
  })

  function editor(el: HTMLElement) {
    ed = criarEditor(el, corpo, 'O que aconteceu hoje', (t) => {
      s!.corpo = t
      mudou()
    })
    if (!corpo) ed.focus()
    return () => ed?.destroy()
  }
  let corpo = ''
  $effect.pre(() => {
    if (s && !ed) corpo = s.corpo
  })

  async function apagar() {
    const sim = await ask('Dá para recuperar pela Lixeira do Windows. Fotos e áudios continuam na pasta Anexos.', {
      title: 'Apagar sessão', kind: 'warning', okLabel: 'Apagar', cancelLabel: 'Cancelar',
    })
    if (!sim) return
    sujo = false
    clearTimeout(espera)
    if (await tentar(() => api.apagar(jogo, id))) {
      s = null
      await ir({ tipo: 'jogo', jogo })
      avisar('Sessão na Lixeira')
    }
  }
</script>

{#if s}
  <article>
    <header>
      <button class="volta" onclick={() => ir({ tipo: 'jogo', jogo })}>{j?.nome ?? jogo}</button>
      {#if numero}<span class="slot">{slot(numero)}</span>{/if}
      <button class="icone" onclick={apagar} aria-label="Apagar sessão" title="Apagar sessão"><Trash2 size={16} /></button>
    </header>

    <input class="titulo" bind:value={s.titulo} oninput={mudou} placeholder="Dê um nome para esse dia" aria-label="Título"
      onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); ed?.focus() } }} />

    <div class="dados">
      <label>Quando
        <input class="campo" type="datetime-local" value={s.data}
          onchange={(e) => { if (e.currentTarget.value) { s!.data = e.currentTarget.value; mudou() } }} /></label>
      <label>Minutos
        <input class="campo minutos" type="number" min="0" max="6000" value={s.minutos || ''}
          oninput={(e) => { s!.minutos = Math.min(6000, Math.max(0, Math.round(e.currentTarget.valueAsNumber || 0))); mudou() }} /></label>
      <div role="group" aria-label="Como foi">
        {#each COMO_FOI as c}
          <button aria-pressed={s.como_foi === c} onclick={() => { s!.como_foi = s!.como_foi === c ? null : c; mudou() }}>{c}</button>
        {/each}
      </div>
    </div>

    <div class="texto" {@attach editor}></div>
  </article>

  <div class="barra">
    <div>
      {#if gravacao}
        <button class="botao forte" onclick={audio}><Square size={16} />Parar</button>
        <span class="mono gravando">Gravando {Math.floor(segundos / 60)}:{String(segundos % 60).padStart(2, '0')}</span>
      {:else}
        <button class="botao quieto" onclick={audio} disabled={pedindo}><Mic size={16} />Gravar áudio</button>
        <button class="botao quieto" onclick={() => arquivos?.click()} title="Ou cole com Ctrl V, ou arraste para a nota"><ImagePlus size={16} />Foto</button>
        <button class="botao quieto" onclick={() => ed && inserirChecklist(ed)}><ListChecks size={16} />Checklist</button>
      {/if}
      <input bind:this={arquivos} type="file" multiple hidden accept="image/*,audio/*"
        onchange={(e) => { const l = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; if (ed) void anexarArquivos(ed, l) }} />
    </div>
  </div>
{:else if falhou}
  <article><p class="vazio">Essa sessão não está mais na pasta do diário</p></article>
{/if}

<style>
  article { max-width: 760px; min-height: calc(100% - 68px); margin: 0 auto; padding: 32px 32px 64px; display: flex; flex-direction: column; }
  header { display: flex; align-items: center; gap: 12px; margin-bottom: 32px; }
  .volta { color: var(--suave); font-size: 14px; }
  .volta:hover { color: var(--acento); }
  header .icone { margin-left: auto; }
  .titulo { width: 100%; background: none; border: 0; outline: 0; padding: 0; font: 500 36px/44px var(--titulo); }
  .titulo::placeholder { color: #6a6a70; }
  .dados { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 20px; margin: 16px 0 32px; padding-bottom: 20px; box-shadow: 0 1px 0 var(--fio); }
  label { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--apagado); }
  .campo { width: auto; height: 32px; padding: 0 8px; font-size: 13px; color: var(--texto); background: var(--cartao); }
  .minutos { width: 72px; }
  [role='group'] { display: flex; gap: 2px; }
  [role='group'] button { height: 32px; padding: 0 12px; border-radius: 8px; font-size: 13px; color: var(--suave); }
  [role='group'] button:hover { background: var(--cartao); }
  [role='group'] [aria-pressed='true'] { background: var(--alto); color: var(--acento); }
  .texto { flex: 1; display: grid; }
  .barra { position: sticky; bottom: 0; background: var(--fundo); box-shadow: 0 -1px 0 var(--fio); }
  .barra div { max-width: 760px; margin: 0 auto; padding: 16px 20px; display: flex; align-items: center; gap: 4px; }
  .gravando { color: var(--erro); margin-left: 12px; }
</style>
