<script lang="ts">
  import { nomeAtalho } from '../lib/atalho'
  import { tx } from '../lib/idioma'
  import { api, type Achado } from '../lib/api'
  import { app, atual, daTela, escrever, ir, jogar, jogoDaVez, jogoDe, tentar } from '../lib/estado.svelte'
  import { dataCurta } from '../lib/formato'

  let termo = $state('')
  let achados = $state<Achado[]>([])
  let marcado = $state(0)
  const fechar = () => (app.paleta = false)
  const dobrar = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

  $effect(() => {
    const t = termo.trim()
    marcado = 0
    if (t.length < 2) {
      achados = []
      return
    }
    let vale = true
    const e = setTimeout(
      () => void tentar(async () => {
        const r = await api.buscar(t)
        if (vale) achados = r
      }), 120)
    return () => {
      vale = false
      clearTimeout(e)
    }
  })

  interface Item { chave: string; nome: string; lado: string; trecho?: string; abrir: () => unknown }
  const itens = $derived.by((): Item[] => {
    const t = dobrar(termo.trim())
    const alvo = daTela() ?? atual()
    const vez = jogoDaVez()
    const acoes: Item[] = [
      ...(vez ? [{ chave: 'a0', nome: tx('Jogar {nome}', { nome: vez.nome }), lado: tx('Jogo da vez'), abrir: () => jogar(vez) }] : []),
      ...(alvo ? [{ chave: 'a1', nome: tx('Escrever sobre {nome}', { nome: alvo.nome }), lado: 'Ctrl N', abrir: () => escrever(alvo.id) }] : []),
      { chave: 'a2', nome: tx('Anotar para depois'), lado: app.atalhos.anotar.atalho && nomeAtalho(app.atalhos.anotar.atalho), abrir: () => (app.captura = true) },
      { chave: 'a3', nome: tx('Adicionar jogo'), lado: '', abrir: () => (app.ficha = 'novo') },
    ]
    const jogos = (app.bib?.jogos ?? []).map((j) => ({
      chave: 'j' + j.id, nome: j.nome, lado: tx('Jogo'), abrir: () => ir({ tipo: 'jogo', jogo: j.id }),
    }))
    return [
      ...jogos.filter((i) => dobrar(i.nome).includes(t)).slice(0, 6),
      ...achados.map((a) => ({
        chave: `s${a.jogo}/${a.sessao}`,
        nome: a.sessao ? a.titulo || dataCurta(a.sessao) : tx('Notas de {nome}', { nome: a.titulo }),
        lado: jogoDe(a.jogo)?.nome ?? '',
        trecho: a.trecho,
        abrir: () => ir(a.sessao ? { tipo: 'sessao', jogo: a.jogo, sessao: a.sessao } : { tipo: 'jogo', jogo: a.jogo }),
      })),
      ...acoes.filter((i) => dobrar(i.nome).includes(t)),
    ]
  })
  function usar(i?: Item) {
    if (!i) return
    fechar()
    i.abrir()
  }
  function tecla(e: KeyboardEvent) {
    const n = itens.length
    if (e.key === 'ArrowDown' && n) marcado = (marcado + 1) % n
    else if (e.key === 'ArrowUp' && n) marcado = (marcado + n - 1) % n
    else if (e.key === 'Enter') usar(itens[marcado])
    else return
    e.preventDefault()
  }
</script>

<dialog {@attach (d) => d.showModal()} onclose={fechar} aria-label={tx('Buscar')} onmousedown={(e) => e.target === e.currentTarget && fechar()}>
  <!-- svelte-ignore a11y_autofocus -->
  <input bind:value={termo} onkeydown={tecla} placeholder={tx('Buscar no diário')} aria-label={tx('Buscar no diário')} autofocus
    role="combobox" aria-expanded="true" aria-controls="lista" aria-activedescendant={itens[marcado] ? `i${marcado}` : undefined} />
  <div id="lista" role="listbox" aria-label={tx('Resultados')}>
    {#each itens as i, n (i.chave)}
      <button id={`i${n}`} role="option" tabindex="-1" aria-selected={n === marcado} onmousemove={() => (marcado = n)} onclick={() => usar(i)}
        {@attach (el) => { if (n === marcado) el.scrollIntoView({ block: 'nearest' }) }}>
        <span>{i.nome}</span><small class="meta">{i.lado}</small>
        {#if i.trecho}<em>{i.trecho}</em>{/if}
      </button>
    {:else}
      <p class="meta">{tx('Nada com esse texto')}</p>
    {/each}
  </div>
</dialog>

<style>
  dialog { overflow: hidden; }
  dialog[open] { display: flex; flex-direction: column; }
  input { width: 100%; height: 56px; flex: none; padding: 0 20px; background: none; border: 0; outline: 0; font-size: 17px; box-shadow: 0 1px 0 var(--fio); }
  input::placeholder { color: var(--apagado); }
  #lista { overflow-y: auto; max-height: 420px; padding: 8px; }
  #lista button { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 12px; width: 100%; padding: 8px 12px; border-radius: 8px; }
  #lista [aria-selected='true'] { background: var(--alto); }
  em { flex-basis: 100%; font-style: normal; font-size: 13px; line-height: 20px; color: var(--suave); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  p { padding: 12px; }
</style>
