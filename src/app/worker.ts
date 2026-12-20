import { assess } from '../sim/risk.ts';
import { packMap } from '../sim/plan.ts';
import { PARAMS } from '../sim/params.ts';
self.onmessage = e => {
  const { id, layout, seed, adapt, task } = e.data;
  self.postMessage(task === 'pack' ? packMap(layout, PARAMS, seed) : { id, seed, adapt, risk: assess(layout, PARAMS, seed, adapt) });
};
