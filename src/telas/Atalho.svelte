<script lang="ts">
  import { tx } from '../lib/idioma'
  import { api } from '../lib/api'
  import { doTeclado, nomeAtalho } from '../lib/atalho'
  import { app, mudarAtalho, tentar } from '../lib/estado.svelte'

  let ouvindo = $state(false)
  let falta = $state(false)

  async function comecar() {
    ouvindo = true
    falta = false
    // Solto enquanto se escolhe: senão apertar o atual tiraria um print em vez de chegar aqui.
    await api.mudarAtalhoPrint('').catch(() => {})
  }
  async function escolher(atalho: string) {
    ouvindo = false
    await mudarAtalho(atalho)
  }
  function tecla(e: KeyboardEvent) {
    if (!ouvindo || e.key === 'Tab') return
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'Escape') return void escolher(app.print.atalho)
    if (e.key === 'Backspace' || e.key === 'Delete') return void escolher('')
    if (e.repeat || ['Control', 'Alt', 'AltGraph', 'Shift', 'Meta'].includes(e.key)) return
    const a = doTeclado(e)
    if (a) void escolher(a)
    else falta = true
  }
</script>

<div class="print">
  <div class="linha">
    <span id="r-print">{tx('Print com a sua voz')}</span>
    <button
      class={['teclas', { ouvindo }]} aria-describedby="r-print d-print" title={tx('Trocar o atalho')}
      onclick={() => !ouvindo && comecar()} onkeydown={tecla}
      onkeyup={(e) => e.code === 'PrintScreen' && tecla(e)}
      onblur={() => ouvindo && escolher(app.print.atalho)}
    >{ouvindo ? tx('Aperte as teclas') : nomeAtalho(app.print.atalho)}</button>
  </div>
  <p id="d-print" class={['meta', { erro: app.print.erro && !ouvindo }]} role="status">
    {#if ouvindo}{falta ? tx('Junte Ctrl ou Alt, ou use uma tecla F') : tx('Esc cancela, Backspace desliga')}
    {:else}{app.print.erro || tx('Aperte no meio do jogo, fale, e aperte de novo para guardar no diário')}{/if}
  </p>
  <button class="tentar" onclick={() => tentar(api.momentoTirar)}>{tx('Experimentar')}</button>
</div>

<style>
  .print { margin-top: 32px; font-size: 14px; line-height: 20px; }
  .linha { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 12px; color: var(--suave); }
  .teclas {
    height: 28px; padding: 0 8px; border-radius: 6px; font-size: 13px; font-weight: 500; color: var(--texto); background: var(--alto);
    transition: background-color 140ms var(--curva);
  }
  .teclas:hover { background: var(--mais-alto); }
  .ouvindo { box-shadow: inset 0 0 0 2px var(--acento); }
  .meta { margin-top: 4px; }
  .erro { color: var(--erro); }
  .tentar { margin-top: 4px; font-size: 13px; color: var(--suave); text-decoration: underline; text-underline-offset: 3px; }
  .tentar:hover { color: var(--texto); }
</style>
