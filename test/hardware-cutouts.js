/* Библиотека вырезов фурнитуры (09.12.2026, владелец: «как в Smart glass»): модели CRL по листам — вид выреза и числа как
   на листе, производитель, ссылка; + Hinge открывает библиотеку, клик по модели и по кромке ставит метку с вырезом снимком;
   правка в Template — только этот заказ; ⧉ — новая модель, старое имя нельзя; вырез на чертеже, рез (Cutting Shape) тот же;
   Master Data показывает вырез. PR C: ✎ Edit модели прямо из библиотеки, Print template — лист шаблона по кнопке,
   Finished DXF — без вырезов или с ними, свой вырез из 2D sketch, выноска Ø отверстия прямая. Аудит 10.12: вырез всегда в
   стекло (вогнутая кромка, окно, дуга), вычитание без сбоев, оболочка на стол, снимок числа модели, фокус Template. Нажатие —
   как у человека, 90 мс. */
module.exports=async function({page,eq}){
 console.log('hardware cutouts');const t=await page(undefined,{width:1920,height:990}),p=t.p;
 const press=async(x,y)=>{await p.mouse.move(x,y,{steps:3});await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(200);};
 /* Левая панель держит прокрутку между перерисовками (11.12.2026) — до кнопки сначала докручиваем, как человек. */
 const at=async sel=>{const l=p.locator(sel).first();await l.scrollIntoViewIfNeeded();const b=await l.boundingBox();return [b.x+b.width/2,b.y+b.height/2];};
 eq('заводские шаблоны CRL: 28 петель и PH20 с вырезами, числа как на листах; ссылка CRL; вид · вариант — отдельные модели',await p.evaluate(()=>{
  const m=id=>hardwareModelById(id)||{},c=id=>JSON.stringify(m(id).cutout);
  return {withCut:DB.hardwareModel.filter(x=>x.cutout).length,gen037:c('hw-hinge-gen037'),tight:m('hw-hinge-gen074-t').name,vieRect:c('hw-hinge-vie037-r'),fixed:c('hw-hinge-vie092-f'),
   ph20:m('hw-patch-ph20').cutout&&m('hw-patch-ph20').cutout.type,maker:m('hw-hinge-gen037').maker,link:/^https:\/\/www\.crlaurence\.com\/.+\/p\/GEN037CH$/.test(m('hw-hinge-gen037').link),oldNameOnly:!m('hw-hinge-vienna-180').cutout};
 }),{withCut:29,gen037:'{"type":"notch","corners":"holes","depth":1.75,"length":2.5,"hole":0.625,"toCentre":1.5,"centres":2.25}',tight:'GEN074 · Tight',
   vieRect:'{"type":"notch","corners":"radius","depth":1.8125,"length":3,"r":0.25}',fixed:'{"type":"holes","count":2,"hole":0.625,"toCentre":1.4375,"centres":2.0625}',ph20:'patch',maker:'CRL',link:true,oldNameOnly:true});
 await p.evaluate(()=>{tab='configurators';openShapeNew('rectangle');sDraft.w='50';sDraft.h='60';sDraft.manufacturingItems=[];sDraft=normalizeShapeDef(sDraft);sView='production';render();});
 await press(...(await at('text=Fabrication')));
 eq('мышью: + Hinge — библиотека (поиск, производитель, + New, ✎ Edit, ⧉ Copy, × одной высоты); gen037 — одна плитка; выбрал — ⧉ Copy копирует её; клик по кромке — метка GEN037 с вырезом на чертеже',await (async()=>{
  await press(...(await at('.shape-mi-toolbar button:has-text("+ Hinge")')));
  const heights=await p.evaluate(()=>[...new Set([...document.querySelectorAll('.shape-hw-head > *')].map(e=>Math.round(e.getBoundingClientRect().height)))]);
  /* ⧉ Copy в шапке — только для выбранной модели: без выбора выключена, у плиток своей кнопки нет. */
  const copyOff=await p.evaluate(()=>[document.querySelector('.shape-hw-head .shape-hw-copy').disabled,document.querySelectorAll('.shape-hw-tile .shape-hw-copy').length]);
  await p.locator('.shape-hw-head input').fill('gen037');await p.waitForTimeout(150);const found=await p.locator('.shape-hw-tile').count();
  await press(...(await at('.shape-hw-tile[data-hw-model="hw-hinge-gen037"]')));
  const copyOn=await p.evaluate(()=>[!document.querySelector('.shape-hw-head .shape-hw-copy').disabled,!!document.querySelector('.shape-hw-tile.sel[data-hw-model="hw-hinge-gen037"]')]);
  await press(...(await at('.shape-hw-head .shape-hw-copy')));const copyWin=await p.evaluate(()=>!!sHwModal&&sHwModal.mode==='copy'&&sHwModal.id==='hw-hinge-gen037');
  /* Окно появляется с анимацией — нажимаем, когда встало, как человек. */
  await p.waitForTimeout(300);await press(...(await at('.shape-hw-modal-foot button:has-text("Cancel")')));
  const pt=await p.evaluate(()=>{const T=shapeDrawnPreviewTransform(shapeDraftResult()),s=document.querySelector('#shapeLivePreview svg'),q=shapeAt(T,[T.b.minX,T.b.maxY-14]),pp=s.createSVGPoint();pp.x=q[0];pp.y=q[1];const w=pp.matrixTransform(s.getScreenCTM());return [w.x,w.y];});
  await press(pt[0],pt[1]);
  return p.evaluate(([heights,found,copyOff,copyOn,copyWin])=>{const it=sDraft.manufacturingItems[0];return {heights,found,item:it&&[it.edge,it.modelId,it.model,it.cut&&it.cut.type],onDrawing:document.querySelectorAll('#shapeLivePreview .shape-hw-cut').length,libClosed:!document.querySelector('.shape-hw-lib'),copy:[copyOff,copyOn,copyWin]};},[heights,found,copyOff,copyOn,copyWin]);
 })(),{heights:[34],found:1,item:['left','hw-hinge-gen037','GEN037','notch'],onDrawing:1,libClosed:true,copy:[[true,0],[true,true],true]});
 eq('Template: правка глубины — только этот заказ (жёлтое, в библиотеке 1 3/4), поле под курсором подсвечено на картинке; ↺ возвращает; рез не меняется',await (async()=>{
  await p.evaluate(()=>{sManufacturingSelected=sDraft.manufacturingItems[0].id;render();});await p.waitForTimeout(200);
  const cut0=await p.evaluate(()=>JSON.stringify(shapeDraftResult().points));
  await press(...(await at('.shape-hw-tpl input[data-hw-field="depth"]')));
  const lit=await p.evaluate(()=>!!document.querySelector('.shape-hw-tpl .shape-hw-pic text[fill="#0e9384"]'));
  const dep=p.locator('.shape-hw-tpl input[data-hw-field="depth"]');await dep.fill('1 7/8');await dep.press('Enter');await p.waitForTimeout(250);
  const after=await p.evaluate(()=>[sDraft.manufacturingItems[0].cut.depth,hardwareModelById('hw-hinge-gen037').cutout.depth,document.querySelectorAll('.shape-hw-fields label.chg').length]);
  const cutSame=await p.evaluate(c=>JSON.stringify(shapeDraftResult().points)===c,cut0);
  await press(...(await at('.shape-hw-acts button[title="Back to library"]')));
  return {lit,after,cutSame,back:await p.evaluate(()=>sDraft.manufacturingItems[0].cut.depth)};
 })(),{lit:true,after:[1.875,1.75,1],cutSame:true,back:1.75});
 eq('⧉ Save as new: имя GEN037 занято — Add выключена; новое имя — модель в библиотеке, метка на ней',await (async()=>{
  await press(...(await at('.shape-hw-acts button:has-text("Save as new")')));
  await p.locator('#shapeHwModalName').fill('GEN037');await p.waitForTimeout(120);const dup=await p.evaluate(()=>document.getElementById('shapeHwModalAdd').disabled);
  await p.locator('#shapeHwModalName').fill('GEN037 shop');await p.waitForTimeout(120);await press(...(await at('#shapeHwModalAdd')));
  return p.evaluate(dup=>{const m=hardwareModelByName('GEN037 shop','hinge');return {dup,added:!!m&&m.cutout.type,item:!!m&&sDraft.manufacturingItems[0].modelId===m.id};},dup);
 })(),{dup:true,added:'notch',item:true});
 eq('✎ Edit в библиотеке: без выбора серая; выбрал модель — то же окно, чужое имя нельзя; Save меняет модель, метка на стекле держит свою копию',await (async()=>{
  await press(...(await at('.shape-mi-toolbar button:has-text("+ Hinge")')));
  const editOff=await p.evaluate(()=>[...document.querySelectorAll('.shape-hw-head button')].find(b=>b.textContent==='✎ Edit').disabled);
  await p.locator('.shape-hw-head input').fill('shop');await p.waitForTimeout(150);
  await press(...(await at('.shape-hw-tile:has-text("GEN037 shop")')));
  await press(...(await at('.shape-hw-head button:has-text("✎ Edit")')));await p.waitForTimeout(300);
  const title=await p.evaluate(()=>document.querySelector('.shape-hw-modal h3').textContent);
  await p.locator('#shapeHwModalName').fill('GEN037');await p.waitForTimeout(120);const dup=await p.evaluate(()=>document.getElementById('shapeHwModalAdd').disabled);
  await p.locator('#shapeHwModalName').fill('GEN037 shop');await p.locator('.shape-hw-modal input[data-hw-field="depth"]').fill('2');await p.waitForTimeout(120);
  await press(...(await at('#shapeHwModalAdd')));
  return p.evaluate(([editOff,title,dup])=>{const m=hardwareModelByName('GEN037 shop','hinge');return {editOff,title,dup,lib:m.cutout.depth,item:sDraft.manufacturingItems[0].cut.depth,closed:!sHwModal};},[editOff,title,dup]);
 })(),{editOff:true,title:'Edit · GEN037 shop',dup:true,lib:2,item:1.75,closed:true});
 eq('Print template — по кнопке, когда нужен: лист — вид · модель и где стоит в шапке, без QR (владелец 10.12), вырез во весь лист',await (async()=>{
  await p.evaluate(()=>{shapeHwLibClose();sManufacturingSelected=sDraft.manufacturingItems[0].id;render();window.print=()=>{};});await p.waitForTimeout(200);
  const before=await p.evaluate(()=>!!document.querySelector('#printSheetHost .print-hw-sheet'));
  await press(...(await at('.shape-hw-acts button:has-text("Print template")')));
  const r=await p.evaluate(()=>{const h=document.querySelector('#printSheetHost .print-hw-sheet');if(!h)return null;const qr=h.querySelector('svg.print-hw-qr'),pic=h.querySelector('.print-hw-pic svg');
   return {head:h.querySelector('.print-hw-head b').textContent,where:/Left · 46 1\/16″? from the bottom corner to the center/.test(h.querySelector('.print-hw-head span').textContent),qr:!!qr||!!h.querySelector('svg:not(.shape-hw-picture)'),pic:+pic.getAttribute('width'),dims:pic.querySelectorAll('text').length>=5};});
  await p.evaluate(()=>printSheetCleanup());return {before,...r};
 })(),{before:false,head:'HINGE · GEN037 shop',where:true,qr:false,pic:720,dims:true});
 eq('Finished DXF: есть вырез — окно No cutouts / With cutouts; без вырезов — прежний файл; с вырезами — контур без паза (площадь меньше), ноль тот же; Cutting Shape тот же',await (async()=>{
  await p.evaluate(()=>{window.__dl=[];shapeDownload=(t,m,n)=>window.__dl.push([n,t]);});
  const cut0=await p.evaluate(()=>JSON.stringify(shapeDraftResult().cutting.points));
  await press(...(await at('.shape-artifacts button:has-text("Finished DXF")')));await p.waitForTimeout(300);
  const dlg=await p.evaluate(()=>[!!document.querySelector('.shape-hw-dxf'),document.querySelector('.shape-hw-dxf-opt.on b').textContent]);
  await press(...(await at('#shapeHwDxfGo')));await p.waitForTimeout(150);
  await press(...(await at('.shape-artifacts button:has-text("Finished DXF")')));await p.waitForTimeout(300);
  await press(...(await at('.shape-hw-dxf-opt:has-text("With cutouts")')));await press(...(await at('#shapeHwDxfGo')));await p.waitForTimeout(150);
  return p.evaluate(([dlg,cut0])=>{
   /* Контур слоя FINISHED_OUTER из прямых и дуг файла (с 10.12.2026 DXF пишет LINE и ARC): куски сцепляются концами, дуга — точками. */
   const poly=t=>{const L=t.split('\n'),E=[];let cur=null;
    for(let i=0;i+1<L.length;i+=2){if(L[i]==='0'){cur=['LINE','ARC'].includes(L[i+1])?{t:L[i+1],g:{}}:null;if(cur)E.push(cur);}else if(cur)cur.g[L[i]]=L[i]==='8'?L[i+1]:+L[i+1];}
    const segs=E.filter(e=>e.g[8]==='FINISHED_OUTER').map(e=>{if(e.t==='LINE')return [[e.g[10],e.g[20]],[e.g[11],e.g[21]]];const a=e.g[50],b=e.g[51]<a?e.g[51]+360:e.g[51],o=[];for(let k=0;k<=32;k++){const d=(a+(b-a)*k/32)*Math.PI/180;o.push([e.g[10]+e.g[40]*Math.cos(d),e.g[20]+e.g[40]*Math.sin(d)]);}return o;});
    const near=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1])<1e-6;let out=segs.shift()||[];
    while(segs.length){const z=out[out.length-1],k=segs.findIndex(g=>near(g[0],z)||near(g[g.length-1],z));if(k<0)break;let g=segs.splice(k,1)[0];if(!near(g[0],z))g=g.slice().reverse();out=out.concat(g.slice(1));}
    return out.slice(0,-1);};
   const area=P=>{let a=0;for(let i=0;i<P.length;i++){const p=P[i],q=P[(i+1)%P.length];a+=p[0]*q[1]-q[0]*p[1];}return Math.abs(a/2);};
   const [a,b]=window.__dl,pb=poly(b[1]);
   return {dlg,names:[a[0].replace(/^.*_R\d+/,''),b[0].replace(/^.*_R\d+/,'')],same:a[1]===ShapeModule.finishedDxf(shapeDraftResult()),area:Math.round(area(pb)*100)/100,minX:Math.min(...pb.map(q=>q[0])),cut:JSON.stringify(shapeDraftResult().cutting.points)===cut0};
  },[dlg,cut0]);
 })(),{dlg:[true,'No cutouts'],names:['_finished.dxf','_finished_cutouts.dxf'],same:true,area:2995.44,minX:0,cut:true});
 eq('Свой вырез: Cutout — Own drawing (2D) → ✎ Draw in 2D — тот же 2D sketch (окно модели спрятано); Save — контур в модели с чертежом; метка держит копию чертежа (по нему её размеры в карточке, 11.12.2026); в DXF с вырезами',await (async()=>{
  await p.evaluate(()=>{shapeHwLibOpen('clamp');});await p.waitForTimeout(150);
  await press(...(await at('.shape-hw-head button:has-text("+ New")')));await p.waitForTimeout(300);
  await p.locator('#shapeHwModalName').fill('China clamp');await p.locator('.shape-hw-modal select').selectOption('own');await p.waitForTimeout(150);
  const addOff=await p.evaluate(()=>document.getElementById('shapeHwModalAdd').disabled);
  await press(...(await at('.shape-hw-draw')));await p.waitForTimeout(200);
  const open=await p.evaluate(()=>[!!document.querySelector('.sk[role="dialog"]'),!document.querySelector('.shape-hw-modal')]);
  await p.evaluate(()=>{const s=ShapeSketch.empty(),q=[[0,0],[1,0],[1,2],[0,2]].map(c=>ShapeSketch.addPt(s,c[0],c[1]).id);[[0,1],[1,2],[2,3],[3,0]].forEach(e=>ShapeSketch.addSide(s,q[e[0]],q[e[1]]));shapeSketchWin.app.set(s);});
  await press(...(await at("[data-sk='save']")));await p.waitForTimeout(300);
  for(const [k,v] of [['hole','1/2'],['holeAlong','1'],['holeIn','1/2']])await p.locator(`.shape-hw-modal input[data-hw-field="${k}"]`).fill(v);
  await p.waitForTimeout(150);const pic=await p.evaluate(()=>!!document.querySelector('#shapeHwModalPic .shape-hw-cut'));
  await press(...(await at('#shapeHwModalAdd')));
  return p.evaluate(([addOff,open,pic])=>{
   const m=hardwareModelByName('China clamp','clamp'),it=shapeNormalizeManufacturingItem({id:'own1',type:'clamp',edge:'right',distance:30});shapeHwApplyModel(it,m);sDraft.manufacturingItems.push(it);
   const area=P=>{let a=0;for(let i=0;i<P.length;i++){const p=P[i],q=P[(i+1)%P.length];a+=p[0]*q[1]-q[0]*p[1];}return Math.abs(a/2);};
   /* Hole in 1/2 при глубине выреза 1 — отверстие внутри самого выреза: кругом в файл не идёт (аудит 10.12, Codex №18, Qwen К2). */
   const hw=shapeHwGlassCuts(shapeDraftResult().cutting.finishedPoints),inside={area:Math.round(area(hw.outer[0])*100)/100,holes:hw.holes.length};
   /* Hole in 1 1/2 — в стекле за вырезом: CIRCLE на HOLES. */
   it.cut.holeIn=1.5;const hw2=shapeHwGlassCuts(shapeDraftResult().cutting.finishedPoints),c=hw2.holes[0];
   return {addOff,open,pic,model:[m.cutout.type,m.cutout.pts.length,!!m.cutout.sketch,m.cutout.hole],item:[it.cut.type,!!it.cut.sketch],inside,inGlass:[hw2.holes.length,c&&Math.round(c.c[0]*100)/100,c&&c.r],sk:!shapeSketchWin};
  },[addOff,open,pic]);
 })(),{addOff:true,open:[true,true],pic:true,model:['own',4,true,.5],item:['own',true],inside:{area:2993.44,holes:0},inGlass:[1,48.5,.25],sk:true});
 eq('Выноска Ø отверстия: отвели подпись мышью — одна тонкая серая линия прямо от края отверстия (без отвода и ломаной)',await (async()=>{
  await p.evaluate(()=>{sHwLib=null;sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'h1',type:'hole',x:39.5,y:8.0625,diameter:'1/2'})];sManufacturingSelected='h1';render();});await p.waitForTimeout(200);
  const lb=await p.locator("#shapeLivePreview [data-layout-key='feat:h1:dia']").first().boundingBox(),sx=lb.x+lb.width/2,sy=lb.y+lb.height/2;
  await p.mouse.move(sx,sy,{steps:3});await p.mouse.down();await p.waitForTimeout(90);await p.mouse.move(sx-220,sy-60,{steps:12});await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(250);
  return p.evaluate(()=>{const g=document.querySelector('#shapeLivePreview .shape-mi-marker.hole'),c=g.querySelector('circle.shape-feature'),ls=[...g.querySelectorAll('line.shape-layout-leader,line.shape-mi-hole-leader')];
   const l=ls[0],d=Math.hypot(l.getAttribute('x1')-c.getAttribute('cx'),l.getAttribute('y1')-c.getAttribute('cy'));
   return {lines:ls.map(x=>x.getAttribute('class')),thin:getComputedStyle(l).strokeWidth,fromEdge:Math.abs(d-c.getAttribute('r'))<.2};});
 })(),{lines:['shape-layout-leader'],thin:'1.15px',fromEdge:true});
 eq('Аудит 10.12: Template — после числа фокус там, куда кликнули: Depth, потом Length мышью — оба числа вошли',await (async()=>{
  await p.evaluate(()=>{sHwLib=null;const it=shapeNormalizeManufacturingItem({id:'f1',type:'hinge',edge:'left',distance:30});shapeHwApplyModel(it,hardwareModelById('hw-hinge-gen037'));sDraft.manufacturingItems=[it];sManufacturingSelected='f1';render();});await p.waitForTimeout(200);
  await press(...(await at('.shape-hw-tpl input[data-hw-field="depth"]')));await p.keyboard.press('ControlOrMeta+A');await p.keyboard.type('2');
  await press(...(await at('.shape-hw-tpl input[data-hw-field="length"]')));await p.waitForTimeout(150);await p.keyboard.press('ControlOrMeta+A');await p.keyboard.type('3');await p.keyboard.press('Tab');await p.waitForTimeout(250);
  return p.evaluate(()=>{const c=sDraft.manufacturingItems[0].cut;return [c.depth,c.length,document.activeElement&&document.activeElement.getAttribute('data-hw-field')];});
 })(),[2,3,'hole']);
 eq('Аудит 10.12: ✎ Edit модели — поставленная метка не жёлтая, ↺ возвращает её числа; переименование не меняет подпись на чертеже',await p.evaluate(()=>{
  const row=hardwareModelById('hw-hinge-gen037'),it=shapeNormalizeManufacturingItem({id:'e1',type:'hinge',edge:'left',distance:30});shapeHwApplyModel(it,row);sDraft.manufacturingItems=[it];sManufacturingSelected='e1';
  const keep=JSON.parse(JSON.stringify(row));row.cutout=Object.assign({},row.cutout,{depth:2});row.short='ZZ9';render();
  const chg=document.querySelectorAll('.shape-hw-fields label.chg').length;shapeHwCutReset('e1');
  const back=sDraft.manufacturingItems[0].cut.depth,short=hardwareItemModelShort(sDraft.manufacturingItems[0]);Object.assign(row,keep);return {chg,back,short};
 }),{chg:0,back:1.75,short:'GEN037'});
 eq('Аудит 10.12: вырез всегда в стекло и DXF «With cutouts» верен — L-форма (внутренняя кромка), сторона окна, две метки в одном месте, паз вровень с углом',await p.evaluate(()=>{
  const area=P=>{let a=0;for(let i=0;i<P.length;i++){const p=P[i],q=P[(i+1)%P.length];a+=p[0]*q[1]-q[0]*p[1];}return a/2;},sq={type:'notch',corners:'square',depth:2,length:3};
  const mk=(o)=>{const it=shapeNormalizeManufacturingItem(Object.assign({id:'a'+Math.random().toString(36).slice(2,7),type:'clamp'},o));shapeHwApplyModel(it,{id:'x',name:'X',cutout:sq});it.cut=shapeHwCutNormalize(sq);return it;};
  const res=()=>{const r=shapeDraftResult(),hw=shapeHwGlassCuts(r.cutting.finishedPoints,((r.featureGeometry||{}).cutouts||[]).map(x=>x.points));return hw.error?hw.error:hw.outer.map(L=>+area(L).toFixed(2)).concat(hw.inner.map(L=>+area(L).toFixed(2)));};
  const out={};
  /* прямоугольник 50 × 60: две метки в одном месте и паз вровень с верхним углом */
  sDraft.w='50';sDraft.h='60';sDraft.features=[];sDraft.manufacturingItems=[mk({edge:'left',distance:20}),mk({edge:'left',distance:20})];out.same=res();
  sDraft.manufacturingItems=[mk({edge:'left',distance:58.5})];out.flush=res();
  /* окно 10 × 20 и паз на его правой стороне — в стекло, одна петля окна на CUTOUTS */
  sDraft.features=[{id:'w1',type:'cutout',x:'10',y:'20',width:'10',height:'20'}];sDraft.manufacturingItems=[mk({edge:'right',cutoutId:'w1',distance:10})];out.window=res();
  /* L-стекло из 2D sketch 40 × 40, рука 10: паз на внутренней горизонтали y = 10 уходит вниз, в стекло — снято 6, а не 12 */
  sDraft.features=[];sDraft.manufacturingItems=[];render();shapeSketchOpen();
  const k=ShapeSketch.empty(),Q=[[0,0],[40,0],[40,10],[10,10],[10,40],[0,40]].map(q=>ShapeSketch.addPt(k,q[0],q[1]).id);Q.forEach((id,i)=>ShapeSketch.addSide(k,id,Q[(i+1)%Q.length]));shapeSketchWin.app.set(k);document.querySelector("[data-sk='save']").click();
  const inner=ShapeModule.dxfEdges(sDraft).find(e=>Math.abs(e.p1[1]-10)<1e-6&&Math.abs(e.p2[1]-10)<1e-6);sDraft.manufacturingItems=[mk({edgeId:inner.id,distance:15})];
  const pr=ShapeModule.dxfProductionResult(sDraft),hw=shapeHwGlassCuts(pr.cutting.finishedPoints,[]),o=shapeHwItemFrame(sDraft.manufacturingItems[0],shapeManufacturingGeometry(),[]);
  out.L=[+area(hw.outer[0]).toFixed(2),Math.round(o.ny)];
  return out;
 }),{same:[2994],flush:[2994],window:[3000,-206],L:[694,-1]});
 eq('Аудит 10.12: стол — внешняя оболочка у 2D sketch (V-выемки после кромки, с предупреждением); модель из библиотеки ставится и на форму из 2D sketch',await p.evaluate(()=>{
  const concave=P=>{const o=fabSignedArea(P)>=0?1:-1;let n=0;for(let i=0;i<P.length;i++)if(shapeConcaveVertex(P,i,o))n++;return n;};
  cancelShapeEdit();tab='configurators';openShapeNew('smart');sDraft.thickness='10';render();shapeSketchOpen();
  const s=ShapeSketch.empty(),Q=[[0,0],[29.8,5.29],[21.27,19.18],[19.9,14.66],[16.05,19.18],[12.21,14.77],[4.51,19.18]].map(q=>ShapeSketch.addPt(s,q[0],q[1]).id);Q.forEach((id,i)=>ShapeSketch.addSide(s,id,Q[(i+1)%Q.length]));shapeSketchWin.app.set(s);document.querySelector("[data-sk='save']").click();
  const pr=ShapeModule.dxfProductionResult(sDraft),seg=ShapeModule.dxfEdges(sDraft).find(e=>Math.abs(e.p1[1])<1e-6||Math.abs(e.p2[1])<1e-6);
  shapeHwLibOpen('hinge');shapeHwLibPick('hw-hinge-gen037');
  const T=shapeProdDxfTransform(),mid=[(seg.p1[0]+seg.p2[0])/2,(seg.p1[1]+seg.p2[1])/2],q=shapeAt(T,mid),svg=document.querySelector('#shapeLivePreview svg'),pt=svg.createSVGPoint();pt.x=q[0];pt.y=q[1];const w=pt.matrixTransform(svg.getScreenCTM());
  shapePlaceManufacturingFromEvent({clientX:w.x,clientY:w.y},svg);const it=sDraft.manufacturingItems[0];
  return {cut:[pr.cutting.points.length,concave(pr.cutting.points),(pr.cutting.warnings||[]).some(x=>/after edgework/.test(x))],shape:[pr.points.length,concave(pr.points)],placed:it&&[it.modelId,it.cut&&it.cut.type,!sHwLib]};
 }),{cut:[4,0,true],shape:[7,2],placed:['hw-hinge-gen037','notch',true]});
 eq('Аудит 10.12: угловой в углу — без размера до центра, в шапке «left corner»; на скосе — настоящая длина по боковой кромке (3 1/16), на прямом угле — нет',await p.evaluate(()=>{
  cancelShapeEdit();tab='configurators';const row=normalizeHardwareModel({kind:'clamp',name:'Corner audit',cutout:{type:'corner',corners:'square',along:2,up:3},active:true});DB.hardwareModel.push(row);normalizeHardwareCatalog();
  const put=(type,w,h)=>{openShapeNew(type);sDraft.w=w;sDraft.h=h;sDraft=normalizeShapeDef(sDraft);sView='production';const it=shapeNormalizeManufacturingItem({id:'k1',type:'clamp',edge:'top',distance:0});shapeHwApplyModel(it,row);sDraft.manufacturingItems=[it];render();
   const g=document.querySelector('#shapeLivePreview .shape-mi-marker.clamp');return {where:shapeHwItemWhereText(it),side:((g&&g.textContent||'').match(/side ([\d \/]+)″?/)||[])[1]||'',dims:g?g.querySelectorAll('.shape-dim-chain,[data-dim-id]').length:-1};};
  const raked=put('raked','48','72'),rect=put('rectangle','50','60');
  return {raked:[/left corner · side 3 1\/16/.test(raked.where),raked.side.trim()],rect:[/left corner$/.test(rect.where),rect.side,rect.dims]};
 }),{raked:[true,'3 1/16'],rect:[true,'',0]});
 eq('Master Data: у моделей — название выреза без картинки (картинка — в карточке) и Maker · Link; модель без чисел — name only',await p.evaluate(()=>{
  cancelShapeEdit();tab='masterdata';mdTab='hardware';render();
  const row=id=>document.querySelector('tr[data-md-row="hardwareModel:'+id+'"]');
  return {pic:!row('hw-hinge-gen037').querySelector('svg')&&/Edge notch/.test(row('hw-hinge-gen037').querySelector('[data-md-hw-cut]').textContent),maker:/CRL/.test(row('hw-hinge-gen037').textContent),nameOnly:/name only/.test(row('hw-hinge-vienna-180').textContent)};
 }),{pic:true,maker:true,nameOnly:true});
};
