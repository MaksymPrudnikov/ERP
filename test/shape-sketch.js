/* 2D sketch (владелец, 02–03.12.2026: «2д чертёж со скосами и углами»; «подготовить
   чертёж, как я его вижу, с ×20 и просто сохранить, потом добавить клемы»; «клемы и
   отверстия на фигуру добавить смогу?» — да, вдоль кромки). Числа проверяются по
   настоящему контуру: рез, площадь, кромки; на чертеже — только вид. */
module.exports=async function({page,eq}){
 console.log('shape-sketch');
 const t=await page(undefined,{width:1500,height:1000}),p=t.p;await require('./optimization-fixture')(p);
 const run=(fn,a)=>p.evaluate(fn,a).catch(e=>({error:String(e.message).split('\n')[0]}));
 await run(()=>{
  function build(pts,sides,dims){var s=ShapeSketch.empty(),p=pts.map(function(q){return ShapeSketch.addPt(s,q[0],q[1]).id;}),e=sides.map(function(q){return ShapeSketch.addSide(s,p[q[0]],p[q[1]],q[2]?{t:'arc',h:q[2]}:null).id;});dims.forEach(function(d){var k={k:d[0],e:e[d[1]]};if(d[0]==='out')k.ax=d[3];ShapeSketch.set(s,k,d[2]);});return {s:s,p:p,e:e};}
  const RC=[['out',0,0,'h'],['out',1,0,'v'],['out',2,0,'h'],['out',3,0,'v']],SQ=[[0,1],[1,2],[2,3],[3,0]];
  window.SKEX={
   rect:function(){return build([[0,0],[48,0],[48,60],[0,60]],SQ,RC.concat([['len',0,48],['len',1,60]])).s;},
   arch:function(){return build([[0,0],[36,0],[36,48],[0,48]],[[0,1],[1,2],[2,3,-10],[3,0]],[['out',0,0,'h'],['len',0,36],['out',1,0,'v'],['len',1,48],['out',3,0,'v'],['out',2,0,'h'],['rise',2,12]]).s;},
   corner:function(){var b=build([[0,0],[48,0],[48,30],[0,30]],SQ,RC.concat([['len',0,48],['len',1,30]]));b.s.V[b.p[2]]={r:6};b.s.V[b.p[3]]={c1:8,c2:5,e1:b.e[2]};return b.s;},
   notch:function(){var b=build([[0,0],[60,0],[60,42],[0,42]],SQ,RC.concat([['len',0,60],['len',1,42]])),s=b.s,a=ShapeSketch.offset(s,b.e[1],9),c=ShapeSketch.offset(s,b.e[2],12),T=function(id,x,y){ShapeSketch.trim(s,id,ShapeSketch.project(s,ShapeSketch.side(s,id),x,y).t);};T(a.id,51,10);T(c.id,20,30);T(b.e[2],57,42);T(b.e[1],60,38);return s;},
   slant:function(){var b=build([[0,0],[40,0],[58,50],[0,78]],SQ,[['out',0,0,'h'],['len',0,40],['out',3,0,'v']]),s=b.s,e=ShapeSketch.side(s,b.e[1]);e.m='v';ShapeSketch.set(s,{k:'run',e:e.id,ax:'v'},48);ShapeSketch.set(s,{k:'run',e:e.id,ax:'h'},16);ShapeSketch.set(s,{k:'len',e:b.e[3]},72);s.R=[{k:'len',e:e.id},{k:'run',e:b.e[2],ax:'h'}];return s;},
   semi:function(){return build([[0,0],[40,0]],[[0,1],[1,0,20]],[['out',0,0,'h'],['len',0,40],['rise',1,20]]).s;},
   quarter:function(){return build([[0,0],[20,0],[0,20]],[[0,1],[1,2,20*Math.SQRT1_2-20],[2,0]],[['out',0,0,'h'],['len',0,20],['out',2,0,'v'],['len',2,20],['rise',1,20-20*Math.SQRT1_2]]).s;},
   pillow:function(){return build([[0,0],[36,0],[36,24],[0,24]],SQ.map(function(q){return q.concat(2);}),[]).s;},
   /* дверь F92: вырез 6 × 9 справа на 30 от низа */
   f92:function(){var P=[[0,0],[36,0],[36,30],[30,30],[30,39],[36,39],[36,84],[0,84]];return build(P,P.map(function(_,i){return [i,(i+1)%8];}),'hvhvhvhv'.split('').map(function(a,i){return ['out',i,0,a];}).concat([['len',0,36],['len',1,30],['len',2,6],['len',3,9],['len',4,6],['len',5,45],['len',6,36]])).s;},
   door:function(){var b=build([[32.4375,0],[0,.125],[0,85.125],[27.125,85.1875],[27.375,41.4375],[32.4375,41.4375]],[[0,1],[1,2],[2,3],[4,3],[4,5],[0,5]],[['out',0,.125,'h'],['out',1,0,'v'],['out',2,.0625,'h'],['out',3,-.25,'v'],['out',4,0,'h'],['out',5,0,'v'],['len',4,5.0625],['len',5,41.4375],['len',1,85]]),s=b.s,e=ShapeSketch.side(s,b.e[2]),f=ShapeSketch.side(s,b.e[3]);e.m='h';ShapeSketch.set(s,{k:'run',e:e.id,ax:'h'},27.125);f.m='v';s.R=[{k:'run',e:f.id,ax:'v'}];return s;}
  };
  window.skOpen=sketch=>{tab='configurators';openShapeNew('smart');sDraft.w='48';sDraft.h='60';sDraft.thickness='10';render();shapeSketchOpen();if(sketch){shapeSketchWin.app.set(sketch);document.querySelector("[data-sk='save']").click();}};
  window.skRes=()=>shapeDxfProductionResult(sDraft);
  window.skMark=o=>shapeNormalizeManufacturingItem(Object.assign({id:shapeNewEntityId('mi-'),note:''},o));
  window.skNum=v=>Math.round(v*1000)/1000;
  window.skSvg=s=>{const d=document.createElement('div');d.innerHTML=s;return d;};
 });

 eq('новый чертёж пустой, инструмент Line; Cancel ничего не меняет и не спрашивает',await run(()=>{
  skOpen();const a=shapeSketchWin.app,r={open:!!document.querySelector('.sk[role="dialog"]'),pts:a.sketch().P.length,tool:document.querySelector('.sk .t.on').dataset.t,says:document.querySelector("[data-sk='st']").textContent,erp:getComputedStyle(document.querySelector('.shell')).visibility};
  document.querySelector("[data-sk='cancel']").click();
  r.closed=!document.querySelector('.sk')&&!shapeSketchWin;r.src=shapeIsSketch(sDraft);r.back=getComputedStyle(document.querySelector('.shell')).visibility;return r;
 }),{open:true,pts:0,tool:'line',says:'Click anywhere to start',erp:'hidden',closed:true,src:false,back:'visible'});

 eq('дверь 32 7/16 × 85 3/16 с уходами: рез, площадь и кромки — по точкам; чертёж сохраняется с фигурой и переживает JSON',await run(()=>{
  skOpen(SKEX.door());const r=skRes(),n=normalizeShapeDef(JSON.parse(JSON.stringify(sDraft)));
  /* вырез в углу: у 2D sketch — от вершины до вершины (18.12.2026); Rectangle — верх с уклоном до угла (14.12.2026) */
  const rect=JSON.parse(JSON.stringify(sDraft));delete rect.notchCut;
  return {win:!!shapeSketchWin,size:[sDraft.w,sDraft.h],valid:r.valid,cut:[r.cutting.width,skNum(r.cutting.height)],rect:skNum(ShapeModule.dxfProductionResult(rect).cutting.height),area:skNum(r.area),edges:ShapeModule.dxfEdges(sDraft).map(e=>skNum(e.length)).sort((a,b)=>a-b),
   keys:sDraft.source.keys.length,same:JSON.stringify(n.source)===JSON.stringify(normalizeShapeDef(sDraft).source),sketch:shapeIsSketch(n)};
 }),{win:false,size:['32 7/16','85 3/16'],valid:true,cut:[32.4375,85.188],rect:85.2,area:2533.441,edges:[5.063,27.125,32.438,41.438,43.751,85],keys:6,same:true,sketch:true});

 eq('арка, радиус и срез угла, вырез, наклон: габарит и площадь стекла; дуга и радиус — одна кромка',await run(()=>['arch','corner','notch','slant'].map(k=>{
  skOpen(SKEX[k]());const r=skRes();return [k,r.valid,skNum(r.cutting.width),skNum(r.cutting.height),skNum(r.area),sDraft.source.preview.segments.map(x=>x.kind[0]).join('')];
 })),[['arch',true,36,60,2040.161,'llal'],['corner',true,48,30,1412.273,'llalll'],['notch',true,60,42,2412,'llllll'],['slant',true,56,72,2976,'llll']]);

 await run(()=>{skOpen();shapeSketchWin.app.set(SKEX.rect());});await p.click('.sk tr[data-e]:nth-of-type(3) .ic.x');
 eq('незамкнутый контур не сохраняется: окно остаётся, фигура прежняя',await run(()=>{
  document.querySelector("[data-sk='save']").click();
  const r={said:(document.querySelector("[data-sk='toast']")||{}).textContent,open:!!shapeSketchWin,src:shapeIsSketch(sDraft)};shapeSketchClose();return r;
 }),{said:'Not closed',open:true,src:false});

 await run(()=>{skOpen();shapeSketchWin.app.set(SKEX.rect());});
 const cell=async(n,k,v)=>{const i=await run(n=>[...document.querySelectorAll('.sk tr[data-e]')].findIndex(r=>r.querySelector('.nm').textContent.startsWith(n)),n);await p.click(`[data-sk="c-${i}-${k}"]`);await p.keyboard.press('ControlOrMeta+A');await p.keyboard.type(v);await p.keyboard.press('Enter');await p.waitForTimeout(80);};
 await cell('Bottom','len','50');await cell('Right','out','1/4 →');
 eq('таблица: ширина 50 и уход правой стороны 1/4 — чертёж меняется сразу; Undo и Redo; Save — рез по точкам',await run(()=>{
  const a=shapeSketchWin.app,pts=()=>a.sketch().P.map(q=>[skNum(q.x),skNum(q.y)]),r={now:pts()};
  document.querySelector(".sk [data-t='un!']").click();r.undo=pts();document.querySelector(".sk [data-t='re!']").click();r.redo=JSON.stringify(pts())===JSON.stringify(r.now);
  document.querySelector("[data-sk='save']").click();r.size=[sDraft.w,sDraft.h,skNum(skRes().area)];return r;
 }),{now:[[0,0],[50,0],[50.25,59.999],[0,59.999]],undo:[[0,0],[50,0],[50,60],[0,60]],redo:true,size:['50 1/4','60',3007.474]});

 eq('Shape type → 2D sketch открывает окно; мышью и числами: прямоугольник 30 × 20, Undo, Redo; клавиши ERP до окна не доходят, R сразу после списка — Rectangle, а не RECT под окном; Cancel с правкой переспрашивает',await (async()=>{
  const r={};await run(()=>{tab='configurators';openShapeNew('smart');sDraft.w='48';sDraft.h='60';sDraft.thickness='10';render();window.skKeys=0;document.addEventListener('keydown',()=>{skKeys++;});});
  await p.focus('select:has(option[value="__SKETCH__"])');await p.selectOption('select:has(option[value="__SKETCH__"])','__SKETCH__');
  await p.keyboard.press('r');r.r=await run(()=>[document.querySelector('.sk .t.on').dataset.t,sDraft.type]);const b=await (await p.$("[data-sk='cv']")).boundingBox();
  await p.mouse.click(b.x+300,b.y+600);await p.mouse.move(b.x+600,b.y+300);await p.waitForTimeout(80);
  await p.keyboard.type('30');await p.keyboard.press('Tab');await p.keyboard.type('20');await p.keyboard.press('Enter');await p.waitForTimeout(80);
  const pts=()=>run(()=>shapeSketchWin.app.sketch().P.map(q=>[q.x,q.y]));
  r.drawn=await pts();await p.keyboard.press('Escape');await p.keyboard.press('Escape');await p.keyboard.press('ControlOrMeta+z');r.undo=await pts();await p.keyboard.press('ControlOrMeta+Shift+z');r.redo=(await pts()).length;
  r.keys=await run(()=>skKeys);
  const said=[];p.once('dialog',d=>said.push(d.message()));await p.click("[data-sk='cancel']");await p.waitForTimeout(80);r.said=said;
  r.after=await run(()=>[!!shapeSketchWin,shapeIsSketch(sDraft),sDraft.type,sDraft.w]);return r;
 })(),{r:['rect','smart'],drawn:[[0,0],[30,0],[30,20],[0,20]],undo:[],redo:4,keys:0,said:['Discard the changes?'],after:[false,false,'smart','48']});

 /* Владелец, 03.12.2026: «работает ужасно… плохо отвечает, фризит». Мышь здесь — человеческая:
    кнопку держат 90 мс, и всё, что окно перерисует за это время, нажатия не съедает. */
 await run(()=>{skOpen();shapeSketchWin.app.set(SKEX.rect());});
 const press=async sel=>{const b=await (await p.$(sel)).boundingBox();await p.mouse.move(b.x+b.width/2,b.y+b.height/2);await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(90);};
 const on=()=>run(()=>document.querySelector('.sk .t.on').dataset.t),focus=()=>run(()=>document.activeElement.dataset.sk||'');
 eq('таблица и кнопки: после ячейки первое же нажатие работает — Line, Rectangle, ×, соседняя ячейка; Tab идёт дальше',await (async()=>{
  const r=[];await press('[data-sk="c-0-len"]');await press('.sk [data-t="line"]');r.push(await on());await p.keyboard.press('v');
  await press('[data-sk="c-0-len"]');await p.keyboard.type('50');await press('.sk [data-t="rect"]');r.push(await on(),await run(()=>skNum(shapeSketchWin.app.sketch().P[1].x)));await p.keyboard.press('v');
  await press('[data-sk="c-0-len"]');await p.keyboard.type('52');await press('[data-sk="c-1-len"]');r.push(await focus());await p.keyboard.type('61');await p.keyboard.press('Tab');r.push(await focus());
  r.push(await run(()=>['c-0-len','c-1-len','c-2-len','c-3-len'].map(k=>document.querySelector(`[data-sk="${k}"]`).value).join()));
  await press('[data-sk="c-0-len"]');await p.keyboard.type('53');await press('.sk tr[data-e]:nth-of-type(4) .ic.x');r.push(await run(()=>shapeSketchWin.app.sketch().E.length+' '+skNum(shapeSketchWin.app.sketch().P[1].x)));
  return r;
 })(),['line','rect',50,'c-1-len','c-1-out','52,61,(52),(61)','3 53']);
 eq('удалил всё — следующий щелчок по холсту ведёт линию; Undo возвращает фигуру и Select',await (async()=>{
  const b=await (await p.$("[data-sk='cv']")).boundingBox();await press("[data-sk='all']");await p.keyboard.press('Delete');const r=[await on()];
  await p.mouse.move(b.x+300,b.y+500);await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(90);r.push(await focus());await p.keyboard.press('Escape');
  await press('.sk [data-t="un!"]');r.push(await run(()=>shapeSketchWin.app.sketch().E.length),await on());return r;
 })(),['line','q-len',3,'sel']);
 eq('порядок владельца: первая точка — сразу окно (размер, угол, скос), 56 1/8 Enter, вверх 45 9/16 Enter; второй щелчок держит направление, щелчок дальше оставляет линию примерной; прямоугольник — так же',await (async()=>{
  const r=[],b=await (await p.$("[data-sk='cv']")).boundingBox(),go=(x,y)=>p.mouse.move(b.x+x,b.y+y,{steps:6}),hit=async(x,y)=>{await go(x,y);await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(90);},type=async(...a)=>{for(const x of a)await (x[0]==='>'?p.keyboard.press(x.slice(1)):p.keyboard.type(x));await p.waitForTimeout(90);};
  const pop=()=>run(()=>{const q=document.querySelector('.sk .pop');return q?[...q.querySelectorAll('input')].map(i=>i.dataset.sk).join():'';}),len=()=>run(()=>shapeSketchWin.app.sketch().D.filter(d=>d.k==='len').map(d=>d.v).join()),at=i=>run(i=>{const a=shapeSketchWin.app;return a.at(a.sketch().P[i].id);},i),n=()=>run(()=>shapeSketchWin.app.sketch().E.length);
  await run(()=>{shapeSketchClose();skOpen();});await hit(200,600);r.push(await pop(),await focus());await go(500,606);await type('56 1/8','>Enter');r.push(await len(),await pop());
  let q=await at(1);await go(q[0]+4,q[1]-120);await type('45 9/16','>Enter');r.push(await len());await p.keyboard.press('Escape');
  await run(()=>{shapeSketchWin.app.set(ShapeSketch.empty());});await p.keyboard.press('l');await hit(200,600);await hit(500,600);r.push(await n(),await focus());await go(640,300);await type('40','>Enter');r.push(await len());
  q=await at(1);await hit(q[0]+10,q[1]-200);await hit(q[0]-200,q[1]-230);r.push(await n(),await len());await p.keyboard.press('Escape');r.push(await n(),await pop());
  await run(()=>{shapeSketchWin.app.set(ShapeSketch.empty());});await p.keyboard.press('l');await go(250,600);await p.mouse.down();await go(520,600);await p.waitForTimeout(60);await p.mouse.up();await p.waitForTimeout(90);await type('30','>Enter');r.push(await len());await p.keyboard.press('Escape');
  await run(()=>{shapeSketchWin.app.set(ShapeSketch.empty());});await p.keyboard.press('l');await hit(250,600);await go(500,500);await p.mouse.down({button:'middle'});await go(520,520);await p.mouse.up({button:'middle'});await p.waitForTimeout(90);r.push(await focus());await type('30','>Enter','>Escape');
  await p.keyboard.press('l');await hit(300,200);await hit(650,160);await press('[data-sk="q-par"]');q=[await at(0),await at(1)];await hit((q[0][0]+q[1][0])/2,(q[0][1]+q[1][1])/2);await type('25','>Enter');r.push(await run(()=>shapeSketchWin.app.sketch().D.filter(d=>d.k==='par'||d.k==='len').map(d=>d.k+(d.v||'')).join()));
  await go(500,330);await press('[data-sk="c-0-len"]');r.push(await focus(),await pop(),await n());await p.keyboard.press('Escape');
  await run(()=>{shapeSketchWin.app.set(ShapeSketch.empty());});await p.keyboard.press('r');await hit(250,600);r.push(await pop());await hit(600,300);r.push(await n());await type('48','>Tab','36','>Enter');r.push(await run(()=>document.querySelector("[data-sk='st']").textContent.includes('48″ × 36″')));
  await run(()=>shapeSketchClose());return r;
 })(),['q-len,q-ang,q-out','q-len','56.125','q-len,q-ang,q-out','56.125,45.5625',0,'q-len','40',2,'40',3,'','30','q-len','len30,len25,par','c-0-len','',2,'q-w,q-h',0,true]);
 eq('линия под мышью: чертёж под ней не перерисовывается, окно стоит на месте и не на линии; Tab из окошка не уходит',await (async()=>{
  await run(()=>{skOpen();shapeSketchWin.app.set(SKEX.door());window.skMoves=0;window.skOver=0;});const b=await (await p.$("[data-sk='cv']")).boundingBox();
  await p.keyboard.press('l');await p.mouse.click(b.x+300,b.y+500,{delay:90});await p.waitForTimeout(90);
  await run(()=>{const w=(k,f)=>new MutationObserver(l=>f(l.length)).observe(document.querySelector(`[data-sk="${k}"]`),{subtree:true,childList:true,attributes:true});w('svg',n=>skMoves+=n);w('ov',n=>skOver+=n);});
  const far=async(x,y)=>{await p.mouse.move(b.x+x,b.y+y,{steps:8});await p.waitForTimeout(60);return run(()=>{const q=document.querySelector('.sk .pop').getBoundingClientRect(),o=document.querySelector('[data-sk="cv"]').getBoundingClientRect(),c=[...document.querySelectorAll('[data-sk="ov"] circle')].slice(-2).map(e=>[+e.getAttribute('cx')+o.left,+e.getAttribute('cy')+o.top]);let on=0;for(let i=0;i<=60;i++){const x=c[0][0]+(c[1][0]-c[0][0])*i/60,y=c[0][1]+(c[1][1]-c[0][1])*i/60;if(x>q.left&&x<q.right&&y>q.top&&y<q.bottom)on++;}return [Math.round(q.left),Math.round(q.top),on];});};
  const r=[],m=[await far(500,380),await far(640,300),await far(820,180)];r.push(new Set(m.map(q=>q[0]+','+q[1])).size,m.map(q=>q[2]).join());
  r.push((await far(300,700))[2],(await far(120,620))[2],(await far(200,300))[2]);r.push(await run(()=>[skMoves,skOver>0]));
  await p.keyboard.press('Escape');await p.keyboard.press('r');await p.mouse.click(b.x+60,b.y+500,{delay:90});await p.waitForTimeout(90);
  for(let i=0;i<3;i++){await p.keyboard.press('Tab');r.push(await focus());}
  await p.keyboard.press('Escape');await run(()=>shapeSketchClose());return r;
 })(),[1,'0,0,0',0,0,0,[0,true],'q-h','q-w','q-h']);

 eq('линия и точка идут за мышью пиксель в пиксель (владелец: «выглядело рваной»); щелчок ставит на 1/16″',await (async()=>{
  await run(()=>{skOpen();});const b=await (await p.$("[data-sk='cv']")).boundingBox(),r=[];
  await p.mouse.click(b.x+300,b.y+600,{delay:90});await p.waitForTimeout(90);
  const tip=()=>run(()=>{const c=[...document.querySelectorAll('[data-sk="ov"] circle')].pop();return c?[+c.getAttribute('cx'),+c.getAttribute('cy')]:[0,0];}),node=()=>run(()=>{const a=shapeSketchWin.app;return a.at(a.sketch().P[1].id);});
  const walk=async(x,y,at)=>{let far=0,hop=0,was=null;for(let i=0;i<14;i++){await p.mouse.move(b.x+x+i,b.y+y-i*.5);await p.waitForTimeout(40);const q=await at();far=Math.max(far,Math.hypot(q[0]-x-i,q[1]-y+i*.5));if(was)hop=Math.max(hop,Math.hypot(q[0]-was[0],q[1]-was[1]));was=q;}return far<1&&hop<2;};
  r.push(await walk(600,300,tip));await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(90);await p.keyboard.press('Enter');await p.waitForTimeout(90);
  const on16=()=>run(()=>shapeSketchWin.app.sketch().P.length===2&&shapeSketchWin.app.sketch().P.every(q=>Math.abs(q.x*16-Math.round(q.x*16))<1e-9&&Math.abs(q.y*16-Math.round(q.y*16))<1e-9));r.push(await on16());
  await p.keyboard.press('Escape');await p.keyboard.press('v');const q=await node();await p.mouse.move(b.x+q[0],b.y+q[1]);await p.mouse.down();await p.mouse.move(b.x+q[0]+20,b.y+q[1]+9);await p.waitForTimeout(60);
  r.push(await walk(q[0]+20,q[1]+9,node));await p.mouse.up();await p.waitForTimeout(90);r.push(await on16());await run(()=>shapeSketchClose());return r;
 })(),[true,true,true,true]);

 /* Владелец, 03.12.2026: «чтобы вообще не было ни одной задержки». Считаем лишнюю работу, а не миллисекунды. */
 eq('без лишней работы: щелчок по стороне — один базис размеров, «отпустил» ничего не считает; цифра в окошке чертёж не трогает; кнопки без плавных переходов',await (async()=>{
  await run(()=>{skOpen();shapeSketchWin.app.set(SKEX.notch());window.skN={b:0,s:0};['basis','state'].forEach(k=>{const f=ShapeSketch[k];ShapeSketch[k]=function(){skN[k[0]]++;return f.apply(this,arguments);};});});
  const b=await (await p.$("[data-sk='cv']")).boundingBox(),m=await run(()=>{const a=shapeSketchWin.app,e=a.sketch().E[0],q=a.at(e.a),w=a.at(e.b);return [(q[0]*.7+w[0]*.3),(q[1]*.7+w[1]*.3)];}),r=[];
  await p.keyboard.press('v');await p.mouse.move(b.x+m[0],b.y+m[1]);await p.waitForTimeout(90);await run(()=>{skN.b=skN.s=0;});
  await p.mouse.down();await p.waitForTimeout(90);r.push(await run(()=>({...skN})));await p.mouse.up();await p.waitForTimeout(90);r.push(await run(()=>({...skN})));
  await p.keyboard.press('l');await p.mouse.click(b.x+40,b.y+40,{delay:90});await p.waitForTimeout(90);
  await run(()=>{window.skMoves=0;new MutationObserver(l=>{skMoves+=l.length;}).observe(document.querySelector('[data-sk="svg"]'),{subtree:true,childList:true,attributes:true});skN.b=skN.s=0;});
  await p.keyboard.type('48');await p.waitForTimeout(90);r.push(await run(()=>[skN.b,skN.s,skMoves,getComputedStyle(document.querySelector('.sk .t')).transitionDuration]));
  await p.keyboard.press('Escape');await run(()=>shapeSketchClose());return r;
 })(),[{b:1,s:2},{b:1,s:2},[0,0,0,'0s']]);

 eq('клемма, петля, отверстие и полировка вдоль наклонной кромки; после среза угла в чертеже остаются на своих линиях',await run(()=>{
  skOpen(SKEX.door());const ed=ShapeModule.dxfEdges(sDraft),top=ed.find(e=>Math.abs(e.length-27.125)<.01).id,left=ed.find(e=>Math.abs(e.length-85)<.01).id,key=id=>sDraft.source.keys[+id.slice(3)-1],kt=key(top),kl=key(left);
  sDraft.manufacturingItems=[skMark({type:'clamp',edgeId:top,distance:8}),skMark({type:'hinge',edgeId:left,distance:10}),skMark({type:'hole',x:10,y:12,diameter:'1/2'})];
  sDraft.edgeClean=[left];sDraft.edgeAllowances={[top]:'1/8'};
  shapeSketchOpen();const s=shapeSketchWin.app.sketch(),L=ShapeSketch.loop(s);s.V[L[0].from]={c1:3,c2:3,e1:L[0].e.id};shapeSketchWin.app.set(s);document.querySelector("[data-sk='save']").click();
  return {edges:ShapeModule.dxfEdges(sDraft).length,items:sDraft.manufacturingItems.map(m=>[m.type,m.edgeId?key(m.edgeId)===(m.type==='clamp'?kt:kl):'',m.distance||'']),clean:sDraft.edgeClean.map(key).join()===kl,allow:Object.keys(sDraft.edgeAllowances).map(key).join()===kt,valid:skRes().valid};
 }),{edges:7,items:[['clamp',true,8],['hinge',true,10],['hole','','']],clean:true,allow:true,valid:true});

 eq('убрал сторону с клеммой — об этом сказано, остальное на месте',await run(()=>{
  skOpen(SKEX.corner());const at=sDraft.source.keys.findIndex(k=>k.startsWith('c:'))+1;sDraft.edgeClean=['seg'+at];const other=sDraft.source.keys.findIndex(k=>!k.startsWith('c:'))+1,k2=sDraft.source.keys[other-1];
  sDraft.manufacturingItems=[skMark({type:'clamp',edgeId:'seg'+at,distance:2}),skMark({type:'clamp',edgeId:'seg'+other,distance:6})];
  shapeSketchOpen();const s=shapeSketchWin.app.sketch();s.V={};shapeSketchWin.app.set(s);const said=[],was=window.alert;window.alert=m=>said.push(m);document.querySelector("[data-sk='save']").click();window.alert=was;
  return {said,left:sDraft.manufacturingItems.map(m=>sDraft.source.keys[+m.edgeId.slice(3)-1]===k2),clean:sDraft.edgeClean===undefined};
 }),{said:['1 edge setting or hardware mark was on a removed side and cleared.'],left:[true],clean:true});

 eq('чертёж цеха: скос виден, размеры и углы, поставленные в чертеже, — на листе, настоящие; в шапке 2D sketch; клеммы на нарисованной кромке',await run(()=>{
  const ex=SKEX.door();const P=ex.P.map(x=>x.id);ex.R=ex.R.concat([{k:'dist',p:P[0],q:P[2]}]);ex.A={};ex.A[P[4]]=1;skOpen(ex);
  sDraft.manufacturingItems=ShapeModule.dxfEdges(sDraft).map(e=>skMark({type:'clamp',edgeId:e.id,distance:2}));
  const d=skSvg(shapeProdDxfDrawingSvg(false,true)),T=shapeProdDxfTransform(),Q=T.P.map(q=>shapeAt(T,q)),tilt=(i,k)=>Math.abs(Q[i][k]-Q[(i+1)%Q.length][k])/T.sc;
  const far=[...d.querySelectorAll('.shape-mi-marker:not(.hole) > g[transform^="translate"]')].map(g=>g.getAttribute('transform').match(/translate\(([-\d.e]+) ([-\d.e]+)\)/).slice(1).map(Number)).map(m=>Math.min(...Q.map((a,i)=>{const b=Q[(i+1)%Q.length],dx=b[0]-a[0],dy=b[1]-a[1],u=Math.max(0,Math.min(1,((m[0]-a[0])*dx+(m[1]-a[1])*dy)/(dx*dx+dy*dy)));return Math.hypot(m[0]-a[0]-dx*u,m[1]-a[1]-dy*u);})));
  const txt=[...d.querySelectorAll('text')].map(x=>x.textContent.trim());
  return {tilt:Q.map((_,i)=>[tilt(i,0),tilt(i,1)]).filter(x=>Math.min(x[0],x[1])>.5).length,outs:[...new Set([...d.querySelectorAll('.shape-slope-out text')].map(x=>x.textContent))].sort(),dist:txt.filter(x=>x==='91 1/8').length,angle:txt.filter(x=>/269\.67/.test(x)).length,marks:far.length,on:far.every(x=>x<.2)};
 }),{tilt:3,outs:['1/16','1/4','1/8'],dist:1,angle:1,marks:6,on:true});

 eq('три петли на любой стороне: габарит и размеры не уходят за край листа — 2D sketch, Custom и Smart-Shape, дюймы и мм',await run(()=>{
  const out=[],figs={sketch:()=>skOpen(SKEX.door()),notch:()=>skOpen(SKEX.notch()),custom:()=>{tab='configurators';openShapeNew('custom');sDraft.thickness='6';sDraft.polygon=[['0','1/8'],['0','85 1/8'],['27 1/8','85 3/16'],['27 3/8','41 7/16'],['32 7/16','41 7/16'],['32 7/16','0']].map((q,i)=>({id:'PV'+(i+1),x:q[0],y:q[1]}));},
   smart:()=>{tab='configurators';openShapeNew('smart');sDraft.w='32 7/16';sDraft.h='85 3/16';sDraft.thickness='6';}};
  Object.keys(figs).forEach(f=>['left','right','top','bottom'].forEach(side=>[1,2,3].forEach(n=>[false,true].forEach(mm=>{
   figs[f]();const ed=shapeIsDxfSource(sDraft)?ShapeModule.dxfEdges(sDraft).filter(e=>shapeDxfItemSide({edgeId:e.id},sDraft)===side).sort((a,b)=>b.length-a.length)[0]:{};if(!ed)return;
   sDraft.manufacturingItems=Array.from({length:n},(_,i)=>skMark(ed.id?{type:'hinge',edgeId:ed.id,distance:2+4*i}:{type:'hinge',edge:side,distance:2+4*i}));
   sMetricDetail=mm;sDraft=normalizeShapeDef(sDraft);sView='production';render();setShapeView('production');
   const s=[...document.querySelectorAll('svg')].find(x=>x.querySelector('.shape-mi-marker')),vb=s.getAttribute('viewBox').split(' ').map(Number),b=s.getBoundingClientRect(),k=vb[2]/b.width;
   if([...s.querySelectorAll('text')].some(x=>{const r=x.getBoundingClientRect();return r.width&&Math.min(r.left-b.left,r.top-b.top,b.right-r.right,b.bottom-r.bottom)*k<-2;}))out.push([f,side,n,mm]);
  }))));
  sMetricDetail=false;return out;
 }),[]);

 eq('Inset стекла стеклопакета по дуге и Muntin на арке: второе стекло меньше на Inset, бары входят в контур',await run(()=>{
  const id=oqOrder(oqCustomer());salesOrderEdit(id);salesOrderConfigureShape(0);shapeSketchOpen();shapeSketchSave(SKEX.arch());
  shapeLiteGroups().forEach((g,i)=>setShapeLiteInsetFor(0,i,'1'));
  const pl=salesShapeStepInfo(sDraft,shapeBridgeLine(),soDraft),r={lites:pl.lites.map(x=>[skNum(x.w),skNum(x.h)])};
  setShapeMuntinEnabled(true);const g=shapeMuntinGeoForDraft();r.bars=g.geo.verticalSegments.concat(g.geo.horizontalSegments).map(x=>x.cut).map(skNum);
  saveShape();const l=soDraft.lines[0];r.size=[l.width16/16,l.height16/16];r.keep=shapeIsSketch(salesLineGeometryShape(l));return r;
 }),{lites:[[34,58],[36,60]],bars:[59.125,35.125],size:[36,60],keep:true});

 eq('Offset, Extend, Trim, Radius движка: два отступа и обрезка — вырез, площадь точная',await run(()=>{
  const s=SKEX.notch(),L=ShapeSketch.loop(s),m=shapeSketchPreview(s);return {sides:L.length,area:skNum(Math.abs(fabSignedArea(m.preview.points)))};
 }),{sides:6,area:2412});
 /* Проверка 192 фигур (04.12.2026; владелец: «пусть делают и фотографируют… правильно ли все построено»). */
 eq('полукруг (две стороны) и четверть круга сохраняются, режутся с припуском и открываются снова',await run(()=>['semi','quarter'].map(k=>{
  skOpen(SKEX[k]());shapeProdApplyDxfAR('CNC Shape Polish');const r=skRes(),P=sDraft.source.preview.points;
  return [k,r.valid,Math.round(r.cutting.width*100)/100,Math.round(r.cutting.height*100)/100,Math.round(r.area),sDraft.source.keys.length,Math.min(...P.map((q,i)=>Math.hypot(q[0]-P[(i+1)%P.length][0],q[1]-P[(i+1)%P.length][1])))>1e-5,shapeIsSketch(normalizeShapeDef(JSON.parse(JSON.stringify(sDraft))))];
 })),[['semi',true,40.5,20.5,628,2,true,true],['quarter',true,20.5,20.5,314,3,true,true]]);

 eq('отступ внутрь по дугам: каждая точка ровно на отступе от кромки, кромка знает свою; разный отступ у двух сторон; больше стекла — отказ словами',await run(()=>{
  const dist=(q,P)=>Math.min(...P.map((a,i)=>fabPointSegDistance(q,a,P[(i+1)%P.length])));
  const r=['pillow','arch','semi','quarter'].map(k=>{
   const P=shapeSketchPreview(SKEX[k]()).preview.points,v=shapeInsetVariable(P,P.map(()=>1));
   return [k,v.valid,v.valid&&v.points.every(q=>Math.abs(dist(q,P)-1)<.002&&fabPointInPoly(q,P)),v.valid&&v.from.length===v.points.length&&v.from.every((j,i)=>{const a=v.points[i],b=v.points[(i+1)%v.points.length],m=[(a[0]+b[0])/2,(a[1]+b[1])/2];return Math.abs(fabPointSegDistance(m,P[j],P[(j+1)%P.length])-1)<.01;})];
  });
  const S=[[0,0],[40,0],[40,30],[0,30]],two=shapeInsetVariable(S,[1,2,0,.5]);
  return r.concat([two.points.map(q=>q.map(skNum).join()).join(' '),shapeInsetVariable(S,[20,20,20,20]).error]);
 }),['pillow','arch','semi','quarter'].map(k=>[k,true,true,true]).concat(['0.5,1 38,1 38,30 0.5,30','the inset is larger than the glass.']));

 /* Аудит 04.12.2026. Тест выше мерил отступ только в вершинах контура, а быстрый путь — в вершинах и серединах: у вогнутого
    угла с отступами 0 и 3″ готовый лайт проходил в 0.0007″ от кромки (Codex). У стыка кромок с разным отступом (арка, радиус,
    готика) был ложный отказ «больше стекла». Здесь — по всему отрезку (расстояние отрезок–отрезок) и сеткой 1/4″. */
 eq('отступ выдержан по всему отрезку: вогнутый угол 0 и 3″ — скругление 3″ вокруг вершины; арка, радиус и готика с разным отступом строятся',await run(()=>{
  const arc=(cx,cy,r,a0,a1,n)=>Array.from({length:n+1},(_,i)=>{const a=a0+(a1-a0)*i/n;return [cx+r*Math.cos(a),cy+r*Math.sin(a)];});
  const build=parts=>{const P=[],D=[];parts.forEach(([pts,d])=>pts.slice(0,-1).forEach(q=>{P.push(q);D.push(d);}));return {P,D};};
  const C={
   vcut:{P:[[0,0],[20,0],[20,20],[12,10],[0,20]],D:[.5,.5,0,3,0]},
   archArc0:build([[[[0,0],[36,0]],2],[[[36,0],[36,24]],2],[arc(18,24,18,0,Math.PI,48),0],[[[0,24],[0,0]],2]]),
   archArc1:build([[[[0,0],[36,0]],0],[[[36,0],[36,24]],0],[arc(18,24,18,0,Math.PI,48),1],[[[0,24],[0,0]],0]]),
   radius:build([[[[0,0],[39.5,0]],0],[arc(39.5,.5,.5,-Math.PI/2,0,8),1],[[[40,.5],[40,30],[0,30],[0,0]],0]]),
   gothic:build([[[[0,0],[30,0],[30,20]],1],[arc(0,20,30,0,Math.acos(.5),40),2],[arc(30,20,30,Math.PI-Math.acos(.5),Math.PI,40),1],[[[0,20],[0,0]],1]])
  };
  const seg=(a,b,c,d)=>fabSegCross(a,b,c,d)?0:Math.min(fabPointSegDistance(a,c,d),fabPointSegDistance(b,c,d),fabPointSegDistance(c,a,b),fabPointSegDistance(d,a,b));
  return Object.keys(C).map(k=>{
   const {P,D}=C[k],r=shapeInsetVariable(P,D);if(!r.valid)return [k,r.error];
   const Q=r.points,E=(f,i)=>f(Q[i],Q[(i+1)%Q.length]);
   const kept=Q.every((_,i)=>P.every((c,j)=>E((a,b)=>seg(a,b,c,P[(j+1)%P.length]),i)>=D[j]-1e-6));
   const from=Q.every((_,i)=>{const a=Q[i],b=Q[(i+1)%Q.length],s=r.from[i];return Math.hypot(b[0]-a[0],b[1]-a[1])<.02||Math.abs(fabPointSegDistance([(a[0]+b[0])/2,(a[1]+b[1])/2],P[s],P[(s+1)%P.length])-D[s])<.01;});
   let extra=0;for(let x=.125;x<40;x+=.25)for(let y=.125;y<40;y+=.25)if(fabPointInPoly([x,y],Q)&&(!fabPointInPoly([x,y],P)||P.some((c,j)=>fabPointSegDistance([x,y],c,P[(j+1)%P.length])<D[j])))extra++;
   return [k,kept,from,extra].concat(k==='vcut'?[Math.round(Math.min(...Q.map((a,i)=>fabPointSegDistance([12,10],a,Q[(i+1)%Q.length])))*1000)/1000]:[]);
  });
 }),[['vcut',true,true,0,3],['archArc0',true,true,0],['archArc1',true,true,0],['radius',true,true,0],['gothic',true,true,0]]);

 eq('шум четвёртого знака: ровная сторона — без бордера, ровные 42 продаются как 42; скос 45° с обеих сторон — бордер одинаковый',await run(()=>{
  const noisy=[[0,0],[42.00006,0],[42.0001,60],[0,60.00004]],plan=pts=>({applies:true,segValues:pts.map((q,i)=>shapeEdgeNeedsBorder(null,q,pts[(i+1)%pts.length])?1.5:0)}),side=pts=>{const r=shapeBorderFootprint(pts,plan(pts));return ['left','right','top','bottom'].map(k=>r.pad[k]).join();};
  const cut=(n)=>[[0,0],[40,0],[40,25],[35+n,30],[5-n,30],[0,25]];
  return [side(noisy),salesSoldInches(42.0001),salesSoldInches(42.0625),salesSoldInches(42),[0,.00005,-.00005].map(v=>side(cut(v)))];
 }),['0,0,0,0',42,43,42,['1.5,1.5,0,0','1.5,1.5,0,0','1.5,1.5,0,0']]);

 /* Углы в мм — по выбору (08.12.2026): ∠ у каждой вершины, где угол есть; включили все — по касательной у дуги. */
 eq('лист в мм: углы у дуги — по касательной (90.00 у арки — уголок, 180 не подписан), радиус — короткой выноской с хордой, если её нет среди размеров',await run(()=>{
  const mm=k=>{skOpen(SKEX[k]());sMetricDetail=true;const spots=[...skSvg(shapeProdDxfDrawingSvg(true,true)).querySelectorAll('.shape-angle-spot')].map(g=>g.getAttribute('data-layout-key'));
   sDraft.drawingLayout=Object.assign({},sDraft.drawingLayout||{});spots.forEach(k=>{sDraft.drawingLayout[k]={show:true};});const d=skSvg(shapeProdDxfDrawingSvg(false,true));sMetricDetail=false;d.spots=spots.length;return d;},inch=k=>{skOpen(SKEX[k]());return skSvg(shapeProdDxfDrawingSvg(false,true));};
  const deg=d=>[d.spots,d.querySelectorAll('.shape-right-angle').length].concat([...d.querySelectorAll('.shape-angle-label')].map(x=>x.textContent).sort()),rad=d=>[...d.querySelectorAll('.shape-metric-radius')].map(g=>{const l=g.querySelector('line'),v=k=>+l.getAttribute(k);return [g.querySelector('text').textContent.trim(),Math.hypot(v('x1')-v('x2'),v('y1')-v('y2'))<120];});
  return [deg(mm('arch')),deg(mm('quarter')),rad(inch('arch')),rad(inch('pillow')).length,rad(inch('corner'))];
 }),[[4,2,'157.38°','157.38°'],[3,3],[['R 19 1/2',true]],4,[['R 6',true]]]);

 /* План правок 15.12, B2 (заметка 88642): у вогнутой R 3 выноска шла ломаной вбок через стекло, стрелка мимо середины дуги. */
 eq('B2: выноска радиуса — прямо по радиусу дуги, число на её конце, размерные линии не перечёркивает',await run(()=>{
  const SK=ShapeSketch,s=SK.empty(),k=1-Math.SQRT1_2,Q=[[0,0],[60,0],[60,12],[58,14],[41,14],[38,17],[38,58],[36,60],[0,60]],P=Q.map(q=>SK.addPt(s,q[0],q[1]).id),h={2:-2*k,4:3*k,6:-2*k};
  P.forEach((id,i)=>SK.addSide(s,id,P[(i+1)%P.length],h[i]!=null?{t:'arc',h:h[i]}:null));skOpen(s);
  const g=skSvg(shapeProdDxfDrawingSvg(false,true)).querySelector('.shape-metric-radius[data-radius-mm="76.20"]'),l=g.querySelector('line'),t=g.querySelector('text'),v=(e,a)=>+e.getAttribute(a);
  const a=Math.atan2(v(l,'y1')-v(l,'y2'),v(l,'x1')-v(l,'x2'))*180/Math.PI,b=Math.atan2(v(t,'y')-5-v(l,'y2'),v(t,'x')-v(l,'x2'))*180/Math.PI;
  const r=((a+45)%180+180)%180;return [t.textContent.trim(),r<6||r>174,Math.abs(((a-b)+540)%360-180)<8];
 }),['R 3',true,true]);

 eq('B4: зажим на скошенной кромке — на стекле вплотную к кромке, длина кромки и размер положения его не задевают',await run(()=>{
  const SK=ShapeSketch,s=SK.empty(),Q=[[0,0],[31.3125,0],[31.3125,21.875],[17.1875,45.3125],[0,21.875]],P=Q.map(q=>SK.addPt(s,q[0],q[1]).id);
  P.forEach((id,i)=>SK.addSide(s,id,P[(i+1)%P.length]));skOpen(s);sDraft.manufacturingItems=[skMark({type:'clamp',edgeId:'seg4',distance:9,model:'SCU4'})];
  const T=shapeProdDxfTransform(),a=shapeAt(T,[17.1875,45.3125]),b=shapeAt(T,[0,21.875]),L=Math.hypot(b[0]-a[0],b[1]-a[1]);
  const off=p=>((p[0]-a[0])*(b[1]-a[1])-(p[1]-a[1])*(b[0]-a[0]))/L,svg=skSvg(shapeProdDxfDrawingSvg(false,true));
  /* Точка на кромке — первым translate, сдвиг внутрь — вторым: центр зажима — их сумма. */
  const c=[...svg.querySelector('.shape-mi-marker.clamp g.shape-feature').getAttribute('transform').matchAll(/translate\(([-\d.]+) ([-\d.]+)\)/g)].reduce((p,m)=>[p[0]+ +m[1],p[1]+ +m[2]],[0,0]);
  const inside=Math.sign(off(shapeAt(T,[15,15]))),d=off(c)*inside,v=(e,k)=>+e.getAttribute(k),n=[...svg.querySelectorAll('line.shape-sketch-note')].find(l=>Math.abs(off([v(l,'x1'),v(l,'y1')])-off([v(l,'x2'),v(l,'y2')]))<1&&Math.hypot(v(l,'x2')-v(l,'x1'),v(l,'y2')-v(l,'y1'))>L*.8);
  const nd=n&&off([v(n,'x1'),v(n,'y1')])*inside,pos=[...svg.querySelectorAll('.shape-mi-marker.clamp text')].map(x=>x.textContent.trim());
  return [Math.round(d),!!n&&(nd<0||nd>d+16),pos.includes('9'),pos.includes('SCU4')];
 }),[13,true,true,true]);

 eq('лист цеха: катеты среза угла, отверстия одного ряда — разными строками, клемма на кромке выреза — размер у выреза, обработка не на числах',await run(()=>{
  skOpen(SKEX.corner());const legs=[...skSvg(shapeProdDxfDrawingSvg(false,true)).querySelectorAll('.shape-metric-length')].map(x=>x.textContent.trim()).filter(x=>/×/.test(x));
  skOpen(SKEX.rect());sDraft.manufacturingItems=[skMark({type:'hole',x:10,y:12,diameter:'1/2'}),skMark({type:'hole',x:30,y:12,diameter:'1/2'})];
  const T=shapeProdDxfTransform(),pos=T.dims.filter(o=>o.axis==='h').map(o=>o.pos);
  skOpen(SKEX.notch());const ed=ShapeModule.dxfEdges(sDraft),Pn=sDraft.source.preview.points,inner=ed.filter(e=>{const i=+e.id.slice(3)-1;return true;}).map(e=>e.id).filter(id=>{const i=sDraft.source.preview.segments[+id.slice(3)-1].at,a=Pn[i],b=Pn[(i+1)%Pn.length];return Math.abs(a[0]-b[0])<1e-6&&a[0]>1&&a[0]<59;})[0];
  sDraft.manufacturingItems=[skMark({type:'clamp',edgeId:inner,distance:4})];shapeProdApplyDxfAR('Flat Polish');
  const N=shapeProdDxfTransform(),q=N.dims[0],wall=shapeAt(N,[Pn[sDraft.source.preview.segments[+inner.slice(3)-1].at][0],0])[0];
  const svg=skSvg(shapeProdDxfDrawingSvg(false,true));document.body.appendChild(svg);const box=s=>[...svg.querySelectorAll(s)].map(x=>x.getBoundingClientRect()),num=box('.shape-metric-length'),ops=box('.shape-prod-edge-ops'),hit=ops.filter(o=>num.some(n=>o.left<n.right-1&&o.right>n.left+1&&o.top<n.bottom-1&&o.bottom>n.top+1)).length;svg.remove();
  return [legs,pos.length,Math.abs(pos[0]-pos[1])>=20,Math.abs(q.pos-wall)<80,ops.length>0,hit];
 }),[['9 7/16 (8 × 5)'],2,true,true,true,0]);

 eq('ступенчатый юнит из 2D sketch: STEP и размер меньшего стекла не стоят друг на друге; ступенька везде одна — одна подпись STEP / ALL SIDES',await run(()=>{
  const id=oqOrder(oqCustomer());salesOrderEdit(id);salesOrderConfigureShape(0);shapeSketchOpen();shapeSketchSave(SKEX.corner());shapeLiteGroups().forEach((g,i)=>setShapeLiteInsetFor(0,i,'1/2'));
  const svg=skSvg(shapeProdDxfDrawingSvg(false,true));document.body.appendChild(svg);const T=[...svg.querySelectorAll('.shape-step-layer text')].map(x=>({t:x.textContent.trim(),b:x.getBoundingClientRect()})),bad=[];
  T.forEach((x,i)=>T.slice(i+1).forEach(y=>{if(x.b.left<y.b.right-2&&x.b.right>y.b.left+2&&x.b.top<y.b.bottom-2&&x.b.bottom>y.b.top+2)bad.push(x.t+' / '+y.t);}));svg.remove();
  /* Ступенька везде 1/2 — одна подпись STEP 1/2 / ALL SIDES в две строки (A3, 16.12.2026), а не по одной у каждой стороны. */
  return [T.filter(x=>/STEP|ALL SIDES/.test(x.t)).map(x=>x.t),bad];
 }),[['STEP 1/2','ALL SIDES'],[]]);

 eq('угол 235.5 — тот же, что 124.5: сторону показывает мышь; после замыкания ничего не выбрано',await (async()=>{
  const r=[];for(const a of ['124.5','235.5']){
   await run(()=>{shapeSketchClose();skOpen();});const b=await (await p.$("[data-sk='cv']")).boundingBox(),q=async i=>run(i=>{const a=shapeSketchWin.app;return a.at(a.sketch().P[i].id);},i),hit=async(x,y)=>{await p.mouse.move(b.x+x,b.y+y,{steps:4});await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(90);};
   await hit(200,600);await p.mouse.move(b.x+500,b.y+600,{steps:4});await p.keyboard.type('40');await p.keyboard.press('Enter');await p.waitForTimeout(90);
   const e=await q(1);await p.mouse.move(b.x+e[0]+90,b.y+e[1]-130,{steps:4});await p.keyboard.type('30');await p.keyboard.press('Tab');await p.keyboard.type(a);await p.keyboard.press('Enter');await p.waitForTimeout(90);
   r.push(await run(()=>{const P=shapeSketchWin.app.sketch().P[2];return [skNum(P.x),skNum(P.y)].map(v=>Math.round(v*100)/100);}));
   const f=await q(0);await hit(f[0],f[1]);r.push(await run(()=>[shapeSketchWin.app.sketch().E.length,document.querySelectorAll('.sk tr[data-e].on').length]));
  }
  await run(()=>shapeSketchClose());return r;
 })(),[[56.99,24.72],[3,0],[56.99,24.72],[3,0]]);

 /* Владелец, 04.12.2026 (проверка на Windows): «добавил размер, который меня интересует, — хочу, чтобы он остался»;
    «делали разные направления петель и клем по горизонтали и вертикали, а для сегментов такое не работает»;
    «мм — как с фишкой Excel, переключатель в углу: в итоге даст инчи, но чертёж строится в мм». */
 eq('размер Size, равный габариту или стороне, остаётся на листе, а число листа прячется; размер стороны из таблицы — как был',await run(()=>{
  const s=SKEX.rect(),P=s.P.map(q=>q.id);s.R=[{k:'dy',p:P[1],q:P[2]},{k:'dx',p:P[3],q:P[2]}];skOpen(s);
  const notes=shapeSketchNotes(shapeNormalizeSource(sDraft.source).sketch).map(n=>n.k+' '+(n.hide||''));
  const d=skSvg(shapeProdDxfDrawingSvg(false,true)),txt=[...d.querySelectorAll('text')].map(x=>x.textContent.trim());
  const plain=SKEX.rect();skOpen(plain);const none=shapeSketchNotes(shapeNormalizeSource(sDraft.source).sketch).length;
  return {notes,lines:d.querySelectorAll('.shape-sketch-note').length,w:txt.filter(x=>x==='48').length,h:txt.filter(x=>x==='60').length,none};
 }),{notes:['dy overall:height','dx overall:width'],lines:2,w:1,h:1,none:0});

 eq('петля на косом сегменте 2D sketch: Measure — вдоль, ↔ или ↕; число в карточке и на листе — по выбору, хранится вдоль кромки',await run(()=>{
  skOpen(SKEX.slant());const ed=ShapeModule.dxfEdges(sDraft).find(e=>e.type==='line'&&Math.abs(e.p2[0]-e.p1[0])>1&&Math.abs(e.p2[1]-e.p1[1])>1);
  sDraft.manufacturingItems=[skMark({type:'hinge',edgeId:ed.id,distance:10})];const id=sDraft.manufacturingItems[0].id;sManufacturingSelected=id;sManufacturingOpen=true;sView='production';render();
  const card=()=>{const d=skSvg(shapeMarksBodyHTML()),c=d.querySelector('.shape-mi-card.expanded')||d.querySelector('.shape-mi-card');return {measure:[...c.querySelectorAll('select')].some(x=>[...x.options].some(o=>o.textContent==='Vertical ↕')),sum:c.querySelector('small').textContent.replace(/\s+/g,' ').trim()};};
  const r={along:card()};shapeSetDimBy(id,'v');r.v=card();
  const k=Math.abs(ed.p2[1]-ed.p1[1])/ed.length;shapeSetManufacturingDistance(id,'8');r.stored=Math.round(sDraft.manufacturingItems[0].distance*k*16)/16;
  r.sheet=[...skSvg(shapeProdDxfDrawingSvg(false,true)).querySelectorAll('text')].some(x=>x.textContent.trim()==='8');return r;
 }),{along:{measure:true,sum:'drawing onlyseg2 · 10″ to center from segment start'},v:{measure:true,sum:'drawing onlyseg2 · 9 1/2″ ↕ to center from segment start'},stored:8,sheet:true});

 /* 6 и 9 на повороте стоят прямо (владелец, 07.12.2026: на F92 «9» выреза читалась как «6», вариант B). Поворот — по
    настоящей матрице подписи на листе (свой transform и группы), остальные вертикальные числа повёрнуты, как были. */
 eq('6 и 9 на повороте стоят прямо: дверь F92 — вырез 6 × 9 и петля на 6 от верха; 30, 45, 84 повёрнуты; окно 2D sketch — так же; ↻ поворачивает любую подпись и размер фурнитуры, Reset снимает',await run(async()=>{
  const turns=['6','9','16','18','(9)','69','96','8','60','45','9-1/16','6″'].map(shapeTurnsInto);
  skOpen(SKEX.f92());const left=ShapeModule.dxfEdges(sDraft).find(e=>e.type==='line'&&Math.max(e.p1[0],e.p2[0])<1);
  sDraft.manufacturingItems=[skMark({type:'hinge',edgeId:left.id,distance:6})];sView='production';render();
  const tilt=(sv,t)=>{const m=sv.getCTM().inverse().multiply(t.getCTM());return Math.abs(Math.round(Math.atan2(m.b,m.a)*180/Math.PI));};
  const sheet=mm=>{sMetricDetail=mm;const d=skSvg(shapeProdDxfDrawingSvg(false,true));sMetricDetail=false;document.body.appendChild(d);const sv=d.querySelector('svg');
   const r=[...d.querySelectorAll('text')].map(t=>t.textContent.trim()+' '+tilt(sv,t)).filter(x=>/^(6|9|30|45|84) /.test(x)).sort();d.remove();return r;};
  const r={turns:turns,inch:sheet(false)};
  shapeSketchOpen();await new Promise(f=>requestAnimationFrame(()=>requestAnimationFrame(f)));const sv=document.querySelector('.sk svg[data-sk="svg"]');r.window=[...sv.querySelectorAll('text')].map(t=>t.textContent.trim()+' '+tilt(sv,t)).filter(x=>/^(9|45) /.test(x)).sort();
  document.querySelector("[data-sk='cancel']").click();
  /* ↻ чертёжника — у любой подписи (владелец, 07.12.2026: «для всех цифр, не только для 6 и 9»): 90° за нажатие,
     четвёртое возвращает; Reset снимает; поворот хранится в форме (drawingLayout, dims) и переживает JSON. */
  const sheetEl=()=>{const d=skSvg(shapeProdDxfDrawingSvg(false,true));document.body.appendChild(d);return d;},ang=(t,sel)=>{const d=sheetEl(),s=d.querySelector('svg'),el=[...d.querySelectorAll(sel||'text')].find(x=>x.textContent.trim()===t),m=s.getCTM().inverse().multiply(el.getCTM()),a=Math.round(Math.atan2(m.b,m.a)*180/Math.PI);d.remove();return a;};
  const k=Object.keys(SHAPE_LAYOUT_TEXT).find(x=>SHAPE_LAYOUT_TEXT[x]==='45'),id=sDraft.manufacturingItems[0].id,axis='e';
  r.turn=[ang('45')];for(let i=0;i<4;i++){shapeLayoutTurn(k);r.turn.push(ang('45'));}
  shapeLayoutTurn(k);shapeLayoutTurn(k);r.kept=normalizeShapeDef(JSON.parse(JSON.stringify(sDraft))).drawingLayout[k];shapeLayoutReset(k);r.reset=[ang('45'),sDraft.drawingLayout[k]||null];
  r.hinge=[ang('6','.shape-mi-prod-dims text')];shapeTurnDim(id,axis);r.hinge.push(ang('6','.shape-mi-prod-dims text'),normalizeShapeDef(JSON.parse(JSON.stringify(sDraft))).dims[id][axis].turn);
  return r;
 }),{turns:[true,true,true,true,true,false,false,false,false,false,false,false],inch:['30 90','45 90','6 0','6 0','6 0','84 90','9 0'],window:['45 90','9 0'],
   turn:[90,180,-90,0,90],kept:{turn:180},reset:[90,null],hinge:[0,90,90]});

 eq('единицы in | mm в углу окна: в мм вводят 1000 и 762.5 — фигура точно 1000 × 762.5 мм, строка в дюймах; углы — градусы; новый чертёж помнит мм',await (async()=>{
  await run(()=>{shapeSketchClose();skOpen();});const b=await (await p.$("[data-sk='cv']")).boundingBox(),hit=async(x,y)=>{await p.mouse.move(x,y,{steps:3});await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(90);};
  const u=await (await p.$("[data-sk='u-mm']")).boundingBox();await hit(u.x+u.width/2,u.y+u.height/2);
  await p.keyboard.press('r');await hit(b.x+200,b.y+600);await p.mouse.move(b.x+600,b.y+300,{steps:4});await p.keyboard.type('1000');await p.keyboard.press('Tab');await p.keyboard.type('762.5');await p.keyboard.press('Enter');await p.waitForTimeout(90);await p.keyboard.press('Escape');
  await p.keyboard.press('l');await hit(b.x+800,b.y+600);await p.mouse.move(b.x+1000,b.y+600,{steps:4});await p.keyboard.type('500');await p.keyboard.press('Enter');await p.waitForTimeout(90);
  const q=await run(()=>{const a=shapeSketchWin.app,P=a.sketch().P;return a.at(P[P.length-1].id);});await p.mouse.move(b.x+q[0]+60,b.y+q[1]-120,{steps:4});await p.keyboard.type('300');await p.keyboard.press('Tab');await p.keyboard.type('90');await p.keyboard.press('Enter');await p.waitForTimeout(90);await p.keyboard.press('Escape');
  const r=await run(()=>{const s=shapeSketchWin.app.sketch(),P=s.P;return {st:document.querySelector("[data-sk='st']").textContent.includes('1000 mm × 762.5 mm'),rect:[P[1].x-P[0].x,P[2].y-P[1].y].map(v=>Math.round(v*25.4*100)/100),
   leg:Math.round(Math.hypot(P[6].x-P[5].x,P[6].y-P[5].y)*25.4*100)/100,on:document.querySelector("[data-sk='u-mm']").classList.contains('on')};});
  await run(()=>{const s=shapeSketchWin.app.sketch();s.P=s.P.slice(0,4);s.E=s.E.slice(0,4);s.D=s.D.filter(d=>!d.e||s.E.some(e=>e.id===d.e));shapeSketchWin.app.set(s);});
  await run(()=>document.querySelector("[data-sk='save']").click());
  r.saved=await run(()=>[sDraft.w,sDraft.h,skNum(shapeDxfProductionResult(sDraft).area)]);
  await run(()=>{skOpen();});r.next=await run(()=>document.querySelector("[data-sk='u-mm']").classList.contains('on'));
  await run(()=>{document.querySelector("[data-sk='u-in']").click();shapeSketchClose();});return r;
 })(),{st:true,rect:[1000,762.5],leg:300,on:true,saved:['39 3/8','30',1181.877],next:true});

 /* Владелец, 04.12.2026: «выбрал размер 21 1/2 и хотел удалить, нажав Delete, — не получилось»; «22 13/16 нет отображения от
    края до края»; «скос 5/8 выглядит меньше 1/8». */
 eq('Delete убирает размер: под мышью и в окошке правки; косая сторона на листе — размером от края до края; уход 5/8 на стене 15 3/8 виден шире 1/8',await (async()=>{
  await run(()=>{shapeSketchClose();const s=SKEX.slant(),P=s.P.map(q=>q.id);s.R=[{k:'dx',p:P[0],q:P[2]},{k:'dy',p:P[0],q:P[3]}];skOpen();shapeSketchWin.app.set(s);});
  const b=await (await p.$("[data-sk='cv']")).boundingBox(),labs=()=>run(()=>{const h=document.querySelector('[data-sk="cv"]').clientHeight,w=document.querySelector('[data-sk="cv"]').clientWidth;return shapeSketchWin.app.labels().filter(l=>l.d&&(l.d.k==='dx'||l.d.k==='dy')).map(l=>[l.d.k,l.x,l.y,l.x>20&&l.x<w-20&&l.y>20&&l.y<h-20]).sort((a,b)=>b[3]-a[3]);});
  let L=await labs();await p.mouse.move(b.x+L[0][1],b.y+L[0][2],{steps:3});await p.waitForTimeout(60);await p.keyboard.press('Delete');await p.waitForTimeout(90);
  const r={hover:(await labs()).map(x=>x[0]).join()};await p.keyboard.press('v');await p.keyboard.press('z');await p.waitForTimeout(90);L=await labs();
  await p.mouse.move(b.x+L[0][1],b.y+L[0][2],{steps:3});await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(90);
  r.pop=await run(()=>!!document.querySelector('[data-sk="q-edit"]'));await p.keyboard.press('Delete');await p.waitForTimeout(90);r.after=(await labs()).length;r.R=await run(()=>(shapeSketchWin.app.sketch().R||[]).length);
  await run(()=>shapeSketchClose());
  r.sheet=await run(()=>{skOpen(SKEX.slant());const d=skSvg(shapeProdDxfDrawingSvg(false,true));return [...d.querySelectorAll('.shape-sketch-note text,.shape-sketch-note')].length>0&&shapeSketchNotes(shapeNormalizeSource(sDraft.source).sketch).filter(n=>n.k==='dist'&&/^edge:/.test(n.hide||'')).length;});
  r.outs=await run(()=>{const P=[[0,0],[50,0.125],[49.375,15.5],[28.5,24.625]],d=shapeSlopeDisplay(P,['seg1','seg2','seg3','seg4']);return [Math.round((P[1][0]-P[2][0])*100)/100<Math.round((d[1][0]-d[2][0])*100)/100,(d[1][0]-d[2][0])>(d[1][1]-d[0][1])];});
  return r;
 })(),{hover:'dx',pop:true,after:0,R:0,sheet:2,outs:[true,true]});

 /* Владелец, 04.12.2026: «пусть показывает ширину и высоту со всех 4 сторон». */
 eq('прямоугольник: ширина и высота с четырёх сторон — в мм и у 2D sketch; косая фигура — по-прежнему с двух',await run(()=>{
  const count=(d,t)=>[...d.querySelectorAll('text')].filter(x=>x.textContent.trim()===t).length;
  tab='configurators';openShapeNew('rectangle');sDraft.w='48';sDraft.h='36';sDraft.thickness='10';sDraft=normalizeShapeDef(sDraft);
  sMetricDetail=true;const mm=skSvg(shapeProductionSvg(ShapeModule.compute(sDraft),{metric:shapeMetricProductionOptions(ShapeModule.compute(sDraft)).metric}));sMetricDetail=false;
  skOpen(SKEX.rect());const sk=skSvg(shapeProdDxfDrawingSvg(false,true));skOpen(SKEX.slant());const sl=skSvg(shapeProdDxfDrawingSvg(false,true));
  return {mm:[count(mm,'1219.20'),count(mm,'914.40')],sketch:[count(sk,'48'),count(sk,'60')],slant:[count(sl,'56'),count(sl,'72')]};
 }),{mm:[2,2],sketch:[2,2],slant:[1,1]});

 /* Аудит 04.12.2026, PR 2 «Скорость и окно 2D sketch». Фигура владельца: низ 50 с уходом 1/8, правая 15 3/8 с уходом 5/8. */
 await run(()=>{window.skOwner=()=>{const SK=ShapeSketch,s=SK.empty(),P=[[0,0],[50,.125],[49.375,15.5],[28.5,24.625],[0,15]].map(q=>SK.addPt(s,q[0],q[1]).id),E=P.map((id,i)=>SK.addSide(s,id,P[(i+1)%P.length]).id);
  SK.set(s,{k:'len',e:E[0]},50);SK.set(s,{k:'out',e:E[0],ax:'h'},.125);SK.set(s,{k:'out',e:E[4],ax:'v'},0);SK.set(s,{k:'len',e:E[4]},15);SK.set(s,{k:'out',e:E[1],ax:'v'},-.625);SK.set(s,{k:'run',e:E[1],ax:'v'},15.375);
  s.R=[{k:'dy',p:P[0],q:P[3]},{k:'dx',p:P[4],q:P[3]},{k:'dist',p:P[0],q:P[2]}];return s;};});
 eq('лист цеха с размерами Size: один план листа на перерисовку (было три); Size, сдвинутый в окне, стоит на листе там же — ↔ под фигурой, диагональ под ней',await (async()=>{
  await run(()=>{shapeSketchClose();skOpen(skOwner());});
  /* Перерисовка — своя задача браузера: память плана живёт до её конца. */
  const r={plans:await run(()=>{window.skPlans=0;const f=window.shapeSlopePlan;window.shapeSlopePlan=function(){skPlans++;return f.apply(this,arguments);};try{refreshShapeEditor();}finally{window.shapeSlopePlan=f;}return skPlans;})};
  const spot=()=>run(()=>{const T=shapeProdDxfTransform(),N=T.plan.note,id=k=>Object.keys(N).find(x=>x.indexOf(k+':')===0);return {dxBelow:N[id('dx')].y>T.box.bottom,distBelow:Math.max(N[id('dist')].p[1],N[id('dist')].q[1])>T.box.bottom};});
  r.auto=await spot();
  await run(()=>{const s=shapeNormalizeSource(sDraft.source).sketch,P=s.P.map(q=>q.id);s.L={['dx|||'+P[4]+'|'+P[3]+'|']:{o:2,t:0,d:1},['dist|||'+P[0]+'|'+P[2]+'|']:{o:6,t:-8,d:1}};shapeSketchOpen();shapeSketchWin.app.set(s);document.querySelector("[data-sk='save']").click();});
  r.moved=await spot();return r;
 })(),{plans:1,auto:{dxBelow:false,distBelow:false},moved:{dxBelow:true,distBelow:true}});

 /* B1 плана 15.12.2026: «84 7/8 вообще взять не могу» — размер Size между точками двигается поперёк себя. */
 /* На листе есть и другие Size (по косым сторонам) со своими выносными: считаем только новые — две, у сдвинутого. */
 eq('B1: размер Size между точками на листе — линия с числом ходит только поперёк себя, выносные от точек до неё',await run(()=>{
  shapeSketchClose();skOpen(skOwner());
  const draw=()=>skSvg(shapeProdDxfDrawingSvg(true,false)),line=d=>[...d.querySelectorAll('[data-layout-key$="|line"]')].find(g=>/note:dist:/.test(g.getAttribute('data-layout-key'))),
   feet=d=>[...d.querySelectorAll('.shape-sketch-notes .shape-dim-foot:not([data-foot-of])')].map(l=>l.getAttribute('x2')+','+l.getAttribute('y2')).join(' ');
  const d0=draw(),g0=line(d0);if(!g0)return 'нет линии';const key=g0.getAttribute('data-layout-key'),f0=feet(d0);
  sDraft.drawingLayout=Object.assign({},sDraft.drawingLayout,{[key]:{dx:0,dy:40}});const d1=draw(),g1=line(d1),f1=feet(d1);sDraft.drawingLayout={};
  return {axis:g0.getAttribute('data-layout-axis'),moved:/translate/.test(g1.getAttribute('transform')||''),num:!!g1.querySelector('[data-layout-key="'+key.slice(0,-5)+'"]'),feet:f1.split(' ').filter(x=>x&&f0.split(' ').indexOf(x)<0).length===2};
 }),{axis:'n',moved:true,num:true,feet:true});

 eq('мм: уход со стрелкой (клавиша и набранная) и длина в скобках — мм; после in все числа окна в дюймах, в мм — до десятой, и заданные',await (async()=>{
  const rect=()=>run(()=>{shapeSketchClose();skOpen();const SK=ShapeSketch,s=SK.empty(),P=[[0,0],[1000.04/25.4,0],[1000.04/25.4,762.5/25.4],[0,762.5/25.4]].map(q=>SK.addPt(s,q[0],q[1]).id),E=P.map((id,i)=>SK.addSide(s,id,P[(i+1)%4]).id);[0,1,2,3].forEach(i=>SK.set(s,{k:'out',e:E[i],ax:i%2?'v':'h'},0));SK.set(s,{k:'len',e:E[0]},1000.04/25.4);SK.set(s,{k:'len',e:E[1]},762.5/25.4);s.u='mm';shapeSketchWin.app.set(s);});
  const type=async(c,keys)=>{const b=await (await p.$(`[data-sk="${c}"]`)).boundingBox();await p.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:3});await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(60);await p.keyboard.press('ControlOrMeta+A');for(const k of keys){if(/^(Enter|ArrowRight)$/.test(k))await p.keyboard.press(k);else await p.keyboard.type(k);await p.waitForTimeout(40);}await p.waitForTimeout(90);};
  const mm=()=>run(()=>shapeSketchWin.app.sketch().P.map(q=>[Math.round(q.x*254)/10,Math.round(q.y*254)/10]).join(' ')),r={};
  await rect();await type('c-1-out',['5','ArrowRight','Enter']);r.key=await mm();
  await rect();await type('c-1-out',['5 →','Enter']);r.typed=await mm();
  await rect();await type('c-0-len',['(900)','Enter']);r.br=await mm();
  await rect();await type('c-0-len',['1000.04','Enter']);await type('c-1-len',['762.5','Enter']);await p.keyboard.press('Escape');
  const cells=()=>run(()=>[...document.querySelectorAll('.sk [data-sk$="-len"]')].map(i=>i.value).join(' | '));r.mm=await cells();
  const u=await (await p.$("[data-sk='u-in']")).boundingBox();await p.mouse.move(u.x+u.width/2,u.y+u.height/2,{steps:3});await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(90);
  r.in=await cells();await run(()=>{document.querySelector("[data-sk='u-in']").click();shapeSketchClose();});return r;
 })(),{key:'0,0 1000,0 1005,762.5 0,762.5',typed:'0,0 1000,0 1005,762.5 0,762.5',br:'0,0 900,0 900,762.5 0,762.5',mm:'1000 | 762.5 | (1000) | (762.5)',in:'39.3717 | 30.0197 | (39 3/8) | (30)'});

 eq('открытие без паузы: значки ищутся, пока окно Shape ждёт; окошко линии не меряется при каждом щелчке',await (async()=>{
  await run(()=>{shapeSketchClose();tab='configurators';openShapeNew('smart');render();});await p.waitForTimeout(400);
  const r={glyphs:await run(()=>shapeSketchGlyphsReady)};await run(()=>shapeSketchOpen());await p.waitForTimeout(300);
  await run(()=>{const d=Object.getOwnPropertyDescriptor(HTMLElement.prototype,'offsetWidth');window.skW=0;window.skWd=d;Object.defineProperty(HTMLElement.prototype,'offsetWidth',{configurable:true,get(){if(this.classList&&this.classList.contains('pop'))skW++;return d.get.call(this);}});});
  const b=await (await p.$("[data-sk='cv']")).boundingBox();await p.keyboard.press('l');
  for(const x of [300,700]){await p.mouse.move(b.x+x,b.y+500,{steps:3});await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(90);await p.keyboard.press('Escape');await p.keyboard.press('Escape');}
  r.measured=await run(()=>{Object.defineProperty(HTMLElement.prototype,'offsetWidth',skWd);return skW;});r.pop=await run(()=>!!Object.keys(shapeSketchPopSize).length);await run(()=>shapeSketchClose());return r;
 })(),{glyphs:true,measured:0,pop:true});

 eq('повтор листа, спрятанный из-за Size, возвращается «+», и Show запоминается',await run(()=>{
  shapeSketchClose();const s=SKEX.rect();skOpen(s);const nums=()=>[...document.querySelectorAll('#shapeLivePreview svg text')].map(x=>x.textContent.trim()).filter(t=>t==='48').length;
  const ghost=()=>[...document.querySelectorAll('#shapeLivePreview .shape-layout-ghost')].map(g=>g.getAttribute('data-layout-key')).filter(k=>/overall:width$/.test(k))[0];
  refreshShapeEditor();const r={before:nums()};const s2=shapeNormalizeSource(sDraft.source).sketch,P=s2.P.map(q=>q.id);s2.R=[{k:'dx',p:P[0],q:P[1]}];
  shapeSketchOpen();shapeSketchWin.app.set(s2);document.querySelector("[data-sk='save']").click();refreshShapeEditor();
  r.withSize=nums();const k=ghost();r.plus=!!k;if(k)shapeLayoutShow(k);refreshShapeEditor();r.shown=nums();r.kept=!!(sDraft.drawingLayout[k]&&sDraft.drawingLayout[k].show);return r;
 }),{before:2,withSize:1,plus:true,shown:3,kept:true});

 eq('замкнутый сплайн: ничего не выбрано, Delete в пустом месте ничего не удаляет (как у ломаной)',await (async()=>{
  await run(()=>{shapeSketchClose();skOpen();});const b=await (await p.$("[data-sk='cv']")).boundingBox();await p.keyboard.press('s');
  for(const [x,y] of [[230,590],[550,620],[610,360],[330,320],[230,590]]){await p.mouse.move(b.x+x,b.y+y,{steps:3});await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(90);}
  const r=await run(()=>({E:shapeSketchWin.app.sketch().E.length,sel:document.querySelectorAll('.sk tr.sel').length}));
  await p.mouse.move(b.x+900,b.y+150,{steps:4});await p.waitForTimeout(90);await p.keyboard.press('Delete');await p.waitForTimeout(90);r.after=await run(()=>shapeSketchWin.app.sketch().E.length);
  await run(()=>shapeSketchClose());return r;
 })(),{E:1,sel:0,after:1});

 eq('экран стал телефоном (сузили окно ПК): окно 2D sketch закрывается, как по Cancel',await (async()=>{
  await run(()=>{shapeSketchClose();skOpen();});const r={open:await run(()=>!!shapeSketchWin)};
  await p.setViewportSize({width:390,height:844});await p.waitForTimeout(200);r.phone=await run(()=>({win:!!shapeSketchWin,dlg:!!document.querySelector('.sk[role="dialog"]'),erp:getComputedStyle(document.querySelector('.shell')).visibility}));
  await p.setViewportSize({width:1500,height:1000});await p.waitForTimeout(200);return r;
 })(),{open:true,phone:{win:false,dlg:false,erp:'visible'}});

 /* Как во Fusion, где он удобнее (владелец 18.12.2026): середина стороны, Radius / Chamfer до щелчка, Offset — весь контур. */
 eq('середина: △ у середины стороны, конец линии встаёт ровно туда и держится посередине, когда сторону растянули; Break снимает',await (async()=>{
  await run(()=>{shapeSketchClose();skOpen();const SK=ShapeSketch,S=SK.empty(),ids=[[0,0],[40,0],[40,30],[0,30]].map(q=>SK.addPt(S,q[0],q[1]).id);ids.forEach((id,i)=>SK.addSide(S,id,ids[(i+1)%4]));shapeSketchWin.app.set(S);});
  const b=await (await p.$("[data-sk='cv']")).boundingBox(),at=(x,y)=>run(([x,y])=>{const v=shapeSketchWin.app.view();return [v.x+x*v.s,v.y-y*v.s];},[x,y]),r={};
  const tap=async(x,y)=>{const q=await at(x,y);await p.mouse.move(b.x+q[0],b.y+q[1],{steps:3});await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(60);};
  await press('.sk [data-t="line"]');await tap(10,12);const q=await at(19.8,29.8);await p.mouse.move(b.x+q[0],b.y+q[1],{steps:4});await p.waitForTimeout(60);
  r.mark=await run(()=>[...document.querySelectorAll('.sk [data-sk="ov"] path')].some(e=>e.getAttribute('stroke')==='var(--accent)'&&/Z$/.test(e.getAttribute('d'))));
  await tap(19.8,29.8);await p.keyboard.press('Escape');
  r.mid=await run(()=>{const s=shapeSketchWin.app.sketch(),d=s.D.filter(x=>x.k==='mid')[0],P=d&&ShapeSketch.pt(s,d.p);return d?[P.x,P.y]:null;});
  r.glyph=await run(()=>[...document.querySelectorAll('.sk [data-sk="svg"] path')].some(e=>e.getAttribute('stroke')==='var(--text-3)'&&/Z$/.test(e.getAttribute('d')||'')));
  r.kept=await run(()=>{const SK=ShapeSketch,s=shapeSketchWin.app.sketch(),d=s.D.filter(x=>x.k==='mid')[0],e=SK.side(s,d.e);SK.set(s,{k:'dist',p:e.a,q:e.b},50);SK.solve(s);const A=SK.pt(s,e.a),B=SK.pt(s,e.b),P=SK.pt(s,d.p);
   const kept=Math.round(Math.hypot(P.x-(A.x+B.x)/2,P.y-(A.y+B.y)/2)*1e6);SK.split(s,e.id,.25);return [kept,s.D.filter(x=>x.k==='mid').length,shapeNormalizeSketch(JSON.parse(JSON.stringify(shapeSketchWin.app.sketch()))).D.filter(x=>x.k==='mid').length];});
  return r;
 })(),{mark:true,mid:[20,30],glyph:true,kept:[0,0,1]});

 eq('Radius и Chamfer: угол под мышью — скругление видно до щелчка; щелчок ставит прошлое число, поле рядом; Offset стороны контура — сразу Whole outline',await (async()=>{
  await run(()=>{shapeSketchClose();skOpen();const SK=ShapeSketch,S=SK.empty(),ids=[[0,0],[40,0],[40,30],[0,30]].map(q=>SK.addPt(S,q[0],q[1]).id);ids.forEach((id,i)=>SK.addSide(S,id,ids[(i+1)%4]));shapeSketchWin.app.set(S);});
  const b=await (await p.$("[data-sk='cv']")).boundingBox(),at=(x,y)=>run(([x,y])=>{const v=shapeSketchWin.app.view();return [v.x+x*v.s,v.y-y*v.s];},[x,y]),r={};
  const mv=async(x,y)=>{const q=await at(x,y);await p.mouse.move(b.x+q[0],b.y+q[1],{steps:4});await p.waitForTimeout(60);};
  const tap=async(x,y)=>{await mv(x,y);await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(60);};
  const V=()=>run(()=>JSON.stringify(shapeSketchWin.app.sketch().V));
  await press('.sk [data-t="rad"]');await mv(40,30);r.arc=await run(()=>[...document.querySelectorAll('.sk [data-sk="ov"] path')].some(e=>/A/.test(e.getAttribute('d')||'')&&e.getAttribute('stroke')==='var(--accent)'));r.before=await V();
  await tap(40,30);r.field=await run(()=>document.querySelector('[data-sk="q-r"]').value);r.on=await V();await p.keyboard.type('2');await p.keyboard.press('Enter');await p.waitForTimeout(60);
  await tap(0,30);r.next=await run(()=>document.querySelector('[data-sk="q-r"]').value);await p.keyboard.press('Escape');r.esc=await V();
  await press('.sk [data-t="cham"]');await mv(40,0);r.cham=await run(()=>[...document.querySelectorAll('.sk [data-sk="ov"] path')].some(e=>/^M[^A]*L[^A]*$/.test(e.getAttribute('d')||'')&&e.getAttribute('stroke')==='var(--accent)'));
  await press('.sk [data-t="off"]');await tap(20,0);r.offset=await run(()=>document.querySelector('.sk .pop .seg .on').textContent);await p.keyboard.press('Escape');
  return r;
 })(),{arc:true,before:'{}',field:'1',on:'{"p3":{"r":1}}',next:'2',esc:'{"p3":{"r":2}}',cham:true,offset:'Whole outline'});

 /* Владелец 18.12.2026: «добавил радиус, а убрать его не получается… магический радиус». */
 eq('радиус и срез убираются: 0 и пустое поле, Trim по скруглению (Undo возвращает), правая кнопка, Delete на подписи; удалили сторону и провели новую — угол острый; не число — отказ',await (async()=>{
  const run=(f,a)=>p.evaluate(f,a),r={},V=()=>run(()=>JSON.stringify(shapeSketchWin.app.sketch().V||{}));
  const set=v=>run(v=>{const SK=ShapeSketch,S=SK.empty(),ids=[[0,0],[40,0],[40,30],[0,30]].map(q=>SK.addPt(S,q[0],q[1]).id);ids.forEach((id,i)=>SK.addSide(S,id,ids[(i+1)%4]));S.V={};S.V[ids[3]]=v;shapeSketchWin.app.set(S);document.querySelector('.sk [data-t="sel"]').click();},v);
  await run(()=>{try{shapeSketchClose();}catch(e){}cancelShapeEdit();tab='configurators';openShapeNew('smart');render();shapeSketchOpen();});
  const b=await (await p.$("[data-sk='cv']")).boundingBox(),px=async(x,y)=>{const q=await run(([x,y])=>{const v=shapeSketchWin.app.view();return [v.x+x*v.s,v.y-y*v.s];},[x,y]);return [b.x+q[0],b.y+q[1]];};
  const at=async(q,button)=>{await p.mouse.move(q[0]-5,q[1]-3);await p.mouse.move(q[0],q[1],{steps:3});await p.waitForTimeout(50);if(button===null)return;await p.mouse.down({button:button||'left'});await p.waitForTimeout(90);await p.mouse.up({button:button||'left'});await p.waitForTimeout(80);};
  const tap=async(x,y,btn)=>at(await px(x,y),btn),field=async(t,f,v)=>{await p.click('.sk [data-t="'+t+'"]');await tap(0,30);await p.fill('.sk [data-sk="'+f+'"]',v);await p.keyboard.press('Enter');await p.waitForTimeout(60);const z=await V();await p.keyboard.press('Escape');return z;};
  await set({r:4});r.zero=await field('rad','q-r','0');await set({r:4});r.empty=await field('rad','q-r','');await set({r:4});r.bad=await field('rad','q-r','x')!=='{}';await set({c1:3,c2:3});r.cham=await field('cham','q-c1','0');
  const m=4-4*Math.SQRT1_2;await set({r:4});await p.click('.sk [data-t="trim"]');await tap(m,30-m,null);r.red=await run(()=>[...document.querySelectorAll('.sk [data-sk="ov"] path')].map(e=>e.getAttribute('stroke')).join());
  await tap(m,30-m);r.trim=[await V(),await run(()=>shapeSketchWin.app.sketch().E.length)];await p.click('.sk [data-t="un!"]');r.undo=await V()!=='{}';
  const menu=()=>run(()=>{const B=[...document.querySelectorAll('.sk .pop.menu button')].find(q=>/^Remove/.test(q.textContent));const t=B&&B.querySelector('span').textContent;if(B)B.click();return t;});
  await set({r:4});await tap(0,30,'right');r.menu=[await menu(),await V()];await set({c1:3,c2:3});await tap(0,30,'right');r.menuC=[await menu(),await V()];
  await set({r:4});await at(await run(()=>{const q=[...document.querySelectorAll('.sk [data-sk="svg"] text')].find(e=>e.textContent==='R 4').getBoundingClientRect();return [q.left+q.width/2,q.top+q.height/2];}),null);await p.keyboard.press('Delete');await p.waitForTimeout(60);r.label=await V();
  await set({r:4});await tap(20,30);await p.keyboard.press('Delete');await p.waitForTimeout(60);const gone=await V();await p.click('.sk [data-t="line"]');await tap(0,30);await tap(40,30);
  r.side=[gone,await V(),await run(()=>!!ShapeSketch.loop(shapeSketchWin.app.sketch()))];await run(()=>shapeSketchClose());return r;
 })(),{zero:'{}',empty:'{}',bad:true,cham:'{}',red:'var(--bad)',trim:['{}',4],undo:true,menu:['Remove radius','{}'],menuC:['Remove chamfer','{}'],label:'{}',side:['{}','{}',true]});

 eq('окно 2D sketch: без ошибок страницы',t.errs,[]);
 await t.c.close();

 /* Владелец, 04.12.2026: «телефоном сделать 2D фигуру очень сложно — каждое касание сразу создавало линию… для телефона такая опция не нужна». */
 const ph=await page(undefined,{width:390,height:844});
 eq('телефон: 2D sketch нового нет и окно не открывается; готовая фигура и её чертёж видны, Edit нет',await ph.p.evaluate(()=>{
  tab='configurators';openShapeNew('smart');sDraft.w='48';sDraft.h='60';sDraft.thickness='10';render();
  const opts=()=>[...document.querySelectorAll('select option')].map(o=>o.value).filter(v=>v==='__SKETCH__').length;
  const r={offer:opts()};shapeSketchOpen();r.win=!!shapeSketchWin;shapeProdChooseType('__SKETCH__');r.win2=!!document.querySelector('.sk[role="dialog"]');
  const s=ShapeSketch.empty(),P=[[0,0],[40,0],[40,30],[0,30]].map(q=>ShapeSketch.addPt(s,q[0],q[1]).id);P.forEach((p,i)=>ShapeSketch.addSide(s,p,P[(i+1)%4]));
  shapeSketchSave(s);render();
  r.kept=shapeIsSketch(sDraft);r.shown=opts();r.edit=[...document.querySelectorAll('.shape-prod-source-line button')].map(b=>b.textContent.trim()).join(',');
  r.drawing=!!shapeProdDxfDrawingSvg(false,true);return r;
 }).catch(e=>e.message),{offer:0,win:false,win2:false,kept:true,shown:1,edit:'Remove',drawing:true});
 eq('телефон: 2D sketch — без ошибок страницы',ph.errs,[]);
 await ph.c.close();

 /* Радиус на выступающем углу у выреза (владелец, 03.12.2026: «согласен, нужно исправить»). */
 const z=await page(undefined,{width:1400,height:900});
 eq('радиус у выреза справа сверху, на любом выступающем углу: режущий габарит остаётся 48 × 60; внутренний угол V4 (A2, 16.12.2026) — тоже строится, габарит тот же',await z.p.evaluate(()=>{
  tab='configurators';openShapeNew('smart');sDraft.w='48';sDraft.h='60';sDraft.thickness='10';setShapeCorner('tr','single');setShapeExtra('E','14');setShapeExtra('F','10');setShapeC('46');
  const ids=ShapeModule.compute(sDraft).geometry.vertices.map(v=>v.id),cut=(set,rad)=>{sDraft.features=set.map((v,i)=>({id:'f'+i,type:'radius',vertexId:v,radius:String(rad)}));const r=ShapeModule.compute(sDraft);return r.valid?r.cutting.width.toFixed(3)+' × '+r.cutting.height.toFixed(3):'no';};
  return ids.map(v=>v+' '+cut([v],1)+' · '+cut([v],2)).concat(cut(['V3','V5'],2),cut(ids.filter(v=>v!=='V4'),1.5));
 }).catch(e=>e.message),['BL','TL','V3','V4','V5','BR'].map(v=>v+' 48.000 × 60.000 · 48.000 × 60.000').concat('48.000 × 60.000','48.000 × 60.000'));
 await z.c.close();
};
