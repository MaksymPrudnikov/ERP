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
 eq('lite-own: без ошибок страницы',t.errs,[]);await t.c.close();
};
