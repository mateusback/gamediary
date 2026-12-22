<script lang="ts">
  import { LOCAL, tx } from '../lib/idioma'
  import { tick } from 'svelte'
  import ChevronLeft from '@lucide/svelte/icons/chevron-left'
  import ChevronRight from '@lucide/svelte/icons/chevron-right'
  import X from '@lucide/svelte/icons/x'
  import type { Jogo, Sessao } from '../lib/api'
  import { anexo, app, ir, matiz } from '../lib/estado.svelte'
  import { dataCurta, diaISO, duracao, joguei, plural } from '../lib/formato'

  import { humorDe } from '../lib/humor'
  import Selo from './Selo.svelte'

  interface Pagina { j: Jogo; s: Sessao }

  const SEMANA = [tx('domingo'), tx('segunda'), tx('terça'), tx('quarta'), tx('quinta'), tx('sexta'), tx('sábado')]
  const data = (iso: string) => {
    const [a, m, d] = iso.split('-').map(Number)
    return new Date(a, m - 1, d || 1)
  }
  const nomeMes = (iso: string) => data(iso).toLocaleDateString(LOCAL, { month: 'long' })

  // Mais recentes primeiro. Data que não é data fica só na página do jogo.
  const paginas = $derived(
    (app.bib?.jogos ?? [])
      .flatMap((j) => j.sessoes.map((s): Pagina => ({ j, s })))
      .filter(({ s }) => /^\d{4}-\d\d-\d\d/.test(s.data) && diaISO(data(s.data.slice(0, 10))) === s.data.slice(0, 10))
      .sort((a, b) => b.s.data.localeCompare(a.s.data)),
  )
  const porDia = $derived(Map.groupBy(paginas, (p) => p.s.data.slice(0, 10)))

  const hoje = $derived(diaISO(new Date(app.agora)))
  const mes = $derived(app.mes ?? hoje.slice(0, 7))
  const primeiro = $derived([hoje.slice(0, 7), paginas.at(-1)?.s.data.slice(0, 7) ?? hoje].sort()[0].slice(0, 7))
  const ultimo = $derived([hoje.slice(0, 7), paginas[0]?.s.data.slice(0, 7) ?? ''].sort()[1])
  let dia = $state<string | null>(null)

  const semanas = $derived.by(() => {
    const um = data(mes)
    const vazios = um.getDay()
    const total = new Date(um.getFullYear(), um.getMonth() + 1, 0).getDate()
    return Array.from({ length: Math.ceil((vazios + total) / 7) }, (_, s) =>
      Array.from({ length: 7 }, (_, d) => {
        const n = s * 7 + d - vazios + 1
        return n < 1 || n > total ? null : `${mes}-${String(n).padStart(2, '0')}`
      }),
    )
  })

  function resumoDia(iso: string) {
    const l = porDia.get(iso) ?? []
    const jogadas = l.filter((p) => joguei(p.s))
    const minutos = new Map<Jogo, number>()
    for (const { j, s } of jogadas) minutos.set(j, (minutos.get(j) ?? 0) + s.minutos)
    const jogos = [...minutos].sort((a, b) => b[1] - a[1]).map(([j]) => j)
    // Num dia de várias sessões vale o último sentimento.
    const humor = l.find((p) => humorDe(p.s.como_foi))?.s.como_foi ?? null
    const oque = jogadas.length
      ? `${plural(jogadas.length, 'sessão', 'sessões')}, ${jogos.map((j) => j.nome).join(` ${tx('e')} `)}`
      : l.length ? tx('só escrita') : tx('nenhuma sessão')
    return { paginas: l.length, sessoes: jogadas.length, jogos, humor, rotulo: [tx('{d} de {mes}', { d: Number(iso.slice(8)), mes: nomeMes(iso) }), oque, humorDe(humor)?.nome.toLowerCase()].filter(Boolean).join(', ') }
  }

  const lista = $derived(dia ? (porDia.get(dia) ?? []) : paginas.filter((p) => p.s.data.startsWith(mes)))
  const soma = $derived.by(() => {
    const l = lista.filter((p) => joguei(p.s))
    if (!l.length) return lista.length ? tx('Só escrita') : tx('Nenhuma sessão')
    return `${plural(l.length, 'sessão', 'sessões')}, ${duracao(l.reduce((t, p) => t + p.s.minutos, 0))}`
  })

  function mudarMes(m: string) {
    app.mes = m === hoje.slice(0, 7) ? null : m
    dia = null
  }
  const andar = (n: number) => {
    const d = data(mes)
    mudarMes(diaISO(new Date(d.getFullYear(), d.getMonth() + n, 1)).slice(0, 7))
  }

  let elLista = $state<HTMLElement>()
  const abrir = (p: Pagina) => ir({ tipo: 'sessao', jogo: p.j.id, sessao: p.s.id })
  async function clicar(iso: string) {
    const l = porDia.get(iso)
    cursor = iso
    if (!l) return
    if (l.length === 1) return void abrir(l[0])
    dia = dia === iso ? null : iso
    await tick()
    if (dia) elLista?.scrollIntoView({ block: 'nearest' })
  }

  // Um só ponto de parada no Tab; dentro dele, as setas.
  let cursor = $state<string | null>(null)
  let grade: HTMLElement
  const parada = $derived([cursor, dia, hoje].find((d) => d?.startsWith(mes)) ?? `${mes}-01`)
  async function tecla(e: KeyboardEvent) {
    if (e.ctrlKey || e.altKey) return
    if (e.key === 'Escape') return void (dia = null)
    const d = data(parada)
    const [a, m, n, s] = [d.getFullYear(), d.getMonth(), d.getDate(), d.getDay()]
    const noMes = (x: number) => new Date(a, m + x, Math.min(n, new Date(a, m + x + 1, 0).getDate()))
    const saltos: Record<string, () => Date> = {
      ArrowLeft: () => new Date(a, m, n - 1), ArrowRight: () => new Date(a, m, n + 1),
      ArrowUp: () => new Date(a, m, n - 7), ArrowDown: () => new Date(a, m, n + 7),
      Home: () => new Date(a, m, n - s), End: () => new Date(a, m, n + 6 - s),
      PageUp: () => noMes(-1), PageDown: () => noMes(1),
    }
    const para = saltos[e.key]?.()
    if (!para) return
    e.preventDefault()
    const iso = diaISO(para)
    if (iso.slice(0, 7) < primeiro || iso.slice(0, 7) > ultimo) return
    if (!iso.startsWith(mes)) mudarMes(iso.slice(0, 7))
    cursor = iso
    await tick()
    grade.querySelector<HTMLElement>('[tabindex="0"]')?.focus()
  }
</script>

{#snippet arte(j: Jogo)}
  {const img = $derived(j.capa ?? j.fundo)}
  {#if img}<img src={anexo(img)} alt="" />{:else}<b class="semcapa" style:--h={matiz(j)} aria-hidden="true">{j.nome[0]}</b>{/if}
{/snippet}

<div class="pagina">
  <header>
    <h1 aria-live="polite">{nomeMes(mes)}{mes.slice(0, 4) === hoje.slice(0, 4) ? '' : ` ${mes.slice(0, 4)}`}</h1>
    {#if app.mes}<button class="botao quieto" onclick={() => mudarMes(hoje.slice(0, 7))}>{tx('Hoje')}</button>{/if}
    <button class="icone" onclick={() => andar(-1)} disabled={mes <= primeiro} aria-label={tx('Mês anterior')} title={tx('Mês anterior')}><ChevronLeft size={20} /></button>
    <button class="icone" onclick={() => andar(1)} disabled={mes >= ultimo} aria-label={tx('Próximo mês')} title={tx('Próximo mês')}><ChevronRight size={20} /></button>
  </header>

  <div class="colunas">
    <!-- svelte-ignore a11y_interactive_supports_focus -->
    <div class="grade" role="grid" aria-label={nomeMes(mes)} bind:this={grade} onkeydown={tecla}>
      <div class="semana nomes" role="row">
        {#each SEMANA as s}<span role="columnheader" aria-label={s}>{s.slice(0, 3)}</span>{/each}
      </div>
      {#each semanas as s}
        <div class="semana" role="row">
          {#each s as iso, i (iso ?? i)}
            {#if iso}
              {const r = $derived(resumoDia(iso))}
              <div role="gridcell" aria-selected={iso === dia}>
                <button
                  class={['dia num', { capa: r.jogos.length, hoje: iso === hoje, futuro: iso > hoje && !r.paginas, marcado: iso === dia }]}
                  tabindex={iso === parada ? 0 : -1}
                  aria-label={r.rotulo} title={r.rotulo}
                  aria-disabled={!r.paginas}
                  aria-current={iso === hoje ? 'date' : undefined}
                  onclick={() => clicar(iso)}
                >
                  {#if r.jogos.length}<span class="artes">{#each r.jogos.slice(0, 3) as j (j.id)}{@render arte(j)}{/each}</span>{/if}
                  <span class="n">{Number(iso.slice(8))}</span>
                  {#if r.humor}<span class="como"><Selo valor={r.humor} /></span>{/if}
                  {#if r.sessoes > 1}<span class="vezes">{r.sessoes}×</span>{:else if r.paginas && !r.sessoes && !r.humor}<i class="ponto"></i>{/if}
                </button>
              </div>
            {:else}<div role="gridcell"></div>{/if}
          {/each}
        </div>
      {/each}
    </div>

    <section class="lista" bind:this={elLista} aria-label={tx('Sessões')}>
      <h2 class="num">
        {dia ? `${dataCurta(dia)}, ${soma.toLowerCase()}` : soma}
        {#if dia}<button class="icone" onclick={() => (dia = null)} aria-label={tx('Ver o mês todo')} title={tx('Ver o mês todo')}><X size={16} /></button>{/if}
      </h2>
      {#each lista as p (p.j.id + '/' + p.s.id)}
        {const nome = $derived(p.s.titulo || p.s.resumo)}
        <button class="sessao" onclick={() => abrir(p)}>
          <span class="quadro">{@render arte(p.j)}</span>
          <span class="textos">
            <span>{nome || p.j.nome}</span>
            <span class="meta num">{[nome && p.j.nome, !dia && dataCurta(p.s.data), joguei(p.s) ? duracao(p.s.minutos) : tx('só escrita')].filter(Boolean).join(', ')}</span>
          </span>
          {#if p.s.como_foi}<Selo valor={p.s.como_foi} />{/if}
        </button>
      {/each}
    </section>
  </div>
</div>

<style>
  .pagina { max-width: 1104px; margin: 0 auto; padding: 32px 32px 48px; }
  header { display: flex; align-items: center; gap: 4px; margin-bottom: 24px; }
  h1 { flex: 1; }
  h1::first-letter { text-transform: uppercase; }
  header .icone { width: 36px; height: 36px; border-radius: 8px; }
  .icone:disabled { pointer-events: none; }
  .colunas { display: grid; grid-template-columns: minmax(0, 1fr) 280px; gap: 48px; align-items: start; }
  .grade { display: grid; gap: 8px; }
  .semana { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 8px; }
  .nomes { font-size: 13px; line-height: 20px; color: var(--apagado); padding-left: 8px; }
  .dia {
    position: relative; display: block; width: 100%; aspect-ratio: 4 / 5; border-radius: 10px; color: var(--suave); cursor: default;
    box-shadow: inset 0 0 0 1px var(--fio); transition: background-color 140ms var(--curva);
  }
  .dia[aria-disabled='false'] { cursor: pointer; }
  .dia[aria-disabled='false']:not(.capa) { background: var(--alto); }
  .dia[aria-disabled='false']:not(.capa):hover { background: var(--mais-alto); }
  .artes { position: absolute; inset: 0; display: flex; gap: 2px; border-radius: inherit; overflow: hidden; }
  .artes > :global(*) { flex: 1; min-width: 0; height: 100%; object-fit: cover; object-position: 50% 30%; }
  .semcapa {
    display: grid; place-items: center; font-weight: 500; font-size: 20px; color: var(--texto);
    background: light-dark(oklch(0.84 0.06 var(--h)), oklch(0.42 0.06 var(--h)));
  }
  .dia.capa::after, .quadro::after { content: ''; position: absolute; inset: 0; border-radius: inherit; box-shadow: inset 0 0 0 1px var(--fio); transition: background-color 140ms var(--curva); }
  .dia.capa:hover::after { background: rgb(255 255 255 / 0.12); }
  .n, .vezes { position: absolute; z-index: 1; font-size: 13px; line-height: 24px; min-width: 24px; padding: 0 8px; text-align: center; }
  .n { inset: 0 auto auto 0; border-radius: 10px 0; }
  .capa .n { background: rgb(15 15 16 / 0.8); color: #fff; }
  .hoje .n, .hoje.capa .n { background: var(--acento); color: var(--fundo); font-weight: 500; }
  .vezes { inset: auto 0 0 auto; border-radius: 10px 0; background: #fff; color: #1c1b19; font-weight: 500; }
  .como { position: absolute; z-index: 1; left: 6px; bottom: 6px; display: grid; }
  .ponto { position: absolute; left: calc(50% - 3px); bottom: 16px; width: 6px; height: 6px; border-radius: 3px; background: var(--apagado); }
  .futuro { opacity: 0.45; }
  .marcado { outline: 2px solid var(--texto); outline-offset: 2px; }
  h2 { display: flex; align-items: center; justify-content: space-between; height: 28px; margin-bottom: 8px; font-size: 14px; }
  .sessao {
    display: flex; align-items: center; gap: 12px; width: calc(100% + 16px); margin: 0 -8px; padding: 8px; border-radius: 10px;
    transition: background-color 140ms var(--curva);
  }
  .sessao:hover { background: color-mix(in oklch, var(--alto) 60%, transparent); }
  .quadro { position: relative; width: 40px; height: 56px; flex: none; border-radius: 6px; overflow: hidden; }
  .quadro > :global(*) { display: grid; width: 100%; height: 100%; object-fit: cover; }
  .textos { flex: 1; min-width: 0; font-size: 14px; line-height: 20px; }
  .textos span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  @media (max-width: 1080px) { .colunas { grid-template-columns: minmax(0, 1fr); gap: 32px; } .dia { aspect-ratio: 1; } }
</style>
