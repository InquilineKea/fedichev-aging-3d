import { runRules, RULE_DEFS } from './model.js';

const avg = (rules, seeds) => {
  const rs = seeds.map((seed) => runRules(rules, { seed }));
  const out = {};
  for (const k of Object.keys(rs[0])) {
    if (k === 'extinct') { out[k] = rs.some((r) => r.extinct); continue; }
    const v = rs.map((r) => r[k]).filter(Number.isFinite);
    out[k] = v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
  }
  return out;
};

self.onmessage = ({ data }) => {
  const { rules, seeds } = data;
  const list = [{ axis: 'baseline', label: 'Current ruleset', rules }];
  for (const [axis, def] of Object.entries(RULE_DEFS)) for (const [key, label] of Object.entries(def.options)) {
    if (String(rules[axis]) === key) continue;
    list.push({ axis, label: `${def.label}: ${label}`, rules: { ...rules, [axis]: key } });
  }
  // paired comparisons with heredity on, where carrying capacity can respond
  const ev = { ...rules, repro: 'evolve' };
  list.push({ axis: 'pairs', label: 'Reproduce, trade off', rules: { ...ev, trade: 'off', goods: '2' }, tag: 'evOff' });
  list.push({ axis: 'pairs', label: 'Reproduce, trade on', rules: { ...ev, trade: 'on', goods: '2' }, tag: 'evOn' });
  list.push({ axis: 'pairs', label: 'Reproduce, inheritance on', rules: { ...ev, trade: 'off', goods: '2', inherit: 'on' }, tag: 'evInh' });
  list.push({ axis: 'pairs', label: 'Reproduce, Fedichev stable aging', rules: { ...ev, trade: 'off', goods: '2', aging: 'stable' }, tag: 'evAge' });
  list.forEach((row, k) => {
    row.out = avg(row.rules, seeds);
    self.postMessage({ type: 'row', row, k: k + 1, total: list.length });
  });
  self.postMessage({ type: 'done', rows: list });
};
