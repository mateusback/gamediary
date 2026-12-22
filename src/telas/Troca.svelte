<script lang="ts">
  import { tx } from '../lib/idioma'
  import { api } from '../lib/api'
  import { app, dados, foco, ir, jogar, jogoDaVez, jogoDe, matiz, tentar } from '../lib/estado.svelte'
  import { deixou, faz } from '../lib/formato'
  import Blocos from './Blocos.svelte'

  let { destino }: { destino: string } = $props()
  const j = $derived(jogoDaVez())
  const f = $derived(foco())
  const outro = $derived(destino ? jogoDe(destino) : undefined)
  const MOTIVOS = [
    ['zerei', tx('Zerei'), 'zerado'],
    ['não está me pegando', tx('Não está me pegando'), 'largado'],
    ['cansei por enquanto', tx('Cansei dele por enquanto'), 'pausado'],
    ['vontade de outro', tx('Só bateu vontade de outro'), 'pausado'],
  ] as const
  let motivo = $state<(typeof MOTIVOS)[number][0] | ''>('')
  const vontade = $derived(motivo === 'vontade de outro')
  const fechar = () => (app.troca = null)

  async function trocar() {
    const status = MOTIVOS.find(([v]) => v === motivo)?.[2]
    if (!j || !status) return
    const para = destino
    const deu = await tentar(async () => {
      await api.editarJogo(j.id, { ...dados(j), status })
      await api.focar(null, 0, motivo && tx(motivo))
    })
    if (!deu) return
    fechar()
    await ir({ tipo: 'continuar' })
    app.escolha = para
  }
  async function soHoje() {
    const x = outro
    fechar()
    if (x) await jogar(x)
  }
  async function ficar() {
    fechar()
    await ir({ tipo: 'continuar' })
  }
</script>

{#if j && f}
  <dialog {@attach (d) => d.showModal()} onclose={fechar} aria-labelledby="t-troca" style:--h={matiz(j)}>
    <form onsubmit={(e) => { e.preventDefault(); void trocar() }}>
      <h2 id="t-troca">{tx('Antes de sair de {nome}', { nome: j.nome })}</h2>
      <Blocos feitas={f.feitas} meta={f.meta} />
      {#if j.proximo || j.sessoes[0]}
        <p class="onde">
          {#if j.proximo}{tx('Seu próximo passo é')} <strong>{j.proximo}</strong>
          {:else}{faz(j.sessoes[0].data)}: {j.sessoes[0].resumo || j.sessoes[0].titulo || (deixou(j.sessoes[0]) ? tx('você deixou {oque}', { oque: deixou(j.sessoes[0]) }) : tx('você jogou e não escreveu nada'))}{/if}
        </p>
      {/if}
      <fieldset>
        <legend>{tx('O que houve')}</legend>
        {#each MOTIVOS as [v, n]}
          <label><input type="radio" name="motivo" value={v} bind:group={motivo} />{n}</label>
        {/each}
      </fieldset>
      {#if vontade}
        <p class="dica">
          {tx(f.meta - f.feitas === 1 ? '{nome} continua guardado, e falta só uma sessão para você decidir de novo' : '{nome} continua guardado, e faltam {n} sessões para você decidir de novo', { nome: outro?.nome ?? tx('O outro'), n: Math.max(0, f.meta - f.feitas) })}
        </p>
      {/if}
      <footer>
        {#if outro}<button type="button" class="botao quieto so" onclick={soHoje}>{tx('Só hoje, sem trocar')}</button>{/if}
        <button class={['botao', { forte: !!motivo && !vontade }]} disabled={!motivo}>{tx('Trocar')}</button>
        <button type="button" class={['botao', { forte: !motivo || vontade }]} onclick={ficar}>{tx('Fico com {nome}', { nome: j.nome })}</button>
      </footer>
    </form>
  </dialog>
{/if}

<style>
  form { padding: 24px; display: grid; gap: 16px; justify-items: start; }
  h2 { font: 500 22px/28px 'Instrument Sans Variable', sans-serif; }
  .onde { color: var(--suave); }
  strong { font-weight: 500; color: var(--texto); }
  fieldset { border: 0; padding: 0; display: grid; gap: 4px; width: 100%; }
  legend { padding: 0 0 8px; font-size: 14px; color: var(--suave); }
  fieldset label { display: flex; align-items: center; gap: 12px; padding: 8px 12px; margin: 0 -12px; border-radius: 8px; cursor: pointer; }
  fieldset label:hover { background: var(--alto); }
  fieldset input { accent-color: var(--acento); width: 16px; height: 16px; }
  .dica { padding: 12px 16px; border-radius: 10px; background: var(--fundo); font-size: 14px; line-height: 20px; }
  footer { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; width: 100%; margin-top: 8px; }
  .so { margin: 0 auto 0 -12px; }
</style>
