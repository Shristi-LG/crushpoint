// A short link that opens a plan: the layout as JSON, deflated and base64url-encoded, after #z=.
// About a third of the length of the #v= link, so the QR code on the printed sheet stays large and easy to scan.
import type { Layout } from '../sim/types.ts';
import { cleanLayout } from '../sim/check.ts';

async function squeeze(bytes: Uint8Array, s: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(s));
  return new Uint8Array(await out.arrayBuffer());
}
const toB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

/** The part after #z= for this layout. */
export async function packPlan(l: Layout): Promise<string> {
  return toB64(await squeeze(new TextEncoder().encode(JSON.stringify(l)), new CompressionStream('deflate-raw')));
}
/** The layout from the part after #z=, checked like any shared layout, or null if it is damaged. */
export async function unpackPlan(s: string): Promise<Layout | null> {
  try { return cleanLayout(JSON.parse(new TextDecoder().decode(await squeeze(fromB64(s), new DecompressionStream('deflate-raw'))))); }
  catch { return null; }
}
