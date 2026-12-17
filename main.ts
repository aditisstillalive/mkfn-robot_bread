// main.ts — "Proud Little Baker": draws a tiny, flour-dusted kitchen robot proudly
// hoisting its hilariously lopsided first sourdough loaf, and writes it to
// /output/entry.png (1024x1024 PNG, under 1 MiB). Pure TypeScript, no network.
import { mkdirSync, writeFileSync } from 'node:fs';
import { Layer, Path, hex, mix, linear, radial, fbm, noise, rng, clamp, smooth } from './src/raster.ts';
import type { RGBA, Paint } from './src/raster.ts';
import { encodePNG } from './src/png.ts';
import { textLines, textWidth } from './src/letters.ts';

const SIZE = 1024;
const SS = 3; // supersamples per pixel per axis
const OUT_DIR = process.env.OUT_DIR ?? '/output';
const MAX_BYTES = 1_048_576;

type M = [number, number, number, number, number, number];
/** translate, then rotate, then scale */
const T = (tx: number, ty: number, rot = 0, sx = 1, sy = sx): M => {
  const c = Math.cos(rot), s = Math.sin(rot);
  return [c * sx, s * sx, -s * sy, c * sy, tx, ty];
};
const P = (m?: M) => new Path(m);
const C = hex;

// ---------------------------------------------------------------- palette
const PAL = {
  wallTop: C('#f3c98f'), wallLow: C('#fbe3bb'), grout: C('#e3b682'),
  sky0: C('#fff6d8'), sky1: C('#ffd9a0'),
  wood: C('#c98a4e'), woodDark: C('#8e5529'), woodLite: C('#e3aa6a'),
  teal: C('#6cc4bd'), tealDark: C('#3d8f8f'), tealLite: C('#a7e3d9'),
  cream: C('#fff3df'), steel: C('#cfd7dc'), steelDark: C('#8796a0'),
  screen: C('#24323f'), glow: C('#8ff3ff'), blush: C('#ff8fa3'),
  crust: C('#b8692a'), crustDark: C('#6e3613'), crustLite: C('#e3a25a'), crumb: C('#f6dfb0'),
  flour: C('#fffdf8'), ribbon: C('#3d7be0'), gold: C('#ffc94a'),
};

// ---------------------------------------------------------------- background
function drawWall(L: Layer) {
  L.fill(P().rect(0, 0, SIZE, 700), linear(0, 0, 0, 700, [[0, PAL.wallTop], [1, PAL.wallLow]]));
  // subway tiles with a little hand-made wobble in tone
  const tw = 86, th = 43;
  for (let row = 0; row * th < 700; row++) {
    const off = row % 2 ? tw / 2 : 0;
    for (let x = -tw + off; x < SIZE; x += tw) {
      const y = row * th;
      const v = noise(x * 0.05, row * 0.7, 3) * 0.08 - 0.04;
      const base = mix(PAL.wallTop, PAL.wallLow, y / 700);
      L.fill(P().roundRect(x + 2, y + 2, tw - 4, th - 4, 7), [base[0] + v, base[1] + v, base[2] + v * 0.6, 1]);
      L.fill(P().roundRect(x + 6, y + 5, tw - 26, 6, 3), [1, 1, 1, 0.22]);
    }
  }
}

function drawWindow(L: Layer) {
  const x = 40, y = 40, w = 330, h = 300;
  L.fill(P().roundRect(x - 22, y - 22, w + 44, h + 44, 18), PAL.woodDark);
  L.fill(P().roundRect(x - 14, y - 14, w + 28, h + 28, 14), PAL.wood);
  L.fill(P().rect(x, y, w, h), radial(x + w * 0.62, y + h * 0.42, w * 0.9, h * 0.9, [[0, C('#fffbe9')], [0.35, PAL.sky0], [1, PAL.sky1]]));
  // distant soft hills and a tree line, so the window is a place not a hole
  L.fill(P().moveTo(x, y + h * 0.72).cubicTo(x + 120, y + h * 0.6, x + 260, y + h * 0.78, x + w, y + h * 0.64).lineTo(x + w, y + h).lineTo(x, y + h), C('#cfe3a6'));
  L.fill(P().moveTo(x, y + h * 0.84).cubicTo(x + 150, y + h * 0.74, x + 300, y + h * 0.9, x + w, y + h * 0.8).lineTo(x + w, y + h).lineTo(x, y + h), C('#a9cf8c'));
  L.fill(P().circle(x + w * 0.66, y + h * 0.38, 58), C('#fffef4', 0.95));
  // mullions
  L.fill(P().rect(x + w / 2 - 9, y, 18, h), PAL.wood);
  L.fill(P().rect(x, y + h / 2 - 9, w, 18), PAL.wood);
  // sill
  L.fill(P().roundRect(x - 40, y + h + 10, w + 80, 30, 8), PAL.woodLite);
  // a potted herb on the sill
  L.fill(P().moveTo(x + 40, y + h + 12).lineTo(x + 100, y + h + 12).lineTo(x + 92, y + h - 40).lineTo(x + 48, y + h - 40), C('#d9784a'));
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI / 2 + (i - 4) * 0.28;
    L.fill(P(T(x + 70, y + h - 40, a + Math.PI / 2)).ellipse(0, -34, 12, 34), C(i % 2 ? '#5fae5a' : '#4b9a4c'));
  }
  // checked curtain swags
  for (const side of [0, 1]) {
    const cx = side ? x + w + 10 : x - 10;
    const p = P().moveTo(cx, y - 30).lineTo(cx + (side ? -110 : 110), y - 30)
      .cubicTo(cx + (side ? -60 : 60), y + 60, cx + (side ? -20 : 20), y + 140, cx + (side ? -30 : 30), y + 260)
      .lineTo(cx + (side ? 20 : -20), y + 260).lineTo(cx + (side ? 20 : -20), y - 30);
    L.fill(p, (px, py) => {
      const ch = (Math.floor(px / 18) + Math.floor(py / 18)) % 2;
      return ch ? C('#e8584f') : C('#fff1e6');
    });
  }
}

/** The retro wall oven the loaf just came out of: its dark, glowing window sits
 * right behind the loaf so the golden crust reads against it. */
function drawOven(L: Layer) {
  const x = 596, y = 30, w = 410, h = 630;
  L.fill(P().roundRect(x - 8, y - 8, w + 16, h + 16, 34), C('#b98a5c'));
  L.fill(P().roundRect(x, y, w, h, 30), linear(x, 0, x + w, 0, [[0, C('#f4e3c6')], [0.5, C('#fff4e0')], [1, C('#e8d2ae')]]));
  // control strip: knobs and a little clock
  L.fill(P().roundRect(x + 20, y + 18, w - 40, 78, 18), C('#e4c9a0'));
  for (let i = 0; i < 4; i++) {
    const kx = x + 60 + i * 64;
    L.fill(P().circle(kx, y + 57, 22), C('#c4503e'));
    L.fill(P().circle(kx - 4, y + 52, 14), C('#e06a55'));
    L.stroke([[kx, y + 57], [kx + 10 * Math.cos(i), y + 47]], 4, C('#fff1e2'));
  }
  L.fill(P().circle(x + w - 70, y + 57, 30), C('#fff8ec'));
  L.stroke([[x + w - 70, y + 57], [x + w - 70, y + 37]], 4, C('#6b4a2e'));
  L.stroke([[x + w - 70, y + 57], [x + w - 56, y + 64]], 4, C('#6b4a2e'));
  // door handle
  L.fill(P().roundRect(x + 60, y + 118, w - 120, 22, 11), C('#c9b392'));
  L.fill(P().roundRect(x + 60, y + 116, w - 120, 14, 7), C('#f2e7d4'));
  // the glowing window
  const gx = x + 36, gy = y + 160, gw = w - 72, gh = 360;
  L.fill(P().roundRect(gx - 10, gy - 10, gw + 20, gh + 20, 40), C('#8a6440'));
  L.fill(P().roundRect(gx, gy, gw, gh, 32), radial(gx + gw / 2, gy + gh * 1.05, gw * 0.9, gh * 1.0, [[0, C('#ffb347')], [0.45, C('#e0621f')], [1, C('#3a1606')]]));
  for (let i = 0; i < 2; i++) L.stroke([[gx + 14, gy + 120 + i * 120], [gx + gw - 14, gy + 120 + i * 120]], 5, C('#5a2a10', 0.8));
  for (let i = 0; i < 3; i++) {
    const pts: [number, number][] = [];
    for (let k = 0; k <= 30; k++) pts.push([gx + 24 + (k / 30) * (gw - 48), gy + gh - 34 - i * 10 + Math.sin(k * 1.1) * 3]);
    L.stroke(pts, 4, C('#ffde7a', 0.9 - i * 0.25));
  }
  L.fill(P().moveTo(gx + 20, gy + 20).lineTo(gx + 120, gy + 20).lineTo(gx + 40, gy + 140).lineTo(gx + 20, gy + 140), C('#ffffff', 0.12));
}

function drawShelf(L: Layer) {
  // a few jars along the window sill
  const jars: [number, number, number, string, string][] = [
    [170, 60, 110, '#f6efe2', ''], [240, 54, 84, '#f3d9a3', ''], [306, 50, 98, '#d9a86a', ''],
  ];
  for (const [jx, jw, jh, col] of jars) {
    const top = 352 - jh;
    L.fill(P().roundRect(jx, top, jw, jh, 14), C('#ffffff', 0.35));
    L.fill(P().roundRect(jx + 5, top + jh * 0.25, jw - 10, jh * 0.72, 10), C(col));
    L.fill(P().roundRect(jx - 3, top - 14, jw + 6, 20, 6), C('#b9733d'));
    L.fill(P().roundRect(jx + 8, top + 10, 8, jh - 30, 4), C('#ffffff', 0.45));
  }
  // hanging utensils
  L.fill(P().rect(40, 410, 500, 8), PAL.steelDark);
  for (let i = 0; i < 6; i++) {
    const ux = 70 + i * 88;
    L.stroke([[ux, 414], [ux, 490]], 8, PAL.steel);
    if (i % 2) L.fill(P().ellipse(ux, 510, 22, 30), C('#d98b52'));
    else L.fill(P().roundRect(ux - 18, 486, 36, 50, 8), PAL.steelDark);
  }
}

function drawCounter(L: Layer) {
  // butcher-block top seen from a low angle, then its front face
  const top = 690;
  L.fill(P().rect(0, top, SIZE, 260), (x, y) => {
    const g = fbm(x * 0.004, y * 0.06, 11, 4);
    const strip = Math.floor(x / 128) % 2 ? 0.04 : -0.02;
    const t = clamp((y - top) / 260);
    const c = mix(PAL.woodLite, PAL.wood, t * 0.7 + g * 0.35 + strip);
    return c;
  });
  L.fill(P().rect(0, top, SIZE, 10), C('#7a4520', 0.35));
  L.fill(P().rect(0, 950, SIZE, 74), linear(0, 950, 0, 1024, [[0, PAL.woodDark], [1, C('#5a3015')]]));
  L.fill(P().rect(0, 946, SIZE, 6), C('#f3c088', 0.6));
}

// ---------------------------------------------------------------- props
function drawFlourBag(L: Layer, rnd: () => number) {
  const bx = 60, by = 470;
  const bag = P().moveTo(bx + 20, by + 40).cubicTo(bx + 10, by + 160, bx - 10, by + 320, bx + 10, by + 400)
    .lineTo(bx + 230, by + 400).cubicTo(bx + 250, by + 300, bx + 230, by + 160, bx + 210, by + 40)
    .cubicTo(bx + 160, by + 10, bx + 70, by + 10, bx + 20, by + 40);
  L.fill(bag, linear(bx, 0, bx + 240, 0, [[0, C('#efe3cf')], [0.5, C('#fbf4e8')], [1, C('#d9c9ae')]]));
  // folded top lip
  L.fill(P().moveTo(bx + 20, by + 40).cubicTo(bx + 70, by + 70, bx + 160, by + 70, bx + 210, by + 40).cubicTo(bx + 160, by + 20, bx + 70, by + 20, bx + 20, by + 40), C('#d8c6a6'));
  // label: a red band with a wheat ear
  L.fill(P().roundRect(bx + 30, by + 170, 190, 120, 16), C('#d9463e'));
  L.fill(P().roundRect(bx + 40, by + 180, 170, 100, 12), C('#fff6e6'));
  for (let i = 0; i < 6; i++) {
    const yy = by + 262 - i * 13;
    L.fill(P(T(bx + 112, yy, -0.5)).ellipse(0, 0, 13, 6), C('#e0a33a'));
    L.fill(P(T(bx + 138, yy, 0.5)).ellipse(0, 0, 13, 6), C('#e0a33a'));
  }
  L.stroke([[bx + 125, by + 285], [bx + 125, by + 190]], 4, C('#b9802a'));
  // flour heap that spilled at its foot
  const heap = P().moveTo(bx - 20, 930).cubicTo(bx + 40, 860, bx + 120, 840, bx + 200, 862).cubicTo(bx + 260, 880, bx + 320, 905, bx + 340, 932).lineTo(bx - 20, 932);
  L.fill(heap, linear(0, 840, 0, 935, [[0, PAL.flour], [1, C('#efe6d8')]]));
  for (let i = 0; i < 80; i++) {
    const x = bx + rnd() * 360 - 20, y = 900 + rnd() * 40;
    L.fill(P().circle(x, y, 1.5 + rnd() * 3), C('#ffffff', 0.7));
  }
}

function drawRecipeBook(L: Layer, rnd: () => number) {
  // open book on the counter: the recipe's photo shows a PERFECT round loaf
  const m = T(800, 868, -0.06);
  L.fill(P(m).moveTo(-200, -40).lineTo(0, -55).lineTo(200, -40).lineTo(210, 60).lineTo(0, 70).lineTo(-210, 60), C('#7b3b2a'));
  L.fill(P(m).moveTo(-190, -48).quadTo(-90, -66, 0, -50).lineTo(0, 58).quadTo(-90, 46, -195, 52), C('#fffaf0'));
  L.fill(P(m).moveTo(190, -48).quadTo(90, -66, 0, -50).lineTo(0, 58).quadTo(90, 46, 195, 52), C('#fbf3e3'));
  // left page: the recipe's title, hand-lettered, then lines of method
  for (const line of textLines('SOURDOUGH', -172, -40, 17)) L.stroke(line.map(([px, py]) => applyM(m, px, py)), 3.2, C('#7b3b2a'));
  for (let i = 0; i < 4; i++) {
    const yy = -4 + i * 13;
    L.stroke([applyM(m, -170, yy), applyM(m, -40 - (i % 3) * 22, yy)], 3, C('#9a8b78', 0.7));
  }
  // right page: the ideal loaf
  const lm = T(...applyM(m, 95, 10), -0.06);
  L.fill(P(lm).ellipse(0, 6, 66, 34), C('#a45a24'));
  L.fill(P(lm).ellipse(0, 0, 62, 32), radial(...applyM(lm, -14, -10), 70, 40, [[0, PAL.crustLite], [1, PAL.crust]]));
  L.stroke([applyM(lm, -40, -4), applyM(lm, 0, -14), applyM(lm, 40, -6)], 3, C('#f3d9a8'));
  // a gold star sticker on the photo
  star(L, ...applyM(lm, 58, -30), 12, 5, PAL.gold);
  void rnd;
}

function applyM(m: M, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

function star(L: Layer, cx: number, cy: number, r: number, inner: number, col: RGBA, rot = -Math.PI / 2) {
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? inner : r;
    const a = rot + (i * Math.PI) / 5;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  L.fill(P().poly(pts), col);
}

function sparkle(L: Layer, cx: number, cy: number, r: number, col: RGBA) {
  const p = P().moveTo(cx, cy - r).quadTo(cx, cy, cx + r * 0.9, cy).quadTo(cx, cy, cx, cy + r).quadTo(cx, cy, cx - r * 0.9, cy).quadTo(cx, cy, cx, cy - r);
  L.fill(p, col);
}

function drawEggAndPin(L: Layer) {
  // a rolling pin as long as the robot is tall: scale says "tiny robot"
  const m = T(250, 975, -0.05);
  L.fill(P(m).roundRect(-230, -26, 460, 52, 26), linear(0, 950, 0, 1000, [[0, C('#f0c389')], [0.5, C('#d99b5c')], [1, C('#a96a35')]]));
  L.fill(P(m).roundRect(-300, -12, 80, 24, 12), C('#b77a40'));
  L.fill(P(m).roundRect(220, -12, 80, 24, 12), C('#b77a40'));
  L.fill(P(m).roundRect(-200, -18, 380, 8, 4), C('#ffffff', 0.3));
}

// ---------------------------------------------------------------- the loaf
/** The hilariously lopsided sourdough: flat on the bottom, its right side
 * ballooned into a tall dome while the left slumped low, a wild burst "ear" along
 * the score and white flour rings from the proofing basket. Local units: 280 wide,
 * flat bottom edge on y=0, tall side peaking near (70,-212). */
const LOAF: [number, number][] = [
  [-128, 0], [-70, 0], [0, 0], [70, 0], [128, 0], [138, -36], [142, -100], [128, -164], [96, -204], [56, -216],
  [16, -204], [-14, -172], [-36, -124], [-58, -100], [-90, -96], [-118, -82], [-134, -52], [-136, -22],
];
/** Where the flag pick goes into the tall dome, in loaf-local units. */
const LOAF_PEAK: [number, number] = [74, -200];
const LOAF_CREAM = C('#f6d9a0'), CRUMB = C('#e8b468'), CRUST_TOP = C('#ebb565'), CRUST_MID = C('#c47a36');
const CRUST_LOW = C('#6e3510'), CRUST_HI = C('#fbdc9c'), LIP = C('#94501c'), LIP_HI = C('#ffd08a');
function drawLoaf(L: Layer, cx: number, cy: number, rot: number) {
  const m = T(cx, cy, rot);
  const at = (x: number, y: number) => applyM(m, x, y);
  // dark underside rim, then the crust itself
  L.fill(P(m).blob(LOAF.map(([x, y]) => [x + 3, y + 8]) as [number, number][]), C('#3d1a05'));
  L.fill(P(m).blob(LOAF), (x, y) => {
    const [lx, ly] = inv(m, x, y);
    const g = fbm(lx * 0.03, ly * 0.03, 21, 4);
    const t = clamp((ly + 214) / 214);
    let c = mix(CRUST_TOP, CRUST_MID, smooth(0.1, 0.72, t));
    c = mix(c, CRUST_LOW, smooth(0.78, 1, t) * 0.45);
    c = mix(c, CRUST_LOW, (g - 0.45) * 0.7);
    // the sad low shoulder baked darker
    c = mix(c, CRUST_LOW, smooth(-40, -140, lx) * 0.15);
    // warm highlight on the big swollen dome
    const hl = Math.hypot((lx - 70) / 70, (ly + 130) / 60);
    return mix(c, CRUST_HI, (1 - smooth(0, 1, hl)) * 0.6);
  });
  // banneton flour rings over the dome, only where the dome is
  for (let i = 0; i < 4; i++) {
    const r = 34 + i * 26;
    const pts: [number, number][] = [];
    for (let a = -3.0; a <= -0.1; a += 0.03) {
      const lx = 80 + Math.cos(a) * r * 1.05, ly = -70 + Math.sin(a) * r * 1.1;
      if (insideBlob(LOAF, lx, ly, 16)) pts.push(at(lx, ly));
      else if (pts.length > 2) break;
    }
    if (pts.length > 2) L.stroke(pts, (t) => 5 * Math.sin(Math.PI * clamp(t)) + 1.5, C('#fff8ec', 0.72));
  }
  // blisters
  const r = rng(99);
  for (let i = 0; i < 60; i++) {
    const lx = -150 + r() * 300, ly = -210 + r() * 205;
    if (!insideBlob(LOAF, lx, ly, 16)) continue;
    L.fill(P(m).circle(lx, ly, 1.5 + r() * 3), C('#4a1f06', 0.45));
    L.fill(P(m).circle(lx - 1, ly - 1.5, 1 + r()), C('#ffd79a', 0.5));
  }
  // the blowout: the score tore wide open along the swollen side, so a gash of
  // pale, holey open crumb bulges out under a curled crusty "ear"
  const N = 30;
  const mid = (t: number): [number, number] => [-112 + t * 236, -62 - t * 118 - Math.sin(t * Math.PI) * 26];
  const up: [number, number][] = [], dn: [number, number][] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const [x, y] = mid(t);
    const [x2, y2] = mid(Math.min(1, t + 0.01));
    const [x1, y1] = mid(Math.max(0, t - 0.01));
    const l = Math.hypot(x2 - x1, y2 - y1) || 1;
    const nx = -(y2 - y1) / l, ny = (x2 - x1) / l; // points "down/outward"
    const w = 40 * Math.pow(Math.sin(Math.PI * t), 0.7);
    up.push([x - nx * w * 0.25, y - ny * w * 0.25]);
    dn.push([x + nx * w * 0.75, y + ny * w * 0.75]);
  }
  const gash = P(m).poly([...up, ...dn.slice().reverse()]);
  L.fill(gash, (x, y) => {
    const [lx, ly] = inv(m, x, y);
    const g = fbm(lx * 0.08, ly * 0.08, 5, 3);
    return mix(LOAF_CREAM, CRUMB, clamp(g * 0.9 + (ly + 120) / 260));
  });
  // open-crumb holes
  for (let i = 0; i < 46; i++) {
    const t = 0.08 + r() * 0.84;
    const k = 0.15 + r() * 0.7;
    const a = up[Math.round(t * N)], b = dn[Math.round(t * N)];
    const hx = a[0] + (b[0] - a[0]) * k, hy = a[1] + (b[1] - a[1]) * k;
    const hr = 2 + r() * 4.5;
    L.fill(P(m).ellipse(hx, hy, hr * 1.3, hr, r() * 3), C('#c98d45', 0.75));
    L.fill(P(m).ellipse(hx + 0.6, hy - 0.8, hr * 0.8, hr * 0.5, 0), C('#a8692c', 0.5));
  }
  // shadow cast by the ear onto the crumb, then the ear itself with a toasted edge
  L.stroke(up.map(([x, y]) => at(x + 2, y + 7)), (t) => 16 * Math.sin(Math.PI * t) + 2, C('#7a3e14', 0.55));
  L.stroke(up.map(([x, y]) => at(x, y)), (t) => 20 * Math.sin(Math.PI * t) + 3, LIP);
  L.stroke(up.map(([x, y]) => at(x - 1, y - 6)), (t) => 8 * Math.sin(Math.PI * t) + 1.5, LIP_HI);
  // the lower lip of the tear
  L.stroke(dn.map(([x, y]) => at(x, y)), (t) => 6 * Math.sin(Math.PI * t) + 1.5, C('#a65d22'));
  // a defined, slightly darker silhouette edge so the loaf reads at a glance
  const edge = new Path(m).blob(LOAF).polys[0];
  L.stroke([...edge], 3.2, C('#5e2c0c', 0.7), 1, true);
}

/** Steam wisps and pride sparkles around the fresh loaf (on a soft layer).
 * (cx, cy) is the middle of the loaf's flat bottom. */
function drawLoafAura(L: Layer, cx: number, cy: number) {
  const soft = new Layer(SIZE, SIZE, 1);
  for (const [dx, top, ph] of [[-90, -100, 0], [-20, -170, 1.7], [130, -200, 3.1]] as [number, number, number][]) {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      pts.push([cx + dx + Math.sin(t * 7 + ph) * 14 + t * 10, cy + top - 20 - t * 110]);
    }
    soft.stroke(pts, (t) => 16 * Math.sin(Math.PI * t), C('#ffffff', 0.8));
  }
  soft.blur(4);
  L.draw(soft);
  sparkle(L, cx + 196, cy - 220, 30, C('#fff6c8'));
  sparkle(L, cx + 120, cy - 290, 16, C('#ffe27a'));
  sparkle(L, cx - 120, cy - 150, 18, C('#ffe27a'));
  sparkle(L, cx + 186, cy - 10, 14, C('#fff6c8'));
}

function inv(m: M, x: number, y: number): [number, number] {
  const det = m[0] * m[3] - m[1] * m[2];
  const dx = x - m[4], dy = y - m[5];
  return [(m[3] * dx - m[2] * dy) / det, (-m[1] * dx + m[0] * dy) / det];
}
function insideBlob(pts: [number, number][], x: number, y: number, margin: number): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  if (!inside) return false;
  for (const [px, py] of pts) if (Math.hypot(px - x, py - y) < margin) return false;
  return true;
}

// ---------------------------------------------------------------- the robot
function drawRobot(L: Layer, rnd: () => number) {
  const cx = 420, feet = 880;

  // legs and little round feet
  for (const s of [-1, 1]) {
    L.stroke([[cx + s * 46, feet - 80], [cx + s * 50, feet - 30]], 22, PAL.steelDark);
    L.fill(P().ellipse(cx + s * 56, feet - 14, 44, 22), PAL.tealDark);
    L.fill(P().ellipse(cx + s * 56, feet - 20, 40, 16), PAL.teal);
  }

  // body: a round-shouldered canister with an apron
  const body = P().moveTo(cx - 98, 680).cubicTo(cx - 104, 750, cx - 96, 810, cx - 80, 830).lineTo(cx + 80, 830)
    .cubicTo(cx + 96, 810, cx + 104, 750, cx + 98, 680).cubicTo(cx + 60, 650, cx - 60, 650, cx - 98, 680);
  L.fill(body, linear(cx - 110, 0, cx + 110, 0, [[0, PAL.tealDark], [0.35, PAL.teal], [0.7, PAL.tealLite], [1, PAL.tealDark]]));
  const apron = P().moveTo(cx - 70, 700).lineTo(cx + 70, 700).cubicTo(cx + 78, 760, cx + 76, 800, cx + 66, 826).lineTo(cx - 66, 826).cubicTo(cx - 76, 800, cx - 78, 760, cx - 70, 700);
  L.fill(apron, C('#fff8ee'));
  L.fill(P().roundRect(cx - 34, 750, 68, 40, 8), C('#f2e4cc'));
  // the self-awarded blue rosette: proud of itself
  const rx = cx + 30, ry = 734;
  L.fill(P().moveTo(rx - 16, ry).lineTo(rx - 28, ry + 56).lineTo(rx - 16, ry + 48).lineTo(rx - 6, ry + 58).lineTo(rx - 2, ry), C('#2f63bd'));
  L.fill(P().moveTo(rx + 16, ry).lineTo(rx + 28, ry + 56).lineTo(rx + 16, ry + 48).lineTo(rx + 6, ry + 58).lineTo(rx + 2, ry), C('#2f63bd'));
  const ros: [number, number][] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const rr = i % 2 ? 22 : 27;
    ros.push([rx + Math.cos(a) * rr, ry + Math.sin(a) * rr]);
  }
  L.fill(P().poly(ros), PAL.ribbon);
  L.fill(P().circle(rx, ry, 15), C('#ffd75e'));
  L.stroke([[rx - 3, ry - 7], [rx + 1, ry - 10], [rx + 1, ry + 9]], 4, C('#b07a12'));

  // the loaf is hoisted with both hands, up to the right of the head: its flat
  // bottom rests on the two grippers
  const loafX = cx + 330, loafY = 594;
  const handL: [number, number] = [loafX - 104, loafY + 8];
  const handR: [number, number] = [loafX + 100, loafY + 8];

  // left arm: reaches across the chest, tucked under the chin, to the loaf
  const armL: [number, number][] = [[cx - 92, 700], [cx - 30, 690], [cx + 60, 684], handL];
  L.stroke(armL, 26, PAL.steelDark);
  L.stroke(armL, 18, PAL.steel);

  // head: a rounded mixer-shell, tilted back with pride
  const hm = T(cx + 6, 560, -0.1);
  L.fill(P(hm).roundRect(-140, -100, 280, 210, 70), PAL.tealDark);
  L.fill(P(hm).roundRect(-136, -104, 272, 204, 66), linear(...applyM(hm, 0, -110), ...applyM(hm, 0, 110), [[0, PAL.tealLite], [0.55, PAL.teal], [1, PAL.tealDark]]));
  // ear knobs
  for (const s of [-1, 1]) {
    L.fill(P(hm).roundRect(s * 150 - 14, -30, 28, 70, 12), PAL.steelDark);
    L.fill(P(hm).roundRect(s * 150 - 10, -26, 20, 62, 10), PAL.steel);
  }
  // face screen
  L.fill(P(hm).roundRect(-108, -66, 216, 150, 50), PAL.screen);
  L.fill(P(hm).roundRect(-108, -66, 216, 150, 50), radial(...applyM(hm, 0, 0), 160, 120, [[0, C('#2e4a5e', 0.6)], [1, C('#0f1820', 0.0)]]));
  // eyes: big, shining, looking up at the loaf
  for (const s of [-1, 1]) {
    const [ex, ey] = applyM(hm, s * 46, -4);
    L.fill(P().ellipse(ex, ey, 30, 36), C('#8ff3ff', 0.25));
    L.fill(P().ellipse(ex, ey, 24, 30), PAL.glow);
    L.fill(P().ellipse(ex + 6, ey - 8, 14, 18), C('#0f2633'));
    L.fill(P().circle(ex + 10, ey - 14, 6), C('#ffffff'));
    L.fill(P().circle(ex + 2, ey - 2, 3), C('#ffffff', 0.8));
  }
  // happy open grin
  const mouth = P(hm).moveTo(-36, 34).quadTo(0, 30, 36, 34).quadTo(30, 72, 0, 74).quadTo(-30, 72, -36, 34);
  L.fill(mouth, PAL.glow);
  L.fill(P(hm).ellipse(0, 62, 16, 8), C('#ff9fb3'));
  // blush
  for (const s of [-1, 1]) L.fill(P(hm).ellipse(s * 80, 36, 18, 10), C('#ff8fa3', 0.75));
  // screen glare
  L.fill(P(hm).moveTo(-90, -50).quadTo(-60, -62, -20, -60).lineTo(-30, -48).quadTo(-64, -48, -86, -36), C('#ffffff', 0.16));

  // chef's toque, too big and slightly squashed, flopping to one side
  const tm = T(cx - 4, 455, -0.16);
  L.fill(P(tm).roundRect(-92, -30, 184, 52, 14), C('#efe8dc'));
  L.fill(P(tm).blob([[-96, -20], [-130, -70], [-110, -140], [-40, -170], [30, -176], [110, -150], [140, -90], [104, -24]]), C('#fffdf7'));
  L.stroke([[-50, -30], [-56, -110]].map(([x, y]) => applyM(tm, x, y)), 4, C('#e6dccb'));
  L.stroke([[20, -30], [24, -130]].map(([x, y]) => applyM(tm, x, y)), 4, C('#e6dccb'));

  // right arm: elbow out to the side, gripper under the loaf's tall end
  const sh: [number, number] = [cx + 96, 700];
  const el: [number, number] = [cx + 250, 700];
  L.stroke([sh, el, handR], 26, PAL.steelDark);
  L.stroke([sh, el, handR], 18, PAL.steel);
  L.fill(P().circle(el[0], el[1], 14), PAL.steelDark);

  // the loaf, flat bottom level on both grippers
  const loafRot = -0.02;
  drawLoaf(L, loafX, loafY, loafRot);
  drawLoafAura(L, loafX, loafY);
  // wobble marks: the top-heavy tall end teeters
  const wob = (ox: number, oy: number, dir: number) => {
    for (let k = 0; k < 2; k++) {
      const rr = 22 + k * 16, pts: [number, number][] = [];
      for (let a = -0.7; a <= 0.7; a += 0.1) pts.push([ox + dir * Math.cos(a) * rr, oy + Math.sin(a) * rr]);
      L.stroke(pts, (t) => 5 * Math.sin(Math.PI * t) + 1, C('#6e3510', 0.8));
    }
  };
  wob(loafX + 160, loafY - 110, 1);
  // its own toothpick flag, planted in the tall side: no doubt at all about this loaf
  drawFlag(L, applyM(T(loafX, loafY, loafRot), ...LOAF_PEAK), 'PERFECT!');
  // gripper fingers curled up over the loaf's bottom edge, one hand each end
  for (const hand of [handL, handR]) {
    L.fill(P().circle(hand[0], hand[1], 24), PAL.tealDark);
    L.fill(P().circle(hand[0] - 2, hand[1] - 3, 20), PAL.teal);
    for (const dx of [-16, 0, 16]) L.fill(P().roundRect(hand[0] + dx - 6, hand[1] - 34, 12, 24, 6), PAL.tealDark);
  }

  // flour dusting, painted on a soft layer so it reads as powder, not salt:
  // the head top, the screen cheek, shoulders, apron, feet, and on the loaf
  const fl = new Layer(SIZE, SIZE, 1);
  dust(fl, rnd, applyM(hm, -60, -98), 70, 14, 90);
  dust(fl, rnd, applyM(hm, 60, -100), 46, 12, 50);
  dust(fl, rnd, applyM(hm, -84, 4), 22, 26, 30);
  dust(fl, rnd, [cx - 84, 688], 30, 14, 40);
  dust(fl, rnd, [cx + 82, 686], 26, 12, 30);
  dust(fl, rnd, [cx - 30, 790], 40, 22, 40);
  dust(fl, rnd, [cx + 60, feet - 12], 44, 10, 40);
  dust(fl, rnd, [cx - 56, feet - 12], 44, 10, 40);
  dust(fl, rnd, [loafX + 50, loafY - 150], 44, 20, 34);
  dust(fl, rnd, [el[0], el[1] - 6], 22, 14, 26);
  dust(fl, rnd, [cx + 10, 686], 18, 10, 20);
  dust(fl, rnd, applyM(hm, 30, -52), 30, 9, 30);
  // a little cloud of flour still hanging in the air round its feet
  const puff = new Layer(SIZE, SIZE, 0.5);
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI, d = 60 + rnd() * 110;
    puff.fill(P().circle(cx - 20 + Math.cos(a) * d * 1.3, feet - 20 - Math.sin(a) * d * 0.35, 16 + rnd() * 20), C('#ffffff', 0.22));
  }
  puff.blur(9);
  L.draw(puff);
  // a powder coat settled on the top of the head: a ragged-edged cap of flour
  const coat: [number, number][] = [];
  for (let i = 0; i <= 26; i++) coat.push([-128 + i * (256 / 26), -78 + Math.sin(i * 1.7) * 6 + (rnd() - 0.5) * 8]);
  const cap = P(hm).moveTo(-136, -76).quadTo(-130, -108, -70, -106).lineTo(70, -106).quadTo(130, -108, 136, -76);
  for (const [x, y] of [...coat].reverse()) cap.lineTo(x, y);
  fl.fill(cap, C('#ffffff', 0.7));
  // floury finger-swipes across the face screen, where it wiped its "brow"
  for (let k = 0; k < 3; k++)
    fl.stroke([applyM(hm, -96, -26 + k * 12), applyM(hm, -46, -44 + k * 12), applyM(hm, 4, -52 + k * 12)], (t) => 7 * Math.sin(Math.PI * t) + 1, C('#ffffff', 0.42));
  // powder on the shoulders' top edges
  fl.stroke([[cx - 100, 684], [cx - 60, 664], [cx - 10, 658]], 9, C('#ffffff', 0.55));
  fl.stroke([[cx + 100, 684], [cx + 60, 664], [cx + 20, 658]], 9, C('#ffffff', 0.55));
  // a floury hand-print smudged on the hat
  const [hx, hy] = applyM(tm, 50, -90);
  fl.fill(P().ellipse(hx, hy, 15, 18, 0.2), C('#f3e6d0', 0.9));
  for (let k = 0; k < 4; k++) fl.fill(P(T(hx, hy, -0.7 + k * 0.45)).roundRect(-4, -38, 8, 22, 4), C('#f3e6d0', 0.9));
  fl.blur(1.4);
  L.draw(fl);
}

function drawFlag(L: Layer, base: [number, number], word: string) {
  const [bx, by] = base;
  const top: [number, number] = [bx - 12, by - 150];
  L.stroke([base, top], 5, C('#d9b27a'));
  L.stroke([[bx - 1, by], [top[0] - 1, top[1]]], 2, C('#fff0d0', 0.8));
  const h = 30, tw = textWidth(word, h);
  // the pennant flies to the left of the pick, a notched swallow-tail at its end
  const fw = tw + 44, fh = h + 26, fx = top[0] - 2 - fw, fy = top[1] - 2;
  const shape = (p: Path) => p.moveTo(fx + fw, fy).lineTo(fx, fy + 4).lineTo(fx + 12, fy + fh / 2 + 2).lineTo(fx, fy + fh).lineTo(fx + fw, fy + fh - 2);
  L.fill(shape(P(T(4, 5))), C('#3a1d08', 0.25));
  const flag = shape(P());
  L.fill(flag, C('#fffaf0'));
  L.stroke(flag.polys[0], 4, C('#d2453a'), 1, true);
  for (const line of textLines(word, fx + 26, fy + 13, h)) L.stroke(line, 5, C('#d2453a'));
}

function dust(L: Layer, rnd: () => number, at: [number, number], rx: number, ry: number, n: number) {
  L.fill(P().ellipse(at[0], at[1], rx * 0.8, ry * 0.7), C('#ffffff', 0.5));
  L.fill(P().ellipse(at[0], at[1], rx * 0.45, ry * 0.4), C('#ffffff', 0.4));
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd());
    L.fill(P().circle(at[0] + Math.cos(a) * rx * 1.1 * d, at[1] + Math.sin(a) * ry * 1.1 * d, 1 + rnd() * 2.4), C('#ffffff', 0.4 + rnd() * 0.4));
  }
}

function drawFootprints(L: Layer) {
  // tiny floury footprints from the spilled heap to where the robot stands
  const steps: [number, number][] = [[230, 925], [262, 905], [296, 928], [330, 906]];
  for (const [x, y] of steps) {
    L.fill(P().ellipse(x, y, 18, 8, -0.08), C('#fffaf0', 0.85));
    L.fill(P().ellipse(x, y, 11, 4, -0.08), C('#d9b98d', 0.5));
  }
  // an egg beside the robot's foot: it is barely taller than one
  L.fill(P().ellipse(566, 846, 27, 35), linear(540, 812, 590, 880, [[0, C('#fff3e2')], [1, C('#e2c39c')]]));
  L.fill(P().ellipse(556, 832, 8, 12, -0.3), C('#ffffff', 0.6));
}

// ---------------------------------------------------------------- light
function drawLight(L: Layer) {
  const glow = new Layer(SIZE, SIZE, 0.5);
  // warm window beam slanting down across the robot
  glow.fill(P().poly([[40, 40], [370, 40], [760, 960], [300, 960]]), C('#fff1c4', 0.16));
  glow.fill(P().circle(220, 180, 180), C('#fff3cf', 0.3));
  glow.fill(P().circle(800, 360, 220), C('#ff9a3c', 0.14));
  glow.blur(40);
  L.draw(glow, 1, 'screen');
}

function drawShadows(L: Layer) {
  const sh = new Layer(SIZE, SIZE, 0.5);
  sh.fill(P().ellipse(430, 885, 170, 26), C('#3a1d08', 0.55));
  sh.fill(P().ellipse(800, 930, 230, 30), C('#3a1d08', 0.35));
  sh.fill(P().ellipse(190, 935, 200, 26), C('#3a1d08', 0.35));
  sh.blur(12);
  L.draw(sh);
}

function drawVignette(L: Layer) {
  L.grade((r, g, b, x, y) => {
    const d = Math.hypot((x - 500) / 620, (y - 520) / 620);
    const v = 1 - smooth(0.55, 1.15, d) * 0.45;
    return [r * v * 1.02, g * v, b * v * 0.95];
  });
}

// ---------------------------------------------------------------- compose
function render(): Buffer {
  const L = new Layer(SIZE, SIZE, SS, C('#f6d7a7'));
  const rnd = rng(20261217);
  drawWall(L);
  drawWindow(L);
  drawShelf(L);
  drawOven(L);
  drawCounter(L);
  L.blur(3.2); // depth of field: the room falls softly out of focus
  drawLight(L); // window light falls on the room, behind the characters
  drawFlourBag(L, rnd);
  drawShadows(L);
  drawFootprints(L);
  drawEggAndPin(L);
  drawRobot(L, rnd);
  drawRecipeBook(L, rnd);
  drawVignette(L);
  return encodePNG(L.toRGB8(), SIZE, SIZE);
}

const t0 = Date.now();
const png = render();
if (png.length > MAX_BYTES) throw new Error(`entry.png is ${png.length} bytes, over the 1 MiB cap`);
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(`${OUT_DIR}/entry.png`, png);
console.log(`wrote ${OUT_DIR}/entry.png: ${png.length} bytes in ${Date.now() - t0} ms`);
