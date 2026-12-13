// 3D Sugarscape: terrain = resource capacity, pillars = agents (height = wealth).
import * as THREE from 'three';
import { makeStage } from '../scene3d.js';
import { el, select, slider, chartBox, drawChart } from '../ui.js';
import { Sugarscape, RULE_DEFS, BASE_RULES, ageHazard } from './model.js';

const MAXA = 4000;

export function initWealth() {
  const S = { rules: { ...BASE_RULES }, seed: 1, speed: 2, paused: false, active: true };
  const stage = makeStage(document.getElementById('wealth-canvas'), { cam: [0, 30, 36], target: [0, 0, 0] });
  const N = 50, cell = 0.5;
  const terrain = new THREE.InstancedMesh(new THREE.BoxGeometry(cell * 0.96, 1, cell * 0.96), new THREE.MeshStandardMaterial({ roughness: 0.9 }), N * N);
  const agents = new THREE.InstancedMesh(new THREE.BoxGeometry(cell * 0.55, 1, cell * 0.55), new THREE.MeshStandardMaterial({ roughness: 0.4 }), MAXA);
  agents.frustumCulled = false;
  stage.scene.add(terrain, agents);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  let sim, topH, sweepWorker = null;

  function reset() {
    sim = new Sugarscape(S.rules, { seed: S.seed });
    topH = new Float32Array(N * N);
    for (let i = 0; i < N * N; i++) {
      const h = 0.1 + 0.45 * (sim.cap[0][i] + (sim.two ? sim.cap[1][i] : 0));
      topH[i] = h;
      M.compose(v.set(((i % N) - N / 2 + 0.5) * cell, h / 2, (Math.floor(i / N) - N / 2 + 0.5) * cell), q, sc.set(1, h, 1));
      terrain.setMatrixAt(i, M);
    }
    terrain.instanceMatrix.needsUpdate = true;
    document.getElementById('wealth-sweep-out').innerHTML = '';
    if (sweepWorker) { sweepWorker.terminate(); sweepWorker = null; }
    btn.disabled = false;
    bar.firstChild.style.width = '0';
  }

  function paint() {
    const two = sim.two;
    for (let i = 0; i < N * N; i++) {
      const s = sim.lvl[0][i] / 4, p = two ? sim.lvl[1][i] / 4 : 0;
      col.setRGB(0.1 + 0.85 * s + 0.55 * p, 0.12 + 0.7 * s + 0.1 * p, 0.14 + 0.05 * s + 0.75 * p);
      terrain.setColorAt(i, col);
    }
    terrain.instanceColor.needsUpdate = true;
    const A = sim.agents, fed = S.rules.aging === 'stable' || S.rules.aging === 'unstable', zD = S.rules.aging === 'stable' ? 20 : 1;
    agents.count = Math.min(MAXA, A.length);
    for (let k = 0; k < agents.count; k++) {
      const a = A[k], i = a.y * N + a.x, h = 0.25 + 0.7 * Math.log1p(sim.wealth(a) / 5);
      M.compose(v.set((a.x - N / 2 + 0.5) * cell, topH[i] + h / 2, (a.y - N / 2 + 0.5) * cell), q, sc.set(1, h, 1));
      agents.setMatrixAt(k, M);
      const f = Math.min(1, Math.max(0, fed ? a.z / (0.5 * zD) : a.age / 90));
      col.setHSL(0.55 - 0.55 * f, 0.9, 0.6);
      agents.setColorAt(k, col);
    }
    agents.instanceMatrix.needsUpdate = true;
    if (agents.instanceColor) agents.instanceColor.needsUpdate = true;
  }

  // ---------- controls ----------
  const C = document.getElementById('wealth-controls');
  C.append(el('h3', {}, 'Ruleset (amber = differs from classic)'));
  for (const [k, def] of Object.entries(RULE_DEFS)) select(C, def.label, def.options, S.rules[k], (val) => { S.rules[k] = val; reset(); }, BASE_RULES[k]);
  C.append(el('h3', {}, 'Run'));
  slider(C, 'Ticks per frame', { min: 1, max: 20, step: 1, value: S.speed, fmt: (x) => x }, (x) => { S.speed = x; });
  slider(C, 'Random seed', { min: 1, max: 50, step: 1, value: S.seed, fmt: (x) => x }, (x) => { S.seed = x; reset(); });
  const pause = el('button', { onclick: () => { S.paused = !S.paused; pause.textContent = S.paused ? 'Resume' : 'Pause'; } }, 'Pause');
  C.append(el('div', { class: 'btns' }, pause, el('button', { onclick: reset }, 'Restart')));
  C.append(el('p', { class: 'note' }, 'Agents see along the four grid directions, move to the best free cell, harvest, eat, and die when a store runs out. ',
    'With a Fedichev death rule each agent also carries z0 and damage Z (Eq. 1); hunger pushes z0 as a stress force, so the economy is the environment of the aging model.'));

  // ---------- charts ----------
  const R = document.getElementById('wealth-charts');
  const ch = { pop: chartBox(R, 'Population'), gini: chartBox(R, 'Inequality'), lor: chartBox(R, 'Lorenz curve (now)'), mort: chartBox(R, 'Mortality by age (log scale)'), evo: chartBox(R, 'Evolving traits'), price: chartBox(R, 'Trade price (spice per sugar)') };
  function drawCharts() {
    const H = sim.history, t = H.map((h) => h.t), g = (k) => H.map((h) => h[k]);
    const last = H[H.length - 1];
    drawChart(ch.pop.cv, { series: [{ x: t, y: g('pop'), color: '#58a6ff' }], yr: [0, null], xlabel: 'tick' });
    drawChart(ch.gini.cv, { series: [{ x: t, y: g('gini'), color: '#ff7b72' }, { x: t, y: g('top10'), color: '#e9c46a' }], yr: [0, 1], xlabel: 'tick' });
    if (last) ch.gini.setNote(`<span style="color:#ff7b72">Gini ${last.gini.toFixed(2)}</span>, <span style="color:#e9c46a">top 10% hold ${(100 * last.top10).toFixed(0)}%</span>`);
    const w = sim.agents.map((a) => sim.wealth(a)).sort((a, b) => a - b), tot = w.reduce((a, b) => a + b, 0) || 1;
    let c = 0;
    const lx = [0], ly = [0];
    w.forEach((x, i) => { c += x; lx.push((i + 1) / w.length); ly.push(c / tot); });
    drawChart(ch.lor.cv, { series: [{ x: [0, 1], y: [0, 1], color: '#444c56', width: 1 }, { x: lx, y: ly, color: '#3ddc84' }], xr: [0, 1], yr: [0, 1], xlabel: 'share of agents, poorest first' });
    const d = sim.deaths.slice(-6000), hz = ageHazard(d);
    drawChart(ch.mort.cv, { series: [{ x: hz.t, y: hz.m, color: '#58a6ff', pts: true }], logy: true, xlabel: 'age (ticks)' });
    const st = d.length ? d.filter((x) => x.cause === 'starve').length / d.length : 0;
    ch.mort.setNote(`aging deaths only; ${(100 * st).toFixed(0)}% of deaths are starvation`);
    drawChart(ch.evo.cv, { series: [{ x: t, y: g('vision'), color: '#bc8cff' }, { x: t, y: g('metab'), color: '#ff8a65' }], yr: [0, 8], xlabel: 'tick' });
    ch.evo.setNote('<span style="color:#bc8cff">mean vision</span>, <span style="color:#ff8a65">mean metabolism</span>');
    drawChart(ch.price.cv, { series: [{ x: t, y: g('price'), color: '#3ddc84' }, { x: t, y: g('priceSd'), color: '#6e7681' }], xlabel: 'tick' });
    ch.price.setNote(last && Number.isFinite(last.price) ? `<span style="color:#3ddc84">mean</span>, <span style="color:#6e7681">spread of log price ${last.priceSd.toFixed(2)}</span>` : 'trade is off');
  }

  // ---------- ruleset sweep ----------
  const B = document.getElementById('wealth-sweep');
  const bar = el('div', { class: 'bar' }, el('div')), out = el('div', { id: 'wealth-sweep-out' });
  const btn = el('button', { onclick: sweep }, 'Sweep: change one rule at a time');
  B.append(el('h3', {}, 'Ruleset sweep'), btn, bar, out, el('p', { class: 'note' }, 'Each row is 600 ticks, averaged over the last 200 and over 2 seeds. Arrows compare with the current ruleset.'));
  function sweep() {
    btn.disabled = true;
    out.innerHTML = '';
    const w = sweepWorker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data: d }) => {
      if (d.type === 'row') bar.firstChild.style.width = (100 * d.k) / d.total + '%';
      if (d.type === 'done') { btn.disabled = false; w.terminate(); sweepWorker = null; renderSweep(d.rows); }
    };
    w.postMessage({ rules: S.rules, seeds: [3, 4] });
  }
  function renderSweep(rows) {
    const base = rows[0].out, f = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '–');
    const cols = [['pop', 'Pop.', 0], ['gini', 'Gini', 2], ['top10', 'Top 10%', 2], ['meanW', 'Wealth', 0], ['life', 'Life', 0], ['starve', 'Starv.', 2], ['gompR2', 'Gomp. R²', 2]];
    const t = el('table');
    t.append(el('tr', {}, el('th', {}, 'Rule change'), cols.map(([, l]) => el('th', {}, l))));
    for (const r of rows) {
      if (r.tag === 'evOff') t.append(el('tr', { class: 'axis' }, el('td', { colspan: cols.length + 1 }, 'Paired runs with reproduction')));
      t.append(el('tr', {}, el('td', {}, r.label + (r.out.extinct ? ' (extinct)' : '')), cols.map(([k, , d]) => {
        const rel = (r.out[k] - base[k]) / (Math.abs(base[k]) || 1);
        return el('td', { class: 'num ' + (r === rows[0] || !(Math.abs(rel) > 0.05) ? '' : rel > 0 ? 'up' : 'dn') }, f(r.out[k], d));
      })));
    }
    const tag = (x) => rows.find((r) => r.tag === x).out;
    const eo = tag('evOff'), en = tag('evOn'), ei = tag('evInh'), ea = tag('evAge');
    const singles = rows.filter((r) => r.axis !== 'pairs' && Number.isFinite(r.out.gini));
    const v = (ok, text) => el('tr', {}, el('td', { class: 'g ' + (ok ? 'pass' : 'fail') }, ok ? 'holds' : 'breaks'), el('td', { class: 't' }, text));
    const c = el('table');
    c.append(
      v(singles.filter((r) => r.out.gini > 0.25).length >= 0.8 * singles.length, `Skewed wealth emerges from simple rules: Gini above 0.25 in ${singles.filter((r) => r.out.gini > 0.25).length} of ${singles.length} single-rule variants (range ${f(Math.min(...singles.map((r) => r.out.gini)))} to ${f(Math.max(...singles.map((r) => r.out.gini)))}).`),
      v(en.pop > 1.05 * eo.pop, `Trade raises carrying capacity: population ${f(eo.pop, 0)} without, ${f(en.pop, 0)} with trade.`),
      v(en.gini > eo.gini + 0.02, `Trade raises inequality: Gini ${f(eo.gini)} without, ${f(en.gini)} with trade.`),
      v(ei.gini > eo.gini + 0.02, `Inheritance raises inequality: Gini ${f(eo.gini)} without, ${f(ei.gini)} with inheritance.`),
      v(ea.gompR2 > 0.9, `Gompertz mortality survives inside an economy (Fedichev stable rule, hunger as stress): R² ${f(ea.gompR2)}, doubling ${f(ea.mrdt, 1)} ticks, ${f(100 * ea.starve, 0)}% starved.`),
    );
    out.innerHTML = '';
    t.className = 'sweep';
    out.append(t, el('h3', {}, 'Claims from the book, on this ruleset'), c);
  }

  document.getElementById('wealth-legend').innerHTML =
    '<i style="background:#e6c84a"></i>sugar<i style="background:#b04ad0"></i>spice (cell colour = current stock, height = capacity)' +
    '<br>Pillars = agents; height = wealth (log), colour = age, or z0 under a Fedichev death rule (blue young/healthy → red old/stressed).';

  const hud = document.getElementById('wealth-hud');
  let frame = 0;
  function tick() {
    requestAnimationFrame(tick);
    if (!S.active) return;
    if (!S.paused && sim.agents.length > 0) for (let k = 0; k < S.speed; k++) sim.step();
    paint();
    if (frame++ % 10 === 0) { drawCharts(); hud.textContent = `tick ${sim.tick}    agents ${sim.agents.length}${sim.agents.length === 0 ? '  (extinct)' : ''}`; }
    stage.render();
  }
  reset();
  tick();
  return { setActive: (a) => { S.active = a; } };
}
