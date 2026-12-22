<script lang="ts">
  import { idioma, tx } from '../lib/idioma'
  import { getVersion } from '@tauri-apps/api/app'
  import { open } from '@tauri-apps/plugin-dialog'
  import { api } from '../lib/api'
  import {
    app, gravarPendentes, mudarIdioma, mudarTema, mudarVigia, nomeDaChave, recarregar, tentar, voltarAPerguntar,
  } from '../lib/estado.svelte'
  import Atalho from './Atalho.svelte'

  const TEMAS = [['auto', tx('Do Windows')], ['claro', tx('Claro')], ['escuro', tx('Escuro')]] as const

  let escolhido = $state<string>(idioma)
  async function trocarIdioma() {
    await mudarIdioma()
    // Se deu, a página já está recarregando; se não, a marca volta para o idioma de verdade.
    escolhido = idioma
  }
  async function trocarPasta() {
    const pasta = await open({ directory: true, title: tx('Onde guardar o diário') })
    if (!pasta || !(await gravarPendentes())) return
    if (await tentar(() => api.trocarPasta(pasta))) await recarregar()
  }
</script>

<div class="pagina">
  <h1>{tx('Configurações')}</h1>

  <section aria-labelledby="c-atalhos">
    <h2 id="c-atalhos">{tx('Atalhos')}</h2>
    <p class="meta">{tx('Funcionam em qualquer lugar do Windows, com o jogo aberto. Clique nas teclas para trocar')}</p>
    <Atalho qual="print" nome={tx('Print com a sua voz')} dica={tx('Aperte no meio do jogo, fale, e aperte de novo para guardar no diário')} />
    <button class="experimentar" onclick={() => tentar(api.momentoTirar)}>{tx('Experimentar')}</button>
    <Atalho qual="anotar" nome={tx('Anotar rápido')} dica={tx('Abre o Gamediary para uma dica, um link ou uma ideia')} />
  </section>

  <section aria-labelledby="c-jogos">
    <h2 id="c-jogos">{tx('Jogos')}</h2>
    <label class="opcao">
      <div>{tx('Lembrar do jogo da vez')}<p class="meta">{tx('Aparece quando eu perguntar sobre outro jogo que você abriu')}</p></div>
      <input type="checkbox" class="caixa" checked={app.vigiar} onchange={(e) => mudarVigia(e.currentTarget.checked)} />
    </label>
    {#if app.nunca.length}
      <h3>{tx('Não pergunto sobre estes')}</h3>
      <ul>
        {#each app.nunca as c (c)}
          <li class="opcao"><div>{nomeDaChave(c)}</div><button class="botao quieto" onclick={() => voltarAPerguntar(c)}>{tx('Voltar a perguntar')}</button></li>
        {/each}
      </ul>
    {/if}
  </section>

  <section aria-labelledby="c-aparencia">
    <h2 id="c-aparencia">{tx('Aparência')}</h2>
    <div class="opcao">
      <div id="c-tema">{tx('Tema')}</div>
      <div class="chips" role="radiogroup" aria-labelledby="c-tema">
        {#each TEMAS as [v, n]}<label><input type="radio" name="tema" value={v} checked={app.tema === v} onchange={() => mudarTema(v)} />{n}</label>{/each}
      </div>
    </div>
    <div class="opcao">
      <div id="c-idioma">{tx('Idioma')}</div>
      <div class="chips" role="radiogroup" aria-labelledby="c-idioma">
        {#each [['pt', 'PT-BR'], ['en', 'English']] as [v, n]}
          <label><input type="radio" name="idioma" value={v} bind:group={escolhido}
            onchange={trocarIdioma} />{n}</label>
        {/each}
      </div>
    </div>
  </section>

  <section aria-labelledby="c-app">
    <h2 id="c-app">Gamediary</h2>
    <label class="opcao">
      <div>{tx('Abrir com o Windows')}<p class="meta">{tx('Fica na bandeja, perto do relógio, para perceber seus jogos')}</p></div>
      <input type="checkbox" class="caixa" checked={app.comWindows} onchange={(e) => tentar(() => api.mudarComWindows(e.currentTarget.checked))} />
    </label>
    <div class="opcao">
      <div>{tx('Pasta do diário')}<p class="meta caminho">{app.bib?.pasta}</p></div>
      <button class="botao quieto" onclick={() => tentar(api.abrirPasta)}>{tx('Abrir')}</button>
      <button class="botao" onclick={trocarPasta}>{tx('Trocar')}</button>
    </div>
    {#await getVersion() then v}<p class="meta versao">{tx('Versão')} {v}</p>{/await}
  </section>
</div>

<style>
  .pagina { max-width: 720px; margin: 0 auto; padding: 40px 32px 80px; }
  section { margin-top: 48px; }
  h2 { font-size: 18px; }
  h3 { margin-top: 20px; font-size: 14px; line-height: 20px; color: var(--suave); }
  ul { padding: 0; list-style: none; }
  .pagina :global(.opcao) { display: flex; align-items: center; gap: 8px; min-height: 56px; margin-top: 12px; }
  .pagina :global(.opcao > div:first-child) { flex: 1; min-width: 0; margin-right: 16px; }
  li.opcao { min-height: 40px; margin-top: 4px; }
  label.opcao { cursor: pointer; }
  .experimentar { font-size: 14px; line-height: 20px; color: var(--suave); text-decoration: underline; text-underline-offset: 3px; }
  .experimentar:hover { color: var(--texto); }
  .caminho { overflow-wrap: anywhere; }
  .versao { margin-top: 20px; }
</style>
