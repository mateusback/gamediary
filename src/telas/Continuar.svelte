<script lang="ts">
  import Check from '@lucide/svelte/icons/check'
  import CornerRightUp from '@lucide/svelte/icons/corner-right-up'
  import PenLine from '@lucide/svelte/icons/pen-line'
  import Play from '@lucide/svelte/icons/play'
  import { api, type Tarefa as T } from '../lib/api'
  import {
    anexo, aoSair, app, avisar, dados, escrever, foco, ir, jaJoguei, jogar, jogoDaVez, mudarAlvo, mudarVigia, recarregar, tentar,
  } from '../lib/estado.svelte'
  import { diaISO, duracao, faz, plural } from '../lib/formato'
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
  const jogouHoje = $derived(!!ultima?.data.startsWith(hoje))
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
      await api.focar(null, 0, 'zerei')
    })
    await recarregar()
    if (deu) avisar(`${nome} zerado`)
  }

  const TEMPOS = [[30, '30 min'], [60, '1 h'], [120, '2 h'], [0, 'Sem limite']] as const

  const SEMANAS = 26
  const calendario = $derived.by(() => {
    const dias = new Map<string, { min: number; nomes: Set<string> }>()
    for (const x of jogos)
      for (const s of x.sessoes) {
        const k = s.data.slice(0, 10)
        const d = dias.get(k) ?? { min: 0, nomes: new Set() }
        d.min += s.minutos
        d.nomes.add(x.nome)
        dias.set(k, d)
      }
    const [a, m, d] = hoje.split('-').map(Number)
    const fim = new Date(a, m - 1, d)
    const ini = new Date(a, m - 1, d - fim.getDay() - (SEMANAS - 1) * 7)
    return Array.from({ length: SEMANAS * 7 }, (_, i) => {
      const dia = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + i)
      const x = dias.get(diaISO(dia))
      return {
        futuro: dia > fim,
        nivel: x ? (x.min >= 120 ? 3 : x.min >= 45 ? 2 : 1) : 0,
        dica: `${dia.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })}${
          x ? `: ${[...x.nomes].join(', ')}${x.min ? `, ${duracao(x.min)}` : ''}` : ''
        }`,
      }
    })
  })
  const mes = $derived.by(() => {
    const l = jogos.flatMap((x) => x.sessoes).filter((s) => s.data.startsWith(hoje.slice(0, 7)))
    const min = l.reduce((a, s) => a + s.minutos, 0)
    const nome = new Date(app.agora).toLocaleDateString('pt-BR', { month: 'long' })
    return l.length ? `${plural(l.length, 'sessão', 'sessões')}${min ? ` e ${duracao(min)}` : ''} em ${nome}` : `Nenhuma sessão em ${nome} ainda`
  })
</script>

{#if !j || !f || app.escolha !== null}
  <Escolha />
{:else}
  <section class="palco">
    {#if j.fundo || j.capa}<img class="arte" src={anexo((j.fundo ?? j.capa)!)} alt="" />{/if}
    <div class="frente">
      <button class="nome" onclick={() => ir({ tipo: 'jogo', jogo: j.id })}>{j.nome}</button>
      <Blocos feitas={f.feitas} meta={f.meta} />

      {#if f.feitas >= f.meta}
        <h1>Combinado cumprido. E agora</h1>
        <div class="acoes">
          <button class="botao forte" onclick={renovar}><Play size={16} />Mais 5 sessões</button>
          <button class="botao" onclick={zerei}><Check size={16} />Zerei</button>
          <button class="botao" onclick={() => (app.troca = '')}>Escolher outro</button>
        </div>
      {:else}
        <label class="passo">
          <span>Próximo passo</span>
          <input
            value={passo} placeholder="Por onde você começa" spellcheck="false"
            oninput={(e) => (rascunho = e.currentTarget.value)}
            onblur={() => tentar(salvarPasso)}
            onkeydown={(e) => e.key === 'Enter' && jogar(j)}
          />
        </label>
        <div class="acoes">
          <button class="botao forte jogar" onclick={() => jogar(j)}><Play size={18} />Jogar</button>
          <div class="chips" role="radiogroup" aria-label="Quanto tempo">
            {#each TEMPOS as [min, nome]}
              <label><input type="radio" name="alvo" checked={app.alvo === min} onchange={() => mudarAlvo(min)} />{nome}</label>
            {/each}
          </div>
          <button class="botao quieto" onclick={() => jaJoguei(j)}>Já joguei</button>
        </div>
      {/if}
      {#if ultima}
        <button class="parou" onclick={() => ir({ tipo: 'sessao', jogo: j.id, sessao: ultima.id })}>
          <span>{faz(ultima.data)}</span>{ultima.resumo || ultima.titulo || 'Você não escreveu nada'}
        </button>
      {/if}
    </div>
  </section>

  <div class="pagina">
    <section>
      <header>
        <h2>Para fazer</h2>
        <button class="botao quieto" onclick={() => escrever(j.id)}><PenLine size={16} />Escrever no diário</button>
      </header>
      <NovaTarefa jogo={j.id} dica="Algo para tentar, ou um link para ver depois" />
      <ul>
        {#each abertas.slice(0, 5) as t (t.arquivo + t.linha + t.bruto)}
          <Tarefa {t} jogo={j.id}>
            {#if t.texto && t.texto !== passo}
              <button class="agora" onclick={() => fazerAgora(t)} title="Virar o próximo passo"><CornerRightUp size={16} />Fazer agora</button>
            {/if}
          </Tarefa>
        {/each}
      </ul>
      {#if abertas.length > 5}
        <button class="mais" onclick={() => ir({ tipo: 'jogo', jogo: j.id })}>Ver mais {abertas.length - 5}</button>
      {/if}

      {#if links.length}
        <h2 class="depois">Para ver depois de jogar</h2>
        {#if jogouHoje || verLinks}
          <ul>{#each links as t (t.arquivo + t.linha + t.bruto)}<Tarefa {t} jogo={j.id} />{/each}</ul>
        {:else}
          <p class="vazio">
            {plural(links.length, 'link guardado', 'links guardados')}, à sua espera depois da sessão de hoje
            <button class="mesmo" onclick={() => (verLinks = true)}>Ver mesmo assim</button>
          </p>
        {/if}
      {/if}
    </section>

    <aside>
      <h2>Seus dias</h2>
      <div class="dias" role="img" aria-label={mes}>
        {#each calendario as d}<i class={[`n${d.nivel}`, { futuro: d.futuro }]} title={d.dica}></i>{/each}
      </div>
      <p class="meta">{mes}</p>
      <label class="vigia">
        <input type="checkbox" class="caixa" checked={app.vigiar} onchange={(e) => mudarVigia(e.currentTarget.checked)} />
        Me lembrar do jogo da vez quando eu abrir outro na Steam
      </label>
      <button class="mais" onclick={() => (app.troca = '')}>Trocar de jogo</button>
    </aside>
  </div>
{/if}

<style>
  .palco { position: relative; min-height: 520px; display: flex; align-items: flex-end; overflow: hidden; background: oklch(0.25 0.035 var(--h)); }
  .arte { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 25%; }
  .palco::after { content: ''; position: absolute; inset: 0; background: linear-gradient(to top, #141415 0%, rgb(20 20 21 / 0.88) 45%, rgb(20 20 21 / 0.1) 90%); }
  .frente { position: relative; z-index: 1; width: 100%; max-width: 1040px; margin: 0 auto; padding: 96px 32px 32px; }
  .nome { display: block; font: 500 20px/28px var(--titulo); margin-bottom: 8px; }
  .nome:hover { color: var(--acento); }
  h1 { font-size: 40px; line-height: 48px; letter-spacing: -0.02em; margin-top: 24px; }
  .passo { display: block; margin-top: 24px; }
  .passo span { font-size: 14px; line-height: 20px; color: #c4c4c8; }
  .passo input {
    display: block; width: 100%; padding: 4px 0; background: none; border: 0; border-bottom: 1px solid transparent; outline: 0;
    font: 500 40px/48px var(--titulo); letter-spacing: -0.02em; text-overflow: ellipsis;
  }
  .passo input::placeholder { color: #909096; }
  .passo input:hover { border-color: rgb(237 237 237 / 0.2); }
  .passo input:focus { border-color: var(--acento); }
  .acoes { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 16px; margin-top: 24px; }
  .acoes .botao { height: 44px; padding: 0 20px; font-size: 15px; }
  .acoes .jogar { height: 52px; padding: 0 32px; font-size: 17px; }
  .parou { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; max-width: 720px; margin-top: 24px; color: #c4c4c8; }
  .parou:hover { color: var(--texto); }
  .parou span { font: 400 12px/22px var(--mono); margin-right: 12px; color: var(--acento); }
  .pagina { max-width: 1040px; margin: 0 auto; padding: 24px 32px 80px; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 56px; }
  header { display: flex; align-items: center; justify-content: space-between; min-height: 36px; margin-bottom: 8px; }
  ul { padding: 0; margin-top: 8px; }
  .depois { margin: 32px 0 4px; }
  .mesmo { color: var(--apagado); text-decoration: underline; text-underline-offset: 3px; margin-left: 8px; }
  .mesmo:hover { color: var(--texto); }
  .agora { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; line-height: 20px; color: var(--apagado); }
  .agora:hover { color: var(--acento); }
  .mais { color: var(--apagado); font-size: 14px; padding-top: 8px; }
  .mais:hover { color: var(--acento); }
  aside { width: 412px; }
  aside h2 { line-height: 36px; margin-bottom: 8px; }
  .dias { display: grid; grid-template-rows: repeat(7, 12px); grid-auto-flow: column; grid-auto-columns: 12px; gap: 4px; margin-bottom: 12px; }
  .dias i { border-radius: 3px; background: #212123; }
  .dias .n1 { background: color-mix(in oklch, var(--acento) 35%, #212123); }
  .dias .n2 { background: color-mix(in oklch, var(--acento) 65%, #212123); }
  .dias .n3 { background: var(--acento); }
  .dias .futuro { visibility: hidden; }
  .vigia { display: flex; gap: 12px; margin-top: 24px; font-size: 14px; line-height: 20px; color: var(--suave); cursor: pointer; }
  .vigia .caixa { margin-top: 2px; }
  @media (max-width: 1160px) { .pagina { grid-template-columns: minmax(0, 1fr); } }
</style>
