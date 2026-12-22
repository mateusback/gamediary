import { tx } from './idioma'
import BatteryLow from '@lucide/svelte/icons/battery-low'
import Flame from '@lucide/svelte/icons/flame'
import Heart from '@lucide/svelte/icons/heart'
import Leaf from '@lucide/svelte/icons/leaf'
import Lock from '@lucide/svelte/icons/lock'
import Star from '@lucide/svelte/icons/star'
import ThumbsUp from '@lucide/svelte/icons/thumbs-up'

/** Como foi a sessão. `valor` é o que está nas notas: os antigos não mudam, para o diário já escrito continuar valendo. */
export const HUMORES = [
  { valor: 'inesquecível', nome: tx('Inesquecível'), dica: tx('Para lembrar daqui a anos'), Icone: Star, matiz: 80 },
  { valor: 'emocionante', nome: tx('Emocionante'), dica: tx('A história ou o momento mexeu com você'), Icone: Heart, matiz: 350 },
  { valor: 'boa', nome: tx('Boa'), dica: tx('Você se divertiu'), Icone: ThumbsUp, matiz: 150 },
  { valor: 'tranquilo', nome: tx('Tranquila'), dica: tx('Sem pressa, para relaxar'), Icone: Leaf, matiz: 215 },
  { valor: 'tensa', nome: tx('Tensa'), dica: tx('Coração na mão'), Icone: Flame, matiz: 45 },
  { valor: 'travado', nome: tx('Travada'), dica: tx('Empacou em alguma parte'), Icone: Lock, matiz: 295 },
  { valor: 'cansativa', nome: tx('Cansativa'), dica: tx('Mais obrigação do que diversão'), Icone: BatteryLow, matiz: null },
]
export const humorDe = (valor: string | null) => HUMORES.find((h) => h.valor === valor)
