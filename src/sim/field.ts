import type { Layout, Wall } from './types.ts';
import { solid } from './stalls.ts';

export function closestOnWall(w: Wall, x: number, y: number): [number, number] {
  const dx = w.x2 - w.x1, dy = w.y2 - w.y1, L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((x - w.x1) * dx + (y - w.y1) * dy) / L)) : 0;
  return [w.x1 + t * dx, w.y1 + t * dy];
}

/** Walking distance to the nearest exit (eikonal equation, fast sweeping) and its downhill direction. */
export class Field {
  nx: number; ny: number; h: number;
  dist: Float64Array; dx: Float32Array; dy: Float32Array; blocked: Uint8Array;
  private fixed: Uint8Array;

  constructor(lay: Layout, h: number, clearance: number) {
    this.h = h;
    const nx = this.nx = Math.ceil(lay.width / h), ny = this.ny = Math.ceil(lay.height / h);
    const n = nx * ny;
    this.dist = new Float64Array(n);
    const blocked = this.blocked = new Uint8Array(n);
    this.dx = new Float32Array(n); this.dy = new Float32Array(n);
    // Clearance must cover half a cell diagonal, or thin walls would leak.
    const c = Math.max(clearance, h * 0.71);
    for (const w of solid(lay)) {
      const i0 = Math.max(0, Math.floor((Math.min(w.x1, w.x2) - c) / h)), i1 = Math.min(nx - 1, Math.floor((Math.max(w.x1, w.x2) + c) / h));
      const j0 = Math.max(0, Math.floor((Math.min(w.y1, w.y2) - c) / h)), j1 = Math.min(ny - 1, Math.floor((Math.max(w.y1, w.y2) + c) / h));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5) * h, y = (j + 0.5) * h, [px, py] = closestOnWall(w, x, y);
        if (Math.hypot(x - px, y - py) < c) blocked[j * nx + i] = 1;
      }
    }
    const fixed = this.fixed = new Uint8Array(n);
    for (const e of lay.exits)
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const x = (i + 0.5) * h, y = (j + 0.5) * h, k = j * nx + i;
        if (!blocked[k] && x >= e.x && x <= e.x + e.w && y >= e.y && y <= e.y + e.h) fixed[k] = 1;
      }
    this.solve();
  }

  /** Recomputes routes. cost = how many times longer each cell takes than walking freely (1 = empty). */
  solve(cost?: Float32Array) {
    const { nx, ny, blocked, fixed, dist: d } = this;
    for (let k = 0; k < d.length; k++) d[k] = fixed[k] ? 0 : Infinity;
    // A row is skipped while it is settled: its last pass changed nothing and neither neighbour has changed since.
    const touched = new Int32Array(ny + 2).fill(1), settled = new Int32Array(ny); let tick = 1;
    for (let iter = 0, changed = true; changed && iter < 200; iter++) {
      changed = false;
      for (let s = 0; s < 4; s++) {
        const fx = s & 1, fy = s & 2;
        for (let jj = 0; jj < ny; jj++) {
          const j = fy ? ny - 1 - jj : jj;
          if (settled[j] >= touched[j] && settled[j] >= touched[j + 1] && settled[j] >= touched[j + 2]) continue;
          let moved = false; tick++;
          for (let ii = 0; ii < nx; ii++) {
            const i = fx ? nx - 1 - ii : ii, k = j * nx + i;
            if (blocked[k] || fixed[k]) continue;
            const A = Math.min(i > 0 ? d[k - 1] : Infinity, i < nx - 1 ? d[k + 1] : Infinity);
            const B = Math.min(j > 0 ? d[k - nx] : Infinity, j < ny - 1 ? d[k + nx] : Infinity);
            const m = Math.min(A, B);
            if (m === Infinity) continue;
            const h = cost ? this.h * cost[k] : this.h;
            const v = Math.abs(A - B) >= h ? m + h : (A + B + Math.sqrt(2 * h * h - (A - B) ** 2)) / 2;
            if (v < d[k] - 1e-6) { d[k] = v; moved = true; }
          }
          if (moved) { touched[j + 1] = tick; changed = true; } else settled[j] = tick;
        }
      }
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (d[k] === Infinity) { this.dx[k] = this.dy[k] = 0; continue; }
      // Upwind gradient: never looks across a wall.
      const L = i > 0 ? d[k - 1] : Infinity, R = i < nx - 1 ? d[k + 1] : Infinity;
      const U = j > 0 ? d[k - nx] : Infinity, V = j < ny - 1 ? d[k + nx] : Infinity;
      let gx = Math.min(L, R) < d[k] ? (L < R ? -(d[k] - L) : d[k] - R) : 0;
      let gy = Math.min(U, V) < d[k] ? (U < V ? -(d[k] - U) : d[k] - V) : 0;
      const m = Math.hypot(gx, gy);
      if (m > 0) { gx /= m; gy /= m; }
      this.dx[k] = gx; this.dy[k] = gy;
    }
  }

  /** Walking direction at a point, written to out. Returns false when no exit can be reached. */
  sample(x: number, y: number, out: Float64Array): boolean {
    const { nx, ny, h } = this;
    const fx = x / h - 0.5, fy = y / h - 0.5, i0 = Math.floor(fx), j0 = Math.floor(fy);
    let sx = 0, sy = 0;
    for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
      const i = i0 + a, j = j0 + b;
      if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
      const k = j * nx + i;
      if (this.dist[k] === Infinity) continue;
      const w = (a ? fx - i0 : 1 - fx + i0) * (b ? fy - j0 : 1 - fy + j0);
      sx += w * this.dx[k]; sy += w * this.dy[k];
    }
    let m = Math.hypot(sx, sy);
    if (m < 1e-6) {
      // Squeezed against a wall: step to the closest cell that has a route.
      const ci = Math.floor(x / h), cj = Math.floor(y / h);
      let best = Infinity;
      for (let j = cj - 3; j <= cj + 3; j++) for (let i = ci - 3; i <= ci + 3; i++) {
        if (i < 0 || j < 0 || i >= nx || j >= ny || this.dist[j * nx + i] === Infinity) continue;
        const ex = (i + 0.5) * h - x, ey = (j + 0.5) * h - y, q = ex * ex + ey * ey;
        if (q < best) { best = q; sx = ex; sy = ey; }
      }
      if (best === Infinity) { out[0] = out[1] = 0; return false; }
      m = Math.hypot(sx, sy) || 1;
    }
    out[0] = sx / m; out[1] = sy / m;
    return true;
  }
}
