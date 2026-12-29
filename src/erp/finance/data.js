/* =====================================================================
   erp/finance/data  ·  finance-1.0
   Оплаты клиентов: квитанции, разнесение по заказам, депозит на счёте.
   IN : DB.receipt, DB.salesOrder, DB.customer
   OUT: баланс заказа, депозит и счёт клиента
   Правило: сумма заказа берётся из расчёта самого заказа
   (salesOrderCommercialTotals) — своих цен здесь нет. Бухгалтерии здесь тоже
   нет: владелец переносит оплаты в QuickBooks руками (14 сентября 2026),
   программа нужна, чтобы при выдаче видеть, сколько клиент внёс и сколько
   ему ещё доплатить.
   ===================================================================== */

DEFAULT.receipt=[];
if(!Array.isArray(DB.receipt))DB.receipt=[];

/* Debit и Credit card раздельно (владелец, 28 сентября 2026): сбор за карту
   берётся только с кредитки. Старое общее «Card» остаётся читаемым у прежних
   оплат, но для новых не предлагается — задним числом его не угадываем. */
const FIN_METHODS=[{k:'cash',label:'Cash'},{k:'cheque',label:'Cheque'},{k:'etransfer',label:'E-transfer'},{k:'debit',label:'Debit'},{k:'creditcard',label:'Credit card'},{k:'card',label:'Card',legacy:true}];
function finMethodLabel(k){const m=FIN_METHODS.find(x=>x.k===k);return m?m.label:'Other';}
function finMethodChoices(current){return FIN_METHODS.filter(m=>!m.legacy||m.k===current);}
function finMoney(v){const n=finMoneyIn(v);return Number.isFinite(n)?Math.round((n+Number.EPSILON)*100)/100:0;}
/* Сумма, набранная в поле: американский формат «1,234.50» и десятичная
   запятая «592,40» (владелец 24.11.2026). Поле type=number выбрасывало
   запятую — 592,40 записывалось как $59 240 (аудит, О3). Обычное число
   («99.999», «1.234») — как прежде; с запятой неоднозначное («1,2,3», три
   знака после десятичной запятой) — NaN: отказ. */
function finMoneyIn(v){
 if(typeof v!=='string')return Number(v);
 if(v.trim()!==''&&Number.isFinite(Number(v)))return Number(v);
 const m=v.replace(/[\s$]/g,'').match(/^(-?)([\d.,]*)$/);if(!m||!/\d/.test(m[2]))return v.trim()===''?0:NaN;
 const body=m[2],c=body.lastIndexOf(','),d=body.lastIndexOf('.');
 const grouped=(s,g)=>{const p=s.split(g);return /^\d{1,3}$/.test(p[0])&&p.slice(1).every(x=>/^\d{3}$/.test(x));};
 let int=body,frac='';
 if(c>=0&&d>=0){const dec=c>d?',':'.',i=Math.max(c,d);int=body.slice(0,i);frac=body.slice(i+1);if(int.includes(dec)||!grouped(int,dec===','?'.':','))return NaN;int=int.replace(/[.,]/g,'');}
 else if(c>=0||d>=0){const ch=c>=0?',':'.',p=body.split(ch);
  if(p.length===2&&p[1].length<=2){int=p[0];frac=p[1];}
  else if(grouped(body,ch)&&(ch===','||p.length>2))int=p.join('');
  else return NaN;}
 if(!/^\d*$/.test(int)||!/^\d{0,2}$/.test(frac))return NaN;
 return Number(m[1]+(int||'0')+(frac?'.'+frac:''));
}
function finUid(){
 try{if(globalThis.crypto&&typeof crypto.randomUUID==='function')return 'RCPT-'+crypto.randomUUID();}catch(e){}
 return 'RCPT-'+Date.now().toString(36).toUpperCase()+'-'+Math.random().toString(36).slice(2,9).toUpperCase();
}
function finToday(){const d=new Date(),p=v=>String(v).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());}

/* Квитанция: одна внесённая сумма. allocations — на какие заказы она ушла;
   всё, что не разнесено, лежит депозитом на счёте клиента. Разнести больше
   суммы квитанции нельзя: лишнее срезается при нормализации. */
function normalizeReceipt(r){
 r=r&&typeof r==='object'&&!Array.isArray(r)?r:{};
 const amount=Math.max(0,finMoney(r.amount)),allocations=[];let left=amount;
 (Array.isArray(r.allocations)?r.allocations:[]).forEach(a=>{
  if(!a||typeof a!=='object')return;
  const orderId=String(a.orderId||'').trim(),value=finMoney(Math.min(left,Math.max(0,finMoney(a.amount))));
  if(!orderId||value<=0)return;
  const same=allocations.find(x=>x.orderId===orderId);
  if(same)same.amount=finMoney(same.amount+value);else allocations.push({orderId,amount:value});
  left=finMoney(left-value);
 });
 const voided=r.voided===true;
 return {id:/^[A-Za-z0-9_-]{1,96}$/.test(String(r.id||''))?String(r.id):finUid(),number:String(r.number||'').trim().slice(0,20),
  date:/^\d{4}-\d{2}-\d{2}$/.test(String(r.date||''))?String(r.date):finToday(),customerId:String(r.customerId||'').trim(),
  method:FIN_METHODS.some(m=>m.k===r.method)?r.method:'cash',reference:String(r.reference||'').trim().slice(0,80),
  currency:['CAD','USD'].includes(r.currency)?r.currency:'CAD',amount,note:String(r.note||'').trim().slice(0,500),allocations,
  voided,voidReason:voided?String(r.voidReason||'').trim().slice(0,300):'',voidedAt:voided?String(r.voidedAt||''):'',
  createdAt:String(r.createdAt||''),updatedAt:String(r.updatedAt||'')};
}
function finNextReceiptNumber(){
 let max=typeof archiveFloor==='function'?archiveFloor('receipt'):0;(DB.receipt||[]).forEach(r=>{const m=String(r&&r.number||'').match(/^R-(\d+)$/);if(m)max=Math.max(max,+m[1]);});
 return 'R-'+String(max+1).padStart(4,'0');
}
function normalizeReceipts(){
 finMark('receipt');
 if(!Array.isArray(DB.receipt))DB.receipt=[];
 const orders=new Map((DB.salesOrder||[]).map(o=>[o.id,o])),ids=new Set(),numbers=new Set(),known=id=>orders.get(id)||(typeof archiveKnown==='function'?archiveKnown(id):null);
 DB.receipt=DB.receipt.filter(x=>x&&typeof x==='object'&&!Array.isArray(x)).map(x=>{
  const r=normalizeReceipt(x);
  while(ids.has(r.id))r.id=finUid();ids.add(r.id);
  /* Разнесение живёт только на заказах того же клиента. Удалённый или чужой
     заказ возвращает деньги на депозит клиента — сумма квитанции не теряется. */
  r.allocations=r.allocations.filter(a=>{const o=known(a.orderId);return !!o&&o.customerId===r.customerId&&o.kind!=='quote';});
  if(r.number&&numbers.has(r.number))r.number='';
  if(r.number)numbers.add(r.number);
  return r;
 });
 DB.receipt.forEach(r=>{if(!r.number)r.number=finNextReceiptNumber();});
}

/* Порядок документов денег: дата, затем номер числом — R-10000 после R-9999
   (строкой «R-10000» < «R-9999», и квитанция показывала чужой остаток; аудит
   Codex 08.11.2026, C10). */
function finDocOrder(x,y){return String(x.date).localeCompare(String(y.date))||String(x.number||'').localeCompare(String(y.number||''),'en',{numeric:true});}
function finActiveReceipts(){return (DB.receipt||[]).filter(r=>!r.voided);}
function finReceiptApplied(r){return finMoney((r.allocations||[]).reduce((s,a)=>s+a.amount,0));}
function finReceiptOnAccount(r){return r.voided?0:finMoney(r.amount-finReceiptApplied(r)-finRefunded(r.id));}
/* Долг и лимит — только по заказам: квота не долг, отменённый заказ тоже. */
function finOrderCounts(o){return !!o&&o.kind!=='quote'&&o.status!=='cancelled'&&o.isDraft!==true;}

/* Итоги заказа — один раз на отрисовку (erp/read-scope): Finance спрашивал их
   почти трижды на заказ (задание «База», П2). Пока пишется прайс заказа
   (salesPriceBookOf ловит его по ходу расчёта) — считать по-настоящему. */
/* Итоги заказа живут и между отрисовками: Finance после оплаты пересчитывал
   цены всех заказов с формами — на годе это и есть 26 с на слабом ПК
   (задание «База»). Запись в базу (storageBaseApply) забывает итоги своих
   заказов; правка таблицы, от которой зависит цена (прайс, клиенты,
   фигуры, настройки), — все. Таблицы ниже на цену заказа не влияют. В тестах
   (GF_SCOPE_CHECK) каждый ответ из памяти сверяется с расчётом заново. */
const FIN_TOTALS_NEUTRAL=new Set(['stationScan','stationScanSeq','productionRoute','glassBatch','cutPlan','glassPiece','glassPieceSeq','glassUnitId','glassUnitIdSeq',
 'orderEvent','masterDataEvent','authEvent','receipt','refund','financeEvent','financeExport','financeExportBatch','shipment','shipmentSeq','carrier','carrierSeq','carrierEvent','carrierCount','truck','tripKm',
 'skidReturn','sheetBreak','stockOffcut','stockOffcutSeq','inventoryEvent','consumableEvent','stockItemEvent','purchasingEvent','purchaseOrder','purchaseOrderSeq','purchaseReceipt','purchaseReceiptSeq',
 'report','archiveRunDay','terminal','skip','productionUnbatch']);
let finTotalsKeep=new Map();
/* Фигура строки (ownerLineId) — забыть её заказ; фигура библиотеки — все.
   Заказ, строка которого ссылается на фигуру (shapeRef, liteShapes), забывается
   при любой её записи — и новой: заказ и его фигура приходят с сервера разными
   порциями, сумма, посчитанная между ними без фигуры, оставалась в памяти
   (аудит Codex 10.12.2026: 810,91 вместо 1 651,83). */
/* own — своя запись (storageBaseApply): только она прогревает итоги заново. */
function finTotalsForget(changes,own){
 if(!finTotalsKeep.size)return;
 let lines=null,refs=null;
 for(const c of changes){
  if(c.tbl==='salesOrder'||c.tbl==='financeTerms')finTotalsKeep.delete(String(c.id));
  else if(c.tbl==='shapeDef'){
   if(!refs){refs=new Map();finTotalsKeep.forEach((k,id)=>(k.order&&k.order.lines||[]).forEach(l=>[l.shapeRef].concat(Object.values(l.liteShapes||{})).forEach(r=>{if(!r||!r.id)return;let set=refs.get(String(r.id));if(!set)refs.set(String(r.id),set=new Set());set.add(id);})));}
   (refs.get(String(c.id))||[]).forEach(id=>finTotalsKeep.delete(id));
   const was=storageBase.get('shapeDef'),old=was&&was.get(c.id);if(!old)continue;
   const owners=[old.t,c.del?null:c.data].filter(Boolean).map(t=>{try{return JSON.parse(t).ownerLineId||'';}catch(e){return '';}});
   if(owners.some(x=>!x)){finTotalsKeep=new Map();if(own)finTotalsWarm();return;}
   if(!lines){lines=new Map();finTotalsKeep.forEach((k,id)=>(k.order.lines||[]).forEach(l=>lines.set(l.id,id)));}
   owners.forEach(x=>{if(lines.has(x))finTotalsKeep.delete(lines.get(x));});
  }
  else if(!FIN_TOTALS_NEUTRAL.has(c.tbl==='_meta'?c.id:c.tbl)&&c.tbl!=='_archive'){finTotalsKeep=new Map();if(own)finTotalsWarm();return;}
 }
}
function finOrderTotals(order){
 if(!order||!readOn()||salesBookRec)return salesOrderCommercialTotals(order);
 const m=readMemo('finOrderTotals',[],()=>new WeakMap());let t=m.get(order);
 if(!t){
  const db=readMemo('finDbOrders',[DB.salesOrder],()=>new Set(DB.salesOrder||[])).has(order),k=db?finTotalsKeep.get(String(order.id)):null;
  if(k&&k.order===order){t=k.totals;if(typeof window!=='undefined'&&window.GF_SCOPE_CHECK)finTotalsCheck(order,t);}
  else{t=salesOrderCommercialTotals(order);if(db&&order.id)finTotalsKeep.set(String(order.id),{order,totals:t});}
  m.set(order,t);
 }
 return t;
}
/* После F5 итоги заказов считаются понемногу в простое (30 мс за шаг), и
   первый вход в Finance и Sales берёт готовое. Не на станции, не без Finance
   или Sales и не во время ввода: скан и набор заказа важнее. После F5 — сразу
   (storageStart, delay 0): с паузой 3 с вход в Sales в первые секунды считал
   суммы всего года сам — 2,9 с на слабом ПК без архива, 1,4 с с архивом
   (10.12.2026). Правка, после которой итоги забыты все (клиент, прайс,
   настройки — finTotalsForget), прогревает их заново с начала через 3 с:
   иначе следующий вход в Finance считал бы весь год (2,5 с на слабом ПК,
   задание скорости 24.11.2026). */
let finTotalsWarmTimer=null;
function finTotalsWarm(delay){
 if(typeof window==='undefined'||window.GF_NO_ARCHIVE)return;
 if(finTotalsWarmTimer)clearTimeout(finTotalsWarmTimer);
 let i=0;
 const step=()=>{
  finTotalsWarmTimer=null;
  if(tab==='station'||!accessCan('finance')&&!accessCan('sales'))return;
  if(storageDepth||Date.now()-archiveInputAt<2000){finTotalsWarmTimer=setTimeout(step,2000);return;}
  const list=DB.salesOrder||[],t=performance.now();
  readScope(()=>{while(i<list.length&&performance.now()-t<30)finOrderTotals(list[i++]);});
  if(i<list.length&&list===DB.salesOrder)finTotalsWarmTimer=setTimeout(step,0);else if(i>=list.length)finPayAuto();
 };
 finTotalsWarmTimer=setTimeout(step,delay==null?3000:delay);
}
function finTotalsCheck(order,t){const now=salesOrderCommercialTotals(order);if(JSON.stringify(now)!==JSON.stringify(t))console.error('Stale totals: '+order.id+' · '+String(new Error().stack).split('\n').slice(3,6).map(x=>x.trim().split(' ')[1]).join(' < '));}
/* Оплаты заказа: на отрисовку — указатель «заказ → разнесения» за один
   проход по оплатам (erp/read-scope): Finance спрашивает каждый заказ года,
   и каждый вопрос перебирал все оплаты. Порядок сложения тот же. */
/* asOf — только оплаты до этого дня включительно (счёт, приложенный к выписке). */
function finOrderPaid(orderId,asOf){
 let paid=0,receipts=0;
 const order=salesRecord(orderId),cur=order&&finCurrency(order);
 if(!asOf&&readOn()){
  (readMemo('finPaidByOrder',[DB.receipt],()=>{const m=new Map();finActiveReceipts().forEach(r=>r.allocations.forEach(a=>{let l=m.get(a.orderId);if(!l)m.set(a.orderId,l=[]);l.push([a.amount,finCurrency(r)]);}));return m;}).get(orderId)||[])
   .forEach(([amount,c])=>{if(!order||c===cur){paid+=amount;receipts++;}});
  return {paid:finMoney(paid),receipts};
 }
 finActiveReceipts().filter(r=>(!order||finCurrency(r)===cur)&&(!asOf||r.date<=asOf)).forEach(r=>r.allocations.forEach(a=>{if(a.orderId===orderId){paid+=a.amount;receipts++;}}));
 return {paid:finMoney(paid),receipts};
}
/* status: due — должен доплатить; paid — оплачен; overpaid — внесли больше
   суммы заказа (заказ после оплаты подешевел); incomplete — у заказа нет
   полной цены, долг посчитать нельзя; empty — пустой заказ без оплат; hidden —
   цены сюда не дошли, есть только отметка pay (erp/finance/pay-state). */
function finOrderBalance(order){
 if(salesPricesHidden(order))return {total:null,paid:0,receipts:0,balance:null,status:'hidden',hidden:true,pay:finTermsFor(order).pay||''};
 const t=finOrderTotals(order),p=finOrderPaid(order.id),total=t.complete&&finCurrency(order)==='CAD'?finMoney(t.grand):null;
 const balance=total==null?null:finMoney(total-p.paid);
 let status=t.complete&&t.grand<0?'review':total==null?'incomplete':balance>0?'due':balance<0?'overpaid':'paid';
 if(total===0&&p.paid===0)status='empty';
 return {total,paid:p.paid,receipts:p.receipts,balance,status};
}
function finCustomerDeposit(customerId,currency){
 currency=currency||'CAD';
 return finMoney(finActiveReceipts().filter(r=>r.customerId===customerId&&finCurrency(r)===currency).reduce((s,r)=>s+finReceiptOnAccount(r),0));
}
function finCustomerAccount(c){
 let due=0,dueOrders=0,incomplete=0,review=0;
 (DB.salesOrder||[]).filter(o=>o.customerId===c.id&&finOrderCounts(o)).forEach(o=>{
  const b=finOrderBalance(o);
  if(b.status==='due'){due+=b.balance;dueOrders++;}else if(b.status==='incomplete')incomplete++;else if(b.status==='review')review++;
 });
 due=finMoney(due);
 const limit=c.creditLimit!=null&&c.creditLimit!==''&&Number.isFinite(+c.creditLimit)?finMoney(c.creditLimit):null;
 return {customer:c,terms:paymentTermsLabel(c),creditLimit:limit,balanceDue:due,dueOrders,incomplete,...(review?{review}:{}),deposit:finCustomerDeposit(c.id),
  available:limit==null?null:finMoney(limit-due),overLimit:limit!=null&&due>limit};
}

/* Зачёт депозита в заказ: деньги берутся из самых старых квитанций клиента, у
   которых есть незачтённый остаток; в заказ ложится не больше его долга.
   receiptIds — только из этих квитанций (окно Allocate payments). */
function finApplyDeposit(customerId,orderId,amount,receiptIds){
 finNeedAccess();
 const order=(DB.salesOrder||[]).find(o=>o.id===orderId);
 if(!order||order.customerId!==customerId||!finOrderCounts(order)||finCurrency(order)!=='CAD')return 0;
 const b=finOrderBalance(order);if(b.status!=='due')return 0;
 let want=finMoney(Math.min(finMoney(amount),b.balance,finCustomerDeposit(customerId)));
 if(!(want>0))return 0;
 let done=0;const now=new Date().toISOString();
 finActiveReceipts().filter(r=>r.customerId===customerId&&finCurrency(r)===finCurrency(order)&&(!receiptIds||receiptIds.includes(r.id))).sort(finDocOrder).forEach(r=>{
  const free=finReceiptOnAccount(r);if(want<=0||free<=0)return;
  finEnsureHistory(r);const before=finCopy(r);
  const take=finMoney(Math.min(free,want)),a=r.allocations.find(x=>x.orderId===orderId);
  if(a)a.amount=finMoney(a.amount+take);else r.allocations.push({orderId,amount:take});
  r.updatedAt=now;want=finMoney(want-take);done=finMoney(done+take);finEvent('allocated',before,r,'Deposit applied to order '+finOrderNumber(orderId));
 });
 return done;
}
/* Окно Allocate payments: отмеченные квитанции (со старой) — в отмеченные
   заказы по порядку orderIds, каждому не больше его долга. amount — потолок
   (Ask amount); без него разносится сколько хватает. */
function finAllocate(customerId,orderIds,receiptIds,amount){
 finNeedAccess();
 let left=amount==null?Infinity:finMoney(amount),done=0;
 (orderIds||[]).forEach(id=>{
  const o=(DB.salesOrder||[]).find(x=>x.id===id);if(!o||!(left>0))return;
  const b=finOrderBalance(o);if(b.status!=='due')return;
  const got=finApplyDeposit(customerId,id,Math.min(left,b.balance),receiptIds||[]);
  if(left!==Infinity)left=finMoney(left-got);done=finMoney(done+got);
 });
 return done;
}
/* Заказ ушёл в архив, а его квитанция осталась (на ней свободный остаток).
   Снять с него деньги (Void, правка, Unallocate) можно, только вернув его в
   работу: архив так и показывал бы заказ оплаченным, а долг пропал бы из
   Accounts (аудит Codex 08.11.2026, C1). Экран возвращает их сам
   (finBringBack), команда без этого откажет. */
function finArchivedOrders(ids){return [...new Set(ids||[])].filter(id=>id&&!salesRecord(id)&&typeof archiveKnown==='function'&&!!archiveKnown(id));}
function finArchivedGuard(ids){const a=finArchivedOrders(ids);finAssert(!a.length,'Order '+a.map(finOrderNumber).join(', ')+' is archived. Open it first.');}
async function finBringBack(ids){
 for(const id of finArchivedOrders(ids)){const out=await archiveReturn(id);if(!out.ok)return out;if(!salesRecord(id))return {ok:false,error:'This archived order could not be read.'};}
 return {ok:true};
}
/* Снять разнесение: деньги квитанции из заказа возвращаются на счёт клиента.
   pairs — [{receiptId, orderId}], каждая пара снимается целиком. */
function finUnallocate(customerId,pairs){
 finNeedAccess();
 let moved=0;const now=new Date().toISOString();
 (pairs||[]).forEach(p=>{
  const r=(DB.receipt||[]).find(x=>x.id===p.receiptId),a=r&&r.allocations.find(x=>x.orderId===p.orderId);
  if(!r||r.voided||r.customerId!==customerId||finCurrency(r)!=='CAD'||!a)return;
  finArchivedGuard([p.orderId]);
  finEnsureHistory(r);const before=finCopy(r);
  r.allocations=r.allocations.filter(x=>x!==a);r.updatedAt=now;moved=finMoney(moved+a.amount);
  finEvent('released',before,r,'Allocation released from order '+finOrderNumber(p.orderId));
 });
 return moved;
}
/* Заказ подешевел после оплаты — лишнее уходит обратно на депозит, начиная с
   последних квитанций. */
function finReleaseOverpayment(order){
 finNeedAccess();
 const b=finOrderBalance(order);if(b.status!=='overpaid')return 0;
 let extra=finMoney(-b.balance),moved=0;const now=new Date().toISOString();
 finActiveReceipts().slice().sort((x,y)=>finDocOrder(y,x)).forEach(r=>{
  const a=r.allocations.find(x=>x.orderId===order.id);if(extra<=0||!a)return;
  finEnsureHistory(r);const before=finCopy(r);
  const take=finMoney(Math.min(a.amount,extra));
  a.amount=finMoney(a.amount-take);if(a.amount<=0)r.allocations=r.allocations.filter(x=>x!==a);
  r.updatedAt=now;extra=finMoney(extra-take);moved=finMoney(moved+take);finEvent('released',before,r,'Order overpayment moved to deposit.');
 });
 return moved;
}
/* Удаление заказа: его оплаты не пропадают, а возвращаются на депозит. */
function finReleaseOrder(orderId){
 let moved=0;const now=new Date().toISOString();
 (DB.receipt||[]).forEach(r=>{
  const keep=r.allocations.filter(a=>a.orderId!==orderId);
  if(keep.length===r.allocations.length)return;
  finEnsureHistory(r);const before=finCopy(r);
  if(!r.voided)moved+=r.allocations.filter(a=>a.orderId===orderId).reduce((s,a)=>s+a.amount,0);
  r.allocations=keep;r.updatedAt=now;finEvent('released',before,r,'Order cancelled or deleted; allocation returned to deposit.');
 });
 return finMoney(moved);
}
/* Заказ отменён целиком: Cancelled — его оплаты на депозит; Closed с суммой за сделанное — лишнее сверх неё (владелец, 29.12.2026). Оплату на
   сервере пишет только Finance: у продавца отмена возвращалась назад вся (аудит 28.12.2026, №3), — деньги перенесёт первый компьютер с
   Finance (finSweepCancelled). */
function finReleaseCancelled(o,closed){
 if(typeof accessCan==='function'&&!accessCan('finance'))return 0;
 return closed?finReleaseOverpayment(o):finReleaseOrder(o.id);
}
/* Отменённые целиком заказы, на которых ещё лежат деньги: оплата или лишнее сверх сделанного. */
function finCancelledPaid(){
 const paid=new Set();(DB.receipt||[]).forEach(r=>{if(!r.voided)(r.allocations||[]).forEach(a=>paid.add(a.orderId));});if(!paid.size)return [];
 return (DB.salesOrder||[]).filter(o=>o&&paid.has(o.id)&&(o.cancellations||[]).length&&(o.status==='cancelled'||o.status==='closed'&&shippingSummary(o).ordered===0&&finOrderBalance(o).status==='overpaid'));
}
function finSweepCancelled(){
 const list=finCancelledPaid();if(!list.length)return 0;
 const out=finPersist(()=>{list.forEach(o=>finReleaseCancelled(o,o.status==='closed'));return true;});return out.ok?list.length:0;
}
/* Раз в минуту на компьютере с Finance, когда заказ не открыт. */
function finSweepAuto(){
 if(typeof window!=='undefined'&&window.GF_NO_ARCHIVE)return;
 try{if(storageWriter&&!storageStarting&&!soDraft&&accessCan('finance')&&(typeof signinUser!=='function'||signinUser())&&finSweepCancelled())render();}catch(e){console.warn('Cancelled orders were not checked:',e.message);}
 setTimeout(finSweepAuto,60e3);
}
if(typeof window!=='undefined')setTimeout(finSweepAuto,60e3);
/* Delete заказа: оплаты — на депозит, условия оплаты уходят вместе с ним. По их строке сервер сверяет оплату и PS с другого компьютера:
   вторые в ту же минуту получают конфликт, а не ложатся на заказ, которого нет (аудит 28.12.2026, А1, Ц2). */
/* Счёт удалённого заказа уже в QuickBooks — следующий файл один раз несёт его строку Void: бухгалтер удалит его у себя (владелец,
   28.12.2026: «заказ смогут из квик бука тоже удалить»). Раньше отметка оставалась, а строки не было. */
function finExportDrop(orderId){
 const e=(DB.financeExport||[]).find(x=>x.entityId===orderId&&x.kind==='invoice'),o=salesRecord(orderId);if(!e||e.voided||e.deleted||!o)return;
 if(!e.invoice)e.invoice=finInvoiceExportRow(o,true);
 e.customerId=o.customerId;e.deleted=true;
}
function finDropOrder(orderId){finExportDrop(orderId);const moved=finReleaseOrder(orderId);DB.financeTerms=(DB.financeTerms||[]).filter(t=>t.orderId!==orderId);return moved;}
/* Заказ сменил валюту, а на нём оплаты в прежней (оплаты — только CAD):
   разнесение в другой валюте база не примет — деньги уходят на счёт клиента
   в своей валюте, как при Delete, и Save спрашивает об этом. Пересчёт по дню
   оплаты владелец делает сам (аудит Codex 08.11.2026, C2). */
function finCurrencyMoved(order){return (DB.receipt||[]).filter(r=>finCurrency(r)!==finCurrency(order)&&r.allocations.some(a=>a.orderId===order.id));}
function finReleaseCurrency(order){
 const now=new Date().toISOString();
 finCurrencyMoved(order).forEach(r=>{
  finEnsureHistory(r);const before=finCopy(r);
  r.allocations=r.allocations.filter(a=>a.orderId!==order.id);r.updatedAt=now;
  finEvent('released',before,r,'Order currency changed to '+finCurrency(order)+'; allocation returned to deposit.');
 });
}
/* Оплаты заказа для других разделов: Sales берёт их в область записи
   отмены и Save, не открывая таблицу оплат сам (этап 5, 12.11.2026). */
function finOrderReceiptIds(orderId){return (DB.receipt||[]).filter(r=>r.allocations.some(a=>a.orderId===orderId)).map(r=>r.id);}
/* Дата последней оплаты заказа — под отметкой PAID документов. */
function finLastPaymentDate(orderId,asOf){return (DB.receipt||[]).filter(r=>!r.voided&&(!asOf||r.date<=asOf)&&(r.allocations||[]).some(a=>a.orderId===orderId&&+a.amount>0)).map(r=>r.date).sort().pop()||'';}
/* Последние квитанции, новые сверху (образец квитанции в конструкторе форм). */
function finLatestReceipts(limit){return (DB.receipt||[]).slice().sort((a,b)=>String(b.number).localeCompare(String(a.number),undefined,{numeric:true})).slice(0,limit);}
/* Ошибочная квитанция не удаляется, а аннулируется с причиной: остаётся в
   списке для сверки с QuickBooks и перестаёт считаться в балансах. */
function finVoidReceipt(id,reason){
 finNeedAccess();
 const r=(DB.receipt||[]).find(x=>x.id===id);if(!r||r.voided||!String(reason||'').trim()||finRefunded(id)>0)return false;
 finArchivedGuard(r.allocations.map(a=>a.orderId));
 finEnsureHistory(r);const before=finCopy(r);
 r.voided=true;r.voidReason=String(reason||'').trim().slice(0,300);r.voidedAt=new Date().toISOString();r.updatedAt=r.voidedAt;finEvent('voided',before,r,r.voidReason);
 return true;
}

/* Ячейка CSV: текст, начинающийся с = + @ -, Excel считает формулой — ему
   ставится апостроф. Число (и отрицательная сумма возврата) остаётся числом. */
function finCsvCell(v){let s=String(v==null?'':v);if(!/^-?\d+(\.\d+)?$/.test(s)&&(/^[\s]*[=+@-]/.test(s)||/^[\t\r\n]/.test(s)))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}
/* Заказ ушёл в архив — номер из указателя архива (erp/archive). */
function finOrderNumber(id){const o=(DB.salesOrder||[]).find(x=>x.id===id),a=!o&&typeof archiveKnown==='function'?archiveKnown(id):null;return o?(o.businessNumber||o.id):a?a.number:'deleted order';}
