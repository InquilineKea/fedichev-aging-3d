// One human on the landscape: the valley ahead is the person's own future U(z0) by age.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { makeStage, label } from '../scene3d.js';
import { el, slider, check, chartBox, drawChart } from '../ui.js';
import { RNG } from '../rng.js';
import { H, WK, DT, geom, U, drift, Z_DEAD, TMAX, SIG40, J40, SHOCKS, meanResponse, fatality, vitals } from './model.js';

const XS = 13, DS = 14, HS = 3.6, NZ = 80, NA = 44, AHEAD = 30, ZLO = -4, ZHI = 15;
const U0 = geom(20).rate ** 3 / (6 * H.g * H.g);
const xOf = (z) => -XS / 2 + ((Math.min(z, ZHI) - ZLO) / (ZHI - ZLO)) * XS;
const hOf = (u) => HS * Math.max(-1, Math.min(1.3, u / U0));
const smooth = (x) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };

function makeHuman() {
  const root = new THREE.Group(), tip = new THREE.Group(), spine = [], mats = [];
  root.add(tip);
  const bed = new THREE.Group();
  const box = (w, h, d, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 })); m.position.set(x, y, z); bed.add(m); };
  box(1.0, 0.3, 2.1, 0x6b5a48, 0, 0.15, -1.0); box(0.94, 0.14, 2.0, 0xe8ecf2, 0, 0.37, -1.0); box(0.6, 0.1, 0.35, 0xffffff, 0, 0.47, -1.72); box(1.0, 0.7, 0.08, 0x6b5a48, 0, 0.35, -2.08);
  bed.scale.set(1.25, 1, 1.2); root.add(bed);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.5, 48), new THREE.MeshStandardMaterial({ color: 0x1b222c, roughness: 1 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, -0.005, -0.7); root.add(floor);
  const F = { root, bed, ready: false };
  const base = import.meta.env.BASE_URL + 'models/', L = new GLTFLoader();
  L.loadAsync(base + 'human.glb').then((a) => {
    const b = a, m = a.scene; tip.add(m);
    m.traverse((o) => {
      if (o.isMesh) { o.frustumCulled = false; o.material.roughness = 0.8; if (o.material.name === 'Skin') o.material.color.set(0xc89572); mats.push({ m: o.material, c: o.material.color.clone(), hair: o.material.name === 'Hair' }); }
      if (o.isBone && /^(Torso|Abdomen)$/.test(o.name)) spine.push(o);
    });
    F.mixer = new THREE.AnimationMixer(m);
    const act = (n) => {
      const c = b.animations.find((x) => x.name === n).clone();
      c.tracks = c.tracks.filter((k) => k.name.endsWith('.quaternion'));
      const A = F.mixer.clipAction(c); A.play(); return A;
    };
    F.walk = act('Walk'); F.idle = act('Idle'); F.fall = act('Death'); F.fall.setLoop(THREE.LoopOnce); F.fall.clampWhenFinished = true; F.fall.setEffectiveWeight(0); F.ready = true;
  });
  // walk 0..1 pace, stoop radians, lie 0..1, inBed 0..1, grey 0..1, dead bool
  F.update = (dt, p) => {
    bed.visible = p.inBed > 0.02;
    tip.rotation.x = -p.lie * Math.PI / 2;
    tip.position.set(0, p.lie * (0.12 + 0.36 * p.inBed), -0.05 * p.lie);
    if (!F.ready) return;
    if (p.fall && !F.down) { F.fall.reset(); F.fall.play(); }
    F.down = p.fall; F.fw = (F.fw || 0) + ((p.fall ? 1 : 0) - (F.fw || 0)) * 0.15;
    const up = (1 - p.lie) * (1 - F.fw), w = Math.max(0, Math.min(1, p.walk * 1.6)) * up;
    F.walk.setEffectiveWeight(w); F.idle.setEffectiveWeight(Math.max(0.001, 1 - F.fw - w)); F.fall.setEffectiveWeight(F.fw);
    F.walk.timeScale = 0.45 + 0.75 * p.walk;
    F.mixer.update(p.dead && !p.fall ? 0 : dt);
    tip.rotation.x += 0.45 * p.stoop * up;
    for (const x of mats) {
      x.m.color.copy(x.c);
      if (x.hair) x.m.color.lerp(WHITE, p.grey);
      if (p.dead) x.m.color.multiplyScalar(0.45);
    }
  };
  return F;
}
const WHITE = new THREE.Color(0xf2f2f2);

export function initPerson() {
  const S = { active: true, paused: false, noise: true, speed: 3, sev: 1, shock: 'hip', seed: 1 };
  const stage = makeStage(document.getElementById('person-canvas'), { cam: [-3, 7, 27], target: [-0.5, 0.3, 2] });
  const stageScene = stage.scene, scene = new THREE.Group();
  scene.position.set(5.4, 0.6, 0); scene.scale.setScalar(0.78); stageScene.add(scene);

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
  const fig = makeHuman();
  fig.root.position.set(-4.6, -2.6, 6); fig.root.rotation.y = 0.5; fig.root.scale.setScalar(1.7);
  stageScene.add(fig.root);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 16), new THREE.MeshStandardMaterial({ color: 0x4f8cff, roughness: 0.35, emissive: 0x112244 }));
  scene.add(ball);
  const lab = { well: label('healthy state', '#3ddc84', 0.9), barr: label('point of no return', '#ff5c5c', 0.8), young: label('same valley at age 30', '#9aa7b8', 0.7), axis: label('worse blood-test score (DOSI)  →', '#aab4c0', 0.9), me: label('this person today', '#8fb6ff', 0.85), fut: label('years ahead  →', '#aab4c0', 0.8), y10: label('+10 yr', '#6f7b8a', 0.7), y20: label('+20 yr', '#6f7b8a', 0.7), end: label('no valley left (age 120)', '#ffb000', 0.75) };
  scene.add(...Object.values(lab));
  lab.axis.position.set(-1, -1.3, DS / 2 + 2.2);
  lab.fut.position.set(-XS / 2 - 1.6, 0.2, 0);
  const dOf = (j) => DS / 2 - (j / NA) * DS;
  lab.y10.position.set(-XS / 2 - 0.9, 0.2, dOf((10 / AHEAD) * NA)); lab.y20.position.set(-XS / 2 - 0.9, 0.2, dOf((20 / AHEAD) * NA));

  // state
  let t, z, alive, rng, Jnow = 0, ep = null, buf = [], shocks = [], acc = 0, lastMs = performance.now(), phase = 0, lie = 0, fallUntil = 0, zs = 0, bedridden = false, lastHud = 0, deathNote = '', fat = null;
  const reset = (age = 30) => {
    t = age; const q = geom(t); z = q.zw; alive = true; rng = new RNG(S.seed * 7919 + Math.round(age)); Jnow = 0; ep = null; buf = []; deathNote = ''; lie = 0; bedridden = false; fallUntil = 0;
  };
  reset();

  function fire() {
    if (!alive || (ep && !ep.done)) return;
    const sh = SHOCKS[S.shock], mr = meanResponse(t, sh, S.sev);
    ep = { t0: t, sh, name: sh.label, tJ: t + sh.weeks * WK * 1, J: sh.J * S.sev * J40, mr, done: false, trace: buf.filter((b) => b.t > t - 4 * WK).map((b) => ({ ...b })), age: t };
    z += sh.kick * S.sev * SIG40;
    if (/^Fall/.test(sh.label)) fallUntil = performance.now() + 1500;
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

  function redraw(now, dtSec) {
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

    // person and ball
    const frac = q0.ok ? (z - q0.zw) / (q0.zb - q0.zw) : 1, s01 = Math.max(0, Math.min(1, frac));
    const falling = now < fallUntil;
    if (alive) bedridden = Jnow > 0 && !falling;
    lie += ((bedridden ? 1 : 0) - lie) * 0.1;
    zs += (z - zs) * 0.08;
    const v = vitals(zs), pace = alive ? Math.max(0, Math.min(1, v.steps / 9000)) : 0;
    fig.update(S.paused ? 0 : dtSec, { walk: pace, stoop: 0.05 + 0.45 * smooth((t - 55) / 60) + 0.3 * s01, lie, inBed: lie, fall: !bedridden && (!alive || falling || frac > 0.7), grey: smooth((t - 40) / 45), dead: !alive });
    const zb_ = alive ? z : ZHI - 1.2;
    ball.position.set(xOf(zb_), hOf(U(Math.min(zb_, ZHI), t, Jnow)) + 0.42, DS / 2 - 0.5);
    ball.material.color.setRGB(0.31 + 0.6 * s01, 0.55 - 0.3 * s01, 1 - 0.75 * s01);
    if (!alive) ball.material.color.setRGB(0.4, 0.4, 0.42);
    lab.me.position.set(ball.position.x, ball.position.y + 0.8, ball.position.z);

    if (now - lastHud > 250) {
      lastHud = now;
      const steps = !alive ? 0 : bedridden ? v.steps * 0.05 : falling ? 0 : v.steps;
      const state = !alive ? '<b style="color:#ff5c5c">Died</b>' : ep && !ep.done ? `<b style="color:#ffb000">${ep.name}</b> · slow motion, weeks` : 'Everyday life';
      hud.innerHTML = `<div class="big">Age ${t.toFixed(1)}</div><div>${state}</div>` +
        `<table><tr><td>Steps today</td><td>${(Math.round(steps / 100) * 100).toLocaleString()}</td></tr>` +
        `<tr><td>Blood test: RDW</td><td>${alive ? v.rdw.toFixed(1) + ' %' : '–'}</td></tr><tr><td>Blood test: NLR</td><td>${alive ? v.nlr.toFixed(1) : '–'}</td></tr>` +
        `<tr><td>Bounce-back time</td><td>${q0.ok ? (52 / q0.rate).toFixed(0) + ' wk' : 'none'}</td></tr></table>` +
        `<div class="gauge"><i style="left:${(4 + 92 * s01).toFixed(0)}%"></i></div><div class="ends"><span>healthy</span><span>point of no return</span></div>` +
        (bedridden ? '<div style="color:#ffb000">Injury/illness is tilting the valley</div>' : '') + (deathNote ? `<div style="color:#ff5c5c">${deathNote}</div>` : '');
    }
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
  C.append(el('p', { class: 'note', html: 'A fall knocks the body off balance at once: the ball is thrown up the valley side. An injury or illness also keeps pushing for weeks: the whole valley tilts and its rim drops. Time slows to weeks until the ball rolls back or goes over the rim. Shock sizes are my assumptions, not measured.' }));
  C.append(el('h3', {}, 'Grounding'));
  C.append(el('table', { class: 'sweep', html: '<tr><th>Human quantity</th><th>Paper</th><th>This model</th></tr><tr><td>Lifespan limit</td><td>about 120 yr</td><td>120</td></tr><tr><td>Mean / median life</td><td>70–80 yr</td><td>78</td></tr><tr><td>Mortality doubling</td><td>about 8 yr</td><td>7.7</td></tr><tr><td>Recovery time at 40</td><td>about 4 wk</td><td>6.1</td></tr>' }));
  C.append(el('p', { class: 'note', html: 'DOSI (dynamic organism state indicator, Pyrkov et al. 2021) is one number computed from a routine blood count; daily step counts fluctuate and recover the same way. It is the model\'s z0. The steps, RDW (red-cell size spread) and NLR (neutrophil/lymphocyte ratio) shown are my illustrative read-outs of z0, not Pyrkov\'s weights. All four numbers above cannot be matched at once with Eq. 1; I matched the first three.' }));
  const hud = document.getElementById('person-hud');
  document.getElementById('person-legend').innerHTML = '<b>Ball</b> = this person\'s blood-test score today. <b>Valley</b> = how strongly the body pulls it back to healthy (green). <b>Red rim</b> = point of no return. Rows further back = the same valley in later years: it gets shallower and vanishes at 120.';

  // ---------- charts ----------
  const R = document.getElementById('person-charts');
  const c1 = chartBox(R, 'Blood-test score (DOSI) around the disruption'), c2 = chartBox(R, 'Recovery time by age (weeks)'), c3 = chartBox(R, 'Chance of dying within a year, by age');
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
        acc += ((slow ? 2.5 * WK : S.speed) * dtMs) / 1000 / DT;
        while (acc >= 1 && alive) { step(); acc -= 1; if (!slow !== !(ep && !ep.done)) { acc = 0; break; } }
        if (t >= 129) { alive = false; deathNote = 'reached the end of the simulated range'; }
      }
      redraw(now, dtMs / 1000);
      stage.render();
    }
    requestAnimationFrame(tick);
  }
  tick();
  return { setActive: (a) => { S.active = a; lastMs = performance.now(); } };
}
