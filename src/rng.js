// Small seeded RNG (mulberry32) with Gaussian and Poisson draws.
export class RNG {
  constructor(seed = 1) {
    this.s = seed >>> 0 || 1;
    this.spare = null;
  }
  u() {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  n() {
    if (this.spare !== null) {
      const v = this.spare;
      this.spare = null;
      return v;
    }
    let a, b, r;
    do {
      a = 2 * this.u() - 1;
      b = 2 * this.u() - 1;
      r = a * a + b * b;
    } while (r >= 1 || r === 0);
    const f = Math.sqrt((-2 * Math.log(r)) / r);
    this.spare = b * f;
    return a * f;
  }
  poisson(mean) {
    if (mean <= 0) return 0;
    if (mean > 30) return Math.max(0, Math.round(mean + Math.sqrt(mean) * this.n()));
    const L = Math.exp(-mean);
    let k = 0;
    let p = 1;
    do {
      k++;
      p *= this.u();
    } while (p > L);
    return k - 1;
  }
  int(n) {
    return Math.floor(this.u() * n);
  }
}
