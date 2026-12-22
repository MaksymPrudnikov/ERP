/* =====================================================================
   erp/shopfloor/skip  ·  skip-1.0
   Skip — ручной проход стекла по станциям из офиса. Владелец, 7 октября
   2026: «клиенты приходят в субботу и забирают заказ, когда никто не
   выдаёт пакинг слип… координатор говорит: приходил ABS и забрал этот
   заказ — его нужно скипнуть от cutting по выдали»; «максимально
   флексибл: клиент может забрать одно стекло из большого заказа»; «от
   создания заказа до выдачи полностью»; «в субботу стекло могут порезать
   со стока и выдать клиенту». Делают только админ (раздел Users) и
   акаунтинг (раздел Finance).
   Каждая отметка — настоящая запись журнала станций: manual, «Skip · кто»,
   общий actionId — «где стекло» остаётся правдой. Picked up / Delivered —
   PS самовывоза / доставки этим днём, выданный. SHIP — отправленный PS
   способом заказа, до подтверждения получения (владелец, 9 октября 2026).
   Undo снимает весь Skip разом.
   IN : заказ; выбор — строки с количеством, Glass ID / U-, товар со склада;
        куда (Picked up или станция); день; причина; кто забрал
   OUT: DB.skip {id, orderId, at, date, to, reason, receivedBy, by, byId,
        actionId, pieces, shipments, status, eventId, undoneAt, undoneBy}
   ===================================================================== */
DEFAULT.skip=[];
const SKIP_PICKUP='pickup',SKIP_DELIVERED='delivery';
function skipAllowed(){return typeof accessCan==='function'&&(accessCan('users')||accessCan('finance'));}
function skipFind(id){return (DB.skip||[]).find(s=>s&&s.id===id)||null;}
function skipCanOpen(o){return !!o&&!salesIsQuote(o)&&!salesIsDraft(o)&&!['closed','cancelled'].includes(o.status)&&!!salesRecord(o.id);}
/* Индексы на один расчёт: Skip смотрит на сотни стёкол заказа. */
function skipCtx(){
 const onPs=new Set();
 (DB.shipment||[]).filter(shippingActive).forEach(s=>s.items.forEach(i=>i.pieces.forEach(p=>onPs.add(p))));
 return Object.assign(stationScanCtx(),{onPs,used:new Set(),taken:new Map()});
}
/* Стекло, которое можно провести: живое, не уехало, не на другом PS. */
function skipPiece(id,ctx){
 const g=stationGlass(id,ctx.index,ctx.batches);if(!g||!g.c||g.c.missing||unitPieceCancelled(g)||ctx.onPs.has(id))return null;
 const p=stationPlace(g,ctx.scans.get(id)||[]);return p.broken||p.shipped?null:{id,g,p};
}
/* Свободные стёкла лайта строки, дальше всех прошедшие — первыми. */
function skipFree(o,l,key,ctx){
 const rec=glassPieceMap(o.id).get(key),ids=rec?rec.ids.concat(...Object.values(rec.extra||{})).filter(Boolean):[];
 return ids.map(id=>skipPiece(id,ctx)).filter(x=>x&&!ctx.used.has(x.id)).sort((a,b)=>b.p.far-a.p.far||a.id.localeCompare(b.id));
}
/* Начатые и завершённые сборки едут вместе. Склеенный LAM внутри IGU
   нельзя заново составить из первых свободных номеров его двух слоёв. */
function skipAssemblyPieces(id,ctx){
 const pieces=new Set([id]),asms=new Set();
 for(const p of pieces)(ctx.scans.get(p)||[]).forEach(s=>{
  if(!s.asm||asms.has(s.asm))return;asms.add(s.asm);
  const group=(DB.stationScan||[]).filter(x=>!x.undoneAt&&x.asm===s.asm);
  if(group.some(x=>(ctx.scans.get(x.piece)||[]).some(r=>r.broken)))return;
  group.forEach(x=>pieces.add(x.piece));
 });
 return [...pieces];
}
/* Юнит — стёкла всех лайтов (у ламината — обе плиты). Сначала собранные
   юниты, потом начатые сборки, потом — из отдельных стёкол. first — стекло,
   с которого юнит начинается (Glass ID из окна). */
function skipLineUnits(o,l,want,ctx,first){
 /* Не больше, чем штук в строке: стекла (с Recut) бывает больше, чем юнитов. */
 const ps=(DB.shipment||[]).filter(shippingActive).flatMap(s=>s.items).filter(i=>i.orderId===o.id&&i.lineId===l.id).length;
 want=Math.min(want,shippingLineQty(l)-ps-(ctx.taken.get(l.id)||0));
 const keys=stationLineKeys(o,l),units=[];if(!keys.length||want<1)return units;
 const mu=stationUnitMerge(o,l),take=u=>{u.pieces.forEach(id=>ctx.used.add(id));ctx.taken.set(l.id,(ctx.taken.get(l.id)||0)+1);units.push(u);};
 if(keys.length===1){
  (first?[first]:skipFree(o,l,keys[0],ctx)).some(x=>{if(units.length>=want)return true;take({lineId:l.id,pieces:[x.id]});return false;});
  return units;
 }
 /* Собранный юнит (U-) — целиком, если ни одно его стекло не уехало. */
 const whole=a=>{const ids=[...a.lites.values()];return ids.every(id=>!ctx.used.has(id)&&skipPiece(id,ctx))?{lineId:l.id,pieces:ids}:null;};
 const asms=mu?stationAsms(o,l,mu,ctx.index).filter(a=>a.complete&&!a.broken):[];
 const build=start=>{
  const u={lineId:l.id,pieces:[]},has=new Set(),add=x=>{
   const group=skipAssemblyPieces(x.id,ctx).filter(id=>!u.pieces.includes(id)).map(id=>skipPiece(id,ctx));
   if(group.some(y=>!y||ctx.used.has(y.id)||has.has(y.g.c.key)||!keys.includes(y.g.c.key)))return false;
   const picked=u.pieces.concat(group.map(y=>y.id)).map(id=>ctx.index.get(id));
   if(picked.some((a,i)=>picked.slice(i+1).some(b=>a.key===b.key||!stationDrawingFits(o,l,a,b))))return false;
   group.forEach(y=>{u.pieces.push(y.id);has.add(y.g.c.key);});return true;
  };
  if(start&&!add(start))return null;
  for(const k of keys){if(has.has(k))continue;if(!skipFree(o,l,k,ctx).some(add))return null;}
  return keys.every(k=>has.has(k))?u:null;
 };
 if(first){
  const a=asms.find(a=>[...a.lites.values()].includes(first.id)),u=a?whole(a):build(first);if(u)take(u);return units;
 }
 asms.forEach(a=>{if(units.length>=want)return;const u=whole(a);if(u)take(u);});
 while(units.length<want){const u=build(null);if(!u)break;take(u);}
 return units;
}
/* Выбор из окна → юниты. d.lines {lineId: число | 'all'}, d.codes — G-/U-. */
function skipPick(o,d,ctx){
 const units=[],problems=[];
 (d.codes||[]).map(c=>String(c||'').trim().toUpperCase()).filter(Boolean).forEach(code=>{
  const hit=glassLookup(code);if(!hit||hit.orderId!==o.id){problems.push(code+' is not in this order');return;}
  const l=(o.lines||[]).find(x=>x.id===hit.lineId);if(!l){problems.push(code+' is not in this order');return;}
  if(hit.kind==='unit'){
   const mu=stationUnitMerge(o,l),a=mu&&stationAsms(o,l,mu,ctx.index).find(x=>x.unit===hit.unit&&!x.broken);
   const ids=a?[...a.lites.values()]:[];if(!ids.length||ids.some(id=>ctx.used.has(id)||!skipPiece(id,ctx))){problems.push(code+' is not assembled or already shipped');return;}
   const got=skipLineUnits(o,l,1,ctx,skipPiece(ids[0],ctx));
   if(!got.length){problems.push(code+': no units left to skip');return;}
   units.push(...got);return;
  }
  const x=!ctx.used.has(code)&&skipPiece(code,ctx);if(!x){problems.push(code+' is shipped, broken or already picked');return;}
  const got=skipLineUnits(o,l,1,ctx,x);if(!got.length){problems.push(code+': its other lites are not available');return;}
  units.push(...got);
 });
 (o.lines||[]).forEach((l,i)=>{
  const v=d.lines&&d.lines[l.id];if(v==null||v===''||v===0)return;
  const want=v==='all'?Infinity:Math.floor(+v);if(!(want>0)){problems.push('Line '+(i+1)+': check the quantity');return;}
  const got=skipLineUnits(o,l,want,ctx);
  if(want!==Infinity&&got.length<want)problems.push('Line '+(i+1)+': only '+got.length+' of '+want+' can be skipped');
  units.push(...got);
 });
 return {units,problems};
}
/* Сколько юнитов строки ещё можно провести — для окна. */
function skipLineLeft(o,l){return skipLineUnits(o,l,Infinity,skipCtx()).length;}
/* Сборка на станции слияния: стекло встаёт к стёклам своего юнита. */
function skipWantAsm(u,g,station){
 const keys=stationAssemblyKeys(g,station),index=stationPieceIndex();
 for(const id of u.pieces){
  if(id===g.id)continue;
  const s=stationScansFor(id).find(x=>x.station===station&&x.asm&&!x.unit&&!x.joined),h=s&&index.get(id);
  if(h&&keys.includes(h.key))return s.asm;
 }
 return 'new';
}
/* Ручные отметки: по шагу маршрута за проход, пока стекло не дошло до
   target включительно. Сборка ждёт своих стёкол — следующий проход. */
function skipRecord(units,target,at,who,skip,ctx){
 const lam=salesRouteStationOf('lamination','LAM');
 for(let pass=0;pass<200;pass++){
  let moved=false;
  units.forEach(u=>u.pieces.forEach(id=>{
   const g=stationGlass(id,ctx.index,ctx.batches);if(!g||!g.c)return;const scans=ctx.scans.get(id)||[],p=stationPlace(g,scans);
   if(p.broken||p.shipped||!p.waiting||p.assembling)return;
   const ti=p.route.lastIndexOf(target),wi=p.route.indexOf(p.waiting,p.far+1);if(ti<0||wi<0||wi>ti)return;
   const st=p.waiting,mu=stationUnitMerge(g.o,g.l),merge=st===mu||st===lam&&!!g.c.ply;
   const rec=stationRecordCommand(st,{kind:'ok',code:id,g},who,{deferTouch:true,manual:true,now:at,actionId:skip.actionId||undefined,asm:merge?skipWantAsm(u,g,st):undefined,scans,noSync:true});
   if(!rec)throw new Error('Skip was not recorded.');
   stationScanCtxAdd(ctx,rec);
   if(!skip.actionId)skip.actionId=rec.actionId;moved=true;
  }));
  if(!moved)break;
 }
 const stuck=units.filter(u=>u.pieces.some(id=>{const g=stationGlass(id,ctx.index,ctx.batches),p=g&&stationPlace(g,ctx.scans.get(id)||[]);if(!p||p.broken)return true;const ti=p.route.lastIndexOf(target);return ti>=0&&!p.shipped&&p.far<ti;}));
 if(stuck.length)throw new Error(shippingCount(stuck.length,'unit')+' could not be moved to '+target+'.');
}
function skipAt(date){return date===finToday()?new Date().toISOString():new Date(date+'T12:00:00').toISOString();}
/* d: {orderId, lines, codes, extras {extraId: qty}, to, date, reason, receivedBy}. */
function skipRun(d){
 if(!skipAllowed())return {error:'Only Users or Finance can skip.'};
 const out=storageCommand(()=>stationBulk(()=>skipCommand(d)));
 return out.ok?out.value:{error:out.error};
}
function skipCommand(d){
 const o=salesRecord(d&&d.orderId);shippingAssert(skipCanOpen(o),'Skip is not available for this order.');
 const date=String(d.date||finToday());shippingAssert(shippingDateValid(date)&&date<=finToday(),'Check the date.');
 const stations=shippingStations(),to=!d.to?SKIP_PICKUP:[SKIP_PICKUP,SKIP_DELIVERED].includes(d.to)?d.to:sfCode(d.to),dispatch=[SKIP_PICKUP,SKIP_DELIVERED,stations.ship].includes(to),target=dispatch?stations.ready:to;
 shippingAssert(target&&(DB.station||[]).some(s=>s.code===target),'Choose where to skip to.');
 const ctx=skipCtx(),pick=skipPick(o,d,ctx),extras=Object.keys(d.extras||{}).map(extraId=>({orderId:o.id,extraId,qty:Math.floor(+d.extras[extraId])})).filter(x=>x.qty>0);
 shippingAssert(!pick.problems.length,pick.problems.join('. ')+'.');
 shippingAssert(pick.units.length||dispatch&&extras.length,'Choose what to skip.');
 shippingAssert(!extras.length||dispatch,'Stock items can only be shipped or received.');
 const offRoute=pick.units.flatMap(u=>u.pieces).find(id=>!stationPlace(stationGlass(id,ctx.index,ctx.batches),ctx.scans.get(id)||[]).route.includes(target));
 shippingAssert(!offRoute,'Glass '+(offRoute||'')+' does not pass '+target+'. Choose a station on its route.');
 /* Skip есть всегда (владелец, 8.10.2026: «никаких ограничений… человеческий
    фактор в действии»): ни Hold, ни поздний скан его не останавливают. День —
    выбранный; время — после последнего скана этого стекла в тот же день
    (в субботу порезали из стока в 15:00 и сразу отдали), чтобы «где стекло»
    шло по порядку. */
 const pieces=pick.units.flatMap(u=>u.pieces);let at=skipAt(date);
 pieces.forEach(id=>(ctx.scans.get(id)||[]).forEach(s=>{if(String(s.at)>=at&&finLocalDate(s.at)===date)at=new Date(Date.parse(s.at)+1000).toISOString();}));
 const actor=orderLogActor(),who={id:actor.byId,name:('Skip · '+(actor.by||'Office')).slice(0,80)};
 const skip={id:salesUid('SK'),orderId:o.id,at:new Date().toISOString(),date,to,reason:String(d.reason||'').trim().slice(0,200),receivedBy:String(d.receivedBy||'').trim().slice(0,100),
  by:actor.by||'',byId:actor.byId||'',actionId:'',pieces,shipments:[],status:o.status,eventId:'',undoneAt:'',undoneBy:''};
 /* «От создания заказа»: Skip сам себе Verify. */
 if(o.status==='new'){o.productionUnbatchVerify=false;o.status='verified';o.statusDates=Object.assign({},o.statusDates,{verified:at});salesSyncRecordLifecycle(o);}
 skipRecord(pick.units,target,at,who,skip,ctx);
 shippingAssert(dispatch||!!skip.actionId,'The selected glass has already passed '+target+'.');
 if(dispatch){
  /* Hold заказа, строк и юнитов не мешает выдаче Skip: снят на время
     выдачи и возвращён тем же (Undo Skip его не трогает). */
  const holds={o:o.onHold,lines:(o.lines||[]).map(l=>[l,l.onHold,l.heldUnits])};
  o.onHold=false;(o.lines||[]).forEach(l=>{l.onHold=false;if(l.heldUnits)l.heldUnits=[];});
  const sel=new Set(pieces),items=shippingAvailable(o).filter(i=>i.pieces.length&&i.pieces.every(p=>sel.has(p))).map(shippingItem);
  shippingAssert(items.length===pick.units.length,'Some units are not ready to ship.');
  const method=to===SKIP_PICKUP?'pickup':to===SKIP_DELIVERED?'delivery':o.delivery==='delivery'?'delivery':'pickup';
  const shipTo=method==='delivery'?(d.shipTo||shippingDefaultAddress(salesFindCustomer(o.customerId))):{};
  const made=shippingCreate({customerId:o.customerId,method,shipTo,date,items,extras,note:('Skip'+(skip.reason?' · '+skip.reason:'')).slice(0,1000)});shippingAssert(made.ok,made.error);
  const s=made.value;s.skip=skip.id;skip.shipments.push(s.id);
  const sent=shippingMarkShipped(s.id,undefined,at);shippingAssert(sent.ok,sent.error);
  /* Отметки SHIP этого PS — тоже Skip, а не скан у ворот. */
  (s.scanIds||[]).forEach(sid=>{const r=(DB.stationScan||[]).find(x=>x.id===sid);if(r)r.by=who.name;});
  if(to!==stations.ship){const got=shippingMarkDelivered(s.id,skip.receivedBy,date);shippingAssert(got.ok,got.error);}
  /* Выданный юнит больше не на Hold: полоса оставалась, и Cancel units отменял уже отданное (аудит 22.12.2026, №8). Undo Skip
     возвращает и этот Hold (skip.held). */
  o.onHold=holds.o;holds.lines.forEach(([l,h,u])=>{l.onHold=h;if(!u)return;const out=u.filter(x=>x.pieces.some(p=>sel.has(p))),rest=u.filter(x=>!out.includes(x));if(out.length)(skip.held=skip.held||[]).push({lineId:l.id,units:out});if(rest.length)l.heldUnits=rest;else delete l.heldUnits;});
 }
 shippingSyncOrder(o,at);
 const ps=skip.shipments.map(id=>shippingFind(id)).filter(Boolean).map(s=>s.number);
 const e=orderLogPush(o,'Skipped',[pieces.length+' glass','→ '+(to===SKIP_PICKUP?'Picked up':to===SKIP_DELIVERED?'Delivered':to),date,skip.reason,skip.receivedBy?'by '+skip.receivedBy:'',ps.join(', ')].filter(Boolean).join(' · '));
 skip.eventId=e?e.id:'';
 (DB.skip||(DB.skip=[])).push(skip);
 return skip;
}
/* Undo — весь Skip разом: его PS назад (выдан → отгружен → отменён), его
   отметки станций сняты, заказ — в прежний статус, если он был New. */
function skipUndo(id){
 if(!skipAllowed())return {error:'Only Users or Finance can undo a skip.'};
 const out=storageCommand(()=>skipUndoCommand(id));
 return out.ok?out.value:{error:out.error};
}
function skipUndoCommand(id){
 const k=skipFind(id);shippingAssert(k&&!k.undoneAt,'Skip not found.');
 shippingAssert(!productionUnbatchSkipPieces(k).length,'This skip was corrected by Unbatch. Use Skip to move the glass forward.');
 const o=salesRecord(k.orderId);shippingAssert(o,'Order not found.');
 const group=(DB.stationScan||[]).filter(s=>k.actionId&&s.actionId===k.actionId&&!s.undoneAt),own=new Set(group.map(s=>s.id));
 k.shipments.forEach(sid=>{const s=shippingFind(sid);if(s)(s.scanIds||[]).forEach(id=>own.add(id));});
 /* День Skip может быть прошлым. Зависимость — порядок записи SC, а не
    выбранная дата. Собственные сканы выдачи снимаются вместе с этим Skip. */
 const later=group.find(r=>stationScansFor(r.piece).some(s=>!own.has(s.id)&&stationScanOrder(s,r)>0));
 const reserved=(DB.shipment||[]).find(s=>shippingActive(s)&&!k.shipments.includes(s.id)&&s.items.some(i=>i.pieces.some(p=>k.pieces.includes(p))));
 shippingAssert(!later,'Glass '+(later?later.piece:'')+' has moved on. Undo the later scans first.');
 shippingAssert(!reserved,'Glass is on a packing slip. Cancel the packing slip before Undo.');
 k.shipments.slice().reverse().forEach(sid=>{
  const s=shippingFind(sid);if(!s||s.status==='cancelled')return;
  [['delivered','receipt'],['shipped','dispatch'],['planned','cancel']].forEach(([st,action])=>{if(s.status!==st)return;const r=shippingRevert(s.id,action);shippingAssert(r.ok,r.error);});
 });
 const now=new Date().toISOString(),cut=stationCutCode(),who=orderLogActor();
 group.forEach(r=>{
  r.undoneAt=now;r.undoneBy=('Undo skip · '+(who.by||'Office')).slice(0,80);stationAsmReopen(r);
  if(r.station===cut&&!stationScansFor(r.piece).some(s=>s.station===cut)){
   const e=stationBatchIndex().get(r.piece);
   if(e&&e.item.cutStartedAt===r.at){e.item.cutStartedAt='';const oo=salesRecord(e.part.orderId),l=oo&&(oo.lines||[]).find(x=>x.id===e.part.lineId);if(oo&&l)glassBatchSyncLine(oo,l);}
  }
 });
 (k.held||[]).forEach(h=>{const l=(o.lines||[]).find(x=>x.id===h.lineId);if(l)l.heldUnits=(l.heldUnits||[]).concat(h.units);});
 shippingSyncOrder(o,now,{reopen:true});
 if(k.status==='new'&&o.status==='verified'){o.status='new';o.statusDates={new:(o.statusDates||{}).new||o.createdAt||now};o.updatedAt=now;salesSyncRecordLifecycle(o);}
 k.undoneAt=now;k.undoneBy=who.by||'Office';
 orderLogPush(o,'Skip undone',[shippingCount(group.length,'mark'),k.date].join(' · '));
 return k;
}
function normalizeSkips(){
 if(!Array.isArray(DB.skip))DB.skip=[];
 const ids=new Set(),s=v=>typeof v==='string'?v:'';
 DB.skip=DB.skip.filter(k=>k&&typeof k==='object'&&salesRefId(k.id)&&!ids.has(k.id)&&salesRefId(k.orderId)&&(ids.add(k.id),true)).map(k=>({id:k.id,orderId:k.orderId,at:s(k.at),date:s(k.date),to:s(k.to)||SKIP_PICKUP,reason:s(k.reason).slice(0,200),receivedBy:s(k.receivedBy).slice(0,100),
  by:s(k.by).slice(0,80),byId:s(k.byId),actionId:STATION_SCAN_ID_RE.test(s(k.actionId))?k.actionId:'',pieces:(Array.isArray(k.pieces)?k.pieces:[]).filter(glassPieceValid),shipments:(Array.isArray(k.shipments)?k.shipments:[]).filter(salesRefId),
  status:s(k.status),eventId:s(k.eventId),undoneAt:s(k.undoneAt),undoneBy:s(k.undoneBy).slice(0,80),...(Array.isArray(k.held)&&k.held.length?{held:k.held}:{})}));
}
function validateSkipPayload(src){
 if(src.skip==null)return;
 if(!Array.isArray(src.skip))throw new Error('The "skip" field must be an array.');
 const ids=new Set();src.skip.forEach(k=>{if(!k||typeof k!=='object'||!salesRefId(k.id)||ids.has(k.id)||!salesRefId(k.orderId))throw new Error('Invalid skip record.');ids.add(k.id);});
}
