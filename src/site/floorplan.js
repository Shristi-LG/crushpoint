// Opens a floor plan (PDF or picture) as a canvas to trace over. The file never leaves the browser.
const LONG = 2400, KEY = 'crushpoint-own-plan';
const sheet = (w, h) => { const k = Math.min(1, LONG / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); return [c, g]; };

async function picture(src) {
  const img = new Image(); img.src = src; await img.decode(); const w = img.naturalWidth || 1600, h = img.naturalHeight || 1200, [c, g] = sheet(w, h); g.drawImage(img, 0, 0, c.width, c.height); return c;
}
/** The PDF reader is large, so it is only fetched when someone opens a PDF. */
async function pdf(file) {
  const [lib, { default: PdfWorker }] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?worker')]);
  lib.GlobalWorkerOptions.workerPort ??= new PdfWorker(); const doc = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
  return { pages: doc.numPages, async page(n) { const p = await doc.getPage(n), a = p.getViewport({ scale: 1 }), v = p.getViewport({ scale: LONG / Math.max(a.width, a.height) }), [canvas] = sheet(v.width, v.height); await p.render({ canvas, viewport: v }).promise; p.cleanup(); return canvas; } };
}
/** { name, pages, page(n) } for a file, or an Error whose message can go straight on screen. */
export async function openPlan(file) {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name); if (!isPdf && !file.type.startsWith('image/')) throw new Error('Use a PDF or an image, such as PNG or JPG.'); if (file.size > 40e6) throw new Error('That file is over 40 MB. Export a smaller one.');
  try {
    if (isPdf) return { name: file.name, ...await pdf(file) }; const url = URL.createObjectURL(file); try { const c = await picture(url); return { name: file.name, pages: 1, page: async () => c }; } finally { URL.revokeObjectURL(url); }
  } catch (e) { console.warn(e); throw new Error(e?.name === 'PasswordException' ? 'That PDF has a password. Save a copy without one.' : isPdf ? 'That PDF could not be opened. Try exporting the page as an image.' : 'That image could not be opened. Try saving it as PNG or JPG.'); }
}
/** Kept in this browser only, a little smaller, so a refresh does not lose it. */
export function keepPlan(plan) {
  try { if (!plan) return localStorage.removeItem(KEY); const k = Math.min(1, 1800 / Math.max(plan.canvas.width, plan.canvas.height)), c = document.createElement('canvas'); c.width = plan.canvas.width * k; c.height = plan.canvas.height * k; c.getContext('2d').drawImage(plan.canvas, 0, 0, c.width, c.height); localStorage.setItem(KEY, JSON.stringify({ name: plan.name, width: plan.width, shade: plan.shade, scaled: plan.scaled, src: c.toDataURL('image/jpeg', .82) })); } catch { try { localStorage.removeItem(KEY); } catch { /* storage may be off */ } }
}
export async function keptPlan() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (!s?.src?.startsWith('data:image/') || !(s.width > 0)) return null; return { name: String(s.name), width: s.width, shade: s.shade ?? .85, scaled: !!s.scaled, canvas: await picture(s.src), file: null, page: 1 }; } catch { return null; }
}
