// One player and seven bots without a server: the same simulation and messages as index.ts, for a worker in the page.
import { MAX_PLAYERS, SIM_DT } from '../shared/constants.ts';
import type { ServerMsg } from '../shared/types.ts';
import { Game, SNAP_EVERY, type GameOptions } from './game.ts';
import { parseMessage } from './validate.ts';

const STEP_MS = SIM_DT * 1000, MAX_CATCH_UP = 12;
/** the client only moves its clock at once for gaps over a second, so no pause is shorter */
const MIN_PAUSE_MS = 1200;

export class Solo {
  readonly game: Game;
  private id = 0;
  private last = 0;
  private debt = 0;
  private pausedAt = 0;
  private resumeAt = 0;

  constructor(private send: (m: ServerMsg) => void, o: GameOptions = {}) { this.game = new Game({ seed: Date.now() >>> 0, ...o }); }

  receive(text: string, now: number) {
    const m = parseMessage(text);
    if (!m) return;
    if (m.t === 'ping') this.send({ t: 'pong', at: m.at });
    else if (m.t === 'in') { if (this.id) this.game.pushInputs(this.id, m.c); }
    else {
      if (this.id) this.game.removePlayer(this.id);
      this.game.reset();
      const p = this.game.addPlayer(m.name, m.team);
      if (!p) { this.send({ t: 'full', max: MAX_PLAYERS }); return; }
      this.id = p.id; this.last = now; this.debt = 0;
      this.send({ t: 'welcome', id: p.id, token: 'solo', tick: this.game.tick, vehicles: this.game.allVehicles() });
    }
  }
  /** Nobody else is playing, so the match waits while the page is hidden. */
  pause(on: boolean, now: number) {
    if (on) { this.pausedAt ||= now; this.resumeAt = Infinity; } else if (this.pausedAt) this.resumeAt = Math.max(now, this.pausedAt + MIN_PAUSE_MS);
  }
  advance(now: number) {
    if (this.pausedAt) {
      if (now < this.resumeAt) return;
      this.pausedAt = 0; this.last = now;
    }
    if (!this.id) return;
    this.debt = Math.min(this.debt + now - this.last, MAX_CATCH_UP * STEP_MS); this.last = now;
    while (this.debt >= STEP_MS) {
      this.debt -= STEP_MS;
      try { this.game.step(); } catch (e) { console.error('step failed', e); }
      if (this.game.tick % SNAP_EVERY === 0) { this.game.capture(); this.send(this.game.snapshotFor(this.id)!); }
    }
  }
}
