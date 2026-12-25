import { assess } from '../sim/risk.ts';
import { packMap } from '../sim/plan.ts';
import { PARAMS, rainy } from '../sim/params.ts';
self.onmessage = e => {
  const { id, layout, seed, adapt, task, rain } = e.data;
  self.postMessage(task === 'pack' ? packMap(layout, PARAMS, seed) : { id, seed, adapt, risk: assess(layout, rain ? rainy(PARAMS) : PARAMS, seed, adapt) });
};
