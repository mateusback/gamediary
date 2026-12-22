<script lang="ts">
  import { LOCAL, tx } from '../lib/idioma'
  import Play from '@lucide/svelte/icons/play'
  import { api, type Tarefa as T } from '../lib/api'
  import {
    anexo, aoSair, app, avisar, dados, escrever, foco, ir, jaJoguei, jogar, jogoDaVez, mudarAlvo, mudarVigia, recarregar, tentar,
  } from '../lib/estado.svelte'
  import { dataCurta, deixou, diaISO, duracao, faz, joguei, plural } from '../lib/formato'
  import Atalho from './Atalho.svelte'
  import Blocos from './Blocos.svelte'
  import Escolha from './Escolha.svelte'
  import NovaTarefa from './NovaTarefa.svelte'
  import Tarefa from './Tarefa.svelte'

  const jogos = $derived(app.bib?.jogos ?? [])
  const j = $derived(jogoDaVez())
  const f = $derived(foco())
  const ultima = $derived(j?.sessoes[0])
  const abertas = $derived(j?.tarefas.filter((t) => !t.feita && !t.link) ?? [])
  const links = $derived(j?.tarefas.filter((t) => !t.feita && t.link) ?? [])
  const hoje = $derived(diaISO(new Date(app.agora)))
  const jogouHoje = $derived.by(() => {
    if (!ultima) return false
    const ontem = new Date(app.agora)
    ontem.setDate(ontem.getDate() - 1)
    // Começou ontem e foi guardada hoje (o nome do arquivo é a hora de guardar): acabou de jogar.
    return ultima.data.startsWith(hoje) || (ultima.id.startsWith(hoje) && ultima.data.startsWith(diaISO(ontem)))
  })
  let verLinks = $state(false)

  // Enquanto ninguém digita, o campo acompanha o arquivo.
  let rascunho = $state<string | null>(null)
  const passo = $derived(rascunho ?? j?.proximo ?? '')
  async function salvarPasso() {
    if (rascunho === null || !j) return
    await api.definirProximo(j.id, rascunho)
    await recarregar()
    rascunho = null
  }
  $effect(() => {
    const sair = aoSair(salvarPasso)
    return () => void sair()
  })
  async function fazerAgora(t: T) {
    rascunho = t.texto
    await tentar(salvarPasso)
  }

  async function renovar() {
    if (j && (await tentar(() => api.focar(j.id, 5)))) await recarregar()
  }
  async function zerei() {
    if (!j) return
    const nome = j.nome
    const deu = await tentar(async () => {
      await api.editarJogo(j.id, { ...dados(j), status: 'zerado' })
      await api.focar(null, 0, tx('zerei'))
    })
    await recarregar()
    if (deu) avisar(tx('{nome} zerado', { nome }))
  }

  const TEMPOS = [[30, '30 min'], [60, duracao(60)], [120, duracao(120)], [0, tx('sem limite')]] as const

  // Tempo por semana, terminando na atual. Página escrita sem jogar não entra.
  const SEMANAS = 12
  const semanas = $derived.by(() => {
    const [a, m, d] = hoje.split('-').map(Number)
    const domingo = new Date(a, m - 1, d - new Date(a, m - 1, d).getDay())
    const l = Array.from({ length: SEMANAS }, (_, i) => {
      const de = new Date(domingo.getFullYear(), domingo.getMonth(), domingo.getDate() - (SEMANAS - 1 - i) * 7)
      const ate = new Date(de.getFullYear(), de.getMonth(), de.getDate() + 7)
      const [x, y] = [diaISO(de), diaISO(ate)]
      const min = jogos.flatMap((g) => g.sessoes).filter((s) => s.data >= x && s.data < y).reduce((t, s) => t + s.minutos, 0)
      return { min, dica: tx('Semana de {dia}: {tempo}', { dia: dataCurta(x), tempo: min ? duracao(min) : tx('sem jogar') }) }
    })
    const maior = Math.max(60, ...l.map((s) => s.min))
    return l.map((s) => ({ ...s, alto: s.min / maior }))
  })
  const mes = $derived.by(() => {
    const l = jogos.flatMap((x) => x.sessoes).filter((s) => joguei(s) && s.data.startsWith(hoje.slice(0, 7)))
    const min = l.reduce((a, s) => a + s.minutos, 0)
    const nome = new Date(app.agora).toLocaleDateString(LOCAL, { month: 'long' })
    return l.length ? tx('{sessoes} e {tempo} em {mes}', { sessoes: plural(l.length, 'sessão', 'sessões'), tempo: duracao(min), mes: nome }) : tx('Nenhuma sessão em {mes} ainda', { mes: nome })
  })
</script>

{#if !j || !f || app.escolha !== null}
  <Escolha />
{:else}
  <div class="pagina">
    <section class="vez">
      {#if j.fundo}<img class="arte" src={anexo(j.fundo)} alt="" />{/if}
      <div class="quem">
        {#if !j.fundo && j.capa}<img src={anexo(j.capa)} alt="" />{/if}
        <button onclick={() => ir({ tipo: 'jogo', jogo: j.id })}>{j.nome}</button>
        <Blocos feitas={f.feitas} meta={f.meta} />
      </div>

      {#if f.feitas >= f.meta}
        <h1>{tx('Combinado cumprido')}</h1>
        <div class="acoes">
          <button class="botao forte" onclick={renovar}>{tx('Mais 5 sessões')}</button>
          <button class="botao" onclick={zerei}>{tx('Zerei')}</button>
          <button class="botao quieto" onclick={() => (app.troca = '')}>{tx('Escolher outro')}</button>
        </div>
      {:else}
        <input
          class="passo" aria-label={tx('Próximo passo')} value={passo} placeholder={tx('Por onde você começa')} spellcheck="false"
          oninput={(e) => (rascunho = e.currentTarget.value)}
          onblur={() => tentar(salvarPasso)}
          onkeydown={(e) => e.key === 'Enter' && jogar(j)}
        />
        {#if ultima}
          <button class="parou" onclick={() => ir({ tipo: 'sessao', jogo: j.id, sessao: ultima.id })}>
            {tx('Da última vez, {quando}: {texto}', { quando: faz(ultima.data), texto: ultima.resumo || ultima.titulo || (deixou(ultima) ? tx('você deixou {oque}', { oque: deixou(ultima) }) : tx('você não escreveu nada')) })}
          </button>
        {/if}
        <div class="acoes">
          <button class="botao forte" onclick={() => jogar(j)}><Play size={16} />{tx('Jogar')}</button>
          <label class="tempo">{tx('por')}
            <select value={app.alvo} onchange={(e) => mudarAlvo(Number(e.currentTarget.value))} aria-label={tx('Quanto tempo')}>
              {#each TEMPOS as [min, nome]}<option value={min}>{nome}</option>{/each}
            </select>
          </label>
          <button class="botao quieto depois-de" onclick={() => jaJoguei(j)}>{tx('Já joguei')}</button>
        </div>
      {/if}
    </section>

    <div class="duas">
      <section>
        <header>
          <h2>{tx('Para fazer')}</h2>
          <button class="botao quieto" onclick={() => escrever(j.id)}>{tx('Escrever no diário')}</button>
        </header>
        <NovaTarefa jogo={j.id} dica={tx('Algo para tentar, ou um link')} />
        <ul>
          {#each abertas.slice(0, 5) as t (t.arquivo + t.linha + t.bruto)}
            <Tarefa {t} jogo={j.id}>
              {#if t.texto && t.texto !== passo}
                <button class="agora" onclick={() => fazerAgora(t)} title={tx('Virar o próximo passo')}>{tx('Fazer agora')}</button>
              {/if}
            </Tarefa>
          {/each}
        </ul>
        {#if abertas.length > 5}
          <button class="mais" onclick={() => ir({ tipo: 'jogo', jogo: j.id })}>{tx('Ver mais {n}', { n: abertas.length - 5 })}</button>
        {/if}

        {#if links.length}
          <h2 class="depois">{tx('Para ver depois de jogar')}</h2>
          {#if jogouHoje || verLinks}
            <ul>{#each links as t (t.arquivo + t.linha + t.bruto)}<Tarefa {t} jogo={j.id} />{/each}</ul>
          {:else}
            <p class="vazio">
              {tx('{links} para depois da sessão de hoje', { links: plural(links.length, 'link guardado', 'links guardados') })}
              <button class="mesmo" onclick={() => (verLinks = true)}>{tx('Ver mesmo assim')}</button>
            </p>
          {/if}
        {/if}
      </section>

      <aside>
        <h2>{tx('Suas semanas')}</h2>
        <div class="semanas" role="img" aria-label={mes}>
          {#each semanas as s, i}
            <span title={s.dica}><i class={{ atual: i === SEMANAS - 1 }} style:--a={s.alto}></i></span>
          {/each}
        </div>
        <p class="meta">{mes}</p>
        <label class="vigia">
          <input type="checkbox" class="caixa" checked={app.vigiar} onchange={(e) => mudarVigia(e.currentTarget.checked)} />
          {tx('Me lembrar dele quando eu abrir outro jogo na Steam')}
        </label>
        <label class="vigia">
          <input type="checkbox" class="caixa" checked={app.comWindows} onchange={(e) => tentar(() => api.mudarComWindows(e.currentTarget.checked))} />
          {tx('Abrir com o Windows, na bandeja')}
        </label>
        <Atalho />
        <button class="mais" onclick={() => (app.troca = '')}>{tx('Trocar de jogo')}</button>
      </aside>
    </div>
  </div>
{/if}

<style>
  .pagina { max-width: 944px; margin: 0 auto; padding: 24px 32px 80px; }
  .arte { display: block; width: 100%; height: clamp(180px, 34vh, 320px); object-fit: cover; object-position: 50% 25%; border-radius: 16px; margin-bottom: 28px; }
  .quem { display: flex; align-items: center; gap: 16px; }
  .quem img { width: 48px; height: 72px; object-fit: cover; border-radius: 8px; }
  .quem button { font-weight: 500; font-size: 16px; line-height: 24px; }
  .quem button:hover { color: var(--acento); }
  h1, .passo { font: 500 40px/48px 'Instrument Sans Variable', sans-serif; letter-spacing: -0.02em; margin-top: 8px; }
  .passo {
    display: block; width: 100%; padding: 0; background: none; border: 0; outline: 0; text-overflow: ellipsis;
    text-decoration: underline transparent 1px; text-underline-offset: 8px;
  }
  .passo::placeholder { color: var(--apagado); }
  .passo:hover { text-decoration-color: var(--fio); }
  .passo:focus { text-decoration-color: var(--acento); }
  .parou { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; max-width: 640px; margin-top: 8px; color: var(--suave); }
  .parou:hover { color: var(--texto); }
  .acoes { display: flex; align-items: center; gap: 12px; margin-top: 24px; }
  .acoes .botao { height: 44px; padding: 0 20px; font-size: 15px; }
  .acoes .forte { padding: 0 28px; }
  .tempo { display: flex; align-items: center; gap: 4px; color: var(--suave); }
  .tempo select { field-sizing: content; height: 44px; padding: 0 4px; border: 0; border-radius: 8px; background: transparent; color: var(--texto); font-weight: 500; cursor: pointer; }
  .tempo select:hover { background: var(--alto); }
  .acoes .depois-de { margin-left: auto; margin-right: -20px; }
  .duas { display: grid; grid-template-columns: minmax(0, 1fr) 264px; gap: 64px; margin-top: 64px; }
  header { display: flex; align-items: center; justify-content: space-between; height: 36px; margin-bottom: 8px; }
  header .botao { margin-right: -12px; }
  ul { padding: 0; margin-top: 8px; }
  .depois { margin: 32px 0 4px; }
  .mesmo { text-decoration: underline; text-underline-offset: 3px; margin-left: 8px; color: var(--apagado); }
  .mesmo:hover { color: var(--texto); }
  .agora { font-size: 13px; line-height: 20px; color: var(--apagado); }
  .agora:hover { color: var(--acento); }
  .mais { color: var(--apagado); font-size: 14px; line-height: 20px; margin-top: 12px; }
  .mais:hover { color: var(--texto); }
  aside h2 { line-height: 36px; margin-bottom: 8px; }
  .semanas { display: flex; gap: 8px; height: 72px; margin-bottom: 12px; }
  .semanas span { flex: 1; display: flex; align-items: flex-end; }
  .semanas i { width: 100%; height: calc(4px + (100% - 4px) * var(--a)); border-radius: 4px; background: var(--mais-alto); }
  .semanas .atual { background: var(--acento); }
  .vigia { display: flex; gap: 12px; margin-top: 32px; font-size: 14px; line-height: 20px; color: var(--suave); cursor: pointer; }
  .vigia + .vigia { margin-top: 12px; }
  .vigia .caixa { margin-top: 2px; }
  @media (max-width: 1080px) { .duas { grid-template-columns: minmax(0, 1fr); gap: 48px; margin-top: 48px; } }
</style>
