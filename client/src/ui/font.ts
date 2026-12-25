// "Golpe": the display face, drawn here as chamfered bars and compiled to a TrueType font at start-up.
// Phones and desktops share no heavy condensed system face, so this is what keeps the lettering identical everywhere.

type Pt = [number, number];
type Poly = Pt[];
const H = 720, S = 134, B = 116, C = 96, c = 34, W = 392, GAP = 52, M = H / 2;

/** Rectangle with cut corners, clockwise: tl, tr, br, bl. Overlapping bars of one glyph fuse under the non-zero rule. */
const r = (x0: number, y0: number, x1: number, y1: number, tl = 0, tr = 0, br = 0, bl = 0): Poly => {
  const p: Pt[] = [[x0, y1 - tl], [x0 + tl, y1], [x1 - tr, y1], [x1, y1 - tr], [x1, y0 + br], [x1 - br, y0], [x0 + bl, y0], [x0, y0 + bl]];
  return p.filter((q, i) => { const n = p[(i + 1) % 8]; return q[0] !== n[0] || q[1] !== n[1]; });
};
const top = (w = W, tl = C, tr = c) => r(0, H - B, w, H, tl, tr);
const bottom = (w = W, br = C, bl = c) => r(0, 0, w, B, 0, 0, br, bl);
const mid = (x0 = 0, x1 = W, y = M) => r(x0, y - B / 2, x1, y + B / 2);
const left = (y0 = 0, y1 = H, tl = 0, bl = 0) => r(0, y0, S, y1, tl, 0, 0, bl);
const right = (y0 = 0, y1 = H, tr = 0, br = 0, w = W) => r(w - S, y0, w, y1, 0, tr, br);
const acute: Poly = [[150, 770], [225, 900], [350, 900], [250, 770]];
const flip = (g: Poly[], w: number, h = H): Poly[] => g.map(p => p.map(([x, y]): Pt => [w - x, h - y]));
const shift = (g: Poly[], dx: number, dy = 0): Poly[] => g.map(p => p.map(([x, y]): Pt => [x + dx, y + dy]));

const O = [left(0, H, C, c), right(0, H, c, C), top(), bottom()];
const A = [left(0, H, C), right(0, H, c), top(), mid(0, W, 262)];
const E = [left(), r(0, H - B, 350, H, 0, c), mid(0, 316), r(0, 0, 350, B, 0, 0, c)];
const I = [r(0, 0, S, H)];
const U = [left(0, H, 0, c), right(0, H, 0, C), bottom()];
const N: Poly[] = [left(), right(), [[0, H], [150, H], [W, 0], [W - 150, 0]]];
const P = [left(), top(W, 0, C), r(W - S, 272, W, H, 0, C, c), r(0, 272, W, 272 + B, 0, 0, c)];
const Sg = [top(), left(M - B / 2, H, C), r(W - S, H - 214, W, H, 0, c), mid(), right(0, M + B / 2, 0, C), bottom(), r(0, 0, S, 214, 0, 0, 0, c)];
const query: Poly[] = [top(W, C, c), r(0, H - 214, S, H, C), right(M - 40, H, c, 60), r(129, 292, W, 292 + B, 0, 0, 60), r(129, 206, 129 + S, 370), r(129, 0, 129 + S, S)];
const bang = [r(0, 226, S, H), r(0, 0, S, S)];
const ring = (x: number, y: number): Poly[] => [r(x, y, x + 74, y + 270), r(x + 136, y, x + 210, y + 270), r(x, y, x + 210, y + 74), r(x, y + 196, x + 210, y + 270)];

/** char → [advance width without side bearings, contours] */
const GLYPHS: Record<string, [number, Poly[]]> = {
  A: [W, A], E: [350, E], I: [S, I], O: [W, O], U: [W, U], N: [W, N], P: [W, P], S: [W, Sg],
  B: [W, [left(), r(0, H - B, W - 20, H, 0, C), r(W - S - 16, M - 6, W - 16, H, 0, C, 46), mid(0, W - 50), r(W - S, 0, W, M + 6, 0, 46, C), r(0, 0, W, B, 0, 0, C)]],
  C: [W, [left(0, H, C, c), top(), bottom(), r(W - S, H - 236, W, H, 0, c), r(W - S, 0, W, 236, 0, 0, C)]],
  D: [W, [left(), top(W, 0, C), right(0, H, C, C), bottom(W, C, 0)]],
  F: [344, [left(), r(0, H - B, 344, H, 0, c), mid(0, 310)]],
  G: [W, [left(0, H, C, c), top(), bottom(), r(W - S, H - 214, W, H, 0, c), right(0, 380, 0, C), r(196, 270, W, 380)]],
  H: [W, [left(), right(), mid()]],
  J: [368, [r(368 - S, 0, 368, H, 0, 0, C), r(0, 0, 368, B, 0, 0, C, c), r(0, 0, S, 230, 0, 0, 0, c)]],
  K: [402, [left(), [[96, 330], [244, H], [396, H], [232, 330]], [[96, 420], [240, 420], [402, 0], [250, 0]]]],
  L: [338, [left(), r(0, 0, 338, B, 0, 0, c)]],
  M: [540, [left(), r(540 - S, 0, 540, H), [[0, H], [148, H], [330, 190], [210, 190]], [[210, 190], [392, H], [540, H], [330, 190]]]],
  Q: [W, [...O, [[190, 200], [292, 200], [430, -70], [306, -70]]]],
  R: [W, [...P, r(W - S, 0, W, 306, 0, 56)]],
  T: [376, [r(121, 0, 121 + S, H), r(0, H - B, 376, H, c, c)]],
  V: [404, [[[0, H], [140, H], [262, 0], [142, 0]], [[142, 0], [264, H], [404, H], [262, 0]]]],
  W: [588, [[[0, H], [134, H], [236, 0], [110, 0]], [[110, 0], [226, H], [352, H], [236, 0]], [[352, 0], [236, H], [362, H], [478, 0]], [[352, 0], [454, H], [588, H], [478, 0]]]],
  X: [406, [[[0, H], [146, H], [406, 0], [260, 0]], [[260, H], [406, H], [146, 0], [0, 0]]]],
  Y: [404, [r(135, 0, 135 + S, 340), [[0, H], [142, H], [269, 300], [135, 300]], [[135, 300], [262, H], [404, H], [269, 300]]]],
  Z: [372, [r(0, H - B, 372, H, 0, 0), r(0, 0, 372, B), [[0, B], [224, H - B], [372, H - B], [148, B]]]],
  '0': [W, O],
  '1': [W, [r(138, 0, 138 + S, H), r(40, H - B - 60, 200, H - 60), r(40, 0, W - 20, B)]],
  '2': [W, [top(W, c, C), r(0, H - 214, S, H, c), right(M - B / 2, H, C), mid(), left(0, M + B / 2, C), r(0, 0, W, B)]],
  '3': [W, [top(W, c, C), r(0, H - 200, S, H, c), right(M - 6, H, C, 46), mid(110, W - 46), right(0, M + 6, 0, C), bottom(), r(0, 0, S, 200, 0, 0, 0, c)]],
  '4': [W, [left(196, H), r(0, 170, W, 170 + B), right()]],
  '5': [W, [r(0, H - B, W - 14, H), left(M - 40, H), r(0, M - 40, W, M - 40 + B, 0, C), right(0, M - 40 + B, C, C), bottom(), r(0, 0, S, 200, 0, 0, 0, c)]],
  '6': [W, [left(0, H, C, c), top(), r(W - S, H - 200, W, H, 0, c), mid(0, W, M + 30), right(0, M + 30 + B / 2, c, C), bottom()]],
  '7': [W, [r(0, H - B, W, H, 0, 0), [[W - 148, H - B], [W, H - B], [226, 0], [78, 0]]]],
  '8': [W, [left(0, M + 8, 46, c), left(M - 8, H, C, 46), r(W - S, 0, W, M + 8, 0, 46, C), r(W - S, M - 8, W, H, 0, c, 46), top(), mid(40, W - 40), bottom()]],
  '9': [W, flip([left(0, H, C, c), top(), r(W - S, H - 200, W, H, 0, c), mid(0, W, M + 30), right(0, M + 30 + B / 2, c, C), bottom()], W)],
  '.': [S, [r(0, 0, S, S)]], ',': [S, [[[0, S], [S, S], [S, 20], [50, -110], [0, -110]]]],
  ':': [S, [r(0, 90, S, 90 + S), r(0, 420, S, 420 + S)]], '·': [S, [r(0, 293, S, 293 + S)]],
  '-': [250, [r(0, M - 54, 250, M + 54)]], '–': [340, [r(0, M - 54, 340, M + 54)]],
  '+': [340, [r(0, M - 54, 340, M + 54), r(116, M - 170, 224, M + 170)]],
  '/': [330, [[[196, H + 20], [330, H + 20], [134, -20], [0, -20]]]],
  '%': [560, [...ring(0, 450), ...ring(350, 0), [[356, H], [466, H], [204, 0], [94, 0]]]],
  $: [W, [...Sg, r(142, H - 20, 250, H + 74), r(142, -74, 250, 20)]],
  '!': [S, bang], '¡': [S, shift(flip(bang, S), 0, -90)], '?': [W, query], '¿': [W, shift(flip(query, W), 0, -90)],
  "'": [S - 20, [[[0, H], [S - 20, H], [S - 50, 500], [30, 500]]]], '×': [340, [[[0, 480], [80, 560], [340, 240], [260, 160]], [[260, 560], [340, 480], [80, 160], [0, 240]]]],
  '(': [210, [r(0, -40, S, H + 40, C, 0, 0, C), r(0, H - 60, 210, H + 40, C), r(0, -40, 210, 60, 0, 0, 0, C)]],
  ')': [210, flip([r(0, -40, S, H + 40, C, 0, 0, C), r(0, H - 60, 210, H + 40, C), r(0, -40, 210, 60, 0, 0, 0, C)], 210)],
  Á: [W, [...A, acute]], É: [350, [...E, ...shift([acute], -24)]], Í: [S, [...I, ...shift([acute], -150)]], Ó: [W, [...O, acute]], Ú: [W, [...U, acute]],
  Ü: [W, [...U, r(40, 770, 164, 880), r(228, 770, 352, 880)]], Ñ: [W, [...N, r(40, 770, 220, 860), r(172, 810, 352, 900)]],
};

const SPACE = 210;

export function buildFont(): ArrayBuffer {
  const chars = Object.keys(GLYPHS).sort((a, b) => a.codePointAt(0)! - b.codePointAt(0)!);
  // gid 0 .notdef, gid 1 space
  const glyphs: [number, Poly[]][] = [[W, [r(0, 0, W, H)]], [SPACE - GAP, []], ...chars.map(k => GLYPHS[k])];
  const gid = new Map<number, number>([[32, 1], [160, 1]]);
  chars.forEach((k, i) => { gid.set(k.codePointAt(0)!, i + 2); gid.set(k.toLowerCase().codePointAt(0)!, i + 2); });

  const outlines = glyphs.map(([, polys]) => outline(shift(polys, GAP / 2)));
  const loca = writer(), glyf = writer(), hmtx = writer();
  let x0 = 0, y0 = 0, x1 = 0, y1 = 0, points = 0, contours = 0, widest = 0;
  glyphs.forEach(([w, polys], i) => {
    loca.u32(glyf.size); glyf.bytes(outlines[i].data); widest = Math.max(widest, w + GAP);
    hmtx.u16(Math.round(w + GAP)); hmtx.i16(outlines[i].box[0]);
    const [a, b, d, e] = outlines[i].box; x0 = Math.min(x0, a); y0 = Math.min(y0, b); x1 = Math.max(x1, d); y1 = Math.max(y1, e);
    points = Math.max(points, polys.reduce((n, p) => n + p.length, 0)); contours = Math.max(contours, polys.length);
  });
  loca.u32(glyf.size);

  const head = writer();
  head.u32(0x10000); head.u32(0x10000); head.u32(0); head.u32(0x5f0f3cf5); head.u16(3); head.u16(1000);
  for (let i = 0; i < 4; i++) head.u32(0);
  head.i16(x0); head.i16(y0); head.i16(x1); head.i16(y1); head.u16(1); head.u16(8); head.i16(2); head.i16(1); head.i16(0);
  const hhea = writer();
  hhea.u32(0x10000); hhea.i16(920); hhea.i16(-120); hhea.i16(0); hhea.u16(widest); hhea.i16(0); hhea.i16(0); hhea.i16(x1); hhea.i16(1); hhea.i16(0); hhea.i16(0);
  for (let i = 0; i < 5; i++) hhea.i16(0);
  hhea.u16(glyphs.length);
  const maxp = writer();
  maxp.u32(0x10000); maxp.u16(glyphs.length); maxp.u16(points); maxp.u16(contours); maxp.u16(0); maxp.u16(0); maxp.u16(2);
  for (let i = 0; i < 8; i++) maxp.u16(0);
  const post = writer(); post.u32(0x30000); for (let i = 0; i < 7; i++) post.u32(0);

  const tables: Record<string, Uint8Array> = {
    'OS/2': os2(), cmap: cmap(gid), glyf: glyf.done(), head: head.done(), hhea: hhea.done(), hmtx: hmtx.done(),
    loca: loca.done(), maxp: maxp.done(), name: names(), post: post.done(),
  };
  return sfnt(tables);
}

function outline(polys: Poly[]) {
  if (!polys.length) return { data: new Uint8Array(0), box: [0, 0, 0, 0] };
  const xs = polys.flat().map(p => p[0]), ys = polys.flat().map(p => p[1]);
  const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(Math.round), w = writer();
  w.i16(polys.length); box.forEach(v => w.i16(v));
  let n = -1; for (const p of polys) { n += p.length; w.u16(n); }
  w.u16(0);
  // bit 0: on curve, bit 6 of the first flag: contours overlap
  for (let i = 0; i <= n; i++) w.u8(i ? 1 : 0x41);
  for (const a of [0, 1]) { let last = 0; for (const p of polys.map(clockwise).flat()) { const v = Math.round(p[a]); w.i16(v - last); last = v; } }
  w.align(); return { data: w.done(), box };
}
function clockwise(p: Poly): Poly {
  let area = 0;
  p.forEach(([x, y], i) => { const [u, v] = p[(i + 1) % p.length]; area += x * v - u * y; });
  return area > 0 ? [...p].reverse() : p;
}

function cmap(gid: Map<number, number>) {
  const seg: [number, number, number][] = [];
  for (const [code, g] of [...gid].sort((a, b) => a[0] - b[0])) {
    const l = seg[seg.length - 1];
    if (l && l[1] === code - 1 && code + l[2] === g) l[1] = code; else seg.push([code, code, g - code]);
  }
  seg.push([0xffff, 0xffff, 1]);
  const n = seg.length, w = writer(), pow = 2 ** Math.floor(Math.log2(n)) * 2;
  w.u16(0); w.u16(1); w.u16(3); w.u16(1); w.u32(12);
  w.u16(4); w.u16(16 + n * 8); w.u16(0); w.u16(n * 2); w.u16(pow); w.u16(Math.log2(pow / 2)); w.u16(n * 2 - pow);
  seg.forEach(s => w.u16(s[1])); w.u16(0); seg.forEach(s => w.u16(s[0])); seg.forEach(s => w.u16(s[2] & 0xffff)); seg.forEach(() => w.u16(0));
  return w.done();
}
function os2() {
  const w = writer();
  w.u16(4); w.i16(420); w.u16(900); w.u16(3); w.u16(0);
  for (const v of [650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0]) w.i16(v);
  for (let i = 0; i < 10; i++) w.u8(0);
  w.u32(3); w.u32(0); w.u32(0); w.u32(0); 'GOLP'.split('').forEach(k => w.u8(k.charCodeAt(0)));
  w.u16(0x40); w.u16(32); w.u16(0x2013); w.i16(920); w.i16(-120); w.i16(0); w.u16(920); w.u16(120);
  w.u32(1); w.u32(0); w.i16(H); w.i16(H); w.u16(0); w.u16(32); w.u16(1);
  return w.done();
}
function names() {
  const rows: [number, string][] = [[1, 'Golpe'], [2, 'Regular'], [3, 'Golpe 1'], [4, 'Golpe'], [5, 'Version 1.0'], [6, 'Golpe-Regular']];
  const w = writer(), body = writer();
  w.u16(0); w.u16(rows.length); w.u16(6 + rows.length * 12);
  for (const [id, s] of rows) { w.u16(3); w.u16(1); w.u16(0x409); w.u16(id); w.u16(s.length * 2); w.u16(body.size); for (const k of s) body.u16(k.charCodeAt(0)); }
  w.bytes(body.done()); return w.done();
}

function sfnt(tables: Record<string, Uint8Array>): ArrayBuffer {
  const tags = Object.keys(tables).sort(), n = tags.length, pow = 2 ** Math.floor(Math.log2(n));
  const w = writer(); w.u32(0x10000); w.u16(n); w.u16(pow * 16); w.u16(Math.log2(pow)); w.u16((n - pow) * 16);
  let at = 12 + n * 16;
  for (const t of tags) {
    for (const k of t) w.u8(k.charCodeAt(0));
    w.u32(checksum(tables[t])); w.u32(at); w.u32(tables[t].length); at += (tables[t].length + 3) & ~3;
  }
  let headAt = 0;
  for (const t of tags) { if (t === 'head') headAt = w.size; w.bytes(tables[t]); w.align(); }
  const out = w.done();
  new DataView(out.buffer).setUint32(headAt + 8, (0xb1b0afba - checksum(out)) >>> 0);
  return out.buffer as ArrayBuffer;
}
function checksum(b: Uint8Array) {
  let s = 0;
  for (let i = 0; i < b.length; i += 4) s = (s + (((b[i] << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)) >>> 0)) >>> 0;
  return s;
}
function writer() {
  const b: number[] = [];
  const w = {
    get size() { return b.length; },
    u8: (v: number) => { b.push(v & 255); }, u16: (v: number) => { b.push((v >> 8) & 255, v & 255); }, i16: (v: number) => w.u16(Math.round(v)),
    u32: (v: number) => { b.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255); },
    bytes: (a: Uint8Array) => { for (const v of a) b.push(v); }, align: () => { while (b.length % 4) b.push(0); }, done: () => new Uint8Array(b),
  };
  return w;
}

export function installFont() {
  try { const f = new FontFace('Golpe', buildFont()); document.fonts.add(f); void f.load().catch(() => {}); } catch { /* the CSS stack has fallbacks */ }
}
