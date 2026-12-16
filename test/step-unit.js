/* Ступенчатый юнит (владелец, 20.10.2026): лайты одного юнита разного
   размера. Строка прайса Step Unit с ценой 0 (клиент её не видит, пока цена
   0), пункт «Step unit · Flat seal» в сборке, на чертеже юнита меньший лайт
   пунктиром со своими размерами по рёбрам, в схеме лайтов — короче полоса и
   шов у камеры, без отдельного разреза. Фигура — прямоугольный треугольник
   владельца 25 1/8 × 33 1/4, Lite 1 отступает от вертикального ребра на 10. */
module.exports=async function({page,eq}){
 console.log('step-unit');const t=await page();
 await require('./optimization-fixture')(t.p);
 await t.p.evaluate(()=>{
  window.suOrder=function(inset,seal,rect){
   const id=oqOrder(oqCustomer());salesOrderEdit(id);const sh=salesLineGeometryShape(soDraft.lines[0]);
   if(!rect){sh.type='triangle';sh.w='25 1/8';sh.h='33 1/4';sh.params=Object.assign({},sh.params,{topOffset:'0'});Object.assign(sh,normalizeShapeDef(sh));}
   if(inset)sh.lites=inset;if(seal)sh.stepSeal=seal;salesOrderSave();return soDraft.lines[0];
  };
  window.suText=function(el){return [...el.querySelectorAll('text')].map(x=>x.textContent).join(' ');};
  window.suDoc=function(html){const d=document.createElement('div');d.innerHTML=html;return d;};
 });
 eq('ступенька: размеры лайтов, больший — Lite 2, Step Unit по прайсу 0 за юнит, клиент её не видит; с ценой — видит; IGU — «Step unit · Flat seal»',await t.p.evaluate(()=>{
  const line=suOrder({'0':{inset:{A:'10'},edgeOps:{},mirror:false}}),info=salesLineStepInfo(line,soDraft);
  const row=salesLineChargeRows(line).find(r=>r.key==='SURCHARGE:step-unit');
  const route=salesPrintRoute(line,soDraft,salesLineGeometryShape(line),ShapeModule.compute(salesLineGeometryShape(line)));
  const sheets=salesLineStepSheets(line,soDraft),hidden=docServiceRows(line).some(r=>r.key==='SURCHARGE:step-unit');
  salesServiceRateRow('stepUnit').tiers[0].price=5;const priced=suOrder({'0':{inset:{A:'10'},edgeOps:{},mirror:false}}),shown=docServiceRows(priced).find(r=>r.key==='SURCHARGE:step-unit');salesServiceRateRow('stepUnit').tiers[0].price=0;
  return {step:info.step,sizes:info.lites.map(l=>dimIn16(l.w)+' × '+dimIn16(l.h)),big:info.big,edges:info.edges.map(e=>e.id+' '+e.step),sheets,
   row:[row.basis,row.unit,row.catalogRate],hidden,shown:shown&&shown.value,igu:route.lites.map(l=>l.stations.find(s=>s.code==='IGU').items.includes('Step unit · Flat seal'))};
 }),{step:true,sizes:['15 1/8″ × 20″','25 1/8″ × 33 1/4″'],big:1,edges:['A 10'],sheets:[0,1],row:[1,'pc',0],hidden:false,shown:5,igu:[true,true]});
 eq('нет ступеньки: одинаковый отступ у обоих лайтов и обычный юнит — без Step Unit',await t.p.evaluate(()=>{
  const check=l=>[salesLineStepInfo(l,soDraft).step,salesLineChargeRows(l).some(r=>r.key==='SURCHARGE:step-unit')];
  return [check(suOrder({'0':{inset:{A:'1'},edgeOps:{},mirror:false},'1':{inset:{A:'1'},edgeOps:{},mirror:false}})),check(suOrder(null))];
 }),[[false,false],[false,false]]);
 eq('чертёж юнита: у меньшего лайта свои размеры по рёбрам — высота, ширина, диагональ; ребро, совпавшее с юнитом, без второго размера; прямоугольник с отступом слева — ширина и высота по разу, без дублей; свой лист у каждого стекла, у большего — без пунктира',await t.p.evaluate(()=>{
  const line=suOrder({'0':{inset:{A:'10'},edgeOps:{},mirror:false}}),d=suDoc(salesLineDrawing(line).html);
  const ls=salesLineDrawing(line,null,0),ld=suDoc(ls.html),bs=suDoc(salesLineDrawing(line,null,1).html);
  const dims=[...d.querySelectorAll('.shape-step-dim')].map(g=>g.querySelector('text').textContent).sort();
  const rd=suDoc(salesLineDrawing(suOrder({'0':{inset:{A:'2'},edgeOps:{},mirror:false}},'',true)).html);
  return {dims,lite:!!d.querySelector('.shape-step-lite'),rect:[...rd.querySelectorAll('.shape-step-dim')].length,
   sheet:[ls.lite,ld.querySelector('.sheet-lite').textContent,ld.querySelector('.sheet-size').textContent,!!ld.querySelector('.shape-step-lite')],
   big:[bs.querySelector('.sheet-lite').textContent,bs.querySelector('.sheet-size').textContent,!!bs.querySelector('.shape-step-lite,.shape-step-dim')]};
 }),{dims:['15 1/8','20','25 1/16'],lite:true,rect:2,sheet:[0,'Glass: Lite 1 of 2','Finished 15 1/8″ × 20″',false],big:['Glass: Lite 2 of 2','Finished 25 1/8″ × 33 1/4″',false]});
 eq('схема лайтов: меньший лайт и камера короче, у камеры «Step · Flat seal», отдельного разреза нет; Edge to edge — клин на ступеньке',await t.p.evaluate(()=>{
  const line=suOrder({'0':{inset:{A:'10'},edgeOps:{},mirror:false}}),d=suDoc(salesLineDrawing(line).html),sm=[...d.querySelectorAll('.mk-smaller')].map(x=>x.className.split(' ')[0]);
  const e=suDoc(salesLineDrawing(suOrder({'0':{inset:{A:'10'},edgeOps:{},mirror:false}},'edge')).html);
  return {sm,cav:d.querySelector('.mk-cav').parentElement.textContent.includes('Step · Flat seal'),section:!!d.querySelector('.sheet-step,.sheet-step-section'),
   flat:!!d.querySelector('.mk-step-seal'),edge:e.querySelector('.mk-step-seal').className,edgeText:e.textContent.includes('Step · Edge to edge seal')};
 }),{sm:['mk-pane','mk-cav'],cav:true,section:false,flat:false,edge:'mk-step-seal edge top',edgeText:true});
 eq('редактор формы: у юнита с оффсетом Print / PDF ▾ — Unit, Lite 1, Lite 2, All · 3; печать лайта — лист этого стекла, All — юнит и все стёкла; у обычного юнита — одна кнопка',await t.p.evaluate(()=>{
  const old=printSheet,got=[];printSheet=function(h){got.push([].concat(h));return true;};
  const box=()=>{const d=document.createElement('div');d.innerHTML=shapePrintButtonHTML();return d;};
  try{
   suOrder({'0':{inset:{A:'10'},edgeOps:{},mirror:false}});salesOrderConfigureShape(0);sView='production';
   const btn=box().querySelector('.shape-print-btn').textContent;sPrintMenu=true;const menu=[...box().querySelectorAll('[data-shape-print-menu] button')].map(b=>b.textContent);
   shapePrintDrawing(0);shapePrintDrawing('all');const one=suDoc(got[0][0]).querySelector('.sheet-lite').textContent,all=got[1].map(h=>{const x=suDoc(h).querySelector('.sheet-lite');return x?x.textContent:'unit';});
   suOrder(null);salesOrderConfigureShape(0);sView='production';const plain=box().querySelector('.shape-print-btn').textContent;
   return {btn,menu,closed:sPrintMenu,one,all,plain};
  }finally{printSheet=old;tab='sales';sEdit=null;sDraft=null;salesBridge=null;}
 }),{btn:'Print / PDF ▾',menu:['Unit','Lite 1','Lite 2','All · 3'],closed:false,one:'Glass: Lite 1 of 2',all:['unit','Glass: Lite 1 of 2','Glass: Lite 2 of 2'],plain:'Print / PDF'});
 /* Размер меньшего лайта двигается как внешний (владелец, 21.10.2026: «при
    увеличении увеличивается линия и размер, и её можно сдвинуть не по
    траектории»): A+ — только число, линия — только поперёк себя, выносные
    тянутся за ней. В дюймах и в мм одинаково. */
 eq('размер меньшего лайта: A+ — только число, линия ходит поперёк себя, выносные за ней; дюймы и мм',await t.p.evaluate(()=>{
  const line=suOrder({'0':{inset:{A:'2'},edgeOps:{},mirror:false}},'',true),S=salesLineGeometryShape(line),res=ShapeModule.compute(S);
  const step=salesStepDrawingData(salesLineStepInfo(line,soDraft),shapeEdgeNames(res.geometry));
  const doc=(mm,layout)=>{const d=normalizeShapeDef(Object.assign(JSON.parse(JSON.stringify(S)),{drawingLayout:layout||{}}));
   return new DOMParser().parseFromString(ShapeModule.productionSvg(ShapeModule.compute(d),mm?{metric:{interactive:true},step}:{annotation:{interactive:true},step}),'image/svg+xml');};
  return [false,true].map(mm=>{
   const g=[...doc(mm).querySelectorAll('.shape-step-dim [data-layout-key$="|line"]')].find(x=>x.getAttribute('data-layout-axis')==='x'),key=g.getAttribute('data-layout-key').replace(/\|line$/,'');
   const d=doc(mm,{[key]:{scale:2},[key+'|line']:{dx:30,dy:40}}),ln=d.querySelector('[data-layout-key="'+key+'|line"]'),num=d.querySelector('[data-layout-key="'+key+'"]');
   const at=+ln.querySelector('line[marker-start]').getAttribute('x1')+30,ext=[...ln.parentNode.querySelectorAll(':scope > line')].map(l=>+l.getAttribute('x2'));
   return {line:ln.getAttribute('transform'),num:/scale\(2\)/.test(num.getAttribute('transform')||''),ext:ext.length===2&&ext.every(x=>Math.abs(Math.abs(x-at)-4)<.01)};
  });
 }),[{line:'translate(30 0)',num:true,ext:true},{line:'translate(30 0)',num:true,ext:true}]);
 eq('рамка ступенчатого юнита — всегда по меньшему лайту (владелец, 23.10.2026): периметр обвязки из Shape designer, поля выбора в камере нет',await t.p.evaluate(()=>{
  const line=suOrder({'0':{inset:{A:'10'},edgeOps:{},mirror:false}}),info=salesLineStepInfo(line,soDraft),small=info.lites[1-info.big];
  const w=salesLineWeight(line,soDraft),rows=w.rows.filter(r=>/Cavity 1/.test(r.label)&&r.perimeterM!=null);
  return {rows:rows.length>0,small:rows.every(r=>Math.abs(r.perimeterM-small.perimeter*.0254)<1e-9),missing:w.rows.some(r=>/stepped/.test(r.label)),field:salesCavitySection(salesMakeupById(soDraft,line.makeupId).cavities[0],0).indexOf('contour')>=0};
 }),{rows:true,small:true,missing:false,field:false});
 /* План правок 15.12, A3 (заметка 88665): строка ступеньки короче — без smaller / larger, одна ступенька на всех
    рёбрах — «all sides» и одна подпись на чертеже; разная — рёбра с одним числом вместе, подпись у каждого ребра по
    его середине (раньше на длинных рёбрах уезжала вдоль них, на левом и правом — в разные стороны). */
 eq('A3: шапка — без smaller / larger, «step 1 1/16 all sides» или «step A,B,C 1 1/16 · D 1/2»; чертёж — одна STEP n / ALL SIDES в две строки или STEP у середины каждого ребра',await t.p.evaluate(()=>{
  const v=x=>({inset:x,edgeOps:{},mirror:false});
  const one=(inset,mm)=>{
   const line=suOrder({'0':v(inset)},'',true),S=salesLineGeometryShape(line),res=ShapeModule.compute(S),names=shapeEdgeNames(res.geometry),info=salesLineStepInfo(line,soDraft);
   const ids=res.geometry.edges.map(e=>e.id),step=salesStepDrawingData(info,names);
   const d=new DOMParser().parseFromString(ShapeModule.productionSvg(res,mm?{metric:{interactive:true},step}:{annotation:{interactive:true},step}),'image/svg+xml');
   const st=[...d.querySelectorAll('.shape-step-layer text')].filter(x=>/^(STEP |ALL SIDES$)/.test(x.textContent));
   /* У вертикальных рёбер (поворот ±90) середина — по y: левая и правая подпись на одной высоте. */
   const vy=st.filter(x=>/^STEP /.test(x.textContent)&&/rotate\((-)?90 /.test(x.getAttribute('transform')||'')).map(x=>Math.round(+x.getAttribute('y')));
   return {ids,head:[salesStepLiteText(info,0,names),salesStepLiteText(info,1,names)],step:st.map(x=>x.textContent).sort(),same:vy.length===2&&Math.abs(vy[0]-vy[1])<=1};
  };
  const base=one({A:'1'}),ids=base.ids,all={},mix={};ids.forEach((id,k)=>{all[id]='1 1/16';mix[id]=k===ids.length-1?'1/2':'1 1/16';});
  const a=one(all),m=one(mix),am=one(all,true),nm=shapeEdgeNames(ShapeModule.compute(salesLineGeometryShape(suOrder({'0':v(all)},'',true))).geometry),nmOf=id=>nm[id]||id;
  const size=/^[\d /]+″ × [\d /]+″$/;
  return {n:ids.length,all:[a.head[0].replace(/^[\d /]+″ × [\d /]+″ · /,''),size.test(a.head[1]),a.step],
   mix:[m.head[0].replace(/^[\d /]+″ × [\d /]+″ · /,'')===('step '+ids.slice(0,-1).map(nmOf).join(',')+' 1 1/16 · '+nmOf(ids[ids.length-1])+' 1/2'),m.step.length,m.step.some(x=>/ALL SIDES/.test(x)),m.same],
   mm:am.step.length===2&&am.step[0]==='ALL SIDES'&&/^STEP [\d.]+$/.test(am.step[1]),word:[a.head,m.head].flat().some(x=>/smaller|larger/.test(x))};
 }),{n:4,all:['step 1 1/16 all sides',true,['ALL SIDES','STEP 1 1/16']],mix:[true,4,false,true],mm:true,word:false});
 eq('без ошибок страницы',t.errs,[]);
 await t.c.close();
};
