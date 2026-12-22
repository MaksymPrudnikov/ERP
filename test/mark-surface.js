/* Sandblast по поверхности стекла (владелец, 22.12.2026, вариант B: Fabrication → Surface вместо Front / Back). Поверхность говорит, какое
   стекло юнита матируют: маршрут, стикер, чертёж и счёт — по ней. */
module.exports=async function({page,eq}){
 console.log('mark-surface');const t=await page();
 await require('./optimization-fixture')(t.p);
 await t.p.evaluate(()=>{
  window.msOrder=function(type,marks,lam){
   oqReset();const id=oqOrder(oqCustomer({legalName:'Surface Co'}));salesOrderEdit(id);soDraft.lines=soDraft.lines.slice(0,1);salesSetUnitType(type);
   const l=soDraft.lines[0],m=salesMakeupById(soDraft,l.makeupId),g=glassProductByCode('6CLEAR');l.qty=1;l.width16=30*16;l.height16=60*16;salesSyncShapeFromLine(l);
   m.panes.forEach((q,i)=>{if(lam===i){q.category='laminated';['outer','inner'].forEach(k=>Object.assign(q.laminated[k],{glassProductId:g.id,thicknessMm:6,heatTreatmentId:'HT-FT'}));}
    else Object.assign(q,{glassProductId:g.id,thicknessMm:6,heatTreatmentId:'HT-FT',heatSoak:false});});m.panes=m.panes.map((q,i)=>normalizeSalesPane(q,i));
   const s=salesShapeByRef(l.shapeRef);s.features=(marks||[]).map((x,i)=>Object.assign({id:'S'+i,type:'sandblast',coverage:'pattern',x:'15',y:String(20+i*15)},x));
   DB.shapeDef[DB.shapeDef.findIndex(x=>x.id===s.id)]=normalizeShapeDef(s);l.shapeRef=salesShapeRefFrom(salesShapeByRef(l.shapeRef));touch();return l;
  };
  window.msRoute=l=>{const s=salesLineGeometryShape(l);return salesPrintRoute(l,soDraft,s,ShapeModule.compute(s)).lites.map(x=>x.label.slice(5)+': '+x.stations.flatMap(y=>y.items).filter(y=>/SANDBLAST/.test(y)).map(y=>y.split(' · ').pop()).join(' '));};
  window.msRows=l=>salesLineChargeRows(l).filter(r=>/sandblast/.test(r.key)).map(r=>[r.label,r.basis]);
 });
 eq('поверхность говорит, какое стекло матируют: Single, Double, Triple, ламинат; в счёте — площадь одного стекла',await t.p.evaluate(()=>{
  const go=(type,marks,lam)=>{const l=msOrder(type,marks,lam);return [msRoute(l),msRows(l)];};
  return {single:go('single',[{surface:2}]),double:go('double',[{surface:3}]),triple:go('triple',[{surface:6}]),lam:go('single',[{surface:2}],0),igulam:go('double',[{surface:3}],1),two:go('double',[{surface:2,side:'back'},{surface:4,side:'back'}])};
 }),{single:[['1: #2'],[['Sandblast · Pattern · #2',12.5]]],double:[['1: ','2: #3'],[['Sandblast · Pattern · #3',12.5]]],triple:[['1: ','2: ','3: #6'],[['Sandblast · Pattern · #6',12.5]]],
  lam:[['1a: ','1b: #2'],[['Sandblast · Pattern · #2',12.5]]],igulam:[['1: ','2a: #3','2b: '],[['Sandblast · Pattern · #3',12.5]]],two:[['1: #2','2: #4'],[['Sandblast · Pattern · #2, #4',25]]]});
 eq('старая запись без поверхности и стекло, которого больше нет: Front — первая поверхность, Back — последняя; у своей формы — её стекло',await t.p.evaluate(()=>{
  const a=msRoute(msOrder('double',[{side:'front'}])),b=msRoute(msOrder('double',[{side:'back'}])),l=msOrder('triple',[{surface:6,side:'back'}]);salesSetUnitType('double');const c=msRoute(soDraft.lines[0]);
  const k=msOrder('double',[]),s=salesDetachLiteShape(k.id,1);s.features=[{id:'O',type:'sandblast',coverage:'full',side:'front',x:'15',y:'30'}];DB.shapeDef[DB.shapeDef.findIndex(x=>x.id===s.id)]=normalizeShapeDef(s);
  return {a,b,c,own:msRoute(k),ownRow:msRows(k),none:msRoute(msOrder('double',[]))};
 }),{a:['1: #1','2: '],b:['1: ','2: #4'],c:['1: ','2: #4'],own:['1: ','2: #3'],ownRow:[['Sandblast · Full covered · #3',12.5]],none:['1: ','2: ']});
 eq('Fabrication: + Sandblast — Surface со всеми поверхностями юнита, второй — на следующую свободную; чертёж и карточка пишут #n, Save хранит; у своей формы — только её две',await t.p.evaluate(()=>{
  const l=msOrder('double',[]);salesOrderConfigureShape(0);sWorkspaceTab='cutout';render();addShapeFeature('sandblast');
  const opts=()=>[...document.querySelectorAll('.shape-sandblast-card.expanded [data-sandblast-surface] option')].map(o=>o.textContent.trim()),out={options:opts()};
  addShapeFeature('sandblast');out.next=sDraft.features.map(f=>f.surface);setShapeSandblastSurface(1,'4');
  const r=ShapeModule.compute(sDraft),svg=shapeSheetSvg(r,false);out.drawing=['#1','#4'].map(n=>svg.includes('SANDBLAST '+n));out.card=[...document.querySelectorAll('.shape-sandblast-card b')].map(b=>b.textContent).filter(x=>/Sandblast/.test(x));
  saveShape();out.saved=salesShapeByRef(soDraft.lines[0].shapeRef).features.map(f=>[f.surface,f.side]);
  salesOpenLiteShape(soDraft.lines[0].id,1);sWorkspaceTab='cutout';sFeatureExpandedId=sDraft.features[0].id;render();out.own=opts();sEdit=null;sDraft=null;salesBridge=null;tab='sales';render();return out;
 }),{options:['#1 · Lite 1','#2 · Lite 1','#3 · Lite 2','#4 · Lite 2'],next:[1,2],drawing:[true,true],card:['Sandblast · Full covered · #4','Sandblast · Full covered · #1'],saved:[[1,'front'],[4,'back']],own:['#3 · Lite 2','#4 · Lite 2']});
 eq('цех: на SAND ждут только своё стекло, на стикере — поверхность; лист стекла ступенчатого юнита не несёт Sandblast соседа',await t.p.evaluate(()=>{
  msOrder('double',[{surface:4,side:'back'}]);salesOrderSave();const id=soDraft.id;salesDraftDrop();oqThrough(id,'batched');const o=salesRecord(id),l=o.lines[0];
  const glass=[...stationPieceIndex()].filter(([k,h])=>h.orderId===id).map(([k])=>{const g=stationGlass(k);return [g.c.lite,stationRouteOf(g).codes.includes('SAND'),stkGlassData('production',o,l,g.c,g.unit,{}).route.services.filter(s=>/SANDBLAST/.test(s.text)).map(s=>s.text).join()];});
  const k=msOrder('double',[{surface:4,side:'back'}]),s=salesShapeByRef(k.shapeRef);s.lites={'0':{inset:{A:'1'},edgeOps:{},mirror:false}};
  return {glass,sheets:[null,0,1].map(i=>/SANDBLAST/.test(salesLineDrawing(k,null,i,soDraft).html.split('sheet-route')[0]))};
 }),{glass:[['1',false,''],['2',true,'SANDBLAST · PATTERN · #4']],sheets:[true,false,true]});
 eq('схема стёкол на листе: «SAND #n» у своего стекла и штриховка на своей стороне — Single, Double, плита ламината, своя форма; без Sandblast — прежняя',await t.p.evaluate(()=>{
  const go=l=>{const d=document.createElement('div');d.innerHTML=salesLineDrawing(l,null,null,soDraft).html;return [...d.querySelectorAll('.mk-pane')].map(x=>{const n=x.parentElement.querySelector('span').textContent.replace(/^Lite /,'').replace(/ .*?(?=SAND|$)/,' ').trim();return n+(x.className.includes('coat-out')?' out':'')+(x.className.includes('coat-in')?' in':'');});};
  const own=()=>{const k=msOrder('double',[]),s=salesDetachLiteShape(k.id,1);s.features=[{id:'O',type:'sandblast',coverage:'full',surface:3,x:'15',y:'30'}];DB.shapeDef[DB.shapeDef.findIndex(x=>x.id===s.id)]=normalizeShapeDef(s);return k;};
  return {single:go(msOrder('single',[{surface:2}])),plain:go(msOrder('single',[])),double:go(msOrder('double',[{surface:2}])),both:go(msOrder('double',[{surface:3},{surface:4}])),lam:go(msOrder('double',[{surface:4}],1)),own:go(own()),none:go(msOrder('double',[]))};
 }),{single:['1: SAND #2 in'],plain:[],double:['1: SAND #2 in','2:'],both:['1:','2: SAND #3, #4 out in'],lam:['1:','2a:','2b: SAND #4 in'],own:['1:','2: SAND #3 out'],none:['1:','2:']});
 eq('Mirror backer — всегда задняя сторона стекла (и у записи #1 или Front), Mirror sealant — по стеклу: на SAND идёт одно стекло, в счёте одно, в схеме отражающая сторона, под ней слой backer и стороны герметика; у ламината — у плиты',await t.p.evaluate(()=>{
  const go=(type,marks,lam)=>{const l=msOrder(type,marks,lam),s=salesLineGeometryShape(l),d=document.createElement('div');d.innerHTML=salesLineDrawing(l,null,null,soDraft).html;
   return {bead:d.querySelectorAll('.shape-edge-sealant').length,route:salesPrintRoute(l,soDraft,s,ShapeModule.compute(s)).lites.map(x=>x.label.slice(5)+': '+x.stations.flatMap(y=>y.items).filter(y=>/MIRROR/.test(y)).join(' + ')),rows:salesLineChargeRows(l).filter(r=>/mirror/.test(r.key)).map(r=>[r.label,r.basis]),
    scheme:[...d.querySelectorAll('.mk-row')].map(x=>x.textContent.replace(/^Lite (\d\w?): .*?(?=#|BACKER|SEALANT|$)/,'$1 ').trim()+(x.querySelector('.mk-mirror')?' =':'')+(x.querySelector('.coat-in')?' in':'')).filter(x=>/REFL|[Bb]acker|BACKER|[Ss]ealant|SEALANT/.test(x))};};
  const B=n=>({type:'mirrorbacker',surface:n}),S=n=>({type:'mirrorsealant',surface:n});
  return {unit:go('double',[B(2),S(3)]),lam:go('single',[B(2),S(1)],0),old:go('double',[{type:'mirrorbacker',side:'front'},{type:'mirrorsealant'}]),single:go('single',[B(1),S(1)])};
 }),{unit:{bead:1,route:['1: MIRROR SAFETY BACKER','2: MIRROR EDGE SEALANT'],rows:[['Mirror Safety Backer',12.5],['Mirror Edge Sealant',180]],scheme:['1 #1 REFLECTIVE SIDE =','Safety backer#2 BACK SIDE','Cavity: 17/32 BWE+ARGSealant: Polysulphide','2 #3 REFLECTIVE SIDE =','Edge sealant: All edges']},
  lam:{bead:1,route:['1a: MIRROR EDGE SEALANT','1b: MIRROR SAFETY BACKER'],rows:[['Mirror Safety Backer',12.5],['Mirror Edge Sealant',180]],scheme:['1a SEALANT#1','1b BACKER#2 in']},
  old:{bead:1,route:['1: MIRROR SAFETY BACKER + MIRROR EDGE SEALANT','2: '],rows:[['Mirror Safety Backer',12.5],['Mirror Edge Sealant',180]],scheme:['1 #1 REFLECTIVE SIDE =','Safety backer#2 BACK SIDE','Edge sealant: All edges','Cavity: 17/32 BWE+ARGSealant: Polysulphide']},
  single:{bead:1,route:['1: MIRROR SAFETY BACKER + MIRROR EDGE SEALANT'],rows:[['Mirror Safety Backer',12.5],['Mirror Edge Sealant',180]],scheme:['1 #1 REFLECTIVE SIDE =','Safety backer#2 BACK SIDE','Edge sealant: All edges']}});
 eq('Fabrication: Mirror backer и Mirror sealant спрашивают только Glass, когда стёкол больше одного (у герметика ламината — плиты); сторону не спрашивают никогда',await t.p.evaluate(()=>{
  const open=(type,lam)=>{msOrder(type,[],lam);salesOrderConfigureShape(0);sWorkspaceTab='cutout';render();const o=q=>[...document.querySelectorAll('.shape-sandblast-card.expanded '+q+' option')].map(x=>x.textContent.trim());
   addShapeFeature('mirrorbacker');const surface=o('[data-sandblast-surface]'),back=o('[data-mark-glass]');addShapeFeature('mirrorsealant');const glass=o('[data-mark-glass]');if(glass.length)setShapeSandblastSurface(1,String(document.querySelector('[data-mark-glass]').options[1].value));
   saveShape();return {surface,back,glass,saved:salesShapeByRef(soDraft.lines[0].shapeRef).features.map(f=>f.surface)};};
  return {double:open('double'),lam:open('single',0),single:open('single')};
 }),{double:{surface:[],back:['Lite 1','Lite 2'],glass:['Lite 1','Lite 2'],saved:[2,3]},lam:{surface:[],back:[],glass:['Lite 1a','Lite 1b'],saved:[2,2]},single:{surface:[],back:[],glass:[],saved:[2,1]}});
 eq('Mirror sealant — стороны (владелец, 22.12.2026): All, Width, Height, каждая; полоса, подпись, маршрут и дюймы в счёте — только выбранные; у зеркала без работ в схеме отражающая сторона',await t.p.evaluate(()=>{
  const l=msOrder('single',[]);salesOrderConfigureShape(0);sWorkspaceTab='cutout';render();addShapeFeature('mirrorsealant');
  const on=()=>[...document.querySelectorAll('[data-seal-edge].on')].map(x=>x.textContent),press=n=>{[...document.querySelectorAll('[data-seal-edge]')].find(x=>x.textContent===n).click();return on();};
  const out={start:on(),bottom:press('Bottom'),two:press('Left'),width:press('Width'),height:press('Height'),off:(press('Left'),press('Right')),keep:press('Bottom')};
  saveShape();const k=soDraft.lines[0],s=salesShapeByRef(k.shapeRef),d=document.createElement('div');d.innerHTML=salesLineDrawing(k,null,null,soDraft).html;
  out.saved=s.features[0].edges;out.rows=salesLineChargeRows(k).filter(r=>/mirror/.test(r.key)).map(r=>[r.key,r.label,r.basis]);
  out.route=salesPrintRoute(k,soDraft,s,ShapeModule.compute(s)).lites[0].stations.flatMap(y=>y.items).filter(y=>/MIRROR/.test(y));
  out.drawn=[...d.querySelectorAll('.shape-sandblast-mark text')].map(x=>x.textContent);out.bead=(d.querySelector('.shape-edge-sealant').getAttribute('d').match(/M/g)||[]).length;
  const m=msOrder('single',[]),q=salesMakeupById(soDraft,m.makeupId).panes[0];DB.glassProduct.push(Object.assign({},glassProductById(q.glassProductId),{id:'GL-MIR',code:'6MIR',name:'6mm Mirror'}));q.glassProductId='GL-MIR';
  d.innerHTML=salesLineDrawing(m,null,null,soDraft).html;out.plain=[...d.querySelectorAll('.mk-face-name')].map(x=>x.textContent);DB.glassProduct=DB.glassProduct.filter(x=>x.id!=='GL-MIR');return out;
 }),{start:['All'],bottom:['Bottom'],two:['Left','Bottom'],width:['Width','Top','Bottom'],height:['Height','Left','Right'],off:['All'],keep:['Bottom'],saved:['B'],
  rows:[['FEATURE:mirror-sealant:flat','Mirror Edge Sealant · Bottom',30]],route:['MIRROR EDGE SEALANT · BOTTOM'],drawn:['EDGE SEALANT','BOTTOM'],bead:1,plain:['#1 REFLECTIVE SIDE']});
 eq('надпись на чертеже — вариант A: «SANDBLAST #2» 15 и PATTERN 12 в рамке, на узком стекле не шире стекла; размеры до новой надписи спрятаны, Show возвращает',await t.p.evaluate(()=>{
  const l=msOrder('double',[{surface:2}]),spec=(f,w)=>shapeSandblastDrawingSpec(f,w),f={type:'sandblast',coverage:'pattern',surface:2},wide=spec(f,400),slim=spec(f,90);
  salesOrderConfigureShape(0);addShapeFeature('sandblast');addShapeFeature('mirrorsealant');addShapeFeature('stamp');const hid=sDraft.features.map(x=>shapeFabDimHidden(x.id,'h')&&shapeFabDimHidden(x.id,'v')),bar=shapeLayoutHiddenHTML();
  const svg=()=>shapeSheetSvg(ShapeModule.compute(sDraft),false),before=(svg().match(/shape-stamp-dims/g)||[]).length;shapeFabDimToggle(sDraft.features[1].id,'h');const shown=[bar,before,shapeFabDimHidden(sDraft.features[1].id,'h'),(svg().match(/shape-stamp-dims/g)||[]).length];removeShapeFeature(1);shown.push(shapeLayoutHiddenHTML(),Object.keys(sDraft.drawingLayout).length);sEdit=null;sDraft=null;salesBridge=null;tab='sales';render();
  return {wide:[wide.lines,wide.sizes],slim:slim.w<=81&&slim.sizes[0]<15,hid,shown};
 }),{wide:[['SANDBLAST #2','PATTERN'],[15,12]],slim:true,hid:[false,true,true,false],shown:['',2,false,3,'',2]});
 eq('печатный лист: у букв нет серой обводки — надписи работ, вырез, радиус окна; ореол цифр отверстий и петель белый',await t.p.evaluate(()=>{
  const l=msOrder('double',[{surface:2}]),s=salesShapeByRef(l.shapeRef);s.manufacturingItems=[{id:'H',type:'hole',diameter:'1',x:'6',y:'8'},{id:'G',type:'hinge',edge:'left',distance:'20'}];
  s.features=s.features.concat([{id:'C',type:'cutout',x:'12',y:'40',width:'8',height:'6',cornerRadius:'1'}]);DB.shapeDef[DB.shapeDef.findIndex(x=>x.id===s.id)]=normalizeShapeDef(s);l.shapeRef=salesShapeRefFrom(salesShapeByRef(l.shapeRef));
  const host=document.createElement('div');host.className='gf-light';host.innerHTML='<div class="print-sheet">'+salesLineDrawing(l,null,null,soDraft).html+'</div>';document.body.append(host);
  const texts=[...host.querySelectorAll('.sheet-field svg text')],bad=texts.filter(x=>{const c=getComputedStyle(x).stroke;return c!=='none'&&!/^rgb\(255, 255, 255\)$/.test(c);}).map(x=>x.textContent),seen=['SANDBLAST #2','PATTERN','CUTOUT 8 × 6','Ø 1'].map(q=>texts.some(x=>x.textContent===q));
  host.remove();return {bad,seen};
 }),{bad:[],seen:[true,true,true,true]});
 eq('mark-surface: без ошибок страницы',t.errs,[]);await t.c.close();
};
