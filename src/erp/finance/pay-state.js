/* =====================================================================
   erp/finance/pay-state  ·  pay-state-1.0
   Отметка «оплачен / не оплачен» у заказа — для компьютеров, куда сервер не отдаёт цен.
   IN : DB.salesOrder, DB.receipt, условия оплаты заказа (DB.financeTerms); набор изменений записи (touch, erp/storage)
   OUT: financeTerms.pay; finPayState, finPayCapture, finPayMark, finPayAuto; finOwes — должен ли клиент по заказу

   Цены и суммы заказа видят Sales, Finance и Commissions (владелец, 22.10.2026: «цены не должны доходить до пользователя»;
   erp_money_keys в tools/supabase/schema.sql). Отгрузке и батчу нужно одно: можно ли отдать стекло. Это слово и лежит в условиях
   оплаты заказа — их строка есть у каждого заказа, видна всем, и каждая оплата её и так сверяет и пишет (CLOUD_CHECK.receipt).
   pay: paid — оплачен; part — остался долг; due — и депозит не внесён; open — цена заказа неполная. Нет — ещё не отмечен.
   Ставит компьютер, которому цены видны, той же записью, что меняет заказ или оплату; пропущенное (юниты отменил компьютер без цен,
   база до 25.12.2026) — проходом в простое и перед Upload. Без сервера отметки не нужны и не пишутся.
   ===================================================================== */
function finPayState(o){
 const t=salesOrderCommercialTotals(o),total=t.complete&&finCurrency(o)==='CAD'?finMoney(t.grand):null;if(total==null)return 'open';
 const paid=finOrderPaid(o.id).paid,terms=finTermsFor(o),pct=terms.paymentMode==='cash'?paymentDepositPercent(terms):0;
 return total-paid<=0?'paid':paid<salesMoney(total*pct/100)?'due':'part';
}
/* Долг по отметке — у заказа без цен; у остальных — по суммам. */
function finOwes(o){const b=finOrderBalance(o);return b.hidden?b.pay==='due'||b.pay==='part':b.balance!=null&&b.balance>0;}
/* Отметки заказов ids: какие условия оплаты изменились — их ключи. */
function finPayWrite(ids){
 const out=[],terms=new Map((DB.financeTerms||[]).map(t=>[t.orderId,t]));
 (DB.salesOrder||[]).forEach(o=>{
  const t=o&&ids.has(o.id)&&terms.get(o.id);if(!t||!finOrderCounts(o)||salesPricesHidden(o)||typeof archiveViewing==='function'&&archiveViewing(o))return;
  const pay=finPayState(o);if(t.pay!==pay){t.pay=pay;out.push(o.id);}
 });
 if(out.length)finMark('financeTerms');
 return out;
}
/* touch(): набор изменений тронул заказ, его оплату или условия — отметка едет той же записью. only — область записи: в неё
   добавляются изменённые условия. Станция денег не меняет — скан этого не считает. */
function finPayCapture(changes,only){
 if(typeof cloudSync==='undefined'||!cloudSync.on||tab==='station'||typeof storageImporting!=='undefined'&&storageImporting)return false;
 const ids=new Set(),row=t=>{try{return t?JSON.parse(t):null;}catch(e){return null;}};
 changes.forEach(c=>{
  if(c.del)return;
  if(c.tbl==='salesOrder'||c.tbl==='financeTerms')ids.add(c.id);
  else if(c.tbl==='receipt'){const was=(storageBase.get('receipt')||new Map()).get(c.id);[row(c.data),row(was&&was.t)].forEach(r=>cloudAllocated(r).forEach((n,id)=>ids.add(id)));}
 });
 const out=ids.size?finPayWrite(ids):[];if(!out.length)return false;
 if(only&&only.get('financeTerms')!==null)only.set('financeTerms',new Set([...(only.get('financeTerms')||[]),...out]));
 return true;
}
/* Все заказы: ответ — сколько отметок поправлено. */
function finPayMark(){
 const all=new Set((DB.salesOrder||[]).map(o=>o&&o.id));let n=0;
 const out=storageCommand(()=>{n=readScope(()=>finPayWrite(all)).length;return true;},()=>({financeTerms:[...all]}));
 return out.ok?n:0;
}
/* В простое, после прогрева итогов (finTotalsWarm): пропущенные отметки ставит один компьютер — тот, что держит день архива. */
function finPayAuto(){
 if(!cloudSync.on||!storageWriter||storageDepth||typeof soDraft!=='undefined'&&soDraft)return;
 cloudRpc('erp_archive_take',{day:finToday(),device:cloudDevice()}).then(ok=>{if(ok===true&&!storageDepth&&!(typeof soDraft!=='undefined'&&soDraft))finPayMark();},()=>{});
}
