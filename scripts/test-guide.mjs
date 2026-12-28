import assert from 'node:assert/strict';
import { snapshot } from '../src/guide.js';
import { geom, U, H, J40 } from '../src/person/model.js';
const close=(x,y,tol=1e-9)=>assert.ok(Math.abs(x-y)<tol,JSON.stringify({x,y}));
for(const age of [20,40,80,100,115]){
 let base=snapshot(age),g=geom(age);assert(base.q.ok);close(base.barrier,g.rate**3/(6*H.g**2*H.D0));close(base.tau,52/g.rate);close(base.sd,Math.sqrt(H.D0/g.rate));
 let half=snapshot(age,base.critical*.5);assert(half.q.ok&&half.barrier<base.barrier&&half.tau>base.tau);let over=snapshot(age,base.critical*1.01);assert(!over.q.ok&&over.barrier===null&&over.tau===null&&over.sd===null);
}
let a=snapshot(40),b=snapshot(80),c=snapshot(100);assert(a.barrier>b.barrier&&b.barrier>c.barrier&&a.tau<b.tau&&b.tau<c.tau);
console.log('PASS: barrier potential equals analytic expression across 5 ages; threshold, stress tilt and age-dependent critical slowing agree with exact person model.');console.table([a,b,c].map(s=>({age:s.age,tauWeeks:s.tau,barrierNoise:s.barrier,criticalForce:s.critical})));
