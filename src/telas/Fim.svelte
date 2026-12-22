<script lang="ts">
  import { onMount } from 'svelte'
  import ImagePlus from '@lucide/svelte/icons/image-plus'
  import Mic from '@lucide/svelte/icons/mic'
  import Square from '@lucide/svelte/icons/square'
  import { api } from '../lib/api'
  import { criarTocador, gravar } from '../lib/audio'
  import { diaISO } from '../lib/formato'
  import { rotuloVoz, transcrever } from '../lib/voz'
  import {
    anexo, aoSair, app, avisar, cancelarSessao, foco, guardarRelogio, ir, jogoDe, type Rascunho, tentar,
  } from '../lib/estado.svelte'

  const r = app.relogio!
  const j = $derived(jogoDe(r.jogo))
  let d = $state<Rascunho>({ ...r.fim! })
  let minutos = $state(Math.max(1, Math.round(r.acumulado / 60000)))
  let salvando = $state(false)
  let gravacao = $state.raw<Awaited<ReturnType<typeof gravar>> | null>(null)
  let seletor = $state<HTMLInputElement>()
  // O que ficou pendente no jogo vira sugestão, para não encarar um campo vazio.
  const sugestoes = $derived(
    (j?.tarefas ?? []).filter((t) => !t.feita && !t.link && t.texto && !(d.cumprido === 'sim' && t.texto === r.objetivo)).slice(0, 3),
  )

  let acabou = false
  $effect(() => {
    const fim = $state.snapshot(d)
    if (!acabou) guardarRelogio({ ...r, acumulado: (minutos || 1) * 60000, fim })
  })

  async function juntar(f: Blob, nome: string) {
    const salvo = await api.salvarAnexo(f, nome)
    d.anexos.push(salvo)
    return salvo
  }
  async function terminarAudio() {
    const g = gravacao
    gravacao = null
    if (g) return juntar(await g.parar(), 'audio.webm')
  }
  const audio = () =>
    tentar(async () => {
      if (!gravacao) return void (gravacao = await gravar())
      const nome = await terminarAudio()
      if (nome && app.voz.pronta) void escrever(nome)
    })

  let escrevendo = $state<string[]>([])
  let escritos = $state<string[]>([])
  let esperas: Promise<unknown>[] = []
  function escrever(nome: string) {
    escrevendo.push(nome)
    const p = tentar(async () => {
      const t = await transcrever(nome, r.jogo)
      if (acabou) return
      if (!t) return avisar('Não ouvi nenhuma fala nesse áudio')
      d.texto = [d.texto.trim(), t].filter(Boolean).join('\n\n')
      escritos.push(nome)
    }).finally(() => (escrevendo = escrevendo.filter((x) => x !== nome)))
    esperas.push(p)
    return p
  }
  async function arquivos(fs: Iterable<File>) {
    for (const f of fs) await tentar(() => juntar(f, f.name))
  }
  onMount(() => {
    const sair = aoSair(async () => void (await terminarAudio()))
    return () => {
      sair()
      void gravacao?.parar()
    }
  })

  async function salvar(abrir: boolean, esperar = true) {
    if (salvando && esperar) return
    salvando = true
    if (esperar) await Promise.all(esperas)
    if (acabou) return
    acabou = true
    let sessao = ''
    const deu = await tentar(async () => {
      await terminarAudio()
      const corpo = [d.texto.trim(), ...d.anexos.map((a) => `![[${a}]]`)].filter(Boolean).join('\n\n')
      const proximo = d.proximo.trim() || (d.cumprido === 'sim' ? '' : r.objetivo)
      sessao = await api.terminarSessao(r.jogo, { data: d.data || null, minutos: Math.min(6000, Math.max(1, Math.round(minutos || 1))), objetivo: r.objetivo, cumprido: d.cumprido, corpo, proximo })
    })
    salvando = false
    if (!deu) return void (acabou = false)
    cancelarSessao()
    await ir(abrir ? { tipo: 'sessao', jogo: r.jogo, sessao } : { tipo: 'continuar' })
    const f = foco()
    avisar(f?.jogo === r.jogo ? `Sessão ${f.feitas} de ${f.meta} guardada` : 'Sessão guardada')
  }
  function descartar() {
    acabou = true
    cancelarSessao()
  }
  const tocador = (nome: string) => (el: HTMLElement) => {
    const t = criarTocador(anexo(nome))
    el.append(t.el)
    return t.parar
  }
</script>

<svelte:window
  onpaste={(e) => { const l = [...(e.clipboardData?.files ?? [])]; if (l.length && !e.defaultPrevented) { e.preventDefault(); void arquivos(l) } }}
  onkeydown={(e) => { if (e.ctrlKey && e.key === 'Enter' && !app.captura) { e.preventDefault(); void salvar(false) } }}
/>

<form onsubmit={(e) => { e.preventDefault(); void salvar(false) }}>
  <header>
    <h1>{j?.nome ?? r.jogo}</h1>
    <label class="min"><input class="campo" type="number" min="1" max="6000" bind:value={minutos} aria-label="Minutos jogados" />min</label>
  </header>

  {#if d.data !== undefined}
    <label class="quando">Quando foi
      <input class="campo" type="datetime-local" bind:value={d.data} max={`${diaISO(new Date())}T23:59`} />
    </label>
  {/if}

  {#if r.objetivo}
    <fieldset>
      <legend>Você ia: {r.objetivo}</legend>
      <div class="chips">
        {#each [['sim', 'Consegui'], ['em parte', 'Em parte'], ['não', 'Não deu']] as [v, n]}
          <label><input type="radio" name="cumprido" value={v} bind:group={d.cumprido} />{n}</label>
        {/each}
      </div>
    </fieldset>
  {/if}

  <div class="bloco">
    <label for="texto">O que aconteceu</label>
    <!-- svelte-ignore a11y_autofocus -->
    <textarea id="texto" rows="3" bind:value={d.texto} placeholder="Uma linha já serve, ou conte em áudio" autofocus></textarea>
    <div class="juntar">
      <button type="button" class={['botao', { quieto: !gravacao }]} onclick={audio}>
        {#if gravacao}<Square size={16} />Parar de gravar{:else}<Mic size={16} />Contar em áudio{/if}
      </button>
      <button type="button" class="botao quieto" onclick={() => seletor?.click()}><ImagePlus size={16} />Foto</button>
      <input bind:this={seletor} type="file" accept="image/*" multiple hidden
        onchange={(e) => { const l = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; void arquivos(l) }} />
    </div>
    {#each d.anexos as a (a)}
      {#if a.startsWith('Audio')}
        <div class="fala">
          <span {@attach tocador(a)}></span>
          {#if escrevendo.includes(a)}<span class="meta">Escrevendo o que você falou</span>
          {:else if !escritos.includes(a)}
            <button type="button" class="botao quieto" disabled={app.voz.baixando !== null} onclick={() => escrever(a)}>{rotuloVoz()}</button>
          {/if}
        </div>
      {:else}<img src={anexo(a)} alt="" />{/if}
    {/each}
  </div>

  <div class="bloco">
    <label for="proximo">Por onde você começa da próxima vez</label>
    <input id="proximo" class="campo grande" bind:value={d.proximo} placeholder={d.cumprido !== 'sim' && r.objetivo ? r.objetivo : 'O primeiro passo, bem pequeno'} />
    {#if sugestoes.length}
      <div class="sugestoes">
        {#each sugestoes as t (t.arquivo + t.linha)}<button type="button" onclick={() => (d.proximo = t.texto)}>{t.texto}</button>{/each}
      </div>
    {/if}
  </div>

  <footer>
    <button class="botao forte" disabled={salvando}>{salvando && escrevendo.length ? 'Esperando o texto' : 'Guardar sessão'}</button>
    {#if salvando && escrevendo.length}
      <button type="button" class="botao quieto" onclick={() => salvar(false, false)}>Guardar sem esperar</button>
    {/if}
    <button type="button" class="botao quieto" disabled={salvando} onclick={() => salvar(true)}>Guardar e escrever mais</button>
    <button type="button" class="botao quieto descartar" onclick={descartar}>{d.data === undefined ? 'Não contar esta' : 'Cancelar'}</button>
  </footer>
</form>

<style>
  form { max-width: 640px; margin: 0 auto; padding: 56px 32px 80px; display: grid; gap: 32px; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 24px; }
  .quando { display: flex; align-items: center; gap: 12px; color: var(--suave); font-size: 14px; }
  .quando .campo { width: auto; background: var(--cartao); color: var(--texto); }
  .min { display: flex; align-items: center; gap: 8px; color: var(--suave); font-size: 14px; }
  .min .campo { width: 76px; background: var(--cartao); }
  fieldset { border: 0; padding: 0; }
  legend, .bloco > label { font-size: 17px; line-height: 24px; margin-bottom: 12px; padding: 0; display: block; }
  textarea { width: 100%; resize: vertical; padding: 12px; border: 0; outline-offset: 0; border-radius: 10px; background: var(--cartao); box-shadow: inset 0 0 0 1px var(--fio); font-size: 16px; line-height: 24px; }
  .juntar { display: flex; gap: 4px; margin: 8px 0 0 -12px; }
  .juntar .botao:not(.quieto) { margin-left: 12px; color: var(--erro); }
  .bloco img { max-width: 240px; max-height: 160px; border-radius: 8px; margin-top: 8px; display: block; }
  .fala { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 8px; }
  .grande { height: 44px; font-size: 16px; background: var(--cartao); }
  .sugestoes { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
  .sugestoes button { padding: 4px 12px; border-radius: 8px; font-size: 13px; line-height: 20px; color: var(--suave); box-shadow: inset 0 0 0 1px var(--fio); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sugestoes button:hover { background: var(--alto); color: var(--texto); }
  footer { display: flex; align-items: center; gap: 8px; }
  footer .forte { height: 44px; padding: 0 20px; }
  .descartar { margin-left: auto; }
</style>
