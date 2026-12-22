<script lang="ts">
  import { tx } from '../lib/idioma'
  import Mic from '@lucide/svelte/icons/mic'
  import { nomeAtalho } from '../lib/atalho'
  import { api } from '../lib/api'
  import { anexo, app, descartarSessao, ir, jogado, jogoDe, parar, tentar } from '../lib/estado.svelte'
  import NovaTarefa from './NovaTarefa.svelte'
  import Tarefa from './Tarefa.svelte'

  const r = $derived(app.relogio!)
  const j = $derived(jogoDe(r.jogo))
  const seg = $derived(Math.floor(jogado(r) / 1000))
  const hora = $derived(
    [Math.floor(seg / 3600), Math.floor(seg / 60) % 60, seg % 60].map((n, i) => (i ? String(n).padStart(2, '0') : n)).join(':'),
  )
  const parte = $derived(r.alvo ? Math.min(1, seg / (r.alvo * 60)) : 0)
  const abertas = $derived(j?.tarefas.filter((t) => !t.feita && !t.link && t.texto !== r.objetivo).slice(0, 4) ?? [])
  const demorou = $derived(!r.desde && app.agora - r.comecou > 45_000)
</script>

<div class="tela">
  <div class="centro">
    {#if j?.fundo}<img class="arte" src={anexo(j.fundo)} alt="" />{/if}
    <p class="nome">{j?.nome ?? r.jogo}</p>
    <h1>{r.objetivo || tx('Só jogue')}</h1>
    {#if r.desde}
      <p class="tempo num" role="timer">{hora}</p>
      {#if r.alvo}<div class="barra" style:--p={parte}><i></i></div>{/if}
      <p class="meta">
        {parte >= 1 ? tx('Deu o tempo. Ache um bom ponto de parada') : r.steam || r.viu ? tx('Quando você fechar o jogo, eu volto') : tx('Pode minimizar, o tempo continua contando')}
      </p>
    {:else}
      <p class="meta">{tx('Esperando a Steam abrir o jogo. O tempo só conta com ele aberto')}</p>
      {#if demorou && r.steam}
        <button class="botao" onclick={() => tentar(() => api.jogarSteam(r.steam!))}>{tx('Abrir de novo')}</button>
      {/if}
    {/if}

    {#if r.momentos?.length}
      <ul class="momentos" aria-label={tx('Prints desta sessão')}>
        {#each r.momentos as m}
          <li>
            {#if m.foto}<img src={anexo(m.foto)} alt="" />{/if}
            {#if m.audio}<span title={tx('Tem áudio')}><Mic size={16} /></span>{/if}
          </li>
        {/each}
      </ul>
    {:else if app.atalhos.print.atalho && !app.atalhos.print.erro}
      <p class="meta print">{tx('{atalho} tira um print e grava a sua voz por cima', { atalho: nomeAtalho(app.atalhos.print.atalho) })}<button onclick={() => ir({ tipo: 'config' })}>{tx('Trocar')}</button></p>
    {/if}

    <div class="lembrou">
      <NovaTarefa jogo={r.jogo} dica={tx('Lembrou de algo ou de um vídeo? Deixe aqui e volte para o jogo')} />
      <ul>{#each abertas as t (t.arquivo + t.linha + t.bruto)}<Tarefa {t} />{/each}</ul>
    </div>

    <div class="acoes">
      <button class="botao forte" onclick={parar}>{tx('Parei de jogar')}</button>
      <button class="botao quieto" onclick={() => ir({ tipo: 'jogo', jogo: r.jogo })}>{tx('Ver minhas anotações')}</button>
      <button class="botao quieto" onclick={descartarSessao}>{tx('Cancelar sessão')}</button>
    </div>
  </div>
</div>

<style>
  .tela { min-height: 100%; display: grid; place-items: center; }
  .centro { width: min(640px, 100%); padding: 40px 32px; }
  .arte { display: block; width: 100%; height: clamp(120px, 24vh, 220px); object-fit: cover; object-position: 50% 25%; border-radius: 16px; margin-bottom: 28px; }
  .nome { color: var(--suave); font-weight: 500; }
  h1 { font-size: 36px; line-height: 44px; margin: 4px 0 24px; overflow-wrap: anywhere; }
  .tempo { font-size: 28px; line-height: 36px; }
  .barra { height: 4px; border-radius: 2px; background: var(--mais-alto); margin: 12px 0; overflow: hidden; }
  .barra i { display: block; height: 100%; background: var(--acento); transform-origin: 0 0; transform: scaleX(var(--p)); }
  .centro > .botao { margin-top: 12px; }
  .meta { color: var(--suave); }
  .print { margin-top: 4px; }
  .print button { margin-left: 8px; text-decoration: underline; text-underline-offset: 3px; }
  .print button:hover { color: var(--texto); }
  .centro .momentos { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 24px; list-style: none; }
  .momentos li { position: relative; width: 112px; height: 63px; border-radius: 8px; overflow: hidden; background: var(--alto); }
  .momentos img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .momentos span { position: absolute; right: 4px; bottom: 4px; display: grid; place-items: center; width: 24px; height: 24px; border-radius: 12px; background: rgb(15 15 16 / 0.8); color: #fff; }
  .lembrou { margin: 40px 0 32px; }
  ul { padding: 0; margin-top: 8px; }
  .acoes { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
