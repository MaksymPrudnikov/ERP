/* Размеры раскладки (Muntin bar) на чертеже цеха — подписи чертежа (владелец, 08.12.2026: «всё двигается и размеры тоже
   уменьшаются, как и в других видах настройки чертежа, и чтобы двигать можно было везде и всюду»; картинки: сетка 3 × 5
   на 32 1/2 × 87 — «7 7/16″» на «13 7/8″», ряд посередине, «выше 10 1/8 не поднять»).
   Числа в свету не стоят друг на друге и на барах, ряд ширин — в верхнем ряду клеток; с 09.12 — готовый механизм размеров
   чертежа: за линию весь размер поперёк (drawingLayout[id|line]), за число — по одной оси с выноской (drawingLayout[id]);
   A− / A+ / ↻ / Hide / Reset — меню числа; габариты 50 / 60 тянутся за линию; на большой сетке габариты на листе; стрелки
   без штампа; в шапке нет номера фигуры и площади. Старые −/+ (sDraft.dims) переезжают при первой правке; в отпечаток
   ревизии оформление не входит. Нажатие — как у человека, 90 мс. */
module.exports=async function({page,eq}){
 console.log('muntin labels');const t=await page(undefined,{width:1820,height:900}),p=t.p;
 const open=(v,h)=>p.evaluate(([v,h])=>{tab='configurators';openShapeNew('rectangle');sDraft.manufacturingItems=[];sDraft.w='32 1/2';sDraft.h='87';
  sDraft.muntin=shapeNormalizeMuntin({enabled:true,productId:'mb058_white',verticalBars:v,horizontalBars:h});sDraft=normalizeShapeDef(sDraft);sView='production';render();},[v,h]);
 const press=async(x,y)=>{await p.mouse.move(x,y,{steps:3});await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(150);};
 const box=async sel=>{const b=await p.locator(sel).first().boundingBox();return [b.x+b.width/2,b.y+b.height/2];};
 const btn=async label=>{const at=await p.evaluate(l=>{const g=[...document.querySelectorAll('#shapeLivePreview .shape-layout-menu .shape-dim-btn')].find(x=>x.textContent===l);if(!g)return null;const r=g.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];},label);if(at)await press(at[0],at[1]);return !!at;};
 const num='#shapeLivePreview [data-mb-dim="mb:cv1"] .shape-mb-num text';

 await open(3,5);
 eq('сетка 3 × 5 на 32 1/2 × 87: числа в свету не стоят друг на друге и на барах; ряд ширин — в верхнем ряду клеток',await p.evaluate(()=>{
  const T=[...document.querySelectorAll('#shapeLivePreview [data-mb-dim] .shape-mb-num text')].map(x=>({s:x.textContent,id:x.closest('[data-mb-dim]').getAttribute('data-mb-dim'),r:x.getBoundingClientRect()}));
  const bars=[...document.querySelectorAll('#shapeLivePreview .shape-muntin-bar')].map(b=>b.getBoundingClientRect()),hit=(a,b)=>a.left+1<b.right&&a.right-1>b.left&&a.top+1<b.bottom&&a.bottom-1>b.top;
  const over=[],onBar=[];T.forEach((a,i)=>{T.slice(i+1).forEach(b=>{if(hit(a.r,b.r))over.push(a.s+' × '+b.s);});bars.forEach(b=>{if(hit(a.r,b))onBar.push(a.s);});});
  const firstH=Math.min(...bars.filter(b=>b.width>b.height).map(b=>b.top)),cv=T.filter(x=>/^mb:cv/.test(x.id));
  return {cv:cv.length,over,onBar,top:cv.every(x=>x.r.bottom<=firstH+1)};
 }),{cv:4,over:[],onBar:[],top:true});

 /* 11.12.2026: лист держит число у своего края уже во время тяги — 200 px вверх упираются в край (150 px), и после отпускания
    число стоит там же, где его отпустили (владелец: «проскок, гэп откидывает»). */
 eq('мышью: размер в свету — вверх до края листа и запоминается (в drawingLayout, без предела −4…12), после отпускания не отскакивает; меню — A− A+ ↻ Hide Reset',await (async()=>{
  const [x,y]=await box(num);await p.mouse.move(x,y);await p.mouse.down();await p.waitForTimeout(90);
  for(let i=1;i<=10;i++){await p.mouse.move(x,y-i*20);await p.waitForTimeout(16);}
  const during=await p.evaluate(()=>Math.round(document.querySelector('#shapeLivePreview [data-layout-key="mb:cv1"]').getBoundingClientRect().top));
  await p.mouse.up();await p.waitForTimeout(200);
  return p.evaluate(during=>{const r=sDraft.drawingLayout['mb:cv1'],m=document.querySelector('#shapeLivePreview svg').getScreenCTM().a;
   return {dy:Math.round(r.dy*m/10)*10,jump:Math.round(document.querySelector('#shapeLivePreview [data-layout-key="mb:cv1"]').getBoundingClientRect().top)-during,dims:!!(sDraft.dims&&sDraft.dims['mb:cv1']),menu:[...document.querySelectorAll('#shapeLivePreview .shape-layout-menu .shape-dim-btn')].map(x=>x.textContent)};},during);
 })(),{dy:-150,jump:0,dims:false,menu:['A−','A+','↻','Hide','Reset']});

 eq('A+ дважды, ↻, Hide — кружок «+», клик по нему возвращает, Reset — место по умолчанию; отпечаток ревизии тот же',await (async()=>{
  const fp=await p.evaluate(()=>shapeDraftResult().fingerprint);
  await btn('A+');await btn('A+');await btn('↻');const after=await p.evaluate(()=>{const r=sDraft.drawingLayout['mb:cv1'];return [r.scale,r.turn,r.dy<0];});
  await btn('Hide');const ghost=await p.locator('#shapeLivePreview [data-mb-dim="mb:cv1"] .shape-layout-ghost').count();
  const [gx,gy]=await box('#shapeLivePreview [data-mb-dim="mb:cv1"] .shape-layout-ghost');await press(gx,gy);
  const shown=await p.locator(num).count();await btn('Reset');
  return p.evaluate(([after,ghost,shown,fp])=>({after,ghost,shown,reset:(sDraft.drawingLayout||{})['mb:cv1']||null,fp:shapeDraftResult().fingerprint===fp}),[after,ghost,shown,fp]);
 })(),{after:[1.2,90,true],ghost:1,shown:1,reset:null,fp:true});

 eq('старый сдвиг −/+ (sDraft.dims) виден как раньше и при первой правке переезжает в drawingLayout; бары убрали — оформление их размеров уходит',await p.evaluate(()=>{
  sLayoutEdit=null;sDraft.drawingLayout={};sDraft.dims={'mb:cv2':{h:{off:2,turn:90}}};render();
  const g=document.querySelector('#shapeLivePreview [data-layout-key="mb:cv2|line"]'),legacy=g.getAttribute('transform');
  shapeLayoutScale('mb:cv2',1);const moved=JSON.stringify(sDraft.drawingLayout['mb:cv2'])+' '+JSON.stringify(sDraft.drawingLayout['mb:cv2|line']),left=JSON.stringify(sDraft.dims||{});
  shapeLayoutSet('mb:rh3|line',30,0);setShapeMuntinSetup('verticalBars',0);setShapeMuntinSetup('horizontalBars',0);
  return {legacy,moved,left,pruned:Object.keys(sDraft.drawingLayout||{}).filter(k=>k.indexOf('mb:')===0)};
 }),{legacy:'translate(0 -28)',moved:'{"turn":90,"scale":1.1} {"dy":-28}',left:'{}',pruned:[]});

 await open(2,5);
 eq('печатный лист: размеры раскладки там же, где на экране, без меню и кружков; лесенка печатается',await p.evaluate(()=>{
  shapeLayoutSet('mb:cv1',0,-60);shapeLayoutEntry('mb:cv2').scale=1.3;shapeLayoutEntry('mb:cv3').hide=true;render();
  const d=document.createElement('div');d.innerHTML=shapeDrawnProductionSvg(shapeDraftResult(),false,{sheet:true});
  const scr=document.querySelector('#shapeLivePreview [data-layout-key="mb:cv1"]').getAttribute('transform');
  return {moved:!!scr&&(d.querySelector('[data-layout-key="mb:cv1"]')||{getAttribute:()=>null}).getAttribute('transform')===scr,
   scale:/scale\(1\.3\)/.test((d.querySelector('[data-layout-key="mb:cv2"]')||{getAttribute:()=>''}).getAttribute('transform')||''),
   hidden:!d.querySelector('[data-mb-dim="mb:cv3"]'),menu:!!d.querySelector('.shape-dim-menu'),ghost:!!d.querySelector('.shape-dim-ghost'),ladder:!!d.querySelector('[data-mb-dim="mb:rh2"]')};
 }),{moved:true,scale:true,hidden:true,menu:false,ghost:false,ladder:true});
 eq('столбец высот — внутри; тесно (3 × 5 на 32 1/2 × 87) — снаружи слева, лесенка справа; числа без ″; на листе в мм — мм (своё место, ключ mm:); зазор — чёрная полоса, растёт с GAP, пунктира нет',await p.evaluate(()=>{
  const glassLeft=()=>Math.min(...[...document.querySelectorAll('#shapeLivePreview .shape-muntin-bar')].map(b=>b.getBoundingClientRect().left));
  const colX=()=>[...document.querySelectorAll('#shapeLivePreview [data-mb-dim^="mb:ch"] .shape-mb-num text')].map(t=>t.getBoundingClientRect().right);
  const one=(w,h,v,hb)=>{tab='configurators';openShapeNew('rectangle');sDraft.manufacturingItems=[];sDraft.w=w;sDraft.h=h;sDraft.muntin=shapeNormalizeMuntin({enabled:true,productId:'mb058_white',verticalBars:v,horizontalBars:hb});sDraft=normalizeShapeDef(sDraft);sView='production';render();};
  one('32 1/2','87',3,5);const tight=colX().every(x=>x<glassLeft()),texts=[...document.querySelectorAll('#shapeLivePreview [data-mb-dim] .shape-mb-num text')].some(t=>/″/.test(t.textContent));
  const band=()=>{const g=document.querySelector('#shapeLivePreview .shape-muntin-gap');return g&&g.getAttribute('d');},b0=band(),dashed=document.querySelectorAll('#shapeLivePreview .shape-muntin-sightline').length;
  setShapeMuntinSetup('edgeInsetX','1');const b1=band();
  sMetricDetail=true;render();const mm=[...document.querySelectorAll('#shapeLivePreview [data-mb-dim^="mm:mb:cv"] .shape-mb-num text')].map(t=>t.textContent)[0];sMetricDetail=false;
  one('36','48',2,2);const inside=colX().every(x=>x>glassLeft());
  return {tight,inside,inch:texts,band:!!b0&&b1!==b0,dashed,mm};
 }),{tight:true,inside:true,inch:false,band:true,dashed:0,mm:'180.98'});
 /* Владелец, 23.12.2026: «арка не имеет силикона… именно 7/16». Ширину меряем внутрь от кромки в двухстах точках контура. */
 eq('силикон (чёрная полоса) — 7/16″ вдоль всей кромки: дуга и срез из DXF, Custom, Triangle, вокруг выемки; шире GAP — шире везде',await p.evaluate(()=>{
  const arch=[[0,0],[48,0]].concat(Array.from({length:61},(_,i)=>[24+24*Math.cos(i/60*Math.PI),30+24*Math.sin(i/60*Math.PI)])),cut=[[0,0],[48,0],[48,30],[36,40],[0,40]];
  const notch=[[0,0],[32,0],[32,50],[0,50],[0,42],[1.75,42],[1.75,39.5],[0,39.5]];
  const file=P=>{const L=P.flatMap((a,i)=>{const b=P[(i+1)%P.length];return ['0','LINE','8','0','10',a[0],'20',a[1],'11',b[0],'21',b[1]];});
   return shapeParseFusionDxf(['0','SECTION','2','HEADER','9','$INSUNITS','70','1','0','ENDSEC','0','SECTION','2','ENTITIES'].concat(L,['0','ENDSEC','0','EOF']).join('\n')+'\n').preview;};
  const show=(type,P,dxf,gap)=>{tab='configurators';openShapeNew(type);sDraft.manufacturingItems=[];if(dxf)sDraft.source={kind:'dxf',fileName:'a.dxf',fileSize:9,uploadedAt:'2026-12-23T00:00:00Z',preview:file(P)};else if(P)sDraft.polygon=P.map((q,i)=>({id:'PV'+(i+1),x:String(q[0]),y:String(q[1])}));
   else{sDraft.w='37';sDraft.h='50';}
   sDraft.muntin=shapeNormalizeMuntin(Object.assign({enabled:true,productId:'mb058_black',verticalBars:1,horizontalBars:1},gap?{edgeInsetX:gap,edgeInsetY:gap}:{}));sDraft=normalizeShapeDef(sDraft);sView='production';render();
   const band=document.querySelector('#shapeLivePreview .shape-muntin-gap'),svg=band.ownerSVGElement,glass=svg.querySelector('#'+band.parentNode.getAttribute('clip-path').slice(5,-1)+' path');
   const k=band.transform.baseVal[0].matrix,box=glass.getBBox(),sc=box.width/(sDraft.source&&sDraft.source.preview?Math.max(...sDraft.source.preview.points.map(q=>q[0]))-Math.min(...sDraft.source.preview.points.map(q=>q[0])):P?Math.max(...P.map(q=>q[0])):37);
   const at=(x,y)=>{const q=svg.createSVGPoint();q.x=x/k.a;q.y=y/k.d;return band.isPointInStroke(q);},inside=(x,y)=>{const q=svg.createSVGPoint();q.x=x;q.y=y;return glass.isPointInFill(q);};
   const n=glass.getTotalLength(),want=(gap?+gap:.4375)*sc;let bad=0,seen=0;
   for(let i=0;i<200;i++){const t=(i+.5)/200*n,a=glass.getPointAtLength(t-.2),b=glass.getPointAtLength(t+.2),c=glass.getPointAtLength(t),l=Math.hypot(b.x-a.x,b.y-a.y);
    if(l<.399)continue;let nx=-(b.y-a.y)/l,ny=(b.x-a.x)/l;if(!inside(c.x+nx,c.y+ny)){nx=-nx;ny=-ny;}
    /* У угла точка ближе к соседней стороне — там полоса шире, это верно. */
    const on=d=>at(c.x+nx*d,c.y+ny*d);if(!on(want*.93))bad++;else if(!on(want*1.07))seen++;}
   return [bad,seen>150];};
  return [show('custom',arch,true),show('custom',cut,true),show('custom',cut),show('custom',notch,true),show('triangle'),show('rectangle'),show('custom',arch,true,'1')];
 }),Array(7).fill([0,true]));
 /* Ступенчатый пакет (владелец, 23.12.2026: «спейсер, силикон идёт уже от меньшего юнита, а не от большего») и фигуры, у которых
    край не в нуле: числа в свету — между настоящими барами. */
 await require('./optimization-fixture')(p);
 await p.evaluate(()=>{
  window.mbOpen=(set,unit)=>{oqReset();const id=oqOrder(oqCustomer({legalName:'Bars Co'}));salesOrderEdit(id);soDraft.lines=soDraft.lines.slice(0,1);salesSetUnitType(unit||'double');soDraft.lines[0].qty=1;soDraft.makeups[0].panes.forEach(x=>Object.assign(x,{glassProductId:glassProductByCode('6CLEAR').id,thicknessMm:6}));tab='sales';
   salesOrderConfigureShape(0);set();sDraft=normalizeShapeDef(sDraft);setShapeMuntinEnabled(true);sView='production';render();};
  window.mbBox=(w,h,lites)=>()=>{setShapeType('rectangle');sDraft.w=w;sDraft.h=h;if(lites)sDraft.lites=lites;};
  window.mbStep=v=>({edgeOps:{},mirror:false,inset:v});
  /* Числа чертежа против мест баров. */
  window.mbClear=()=>{const g=shapeMuntinGeoForDraft().geo,half=g.face/2,cells=(list,lo,hi)=>{const o=[];let q=lo;[...new Set(list)].sort((x,y)=>x-y).forEach(x=>{o.push(x-half-q);q=x+half;});return o.concat(hi-q).map(v=>frac64(v));};
   const read=k=>[...document.querySelectorAll('#shapeLivePreview [data-mb-dim^="mb:'+k+'"]')].map(e=>(e.querySelector('.shape-mb-num text')||e).textContent.trim());
   const want=[cells(g.verticalSegments.map(s=>s.x),g.minX+g.ix,g.maxX-g.ix),cells(g.horizontalSegments.map(s=>s.y),g.minY+g.iy,g.maxY-g.iy)],got=[read('cv'),read('ch')];
   return JSON.stringify(want)===JSON.stringify(got)?got.map(x=>x.join(' | ')).join(' // '):{want,got};};
 });
 eq('размеры в свету — между настоящими барами и там, где край фигуры не в нуле: Smart с уходом влево, Corner Offset, Custom',await p.evaluate(()=>{
  const out=[];
  mbOpen(()=>{setShapeType('smart');sDraft.w='37';sDraft.h='71';sDraft.smart=ssNormalize({elbowsOn:false,A:{len:'71 1/16',out:'3',dir:'left'},B:{len:'40',out:'0'},C:{len:'71',out:'0'}});});out.push(mbClear());
  mbOpen(()=>{setShapeType('corner-offset');sDraft.w='37';sDraft.h='71';sDraft.params=Object.assign({},sDraft.params,{tlx:'3',blx:'1'});});out.push(mbClear());
  mbOpen(()=>{setShapeType('custom');sDraft.polygon=[[5,2],[53,2],[53,42],[5,42]].map((q,i)=>({id:'PV'+(i+1),x:String(q[0]),y:String(q[1])}));});out.push(mbClear());
  return out;
 }),['19 1/4 | 19 1/4 // 34 3/4 | 34 3/4','17 1/4 | 17 1/4 // 34 3/4 | 34 3/4','23 1/4 | 23 1/4 // 19 1/4 | 19 1/4']);
 eq('ступенчатый пакет: бары, полоса, числа и футы — от меньшего стекла своей камеры; подписи меньшего стекла не под барами, пунктир — только где полосы нет',await p.evaluate(()=>{
  const w=DB.serviceRate.find(r=>r.id==='muntinSection'),out={},all=v=>({A:v,B:v,C:v,D:v});w.countBy='length';w.unit='ft';touch();
  const one=(n,set,unit,cav)=>{mbOpen(set,unit);if(cav!=null)setShapeMuntinSetup('cavityIndex',String(cav));const g=shapeMuntinGeoForDraft().geo,svg=document.querySelector('#shapeLivePreview svg');
   const bars=[...svg.querySelectorAll('.shape-muntin-bar')].map(b=>b.getBoundingClientRect()),hit=[...svg.querySelectorAll('.shape-step-layer text')].filter(t=>{const r=t.getBoundingClientRect();return bars.some(b=>r.left<b.right-1&&b.left<r.right-1&&r.top+3<b.bottom&&b.top<r.bottom-3);}).map(t=>t.textContent);
   const glass=svg.querySelector('#'+svg.querySelector('.shape-muntin-gap').parentNode.getAttribute('clip-path').slice(5,-1)+' path').getBBox(),sheet=svg.querySelector('.shape-sheet-glass').getBBox(),clear=mbClear();
   const dash=svg.querySelectorAll('.shape-step-lite').length;saveShape();out[n]=[dash,[+(glass.width/sheet.width*37).toFixed(1),+(glass.height/sheet.height*50).toFixed(1)],[g.verticalSegments[0].cut,g.horizontalSegments[0].cut],clear,salesLineChargeRows(soDraft.lines[0]).filter(r=>/MUNTIN/.test(r.key)).map(r=>r.basis)[0],hit];};
  one('one size',mbBox('37','50'));one('4 left and top',mbBox('37','50',{'0':mbStep({A:'4',B:'4'})}));one('lite 2',mbBox('37','50',{'1':mbStep(all('2'))}));
  one('both',mbBox('37','50',{'0':mbStep({A:'3'}),'1':mbStep({C:'2'})}));
  one('triple, cavity 1',mbBox('37','50',{'2':mbStep(all('3'))}),'triple',0);one('triple, cavity 2',mbBox('37','50',{'2':mbStep(all('3'))}),'triple',1);
  delete w.countBy;w.unit='pc';touch();return out;
 }),{'one size':[0,[37,50],[49.125,36.125],'17 3/4 | 17 3/4 // 24 1/4 | 24 1/4',7.1,[]],'4 left and top':[0,[33,46],[45.125,32.125],'15 3/4 | 15 3/4 // 22 1/4 | 22 1/4',6.44,[]],
  'lite 2':[0,[33,46],[45.125,32.125],'15 3/4 | 15 3/4 // 22 1/4 | 22 1/4',6.44,[]],both:[2,[32,50],[49.125,31.125],'15 1/4 | 15 1/4 // 24 1/4 | 24 1/4',6.69,[]],
  'triple, cavity 1':[1,[37,50],[49.125,36.125],'17 3/4 | 17 3/4 // 24 1/4 | 24 1/4',7.1,[]],'triple, cavity 2':[0,[31,44],[43.125,30.125],'14 3/4 | 14 3/4 // 21 1/4 | 21 1/4',6.1,[]]});
 /* Владелец, 23.12.2026: «исправь на круге 7/16, чтобы не налезало на 37». Числа Muntin оставались в дюймах и на листе в мм (v5.439). */
 eq('Show in: числа Muntin — в единицах листа (in, mm, in + mm); число зазора не лежит на других подписях, и на круге',await p.evaluate(()=>{
  const out={};
  for(const [n,set] of [['circle 37',()=>{setShapeType('circle');sDraft.w='37';sDraft.h='37';}],['circle 20',()=>{setShapeType('circle');sDraft.w='20';sDraft.h='20';}],['rectangle',mbBox('37','50')]])for(const u of ['in','mm','both']){
   mbOpen(set);setShapeUnits(u);render();
   const all=[...document.querySelectorAll('#shapeLivePreview svg text')].filter(t=>t.textContent.trim()).map(t=>({t:t.textContent.trim(),r:t.getBoundingClientRect(),k:(t.closest('[data-mb-dim]')||{getAttribute:()=>''}).getAttribute('data-mb-dim')}));
   const hit=[];all.filter(a=>/mb:g[xy]$/.test(a.k)).forEach(a=>all.forEach(b=>{if(b!==a&&Math.min(a.r.right,b.r.right)-Math.max(a.r.left,b.r.left)>1.5&&Math.min(a.r.bottom,b.r.bottom)-Math.max(a.r.top,b.r.top)>3)hit.push(a.t+' / '+b.t);}));
   out[n+' '+u]=[(all.find(a=>/mb:gy$/.test(a.k))||{t:''}).t,all.find(a=>/mb:cv1$/.test(a.k)).t,hit];}
  setShapeUnits('in');return out;
 }),{'circle 37 in':['7/16','17 3/4',[]],'circle 37 mm':['11.1','450.9',[]],'circle 37 both':['7/16(11.1 mm)','17 3/4(450.9 mm)',[]],
  'circle 20 in':['7/16','9 1/4',[]],'circle 20 mm':['11.1','235',[]],'circle 20 both':['7/16(11.1 mm)','9 1/4(235 mm)',[]],
  'rectangle in':['','17 3/4',[]],'rectangle mm':['','450.9',[]],'rectangle both':['','17 3/4(450.9 mm)',[]]});
 eq('аудит подписей: меню вертикальной подписи кромки и панель размера отверстия — не на числе; кнопки меню — поверх листа; число раскладки не на размере фурнитуры',await p.evaluate(()=>{
  tab='configurators';openShapeNew('custom');sDraft.polygon=[[0,0],[0,85.1875],[32.4375,85.1875],[32.4375,0]].map((q,i)=>({id:'PV'+(i+1),x:String(q[0]),y:String(q[1])}));
  const mk=o=>shapeNormalizeManufacturingItem(Object.assign({id:shapeNewEntityId('mi-'),note:''},o));
  sDraft.manufacturingItems=[mk({type:'hinge',edge:'left',distance:'10'}),mk({type:'hinge',edge:'left',distance:'70'}),mk({type:'clamp',edge:'bottom',distance:'12'}),mk({type:'hole',x:'26',y:'40',diameter:'1/2'})];
  sDraft.features=[{id:'cut1',type:'cutout',x:'20',y:'45',width:'6',height:'9'}];sDraft.muntin=shapeNormalizeMuntin({enabled:true,productId:'mb058_white',verticalBars:1,horizontalBars:2});
  sDraft=normalizeShapeDef(sDraft);sView='production';render();
  const hit=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top,R=e=>e.getBoundingClientRect();
  const on=sel=>{const m=document.querySelector('#shapeLivePreview .shape-dim-menu');return m?[...m.querySelectorAll('.shape-dim-btn')].every(g=>{const r=R(g),e=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return e&&e.closest('.shape-dim-btn')===g;}):false;};
  shapeLayoutSelect('edge:E:PV1');const edge=document.querySelector('#shapeLivePreview [data-layout-key="edge:E:PV1"]'),edgeOk=!hit(R(edge),R(document.querySelector('#shapeLivePreview .shape-layout-menu'))),edgeTop=on();
  /* Размер отверстия с 11.12.2026 — подпись раскладки (ключ id:ось), как размер раскладки. */
  sLayoutEdit=null;const hole=shapeManufacturingItems().find(x=>x.type==='hole');shapeLayoutSelect(hole.id+':h');
  const ht=document.querySelector('#shapeLivePreview [data-layout-key="'+hole.id+':h"] text'),holeOk=!!ht&&!hit(R(ht),R(document.querySelector('#shapeLivePreview .shape-dim-menu'))),holeTop=on();
  sLayoutEdit=null;render();
  const mb=[...document.querySelectorAll('#shapeLivePreview [data-mb-dim^="mb:"] .shape-mb-num text')].map(R),hw=[...document.querySelectorAll('#shapeLivePreview g.shape-mi-prod-dims:not([data-mb-dim^="mb:"]) text')].map(R);
  return {edgeOk,edgeTop,holeOk,holeTop,mbOnHardware:mb.some(a=>hw.some(b=>hit(a,b)))};
 }),{edgeOk:true,edgeTop:true,holeOk:true,holeTop:true,mbOnHardware:false});
 /* Пачка 09.12.2026 (PR A): №1 — мышью по осям, как у остальных размеров; №2 — сетка 8 × 8 не выталкивает габариты; №3 —
    стрелки раскладки без штампа; №4 — шапка без номера фигуры и площади. */
 const drag=async(sel,dx,dy,fx)=>{const b=await p.locator(sel).first().boundingBox();const x=b.x+b.width*(fx||.5),y=b.y+b.height/2;await p.mouse.move(x,y);await p.mouse.down();await p.waitForTimeout(90);
  for(let i=1;i<=10;i++){await p.mouse.move(x+dx*i/10,y+dy*i/10);await p.waitForTimeout(16);}await p.mouse.up();await p.waitForTimeout(200);};
 const rect=(w,h,v,hb,mm)=>p.evaluate(([w,h,v,hb,mm])=>{tab='configurators';openShapeNew('rectangle');sDraft.manufacturingItems=[];sDraft.w=w;sDraft.h=h;sDraft.muntin=shapeNormalizeMuntin({enabled:true,productId:'mb058_black',verticalBars:v,horizontalBars:hb,edgeInsetX:'2',edgeInsetY:'2'});sDraft=normalizeShapeDef(sDraft);sView='production';sMetricDetail=!!mm;render();},[w,h,v,hb,mm]);
 await rect('50','60',4,1);
 eq('мышью по осям: число раскладки наискосок — по одной оси; за линию — весь размер поперёк, число с ней; габарит 50 — за линию, в меню линии Hide Reset и −/+',await (async()=>{
  const m=()=>p.evaluate(()=>document.querySelector('#shapeLivePreview svg').getScreenCTM().a),k=await m();
  await drag('#shapeLivePreview [data-mb-dim="mb:cv3"] .shape-mb-num text',60,150);
  await drag('#shapeLivePreview [data-layout-key="mb:rv2|line"] .shape-layout-hit',40,-50,.2);
  await drag('#shapeLivePreview [data-layout-key="edge:D|line"] .shape-layout-hit',20,-40,.2);
  await press(...(await (async()=>{const b=await p.locator('#shapeLivePreview [data-layout-key="edge:D|line"] .shape-layout-hit').first().boundingBox();return [b.x+b.width*.2,b.y+b.height/2];})()));
  return p.evaluate(k=>{const L=sDraft.drawingLayout,r=v=>Math.round(v*k/10)*10;
   return {num:Object.keys(L['mb:cv3']),numDy:r(L['mb:cv3'].dy),line:Object.keys(L['mb:rv2|line']),lineDy:r(L['mb:rv2|line'].dy),follows:!!document.querySelector('[data-layout-key="mb:rv2|line"] [data-layout-key="mb:rv2"]'),
    edge:Object.keys(L['edge:D|line']),edgeDy:r(L['edge:D|line'].dy),menu:[...document.querySelectorAll('#shapeLivePreview .shape-layout-menu .shape-dim-btn')].map(x=>x.textContent)};},k);
 })(),{num:['dy'],numDy:150,line:['dy'],lineDy:-50,follows:true,edge:['dy'],edgeDy:-40,menu:['Hide','Reset','Chain −','Chain +']});
 const sheet=()=>p.evaluate(()=>{const svg=document.querySelector('#shapeLivePreview svg'),R=svg.getBoundingClientRect(),T=[...svg.querySelectorAll('text')],
   tt=T.find(t=>/PRODUCTION DRAWING/.test(t.textContent)),title=tt?tt.getBoundingClientRect():{top:R.top,bottom:R.top+40},hit=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
  return {off:T.filter(t=>{const r=t.getBoundingClientRect();return r.width&&(r.left<R.left-1||r.right>R.right+1||r.top<R.top-1||r.bottom>R.bottom+1);}).map(t=>t.textContent),
   onTitle:[...svg.querySelectorAll('[data-mb-dim] .shape-mb-num text')].filter(t=>hit(t.getBoundingClientRect(),{left:R.left,right:R.right,top:title.top,bottom:title.bottom+20})).length,
   arrows:!!svg.querySelector('marker#shapeMiDimArrow')&&!!svg.querySelector('[data-mb-dim] line[marker-end="url(#shapeMiDimArrow)"]'),head:T.some(t=>/^(Shape |Area )/.test(t.textContent))};});
 eq('сетка 8 × 8 на 50 × 60 в дюймах и в мм: всё на листе, лесенка не на шапке; стрелки раскладки без штампа; в шапке нет номера фигуры и площади',await (async()=>{
  await rect('50','60',8,8);const inch=await sheet();await rect('50','60',8,8,true);const mm=await sheet();await rect('50','50',1,1);const one=await sheet();
  const net=await p.evaluate(()=>/net area/i.test(document.querySelector('#shapeEditorRoot').textContent));await p.evaluate(()=>{sMetricDetail=false;});
  return {inch,mm,arrows1x1:one.arrows,net};
 })(),{inch:{off:[],onTitle:0,arrows:true,head:false},mm:{off:[],onTitle:0,arrows:true,head:false},arrows1x1:true,net:true});
 /* G2 + G3 плана 15.12 (полоса 7 × 57 с лесенкой): столбец размеров в свету тянут внутрь стекла — выносные идут от кромки до
    линии там, где она стоит сейчас, и не торчат за левую кромку; серых линий от старого места нет. Полоса ловли линии раскладки
    широкая (14 px), из нескольких линий под мышью берётся ближайшая. */
 eq('G2 + G3: столбец раскладки внутри стекла — выносные внутри; полоса ловли 14 px; ближайшая линия',await p.evaluate(()=>{
  tab='configurators';openShapeNew('rectangle');sDraft.manufacturingItems=[];sDraft.w='3';sDraft.h='57';
  sDraft.muntin=shapeNormalizeMuntin({enabled:true,productId:'mb058_black',verticalBars:0,horizontalBars:4});sDraft=normalizeShapeDef(sDraft);
  const feet=()=>{const d=new DOMParser().parseFromString(shapeDrawnProductionSvg(shapeDraftResult(),false,{sheet:true}),'image/svg+xml');
   return {f:[...d.querySelectorAll('.shape-dim-foot[data-foot-of="mb:ch1"]')].map(l=>[+l.getAttribute('x1'),+l.getAttribute('x2')]),
    grey:d.querySelectorAll('[data-mb-dim="mb:ch1"] .shape-layout-leader').length};};
  const out=feet(),left=out.f[0][0]+6,line=out.f[0][1];
  sDraft.drawingLayout=Object.assign({},sDraft.drawingLayout,{'mb:ch1|line':{dx:Math.round(left-line+14)}});
  const inside=feet();
  sView='production';render();
  const hit=document.querySelector('#shapeLivePreview [data-layout-key="mb:ch1|line"] .shape-layout-hit');
  const r={out:{n:out.f.length,outward:out.f.every(f=>f[1]<f[0]&&f[0]<left)},
   inside:{n:inside.f.length,inGlass:inside.f.every(f=>Math.min(f[0],f[1])>=left-.01&&f[1]>f[0]),grey:inside.grey},
   hit:hit?getComputedStyle(hit).strokeWidth:'',seg:[shapeLayoutSegDist([5,5],[0,0],[10,0]),shapeLayoutSegDist([15,0],[0,0],[10,0])]};
  sDraft.drawingLayout={};cancelShapeEdit();return r;
 }),{out:{n:2,outward:true},inside:{n:2,inGlass:true,grey:0},hit:'14px',seg:[5,5]});
 await p.evaluate(()=>{cancelShapeEdit();});
};
