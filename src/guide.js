// Analytical snapshots of the published reduced model, using the exact human preset.
import { H, geom, U, J40 } from './person/model.js';
export function snapshot(age, force=0) {
  const J=force*J40,q=geom(age,J), ref=geom(age), baseline=U(ref.zw,age,0);
  return {age,force,J,q,ref,baseline,barrier:q.ok?(U(q.zb,age,J)-U(q.zw,age,J))/H.D0:null,
    tau:q.ok?52/q.rate:null,sd:q.ok?Math.sqrt(H.D0/q.rate):null,
    critical:(ref.eps*ref.eps/(4*H.g)-ref.h)/J40};
}
export function initGuide(open) {
  const $=id=>document.getElementById(id),cv=$('guide-landscape'),ctx=cv.getContext('2d');
  const fmt=(x,d=2)=>Number.isFinite(x)?Number(x.toFixed(d)).toLocaleString('en-US'):'—';
  const info=(l,v)=>'<div><small>'+l+'</small><strong>'+v+'</strong></div>';
  function render(){
    let age=+$('guide-age').value,force=+$('guide-force').value,showYoung=$('guide-compare').checked,s=snapshot(age,force),young=snapshot(40),base=snapshot(age),ref=s.ref;
    $('guide-age-out').textContent=age+' years';$('guide-force-out').textContent=force.toFixed(1)+' ×';
    $('guide-metrics').innerHTML=[['Recovery time (small perturbation)',s.tau===null?'No stable well':fmt(s.tau,1)+' wk'],['Barrier / noise intensity',s.barrier===null?'No barrier':fmt(s.barrier)],['Approx. local RMS fluctuation',s.sd===null?'Not defined':fmt(s.sd)+' z₀'],['Force that removes local barrier',fmt(s.critical)+' × J₄₀']].map(x=>info(...x)).join('');
    $('guide-reading').textContent=s.q.ok?
     'At age '+age+', '+(force===0?'the unforced':'this tilted')+' snapshot has a locally stable well and a separate escape barrier. '+(age>40?'Compared with age 40, the unforced barrier is '+fmt(base.barrier/young.barrier*100,1)+'% as large. ':'')+'A small displacement near the well decays exponentially with time constant '+fmt(s.tau,1)+' weeks. The barrier/noise ratio is a dimensionless model quantity, not a probability of death.':
     'At this force and age, the stable and unstable fixed points have merged or disappeared. The instantaneous deterministic landscape no longer has a restoring well. This does not predict an individual clinical event or survival; time dependence and noise still matter.';
    let W=Math.max(280,cv.clientWidth||900),Hh=Math.max(250,Math.round(W*.49)),dpr=Math.min(2,window.devicePixelRatio||1);if(cv.width!==Math.round(W*dpr)||cv.height!==Math.round(Hh*dpr)){cv.width=Math.round(W*dpr);cv.height=Math.round(Hh*dpr);cv.style.height=Hh+'px';}ctx.setTransform(dpr,0,0,dpr,0,0);let L=W<500?48:64,R=14,T=30,B=45,xlo=-2,xhi=13,range=Array.from({length:301},(_,k)=>xlo+(xhi-xlo)*k/300);
    let lines=[{s:base,c:'#77aece',name:'Current age, no load',dash:[6,5]}];if(showYoung)lines.unshift({s:young,c:'#9caac0',name:'Age 40, no load',dash:[3,5]});if(force!==0)lines.push({s,c:'#f2d385',name:'Current age + stress',dash:[]});else lines[lines.length-1].dash=[];
    const energy=(line,z)=>(U(z,line.s.age,line.s.J)-line.s.baseline)/H.D0;
    let ymin=-3,ymax=15;for(let line of lines){if(line.s.q.ok){ymax=Math.max(ymax,energy(line,line.s.q.zb)+1);ymin=Math.min(ymin,energy(line,line.s.q.zw)-1)}}
    const xp=z=>L+(W-L-R)*(z-xlo)/(xhi-xlo),yp=u=>Hh-B-(Hh-T-B)*(u-ymin)/(ymax-ymin);
    ctx.fillStyle='#09121b';ctx.fillRect(0,0,W,Hh);ctx.font='13px system-ui';ctx.fillStyle='#b6cfde';for(let i=0;i<=5;i++){let x=xlo+(xhi-xlo)*i/5,y=ymin+(ymax-ymin)*i/5;ctx.strokeStyle='#263e4d';ctx.beginPath();ctx.moveTo(xp(x),T);ctx.lineTo(xp(x),Hh-B);ctx.moveTo(L,yp(y));ctx.lineTo(W-R,yp(y));ctx.stroke();ctx.textAlign='center';ctx.fillText(fmt(x,1),xp(x),Hh-B+18);ctx.textAlign='right';ctx.fillText(fmt(y,1),L-6,yp(y)+4);}
    ctx.save();ctx.beginPath();ctx.rect(L,T,W-L-R,Hh-T-B);ctx.clip();
    for(let line of lines){ctx.strokeStyle=line.c;ctx.lineWidth=line.s===s||force===0&&line.s===base?3:1.7;ctx.setLineDash(line.dash);ctx.beginPath();range.forEach((z,k)=>{let y=energy(line,z);k?ctx.lineTo(xp(z),yp(y)):ctx.moveTo(xp(z),yp(y))});ctx.stroke();}ctx.setLineDash([]);
    const actual={s};if(s.q.ok){for(let [z,c,txt] of [[s.q.zw,'#71d5a2','Stable well'],[s.q.zb,'#ff9986','Escape barrier']]){let yy=yp(energy(actual,z));ctx.fillStyle=c;ctx.beginPath();ctx.arc(xp(z),yy,5.5,0,Math.PI*2);ctx.fill();ctx.font='bold 12px system-ui';ctx.textAlign=z>9?'right':'left';ctx.fillText(txt,xp(z)+(z>9?-9:9),Math.max(T+13,yy-11))}ctx.strokeStyle='#e9cd85';ctx.lineWidth=1.5;ctx.setLineDash([3,4]);ctx.beginPath();ctx.moveTo(xp(s.q.zw),yp(energy(actual,s.q.zw)));ctx.lineTo(xp(s.q.zb),yp(energy(actual,s.q.zw)));ctx.lineTo(xp(s.q.zb),yp(energy(actual,s.q.zb)));ctx.stroke();ctx.setLineDash([]);}
    ctx.restore();ctx.fillStyle='#b6cfde';ctx.textAlign='left';ctx.fillText(W<500?'Potential U / D₀':'Potential U / D₀ (relative to unforced minimum at each age)',L,17,W-L-R);ctx.textAlign='center';ctx.fillText('Latent stress state z₀ (model units)',(L+W-R)/2,Hh-8,W-L-R);
    $('guide-legend').innerHTML=lines.map(l=>'<span><i style="background:'+l.c+'"></i>'+l.name+'</span>').join('')+'<span><i style="background:#71d5a2"></i>Restoring well</span><span><i style="background:#ff9986"></i>Barrier</span>';
  }
  for(let id of ['guide-age','guide-force','guide-compare'])$(id).addEventListener('input',render);
  document.querySelectorAll('[data-guide-case]').forEach(b=>b.addEventListener('click',()=>{const [age,force]=b.dataset.guideCase.split(',');$('guide-age').value=age;$('guide-force').value=force;render()}));
  document.querySelectorAll('[data-open-tab]').forEach(b=>b.addEventListener('click',()=>open(b.dataset.openTab)));
  let lastWidth=0;new ResizeObserver(()=>{let w=cv.clientWidth;if(w&&w!==lastWidth){lastWidth=w;render()}}).observe(cv.parentElement);render();return {setActive:on=>{if(on)render()}};
}
