// A realistic model of any CrushPoint layout. x is metres across, z is metres down the plan, y is height.
// The same view is drawn twice: the crowd before a change on the left of the divider, after it on the right.
import * as T from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

const TAU = Math.PI * 2;
let seed = 7; const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); };
const pick = a => a[Math.floor(rnd(0, a.length - .001))];

// ---------- surfaces, painted once in code ----------
function paint(size, fn) { const c = document.createElement('canvas'); c.width = c.height = size; fn(c.getContext('2d'), size); const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; t.colorSpace = T.SRGBColorSpace; return t; }
const speck = (g, s, n, lo, hi, r, a) => { for (let i = 0; i < n; i++) { const v = Math.round(rnd(lo, hi)); g.fillStyle = `rgba(${v},${v},${v},${a})`; const q = rnd(.4, r); g.beginPath(); g.arc(rnd(0, s), rnd(0, s), q, 0, TAU); g.fill(); } };
const stain = (g, s, n, c) => { for (let i = 0; i < n; i++) { const x = rnd(0, s), y = rnd(0, s), r = rnd(s * .05, s * .22), q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, c); q.addColorStop(1, c.replace(/[\d.]+\)$/, '0)')); g.fillStyle = q; g.fillRect(0, 0, s, s); } };
const slabs = (g, s, cols, rows, joint, tones, shift) => { g.fillStyle = joint; g.fillRect(0, 0, s, s); const w = s / cols, h = s / rows; for (let j = 0; j < rows; j++) for (let i = -1; i <= cols; i++) { g.fillStyle = pick(tones); g.fillRect(i * w + (shift && j & 1 ? w / 2 : 0) + 1.5, j * h + 1.5, w - 3, h - 3); } };
const TEX = {
  stone: () => paint(1024, (g, s) => { slabs(g, s, 6, 9, '#8d7a62', ['#c3ad8c', '#bba482', '#cab495', '#b59d7b', '#c0a988'], true); speck(g, s, 9000, 70, 230, 1.6, .1); stain(g, s, 16, 'rgba(90,70,50,0.13)'); }),
  paver: () => paint(1024, (g, s) => { slabs(g, s, 16, 32, '#77716a', ['#a39c92', '#9b948b', '#aca59b', '#958d84', '#a89a8c'], true); speck(g, s, 9000, 50, 210, 1.5, .1); stain(g, s, 10, 'rgba(60,52,44,0.06)'); }),
  asphalt: () => paint(1024, (g, s) => { g.fillStyle = '#58595a'; g.fillRect(0, 0, s, s); speck(g, s, 26000, 40, 165, 1.7, .3); stain(g, s, 16, 'rgba(25,25,28,0.18)'); stain(g, s, 8, 'rgba(160,150,135,0.12)'); }),
  grass: () => paint(1024, (g, s) => { g.fillStyle = '#6a7340'; g.fillRect(0, 0, s, s); stain(g, s, 26, 'rgba(150,128,82,0.22)'); stain(g, s, 20, 'rgba(58,78,34,0.28)'); for (let i = 0; i < 26000; i++) { g.strokeStyle = pick(['rgba(116,128,66,.5)', 'rgba(70,86,40,.5)', 'rgba(150,146,92,.35)', 'rgba(88,102,50,.5)']); const x = rnd(0, s), y = rnd(0, s); g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-3, 3), y - rnd(2, 6)); g.stroke(); } }),
  plaster: () => paint(512, (g, s) => { g.fillStyle = '#d8d0c2'; g.fillRect(0, 0, s, s); speck(g, s, 5000, 120, 240, 1.4, .1); stain(g, s, 9, 'rgba(110,95,75,0.14)'); }),
  timber: () => paint(512, (g, s) => { g.fillStyle = '#8a6a49'; g.fillRect(0, 0, s, s); for (let i = 0; i < 380; i++) { g.fillStyle = `rgba(${pick(['60,40,22', '165,130,92'])},${rnd(.05, .22)})`; g.fillRect(0, rnd(0, s), s, rnd(1, 3)); } for (let i = 0; i < 5; i++) { g.fillStyle = 'rgba(30,20,12,.7)'; g.fillRect(0, i * s / 5, s, 3); } }),
  front: () => paint(1024, (g, s) => { g.fillStyle = '#d5cbb9'; g.fillRect(0, 0, s, s); speck(g, s, 6000, 120, 235, 1.5, .1); stain(g, s, 10, 'rgba(100,85,65,0.14)'); const n = 4, m = 3; for (let j = 0; j < m; j++) { g.fillStyle = 'rgba(120,108,90,.55)'; g.fillRect(0, (j + 1) * s / m - 14, s, 10); for (let i = 0; i < n; i++) { const x = i * s / n + 66, y = j * s / m + 78; g.fillStyle = '#efe8da'; g.fillRect(x - 9, y - 9, 142, 186); const q = g.createLinearGradient(0, y, 0, y + 168); q.addColorStop(0, '#5d6c74'); q.addColorStop(1, '#2a3338'); g.fillStyle = q; g.fillRect(x, y, 124, 168); g.fillStyle = '#e4dccd'; g.fillRect(x + 59, y, 6, 168); g.fillRect(x, y + 60, 124, 5); g.fillStyle = 'rgba(60,50,40,.3)'; g.fillRect(x - 9, y + 177, 142, 8); } } }),
  leaf: () => { const t = paint(256, (g, s) => { g.clearRect(0, 0, s, s); for (let i = 0; i < 46; i++) { g.save(); g.translate(rnd(36, s - 36), rnd(36, s - 36)); g.rotate(rnd(0, TAU)); g.fillStyle = pick(['#5d7434', '#4b632b', '#6f8440', '#3f5526', '#7c8d4a']); g.beginPath(); g.ellipse(0, 0, 9, 24, 0, 0, TAU); g.fill(); g.restore(); } }); return t; },
};
const TILE = { stone: 6, paver: 4, asphalt: 9, grass: 11, plaster: 4, timber: 1.6, front: 10.5 };
const mats = {};
function mat(k) {
  if (mats[k]) return mats[k]; const M = (o = {}) => new T.MeshStandardMaterial({ roughness: .9, ...o });
  if (TILE[k]) { const map = TEX[k](); return mats[k] = M({ map, bumpMap: map, bumpScale: k === 'front' ? 2 : 1.2, roughness: k === 'asphalt' ? .82 : .92 }); }
  return mats[k] = k === 'steel' ? M({ color: '#b9bec2', metalness: .85, roughness: .38 }) : k === 'yellow' ? M({ color: '#d9a514', roughness: .5, metalness: .2 }) : k === 'gate' ? M({ color: '#2f4a5c', roughness: .5, metalness: .4 }) : k === 'dark' ? M({ color: '#24272a', roughness: .7 }) : k === 'white' ? M({ color: '#e9e6df', roughness: .8 }) : k === 'tank' ? M({ color: '#191b1d', roughness: .55 })
    : k === 'screen' ? M({ color: '#0d1a2a', emissive: '#2b5c88', emissiveIntensity: .55, roughness: .4 }) : k === 'sand' ? M({ color: '#c79f72', roughness: .88, map: mat('plaster').map, bumpMap: mat('plaster').map, bumpScale: 2 }) : k === 'brass' ? M({ color: '#c99a3a', metalness: .9, roughness: .3 }) : M({ color: k, roughness: .85, side: T.DoubleSide });
}

/** Collects simple shapes and joins them into one mesh for each material, so a whole venue is a handful of draws. */
class Kit {
  parts = {};
  add(k, geo, m) {
    const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = g.attributes.normal, o = this.parts[k] ??= { p: [], n: [], u: [] }, v = new T.Vector3(), q = new T.Vector3(), nm = new T.Matrix3().getNormalMatrix(m), s = TILE[k] ?? (k === 'sand' ? 4 : 1);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); q.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); o.p.push(v.x, v.y, v.z); o.n.push(q.x, q.y, q.z); const ax = Math.abs(q.x), ay = Math.abs(q.y), az = Math.abs(q.z); if (ay >= ax && ay >= az) o.u.push(v.x / s, v.z / s); else if (ax > az) o.u.push(v.z / s, v.y / s); else o.u.push(v.x / s, v.y / s); }
  }
  box(k, w, h, d, x, y, z, ry = 0, rx = 0, rz = 0) { this.add(k, new T.BoxGeometry(w, h, d), new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(1, 1, 1))); }
  tube(k, r, h, x, y, z, seg = 8, r2 = r) { this.add(k, new T.CylinderGeometry(r2, r, h, seg), new T.Matrix4().makeTranslation(x, y, z)); }
  /** Floor areas sit a few millimetres apart so they never flicker. */
  floor(k, x, z, w, d, y = 0) { this.box(k, w, .2, d, x + w / 2, y - .1, z + d / 2); }
  done() { const g = new T.Group(); for (const [k, o] of Object.entries(this.parts)) { const b = new T.BufferGeometry(); b.setAttribute('position', new T.Float32BufferAttribute(o.p, 3)); b.setAttribute('normal', new T.Float32BufferAttribute(o.n, 3)); b.setAttribute('uv', new T.Float32BufferAttribute(o.u, 2)); const m = new T.Mesh(b, mat(k)); m.castShadow = m.receiveShadow = true; g.add(m); } return g; }
}
const wipe = g => { g.removeFromParent(); g.traverse(q => q.geometry?.dispose()); };

// ---------- things on the plan ----------
const along = (w, f) => [w.x1 + (w.x2 - w.x1) * f, w.y1 + (w.y2 - w.y1) * f];
function fence(k, w) { // steel crowd barriers, two metres each, with a yellow band so they read from above
  const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1), n = Math.max(1, Math.round(L / 2)), a = -Math.atan2(w.y2 - w.y1, w.x2 - w.x1), s = L / n;
  for (let i = 0; i < n; i++) { const [x, z] = along(w, (i + .5) / n); k.box('yellow', s - .08, .34, .05, x, .82, z, a); k.box('steel', s - .08, .05, .06, x, 1.12, z, a); k.box('steel', s - .08, .05, .06, x, .16, z, a);
    for (let j = 0; j <= s * 6; j++) { const f = (i + (j + .15) / (s * 6 + .3)) / n, [X, Z] = along(w, f); k.box('steel', .025, .95, .025, X, .64, Z, a); } for (const e of [.08, .92]) { const [X, Z] = along(w, (i + e) / n); k.box('steel', .05, .04, .62, X, .03, Z, a); } }
}
function gate(k, w) {
  const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1), a = -Math.atan2(w.y2 - w.y1, w.x2 - w.x1);
  for (const f of [0, 1]) { const [x, z] = along(w, f); k.box('plaster', .5, 2.2, .5, x, 1.1, z, a); k.box('white', .6, .12, .6, x, 2.26, z, a); }
  if (w.open) return; const [x, z] = along(w, .5); for (const y of [.18, .95, 1.75]) k.box('gate', L - .4, .09, .07, x, y, z, a); for (let i = 1; i < L * 6; i++) { const [X, Z] = along(w, i / (L * 6)); k.box('gate', .035, 1.7, .035, X, .95, Z, a); }
}
const wallH = 1.15;
function wall(k, w) { const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1), a = -Math.atan2(w.y2 - w.y1, w.x2 - w.x1), [x, z] = along(w, .5); k.box('plaster', L + .24, wallH, .24, x, wallH / 2, z, a); k.box('white', L + .36, .09, .36, x, wallH + .045, z, a); }
function stall(k, s, i) { // a street stall: timber counter, stacked goods, four poles and a sagging cloth roof
  const x = s.x + s.w / 2, z = s.y + s.h / 2, W = s.w, D = s.h, cloth = ['#a8432f', '#2d5d73', '#b98527'][i % 3]; k.box('timber', W * .96, .82, D * .96, x, .41, z);
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.tube('timber', .035, 2.35, x + a * (W / 2 - .05), 1.17, z + b * (D / 2 - .05), 6);
  const g = new T.PlaneGeometry(W + .7, D + .7, 6, 8), p = g.attributes.position; for (let j = 0; j < p.count; j++) { const u = p.getX(j) / (W + .7) * 2, v = p.getY(j) / (D + .7) * 2; p.setZ(j, .2 * (1 - Math.abs(u)) - .07 * (1 - v * v) + (Math.abs(u) > .99 ? -.12 : 0)); } g.computeVertexNormals(); k.add(cloth, g, new T.Matrix4().makeTranslation(x, 2.34, z).multiply(new T.Matrix4().makeRotationX(-Math.PI / 2)));
  const nx = Math.max(2, Math.round(W * 2.4)), nz = Math.max(2, Math.round(D * 2.4)); for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) { const X = x - W / 2 + (a + .5) * W / nx, Z = z - D / 2 + (b + .5) * D / nz; k.box('timber', W / nx * .84, .13, D / nz * .84, X, .89, Z); k.box(['#d98a1e', '#b8432e', '#6f8f3a', '#e6d9b8', '#c9a227'][(a * 2 + b + i) % 5], W / nx * .7, .09, D / nz * .7, X, .97, Z); }
}

// ---------- places around the plan ----------
const building = (k, x, z, w, d, h) => { k.box('front', w, h, d, x + w / 2, h / 2, z + d / 2); k.box('white', w + .5, .35, d + .5, x + w / 2, h + .1, z + d / 2); k.box('plaster', w - .4, .5, d - .4, x + w / 2, h + .3, z + d / 2); if (w > 6) { k.tube('tank', .75, 1.5, x + w * .22, h + 1.3, z + d * .4, 14); k.box('plaster', 2.6, 2.2, 2.4, x + w * .75, h + 1.4, z + d * .4); } };
const road = (k, x, z, w, d) => { k.floor('asphalt', x, z, w, d, .012); const v = d > w; for (let q = 1.5; q < (v ? d : w) - 2; q += 5) v ? k.floor('white', x + w / 2 - .07, z + q, .14, 2, .02) : k.floor('white', x + q, z + d / 2 - .07, 2, .14, .02); for (const e of [0, 1]) v ? k.box('white', .22, .3, d, x + e * w, .05, z + d / 2) : k.box('white', w, .3, .22, x + w / 2, .05, z + e * d); };
function spire(k, x, z, r, h) { // a curved north-Indian temple tower, built from thin ribbed courses
  const n = Math.round(h * 1.5), dy = h / n; for (let i = 0; i < n; i++) { const f = i / n, R = r * (1 - Math.pow(f, 2.3) * .78) * (i % 4 === 3 ? .95 : 1), y = 1 + dy * (i + .5), a = R * 1.5; k.box('sand', a, dy * .93, a, x, y, z); k.box('sand', a * .62, dy * .93, a * 1.16, x, y, z); k.box('sand', a * 1.16, dy * .93, a * .62, x, y, z); k.box('sand', a * .26, dy * .8, a * 1.26, x, y, z); k.box('sand', a * 1.26, dy * .8, a * .26, x, y, z); }
  const y = 1 + h; k.tube('sand', r * .42, .5, x, y + .2, z, 20, r * .42); k.tube('sand', r * .52, .35, x, y + .55, z, 24, r * .46); k.tube('brass', r * .16, .5, x, y + .95, z, 14, r * .1); k.tube('brass', r * .1, .9, x, y + 1.6, z, 10, .02); k.box('steel', .05, 2.4, .05, x + .1, y + 2, z); k.box('#c8641c', 1.1, .5, .02, x + .7, y + 2.9, z);
}
const PLACES = {
  fest(k, trees) { k.floor('paver', 2, 2, 28, 26, .01); k.floor('paver', 30, -30, 6.5, 90, .008); road(k, 36.5, -60, 9, 150); building(k, -2, -18, 34, 13, 10.5); building(k, 52, -14, 14, 18, 8); building(k, 52, 14, 14, 16, 11); building(k, -26, -6, 15, 24, 8);
    k.box('timber', 6, 1.2, 12, -2.4, .6, 15); for (const z of [9, 21]) for (const x of [-5, .4]) { k.box('steel', .3, 6, .3, x, 3, z); } k.box('dark', 6.4, .25, 13, -2.4, 6.1, 15); k.box('screen', .15, 3, 7, -5, 3.2, 15); for (const z of [9.8, 20.2]) k.box('dark', .9, 2.6, 1.1, 0, 2.5, z); // the fest stage behind the crowd
    trees.push([33, -3, 1], [34, 24, .9], [33.6, 33, 1.1], [48.5, 2, 1.1], [48.6, 12, .9], [48.5, 33, 1.2], [6, 33, 1.1], [16, 35, 1.2], [25, 33.5, .9], [-9, 30, 1.2], [-8, 3, 1.1]); },
  temple(k, trees) { k.floor('stone', 2, 3, 18, 24, .01); k.floor('stone', 20, 12, 23, 6, .01); k.floor('stone', 28, 18, 4, 9, .01); road(k, 43, -60, 9, 150); road(k, -40, 27.4, 83, 7); k.floor('stone', 21, -3, 21.4, 14.6, .006);
    k.box('sand', 18, 1, 10, 31.5, .5, 4.8); for (let i = 0; i < 4; i++) k.box('sand', 5 - i * .3, .25, .4, 31.5, .13 + i * .25, 11.1 - i * .36); spire(k, 31.5, 3.6, 3.6, 13.5); spire(k, 25.8, 5.2, 1.8, 6.4); spire(k, 37.2, 5.2, 1.8, 6.4);
    for (const x of [28.6, 30.4, 32.6, 34.4]) k.box('sand', .45, 3.2, .45, x, 2.6, 9); k.box('sand', 7.4, .5, 2.4, 31.5, 4.4, 8.4); k.box('dark', 1.6, 2.6, .1, 31.5, 2.3, 6.35); building(k, 1, -14, 17, 11, 7); building(k, 56, -8, 13, 16, 9); building(k, 56, 12, 13, 14, 7); building(k, -18, 2, 14, 20, 7); building(k, 4, 36, 16, 10, 3.4);
    trees.push([23, 25.4, .62], [38.5, 25.4, .66], [24, 37.4, 1], [36, 38, 1.1], [44, -5, 1.1], [22, -6, 1.2], [53.6, 5, .9], [53.6, 28, 1], [-2.2, 25, .9], [30, 40, 1], [42, 39, 1.1]); },
  stage(k, trees) { k.floor('grass', -20, -14, 90, 46, .004); k.floor('paver', 8, 24, 34, 6, .008); road(k, -50, 32, 150, 9); k.box('timber', 18, 1.05, 4.9, 25, .53, 5.5); k.box('dark', 18, .9, .08, 25, .5, 8.05);
    for (const x of [15.4, 34.6]) for (const z of [2.6, 8.6]) { for (const a of [-.2, .2]) for (const b of [-.2, .2]) k.box('steel', .07, 8.6, .07, x + a, 4.3, z + b); for (let y = .5; y < 8.4; y += .7) k.box('steel', .5, .05, .5, x, y, z); }
    for (const z of [2.6, 8.6]) { k.box('steel', 19.8, .08, .08, 25, 8.6, z - .2); k.box('steel', 19.8, .08, .08, 25, 8.6, z + .2); k.box('steel', 19.8, .08, .08, 25, 8.15, z); for (let x = 15.6; x < 34.6; x += .8) k.box('steel', .06, .62, .06, x, 8.36, z, 0, 0, .7); for (let x = 17.5; x < 34; x += 2.4) k.box('dark', .34, .42, .34, x, 7.8, z); }
    k.box('dark', 21, .12, 7.6, 25, 8.95, 5.6, 0, -.05); k.box('screen', 13, 4.6, .16, 25, 4.4, 3.1); for (const x of [13.6, 36.4]) for (let i = 0; i < 5; i++) k.box('dark', 1.3, .62, .9, x, 6.9 - i * .64, 8.2 + i * .05, 0, -.05 * i); k.box('dark', 3, 1.2, 1.6, 25, 1.6, 4.4); for (const x of [20, 30]) k.box('dark', 1.1, .8, .8, x, 1.45, 7.3);
    building(k, -16, -22, 26, 10, 7); building(k, 42, -24, 24, 11, 9); trees.push([-3, 5, 1.2], [-4, 14, 1], [-3, 24, 1.1], [51, 4, 1.1], [52.6, 13, 1.2], [51.6, 24, 1], [8, -3, 1.2], [42, -3, 1.2], [25, -8, 1.3], [5, 46, 1], [20, 47, 1.1], [44, 46, 1]); },
  market(k, trees) { k.floor('paver', 2, 6, 58, 14, .01); k.floor('paver', 34, 20, 4, 4, .01); road(k, 62, -60, 9, 150); road(k, -40, 23.2, 102, 7);
    const shops = (z, sign) => { let x = 2; while (x < 59) { const w = Math.min(rnd(5, 9), 60 - x); if (sign > 0) { const h = pick([6.8, 7, 10.2, 10.4]); building(k, x, z - 9, w - .15, 8.7, h); } else if (x + w > 33.4 && x < 38.6) { if (x < 33) { k.box('plaster', 33.4 - x, 3, 2.6, (x + 33.4) / 2, 1.5, z + 1.5); } x = 38.6; continue; } else { k.box('plaster', w - .15, 3, 2.6, x + w / 2, 1.5, z + 1.5); k.box('white', w, .14, 2.9, x + w / 2, 3.05, z + 1.5); }
      if (sign > 0) { for (let q = x + .4; q + 2 < x + w; q += 2.4) k.box(pick(['steel', 'gate', 'timber']), 2, 2.3, .1, q + 1, 1.2, z - .27); k.box(pick(['#8c3a2c', '#28536a', '#a8802c', '#4e6438', '#d8d2c4']), w - .5, .7, .12, x + w / 2, 3.05, z - .24); k.box(pick(['#a8432f', '#2d5d73', '#b98527', '#6b7a45', '#cfc6b2']), w - .6, .05, 1.1, x + w / 2, 2.65, z + .1, 0, .3); } x += w; } };
    shops(6, 1); shops(20, -1); building(k, 74, -10, 14, 18, 9); building(k, 74, 10, 14, 16, 7); building(k, -18, -4, 16, 24, 8); trees.push([31, 33.5, 1], [44, 33.6, 1.1], [58, 33.4, 1], [14, 33.6, 1.1], [0, 33.5, 1], [73, 32, 1]); },
  own(k, trees, l) { const W = l.width, H = l.height; k.floor('paver', 0, 0, W, H, .01); road(k, -60, H + 5, W + 120, 8); for (let i = 0; i < 5; i++) trees.push([W * (i + .5) / 5, -4 - i % 2 * 2, 1 + i % 3 * .1]); trees.push([-4, H * .2, 1], [-5, H * .8, 1.1], [W + 4, H * .3, 1.1], [W + 5, H * .8, 1]); },
};

// ---------- people ----------
const CAP = 2000;
/** One person, 1.7 m tall. part: 0 skin, 1 top, 2 lower, 3 hair. swing moves arms and legs from the hip or shoulder. */
function figure(long) {
  const P = [], N = [], A = [], put = (g, part, swing, pivot, x, y, z, sx = 1, sy = 1, sz = 1) => { g = g.toNonIndexed(); g.scale(sx, sy, sz); g.translate(x, y, z); const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); A.push(part, swing, pivot); } };
  for (const s of [-1, 1]) { put(new T.CylinderGeometry(.075, .055, .8, 6), 2, s, .85, s * .09, .42, 0); put(new T.BoxGeometry(.09, .07, .22), 3, s, .85, s * .09, .035, .04); put(new T.CylinderGeometry(.047, .036, .56, 5), long ? 1 : 0, -s * .8, 1.4, s * .235, 1.13, 0); put(new T.CylinderGeometry(.058, .05, .24, 5), 1, -s * .8, 1.4, s * .23, 1.29, 0); }
  put(new T.CylinderGeometry(.2, .165, .56, 8), 1, 0, 0, 0, 1.12, 0, 1, 1, .62); put(new T.SphereGeometry(.2, 8, 4, 0, TAU, 0, Math.PI / 2), 1, 0, 0, 0, 1.38, 0, 1, .5, .62); if (long) put(new T.CylinderGeometry(.17, .27, .68, 9), 1, 0, 0, 0, .56, 0, 1, 1, .8);
  put(new T.CylinderGeometry(.05, .055, .1, 6), 0, 0, 0, 0, 1.49, 0); put(new T.SphereGeometry(.105, 8, 6), 0, 0, 0, 0, 1.6, .01, .92, 1.15, 1); put(new T.SphereGeometry(.115, 8, 5, 0, TAU, 0, Math.PI * .56), 3, 0, 0, 0, 1.62, -.018, .95, 1.1, 1.02); if (long) put(new T.BoxGeometry(.13, .26, .07), 3, 0, 0, 0, 1.44, -.1);
  const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('aPart', new T.Float32BufferAttribute(A, 3)); return g;
}
const cols = a => a.map(c => new T.Color(c)), TOPS = cols(['#e7e2d8', '#c9ccd0', '#3d4f66', '#6a8399', '#a5423a', '#d8a13b', '#4f6b52', '#8a5a78', '#c77a52', '#27313c', '#b9a88a', '#e8d9c0', '#7d2f3d', '#5b7f86']), LOW = cols(['#2c3440', '#3c4450', '#55504a', '#7a7063', '#23272c', '#8d8778']), SKIN = cols(['#a8754f', '#8a5a3b', '#c0906a', '#74492f']), HAIR = new T.Color('#1b1613');
const body = new T.MeshStandardMaterial({ roughness: .85 });
body.onBeforeCompile = s => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aPart; attribute vec3 aTop; attribute vec3 aLow; attribute vec3 aSkin; attribute vec3 aNow; varying vec3 vCol;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed.z += sin(aNow.x) * aNow.y * aPart.y * (aPart.z - position.y) * .55;\nvec3 c = aPart.x < .5 ? aSkin : aPart.x < 1.5 ? aTop : aPart.x < 2.5 ? aLow : vec3(.011, .008, .006);\nvec3 warn = aNow.z > 1.5 ? vec3(.80, .035, .02) : vec3(.86, .36, .03);\nvCol = mix(c, warn, aNow.z > 1.5 ? .7 : aNow.z > .5 ? .3 : 0.);`);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCol;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vCol;');
};
function crowdMesh(group) {
  return [false, true].map(long => {
    const g = figure(long), m = new T.InstancedMesh(g, body, CAP / 2), set = (n, f) => { const a = new Float32Array(CAP / 2 * 3); for (let i = 0; i < CAP / 2; i++) { const c = f(); a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute(n, new T.InstancedBufferAttribute(a, 3)); };
    seed = long ? 91 : 37; set('aTop', () => pick(TOPS)); set('aLow', () => pick(LOW)); set('aSkin', () => pick(SKIN)); g.setAttribute('aNow', new T.InstancedBufferAttribute(new Float32Array(CAP / 2 * 3), 3)); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; group.add(m); return m;
  });
}

export function makeScene(stage, inset) {
  const r = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); let ratio = Math.min(devicePixelRatio || 1, 1.75); r.setPixelRatio(ratio); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = .82; stage.prepend(r.domElement);
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, 1, 700); scene.background = new T.Color('#c9c3b6'); scene.fog = new T.Fog('#c9c3b6', 130, 340);
  // Late-afternoon light. The sky itself lights the shaded sides.
  const at = new T.Vector3().setFromSphericalCoords(1, T.MathUtils.degToRad(58), T.MathUtils.degToRad(38)), sky = new Sky(); sky.scale.setScalar(4000); Object.assign(sky.material.uniforms.turbidity, { value: 5 }); sky.material.uniforms.rayleigh.value = 1.4; sky.material.uniforms.mieCoefficient.value = .004; sky.material.uniforms.mieDirectionalG.value = .8; sky.material.uniforms.sunPosition.value.copy(at);
  const pm = new T.PMREMGenerator(r), dome = new T.Scene(); dome.add(sky); scene.environment = pm.fromScene(dome, 0, 1, 5000).texture; scene.environmentIntensity = .42;
  const sun = new T.DirectionalLight('#ffdcae', 4.2); sun.castShadow = true; sun.shadow.mapSize.set(3072, 3072); sun.shadow.bias = -.0004; sun.shadow.normalBias = .04; scene.add(sun, sun.target, new T.HemisphereLight('#c9dcee', '#8a7a62', .45));
  const land = new T.Mesh(new T.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), mat('grass')); land.geometry.attributes.uv.array.forEach((v, i, a) => { a[i] = v * 82; }); land.position.y = -.03; land.receiveShadow = true; scene.add(land);

  // One leafy crown, repeated. Its faces light as if it were a solid ball, which looks like real foliage.
  const crown = (() => { seed = 5; const P = [], N = [], U = []; for (let i = 0; i < 420; i++) { const c = new T.Vector3(rnd(-1, 1), rnd(-.7, 1), rnd(-1, 1)).normalize(), R = 2.1 * rnd(.72, 1) * (1 + .22 * Math.sin(c.x * 5 + c.z * 4)), o = c.clone().multiplyScalar(R); o.y = o.y * .82 + 4.5; const q = new T.Quaternion().setFromEuler(new T.Euler(rnd(0, TAU), rnd(0, TAU), 0)), s = rnd(.4, .72), v = [[-s, -s], [s, -s], [s, s], [-s, s]].map(([a, b]) => new T.Vector3(a, b, 0).applyQuaternion(q).add(o)); for (const k of [0, 1, 2, 0, 2, 3]) { P.push(...v[k].toArray()); N.push(c.x, c.y + .25, c.z); U.push(k === 1 || k === 2 ? 1 : 0, k > 1 ? 1 : 0); } } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); return g; })();
  const leafMap = TEX.leaf(), leaves = new T.MeshStandardMaterial({ map: leafMap, alphaTest: .45, side: T.DoubleSide, roughness: .9 }), trunk = new T.CylinderGeometry(.11, .24, 3.6, 8).translate(0, 1.8, 0), bark = new T.MeshStandardMaterial({ color: '#5c4a3a', roughness: 1 });
  let place = new T.Group(), key = '';
  function setPlace(id, l) {
    const now = id + (id === 'own' ? `${l.width}x${l.height}` : ''); if (key !== now) { key = now; wipe(place); seed = 11; const k = new Kit(), trees = []; PLACES[id](k, trees, l); place = k.done(); const M = new T.Matrix4(), a = new T.InstancedMesh(crown, leaves, trees.length), b = new T.InstancedMesh(trunk, bark, trees.length); trees.forEach(([x, z, s], i) => { M.compose(new T.Vector3(x, 0, z), new T.Quaternion().setFromEuler(new T.Euler(0, i * 2.4, 0)), new T.Vector3(s, s * 1.05, s)); a.setMatrixAt(i, M); b.setMatrixAt(i, M); }); for (const q of [a, b]) { q.castShadow = q.receiveShadow = true; q.frustumCulled = false; place.add(q); } scene.add(place); }
    const c = [l.width / 2, l.height / 2], R = Math.max(l.width, l.height) * .5 + 9; sun.target.position.set(c[0], 0, c[1]); sun.position.copy(at).multiplyScalar(90).add(sun.target.position); Object.assign(sun.shadow.camera, { left: -R - 4, right: R + 4, top: R, bottom: -R, near: 10, far: 190 }); sun.shadow.camera.updateProjectionMatrix();
    home = c; dims = [l.width, l.height]; showTrace(); size();
  }

  const side = () => { const g = new T.Group(); scene.add(g); return { g, people: crowdMesh(g), heat: null, tex: null, data: null, props: null, lay: null, step: new Float32Array(CAP), face: new Float32Array(CAP) }; }, L = side(), R = side();
  const heatMat = map => new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const out = paint(256, (g, s) => { g.clearRect(0, 0, s, s); g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 22; for (let i = -s; i < s * 2; i += 64) { g.beginPath(); g.moveTo(i, s); g.lineTo(i + s, 0); g.stroke(); } }), zone = (q, m, y) => { const p = new T.Mesh(new T.PlaneGeometry(q.w, q.h).rotateX(-Math.PI / 2), m); const u = p.geometry.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * q.w / 3, u.getY(i) * q.h / 3); p.position.set(q.x + q.w / 2, y, q.y + q.h / 2); p.receiveShadow = true; return p; };
  const outMat = new T.MeshBasicMaterial({ map: out, transparent: true, opacity: .3, depthWrite: false }), areaMat = new T.MeshBasicMaterial({ color: '#2f5fd0', transparent: true, opacity: .22, depthWrite: false }), wayMat = new T.MeshBasicMaterial({ color: '#1d8a5a', transparent: true, opacity: .4, depthWrite: false }); let edit = false;
  function site(s, l) {
    if (s.props) wipe(s.props); const k = new Kit(); for (const w of l.walls) (w.kind === 'barricade' ? fence : w.kind === 'gate' ? gate : wall)(k, w); (l.stalls ?? []).forEach((q, i) => q.event ? k.box('timber', q.w, .4, q.h, q.x + q.w / 2, .2, q.y + q.h / 2) : stall(k, q, i)); if (edit) for (const w of l.walls) if (w.kind || trace) k.box(!w.kind || w.kind === 'fixed' ? '#15202b' : w.kind !== 'gate' ? 'yellow' : w.open ? '#4cc08a' : 'gate', Math.hypot(w.x2 - w.x1, w.y2 - w.y1), .1, .45, (w.x1 + w.x2) / 2, 2.4, (w.y1 + w.y2) / 2, -Math.atan2(w.y2 - w.y1, w.x2 - w.x1)); s.props = k.done(); for (const e of l.exits) s.props.add(zone(e, edit ? wayMat : outMat, .035)); if (edit) for (const e of l.spawns) s.props.add(zone(e, areaMat, .04)); s.g.add(s.props);
    if (!s.lay || s.lay.width !== l.width || s.lay.height !== l.height) { if (s.heat) { wipe(s.heat); s.tex.dispose(); } const nx = Math.ceil(l.width / .5), ny = Math.ceil(l.height / .5); s.data = new Uint8Array(nx * ny * 4); s.tex = new T.DataTexture(s.data, nx, ny); s.tex.colorSpace = T.SRGBColorSpace; s.tex.magFilter = s.tex.minFilter = T.LinearFilter; const g = new T.PlaneGeometry(nx * .5, ny * .5).rotateX(-Math.PI / 2), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setY(i, 1 - u.getY(i)); s.heat = new T.Mesh(g, heatMat(s.tex)); s.heat.position.set(nx * .25, .045, ny * .25); s.g.add(s.heat); } else if (s.lay !== l) s.data.fill(0);
    s.lay = l;
  }
  /** A floor plan lying on the ground, to draw over. canvas is null when there is none. */
  let trace = null; const showTrace = () => { if (trace) trace.visible = key.startsWith('own'); grid.material.color.set(trace?.visible ? '#15202b' : '#ffffff'); };
  function setPlan(canvas, w, h, shade) {
    if (trace && trace.material.map.image !== canvas) { trace.material.map.dispose(); trace.material.dispose(); wipe(trace); trace = null; } L.lay = R.lay = null;
    if (canvas) { if (!trace) { const map = new T.CanvasTexture(canvas); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 8; trace = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1 })); trace.renderOrder = -1; scene.add(trace); } trace.scale.set(w, 1, h); trace.position.set(w / 2, .03, h / 2); trace.material.opacity = shade; } showTrace();
  }
  const M = new T.Matrix4(), by = [0, 0, 1];
  /** Where to draw someone who is close to a wall. The engine keeps a body's centre 0.115 m from the wall's middle line, but the wall is drawn 0.24 m thick,
   *  so the picture (never the engine) moves them beside it, and shortens the step of anyone facing it. by: x, y, longest step. */
  function beside(walls, x, y, fx, fy) {
    by[0] = x; by[1] = y; by[2] = 1;
    for (const w of walls) {
      const X = w.x2 - w.x1, Y = w.y2 - w.y1, t = Math.max(0, Math.min(1, ((x - w.x1) * X + (y - w.y1) * Y) / (X * X + Y * Y || 1))), dx = x - w.x1 - t * X, dy = y - w.y1 - t * Y, s = Math.hypot(dx, dy); if (s >= .8 || s < 1e-6) continue;
      const to = Math.max(s, .4 + Math.max(0, s - .115) * .4 / .685), k = (to - s) / s; by[0] += dx * k; by[1] += dy * k; by[2] = Math.min(by[2], Math.max(0, to - .28) / (.47 * Math.abs(fx * dx + fy * dy) / s + 1e-6));
    }
  }
  function fill(s, w, dt) {
    if (s.lay !== w.lay) site(s, w.lay); const n = Math.min(w.n, CAP), walls = w.lay.walls.filter(q => !q.open);
    for (let i = 0; i < n; i++) {
      const j = i >> 1, k = i & 1, m = s.people[k], e = m.instanceMatrix.array, o = j * 16; if (!w.alive[i]) { e.fill(0, o, o + 15); e[o + 13] = -9; e[o + 15] = 1; continue; }
      const v = w.v[i]; let d = Math.atan2(w.sim.ex[i], w.sim.ey[i]) - s.face[i]; d -= Math.round(d / TAU) * TAU; s.face[i] += d * Math.min(1, dt * 5 * (.2 + v)); s.step[i] += v * dt * 4.6 + (s.step[i] ? 0 : i + .1);
      const h = .93 + (i * 37 % 17) / 110 - k * .05, c = Math.cos(s.face[i]) * h, q = Math.sin(s.face[i]) * h; e[o] = c; e[o + 1] = 0; e[o + 2] = -q; e[o + 3] = 0; e[o + 4] = 0; e[o + 5] = h; e[o + 6] = 0; e[o + 7] = 0; e[o + 8] = q; e[o + 9] = 0; e[o + 10] = c; e[o + 11] = 0; beside(walls, w.x[i], w.y[i], q / h, c / h); e[o + 12] = by[0]; e[o + 13] = 0; e[o + 14] = by[1]; e[o + 15] = 1;
      const a = m.geometry.attributes.aNow.array; a[j * 3] = s.step[i]; a[j * 3 + 1] = Math.min(1, v, by[2]); a[j * 3 + 2] = w.level[i];
    }
    s.people.forEach((m, k) => { m.count = (n + 1 - k) >> 1; m.instanceMatrix.needsUpdate = true; m.geometry.attributes.aNow.needsUpdate = true; });
    const D = w.d, A = s.data; for (let i = 0; i < D.length; i++) { const v = Math.max(0, Math.min(1, (D[i] - 2.4) / 2.2)), a = A[i * 4 + 3]; A[i * 4] = 226; A[i * 4 + 1] = 140 - 118 * v; A[i * 4 + 2] = 24; A[i * 4 + 3] = a + (Math.min(1, v * 1.5) * 205 - a) * .12; } s.tex.needsUpdate = true;
  }

  let sized = 0, hero = false, clock = 0, home = [20, 15], look = null, W = 1, H = 1, dims = [40, 30], fit = 80, flat = false, drag = null, spin = 0, lift = 0, zoom = 1; const eye = { x: 20, z: 15, turn: -.3, tilt: .74, d: 90 }, want = { ...eye };
  function size() { const b = r.domElement.getBoundingClientRect(), i = inset(), w1 = b.width || 1, h1 = b.height || 1; if (w1 !== W || h1 !== H || sized !== ratio) { W = w1; H = h1; sized = ratio; r.setSize(W, H, false); } cam.aspect = W / H; const w = W - i.l - i.r, h = H - i.t - i.b, q = Math.tan(cam.fov * Math.PI / 360) * 2, t = flat ? 1 : .74; fit = Math.max((dims[0] + 2) * (flat ? 1.03 : 1.0) / (q * w / H), ((dims[1] + 2) * t + (flat ? 0 : 3)) / (q * h / H)); const f = flat ? null : look; Object.assign(want, { x: f ? f[0] : home[0], z: f ? f[1] : home[1], d: fit * (f ? f[2] : 1) }); cam.setViewOffset(W, H, (i.r - i.l) / 2, (i.b - i.t) / 2, W, H); cam.updateProjectionMatrix(); }
  const grid = new T.GridHelper(120, 120, '#ffffff', '#ffffff'); grid.material.transparent = true; grid.material.opacity = .22; grid.position.set(60, .06, 60); grid.visible = false; scene.add(grid);
  const el = r.domElement; el.addEventListener('pointerdown', e => { if (edit) return; drag = [e.clientX, e.clientY, spin, lift]; el.setPointerCapture(e.pointerId); }); el.addEventListener('pointermove', e => { if (!drag || flat) return; spin = Math.max(-1.1, Math.min(1.1, drag[2] - (e.clientX - drag[0]) * .005)); if (e.pointerType === 'mouse') lift = Math.max(-.34, Math.min(.6, drag[3] + (e.clientY - drag[1]) * .004)); }); for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, () => { drag = null; });
  el.addEventListener('wheel', e => { if (el.closest('.hero')) return; e.preventDefault(); zoom = Math.max(.5, Math.min(1.5, zoom * (1 + Math.sign(e.deltaY) * .07))); }, { passive: false });
  const v = new T.Vector3(), ray = new T.Raycaster(), plane = new T.Plane(new T.Vector3(0, 1, 0), 0); let slow = 0;
  /** Small pictures of each thing you can draw, seen from 45 degrees. They use the same models as the map. */
  function previews(w, h, tile) {
    const S = new T.Scene(), c = new T.OrthographicCamera(-1, 1, 1, -1, .1, 60), key = new T.DirectionalLight('#fff1dc', 2.5), px = Math.max(2, Math.min(3, devicePixelRatio || 1)); S.background = new T.Color(tile); S.environment = scene.environment; S.environmentIntensity = .45;
    key.position.set(-3, 9, 5); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 6; key.shadow.normalBias = .03; Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 }); S.add(key, new T.HemisphereLight('#ffffff', '#8d9aa6', .9));
    const floor = new T.Mesh(new T.PlaneGeometry(30, 30).rotateX(-Math.PI / 2), new T.ShadowMaterial({ opacity: .26 })); floor.receiveShadow = true; S.add(floor); c.position.set(10, 9, 10); c.lookAt(0, 0, 0); c.updateMatrixWorld();
    const kit = f => { const k = new Kit(); f(k); return k.done(); }, line = (n, kind) => ({ x1: -n / 2, y1: 0, x2: n / 2, y2: 0, kind });
    const people = () => { const g = new T.Group(), M = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), one = new T.Vector3(1, 1, 1); crowdMesh(g).forEach((m, j) => { const spots = [[[-.75, -.35], [.1, .3], [.75, -.3]], [[-.3, .55], [0, -.6], [.7, .5]]][j]; m.count = 3; spots.forEach(([x, z], i) => m.setMatrixAt(i, M.compose(new T.Vector3(x, 0, z), q.setFromAxisAngle(up, .8 + i * .5 - j * .4), one))); }); return g; };
    const make = { plan: () => kit(k => { k.box('white', 2.9, .06, 2.1, 0, .03, 0); for (const [x, z, a, b] of [[0, -.8, 2.3, .07], [0, .8, 2.3, .07], [-1.12, 0, .07, 1.6], [1.12, -.3, .07, 1], [-.2, -.35, .07, .9], [.45, .1, 1.3, .07], [-.65, .3, .6, .07]]) k.box('#2453c4', a, .05, b, x, .08, z); }), wall: () => kit(k => wall(k, line(3))), barricade: () => kit(k => fence(k, line(3))), gate: () => kit(k => gate(k, line(2.6, 'gate'))), stall: () => kit(k => stall(k, { x: -1, y: -.5, w: 2, h: 1 }, 0)), crowd: people,
      exit: () => kit(k => { k.box('#2f9c6a', 2.6, .1, 1.7, 0, .05, 0); k.box('white', 1.1, .06, .34, -.3, .13, 0); k.add('white', new T.CylinderGeometry(.5, .5, .06, 3), new T.Matrix4().makeRotationY(Math.PI / 2).setPosition(.45, .13, 0)); }) }, pics = {};
    r.setScissorTest(false); r.setPixelRatio(px); r.setSize(w, h, false); r.setViewport(0, 0, w, h);
    for (const [name, f] of Object.entries(make)) {
      const g = f(), b = name === 'crowd' ? new T.Box3(new T.Vector3(-.9, 0, -.7), new T.Vector3(.9, 1.7, .7)) : new T.Box3().setFromObject(g), q = new T.Box3(), v = new T.Vector3(); for (let i = 0; i < 8; i++) q.expandByPoint(v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(c.matrixWorldInverse));
      const m = q.getCenter(new T.Vector3()), z = q.getSize(new T.Vector3()), H = Math.max(z.y, z.x * h / w) * .57, V = H * w / h; Object.assign(c, { left: m.x - V, right: m.x + V, top: m.y + H, bottom: m.y - H }); c.updateProjectionMatrix(); S.add(g); r.render(S, c);
      const o = pics[name] = document.createElement('canvas'); o.width = r.domElement.width; o.height = r.domElement.height; o.getContext('2d').drawImage(r.domElement, 0, 0); wipe(g);
    }
    key.dispose(); wipe(floor); r.setPixelRatio(ratio); sized = 0; size(); return pics;
  }
  return { size, previews, setPlan, /** On the landing page the view drifts slowly and the wheel scrolls the page. */ setHero(h) { hero = h && !matchMedia('(prefers-reduced-motion: reduce)').matches; }, setPlace, /** Moves in on [x, z, how close], or back to the whole venue. */ focus(f) { look = f; size(); }, setFlat(f, now) { flat = f; Object.assign(want, f ? { turn: 0, tilt: 1.5699 } : { turn: -.3, tilt: .74 }); spin = lift = 0; zoom = 1; size(); if (now) Object.assign(eye, want); }, setEdit(e) { edit = e; grid.visible = e; L.lay = R.lay = null; }, zoom(f) { zoom = Math.max(.5, Math.min(1.5, zoom * f)); },
    /** Weak graphics cards get fewer pixels, not fewer people. */
    pace(ms) { slow = slow * .95 + ms * .05; if (slow > 34 && ratio > .8) { ratio = Math.max(.8, ratio * .82); slow = 20; r.setPixelRatio(ratio); size(); } },
    draw(a, b, cut, dt, real) {
      const k = Math.min(1, real * 3.2); for (const q in eye) eye[q] += (want[q] - eye[q]) * k;
      clock += real; const an = eye.turn + spin + (hero ? Math.sin(clock * .16) * .14 : 0), ti = Math.min(1.5699, eye.tilt + lift), d = eye.d * zoom; cam.position.set(eye.x + Math.sin(an) * Math.cos(ti) * d, Math.sin(ti) * d, eye.z + Math.cos(an) * Math.cos(ti) * d); cam.up.set(-Math.sin(an) * Math.sin(ti), Math.cos(ti), -Math.cos(an) * Math.sin(ti)); cam.lookAt(eye.x, 0, eye.z); cam.updateMatrixWorld();
      if (cut < 1) fill(R, b, dt); if (cut > 0) fill(L, a, dt); const px = Math.round(cut * W); r.setScissorTest(true); r.setViewport(0, 0, W, H);
      if (px > 0) { L.g.visible = true; R.g.visible = false; r.setScissor(0, 0, px, H); r.render(scene, cam); } if (px < W) { L.g.visible = false; R.g.visible = true; r.setScissor(px, 0, W - px, H); r.render(scene, cam); }
    },
    at(x, y, z) { v.set(x, z, y).project(cam); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; },
    ground(e) { const b = el.getBoundingClientRect(); ray.setFromCamera(new T.Vector2((e.clientX - b.left) / W * 2 - 1, 1 - (e.clientY - b.top) / H * 2), cam); return ray.ray.intersectPlane(plane, v) ? [v.x, v.z] : null; }, el };
}
