// Keyboard, mouse and touch, folded into the button mask of an InputCmd.
import { BTN } from '../../../shared/types.ts';
import type { Settings, TouchState } from '../contracts.ts';

const KEYS: Record<string, number> = {
  Space: BTN.JUMP, ShiftLeft: BTN.SPRINT, ShiftRight: BTN.SPRINT, KeyE: BTN.INTERACT, KeyF: BTN.ENTER, KeyR: BTN.RELOAD,
  KeyH: BTN.HORN, KeyG: BTN.DROP, Digit1: BTN.SLOT1, Digit2: BTN.SLOT2, Digit3: BTN.SLOT3,
};
const SENS = 0.0021;

export class Input {
  yaw = 0; pitch = -0.06;
  scores = false;
  /** seconds since the player last moved the view */
  idleLook = 9;
  enabled = false;
  /** true in automated tests, where the pointer cannot be locked */
  free = false;
  onUnlock: () => void = () => {};
  /** a press shorter than one simulation step still has to reach one command */
  private tapped = 0;
  private held = 0;
  private mouse = 0;
  private dir = { f: 0, b: 0, l: 0, r: 0 };
  private touchState: TouchState | null = null;
  private wheel = 0;

  constructor(private canvas: HTMLCanvasElement, private settings: () => Settings) {
    addEventListener('keydown', e => this.key(e, true));
    addEventListener('keyup', e => this.key(e, false));
    addEventListener('blur', () => this.clear());
    document.addEventListener('pointerlockchange', () => { if (!this.locked) { this.clear(); if (this.enabled && !this.free) this.onUnlock(); } });
    addEventListener('mousemove', e => { if (this.active && this.locked) this.look(e.movementX, e.movementY); });
    addEventListener('mousedown', e => { if (this.active) { const m = e.button === 0 ? BTN.FIRE : e.button === 2 ? BTN.AIM : 0; this.mouse |= m; this.tapped |= m; } });
    addEventListener('mouseup', e => { this.mouse &= ~(e.button === 0 ? BTN.FIRE : e.button === 2 ? BTN.AIM : 0); });
    addEventListener('contextmenu', e => { if (e.target === canvas) e.preventDefault(); });
    addEventListener('wheel', e => { if (this.active && Math.abs(e.deltaY) > 4) this.wheel = Math.sign(e.deltaY); }, { passive: true });
  }
  get locked() { return document.pointerLockElement === this.canvas; }
  private get active() { return this.enabled && (this.locked || this.free || !!this.touchState); }
  /** Chrome refuses for about a second after Esc, so a refusal is retried once; after that a click on the canvas locks. */
  lock(again = true) {
    if (this.free || typeof this.canvas.requestPointerLock !== 'function') return;
    void Promise.resolve(this.canvas.requestPointerLock()).catch(() => { if (again) setTimeout(() => { if (this.enabled && !this.locked) this.lock(false); }, 1300); });
  }
  clear() { this.held = this.mouse = this.tapped = 0; this.dir = { f: 0, b: 0, l: 0, r: 0 }; this.scores = false; }

  private key(e: KeyboardEvent, down: boolean) {
    if (e.target instanceof HTMLInputElement || !this.enabled) return;
    if (e.code === 'Tab') { this.scores = down; e.preventDefault(); return; }
    const n = down ? 1 : 0, d = this.dir;
    if (e.code === 'KeyW' || e.code === 'ArrowUp') d.f = n;
    else if (e.code === 'KeyS' || e.code === 'ArrowDown') d.b = n;
    else if (e.code === 'KeyA' || e.code === 'ArrowLeft') d.l = n;
    else if (e.code === 'KeyD' || e.code === 'ArrowRight') d.r = n;
    else {
      const m = KEYS[e.code]; if (!m) return;
      if (down) { this.held |= m; if (!e.repeat) this.tapped |= m; } else this.held &= ~m;
    }
    if (!e.ctrlKey && !e.metaKey) e.preventDefault();
  }
  private look(dx: number, dy: number, scale = 1) {
    const s = this.settings(), k = SENS * s.sensitivity * scale * (this.held & BTN.AIM || this.mouse & BTN.AIM ? 0.6 : 1);
    this.yaw -= dx * k;
    this.pitch = Math.max(-1.25, Math.min(1.2, this.pitch - dy * k * (s.invertY ? -1 : 1)));
    if (Math.abs(dx) + Math.abs(dy) > 0.5) this.idleLook = 0;
  }
  /** once per rendered frame */
  frame(dt: number, touch: TouchState | null) {
    this.idleLook += dt;
    this.touchState = touch;
    if (touch && this.enabled) { this.look(touch.lookX, touch.lookY, 2.2); this.tapped |= touch.buttons; }
  }
  /** once per simulation step */
  sample(weapon: number) {
    const t = this.touchState, d = this.dir;
    if (!this.active) return { mx: 0, mz: 0, b: 0 };
    let b = this.held | this.mouse | this.tapped | (t?.buttons ?? 0);
    if (this.wheel) { b |= [BTN.SLOT1, BTN.SLOT2, BTN.SLOT3][(weapon + this.wheel + 3) % 3]; this.wheel = 0; }
    this.tapped = 0;
    return { mx: d.r - d.l || (t?.mx ?? 0), mz: d.f - d.b || (t?.mz ?? 0), b };
  }
}
