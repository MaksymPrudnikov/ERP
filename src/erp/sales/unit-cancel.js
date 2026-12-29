/* =====================================================================
   erp/sales/unit-cancel  ·  Hold и Cancel отдельных юнитов позиции (Shipping PR 5, 6.10.2026)
   Hold units и Cancel units: клиент отказывается от части позиции.
   IN : заказ и строка в цеху · журнал сканов · цена строки (line-metrics)
   OUT: line.heldUnits [{id, pieces, at, reason}] · line.cancelledUnits (число)
        · o.cancellations [{id, at, by, lineId, reason, units:[{pieces, stage,
        heldAt, charge, glass, takenPs?, off?}], charge, chargeOverride}]
   Владелец, 5.10.2026: «линия 1 имеет 21 панель, клиент спустя 2 дня говорит:
   я не хочу 6 из них… за те, что только порезались, чарджим только за стекло
   и тот сервис, который был проделан; если стекло было закалено — он платит за
   весь путь и закалку; если это IGU — не платит за распорку и силикон».
   Не порезано — $0, и за стекло тоже. Цена — по работе ДО Hold: клиент сказал
   «стоп» во вторник, порезали в среду — платим мы.
   Какие юниты — выбирает система: непорезанные, потом те, что прошли меньше
   работ, закалённые, собранные — последними.
   qty строки не меняется и номера стёкол не перекладываются: заказано =
   qty − cancelledUnits. Юнит здесь — набор стёкол: собранный на станции
   слияния — как собран, несобранные лайты — по одному на лайт, от наименее
   продвинутых.
   ===================================================================== */
function unitAssert(ok,message){if(!ok)throw new Error(message);}
function unitCancelled(l){return Number.isSafeInteger(l&&l.cancelledUnits)&&l.cancelledUnits>0?l.cancelledUnits:0;}
function unitHeldSet(l){const s=new Set();(l&&l.heldUnits||[]).forEach(h=>(h.pieces||[]).forEach(p=>s.add(p)));return s;}
function unitCancelledSet(o){const s=new Set();(o&&o.cancellations||[]).forEach(c=>(c.units||[]).forEach(u=>(u.pieces||[]).forEach(p=>s.add(p))));return s;}
/* Стекло на станции: на Hold (возвращает запись) / отменено. */
function unitPieceHold(g){return g&&g.l&&(g.l.heldUnits||[]).find(h=>h.pieces.includes(g.id))||null;}
function unitPieceCancelled(g){return !!g&&!!g.o&&(g.o.cancellations||[]).some(c=>c.units.some(u=>u.pieces.includes(g.id)));}
/* Юниты строки, уже стоящие в накладной или отгруженные, и их стёкла. */
function unitOnPs(o,l){const items=(DB.shipment||[]).filter(shippingActive).flatMap(s=>s.items).filter(i=>i.orderId===o.id&&i.lineId===l.id);return {n:items.length,pieces:new Set(items.flatMap(i=>i.pieces))};}
/* Сколько юнитов ещё можно остановить или отменить: заказано − отменено − в накладных. Стёкол бывает больше (Recut из заказа,
   новое вместо разбитого) — юнитов от этого не прибавилось: отменяли лишний, и клиент платил за 1 из 2 полученных (аудит
   22.12.2026, №8). */
function unitLeft(o,l){return Math.max(0,shippingLineQty(l)-unitOnPs(o,l).n);}
/* Юниты на Hold, которые ещё здесь: выданные через Skip — уже нет. */
function unitHeldHere(o,l){const ps=unitOnPs(o,l).pieces;return (l.heldUnits||[]).filter(h=>!h.pieces.some(p=>ps.has(p)));}
function unitHeatStations(){return [salesRouteStationOf('tempering','HEAT'),salesRouteStationOf('heat_strengthening','HEAT')];}
const UNIT_STAGES=['uncut','cut','tempered','assembled'];
const UNIT_STAGE_LABEL={uncut:'Not cut',cut:'Cut',tempered:'Tempered',assembled:'Assembled'};
/* Свободные юниты строки — те, что ещё можно остановить или отменить: не
   отгружены, не в PS, не отменены и не на Hold. Порядок — решение 15.
   Стёкла на Hold в подбор пар не идут: иначе остановленный лайт вставал в
   пару к непорезанному соседу, и тот пропадал из выбора (найдено прогоном
   полного пути 6.10.2026 — вместо непорезанного юнита отменялся порезанный). */
function unitList(o,l){
 const comps=glassBatchComponents(o,l).filter(c=>!c.missing),map=glassPieceMap(o.id),index=stationPieceIndex(),batches=stationBatchIndex(),heat=unitHeatStations(),held=unitHeldSet(l);
 const gone=unitCancelledSet(o),onPs=unitOnPs(o,l).pieces;
 const far=new Map(),live=id=>{
  if(!id||gone.has(id)||onPs.has(id)||held.has(id))return false;const g=stationGlass(id,index,batches);if(!g)return false;
  const p=stationPlace(g);if(p.broken||p.shipped)return false;far.set(id,p.far);return true;
 };
 const mu=stationUnitMerge(o,l),units=[],used=new Set();
 if(mu)stationAsms(o,l,mu,index).filter(a=>a.complete&&!a.broken).forEach(a=>{const pieces=[...a.lites.values()];pieces.forEach(p=>used.add(p));if(pieces.every(live))units.push({pieces,assembled:true});});
 /* Плиты, склеенные на LAM, — одно стекло: пакет с ламинатом брал по одной плите от двух склеенных, и в брак уходили оба (аудит 28.12.2026, Ц4). */
 const lam=salesRouteStationOf('lamination','LAM'),glued=lam&&mu!==lam&&comps.some(c=>c.ply)?stationAsms(o,l,lam,index).filter(a=>a.complete&&!a.broken).map(a=>[...a.lites.values()]).filter(ps=>ps.every(p=>!used.has(p)&&live(p))):[];
 glued.forEach(ps=>ps.forEach(p=>used.add(p)));
 const pools=[...new Set(comps.map(c=>c.index))].map(index_=>{
  const mine=comps.filter(c=>c.index===index_),keys=new Set(mine.map(c=>c.key)),top=ps=>Math.max(...ps.map(p=>far.get(p)));
  const loose=mine.map(c=>{const rec=map.get(c.key),ids=rec?rec.ids.concat(...Object.values(rec.extra||{})).filter(Boolean):[];return ids.filter(id=>!used.has(id)&&live(id)).sort((a,b)=>far.get(a)-far.get(b)||a.localeCompare(b));});
  const rows=glued.filter(ps=>keys.has((index.get(ps[0])||{}).key));for(let k=0,n=Math.max(0,...loose.map(p=>p.length));k<n;k++)rows.push(loose.map(p=>p[k]).filter(Boolean));
  return rows.sort((a,b)=>top(a)-top(b)||a[0].localeCompare(b[0]));
 });
 for(let k=0,n=Math.max(0,...pools.map(p=>p.length));k<n;k++){const pieces=pools.flatMap(p=>p[k]||[]);if(pieces.length)units.push({pieces,assembled:false});}
 units.forEach(u=>{
  const st=u.pieces.map(p=>{const sc=stationScansFor(p);return {n:sc.length,t:sc.some(s=>heat.includes(s.station))};});
  u.stage=u.assembled?'assembled':st.some(x=>x.t)?'tempered':st.some(x=>x.n)?'cut':'uncut';u.work=st.reduce((n,x)=>n+x.n,0);
 });
 return units.sort((a,b)=>UNIT_STAGES.indexOf(a.stage)-UNIT_STAGES.indexOf(b.stage)||a.work-b.work||a.pieces[0].localeCompare(b.pieces[0])).slice(0,Math.max(0,unitLeft(o,l)-unitHeldHere(o,l).length));
}
/* Станция работы строки по ключу её начисления. Пусто — неизвестна: такую
   работу считаем только у закалённого или собранного стекла (в пользу клиента). */
function unitRowStation(row,l,merge){
 const p=String(row&&row.key||'').split(':');
 /* «+ Add service» из Data: станция — из карточки работы, как в маршруте (salesExtraServiceRoute). Раньше её не знали: сделанный
    Clamp не брали, а Sandblast закалённого брали до самого Sandblast (аудит 28.12.2026, №7). Разовый сервис станции не имеет. */
 if(p[0]==='EXTRA'){const id=salesExtraIdOfKey(row.key),x=(l&&l.extraServices||[]).find(x=>x.id===id),w=x&&salesExtraServiceRate(x);return !w||!w.station?'':w.afterMerge&&merge?merge:w.station;}
 if(p[0]==='EDGE')return salesRouteStationOf(p[1],'');
 if(p[0]==='MI')return p[1]==='hole'?salesRouteStationOf('hole:'+p[2],''):salesHardwareStation(p[1]);
 if(p[0]==='FEATURE')return salesFeatureStation(salesFeatureWorkId(p[1]));
 if(p[0]==='HEATSOAK')return salesRouteStationOf('heat_soak','');
 return '';
}
/* Сколько стоит отменить юнит: работа по сканам до at. charge null — цена
   строки неполная, сумму вводит продавец. */
function unitCharge(o,l,u,at){
 const p=salesLineCommercialPrice(l,o),heat=unitHeatStations(),index=stationPieceIndex(),comps=glassBatchComponents(o,l).filter(c=>!c.missing);
 const seen=u.pieces.map(id=>{const all=stationScansFor(id),before=all.filter(s=>!at||s.at<=at);return {id,c:comps.find(c=>c.key===(index.get(id)||{}).key)||null,scans:before,after:all.length>before.length,tempered:before.some(s=>heat.includes(s.station))};});
 const after=seen.some(x=>x.after),mu=stationUnitMerge(o,l),joined=!!mu&&seen.length>0&&seen.every(x=>x.scans.some(s=>s.station===mu&&s.unit));
 const stage=joined?'assembled':seen.some(x=>x.tempered)?'tempered':seen.some(x=>x.scans.length)?'cut':'uncut';
 if(stage==='uncut')return {stage,after,charge:0,glass:0,works:0};
 if(!p.complete)return {stage,after,charge:null,glass:null,works:null};
 if(joined)return {stage,after,charge:p.unit,glass:null,works:null};
 /* Стекло: порезано — цена отожжённого, прошло печь — цена закалённого. */
 /* Количество — из строки материала этого лайта в цене заказа: единица продажи карточки (ft², m², штука, вес), минимум площади и
    минимальная сумма. Раньше любую ставку умножали на ft²: стекло за m² при отмене стоило в 10 раз дороже, за штуку — в 20, а
    минимальная сумма терялась (аудит 28.12.2026, №6). Строки плиты нет (цена ламината руками) — по карточке стекла. */
 const matRows=c=>(p.materialRows||[]).filter(r=>r.pane===c.index);
 const amount=(c,g,rate)=>{
  const row=matRows(c).find(r=>c.ply?r.ply===c.ply:!r.ply),rules=row&&!row.table||!g?{unit:'sqft',minCharge:null}:salesItemSaleRules('glassProduct',g,undefined,o);
  const qty=row?row.qty:salesSaleQty(rules,p.areas,null);return qty==null?null:rules.minCharge!=null&&rate*qty<rules.minCharge?rules.minCharge:rate*qty;
 };
 const put=v=>{if(v==null)known=false;else glass+=v;};
 const money=v=>v==null?null:+v,lam=salesRouteStationOf('lamination','LAM'),glued=new Set();let glass=0,known=true;
 seen.forEach(x=>{
  if(!x.c||!x.scans.length)return;const spec=x.c.spec||{},g=glassProductById(spec.glassProductId);
  /* Плиты уже склеены — лайт идёт целиком, с плёнкой. */
  if(x.c.ply){const plies=seen.filter(y=>y.c&&y.c.paneId===x.c.paneId);
   if(plies.length>1&&plies.every(y=>y.scans.some(s=>s.station===lam&&s.joined))){if(glued.has(x.c.paneId))return;glued.add(x.c.paneId);const list=matRows(x.c);put(!list.length||list.some(r=>r.price==null||r.amount==null)?null:list.reduce((n,r)=>n+r.amount,0));return;}}
  const full=x.c.ply?salesPlyPrice(spec,o):(x.c.pane.priceOverride!=null?x.c.pane.priceOverride:salesPaneCatalogPrice(x.c.pane,o));
  /* Цена ft² лайта, поставленная руками, — она и есть (владелец, 22.12.2026: «проставили 5 долларов за сквер фит… он отменил —
     считать по 5 долларов»). Закалка заказана, но ещё не сделана — за неё не платят (5.10.2026): по отожжённому, не дороже
     цены лайта в заказе. Стекло «только закалённым» (Q, VT) порезано — полная цена: «это специальное стекло и оно не может уже
     по факту быть использованным» (22.12.2026). */
  const ht=mdById('heatTreatment',spec.heatTreatmentId),asIs=glassNeedsFurnace(g)||!x.c.ply&&x.c.pane.priceOverride!=null&&(!ht||ht.code==='AN'),an=g?salesGlassSalePrice(g,false,o):null,rate=x.tempered||asIs||full==null?money(full):money(an!=null?Math.min(an,full):full);
  put(rate==null?null:amount(x.c,g,rate));
 });
 if(!known)return {stage,after,charge:null,glass:null,works:null};
 /* Работы строки — доля стёкол юнита, прошедших станцию этой работы до at. */
 let works=0;const allTempered=seen.every(x=>x.tempered);
 /* Доля — от стёкол, которые на эту станцию идут: Sandblast одного стекла юнита сделан — работа сделана вся, а не половина
    (22.12.2026). */
 const goes=(x,station)=>{const g=stationGlass(x.id);return !g||!g.c||stationRouteOf(g).codes.includes(station);};
 /* Чья это работа, говорит маршрут (repRowShares): Full на #1 и Pattern на #4 — два стекла одной станции, и скан первого брал половину
    обеих работ (аудит 28.12.2026, А6). Станция в маршруте дважды — засчитан тот заход, в котором эта работа. */
 const lw=repLineWork(o,l,l,'');
 const share=(row,station)=>{
  if(!station)return allTempered?1:0;if(station===mu)return 0;
  const by=repRowShares(row,l,lw,station),at=x=>x.scans.filter(s=>s.station===station);
  if(!by)return seen.filter(x=>at(x).length).length/(seen.filter(x=>goes(x,station)).length||seen.length);
  return seen.reduce((n,x)=>n+(x.c&&at(x).some(s=>repVisitDoes(lw,x.c.key,station,s.step,by.work))?by.get(x.c.key)||0:0),0);
 };
 salesLineChargeRows(l,o).forEach(row=>{
  const rate=salesChargePricingState(l,row,o).effectiveRate;if(rate==null)return;
  works+=salesChargeUnitAmount(row,rate)*share(row,unitRowStation(row,l,mu));
 });
 const base=salesMoney(glass+works);let running=base;
 (p.manual?p.computedAdjustments:p.adjustments).forEach(a=>{running=salesMoney(running+salesMoney((a.onTop?running:base)*a.percent/100));});
 /* Цена всего юнита руками действует и на отмену, в той же доле: −50 % на юнит — −50 % за порезанный (22.12.2026, №16: порезанный
    выходил дороже готового). */
 const k=p.manual&&p.computedUnit>0?p.unit/p.computedUnit:1;
 return {stage,after,charge:k===1?running:salesMoney(running*k),glass:salesMoney(glass),works:salesMoney(works)};
}
function unitLine(orderId,lineId){
 const o=salesRecord(orderId),l=o&&(o.lines||[]).find(x=>x.id===lineId);
 unitAssert(o&&l&&!salesIsQuote(o)&&!['closed','cancelled'].includes(o.status),'This order cannot change.');return {o,l};
}
function unitLineNo(o,l){return 'line '+(o.lines.indexOf(l)+1);}
function unitHoldable(o,l){return unitList(o,l);}
function unitHold(orderId,lineId,count,reason){return storageCommand(()=>{
 const {o,l}=unitLine(orderId,lineId),n=+count,why=String(reason||'').trim().slice(0,200);
 unitAssert(Number.isInteger(n)||!(n>0),'Whole units only.');unitAssert(Number.isSafeInteger(n)&&n>0,'Enter how many units.');unitAssert(why,'Enter a reason for the hold.');
 const free=unitHoldable(o,l);unitAssert(n<=free.length,free.length?'Only '+shippingCount(free.length,'unit')+' can be held.':'No units left to hold.');
 const now=new Date().toISOString(),picked=free.slice(0,n);l.heldUnits=(l.heldUnits||[]).concat(picked.map(u=>({id:salesUid('HU'),pieces:u.pieces.slice(),at:now,reason:why})));
 /* Непорезанное стекло уходит с батча, как при отмене: раскрой батча
    подсвечен, офис пересобирает; после Release стекло снова ждёт батча
    (владелец, 6.10.2026: «должны были найти батч и убрать стекло с
    оптимизации»). */
 glassBatchCancelPieces(picked.flatMap(u=>u.pieces),now,'On hold');
 o.updatedAt=now;orderLogPush(o,'Units on hold',unitLineNo(o,l)+' · '+shippingCount(n,'unit')+' · '+why);shippingSyncOrder(o,now);salesSyncRecordLifecycle(o);return l;
});}
function unitRelease(orderId,lineId){return storageCommand(()=>{
 const {o,l}=unitLine(orderId,lineId),n=(l.heldUnits||[]).length;unitAssert(n,'No units on hold.');
 const now=new Date().toISOString();delete l.heldUnits;o.updatedAt=now;orderLogPush(o,'Hold released',unitLineNo(o,l)+' · '+shippingCount(n,'unit'));shippingSyncOrder(o,now);salesSyncRecordLifecycle(o);return l;
});}
/* Где стекло юнита сейчас — по всем сканам. stage у отмены — работа ДО Hold
   (за неё платит клиент); стекло, порезанное после Hold, клиенту $0, но
   оно есть, и его судьбу выбирают так же (аудит Shipping, 6.10.2026). */
function unitStageNow(o,l,pieces){
 const heat=unitHeatStations(),mu=stationUnitMerge(o,l),sc=pieces.map(p=>stationScansFor(p));
 return mu&&sc.length&&sc.every(x=>x.some(s=>s.station===mu&&s.unit))?'assembled':sc.some(x=>x.some(s=>heat.includes(s.station)))?'tempered':sc.some(x=>x.length)?'cut':'uncut';
}
/* Что будет отменено: сначала юниты на Hold (цена — по их времени Hold),
   потом остальные по порядку выбора (цена — на сейчас). */
function unitCancelPlan(o,l,count,now){
 const held=unitHeldHere(o,l).slice(0,unitLeft(o,l)).map(h=>({pieces:h.pieces.slice(),heldAt:h.at})),rest=unitHoldable(o,l).map(u=>({pieces:u.pieces,heldAt:''}));
 const all=held.concat(rest);
 return {max:all.length,units:all.slice(0,Math.max(0,Math.floor(+count)||0)).map(u=>Object.assign(u,unitCharge(o,l,u,u.heldAt||now),{now:unitStageNow(o,l,u.pieces)}))};
}
const UNIT_GLASS=['scrap','customer','stock'];
function unitChargeOf(c){return c.chargeOverride!=null?c.chargeOverride:c.charge;}
/* opts: glass — что делать со стеклом порезанных юнитов; chargeOverride —
   сумма продавца (обязательна, когда цена строки неполная). */
function unitCancel(orderId,lineId,count,reason,opts){return storageCommand(()=>{
 opts=opts||{};const {o,l}=unitLine(orderId,lineId),n=+count,why=String(reason||'').trim().slice(0,200),now=new Date().toISOString();
 /* Юниты — только целые (владелец, 20.10.2026): 1.5 не становится молча 1. */
 unitAssert(Number.isInteger(n)||!(n>0),'Whole units only.');unitAssert(Number.isSafeInteger(n)&&n>0,'Enter how many units.');unitAssert(why,'Enter a reason.');
 const plan=unitCancelPlan(o,l,n,now);unitAssert(n<=plan.max,plan.max?'Only '+shippingCount(plan.max,'unit')+' can be cancelled.':'No units left to cancel.');
 const glass=UNIT_GLASS.includes(opts.glass)?opts.glass:'scrap',heat=unitHeatStations();
 unitAssert(glass!=='stock'||!plan.units.some(u=>u.pieces.some(p=>stationScansFor(p).some(s=>heat.includes(s.station)))),'Tempered glass cannot go to stock.');
 const override=opts.chargeOverride===''||opts.chargeOverride==null?null:salesNonNegOrNull(opts.chargeOverride);
 unitAssert(opts.chargeOverride===''||opts.chargeOverride==null||override!=null,'Check the charge.');
 const known=plan.units.every(u=>u.charge!=null),charge=known?salesMoney(plan.units.reduce((s,u)=>s+u.charge,0)):null;
 unitAssert(charge!=null||override!=null,'Pricing is not complete. Enter the charge.');
 const rec=unitCancelApply(o,l,plan.units,{glass,override,why,now});
 o.updatedAt=now;orderLogPush(o,'Units cancelled',unitLineNo(o,l)+' · '+shippingCount(rec.units.length,'unit')+' · '+why);
 /* Отменено всё, а делать не начинали — надбавок тоже нет (владелец, 29.12.2026). */
 if(shippingSummary(o).ordered===0&&(o.adjustments||[]).length&&(o.cancellations||[]).every(c=>c.units.every(u=>u.stage==='uncut'&&!u.glass))){orderLogPush(o,'Adjustments','removed: nothing was made');o.adjustments=[];}
 shippingSyncOrder(o,now);salesSyncRecordLifecycle(o);return rec;
});}
/* Запись отмены: юниты строки, судьба порезанного стекла, снятие с батча. Зовут Cancel units и Cancel order (erp/sales/order-cancel) — внутри
   своей команды. */
function unitCancelApply(o,l,units,opts){
 const {glass,override,why,now}=opts,known=units.every(u=>u.charge!=null),charge=known?salesMoney(units.reduce((s,u)=>s+u.charge,0)):null;
 const pieces=new Set(units.flatMap(u=>u.pieces)),who=orderLogActor();
 const rec={id:salesUid('CU'),at:now,by:who.by||'',lineId:l.id,reason:why,units:units.map(u=>({pieces:u.pieces.slice(),stage:u.stage,heldAt:u.heldAt||'',charge:u.charge==null?null:salesMoney(u.charge),glass:u.now==='uncut'?'':glass})),charge,chargeOverride:override};
 /* Порезанное в сток: размер реза и стекло каждого лайта. */
 if(glass==='stock'){const index=stationPieceIndex(),comps=glassBatchComponents(o,l);rec.units.forEach(u=>{if(!u.glass)return;u.pieces.forEach(id=>{
  if(!stationScansFor(id).length)return;const h=index.get(id),c=h&&comps.find(x=>x.key===h.key);if(!c||c.missing)return;
  let d=null;try{d=stkGlassData('production',o,l,c,h.unit,{});}catch(e){d=null;}const size=d&&(d.cut||d.finished);
  /* Узорное: рисунок на куске идёт, как на листе, — размер берётся так, как стекло на нём лежало. Повёрнутая деталь 24 × 72 писалась в сток
     как 24 × 72, и следующая ложилась поперёк рисунка (аудит 28.12.2026, А3). */
  const laid=glassPatternOf(glassProductByCode(c.glass))&&cutPieceLaid(id);
  if(size)stockOffcutAdd({glass:c.glass,mm:+(c.spec&&c.spec.thicknessMm)||0,w:laid?laid.w:size.w,h:laid?laid.h:size.h,at:now});
 });});}
 o.cancellations=(o.cancellations||[]).concat(rec);l.cancelledUnits=unitCancelled(l)+rec.units.length;
 const held=(l.heldUnits||[]).filter(h=>!h.pieces.some(p=>pieces.has(p)));if(held.length)l.heldUnits=held;else delete l.heldUnits;
 glassBatchCancelPieces([...pieces],now);return rec;
}
/* Сумму отмены меняют и в закрытом заказе, пока он не в архиве (владелец, 22.12.2026: бухгалтер «решит сделать скидку»): отменили
   всё — заказ закрывался в ту же минуту, и поправить было нельзя. Заказ, отменённый кнопкой Cancel order, — нет. */
function unitChargeOpen(o){
 if(!o||salesIsQuote(o)||!(o.cancellations||[]).length||typeof archiveViewing==='function'&&archiveViewing(o))return false;
 return o.status!=='cancelled'||shippingSummary(o).ordered===0;
}
function unitSetCharge(orderId,cancelId,value){return storageCommand(()=>{
 const o=salesRecord(orderId),c=o&&(o.cancellations||[]).find(x=>x.id===cancelId);unitAssert(o&&c&&unitChargeOpen(o),'This order cannot change.');
 const v=value===''||value==null?null:salesNonNegOrNull(value);unitAssert(value===''||value==null||v!=null,'Check the charge.');unitAssert(v!=null||c.charge!=null,'Pricing is not complete. Enter the charge.');
 const was=unitChargeOf(c),now=new Date().toISOString();c.chargeOverride=v;o.updatedAt=now;
 orderLogPush(o,'Cancellation charge',(was==null?'':finFmt(was)+' → ')+finFmt(unitChargeOf(c)));
 /* Отменено всё: сумма стала $0 — заказ Cancelled, появилась — Closed, как в день отмены. Через batched: закрытый
    без накладных Shipping считает прежним и не пересчитывает (shippingLegacy). */
 if(['closed','cancelled'].includes(o.status)&&shippingSummary(o).ordered===0){o.status='batched';delete o.statusDates.cancelled;delete o.statusDates.closed;shippingSyncOrder(o,now);}
 salesSyncRecordLifecycle(o);return c;
});}
/* Стекло, которое клиент забирает: ждёт следующего PS этого заказа. */
function unitTakes(o){
 /* Только порезанное и целое: у пакета, где порезан один лайт, накладная выдавала два стекла (аудит 28.12.2026, А11). */
 const made=p=>{const s=stationScansFor(p);return s.length>0&&!s.some(x=>x.broken);};
 return (o&&o.cancellations||[]).flatMap(c=>{const n=c.units.filter(u=>u.glass==='customer'&&!u.takenPs).reduce((s,u)=>s+u.pieces.filter(made).length,0),l=(o.lines||[]).find(x=>x.id===c.lineId);return n&&l?[{c,l,line:o.lines.indexOf(l)+1,pieces:n}]:[];});
}
/* Отменённое стекло на скиде (аудит Shipping, 6.10.2026): из содержимого скида
   система убирает его сразу, а физически оно лежит там, пока его не снимут.
   Снятие — скан его стикера на станции отгрузки (u.off — снятые стёкла); до
   этого скид на SHIP не грузится. Стекло, которое забирает клиент, едет с PS. */
function unitCancelOf(o,piece){for(const c of (o&&o.cancellations||[]))for(const u of c.units)if(u.pieces.includes(piece))return u;return null;}
function unitPieceSkid(piece){
 const s=stationScansFor(piece).sort((a,b)=>String(a.at).localeCompare(String(b.at))||String(a.id).localeCompare(String(b.id))).pop();
 return s&&/^S[LA]-/.test(s.on||'')?s.on:'';
}
function unitOnSkid(skid){
 return (DB.salesOrder||[]).flatMap(o=>(o.cancellations||[]).flatMap(c=>c.units.filter(u=>u.glass!=='customer').map(u=>({o,u,pieces:u.pieces.filter(p=>!(u.off||[]).includes(p)&&unitPieceSkid(p)===skid)})))).filter(x=>x.pieces.length);
}
/* Собранный IGU снимают целиком: скан любого его стекла снимает все. */
function unitTakeOff(piece){return storageCommand(()=>{
 const g=stationGlass(piece),u=g&&unitCancelOf(g.o,piece),skid=unitPieceSkid(piece);
 unitAssert(u&&u.glass!=='customer'&&skid&&!(u.off||[]).includes(piece),'Nothing to take off.');
 const joined=p=>stationScansFor(p).some(s=>s.unit),pieces=joined(piece)?u.pieces.filter(p=>joined(p)&&unitPieceSkid(p)===skid):[piece];
 u.off=[...new Set((u.off||[]).concat(pieces))];g.o.updatedAt=new Date().toISOString();
 orderLogPush(g.o,'Taken off '+skid,pieces.join(', '));salesSyncRecordLifecycle(g.o);return {skid,pieces};
});}
function unitTakesShipped(o,psId){(o&&o.cancellations||[]).forEach(c=>c.units.forEach(u=>{if(u.glass==='customer'&&!u.takenPs)u.takenPs=psId;}));}
function unitTakesRolledBack(psId){(DB.salesOrder||[]).forEach(o=>(o.cancellations||[]).forEach(c=>c.units.forEach(u=>{if(u.takenPs===psId)delete u.takenPs;})));}
function normalizeUnitFields(line,src){
 const ids=v=>Array.isArray(v)?v.filter(glassPieceValid):[],iso=v=>typeof v==='string'&&!isNaN(Date.parse(v));
 const held=(Array.isArray(src.heldUnits)?src.heldUnits:[]).filter(h=>h&&typeof h==='object'&&ids(h.pieces).length&&iso(h.at)).map(h=>({id:salesEntityId(h.id,'HU'),pieces:ids(h.pieces),at:h.at,reason:salesString(h.reason).slice(0,200)}));
 if(held.length)line.heldUnits=held;
 if(Number.isSafeInteger(src.cancelledUnits)&&src.cancelledUnits>0)line.cancelledUnits=Math.min(src.cancelledUnits,line.qty);
 return line;
}
function normalizeCancellations(list,lines){
 const ids=v=>Array.isArray(v)?v.filter(glassPieceValid):[],iso=v=>typeof v==='string'&&!isNaN(Date.parse(v)),money=v=>v==null?null:salesNonNegOrNull(v);
 return (Array.isArray(list)?list:[]).filter(c=>c&&typeof c==='object'&&iso(c.at)&&lines.some(l=>l.id===c.lineId)&&Array.isArray(c.units)&&c.units.length).map(c=>({id:salesEntityId(c.id,'CU'),at:c.at,by:salesString(c.by).slice(0,80),lineId:c.lineId,reason:salesString(c.reason).slice(0,200),
  units:c.units.filter(u=>u&&typeof u==='object').map(u=>{const pieces=ids(u.pieces),off=ids(u.off).filter(p=>pieces.includes(p));return Object.assign({pieces,stage:UNIT_STAGES.includes(u.stage)?u.stage:'uncut',heldAt:iso(u.heldAt)?u.heldAt:'',charge:money(u.charge),glass:UNIT_GLASS.includes(u.glass)?u.glass:''},salesRefId(u.takenPs)?{takenPs:u.takenPs}:{},off.length?{off}:{});}),
  charge:money(c.charge),chargeOverride:money(c.chargeOverride)}));
}
