// Small DOM and chart helpers (no dependencies).
export const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'html') e.innerHTML = v; else e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k);
  return e;
};

export function select(parent, label, options, value, onChange, base) {
  const s = el('select', { onchange: () => { mark(); onChange(s.value); } }, Object.entries(options).map(([k, v]) => el('option', { value: k }, typeof v === 'string' ? v : v.label)));
  s.value = value;
  const mark = () => s.classList.toggle('mod', base !== undefined && s.value !== String(base));
  mark();
  parent.append(el('label', { class: 'row' }, label, s));
  return s;
}

export function slider(parent, label, { min, max, step, value, fmt = (v) => v }, onChange) {
  const v = el('span', { class: 'v' }, fmt(value));
  const s = el('input', { type: 'range', min, max, step, value, oninput: () => { v.textContent = fmt(Number(s.value)); onChange(Number(s.value)); } });
  parent.append(el('label', { class: 'row' }, el('span', {}, label, v), s));
  return s;
}

export function check(parent, label, value, onChange) {
  const c = el('input', { type: 'checkbox', onchange: () => onChange(c.checked) });
  c.checked = value;
  parent.append(el('label', { class: 'chk' }, c, label));
  return c;
}

export function chartBox(parent, title) {
  const cap = el('div', { class: 'cap' }), cv = el('canvas');
  cap.innerHTML = `<b>${title}</b>`;
  parent.append(el('div', { class: 'chart' }, cap, cv));
  return { cv, setNote: (t) => { cap.innerHTML = `<b>${title}</b> ${t || ''}`; } };
}

const nice = (lo, hi, n = 4) => {
  const span = hi - lo || 1, raw = span / n, mag = 10 ** Math.floor(Math.log10(raw));
  const st = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const out = [];
  for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) out.push(Number(v.toPrecision(10)));
  return out;
};
const fmt = (v) => (Math.abs(v) >= 1000 || (Math.abs(v) < 0.01 && v !== 0) ? v.toExponential(0) : String(Number(v.toPrecision(3))));

// series: [{ x, y, color, dash, pts, width }]; vlines: [{ x, color, label }]
export function drawChart(cv, { series, vlines = [], xr, yr, logy = false, xlabel = '' }) {
  const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
  if (!W) return;
  if (cv.width !== W * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
  const c = cv.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);
  const ty = (v) => (logy ? Math.log10(v) : v);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const s of series) for (let i = 0; i < s.x.length; i++) {
    const y = ty(s.y[i]);
    if (!Number.isFinite(y) || !Number.isFinite(s.x[i])) continue;
    x0 = Math.min(x0, s.x[i]); x1 = Math.max(x1, s.x[i]); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  if (xr) [x0, x1] = xr;
  if (yr) { y0 = yr[0] ?? y0; y1 = yr[1] ?? y1; }
  if (!Number.isFinite(x0 + y0)) { x0 = 0; x1 = 1; y0 = 0; y1 = 1; }
  if (y1 - y0 < 1e-12) { y1 += 0.5; y0 -= 0.5; }
  const L = 40, R = 8, T = 8, B = 22, px = (x) => L + ((x - x0) / (x1 - x0)) * (W - L - R), py = (y) => H - B - ((y - y0) / (y1 - y0)) * (H - T - B);
  c.font = '10px system-ui'; c.fillStyle = '#8b96a5'; c.strokeStyle = '#222a34'; c.lineWidth = 1;
  c.textAlign = 'center';
  for (const v of nice(x0, x1, 5)) { c.beginPath(); c.moveTo(px(v), T); c.lineTo(px(v), H - B); c.stroke(); c.fillText(fmt(v), px(v), H - B + 12); }
  c.textAlign = 'right';
  for (const v of nice(y0, y1, 4)) { c.beginPath(); c.moveTo(L, py(v)); c.lineTo(W - R, py(v)); c.stroke(); c.fillText(logy ? '1e' + fmt(v) : fmt(v), L - 4, py(v) + 3); }
  c.textAlign = 'right'; c.fillText(xlabel, W - R, H - 2);
  c.save(); c.beginPath(); c.rect(L, T, W - L - R, H - T - B); c.clip();
  for (const v of vlines) {
    if (!Number.isFinite(v.x)) continue;
    c.strokeStyle = v.color; c.setLineDash(v.dash || [4, 3]); c.beginPath(); c.moveTo(px(v.x), T); c.lineTo(px(v.x), H - B); c.stroke(); c.setLineDash([]);
    if (v.label) { c.fillStyle = v.color; c.textAlign = px(v.x) > W - 60 ? 'right' : 'left'; c.fillText(v.label, px(v.x) + (px(v.x) > W - 60 ? -3 : 3), T + 10 + (v.row || 0) * 11); }
  }
  for (const s of series) {
    c.strokeStyle = c.fillStyle = s.color; c.lineWidth = s.width || 1.6; c.setLineDash(s.dash || []);
    if (s.pts) { for (let i = 0; i < s.x.length; i++) { const y = ty(s.y[i]); if (Number.isFinite(y)) { c.beginPath(); c.arc(px(s.x[i]), py(y), 2.2, 0, 7); c.fill(); } } continue; }
    c.beginPath();
    let pen = false;
    for (let i = 0; i < s.x.length; i++) {
      const y = ty(s.y[i]);
      if (!Number.isFinite(y)) { pen = false; continue; }
      if (pen) c.lineTo(px(s.x[i]), py(y)); else c.moveTo(px(s.x[i]), py(y));
      pen = true;
    }
    c.stroke(); c.setLineDash([]);
  }
  c.restore();
}
