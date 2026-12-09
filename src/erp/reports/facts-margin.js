/* =====================================================================
   reports/facts-margin  ·  facts-1.0
   Маржа заказов в отчётах: продажи до HST, себестоимость, маржа и
   накладные Data → Setup — по дню создания заказа.
   IN : DB.salesOrder, salesListValue (колонки Sales Cost и Margin $ —
        erp/sales/order-cost), archiveIndex (строка Sales на день ухода),
        накладные в месяц costPeriodOverheads
   OUT: repMarginFacts({range}) — строка на заказ и строка накладных на день;
        repMarginWarm(range) — заказы периода, которые считать заранее
   Правило: файл ничего не рисует.

   Владелец, 08.12.2026: накладные на заказы не делятся — «система сама
   посчитает средний процент и сумму маржи» за период. Источник — только с
   галочкой Cost & margin.
   · Числа заказа — те же, что в колонках Sales Cost и Margin $ (живой —
     salesListValue, ушедший в архив — его строка Sales на день ухода):
     отчёт и Sales не расходятся. Sales до HST = Cost + Margin $; заказ без
     себестоимости или без итога в деньги не входит — как в итогах Margin
     Sales.
   · Заказ — не квота и не отменённый (отменённое — не продажа, как в
     Finance). Подгруженный из архива заказ не считается дважды; на
     просмотре (archiveViewing) — строкой архива, не по сегодняшним ценам.
     День архивного — из createdAt (salesListIsoDay), как у живого.
   · Себестоимость неизвестна (Partial, валюта не CAD) — заказ в Orders,
     деньги пусты.
   · Накладные — строка на каждый день: сумма в месяц / средний месяц
     (costPeriodOverheads). Дни — период отчёта, не дальше сегодня; без
     начала периода — с первого заказа, как Sales без фильтра Created.
     Средний месяц — 365.25 / 12 = 30.4375 дня. Сумма в месяц — сегодняшняя
     (истории правок у Data → Setup нет).
     Накладные — у фирмы, а не у клиента: фильтр по клиенту их отсекает.
   ===================================================================== */
/* Период уходит и сюда, как в Products sold: себестоимость считается только
   у заказов периода — месяц на годе не ждёт расчёта всего года. Посчитанное
   помнят orderCost и строка Sales (erp/read-scope) — второй график берёт
   готовое. */
function repMarginOrderRows(range){
 const a=range&&range[0]||'',b=range&&range[1]||'',inside=d=>!!d&&(!a||d>=a)&&(!b||d<=b)||!a&&!b;
 const rows=[],seen=new Set(),money=(cost,profit)=>{
  const c=cost==null||cost===''?null:+cost,p=profit==null||profit===''?null:+profit,ok=Number.isFinite(c)&&Number.isFinite(p);
  return ok?{sales:finMoney(c+p),cost:c,profit:p,net:p}:{sales:null,cost:null,profit:null,net:null};
 };
 /* Заказ из архива на просмотре лежит в DB, но считается строкой архива (аудит Codex, C9). */
 const viewing=o=>typeof archiveViewing==='function'&&archiveViewing(o)&&typeof archiveIndex!=='undefined'&&archiveIndex.has(o.id);
 (DB.salesOrder||[]).forEach(o=>{
  if(!o||salesIsQuote(o)||salesIsDraft(o)||o.status==='cancelled'||viewing(o))return;seen.add(o.id);
  const day=salesListIsoDay(o.createdAt);if(!inside(day))return;
  const info=salesListInfo(o),c=info.c||{},row={id:o.id,kind:'Order',created:day,order:o.businessNumber||'',customerId:o.customerId||'',rep:c.salesRep||'',orders:1,over:0};
  /* Деньги строки — ленивые (repLazy): список значений Customer / Sales rep / Row читает только своё поле и себестоимость
     не считает (аудит Codex 08.12.2026, C14: 30 с на ×4 ради списка клиентов). */
  let m=null;const once=()=>m||(m=money(salesListValue(info,'cost'),salesListValue(info,'profit')));
  ['sales','cost','profit','net'].forEach(k=>repLazy(row,k,()=>once()[k]));
  rows.push(row);
 });
 if(typeof archiveIndex!=='undefined'){
  const cust=readMemo('repMarginCust',[DB.customer],()=>new Map((DB.customer||[]).map(x=>[x.id,x])));
  archiveIndex.forEach((x,id)=>{
   if(seen.has(id)||x.kind!=='order'||x.status==='cancelled')return;const r=x.row||{},day=salesListIsoDay(x.createdAt)||r.created;if(!inside(day))return;
   rows.push(Object.assign({id,kind:'Order',created:day,order:x.number||'',customerId:x.customerId||'',rep:(cust.get(x.customerId)||{}).salesRep||'',orders:1,over:0},money(r.cost,r.profit)));
  });
 }
 return rows;
}
/* Заказы периода без посчитанной себестоимости (costReady): отчёт считает их заранее кусками ≤ 50 мс с процентом, а запрос
   берёт готовое (аудит Codex 08.12.2026, C13: без архива This year — одна задача 26 с на ×4). */
function repMarginWarm(range){
 const a=range&&range[0]||'',b=range&&range[1]||'',inside=d=>!!d&&(!a||d>=a)&&(!b||d<=b)||!a&&!b;
 return (DB.salesOrder||[]).filter(o=>o&&!salesIsQuote(o)&&!salesIsDraft(o)&&o.status!=='cancelled'&&!(typeof archiveViewing==='function'&&archiveViewing(o))&&!costReady(o)&&inside(salesListIsoDay(o.createdAt)));
}
function repMarginFacts(h){
 const range=h&&h.range,orders=repMarginOrderRows(range),today=finToday();
 let from=range&&range[0]||'';
 if(!from)orders.forEach(r=>{if(r.created&&(!from||r.created<from))from=r.created;});
 const to=[range&&range[1]||today,today].sort()[0],one=from?costPeriodOverheads(from,from):null;
 if(!one||to<from)return orders;
 const per=one.over,out=orders.slice();
 for(let d=from;d<=to;d=repAddDays(d,1))out.push({id:'OH|'+d,kind:'Overheads',created:d,order:'',customerId:'',rep:'',orders:0,sales:null,cost:null,profit:null,over:per,net:-per});
 return out;
}
