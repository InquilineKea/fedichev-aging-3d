import { initPerson } from './person/view.js';
import { initAging } from './aging/view.js';
import { initMatrix } from './matrix.js';
import { initWealth } from './wealth/view.js';
import { initGuide } from './guide.js';

const tabs = { guide: null, person: null, aging: null, matrix: null, wealth: null };
const failed = new Set();
function show(name, updateUrl=true) {
  if (!Object.hasOwn(tabs,name)) name = 'guide';
  for (const [k,t] of Object.entries(tabs)) if(t?.setActive)t.setActive(false);
  document.querySelectorAll('nav button').forEach(b=>{const active=b.dataset.tab===name;b.classList.toggle('on',active);b.setAttribute('aria-pressed',String(active))});
  document.querySelectorAll('.tab').forEach(s=>s.classList.toggle('on',s.id==='tab-'+name));
  document.body.dataset.tab=name;
  if(updateUrl){const u=new URL(location.href);if(name==='guide')u.searchParams.delete('tab');else u.searchParams.set('tab',name);history.replaceState(null,'',u);}
  try {
    if(!tabs[name]&&!failed.has(name)){
      if(name==='guide') tabs.guide=initGuide(show);
      if(name==='person') tabs.person=initPerson();
      if(name==='aging') tabs.aging=initAging();
      if(name==='matrix') tabs.matrix=initMatrix((preset,variant)=>{show('aging');if(tabs.aging)tabs.aging.setConfig(preset,variant);});
      if(name==='wealth') tabs.wealth=initWealth();
    }
    if(tabs[name]?.setActive)tabs[name].setActive(true);
  }catch(error){
    failed.add(name);
    console.warn('View unavailable:',name,error);
    const root=document.getElementById('tab-'+name);
    if(root){const box=document.createElement('div');box.className='view-fallback';box.innerHTML='<h2>This view could not initialize</h2><p>This 3D view needs a working WebGL context. The 2D guide and precomputed robustness matrix can still be explored without one.</p><div class="btns"><button data-choice="guide">Open 2D guide</button><button data-choice="matrix">Open robustness matrix</button></div>';root.replaceChildren(box);box.querySelectorAll('button').forEach(b=>b.onclick=()=>show(b.dataset.choice));root.classList.add('failed');}
  }
  window.scrollTo({top:0,left:0});
}
document.querySelectorAll('nav button').forEach(b=>b.addEventListener('click',()=>show(b.dataset.tab)));
show(new URLSearchParams(location.search).get('tab')||'guide',false);
