// The list of samples and how to make each one. Used by the worker, and directly by the sandbox.
import { MUSIC, STEMS, alarm, drill, engine, siren, weather, type Stem } from './loops.ts';
import { ONESHOTS } from './oneshots.ts';

/** music is mostly low end, half rate keeps it light in memory */
const RATE: Record<Stem, number> = { ticks: 44100, drums: 44100, pulse: 22050, arp: 22050, lead: 22050 };
export const SOUND_IDS = [...Object.keys(ONESHOTS), 'engine', 'siren', 'alarm', 'drill', 'weather', ...STEMS];
export interface Sample { id: string; sr: number; ch: Float32Array<ArrayBuffer>[] }

export function synth(id: string, rate: number): Sample {
  const sr = id in RATE ? RATE[id as Stem] : Math.min(48000, rate);
  const one = (d: Float32Array) => ({ id, sr, ch: [d as Float32Array<ArrayBuffer>] });
  if (id in ONESHOTS) return one(ONESHOTS[id](sr));
  if (id in MUSIC) return one(MUSIC[id as Stem](sr));
  if (id === 'weather') return { id, sr, ch: [weather(sr, 0), weather(sr, 1)] as Float32Array<ArrayBuffer>[] };
  return one({ engine, siren, alarm, drill }[id as 'engine'](sr));
}
