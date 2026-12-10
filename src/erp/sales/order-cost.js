/* =====================================================================
   erp/sales/order-cost  ·  order-cost-1.0
   Себестоимость товара заказа и маржа: стекло по настоящему раскрою, Recut,
   покупное стекло, плёнка ламината, материалы обвязки — по закупочным ценам
   Master Data.
   IN : DB.cutPlan и DB.glassBatch (стекло листа → строка заказа),
        DB.glassSheet (закупка стекла), рецепт обвязки consPerUnitSaved /
        consPerUnit и перевод единиц consPerUnitOf (STOCK_API), карточки материалов
        и плёнки (interlayerProduct, слои из сохранённого макапа), DB.masterDataEvent
        (цена на день), Recut (unit «R…»), итоги заказа finOrderTotals
   OUT: orderCost(o) → {cost, revenue, margin, pct, target, glass, recut,
        film, materials, est, lines: Map lineId → то же по строке, miss};
        costReady(o), costWarm(owner, list, step, done) — расчёт заранее кусками;
        costCan(); DB.costSetup (накладные в месяц и цель), costTarget,
        costPeriodOverheads(from, to), costListNet(rows) — итог Sales после
        накладных, costSetupHTML (Data → Setup);
        salesCostPill(o) — пилюля Margin в шапке заказа и окошко разбивки;
        costPctText, costMoneyText

   Владелец, 07.12.2026 (по каталогу Optima): «себестоимость пока товара»;
   потом — накладные (утилиты, аренда, зарплаты) и цель маржи, «чтобы я
   знал, что для этого заказа я порезал свою маржу с 50 до 30 процентов».
   Видят только с галочкой Cost & margin («не все должны иметь доступ»);
   «маленькая пилюля» у статуса — окно в шапке «слишком большое и ломает
   визуал». «Рикат — потеря производства, значит минус от дохода»: стекло
   Recut идёт в себестоимость своей строки при выручке $0.

   Как считается:
   · Лист раскроя стоит цену ft² своей точки поставки × площадь листа минус
     куски, ушедшие в сток (S-). Отход делит весь батч — «процент батча»
     (владелец, 08.12.2026): листы одного стекла батча складываются, сумму
     делят все его стёкла (и Recut) по площади. Нет цены у одного листа —
     Partial у всех стёкол этого стекла батча. Кусок S- вместо листа — по
     цене ft² этого стекла.
   · Точка поставки — того же поставщика, что лист плана: того же размера,
     иначе любого; у другого поставщика цену не берём — «No price · точка»
     (аудит Codex 08.12.2026, C3). План без поставщика (старый) — тот же
     размер, иначе любая точка, тогда est. Удалённую точку журнал Data
     хранит целиком: дни до удаления считаются по ней.
   · Цена — на день резки батча (первое cutStartedAt, иначе день раскроя):
     журнал Master Data хранит каждую смену цены «было → стало», правка
     прайса старые заказы не двигает. Материалы и плёнка — на тот же день
     заказа (первый из его батчей), до батча — сегодня. Валюта цены не CAD —
     не пересчитываем (курса в ERP нет): «USD price», себестоимость неполная.
   · Все деньги в ERP — CAD (владелец, 08.12.2026). Заказ в другой валюте —
     без маржи: пилюля «Cost …», в деньги Sales и отчёта не входит.
   · Себестоимость с любым «чего нет» (miss) неизвестна: колонки Sales
     (salesListValue), итоги, сортировка, Excel, архив и отчёт её не берут;
     ячейка показывает известную часть с Partial.
   · Ещё не порезано (квота, заказ до батча) — прикидка: ft² стекла /
     Used % — этого стекла за 30 дней (от 10 листов), иначе цеха за 30 дней,
     иначе этого стекла и цеха за всё время — × цена сегодня; помечено est.
   · Покупное стекло (без «We cut it») — цена ft² × площадь, без отхода.
   · Материалы — рецепт юнита склада расходников × цена единицы хранения
     (фут рамки, кг герметика и газа; упаковка — через «в упаковке»).
   · Плёнка ламината — закупочная цена ft² одного слоя 0.38 мм (как и цена
     продажи) × площадь юнита × слои плёнки макапа. Цена за ft² или m²; за
     рулон — через «в упаковке» (ft² в рулоне), иначе «Price unit».
   · Накладные (владелец, 08.12.2026): на заказы не делятся — «данные по
     чём покупаю и по чём продал есть, затраты известны, период известен:
     ничего не нужно вводить, система сама посчитает средний процент и сумму
     маржи». У заказа и строки — маржа товара (покупка → продажа), цель
     сравнивается с ней. Накладные в месяц — Data → Setup; в Sales под
     Margin $ и Margin % — итог за дни фильтра Created и он же после
     накладных этих дней (сумма в месяц × дни / 30.4375 — средний месяц
     365.25 / 12; дни — до сегодня). Подсказка — только когда список сужен
     одним Created: у списка одного клиента накладные фирмы не вычитаются.
   · Выручка — всё до HST, без депозита за скид; по строке — Line Total в
     той же доле. Лопнувший лист к заказу не относится (Reports → Plan vs
     actual).
   ===================================================================== */
const COST_EST_DAYS=30;
function costCan(){return typeof accessCost==='function'&&accessCost();}
function costNum(v){if(v==null||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;}

/* --------------------------- Цена на день --------------------------- */
/* Журнал Master Data по полю: «таблица|строка|поле» → правки по времени. */
function costLog(){
 const build=()=>{const m=new Map();(DB.masterDataEvent||[]).forEach(e=>{if(!e||!['purchasePrice','purchaseUnit','freightPct','currency','packs','packQty'].includes(e.field))return;const k=e.tbl+'|'+e.rowId+'|'+e.field;let a=m.get(k);if(!a)m.set(k,a=[]);a.push(e);});m.forEach(a=>a.sort((x,y)=>String(x.at).localeCompare(String(y.at))));return m;};
 return readOn()?readMemo('costLog',[DB.masterDataEvent],build):build();
}
/* Значение поля на день: первая правка после дня хранит в «было» то, что
   действовало в тот день; правок после — значит, нынешнее. */
function costField(tbl,row,field,day){
 if(!row)return null;
 const a=day&&costLog().get(tbl+'|'+row.id+'|'+field),later=a&&a.find(e=>String(e.at)>day);
 return later?later.was:row[field];
}
function costSizeDims(size){
 if(!size)return null;
 const m=String(size.key||'').match(/^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/);
 if(m)return {w:+m[1],h:+m[2]};
 return +size.w>0&&+size.h>0?{w:+size.w,h:+size.h}:null;
}
/* Удалённые точки поставки: журнал Data хранит строку целиком (md-log). */
function costGone(){
 const build=()=>(DB.masterDataEvent||[]).filter(e=>e&&e.tbl==='glassSheet'&&e.what==='Deleted'&&e.data&&typeof e.data==='object').map(e=>Object.assign({},e.data,{id:e.rowId,goneAt:e.at}));
 return readOn()?readMemo('costGone',[DB.masterDataEvent],build):build();
}
/* День создания строки по журналу Data (Created): точки ещё не было — в цену того дня она не идёт. */
function costBorn(){
 const build=()=>{const m=new Map();(DB.masterDataEvent||[]).forEach(e=>{if(e&&e.tbl==='glassSheet'&&e.what==='Created'&&!m.has(String(e.rowId)))m.set(String(e.rowId),String(e.at||''));});return m;};
 return readOn()?readMemo('costBorn',[DB.masterDataEvent],build):build();
}
/* Точки стекла на день: нынешние, созданные до этого дня, и удалённые после него (аудит 10.12.2026: новая точка, созданная
   после резки, меняла себестоимость уже порезанного стекла — 346,67 → 866,67 CAD). Точек на тот день не было вовсе (цены
   завели позже) — нынешние, как раньше. */
function costGlassRows(code,day){
 const C=String(code||'').toUpperCase(),of=s=>s&&String(s.productCode||'').toUpperCase()===C,born=day?costBorn():null;
 const now=(DB.glassSheet||[]).filter(of),gone=day?costGone().filter(s=>of(s)&&String(s.goneAt)>day):[];
 const then=now.filter(s=>!(born&&born.has(String(s.id))&&born.get(String(s.id))>day)).concat(gone);
 return then.length?then:now;
}
/* Упаковка на день резки: размер упаковки — как цена, из журнала (аудит 10.12.2026: цена старая, а упаковка — сегодняшняя). */
function costPackRow(tbl,x,day){
 if(!day)return x;const packs=costField(tbl,x,'packs',day),qty=costField(tbl,x,'packQty',day);
 const arr=Array.isArray(packs)?packs:(()=>{try{const v=JSON.parse(String(packs||''));return Array.isArray(v)?v:[];}catch(e){return [];}})();
 return Object.assign({},x,{packs:arr,packQty:+qty>0?+qty:null});
}
function costPointName(code,size){const d=costSizeDims(size);return [code,size&&size.supplier||'',d?d.w+'×'+d.h:''].filter(Boolean).join(' · ');}
/* Цена ft² стекла. У листа плана — точка его поставщика: того же размера,
   иначе любого; другой поставщик — нет цены. Лист без поставщика (старый
   план) — тот же размер, иначе любая, тогда guess (est.). Без листа
   (покупное, прикидка) — любая с ценой. */
function costGlassPrice(code,size,day){
 const all=costGlassRows(code,day);
 if(!all.length)return {ft2:null,miss:'No supply point · '+code};
 const d=costSizeDims(size),sup=size&&size.supplier||'';
 const same=s=>!!d&&s.sheetWIn!=null&&s.sheetHIn!=null&&Math.abs(Math.max(+s.sheetWIn,+s.sheetHIn)-Math.max(d.w,d.h))<0.51&&Math.abs(Math.min(+s.sheetWIn,+s.sheetHIn)-Math.min(d.w,d.h))<0.51;
 const priced=all.filter(s=>costNum(costField('glassSheet',s,'purchasePrice',day))!=null).sort((a,b)=>String(b.priceDate||'').localeCompare(String(a.priceDate||'')));
 const tests=sup?[s=>same(s)&&s.supplier===sup,s=>s.supplier===sup]:d?[same,()=>true]:[()=>true];
 let pick=null,at=0;tests.some((t,i)=>{pick=priced.find(t)||null;at=i;return !!pick;});
 if(!pick)return {ft2:null,miss:(sup?'No price · '+costPointName(code,size):'No purchase price · '+code)};
 const guess=!sup&&!!d&&at>0;
 const cur=String(costField('glassSheet',pick,'currency',day)||'CAD').toUpperCase();
 if(cur!=='CAD')return {ft2:null,miss:cur+' price · '+code};
 const price=costNum(costField('glassSheet',pick,'purchasePrice',day)),unit=mdUnitCode(costField('glassSheet',pick,'purchaseUnit',day),'sqft');
 const area=+pick.sheetWIn>0&&+pick.sheetHIn>0?pick.sheetWIn*pick.sheetHIn/144:null;
 const ft2=unit==='sqft'?price:unit==='sqm'?price/10.7639104:area&&['sheet','each','lite'].includes(unit)?price/area:null;
 if(ft2==null)return {ft2:null,miss:'Price unit · '+code};
 return {ft2:ft2*(1+(costNum(costField('glassSheet',pick,'freightPct',day))||0)/100),miss:'',guess};
}
/* Цена единицы хранения материала обвязки (фут рамки, кг остального). */
function costMatPrice(table,id,day){
 const x=mdById(table,id);if(!x)return {per:null,miss:'Material missing'};
 const name=x.name||id,price=costNum(costField(table,x,'purchasePrice',day));
 if(price==null)return {per:null,miss:'No purchase price · '+name};
 const cur=String(costField(table,x,'currency',day)||'CAD').toUpperCase();
 if(cur!=='CAD')return {per:null,miss:cur+' price · '+name};
 /* Сколько единиц хранения в единице закупки — склад (consPerUnitOf); у
    старой карточки без единицы — «в упаковке» за коробку, иначе сама единица. */
 const hx=costPackRow(table,x,day),unit=mdUnitCode(costField(table,x,'purchaseUnit',day),''),n=unit?consPerUnitOf(hx,table,unit):+hx.packQty>0?+hx.packQty:1;
 return n>0?{per:price/n,miss:''}:{per:null,miss:'Per pack not set · '+name};
}

/* Цена ft² одного слоя плёнки ламината (8.12.2026: «плёнку тоже в себестоимость»). */
function costFilmPrice(id,day){
 const x=mdById('interlayerProduct',id);if(!x)return {ft2:null,miss:'Interlayer missing'};
 const name=x.name||id,price=costNum(costField('interlayerProduct',x,'purchasePrice',day));
 if(price==null)return {ft2:null,miss:'No purchase price · '+name};
 const cur=String(costField('interlayerProduct',x,'currency',day)||'CAD').toUpperCase();
 if(cur!=='CAD')return {ft2:null,miss:cur+' price · '+name};
 const unit=mdUnitCode(costField('interlayerProduct',x,'purchaseUnit',day),'sqft'),pack=unit==='sqft'||unit==='sqm'?null:consPacks(costPackRow('interlayerProduct',x,day)).find(p=>p.unit===unit);
 const ft2=unit==='sqft'?price:unit==='sqm'?price/10.7639104:pack&&pack.qty>0?price/pack.qty:null;
 return ft2==null?{ft2:null,miss:'Price unit · '+name}:{ft2,miss:''};
}

/* ---------------------- Накладные и цель маржи ---------------------- */
/* Одна строка `main`: lines [{id, name, amount в месяц}], targetPct. Таблица своя: сервер закрывает её галочкой Cost &
   margin (erp_table_rule), у остальных её просто нет. */
DEFAULT.costSetup=[];
if(!Array.isArray(DB.costSetup))DB.costSetup=[];
function costSetupRow(){return (DB.costSetup||[]).find(r=>r&&r.id==='main')||null;}
function costOverheadTotal(r){return (r&&Array.isArray(r.lines)?r.lines:[]).reduce((n,l)=>n+(costNum(l&&l.amount)||0),0);}
function costTarget(){const r=costSetupRow(),v=r?costNum(r.targetPct):null;return v!=null&&v>0&&v<100?v:null;}
/* Накладные за дни с from по to (не дальше сегодняшнего): сумма в месяц ×
   дни / средний месяц. */
const COST_MONTH_DAYS=365.25/12;
function costPeriodOverheads(from,to){
 const total=costOverheadTotal(costSetupRow()),today=salesListDay(new Date());
 const a=String(from||'').slice(0,10),b=[String(to||'').slice(0,10)||today,today].sort()[0];
 if(!(total>0)||!/^\d{4}-\d{2}-\d{2}$/.test(a)||!/^\d{4}-\d{2}-\d{2}$/.test(b)||b<a)return null;
 const days=Math.round((Date.parse(b)-Date.parse(a))/864e5)+1;
 return {over:total*days/COST_MONTH_DAYS,days,from:a,to:b,total};
}
/* Итог Sales после накладных: дни — фильтр Created (только From — до
   сегодня, только To — от первого заказа списка), без него — от первого до
   последнего заказа. Margin $ и выручка — строк с полной себестоимостью.
   Список сужен ещё чем-то (клиент, представитель, статус, быстрый вид) —
   подсказки нет: накладные — у фирмы, а не у клиента (аудит Qwen 08.12.2026). */
function costListNarrow(){
 const p=salesListLoadPrefs(),f=p.filters||{};
 if(Object.keys(f).some(k=>k!=='created'&&typeof salesListFilterActive==='function'&&salesListFilterActive(f[k])))return true;
 if(p.quick&&p.quick!=='all')return true;
 if(typeof salesStatusFilter!=='undefined'&&salesStatusFilter)return true;
 return typeof salesListFind!=='undefined'&&!!String(salesListFind[salesListScope()]||'').trim()&&typeof mobilePhone==='function'&&mobilePhone();
}
function costListNet(rows){
 if(!costCan()||!(costOverheadTotal(costSetupRow())>0)||costListNarrow())return null;
 const d=typeof salesListDateParts==='function'?salesListDateParts(salesListLoadPrefs().filters.created):{};
 let cost=0,profit=0,first='',last='';
 rows.forEach(r=>{const a=salesListValue(r,'cost'),b=salesListValue(r,'profit'),c=salesListValue(r,'created');if(c){if(!first||c<first)first=c;if(!last||c>last)last=c;}if(a!=null&&b!=null){cost+=+a;profit+=+b;}});
 const dated=!!(d.simple&&(d.from||d.to)),p=costPeriodOverheads(dated&&d.from||first,dated?d.to||salesListDay(new Date()):last);if(!p)return null;
 const rev=cost+profit;
 return Object.assign(p,{profit,net:profit-p.over,pct:rev>0?(profit-p.over)/rev*100:null});
}

/* --------------------------- Стекло раскроя --------------------------- */
function costPlanDay(plan,b){
 let d='';(b&&b.items||[]).forEach(i=>{if(i.cutStartedAt&&(!d||i.cutStartedAt<d))d=i.cutStartedAt;});
 return d||plan.at||(b&&b.createdAt)||'';
}
/* Стёкла раскроя: стекло → {cost, area ft², sheet — его доля листов ft²,
   miss, guess}. «Процент батча» (владелец, 08.12.2026): листы одной группы
   раскроя (одно стекло батча) — цена ft² своего листа × (площадь − S-) —
   складываются, сумму делят все стёкла группы по площади. Два листа по
   $173.33: заказ A 78 ft², B 12 ft² → A $300.44, B $46.22. */
function costPlanPieces(plan){
 const memo=readOn()?readMemo('costPlan',[DB.cutPlan,DB.glassSheet,DB.masterDataEvent],()=>new WeakMap()):null;
 let out=memo&&memo.get(plan);if(out)return out;
 out=new Map();const day=costPlanDay(plan,glassBatchFind(plan.batch));
 (plan.groups||[]).forEach(g=>{
  let cost=0,pay=0,inches=0,miss='',guess=false;const pieces=[];
  (g.sheets||[]).forEach(s=>{
   const size=s.size||g.sheet,d=costSizeDims(size),own=(s.pieces||[]).reduce((n,p)=>n+p.w*p.h,0);if(!own||!d)return;
   const price=costGlassPrice(g.glass,size,day),area=Math.max(0,d.w*d.h/144-(+s.keep||0));
   pay+=area;inches+=own;if(price.miss)miss=miss||price.miss;else cost+=price.ft2*area;if(price.guess)guess=true;
   (s.pieces||[]).forEach(p=>pieces.push(p));
  });
  pieces.forEach(p=>{const share=p.w*p.h/inches;out.set(p.piece,{cost:miss?null:cost*share,area:p.w*p.h/144,sheet:pay*share,miss,guess});});
 });
 if(memo)memo.set(plan,out);return out;
}
/* Used % стекла для прикидки: этого стекла за 30 дней (листов хотя бы
   COST_USED_MIN), иначе цеха за 30 дней, иначе этого стекла за всё время
   (от COST_USED_MIN), иначе цеха за всё время (аудит Codex 08.12.2026, C5:
   свежий средний цеха вернее старой истории марки). Меньше листов — не
   своё: один полупустой лист Recut дал бы Used 7 % и себестоимость втрое. */
const COST_USED_MIN=10;
function costUsed(code){
 const build=()=>{
  const since=new Date(Date.now()-COST_EST_DAYS*864e5).toISOString(),recent=new Map(),ever=new Map(),add=(m,k,u,s)=>{const x=m.get(k)||{u:0,s:0,n:0};x.u+=u;x.s+=s;x.n++;m.set(k,x);};
  (DB.cutPlan||[]).forEach(p=>(p.groups||[]).forEach(g=>(g.sheets||[]).forEach(s=>{const d=costSizeDims(s.size||g.sheet),u=+s.used||0;if(!d||!u)return;const sheet=Math.max(u,d.w*d.h/144-(+s.keep||0)),k=String(g.glass||'').toUpperCase();
   [ever].concat(String(p.at||'')>=since?[recent]:[]).forEach(m=>{add(m,k,u,sheet);add(m,'*',u,sheet);});})));
  return {recent,ever};
 };
 const t=readOn()?readMemo('costUsed',[DB.cutPlan],build):build(),k=String(code||'').toUpperCase();
 const big=x=>x&&x.n>=COST_USED_MIN?x:null,x=big(t.recent.get(k))||t.recent.get('*')||big(t.ever.get(k))||t.ever.get('*');
 return x&&x.s>0?Math.min(1,x.u/x.s):1;
}

/* ------------------------------ Заказ ------------------------------ */
/* Посчитанное по записи базы живёт до любой записи (erp/read-scope);
   открытый черновик считается заново — его правят без записи. */
function costKeep(){return readMemo('costOrder',[DB.salesOrder,DB.cutPlan,DB.glassBatch,DB.glassSheet,DB.masterDataEvent,DB.recut,DB.costSetup],()=>new WeakMap());}
/* Себестоимость заказа уже посчитана (память costOrder живёт до записи) — для расчёта заранее кусками (C13). */
function costReady(o){return !!o&&(readOn()?costKeep().has(o):readScope(()=>costKeep().has(o)));}
/* Посчитать заранее, кусками ≤ 50 мс: list — заказы; step(done, total) после каждого куска; конец — done(). Новый вызов
   с тем же owner останавливает прежний. Браузер не замирает: «пусть не быстро, но не замораживает» (владелец). */
const costWarmJobs=new Map();
function costWarm(owner,list,step,done){
 const job={i:0};costWarmJobs.set(owner,job);
 const run=()=>{
  if(costWarmJobs.get(owner)!==job)return;
  const t=performance.now();readScope(()=>{while(job.i<list.length&&performance.now()-t<40)orderCost(list[job.i++]);});
  if(job.i<list.length){if(step)step(job.i,list.length);setTimeout(run,0);return;}
  costWarmJobs.delete(owner);if(done)done();
 };
 setTimeout(run,0);
}
function orderCost(o){
 if(!o)return null;
 const keep=readOn()&&o!==(typeof soDraft==='undefined'?null:soDraft)?costKeep():null;
 if(keep&&keep.has(o))return keep.get(o);
 const r=orderCostLive(o);if(keep)keep.set(o,r);return r;
}
/* Нормы обвязки в Data правили — рецепт строки (consPerUnitSaved) берётся
   заново (аудит Codex, C6). Нормы меняет только запись, а она сбрасывает
   память (READ_KEEP 'costConsFresh'): сверка — раз до следующей записи, а не
   на каждый кусок расчёта заранее (costWarm). */
function costConsFresh(){
 if(typeof consPerFresh!=='function')return;
 if(!readOn()){consPerFresh();return;}
 readMemo('costConsFresh',[DB.surroundRecipe].concat(typeof CONS_TABLES!=='undefined'?CONS_TABLES.map(t=>DB[t[0]]):[]),()=>{consPerFresh();return true;});
}
function orderCostLive(o){
 const today=new Date().toISOString(),lines=new Map(),cut=new Map(),seen=new Set();let cutDay='',planDay='';
 costConsFresh();
 const L=id=>{let x=lines.get(id);if(!x)lines.set(id,x={glass:0,glassFt2:0,sheetFt2:0,bought:0,est:0,estFt2:0,recut:0,recutN:0,film:0,filmFt2:0,materials:0,cost:0,revenue:null,margin:null,pct:null,guess:false,miss:new Set()});return x;};
 /* Порезанное и разложенное по листам: цена своего листа на день резки. */
 if(!salesIsQuote(o)&&o.id)glassBatchEntries(o.id).forEach(x=>{
  if(x.item.releasedAt)return;
  const plan=cutPlanFor(x.batch.number),pc=plan&&costPlanPieces(plan).get(x.item.piece);if(!pc)return;
  if(!seen.has(x.batch.number)){seen.add(x.batch.number);(x.batch.items||[]).forEach(i=>{if(i.cutStartedAt&&(!cutDay||i.cutStartedAt<cutDay))cutDay=i.cutStartedAt;});const d=plan.at||x.batch.createdAt||'';if(d&&(!planDay||d<planDay))planDay=d;}
  const l=L(x.part.lineId);if(pc.miss)l.miss.add(pc.miss);if(pc.guess)l.guess=true;
  if(String(x.item.unit).charAt(0)==='R'){l.recut+=pc.cost||0;l.recutN++;return;}
  l.glass+=pc.cost||0;l.glassFt2+=pc.area;l.sheetFt2+=pc.sheet;cut.set(x.part.key,(cut.get(x.part.key)||0)+1);
 });
 /* Материалы и плёнка — по цене на день резки заказа (первое cutStartedAt его батчей, иначе день раскроя), до батча —
    сегодня (аудит Qwen, Р4). */
 const priceDay=cutDay||planDay||today;
 (o.lines||[]).forEach(line=>{
  const l=L(line.id),p=salesLineCommercialPrice(line,o),units=p.qty||0,a=salesLineAreas(line,o),ft2=a.valid?a.actual:0;
  glassBatchComponents(o,line).forEach(c=>{
   if(c.missing){l.miss.add('Glass missing');return;}
   const g=costGlassPrice(c.glass,null,today);
   if(!glassComponentCut(c)){if(g.miss)l.miss.add(g.miss);l.bought+=(g.ft2||0)*ft2*units;return;}
   const left=Math.max(0,units-(cut.get(c.key)||0));if(!left)return;
   if(g.miss)l.miss.add(g.miss);l.est+=(g.ft2||0)*ft2*left/costUsed(c.glass);l.estFt2+=ft2*left;
  });
  /* Плёнка: слои каждого зазора склейки — по площади юнита. */
  const m=salesMakeupById(o,line.makeupId);
  (m&&m.panes||[]).forEach(pane=>{if(pane.category==='laminated')salesLamFilms(pane).forEach(f=>{
   const layers=salesInterlayerLayerCount(f.layers!=null?f.layers:2),fp=costFilmPrice(f.productId,priceDay);
   if(fp.miss){l.miss.add(fp.miss);return;}l.film+=fp.ft2*ft2*layers*units;l.filmFt2+=ft2*layers*units;
  });});
  let per=null;try{per=o===(typeof soDraft==='undefined'?null:soDraft)?consPerUnit(line,o):consPerUnitSaved(line,o);}catch(e){per=null;}
  (per||new Map()).forEach((q,key)=>{
   if(!Number.isFinite(q)){l.miss.add('Recipe incomplete');return;}
   const i=key.indexOf(':'),m=costMatPrice(key.slice(0,i),key.slice(i+1),priceDay);
   if(m.miss)l.miss.add(m.miss);else l.materials+=m.per*q*units;
  });
  l.lineTotal=p.line;
 });
 /* Все деньги в ERP — CAD (владелец, 08.12.2026): заказ в другой валюте —
    без выручки для маржи (аудит Codex C2, Qwen К1). */
 const cur=String(o.currency||'CAD').toUpperCase(),t=finOrderTotals(o),revenue=cur==='CAD'&&t&&t.complete?salesMoney(t.grand-(t.hst||0)-(t.skidDeposit||0)):null,k=revenue!=null&&t.subtotal>0?revenue/t.subtotal:0;
 const r={cost:0,target:costTarget(),revenue,margin:null,pct:null,glass:0,glassFt2:0,sheetFt2:0,bought:0,est:0,estFt2:0,recut:0,recutN:0,film:0,filmFt2:0,materials:0,guess:false,lines,miss:[]};
 const miss=new Set();if(cur!=='CAD')miss.add(cur+' order · no margin');
 lines.forEach(l=>{
  l.cost=l.glass+l.bought+l.est+l.recut+l.film+l.materials;
  if(revenue!=null&&l.lineTotal!=null){l.revenue=l.lineTotal*k;l.margin=l.revenue-l.cost;l.pct=l.revenue>0?l.margin/l.revenue*100:null;}
  ['cost','glass','glassFt2','sheetFt2','bought','est','estFt2','recut','recutN','film','filmFt2','materials'].forEach(f=>{r[f]+=l[f];});
  l.miss.forEach(m=>miss.add(m));if(l.guess)r.guess=true;
 });
 r.miss=[...miss];
 if(revenue!=null){r.margin=revenue-r.cost;r.pct=revenue>0?r.margin/revenue*100:null;}
 return r;
}

/* Заказ из архива на просмотре (archiveViewing) снова лежит в DB, но его
   маржа — числа строки архива на день ухода, а не сегодняшние цены (аудит
   Codex 08.12.2026, C9). Себестоимость неизвестна — null. */
function costArchived(o){
 const a=o&&typeof archiveIndex!=='undefined'&&archiveIndex.get(o.id),row=a&&a.row||{},c=costNum(row.cost),p=costNum(row.profit);
 if(!a||c==null)return null;
 return {cost:c,revenue:p==null?null:c+p,margin:p,pct:costNum(row.margin),target:costTarget(),glass:0,glassFt2:0,sheetFt2:0,bought:0,est:0,estFt2:0,recut:0,recutN:0,film:0,filmFt2:0,materials:0,guess:false,lines:new Map(),miss:[],archived:a.day||String(a.archivedAt||'').slice(0,10)};
}
function costOfShown(o){return typeof archiveViewing==='function'&&archiveViewing(o)?costArchived(o):orderCost(o);}

/* ------------------------------ Показ ------------------------------ */
function costMoneyText(v){return v==null?'—':(v<0?'−':'')+Math.abs(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});}
function costPctText(v){return v==null?'—':(v<0?'−':'')+Math.abs(v).toFixed(1)+'%';}
/* Убыток — красная; ниже цели или нет цены — жёлтая. */
function costTone(r){return r.margin!=null&&r.margin<0?'bad':r.miss.length||r.target!=null&&r.pct!=null&&r.pct<r.target?'warn':'ok';}
let salesCostOpenId=null;
function salesCostToggle(id){salesCostOpenId=salesCostOpenId===id?null:id;render();}
/* Пилюля у статуса заказа или квоты (вариант 1 владельца, 07.12.2026);
   клик — окошко разбивки. Без галочки Cost & margin её нет совсем. */
function salesCostPill(o){
 if(!costCan()||!o)return '';
 const r=costOfShown(o);if(!r||r.revenue==null&&!r.cost)return '';
 const id=String(o.id||'draft'),est=r.est>0||r.guess?'≈':'',open=salesCostOpenId===id;
 /* Чего-то нет в цене — маржи нет: известная часть себестоимости с «?», как Partial в Sales (аудит 10.12.2026: было «Margin 100% ?»). */
 const text=r.miss.length?'Cost '+est+costMoneyText(r.cost)+' ?':r.pct!=null?'Margin '+est+Math.round(r.pct)+'%':r.margin!=null?'Loss '+costMoneyText(-r.margin):'Cost '+costMoneyText(r.cost);
 return `<span class="cost-wrap"><button type="button" class="pill cost-pill ${costTone(r)}" data-cost-pill aria-expanded="${open}" ${onAct('click',salesCostToggle,id)}>${esc(text)}</button>${open?salesCostPop(o,r,id):''}</span>`;
}
function salesCostPop(o,r,id){
 const row=(label,note,v,cls)=>`<div class="cost-row${cls?' '+cls:''}"><span>${esc(label)}${note?` <small>· ${esc(note)}</small>`:''}</span><b>${esc(costMoneyText(v))}</b></div>`;
 const ft=v=>Math.round(v).toLocaleString('en-US')+' ft²',reasons=[...new Set(recutRowsOf(o.id).map(x=>x.reason).filter(Boolean))].join(', ');
 return `<div class="cost-pop" role="dialog" aria-label="Cost and margin" data-cost-pop><div class="cost-head"><b>Cost &amp; margin</b><button type="button" class="cost-x" aria-label="Close" ${onAct('click',salesCostToggle,id)}>×</button></div>`+
  (r.archived?`<div class="cost-row" data-cost-archived><span><small>As archived ${esc(r.archived)}</small></span></div>`:'')+
  (r.glass||r.sheetFt2?row('Glass',ft(r.sheetFt2)+' of sheets for '+ft(r.glassFt2)+(r.guess?' · est. price':''),r.glass):'')+
  (r.est?row('Glass, not cut',  'est. · '+ft(r.estFt2),r.est):'')+
  (r.bought?row('Glass, bought','',r.bought):'')+
  (r.recut?row('Recut '+r.recutN,['production loss',reasons].filter(Boolean).join(' · '),r.recut,'cost-loss'):'')+
  (r.film?row('Laminate film',ft(r.filmFt2)+' of layers',r.film):'')+
  (r.materials?row('Materials','spacer, sealant, gas',r.materials):'')+
  r.miss.slice(0,3).map(m=>`<div class="cost-miss" data-cost-miss>${esc(m)}</div>`).join('')+(r.miss.length>3?`<div class="cost-miss">+${r.miss.length-3} more</div>`:'')+
  `<div class="cost-row cost-sum"><span>Cost</span><b>${esc(costMoneyText(r.cost))}</b></div>`+
  `<div class="cost-row"><span>Sales <small>· before HST</small></span><span>${esc(costMoneyText(r.revenue))}</span></div>`+
  `<div class="cost-row cost-sum"><span>Margin</span><b class="cost-${costTone(r)}">${r.miss.length?'— · Partial':esc(costMoneyText(r.margin))+' · '+esc(costPctText(r.pct))}</b></div>`+
  (r.target!=null&&r.pct!=null&&!r.miss.length?`<div class="cost-row" data-cost-target><span>Target ${esc(String(r.target))}%</span><b class="cost-${costTone(r)}">${r.pct>=r.target?'+':'−'}${Math.abs(r.pct-r.target).toFixed(1)} pts</b></div>`:'')+
  `</div>`;
}

/* ------------------------- Data → Setup ------------------------- */
/* Карточка «Overheads & target margin» — только с галочкой Cost & margin. */
function costSetupEdit(fn){
 let r=costSetupRow();if(!r){r={id:'main',lines:[],targetPct:null};DB.costSetup.push(r);}
 if(!Array.isArray(r.lines))r.lines=[];fn(r);touch();render();
}
function costSetupLineAdd(){costSetupEdit(r=>r.lines.push({id:'oh-'+Date.now().toString(36),name:'',amount:null}));}
function costSetupLineSet(id,k,v){costSetupEdit(r=>{const l=r.lines.find(x=>x.id===id);if(!l)return;if(k==='name')l.name=String(v||'').slice(0,60);else{const n=v===''?null:Number(v);l.amount=n!=null&&Number.isFinite(n)&&n>=0?n:null;}});}
function costSetupLineRemove(id){costSetupEdit(r=>{r.lines=r.lines.filter(x=>x.id!==id);});}
function costSetupSet(k,v){costSetupEdit(r=>{const n=v===''?null:Number(v);if(k==='targetPct')r.targetPct=n!=null&&Number.isFinite(n)&&n>0&&n<100?n:null;});}
function costSetupHTML(){
 if(!costCan())return '';
 const r=costSetupRow()||{lines:[]},lines=Array.isArray(r.lines)?r.lines:[],total=costOverheadTotal(r);
 const table=slTable('mdSetupOverheads',{list:lines,id:l=>l.id,cls:'ncr-table',fill:'name',acts:50,empty:'No overheads',noun:l=>l.length+' line'+(l.length===1?'':'s'),
  columns:()=>[{k:'name',label:'Per month',type:'text',v:l=>l.name,cell:l=>`<input type="text" maxlength="60" placeholder="Rent" data-cost-line-name="${esc(l.id)}" value="${esc(l.name)}" ${onAct('change',costSetupLineSet,String(l.id),'name',EL_VALUE)}>`},
   {k:'amount',label:'Amount',type:'number',w:170,money:true,v:l=>l.amount,cell:l=>`<span class="md-num"><input type="number" min="0" step="0.01" data-cost-line-amount="${esc(l.id)}" value="${l.amount==null?'':l.amount}" ${onAct('change',costSetupLineSet,String(l.id),'amount',EL_VALUE)}><span class="mut">CAD</span></span>`}],
  row:i=>({attrs:` data-cost-line="${esc(i.x.id)}"`,last:`<button type="button" class="sm dl" aria-label="Remove" title="Remove" ${onAct('click',costSetupLineRemove,String(i.x.id))}>×</button>`})});
 return `<h3>Overheads &amp; target margin <span class="pill">Cost &amp; margin</span></h3><p class="mut">Per month. Taken off Sales totals for the chosen dates.</p>
  <div class="cost-setup" data-cost-setup>
   <div>${table}<div class="row md-setup-row"><button type="button" data-cost-line-add ${onAct('click',costSetupLineAdd)}>+ Line</button><span class="mut">Total per month</span><b data-cost-total>${esc(costMoneyText(total))}</b></div></div>
   <div class="cost-setup-side">
    <label class="cost-setup-target"><span>Target margin</span><span class="md-num"><input type="number" min="1" max="99" step="0.1" data-cost-target-pct value="${r.targetPct==null?'':r.targetPct}" ${onAct('change',costSetupSet,'targetPct',EL_VALUE)}><span class="mut">%</span></span></label>
    <p class="mut">Below the target — the Margin pill turns amber.</p>
   </div>
  </div>`;
}
