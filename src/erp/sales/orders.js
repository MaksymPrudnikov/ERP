/* =====================================================================
   erp/sales/orders · sales-0.3b-makeup
   Работа с открытым заказом: черновик, Makeup внутри заказа, ввод из
   Excel и мосты к конфигураторам Shape / Muntin.
   IN : DB.salesOrder, DB.customer, DB.shapeDef, DB.serviceRate, DB.recut;
        каталог (erp/masterdata/*), прайс (erp/sales/price-lists), фигуры (modules/shape/*)
   OUT: DB.salesOrder, DB.shapeDef; salesOrderEdit, salesFindCustomer,
        salesShapeByRef, salesLeaveDraft, salesLineChargeRows, salesBridge
   ===================================================================== */

let soEdit=null,soDraft=null,soMakeupId=null;
/* Телефон (владелец 30.11.2026: «заказ должен быть максимально проще»): реквизиты
   Priority · Delivery · Currency · Branch и редактор макета свёрнуты, пока их не
   открыли. Помнят свой заказ (soDraft): другой заказ открывается свёрнутым. */
let soHeadMore=null,soMakeupOpen=null;
function salesHeadMoreToggle(){soHeadMore=soHeadMore===soDraft?null:soDraft;render();}
let soSavedBaseline=null;
let soSelectedLines=new Set();
let soOpenSectionKey=null;
/* Владелец 11 сентября 2026: показ GLASS/IGU MAKEUPS не должен зависеть от
   того, есть ли уже строки — по умолчанию раздел открыт, как было всегда, а
   закрывает/открывает его явная кнопка "− Makeup" / "+ Add Makeup". Данные
   (soDraft.makeups) при этом не трогаем — см. salesGlassSectionHTML. */
let soGlassOpen=true;
/* Тот же приём для выбора стокового айтема: раньше это был <select> прямо в
   тихой строке, владелец попросил окно как у остальных модалок. Фильтр по
   подкатегории живёт тут же — сбрасывается при каждом открытии окна. */
let soStockPickerOpen=false,soStockPickerFilter='';
/* Аккордеон держит открытой одну секцию: так экран не разъезжается. Но чтобы
   сравнить цены по всем лайтам сразу, нужен режим «раскрыть все» — он живёт
   здесь, а не в DOM, иначе перерисовка его теряла бы. */
let soExpandAll=false;
let soPricingLineId=null,soServiceLineId=null,soServiceOrderOpen=false;
/* Строка контакта под шапкой (пункт 6): спрятана при каждом открытии заказа. */
let soContactOpen=false,soContactMenu=false;
/* Строка писем под шапкой (erp/sales/order-emails) — на месте строки контакта:
   открыта либо одна, либо другая; тоже спрятана при каждом открытии заказа. */
let soMailOpen=false,soMailText='',soMailError='';
let salesBridge=null;

function salesFindCustomer(id){return (DB.customer||[]).find(c=>c.id===id)||null;}
/* Tax Exempt в карточке клиента: налоги нового заказа выключены (HST и свои сборы с галочкой Tax), включить и выключить — в Charges
   (владелец, 28.12.2026: «не должно начисляться, если его отключили»). Клиента сменили на обычного — налоги снова по Setup. */
function salesOrderTaxes(o,on){
 const c=normalizeSalesOrderCharges(o.orderCharges),s=orderSetup();c.hst.enabled=on&&s.hstOn;
 c.extra.forEach(x=>{if(x.tax)x.enabled=on&&(s.charges||[]).some(y=>y.id===x.id&&y.enabled);});o.orderCharges=c;
}
function salesApplyCustomerDefaults(id){
 const c=salesFindCustomer(id),exempt=!!(c&&c.taxExempt),was=!!(salesFindCustomer(soDraft.customerId)||{}).taxExempt;soDraft.customerId=id||'';
 if(exempt!==was)salesOrderTaxes(soDraft,!exempt);
 /* Контакт заказа — лицо этого клиента (пункт 6): у нового клиента основное. */
 soDraft.customerContactId=c&&customerPrimaryContact(c).id||'';if(!c)return;
 if(c.paymentTerms)soDraft.paymentTerms=c.paymentTerms;if(c.currency)soDraft.currency=c.currency;
 const dm=String(c.defaultDeliveryMethod||'').toLowerCase();if(dm.includes('pickup'))soDraft.delivery='pickup';else if(dm)soDraft.delivery='delivery';
}
/* Строки поиска в списке больше нет — фильтры колонок (views/sales-list-ui). */
function salesToggleExpandAll(){soExpandAll=!soExpandAll;render();}
function salesOrderNew(kind){if(typeof salesSaveJob!=='undefined'&&salesSaveJob){salesSaveQueue(()=>salesOrderNew(kind),'A new '+(kind==='quote'?'quote':'order')+' opens after saving.');return;}if(cloudPricesLate()){alert(CLOUD_PRICES_TEXT);return;}soSavedBaseline=null;salesLineHoldMenu=null;salesMetricsPanel=null;salesExcelReset();salesDialog=null;soQuoteCopyOf=null;soCopyOf=null;soEdit='new';soDraft=newSalesOrderDraft(kind);salesShapeSnapshotTake(null);soMakeupId=soDraft.makeups[0].id;soSelectedLines=new Set();soOpenSectionKey='lite-0';soPricingLineId=null;soServiceLineId=null;soServiceOrderOpen=false;soContactOpen=false;soContactMenu=false;soMailOpen=false;soMailText='';soMailError='';soGlassOpen=true;soStockPickerOpen=false;subtab='orders';render();}
function salesOrderEdit(id){if(typeof salesSaveJob!=='undefined'&&salesSaveJob){const x=salesRecord(id);salesSaveQueue(()=>salesOrderEdit(id),(x&&x.businessNumber?salesSaveTitle(x).replace(/^./,c=>c.toUpperCase()):'The order')+' opens after saving.');return;}salesLineHoldMenu=null;salesMetricsPanel=null;salesDialog=null;const o=DB.salesOrder.find(x=>x.id===id);if(!o)return;soSavedBaseline=JSON.stringify(o);salesExcelReset();soQuoteCopyOf=null;soCopyOf=null;if(salesQuoteOpensAsCopy(o)){soEdit='new';soDraft=normalizeSalesOrder(salesQuoteWorkingCopy(o));soQuoteCopyOf=o.id;}else{soEdit=id;soDraft=normalizeSalesOrder(JSON.parse(JSON.stringify(o)));}salesShapeSnapshotTake(o);salesEnsureAllLineShapes();soMakeupId=(soDraft.makeups[0]||{}).id||null;soSelectedLines=new Set();soOpenSectionKey='lite-0';soPricingLineId=null;soServiceLineId=null;soServiceOrderOpen=false;soContactOpen=false;soContactMenu=false;soMailOpen=false;soMailText='';soMailError='';soGlassOpen=soDraft.lines.length>0;soStockPickerOpen=false;subtab='orders';render();}
/* Закрытие черновика спрашивает подтверждение, если в нём есть что терять.
   Раньше Close молча стирал введённые строки — оператор терял работу без единого
   сообщения. Сравниваем с сохранённым состоянием: у нового заказа терять нечего,
   пока в нём нет строк, складских позиций, PO и Notes (заказ одного склада
   без стекла бывает — владелец, 05.10.2026). */
function salesDraftHasWork(){
 if(!soDraft)return false;
 /* Заказ из архива на просмотре — сохранять нечего (erp/archive). */
 if(typeof archiveViewing==='function'&&archiveViewing(soDraft))return false;
 if(soQuoteCopyOf){const src=DB.salesOrder.find(x=>x.id===soQuoteCopyOf);return !src||salesQuoteContentKey(soDraft)!==salesQuoteContentKey(src);}
 /* Выбранный клиент — тоже работа (пункт 2, P2-R8): уход спрашивает. */
 if(soEdit==='new')return soDraft.lines.length>1||soDraft.lines.some(l=>!salesOrderLineIsBlank(l))||!!(soDraft.extraItems||[]).length||!!salesString(soDraft.customerPo)||!!salesString(soDraft.notes)||!!soDraft.customerId;
 const saved=DB.salesOrder.find(x=>x.id===soEdit);
 return saved?JSON.stringify(saved)!==JSON.stringify(normalizeSalesOrder(soDraft)):soDraft.lines.length>0;
}
/* Формы строк лежат в общем DB.shapeDef и меняются на месте ещё до Update:
   размер строки, Save revision в редакторе формы, съёмы кромки, наборы
   сервисов, свои формы лайтов, Unlink. Поэтому при открытии черновика
   запоминаем формы сохранённого заказа, а «Don't save / Don't update»
   возвращает их как было (владелец, 27.09.2026: «не нажал Update — в заказе
   ничего не меняется»). Новые формы черновика убирает salesPruneOrphanShapes. */
let soShapeSnapshot=null,soShapeConflicts=new Set();
function salesShapeIdsOf(o){
 const ids=new Set();
 (o&&o.lines||[]).forEach(l=>{if(l.shapeRef&&l.shapeRef.id)ids.add(l.shapeRef.id);Object.keys(l.liteShapes||{}).forEach(k=>{const r=l.liteShapes[k];if(r&&r.id)ids.add(r.id);});});
 return ids;
}
function salesShapeSnapshotTake(o){soShapeConflicts=new Set();const ids=salesShapeIdsOf(o);soShapeSnapshot=JSON.stringify((DB.shapeDef||[]).filter(s=>s&&ids.has(s.id)));}
function salesShapeSnapshotRestore(){
 if(soShapeSnapshot==null)return false;
 let changed=false;
 JSON.parse(soShapeSnapshot).forEach(s=>{const i=DB.shapeDef.findIndex(x=>x&&x.id===s.id);
  if(i<0){DB.shapeDef.push(s);changed=true;}else if(JSON.stringify(DB.shapeDef[i])!==JSON.stringify(s)){DB.shapeDef[i]=s;changed=true;}});
 soShapeSnapshot=null;return changed;
}
/* Две вкладки (владелец, 2 октября 2026): пока этот заказ не сохранён, формы
   его строк живут в общей DB.shapeDef. Отдавая запись другой вкладке, кладём
   в базу формы как в сохранённом заказе (снимок soShapeSnapshot), а свои
   правки держим в памяти. Свежая база из другой вкладки их не знает — новые
   строки она и вовсе подчистила как сироты, — поэтому при перечитывании формы
   черновика переносятся из прежней копии.
   Переносится только то, что правили здесь: форма, которую черновик не трогал,
   берётся свежей из базы (аудит 05.10.2026: другая вкладка меняла ширину
   50″, а эта при сохранении Notes возвращала форму 37″). Ту же форму поменяли
   обе вкладки — Update отказывает, как при конфликте полей заказа. */
function salesDraftParked(){
 if(!soDraft||soShapeSnapshot==null||!salesDraftHasWork())return null;
 const shapes=(DB.shapeDef||[]).slice();
 JSON.parse(soShapeSnapshot).forEach(s=>{const i=shapes.findIndex(x=>x&&x.id===s.id);if(i<0)shapes.push(s);else shapes[i]=s;});
 return Object.assign({},DB,{shapeDef:shapes});
}
function salesDraftKeepShapes(from,to){
 if(!soDraft||!from||!to||!Array.isArray(from.shapeDef)||!Array.isArray(to.shapeDef))return 0;
 const ids=salesShapeIdsOf(soDraft),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),clone=x=>JSON.parse(JSON.stringify(x));
 const snap=soShapeSnapshot==null?null:JSON.parse(soShapeSnapshot),base=new Map((snap||[]).map(s=>[s.id,s]));
 /* Снимок — сохранённые формы: Don't update и передача записи вернут свежие. */
 if(snap)soShapeSnapshot=JSON.stringify(snap.map(s=>{const x=to.shapeDef.find(y=>y&&y.id===s.id);return x?clone(x):s;}));
 let n=0;
 from.shapeDef.forEach(s=>{if(!s||!ids.has(s.id))return;
  const i=to.shapeDef.findIndex(x=>x&&x.id===s.id),fresh=i<0?null:to.shapeDef[i],old=base.get(s.id);
  if(old&&fresh&&same(s,old))return;
  if(old&&fresh&&!same(fresh,old)&&!same(fresh,s))soShapeConflicts.add(s.id);
  if(i<0)to.shapeDef.push(clone(s));else to.shapeDef[i]=clone(s);n++;});
 return n;
}
/* Убрать черновик. discard — правки не сохраняются: формы возвращаются к
   сохранённым, редактор формы строки закрывается вместе с заказом. */
function salesDraftDrop(discard){
 soSavedBaseline=null;
 /* Строки заказа дорисовываются в простое и читают soDraft (views/list-window). */
 listWindowDrop('.sales-lines-table');
 const restored=!!discard&&salesShapeSnapshotRestore(),own=salesOwnShapeText([soEdit]);
 if(typeof salesBridge!=='undefined'&&salesBridge&&typeof sEdit!=='undefined'){sEdit=null;sDraft=null;}
 salesExcelReset();soEdit=null;soDraft=null;soMakeupId=null;soSelectedLines=new Set();soOpenSectionKey=null;soPricingLineId=null;soServiceLineId=null;soServiceOrderOpen=false;soContactOpen=false;soContactMenu=false;soMailOpen=false;soMailText='';soMailError='';soGlassOpen=true;soStockPickerOpen=false;salesBridge=null;soQuoteCopyOf=null;soCopyOf=null;soShapeSnapshot=null;soShapeConflicts=new Set();
 if(salesPruneOrphanShapes(own)||restored)touch();
 /* Заказ из архива на просмотре — его записи уходят из DB (erp/archive). */
 if(typeof archiveVisitEnd==='function')archiveVisitEnd();
}
/* Уход из заказа (владелец, 27.09.2026). Новый не сохранён — «сохранить?»:
   Don't save — заказа нет. Сохранённый изменён — «обновить?»: Don't update —
   в базе ничего не меняется. Одно окно на любой уход: Close, боковое меню,
   другой заказ, новый заказ, другая ревизия квоты. */
function salesLeaveDraft(next){
 const go=()=>{if(typeof next==='function')next();else render();};
 /* Идёт Save в фоне (erp/sales/save-job) — уход после записи. */
 if(typeof salesSaveJob!=='undefined'&&salesSaveJob){salesSaveQueue(go);return;}
 if(!soDraft){go();return;}
 if(!salesDraftHasWork()){salesDraftDrop(true);go();return;}
 const isNew=soEdit==='new',what=salesIsQuote(soDraft)?'quote':'order',name=soDraft.businessNumber||'';
 /* Save as Draft — только здесь, у нового заказа и у черновика (пункт 2,
    вариант 1 владельца 30.10.2026); у квоты и готового заказа окно прежнее. */
 const draft=!salesIsQuote(soDraft)&&(isNew||salesIsDraft(DB.salesOrder.find(x=>x.id===soEdit)));
 salesDialogOpen({title:isNew?'Save the '+what+' before leaving?':draft?'Update draft '+name+' before leaving?':'Update '+(name||'the '+what)+' before leaving?',rows:[],
  buttons:[{label:'Back'},
   {label:isNew?"Don't save":"Don't update",run:()=>{salesDraftDrop(true);go();}},
   ...(draft?[{label:'Save as Draft',run:()=>{if(salesOrderSaveDraft()===true){salesDraftDrop(false);go();}}}]:[]),
   {label:isNew||draft?'Save':'Update',kind:'pri',run:()=>{if(salesOrderSave()===true){salesDraftDrop(false);go();}}}]});
}
/* Save as Draft: заказ пишется как есть — без проверок клиента, PO и
   размеров, номер — при первой записи. Стекло, батчи, условия оплаты и
   отгрузки создаёт только обычный Save. Отказ записи — заказ остаётся
   открытым с ошибкой, как у Save. */
const SALES_PRICES_LATE='Prices are still loading. Close the order and open it again in a minute.';
function salesOrderSaveDraft(){
 if(salesPricesHidden(soDraft)||cloudPricesLate()){render();salesOrderFailShow(SALES_PRICES_LATE);return false;}
 const editor={draft:soDraft?JSON.parse(JSON.stringify(soDraft)):null,edit:soEdit,quote:soQuoteCopyOf,shapes:soShapeSnapshot,baseline:soSavedBaseline};
 const out=storageCommand(()=>{
  const rebased=salesRebaseDraft(DB.salesOrder.find(x=>x.id===soEdit));if(rebased!==true)throw new Error(rebased);
  salesSnapshotAllChargePricing();
  soDraft=normalizeSalesOrder(soDraft);soDraft.isDraft=true;
  if(!soDraft.businessNumber)soDraft.businessNumber=nextSalesOrderNumber();
  soDraft.updatedAt=new Date().toISOString();if(!soDraft.createdAt)soDraft.createdAt=soDraft.updatedAt;
  soDraft.priceBook=salesPriceBookOf(soDraft);
  if(soEdit==='new')DB.salesOrder.push(soDraft);else{const i=DB.salesOrder.findIndex(x=>x.id===soEdit);if(i>=0)DB.salesOrder[i]=soDraft;else DB.salesOrder.push(soDraft);}
  normalizeSalesOrderIn(soDraft.id);salesPruneOrphanShapes(salesOwnShapeText([soDraft.id]));salesMeasureWrite(DB.salesOrder.find(x=>x.id===soDraft.id));
  soEdit=soDraft.id;soDraft=JSON.parse(JSON.stringify(DB.salesOrder.find(x=>x.id===soEdit)));salesShapeSnapshotTake(soDraft);if(!salesMakeupById(soDraft,soMakeupId))soMakeupId=soDraft.makeups[0].id;
  return true;
 },salesOrderScope(soEdit));
 if(!out.ok){soDraft=editor.draft;soEdit=editor.edit;soQuoteCopyOf=editor.quote;soShapeSnapshot=editor.shapes;soSavedBaseline=editor.baseline;render();salesOrderFailShow(out.error);return false;}
 soSavedBaseline=JSON.stringify(DB.salesOrder.find(x=>x.id===soEdit));render();return true;
}
function salesOrderClose(){salesLeaveDraft();}
/* С несохранённым сначала вопрос: лист уезжает только когда уходим сразу. */
function salesCloseClick(){const go=()=>salesOrderClose();if(soDraft&&salesDraftHasWork())go();else motionSheet(go,true);}
/* Copy order (пункт 8, вариант 1 владельца 30.10.2026; «Все копируется на 100
   процентов»): новый заказ с тем же содержанием — клиент, контакт, PO, срок,
   строки, формы (свои копии), услуги, склад, цены заказа (priceBook), ручные
   цены и надбавки. Исполнение не переносится: статус, батчи, Hold, отмены
   юнитов, поправки денег, связи с квотой и NCR; стекло, отгрузки и оплаты
   привязаны к номеру старого заказа. Копия не записывается сама: номер — при
   первом Save или Save as Draft, выход без сохранения убирает её формы.
   Кнопка в шапке и меню Sales — одна команда; несохранённые правки открытого
   заказа — обычное окно выхода (Back отменяет копию).
   Квота — так же, без разделения (владелец, 30.10.2026: «И не надо разделять
   заказ или квота»): новая отдельная квота без отправки и срока цен, как у
   ревизии; ревизии остаются своим путём. Заказ и квота из архива — та же
   копия вместо прежнего Repeat («Замени», «Тоже пусть будет копия»). Кнопка
   и пункт меню — одно слово Copy («Может просто одно слово copy»). */
let soCopyOf=null;
function salesCopyOrderClick(id,ev){if(ev&&ev.detail>1&&Date.now()-salesSavedAt<800)return;salesCopyOrder(id);}
function salesCopyOrder(id){
 const o=salesRecord(id);if(!o)return;
 /* Из архива: копия до того, как его записи уйдут из DB (salesDraftDrop
    убрал бы копии фигур как ничьи). */
 if(typeof archiveViewing==='function'&&archiveViewing(o)){const d=salesCopyOrderDraft(o);archiveVisitEnd();salesCopyOrderShow(d,o);return;}
 salesLeaveDraft(()=>{const src=salesRecord(id);if(!src){render();return;}salesCopyOrderShow(salesCopyOrderDraft(src),src);});
}
function salesCopyOrderDraft(src){
 const copy=salesCopySalesRecord(src,{businessNumber:'',status:salesIsQuote(src)?'open':'new',statusDates:{},batchNo:'',batchHistory:[],unbatchHistory:[],productionUnbatchVerify:false,fulfilledVia:'',fromQuoteId:'',wonOrderId:'',quoteGroupId:'',quoteRev:0,sentAt:'',validUntil:'',
  onHold:false,holdReason:'',holdAt:'',remakeNcrId:'',noCharge:false,cancellations:[],adjustments:[],emails:[],createdAt:'',updatedAt:''});
 delete copy.isDraft;
 /* Срок копии — от дня создания по её Priority (владелец 18.11.2026: «копия
    получает дату от дня создания»), а не прошедший срок исходного. */
 if(!salesIsQuote(src))copy.dueDate=salesDueDate(copy.priority);
 copy.lines.forEach(l=>{Object.assign(l,{batchManaged:false,onHold:false,holdReason:'',holdAt:'',cutStartedAt:'',batchNo:''});});
 return normalizeSalesOrder(copy);
}
function salesCopyOrderShow(draft,src){
 salesOrderNew(salesIsQuote(src)?'quote':'order');soDraft=draft;soCopyOf={id:src.id,number:src.businessNumber||''};salesEnsureAllLineShapes();
 soMakeupId=(soDraft.makeups[0]||{}).id||null;soGlassOpen=soDraft.lines.length>0;render();
}
/* Открыта копия, ещё не записанная: полоса под шапкой. */
function salesCopyStrip(o){
 if(!soCopyOf||soEdit!=='new'||o!==soDraft)return '';
 return `<div class="sales-copy-strip" data-copy-strip><span>Copy of <b>${esc(soCopyOf.number)}</b></span><span class="mut">Not saved yet</span></div>`;
}
/* Боковое меню: уход из заказа (и из редактора формы его строки) — тот же
   вопрос. nav.js про заказы не знает — только спрашивает стражей. */
(window.NAV_GUARDS=window.NAV_GUARDS||[]).push(function(k,go){
 /* Save в фоне (erp/sales/save-job): другие экраны работают, заказ ждёт
    записи открытым; Sign out — после записи, иначе правку записали бы на
    следующего вошедшего. */
 if(typeof salesSaveJob!=='undefined'&&salesSaveJob){if(k!=='signout')return false;salesSaveQueue(go,'Sign out after saving.');return true;}
 if(!soDraft)return false;
 const inOrder=tab==='sales'||(tab==='configurators'&&!!salesBridge);
 if(!inOrder)return false;
 salesLeaveDraft(go);return true;
});
(window.APP_OVERLAYS=window.APP_OVERLAYS||[]).push(function(){return salesDialogHTML();});
/* Merge only fields unchanged in the office draft. A conflicting commercial
   edit is explicit; production facts from another tab are retained. */
function salesRebaseDraft(current){
 if(!soSavedBaseline||soEdit==='new')return true;
 if(!current)return 'This order was removed elsewhere. Your draft is still available; reopen the order list.';
 const shapes=(soDraft.lines||[]).map((l,i)=>[l.shapeRef&&l.shapeRef.id].concat(Object.values(l.liteShapes||{}).map(r=>r&&r.id)).some(id=>soShapeConflicts.has(id))?i+1:0).filter(Boolean);
 if(shapes.length)return 'The shape of line '+shapes.join(', ')+' changed elsewhere. Reopen the order before updating; your draft is still available.';
 const base=JSON.parse(soSavedBaseline),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),conflicts=[];
 /* Поле, которое на другом компьютере убрали совсем (последняя скидка, минимум площади), в current отсутствует: по одним его
    ключам удаление не видно, и старое возвращалось (аудит 22.12.2026, №7). */
 new Set(Object.keys(current).concat(Object.keys(base))).forEach(k=>{
  if(same(current[k],base[k]))return;
  if(!same(soDraft[k],base[k])&&!same(soDraft[k],current[k]))conflicts.push(k);
  else soDraft[k]=current[k]===undefined?undefined:JSON.parse(JSON.stringify(current[k]));
 });
 if(conflicts.length)return 'The order changed elsewhere: '+conflicts.join(', ')+'. Reopen it before updating; your draft is still available.';
 soSavedBaseline=JSON.stringify(current);return true;
}
/* Область записи Save (storageCommand): заказ, его условия оплаты, стёкла и
   батчи (меньше Qty — стекло снимается с батча). Новые записи журнала
   Finance: смена клиента меняет условия оплаты и пишет об этом в журнал —
   без него запись ждала сверки в простое, и F5 в эти 30 с её терял (аудит
   29.10.2026, А4). */
function salesOrderScope(id){
 const own=id&&id!=='new'?[id]:[];
 return {salesOrder:own,financeTerms:own,financeEvent:[],receipt:own.length?finOrderReceiptIds(id):[],glassPiece:true,glassPieceSeq:true,glassUnitId:true,glassUnitIdSeq:true,glassBatch:own.length?glassBatchEntries(id).map(x=>x.batch.number):[]};
}
/* opts.bg — кнопка: большой заказ сохраняется в фоне (erp/sales/save-job);
   opts.noRender — экран нарисует он сам, opts.failed — ему текст отказа:
   заказа на экране может и не быть. */
function salesOrderSave(opts){
 /* Пишет другая вкладка: первый Update забирал запись и ничего не сохранял,
    а «repeat the action» стирала перерисовка (аудит 24.11.2026, О5) —
    Update повторяется сам, когда запись перешла сюда. */
 if(opts&&opts.bg&&!opts.taken&&typeof storageWriter!=='undefined'&&!storageWriter&&!storageStale&&!storageRecovery&&navigator.locks){storageWhenWriter(()=>salesOrderSave(Object.assign({},opts,{taken:true})));return;}
 if(opts&&opts.bg)return salesOrderSaveBg();
 const editor={draft:soDraft?JSON.parse(JSON.stringify(soDraft)):null,edit:soEdit,quote:soQuoteCopyOf,shapes:soShapeSnapshot,baseline:soSavedBaseline};
 const out=storageCommand(()=>{
  const rebased=salesRebaseDraft(DB.salesOrder.find(x=>x.id===soEdit));if(rebased!==true)throw new Error(rebased);
  const result=salesOrderSaveCommand(opts);if(result!==true){const e=salesOrderErrorBox();throw new Error(e.style.display!=='none'&&e.textContent||'The order was not saved.');}return true;
 },salesOrderScope(soEdit));
 if(!out.ok){soDraft=editor.draft;soEdit=editor.edit;soQuoteCopyOf=editor.quote;soShapeSnapshot=editor.shapes;soSavedBaseline=editor.baseline;render();salesOrderFailShow(out.error);if(opts&&opts.failed)opts.failed(out.error);return false;}
 soSavedBaseline=JSON.stringify(DB.salesOrder.find(x=>x.id===soEdit));salesSavedAt=Date.now();if(!(opts&&opts.noRender))render();return true;
}
/* Второй клик двойного Save попадал в Copy, вставшую рядом после записи
   (аудит 24.11.2026, О2): второй клик двойного сразу после Save кнопку
   Copy не нажимает (salesCopyOrderClick). */
let salesSavedAt=0;
/* Строка ошибки заказа. Save в фоне идёт и без заказа на экране — тогда
   ошибка пишется в строку вне экрана. */
let salesOrderErrorSpare=null;
/* Причина отказа стоит под итогами — на ноутбуке ниже экрана, и Save будто молчал (аудит 13.12.2026): показать её. */
function salesOrderFailShow(text){const e=document.getElementById('e_sales_order');if(!e)return;fail(e,text);e.scrollIntoView({block:'center'});}
function salesOrderErrorBox(){return document.getElementById('e_sales_order')||salesOrderErrorSpare||(salesOrderErrorSpare=document.createElement('div'));}
/* Save в фоне (erp/sales/save-job): opts.dry — только проверки и вопросы,
   без записи; opts.checked — вопросы уже заданы; opts.pre — цены и
   количества строк, посчитанные заранее. Они берутся, только если база и
   заказ с тех пор не менялись, иначе — всё заново, как у обычного Save. */
const SALES_QTY_ASK=2000,SALES_QTY_MAX=10000,SALES_DIM_MAX=999;
/* Другой живой заказ этого клиента с тем же PO (po — PO, который заказ получит). */
function salesPoKey(o,po){return o.customerId+'|'+salesString(po!=null?po:o.customerPo).toLowerCase();}
function salesPoTwin(o,po){const key=salesPoKey(o,po);return (DB.salesOrder||[]).find(x=>x.id!==o.id&&!salesIsQuote(x)&&x.status!=='cancelled'&&salesPoKey(x)===key)||null;}
function salesOrderSaveCommand(opts){
 opts=opts||{};
 const e=salesOrderErrorBox();e.style.display='none';
 if(soQuoteCopyOf&&!salesDraftHasWork()){render();return true;}
 const pre=opts.pre&&opts.pre.rev===storageBaseRev&&opts.pre.json===JSON.stringify(soDraft)?opts.pre:null;
 const ask=opts.checked?()=>true:t=>confirm(t);
 let shrinks=pre?pre.shrinks:null,previousOrder=DB.salesOrder.find(o=>o.id===soDraft.id);
 if(!pre){
 /* Опечатка в количестве: не запрет, а вопрос (проверка 02.11.2026: 50 000
    в строке записывались молча, с номерами на каждое стекло). */
 /* Жёсткие пределы строки (владелец 24.11.2026: «больше 500 не разу не
    видел», «не думаю что цифры нужны больше 999 если в инчах»): 99 999 999
    после «Is this right?» вешали вкладку, 999 999″ давали $165 млрд (О8, О9). */
 const tooMany=(soDraft.lines||[]).findIndex(l=>l.qty>SALES_QTY_MAX);
 if(tooMany>=0)return fail(e,'Line '+(tooMany+1)+': up to '+SALES_QTY_MAX.toLocaleString('en-US')+' units.');
 const tooBig=(soDraft.lines||[]).findIndex(l=>l.width16>SALES_DIM_MAX*16||l.height16>SALES_DIM_MAX*16);
 if(tooBig>=0)return fail(e,'Line '+(tooBig+1)+': width and height up to '+SALES_DIM_MAX+'″.');
 const typo=(soDraft.lines||[]).findIndex(l=>l.qty>SALES_QTY_ASK);
 if(typo>=0&&!ask('Line '+(typo+1)+': '+soDraft.lines[typo].qty.toLocaleString('en-US')+' units. Is this right?')){render();return false;}
 salesSnapshotAllChargePricing();
 soDraft=normalizeSalesOrder(soDraft);if(!soDraft.customerId)return fail(e,'Select a Customer');
 /* Человек с Sales вошёл на компьютере станции: цены ещё едут с сервера, с нулями заказ не пишется — и новый тоже. */
 if(salesPricesHidden(soDraft)||cloudPricesLate())return fail(e,SALES_PRICES_LATE);
 const customer=salesFindCustomer(soDraft.customerId);if(!customer)return fail(e,'Customer not found');
 /* «PO required»: PO приходит вместе с заказом, без него заказ не пишется
    (владелец, 8.10.2026: «без PO ничего не сохранять… PO сразу же с заказом»). */
 /* Контакт — только лицо этого клиента: удалённое или чужое — основное. */
 if(!customer.contacts.some(x=>x.id===soDraft.customerContactId))soDraft.customerContactId=customerPrimaryContact(customer).id||'';
 /* 29.10.2026 — у всех клиентов: «PO для всех обязательно». */
 if(!salesIsQuote(soDraft)&&!String(soDraft.customerPo||'').trim())return fail(e,'Enter the Customer PO.');
 /* Тот же PO у того же клиента — чаще всего дубль (аудит 24.11.2026, О2):
    вопрос, а не запрет — бывает и PO на несколько заказов. У сохранённого
    заказа — только когда PO или клиента поменяли (25.12.2026). */
 const fresh=!previousOrder||salesIsDraft(previousOrder);
 if(!salesIsQuote(soDraft)&&(fresh||salesPoKey(previousOrder)!==salesPoKey(soDraft))){const same=salesPoTwin(soDraft);
  if(same&&!ask('PO '+String(soDraft.customerPo).trim()+' is already on order '+same.businessNumber+' of this customer.\n\n'+(fresh?'Save another order with it?':'Save this order with it?'))){render();return false;}}
 /* Без Due date заказ не пишется (владелец 17.11.2026); Priority ставит её сам.
    Кроме переделки NCR: она — свой заказ без срока и в On time % не входит (правило Late, 16.11.2026). */
 if(!salesIsQuote(soDraft)&&!soDraft.remakeNcrId&&!String(soDraft.dueDate||'').trim())return fail(e,'Enter the Due Date.');
 /* Срок в прошлом — чаще всего опечатка (02.11 вместо 02.01): вопрос, а не запрет, и только когда срок новый (25.12.2026). */
 if(!salesIsQuote(soDraft)&&soDraft.dueDate&&soDraft.dueDate<finToday()&&(fresh||previousOrder.dueDate!==soDraft.dueDate)&&!ask('Due date '+docDate(soDraft.dueDate)+' is in the past.\n\nSave this order anyway?')){render();return false;}
 previousOrder=DB.salesOrder.find(o=>o.id===soDraft.id);
 const shippingError=shippingSaveGuard(soDraft,previousOrder);if(shippingError)return fail(e,shippingError);
 if(previousOrder&&previousOrder.customerId!==soDraft.customerId&&finOrderReceiptIds(soDraft.id).length)return fail(e,'This order has payment records. Its customer cannot change.');
 /* Другая валюта — оплаты в прежней уходят на счёт клиента (C2). */
 const curMoved=typeof finCurrencyMoved==='function'?finCurrencyMoved(soDraft).filter(r=>!r.voided):[];
 if(curMoved.length&&!ask('Order currency is now '+soDraft.currency+'. Payments '+curMoved.map(r=>r.number).join(', ')+' ('+curMoved.map(r=>'$'+r.allocations.find(a=>a.orderId===soDraft.id).amount.toFixed(2)+' '+finCurrency(r)).join(', ')+') go back to the customer account.\n\nSave the order?')){render();return false;}
 /* Строки из батча: стекло уже на резке (владелец, 15 сентября 2026). Новый
    размер — новая строка или новый заказ, а не правка строки. */
 if(!opts.unlock){const broken=salesLockViolations(soDraft,soEdit!=='new'?DB.salesOrder.find(x=>x.id===soEdit):null);if(broken.length)return fail(e,'Batched lines cannot change: '+broken.join('; ')+'. Add a new line or open a new order.');
  const started=salesStartedViolations(soDraft,soEdit!=='new'?DB.salesOrder.find(x=>x.id===soEdit):null);if(started.length)return fail(e,'Glass already in production: '+started.join('; ')+'. Add a new line or open a new order.');}
 /* Меньше юнитов у строки в батче (salesLineShrinkable): лишнее стекло уходит
    из батча до записи. Резчик мог порезать без скана — спросить. */
 const was=opts.pre&&opts.pre.shrinks;shrinks=opts.unlock||soEdit==='new'?[]:salesBatchShrinks(soDraft,previousOrder);
 const shrinkText=shrinks.map(x=>x.text).join('\n');
 /* Пока Save шёл в фоне, стекло заказа сняли с батча или поставили в батч —
    вопрос «не порезано?» был о другом: Save заново. */
 if(opts.checked&&was&&shrinkText!==was.map(x=>x.text).join('\n'))return fail(e,'The batch changed while saving. Save again.');
 if(shrinks.length&&!ask(shrinkText+'\n\nThis glass is not cut yet?'))return;
 /* Заказ одного склада: пустая стартовая строка стекла не мешает сохранить. */
 if((soDraft.extraItems||[]).length)soDraft.lines=soDraft.lines.filter(l=>!salesOrderLineIsBlank(l));
 /* Строка без размера уезжала в Draft молча и всплывала уже в цеху.
    Размер обязателен всегда — и когда введён руками, и когда пришёл из Shape. */
 const noDim=soDraft.lines.map((l,i)=>(!l.width16||!l.height16)?i+1:0).filter(Boolean);
 if(noDim.length)return fail(e,noDim.length===1
   ?'Line '+noDim[0]+' has no width or height. Enter the size or remove the line.'
   :'Lines without width or height: '+noDim.join(', ')+'. Enter the sizes or remove these lines.');
 const temperWarnings=salesTemperCompatibilityWarnings(soDraft);
 if(temperWarnings.length&&!ask('Glass / heat-treatment warning:\n\n- '+temperWarnings.join('\n- ')+'\n\nSave this order anyway?'))return;
 const cleanWarnings=salesCleanCutWarnings(soDraft);
 if(cleanWarnings.length&&!ask('Edgework warning:\n\n- '+cleanWarnings.join('\n- ')+'\n\nSave this order anyway?'))return;
 /* Митра вне пределов карточки работы Mitering — спросить, сохранить можно. */
 const miterWarnings=salesMiterWarnings(soDraft);
 if(miterWarnings.length&&!ask('Miter angle warning:\n\n- '+miterWarnings.join('\n- ')+'\n\nSave this order anyway?'))return;
 const liteSize=salesLiteSizeWarnings(soDraft);
 if(liteSize.length&&!ask('Line size warning:\n\n- '+liteSize.join('\n- ')+'\n\nSave this order anyway?'))return;
 /* Выемка видна на чертеже, а работы за неё нет: стол её не режет, и цеху о ней не сказано. Спросить, сохранить можно. */
 const foundLeft=salesFoundWarnings(soDraft);
 if(foundLeft.length&&!ask('Found in the drawing, not in Services:\n\n- '+foundLeft.join('\n- ')+'\n\nAdd them in Shape → Fabrication. Save this order anyway?'))return;
 const muntinWarnings=salesMuntinWarnings(soDraft);
 if(muntinWarnings.length&&!ask('Muntin warning:\n\n- '+muntinWarnings.join('\n- ')+'\n\nSave this order anyway?'))return;
 /* Габарит станции — тот же приём, что у закалки: предупредить и дать сохранить.
    Решение владельца 13 сентября 2026: запрет на засеянных 144 × 100″ стоял бы
    на пути законных заказов. */
 const sizeWarnings=typeof salesStationSizeWarnings==='function'?salesStationSizeWarnings(soDraft):[];
 if(sizeWarnings.length&&!ask('Station size warning:\n\n- '+sizeWarnings.join('\n- ')+'\n\nSave this order anyway?'))return;
 /* Операция без станции (этап 4, часть 3): станцию даёт только карточка работы. */
 const noStation=salesRouteUnassignedWarnings(soDraft);
 if(noStation.length&&!ask('Route warning:\n\n- '+noStation.join('\n- ')+'\n\nSet the station in Data → Works. Save this order anyway?'))return;
 /* Мин. и макс. размер из карточки айтема — так же: предупредить, решает менеджер. */
 const itemSize=salesItemSizeWarnings(soDraft);
 if(itemSize.length&&!ask('Item size warning:\n\n- '+itemSize.join('\n- ')+'\n\nSave this order anyway?'))return;
 }
 if(opts.dry)return {dry:true,shrinks};
 if(shrinks.length){
  const now=new Date().toISOString(),gone=new Set(shrinks.flatMap(x=>x.pieces));
  glassBatchCancelPieces([...gone],now,'Quantity changed');
  shrinks.forEach(x=>orderLogPush(previousOrder,x.to?'Quantity changed':'Line removed','line '+x.no+(x.to?' · '+x.from+' → '+x.to:'')+' · '+x.pieces.length+' glass out of '+(x.batches.join(', ')||'the batch')));
 }
 /* Правка отправленной ревизии квоты — следующая ревизия со своим номером. */
 const copyOf=salesQuoteCopySource();
 if(copyOf){const rev=salesQuoteNextRev(copyOf);soDraft.quoteGroupId=salesQuoteGroupId(copyOf);soDraft.quoteRev=rev;soDraft.businessNumber=salesQuoteBaseNumber(copyOf)+'-R'+rev;soDraft.status='open';soDraft.sentAt='';soDraft.statusDates={};if(soDraft.validUntil===copyOf.validUntil)soDraft.validUntil='';}
 if(!soDraft.businessNumber)soDraft.businessNumber=salesIsQuote(soDraft)?nextSalesQuoteNumber():nextSalesOrderNumber();
 /* Обычный Save делает черновик заказом — та же запись, тот же номер. */
 delete soDraft.isDraft;
 soDraft.updatedAt=new Date().toISOString();if(!soDraft.createdAt)soDraft.createdAt=soDraft.updatedAt;if(!soDraft.statusDates[soDraft.status])soDraft.statusDates[soDraft.status]=soDraft.updatedAt;
 /* Цены справочников — на день сохранения (salesBook): прежние в заказе
    остаются, новые позиции берут Master Data (владелец, 20.10.2026). */
 if(pre){salesSaveBookCheck(soDraft,pre);soDraft.priceBook=pre.book;if(pre.from)soDraft.priceFrom=pre.from;else delete soDraft.priceFrom;}
 else soDraft.priceBook=salesPriceBookOf(soDraft);
 if(soEdit==='new')DB.salesOrder.push(soDraft);else{const i=DB.salesOrder.findIndex(x=>x.id===soEdit);if(i>=0)DB.salesOrder[i]=soDraft;else DB.salesOrder.push(soDraft);}
 if(typeof finCaptureTerms==='function')finCaptureTerms(soDraft);
 if(typeof finReleaseCurrency==='function')finReleaseCurrency(soDraft);
 normalizeSalesOrderIn(soDraft.id);if(typeof glassPieceEnsure==='function'){glassPieceEnsure(DB.salesOrder.find(x=>x.id===soDraft.id));salesDropStaleHolds(DB.salesOrder.find(x=>x.id===soDraft.id));}shippingSyncOrder(DB.salesOrder.find(x=>x.id===soDraft.id));soQuoteCopyOf=null;salesPruneOrphanShapes(salesOwnShapeText([soDraft.id]));salesMeasureWrite(DB.salesOrder.find(x=>x.id===soDraft.id),pre&&pre.measures);soEdit=soDraft.id;soDraft=JSON.parse(JSON.stringify(DB.salesOrder.find(x=>x.id===soEdit)));salesShapeSnapshotTake(soDraft);if(!salesMakeupById(soDraft,soMakeupId))soMakeupId=soDraft.makeups[0].id;touch();return true;
}
/* Экран рисует salesOrderSave после записи: внутри команды указатели
   отрисовки выключены, и заказ на 500 строк искал фигуру каждой строки
   перебором всей базы (2/3 времени Save). */
/* Delete на любом этапе (владелец, 9 октября 2026): тронутый заказ сначала
   возвращает всё стекло (erp/shopfloor/production-unbatch), накладная только
   этого заказа удаляется, из общей уходит только он (erp/shipping/commands),
   оплаты — на депозит. Одно окно со всем, что произойдёт; одна запись в базу.
   Сумму видят только Sales и Finance — оптимизатору денег не показываем. */
function salesDeleteConfirmText(o){
 const paid=typeof finOrderPaid==='function'?finOrderPaid(o.id).paid:0;
 if(!salesDeleteTouched(o))return paid>0?'Delete this order? Its receipts of $'+paid.toFixed(2)+' go back to the customer deposit on account.':'Delete this order?';
 const batches=typeof productionUnbatchDeleteBatches==='function'?productionUnbatchDeleteBatches(o):[],ps=typeof shippingDropPlan==='function'?shippingDropPlan(o.id):{deleted:[],corrected:[]};
 const money=accessCan('sales')||accessCan('finance'),qb=typeof finExportRecord==='function'&&finExportRecord(o.id),numbers=list=>list.map(s=>s.number).join(', ');
 return ['Delete order '+o.businessNumber+'?',
  batches.length?'Glass leaves batch '+batches.join(', ')+'.':'',
  ps.deleted.length?numbers(ps.deleted)+(ps.deleted.length>1?' are':' is')+' deleted.':'',
  ps.corrected.length?numbers(ps.corrected)+' keep'+(ps.corrected.length>1?'':'s')+' the other orders.':'',
  paid>0?(money?'$'+paid.toFixed(2)+' goes':'Receipts go')+' back to the customer deposit.':'',
  qb&&qb.kind==='invoice'&&!qb.voided?'The invoice is in QuickBooks: the next file voids it.':''].filter(Boolean).join('\n');
}
function salesOrderDelete(id){
 const o=salesRecord(id);if(!o||salesDeleteBlocked(o))return false;
 if(salesIsQuote(o)){salesQuoteDeleteGroup(o);return;}
 if(!confirm(salesDeleteConfirmText(o)))return false;
 const out=storageCommand(()=>{
  const x=salesRecord(id);if(!x||salesDeleteBlocked(x))return false;
  if(salesDeleteTouched(x)){
   if(typeof productionUnbatchForDelete==='function')productionUnbatchForDelete(x);
   if(typeof shippingDropOrder==='function')shippingDropOrder(id);
  }
  if(typeof finDropOrder==='function')finDropOrder(id);
  DB.salesOrder.splice(DB.salesOrder.indexOf(x),1);salesPruneOrphanShapes(salesOwnShapeText([id]));if(typeof glassPieceDropOrder==='function')glassPieceDropOrder(id);return true;
 });
 /* Открытый черновик удалённого заказа (Delete из Optimization) закрывается:
    его Save вернул бы заказ в базу. */
 if(out.ok&&out.value&&soDraft&&soDraft.id===id)salesDraftDrop();
 if(!out.ok)alert(out.error);render();return out.ok&&out.value;
}

function salesCurrentMakeup(){if(!soDraft)return null;let m=salesMakeupById(soDraft,soMakeupId);if(!m)m=soDraft.makeups[0]||null;if(m)soMakeupId=m.id;return m;}
/* На телефоне нажатие на открытый макет сворачивает его редактор, на другой — открывает. */
function salesSelectMakeup(id){if(salesMakeupById(soDraft,id)){soMakeupOpen=soMakeupOpen===soDraft&&soMakeupId===id&&typeof mobilePhone==='function'&&mobilePhone()?null:soDraft;soMakeupId=id;soOpenSectionKey='lite-0';render();}}
function salesAddMakeup(){const now=new Date().toISOString(),m=normalizeOrderMakeup({code:nextMakeupCode(soDraft),unitType:'double',createdAt:now,updatedAt:now},soDraft.makeups.length);soDraft.makeups.push(m);soMakeupId=m.id;soMakeupOpen=soDraft;soOpenSectionKey='lite-0';render();}
function salesDuplicateMakeup(id){const src=salesMakeupById(soDraft,id);if(!src)return;const copy=JSON.parse(JSON.stringify(src));copy.id=salesUid('MU');copy.code=nextMakeupCode(soDraft);copy.createdAt=copy.updatedAt=new Date().toISOString();copy.panes.forEach((p,i)=>p.id=salesUid('LITE'));copy.cavities.forEach(c=>c.id=salesUid('CAV'));soDraft.makeups.push(copy);soMakeupId=copy.id;soOpenSectionKey='lite-0';render();}
function salesDeleteMakeup(id){const m=salesMakeupById(soDraft,id);if(!m)return;if(soDraft.makeups.length<=1)return alert('A Sales Order must keep at least one Makeup.');const used=soDraft.lines.filter(l=>l.makeupId===id).length;if(used)return alert('Makeup '+m.code+' is used by '+used+' line(s). Reassign those lines first.');if(!confirm('Delete Makeup '+m.code+'?'))return;soDraft.makeups=soDraft.makeups.filter(x=>x.id!==id);if(soMakeupId===id)soMakeupId=soDraft.makeups[0].id;soOpenSectionKey='lite-0';render();}
function salesSetUnitType(v){const m=salesCurrentMakeup();if(!m||!SALES_UNIT_TYPES.includes(v))return;const count=salesPaneCount(v);m.unitType=v;while(m.panes.length<count)m.panes.push(salesDefaultPane(m.panes.length));m.panes=m.panes.slice(0,count).map(normalizeSalesPane);while(m.cavities.length<count-1)m.cavities.push(salesDefaultCavity(m.cavities.length));m.cavities=m.cavities.slice(0,Math.max(0,count-1)).map(normalizeSalesCavity);m.updatedAt=new Date().toISOString();soOpenSectionKey='lite-0';
 /* Обрезка лайтов могла унести последнюю склейку — см. salesSetPaneCategory. */
 if(typeof salesSyncLamiOpsForMakeup==='function')salesSyncLamiOpsForMakeup(m.id);
 render();}
function salesSetPaneCategory(i,v){const m=salesCurrentMakeup();if(!m||!m.panes[i]||!SALES_LITE_CATEGORIES.includes(v))return;const p=m.panes[i];p.category=v;if(v==='spandrel'){p.visionType='uncoated';p.coatingSurface=null;salesPaneEnsureProduct(p);}
 /* Ушла склейка — уходит и полировка склейки: иначе строка застревает в
    «Lami op on plain lite» без очевидного выхода. */
 if(typeof salesSyncLamiOpsForMakeup==='function')salesSyncLamiOpsForMakeup(m.id);
 render();}
function salesProductFamilyForPane(p){return p.visionType==='frit'?'uncoated':p.visionType;}
/* group — раздел Uncoated / Tinted / Patterned (по Substrate). Не задан — раздел выбранного
   стекла; в нём пусто (другая толщина) — весь Uncoated, чтобы список не опустел. */
function salesGlassCandidates(p,group){const fam=salesProductFamilyForPane(p);let rows=activeGlassProducts().filter(g=>(!p.manufacturer||g.manufacturer===p.manufacturer)&&(!p.thicknessMm||g.thicknessMm===+p.thicknessMm)&&(!fam||g.coatingFamily===fam));
 if(p.visionType==='uncoated'&&p.category!=='spandrel'){const want=group||salesGlassGroup(glassProductById(p.glassProductId)),sub=rows.filter(g=>salesGlassGroup(g)===want);if(sub.length||group)rows=sub;}
 return fam==='lowe'||fam==='reflective'?salesSortCoatedGlass(rows):salesSortGlass(rows,false);}
/* Сторона стекла без покрытия (Coated side в карточке): выбранная остаётся, пока она одна из
   граней лайта; иначе — Allowed surfaces карточки, а без них грань по IGDB, как в WINDOW
   без переворота: front — первая грань лайта, back — вторая. Low-E и Reflective — как было. */
function salesPaneSideDefault(p,i){
 if(!p||p.visionType==='lowe'||p.visionType==='reflective')return;
 if(!salesPaneHasSide(p)){if(p.visionType==='uncoated')p.coatingSurface=null;return;}
 const nums=salesPaneSurfaces(i),g=glassProductById(p.glassProductId);if(nums.indexOf(+p.coatingSurface)>=0)return;
 p.coatingSurface=g.allowedSurfaces.length?salesAllowedCoatingSurfaces(p,i)[0]:nums[glassCoatedSide(g)-1];
}
function salesPaneEnsureProduct(p){const rows=salesGlassCandidates(p);if(!rows.some(x=>x.id===p.glassProductId)){p.glassProductId=(rows[0]||{}).id||'';salesApplyRecommendedHeat(p,glassProductById(p.glassProductId));}}
function salesPaneSetManufacturer(i,v){const p=salesCurrentMakeup().panes[i];p.manufacturer=v;salesPaneEnsureProduct(p);salesPaneSideDefault(p,i);render();}
function salesPaneSetThickness(i,v){const p=salesCurrentMakeup().panes[i];p.thicknessMm=+v||6;salesPaneEnsureProduct(p);salesPaneSideDefault(p,i);render();}
/* Tinted и Patterned — то же 'uncoated' со своим разделом стёкол. */
function salesPaneSetVisionType(i,v){const p=salesCurrentMakeup().panes[i],group=SALES_UNCOATED_GROUPS.includes(v)?v:v==='uncoated'?'uncoated':'';if(!group&&!SALES_VISION_TYPES.includes(v))return;p.visionType=group?'uncoated':v;p.coatingSurface=null;if(v==='frit')p.frit.surface=null;
 if(group){const rows=salesGlassCandidates(p,group);if(!rows.some(x=>x.id===p.glassProductId)){p.glassProductId=(rows[0]||{}).id||'';salesApplyRecommendedHeat(p,glassProductById(p.glassProductId));}}else salesPaneEnsureProduct(p);
 salesPaneSideDefault(p,i);render();}
/* Поверхности, на которых это покрытие вообще законно. `allowed_surfaces`
   каталога — номера в пакете (2,3 у напылённых), а Lite держит свою пару
   (#1 #2 снаружи, #3 #4 внутри); пересечение и есть ответ. Пустое пересечение
   означает, что каталог и конструкция не сходятся — тогда показываем всё и не
   мешаем человеку работать. */
function salesAllowedCoatingSurfaces(p,index){
 const nums=salesPaneSurfaces(index),g=glassProductById(p.glassProductId);
 if(!g||!g.allowedSurfaces.length)return nums;
 const ok=nums.filter(n=>g.allowedSurfaces.indexOf(n)>=0);
 return ok.length?ok:nums;
}
/* Смена продукта подставляет ЗАКОННУЮ поверхность по умолчанию: у напыления
   это #2 снаружи. Выбор при этом не запирается — вторая кнопка остаётся
   нажимаемой, просто помечена как не по каталогу. */
function salesPaneSetProduct(i,v){
 const p=salesCurrentMakeup().panes[i],g=glassProductById(v);
 const changed=p.glassProductId!==v;
 p.glassProductId=v;
 if(g){p.manufacturer=g.manufacturer;p.thicknessMm=g.thicknessMm;}
 if(changed)salesApplyRecommendedHeat(p,g);
 if(g&&(p.visionType==='lowe'||p.visionType==='reflective')){
  const ok=salesAllowedCoatingSurfaces(p,i);
  if(ok.indexOf(+p.coatingSurface)<0)p.coatingSurface=ok[0]||null;
 }else salesPaneSideDefault(p,i);
 render();
}
/* Первый шаг выбора: ПОКРЫТИЕ. Второй — на каком стекле оно лежит. Пока шаг
   был один, Vitro 6 мм Low-E выкатывал 92 строки одним списком. */
function salesPaneSetCoating(i,coating){
 const p=salesCurrentMakeup().panes[i],rows=salesGlassVariants(p,coating);
 if(!rows.length)return render();
 /* уже выбранное стекло того же покрытия не сбрасываем */
 if(rows.some(g=>g.id===p.glassProductId))return render();
 /* Базовое стекло переносим: сменить покрытие — значит сменить покрытие, а не
    вернуться к первой подложке в списке. Solarban 60 on Azuria → Solarban 90
    on Azuria, и человек не выбирает подложку заново на каждом шаге. */
 const base=glassBaseName(glassProductById(p.glassProductId));
 const same=base?rows.filter(g=>glassBaseName(g)===base)[0]:null;
 salesPaneSetProduct(i,(same||rows[0]).id);
}
function salesSetHeatChoice(p,v){if(!p)return;p.heatSoak=v==='HT-FT-HST';p.heatTreatmentId=p.heatSoak?'HT-FT':v;}
function salesPaneSetHeat(i,v){salesSetHeatChoice(salesCurrentMakeup().panes[i],v);render();}
function salesPaneSetCoatingSurface(i,v){const p=salesCurrentMakeup().panes[i];p.coatingSurface=normalizeSurface(v,salesPaneSurfaces(i));render();}
function salesPaneSetFrit(i,k,v){const p=salesCurrentMakeup().panes[i];if(k==='surface')p.frit.surface=normalizeSurface(v,salesPaneSurfaces(i));else p.frit[k]=v;render();}
/* Диаметр точки и отступы — числа, а не свободный текст: мусор ловим прямо на
   поле, как на размерах строки заказа. Ноль в отступе законен и обязан
   сохраниться, поэтому у него отдельный парсер (см. salesMarginTo16). */
function salesFritDotChange(i,el){
 const p=salesCurrentMakeup().panes[i],n=+String(el.value).trim();
 if(!Number.isFinite(n)||n<=0){el.classList.add('bad');return;}
 p.frit.dotMm=n;el.value=String(n);el.classList.remove('bad');
}
function salesFritMarginChange(i,key,el){
 const p=salesCurrentMakeup().panes[i],n=salesMarginTo16(el.value);
 if(n==null){el.classList.add('bad');return;}
 p.frit[key]=n;el.value=salesMarginFrom16(n);el.classList.remove('bad');
}
function salesPaneSetSpandrel(i,k,v){const p=salesCurrentMakeup().panes[i];if(k==='surface')p.spandrel.surface=normalizeSurface(v,salesPaneSurfaces(i));else p.spandrel[k]=v;render();}
function salesPaneLamPly(i,side){const p=salesCurrentMakeup().panes[i];return p&&p.laminated&&salesLamSides(p).includes(side)?p.laminated[side]:null;}
/* Среднее стекло — копия наружного (то же стекло и закалка), покрытие к плёнке,
   без фрита и ручной цены; плёнка за ним — как первая плёнка склейки. Новое
   встаёт перед inner: 1a · 1b · 1c (· 1d). */
function salesPaneAddLamPly(i){
 const p=salesCurrentMakeup().panes[i],L=p&&p.laminated;if(!L||salesLamSides(p).length>=SALES_LAM_MAX_PLIES)return;
 const k=SALES_LAM_MIDDLE.find(x=>!L[x]);if(!k)return;
 const ply=JSON.parse(JSON.stringify(L.outer));ply.priceOverride=null;ply.coatingPosition='in_film';ply.frit=Object.assign(salesDefaultLaminatedFrit(),{enabled:false});
 L[k]=ply;L[k+'Films']=[normalizeSalesInterlayer(Object.assign({},(L.interlayers||[])[0]||{},{priceOverride:null}),INTERLAYER_DEFAULT_ID)];
 render();
}
/* Убрать среднее: следующее за ним среднее занимает его место вместе со своей плёнкой. */
function salesPaneRemoveLamPly(i,side){
 const p=salesCurrentMakeup().panes[i],L=p&&p.laminated,at=SALES_LAM_MIDDLE.indexOf(side);if(!L||at<0||!L[side])return;
 for(let j=at;j<SALES_LAM_MIDDLE.length;j++){const k=SALES_LAM_MIDDLE[j],n=SALES_LAM_MIDDLE[j+1];
  if(n&&L[n]){L[k]=L[n];L[k+'Films']=L[n+'Films'];}else{delete L[k];delete L[k+'Films'];break;}}
 render();
}
/* Плёнка по номеру: число — первый промежуток (после outer), «G.S» — промежуток G, плёнка S. */
function salesLamFilmSlot(slot){const t=String(slot),k=t.indexOf('.');return k<0?{gap:0,slot:+t}:{gap:+t.slice(0,k),slot:+t.slice(k+1)};}
function salesLamFilmRows(p,gap){const L=p&&p.laminated;return L?L[salesLamGapKey(+gap||0)]||null:null;}
function salesLamFilmAt(i,slot){const p=salesCurrentMakeup().panes[i],r=salesLamFilmSlot(slot),rows=salesLamFilmRows(p,r.gap);return rows?rows[r.slot]||null:null;}
function salesPaneEnsureLamPly(ply){const rows=salesLaminatedPlyCandidates(ply);if(!rows.some(g=>g.id===ply.glassProductId)){ply.glassProductId=(rows[0]||{}).id||'';salesApplyRecommendedHeat(ply,glassProductById(ply.glassProductId));}}
function salesPaneSetLamPly(i,side,key,v){
 const ply=salesPaneLamPly(i,side);if(!ply)return;
 if(key==='visionType'&&!SALES_LAMINATED_GLASS_TYPES.includes(v))return;
 if(key==='thicknessMm')ply.thicknessMm=+v||6;else ply[key]=v;
 if(key==='manufacturer'){const th=salesThicknessesFor(ply);if(th.length&&th.indexOf(+ply.thicknessMm)<0)ply.thicknessMm=th[0];}
 salesPaneEnsureLamPly(ply);render();
}
/* Laminated повторяет привычный выбор TYPE. Frit остаётся свойством одной
   конкретной ply, но выбирается там же, где Low-E / Reflective / Uncoated. */
function salesPaneSetLamPlyType(i,side,v){
 const ply=salesPaneLamPly(i,side),f=salesPaneEnsureLamFrit(ply);if(!ply||!f)return;
 if(v==='frit'){ply.visionType='uncoated';f.enabled=true;f.position=SALES_LAMINATED_FRIT_POSITIONS.includes(f.position)?f.position:'outside';}
 else{if(!SALES_LAMINATED_GLASS_TYPES.includes(v))return;ply.visionType=v;f.enabled=false;}
 salesPaneEnsureLamPly(ply);render();
}
function salesPaneSetLamPlyCoating(i,side,coating){
 const ply=salesPaneLamPly(i,side),rows=ply?salesGlassVariants(ply,coating):[];if(!rows.length)return render();
 const base=glassBaseName(glassProductById(ply.glassProductId)),same=base?rows.find(g=>glassBaseName(g)===base):null;
 salesPaneSetLamPlyProduct(i,side,(same||rows[0]).id);
}
function salesPaneSetLamPlyCoatingPosition(i,side,v){const ply=salesPaneLamPly(i,side);if(!ply)return;ply.coatingPosition=SALES_LAMINATED_FRIT_POSITIONS.includes(v)?v:'outside';render();}
function salesPaneSetLamPlyProduct(i,side,v){const ply=salesPaneLamPly(i,side),g=glassProductById(v);if(!ply)return;const changed=ply.glassProductId!==v;ply.glassProductId=v;if(g){ply.manufacturer=g.manufacturer;ply.thicknessMm=g.thicknessMm;if(SALES_LAMINATED_GLASS_TYPES.includes(g.coatingFamily))ply.visionType=g.coatingFamily;}if(changed)salesApplyRecommendedHeat(ply,g);render();}
/* Пустое поле снимает ручную цену плиты и возвращает каталожную. */
function salesLamPlyOuterSetPrice(i,v){salesSetLamPlyPrice(i,"outer",v);}
function salesLamPlyInnerSetPrice(i,v){salesSetLamPlyPrice(i,"inner",v);}
function salesLamPlyM1SetPrice(i,v){salesSetLamPlyPrice(i,"m1",v);}
function salesLamPlyM2SetPrice(i,v){salesSetLamPlyPrice(i,"m2",v);}
function salesSetLamPlyPrice(i,side,v){
 const p=salesCurrentMakeup().panes[i],ply=p&&p.laminated&&p.laminated[side];
 if(!ply)return;
 ply.priceOverride=salesNonNegOrNull(v);
 render();
}
function salesPaneSetLamPlyHeat(i,side,v){const ply=salesPaneLamPly(i,side);salesSetHeatChoice(ply,v);render();}
function salesPaneEnsureLamFrit(ply){if(!ply)return null;if(!ply.frit)ply.frit=salesDefaultLaminatedFrit();return ply.frit;}
function salesPaneSetLamFrit(i,side,key,v){const f=salesPaneEnsureLamFrit(salesPaneLamPly(i,side));if(!f)return;if(key==='position'){if(!SALES_LAMINATED_FRIT_POSITIONS.includes(v))return;f.position=v;}else f[key]=v;render();}
function salesPaneSetLamFritText(i,side,key,v){const f=salesPaneEnsureLamFrit(salesPaneLamPly(i,side));if(f)f[key]=v;}
function salesLamFritDotChange(i,side,el){const f=salesPaneEnsureLamFrit(salesPaneLamPly(i,side)),n=+String(el.value).trim();if(!f||!Number.isFinite(n)||n<=0){el.classList.add('bad');return;}f.dotMm=n;el.value=String(n);el.classList.remove('bad');}
function salesLamFritMarginChange(i,side,key,el){const f=salesPaneEnsureLamFrit(salesPaneLamPly(i,side)),n=salesMarginTo16(el.value);if(!f||n==null){el.classList.add('bad');return;}f[key]=n;el.value=salesMarginFrom16(n);el.classList.remove('bad');}
/* Сменили семейство — берём первую плёнку внутри него: EVA Frosted White не
   существует в SGP, и держать «выбранным» несуществующее нельзя. */
function salesPaneSetLamInterlayerFamily(i,slot,family){
 const layer=salesLamFilmAt(i,slot);
 if(!layer)return;
 const first=activeSimple('interlayerProduct').filter(x=>interlayerFamilyOf(x.id)===family)[0];
 if(first)layer.productId=first.id;
 render();
}
function salesPaneSetLamInterlayerPrice(i,slot,v){
 const layer=salesLamFilmAt(i,slot);
 if(!layer)return;
 layer.priceOverride=salesNonNegOrNull(v);
 render();
}
function salesPaneSetLamInterlayer(i,slot,v){const layer=salesLamFilmAt(i,slot);if(!layer)return;layer.productId=v;salesInterlayerFit(layer);render();}
function salesPaneSetLamInterlayerLayers(i,slot,v){const layer=salesLamFilmAt(i,slot);if(!layer)return;layer.layers=salesInterlayerLayerCount(v);layer.thicknessMm=salesInterlayerThicknessForLayers(layer.layers,layer.productId);render();}
/* Другая плёнка: толщина остаётся, если она есть у новой; иначе — первая
   разрешённая толщина её карточки. */
function salesInterlayerFit(layer){
 const prod=mdById('interlayerProduct',layer.productId),list=prod&&prod.thicknessesMm||[],t=salesInterlayerThicknessForLayers(layer.layers,layer.productId);
 const mm=!list.length||list.includes(t)?t:list[0];
 layer.layers=salesInterlayerLayersFromThickness(mm,layer.productId);layer.thicknessMm=mm;
}
function salesPaneAddLamInterlayer(i,gap){const rows=salesLamFilmRows(salesCurrentMakeup().panes[i],gap);if(!rows||rows.length>=SALES_MAX_INTERLAYERS)return;rows.push(normalizeSalesInterlayer({},INTERLAYER_DEFAULT_ID));render();}
function salesPaneRemoveLamInterlayer(i,slot){const r=salesLamFilmSlot(slot),rows=salesLamFilmRows(salesCurrentMakeup().panes[i],r.gap);if(!rows||rows.length<=1)return;rows.splice(r.slot,1);render();}
function salesCavitySet(i,k,v){const c=salesCurrentMakeup().cavities[i];if(c)c[k]=v;render();}
/* Ставка Muntin: прайс клиента → своя цена профиля (Data → Muntin bars) → цена
   работы в Works, одна на все профили (владелец 12.12.2026: «одна на все, как
   сейчас, но возможность управления для каждого айтема отдельно»). Занижают её
   обычным переопределением строки или заказа, как у любой услуги. */
function salesMuntinCatalogRate(order,line,muntin){
 const rate=salesCatalogRate('muntinSection',salesPricingFor({ok:false,band:''},order));
 if(salesRateFrom&&salesRateFrom.list)return rate;
 const m=muntin||(line?salesLineMuntin(line):null),bar=m&&typeof muntinBarRow==='function'?muntinBarRow(m.productId):null;
 if(bar&&bar.salePrice!=null){salesRateFrom={svc:'muntinSection'};return bar.salePrice;}
 return rate;
}
/* Как считать Muntin — «Count by» работы в Works: деления, футы бара, бары, юнит. */
function salesMuntinCountBy(){const r=salesServiceRateRow('muntinSection');return r&&r.countBy&&SERVICE_MUNTIN_COUNT[r.countBy]?r.countBy:'sections';}
/* Сохранённая строка держит способ, которым посчитана, рядом со своей ставкой
   (chargePricing.by), до Update prices: в заказе дописали только заметку, а Save
   пересчитал Muntin по новому Count by (аудит 13.12.2026). Способ — только код:
   подпись строки читают люди, и переименовать её можно. */
function salesMuntinLineBy(line){
 const rec=line&&line.chargePricing&&line.chargePricing['MUNTIN:section'];
 return rec?rec.by||'sections':salesMuntinCountBy();
}
function salesMuntinByOf(line,key){return key==='MUNTIN:section'?{by:salesMuntinLineBy(line)}:{};}
function salesMuntinQtyOf(m,shape,by){
 if(!m||!m.enabled)return 0;
 const v=Math.max(0,+m.verticalBars||0),h=Math.max(0,+m.horizontalBars||0);if(!v&&!h)return 0;
 if(by==='bars')return v+h;
 if(by==='unit')return 1;
 if(by==='length'){const g=shape&&typeof shapeMuntinGeoFor==='function'?shapeMuntinGeoFor(shape):null,r=g&&g.result;return r&&r.valid?Math.round(r.totalLengthIn/12*100)/100:0;}
 return salesMuntinSectionsOf(m);
}
/* Раскладка строки — в её форме. Одиночное стекло баров не несёт: бар стоит
   между стёклами, поэтому у Single Lite раскладки не бывает. */
function salesLineMuntin(line){
 const shape=line&&salesShapeByRef(line.shapeRef);
 const m=shape&&shape.muntin;
 return m&&m.enabled?m:null;
}
function salesLineAllowsMuntin(line,order){
 order=salesOrderArg(order);
 const m=line&&order?salesMakeupById(order,line.makeupId):null;
 return !!(m&&(m.cavities||[]).length);
}
/* Width — первый фильтр. При смене размера сохраняем текущую spacer-систему,
   если она выпускается в этом размере; иначе берём первый доступный вариант. */
/* Пустое поле снимает ручную цену и возвращает каталожную: это законный
   ответ «беру как в прайсе», а не ошибка ввода. */
function salesPaneSetPrice(i,v){const p=salesCurrentMakeup().panes[i];if(!p)return;p.priceOverride=salesNonNegOrNull(v);touch();render();}
function salesCavitySetPrice(i,v){const c=salesCurrentMakeup().cavities[i];if(!c)return;c.priceOverride=salesNonNegOrNull(v);touch();render();}
function salesCavitySetWidth(i,size){
 const c=salesCurrentMakeup().cavities[i];if(!c)return;
 const current=salesCavitySpacer(c),rows=salesActiveSpacerVariants().filter(x=>x.size===size);
 const next=rows.find(x=>current&&x.system===current.system)||rows[0];
 if(next)c.spacerVariantId=next.id;render();
}

function salesOrderLineIsBlank(l){return !!l&&!l.width16&&!l.height16&&!salesString(l.mark)&&!salesString(l.notes)&&!(l.shapeRef&&l.shapeRef.id)&&!Object.keys(l.chargePricing||{}).length&&salesPositiveInt(l.qty,1)===1;}
function salesOrderAddLine(makeupId,focus){const m=salesMakeupById(soDraft,makeupId)||salesCurrentMakeup();if(!m)return;const prev=soDraft.lines[soDraft.lines.length-1];const line=normalizeSalesOrderLine({makeupId:m.id,qty:prev?prev.qty:1});soDraft.lines.push(line);if(!salesLineAppend(line))render();if(focus)setTimeout(salesFocusLastQty,0);}
function salesOrderAddTen(){for(let i=0;i<10;i++)soDraft.lines.push(normalizeSalesOrderLine({makeupId:(salesCurrentMakeup()||soDraft.makeups[0]).id,qty:1}));render();}
/* Форма принадлежала строке — уходит вместе с ней. */
/* Строка сохранённого заказа уходит пока только из черновика: закроют без
   сохранения — она вернётся, и её фигура обязана быть на месте. Такие фигуры
   убирает уборка после сохранения. Строку, которой в сохранённом заказе нет,
   можно чистить сразу. */
function salesOrderRemoveLine(i){const l=soDraft.lines[i];if(!salesLineShrinkableInDraft(l)&&salesLockedLineGuard(l))return;if(l&&!salesLineInSavedOrder(l.id)){salesDropLineLiteShapes(l);salesDropLineOwnedShape(l);}if(l)soSelectedLines.delete(l.id);soDraft.lines.splice(i,1);render();}

/* Явный +/- для раздела стекла: "+ Add Makeup" открывает GLASS/IGU MAKEUPS,
   "− Makeup" закрывает. Makeup A из soDraft.makeups[0] никогда не удаляется —
   закрытие только прячет раздел визуально. Если в заказе уже есть строки
   стекла, закрытие явно спросит подтверждение и снимет их — так пользователь
   не потеряет работу нажатием мимо. */
function salesGlassSectionOpen(){soGlassOpen=true;render();}
function salesGlassSectionClose(){if((soDraft.lines||[]).some(salesLineLocked)){alert('This order has batched lines. The glass section cannot be removed.');return;}
 if(soDraft.lines.length){
  if(!confirm('Remove '+soDraft.lines.length+' glass line(s) from this order?'))return;
  soDraft.lines.forEach(l=>{salesDropLineLiteShapes(l);salesDropLineOwnedShape(l);});
  soDraft.lines=[];soSelectedLines=new Set();
 }
 soGlassOpen=false;render();
}

/* Позиция каталога как отдельная строка заказа — не Makeup-строка с
   геометрией, а сама позиция: количество и цена, без формы. */
function salesExtraItemAdd(table,id,qty){
 if(!table||!id)return;
 if(!Array.isArray(soDraft.extraItems))soDraft.extraItems=[];
 soDraft.extraItems.push(normalizeSalesExtraItem({table,itemId:id,qty:salesPositiveInt(qty,1)}));
 render();
}
/* Окно выбора стокового айтема — та же модалка, что у Services/Excel, вместо
   инлайн <select> в тихой строке. Выбор сразу добавляет позицию и закрывает
   окно: одно действие, без отдельного "+ Add item".

   Владелец 11 сентября 2026, следующим сообщением: список неудобно листать
   одним куском — попросил фильтр по подкатегории (`soStockPickerFilter`) и
   возможность задать количество прямо в окне, а не редактировать его потом в
   таблице заказа. */
function salesStockPickerOpen(){soStockPickerOpen=true;soStockPickerFilter='';render();}
function salesStockPickerClose(){soStockPickerOpen=false;render();}
function salesStockPickerSetFilter(v){soStockPickerFilter=v;render();}
function salesStockPickerChoose(table,id,qty){soStockPickerOpen=false;salesExtraItemAdd(table,id,qty);}
function salesExtraItemRemove(id){soDraft.extraItems=(soDraft.extraItems||[]).filter(x=>x.id!==id);render();}
function salesExtraItemSetQty(id,v){const x=(soDraft.extraItems||[]).find(x=>x.id===id);if(!x)return;x.qty=salesPositiveInt(v,1);render();}
function salesExtraItemSetPrice(id,v){const x=(soDraft.extraItems||[]).find(x=>x.id===id);if(!x)return;x.priceOverride=salesNonNegOrNull(v);render();}
function salesFocusLastQty(){listWindowAll();const a=document.querySelectorAll('input.line-qty'),el=a[a.length-1];if(el&&!el.disabled)salesLineFocus(el);}
function salesLineDimChange(i,key,el){
 const line=soDraft.lines[i],n=salesDimTo16(el.value);
 if(salesLineLocked(line)||salesLockedLineGuard(line)){render();return;}
 if(!n){line[key+'16']=null;el.classList.add('bad');salesRefreshLineMetrics(line);return;}
 line[key+'16']=n;el.value=salesDimFrom16(n);el.classList.remove('bad');
 /* Размеры появились или изменились — заводим/двигаем форму строки. */
 /* Форма заводится/двигается молча: render() здесь увёл бы каретку из строки
    при переходе Tab между Width, Height и Mark. */
 salesEnsureLineShape(line);
 salesSyncShapeFromLine(line);
 salesRefreshLineMetrics(line);
 /* Пишется одна фигура этой строки, а не сравнивается вся база (3 с на
    слабом ПК после каждого поля). */
 const shape=salesShapeByRef(line.shapeRef);
 if(shape)touchScope({shapeDef:salesLineShapeIds(line)},true);
}
/* Qty — как размеры: без render(). Набрал Qty, кликнул мышью в Width —
   перерисовка заменяла поле, в которое кликнули, и набранное пропадало
   (проход «как человек», 7.10.2026). Итоги строки и заказа обновляются на
   месте. */
function salesLineQtyChange(i){const line=soDraft&&soDraft.lines[i];if(!line)return;salesRefreshLineMetrics(line);}
/* Tab в строке заказа (владелец, 02.11.2026): Qty → Width → Height → Mark →
   Notes → Qty следующей строки, в порядке колонок на экране. Кнопки Shape и
   Services — мышью: при наборе размеров Tab на них не останавливается.
   Последняя строка с размерами — новая строка, Tab начинает её с Qty. */
function salesLineInputs(tr){return [...tr.querySelectorAll('input.line-qty,input.line-dim,input.line-mark,input.line-notes')].filter(x=>!x.disabled&&!x.readOnly);}
function salesLineFocus(el){if(!el)return;el.focus();try{el.select();}catch(e){}}
function salesLineTab(i,e){
 if(e.key!=='Tab'||e.shiftKey)return;
 const row=e.target.closest('tr'),own=salesLineInputs(row),next=own[own.indexOf(e.target)+1];
 if(next){e.preventDefault();salesLineFocus(next);return;}
 const after=soDraft.lines[i+1],l=soDraft.lines[i];
 if(after){
  const find=()=>document.querySelector('[data-metrics-line-id="'+after.id+'"]');
  if(!find())listWindowAll();
  e.preventDefault();salesLineFocus(salesLineInputs(find())[0]);return;
 }
 if(l&&l.width16&&l.height16){e.preventDefault();salesOrderAddLine(l.makeupId,true);}
}
function salesToggleLine(id,on){if(on)soSelectedLines.add(id);else soSelectedLines.delete(id);salesRefreshBulkBar();}
function salesToggleAllLines(on){soSelectedLines=new Set(on?soDraft.lines.map(l=>l.id):[]);render();}
function salesRefreshBulkBar(){const el=document.getElementById('salesBulkCount');if(el)el.textContent=soSelectedLines.size+' selected';}
function salesAssignSelected(makeupId){if(!makeupId||!salesMakeupById(soDraft,makeupId))return;soDraft.lines.forEach(l=>{if(soSelectedLines.has(l.id)&&!salesLineLocked(l))l.makeupId=makeupId;});render();}

/* ---------- Excel paste ----------
   Ввод — это ТАБЛИЦА с колонками Qty | Width | Height | Mark, а не текстовое
   поле: пользователь видит те же колонки, что и в строках заказа, и ячейку
   правит на месте. Блок, скопированный в Excel, раскладывается по колонкам сам
   при вставке в любую ячейку; MU и Edgework Set — необязательные колонки,
   которые включаются, если они пришли в буфере, а иначе берутся из селектов
   над таблицей.

   Почему так, а не поле с текстом: в поле «12 22 33 A1» — одна строка, и
   человеку не видно, где кончается ширина и начинается высота. Разделителем
   там был только таб, поэтому набранное руками через пробелы слипалось в одну
   ячейку. Теперь колонка — это колонка: и на экране, и в разборе. Пробелы,
   табы, `;` и `,` понимаются одинаково, дробь остаётся при своём числе
   ('30 1/2' — одно значение, а не два). */
const SALES_EXCEL_ROW_FIELDS=['mu','set','qty','width','height','mark'];
const SALES_EXCEL_ROLES=['skip','mu','ss','qty','width','height','mark'];
const SALES_EXCEL_ROLE_LABEL={skip:'ignore',mu:'MU',ss:'Set',qty:'Qty',width:'Width',height:'Height',mark:'Mark'};
const SALES_EXCEL_MIN_ROWS=6;
/* Шапку в файле клиента пишут как придётся — принимаем оба языка цеха и
   сокращения. Строка шапки в заказ не попадает, она только размечает колонки. */
const SALES_EXCEL_HEADER_WORDS={
 qty:['qty','quantity','q-ty','qnt','pcs','pc','pieces','count','кол-во','колво','количество','pcs'],
 width:['width','w','wd','ширина'],
 height:['height','h','ht','hgt','высота'],
 mark:['mark','marks','tag','label','метка','марка','тег'],
 mu:['mu','makeup','make-up','makeup code','мейкап'],
 ss:['ss','set','sets','edgework','edgework set','service set','набор']
};
let soExcelOpen=false,soExcelRows=[],soExcelMakeupId='',soExcelSetId='',soExcelNote='';
let soExcelShowMu=false,soExcelShowSet=false,soExcelBlock=null,soExcelMapOpen=false;
/* Единицы Width / Height во вставке. Клиент присылает здание в мм — окно
   переводит в дюймы до 1/16″ той же формулой, что владелец держал в Excel:
   =ROUND(mm/25.4*16,0) (владелец, 26.11.2026). Выбор живёт, пока открыт
   заказ: здание вставляют в несколько заходов. */
let soExcelMm=false;

function salesExcelSets(){return (soDraft&&soDraft.serviceSets)||[];}
function salesExcelSetById(id){return salesExcelSets().find(function(s){return s.id===id;})||null;}
function salesExcelMakeups(){return (soDraft&&soDraft.makeups)||[];}
function salesExcelDefaultMakeup(){return (soDraft&&salesMakeupById(soDraft,soExcelMakeupId))||salesCurrentMakeup();}
function salesExcelByCode(list,code){const c=String(code||'').trim().toUpperCase();return c?(list.find(function(x){return String(x.code).toUpperCase()===c;})||null):null;}
function salesExcelBlankRow(){return {mu:'',set:'',qty:'',width:'',height:'',mark:''};}
function salesExcelRowIsBlank(r){return !SALES_EXCEL_ROW_FIELDS.some(function(f){return String((r&&r[f])||'').trim().length;});}
/* В таблице всегда есть куда напечатать следующую строку — как в Excel. */
function salesExcelEnsureRows(){
 soExcelRows=(soExcelRows||[]).filter(Boolean);
 while(soExcelRows.length<SALES_EXCEL_MIN_ROWS)soExcelRows.push(salesExcelBlankRow());
 if(!salesExcelRowIsBlank(soExcelRows[soExcelRows.length-1]))soExcelRows.push(salesExcelBlankRow());
}
function salesExcelReset(){
 soExcelOpen=false;soExcelRows=[];soExcelMakeupId='';soExcelSetId='';soExcelNote='';
 soExcelShowMu=false;soExcelShowSet=false;soExcelBlock=null;soExcelMapOpen=false;soExcelMm=false;
 salesExcelEnsureRows();
}
/* Состояние окна живёт в модуле, а не в классе на DOM: render() перерисовывает
   весь экран, и класс .show вместе с набранным раньше терялся. */
function salesExcelOpen(){
 soExcelOpen=true;soExcelNote='';salesExcelEnsureRows();render();
 const el=document.querySelector('#salesExcelGrid input[data-c="qty"]');
 if(el){el.focus();try{el.select();}catch(e){}}
}
function salesExcelClose(){soExcelOpen=false;soExcelNote='';render();}
function salesExcelSetMakeup(id){soExcelMakeupId=(soDraft&&salesMakeupById(soDraft,id))?id:'';salesExcelRenderGrid();}
function salesExcelSetSet(id){soExcelSetId=salesExcelSetById(id)?id:'';salesExcelRenderGrid();}
function salesExcelSetUnit(unit){soExcelMm=unit==='mm';render();}
/* Миллиметры → шестнадцатые дюйма: целое или дробное число (точка или запятая),
   пробелы-разделители тысяч допускаются. Запятая или точка перед ровно тремя
   цифрами — тоже разделитель тысяч: клиент прислал «1,042» = 1042 мм, а ERP
   читал 1.042 мм и клал стекло 1/16″ (владелец 01.12.2026). Стекла в 1 мм не
   бывает, поэтому «1.042» в мм — тоже 1042. Дробь — «915,5», «1,042.5». */
function salesExcelMm(v){
 let t=String(v||'').replace(/\s/g,'');
 if(/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t))t=t.replace(/,/g,'');
 else if(/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t))t=t.replace(/\./g,'').replace(',','.');
 else t=t.replace(',','.');
 return /^\d+(\.\d+)?$/.test(t)?+t:null;
}
function salesExcelMmTo16(v){
 const mm=salesExcelMm(v);if(mm==null)return null;
 const n=Math.round(mm/25.4*16);return n>0?n:null;
}
function salesExcelToggleMu(){soExcelShowMu=!soExcelShowMu;if(!soExcelShowMu)soExcelRows.forEach(function(r){r.mu='';});render();}
function salesExcelToggleSet(){soExcelShowSet=!soExcelShowSet;if(!soExcelShowSet)soExcelRows.forEach(function(r){r.set='';});render();}
function salesExcelClearGrid(){soExcelRows=[];soExcelBlock=null;soExcelMapOpen=false;soExcelNote='';salesExcelEnsureRows();render();}
function salesExcelAddBlankRows(){for(let i=0;i<5;i++)soExcelRows.push(salesExcelBlankRow());salesExcelRenderGrid();}

/* ---- разбор вставленного блока ---- */
/* Кавычка открывает поле CSV только в НАЧАЛЕ ячейки: в этих данных '"' куда
   чаще знак дюйма ('30"'), чем обёртка поля, и трактовать его как обёртку
   значило бы склеивать соседние ячейки. */
function salesExcelSplitLine(line,sep){
 if(!sep)return salesExcelTokens(line);
 const out=[];let cur='',quoted=false,fresh=true;
 for(let i=0;i<line.length;i++){
  const ch=line.charAt(i);
  if(ch==='"'&&(fresh||quoted)){
   if(quoted&&line.charAt(i+1)==='"'){cur+='"';i++;fresh=false;continue;}
   quoted=!quoted;fresh=false;continue;
  }
  if(ch===sep&&!quoted){out.push(cur);cur='';quoted=false;fresh=true;continue;}
  cur+=ch;fresh=false;
 }
 out.push(cur);
 return out.map(salesExcelCellText);
}
function salesExcelCellText(v){return String(v==null?'':v).trim().replace(/^"([\s\S]*)"$/,'$1').trim();}
/* Разбивка по пробелам с одним правилом: дробь принадлежит предыдущему числу,
   иначе '34 13/16' развалилось бы на два размера. */
function salesExcelTokens(s){
 const out=[];
 String(s==null?'':s).trim().split(/\s+/).forEach(function(t){
  if(!t)return;
  const prev=out.length?out[out.length-1]:'';
  if(/^\d+\/\d+$/.test(t)&&/^\d+$/.test(prev))out[out.length-1]=prev+' '+t;
  else out.push(t);
 });
 return out;
}
function salesExcelHeaderRole(cell){
 const s=salesExcelCellText(cell).toLowerCase().replace(/[.:*#()]/g,'').replace(/\s+/g,' ').trim();
 if(!s)return '';
 let hit='';
 Object.keys(SALES_EXCEL_HEADER_WORDS).forEach(function(role){if(!hit&&SALES_EXCEL_HEADER_WORDS[role].indexOf(s)>=0)hit=role;});
 return hit;
}
/* Шапка — строка из слов без единого размера. '1 30 80 A1' под это не попадает
   и уедет в заказ строкой данных. */
function salesExcelIsHeader(cells){
 let named=0,numeric=0;
 (cells||[]).forEach(function(c){if(!c)return;if(salesExcelHeaderRole(c))named++;if(fabParseDimStrict(c).ok)numeric++;});
 return named>=2&&!numeric;
}
function salesExcelDetectRoles(rows,cols,header){
 const roles=[];for(let i=0;i<cols;i++)roles.push('skip');
 if(header){
  header.forEach(function(c,i){const r=salesExcelHeaderRole(c);if(r&&roles.indexOf(r)<0&&i<cols)roles[i]=r;});
  /* Шапке верим, если она назвала оба размера: Qty необязателен, пустое Qty —
     это одна штука. Раньше шапка без Qty отбрасывалась целиком, и разметка по
     содержимому уезжала на колонку влево: Width попадал в Qty, Height в Width. */
  if(roles.indexOf('width')>=0&&roles.indexOf('height')>=0)return roles;
  /* Шапка понята наполовину — вторую половину не угадываем, размечаем по данным. */
  for(let i=0;i<cols;i++)roles[i]='skip';
 }
 const filled=[];
 for(let i=0;i<cols;i++)if(rows.some(function(r){return (r[i]||'').length;}))filled.push(i);
 const all=function(i,fn){return rows.some(function(r){return (r[i]||'').length;})&&rows.every(function(r){const v=r[i]||'';return !v.length||fn(v);});};
 const codes=function(list){const s=new Set();(list||[]).forEach(function(x){if(x&&x.code)s.add(String(x.code).toUpperCase());});return s;};
 const muCodes=codes(salesExcelMakeups()),ssCodes=codes(salesExcelSets());
 let k=0;
 if(k<filled.length&&muCodes.size&&all(filled[k],function(v){return muCodes.has(v.toUpperCase());})){roles[filled[k]]='mu';k++;}
 if(k<filled.length&&ssCodes.size&&all(filled[k],function(v){return ssCodes.has(v.toUpperCase());})){roles[filled[k]]='ss';k++;}
 /* Дальше — заявленный порядок таблицы. Лишние колонки клиентского файла
    остаются 'ignore' и в заказ не попадают. */
 ['qty','width','height','mark'].forEach(function(role){if(k<filled.length){roles[filled[k]]=role;k++;}});
 return roles;
}
function salesExcelParseBlock(text){
 const lines=String(text==null?'':text).replace(/\r\n?/g,'\n').split('\n').filter(function(l){return l.trim().length;});
 if(!lines.length)return null;
 const joined=lines.join('\n');
 /* Запятая делит колонки, только если она не разделитель тысяч: «4 1,042 2,512 CW102»
    из письма — это пробелы, а не четыре колонки через запятую. */
 const comma=joined.replace(/(\d),(?=\d{3}(?!\d))/g,'$1').indexOf(',')>=0;
 const sep=joined.indexOf('\t')>=0?'\t':joined.indexOf(';')>=0?';':comma?',':'';
 const rows=lines.map(function(l){return salesExcelSplitLine(l,sep);});
 let cols=0;rows.forEach(function(r){if(r.length>cols)cols=r.length;});
 /* Пустые крайние колонки (выделили в Excel лишний столбец) убираем: иначе при
    вставке в конкретную колонку весь блок уезжает на одну вправо. */
 while(cols>1&&rows.every(function(r){return !(r[0]||'').length;})){rows.forEach(function(r){r.shift();});cols--;}
 while(cols>1&&rows.every(function(r){return !(r[cols-1]||'').length;})){rows.forEach(function(r){if(r.length>=cols)r.length=cols-1;});cols--;}
 const header=salesExcelIsHeader(rows[0])?rows.shift():null;
 if(!rows.length)return null;
 return {rows:rows,cols:cols,header:header,roles:salesExcelDetectRoles(rows,cols,header),sep:sep};
}
/* Блок ложится в таблицу начиная с указанной строки — как вставка в Excel. */
function salesExcelFillFromBlock(block,start){
 if(!block)return 0;
 const roles=block.roles;
 if(roles.indexOf('mu')>=0)soExcelShowMu=true;
 if(roles.indexOf('ss')>=0)soExcelShowSet=true;
 const from=Math.max(0,+start||0);
 block.rows.forEach(function(cells,n){
  const i=from+n;
  while(soExcelRows.length<=i)soExcelRows.push(salesExcelBlankRow());
  const row=salesExcelBlankRow();
  roles.forEach(function(role,c){
   const v=salesExcelCellText(cells[c]);
   if(role==='skip'||!v)return;
   row[role==='ss'?'set':role]=v;
  });
  soExcelRows[i]=row;
 });
 salesExcelEnsureRows();
 return block.rows.length;
}
/* Если курсор стоит не в первой колонке, блок ложится ОТ НЕЁ — как в Excel:
   скопировал две колонки Width/Height, встал в Width, вставил. Разметка по
   содержимому в этом случае не гадает: пользователь уже показал, куда класть. */
function salesExcelPositionalRoles(cols,startField){
 const order=salesExcelFieldOrder();
 let at=order.indexOf(startField);
 if(at<0)at=order.indexOf('qty');
 const roles=[];
 for(let i=0;i<cols;i++){const f=order[at+i];roles.push(f?(f==='set'?'ss':f):'skip');}
 return roles;
}
/* Отдельная от события функция: ею же пользуются тесты и «Change columns». */
function salesExcelPasteText(text,start){
 const block=salesExcelParseBlock(text);
 if(!block)return 0;
 const n=salesExcelFillFromBlock(block,start);
 block.startRow=Math.max(0,+start||0);
 soExcelBlock=block;
 return n;
}
function salesExcelPaste(ev){
 const dt=ev&&(ev.clipboardData||window.clipboardData);
 if(!dt)return;
 const text=dt.getData('text/plain')||'';
 if(!text.trim())return;
 const block=salesExcelParseBlock(text);
 /* Одно значение — обычная вставка в ячейку, браузер справится сам. */
 if(!block||(block.rows.length===1&&block.rows[0].length<2&&!block.header))return;
 const cell=ev.target&&ev.target.getAttribute?ev.target:null;
 const target=cell?cell.getAttribute('data-r'):null,field=cell?cell.getAttribute('data-c'):null;
 ev.preventDefault();
 const start=target==null?0:(+target||0);
 /* Шапка или узнанные коды MU/Set — это цельный блок, его разметку не трогаем. */
 const whole=!!block.header||block.roles.indexOf('mu')>=0||block.roles.indexOf('ss')>=0;
 const order=salesExcelFieldOrder();
 if(!whole&&field&&field!==order[0])block.roles=salesExcelPositionalRoles(block.cols,field);
 salesExcelFillFromBlock(block,start);
 block.startRow=start;soExcelBlock=block;soExcelMapOpen=false;soExcelNote='';
 render();
 const el=document.querySelector('#salesExcelGrid input[data-r="'+start+'"][data-c="qty"]');
 if(el)el.focus();
}

/* ---- проверка строки ---- */
function salesExcelQty(raw){
 const t=String(raw||'').replace(/\s/g,'');
 if(!/^\d+(\.0+)?$/.test(t))return 0;
 const n=parseInt(t,10);
 return n>0?n:0;
}
function salesExcelValidateRow(row){
 const out={blank:salesExcelRowIsBlank(row),ok:false,qty:1,qtyAssumed:false,width16:null,height16:null,mark:'',mu:null,set:null,err:{},errors:[]};
 if(out.blank)return out;
 out.mark=salesString(row.mark);
 const muRaw=salesString(row.mu);
 if(muRaw){const m=salesExcelByCode(salesExcelMakeups(),muRaw);if(m)out.mu=m;else out.err.mu='Makeup '+muRaw+' is not in this order';}
 else out.mu=salesExcelDefaultMakeup();
 const setRaw=salesString(row.set);
 if(setRaw){const s=salesExcelByCode(salesExcelSets(),setRaw);if(s)out.set=s;else out.err.set='Set '+setRaw+' is not in this order';}
 else out.set=salesExcelSetById(soExcelSetId);
 const qtyRaw=salesString(row.qty);
 /* Пустое Qty — одна штука: так этот столбец и заполняют в файлах клиентов.
    Подстановка не молчаливая, в строке результата она помечена. */
 if(!qtyRaw){out.qty=1;out.qtyAssumed=true;}
 else{const q=salesExcelQty(qtyRaw);if(q)out.qty=q;else out.err.qty='Qty must be a whole number';}
 [['width','Width'],['height','Height']].forEach(function(pair){
  const f=pair[0],label=pair[1],v=salesString(row[f]);
  if(!v){out.err[f]=label+' is empty';return;}
  const n=soExcelMm?salesExcelMmTo16(v):salesDimTo16(v);
  if(n){out[f+'16']=n;if(soExcelMm)out[f+'Mm']=v;}else out.err[f]=label+(soExcelMm?' is not mm':' is not a size');
 });
 SALES_EXCEL_ROW_FIELDS.forEach(function(f){if(out.err[f])out.errors.push(out.err[f]);});
 out.ok=!out.errors.length;
 return out;
}
function salesExcelCounts(){
 let ready=0,bad=0;
 (soExcelRows||[]).forEach(function(r){const v=salesExcelValidateRow(r);if(v.blank)return;if(v.ok)ready++;else bad++;});
 return {ready:ready,bad:bad};
}
function salesExcelAddLabel(c){return c.ready?('Add '+c.ready+(c.ready===1?' row':' rows')):'Add rows';}

/* ---- таблица ---- */
function salesExcelColumns(){
 const cols=[];
 if(soExcelShowMu)cols.push({f:'mu',label:'MU',ph:'A',list:'salesExcelMuCodes',cls:'code'});
 if(soExcelShowSet&&salesExcelSets().length)cols.push({f:'set',label:'Set',ph:'S1',list:'salesExcelSetCodes',cls:'code'});
 cols.push({f:'qty',label:'Qty',ph:'2',cls:'qty'});
 cols.push({f:'width',label:soExcelMm?'Width, mm':'Width',ph:soExcelMm?'762':'30',cls:'dim'});
 cols.push({f:'height',label:soExcelMm?'Height, mm':'Height',ph:soExcelMm?'2045':'80 1/2',cls:'dim'});
 cols.push({f:'mark',label:'Mark',ph:'A1',cls:'mark'});
 return cols;
}
function salesExcelColumnHint(){return salesExcelColumns().map(function(c){return c.label;}).join(' | ');}
function salesExcelFieldOrder(){return salesExcelColumns().map(function(c){return c.f;});}
function salesExcelRowStatusHtml(v){
 if(v.blank)return '';
 if(!v.ok)return `<span class="excel-err">${esc(v.errors.join(' · '))}</span>`;
 return `<span class="excel-ok">${esc(v.qty+' × '+salesDimFrom16(v.width16)+'″ × '+salesDimFrom16(v.height16)+'″')}</span>`+(v.qtyAssumed?'<em class="excel-assumed">qty 1</em>':'')
  +(soExcelMm?`<em class="excel-assumed">${esc('mm '+v.widthMm+' → '+salesDimFrom16(v.width16)+' · '+v.heightMm+' → '+salesDimFrom16(v.height16))}</em>`:'');
}
function salesExcelRowHtml(i){
 const row=soExcelRows[i];if(!row)return '';
 const v=salesExcelValidateRow(row),cols=salesExcelColumns();
 return `<tr data-row="${i}" class="${v.blank?'':(v.ok?'row-ok':'row-bad')}"><td class="n">${i+1}</td>`
  +cols.map(function(c){
    return `<td class="cell ${c.cls}"><input data-r="${i}" data-c="${c.f}" class="${v.err[c.f]?'cell-bad':''}" value="${esc(row[c.f]||'')}"${i===0?` placeholder="${esc(c.ph)}"`:''}${c.list?` list="${c.list}"`:''} ${onAct('input',salesExcelCellInput,i,String(c.f),EL)} ${onAct('change',salesExcelCellChange,i,String(c.f),EL)} ${onAct('keydown',salesExcelCellKey,EVENT,i,String(c.f))}></td>`;
   }).join('')
  +`<td class="res">${salesExcelRowStatusHtml(v)}</td></tr>`;
}
function salesExcelGridInnerHtml(){
 if(!soDraft)return '';
 const cols=salesExcelColumns();
 return `<datalist id="salesExcelMuCodes">${salesExcelMakeups().map(function(m){return `<option value="${esc(m.code)}">`;}).join('')}</datalist>`
  +`<datalist id="salesExcelSetCodes">${salesExcelSets().map(function(s){return `<option value="${esc(s.code)}">`;}).join('')}</datalist>`
  +`<table class="excel-grid"><thead><tr><th class="n">#</th>${cols.map(function(c){return `<th class="${c.cls}">${c.label}</th>`;}).join('')}<th class="res">Result</th></tr></thead>`
  +`<tbody>${soExcelRows.map(function(r,i){return salesExcelRowHtml(i);}).join('')}</tbody></table>`;
}
function salesExcelSummaryHtml(c){
 c=c||salesExcelCounts();
 return `<b class="${c.ready?'sum-ok':'sum-mut'}">${c.ready} ready</b>${c.bad?`<b class="sum-bad">${c.bad===1?'1 needs a fix':c.bad+' need a fix'}</b>`:''}`;
}
/* Что именно взяли из последней вставки — одной строкой, с возможностью
   переназначить колонки, если файл клиента идёт в своём порядке. */
function salesExcelMapHtml(){
 if(!soExcelBlock)return '';
 const b=soExcelBlock,used=b.roles.filter(function(r){return r!=='skip';}).map(function(r){return SALES_EXCEL_ROLE_LABEL[r];}).join(' · ');
 const ignored=b.roles.filter(function(r){return r==='skip';}).length;
 return `<div class="excel-map"><span>Pasted ${b.cols} column${b.cols===1?'':'s'} → <b>${esc(used||'nothing')}</b>${ignored?`, ${ignored} ignored`:''}${b.header?', header row skipped':''}</span>`
  +`<button class="sm" ${onAct('click',salesExcelToggleMap)}>${soExcelMapOpen?'Hide columns':'Change columns'}</button></div>`
  +(soExcelMapOpen?`<div class="excel-map-grid"><table class="excel-grid"><thead><tr>${b.roles.map(function(role,i){
     return `<th><select ${onAct('change',salesExcelSetRole,i,EL_VALUE)}>${SALES_EXCEL_ROLES.map(function(r){return `<option value="${r}" ${role===r?'selected':''}>${SALES_EXCEL_ROLE_LABEL[r]}</option>`;}).join('')}</select></th>`;
    }).join('')}</tr></thead><tbody data-raw>${b.rows.slice(0,4).map(function(cells){
     return `<tr>${b.roles.map(function(role,i){return `<td class="${role==='skip'?'off':''}">${esc(cells[i]||'')}</td>`;}).join('')}</tr>`;
    }).join('')}</tbody></table></div>`:'');
}
function salesExcelToggleMap(){soExcelMapOpen=!soExcelMapOpen;render();}
/* Роль занимает ровно одну колонку: две Width — это перевёрнутый размер,
   самая дорогая ошибка в стекле. */
function salesExcelSetRole(col,role){
 if(!soExcelBlock||SALES_EXCEL_ROLES.indexOf(role)<0)return;
 const roles=soExcelBlock.roles.slice();
 if(col<0||col>=roles.length)return;
 if(role!=='skip')roles.forEach(function(r,i){if(r===role&&i!==col)roles[i]='skip';});
 roles[col]=role;soExcelBlock.roles=roles;
 salesExcelFillFromBlock(soExcelBlock,soExcelBlock.startRow||0);
 render();
}

/* ---- точечные обновления: полная перерисовка увела бы каретку из ячейки ---- */
function salesExcelRenderGrid(){
 const box=document.getElementById('salesExcelGrid');
 if(box)box.innerHTML=salesExcelGridInnerHtml();
 salesExcelRefreshFooter();
}
function salesExcelRefreshFooter(){
 const c=salesExcelCounts();
 const sum=document.getElementById('salesExcelSummary');if(sum)sum.innerHTML=salesExcelSummaryHtml(c);
 const btn=document.getElementById('salesExcelAdd');
 if(btn){btn.textContent=salesExcelAddLabel(c);btn.disabled=!c.ready;}
}
function salesExcelRefreshRow(i){
 const row=soExcelRows[i];if(!row)return;
 const tr=document.querySelector('#salesExcelGrid tr[data-row="'+i+'"]');if(!tr)return;
 const v=salesExcelValidateRow(row);
 tr.className=v.blank?'':(v.ok?'row-ok':'row-bad');
 const res=tr.querySelector('td.res');if(res)res.innerHTML=salesExcelRowStatusHtml(v);
 Array.prototype.forEach.call(tr.querySelectorAll('input[data-c]'),function(el){
  el.classList.toggle('cell-bad',!!v.err[el.getAttribute('data-c')]);
 });
}
function salesExcelSyncRowInputs(i){
 const row=soExcelRows[i];if(!row)return;
 const tr=document.querySelector('#salesExcelGrid tr[data-row="'+i+'"]');if(!tr)return;
 Array.prototype.forEach.call(tr.querySelectorAll('input[data-c]'),function(el){el.value=row[el.getAttribute('data-c')]||'';});
}
function salesExcelAppendIfLast(i){
 if(i!==soExcelRows.length-1||salesExcelRowIsBlank(soExcelRows[i]))return;
 soExcelRows.push(salesExcelBlankRow());
 const tb=document.querySelector('#salesExcelGrid tbody');
 if(tb)tb.insertAdjacentHTML('beforeend',salesExcelRowHtml(soExcelRows.length-1));
}
function salesExcelCellInput(i,field,el){
 const row=soExcelRows[i];if(!row)return;
 row[field]=el.value;
 salesExcelRefreshRow(i);salesExcelRefreshFooter();salesExcelAppendIfLast(i);
}
/* Несколько значений, набранных в одну ячейку, раскладываются по колонкам
   вправо — ровно то, чего ждёшь, напечатав «12 22 33 A1» одной строкой. */
function salesExcelCellChange(i,field,el){
 const row=soExcelRows[i];if(!row)return;
 const order=salesExcelFieldOrder(),at=order.indexOf(field),tokens=salesExcelTokens(el.value);
 if(at<0||tokens.length<2||at>=order.length-1){salesExcelRefreshRow(i);salesExcelRefreshFooter();return;}
 tokens.forEach(function(t,n){
  const f=order[at+n];
  if(!f)return;
  row[f]=(at+n===order.length-1)?tokens.slice(n).join(' '):t;
 });
 salesExcelSyncRowInputs(i);salesExcelRefreshRow(i);salesExcelRefreshFooter();salesExcelAppendIfLast(i);
}
function salesExcelCellKey(ev,i,field){
 if(!ev||ev.key!=='Enter')return;
 ev.preventDefault();
 salesExcelAppendIfLast(i);
 const next=document.querySelector('#salesExcelGrid input[data-r="'+(i+1)+'"][data-c="'+field+'"]');
 if(next){next.focus();try{next.select();}catch(e){}}
}

function salesExcelApply(){
 if(!soDraft)return;
 /* Новый заказ открывается с пустой строкой 1; вставка добавляла строки
    после неё, и пустую с «!» удаляли руками (проход 7.10.2026). Пустые
    нетронутые строки уходят, когда вставка что-то добавила. */
 const blank=soDraft.lines.filter(l=>!l.width16&&!l.height16&&!String(l.mark||'').trim()&&!salesLineLocked(l));
 const keep=[];let added=0;
 (soExcelRows||[]).forEach(function(row){
  const v=salesExcelValidateRow(row);
  if(v.blank)return;
  if(!v.ok||!v.mu){keep.push(row);return;}
  const fresh=normalizeSalesOrderLine({makeupId:v.mu.id,qty:v.qty,width16:v.width16,height16:v.height16,mark:v.mark});
  soDraft.lines.push(fresh);
  salesEnsureLineShape(fresh);
  /* Колонка Set в буфере — это рецепт: операции ложатся в форму строки, ссылки
     на строке не остаётся. */
  if(v.set)salesApplySetOpsToShape(fresh,v.set);
  added++;
 });
 if(!added)return;
 if(blank.length)soDraft.lines=soDraft.lines.filter(l=>!blank.includes(l));
 /* Строки с ошибкой не исчезают в счётчике «Skipped: N» — они остаются в
    таблице, чтобы их поправить и нажать Add ещё раз. Добавленные из таблицы
    убираются, поэтому повтор не дублирует их. */
 /* Блок последней вставки описывал ТУ сетку, которой уже нет: часть строк уехала
    в заказ. Если его сохранить, «Change columns» вернёт добавленные строки обратно
    и повторный Add их удвоит. */
 soExcelBlock=null;soExcelMapOpen=false;
 if(keep.length){
  soExcelRows=keep;
  soExcelNote=(added===1?'1 row added':added+' rows added')+'. '+(keep.length===1?'1 row below still needs a fix':keep.length+' rows below still need a fix')+' — correct it and press Add again.';
 }else{
  soExcelRows=[];soExcelNote='';soExcelOpen=false;
 }
 salesExcelEnsureRows();
 render();
}

/* ---------- Sales pricing · PR3 clickable prototype ----------
   Geometry and quantities are always derived from Shape / line Qty. Only the
   monetary rate can be overridden in the Sales Order. Catalog rates are snapped
   into the order on save so later catalog changes do not rewrite old orders. */
/* Прайс цеха переехал в справочник `DB.serviceRate` (см. erp/masterdata/glass).
   Здесь он был константой, и чтобы поправить цену нотча, нужен был
   разработчик. Заводские значения перенесены строка в строку, ключи начислений
   не менялись: по ним сохранённый заказ находит свою строку. */
/* Толщина стекла для прайса работ. Полос в коде больше нет (план Master
   Data, этап 4): у каждой работы своя таблица «от – до мм → цена», и строка
   таблицы ищется по толщине у самой работы (serviceRateTierFor). До этапа 4
   здесь были зашиты границы до 7 · 8-11 · 12-19. */
function salesPricingBandFor(mm,order){
 const t=+mm;
 return salesPricingFor(t>0&&Number.isFinite(t)?{ok:true,thickness:t}:{ok:false,thickness:Number.isFinite(t)?t:''},order);
}
/* Ставка работы ищется и в прайсах клиента заказа (salesCatalogRate), поэтому
   заказ едет вместе с толщиной — в отдельной таблице, а не свойством: в строки
   начисления и в JSON он не попадает, форма объекта толщины та же (так быстрее).
   Без заказа — прайс открытого в Sales (экран заказа). */
const salesPricingOrders=new WeakMap();
function salesPricingFor(ctx,order){if(ctx&&order!==undefined)salesPricingOrders.set(ctx,order);return ctx;}
/* Полоса строки заказа — тот же расчёт, что и у отдельного стекла. Раньше он
   стоял здесь вторым списком условий и при смене границ разошёлся бы с первым. */
function salesPricingThickness(line,order){
 const v=salesLineGlassThicknesses(line,order);
 if(v.length!==1)return salesPricingFor({ok:false,thickness:v.length?v.join(' / '):'',band:''},order);
 return salesPricingBandFor(v[0],order);
}
/* Физические стёкла строки, сгруппированные по полосе прайса.

   Правило владельца 10 сентября 2026: «каждый лайт изначально создаётся и живёт
   отдельно до момента склеивания ламинированной плёнкой», и работа по телу
   стекла делается на КАЖДОМ стекле: «когда мы делаем кастомное ламинированное,
   отверстие применяется к каждому стеклу по отдельности; 6 CL + 6 CL — на
   рисунке одно отверстие для ламинированного юнита, а по факту по отверстию на
   каждое стекло, и в сервис падает по отверстию на стекло». Для стеклопакета то
   же самое: «IGU иногда делают со спайдерами, и там есть отверстия, и отверстия
   распространяются на каждое стекло».

   До этого тело стекла брало ОДНУ толщину на всю строку через
   `salesPricingThickness`. У юнита из разных стёкол единой толщины не
   существует, функция возвращала `ok:false`, и отверстия, петли, зажимы, нотчи,
   вырезы и радиусы молча оставались без ставки: в счёте `Rate required` вместо
   денег. Кромка так считалась уже давно — тело отстало. */
/* on — только эти лайты (функция номера лайта): у стекла со своей формой работы свои (salesLineShapeParts). */
function salesLineThicknessGroups(line,order,on){
 order=salesOrderArg(order);
 const m=line&&order?salesMakeupById(order,line.makeupId):null,out=[],index=Object.create(null);
 if(!m)return out;
 (m.panes||[]).forEach((p,i)=>{
  if(on&&!on(i))return;
  salesPanePlies(p).forEach(ply=>{
   const ctx=salesPricingBandFor(ply.mm,order);
   const key=String(ctx.thickness);
   if(!index[key]){index[key]={ctx:ctx,count:0};out.push(index[key]);}
   index[key].count++;
  });
 });
 return out;
}
/* Начисление по телу стекла строится для каждой группы своей ставкой, а
   количество умножается на число стёкол в группе. Ключ строки уже несёт полосу
   толщины, поэтому две группы дают две разные строки счёта и не схлопываются в
   одну. Стёкла одной толщины лежат в одной группе, поэтому пакет 6 + 6 остаётся
   одной строкой на две штуки, а не двумя строками по одной. */
/* Группы — по толщине, а строка счёта — по строке таблицы работы: 5 и 6 мм
   в одной строке таблицы дают одну строку счёта, их количество складывается. */
function salesPerGlassRows(line,build,order,on){
 const groups=salesLineThicknessGroups(line,order,on);
 if(!groups.length)return build(salesPricingThickness(line,order));
 const rows=[],byKey=Object.create(null);
 groups.forEach(g=>{
  build(g.ctx).forEach(r=>{
   const basis=+(r.basis*g.count).toFixed(4);
   if(byKey[r.key]){byKey[r.key].basis=+(byKey[r.key].basis+basis).toFixed(4);return;}
   byKey[r.key]=Object.assign({},r,{basis:basis});rows.push(byKey[r.key]);
  });
 });
 return rows;
}
/* Толщина для работ, которые делаются на ОДНОМ стекле: пескоструй, подложка
   зеркала, герметик кромки. Какое именно это стекло, модель пока не знает —
   метка живёт на форме, а не на лайте. Берём самое толстое: цена с толщиной
   растёт, и занизить счёт хуже, чем завысить. Сегодня ни одна из этих ставок от
   полосы не зависит, поэтому цифры это не меняет, — но перестаёт молча терять
   ставку у юнита из разных стёкол. */
function salesThickestGlassCtx(line,order,on){
 const v=salesLineGlassThicknesses(line,order,on);
 if(!v.length)return salesPricingThickness(line,order);
 return salesPricingBandFor(v[v.length-1],order);
}
/* Работа отверстия по диаметру: полосы диаметра — в карточках отверстий
   (family 'hole', диапазон диаметра), не в коде. */
function salesPricingHoleBand(d){const w=d>0?salesWorkForValue('hole',d):null;return w?{key:w.id,label:w.name}:null;}
/* Ставка бывает единой на все толщины — тогда банд не нужен и не спрашивается.
   Проверка ctx.ok стояла первой строкой, и такая ставка всё равно терялась на
   склейке 10+10: 20.76 мм ни в один банд не попадает. */
/* Строка прайса. Отверстия разложены по диаметру отдельными строками, поэтому
   подключ приклеивается к идентификатору: `hole` + `0.5-1` = `hole:0.5-1`. */
function salesServiceRateRow(id){return (DB.serviceRate||[]).find(r=>r&&r.id===id)||null;}
/* Прайс клиента (erp/sales/price-lists) даёт работе цену на каждую строку
   её таблицы или одну на все. Откуда ставка и какая работа, salesChargeRow
   забирает из salesRateFrom. */
let salesRateFrom=null;
function salesCatalogRate(tableKey,ctx,subKey){
 salesRateFrom=null;
 const row=salesServiceRateRow(subKey?tableKey+':'+subKey:tableKey);
 if(!row)return null;
 const tier=serviceRateTierFor(row,ctx&&ctx.ok?ctx.thickness:null);
 const lp=salesPriceListFor('service:'+row.id,tier?tier.id:'',ctx&&salesPricingOrders.has(ctx)?salesOrderCustomerId(salesPricingOrders.get(ctx)):undefined);
 if(lp){salesRateFrom={price:lp.price,list:lp.listId,svc:row.id};return lp.price;}
 salesRateFrom={svc:row.id};
 /* Выключенная строка прайса — это «услуга есть, цены нет», а не ноль. Строка
    встанет в счёт как Rate required и в денежный итог не войдёт: молчаливый
    ноль означал бы, что работу сделали и не выставили. */
 if(row.active===false||!tier)return null;
 return tier.price==null?null:tier.price;
}
/* Хвост ключа строки начисления — id строки таблицы работы. Толщина без
   строки таблицы даёт СВОЙ хвост: иначе 4 мм и 10.76 мм схлопнулись бы в
   один ключ и сложились в одну строку счёта. */
function salesRateBandKey(tableKey,ctx){
 /* Таблица читается ДАЖЕ у выключенной работы: ключ начисления обязан
    оставаться прежним, иначе сохранённый заказ потеряет свою ручную ставку. */
 const tier=serviceRateTierFor(salesServiceRateRow(tableKey),ctx&&ctx.ok?ctx.thickness:null);
 if(tier)return tier.id;
 const n=+((ctx&&ctx.thickness)||NaN);
 return Number.isFinite(n)?'t'+String(n).replace('.','_'):'na';
}
/* from — прайс клиента, давший ставку. Не передан — ставка этой строки
   только что пришла из salesCatalogRate, и прайс берётся оттуда. */
/* svc — работа, чья таблица дала хвост ключа: по ней отчёты находят, к
   какому стеклу юнита относится строка (repRowFits). */
function salesChargeRow(key,label,basis,unit,rate,source,from,svc){
 const f=from!==undefined?from:(salesRateFrom&&rate!=null&&+rate===salesRateFrom.price?salesRateFrom.list:'');
 const w=svc!==undefined?svc:(salesRateFrom&&salesRateFrom.svc)||'';salesRateFrom=null;
 return Object.assign({key:key,label:label,basis:+basis||0,unit:unit,catalogRate:rate==null?null:+rate,source:source||'Shape'},f?{from:f}:{},w?{svc:w}:{});
}
/* Начисления по меткам (Hole и фурнитура) считаются в ОДНОМ месте. У строки
   заказа две ветки расчёта — обычная и через Service Set, — и в каждой лежала
   своя копия этого разбора. Копия и есть болезнь: добавленный владельцем вид
   фурнитуры попадал бы в счёт только в одной из веток.

   Виды перебираются ОБЩИМ правилом, а не перечислением clamp/hinge: справочник
   видов открытый. Ставки в прайсе у нового вида нет — строка встанет с `Rate
   required`, и это правильный ответ. Молчаливый ноль означал бы, что работу
   сделали и не выставили.

   Имя начисления английское и от языка интерфейса не зависит: оно уходит
   снимком в заказ и стоит в прайсе владельца (HNGS, CLMP). Модель
   («Vienna 180») в счёт не идёт — прайс один на вид, а не на модель. */
function salesManufacturingChargeRows(items,ctx){
 const rows=[],groups=Object.create(null),order=[];
 (Array.isArray(items)?items:[]).forEach(function(item){
  if(item.ask)return;/* круг файла клиента, ещё не подтверждён (sales/found-charges) */
  if(item.type==='hole'){const d=fabParseDimStrict(item.diameter),hb=d.ok?salesPricingHoleBand(d.v):null,key=hb?hb.key:'hole:unpriced';if(!groups[key]){groups[key]={qty:0,holeBand:hb};order.push(key);}groups[key].qty+=shapeHoleCount(item);return;}
  const key=item.type;if(!groups[key]){groups[key]={qty:0,kind:item.type};order.push(key);}groups[key].qty++;
 });
 order.forEach(function(k){const g=groups[k];
  if(g.kind)rows.push(salesChargeRow('MI:'+k+':'+salesRateBandKey(k,ctx),shapeMiOperationName(g.kind),g.qty,'pc',salesCatalogRate(k,ctx),'Manufacturing item'));
  else rows.push(salesChargeRow('MI:'+k+':'+salesRateBandKey(k,ctx),g.holeBand?g.holeBand.label:'Hole —',g.qty,'pc',g.holeBand?salesCatalogRate(k,ctx):null,'Manufacturing item'));
 });
 return rows;
}
/* Пескоструй считается ПО ПЛОЩАДИ: ставка владельца — 4 доллара за ft² сплошной
   обработки и 6 за узор, база — Net area стекла. Сторона (Front / Back) на цену
   не влияет, но остаётся в имени начисления: цеху нужно знать, какую. */
/* Начисления по меткам на теле стекла: пескоструй, подложка зеркала и герметик
   кромки. Раньше функция знала один пескоструй; зеркальные позиции пришли по
   решению владельца 10 сентября 2026 — «добавь в раздел Fabrication, пусть
   работают как сандбласт».

   БАЗА У НИХ РАЗНАЯ, и это не деталь оформления. Пескоструй и подложка ложатся
   на ПЛОЩАДЬ, а герметик идёт по КРОМКЕ и считается по расчётному дюйму
   периметра. Считать герметик по площади значило бы выставить за узкую высокую
   деталь втрое меньше, чем за неё сделано. */
/* Периметр готового контура: база герметика кромки. Считается по тем же рёбрам,
   что и кромочные операции, поэтому у узкой высокой детали он честно больше,
   чем у квадратной той же площади. */
function salesShapePerimeterIn(r){
 return +((r&&r.edges||[]).reduce(function(a,e){return a+(+e.length||0);},0).toFixed(4));
}
function salesSurfaceMarkChargeRows(features,ctx,areaFt2,perimeterIn,edges){
 const groups=Object.create(null),order=[];
 (Array.isArray(features)?features:[]).filter(f=>shapeIsPointMark(f)&&f.type!=='stamp').forEach(f=>{
  const key=shapeSurfaceMarkChargeKey(f);
  if(!groups[key]){groups[key]={feature:f,all:[],qty:0,faces:[]};order.push(key);}
  groups[key].qty++;groups[key].all.push(f);if(shapeMarkSurface(f)&&f.type==='sandblast')groups[key].faces.push('#'+shapeMarkSurface(f));
 });
 const area=+areaFt2>0?+areaFt2:0,perimeter=+perimeterIn>0?+perimeterIn:0;
 return order.map(key=>{
  /* Одна работа на двух поверхностях — одна строка: «Sandblast · Pattern · #2, #4». */
  const g=groups[key],f=g.feature,label=shapeSurfaceMarkLabel(f)+g.faces.slice(1).map(x=>', '+x).join('');
  /* Герметик — дюймы выбранных сторон; все стороны — весь периметр. */
  const sides=f.type==='mirrorsealant'&&edges&&perimeter>0?g.all.map(x=>shapeSealantSides(x,edges)):[],some=sides.some(x=>!x.all);
  if(f.type==='mirrorsealant')
   return salesChargeRow('FEATURE:mirror-sealant:'+salesRateBandKey('mirrorSealant',ctx),label+(some?' · '+[...new Set(sides.map(x=>x.text))].join(', '):''),
    some?sides.reduce((n,x)=>n+salesSoldInches(x.all?perimeter:x.length),0):salesSoldInches(perimeter)*g.qty,'in',salesCatalogRate('mirrorSealant',ctx),'Shape feature');
  if(f.type==='mirrorbacker')
   return salesChargeRow('FEATURE:mirror-backer-'+shapeMirrorSide(f)+':'+salesRateBandKey('mirrorBacker',ctx),label,
    +(area*g.qty).toFixed(4),'ft²',salesCatalogRate('mirrorBacker',ctx),'Shape feature');
  const coverage=shapeSandblastCoverage(f),side=shapeSandblastSide(f),work=coverage==='pattern'?'sandblastPattern':'sandblastFull';
  return salesChargeRow('FEATURE:sandblast-'+coverage+'-'+side+':'+salesRateBandKey(work,ctx),label,
   +(area*g.qty).toFixed(4),'ft²',salesCatalogRate(work,ctx),'Shape feature');
 });
}
function salesNotchChargeRows(def,ctx){
  var groups={},order=[];
  ssNotchList(def).forEach(function(n){if(!groups[n.method]){groups[n.method]=0;order.push(n.method);}groups[n.method]+=n.pieces;});
  return order.map(function(method){
    var work=method==='cnc'?'notchCnc':'notchHand';
    return salesChargeRow('FEATURE:notch-'+method+':'+salesRateBandKey(work,ctx),ssNotchLabel(method),groups[method],'pc',
      salesCatalogRate(work,ctx),'Shape feature');
  });
}
/* Фрит и спандрел — РАБОТА, а не свойство листа: керамику наносят и запекают.
   Поэтому цена стекла остаётся базовой, а нанесение приходит начислением в
   сервисы строки — рядом с пескоструем и обработкой кромки, где ставку и
   правят. Начисление считается по площади и по каждому лайту, который его
   несёт: в тройном пакете фрит может стоять на двух стёклах. */
function salesGlazingChargeRows(line,areaFt2,order){
 const rows=[],area=+areaFt2>0?+areaFt2:0;
 if(!area||!line)return rows;
 order=salesOrderArg(order);
 const m=(order&&Array.isArray(order.makeups)?order.makeups:[]).find(x=>x.id===line.makeupId);
 if(!m)return rows;
 const frit=Object.create(null),spandrel=Object.create(null),seq=[];
 /* Heat Soak фигуры — по её прямоугольнику, как стекло и фрит (владелец, 23.12.2026: «прямоугольник бери»). Раньше Custom и Smart
    шли по контуру, а тот же контур из DXF — по габариту: одно стекло, две цены. */
 const a=salesLineAreas(line,order),soak=a&&a.valid?a.width*a.height/144:area;
 (m.panes||[]).forEach(function(p,i){
  /* Ключ плиты: outer 0, inner 1 (как до средних стёкол), m1 2, m2 3. */
  const targets=p.category==='laminated'?salesLamSides(p).map(k=>[p.laminated[k],k]):[[p,'']];
  targets.forEach(function(t){
   const ply=t[0],j=t[1]==='inner'?1:t[1]==='m1'?2:t[1]==='m2'?3:0;
   if(!ply||!ply.heatSoak||ply.heatTreatmentId!=='HT-FT')return;
   const mm=salesPlyThicknessMm(ply),label='Lite '+(i+1)+(p.category==='laminated'?salesLamLetter(p,t[1]):'');
   rows.push(salesChargeRow('HEATSOAK:'+p.id+':'+j+':'+mm,'Heat Soak · '+label+' · '+mm+' mm',soak,'ft²',salesCatalogRate('heat_soak',salesPricingFor({},order)),'Makeup'));
  });
  if(p.category==='spandrel'){
   const id=(p.spandrel&&p.spandrel.productId)||'';
   const k='spandrel:'+id;if(!spandrel[k]){spandrel[k]={id:id,qty:0};seq.push(k);}spandrel[k].qty++;
   return;
  }
  if(p.category==='laminated')targets.forEach(function(t){
   const ply=t[0];if(!ply||!ply.frit||!ply.frit.enabled)return;
   const id=ply.frit.productId||'',k='frit:'+id;
   if(!frit[k]){frit[k]={id:id,qty:0};seq.push(k);}frit[k].qty++;
  });
  if(p.category==='vision'&&p.visionType==='frit'){
   const id=(p.frit&&p.frit.productId)||'';
   const k='frit:'+id;if(!frit[k]){frit[k]={id:id,qty:0};seq.push(k);}frit[k].qty++;
  }
 });
 /* Единица продажи и минимум — свои у каждого фрита и спандрела (владелец
    17.11.2026: «вдруг я хочу чарджить за периметр»; «каждый сервис —
    самодостаточный айтем»). Площадь — коммерческая, как у стекла и в Spiel
    (стороны вверх до дюйма, вверх до десятой ft²), не меньше минимума
    карточки или числа заказа по макапу. Периметр — как у материалов. */
 const base=a&&a.valid?a.rounded:area;
 seq.forEach(function(k){
  const isFrit=k.indexOf('frit:')===0,table=isFrit?'fritProduct':'spandrelProduct';
  const g=isFrit?frit[k]:spandrel[k];
  const prod=mdById(table,g.id),lp=prod?salesPriceListFor('item:'+table+':'+prod.id,undefined,salesOrderCustomerId(order)):null;
  const unit=prod?salesGlazeUnit(salesItemSaleRules(table,prod,'sqft',order).unit):'sqft';
  let per;
  if(unit==='inch')per=a&&a.valid?a.perimeterIn:0;
  else if(unit==='each')per=1;
  else{const min=prod?salesOrderMinFor(order,m.id,table+':'+prod.id,()=>prod.minAreaFt2==null?null:prod.minAreaFt2).value:null;per=Math.max(base,min||0);}
  rows.push(salesChargeRow(
   'GLAZE:'+k,
   (prod?(prod.name||prod.code):(isFrit?'Frit':'Spandrel'))+(g.qty>1?' × '+g.qty+' glass layers':''),
   +(per*g.qty).toFixed(4),unit==='inch'?'in':unit==='each'?'pc':'ft²',
   lp?lp.price:(prod&&prod.salePrice!=null)?prod.salePrice:null,
   'Makeup',lp?lp.listId:'',prod&&prod.workId||''));
 });
 return rows;
}
/* Фрит и спандрел продаются за ft², погонный дюйм периметра или штуку на
   лайт: строки начислений знают только ft², in и pc. */
const SALES_GLAZE_UNITS=['sqft','inch','each'];
function salesGlazeUnit(u){return SALES_GLAZE_UNITS.includes(u)?u:'sqft';}
/* Площадь строки: у фигурной детали её считает Shape, у прямоугольной она
   выводится из габаритов. Начисления за остекление нужны в обоих случаях —
   фрит наносят и на прямоугольник, у которого никакого Shape нет. */
function salesLineAreaFt2(line,order){
 const s=salesLineUnitShape(line,order);
 if(s){const r=ShapeModule.compute(s);if(r&&(r.valid||r.externalFile&&r.sourceValid))return r.area/144;}
 const w=(+(line&&line.width16)||0)/16,h=(+(line&&line.height16)||0)/16;
  return (w>0&&h>0)?(w*h)/144:0;
}
/* Коммерческие надбавки юнита появляются автоматически из уже выбранного
   Makeup / Shape. Triple есть в исходном прайсе как flat each, но без ставки:
   показываем строку честно как Rate required, пока владелец не задаст цену.
   Shape Unit имеет подтверждённую ставку и считается по габаритной billable
   area. Простой Rectangle не является фигурной единицей; внешний DXF является. */
function salesUnitSurchargeRows(line,shape,order){
  order=salesOrderArg(order);
  const rows=[],m=line&&order?salesMakeupById(order,line.makeupId):null;
  /* Triple is a percentage of the finished unit, calculated in line-metrics. */
  /* Shape Unit — надбавка за сборку фигурного стеклопакета. Отдельный Single
     Lite оплачивает свою геометрию и обработки, но не является DGU/TGU. */
  if(shape&&m&&(m.unitType==='double'||m.unitType==='triple')&&(shape.type!=='rectangle'||shapeIsDxfSource(shape))){
    const r=ShapeModule.compute(shape),raw=r&&+r.billableArea;
    const area=salesLineAreas(line,order).billable;
    if(area>0)rows.push(salesChargeRow('SURCHARGE:shape-unit','Shape Unit',+area.toFixed(4),'ft²',salesCatalogRate('shapeUnit',salesPricingFor({},order)),'Shape surcharge'));
  }
  /* Step Unit — лайты юнита разного размера (sales/step-unit). Ставка из прайса
     (сейчас 0), количество — по единице строки прайса. */
  const step=shape&&typeof salesShapeStepInfo==='function'?salesShapeStepInfo(shape,line,order):null;
  if(step&&step.step){
    const rate=salesServiceRateRow('stepUnit'),unit=(rate&&rate.unit)||'pc',qty=salesStepUnitQty(step,line,order,unit);
    if(qty>0)rows.push(salesChargeRow('SURCHARGE:step-unit','Step Unit',+qty.toFixed(4),unit,salesCatalogRate('stepUnit',salesPricingFor({},order)),'Step unit · '+salesStepSealLabel(shape)));
  }
  return rows;
}
/* МЁРТВАЯ ВЕТКА. Рабочая версия — в sales/service-sets.js: манифест грузит её
   позже, и присваивание перекрывает это объявление. Эта копия не знает про
   лайты и плиты, поэтому правки счёта идут ТОЛЬКО туда. Удаление вынесено
   отдельной задачей: тронуть её здесь — значит смешать два несвязанных
   изменения в одном коммите. */
function salesLineChargeRowsRaw(line){
 const rows=[];
 salesGlazingChargeRows(line,salesLineAreaFt2(line)).forEach(function(row){rows.push(row);});
 const s=salesShapeByRef(line&&line.shapeRef);if(!s)return rows.filter(x=>x.basis>0);const r=ShapeModule.compute(s),ctx=salesPricingThickness(line),items=Array.isArray(s.manufacturingItems)?s.manufacturingItems:[];
 salesManufacturingChargeRows(items,ctx).forEach(function(row){rows.push(row);});
 salesSurfaceMarkChargeRows(s.features,ctx,r&&r.valid?r.area/144:0,r&&r.valid?salesShapePerimeterIn(r):0).forEach(function(row){rows.push(row);});
 if(r&&r.valid){(r.edges||[]).forEach(function(g){(shapeEdgeOps(s,g.id)||[]).forEach(function(op){let id='',label=op.type,rate=null;if(op.type==='Rough Arris'){id='roughArris';rate=salesCatalogRate(id,ctx);}else if(op.type==='Flat Polish'){id='flatPolish';rate=salesCatalogRate(id,ctx);}else if(op.type==='CNC Shape Polish'){id='cncShapePolish';rate=salesCatalogRate(id,ctx);}else if(op.type==='Mitering'){id='miter';label='Mitering';rate=salesCatalogRate('miter',ctx);}else if(op.type==='Beveling'){id='bevel:'+String(op.width||'');label='Beveling '+String(op.width||'');rate=null;}else return;const key='EDGE:'+id+':'+salesRateBandKey(SALES_ROUTE_EDGE_OP[op.type]||id,ctx),found=rows.find(x=>x.key===key);if(found)found.basis+=g.length;else rows.push(salesChargeRow(key,label,g.length,'in',rate,'Edge Processing'));});});
  const radiusCount=(s.features||[]).filter(f=>f.type==='radius'&&inch(f.radius)>0).length;if(radiusCount)rows.push(salesChargeRow('FEATURE:radius:'+salesRateBandKey('radiusCorner',ctx),'Radius Corner',radiusCount,'pc',salesCatalogRate('radiusCorner',ctx),'Shape feature'));
  const cutoutCount=(s.features||[]).filter(f=>f.type==='cutout').length;if(cutoutCount)rows.push(salesChargeRow('FEATURE:cutout:'+salesRateBandKey('cutout',ctx),'Cutout',cutoutCount,'pc',null,'Shape feature'));
  /* Нотч — работа, а не геометрия: контур раскроя от него не меняется, но угол
     кто-то должен вырезать и обработать. Ставка за штуку. */
  salesNotchChargeRows(s,ctx).forEach(function(row){rows.push(row);});
 }
 return rows.filter(x=>x.basis>0);
}
/* Округление количества и минимальная сумма — из карточки работы (этап 4,
   часть 2), на юнит. Замораживаются в заказе на Save, как ставка. */
function salesLineChargeRows(line,order){order=salesOrderArg(order);return readLine('charges',line,order,()=>salesLineChargeRowsLive(line,order));}
function salesLineChargeRowsLive(line,order){
 return salesLineChargeRowsRaw(line,undefined,order).map(row=>{
  if(!row.svc)return row;
  const w=salesServiceRateRow(row.svc);
  const step=salesBook('svcRound:'+row.svc,()=>w&&w.roundTo||null,order),min=salesBook('svcMin:'+row.svc,()=>w&&w.minCharge||null,order);
  if(!(step>0)&&!(min>0))return row;
  const out=Object.assign({},row);
  if(step>0)out.basis=+(Math.ceil(row.basis/step-1e-9)*step).toFixed(4);
  if(min>0)out.minCharge=min;
  return out;
 });
}
/* Сумма строки начисления за один юнит: количество × ставка, не меньше
   минимальной суммы работы. */
function salesChargeUnitAmount(row,rate){return rate==null?null:Math.max(row.basis*rate,row.minCharge||0);}
/* Работа с чертежа убирается в окне сервисов строки (владелец, 08.11.2026):
   уходит и из цены, и с чертежа ЭТОЙ строки. Какие элементы формы дают строку
   начисления, решает сам расчёт: элемент убран — количество по ключу
   уменьшилось. Второго описания ключей всех видов работ нет. Форма строки
   своя — правится она; общая с другой строкой или из библиотеки — строке
   делается своя копия, остальные строки не меняются. Работа уходит и со своих
   форм стёкол (Own shape, 22.12.2026). */
/* Кромка приходит из обработки кромок формы (окно Edgework) или базовой кромки
   стекла — её убирает salesRemoveEdgeCharge ниже. */
function salesShapeChargeRemovable(key){return /^(MI|FEATURE):/.test(String(key||''));}
/* Где искать элементы работы — по виду ключа: метки (отверстия, фурнитура) —
   в метках, нотч — в углах фигуры, остальное с чертежа — в его элементах. */
function salesShapeElements(def,key){
 const out=[],kind=String(key).split(':')[0];
 if(kind==='FEATURE'&&/^(notch-|half-|hw-|cutout)/.test(String(key).split(':')[1]))Object.keys(def.foundWorks||{}).forEach(k=>out.push({found:k}));
 if(kind==='MI')(def.manufacturingItems||[]).forEach(x=>out.push({list:def.manufacturingItems,item:x}));
 else if(/^FEATURE:notch-/.test(key)){const m=def.smart;if(m&&m.corners)Object.keys(m.corners).forEach(k=>{if(m.corners[k]&&m.corners[k]!=='none')out.push({corner:k,smart:m});});}
 else (def.features||[]).forEach(x=>out.push({list:def.features,item:x}));
 return out;
}
function salesRemoveShapeCharge(lineId,key){
 const line=(soDraft&&soDraft.lines||[]).find(l=>l.id===lineId);
 if(!line||!salesShapeChargeRemovable(key)||salesLockedLineGuard(line))return false;
 if(!salesShapeByRef(line.shapeRef))return false;
 let done=false;
 salesLineShapeTargets(line).forEach(x=>{
  const draft=JSON.parse(JSON.stringify(x.shape)),basis=()=>{
   if(x.lite!=null)salesLiteDraft={lineId:line.id,liteIndex:x.lite,shape:draft};
   try{const r=salesLineChargeRowsRaw(line,x.lite==null?draft:salesShapeByRef(line.shapeRef)).find(y=>y.key===key);return r?r.basis:0;}finally{salesLiteDraft=null;}
  };
  let left=basis(),n=0;if(!(left>0))return;
  salesShapeElements(draft,key).forEach(e=>{
   if(!(left>0))return;
   let undo;
   /* Убрали с чертежа клиента — «не нужно», как × в рамке Found: Save больше не спрашивает (аудит 23.12.2026, №14). */
   if(e.found){const was=draft.foundWorks[e.found];draft.foundWorks[e.found]='skip';undo=()=>{draft.foundWorks[e.found]=was;};}
   else if(e.smart){const was=e.smart.corners[e.corner];e.smart.corners[e.corner]='none';undo=()=>{e.smart.corners[e.corner]=was;};}
   else{const i=e.list.indexOf(e.item);e.list.splice(i,1);undo=()=>{e.list.splice(i,0,e.item);};}
   const now=basis();if(now<left-1e-9){left=now;n++;}else undo();
  });
  if(n){salesPutLineShape(line,x.shape,draft,key,x.lite);done=true;}
 });
 if(!done)return false;
 touch();render();return true;
}
/* Формы строки, с которых снимают работу: общая и своя у стёкол, где она есть. */
function salesLineShapeTargets(line){
 return [{shape:salesShapeByRef(line.shapeRef),lite:null}].concat(salesLineLites(line,soDraft).map(l=>({shape:salesLineLiteShape(line,l.index),lite:l.index}))).filter(x=>x.shape);
}
/* Правленая копия формы — в форму строки: своя форма правится на месте, общая с
   другими строками или заказами — копируется в новую форму этой строки. lite —
   своя форма этого стекла, без него — форма строки. */
function salesPutLineShape(line,s,draft,key,lite){
 const others=(DB.salesOrder||[]).some(o=>o.id!==soDraft.id&&(o.lines||[]).some(l=>l.shapeRef&&l.shapeRef.id===s.id))||soDraft.lines.some(l=>l!==line&&l.shapeRef&&l.shapeRef.id===s.id);
 draft.revision=Math.max(0,Math.floor(+s.revision||0))+1;
 if(s.ownerLineId===line.id&&!others){const i=DB.shapeDef.findIndex(x=>x.id===s.id);DB.shapeDef[i]=normalizeShapeDef(draft);}
 else{const fresh=newShapeDef(draft.type||'rectangle');draft.id=fresh.id;draft.revision=0;draft.ownerLineId=line.id;
  draft.name=(soDraft.businessNumber||'SO')+' · '+(line.mark||('Line '+(soDraft.lines.indexOf(line)+1)))+(lite==null?'':' · Lite '+(lite+1));DB.shapeDef.push(normalizeShapeDef(draft));}
 const ref=normalizeShapeRef({id:draft.id,revision:draft.revision});
 if(lite==null)line.shapeRef=ref;else line.liteShapes[String(lite)]=ref;
 if(line.chargePricing)delete line.chargePricing[key];
}
/* × у кромки в окне Services (владелец, 26.11.2026: «такие сервисы нельзя
   удалить — почему?»; × = работы нет совсем). С каждой кромки, где стоит эта
   работа, она снимается; арис и полировка (основная обработка) снятые —
   Clean cut: базовая кромка стекла на кромку не встаёт, строки в счёте нет,
   станции кромки стекло не видят. Митра и фацет просто снимаются. */
/* Калёное (HS / FT) с Clean cut: кромку перед печью обрабатывают обязательно —
   предупредить, но сохранить (владелец, 26.11.2026). Снимок кромки считается
   только у строк, где Clean cut есть. */
function salesCleanCutWarnings(order){
 const out=[];
 (order&&order.lines||[]).forEach((line,li)=>{
  const s=salesShapeByRef(line.shapeRef);if(!s||!(s.edgeClean||[]).length)return;
  const m=salesMakeupById(order,line.makeupId);if(!m)return;
  const snap=salesEffectiveProductionSnapshot(line,s,order);
  (snap.lites||[]).forEach(lv=>{
   const p=(m.panes||[])[lv.index],specs=p&&p.category==='laminated'?['outer','m1','m2','inner'].map(k=>p.laminated&&p.laminated[k]).filter(Boolean):[p];
   if(!specs.some(x=>x&&(x.heatTreatmentId==='HT-FT'||x.heatTreatmentId==='HT-HS')))return;
   const n=(lv.groups||[]).filter(g=>g.source==='Clean cut').length;
   if(n)out.push('Line '+(li+1)+' · '+(lv.label||'Lite '+(lv.index+1))+': heat-treated glass, '+n+(n===1?' edge':' edges')+' without edgework (Clean cut).');
  });
 });
 return out;
}
function salesEdgeChargeRemovable(key){return /^EDGE:/.test(String(key||''));}
function salesRemoveEdgeCharge(lineId,key){
 const line=(soDraft&&soDraft.lines||[]).find(l=>l.id===lineId);
 if(!line||!salesEdgeChargeRemovable(key)||salesLockedLineGuard(line))return false;
 const s=salesShapeByRef(line.shapeRef)||salesEnsureLineShape(line);if(!s)return false;
 const snap=salesEffectiveProductionSnapshot(line,s,soDraft);if(!snap.valid)return false;
 const ctx=salesPricingFor({},soDraft),hit=op=>{const m=salesEdgeChargeMetaForServiceSet(op,ctx);return !!m&&String(key).indexOf('EDGE:'+m.id+':')===0;};
 const views=snap.lites&&snap.lites.length?snap.lites:[{groups:snap.groups}];
 const drop=(store,ids,type)=>{if(!store)return;ids.forEach(id=>{if(!store[id])return;store[id]=store[id].filter(op=>op&&op.type!==type);if(!store[id].length)delete store[id];});};
 let done=false;
 salesLineShapeTargets(line).forEach(x=>{
  const found=[],edges=x.lite==null?snap.groups||[]:salesShapePhysicalEdges(x.shape);
  views.filter(lv=>x.lite==null?!lv.ownShape:lv.ownShape&&lv.index===x.lite).forEach(lv=>(lv.groups||[]).forEach(g=>(g.ops||[]).forEach(op=>{if(hit(op)&&!found.some(f=>f.id===g.id&&f.type===op.type))found.push({id:g.id,type:op.type});})));
  if(!found.length)return;
  const draft=JSON.parse(JSON.stringify(x.shape)),clean=(draft.edgeClean||[]).slice();
  found.forEach(f=>{
   const g=edges.find(y=>y.id===f.id),ids=[f.id].concat(g&&g.parentEdges||[]);
   drop(draft.edgeOps,ids,f.type);Object.keys(draft.lites||{}).forEach(k=>drop(draft.lites[k]&&draft.lites[k].edgeOps,ids,f.type));
   if(SHAPE_PRIMARY_FINISHES.indexOf(f.type)>=0&&clean.indexOf(f.id)<0)clean.push(f.id);
  });
  if(clean.length)draft.edgeClean=clean;
  salesPutLineShape(line,x.shape,draft,key,x.lite);done=true;
 });
 if(!done)return false;
 touch();render();return true;
}
function salesChargeGroupKey(row){
 const p=String(row&&row.key||'').split(':');if(p[0]==='MI'){if(p[1]==='hole')return 'MI:hole:'+(p[2]||'unpriced');return 'MI:'+(p[1]||'');}
 /* Лами-полировка за N панелей — своя ставка за дюйм, своя группа цены заказа. */
 if(p[0]==='EDGE'){if(p[1]==='bevel')return 'EDGE:bevel:'+(p[2]||'');const x=/x\d+$/.exec(p[2]||'');return 'EDGE:'+(p[1]||'')+(x?':'+x[0]:'');}
 if(p[0]==='FEATURE')return 'FEATURE:'+(p[1]||'');
 /* Добавленный руками сервис (sales/extra-services): группа — до «|». */
 if(p[0]==='EXTRA')return String(row.key).split('|')[0];
 return String(row&&row.key||'');
}
function salesOrderChargePricingRecord(row,order){order=salesOrderArg(order);const map=order&&order.servicePricing&&typeof order.servicePricing==='object'?order.servicePricing:{},r=map[salesChargeGroupKey(row)]||null;return r&&r.orderRate!=null?r.orderRate:null;}
/* Работа новой строки, которая в сохранённом заказе уже есть, — по цене заказа, как у соседней строки: стекло и так шло по снимку
   заказа, а кромка — по сегодняшней (владелец, 22.12.2026: «По ценам заказа. Один заказ — одни цены»). Работы, которой в заказе
   не было, — сегодняшняя; всё на сегодня ставит Update prices. Muntin — только при том же Count by: там ставка за другую меру. */
function salesChargeOfOrder(line,row,order){
 const o=salesOrderArg(order);if(!o||!o.priceBook)return null;
 for(const l of o.lines||[]){
  if(l===line||l.id===line.id)continue;const rec=l.chargePricing&&l.chargePricing[row.key];
  if(rec&&rec.catalogRate!=null&&(row.key!=='MUNTIN:section'||salesMuntinLineBy(l)===salesMuntinLineBy(line)))return {catalogRate:rec.catalogRate,from:rec.from||''};
 }
 return null;
}
function salesChargePricingState(line,row,order){
 const map=line.chargePricing&&typeof line.chargePricing==='object'?line.chargePricing:{},saved=Object.prototype.hasOwnProperty.call(map,row.key)?map[row.key]:null;
 /* Once an order is saved, even a missing catalog rate is a snapshot. Do not let
    a future catalog edit silently reprice an old order. */
 const mate=saved?null:salesChargeOfOrder(line,row,order),catalog=saved?saved.catalogRate:mate?mate.catalogRate:row.catalogRate,from=saved?saved.from||'':mate?mate.from:row.from||'',lineRate=saved&&saved.orderRate!=null?saved.orderRate:null,orderRate=salesOrderChargePricingRecord(row,order);
 const effective=lineRate!=null?lineRate:(orderRate!=null?orderRate:catalog),origin=lineRate!=null?'line':(orderRate!=null?'order':(catalog!=null?(from?'list':'catalog'):'missing'));
 return {catalogRate:catalog,orderRate:orderRate,lineRate:lineRate,effectiveRate:effective,manual:lineRate!=null,origin:origin,from:from,missing:effective==null};
}
function salesEnsureChargePricing(line,row){if(!line.chargePricing||typeof line.chargePricing!=='object')line.chargePricing={};if(!line.chargePricing[row.key]){const r=salesChargeOfOrder(line,row)||row;line.chargePricing[row.key]=Object.assign({catalogRate:r.catalogRate==null?null:r.catalogRate,orderRate:null},r.from?{from:r.from}:{},salesMuntinByOf(line,row.key));}return line.chargePricing[row.key];}
function salesEnsureOrderServicePricing(){if(!soDraft.servicePricing||typeof soDraft.servicePricing!=='object')soDraft.servicePricing={};return soDraft.servicePricing;}
function salesSnapshotAllChargePricing(){if(!soDraft)return;(soDraft.lines||[]).forEach(function(line){salesLineChargeRows(line).forEach(function(row){salesEnsureChargePricing(line,row);});});}
function salesSetChargeOrderRate(lineId,key,v){const line=(soDraft.lines||[]).find(x=>x.id===lineId);if(!line)return;const row=salesLineChargeRows(line).find(x=>x.key===key);if(!row)return;const rec=salesEnsureChargePricing(line,row),txt=String(v==null?'':v).trim();if(txt===''){rec.orderRate=null;render();return;}const n=Number(txt);if(!Number.isFinite(n)||n<0){alert('Enter a valid non-negative line rate.');render();return;}rec.orderRate=Math.round(n*10000)/10000;render();}
function salesResetChargeRate(lineId,key){const line=(soDraft.lines||[]).find(x=>x.id===lineId);if(!line)return;const row=salesLineChargeRows(line).find(x=>x.key===key);if(!row)return;if(!line.chargePricing||typeof line.chargePricing!=='object')line.chargePricing={};const saved=Object.prototype.hasOwnProperty.call(line.chargePricing,key)?line.chargePricing[key]:null;line.chargePricing[key]=Object.assign({catalogRate:saved?saved.catalogRate:(row.catalogRate==null?null:row.catalogRate),orderRate:null},salesMuntinByOf(line,key));render();}
function salesSetOrderGroupRate(groupKey,v){
 const txt=String(v==null?'':v).trim(),map=salesEnsureOrderServicePricing();if(txt===''){delete map[groupKey];render();return;}const n=Number(txt);if(!Number.isFinite(n)||n<0){alert('Enter a valid non-negative order-wide rate.');render();return;}map[groupKey]={catalogRate:null,orderRate:Math.round(n*10000)/10000};
 /* A bulk order-rate edit means "all of this service". Clear old line exceptions
    for the same service; a specific line can be overridden again afterwards. */
 (soDraft.lines||[]).forEach(function(line){salesLineChargeRows(line).forEach(function(row){if(salesChargeGroupKey(row)!==groupKey)return;const rec=salesEnsureChargePricing(line,row);rec.orderRate=null;});});render();
}
function salesResetOrderGroupRate(groupKey){const map=salesEnsureOrderServicePricing();delete map[groupKey];(soDraft.lines||[]).forEach(function(line){salesLineChargeRows(line).forEach(function(row){if(salesChargeGroupKey(row)!==groupKey)return;const rec=salesEnsureChargePricing(line,row);rec.orderRate=null;});});render();}
function salesChargeUnitValue(value,unit){
  if(unit==='pc')return String(+value||0)+' pc';
  if(unit==='ft²'||unit==='ft')return Number(value||0).toFixed(2)+' '+unit;
  return dimIn(value);
}
function salesChargeBasisText(row,line){const q=salesPositiveInt(line.qty,1),total=row.basis*q,one=salesChargeUnitValue(row.basis,row.unit);return one+(q>1?' × '+q+' = '+salesChargeUnitValue(total,row.unit):'')+(row.minCharge?' · min '+row.minCharge.toFixed(2)+' / unit':'');}
function salesRateText(v,unit,currency){return v==null?'—':Number(v).toFixed(2)+' '+currency+'/'+(['pc','ft²','ft'].includes(unit)?unit:'in');}
function salesLinePricingSummary(line,order){order=salesOrderArg(order);return readLine('services',line,order,()=>salesLinePricingLive(line,order));}
function salesLinePricingLive(line,order){const rows=salesLineChargeRows(line,order),q=salesPositiveInt(line.qty,1);let total=0,unpriced=0;rows.forEach(function(row){const st=salesChargePricingState(line,row,order);if(st.effectiveRate==null)unpriced++;else total+=salesChargeUnitAmount(row,st.effectiveRate)*q;});return {total:total,unpriced:unpriced,charges:rows.length,complete:unpriced===0,rows:rows};}
function salesOrderPricingSummary(){return (soDraft&&soDraft.lines||[]).reduce(function(a,l){const s=salesLinePricingSummary(l);a.total+=s.total;a.unpriced+=s.unpriced;a.charges+=s.charges;return a;},{total:0,unpriced:0,charges:0});}
function salesOpenLineServices(id){soServiceLineId=id;soServiceOrderOpen=false;soExtraForm=null;render();}
function salesOpenOrderServices(){soServiceLineId=null;soServiceOrderOpen=true;soExtraForm=null;render();}
function salesCloseServices(){soServiceLineId=null;soServiceOrderOpen=false;soExtraForm=null;render();}
/* Короткий код строки на кнопке Services — по виду работы из ключа строки (EDGE:flatPolish:…, FEATURE:notch-cnc:…,
   MUNTIN:section), а не по подписи: подпись читают люди, её переименовывают, а при разной толщине к ней дописывается
   «· 6 mm» — код терялся («FLAT POL» вместо POLI; аудит 15.12.2026). Работы из Data без своего кода — по имени, как раньше. */
const SALES_CHARGE_SHORT={'MI:hole':'HOLE','MI:clamp':'CLMP','MI:hinge':'HNG',
 'EDGE:flatPolish':'POLI','EDGE:roughArris':'ARRIS','EDGE:cncShapePolish':'CNC POL','EDGE:lamiPolish':'LAMPOL',
 'EDGE:cncLamiPolish':'CNC LAMI','EDGE:miter':'MITER','FEATURE:radius':'RAD','FEATURE:cutout':'CUT',
 'FEATURE:notch-hand':'NOTCH','FEATURE:notch-cnc':'NOTCH','MUNTIN:section':'MUNTIN','MUNTIN:misfit':'MUNTIN',
 'SURCHARGE:shape-unit':'SHAPE'};
function salesChargeShortLabel(row){
 /* Короткий код вида берётся из справочника по ключу строки: у добавленного
    владельцем вида имени в этом коде нет и быть не может. */
 const kp=String(row.key||'').split(':');
 if(kp[0]==='MI'&&kp[1]&&kp[1]!=='hole'&&hardwareKindIsKnown(kp[1]))return hardwareKindShort(kp[1]);
 const code=SALES_CHARGE_SHORT[kp[0]+':'+kp[1]]||(/^half-/.test(kp[1])?'HALF HOLE':/^hw-/.test(kp[1])?hardwareKindShort(kp[1].slice(3)):'');
 if(code)return code;
 return String(row.label||'').slice(0,8).toUpperCase();
}
function salesLineServicesSummary(line){
 const rows=salesLineChargeRows(line),adjustments=salesLineCommercialAdjustments(line,soDraft),q=salesPositiveInt(line.qty,1),currency=soDraft.currency||'CAD';
 if(!rows.length&&!adjustments.length)return `<button type='button' class='line-services-btn empty' ${onAct('click',salesOpenLineServices,String(line.id??''))}><span>—</span><small>Services</small></button>`;
 const summary=salesLinePricingSummary(line),items=rows.map(function(r){const n=r.basis*q;return `<span>${esc(salesChargeShortLabel(r))}×${esc(salesChargeUnitValue(n,r.unit))}</span>`;}).concat(adjustments.map(function(a){return `<span class="commercial">${esc(a.label)} +${esc(a.percent)}%</span>`;})),chips=items.slice(0,3).join(''),more=items.length>3?`<i>+${items.length-3}</i>`:'',adjustmentTotal=adjustments.every(a=>a.complete)?salesMoney(adjustments.reduce((n,a)=>n+a.lineAmount,0)):null;
 return `<button type='button' class='line-services-btn${summary.unpriced||adjustments.some(a=>!a.complete)?' incomplete':''}' ${onAct('click',salesOpenLineServices,String(line.id??''))}><span class='line-services-chips'>${chips}${more}</span><span class='line-services-money'><b>${summary.total.toFixed(2)} ${esc(currency)}</b>${adjustments.length?`<small class="commercial-total">${adjustmentTotal==null?'surcharge —':'+'+adjustmentTotal.toFixed(2)+' surcharge'}</small>`:(summary.unpriced?`<small><span data-raw>${summary.unpriced}</span> <span>unpriced</span></small>`:'')}</span></button>`;
}
function salesOrderChargeGroups(){
 const groups=Object.create(null);(soDraft.lines||[]).forEach(function(line,lineIndex){salesLineChargeRows(line).forEach(function(row){const gk=salesChargeGroupKey(row),q=salesPositiveInt(line.qty,1);if(!groups[gk])groups[gk]={key:gk,label:row.label,unit:row.unit,entries:[],basis:0,catalogRates:[]};const g=groups[gk],st=salesChargePricingState(line,row),basis=row.basis*q;g.entries.push({line:line,lineIndex:lineIndex,row:row,state:st,basis:basis,q:q});g.basis+=basis;if(st.catalogRate!=null&&!g.catalogRates.includes(st.catalogRate))g.catalogRates.push(st.catalogRate);});});
 return Object.keys(groups).map(function(k){const g=groups[k];g.catalogRates.sort(function(a,b){return a-b;});g.orderRate=(soDraft.servicePricing&&soDraft.servicePricing[k]&&soDraft.servicePricing[k].orderRate!=null)?soDraft.servicePricing[k].orderRate:null;g.lineOverrides=g.entries.filter(function(e){return e.state.lineRate!=null;}).length;g.unpriced=g.entries.filter(function(e){return e.state.effectiveRate==null;}).length;g.total=g.entries.reduce(function(n,e){return n+(e.state.effectiveRate==null?0:salesChargeUnitAmount(e.row,e.state.effectiveRate)*e.q);},0);return g;});
}
function salesOrderGroupBasisText(g){return salesChargeUnitValue(g.basis,g.unit);}
function salesOrderGroupCatalogText(g,currency){if(!g.catalogRates.length)return '—';if(g.catalogRates.length===1)return salesRateText(g.catalogRates[0],g.unit,currency);return g.catalogRates.map(function(x){return Number(x).toFixed(2);}).join(' / ')+' '+currency+'/'+(['pc','ft²','ft'].includes(g.unit)?g.unit:'in');}

/* Фигура строки — на отрисовку один указатель «номер → фигура» (erp/read-scope):
   Finance спрашивает её для каждой строки каждого заказа (задание «База», П2). */
function salesShapeByRef(ref){
 if(!ref||!ref.id)return null;
 if(readOn())return readMemo('shapeById',[DB.shapeDef],()=>{const m=new Map();DB.shapeDef.forEach(s=>{if(s&&!m.has(s.id))m.set(s.id,s);});return m;}).get(ref.id)||null;
 return DB.shapeDef.find(s=>s.id===ref.id)||null;
}
/* Деления этой строки: раскладка живёт в её форме, поэтому соседние строки с
   тем же makeup остаются без бара и без цены. */
function salesMuntinSections(line){return salesMuntinSectionsOf(salesLineMuntin(line));}
function salesMuntinChargeRows(line,order){
 const by=salesMuntinLineBy(line),n=salesMuntinQtyOf(salesLineMuntin(line),line&&salesShapeByRef(line.shapeRef),by);
 if(!salesLineAllowsMuntin(line,order))return [];
 /* Бары не влезли (сменили размер, Prairie): длины нет — строка без ставки, Total неполный, а не молча без Muntin. */
 if(!n&&by==='length'&&salesMuntinMisfit(line))return [salesChargeRow('MUNTIN:misfit','Muntin does not fit',1,'pc',null,'Shape','','')];
 if(!n)return [];
 /* Ключ строки прежний (MUNTIN:section): ручная ставка заказа и отчёты по нему. */
 return [salesChargeRow('MUNTIN:section',SALES_MUNTIN_LABEL[by],n,by==='length'?'ft':'pc',salesMuntinCatalogRate(order,line),'Shape')];
}
/* Раскладка задана, а на этом размере её не построить: на чертеже баров нет. 2D sketch и DXF — тоже (compute() у них valid:false). */
function salesMuntinMisfit(line){
 const m=salesLineMuntin(line);if(!m||!(m.verticalBars||m.horizontalBars))return false;
 const s=salesShapeByRef(line.shapeRef),r=s&&ShapeModule.compute(s);return !!(r&&(r.valid||r.sourceValid))&&!shapeMuntinGeoFor(s);
}
function salesMuntinWarnings(order){
 return (order.lines||[]).map((l,i)=>salesLineAllowsMuntin(l,order)&&salesMuntinMisfit(l)?'Line '+(i+1)+': the muntin bars do not fit '+(salesDimFrom16(l.width16)||'?')+' × '+(salesDimFrom16(l.height16)||'?')+'″ — no bars on the drawing.':'').filter(Boolean);
}
const SALES_MUNTIN_LABEL={sections:'Muntin sections',length:'Muntin bar length',bars:'Muntin bars',unit:'Muntin'};
/* Форма с баром на одиночном стекле: бару там физически негде стоять. */
function salesLineMuntinMisapplied(line,order){return !!salesLineMuntin(line)&&!salesLineAllowsMuntin(line,order);}
/* Edge-processing allowance belongs to the glass selected in the line's Makeup,
   not to a manually entered Shape thickness. The Shape editor keeps the legacy
   schema field only as an internal calculation input so old saved definitions and
   v4.5 fingerprints remain compatible. */
function salesLineGlassThicknesses(line,order,on){
 order=salesOrderArg(order);
 const m=line&&order?salesMakeupById(order,line.makeupId):null,out=[];if(!m)return out;
 (m.panes||[]).forEach((p,i)=>{
  if(on&&!on(i))return;
  salesPanePlies(p).forEach(ply=>{if(Number.isFinite(ply.mm)&&ply.mm>0&&out.indexOf(ply.mm)<0)out.push(ply.mm);});
 });
 return out.sort((a,b)=>a-b);
}
/* Толщина для припуска в редакторе формы. Раньше пакет из разных стёкол
   проваливал редактор целиком («Glass thickness … must come from the selected
   Sales Makeup»): одной безопасной толщины у такого юнита не было. Теперь есть —
   каждый лайт считается со своей, поэтому:
   · открыта форма конкретного лайта → берём толщину ЭТОГО стекла;
   · открыта общая форма → берём самое толстое из стёкол, которые на ней живут:
     предпросмотр показывает худший случай припуска, а настоящий рез всё равно
     считается по каждому лайту отдельно.
   Закрываемся только когда толщины нет вообще. */
function salesApplyLineGlassThicknessToShape(line,shape,liteIndex,order){
 if(!shape)return null;
 const lites=salesLineLites(line,order);
 /* Ламинат режут и ломают по плите: в форме его толщина — плиты (бордер и припуск, владелец 04.12.2026). */
 const cutMm=function(l){return l.laminated&&+l.allowanceMm>0?+l.allowanceMm:+l.thicknessMm;};
 if(liteIndex!=null){
  const one=lites.find(function(l){return l.index===liteIndex;});
  if(one&&cutMm(one)>0){shape.thickness=String(cutMm(one));return cutMm(one);}
 }
 const values=salesLineGlassThicknesses(line,order);
 if(values.length===1){shape.thickness=String(values[0]);return values[0];}
 const shared=lites.filter(function(l){return !salesLineLiteShape(line,l.index);}).map(cutMm).filter(function(v){return v>0;});
 const pool=shared.length?shared:values.filter(function(v){return +v>0;});
 if(pool.length){const mx=Math.max.apply(null,pool);shape.thickness=String(mx);return mx;}
 shape.thickness='';
 return null;
}
function salesShapeRefFrom(s){const r=s&&ShapeModule.compute(s),ready=r&&(r.valid||(r.externalFile&&r.sourceValid));return s&&ready?{id:s.id,revision:s.revision||0,fingerprint:r.fingerprint||''}:{id:'',revision:null,fingerprint:''};}
function salesSyncLineFromShape(line,s){const r=s&&ShapeModule.compute(s),external=r&&r.externalFile&&r.sourceValid;if(!r||(!r.valid&&!external))return false;line.width16=Math.round(r.width*16);line.height16=Math.round(r.height*16);line.shapeRef=salesShapeRefFrom(s);return true;}
/* ---------- Геометрия строки: всегда настоящий прямоугольник ----------
   Раньше строка без формы считалась «неявным прямоугольником» — отдельной
   веткой расчёта, у которой кромки не было в принципе. Из-за этого кромку
   приходилось держать в Edgework Set, а он спорил с формой и переживал её
   смену. Теперь у строки с размерами появляется НАСТОЯЩАЯ форма-прямоугольник,
   кромка живёт на ней, и менять её можно там же, где и всю геометрию.

   Форма принадлежит строке (`ownerLineId`): в библиотеку форм она не
   показывается и удаляется вместе со строкой. Пока форма остаётся
   прямоугольником, ХОЗЯИН РАЗМЕРОВ — строка: ввод в таблице и вставка из Excel
   пишут в форму. Как только форму превратили в скошенную, с вырезом или
   загрузили DXF — хозяином становится форма, а поля размера в строке
   блокируются, как и раньше. */
function salesShapeIsLineOwned(s){return !!(s&&s.ownerLineId);}
function salesShapeIsLineRect(s){
 return !!(salesShapeIsLineOwned(s)&&s.type==='rectangle'&&!(s.features||[]).length&&!shapeIsDxfSource(s));
}
function salesLineOwnsDimensions(line){
 const s=salesShapeByRef(line&&line.shapeRef);
 return !s||salesShapeIsLineRect(s);
}
function salesEnsureLineShape(line){
 if(!soDraft||!line)return null;
 const current=salesShapeByRef(line.shapeRef);
 if(current)return current;
 if(!(salesStoredDim16(line.width16)&&salesStoredDim16(line.height16)))return null;
 const def=newShapeDef('rectangle');
 def.name=(soDraft.businessNumber||'SO')+' · '+(line.mark||('Line '+((soDraft.lines||[]).indexOf(line)+1)));
 def.w=salesDimFrom16(line.width16);def.h=salesDimFrom16(line.height16);
 def.ownerLineId=line.id;
 salesApplyLineGlassThicknessToShape(line,def);
 const saved=normalizeShapeDef(def);
 DB.shapeDef.push(saved);
 line.shapeRef=normalizeShapeRef({id:saved.id,revision:saved.revision||0});
 return saved;
}
/* Размер правится в строке — форма обязана поехать следом, иначе рез посчитают
   по старой геометрии. */
function salesSyncShapeFromLine(line){
 const s=salesShapeByRef(line&&line.shapeRef);
 if(!salesShapeIsLineRect(s))return false;
 const w=salesDimFrom16(line.width16),h=salesDimFrom16(line.height16);
 if(!w||!h)return false;
 if(s.w===w&&s.h===h)return false;
 const was=JSON.parse(JSON.stringify(s));
 s.w=w;s.h=h;s.revision=Math.max(0,Math.floor(+s.revision||0))+1;
 line.shapeRef=normalizeShapeRef({id:s.id,revision:s.revision});
 salesLinesResized.add(line.id);salesLitesFollowShape(line,was,s);
 return true;
}
/* Размер или контур общей формы сменили — стекло со своей формой того же контура едет следом: его работы (отверстия, вырезы, метки)
   остаются на местах. До 22.12.2026 оно молча оставалось прежним: строка 16 × 80, а Lite 1 резался 15 × 79 1/2. Своя форма другого
   размера (ступенчатый юнит) — как ввели; работа не помещается в новый контур — тоже. Об этих Save спросит (salesLiteSizeWarnings). */
/* Форма строки и свои формы её стёкол — что пишется, когда меняют размер строки. */
function salesLineShapeIds(line){return [line.shapeRef].concat(Object.values(line.liteShapes||{})).map(r=>r&&r.id).filter(Boolean);}
const SALES_CONTOUR_KEYS=['type','w','h','params','polygon','smart','source'];
let salesLitesLeft=new Set(),salesLinesResized=new Set();
function salesContourKey(s){
 const points=s.type==='custom'||s.type==='polygon'?s.polygon:null,smart=s.type==='smart'?s.smart:null,file=shapeIsDxfSource(s)?s.source:null;
 return JSON.stringify([s.type,inch(s.w),inch(s.h),s.params||null,points||null,smart||null,file]);
}
/* Работы стекла: кромка и всё, что стоит на контуре. У общей фигуры — вместе с тем, что задано для этого стекла (lites). */
const SALES_LITE_WORKS=['edgeOps','edgeAllowances','edgeClean','safetyBorderEdges','manufacturingItems','features'];
function salesLiteWorks(s,index){const spec=index==null?{}:(s.lites||{})[String(index)]||{};return Object.fromEntries(SALES_LITE_WORKS.map(k=>[k,k==='edgeOps'?Object.assign({},s.edgeOps,spec.edgeOps):s[k]]));}
/* Контур из файла или 2D sketch держит отверстия точками, а кромки — номерами: новый контур под прежними работами ставил отверстие в другое
   место стекла, а полировку — на другую сторону (аудит 28.12.2026, рез №1). Фигуру только положили на другую кромку — своё стекло
   поворачивается тем же поворотом. Работы те же, что у общей, — берутся её новые. Иначе — null: стекло остаётся как было, Save скажет. */
function salesLiteFollowDrawn(own,was,now,index){
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),copy=x=>JSON.parse(JSON.stringify(x)),drawn=s=>shapeIsDxfSource(s)?ShapeModule.dxfTopologyFingerprint(shapeLayDrawnPreview(shapeNormalizeSource(s.source))):'';
 if(drawn(was)&&drawn(was)===drawn(now)&&now.source.lay){
  const def=normalizeShapeDef(copy(own)),lay=now.source.lay,r=shapeLaySet(def,lay.mode==='drawn'?'drawn':'edge',lay.edge);
  if(!r.ok)return null;def.source.lay.mode=lay.mode;return def;
 }
 if(!same(salesLiteWorks(own),salesLiteWorks(was,index)))return null;
 return Object.assign(copy(own),copy(salesLiteWorks(now,index)),copy({source:now.source,w:now.w,h:now.h,dims:now.dims,drawingLayout:now.drawingLayout}));
}
function salesLitesFollowShape(line,was,now){
 if(!was||!now||salesContourKey(was)===salesContourKey(now))return;
 const contour=JSON.parse(JSON.stringify(Object.fromEntries(SALES_CONTOUR_KEYS.map(k=>[k,now[k]]))));
 salesLineLites(line,soDraft).forEach(l=>{
  const own=salesLineLiteShape(line,l.index),mark=line.id+'|'+l.index;if(!own||salesContourKey(own)===salesContourKey(now))return;
  const follows=salesContourKey(own)===salesContourKey(was),base=!follows?null:shapeIsDxfSource(was)||shapeIsDxfSource(now)?salesLiteFollowDrawn(own,was,now,l.index):JSON.parse(JSON.stringify(own));
  if(!base){salesLitesLeft.add(mark);return;}
  const def=normalizeShapeDef(Object.assign(base,contour,{revision:Math.max(0,Math.floor(+own.revision||0))+1}));
  const r=ShapeModule.compute(def);
  if(!r||!(r.valid||r.externalFile&&r.sourceValid)){salesLitesLeft.add(mark);return;}
  DB.shapeDef[DB.shapeDef.findIndex(x=>x.id===own.id)]=def;line.liteShapes[String(l.index)]=salesShapeRefFrom(def);salesLitesLeft.delete(mark);
 });
}
/* И отверстие, которое после смены размера в строке оказалось за стеклом: в редакторе об этом предупреждают, а строку меняют без него. */
function salesLiteSizeWarnings(order){
 const size=s=>{const r=s&&ShapeModule.compute(s);return r&&r.width>0?dimIn16(r.width)+' × '+dimIn16(r.height):'?';};
 return (order.lines||[]).flatMap((line,i)=>{
  const no='Line '+(i+1),unit=salesLineGeometryShape(line),own=salesLineLites(line,order).map(l=>({label:l.label,shape:salesLineLiteShape(line,l.index),left:salesLitesLeft.has(line.id+'|'+l.index)})).filter(x=>x.shape);
  const kept=own.filter(x=>x.left).map(x=>no+' · '+x.label+' keeps its own shape '+size(x.shape)+(size(x.shape)===size(unit)?'; the unit shape changed. Open it and check.':'; the unit is '+size(unit)+'.'));
  if(!salesLinesResized.has(line.id))return kept;
  const off=s=>(ShapeModule.compute(s).warns||[]).filter(w=>/outside the glass/.test(w));
  return kept.concat(unit?off(unit).map(w=>no+' · '+w):[],own.flatMap(x=>off(x.shape).map(w=>no+' · '+x.label+' · '+w)));
 });
}
function salesEnsureAllLineShapes(){
 if(!soDraft)return 0;
 let made=0;
 (soDraft.lines||[]).forEach(function(line){
  const existed=!!salesShapeByRef(line.shapeRef),shape=salesEnsureLineShape(line);
  if(!existed&&shape)made++;
  salesSyncShapeFromLine(line);
  salesMigrateLineEdgeworkToShape(line);
 });
 return made;
}
/* Старые заказы: обработка, которая жила в Edgework Set и в ручных правках
   строки, один раз переезжает в форму — иначе сохранённый заказ потерял бы
   кромку вместе с отменой этих двух источников. Правки строки ложатся поверх
   набора, как они и работали. После переезда на строке не остаётся ничего. */
function salesMigrateLineEdgeworkToShape(line){
 if(!line)return false;
 const set=line.serviceSetId?salesServiceSetById(soDraft,line.serviceSetId):null;
 const overrides=(line.serviceOverrides&&line.serviceOverrides.edges)||{};
 const hasOverrides=Object.keys(overrides).length>0;
 if(!set&&!hasOverrides)return false;
 const shape=salesEnsureLineShape(line)||salesShapeByRef(line.shapeRef);
 if(!shape)return false;
 if(set&&!Object.keys(shape.edgeOps||{}).length)salesApplySetOpsToShape(line,set);
 if(hasOverrides){
  const ops=shape.edgeOps||{};
  Object.keys(overrides).forEach(function(id){const list=salesServiceOps(overrides[id]);if(list.length)ops[id]=list;else delete ops[id];});
  shape.edgeOps=ops;shape.revision=Math.max(0,Math.floor(+shape.revision||0))+1;
  line.shapeRef=normalizeShapeRef({id:shape.id,revision:shape.revision});
 }
 line.serviceSetId='';line.serviceOverrides={pinnedTopology:'',edges:{}};
 return true;
}

/* ---------- Отдельная форма на лайт ----------
   Ступенчатый пакет с фигурой: у 10 мм один контур, у 6 мм — другой, меньший,
   и отступом от общего он не выводится. Такой лайт получает СВОЮ форму: копию
   общей на момент отделения, дальше живёт своей жизнью. Форма принадлежит
   строке (`ownerLineId`), в библиотеку не показывается и удаляется вместе со
   строкой. Лайт без своей формы живёт на общей — с отступом, если он задан. */
function salesLineLiteShapeRef(line,liteIndex){
 const map=(line&&line.liteShapes)||{};
 return map[String(liteIndex)]||null;
}
/* Своя форма стекла открыта в редакторе и ещё не сохранена: лист и маршрут строки — по ней (sales/print-sheet). */
let salesLiteDraft=null;
function salesLineLiteShape(line,liteIndex){
 const d=salesLiteDraft;if(d&&line&&d.lineId===line.id&&d.liteIndex===+liteIndex)return d.shape;
 const ref=salesLineLiteShapeRef(line,liteIndex);
 return ref?salesShapeByRef(ref):null;
}
function salesLineShapeForLite(line,liteIndex){
 return salesLineLiteShape(line,liteIndex)||salesLineGeometryShape(line);
}
function salesDetachLiteShape(lineId,liteIndex){
 const line=(soDraft&&soDraft.lines||[]).find(function(l){return l.id===lineId;});
 const base=line&&salesLineGeometryShape(line);
 if(!line||!base)return null;
 if(salesLineLiteShape(line,liteIndex))return salesLineLiteShape(line,liteIndex);
 const copy=normalizeShapeDef(JSON.parse(JSON.stringify(base)));
 copy.id=newShapeId();
 copy.ownerLineId=line.id;
 copy.name=(base.name||'Shape')+' · Lite '+(liteIndex+1);
 /* Копия отвечает только за свой лайт: чужие раскладки по лайтам ей не нужны. */
 copy.lites={};
 const own=(base.lites||{})[String(liteIndex)];
 if(own&&own.edgeOps)copy.edgeOps=Object.assign({},copy.edgeOps,JSON.parse(JSON.stringify(own.edgeOps)));
 DB.shapeDef.push(copy);
 if(!line.liteShapes)line.liteShapes={};
 line.liteShapes[String(liteIndex)]=normalizeShapeRef({id:copy.id,revision:copy.revision||0});
 touch();
 return copy;
}
function salesReattachLiteShape(lineId,liteIndex){if(salesLockedLineGuard((soDraft.lines||[]).find(l=>l.id===lineId)))return;
 const line=(soDraft&&soDraft.lines||[]).find(function(l){return l.id===lineId;});
 const shape=line&&salesLineLiteShape(line,liteIndex);
 if(!line||!shape)return false;
 if(!confirm('Return this lite to the shared Shape? Its own geometry will be deleted.'))return false;
 const i=DB.shapeDef.findIndex(function(x){return x.id===shape.id;});
 if(i>=0)DB.shapeDef.splice(i,1);
 delete line.liteShapes[String(liteIndex)];
 touch();render();
 return true;
}
/* Открыть форму лайта в конфигураторе: если своей ещё нет — отделить и открыть. */
function salesOpenLiteShape(lineId,liteIndex){if(salesLockedLineGuard((soDraft.lines||[]).find(l=>l.id===lineId)))return;
 const line=(soDraft&&soDraft.lines||[]).find(function(l){return l.id===lineId;});
 if(!line)return;
 /* Отступ меньшего стекла в свою форму не переносится: оно молча резалось в полный размер (аудит 28.12.2026, рез №4). */
 const unit=!salesLineLiteShape(line,liteIndex)&&salesLineGeometryShape(line);
 if(unit&&Object.values(((unit.lites||{})[String(liteIndex)]||{}).inset||{}).some(v=>inch(v)>0)&&!confirm('Lite '+(liteIndex+1)+' is smaller: it has an inset. Own shape starts from the full unit size '+dimIn16(inch(unit.w))+' × '+dimIn16(inch(unit.h))+' — make it smaller yourself. Continue?'))return;
 const shape=salesLineLiteShape(line,liteIndex)||salesDetachLiteShape(lineId,liteIndex);
 if(!shape)return alert('Line needs Width and Height first.');
 const i=DB.shapeDef.findIndex(function(x){return x.id===shape.id;});
 salesBridge={kind:'shape',lineId:line.id,liteIndex:liteIndex};
 tab='configurators';subtab='shape';shapeFreshUi();sView='setup';
 sEdit=i;sDraft=normalizeShapeDef(JSON.parse(JSON.stringify(shape)));
 salesApplyLineGlassThicknessToShape(line,sDraft,liteIndex);salesApplyMarkSurfaces(line,sDraft,liteIndex);
 soEdgeworkLineId=null;
 render();
}
/* Уборка: форма лайта уходит вместе со строкой. */
function salesDropLineLiteShapes(line){
 const map=(line&&line.liteShapes)||{};
 Object.keys(map).forEach(function(key){
  const ref=map[key],i=DB.shapeDef.findIndex(function(x){return x.id===ref.id;});
  if(i>=0)DB.shapeDef.splice(i,1);
 });
}
/* Форма принадлежала строке — со строкой и уходит, чтобы не копиться в базе. */
function salesDropLineOwnedShape(line){
 const s=salesShapeByRef(line&&line.shapeRef);
 if(!salesShapeIsLineOwned(s))return false;
 const i=DB.shapeDef.findIndex(function(x){return x.id===s.id;});
 if(i<0)return false;
 DB.shapeDef.splice(i,1);
 return true;
}
/* Фигура живёт только внутри заказа. Решение владельца 31 августа 2026 и ещё
   раз 14 сентября: «фигура должна жить только внутри заказа, я не понимаю,
   почему есть просто сохранённые фигуры». Держит это ПРАВИЛО, а не экран:
   фигура остаётся в базе, пока на неё ссылается строка сохранённого заказа или
   открытого черновика — общей формой, формой лайта или как хозяин. Всё
   остальное убирается: и библиотека прошлых версий, и формы строк черновика,
   закрытого без сохранения (у владельца их накопилось 33 — удаление строки
   убирало форму, закрытие черновика нет).

   Пока фигура открыта в редакторе, уборка не идёт: редактор держит её НОМЕР в
   списке, и сдвиг списка записал бы правку в чужую фигуру.

   С сервером «ничья» фигура чаще всего чужая: её заказ ещё не пришёл (связь оборвалась между порциями) или закрыт этому
   человеку в Access. Старт такого компьютера стирал на сервере чертежи всего цеха (аудит 22.12.2026, №5). Поэтому убирается
   только та, чьего хозяина убрали здесь: own — записанные прежде строки этих заказов (salesOwnShapeText), и та, которой на
   сервере ещё не было. */
function salesOwnShapeText(ids){
 const b=storageBase.get('salesOrder');
 return (ids||[]).map(function(id){const r=b&&b.get(id);return r&&r.t||'';}).join('')+(typeof soDraft!=='undefined'&&soDraft?JSON.stringify(soDraft.lines||[]):'');
}
function salesShapeOrphanHere(s,own){
 return !cloudKeepsRows()||[s.id,s.ownerLineId].some(function(k){return k&&own&&own.includes(k);})||cloudSync.loaded&&!cloudSync.vers.has(cloudKey('shapeDef',s.id));
}
function salesPruneOrphanShapes(own){
 if(typeof sEdit!=='undefined'&&sEdit!==null)return 0;
 if(!Array.isArray(DB.shapeDef))return 0;
 const ids=new Set(),lineIds=new Set();
 const keep=function(l){
  if(!l)return;
  if(l.id)lineIds.add(l.id);
  if(l.shapeRef&&l.shapeRef.id)ids.add(l.shapeRef.id);
  Object.keys(l.liteShapes||{}).forEach(function(k){const r=l.liteShapes[k];if(r&&r.id)ids.add(r.id);});
 };
 (DB.salesOrder||[]).forEach(function(o){(o&&o.lines||[]).forEach(keep);});
 if(typeof soDraft!=='undefined'&&soDraft)(soDraft.lines||[]).forEach(keep);
 /* Чертёж Recut (erp/quality/recut) держит свои формы сам. */
 (DB.recut||[]).forEach(function(r){if(!r||!r.shapeRef)return;[r.shapeRef].concat(Object.values(r.liteShapes||{})).forEach(function(x){if(x&&x.id)ids.add(x.id);});});
 const before=DB.shapeDef.length;
 DB.shapeDef=DB.shapeDef.filter(function(s){return s&&(ids.has(s.id)||(s.ownerLineId&&lineIds.has(s.ownerLineId))||!salesShapeOrphanHere(s,own));});
 return before-DB.shapeDef.length;
}
function salesLineInSavedOrder(lineId){
 return (DB.salesOrder||[]).some(function(o){return (o&&o.lines||[]).some(function(l){return l&&l.id===lineId;});});
}
/* ---------- Кромка считается ПО ЛАЙТАМ ----------
   Правила цеха, владелец 31 августа 2026:
   · стеклопакет (double / triple) — арис на всех лайтах в 99% случаев: кромка
     спрятана внутри пакета, её задача только безопасность реза;
   · одиночное стекло — по толщине: арис до 8 mm, полировка от 10 mm;
   · ламинат — ОДНА кромка на всю склейку: плёнка не делит её на два стекла,
     поэтому обработка у обеих сторон одинаковая. База у него АРИС, а не
     полировка по толщине: полировать склейку можно двумя разными способами —
     по каждой плите ДО склейки (дешевле, обычный станок) или по склеенной
     кромке ПОСЛЕ (Lami Polish / CNC Lami Polish). Работа и цена разные,
     поэтому выбор делает продажник, а не правило по толщине.
   Ручное значение на самом продукте стекла (Master Data) перебивает всё —
   ради зеркал 5/6 mm, которым клиенты заказывают полировку.

   Комбинация 10 + 6 в пакете — это два разных стекла: у каждого своя кромка,
   свой припуск и свой размер реза. Раньше строка считалась одним куском, и
   такой пакет упирался в «Exact Makeup thickness is unresolved». */
/* Толщина ОДНОГО стекла: продукт каталога сильнее ручного значения. Эта
   развилка лежала тремя копиями — в подсчёте толщин строки, в сумме ламината и
   в списке лайтов, — и разъехаться им было нечем помешать. */
function salesPlyThicknessMm(ply){
 const g=glassProductById(ply&&ply.glassProductId),v=+(g&&g.thicknessMm!=null?g.thicknessMm:ply&&ply.thicknessMm);
 return Number.isFinite(v)&&v>0?v:NaN;
}
/* Физические стёкла лайта: у ламината их 2–4, у всего остального одно.
   Правило владельца: «каждое стекло при резке изначально отдельная панель», —
   поэтому припуск на рез и банд прайса берутся по этому списку, а НЕ по
   суммарной толщине склейки. Сумма остаётся у пакета: вес, печать, спейсеры. */
function salesPanePlies(pane){
 if(!pane)return [];
 if(pane.category==='laminated'){
  const lam=pane.laminated||{};
  return salesLamSides(pane).map(function(side,i){
   const ply=lam[side];return {index:i,role:side,mm:salesPlyThicknessMm(ply),glassProductId:ply&&ply.glassProductId};
  });
 }
 return [{index:0,role:'single',mm:salesPlyThicknessMm({glassProductId:pane.glassProductId,thicknessMm:pane.thicknessMm}),glassProductId:pane.glassProductId}];
}
function salesPaneGlassThicknessMm(pane){
 if(!pane)return NaN;
 if(pane.category==='laminated'){
  const films=salesLamFilms(pane);
  let total=0,known=true;
  salesPanePlies(pane).forEach(function(ply){
   if(Number.isFinite(ply.mm)&&ply.mm>0)total+=ply.mm;else known=false;
  });
  films.forEach(function(film){
   /* thicknessMm is already the total derived from the selected layer count.
      Multiplying it by layers again made production see four 0.38 mm layers
      as 6.08 mm instead of 1.52 mm. */
   const v=film&&+film.thicknessMm>0?+film.thicknessMm:salesInterlayerThicknessForLayers(film&&film.layers,film&&film.productId);
   if(Number.isFinite(v)&&v>0)total+=v;else known=false;
  });
  return known?total:NaN;
 }
 return salesPlyThicknessMm({glassProductId:pane.glassProductId,thicknessMm:pane.thicknessMm});
}
function salesPaneBaseEdgework(pane,unitType){
 if(!pane)return '';
 /* Выбор на самом лайте сильнее всего: у пакета бывает, что одно стекло
    полируют, а второе только зачищают. */
 if(SALES_PANE_EDGEWORK.indexOf(pane.edgework)>0)return pane.edgework;
 /* Стекло, которое не режем (COG, стекло клиента), своей кромки по умолчанию
    не получает: только то, что выбрали на лайте или в сервисах. */
 const own=pane.category!=='laminated'&&glassProductById(pane.glassProductId);
 if(own&&own.cut===false)return '';
 /* Ламинат до выбора продажника — арис. Суммарные 13.52 мм у 6+6 раньше
    попадали под «от 10 mm полировка», и строка молча уезжала в производство с
    полировкой, которую никто не заказывал. */
 if(pane.category==='laminated')return 'arris';
 /* Ручное значение на продукте — сильнее правила по толщине. */
 const g=glassProductById(pane.glassProductId);
 if(g&&g.baseEdgework)return g.baseEdgework;
 if(unitType==='double'||unitType==='triple')return 'arris';
 const mm=salesPaneGlassThicknessMm(pane);
 return Number.isFinite(mm)&&mm>=10?'polish':'arris';
}
function salesPaneAutoEdgework(pane,unitType){
 const copy=Object.assign({},pane,{edgework:''});
 return salesPaneBaseEdgework(copy,unitType);
}
function salesLineLites(line,order){
 order=salesOrderArg(order);
 const m=line&&order?salesMakeupById(order,line.makeupId):null;
 if(!m)return [];
 return (m.panes||[]).map(function(pane,i){
  const mm=salesPaneGlassThicknessMm(pane),kind=salesPaneBaseEdgework(pane,m.unitType);
  /* thicknessMm — толщина ПАКЕТА: её читают вес, печать и общая толщина юнита.
     Рядом идут плиты: рез и банд прайса считаются по ним, потому что каждое
     стекло при резке отдельная панель. allowanceMm — ПРЕДЛОЖЕНИЕ припуска для
     склейки из разных плит (по толстой: недорез необратим, перерез снимается),
     а последнее слово за ручной правкой по стороне. */
  const plies=salesPanePlies(pane),known=plies.filter(function(p){return Number.isFinite(p.mm);});
  const thick=known.map(function(p){return p.mm;});
  return {
   index:i,label:'Lite '+(i+1),laminated:pane.category==='laminated',
   plies:plies,allowanceMm:thick.length?Math.max.apply(null,thick):null,
   pliesVary:new Set(thick).size>1,
   thicknessMm:Number.isFinite(mm)?mm:null,baseEdgework:kind,
   baseOps:glassBaseEdgeworkOp(kind)?[shapeNormalizeOp(glassBaseEdgeworkOp(kind))].filter(Boolean):[]
  };
 });
}
/* Совместимость: там, где по-прежнему нужен один ответ на строку, берём
   самую строгую обработку — полировка строже ариса. */
function salesLineBaseEdgeworkKind(line,order){
 let kind='';
 salesLineLites(line,order).forEach(function(l){if(l.baseEdgework==='polish')kind='polish';else if(l.baseEdgework==='arris'&&kind!=='polish')kind='arris';});
 return kind;
}
function salesLineBaseEdgeworkOps(line,order){
 const op=glassBaseEdgeworkOp(salesLineBaseEdgeworkKind(line,order));
 return op?[shapeNormalizeOp(op)].filter(Boolean):[];
}
function salesOrderConfigureShape(i){
 const line=soDraft.lines[i];if(!line||salesLockedLineGuard(line))return;salesBridge={kind:'shape',lineId:line.id};tab='configurators';subtab='shape';shapeFreshUi();sView='setup';
 const current=salesShapeByRef(line.shapeRef);if(current){const idx=DB.shapeDef.findIndex(s=>s.id===current.id);sEdit=idx;sDraft=normalizeShapeDef(JSON.parse(JSON.stringify(current)));}
 else{sEdit='new';sDraft=newShapeDef('rectangle');sDraft.name=(soDraft.businessNumber||'SO')+' · '+(line.mark||('Line '+(i+1)));if(line.width16)sDraft.w=salesDimFrom16(line.width16);if(line.height16)sDraft.h=salesDimFrom16(line.height16);}
 salesApplyLineGlassThicknessToShape(line,sDraft);salesApplyMarkSurfaces(line,sDraft);
 render();
}
/* was — форма до этой правки: стёкла со своей формой того же контура едут следом. */
function salesBridgeOnShapeSaved(id,was){
 if(!salesBridge||salesBridge.kind!=='shape'||!soDraft)return false;
 const line=soDraft.lines.find(l=>l.id===salesBridge.lineId),s=DB.shapeDef.find(x=>x.id===id);
 /* Сохранили форму ЛАЙТА — размеры строки от неё не зависят: строка живёт по
    общей форме, а у лайта своя геометрия. */
 if(line&&s&&salesBridge.liteIndex!=null){
  if(!line.liteShapes)line.liteShapes={};
  line.liteShapes[String(salesBridge.liteIndex)]=normalizeShapeRef({id:s.id,revision:s.revision||0});salesLitesLeft.delete(line.id+'|'+salesBridge.liteIndex);
 }
 else if(line&&s){salesSyncLineFromShape(line,s);salesLitesFollowShape(line,was,s);}
 shapePatternSaved(line);
 salesBridge=null;sEdit=null;sDraft=null;tab='sales';subtab='orders';touchScope({shapeDef:line?[id].concat(salesLineShapeIds(line)):[id]});render();return true;}
/* Строка без геометрии больше не существует: сброс формы возвращает простой
   прямоугольник по её же Width × Height, а не пустоту. */
function salesUnlinkShape(i){if(salesLockedLineGuard(soDraft.lines[i]))return;
 const l=soDraft.lines[i];if(!l)return;
 salesDropLineLiteShapes(l);l.liteShapes={};
 salesDropLineOwnedShape(l);
 l.shapeRef=normalizeShapeRef({});
 salesEnsureLineShape(l);
 touch();render();
}


function salesBridgeCancel(kind){if(!salesBridge||salesBridge.kind!==kind)return false;salesBridge=null;if(kind==='shape'){sEdit=null;sDraft=null;}tab='sales';subtab='orders';render();return true;}
