/* =====================================================================
   erp/production/shop-load  ·  shop-load-1.0
   Загрузка цеха: сколько стёкол ещё должно пройти каждую станцию, сколько
   станция делает в день и когда по этой загрузке будет готов заказ.
   IN : доска производства prodBoard (маршрут и пройденное каждого стекла,
        views/production-board), заказы без стёкол — маршрут stkRoute по
        строкам, сканы DB.stationScan (скорость), станции отгрузки
        shippingStations, срок по Priority salesDueDate
   OUT: shopLoad() → {speed: Map станция → стёкол в день, left: Map станция →
        стёкол ждёт, orders}; shopLoadFor(o) → {days, at, date} или null;
        shopLoadDays(code); shopLoadDate(days)

   Владелец, 07.12.2026 (по каталогу Optima, Production Planning — «тоже
   нужно», только просто): Due date ставит Priority, как решено 17.11;
   загрузка подсказывает — в окне календаря Due date («не под текстом, а в
   самом окне календаря»: розовые дни заняты загрузкой, зелёные доступны,
   срок на занятом дне — красный, «очень туго»), колонкой Load, days на
   Overview и By load в Sales.

   Как считается:
   · Очередь станции — стёкла открытых заказов, у которых станция ещё
     впереди по маршруту (и в цеху, и без батча); заказ на Hold не идёт;
     станции отгрузки (SHIPR, SHIP) — не работа цеха.
   · Скорость — стёкол в рабочий день за 30 дней до вчера; день без сканов
     станции не считается. Нет сканов — нет числа.
   · Заказ: впереди него — заказы срочнее (Critical → Rush → Normal), а при
     той же срочности — с Due date не позже его. Срок заказа для этого —
     записанный; новый заказ или квота — по своему Priority, а не дата,
     которую выбирают в календаре (иначе день готовности ездил бы за
     кликом). Готовность — самая медленная станция маршрута, рабочие дни
     пн–пт от сегодня (праздники не считаются).
   ===================================================================== */
const SHOP_LOAD_DAYS=30;
function shopLoadSkip(){const s=typeof shippingStations==='function'?shippingStations():{};return new Set([s.ready,s.ship].filter(Boolean));}
function shopLoadDay(d){const p=x=>String(x).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());}
/* Стёкол в рабочий день по станции: сканы за 30 дней до вчера. */
function shopLoadSpeed(){
 const build=()=>{
  const now=new Date(),to=shopLoadDay(new Date(now.getFullYear(),now.getMonth(),now.getDate()-1)),from=shopLoadDay(new Date(now.getFullYear(),now.getMonth(),now.getDate()-SHOP_LOAD_DAYS));
  const by=new Map();
  (DB.stationScan||[]).forEach(s=>{
   if(!s||s.undoneAt||s.broken||s.park||!s.station)return;
   const day=repDay(s.at);if(!day||day<from||day>to)return;
   let m=by.get(s.station);if(!m)by.set(s.station,m=new Map());m.set(day,(m.get(day)||0)+1);
  });
  const out=new Map();by.forEach((m,code)=>{let n=0;m.forEach(v=>{n+=v;});out.set(code,n/m.size);});return out;
 };
 return readOn()?readMemo('shopLoadSpeed',[DB.stationScan],build):build();
}
function shopLoadRank(o,due){const t=Date.parse(due||'');return (2-stationUrgency(o))*1e6+(Number.isNaN(t)?99999:Math.floor(t/864e5));}
/* Стёкла заказа без мест в цеху (новый, квота): юниты × стёкла по маршруту строки. */
function shopLoadMine(o,skip){
 const mine={};
 (o.lines||[]).forEach(l=>{
  const units=Math.max(0,salesPositiveInt(l.qty,1)-(typeof unitCancelled==='function'?unitCancelled(l):0));if(!units)return;
  glassBatchComponents(o,l).forEach(c=>{
   if(c.missing)return;let codes=[];try{codes=stkRoute(o,l,c).codes||[];}catch(e){codes=[];}
   codes.forEach(code=>{if(!skip.has(code))mine[code]=(mine[code]||0)+units;});
  });
 });
 return mine;
}
const SHOP_LOAD_OPEN=['new','verified','batched','ready','shipping'];
/* Очередь цеха: заказы с тем, что им ещё осталось на каждой станции. */
function shopLoad(){
 const build=()=>{
  const skip=shopLoadSkip(),orders=[],seen=new Set();
  prodBoard();
  (prodBoardCache.loads||[]).forEach(x=>{
   seen.add(x.o.id);if(x.o.onHold)return;
   const mine={};Object.keys(x.route).forEach(code=>{const r=x.route[code],n=r.n-r.p;if(n>0&&!skip.has(code))mine[code]=n;});
   if(Object.keys(mine).length)orders.push({o:x.o,mine,rank:shopLoadRank(x.o,x.o.dueDate)});
  });
  (DB.salesOrder||[]).forEach(o=>{
   if(!o||seen.has(o.id)||salesIsQuote(o)||o.onHold||!SHOP_LOAD_OPEN.includes(o.status))return;
   const mine=shopLoadMine(o,skip);if(Object.keys(mine).length)orders.push({o,mine,rank:shopLoadRank(o,o.dueDate)});
  });
  const left=new Map();orders.forEach(x=>Object.keys(x.mine).forEach(code=>left.set(code,(left.get(code)||0)+x.mine[code])));
  return {speed:shopLoadSpeed(),left,orders,skip};
 };
 return readOn()?readMemo('shopLoad',[DB.salesOrder,DB.stationScan,DB.glassBatch],build):build();
}
/* Дней работы в очереди станции; нет скорости — null. */
function shopLoadDays(code){const m=shopLoad(),sp=m.speed.get(code);return sp?(m.left.get(code)||0)/sp:null;}
/* День готовности: столько рабочих дней от сегодня (0 — сегодня; суббота и воскресенье — понедельник). */
function shopLoadDate(days){
 const d=new Date();d.setHours(12,0,0,0);let n=Math.max(0,Math.ceil(days-1e-9));
 while(d.getDay()===0||d.getDay()===6)d.setDate(d.getDate()+1);
 while(n>0){d.setDate(d.getDate()+1);const w=d.getDay();if(w!==0&&w!==6)n--;}
 return shopLoadDay(d);
}
/* Когда по загрузке готов заказ или квота: {days, at — самая медленная станция, date}. */
function shopLoadFor(o){
 if(!o||!salesIsQuote(o)&&o.status&&!SHOP_LOAD_OPEN.includes(o.status))return null;
 const m=shopLoad(),db=o.id&&!salesIsQuote(o)?salesRecord(o.id):null,mine=db?(m.orders.find(x=>x.o.id===o.id)||{}).mine||{}:shopLoadMine(o,m.skip);
 const codes=Object.keys(mine);if(!codes.length)return null;
 const rank=shopLoadRank(o,db?db.dueDate:salesDueDate(o.priority));
 let worst=-1,at='';
 codes.forEach(code=>{
  const sp=m.speed.get(code);if(!sp)return;
  const ahead=m.orders.reduce((n,x)=>x.o.id!==o.id&&x.rank<=rank?n+(x.mine[code]||0):n,0)+mine[code],d=ahead/sp;
  if(d>worst){worst=d;at=code;}
 });
 return worst<0?null:{days:worst,at,date:shopLoadDate(worst)};
}
