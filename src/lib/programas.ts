import type { Jogo } from './api'
import { noPC } from './formato'

/** Jogos de fora da Steam que o app já conhece pelo nome. O nome do programa é exato, para nunca confundir com outro. */
export const CONHECIDOS: { nome: string; outros?: string[]; programas: string[] }[] = [
  { nome: 'VALORANT', programas: ['VALORANT-Win64-Shipping.exe'] },
  // O cliente fica aberto entre uma partida e outra: tudo é a mesma sessão.
  { nome: 'League of Legends', outros: ['lol'], programas: ['League of Legends.exe', 'LeagueClientUx.exe'] },
  { nome: 'Teamfight Tactics', outros: ['tft'], programas: ['TFTClient-Win64-Shipping.exe'] },
  { nome: 'Legends of Runeterra', programas: ['LoR.exe'] },
  { nome: 'Fortnite', programas: ['FortniteClient-Win64-Shipping.exe'] },
  { nome: 'Rocket League', programas: ['RocketLeague.exe'] },
  { nome: 'Fall Guys', programas: ['FallGuys_client_game.exe'] },
  { nome: 'Alan Wake 2', programas: ['AlanWake2.exe'] },
  { nome: 'Roblox', programas: ['RobloxPlayerBeta.exe'] },
  { nome: 'Minecraft', outros: ['minecraft bedrock'], programas: ['Minecraft.Windows.exe'] },
  { nome: 'Genshin Impact', programas: ['GenshinImpact.exe'] },
  { nome: 'Honkai: Star Rail', programas: ['StarRail.exe'] },
  { nome: 'Zenless Zone Zero', programas: ['ZenlessZoneZero.exe'] },
  { nome: 'Overwatch', outros: ['overwatch 2'], programas: ['Overwatch.exe'] },
  { nome: 'World of Warcraft', outros: ['wow'], programas: ['Wow.exe', 'WowClassic.exe'] },
  { nome: 'Diablo IV', outros: ['diablo 4'], programas: ['Diablo IV.exe'] },
  { nome: 'Hearthstone', programas: ['Hearthstone.exe'] },
  { nome: 'StarCraft II', outros: ['starcraft 2'], programas: ['SC2_x64.exe'] },
  { nome: 'Call of Duty', outros: ['warzone', 'call of duty warzone'], programas: ['cod.exe'] },
  { nome: 'GTA V', outros: ['gta 5', 'grand theft auto v'], programas: ['GTA5.exe', 'GTA5_Enhanced.exe'] },
  { nome: 'Red Dead Redemption 2', programas: ['RDR2.exe'] },
  { nome: 'Apex Legends', programas: ['r5apex.exe', 'r5apex_dx12.exe'] },
  { nome: 'EA Sports FC 26', outros: ['fc 26'], programas: ['FC26.exe'] },
  { nome: 'EA Sports FC 25', outros: ['fc 25'], programas: ['FC25.exe'] },
  { nome: 'Escape from Tarkov', programas: ['EscapeFromTarkov.exe'] },
  { nome: 'osu!', programas: ['osu!.exe'] },
  { nome: 'Forza Horizon 5', programas: ['ForzaHorizon5.exe'] },
  { nome: 'Sea of Thieves', programas: ['SoTGame.exe'] },
]

const limpo = (s: string) => s.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '')
/** `Overwatch® 2` e `Overwatch` são o mesmo jogo. */
export function mesmoNome(a: string, b: string) {
  const [x, y] = [limpo(a), limpo(b)]
  return !!x && !!y && (x.startsWith(y) || y.startsWith(x))
}
const igual = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/** Os programas que contam como este jogo aberto. Vazio: a Steam cuida, não é no PC, ou ninguém disse qual é. */
export function programasDe(j: Pick<Jogo, 'nome' | 'plataforma' | 'steam' | 'programa'>): string[] {
  if (!noPC(j.plataforma) || j.steam) return []
  const { programa } = j
  if (programa) return CONHECIDOS.find((c) => c.programas.some((p) => igual(p, programa)))?.programas ?? [programa]
  const n = limpo(j.nome)
  return CONHECIDOS.find((c) => [c.nome, ...(c.outros ?? [])].some((x) => limpo(x) === n))?.programas ?? []
}
