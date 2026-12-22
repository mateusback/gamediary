<script lang="ts">
  import { tx } from '../lib/idioma'
  import Search from '@lucide/svelte/icons/search'
  import { api, type DadosJogo, type Janela, type JogoSteam, type JogoXbox } from '../lib/api'
  import { anexo, app, dados, foco, ir, jogoDe, recarregar, tentar } from '../lib/estado.svelte'
  import { noPC, STATUS } from '../lib/formato'
  import { programasDe } from '../lib/programas'

  let { id }: { id: string } = $props()
  // svelte-ignore state_referenced_locally
  const antes = id === 'novo' ? undefined : jogoDe(id)
  let d = $state<DadosJogo>(
    antes ? dados(antes) : { nome: '', status: foco() ? 'quero jogar' : 'jogando', plataforma: null, steam: null, programa: null, capa: null, fundo: null, cor: null },
  )
  let achados = $state<(JogoSteam | JogoXbox)[] | null>(null)
  /** Escolhido na loja do Xbox; a capa é baixada ao salvar. */
  let xbox = $state<JogoXbox | null>(null)
  let buscando = $state(false)
  let salvando = $state(false)
  let seletor: HTMLInputElement
  let janelas = $state<Janela[] | null>(null)
  const programas = $derived(programasDe(d))
  const verJanelas = () => tentar(async () => (janelas = await api.programasAbertos()))
  function ligar(p: string) {
    d.programa = p
    janelas = null
  }
  const fechar = () => (app.ficha = null)

  async function buscar() {
    if (!d.nome.trim() || buscando) return
    buscando = true
    await tentar(async () => {
      const nome = d.nome.trim()
      const igual = (a: { nome: string }, b: string) => a.nome.toLowerCase() === b.toLowerCase()
      const [s, x] = await Promise.allSettled([api.steamBuscar(nome), api.xboxBuscar(nome)])
      if (s.status === 'rejected' && x.status === 'rejected') throw s.reason
      const steam = s.status === 'fulfilled' ? s.value : []
      const outros = x.status === 'fulfilled' ? x.value.filter((a) => !steam.some((b) => igual(b, a.nome))) : []
      // O nome igual ao que a pessoa escreveu vem primeiro.
      achados = [...steam, ...outros].sort((a, b) => Number(igual(b, nome)) - Number(igual(a, nome)))
    })
    buscando = false
  }
  function escolher(a: JogoSteam | JogoXbox) {
    d.nome = a.nome
    d.steam = typeof a.id === 'number' ? a.id : null
    xbox = typeof a.id === 'string' ? { ...a, id: a.id } : null
    d.plataforma ||= 'PC'
    achados = null
  }
  async function capa(f?: File) {
    if (!f) return
    await tentar(async () => {
      xbox = null
      d.capa = await api.salvarAnexo(f, f.name)
      d.cor = await api.corDoAnexo(d.capa)
    })
  }
  async function salvar(e: Event) {
    e.preventDefault()
    if (salvando || !d.nome.trim()) return
    salvando = true
    const deu = await tentar(async () => {
      const a = xbox ? await api.xboxArtes(xbox.id) : d.steam && d.steam !== antes?.steam ? await api.steamArtes(d.steam) : null
      if (a) {
        // Capa escolhida à mão agora vale mais que a da loja.
        if (!d.capa || d.capa === antes?.capa) {
          d.capa = a.capa ?? d.capa
          d.cor = a.cor ?? d.cor
        }
        d.fundo = a.fundo ?? d.fundo
      }
      if (antes) await api.editarJogo(id, $state.snapshot(d))
      else {
        const novo = await api.criarJogo($state.snapshot(d))
        await ir({ tipo: 'jogo', jogo: novo })
      }
    })
    salvando = false
    if (deu) {
      await recarregar()
      fechar()
    }
  }
</script>

<dialog {@attach (x) => x.showModal()} onclose={fechar} aria-labelledby="t-ficha">
  <form onsubmit={salvar}>
    <h2 id="t-ficha">{antes ? tx('Editar jogo') : tx('Adicionar jogo')}</h2>
    <label>{tx('Nome')}
      <span class="nome">
        <!-- svelte-ignore a11y_autofocus -->
        <input class="campo" bind:value={d.nome} autofocus />
        <button type="button" class="botao" onclick={buscar} disabled={buscando || !d.nome.trim()}>
          <Search size={16} />{buscando ? tx('Buscando') : tx('Buscar capa')}
        </button>
      </span>
    </label>
    {#if achados}
      <ul>
        {#each achados as a (a.id)}
          <li><button type="button" onclick={() => escolher(a)}><img src={a.miniatura} alt="" />{a.nome}</button></li>
        {:else}
          <li class="meta">{tx('Não achei a capa. Dá para adicionar mesmo assim e escolher uma imagem sua')}</li>
        {/each}
      </ul>
    {:else if d.steam}
      <p class="meta">
        {noPC(d.plataforma) ? tx('Com capa, e o botão Jogar abre pela Steam') : tx('Com a capa da Steam. O tempo conta no botão Jogar, sem abrir nada no PC')}
        <button type="button" class="tirar" onclick={() => (d.steam = null)}>{tx('Desligar')}</button>
      </p>
    {:else if xbox}
      <p class="meta capa"><img src={xbox.miniatura} alt="" />{tx('A capa entra quando você salvar')}</p>
    {/if}
    <div class="dois">
      <label>{tx('Situação')}
        <select class="campo" bind:value={d.status}>{#each STATUS as [v, n]}<option value={v}>{n}</option>{/each}</select>
      </label>
      <label>{tx('Plataforma')}
        <input class="campo" list="plataformas" bind:value={() => d.plataforma ?? '', (v) => (d.plataforma = v || null)} />
      </label>
      <datalist id="plataformas">
        {#each ['PC', 'PlayStation 5', 'PlayStation 4', 'Xbox Series', 'Switch', 'Switch 2', 'Steam Deck', tx('Celular'), tx('Emulador')] as p}<option value={p}></option>{/each}
      </datalist>
    </div>
    {#if noPC(d.plataforma) && !d.steam}
      {#if janelas}
        <div class="programas">
          <p class="meta">{janelas.length ? tx('Qual destes é o jogo?') : tx('Não vi nenhum jogo aberto.')} {janelas.length ? tx('Se ele não estiver aqui, abra o jogo e') : tx('Abra o jogo e')} <button type="button" class="tirar solto" onclick={verJanelas}>{tx('procure de novo')}</button></p>
          <ul>{#each janelas as p (p.programa)}<li><button type="button" onclick={() => ligar(p.programa)}><span>{p.titulo}</span><span class="meta">{p.programa}</span></button></li>{/each}</ul>
        </div>
      {:else if programas.length}
        <p class="meta">
          {tx('Percebo sozinho quando este jogo abre e fecha')}
          <button type="button" class="tirar" onclick={verJanelas}>{d.programa ? tx('Trocar programa') : tx('Escolher outro programa')}</button>
          {#if d.programa}<button type="button" class="tirar" onclick={() => (d.programa = null)}>{tx('Desligar')}</button>{/if}
        </p>
      {:else}
        <p class="meta">{tx('Jogo de fora da Steam? Deixe ele aberto e')} <button type="button" class="tirar solto" onclick={verJanelas}>{tx('diga qual é o programa')}</button> {tx('para eu perceber quando ele abre e fecha')}</p>
      {/if}
    {/if}
    <div class="capa">
      {#if d.capa}<img src={anexo(d.capa)} alt={tx('Capa')} />{/if}
      <button type="button" class="botao quieto" onclick={() => seletor.click()}>{d.capa ? tx('Trocar a capa') : tx('Escolher uma capa')}</button>
      <input bind:this={seletor} type="file" accept="image/*" hidden onchange={(e) => capa(e.currentTarget.files?.[0])} />
    </div>
    <footer>
      <button type="button" class="botao quieto" onclick={fechar}>{tx('Cancelar')}</button>
      <button class="botao forte" disabled={salvando || !d.nome.trim()}>{salvando ? tx('Salvando') : antes ? tx('Salvar') : tx('Adicionar')}</button>
    </footer>
  </form>
</dialog>

<style>
  form { padding: 24px; display: grid; gap: 16px; }
  label { display: grid; gap: 4px; font-size: 13px; color: var(--suave); }
  .campo { font-size: 15px; color: var(--texto); }
  .nome { display: flex; gap: 8px; }
  .dois { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  ul { padding: 4px; margin: 0; list-style: none; border-radius: 10px; background: var(--fundo); }
  li button { display: flex; align-items: center; gap: 12px; width: 100%; padding: 8px; border-radius: 6px; }
  li button:hover { background: var(--alto); }
  li img { width: 92px; height: 35px; object-fit: cover; border-radius: 4px; }
  li.meta { padding: 8px; }
  .tirar { color: var(--suave); text-decoration: underline; text-underline-offset: 3px; margin-left: 8px; }
  .tirar.solto { margin-left: 0; }
  .programas { display: grid; gap: 8px; }
  .programas ul { max-height: 176px; overflow-y: auto; }
  .programas li span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .programas li span:first-child { flex: 1; }
  .capa { display: flex; align-items: center; gap: 8px; }
  .capa img { width: 48px; height: 72px; object-fit: cover; border-radius: 6px; }
  p.capa img { height: 48px; }
  .capa .botao:first-child { margin-left: -12px; }
  footer { display: flex; justify-content: flex-end; gap: 8px; }
</style>
