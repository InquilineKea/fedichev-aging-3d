import { runCohort } from './model.js';
import { evaluateClaims, runMatrix } from './analysis.js';

const strip = (r) => ({ t: r.t, nAlive: r.nAlive, mean: r.mean, vari: r.vari, ac: r.ac, lag: r.lag, life: r.life, censored: r.censored });

self.onmessage = ({ data }) => {
  const { type, id } = data;
  if (type === 'ref') {
    self.postMessage({ type, id, run: strip(runCohort(data.p, { n: data.n, seed: data.seed })) });
  } else if (type === 'claims') {
    let k = 0;
    const r = evaluateClaims(data.p, { n: data.n, onRun: () => self.postMessage({ type: 'progress', id, done: ++k, total: 6 }) });
    for (const c of Object.values(r.claims)) delete c.run;
    self.postMessage({ type, id, claims: r.claims, med: r.med, q99: r.q99, tMax: r.tMax });
  } else if (type === 'matrix') {
    for (const preset of ['stable', 'unstable']) {
      const m = runMatrix(preset, { n: data.n, onCell: (row, k) => self.postMessage({ type: 'cell', id, preset, row, k }) });
      self.postMessage({ type: 'matrixPart', id, preset, m });
    }
    self.postMessage({ type: 'matrix', id });
  }
};
