/* ============================================================================
   Синхронизация с сервером: очередь своих изменений, приём чужих, Upload и Download (этап 4 «Базы»).
   IN : набор изменений каждой записи (touch → cloudOutbox), сервер
        erp_apply / erp_changes / erp_get (tools/supabase/schema.sql)
   OUT: cloudSync, cloudOutbox, cloudSyncStart, cloudUpload, cloudDownload,
        cloudSyncStop, cloudSyncText, cloudSeq, CLOUD_CHECK, CLOUD_FACT,
        cloudPriceRetake (цены после смены Cost & margin / Purchasing),
        cloudMoneyRetake (цены заказов и продажи), cloudPricesMissing,
        cloudPricesLate (цен здесь нет или ещё едут)
   Каждый компьютер работает со своей базой браузера, как раньше; сервер —
   общая копия. Свои изменения уходят командами (очередь лежит в складе
   cloud той же транзакцией, что и строки: без сети и после F5 не теряется),
   чужие приходят опросом erp_changes. Конфликт по версии строки или нет
   раздела — команда не пишется целиком, строки этого компьютера
   возвращаются к серверной копии и об этом говорится. Не принял сам сервер
   (нет места, перегружен) или вошёл другой человек — команда ждёт в очереди,
   работа с компьютера не уходит (22.12.2026). Синхронизирует только
   вкладка, которая пишет. Архив тоже на сервере (24.10.2026): уход заказа в
   архив — строки с cold, указатель Sales и выписки — строки _archive;
   опрос и Download приносят архивные строки без данных, на компьютер они не
   копируются: записи заказа приходят при открытии (erp_cold_of, 01.11.2026);
   возврат из архива — обычная строка. Строка
   едет текстом JSON как есть: jsonb переставил бы ключи, и после F5 база
   сочла бы чужую строку изменённой и отправила её обратно.
   Склад cloud: ref — адрес сервера, с которым связана эта база; since —
   курсор erp_changes; n — счётчик очереди; v␀tbl␀id — версия строки;
   o␀000000000001 — команда в очереди (by — чей вход её сделал); lost — строки
   и группы, чья прошлая команда отклонена; b␀scan — блоки внутренних номеров;
   r␀tbl␀id — строка, которую сервер перенумеровал: опрос возьмёт её копию.
   Номера (владелец, 23.10.2026): заказы, квоты, счета, возвраты (с 08.11),
   PS, NCR и документы закупки — подряд с сервера: компьютер ставит свой следующий, сервер при
   записи даёт следующий по счётчику (занят — следующий свободный). Стёкла,
   юниты, сканы, обрезки и батчи — блоками с сервера (номер — ключ строки
   или уже на стикере, менять его нельзя); пропуски допустимы. Счётчики
   базы (_meta …Seq) на сервер не ходят: каждый компьютер ведёт свой.
   ============================================================================ */
/* Команда — до 500 строк и около 1 МБ: заказ с чертежами весит десятки КБ. */
const CLOUD_CHUNK=500,CLOUD_CHUNK_BYTES=1e6,CLOUD_POLL_MS=5000,CLOUD_RIGHTS_MS=300e3;
/* Номер документа новой строки: [счётчик, поле, префикс, цифр не меньше]. */
const CLOUD_NUMBER={
 salesOrder:o=>o.kind==='quote'?['quote','businessNumber','Q-',0]:['order','businessNumber','',0],
 receipt:()=>['receipt','number','R-',4],refund:()=>['refund','number','RF-',4],shipment:()=>['shipment','number','PS-',4],ncr:()=>['ncr','number','NCR',0],
 purchaseOrder:()=>['po','number','PO-',4],purchaseInvoice:()=>['pi','number','PI-',4],purchasePayment:()=>['pp','number','PP-',4],
 purchaseReceipt:()=>['gr','number','GR-',4],purchaseDeliveryRequest:()=>['dr','number','DR-',4],
 /* Код клиента C-00012 — тоже от сервера: два ПК без связи давали один (В1). */
 customer:()=>['customer','code','C-',5]};
/* Блоки внутренних номеров: [размер, последний номер в базе]. Осталось
   меньше половины — берётся следующий. */
const CLOUD_BLOCK={
 glass:[1000,()=>DB.glassPieceSeq],unit:[500,()=>DB.glassUnitIdSeq],scan:[1000,()=>DB.stationScanSeq],
 offcut:[100,()=>DB.stockOffcutSeq],batch:[20,()=>typeof salesBatchTop==='function'?salesBatchTop():0],journal:[50,()=>finJournalTop()]};
let cloudSync={loaded:false,on:false,ref:'',base:null,newBase:false,since:0,n:0,vers:new Map(),out:[],parked:0,parkN:0,replay:[],scanFail:[],warnNames:[],intent:null,lost:new Set(),lostGrp:new Set(),blocks:new Map(),blockDirty:new Set(),refresh:new Set(),
 pw:false,uploading:false,dirty:null,running:false,timer:null,wait:CLOUD_POLL_MS,busy:'',error:'',warn:'',offline:false,down:'',oldTab:false,at:''};
/* Версия tools/supabase/schema.sql, с которой эта программа проверена (аудит 22.12.2026, №24): на сервере другая — администратору строка
   в Users → Cloud. Работать со старой ERP продолжает. */
const CLOUD_SCHEMA='5.447';
function cloudSchemaOld(){const s=cloudSync;return s.on&&s.schema!=null&&s.schema!==CLOUD_SCHEMA&&(s.rights||[]).includes('*');}
const CLOUD_NO_BLOCK='No server numbers here yet. IDs may repeat.';
/* Строки без хозяина здесь — не лишние: хозяин на сервере (заказ закрыт этому человеку или ещё не пришёл). Download — тоже. */
let cloudDownloading=false;
function cloudKeepsRows(){return cloudSync.on||cloudDownloading;}
function cloudKey(tbl,id){return tbl+'\u0000'+id;}
/* Следующий внутренний номер name. Без связи — local, как раньше; связь
   есть, а блока нет (ещё не пришёл или кончился без сети) — тоже local, с
   предупреждением: такой номер может совпасть с чужим. Вход заново
   (loaded=false до следующего такта) блоков не отменяет: номер из своего
   счётчика совпадал с номером из блока (аудит 24.11.2026, А2). */
function cloudSeq(name,local){
 const s=cloudSync;if(!(s.loaded||s.head||s.blocksRead)||!s.on)return local;
 const b=s.blocks.get(name)||[];
 while(b.length&&b[0][0]>b[0][1])b.shift();
 if(!b.length){s.warn=CLOUD_NO_BLOCK;cloudSoon();return local;}
 const n=b[0][0]++;s.blocks.set(name,b);s.blockDirty.add(name);
 if(cloudBlockLeft(b)<CLOUD_BLOCK[name][0]/2)cloudSoon();
 return n;
}
function cloudSeqTie(){
 const s=cloudSync;if(!s.on)return 0;
 if(!s.tie){let h=0;for(const ch of cloudDevice())h=(h*31+ch.charCodeAt(0))>>>0;s.tie=(h%9973+1)/10000;}
 return s.tie;
}
function cloudBlockLeft(b){return (b||[]).reduce((n,r)=>n+Math.max(0,r[1]-r[0]+1),0);}
/* Большой заказ берёт номера разом: иначе блок кончается посреди Save и
   компьютер выдаёт свои, которые могут совпасть с чужими (проверка на
   Supabase, 01.11.2026). needs — {glass:n,…}. Без связи — как раньше. */
async function cloudNumbersReserve(needs){
 const s=cloudSync,ops=[];if(!s.on)return;
 for(const name of Object.keys(needs)){
  const b=s.blocks.get(name)||[];let lack=Math.ceil(needs[name]-cloudBlockLeft(b));
  /* Сервер даёт не больше 10 000 за раз. */
  for(;lack>0;lack-=10000){
   const n=Math.min(10000,lack+CLOUD_BLOCK[name][0]),first=+await cloudRpc('erp_take',{counter:name,n,from_n:(Math.floor(+CLOUD_BLOCK[name][1]())||0)+1});
   if(!Number.isSafeInteger(first)||first<1)break;
   b.push([first,first+n-1]);
  }
  s.blocks.set(name,b);ops.push(['b\u0000'+name,b]);
 }
 if(ops.length)storageWrite([],ops);
}
function cloudNumbersShort(needs){const s=cloudSync;return !!s.on&&Object.keys(needs).some(k=>needs[k]>cloudBlockLeft(s.blocks.get(k)));}
async function cloudBlocksFill(){
 const s=cloudSync,ops=[];
 for(const name of Object.keys(CLOUD_BLOCK)){
  const [size,top]=CLOUD_BLOCK[name],b=s.blocks.get(name)||[];
  if(cloudBlockLeft(b)>=size/2)continue;
  const first=+await cloudRpc('erp_take',{counter:name,n:size,from_n:(Math.floor(+top())||0)+1});
  if(!Number.isSafeInteger(first)||first<1)continue;
  b.push([first,first+size-1]);s.blocks.set(name,b);ops.push(['b\u0000'+name,b]);
 }
 if(ops.length)storageWrite([],ops);
 /* Блоки снова есть — предупреждение больше не верно. */
 if(s.warn===CLOUD_NO_BLOCK&&Object.keys(CLOUD_BLOCK).every(k=>cloudBlockLeft(s.blocks.get(k))>0))s.warn='';
}
/* Номер строки ещё ждёт сервера: команда с ним в очереди (С3, печать DRAFT). */
function cloudNumberPending(tbl,id){const s=cloudSync;return !!s.on&&s.out.some(o=>cloudCmdRows(o).some(c=>c.num&&c.tbl===tbl&&c.id===id));}
/* Номер, который дал этот компьютер новой строке документа. */
function cloudNumber(c){
 const f=CLOUD_NUMBER[c.tbl];if(!f||typeof c.data!=='string')return null;
 let r;try{r=JSON.parse(c.data);}catch(e){return null;}
 const [name,field,prefix,pad]=f(r),v=String(r&&r[field]||'');
 return v.startsWith(prefix)&&/^\d{1,15}$/.test(v.slice(prefix.length))?{name,value:v,prefix,pad}:null;
}
/* Номер занят — в командах очереди старый меняется на новый, как на
   сервере (erp_apply): только значение поля номера или ссылки на документ
   и строка списка (рейс — список PS). PO клиента, Mark, Notes с тем же
   текстом не меняются (аудит 25.10.2026, A-4). */
const CLOUD_NUMBER_KEYS='businessNumber|number|no|order|orderNumber|ps|doc|before|after';
function cloudNumberRe(tbl,a){return new RegExp('("(?:'+CLOUD_NUMBER_KEYS+(tbl==='orderEvent'?'|note':tbl==='customer'?'|code':'')+')"\\s*:\\s*|[\\[,]\\s*)"'+a+'"(?=\\s*[,\\]}])','g');}
function cloudRenumber(changes,moved){
 let hit=false;
 changes.forEach(c=>{if(typeof c.data!=='string')return;let t=c.data;
  moved.forEach(([a],i)=>{t=t.replace(cloudNumberRe(c.tbl,a),'$1"\u0001'+i+'\u0001"');});
  moved.forEach(([,b],i)=>{t=t.split('"\u0001'+i+'\u0001"').join('"'+b+'"');});
  if(t!==c.data){c.data=t;hit=true;}});
 return hit;
}
function cloudText(d){return typeof d==='string'?d:JSON.stringify(d);}
function cloudChunks(rows){
 const out=[];let part=[],bytes=0;
 rows.forEach(c=>{const b=c.data?c.data.length:0;if(part.length&&(part.length>=CLOUD_CHUNK||bytes+b>CLOUD_CHUNK_BYTES)){out.push(part);part=[];bytes=0;}part.push(c);bytes+=b;});
 if(part.length)out.push(part);return out;
}
function cloudId(){try{if(globalThis.crypto&&typeof crypto.randomUUID==='function')return crypto.randomUUID();}catch(e){}return Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12);}
function cloudDevice(){const c=cloudConfig();if(!c.device){c.device=cloudId();cloudConfigSave(c);}return c.device;}
/* Старт: только связь, курсор, очередь и блоки номеров. Версии строк (по
   одной на каждую строку сервера, год — полмиллиона) читает первый такт
   синхронизации, после отрисовки: F5 их не ждёт (2,5 с, 01.11.2026). Правки
   этой паузы (и без входа на сервер) лежат в складе cloud ключами e␀…: в
   памяти их терял второй F5, без входа они не вставали в очередь вовсе
   (аудит 24.11.2026, А3 и В2). */
async function cloudLoadHead(){
 const got=await storageIdbCloudHead(),s=cloudSync;
 s.out=[];
 got.keys.forEach((k,i)=>{
  const v=got.values[i];
  if(k==='ref')s.ref=v;else if(k.startsWith('b\u0000'))s.blocks.set(k.slice(2),v);
  else if(k.startsWith('o\u0000'))s.out.push(Object.assign({key:k},v));
  else if(k.startsWith('e\u0000'))s.parked++;else if(k==='f')s.scanFail=Array.isArray(v)?v:[];
  else if(k==='px')s.px=v;else if(k==='pw')s.pw=!!v;
 });
 s.on=!!s.ref&&s.ref===cloudConfig().url;s.head=true;s.blocksRead=true;
}
async function cloudLoad(){
 const s=cloudSync;
 /* Записанное в пути — сначала на диск: иначе прочлась бы вчерашняя очередь. */
 if(!await storageFlush())return;
 /* Сначала версии, порциями; очередь и отложенные правки — последними, одним чтением. */
 const vers=new Map();await storageIdbCloudVers((keys,values)=>keys.forEach((k,i)=>vers.set(k.slice(2),values[i])));
 /* Правка, сделанная в миг чтения, в него не попадала: оставалась отложенной при «Synced», а следующий F5 писал её —
    старую — поверх новой у всех (аудит 22.12.2026, №2). Пока за время чтения появилась ещё одна (parkN) — читаем снова. */
 let got;
 for(;;){
  if(!await storageFlush())return;
  if(storageBusy||storageQueued)continue;
  const n=s.parkN;got=await storageIdbCloudHead();
  if(s.parkN===n)break;
 }
 const head=s.head,parked=[];
 s.vers=vers;s.out=[];s.ref='';s.base=null;s.since=0;s.n=0;s.replay=[];s.rights=null;s.px='';s.pw=false;s.rightsAt=0;s.lost=new Set();s.lostGrp=new Set();
 got.keys.forEach((k,i)=>{
  const v=got.values[i];
  if(k==='ref')s.ref=v;else if(k==='base')s.base=v;else if(k==='since')s.since=+v||0;else if(k==='n')s.n=+v||0;
  else if(k.startsWith('o\u0000'))s.out.push(Object.assign({key:k},v));
  /* Блоки старта уже в ходу: их остаток новее записанного. */
  else if(k.startsWith('b\u0000')){if(!head&&!s.blocksRead)s.blocks.set(k.slice(2),v);}
  else if(k.startsWith('r\u0000'))s.refresh.add(k.slice(2));
  else if(k.startsWith('e\u0000'))parked.push([k,v]);
  else if(k.startsWith('p\u0000'))s.replay.push({key:k,intent:v});
  else if(k==='f')s.scanFail=Array.isArray(v)?v:[];
  else if(k==='rt')s.rights=Array.isArray(v)?v:null;else if(k==='px')s.px=v;else if(k==='pw')s.pw=!!v;
  else if(k==='lost'&&v){s.lost=new Set(v.rows);s.lostGrp=new Set(v.grps);}
 });
 s.on=!!s.ref&&s.ref===cloudConfig().url;s.loaded=true;s.head=false;s.blocksRead=true;s.parked=0;if(s.on)cloudWarnBack();
 /* Правки, сделанные до чтения склада, — в очередь теперь: каждая своей
    командой, как была сделана (отказ одной не тянет другие, скан помнит,
    как его повторить). */
 if(!parked.length)return;
 const ops=[];
 parked.forEach(([k,v])=>{ops.push([k,null]);if(!s.on||!v||!Array.isArray(v.rows))return;const out=cloudOutbox(v.rows,v);if(out){ops.push(...out.ops);out.done();}});
 storageWrite([],ops);
}
/* Сверка по остатку (план «до 10», этап 1, 09.11.2026). Команда, которая
   по общему остатку создаёт новую строку (возврат по свободному остатку
   оплаты, PS по свободным юнитам, пересчёт по остатку склада, выплату по
   долгу агенту), сама строку остатка не меняет — и сервер её не сверил бы:
   второй компьютер, решивший по старой копии, записал бы второй возврат тех
   же денег, вторую PS на те же юниты, вторую недостачу (аудиты Codex 08.11
   и 09.11.2026: C4, C12, C13, F06, F09). Поэтому строка остатка едет в
   команде как есть: сервер сверяет её версию и пишет заново, второй
   компьютер получает конфликт.
   Какие строки сверять, объявляет реестр — по таблице записываемой строки,
   а не каждая команда: новая команда, пишущая возврат, получает сверку сама
   (раньше стражей ставили руками и забывали — выплаты, листы, куски).
   CLOUD_CHECK: таблица → (новая строка, прежняя или null) → [[таблица, ключ]].
   Сверка — только когда решение принято сейчас: строка новая или добавила
   долю (разнесение больше, юнит в PS, кусок в раскрое); правка, Void,
   удаление — нет: их строка сверяется сама.
   CLOUD_FACT: таблицы денег и склада без сверки — факты, которые вводит
   человек (оплата и счёт поставщику, приёмка, Add/Remove, списание): две
   записи — две записи, правило владельца «без кирпичей». Таблица, которой
   нет ни там, ни там, — красный тест (test/cloud-guards.js).
   Только с сервером; строки без версии на сервере (ещё не отправленные) —
   своей командой и так. */
const CLOUD_CHECK={
 /* Отмена заказа, возврат из отмены, другой клиент — по условиям оплаты: на них же сверяются оплата и PS, и вторые в ту же минуту получают
    конфликт. Раньше сервер принимал оба, и $100 оставались на отменённом заказе (аудит 28.12.2026, А1). Delete снимает сами условия. */
 salesOrder:(o,old)=>old&&(o.customerId!==old.customerId||(o.status==='cancelled')!==(old.status==='cancelled'))?[['financeTerms',o.id]]:[],
 /* Сборка закрылась и взяла номер юнита — по номерам строки: два экрана IGU в одну минуту брали один (Ц6). Второй повторится (intent). */
 stationScan:(r,old)=>{const h=r.unit&&!r.undoneAt&&!(old&&old.unit)&&typeof stationPieceIndex==='function'?stationPieceIndex().get(r.piece):null;return h?[['glassUnitId',h.orderId+'|'+h.lineId]]:[];},
 /* Разнесение по долгу заказа (C4). Меньше на заказе (Void, правка) — тоже:
    заказ тем временем мог уйти в архив оплаченным, и долг прятался в
    архиве (аудит 24.11.2026, Т3). */
 receipt:(r,old)=>{const now=cloudAllocated(r),was=cloudAllocated(old);return [...new Set([...now.keys(),...was.keys()])].filter(id=>(now.get(id)||0)!==(was.get(id)||0)).map(cloudOrderKey);},
 /* Возврат по свободному остатку оплаты (C4). */
 refund:(r,old)=>old?[]:[['receipt',r.receiptId]],
 /* Выплата агенту по его долгу (F06). */
 referrerPayout:(p,old)=>old?[]:[['referrer',p.referrerId]],
 /* PS по свободным юнитам и остатку позиций склада заказа (C12). Юниты,
    добавленные сканом погрузки (added), — по скану на станции, как было. */
 shipment:(s,old)=>{
  const had=new Set(old?(old.items||[]).map(i=>i.label):[]),qty=new Map();
  (old&&old.extras||[]).forEach(x=>qty.set(x.orderId+'|'+x.extraId,(qty.get(x.orderId+'|'+x.extraId)||0)+x.qty));
  const ids=(s.items||[]).filter(i=>!i.added&&!had.has(i.label)).map(i=>i.orderId)
   .concat((s.extras||[]).filter(x=>x.qty>(qty.get(x.orderId+'|'+x.extraId)||0)).map(x=>x.orderId));
  /* Shipped — по сканам погрузки этих стёкол: грузчик в ту же минуту
     отменял скан, и юнит был и отгружен, и снова ждал погрузки (Т2). */
  const scans=old&&old.status!=='shipped'&&s.status==='shipped'&&typeof shippingStations==='function'?cloudShipScans(s):[];
  return [...new Set(ids)].map(cloudOrderKey).concat(scans);
 },
 /* Пересчёт Stock items «было → стало» (C13); Add и Remove — факты. */
 stockItemEvent:(e,old)=>!old&&e.kind==='count'?[['stockItem',e.itemId]]:[],
 /* Пересчёт расходника — по его карточке (F09). */
 consumableEvent:(e,old)=>{if(old||e.kind==='used')return [];const[t,...id]=String(e.key).split(':');return [[t,id.join(':')]];},
 /* Пересчёт листов — по карточке стекла (F09); Not found и Found куска S- —
    по куску (план «до 10»: кусок списывали дважды или пока его брал
    раскрой). Add, списание — факты. */
 inventoryEvent:(e,old)=>{
  if(old)return [];
  if(e.kind==='count'){const g=typeof glassProductByCode==='function'?glassProductByCode(e.glass):null;return g?[['glassProduct',g.id]]:[];}
  return e.kind==='offcut-lost'||e.kind==='offcut-found'?[['stockOffcut',e.offcut]]:[];
 },
 /* Куски стока S-, которые раскрой батча взял сейчас (личный аудит
    09.11.2026: один кусок в два батча с двух ПК). */
 cutPlan:(p,old)=>{if(typeof cutPlanStockKeys!=='function')return [];const had=old?cutPlanStockKeys(old):new Set();return [...cutPlanStockKeys(p)].filter(k=>!had.has(k)).map(k=>['stockOffcut',k]);}
};
const CLOUD_FACT={
 financeEvent:'journal of the commands above',financeTerms:'edited in place: its own row is checked',
 financeExport:'export marks: the batch number is a new row of its own',financeExportBatch:'new batch number: two exports of one batch conflict by key',
 referrer:'agent card, edited in place',
 supplier:'supplier card',purchaseOrder:'document with rev',purchaseReceipt:'goods received: a fact',purchaseDeliveryRequest:'document with rev',
 purchaseInvoice:'supplier invoice: a fact',purchasePayment:'supplier payment: a fact',purchasingEvent:'journal',purchaseDocumentOptions:'settings',
 inventoryMin:'minimum setting',sheetBreak:'broken sheet: a fact',stockItem:'item card',stockOffcut:'offcut row, edited in place',
 skidReturn:'skid scanned back: a fact',truck:'truck card',carrier:'dolly or skid card',carrierEvent:'scan: a fact',
 tripKm:'trip kilometres',stockReason:'reason list',financeVersion:'format mark'
};
function cloudShipScans(s){const st=shippingStations().ship,pieces=new Set((s.items||[]).flatMap(i=>i.pieces||[]));return (DB.stationScan||[]).filter(x=>x.station===st&&!x.undoneAt&&pieces.has(x.piece)).map(x=>['stationScan',x.id]);}
/* Заказ — по его условиям оплаты (financeTerms, строка маленькая); нет их —
   по самому заказу. */
function cloudOrderKey(id){const t=storageBase.get('financeTerms');return [t&&t.has(id)?'financeTerms':'salesOrder',id];}
/* Разнесение оплаты по заказам, в центах; аннулированная — ничего. */
function cloudAllocated(r){const m=new Map();if(r&&!r.voided)(r.allocations||[]).forEach(a=>m.set(a.orderId,(m.get(a.orderId)||0)+Math.round((+a.amount||0)*100)));return m;}
/* Строки остатка, которые сверяет этот набор изменений (до записи: в
   storageBase ещё прежние строки). Архив туда и обратно — не решение. */
function cloudCheckKeys(rows){
 const out=new Map();
 rows.forEach(c=>{
  const f=CLOUD_CHECK[c.tbl];if(!f||c.del||c.cold||c.warm||c.data==null)return;
  const b=storageBase.get(c.tbl),was=b&&b.get(c.id);let row,old;
  /* Заказ пишет каждый скан, а весит он до мегабайта: статус и клиент — в начале текста, разбирать целиком незачем. */
  if(c.tbl==='salesOrder'){const head=t=>['id','status','customerId'].reduce((o,k)=>{o[k]=(new RegExp('"'+k+'":"([^"]*)"').exec(t)||[])[1]||'';return o;},{});f(head(c.data),was&&head(was.t)).forEach(([tbl,id])=>out.set(cloudKey(tbl,id),{tbl,id:String(id)}));return;}
  try{row=JSON.parse(c.data);old=was?JSON.parse(was.t):null;}catch(e){return;}
  f(row,old).forEach(([tbl,id])=>{if(tbl&&id)out.set(cloudKey(tbl,id),{tbl,id:String(id)});});
 });
 return out;
}
/* Набор изменений записи → команды очереди (ops — в ту же транзакцию, done —
   после того, как запись принята). Версия известна — сервер сверит её; новой
   строки — её не должно быть на сервере (ver 0). Строка уже есть в очереди —
   chain: версию даст ответ на ту команду (иначе вторая правка подряд без
   сети спорила бы с первой). */
/* Чей вход на сервере сейчас: команда помнит его (by) — права на неё у этого человека. */
function cloudWho(){const c=cloudConfig();return c.session&&c.session.email||'';}
function cloudOutbox(changes,park){
 const s=cloudSync,intent=park?park.intent||null:s.intent;if(!park)s.intent=null;
 const rows=changes.filter(c=>!c.coldClear&&c.tbl&&!(c.tbl==='_meta'&&/Seq$/.test(c.id)));
 const ops=[...s.blockDirty].map(name=>['b\u0000'+name,s.blocks.get(name)]);s.blockDirty.clear();
 if(!rows.length||!s.loaded||!s.on||s.uploading){
  /* Склад синхронизации ещё не прочитан (F5, вход заново, без входа) — в
     склад cloud той же записью; cloudLoad поставит в очередь. Строки
     сверки — сейчас: потом в storageBase уже новая строка. */
  if(!s.loaded&&s.on&&!s.uploading&&rows.length){
   const key='e\u0000'+String(Date.now()).padStart(15,'0')+'.'+String(++s.parkN).padStart(6,'0');
   ops.push([key,{rows,guard:[...cloudCheckKeys(rows).values()],intent,by:cloudWho()}]);
   return {ops,done(){s.parked++;}};
  }
  if(s.uploading)rows.forEach(c=>s.dirty.set(cloudKey(c.tbl,c.id),c));
  return ops.length?{ops,done(){}}:null;
 }
 const cmds=[],queued=new Set();let n=s.n;
 s.out.forEach(cmd=>cmd.changes.forEach(c=>queued.add(cloudKey(c.tbl,c.id))));
 const guard=park&&Array.isArray(park.guard)?new Map(park.guard.map(x=>[cloudKey(x.tbl,x.id),x])):cloudCheckKeys(rows);
 if(guard.size){const have=new Set(rows.map(c=>cloudKey(c.tbl,c.id)));guard.forEach((x,k)=>{const b=storageBase.get(x.tbl),r=b&&b.get(x.id);if(have.has(k)||!r||!s.vers.has(k)&&!queued.has(k))return;rows.push({tbl:x.tbl,id:x.id,seq:r.s,data:r.t});});}
 /* Набор больше одной части — группа: сервер пишет её целиком последней
    частью (erp_apply grp, C3). keys — все строки группы: ответ и отказ
    касаются их всех. */
 const parts=cloudChunks(rows),grp=parts.length>1?{id:cloudId(),total:parts.length}:null,keys=[];
 parts.forEach((part,pi)=>{
  const expect=[],fresh=new Set();
  part.forEach(c=>{const k=cloudKey(c.tbl,c.id),v=s.vers.get(k);
   if(queued.has(k))expect.push({tbl:c.tbl,id:c.id,chain:true});else if(v)expect.push({tbl:c.tbl,id:c.id,ver:v});else if(!c.del){expect.push({tbl:c.tbl,id:c.id,ver:0});fresh.add(c);}
   queued.add(k);});
  const cmd={id:cloudId(),by:park?park.by||'':cloudWho(),expect,changes:part.map(cloudChange)};
  cmd.changes.forEach((x,i)=>{const num=fresh.has(part[i])&&!x.cold&&cloudNumber(part[i]);if(num)x.number=num;
   /* Цен этой строки здесь нет — нули в ней не цены: сервер оставит свои (erp_apply, blind). */
   if(x.data!==null&&cloudPricesLate(x.tbl==='salesOrder'?'order':'list'))x.blind=true;});
  if(grp){cmd.grp=Object.assign({part:pi},grp);cmd.changes.forEach(x=>keys.push(cloudRowOf(x)));if(pi===grp.total-1)cmd.keys=keys;}
  /* Что сделал человек (скан, Undo) — чтобы повторить, если сервер откажет. */
  if(intent&&pi===parts.length-1)cmd.intent=intent;
  const key='o\u0000'+String(++n).padStart(12,'0');
  cmds.push(Object.assign({key},cmd));ops.push([key,cmd]);
 });
 ops.push(['n',n]);
 return {ops,done(){s.n=n;s.out.push(...cmds);cloudSoon();}};
}
/* Строка команды коротко: ключ, удаление, номер документа. */
function cloudRowOf(c){const x={tbl:c.tbl,id:c.id};if(c.data===null)x.del=true;if(c.number)x.num=c.number.value;return x;}
/* Строки, о которых ответ сервера: вся группа или сама команда. */
function cloudCmdRows(cmd){return cmd.keys||cmd.changes.map(cloudRowOf);}
/* Строка набора изменений → строка команды erp_apply. */
function cloudChange(c){
 const x={tbl:c.tbl,id:c.id,seq:c.seq||0,data:c.del?null:c.data};
 if(c.cold&&!c.del)Object.assign(x,{cold:true,month:c.month||'',owners:c.owners||[]});
 return x;
}
/* Архив живёт на сервере: записи заказов owners — по запросу, пачками. */
async function cloudColdOf(owners){
 const out=[];
 for(let i=0;i<owners.length;i+=CLOUD_CHUNK){
  const got=await cloudRpc('erp_cold_of',{owners:owners.slice(i,i+CLOUD_CHUNK)});
  (Array.isArray(got)?got:[]).forEach(x=>out.push({tbl:x.tbl,id:x.id,seq:+x.seq||0,data:cloudText(x.data),owners:x.owners||[],month:x.month||''}));
 }
 return out;
}
/* Клиента удалили на другом компьютере, а здесь ему в это время сделали заказ или оплату: оба принимались, и заказ
   оставался ничьим, а копию базы Import не брал (аудит 22.12.2026, №23). Карточка возвращается — на сервер и всем. */
function cloudCustomerUsed(id){return customerHasReferences(id)||typeof soDraft!=='undefined'&&!!soDraft&&soDraft.customerId===id;}
/* Серверные строки → база этого компьютера (как запись другой вкладки:
   storageApplySaved). asked — ключи, о которых спрашивали: нет в ответе —
   строки нет на сервере, у нас её тоже не будет. */
function cloudApplyServer(rows,asked,ops){
 const s=cloudSync,list=[],seen=new Set(),back=[],broken=[];
 rows.forEach(r=>{
  if(r.tbl===CLOUD_UPLOAD.tbl){if(r.id===CLOUD_UPLOAD.id)cloudBaseSeen(r.deleted?null:cloudUploadOf(r));return;}
  const k=cloudKey(r.tbl,r.id);seen.add(k);
  /* Людям сменили права — и здесь проверить сразу, а не через CLOUD_RIGHTS_MS: раздел уже открылся, а цен ещё нет. */
  if(r.tbl==='user'&&!asked)s.rightsAt=0;
  if(r.deleted){
   const b=storageBase.get(r.tbl);
   if(s.vers.has(k)){s.vers.delete(k);ops.push(['v\u0000'+k,null]);}
   if(!asked&&r.tbl==='customer'&&b&&b.has(r.id)&&cloudCustomerUsed(r.id)){back.push({tbl:r.tbl,id:r.id,seq:b.get(r.id).s||0,data:b.get(r.id).t});return;}
   if(asked||r.tbl==='_archive'||b&&b.has(r.id))list.push({tbl:r.tbl,id:r.id,del:true});
   return;
  }
  /* Своя же запись вернулась опросом — версия та же (перенумерованная
     сервером — нет: у нас ещё старый номер). */
  if(s.refresh.has(k)){s.refresh.delete(k);ops.push(['r\u0000'+k,null]);}
  else if(!asked&&s.vers.get(k)===r.ver)return;
  /* Строка ушла в архив: у нас её больше нет, данные — на сервере. */
  if(r.cold&&r.data==null){
   s.vers.set(k,r.ver);ops.push(['v\u0000'+k,r.ver]);
   const b=storageBase.get(r.tbl);if(b&&b.has(r.id))list.push({tbl:r.tbl,id:r.id,del:true});
   return;
  }
  if(r.data==null)return;
  const b=storageBase.get(r.tbl),bad=cloudBroken(r);
  /* Битая: здесь остаётся прежняя, под версией сервера — Save отсюда запишет её снова целой. Копии нет — и версии нет. */
  if(bad)broken.push(r);
  if(!bad||b&&b.has(r.id)){s.vers.set(k,r.ver);ops.push(['v\u0000'+k,r.ver]);}
  if(bad)return;
  /* Горячая строка — и из cold (возврат). */
  list.push({tbl:r.tbl,id:r.id,seq:+r.seq||0,data:cloudText(r.data),warm:r.tbl!=='_archive'});
 });
 if(asked)asked.forEach(a=>{const k=cloudKey(a.tbl,a.id);if(seen.has(k))return;if(s.vers.has(k)){s.vers.delete(k);ops.push(['v\u0000'+k,null]);}list.push({tbl:a.tbl,id:a.id,del:true});});
 const out=back.length?cloudOutbox(back):null;if(out)ops.push(...out.ops);
 cloudWriteLocal(list,ops);
 if(out){out.done();cloudWarn(back.map(c=>{const x=DB.customer.find(x=>x.id===c.id);return x&&(x.displayName||x.legalName)||'Customer';}).join(', ')+': deleted on another computer, kept here — has orders.');}
 cloudBrokenSay(broken);
 return list.length;
}
/* Строка с сервера не читается (Save as Draft без цен до v5.447 оставлял лишнюю запятую). Раньше одна такая обрывала всю
   пачку: курсор уже ушёл вперёд, и соседние чужие правки до диска не доходили (аудит 28.12.2026). */
function cloudBroken(r){try{JSON.parse(cloudText(r.data));return false;}catch(e){return true;}}
function cloudBrokenSay(rows){if(rows.length)cloudWarn('Damaged on the server: '+[...new Set(rows.map(r=>(/"(?:businessNumber|number|name|code)"\s*:\s*"([^"]+)"/.exec(cloudText(r.data))||[])[1]||r.tbl+' '+r.id))].join(', ')+'. Save it again on a computer that has it.');}
function cloudWriteLocal(list,ops){
 if(!list.length){if(ops.length)storageWrite([],ops);return;}
 const shapes=typeof soDraft!=='undefined'&&soDraft&&Array.isArray(DB.shapeDef)?{shapeDef:DB.shapeDef.slice()}:null;
 storageApplyRecords(list.filter(c=>c.tbl!=='_archive').map(c=>c.cold?{tbl:c.tbl,id:c.id,del:true}:c));
 const index=list.filter(c=>c.tbl==='_archive');
 if(index.length&&typeof archiveIndexApply==='function')archiveIndexApply(index.map(c=>[c.id,c.del?null:JSON.parse(c.data)]));
 if(shapes&&typeof salesDraftKeepShapes==='function')salesDraftKeepShapes(shapes,DB);
 storageWrite(list,ops);storageInvalidate();cloudRedrawSoon();
}
/* Чужая запись приходит в цехе каждые несколько секунд, а перерисовка без запаса
   посчитанного — 100–200 мс: под рукой это рывок (2.11.2026). Данные уже свежие,
   экран обновится, когда человек на миг остановится, но не позже CLOUD_REDRAW_MS.
   Станция и ручной режим тестов — сразу. */
const CLOUD_REDRAW_REST=700,CLOUD_REDRAW_MS=10000;
let cloudRedrawTimer=null,cloudRedrawAt=0,cloudHandAt=0;
['pointermove','wheel','keydown','scroll'].forEach(k=>window.addEventListener(k,()=>{cloudHandAt=performance.now();},{passive:true,capture:true}));
function cloudRedrawSoon(){
 if(tab==='station'||window.GF_CLOUD_MANUAL){storageRerenderQuiet();return;}
 if(!cloudRedrawAt)cloudRedrawAt=performance.now();
 if(!cloudRedrawTimer)cloudRedrawTimer=setTimeout(cloudRedrawTick,CLOUD_REDRAW_REST);
}
function cloudRedrawTick(){
 cloudRedrawTimer=null;const now=performance.now(),wait=CLOUD_REDRAW_REST-(now-cloudHandAt);
 if(wait>0&&now-cloudRedrawAt<CLOUD_REDRAW_MS){cloudRedrawTimer=setTimeout(cloudRedrawTick,wait);return;}
 cloudRedrawAt=0;storageRerenderQuiet();
}
/* Очередь — на сервер; отклонённые сканы и Undo — повторить на свежих
   строках и отправить ещё раз (аудит 24.11.2026, К1). */
async function cloudPushAll(){
 await cloudPushQueue();
 if(!cloudSync.replay.length)return;
 /* Повтор решает по тому, что сделали другие: отказ приносит только строки самой команды, отмена заказа и сканы второй станции — опрос. */
 await cloudPull();
 if(cloudReplayRun())await cloudPushQueue();
}
/* Почему сервер не записал команду (аудит 22.12.2026, №1: база стала «только чтение», и каждый компьютер после трёх
   отказов сам стирал свою работу). wait — связь или вход: ждёт вся очередь; down — сервер полон или не отвечает: то же;
   data — не подходят сами данные (Bad document number): после трёх раз команда отклоняется, как конфликт (С2); hold —
   остальное (statement timeout): после трёх раз команда откладывается, очередь идёт дальше, через CLOUD_HOLD_MS — снова.
   Код ошибки Postgres и HTTP — из cloudFetch. */
const CLOUD_RETRY_RE=/No connection|JWT|refresh token|Not signed in|Set the server|extra characters|Server update needed|Not a member/i;
const CLOUD_FULL_RE=/read-only transaction|disk full|No space left/i;
const CLOUD_HOLD_MS=300e3;
function cloudErrorKind(e){
 const m=String(e&&e.message||''),c=String(e&&e.code||''),st=+(e&&e.status)||0;
 if(CLOUD_RETRY_RE.test(m)||c==='42501')return 'wait';
 if(/^(25006|53|57P|58|08|PGRST00)/.test(c)||st===429||st>500||st===500&&!c||CLOUD_FULL_RE.test(m)||/Server error (429|5\d\d)/.test(m))return 'down';
 if(/^(2[1-3]|54|P0)/.test(c)||!c&&[400,409,413,422].includes(st)||/^(Bad |Each change|Changes and|Command id)/.test(m))return 'data';
 return 'hold';
}
function cloudDownText(e){return CLOUD_FULL_RE.test(String(e&&e.message||''))||/^(25006|53100)$/.test(String(e&&e.code||''))?'Server is full':'Server is busy';}
/* Следующая команда к отправке. Отложенные (hold) пропускаются, и с ними — те, что правят их же строки: ушли бы раньше —
   отложенная потом спорила бы с ними. */
function cloudNext(){
 const rows=new Set(),grps=new Set();
 for(const c of cloudSync.out){
  if(!c.hold&&(c.grp&&grps.has(c.grp.id)||c.expect.some(e=>e.chain&&rows.has(cloudKey(e.tbl,e.id)))))c.hold={why:'after',at:Date.now()};
  if(!c.hold)return c;
  cloudCmdRows(c).forEach(x=>rows.add(cloudKey(x.tbl,x.id)));if(c.grp)grps.add(c.grp.id);
 }
 return null;
}
function cloudHold(cmd,why){cmd.hold={why,at:Date.now()};}
/* Отложенные сервером — снова в очередь, когда прошло CLOUD_HOLD_MS; чужие ждут входа (cloudLoad читает очередь заново). */
function cloudHoldDone(){
 const s=cloudSync,due=s.out.some(c=>c.hold&&c.hold.why==='server'&&Date.now()-c.hold.at>=CLOUD_HOLD_MS);if(!due)return;
 s.out.forEach(c=>{if(c.hold&&c.hold.why!=='login'){delete c.hold;c.fails=0;}});
}
/* Отклонённые строки помнит и диск: F5 посреди очереди их терял, и вторая правка подряд уходила со свежей версией —
   поверх того, что записал другой компьютер (аудит 22.12.2026, №3). Очередь кончилась — забыть. */
function cloudLostOps(){
 const s=cloudSync;
 if(!s.out.some(c=>!c.hold)){s.lost.clear();s.lostGrp.clear();}
 return [['lost',s.lost.size||s.lostGrp.size?{rows:[...s.lost],grps:[...s.lostGrp]}:null]];
}
async function cloudPushQueue(){
 const s=cloudSync;cloudHoldDone();
 for(let cmd;cmd=cloudNext();){
  const ops=[[cmd.key,null]],done=()=>{s.out.splice(s.out.indexOf(cmd),1);},me=cloudWho();
  /* Большой Save другого человека: части на сервере — под его входом, отсюда их не собрать. */
  if(cmd.grp&&cmd.by&&cmd.by!==me){cloudHold(cmd,'login');continue;}
  /* Строка, чья прошлая команда не прошла, не уходит и следующей; часть
     группы, которая не ушла, — и вся группа (сервер откажет последней). */
  const lost=cmd.expect.some(e=>e.chain&&s.lost.has(cloudKey(e.tbl,e.id)))||!!cmd.grp&&s.lostGrp.has(cmd.grp.id);
  const expect=cmd.expect.map(e=>e.chain?{tbl:e.tbl,id:e.id,ver:s.vers.get(cloudKey(e.tbl,e.id))||0}:e);
  if(lost&&cmd.grp&&!cmd.keys){s.lostGrp.add(cmd.grp.id);done();cloudWriteLocal([],ops.concat(cloudLostOps()));continue;}
  let r={ok:false,conflict:[]};
  if(!lost)try{r=await cloudRpc('erp_apply',Object.assign({command_id:cmd.id,build:storageBuildId(),device:cloudDevice(),expect,changes:cmd.changes},cmd.grp?{grp:cmd.grp}:{}));cmd.fails=0;}
  catch(e){
   const kind=cloudErrorKind(e);
   if(kind==='wait'||kind==='down'||(cmd.fails=(cmd.fails||0)+1)<3)throw e;
   if(kind==='hold'){if(s.out.includes(cmd))cloudHold(cmd,'server');continue;}
   r={ok:false,conflict:[],failed:e.message};
  }
  if(!s.out.includes(cmd))return;
  /* Нет доступа у того, кто вошёл сейчас, а сделал команду другой (оплата бухгалтера без связи, за тем же компьютером
     вошёл продавец) — она ждёт своего человека (аудит 22.12.2026, №4). Ответ «нет доступа» сервер запомнил за номером
     команды — нужен новый. */
  if(r&&r.denied&&cmd.by!==me){cmd.id=cloudId();const {key,hold,fails,...keep}=cmd;cloudHold(cmd,'login');cloudWriteLocal([],[[key,keep]]);continue;}
  /* Часть группы принята на хранение — версии даст последняя. */
  if(r&&r.ok&&r.staged){done();cloudWriteLocal([],ops);continue;}
  if(cmd.keys)s.lostGrp.delete(cmd.grp.id);
  const rows=cloudCmdRows(cmd);
  if(r&&r.ok){
   rows.forEach(c=>{const k=cloudKey(c.tbl,c.id),v=r.vers&&r.vers[c.tbl+'|'+c.id];
    if(c.del||!v){s.vers.delete(k);ops.push(['v\u0000'+k,null]);}else{s.vers.set(k,v);ops.push(['v\u0000'+k,v]);}});
   done();
   /* Номер занят: сервер дал следующий. Строки команды — серверной копией
      с опросом; в очереди и в открытом заказе старый номер меняется. */
   const moved=rows.map(c=>c.num&&[c.num,r.numbers&&r.numbers[c.tbl+'|'+c.id]]).filter(m=>m&&m[1]&&m[1]!==m[0]);
   if(moved.length){
    s.out.forEach(o=>{if(cloudRenumber(o.changes,moved)){o.renum=true;const{key,hold,fails,...keep}=o;ops.push([key,keep]);}});
    if(typeof soDraft!=='undefined'&&soDraft)moved.forEach(([a,b])=>{if(soDraft.businessNumber===a)soDraft.businessNumber=b;});
    /* Номер сменился — видно, пока не закрыли: печать до этого шла с DRAFT (С3). */
    cloudWarnNames(moved.map(([a,b])=>a+' → '+b),'Number changed');s.warnAt=0;cloudWarnKeep();
   }
   if(moved.length||cmd.renum)rows.forEach(c=>{if(c.del)return;const k=cloudKey(c.tbl,c.id);s.refresh.add(k);ops.push(['r\u0000'+k,1]);});
   cloudWriteLocal([],ops.concat(cloudLostOps()));continue;
  }
  /* Отказ: строки команды (группы — все) — как на сервере сейчас. */
  const keys=rows.map(c=>({tbl:c.tbl,id:c.id}));
  const now=await cloudRpc('erp_get',{keys});
  if(!s.out.includes(cmd))return;
  /* Имена — до того, как строки станут серверной копией. */
  const names=cmd.intent&&!r.denied?[]:cloudRejectNames(cmd,r);
  /* Строка ушла в архив на другом ПК — так и сказать (Т5), а не «изменена». */
  const gone=new Set((Array.isArray(now)?now:[]).filter(x=>x&&x.cold).map(x=>cloudKey(x.tbl,x.id)));
  const archived=gone.size&&!r.denied&&!r.failed?cloudRejectNames(cmd,{conflict:(r.conflict||[]).filter(x=>gone.has(cloudKey(x.tbl,x.id)))}):[];
  done();keys.forEach(k=>s.lost.add(cloudKey(k.tbl,k.id)));ops.push(...cloudLostOps());
  /* Скан и Undo повторятся на свежих строках (cloudReplayRun): записан с
     отказом тем же write — F5 посреди не теряет. */
  if(cmd.intent&&!r.denied){const k='p\u0000'+cmd.key.slice(2);ops.push([k,cmd.intent]);s.replay.push({key:k,intent:cmd.intent});}
  cloudApplyServer(Array.isArray(now)?now:[],keys,ops);
  if(r.denied)cloudWarn('No access on server: '+r.denied.join(', ')+'. Server copy shown.');
  else if(archived.length)cloudWarnNames(archived,'Went to the archive on another computer');
  else if(names.length)cloudWarnNames(names,r.failed?'Not accepted by the server ('+String(r.failed).slice(0,80)+')':'Changed on another computer');
 }
}
/* Предупреждение копит имена отклонённого (А4): раньше каждый отказ затирал
   прошлый, и видно было только последний. Заказ — номером, стекло — своим
   номером, а не внутренним ключом строки. */
function cloudWarn(text){const s=cloudSync;s.warn=text;s.warnAt=Date.now();s.warnNames=[];cloudWarnKeep();}
/* Предупреждение об отклонённой правке переживает F5 этой вкладки (аудит 22.12.2026, №38): время — то же, 2 минуты. */
const CLOUD_WARN_KEY='glass_erp_cloud_warn',CLOUD_WARN_MS=120e3;
function cloudWarnKeep(){const s=cloudSync;try{if(s.warn)sessionStorage.setItem(CLOUD_WARN_KEY,JSON.stringify([s.warn,s.warnAt]));else sessionStorage.removeItem(CLOUD_WARN_KEY);}catch(e){}}
function cloudWarnBack(){const s=cloudSync;if(s.warn)return;try{const [text,at]=JSON.parse(sessionStorage.getItem(CLOUD_WARN_KEY)||'[]');if(text&&(!at||Date.now()-at<CLOUD_WARN_MS)){s.warn=String(text);s.warnAt=+at||0;}}catch(e){}}
function cloudWarnHide(){const s=cloudSync;s.warn='';s.warnAt=0;s.warnNames=[];cloudWarnKeep();}
function cloudWarnNames(names,head){
 const s=cloudSync,all=[...new Set((s.warn&&s.warnHead===head?s.warnNames:[]).concat(names))];
 s.warnNames=all;s.warnHead=head;s.warnAt=Date.now();
 s.warn=head+': '+all.slice(0,6).join(', ')+(all.length>6?' +'+(all.length-6)+' more':'')+(head==='Number changed'?'.':'. Server copy shown.');cloudWarnKeep();
}
function cloudRejectNames(cmd,r){
 const mine=new Map();cmd.changes.forEach(c=>mine.set(cloudKey(c.tbl,c.id),c));
 const list=(r.conflict||[]).length?r.conflict:cmd.changes.slice(0,6);
 return [...new Set(list.map(x=>{
  let d=null;const c=mine.get(cloudKey(x.tbl,x.id));
  if(c&&typeof c.data==='string')try{d=JSON.parse(c.data);}catch(e){}
  if(!d&&Array.isArray(DB[x.tbl]))d=DB[x.tbl].find(y=>y&&y.id===x.id)||null;
  /* Маршрут и номера стёкол строки — ключом «заказ|строка|лайт»: назвать номером заказа (Ц15). */
  if(['productionRoute','glassPiece','glassUnitId'].includes(x.tbl)){const o=salesRecord(String(x.id).split('|')[0]);return o&&o.businessNumber||'order';}
  if(x.tbl==='salesOrder'||x.tbl==='financeTerms'){const o=x.tbl==='salesOrder'&&d||salesRecord(x.id);return o&&o.businessNumber||'order';}
  if(x.tbl==='stationScan')return d&&d.piece||'scan';
  /* Запись журнала заказа называется номером заказа, а не внутренним ключом «OE-…» (аудит 22.12.2026, №38). */
  if(x.tbl==='orderEvent')return d&&(d.no||(salesRecord(d.orderId)||{}).businessNumber)||'order';
  return d&&(d.number||d.name||d.code)||x.id;
 }))];
}
/* Повторить отклонённые сканы и Undo на свежих строках сервера: отказ
   стоял не из-за самого скана, а из-за строки заказа или батча, которую в
   ту же минуту изменил другой компьютер (аудит 24.11.2026, К1). Повтор
   невозможен (стекло уже дальше, три отказа подряд) — станция показывает
   стекло красной полосой: «Scan again». */
function cloudReplayRun(){
 const s=cloudSync;if(!s.replay.length)return false;
 const list=s.replay;s.replay=[];const ops=[],fail=[];let queued=false;
 list.forEach(({key,intent})=>{
  ops.push([key,null]);
  const why=cloudReplayOne(intent);
  if(why===true)queued=true;else if(why)fail.push({piece:intent.piece||'',station:intent.station||'',undo:intent.kind==='undo',act:intent.kind,at:intent.at||'',why});
 });
 if(fail.length){s.scanFail=s.scanFail.concat(fail).slice(-50);ops.push(['f',s.scanFail]);}
 storageWrite([],ops);if(fail.length&&typeof afterRender==='function')afterRender();
 return queued;
}
/* Как повторить остальное, что сделал человек: вид намерения → (намерение, попытка) → ответ, как у cloudReplayOne. Само действие — в своём
   разделе: станция, отгрузка, Finance. */
const CLOUD_REPLAY={
 break:(x,n)=>stationBreakReplay(x,n),confirm:(x,n)=>stationConfirmReplay(x,n),shipConfirm:(x,n)=>stationShipConfirmReplay(x,n),
 load:(x,n)=>shippingLoadReplay(x,n),receipt:x=>finReceiptReplay(x)
};
/* Намерение ставит сама команда, до записи; storageCommand забывает его в конце любой: чужой команде оно не достанется, и оплата не
   запишется второй раз. */
function cloudIntent(x){cloudSync.intent=x;}
/* true — записан снова; '' — повторять нечего; текст — почему не вышло. */
function cloudReplayOne(x){
 if(!x||typeof stationCheck!=='function')return '';
 const tries=(+x.tries||0)+1;if(tries>3)return 'Not accepted by the server';
 if(CLOUD_REPLAY[x.kind])return CLOUD_REPLAY[x.kind](x,tries);
 if(x.kind==='undo'){
  const rec=(DB.stationScan||[]).find(r=>r.id===x.id);if(!rec||rec.undoneAt)return '';
  const out=stationUndo(x.id,x.who,{replay:tries});return out&&out.error?out.error:true;
 }
 const check=stationCheck(x.station,x.piece);
 if(!check)return 'Glass not found';
 if(check.kind==='already')return '';
 if(!STATION_RECORDED.includes(check.kind))return check.kind==='passed'?'Glass has moved on':check.kind==='skipped'?'Station skipped':'Not '+check.kind;
 const out=stationMove(x.station,check,x.who,Object.assign({},x.opts,{now:x.at,replay:tries}));
 if(out.ok)cloudUnitMoved(x,out.value.rec);
 return out.ok?true:out.error||'Not saved';
}
/* Номер пакета тем временем взял другой экран IGU: у этого — следующий, его стикер уже напечатан со старым (Ц6). */
function cloudUnitMoved(x,rec){
 if(!x.unit||!rec||!rec.unit||rec.unit===x.unit)return;
 const g=stationGlass(rec.piece),no=n=>unitIdAt(g.o.id,g.l.id,n)||'U'+n;
 cloudWarn('Number changed: '+no(x.unit)+' → '+no(rec.unit)+'. Print the unit sticker again.');cloudSync.warnAt=0;cloudWarnKeep();
 if(typeof stationAutoPrintOn==='function'&&tab==='station'&&stationCode===rec.station&&stationAutoPrintOn())setTimeout(()=>stationPrintUnit(rec.piece),60);
}
function cloudScanFailHide(){const s=cloudSync;s.scanFail=[];if(s.on)storageWrite([],[['f',null]]);render();}
/* Отметка Upload в ленте — другая база (сервер очистили и залили заново,
   номера изменений растут дальше): пачку не пишем и курсор не двигаем —
   иначе компьютер без своих правок дописывал новую базу в старую, пока не
   увидит отметку (19.11.2026: на втором ПК заказы обеих баз рядом). После
   F5 та же пачка придёт снова и снова остановит. */
function cloudNewBaseIn(rows){
 const m=rows.find(r=>r.tbl===CLOUD_UPLOAD.tbl&&r.id===CLOUD_UPLOAD.id);
 if(m)cloudBaseSeen(m.deleted?null:cloudUploadOf(m));
 return cloudSync.newBase;
}
/* Новые права (раздел, администратор): опрос не приносил старых строк этих
   таблиц — курсор erp_changes шёл и через нечитаемые (аудит 24.11.2026,
   В3). Права выросли — опрос с нуля: известные версии пропускаются. */
/* Таблицы, где сервер прячет цену; у остальных — те, где в строках есть
   закупочная цена или фрахт (карточки Data). */
const CLOUD_PRICE_TABLES=['purchaseOrder','purchaseReceipt','purchaseDeliveryRequest','masterDataEvent','_archive'];
function cloudVersDrop(tbl,ops){const s=cloudSync;(storageBase.get(tbl)||new Map()).forEach((x,id)=>{const k=cloudKey(tbl,id);if(s.vers.has(k)){s.vers.delete(k);ops.push(['v\u0000'+k,null]);}});}
function cloudPriceRetake(ops){
 const s=cloudSync,has=x=>/"(purchasePrice|freightPct)"/.test(x.t);
 storageBase.forEach((rows,tbl)=>{
  if(!CLOUD_PRICE_TABLES.includes(tbl)&&![...rows.values()].some(has))return;
  cloudVersDrop(tbl,ops);
 });
 /* Строки архива заказов (Cost, Margin $, Margin %) лежат не в storageBase, а в своём складе: их версии тоже
    сбрасываются, и опрос с нуля забирает их с новой видимостью (аудит Codex 08.12.2026, C11). Копии `L:` — по своим
    таблицам, их меняет сужение прав ниже. */
 const pre=cloudKey('_archive','');
 [...s.vers.keys()].forEach(k=>{if(k.startsWith(pre)&&!k.slice(pre.length).startsWith('L:')){s.vers.delete(k);ops.push(['v\u0000'+k,null]);}});
}
/* Какие цены продажи сервер отдаёт этому входу (erp_sees_price, erp_sees_list): order — цены заказов и каталог, list — только
   каталог и прайсы, none — никаких. Сервер со старым SQL отдаёт всё. */
function cloudPricesFor(rights,schema){
 const has=(...x)=>rights.includes('*')||x.some(k=>rights.includes(k));
 return !(parseFloat(schema)>=5.445)||has('sales','finance','commissions')?'order':has('masterdata','customers')?'list':'none';
}
/* Видимость цен сменилась (права или новый SQL) — заказы, их журнал, каталог и строки архива берутся заново. */
function cloudMoneyRetake(ops){
 const has=x=>/"(salePrice\w*|minCharge|tiers)"/.test(x.t),s=cloudSync,pre=cloudKey('_archive','');
 storageBase.forEach((rows,tbl)=>{if(['salesOrder','orderEvent','priceList','masterDataEvent'].includes(tbl)||[...rows.values()].some(has))cloudVersDrop(tbl,ops);});
 [...s.vers.keys()].forEach(k=>{if(k.startsWith(pre)){s.vers.delete(k);ops.push(['v\u0000'+k,null]);}});
}
/* Цен продажи здесь нет: вход их не видит (px) или они ещё едут после новых прав (pw). kind 'list' — хватает цен каталога и
   прайсов, иначе нужны и цены заказов. Нули на таком компьютере — не цены (аудит 28.12.2026). */
const CLOUD_PRICES_TEXT='Prices are still loading. Try again in a minute.';
function cloudPricesLate(kind){const s=cloudSync;return !!s.on&&(!!s.pw||s.px==='none'||s.px==='list'&&kind!=='list');}
/* В этой базе есть строки без цен (сервер их сюда не отдал) — она не годится как источник: Upload и Export. */
function cloudPricesMissing(){return (DB.salesOrder||[]).some(salesPricesHidden);}
async function cloudRightsCheck(){
 const s=cloudSync;if(Date.now()-(s.rightsAt||0)<CLOUD_RIGHTS_MS)return;
 const me=await cloudRpc('erp_whoami');s.rightsAt=Date.now();if(!me||typeof me!=='object')return;s.schema=String(me.schema||'');
 const now=me.admin?['*']:[...(me.sections||[])].map(String).sort(),was=s.rights;
 const grew=!!was&&!was.includes('*')&&(now.includes('*')||now.some(x=>!was.includes(x)));
 const px=cloudPricesFor(now,s.schema),had=s.px||(was?'order':px),money=px!==had;
 if(JSON.stringify(now)===JSON.stringify(was)&&!money){if(s.px!==px){s.px=px;storageWrite([],[['px',px]]);}return;}
 const shrank=money&&px!=='order'||!!was&&!now.includes('*')&&(was.includes('*')||was.some(x=>!now.includes(x)));
 s.rights=now;s.px=px;const ops=[['rt',now],['px',px]];if(grew){s.since=0;ops.push(['since',0]);}
 if(money){cloudMoneyRetake(ops);s.pw=true;ops.push(['pw',1]);if(s.since){s.since=0;ops.push(['since',0]);}}
 /* Закупочные цены и себестоимость сервер отдаёт только с Cost & margin или
    Purchasing (erp_redact, 8.12.2026): доступ сменился — строки с ними
    берутся заново, и те, что этот ПК уже знает в той же версии. */
 const sees=r=>!!r&&(r.includes('*')||r.includes('cost')||r.includes('purchasing')),costs=r=>!!r&&(r.includes('*')||r.includes('cost'));
 if(was&&(sees(was)!==sees(now)||costs(was)!==costs(now))){cloudPriceRetake(ops);if(!grew){s.since=0;ops.push(['since',0]);}}
 /* Пароль и PIN сервер отдаёт по правам (erp_user_lock): права сменились — строки людей берутся заново. */
 const locks=r=>!r?'':r.includes('*')||r.includes('users')?'all':r.includes('production')||r.includes('shipping')?'pin':'none';
 if(was&&locks(was)!==locks(now)){cloudVersDrop('user',ops);if(s.since){s.since=0;ops.push(['since',0]);}}
 if(!shrank){storageWrite([],ops);return;}
 /* Права сузили — строки таблиц, которые больше не читаются, уходят с этого
    ПК (и из Export): раньше оставались до Download (аудит 24.11.2026, Н3).
    Только здесь, на сервер ничего не идёт. */
 const rules=await cloudRpc('erp_rules'),closed=new Set((Array.isArray(rules)?rules:[]).filter(r=>r&&r.read&&!String(r.read).split(',').some(x=>now.includes(x.trim()))).map(r=>r.tbl));
 const list=[];
 closed.forEach(tbl=>{const b=storageBase.get(tbl);if(b)b.forEach((x,id)=>{list.push({tbl,id,del:true});const k=cloudKey(tbl,id);if(s.vers.has(k)){s.vers.delete(k);ops.push(['v\u0000'+k,null]);}});});
 if(typeof archiveLedgerKeys!=='undefined')archiveLedgerKeys.forEach((v,key)=>{const tbl=String(key).split(':')[1];if(closed.has(tbl)||tbl==='salesOrder'&&px!=='order')list.push({tbl:'_archive',id:key,del:true});});
 cloudWriteLocal(list,ops);
}
async function cloudPull(){
 const s=cloudSync;
 for(;;){
  const from=s.since,r=await cloudRpc('erp_changes',{since:from,lim:2000});
  if(s.since!==from)return;
  const last=+r.last||from,rows=Array.isArray(r.rows)?r.rows:[];
  if(cloudNewBaseIn(rows))return;
  /* Курсор — после записи; не записалось — следующий такт перечитает склад cloud и возьмёт пачку снова. */
  try{cloudApplyServer(rows,null,[['since',last]]);}catch(e){s.loaded=false;throw e;}
  s.since=last;
  if(last===from){if(s.pw){s.pw=false;storageWrite([],[['pw',null]]);cloudRedrawSoon();}return;}
 }
}
/* GF_CLOUD_MANUAL — тесты сами зовут cloudSyncTick: порядок двух компьютеров
   задаёт проверка, а не таймер. */
function cloudSoon(){const s=cloudSync;if(window.GF_CLOUD_MANUAL)return;if(s.timer)clearTimeout(s.timer);s.timer=setTimeout(cloudSyncTick,300);}
function cloudSyncStart(){if(!cloudSync.timer&&!window.GF_CLOUD_MANUAL)cloudSync.timer=setTimeout(cloudSyncTick,0);}
async function cloudSyncTick(){
 const s=cloudSync;s.timer=null;
 if(s.running)return;
 const was=cloudSyncText();
 /* Предупреждение о конфликте сказало своё и уходит само. */
 if(s.warnAt&&Date.now()-s.warnAt>CLOUD_WARN_MS)cloudWarnHide();
 /* Не пишет эта вкладка — склад cloud ведёт другая: и блоки номеров потом
    перечитать. */
 if(!storageWriter||storageStale||storageRecovery){s.loaded=false;s.blocksRead=false;}
 else if(cloudConfig().session&&!storageFailed&&!s.busy&&!s.oldTab){
  s.running=true;
  try{
   if(!s.loaded)await cloudLoad();
   /* Чья это база: до первой отправки и перед каждой (cloudBaseCheck). */
   if(s.loaded&&s.on&&storageWriter&&!s.newBase&&(s.base==null||s.out.some(c=>!c.hold)))await cloudBaseCheck();
   if(s.loaded&&s.on&&storageWriter&&!s.newBase&&!s.oldTab){await cloudPushAll();await cloudRightsCheck();await cloudPull();await cloudBlocksFill();s.offline=false;s.error='';s.down='';s.wait=CLOUD_POLL_MS;s.at=new Date().toISOString();}
  }catch(e){
   /* Просрочен вход: сырой ответ сервера людям ни о чём не говорит. */
   const kind=cloudErrorKind(e);s.offline=false;s.error='';s.down='';
   if(/No connection/.test(e.message))s.offline=true;else if(kind==='down'||kind==='hold'&&(e.status||/timeout/i.test(e.message)))s.down=cloudDownText(e);else s.error=/JWT|refresh token/i.test(e.message)?'Sign in to the server again.':e.message;
   s.wait=Math.min(60000,s.wait*2);
  }finally{s.running=false;}
 }
 if(cloudSyncText()!==was)afterRender();
 if(!s.timer&&!window.GF_CLOUD_MANUAL)s.timer=setTimeout(cloudSyncTick,s.wait);
}
/* Сколько правок ещё не на сервере и чего они ждут: '' — своей очереди; имя — входа этого человека; retry — сервер не
   принял, повторим сами. */
function cloudWaiting(){
 const s=cloudSync,n=s.out.length+(s.loaded?0:s.parked||0),left=s.out.filter(c=>c.hold&&c.hold.why!=='after');
 if(!n||s.out.some(c=>!c.hold)||!left.length)return {n,why:''};
 const c=left.find(c=>c.hold.why==='login');if(!c)return {n,why:'retry'};
 const u=(DB.user||[]).find(u=>u&&u.email&&u.email===c.by);return {n,why:u&&u.name||c.by||'another sign-in'};
}
/* Полоса сверху, на станции тоже: вышла новая версия; на сервере кончилось место — новое копится только здесь. */
function cloudAlertText(){const s=cloudSync,{n}=cloudWaiting();if(s.on&&s.oldTab)return 'A new version is out. Reload to sync.';return s.on&&s.down==='Server is full'?'Server is full. '+(n?n+' changes wait on this computer. ':'')+'Tell admin.':'';}
/* За тем же компьютером входит другой человек — сначала уходит очередь прежнего, под его входом. Не успела за
   CLOUD_BEFORE_MS (нет связи, сервер занят) — ждёт его в очереди (by). */
let CLOUD_BEFORE_MS=15000;
async function cloudSendBefore(){
 const s=cloudSync,end=Date.now()+CLOUD_BEFORE_MS,rest=ms=>new Promise(r=>setTimeout(r,ms));
 if(!s.on||!(s.out.length||s.parked)||!storageWriter)return;
 await Promise.race([(async()=>{while(s.running&&Date.now()<end)await rest(100);if(s.timer){clearTimeout(s.timer);s.timer=null;}await cloudSyncTick();})(),rest(CLOUD_BEFORE_MS)]);
}
/* Статус — в Users → Cloud и внизу экрана. */
function cloudSyncText(){
 const s=cloudSync,{n,why}=cloudWaiting();
 if(s.busy)return s.busy;
 if(!s.on)return '';
 if(s.newBase)return 'Server has a new database · Download';
 if(s.oldTab)return 'New version · Reload'+(n?' · '+n+' waiting':'');
 if(!cloudConfig().session)return 'Sign in to sync'+(n?' · '+n+' waiting':'');
 if(s.offline)return 'Offline · '+n+' waiting';
 if(s.down)return s.down+(n?' · '+n+' waiting':'');
 if(s.error)return s.error;
 return n?n+' waiting'+(why==='retry'?' · will retry':why?' for '+why:''):'Synced';
}
/* Связать базы. Upload — эта база становится серверной (сервер пуст).
   Download — эта база заменяется серверной. Stop — компьютер больше не
   синхронизирует, его база остаётся как есть. */
async function cloudSaveAll(ref,since,vers,base){
 await storageFlush();
 await storageIdbTx(['cloud'],'readwrite',tx=>{
  const st=tx.objectStore('cloud');st.clear();
  if(ref){st.put(ref,'ref');st.put(base||'','base');st.put(since,'since');st.put(0,'n');vers.forEach((v,k)=>st.put(v,'v\u0000'+k));}
 });
 Object.assign(cloudSync,{loaded:true,on:!!ref,ref:ref||'',base:ref?base||'':null,newBase:false,since:since||0,n:0,vers:ref?vers:new Map(),out:[],pw:false,lost:new Set(),lostGrp:new Set(),down:'',parked:0,replay:[],scanFail:[],blocksRead:true,blocks:new Map(),blockDirty:new Set(),refresh:new Set()});
}
async function cloudRun(label,fn){
 const s=cloudSync;
 if(!storageWriter){alert('Editing is open in another tab.');return false;}
 if(s.busy||s.running){alert('Sync is busy. Try again in a moment.');return false;}
 s.busy=label;s.warn='';s.error='';render();
 try{return await fn();}
 catch(e){s.error=e.message;return false;}
 finally{s.busy='';render();}
}
/* Строки базы, как они лежат в ней. storageHotRecords добавляет пустой
   таблице строку «*» — в базе её нет, и следующая строка этой таблицы
   легла бы на сервер рядом с ней («Table shapeDef is stored twice» при
   Download, 23.10.2026). */
function cloudRecords(){
 return storageHotRecords().filter(r=>r.tbl!=='_archive'&&!(r.id==='*'&&r.data==='[]'&&!(storageBase.get(r.tbl)||new Map()).has('*')));
}
/* Отметка Upload на сервере (строка _upload|state): начат — {id, device,
   done:false}, дошёл до конца — done:true. Обрыв посреди — тот же компьютер
   продолжает (части пишутся заново), Download такой половины не берёт:
   неполная база заменила бы полную (аудит Codex 08.11.2026, C8). Сервер,
   залитый до отметки, — как раньше. В базу ERP строка не попадает. */
const CLOUD_UPLOAD={tbl:'_upload',id:'state'};
async function cloudUploadState(){
 const got=await cloudRpc('erp_get',{keys:[CLOUD_UPLOAD]}),r=Array.isArray(got)&&got.find(x=>x.tbl===CLOUD_UPLOAD.tbl&&!x.deleted);
 try{return r?JSON.parse(cloudText(r.data)):null;}catch(e){return null;}
}
function cloudUploadOf(r){try{const x=JSON.parse(cloudText(r.data));return x&&x.id||'';}catch(e){return '';}}
/* Сервер очистили и залили заново: номера изменений растут дальше, и
   компьютер со старой базой молча сложил бы новую со своей, а свои правки
   отправил в чужую. Он помнит отметку Upload своей базы (Download, Upload;
   подключённый раньше — первую увиденную) и сверяет её до первой отправки,
   перед каждой отправкой и в ленте. Другая или сервер пуст — не отправляет
   и не принимает, внизу «Download» (владелец, 09.11.2026). id — отметка
   сервера, null — её нет. */
function cloudBaseSeen(id){
 const s=cloudSync,now=id||'';
 if(s.base==null){s.base=now;storageWrite([],[['base',now]]);return;}
 if(id==null||now!==s.base)s.newBase=true;
}
/* Версия программы на сервере — в той же строке отметки (ver). Вкладка со вчера на другом компьютере записывает строки без
   граф, которых ещё не знает, и новые данные пропадали молча (аудит 22.12.2026, №22). Её версия меньше — она ничего не
   отправляет и просит Reload; больше — поднимает отметку, кто бы ни вошёл (erp_version; до 28.12.2026 — только администратор). Перезагрузили, а версия та же (сайт вернули назад) — работает
   дальше: второй раз на ту же версию не останавливает. */
const CLOUD_VER_KEY='glass_farm_cloud_ver';
function cloudAppVersion(){return typeof ERP_VERSION!=='undefined'?+ERP_VERSION||0:0;}
async function cloudVersionCheck(r){
 const s=cloudSync,my=cloudAppVersion();let x=null;try{x=JSON.parse(cloudText(r.data));}catch(e){}
 if(!my||!x||typeof x!=='object')return;
 const v=+x.ver||0;
 if(v>my){let seen='';try{seen=sessionStorage.getItem(CLOUD_VER_KEY)||'';sessionStorage.setItem(CLOUD_VER_KEY,String(v));}catch(e){}if(seen!==String(v))s.oldTab=true;return;}
 if(v<my&&parseFloat(s.schema)>=5.447)await cloudRpc('erp_version',{v:my});
}
async function cloudBaseCheck(){
 const got=await cloudRpc('erp_get',{keys:[CLOUD_UPLOAD]}),r=Array.isArray(got)&&got.find(x=>x.tbl===CLOUD_UPLOAD.tbl&&!x.deleted);
 if(r){cloudBaseSeen(cloudUploadOf(r));await cloudVersionCheck(r);return;}
 /* Отметки нет: сервер залит до неё (номера изменений есть) — как прежде;
    пуст — его очистили. */
 const any=await cloudRpc('erp_changes',{since:0,lim:1});
 cloudBaseSeen(any&&+any.last>0?'':null);
}
function cloudUploadMark(state){return {tbl:CLOUD_UPLOAD.tbl,id:CLOUD_UPLOAD.id,seq:0,data:JSON.stringify(state)};}
function cloudUpload(){
 return cloudRun('Uploading…',async()=>{
  const me=await cloudRpc('erp_whoami');
  if(!me||!me.admin)throw new Error('Only a server admin can upload.');
  const first=await cloudRpc('erp_changes',{since:0,lim:1});
  let resume=null;
  if(first&&(+first.last>0)){
   resume=await cloudUploadState();
   if(!resume||resume.done)throw new Error('The server already has data. Use Download.');
   if(resume.device!==cloudDevice())throw new Error('Upload from another computer is not finished.');
  }
  if(!confirm(resume?'Finish sending this database to the server?\n\nThe last upload stopped halfway.':'Send this database to the server?\n\nOther computers will download it from there.'))return false;
  /* Запись этого браузера не удалась (Not saved): Upload отправил бы базу без
     незаписанного и поставил «готово» — другие ПК скачали бы неполную
     (аудит 19.11.2026). Сначала Retry save. */
  if(!await storageFlush())throw new Error('Not saved here. Retry save, then Upload.');
  if(cloudPricesMissing())throw new Error('Prices are hidden on this computer. Upload from another one.');
  /* Отметки «оплачен» — до отправки: станции получат их вместе с базой. */
  finPayMark();if(!await storageFlush())throw new Error('Not saved here. Retry save, then Upload.');
  const s=cloudSync,vers=new Map(),url=cloudConfig().url,mark={id:resume?resume.id:cloudId(),device:cloudDevice(),done:false};
  const recs=[cloudUploadMark(mark)].concat(cloudRecords(),(await storageIdbColdAll()).map(r=>({tbl:r.tbl,id:r.id,seq:r.seq,data:r.data,cold:true,month:r.month,owners:r.owners})),
   (await storageIdbArchiveAll()).map(a=>({tbl:'_archive',id:a.id,seq:0,data:JSON.stringify(a.row)})));
  s.uploading=true;s.dirty=new Map();
  let last=0;
  try{
   let sent=0;
   for(const part of cloudChunks(recs)){
    sent+=part.length;s.busy='Uploading '+sent+' / '+recs.length;afterRender();
    const r=await cloudRpc('erp_apply',{command_id:'up-'+cloudId(),build:storageBuildId(),device:cloudDevice(),expect:[],
     changes:part.map(cloudChange)});
    if(!r||!r.ok)throw new Error(r&&r.denied?'No access on server: '+r.denied.join(', '):'Upload refused by the server.');
    part.forEach(c=>{const v=r.vers&&r.vers[c.tbl+'|'+c.id];if(v&&c.tbl!==CLOUD_UPLOAD.tbl)vers.set(cloudKey(c.tbl,c.id),v);});
    last=+r.rev||last;
   }
   const end=await cloudRpc('erp_apply',{command_id:'up-'+cloudId(),build:storageBuildId(),device:cloudDevice(),expect:[],changes:[cloudChange(cloudUploadMark(Object.assign(mark,{done:true,rows:recs.length-1})))]});
   if(!end||!end.ok)throw new Error('Upload refused by the server.');
   last=+end.rev||last;
   await cloudSaveAll(url,last,vers,mark.id);
  }finally{s.uploading=false;}
  /* Правки во время отправки — следом обычной командой. */
  /* Как было записано: строка, ушедшая в архив посреди отправки, на сервере
     уходит в архив, а не удаляется (проверка на Supabase, 01.11.2026). */
  const dirty=s.dirty;s.dirty=null;
  if(dirty&&dirty.size){const out=cloudOutbox([...dirty.values()]);if(out){storageWrite([],out.ops);out.done();}}
  cloudSoon();return true;
 });
}
/* Номера журнала денег, совпавшие у двух компьютеров до блоков: у всех
   компьютеров одинаково — по времени и id, следующие свободные. */
function cloudJournalUnique(state){
 const list=Array.isArray(state.financeEvent)?state.financeEvent:[],used=new Set();let top=list.reduce((n,e)=>Math.max(n,e&&e.seq||0),0);
 list.slice().sort((a,b)=>String(a.at).localeCompare(String(b.at))||String(a.id).localeCompare(String(b.id))).forEach(e=>{if(used.has(e.seq))e.seq=++top;used.add(e.seq);});
}
function cloudDownload(){
 return cloudRun('Downloading…',async()=>{
  const s=cloudSync,url=cloudConfig().url;
  const wait=cloudWaiting().n;
  if(wait&&!confirm(wait+' changes here are not on the server yet and will be lost. Download anyway?'))return false;
  const got=new Map();let since=0;
  for(;;){
   const r=await cloudRpc('erp_changes',{since,lim:1000});
   (r.rows||[]).forEach(x=>got.set(cloudKey(x.tbl,x.id),x));
   const last=+r.last||since;if(last===since)break;since=last;
   s.busy='Downloading '+got.size;afterRender();
  }
  const mark=got.get(cloudKey(CLOUD_UPLOAD.tbl,CLOUD_UPLOAD.id));got.delete(cloudKey(CLOUD_UPLOAD.tbl,CLOUD_UPLOAD.id));
  let up=null;try{up=mark&&!mark.deleted?JSON.parse(cloudText(mark.data)):null;}catch(e){}
  if(up&&!up.done)throw new Error('Upload to the server is not finished. Finish it on the computer that started it.');
  const live=[...got.values()].filter(x=>!x.deleted),broken=live.filter(x=>x.data!=null&&cloudBroken(x)),all=live.filter(x=>!broken.includes(x)),vers=new Map(all.map(x=>[cloudKey(x.tbl,x.id),x.ver]));
  const rows=all.filter(x=>!x.cold&&x.tbl!=='_archive'),archive=all.filter(x=>x.tbl==='_archive').map(x=>({id:x.id,row:JSON.parse(cloudText(x.data))}));
  if(!rows.length)throw new Error('The server is empty. Upload a database first.');
  /* Пустая таблица целиком («*») рядом со строками — осталась от Upload до
     v5.257: строки главнее. Пустые таблицы — как в новой базе. */
  const byRows=new Set(rows.filter(x=>x.id!=='*').map(x=>x.tbl));
  const state=storageJoin(rows.filter(x=>!(x.id==='*'&&byRows.has(x.tbl))).map(x=>({tbl:x.tbl,id:x.id,seq:+x.seq||0,data:cloudText(x.data)})));
  Object.keys(DEFAULT).forEach(k=>{if(Array.isArray(DEFAULT[k])&&!Object.prototype.hasOwnProperty.call(state,k))state[k]=[];});
  cloudJournalUnique(state);
  /* Связь снимается перед самой заменой (замена сама на сервер не уходит),
     а не раньше: Cancel на «Replace this browser database?» оставляет связь,
     версии и очередь этого ПК как были (аудит 25.10.2026, A-1). */
  let ok;cloudDownloading=true;try{ok=await storageImportState(state,{test:storageTest,cold:[],archive,cloud:true,before:()=>cloudSaveAll('',0,null)});}finally{cloudDownloading=false;}
  if(!ok)return false;
  await cloudSaveAll(url,since,vers,up?up.id:'');cloudBrokenSay(broken);cloudSoon();return true;
 });
}
async function cloudSyncStop(){
 const n=cloudWaiting().n;
 if(!confirm(n?n+' changes are not on the server yet. Stop syncing anyway?':'Stop syncing this computer?'))return false;
 return cloudRun('Stopping…',async()=>{await cloudSaveAll('',0,null);cloudSync.warn='';return true;});
}
