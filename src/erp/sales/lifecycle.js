/* =====================================================================
   erp/sales/lifecycle  ·  sales-lifecycle-1.1
   Квота и заказ: вид, статусы и даты шагов, замок строк после батча,
   переходы из очереди по ID с предупреждениями, общий батч, выдача, квоты.
   IN : soDraft / DB.salesOrder, оплаты (erp/finance), DB.customer
   OUT: статус, даты, заблокированные строки, новый заказ из квоты
   Владелец, 14–15 сентября 2026. Процесс: (иногда квота) → заказ →
   верификация → батч — «тут происходит блокировка заказа, потому что стекло
   передано на резку, и если клиент захочет изменить размер, он должен
   платить: значит, новая строка или новый заказ» → готово → выдан → закрыт.
   Квоты, заказы и рекламации не смешиваются, каждый выбирает, что видеть.
   «Заказ сохранился — значит, клиент должен заплатить»: долг считается с
   сохранения. Депозит cash-клиента проверяется перед верификацией —
   сохранить можно, программа предупреждает. Выдача с долгом — предупреждение
   с подтверждением. Отдельного «In production» нет: батч и есть цех.
   Cancel order и Delete заказа — только с галочкой Finance, без неё On Hold
   (владелец, 13.11.2026); квоту и черновик Sales удаляет как раньше.
   ===================================================================== */

const SALES_ORDER_FLOW=['new','verified','batched','ready','shipping','done','closed'];
const SALES_ORDER_STATE_LIST=SALES_ORDER_FLOW.concat(['cancelled']);
const SALES_QUOTE_STATE_LIST=['open','sent','won'];
/* Заказ одного склада: стекла нет, резать нечего — после Verified сразу
   Ready, шага Batched у него нет (владелец, 05.10.2026). */
function salesStockOnly(o){return !!o&&!salesIsQuote(o)&&!(o.lines||[]).length&&!!(o.extraItems||[]).length;}
function salesOrderFlow(o){return SALES_ORDER_FLOW.filter(s=>(s!=='batched'||!salesStockOnly(o))&&(s!=='shipping'||o.status==='shipping'||!!(o.statusDates&&o.statusDates.shipping)));}
function salesNextStatus(o){const f=salesOrderFlow(o),i=f.indexOf(o&&o.status);return i>=0?f[i+1]:undefined;}
function salesPrevStatus(o){const f=salesOrderFlow(o),i=f.indexOf(o&&o.status);return i>0?f[i-1]:undefined;}

function salesKindOf(o){return o&&o.kind==='quote'?'quote':'order';}
function salesIsQuote(o){return salesKindOf(o)==='quote';}
/* Черновик заказа (пункт 2): Save as Draft из окна выхода. Не идёт ни в
   Verify, ни в батч, ни в Shipping, ни в деньги и отчёты — пока обычный Save
   не сделает его заказом. Старый status:'draft' — это New, не черновик. */
function salesIsDraft(o){return !!o&&o.isDraft===true&&!salesIsQuote(o);}
/* Старые заказы жили одним статусом «draft» — это сохранённые заказы, а не
   квоты, поэтому они становятся заказами в статусе New. */
function salesLifecycleFields(o){
 o=o&&typeof o==='object'?o:{};
 const kind=salesKindOf(o),list=kind==='quote'?SALES_QUOTE_STATE_LIST:SALES_ORDER_STATE_LIST;
 const status=list.includes(o.status)?o.status:(kind==='quote'?'open':'new');
 const src=o.statusDates&&typeof o.statusDates==='object'&&!Array.isArray(o.statusDates)?o.statusDates:{},statusDates={};
 list.forEach(k=>{if(typeof src[k]==='string'&&src[k])statusDates[k]=src[k];});
 /* Ревизии квоты (sales/quotes): группа, номер ревизии, отправка, срок цен. */
 const q=kind==='quote',rev=Math.floor(Number(o.quoteRev));
 const batchNo=!q?salesBatchNumber(o.batchNo):'',batchHistory=q?[]:[...new Set((Array.isArray(o.batchHistory)?o.batchHistory:[]).map(salesBatchNumber).filter(Boolean).concat(batchNo?[batchNo]:[]))];
 const unbatchHistory=!q&&Array.isArray(o.unbatchHistory)?o.unbatchHistory.filter(x=>x&&typeof x==='object'&&typeof x.at==='string').map(x=>({at:x.at,batchNumbers:[...new Set((Array.isArray(x.batchNumbers)?x.batchNumbers:[]).map(salesBatchNumber).filter(Boolean))],lineIds:[...new Set((Array.isArray(x.lineIds)?x.lineIds:[]).map(salesRefId).filter(Boolean))]})):[];
 return {kind,status,statusDates,batchNo,batchHistory,unbatchHistory,productionUnbatchVerify:!q&&o.productionUnbatchVerify===true,fulfilledVia:!q&&['shipping','done','closed'].includes(status)?(['pickup','delivery'].includes(o.fulfilledVia)?o.fulfilledVia:o.delivery==='delivery'?'delivery':'pickup'):'',fromQuoteId:salesRefId(o.fromQuoteId),wonOrderId:salesRefId(o.wonOrderId),
  quoteGroupId:q?salesRefId(o.quoteGroupId):'',quoteRev:q&&Number.isFinite(rev)&&rev>0&&rev<1000?rev:0,
  sentAt:q?salesString(o.sentAt):'',validUntil:q&&/^\d{4}-\d{2}-\d{2}$/.test(String(o.validUntil||''))?String(o.validUntil):'',
  /* On Hold заказа (views/sales-list-ui): пока стоит, заказ не верифицируется и не уходит в батч. */
  onHold:!q&&o.onHold===true,holdReason:!q&&o.onHold===true?salesString(o.holdReason).slice(0,200):'',holdAt:!q&&o.onHold===true?salesString(o.holdAt):''};
}
function nextSalesQuoteNumber(){
 let max=Math.max(10000,typeof archiveFloor==='function'?archiveFloor('quote'):0);
 (DB.salesOrder||[]).forEach(o=>{const m=/^Q-(\d+)(?:-R\d+)?$/.exec(String(o&&o.businessNumber||''));if(m)max=Math.max(max,+m[1]);});
 return 'Q-'+(max+1);
}
function salesStatusLabel(o,status){
 status=status||(o&&o.status);
 if(salesIsQuote(o))return status==='won'?'Won':status==='sent'?'Sent':'Not sent';
 if(salesIsDraft(o)&&status===o.status)return 'Draft';
 if(status==='shipping')return o&&o.status!=='shipping'&&o.statusDates&&o.statusDates.shipping?'Partially shipped':typeof shippingBackCount==='function'&&o&&o.id&&shippingBackCount(o)===0?'Shipped':'Partially shipped';
 if(status==='done')return o&&(o.fulfilledVia||o.delivery)==='delivery'?'Delivered':'Picked up';
 return ({new:'New',verified:'Verified',batched:'Batched',ready:'Ready',closed:'Closed',cancelled:'Cancelled'})[status]||'New';
}
function salesStatusPill(o){
 if(salesIsQuote(o)){
  if(o.status==='sent')return `<span class="pill st-sent">Sent ${esc(salesShortDate(o.sentAt))}</span>`;
  if(o.status!=='won')return '<span class="pill st-open">Not sent</span>';
  const won=(DB.salesOrder||[]).find(x=>x.id===o.wonOrderId);
  return `<span class="pill st-won">Won${won&&won.businessNumber?' → '+esc(won.businessNumber):''}</span>`;
 }
 if(salesIsDraft(o))return '<span class="pill st-draft">DRAFT</span>';
 return `<span class="pill st-${esc(o.status||'new')}">${esc(salesStatusLabel(o))}${o.status==='batched'?' 🔒'+(salesUnbatchedLines(o).length?(p=>' · '+p.assigned+'/'+p.total+' pcs')(glassBatchProgress(o)):''):''}</span>`;
}
function salesShortDate(iso){return typeof docDate==='function'?docDate(iso):String(iso||'').slice(0,10);}
function salesOrderTitle(o){
 const q=salesIsQuote(o),src=q&&o===soDraft?salesQuoteCopySource():null;
 if(src)return 'Quote '+src.businessNumber;
 return o.businessNumber?(q?'Quote ':'Sales Order ')+o.businessNumber:(q?'New Quote · Auto Number':'New Sales Order · Auto Number');
}

/* ------------------------------ Замок -------------------------------- */
/* Строка, ушедшая в батч, несёт дату батча. Пока она стоит, у строки нельзя
   менять размер, количество, Makeup, фигуру и кромку, и строку нельзя
   удалить. Цены остаются правкой продавца. Новые строки заказа идут без
   даты — это «added after batch», их отправляют в батч из очереди Optimization.
   Исключение — стекло строки ещё не порезано: количество можно уменьшить, строку
   убрать (salesLineShrinkable, владелец 6.10.2026). */
function salesLineLocked(line){return !!(line&&(line.batchedAt||line.cutStartedAt));}
function salesMakeupLocked(order,makeupId){return !!(order&&(order.lines||[]).some(l=>l.makeupId===makeupId&&salesLineLocked(l)));}
function salesOrderReadOnly(o){return !!o&&(typeof archiveViewing==='function'&&archiveViewing(o)||(salesIsQuote(o)?!!salesQuoteWonMember(o):o.status==='closed'||o.status==='cancelled'));}
function salesLockedLineGuard(line){
 if(!salesLineLocked(line)){
  if(!soDraft||soEdit==='new'||typeof glassLineScanned!=='function'||!glassLineScanned(soDraft.id,line))return false;
  alert('Glass of this line is already in production. Add a new line or open a new order.');return true;
 }
 alert('Line is batched and locked. Unbatch it in Optimization to edit.');
 return true;
}
/* У строки в батче закрыта каждая ячейка, кроме Shape: форма открывает
   чертёж на просмотр и печать (владелец, 26.09.2026), редактор — нет. */
function salesLineRowAttrs(line){return (salesLineLocked(line)?" class='line-locked'":line.onHold?" class='sales-line-on-hold'":'')+salesLineHoldRowAttrs(line);}
/* Цена строки открыта и у строки в батче: цену правят руками (Price by hand). */
function salesLockedCell(line,html,key){return salesLineLocked(line)&&key!=='shape'&&key!=='unitPrice'&&key!=='lineTotal'&&!((key==='qty'||key==='delete')&&salesLineShrinkableInDraft(line))?String(html).replace(/^<td\b/,'<td inert'):html;}
function salesLineBadge(line){
 if(!soDraft||salesIsQuote(soDraft))return '';
 if(salesLineLocked(line))return ` <span class="line-lock" title="Batched ${esc(salesShortDate(line.batchedAt))}${line.batchNo?' · '+esc(line.batchNo):''}">🔒</span>`;
 return ['batched','ready','shipping','done'].includes(soDraft.status)?' <span class="pill st-added">added after batch</span>':'';
}
/* Фигура строки хранится в DB.shapeDef и сохраняется редактором сразу, поэтому
   её защищают проверки на входе. Всё, что живёт в черновике заказа, ловит
   сравнение при сохранении: изменённую строку из батча записать нельзя,
   каким бы путём её ни поменяли. Цены в сравнение не входят. */
function salesStripPrices(x){
 if(Array.isArray(x))return x.map(salesStripPrices);
 if(x&&typeof x==='object'){const o={};Object.keys(x).forEach(k=>{if(k!=='priceOverride')o[k]=salesStripPrices(x[k]);});return o;}
 return x;
}
function salesLockedLineSnapshot(order,line){
 const m=salesMakeupById(order,line.makeupId);
 return JSON.stringify({w:line.width16,h:line.height16,q:line.qty,m:m?salesStripPrices({unitType:m.unitType,panes:m.panes,cavities:m.cavities}):null,
  shape:line.shapeRef&&line.shapeRef.id||'',lites:line.liteShapes||{},set:line.serviceSetId||'',overrides:line.serviceOverrides||null,sides:line.sideMap||null,...(line.pattern?{pattern:line.pattern}:{}),
  /* Работа из прайса, добавленная руками, ставит станцию в маршрут — как и
     обработка формы. Свой сервис — только деньги, как цена. */
  extras:(line.extraServices||[]).filter(x=>x.rateId).map(x=>[x.rateId,x.qty])});
}
/* Строка в батче, стекло которой ещё не порезано: клиент сменил количество —
   его просто уменьшают, лишнюю строку убирают крестиком; лишнее стекло
   уходит из батча, батч подсвечивается «Re-optimize». Больше юнитов — новой
   строкой или новым заказом (владелец, 6.10.2026). Порезано хоть одно стекло
   строки или по ней есть отмена — только через Cancel units. */
function salesLineShrinkable(o,l){
 return !!o&&!!l&&!salesIsQuote(o)&&!['closed','cancelled'].includes(o.status)&&salesLineLocked(l)&&!l.cutStartedAt
  &&!(typeof glassLineScanned==='function'&&glassLineScanned(o.id,l))&&!(o.cancellations||[]).some(c=>c.lineId===l.id);
}
function salesLineShrinkableInDraft(l){const o=soDraft&&soEdit!=='new'?salesRecord(soDraft.id):null,old=o&&l&&(o.lines||[]).find(x=>x.id===l.id);return salesLineShrinkable(o,old);}
function salesLockViolations(draft,saved){
 const out=[];if(!saved)return out;
 (saved.lines||[]).forEach((old,i)=>{
  if(!salesLineLocked(old))return;
  const at=(draft.lines||[]).findIndex(l=>l.id===old.id),now=draft.lines[at],name=n=>'line '+n+(old.mark?' ('+old.mark+')':''),free=salesLineShrinkable(saved,old);
  if(!now){if(!free)out.push(name(i+1)+' was removed');return;}
  now.batchManaged=old.batchManaged;now.batchedAt=old.batchedAt;now.batchNo=old.batchNo||'';now.cutStartedAt=old.cutStartedAt||'';
  const was=salesLockedLineSnapshot(saved,old);if(salesLockedLineSnapshot(draft,now)===was)return;
  const onlyQty=salesLockedLineSnapshot(draft,Object.assign({},now,{qty:old.qty}))===was;
  if(onlyQty&&free&&now.qty<old.qty)return;
  out.push(name(at+1)+(onlyQty&&free?' can only go down':' changed'));
 });
 return out;
}
/* Hold на юнит, стекла которого больше нет (количество уменьшили), уходит вместе
   с ним — иначе Cancel units предложил бы отменить больше, чем заказано. */
function salesDropStaleHolds(o){
 if(!o||typeof glassPieceMap!=='function')return;
 const all=new Set([...glassPieceMap(o.id).values()].flatMap(r=>(r.ids||[]).concat(...Object.values(r.extra||{}))));
 (o.lines||[]).forEach(l=>{if(!l.heldUnits)return;l.heldUnits=l.heldUnits.filter(h=>h.pieces.every(p=>all.has(p)));if(!l.heldUnits.length)delete l.heldUnits;});
}
/* Что уходит из батча при сохранении: стекло последних юнитов строки (номера
   юнитов идут по порядку) или всей убранной строки. */
function salesBatchShrinks(draft,saved){
 if(!saved||typeof glassPieceMap!=='function')return [];const map=glassPieceMap(saved.id),out=[];
 (saved.lines||[]).forEach((old,i)=>{
  if(!salesLineShrinkable(saved,old))return;
  const now=(draft.lines||[]).find(l=>l.id===old.id),to=now?now.qty:0;if(to>=old.qty)return;
  const pieces=glassBatchComponents(saved,old).flatMap(c=>{const rec=map.get(c.key);return rec?rec.ids.slice(to,old.qty).filter(glassPieceValid):[];});
  const batches=[...new Set((DB.glassBatch||[]).filter(b=>b.items.some(x=>!x.releasedAt&&pieces.includes(x.piece))).map(b=>b.number))];
  out.push({line:old,no:i+1,from:old.qty,to,pieces,batches,text:'Line '+(i+1)+(old.mark?' ('+old.mark+')':'')+(now?': '+old.qty+' → '+to+' units':' removed')+' — '+pieces.length+' glass leave '+(batches.join(', ')||'the batch')});
 });
 return out;
}
function salesStartedViolations(draft,saved){
 const out=[];if(!saved||typeof glassLineScanned!=='function')return out;
 /* Стёкла заказа и сканы — один раз на заказ, а не на каждую строку (заказ на
    500 строк перебирал сканы года 500 раз). */
 const ctx=glassLineScannedCtx(saved.id);
 (saved.lines||[]).forEach((old,i)=>{
  if(salesLineLocked(old)||!glassLineScanned(saved.id,old,ctx))return;
  const at=(draft.lines||[]).findIndex(l=>l.id===old.id),name=n=>'line '+n+(old.mark?' ('+old.mark+')':'');
  if(at<0)out.push(name(i+1)+' was removed');
  else if(salesLockedLineSnapshot(draft,draft.lines[at])!==salesLockedLineSnapshot(saved,old))out.push(name(at+1)+' changed');
 });
 return out;
}
/* Delete — на любом этапе (владелец, 9 октября 2026: «Олег ошибся… и
   накладную тоже удалить»): заказ сам возвращается и удаляется
   (salesOrderDelete). Тронутый заказ — в работе, с накладной, NCR или Recut —
   удаляют только Users, Finance и Optimization («не доверил бы Оле»). */
function salesDeleteTouched(o){
 if(!o||salesIsQuote(o))return false;
 return (typeof shippingForOrder==='function'&&shippingForOrder(o.id).length>0)||(DB.ncr||[]).some(n=>n.orderId===o.id||n.remakeOrderId===o.id)||(DB.recut||[]).some(r=>r.orderId===o.id)
  ||['batched','ready','shipping','done','closed'].includes(o.status)||(o.lines||[]).some(l=>salesLineLocked(l)||typeof glassLineScanned==='function'&&glassLineScanned(o.id,l));
}
function salesDeleteAllowed(){return accessCan('users')||accessCan('finance')||accessCan('optimization');}
/* Cancel order и Delete заказа — только с галочкой Finance (владелец,
   13.11.2026: «отменять заказы могут только те, у кого есть Finance; если нет —
   можно только отправить на On Hold»). Квота и черновик (Draft) — не заказ: ни
   стекла, ни денег; их удаляют и отменяют как раньше. Проверка — в командах
   (salesRecordTransitionAllowed, salesDeleteBlocked), экран только прячет кнопку. */
const SALES_FINANCE_ONLY='Ask Finance to cancel or delete this order.';
function salesFinanceOnly(o){return !!o&&!salesIsQuote(o)&&!salesIsDraft(o);}
function salesCancelDeleteAllowed(o){return !salesFinanceOnly(o)||typeof accessCan!=='function'||accessCan('finance');}
function salesDeleteBlocked(o){
 if(!o)return false;
 if(salesIsQuote(o)&&salesQuoteWonMember(o)){alert('This quote became an order and is kept for the win history.');return true;}
 if(!salesCancelDeleteAllowed(o)){alert(SALES_FINANCE_ONLY);return true;}
 if(salesDeleteTouched(o)&&!salesDeleteAllowed()){alert('Ask Finance, Optimization or Users to delete this order.');return true;}
 return false;
}

/* ------------------------------ Окно --------------------------------- */
let salesDialog=null;
function salesDialogOpen(d){salesDialog=d;render();}
function salesDialogChoose(i){const d=salesDialog,b=d&&d.buttons[i];if(b&&b.requiresConfirmation&&(!d.confirmed||!d.checkedLines.length))return;salesDialog=null;if(b&&typeof b.run==='function')b.run(d);else render();}
function salesDialogToggleLine(id,on){const d=salesDialog;if(!d||!d.lineChoices||!d.lineChoices.some(l=>l.id===id&&!l.disabled))return;d.checkedLines=on?[...new Set(d.checkedLines.concat(id))]:d.checkedLines.filter(x=>x!==id);d.confirmed=false;render();}
function salesDialogConfirm(on){if(!salesDialog)return;salesDialog.confirmed=!!on;render();}
function salesDialogPick(id){if(!salesDialog)return;salesDialog.choice=id;render();}
function salesDialogInput(v){salesDialog.input.value=v;}
/* Enter в поле окна — последняя кнопка (i — её номер). */
function salesDialogInputKey(ev,i){if(ev.key==='Enter'){ev.preventDefault();salesDialogChoose(i);}}
function salesDialogHTML(){
 const d=salesDialog;if(!d)return '';
 return `<div class="sales-service-modal-back sales-dialog-back" ${onActSelf('click',salesDialogChoose,0)}><div class="sales-service-modal sales-dialog" role="dialog" aria-modal="true" aria-label="${esc(d.title)}">
  <div class="sales-service-modal-head"><h3>${esc(d.title)}</h3><button type="button" aria-label="Close" ${onAct('click',salesDialogChoose,0)}>×</button></div>
  ${(body=>body?`<div class="sales-dialog-body">${body}</div>`:'')(`${d.sub?`<p class="mut">${esc(d.sub)}</p>`:''}${typeof d.body==='function'?d.body():''}${d.rows&&d.rows.length?`<div class="sales-dialog-rows">${d.rows.map(r=>`<span>${esc(r[0])}</span><b class="${r[2]?'sales-dialog-red':''}">${esc(r[1])}</b>`).join('')}</div>`:''}${d.choices&&d.choices.length?`<div class="sales-dialog-choices">${d.choices.map(c=>`<label class="sales-dialog-choice${d.choice===c.id?' on':''}"><input type="radio" name="salesDialogChoice" data-dialog-choice="${esc(c.id)}" ${d.choice===c.id?'checked':''} ${onAct('change',salesDialogPick,String(c.id??''))}><span><b>${esc(c.label)}</b> · ${esc(c.detail)}</span><b>${esc(c.value)}</b></label>`).join('')}</div>`:''}${d.lineChoices?`<div class="sales-dialog-lines">${d.lineChoices.map(l=>`<label><input type="checkbox" data-unbatch-line="${esc(l.id)}" ${d.checkedLines.includes(l.id)?'checked':''} ${l.disabled?'disabled':''} ${onAct('change',salesDialogToggleLine,String(l.id??''),EL_CHECKED)}><span><b>${esc(l.label)}</b><small>${esc(l.detail)}${l.disabled?' · Cutting started — locked':''}</small></span></label>`).join('')}</div><label class="sales-unbatch-confirm"><input type="checkbox" data-unbatch-confirm ${d.confirmed?'checked':''} ${onAct('change',salesDialogConfirm,EL_CHECKED)}> ${esc(d.confirmLabel||'Cutting not started')}</label>`:''}${d.input?`<label class="sales-dialog-input"><span>${esc(d.input.label)}</span><input type="text" data-dialog-input maxlength="80" value="${esc(d.input.value||'')}" ${onAct('input',salesDialogInput,EL_VALUE)} ${onAct('keydown',salesDialogInputKey,EVENT,d.buttons.length-1)}></label>`:''}${d.note?`<div class="sales-dialog-note">${esc(d.note)}</div>`:''}`)}
  <div class="sales-dialog-actions">${d.buttons.map((b,i)=>`<button type="button" class="${b.kind||''}" data-dialog-button="${i}" ${b.requiresConfirmation&&(!d.confirmed||!d.checkedLines.length)?'disabled':''} ${onAct('click',salesDialogChoose,i)}>${esc(b.label)}</button>`).join('')}</div></div></div>`;
}

/* ---------------------------- Переходы -------------------------------- */
function salesTransitionChecks(o,next){
 const out=[],c=salesFindCustomer(o.customerId),num=o.businessNumber||'(new)',b=finOrderBalance(o),name=c?(c.displayName||c.legalName):'No customer';
 const terms=typeof finTermsFor==='function'?finTermsFor(o):paymentTermsFrom(c||{}),sub=name+' · '+paymentTermsLabel(terms);
 /* «PO required» у клиента — не только плашка в Sales: без PO заказ
    останавливается окном на Verify, батче и отгрузке, как депозит
    (проход 7.10.2026: Harbour 76005 без PO прошёл до самовывоза).
    perOrder — в Shipping окно своё у каждого заказа, без строки долга.
    block — без «…anyway»: без PO дальше не идёт (владелец, 8.10.2026). */
 /* PO — у всех клиентов (владелец 29.10.2026: «PO для всех обязательно»;
    не прислали — впишут своё, например дату заказа). */
 if(salesIsDraft(o)&&['verified','batched','done'].includes(next))out.push({title:'Draft — order '+num,sub,rows:[],note:'Open the draft and Save it as an order.',block:true,perOrder:true,short:'Draft'});
 const noPo=c&&!String(o.customerPo||'').trim()&&['verified','batched','done'].includes(next);
 if(noPo)out.push({title:'PO missing — order '+num,sub,rows:[['Customer PO','Not entered']],note:'Enter the PO in the order.',block:true,perOrder:true,short:'PO missing'});
 if(next==='verified'||next==='batched'){
  if(c&&c.onHold)out.push({title:name+' is On Hold',sub,rows:c.holdReason?[['Hold reason',c.holdReason]]:[],note:'Check with accounting.',anyway:'Continue anyway',short:'Customer on hold'});
  if(b.hidden){
   /* Сумм здесь нет — только отметка заказа (erp/finance/pay-state). Кредитный лимит без сумм не проверить. */
   if(b.pay==='open')out.push({title:'Pricing is not complete',sub,rows:[],note:'Some lines have no price.',anyway:'Continue anyway',short:'Pricing not complete'});
   else if(b.pay==='due')out.push({title:'Deposit not received — order '+num,sub,rows:[],note:next==='verified'?'Cut only after the deposit.':'Deposit not paid.',anyway:next==='verified'?'Verify anyway':'Send anyway',pay:0,short:'Deposit not received'});
  }else if(b.total==null)out.push({title:'Pricing is not complete',sub,rows:[],note:'Some lines have no price.',anyway:'Continue anyway',short:'Pricing not complete'});
  else if(terms.paymentMode==='cash'){
   const pct=paymentDepositPercent(terms),dep=salesMoney(b.total*pct/100);
   if(pct>0&&b.paid<dep)out.push({title:'Deposit not received — order '+num,sub,rows:[['Order total',finFmt(b.total)],['Deposit required · '+pct+'%',finFmt(dep)],['Received',finFmt(b.paid),true]],
    note:next==='verified'?'Cut only after the deposit.':'Deposit not paid.',
    anyway:next==='verified'?'Verify anyway':'Send anyway',pay:salesMoney(dep-b.paid),short:'Deposit '+finFmt(dep)+' · received '+finFmt(b.paid)});
  }else if(next==='verified'&&c){
   const acc=finCustomerAccount(c),due=salesMoney(acc.balanceDue+(salesOrderIsSaved(o)?0:Math.max(0,b.balance||0)));
   if(acc.creditLimit!=null&&due>acc.creditLimit)out.push({title:name+' is over the credit limit',sub,rows:[['Credit limit',finFmt(acc.creditLimit)],['Balance due with this order',finFmt(due),true],['Over by',finFmt(salesMoney(due-acc.creditLimit)),true]],note:'',anyway:'Verify anyway',short:'Over credit limit by '+finFmt(salesMoney(due-acc.creditLimit))});
  }
 }
 /* Кредит: товар уходит без оплаты — срок считается от дня выдачи
    (finPaymentDue). Остановка только если клиент уже опаздывает, на Hold
    или за лимитом; иначе каждая выдача Net-клиенту пугала бы «Take payment». */
 const anyway=o.delivery==='delivery'?'Deliver anyway':'Pick up anyway';
 if(b.hidden&&(next==='done'||next==='closed')){
  if(!finOwes(o)){/* оплачен */}
  else if(terms.paymentMode!=='credit')out.push({title:'Order '+num+' has a balance due',sub,rows:[],note:next==='done'?'Take payment first.':'Balance due.',anyway:next==='closed'?'Close anyway':anyway,pay:0,release:next==='done'?{orderId:o.id,balance:null}:null});
  else if(next==='done'&&c&&c.onHold)out.push({title:name+' is On Hold',sub,rows:c.holdReason?[['Hold reason',c.holdReason]]:[],note:'Check with accounting.',anyway});
  else if(next==='done'&&c&&finCustomerLate(c.id))out.push({title:name+' has overdue payments',sub,rows:[],note:'Collect before release.',anyway});
 }else if(next==='done'&&terms.paymentMode==='credit'&&b.balance!=null&&b.balance>0){
  const late=c?finCustomerOverdue(c.id):0,acc=c?finCustomerAccount(c):null;
  if(c&&c.onHold)out.push({title:name+' is On Hold',sub,rows:c.holdReason?[['Hold reason',c.holdReason]]:[],note:'Check with accounting.',anyway});
  else if(late>0)out.push({title:name+' has overdue payments',sub,rows:[['Overdue',finFmt(late),true]],note:'Collect before release.',anyway});
  else if(acc&&acc.overLimit)out.push({title:name+' is over the credit limit',sub,rows:[['Credit limit',finFmt(acc.creditLimit)],['Balance due',finFmt(acc.balanceDue),true]],note:'',anyway});
 }else if((next==='done'||next==='closed')&&b.balance!=null&&b.balance>0){
  out.push({title:'Order '+num+' has a balance due',sub,rows:[['Order total',finFmt(b.total)],['Paid',finFmt(b.paid)],['Balance due',finFmt(b.balance),true]],
   note:next==='done'?'Take payment first.':'Balance due.',
   anyway:next==='closed'?'Close anyway':anyway,pay:next==='done'?b.balance:null,release:next==='done'?{orderId:o.id,balance:b.balance}:null});
 }
 return out;
}
/* Несколько заказов сразу (Create batch, Verify в очереди): одно окно со
   всеми заказами, а не окно на каждый (проход 11.10.2026: пять неоплаченных —
   пять окон подряд, Back на втором терял «Send anyway» первого). Один заказ —
   прежнее окно (с Take payment). Окно-запрет (нет PO) — как прежде, только
   Back. list — [{o, checks, take}], anyway — подпись кнопки. */
function salesRunChecksMany(list,done,anyway){
 const all=list.flatMap(x=>x.checks.map(c=>({o:x.o,c,take:x.take})));
 if(!all.length){done();return;}
 /* Нет PO у нескольких заказов — все одним окном, только Back (ревью 12.10.2026). */
 const blocks=all.filter(x=>x.c.block);
 if(blocks.length===1){salesRunChecks([blocks[0].c],()=>{},blocks[0].take);return;}
 if(blocks.length){salesDialogOpen({title:blocks.length+' orders cannot go on',rows:blocks.map(x=>[x.o.businessNumber+' · '+salesCustomerDisplay(x.o.customerId),x.c.short||x.c.title,true]),note:'Enter the PO in each order.',buttons:[{label:'Back'}]});return;}
 const ids=new Set(all.map(x=>x.o.id));
 if(ids.size===1){const x=list.find(y=>y.checks.length);salesRunChecks(x.checks,done,x.take);return;}
 /* В подписи — все выбранные заказы: «anyway» отправляет и те, у кого всё в порядке. */
 const n=list.length;
 salesDialogOpen({title:ids.size+' orders need attention',rows:all.map(x=>[x.o.businessNumber+' · '+salesCustomerDisplay(x.o.customerId),x.c.short||x.c.title,true]),
  note:'Back changes nothing. '+anyway+' — '+(n===2?'both orders':'all '+n+' orders')+'.',buttons:[{label:'Back'},{label:anyway,kind:'pri',run:()=>{all.filter(x=>x.c.release).forEach(x=>salesReleaseLog(Object.assign({},x.c,{anyway})));done();}}]});
}
/* Выдача с долгом (release) — строка в журнале заказа, когда человек прошёл
   все окна (владелец 12.11.2026: «выдать несмотря ни на что подтверждает тот,
   кто печатает»). keep — собрать строки, а не писать: Shipping пишет их,
   когда прошли окна всех заказов (Back на втором ничего не создаёт). */
function salesRunChecks(checks,done,takePayment,keep,taken){
 taken=taken||[];
 if(!checks.length){if(keep)keep.push(...taken);else taken.forEach(salesReleaseLog);done();return;}
 const c=checks[0],rest=()=>salesRunChecks(checks.slice(1),done,takePayment,keep,c.release?taken.concat([c]):taken),buttons=[{label:'Back'}];
 /* Take payment — только с галочкой Finance: без неё кнопка уводила в Sales
    (проход 11.10.2026). Окно всё равно показывает долг, решает человек
    (владелец: «решит это на его ответственность… ничего не блокируем»). */
 const canPay=typeof accessCan!=='function'||accessCan('finance');
 if(c.block){/* только Back */}
 else if(c.pay!=null&&c.pay>0&&canPay)buttons.push({label:c.anyway,run:rest},{label:'Take payment',kind:'pri',run:()=>takePayment?takePayment(c.pay):salesTakePayment(c.pay)});
 else buttons.push({label:c.anyway,kind:'pri',run:rest});
 salesDialogOpen(Object.assign({},c,{buttons}));
}
/* Переходы пишут только сохранённую запись. Редактор получает те же поля
   процесса; его прочие несохранённые правки не записываются и не теряются. */
function salesBatchNumber(v){return typeof v==='string'&&/^B-\d{4,9}$/.test(v)?v:'';}
function salesBatchTop(){
 let n=typeof archiveFloor==='function'?archiveFloor('batch'):0;(DB.glassBatch||[]).forEach(b=>{if(salesBatchNumber(b.number))n=Math.max(n,+b.number.slice(2));});
 (DB.salesOrder||[]).forEach(o=>[o.batchNo].concat(o.batchHistory||[],(o.lines||[]).map(l=>l.batchNo)).forEach(v=>{if(salesBatchNumber(v))n=Math.max(n,+v.slice(2));}));
 return n;
}
/* Со связью с сервером — из блока этого компьютера (erp/cloud-sync). */
function salesNextBatchNumber(){return 'B-'+String(cloudSeq('batch',salesBatchTop()+1)).padStart(4,'0');}
/* Заказ по номеру — в отрисовке по указателю (erp/read-scope, П4 «Базы»). */
function salesRecord(id){
 if(typeof stationBulkNow!=='undefined'&&stationBulkNow)return stationBulkOrder(id);
 if(readOn())return readMemo('salesById',[DB.salesOrder],()=>{const m=new Map();(DB.salesOrder||[]).forEach(o=>{if(o&&!m.has(o.id))m.set(o.id,o);});return m;}).get(id);
 return (DB.salesOrder||[]).find(o=>o.id===id);
}
/* Строка, всё стекло которой порезано по скану без батча (Skip, сток), — не
   «без батча»: иначе заказ не закрыть (владелец, 8.10.2026). */
function salesUnbatchedLines(o){
 /* Батчи и отмены заказа — один раз на заказ, а не на каждую строку. */
 let active=null,gone=null;const left=l=>glassBatchRemaining(o,l,active||(active=glassBatchActive(o.id)),gone||(gone=glassCancelledSlots(o)));
 return (o&&o.lines||[]).filter(l=>l.batchManaged?left(l)>0:!salesLineLocked(l)&&!(l.qty>0&&glassBatchComponents(o,l).length&&left(l)===0));
}
function salesBatchableLines(o){return salesUnbatchedLines(o).filter(l=>!l.onHold);}
function salesRecordTransitionAllowed(o,next,opts){
 opts=opts||{};
 if(!o||salesIsQuote(o)||!SALES_ORDER_STATE_LIST.includes(next))return false;
 if(opts.restore)return o.status==='cancelled'&&next==='new';
 if(opts.back)return !['cancelled','batched','ready','shipping','done'].includes(o.status)&&salesPrevStatus(o)===next&&!shippingHasCommitment(o);
 if(next==='cancelled')return !['closed','cancelled'].includes(o.status)&&!shippingHasSent(o)&&!shippingHasCommitment(o)&&salesCancelDeleteAllowed(o);
 if(next==='ready'){const q=shippingSummary(o);return !o.onHold&&o.status!=='new'&&q.glass>0&&q.physicalReady>=q.glass&&!q.shipped;}
 if(next==='done'||next==='shipping')return false;
 if(o.onHold&&(next==='verified'||next==='batched'))return false;
 if(next==='batched'){
  if(salesStockOnly(o)||!['verified','batched','ready','shipping','done'].includes(o.status))return false;
  /* Restore может вернуть Verified с уже назначенным, ещё не порезанным
     стеклом. Возобновляем его батч; полностью пройденный Skip не батчим. */
  return salesBatchableLines(o).length>0||o.status==='verified'&&[...glassBatchActive(o.id).values()].some(x=>!x.item.cutStartedAt&&!glassCutByScan().has(x.item.piece));
 }
 if((next==='ready'||next==='done'||next==='closed')&&salesUnbatchedLines(o).length)return false;
 return salesNextStatus(o)===next;
}
function salesSyncRecordLifecycle(o){
 if(!soDraft||soDraft.id!==o.id)return;
 ['status','batchNo','fulfilledVia','updatedAt','productionUnbatchVerify'].forEach(k=>{soDraft[k]=o[k];});
 soDraft.statusDates=Object.assign({},o.statusDates);soDraft.batchHistory=(o.batchHistory||[]).slice();soDraft.unbatchHistory=JSON.parse(JSON.stringify(o.unbatchHistory||[]));
 soDraft.lines.forEach(l=>{const saved=o.lines.find(x=>x.id===l.id);if(saved){l.batchManaged=saved.batchManaged;l.batchedAt=saved.batchedAt;l.batchNo=saved.batchNo||'';l.cutStartedAt=saved.cutStartedAt||'';if(saved.shipQueue)l.shipQueue=saved.shipQueue;else delete l.shipQueue;
  ['heldUnits','cancelledUnits'].forEach(k=>{if(saved[k]!=null)l[k]=JSON.parse(JSON.stringify(saved[k]));else delete l[k];});}});
 if(o.cancellations)soDraft.cancellations=JSON.parse(JSON.stringify(o.cancellations));else delete soDraft.cancellations;
}
/* Отмена переносит оплаты заказа на депозит (finReleaseOrder) — его
   квитанции тоже в области записи (аудит 29.10.2026, А5). */
/* Область смены статуса: у одного заказа и у отмеченных в Optimization. */
function salesStatusScope(ids,next,opts){
 const list=ids.map(id=>Object.assign(salesOrderScope(id),{glassBatch:glassBatchEntries(id).map(x=>x.batch.number),receipt:next==='cancelled'?finOrderReceiptIds(id):[]})),out=Object.assign({},list[0]);
 ['salesOrder','financeTerms','glassBatch','receipt'].forEach(k=>{out[k]=list.flatMap(s=>s[k]);});
 out.glassBatch=out.glassBatch.concat(glassBatchScope(ids.map(orderId=>({orderId})),opts).glassBatch);
 return out;
}
function salesSetRecordStatus(orderId,next,opts){
 if(storageDepth||opts&&opts.deferTouch)return salesSetRecordStatusCommand(orderId,next,opts);
 const out=storageCommand(()=>salesSetRecordStatusCommand(orderId,next,opts),salesStatusScope([orderId],next,opts));return out.ok&&out.value;
}
function salesSetRecordStatusCommand(orderId,next,opts){
 opts=opts||{};const o=salesRecord(orderId);
 if(!salesRecordTransitionAllowed(o,next,opts))return false;
 const now=opts.now||new Date().toISOString(),unbatchVerify=o.productionUnbatchVerify===true;
 /* Батч заказа целиком: все свободные стёкла без Hold одним номером.
    Проверка до записи — неудача не оставляет дат и статуса. Номера стёкол
    выдаются при сохранении заказа; перед батчем недостающие добавляются. */
 if(next==='batched'&&!opts.back)glassPieceEnsure(o);
 const batchRows=next==='batched'&&!opts.back&&salesBatchableLines(o).length?glassBatchRows([o]).filter(r=>!r.l.onHold):null;
 if(batchRows&&!glassBatchAssign(batchRows,{batchNo:opts.batchNo,dryRun:true}))return false;
 o.statusDates=Object.assign({},o.statusDates||{});
 if(opts.restore){o.statusDates={new:now};o.fulfilledVia='';}
 else if(opts.back){
  SALES_ORDER_FLOW.slice(SALES_ORDER_FLOW.indexOf(next)+1).forEach(k=>{delete o.statusDates[k];});
  if(!['shipping','done','closed'].includes(next))o.fulfilledVia='';
 }else o.statusDates[next]=now;
 if(next==='batched'&&!opts.back){
  if(batchRows)glassBatchAssign(batchRows,{batchNo:opts.batchNo,now,deferTouch:true});
  if(!shippingHasSent(o)){['ready','done','closed'].forEach(k=>{delete o.statusDates[k];});o.fulfilledVia='';}
 }
 if(next==='done'&&!opts.back)o.fulfilledVia=opts.delivery==='delivery'?'delivery':opts.delivery==='pickup'?'pickup':o.delivery;
 o.status=next;o.updatedAt=now;
 if(next==='verified'&&!opts.back){o.productionUnbatchVerify=false;glassPieceEnsure(o);}
 /* Заказ отменили и вернули, а стекло уже делали: Verify — по тому, что готово, а не просто Verified (аудит 23.12.2026, №18). */
 if(next==='verified'&&(salesStockOnly(o)||unbatchVerify||!opts.back)||next==='batched'&&shippingHasSent(o))shippingSyncOrder(o,now);
 if(next==='cancelled'){o.fulfilledVia='';finReleaseOrder(o.id);}
 salesSyncRecordLifecycle(o);
 if(!opts.deferTouch)touch();
 return true;
}
/* До реального события со стола отсутствие cutStartedAt НЕ доказывает,
   что резки не было: Unbatch требует явного подтверждения сотрудника.
   Известное начало резки защищает строку и на уровне записи. */
function salesUnbatchEligible(o){return !!o&&!salesIsQuote(o)&&['new','verified','batched'].includes(o.status);}
function salesCanUnbatch(o){return salesUnbatchEligible(o)&&(o.lines||[]).some(l=>salesLineLocked(l)&&!l.cutStartedAt);}
function salesUnbatchRecord(orderId,lineIds,opts){
 opts=opts||{};const o=salesRecord(orderId),ids=new Set(lineIds||[]);
 if(!opts.confirmed||!salesUnbatchEligible(o)||!ids.size)return false;
 const lines=(o.lines||[]).filter(l=>ids.has(l.id));
 if(lines.length!==ids.size||lines.some(l=>!salesLineLocked(l)||!!l.cutStartedAt))return false;
 if(lines.some(l=>l.batchManaged)){
  normalizeGlassBatches();const entries=glassBatchEntries(orderId).filter(x=>ids.has(x.part.lineId)&&!x.item.releasedAt);
  return glassBatchRelease(entries,opts);
 }
 const now=opts.now||new Date().toISOString(),numbers=[...new Set(lines.map(l=>l.batchNo).filter(Boolean))];
 o.batchHistory=[...new Set((o.batchHistory||[]).concat(numbers,o.batchNo?[o.batchNo]:[]))];
 o.unbatchHistory=(o.unbatchHistory||[]).concat({at:now,batchNumbers:numbers,lineIds:lines.map(l=>l.id)});
 lines.forEach(l=>{l.batchedAt='';l.batchNo='';});
 const active=[...new Set(o.lines.filter(salesLineLocked).map(l=>l.batchNo).filter(Boolean))];o.batchNo=active[active.length-1]||'';
 o.status='new';o.statusDates={new:now};o.fulfilledVia='';o.updatedAt=now;
 salesSyncRecordLifecycle(o);if(!opts.deferTouch)touch();return true;
}
function salesCancelOrder(orderId){
 const id=orderId||(soDraft&&soDraft.id);if(!id)return;
 if(!salesCancelDeleteAllowed(salesRecord(id))){alert(SALES_FINANCE_ONLY);return;}
 optimizationRunOrders([id],'cancelled');
}
function salesRestoreOrder(orderId){
 const id=orderId||(soDraft&&soDraft.id),o=salesRecord(id);
 if(!o||o.status!=='cancelled')return;
 /* Отменены все юниты: Restore ставил New на $0, и первое же событие снова закрывало заказ (аудит 22.12.2026, №42). */
 if((o.lines||[]).length&&o.lines.every(l=>shippingLineQty(l)<=0)){alert('Every unit is cancelled. Use Copy for a new order.');return;}
 if(!confirm('Restore order '+o.businessNumber+' as New? Batched lines stay locked.'))return;
 salesSetRecordStatus(id,'new',{restore:true});render();
}
/* Оплата из очереди не сохраняет посторонний открытый черновик: форму
   открывает Finance (finStartOrderPayment, erp/views/finance). */
function salesTakeRecordPayment(orderId,amount){finStartOrderPayment(orderId,amount);}
/* Строка журнала заказа: выдали с долгом — сколько и какой кнопкой. */
function salesReleaseLog(c){if(c&&c.release)orderLogAdd(c.release.orderId,'Released with balance due',(c.release.balance==null?'':finFmt(c.release.balance)+' · ')+c.anyway);}
function salesTakePayment(amount){if(soDraft)salesTakeRecordPayment(soDraft.id,amount);}
function salesNewOrderForCustomer(customerId){
 salesLeaveDraft(()=>{salesOrderNew('order');if(customerId){salesApplyCustomerDefaults(customerId);render();}});
}

/* ----------------------- Квота → заказ -------------------------------- */
/* Заказ из квоты — отдельная запись со своим номером. Фигуры строк
   копируются: у заказа и у квоты они свои, правка фигуры заказа не должна
   переписать историю квоты. */
function salesConvertQuote(){
 if(!soDraft||!salesIsQuote(soDraft)||salesQuoteWonMember(soDraft))return;
 const cur=salesQuoteSettle();if(!cur)return;
 const rec=DB.salesOrder.find(o=>o.id===cur);if(!rec)return;
 const members=salesQuoteMembers(rec);
 if(members.length<2){salesConvertQuoteRecord(rec.id);return;}
 /* Ревизий несколько — клиент выбрал одну из них (владелец, 15 сентября 2026). */
 const c=salesFindCustomer(rec.customerId);
 salesDialogOpen({title:'Convert quote '+salesQuoteBaseNumber(rec)+' to an order',sub:(c?(c.displayName||c.legalName)+' · ':'')+'which revision did the customer choose?',rows:[],
  choices:members.map(m=>({id:m.id,label:m.businessNumber,detail:salesQuoteRevState(m),value:salesQuoteTotalText(m)})),choice:rec.id,
  buttons:[{label:'Back'},{label:'Convert to order',kind:'pri',run:d=>salesConvertQuoteRecord(d&&d.choice||rec.id)}]});
}
/* «PO required»: заказ без PO не пишется и из квоты (проход 11.10.2026:
   Convert создавал заказ с пустым PO молча). PO спрашивается здесь же. */
function salesConvertQuoteRecord(id,po){
 const quote=DB.salesOrder.find(o=>o.id===id);if(!quote||!salesIsQuote(quote)||salesQuoteWonMember(quote))return;
 /* Другая ревизия уже стала заказом и ушла в архив (пачки до v5.450 резали группу) — второго заказа не делать. */
 if(typeof archiveIndex!=='undefined'&&[...archiveIndex.values()].some(a=>a.kind==='quote'&&a.status==='won'&&a.groupId===salesQuoteGroupId(quote))){alert('This quote is already an order. It is in the archive.');return;}
 /* Цены квоты ещё едут с сервера (salesPricesHidden) — заказ без них не создаётся. */
 if(salesPricesHidden(quote)||cloudPricesLate()){alert(CLOUD_PRICES_TEXT);return;}
 const c=salesFindCustomer(quote.customerId),poText=salesString(po!=null?po:quote.customerPo);
 if(c&&!poText){
  salesDialogOpen({title:'PO required · '+quote.businessNumber,sub:(c.displayName||c.legalName)+' · enter the Customer PO',rows:[],input:{label:'Customer PO',value:''},note:po!=null?'Enter the PO.':'',
   buttons:[{label:'Back'},{label:'Convert to order',kind:'pri',run:d=>salesConvertQuoteRecord(id,d.input.value)}]});
  setTimeout(()=>{const el=document.querySelector('[data-dialog-input]');if(el)el.focus();},0);return;
 }
 /* Просроченная квота и PO, который уже есть у другого заказа, — вопрос, а не запрет (25.12.2026). */
 const until=salesQuoteValidUntil(quote),twin=poText?salesPoTwin(quote,poText):null;
 const warn=[until<finToday()?'Prices on quote '+quote.businessNumber+' were valid until '+docDate(until)+'.':'',twin?'PO '+poText+' is already on order '+twin.businessNumber+' of this customer.':''].filter(Boolean);
 if(warn.length&&!confirm(warn.join('\n')+'\n\nConvert to order anyway?'))return;
 /* Одной командой с областью: квота и новый заказ (с его фигурами, условиями
    оплаты и журналом), не вся база; запись не прошла — всё как было. */
 const out=storageCommand(()=>{
  const now=new Date().toISOString();
  const copy=salesCopySalesRecord(quote,{kind:'order',status:'new',statusDates:{new:now},businessNumber:nextSalesOrderNumber(),fromQuoteId:quote.id,wonOrderId:'',quoteGroupId:'',quoteRev:0,sentAt:'',validUntil:'',createdAt:now,updatedAt:now,customerPo:poText,
   /* Срок заказа из квоты — от дня конвертации; будущий срок, вписанный в квоту, остаётся. */
   dueDate:quote.dueDate&&quote.dueDate>=finToday()?quote.dueDate:salesDueDate(quote.priority,now)});
  const order=normalizeSalesOrder(copy);DB.salesOrder.push(order);
  if(typeof finCaptureTerms==='function')finCaptureTerms(order);
  quote.status='won';quote.wonOrderId=copy.id;quote.statusDates=Object.assign({},quote.statusDates,{won:now});quote.updatedAt=now;
  normalizeSalesOrderIn(copy.id);normalizeSalesOrderIn(quote.id);
  /* Номера стёкол — сразу, как при Save заказа: иначе их выдавал первый
     открывший заказ компьютер, а второй — другие (аудит 24.11.2026, А5). */
  if(typeof glassPieceEnsure==='function')glassPieceEnsure(salesRecord(copy.id));
  return copy.id;
 },{salesOrder:[quote.id],financeTerms:[],financeEvent:[],glassPiece:true,glassPieceSeq:true,glassUnitId:true,glassUnitIdSeq:true});
 if(!out.ok){alert(out.error);render();return;}
 salesOrderEdit(out.value);
}

/* ------------------------ Шапка редактора ----------------------------- */
/* Сохранено ли то, что на экране (владелец, 27.09.2026: «обновление
   происходит непонятно как»): короткая метка у кнопок, а Save / Update
   активна, только когда есть что сохранять. */
function salesSaveState(o){
 const dirty=salesDraftHasWork(),at=o&&o.updatedAt?new Date(o.updatedAt):null,ok=at&&!isNaN(at);
 const when=!ok?'':at.toDateString()===new Date().toDateString()?String(at.getHours()).padStart(2,'0')+':'+String(at.getMinutes()).padStart(2,'0'):salesShortDate(o.updatedAt);
 /* Запись на диск отказала (полоса «Not saved», Retry save) — и у заказа не
    «Saved» (аудит 29.10.2026, А1). */
 return {dirty,text:dirty?'Unsaved changes':soEdit==='new'||typeof storageFailed!=='undefined'&&storageFailed?'Not saved':'Saved'+(when?' · '+when:'')};
}
/* Ввод в поля заказа экран не перерисовывает — метку и кнопку обновляем по месту. */
function salesSaveStateRefresh(){
 if(!soDraft||typeof salesSaveJob!=='undefined'&&salesSaveJob)return;
 const el=document.querySelector('[data-order-state]'),btn=document.querySelector('[data-order-save]');if(!el&&!btn)return;
 const st=salesSaveState(soDraft);
 if(el){el.textContent=st.text;el.classList.toggle('dirty',st.dirty);}
 if(btn)btn.disabled=!st.dirty;
}
['input','change'].forEach(t=>document.addEventListener(t,()=>{if(soDraft&&tab==='sales')salesSaveStateRefresh();}));
function salesHeaderActions(o){
 /* Заказ из архива — только просмотр, печать, Copy и NCR (erp/archive). */
 if(typeof archiveViewing==='function'&&archiveViewing(o))return archiveHeaderActions(o);
 const st=salesSaveState(o);
 const parts=[`<span class="sales-save-state${st.dirty?' dirty':''}" data-order-state>${esc(st.text)}</span>`,'<button '+onAct('click',salesCloseClick)+'>Close</button>'];
 if(!salesOrderReadOnly(o))parts.push(`<button class="pri" data-order-save ${st.dirty?'':'disabled'} ${onAct('click',salesOrderSave,{bg:true})}>${salesIsQuote(o)&&soQuoteCopyOf?'Save as '+salesQuoteNextRevName():soEdit==='new'||salesIsDraft(o)?'Save':'Update'}</button>`);
 /* Состояние, Close и Save — одной группой: на ПК её не видно (display:contents),
    на телефоне это полоса над нижним меню, которая не прыгает (styles/mobile.css). */
 parts.unshift('<span class="sales-editor-main">');parts.push('</span>');
 parts.push('<button '+onAct('click',docOpen)+'>Documents</button>');
 /* Copy (пункт 8, Copy order) — у записанного заказа, черновика и квоты
    (у отправленной ревизии на экране — её рабочая копия). */
 const copyId=soQuoteCopyOf||(soEdit!=='new'?soEdit:null);
 if(copyId)parts.push(`<button data-copy-order ${onAct('click',salesCopyOrderClick,String(copyId??''),EVENT)}>Copy</button>`);
 if(typeof recutCanOpenHere==='function'&&recutCanOpenHere(o))parts.push('<button class="recut-btn" data-recut-open '+onAct('click',ncrOpenForm,'recut')+'>Recut</button>');
 if(typeof ncrCanOpen==='function'&&ncrCanOpen(o))parts.push('<button class="ncr-btn" data-ncr-open '+onAct('click',ncrOpenForm,'ncr')+'>NCR</button>');
 if(salesIsQuote(o)){if(!salesQuoteWonMember(o))parts.push('<button class="go" data-convert-quote '+onAct('click',salesConvertQuote)+'>Convert to order</button>');}
 return parts.join('');
}
function salesStatusStepper(o){
 if(salesIsQuote(o)){
  const shown=salesQuoteShown(o),w=salesQuoteWonMember(shown),bar=salesQuoteRevisionBar(shown);
  if(!w)return bar+salesQuoteSentBanner();
  const won=(DB.salesOrder||[]).find(x=>x.id===w.wonOrderId);
  return bar+`<div class="sales-quote-note">${raw(w.businessNumber)} became order ${won?`<button class="sm" ${onAct('click',salesOrderEdit,String(won.id??''))}>${raw(won.businessNumber)}</button>`:''} on ${esc(salesShortDate(w.statusDates.won))}. The quote is kept read-only for the win history.</div>`;
 }
 if(o.status==='cancelled')return `<div class="sales-status-row"><span class="pill st-cancelled">Cancelled ${esc(salesShortDate(o.statusDates.cancelled))}</span><span class="mut">Status history · read only</span></div>`;
 const flow=salesOrderFlow(o),at=flow.indexOf(o.status);
 /* Отменили всё, сумма за отмену — заказ закрыт днём отмены (erp/shipping/data,
    shippingSyncOrder): шаг выдачи называется честно. */
 const allCancelled=o.status==='closed'&&(o.cancellations||[]).length>0&&typeof shippingForOrder==='function'&&!shippingForOrder(o.id).some(shippingSent);
 const steps=flow.map((s,i)=>`<div class="sales-step ${i<at?'done':i===at?'cur':''}" data-step="${s}"><span class="sales-step-label"><i></i><b>${esc(s==='done'&&allCancelled?'Units cancelled':s==='done'&&at<flow.indexOf('done')?'Picked up / Delivered':salesStatusLabel(o,s))}${s==='batched'?' 🔒':''}</b></span>${o.statusDates&&o.statusDates[s]?`<small>${esc(salesShortDate(o.statusDates[s]))}</small>`:''}</div>`).join('');
 return `<div class="sales-status-row"><div class="sales-steps">${steps}</div><span class="sales-status-readonly">Status history · read only</span></div>`;
}
function salesOrderBatchNumbers(o){return [...new Set((o.lines||[]).filter(salesLineLocked).map(l=>l.batchNo).filter(Boolean).concat(o.batchNo?[o.batchNo]:[]))];}
function salesLockBar(o){
 if(salesIsQuote(o))return '';
 const last=(o.unbatchHistory||[]).slice(-1)[0],history=last?`<div class="sales-quote-note">Unbatched ${esc(salesShortDate(last.at))} · ${esc(last.batchNumbers.join(', ')||'previous batch')} · ${last.lineIds.length} line(s)${o.status==='new'?' · verify again':''}</div>`:'';
 const locked=o.lines.filter(salesLineLocked),active=['batched','ready','shipping','done'].includes(o.status);
 if(!locked.length&&!active)return history;
 const first=locked.map(l=>l.batchedAt).sort()[0],numbers=salesOrderBatchNumbers(o),readonly=salesOrderReadOnly(o);
 return history+`<div class="sales-lockbar">${locked.length?`<span>🔒 <b>Batched ${esc(salesShortDate(first))}${numbers.length?' · '+esc(numbers.join(', ')):''}</b> · lines locked</span>`:''}<span class="sp"></span>${readonly?'':`<button class="sm" ${onAct('click',salesOrderAddLine,null,true)}>+ Line (charged)</button><button class="sm" ${onAct('click',salesNewOrderForCustomer,String(o.customerId??''))}>New order for this customer</button>`}</div>`;
}

/* --------------------------- Список Sales ------------------------------ */
/* Галочки Show: каждый смотрит своё — заказы, квоты, NCR (erp/quality/ncr).
   Выбор запоминается в этом браузере; хотя бы одна галочка остаётся. */
function salesLoadShow(){
 try{const v=JSON.parse(localStorage.getItem('glass_erp_sales_show')||'null');if(v&&typeof v==='object'&&(v.orders||v.quotes||v.ncr))return {orders:!!v.orders,quotes:!!v.quotes,ncr:!!v.ncr};}catch(e){}
 return {orders:true,quotes:false,ncr:false};
}
let salesShow=salesLoadShow(),salesStatusFilter='';
function salesToggleShow(key){
 const next=Object.assign({},salesShow,{[key]:!salesShow[key]});
 if(!next.orders&&!next.quotes&&!next.ncr)return;
 salesShow=next;salesStatusFilter='';
 try{localStorage.setItem('glass_erp_sales_show',JSON.stringify(salesShow));}catch(e){}
 render();
}
function salesSetStatusFilter(key){salesStatusFilter=salesStatusFilter===key?'':key;render();}
function salesListVisible(){
 /* Строки поиска нет (владелец, 15 сентября 2026): ищут фильтрами колонок. */
 return (DB.salesOrder||[]).filter(o=>salesShow[salesIsQuote(o)?'quotes':'orders']).filter(o=>!salesIsQuote(o)||salesQuoteRepresentative(o).id===o.id);
}
/* Кнопка статуса строки. Черновик — не статус, а флаг заказа в New: своя
   кнопка первой, в New не считается (владелец, 2.11.2026). */
function salesListStatusKey(r){return r.n?'ncr:'+r.o.ncrStatus.toLowerCase():r.a?r.o.kind+':'+r.o.status:salesIsDraft(r.o)?'order:draft':salesKindOf(r.o)+':'+salesListStatus(r.o);}
/* rows — строки списка без фильтра статуса: числа идут за быстрым видом и фильтрами. */
function salesStatusChips(rows){
 const n={},chips=[];rows.forEach(r=>{const k=salesListStatusKey(r);n[k]=(n[k]||0)+1;});
 const add=(key,label)=>chips.push({key,label,n:n[key]||0});
 if(salesShow.orders){add('order:draft','Draft');SALES_ORDER_STATE_LIST.forEach(s=>add('order:'+s,s==='done'?'Picked up / Delivered':salesStatusLabel({kind:'order'},s)));}
 if(salesShow.quotes)SALES_QUOTE_STATE_LIST.forEach(s=>add('quote:'+s,salesStatusLabel({kind:'quote'},s)));
 if(salesShow.ncr)['Open','Done'].forEach(s=>add('ncr:'+s.toLowerCase(),'NCR '+s));
 return chips;
}
