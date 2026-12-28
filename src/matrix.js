import { el } from './ui.js';
import { VARIANTS } from './aging/model.js';

const AXIS = { baseline: 'Baseline', rep: 'Representation', damage: 'Ruleset: damage law', noise: 'Ruleset: noise', shape: 'Ruleset: nonlinearity', env: 'Environment' };
const MARK = { pass: 'holds', weak: 'partly', fail: 'breaks' };

export function initMatrix(openInAging) {
  const root = document.getElementById('matrix');
  const data = {};
  const head = el('div', {},
    el('h2', {}, 'Which conclusions survive which change?'),
    el('p', {}, 'Each row changes exactly one ingredient of the paper model; each column is one conclusion of the paper, re-tested numerically on a simulated cohort. ',
      'Green = holds, amber = holds only qualitatively, red = breaks. Tap, focus or hover a cell for the measured numbers; click a row label to open that variant in the 3D view. ',
      'Thresholds are my own and are listed in the README; parameters are illustrative, not fitted.'));
  const bar = el('div', { class: 'bar' }, el('div'));
  const status = el('span', { class: 'note' }, '');
  const btn = el('button', { onclick: recompute }, 'Recompute in browser (about 3 min)');
  const detail = el('p', { class: 'guide-note', role: 'status', 'aria-live': 'polite' }, 'Select a matrix cell to read its actual diagnostic values.');
  const tables = el('div');
  root.append(head, el('div', { class: 'btns' }, btn, status), bar, detail, tables);

  function render() {
    tables.innerHTML = '';
    for (const preset of ['stable', 'unstable']) {
      const m = data[preset];
      if (!m) continue;
      const defs = m.claimDefs;
      const t = el('table');
      t.append(el('tr', {}, el('th', {}, 'Variant'), el('th', {}, 'median / 99th pct / tmax'), defs.map(([, label]) => el('th', {}, label))));
      let axis = null;
      for (const row of m.rows) {
        if (row.axis !== axis) { axis = row.axis; t.append(el('tr', { class: 'axis' }, el('td', { colspan: defs.length + 2 }, AXIS[axis]))); }
        t.append(el('tr', {},
          el('td', {}, el('a', { href: '#', style: 'color:#58a6ff;text-decoration:none', onclick: (e) => { e.preventDefault(); openInAging(preset, row.variant); } }, row.label)),
          el('td', { class: 'num' }, `${row.med.toFixed(1)} / ${row.q99.toFixed(1)} / ${Number.isFinite(row.tMax) && row.tMax !== null ? row.tMax.toFixed(1) : 'none'}`),
          defs.map(([id, label]) => {
            const c = row.claims[id];
            const reveal = () => { detail.textContent = `${row.label} | ${label}: ${c.text}`; };
            return el('td', { class: 'g ' + c.grade, title: c.text, tabindex: '0', role: 'button', 'aria-label': `${row.label} ${label}: ${MARK[c.grade]}`, onmouseenter: reveal, onfocus: reveal, onclick: reveal, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); reveal(); } } }, MARK[c.grade]);
          })));
      }
      const others = m.rows.filter((r) => r.axis !== 'baseline');
      t.append(el('tr', {}, el('td', {}, el('b', {}, 'Survives (holds / partly / breaks)')), el('td'),
        defs.map(([id]) => { const k = (g) => others.filter((r) => r.claims[id].grade === g).length; return el('td', { class: 'num' }, `${k('pass')} / ${k('weak')} / ${k('fail')}`); })));
      tables.append(el('h2', {}, preset === 'stable' ? 'Stable regime (human-like preset)' : 'Unstable regime (fly/worm-like preset)'), el('div', {class:'matrix-scroll'},t));
    }
  }

  function recompute() {
    btn.disabled = true;
    const w = new Worker(new URL('./aging/worker.js', import.meta.url), { type: 'module' });
    const total = 16 + 14;
    let k = 0;
    for (const p of ['stable', 'unstable']) data[p] = null;
    w.onmessage = ({ data: d }) => {
      if (d.type === 'cell') { k++; bar.firstChild.style.width = (100 * k) / total + '%'; status.textContent = `${d.preset}: ${d.row.label}`; }
      if (d.type === 'matrixPart') { data[d.preset] = d.m; render(); }
      if (d.type === 'matrix') { btn.disabled = false; status.textContent = 'Recomputed with 2000 individuals per run.'; w.terminate(); }
    };
    w.onerror = () => { btn.disabled = false; status.textContent = 'Recompute failed; reload to restore cached results.'; w.terminate(); };
    w.postMessage({ type: 'matrix', n: 2000 });
  }

  fetch(import.meta.env.BASE_URL + 'robustness.json').then((r) => r.json()).then((j) => { Object.assign(data, j); status.textContent = 'Showing precomputed results (3000 individuals per run).'; render(); })
    .catch(() => { status.textContent = 'No precomputed results found; recompute.'; });
  return {};
}
