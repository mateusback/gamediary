<script lang="ts">
  import { tx } from '../lib/idioma'
  import { onMount } from 'svelte'
  import Trash2 from '@lucide/svelte/icons/trash-2'
  import { api, type SessaoAberta } from '../lib/api'
  import { aoSair, app, avisar, confirmar, ir, jogoDe, tentar } from '../lib/estado.svelte'
  import { dataCurta, duracao } from '../lib/formato'
  import { falaDepois, falando, paginaAberta } from '../lib/voz'
  import Folha from './Folha.svelte'
  import Humor from './Humor.svelte'

  let { jogo, id }: { jogo: string; id: string } = $props()
  const j = $derived(jogoDe(jogo))

  let s = $state<SessaoAberta | null>(null)
  let falhou = $state(false)
  let sujo = false
  let espera = 0
  let folha = $state<ReturnType<typeof Folha>>()

  async function salvar() {
    clearTimeout(espera)
    if (!sujo || !s) return
    sujo = false
    try {
      await api.salvarSessao(jogo, id, $state.snapshot(s))
      const naLista = j?.sessoes.find((x) => x.id === id)
      if (naLista && s) Object.assign(naLista, { titulo: s.titulo, data: s.data, minutos: s.minutos, como_foi: s.como_foi })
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

  const falar = async (nome: string) => falando.has(nome) || falaDepois(jogo, id, nome)

  onMount(() => {
    const sair = aoSair(async () => {
      const nome = await folha?.terminar()
      await salvar()
      if (nome && app.voz.pronta) void falar(nome)
    })
    const fechar = paginaAberta(jogo, id, {
      por: async (nome, texto) => {
        folha!.por(nome, texto)
        await salvar()
      },
      juntar: async (texto) => {
        // A página pode ainda estar vindo do disco.
        for (let i = 0; i < 50 && !folha; i++) await new Promise((r) => setTimeout(r, 100))
        folha!.juntar(texto)
        await salvar()
      },
    })
    void tentar(async () => {
      s = await api.abrirSessao(jogo, id)
    }).then((ok) => (falhou = !ok))
    return () => {
      sair()
      clearTimeout(espera)
      fechar()
    }
  })

  async function apagar() {
    if (!s) return
    const sim = await confirmar({
      titulo: tx('Apagar esta sessão?'),
      oque: [s.titulo.trim() || (j?.nome ?? jogo), dataCurta(s.data), s.minutos ? duracao(s.minutos) : ''].filter(Boolean).join(', '),
      texto: tx('Dá para recuperar pela Lixeira do Windows. Fotos e áudios continuam na pasta Anexos'), sim: tx('Apagar'),
    })
    if (!sim) return
    sujo = false
    clearTimeout(espera)
    if (await tentar(() => api.apagar(jogo, id))) {
      s = null
      await ir({ tipo: 'jogo', jogo })
      avisar(tx('Sessão na Lixeira'))
    }
  }
</script>

{#if s}
  <article>
    <header>
      <button class="volta" onclick={() => ir({ tipo: 'jogo', jogo })}>{j?.nome ?? jogo}</button>
      <button class="icone" onclick={apagar} aria-label={tx('Apagar sessão')} title={tx('Apagar sessão')}><Trash2 size={16} /></button>
    </header>

    <input class="titulo" bind:value={s.titulo} oninput={mudou} placeholder={tx('Dê um nome para esse dia')} aria-label={tx('Título')}
      onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); folha?.focar() } }} />

    <div class="dados">
      <label>{tx('Quando')}
        <input class="campo" type="datetime-local" value={s.data}
          onchange={(e) => { if (e.currentTarget.value) { s!.data = e.currentTarget.value; mudou() } }} /></label>
      <label>{tx('Minutos')}
        <input class="campo minutos" type="number" min="0" max="6000" value={s.minutos || ''}
          oninput={(e) => { s!.minutos = Math.min(6000, Math.max(0, Math.round(e.currentTarget.valueAsNumber || 0))); mudou() }} /></label>
      <Humor valor={s.como_foi} mudar={(v) => { s!.como_foi = v; mudou() }} />
    </div>

    <Folha bind:this={folha} inicial={s.corpo} rotulo={tx('O que aconteceu')} dica={tx('O que aconteceu hoje')} focar={!s.corpo} {falar}
      mudou={(t) => { s!.corpo = t; mudou() }} />
  </article>
{:else if falhou}
  <article><p class="vazio">{tx('Essa sessão não está mais na pasta do diário')}</p></article>
{/if}

<style>
  article { max-width: 760px; min-height: 100%; margin: 0 auto; padding: 32px 32px 0; display: flex; flex-direction: column; }
  header { display: flex; align-items: center; gap: 12px; margin-bottom: 32px; }
  .volta { color: var(--suave); font-size: 14px; }
  .volta:hover { color: var(--acento); }
  header .icone { margin-left: auto; }
  .titulo { width: 100%; background: none; border: 0; outline: 0; padding: 0; font: 500 36px/44px 'Instrument Sans Variable', sans-serif; }
  .titulo::placeholder { color: var(--apagado); }
  .dados { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 20px; margin: 12px 0 40px; }
  label { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--apagado); }
  .campo { width: auto; height: 32px; padding: 0 8px; font-size: 14px; color: var(--texto); background: transparent; box-shadow: none; }
  .campo:hover { background: var(--alto); }
  .minutos { width: 72px; }
</style>
