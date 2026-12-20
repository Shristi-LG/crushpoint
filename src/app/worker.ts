import { assess } from '../sim/risk.ts';
import { packMap } from '../sim/plan.ts';
import { PARAMS } from '../sim/params.ts';
self.onmessage = e => {
  const { id, layout, seed, task } = e.data;
  self.postMessage(task === 'pack' ? packMap(layout, PARAMS, seed) : { id, seed, risk: assess(layout, PARAMS, seed) });
};
