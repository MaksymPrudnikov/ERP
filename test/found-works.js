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
  /* Save revision с неучтённым спрашивает (v5.436): «Save without them». */
  window.fwBare=()=>{saveShape();if(!salesDialog)throw new Error('no question');salesDialogChoose(1);};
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
  fwOpen();await fwLoad('slot');q('[data-found-later]').click();const later=!!q('.shape-found.later');fwBare();out.later=[later,fwRows(),salesFoundWarnings(soDraft)];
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
  fwOpen();await fwLoad('rail');out.cards=document.querySelectorAll('.shape-mi-card').length;out.file=file();q('[data-found-later]').click();out.later=q('.shape-found.later b').textContent;fwBare();out.before=see();out.ask=salesFoundWarnings(soDraft);
  salesOrderConfigureShape(0);sWorkspaceTab='cutout';render();q('[data-found-add]').click();saveShape();out.added=see();out.left=salesFoundWarnings(soDraft);
  fwOpen();await fwLoad('rail');const c=q('[data-found-hole] input');c.checked=false;c.dispatchEvent(new Event('change',{bubbles:true}));out.button=q('[data-found-add]').textContent;q('[data-found-add]').click();saveShape();out.off=see();sEdit=null;sDraft=null;salesBridge=null;return out;
 }),{cards:0,file:8,later:'10 found in the drawing, not in Services',before:[[],false,0,true],ask:['Line 1 · Kitchen: Half hole Ø 7/8, Notch 13 7/8 × 2 1/4, Hole Ø 7/8 × 8'],added:[[8],true,8,true],left:[],button:'Add 2 to Services · $30',off:[[],false,0,false]});
 eq('отверстий больше шести: строка «8 × Ø 7/8» внутри стекла, размеры — у выбранного на экране и с Show на печати',await t.p.evaluate(async()=>{
  fwOpen();await fwLoad('rail');const h=shapeManufacturingItems()[2],svg=()=>[...document.querySelectorAll('.shape-hole-legend text')][0],near=()=>[...document.querySelectorAll('.shape-dim-chain,.shape-point-dim,.shape-mi-dim')].length,out={},html=()=>document.querySelector('.shape-preview svg,.shape-drawing svg,svg[aria-label]')?1:0;
  const L=svg(),box=shapeAt(shapeProductionDrawingFrame({points:sDraft.source.preview.points,definition:sDraft,geometry:{}},{}),[0,0]);out.legend=[L.textContent,+L.getAttribute('x')>150&&+L.getAttribute('y')>60];
  const count=()=>[...document.querySelectorAll('svg text')].filter(x=>x.textContent===shapeDrawingDim16(20)).length;out.off=count();shapeMiSelect(String(h.id));out.on=count();out.ring=document.querySelectorAll('circle.pick').length;
  out.button=[...document.querySelectorAll('.shape-dim-control button')].slice(0,1).map(b=>b.textContent);shapeFabDimToggle(h.id,'v');shapeMiSelect('');fwBare();
  const p=salesLineDrawing(soDraft.lines[0],null,null,soDraft).html;out.print=(p.match(/>20</g)||[]).length;return out;
 }),{legend:['8 × Ø 7/8',true],off:0,on:1,ring:1,button:['Show'],print:1});
 /* Аудит 23.12.2026, №3, 7, 8, 14. */
 eq('Replace DXF — рамка с чистого листа: сняли галочку у отверстий прежнего файла и выбрали By hand — у нового файла отверстия отмечены, вид снова Notch CNC, Add ставит всё в счёт',await t.p.evaluate(async()=>{
  const q=s=>document.querySelector(s),set=(e,v)=>{if(typeof v==='boolean')e.checked=v;else e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}));},see=()=>[q('[data-found-hole] input').checked,q('.shape-found-row select').value],out={};
  fwDxf.first=fwDxf.slot.replace('0\nENDSEC\n0\nEOF','0\nCIRCLE\n8\n0\n10\n30\n20\n30\n40\n0.4375\n0\nENDSEC\n0\nEOF');fwDxf.second=fwDxf.first.replace('10\n30\n20\n30\n40','10\n40\n20\n36\n40');
  fwOpen();await fwLoad('first');set(q('[data-found-hole] input'),false);set(q('.shape-found-row select'),'hand');out.first=see();q('[data-found-add]').click();
  const was=confirm;window.confirm=()=>true;await fwLoad('second');window.confirm=was;out.second=see();q('[data-found-add]').click();saveShape();out.rows=fwRows();out.holes=salesShapeByRef(soDraft.lines[0].shapeRef).manufacturingItems.map(o=>o.x);sEdit=null;sDraft=null;salesBridge=null;return out;
 }),{first:[false,'hand'],second:[true,'cnc'],rows:[['CNC notch',1,15]],holes:[40]});
 eq('цена в рамке — как в счёте, за каждое стекло: одно 6 мм, пакет, ламинат, тройной; пакет со своей формой у Lite 2 — за одно; цена заказа, поставленная руками, — она',await t.p.evaluate(async()=>{
  const out={},price=()=>+document.querySelector('[data-found-add]').textContent.split('$')[1],bill=()=>salesLineChargeRows(soDraft.lines[0]).filter(r=>/^(MI|FEATURE)/.test(r.key)).reduce((n,r)=>n+r.basis*salesChargePricingState(soDraft.lines[0],r,soDraft).effectiveRate,0);
  for(const [k,a] of [['single',['single']],['double',['double']],['lam',['single',true]],['triple',['triple']]]){fwOpen(...a);await fwLoad('cut');const p=price();document.querySelector('[data-found-add]').click();saveShape();out[k]=[p,bill()];}
  fwOpen('double');sEdit=null;sDraft=null;salesBridge=null;tab='sales';salesDetachLiteShape(soDraft.lines[0].id,1);salesOrderConfigureShape(0);await fwLoad('cut');out.own=price();
  fwOpen();salesEnsureOrderServicePricing()['FEATURE:cutout']={catalogRate:null,orderRate:0};await fwLoad('cut');out.zero=price();sEdit=null;sDraft=null;salesBridge=null;return out;
 }),{single:[20,20],double:[40,40],lam:[40,40],triple:[60,60],own:20,zero:5});
 eq('петля на DXF поставлена руками у выемки: рамка и Save про эту выемку не спрашивают, в счёте и маршруте одна петля, на чертеже — HINGE; вторая выемка — в рамке; добавленная раньше Hinge второй раз не считается, Notch CNC, выбранный человеком, — отдельно',await t.p.evaluate(async()=>{
  const out={},marks=()=>[...document.querySelectorAll('.shape-found-mark text')].map(x=>x.textContent).filter(x=>/[A-Z]{4}/.test(x)),row=()=>document.querySelectorAll('[data-found] .shape-found-row').length,rows=()=>salesLineChargeRows(soDraft.lines[0]).filter(r=>/^(MI|FEATURE)/.test(r.key)).map(r=>r.key.split(':').slice(0,2).join(':')+' '+r.basis);
  fwOpen();await fwLoad('door');const w=shapeFoundWorks(sDraft).filter(x=>x.kind==='notch'),wall=ShapeModule.dxfEdges(sDraft).find(e=>Math.abs(e.p1[0]-1.75)<1e-6&&Math.abs(e.p2[0]-1.75)<1e-6&&Math.abs((e.p1[1]+e.p2[1])/2-w[0].mouth[1])<1e-6);
  out.before=row();sDraft.manufacturingItems.push(shapeNormalizeManufacturingItem({id:'H1',type:'hinge',edgeId:wall.id,distance:wall.length/2}));render();out.after=[row(),document.querySelectorAll('.shape-found-size b')[1].textContent,marks()];
  fwBare();out.ask=salesFoundWarnings(soDraft);out.rows=rows();
  const s=salesShapeByRef(soDraft.lines[0].shapeRef),put=how=>{s.foundWorks={[w[0].key]:how};touch();return rows();};out.twice=put('hinge');out.notch=put('cnc');out.route=fwRoute();sEdit=null;sDraft=null;salesBridge=null;return out;
 }),{before:2,after:[2,'2 1/2 × 1 3/4',['HINGE 2 1/2 × 1 3/4','HINGE 2 1/2 × 1 3/4']],ask:['Line 1 · Kitchen: Half hole Ø 1, Hinge 2 1/2 × 1 3/4'],rows:['MI:hinge 1'],twice:['MI:hinge 1'],notch:['MI:hinge 1','FEATURE:notch-cnc 1'],route:['CNC NOTCH 2 1/2 × 1 3/4 > DRILL HINGE']});
 eq('× в окне Services у работы с чертежа — «не нужно», как × в рамке: Save больше не спрашивает, в рамке — Not added и + Add',await t.p.evaluate(async()=>{
  fwOpen();await fwLoad('slot');document.querySelector('[data-found-add]').click();saveShape();const l=soDraft.lines[0],key=salesLineChargeRows(l).find(r=>/notch/.test(r.key)).key,done=salesRemoveShapeCharge(l.id,key),ask=salesFoundWarnings(soDraft);
  salesOrderConfigureShape(0);sWorkspaceTab='cutout';render();const list=document.querySelector('.shape-found-list').textContent;sEdit=null;sDraft=null;salesBridge=null;return {done,rows:fwRows(),ask,list:/Not added/.test(list)&&/\+ Add/.test(list)};
 }),{done:true,rows:[],ask:[],list:true});
 /* Аудит 23.12.2026, №5, 6, 9: спросить сразу у фигуры («зачем вести аж до батча») и не терять добавленное при правке. */
 eq('Save revision с неучтённым — окно со списком и ценой: Back — форма открыта; Add and save — в счёте и маршруте; снятое галочкой — not needed и решено; Save without them — сохранено без работ, Save заказа напомнит, у строки в батче — нет; всё решено или форма без заказа — окна нет',await t.p.evaluate(async()=>{
  const out={},box=()=>salesDialog&&[salesDialog.rows.map(r=>r.join(' ')),salesDialog.buttons.map(b=>b.label)],open=()=>sEdit!==null;
  fwOpen();await fwLoad('door');saveShape();out.ask=box();out.seen=!!document.querySelector('.sales-dialog');salesDialogChoose(0);out.back=[open(),fwRows()];saveShape();salesDialogChoose(2);out.add=[open(),fwRows(),salesFoundWarnings(soDraft)];
  salesOrderConfigureShape(0);saveShape();out.again=[!!salesDialog,open()];
  fwOpen();await fwLoad('rail');const c=document.querySelector('[data-found-hole] input');c.checked=false;c.dispatchEvent(new Event('change',{bubbles:true}));saveShape();out.off=box();salesDialogChoose(2);out.offSaved=[fwRows().length,salesShapeByRef(soDraft.lines[0].shapeRef).manufacturingItems.length,salesFoundWarnings(soDraft)];
  fwOpen();await fwLoad('slot');fwBare();const l=soDraft.lines[0],order=soDraft;out.bare=[open(),fwRows(),salesFoundWarnings(order).length];l.batchedAt='2026-12-23T00:00:00Z';out.locked=salesFoundWarnings(order).length;l.batchedAt='';
  salesDraftDrop();tab='configurators';openShapeNew('rectangle');sDraft=fwDef('slot');sDraft.name='Free';render();saveShape();out.free=[!!salesDialog,open()];return out;
 }),{ask:[['Half hole drill Ø 1 $5','2 × Hinge 2 1/2 × 1 3/4 $20'],['Back','Save without them','Add and save · $25']],seen:true,back:[true,[]],add:[false,[['Half hole Ø 1',1,5],['Hinge',2,10]],[]],again:[false,false],
  off:[['8 × Hole Ø 7/8 not needed','Half hole CNC Ø 7/8 $15','Notch CNC 13 7/8 × 2 1/4 $15'],['Back','Save without them','Add and save · $30']],offSaved:[2,0,[]],bare:[false,[],1],locked:0,free:[false,false]});
 eq('чертёж Recut: новый DXF без Add — то же окно; Add and save — CNC и DRILL в маршруте перереза',await t.p.evaluate(async()=>{
  const was=[confirm,alert];window.confirm=()=>true;window.alert=()=>{};try{
   fwOpen();await fwLoad('first');document.querySelector('[data-found-add]').click();saveShape();if(!salesOrderSave())throw new Error('save');const id=soDraft.id;salesDraftDrop();oqThrough(id,'batched');
   const l=salesRecord(id).lines[0],r=recutCreate({orderId:id,where:'OFFICE',reasonId:ncrReasonsFor('OFFICE',{activeOnly:true})[0].id,lines:{[l.id]:{on:true,qty:1,which:'unit'}}}).recuts[0],route=()=>stationRouteOf(stationGlass(recutPieces(recutFind(r.id))[0])).codes.filter(c=>/CNC|DRILL/.test(c)).join();
   salesOrderEdit(id);salesOpenRecutShape(r.id,null);await fwLoad('second');saveShape();const asked=!!salesDialog&&sEdit!==null;salesDialogChoose(2);return {asked,saved:sEdit===null,route:route()};
  }finally{[window.confirm,window.alert]=was;}
 }),{asked:true,saved:true,route:'CNC,DRILL'});
 eq('добавленная работа остаётся за своей выемкой: 2D sketch — нотч сдвинули, стекло шире, выемка стала больше 12″ (Hinge → Notch CNC); выемку убрали — сказано; Orientation — середина на 1/16″ не теряется ни на одной кромке',await t.p.evaluate(async()=>{
  const out={},said=[],was=alert;window.alert=m=>said.push(m);const cut=(w,x,n)=>[[0,0],[x,0],[x,3],[x+n,3],[x+n,0],[w,0],[w,48],[0,48]],draw=P=>{const s=ShapeSketch.empty(),ids=P.map(q=>ShapeSketch.addPt(s,q[0],q[1]).id);ids.forEach((q,i)=>ShapeSketch.addSide(s,q,ids[(i+1)%ids.length],null));return s;},
   save=s=>{shapeSketchOpen();shapeSketchWin.app.set(s);document.querySelector("[data-sk='save']").click();},move=P=>{const s=JSON.parse(JSON.stringify(shapeNormalizeSource(sDraft.source).sketch));P.forEach((q,i)=>Object.assign(s.P[i],{x:q[0],y:q[1]}));s.D=[];save(s);},now=()=>shapeFoundPicked(sDraft).map(w=>w.name+' '+w.how);
  fwOpen();save(draw(cut(60,20,6)));shapeFoundPut(shapeFoundWorks(sDraft)[0].key,'hinge');out.start=now();move(cut(60,20.0625,6));out.near=now();move(cut(72,31,6));out.far=now();move(cut(72,31,14));out.wide=now();said.length=0;save(draw([[0,0],[60,0],[60,48],[0,48]]));out.gone=[now(),said.join()];
  sEdit=null;sDraft=null;salesBridge=null;let lost=0,n=0;[[10.6875,2.5,2],[10.75,3.125,5],[11.4375,3,3.375]].forEach(q=>{const d=fwDef2([[0,0],[q[0],0],[q[0],1.75],[q[0]+q[1],1.75],[q[0]+q[1],0],[40,0],[40,60],[q[2],60]]);d.foundWorks={[shapeFoundWorks(d)[0].key]:'cnc'};d.source.preview.segments.forEach(s=>{if(shapeLaySet(d,'edge',s.at).ok){n++;if(shapeFoundPicked(d).length!==1)lost++;}});});
  window.alert=was;out.turn=[n>15,lost];return out;
 }),{start:['Hinge 6 × 3 hinge'],near:['Hinge 6 × 3 hinge'],far:['Hinge 6 × 3 hinge'],wide:['Notch 14 × 3 cnc'],gone:[[],'1 work of a removed cut left Services.'],turn:[true,0]});
 eq('выемка и вырез на чертеже — без заливки, как обычный вырез («почему нотчи и прочие выглядят заполненными», 23.12.2026): неучтённое на экране — оранжевой линией, на кромке без захода; добавленное и печать — у нотча только контур стекла, у выреза внутри — своя линия',await t.p.evaluate(async()=>{
  const out={},paths=root=>[...root.querySelectorAll('path.shape-found-mark')].map(x=>[getComputedStyle(x).fill,/Z$/.test(x.getAttribute('d'))].join(' ')),cuts=root=>[...root.querySelectorAll('path.shape-feature')].map(x=>x.getAttribute('fill')+' '+/Z$/.test(x.getAttribute('d')));
  for(const k of ['slot','cut','big']){fwOpen();await fwLoad(k);const pic=[...document.querySelectorAll('.shape-found-row:not([data-found-hole]) .shape-found-pic path')].map(x=>getComputedStyle(x).fill).join(),fresh=paths(document);document.querySelector('[data-found-add]').click();const added=[paths(document),cuts(document)];saveShape();
   const d=document.createElement('div');d.innerHTML=salesLineDrawing(soDraft.lines[0],null,null,soDraft).html;out[k]=[pic,fresh,added,[paths(d),cuts(d)]];}
  return out;
 }),{slot:['none',['none false'],[[],[]],[[],[]]],cut:['none',['none true'],[[],['none true']],[[],['none true']]],big:['none',['none false'],[[],[]],[[],[]]]});
 /* Владелец, 23.12.2026: «Делай оба вида, три положения на выбор» — вместо кнопки Metric detail. */
 eq('⚙ → Show in: in / mm / in + mm; в мм и имя выреза; имена в Services и маршрут — в дюймах; в фигуру не пишется, на PDF клиенту не влияет, новый вход — снова in',await t.p.evaluate(async()=>{
  const out={},now=()=>[...document.querySelectorAll('[data-shape-units] button')].filter(b=>b.classList.contains('on')).map(b=>b.textContent).join(),pick=i=>document.querySelectorAll('[data-shape-units] button')[i].click();
  const texts=root=>[...root.querySelectorAll('svg text:not(.num)')].map(x=>[...x.querySelectorAll('tspan')].map(q=>q.textContent.trim()).join(' / ')||x.textContent.trim()).filter(x=>/CUTOUT|^(Ø )?(60|1524|1)\b/.test(x)),
   sheet=()=>{const d=document.createElement('div');d.innerHTML=salesLineDrawing(soDraft.lines[0],null,null,soDraft).html;return [[...new Set(texts(d))].sort(),(/Finished [^<]*/.exec(d.innerHTML)||[''])[0]];};
  fwOpen();await fwLoad('cut');out.start=now();const fp=shapeFingerprint(normalizeShapeDef(sDraft));
  for(const i of [1,2,0]){pick(i);out[i]=[now(),[...new Set(texts(document.getElementById('shapeLivePreview')))].sort(),[...document.querySelectorAll('.shape-found-size b')].map(x=>x.textContent).join(' | ')];}
  pick(1);out.same=[shapeFingerprint(normalizeShapeDef(sDraft))===fp,normalizeShapeDef(sDraft).drawingStyle===undefined];document.querySelector('[data-found-add]').click();
  setShapeDrawStyle('units','mm');out.row=[sShapeUnits,now()];pick(0);out.over=now();shapeDrawStyleReset();out.reset=now();
  pick(2);saveShape();out.print=sheet();out.services=salesLineChargeRows(soDraft.lines[0]).filter(r=>/FEATURE/.test(r.key)).map(r=>r.label);
  const client=docDrawingSheetsOf(soDraft)[0].html;out.client=!/mm\)/.test(client.replace(/[\s\S]*?<svg/,'<svg'))&&sShapeUnits==='both';
  salesOrderConfigureShape(0);out.again=now();sEdit=null;sDraft=null;salesBridge=null;return out;
 }),{start:'in',
  0:['in',['60','CUTOUT 5 × 5 · R 1/2','Ø 1'],'Ø 1 | 5 × 5 · R 1/2'],1:['mm',['1524','CUTOUT 127 × 127 · R 12.7'],'Ø 1 | 5 × 5 · R 1/2'],2:['in + mm',['60 / (1524 mm)','CUTOUT 5 × 5 · R 1/2 / (127 × 127 · R 12.7 mm)','Ø 1 / (25.4 mm)'],'Ø 1 | 5 × 5 · R 1/2'],
  same:[true,true],row:['','mm'],over:'in',reset:'in',print:[['60 / (1524 mm)','CUTOUT 5 × 5 · R 1/2 / (127 × 127 · R 12.7 mm)','Ø 1 / (25.4 mm)'],'Finished 60″ (1524 mm) × 48″ (1219.2 mm)'],services:['Cutout'],client:true,again:'in'});
 eq('числа не лежат на своих размерных линиях: 1016 (40″) прямо, пара «дюймы и мм», DXF и Rectangle',await t.p.evaluate(async()=>{
  const over=()=>{const d=document.createElement('div');d.style.cssText='position:fixed;left:0;top:0;width:900px;background:#fff;z-index:99999';d.innerHTML=shapeSheetSvg(shapeDraftResult(),false);document.body.appendChild(d);
   const L=[...d.querySelectorAll('svg line')].filter(e=>!e.closest('defs,marker,.shape-glass-hatch')).map(e=>e.getBoundingClientRect()).filter(r=>Math.min(r.width,r.height)<1&&Math.max(r.width,r.height)>30);
   const T=[...d.querySelectorAll('svg text')].flatMap(x=>x.querySelector('tspan')?[...x.querySelectorAll('tspan')]:[x]).filter(x=>/\d/.test(x.textContent));
   const hit=T.filter(x=>{const r=x.getBoundingClientRect(),h=r.width>r.height,px=h?1:r.width*.2,py=h?r.height*.2:1;return L.some(l=>l.left<r.right-px&&l.right>r.left+px&&l.top<r.bottom-py&&l.bottom>r.top+py);}).map(x=>x.textContent.trim());d.remove();return [T.length>3,hit.join()];};
  const out=[];for(const k of ['rect','plain'])for(const u of ['in','mm','both']){if(k==='rect'){tab='configurators';openShapeNew('rectangle');sDraft.w='48';sDraft.h='40';}else{fwOpen();await fwLoad('plain');}sShapeUnits=u==='in'?'':u;out.push(over());}
  sShapeUnits='';sEdit=null;sDraft=null;salesBridge=null;return out;
 }),Array(6).fill([true,'']));
 /* Сцепленные вырезы (владелец, 27.12.2026: «как оно посчитало размер нотчи? их там 2 и с разными размерами»): зубец между ними на 1/4″ ниже
    линии края — программа писала «17 3/16 × 5 3/4 · × 2». Число вырезов и цена прежние. */
 const zig=[[0,7.5],[13.375,0],[41.875,0],[50.0625,14.5625],[33.3125,24.375],[26.6875,24.375],[22.25,17.6875],[16.125,21.125],[12.75,15.0625],[6.25,18.625]];
 eq('два выреза с зубцом: у каждого свой размер по его стенкам, как бы высоко ни был зубец; ступенчатый паз — части по отдельности',await t.p.evaluate(zig=>{
  const at=P=>shapeFoundWorks(fwDef2(P)).map(w=>w.size+' ×'+w.n+' '+w.where),up=v=>zig.map((q,i)=>i===7?[q[0],q[1]+v]:q);
  return {zig:at(zig),up:[.2,.35].map(v=>shapeFoundWorks(fwDef2(up(v))).map(w=>w.size).sort()),slot:at([[0,0],[60,0],[60,48],[40,48],[40,45],[37,45],[37,40],[29,40],[29,45],[26,45],[26,48],[0,48]]),hw:shapeFoundWorks(fwDef2(zig)).map(shapeFoundHardware)};
 },zig),{zig:['8 × 7 ×1 Top left corner','7 7/16 × 6 15/16 ×1 Top left corner'],up:[['7 7/16 × 7 1/8','8 × 7 1/8'],['7 7/16 × 7 1/4','8 × 7 3/16']],slot:['3 × 3 ×1 Top side','8 × 5 ×1 Top side','3 × 3 ×1 Top side'],hw:[false,false]});
 /* Подпись — как любая на чертеже (владелец: «не могу выбрать нотч… скрыть или передвинуть… или даже уменьшить»). Мышью. */
 await t.p.evaluate(async zig=>{fwOpen();fwDef2(zig);await fwLoad('tmp');document.querySelector('[data-found-add]').click();},zig);
 const labels=()=>t.p.evaluate(()=>[...document.querySelectorAll('#shapeLivePreview [data-layout-key^="found:"]')].map(e=>{e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {t:(e.querySelector('text')||e).textContent.trim(),x:r.x+r.width/2,y:r.y+r.height/2,w:r.width};})),
  press=async(x,y)=>{await t.p.mouse.move(x,y,{steps:4});await t.p.mouse.down();await t.p.waitForTimeout(90);await t.p.mouse.up();await t.p.waitForTimeout(180);},
  tool=async n=>{const q=await t.p.evaluate(n=>{const b=[...document.querySelectorAll('.shape-layout-menu .shape-dim-btn')].find(b=>b.textContent.trim()===n);if(!b)return null;const r=b.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];},n);if(!q)throw new Error('no '+n);await press(...q);};
 const seen={};let L=await labels();await press(L[0].x,L[0].y);seen.menu=await t.p.evaluate(()=>[...document.querySelectorAll('.shape-layout-menu .shape-dim-btn')].map(b=>b.textContent.trim()).join(' '));
 await tool('A−');await tool('A−');seen.small=(await labels())[0].w<L[0].w*.85;L=await labels();
 await t.p.mouse.move(L[0].x,L[0].y);await t.p.mouse.down();await t.p.mouse.move(L[0].x+60,L[0].y+70,{steps:8});await t.p.waitForTimeout(60);await t.p.mouse.up();await t.p.waitForTimeout(200);
 const M=await labels();seen.moved=[M[0].x-L[0].x>40,M[0].y-L[0].y>40];await press(M[1].x,M[1].y);await tool('Hide');seen.hidden=await t.p.evaluate(()=>document.querySelector('.shape-hidden-layout').innerText.replace(/\s+/g,' '));
 eq('подпись выреза: меню, A−, сдвиг и Hide мышью; скрытой нет на печати, работа и маршрут на месте; после Save всё помнится, Show возвращает',Object.assign(seen,await t.p.evaluate(()=>{
  saveShape(true);const html=salesLineDrawing(soDraft.lines[0],null,null,soDraft).html,out={print:['>NOTCH 8 × 7<','>NOTCH 7 7/16 × 6 15/16<'].map(x=>html.includes(x)),rows:fwRows().map(r=>r.slice(0,2)),route:fwRoute()};
  salesOrderConfigureShape(0);sWorkspaceTab='cutout';render();const m=sDraft.drawingLayout,k=Object.keys(m).filter(x=>/^found:/.test(x));out.kept=[k.length,k.some(x=>m[x].scale===.8&&m[x].dx>0),k.some(x=>m[x].hide)];
  document.querySelector('[data-layout-show]').click();out.shown=document.querySelectorAll('#shapeLivePreview .shape-layout-item[data-layout-key^="found:"]').length;sEdit=null;sDraft=null;salesBridge=null;return out;
 })),{menu:'A− A+ ↻ Hide Reset',small:true,moved:[true,true],hidden:'Hidden Show NOTCH 7 7/16 × 6 15/16',print:[true,false],rows:[['CNC notch',2]],route:['CNC NOTCH 8 × 7 + NOTCH 7 7/16 × 6 15/16'],kept:[2,true,true],shown:2});
 /* До v5.446 оба выреза добавляли одной работой под местом всей выемки: без переноса она уходила из маршрута сразу, а из счёта — при
    первом Save, у строки в батче молча. 'n:132,172' — ключ, записанный v5.445. */
 eq('заказ, где два выреза добавлены одной работой (v5.445): в счёте и маршруте оба, Save не спрашивает, вид прежний; × снимает только свой; «не нужно» остаётся за обоими',await t.p.evaluate(async zig=>{
  fwOpen();fwDef2(zig);await fwLoad('tmp');document.querySelector('[data-found-add]').click();saveShape();const s=()=>salesShapeByRef(soDraft.lines[0].shapeRef),see=()=>[fwRows().map(r=>r.slice(0,2)),fwRoute(),salesFoundWarnings(soDraft).length],out={};
  const old=how=>{s().foundWorks={'n:132,172':how};touch();return see();};out.hand=old('hand');out.skip=old('skip');out.cnc=old('cnc');
  salesOrderConfigureShape(0);sWorkspaceTab='cutout';render();out.panel=[!!document.querySelector('[data-found]'),document.querySelectorAll('.shape-found-row.done').length];
  document.querySelector('.shape-found-x').click();saveShape();out.one=[!!salesDialog].concat(see());sEdit=null;sDraft=null;salesBridge=null;return out;
 },zig),{hand:[[['Hand notch',2]],['DRILL NOTCH 8 × 7 + NOTCH 7 7/16 × 6 15/16'],0],skip:[[],[''],0],cnc:[[['CNC notch',2]],['CNC NOTCH 8 × 7 + NOTCH 7 7/16 × 6 15/16'],0],panel:[false,2],one:[false,[['CNC notch',1]],['CNC NOTCH 7 7/16 × 6 15/16'],0]});
 eq('правили 2D sketch — подпись осталась за своим вырезом: сдвиг и размер те же, у соседа — по умолчанию',await t.p.evaluate(()=>{
  const cut=(w,x)=>[[0,0],[x,0],[x,3],[x+6,3],[x+6,0],[w-14,0],[w-14,5],[w-6,5],[w-6,0],[w,0],[w,48],[0,48]],draw=P=>{const s=ShapeSketch.empty(),ids=P.map(q=>ShapeSketch.addPt(s,q[0],q[1]).id);ids.forEach((q,i)=>ShapeSketch.addSide(s,q,ids[(i+1)%ids.length],null));return s;},
   save=s=>{shapeSketchOpen();shapeSketchWin.app.set(s);document.querySelector("[data-sk='save']").click();},key=n=>shapeFoundLayoutKey(sDraft,shapeFoundWorks(sDraft).find(w=>w.size===n)),rec=n=>(sDraft.drawingLayout||{})[key(n)]||null;
  fwOpen();save(draw(cut(60,10)));shapeLayoutSet(key('8 × 5'),40,24);const was=rec('8 × 5');
  const s=JSON.parse(JSON.stringify(shapeNormalizeSource(sDraft.source).sketch));cut(72,17).forEach((q,i)=>Object.assign(s.P[i],{x:q[0],y:q[1]}));s.D=[];save(s);
  const out=[was,rec('8 × 5'),rec('6 × 3')];sEdit=null;sDraft=null;salesBridge=null;return out;
 }),[{dx:40,dy:24},{dx:40,dy:24},null]);
 eq('found-works: без ошибок страницы',t.errs,[]);await t.c.close();
};
