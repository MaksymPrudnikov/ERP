/* Работы с чертежа клиента (владелец, 22–23.12.2026): вырез внутри DXF грузится как в файле; нотч, полуотверстие и вырез программа находит
   и предлагает, в Services они идут по кнопке; имя одно на чертеже, в списке, в счёте и в маршруте. */
module.exports=async function({page,eq}){
 console.log('found-works');const t=await page();
 await require('./optimization-fixture')(t.p);
 await t.p.evaluate(()=>{
  const L=(a,b)=>['0','LINE','8','0','10',a[0],'20',a[1],'11',b[0],'21',b[1]],A=(c,r,a,z)=>['0','ARC','8','0','10',c[0],'20',c[1],'40',r,'50',a,'51',z],C=(x,y,r)=>['0','CIRCLE','8','0','10',x,'20',y,'40',r],deg=(c,q)=>Math.atan2(q[1]-c[1],q[0]-c[0])*180/Math.PI,poly=q=>q.map((x,i)=>L(x,q[(i+1)%q.length]));
  const doc=e=>['0','SECTION','2','HEADER','9','$INSUNITS','70','1','0','ENDSEC','0','SECTION','2','ENTITIES'].concat(...e,['0','ENDSEC','0','EOF']).join('\n')+'\n';
  const box=[[0,0],[60,0],[60,48],[0,48]],win=[L([13.5,2],[17.5,2]),A([17.5,2.5],.5,270,0),L([18,2.5],[18,6.5]),A([17.5,6.5],.5,0,90),L([17.5,7],[13.5,7]),A([13.5,6.5],.5,90,180),L([13,6.5],[13,2.5]),A([13.5,2.5],.5,180,270)];
  /* Рейлинг, как у клиента: правый нижний угол снят ступенью 2 1/4, внутри R 1/2, на внутренней кромке — полуотверстие Ø 7/8. */
  const B=[97.8125,38.375],k=Math.hypot(.6293,.7772),u=[.6293/k,.7772/k],n=[-u[1],u[0]],at=(s,v)=>[B[0]-u[0]*s+n[0]*v,B[1]-u[1]*s+n[1]*v],q1=at(35.5,0),q2=at(35.5,1.75),q3=at(36,2.25),mc=at(36,1.75),e0=[q3[0]-u[0]*q3[1]/u[1],0],go=s=>[e0[0]+u[0]*s,u[1]*s],hs=go(3.5625),he=go(4.4375),hc=go(4);
  window.fwDxf={plain:doc(poly(box)),cut:doc([...poly(box),...win,C(13.5,2.5,.375),C(17.5,2.5,.375),C(17.5,6.5,.375),C(13.5,6.5,.375),C(30,30,.5)]),cross:doc([...poly(box),...win,C(18,4,.5)]),
   rail:doc([L([0,0],e0),L(e0,hs),A(hc,.4375,deg(hc,he),deg(hc,hs)),L(he,q3),A(mc,.5,deg(mc,q2),deg(mc,q3)),L(q2,q1),L(q1,B),L(B,[96.4,39.4375]),L([96.4,39.4375],[29,39.4375]),L([29,39.4375],[0,0]),...[...Array(8)].map((_,i)=>C(20+i*5,20,.4375))]),
   slot:doc(poly([[0,0],[10,0],[10,3],[16,3],[16,0],[60,0],[60,48],[0,48]])),steps:doc(poly([[0,0],[60,0],[60,30],[55,30],[55,40],[50,40],[50,48],[0,48]])),chamfer:doc(poly([[0,0],[60,0],[60,46],[58,48],[0,48]])),big:doc(poly([[0,0],[60,0],[60,30],[40,30],[40,48],[0,48]])),
   /* Из набора 151 чертежа (23.12.2026): круглое стекло, «ключ», радиус мелкими отрезками, вырез вплотную к кромке. */
   ring:doc((()=>{const g=1/36,a=2*Math.asin(g),d=a*180/Math.PI;return [A([18,18],18,90+d,90-d+360),A([18,36],1,180+d/2,360-d/2)];})()),
   key:doc([L([0,0],[18,0]),L([18,0],[18,1.6]),A([18.375,2.25],.75,300,240),L([18.75,1.6],[18.75,0]),L([18.75,0],[60,0]),L([60,0],[60,48]),L([60,48],[0,48]),L([0,48],[0,0])]),
   fine:doc(poly([[0,0],[19.5,0]].concat([...Array(15)].map((_,i)=>{const g=Math.PI*(1-(i+1)/16);return [20+.5*Math.cos(g),.5*Math.sin(g)];}),[[20.5,0],[60,0],[60,48],[0,48]]))),
   /* Косой и кривой вырез (владелец, 23.12.2026): повёрнутый 12 × 6, трапеция с R 1/2, выемка-дуга снизу, эллипс. */
   tilt:doc([...poly(box),...poly([[-6,-3],[6,-3],[6,3],[-6,3]].map(q=>[30+q[0]*Math.cos(Math.PI/6)-q[1]*.5,20+q[0]*.5+q[1]*Math.cos(Math.PI/6)]))]),
   trap:doc([...poly([[0,0],[60,0],[84,38],[24,38]]),...poly([[30,10],[46,10],[42,22],[34,22]])]),
   oval:doc([...poly(box),['0','ELLIPSE','8','0','10',30,'20',20,'11',7,'21',0,'40',.5,'41',0,'42',2*Math.PI]]),
   door:doc((()=>{const hc=y=>[L([0,y+1.25],[1.75,y+1.25]),L([1.75,y+1.25],[1.75,y-1.25]),L([1.75,y-1.25],[0,y-1.25])];return [L([0,0],[32,0]),L([32,0],[32,35.5]),A([32,36],.5,90,270),L([32,36.5],[32,78]),L([32,78],[0,78]),L([0,78],[0,70]),...hc(68.75),L([0,67.5],[0,10.5]),...hc(9.25),L([0,8],[0,0])];})()),
   touch:doc([...poly(box),...poly([[10,0],[16,0],[16,3],[10,3]])])};
  window.fwDef=k=>{const r=shapeParseFusionDxf(fwDxf[k]);if(!r.ok)return r.error;const s=newShapeDef('rectangle');s.source={kind:'dxf',fileName:'x.dxf',fileSize:10,uploadedAt:'2026-12-23T00:00:00Z',preview:r.preview};s.w=String(r.preview.width16/16);s.h=String(r.preview.height16/16);s.notchCut='chord';return normalizeShapeDef(s);};
  window.fwDef2=P=>{fwDxf.tmp=doc(poly(P));return fwDef('tmp');};
  window.fwFind=k=>{const d=fwDef(k);if(typeof d==='string')return d;const all=shapeFoundWorks(d);return all.map(w=>w.name+(w.n>1?' × '+w.n:'')+' · '+w.where+' · '+shapeFoundHow(w,all));};
  /* Загрузка настоящей кнопкой файла: форма открыта у строки заказа. */
  window.fwOpen=(type,lam)=>{oqReset();const id=oqOrder(oqCustomer({legalName:'Found Co'}));salesOrderEdit(id);soDraft.lines=soDraft.lines.slice(0,1);salesSetUnitType(type||'single');const l=soDraft.lines[0],m=salesMakeupById(soDraft,l.makeupId),g=glassProductByCode('6CLEAR');l.qty=1;soDraft.customerPo='P1';
   m.panes.forEach(q=>{if(lam){q.category='laminated';['outer','inner'].forEach(k=>Object.assign(q.laminated[k],{glassProductId:g.id,thicknessMm:6}));}else Object.assign(q,{glassProductId:g.id,thicknessMm:6});});m.panes=m.panes.map((q,i)=>normalizeSalesPane(q,i));tab='sales';salesOrderConfigureShape(0);return l;};
  window.fwLoad=k=>new Promise(done=>{const was=alert;window.alert=m=>{window.alert=was;done(m);};shapeAttachDxf({files:[new File([fwDxf[k]],'client.dxf')],value:''});setTimeout(()=>{window.alert=was;done('');},700);});
  window.fwRows=()=>salesLineChargeRows(soDraft.lines[0]).filter(r=>/FEATURE/.test(r.key)).map(r=>[r.label,r.basis,r.catalogRate]);
  window.fwRoute=()=>{const l=soDraft.lines[0],s=salesShapeByRef(l.shapeRef);return salesPrintRoute(l,soDraft,s,ShapeModule.compute(s)).lites.map(x=>x.stations.filter(y=>/^(CNC|DRILL)$/.test(y.code)).map(y=>y.code+' '+y.items.join(' + ')).join(' > '));};
 });
 eq('поиск: полуотверстие и нотч рейлинга, паз, две ступени, вырез; срез угла — не работа; полуотверстие на круглом стекле и из мелких отрезков, «ключ»; круг поперёк выреза и вырез вплотную к кромке — отказ словами',await t.p.evaluate(()=>['rail','slot','steps','cut','plain','chamfer','cross','ring','key','fine','touch','tilt','trap','oval'].map(fwFind)),[
  ['Half hole Ø 7/8 · Right side · cnc','Notch 13 7/8 × 2 1/4 · Bottom right corner · cnc'],['Notch 6 × 3 · Bottom side · cnc'],['Notch 10 × 5 · Top right corner · cnc','Notch 8 × 5 · Top right corner · cnc'],['Cutout 5 × 5 · R 1/2 · Inside the glass · cnc'],[],[],
  'DXF has lines crossing at an inner cutout near X 18″, Y 4″. Join them into one outline and load the file again.',
  ['Half hole Ø 2 · Top side · drill'],['Notch 1 1/2 × 3 · Bottom side · cnc'],['Half hole Ø 1 · Bottom side · drill'],'DXF has an inner cutout that touches the glass edge near X 10″, Y 0″. Draw it as part of the outline and load the file again.',
  ['Cutout 12 × 6 · Inside the glass · cnc'],['Cutout 16 × 12 · Inside the glass · cnc'],['Cutout 14 × 7 · Inside the glass · cnc']]);
 eq('косой вырез на чертеже: расстояния от центра под 90° к двум ближним сторонам стекла (владелец, 23.12.2026) и длина каждой стороны; прямому длины сторон не нужны',await t.p.evaluate(async()=>{
  const see=async k=>{fwOpen();await fwLoad(k);return [...document.querySelectorAll('.shape-found-dims text')].map(x=>x.textContent);},out={trap:await see('trap'),tilt:await see('tilt'),cut:await see('cut')};sEdit=null;sDraft=null;salesBridge=null;return out;
 }),{trap:['16','23 9/16','16','12 5/8','8','12 5/8'],tilt:['20','30'],cut:['4 1/2','15 1/2']});
 eq('DXF с вырезом: контур и вырез — как в файле, кружки углов — часть выреза, стол режет только снаружи; Finished DXF несёт вырез; фигура на кромке — вырез едет с ней, ключ прежний; числа сторон прячутся только у мелкой выемки, у L-стекла остаются',await t.p.evaluate(()=>{
  const d=fwDef('cut'),r=ShapeModule.dxfProductionResult(d),c=r.featureGeometry.cutouts[0],k=shapeFoundWorks(d)[0].key,slot=fwDef('slot'),k1=shapeFoundWorks(slot).map(w=>w.key);
  const holes=shapeParseFusionDxf(fwDxf.cut).holes.length,inner=['rail','big','slot'].map(q=>shapeFoundInnerEdges(fwDef(q)).length);shapeLaySet(d,'edge',1);shapeLaySet(slot,'edge',7);const t=shapeDxfCutouts(d)[0];
  return {valid:r.valid,box:[c.x,c.y,c.width,c.height,c.cornerRadius],holes,cut:[r.cutting.points.length,r.cutting.cutouts.length],inner,file:/CUTOUTS/.test(ShapeModule.finishedDxf(r)),turned:[t.x,t.y,t.width,t.height].map(v=>+v.toFixed(3)),same:shapeFoundWorks(d)[0].key===k&&shapeFoundWorks(slot).map(w=>w.key).join()===k1.join(),moved:slot.source.lay.edge};
 }),{valid:true,box:[13,2,5,5,.5],holes:1,cut:[4,0],inner:[1,0,0],file:true,turned:[2,42,5,5],same:true,moved:7});
 eq('загрузили файл — открыта рамка Found с номерами и ценой; Add — в Services и в маршрут, рамки больше нет; чертёж зовёт работу тем же именем, числа выемки не повторяет',await t.p.evaluate(async()=>{
  fwOpen();const said=await fwLoad('rail'),txt=q=>[...document.querySelectorAll(q)].map(x=>x.textContent.trim()),out={said,tab:sWorkspaceTab,rows:txt('.shape-found-size b'),how:[...document.querySelectorAll('.shape-found-row select')].map(s=>s.selectedOptions[0].textContent),price:txt('.shape-found-price').concat(txt('[data-found-add]')),badges:txt('svg text.num'),before:fwSvg()};
  function fwSvg(){const x=[...document.querySelectorAll('.shape-found-mark text,.shape-metric-length')].map(q=>q.textContent);return {name:x.filter(q=>/NOTCH/.test(q)),inner:x.includes('2 1/4')};}
  document.querySelector('[data-found-add]').click();out.after={panel:!!document.querySelector('[data-found]'),list:txt('.shape-found-list .shape-found-size b'),svg:fwSvg().name};
  saveShape();out.charge=fwRows();out.route=fwRoute();const h=salesLineDrawing(soDraft.lines[0],null,null,soDraft).html;out.print=['HALF HOLE Ø 7/8','NOTCH 13 7/8 × 2 1/4','8 × Ø 7/8','chord'].map(q=>h.includes(q));out.save=salesFoundWarnings(soDraft);return out;
 }),{said:'DXF loaded. 8 holes were found in the file.',tab:'cutout',rows:['8 pcs · Ø 7/8','Ø 7/8','13 7/8 × 2 1/4'],how:['Half hole CNC','Notch CNC'],price:['$40','$15','$15','Add 10 to Services · $70'],badges:['1','2'],before:{name:['NOTCH 13 7/8 × 2 1/4'],inner:false},
  after:{panel:false,list:['Ø 7/8','13 7/8 × 2 1/4'],svg:['NOTCH 13 7/8 × 2 1/4']},charge:[['Half hole Ø 7/8',1,15],['CNC notch',1,15]],route:['CNC HALF HOLE Ø 7/8 + NOTCH 13 7/8 × 2 1/4 > DRILL 8 × HOLE Ø 7/8'],print:[true,true,true,false],save:[]});
 eq('выбор человека: галочка снята и другой способ; Not now ничего не добавляет, Save спрашивает; × в Services и смена способа; ламинат — за два стекла',await t.p.evaluate(async()=>{
  const out={};fwOpen();await fwLoad('rail');const q=s=>document.querySelector(s),row=i=>document.querySelectorAll('.shape-found-row')[i];
  const sel=row(1).querySelector('select');sel.value='drill';sel.dispatchEvent(new Event('change',{bubbles:true}));const c=row(2).querySelector('input');c.checked=false;c.dispatchEvent(new Event('change',{bubbles:true}));q('[data-found-add]').click();
  saveShape();out.picked=[fwRows(),fwRoute(),salesFoundWarnings(soDraft)];
  fwOpen();await fwLoad('slot');q('[data-found-later]').click();const later=!!q('.shape-found.later');saveShape();out.later=[later,fwRows(),salesFoundWarnings(soDraft)];
  out.bare=['NOTCH 6 × 3','13','47'].map(x=>salesLineDrawing(soDraft.lines[0],null,null,soDraft).html.includes('>'+x+'<'));
  salesOrderConfigureShape(0);sWorkspaceTab='cutout';render();q('[data-found-add]').click();saveShape();const key=salesLineChargeRows(soDraft.lines[0]).find(r=>/notch/.test(r.key)).key;out.x=[fwRows(),salesRemoveShapeCharge(soDraft.lines[0].id,key),fwRows()];
  fwOpen('single',true);await fwLoad('cut');q('[data-found-add]').click();saveShape();out.lam=[fwRows(),fwRoute()];sEdit=null;sDraft=null;salesBridge=null;return out;
 }),{picked:[[['Half hole Ø 7/8',1,5]],['DRILL 8 × HOLE Ø 7/8 + HALF HOLE Ø 7/8'],[]],later:[true,[],['Line 1 · Kitchen: Notch 6 × 3']],bare:[true,true,true],x:[[['CNC notch',1,15]],true,[]],lam:[[['Cutout',2,15]],['CNC INTERNAL CUTOUT 5 × 5 · R 1/2 > DRILL HOLE Ø 1','CNC INTERNAL CUTOUT 5 × 5 · R 1/2 > DRILL HOLE Ø 1']]});
 /* Клемма, петля или нотч (владелец, 23.12.2026): в файле одни линии — вид по размеру из библиотеки, решает человек; слово одно. */
 eq('все вырезы библиотеки в угле и на кромке узнаются: петли — Hinge, PH20 — Patch',await t.p.evaluate(()=>{
  const out={},glass=[[0,0],[36,0],[36,80],[0,80]];
  DB.hardwareModel.filter(m=>m.cutout&&m.cutout.type!=='holes').forEach(m=>{
   const at=shapeHwCutAtCorner(m.cutout),cuts=shapeHwCutShapesAt(m.cutout,at?{x:0,y:80,tx:1,ty:0,nx:0,ny:-1}:{x:0,y:30,tx:0,ty:1,nx:1,ny:0}).filter(c=>!c.hole).map(c=>c.pts),g=shapeHwGlassMinus(glass,cuts);
   const P=g.ok&&g.loops[0],d=P&&fwDef2(P),w=d&&typeof d!=='string'?shapeFoundWorks(d):[],k=m.kind+' → '+(w.length?w.map(x=>salesFoundSuggest(x,w)).join():typeof d==='string'?d:'нет '+m.name+' '+g.ok);out[k]=(out[k]||0)+1;});
  return out;
 }),{'patch → patch':1,'hinge → hinge':25});
 eq('две петли — одной строкой и одним выбором; размеры на кромке до середины выемки, у полуотверстия тоже; сменил на Clamp — имя на чертеже, цена, счёт и маршрут те же',await t.p.evaluate(async()=>{
  const q=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)].map(x=>x.textContent),dims=()=>all('.shape-metric-length'),kinds=()=>[...document.querySelectorAll('.shape-found-row select')].map(s=>s.selectedOptions[0].textContent),marks=()=>all('.shape-found-mark text').filter(x=>/[A-Z]{4}/.test(x)),out={};
  fwOpen();await fwLoad('door');out.first=[kinds(),all('.shape-found-size b'),all('.shape-found-price'),marks(),dims()];
  const s=document.querySelectorAll('.shape-found-row select')[1];s.value='clamp';s.dispatchEvent(new Event('change',{bubbles:true}));out.clamp=[kinds(),all('.shape-found-price'),marks(),q('[data-found-add]').textContent];
  q('[data-found-add]').click();out.menu=(SHAPE_LAYOUT_EDIT['in:litedxf:edge:'+Object.keys(SHAPE_LAYOUT_EDIT).map(k=>/^in:litedxf:edge:(.+)$/.exec(k)).filter(m=>m&&SHAPE_LAYOUT_EDIT[m[0]].sharp).map(m=>m[1])[0]]||{extra:[]}).extra.map(x=>x[0]);
  saveShape();out.saved=[fwRows(),fwRoute()];sEdit=null;sDraft=null;salesBridge=null;return out;
 }),{first:[['Half hole drill','Hinge'],['Ø 1','2 pcs · 2 1/2 × 1 3/4'],['$5','$20'],['HINGE 2 1/2 × 1 3/4','HINGE 2 1/2 × 1 3/4'],['36','42','9 1/4','59 1/2','9 1/4','HALF HOLE Ø 1']],
  clamp:[['Half hole drill','Clamp'],['$5','$10'],['CLAMP 2 1/2 × 1 3/4','CLAMP 2 1/2 × 1 3/4'],'Add 3 to Services · $15'],menu:['centre','edge'],saved:[[['Half hole Ø 1',1,5],['Clamp',2,5]],['DRILL HALF HOLE Ø 1 + 2 × CLAMP 2 1/2 × 1 3/4']]});
 eq('отверстия файла — первой строкой рамки: до Add на чертеже и в Finished DXF стоят, в счёте, маршруте и требованиях нет, Save спрашивает; Add — в счёт; снята галочка — круг уходит с чертежа',await t.p.evaluate(async()=>{
  const out={},q=s=>document.querySelector(s),holes=()=>salesLineChargeRows(soDraft.lines[0]).filter(r=>/^MI:hole/.test(r.key)).map(r=>r.basis),shape=()=>salesShapeByRef(soDraft.lines[0].shapeRef),
   see=()=>{const s=shape(),r=ShapeModule.compute(s),h=salesLineDrawing(soDraft.lines[0],null,null,soDraft).html;return [holes(),/\d × HOLE Ø 7\/8/.test(fwRoute().join()),r.requirements.filter(x=>/Hole/.test(x.operation)&&!/Half/.test(x.operation)).length,h.includes('>8 × Ø 7/8<')];},file=()=>{const r=ShapeModule.dxfProductionResult(sDraft);return shapeHwGlassCuts(r.points,[]).holes.length;};
  fwOpen();await fwLoad('rail');out.cards=document.querySelectorAll('.shape-mi-card').length;out.file=file();q('[data-found-later]').click();out.later=q('.shape-found.later b').textContent;saveShape();out.before=see();out.ask=salesFoundWarnings(soDraft);
  salesOrderConfigureShape(0);sWorkspaceTab='cutout';render();q('[data-found-add]').click();saveShape();out.added=see();out.left=salesFoundWarnings(soDraft);
  fwOpen();await fwLoad('rail');const c=q('[data-found-hole] input');c.checked=false;c.dispatchEvent(new Event('change',{bubbles:true}));out.button=q('[data-found-add]').textContent;q('[data-found-add]').click();saveShape();out.off=see();sEdit=null;sDraft=null;salesBridge=null;return out;
 }),{cards:0,file:8,later:'10 found in the drawing, not in Services',before:[[],false,0,true],ask:['Line 1 · Kitchen: Half hole Ø 7/8, Notch 13 7/8 × 2 1/4, Hole Ø 7/8 × 8'],added:[[8],true,8,true],left:[],button:'Add 2 to Services · $30',off:[[],false,0,false]});
 eq('отверстий больше шести: строка «8 × Ø 7/8» внутри стекла, размеры — у выбранного на экране и с Show на печати',await t.p.evaluate(async()=>{
  fwOpen();await fwLoad('rail');const h=shapeManufacturingItems()[2],svg=()=>[...document.querySelectorAll('.shape-hole-legend text')][0],near=()=>[...document.querySelectorAll('.shape-dim-chain,.shape-point-dim,.shape-mi-dim')].length,out={},html=()=>document.querySelector('.shape-preview svg,.shape-drawing svg,svg[aria-label]')?1:0;
  const L=svg(),box=shapeAt(shapeProductionDrawingFrame({points:sDraft.source.preview.points,definition:sDraft,geometry:{}},{}),[0,0]);out.legend=[L.textContent,+L.getAttribute('x')>150&&+L.getAttribute('y')>60];
  const count=()=>[...document.querySelectorAll('svg text')].filter(x=>x.textContent===shapeDrawingDim16(20)).length;out.off=count();shapeMiSelect(String(h.id));out.on=count();out.ring=document.querySelectorAll('circle.pick').length;
  out.button=[...document.querySelectorAll('.shape-dim-control button')].slice(0,1).map(b=>b.textContent);shapeFabDimToggle(h.id,'v');shapeMiSelect('');saveShape();
  const p=salesLineDrawing(soDraft.lines[0],null,null,soDraft).html;out.print=(p.match(/>20</g)||[]).length;return out;
 }),{legend:['8 × Ø 7/8',true],off:0,on:1,ring:1,button:['Show'],print:1});
 eq('found-works: без ошибок страницы',t.errs,[]);await t.c.close();
};
