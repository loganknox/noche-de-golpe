// Every sign, poster and neon in the city shares one canvas atlas. Panels are opaque light boxes, neons are additive tubes.
import * as THREE from 'three';
import { U } from './atmosphere.ts';
import { glowGLSL } from './kit.ts';

interface Cell { u0: number; v0: number; u1: number; v1: number; aspect: number }
const SIZE = 2048;
const BLACK = "'Arial Black', 'Helvetica Neue', Arial, sans-serif", SERIF = "Georgia, 'Times New Roman', serif", COND = "Impact, 'Arial Narrow', 'Roboto Condensed', sans-serif", SCRIPT = "'Segoe Script', 'Brush Script MT', 'Snell Roundhand', cursive";

export const SHOPS = [
  ['BAR LA ESQUINA', '#ffb347', '#3a0f08', SERIF], ['FARMACIA', '#d9ffe8', '#0a6b3c', BLACK], ['LIBRERÍA', '#f6e3b8', '#20344a', SERIF], ['PELUQUERÍA', '#ffd6ec', '#7a1f4d', SCRIPT],
  ['ULTRAMARINOS', '#fff0c4', '#8a3b12', SERIF], ['TABACOS', '#ffd84a', '#6b1010', BLACK], ['FLORES', '#d8ffd0', '#205c34', SCRIPT], ['TALLER', '#f3f3ee', '#33383f', COND],
  ['PIZZERÍA', '#fff3d9', '#a3231a', BLACK], ['PANADERÍA', '#6b3410', '#f0d9a8', SERIF], ['ÓPTICA', '#0d3b66', '#dff2ff', BLACK], ['DISCOS', '#ff5ea8', '#16121f', COND],
  ['MÓVILES', '#e8fbff', '#0f5fae', BLACK], ['LAVANDERÍA', '#08324a', '#a8e8f5', BLACK], ['CERVECERÍA', '#ffcf6b', '#1f3324', SERIF], ['BAZAR', '#ffffff', '#c2281e', BLACK],
] as const;
/** vertical blade neons: text, tube colour */
export const BLADES = [['HOTEL', '#ff3b5c'], ['BAR', '#ffb02e'], ['CINE', '#38e1ff'], ['CLUB', '#ff48c4'], ['RAMEN', '#ff6a2b'], ['BILLAR', '#53ff9c'], ['PENSIÓN', '#6aa8ff'], ['KARAOKE', '#c46bff']] as const;
const NEONS = [['Medianoche', '#ff4fa3', SCRIPT], ['ABIERTO', '#38e1ff', BLACK], ['cócteles', '#ffb02e', SCRIPT], ['24 H', '#4dffb0', BLACK], ['El Escondite', '#ffb02e', SCRIPT], ['JAZZ', '#5a8bff', COND], ['TATUAJES', '#ff3b3b', COND], ['La Luna', '#9fd8ff', SCRIPT]] as const;
export const NEON_COUNT = NEONS.length;

export class SignAtlas {
  readonly texture: THREE.CanvasTexture;
  private cells = new Map<string, Cell>();
  private x = 0; private y = 0; private row = 0;
  private g: CanvasRenderingContext2D;
  constructor() {
    const c = document.createElement('canvas'); c.width = c.height = SIZE;
    this.g = c.getContext('2d')!; this.g.fillStyle = '#000'; this.g.fillRect(0, 0, SIZE, SIZE);
    this.hero(); this.shops(); this.neons(); this.ads();
    this.texture = new THREE.CanvasTexture(c);
    this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 8;
  }
  get(name: string): Cell { const c = this.cells.get(name); if (!c) throw new Error('sign ' + name); return c; }
  private cell(name: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
    if (this.x + w > SIZE) { this.x = 0; this.y += this.row; this.row = 0; }
    if (this.y + h > SIZE) throw new Error('sign atlas full at ' + name);
    const g = this.g; g.save(); g.translate(this.x, this.y); g.beginPath(); g.rect(0, 0, w, h); g.clip();
    g.textAlign = 'center'; g.textBaseline = 'middle'; draw(g, w, h); g.restore();
    this.cells.set(name, { u0: (this.x + 2) / SIZE, u1: (this.x + w - 2) / SIZE, v0: 1 - (this.y + h - 2) / SIZE, v1: 1 - (this.y + 2) / SIZE, aspect: w / h });
    this.x += w; this.row = Math.max(this.row, h);
  }
  private text(g: CanvasRenderingContext2D, s: string, x: number, y: number, max: number, size: number, font: string, color: string, spacing = 0) {
    let px = size; const set = () => { g.font = `${px}px ${font}`; (g as unknown as { letterSpacing: string }).letterSpacing = `${spacing * px}px`; };
    set(); const w = g.measureText(s).width; if (w > max) { px *= max / w; set(); }
    g.fillStyle = color; g.fillText(s, x, y);
  }
  private tube(g: CanvasRenderingContext2D, color: string, line: number, path: () => void) {
    g.lineJoin = g.lineCap = 'round';
    g.strokeStyle = color; g.globalAlpha = 0.16; g.shadowColor = color; g.shadowBlur = line * 4; g.lineWidth = line * 2.4; path();
    g.globalAlpha = 1; g.shadowBlur = line * 1.6; g.lineWidth = line; path();
    g.shadowBlur = 0; g.strokeStyle = '#fff'; g.globalAlpha = 0.75; g.lineWidth = line * 0.34; path(); g.globalAlpha = 1;
  }
  private hero() {
    // carved letters are lit from behind, so they read as light on dark
    this.cell('banco', 1024, 128, (g, w, h) => { g.fillStyle = '#120c06'; g.fillRect(0, 0, w, h); this.text(g, 'BANCO CENTRAL', w / 2, h / 2 + 4, w - 60, 100, SERIF, '#ffe0a6', 0.1); });
    this.cell('comisaria', 1024, 128, (g, w, h) => { g.fillStyle = '#06142e'; g.fillRect(0, 0, w, h); g.fillStyle = '#2f7bff'; g.fillRect(0, h - 10, w, 6); this.text(g, 'COMISARÍA DE POLICÍA', w / 2, h / 2, w - 50, 84, BLACK, '#eaf3ff', 0.03); });
    this.cell('joyeria', 768, 128, (g, w, h) => { g.fillStyle = '#0a0807'; g.fillRect(0, 0, w, h); this.text(g, 'JOYERÍA ÁMBAR', w / 2, h / 2 + 3, w - 50, 82, SERIF, '#ffd98a', 0.12); });
    this.cell('market', 1024, 128, (g, w, h) => {
      g.fillStyle = '#f5fff9'; g.fillRect(0, 0, w, h); g.fillStyle = '#0c8f4f'; g.fillRect(0, 0, w, 22); g.fillStyle = '#ff7a1a'; g.fillRect(0, h - 18, w, 18);
      this.text(g, 'SÚPER NOCHE', w * 0.38, h / 2 + 4, w * 0.66, 84, BLACK, '#0c7a44'); this.text(g, '24H', w * 0.86, h / 2 + 4, 220, 92, BLACK, '#ff5a0a');
    });
    this.cell('escudo', 128, 128, (g, w) => {
      g.fillStyle = '#06142e'; g.fillRect(0, 0, w, w); g.beginPath();
      for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, r = i % 2 ? 40 : 58; g.lineTo(64 + Math.sin(a) * r, 64 - Math.cos(a) * r); }
      g.closePath(); g.fillStyle = '#dfe9ff'; g.fill(); g.beginPath(); g.arc(64, 64, 30, 0, 7); g.fillStyle = '#1d59d6'; g.fill(); this.text(g, 'P', 64, 67, 60, 42, BLACK, '#fff');
    });
    this.cell('cruz', 128, 128, (g, w) => { g.fillStyle = '#010503'; g.fillRect(0, 0, w, w); this.tube(g, '#2bff86', 9, () => { g.beginPath(); g.moveTo(46, 14); g.lineTo(82, 14); g.lineTo(82, 46); g.lineTo(114, 46); g.lineTo(114, 82); g.lineTo(82, 82); g.lineTo(82, 114); g.lineTo(46, 114); g.lineTo(46, 82); g.lineTo(14, 82); g.lineTo(14, 46); g.lineTo(46, 46); g.closePath(); g.stroke(); }); });
    this.cell('fichas', 256, 128, (g, w, h) => { g.fillStyle = '#0b2b22'; g.fillRect(0, 0, w, h); this.text(g, 'CAJA', w / 2, 44, 200, 46, SERIF, '#ffe2a8', 0.1); this.text(g, 'ESPERE SU TURNO', w / 2, 92, 220, 22, BLACK, '#a9d6c4'); });
  }
  private shops() {
    for (const [name, fg, bg, font] of SHOPS) this.cell('shop:' + name, 512, 80, (g, w, h) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h); const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, 'rgba(255,255,255,.14)'); s.addColorStop(1, 'rgba(0,0,0,.25)'); g.fillStyle = s; g.fillRect(0, 0, w, h);
      g.strokeStyle = fg; g.globalAlpha = 0.5; g.lineWidth = 3; g.strokeRect(8, 8, w - 16, h - 16); g.globalAlpha = 1; this.text(g, name, w / 2, h / 2 + 3, w - 50, 52, font, fg, 0.04);
    });
  }
  private neons() {
    for (const [name, color] of BLADES) this.cell('blade:' + name, 128, 512, (g, w, h) => {
      this.tube(g, color, 5, () => { g.beginPath(); g.roundRect(12, 12, w - 24, h - 24, 22); g.stroke(); });
      const n = name.length, step = (h - 70) / n, px = Math.min(74, step * 0.98); g.font = `${px}px ${BLACK}`;
      this.tube(g, color, 6, () => { for (let i = 0; i < n; i++) g.strokeText(name[i], w / 2, 38 + step * (i + 0.5)); });
    });
    for (const [i, [name, color, font]] of NEONS.entries()) this.cell('neon:' + i, 512, 160, (g, w, h) => {
      let px = 100; g.font = `${px}px ${font}`; const m = g.measureText(name).width; if (m > w - 70) g.font = `${px *= (w - 70) / m}px ${font}`;
      this.tube(g, color, 6, () => g.strokeText(name, w / 2, h / 2)); if (font === SCRIPT) this.tube(g, color, 4, () => { g.beginPath(); g.moveTo(80, h - 22); g.quadraticCurveTo(w / 2, h - 6, w - 80, h - 26); g.stroke(); });
    });
  }
  private ads() {
    const ad = (name: string, w: number, h: number, a: string, b: string, draw: (g: CanvasRenderingContext2D) => void) => this.cell(name, w, h, g => { const s = g.createLinearGradient(0, 0, w, h); s.addColorStop(0, a); s.addColorStop(1, b); g.fillStyle = s; g.fillRect(0, 0, w, h); draw(g); });
    ad('ad:0', 512, 256, '#ff5a36', '#7a1140', g => { g.fillStyle = '#ffd27a'; g.beginPath(); g.arc(400, 110, 78, 0, 7); g.fill(); g.fillStyle = '#7a1140'; g.beginPath(); g.arc(428, 92, 72, 0, 7); g.fill(); this.text(g, 'NOCTURNO', 180, 100, 300, 70, COND, '#fff'); this.text(g, 'El café que no duerme', 180, 168, 300, 28, SERIF, '#ffe6c0'); });
    ad('ad:1', 512, 256, '#0b3d91', '#06b6d4', g => { this.text(g, 'SEGUROS AURORA', 256, 86, 460, 58, BLACK, '#fff'); this.text(g, 'Si lo pierdes, lo pagamos.', 256, 146, 440, 32, SERIF, '#d8f6ff'); this.text(g, '(Robos no incluidos)', 256, 200, 300, 20, BLACK, '#9be0f2'); });
    ad('ad:2', 512, 256, '#1a0b2e', '#5b1fa8', g => { g.strokeStyle = '#ff4fd8'; g.lineWidth = 6; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(110, 128, 24 + i * 20, 0, 7); g.stroke(); } this.text(g, 'RADIO 97', 340, 104, 300, 72, COND, '#fff'); this.text(g, 'Toda la noche contigo', 340, 170, 280, 26, SERIF, '#f3c9ff'); });
    ad('ad:3', 512, 256, '#103b2a', '#e2b93b', g => { this.text(g, 'LOTERÍA', 256, 92, 420, 90, BLACK, '#fff6d6'); this.text(g, 'O te toca, o te lo llevas', 256, 172, 420, 32, SERIF, '#10261c'); });
    ad('busad', 128, 256, '#ffd166', '#ef476f', g => { this.text(g, 'OLA', 64, 90, 100, 60, COND, '#fff'); this.text(g, 'refresco', 64, 140, 100, 24, SCRIPT, '#fff'); });
    ad('obras', 256, 128, '#ffcc00', '#f2a900', g => { g.strokeStyle = '#111'; g.lineWidth = 8; g.strokeRect(8, 8, 240, 112); this.text(g, 'CALLE CORTADA', 128, 50, 215, 40, COND, '#111'); this.text(g, 'POR OBRAS', 128, 92, 200, 32, COND, '#111'); });
    ad('busca', 128, 192, '#e8e0cc', '#cfc4a6', g => { this.text(g, 'SE BUSCA', 64, 26, 112, 26, COND, '#7a1010'); g.fillStyle = '#3b352b'; g.fillRect(24, 44, 80, 92); g.fillStyle = '#cbb994'; g.beginPath(); g.arc(64, 82, 24, 0, 7); g.fill(); g.fillStyle = '#17130e'; g.fillRect(36, 72, 56, 18); this.text(g, '10.000 $', 64, 162, 110, 26, COND, '#222'); });
    ad('kiosco', 256, 64, '#17486b', '#17486b', g => this.text(g, 'PRENSA', 128, 34, 220, 42, SERIF, '#ffe8bd', 0.15));
    ad('salida', 128, 64, '#0a7a3c', '#0a7a3c', g => this.text(g, 'SALIDA', 64, 34, 110, 30, BLACK, '#eafff2'));
  }
}

/** Collects sign quads for one of the two sign meshes. */
export class SignWriter {
  private pos: number[] = []; private uv: number[] = []; private glow: number[] = []; private idx: number[] = [];
  constructor(private atlas: SignAtlas) {}
  /** Centre x,y,z, outward normal nx,nz. h follows the aspect of the cell when omitted. */
  add(name: string, x: number, y: number, z: number, nx: number, nz: number, w: number, power: number, mode = 0, h = 0) {
    const c = this.atlas.get(name), hh = (h || w / c.aspect) / 2, hw = w / 2, tx = nz, tz = -nx, b = this.pos.length / 3, seed = Math.abs(Math.sin(x * 12.9 + z * 78.2));
    for (const [u, v, a, d] of [[-hw, -hh, c.u0, c.v0], [hw, -hh, c.u1, c.v0], [hw, hh, c.u1, c.v1], [-hw, hh, c.u0, c.v1]]) { this.pos.push(x + tx * u, y + v, z + tz * u); this.uv.push(a, d); this.glow.push(power, mode, seed); }
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glow, 3)); g.setIndex(this.idx); g.computeBoundingSphere();
    return g;
  }
}

export function signMaterial(atlas: SignAtlas, additive: boolean): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ map: atlas.texture, transparent: additive, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: !additive, side: additive ? THREE.DoubleSide : THREE.FrontSide, fog: !additive });
  m.onBeforeCompile = s => {
    s.uniforms.uTime = U.uTime; s.uniforms.uAlarm = U.uAlarm;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aGlow; varying vec3 vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uTime, uAlarm; varying vec3 vGlow;${glowGLSL}`)
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vGlow.x * glowAnim( vGlow.y, vGlow.z, uTime, uAlarm );');
  };
  m.customProgramCacheKey = () => 'sign' + additive;
  return m;
}
