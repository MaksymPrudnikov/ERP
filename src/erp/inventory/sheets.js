/* =====================================================================
   erp/inventory/sheets  ·  inventory-1.0
   Склад листов стекла: сколько лежит на пирамиде и сколько свободно —
   по каждому стеклу + размеру листа.
   IN : приёмки Purchasing (DB.purchaseReceipt), раскрои батчей
        (DB.cutPlan), сканы CUT (DB.stationScan — лист записан в скане),
        лопнувшие листы (DB.sheetBreak), пересчёты и списания
        (DB.inventoryEvent), минимумы (DB.inventoryMin)
   OUT: invSheetRows() — строки склада, invMoves() — журнал движений;
        команды invCountSave, invWriteOff, invSetMin, invBreakUndo

   Владелец, 14 октября 2026 (задание «Инвентаризация», решения — в конце хендоффа):
   · On rack — физически на пирамиде: + приход, − порезанный лист (первый
     скан CUT любого стекла с него), − лопнувший на столе;
   · Free — свободно: On rack минус листы собранных раскроев, которые ещё
     не резали («по Build»). Reserved = On rack − Free;
   · приход — только реальные листы: в листах — пришло − бой; в блоках —
     вписанные Sheets − бой, пока Sheets пустое — 0 и «Enter sheets»;
   · пересчёт вводит офис, разница — запись «было → стало», кто и когда;
     до первого пересчёта строка — Not counted;
   · минимум — вручную, Free ниже минимума — красным;
   · «всё флексибл и без кирпичей»: отрицательный остаток разрешён,
     ошибка исправляется встречной записью, а не удалением;
   · стекло без «We cut it» (COG) на склад не идёт.
   Ответы владельца 14.10: пересчитывает оптимизатор с галочкой Inventory;
   «каталог = то, что на складе» — в пересчёте все стёкла «Kept in stock»
   сразу, Pre-order — когда по нему есть движение (владелец, 23.10.2026);
   размер — из точек поставки Master Data, где его нет — размеры цеха
   (Inventory → Sheet sizes), нет и их — «Size missing» (план Master Data,
   этап 5: базового 130 × 96 в коде больше нет).

   Остаток не хранится числом — он считается из фактов, как балансы
   Purchasing: отмена приёмки, Unbatch, Reset и пересборка раскроя сами
   исправляют склад. Порезанный лист остаётся расходом и после Reset,
   Unbatch и Delete заказа: скан CUT записывает лист раскладки, с которого
   режут (invScanSheet), — Reset убирает листы из раскладки, а лист уже
   порезан. Вернуть лист может только Undo самого скана (отсканировали по
   ошибке — значит, не резали).
   ===================================================================== */
DEFAULT.inventoryEvent=[];DEFAULT.inventoryMin={};
/* Записи журнала склада: пересчёт и списание листов; кусок S- не найден
   при пересчёте и найден снова (erp/inventory/offcuts). */
const INV_EVENT_KINDS=['count','writeoff','add','offcut-lost','offcut-found'],INV_SHEET_KINDS=['count','writeoff','add'];
/* Приход листов мимо приёмки (владелец, 23.10.2026: «добавлять,
   пересчитывать, добавлять и уменьшать»): начальный остаток, нашли,
   вернули. Поставка идёт приёмкой Purchasing. */
const INV_STATUSES=['OK','Below minimum','Negative','Not counted','Size missing'];
const INV_KEY_RE=/^[^|]+\|(\d+(\.\d+)?x\d+(\.\d+)?|\?)$/;

/* Размер листа лёжа: длинная × короткая, 1/16″ — как ключ размера в
   журнале листов Optimization → Sheets (erp/production/sheet-usage). */
function invSize(w,h){w=+w;h=+h;if(!(w>0&&h>0))return null;return {w:cutGrid16(Math.max(w,h)),h:cutGrid16(Math.min(w,h))};}
/* Лист раскладки с Offset (стол Maver) меньше со всех краёв; на складе это
   тот же лист настоящего размера (владелец, 14.10.2026: «в саму
   инвентаризацию не повлияет»). */
function invPlanSize(z){const i=z&&+z.inset>0?+z.inset:0;return z?invSize(+z.w+2*i,+z.h+2*i):null;}
function invKey(code,size){return String(code||'').trim().toUpperCase()+'|'+(size?size.w+'x'+size.h:'?');}
function invSizeText(r){return r.w>0?frac16(r.w)+' × '+frac16(r.h):'Size missing';}
/* COG и стекло клиента (галочка «We cut it» снята) на складе не лежат. */
function invGlassCut(code){const g=glassProductByCode(code);return !(g&&g.cut===false);}
/* Запись склада: галочка Inventory и отметка таблиц раздела (erp/sections). */
function invPersist(fn){
 if(!accessCan('inventory'))return {ok:false,error:'Inventory access is required.'};
 return sectionPersist('stock',fn);
}

/* Размеры каталога: точки поставки стекла, без них — размеры цеха, без
   них — строка «Size missing»: предупреждение, а не выдуманный лист. */
function invCatalogSizes(code){
 const seen=new Set(),out=[],add=(w,h)=>{const z=invSize(w,h);if(z&&!seen.has(z.w+'x'+z.h)){seen.add(z.w+'x'+z.h);out.push(z);}};
 glassSheetsFor(code).filter(s=>s&&s.availability!=='inactive').forEach(s=>add(s.sheetWIn,s.sheetHIn));
 if(!out.length)cutShopSizes().forEach(s=>add(s.w,s.h));
 return out.length?out:[null];
}

/* ---------------------------------------------------------------------
   Лист раскладки, с которого режут стекло. Записывается в скан CUT в
   момент скана (erp/shopfloor/scan): раскладка потом может смениться
   (Reset, Build), а лист уже порезан. stock — кусок S- со стеллажа: это не
   купленный лист, склад листов его не считает.
   --------------------------------------------------------------------- */
function invScanSheet(entry,piece){
 const b=entry&&entry.batch,plan=b&&typeof cutPlanFor==='function'?cutPlanFor(b.number):null;
 if(!plan||plan.reset||!Array.isArray(plan.groups))return null;
 const hit=cutFind(plan,piece);if(!hit)return null;
 const z=hit.sheet.size||hit.group.sheet||{},n=invPlanSize(z)||{};
 return invScanSheetClean({batch:b.number,plan:plan.at||'',no:hit.sheet.no,anchor:invSheetAnchor(hit.sheet),glass:hit.group.glass,w:n.w,h:n.h,stock:/^S-/.test(z.key||'')?z.key:''});
}
/* Лист узнаём по его стёклам, а не по номеру: перенос листа в другой батч и
   удаление листа перенумеровывают остальные (аудит 15.10.2026). anchor —
   первое по номеру стекло листа. */
function invSheetAnchor(sheet){return (sheet.pieces||[]).map(p=>p.piece).sort()[0]||'';}
function invScanSheetClean(x){
 if(!x||typeof x!=='object'||Array.isArray(x)||typeof x.batch!=='string'||!x.batch||!(Number.isInteger(x.no)&&x.no>0)||typeof x.glass!=='string'||!x.glass||!(+x.w>0&&+x.h>0))return null;
 return Object.assign({batch:x.batch,plan:typeof x.plan==='string'?x.plan:'',no:x.no,glass:x.glass,w:+x.w,h:+x.h},typeof x.anchor==='string'&&x.anchor?{anchor:x.anchor}:{},typeof x.stock==='string'&&/^S-/.test(x.stock)?{stock:x.stock}:{});
}

/* Строки приёмок, которые несут листы на склад. */
function invReceiptLines(){
 const out=[];
 (DB.purchaseReceipt||[]).forEach(r=>{
  if(r.voidAt)return;
  r.lines.forEach(l=>{
   if(!['glass','sheet'].includes(l.kind))return;
   const g=purGlassProduct(l),code=g?g.code:l.productCode;if(!code||!invGlassCut(code))return;
   const unit=purUnit(l.unit),size=invSize(l.widthIn,l.heightIn);
   let qty=0,issue='',broken=0;
   /* 0 блоков — листов не ждём (аудит 19.10.2026, F05). */
   if(unit==='block'){if(l.actualSheets==null&&l.qty!==0)issue='Enter sheets';else{broken=l.damagedSheets||0;qty=(l.actualSheets||0)-broken;}}
   else if(unit==='sheet'){broken=purBroken(l,l);qty=(l.qty||0)-broken;}
   else issue='Not in sheets';
   out.push({r,l,code,size,qty,broken,issue,day:r.date||salesListIsoDay(r.createdAt),at:r.createdAt||''});
  });
 });
 return out;
}

/* Сканы CUT, которые считаются резом. Скан, снятый Unbatch или Delete
   заказа, — всё равно рез: стекло порезано, лист ушёл; Undo скана — нет. */
function invCutScans(){
 const cut=stationCutCode(),unbatched=new Set();
 (DB.productionUnbatch||[]).forEach(u=>(u.scanIds||[]).forEach(id=>unbatched.add(id)));
 return (DB.stationScan||[]).filter(s=>s.station===cut&&!s.park&&(!s.undoneAt||unbatched.has(s.id)));
}
function invCutByPiece(scans){const m=new Map();scans.forEach(s=>{if(!m.has(s.piece))m.set(s.piece,[]);m.get(s.piece).push(s);});return m;}
/* Первый рез с листа этой раскладки: скан его стекла, записанный при ней
   (старый скан без записи листа — по стеклу). */
function invSheetCutScan(plan,sheet,byPiece){
 let first=null;
 (sheet.pieces||[]).forEach(p=>(byPiece.get(p.piece)||[]).forEach(s=>{if(s.sheet&&(s.sheet.batch!==plan.batch||s.sheet.plan!==(plan.at||'')))return;if(!first||s.at<first.at)first=s;}));
 return first;
}
/* Порезанные листы: лист раскладки, с которого отсканировали на CUT хоть
   одно стекло, — один раз на лист (батч, сборка раскроя, первое стекло
   листа). Скан без записанного листа (до inventory-1.0) или без anchor
   берёт лист из текущей раскладки. */
function invCutSheets(scans){
 scans=scans||invCutScans();
 let index=null;
 const fromPlan=piece=>{
  if(!index){index=new Map();(DB.cutPlan||[]).forEach(plan=>{if(!plan||plan.reset||!Array.isArray(plan.groups))return;
   /* Стекло, которое с батча уже сняли, порезано не с этого листа: из стока или куска. Склад списывал целый лист, лежащий на
      пирамиде (аудит 22.12.2026, №27). */
   const b=glassBatchFind(plan.batch),here=new Set(b?glassBatchActiveItems(b).map(i=>i.piece):[]);
   plan.groups.forEach(g=>g.sheets.forEach(s=>{const z=s.size||g.sheet||{},n=invPlanSize(z)||{};s.pieces.forEach(p=>here.has(p.piece)&&index.set(p.piece,invScanSheetClean({batch:plan.batch,plan:plan.at||'',no:s.no,anchor:invSheetAnchor(s),glass:g.glass,w:n.w,h:n.h,stock:/^S-/.test(z.key||'')?z.key:''})));}));});}
  return index.get(piece)||null;
 };
 const out=new Map();
 scans.forEach(s=>{
  let sh=s.sheet;
  if(!sh)sh=fromPlan(s.piece);
  else if(!sh.anchor){const f=fromPlan(s.piece);if(f&&f.batch===sh.batch&&f.plan===sh.plan)sh=Object.assign({},sh,{anchor:f.anchor});}
  if(!sh)return;
  const id=sh.batch+'|'+sh.plan+'|'+(sh.anchor||'#'+sh.no),cur=out.get(id);
  if(!cur||s.at<cur.at)out.set(id,Object.assign({},sh,{id,at:s.at,by:s.by}));
 });
 return out;
}
/* Листы собранных раскроев, которые ещё не резали: на листе есть живое
   стекло батча без реза, и с листа ещё ничего не сканировали. Лист, на
   котором всё стекло уже порезано раньше (раскрой собрали заново после
   Reset), не резервируется: его листы уже ушли. */
function invReservedSheets(byPiece){
 const out=[];
 (DB.cutPlan||[]).forEach(plan=>{
  if(!plan||plan.reset||!Array.isArray(plan.groups))return;
  const b=glassBatchFind(plan.batch);if(!b)return;
  const live=new Map(glassBatchActiveItems(b).map(i=>[i.piece,i]));
  plan.groups.forEach(g=>g.sheets.forEach(s=>{
   const z=s.size||g.sheet||{},size=invPlanSize(z);
   if(!size||/^S-/.test(z.key||'')||invSheetCutScan(plan,s,byPiece))return;
   if(!s.pieces.some(p=>{const i=live.get(p.piece);return i&&!i.cutStartedAt;}))return;
   out.push({batch:plan.batch,plan:plan.at||'',no:s.no,glass:g.glass,size});
  }));
 });
 return out;
}
/* Лопнувший на столе лист. Отменённый (Undo в журнале склада) — не в счёт.
   Лопнул кусок S- со стеллажа — это не лист (как в журнале листов): с
   withStock такие записи приходят с номером куска (erp/inventory/offcuts). */
function invBreaks(withStock){
 const plans=new Map();(DB.cutPlan||[]).forEach(p=>{if(p&&!plans.has(p.batch))plans.set(p.batch,p);});
 return (DB.sheetBreak||[]).map(x=>{
  const plan=plans.get(x.batch),g=plan&&Array.isArray(plan.groups)&&plan.groups.find(y=>y.glass===x.glass),sh=g&&g.sheets.find(s=>s.no===x.sheet),z=sh&&(sh.size||g.sheet);
  const own=z?invPlanSize(z):null,size=invPlanSize(x)||own,stock=x.stock?x.stock:own&&size&&/^S-/.test(z.key||'')&&own.w===size.w&&own.h===size.h?z.key:'';
  return {x,size,stock};
 }).filter(b=>withStock||!b.stock);
}
/* Что ещё у поставщика (Held at supplier) и в пути по PO — в листах; блоки
   без числа листов в блоке остаются блоками. */
function invPurchaseWaiting(){
 const out=[];
 [true,false].forEach(held=>purWaitingRows(held).forEach(({l,b,replace})=>{
  if(!['glass','sheet'].includes(l.kind))return;
  const g=purGlassProduct(l),code=g?g.code:l.productCode,size=invSize(l.widthIn,l.heightIn);if(!code||!size||!invGlassCut(code))return;
  const qty=replace?b.replaceLeft:b.remaining,unit=purUnit(replace?b.replaceUnit:l.unit);if(qty==null||qty<=0)return;
  const per=purNumber(l.sheetsPerBlock),sheets=unit==='sheet'?qty:unit==='block'&&per!=null?qty*per:null;
  out.push({code,size,held,sheets:sheets||0,blocks:unit==='block'&&sheets==null?qty:0});
 }));
 return out;
}

/* ------------------------------ Строки ------------------------------ */
function invSheetRows(){
 const rows=new Map();
 const row=(code,size)=>{
  const key=invKey(code,size);
  if(!rows.has(key)){const g=glassProductByCode(code);rows.set(key,{key,code:g?g.code:String(code).toUpperCase(),name:g?g.name:'',mm:g?g.thicknessMm:null,w:size?size.w:0,h:size?size.h:0,
   received:0,cut:0,broken:0,adjust:0,reserved:0,batches:new Map(),enterSheets:0,held:0,heldBlocks:0,onOrder:0,onOrderBlocks:0,lastCount:null,min:null});}
  return rows.get(key);
 };
 /* Пустые строки — только у стекла «Kept in stock»; Pre-order появляется
    на складе с первым движением: приход, раскрой, резерв, заказ, пересчёт
    (владелец, 23.10.2026). */
 activeGlassProducts().filter(g=>g.cut!==false&&g.stocked).forEach(g=>invCatalogSizes(g.code).forEach(z=>row(g.code,z)));
 invReceiptLines().forEach(x=>{const r=row(x.code,x.size);r.received+=x.qty;if(x.issue==='Enter sheets')r.enterSheets++;});
 const scans=invCutScans(),cut=invCutSheets(scans);
 cut.forEach(s=>{if(!s.stock&&invGlassCut(s.glass))row(s.glass,invSize(s.w,s.h)).cut++;});
 invReservedSheets(invCutByPiece(scans)).forEach(s=>{const r=row(s.glass,s.size);r.reserved++;r.batches.set(s.batch,(r.batches.get(s.batch)||0)+1);});
 invBreaks().forEach(b=>{if(!b.x.undoneAt&&invGlassCut(b.x.glass))row(b.x.glass,b.size).broken++;});
 (DB.inventoryEvent||[]).filter(e=>INV_SHEET_KINDS.includes(e.kind)).forEach(e=>{const r=row(e.glass,invSize(e.w,e.h));r.adjust+=e.qty;if(e.kind==='count'&&(!r.lastCount||e.at>r.lastCount.at))r.lastCount=e;});
 Object.entries(DB.inventoryMin||{}).forEach(([key,n])=>{const [code,dim]=key.split('|'),[w,h]=dim.split('x');row(code,invSize(w,h)).min=n;});
 invPurchaseWaiting().forEach(x=>{const r=row(x.code,x.size);if(x.held){r.held+=x.sheets;r.heldBlocks+=x.blocks;}else{r.onOrder+=x.sheets;r.onOrderBlocks+=x.blocks;}});
 /* Ушедшее в архив (erp/archive): порезано и лопнуло — разницей на день ухода. */
 Object.entries(DB.inventoryArchived&&DB.inventoryArchived.sheets||{}).forEach(([key,x])=>{const [code,dim]=key.split('|'),[w,h]=String(dim).split('x');const r=row(code,dim==='?'?null:invSize(w,h));r.cut+=x.cut||0;r.broken+=x.broken||0;});
 return [...rows.values()].map(r=>{
  r.onRack=r.received-r.cut-r.broken+r.adjust;r.free=r.onRack-r.reserved;r.sizeMissing=!r.w;
  /* Минус и минимум видны раньше «Not counted» (аудит 25.10.2026, I-5). */
  r.status=r.sizeMissing?'Size missing':r.free<0?'Negative':r.min!=null&&r.free<r.min?'Below minimum':!r.lastCount?'Not counted':'OK';
  return r;
 }).sort((a,b)=>a.code.localeCompare(b.code)||b.w-a.w||b.h-a.h);
}
function invRowFind(key){return invSheetRows().find(r=>r.key===key)||null;}
/* Подсказка раскроя (PR 3): сколько листов батч ещё возьмёт с пирамиды и
   сколько свободно без него — «need 5 · free 2». Владелец, 14.10.2026:
   Build при нехватке только предупреждает. Ключ — размер «ДЛИНАxШИРИНА». */
function invBatchSheetHints(batch,glass){
 const out=new Map(),code=String(glass||'').toUpperCase();
 invSheetRows().forEach(r=>{if(r.code.toUpperCase()!==code||r.sizeMissing)return;const mine=r.batches.get(batch)||0;out.set(r.w+'x'+r.h,{need:mine,free:r.free+mine,counted:!!r.lastCount});});
 return out;
}

/* ------------------------------ Журнал ------------------------------
   Все движения листов. rack — сколько листов прибавилось (+) или ушло (−)
   с пирамиды; layout — листов в раскрое батча (Build ничего не снимает с
   пирамиды, он занимает листы). rackOnly — только то, что двигает
   пирамиду листов: без Build, расходников и кусков S- (отчёт Sheet moves;
   куски S- считают порезанные листы второй раз — на годе это половина
   времени). */
function invMoves(rackOnly){
 const out=[],add=(m,code,size)=>{const g=glassProductByCode(code);out.push(Object.assign({code:g?g.code:String(code).toUpperCase(),name:g?g.name:'',key:invKey(code,size),w:size?size.w:0,h:size?size.h:0,rack:null,layout:null,by:'',note:''},m));};
 invReceiptLines().forEach(x=>add({id:'GR|'+x.r.id+'|'+x.l.id,kind:'Receipt',ref:x.r.number,receipt:x.r.id,day:x.day,at:x.at,rack:x.issue?0:x.qty,by:x.r.receivedBy||x.r.createdBy,note:x.issue||[x.l.replacement?'Replacement':'',x.broken?(x.qty+x.broken)+' arrived · '+x.broken+' broken':''].filter(Boolean).join(' · ')},x.code,x.size));
 if(!rackOnly)(DB.cutPlan||[]).forEach(plan=>{
  if(!plan||plan.reset||!Array.isArray(plan.groups)||!glassBatchFind(plan.batch))return;
  plan.groups.forEach(g=>{if(!invGlassCut(g.glass))return;const by=new Map();
   g.sheets.forEach(s=>{const z=s.size||g.sheet||{},size=invPlanSize(z);if(!size||/^S-/.test(z.key||''))return;const k=size.w+'x'+size.h;if(!by.has(k))by.set(k,{size,n:0});by.get(k).n++;});
   by.forEach(({size,n})=>add({id:'B|'+plan.batch+'|'+g.glass+'|'+size.w+'x'+size.h,kind:'Build',ref:plan.batch,batch:plan.batch,day:salesListIsoDay(plan.at),at:plan.at||'',layout:n,note:n+' sheet'+(n===1?'':'s')+' in layout'},g.glass,size));
  });
 });
 invCutSheets().forEach(s=>{if(s.stock||!invGlassCut(s.glass))return;add({id:'C|'+s.id,kind:'Cut',ref:s.batch+' · sheet '+s.no,batch:s.batch,day:salesListIsoDay(s.at),at:s.at,rack:-1,by:s.by},s.glass,invSize(s.w,s.h));});
 invBreaks().forEach(({x,size})=>{if(!invGlassCut(x.glass))return;
  add({id:'SB|'+x.id,kind:'Sheet broke',ref:x.batch+' · sheet '+x.sheet,batch:x.batch,breakId:x.id,undone:!!x.undoneAt,day:salesListIsoDay(x.at),at:x.at,rack:-1,by:x.by},x.glass,size);
  if(x.undoneAt)add({id:'SBU|'+x.id,kind:'Undo sheet broke',ref:x.batch+' · sheet '+x.sheet,batch:x.batch,day:salesListIsoDay(x.undoneAt),at:x.undoneAt,rack:1,by:x.undoneBy},x.glass,size);
 });
 (DB.inventoryEvent||[]).filter(e=>INV_SHEET_KINDS.includes(e.kind)).forEach(e=>add({id:e.id,kind:e.kind==='count'?'Count':e.kind==='add'?'Add':'Write off',ref:'',day:salesListIsoDay(e.at),at:e.at,rack:e.qty,by:e.by,
  note:[e.kind==='count'?'Was '+e.before+' → '+e.after:'',e.reason,e.note].filter(Boolean).join(' · ')},e.glass,invSize(e.w,e.h)));
 /* Пересчёт расходников — в том же журнале, с причиной и заметкой. */
 if(!rackOnly&&typeof consCountMoves==='function')consCountMoves().forEach(m=>out.push(m));
 if(!rackOnly&&typeof invOffcutMoves==='function')invOffcutMoves().forEach(m=>out.push(m));
 /* Stock items (двери и другое, pcs): приёмка, отгрузка, пересчёт, + / −. */
 if(!rackOnly&&typeof sinvMoves==='function')sinvMoves().forEach(m=>out.push(m));
 /* Новые сверху; одно и то же время (Not found и Found в одну миллисекунду) —
    сверху то, что записано позже (тест журнала кусков падал через раз, 19.11.2026). */
 const order=new Map(out.map((m,i)=>[m,i]));
 return out.sort((a,b)=>String(b.at).localeCompare(String(a.at))||order.get(b)-order.get(a));
}

/* ------------------------------ Команды ------------------------------ */
/* Больше 10 000 листов в одной строке не бывает: вся инвентаризация — до
   10 000, обычно 1000–1700; приёмка — двух-, максимум трёхзначные (владелец,
   20.10.2026). Лишние цифры — отказ, а не тихо изменённое число (аудит INV04). */
const INV_SHEETS_MAX=10000;
function invWhole(v,label){
 const s=String(v==null?'':v).trim(),n=Number(s);
 if(!s||!Number.isInteger(n)||n<0)throw new Error(label+': enter a whole number, 0 or more.');
 if(n>INV_SHEETS_MAX)throw new Error(label+': up to 10,000.');
 return n;
}
/* Пересчёт: counts — {ключ: сколько насчитали}. Одна команда на все
   строки; разница с On rack в момент записи — встречная запись. */
/* Стекло без строки на складе (Pre-order без движения, другой лист):
   пересчёт заводит его с нуля. */
function invCountNewRow(key){
 const [code,dim]=String(key).split('|'),[w,h]=String(dim||'').split('x'),g=glassProductByCode(code),z=invSize(w,h);
 return g&&g.cut!==false&&z?{code:g.code,w:z.w,h:z.h,onRack:0,sizeMissing:false}:null;
}
/* why — {ключ: {reason, note}} строк пересчёта (erp/inventory/stock-reasons). */
function invCountSave(counts,why){
 return invPersist(()=>{
  const rows=new Map(invSheetRows().map(r=>[r.key,r])),now=new Date().toISOString(),actor=orderLogActor(),out=[];
  Object.entries(counts||{}).forEach(([key,v])=>{
   const r=rows.get(key)||invCountNewRow(key);if(!r||r.sizeMissing)throw new Error('Glass or sheet size not found. Reopen the count.');
   const n=invWhole(v,r.code+' '+invSizeText(r));
   /* «Было» — по этой копии: строку стекла сервер сверяет (реестр
      CLOUD_CHECK, erp/cloud-sync), второй пересчёт по старой копии —
      конфликт, а не вторая недостача (F09, как C13). */
   const e=Object.assign({id:salesUid('IE'),kind:'count',glass:r.code,w:r.w,h:r.h,qty:n-r.onRack,before:r.onRack,after:n},stockReasonOf(why&&why[key]),{at:now,by:actor.by,byId:actor.byId});
   DB.inventoryEvent.push(e);out.push(e);
  });
  if(!out.length)throw new Error('Enter at least one count.');
  return out;
 });
}
function invWriteOff(key,qty,reason,note){
 return invPersist(()=>{
  const r=invRowFind(key);if(!r||r.sizeMissing)throw new Error('Glass or sheet size not found.');
  const n=invWhole(qty,'Sheets');if(!n)throw new Error('Sheets: enter 1 or more.');
  if(!stockReasonsActive('remove').includes(stockReasonName(reason)))throw new Error('Choose a reason.');
  const actor=orderLogActor(),e={id:salesUid('IE'),kind:'writeoff',glass:r.code,w:r.w,h:r.h,qty:-n,before:null,after:null,reason,note:String(note||'').trim().slice(0,200),at:new Date().toISOString(),by:actor.by,byId:actor.byId};
  DB.inventoryEvent.push(e);return e;
 });
}
function invAdd(key,qty,reason,note){
 return invPersist(()=>{
  const r=invRowFind(key)||invCountNewRow(key);if(!r||r.sizeMissing)throw new Error('Glass or sheet size not found.');
  const n=invWhole(qty,'Sheets');if(!n)throw new Error('Sheets: enter 1 or more.');
  if(!stockReasonsActive('add').includes(stockReasonName(reason)))throw new Error('Choose a reason.');
  const actor=orderLogActor(),e={id:salesUid('IE'),kind:'add',glass:r.code,w:r.w,h:r.h,qty:n,before:null,after:null,reason,note:String(note||'').trim().slice(0,200),at:new Date().toISOString(),by:actor.by,byId:actor.byId};
  DB.inventoryEvent.push(e);return e;
 });
}
function invSetMin(key,v){
 return invPersist(()=>{
  const r=invRowFind(key);if(!r||r.sizeMissing)throw new Error('Glass or sheet size not found.');
  if(String(v==null?'':v).trim()===''){delete DB.inventoryMin[key];return null;}
  const n=invWhole(v,'Minimum');DB.inventoryMin[key]=n;return n;
 });
}
/* Undo Sheet broke: запись слома остаётся, рядом — кто и когда отменил;
   лист вернулся на пирамиду (владелец откладывал отмену слома до склада,
   02.10.2026). */
function invBreakUndo(id){
 return invPersist(()=>{
  const x=(DB.sheetBreak||[]).find(b=>b.id===id);if(!x)throw new Error('Sheet break not found.');
  if(x.undoneAt)throw new Error('Already undone.');
  const actor=orderLogActor();x.undoneAt=new Date().toISOString();x.undoneBy=actor.by;x.undoneById=actor.byId;return x;
 });
}

/* --------------------------- Хранение --------------------------- */
function invEventClean(e){
 const n=v=>v==null||v===''?null:Number(v);
 return {id:String(e.id),kind:e.kind,glass:String(e.glass).trim().toUpperCase(),w:cutGrid16(Math.max(+e.w,+e.h)),h:cutGrid16(Math.min(+e.w,+e.h)),qty:Number(e.qty),
  before:e.kind==='count'?n(e.before):null,after:e.kind==='count'?n(e.after):null,reason:String(e.reason||'').slice(0,80),note:String(e.note||'').slice(0,200),at:String(e.at),by:String(e.by||'').slice(0,80),byId:String(e.byId||'').slice(0,80),
  ...(INV_SHEET_KINDS.includes(e.kind)?{}:{offcut:e.offcut})};
}
function invEventValid(e){return !!(e&&typeof e==='object'&&!Array.isArray(e)&&typeof e.id==='string'&&e.id&&INV_EVENT_KINDS.includes(e.kind)&&(INV_SHEET_KINDS.includes(e.kind)||stockIdValid(e.offcut))&&typeof e.glass==='string'&&e.glass.trim()&&+e.w>0&&+e.h>0&&Number.isFinite(Number(e.qty))&&typeof e.at==='string'&&!Number.isNaN(Date.parse(e.at)));}
function invMinValid(k,v){return INV_KEY_RE.test(k)&&!k.endsWith('|?')&&Number.isInteger(v)&&v>=0;}
function normalizeInventory(){
 const ids=new Set();
 DB.inventoryEvent=(Array.isArray(DB.inventoryEvent)?DB.inventoryEvent:[]).filter(e=>invEventValid(e)&&!ids.has(e.id)&&(ids.add(e.id),true)).map(invEventClean);
 const src=DB.inventoryMin&&typeof DB.inventoryMin==='object'&&!Array.isArray(DB.inventoryMin)?DB.inventoryMin:{},min={};
 Object.keys(src).forEach(k=>{if(invMinValid(k,src[k]))min[k]=src[k];});DB.inventoryMin=min;
}
function validateInventoryPayload(src){
 if(Array.isArray(src.inventoryEvent)){const ids=new Set();src.inventoryEvent.forEach((e,i)=>{if(!invEventValid(e)||ids.has(e.id))throw new Error('Inventory journal row '+(i+1)+': invalid or duplicate record.');ids.add(e.id);});}
 if(src.inventoryMin!=null){
  if(typeof src.inventoryMin!=='object'||Array.isArray(src.inventoryMin))throw new Error('The "inventoryMin" field must be an object.');
  Object.keys(src.inventoryMin).forEach(k=>{if(!invMinValid(k,src.inventoryMin[k]))throw new Error('Inventory minimum "'+k+'": invalid.');});
 }
}
