/* =====================================================================
   reports/facts  ·  facts-1.0
   Факты цеха для Board станции, Overview и отчётов: одна строка — одно
   событие. Только данные: на входе DB, на выходе массивы строк.
   IN : журнал сканов станций, заказы, работы (Works) и их прайс
   OUT: repWorkFacts() — скан станции с мерой сделанной работы; остальные
        источники — reports/facts-office, reports/sources
   Правило: файл ничего не рисует.

   Владелец, 9 октября 2026: работу человека и станции меряем физически —
   линейные дюймы кромки, ft², штуки — по толщине стекла; «даже там, где
   клиенту дали 0 за полировку». Доллары — по прайсу Works (ставка прайса,
   запомненная заказом при сохранении), а не то, что выставили клиенту: у
   клиентов бывают свои цены. День — сутки 0:00–24:00, без окон смен:
   работают и через полночь, «никаких лимитов и блоков по времени».
   ===================================================================== */

/* Работы стекла на станции берутся из тех же строк начислений, что идут в
   счёт (salesLineChargeRows): иначе дюймы отчёта разошлись бы с дюймами
   счёта. Строка начислений — на один юнит позиции и на все его стёкла;
   стеклу достаётся доля среди стёкол юнита, которые идут через эту станцию
   и имеют ту же толщину прайса; кромка — только тем, в чьём маршруте на
   станции она есть (лайты пакета полируют по-разному). Станцию работе даёт
   то же правило, что маршруту стикера (sales/print-route). */
const REP_EDGE_TYPE={roughArris:'Rough Arris',flatPolish:'Flat Polish',cncShapePolish:'CNC Shape Polish',lamiPolish:'Lami Polish',cncLamiPolish:'CNC Lami Polish',bevel:'Beveling'};
function repWorkStation(id){const w=salesRouteWork(id);return w&&w.station||'';}
function repChargeStation(row){
 const p=String(row&&row.key||'').split(':');
 if(p[0]==='EDGE'){
  const t=REP_EDGE_TYPE[p[1]]||(/^miter/.test(p[1])?'Mitering':'');
  return t?salesRouteStationOf(SALES_ROUTE_EDGE_OP[t],''):'';
 }
 if(p[0]==='MI'){const w=row.svc&&salesServiceRateRow(row.svc);return w&&w.family==='hole'?w.station||'':p[1]==='hole'?repWorkStation('hole:'+p[2]):salesHardwareStation(p[1]);}
 if(p[0]==='FEATURE'){
  return salesFeatureStation(salesFeatureWorkId(p[1]));
 }
 if(p[0]==='HEATSOAK')return repWorkStation('heat_soak');
 if(p[0]==='MUNTIN')return repWorkStation('muntinSection');
 if(p[0]==='GLAZE')return row.svc?repWorkStation(row.svc):'';
 return '';
}
/* Строка таблицы цен у строки начислений — последний кусок ключа
   (EDGE:flatPolish:6, MI:hole:1-2:6), работа — row.svc. Стекло подходит,
   если его толщина попадает в ту же строку таблицы этой работы. Хвост не
   строка таблицы (одна цена на все, работа без таблицы) — строка общая для
   всех стёкол юнита. */
function repRowTier(row){
 const p=String(row&&row.key||'').split(':'),tail=p[p.length-1],w=p[0]!=='HEATSOAK'&&row.svc?salesServiceRateRow(row.svc):null;
 if(!w||!w.tiers.some(t=>t.id===tail)||(w.tiers.length===1&&w.tiers[0].from==null&&w.tiers[0].to==null))return null;
 return {work:w,tail};
}
/* Подходит ли стекло юнита к строке начислений: толщина, плёнка, пакет.
   c — стекло позиции с его толщиной (repLineWork). */
function repRowFits(row,c){
 const p=String(row.key||'').split(':');
 if(p[0]==='HEATSOAK')return c.paneId===p[1]&&(!c.ply||(['outer','inner','m1','m2'][+p[2]]||'outer')===c.ply);
 if(p[0]==='EDGE'&&(p[1]==='lamiPolish'||p[1]==='cncLamiPolish'))return !!c.ply;
 const t=repRowTier(row);if(!t)return true;
 const hit=serviceRateTierFor(t.work,c.mm);
 return !!hit&&hit.id===t.tail;
}
/* Работа строки начислений — тем именем, каким её пишет маршрут стекла (s.works). Пусто — маршрут её по имени не называет. */
function repRowWorkId(row,l){
 const p=String(row&&row.key||'').split(':');
 if(p[0]==='EDGE')return p[1];
 if(p[0]==='FEATURE')return salesFeatureWorkId(p[1]);
 if(p[0]==='MI')return p[1]==='hole'?'hole:'+p[2]:p[1];
 if(p[0]==='EXTRA'){const id=salesExtraIdOfKey(row.key),x=(l&&l.extraServices||[]).find(x=>x.id===id);return x&&x.rateId||'';}
 return '';
}
/* Чьи стёкла делают работу строки и какую долю её количества: ключ стекла → доля, в сумме 1. Стёкла — те, в чьём маршруте на этой станции
   есть эта работа; Sandblast — по числу своих поверхностей из «· #1, #4». null — маршрут работу не называет: делить не по чему. */
function repRowShares(row,l,lw,station){
 const work=repRowWorkId(row,l),mine=work?lw.comps.filter(c=>repRowFits(row,c)&&((lw.visits&&lw.visits.get(c.key))||[]).some(s=>s.code===station&&s.works.includes(work))):[];
 if(!mine.length)return null;
 const faces=/^FEATURE:sandblast/.test(row.key)?(String(row.label).match(/#\d+/g)||[]).map(x=>+x.slice(1)):[],n=mine.map(c=>{const own=salesGlassSurfaces(c.pane,c.index,c.ply);return faces.filter(f=>own.includes(f)).length;});
 const sum=n.reduce((a,b)=>a+b,0),even=n.some(x=>!x),out=new Map(mine.map((c,i)=>[c.key,even?1/mine.length:n[i]/sum]));out.work=work;return out;
}
/* В этом заходе (step — шаг маршрута) работа делается; шага у скана нет — считаем, что да. */
function repVisitDoes(lw,key,station,step,work){
 const s=Number.isInteger(step)?((lw.visits&&lw.visits.get(key))||[])[step]:null;return !s||s.code!==station||s.works.includes(work);
}

/* Расчёт строки заказа тяжёлый (форма, план резки) — одна позиция считается
   один раз, сколько бы её стёкол ни отсканировали. Прайс правят в Master
   Data — тогда память сбрасывается целиком. */
let repLineMemo={stamp:'',map:new Map()};
/* Отпечаток прайса — один раз на отрисовку (erp/read-scope): его спрашивает
   каждая строка каждого скана, на старте 3 мес. — 3 с (задание «База», П4). */
function repCatalogStamp(){return readMemo('repCatalogStamp',[DB.serviceRate],repCatalogStampBuild);}
function repCatalogStampBuild(){let h=0;(DB.serviceRate||[]).forEach(r=>{const s=r?r.id+'|'+r.station+'|'+JSON.stringify(r.tiers||[]):'';for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))|0;});return (DB.serviceRate||[]).length+':'+h;}
function repLineWork(o,l,geo,tag){
 const stamp=repCatalogStamp();if(repLineMemo.stamp!==stamp)repLineMemo={stamp,map:new Map()};
 const key=[o.id,o.updatedAt||'',l.id,tag].join('|');
 if(repLineMemo.map.has(key))return repLineMemo.map.get(key);
 let out={rows:[],plan:{valid:false},comps:[],unitType:''};
 try{out={
  rows:salesLineChargeRows(geo,o).map(row=>({row,station:repChargeStation(row),rate:salesChargePricingState(geo,row,o).catalogRate})).filter(x=>x.station),
  plan:stkPlan(o,geo),
  comps:glassBatchComponents(o,l).filter(c=>!c.missing).map(c=>{const info=stkGlassInfo(c.pane,c.index,c.ply),mm=info.mm;return Object.assign({},c,{mm:mm||null,heat:info.heat||'Annealed'});}),
  unitType:(()=>{const m=salesMakeupById(o,l.makeupId);return m?(m.unitType==='single'&&(m.panes||[]).some(p=>p.category==='laminated')?'Laminated':docUnitLabel(m.unitType)):'';})(),
  /* Маршрут каждого стекла со своими работами по шагам — тот же, что на стикере. */
  visits:(()=>{const r=salesPrintRoute(geo,o,salesLineGeometryShape(geo),null),m=new Map();
   glassBatchComponents(o,l).forEach(c=>{const row=r.lites.find(x=>x.label==='Lite '+c.lite)||r.lites[c.index]||r.lites[0];m.set(c.key,row?row.stations.map(s=>({code:s.code,works:s.works||[]})):[]);});return m;})()
 };}catch(e){}
 if(repLineMemo.map.size>4000)repLineMemo.map=new Map();
 repLineMemo.map.set(key,out);return out;
}
/* Что сделано с одним стеклом на одной станции: площадь, толщина и работы
   с количеством в единице работы (in · ft² · pc) и $ по прайсу. */
/* visit — шаг маршрута скана (scan.step); у старых сканов без шага — номер
   захода со знаком минус (-1 первый, -2 второй). */
function repGlassWork(g,station,visit){
 const empty={area:null,mm:null,heat:'',unitType:'',works:[]};
 if(!g||!g.c||g.c.missing)return empty;
 const geo=stationGeo(g)||g.l,tag=typeof g.unit==='string'?g.unit:'',lw=repLineWork(g.o,g.l,geo,tag);
 const me=lw.comps.find(c=>c.key===g.c.key);if(!me)return empty;
 const lite=lw.plan&&lw.plan.valid?(lw.plan.lites||[]).find(x=>x.index===g.c.index):null;
 let area=null;try{area=stkPieceArea(geo,g.o,lite);}catch(e){}
 const works=[];
 /* Станция бывает в маршруте дважды: у ламината POLISH до закалки (плиты) и
    после склейки (Lami Polish). Работа засчитывается тому заходу, в маршрут
    которого она записана, а работы без своего захода — первому: иначе каждый
    заход получал бы все работы станции, и дюймы двоились. */
 const steps=(lw.visits&&lw.visits.get(g.c.key))||[],at=steps.map((s,i)=>s.code===station?i:-1).filter(i=>i>=0);
 let only=null;
 if(at.length>1){
  const i=Number.isInteger(visit)&&visit>=0?(at.includes(visit)?visit:at[0]):at[Math.min(-(visit||-1)-1,at.length-1)];
  only={first:i===at[0],mine:new Set(steps[i].works),any:new Set(at.flatMap(j=>steps[j].works))};
 }
 /* Строка кромки — на юнит, а не на лайт: у пакета «лайт 1 — Lami Polish, лайт 2 — Flat Polish» обе строки шли
    всем плитам станции (аудит Codex 04.12.2026: плита лайта 2 получала 43.2″ Lami Polish). Кромку засчитываем
    только стеклу, в чьём маршруте на этой станции есть эта работа, — настоящий проход. */
 const does=(c,w)=>((lw.visits&&lw.visits.get(c.key))||[]).some(s=>s.code===station&&s.works.includes(w));
 lw.rows.forEach(x=>{
  if(x.station!==station||!repRowFits(x.row,me))return;
  /* Две работы одной станции на разных стёклах (Sandblast Full на #1, Pattern на #4) делились между обоими: 6.25 + 6.25 ft² вместо 12.5
     (аудит 28.12.2026, А6). Работу маршрут по имени не называет — как раньше, поровну всем стёклам станции. */
  const by=repRowShares(x.row,g.l,lw,station),w=by?by.work:String(x.row.key).split(':')[0]==='EDGE'?repRowWorkId(x.row,g.l):'';
  if(w&&!does(me,w)||by&&!by.has(me.key))return;
  if(only&&(w&&only.any.has(w)?!only.mine.has(w):!only.first))return;
  const mates=lw.comps.filter(c=>repRowFits(x.row,c)&&(!w||does(c,w))&&stationRouteOf({o:g.o,l:g.l,c,unit:g.unit}).codes.includes(station)).length||1;
  const qty=by?x.row.basis*by.get(me.key):x.row.basis/mates;
  /* Операция без хвоста толщины («Flat Polish · 10 mm» → «Flat Polish») и числа панелей лами-полировки:
     толщина — своё поле, по ней и так можно разбить. */
  works.push({key:x.row.key,label:x.row.label,op:String(x.row.label).replace(/ · [\d.]+ mm$/,'').replace(/ · \d+ panels$/,''),unit:x.row.unit,qty,usd:x.rate==null||salesPricesHidden(g.o)?null:qty*x.rate});
 });
 return {area:area>0?area:null,mm:me.mm,heat:me.heat,unitType:lw.unitType,maker:repMaker(me.glassId),works};
}

/* День и час — по часам этого компьютера, как finToday. */
function repDay(iso){const d=new Date(iso);if(Number.isNaN(d.getTime()))return '';const p=v=>String(v).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());}
/* Тот же ответ, что repDay(iso)===day, но время программы (…Z) — сравнением
   строк: дата из каждого из сотен тысяч сканов на старте стоит секунду. */
function repDayTest(day){
 const a=new Date(day+'T00:00:00'),lo=a.toISOString(),hi=new Date(a.getFullYear(),a.getMonth(),a.getDate()+1).toISOString();
 return iso=>typeof iso==='string'&&iso.length===24&&iso[23]==='Z'?iso>=lo&&iso<hi:repDay(iso)===day;
}
function repHour(iso){const d=new Date(iso);return Number.isNaN(d.getTime())?-1:d.getHours();}

/* Факты работы: скан, который продвинул стекло. Разбитое (Recut) и вынутое
   из машины на IGU («waits for a pair») — не сделанная работа. Отменённый
   скан не считается. Сумма по работам — в мерах: дюймы, ft² работ, штуки. */
/* Поля заказа и строки для отчётов: PO, продажник, город клиента (основной
   адрес), условия оплаты, тип клиента, срок; у строки — отметка, размер,
   фигура или прямоугольник. Заказ считается один раз на сборку фактов. */
function repCustomerAddr(c){const list=c&&Array.isArray(c.addresses)?c.addresses:[];return list.find(a=>a&&a.isPrimary)||list.find(a=>a&&a.isInvoice)||list[0]||{};}
function repCustomerInfo(id){const c=salesFindCustomer(id)||{},a=repCustomerAddr(c);return {rep:c.salesRep||'',city:a.city||'',province:a.province||'',ctype:c.customerType||''};}
/* Что из клиента и условий оплаты попадает в факты — частью отпечатка кэша:
   смена Sales rep или срока оплаты не была видна отчёту до F5 (аудит Codex
   09.11.2026, F08). */
function repCustomerStamp(){return (DB.customer||[]).map(c=>{const a=repCustomerAddr(c);return [c.id,c.salesRep,c.customerType,a.city,a.province].join(':');}).join(',')+'|'+JSON.stringify(DB.financeTerms||[]);}
function repOrderInfo(o){
 const t=typeof finTermsFor==='function'?finTermsFor(o)||{}:{};
 return Object.assign(repCustomerInfo(o.customerId),{po:o.customerPo||'',terms:t.paymentMode==='credit'?'Credit':'Cash',due:o.dueDate||'',delivery:o.delivery==='delivery'?'Delivery':'Pickup'});
}
/* Размерная группа стекла по ft² одного стекла и производитель стекла из
   каталога — для разреза «какие стёкла» (владелец: «анализа не бывает мало»). */
function repSizeBand(ft2){return !(ft2>0)?'':ft2<10?'Under 10 ft²':ft2<30?'10–30 ft²':ft2<60?'30–60 ft²':'60 ft² and up';}
function repMaker(glassId){const g=glassId&&glassProductById(glassId);return g&&g.manufacturer||'';}
function repLineInfo(l){return {mark:l.mark||'',size:frac16((+l.width16||0)/16)+' × '+frac16((+l.height16||0)/16),shape:typeof salesListShapedLine==='function'&&salesListShapedLine(l)?'Shape':'Rectangle'};}
let repWorkCache={stamp:'',rows:null},repWorkDayCache={stamp:'',day:'',rows:null};
let repWorkBuilds=0;
function repWorkStamp(){
 const scans=DB.stationScan||[];let undone=0;scans.forEach(s=>{if(s.undoneAt)undone++;});
 return [scans.length,undone,DB.stationScanSeq,repCatalogStamp(),(DB.salesOrder||[]).map(o=>o.id+(o.updatedAt||'')).join(','),repCustomerStamp()].join('|');
}
/* day — только сканы этого дня (Overview и доска станции показывают
   сегодня): на старте не считать работу по всей истории сканов (задание
   «База», F5). Номер захода стекла на станцию считается по всем сканам. */
function repWorkFacts(day){
 const stamp=repWorkStamp();if(repWorkCache.stamp===stamp&&repWorkCache.rows)return day?repWorkCache.rows.filter(f=>f.day===day):repWorkCache.rows;
 if(day&&repWorkDayCache.stamp===stamp&&repWorkDayCache.day===day)return repWorkDayCache.rows;
 repWorkBuilds++;
 const rows=repWorkBuild(day?repDayTest(day):null,'');
 if(day)repWorkDayCache={stamp,day,rows};else repWorkCache={stamp,rows};
 return rows;
}
/* Одна станция за дни from…to (карточка станции на плане цеха, 21.11.2026):
   те же строки, что repWorkFacts() этой станции за эти дни, но без работы
   остальных станций и остальных дней года — «30 days» считали весь год всех
   станций (8.5 с на годовой базе). Год уже посчитан — берётся из него. */
let repWorkSpanCache={key:'',rows:null};
function repWorkSpan(station,from,to){
 const stamp=repWorkStamp(),key=stamp+'|'+station+'|'+from+'|'+to;
 if(repWorkCache.stamp===stamp&&repWorkCache.rows)return repWorkCache.rows.filter(f=>f.station===station&&f.day>=from&&f.day<=to);
 if(repWorkSpanCache.key===key)return repWorkSpanCache.rows;
 const a=new Date(to+'T00:00:00'),hiIso=new Date(a.getFullYear(),a.getMonth(),a.getDate()+1).toISOString(),loIso=new Date(from+'T00:00:00').toISOString();
 const inSpan=iso=>typeof iso==='string'&&iso.length===24&&iso[23]==='Z'?iso>=loIso&&iso<hiIso:(d=>d>=from&&d<=to)(repDay(iso));
 const rows=repWorkBuild(inSpan,station);repWorkSpanCache={key,rows};return rows;
}
/* inDay — только сканы этих дней; station — только эта станция (номер
   захода — по сканам стекла на этой же станции, другие станции на него не
   влияют). */
function repWorkBuild(inDay,station){
 const day=!!inDay;
 const index=stationPieceIndex(),batches=stationBatchIndex(),rows=[],orders=new Map(),lines=new Map(),visits=new Map();
 /* Юнит после сборки — сама сборка (стеклопакет на IGU, склейка на LAM), а
    не номер стекла в позиции: лайты одного пакета бывают из разных юнитов
    позиции, и «юниты» на выдаче считались бы по стёклам. */
 const asmAt=new Map(),built=new Map(),today=day?new Set():null;
 /* Номер захода считается только у стёкол этого дня. */
 if(day)(DB.stationScan||[]).forEach(s=>{if((!station||s.station===station)&&inDay(s.at))today.add(s.piece);});
 (DB.stationScan||[]).forEach(s=>{if(s.undoneAt||s.broken||!s.asm||!(s.unit||s.joined))return;const t=asmAt.get(s.asm);if(!t||s.at>t)asmAt.set(s.asm,s.at);});
 (DB.stationScan||[]).forEach(s=>{if(s.undoneAt||s.broken||!s.asm||!(s.unit||s.joined))return;const was=built.get(s.piece);if(!was||s.unit&&!was.unit)built.set(s.piece,{asm:s.asm,unit:!!s.unit,at:asmAt.get(s.asm)});});
 const oInfo=o=>{if(!orders.has(o.id))orders.set(o.id,repOrderInfo(o));return orders.get(o.id);},lInfo=l=>{if(!lines.has(l))lines.set(l,repLineInfo(l));return lines.get(l);};
 (DB.stationScan||[]).forEach(s=>{
  if(s.undoneAt||s.broken||s.park||station&&s.station!==station||today&&!today.has(s.piece))return;
  const vk=s.piece+'|'+s.station,nth=(visits.get(vk)||0)+1;visits.set(vk,nth);
  if(day&&!inDay(s.at))return;
  const g=stationGlass(s.piece,index,batches),w=g?repGlassWork(g,s.station,Number.isInteger(s.step)?s.step:-nth):{area:null,mm:null,heat:'',unitType:'',works:[]};
  const b=built.get(s.piece),unitKey=!g?'':b&&b.at<=s.at?'A:'+b.asm:g.o.id+'|'+g.l.id+'|'+g.unit;
  const sum=u=>w.works.filter(x=>x.unit===u).reduce((n,x)=>n+x.qty,0);
  const priced=w.works.filter(x=>x.usd!=null);
  rows.push({id:s.id,at:s.at,day:repDay(s.at),hour:repHour(s.at),station:s.station,machine:s.machine||'',personId:s.byId||s.by||'',person:s.by||'',piece:s.piece,
   orderId:g?g.o.id:'',order:g?g.o.businessNumber||'':'',customerId:g?g.o.customerId||'':'',priority:g?g.o.priority||'':'',
   glass:g&&g.c?g.c.glass:'',mm:w.mm,heat:w.heat,unitType:w.unitType,lite:g&&g.c?g.c.lite:'',batch:g&&g.entry?g.entry.batch.number:'',unitKey,
   area:w.area,works:w.works,inches:sum('in'),workFt2:sum('ft²'),pcs:sum('pc'),
   usd:priced.length?priced.reduce((n,x)=>n+x.usd,0):null,unpriced:w.works.length-priced.length,
   asm:s.asm||'',unitDone:!!(s.unit||s.joined),asmDone:(s.unit||s.joined)&&s.asm?s.asm:'',manual:!!s.manual,confirmedAt:s.confirmedAt||'',
   on:s.on||'',recut:g&&typeof g.unit==='string'?'Recut':'Original',sizeBand:repSizeBand(w.area),maker:w.maker||'',...(g?oInfo(g.o):{}),...(g?lInfo(g.l):{})});
 });
 return rows;
}
