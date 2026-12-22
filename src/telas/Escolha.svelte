<script lang="ts">
  import { tx } from '../lib/idioma'
  import ArrowLeft from '@lucide/svelte/icons/arrow-left'
  import Shuffle from '@lucide/svelte/icons/shuffle'
  import { api } from '../lib/api'
  import { anexo, app, dados, ir, matiz, recarregar, tentar } from '../lib/estado.svelte'
  import { duracao, faz, diaISO } from '../lib/formato'

  interface Opcao {
    chave: string
    nome: string
    jogo: string | null
    steam: number | null
    capa: string | null
    minutos: number
    dias: number
    proximo: string
    status: string
    cor: number
  }
  const DIA = 864e5
  const diasDesde = (ms: number) => (ms ? Math.floor((Date.now() - ms) / DIA) : Infinity)

  const todas = $derived.by((): Opcao[] => {
    const steam = new Map(app.instalados.map((i) => [i.id, i]))
    const meus = (app.bib?.jogos ?? []).map((j): Opcao => {
      const s = j.steam ? steam.get(j.steam) : undefined
      if (j.steam) steam.delete(j.steam)
      const ultima = Math.max(j.sessoes[0] ? new Date(j.sessoes[0].data).getTime() || 0 : 0, (s?.ultima ?? 0) * 1000)
      return {
        chave: 'j' + j.id, nome: j.nome, jogo: j.id, steam: j.steam,
        capa: j.capa ? anexo(j.capa) : null,
        minutos: Math.max(s?.minutos ?? 0, j.sessoes.reduce((a, x) => a + x.minutos, 0)),
        dias: diasDesde(ultima), proximo: j.proximo ?? '', status: j.status, cor: matiz(j),
      }
    })
    const outros = [...steam.values()].map((s): Opcao => ({
      chave: 's' + s.id, nome: s.nome, jogo: null, steam: s.id,
      capa: `https://cdn.cloudflare.steamstatic.com/steam/apps/${s.id}/library_600x900.jpg`,
      minutos: s.minutos, dias: diasDesde(s.ultima * 1000), proximo: '', status: '', cor: (s.id * 47) % 360,
    }))
    return [...meus, ...outros]
  })

  // Uma opção de cada tipo, para comparar razões diferentes e não capas.
  const tipos = $derived.by(() => {
    const vivas = todas.filter((o) => !['zerado', 'largado'].includes(o.status))
    const porUso = [...vivas].sort((a, b) => a.dias - b.dias)
    const embalado = porUso.filter((o) => o.dias < 21)
    const parado = porUso.filter((o) => o.dias >= 21 && o.minutos >= 30)
    const novo = porUso.filter((o) => o.dias >= 21 && o.minutos < 30)
    return [embalado, parado, novo]
  })
  let volta = $state(0)
  const tres = $derived.by(() => {
    const saida: Opcao[] = []
    const usar = (l: Opcao[], n: number) => {
      for (let i = 0; i < l.length; i++) {
        const o = l[(n + i) % l.length]
        if (!saida.includes(o)) return void saida.push(o)
      }
    }
    for (const l of tipos) usar(l, volta)
    for (let k = 1; saida.length < 3 && k < 4; k++) for (const l of tipos) if (saida.length < 3) usar(l, volta + k)
    return saida
  })
  const vivas = $derived(tipos.reduce((a, l) => a + l.length, 0))

  function razao(o: Opcao) {
    if (o.dias === Infinity) return tx('Nunca aberto')
    const quando = faz(diaISO(new Date(Date.now() - o.dias * DIA)))
    if (o.minutos < 30) return tx('Só uma olhada, {quando}', { quando })
    return tx('{tempo} jogadas, {quando}', { tempo: duracao(o.minutos), quando })
  }

  let termo = $state('')
  const dobrar = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const achadas = $derived(
    termo.trim() ? todas.filter((o) => dobrar(o.nome).includes(dobrar(termo.trim()))).slice(0, 6) : [],
  )

  let manual = $state<Opcao | null>(null)
  const escolhida = $derived(manual ?? todas.find((o) => o.jogo && o.jogo === app.escolha) ?? null)
  let meta = $state(3)
  let passo = $state('')
  let salvando = $state(false)
  function pegar(o: Opcao) {
    manual = o
    passo = o.proximo
  }
  $effect(() => {
    if (!manual && escolhida) pegar(escolhida)
  })
  function voltar() {
    manual = null
    app.escolha = ''
  }

  async function combinar(e: Event) {
    e.preventDefault()
    const o = escolhida
    if (!o || salvando) return
    salvando = true
    const deu = await tentar(async () => {
      let id = o.jogo
      if (id) {
        const j = app.bib!.jogos.find((x) => x.id === id)!
        await api.editarJogo(id, { ...dados(j), status: 'jogando' })
      } else {
        const a = await api.steamArtes(o.steam!)
        id = await api.criarJogo({ nome: o.nome, status: 'jogando', plataforma: 'PC', steam: o.steam, programa: null, ...a })
      }
      await api.definirProximo(id, passo)
      await api.focar(id, meta)
    })
    salvando = false
    if (deu) await ir({ tipo: 'continuar' })
    else await recarregar()
  }
</script>

{#if escolhida}
  <form class="combinado" onsubmit={combinar} style:--h={escolhida.cor}>
    <button type="button" class="botao quieto volta" onclick={voltar}><ArrowLeft size={16} />{tx('Ver outros')}</button>
    <div class="lado">
      <div class="capa">
        <b>{escolhida.nome}</b>
        {#if escolhida.capa}<img src={escolhida.capa} alt="" onerror={(e) => ((e.currentTarget as HTMLElement).hidden = true)} />{/if}
      </div>
      <div class="campos">
        <h1>{escolhida.nome}</h1>
        <fieldset>
          <legend>{tx('Por quantas sessões')}</legend>
          <div class="chips">
            {#each [3, 5, 10] as n}<label><input type="radio" name="meta" value={n} bind:group={meta} />{n}</label>{/each}
          </div>
          <p class="meta">{tx('Depois delas você decide se continua. Parar também vale')}</p>
        </fieldset>
        <label class="passo">{tx('Por onde você começa')}
          <input class="campo" bind:value={passo} placeholder={tx('Uma coisa pequena, como passar da primeira área')} />
        </label>
        <button class="botao forte" disabled={salvando}>{salvando ? tx('Preparando') : tx('Vai ser esse')}</button>
      </div>
    </div>
  </form>
{:else}
  <div class="escolha">
    <h1>{tx('Um jogo por vez')}</h1>
    {#if vivas}
      <p class="sub">{tx('Escolha um para as próximas sessões. Os outros ficam guardados e não vão a lugar nenhum')}</p>
      <div class="tres">
        {#each tres as o (o.chave)}
          <button style:--h={o.cor} onclick={() => pegar(o)}>
            <span class="capa">
              <b>{o.nome}</b>
              {#if o.capa}<img src={o.capa} alt="" onerror={(e) => ((e.currentTarget as HTMLElement).hidden = true)} />{/if}
            </span>
            <strong>{o.nome}</strong>
            <small class="meta">{razao(o)}</small>
          </button>
        {/each}
      </div>
      <div class="pe">
        {#if vivas > 3}<button class="botao" onclick={() => volta++}><Shuffle size={16} />{tx('Outros três')}</button>{/if}
        <input class="campo" bind:value={termo} placeholder={tx('Já sei qual é')} aria-label={tx('Procurar pelo nome')} />
        <button class="botao quieto" onclick={() => (app.ficha = 'novo')}>{tx('É de console')}</button>
      </div>
      {#if termo.trim()}
        <ul>
          {#each achadas as o (o.chave)}
            <li><button onclick={() => pegar(o)}>{o.nome}<small class="meta">{razao(o)}</small></button></li>
          {:else}<li class="meta">{tx('Nenhum jogo instalado com esse nome')}</li>{/each}
        </ul>
      {:else if volta >= 3}
        <p class="meta">{tx('Ainda em dúvida? Qualquer um serve, são só 3 sessões')}</p>
      {/if}
    {:else}
      <p class="sub">{tx('Não encontrei jogos instalados pela Steam neste PC. Adicione o que você quer jogar')}</p>
      <button class="botao forte" onclick={() => (app.ficha = 'novo')}>{tx('Adicionar jogo')}</button>
    {/if}
  </div>
{/if}

<style>
  .escolha { max-width: 800px; margin: 0 auto; padding: 64px 32px 80px; }
  h1 { font-size: 40px; line-height: 44px; letter-spacing: -0.02em; }
  .sub { color: var(--suave); font-size: 17px; line-height: 26px; margin: 12px 0 32px; max-width: 560px; }
  .tres { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px; }
  .tres button { display: grid; align-content: start; }
  .capa { position: relative; display: block; aspect-ratio: 2 / 3; border-radius: 12px; overflow: hidden; background: oklch(0.42 0.06 var(--h)); color: #fff; }
  .capa b { position: absolute; inset: auto 16px 16px; font: 500 20px/24px 'Instrument Sans Variable', sans-serif; overflow-wrap: anywhere; }
  .capa img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .tres .capa { transition: transform 160ms var(--curva); }
  .tres button:hover .capa { transform: translateY(-4px); }
  .tres strong { font-weight: 500; margin-top: 12px; }
  .pe { display: flex; gap: 12px; margin-top: 32px; }
  .pe .campo { flex: 1; }
  ul { list-style: none; padding: 0; margin-top: 8px; }
  li button { display: flex; justify-content: space-between; gap: 16px; width: 100%; padding: 8px 12px; border-radius: 8px; }
  li button:hover { background: var(--alto); }
  li.meta { padding: 8px 12px; }
  .escolha > .meta { margin-top: 16px; }
  .combinado { max-width: 800px; margin: 0 auto; padding: 40px 32px 80px; }
  .volta { margin: 0 0 24px -12px; }
  .lado { display: grid; grid-template-columns: 264px minmax(0, 1fr); gap: 40px; align-items: center; }
  .campos { display: grid; gap: 28px; justify-items: start; }
  fieldset { border: 0; padding: 0; }
  legend, .passo { color: var(--suave); font-size: 14px; }
  legend { margin-bottom: 8px; padding: 0; }
  fieldset .meta { margin-top: 8px; }
  .passo { display: grid; gap: 8px; width: 100%; }
  .passo .campo { height: 44px; color: var(--texto); font-size: 15px; }
  .campos .botao { height: 48px; padding: 0 24px; font-size: 16px; }
</style>
