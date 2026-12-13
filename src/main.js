import { initPerson } from './person/view.js';
import { initAging } from './aging/view.js';
import { initMatrix } from './matrix.js';
import { initWealth } from './wealth/view.js';

const tabs = { person: null, aging: null, matrix: null, wealth: null };
function show(name) {
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
  document.querySelectorAll('.tab').forEach((s) => s.classList.toggle('on', s.id === 'tab-' + name));
  if (name === 'person' && !tabs.person) tabs.person = initPerson();
  if (name === 'aging' && !tabs.aging) tabs.aging = initAging();
  if (name === 'matrix' && !tabs.matrix) tabs.matrix = initMatrix((preset, variant) => { show('aging'); tabs.aging.setConfig(preset, variant); });
  if (name === 'wealth' && !tabs.wealth) tabs.wealth = initWealth();
  for (const [k, t] of Object.entries(tabs)) if (t && t.setActive) t.setActive(k === name);
}
document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => show(b.dataset.tab)));
show(new URLSearchParams(location.search).get('tab') || 'person');
