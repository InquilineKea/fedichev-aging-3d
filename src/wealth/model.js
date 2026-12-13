// Sugarscape (Epstein & Axtell), the model Beinhocker opens "The Origin of Wealth" with,
// with switchable rules and an optional Fedichev-Gruber aging rule per agent.
import { RNG } from '../rng.js';
import { PRESETS } from '../aging/model.js';
import { linfit } from '../aging/analysis.js';

export const RULE_DEFS = {
  goods: { label: 'Goods', options: { 1: 'Sugar only', 2: 'Sugar + spice' } },
  trade: { label: 'Trade (bilateral barter)', options: { off: 'Off', on: 'On' } },
  repro: { label: 'Population', options: { replace: 'Replace the dead (no heredity)', evolve: 'Reproduce with mutation', none: 'No births' } },
  inherit: { label: 'Inheritance', options: { off: 'Off', on: 'Wealth passes to children' } },
  tax: { label: 'Wealth tax, redistributed', options: { 0: 'None', 0.02: '2% per tick', 0.1: '10% per tick' } },
  seasons: { label: 'Environment', options: { off: 'Constant growback', on: 'Seasons (N/S alternate)', scarce: 'Scarce (slow growback)' } },
  aging: { label: 'Death rule', options: { fixed: 'Fixed random lifespan (classic)', stable: 'Fedichev stable regime', unstable: 'Fedichev unstable regime', none: 'Starvation only' } },
};
export const BASE_RULES = { goods: '2', trade: 'off', repro: 'replace', inherit: 'off', tax: '0', seasons: 'off', aging: 'fixed' };

const SIZE = 50;
const AG = {
  // per-tick aging parameters; one tick = one year (stable) or 1/3 day (unstable)
  stable: { ...PRESETS.stable, sub: 20, dt: 0.05, zD: 20, tick: 1 },
  unstable: { ...PRESETS.unstable, sub: 4, dt: 1 / 12, zD: 1, tick: 1 / 3 },
};

export class Sugarscape {
  constructor(rules = {}, { seed = 1, pop = 400 } = {}) {
    this.rules = { ...BASE_RULES, ...rules };
    this.rng = new RNG(seed);
    this.size = SIZE;
    this.tick = 0;
    this.cap = [new Float32Array(SIZE * SIZE), new Float32Array(SIZE * SIZE)];
    this.lvl = [new Float32Array(SIZE * SIZE), new Float32Array(SIZE * SIZE)];
    this.occ = new Int32Array(SIZE * SIZE).fill(-1);
    const peak = (x, y, cx, cy) => {
      const dx = Math.min(Math.abs(x - cx), SIZE - Math.abs(x - cx)), dy = Math.min(Math.abs(y - cy), SIZE - Math.abs(y - cy));
      return Math.max(0, 4 - Math.floor(Math.hypot(dx, dy) / 5));
    };
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      this.cap[0][i] = Math.max(peak(x, y, 37, 12), peak(x, y, 12, 37));
      this.cap[1][i] = Math.max(peak(x, y, 12, 12), peak(x, y, 37, 37));
      this.lvl[0][i] = this.cap[0][i]; this.lvl[1][i] = this.cap[1][i];
    }
    this.agents = [];
    this.nextId = 0;
    this.deaths = []; // { age, cause, wealth }
    this.prices = [];
    this.volume = 0;
    this.history = [];
    for (let k = 0; k < pop; k++) this.spawn();
  }

  get two() { return this.rules.goods === '2' || this.rules.trade === 'on'; }

  freeCell() {
    for (let k = 0; k < 200; k++) { const i = this.rng.int(SIZE * SIZE); if (this.occ[i] < 0) return i; }
    return -1;
  }

  spawn(parent) {
    const r = this.rng;
    let cell = -1;
    if (parent) {
      const { x, y } = parent;
      const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ((y + dy + SIZE) % SIZE) * SIZE + ((x + dx + SIZE) % SIZE)).filter((i) => this.occ[i] < 0);
      if (!nb.length) return null;
      cell = nb[r.int(nb.length)];
    } else cell = this.freeCell();
    if (cell < 0) return null;
    const mut = (v, lo, hi) => (r.u() < 0.15 ? Math.min(hi, Math.max(lo, v + (r.u() < 0.5 ? -1 : 1))) : v);
    const a = {
      id: this.nextId++, x: cell % SIZE, y: Math.floor(cell / SIZE),
      vision: parent ? mut(parent.vision, 1, 8) : 1 + r.int(6),
      m: parent ? [mut(parent.m[0], 1, 4), mut(parent.m[1], 1, 4)] : [1 + r.int(4), 1 + r.int(4)],
      w: [0, 0], age: 0, maxAge: 60 + r.int(41), z: 0, Z: 0, parent: parent || null, kids: [], alive: true,
    };
    if (parent) {
      for (let g = 0; g < 2; g++) { a.w[g] = parent.w[g] / 2; parent.w[g] /= 2; }
      parent.kids.push(a);
    } else a.w = [5 + r.int(21), 5 + r.int(21)];
    a.w0 = a.w[0] + a.w[1];
    this.occ[cell] = a.id;
    this.agents.push(a);
    return a;
  }

  welfare(a, s, p) {
    if (!this.two) return s;
    const mt = a.m[0] + a.m[1];
    return Math.pow(Math.max(s, 1e-9), a.m[0] / mt) * Math.pow(Math.max(p, 1e-9), a.m[1] / mt);
  }
  wealth(a) { return this.two ? a.w[0] + a.w[1] : a.w[0]; }
  mrs(a) { return (a.w[1] / a.m[1]) / (a.w[0] / a.m[0]); }

  move(a) {
    const r = this.rng;
    let best = a.y * SIZE + a.x, bestW = this.welfare(a, a.w[0] + this.lvl[0][best], a.w[1] + this.lvl[1][best]), bestD = 0;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let k = 3; k > 0; k--) { const j = r.int(k + 1); [dirs[k], dirs[j]] = [dirs[j], dirs[k]]; }
    for (const [dx, dy] of dirs) for (let d = 1; d <= a.vision; d++) {
      const i = ((a.y + dy * d + SIZE * 8) % SIZE) * SIZE + ((a.x + dx * d + SIZE * 8) % SIZE);
      if (this.occ[i] >= 0) continue;
      const w = this.welfare(a, a.w[0] + this.lvl[0][i], a.w[1] + this.lvl[1][i]);
      if (w > bestW + 1e-12 || (Math.abs(w - bestW) <= 1e-12 && d < bestD)) { best = i; bestW = w; bestD = d; }
    }
    this.occ[a.y * SIZE + a.x] = -1;
    a.x = best % SIZE; a.y = Math.floor(best / SIZE);
    this.occ[best] = a.id;
    a.w[0] += this.lvl[0][best]; this.lvl[0][best] = 0;
    if (this.two) { a.w[1] += this.lvl[1][best]; this.lvl[1][best] = 0; }
  }

  tradePair(a, b) {
    for (let k = 0; k < 8; k++) {
      const ma = this.mrs(a), mb = this.mrs(b);
      if (!(ma > 0) || !(mb > 0) || Math.abs(Math.log(ma / mb)) < 0.02) return;
      const price = Math.sqrt(ma * mb); // spice per sugar
      const buyer = ma > mb ? a : b, seller = ma > mb ? b : a; // buyer wants sugar
      const ds = price > 1 ? 1 : 1 / price, dp = price > 1 ? price : 1;
      if (seller.w[0] - ds <= 0 || buyer.w[1] - dp <= 0) return;
      const wb = this.welfare(buyer, buyer.w[0] + ds, buyer.w[1] - dp), ws = this.welfare(seller, seller.w[0] - ds, seller.w[1] + dp);
      if (wb <= this.welfare(buyer, buyer.w[0], buyer.w[1]) || ws <= this.welfare(seller, seller.w[0], seller.w[1])) return;
      const nb = ((buyer.w[1] - dp) / buyer.m[1]) / ((buyer.w[0] + ds) / buyer.m[0]);
      const ns = ((seller.w[1] + dp) / seller.m[1]) / ((seller.w[0] - ds) / seller.m[0]);
      if (nb < ns) return; // would cross
      buyer.w[0] += ds; buyer.w[1] -= dp; seller.w[0] -= ds; seller.w[1] += dp;
      this.prices.push(price); this.volume++;
    }
  }

  // Fedichev-Gruber Eq. 1 per agent; hunger enters as a stress force J (environment -> z0).
  ageStep(a, mode) {
    const q = AG[mode], r = this.rng;
    const reserve = Math.min(a.w[0] / a.m[0], this.two ? a.w[1] / a.m[1] : Infinity);
    const hunger = Math.max(0, 1 - reserve / 8);
    const zS = q.eps0 > 0 ? q.eps0 / q.g : q.zD;
    const J = 0.1 * hunger * zS * Math.abs(q.eps0);
    const sq = Math.sqrt(2 * q.D0 * q.dt);
    for (let k = 0; k < q.sub; k++) {
      a.Z += q.theta * q.dt;
      a.z += (-(q.eps0 - q.lamP * a.Z) * a.z + q.g * a.z * a.z + q.lam * a.Z + J) * q.dt + sq * r.n();
      if (q.zFloor !== undefined && a.z < q.zFloor) a.z = 2 * q.zFloor - a.z;
      if (a.z > q.zD) return true;
    }
    return false;
  }

  kill(a, cause) {
    a.alive = false;
    this.occ[a.y * SIZE + a.x] = -1;
    this.deaths.push({ age: a.age, cause, wealth: this.wealth(a), t: this.tick });
    if (this.rules.inherit === 'on') {
      const heirs = a.kids.filter((k) => k.alive);
      for (const h of heirs) for (let g = 0; g < 2; g++) h.w[g] += a.w[g] / heirs.length;
    }
  }

  step() {
    const R = this.rules, r = this.rng, two = this.two;
    this.tick++;
    // growback
    const season = Math.floor(this.tick / 50) % 2;
    for (let g = 0; g < (two ? 2 : 1); g++) for (let i = 0; i < SIZE * SIZE; i++) {
      let rate = 1;
      if (R.seasons === 'on') rate = (Math.floor(i / SIZE) < SIZE / 2) === (season === 0) ? 1 : 0.125;
      else if (R.seasons === 'scarce') rate = 0.25;
      this.lvl[g][i] = Math.min(this.cap[g][i], this.lvl[g][i] + rate);
    }
    const ag = this.agents;
    for (let k = ag.length - 1; k > 0; k--) { const j = r.int(k + 1); [ag[k], ag[j]] = [ag[j], ag[k]]; }
    this.volume = 0; this.prices.length = 0;
    const byId = two && R.trade === 'on' ? new Map(ag.map((a) => [a.id, a])) : null;
    for (const a of ag) {
      if (!a.alive) continue;
      this.move(a);
      if (byId) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const o = this.occ[((a.y + dy + SIZE) % SIZE) * SIZE + ((a.x + dx + SIZE) % SIZE)];
        const b = o >= 0 ? byId.get(o) : null;
        if (b && b.alive) this.tradePair(a, b);
      }
      a.w[0] -= a.m[0]; if (two) a.w[1] -= a.m[1];
      a.age++;
      if (a.w[0] <= 0 || (two && a.w[1] <= 0)) { a.w[0] = Math.max(a.w[0], 0); a.w[1] = Math.max(a.w[1], 0); this.kill(a, 'starve'); continue; }
      if (R.aging === 'fixed' ? a.age >= a.maxAge : R.aging !== 'none' && this.ageStep(a, R.aging)) { this.kill(a, 'age'); continue; }
    }
    // tax and equal redistribution
    const tax = Number(R.tax);
    if (tax > 0) {
      const live = ag.filter((a) => a.alive);
      for (let g = 0; g < 2; g++) {
        let pot = 0;
        for (const a of live) { const d = a.w[g] * tax; a.w[g] -= d; pot += d; }
        for (const a of live) a.w[g] += pot / live.length;
      }
    }
    // births
    const dead = ag.length - ag.reduce((s, a) => s + (a.alive ? 1 : 0), 0);
    if (R.repro === 'evolve') {
      for (const a of ag.slice()) if (a.alive && a.age >= 12 && this.wealth(a) > Math.max(40, 1.5 * a.w0) && (!two || (a.w[0] > 10 && a.w[1] > 10))) this.spawn(a);
    }
    this.agents = this.agents.filter((a) => a.alive);
    if (R.repro === 'replace') for (let k = 0; k < dead; k++) this.spawn();
    if (this.tick % 5 === 0) this.history.push(this.stats());
  }

  stats() {
    const w = this.agents.map((a) => this.wealth(a)).sort((a, b) => a - b), n = w.length;
    let sum = 0, cum = 0;
    for (let i = 0; i < n; i++) { sum += w[i]; cum += (i + 1) * w[i]; }
    const gini = n && sum > 0 ? (2 * cum) / (n * sum) - (n + 1) / n : 0;
    let top = 0;
    for (let i = Math.floor(0.9 * n); i < n; i++) top += w[i];
    const lp = this.prices.map(Math.log), mp = lp.reduce((a, b) => a + b, 0) / (lp.length || 1);
    const avg = (f) => this.agents.reduce((s, a) => s + f(a), 0) / (n || 1);
    return {
      t: this.tick, pop: n, gini, top10: sum > 0 ? top / sum : 0, meanW: n ? sum / n : 0,
      vision: avg((a) => a.vision), metab: avg((a) => a.m[0] + (this.two ? a.m[1] : 0)),
      price: lp.length ? Math.exp(mp) : NaN, priceSd: lp.length > 1 ? Math.sqrt(lp.reduce((s, x) => s + (x - mp) ** 2, 0) / lp.length) : NaN,
      volume: this.volume,
    };
  }
}

// Headless run for the ruleset sweep; averages over the final third.
export function runRules(rules, { ticks = 600, seed = 3 } = {}) {
  const s = new Sugarscape(rules, { seed });
  for (let i = 0; i < ticks && s.agents.length > 0; i++) s.step();
  const h = s.history.filter((x) => x.t > (2 * ticks) / 3);
  const m = (k) => { const v = h.map((x) => x[k]).filter(Number.isFinite); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN; };
  const d = s.deaths.filter((x) => x.t > ticks / 3);
  const hz = ageHazard(d);
  const fit = linfit(hz.t, hz.m.map(Math.log), hz.w);
  return {
    pop: m('pop'), gini: m('gini'), top10: m('top10'), meanW: m('meanW'), vision: m('vision'), metab: m('metab'), priceSd: m('priceSd'), volume: m('volume'),
    starve: d.length ? d.filter((x) => x.cause === 'starve').length / d.length : NaN,
    life: d.length ? d.reduce((a, x) => a + x.age, 0) / d.length : NaN,
    nAged: d.filter((x) => x.cause === 'age').length, gompR2: fit.r2, mrdt: Math.LN2 / fit.b, extinct: s.agents.length === 0,
  };
}

// Hazard of death by aging, treating starvation as censoring.
export function ageHazard(deaths, bins = 12) {
  const ages = deaths.filter((d) => d.cause === 'age').map((d) => d.age).sort((a, b) => a - b);
  const out = { t: [], m: [], w: [] };
  if (ages.length < 40) return out;
  const lo = ages[Math.floor(0.02 * ages.length)], hi = ages[Math.floor(0.95 * ages.length)], h = Math.max(1, (hi - lo) / bins);
  for (let k = 0; k < bins; k++) {
    const a = lo + k * h, b = a + h;
    let risk = 0, ev = 0;
    for (const d of deaths) { if (d.age >= a) risk++; if (d.cause === 'age' && d.age >= a && d.age < b) ev++; }
    if (risk >= 20 && ev >= 2 && ev < risk) { out.t.push(a + h / 2); out.m.push(-Math.log(1 - ev / risk) / h); out.w.push(ev); }
  }
  return out;
}
