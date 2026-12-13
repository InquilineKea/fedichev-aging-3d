// 3D view of the aging model: a cohort diffusing on the landscape U(z0; Z(age)).
import * as THREE from 'three';
import { makeStage, label } from '../scene3d.js';
import { el, select, slider, check, chartBox, drawChart } from '../ui.js';
import { VARIANTS, BASE_VARIANT, PRESETS, makeParams, Cohort, tMax, zDeath, zScale, meanPath, surfaceU } from './model.js';
import { survivalCurve, hazard, gompertz, varianceLaw, recoveryLaw, quant, CLAIMS } from './analysis.js';

const XS = 10, YS = 16, HS = 3.2, NZ = 100, NT = 110, MAXN = 2000, HIST = 70, HN = 220;
const AXIS_LABEL = { rep: 'Representation', damage: 'Ruleset: damage law', noise: 'Ruleset: noise', shape: 'Ruleset: nonlinearity', env: 'Environment' };

export function initAging() {
  const S = {
    preset: 'stable', variant: { ...BASE_VARIANT }, mD: 1, mTheta: 1, mG: 1, n: 600, speed: 1, seed: 1, paused: false,
    iv: null, active: true,
  };
  const resetIv = () => {
    const T = PRESETS[S.preset].tEnd, stable = PRESETS[S.preset].regime === 'stable';
    S.iv = { l1: { on: false, t0: (stable ? 0.3 : 0.08) * T, t1: (stable ? 0.36 : 0.16) * T, dJ: -0.15 }, l2: { on: false, t0: 0.3 * T * (stable ? 1 : 0.3), factor: 0.5 }, l3: { on: false, t0: 0.3 * T * (stable ? 1 : 0.3), factor: 0.5 } };
  };
  resetIv();
  const params = () => {
    const b = PRESETS[S.preset];
    const p = makeParams(S.preset, S.variant, { D0: b.D0 * S.mD, theta: b.theta * S.mTheta, g: b.g * S.mG });
    p.iv = JSON.parse(JSON.stringify(S.iv));
    return p;
  };

  // ---------- 3D stage ----------
  const stage = makeStage(document.getElementById('aging-canvas'), { cam: [-14, 11, 22], target: [0, 0.3, 0] });
  const { scene } = stage;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array((NZ + 1) * (NT + 1) * 3), colr = new Float32Array((NZ + 1) * (NT + 1) * 3);
  const idx = [];
  for (let j = 0; j < NT; j++) for (let i = 0; i < NZ; i++) { const a = j * (NZ + 1) + i, b = a + 1, c = a + NZ + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  geo.setIndex(idx);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colr, 3));
  const surf = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide }));
  const wire = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.045 }));
  scene.add(surf, wire);
  const mkLine = (color, n) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color })); l.frustumCulled = false; scene.add(l); return l; };
  const wellLine = mkLine(0x3ddc84, NT + 1), barrLine = mkLine(0xff5c5c, NT + 1), nowLine = mkLine(0xffffff, NZ + 1), tmaxLine = mkLine(0xffb000, NZ + 1);
  const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshStandardMaterial({ roughness: 0.5 }), MAXN);
  balls.frustumCulled = false;
  balls.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(balls);
  const hGeo = new THREE.BufferGeometry();
  const hPos = new Float32Array(HIST * HN * 3);
  hGeo.setAttribute('position', new THREE.BufferAttribute(hPos, 3));
  const trail = new THREE.Points(hGeo, new THREE.PointsMaterial({ color: 0xcfe3ff, size: 0.045, transparent: true, opacity: 0.45 }));
  trail.frustumCulled = false;
  scene.add(trail);
  const labels = new THREE.Group();
  scene.add(labels);

  // ---------- model state ----------
  let p, cohort, Zpath, U0scale, zLo, zHi, tm, histK, binCount, restartAt = 0, deadPos;
  const xOf = (z) => -XS / 2 + ((z - zLo) / (zHi - zLo)) * XS;
  const yOf = (t) => -YS / 2 + (t / p.tEnd) * YS;
  const hOf = (U) => HS * 0.5 * Math.max(-1.2, Math.min(2, U / U0scale));
  const Zat = (t) => { const x = Math.min(NT, Math.max(0, (t / p.tEnd) * NT)), i = Math.min(NT - 1, Math.floor(x)); return Zpath[i] + (Zpath[i + 1] - Zpath[i]) * (x - i); };

  function build() {
    p = params();
    tm = tMax(p);
    const zD = zDeath(p), zS = zScale(p), two = p.variant.shape === 'cubic' && p.variant.rep !== 'sr';
    zHi = zD;
    zLo = p.variant.rep === 'sr' ? 0 : two ? -zD : p.zFloor !== undefined ? p.zFloor : -0.7 * zS;
    Zpath = meanPath(p, NT);
    if (p.iv.l3.on) { const raw = Zpath.slice(); for (let j = 1; j <= NT; j++) Zpath[j] = Zpath[j - 1] + (raw[j] - raw[j - 1]) * ((j / NT) * p.tEnd > p.iv.l3.t0 ? p.iv.l3.factor : 1); }
    let mx = 0, mn = 0;
    for (let i = 0; i <= NZ; i++) { const z = (i / NZ) * zD, u = surfaceU(p, z, 0, 0); mx = Math.max(mx, u); mn = Math.min(mn, u); }
    U0scale = mx > 1e-6 * Math.abs(mn) + 1e-12 ? mx : 0.6 * Math.abs(mn);
    const cA = new THREE.Color(0x16324f), cB = new THREE.Color(0x2a9d8f), cC = new THREE.Color(0xe9c46a), tmp = new THREE.Color();
    const wl = wellLine.geometry.attributes.position, bl = barrLine.geometry.attributes.position;
    let nw = 0, nb = 0;
    for (let j = 0; j <= NT; j++) {
      const t = (j / NT) * p.tEnd, Z = Zpath[j];
      let prev = null, prev2 = null, well = null, barr = null;
      for (let i = 0; i <= NZ; i++) {
        const z = zLo + (i / NZ) * (zHi - zLo), u = surfaceU(p, z, Z, t), h = hOf(u), k = (j * (NZ + 1) + i) * 3;
        pos[k] = xOf(z); pos[k + 1] = h; pos[k + 2] = yOf(t);
        const f = (h / HS + 0.6) / 1.6;
        tmp.copy(f < 0.5 ? cA : cB).lerp(f < 0.5 ? cB : cC, Math.min(1, Math.max(0, f < 0.5 ? f * 2 : f * 2 - 1)));
        colr[k] = tmp.r; colr[k + 1] = tmp.g; colr[k + 2] = tmp.b;
        if (prev2 !== null && z > (two ? -1e9 : zLo)) {
          if (prev.u < prev2.u && prev.u <= u && well === null && Math.abs(prev.z) < 0.6 * zD) well = prev;
          if (prev.u > prev2.u && prev.u >= u && well !== null && barr === null) barr = prev;
        }
        prev2 = prev; prev = { z, u, h };
      }
      if (well && barr) { wl.setXYZ(nw++, xOf(well.z), well.h + 0.03, yOf(t)); bl.setXYZ(nb++, xOf(barr.z), barr.h + 0.03, yOf(t)); }
    }
    wellLine.geometry.setDrawRange(0, nw); barrLine.geometry.setDrawRange(0, nb); wl.needsUpdate = bl.needsUpdate = true;
    geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true;
    geo.computeVertexNormals();
    const tl = tmaxLine.geometry.attributes.position;
    tmaxLine.visible = Number.isFinite(tm) && tm < p.tEnd;
    if (tmaxLine.visible) { const j = Math.min(NT, Math.round((tm / p.tEnd) * NT)); for (let i = 0; i <= NZ; i++) { const k = (j * (NZ + 1) + i) * 3; tl.setXYZ(i, pos[k], pos[k + 1] + 0.04, pos[k + 2]); } tl.needsUpdate = true; }
    labels.clear();
    const put = (txt, x, y, z, col, sc) => { const s = label(txt, col, sc); s.position.set(x, y, z); labels.add(s); };
    put(p.variant.rep === 'sr' ? 'damage x  →  death' : 'z0 (stress mode)  →  death', 0, -HS * 0.6 - 0.6, -YS / 2 - 0.9, '#aab4c0', 1.0);
    put(`age →  (${p.unit})`, -XS / 2 - 1.2, -HS * 0.6, 0, '#aab4c0', 1.0);
    for (let k = 0; k <= 5; k++) put(String(Math.round((k / 5) * p.tEnd)), -XS / 2 - 0.5, -HS * 0.6 + 0.3, yOf((k / 5) * p.tEnd), '#6b7684', 0.8);
    if (tmaxLine.visible) put('tmax', XS / 2 + 0.6, 0.3, yOf(tm), '#ffb000', 0.9);
    restart();
    requestRef();
    renderLegend();
  }

  function restart() {
    cohort = new Cohort(p, S.n, S.seed);
    histK = 0; binCount = new Uint16Array(NT + 1); deadPos = new Float32Array(S.n * 3).fill(NaN);
    hGeo.setDrawRange(0, 0);
    restartAt = 0;
    live.t.length = live.S.length = 0;
  }

  const live = { t: [], S: [] };
  const M = new THREE.Matrix4(), col = new THREE.Color();
  function place() {
    const n = cohort.n, t = Math.min(cohort.t, p.tEnd), zD = zHi;
    balls.count = n;
    for (let i = 0; i < n; i++) {
      if (cohort.alive[i]) {
        const z = Math.max(zLo, Math.min(zHi, cohort.z[i]));
        const u = surfaceU(p, z, p.variant.rep === 'micro' || p.variant.damage !== 'linear' || p.variant.env === 'hetero' ? cohort.Z[i] : Zat(t), t);
        M.makeTranslation(xOf(z), hOf(u) + 0.08, yOf(t));
        const f = Math.min(1, Math.max(0, cohort.z[i] / (0.6 * zD)));
        col.setHSL(0.38 - 0.3 * f, 0.85, 0.55);
      } else {
        const k = i * 3;
        if (Number.isNaN(deadPos[k])) {
          const z = cohort.z[i], over = Math.abs(z) >= zD, td = Math.min(cohort.death[i], p.tEnd), b = Math.round((td / p.tEnd) * NT);
          deadPos[k] = over ? (z > 0 ? XS / 2 + 0.25 : -XS / 2 - 0.25) : xOf(Math.max(zLo, z));
          deadPos[k + 1] = over ? -HS * 0.6 + 0.06 * binCount[b]++ : hOf(surfaceU(p, z, Zat(td), td)) + 0.08;
          deadPos[k + 2] = yOf(td) + (over ? 0 : 0);
          deadPos[k] += over ? 0 : 0;
          cohort.z[i] = over ? z : NaN; // NaN marks an extrinsic death
        }
        M.makeTranslation(deadPos[k], deadPos[k + 1], deadPos[k + 2]);
        col.set(Number.isNaN(cohort.z[i]) ? 0x7d8590 : 0xe5484d);
      }
      balls.setMatrixAt(i, M);
      balls.setColorAt(i, col);
    }
    balls.instanceMatrix.needsUpdate = true;
    if (balls.instanceColor) balls.instanceColor.needsUpdate = true;
    const nl = nowLine.geometry.attributes.position, x = Math.min(NT, (t / p.tEnd) * NT), j = Math.min(NT - 1, Math.floor(x)), fr = x - j;
    for (let i = 0; i <= NZ; i++) { const a = (j * (NZ + 1) + i) * 3, b = a + (NZ + 1) * 3; nl.setXYZ(i, pos[a], pos[a + 1] * (1 - fr) + pos[b + 1] * fr + 0.02, yOf(t)); }
    nl.needsUpdate = true;
    // density cloud of past cross-sections
    while (histK < HIST && t >= ((histK + 1) / HIST) * p.tEnd) {
      const m = Math.min(HN, n);
      for (let i = 0; i < HN; i++) {
        const k = (histK * HN + i) * 3;
        if (i < m && cohort.alive[i]) { const z = Math.max(zLo, Math.min(zHi, cohort.z[i])); hPos[k] = xOf(z); hPos[k + 1] = hOf(surfaceU(p, z, Zat(t), t)) + 0.05; hPos[k + 2] = yOf(t); }
        else { hPos[k] = hPos[k + 1] = hPos[k + 2] = 1e6; }
      }
      histK++;
      hGeo.setDrawRange(0, histK * HN);
      hGeo.attributes.position.needsUpdate = true;
    }
  }

  // ---------- controls ----------
  const C = document.getElementById('aging-controls');
  const rebuildControls = () => {
    C.innerHTML = '';
    C.append(el('h3', {}, 'Regime'));
    select(C, 'Preset', Object.fromEntries(Object.entries(PRESETS).map(([k, v]) => [k, v.label])), S.preset, (v) => { S.preset = v; S.mD = S.mTheta = S.mG = 1; resetIv(); if (PRESETS[v].regime === 'unstable') { if (S.variant.rep === 'sr') S.variant.rep = 'reduced'; if (S.variant.shape === 'wall') S.variant.shape = 'quadratic'; } rebuildControls(); build(); });
    C.append(el('h3', {}, 'Modifications (amber = differs from paper)'));
    for (const axis of Object.keys(VARIANTS)) {
      const opts = { ...VARIANTS[axis] };
      if (PRESETS[S.preset].regime === 'unstable') { delete opts.sr; delete opts.wall; }
      select(C, AXIS_LABEL[axis], opts, S.variant[axis], (v) => { S.variant[axis] = v; build(); }, BASE_VARIANT[axis]);
    }
    C.append(el('div', { class: 'btns' }, el('button', { onclick: () => { S.variant = { ...BASE_VARIANT }; rebuildControls(); build(); } }, 'Back to paper model')));
    C.append(el('h3', {}, 'Parameters (× preset)'));
    const x = (v) => '×' + v.toFixed(2), lg = (f) => (s) => f(2 ** s);
    slider(C, 'Noise D0', { min: -3, max: 3, step: 0.1, value: Math.log2(S.mD), fmt: (s) => x(2 ** s) }, lg((v) => { S.mD = v; later(); }));
    slider(C, 'Damage rate θ', { min: -2, max: 2, step: 0.1, value: Math.log2(S.mTheta), fmt: (s) => x(2 ** s) }, lg((v) => { S.mTheta = v; later(); }));
    slider(C, 'Nonlinearity g', { min: -2, max: 2, step: 0.1, value: Math.log2(S.mG), fmt: (s) => x(2 ** s) }, lg((v) => { S.mG = v; later(); }));
    C.append(el('h3', {}, 'Interventions'));
    const T = PRESETS[S.preset].tEnd, age = (v) => v.toFixed(0) + ' ' + PRESETS[S.preset].unit;
    check(C, 'Level 1: push z0 down (temporary)', S.iv.l1.on, (v) => { S.iv.l1.on = v; build(); });
    slider(C, 'start age', { min: 0, max: T, step: T / 150, value: S.iv.l1.t0, fmt: age }, (v) => { const d = S.iv.l1.t1 - S.iv.l1.t0; S.iv.l1.t0 = v; S.iv.l1.t1 = v + d; later(); });
    slider(C, 'duration', { min: T / 150, max: T / 3, step: T / 150, value: S.iv.l1.t1 - S.iv.l1.t0, fmt: age }, (v) => { S.iv.l1.t1 = S.iv.l1.t0 + v; later(); });
    slider(C, 'strength', { min: -0.5, max: 0.3, step: 0.01, value: S.iv.l1.dJ, fmt: (v) => v.toFixed(2) }, (v) => { S.iv.l1.dJ = v; later(); });
    check(C, 'Level 2: reduce noise D0 (permanent)', S.iv.l2.on, (v) => { S.iv.l2.on = v; build(); });
    slider(C, 'start age', { min: 0, max: T, step: T / 150, value: S.iv.l2.t0, fmt: age }, (v) => { S.iv.l2.t0 = v; later(); });
    slider(C, 'D0 factor', { min: 0.1, max: 1, step: 0.05, value: S.iv.l2.factor, fmt: x }, (v) => { S.iv.l2.factor = v; later(); });
    check(C, 'Level 3: slow damage θ (permanent)', S.iv.l3.on, (v) => { S.iv.l3.on = v; build(); });
    slider(C, 'start age', { min: 0, max: T, step: T / 150, value: S.iv.l3.t0, fmt: age }, (v) => { S.iv.l3.t0 = v; later(); });
    slider(C, 'θ factor', { min: 0.1, max: 1, step: 0.05, value: S.iv.l3.factor, fmt: x }, (v) => { S.iv.l3.factor = v; later(); });
    C.append(el('h3', {}, 'Run'));
    slider(C, 'Cohort in 3D view', { min: 100, max: MAXN, step: 100, value: S.n, fmt: (v) => v }, (v) => { S.n = v; later(); });
    slider(C, 'Speed', { min: -2, max: 3, step: 0.5, value: Math.log2(S.speed), fmt: (s) => x(2 ** s) }, (s) => { S.speed = 2 ** s; });
    slider(C, 'Random seed', { min: 1, max: 50, step: 1, value: S.seed, fmt: (v) => v }, (v) => { S.seed = v; later(); });
    const pause = el('button', { onclick: () => { S.paused = !S.paused; pause.textContent = S.paused ? 'Resume' : 'Pause'; } }, S.paused ? 'Resume' : 'Pause');
    C.append(el('div', { class: 'btns' }, pause, el('button', { onclick: restart }, 'Restart'), el('button', { onclick: () => { pinned = ref ? { ...ref, label: describe() } : null; drawCharts(); } }, 'Pin curves'), el('button', { onclick: () => { pinned = null; drawCharts(); } }, 'Unpin')));
    C.append(el('p', { class: 'note' }, 'Pin curves, then change one thing: the pinned run stays in grey on every chart.'));
  };
  let timer = 0;
  const later = () => { clearTimeout(timer); timer = setTimeout(build, 180); };
  const describe = () => Object.keys(BASE_VARIANT).filter((a) => S.variant[a] !== BASE_VARIANT[a]).map((a) => VARIANTS[a][S.variant[a]]).join(', ') || 'paper model';

  // ---------- reference run + charts ----------
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  let ref = null, pinned = null, reqId = 0, claimsId = -1;
  function requestRef() {
    ref = null;
    worker.postMessage({ type: 'ref', id: ++reqId, p, n: 3000, seed: 11 });
    claimsBox.innerHTML = '';
    claimsBtn.disabled = false;
    claimsId = -1;
    claimsBar.firstChild.style.width = '0';
    drawCharts();
  }
  worker.onmessage = ({ data: d }) => {
    if (d.type === 'ref' && d.id === reqId) { ref = analyse(d.run, p); drawCharts(); }
    if (d.type === 'progress' && d.id === claimsId) claimsBar.firstChild.style.width = (100 * d.done) / d.total + '%';
    if (d.type === 'claims' && d.id === claimsId) showClaims(d);
  };
  function analyse(run, q) {
    const L = run.life, med = quant(L, 0.5), tmq = tMax(q), stable = q.regime === 'stable';
    const tRef = stable ? (Number.isFinite(tmq) ? tmq : med * 1.4) : med * 1.6;
    const hz = hazard(L, quant(L, 0.01), quant(L, 0.985), 26);
    return { run, q, med, q99: quant(L, 0.99), tm: tmq, sc: survivalCurve(L, q.tEnd), hz, gz: stable ? gompertz(L) : gompertz(L, 0.01, 0.4), vl: varianceLaw(run, tRef), rl: recoveryLaw(run, tRef) };
  }
  const R = document.getElementById('aging-charts');
  const ch = {
    surv: chartBox(R, 'Survival'), mort: chartBox(R, 'Mortality (log scale)'), ivar: chartBox(R, '1 / variance of z0 among survivors'),
    rec: chartBox(R, 'Recovery rate (from lag autocorrelation)'), mean: chartBox(R, 'Mean z0 among survivors'),
  };
  function drawCharts() {
    if (!S.active) return;
    const T = p.tEnd, u = p.unit, g = '#6e7681', b = '#58a6ff';
    const vl = [{ x: tm, color: '#ffb000', label: 'tmax' }];
    if (p.iv.l1.on) vl.push({ x: p.iv.l1.t0, color: '#bc8cff', label: 'L1', row: 1 }, { x: p.iv.l1.t1, color: '#bc8cff' });
    if (p.iv.l2.on) vl.push({ x: p.iv.l2.t0, color: '#3ddc84', label: 'L2', row: 2 });
    if (p.iv.l3.on) vl.push({ x: p.iv.l3.t0, color: '#ff8a65', label: 'L3', row: 3 });
    const now = { x: Math.min(cohort.t, T), color: '#ffffff55', dash: [] };
    const both = (f) => [pinned && { ...f(pinned), color: g }, ref && { ...f(ref), color: b }].filter(Boolean);
    const fitLine = (f, x0, x1, tr = (y) => y) => ({ x: [x0, x1], y: [tr(f.a + f.b * x0), tr(f.a + f.b * x1)], color: '#ff7b72', dash: [5, 3], width: 1.2 });
    drawChart(ch.surv.cv, { series: [...both((r) => ({ x: r.sc.t, y: r.sc.S })), { x: live.t, y: live.S, color: '#ffffff', width: 1 }], vlines: [...vl, now], xr: [0, T], yr: [0, 1], xlabel: `age (${u})` });
    ch.surv.setNote(ref ? `median ${ref.med.toFixed(1)}, 99th pct ${ref.q99.toFixed(1)}${pinned ? ` (pinned ${pinned.med.toFixed(1)}, ${pinned.q99.toFixed(1)})` : ''}; white = 3D cohort` : 'computing…');
    const ms = both((r) => ({ x: r.hz.t, y: r.hz.m, pts: true }));
    if (ref && ref.gz.hz.t.length > 2) ms.push(fitLine(ref.gz, ref.gz.hz.t[0], ref.gz.hz.t[ref.gz.hz.t.length - 1], Math.exp));
    drawChart(ch.mort.cv, { series: ms, vlines: [...vl, now], xr: [0, T], logy: true, xlabel: `age (${u})` });
    ch.mort.setNote(ref ? `${p.regime === 'stable' ? 'Gompertz' : 'early'} fit R² ${ref.gz.r2.toFixed(2)}, doubling ${ref.gz.mrdt.toFixed(1)} ${u}` : '');
    const vs = both((r) => ({ x: r.run.t, y: r.run.vari.map((v, i) => (r.run.nAlive[i] > 100 ? 1 / v : NaN)) }));
    if (ref && p.regime === 'stable' && ref.vl.b < 0) vs.push(fitLine(ref.vl, ref.vl.x[0] ?? 0, ref.vl.tStar));
    drawChart(ch.ivar.cv, { series: vs, vlines: [...vl, now], xr: [0, T], yr: [0, null], xlabel: `age (${u})` });
    ch.ivar.setNote(ref && p.regime === 'stable' ? `straight line = hyperbolic law; hits zero at ${ref.vl.tStar.toFixed(0)} (tmax ${Number.isFinite(tm) ? tm.toFixed(0) : 'none'})` : '');
    const rate = (r) => ({ x: r.run.t, y: r.run.ac.map((a, i) => (r.run.nAlive[i] > 100 && a > 0 ? -Math.log(a) / r.run.lag : NaN)) });
    const rs = both(rate);
    if (ref && p.regime === 'stable' && ref.rl.b < 0) rs.push(fitLine(ref.rl, ref.rl.x[0] ?? 0, ref.rl.tStar));
    drawChart(ch.rec.cv, { series: [...rs, { x: [0, T], y: [0, 0], color: '#444c56', width: 1 }], vlines: [...vl, now], xr: [0, T], xlabel: `age (${u})` });
    ch.rec.setNote(ref ? (p.regime === 'stable' ? `critical slowing: reaches zero at ${ref.rl.tStar.toFixed(0)}` : `mean rate ${ref.rl.meanRate.toFixed(3)} per ${u} (≤ 0 means no restoring force)`) : '');
    drawChart(ch.mean.cv, { series: both((r) => ({ x: r.run.t, y: r.run.mean.map((m, i) => (r.run.nAlive[i] > 100 ? m : NaN)) })), vlines: [...vl, now], xr: [0, T], xlabel: `age (${u})` });
    ch.mean.setNote(pinned ? `grey = pinned: ${pinned.label}` : '');
  }

  // ---------- claim check ----------
  const CB = document.getElementById('aging-claims');
  const claimsBtn = el('button', { onclick: () => { claimsBtn.disabled = true; claimsBar.firstChild.style.width = '0'; claimsId = reqId + 0.5; const q = params(); q.iv = makeParams(S.preset).iv; worker.postMessage({ type: 'claims', id: claimsId, p: q, n: 3000 }); } }, "Test the paper's conclusions on this configuration");
  const claimsBar = el('div', { class: 'bar' }, el('div')), claimsBox = el('div');
  CB.append(el('h3', {}, 'Claim check'), claimsBtn, claimsBar, claimsBox, el('p', { class: 'note' }, 'Runs 5 to 6 cohorts of 3000 (baseline, noise halved and doubled, damage slowed, a short z0 treatment). Interventions set on the left are ignored here.'));
  function showClaims(d) {
    claimsBtn.disabled = false;
    claimsBar.firstChild.style.width = '100%';
    const t = el('table');
    for (const [id, text] of CLAIMS[p.regime]) { const c = d.claims[id]; t.append(el('tr', {}, el('td', { class: 'c' }, text), el('td', { class: 'g ' + c.grade }, { pass: 'holds', weak: 'partly', fail: 'breaks' }[c.grade]), el('td', { class: 't' }, c.text))); }
    claimsBox.innerHTML = '';
    claimsBox.append(t);
  }

  function renderLegend() {
    document.getElementById('aging-legend').innerHTML =
      `<i style="background:#3ddc84"></i>alive, near youthful state<i style="background:#f0a030"></i>alive, high z0<i style="background:#e5484d"></i>dead, stacked by age of death<i style="background:#7d8590"></i>extrinsic death` +
      `<br>Surface = landscape U(z0) at each age. Green line = well (youthful state), red line = barrier top; where they meet the well is gone (amber = tmax). Faint dots = past positions of the cohort.`;
  }

  // ---------- loop ----------
  const hud = document.getElementById('aging-hud');
  let frame = 0, acc = 0, lastMs = performance.now();
  function tick() {
    requestAnimationFrame(tick);
    if (!S.active) return;
    if (S.paused) lastMs = performance.now();
    if (!S.paused) {
      if (cohort.t >= p.tEnd || cohort.nAlive === 0) { if (!restartAt) restartAt = performance.now() + 2500; else if (performance.now() > restartAt) restart(); }
      else {
        const nowMs = performance.now(), dtMs = Math.min(100, nowMs - lastMs);
        acc += (S.speed * p.tEnd * dtMs) / (p.dt * 30000); // full life in about 30 s at speed 1
        const steps = Math.floor(acc);
        acc -= steps;
        for (let k = 0; k < steps && cohort.nAlive > 0 && cohort.t < p.tEnd; k++) cohort.step();
        live.t.push(cohort.t); live.S.push(cohort.nAlive / cohort.n);
      }
      lastMs = performance.now();
    }
    place();
    if (frame++ % 6 === 0) {
      drawCharts();
      hud.textContent = `age ${cohort.t.toFixed(1)} ${p.unit}    alive ${cohort.nAlive} / ${cohort.n}\ntmax ${Number.isFinite(tm) ? tm.toFixed(1) + ' ' + p.unit : 'none (no stable state)'}\n${describe()}`;
    }
    stage.render();
  }

  rebuildControls();
  build();
  tick();
  return {
    setActive: (a) => { S.active = a; },
    setConfig: (preset, variant) => { S.preset = preset; S.variant = { ...variant }; S.mD = S.mTheta = S.mG = 1; resetIv(); rebuildControls(); build(); },
  };
}
