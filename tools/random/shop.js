/* Цех на одном компьютере: случайные действия офиса и станций на базе симулятора, проверка правил после каждого, F5 каждые 60 шагов —
   база и экраны после F5 те же. Ответ — сколько правил нарушено. */
const page=require('./shop-page');
module.exports=async({p,errs,f5,importBase,seed,steps,base,verbose})=>{
 const N=steps||350,known=new Map(),trail=[],cnt={};let nAct=0,bad=0;const fail=(...a)=>{bad++;console.log(...a);};
 await importBase(base);await p.evaluate(()=>{window.GF_SCOPE_CHECK=true;});await p.evaluate(page);await p.evaluate(s=>FZ.seed(s),seed);
 for(let i=0;i<N;i++){
  const e0=errs.length;
  const r=await p.evaluate(()=>{const x=FZ.step();if(x.res==='skip')return x;try{render();}catch(e){x.render=String(e.stack).slice(0,300);}let b;try{b=FZ.check();}catch(e){b=['CHECK '+String(e.stack).slice(0,400)];}if(x.led)b.push(x.led);if(FZ.rnd()<0.35){const d=FZ.digest2();if(d)b.push('кэш ≠ база: '+d);}x.bad=b;x.found=FZ.found;FZ.found=null;return x;});
  if(r.res==='skip')continue;nAct++;cnt[r.name.replace(/\d$/,'')]=(cnt[r.name.replace(/\d$/,'')]||0)+1;trail.push(i+' '+r.name+' '+r.res.slice(0,170));
  if(verbose)console.log(trail[trail.length-1]);
  const fresh=(r.bad||[]).concat(r.found||[],r.render?['render '+r.render]:[],/^THROW/.test(r.res)?[r.res]:[]).filter(x=>!known.has(x));
  if(fresh.length){fresh.forEach(x=>known.set(x,i));fail('\n### step',i,'seed',seed,fresh.slice(0,8).join('\n    '),'\n  trail:\n   '+trail.slice(-7).join('\n   '));}
  if(errs.length>e0)fail('\n!!! page error, step',i,r.name,r.res.slice(0,150),'\n   ',errs.slice(e0).join('\n    ').slice(0,900));
  if(i%60===59){
   const before=await p.evaluate(async()=>{tab='dashboard';stationCode='';await storageFlush();const st=S=>S;return {db:JSON.stringify(DB),dg:FZ.digest(),mine:[...FZ.mine],gone:FZ.gone||[],off:[...(FZ.officeRecut||[])]};});
   let imp=await p.evaluate(()=>{try{prepareImportedState(JSON.parse(JSON.stringify(DB)));return '';}catch(e){return e.message;}});if(imp)fail('\n### import refuses the base, step',i,imp);
   await f5();await p.evaluate(page);
   const after=await p.evaluate(([m,g,s,of])=>{m.forEach(x=>FZ.mine.add(x));FZ.gone=g;FZ.officeRecut=new Set(of);FZ.seed(s);return {db:JSON.stringify(DB),dg:FZ.digest()};},[before.mine,before.gone,seed*1000+i,before.off]);
   Object.keys(before.dg).forEach(k=>{const a=JSON.stringify(before.dg[k]),b=JSON.stringify(after.dg[k]);if(a!==b){let j=0;while(a[j]===b[j])j++;fail('\n### after F5 another:',k,'step',i,'\n  was ',a.slice(Math.max(0,j-60),j+160),'\n  now',b.slice(Math.max(0,j-60),j+160));}});
   const canon=x=>Array.isArray(x)?x.map(canon):x&&typeof x==='object'?Object.keys(x).sort().reduce((m,k)=>{const v=canon(x[k]);if(v!==false&&v!==''&&v!=null&&!(Array.isArray(v)&&!v.length)&&!(typeof v==='object'&&!Object.keys(v).length))m[k]=v;return m;},{}):x;
   if(before.db!==after.db){const A=canon(JSON.parse(before.db)),B=canon(JSON.parse(after.db));Object.keys(Object.assign({},A,B)).forEach(t=>{const a=JSON.stringify(A[t]),b=JSON.stringify(B[t]);if(a===b)return;if(Array.isArray(A[t])&&Array.isArray(B[t])&&JSON.stringify(A[t].map(x=>JSON.stringify(x)).sort())===JSON.stringify(B[t].map(x=>JSON.stringify(x)).sort())){console.log('F5: порядок',t);return;}let j=0;while(a&&b&&a[j]===b[j])j++;fail('\n### F5 changed the base:',t,'step',i,'\n  was ',(a||'none').slice(Math.max(0,j-120),j+120),'\n  now',(b||'none').slice(Math.max(0,j-120),j+120));});}
  }
 }
 return {bad,text:nAct+' actions '+JSON.stringify(cnt)};
};
