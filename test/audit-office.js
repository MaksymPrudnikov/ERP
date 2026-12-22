/* Отчёты, даты и экраны по аудиту 22.12.2026: черновик не долг (№17), возврат в On account (№18), свой налог не выручка (№19), дата
   вечером по Торонто (№30), высота 66 на чертеже (№31), отверстия на стикере (№32), Sales rep в отчётах (№37), итог на 1280 (№39). */
module.exports=async function({page,eq,ok}){
 console.log('audit office');const t=await page(undefined,{width:1280,height:800}),p=t.p;await require('./optimization-fixture')(p);
 await p.evaluate(()=>{window.alert=()=>{};window.confirm=()=>true;oqReset();DB.receipt=[];DB.refund=[];});

 eq('№17: черновик заказа в Reports → Balances не долг, как в Finance',await p.evaluate(()=>{
  const c=oqCustomer({legalName:'Office Ltd',code:'AO-1',salesRep:'Ann'}),id=oqOrder(c);salesDraftDrop();window.aoId=id;window.aoC=c.id;const before=repBalanceFacts().length,o=salesRecord(id);
  const d=normalizeSalesOrder(Object.assign(JSON.parse(JSON.stringify(o)),{id:'SO-DRAFT',businessNumber:'99001',isDraft:true}));DB.salesOrder.push(d);touch();
  const r=[before,repBalanceFacts().length,finOrderCounts(salesRecord('SO-DRAFT'))];DB.salesOrder=DB.salesOrder.filter(x=>x.id!=='SO-DRAFT');touch();return r;}),[1,1,false]);

 eq('№18: On account в Reports → Payments — за вычетом возврата, как в Finance',await p.evaluate(()=>{
  DB.receipt.push(normalizeReceipt({id:'RC-1',number:'R-1',customerId:aoC,date:finToday(),method:'cheque',currency:'CAD',amount:500,allocations:[]}));
  finCreateRefund({receiptId:'RC-1',amount:120,date:finToday(),method:'cheque',reason:'Returned'});touch();
  const f=repReceiptFacts().find(x=>x.id==='RC-1');return [f.amount,f.onAccount,finReceiptOnAccount(DB.receipt[0])];}),[500,380,380]);

 eq('№19: свой сбор с галочкой Tax — не выручка: маржа, Products · sold, комиссия; сумма заказа та же; без галочки — как было',await p.evaluate(()=>{
  const keep=JSON.stringify(DB.orderSetup),out=[];
  try{
   orderSetupChargeAdd();const id=DB.orderSetup.charges[0].id;[['name','PST'],['kind','percent'],['value','7'],['enabled',true]].forEach(([k,v])=>orderSetupChargeSet(id,k,v));orderSetupCodeToggle(0,id,true);
   [false,true].forEach(tax=>{orderSetupChargeSet(id,'com',true);orderSetupChargeSet(id,'tax',tax);
    const oid=oqOrder(salesFindCustomer(aoC),{customerPo:'TAX-'+tax});salesDraftDrop();const o=salesRecord(oid),t=finOrderTotals(o),pst=t.extra[0].amount,cost=orderCost(o),sold=salesMoney(repSoldFacts().filter(x=>x.orderId===oid).reduce((n,x)=>n+(x.amount||0),0));
    out.push({pst:pst>0,revenue:salesMoney(t.grand-t.hst-cost.revenue-(tax?pst:0)),sold:salesMoney(t.grand-t.hst-sold-(tax?pst:0)),com:t.comExcluded===salesMoney(t.hst+(tax?pst:0)),grand:salesMoney(t.grand)});});
   navGo('masterdata');mdSetTab('setup');render();const box=document.querySelector('[data-setup-charge-tax="'+id+'"]'),com=document.querySelector('[data-setup-charge-com="'+id+'"]');
   return {a:out[0],b:out[1],same:out[0].grand===out[1].grand,ui:[!!box&&box.checked,!!com&&com.disabled&&!com.checked]};
  }finally{DB.orderSetup=JSON.parse(keep);normalizeOrderSetup();}
 }).then(r=>{delete r.a.grand;delete r.b.grand;return r;}),{a:{pst:true,revenue:0,sold:0,com:true},b:{pst:true,revenue:0,sold:0,com:true},same:true,ui:[true,true]});

 eq('№37: Sales rep клиента сменили — отчёты сразу показывают нового',await p.evaluate(()=>{
  const see=()=>[repOrderFacts(),repOrderedFacts()].map(l=>[...new Set(l.filter(x=>x.customerId===aoC).map(x=>x.rep))].join());const a=see();salesFindCustomer(aoC).salesRep='Bob';touch();return [a,see()];}),[['Ann','Ann'],['Bob','Bob']]);

 eq('№32: отверстия Fabrication — на стикере, у зеркального стекла отражены; раскрою прямоугольник с отверстием не фигура',await p.evaluate(()=>{
  const out=[];['rectangle','custom'].forEach(kind=>{cancelShapeEdit();tab='configurators';openShapeNew(kind);sDraft.thickness='6';sDraft.w='40';sDraft.h='60';if(kind==='custom')sDraft.polygon=[[0,0],[40,0],[40,60],[10,60]].map((q,i)=>({id:'PV'+(i+1),x:''+q[0],y:''+q[1]}));
   sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({type:'hole',x:6,y:5,diameter:'1',count:2,spacing:3,axis:'vertical'})];sDraft.lites={1:{mirror:true,inset:{},edgeOps:{}}};const def=normalizeShapeDef(JSON.parse(JSON.stringify(sDraft)));cancelShapeEdit();
   const id=oqOrder(salesFindCustomer(aoC),{customerPo:'H-'+kind});salesDraftDrop();salesOrderEdit(id);salesSetUnitType('double');const l=normalizeSalesOrderLine({makeupId:soDraft.makeups[0].id,width16:640,height16:960,qty:1});def.id='SH-AO-'+kind;def.ownerLineId=l.id;DB.shapeDef.push(def);l.shapeRef=normalizeShapeRef({id:def.id,revision:def.revision||0});
   const o=soDraft;o.lines=[l];const plan=salesEffectiveCuttingPlan(l,salesLineGeometryShape(l),o),holes=x=>x&&x.holes.map(h=>[h.x,h.y,h.d].join(' ')).join(' | ');
   out.push(glassBatchComponents(o,l).filter(c=>!c.missing).map(c=>holes(stkGlassData('production',o,l,c,1,{}).shape)),!!stkShapeOf(plan.lites[0]));salesDraftDrop();});return out;}),
  [['6 5 1 | 6 8 1','34 5 1 | 34 8 1'],false,['6 5 1 | 6 8 1','34 5 1 | 34 8 1'],true]);

 eq('№31: высота 66 (число, которое читается вверх ногами) стоит рядом с линией — без NaN',await p.evaluate(()=>{
  const K=ShapeSketch,S=K.empty(),ids=[[0,0],[40,0],[40,66],[5,66]].map(q=>K.addPt(S,q[0],q[1]).id);ids.forEach((id,i)=>K.addSide(S,id,ids[(i+1)%4]));cancelShapeEdit();tab='configurators';openShapeNew('rectangle');sDraft.thickness='6';shapeSketchSave(S);
  const svg=document.getElementById('app').innerHTML,r=[/rotate\([^)]*NaN/.test(svg),svg.includes('data-metric-role')];cancelShapeEdit();return r;}),[false,true]);

 await p.evaluate(()=>{salesFindCustomer(aoC).legalName='Harbourfront Architectural Glass & Metal Incorporated';for(let i=0;i<12;i++){const id=oqOrder(salesFindCustomer(aoC),{customerPo:'PROJECT-2026-LONG-'+i});salesDraftDrop();salesRecord(id).lines.forEach(l=>{l.qty=2;});}touch();navGo('finance');[...document.querySelectorAll('#app button')].find(b=>/^Due dates/.test(b.textContent.trim())).click();});await p.waitForTimeout(300);
 eq('№39: Due dates на 1280 — итоги целиком',await p.evaluate(()=>{const f=[...document.querySelectorAll('#app tfoot td')].filter(td=>/\$/.test(td.textContent));return [f.length>0,f.filter(td=>td.scrollWidth>td.clientWidth+1).map(td=>td.textContent)];}),[true,[]]);

 /* 21 декабря, 20:30 в Торонто — по Гринвичу уже 22-е. */
 const cdp=await t.c.newCDPSession(p);await cdp.send('Emulation.setTimezoneOverride',{timezoneId:'America/Toronto'});await t.c.clock.setFixedTime(new Date('2026-12-22T01:30:00Z'));
 eq('№30: вечером печатается сегодняшний день, заказ архива — в своём дне',await p.evaluate(()=>{
  const printed=DOC_FORM_FIELDS.find(f=>f.k==='printed').v();const at='2026-12-22T01:30:00.000Z',inside=r=>archiveSpanIn({createdAt:at,day:'2026-12-21',row:{}},[r]);
  return [finToday(),/21/.test(printed)&&!/22/.test(printed.replace(/\d+:\d+/,'')),inside(['2026-12-21','2026-12-21']),inside(['2026-12-22','2026-12-22'])];}),['2026-12-21',true,true,false]);
 ok('ошибок страницы нет',!t.errs.length,t.errs);await t.c.close();
};
