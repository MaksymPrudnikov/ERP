/* =====================================================================
   erp/archive  ·  erp-1.0
   Архив (задание «База», этап 3, А2): какие заказы уходят из работы, что
   уходит вместе с ними, что они оставляют после себя и как возвращаются.
   Владелец, 22.10.2026: после отгрузки и полной оплаты (01.11.2026: через
   месяц вместо трёх); открывается на просмотр, в работу идёт копия (14.12.2026);
   Hold не уходит; комиссия агенту заказ не держит («в агента падает номер
   заказа и его комиссия»). Склад — cold (erp/storage-records): перенос —
   storageColdMove внутри действия, возврат — storageColdBring; строка
   Sales — указатель архива (склад archive, archiveIndex в памяти).
   Уход включён (А5, ARCHIVE_ON): пишущая вкладка сама, раз в день,
   пачками (archiveAuto) — после того как Sales, выписка, Agents и отчёты
   научились видеть архив (А3–А4).
   Sales и вкладка Orders клиента (А3) показывают ушедшие строки вместе с
   живыми; клик — заказ с диска на том же экране, только просмотр и печать;
   Copy — новый заказ или квота из него (erp/sales/orders); NCR — возврат
   в работу.
   IN : DB, salesListValue, finOrderBalance, shippingHistoryOrderIds,
        invSheetRows, invOffcutRows, storageIdbColdOf, storageVisit
   OUT: archiveIndex, archiveDue(day), archiveCollect(ids), archiveRun(day),
        archiveReturn(orderId), archiveIndexLoad / archiveIndexApply,
        archiveListInfos, archiveOpen(id), archiveViewing(o), archiveCostOk,
        archiveLedgerFor(customerId), archiveWith(owners,fn)
   ===================================================================== */
const ARCHIVE_ON=true,ARCHIVE_MONTHS=1;
DEFAULT.archiveFloor={};DEFAULT.inventoryArchived={};DEFAULT.archiveRunDay='';
let archiveIndex=new Map(),archiveIncoming=null;
/* Заказ в архиве: строка указателя (клиент, вид). Пока идёт Import —
   указатель из файла (archiveIncoming; у прежнего JSON его нет). Записи в
   работе, которые ссылаются на ушедший заказ (оплата на два заказа, батч,
   накладная), нормализация и проверка Import не считают битыми. */
function archiveKnown(id){const m=archiveIncoming||archiveIndex;return id&&m.get(id)||null;}
/* В том же складе archive — строки выписки ушедших записей (ключ
   `L:<таблица>:<id>`): выписка клиента за любой период берёт их отсюда
   (finStatementLines). В памяти — по клиенту. */
let archiveLedgerBy=new Map(),archiveLedgerKeys=new Map();
function archiveIndexLoad(rows){archiveGlassSet=null;archiveIndex=new Map();archiveLedgerBy=new Map();archiveLedgerKeys=new Map();archiveIndexApply((rows||[]).map(r=>[r.id,r.row]));}
function archiveIndexApply(pairs,clear){
 archiveGlassSet=null;
 if(clear){archiveIndex=new Map();archiveLedgerBy=new Map();archiveLedgerKeys=new Map();}
 (pairs||[]).forEach(([id,row])=>{
  if(!String(id).startsWith('L:')){if(row)archiveIndex.set(id,row);else archiveIndex.delete(id);return;}
  const was=archiveLedgerKeys.get(id);if(was!=null){const m=archiveLedgerBy.get(was);if(m){m.delete(id);if(!m.size)archiveLedgerBy.delete(was);}archiveLedgerKeys.delete(id);}
  if(!row)return;let m=archiveLedgerBy.get(row.customerId);if(!m)archiveLedgerBy.set(row.customerId,m=new Map());m.set(id,row);archiveLedgerKeys.set(id,row.customerId);
 });
}
function archiveLedgerFor(customerId){const m=archiveLedgerBy.get(customerId);return m?[...m.values()]:[];}
/* Строки записей, которые сейчас уходят, — как в день ухода. Заказ: для
   Agents — номер, дата, сумма и HST (com); для выписки — начисление и
   строка раздела Orders (оплачен целиком). Оплата: для Agents — дата и
   разнесения (alloc); для выписки — строка. Возврат — строка выписки. */
function archiveLedgerOf(set){
 const out=[],paidOn=new Map();
 finActiveReceipts().forEach(r=>(r.allocations||[]).forEach(a=>{let d=paidOn.get(a.orderId);if(!d)paidOn.set(a.orderId,d=[]);d.push(r.date);}));
 set.forEach(x=>{
  const r=x.row,key='L:'+x.tbl+':'+r.id;
  if(x.tbl==='salesOrder'&&!salesIsQuote(r)){
   const t=finOrderTotals(r),e={id:r.id,customerId:r.customerId,com:{number:r.businessNumber||'',created:r.createdAt||'',t:{grand:t.grand,hst:t.hst,comExcluded:t.comExcluded,complete:!!t.complete}}},l=finStatementOrderLine(r);
   if(l&&l.skipped)e.skipped=r.businessNumber||'';
   else if(l){const f=finOrderFinancial(r);e.line=l;e.order={number:r.businessNumber||'',po:r.customerPo||'',billed:l.date,paidOn:paidOn.get(r.id)||[],
    f:{b:{total:f.b.total,paid:f.b.paid,balance:f.b.balance,status:f.b.status},overdue:0,dueOn:f.dueOn||'',terms:{paymentMode:f.terms.paymentMode,creditDays:f.terms.creditDays},handover:f.handover}};}
   out.push([key,e]);
  }
  if(x.tbl==='receipt'&&!r.voided){const e={id:r.id,customerId:r.customerId,date:r.date,alloc:(r.allocations||[]).map(a=>({orderId:a.orderId,amount:a.amount}))},l=finStatementPaymentLine(r);if(l)e.line=l;out.push([key,e]);}
  if(x.tbl==='refund'){const l=finStatementRefundLine(r);if(l)out.push([key,{id:r.id,customerId:r.customerId,line:l}]);}
 });
 return out;
}

/* Хранимые счётчики: наибольший номер, ушедший в архив, — номера «максимум
   + 1» не начнутся заново, когда старые заказы уйдут из работы. */
function archiveFloor(name){const f=DB.archiveFloor;return f&&Number.isFinite(+f[name])?+f[name]:0;}
function archiveFloorRaise(name,n){if(!(n>archiveFloor(name)))return;if(!DB.archiveFloor||typeof DB.archiveFloor!=='object')DB.archiveFloor={};DB.archiveFloor[name]=n;}

/* День, с которого считается срок, — позже всего из: отгрузка, приём,
   полная оплата, закрытие, отмена. */
/* Последний день месяца — не дальше последнего дня прошлого: 31 марта минус месяц — 28 февраля, а не 3 марта (аудит 28.12.2026, А15). */
function archiveCutoff(day){const [y,m,d]=String(day).slice(0,10).split('-').map(Number),at=new Date(Date.UTC(y,m-1-ARCHIVE_MONTHS,1)),last=new Date(Date.UTC(at.getUTCFullYear(),at.getUTCMonth()+1,0)).getUTCDate();at.setUTCDate(Math.min(d,last));return at.toISOString().slice(0,10);}
function archiveContext(){
 const ships=new Map(),pays=new Map(),add=(m,k,v)=>{let a=m.get(k);if(!a)m.set(k,a=[]);a.push(v);};
 (DB.shipment||[]).forEach(s=>shippingHistoryOrderIds(s).forEach(id=>add(ships,id,s)));
 (DB.receipt||[]).forEach(r=>{if(r.voided)return;(r.allocations||[]).forEach(a=>add(pays,a.orderId,r));});
 return {ships,pays,hot:new Set((DB.salesOrder||[]).map(o=>o.id))};
}
/* Заказы, чей счёт, оплата или возврат ещё не ушли в QuickBooks: из архива
   выгрузка их бы уже не увидела (аудит Codex 08.11.2026, C7). Пока файл
   QuickBooks не выгружали ни разу (владелец, 08.11.2026: бухгалтерия ещё не
   работает в ERP) — ждать нечего, null. */
function archiveQbPending(){
 if(typeof finExportPending!=='function'||!(DB.financeExportBatch||[]).length)return null;
 const ids=new Set(),orders=r=>(r&&r.allocations||[]).forEach(a=>ids.add(a.orderId));
 finExportPending().forEach(({kind,x})=>{if(kind==='invoice')ids.add(x.id);else if(kind==='receipt')orders(x);else orders((DB.receipt||[]).find(r=>r.id===x.receiptId));});
 return ids;
}
function archiveDayOf(o,ctx){
 const d=o.statusDates||{},days=['done','closed','cancelled'].map(k=>d[k]);
 (ctx.ships.get(o.id)||[]).forEach(s=>days.push(s.shippedAt,s.deliveredAt));
 (ctx.pays.get(o.id)||[]).forEach(r=>days.push(r.date));
 return days.filter(Boolean).map(x=>String(x).slice(0,10)).sort().pop()||String(o.updatedAt||o.createdAt||'').slice(0,10);
}
/* Заказ закрыт: отгружен целиком (или закрыт офисом) и оплачен без долга и
   переплаты, или отменён без денег на нём; накладной в пути нет; не Hold.
   Стекло отменённых юнитов, которое клиент ещё не забрал (Customer takes), держит заказ в работе: иначе через месяц оно пропадало из Ready
   (аудит 28.12.2026, А12). */
function archiveOrderClosed(o,ctx){
 if(!o||salesIsQuote(o)||o.onHold||ctx.qb&&ctx.qb.has(o.id)||unitTakes(o).length)return false;
 if(o.status==='cancelled'){if((ctx.pays.get(o.id)||[]).length)return false;}
 else if(!['done','closed'].includes(o.status))return false;
 else if(!['paid','empty'].includes(finOrderBalance(o).status))return false;
 return !(ctx.ships.get(o.id)||[]).some(s=>s.status==='planned'||s.status==='shipped'&&s.method==='delivery');
}
/* Кому пора в архив на день day: заказы и группы квот. Переделка NCR и её
   исходный заказ уходят только вместе; квота без ответа — через тот же срок
   после последней ревизии; выигравшая квота — вместе со своим заказом. */
function archiveDue(day){
 const ctx=Object.assign(archiveContext(),{qb:archiveQbPending()}),cut=archiveCutoff(day),due=new Set();
 (DB.salesOrder||[]).forEach(o=>{if(!salesIsQuote(o)&&archiveOrderClosed(o,ctx)&&archiveDayOf(o,ctx)<=cut)due.add(o.id);});
 const links=(DB.ncr||[]).filter(n=>n.remakeOrderId).map(n=>[n.orderId,n.remakeOrderId]);
 for(let changed=true;changed;){changed=false;links.forEach(([a,b])=>{if(due.has(a)!==due.has(b)&&(due.has(a)?ctx.hot.has(b):ctx.hot.has(a))){due.delete(a);due.delete(b);changed=true;}});}
 const seen=new Set();
 (DB.salesOrder||[]).forEach(o=>{
  if(!salesIsQuote(o))return;const g=salesQuoteGroupId(o);if(seen.has(g))return;seen.add(g);
  const ms=salesQuoteMembers(o),won=ms.find(m=>m.status==='won'),last=ms.map(m=>String(m.createdAt||'').slice(0,10)).sort().pop()||'';
  const ready=won?!!won.wonOrderId&&(due.has(won.wonOrderId)||!ctx.hot.has(won.wonOrderId)):!ms.some(m=>m.wonOrderId&&ctx.hot.has(m.wonOrderId))&&last<=cut;
  if(ready)ms.forEach(m=>due.add(m.id));
 });
 return due;
}

/* Пачка — не больше limit, но целыми группами: квота со всеми ревизиями и своим заказом, переделка NCR с исходным. Граница пачки резала
   группу, и из оставшейся ревизии делали второй заказ (аудит 28.12.2026, А10). Группа больше пачки уходит целиком. */
function archiveTake(due,limit){
 if(!limit||due.length<=limit)return due;
 const inDue=new Set(due),near=new Map(),tie=(a,b)=>{if(!inDue.has(a)||!inDue.has(b))return;[[a,b],[b,a]].forEach(([x,y])=>{let l=near.get(x);if(!l)near.set(x,l=[]);l.push(y);});},first=new Map();
 (DB.ncr||[]).forEach(n=>{if(n.remakeOrderId)tie(n.orderId,n.remakeOrderId);});
 (DB.salesOrder||[]).forEach(o=>{if(!salesIsQuote(o))return;const g=salesQuoteGroupId(o);if(first.has(g))tie(first.get(g),o.id);else first.set(g,o.id);if(o.wonOrderId)tie(o.id,o.wonOrderId);});
 const out=new Set();
 for(const id of due){if(out.has(id))continue;if(out.size>=limit)break;const stack=[id];while(stack.length){const x=stack.pop();if(out.has(x))continue;out.add(x);(near.get(x)||[]).forEach(y=>stack.push(y));}}
 return [...out];
}
/* Записи, которые уходят вместе с заказами ids: [{tbl,row,owners,month}].
   Общая запись (батч, накладная, оплата) уходит, только когда ни один её
   заказ не остаётся в работе. */
function archiveCollect(ids){
 const out=[],live=new Set((DB.salesOrder||[]).map(o=>o.id).filter(id=>!ids.has(id))),gone=id=>!live.has(id);
 const ctx=archiveContext(),month=new Map();
 (DB.salesOrder||[]).forEach(o=>{if(ids.has(o.id))month.set(o.id,archiveDayOf(o,ctx).slice(0,7));});
 const add=(tbl,row,owners)=>{const o=[...new Set(owners.filter(Boolean))];out.push({tbl,row,owners:o,month:o.map(x=>month.get(x)||'').sort().pop()||''});};
 const own=(tbl,field)=>(DB[tbl]||[]).forEach(r=>{if(r&&ids.has(r[field]))add(tbl,r,[r[field]]);});
 const lines=new Set(),pieces=new Set(),shapeOwner=new Map(),liveShapes=new Set();
 const refs=(o,l)=>[l.shapeRef&&l.shapeRef.id].concat(Object.values(l.liteShapes||{}).map(x=>x&&x.id));
 (DB.salesOrder||[]).forEach(o=>(o.lines||[]).forEach(l=>refs(o,l).forEach(id=>{if(!id)return;if(ids.has(o.id))shapeOwner.set(id,o.id);else liveShapes.add(id);})));
 (DB.recut||[]).forEach(r=>[r.shapeRef&&r.shapeRef.id].concat(Object.values(r.liteShapes||{}).map(x=>x&&x.id)).forEach(id=>{if(!id)return;if(ids.has(r.orderId))shapeOwner.set(id,r.orderId);else liveShapes.add(id);}));
 (DB.salesOrder||[]).forEach(o=>{if(ids.has(o.id)){add('salesOrder',o,[o.id]);(o.lines||[]).forEach(l=>lines.add(l.id));}});
 (DB.shapeDef||[]).forEach(s=>{if(!s||liveShapes.has(s.id))return;const by=shapeOwner.get(s.id)||(s.ownerLineId&&lines.has(s.ownerLineId)?[...ids].find(id=>(salesRecord(id)||{lines:[]}).lines.some(l=>l.id===s.ownerLineId)):'');if(by)add('shapeDef',s,[by]);});
 ['financeTerms','orderEvent','recut','ncr','skip','productionUnbatch'].forEach(t=>own(t,'orderId'));
 const keyed=tbl=>(DB[tbl]||[]).forEach(r=>{const id=r&&String(r.key||'').split('|')[0];if(ids.has(id))add(tbl,r,[id]);});
 ['glassPiece','glassUnitId','productionRoute'].forEach(keyed);
 (DB.glassPiece||[]).forEach(r=>{if(r&&ids.has(String(r.key).split('|')[0]))r.ids.concat(...Object.values(r.extra||{})).forEach(id=>id&&pieces.add(id));});
 (DB.glassUnitId||[]).forEach(r=>{if(r&&ids.has(String(r.key).split('|')[0]))(r.ids||[]).forEach(id=>id&&pieces.add(id));});
 const pieceOwner=new Map();(DB.glassPiece||[]).concat(DB.glassUnitId||[]).forEach(r=>{const id=r&&String(r.key).split('|')[0];if(ids.has(id))(r.ids||[]).concat(...Object.values(r.extra||{})).forEach(p=>p&&pieceOwner.set(p,id));});
 (DB.stationScan||[]).forEach(s=>{if(s&&pieces.has(s.piece))add('stationScan',s,[pieceOwner.get(s.piece)]);});
 const batches=new Set();
 (DB.glassBatch||[]).forEach(b=>{
  const orders=[...new Set(b.parts.map(p=>p.orderId))];if(!orders.some(id=>ids.has(id)))return;
  if(b.parts.some((p,i)=>live.has(p.orderId)&&b.items.some(x=>x.part===i&&!x.releasedAt)))return;
  batches.add(b.number);add('glassBatch',b,orders.filter(gone));
 });
 (DB.cutPlan||[]).forEach(p=>{if(p&&batches.has(p.batch))add('cutPlan',p,(DB.glassBatch||[]).find(b=>b.number===p.batch).parts.map(x=>x.orderId).filter(gone));});
 (DB.sheetBreak||[]).forEach(x=>{if(x&&batches.has(x.batch)){const b=(DB.glassBatch||[]).find(y=>y.number===x.batch);add('sheetBreak',x,b.parts.map(p=>p.orderId).filter(gone));}});
 const out_=typeof skidsOut==='function'?skidsOut():new Map();
 (DB.shipment||[]).forEach(s=>{
  const orders=shippingHistoryOrderIds(s);if(!orders.some(id=>ids.has(id))||orders.some(id=>live.has(id)))return;
  if(s.status==='planned'||s.status==='shipped'&&s.method==='delivery')return;
  if((s.skidsOut||[]).some(c=>out_.has&&out_.has(c)))return;
  add('shipment',s,orders);
 });
 const receipts=new Set();
 (DB.receipt||[]).forEach(r=>{
  const orders=[...new Set((r.allocations||[]).map(a=>a.orderId))];if(!orders.length||!orders.some(id=>ids.has(id))||orders.some(id=>live.has(id)))return;
  if(!r.voided&&finReceiptOnAccount(r)!==0)return;
  receipts.add(r.id);add('receipt',r,orders);
 });
 const refunds=new Set();(DB.refund||[]).forEach(f=>{if(f&&receipts.has(f.receiptId)){refunds.add(f.id);const r=(DB.receipt||[]).find(x=>x.id===f.receiptId);add('refund',f,[...new Set(r.allocations.map(a=>a.orderId))]);}});
 (DB.financeEvent||[]).forEach(e=>{
  if(!e)return;const orders=(e.orders||[]).map(x=>x&&x.id||x).filter(Boolean),entity=e.entityId;
  const mine=ids.has(entity)||receipts.has(entity)||refunds.has(entity);if(!mine||orders.some(id=>live.has(id)))return;
  add('financeEvent',e,orders.length?orders:[entity]);
 });
 /* Выплаты агентам остаются в работе: их мало, а «к выплате» считается по
    ним за всё время (Agents, finance/commissions). */
 /* Журнал выгрузок QuickBooks — вместе со своей оплатой или заказом. */
 const exported=new Map();out.forEach(x=>{if(['salesOrder','receipt','refund'].includes(x.tbl))exported.set(x.row.id,x.owners);});
 (DB.financeExport||[]).forEach(e=>{if(e&&exported.has(e.entityId))add('financeExport',e,exported.get(e.entityId));});
 return out;
}

/* Строка Sales на день ухода — все колонки списка (SALES_LIST_COLUMNS);
   клиент — номером, имя Sales берёт живое. status — код (кнопки статусов
   над списком), rep — квота, которая стоит в списке за свою группу, pay —
   как Sales показывает Balance (Paid). */
function archiveRowOf(o,day,now){
 const info=salesListInfo(o),row={};
 (typeof SALES_LIST_COLUMNS!=='undefined'?SALES_LIST_COLUMNS:[]).forEach(c=>{try{row[c.k]=salesListValue(info,c.k);}catch(e){row[c.k]=null;}});
 /* Неполный вес (пункт 14) — число известного и что не учтено. */
 const wi=info.memo.weightInfo;if(wi&&!wi.complete&&row.weight!=null)row.weightPartial=salesWeightMissingText(wi)||'Partial';
 const q=salesIsQuote(o),b=info.memo.balanceInfo,glass=new Set();
 /* Стёкла каталога в Makeup: Master Data не даст удалить их, пока заказ в архиве. */
 (o.makeups||[]).forEach(m=>(m.panes||[]).forEach(p=>[p.glassProductId].concat(salesLamSides(p).map(k=>p.laminated[k]&&p.laminated[k].glassProductId)).forEach(id=>{if(id)glass.add(id);})));
 return {kind:q?'quote':'order',status:salesListStatus(o),customerId:o.customerId||'',currency:o.currency||'',number:o.businessNumber||'',createdAt:o.createdAt||'',groupId:q?salesQuoteGroupId(o):'',rep:!q||salesQuoteRepresentative(o).id===o.id,
  pay:b?{status:b.status,balance:b.balance}:null,glass:[...glass],day,archivedAt:now,row,
  /* Ветки Gmail заказа: панель в Gmail находит по ним и ушедший заказ (erp/mail-bridge). */
  ...(o.emails&&o.emails.length?{mail:o.emails.map(e=>e.threadId)}:{})};
}
/* Стекло каталога, которое есть в Makeup ушедшего заказа (salesGlassProductHasReferences). */
let archiveGlassSet=null;
function archiveGlassUsed(id){if(!archiveGlassSet){archiveGlassSet=new Set();archiveIndex.forEach(a=>(a.glass||[]).forEach(g=>archiveGlassSet.add(g)));}return archiveGlassSet.has(id);}

/* ------------------------- Sales и клиент ------------------------------ */
/* Ушедшие строки для списка Sales и вкладки Orders клиента: те же info, что
   у живых (salesListInfo), значения — из снятой строки (archiveListValue).
   Квота — одной строкой за группу, как в работе. Заказ на просмотре сейчас
   в DB — его строку список берёт оттуда. */
function archiveListInfos(test){
 const out=[];
 archiveIndex.forEach((a,id)=>{if(!a.rep||archiveVisit&&archiveVisit.ids.has(id)||!test(a))return;
  out.push({o:{id,kind:a.kind,status:a.status||'',customerId:a.customerId,createdAt:a.createdAt,businessNumber:a.number,archived:true},q:a.kind==='quote',a,c:null,memo:{}});});
 return out;
}
function archiveListValue(info,k){
 const a=info.a;let v=Object.prototype.hasOwnProperty.call(a.row,k)?a.row[k]:null;
 if(k==='customer'||k==='rep'){const c=readMemo('archiveCustomers',[DB.customer],()=>new Map((DB.customer||[]).map(x=>[x.id,x]))).get(a.customerId);if(c)v=k==='customer'?c.displayName||c.legalName||'':c.salesRep||'';}
 /* День создания — из createdAt тем же salesListIsoDay, что у живого: строка снята в поясе ПК архивации (аудит Codex, C8). */
 if(k==='created'&&a.createdAt)v=salesListIsoDay(a.createdAt)||v;
 if(k==='balance'&&a.pay)info.memo.balanceInfo=a.pay;
 if(k==='weight'&&a.row.weightPartial)info.memo.weightInfo={complete:false,gaps:[],missingText:a.row.weightPartial};
 /* Order Items появилась 30.10.2026: у ушедших раньше количеств нет — так и
    пишем, а не «—» или ноль; разбирать Glass нельзя (в ней нет Qty). */
 if(k==='orderItems'&&!Object.prototype.hasOwnProperty.call(a.row,k))v='Quantities unavailable';
 info.memo[k]=v;return v;
}
/* Ячейка ушедшей строки: статус — как был, с серой меткой Archived. */
function archiveListCell(info,col){
 if(col.k==='status')return `<td><span class="pill st-${esc(info.a.status||'')}">${esc(salesListValue(info,'status')||'')}</span> <span class="pill archived" data-archived>Archived</span></td>`;
 if(col.k==='number'){const v=salesListValue(info,'number'),from=info.q?'':salesListValue(info,'fromQuote');return `<td><b class="mono">${raw(v||'—')}</b>${from?` <span class="mut small">from ${raw(from)}</span>`:''}</td>`;}
 return salesListCell(info,col);
}
function archiveListRow(r,cols){
 const id=esc(r.o.id);
 return `<tr data-archived-row="${id}" class="sl-row-archived${salesListSel.has(r.o.id)?' sl-row-sel':''}" ${onAct('dblclick',archiveOpen,String(id))}>${salesListSideCheck(r.o.id,r.o.businessNumber||'')}${cols.map(c=>archiveListCell(r,c)).join('')}<td></td></tr>`;
}

/* ------------------------- Просмотр с диска --------------------------- */
/* Заказ из архива на экране — только просмотр и печать (владелец,
   22.10.2026: «тот же экран»). Его записи читаются с диска и встают в DB,
   пока он открыт; сравнение базы их не видит (storageVisit) — в базу они не
   пишутся. Закрыли заказ (salesDraftDrop) — записи убираются по ключам. */
let archiveVisit=null;
/* Открыть — только посмотреть (владелец, 14.12.2026: «смотреть можно всегда, а заказ оживает только после копирования —
   что мне делать со старым заказом, кроме как просмотреть»). С 01.11 открытый человеком с Sales заказ сразу возвращался в
   работу и правился. В работу его возвращают только NCR и правка его оплаты (finance/data). */
async function archiveOpen(id){
 const a=archiveIndex.get(id);if(!a)return false;
 archiveScopeDrop();
 if(typeof soDraft!=='undefined'&&soDraft){salesLeaveDraft(()=>archiveOpen(id));return false;}
 const ids=a.kind==='quote'?[...archiveIndex].filter(([,x])=>x.kind==='quote'&&x.groupId===a.groupId).map(([k])=>k):[id];
 const recs=await archiveRead(ids);
 if(!recs.some(r=>r.tbl==='salesOrder'&&r.id===id)){alert('This archived order could not be read.');return false;}
 archiveVisitEnd();
 const tables=archiveRowsPut(recs,true);
 archiveVisit={id,ids:new Set(ids),tables,arrays:new Map([...tables.keys()].map(t=>[t,DB[t]]))};
 salesOrderEdit(id);return true;
}
/* Просмотр закрыт — строки уходят из DB. */
function archiveVisitEnd(){const v=archiveVisit;if(!v)return;archiveVisit=null;archiveRowsDrop(v.tables);}
/* Записи ушедших заказов owners с диска (общая запись — один раз). */
async function archiveRead(owners,strict){
 const seen=new Set(),recs=[];
 (await storageColdOfMany(owners,strict)).forEach(list=>list.forEach(r=>{const k=r.tbl+'\u0000'+r.id;if(!seen.has(k)){seen.add(k);recs.push(r);}}));
 return recs;
}
/* Записи архива — в DB на время просмотра или расчёта; сравнение базы их не
   видит (storageVisit). Уже стоящие (открытый заказ) не дублируются. Встают
   на прежнее место по seq — порядок строк тот же, что до ухода, и отчёты
   складывают в том же порядке. Возвращает поставленное: tbl → Map id → текст
   записи (keep — для просмотра, который возвращает строки после пересборки
   таблицы; расчёту текст не нужен — меньше памяти). */
/* Запись уже в работе (общая оплата двух заказов: один вернули в работу, а
   сервер до отправки ещё отдаёт её из архива) — остаётся своя, она новее, как
   в storageColdPut (C9). Копия с тем же ключом пряталась бы вместе со своей
   (storageVisit — по ключу), и следующее полное сравнение удаляло бы живую
   оплату из базы; archiveRowsDrop убирал бы обе (аудит агентов 25.11.2026). */
function archiveRowsPut(recs,keep){
 const put=new Map(),byTbl=new Map(),live=new Map();
 const isLive=(tbl,id)=>{let s=live.get(tbl);if(!s){s=new Set((storageBase.get(tbl)||new Map()).keys());(Array.isArray(DB[tbl])?DB[tbl]:[]).forEach(row=>s.add(storageRowKey(tbl,row)));live.set(tbl,s);}return s.has(id);};
 recs.forEach(r=>{const v=storageVisit.get(r.tbl);if(v&&v.has(r.id))return;if(isLive(r.tbl,r.id))return;let a=byTbl.get(r.tbl);if(!a)byTbl.set(r.tbl,a=[]);a.push(r);});
 byTbl.forEach((list,tbl)=>{
  if(!Array.isArray(DB[tbl]))DB[tbl]=[];
  const rows=DB[tbl],base=storageBase.get(tbl)||new Map(),out=[],t=new Map();let v=storageVisit.get(tbl),i=0;
  if(!v)storageVisit.set(tbl,v=new Set());put.set(tbl,t);
  list.sort((a,b)=>a.seq-b.seq);
  /* Строка в работе без seq (ещё не записана) — в конце, как и была. */
  rows.forEach(row=>{const b=base.get(storageRowKey(tbl,row)),seq=b?b.s:Infinity;for(;i<list.length&&list[i].seq<seq;i++)out.push(JSON.parse(list[i].data));out.push(row);});
  for(;i<list.length;i++)out.push(JSON.parse(list[i].data));
  /* Массив тот же: на него держат ссылки. */
  rows.length=0;out.forEach(x=>rows.push(x));
  list.forEach(r=>{v.add(r.id);t.set(r.id,keep?r.data:'');});
 });
 storageInvalidate();return put;
}
/* Убрать поставленное — по ключам (объект строки мог смениться: правка формы
   на экране, откат). */
function archiveRowsDrop(put){
 put.forEach((t,tbl)=>{const a=DB[tbl],v=storageVisit.get(tbl);
  if(Array.isArray(a)){let n=0;for(let i=0;i<a.length;i++)if(!t.has(storageRowKey(tbl,a[i])))a[n++]=a[i];a.length=n;}
  if(v){t.forEach((x,id)=>v.delete(id));if(!v.size)storageVisit.delete(tbl);}});
 storageInvalidate();
}
/* Записи ушедших заказов на время одного расчёта (счета за период к
   выписке): встают в DB, fn строит из них — и сразу уходят. */
async function archiveWith(owners,fn){
 const put=archiveRowsPut(await archiveRead(owners),false);
 try{return fn();}finally{archiveRowsDrop(put);}
}
/* Таблицу собрали заново из базы (откат, чужая запись) — строки просмотра
   возвращаются туда же. */
function archiveVisitKeep(){
 const v=archiveVisit;if(!v)return;
 v.tables.forEach((t,tbl)=>{const a=DB[tbl];if(!Array.isArray(a)||v.arrays.get(tbl)===a)return;
  const have=new Set(a.map(r=>storageRowKey(tbl,r)));t.forEach((data,id)=>{if(!have.has(id))a.push(JSON.parse(data));});v.arrays.set(tbl,a);});
}
function archiveViewing(o){return !!archiveVisit&&!!o&&(archiveVisit.ids.has(o.id)||typeof soDraft!=='undefined'&&o===soDraft);}
function archiveHeaderActions(o){
 const a=archiveIndex.get(archiveVisit.id);
 return `<span class="sales-save-state" data-order-state>Archived${a&&a.archivedAt?' · '+esc(salesShortDate(a.archivedAt)):''}</span><button ${onAct('click',salesOrderClose)}>Close</button><button ${onAct('click',docOpen)}>Documents</button><button data-copy-order ${onAct('click',salesCopyOrder,String(o.id??''))}>Copy</button>${salesIsQuote(o)?'':'<button class="ncr-btn" data-archive-ncr title="Returns the order to work" '+onAct('click',archiveNcr)+'>NCR</button>'}`;
}
/* NCR по архивному заказу возвращает его в работу (владелец, 22.10.2026),
   и форма NCR открывается на нём. */
async function archiveNcr(){
 const id=archiveVisit&&archiveVisit.id;if(!id)return;
 salesDraftDrop(false);
 const out=await archiveReturn(id);
 if(!out.ok){alert(out.error);render();return;}
 salesOrderEdit(id);
 if(typeof ncrCanOpen==='function'&&ncrCanOpen(salesRecord(id)))ncrOpenForm('ncr');
}

/* Склад листов, обрезки и расходники — что они показывают, без журнала
   движений. Расходники — расход по сканам IGU (аудит 25.10.2026, I-1). */
function archiveInvState(){
 const sheets=new Map(),offcuts=new Map(),cons=new Map(),stock=new Map();
 if(typeof invSheetRows==='function')invSheetRows().forEach(r=>sheets.set(r.key,{cut:r.cut,broken:r.broken}));
 if(typeof invOffcutRows==='function')invOffcutRows().forEach(o=>offcuts.set(o.id,{status:o.status,used:o.used,broken:o.broken,onRackAt:o.onRackAt,onRackBy:o.onRackBy}));
 if(typeof consRows==='function')consRows().forEach(r=>cons.set(r.key,{used:r.used,unknown:r.unknown}));
 /* Stock items: приход и отгрузка ушедших заказов и накладных. */
 if(typeof sinvBuild==='function')sinvBuild().forEach(r=>stock.set(r.id,{received:r.received,shipped:r.shipped}));
 return {sheets,offcuts,cons,stock};
}
/* Разница «до − после» по складу ложится в inventoryArchived: склад
   прибавляет её, и он показывает то же, что до действия, — при уходе и при
   возврате одинаково. offcuts — запомнить факты обрезков (уход). */
function archiveInvKeep(before,after,offcuts){
 const A=DB.inventoryArchived&&typeof DB.inventoryArchived==='object'?DB.inventoryArchived:(DB.inventoryArchived={});
 A.sheets=A.sheets||{};A.offcuts=A.offcuts||{};A.cons=A.cons||{};A.stock=A.stock||{};
 new Set([...before.stock.keys(),...after.stock.keys()]).forEach(id=>{const b=before.stock.get(id)||{received:0,shipped:0},a=after.stock.get(id)||{received:0,shipped:0},x=A.stock[id]||{received:0,shipped:0};
  x.received+=b.received-a.received;x.shipped+=b.shipped-a.shipped;if(x.received||x.shipped)A.stock[id]=x;else delete A.stock[id];});
 before.sheets.forEach((b,key)=>{const a=after.sheets.get(key)||{cut:0,broken:0},x=A.sheets[key]||{cut:0,broken:0};
  x.cut+=b.cut-a.cut;x.broken+=b.broken-a.broken;if(x.cut||x.broken)A.sheets[key]=x;else delete A.sheets[key];});
 /* Расход — дробный (футы, кг): остаток меньше миллионной — ноль. */
 const keys=new Set([...before.cons.keys(),...after.cons.keys()]);
 keys.forEach(key=>{const b=before.cons.get(key)||{used:0,unknown:0},a=after.cons.get(key)||{used:0,unknown:0},x=A.cons[key]||{used:0,unknown:0};
  x.used+=b.used-a.used;x.unknown+=b.unknown-a.unknown;if(Math.abs(x.used)<1e-6)x.used=0;if(x.used||x.unknown)A.cons[key]=x;else delete A.cons[key];});
 if(offcuts)before.offcuts.forEach((b,id)=>{const a=after.offcuts.get(id);if(a&&JSON.stringify(a)===JSON.stringify(b))return;
  const slim=x=>x?{at:x.at||'',by:x.by||'',batch:x.batch||'',sheet:x.sheet||''}:null;A.offcuts[id]={used:slim(b.used),broken:slim(b.broken),onRackAt:b.onRackAt||'',onRackBy:b.onRackBy||''};});
}

/* Уход в архив на день day (по умолчанию сегодня): одной командой — откат
   целиком. limit — сколько заказов за раз (экран не замирает надолго). */
function archiveRun(day,opts){
 opts=opts||{};day=String(day||new Date().toISOString()).slice(0,10);
 /* Открыт заказ из архива — его записи сейчас в DB; уход подождёт. */
 if(archiveVisit||archiveScope)return {ok:false,error:'Archived orders are open.'};
 const now=new Date().toISOString();
 return storageCommand(()=>{
  /* Архив переносит строки разделов целиком, не меняя их (erp/sections). */
  sectionMarkAll();
  const due=archiveTake([...archiveDue(day)],opts.limit);
  /* Последняя пачка дня — день отмечен: следующий уход завтра. */
  if(opts.mark&&due.length<(opts.limit||Infinity))DB.archiveRunDay=day;
  const ids=new Set(due);if(!ids.size)return {orders:0,records:0};
  /* Названия материалов — на день первого ухода: вернули в работу и ушёл снова — прежние. */
  (DB.salesOrder||[]).forEach(o=>{if(ids.has(o.id))o.pinned=Object.assign(mdPinsOf(o),o.pinned);});
  const set=archiveCollect(ids),ctx=archiveContext();
  const rows=readScope(()=>(DB.salesOrder||[]).filter(o=>ids.has(o.id)).map(o=>[o.id,archiveRowOf(o,archiveDayOf(o,ctx),now)]));
  /* Вид чертежа на день ухода — заказ в архиве печатается им (erp/documents/drawing-form). */
  if(typeof drawFrozenKeep==='function'){const dk=drawFrozenKeep();rows.forEach(([,row])=>{row.drawing=dk;});}
  const num=(v,re)=>{const m=re.exec(String(v||''));return m?+m[1]:0;};
  set.forEach(x=>{
   if(x.tbl==='salesOrder'){if(salesIsQuote(x.row))archiveFloorRaise('quote',num(x.row.businessNumber,/^Q-(\d+)/));else archiveFloorRaise('order',+String(x.row.businessNumber||'').replace(/\D/g,'')||0);
    [x.row.batchNo].concat(x.row.batchHistory||[],(x.row.lines||[]).map(l=>l.batchNo)).forEach(v=>archiveFloorRaise('batch',num(v,/^B-(\d+)$/)));}
   if(x.tbl==='glassBatch')archiveFloorRaise('batch',num(x.row.number,/^B-(\d+)$/));
   if(x.tbl==='ncr')archiveFloorRaise('ncr',num(x.row.number,/^NCR(\d+)$/));
   if(x.tbl==='receipt')archiveFloorRaise('receipt',num(x.row.number,/^R-(\d+)$/));
   if(x.tbl==='refund')archiveFloorRaise('refund',num(x.row.number,/^RF-(\d+)$/));
   if(x.tbl==='financeEvent')archiveFloorRaise('financeEvent',+x.row.seq||0);
  });
  const before=archiveInvState(),ledger=archiveLedgerOf(set);
  const byTbl=new Map();set.forEach(x=>{let a=byTbl.get(x.tbl);if(!a)byTbl.set(x.tbl,a=[]);a.push(x);});
  byTbl.forEach((list,tbl)=>storageColdMoveAll(tbl,list));
  archiveInvKeep(before,archiveInvState(),true);
  rows.forEach(([id,row])=>storageArchiveIndex(id,row));
  ledger.forEach(([key,e])=>storageArchiveIndex(key,e));
  return {orders:ids.size,records:set.length};
 });
}
/* Уход сам (А5): пишущая вкладка через минуту после старта и раз в день,
   пачками по ARCHIVE_BATCH заказов — между пачками экран свободен. Открыт
   заказ, просмотр архива или отчёт с архивом — попробует позже. Тесты и
   инструменты выключают его (window.GF_NO_ARCHIVE) и зовут archiveRun сами. */
/* С сервером — пачка меньше и только после того, как прошлая ушла: пачка
   идёт на сервер одной командой (части пишутся вместе последней), и 300
   заказов — десятки тысяч строк, которые Supabase не записывает за отведённое
   время; очередь копилась и стояла (первый архив новой базы, 09.11.2026). */
const ARCHIVE_BATCH=300,ARCHIVE_BATCH_CLOUD=20;
let archiveTimer=null,archiveInputAt=Date.now();
/* Уход ждёт минуту без клавиш и мыши: пачка на большой базе держит экран
   секунды, и посреди скана или ввода заказа это мешало бы. */
if(typeof document!=='undefined')['keydown','pointerdown'].forEach(e=>document.addEventListener(e,()=>{archiveInputAt=Date.now();},true));
/* Маржу строки архива считает этот ПК; без Cost & margin сервер не отдаёт
   ему закупочных цен (erp_redact), и архив записал бы неверную. С сервером
   день берёт ПК, где она видна (8.12.2026); без сервера цены видны всем. */
function archiveCostOk(){return !(typeof cloudSync!=='undefined'&&cloudSync.on)||typeof accessCost!=='function'||accessCost();}
function archiveAuto(){
 if(!ARCHIVE_ON||archiveTimer||typeof window!=='undefined'&&window.GF_NO_ARCHIVE)return;
 const next=ms=>{archiveTimer=setTimeout(()=>{archiveTimer=null;archiveAuto();},ms);},today=salesListDay(new Date());
 if(Date.now()-archiveInputAt<60e3){next(60e3);return;}
 if(!storageWriter||storageRecovery||storageStale||storageStarting||typeof soDraft!=='undefined'&&soDraft||archiveVisit||archiveScope||typeof archJobs!=='undefined'&&archJobs.size||typeof cloudSync!=='undefined'&&(cloudSync.busy||cloudSync.uploading)){next(10*60e3);return;}
 if(DB.archiveRunDay===today){next(60*60e3);return;}
 const cloud=typeof cloudSync!=='undefined'&&cloudSync.on,batch=cloud?ARCHIVE_BATCH_CLOUD:ARCHIVE_BATCH;
 if(cloud&&cloudSync.out.length){next(30e3);return;}
 if(!archiveCostOk()){next(60*60e3);return;}
 const run=()=>{if(typeof soDraft!=="undefined"&&soDraft){next(10*60e3);return;}const r=archiveRun(today,{limit:batch,mark:true});next(!r.ok?10*60e3:r.value.orders>=batch?2000:60*60e3);};
 if(!cloud){run();return;}
 /* С сервером день занимает один ПК (Н5, erp_archive_take): десять ПК
    уходили в архив разом, и их пачки спорили друг с другом. Занят другим —
    через 30 минут снова: он закончит, и отметка дня придёт с сервера. */
 archiveTimer=-1;
 cloudRpc('erp_archive_take',{day:today,device:cloudDevice()}).then(ok=>{archiveTimer=null;if(ok===true)run();else next(30*60e3);},()=>{archiveTimer=null;next(10*60e3);});
}
if(typeof window!=='undefined')setTimeout(archiveAuto,60e3);

/* Вернуть заказ в работу (NCR, поздняя оплата, возврат денег): весь его
   набор — и общие записи с другими заказами — встаёт на место; строка
   указателя снимается; склад — разница обратно. */
async function archiveReturn(orderId){
 await storageFlush();
 const got=await storageColdOf(orderId);if(!got.length)return {ok:true,value:0};
 const owners=new Set();got.forEach(r=>(r.owners||[]).forEach(o=>owners.add(o)));
 return storageCommand(()=>{
  sectionMarkAll();
  const before=archiveInvState();
  got.forEach(r=>storageColdPut(r));
  /* Заказ ушёл при прежней версии программы — в работу он встаёт в
     нынешнем виде, как после F5 (normalizeDB). */
  got.forEach(r=>{if(r.tbl==='salesOrder')normalizeSalesOrderIn(r.id);});
  archiveInvKeep(before,archiveInvState(),false);
  if(DB.inventoryArchived&&DB.inventoryArchived.offcuts)(DB.stockOffcut||[]).forEach(o=>{if(got.some(r=>r.tbl==='glassBatch'&&JSON.parse(r.data).number===o.batch))delete DB.inventoryArchived.offcuts[o.id];});
  (DB.salesOrder||[]).forEach(o=>{if(owners.has(o.id)&&archiveIndex.has(o.id))storageArchiveIndex(o.id,null);});
  /* Записи снова в работе — их строки выписки считаются из них самих. */
  got.forEach(r=>{const key='L:'+r.tbl+':'+r.id;if(archiveLedgerKeys.has(key))storageArchiveIndex(key,null);});
  return got.length;
 });
}
