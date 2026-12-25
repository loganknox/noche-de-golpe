// Paints matching colour and surface maps. Data channels: R height, G roughness, B metalness (three's bump/roughness/metalness layout).
import * as THREE from 'three';

export type P2 = readonly [number, number];
export interface Paint {
  c?: string; /** roughness */ r?: number; /** metalness */ m?: number; /** height 0..1, 0.5 is flush */ h?: number;
  /** line width in units; omitted = filled */ w?: number; a?: number; blur?: number; open?: boolean; glow?: string; dash?: number[]; smooth?: boolean;
}
const newCanvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d')!; };
const tiles = new Map<string, HTMLCanvasElement>();
/** Neutral grey tile for overlay blending: a twill line pattern reads as woven cloth, pure noise reads as sand. */
function grainTile(twill: number, r: number, g: number, b: number) {
  const key = [twill, r, g, b].join(), old = tiles.get(key); if (old) return old;
  const c = newCanvas(192, 192), im = c.createImageData(192, 192); let s = 7;
  for (let i = 0; i < im.data.length; i += 4) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0; const n = s / 4294967296 - 0.5, p = i / 4, w = twill ? Math.sin(((p % 192) + Math.floor(p / 192)) * Math.PI / 2) * 0.35 * twill : 0;
    im.data[i] = 128 + (n + w) * r * 255; im.data[i + 1] = 128 + (g < 0 ? (n + w * 0.6) * r * 255 : n * g * 255); im.data[i + 2] = b ? 128 : im.data[i + 1]; if (!b && g < 0) im.data[i] = im.data[i + 1]; im.data[i + 3] = 255;
  }
  c.putImageData(im, 0, 0); tiles.set(key, c.canvas); return c.canvas;
}

export class Painter {
  readonly col: CanvasRenderingContext2D; readonly dat: CanvasRenderingContext2D; readonly emi: CanvasRenderingContext2D | null;
  private flipX = false;
  readonly w: number; readonly h: number;
  /** w and h are layout units; `scale` sets the real resolution. */
  constructor(w: number, h: number, emissive = false, readonly scale = 1) {
    this.w = w = Math.round(w * scale); this.h = h = Math.round(h * scale);
    this.col = newCanvas(w, h); this.dat = newCanvas(w, h); this.emi = emissive ? newCanvas(w, h) : null;
    this.col.fillStyle = '#fff'; this.col.fillRect(0, 0, w, h);
    this.dat.fillStyle = 'rgb(128,200,0)'; this.dat.fillRect(0, 0, w, h);
    if (this.emi) { this.emi.fillStyle = '#000'; this.emi.fillRect(0, 0, w, h); }
  }
  private each(f: (c: CanvasRenderingContext2D) => void) { f(this.col); f(this.dat); if (this.emi) f(this.emi); }
  /** Work in metres inside a pixel rectangle: x from x0 (left edge) to x1 (right edge), y0 at the bottom, y1 at the top. */
  view(px: number, py: number, pw: number, ph: number, x0: number, x1: number, y0: number, y1: number) {
    this.flipX = x1 < x0; const k = this.scale; px *= k; py *= k; pw *= k; ph *= k;
    this.each(c => {
      c.restore(); c.save(); c.beginPath(); c.rect(px, py, pw, ph); c.clip();
      c.transform(pw / (x1 - x0), 0, 0, -ph / (y1 - y0), px - (x0 * pw) / (x1 - x0), py + (y1 * ph) / (y1 - y0));
    });
    return this;
  }
  private style(p: Paint) {
    const d = `rgb(${Math.round((p.h ?? 0.5) * 255)},${Math.round((p.r ?? 0.8) * 255)},${Math.round((p.m ?? 0) * 255)})`;
    const out: [CanvasRenderingContext2D, string][] = [];
    if (p.c) out.push([this.col, p.c]);
    if (p.h !== undefined || p.r !== undefined || p.m !== undefined) out.push([this.dat, d]);
    if (p.glow && this.emi) out.push([this.emi, p.glow]);
    return out;
  }
  private draw(p: Paint, trace: (c: CanvasRenderingContext2D) => void) {
    for (const [c, s] of this.style(p)) {
      c.globalAlpha = p.a ?? 1; c.fillStyle = c.strokeStyle = s; c.filter = p.blur ? `blur(${p.blur * this.scale}px)` : 'none';
      c.lineJoin = c.lineCap = 'round'; c.beginPath(); trace(c);
      if (p.w !== undefined) { c.lineWidth = p.w; c.setLineDash(p.dash ?? []); c.stroke(); c.setLineDash([]); } else c.fill();
      c.globalAlpha = 1; c.filter = 'none';
    }
    return this;
  }
  poly(pts: readonly P2[], p: Paint) {
    return this.draw(p, c => {
      if (p.smooth) {
        const n = pts.length, g = (i: number) => (p.open ? pts[Math.max(0, Math.min(n - 1, i))] : pts[(i + n) % n]);
        c.moveTo(pts[0][0], pts[0][1]);
        for (let i = 0; i < (p.open ? n - 1 : n); i++) {
          const a = g(i - 1), b = g(i), d = g(i + 1), e = g(i + 2);
          c.bezierCurveTo(b[0] + (d[0] - a[0]) / 6, b[1] + (d[1] - a[1]) / 6, d[0] - (e[0] - b[0]) / 6, d[1] - (e[1] - b[1]) / 6, d[0], d[1]);
        }
      } else pts.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])));
      if (!p.open) c.closePath();
    });
  }
  /** Same shape on both sides of x = 0. */
  pair(pts: readonly P2[], p: Paint) { this.poly(pts, p); return this.poly(pts.map(q => [-q[0], q[1]] as const), p); }
  rect(x0: number, y0: number, x1: number, y1: number, p: Paint, round = 0) {
    return this.draw(p, c => { if (round) c.roundRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0), round); else c.rect(x0, y0, x1 - x0, y1 - y0); });
  }
  oval(x: number, y: number, rx: number, ry: number, p: Paint, rot = 0) { return this.draw(p, c => c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2)); }
  text(s: string, x: number, y: number, size: number, p: Paint, font = '900', stretch = 1, rot = 0) {
    for (const [c, st] of this.style(p)) {
      c.save(); c.translate(x, y); c.rotate(rot); c.scale((this.flipX ? -1 : 1) * stretch * size / 100, -size / 100);
      c.fillStyle = st; c.globalAlpha = p.a ?? 1; c.font = `${font} 100px "Arial Narrow", "Bahnschrift", Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, 0, 0); c.restore();
    }
    return this;
  }
  /** Fine grain on height, roughness and colour over the whole sheet; `twill` 1 for woven cloth, 0 for plain noise. */
  grain(height: number, rough: number, colour: number, twill = 1) {
    const over = (c: CanvasRenderingContext2D, tile: HTMLCanvasElement) => { c.restore(); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'overlay'; c.fillStyle = c.createPattern(tile, 'repeat')!; c.fillRect(0, 0, this.w, this.h); c.restore(); c.save(); };
    over(this.dat, grainTile(twill, height * 2, rough * 2, 1)); if (colour) over(this.col, grainTile(twill, colour * 2, -1, 0));
    return this;
  }
  textures(aniso: number, dataScale = 0.5) {
    const tex = (c: CanvasRenderingContext2D, srgb: boolean, k: number) => {
      let cv = c.canvas;
      if (k !== 1) { const s = newCanvas(Math.round(this.w * k), Math.round(this.h * k)); s.drawImage(cv, 0, 0, s.canvas.width, s.canvas.height); cv = s.canvas; }
      const t = new THREE.CanvasTexture(cv); t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
    };
    return { map: tex(this.col, true, 1), data: tex(this.dat, false, dataScale), glow: this.emi ? tex(this.emi, true, 0.5) : null };
  }
}
