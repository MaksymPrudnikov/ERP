/* =====================================================================
   reports/facts-office  ·  facts-1.0
   Факты офиса и отгрузки для конструктора отчётов: брак, заказы и сроки,
   заказанное стекло, доставки, листы, время людей у станций.
   IN : DB (Recut, NCR, заказы, PS, раскрои), факты сканов (reports/facts)
   OUT: repBreakFacts · repOrderFacts · repOrderedFacts · repDeliveryFacts ·
        repSheetFacts · repTimeFacts · repQuoteFacts · repReceiptFacts ·
        repBalanceFacts · repOffcutFacts — массивы строк, кэш по метке данных
   Правило: файл ничего не рисует. Каждая строка — одно событие или одна
   вещь; считает и группирует движок (reports/query).
   ===================================================================== */
/* Цена стекла по прайсу — как Makeup берёт её без ручной правки
   (salesPaneCatalogPrice): каталог стекла, закалённое или нет. У плиты
   ламината — своё стекло и своя закалка. $ за ft². */
/* Цена прайса — на день сохранения заказа (salesGlassSalePrice с заказом
   order): поменяли прайс сегодня — вчерашние цифры не сдвигаются (владелец,
   20.10.2026: «измерять результаты корректно день за днём, год за годом»).
   Без заказа — прайс сегодня. */
function repGlassPrice(c,order){
 const spec=c&&c.spec||{},g=glassProductById(spec.glassProductId);if(!g||order&&salesPricesHidden(order))return null;
 const ht=mdById('heatTreatment',spec.heatTreatmentId),code=String(ht&&ht.code||'').toUpperCase();
 const v=salesGlassSalePrice(g,code==='FT'||code==='HS',order||null);
 return v==null||v===''||!Number.isFinite(+v)?null:+v;
}
function repCompMm(c){const mm=c&&c.pane?stkGlassInfo(c.pane,c.index,c.ply).mm:null;return mm||null;}

/* Брак: разбитое стекло и переделки. Разбитое на станции — строка на стекло
   со сканом поломки: кто, где, когда (erp/shopfloor/scan, stationBreak).
   Recut, заведённый в офисе, и NCR (претензия после отгрузки) человека не
   знают — строка на стекло заказа × количество. $ — стекло по прайсу × ft²:
   сколько стоило бы такое стекло без работ. */
let repBreakCache={stamp:'',rows:null};
function repBreakFacts(){
 const stamp=[repWorkStamp(),(DB.recut||[]).length,(DB.ncr||[]).length,(DB.recut||[]).map(r=>r.createdAt).join(','),(DB.ncr||[]).map(n=>n.createdAt).join(',')].join('|');
 if(repBreakCache.stamp===stamp&&repBreakCache.rows)return repBreakCache.rows;
 const index=stationPieceIndex(),batches=stationBatchIndex(),byRef=new Map(),rows=[];
 (DB.stationScan||[]).forEach(s=>{
  if(!s.broken||s.undoneAt||!s.recut)return;const g=stationGlass(s.piece,index,batches);if(!g)return;
  const k=g.o.id+'|'+s.recut;if(!byRef.has(k))byRef.set(k,[]);byRef.get(k).push({s,g});
 });
 const row=(kind,ref,src,o,l,c,qty,s)=>{
  const at=s?s.at:src.createdAt,per=o&&l?(a=>a&&a.valid?a.actual:0)(salesLineAreas(l,o)):0,area=qty*per,price=repGlassPrice(c,o);
  rows.push({...(o?repOrderInfo(o):{}),...(l?repLineInfo(l):{}),id:kind+'-'+ref+'-'+(s?s.piece:(c?c.key:'')),at,day:repDay(at),hour:repHour(at),kind,ref,station:src.where||'',reason:src.reason||'',
   personId:s?s.byId||s.by||'':'',person:s?s.by||'':'',orderId:o?o.id:'',order:o?o.businessNumber||'':'',customerId:o?o.customerId||'':'',
   glass:c?c.glass:'',mm:repCompMm(c),glassN:qty,area:area||null,usd:price==null||!area?null:area*price});
 };
 (DB.recut||[]).forEach(r=>{
  const o=salesRecord(r.orderId),l=o&&(o.lines||[]).find(x=>x.id===r.lineId),ref='R'+r.no,hit=byRef.get(r.orderId+'|'+ref);
  if(hit&&hit.length){hit.forEach(({s,g})=>row('Recut',r.no,r,g.o,g.l,g.c,1,s));return;}
  const comps=o&&l?glassBatchComponents(o,l):[];
  (r.keys||[]).forEach(key=>row('Recut',r.no,r,o,l,comps.find(c=>c.key===key)||null,+r.qty||0,null));
 });
 (DB.ncr||[]).forEach(n=>{
  const o=salesRecord(n.orderId);
  (n.glass||[]).forEach(gr=>{const l=o&&(o.lines||[]).find(x=>x.id===gr.lineId),comps=o&&l?glassBatchComponents(o,l):[];
   (gr.keys||[]).forEach(key=>row('NCR',n.number,n,o,l,comps.find(c=>c.key===key)||null,+gr.qty||0,null));});
 });
 repBreakCache={stamp,rows};
 return rows;
}

/* Заказы и сроки: одна строка на заказ. Отгружен — последний отправленный PS,
   когда заказ выдан целиком (Done / Closed). Вовремя — отгружен не позже
   срока; Late — позже срока или срок прошёл, а заказ не выдан; Open — срок
   ещё не наступил.
   Самовывоз — по готовности (владелец, 11.10.2026: «нет даты, когда клиент
   обязан забрать… может оставить на месяц»): заказ вовремя, если всё его
   стекло готово к выдаче (скан станции готовности) не позже срока, когда бы
   клиент его ни забрал. On time % — из заказов On time и Late: просроченный
   невыданный заказ тоже опоздал.
   Владелец, 16.11.2026: Recut до выдачи — срок по последнему стеклу, включая
   переделку («в голове заложено +3 дня, но клиенту нужно выдать в срок»);
   NCR после выдачи исходный заказ не трогает (переделка — свой заказ без
   срока); выдача частями — по последнему стеклу; отменённые юниты не ждут.
   Сторож — test/late-rule.js. */
let repOrderCache={stamp:'',rows:null};
/* Отгружен — последний отправленный PS, когда заказ выдан целиком. */
function repOrderShipped(o){
 if(!['done','closed'].includes(o.status))return '';
 const sent=shippingForOrder(o.id).filter(s=>shippingSent(s)&&shippingCarries(s,o.id)).map(s=>s.date).sort();
 return sent[sent.length-1]||salesListIsoDay(o.statusDates&&o.statusDates.done)||'';
}
/* Готовность самовывоза меняют только сканы станции готовности: остальные
   сканы цеха не пересчитывают заказы (аудит 12.10.2026: раньше любой скан
   сбрасывал расчёт отчётов по заказам). */
function repReadyScanCount(){const st=shippingStations().ready;let n=0;(DB.stationScan||[]).forEach(s=>{if(s.station===st)n+=s.undoneAt?2:1;});return n;}
/* Поле, которое считается, когда его впервые читают, и запоминается в строке.
   Площадь, вес и сумма заказа — самое дорогое в строке (фигуры, лайты
   юнита, цены): на годе это секунды. Движок отчётов читает у строки только
   поля графика (reports/query) — отчёт без них (дни на этапах, сроки) их не
   ждёт, с ними — считает только заказы своего периода. Формулы те же. */
function repLazy(row,k,fn){
 Object.defineProperty(row,k,{enumerable:true,configurable:true,get(){const v=fn();Object.defineProperty(row,k,{value:v,enumerable:true,configurable:true,writable:true});return v;}});
}
function repOrderFacts(){
 const today=finToday(),stamp=[today,(DB.salesOrder||[]).map(o=>o.id+(o.updatedAt||'')+o.status).join(','),(DB.shipment||[]).map(s=>s.id+s.status+s.date).join(','),repReadyScanCount(),repCustomerStamp()].join('|');
 if(repOrderCache.stamp===stamp&&repOrderCache.rows)return repOrderCache.rows;
 const rows=[],days=(a,b)=>Math.round((Date.parse(b+'T12:00:00')-Date.parse(a+'T12:00:00'))/864e5);
 /* Когда стекло заказа стало готово к выдаче: последний скан станции готовности. */
 const readySt=shippingStations().ready,index=stationPieceIndex(),readyAt=new Map();
 (DB.stationScan||[]).forEach(s=>{if(s.undoneAt||s.broken||s.park||s.station!==readySt)return;const h=index.get(s.piece);if(!h)return;const t=readyAt.get(h.orderId);if(!t||s.at>t)readyAt.set(h.orderId,s.at);});
 /* Recut до выдачи (владелец, 16.11.2026: «клиенту нужно выдать в срок»): пока переделка ждёт батча, заказ
    ещё в Ready, но не готов — срок считается по последнему стеклу, включая переделку. */
 const recutOrders=new Set((DB.recut||[]).map(r=>r.orderId));
 const pickupReady=(o,done,shipped)=>{
  /* И после выдачи частями (Shipping): остаток с переделкой в очереди ещё не готов (аудит 17.11.2026). */
  if((o.status==='ready'||o.status==='shipping')&&recutOrders.has(o.id)&&recutForOrder(o.id).some(r=>recutStatus(r)==='In queue'))return '';
  if(o.status==='ready')return salesListIsoDay(o.statusDates&&o.statusDates.ready)||repDay(readyAt.get(o.id)||'');
  if(done||o.status==='shipping'&&(()=>{const q=shippingSummary(o);return q.glass>0&&q.physicalReady+q.lines.reduce((n,r)=>n+r.shipped,0)>=q.glass;})())return repDay(readyAt.get(o.id)||'')||shipped;
  return '';
 };
 (DB.salesOrder||[]).forEach(o=>{if(salesIsDraft(o))return;
  if(!o||salesIsQuote(o)||o.status==='cancelled')return;
  const done=['done','closed'].includes(o.status),shipped=repOrderShipped(o),due=o.dueDate||'';
  const ready=o.delivery==='pickup'?pickupReady(o,done,shipped):'',finish=o.delivery==='pickup'?ready:shipped;
  const state=!due?'No due date':finish?(finish<=due?'On time':'Late'):(due<today?'Late':'Open');
  const lines=o.lines||[],units=lines.reduce((n,l)=>n+Math.max(0,salesPositiveInt(l.qty,1)-unitCancelled(l)),0);
  const created=salesListIsoDay(o.createdAt),c=salesFindCustomer(o.customerId)||{};
  const glassN=lines.reduce((n,l)=>n+Math.max(0,salesPositiveInt(l.qty,1)-unitCancelled(l))*glassBatchComponents(o,l).filter(x=>!x.missing).length,0);
  const shapes=lines.filter(l=>typeof salesListShapedLine==='function'&&salesListShapedLine(l)).length;
  /* Этапы (план отчётов, 26.10.2026): день каждого этапа из statusDates и
     календарные дни между соседними; этапа не было — пусто, а не 0. */
  const sd=o.statusDates||{},stNew=repDay(sd.new||o.createdAt||''),stVerified=repDay(sd.verified||''),stBatched=repDay(sd.batched||''),stReady=repDay(sd.ready||''),stDone=repDay(sd.done||'');
  const gap=(a,b)=>{if(!a||!b)return null;const n=repDaysBetween(a,b);return n<0?null:n;};
  const row={...repOrderInfo(o),id:o.id,stVerified,stBatched,stReady,stDone,dVerify:gap(stNew,stVerified),dBatch:gap(stVerified,stBatched),dReady:gap(stBatched,stReady),dDone:gap(stReady,stDone),at:o.createdAt||'',created,due,shipped,order:o.businessNumber||'',customerId:o.customerId||'',rep:c.salesRep||'',priority:SALES_LIST_PRIORITY[o.priority]||'Normal',
   lines:lines.length,shapes,hold:o.onHold?'On hold':'Not on hold',
   delivery:o.delivery==='delivery'?'Delivery':'Pickup',status:salesStatusLabel(o),state,daysLate:state==='Late'?Math.max(0,days(due,finish||today)):0,ready,
   lead:shipped&&created?Math.max(0,days(created,shipped)):null,units,glassN,late:state==='Late'?1:0,onTimeN:state==='On time'?1:0,judgedN:state==='On time'||state==='Late'?1:0};
  repLazy(row,'area',()=>lines.reduce((n,l)=>{const a=salesLineAreas(l,o);return n+(a.valid?a.actual*Math.max(0,salesPositiveInt(l.qty,1)-unitCancelled(l)):0);},0)||null);
  /* Вес — известное, как в Sales (пункт 14); полнота — своим полем. */
  let ow=null;const owOf=()=>{if(!ow){try{ow=salesOrderWeight(o);}catch(e){ow={kg:null,complete:false};}}return ow;};
  repLazy(row,'kg',()=>owOf().kg);
  repLazy(row,'kgStatus',()=>{const w=owOf();return w.kg==null?'Unavailable':w.complete?'Complete':'Partial';});
  repLazy(row,'total',()=>{const t=finOrderTotals(o);return t&&t.complete?t.grand:null;});
  rows.push(row);
 });
 repOrderCache={stamp,rows};
 return rows;
}

/* Заказанное стекло: строка заказа × стекло юнита (лайт, плита ламината) —
   что заказали: стекло, толщина, закалка, ft², фигура или прямоугольник.
   Юниты строки записаны у первого стекла, чтобы сумма юнитов не умножалась
   на число стёкол. */
let repOrderedCache={stamp:'',rows:null};
function repOrderedFacts(){
 const stamp=(DB.salesOrder||[]).map(o=>o.id+(o.updatedAt||'')+o.status).join(',')+'|'+repCustomerStamp();
 if(repOrderedCache.stamp===stamp&&repOrderedCache.rows)return repOrderedCache.rows;
 const rows=[];
 (DB.salesOrder||[]).forEach(o=>{if(salesIsDraft(o))return;
  if(!o||salesIsQuote(o)||o.status==='cancelled')return;
  (o.lines||[]).forEach(l=>{
   const live=Math.max(0,salesPositiveInt(l.qty,1)-unitCancelled(l)),a=salesLineAreas(l,o),per=a&&a.valid?a.actual:0,m=salesMakeupById(o,l.makeupId);
   const unitType=m?(m.unitType==='single'&&(m.panes||[]).some(p=>p.category==='laminated')?'Laminated':docUnitLabel(m.unitType)):'';
   const shape=typeof salesListShapedLine==='function'&&salesListShapedLine(l)?'Shape':'Rectangle';
   glassBatchComponents(o,l).filter(c=>!c.missing).forEach((c,i)=>{
    const info=stkGlassInfo(c.pane,c.index,c.ply);
    rows.push({...repOrderInfo(o),...repLineInfo(l),sizeBand:repSizeBand(per),maker:repMaker(c.glassId),id:o.id+'|'+l.id+'|'+c.key,at:o.createdAt||'',created:salesListIsoDay(o.createdAt),due:o.dueDate||'',order:o.businessNumber||'',customerId:o.customerId||'',
     status:salesStatusLabel(o),glass:c.glass,mm:info.mm||null,heat:info.heat||'Annealed',unitType,shape,glassN:live,area:live*per||null,units:i?0:live});
   });
  });
 });
 repOrderedCache={stamp,rows};
 return rows;
}

/* Доставка и самовывоз: строка на PS. Рейс — день и машина: на одной
   машине за день несколько остановок. Километры — по карте Google (позже,
   владелец 9 октября 2026). */
const REP_PS_STATUS={planned:'Planned',shipped:'Shipped',delivered:'Delivered'};
let repDeliveryCache={stamp:'',rows:null};
function repDeliveryFacts(){
 const stamp=(DB.shipment||[]).map(s=>s.id+s.status+s.date+(s.truckId||'')+(s.stop||'')+(s.items||[]).length).join(',')+'|'+(DB.truck||[]).length+'|'+JSON.stringify(DB.tripKm||[]);
 if(repDeliveryCache.stamp===stamp&&repDeliveryCache.rows)return repDeliveryCache.rows;
 const rows=shippingWithCtx(()=>(DB.shipment||[]).filter(s=>shippingActive(s)).map(s=>{
  const truck=s.method==='delivery'?truckFind(s.truckId):null,drv=s.driverId?(DB.user||[]).find(u=>u.viewProfileId===s.driverId):null;
  let load={skids:[],units:(s.items||[]).length,kg:null};try{load=deliveryLoad(s);}catch(e){}
  /* Километры рейса — у первой остановки рейса: сумма по PS даёт километры. */
  const first=truck&&deliveryStops(s.date,truck.id)[0],km=first&&first.id===s.id?(tripKmFind(s.date,truck.id)||{}).km:null;
  return {id:s.id,at:s.date,date:s.date,ps:s.number,method:s.method==='pickup'?'Pickup':'Delivery',status:s.status==='delivered'&&s.method==='pickup'?'Picked up':REP_PS_STATUS[s.status]||s.status,
   customerId:s.customerId||'',truck:truck?truck.name:'',driver:drv?drv.name:'',trip:truck?s.date+'|'+truck.id:'',units:load.units,skids:(load.skids||[]).length,kg:load.kg||null,
   city:s.shipTo&&s.shipTo.city||'',stop:s.method==='delivery'&&s.stop?s.stop:null,depart:s.departAt?String(+String(s.departAt).slice(0,2))+':00':'',
   km:km==null?null:km,tripFirst:first&&first.id===s.id?1:0,kmDone:km==null?0:1};
 }));
 repDeliveryCache={stamp,rows};
 return rows;
}

/* Листы: батч × стекло × размер листа (журнал Optimization → Sheets). */
function repSheetFacts(){
 return (typeof sheetUsageRows==='function'?sheetUsageRows():[]).map(r=>({id:r.batch+'|'+r.glass+'|'+(r.stock||r.w+'x'+r.h),at:r.built||'',built:salesListIsoDay(r.built),batch:r.batch,glass:r.glass,mm:r.mm||null,
  size:(r.stock?r.stock+' · ':'')+frac16(r.w)+' × '+frac16(r.h)+'″',kind:r.stock?'Offcut':'Sheet',maker:(glassProductByCode(r.glass)||{}).manufacturer||'',status:r.status,sheets:r.sheets,broken:r.broken,area:r.area,used:r.used,waste:r.net,keep:r.keep}));
}

/* Время у станции: человек × день × станция — первый и последний скан.
   Табеля нет; это время между сканами, а не рабочие часы. «В час» считается
   только по дням, где между сканами не меньше получаса: пять ручных сканов
   за минуту дали бы тысячи стёкол в час. */
let repTimeCache={src:null,rows:null};
function repTimeFacts(){
 const src=repWorkFacts();if(repTimeCache.src===src&&repTimeCache.rows)return repTimeCache.rows;
 const m=new Map();
 src.forEach(f=>{if(!f.day||!f.personId)return;const k=f.personId+'|'+f.day+'|'+f.station;let r=m.get(k);
  if(!r){r={id:k,at:f.at,day:f.day,person:f.person,personId:f.personId,station:f.station,first:f.at,last:f.at,glassN:0,area:0};m.set(k,r);}
  if(f.at<r.first)r.first=f.at;if(f.at>r.last)r.last=f.at;r.glassN++;r.area+=+f.area||0;});
 const rows=[...m.values()].map(r=>{const hours=Math.max(0,(Date.parse(r.last)-Date.parse(r.first))/36e5),timed=hours>=0.5;return Object.assign(r,{at:r.first,hours,start:repHour(r.first),end:repHour(r.last),hoursTimed:timed?hours:0,glassTimed:timed?r.glassN:0});});
 repTimeCache={src,rows};
 return rows;
}

/* Квоты: строка на квоту со всеми ревизиями. Won — какая-то ревизия
   выиграла; Expired — не выиграна и срок цены прошёл; иначе Sent или Not
   sent. Сумма и ft² — по выигравшей ревизии, иначе по последней. */
let repQuoteCache={stamp:'',rows:null};
function repQuoteFacts(){
 const today=finToday(),stamp=today+'|'+(DB.salesOrder||[]).filter(o=>o&&salesIsQuote(o)).map(o=>o.id+(o.updatedAt||'')+o.status).join(',');
 if(repQuoteCache.stamp===stamp&&repQuoteCache.rows)return repQuoteCache.rows;
 const groups=new Map();
 (DB.salesOrder||[]).forEach(o=>{if(!o||!salesIsQuote(o))return;const g=salesQuoteGroupId(o);if(!groups.has(g))groups.set(g,[]);groups.get(g).push(o);});
 const rows=[...groups.entries()].map(([g,ms])=>{
  ms.sort((a,b)=>(a.quoteRev||0)-(b.quoteRev||0));
  const base=ms.find(m=>!m.quoteRev)||ms[0],won=ms.find(m=>m.status==='won'),q=won||ms[ms.length-1],sent=ms.map(m=>m.sentAt||'').filter(Boolean).sort().pop()||'';
  const valid=q.validUntil||'',state=won?'Won':valid&&valid<today?'Expired':sent?'Sent':'Not sent',t=finOrderTotals(q),lines=q.lines||[];
  const units=lines.reduce((n,l)=>n+salesPositiveInt(l.qty,1),0),area=lines.reduce((n,l)=>{const a=salesLineAreas(l,q);return n+(a.valid?a.actual*salesPositiveInt(l.qty,1):0);},0);
  const value=t&&t.complete&&!salesPricesHidden(q)?t.grand:null,order=won&&won.wonOrderId?(salesRecord(won.wonOrderId)||{}).businessNumber||(archiveKnown(won.wonOrderId)||{}).number||'':'';
  return {...repOrderInfo(q),id:g,at:base.createdAt||'',created:salesListIsoDay(base.createdAt),sent:salesListIsoDay(sent),validUntil:valid,quote:salesQuoteBaseNumber(base),customerId:q.customerId||'',
   state,won:won?1:0,one:1,revisions:ms.length,units,area:area||null,value,wonValue:won||salesPricesHidden(q)?value:0,order};
 });
 repQuoteCache={stamp,rows};
 return rows;
}

/* Оплаты (только с Finance): квитанция — дата, клиент, способ, сумма,
   сколько разнесено на заказы и сколько осталось на счёте — за вычетом возвратов, как в Finance (аудит 22.12.2026, №18). Отменённые
   не считаются. */
function repReceiptFacts(){
 return (DB.receipt||[]).filter(r=>r&&!r.voided).map(r=>{
  const applied=(r.allocations||[]).reduce((n,a)=>n+(+a.amount||0),0),m=FIN_METHODS.find(x=>x.k===r.method);
  return {...repCustomerInfo(r.customerId),id:r.id,at:r.date,date:r.date,receipt:r.number,customerId:r.customerId||'',method:m?m.label:r.method,currency:r.currency||'CAD',
   amount:r.amount,applied,onAccount:Math.max(0,finReceiptOnAccount(r)),orders:(r.allocations||[]).length};
 });
}

/* Долги (только с Finance): заказ — сумма, оплачено, остаток, срок оплаты,
   просрочка (как в Finance: finOrderFinancial; черновик — не долг, №17). */
const REP_BAL_STATUS={paid:'Paid',due:'Due',overpaid:'Overpaid',incomplete:'Not priced',review:'Review',empty:'Empty'};
function repBalanceFacts(){
 const today=finToday();
 return (DB.salesOrder||[]).filter(o=>finOrderCounts(o)&&!salesIsQuote(o)).map(o=>{
  let f=null;try{f=finOrderFinancial(o,today);}catch(e){return null;}
  const b=f.b||{},billed=typeof finBillingDate==='function'?finBillingDate(o)||'':'',late=f.overdue>0;
  return {...repOrderInfo(o),id:o.id,at:billed||o.createdAt||'',billed,due:f.dueOn||'',order:o.businessNumber||'',customerId:o.customerId||'',
   status:late?'Overdue':REP_BAL_STATUS[b.status]||b.status||'',total:b.total,paid:b.paid,balance:b.balance,overdue:f.overdue||0,overdueN:late?1:0,
   daysOverdue:late&&f.dueOn?Math.max(0,Math.round((Date.parse(today+'T12:00:00')-Date.parse(f.dueOn+'T12:00:00'))/864e5)):0};
 }).filter(Boolean);
}

/* Остатки листа в стоке: лежит, ушёл в раскрой вместо листа или снят. Раскрой
   ушёл в архив — факт использования остался в разнице склада (erp/archive). */
function repOffcutFacts(){
 const used=new Set(),kept=DB.inventoryArchived&&DB.inventoryArchived.offcuts||{};
 (DB.cutPlan||[]).forEach(p=>{if(!p||p.reset)return;(p.groups||[]).forEach(g=>(g.sheets||[]).forEach(s=>{const k=s.size&&s.size.key;if(/^S-/.test(k||''))used.add(k);}));});
 return (DB.stockOffcut||[]).map(r=>({id:r.id,at:r.at,created:salesListIsoDay(r.at),offcut:r.id,glass:r.glass,mm:r.mm||null,maker:(glassProductByCode(r.glass)||{}).manufacturer||'',
  size:frac16(Math.max(r.w,r.h))+' × '+frac16(Math.min(r.w,r.h))+'″',area:r.w&&r.h?r.w*r.h/144:null,batch:r.batch,status:r.status==='cancelled'?'Removed':used.has(r.id)||kept[r.id]&&kept[r.id].used?'Used':'In stock'}));
}
