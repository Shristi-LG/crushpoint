import { assess } from '../sim/risk.ts';
import { PARAMS } from '../sim/params.ts';
self.onmessage = e => { const { id, layout, seed } = e.data; self.postMessage({ id, seed, risk: assess(layout, PARAMS, seed) }); };
