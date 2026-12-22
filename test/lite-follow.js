/* Стекло со своей формой едет за строкой: размер, контур, набор кромки. 22.12.2026, поиск похожих ошибок: строка 15 × 79 1/2 → 16 × 80, а
   Lite 1 со своей формой резался по старому размеру, и Save молчал. */
module.exports=async function({page,eq}){
 console.log('lite-follow');const t=await page();
 await require('./optimization-fixture')(t.p);
 await t.p.evaluate(()=>{
  window.lfOrder=function(change){
   oqReset();salesLitesLeft=new Set();salesLinesResized=new Set();const id=oqOrder(oqCustomer({legalName:'Follow Co'}));salesOrderEdit(id);soDraft.lines=soDraft.lines.slice(0,1);
   const l=soDraft.lines[0];l.qty=1;l.width16=15*16;l.height16=79.5*16;salesSyncShapeFromLine(l);const s=salesDetachLiteShape(l.id,0);
   s.manufacturingItems=[{id:'H1',type:'hole',diameter:'1',x:'3',y:'5'}];if(change)change(s);DB.shapeDef[DB.shapeDef.findIndex(x=>x.id===s.id)]=normalizeShapeDef(s);
   l.liteShapes['0']=salesShapeRefFrom(salesShapeByRef(l.liteShapes['0']));touch();render();return l;
  };
  window.lfCut=l=>salesEffectiveCuttingPlan(l,salesLineGeometryShape(l),soDraft).lites.map(x=>dimIn16(x.finishedW)+' × '+dimIn16(x.finishedH));
  window.lfHoles=l=>(salesLineLiteShape(l,0).manufacturingItems||[]).length;
 });
 const type=async(w,h)=>{const d=await t.p.$$('input.line-dim');await d[0].click({clickCount:3});await t.p.keyboard.type(w);await t.p.keyboard.press('Tab');await t.p.keyboard.type(h);await t.p.keyboard.press('Tab');await t.p.waitForTimeout(60);};
 await t.p.evaluate(()=>{lfOrder();});await type('16','80');
 eq('размер в строке: Lite 1 со своей формой режется по новому размеру, отверстие на месте, Save не спрашивает; в сохранённом заказе — то же',await t.p.evaluate(()=>{
  const l=soDraft.lines[0],cut=lfCut(l),holes=lfHoles(l),warn=salesLiteSizeWarnings(soDraft),ok=salesOrderSave();const id=soDraft.id;salesDraftDrop();
  const o=salesRecord(id),r=o.lines[0],q=salesEffectiveCuttingPlan(r,salesLineGeometryShape(r),o);
  return {cut,holes,warn,ok,saved:q.lites.map(x=>dimIn16(x.finishedW)),step:salesLineStepInfo(r,o).step};
 }),{cut:['16″ × 80″','16″ × 80″'],holes:1,warn:[],ok:true,saved:['16″','16″'],step:false});
 await t.p.evaluate(()=>{lfOrder(s=>{s.w='14';s.h='78';});});await type('16','80');
 eq('своя форма другого размера (ступенчатый юнит) — как ввели, Save говорит о ней; свою форму открыли и сохранили — молчит',await t.p.evaluate(()=>{
  const l=soDraft.lines[0],cut=lfCut(l),warn=salesLiteSizeWarnings(soDraft);salesOpenLiteShape(l.id,0);saveShape();return {cut,warn,after:salesLiteSizeWarnings(soDraft)};
 }),{cut:['14″ × 78″','16″ × 80″'],warn:['Line 1 · Lite 1 keeps its own shape 14″ × 78″; the unit is 16″ × 80″.'],after:[]});
 eq('общая форма в редакторе: размер и вид фигуры — у Lite 1 тоже; вырез не помещается — Lite 1 прежний, отверстие за стеклом — размер новый; о том и другом Save спросит',await t.p.evaluate(()=>{
  const out={};let l=lfOrder();salesOrderConfigureShape(0);sDraft.w='20';sDraft.h='60';saveShape();out.size=lfCut(soDraft.lines[0]);
  l=lfOrder();salesOrderConfigureShape(0);setShapeType('raked');sDraft.w='15';sDraft.h='79 1/2';sDraft.params.shortHeight='70';saveShape();out.raked=[salesLineLiteShape(soDraft.lines[0],0).type,lfHoles(soDraft.lines[0]),lfCut(soDraft.lines[0])];
  l=lfOrder(s=>{s.features=[{id:'C',type:'cutout',x:'9',y:'20',width:'4',height:'4'}];});l.width16=10*16;salesSyncShapeFromLine(l);out.small=[lfCut(l),salesLiteSizeWarnings(soDraft)];
  l=lfOrder(s=>{s.manufacturingItems[0].x='13';});l.width16=10*16;salesSyncShapeFromLine(l);out.hole=[lfCut(l),salesLiteSizeWarnings(soDraft)];return out;
 }),{size:['20″ × 60″','20″ × 60″'],raked:['raked',1,['15″ × 79 1/2″','15″ × 79 1/2″']],small:[['15″ × 79 1/2″','10″ × 79 1/2″'],['Line 1 · Lite 1 keeps its own shape 15″ × 79 1/2″; the unit is 10″ × 79 1/2″.']],hole:[['10″ × 79 1/2″','10″ × 79 1/2″'],['Line 1 · Lite 1 · Hole at 13″, 5″: the center is outside the glass — not in the DXF.']]});
 eq('Edgework Set: полируют оба стекла; кромка, заданная на своей форме, остаётся',await t.p.evaluate(()=>{
  const set=salesNormalizeServiceSet({id:'S1',code:'P1',mode:'perimeter',perimeter:[{type:'Flat Polish'}]},0),go=l=>{salesApplySetOpsToShape(l,set);const s=salesLineGeometryShape(l);return salesPrintRoute(l,soDraft,s,ShapeModule.compute(s)).lites.map(x=>x.stations.map(y=>y.code).filter(c=>/POLISH|ARRIS|CNC/.test(c)).join('+'));};
  const a=go(lfOrder()),b=go(lfOrder(s=>{ShapeModule.compute(s).edges.forEach(e=>{s.edgeOps[e.id]=[shapeNormalizeOp({type:'Rough Arris'})];});}));return {a,b};
 }),{a:['POLISH','POLISH'],b:['ARRIS','POLISH']});
 eq('деньги: своя форма больше строки — юнит по самому большому стеклу, столько же, сколько тот же юнит большой строкой; меньше или такая же — по строке',await t.p.evaluate(()=>{
  const price=l=>{const p=salesLineCommercialPrice(l,soDraft);return [p.areas.billable,salesExact(p.materials)];};
  const own=(w,h)=>price(lfOrder(s=>{s.manufacturingItems=[];s.w=w;s.h=h;}));
  const big=()=>{const l=lfOrder(s=>{s.manufacturingItems=[];});salesDropLineLiteShapes(l);l.liteShapes={};l.width16=20*16;l.height16=90*16;salesSyncShapeFromLine(l);const s=salesShapeByRef(l.shapeRef);s.lites={'1':{inset:{A:'5'},edgeOps:{},mirror:false}};return price(l);};
  const l=lfOrder(s=>{s.manufacturingItems=[];s.w='20';s.h='90';}),it={sub:[]};docItemDetails(it,{},l,null,soDraft);
  const k=lfOrder(),same={sub:[]};docItemDetails(same,{},k,null,soDraft);
  return {own:own('20','90'),big:big(),small:own('14','78'),equal:price(lfOrder()),paper:it.sub.map(x=>x.text),none:same.sub.length};
 }),{own:[12.5,177.5],big:[12.5,177.5],small:[8.4,119.28],equal:[8.4,119.28],paper:['Largest glass 20″ × 90″'],none:0});
 eq('lite-follow: без ошибок страницы',t.errs,[]);await t.c.close();
};
