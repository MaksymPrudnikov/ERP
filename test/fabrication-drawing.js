/* Fabrication: чертёж мышью и клавиатурой (находки владельца 11.12.2026, PR B). Мышью, как человек: нажатие 90 мс.
   №2 «новый айтем — наверху и готов к взаимодействию»; №3 «нажав на размер, сразу вводить нужный размер, а не падать в
   карточку»; №6 «если могу двигать линии, почему не могу двигать для фабрикатион»; №7 «нажимаешь +, и следующий клик попадёт
   на −», «проскок, гэп откидывает»; подпись окна не под его размером. Вторая пачка 11.12.2026: поле — число при наборе, Enter /
   Tab / клик мимо закрывают, Esc возвращает; текст в поле ровный; линия Fabrication ловится полосой 12 px; радиус на углу не
   двигает петли; свой вырез из 2D — размеры с его чертежа. Третья пачка: отверстие в масштабе и размеры до центра, своя
   палитра и графит размеров без красного, Name | Sizes у метки. */
module.exports=async function({page,eq}){
 console.log('fabrication drawing');const t=await page(undefined,{width:1600,height:950}),p=t.p;
 const press=async(x,y)=>{await p.mouse.move(x,y,{steps:3});await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(250);};
 const ctr=async sel=>{const e=await p.$(sel);if(!e)return null;const bb=await e.boundingBox();return [bb.x+bb.width/2,bb.y+bb.height/2];};
 const btn=label=>p.evaluate(l=>{const g=[...document.querySelectorAll('.shape-layout-menu .shape-dim-btn')].find(x=>x.textContent===l);if(!g)return null;const r=g.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];},label);
 const open=async(mod)=>{await p.evaluate(m=>{cancelShapeEdit();tab='configurators';openShapeNew('rectangle');sDraft.w='48';sDraft.h='36';sDraft.thickness='10';sDraft=normalizeShapeDef(sDraft);
   const br=shapeDraftGeometry().vertices.find(v=>Math.abs(v.x-48)<1e-9&&Math.abs(v.y)<1e-9);
   sDraft.features=[{id:'r1',type:'radius',vertexId:br.id,radius:'4'},{id:'w1',type:'cutout',x:'26',y:'18',width:'10',height:'10',cornerRadius:'0'}];sDraft.dims={w1:{v:{ref:'top'},h:{ref:'right'}}};
   sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'mi-h',type:'hole',x:3,y:3,diameter:'1/2'}),shapeNormalizeManufacturingItem({id:'mi-g',type:'hinge',edge:'left',distance:10}),shapeNormalizeManufacturingItem({id:'mi-cl',type:'clamp',edge:'left',distance:30})];
   if(m==='legacy')sDraft.dims['mi-cl']={e:{off:2,ref:'end'}};
   sDraft=normalizeShapeDef(sDraft);render();},mod||'');
  const f=await p.$('text=Fabrication');if(f)await f.click();await p.waitForTimeout(300);};
 eq('№2: клема кликом по кромке — первой в списке, карточка открыта, курсор в Distance, поля места выше шаблона; прокрутка левой панели не сбрасывается',await (async()=>{
  await open();
  const scroll=await p.evaluate(()=>{const e=document.querySelector('[data-keep-scroll]');e.scrollTop=e.scrollHeight;const a=e.scrollTop;render();return a>0&&document.querySelector('[data-keep-scroll]').scrollTop===a;});
  await p.evaluate(()=>{sManufacturingPlace={type:'clamp'};render();});await p.waitForTimeout(150);
  const at=await p.evaluate(()=>{const s=document.querySelector('svg.shape-drawn-production-interactive'),T=shapeDrawnPreviewTransform(shapeDraftResult()),q=shapeAt(T,[0,20]),r=s.getBoundingClientRect(),v=s.viewBox.baseVal;return [r.x+q[0]*r.width/v.width,r.y+q[1]*r.height/v.height];});
  await press(...at);
  return p.evaluate(s=>{const card=document.querySelector('.shape-mi-list [data-mi-card]'),last=sDraft.manufacturingItems[sDraft.manufacturingItems.length-1],h=card?card.innerHTML:'';
   return {scroll:s,first:!!card&&card.getAttribute('data-mi-card')===last.id,open:!!card&&card.classList.contains('expanded'),focus:!!document.activeElement&&document.activeElement.hasAttribute('data-mi-main'),fieldsFirst:h.indexOf('Distance to center')>=0&&(h.indexOf('shape-hw-template')<0||h.indexOf('Distance to center')<h.indexOf('shape-hw-template'))};},scroll);
 })(),{scroll:true,first:true,open:true,focus:true,fieldsFirst:true});
 eq('№3: клик по 30 у клемы — поле с 30 и курсор в нём, карточка не раскрывается; 26 + Enter — клема на 26; R 4 → 6, Ø 1/2 → 3/4, CUTOUT 10 × 10 → 12 x 8 (центр окна на месте)',await (async()=>{
  await open();const out={};
  await press(...(await ctr('[data-layout-key="mi-cl:e"]')));
  out.field=await p.evaluate(()=>{const e=document.querySelector('input[data-layout-edit="mi-cl:e"]');return [e&&e.value,document.activeElement===e,sManufacturingSelected];});
  await p.keyboard.type('26');await p.keyboard.press('Enter');await p.waitForTimeout(250);out.d=await p.evaluate(()=>sDraft.manufacturingItems.find(i=>i.id==='mi-cl').distance);
  for(const [key,val] of [['radius:R:BR','6'],['feat:mi-h:dia','3/4'],['cut:w1','12 x 8']]){await p.evaluate(()=>{sLayoutEdit=null;render();});const c=await ctr('[data-layout-key="'+key+'"]');if(!c){out[key]='нет подписи';continue;}await press(...c);await p.keyboard.type(val);await p.keyboard.press('Enter');await p.waitForTimeout(250);}
  out.rest=await p.evaluate(()=>[sDraft.features.find(f=>f.id==='r1').radius,sDraft.manufacturingItems.find(i=>i.id==='mi-h').diameter,['width','height','x','y'].map(k=>sDraft.features.find(f=>f.id==='w1')[k]).join(' ')]);
  return out;
 })(),{field:['30',true,null],d:26,rest:['6','3/4','12 8 25 19']});
 eq('№6 и №7: у размера Fabrication − / + и A+ дважды подряд в одно место — оба раза; Hide — на том же месте Show; старый сдвиг «− +» переезжает, отсчёт «от конца кромки» остаётся',await (async()=>{
  await open('legacy');const out={};
  out.legacyEnd=await p.evaluate(()=>shapeMiRefIsEnd('mi-cl'));
  await press(...(await ctr('[data-layout-key="mi-cl:e"]')));
  /* Старый сдвиг off:2 (2 шага по 14 от левой кромки) переезжает в раскладку при первом «+»: -28 и ещё шаг. */
  const lk=()=>p.evaluate(()=>JSON.stringify((sDraft.drawingLayout||{})['mi-cl:e|line']||{}));const plus=await btn('+');
  const l0=await lk();await press(...plus);const l1=await lk();await press(...plus);const l2=await lk();out.plus=[l0,l1,l2];
  const ap=await btn('A+');await press(...ap);await press(...ap);out.scale=await p.evaluate(()=>((sDraft.drawingLayout||{})['mi-cl:e']||{}).scale);
  const hide=await btn('Hide');await press(...hide);
  out.show=await p.evaluate(([x,y])=>{const e=document.elementFromPoint(x,y),g=e&&e.closest('.shape-dim-btn');return g&&g.textContent;},hide);await press(...hide);
  out.after=await p.evaluate(()=>[!((sDraft.drawingLayout||{})['mi-cl:e']||{}).hide,shapeMiRefIsEnd('mi-cl'),!!(sDraft.dims&&sDraft.dims['mi-cl']&&sDraft.dims['mi-cl'].e&&sDraft.dims['mi-cl'].e.off)]);
  return out;
 })(),{legacyEnd:true,plus:['{}','{"dx":-42}','{"dx":-56}'],scale:1.2,show:'Show',after:[true,true,false]});
 eq('№7: число наискосок — одна ось на всю тягу (без рывков); линия габарита за край листа — после отпускания не отскакивает; подпись окна под окном, когда его размер идёт вверх',await (async()=>{
  await open();const out={};
  out.label=await p.evaluate(()=>{const t=[...document.querySelectorAll('svg text')].find(e=>/^CUTOUT 10 × 10$/.test(e.textContent.trim())),w=[...document.querySelectorAll('svg path.shape-feature')].map(e=>e.getBoundingClientRect()).find(r=>r.width>40&&r.width<200);return t&&w?(t.getBoundingClientRect().top>w.bottom?'below':'above'):'?';});
  const n=await ctr('[data-layout-key="mi-cl:e"]'),ys=[];await p.mouse.move(...n);await p.mouse.down();
  for(const [dx,dy] of [[-6,-2],[-10,-6],[-12,-12],[-14,-16],[-15,-22],[-22,-23],[-30,-24],[-31,-33]]){await p.mouse.move(n[0]+dx,n[1]+dy);ys.push(await p.evaluate(()=>{const m=/translate\(\S+ (\S+)\)/.exec(document.querySelector('[data-layout-key="mi-cl:e"]').getAttribute('transform')||'');return m?+m[1]:0;}));}
  await p.mouse.up();out.oneAxis=ys.every(y=>y===0);
  await p.evaluate(()=>{sLayoutEdit=null;render();});const ln=await ctr('[data-layout-key="edge:D|line"]');await p.mouse.move(...ln);await p.mouse.down();for(let k=1;k<=20;k++)await p.mouse.move(ln[0],ln[1]-k*30);
  const during=await p.evaluate(()=>document.querySelector('[data-layout-key="edge:D|line"]').getBoundingClientRect().top);await p.mouse.up();await p.waitForTimeout(300);
  out.jump=Math.round(await p.evaluate(()=>document.querySelector('[data-layout-key="edge:D|line"]').getBoundingClientRect().top)-during);
  return out;
 })(),{label:'below',oneAxis:true,jump:0});
 eq('Пачка 2 №1, №4: набрали 9 — отверстие уже на 9; «9 1/» — поле красное, не пишется; «9 1/2» — 9 1/2; Tab — закрыл с числом; Esc — вернул; клик мимо — закрыл с числом; после «+» курсор в поле, Enter закрывает; поле 20 px без отступов',await (async()=>{
  await open();const out={},hx=()=>p.evaluate(()=>sDraft.manufacturingItems.find(i=>i.id==='mi-h').x),inp=()=>p.evaluate(()=>{const i=document.querySelector('input.shape-layout-edit');return i?[i.value,i.classList.contains('bad'),document.activeElement===i]:null;});
  await press(...(await ctr('[data-layout-key="mi-h:h"]')));
  out.style=await p.evaluate(()=>{const s=getComputedStyle(document.querySelector('input.shape-layout-edit'));return [s.height,s.paddingTop];});
  await p.keyboard.type('9');out.n9=[await hx(),await inp()];
  await p.keyboard.type(' 1/');out.part=[await hx(),await inp()];
  await p.keyboard.type('2');out.full=[await hx(),await inp()];
  await p.keyboard.press('Tab');await p.waitForTimeout(150);out.tab=[await hx(),await inp()];
  await press(...(await ctr('[data-layout-key="mi-h:h"]')));await p.keyboard.type('12');await p.keyboard.press('Escape');await p.waitForTimeout(150);out.esc=[await hx(),await inp()];
  await press(...(await ctr('[data-layout-key="mi-h:h"]')));await p.keyboard.type('11');await press(1100,900);out.out=[await hx(),await inp()];
  await press(...(await ctr('[data-layout-key="mi-h:h"]')));await p.keyboard.type('6');await press(...(await btn('+')));out.plus=[await hx(),await inp()];
  await p.keyboard.press('Enter');await p.waitForTimeout(150);out.enter=[await hx(),await inp()];
  return out;
 })(),{style:['20px','0px'],n9:[9,['9',false,true]],part:[9,['9 1/',true,true]],full:[9.5,['9 1/2',false,true]],tab:[9.5,null],esc:[9.5,null],out:[11,null],plus:[6,['6',false,true]],enter:[6,null]});
 eq('Пачка 2 №6: линия размера петли ловится рядом с ней — в 4/5 полосы 12 (крестик) — и тянется',await (async()=>{
  await open();
  const ln=await p.evaluate(()=>{const l=document.querySelector('[data-layout-key="mi-g:e|line"] line[marker-start]');const r=l.getBoundingClientRect(),k=l.getScreenCTM().a;return [r.x+r.width/2,r.y+r.height/2,Math.floor(6*k*.8)];});
  const off=ln[2],cur=await p.evaluate(([x,y,o])=>{const e=document.elementFromPoint(x-o,y);return e&&getComputedStyle(e).cursor;},ln);
  await p.mouse.move(ln[0]-off,ln[1]);await p.mouse.down();await p.waitForTimeout(90);for(let i=1;i<=6;i++)await p.mouse.move(ln[0]-off-i*5,ln[1]);await p.mouse.up();await p.waitForTimeout(200);
  return {cur,moved:await p.evaluate(()=>Object.keys((sDraft.drawingLayout||{})['mi-g:e|line']||{}).join(','))};
 })(),{cur:'move',moved:'dx'});
 eq('Пачка 2 №5: радиус R 5 у угла не двигает петли (отсчёт от угла без радиуса), продолжение кромки — пунктир; петля на самом радиусе — «On the corner radius»',await (async()=>{
  await open();
  return p.evaluate(()=>{const ys=()=>{const g=shapeManufacturingGeometry();return sDraft.manufacturingItems.filter(i=>i.type!=='hole').map(i=>{const q=shapeManufacturingEdgePoint(i,g);return q.x+','+q.y;}).join(' ');};
   sDraft.features=sDraft.features.filter(f=>f.type!=='radius');sDraft.manufacturingItems.forEach(i=>{if(i.type!=='hole')i.edge='right';});render();const before=ys();
   const br=shapeDraftGeometry().vertices.find(v=>Math.abs(v.x-48)<1e-9&&Math.abs(v.y)<1e-9);sDraft.features.push({id:'r5',type:'radius',vertexId:br.id,radius:'5'});sDraft=normalizeShapeDef(sDraft);render();
   const after=ys(),ext=document.querySelectorAll('#shapeLivePreview line.shape-mi-corner-ext').length;
   sDraft.manufacturingItems.find(i=>i.id==='mi-g').distance=2;sManufacturingSelected='mi-g';render();
   const warn=[...document.querySelectorAll('.shape-mi-card.expanded .compact-warning')].map(e=>e.textContent.trim());
   return {same:before===after,ext,warn};});
 })(),{same:true,ext:2,warn:['On the corner radius']});
 eq('Пачка 2 №3: свой вырез из 2D — в карточке размеры с его чертежа (без полей отверстия); R 1/2 → 1 и ширина 8 1/2 → 9 — вырез заново по чертежу, поле жёлтое, ↺; чертёж в метке после сохранения',await (async()=>{
  await open();
  return p.evaluate(()=>{const SK=ShapeSketch,s=SK.empty(),P=[[0,0],[8.5,0],[8.5,6],[0,6]].map(q=>SK.addPt(s,q[0],q[1]));for(let i=0;i<4;i++)SK.addSide(s,P[i].id,P[(i+1)%4].id);
   SK.set(s,{k:'dx',p:P[0].id,q:P[1].id},8.5);SK.set(s,{k:'dy',p:P[1].id,q:P[2].id},6);s.V[P[1].id]={r:.5};s.V[P[2].id]={r:.5};
   s.D.push({id:'d'+(s.n++),k:'dx',p:P[1].id,q:P[2].id,v:0,hid:1},{id:'d'+(s.n++),k:'dy',p:P[0].id,q:P[1].id,v:0,hid:1},{id:'d'+(s.n++),k:'dy',p:P[2].id,q:P[3].id,v:0,hid:1});
   const it=sDraft.manufacturingItems.find(i=>i.id==='mi-g');it.cut=shapeHwCutOwnFromSketch(shapeSketchPreview(s).preview.points,s);it.libCut=JSON.parse(JSON.stringify(it.cut));sManufacturingSelected='mi-g';render();
   const fields=()=>[...document.querySelectorAll('[data-hw-template="mi-g"] .shape-hw-fields label')].map(l=>l.firstChild.textContent.trim()+'='+l.querySelector('input').value+(l.classList.contains('chg')?'*':''));
   const f0=fields(),dims=shapeHwOwnDims(it.cut);shapeHwOwnSet('mi-g',dims.find(d=>/R$/.test(d.label)).key,'1');shapeHwOwnSet('mi-g',dims.find(d=>/Width/.test(d.label)).key,'9');render();
   const c=sDraft.manufacturingItems.find(i=>i.id==='mi-g').cut,kept=normalizeShapeDef(JSON.parse(JSON.stringify(sDraft))).manufacturingItems.find(i=>i.id==='mi-g').cut;
   return {f0,f1:fields(),deep:shapeHwOwnSpan(c).deep,reset:!!document.querySelector('[data-hw-template="mi-g"] .shape-hw-acts button[title="Back to library"]'),kept:!!kept.sketch};});
 })(),{f0:['Width ↔=8 1/2','Height ↕=6','Corner 2 · R=1/2','Corner 3 · R=1/2'],f1:['Width ↔=9*','Height ↕=6','Corner 2 · R=1*','Corner 3 · R=1/2'],deep:9,reset:true,kept:true});
 eq('Пачка 3 №1: Ø 5 — в настоящем размере, размеры до центра (конец линии — в центре), в центре «+»',await (async()=>{
  await open();
  return p.evaluate(()=>{const it=sDraft.manufacturingItems.find(i=>i.id==='mi-h');it.diameter='5';it.x=24;it.y=18;render();
   const T=shapeDrawnPreviewTransform(shapeDraftResult()),c=shapeAt(T,[24,18]),mk=[...document.querySelectorAll('#shapeLivePreview .shape-mi-marker.hole')][0],ci=mk.querySelector('circle.shape-feature');
   const ends=['h','v'].map(ax=>{const l=document.querySelector('#shapeLivePreview [data-layout-key="mi-h:'+ax+'|line"] line[marker-start]');return [+l.getAttribute('x1'),+l.getAttribute('y1'),+l.getAttribute('x2'),+l.getAttribute('y2')];});
   const near=(a,b)=>Math.abs(a-b)<.6;
   return {r:Math.abs(+ci.getAttribute('r')-2.5*T.sc)<.6,fill:getComputedStyle(ci).fill,cross:!!mk.querySelector('.shape-hole-center'),toCenter:near(ends[0][2],c[0])||near(ends[0][0],c[0]),vToCenter:near(ends[1][3],c[1])||near(ends[1][1],c[1])};});
 })(),{r:true,fill:'none',cross:true,toCenter:true,vToCenter:true});
 eq('B5: тройка отверстий у угла стекла 77 × 36 (88697) — числа 5 1/2, 4 1/2, 6, 12 и подпись 3 × Ø 1/2 не стоят друг на друге',await (async()=>{
  await open();
  return p.evaluate(()=>{sDraft.w='77';const it=sDraft.manufacturingItems.find(i=>i.id==='mi-h');Object.assign(it,{diameter:'1/2',x:5.5,y:4.5,count:3,verticalSpacing:'6',horizontalSpacing:'12',horizontalDirection:'right'});render();
   const T=[...document.querySelectorAll('#shapeLivePreview .shape-mi-marker.hole text')].map(x=>({t:x.textContent.trim(),b:x.getBoundingClientRect()})).filter(x=>x.t&&x.b.width),bad=[];
   T.forEach((x,i)=>T.slice(i+1).forEach(y=>{if(x.b.left<y.b.right-1&&x.b.right>y.b.left+1&&x.b.top<y.b.bottom-1&&x.b.bottom>y.b.top+1)bad.push(x.t+' / '+y.t);}));
   return {texts:T.map(x=>x.t).sort(),bad};});
 })(),{texts:['12','3 × Ø 1/2','4 1/2','5 1/2','6'],bad:[]});
 /* D3 (план правок 15.12): Ø одного диаметра подписан один раз; другая группа — буква A у каждого и «A: 2 × Ø 5/8»;
    одиночное — «Ø 3/4», как было. Hole Ø labels → Each hole (шестерёнка) — у каждого, как раньше. */
 eq('D3: подписи Ø сгруппированы строкой у центра стекла (не на отверстиях) — 5 × Ø 1/2, A: 2 × Ø 5/8 и A у отверстий, Ø 3/4; Each hole — у каждого',await (async()=>{
  await open();
  return p.evaluate(()=>{sDraft.w='60';sDraft.h='40';
   const H=(id,x,y,d,o)=>shapeNormalizeManufacturingItem(Object.assign({id,type:'hole',x,y,diameter:d},o||{}));
   sDraft.manufacturingItems=[H('h1',6,6,'1/2'),H('h2',54,6,'1/2'),H('h3',20,30,'1/2',{count:3,verticalSpacing:'4',horizontalSpacing:'8',horizontalDirection:'right'}),H('h4',40,15,'5/8'),H('h5',48,15,'5/8'),H('h6',30,20,'3/4')];render();
   const labels=()=>[...document.querySelectorAll('#shapeLivePreview .shape-mi-marker.hole text, #shapeLivePreview .shape-hole-legend text')].map(x=>x.textContent.trim()).filter(t=>/Ø|^[A-Z]$/.test(t)).sort();
   const group=labels(),leg=document.querySelector('#shapeLivePreview .shape-hole-legend'),box=leg&&leg.getBBox(),
         inside=!!box&&box.width>0&&[...document.querySelectorAll('#shapeLivePreview .shape-mi-marker.hole circle')].every(c=>{const r=c.getBBox();return r.x+r.width<box.x||r.x>box.x+box.width||r.y+r.height<box.y||r.y>box.y+box.height;});
   setShapeDrawStyle('holeLabels','each');const each=labels(),legEach=!!document.querySelector('#shapeLivePreview .shape-hole-legend');shapeDrawStyleReset();
   return {group,clear:inside,each,legEach};});
 })(),{group:['5 × Ø 1/2','A','A','A: 2 × Ø 5/8','Ø 3/4'],clear:true,each:['3 × Ø 1/2','Ø 1/2','Ø 1/2','Ø 3/4','Ø 5/8','Ø 5/8'],legEach:false});
 eq('Пачка 3 №3–№4: палитра кромок своя (A–D), размеры Fabrication — графит без красного, наконечник графит в единицах листа; чертёж — светлый лист и в тёмной теме',await (async()=>{
  await open();
  return p.evaluate(()=>{const svg=document.querySelector('#shapeLivePreview svg'),m=svg.querySelector('marker#shapeMiDimArrow');
   const dimLine=svg.querySelector('[data-layout-key="mi-h:h|line"] line[marker-start]'),dim=getComputedStyle(dimLine).stroke;
   document.documentElement.dataset.theme='dark';render();const dark=document.querySelector('#shapeLivePreview').classList.contains('gf-light')&&getComputedStyle(document.querySelector('#shapeLivePreview')).getPropertyValue('--surface').trim();document.documentElement.dataset.theme='';render();
   return {edges:['A','B','C','D'].map(k=>SHAPE_EDGE_HEX[k]),red:/#d92d20|#b42318/i.test(svg.outerHTML),arrow:[m.querySelector('path').getAttribute('fill'),m.getAttribute('markerUnits'),m.getAttribute('markerWidth')],dim,dark};});
 })(),{edges:['#153470','#6e4a19','#4e274b','#034a2e'],red:false,arrow:['#2f3a45','userSpaceOnUse','9'],dim:'rgb(47, 58, 69)',dark:'#ffffff'});
 eq('Пачка 3 №2: On the drawing — Name | Sizes; Sizes у своего выреза ARC: ширина 6, глубина 4 5/8, R 3 (из контура); сохраняется; на картинке шаблона — R 3',await (async()=>{
  await open();
  return p.evaluate(()=>{const it=sDraft.manufacturingItems.find(i=>i.id==='mi-g');it.edge='bottom';it.distance=20;
   const pts=[[0,0],[0,1.625]].concat(shapeHwArcPts([3,1.625],3,Math.PI,0).slice(1,-1),[[6,1.625],[6,0]]);it.model='arc';it.cut=shapeHwOwnNormalize({type:'own',pts});it.libCut=JSON.parse(JSON.stringify(it.cut));
   sManufacturingSelected='mi-g';render();const btn=t=>[...document.querySelectorAll('[data-hw-template="mi-g"] .shape-hw-show button')].find(b=>b.textContent===t);
   const before=btn('Name').classList.contains('on');btn('Sizes').click();
   const txt=k=>{const g=document.querySelector('#shapeLivePreview [data-layout-key="'+k+'"]');return g&&g.textContent.trim();};
   const notes=[...document.querySelectorAll('#shapeLivePreview .shape-mi-size-note')].map(t=>t.textContent);
   return {before,on:sDraft.manufacturingItems.find(i=>i.id==='mi-g').onDrawing,w:txt('mi-g:sw'),d:txt('mi-g:sd'),notes,
    saved:normalizeShapeDef(JSON.parse(JSON.stringify(sDraft))).manufacturingItems.find(i=>i.id==='mi-g').onDrawing,
    tpl:[...document.querySelectorAll('[data-hw-template="mi-g"] .shape-hw-pic text')].map(t=>t.textContent).filter(t=>/^R /.test(t))};});
 })(),{before:true,on:'sizes',w:'6',d:'4 5/8',notes:['R 3'],saved:'sizes',tpl:['R 3']});
 eq('G1: Hide у размера и подписи отверстия уносит и их линии — отвод подписи Ø и выносную от продолженной кромки, на печатном листе тоже',await p.evaluate(()=>{
  cancelShapeEdit();tab='configurators';openShapeNew('parallelogram');sDraft.w='60';sDraft.h='36';sDraft.thickness='10';
  const mk=(id,x,y,d)=>shapeNormalizeManufacturingItem({id,type:'hole',x,y,diameter:d,hRef:'left',vRef:'bottom'});
  sDraft.manufacturingItems=[mk('h1',6,6,'1/2'),mk('h2',30,6,'3/4'),mk('h3',12,30,'1')];sDraft=normalizeShapeDef(sDraft);
  const sheet=()=>{const s=shapeDrawnProductionSvg(shapeDraftResult(),false,{sheet:true});return {leader:(s.match(/shape-mi-hole-leader/g)||[]).length,dia:(s.match(/>Ø [^<]*</g)||[]).length};};
  const T=shapeDrawnPreviewTransform(shapeDraftResult()),pos={hDim:{ext:[0,6],foot:[-4,6]},vDim:{ext:[6,0],foot:[6,-4]}};
  const ext=()=>(shapeRefExtSvg(T,pos,'h1').match(/shape-ref-ext/g)||[]).length;
  const before={...sheet(),ext:ext()};
  sDraft.drawingLayout={};['h1','h2','h3'].forEach(id=>{sDraft.drawingLayout[id+':h']={hide:true};sDraft.drawingLayout[id+':v']={hide:true};sDraft.drawingLayout['feat:'+id+':dia']={hide:true};});
  const after={...sheet(),ext:ext(),holes:(shapeDrawnProductionSvg(shapeDraftResult(),false,{sheet:true}).match(/class='shape-feature'/g)||[]).length};
  cancelShapeEdit();return {before,after};
 }),{before:{leader:3,dia:3,ext:2},after:{leader:0,dia:0,ext:0,holes:3}});
};
