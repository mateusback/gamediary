<script lang="ts">
  import { tx } from '../lib/idioma'
  import ImagePlus from '@lucide/svelte/icons/image-plus'
  import X from '@lucide/svelte/icons/x'
  import { api } from '../lib/api'
  import { app, avisar, recarregar, tentar } from '../lib/estado.svelte'

  let {
    jogo = $bindable(null), escolher = false, foco = false, dica = tx('O que você quer fazer nesse jogo'), pronto,
  }: { jogo?: string | null; escolher?: boolean; foco?: boolean; dica?: string; pronto?: () => void } = $props()

  let texto = $state('')
  let imagem = $state<File | null>(null)
  let seletor: HTMLInputElement
  const previa = $derived(imagem ? URL.createObjectURL(imagem) : '')
  $effect(() => {
    const p = previa
    return () => { if (p) URL.revokeObjectURL(p) }
  })

  async function salvar(e?: Event) {
    e?.preventDefault()
    if (!texto.trim() && !imagem) return
    // O campo já fica livre: o que for digitado durante a gravação é outra nota.
    const [t, i] = [texto, imagem]
    texto = ''
    imagem = null
    const deu = await tentar(async () => {
      const a = i ? await api.salvarAnexo(i, i.name) : null
      await api.novaTarefa(jogo, t, a)
    })
    if (!deu) {
      texto = [t, texto].filter(Boolean).join(' ')
      imagem ??= i
      return
    }
    if (escolher) {
      const n = app.bib?.jogos.find((j) => j.id === jogo)?.nome
      avisar(n ? tx('Anotado em {nome}', { nome: n }) : tx('Anotado na caixa de entrada'))
    }
    await recarregar()
    if (!texto.trim() && !imagem) pronto?.()
  }
  function colar(e: ClipboardEvent) {
    const f = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'))
    if (f) { e.preventDefault(); imagem = f }
  }
</script>

<form onsubmit={salvar}>
  <div class="entrada">
    <!-- svelte-ignore a11y_autofocus -->
    <input class="texto" bind:value={texto} onpaste={colar} placeholder={dica} aria-label={dica} autofocus={foco} />
    <button type="button" class="icone" onclick={() => seletor.click()} aria-label={tx('Juntar uma imagem')} title={tx('Juntar uma imagem, ou cole com Ctrl V')}>
      <ImagePlus size={16} />
    </button>
  </div>
  <input bind:this={seletor} type="file" accept="image/*" hidden
    onchange={(e) => { imagem = e.currentTarget.files?.[0] ?? null; e.currentTarget.value = '' }} />
  {#if imagem}
    <div class="previa">
      <img src={previa} alt={tx('Imagem que vai junto')} />
      <button type="button" class="icone" onclick={() => (imagem = null)} aria-label={tx('Tirar a imagem')}><X size={16} /></button>
    </div>
  {/if}
  {#if escolher}
    <div class="pe">
      <select class="campo" bind:value={jogo} aria-label={tx('Jogo')}>
        <option value={null}>{tx('Caixa de entrada')}</option>
        {#each app.bib?.jogos ?? [] as j (j.id)}<option value={j.id}>{j.nome}</option>{/each}
      </select>
      <button class="botao forte" disabled={!texto.trim() && !imagem}>{tx('Anotar')}</button>
    </div>
  {/if}
</form>

<style>
  .entrada {
    display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 8px 0 12px; border-radius: 10px;
    background: var(--cartao); box-shadow: inset 0 0 0 1px var(--fio);
  }
  .entrada:focus-within { box-shadow: inset 0 0 0 1px var(--acento); }
  .texto { flex: 1; min-width: 0; background: none; border: 0; outline: 0; }
  .texto::placeholder { color: var(--apagado); }
  .previa { display: flex; align-items: flex-start; gap: 8px; margin-top: 12px; }
  .previa img { max-width: 240px; max-height: 136px; border-radius: 8px; }
  .pe { display: flex; justify-content: space-between; gap: 12px; margin-top: 12px; }
  .pe .campo { width: 220px; }
</style>
