/* Старые отпечатки количеств (sales/line-measure, 10.12.2026): в простое заказы
   в работе получают свежие количества, как при Save — суммы, дата правки и
   журнал заказа те же; открытый заказ ждёт; расхождение суммы — заказ не
   пишется. Сумма в памяти (finTotalsKeep) забывается, когда приходит фигура,
   на которую ссылается строка заказа, — и новая (аудит Codex 10.12.2026). */
module.exports=async function({page,eq}){
 console.log('sales · stale measures refresh');const t=await page(undefined,{width:1440,height:1000});
 await require('./optimization-fixture')(t.p);
 await t.p.evaluate(()=>{
  /* Отпечаток «старый»: как после смены правил количеств — записанное не сходится. */
  window.mrStale=ids=>{storageCommand(()=>{ids.forEach(id=>(salesRecord(id).lines||[]).forEach(l=>{if(l.measure)l.measure=Object.assign({},l.measure,{sig:'0000000000000000'});}));return true;},{salesOrder:ids});};
  window.mrRun=()=>{salesMeasureRefreshAt=0;salesMeasureRefreshPending=[];const out=[];for(let i=0;i<200;i++){const r=salesMeasureRefreshStep();if(r.wrote)out.push(r.wrote);if(r.done)break;}return out;};
  window.mrTotals=ids=>readScope(()=>ids.map(id=>JSON.stringify(salesOrderCommercialTotals(salesRecord(id)))));
 });

 eq('старые отпечатки — свежие количества в базе, как при Save: суммы, дата правки и журнал заказа те же; открытый заказ ждёт',await t.p.evaluate(()=>{
  oqReset();const c=oqCustomer({}),ids=[oqOrder(c),oqOrder(c),oqOrder(c)];soDraft=null;soEdit=null;
  mrStale(ids);const stale=ids.map(id=>salesMeasureStale(salesRecord(id)));
  const before=mrTotals(ids),upd=ids.map(id=>salesRecord(id).updatedAt),events=(DB.orderEvent||[]).length;
  /* Открыт третий заказ — его не трогают. */
  salesOrderEdit(ids[2]);const wrote=mrRun();soDraft=null;soEdit=null;
  const fresh=ids.map(id=>salesMeasureStale(salesRecord(id))),stored=ids.map(id=>!/0000000000000000/.test((storageBase.get('salesOrder').get(id)||{}).t||''));
  return {stale,fresh,stored,same:JSON.stringify(mrTotals(ids))===JSON.stringify(before),updated:JSON.stringify(ids.map(id=>salesRecord(id).updatedAt))===JSON.stringify(upd),
   log:(DB.orderEvent||[]).length===events,written:wrote.reduce((n,w)=>n+w.written,0),ok:wrote.every(w=>w.ok)};
 }),{stale:[true,true,true],fresh:[false,false,true],stored:[true,true,false],same:true,updated:true,log:true,written:2,ok:true});

 eq('сумма «после» не совпала с «до» — заказ не пишется, отпечаток прежний, ошибка в консоли',await t.p.evaluate(()=>{
  oqReset();const id=oqOrder(oqCustomer({}));soDraft=null;soEdit=null;mrStale([id]);
  const keep=window.salesOrderCommercialTotals,err=console.error;let n=0,said='';
  console.error=m=>{said=String(m);};
  /* «До» считается в куске, «после» — в записи: подменяем только расчёт в записи. */
  window.salesOrderCommercialTotals=function(o){const r=keep.apply(this,arguments);return storageDepth?Object.assign({},r,{grand:(r.grand||0)+1}):r;};
  try{const wrote=mrRun();n=wrote.reduce((a,w)=>a+w.written,0);}
  finally{window.salesOrderCommercialTotals=keep;console.error=err;}
  return {written:n,stale:salesMeasureStale(salesRecord(id)),said:/Measure refresh changed totals/.test(said)};
 }),{written:0,stale:true,said:true});

 eq('сумма в памяти забывается, когда приходит фигура строки — и новая, которой не было; чужой заказ остаётся',await t.p.evaluate(()=>{
  const keep=storageBase.get('shapeDef'),saved=finTotalsKeep;
  try{
   finTotalsKeep=new Map([['A',{order:{lines:[{id:'L1',shapeRef:{id:'S7'}}]}}],['B',{order:{lines:[{id:'L2',liteShapes:{'1':{id:'S8'}}}]}}],['C',{order:{lines:[{id:'L3'}]}}]]);
   storageBase.set('shapeDef',new Map());
   finTotalsForget([{tbl:'shapeDef',id:'S7',seq:1,data:'{"id":"S7","ownerLineId":"L1"}'}]);const one=[...finTotalsKeep.keys()];
   finTotalsForget([{tbl:'shapeDef',id:'S8',seq:2,data:'{"id":"S8"}'}]);
   return {one,two:[...finTotalsKeep.keys()]};
  }finally{if(keep)storageBase.set('shapeDef',keep);else storageBase.delete('shapeDef');finTotalsKeep=saved;}
 }),{one:['B','C'],two:['C']});
};
