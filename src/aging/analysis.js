// Statistics on simulated cohorts and tests of the paper's conclusions.
import { makeParams, runCohort, tMax, VARIANTS, BASE_VARIANT } from './model.js';

export const quant = (sorted, f) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(f * sorted.length)))];
export const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

export function linfit(x, y, w) {
  let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < x.length; i++) {
    const wi = w ? w[i] : 1;
    sw += wi; sx += wi * x[i]; sy += wi * y[i]; sxx += wi * x[i] * x[i]; sxy += wi * x[i] * y[i]; syy += wi * y[i] * y[i];
  }
  const den = sw * sxx - sx * sx;
  if (x.length < 3 || den === 0) return { a: NaN, b: NaN, r2: NaN, n: x.length };
  const b = (sw * sxy - sx * sy) / den, a = (sy - b * sx) / sw;
  const sst = syy - (sy * sy) / sw, sse = sst - b * (sxy - (sx * sy) / sw);
  return { a, b, r2: sst > 0 ? 1 - sse / sst : NaN, n: x.length };
}

export function survivalCurve(life, tEnd, pts = 200) {
  const t = [], S = [];
  let j = 0;
  for (let k = 0; k <= pts; k++) {
    const tt = (k / pts) * tEnd;
    while (j < life.length && life[j] <= tt) j++;
    t.push(tt); S.push(1 - j / life.length);
  }
  return { t, S };
}

// Binned hazard between two ages.
export function hazard(life, a, b, bins = 14) {
  const t = [], m = [], w = [];
  const h = (b - a) / bins;
  let j = 0;
  for (let k = 0; k < bins; k++) {
    const lo = a + k * h, hi = lo + h;
    while (j < life.length && life[j] < lo) j++;
    const atRisk = life.length - j;
    let d = 0;
    while (j + d < life.length && life[j + d] < hi) d++;
    if (atRisk >= 20 && d >= 2 && d < atRisk) { t.push(lo + h / 2); m.push(-Math.log(1 - d / atRisk) / h); w.push(d); }
  }
  return { t, m, w };
}

export function gompertz(life, fa = 0.03, fb = 0.9) {
  const hz = hazard(life, quant(life, fa), quant(life, fb));
  const f = linfit(hz.t, hz.m.map(Math.log), hz.w);
  return { ...f, hz, mrdt: Math.LN2 / f.b };
}

// 1/variance of z0 among survivors against age; hyperbolic law => straight line hitting zero at t*.
export function varianceLaw(run, tRef) {
  const x = [], y = [];
  for (let i = 0; i < run.t.length; i++) {
    const t = run.t[i];
    if (t >= 0.12 * tRef && t <= 0.72 * tRef && run.nAlive[i] > 150 && run.vari[i] > 0) { x.push(t); y.push(1 / run.vari[i]); }
  }
  const f = linfit(x, y);
  const tStar = -f.a / f.b;
  // exponent rho in var ~ (t* - t)^-rho, using the fitted pole
  const lx = [], ly = [];
  for (let i = 0; i < x.length; i++) if (tStar > x[i]) { lx.push(Math.log(tStar - x[i])); ly.push(-Math.log(y[i])); }
  const e = linfit(lx, ly);
  return { ...f, tStar, x, y, rho: -e.b };
}

// Recovery rate from the lag autocorrelation; critical slowing => linear decline to zero at t*.
export function recoveryLaw(run, tRef) {
  const x = [], y = [];
  for (let i = 0; i < run.t.length; i++) {
    const t = run.t[i], ac = run.ac[i];
    if (t >= 0.12 * tRef && t <= 0.72 * tRef && run.nAlive[i] > 150 && ac > 0) { x.push(t); y.push(-Math.log(ac) / run.lag); }
  }
  const f = linfit(x, y);
  return { ...f, tStar: -f.a / f.b, x, y, meanRate: y.length ? mean(y) : NaN };
}

function meanZAt(run, t) {
  let best = 0;
  for (let i = 0; i < run.t.length; i++) if (Math.abs(run.t[i] - t) < Math.abs(run.t[best] - t)) best = i;
  return run.nAlive[best] > 30 ? run.mean[best] : NaN;
}

function ksDistance(a, b) {
  let i = 0, j = 0, d = 0;
  while (i < a.length && j < b.length) {
    if (a[i] <= b[j]) i++; else j++;
    d = Math.max(d, Math.abs(i / a.length - j / b.length));
  }
  return d;
}

const grade = (ok, weak) => (ok ? 'pass' : weak ? 'weak' : 'fail');
const f2 = (x) => (Number.isFinite(x) ? (Math.abs(x) >= 100 ? x.toFixed(0) : x.toFixed(2)) : 'n/a');

export const CLAIMS = {
  stable: [
    ['gompertz', 'Mortality rises exponentially (Gompertz)'],
    ['variance', 'Variance of z0 diverges hyperbolically at tmax (rho = 1)'],
    ['slowing', 'Recovery rate falls linearly to zero at tmax'],
    ['maxlife', 'Finite maximum lifespan near tmax'],
    ['noise', 'Level 2: less noise raises median, not maximum'],
    ['gap', 'Mean-to-max gap is linear in D0'],
    ['damage', 'Level 3: slower damage stretches median and maximum'],
    ['level1', 'Level 1: z0 treatment effect is transient'],
  ],
  unstable: [
    ['plateau', 'Exponential rise, then late-life mortality plateau'],
    ['collapse', 'Survival curves collapse when time is scaled by mean lifespan'],
    ['tacflat', 'No recovery: autocorrelation outlasts the lifespan'],
    ['noiselog', 'Noise changes lifespan only logarithmically'],
    ['level1', 'Level 1: short z0 treatment has persistent effect'],
  ],
};

// Run every experiment needed to judge the paper's claims for one parameter set.
export function evaluateClaims(p0, { n = 3000, seed = 11, onRun } = {}) {
  const regime = p0.regime;
  const run = (over, ivSet, tScale = 1) => {
    const p = { ...p0, ...over, iv: JSON.parse(JSON.stringify(p0.iv)), tEnd: p0.tEnd * tScale };
    if (ivSet) ivSet(p.iv);
    const r = runCohort(p, { n, seed });
    r.p = p;
    if (onRun) onRun();
    return r;
  };
  const base = run({});
  const L = base.life, med = quant(L, 0.5), q99 = quant(L, 0.99);
  const tm = tMax(p0);
  const res = { regime, base, med, q99, tMax: tm, mean: mean(L), claims: {} };
  const C = res.claims;
  if (regime === 'stable') {
    const tRef = Number.isFinite(tm) ? tm : med * 1.4;
    const g = gompertz(L);
    res.gompertz = g;
    C.gompertz = { grade: grade(g.b > 0 && g.r2 > 0.95, g.b > 0 && g.r2 > 0.85), text: `R2 ${f2(g.r2)}, doubling ${f2(g.mrdt)} ${p0.unit}` };
    const v = varianceLaw(base, tRef);
    res.variance = v;
    const vErr = Math.abs(v.tStar / tRef - 1);
    C.variance = {
      grade: grade(v.r2 > 0.95 && vErr < 0.15 && Math.abs(v.rho - 1) < 0.25, v.r2 > 0.85 && vErr < 0.3),
      text: `1/var linear R2 ${f2(v.r2)}, pole ${f2(v.tStar)} vs tmax ${f2(tRef)}, rho ${f2(v.rho)}`,
    };
    const rc = recoveryLaw(base, tRef);
    res.recovery = rc;
    const rErr = Math.abs(rc.tStar / tRef - 1);
    C.slowing = { grade: grade(rc.b < 0 && rc.r2 > 0.9 && rErr < 0.15, rc.b < 0 && rc.r2 > 0.7 && rErr < 0.3), text: `R2 ${f2(rc.r2)}, zero at ${f2(rc.tStar)} vs tmax ${f2(tRef)}` };
    const q999 = quant(L, 0.999);
    C.maxlife = { grade: grade(q999 < 1.1 * tRef && q999 > 0.75 * tRef, q999 < 1.25 * tRef), text: `99.9th pct ${f2(q999)} vs tmax ${f2(tRef)}` };
    // Level 2: noise halved / doubled for life
    const lo = run({}, (iv) => { iv.l2 = { on: true, t0: 0, factor: 0.5 }; });
    const hi = run({}, (iv) => { iv.l2 = { on: true, t0: 0, factor: 2 }; });
    const dMed = quant(lo.life, 0.5) / med - 1, dMax = quant(lo.life, 0.99) / q99 - 1;
    res.noiseRuns = { lo, hi };
    C.noise = { grade: grade(dMed > 0.04 && dMax < 0.5 * dMed, dMed > 0.02 && dMax < 0.8 * dMed), text: `D0 x0.5: median ${pct(dMed)}, 99th pct ${pct(dMax)}` };
    const gaps = [lo, base, hi].map((r) => tRef - mean(r.life));
    const gf = gaps.every((x) => x > 0) ? linfit([Math.log(0.5), 0, Math.log(2)], gaps.map(Math.log)) : { b: NaN };
    res.gapExp = gf.b;
    C.gap = { grade: grade(Math.abs(gf.b - 1) < 0.25, Math.abs(gf.b - 1) < 0.45), text: `gap ~ D0^${f2(gf.b)} (paper 1, SR 0.5)` };
    // Level 3: damage rate x0.7 for life
    const k = 0.7;
    const sl = run({}, (iv) => { iv.l3 = { on: true, t0: 0, factor: k }; }, 1.5);
    const rMed = quant(sl.life, 0.5) / med, rMax = quant(sl.life, 0.99) / q99;
    res.damageRun = sl;
    C.damage = { grade: grade(Math.abs(rMed * k - 1) < 0.1 && Math.abs(rMax * k - 1) < 0.1, rMed > 1.15 && rMax > 1.15), text: `theta x0.7: median x${f2(rMed)}, 99th pct x${f2(rMax)} (ideal x${f2(1 / k)})` };
    C.level1 = level1(run, base, med, 0.4, 0.5, 0.1);
  } else {
    const early = gompertz(L, 0.01, 0.4), late = gompertz(L, 0.6, 0.97);
    res.gompertz = early; res.late = late;
    const ratio = late.b / early.b;
    C.plateau = { grade: grade(early.b > 0 && ratio < 0.2, early.b > 0 && ratio < 0.4), text: `late/early log-mortality slope ${f2(ratio)}, plateau ${f2(mean(late.hz.m))}/${p0.unit}` };
    const alt = run({ eps0: p0.eps0 * 0.6 }, null, 1.8);
    const mA = mean(L), mB = mean(alt.life);
    const ks = ksDistance(L.map((x) => x / mA), alt.life.map((x) => x / mB));
    res.collapse = { alt, ks };
    C.collapse = { grade: grade(ks < 0.05, ks < 0.1), text: `|eps0| x0.6: mean x${f2(mB / mA)}, KS distance after rescaling ${f2(ks)}` };
    const rc = recoveryLaw(base, med * 1.6);
    res.recovery = rc;
    const tau = 1 / rc.meanRate;
    C.tacflat = { grade: grade(!(tau > 0) || tau > med, tau > 0.5 * med), text: rc.meanRate > 0 ? `correlation time ${f2(tau)} vs median life ${f2(med)} ${p0.unit}` : 'correlation grows (no restoring force)' };
    const lo = run({}, (iv) => { iv.l2 = { on: true, t0: 0, factor: 0.5 }; });
    const dMed = quant(lo.life, 0.5) / med - 1;
    res.noiseRuns = { lo };
    C.noiselog = { grade: grade(Math.abs(dMed) < 0.3, Math.abs(dMed) < 0.5), text: `D0 x0.5: median ${pct(dMed)}` };
    C.level1 = level1(run, base, med, 0.2, 0.4, 0.3, true);
  }
  return res;
}

const pct = (x) => (x >= 0 ? '+' : '') + (100 * x).toFixed(1) + '%';

// Short z0 treatment, then look at what is left of it afterwards.
function level1(run, base, med, fa, fb, fd, wantPersistent = false) {
  const t0 = fa * med, t1 = fb * med, tLater = t1 + fd * med;
  const tr = run({}, (iv) => { iv.l1 = { on: true, t0, t1, dJ: iv.l1.dJ }; });
  const dEnd = meanZAt(tr, t1 - 0.01 * med) - meanZAt(base, t1 - 0.01 * med);
  const dLater = meanZAt(tr, tLater) - meanZAt(base, tLater);
  const memory = dLater / dEnd;
  const gain = (mean(tr.life) - mean(base.life)) / (t1 - t0);
  const text = `${f2(100 * memory)}% of the z0 shift remains ${f2(tLater - t1)} after stopping; life gained per treated time ${f2(gain)}`;
  const g = wantPersistent ? grade(memory > 0.25 && gain > 0.1, memory > 0.25 || gain > 0.1) : grade(Math.abs(memory) < 0.15 && gain < 0.5, Math.abs(memory) < 0.35);
  return { grade: g, text, memory, gain, run: tr };
}

// One-at-a-time variant list: baseline plus each alternative on each axis.
export function variantList(regime) {
  const list = [{ axis: 'baseline', key: 'paper', label: 'Paper model (Eq. 1)', variant: { ...BASE_VARIANT } }];
  for (const axis of Object.keys(VARIANTS)) {
    for (const key of Object.keys(VARIANTS[axis])) {
      if (key === BASE_VARIANT[axis]) continue;
      if (regime === 'unstable' && (key === 'sr' || key === 'wall')) continue;
      list.push({ axis, key, label: VARIANTS[axis][key], variant: { ...BASE_VARIANT, [axis]: key } });
    }
  }
  return list;
}

export function runMatrix(preset, { n = 3000, seed = 11, onCell } = {}) {
  const regime = makeParams(preset).regime;
  const rows = [];
  for (const v of variantList(regime)) {
    const p = makeParams(preset, v.variant);
    const r = evaluateClaims(p, { n, seed });
    const row = { ...v, med: r.med, q99: r.q99, tMax: r.tMax, claims: r.claims };
    for (const c of Object.values(row.claims)) delete c.run;
    rows.push(row);
    if (onCell) onCell(row, rows.length);
  }
  return { preset, regime, rows, claimDefs: CLAIMS[regime] };
}
