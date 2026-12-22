<script lang="ts">
  import { tx } from '../lib/idioma'
  import { onMount } from 'svelte'
  import { api } from '../lib/api'
  import { dataHora, diaISO } from '../lib/formato'
  import { falaDepois, falando, transcrever } from '../lib/voz'
  import {
    aoSair, app, avisar, cancelarSessao, descartarSessao, foco, guardarRelogio, ir, jogoDe, type Rascunho, tentar,
  } from '../lib/estado.svelte'
  import { fimAberto } from '../lib/momento'
  import Folha from './Folha.svelte'
  import Humor from './Humor.svelte'

  const r = app.relogio!
  const j = $derived(jogoDe(r.jogo))
  // Rascunho de versão antiga guardava os anexos fora do texto.
  const inicial = [r.fim!.texto, ...r.fim!.anexos.map((a) => `![[${a}]]`)].filter(Boolean).join('\n')
  let d = $state<Rascunho>({ ...r.fim!, texto: inicial, anexos: [] })
  let folha: ReturnType<typeof Folha>
  let minutos = $state(Math.max(1, Math.round(r.acumulado / 60000)))
  let salvando = $state(false)
  // O que ficou pendente no jogo vira sugestão, para não encarar um campo vazio.
  const sugestoes = $derived(
    (j?.tarefas ?? []).filter((t) => !t.feita && !t.link && t.texto && !(d.cumprido === 'sim' && t.texto === r.objetivo)).slice(0, 3),
  )

  let acabou = false
  $effect(() => {
    const fim = $state.snapshot(d)
    if (!acabou) guardarRelogio({ ...r, acumulado: (minutos || 1) * 60000, fim })
  })

  /** Falas ainda não escritas na folha; ao guardar, seguem para a página. */
  const textos = new Map<string, Promise<string>>()
  async function falar(nome: string, texto?: Promise<string>) {
    if (!texto && (falando.has(nome) || textos.has(nome))) return
    const p = texto ?? transcrever(nome, r.jogo)
    textos.set(nome, p)
    await tentar(async () => {
      const t = await p.catch((e) => (textos.delete(nome), Promise.reject(e)))
      if (acabou) return
      textos.delete(nome)
      if (t) folha.por(nome, t)
      else avisar(tx('Não ouvi nenhuma fala nesse áudio'))
    })
  }
  // O que foi falado durante o jogo vira texto agora, um por vez, que o processador já está livre.
  onMount(async () => {
    const falas = d.falas ?? []
    if (!falas.length || !(await api.vozPronta().catch(() => false))) return
    let antes: Promise<unknown> = Promise.resolve()
    for (const nome of falas) {
      const p = antes.then(() => transcrever(nome, r.jogo))
      antes = p.catch(() => {})
      void falar(nome, p).then(() => (d.falas = d.falas?.filter((f) => f !== nome)))
    }
  })
  onMount(() => fimAberto((texto) => {
    if (salvando || acabou) return false
    folha.juntar(texto)
    return true
  }))
  onMount(() =>
    aoSair(async () => {
      const nome = await folha.terminar()
      if (nome && app.voz.pronta) void falar(nome)
    }),
  )

  async function salvar(abrir: boolean) {
    if (salvando) return
    salvando = true
    let sessao = ''
    const deu = await tentar(async () => {
      const ultimo = await folha.terminar()
      if (ultimo && app.voz.pronta) textos.set(ultimo, transcrever(ultimo, r.jogo))
      acabou = true
      const corpo = d.texto.trim()
      const proximo = d.proximo.trim() || (d.cumprido === 'sim' ? '' : r.objetivo)
      sessao = await api.terminarSessao(r.jogo, {
        // A sessão é do dia em que começou, mesmo passando da meia-noite.
        data: d.data || dataHora(new Date(r.comecou)),
        minutos: Math.min(6000, Math.max(1, Math.round(minutos || 1))), objetivo: r.objetivo, cumprido: d.cumprido, como_foi: d.como_foi ?? null, corpo, proximo,
      })
    })
    salvando = false
    if (!deu) {
      acabou = false
      for (const [nome, t] of textos) void falar(nome, t)
      return
    }
    for (const [nome, t] of textos) void falaDepois(r.jogo, sessao, nome, t)
    cancelarSessao()
    await ir(abrir ? { tipo: 'sessao', jogo: r.jogo, sessao } : { tipo: 'continuar' })
    const f = foco()
    avisar(f?.jogo === r.jogo ? tx('Sessão {n} de {total} guardada', { n: f.feitas, total: f.meta }) : tx('Sessão guardada'))
  }
  async function descartar() {
    if (!(await tentar(() => folha.terminar()))) return
    // O que voltar no Desfazer é exatamente o que estava aqui.
    guardarRelogio({ ...r, acumulado: (minutos || 1) * 60000, fim: $state.snapshot(d) })
    acabou = true
    descartarSessao()
  }
</script>

<svelte:window
  onkeydown={(e) => { if (e.ctrlKey && e.key === 'Enter' && !e.defaultPrevented && !app.captura) { e.preventDefault(); void salvar(false) } }}
/>

<form onsubmit={(e) => { e.preventDefault(); void salvar(false) }}>
  <header>
    <h1>{j?.nome ?? r.jogo}</h1>
    <label class="min"><input class="campo" type="number" min="1" max="6000" bind:value={minutos} aria-label={tx('Minutos jogados')} />min</label>
  </header>

  {#if d.data !== undefined}
    <label class="quando">{tx('Quando foi')}
      <input class="campo" type="datetime-local" bind:value={d.data} max={`${diaISO(new Date())}T23:59`} />
    </label>
  {/if}

  {#if r.objetivo}
    <fieldset>
      <legend>{tx('Você ia: {objetivo}', { objetivo: r.objetivo })}</legend>
      <div class="chips">
        {#each [['sim', tx('Consegui')], ['em parte', tx('Em parte')], ['não', tx('Não deu')]] as [v, n]}
          <label><input type="radio" name="cumprido" value={v} bind:group={d.cumprido} />{n}</label>
        {/each}
      </div>
    </fieldset>
  {/if}

  <div class="bloco">
    <h2>{tx('O que aconteceu')}</h2>
    <Folha bind:this={folha} {inicial} rotulo={tx('O que aconteceu')} dica={tx('Uma linha já serve, ou conte em áudio')} focar {falar}
      mudou={(t) => (d.texto = t)} guardar={() => void salvar(false)} />
  </div>

  <div class="bloco">
    <h2>{tx('Como foi')}</h2>
    <Humor valor={d.como_foi ?? null} mudar={(v) => (d.como_foi = v)} />
  </div>

  <div class="bloco">
    <label for="proximo">{tx('Por onde você começa da próxima vez')}</label>
    <input id="proximo" class="campo grande" bind:value={d.proximo} placeholder={d.cumprido !== 'sim' && r.objetivo ? r.objetivo : tx('O primeiro passo, bem pequeno')} />
    {#if sugestoes.length}
      <div class="sugestoes">
        {#each sugestoes as t (t.arquivo + t.linha)}<button type="button" onclick={() => (d.proximo = t.texto)}>{t.texto}</button>{/each}
      </div>
    {/if}
  </div>

  <footer>
    <button class="botao forte" disabled={salvando}>{tx('Guardar sessão')}</button>
    <button type="button" class="botao quieto" disabled={salvando} onclick={() => salvar(true)}>{tx('Guardar e escrever mais')}</button>
    <button type="button" class="botao quieto descartar" onclick={descartar}>{d.data === undefined ? tx('Não contar esta') : tx('Cancelar')}</button>
  </footer>
</form>

<style>
  form { max-width: 760px; margin: 0 auto; padding: 56px 32px 80px; display: grid; gap: 32px; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 24px; }
  .quando { display: flex; align-items: center; gap: 12px; color: var(--suave); font-size: 14px; }
  .quando .campo { width: auto; background: var(--cartao); color: var(--texto); }
  .min { display: flex; align-items: center; gap: 8px; color: var(--suave); font-size: 14px; }
  .min .campo { width: 76px; background: var(--cartao); }
  fieldset { border: 0; padding: 0; }
  legend, h2, .bloco > label { font-weight: 400; font-size: 17px; line-height: 24px; margin-bottom: 12px; padding: 0; display: block; }
  .grande { height: 44px; font-size: 16px; background: var(--cartao); }
  .sugestoes { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
  .sugestoes button { padding: 4px 12px; border-radius: 8px; font-size: 13px; line-height: 20px; color: var(--suave); box-shadow: inset 0 0 0 1px var(--fio); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sugestoes button:hover { background: var(--alto); color: var(--texto); }
  footer { position: sticky; bottom: 0; z-index: 3; display: flex; align-items: center; gap: 8px; padding: 16px 0; margin: -16px 0; background: var(--fundo); }
  footer .forte { height: 44px; padding: 0 20px; }
  .descartar { margin-left: auto; }
</style>
