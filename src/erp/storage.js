/* =====================================================================
   erp/storage  ·  erp-1.0
   База в IndexedDB по записям (erp/storage-records), экспорт/импорт JSON,
   старт приложения.
   IN : —
   OUT: —
   Правило: файл не содержит бизнес-логику доменов; он вызывает их публичные
   normalize/validate hooks и отвечает только за безопасный вход→выход.
   ===================================================================== */

/* One browser database has one writer. Web Locks protects the entire write
   session. The writer is the tab you are working in (owner, 2 October 2026):
   a tab takes over by itself when it is opened, shown, clicked, typed or
   scanned in. The other tab always gives way; its unsaved draft stays in its
   own memory and comes back, on top of the latest data, when you return.
   One exception (owner, 22.10.2026): a tab whose write failed keeps the
   writer until Retry save or Export there.
   Старый ключ localStorage `glazing_system_v1` больше не читается и не
   удаляется (владелец, 20.10.2026: старт пустой); его имя осталось у замка
   и канала вкладок. */
const STORAGE_KEY='glazing_system_v1',STORAGE_LOCK=STORAGE_KEY+'-writer',STORAGE_RELOAD_KEY=STORAGE_KEY+'-reloaded-for';
let storageWriter=false,storageRelease=null,storageChannel=null,storageStarting=true;
let storageWarningShown=false,storageLastError='',storageLastSaved='',storageDepth=0,storageCommanding=false;
let storageRecovery=false,storageBackupAt='',storageTakeover=null,storageHandoffFailed=false,storageCopyAt='';
/* Запись идёт в фоне: действие не ждёт диска. storageBusy — запись в пути,
   storageQueued — изменения, которые уйдут следующей транзакцией,
   storageFailed — не записанное (полоса «Not saved» и Retry save),
   storageCloudQueued — правки склада cloud, что уйдут той же транзакцией. */
let storageRev=0,storageBusy=false,storageQueued=null,storageFailed=null,storageFlushWaiters=[],storageCloudQueued=[];
/* Незаписанное держит запись (владелец, 22.10.2026): вкладка не отдаёт её
   другой, пока здесь не нажмут Retry save или Export. Иначе Retry потом
   клал старое поверх того, что сохранила другая вкладка (проверка Codex).
   storageFailedExported — незаписанное уже в файле Export; storageOtherHeld —
   другая вкладка ответила, что держит запись. */
let storageCommandError='',storageFailedExported=false,storageOtherHeld=false,storageTakeoverAbort=null;
/* Проверка версии (владелец, 21.10.2026). Главная — последняя открытая
   версия: открылась вкладка другой сборки — эта больше ничего не пишет,
   иначе её нормализация срезала бы новые графы. storageStale — сборка,
   из-за которой вкладка устарела. */
let storageStale='',storageBuildAtLoad='',storageApplying=Promise.resolve(),storageReadyResolve=null;
let storageUsage=null,storageUsageAt=0;
/* Метка TEST: база симулятора (владелец, 20.10.2026). Пока она есть — чип
   TEST DATA на любом экране, настоящую базу поверх не импортировать. */
let storageTest=false;
/* «Last action 230 ms» у администратора внизу: от клика или Enter (сканер
   тоже шлёт Enter) до готового экрана. Для сверки настоящего ПК цеха с
   замером tools/perf-year.js (задание «База», этап 2). Перерисовка в том же
   шаге, что и клик, — его ответ, сколько бы ни шла (Overview на слабом ПК —
   минута). Позже клика — ждём до 30 с; дольше — цифры нет, а не прежняя
   (проверка Codex 22.10.2026).
   До картинки на экране, а не до конца расчёта (владелец 18.12.2026: «на виндовсе 50 мс показывает, но как будто замораживает
   отклик»): после render браузер ещё раскладывает и рисует. Клик без полной перерисовки (чертёж, меню) — по своему кадру: раньше
   он ждал чужой перерисовки, и «1114 мс» стояло у мгновенного действия. Выбор в списке и правка поля считаются от выбора (change).
   Клик без перерисовки закрывает следующее действие человека (нажатие, клавиша, ввод): перерисовка после него — не ответ на
   тот клик. Строка состояния обновилась сама (afterRender без render: синхронизация) — тоже не ответ. */
let storageActionAt=0,storageLastAction=null,storageActionNow=false,storageActionDraw=0;
/* От самого нажатия (timeStamp): пока страница занята, клик ждёт в очереди, и это ожидание — тоже её время (план 18.12.2026). */
function storageActionStart(e){
 const now=performance.now(),at=storageActionAt=e&&e.timeStamp>0&&e.timeStamp<now?e.timeStamp:now;storageActionNow=true;storageActionDraw=renderCount;setTimeout(()=>{storageActionNow=false;},0);
 storageActionFrame(at,()=>storageActionAt===at);
}
/* Кадр показан: сообщение из requestAnimationFrame приходит после раскладки и рисования. Вкладка не видна — кадров нет. */
function storageActionFrame(at,ok){
 if(document.visibilityState!=='visible')return;
 requestAnimationFrame(()=>{const c=new MessageChannel();c.port1.onmessage=()=>{c.port1.close();if(!ok())return;
  storageLastAction=Math.round(performance.now()-at);const el=document.querySelector('[data-last-action]');if(el)el.textContent='Last action '+storageLastAction+' ms';};c.port2.postMessage(0);});
}
function storageActionOver(){if(!storageActionNow)storageActionAt=0;}
['pointerdown','keydown','input'].forEach(t=>document.addEventListener(t,storageActionOver,true));
document.addEventListener('click',storageActionStart,true);
document.addEventListener('change',storageActionStart,true);
document.addEventListener('keydown',e=>{if(e.key==='Enter')storageActionStart(e);},true);
/* The pre-import copy takes as much space as the database itself. It is
   kept for a week and dropped earlier when an ordinary save would otherwise
   fail for lack of space; a broken database keeps it untouched. */
const STORAGE_BACKUP_DAYS=7;
let storageBackupPresent=false,storageImporting=false;
function storageBuildId(){return typeof ERP_BUILD!=='undefined'?String(ERP_BUILD):'dev';}
function storageBackupCheck(){
 if(!storageBackupPresent||!storageWriter||storageRecovery)return Promise.resolve();
 return Date.now()-Date.parse(storageCopyAt)<=STORAGE_BACKUP_DAYS*864e5?Promise.resolve():storageBackupDrop();
}
function storageBackupDrop(){
 storageBackupPresent=false;storageCopyAt='';
 return storageIdbCopyDrop().catch(e=>console.warn('Pre-import copy was not removed:',e.message));
}
function storageInvalidate(lines,orders){
 if(typeof stationRouteCache!=='undefined')stationRouteCache=new Map();
 if(typeof prodBoardCache!=='undefined')prodBoardCache={stamp:'',data:null};
 if(typeof stationAreaCache!=='undefined')stationAreaCache=new Map();
 if(typeof glassCutCache!=='undefined')glassCutCache=null;
 /* Эти три узнавали перемену по длине списка или номеру батча: чужая запись
    на месте (тот же ключ) или новый раскрой того же батча их не сбрасывали. */
 if(typeof stationFrozenIndex!=='undefined')stationFrozenIndex={list:null,size:-1,map:null};
 if(typeof stkSheetCache!=='undefined')stkSheetCache={batch:'',map:null};
 if(typeof orderLogCreators!=='undefined')orderLogCreators={ref:null,n:-1,map:null};
 /* Reports: доставка узнавала перемену по длине и статусу PS — смену
    водителя, города, времени выезда не видела (аудит 25.10.2026, R-6). */
 if(typeof repDeliveryCache!=='undefined')repDeliveryCache={stamp:'',rows:null};
 /* Shop — по числу сканов и заказов: отмену юнитов, Hold и новый срок не видел до следующего скана (24.12.2026). */
 if(typeof repShopCache!=='undefined')repShopCache={stamp:'',rows:null};
 if(typeof repCustomerNames!=='undefined')repCustomerNames=null;
 if(typeof repSoldCache!=='undefined'){repSoldCache={stamp:'',sets:new Map()};repSoldByOrder=new Map();}
 /* Посчитанные графики отчёта — по прежним данным (views/reports). */
 if(typeof repResultsDrop==='function')repResultsDrop();
 if(typeof readMemoReset==='function')readMemoReset(lines,orders);
 /* Пересборка таблицы (откат, чужая запись) — строки просмотра из архива на место. */
 if(typeof archiveVisitKeep==='function')archiveVisitKeep();
}
/* Откат — из опорного состояния (то, что лежит в базе): возвращаются только
   таблицы, которые изменились. before — несохранённое до команды
   (storageCommand): оно остаётся в памяти, как было. */
function storageRollback(before){
 let changes;try{changes=storageDiff(DB);}catch(e){console.warn('Rollback skipped:',e.message);return;}
 /* Таблица, которую команда не меняла, остаётся теми же объектами: на них
    держат ссылки открытые окна и формы. */
 const key=c=>c.tbl+'\u0000'+c.id,sig=c=>c.del?'-':c.seq+'\u0000'+c.data,part=c=>c.tbl==='_meta'?'_meta\u0000'+c.id:c.tbl;
 const pre=new Map((before||[]).map(c=>[key(c),sig(c)])),post=new Map(changes.map(c=>[key(c),sig(c)])),moved=new Set();
 changes.concat(before||[]).forEach(c=>{const k=key(c);if(pre.get(k)!==post.get(k))moved.add(part(c));});
 if(!moved.size)return;
 storageRestore(changes.filter(c=>moved.has(part(c))),(before||[]).filter(c=>moved.has(part(c))));storageInvalidate();
}
/* Архив (задание «База», этап 3). Строка, которую команда уносит в архив,
   для сравнения базы выглядит удалённой — touch() превращает такое
   «удалено» в перенос в склад cold той же записью. storageColdImport —
   архив из файла Import (заменяет весь архив). */
let storageColdPending=new Map(),storageColdImport=null,storageColdWarm=new Set(),storageArchivePending=new Map();
/* Указатель архива (erp/archive): строка Sales ушедшего заказа; null —
   строка снимается (заказ вернулся в работу). Пишется той же записью. */
function storageArchiveIndex(id,row){storageArchivePending.set(id,row);}
function storageColdMove(tbl,row,owners,month){
 const list=DB[tbl],i=Array.isArray(list)?list.indexOf(row):-1,id=storageRowKey(tbl,row);
 if(i<0||!id||!storageTableIds(tbl,list))throw new Error('This record cannot go to the archive.');
 storageColdPending.set(tbl+'\u0000'+id,{tbl,id,owners:owners||[],month:month||'',data:JSON.stringify(row)});list.splice(i,1);
}
/* Много строк одной таблицы — одним проходом (archiveRun). Таблица без
   надёжного ключа хранится целиком — её строки остаются в работе. */
function storageColdMoveAll(tbl,list){
 const rows=DB[tbl];if(!Array.isArray(rows)||!list.length)return;
 if(!storageTableIds(tbl,rows)){console.warn('Archive skipped table '+tbl+': it has no row keys.');return;}
 const set=new Set(list.map(x=>x.row));
 list.forEach(x=>{const id=storageRowKey(tbl,x.row);storageColdPending.set(tbl+'\u0000'+id,{tbl,id,owners:x.owners||[],month:x.month||'',data:JSON.stringify(x.row)});});
 DB[tbl]=rows.filter(r=>!set.has(r));
}
/* Строка, которая сейчас уходит в архив или возвращается из него (или
   открыта из архива на просмотр): журнал заказа не пишет её «Deleted» или
   «Created» (erp/sales/order-log). */
function storageColdMoving(tbl,id){const k=tbl+'\u0000'+id,v=storageVisit.get(tbl);return storageColdPending.has(k)||storageColdWarm.has(k)||!!v&&v.has(id);}
/* Одна запись из архива — на своё место по seq (внутри действия). */
/* Запись уже в работе (общая оплата двух заказов вернулась с первым из них,
   а сервер до отправки ещё отдаёт её из архива) — остаётся своя, она новее:
   вторая копия удваивала деньги (аудит Codex 08.11.2026, C9). */
function storageColdPut(r){
 if(!Array.isArray(DB[r.tbl]))DB[r.tbl]=[];const rows=DB[r.tbl],base=storageBase.get(r.tbl)||new Map(),seqOf=x=>{const b=base.get(storageRowKey(r.tbl,x));return b?b.s:Infinity;};
 if(base.has(r.id))return;
 let lo=0,hi=rows.length;while(lo<hi){const mid=(lo+hi)>>1;if(seqOf(rows[mid])<r.seq)lo=mid+1;else hi=mid;}
 rows.splice(lo,0,JSON.parse(r.data));storageColdWarm.add(r.tbl+'\u0000'+r.id);
}
function storageColdApply(changes){
 if(storageColdImport){changes.unshift({tbl:'',id:'',coldClear:true});storageColdImport.cold.forEach(r=>changes.push({tbl:r.tbl,id:r.id,seq:r.seq,data:r.data,cold:true,owners:r.owners||[],month:r.month||''}));
  storageColdImport.archive.forEach(a=>changes.push({tbl:'_archive',id:a.id,seq:0,data:JSON.stringify(a.row)}));storageColdImport=null;}
 storageArchivePending.forEach((row,id)=>changes.push(row?{tbl:'_archive',id,seq:0,data:JSON.stringify(row)}:{tbl:'_archive',id,del:true}));storageArchivePending.clear();
 if(storageColdWarm.size){changes.forEach(c=>{if(!c.del&&!c.cold&&storageColdWarm.has(c.tbl+'\u0000'+c.id))c.warm=true;});storageColdWarm.clear();}
 if(!storageColdPending.size)return changes;
 changes.forEach(c=>{const p=c.del&&storageColdPending.get(c.tbl+'\u0000'+c.id);if(!p)return;const b=storageBase.get(c.tbl),was=b&&b.get(c.id);
  Object.assign(c,{cold:true,seq:was?was.s:0,data:p.data,owners:p.owners,month:p.month});delete c.del;storageColdPending.delete(c.tbl+'\u0000'+c.id);});
 /* Строка, ещё не записанная в базу, уходит в архив как есть. */
 storageColdPending.forEach(p=>changes.push({tbl:p.tbl,id:p.id,seq:0,data:p.data,cold:true,owners:p.owners,month:p.month}));
 storageColdPending.clear();return changes;
}
/* Вернуть из архива записи заказа (NCR, поздняя оплата): строки встают в
   DB на своё место по seq, их запись забирает их из склада cold. */
async function storageColdBring(owner){
 await storageFlush();
 const got=await storageColdOf(owner);if(!got.length)return {ok:true,value:0};
 return storageCommand(()=>{got.forEach(storageColdPut);return got.length;});
}
const STORAGE_UNSAVED_TABLES=new Set(['shapeDef']);
/* Область записи (задание «База», после П5). Горячая команда называет, что
   меняет: {таблица: true} — всю, {таблица: [ключи]} — эти строки (новые,
   удалённые и сдвинутые видны всегда); функция — то же из ответа команды
   (Undo и перекладка узнают свои сканы по ходу). touch() сравнивает только это: на
   годе цеха полное сравнение стоило секунды на каждом действии. Тесты
   (GF_SCOPE_CHECK) сравнивают всю базу до и после и ловят правку вне
   области; в программе пропущенное дозапишет полное сравнение в простое
   (storageSweepLater). Журналы заказа и Master Data — новые строки всегда. */
const STORAGE_SCOPE_ALWAYS={shapeDef:true,orderEvent:[],masterDataEvent:[]};
let storageScope=null,storageSweepTimer=null;
/* Фигуры правят на месте только в открытом заказе (soDraft); без него —
   только новые, удалённые и сдвинутые: скан не сравнивает каждую фигуру
   базы (задание «База», скан подряд). */
/* exact — фигуры только названные, даже при открытом заказе (ввод размера
   строки пишет одну свою фигуру). */
function storageScopeMap(scope,exact){
 const m=new Map(),always=typeof soDraft!=='undefined'&&soDraft&&!exact?STORAGE_SCOPE_ALWAYS:Object.assign({},STORAGE_SCOPE_ALWAYS,{shapeDef:[]});
 [always,scope].forEach(s=>Object.keys(s).forEach(k=>{
  const v=s[k],had=m.get(k);if(v===true||had===null){m.set(k,null);return;}
  const set=had||new Set();[...v].forEach(id=>{if(id!=null&&id!=='')set.add(String(id));});m.set(k,set);
 }));
 return m;
}
function storageScopeSig(){return new Map(storageDiff(DB).map(c=>[c.tbl+'\u0000'+c.id,c.del?'-':c.seq+'\u0000'+c.data]));}
function storageScopeCheck(before){
 const out=[];storageScopeSig().forEach((v,k)=>{if(before.get(k)!==v)out.push(k.replace('\u0000',':'));});
 if(out.length)console.error('Outside scope: '+out.slice(0,6).join(', ')+' · '+String(new Error().stack).split('\n').slice(3,5).map(x=>x.trim().split(' ')[1]).join(' < '));
}
/* Несохранённое после записи — для проверки touchScope (только в тестах). */
function storageScopeMark(){if(typeof window!=='undefined'&&window.GF_SCOPE_CHECK)try{storageScopeLast=storageScopeSig();}catch(e){storageScopeLast=null;}}
/* Полное сравнение — когда полминуты не трогают клавиши и мышь (как уход в
   архив): пропущенное областью записи не потеряется. Идёт кусками по 30 мс:
   целиком на годе это 3,5 с на слабом ПК, и скан в эту секунду ждал бы.
   Ищет строки, изменённые на месте, и пишет их вместе с новыми, удалёнными
   и сдвинутыми строками всех таблиц. Запись посреди прохода — заново позже.
   Ответ — Promise: true, когда записано. */
function storageSweepLater(){
 if(storageSweepTimer||typeof window!=='undefined'&&window.GF_NO_ARCHIVE)return;
 storageSweepTimer=setTimeout(storageSweep,30e3);
}
function storageSweep(){
 if(storageDepth||typeof salesSaveJob!=='undefined'&&salesSaveJob||typeof archiveInputAt!=='undefined'&&Date.now()-archiveInputAt<30e3){storageSweepTimer=setTimeout(storageSweep,30e3);return Promise.resolve(false);}
 storageSweepTimer=null;if(!storageWriter||storageRecovery||storageStale)return Promise.resolve(false);
 const at=storageBaseRev,it=storageSweepSteps();
 return new Promise(done=>{
  const step=()=>{
   storageSweepTimer=null;
   if(storageBaseRev!==at||storageDepth||!storageWriter||storageStale){storageSweepLater();done(false);return;}
   const t=performance.now();let r;do{r=it.next();}while(!r.done&&performance.now()-t<30);
   if(!r.done){storageSweepTimer=setTimeout(step,0);return;}
   storageScope=storageScopeMap(r.value);let saved;try{saved=touch();}finally{storageScope=null;}done(saved);
  };
  step();
 });
}
/* Пересчёт готовых цифр после обновления программы (аудит 29.10.2026, А2).
   С #372 F5 доверяет цифрам раскроев (остатки, отход, Waste by order) и
   статусам заказов по накладным своей базы. Метка counted (склад meta) —
   сборка, которая их пересчитала и записала. Другая — F5 не ждёт
   (владелец, 29.10.2026: «зачем загружать, если не используем»): пересчёт
   в простое кусками по 30 мс, как сверка; пишется только изменившееся,
   потом метка. Запись посреди прохода — проход заново позже: цифры не
   считаются по устаревшей картине. Раскрой, где часть заказов батча в
   архиве, остаётся как есть (cutPlanPartArchived). Ответ — Promise: true,
   когда записано и метка поставлена. */
let storageRecountTimer=null;
function storageRecountLater(){
 if(storageRecountTimer||typeof window!=='undefined'&&window.GF_NO_ARCHIVE)return;
 storageRecountTimer=setTimeout(storageRecount,30e3);
}
function storageRecount(){
 storageRecountTimer=null;
 if(storageRecovery||storageStale)return Promise.resolve(false);
 if(!storageWriter||storageDepth||typeof salesSaveJob!=='undefined'&&salesSaveJob||typeof archiveInputAt!=='undefined'&&Date.now()-archiveInputAt<30e3){storageRecountLater();return Promise.resolve(false);}
 const at=storageBaseRev,it=storageRecountSteps();
 return new Promise(done=>{
  const step=()=>{
   if(storageBaseRev!==at||storageDepth||!storageWriter||storageStale){storageRecountLater();done(false);return;}
   const t=performance.now();let r;readScope(()=>{do{r=it.next();}while(!r.done&&performance.now()-t<30);});
   if(!r.done){setTimeout(step,0);return;}
   if(!touchScope(r.value)){done(false);return;}
   storageFlush().then(ok=>ok&&storageIdbMetaPut('counted',storageBuildId()).then(()=>true)).catch(()=>false).then(ok=>done(!!ok));
  };
  step();
 });
}
function* storageRecountSteps(){
 const plans=[],orders=[],byNo=new Map((DB.glassBatch||[]).map(b=>[b.number,b])),list=(DB.cutPlan||[]).slice();
 for(let i=0;i<list.length;i++){
  const p=list[i];
  if(p&&Array.isArray(p.groups)&&typeof cutPlanRefresh==='function'&&!cutPlanPartArchived(byNo.get(p.batch))){const was=JSON.stringify(p);try{cutPlanRefresh(p);}catch(e){}if(JSON.stringify(p)!==was)plans.push(p.batch);}
  if(i%10===9)yield;
 }
 if(typeof shippingSyncOrder==='function'){
  const ctx=shippingCtxBuild(),open=(DB.salesOrder||[]).filter(o=>['ready','shipping'].includes(o.status));
  for(let i=0;i<open.length;i++){
   const o=open[i],was=JSON.stringify(o);
   shippingCtxNow=ctx;try{shippingSyncOrder(o,o.updatedAt);}finally{shippingCtxNow=null;}
   if(JSON.stringify(o)!==was)orders.push(o.id);
   if(i%20===19)yield;
  }
 }
 return {cutPlan:plans,salesOrder:orders};
}
/* Область прохода: каждая таблица с ключами строк, изменённых на месте
   (новые, удалённые и сдвинутые видны и так), таблица одной записью и всё,
   что не таблица, — целиком. Паузы (yield) — через каждые 200 строк. */
function* storageSweepSteps(){
 const scope={},keys=new Set(Object.keys(DB));storageBase.forEach((m,tbl)=>keys.add(tbl));
 (storageBase.get('_meta')||new Map()).forEach((x,k)=>keys.add(k));keys.delete('_meta');
 for(const tbl of keys){
  const rows=DB[tbl],base=storageBase.get(tbl);
  if(!Array.isArray(rows)||!base||base.has('*')){scope[tbl]=true;continue;}
  const vis=storageVisit.get(tbl),ids=[];scope[tbl]=ids;
  for(let i=0;i<rows.length;i++){
   const id=storageRowKey(tbl,rows[i]),b=id&&base.get(id);
   if(b&&!(vis&&vis.has(id))&&JSON.stringify(rows[i])!==b.t)ids.push(id);
   if(i%200===199)yield;
  }
  yield;
 }
 return scope;
}
function storageCommand(fn,scope){
 if(storageDepth){try{return {ok:true,value:fn()};}catch(e){return {ok:false,error:e.message};}}
 if(!storageWriter||storageRecovery||storageStale)return {ok:false,error:storageRecovery?'Restore or export the unreadable database before editing.':storageReadOnlyText()};
 const wasDirty=dirty,draftBefore=typeof soDraft==='undefined'?null:JSON.stringify(soDraft);
 /* Что в памяти ещё не записано до команды: при отказе вернётся и оно.
    Не записаны бывают только фигуры открытого заказа (DB.shapeDef меняется
    до Update) — второе сравнение всей базы на каждом действии стоило
    столько же, сколько первое (задание «База», П5). */
 /* Без открытого заказа фигуры на месте не правят — только новые и
    удалённые, без JSON каждой фигуры (задание «База», скан подряд). */
 let before;try{before=storageDiff(DB,typeof soDraft!=='undefined'&&soDraft?STORAGE_UNSAVED_TABLES:new Map([...STORAGE_UNSAVED_TABLES].map(k=>[k,new Set()])));}catch(e){before=[];}
 let scopeBefore=null;if(scope&&typeof window!=='undefined'&&window.GF_SCOPE_CHECK)try{scopeBefore=storageScopeSig();}catch(e){}
 /* Таблицы разделов: что запишет команда, должен отметить свой раздел (erp/sections). */
 if(typeof sectionGuardReset==='function')sectionGuardReset();
 storageDepth++;let writeFail=false;
 try{
  const value=fn();if(value===false||value&&value.error)throw new Error(value&&value.error||'The operation could not be completed.');
  storageDepth--;storageCommanding=true;storageScope=scope?storageScopeMap(typeof scope==='function'?scope(value):scope):null;
  let saved;try{saved=touch();}finally{storageCommanding=false;storageScope=null;}
  if(saved===false){writeFail=true;throw new Error(storageLastError||'Not saved. Retry the operation.');}
  if(scopeBefore)storageScopeCheck(scopeBefore);
  if(scope)storageSweepLater();
  cloudIntent(null);return {ok:true,value};
 }catch(e){cloudIntent(null);storageDepth=0;storageCommanding=false;storageColdPending.clear();storageColdImport=null;storageColdWarm.clear();storageArchivePending.clear();storageRollback(before);dirty=wasDirty;if(draftBefore!==null&&JSON.stringify(soDraft)!==draftBefore)soDraft=JSON.parse(draftBefore);storageInvalidate();
  /* «Not saved» и полоса — только когда не удалась запись; отказ проверки
     команды пишет свой текст тот, кто её вызвал (аудит 24.11.2026, О6). */
  storageCommandError=e.message;if(writeFail)storageLastError=e.message;return {ok:false,error:e.message};}
}
/* Запись правки, сделанной до вызова (раскрой: Build и правки листа, порядок
   батчей): touch() только по области scope, как у storageCommand. Вне
   области не сравнивается — пропущенное поймает storageSweep. В тестах
   (GF_SCOPE_CHECK) — та же проверка, что у команды: что изменилось после
   прошлой записи и осталось несохранённым — «Outside scope». */
let storageScopeLast=null;
function touchScope(scope,exact){
 if(storageDepth)return true;
 const prev=storageScopeLast;
 storageScope=storageScopeMap(scope,exact);
 let saved;try{saved=touch();}finally{storageScope=null;}
 /* Проверка — только после настоящей записи (симулятор подменяет touch). */
 if(saved&&prev&&storageScopeLast!==prev)storageScopeCheck(prev);
 if(saved)storageSweepLater();
 return saved;
}
function touch(){
 if(storageDepth)return true;
 if(!storageWriter||storageRecovery||storageStale){
  if(storageStarting)return false;
  storageLastError=storageRecovery?'The stored database needs recovery. Export it before editing.':storageReadOnlyText();
  if(!storageRecovery&&!storageCommanding)storageRollback();
  if(!storageWarningShown){storageWarningShown=true;alert(storageLastError);}return false;
 }
 try{
  /* Журнал заказа: события по разнице с тем, что лежит в базе (erp/sales/order-log). */
  const only=storageScope;
  if(typeof orderLogCapture==='function'&&(!only||only.has('salesOrder')))orderLogCapture(only&&only.get('salesOrder'));
  /* Счётчик номеров стёкол — раньше базы (erp/production/glass-batches). */
  if(typeof glassIdMarkSave==='function')glassIdMarkSave();
  /* Журнал Master Data — по тому же набору изменений (erp/masterdata/md-log):
     пополнился — набор собирается заново, чтобы записи журнала ушли с правкой. */
  let diff=storageDiff(DB,only);if(typeof mdLogCapture==='function'&&mdLogCapture(diff))diff=storageDiff(DB,only);
  /* Отметка «оплачен» для компьютеров без цен (erp/finance/pay-state) — той же записью. */
  if(typeof finPayCapture==='function'&&finPayCapture(diff,only))diff=storageDiff(DB,only);
  const changes=storageColdApply(diff);
  /* Тесты: запись команды тронула таблицу раздела без его отметки — ошибка в консоли. */
  if(typeof window!=='undefined'&&window.GF_SCOPE_CHECK&&typeof sectionGuardCheck==='function')sectionGuardCheck(changes,!!only);
  /* Ничего не изменилось (старт без новых граф) — и отмечать нечего. */
  if(!changes.length){storageLastError=storageFailed?storageLastError:'';storageScopeMark();return true;}
  /* Сервер (erp/cloud-sync.js): набор встаёт в очередь отправки той же записью. */
  const out=typeof cloudOutbox==='function'?cloudOutbox(changes):null;
  storageWrite(changes,out&&out.ops);if(out)out.done();storageBaseApply(changes,true);if(typeof archiveIndexApply==='function')archiveIndexApply(changes.filter(c=>c.tbl==='_archive').map(c=>[c.id,c.del?null:JSON.parse(c.data)]),changes.some(c=>c.coldClear));
  storageLastSaved=new Date().toISOString();storageLastError='';storageWarningShown=false;dirty=true;
  /* Записаны только заказы и их журнал (Notes, On Hold) — память себестоимости других заказов остаётся (readMemoReset). */
  const orders=changes.every(c=>(c.tbl==='salesOrder'||c.tbl==='orderEvent')&&!c.cold&&!c.coldClear)?changes.filter(c=>c.tbl==='salesOrder').map(c=>(DB.salesOrder||[]).find(o=>o.id===c.id)):null;
  storageInvalidate(changes.every(c=>c.tbl==='shapeDef'),orders);storageScopeMark();return true;
 }catch(e){
  storageLastError=storageStale?storageReadOnlyText():'Not saved. Your operation is still open; retry or export your changes.';
  if(!storageCommanding)storageRollback();
  console.error('Database write failed:',e);
  if(!storageWarningShown){storageWarningShown=true;alert(storageLastError);}return false;
 }
}
/* Начать запись набора изменений. Синхронно отказывает, если прошлая запись
   не удалась (сначала Retry save) или вкладка устарела, — тогда действие
   откатывается. Сама запись идёт одной транзакцией в фоне; тесты подменяют
   эту функцию, чтобы проверить отказ. cloud — правки склада cloud. */
function storageWrite(changes,cloud){
 if(storageStale)throw new Error(storageReadOnlyText());
 if(storageFailed)throw new Error('Not saved. Retry the save first.');
 if(cloud&&cloud.length)storageCloudQueued.push(...cloud);
 if(!changes.length&&!storageCloudQueued.length)return;
 storageQueued=storageQueued?storageMerge(storageQueued,changes):changes.slice();
 if(!storageBusy)storageWriteNext();
}
function storageWriteNext(){
 const changes=storageQueued,cloud=storageCloudQueued;storageQueued=null;storageCloudQueued=[];
 if(!changes||!changes.length&&!cloud.length){storageBusy=false;storageFlushWaiters.splice(0).forEach(r=>r(!storageFailed));return;}
 storageBusy=true;
 /* Метка TEST — часть базы: пишется той же транзакцией, едет другим вкладкам. */
 const rev=storageRev+1,build=storageBuildId(),test=storageTest;
 storageIdbWrite(changes,rev,build,test,cloud).then(()=>{
  storageRev=rev;
  if(storageChannel)try{storageChannel.postMessage({type:'saved',build,rev,test,keys:changes.map(c=>[c.tbl,c.id])});}catch(e){}
  storageUsageCheck();storageWriteNext();
 },e=>{storageCloudQueued=cloud.concat(storageCloudQueued);storageWriteFailed(changes,e);});
}
function storageWriteFailed(changes,e){
 /* Нет места: сначала уходит копия до импорта, затем один повтор. */
 if(storageQuotaError(e)&&storageBackupPresent&&!changes.retried){
  storageBackupDrop().then(()=>{const again=storageQueued?storageMerge(changes,storageQueued):changes;again.retried=true;storageQueued=again;storageWriteNext();});
  return;
 }
 storageFailed=storageQueued?storageMerge(changes,storageQueued):changes;storageQueued=null;storageBusy=false;
 storageLastError='Not saved. Retry or export your changes.';
 console.error('Database write failed:',e);
 storageFlushWaiters.splice(0).forEach(r=>r(false));
 if(!storageWarningShown){storageWarningShown=true;alert(storageLastError);}
 afterRender();
}
/* Повтор — только у вкладки, которая пишет: незаписанное держит запись. */
function storageRetry(){
 const changes=storageFailed;if(!changes||!storageWriter||storageStale)return;
 storageFailed=null;storageFailedExported=false;storageLastError='';storageWarningShown=false;
 storageWrite(changes);afterRender();
}
function storageHolds(){return !!storageFailed&&!storageFailedExported&&!storageStale;}
function storageTellHeld(){if(storageChannel)try{storageChannel.postMessage({type:'writer-held'});}catch(e){}}
/* Ждать, пока всё начатое дойдёт до базы: true — записано, false — нет. */
function storageFlush(){return !storageBusy&&!storageQueued?Promise.resolve(!storageFailed):new Promise(r=>storageFlushWaiters.push(r));}
function storageQuotaError(e){return !!e&&(e.name==='QuotaExceededError'||e.name==='NS_ERROR_DOM_QUOTA_REACHED'||e.code===22||e.code===1014);}
function storageReadOnlyText(){return storageStale?'A newer version is open. Reload this tab.':storageTakeover?'Switching editing to this tab — repeat the action in a moment.':'Glass Farm is busy in another tab. Click here to continue, or close the other tab.';}
/* Место. Браузер даёт базе гигабайты; persist просит не стирать её при
   нехватке места на диске. Размер — администратору внизу экрана, больше
   80 % того, что даёт браузер, — полоса для всех. */
function storageUsageCheck(){
 if(!navigator.storage||!navigator.storage.estimate||Date.now()-storageUsageAt<30000)return;
 storageUsageAt=Date.now();
 navigator.storage.estimate().then(e=>{storageUsage={usage:+e.usage||0,quota:+e.quota||0};afterRender();}).catch(()=>{});
}
function storageUsageFull(){return !!storageUsage&&storageUsage.quota>0&&storageUsage.usage/storageUsage.quota>0.8;}
/* Footer: a calm status line. Problems that stop the work go to the alert
   bar above the screen, which is visible on the station and tablet too. */
function storageStatusHTML(){
 const text=storageRecovery?'Database recovery needed':!navigator.locks?'Editing unavailable in this browser':storageStale?'Older version':storageLastError?'Not saved':storageWriter?'Editing here':'Editing in another tab';
 const admin=accessCan(ACCESS_ADMIN);
 return '<div class="storage-status'+(storageLastError||storageRecovery||storageStale?' bad':'')+'" role="status"><span>'+esc(text)+'</span>'+
  (storageLastSaved&&!storageLastError?'<small>Saved '+esc(new Date(storageLastSaved).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}))+'</small>':'')+
  (typeof cloudSyncText==='function'&&cloudSyncText()?'<small data-cloud-sync-foot>Server: '+esc(cloudSyncText())+'</small>'+(cloudSync.warn?'<small data-cloud-warn-foot class="warn" title="Click to hide" '+onAct('click',storageCloudWarnHide)+'>'+esc(cloudSync.warn)+'</small>':'')
   :typeof cloudJoinOpen==='function'&&!cloudConfig().session?'<button type="button" data-cloud-join-foot '+onAct('click',cloudJoinOpen)+'>Connect server</button>':'')+
  (admin&&storageUsage?'<small>DB '+esc(String(Math.max(1,Math.round(storageUsage.usage/1048576))))+' MB</small>':'')+
  (admin&&storageLastAction!=null?'<small data-last-action>Last action '+storageLastAction+' ms</small>':'')+'</div>';
}
function storageCloudWarnHide(){cloudWarnHide();render();}
/* Упавшее действие молча ничего не делало (аудит 24.11.2026, Н2): ошибка
   страницы — полосой с её текстом, пока не скроют. Ошибку не гасим — консоль и
   тесты (t.errs) её видят. Картинки и скрипты, которые не загрузились, — не она. */
let storageCrash='';
function storageCrashShow(err){
 const m=String(err&&(err.message||err)||'').trim();if(!m||/ResizeObserver loop/.test(m))return;
 storageCrash=m.length>160?m.slice(0,157)+'…':m;
 const bar=typeof document!=='undefined'&&document.getElementById('storageAlert');if(bar){bar.innerHTML=storageAlertHTML();bar.hidden=!bar.innerHTML;}
}
function storageCrashHide(){storageCrash='';render();}
if(typeof window!=='undefined'){
 window.addEventListener('error',e=>{if(e&&(e.error||e.message)&&!(e.target&&e.target!==window))storageCrashShow(e.error||e.message);});
 window.addEventListener('unhandledrejection',e=>storageCrashShow(e&&e.reason));
}
function storageReload(){location.reload();}
function storageAlertHTML(){
 const text=storageRecovery?'Database recovery needed. '+(storageLastError||''):!navigator.locks?'This browser cannot coordinate editing. Open Glass Farm in a current Chrome, Edge, Firefox or Safari.':storageStale?storageReadOnlyText():storageLastError||(storageUsageFull()?'Storage almost full. Export and tell admin.':'')||(typeof cloudAlertText==='function'?cloudAlertText():'');
 /* Скан, который сервер не принял и повтор не помог (erp/cloud-sync,
    cloudReplayRun): видно и на станции, пока не скроют. */
 const fail=!text&&typeof cloudSync!=='undefined'&&cloudSync.scanFail||[];
 /* Не записалось, а на сайте уже новая версия: Retry здесь нельзя, перезагрузка стёрла бы правку (аудит 28.12.2026, А13). */
 if(storageStale&&storageFailed)return '<span>Not saved, and a newer version is open. Export your changes, then reload.</span><button type="button" '+onAct('click',doExport)+'>Export</button><button type="button" '+onAct('click',storageReload)+'>Reload</button>';
 /* На станции низ экрана скрыт — предупреждение сервера здесь. */
 if(!text&&!fail.length&&!storageCrash&&tab==='station'&&typeof cloudSync!=='undefined'&&cloudSync.warn)return '<span data-cloud-warn>'+esc(cloudSync.warn)+'</span><button type="button" '+onAct('click',storageCloudWarnHide)+'>Hide</button>';
 if(!text&&!fail.length&&storageCrash)return '<span data-crash>Something went wrong: '+esc(storageCrash)+'</span><button type="button" '+onAct('click',storageCrashHide)+'>Hide</button>';
 if(fail.length)return '<span data-scan-fail>Not saved on the server: '+esc(fail.slice(0,3).map(f=>(f.undo?'Undo ':f.act==='break'?'Recut ':'')+f.piece+' · '+f.station).join(', ')+(fail.length>3?' +'+(fail.length-3)+' more':''))+(fail.some(f=>f.act==='break')?'. Do it again.':'. Scan again.')+'</span><button type="button" '+onAct('click',cloudScanFailHide)+'>Hide</button>';
 if(!text)return '';
 return '<span>'+esc(text)+'</span>'+
  (storageStale||typeof cloudSync!=='undefined'&&cloudSync.oldTab?'<button type="button" '+onAct('click',storageReload)+'>Reload</button>':'')+
  (storageFailed&&!storageStale?'<button type="button" '+onAct('click',storageRetry)+'>Retry save</button>':'')+
  (!storageWriter&&!storageRecovery&&!storageStale&&navigator.locks?'<button type="button" '+onAct('click',storageTakeControl)+'>Edit here</button>':'')+
  (storageRecovery?'<button type="button" '+onAct('click',storageExportRecovery)+'>Export original data</button>':'')+
  (storageRecovery&&storageBackupPresent?'<button type="button" '+onAct('click',storageRestoreBackup)+'>Restore pre-import backup</button>':'');
}
function afterRender(){
 if(typeof shapeMenusOnTop==='function')shapeMenusOnTop();
 if(typeof shapeAfterRenderFocus==='function')shapeAfterRenderFocus();
 if(storageActionAt&&renderCount!==storageActionDraw){const at=storageActionAt,ms=performance.now()-at;storageActionAt=0;storageLastAction=storageActionNow||ms<30000?Math.round(ms):null;if(storageLastAction!=null)storageActionFrame(at,()=>!storageActionAt);}
 const host=document.getElementById('storageStatus');if(host)host.innerHTML=storageStatusHTML();
 const alertBar=document.getElementById('storageAlert');if(alertBar){const h=storageAlertHTML();alertBar.innerHTML=h;alertBar.hidden=!h;}
 const chip=document.getElementById('testChip');if(chip)chip.hidden=!storageTest;
 const sync=document.querySelector('[data-station-sync]');if(sync&&typeof stationSyncChip==='function')sync.outerHTML=stationSyncChip()||'<span data-station-sync hidden></span>';
 /* Save в фоне: стекло в углу и полоса в заказе (erp/sales/save-job). */
 if(typeof salesSaveDom==='function')salesSaveDom();
 storageLockButtons();
}
/* Forms remain available for reading. A tab that can take over keeps its
   buttons: the click itself makes it the writer. Without coordination, with
   a broken database or in an older version, persisting controls are off. */
function storageLockButtons(){
 if(storageRecovery||!navigator.locks||storageStale){
  /* Кнопку записи узнаём по имени действия (data-on-click, core/actions). */
  document.querySelectorAll('#app button[data-on-click],#app [data-station-scan]').forEach(el=>{
   const code=el.getAttribute('data-on-click')+'(';
   if(el.hasAttribute('data-station-scan')||/\b(?:save\w*|\w*Save|\w*Create|stationSubmit|stationMark|stationUndoClick|finConfirmApply|finExportQuickBooks|del\w*|carrierSet)\s*\(/.test(code)){
    el.disabled=true;el.title=storageStale?'Reload this tab to edit.':'Activate editing in this tab to change the database.';
   }
  });
 }
}
/* Поля, которые человек изменил с последней отрисовки. */
function storageTypedFields(){
 const app=document.getElementById('app'),changed=el=>el.tagName==='SELECT'?[...el.options].some(o=>o.selected!==o.defaultSelected):el.type==='checkbox'||el.type==='radio'?el.checked!==el.defaultChecked:el.type!=='file'&&el.value!==el.defaultValue;
 return app?[...app.querySelectorAll('input[id],select[id],textarea[id]')].filter(changed):[];
}
/* A redraw caused by another tab must not wipe what is typed: fields the
   user changed since the last draw keep their value, focus and caret. */
function storageRerender(){
 const app=document.getElementById('app');
 const keep=storageTypedFields().map(el=>({id:el.id,type:el.type,value:el.value,checked:el.checked}));
 const a=document.activeElement,focus=a&&a.id&&app&&app.contains(a)?{id:a.id,start:a.selectionStart,end:a.selectionEnd}:null;
 render();
 keep.forEach(k=>{const el=document.getElementById(k.id);if(!el||el.type!==k.type)return;if(k.type==='checkbox'||k.type==='radio')el.checked=k.checked;else el.value=k.value;});
 if(focus){const el=document.getElementById(focus.id);if(el&&document.activeElement!==el){el.focus();try{if(focus.start!=null)el.setSelectionRange(focus.start,focus.end);}catch(e){}}}
}
/* Перерисовать после чужой записи — только если никто не печатает: иначе
   курсор выпрыгивал бы из поля на каждом скане станции. */
function storageRerenderQuiet(){
 /* Экран обновила чужая запись, а не действие человека: в «Last action» не идёт. */
 storageActionAt=0;
 const a=document.activeElement,typing=a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)&&!(a.dataset&&a.dataset.stationScan!==undefined&&!a.value);
 if(!typing)storageRerender();
}
/* Есть ли что терять: черновик заказа, формы разделов (их проверки — в
   window.STORAGE_UNSAVED, по одной на форму) и набранное в полях. Форма
   держит ввод в своём черновике, а у её полей нет id, — по одним полям
   набранного клиента не было видно (проверка Codex 22.10.2026). */
function storageFormsUnsaved(){return (window.STORAGE_UNSAVED||[]).some(f=>{try{return !!f();}catch(e){return false;}});}
function storageHasWork(){
 if(typeof salesDraftHasWork==='function'&&salesDraftHasWork())return true;
 if(storageFormsUnsaved())return true;
 return storageTypedFields().length>0;
}
/* Вкладка устарела: открыта другая сборка. Ничего не начато — вкладка сама
   перезагружается, один раз на сборку (две вкладки разных версий не гоняют
   друг друга по кругу). Начато — полоса «Reload», запись отказывает. Что
   начато — до того, как вкладка отдаст запись и перерисуется. */
function storageMarkStale(by){
 if(storageStale||!by)return;
 const unsaved=storageHasWork()||!!storageFailed;
 storageStale=by;storageLastError=storageReadOnlyText();
 if(storageWriter)storageYield();
 let done='';try{done=sessionStorage.getItem(STORAGE_RELOAD_KEY)||'';}catch(e){}
 if(done!==by&&!unsaved){
  try{sessionStorage.setItem(STORAGE_RELOAD_KEY,by);}catch(e){}
  /* Последняя запись не удалась — не перезагружать: правка только здесь (А13). */
  storageFlush().then(ok=>{if(ok)location.reload();else storageRerender();});return;
 }
 storageRerender();
}
function storageOnMessage(d){
 if(!d||typeof d!=='object')return;
 if(d.type==='release-writer'){if(storageWriter&&storageHolds())storageTellHeld();else if(storageWriter)storageYield();return;}
 /* Ответ на нашу просьбу: там незаписанное — не ждать, сказать почему. */
 if(d.type==='writer-held'){if(storageTakeoverAbort){storageOtherHeld=true;storageTakeoverAbort.abort();}return;}
 if(d.type==='saved')storageOtherHeld=false;
 /* Другая вкладка стёрла базу (Clear database) — эта начинает с пустой. */
 if(d.type==='cleared'){if(storageIdb){storageIdb.close();storageIdb=null;}storageStale='cleared';location.reload();return;}
 if((d.type==='hello'||d.type==='saved')&&d.build&&d.build!==storageBuildId()){storageMarkStale(d.build);return;}
 if(d.type==='saved'&&Array.isArray(d.keys))storageApplying=storageApplying.then(()=>storageApplySaved(d)).catch(e=>console.warn('Live update skipped:',e.message));
}
/* Чужая вкладка записала: прочитать только её записи и вставить в свою DB.
   Несохранённый заказ этой вкладки едет поверх со своими формами строк
   (владелец, 2 октября 2026: большой заказ в одной вкладке, клиент у
   стойки — в другой). */
async function storageApplySaved(d){
 if(storageWriter||storageRecovery||!(d.rev>storageRev))return;
 const keys=d.keys.filter(k=>k[0]!=='_archive'&&k[0]!==''),arch=d.keys.filter(k=>k[0]==='_archive').map(k=>k[1]);
 const got=await storageIdbGet(keys),rows=arch.length?await storageIdbArchiveGet(arch):[];
 if(storageWriter)return;
 const list=keys.map((k,i)=>{const r=got.records[i];return r?{tbl:r.tbl,id:r.id,seq:r.seq,data:r.data}:{tbl:k[0],id:k[1],del:true};});
 /* Испорченная запись — до того, как что-то вставлено: база этой вкладки цела. */
 list.forEach(c=>{if(!c.del&&(typeof c.data!=='string'||!Number.isFinite(c.seq)))throw new Error('A stored record is damaged.');if(!c.del)JSON.parse(c.data);});
 const shapes=typeof soDraft!=='undefined'&&soDraft&&Array.isArray(DB.shapeDef)?{shapeDef:DB.shapeDef.slice()}:null;
 storageApplyRecords(list);storageRev=d.rev;if(typeof d.test==='boolean')storageTest=d.test;
 if(arch.length&&typeof archiveIndexApply==='function')archiveIndexApply(arch.map((id,i)=>[id,rows[i]?rows[i].row:null]),d.keys.some(k=>k[0]===''));
 if(shapes&&typeof salesDraftKeepShapes==='function')salesDraftKeepShapes(shapes,DB);
 storageInvalidate();storageRerenderQuiet();
 const chip=document.getElementById('testChip');if(chip)chip.hidden=!storageTest;
 const sync=document.querySelector('[data-station-sync]');if(sync&&typeof stationSyncChip==='function')sync.outerHTML=stationSyncChip()||'<span data-station-sync hidden></span>';
}
/* Записи пропущены (вкладка спала, сообщение не дошло) — база целиком. */
async function storageReloadAll(){
 const got=await storageIdbReadAll();if(typeof archiveIndexLoad==='function')archiveIndexLoad(got.archive);const next=prepareImportedState(storageJoin(got.records),true);
 if(typeof salesDraftKeepShapes==='function')salesDraftKeepShapes(DB,next);
 storageBaseFrom(got.records);DB=next;storageRev=got.rev;storageTest=got.test===true;storageInvalidate();
}
/* Перед тем как писать: другая сборка писала после того, как эта вкладка
   открылась, — вкладка устарела; пропущены записи — дочитать. Метка TEST —
   из базы: настоящую базу поверх тестовой не пускает ни одна вкладка. */
async function storageCatchUp(){
 await storageApplying;
 const meta=await storageIdbMeta();
 if(meta.build&&meta.build!==storageBuildId()&&meta.build!==storageBuildAtLoad){storageMarkStale(meta.build);return false;}
 if(meta.rev!==storageRev)await storageReloadAll();
 storageTest=meta.test===true;
 return true;
}
function storageTakeControl(){
 if(storageWriter)return Promise.resolve(true);
 if(storageTakeover)return storageTakeover;
 if(storageStale){storageRerender();return Promise.resolve(false);}
 if(!navigator.locks){storageLastError='This browser cannot coordinate editing. Open the file in a current browser.';render();return Promise.resolve(false);}
 storageOtherHeld=false;
 if(storageChannel)storageChannel.postMessage({type:'release-writer'});
 storageTakeover=new Promise(resolve=>{
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),4000);storageTakeoverAbort=abort;
  navigator.locks.request(STORAGE_LOCK,{signal:abort.signal},async lock=>{
   clearTimeout(timer);storageTakeoverAbort=null;
   /* The latest saved data first; this tab's open draft rides on top of it. */
   let ok=true;
   try{ok=await storageCatchUp();}catch(e){storageRecovery=true;storageLastError='Stored data could not be read. Export the original and import a complete backup.';console.warn(e.message);}
   storageTakeover=null;
   if(!ok){storageRerender();resolve(false);return;}
   storageWriter=true;storageWarningShown=false;storageHandoffFailed=false;
   if(!storageRecovery&&!storageFailed)storageLastError='';storageBackupCheck();storageRerender();resolve(true);
   await new Promise(r=>storageRelease=r);
  }).catch(()=>{clearTimeout(timer);storageTakeoverAbort=null;storageTakeover=null;storageWriter=false;storageHandoffFailed=true;
   storageLastError=storageOtherHeld?'Not saved in another tab. Retry or export there.':'Glass Farm is still busy in another tab that does not answer. Close it, then click Edit here.';storageRerender();resolve(false);});
 });
 return storageTakeover;
}
/* Give the writer to the tab the user moved to — always, even with an
   unsaved order or payment here. A draft lives in this tab's memory; only
   the order's line shapes sit in the shared database before Update, so they
   are parked as saved and come back from memory when this tab returns.
   Замок отпускается, когда начатое дошло до базы. Не дошло — вкладка
   держит запись, как при Retry save. Незаписанное уже в файле Export —
   вкладка отдаёт запись и берёт из базы то, что там лежит. */
function storageYield(){
 if(!storageWriter)return;
 const dropped=!!storageFailed&&storageFailedExported&&!storageStale;
 if(dropped){storageFailed=null;storageFailedExported=false;storageLastError='';}
 if(!storageStale)try{const parked=typeof salesDraftParked==='function'?salesDraftParked():null;if(parked){const changes=storageDiff(parked);storageWrite(changes);storageBaseApply(changes,true);}}catch(e){console.warn('Draft shapes were not parked:',e.message);}
 storageWriter=false;
 const release=storageRelease;storageRelease=null;
 storageFlush().then(ok=>{
  if(!ok&&storageHolds()){storageRelease=release;storageWriter=true;storageTellHeld();storageRerender();return;}
  if(release)release();
  if(dropped)storageApplying=storageApplying.then(storageReloadAll).then(storageRerenderQuiet).catch(e=>console.warn('Reload skipped:',e.message));
 });
 storageRerender();
}
/* Run an action as the writer: a scan typed into a tab that is not the writer
   yet waits for the handoff instead of failing. */
function storageWhenWriter(fn){
 if(storageWriter||storageRecovery||storageStale||!navigator.locks)return fn();
 storageTakeControl().then(()=>fn());
}
/* Другая вкладка держит незаписанное — не спрашивать на каждый клик: только
   кнопкой Edit here или когда она снова запишет. */
function storageWantControl(){if(!storageWriter&&!storageStarting&&!storageRecovery&&!storageStale&&!storageTakeover&&!storageOtherHeld&&navigator.locks)storageTakeControl();}
function storageStart(){
 window.storageReady=new Promise(r=>storageReadyResolve=r);
 try{storageChannel=new BroadcastChannel(STORAGE_LOCK);storageChannel.onmessage=e=>storageOnMessage(e.data);}catch(e){}
 if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
 const ready=()=>{storageStarting=false;storageBackupCheck();const tr=performance.now();render();if(storageBootMs)storageBootMs.render=performance.now()-tr;
  /* Другие вкладки узнают, что открыта эта сборка. */
  if(storageChannel&&!storageRecovery)try{storageChannel.postMessage({type:'hello',build:storageBuildId()});}catch(e){}
  storageUsageCheck();finTotalsWarm(0);if(typeof cloudSyncStart==='function')cloudSyncStart();storageReadyResolve();};
 if(!navigator.locks){storageLastError='This browser cannot coordinate editing safely.';boot().then(ready);return;}
 navigator.locks.request(STORAGE_LOCK,{ifAvailable:true},async lock=>{
  storageWriter=!!lock;await boot();ready();
  /* A tab you just opened is where you work: it takes over at once. */
  if(!lock&&document.visibilityState==='visible'&&document.hasFocus())storageTakeControl();
  if(lock)await new Promise(r=>storageRelease=r);
 }).catch(e=>{storageLastError=e.message;storageWriter=false;storageStarting=false;render();if(storageReadyResolve)storageReadyResolve();});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')storageWantControl();});
 window.addEventListener('focus',storageWantControl);
 document.addEventListener('pointerdown',storageWantControl,true);
 document.addEventListener('keydown',storageWantControl,true);
}
/* Черновик заказа живёт только в памяти: F5 или закрытие вкладки стирали его
   без предупреждения. Спрашиваем ровно тогда, когда есть что терять — иначе
   браузер показывал бы диалог на каждом уходе со страницы. Запись, которая
   ещё идёт или не удалась, — тоже потеря. Формы разделов (поставщик,
   агент, Master Data…) — тот же список STORAGE_UNSAVED: F5 стирал их молча
   (аудит Codex 09.11.2026, F14). */
window.addEventListener('beforeunload',function(e){
 const draft=typeof salesDraftHasWork==='function'&&salesDraftHasWork()||storageFormsUnsaved();
 if(!draft&&!storageQueued&&!storageFailed&&!(storageBusy&&!storageStale))return;
 e.preventDefault();e.returnValue='';return '';
});
/* Ушли со страницы, не сохранив заказ: формы строк возвращаются к
   сохранённым, иначе база осталась бы с формами без заказа. */
window.addEventListener('pagehide',function(){
 if(!storageWriter||typeof salesDraftHasWork!=='function'||!salesDraftHasWork()||typeof salesDraftDrop!=='function')return;
 salesDraftDrop(true);
});
/* Discard the order draft while the writer is still held, then release it. */
window.addEventListener('pagehide',()=>{storageWriter=false;if(storageRelease)storageRelease();});
function storageExportEnvelope(){return {format:'glass-erp',schemaVersion:1,exportedAt:new Date().toISOString(),data:DB};}
function storageDownload(name,parts,type){const a=document.createElement('a'),url=URL.createObjectURL(new Blob(Array.isArray(parts)?parts:[parts],{type:type||'application/json'}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
/* Export v2 — построчно (NDJSON): строка заголовка, затем по строке на
   запись — та же запись, что лежит в базе. Файл собирается Blob из частей:
   одной огромной строки нет. Этот же формат — для будущего переноса
   старых данных и обмена с сервером. Пишется то, что в памяти, — и
   то, что ещё не дошло до базы (запись не удалась). */
/* Записи того, что в памяти (и не дошло до базы), — для Export и копии до
   импорта. Пустая таблица — строкой «таблица пуста» (id `*`, data []): без
   неё файл новой установки без клиентов или заказов не возвращался Import'ом. */
function storageHotRecords(){
 /* Сравнение с пустой базой запоминало бы порядок строк (storageSeen) с seq
    от пустой базы — следующая запись с областью писала бы строку не на своё
    место, после F5 строки менялись местами (аудит агентов 25.11.2026). */
 const keep=storageBase,seen=storageSeen;let recs;
 storageBase=new Map();storageSeen=new Map();
 try{recs=storageDiff(DB);}finally{storageBase=keep;storageSeen=seen;}
 Object.keys(DB).forEach(k=>{if(Array.isArray(DB[k])&&!DB[k].length)recs.push({tbl:k,id:'*',seq:0,data:'[]'});});
 return recs;
}
/* cold — записи архива (storageIdbColdAll): строкой с "cold":1, owners и
   month; archive — строки указателя архива (tbl `_archive`). */
function storageExportParts(cold,archive){
 const recs=storageHotRecords();cold=cold||[];archive=archive||[];
 const head={format:'glass-erp',schemaVersion:2,exportedAt:new Date().toISOString(),build:storageBuildId(),records:recs.length+cold.length+archive.length};
 if(cold.length)head.cold=cold.length;if(archive.length)head.archive=archive.length;
 if(storageTest)head.test=true;
 const parts=[JSON.stringify(head)+'\n'];
 for(let i=0;i<recs.length;i+=1000)parts.push(recs.slice(i,i+1000).map(c=>'{"tbl":'+JSON.stringify(c.tbl)+',"id":'+JSON.stringify(c.id)+',"seq":'+c.seq+',"data":'+c.data+'}\n').join(''));
 for(let i=0;i<cold.length;i+=1000)parts.push(cold.slice(i,i+1000).map(c=>'{"tbl":'+JSON.stringify(c.tbl)+',"id":'+JSON.stringify(c.id)+',"seq":'+c.seq+',"cold":1,"owners":'+JSON.stringify(c.owners||[])+',"month":'+JSON.stringify(c.month||'')+',"data":'+c.data+'}\n').join(''));
 for(let i=0;i<archive.length;i+=1000)parts.push(archive.slice(i,i+1000).map(a=>'{"tbl":"_archive","id":'+JSON.stringify(a.id)+',"seq":0,"data":'+JSON.stringify(a.row)+'}\n').join(''));
 return parts;
}
/* Вся база целиком — дело администратора (раздел Users, erp/access): Import
   заменяет и людей с их правами, Export отдаёт и Finance. */
/* Архив не прочитался (нет связи с сервером) или в нём нет заказа из списка
   архива — файла нет: неполная копия выглядела бы полной, и Import принял
   бы её (аудит Codex 08.11.2026, C6). */
async function doExport(){
 if(!accessCan(ACCESS_ADMIN))return;
 /* Цены заказов на этот компьютер не пришли — копия без них выглядела бы полной (erp/cloud-sync). */
 if(typeof cloudPricesMissing==='function'&&cloudPricesMissing()){alert('Prices are hidden on this computer.\nNothing exported. Export from another one.');return;}
 await storageFlush();
 let cold=[],archive=[];
 if(storageIdb)try{cold=await storageColdAll();archive=await storageIdbArchiveAll();}catch(e){alert('Archive not read: '+e.message+'\nNothing exported. Try again when online.');return;}
 const lost=storageArchiveMissing(cold,archive);
 if(lost.length){alert('Archive incomplete: '+lost.length+' archived order'+(lost.length>1?'s':'')+' not read.\nNothing exported. Try again when online.');return;}
 storageDownload('glazing_system_data.ndjson',storageExportParts(cold,archive),'application/x-ndjson');
 storageBackupAt=new Date().toISOString();dirty=false;if(storageFailed)storageFailedExported=true;render();
}
/* Заказы списка архива, чьих записей нет в архиве cold. */
function storageArchiveMissing(cold,archive){
 const have=new Set((cold||[]).filter(r=>r.tbl==='salesOrder').map(r=>r.id));
 return (archive||[]).filter(a=>!String(a.id).startsWith('L:')&&!have.has(a.id)).map(a=>a.id);
}
/* Записи как они лежат, без нормализации, — то, что не прочиталось. */
function storageExportRecovery(){
 const read=storageIdb?storageIdbTx(['record','cold','archive'],'readonly',tx=>{const out={records:[],cold:[],archive:[]};tx.objectStore('record').getAll().onsuccess=e=>{out.records=e.target.result||[];};tx.objectStore('cold').getAll().onsuccess=e=>{out.cold=e.target.result||[];};tx.objectStore('archive').getAll().onsuccess=e=>{out.archive=e.target.result||[];};return out;}):Promise.resolve({records:[],cold:[],archive:[]});
 return read.then(o=>storageDownload('glazing_system_recovery.json',JSON.stringify({format:'glass-erp-records',exportedAt:new Date().toISOString(),records:o.records,cold:o.cold,archive:o.archive})),
  e=>alert('The stored records could not be read: '+e.message));
}
function storageImportSummary(next){return ['customer','salesOrder','receipt','glassBatch','stationScan'].map(k=>k+': '+(DB[k]||[]).length+' → '+(next[k]||[]).length).join('\n');}
/* Заменить базу — дело администратора (раздел Users, erp/access), чем бы
   ни вызвали: Import, Restore pre-import backup, восстановление (аудит
   3 октября 2026). Проверка здесь, а не только на кнопке, и уже после
   чтения файла. Ответ — Promise: true, когда новая база дошла до диска.
   opts.test — файл помечен TEST (база симулятора); настоящую базу поверх
   тестовой не кладём (владелец, 20.10.2026: «не путать тестовое и базу с
   проектами прошлых лет»). opts.restore — Restore pre-import backup: копия
   возвращается с той меткой, какая у неё была. opts.cold — архив из файла;
   Import заменяет и архив (нет в файле — архив пустой). */
async function storageImportState(raw,opts){
 opts=opts||{};
 /* С сервера (cloud) — вход проверил сервер: подключить ПК может любой
    участник цеха, не только Users. */
 if(!opts.cloud&&!accessCan(ACCESS_ADMIN)){alert('Users access needed to replace the database.');return false;}
 /* С сервером замена базы ушла бы всем компьютерам (проверка 02.11.2026). */
 if(!opts.cloud&&typeof cloudSync!=='undefined'&&cloudSync.on){alert('This computer is connected to the server. Stop sync first: Import would replace the data for everyone.');return false;}
 const payload=raw&&raw.format==='glass-erp'?raw.data:raw;
 /* Файл со списком архива без самих заказов — неполная копия (C6). Download
    с сервера (cloud) архив на диск не берёт: он на сервере; Restore
    возвращает базу ровно такой, какой она была. */
 if(!opts.cloud&&!opts.restore){const lost=storageArchiveMissing(opts.cold,opts.archive);if(lost.length)throw new Error('the file is incomplete: '+lost.length+' archived order'+(lost.length>1?'s are':' is')+' missing.');}
 if(!payload||!Array.isArray(payload.customer)||!Array.isArray(payload.salesOrder)||!Array.isArray(payload.station))throw new Error('Choose a complete GLASS ERP backup. A partial data file cannot replace this database.');
 if(storageTest&&!opts.test&&!opts.restore){alert('Test data here. Clear database first.');return false;}
 /* Проверка и нормализация файла знают его архив (erp/archive): записи в
    работе, ссылающиеся на ушедший заказ, не битые. */
 let next;
 try{if(typeof archiveIncoming!=='undefined')archiveIncoming=new Map((opts.archive||[]).map(a=>[a.id,a.row]));next=prepareImportedState(raw);}
 finally{if(typeof archiveIncoming!=='undefined')archiveIncoming=null;}
 if(!confirm('Replace this browser database?\n\n'+storageImportSummary(next)+'\n\nA recovery copy will be kept before replacement.'))return false;
 const recovering=storageRecovery;
 /* The copy is written and checked before the database is touched: по
    записям — то, что в памяти, и архив; одной огромной строки нет. */
 const at=new Date().toISOString();
 try{
  await storageFlush();const hot=storageHotRecords(),cold=recovering?[]:await storageIdbColdAll(),archive=recovering?[]:await storageIdbArchiveAll();
  await storageIdbCopyPutRecords(hot,cold,at,storageTest,archive);const back=await storageIdbCopyRead();
  if(!back||!back.head||back.hot.length!==hot.length||back.cold.length!==cold.length||back.archive.length!==archive.length)throw new Error('The recovery copy could not be verified.');
 }catch(e){alert('Nothing was replaced: '+e.message);return false;}
 storageBackupPresent=true;storageCopyAt=at;
 if(recovering){await storageExportRecovery();storageRecovery=false;}
 /* Перед самой заменой (Download с сервера снимает связь, erp/cloud-sync):
    Cancel и отказ проверки выше её не трогают. */
 if(opts.before)await opts.before();
 /* Метка уходит той же записью, что и новая база (storageWriteNext). */
 storageImporting=true;const testWas=storageTest;storageTest=!!opts.test;storageColdImport={cold:(opts.cold||[]).slice(),archive:(opts.archive||[]).slice()};
 const result=storageCommand(()=>{DB=next;return true;});
 storageImporting=false;
 if(!result.ok){storageTest=testWas;storageRecovery=recovering;alert(result.error);return false;}
 const saved=await storageFlush();
 storageInvalidate();render();return saved;
}
/* Засев для тестов и инструментов (test/run.js, tools/shot.js): объект базы
   ложится записями как есть — без вопроса и без нормализации, её сделает
   старт после F5. Прежние записи этого браузера стираются; вкладка больше
   не пишет — следом F5. */
async function storageSeed(src){
 await storageFlush();
 const keep=storageBase;let changes;
 storageBase=new Map();
 try{changes=storageDiff(src&&typeof src==='object'&&!Array.isArray(src)?src:{});}finally{storageBase=keep;}
 storageWriter=false;if(storageRelease)storageRelease();storageRelease=null;
 await storageIdbTx(['record','cold','archive','meta'],'readwrite',tx=>{
  const rs=tx.objectStore('record');rs.clear();tx.objectStore('cold').clear();tx.objectStore('archive').clear();
  changes.forEach(c=>rs.put({tbl:c.tbl,id:c.id,seq:c.seq,data:c.data}));
  /* Посеянное этой сборкой в порядок не приводилось: F5 — проход целиком. */
  tx.objectStore('meta').put(storageRev+1,'rev');tx.objectStore('meta').delete('counted');
 });
}
function storageRestoreBackup(){
 return storageIdbCopyRead().then(got=>{
  if(!got){alert('No pre-import recovery copy is available.');return false;}
  if(got.text!=null){const copy=JSON.parse(got.text);return storageImportState(copy,{restore:true,test:copy.test===true});}
  return storageImportState(storageJoin(got.hot),{restore:true,test:got.head.test===true,cold:got.cold,archive:got.archive});
 },e=>{alert('No pre-import recovery copy is available.');return false;});
}
/* Import v2 — потоком: файл читается кусками и делится на строки, строка —
   одна запись. JSON.parse всего файла нет, предела размера нет. */
async function storageReadRecords(file){
 const reader=file.stream().pipeThrough(new TextDecoderStream()).getReader(),records=[],cold=[],archive=[];
 let buf='',head=null,line=0;
 const take=text=>{
  if(!text.trim())return;line++;
  let o;try{o=JSON.parse(text);}catch(e){throw new Error('line '+line+' is not readable.');}
  if(!head){if(!o||o.format!=='glass-erp'||o.schemaVersion!==2)throw new Error('Unsupported GLASS ERP backup format or version.');head=o;return;}
  if(!o||typeof o.tbl!=='string'||typeof o.id!=='string'||!Number.isFinite(o.seq)||o.data===undefined)throw new Error('line '+line+' is not a record.');
  if(o.tbl==='_archive')archive.push({id:o.id,row:o.data});
  else if(o.cold)cold.push({tbl:o.tbl,id:o.id,seq:o.seq,data:JSON.stringify(o.data),owners:Array.isArray(o.owners)?o.owners.map(String):[],month:typeof o.month==='string'?o.month:''});
  else records.push(o);
 };
 for(;;){
  const r=await reader.read();if(r.done)break;
  buf+=r.value;let i;while((i=buf.indexOf('\n'))>=0){take(buf.slice(0,i));buf=buf.slice(i+1);}
 }
 take(buf);
 if(!head)throw new Error('the file is empty.');
 const n=records.length+cold.length+archive.length;
 if(Number.isInteger(head.records)&&head.records!==n)throw new Error('the file is incomplete: '+n+' of '+head.records+' records.');
 return {head,state:storageJoin(records,true),cold,archive};
}
/* Файл Import: v2 (строка заголовка с schemaVersion 2) или прежний JSON (v1).
   Метка TEST — в заголовке v2 или в конверте v1 (tools/sim-shop.js). Пустые
   строки до заголовка не мешают. */
async function storageImportFile(file){
 let first=null;try{first=JSON.parse((await file.slice(0,65536).text()).replace(/^\s+/,'').split('\n')[0]);}catch(e){}
 if(first&&first.format==='glass-erp'&&first.schemaVersion===2){
  const got=await storageReadRecords(file);return storageImportState(got.state,{test:got.head.test===true,cold:got.cold,archive:got.archive});
 }
 const raw=JSON.parse(await file.text());
 return storageImportState(raw,{test:!!raw&&raw.test===true});
}
actAllow(doImport); // поле файла стоит в src/shell.html готовой разметкой
function doImport(inp){
 const f=inp.files[0];if(!f)return;
 if(!accessCan(ACCESS_ADMIN)){inp.value='';return;}
 storageImportFile(f).catch(e=>alert('File not readable: '+e.message));inp.value='';
}
/* Clear database — только администратор. Стирает всё в этом браузере:
   записи, копию до импорта, метку TEST и счётчик номеров стёкол (иначе
   настоящие G- / U- продолжились бы после тестовых). После — ERP как новая
   установка: демо-людей нет (засев один раз на браузер), первого человека
   заводит администратор. Нужна и между прогонами испытаний. */
async function storageClear(){
 if(!accessCan(ACCESS_ADMIN))return false;
 const n=k=>(DB[k]||[]).length;
 if(!confirm('Delete the whole database in this browser?\n\n'+n('salesOrder')+' orders, '+n('customer')+' customers, '+n('stationScan')+' scans, '+n('user')+' people.\n\nExport first to keep a copy. This cannot be undone.'))return false;
 await storageFlush();
 storageWriter=false;if(storageRelease)storageRelease();storageRelease=null;
 if(storageChannel)try{storageChannel.postMessage({type:'cleared'});}catch(e){}
 if(storageIdb){storageIdb.close();storageIdb=null;}
 await new Promise((resolve,reject)=>{const q=indexedDB.deleteDatabase(STORAGE_IDB_NAME);q.onsuccess=()=>resolve();q.onerror=()=>reject(q.error||new Error('The database could not be deleted.'));});
 try{localStorage.removeItem(GLASS_ID_MARK_KEY);}catch(e){}
 location.reload();return true;
}
/* ИСПРАВЛЕНО (авг 2026). Раньше здесь был Object.assign(DB, JSON.parse(s)) —
   в DB попадало ЛЮБОЕ содержимое ключа, включая null вместо массива, и
   normalizeUsers() падал на .forEach. Результат: пустой белый экран без
   единого сообщения, и починить его можно было только через DevTools.
   Тот же ключ localStorage использовала предыдущая оболочка прототипа,
   так что чужая структура данных там вполне реальна. */
/* Legacy standalone muntinDef is intentionally ignored: the owner confirmed
   those layouts were test data. shape.muntin remains part of each shape. */
function mergeState(src){
 if(!src||typeof src!=='object')return;
 Object.keys(DEFAULT).forEach(k=>{
  const v=src[k];
  if(Array.isArray(DEFAULT[k])){ if(Array.isArray(v)) DB[k]=v; }
  else if(v!=null) DB[k]=v;
 });
}
function validateImportedState(src){
 if(!src||typeof src!=='object'||Array.isArray(src))throw new Error('Expected an exported state object.');
 Object.keys(DEFAULT).forEach(k=>{if(Array.isArray(DEFAULT[k])&&Object.prototype.hasOwnProperty.call(src,k)&&!Array.isArray(src[k]))throw new Error('The "'+k+'" field must be an array.');});
 if(typeof finValidatePayload==='function')finValidatePayload(src);
 if(typeof validateCustomersPayload==='function')validateCustomersPayload(src);
 if(typeof validatePurchasingPayload==='function')validatePurchasingPayload(src);
 if(typeof validatePurchaseOrders==='function')validatePurchaseOrders(src);
 if(typeof validatePurchaseReceiving==='function')validatePurchaseReceiving(src);
 if(typeof validatePurchaseInvoices==='function')validatePurchaseInvoices(src);
 if(typeof validateInventoryPayload==='function')validateInventoryPayload(src);
 if(typeof validateStockItemPayload==='function')validateStockItemPayload(src);
 if(typeof validateSalesPayload==='function')validateSalesPayload(src);
 if(typeof validateGlassBatchesPayload==='function')validateGlassBatchesPayload(src);
 if(typeof validateNcrPayload==='function')validateNcrPayload(src);
 if(typeof validateRecutPayload==='function')validateRecutPayload(src);
 if(typeof validateSkipPayload==='function')validateSkipPayload(src);
 if(typeof validateProductionUnbatchPayload==='function')validateProductionUnbatchPayload(src);
 if(typeof validateStickerPayload==='function')validateStickerPayload(src);
 if(typeof validateFormTemplatePayload==='function')validateFormTemplatePayload(src);

 if(typeof validateCuttingPayload==='function')validateCuttingPayload(src);

 if(typeof validateCutPlanPayload==='function')validateCutPlanPayload(src);
 if(typeof validateStockOffcutPayload==='function')validateStockOffcutPayload(src);
 if(typeof validateStationScanPayload==='function')validateStationScanPayload(src);
 if(typeof validateCarrierPayload==='function')validateCarrierPayload(src);
 if(typeof validateShipmentPayload==='function')validateShipmentPayload(src);
 if(typeof validateTruckPayload==='function')validateTruckPayload(src);
 if(typeof validateSkidReturnPayload==='function')validateSkidReturnPayload(src);
 if(typeof validateReportsPayload==='function')validateReportsPayload(src);
 function unique(list,key,label,normalize){
  const seen=new Set();(Array.isArray(list)?list:[]).forEach((row,i)=>{
   if(!row||typeof row!=='object')return;
   const raw=row[key];if(raw==null||raw==='')return;
   const value=normalize?normalize(raw):String(raw);
   if(seen.has(value))throw new Error(label+': duplicate "'+value+'".');seen.add(value);
  });
 }
 /* `level` больше не таблица — старый экспорт с этим ключом читается, ключ
    просто игнорируется: шагом маршрута стала сама станция. */
 unique(src.station,'code','Stations',v=>String(v).trim().toUpperCase());
 unique(src.terminal,'code','Terminals',v=>String(v).trim().toUpperCase());
 /* Каталог стекла опознаётся и по id, и по коду: id держит ссылки из
    сохранённых Makeup, код — слияние при импорте CSV. Дубль любого из них
    означает, что одна из двух записей окажется недостижимой. */
 unique(src.glassProduct,'id','Glass products');
 unique(src.glassProduct,'code','Glass products',v=>String(v).trim().toUpperCase());
 unique(src.glassSheet,'id','Glass supply');
 unique(src.shapeDef,'id','Shape');
 const entityId=/^[A-Za-z0-9_-]{1,96}$/;
 (src.shapeDef||[]).forEach((s,i)=>{if(s&&s.id&&!entityId.test(String(s.id)))throw new Error('Shape row '+(i+1)+' has an invalid id.');});
 (src.shapeDef||[]).forEach((s,i)=>{
  if(!s||typeof s!=='object')return;
  if(s.type!=null&&!SHAPE_PRESETS.some(p=>p.id===s.type))throw new Error('Shape row '+(i+1)+' has an unknown type.');
  if(s.features!=null&&!Array.isArray(s.features))throw new Error('Shape row '+(i+1)+': features must be an array.');
  if(s.polygon!=null&&!Array.isArray(s.polygon))throw new Error('Shape row '+(i+1)+': polygon must be an array.');
  if(s.edgeOps!=null&&(!s.edgeOps||typeof s.edgeOps!=='object'||Array.isArray(s.edgeOps)))throw new Error('Shape row '+(i+1)+': edgeOps must be an object.');
  const ids=new Set(),subId=/^[A-Za-z0-9:_-]{1,96}$/;(s.features||[]).forEach((f,j)=>{if(!f||!SHAPE_FEATURE_TYPES.includes(f.type))throw new Error('Shape '+(i+1)+', feature '+(j+1)+' has an unknown type.');if(f.id&&!subId.test(String(f.id)))throw new Error('Shape '+(i+1)+' has a feature with an invalid id.');if(f.id&&ids.has(f.id))throw new Error('Shape '+(i+1)+' has duplicate feature ids.');if(f.id)ids.add(f.id);});
  Object.keys(s.edgeOps||{}).forEach(edgeId=>{if(!subId.test(edgeId)||!Array.isArray(s.edgeOps[edgeId]))throw new Error('Shape '+(i+1)+' has invalid edgework.');s.edgeOps[edgeId].forEach(op=>{if(!op||!SHAPE_EDGE_OPS.includes(op.type))throw new Error('Shape '+(i+1)+' has an unknown edge operation.');});});
 });
 (src.station||[]).forEach((s,i)=>{if(s&&s.code&&!SF_CODE_RE.test(String(s.code).trim().toUpperCase()))throw new Error('Station row '+(i+1)+' has an invalid code.');});
 (src.terminal||[]).forEach((t,i)=>{
  if(!t)return;
  if(t.code&&!SF_CODE_RE.test(String(t.code).trim().toUpperCase()))throw new Error('Terminal row '+(i+1)+' has an invalid code.');
  if(t.stations!=null&&!Array.isArray(t.stations))throw new Error('Terminal row '+(i+1)+': stations must be an array.');
 });
 /* Старые роли и навыки не проверяем: нормализация переносит роль в
    галочки разделов, а навыки отбрасывает (Users, 3 октября 2026). */
 (src.user||[]).forEach((u,i)=>{
  if(u&&u.access!=null&&!Array.isArray(u.access))throw new Error('User '+(i+1)+': access must be an array.');
 });
}
/* own — своя база этого браузера (другая вкладка записала): готовое не
   пересчитывается, как на F5 (normalizeOwn). Файл Import и сервер — всё. */
function prepareImportedState(src,own){
 if(src&&src.format!==undefined){
  if(src.format!=='glass-erp'||src.schemaVersion!==1||!src.data)throw new Error('Unsupported GLASS ERP backup format or version.');src=src.data;
 }
 if(!src||typeof src!=='object'||Array.isArray(src)||!Object.keys(src).some(k=>Object.prototype.hasOwnProperty.call(DEFAULT,k)))throw new Error('Expected a GLASS ERP database or backup, not an empty or unrelated object.');
 validateImportedState(src);
 const previous=DB, previousReseeded=referenceReseeded;
 try{
  DB=JSON.parse(JSON.stringify(DEFAULT));mergeState(src);if(typeof glassIdMarkApply==='function')glassIdMarkApply();
  normalizeOwn=!!own;try{normalizeDB();}finally{normalizeOwn=false;}
  /* Пересев на импорте, а не только на старте. Версия справочников живёт В
     ДАННЫХ ровно затем, чтобы чужой файл со старым каталогом тоже пересеялся;
     до сих пор это срабатывало лишь при следующем F5, и всё это время на
     экране лежала прежняя модель цеха. Теперь — сразу. */
  if(typeof reseedReferenceTables==='function'&&reseedReferenceTables(true))normalizeDB();
  if(typeof applyDataFixes==='function'&&applyDataFixes())normalizeDB();
  if(typeof validateSalesReferences==='function')validateSalesReferences();
  const next=DB;DB=previous;return next;
  /* Откатываем и ОТМЕТКУ о пересеве: импорт мог упасть уже после него, и
     баннер «справочники обновлены» рассказывал бы про замену, которой не было. */
 }catch(e){DB=previous;referenceReseeded=previousReseeded;throw e;}
}
/* Старт из своей базы (F5, другая вкладка записала): то, что сохранено
   этой программой, уже приведено в порядок — готовые раскрои и статусы
   отгрузки не пересчитываются (владелец, 28.10.2026: «если всё готово —
   зачем система пересобирает?»). Import, сервер, пересев и правки данных
   (DATA_FIXES) — пересчёт всего, как раньше.
   Цифры, посчитанные прежней версией программы, пересчитываются после
   старта в простое (storageRecount, аудит 29.10.2026, А2). */
let normalizeOwn=false;
/* Своя база той же сборки, где цифры этой сборкой уже посчитаны (метка
   counted): строки заказов, батчей и сканов эта программа уже приводила в
   порядок — F5 их не перебирает (X-02, 01.11.2026). Счётчики номеров
   сверяются всё равно. Новая сборка, Import, Download — проход целиком. */
let normalizeSame=false;
function normalizeDB(){
 Object.keys(DEFAULT).forEach(k=>{ if(Array.isArray(DEFAULT[k])&&!Array.isArray(DB[k])) DB[k]=JSON.parse(JSON.stringify(DEFAULT[k])); });
 normalizeRefVersion();
 /* Порядок обязателен: рабочие места приводятся в порядок ДО пользователей.
    Пользователь ссылается на рабочее место, и проверять ссылку не на чем,
    пока таблица мест не нормализована. */
 normalizeShopFloor();
 normalizeUsers();
 if(typeof normalizeOrderSetup==='function')normalizeOrderSetup();
 normalizeSalesModules();
 if(typeof normalizeMasterData==='function')normalizeMasterData();
 if(typeof normalizePurchasing==='function')normalizePurchasing();
 if(typeof normalizePurchaseOrders==='function')normalizePurchaseOrders();
 if(typeof normalizePurchaseReceiving==='function')normalizePurchaseReceiving();
 if(typeof normalizePurchaseInvoices==='function')normalizePurchaseInvoices();
 if(typeof normalizeInventory==='function')normalizeInventory();
 if(typeof normalizeConsumables==='function')normalizeConsumables();
 if(typeof normalizeStockItems==='function')normalizeStockItems();
 if(typeof normalizeHardwareCatalog==='function')normalizeHardwareCatalog();
 if(typeof normalizeCustomers==='function')normalizeCustomers();
 if(typeof normalizeSalesData==='function')normalizeSalesData();
 if(typeof normalizeRecuts==='function')normalizeRecuts();
 if(typeof normalizeNcrRecords==='function')normalizeNcrRecords();
 if(typeof normalizeGlassBatches==='function')normalizeGlassBatches();
 if(typeof normalizeNcrReasons==='function')normalizeNcrReasons();
 if(typeof normalizeNcrActions==='function')normalizeNcrActions();
 if(typeof normalizeStockReasons==='function')normalizeStockReasons();
 if(typeof normalizeStickerTemplates==='function')normalizeStickerTemplates();
 if(typeof normalizeFormTemplates==='function')normalizeFormTemplates();

 if(typeof normalizeCutting==='function')normalizeCutting();

 if(typeof normalizeCutPlans==='function')normalizeCutPlans();
 if(typeof normalizeStockOffcuts==='function')normalizeStockOffcuts();
 if(typeof normalizeCarriers==='function')normalizeCarriers();
 if(typeof normalizeFloor==='function')normalizeFloor();
 if(typeof normalizeStationScans==='function')normalizeStationScans();
 if(typeof normalizeShipments==='function')normalizeShipments();
 if(typeof normalizeSkips==='function')normalizeSkips();
 if(typeof normalizeStationCalls==='function')normalizeStationCalls();
 if(typeof normalizeProductionUnbatches==='function')normalizeProductionUnbatches();
 if(typeof normalizeTrucks==='function')normalizeTrucks();
 if(typeof normalizeSkidReturns==='function')normalizeSkidReturns();
 if(typeof normalizeReports==='function')normalizeReports();
 if(typeof normalizeTripKm==='function')normalizeTripKm();
 if(typeof salesNormalizeWeightRates==='function')salesNormalizeWeightRates(); if(typeof normalizeDocuments==='function')normalizeDocuments(); if(typeof normalizeReceipts==='function')normalizeReceipts();
 if(typeof normalizeFinanceLedger==='function')normalizeFinanceLedger();
 if(typeof normalizeCommissions==='function')normalizeCommissions();
 if(typeof normalizeOrderLog==='function')normalizeOrderLog();
 if(typeof normalizeMailTemplates==='function')normalizeMailTemplates();
 if(typeof normalizeMdLog==='function')normalizeMdLog();
 if(typeof normalizePriceLists==='function')normalizePriceLists();
 if(typeof normalizeAuthLog==='function')normalizeAuthLog();
 /* Фигура без строки заказа не хранится — при запуске и на импорте тоже:
    старый браузер и старый файл приносят библиотеку прежних версий. */
 if(typeof salesPruneOrphanShapes==='function')salesPruneOrphanShapes();
}
/* Тесты (GF_SCOPE_CHECK): проход целиком дал бы то же, что старт без него.
   Порядок ключей строки не важен: команда дописывает поле в конец. */
function storageSameCheck(){
 const canon=x=>Array.isArray(x)?x.map(canon):x&&typeof x==='object'?Object.keys(x).sort().reduce((m,k)=>{m[k]=canon(x[k]);return m;},{}):x,text=()=>Object.keys(DB).sort().map(k=>[k,JSON.stringify(canon(DB[k]))]);
 const keep=JSON.stringify(DB),was=text();normalizeSame=false;normalizeDB();
 const now=new Map(text()),bad=was.filter(([k,v])=>now.get(k)!==v).map(([k])=>k).concat([...now.keys()].filter(k=>!was.some(x=>x[0]===k)));
 if(bad.length)console.error('Stale boot: '+bad.join(', '));
 DB=JSON.parse(keep);normalizeSame=true;
}
/* Старт по частям, мс: чтение записей, сборка, нормализация (с пересевом и
   правками), запись дописанного, первая отрисовка — их показывает
   tools/perf-year.js (задание «База», этап 2). */
let storageBootMs=null;
async function boot(){
 let hadSavedState=false,counted='',same=false;const T=()=>performance.now(),t0=T(),ms={},seen=new Map();
 try{
  await storageIdbOpen();
  const got=await storageIdbReadAll();ms.read=T()-t0;
  storageBaseFrom(got.records);if(typeof archiveIndexLoad==='function')archiveIndexLoad(got.archive);storageRev=got.rev;storageBuildAtLoad=got.build;storageCopyAt=got.copyAt||'';storageBackupPresent=!!got.copyAt;storageTest=got.test===true;counted=got.counted;
  if(got.records.length){
   hadSavedState=true;const parsed=storageJoin(got.records,false,seen);ms.join=T()-t0-ms.read;
   if(!Object.keys(parsed).some(k=>Object.prototype.hasOwnProperty.call(DEFAULT,k)))throw new Error('Expected a database object.');
   mergeState(parsed);
  }
 }
 catch(e){storageRecovery=true;storageLastError=storageIdb?'Stored data could not be read. The original has been preserved.':'This browser could not open the database. Open Glass Farm in a current Chrome, Edge, Firefox or Safari.';console.warn(storageLastError,e.message);}
 /* Блоки номеров сервера — до нормализации: она бывает, выдаёт номера стёкол. */
 if(!storageRecovery&&typeof cloudLoadHead==='function')try{await cloudLoadHead();}catch(e){console.warn('Sync state was not read:',e.message);}
 normalizeOwn=hadSavedState;normalizeSame=hadSavedState&&!storageRecovery&&storageBuildAtLoad===storageBuildId()&&counted===storageBuildId();same=normalizeSame;
 try{ if(typeof glassIdMarkApply==='function')glassIdMarkApply();normalizeDB(); }
 catch(e){normalizeOwn=false;normalizeSame=false;same=false;storageRecovery=true;storageLastError='Stored data could not be normalised. The original has been preserved.';console.warn(storageLastError,e.message);DB=JSON.parse(JSON.stringify(DEFAULT));normalizeDB();}
 if(normalizeSame&&typeof window!=='undefined'&&window.GF_SCOPE_CHECK)storageSameCheck();
 normalizeOwn=false;normalizeSame=false;
 /* Пересев справочников. Идёт ПОСЛЕ первой нормализации (иначе сравнивать не с
    чем) и сам вызывает её повторно, чтобы заводские данные прошли те же правила,
    что и любые другие. Рабочие данные не трогаются — см. reseedReferenceTables. */
 const reseeded=typeof reseedReferenceTables==='function'&&reseedReferenceTables(hadSavedState);if(reseeded)normalizeDB();
 /* Разовые правки данных — после пересева и отдельно от него: подъём версии
    справочников заменяет восемь таблиц целиком, правка меняет только то, что
    ещё стоит заводским. См. applyDataFixes в erp/data. */
 const fixed=typeof applyDataFixes==='function'&&applyDataFixes();if(fixed)normalizeDB();
 /* B8: пустой список пользователей — не рабочее состояние прототипа. Засев
    идёт после нормализации, чтобы демо-записи прошли те же правила, и ровно
    один раз на браузер (см. seedDemoUsers в erp/data). */
 if(typeof seedDemoUsers==='function')seedDemoUsers();
 ms.normalize=T()-t0-(ms.read||0)-(ms.join||0);ms.same=same?1:0;const tw=T();
 /* Новая сборка дописывает в базу то, что изменили нормализация, пересев и
    правки: новые графы со значением по умолчанию. Пишет вкладка-писатель и
    ставит свою версию главной; остальные допишут, когда станут писателем. */
 if(!storageRecovery&&storageWriter){
  /* Своя база той же сборки, без пересева и правок: старт ничего не меняет
     (год цеха: 0 из 3 211 раскроев) — полное сравнение (3,7 с на слабом ПК)
     уходит в простой (storageSweep). */
  if(hadSavedState&&storageBuildAtLoad===storageBuildId()&&!reseeded&&!fixed){storageSeenSeed(seen);storageSweepLater();}
  else{
   touch();
   if(!storageBusy&&storageBuildAtLoad!==storageBuildId())storageIdbMetaPut('build',storageBuildId()).catch(e=>console.warn('Version mark was not written:',e.message));
  }
 }
 /* Цифры прежней сборки — пересчёт в простое; новая база посчитана этой
    сборкой целиком — сразу метка. */
 if(!storageRecovery&&counted!==storageBuildId()){
  if(hadSavedState)storageRecountLater();
  else storageFlush().then(ok=>ok&&storageIdbMetaPut('counted',storageBuildId())).catch(e=>console.warn('Count mark was not written:',e.message));
 }
 ms.write=T()-tw;storageBootMs=ms;
}
storageStart();

/* ---------------------------------------------------------------------
   Печать чертежа на бумагу / в PDF.

   Никаких внешних библиотек: файл обязан открываться с диска. Чертёж уже
   является самодостаточным SVG, поэтому печать сводится к тому, чтобы на
   время печати показать ТОЛЬКО его. Отдельное окно не открываем — блокировщик
   всплывающих окон и режим file:// делают этот путь ненадёжным.
   --------------------------------------------------------------------- */
function printSheetHost(){
  var h=document.getElementById('printSheetHost');
  if(!h){h=document.createElement('div');h.id='printSheetHost';document.body.appendChild(h);}
  return h;
}
function printSheetCleanup(){
  document.body.classList.remove('printing');
  var h=document.getElementById('printSheetHost');if(h)h.innerHTML='';
}
/* Копия чертежа получает СВОИ идентификаторы. На странице в этот момент живёт
   ещё и превью с тем же <marker id="shpArr">, а браузер разрешает url(#id) по
   первому совпадению в документе — им оказывался скрытый превью-элемент, и на
   бумаге у цепочек размеров пропадали стрелки. */
/* Счётчик — для нескольких листов в одной печати: в одну миллисекунду
   Date.now() совпал бы, и стрелки всех листов брали бы маркер первого. */
var printSheetSeq=0;
function printSheetUniqueIds(svg){
  var n='pr'+Date.now().toString(36)+(++printSheetSeq).toString(36);
  return String(svg)
    /* Кавычки могут быть и одинарными: разметка чертежа собирается шаблонными
       строками, и там id пишется через '. Пока правило смотрело только на ",
       такие id оставались прежними, а ссылки url(#…) переименовывались — и на
       бумаге пропадали ровно те стрелки, чей маркер объявлен в шаблоне. */
    .replace(/id=(["'])([A-Za-z][\w-]*)\1/g,function(m,q,id){return 'id='+q+id+'-'+n+q;})
    .replace(/url\(#([A-Za-z][\w-]*)\)/g,function(m,id){return 'url(#'+id+'-'+n+')';});
}
/* Подготовка листа отделена от вызова печати: так её можно проверить тестом,
   не открывая системный диалог. */
/* Перед новой печатью убираем прежнюю — стикеры, чертежи, схемы листов:
   браузер, не приславший afterprint, иначе печатал бы оба набора разом,
   с чужим форматом бумаги (пункт 9 плана v1.16). */
function printOthersCleanup(){
  if(typeof stkPrintCleanup==='function')stkPrintCleanup();
  if(typeof cutPrintCleanup==='function')cutPrintCleanup();
  printSheetCleanup();
}
function printSheetPrepare(svg,caption,after){
  /* Несколько чертежей (окно Drawings) — массив: каждый на своей странице. */
  var list=(Array.isArray(svg)?svg:[svg]).filter(Boolean);
  if(!list.length)return false;
  printOthersCleanup();
  var h=printSheetHost();
  /* Бумага листа чертежа — книжная или альбомная (Data → Forms → Drawing). */
  /* Ориентация — по самому листу (dw-land): у заказа из архива она своя. */
  var paper=list.some(function(x){return String(x).indexOf('print-shape-sheet')>=0;})?'<style>@media print{@page{size:'+(list.some(function(x){return /class="print-shape-sheet[^"]*\bdw-land\b/.test(String(x));})?'landscape':'portrait')+'}}</style>':'';
  h.innerHTML=paper+list.map(function(x){return '<div class="print-sheet">'+printSheetUniqueIds(x)+(caption?'<div class="print-caption">'+esc(caption)+'</div>':'')+'</div>';}).join('');
  document.body.classList.add('printing');
  /* Доводка выполняется ПОСЛЕ вставки: чертёж подгоняется под отведённое место
     по фактическому содержимому, а его можно измерить только в документе. */
  if(typeof after==='function')Array.prototype.forEach.call(h.querySelectorAll('.print-sheet'),function(el){try{after(el);}catch(e){}});
  return true;
}
/* svg — готовая разметка чертежа (или массив листов), caption — подпись под
   листом (что печатаем). */
function printSheet(svg,caption,after){
  if(!printSheetPrepare(svg,caption,after))return false;
  window.addEventListener('afterprint',printSheetCleanup,{once:true});
  /* Safari и часть сборок Chromium не шлют afterprint — подстраховываемся. */
  setTimeout(printSheetCleanup,60000);
  try{window.print();}catch(e){printSheetCleanup();return false;}
  return true;
}
window.addEventListener('resize',function(){if(typeof shapeFitPreview==='function')shapeFitPreview();});

/* Метка сборки в шапке: видно, та ли версия файла открыта. В dev-режиме
   (src/index.html) переменной нет — тогда метка просто не показывается. */
(function(){
  var el=document.getElementById('hdrBuild');
  if(el&&typeof ERP_BUILD!=='undefined')el.textContent='build '+ERP_BUILD;
})();
