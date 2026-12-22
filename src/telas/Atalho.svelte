<script lang="ts">
  import { tx } from '../lib/idioma'
  import { api } from '../lib/api'
  import { doTeclado, nomeAtalho, PADRAO, type Qual } from '../lib/atalho'
  import { app, mudarAtalho } from '../lib/estado.svelte'

  let { qual, nome, dica }: { qual: Qual; nome: string; dica: string } = $props()
  const a = $derived(app.atalhos[qual])
  let ouvindo = $state(false)
  let falta = $state(false)

  async function comecar() {
    ouvindo = true
    falta = false
    // Solto enquanto se escolhe: senão apertar o atual faria o que ele faz em vez de chegar aqui.
    await api.mudarAtalho(qual, '').catch(() => {})
  }
  async function escolher(atalho: string) {
    ouvindo = false
    await mudarAtalho(qual, atalho)
  }
  function tecla(e: KeyboardEvent) {
    if (!ouvindo || e.key === 'Tab') return
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'Escape') return void escolher(a.atalho)
    if (e.key === 'Backspace' || e.key === 'Delete') return void escolher('')
    if (e.repeat || ['Control', 'Alt', 'AltGraph', 'Shift', 'Meta'].includes(e.key)) return
    const novo = doTeclado(e)
    if (novo) void escolher(novo)
    else falta = true
  }
</script>

<div class="opcao">
  <div>
    <span id="r-{qual}">{nome}</span>
    <p id="d-{qual}" class={['meta', { erro: a.erro && !ouvindo }]} role="status">
      {#if ouvindo}{falta ? tx('Junte Ctrl ou Alt, ou use uma tecla F') : tx('Esc cancela, Backspace desliga')}{:else}{a.erro || dica}{/if}
    </p>
  </div>
  {#if a.atalho !== PADRAO[qual] && !ouvindo}
    <button class="botao quieto" onclick={() => escolher(PADRAO[qual])}>{tx('Voltar ao original')}</button>
  {/if}
  <button
    class={['botao teclas', { ouvindo }]} aria-describedby="r-{qual} d-{qual}" title={tx('Trocar o atalho')}
    onclick={() => !ouvindo && comecar()} onkeydown={tecla}
    onkeyup={(e) => e.code === 'PrintScreen' && tecla(e)}
    onblur={() => ouvindo && escolher(a.atalho)}
  >{ouvindo ? tx('Aperte as teclas') : nomeAtalho(a.atalho)}</button>
</div>

<style>
  .teclas { min-width: 128px; justify-content: center; }
  .ouvindo { box-shadow: inset 0 0 0 2px var(--acento); }
  .erro { color: var(--erro); }
</style>
