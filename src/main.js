import { initAging } from './aging/view.js';
import { initMatrix } from './matrix.js';
import { initWealth } from './wealth/view.js';

const tabs = { aging: initAging(), matrix: null, wealth: null };
function show(name) {
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
  document.querySelectorAll('.tab').forEach((s) => s.classList.toggle('on', s.id === 'tab-' + name));
  if (name === 'matrix' && !tabs.matrix) tabs.matrix = initMatrix((preset, variant) => { tabs.aging.setConfig(preset, variant); show('aging'); });
  if (name === 'wealth' && !tabs.wealth) tabs.wealth = initWealth();
  for (const [k, t] of Object.entries(tabs)) if (t && t.setActive) t.setActive(k === name);
}
document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => show(b.dataset.tab)));
show(new URLSearchParams(location.search).get('tab') || 'aging');
