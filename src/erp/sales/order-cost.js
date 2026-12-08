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
   OUT: orderCost(o) → {cost, goods, over, revenue, margin, pct, grossMargin,
        grossPct, target, glass, recut, film, materials, est, lines: Map lineId
        → то же по строке, miss}; costCan(); DB.costSetup (накладные и цель),
        costOverheadRate, costTarget, costSetupHTML (Data → Setup);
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
   · Лист раскроя стоит цену ft² его точки поставки × площадь листа минус
     куски, ушедшие в сток (S-); эту сумму делят стёкла листа по площади —
     отход листа оплачивают его стёкла. Кусок S- вместо листа — по цене ft²
     этого стекла.
   · Цена — на день резки батча (первое cutStartedAt, иначе день раскроя):
     журнал Master Data хранит каждую смену цены «было → стало», правка
     прайса старые заказы не двигает. Валюта не CAD — не пересчитываем
     (курса в ERP нет): строка «USD price», себестоимость неполная.
   · Ещё не порезано (квота, заказ до батча) — прикидка: ft² стекла /
     средний Used % этого стекла за 30 дней × цена сегодня; помечено est.
   · Покупное стекло (без «We cut it») — цена ft² × площадь, без отхода.
   · Материалы — рецепт юнита склада расходников × цена единицы хранения
     (фут рамки, кг герметика и газа; упаковка — через «в упаковке»).
   · Плёнка ламината — закупочная цена ft² одного слоя 0.38 мм (как и цена
     продажи) × площадь юнита × слои плёнки макапа. Цена за ft² или m²; за
     рулон — через «в упаковке» (ft² в рулоне), иначе «Price unit».
   · Накладные (владелец, 08.12.2026, вариант A): строки «в месяц» (аренда,
     утилиты, зарплаты…), ft² стекла в месяц и цель маржи — Data → Setup.
     Ставка = накладные в месяц / ft² в месяц — постоянная, пока владелец сам
     не сменит числа («утилиты фиксированные, цена за ft² очень редко
     меняется» — замерять по месяцам незачем). Подсказка рядом — ft² заказов
     в месяц за 3 полных месяца (и архив), на расчёт не влияет. Заказ несёт
     свои ft² × ставку, строка — свои; маржу за даты смотрят в Sales.
     Cost, Margin в пилюле, колонках и архиве — уже с накладными; цель
     сравнивается с маржой после них. Без периода или накладных — только товар.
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
 const build=()=>{const m=new Map();(DB.masterDataEvent||[]).forEach(e=>{if(!e||!['purchasePrice','purchaseUnit','freightPct','currency'].includes(e.field))return;const k=e.tbl+'|'+e.rowId+'|'+e.field;let a=m.get(k);if(!a)m.set(k,a=[]);a.push(e);});m.forEach(a=>a.sort((x,y)=>String(x.at).localeCompare(String(y.at))));return m;};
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
/* Цена ft² стекла: точка поставки того же размера и поставщика, иначе того
   же размера, иначе того же поставщика, иначе любая с ценой. */
function costGlassPrice(code,size,day){
 const C=String(code||'').toUpperCase(),all=(DB.glassSheet||[]).filter(s=>s&&String(s.productCode||'').toUpperCase()===C);
 if(!all.length)return {ft2:null,miss:'No supply point · '+code};
 const d=costSizeDims(size),sup=size&&size.supplier||'';
 const same=s=>!!d&&s.sheetWIn!=null&&s.sheetHIn!=null&&Math.abs(Math.max(+s.sheetWIn,+s.sheetHIn)-Math.max(d.w,d.h))<0.51&&Math.abs(Math.min(+s.sheetWIn,+s.sheetHIn)-Math.min(d.w,d.h))<0.51;
 const priced=all.filter(s=>costNum(costField('glassSheet',s,'purchasePrice',day))!=null).sort((a,b)=>String(b.priceDate||'').localeCompare(String(a.priceDate||'')));
 const pick=[s=>same(s)&&s.supplier===sup,same,s=>!!sup&&s.supplier===sup,()=>true].reduce((hit,test)=>hit||priced.find(test),null);
 if(!pick)return {ft2:null,miss:'No purchase price · '+code};
 const cur=String(costField('glassSheet',pick,'currency',day)||'CAD').toUpperCase();
 if(cur!=='CAD')return {ft2:null,miss:cur+' price · '+code};
 const price=costNum(costField('glassSheet',pick,'purchasePrice',day)),unit=mdUnitCode(costField('glassSheet',pick,'purchaseUnit',day),'sqft');
 const area=+pick.sheetWIn>0&&+pick.sheetHIn>0?pick.sheetWIn*pick.sheetHIn/144:null;
 const ft2=unit==='sqft'?price:unit==='sqm'?price/10.7639104:area&&['sheet','each','lite'].includes(unit)?price/area:null;
 if(ft2==null)return {ft2:null,miss:'Price unit · '+code};
 return {ft2:ft2*(1+(costNum(costField('glassSheet',pick,'freightPct',day))||0)/100),miss:''};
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
 const unit=mdUnitCode(costField(table,x,'purchaseUnit',day),''),n=unit?consPerUnitOf(x,table,unit):+x.packQty>0?+x.packQty:1;
 return n>0?{per:price/n,miss:''}:{per:null,miss:'Per pack not set · '+name};
}

/* Цена ft² одного слоя плёнки ламината (8.12.2026: «плёнку тоже в себестоимость»). */
function costFilmPrice(id,day){
 const x=mdById('interlayerProduct',id);if(!x)return {ft2:null,miss:'Interlayer missing'};
 const name=x.name||id,price=costNum(costField('interlayerProduct',x,'purchasePrice',day));
 if(price==null)return {ft2:null,miss:'No purchase price · '+name};
 const cur=String(costField('interlayerProduct',x,'currency',day)||'CAD').toUpperCase();
 if(cur!=='CAD')return {ft2:null,miss:cur+' price · '+name};
 const unit=mdUnitCode(costField('interlayerProduct',x,'purchaseUnit',day),'sqft'),pack=unit==='sqft'||unit==='sqm'?null:consPacks(x).find(p=>p.unit===unit);
 const ft2=unit==='sqft'?price:unit==='sqm'?price/10.7639104:pack&&pack.qty>0?price/pack.qty:null;
 return ft2==null?{ft2:null,miss:'Price unit · '+name}:{ft2,miss:''};
}

/* ---------------------- Накладные и цель маржи ---------------------- */
/* Одна строка `main`: lines [{id, name, amount в месяц}], monthFt2, targetPct. Таблица своя: сервер закрывает её галочкой Cost &
   margin (erp_table_rule), у остальных её просто нет. */
DEFAULT.costSetup=[];
if(!Array.isArray(DB.costSetup))DB.costSetup=[];
function costSetupRow(){return (DB.costSetup||[]).find(r=>r&&r.id==='main')||null;}
const COST_RATE_MONTHS=3;
function costOverheadTotal(r){return (r&&Array.isArray(r.lines)?r.lines:[]).reduce((n,l)=>n+(costNum(l&&l.amount)||0),0);}
function costTarget(){const r=costSetupRow(),v=r?costNum(r.targetPct):null;return v!=null&&v>0&&v<100?v:null;}
/* ft² заказов (Area ft² строки Sales), созданных с from по to включительно:
   в работе и в архиве. Квоты, черновики и отменённые не считаются. */
function costPeriodFt2(from,to){
 const build=()=>{
  let ft2=0,n=0;const inside=d=>{const x=String(d||'').slice(0,10);return x>=from&&x<=to;},off=s=>/cancel|draft/i.test(String(s||''));
  (DB.salesOrder||[]).forEach(o=>{if(!o||salesIsQuote(o)||off(o.status)||!inside(o.createdAt))return;const v=+salesListValue(salesListInfo(o),'area');if(v>0){ft2+=v;n++;}});
  if(typeof archiveIndex!=='undefined')archiveIndex.forEach(a=>{if(!a||a.kind!=='order'||off(a.status)||!inside(a.createdAt))return;const v=+(a.row&&a.row.area);if(v>0){ft2+=v;n++;}});
  return {ft2,n};
 };
 /* До следующей записи базы: архив и Save считают заказы вне отрисовки,
    и без памяти каждый заказ перебирал бы все заказы периода. */
 const k=[from,to,typeof storageBaseRev!=='undefined'?storageBaseRev:0,(DB.salesOrder||[]).length,typeof archiveIndex!=='undefined'?archiveIndex.size:0].join('|');
 if(costPeriodKeep.k!==k)costPeriodKeep={k,v:build()};
 return costPeriodKeep.v;
}
let costPeriodKeep={k:'',v:null};
/* Ставка накладных на ft²; нет накладных или ft² в месяц — null (только товар). */
function costOverheadRate(){
 const r=costSetupRow(),total=costOverheadTotal(r),month=r?costNum(r.monthFt2):null;
 return total>0&&month>0?{rate:total/month,month,total}:null;
}
/* Подсказка к полю ft² в месяц: заказы за 3 полных месяца. */
function costMonthHint(){const m=costRateMonths(),p=costPeriodFt2(m.from,m.to);return {month:p.ft2/COST_RATE_MONTHS,label:m.label};}
/* Последние 3 полных месяца до сегодняшнего: 8 декабря — с 1 сентября по 30 ноября. */
function costRateMonths(now){
 const d=now?new Date(now):new Date(),y=d.getFullYear(),mo=d.getMonth(),day=(yy,mm,dd)=>{const x=new Date(yy,mm,dd);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');};
 const a=new Date(y,mo-COST_RATE_MONTHS,1),b=new Date(y,mo,0),name=x=>x.toLocaleString('en-US',{month:'short'});
 return {from:day(y,mo-COST_RATE_MONTHS,1),to:day(y,mo,0),label:name(a)+' – '+name(b)+' '+b.getFullYear()};
}

/* --------------------------- Стекло раскроя --------------------------- */
function costPlanDay(plan,b){
 let d='';(b&&b.items||[]).forEach(i=>{if(i.cutStartedAt&&(!d||i.cutStartedAt<d))d=i.cutStartedAt;});
 return d||plan.at||(b&&b.createdAt)||'';
}
/* Стёкла раскроя: стекло → {cost, area ft², sheet — его доля листа ft², miss}. */
function costPlanPieces(plan){
 const memo=readOn()?readMemo('costPlan',[DB.cutPlan,DB.glassSheet,DB.masterDataEvent],()=>new WeakMap()):null;
 let out=memo&&memo.get(plan);if(out)return out;
 out=new Map();const day=costPlanDay(plan,glassBatchFind(plan.batch));
 (plan.groups||[]).forEach(g=>(g.sheets||[]).forEach(s=>{
  const size=s.size||g.sheet,d=costSizeDims(size),inches=(s.pieces||[]).reduce((n,p)=>n+p.w*p.h,0);if(!inches||!d)return;
  const price=costGlassPrice(g.glass,size,day),pay=Math.max(0,d.w*d.h/144-(+s.keep||0));
  (s.pieces||[]).forEach(p=>{const share=p.w*p.h/inches;out.set(p.piece,{cost:price.ft2==null?null:price.ft2*pay*share,area:p.w*p.h/144,sheet:pay*share,miss:price.miss});});
 }));
 if(memo)memo.set(plan,out);return out;
}
/* Used % стекла для прикидки: раскрои этого стекла за 30 дней, иначе за всё
   время — если листов хотя бы COST_USED_MIN; меньше — средний по цеху (один
   полупустой лист Recut дал бы Used 7 % и себестоимость втрое больше цены). */
const COST_USED_MIN=10;
function costUsed(code){
 const build=()=>{
  const since=new Date(Date.now()-COST_EST_DAYS*864e5).toISOString(),recent=new Map(),ever=new Map(),add=(m,k,u,s)=>{const x=m.get(k)||{u:0,s:0,n:0};x.u+=u;x.s+=s;x.n++;m.set(k,x);};
  (DB.cutPlan||[]).forEach(p=>(p.groups||[]).forEach(g=>(g.sheets||[]).forEach(s=>{const d=costSizeDims(s.size||g.sheet),u=+s.used||0;if(!d||!u)return;const sheet=Math.max(u,d.w*d.h/144-(+s.keep||0)),k=String(g.glass||'').toUpperCase();
   [ever].concat(String(p.at||'')>=since?[recent]:[]).forEach(m=>{add(m,k,u,sheet);add(m,'*',u,sheet);});})));
  return {recent,ever};
 };
 const t=readOn()?readMemo('costUsed',[DB.cutPlan],build):build(),k=String(code||'').toUpperCase();
 const big=x=>x&&x.n>=COST_USED_MIN?x:null,x=big(t.recent.get(k))||big(t.ever.get(k))||t.recent.get('*')||t.ever.get('*');
 return x&&x.s>0?Math.min(1,x.u/x.s):1;
}

/* ------------------------------ Заказ ------------------------------ */
/* Посчитанное по записи базы живёт до любой записи (erp/read-scope);
   открытый черновик считается заново — его правят без записи. */
function orderCost(o){
 if(!o)return null;
 const keep=readOn()&&o!==(typeof soDraft==='undefined'?null:soDraft)?readMemo('costOrder',[DB.salesOrder,DB.cutPlan,DB.glassBatch,DB.glassSheet,DB.masterDataEvent,DB.recut,DB.costSetup],()=>new WeakMap()):null;
 if(keep&&keep.has(o))return keep.get(o);
 const r=orderCostLive(o);if(keep)keep.set(o,r);return r;
}
function orderCostLive(o){
 const today=new Date().toISOString(),lines=new Map(),cut=new Map();
 const L=id=>{let x=lines.get(id);if(!x)lines.set(id,x={glass:0,glassFt2:0,sheetFt2:0,bought:0,est:0,estFt2:0,recut:0,recutN:0,film:0,filmFt2:0,materials:0,unitFt2:0,goods:0,over:0,cost:0,revenue:null,margin:null,pct:null,miss:new Set()});return x;};
 /* Порезанное и разложенное по листам: цена своего листа на день резки. */
 if(!salesIsQuote(o)&&o.id)glassBatchEntries(o.id).forEach(x=>{
  if(x.item.releasedAt)return;
  const plan=cutPlanFor(x.batch.number),pc=plan&&costPlanPieces(plan).get(x.item.piece);if(!pc)return;
  const l=L(x.part.lineId);if(pc.miss)l.miss.add(pc.miss);
  if(String(x.item.unit).charAt(0)==='R'){l.recut+=pc.cost||0;l.recutN++;return;}
  l.glass+=pc.cost||0;l.glassFt2+=pc.area;l.sheetFt2+=pc.sheet;cut.set(x.part.key,(cut.get(x.part.key)||0)+1);
 });
 (o.lines||[]).forEach(line=>{
  const l=L(line.id),p=salesLineCommercialPrice(line,o),units=p.qty||0,a=salesLineAreas(line,o),ft2=a.valid?a.actual:0;
  l.unitFt2+=ft2*units;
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
   const layers=salesInterlayerLayerCount(f.layers!=null?f.layers:2),fp=costFilmPrice(f.productId,today);
   if(fp.miss){l.miss.add(fp.miss);return;}l.film+=fp.ft2*ft2*layers*units;l.filmFt2+=ft2*layers*units;
  });});
  let per=null;try{per=o===(typeof soDraft==='undefined'?null:soDraft)?consPerUnit(line,o):consPerUnitSaved(line,o);}catch(e){per=null;}
  (per||new Map()).forEach((q,key)=>{
   if(!Number.isFinite(q)){l.miss.add('Recipe incomplete');return;}
   const i=key.indexOf(':'),m=costMatPrice(key.slice(0,i),key.slice(i+1),today);
   if(m.miss)l.miss.add(m.miss);else l.materials+=m.per*q*units;
  });
  l.lineTotal=p.line;
 });
 const t=finOrderTotals(o),revenue=t&&t.complete?salesMoney(t.grand-(t.hst||0)-(t.skidDeposit||0)):null,k=revenue!=null&&t.subtotal>0?revenue/t.subtotal:0;
 const oh=costOverheadRate();
 const r={cost:0,goods:0,over:0,unitFt2:0,rate:oh?oh.rate:null,target:costTarget(),revenue,margin:null,pct:null,grossMargin:null,grossPct:null,glass:0,glassFt2:0,sheetFt2:0,bought:0,est:0,estFt2:0,recut:0,recutN:0,film:0,filmFt2:0,materials:0,lines,miss:[]};
 const miss=new Set();
 lines.forEach(l=>{
  l.goods=l.glass+l.bought+l.est+l.recut+l.film+l.materials;l.over=oh?l.unitFt2*oh.rate:0;l.cost=l.goods+l.over;
  if(revenue!=null&&l.lineTotal!=null){l.revenue=l.lineTotal*k;l.margin=l.revenue-l.cost;l.pct=l.revenue>0?l.margin/l.revenue*100:null;}
  ['cost','goods','over','unitFt2','glass','glassFt2','sheetFt2','bought','est','estFt2','recut','recutN','film','filmFt2','materials'].forEach(f=>{r[f]+=l[f];});
  l.miss.forEach(m=>miss.add(m));
 });
 r.miss=[...miss];
 if(revenue!=null){r.margin=revenue-r.cost;r.pct=revenue>0?r.margin/revenue*100:null;r.grossMargin=revenue-r.goods;r.grossPct=revenue>0?r.grossMargin/revenue*100:null;}
 return r;
}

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
 const r=orderCost(o);if(!r||r.revenue==null&&!r.cost)return '';
 const id=String(o.id||'draft'),est=r.est>0?'≈':'',open=salesCostOpenId===id;
 const text=r.pct!=null?'Margin '+est+Math.round(r.pct)+'%'+(r.miss.length?' ?':''):r.margin!=null?'Loss '+costMoneyText(-r.margin):'Cost '+costMoneyText(r.cost);
 return `<span class="cost-wrap"><button type="button" class="pill cost-pill ${costTone(r)}" data-cost-pill aria-expanded="${open}" ${onAct('click',salesCostToggle,id)}>${esc(text)}</button>${open?salesCostPop(o,r,id):''}</span>`;
}
function salesCostPop(o,r,id){
 const row=(label,note,v,cls)=>`<div class="cost-row${cls?' '+cls:''}"><span>${esc(label)}${note?` <small>· ${esc(note)}</small>`:''}</span><b>${esc(costMoneyText(v))}</b></div>`;
 const ft=v=>Math.round(v).toLocaleString('en-US')+' ft²',reasons=[...new Set(recutRowsOf(o.id).map(x=>x.reason).filter(Boolean))].join(', ');
 return `<div class="cost-pop" role="dialog" aria-label="Cost and margin" data-cost-pop><div class="cost-head"><b>Cost &amp; margin</b><button type="button" class="cost-x" aria-label="Close" ${onAct('click',salesCostToggle,id)}>×</button></div>`+
  (r.glass||r.sheetFt2?row('Glass',ft(r.sheetFt2)+' of sheets for '+ft(r.glassFt2),r.glass):'')+
  (r.est?row('Glass, not cut',  'est. · '+ft(r.estFt2),r.est):'')+
  (r.bought?row('Glass, bought','',r.bought):'')+
  (r.recut?row('Recut '+r.recutN,['production loss',reasons].filter(Boolean).join(' · '),r.recut,'cost-loss'):'')+
  (r.film?row('Laminate film',ft(r.filmFt2)+' of layers',r.film):'')+
  (r.materials?row('Materials','spacer, sealant, gas',r.materials):'')+
  r.miss.slice(0,3).map(m=>`<div class="cost-miss" data-cost-miss>${esc(m)}</div>`).join('')+(r.miss.length>3?`<div class="cost-miss">+${r.miss.length-3} more</div>`:'')+
  /* Вариант A владельца (08.12.2026): маржа товара, накладные, маржа после
     них и цель отдельной строкой. Без накладных — как было. */
  (r.rate!=null?`<div class="cost-row cost-sum"><span>Cost of goods</span><b>${esc(costMoneyText(r.goods))}</b></div>`+
   `<div class="cost-row"><span>Sales <small>· before HST</small></span><span>${esc(costMoneyText(r.revenue))}</span></div>`+
   `<div class="cost-row" data-cost-gross><span>Gross margin <small>· goods only</small></span><span>${esc(costMoneyText(r.grossMargin))} · ${esc(costPctText(r.grossPct))}</span></div>`+
   row('Overheads',Math.round(r.unitFt2).toLocaleString('en-US')+' ft² × $'+r.rate.toFixed(2),r.over)+
   `<div class="cost-row cost-sum"><span>Net margin</span><b class="cost-${costTone(r)}">${esc(costMoneyText(r.margin))} · ${esc(costPctText(r.pct))}</b></div>`
  :`<div class="cost-row cost-sum"><span>Cost</span><b>${esc(costMoneyText(r.cost))}</b></div>`+
   `<div class="cost-row"><span>Sales <small>· before HST</small></span><span>${esc(costMoneyText(r.revenue))}</span></div>`+
   `<div class="cost-row cost-sum"><span>Margin</span><b class="cost-${costTone(r)}">${esc(costMoneyText(r.margin))} · ${esc(costPctText(r.pct))}</b></div>`)+
  (r.target!=null&&r.pct!=null?`<div class="cost-row" data-cost-target><span>Target ${esc(String(r.target))}%</span><b class="cost-${costTone(r)}">${r.pct>=r.target?'+':'−'}${Math.abs(r.pct-r.target).toFixed(1)} pts</b></div>`:'')+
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
function costSetupSet(k,v){costSetupEdit(r=>{const n=v===''?null:Number(v);
 if(k==='targetPct')r.targetPct=n!=null&&Number.isFinite(n)&&n>0&&n<100?n:null;
 else if(k==='monthFt2')r.monthFt2=n!=null&&Number.isFinite(n)&&n>0?n:null;});}
function costSetupHTML(){
 if(!costCan())return '';
 const r=costSetupRow()||{lines:[]},lines=Array.isArray(r.lines)?r.lines:[],total=costOverheadTotal(r),oh=costOverheadRate();
 const table=slTable('mdSetupOverheads',{list:lines,id:l=>l.id,cls:'ncr-table',fill:'name',acts:50,empty:'No overheads',noun:l=>l.length+' line'+(l.length===1?'':'s'),
  columns:()=>[{k:'name',label:'Per month',type:'text',v:l=>l.name,cell:l=>`<input type="text" maxlength="60" placeholder="Rent" data-cost-line-name="${esc(l.id)}" value="${esc(l.name)}" ${onAct('change',costSetupLineSet,String(l.id),'name',EL_VALUE)}>`},
   {k:'amount',label:'Amount',type:'number',w:170,money:true,v:l=>l.amount,cell:l=>`<span class="md-num"><input type="number" min="0" step="0.01" data-cost-line-amount="${esc(l.id)}" value="${l.amount==null?'':l.amount}" ${onAct('change',costSetupLineSet,String(l.id),'amount',EL_VALUE)}><span class="mut">CAD</span></span>`}],
  row:i=>({attrs:` data-cost-line="${esc(i.x.id)}"`,last:`<button type="button" class="sm dl" aria-label="Remove" title="Remove" ${onAct('click',costSetupLineRemove,String(i.x.id))}>×</button>`})});
 const hint=costMonthHint();
 return `<h3>Overheads &amp; target margin <span class="pill">Cost &amp; margin</span></h3><p class="mut">Each order carries its ft² × overheads per ft². Only with the Cost &amp; margin box.</p>
  <div class="cost-setup" data-cost-setup>
   <div>${table}<div class="row md-setup-row"><button type="button" data-cost-line-add ${onAct('click',costSetupLineAdd)}>+ Line</button><span class="mut">Total per month</span><b data-cost-total>${esc(costMoneyText(total))}</b></div></div>
   <div class="cost-setup-side">
    <label class="cost-setup-target"><span>Glass per month</span><span class="md-num"><input type="number" min="1" step="1" placeholder="${hint.month>0?Math.round(hint.month):''}" data-cost-month-ft2 value="${r.monthFt2==null?'':r.monthFt2}" ${onAct('change',costSetupSet,'monthFt2',EL_VALUE)}><span class="mut">ft²</span></span></label>
    <div class="cost-row"><small data-cost-hint>${hint.month>0?'Orders ' +esc(hint.label)+': '+Math.round(hint.month).toLocaleString('en-US')+' ft² a month':'No orders in the last 3 months'}</small></div>
    <div class="cost-row cost-sum"><span>Overheads per ft²</span><b data-cost-rate>${oh?'$'+oh.rate.toFixed(2):'—'}</b></div>
    <label class="cost-setup-target"><span>Target margin</span><span class="md-num"><input type="number" min="1" max="99" step="0.1" data-cost-target-pct value="${r.targetPct==null?'':r.targetPct}" ${onAct('change',costSetupSet,'targetPct',EL_VALUE)}><span class="mut">%</span></span></label>
    <p class="mut">The rate stays until you change these numbers. Margin for any dates — Sales: Created filter, Cost and Margin columns. Below the target — the pill turns amber.</p>
   </div>
  </div>`;
}
