/* =====================================================================
   sales/line-measure · measure-1.0
   Количества работ и площадь позиции записываются в строку при Save.
   Владелец, 27.10.2026: «каждый раз читать фигуру не имеет смысла, если при
   сохранении заказа мы уже получили данные». Сумма заказа — количество ×
   ставка; количества (дюймы кромки по лайтам, ft², штуки) каждый расчёт
   заново доставал из фигуры: ~5 расчётов фигуры на позицию, на годе 3 с из
   4,7 с первого расчёта всех сумм.
   IN : строка заказа, её makeup, наборы работ и прайс заказа, фигуры строки
        (DB.shapeDef); при Save — расчёт по фигуре (sales/service-sets,
        sales/line-metrics)
   OUT: line.measure {sig, rows, areas, lites — геометрия лайтов для веса}; salesMeasureFor — записанное, если
        отпечаток сошёлся; salesLineSig — отпечаток; salesMeasureWrite — запись
        заказа (Save, правка данных 9); SALES_MEASURE_RULES — метка правил количеств;
        salesMeasureStale(o), salesMeasureRefreshStep() — старые отпечатки заказов в работе
        записываются заново в простое (salesMeasureRefreshAuto)

   Отпечаток (sig) — всё, что читает расчёт количеств из самого заказа:
   строка без полей учёта (батч, Hold, Cancel, количество, ставки, заметки),
   её makeup, наборы работ, клиент, прайс и числа надбавок заказа, фигуры
   строки и лайтов, метка правил (SALES_MEASURE_RULES): сменили правило — сменить метку.
   Не сошёлся — строку считают по фигуре, как раньше, а запишет её
   следующий Save. Справочники Master Data (стекло, ставки, прайсы клиента)
   в отпечаток не входят: сохранённый заказ от них не меняется (владелец,
   20.10.2026). Прайс заказа (salesBookRec) — всегда расчёт по фигуре: ровно те
   цены, по которым он посчитан.
   ===================================================================== */
const SALES_MEASURE_SKIP=new Set(['measure','qty','chargePricing','priceManual','batchedAt','cutStartedAt','batchNo','batchManaged',
 'onHold','holdReason','holdAt','heldUnits','cancelledUnits','shipQueue','mark','notes','weightExtras']);
let salesMeasureOff=0;
const SALES_MEASURE_RULES='inches-4';
/* Два независимых 32-битных хеша — 16 знаков. */
function salesMeasureHash(s){
 let a=2166136261,b=5381;
 for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=Math.imul(a^c,16777619);b=(Math.imul(b,33)+c)|0;}
 return (a>>>0).toString(16).padStart(8,'0')+(b>>>0).toString(16).padStart(8,'0');
}
/* Хеш части (makeup, фигура, прайс заказа) — один раз на объект за
   отрисовку: makeup общий у позиций заказа и длиннее самой строки. keep — часть
   заказа из базы: хеш живёт до записи (readDbOrder); черновика — на отрисовку. */
function salesMeasurePart(x,keep){
 if(!x||typeof x!=='object')return JSON.stringify(x===undefined?null:x);
 const memo=readOn()?readMemo(keep?'salesMeasurePartKeep':'salesMeasurePart',[],()=>new WeakMap()):null,hit=memo&&memo.get(x);if(hit)return hit;
 const h=salesMeasureHash(JSON.stringify(x));if(memo)memo.set(x,h);return h;
}
function salesMeasureSig(line,order){
 const own={},keep=readDbOrder(order);Object.keys(line).forEach(k=>{if(!SALES_MEASURE_SKIP.has(k))own[k]=line[k];});
 /* Снимок профиля Muntin количеств не меняет: дописали его старой фигуре — записанное прежнее. */
 const bare=s=>s&&s.muntin&&s.muntin.bar?Object.assign({},s,{muntin:Object.assign({},s.muntin,{bar:undefined})}):s;
 const shape=ref=>salesMeasurePart(ref&&ref.id?bare(salesShapeByRef(ref)):null,keep),lites={};
 Object.keys(line.liteShapes||{}).sort().forEach(k=>{lites[k]=shape(line.liteShapes[k]);});
 const m=(order.makeups||[]).find(x=>x&&x.id===line.makeupId)||null;
 /* Числа надбавок заказа (минимальная площадь) — только когда они есть:
    отпечатки заказов без них прежние. */
 const parts=[own,shape(line.shapeRef),lites,salesMeasurePart(m,keep),order.customerId||'',salesMeasurePart(order.serviceSets||[],keep),salesMeasurePart(order.priceBook||{},keep)];
 if(order.surchargeRates)parts.push(salesMeasurePart(order.surchargeRates,keep));
 /* Минимум площади заказа по макапу (17.11.2026) — только когда он есть. */
 if(order.minArea)parts.push('min:'+salesMeasurePart(order.minArea,keep));
 /* Фигура по режущему прямоугольнику — только у новых заказов: отпечатки старых прежние. */
 if(order.shapeCut)parts.push('shape-cut');
 /* Способ счёта Muntin, записанный в строке (chargePricing.by), — только когда он есть. */
 const by=((line.chargePricing||{})['MUNTIN:section']||{}).by;if(by)parts.push('muntin:'+by);
 /* Метка правил количеств: сменили правило — сменить метку, и записанные раньше строки считаются заново
    (тест «сторож метки» в test/line-measure.js). inches-2 — дюймы кромки как в Spiel (02.11.2026);
    inches-3 — бордер ламината по плите, Lami Polish × панели, допуск 1/256″ у габарита и кромки (03–04.12.2026);
    inches-4 — бордера нет на стороне, где фигура лежит прямой кромкой (18.12.2026). */
 parts.push(SALES_MEASURE_RULES);
 return salesMeasureHash(JSON.stringify(parts));
}
/* Расчёт по фигуре — то, что записывается. */
function salesMeasureLive(line,order){
 salesMeasureOff++;
 try{return {rows:salesLineChargeRowsRaw(line,undefined,order),areas:salesLineAreas(line,order),lites:salesLineLiteGeo(line,order)};}
 finally{salesMeasureOff--;}
}
/* pre — посчитанное заранее Save в фоне (erp/sales/save-job): строка с тем же
   отпечатком берёт готовое. Строку, в которой ничего не правили, Save оставляет
   с записанными количествами: сумма до и после Save одна, что бы ни сменилось в
   Master Data или в расчёте (аудит 13.12.2026). Заново — по Update prices. */
function salesMeasureWrite(order,pre){
 if(salesPricesHidden(order))return;
 (order&&order.lines||[]).forEach(l=>{
  const sig=salesMeasureSig(l,order),p=pre&&pre.get(l.id);
  if(l.measure&&l.measure.sig===sig&&l.measure.lites)return;
  if(p&&p.sig===sig){l.measure={sig,rows:p.rows,areas:p.areas,lites:p.lites};if(typeof window!=='undefined'&&window.GF_SCOPE_CHECK)salesMeasureCheck(l,order,l.measure);return;}
  const m=salesMeasureLive(l,order);l.measure={sig,rows:m.rows,areas:m.areas,lites:m.lites};
 });
}
/* Отпечаток — один раз на строку за отрисовку (erp/read-scope): расчёт
   суммы спрашивает строки работ и площадь позиции несколько раз. Строка заказа
   из базы — до записи (readDbOrder, 10.12.2026): JSON и хеш отпечатка были почти
   половиной первого расчёта сумм года. */
function salesLineSig(line,order){
 const keep=readOn()&&readDbOrder(order),memo=readOn()?readMemo(keep?'salesMeasureSigKeep':'salesMeasureSig',[],()=>new WeakMap()):null,hit=memo&&memo.get(line);
 const sig=hit&&hit.order===order?hit.sig:salesMeasureSig(line,order);
 if(keep&&hit&&hit.order===order&&readKeepCheck(hit)&&salesMeasureSig(line,order)!==sig)console.error('Stale line memo: sig · '+(order.businessNumber||order.id)+' · line '+line.id);
 if(memo&&!hit)memo.set(line,{order,sig,gen:readGen});
 return sig;
}
/* Строка, ещё не записанная Save (новая, правленая), считается по фигуре один
   раз на отпечаток: отрисовка живёт до первой записи в базу, галочка в заказе
   на 521 строку не считает 521 фигуру (2.11.2026). Справочники в отпечаток не
   входят — их правка и есть запись, она сбрасывает посчитанное. */
function salesMeasureFor(line,order){
 if(salesMeasureOff||salesBookRec||!order||!line||!line.measure&&!readOn())return null;
 /* Цены скрыты — отпечаток не сойдётся (в нём снимок цен): верно то, что записал Save. */
 if(line.measure&&salesPricesHidden(order))return line.measure;
 const sig=salesLineSig(line,order);
 let m=line.measure&&sig===line.measure.sig?line.measure:null;
 if(!m&&readOn()){const keep=readMemo('salesMeasureDraft',[],()=>new Map());m=keep.get(sig);if(!m){m=salesMeasureLive(line,order);keep.set(sig,m);}}
 if(m&&typeof window!=='undefined'&&window.GF_SCOPE_CHECK)salesMeasureCheck(line,order,m);
 return m;
}
/* Тесты (GF_SCOPE_CHECK): каждое чтение записанного сверяется с расчётом по
   фигуре. */
function salesMeasureCheck(line,order,m){
 const now=salesMeasureLive(line,order);
 if(JSON.stringify(now.rows)!==JSON.stringify(m.rows)||JSON.stringify(now.areas)!==JSON.stringify(m.areas)||m.lites&&JSON.stringify(now.lites)!==JSON.stringify(m.lites))
  console.error('Stale measure: '+(order.businessNumber||order.id)+' · line '+line.id);
}
/* Запись переживает F5, Import и облако; битая — отбрасывается, строка
   считается по фигуре. */
function salesMeasureClean(m){
 if(!m||typeof m!=='object'||typeof m.sig!=='string'||!/^[0-9a-f]{16}$/.test(m.sig)||!Array.isArray(m.rows)||!m.areas||typeof m.areas!=='object')return null;
 if(!m.rows.every(r=>r&&typeof r==='object'&&typeof r.key==='string'&&Number.isFinite(r.basis)))return null;
 /* Геометрия лайтов для веса (пункт 14) — с 30.10.2026; у старых записей её
    нет — вес считает по фигуре, следующий Save запишет. */
 const lites=Array.isArray(m.lites)&&m.lites.every(x=>x&&Number.isInteger(x.index)&&Number.isFinite(x.area)&&Number.isFinite(x.perimeter)&&typeof x.contour==='string')?m.lites:null;
 return lites?{sig:m.sig,rows:m.rows,areas:m.areas,lites}:{sig:m.sig,rows:m.rows,areas:m.areas};
}
const __salesMeasureNormalizeLine=normalizeSalesOrderLine;
normalizeSalesOrderLine=function(line){
 const out=__salesMeasureNormalizeLine(line),m=salesMeasureClean(line&&line.measure);
 if(m)out.measure=m;else delete out.measure;
 return out;
};

/* --------------------------- Старые отпечатки --------------------------- */
/* Сменили правила количеств (SALES_MEASURE_RULES) или заказ записала прежняя
   версия ERP — записанное в строке не сходится с отпечатком, и каждая такая
   строка после каждого F5 и каждой записи считается по фигуре. Тестовая база
   владельца (10.12.2026): все 3 419 строк в работе, первый вход в Sales 8,4 с
   на слабом ПК; со свежими — 2,9 с, суммы те же до цента.
   В простое заказы в работе получают свежие количества, как при Save: считаются
   кусками ≤ 40 мс (сумма «до» — тем же расчётом, что на экране), пишутся пачкой
   по 10 заказов с областью; сумма «после» должна совпасть — иначе заказ не
   пишется и ошибка в консоли. Пишется только measure: дата правки и журнал
   заказа (orderLogQuiet) те же. Со связью с сервером — один ПК (замок
   архива erp_archive_take, держится 30 минут): остальные получают заказы синхронизацией,
   а занявший замок позже готовые заказы пропускает.
   Открытый заказ, станция, чужая вкладка, ввод, синхронизация — подождать. */
const SALES_MEASURE_BATCH=10,SALES_MEASURE_SLICE=40;
let salesMeasureRefreshAt=0,salesMeasureRefreshPending=[],salesMeasureRefreshLock='',salesMeasureRefreshTimer=null;
function salesMeasureStale(o){return !!o&&!salesPricesHidden(o)&&(o.lines||[]).some(l=>!l.measure||l.measure.sig!==salesMeasureSig(l,o));}
/* Записать посчитанное пачкой: одна команда с областью этих заказов. */
function salesMeasureRefreshWrite(list){
 const out={written:0,mismatch:[]},ids=list.map(p=>p.o.id);
 if(typeof orderLogQuiet!=='undefined')orderLogQuiet++;
 let res;
 try{
  res=storageCommand(()=>{
   list.forEach(p=>{
    const o=p.o,draft=typeof soDraft==='undefined'?null:soDraft;if(draft&&draft.id===o.id||!(DB.salesOrder||[]).includes(o))return;
    const lines=o.lines||[],old=lines.map(l=>l.measure);
    salesMeasureWrite(o,p.pre);
    if(JSON.stringify(salesOrderCommercialTotals(o))!==p.before){lines.forEach((l,i)=>{if(old[i]===undefined)delete l.measure;else l.measure=old[i];});out.mismatch.push(o.businessNumber||o.id);return;}
    out.written++;
   });
   return true;
  },{salesOrder:ids});
 }finally{if(typeof orderLogQuiet!=='undefined')orderLogQuiet--;}
 if(out.mismatch.length)console.error('Measure refresh changed totals: '+out.mismatch.slice(0,6).join(', '));
 return Object.assign(out,{ok:res.ok,error:res.error||''});
}
/* Один кусок: найти и посчитать заказы со старым отпечатком (≤ 40 мс), набралась
   пачка или список кончился — записать. done — весь список пройден. */
function salesMeasureRefreshStep(){
 const list=DB.salesOrder||[],t=performance.now(),draft=typeof soDraft==='undefined'?null:soDraft;
 readScope(()=>{
  const keep=readMemo('salesMeasureDraft',[],()=>new Map());
  while(salesMeasureRefreshAt<list.length&&salesMeasureRefreshPending.length<SALES_MEASURE_BATCH&&performance.now()-t<SALES_MEASURE_SLICE){
   const o=list[salesMeasureRefreshAt++];if(!o||draft&&draft.id===o.id||!salesMeasureStale(o))continue;
   /* Сумма «до» — как на экране (старые строки — по фигуре); посчитанное по фигуре и пишется. */
   const before=JSON.stringify(salesOrderCommercialTotals(o)),pre=new Map();
   (o.lines||[]).forEach(l=>{const sig=salesMeasureSig(l,o);let m=keep.get(sig);if(!m){m=salesMeasureLive(l,o);keep.set(sig,m);}pre.set(l.id,Object.assign({sig},m));});
   salesMeasureRefreshPending.push({o,before,pre});
  }
 });
 const end=salesMeasureRefreshAt>=list.length;let wrote=null;
 if(salesMeasureRefreshPending.length&&(end||salesMeasureRefreshPending.length>=SALES_MEASURE_BATCH)){
  wrote=salesMeasureRefreshWrite(salesMeasureRefreshPending);salesMeasureRefreshPending=[];
 }
 return {done:end&&!salesMeasureRefreshPending.length,wrote};
}
function salesMeasureRefreshAuto(){
 salesMeasureRefreshTimer=null;
 const next=ms=>{salesMeasureRefreshTimer=setTimeout(salesMeasureRefreshAuto,ms);};
 if(typeof window==='undefined'||window.GF_NO_ARCHIVE)return;
 const cloud=typeof cloudSync!=='undefined'&&cloudSync;
 if(tab==='station'||!storageWriter||storageRecovery||storageStale||storageStarting||storageDepth||(typeof soDraft!=='undefined'&&soDraft)
  ||(typeof archiveVisit!=='undefined'&&archiveVisit)||(typeof archiveScope!=='undefined'&&archiveScope)||cloud&&(cloud.busy||cloud.uploading||cloud.running)
  ||typeof archiveInputAt!=='undefined'&&Date.now()-archiveInputAt<2000){next(10e3);return;}
 const day=finToday();
 if(cloud&&cloud.on&&salesMeasureRefreshLock!==day){
  salesMeasureRefreshTimer=-1;
  cloudRpc('erp_archive_take',{day,device:cloudDevice()}).then(ok=>{salesMeasureRefreshTimer=null;if(ok===true){salesMeasureRefreshLock=day;next(0);}else next(30*60e3);},()=>{salesMeasureRefreshTimer=null;next(10*60e3);});
  return;
 }
 const r=salesMeasureRefreshStep();
 if(r.wrote&&!r.wrote.ok){salesMeasureRefreshAt=0;salesMeasureRefreshPending=[];next(60e3);return;}
 /* Весь список пройден — до следующего F5: новые заказы пишет Save. */
 if(!r.done)next(r.wrote?50:0);
}
if(typeof window!=='undefined')setTimeout(salesMeasureRefreshAuto,20e3);
