// raster.ts — a small supersampled vector rasterizer for Node, no dependencies.
// Shapes are flattened to polygons, filled scanline by scanline with the nonzero
// rule into a premultiplied RGBA float buffer at SS x SS samples per pixel, then
// box-downsampled to 8-bit RGB. Soft effects (shadows, glows, depth of field)
// use blurred layers that can live at a lower resolution than the main canvas.

export type RGB = [number, number, number];
export type RGBA = [number, number, number, number];
/** A paint is a flat colour, or a function of the pixel position (1x units). */
export type Paint = RGB | RGBA | ((x: number, y: number) => RGBA);
type Pt = [number, number];

export function hex(h: string, a = 1): RGBA {
  const n = parseInt(h.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, a];
}
export function mix(a: RGBA, b: RGBA, t: number): RGBA {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
}
export const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

function sampleStops(stops: [number, RGBA][], t: number): RGBA {
  if (t <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0]) {
      const [t0, c0] = stops[i - 1];
      const [t1, c1] = stops[i];
      return mix(c0, c1, (t - t0) / (t1 - t0 || 1));
    }
  }
  return stops[stops.length - 1][1];
}
export function linear(x0: number, y0: number, x1: number, y1: number, stops: [number, RGBA][]): Paint {
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1;
  return (x, y) => sampleStops(stops, ((x - x0) * dx + (y - y0) * dy) / l2);
}
export function radial(cx: number, cy: number, rx: number, ry: number, stops: [number, RGBA][]): Paint {
  return (x, y) => sampleStops(stops, Math.hypot((x - cx) / rx, (y - cy) / ry));
}

// ---- value noise, for crust, wood grain and tile wear ----
function hash2(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
export function noise(x: number, y: number, seed = 1): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x: number, y: number, seed = 1, oct = 4): number {
  let s = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    s += amp * noise(x * f, y * f, seed + i * 17);
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return s / norm;
}
/** Deterministic PRNG (mulberry32) so every run writes the same bytes. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- path building with an affine transform stack ----
type M = [number, number, number, number, number, number]; // a b c d e f

export class Path {
  polys: Pt[][] = [];
  private cur: Pt[] | null = null;
  private m: M;
  constructor(m: M = [1, 0, 0, 1, 0, 0]) {
    this.m = m;
  }
  private tp(x: number, y: number): Pt {
    const m = this.m;
    return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  }
  private last: Pt = [0, 0];
  moveTo(x: number, y: number) {
    this.cur = [this.tp(x, y)];
    this.polys.push(this.cur);
    this.last = [x, y];
    return this;
  }
  lineTo(x: number, y: number) {
    if (!this.cur) return this.moveTo(x, y);
    this.cur.push(this.tp(x, y));
    this.last = [x, y];
    return this;
  }
  quadTo(cx: number, cy: number, x: number, y: number) {
    const [x0, y0] = this.last;
    const n = 14;
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      this.lineTo(u * u * x0 + 2 * u * t * cx + t * t * x, u * u * y0 + 2 * u * t * cy + t * t * y);
    }
    return this;
  }
  cubicTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number) {
    const [x0, y0] = this.last;
    const n = 22;
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
      this.lineTo(a * x0 + b * c1x + c * c2x + d * x, a * y0 + b * c1y + c * c2y + d * y);
    }
    return this;
  }
  /** A smooth closed curve through the points (Catmull-Rom). */
  blob(pts: Pt[], tension = 1) {
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      if (i === 0) this.moveTo(p1[0], p1[1]);
      const k = tension / 6;
      this.cubicTo(p1[0] + (p2[0] - p0[0]) * k, p1[1] + (p2[1] - p0[1]) * k,
        p2[0] - (p3[0] - p1[0]) * k, p2[1] - (p3[1] - p1[1]) * k, p2[0], p2[1]);
    }
    return this;
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, rot = 0, a0 = 0, a1 = Math.PI * 2, segs = 0) {
    const n = segs || Math.max(16, Math.ceil((Math.max(rx, ry) * Math.abs(a1 - a0)) / 3));
    const cr = Math.cos(rot), sr = Math.sin(rot);
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      const ex = Math.cos(a) * rx, ey = Math.sin(a) * ry;
      const x = cx + ex * cr - ey * sr, y = cy + ex * sr + ey * cr;
      if (i === 0 && Math.abs(a1 - a0) >= Math.PI * 2 - 1e-9) this.moveTo(x, y);
      else if (i === 0 && !this.cur) this.moveTo(x, y);
      else this.lineTo(x, y);
    }
    return this;
  }
  circle(cx: number, cy: number, r: number) {
    this.cur = null;
    return this.ellipse(cx, cy, r, r);
  }
  rect(x: number, y: number, w: number, h: number) {
    return this.moveTo(x, y).lineTo(x + w, y).lineTo(x + w, y + h).lineTo(x, y + h);
  }
  roundRect(x: number, y: number, w: number, h: number, r: number) {
    r = Math.min(r, w / 2, h / 2);
    this.cur = null;
    this.moveTo(x + r, y);
    this.lineTo(x + w - r, y);
    this.ellipse(x + w - r, y + r, r, r, 0, -Math.PI / 2, 0);
    this.lineTo(x + w, y + h - r);
    this.ellipse(x + w - r, y + h - r, r, r, 0, 0, Math.PI / 2);
    this.lineTo(x + r, y + h);
    this.ellipse(x + r, y + h - r, r, r, 0, Math.PI / 2, Math.PI);
    this.lineTo(x, y + r);
    this.ellipse(x + r, y + r, r, r, 0, Math.PI, Math.PI * 1.5);
    return this;
  }
  poly(pts: Pt[]) {
    this.cur = null;
    pts.forEach((p, i) => (i ? this.lineTo(p[0], p[1]) : this.moveTo(p[0], p[1])));
    return this;
  }
  close() {
    this.cur = null;
    return this;
  }
}

function signedArea(p: Pt[]) {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] - p[i][0]) * (p[j][1] + p[i][1]);
  return a;
}
const oriented = (p: Pt[]) => (signedArea(p) < 0 ? p.slice().reverse() : p);

// ---- the raster layer ----
export class Layer {
  /** premultiplied RGBA, (w*s) x (h*s) samples */
  buf: Float32Array;
  W: number;
  H: number;
  w: number;
  h: number;
  s: number;
  /** dirty box in sample coords [x0, y0, x1, y1]: composites only visit this */
  bb: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  constructor(w: number, h: number, s: number, bg?: RGBA) {
    this.w = w;
    this.h = h;
    this.s = s;
    this.W = Math.round(w * s);
    this.H = Math.round(h * s);
    this.buf = new Float32Array(this.W * this.H * 4);
    if (bg) {
      const n = this.W * this.H * 4, b = this.buf;
      const r = bg[0] * bg[3], g = bg[1] * bg[3], bl = bg[2] * bg[3], a = bg[3];
      for (let i = 0; i < n; i += 4) { b[i] = r; b[i + 1] = g; b[i + 2] = bl; b[i + 3] = a; }
      this.bb = [0, 0, this.W, this.H];
    }
  }

  /** Fill polygons (already in 1x units) with the nonzero rule. */
  fillPolys(polys: Pt[][], paint: Paint, opacity = 1) {
    const s = this.s;
    const edges: number[] = []; // x0,y0,x1,y1,dir
    let ymin = Infinity, ymax = -Infinity;
    for (const p of polys) {
      if (p.length < 3) continue;
      for (let i = 0; i < p.length; i++) {
        const a = p[i], b = p[(i + 1) % p.length];
        const ax = a[0] * s, ay = a[1] * s, bx = b[0] * s, by = b[1] * s;
        if (ay === by) continue;
        if (ay < by) edges.push(ax, ay, bx, by, 1);
        else edges.push(bx, by, ax, ay, -1);
        ymin = Math.min(ymin, ay, by);
        ymax = Math.max(ymax, ay, by);
        const bb = this.bb;
        bb[0] = Math.min(bb[0], ax, bx); bb[2] = Math.max(bb[2], ax, bx);
      }
    }
    if (!edges.length) return;
    this.bb[1] = Math.min(this.bb[1], ymin);
    this.bb[3] = Math.max(this.bb[3], ymax);
    const y0 = Math.max(0, Math.ceil(ymin - 0.5)), y1 = Math.min(this.H - 1, Math.ceil(ymax - 0.5) - 1);
    const ne = edges.length / 5;
    const xs: number[] = [], ds: number[] = [];
    const fn = typeof paint === 'function' ? paint : null;
    const flat = fn ? null : (paint as number[]);
    const fa = flat ? (flat.length > 3 ? flat[3] : 1) * opacity : 0;
    for (let y = y0; y <= y1; y++) {
      const sy = y + 0.5;
      xs.length = 0;
      ds.length = 0;
      for (let e = 0; e < ne; e++) {
        const k = e * 5;
        const ey0 = edges[k + 1], ey1 = edges[k + 3];
        if (sy < ey0 || sy >= ey1) continue;
        const t = (sy - ey0) / (ey1 - ey0);
        xs.push(edges[k] + (edges[k + 2] - edges[k]) * t);
        ds.push(edges[k + 4]);
      }
      if (xs.length < 2) continue;
      const idx = xs.map((_, i) => i).sort((a, b) => xs[a] - xs[b]);
      let wind = 0;
      for (let q = 0; q < idx.length - 1; q++) {
        wind += ds[idx[q]];
        if (wind === 0) continue;
        const xa = Math.max(0, Math.ceil(xs[idx[q]] - 0.5));
        const xb = Math.min(this.W - 1, Math.ceil(xs[idx[q + 1]] - 0.5) - 1);
        let o = (y * this.W + xa) * 4;
        const buf = this.buf;
        for (let x = xa; x <= xb; x++, o += 4) {
          let r: number, g: number, b: number, a: number;
          if (fn) {
            const c = fn((x + 0.5) / s, sy / s);
            a = (c.length > 3 ? c[3] : 1) * opacity;
            r = c[0]; g = c[1]; b = c[2];
          } else {
            r = flat![0]; g = flat![1]; b = flat![2]; a = fa;
          }
          if (a <= 0) continue;
          if (a > 1) a = 1;
          const ia = 1 - a;
          buf[o] = r * a + buf[o] * ia;
          buf[o + 1] = g * a + buf[o + 1] * ia;
          buf[o + 2] = b * a + buf[o + 2] * ia;
          buf[o + 3] = a + buf[o + 3] * ia;
        }
      }
    }
  }

  fill(path: Path, paint: Paint, opacity = 1) {
    this.fillPolys(path.polys, paint, opacity);
  }

  /** Stroke an open polyline (or closed when `closed`), round joins and caps.
   * width may be a number or a function of the position along the line (0..1). */
  stroke(pts: Pt[], width: number | ((t: number) => number), paint: Paint, opacity = 1, closed = false) {
    if (closed) pts = [...pts, pts[0]];
    const wf = typeof width === 'number' ? () => width : width;
    const n = pts.length;
    const polys: Pt[][] = [];
    for (let i = 0; i < n; i++) {
      const r = wf(i / Math.max(1, n - 1)) / 2;
      if (r <= 0.05) continue;
      const c: Pt[] = [];
      const segs = Math.max(8, Math.ceil(r * 1.5));
      for (let k = 0; k < segs; k++) {
        const a = (k / segs) * Math.PI * 2;
        c.push([pts[i][0] + Math.cos(a) * r, pts[i][1] + Math.sin(a) * r]);
      }
      polys.push(oriented(c));
      if (i < n - 1) {
        const r2 = wf((i + 1) / Math.max(1, n - 1)) / 2;
        const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
        const l = Math.hypot(bx - ax, by - ay) || 1;
        const nx = -(by - ay) / l, ny = (bx - ax) / l;
        polys.push(oriented([[ax + nx * r, ay + ny * r], [bx + nx * r2, by + ny * r2], [bx - nx * r2, by - ny * r2], [ax - nx * r, ay - ny * r]]));
      }
    }
    this.fillPolys(polys, paint, opacity);
  }

  /** Separable box blur, three passes ≈ gaussian; radius in 1x units. */
  blur(radius: number) {
    const r = Math.max(1, Math.round(radius * this.s / 1.7));
    const { W, H, buf } = this;
    const bb = this.bb;
    bb[0] -= 3 * r; bb[1] -= 3 * r; bb[2] += 3 * r; bb[3] += 3 * r;
    if (!(bb[2] >= bb[0])) return;
    const x0 = Math.max(0, Math.floor(bb[0])), x1 = Math.min(W - 1, Math.ceil(bb[2]));
    const y0 = Math.max(0, Math.floor(bb[1])), y1 = Math.min(H - 1, Math.ceil(bb[3]));
    const tmp = new Float32Array(Math.max(W, H) * 4);
    for (let pass = 0; pass < 3; pass++) {
      for (let y = y0; y <= y1; y++) this.boxLine(buf, tmp, (y * W + x0) * 4, 4, x1 - x0 + 1, r);
      for (let x = x0; x <= x1; x++) this.boxLine(buf, tmp, (y0 * W + x) * 4, W * 4, y1 - y0 + 1, r);
    }
  }
  private boxLine(buf: Float32Array, tmp: Float32Array, start: number, stride: number, n: number, r: number) {
    // copy the line out (edge-clamped reads come from the copy), then a running sum
    const last = n - 1;
    for (let i = 0, o = start; i < n; i++, o += stride) {
      tmp[i * 4] = buf[o]; tmp[i * 4 + 1] = buf[o + 1]; tmp[i * 4 + 2] = buf[o + 2]; tmp[i * 4 + 3] = buf[o + 3];
    }
    let a0 = 0, a1 = 0, a2 = 0, a3 = 0;
    for (let i = -r; i <= r; i++) {
      const q = (i < 0 ? 0 : i > last ? last : i) * 4;
      a0 += tmp[q]; a1 += tmp[q + 1]; a2 += tmp[q + 2]; a3 += tmp[q + 3];
    }
    const inv = 1 / (2 * r + 1);
    for (let i = 0, o = start; i < n; i++, o += stride) {
      buf[o] = a0 * inv; buf[o + 1] = a1 * inv; buf[o + 2] = a2 * inv; buf[o + 3] = a3 * inv;
      const ia = i + r + 1, ib = i - r;
      const qa = (ia > last ? last : ia) * 4, qb = (ib < 0 ? 0 : ib) * 4;
      a0 += tmp[qa] - tmp[qb]; a1 += tmp[qa + 1] - tmp[qb + 1]; a2 += tmp[qa + 2] - tmp[qb + 2]; a3 += tmp[qa + 3] - tmp[qb + 3];
    }
  }

  /** Composite another layer over this one (bilinear when scales differ). */
  draw(src: Layer, opacity = 1, mode: 'over' | 'add' | 'multiply' | 'screen' = 'over') {
    const { W, H, buf } = this;
    const k = src.s / this.s;
    const sb = src.buf;
    const yA = Math.max(0, Math.floor(src.bb[1] / k) - 2), yB = Math.min(H - 1, Math.ceil(src.bb[3] / k) + 2);
    const xA = Math.max(0, Math.floor(src.bb[0] / k) - 2), xB = Math.min(W - 1, Math.ceil(src.bb[2] / k) + 2);
    for (let y = yA; y <= yB; y++) {
      const fy = Math.min(src.H - 1.001, Math.max(0, (y + 0.5) * k - 0.5));
      const y0 = Math.floor(fy), ty = fy - y0;
      for (let x = xA; x <= xB; x++) {
        let r: number, g: number, b: number, a: number;
        if (k === 1) {
          const o = (y * W + x) * 4;
          r = sb[o]; g = sb[o + 1]; b = sb[o + 2]; a = sb[o + 3];
        } else {
          const fx = Math.min(src.W - 1.001, Math.max(0, (x + 0.5) * k - 0.5));
          const x0 = Math.floor(fx), tx = fx - x0;
          const o00 = (y0 * src.W + x0) * 4, o10 = o00 + 4, o01 = o00 + src.W * 4, o11 = o01 + 4;
          const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
          r = sb[o00] * w00 + sb[o10] * w10 + sb[o01] * w01 + sb[o11] * w11;
          g = sb[o00 + 1] * w00 + sb[o10 + 1] * w10 + sb[o01 + 1] * w01 + sb[o11 + 1] * w11;
          b = sb[o00 + 2] * w00 + sb[o10 + 2] * w10 + sb[o01 + 2] * w01 + sb[o11 + 2] * w11;
          a = sb[o00 + 3] * w00 + sb[o10 + 3] * w10 + sb[o01 + 3] * w01 + sb[o11 + 3] * w11;
        }
        if (a <= 1e-5) continue;
        r *= opacity; g *= opacity; b *= opacity; a *= opacity;
        const o = (y * W + x) * 4;
        if (mode === 'over') {
          const ia = 1 - a;
          buf[o] = r + buf[o] * ia; buf[o + 1] = g + buf[o + 1] * ia; buf[o + 2] = b + buf[o + 2] * ia;
          buf[o + 3] = a + buf[o + 3] * ia;
        } else if (mode === 'add') {
          buf[o] += r; buf[o + 1] += g; buf[o + 2] += b;
        } else if (mode === 'screen') {
          buf[o] = buf[o] + r - buf[o] * r; buf[o + 1] = buf[o + 1] + g - buf[o + 1] * g; buf[o + 2] = buf[o + 2] + b - buf[o + 2] * b;
        } else {
          // multiply by the (unpremultiplied) source colour, weighted by its alpha
          const ur = r / a, ug = g / a, ub = b / a;
          buf[o] *= 1 - a + a * ur; buf[o + 1] *= 1 - a + a * ug; buf[o + 2] *= 1 - a + a * ub;
        }
      }
    }
  }

  /** Apply f to every sample colour (premultiplied colour, 1x position). */
  grade(f: (r: number, g: number, b: number, x: number, y: number) => RGB) {
    const { W, H, buf, s } = this;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const o = (y * W + x) * 4;
        const c = f(buf[o], buf[o + 1], buf[o + 2], (x + 0.5) / s, (y + 0.5) / s);
        buf[o] = c[0]; buf[o + 1] = c[1]; buf[o + 2] = c[2];
      }
  }

  /** Box-downsample to 8-bit RGB at 1x. */
  toRGB8(): Uint8Array {
    const s = Math.round(this.s), w = this.w, h = this.h;
    const out = new Uint8Array(w * h * 3);
    const inv = 1 / (s * s);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let r = 0, g = 0, b = 0;
        for (let j = 0; j < s; j++)
          for (let i = 0; i < s; i++) {
            const o = ((y * s + j) * this.W + x * s + i) * 4;
            r += this.buf[o]; g += this.buf[o + 1]; b += this.buf[o + 2];
          }
        const q = (y * w + x) * 3;
        // ordered dither by a tiny hash keeps gradients free of banding
        const d = (hash2(x, y, 7) - 0.5) / 255;
        out[q] = Math.round(clamp(Math.pow(clamp(r * inv), 1) + d) * 255);
        out[q + 1] = Math.round(clamp(g * inv + d) * 255);
        out[q + 2] = Math.round(clamp(b * inv + d) * 255);
      }
    return out;
  }
}
