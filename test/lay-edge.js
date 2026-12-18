/* Orientation: фигура ложится на кромку (владелец 17.12.2026, рейлинг: «для резки и чертежа мою фигуру нужно расположить
   так… бордеров меньше»; «когда кладу фигуру ничего не должно поехать»; «в 2д просто добавь опцию отверстия, каждое
   выставляется отдельно… размеры прячутся, только диаметр показываем»).
   Поворот жёсткий: для каждой кромки расстояние от каждого отверстия до каждого угла стекла и все расстояния между углами
   контура — те же до 1/256″. */
module.exports=async function({page,eq}){
 console.log('lay on edge');const t=await page(undefined,{width:1500,height:950}),p=t.p;
 await p.evaluate(()=>{
  window.leA=[[0,0],[7.2,19.2],[33.6,33.6],[26.4,14.4]];
  window.leMk=()=>{cancelShapeEdit();tab='configurators';openShapeNew('rectangle');const d=sDraft;
   d.source={kind:'dxf',fileName:'rail.dxf',fileSize:1000,uploadedAt:'2026-12-17T12:00:00.000Z',note:'',preview:{units:'in',points:leA.map(q=>q.slice()),width16:538,height16:538}};
   d.manufacturingItems=[{id:'mi-a',type:'hole',x:10,y:12,diameter:'1/2',fromFile:true},{id:'mi-b',type:'hole',x:20,y:22,diameter:'1/2'},{id:'mi-c',type:'hole',x:14,y:18,diameter:'3/4',count:2,spacing:2,axis:'horizontal'}];
   d.dims={'mi-b':{h:{hide:true}}};sDraft=normalizeShapeDef(d);return sDraft;};
  const holes=d=>d.manufacturingItems.filter(o=>o.type==='hole').flatMap(o=>shapeHoleCenters(o));
  window.leSig=d=>{const P=d.source.preview.points;return holes(d).map(c=>P.map(q=>Math.hypot(q[0]-c[0],q[1]-c[1])));};
  window.leCont=d=>{const P=d.source.preview.points,o=[];P.forEach((a,i)=>P.slice(i+1).forEach(b=>o.push(Math.hypot(a[0]-b[0],a[1]-b[1]))));return o;};
  window.leDiff=(a,b)=>{let m=a.length===b.length?0:1e9;a.forEach((x,i)=>{const y=b[i];if(Array.isArray(x))x.forEach((v,k)=>m=Math.max(m,Math.abs(v-y[k])));else m=Math.max(m,Math.abs(x-y));});return m;};
  window.leArea=d=>{const r=ShapeModule.compute(d),f=r&&r.productionCutting&&r.productionCutting.footprint;return f?f.width*f.height:0;};
 });

 eq('каждая кромка на X: отверстия и контур на тех же местах стекла (до 1/256″), размер стекла по кромке, отсчёт от кромок',await p.evaluate(()=>{
  const base=leMk(),s0=leSig(base),c0=leCont(base),out={};
  [0,1,2,3].forEach(e=>{const d=leMk(),r=shapeLaySet(d,'edge',e),n=normalizeShapeDef(JSON.parse(JSON.stringify(d)));
   out[e]={ok:r.ok,still:leDiff(leSig(n),s0)<=1/256&&leDiff(leCont(n),c0)<=1/256,size:n.w+' × '+n.h,
    flat:n.source.preview.points.some((q,i,P)=>{const b=P[(i+1)%P.length];return Math.abs(q[1])<1e-9&&Math.abs(b[1])<1e-9;}),
    refs:n.manufacturingItems.every(o=>/^e\d$/.test(o.hRef)&&/^e\d$/.test(o.vRef)),singles:n.manufacturingItems.length+' '+n.manufacturingItems.every(o=>!(o.count>1)&&!o.row)};});
  return out;
 }),{0:{ok:true,still:true,size:'43 1/4 × 19 11/16',flat:true,refs:true,singles:'4 true'},1:{ok:true,still:true,size:'45 9/16 × 13 7/16',flat:true,refs:true,singles:'4 true'},
   2:{ok:true,still:true,size:'43 1/4 × 19 11/16',flat:true,refs:true,singles:'4 true'},3:{ok:true,still:true,size:'45 9/16 × 13 7/16',flat:true,refs:true,singles:'4 true'}});

 eq('Auto — длинная кромка, рез меньше всех; As drawn возвращает контур и отверстия; скрытый размер остаётся скрытым',await p.evaluate(()=>{
  const d0=leMk(),a0=leArea(d0),s0=leSig(d0),P0=d0.source.preview.points.map(q=>q.slice());
  const d=leMk();shapeLaySet(d,'auto',0);const aA=leArea(d),lay=d.source.lay.mode+' '+(d.source.lay.edge%2);
  const short=leMk();shapeLaySet(short,'edge',0);const aS=leArea(short);
  shapeLaySet(d,'drawn',0);const back=leDiff(d.source.preview.points,P0)<=1/256&&leDiff(leSig(d),s0)<=1/256;
  return {lay,order:aA<aS&&aS<a0,back,hidden:shapeDimHidden(d,'mi-b','h')&&!shapeDimHidden(d,'mi-b','v')};
 }),{lay:'auto 1',order:true,back:true,hidden:true});

 eq('прямоугольник Auto не крутит; модификатор — фигура остаётся как есть, причина в сообщении',await p.evaluate(()=>{
  cancelShapeEdit();openShapeNew('rectangle');const r=sDraft;
  r.source={kind:'dxf',fileName:'r.dxf',fileSize:1,uploadedAt:'2026-12-17T12:00:00.000Z',note:'',preview:{units:'in',points:[[0,0],[48,0],[48,30],[0,30]],width16:768,height16:480}};sDraft=normalizeShapeDef(r);
  const rr=shapeLaySet(sDraft,'auto',0),rect=rr.ok&&!rr.changed&&sDraft.source.preview.points[1][0]===48;
  const d=leMk();d.features=[{type:'cutout',id:'f1'}];const P=d.source.preview.points.map(q=>q.slice()),x=shapeLaySet(d,'auto',0);
  return {rect,refused:!x.ok&&/can’t turn/.test(x.msg),same:leDiff(d.source.preview.points,P)===0,noLay:!d.source.lay};
 }),{rect:true,refused:true,same:true,noLay:true});

 eq('Hole в 2D sketch: отверстие вне стекла не ставится; ложится на кромку, отверстия на месте, на листе только Ø, размеры чертежа на углах повёрнутого стекла; повторный Save — то же',await p.evaluate(()=>{
  const said=[];window.alert=m=>said.push(m);cancelShapeEdit();tab='configurators';openShapeNew('rectangle');
  const SK=ShapeSketch,S=SK.empty(),A=leA.map(q=>[q[0]+5,q[1]+3]),ids=A.map(q=>SK.addPt(S,q[0],q[1]).id);ids.forEach((id,i)=>SK.addSide(S,id,ids[(i+1)%4]));
  S.H=[{id:'h90',x:15,y:15,d:.5},{id:'h91',x:20,y:20,d:.5},{id:'h92',x:100,y:100,d:.5}];
  shapeSketchSave(SK.clone(S));const L=sDraft.source.lay,H=sDraft.manufacturingItems.filter(o=>o.type==='hole');
  const at=H.map(o=>shapeLayUnmap(L,[o.x,o.y]).map(v=>Math.round(v*256)/256).join(',')).sort();
  const dimsHidden=H.every(o=>shapeDimHidden(sDraft,o.id,'h')&&shapeDimHidden(sDraft,o.id,'v'));
  const P=sDraft.source.preview.points,N=shapeProdDxfDrawExtra().lite.notes,notes=N.length>0&&N.every(n=>[n.p,n.q].every(z=>P.some(q=>Math.hypot(q[0]-z[0],q[1]-z[1])<1/256)));
  shapeSketchSave(SK.clone(S));const H2=sDraft.manufacturingItems.filter(o=>o.type==='hole').map(o=>o.id+' '+o.x+' '+o.y).sort(),H1=H.map(o=>o.id+' '+o.x+' '+o.y).sort();
  return {outside:said.some(m=>/1 hole is outside/.test(m)),mode:L.mode,size:sDraft.w+' × '+sDraft.h,at,file:H.every(o=>o.fromFile&&/^mi-sk-/.test(o.id)),dimsHidden,notes,again:H2.join()===H1.join()};
 }),{outside:true,mode:'auto',size:'45 9/16 × 13 7/16',at:['10,12','15,17'],file:true,dimsHidden:true,notes:true,again:true});

 eq('Auto не зависит от того, с какой точки и под каким углом нарисовано: две равные кромки — меньший поворот, стекло и отверстие там же',await p.evaluate(()=>{
  const turnBy=(A,g)=>{const t=g*Math.PI/180,c=Math.cos(t),s=Math.sin(t);return A.map(q=>[q[0]*c-q[1]*s,q[0]*s+q[1]*c]);},hole=[14,16],out=[];
  const one=(A,g)=>{const B=turnBy(A,g),h=turnBy([hole],g)[0],mx=Math.min(...B.map(q=>q[0])),my=Math.min(...B.map(q=>q[1])),P=B.map(q=>[q[0]-mx,q[1]-my]);
   cancelShapeEdit();tab='configurators';openShapeNew('rectangle');const d=sDraft,w=Math.max(...P.map(q=>q[0])),ht=Math.max(...P.map(q=>q[1]));
   d.source={kind:'dxf',fileName:'rail.dxf',fileSize:1000,uploadedAt:'2026-12-17T12:00:00.000Z',note:'',preview:{units:'in',points:P,width16:Math.round(w*16),height16:Math.round(ht*16)}};
   d.manufacturingItems=[{id:'mi-a',type:'hole',x:+(h[0]-mx).toFixed(6),y:+(h[1]-my).toFixed(6),diameter:'1/2',fromFile:true}];sDraft=normalizeShapeDef(d);
   shapeLaySet(sDraft,'auto',0);const L=sDraft.source.lay,H=sDraft.manufacturingItems[0],Q=sDraft.source.preview.points.map(q=>q.map(v=>Math.round(v*16)/16).join(',')).sort().join(' ');
   return {mode:L.mode,turn:Math.round((Math.atan2(L.s,L.c)*180/Math.PI+g)*10)/10,at:[H.x,H.y].map(v=>Math.round(v*16)/16).join(','),Q};};
  [0,1,2,3].forEach(k=>out.push(one(leA.slice(k).concat(leA.slice(0,k)),0)));out.push(one(leA.slice().reverse(),0));[15,-15,30,-30,45,-45].forEach(g=>out.push(one(leA,g)));
  return {modes:[...new Set(out.map(o=>o.mode))].join(),turns:[...new Set(out.map(o=>o.turn))].join(),at:[...new Set(out.map(o=>o.at))].length,outline:[...new Set(out.map(o=>o.Q))].length};
 }),{modes:'auto',turns:'-28.6',at:1,outline:1});

 eq('Hole в 2D sketch: Select берёт отверстие (Ø, Remove hole), Delete под мышью убирает; новое вне стекла не ставится, старое вне стекла красное; удалили все линии — отверстий нет',await (async()=>{
  const run=(f,a)=>p.evaluate(f,a),H=()=>run(()=>shapeSketchWin.app.sketch().H.map(h=>h.id).join()),tap=async(x,y)=>{const q=await run(([x,y])=>{const v=shapeSketchWin.app.view();return [v.x+x*v.s,v.y-y*v.s];},[x,y]);await p.mouse.click(b.x+q[0],b.y+q[1],{delay:60});await p.waitForTimeout(80);return q;},tool=async t=>{await p.click(`.sk [data-sk="tb"] [data-t="${t}"]`);await p.waitForTimeout(60);};
  await run(()=>{cancelShapeEdit();tab='configurators';openShapeNew('smart');sDraft.w='48';sDraft.h='60';sDraft.thickness='10';render();shapeSketchOpen();
   const SK=ShapeSketch,S=SK.empty(),ids=[[0,0],[40,0],[40,30],[0,30]].map(q=>SK.addPt(S,q[0],q[1]).id);ids.forEach((id,i)=>SK.addSide(S,id,ids[(i+1)%4]));
   S.H=[{id:'h1',x:10,y:10,d:.5},{id:'h2',x:46,y:10,d:.5}];shapeSketchWin.app.set(S);});
  const b=await (await p.$("[data-sk='cv']")).boundingBox(),r={};
  r.red=await run(()=>[...document.querySelectorAll('.sk [data-sk="svg"] circle[fill="var(--surface)"]')].filter(c=>c.getAttribute('stroke')==='var(--bad)').length);
  await tool('sel');await tap(46,10);r.pop=await run(()=>!!document.querySelector('.sk .pop [data-sk="q-hd"]')&&!!document.querySelector('.sk .pop [data-a="del"]'));
  await p.click('.sk .pop [data-a="del"]');await p.waitForTimeout(60);r.removed=await H();
  const q=await run(()=>{const v=shapeSketchWin.app.view();return [v.x+10*v.s,v.y-10*v.s];});await p.mouse.move(b.x+q[0],b.y+q[1]);await p.waitForTimeout(60);await p.keyboard.press('Delete');await p.waitForTimeout(60);r.deleted=await H();
  await tool('hole');await tap(46,10);r.outside=[await H(),await run(()=>(document.querySelector('[data-sk="toast"]')||{}).textContent||'')];
  await tap(20,15);r.inside=await run(()=>shapeSketchWin.app.sketch().H.map(h=>h.x+','+h.y).join());await p.keyboard.press('Escape');
  await tool('sel');await p.mouse.move(b.x+5,b.y+5);await p.mouse.down();await p.mouse.move(b.x+b.width-5,b.y+b.height-5,{steps:6});await p.mouse.up();await p.waitForTimeout(60);
  await p.keyboard.press('Delete');await p.waitForTimeout(80);r.cleared=await run(()=>{const s=shapeSketchWin.app.sketch();return s.E.length+' '+(s.H||[]).length;});
  await run(()=>shapeSketchClose());return r;
 })(),{red:1,pop:true,removed:'h1',deleted:'',outside:['','Put the hole inside the glass'],inside:'20,15',cleared:'0 0'});
 eq('Orientation в стиле экрана: подпись сверху, выбранный режим залит; у 2D sketch в строке источника одна надпись',await p.evaluate(()=>{
  cancelShapeEdit();tab='configurators';openShapeNew('rectangle');const SK=ShapeSketch,S=SK.empty(),ids=[[0,0],[54,0],[62.3125,24.75],[8.3125,24.75]].map(q=>SK.addPt(S,q[0],q[1]).id);ids.forEach((id,i)=>SK.addSide(S,id,ids[(i+1)%4]));
  window.alert=()=>{};shapeSketchSave(SK.clone(S));render();
  const row=document.querySelector('.shape-lay-row'),on=[...row.querySelectorAll('button')].filter(b=>b.classList.contains('on')).map(b=>b.textContent),bg=b=>getComputedStyle(b).backgroundColor,bs=[...row.querySelectorAll('button')];
  const src=document.querySelector('.shape-prod-source-line');
  return {label:row.querySelector('label').textContent,on,mode:sDraft.source.lay.mode,filled:bg(bs.find(b=>b.classList.contains('on')))!==bg(bs.find(b=>!b.classList.contains('on'))),src:[...src.querySelectorAll('span,b')].map(e=>e.textContent).filter(Boolean).join('|')};
 }),{label:'Orientation',on:['Auto · smallest'],mode:'auto',filled:true,src:'2D sketch'});

 /* Владелец 18.12.2026: «всего лишь нужно было от верхней точки внешнего до верхней точки внешнего, а не экстендить вверх»; «базово
    пусть стоит от вершины до вершины, а если нужно прямоугольник, то прямоугольник». Фигура — его Z 48 1/2 × 34 7/16 с R 4. */
 await p.evaluate(()=>{
  window.ncZ=[[0,0],[9.4375,0],[31.375,16.1875],[48.5,16.1875],[48.5,21.375],[48.5,34.4375],[28,34.4375],[0,14.3125]];window.ncL=[[0,0],[37,0],[37,41],[22,41],[22,71],[0,71]];
  window.ncMk=(A,r)=>{window.alert=()=>{};cancelShapeEdit();tab='configurators';openShapeNew('rectangle');sDraft.thickness='6';const SK=ShapeSketch,S=SK.empty(),ids=A.map(q=>SK.addPt(S,q[0],q[1]).id);ids.forEach((id,i)=>SK.addSide(S,id,ids[(i+1)%ids.length]));S.V={};if(r)S.V[ids[r[0]]]={r:r[1]};shapeSketchSave(S);render();};
  window.ncAt=()=>{const r=shapeIsDxfSource(sDraft)?ShapeModule.dxfProductionResult(sDraft):ShapeModule.compute(sDraft),c=r.cutting,f=c.footprint,q=v=>dimIn16(v).replace('″','');return q(c.width)+' × '+q(c.height)+' / '+q(f.width)+' × '+q(f.height);};
 });

 eq('рез выреза в углу: новый 2D sketch — от вершины до вершины, Smart, Custom и пресеты — Rectangle; Auto кладёт на X и сторону реза; стекло внутри реза; сохранённая раньше фигура режется как прежде',await p.evaluate(()=>{
  const r={},inside=()=>{const c=ShapeModule.dxfProductionResult(sDraft).cutting;return c.finishedPoints.every(q=>fabPointInPoly(q,c.points)||fabPointPolyDistance(q,c.points)<1e-5)&&!c.points.some((_,i)=>shapeConcaveVertex(c.points,i,fabSignedArea(c.points)>=0?1:-1));};
  ncMk(ncZ,[7,4]);r.auto=[sDraft.notchCut,sDraft.source.lay.mode,ncAt(),inside()];
  const e=shapeLayEdges(shapeLayFrom(sDraft),sDraft.source.preview.segments).sort((a,b)=>Math.abs(a.len-32.445)-Math.abs(b.len-32.445))[0];shapeLaySet(sDraft,'edge',e.i);r.edge=[ncAt(),inside()];
  /* как сохраняли до 18.12: поля нет — прежний рез, и после нормализации тоже; отпечаток меняется вместе с выбором */
  const fp=shapeFingerprint(sDraft),old=JSON.parse(JSON.stringify(sDraft));delete old.notchCut;sDraft=normalizeShapeDef(old);r.old=[sDraft.notchCut===undefined,ncAt(),inside(),shapeFingerprint(sDraft)!==fp];
  shapeLaySet(sDraft,'auto',0);r.oldAuto=ncAt();
  ncMk(ncL);r.L=[ncAt(),inside()];shapeNotchCutSet('');r.Lrect=[ncAt(),normalizeShapeDef(sDraft).notchCut===undefined];
  /* Smart и пресеты — прямоугольник; сменили 2D sketch на форму из списка — тоже; новый контур из DXF — от вершины до вершины */
  const was=window.confirm;window.confirm=()=>true;setShapeType('smart');r.type=sDraft.notchCut===undefined;window.confirm=was;r.fresh=['smart','notch-left','custom','rectangle'].every(t=>newShapeDef(t).notchCut===undefined);
  return r;
 }),{auto:['chord','auto','58 × 24 11/16 / 60 × 25 11/16',true],edge:['59 1/2 × 26 13/16 / 61 1/2 × 28 13/16',true],old:[true,'59 1/2 × 39 15/16 / 61 1/2 × 41 15/16',true,true],oldAuto:'48 1/2 × 34 7/16 / 49 1/2 × 34 7/16',
  L:['37 × 71 / 38 × 71',true],Lrect:['37 × 71 / 37 × 71',true],type:true,fresh:true});

 eq('тот же рез в строке заказа: размер реза и площадь к оплате — по выбору у фигуры; готовый контур не меняется',await p.evaluate(()=>{
  const r={},fin=[];['chord',''].forEach(v=>{ncMk(ncZ,[7,4]);const e=shapeLayEdges(shapeLayFrom(sDraft),sDraft.source.preview.segments).sort((a,b)=>Math.abs(a.len-32.445)-Math.abs(b.len-32.445))[0];shapeLaySet(sDraft,'edge',e.i);if(!v)delete sDraft.notchCut;
   const d=normalizeShapeDef(sDraft),pr=ShapeModule.dxfProductionResult(d),c=pr.cutting,line={id:'L1',width16:Math.round(pr.width*16),height16:Math.round(pr.height*16),qty:1};
   const G=ShapeModule.dxfEdges(d).map(g=>({id:g.id,ops:[]})),plan=salesEffectiveLiteContour(line,d,G,6,null,{thicknessMm:6});
   r[v||'rect']=[[plan.cutW,plan.cutH,plan.footprint.width*plan.footprint.height/144].map(x=>+x.toFixed(2)).join(' '),Math.abs(plan.cutH-c.height)<1e-6&&plan.cuttingPoints.length===c.points.length];fin.push(pr.points?JSON.stringify(pr.points):JSON.stringify(c.finishedPoints));});
  r.fin=fin[0]===fin[1];return r;
 }),{chord:['59.48 26.78 12.31',true],rect:['59.48 39.93 17.91',true],fin:true});

 eq('рез выреза: два значка справа в полосе размеров под чертежом — у 2D sketch и Smart, только у фигуры с вырезом в углу и на Cutting Shape; клик меняет рез и Auto',await (async()=>{
  const r={},sw=()=>p.evaluate(()=>[...document.querySelectorAll('.shape-notch-cut button')].map(b=>b.title+b.textContent.trim()+(b.classList.contains('on')?'*':'')).join(' | ')),spot=()=>p.evaluate(()=>{const s=document.querySelector('.smart-kpis'),q=s.querySelector(':scope>div:last-child .shape-notch-cut').getBoundingClientRect(),b=s.getBoundingClientRect();return [Math.round(q.right),Math.round(q.top-b.top)].join();});
  await p.evaluate(()=>{ncMk(ncZ,[7,4]);setShapeView('cutting');});r.z=await sw();const at=await spot();await p.evaluate(()=>setShapeView('production'));r.production=await sw();await p.evaluate(()=>setShapeView('cutting'));
  await p.click('.shape-notch-cut button:nth-child(2)');r.rect=[await sw(),await p.evaluate(()=>ncAt()),await p.evaluate(()=>/39 15\/16|34 7\/16/.test(document.querySelector('.shape-prod-machine-kpi').textContent))];
  await p.click('.shape-notch-cut button:nth-child(1)');r.back=[await sw(),await p.evaluate(()=>ncAt())];
  await p.evaluate(()=>{ncMk([[0,0],[40,0],[50,30],[0,30]]);setShapeView('cutting');});r.none=await sw();
  await p.evaluate(()=>{cancelShapeEdit();openShapeNew('smart');sDraft.w='37';sDraft.h='71';sDraft.thickness='6';setShapeCorner('tr','single');setShapeC('41');setShapeExtra('E','30');setShapeExtra('F','15');render();setShapeView('cutting');});
  r.smart=[await sw(),await p.evaluate(()=>ncAt()),await spot()===at];await p.click('.shape-notch-cut button:nth-child(1)');r.smartP2p=await p.evaluate(()=>ncAt());
  await p.evaluate(()=>cancelShapeEdit());return r;
 })(),{z:'Point to point* | Rectangle',production:'',rect:['Point to point | Rectangle*','48 1/2 × 34 7/16 / 49 1/2 × 34 7/16',true],back:['Point to point* | Rectangle','58 × 24 11/16 / 60 × 25 11/16'],none:'',
  smart:['Point to point | Rectangle*','37 × 71 / 37 × 71',true],smartP2p:'37 × 71 / 38 × 71'});

 /* Владелец, 18.12.2026: «если я положил фигуру вниз, значит у неё там 0, зачем бордер внизу?» */
 eq('бордер: где фигура лежит прямой кромкой — 0, если косому краю его даёт другая сторона угла; у дуги, вершины, пологого края (подъём меньше бордера) и введённого руками остаётся',await p.evaluate(()=>{
  const pad=(P,o={},types={})=>{const f=shapeBorderFootprint(P,shapeSafetyBorderPlan(Object.assign({thickness:'6'},o),P,P.map((_,i)=>'e'+i),types)),q=f.pad;return 'L'+q.left+' R'+q.right+' T'+q.top+' B'+q.bottom;};
  const slope=y=>[[0,0],[20,0],[40,y],[44,30],[0,30]];
  return {rail:pad([[0,0],[54.625,0],[62.3125,23.0625],[54.9375,24.75],[8.3125,24.75]]),steep:pad(slope(3)),low:pad(slope(.25)),mm10:pad(slope(1.25),{thickness:'10'}),
   typed:pad(slope(3),{safetyBorderEdges:{e1:'1'}}),flat:pad(slope(3),{safetyBorderEdges:{e0:'2'}}),arc:pad(slope(3),{},{e1:'arc'}),
   rake:pad([[0,0],[40,0],[40,60],[0,54]]),triangle:pad([[0,0],[40,0],[15,30]]),trapezoid:pad([[0,0],[40,0],[34,30],[6,30]]),L:pad([[0,0],[24,0],[24,20],[14,36],[0,36]]),clockwise:pad(slope(3).reverse())};
 }),{rail:'L1 R1 T0 B0',steep:'L0 R1 T0 B0',low:'L0 R1 T0 B1',mm10:'L0 R1.5 T0 B1.5',typed:'L0 R1 T0 B1',flat:'L0 R1 T0 B2',arc:'L0 R1 T0 B1',
  rake:'L0 R0 T1 B0',triangle:'L1 R1 T1 B0',trapezoid:'L1 R1 T0 B0',L:'L0 R1 T0 B0',clockwise:'L0 R1 T0 B0'});

 /* Его же фигура: «добавил отверстия, и теперь автомат ложит её иначе, хотя фигура не изменилась» — примерка с отверстиями вне стекла не считала рез. */
 eq('Auto с отверстиями кладёт фигуру так же, как без них, — на кромку с меньшим резом; выигрыша 2 % достаточно, а уклон 1/8″ на 50″ не крутится',await p.evaluate(()=>{
  const A=[[0,0],[12.3125,0],[40.125,7.9375],[40.125,15.5],[45.375,15.5],[45.375,23.6875],[53.0625,23.6875],[53.0625,42.75],[38.875,42.75],[0,29.375]],r={};
  [['plain',[]],['holes',[[2,22],[43.0625,35.5]]]].forEach(([k,H])=>['chord',''].forEach(v=>{
   cancelShapeEdit();tab='configurators';openShapeNew('rectangle');sDraft.thickness='6';const SK=ShapeSketch,S=SK.empty(),ids=A.map(q=>SK.addPt(S,q[0],q[1]).id);ids.forEach((id,i)=>SK.addSide(S,id,ids[(i+1)%ids.length]));
   S.H=H.map((h,i)=>({id:'h'+(i+90),x:h[0],y:h[1],d:1,dims:[]}));shapeSketchSave(S);if(!v)delete sDraft.notchCut;shapeLaySet(sDraft,'auto',0);r[k+(v||'rect')]=ncAt();}));
  const e=shapeLayEdges(shapeLayFrom(sDraft),sDraft.source.preview.segments)[0];shapeLaySet(sDraft,'edge',e.i);r.longest=ncAt();
  ncMk([[0,0],[50,.125],[49.375,15.5],[28.5,24.625],[0,15]]);r.slope=[shapeLayOf(sDraft).s,ncAt()];cancelShapeEdit();return r;
 }),{plainchord:'62 3/4 × 33 13/16 / 64 3/4 × 34 13/16',plainrect:'62 3/4 × 33 13/16 / 64 3/4 × 34 13/16',holeschord:'62 3/4 × 33 13/16 / 64 3/4 × 34 13/16',holesrect:'62 3/4 × 33 13/16 / 64 3/4 × 34 13/16',longest:'64 1/16 × 34 1/16 / 66 1/16 × 35 1/16',slope:[0,'50 × 24 5/8 / 51 × 26 5/8']});

 eq('вид реза при Auto: поворот разбил бы ряд отверстий или сбросил выбранный отсчёт — сначала вопрос, «нет» — рез сменился, фигура и отверстия на месте; терять нечего — без вопроса; повернуть нельзя — причина в сообщении',await p.evaluate(()=>{
  const r={},ask=window.confirm,hole=o=>shapeNormalizeManufacturingItem(Object.assign({id:'mi-n',type:'hole',diameter:'1/2',exact:true},o));
  const go=(yes,items,extra)=>{ncMk(ncZ,[7,4]);const L=sDraft.source.lay,at=q=>{const c=shapeLayMap(L,q);return {x:c[0],y:c[1]};};sDraft.manufacturingItems=items(at).map(hole);if(extra)extra();
   let q=[],said=[];window.confirm=m=>{q.push(m);return yes;};window.alert=m=>said.push(m);const s0=L.s,c0=sDraft.manufacturingItems.map(o=>[o.x,o.y,o.hRef,o.count].join()).join(';');shapeNotchCutSet('');const L2=sDraft.source.lay;
   const out=[q.length,sDraft.notchCut===undefined,Math.abs(L2.s-s0)>1e-9?'turned':'stays',sDraft.manufacturingItems.filter(o=>o.type==='hole').map(shapeHoleCount).join(),sDraft.manufacturingItems.map(o=>[o.x,o.y,o.hRef,o.count].join()).join(';')===c0,said.length];go.q=q[0]||go.q;go.said=said[0]||go.said;return out;};
  const row=at=>[Object.assign({count:3,row:true,spacing:2,axis:'horizontal'},at([12,6]))],near=at=>{const c=at([12,6]),n=shapeLayNearEdges(sDraft.source.preview.points,sDraft.source.preview.segments,[c.x,c.y]);return [Object.assign({hRef:'e'+n.h,vRef:'e'+n.v},c)];};
  r.rowNo=go(false,row);r.rowYes=go(true,row);r.picked=go(false,at=>[Object.assign({hRef:'c5',vRef:'bottom'},at([12,6]))]);r.center=go(false,at=>[Object.assign({hRef:'center'},at([12,6]))]);
  r.near=go(false,near);r.none=go(false,()=>[]);r.refuse=go(false,()=>[],()=>{sDraft.features=[{type:'cutout',id:'f1',x:'10',y:'5',width:'2',height:'2'}];});
  r.ask=go.q;r.said=go.said;window.confirm=ask;window.alert=()=>{};cancelShapeEdit();return r;
 }),{rowNo:[1,true,'stays','3',true,0],rowYes:[1,true,'turned','1,1,1',false,0],picked:[1,true,'stays','1',true,0],center:[1,true,'stays','1',true,0],near:[0,true,'turned','1',false,0],none:[0,true,'turned','',true,0],refuse:[0,true,'stays','',true,1],
  ask:'Turn the shape for the smaller cut? Hole rows become single holes, and sizes go from the nearest edges.',
  said:'This shape has geometry modifiers. They can’t turn with the glass exactly yet, so the shape stays as it is. Lay the shape on an edge before adding them.'});
};
