/* Стекло юнита со своей формой (Own shape). Владелец, 22.12.2026: «я выбрал сандбласт для определённого стекла, но система весь юнит
   отправляет по чертежу на сандбласт». Заказ владельца: 6CLEAR / 4CLEAR FT, 15 × 79 1/2, Sandblast · Pattern · Back только у Lite 1. */
module.exports=async function({page,eq}){
 console.log('lite-own');const t=await page();
 await require('./optimization-fixture')(t.p);
 await t.p.evaluate(()=>{
  window.loOrder=function(change){
   oqReset();const id=oqOrder(oqCustomer({legalName:'Own Co'}));salesOrderEdit(id);soDraft.lines=soDraft.lines.slice(0,1);
   const l=soDraft.lines[0],m=salesMakeupById(soDraft,l.makeupId),g=glassProductByCode('4CLEAR');Object.assign(m.panes[1],{glassProductId:g.id,thicknessMm:4});
   l.qty=1;l.width16=15*16;l.height16=79.5*16;salesSyncShapeFromLine(l);
   const s=salesDetachLiteShape(l.id,0);change(s);DB.shapeDef[DB.shapeDef.findIndex(x=>x.id===s.id)]=normalizeShapeDef(s);
   l.liteShapes['0']=salesShapeRefFrom(salesShapeByRef(l.liteShapes['0']));return l;
  };
  window.loSand=s=>{s.features=[{id:'SB1',type:'sandblast',coverage:'pattern',side:'back',x:'7 1/2',y:'39 3/4'}];};
  window.loSheet=function(html){const d=document.createElement('div');d.innerHTML=html||'';
   return {lite:(d.querySelector('.sheet-lite')||{}).textContent||'unit',mark:/SANDBLAST/.test(d.querySelector('.sheet-field').textContent),
    route:[...d.querySelectorAll('.sheet-leg')].map(x=>x.querySelector('span').textContent.slice(0,6)+(/SAND/.test(x.querySelector('em').textContent)?' SAND':''))};};
 });
 eq('Sandblast у одного стекла: лист юнита — SAND только у Lite 1, у Lite 1 — свой лист с меткой и своим маршрутом; Lite 2 — лист юнита',await t.p.evaluate(()=>{
  const l=loOrder(loSand),lites=salesLineStepSheets(l,soDraft);
  return {lites,unit:loSheet(salesLineDrawing(l,null,null,soDraft).html),own:loSheet(salesLineDrawing(l,null,0,soDraft).html),other:loSheet(salesLineDrawing(l,null,1,soDraft).html).lite};
 }),{lites:[0],unit:{lite:'unit',mark:false,route:['Lite 1 SAND','Lite 2']},own:{lite:'Glass: Lite 1 of 2',mark:true,route:['Lite 1 SAND']},other:'unit'});
 eq('печать из редактора своей формы: лист этого стекла по правке до Save; у общей формы — Print / PDF ▾ с листом Lite 1',await t.p.evaluate(()=>{
  const old=printSheet,got=[];printSheet=h=>{got.push([].concat(h));return true;};
  try{
   const l=loOrder(()=>{});salesOpenLiteShape(l.id,0);sView='production';shapePrintDrawing();
   loSand(sDraft);sDraft=normalizeShapeDef(sDraft);shapePrintDrawing();const bridge=JSON.stringify(salesBridge);
   salesOrderConfigureShape(0);sView='production';sPrintMenu=true;const d=document.createElement('div');d.innerHTML=shapePrintButtonHTML();
   return {before:loSheet(got[0][0]),after:loSheet(got[1][0]),bridge,draft:salesLiteDraft,menu:[...d.querySelectorAll('[data-shape-print-menu] button')].map(b=>b.textContent)};
  }finally{printSheet=old;tab='sales';sEdit=null;sDraft=null;salesBridge=null;sPrintMenu=false;}
 }),{before:{lite:'Glass: Lite 1 of 2',mark:false,route:['Lite 1']},after:{lite:'Glass: Lite 1 of 2',mark:true,route:['Lite 1 SAND']},
  bridge:JSON.stringify({kind:'shape',lineId:await t.p.evaluate(()=>soDraft.lines[0].id),liteIndex:0}),draft:null,menu:['Unit','Lite 1','All · 2']});
 eq('цех: в Drawings — строка и Lite 1; скан Lite 1 открывает его лист, Lite 2 — лист юнита; на SAND ждут и стикер печатает только Lite 1',await t.p.evaluate(()=>{
  loOrder(loSand);salesOrderSave();const id=soDraft.id;salesDraftDrop();oqThrough(id,'batched');const o=salesRecord(id),l=o.lines[0];
  const open=g=>{stationDrawOpen(id,l.id,g.unit,g.c.index);const x=stationDrawCurrent(o);stationDrawer=null;return x.lite==null?'unit':'Lite '+(x.lite+1);};
  return {list:stationDrawItems(o).map(x=>x.lite==null?'unit':'Lite '+(x.lite+1)),glass:[...stationPieceIndex()].filter(([k,h])=>h.orderId===id).map(([k])=>{const g=stationGlass(k);
   return [g.c.lite,open(g),stationRouteOf(g).codes.includes('SAND'),stkGlassData('production',o,l,g.c,g.unit,{}).route.services.some(s=>/SANDBLAST/.test(s.text))];})};
 }),{list:['unit','Lite 1'],glass:[['1','Lite 1',true,true],['2','unit',false,false]]});
 eq('ступенчатый юнит: стекло со своей формой того же размера, что общая, печатается по своей форме, а не по общей',await t.p.evaluate(()=>{
  const l=loOrder(loSand),s=salesShapeByRef(l.shapeRef);s.lites={'1':{inset:{A:'1'},edgeOps:{},mirror:false}};
  return [salesLineStepSheets(l,soDraft),loSheet(salesLineDrawing(l,null,0,soDraft).html),loSheet(salesLineDrawing(l,null,1,soDraft).html).mark];
 }),[[0,1],{lite:'Glass: Lite 1 of 2',mark:true,route:['Lite 1 SAND']},false]);
 /* Деньги: до 22.12.2026 счёт читал только общую форму — работы своей формы стекла клиенту не ставились. */
 await t.p.evaluate(()=>{window.loRows=(l,o)=>salesLineChargeRows(l,o||soDraft).filter(r=>!/^EDGE:/.test(r.key)).map(r=>[r.key.split(':').slice(0,2).join(':'),+r.basis.toFixed(3),r.source]);
  window.loHole=(n,d)=>s=>{s.manufacturingItems=Array.from({length:n},(x,i)=>({id:'H'+i,type:'hole',diameter:d||'1',hDistance:String(3+i*3),vDistance:'5'}));};});
 eq('счёт: Sandblast одного стекла — его площадь один раз, в Services видно «Lite 1», Proforma несёт строку; сумма строки больше ровно на неё',await t.p.evaluate(()=>{
  const plain=loOrder(()=>{}),p0=salesLineCommercialPrice(plain,soDraft),l=loOrder(loSand),p=salesLineCommercialPrice(l,soDraft),row=salesLineChargeRows(l).find(r=>/sandblast/.test(r.key)),doc=docServiceRows(l,1,soDraft).find(r=>/sandblast/.test(r.key));
  return {rows:loRows(l),none:loRows(plain),label:doc.label,value:doc.value,diff:+(p.services-p0.services).toFixed(2),expect:+(row.basis*row.catalogRate).toFixed(2)};
 }),{rows:[['FEATURE:sandblast-pattern-back',8.281,'Shape feature · Lite 1']],none:[],label:'Sandblast · Pattern · Back',value:49.69,diff:49.69,expect:49.69});
 eq('отверстия: общая форма — на стёкла, что на ней живут, своя — на своё; одинаковые складываются в одну строку',await t.p.evaluate(()=>{
  const put=(l,f)=>{const s=salesShapeByRef(l.shapeRef);f(s);DB.shapeDef[DB.shapeDef.findIndex(x=>x.id===s.id)]=normalizeShapeDef(s);},n=l=>loRows(l).map(r=>[r[0],r[1],r[2]]);
  const a=loOrder(loHole(3));const only=n(a);put(a,loHole(2));const both=n(a);
  const b=loOrder(()=>{});put(b,loHole(2));const rest=n(b);
  const c=loOrder(()=>{});put(c,loHole(2));delete c.liteShapes['0'];const shared=n(c);
  return {only,both,rest,shared};
 }),{only:[['MI:hole',3,'Manufacturing item · Lite 1']],both:[['MI:hole',5,'Manufacturing item']],rest:[['MI:hole',2,'Manufacturing item']],shared:[['MI:hole',4,'Manufacturing item']]});
 eq('радиус, вырез и нотч своей формы — тоже в счёте; у обоих стёкол свои формы — общая не считается; Lite 3 после Triple → Double не считается',await t.p.evaluate(()=>{
  const l=loOrder(s=>{s.features=[{id:'R1',type:'radius',corner:'TL',radius:'2'}];}),radius=loRows(l);
  const s=salesShapeByRef(l.shapeRef);loHole(2)(s);DB.shapeDef[DB.shapeDef.findIndex(x=>x.id===s.id)]=normalizeShapeDef(s);
  const own=salesDetachLiteShape(l.id,1);own.manufacturingItems=[];DB.shapeDef[DB.shapeDef.findIndex(x=>x.id===own.id)]=normalizeShapeDef(own);const all=loRows(l);
  const k=loOrder(()=>{});k.liteShapes={'2':k.liteShapes['0']};const x=salesShapeByRef(k.liteShapes['2']);loSand(x);
  return {radius,all,ghost:loRows(k)};
 }),{radius:[['FEATURE:radius',1,'Shape feature · Lite 1']],all:[['FEATURE:radius',1,'Shape feature · Lite 1']],ghost:[]});
 eq('× в Services снимает работу и со своей формы стекла: Sandblast; арис — со всех стёкол',await t.p.evaluate(()=>{
  const l=loOrder(loSand),key=salesLineChargeRows(l).find(r=>/sandblast/.test(r.key)).key,ok=salesRemoveShapeCharge(l.id,key),after=loRows(l),mark=salesLineLiteShape(l,0).features.length;
  const edge=salesLineChargeRows(l).find(r=>/^EDGE:/.test(r.key)).key,ok2=salesRemoveEdgeCharge(l.id,edge);
  return {ok,after,mark,ok2,edges:salesLineChargeRows(l).filter(r=>/^EDGE:/.test(r.key)).length,own:!!salesLineLiteShape(l,0),draft:salesLiteDraft};
 }),{ok:true,after:[],mark:0,ok2:true,edges:0,own:true,draft:null});
 eq('отмена юнита после SAND: Sandblast одного стекла — весь, а не половина; до SAND — ничего',await t.p.evaluate(()=>{
  loOrder(loSand);salesOrderSave();const id=soDraft.id;salesDraftDrop();oqThrough(id,'batched');const o=salesRecord(id),l=o.lines[0];
  const ids=[...stationPieceIndex()].filter(([k,h])=>h.orderId===id).map(([k])=>k),go=codes=>codes.forEach(c=>ids.forEach(p=>{const k=stationCheck(c,p);if(k.kind==='ok')stationMove(c,k,{name:'QA'},{});}));
  const works=()=>unitCharge(o,l,{pieces:ids},new Date().toISOString()).works;go(['CUT','ARRIS','HEAT']);const before=works();go(['SAND']);return {before,sand:+(works()-before).toFixed(2)};
 }),{before:4.94,sand:49.69});
 eq('заказ, сохранённый до правки: сумма прежняя, пока строку не правили; Update prices ставит Sandblast в счёт',await t.p.evaluate(()=>{
  const guard=window.GF_SCOPE_CHECK;window.GF_SCOPE_CHECK=false;
  try{loOrder(loSand);salesOrderSave();const id=soDraft.id;salesDraftDrop();salesRecord(id).lines[0].measure.rows=salesRecord(id).lines[0].measure.rows.filter(r=>!/sandblast/.test(r.key));touch();
   const has=()=>salesLineChargeRows(salesRecord(id).lines[0],salesRecord(id)).some(r=>/sandblast/.test(r.key)),old=has();
   salesOrderEdit(id);soDraft.notes='Again';salesOrderSave();salesDraftDrop();const kept=has();
   salesOrderEdit(id);salesUpdatePrices();salesOrderSave();salesDraftDrop();return {old,kept,updated:has()};
  }finally{window.GF_SCOPE_CHECK=guard;}
 }),{old:false,kept:false,updated:true});
 eq('lite-own: без ошибок страницы',t.errs,[]);await t.c.close();
};
