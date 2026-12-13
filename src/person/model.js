// One human following Eq. 1 with the 'human' preset, plus discrete shocks.
// A shock is an instant kick to z0 and/or a sustained stress force J for some weeks.
import { PRESETS } from '../aging/model.js';
import { RNG } from '../rng.js';

export const H = PRESETS.human;
export const WK = 1 / 52;
export const DT = 0.002;

export const geom = (t, J = 0) => {
  const Z = H.theta * t, eps = H.eps0 - H.lamP * Z, h = H.lam * Z + H.J0 + J;
  const disc = eps * eps - 4 * H.g * h, ok = eps > 0 && disc > 0, r = ok ? Math.sqrt(disc) : 0;
  return { Z, eps, h, ok, rate: r, zw: ok ? (eps - r) / (2 * H.g) : NaN, zb: ok ? (eps + r) / (2 * H.g) : NaN };
};
export const U = (z, t, J = 0) => { const q = geom(t, J); return 0.5 * q.eps * z * z - (H.g * z * z * z) / 3 - q.h * z; };
export const drift = (z, t, J) => { const q = geom(t, J); return -q.eps * z + H.g * z * z + q.h; };
export const Z_DEAD = 2.5 * (H.eps0 / H.g);
export const TMAX = (() => { let t = 0; while (geom(t).ok) t += 0.01; return t; })();
const g40 = geom(40);
export const SIG40 = Math.sqrt(H.D0 / g40.rate);   // spread of z0 at age 40: the unit for kicks
export const J40 = SIG40 * g40.rate;               // force that would shift a 40-year-old by one such unit

// Magnitudes are assumptions, chosen so that the shocks are harmless at 40 and often fatal late in life.
export const SHOCKS = {
  stumble: { label: 'Fall, no injury', kick: 2, J: 0, weeks: 0 },
  hip: { label: 'Fall with hip fracture', kick: 2.5, J: 0.45, weeks: 8 },
  flu: { label: 'Infection (2 weeks)', kick: 0, J: 0.9, weeks: 2 },
  surgery: { label: 'Major surgery', kick: 3.5, J: 0.3, weeks: 4 },
};

// Noise-free response to a shock at age t0 starting from the well: trace and recovery time (weeks).
export function meanResponse(t0, sh, sev) {
  const q0 = geom(t0);
  let z = q0.zw + sh.kick * sev * SIG40, t = t0;
  const tJ = t0 + sh.weeks * WK, J = sh.J * sev * J40, x = [], y = [];
  let ref = null, rec = Infinity, fatal = false;
  while (t < t0 + 3) {
    const on = t < tJ, q = geom(t);
    if (!q.ok) break;
    if (!on && ref === null) ref = z - q.zw;
    if (!on && rec === Infinity && z - q.zw <= ref / Math.E) rec = (t - tJ) * 52;
    if (x.length < 1 || t - t0 >= x.length * WK * 0.25) { x.push((t - t0) * 52); y.push(z); }
    z += drift(z, t, on ? J : 0) * DT;
    t += DT;
    if (z > Z_DEAD) { fatal = true; x.push((t - t0) * 52); y.push(z); break; }
  }
  if (fatal || ref <= 0) rec = fatal ? Infinity : 0;
  return { x, y, rec, fatal };
}

// Probability of dying within a year of the shock (and with no shock), by age.
export function fatality(sh, sev, { n = 300, ages, seed = 5 } = {}) {
  ages = ages || Array.from({ length: 18 }, (_, i) => 30 + 5 * i);
  const r = new RNG(seed), sq = Math.sqrt(2 * H.D0 * DT), out = { ages, shock: [], base: [] };
  for (const a of ages) {
    const q0 = geom(a), dead = [0, 0];
    for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) {
      let z = q0.zw + Math.sqrt(H.D0 / q0.rate) * r.n() * 0.8 + (k ? sh.kick * sev * SIG40 : 0), t = a;
      const tJ = a + (k ? sh.weeks * WK : 0), J = sh.J * sev * J40;
      while (t < a + 1) { z += drift(z, t, t < tJ ? J : 0) * DT + sq * r.n(); t += DT; if (z > Z_DEAD) { dead[k]++; break; } }
    }
    out.base.push(dead[0] / n); out.shock.push(dead[1] / n);
  }
  return out;
}

// What z0 looks like in measurable terms. Illustrative mapping only: Pyrkov et al. 2021 build DOSI
// from a complete blood count and find the same dynamics in daily steps; their weights are not used here.
const ZW20 = geom(20).zw;
export const vitals = (z) => {
  const d = (z - ZW20) / SIG40;
  return { dosi: d, steps: 9000 * Math.exp(-0.35 * d), rdw: 13 + 0.45 * d, nlr: 1.8 * Math.exp(0.16 * d) };
};
