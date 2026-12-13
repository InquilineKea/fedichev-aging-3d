import { makeParams, runCohort, tMax } from '../src/aging/model.js';
const q = (a, f) => a[Math.min(a.length - 1, Math.floor(f * a.length))];
for (const [preset, over] of [['stable', {}], ['negligible', {}], ['unstable', {}], ['stable', { variant: { rep: 'sr' } }], ['stable', { variant: { rep: 'micro' } }]]) {
  const p = makeParams(preset, over.variant || {});
  const t0 = Date.now();
  const r = runCohort(p, { n: 4000 });
  console.log(preset, JSON.stringify(over), 'tmax', tMax(p).toFixed(1), 'q10', q(r.life, 0.1).toFixed(1), 'median', q(r.life, 0.5).toFixed(1), 'q90', q(r.life, 0.9).toFixed(1), 'max', r.life.at(-1).toFixed(1), 'cens', r.censored, (Date.now() - t0) + 'ms');
}
