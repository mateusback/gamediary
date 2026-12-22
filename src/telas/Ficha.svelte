<script lang="ts">
  import Search from '@lucide/svelte/icons/search'
  import { api, type DadosJogo, type JogoSteam } from '../lib/api'
  import { anexo, app, dados, foco, ir, jogoDe, recarregar, tentar } from '../lib/estado.svelte'
  import { noPC, STATUS } from '../lib/formato'

  let { id }: { id: string } = $props()
  // svelte-ignore state_referenced_locally
  const antes = id === 'novo' ? undefined : jogoDe(id)
  let d = $state<DadosJogo>(
    antes ? dados(antes) : { nome: '', status: foco() ? 'quero jogar' : 'jogando', plataforma: null, steam: null, capa: null, fundo: null, cor: null },
  )
  let achados = $state<JogoSteam[] | null>(null)
  let buscando = $state(false)
  let salvando = $state(false)
  let seletor: HTMLInputElement
  const fechar = () => (app.ficha = null)

  async function buscar() {
    if (!d.nome.trim() || buscando) return
    buscando = true
    await tentar(async () => (achados = await api.steamBuscar(d.nome.trim())))
    buscando = false
  }
  function escolher(a: JogoSteam) {
    d.nome = a.nome
    d.steam = a.id
    d.plataforma ||= 'PC'
    achados = null
  }
  async function capa(f?: File) {
    if (!f) return
    await tentar(async () => {
      d.capa = await api.salvarAnexo(f, f.name)
      d.cor = await api.corDoAnexo(d.capa)
    })
  }
  async function salvar(e: Event) {
    e.preventDefault()
    if (salvando || !d.nome.trim()) return
    salvando = true
    const deu = await tentar(async () => {
      if (d.steam && d.steam !== antes?.steam) {
        const a = await api.steamArtes(d.steam)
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
    <h2 id="t-ficha">{antes ? 'Editar jogo' : 'Adicionar jogo'}</h2>
    <label>Nome
      <span class="nome">
        <!-- svelte-ignore a11y_autofocus -->
        <input class="campo" bind:value={d.nome} autofocus />
        <button type="button" class="botao" onclick={buscar} disabled={buscando || !d.nome.trim()}>
          <Search size={16} />{buscando ? 'Buscando' : 'Buscar capa'}
        </button>
      </span>
    </label>
    {#if achados}
      <ul>
        {#each achados as a (a.id)}
          <li><button type="button" onclick={() => escolher(a)}><img src={a.miniatura} alt="" />{a.nome}</button></li>
        {:else}
          <li class="meta">Não achei a capa. Dá para adicionar mesmo assim e escolher uma imagem sua</li>
        {/each}
      </ul>
    {:else if d.steam}
      <p class="meta">
        {noPC(d.plataforma) ? 'Com capa, e o botão Jogar abre pela Steam' : 'Com a capa da Steam. O tempo conta no botão Jogar, sem abrir nada no PC'}
        <button type="button" class="tirar" onclick={() => (d.steam = null)}>Desligar</button>
      </p>
    {/if}
    <div class="dois">
      <label>Situação
        <select class="campo" bind:value={d.status}>{#each STATUS as [v, n]}<option value={v}>{n}</option>{/each}</select>
      </label>
      <label>Plataforma
        <input class="campo" list="plataformas" bind:value={() => d.plataforma ?? '', (v) => (d.plataforma = v || null)} />
      </label>
      <datalist id="plataformas">
        {#each ['PC', 'PlayStation 5', 'PlayStation 4', 'Xbox Series', 'Switch', 'Switch 2', 'Steam Deck', 'Celular', 'Emulador'] as p}<option value={p}></option>{/each}
      </datalist>
    </div>
    <div class="capa">
      {#if d.capa}<img src={anexo(d.capa)} alt="Capa" />{/if}
      <button type="button" class="botao quieto" onclick={() => seletor.click()}>{d.capa ? 'Trocar a capa' : 'Escolher uma capa'}</button>
      <input bind:this={seletor} type="file" accept="image/*" hidden onchange={(e) => capa(e.currentTarget.files?.[0])} />
    </div>
    <footer>
      <button type="button" class="botao quieto" onclick={fechar}>Cancelar</button>
      <button class="botao forte" disabled={salvando || !d.nome.trim()}>{salvando ? 'Salvando' : antes ? 'Salvar' : 'Adicionar'}</button>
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
  .capa { display: flex; align-items: center; gap: 8px; }
  .capa img { width: 48px; height: 72px; object-fit: cover; border-radius: 6px; }
  .capa .botao:first-child { margin-left: -12px; }
  footer { display: flex; justify-content: flex-end; gap: 8px; }
</style>
