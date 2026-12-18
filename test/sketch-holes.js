/* Место отверстия в 2D sketch: «бросил примерно, потом размер» (владелец 17.12.2026: «я просто бросаю отверстие
   приблизительно а потом через дистанцию выставляю… 4 от этого края или 4 от этого поинта»; «4 не параллельно а 4 под
   углом 90»; «давай попробуем так»). Два размера задают отверстие; к стороне — 90°, ↔, ↕; к точке — угол, другое
   отверстие, середина стороны, центр; от отверстия — зависимые едут за ним; копия шагом — свои отверстия.
   18.12.2026 — размер ставят инструментом D, как во Fusion («нажал D, выбрал место, от которого измерять»); лишний —
   справочный; отверстие можно поставить и на пустом листе. */
module.exports=async function({page,eq}){
 console.log('sketch holes');const t=await page(undefined,{width:1500,height:950}),p=t.p;
 await p.evaluate(()=>{
  /* рейлинг с косыми сторонами: стороны 1–4 = e5..e8, углы p1..p4 */
  window.shMk=(A)=>{const SK=ShapeSketch,S=SK.empty(),P=(A||[[0,0],[7.2,19.2],[33.6,33.6],[26.4,14.4]]).map(q=>SK.addPt(S,q[0],q[1]).id);
   P.forEach((id,i)=>SK.addSide(S,id,P[(i+1)%P.length]));S.H=[];return S;};
  window.shPerp=(S,e,h)=>{const l=shapeHoleLine(S,e),n={x:-l.u.y,y:l.u.x};return Math.abs(n.x*(h.x-l.A.x)+n.y*(h.y-l.A.y));};
  window.shR=v=>Math.round(v*1e4)/1e4;
  window.shDim=(S,h,ref,v)=>{const r=shapeHoleDimAdd(S,h,ref);if(r.err)return r.err;r.dim.v=v;shapeHolesSolve(S);return '';};
 });

 eq('к косой стороне: 4 под 90° — ровно 4 по перпендикуляру; 4 по ↔ — 4 по X (под 90° меньше); второй размер к другой стороне',await p.evaluate(()=>{
  const S=shMk(),h={id:'h20',x:10,y:8,d:.5};S.H.push(h);
  const a=[shDim(S,h,{t:'e',r:'e8',w:'n'},4),shDim(S,h,{t:'e',r:'e5',w:'n'},5.5)],n=[shR(shPerp(S,'e8',h)),shR(shPerp(S,'e5',h))];
  const S2=shMk(),g={id:'h20',x:10,y:8,d:.5};S2.H.push(g);shDim(S2,g,{t:'e',r:'e8',w:'x'},4);shDim(S2,g,{t:'e',r:'e5',w:'n'},5.5);
  const l=shapeHoleLine(S2,'e8'),xs=l.A.x+(g.y-l.A.y)*(l.B.x-l.A.x)/(l.B.y-l.A.y);
  const S3=shMk(),k={id:'h20',x:10,y:8,d:.5};S3.H.push(k);shDim(S3,k,{t:'e',r:'e8',w:'y'},3);shDim(S3,k,{t:'e',r:'e5',w:'n'},5.5);
  const m=shapeHoleLine(S3,'e8'),ys=m.A.y+(k.x-m.A.x)*(m.B.y-m.A.y)/(m.B.x-m.A.x);
  return {err:a.join(''),perp:n,axisX:shR(Math.abs(g.x-xs)),perpX:shR(shPerp(S2,'e8',g))<4,axisY:shR(Math.abs(k.y-ys)),ok:shapeSketchHoleOk({S},h)};
 }),{err:'',perp:[4,5.5],axisX:4,perpX:true,axisY:3,ok:true});

 eq('к точке: от угла вдоль стороны 9 и 4 под 90°; по прямой от угла; от середины стороны и от центра по ↔ ↕',await p.evaluate(()=>{
  const S=shMk(),h={id:'h20',x:9,y:8,d:.5};S.H.push(h);shDim(S,h,{t:'e',r:'e8',w:'n'},4);const e1=shDim(S,h,{t:'p',r:'p1',w:'a',a:'e8'},9);
  const l=shapeHoleLine(S,'e8'),along=shR(Math.abs(l.u.x*h.x+l.u.y*h.y));
  const S2=shMk(),g={id:'h20',x:9,y:8,d:.5};S2.H.push(g);shDim(S2,g,{t:'e',r:'e8',w:'n'},4);shDim(S2,g,{t:'p',r:'p1',w:'s'},10);
  const S3=shMk(),k={id:'h20',x:15,y:15,d:.5};S3.H.push(k);shDim(S3,k,{t:'c',r:'',w:'x'},0);shDim(S3,k,{t:'m',r:'e6',w:'y'},2);
  const c=shapeHoleCentre(S3),mid=shapeHoleRefPt(S3,{t:'m',r:'e6'});
  return {e1,along,perp:shR(shPerp(S,'e8',h)),straight:shR(Math.hypot(g.x,g.y)),centreX:shR(k.x-c.x),midY:shR(Math.abs(k.y-mid.y))};
 }),{e1:'',along:9,perp:4,straight:10,centreX:0,midY:2});

 eq('от другого отверстия: H2 едет за H1; по кругу (H1 от H2) нельзя; третий размер и два размера в одну сторону — отказ',await p.evaluate(()=>{
  const S=shMk(),h1={id:'h20',x:10,y:8,d:.5},h2={id:'h21',x:20,y:13,d:.5};S.H.push(h1,h2);
  shDim(S,h1,{t:'e',r:'e8',w:'n'},4);shDim(S,h1,{t:'e',r:'e5',w:'n'},5.5);shDim(S,h2,{t:'h',r:'h20',w:'x'},10);shDim(S,h2,{t:'h',r:'h20',w:'y'},5);
  const before=[shR(h2.x-h1.x),shR(h2.y-h1.y)];shapeHoleDims(h1)[1].v=7;shapeHolesSolve(S);const after=[shR(h2.x-h1.x),shR(h2.y-h1.y)],moved=shR(shPerp(S,'e5',h1));
  const loop=shapeHoleDimAdd(S,h1,{t:'h',r:'h21',w:'x'}).err,third=shapeHoleDimAdd(S,h2,{t:'e',r:'e5',w:'n'}).err;
  const S2=shMk(),g={id:'h20',x:10,y:8,d:.5};S2.H.push(g);shDim(S2,g,{t:'e',r:'e8',w:'n'},4);const same=shapeHoleDimAdd(S2,g,{t:'e',r:'e6',w:'n'}).err;
  return {before,after,moved,loop,third,same};
 }),{before:[10,5],after:[10,5],moved:7,loop:'That hole is measured from this one',third:'This hole has 2 sizes, remove one first',same:'Both sizes go the same way, pick another side or direction'});

 eq('копия шагом 10 вдоль стороны 4, ещё 3: свои отверстия, каждое 4 под 90° и C-C 10 от соседа; H1 сдвинули — копии за ним',await p.evaluate(()=>{
  const S=shMk(),h={id:'h20',x:9,y:8,d:.5};S.H.push(h);shDim(S,h,{t:'e',r:'e8',w:'n'},4);shDim(S,h,{t:'p',r:'p1',w:'a',a:'e8'},6);let n=30;
  const r=shapeHoleCopies(S,h,-10,3,{w:'a',a:'e8'},()=>'h'+(n++));S.H=S.H.concat(r.holes);shapeHolesSolve(S);
  const cc=S.H.slice(1).map((q,i)=>shR(Math.hypot(q.x-S.H[i].x,q.y-S.H[i].y))),perp=S.H.map(q=>shR(shPerp(S,'e8',q)));
  shapeHoleDims(h)[1].v=8;shapeHolesSolve(S);const l=shapeHoleLine(S,'e8'),al=S.H.map(q=>shR(Math.abs(l.u.x*q.x+l.u.y*q.y)));
  return {ids:S.H.map(q=>q.id).join(),cc,perp,al,ok:S.H.every(q=>shapeSketchHoleOk({S},q))};
 }),{ids:'h20,h30,h31,h32',cc:[10,10,10],perp:[4,4,4,4],al:[8,18,28,38],ok:true});

 eq('положили на кромку (стекло повернули целиком): размеры к сторонам и углам те же; сторону удалили — размер плохой, отверстие стоит; размеры сохраняются',await p.evaluate(()=>{
  const A=[[0,0],[7.2,19.2],[33.6,33.6],[26.4,14.4]],t=-Math.atan2(19.2,7.2),R=A.map(q=>[q[0]*Math.cos(t)-q[1]*Math.sin(t),q[0]*Math.sin(t)+q[1]*Math.cos(t)]);
  const one=P=>{const S=shMk(P),h={id:'h20',x:P[0][0]+P[3][0]*.3,y:P[0][1]+P[3][1]*.3+1,d:.5};S.H.push(h);shDim(S,h,{t:'e',r:'e8',w:'n'},4);shDim(S,h,{t:'p',r:'p1',w:'s'},9);
   return {S,h,sig:[shR(shPerp(S,'e8',h)),shR(shPerp(S,'e5',h)),shR(shPerp(S,'e6',h)),shR(shPerp(S,'e7',h))]};};
  const a=one(A),b=one(R);
  const S=a.S,h=a.h,at=[h.x,h.y].join();S.E=S.E.filter(e=>e.id!=='e8');shapeHolesSolve(S);
  const kept=shapeNormalizeSketch(JSON.parse(JSON.stringify(Object.assign({},b.S)))).H[0].dims;
  return {same:JSON.stringify(a.sig)===JSON.stringify(b.sig),bad:shapeHoleDims(h).map(d=>shapeHoleBad(S,d)),stays:[h.x,h.y].join()===at,ok:shapeSketchHoleOk({S},h),kept:kept.map(d=>d.t+d.w+d.v).join()};
 }),{same:true,bad:[true,false],stays:true,ok:false,kept:'en4,ps9'});

 eq('2D sketch, D как во Fusion: отверстие → сторона → место числа → поле; к стороне под 90°, линия там, где число; ↔ от H1; третий размер — справочный; список: число двигает, × убирает',await (async()=>{
  const run=(f,a)=>p.evaluate(f,a);
  await run(()=>{cancelShapeEdit();tab='configurators';openShapeNew('smart');sDraft.w='48';sDraft.h='60';sDraft.thickness='10';render();shapeSketchOpen();
   const SK=ShapeSketch,S=SK.empty(),ids=[[0,0],[40,0],[40,30],[0,30]].map(q=>SK.addPt(S,q[0],q[1]).id);ids.forEach((id,i)=>SK.addSide(S,id,ids[(i+1)%4]));
   S.H=[{id:'h1',x:10,y:10,d:.5},{id:'h2',x:25,y:12,d:.5}];shapeSketchWin.app.set(S);});
  const b=await (await p.$("[data-sk='cv']")).boundingBox(),at=(x,y)=>run(([x,y])=>{const v=shapeSketchWin.app.view();return [v.x+x*v.s,v.y-y*v.s];},[x,y]);
  const tap=async(x,y)=>{const q=await at(x,y);await p.mouse.move(b.x+q[0],b.y+q[1],{steps:3});await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(60);};
  const H=()=>run(()=>shapeSketchWin.app.sketch().H);
  /* hole, ref, place; typed: число в поле */
  const size=async(h,ref,place,typed)=>{await tap(h[0],h[1]);await tap(ref[0],ref[1]);const q=await at(place[0],place[1]);await p.mouse.move(b.x+q[0],b.y+q[1],{steps:4});await p.waitForTimeout(60);
   await tap(place[0],place[1]);const f=await run(()=>(document.querySelector('.sk [data-sk="q-edit"]')||{}).value||'');if(typed!=null){await p.keyboard.type(typed);await p.keyboard.press('Enter');await p.waitForTimeout(60);}return f;};
  await p.click('.sk [data-t="dim"]');const r={};
  r.field=await size([10,10],[30,0],[14,5],'6');await size([10,6],[0,22],[5,15],'7');
  const h1=(await H())[0];r.h1=[h1.x,h1.y];
  /* линия размера — там, где поставили число: у стороны 1 вертикальная на x = 14, выноска от центра */
  r.line=await run(()=>{const l=shapeSketchWin.app.labels().filter(q=>q.d&&q.d.k==='hd'&&q.d.hole.h==='h1');return l.map(q=>q.d.w).sort().join();});
  await size([25,12],[7,6],[16,2],'15');r.h2x=(await H())[1].x;
  await size([22,12],[40,0],[35,8],'');await p.keyboard.press('Enter');await p.waitForTimeout(60);
  /* третий размер к середине верхней стороны — справочный, отверстие не двигает */
  const before=(await H())[1];await size([22,12],[20,30],[28,22],null);const after=(await H())[1];
  r.ref=[after.x===before.x&&after.y===before.y,(after.refs||[]).map(d=>d.t+d.w).join(),await run(()=>(document.querySelector('[data-sk="toast"]')||{}).textContent||'')];
  r.grey=await run(()=>[...document.querySelectorAll('.sk [data-sk="holes"] .hd.ref .rv')].map(e=>e.textContent).join());
  r.list=await run(()=>[...document.querySelectorAll('.sk [data-sk="holes"] .hl')].map(e=>e.querySelector('.sk-row span:nth-of-type(3)').textContent).join());
  r.noSize=await run(()=>!document.querySelector('.sk [data-sk="holes"] [data-ha]'));
  await p.fill('.sk [data-hv="h1:0"]','5');await p.keyboard.press('Enter');await p.waitForTimeout(60);r.edit=(await H())[0].y;
  await p.click('.sk [data-hx="h1:1"]');await p.waitForTimeout(60);r.left=(await H())[0].dims.length;
  await p.click('.sk [data-hrx="h2:0"]');await p.waitForTimeout(60);r.refGone=((await H())[1].refs||[]).length;
  await run(()=>shapeSketchClose());return r;
 })(),{field:'10',h1:[7,6],line:'n,n',h2x:22,ref:[true,'my','Reference size · it does not move the hole'],grey:'(18)',list:'2 / 2,2 / 2',noSize:true,edit:5,left:1,refGone:0});

 eq('пустой лист: отверстие ставится до линий, Select его берёт, щелчок мимо — линия; первая точка не сдвигает отверстие; выделили всё и Delete — уходит и оно',await (async()=>{
  const run=(f,a)=>p.evaluate(f,a),r={};
  await run(()=>{cancelShapeEdit();tab='configurators';openShapeNew('smart');render();shapeSketchOpen();});
  const b=await (await p.$("[data-sk='cv']")).boundingBox(),click=async(x,y)=>{await p.mouse.move(b.x+x,b.y+y,{steps:3});await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(60);};
  const tool=()=>run(()=>(document.querySelector('.sk .tb .t.on')||{}).dataset.t),scr=()=>run(()=>{const s=shapeSketchWin.app.sketch(),v=shapeSketchWin.app.view(),h=s.H[0];return [Math.round(v.x+h.x*v.s),Math.round(v.y-h.y*v.s)];});
  await p.click('.sk [data-t="hole"]');await click(500,300);await p.keyboard.press('Escape');r.placed=await run(()=>shapeSketchWin.app.sketch().H.length);
  await p.click('.sk [data-t="sel"]');r.sel=await tool();await click(500,300);r.pop=await run(()=>!!document.querySelector('.sk .pop [data-sk="q-hd"]'));await p.keyboard.press('Escape');
  await click(700,200);r.miss=[await tool(),await run(()=>document.activeElement&&document.activeElement.dataset.sk)];await p.keyboard.press('Escape');await p.keyboard.press('Escape');
  const s0=await scr();await p.click('.sk [data-t="rect"]');await click(300,500);r.still=JSON.stringify(await scr())===JSON.stringify(s0);
  await p.keyboard.type('40');await p.keyboard.press('Tab');await p.keyboard.type('30');await p.keyboard.press('Enter');await p.waitForTimeout(80);
  r.rect=await run(()=>{const s=shapeSketchWin.app.sketch();return s.E.length+' '+s.H.length;});
  await p.keyboard.press(process.platform==='darwin'?'Meta+A':'Control+A');await p.keyboard.press('Delete');await p.waitForTimeout(80);
  r.cleared=await run(()=>{const s=shapeSketchWin.app.sketch();return s.E.length+' '+(s.H||[]).length;});
  await run(()=>shapeSketchClose());return r;
 })(),{placed:1,sel:'sel',pop:true,miss:['line','q-len'],still:true,rect:'4 1',cleared:'0 0'});

 /* Владелец 18.12.2026: «30 7/16 почему из чудного места»; «он не показывает мною построенных размеров»; «числа налезают»;
    «цвет как у линий, а при выборе — как у выбранной линии». Фигура — его Z 48 1/2 × 34 7/16. */
 const Z=[[0,0],[9.4375,0],[31.375,16.1875],[48.5,16.1875],[48.5,21.375],[48.5,34.4375],[28,34.4375],[0,14.3125]];
 const open=(A,H)=>p.evaluate(([A,H])=>{window.alert=()=>{};try{shapeSketchClose();}catch(e){}cancelShapeEdit();tab='configurators';openShapeNew('smart');sDraft.w='48';sDraft.h='60';sDraft.thickness='6';render();shapeSketchOpen();
  const S=shMk(A);H.forEach((h,i)=>{S.H.push({id:'h'+(i+90),x:h[0],y:h[1],d:h[2]||1,dims:[]});});
  H.forEach((h,i)=>(h[3]||[]).forEach(d=>{const ref={t:d[0],r:d[0]==='e'?S.E[d[1]].id:d[0]==='p'?S.P[d[1]].id:'h'+(d[1]+90),w:d[2]},r=d[3]==='ref'?shapeHoleRefAdd(S,S.H[i],ref):shapeHoleDimAdd(S,S.H[i],ref);if(r.err)throw new Error(r.err);}));
  shapeSketchWin.app.set(S);document.querySelector('.sk [data-t="sel"]').click();},[A,H]);
 const mouse=async(x,y,down)=>{const b=await (await p.$("[data-sk='cv']")).boundingBox(),q=await p.evaluate(([x,y])=>{const v=shapeSketchWin.app.view();return [v.x+x*v.s,v.y-y*v.s];},[x,y]);await p.mouse.move(b.x+q[0]-4,b.y+q[1]-3);await p.mouse.move(b.x+q[0],b.y+q[1],{steps:3});await p.waitForTimeout(50);if(down){await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(80);}};

 eq('отверстие цветом как линии: задано — тёмное, нет размеров — оранжевое, под мышью и выбранное — цвет выбора, вне стекла — красное; щелчок мимо, по стороне и Esc снимают выбор; кольца нет',await (async()=>{
  await open(Z,[[8,4,1,[['e',7,'n'],['e',0,'n']]],[30,24,1],[60,10,1]]);const r={};
  const col=()=>p.evaluate(()=>{const v=shapeSketchWin.app.view();return shapeSketchWin.app.sketch().H.map(h=>[...document.querySelectorAll('.sk [data-sk="svg"] circle')].filter(c=>Math.hypot(c.getAttribute('cx')-(v.x+h.x*v.s),c.getAttribute('cy')-(v.y-h.y*v.s))<.6).map(c=>c.getAttribute('stroke').slice(6,-1)).join('+')).join(' ');}),row=()=>p.evaluate(()=>[...document.querySelectorAll('.sk .hl.on')].length);
  r.start=await col();await mouse(8,4);r.hover=await p.evaluate(()=>[...document.querySelectorAll('.sk [data-sk="ov"] circle')].map(c=>c.getAttribute('stroke')).join());
  await mouse(8,4,true);r.sel=[await col(),await row()];await mouse(44,6,true);r.empty=[await col(),await row()];
  await mouse(8,4,true);await mouse(14,24.375,true);r.side=[await col(),await p.evaluate(()=>document.querySelectorAll('.sk tr.sel').length)];
  await mouse(8,4,true);await p.keyboard.press('Escape');await p.keyboard.press('Escape');r.esc=await col();return r;
 })(),{start:'text warn bad',hover:'var(--accent)',sel:['accent warn bad',1],empty:['text warn bad',0],side:['text warn bad',1],esc:'text warn bad'});

 eq('выносная размера — от ближнего конца стороны, куда линию ни поставь; в самой стороне её нет',await (async()=>{
  await open(Z,[[8,4,1,[['e',7,'n'],['e',0,'n'],['e',5,'n','ref']]]]);
  return p.evaluate(()=>{const S=shapeSketchWin.app.sketch(),h=S.H[0],E=shapeHoleDimEnds(S,h.refs[0],h),s=E.s.map(q=>[q.x,q.y]),R=v=>v.map(shR).join();
   const out={b:R([E.b.x,E.b.y]),direct:R(shapeHoleFoot(s,[8,34.4375])),moved:R(shapeHoleFoot(s,[19.5,34.4375])),on:R(shapeHoleFoot(s,[40,34.4375])),far:R(shapeHoleFoot(s,[60,34.4375]))};
   /* на холсте: линия (30 7/16) отведена вправо — выносная идёт от угла стороны до неё и не тянется в пустоту левее */
   S.L={['hd|h90|e:'+S.E[5].id+'|||n']:{o:11.5,t:0,d:1}};shapeSketchWin.app.set(S);const v=shapeSketchWin.app.view(),y=v.y-34.4375*v.s;
   const X=[...document.querySelectorAll('.sk [data-sk="svg"] path')].map(e=>(e.getAttribute('d').match(/^M([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)$/)||[]).slice(1).map(Number)).filter(q=>q.length&&Math.abs(q[1]-y)<1&&Math.abs(q[3]-y)<1).map(q=>[q[0],q[2]].map(x=>Math.round((x-v.x)/v.s*2)/2)).filter(q=>q[0]===28);
   out.drawn=X.length===1&&X[0][1]<19.5&&X[0][1]>18.5;return out;});
 })(),{b:'8,34.4375',direct:'28,34.4375',moved:'28,34.4375',on:'40,34.4375',far:'48.5,34.4375',drawn:true});

 eq('подписи и числа отверстий не налезают друг на друга: три отверстия почти вплотную, косой пятиугольник, рейлинг',await (async()=>{
  const out=[];for(const [A,H] of [
   [[[0,0],[40,0],[40,30],[0,30]],[[5,3,.5,[['e',0,'n'],['e',3,'n']]],[7.5,3,.5,[['e',0,'n'],['h',0,'x']]],[6,5.5,.375,[['h',0,'y'],['h',0,'x']]]]],
   [[[0,0],[50,0],[56,22],[30,34],[4,26]],[[8,4,.5,[['e',0,'n'],['e',4,'n']]],[36,24,.75,[['e',2,'n'],['p',3,'x']]],[24,12,.5,[['h',0,'s'],['e',1,'n']]]]],
   [[[0,0],[54.625,0],[62.3125,23.0625],[54.9375,24.75],[8.3125,24.75]],[[6,4,.5,[['e',0,'n'],['e',4,'n']]],[50,4,.5,[['e',0,'n'],['e',1,'n']]],[12,20,.5,[['e',3,'n'],['e',4,'n']]]]]]){
   await open(A,H);out.push(await p.evaluate(()=>{const T=[...document.querySelectorAll('.sk [data-sk="svg"] text')].filter(t=>t.textContent.trim()).map(t=>{const r=t.getBoundingClientRect();return {t:t.textContent,x:r.left,y:r.top,r:r.right,b:r.bottom};}),hit=[];
    T.forEach((a,i)=>T.slice(i+1).forEach(q=>{if(Math.min(a.r,q.r)-Math.max(a.x,q.x)>1.5&&Math.min(a.b,q.b)-Math.max(a.y,q.y)>1.5)hit.push(a.t+' × '+q.t);}));return T.filter(q=>/^H\d/.test(q.t)).length+':'+hit.join();}));}
  return out;
 })(),['3:','3:','3:']);

 eq('размеры отверстия из 2D sketch — на листе: 8 и 4 там же, где в окне, и при повороте на кромку; справочный не идёт; без размеров — только Ø; свои размеры листа спрятаны и места не держат',await (async()=>{
  await open(Z,[[8,4,1,[['e',7,'n'],['e',0,'n'],['e',5,'n','ref']]],[30,24,1]]);
  return p.evaluate(()=>{const S=shapeSketchWin.app.sketch();S.L={['hd|h90|e:'+S.E[7].id+'|||n']:{o:1,t:0,d:1}};shapeSketchWin.app.set(S);document.querySelector("[data-sk='save']").click();const r={};
   ['drawn','edge'].forEach(m=>{const F=shapeLayFrom(sDraft),e=shapeLayEdges(F,sDraft.source.preview.segments).sort((a,b)=>Math.abs(a.len-32.445)-Math.abs(b.len-32.445))[0];shapeLaySet(sDraft,m,m==='edge'?e.i:0);render();
    const N=shapeProdDxfDrawExtra().lite.notes.filter(n=>n.hole),g=document.querySelector('#shapeLivePreview svg .shape-sketch-notes'),H=sDraft.manufacturingItems.find(o=>o.id==='mi-sk-h90');
    r[m]=[N.map(n=>shapeSketchNoteText(n)+(n.at?' at '+n.at.o:'')).join(' · '),N.every(n=>Math.hypot(n.p[0]-H.x,n.p[1]-H.y)<1/256),[...g.querySelectorAll('text')].map(t=>t.textContent).filter(t=>t==='8'||t==='4').sort().join()];});
   r.hidden=shapeFabDimHidden('mi-sk-h90','h')&&shapeFabDimHidden('mi-sk-h91','v');r.dia=[...document.querySelectorAll('#shapeLivePreview svg text')].filter(t=>/^Ø 1$|2 × Ø 1|Ø 1″ × 2/.test(t.textContent.trim())).length>0;
   /* лист в мм: размеры из окна — да, свои размеры положения листа — нет */
   sMetricDetail=true;render();const M=[...document.querySelectorAll('#shapeLivePreview svg text')].map(t=>t.textContent.trim());sMetricDetail=false;render();r.mm=[M.filter(t=>t==='203.20'||t==='101.60').length>=2,M.filter(t=>t==='8″'||t==='4″').length];return r;});
 })(),{drawn:['8 at 1 · 4',true,'4,8'],edge:['8 at 1 · 4',true,'4,8'],hidden:true,dia:true,mm:[true,0]});

 eq('отверстие из 2D sketch сдвинули или удалили в карточке — размеров из окна на листе нет, стоят обычные; у отверстия, которое мерили от него, — тоже; вернули на место — снова размеры окна',await (async()=>{
  await open(Z,[[8,4,1,[['e',7,'n'],['e',0,'n']]],[30,24,1,[['h',0,'x'],['e',2,'n']]]]);
  return p.evaluate(()=>{document.querySelector("[data-sk='save']").click();shapeLaySet(sDraft,'drawn',0);shapeSetManufacturingHoleReference('mi-sk-h90','h','left');shapeSetManufacturingHoleReference('mi-sk-h90','v','bottom');const r={},put=v=>shapeSetManufacturingHoleDistance('mi-sk-h90','v',v);
   const at=()=>{const e=[...document.querySelectorAll('#shapeLivePreview svg text')].map(t=>t.textContent.trim()),ids=['mi-sk-h90','mi-sk-h91'].filter(id=>sDraft.manufacturingItems.some(o=>o.id===id));
    return [shapeProdDxfDrawExtra().lite.notes.filter(n=>n.hole).map(n=>n.id.slice(5)+' '+shapeSketchNoteText(n)).join(' · '),ids.map(id=>id.slice(-2)+(['h','v'].every(a=>shapeFabDimHidden(id,a))?' hidden':['h','v'].some(a=>shapeFabDimHidden(id,a))?' half':' shown')).join(),e.includes('4 1/16')];};
   r.saved=at();put('4 1/16');r.moved=at();
   sMetricDetail=true;render();const M=[...document.querySelectorAll('#shapeLivePreview svg text')].map(t=>t.textContent.trim());r.mm=[M.includes('101.60'),M.includes('4 1/16″')];sMetricDetail=false;render();
   shapeFabDimToggle('mi-sk-h90','h');r.byHand=shapeFabDimHidden('mi-sk-h90','h');shapeFabDimToggle('mi-sk-h90','h');
   shapeSketchSave(sDraft.source.sketch);r.again=at().slice(0,2);delete sDraft.drawingLayout;
   put('4 1/16');put('4');r.back=at().slice(0,2);
   const was=window.confirm;window.confirm=()=>true;shapeRemoveManufacturingItem('mi-sk-h90');window.confirm=was;r.gone=at().slice(0,2);return r;});
 })(),{saved:['h90:0 8 · h90:1 4 · h91:0 22 · h91:1 7 13/16','90 hidden,91 hidden',false],moved:['','90 shown,91 shown',true],mm:[false,true],byHand:true,again:['h90:0 8 · h90:1 4 · h91:0 22 · h91:1 7 13/16','90 hidden,91 hidden'],
  back:['h90:0 8 · h90:1 4 · h91:0 22 · h91:1 7 13/16','90 hidden,91 hidden'],gone:['','91 shown']});

 eq('отверстия 2D sketch: без ошибок страницы',t.errs,[]);
};
