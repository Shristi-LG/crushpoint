import type { Layout, Params, Wall } from './types.ts';
import { Field, closestOnWall } from './field.ts';
import { rng, normal } from './rng.ts';
import { crosses, inStall, solid } from './stalls.ts';

const REROUTE = 2; // seconds between people reconsidering their route
const CELL = 1.0; // neighbour cell size, m. Interactions reach no further than this.

function separated(walls: Wall[], ax: number, ay: number, bx: number, by: number): boolean {
  for (let i = 0; i < walls.length; i++) if (crosses(walls[i], ax, ay, bx, by)) return true;
  return false;
}

export class Sim {
  lay: Layout; p: Params; field: Field; dt: number;
  /** true: people avoid slow, packed routes. false: everyone takes the shortest way, however full it is. */
  adapt: boolean; private nextRoute = REROUTE; private px: Float64Array; private py: Float64Array; private cost: Float32Array | null = null;
  time = 0; n = 0; requested = 0;
  x: Float64Array; y: Float64Array; ex: Float64Array; ey: Float64Array; v: Float64Array; alive: Uint8Array;
  exited = 0; stranded = 0;
  /** open gates with a speed: who has been let through, and how much of the next place is free */
  private slow: { wall: Wall; ready: number; passed: Uint8Array }[];
  private vf: Float64Array; private nxp: Float64Array; private nyp: Float64Array;
  private gx: number; private gy: number; private start: Int32Array; private who: Int32Array; private cx: Float64Array; private cy: Float64Array; private at: Int32Array; private near: Wall[][];
  private nb = new Int32Array(512); private ns = new Float64Array(512);
  private tmp = new Float64Array(2); private rand: () => number;

  constructor(lay: Layout, p: Params, seed = 1, opt: { h?: number; dt?: number; adapt?: boolean } = {}) {
    this.lay = lay; this.p = p; this.dt = opt.dt ?? 0.05; this.adapt = opt.adapt ?? true;
    this.field = new Field(lay, opt.h ?? 0.2, p.wallGap);
    this.gx = Math.ceil(lay.width / CELL) + 1; this.gy = Math.ceil(lay.height / CELL) + 1;
    this.near = Array.from({ length: this.gx * this.gy }, () => []);
    for (const w of solid(lay)) for (let j = 0; j < this.gy; j++) for (let i = 0; i < this.gx; i++) {
      const cx = (i + 0.5) * CELL, cy = (j + 0.5) * CELL, [px, py] = closestOnWall(w, cx, cy);
      if (Math.hypot(cx - px, cy - py) < CELL * 1.8) this.near[j * this.gx + i].push(w);
    }
    const cap = this.requested = lay.spawns.reduce((s, q) => s + q.count, 0);
    const f = () => new Float64Array(cap);
    this.x = f(); this.y = f(); this.ex = f(); this.ey = f(); this.v = f(); this.vf = f(); this.nxp = f(); this.nyp = f();
    this.alive = new Uint8Array(cap); this.who = new Int32Array(cap); this.at = new Int32Array(cap); this.cx = f(); this.cy = f(); this.start = new Int32Array(this.gx * this.gy + 1);
    this.rand = rng(seed);
    this.slow = lay.walls.filter(w => w.open && w.perMinute).map(wall => ({ wall, ready: 1, passed: new Uint8Array(cap) }));
    this.place();
    this.px = this.x.slice(); this.py = this.y.slice();
  }

  /** Jittered hexagonal placement: even spacing without a visible lattice. */
  private place() {
    const { lay, p, rand } = this;
    for (const s of lay.spawns) {
      const a = Math.sqrt(s.w * s.h / Math.max(1, s.count) / 0.866), spots: [number, number][] = [];
      for (let g = a; spots.length < s.count && g > 0.2; g *= 0.97) {
        spots.length = 0;
        for (let r = 0, y = s.y + g / 4; y < s.y + s.h; y += g * 0.866, r++)
          for (let x = s.x + (r & 1 ? g * 0.75 : g / 4); x < s.x + s.w; x += g) {
            const j = 0.12 * g, X = x + (rand() * 2 - 1) * j, Y = y + (rand() * 2 - 1) * j;
            if (!inStall(lay, X, Y) && this.wallsAt(X, Y).every(w => { const [a, b] = closestOnWall(w, X, Y); return Math.hypot(X - a, Y - b) >= p.wallGap; })) spots.push([X, Y]);
          }
      }
      for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
      for (const [X, Y] of spots.slice(0, s.count)) {
        const i = this.n++;
        this.x[i] = X; this.y[i] = Y; this.alive[i] = 1;
        this.vf[i] = Math.max(0.5, p.v0 + p.v0sd * normal(rand));
        if (!this.field.sample(X, Y, this.tmp)) this.stranded++;
        this.ex[i] = this.tmp[0]; this.ey[i] = this.tmp[1];
      }
    }
  }
  private cell(x: number, y: number) {
    const i = Math.max(0, Math.min(this.gx - 1, Math.floor(x / CELL))), j = Math.max(0, Math.min(this.gy - 1, Math.floor(y / CELL)));
    return j * this.gx + i;
  }
  private wallsAt(x: number, y: number) { return this.near[this.cell(x, y)]; }

  /** Travel cost from how far people nearby really got in the last REROUTE seconds. Jostling in a stuck queue counts as no progress. */
  private reroute() {
    const G = 0.5, { p, field: f } = this, nx = Math.ceil(this.lay.width / G), ny = Math.ceil(this.lay.height / G), c = new Float32Array(nx * ny), sv = new Float32Array(nx * ny);
    for (let i = 0; i < this.n; i++) if (this.alive[i]) { const k = Math.max(0, Math.min(ny - 1, Math.floor(this.y[i] / G))) * nx + Math.max(0, Math.min(nx - 1, Math.floor(this.x[i] / G))); c[k]++; sv[k] += Math.hypot(this.x[i] - this.px[i], this.y[i] - this.py[i]) / REROUTE; this.px[i] = this.x[i]; this.py[i] = this.y[i]; }
    const slow = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      let s = 0, v = 0;
      for (let b = Math.max(0, j - 1); b <= Math.min(ny - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(nx - 1, i + 1); a++) { s += c[b * nx + a]; v += sv[b * nx + a]; }
      // Counting one free walker in keeps a single person pausing from looking like a queue.
      slow[j * nx + i] = p.v0 / Math.max(0.05, Math.min(p.v0, (v + p.v0) / (s + 1)));
    }
    const cost = this.cost ??= new Float32Array(f.nx * f.ny);
    for (let j = 0; j < f.ny; j++) for (let i = 0; i < f.nx; i++) cost[j * f.nx + i] = slow[Math.min(ny - 1, Math.floor((j + 0.5) * f.h / G)) * nx + Math.min(nx - 1, Math.floor((i + 0.5) * f.h / G))];
    f.solve(cost);
  }

  /** Whether a slow gate makes this person wait. Each person is counted once, however often they step back and forth. */
  private held(i: number): boolean {
    for (const g of this.slow) if (!g.passed[i] && crosses(g.wall, this.x[i], this.y[i], this.nxp[i], this.nyp[i])) {
      if (g.ready < 1) return true;
      g.ready--; g.passed[i] = 1;
    }
    return false;
  }

  step() {
    if (this.adapt && this.time >= this.nextRoute) { this.reroute(); this.nextRoute += REROUTE; }
    const { p, n, x, y, ex, ey, v, alive, start, who, cx, cy, gx, gy, dt, tmp, nb, ns } = this;
    const reach = p.l + 7 * p.D;
    // Group people by cell in one block of memory, so reading neighbours is fast.
    start.fill(0);
    for (let i = 0; i < n; i++) if (alive[i]) start[this.at[i] = this.cell(x[i], y[i])]++;
    for (let c = 1; c < start.length; c++) start[c] += start[c - 1];
    for (let i = 0; i < n; i++) if (alive[i]) { const q = --start[this.at[i]]; who[q] = i; cx[q] = x[i]; cy[q] = y[i]; }
    const turn = 1 - Math.exp(-dt / p.tau);
    for (let i = 0; i < n; i++) {
      if (!alive[i]) continue;
      const xi = x[i], yi = y[i], c = this.cell(xi, yi), ci = c % gx, cj = (c - ci) / gx, walls = this.near[c];
      this.field.sample(xi, yi, tmp);
      let dx = tmp[0], dy = tmp[1];
      const j0 = Math.max(0, cj - 1), j1 = Math.min(gy - 1, cj + 1), i0 = Math.max(0, ci - 1), i1 = Math.min(gx - 1, ci + 1);
      let m2 = 0; // neighbours in reach, gathered once and reused for both passes
      for (let b = j0; b <= j1; b++) for (let a = i0; a <= i1; a++) for (let q = start[b * gx + a], to = start[b * gx + a + 1]; q < to; q++) {
        const rx = xi - cx[q], ry = yi - cy[q], s2 = rx * rx + ry * ry;
        if (s2 > CELL * CELL || s2 < 1e-12 || m2 === 512) continue;
        const k = who[q];
        const s = Math.sqrt(s2);
        nb[m2] = k; ns[m2++] = s;
        if (s > reach || (walls.length && separated(walls, xi, yi, x[k], y[k]))) continue;
        const f = p.a * Math.exp((p.l - s) / p.D) / s;
        dx += f * rx; dy += f * ry;
      }
      for (const w of walls) {
        const [px, py] = closestOnWall(w, xi, yi), rx = xi - px, ry = yi - py, s = Math.hypot(rx, ry) || 1e-9;
        const f = p.a * Math.exp((p.wallGap - s) / 0.05) / s;
        dx += f * rx; dy += f * ry;
      }
      let m = Math.hypot(dx, dy) || 1;
      let nx = ex[i] + (dx / m - ex[i]) * turn, ny = ey[i] + (dy / m - ey[i]) * turn;
      m = Math.hypot(nx, ny);
      if (m < 1e-6) { nx = dx; ny = dy; m = Math.hypot(dx, dy) || 1; }
      nx /= m; ny /= m;
      // Free space ahead, inside a strip one body wide.
      let gap = Infinity;
      for (let q = 0; q < m2; q++) {
        const k = nb[q], s = ns[q];
        if (s >= gap) continue;
        const rx = x[k] - xi, ry = y[k] - yi;
        if (rx * nx + ry * ny <= 0 || Math.abs(rx * ny - ry * nx) > p.l) continue;
        if (walls.length && separated(walls, xi, yi, x[k], y[k])) continue;
        gap = s;
      }
      const sp = Math.max(0, Math.min(this.vf[i], (gap - p.l) / p.T));
      ex[i] = nx; ey[i] = ny; v[i] = sp;
      let X = xi + nx * sp * dt, Y = yi + ny * sp * dt;
      for (const w of walls) {
        const [px, py] = closestOnWall(w, X, Y), rx = X - px, ry = Y - py, s = Math.hypot(rx, ry);
        if (s < p.wallGap && s > 1e-9) { X = px + rx / s * p.wallGap; Y = py + ry / s * p.wallGap; }
      }
      // The edge of the map holds people in like a fence: off the map there are no routes, so nobody would find the way back.
      X = Math.max(p.wallGap, Math.min(this.lay.width - p.wallGap, X)); Y = Math.max(p.wallGap, Math.min(this.lay.height - p.wallGap, Y));
      if (separated(walls, xi, yi, X, Y)) { X = xi; Y = yi; }
      this.nxp[i] = X; this.nyp[i] = Y;
    }
    this.time += dt;
    // At most one free place is kept, so a quiet minute does not let a crowd rush through afterwards.
    for (const g of this.slow) { const more = g.wall.perMinute! * dt / 60; g.ready = Math.min(Math.max(1, more), g.ready + more); }
    for (let i = 0; i < n; i++) {
      if (!alive[i]) continue;
      if (this.slow.length && this.held(i)) { v[i] = 0; continue; }
      x[i] = this.nxp[i]; y[i] = this.nyp[i];
      for (const e of this.lay.exits) if (x[i] >= e.x && x[i] <= e.x + e.w && y[i] >= e.y && y[i] <= e.y + e.h) { alive[i] = 0; this.exited++; break; }
    }
  }
}
