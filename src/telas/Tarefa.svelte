<script lang="ts">
  import { tx } from '../lib/idioma'
  import type { Snippet } from 'svelte'
  import { openUrl } from '@tauri-apps/plugin-opener'
  import Link2 from '@lucide/svelte/icons/link-2'
  import Trash2 from '@lucide/svelte/icons/trash-2'
  import { api, type Tarefa } from '../lib/api'
  import { anexo, app, ir, marcar, recarregar, tentar } from '../lib/estado.svelte'
  import { dataCurta, dominio } from '../lib/formato'

  let { t, jogo = null, mover = false, children }: {
    t: Tarefa; jogo?: string | null; mover?: boolean; children?: Snippet
  } = $props()

  async function apagar() {
    if (await tentar(() => api.apagarTarefa(t))) await recarregar()
  }
  async function levar(e: Event) {
    const destino = (e.currentTarget as HTMLSelectElement).value
    if (destino && (await tentar(() => api.moverTarefa(t, destino)))) await recarregar()
  }
</script>

<li class={{ feita: t.feita }}>
  <input
    type="checkbox" class="caixa" checked={t.feita} aria-label={t.texto || tx('Feito')}
    onclick={(e) => { e.preventDefault(); void marcar(t) }}
  />
  <div>
    <span class="texto">{t.texto || (t.link ? dominio(t.link) : tx('Imagem'))}</span>
    {#if t.link}
      <button class="origem" title={t.link} onclick={() => tentar(() => openUrl(t.link!))}>
        <Link2 size={16} />{dominio(t.link)}
      </button>
    {/if}
    {#if t.sessao && jogo}
      <button class="origem" onclick={() => ir({ tipo: 'sessao', jogo: jogo!, sessao: t.sessao! })}>
        {tx('do diário, {dia}', { dia: dataCurta(t.sessao) })}
      </button>
    {/if}
    {#if t.anexo}<img src={anexo(t.anexo)} alt="" loading="lazy" />{/if}
  </div>
  {@render children?.()}
  {#if t.feita_em}<span class="num">{dataCurta(t.feita_em)}</span>{/if}
  {#if mover && app.bib?.jogos.length}
    <select class="campo" aria-label={tx('Mover para um jogo')} onchange={levar}>
      <option value="">{tx('Mover para')}</option>
      {#each app.bib.jogos as j (j.id)}<option value={j.id}>{j.nome}</option>{/each}
    </select>
  {/if}
  {#if !t.sessao}
    <button class="icone" onclick={apagar} aria-label={tx('Apagar anotação')} title={tx('Apagar')}><Trash2 size={16} /></button>
  {/if}
</li>

<style>
  li { display: flex; align-items: flex-start; gap: 12px; padding: 8px; margin: 0 -8px; border-radius: 8px; list-style: none; }
  li:hover { background: color-mix(in oklch, var(--alto) 50%, transparent); }
  .caixa { margin-top: 3px; }
  div { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; }
  .texto { overflow-wrap: anywhere; }
  .feita .texto { color: var(--apagado); text-decoration: line-through; text-decoration-color: var(--fio); }
  .origem { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; line-height: 20px; color: var(--apagado); }
  .origem:hover { color: var(--acento); }
  img { flex-basis: 100%; width: 0; max-width: 240px; max-height: 136px; object-fit: cover; border-radius: 8px; margin-top: 4px; }
  .num { font-size: 13px; color: var(--apagado); line-height: 22px; }
  .campo { width: 136px; height: 28px; font-size: 13px; padding: 0 8px; }
  .icone { margin: -3px 0; opacity: 0; }
  li:hover .icone, .icone:focus-visible { opacity: 1; }
</style>
