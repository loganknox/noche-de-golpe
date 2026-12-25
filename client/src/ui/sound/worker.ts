// Synthesis takes over a second in total, so it never runs on the frame thread.
import { SOUND_IDS, synth } from './bank.ts';
const port = self as unknown as { onmessage: (e: MessageEvent<number>) => void; postMessage(m: unknown, t?: Transferable[]): void };
port.onmessage = e => {
  for (const id of SOUND_IDS) { const s = synth(id, e.data); port.postMessage(s, s.ch.map(c => c.buffer)); }
  port.postMessage(null);
};
