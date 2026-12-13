// Minimal aging model of Fedichev & Gruber (Eq. 1) plus switchable variants.
//
//   dz0/dt = -eps(Z) z0 + g z0^2 + lam Z + J0 + f0(t),   <f0 f0> = 2 D0 delta
//   dZ/dt  = theta,     eps(Z) = eps0 - lamP Z
//
// Death = irreversible escape of z0 past the barrier (z0 > zDeath).
// Every variant changes exactly one ingredient so its effect can be isolated.
import { RNG } from '../rng.js';

export const VARIANTS = {
  rep: {
    reduced: 'Reduced Langevin (paper Eq. 1)',
    micro: 'Micro: fast modes + discrete damage sites',
    sr: 'Saturating removal (Karin-Alon comparator)',
  },
  damage: {
    linear: 'Linear dZ/dt = theta (paper)',
    poisson: 'Poisson jumps (per-individual Z)',
    saturating: 'Saturating (finite sites)',
    accelerating: 'Self-accelerating (damage begets damage)',
    feedback: 'Stress feedback (rate rises with z0)',
  },
  noise: {
    white: 'Additive white (paper)',
    colored: 'Coloured (OU, finite memory)',
    multiplicative: 'Multiplicative (grows with |z0|)',
    heavy: 'Heavy-tailed (rare large shocks)',
  },
  shape: {
    quadratic: 'Quadratic g z^2 (paper)',
    cubic: 'Cubic g3 z^3 (symmetric, two-sided)',
    wall: 'Linear + fixed failure threshold',
  },
  env: {
    constant: 'Constant (paper)',
    seasonal: 'Periodic stress J0(t)',
    extrinsic: 'Extrinsic age-independent mortality',
    hetero: 'Individual heterogeneity (eps0, theta)',
    fluct: 'Fluctuating noise level (good/bad epochs)',
  },
};

export const BASE_VARIANT = { rep: 'reduced', damage: 'linear', noise: 'white', shape: 'quadratic', env: 'constant' };

// Presets are illustrative, not fitted. Time unit: years (stable), days (unstable).
export const PRESETS = {
  stable: {
    label: 'Stable (human-like)',
    unit: 'yr',
    eps0: 8, lamP: 1, theta: 8 / 120, g: 1, lam: 0.008, J0: 0, D0: 1.48,
    tEnd: 150, dt: 0.01, regime: 'stable',
  },
  human: {
    // Tuned to the human numbers quoted in the paper: tmax 120 yr, median about 78 yr,
    // mortality doubling about 8 yr. Recovery time at 40 comes out at 6 weeks (paper: about 4).
    label: 'Human (tuned to the paper\'s human numbers)',
    unit: 'yr',
    eps0: 11, lamP: 1, theta: 0.0492, g: 1, lam: 1.1, J0: 0, D0: 13.68,
    tEnd: 130, dt: 0.005, regime: 'stable',
  },
  unstable: {
    label: 'Unstable (fly/worm-like)',
    unit: 'd',
    // zFloor: reflecting floor at the youthful state (z0 is a non-negative stress load).
    eps0: -0.1, lamP: 1, theta: 0.0005, g: 0.05, lam: 0, J0: 0, D0: 0.01,
    tEnd: 100, dt: 0.02, regime: 'unstable', zDeath: 1, zFloor: 0,
  },
  negligible: {
    label: 'Negligible senescence (low noise)',
    unit: 'yr',
    eps0: 8, lamP: 1, theta: 8 / 120, g: 1, lam: 0.008, J0: 0, D0: 0.3,
    tEnd: 150, dt: 0.01, regime: 'stable',
  },
};

export const NO_IV = {
  l1: { on: false, t0: 40, t1: 50, dJ: -0.15 },
  l2: { on: false, t0: 40, factor: 0.5 },
  l3: { on: false, t0: 40, factor: 0.5 },
};

export function makeParams(preset = 'stable', variant = {}, over = {}) {
  const p = { ...PRESETS[preset], preset, variant: { ...BASE_VARIANT, ...variant }, iv: JSON.parse(JSON.stringify(NO_IV)), ...over };
  return p;
}

// Damage level at which the linear restoring force vanishes.
export function zCrit(p) {
  return p.eps0 > 0 ? p.eps0 / p.lamP : Infinity;
}

// Mean-field damage rate for a given law (z-feedback evaluated at z = 0).
function damageRate(p, Z, z) {
  const Zc = p.eps0 > 0 ? p.eps0 / p.lamP : Math.abs(p.eps0) / p.lamP;
  switch (p.variant.damage) {
    case 'saturating': return p.theta * Math.max(0, 1 - Z / (1.5 * Zc));
    case 'accelerating': return p.theta * (1 + (2 * Z) / Zc);
    case 'feedback': return p.theta * (1 + 4 * Math.max(0, z) / zScale(p));
    default: return p.theta;
  }
}

// Natural scale of z0: distance from the well to the barrier at birth.
export function zScale(p) {
  if (p.variant.rep === 'sr') return SR.Xc;
  if (p.eps0 > 0 && p.g > 0) return p.eps0 / p.g;
  return p.zDeath || 1;
}

export function zDeath(p) {
  if (p.variant.rep === 'sr') return SR.Xc;
  if (p.zDeath) return p.zDeath;
  return 2.5 * zScale(p);
}

// Age at which the youthful fixed point disappears along the mean damage trajectory:
// saddle-node (eps^2 = 4 g h) for the quadratic model, eps = 0 otherwise.
export function tMax(p) {
  if (p.variant.rep === 'sr') return p.eps0 > 0 ? srOf(p).tc : Infinity;
  if (p.eps0 <= 0) return Infinity;
  const micro = p.variant.rep === 'micro';
  let Z = 0, t = 0;
  const dt = p.dt * 5;
  const mult = p.iv && p.iv.l3.on ? p.iv.l3 : null;
  while (t < 20 * p.tEnd) {
    const eps = p.eps0 * (micro ? 1 - MICRO_COUP : 1) - p.lamP * Z;
    const h = p.lam * Z + p.J0;
    if (eps <= 0) return t;
    if (p.variant.shape === 'quadratic' && eps * eps <= 4 * p.g * h) return t;
    let r = micro ? microRate(p, t) : damageRate(p, Z, 0);
    if (mult && t >= mult.t0) r *= mult.factor;
    Z += r * dt;
    t += dt;
  }
  return Infinity;
}

// Micro representation: site classes with log-spread flip rates; each site flips once,
// so damage saturates. Fast modes renormalise the restoring force by MICRO_RENORM.
const MICRO_CLASSES = [0.25, 0.5, 1, 2, 4];
const MICRO_COUP = 0.6 * 0.8 * (1 / 6 + 1 / 11 + 1 / 16);
const microCache = new Map();
function microK0(p) {
  const key = p.eps0 + '|' + p.lamP + '|' + p.theta;
  if (microCache.has(key)) return microCache.get(key);
  const Zc = Math.abs(p.eps0) / p.lamP, cap = (3 * Zc) / MICRO_CLASSES.length;
  const target = (p.eps0 > 0 ? 1 - MICRO_COUP : 1) * Zc, tc = Zc / p.theta;
  const Zat = (k0) => MICRO_CLASSES.reduce((a, m) => a + cap * (1 - Math.exp(-k0 * m * tc)), 0);
  let lo = 0, hi = 50 / tc;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (Zat(mid) < target) lo = mid; else hi = mid; }
  microCache.set(key, lo);
  return lo;
}
function microRate(p, t) {
  const Zc = Math.abs(p.eps0) / p.lamP, cap = (3 * Zc) / MICRO_CLASSES.length, k0 = microK0(p);
  let r = 0;
  for (const m of MICRO_CLASSES) r += cap * k0 * m * Math.exp(-k0 * m * t);
  return r;
}

// Saturating-removal comparator, rescaled to share tMax and time unit with the preset:
// dx = (eta t - beta x/(kappa+x)) dt + sqrt(2 e) dW, death at x > Xc, critical age tc = beta/eta.
export const SR = { Xc: 17, kappa: 0.5 };
function srOf(p) {
  const tc = zCrit(p) / p.theta; // same critical age as the reduced model
  const beta = (p.srBeta ?? 27) * Math.abs(p.eps0); // removal capacity sets the fast timescale
  const eta = beta / tc;
  const e = (p.D0 / (0.0231 * p.eps0 * p.eps0)) * (p.srE ?? 29) * Math.abs(p.eps0);
  return { tc, beta, eta, e };
}

// Effective potential U(z; Z) for the reduced model (used for the 3D surface).
export function potential(p, z, Z, J) {
  const eps = p.eps0 - p.lamP * Z;
  const h = p.lam * Z + (J ?? p.J0);
  switch (p.variant.shape) {
    case 'cubic': return 0.5 * eps * z * z - 0.25 * g3(p) * z * z * z * z - h * z;
    case 'wall': return 0.5 * eps * z * z - h * z;
    default: return 0.5 * eps * z * z - (p.g * z * z * z) / 3 - h * z;
  }
}
function g3(p) {
  const s = zScale(p);
  return Math.abs(p.eps0) / (s * s);
}

// Mean-field damage Z(t) on m+1 equally spaced ages (for drawing the landscape).
export function meanPath(p, m = 100) {
  const out = new Float64Array(m + 1), micro = p.variant.rep === 'micro';
  const sub = 20, dt = p.tEnd / m / sub;
  let Z = 0, t = 0;
  for (let i = 1; i <= m; i++) {
    for (let k = 0; k < sub; k++) { Z += (micro ? microRate(p, t) : damageRate(p, Z, 0)) * dt; t += dt; }
    out[i] = Z;
  }
  return out;
}

// Landscape height for any representation (z = state, Z = mean damage, t = age).
export function surfaceU(p, z, Z, t) {
  if (p.variant.rep === 'sr') {
    const s = srOf(p), x = Math.max(z, 0);
    return (-s.eta * t * x + s.beta * (x - SR.kappa * Math.log(1 + x / SR.kappa))) / s.beta;
  }
  if (p.variant.rep === 'micro') return potential({ ...p, eps0: p.eps0 * (p.eps0 > 0 ? 1 - MICRO_COUP : 1) }, z, Z);
  return potential(p, z, Z);
}

export class Cohort {
  constructor(p, n, seed = 1) {
    this.p = p;
    this.n = n;
    this.rng = new RNG(seed);
    this.envRng = new RNG(seed * 7919 + 13);
    this.t = 0;
    this.z = new Float64Array(n);
    this.Z = new Float64Array(n);
    this.alive = new Uint8Array(n).fill(1);
    this.death = new Float64Array(n).fill(NaN);
    this.nAlive = n;
    this.col = new Float64Array(n); // coloured-noise state
    this.y = p.variant.rep === 'micro' ? new Float64Array(n * 3) : null; // fast modes
    this.e0 = new Float64Array(n);
    this.th = new Float64Array(n);
    const het = p.variant.env === 'hetero';
    const r = this.rng;
    const sig0 = p.eps0 > 0 ? Math.sqrt(p.D0 / p.eps0) : Math.sqrt(p.D0 / Math.abs(p.eps0)) * 0.3;
    const sr = p.variant.rep === 'sr';
    for (let i = 0; i < n; i++) {
      this.e0[i] = p.eps0 * (het ? Math.exp(0.12 * r.n()) : 1);
      this.th[i] = het ? Math.exp(0.12 * r.n()) : 1; // individual damage-rate multiplier
      this.z[i] = sr ? Math.abs(0.3 * r.n()) : sig0 * r.n();
    }
    this.epoch = 1; // fluctuating-environment noise multiplier
    this.zD = zDeath(p);
    this.zS = zScale(p);
    this.sr = sr ? srOf(p) : null;
    this.floor = sr ? 0 : p.zFloor ?? -Infinity;
    if (this.floor > -Infinity) for (let i = 0; i < n; i++) if (this.z[i] < this.floor) this.z[i] = 2 * this.floor - this.z[i];
  }

  // Current intervention-adjusted global parameters.
  mods() {
    const { iv } = this.p, t = this.t;
    return {
      dJ: iv.l1.on && t >= iv.l1.t0 && t < iv.l1.t1 ? iv.l1.dJ : 0,
      dMul: iv.l2.on && t >= iv.l2.t0 ? iv.l2.factor : 1,
      thMul: iv.l3.on && t >= iv.l3.t0 ? iv.l3.factor : 1,
    };
  }

  step() {
    const p = this.p, v = p.variant, dt = p.dt, r = this.rng, n = this.n;
    const { dJ, dMul, thMul } = this.mods();
    const t = this.t;
    let D = p.D0 * dMul;
    let J = p.J0 + dJ * this.zS * Math.abs(p.eps0);
    let mu0 = 0;
    if (v.env === 'seasonal') J += 0.12 * this.zS * Math.abs(p.eps0) * Math.sin((2 * Math.PI * t) / (p.tEnd / 27));
    if (v.env === 'extrinsic') mu0 = 0.35 / p.tEnd;
    if (v.env === 'fluct') {
      if (this.envRng.u() < dt / (p.tEnd / 30)) this.epoch = this.epoch === 1 ? 2.2 : 1;
      D *= this.epoch === 1 ? 0.7 : 2.2 * 0.7;
    }
    const sq = Math.sqrt(2 * D * dt);
    const Zc = Math.abs(p.eps0) / p.lamP;
    const tauC = 0.5 / Math.abs(p.eps0);
    const zD = this.zD, zS = this.zS;
    const micro = v.rep === 'micro', sr = this.sr;
    const mRate = micro ? microRate(p, t) * thMul : 0;
    const q = 0.02 * Zc; // Poisson quantum of damage
    const cg3 = g3(p);
    let alive = 0;
    for (let i = 0; i < n; i++) {
      if (!this.alive[i]) continue;
      let z = this.z[i], Z = this.Z[i];
      // ---- noise increment ----
      let dW;
      switch (v.noise) {
        case 'colored': {
          const c = this.col[i] + (-this.col[i] / tauC) * dt + (Math.sqrt(2 * D * dt) / tauC) * r.n();
          this.col[i] = c;
          dW = c * dt;
          break;
        }
        case 'multiplicative': dW = sq * Math.sqrt(0.5 + 2.5 * Math.abs(z) / zS) * r.n(); break;
        case 'heavy': {
          dW = sq * 0.7071 * r.n();
          const rate = 2 * Math.abs(p.eps0);
          if (r.u() < rate * dt) dW += Math.sqrt(D / rate) * r.n();
          break;
        }
        default: dW = sq * r.n();
      }
      if (sr) {
        // ---- saturating-removal comparator: z plays the role of damage x ----
        const eta = sr.eta * thMul;
        const prod = eta * t + dJ * sr.beta;
        z += (prod - (sr.beta * z) / (SR.kappa + z)) * dt + Math.sqrt(sr.e / p.D0) * dW;
        Z = prod;
      } else {
        // ---- damage ----
        if (micro) Z += q * r.poisson((mRate * this.th[i] * dt) / q);
        else if (v.damage === 'poisson') Z += q * r.poisson((p.theta * this.th[i] * thMul * dt) / q);
        else Z += this.th[i] * thMul * damageRate(p, Z, z) * dt;
        // ---- resilience mode ----
        const eps = this.e0[i] - p.lamP * Z;
        let f = -eps * z + p.lam * Z + J;
        if (v.shape === 'cubic') f += cg3 * z * z * z;
        else if (v.shape === 'quadratic') f += p.g * z * z;
        if (micro) {
          // three fast modes, linearly coupled to z0 and to each other via z0
          const y = this.y, b = i * 3;
          let c = 0;
          for (let k = 0; k < 3; k++) {
            const rate = Math.abs(p.eps0) * (6 + 5 * k);
            y[b + k] += (-rate * y[b + k] + 0.8 * Math.abs(p.eps0) * z) * dt + sq * r.n();
            c += y[b + k];
          }
          f += 0.6 * Math.abs(p.eps0) * c;
        }
        z += f * dt + dW;
      }
      if (z < this.floor) z = 2 * this.floor - z;
      const dead = v.shape === 'cubic' && !sr ? Math.abs(z) > zD : z > zD;
      if (dead || (mu0 > 0 && r.u() < mu0 * dt)) {
        this.alive[i] = 0;
        this.death[i] = t + dt;
      } else alive++;
      this.z[i] = z;
      this.Z[i] = Z;
    }
    this.nAlive = alive;
    this.t = t + dt;
  }
}

// Run a full cohort and record cross-sectional statistics on a regular age grid.
export function runCohort(p, { n = 3000, seed = 1, grid = 120, lagFrac = 0.004 } = {}) {
  const c = new Cohort(p, n, seed);
  const steps = Math.round(p.tEnd / p.dt);
  const every = Math.max(1, Math.round(steps / grid));
  const lagSteps = Math.max(1, Math.round(Math.min(lagFrac * p.tEnd, 0.3 / Math.abs(p.eps0)) / p.dt));
  const out = { t: [], nAlive: [], mean: [], vari: [], ac: [], lag: lagSteps * p.dt, meanZ: [] };
  let snap = null, snapStep = -1;
  for (let s = 0; s <= steps; s++) {
    if (s % every === 0) {
      let m = 0, k = 0, mZ = 0;
      for (let i = 0; i < n; i++) if (c.alive[i]) { m += c.z[i]; mZ += c.Z[i]; k++; }
      m /= k || 1;
      let v = 0;
      for (let i = 0; i < n; i++) if (c.alive[i]) v += (c.z[i] - m) ** 2;
      out.t.push(c.t); out.nAlive.push(k); out.mean.push(m); out.vari.push(k > 1 ? v / (k - 1) : NaN); out.meanZ.push(mZ / (k || 1));
      snap = Float64Array.from(c.z); snapStep = s;
      out.ac.push(NaN);
    }
    if (snap && s === snapStep + lagSteps) {
      // lag autocorrelation across individuals alive at both times
      let sa = 0, sb = 0, k = 0;
      for (let i = 0; i < n; i++) if (c.alive[i]) { sa += snap[i]; sb += c.z[i]; k++; }
      if (k > 20) {
        sa /= k; sb /= k;
        let ab = 0, aa = 0, bb = 0;
        for (let i = 0; i < n; i++) if (c.alive[i]) { const a = snap[i] - sa, b = c.z[i] - sb; ab += a * b; aa += a * a; bb += b * b; }
        out.ac[out.ac.length - 1] = ab / Math.sqrt(aa * bb);
      }
    }
    if (c.nAlive === 0) break;
    c.step();
  }
  out.life = Array.from(c.death, (d) => (Number.isNaN(d) ? p.tEnd : d)).sort((a, b) => a - b);
  out.censored = c.nAlive;
  out.finalZ = c.z;
  return out;
}
