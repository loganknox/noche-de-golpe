// What the local player should do right now, from the round state. Pure, so it is easy to check.
import { BAG_MAX, DRILL_SECONDS } from '../../../shared/constants.ts';
import { BANK } from '../../../shared/map.ts';
import type { PlayerSnap, PromptId, RoundSnap } from '../../../shared/types.ts';
import type { IconId } from './icons.ts';

export interface Objective { icon: IconId; text: string; /** 0..1 or null */ progress: number | null; urgent: boolean }
const make = (icon: IconId, text: string, urgent = false, progress: number | null = null): Objective => ({ icon, text, progress, urgent });
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
/** the snapshot carries 0..1; tolerate seconds */
export const drill01 = (r: RoundSnap) => Math.min(1, r.drill.progress > 1 ? r.drill.progress / DRILL_SECONDS : r.drill.progress);

export function objective(r: RoundSnap, me: PlayerSnap, players: PlayerSnap[]): Objective {
  const drill = drill01(r), carried = players.some(p => p.team === 'robbers' && p.bag > 0 && p.id !== me.id);
  if (me.team === 'robbers') {
    if (r.phase === 'prep') return make('car', 'Preparaos: el banco está en el centro');
    if (me.life === 'downed') return make('cross', 'Aguanta hasta que te levanten', true);
    const inVault = Math.abs(me.x) < BANK.vault.x1 && me.z < BANK.vault.z1 && me.z > BANK.vault.z0;
    if (me.bag > 0 && !(inVault && me.bag < BAG_MAX && sum(r.piles) > 0)) return make('house', 'Lleva el dinero a la guarida');
    if (!r.vaultOpen) {
      if (r.drill.placed) return make('drill', 'Protege el taladro', false, drill);
      return drill > 0 ? make('drill', 'Vuelve a encender el taladro', true, drill) : make('drill', 'Coloca el taladro en la cámara');
    }
    if (!me.bag && r.bags.some(b => Math.hypot(b.x - me.x, b.z - me.z) < 40)) return make('bag', 'Recupera las bolsas del suelo');
    if (sum(r.piles) > 0) return make('cash', me.bag ? 'Llena la bolsa y sal' : 'Coge el dinero de la cámara');
    if (r.bags.length) return make('bag', 'Recupera las bolsas del suelo');
    if (carried) return make('shield', 'Escolta el dinero a la guarida');
    if (sum(r.shops) > 0) return make('gem', 'Atraca las tiendas que quedan');
    return make('house', 'Vuelve a la guarida');
  }
  if (r.phase === 'prep') return make('siren', 'Coge un patrulla y ve al banco');
  if (players.some(p => p.team === 'robbers' && p.life === 'downed' && Math.hypot(p.x - me.x, p.z - me.z) < 30)) return make('cuffs', 'Detén al ladrón caído', true);
  if (!r.vaultOpen) return r.drill.placed ? make('drill', 'Sabotea el taladro', true, drill) : make('bank', 'Vigila el banco');
  if (r.bags.length) return make('bag', 'Recupera las bolsas del suelo');
  return make('siren', 'Que el dinero no llegue a la guarida', true);
}

export const PROMPT: Record<PromptId, { text: string; key: 'E' | 'F'; hold: boolean; icon: IconId }> = {
  drill: { text: 'Colocar el taladro', key: 'E', hold: true, icon: 'drill' },
  sabotage: { text: 'Sabotear el taladro', key: 'E', hold: true, icon: 'drill' },
  grab: { text: 'Coger dinero', key: 'E', hold: true, icon: 'cash' },
  smash: { text: 'Romper el escaparate', key: 'E', hold: true, icon: 'gem' },
  deposit: { text: 'Entregar el dinero', key: 'E', hold: true, icon: 'house' },
  revive: { text: 'Levantar al compañero', key: 'E', hold: true, icon: 'cross' },
  arrest: { text: 'Detener al ladrón', key: 'E', hold: true, icon: 'cuffs' },
  pickup: { text: 'Recoger la bolsa', key: 'E', hold: true, icon: 'bag' },
  enter: { text: 'Subir al coche', key: 'F', hold: false, icon: 'car' },
  exit: { text: 'Bajar del coche', key: 'F', hold: false, icon: 'exit' },
};
