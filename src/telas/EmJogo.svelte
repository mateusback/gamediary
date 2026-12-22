<script lang="ts">
  import Square from '@lucide/svelte/icons/square'
  import { api } from '../lib/api'
  import { anexo, app, cancelarSessao, ir, jogado, jogoDe, parar, tentar } from '../lib/estado.svelte'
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
  {#if j?.fundo}<img class="arte" src={anexo(j.fundo)} alt="" />{/if}
  <div class="centro">
    <p class="nome">{j?.nome ?? r.jogo}</p>
    <h1>{r.objetivo || 'Só jogue'}</h1>
    {#if r.desde}
      <p class="tempo mono" role="timer">{hora}</p>
      {#if r.alvo}<div class="barra" style:--p={parte}><i></i></div>{/if}
      <p class="meta">
        {parte >= 1 ? 'Deu o tempo. Ache um bom ponto de parada' : r.steam ? 'Quando você fechar o jogo, eu volto' : 'Pode minimizar, o tempo continua contando'}
      </p>
    {:else}
      <p class="meta">Esperando a Steam abrir o jogo. O tempo só conta com ele aberto</p>
      {#if demorou && r.steam}
        <button class="botao" onclick={() => tentar(() => api.jogarSteam(r.steam!))}>Abrir de novo</button>
      {/if}
    {/if}

    <div class="lembrou">
      <NovaTarefa jogo={r.jogo} dica="Lembrou de algo ou de um vídeo? Deixe aqui e volte para o jogo" />
      <ul>{#each abertas as t (t.arquivo + t.linha + t.bruto)}<Tarefa {t} />{/each}</ul>
    </div>

    <div class="acoes">
      <button class="botao forte" onclick={parar}><Square size={16} />Parei de jogar</button>
      <button class="botao quieto" onclick={() => ir({ tipo: 'jogo', jogo: r.jogo })}>Ver minhas anotações</button>
      <button class="botao quieto" onclick={cancelarSessao}>Cancelar sessão</button>
    </div>
  </div>
</div>

<style>
  .tela { position: relative; min-height: 100%; display: grid; place-items: center; overflow: hidden; }
  .arte { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0.16; }
  .centro { position: relative; width: min(640px, 100%); padding: 48px 32px; }
  .nome { color: var(--acento); font: 500 17px/24px var(--titulo); }
  h1 { font-size: 40px; line-height: 48px; letter-spacing: -0.02em; margin: 8px 0 32px; overflow-wrap: anywhere; }
  .tempo { font-size: 32px; line-height: 40px; }
  .barra { height: 4px; border-radius: 2px; background: rgb(237 237 237 / 0.12); margin: 12px 0; overflow: hidden; }
  .barra i { display: block; height: 100%; background: var(--acento); transform-origin: 0 0; transform: scaleX(var(--p)); }
  .centro > .botao { margin-top: 12px; }
  .meta { color: var(--suave); }
  .lembrou { margin: 40px 0 32px; }
  ul { padding: 0; margin-top: 8px; }
  .acoes { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
