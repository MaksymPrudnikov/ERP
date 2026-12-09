/* Размеры раскладки (Muntin bar) на чертеже цеха — подписи чертежа (владелец, 08.12.2026: «всё двигается и размеры тоже
   уменьшаются, как и в других видах настройки чертежа, и чтобы двигать можно было везде и всюду»; картинки: сетка 3 × 5
   на 32 1/2 × 87 — «7 7/16″» на «13 7/8″», ряд посередине, «выше 10 1/8 не поднять»).
   Числа в свету не стоят друг на друге и на барах, ряд ширин — в верхнем ряду клеток; мышь ведёт размер без предела
   −4…12 (drawingLayout, как у подписей); A− / A+ / ↻ / Hide / Reset — меню подписи; старые −/+ (sDraft.dims)
   переезжают при первой правке; в отпечаток ревизии оформление не входит. Нажатие — как у человека, 90 мс. */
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

 eq('мышью: размер в свету — на 200 px вверх и запоминается (в drawingLayout, без предела −4…12); меню — A− A+ ↻ Hide Reset',await (async()=>{
  const [x,y]=await box(num);await p.mouse.move(x,y);await p.mouse.down();await p.waitForTimeout(90);
  for(let i=1;i<=10;i++){await p.mouse.move(x,y-i*20);await p.waitForTimeout(16);}await p.mouse.up();await p.waitForTimeout(200);
  return p.evaluate(()=>{const r=sDraft.drawingLayout['mb:cv1'],m=document.querySelector('#shapeLivePreview svg').getScreenCTM().a;
   return {dy:Math.round(r.dy*m/10)*10,dims:!!(sDraft.dims&&sDraft.dims['mb:cv1']),menu:[...document.querySelectorAll('#shapeLivePreview .shape-layout-menu .shape-dim-btn')].map(x=>x.textContent)};});
 })(),{dy:-200,dims:false,menu:['A−','A+','↻','Hide','Reset']});

 eq('A+ дважды, ↻, Hide — кружок «+», клик по нему возвращает, Reset — место по умолчанию; отпечаток ревизии тот же',await (async()=>{
  const fp=await p.evaluate(()=>shapeDraftResult().fingerprint);
  await btn('A+');await btn('A+');await btn('↻');const after=await p.evaluate(()=>{const r=sDraft.drawingLayout['mb:cv1'];return [r.scale,r.turn,r.dy<0];});
  await btn('Hide');const ghost=await p.locator('#shapeLivePreview .shape-layout-ghost[data-mb-dim="mb:cv1"]').count();
  const [gx,gy]=await box('#shapeLivePreview .shape-layout-ghost[data-mb-dim="mb:cv1"]');await press(gx,gy);
  const shown=await p.locator(num).count();await btn('Reset');
  return p.evaluate(([after,ghost,shown,fp])=>({after,ghost,shown,reset:(sDraft.drawingLayout||{})['mb:cv1']||null,fp:shapeDraftResult().fingerprint===fp}),[after,ghost,shown,fp]);
 })(),{after:[1.2,90,true],ghost:1,shown:1,reset:null,fp:true});

 eq('старый сдвиг −/+ (sDraft.dims) виден как раньше и при первой правке переезжает в drawingLayout; бары убрали — оформление их размеров уходит',await p.evaluate(()=>{
  sLayoutEdit=null;sDraft.drawingLayout={};sDraft.dims={'mb:cv2':{h:{off:2,turn:90}}};render();
  const g=document.querySelector('#shapeLivePreview [data-mb-dim="mb:cv2"]'),legacy=g.getAttribute('transform');
  shapeLayoutScale('mb:cv2',1);const moved=JSON.stringify(sDraft.drawingLayout['mb:cv2']),left=JSON.stringify(sDraft.dims||{});
  shapeLayoutSet('mb:rh3',30,0);setShapeMuntinSetup('verticalBars',0);setShapeMuntinSetup('horizontalBars',0);
  return {legacy,moved,left,pruned:Object.keys(sDraft.drawingLayout||{}).filter(k=>k.indexOf('mb:')===0)};
 }),{legacy:'translate(0 -28)',moved:'{"dy":-28,"turn":90,"scale":1.1}',left:'{}',pruned:[]});

 await open(2,5);
 eq('печатный лист: размеры раскладки там же, где на экране, без меню и кружков; лесенка печатается',await p.evaluate(()=>{
  shapeLayoutSet('mb:cv1',0,-60);shapeLayoutEntry('mb:cv2').scale=1.3;shapeLayoutEntry('mb:cv3').hide=true;render();
  const d=document.createElement('div');d.innerHTML=shapeDrawnProductionSvg(shapeDraftResult(),false,{sheet:true});
  const scr=document.querySelector('#shapeLivePreview [data-mb-dim="mb:cv1"]').getAttribute('transform');
  return {moved:(d.querySelector('[data-mb-dim="mb:cv1"]')||{getAttribute:()=>null}).getAttribute('transform')===scr,
   scale:/scale\(1\.3\)/.test((d.querySelector('[data-mb-dim="mb:cv2"] .shape-mb-num')||{getAttribute:()=>''}).getAttribute('transform')||''),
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
 eq('аудит подписей: меню вертикальной подписи кромки и панель размера отверстия — не на числе; кнопки меню — поверх листа; число раскладки не на размере фурнитуры',await p.evaluate(()=>{
  tab='configurators';openShapeNew('custom');sDraft.polygon=[[0,0],[0,85.1875],[32.4375,85.1875],[32.4375,0]].map((q,i)=>({id:'PV'+(i+1),x:String(q[0]),y:String(q[1])}));
  const mk=o=>shapeNormalizeManufacturingItem(Object.assign({id:shapeNewEntityId('mi-'),note:''},o));
  sDraft.manufacturingItems=[mk({type:'hinge',edge:'left',distance:'10'}),mk({type:'hinge',edge:'left',distance:'70'}),mk({type:'clamp',edge:'bottom',distance:'12'}),mk({type:'hole',x:'26',y:'40',diameter:'1/2'})];
  sDraft.features=[{id:'cut1',type:'cutout',x:'20',y:'45',width:'6',height:'9'}];sDraft.muntin=shapeNormalizeMuntin({enabled:true,productId:'mb058_white',verticalBars:1,horizontalBars:2});
  sDraft=normalizeShapeDef(sDraft);sView='production';render();
  const hit=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top,R=e=>e.getBoundingClientRect();
  const on=sel=>{const m=document.querySelector('#shapeLivePreview .shape-dim-menu');return m?[...m.querySelectorAll('.shape-dim-btn')].every(g=>{const r=R(g),e=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return e&&e.closest('.shape-dim-btn')===g;}):false;};
  shapeLayoutSelect('edge:E:PV1');const edge=document.querySelector('#shapeLivePreview [data-layout-key="edge:E:PV1"]'),edgeOk=!hit(R(edge),R(document.querySelector('#shapeLivePreview .shape-layout-menu'))),edgeTop=on();
  sLayoutEdit=null;const hole=shapeManufacturingItems().find(x=>x.type==='hole');shapeSelectDim(hole.id,'h');
  const ht=document.querySelector('#shapeLivePreview g.shape-mi-prod-dims.active text'),holeOk=!!ht&&!hit(R(ht),R(document.querySelector('#shapeLivePreview .shape-dim-menu'))),holeTop=on();
  sDimEdit=null;render();
  const mb=[...document.querySelectorAll('#shapeLivePreview [data-mb-dim] .shape-mb-num text')].map(R),hw=[...document.querySelectorAll('#shapeLivePreview g.shape-mi-prod-dims:not([data-mb-dim]) text')].map(R);
  return {edgeOk,edgeTop,holeOk,holeTop,mbOnHardware:mb.some(a=>hw.some(b=>hit(a,b)))};
 }),{edgeOk:true,edgeTop:true,holeOk:true,holeTop:true,mbOnHardware:false});
 await p.evaluate(()=>{cancelShapeEdit();});
};
