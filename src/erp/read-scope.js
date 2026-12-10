/* =====================================================================
   erp/read-scope  ·  erp-1.0
   Указатели на время одной отрисовки (задание «База», П1). Экран спрашивает
   «где стёкла заказа», «сканы стекла», «накладные заказа» для каждого
   заказа подряд — и каждый вопрос проходил всю историю цеха. Теперь
   указатель строится один раз на отрисовку экрана.
   Вне отрисовки (действие, печать) — как раньше, заново на каждый вопрос:
   действие меняет базу, а указатель, построенный до перемены, соврал бы
   (проверка Codex 22.10.2026). Запись посреди отрисовки (touch) и
   действие внутри неё указатели тоже не используют.
   IN : DB, storageDepth
   OUT: readScope(fn), readScopeNow(fn), readOn(), readMemo(key,sources,build), readLine(key,line,order,build), readDbOrder(order),
        readKeepCheck(hit), readMemoReset(lines,orders)
   ===================================================================== */
let readDepth=0,readMemos=null,readForce=false,readGen=0;
/* Что считается только из базы, живёт и между отрисовками, пока база та же:
   клик по галочке не пересчитывает числа вкладок и указатели всего цеха
   (владелец, 02.11.2026: «работает рывками»). Любая запись — своя, другой
   вкладки, с сервера — сбрасывает (storageInvalidate); новый день тоже:
   «сегодня» и просрочка считаются от даты. От экрана, фильтров и открытого
   заказа эти значения не зависят. Внутри записи — только свежие. */
const READ_KEEP=new Set(['salesMeasureSigKeep','salesMeasurePartKeep','shopLoad','shopLoadSpeed','costLog','costGone','costPlan','costUsed','costOrder','costConsFresh','carrierContents','carrierUnitOf','stationAsmsLines','glassQueueEnsure','sheetUsageRows','finHistoryBy','cutPlanByBatch','finPaidByOrder','finTermsByOrder','glassBatchByNo','glassBatchByOrder','glassByCode','glassPieceByOrder','glassProductByCode',
 'recutByOrder','salesById','salesLineStatus','salesMeasureDraft','shapeById','shippingByOrder','shippingCtx','shippingReady','shippingOrders','stationBatchIndex','stationPieceIndex','stationScansByPiece','unitIdByKey','salesListInfos']);
function readKeepKey(key){return READ_KEEP.has(key)||key.startsWith('line:')||key.startsWith('mdById:')||key.startsWith('optQueue:')||key.startsWith('carrierOn:');}
let readKeep=new Map(),readKeepDay=0;
function readScope(fn){
 if(!readDepth++){readMemos=new Map();readGen++;const d=new Date().getDate();if(d!==readKeepDay){readKeepDay=d;readKeep=new Map();}}
 try{return fn();}finally{if(!--readDepth)readMemos=null;}
}
/* sources — таблицы, из которых строится указатель: другая ссылка или
   длина (отрисовка дописала строку) — строится заново. */
function readMemo(key,sources,build){
 if(!readOn())return build();
 const store=!(typeof storageDepth!=='undefined'&&storageDepth)&&readKeepKey(key)?readKeep:readMemos,hit=store.get(key);
 if(hit&&hit.src.length===sources.length&&hit.src.every((a,i)=>a===sources[i]&&hit.n[i]===(a?a.length:-1)))return hit.value;
 const value=build();store.set(key,{src:sources,n:sources.map(a=>a?a.length:-1),value});return value;
}
/* Посчитанное по строке заказа — один раз за отрисовку: цену строки спрашивали
   каждая колонка, каждый итог внизу и каждый счётчик, 12 расчётов на строку
   (заказ на 521 строку — 1,6 с на клик, 2.11.2026). Save считает мимо: он
   записывает прайс заказа по ходу расчёта. Ключ — строка и её заказ: расчёт
   получает заказ параметром (этап 4 плана «до 10»), открытый в Sales ему не
   нужен. Строки заказа из базы — до записи, как суммы заказа и себестоимость
   (readDbOrder): Total списка Sales и расчёт Cost в фоне (costWarm, свои куски)
   считали цену каждой строки дважды (10.12.2026). Черновик — на отрисовку. */
function readLine(key,line,order,build){
 if(!readOn()||!line||salesBookRec||salesMeasureOff)return build();
 const keep=readDbOrder(order),memo=readMemo((keep?'line:':'lineDraft:')+key,[],()=>new WeakMap()),hit=memo.get(line);
 if(hit&&hit.order===order){
  if(keep&&readKeepCheck(hit)&&JSON.stringify(build())!==JSON.stringify(hit.value))console.error('Stale line memo: '+key+' · '+(order.businessNumber||order.id)+' · line '+line.id+' · '+String(new Error().stack).split('\n').slice(2,7).map(x=>x.trim().split(' ')[1]).join(' < '));
  return hit.value;
 }
 const value=build();memo.set(line,{order,value,gen:readGen});return value;
}
/* Тесты (GF_SCOPE_CHECK): посчитанное до записи при первом вопросе новой отрисовки сверяется с расчётом заново,
   как суммы заказа (finTotalsCheck) и количества строки (salesMeasureCheck). */
function readKeepCheck(hit){
 if(typeof window==='undefined'||!window.GF_SCOPE_CHECK||hit.gen===readGen)return false;
 hit.gen=readGen;return true;
}
/* Заказ из базы, не открытый черновик: его меняет только запись, а она сбрасывает
   память (storageInvalidate). Черновик (soDraft) правится на месте без записи. */
let readDbSet=null,readDbKeep=null,readDbList=null,readDbLen=-1;
function readDbOrder(order){
 if(!order||!readOn()||typeof soDraft!=='undefined'&&order===soDraft)return false;
 /* Набор заказов базы — до записи (readKeep сменился — запись или новый день); вопрос задают на каждую строку. */
 const list=DB.salesOrder||[];
 if(readDbKeep!==readKeep||readDbList!==list||readDbLen!==list.length){readDbSet=new Set(list);readDbKeep=readKeep;readDbList=list;readDbLen=list.length;}
 return readDbSet.has(order);
}
/* Чистое чтение посреди действия (документ PS, проверка выбора): свои
   указатели на время fn. Внутри fn база не меняется — указатели не соврут;
   запись посреди (touch) их сбрасывает, как и в отрисовке. */
function readScopeNow(fn){
 const memos=readMemos,depth=readDepth,force=readForce;readMemos=new Map();readDepth=1;readForce=true;
 try{return fn();}finally{readMemos=memos;readDepth=depth;readForce=force;}
}
/* Отрисовка идёт и действие не начато — указатели можно брать. */
function readOn(){return !!readMemos&&(readForce||!(typeof storageDepth!=='undefined'&&storageDepth));}
/* Запись (storageInvalidate) — указатели этой отрисовки больше не верны.
   lines — запись только фигур: посчитанное по строке держит их в отпечатке (sales/line-measure), правка одного размера не считает заново
   весь заказ. orders — своя запись только заказов и их журнала (Notes, On Hold в списке Sales): себестоимость других
   заказов от них не зависит — забываются только записанные (10.12.2026: одна заметка с колонками Cost пересчитывала
   себестоимость всего года, 9,8 с на слабом ПК). */
function readMemoReset(lines,orders){
 const keep=lines?['salesLineStatus','salesMeasureDraft'].filter(k=>readKeep.has(k)).map(k=>[k,readKeep.get(k)]):[];
 const cost=orders&&readKeep.get('costOrder');
 readKeep=new Map(keep);if(readMemos)readMemos=new Map();
 if(cost){orders.forEach(o=>{if(o)cost.value.delete(o);});readKeep.set('costOrder',cost);}
}
