// One human on the landscape: the valley ahead is the person's own future U(z0) by age.
import * as THREE from 'three';
import { makeStage, label } from '../scene3d.js';
import { el, slider, check, chartBox, drawChart } from '../ui.js';
import { RNG } from '../rng.js';
import { H, WK, DT, geom, U, drift, Z_DEAD, TMAX, SIG40, J40, SHOCKS, meanResponse, fatality } from './model.js';

const XS = 13, DS = 14, HS = 3.6, NZ = 80, NA = 44, AHEAD = 30, ZLO = -4, ZHI = 15;
const U0 = geom(20).rate ** 3 / (6 * H.g * H.g);
const xOf = (z) => -XS / 2 + ((Math.min(z, ZHI) - ZLO) / (ZHI - ZLO)) * XS;
const hOf = (u) => HS * Math.max(-1, Math.min(1.3, u / U0));
const smooth = (x) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };

function makeFigure() {
  const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 });
  const shirt = mat(0x4f8cff), skin = mat(0xe0b08c), hair = mat(0x5a3a22), trousers = mat(0x2b3442);
  const root = new THREE.Group(), tilt = new THREE.Group(), torso = new THREE.Group();
  root.add(tilt);
  const limb = (m, len, r, x, y, parent) => {
    const piv = new THREE.Group(); piv.position.set(x, y, 0);
    const c = new THREE.Mesh(new THREE.CapsuleGeometry(r, len - 2 * r, 4, 10), m); c.position.y = -len / 2;
    piv.add(c); parent.add(piv); return piv;
  };
  const legL = limb(trousers, 0.8, 0.085, -0.11, 0.8, tilt), legR = limb(trousers, 0.8, 0.085, 0.11, 0.8, tilt);
  torso.position.y = 0.8; tilt.add(torso);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.36, 4, 12), shirt); body.position.y = 0.36;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), skin); head.position.y = 0.9;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.158, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.45), hair); cap.position.y = 0.905;
  torso.add(body, head, cap);
  const armL = limb(shirt, 0.6, 0.06, -0.27, 0.62, torso), armR = limb(shirt, 0.6, 0.06, 0.27, 0.62, torso);
  root.scale.setScalar(1.45);
  return { root, tilt, torso, legL, legR, armL, armR, shirt, hair, skin };
}

export function initPerson() {
  const S = { active: true, paused: false, noise: true, speed: 3, sev: 1, shock: 'hip', seed: 1 };
  const stage = makeStage(document.getElementById('person-canvas'), { cam: [-9.5, 10, 25], target: [-0.8, 0.6, 1] });
  const { scene } = stage;

  // valley surface
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array((NZ + 1) * (NA + 1) * 3), col = new Float32Array((NZ + 1) * (NA + 1) * 3), idx = [];
  for (let j = 0; j < NA; j++) for (let i = 0; i < NZ; i++) { const a = j * (NZ + 1) + i, b = a + 1, c = a + NZ + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  geo.setIndex(idx);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  scene.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })));
  scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.05 })));
  const mkLine = (color, n, dashed) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const l = new THREE.Line(g, dashed ? new THREE.LineDashedMaterial({ color, dashSize: 0.15, gapSize: 0.1 }) : new THREE.LineBasicMaterial({ color }));
    l.frustumCulled = false; scene.add(l); return l;
  };
  const wellLine = mkLine(0x3ddc84, NA + 1), barrLine = mkLine(0xff5c5c, NA + 1), youngLine = mkLine(0x9aa7b8, NZ + 1, true);
  const fig = makeFigure();
  scene.add(fig.root);
  const lab = { well: label('healthy state', '#3ddc84', 0.8), barr: label('point of no return', '#ff5c5c', 0.8), young: label('same valley at age 30', '#9aa7b8', 0.7), axis: label('z0: physiological stress load  →', '#aab4c0', 0.8), fut: label('years ahead  →', '#aab4c0', 0.8), y10: label('+10 yr', '#6f7b8a', 0.7), y20: label('+20 yr', '#6f7b8a', 0.7), end: label('no valley left (age 120)', '#ffb000', 0.75) };
  scene.add(...Object.values(lab));
  lab.axis.position.set(-1, -1.3, DS / 2 + 2.2);
  lab.fut.position.set(-XS / 2 - 1.6, 0.2, 0);
  const dOf = (j) => DS / 2 - (j / NA) * DS;
  lab.y10.position.set(-XS / 2 - 0.9, 0.2, dOf((10 / AHEAD) * NA)); lab.y20.position.set(-XS / 2 - 0.9, 0.2, dOf((20 / AHEAD) * NA));

  // state
  let t, z, alive, rng, Jnow = 0, ep = null, buf = [], shocks = [], acc = 0, lastMs = performance.now(), phase = 0, lie = 0, deathNote = '', fat = null;
  const reset = (age = 30) => {
    t = age; const q = geom(t); z = q.zw; alive = true; rng = new RNG(S.seed * 7919 + Math.round(age)); Jnow = 0; ep = null; buf = []; deathNote = ''; lie = 0;
  };
  reset();

  function fire() {
    if (!alive || (ep && !ep.done)) return;
    const sh = SHOCKS[S.shock], mr = meanResponse(t, sh, S.sev);
    ep = { t0: t, sh, name: sh.label, tJ: t + sh.weeks * WK * 1, J: sh.J * S.sev * J40, mr, done: false, trace: buf.filter((b) => b.t > t - 4 * WK).map((b) => ({ ...b })), age: t };
    z += sh.kick * S.sev * SIG40;
    shocks.push({ age: t, rec: mr.rec });
  }

  function step() {
    const q = geom(t);
    Jnow = ep && t < ep.tJ ? ep.J : 0;
    z += drift(z, t, Jnow) * DT + (S.noise ? Math.sqrt(2 * H.D0 * DT) * rng.n() : 0);
    t += DT;
    const rec = { t, z, zw: q.zw, zb: q.zb };
    buf.push(rec); if (buf.length > 600) buf.shift();
    if (ep && t < ep.t0 + 30 * WK) ep.trace.push(rec);
    if (z > Z_DEAD) {
      alive = false;
      deathNote = ep && t - ep.t0 < 1 ? `died at ${t.toFixed(1)}, ${Math.round((t - ep.t0) * 52)} weeks after: ${ep.name.toLowerCase()}` : `died at ${t.toFixed(1)} with no shock (noise alone crossed the barrier)`;
      if (ep) ep.done = true;
      return;
    }
    if (ep && !ep.done && t > Math.max(ep.tJ, ep.t0 + 3 * WK) && (z - q.zw < Math.sqrt(H.D0 / q.rate) || t > ep.t0 + 1.5)) ep.done = true;
  }

  function redraw(now) {
    const young = geom(30);
    for (let j = 0; j <= NA; j++) {
      const tt = t + (j / NA) * AHEAD, J = Jnow * Math.exp(-j / 3), q = geom(tt, J), d = dOf(j);
      for (let i = 0; i <= NZ; i++) {
        const zz = ZLO + (i / NZ) * (ZHI - ZLO), k = (j * (NZ + 1) + i) * 3, u = U(zz, tt, J), h = hOf(u);
        pos[k] = xOf(zz); pos[k + 1] = h; pos[k + 2] = d;
        const past = !q.ok || zz > q.zb, f = (h / HS + 1) / 2.3;
        col[k] = past ? 0.32 + 0.25 * f : 0.1 + 0.55 * f; col[k + 1] = past ? 0.13 + 0.1 * f : 0.42 + 0.3 * f; col[k + 2] = past ? 0.15 + 0.1 * f : 0.42 + 0.1 * f;
      }
      const w = wellLine.geometry.attributes.position.array, b = barrLine.geometry.attributes.position.array;
      const zw = q.ok ? q.zw : (w.lastZ ?? 0), zb = q.ok ? q.zb : zw;
      if (q.ok) w.lastZ = (q.zw + q.zb) / 2;
      w.set([xOf(zw), hOf(U(zw, tt, J)) + 0.03, d], j * 3); b.set([xOf(zb), hOf(U(zb, tt, J)) + 0.03, d], j * 3);
    }
    geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true;
    geo.computeVertexNormals();
    wellLine.geometry.attributes.position.needsUpdate = barrLine.geometry.attributes.position.needsUpdate = true;
    const yl = youngLine.geometry.attributes.position.array;
    for (let i = 0; i <= NZ; i++) { const zz = ZLO + (i / NZ) * (ZHI - ZLO); yl.set([xOf(zz), hOf(U(zz, 30)), DS / 2 + 0.02], i * 3); }
    youngLine.geometry.attributes.position.needsUpdate = true; youngLine.computeLineDistances();
    const q = geom(t, Jnow), q0 = geom(t);
    lab.well.position.set(xOf(q.ok ? q.zw : 0), hOf(U(q.ok ? q.zw : 0, t, Jnow)) - 0.45, DS / 2 + 0.5);
    lab.barr.position.set(xOf(q.ok ? q.zb : 4), hOf(U(q.ok ? q.zb : 4, t, Jnow)) + 0.45, DS / 2 + 0.5);
    lab.young.position.set(xOf(young.zb) + 1.2, hOf(U(young.zb, 30)) + 0.35, DS / 2 + 0.1);
    const jEnd = ((TMAX - t) / AHEAD) * NA;
    lab.end.visible = jEnd > 0 && jEnd <= NA; if (lab.end.visible) lab.end.position.set(xOf(4), 1.2, dOf(jEnd));

    // figure
    const frac = q0.ok ? (z - q0.zw) / (q0.zb - q0.zw) : 1;
    const lieT = alive ? Math.max(Jnow > 0 ? 1 : 0, smooth((frac - 0.45) / 0.4)) : 1;
    lie += (lieT - lie) * 0.12;
    const vital = alive ? (1 - lie) * Math.max(0.25, 1 - t / 140) : 0;
    phase += S.paused ? 0 : 0.14 * vital + 0.02 * (1 - lie) * (alive ? 1 : 0);
    const sw = Math.sin(phase) * 0.55 * vital;
    fig.legL.rotation.x = sw; fig.legR.rotation.x = -sw; fig.armL.rotation.x = -sw * 0.8; fig.armR.rotation.x = sw * 0.8;
    fig.torso.rotation.x = -(0.04 + 0.5 * smooth((t - 55) / 60) + 0.35 * Math.max(0, Math.min(1, frac))) * (1 - lie);
    fig.tilt.rotation.z = -lie * Math.PI / 2;
    const zs = alive ? z : ZHI - 1.2;
    fig.root.position.set(xOf(zs), hOf(U(Math.min(zs, ZHI), t, Jnow)) + 0.02 + lie * 0.2, DS / 2 - 0.35);
    const s = Math.max(0, Math.min(1, frac));
    fig.shirt.color.setRGB(0.31 + 0.6 * s, 0.55 - 0.3 * s, 1 - 0.75 * s);
    if (!alive) fig.shirt.color.setRGB(0.4, 0.4, 0.42);
    const gy = smooth((t - 40) / 45); fig.hair.color.setRGB(0.35 + 0.55 * gy, 0.23 + 0.67 * gy, 0.13 + 0.77 * gy);

    const sig = q0.ok ? Math.sqrt(H.D0 / q0.rate) : NaN;
    hud.textContent = `age ${t.toFixed(1)} yr    ${alive ? (ep && !ep.done ? 'SLOW MOTION (weeks): ' + ep.name : 'healthy life at ' + S.speed + ' yr/s') : 'DEAD'}\n` +
      (q0.ok ? `recovery time ${(52 / q0.rate).toFixed(1)} wk   barrier ${((q0.zb - q0.zw) / sig).toFixed(1)} x everyday fluctuation` : 'no stable state left') +
      (Jnow > 0 ? '\nsustained stress on: the valley itself is tilted' : '') + (deathNote ? '\n' + deathNote : '');
    if (now - lastChart > 120) { lastChart = now; charts(); }
  }

  // ---------- controls ----------
  const C = document.getElementById('person-controls');
  C.append(el('h3', {}, 'Person'));
  const ageS = slider(C, 'Jump to age', { min: 20, max: 115, step: 1, value: 30, fmt: (v) => v + ' yr' }, (v) => reset(v));
  slider(C, 'Life speed', { min: 0.5, max: 10, step: 0.5, value: S.speed, fmt: (v) => v + ' yr/s' }, (v) => { S.speed = v; });
  check(C, 'Everyday noise (D0)', true, (v) => { S.noise = v; });
  const pauseB = el('button', { onclick: () => { S.paused = !S.paused; pauseB.textContent = S.paused ? 'Resume' : 'Pause'; } }, 'Pause');
  C.append(el('div', { class: 'btns' }, pauseB, el('button', { onclick: () => { S.seed++; reset(Number(ageS.value)); } }, 'New life')));
  C.append(el('h3', {}, 'Disruptions'));
  const sb = {};
  for (const [k, sh] of Object.entries(SHOCKS)) {
    sb[k] = el('button', { class: 'shock', onclick: () => { S.shock = k; mark(); refat(); fire(); } }, sh.label);
    C.append(sb[k]);
  }
  const mark = () => { for (const k in sb) sb[k].classList.toggle('on', k === S.shock); };
  mark();
  slider(C, 'Severity', { min: 0.5, max: 2, step: 0.1, value: 1, fmt: (v) => '×' + v.toFixed(1) }, (v) => { S.sev = v; refat(); });
  C.append(el('p', { class: 'note', html: 'A disruption is an instant kick to z0 (the person is thrown up the valley side) plus, for injuries and illness, a stress force J lasting some weeks, which tilts the valley itself and lowers the barrier. Time slows to weeks until the person is back in the valley or over the ridge. Shock sizes are my assumptions, not measured.' }));
  C.append(el('h3', {}, 'Grounding'));
  C.append(el('table', { class: 'sweep', html: '<tr><th>Human quantity</th><th>Paper</th><th>This model</th></tr><tr><td>Lifespan limit</td><td>about 120 yr</td><td>120</td></tr><tr><td>Mean / median life</td><td>70–80 yr</td><td>78</td></tr><tr><td>Mortality doubling</td><td>about 8 yr</td><td>7.7</td></tr><tr><td>Recovery time at 40</td><td>about 4 wk</td><td>6.1</td></tr>' }));
  C.append(el('p', { class: 'note', html: 'z0 stands for what the paper measures in people as a dynamic frailty indicator from blood counts and step counts (Pyrkov et al. 2021). All four numbers cannot be matched at once with Eq. 1; I matched the first three.' }));
  const hud = document.getElementById('person-hud');
  document.getElementById('person-legend').innerHTML = 'The valley is U(z0) for this person; each row further back is the same valley some years ahead. Green = healthy state, red = barrier top; they close in and meet at 120. Shirt colour = how far up the barrier side (blue → red). The figure lies down when bedridden or more than about halfway to the ridge.';

  // ---------- charts ----------
  const R = document.getElementById('person-charts');
  const c1 = chartBox(R, 'State z0 around the disruption'), c2 = chartBox(R, 'Recovery time by age (weeks)'), c3 = chartBox(R, 'Chance of dying within a year, by age');
  let lastChart = 0;
  const refat = () => { fat = fatality(SHOCKS[S.shock], S.sev); };
  refat();
  const recAges = [], recWk = [];
  for (let a = 20; a < TMAX - 2; a += 1) { recAges.push(a); recWk.push(52 / geom(a).rate); }
  function charts() {
    const tr = ep ? ep.trace : buf, t0 = ep ? ep.t0 : t, x = tr.map((b) => (b.t - t0) * 52);
    const series = [{ x, y: tr.map((b) => b.zb), color: '#ff5c5c' }, { x, y: tr.map((b) => b.zw), color: '#3ddc84' }];
    if (ep) series.push({ x: ep.mr.x, y: ep.mr.y, color: '#ffffff', dash: [4, 3], width: 1.2 });
    series.push({ x, y: tr.map((b) => b.z), color: '#4f8cff' });
    drawChart(c1.cv, { series, xr: ep ? [-4, 30] : [-30, 0], yr: [-4, 14], xlabel: ep ? 'weeks since disruption' : 'weeks (no disruption yet)', vlines: ep && ep.sh.weeks ? [{ x: ep.sh.weeks, color: '#ffb000', label: 'stress ends' }] : [] });
    c1.setNote(ep ? `${ep.name} at ${ep.age.toFixed(0)}: ${ep.mr.fatal ? '<span style="color:#ff5c5c">no recovery even without noise</span>' : 'expected recovery ' + ep.mr.rec.toFixed(0) + ' wk'} (dashed = noise-free)` : 'blue = this person, red = barrier, green = healthy state');
    const fin = shocks.filter((s) => Number.isFinite(s.rec));
    drawChart(c2.cv, { series: [{ x: recAges, y: recWk, color: '#4f8cff' }, { x: [40], y: [4], color: '#ffb000', pts: true }, { x: fin.map((s) => s.age), y: fin.map((s) => s.rec), color: '#ffffff', pts: true }], xr: [20, 125], yr: [0, 45], xlabel: 'age (yr)', vlines: [{ x: t, color: '#ffffff', label: 'now' }, { x: TMAX, color: '#ffb000', label: '120', row: 1 }] });
    c2.setNote('blue = small disturbances (1 / recovery rate); amber dot = paper, 4 wk at 40; white = your disruptions');
    drawChart(c3.cv, { series: [{ x: fat.ages, y: fat.base, color: '#8b96a5', dash: [4, 3] }, { x: fat.ages, y: fat.shock, color: '#ff5c5c' }], xr: [30, 115], yr: [0, 1], xlabel: 'age (yr)', vlines: [{ x: t, color: '#ffffff', label: 'now' }] });
    c3.setNote(`red = after "${SHOCKS[S.shock].label.toLowerCase()}" ×${S.sev.toFixed(1)}; grey = no disruption (300 simulated people per age)`);
  }

  function tick() {
    const now = performance.now(), dtMs = Math.min(100, now - lastMs);
    lastMs = now;
    if (S.active) {
      if (!S.paused && alive) {
        const slow = ep && !ep.done;
        acc += ((slow ? 10 * WK : S.speed) * dtMs) / 1000 / DT;
        while (acc >= 1 && alive) { step(); acc -= 1; if (!slow !== !(ep && !ep.done)) { acc = 0; break; } }
        if (t >= 129) { alive = false; deathNote = 'reached the end of the simulated range'; }
      }
      redraw(now);
      stage.render();
    }
    requestAnimationFrame(tick);
  }
  tick();
  return { setActive: (a) => { S.active = a; lastMs = performance.now(); } };
}
