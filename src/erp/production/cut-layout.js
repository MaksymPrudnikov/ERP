/* =====================================================================
   erp/production/cut-layout  ·  cut-2.0
   Раскрой батча по листам: раскладка, правки руками, потери.
   IN : батч (erp/production/glass-batches), листы (DB.glassSheet),
        параметры реза по толщине (masterdata/cutting)
   OUT: DB.cutPlan — листы с местами стёкол, остаток, Used / Gross / Net

   Владелец, 17 сентября 2026, по своему проекту Perfect Cut:
   - между прямоугольниками зазора НЕТ; у фигур бордер уже включён в размер;
     Min distance — минимальная ширина реально отламываемой полосы;
   - Trim и Border — отступы от краёв листа (18 сентября): Trim X снизу,
     Trim Y слева, Border X сверху, Border Y справа; детали за эти линии
     не заходят;
   - «основной задачей является оптимизация под низший процент», приоритет
     лишь тянет деталь на первые листы;
   - сначала меньше физических листов, потом отходов и надломов; сток — бонус
     (18 сентября: «моя задача оптимизировать заказы под хороший процент, а не
     хорошо коллекционировать стекло в стоке»);
   - потери нужно видеть по каждому листу и по всем: по ним считают цену
     большого заказа;
   - раскладку правят руками: снять, положить, повернуть, перенести,
     закрепить деталь, заблокировать лист — «заблокированный лист будет
     первый в очереди, остальные после».
   Счёт потерь как у Perfect Cut: Gross Scrap — весь остаток листа,
   NetScrap — остаток за вычетом куска, который кладут на стеллаж,
   Used % = used / (used + net). Кусок на стеллаж программа только
   подсказывает; пока его не отметили «в сток», он отход и Net = Gross:
   «если мы его не выбрали, значит, оно не сток, а отход».
   ===================================================================== */
DEFAULT.cutPlan=[];
const CUT_STRATEGIES=[
 {k:'area',   order:(a,b)=>b.w*b.h-a.w*a.h,                       prefer:'more'},
 {k:'long',   order:(a,b)=>Math.max(b.w,b.h)-Math.max(a.w,a.h),   prefer:'more'},
 {k:'height', order:(a,b)=>b.h-a.h||b.w-a.w,                      prefer:'tall'},
 {k:'width',  order:(a,b)=>b.w-a.w||b.h-a.h,                      prefer:'wide'}
];
/* Точность раскроя. Владелец, 19 октября 2026: «DXF резать в точности к
   файлу, даже если там фракция к 1/256; файл мы не меняем от слова совсем;
   сменить можем только размер под Sales». Поэтому раскрой считает в долях
   1/16384″ (0,0016 мм): точный размер DXF складывается без потерь, а равные
   размеры остаются равными (двоичные доли — без ошибок округления). Сетка
   1/16″ (cutGrid16) осталась у обычного стекла и у правок руками. */
const CUT_Q=16384;
function cutRound(v){return Math.round(v*CUT_Q)/CUT_Q;}
function cutGrid16(v){return Math.round(v*16)/16;}
/* Четверть-обороты детали против часовой стрелки. Старые раскрои хранили
   только boolean `rot`: false → 0°, true → 90°. `rot` оставляем производным,
   чтобы прежние данные и код читались без потерь. */
function cutTurnValue(v,legacyRot){
 if(v!==undefined&&v!==null&&v!==''&&Number.isFinite(+v)){const n=Math.round(+v)%4;return n<0?n+4:n;}
 return legacyRot?1:0;
}
function cutPieceTurn(p){return cutTurnValue(p&&p.turn,p&&p.rot);}
function cutArea(w,h){return (+w||0)*(+h||0)/144;}
function cutFt2(v){return Math.round(v*100)/100;}
function cutPct(part,whole){return whole>0?Math.round(part/whole*1000)/10:0;}
/* ------------------------------ Детали ------------------------------ */
/* Контур формы для листа. Владелец, 21 сентября 2026: «у нас отображается
   квадрат — а как же резать шейп и скосы?» Стол сначала вырезает прямоугольную
   заготовку, а потом режет по этому контуру; на листе надо видеть оба.
   Точки — в дюймах от левого нижнего угла заготовки, ось Y вверх, как у листа.
   Зеркало в cuttingPoints уже применено, а отверстия и вырезы лежат в исходных
   координатах — их зеркалим здесь по той же оси (сумма min+max от зеркала не
   меняется, поэтому ось берётся из готового контура).
   Габарит контура обязан совпасть с заготовкой: разошлись — контур не отдаём,
   и стекло рисуется прямоугольником, как раньше. Лист не должен врать. */
function cutShapeGeom(lite,exact){
 const raw=((lite&&lite.cuttingPoints)||[]).map(p=>[+p[0],+p[1]]).filter(p=>Number.isFinite(p[0])&&Number.isFinite(p[1]));
 if(raw.length<3)return null;
 const xs=raw.map(p=>p[0]),ys=raw.map(p=>p[1]);
 const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
 if(Math.abs(x1-x0-(+lite.cutW||0))>1/16+1e-6||Math.abs(y1-y0-(+lite.cutH||0))>1/16+1e-6)return null;
 /* Заготовка формы — Billable footprint, а не размер реза: Safety border у
    скоса это место на листе, а не только строка в счёте. Владелец,
    21 сентября 2026, про белое поле вокруг формы у Perfect Cut: «это бордеры,
    которые мы добавляем, я почему-то не вижу в своём раскрое бордеры».
    Бордер ложится на ту сторону габарита, куда смотрит скос (`footprint.pad`),
    поэтому контур сдвигается внутрь на левый и нижний отступы. */
 const fp=(lite.footprint&&+lite.footprint.width>0&&+lite.footprint.height>0)?lite.footprint:null;
 /* Место откладывается ТОЛЬКО там, где скос. Владелец, 21 сентября 2026:
    «у тебя скосы только сверху — зачем расстояние между прямыми линиями слева
    и справа?» Незачем: прямая сторона режется как у прямоугольника, вплотную.
    Размер берём ровно из footprint Shape: Min distance оптимизатора его не
    увеличивает. */
 const side=v=>Math.max(0,+v||0);
 const raw4=(fp&&fp.pad)||{},L=side(raw4.left),B=side(raw4.bottom),R=side(raw4.right),T=side(raw4.top);
 /* Заготовка на сетке 1/16″ округляется ВВЕРХ: контур точный, и при
    округлении вниз правильный многоугольник или DXF не кратного 1/16″
    размера вылезал за заготовку до 0,8 мм — станочная выгрузка отказывала.
    Владелец, 26 сентября 2026: «делай б — такое стекло пойдёт на CNC, там
    доведут до правильного размера»; лишнее — не больше 1/16″. У DXF
    заготовка точная (exact): рез идёт ровно по файлу (владелец, 19.10). */
 const up=exact?cutRound:v=>Math.ceil(v*16-1e-3)/16;
 const w=fp?up(x1-x0+L+R):up(x1-x0),h=fp?up(y1-y0+B+T):up(y1-y0);
 const mx=lite.mirrored?v=>x0+x1-v:v=>v,
  exactAt=(px,py)=>[mx(px)-x0+L,py-y0+B],
  at=(px,py)=>exactAt(px,py).map(cutGrid16);
 const fg=(lite.result&&lite.result.featureGeometry)||{};
 const holes=(fg.holes||[]).map(o=>{const c=at(+o.center[0],+o.center[1]);return {x:c[0],y:c[1],d:+o.diameter||0};}).filter(o=>o.d>0&&Number.isFinite(o.x)&&Number.isFinite(o.y));
 const cutouts=[].concat(fg.cutouts||[],fg.hardware||[]).map(c=>(c.points||[]).map(q=>at(+q[0],+q[1]))).filter(q=>q.length>2);
 /* Safety border целиком лежит внутри этой внешней заготовки. Соседняя
    заготовка в оптимизации касается её границы без наружной прибавки. */
 const grip=Math.max(L,R,T,B);
 /* The placement/UI grid is 1/16″, but the controller contour must retain
    the source coordinates. Rounding a raked edge by 1/32″ can shift it by
    nearly 0.8 mm; keep that geometry separate and fail closed later if it
    does not fit inside the rounded footprint. */
 return {w,h,pad:grip,pts:raw.map(q=>[cutGrid16(q[0]-x0+L),cutGrid16(q[1]-y0+B)]),
  /* cuttingPoints already include the mirror; only holes/cutouts use exactAt. */
  machinePts:raw.map(q=>[q[0]-x0+L,q[1]-y0+B]),holes,cutouts};
}
/* Отверстия из DXF — метка на столе резки, не рез (владелец, 18.10.2026:
   «на режущем столе это будет 100 процентов метка»; стол метит ровно то, что
   в файле). Центр и радиус точно, без сетки 1/16″, в осях заготовки, как
   machinePts: у формы со своим контуром (row.pts) — со сдвигом на бордер
   слева и снизу, как в cutShapeGeom. Отверстия конструктора не метятся:
   Perfect Cut их не видит. def — фигура, по которой считан план лайта. */
function cutHoleMarks(lite,def,row){
 if(!cutDxf(def))return [];
 const raw=(lite.cuttingPoints||[]).map(p=>[+p[0],+p[1]]).filter(p=>Number.isFinite(p[0])&&Number.isFinite(p[1]));
 if(raw.length<3)return [];
 const fp=row.pts&&lite.footprint&&+lite.footprint.width>0&&+lite.footprint.height>0?lite.footprint.pad||{}:{};
 const L=Math.max(0,+fp.left||0),B=Math.max(0,+fp.bottom||0);
 const xs=raw.map(p=>p[0]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...raw.map(p=>p[1]));
 const mx=lite.mirrored?v=>x0+x1-v:v=>v,out=[];
 (def.manufacturingItems||[]).forEach(item=>{
  if(!item||item.type!=='hole'||!item.fromFile)return;
  /* Нечитаемый диаметр не выбрасываем: снимок листа откажет с причиной. */
  const r=inch(item.diameter)/2;
  shapeHoleCenters(item).forEach(c=>out.push({x:mx(+c[0])-x0+L,y:+c[1]-y0+B,r}));
 });
 return out;
}
/* Фигура, по которой считан план лайта: своя у лайта или общая строки. */
function cutLiteDef(line,lite){return lite&&lite.ownShape?salesLineLiteShape(line,lite.index):salesLineGeometryShape(line);}
function cutDxf(def){return !!(def&&def.source&&def.source.kind==='dxf');}
/* Стёкла батча как прямоугольные заготовки. У Shape размер уже включает
   Safety border на стороне скоса; оптимизатор его повторно не прибавляет. */
function cutPieces(batch,settings){
 /* План реза строки один на все её стёкла: считался заново на каждое. */
 const out=[],set=settings||{},nos=typeof glassBatchNumbers==='function'?glassBatchNumbers(batch):new Map(),plans=new Map();
 (typeof glassBatchActiveItems==='function'?glassBatchActiveItems(batch):[]).forEach(item=>{
  const part=batch.parts[item.part],o=salesRecord(part.orderId),l=o&&(o.lines||[]).find(x=>x.id===part.lineId);
  if(!o||!l)return;
  const c=glassBatchComponents(o,l).find(x=>x.key===part.key);if(!c||c.missing)return;
  /* Стекло Recut со своим чертежом режется по нему (erp/quality/recut). */
  const geo=typeof glassRecutLine==='function'?glassRecutLine(o,l,item.unit):l;
  let plan=plans.get(geo);
  if(!plan){try{plan=salesEffectiveCuttingPlan(geo,salesLineGeometryShape(geo),o);}catch(e){plan={valid:false};}plans.set(geo,plan);}
  const lite=plan.valid&&(plan.lites||[]).find(x=>x.index===c.index);if(!lite||!(+lite.cutW>0)||!(+lite.cutH>0))return;
  /* Стекло из прошлого батча режется первым: приоритет 10, пока его не
     поменяли руками (владелец, 5 октября 2026: «дата выполнения ближе»). */
  let own=set[item.piece]||{};if(item.from&&own.priority==null)own=Object.assign({},own,{priority:10});
  const row=cutPieceFrom(o,l,c,lite,item.piece,item.unit,own,nos.get(item.piece),geo);
  const marks=cutHoleMarks(lite,cutLiteDef(geo,lite),row);
  if(marks.length)row.marks=marks;
  out.push(row);
 });
 return out.sort((a,b)=>a.piece.localeCompare(b.piece));
}
/* Строка одного стекла для укладчика. Общая у батча и прикидки из Sales
   (erp/sales/cut-estimate): у них разные только номера стёкол. geo — строка,
   по которой считан план (у Recut со своим чертежом — его), по умолчанию l.
   Заготовка стекла из DXF — точный размер реза по файлу; у обычного стекла —
   по сетке 1/16″, как всегда. */
function cutPieceFrom(o,l,c,lite,piece,unit,own,no,geo){
 own=own||{};
 const g=glassProductById(c.glassId);
 const mm=+((g&&g.thicknessMm)||lite.thickness)||0;
 const shaped=!!(typeof stkShapeOf==='function'&&stkShapeOf(lite));
 const exact=cutDxf(cutLiteDef(geo||l,lite)),size=exact?cutRound:cutGrid16;
 const geom=shaped?cutShapeGeom(lite,exact):null;
 const row={piece,no:no||0,key:c.key,unit,orderId:o.id,order:o.businessNumber||'',customer:salesCustomerDisplay(o.customerId),
  line:o.lines.indexOf(l)+1,mark:l.mark||'',lite:c.lite,glass:c.glass,mm,
  w:geom?geom.w:size(+lite.cutW),h:geom?geom.h:size(+lite.cutH),shape:shaped,
  off:!!own.off,priority:cutPriority(own.priority),norot:!!own.norot};
 /* Контур кладётся только формам, и только когда есть что класть: укладчик
    копирует стекло на каждый из сотен вариантов (`cutFillOrder`), и три
    лишних поля у прямоугольника стоили 60 % времени Build — тест 2 шёл
    2,6 с вместо 1,65 с. */
 const pat=glassPatternOf(g);
 if(pat){row.dir=salesPatternDeg(geo||l,c.index);row.lay=cutPatternLay(row.dir,pat);if(own.across){row.lay=1-row.lay;row.across=true;}}
 if(geom){row.pts=geom.pts;row.machinePts=geom.machinePts;if(geom.pad>0)row.pad=geom.pad;if(geom.holes.length)row.holes=geom.holes;if(geom.cutouts.length)row.cutouts=geom.cutouts;}
 return row;
}
/* Узорное стекло (владелец, 22.12.2026: «он не запрещать должен, а ложить как правило, а если есть возможность, то при необходимости
   давать управлять»; «базово пусть кладёт высоту стёкол по ширине листа»). dir — куда рисунок у готового стекла: 90 — вдоль высоты,
   0 — вдоль ширины; lay — нужный поворот на листе: 0 — как есть, 1 — на 90°. X листа — его длинная сторона, кусок S- лежит так же, как
   лежал в своём листе (cutStockPieces). across — человек повернул такие стёкла поперёк. Follow pattern снят — как обычное стекло. */
function cutPatternLay(deg,pat){const d=Math.abs(+deg||0)%180,alongW=d<45||d>135;return alongW===(pat!=='short')?0:1;}
function cutFollows(p,params){return !!p&&p.lay!=null&&!!params&&params.follow!==false;}
/* Для укладчика стекло уже повёрнуто как надо и больше не крутится; после укладки cutLaidBack пишет поворот. */
function cutLaid(p,lay){return Object.assign({},p,{norot:true,lay},lay===1?{w:p.h,h:p.w}:null);}
function cutLaidBack(sheets,src){sheets.forEach(s=>s.pieces.forEach(q=>{const p=src.get(q.piece);if(p&&p.lay===1&&!cutPieceTurn(q)){q.turn=1;q.rot=true;}}));}
/* Входит ли стекло в поле W × H с тем поворотом, который ему можно. */
function cutFitsIn(p,W,H,params){
 const as=(w,h)=>w<=W+1e-6&&h<=H+1e-6;if(cutFollows(p,params))return p.lay?as(p.h,p.w):as(p.w,p.h);
 return as(p.w,p.h)||!!(params&&params.rotate)&&!p.norot&&as(p.h,p.w);
}
/* -------------------- Прикидка из Sales: номер EST --------------------
   Владелец, 2 октября 2026: отметить в Sales заказы и квоты и посмотреть их
   раскрой вместе — «только просмотр… ни в коем случае не лезть в раздел
   оптимизации, чтобы не спутать и не создать хаоса». Поэтому у прикидки
   номер EST, а не B-…: её план живёт в памяти вкладки (erp/sales/cut-estimate),
   в DB.cutPlan не попадает, touch() не зовёт, кусков стока не берёт. Движок
   тот же, что у батча, — цифры прикидки и батча не разойдутся.
   EST:<id записи> — одна запись отдельно, для сравнения «отдельно / вместе». */
function cutEstIs(number){return typeof number==='string'&&/^EST(:|$)/.test(number);}
function cutPiecesOf(number,settings){
 if(cutEstIs(number))return typeof cutEstPieces==='function'?cutEstPieces(number,settings||{}):[];
 return cutPieces(glassBatchFind(number),settings);
}
function cutPlanPut(number,plan){
 if(cutEstIs(number)){if(typeof cutEstPlanSet==='function')cutEstPlanSet(number,plan);return;}
 /* На месте, а не в конец: сдвиг строк заставил бы сравнивать все раскрои. */
 if(!Array.isArray(DB.cutPlan))DB.cutPlan=[];
 const i=DB.cutPlan.findIndex(p=>p&&p.batch===number);if(i>=0)DB.cutPlan[i]=plan;else DB.cutPlan.push(plan);
 touchScope(cutPlanScope(number));
}
/* Область записи раскроя: сам раскрой, его батч (Reset пишет в History) и
   куски стока (Build снимает со стока куски пересобранных листов, «В сток»
   добавляет). Перенос стёкол в другой
   батч (Move sheet, полка) трогает батчи и заказы — пишет полной записью. */
function cutPlanScope(number){return {cutPlan:[number],glassBatch:[number],stockOffcut:true,stockOffcutSeq:true};}
/* Куски стока, взятые раскроем, сервер сверяет (реестр CLOUD_CHECK,
   erp/cloud-sync): два компьютера, взявшие один кусок в разные батчи, — у
   второго конфликт, а не один кусок на два батча (личный аудит Claude
   09.11.2026, как F09). */
function cutSave(number){
 if(cutEstIs(number))return;
 touchScope(cutPlanScope(number));
}
/* Приоритет: 0 — нет (по умолчанию), 1 … 10 — самый срочный, как в
   Perfect Cut (владелец, 4 октября 2026: «перевернуть: 10 — самый срочный»;
   до этого самым срочным был 1, старые значения обнулены — DATA_FIXES 6).
   «Приоритизация базово 0 у всех, если она будет нужна — я сам выберу»
   (18 сентября 2026). cutPrioRank — порядок (без приоритета — последним),
   cutPrioWeight — вес срочности (0 у стекла без приоритета). */
function cutPriority(v){const n=Math.round(+v);return Number.isFinite(n)&&n>=0&&n<=10?n:0;}
function cutPrioRank(p){return p>0?11-p:11;}
function cutPrioWeight(p){return p>0?p:0;}
/* Размеры листов этого стекла из поставок Master Data. Лист всегда лёжа:
   длинная сторона — X по горизонтали, как на столе и в Perfect Cut
   (владелец, 18 сентября 2026: «ориентация щита должна быть по горизонтали»). */
/* Сначала размеры из поставок этого стекла, за ними — размеры цеха
   (Master Data → Cutting): их берут, когда поставок с размером нет, или
   кнопкой use first. Один размер — одна строка, даже если поставщиков два. */
function cutSheetOptions(glassCode){
 const seen=new Set(),out=[];
 (typeof glassSheetsFor==='function'?glassSheetsFor(glassCode):[]).filter(s=>s&&s.availability!=='inactive'&&+s.sheetWIn>0&&+s.sheetHIn>0)
  .map(s=>({w:Math.max(+s.sheetWIn,+s.sheetHIn),h:Math.min(+s.sheetWIn,+s.sheetHIn),supplier:s.supplier||'',productCode:s.productCode||glassCode}))
  .sort((a,b)=>b.w*b.h-a.w*a.h||String(a.supplier).localeCompare(String(b.supplier)))
  .forEach(s=>{const k=cutSheetKey(s);if(!seen.has(k)){seen.add(k);out.push(s);}});
 (typeof cutShopSizes==='function'?cutShopSizes():[]).forEach(s=>{const k=cutSheetKey(s);if(!seen.has(k)){seen.add(k);out.push({w:s.w,h:s.h,supplier:'',productCode:glassCode,shop:true});}});
 /* Листы этого стекла, что лежат на складе, подставляются сами (владелец
    17.11.2026: «те что есть в стоке — чтобы подставлялись сами для возможности
    оптимизации»). Размера нет в поставках — берётся не больше, чем свободно
    (владелец 18.11.2026): лежит минус занятое раскроями других батчей. */
 cutStockSheetSizes(glassCode).forEach(s=>{const k=cutSheetKey(s);if(!seen.has(k)){seen.add(k);out.push({w:s.w,h:s.h,supplier:'',productCode:glassCode,fromStock:true,onRack:s.onRack,free:s.free,batches:s.batches});}});
 return out;
}
/* Листы стекла на складе (erp/inventory/sheets): размер, сколько лежит,
   свободно и сколько занял раскрой каждого батча. Один раз за отрисовку —
   склад считается по всем движениям. */
function cutStockSheetSizes(glassCode){
 if(typeof invSheetRows!=='function')return [];
 const all=typeof readOn==='function'&&readOn()?readMemo('cutStockSheetSizes',[],()=>invSheetRows()):invSheetRows(),code=String(glassCode||'').toUpperCase();
 return all.filter(r=>r&&r.code.toUpperCase()===code&&!r.sizeMissing&&r.onRack>0).map(r=>({w:Math.max(r.w,r.h),h:Math.min(r.w,r.h),onRack:r.onRack,free:r.free,batches:r.batches}));
}
/* Ключ размера: «130x96». Второй лист того же размера со своими Trim и
   Border — «130x96#2»: «хочу добавить новый лист с теми же размерами, только
   уже без тримов и бордеров… специально для этого дела, потому что стекло
   овер» (владелец, 18 сентября 2026). */
function cutSheetKey(size){return size?(size.key&&(String(size.key).indexOf('#')>0||/^S-/.test(size.key)||+size.inset>0)?size.key:cutRound(size.w)+'x'+cutRound(size.h)):'';}
/* Offset — отступ со всех четырёх краёв листа в строке размера (владелец,
   14 октября 2026): «для стола Disai какой щит есть такой и есть, а для
   Maver мы всегда уменьшаем на 1/16 по кругу — лезвие, когда начинает
   тянуть от края, может толкнуть лист». По умолчанию 0. Лист в раскрое,
   на станции и в файле станка — меньше (130 × 96 → 129 7/8 × 95 7/8), ключ
   и склад — настоящего размера (erp/inventory: invPlanSize). */
function cutInsetRow(row,set){
 const inset=set&&+set.inset>0?+set.inset:0;
 return inset?Object.assign(row,{w:cutRound(row.w-2*inset),h:cutRound(row.h-2*inset),inset}):row;
}
function cutSizeOf(row){return Object.assign({key:row.key,w:row.w,h:row.h,supplier:row.supplier},+row.inset>0?{inset:+row.inset}:{});}
function cutBaseKey(key){return String(key||'').split('#')[0];}
/* Параметры прогона: по толщине, а отступы от краёв — свои у каждого размера
   листа: «Trim X Y Border для каждого размера индивидуальные… лучше сделать
   их отдельными и флексибл» (владелец, 18 сентября 2026).
   Порядок: размер листа в этом прогоне → весь прогон → размер листа в
   Master Data → толщина. */
function cutRunParams(mm,size,pick){
 const p=cutParamsFor(mm),key=cutSheetKey(size),own=typeof cutSheetTrim==='function'?cutSheetTrim(cutBaseKey(key)):null,run=pick||{};
 const row=Array.isArray(run.sizes)&&run.sizes.find(x=>x&&x.key===key)||{};
 const num=(v,fallback)=>v!=null&&v!==''&&Number.isFinite(+v)&&+v>=0?+v:fallback;
 /* Кусок со стеллажа уже резаный: кромку ему не обрезают, если не сказано иначе. */
 const fromStock=/^S-/.test(key);
 const edge=(f,base)=>num(row[f],fromStock?0:num(run[f],own&&own[f]!=null?own[f]:base));
 return Object.assign({},p,{
  trimX:edge('trimX',p.trim),trimY:edge('trimY',p.trim),borderX:edge('borderX',p.border),borderY:edge('borderY',p.border),
  minDist:num(row.minDist,num(run.minDist,p.minDist)),
  rotate:typeof run.rotate==='boolean'?run.rotate:p.rotate,follow:run.follow!==false,
  minOffcutW:num(run.minOffcutW,p.minOffcutW),minOffcutH:num(run.minOffcutH,p.minOffcutH),minOffcutFt2:num(run.minOffcutFt2,p.minOffcutFt2)});
}
function cutGroupParams(group,size){
 const use=size||group.sheet;
 const p=cutRunParams(group.mm,use,group.pick);
 return Object.assign(p,group.params&&(!size||cutSheetKey(use)===cutSheetKey(group.sheet))?{minDist:group.params.minDist,rotate:group.params.rotate}:{});
}
/* Рабочее поле листа между линиями: слева Trim Y, снизу Trim X, справа
   Border Y, сверху Border X. Ноль — левый нижний угол листа. */
function cutUsable(size,params){
 const x0=+params.trimY||0,y0=+params.trimX||0,x1=cutRound(size.w-(+params.borderY||0)),y1=cutRound(size.h-(+params.borderX||0));
 return {x0,y0,x1,y1,W:cutRound(x1-x0),H:cutRound(y1-y0)};
}
/* Trim X (снизу) и Trim Y (слева) в настройке — минимальная обрезка. Только
   узкий зазор до первой детали поглощаем тримом; широкая полоса остаётся
   отдельным отходом/стоком. Обе стороны по одному правилу: «мы обсуждали
   нижнюю левую сторону, вертикальную и горизонтальную… если система приняла
   решение, то пусть скажет» (владелец, 5 октября 2026).
   axis — по какой оси меряем: 'x' — левый край (Trim Y), 'y' — нижний (Trim X). */
function cutTrimAxis(axis){
 return axis==='y'?{pos:'y',len:'h',cross:'x',crossLen:'w',field:'trimX'}:{pos:'x',len:'w',cross:'y',crossLen:'h',field:'trimY'};
}
function cutEffectiveTrim(sheet,params,axis){
 const a=cutTrimAxis(axis),parts=cutTaken(sheet),minimum=+params[a.field]||0,md=+params.minDist||0;
 if(!parts.length)return minimum;
 const first=Math.min(...parts.map(p=>+p[a.pos])),gap=first-minimum;
 return gap>1e-6&&gap<md-1e-6?cutRound(first):minimum;
}
function cutEffectiveTrimY(sheet,params){return cutEffectiveTrim(sheet,params,'x');}
function cutEffectiveTrimX(sheet,params){return cutEffectiveTrim(sheet,params,'y');}
/* В соседних полосах нельзя оставлять уступ 5/16″ от общей линии трима:
   это отдельный узкий рез, а не полезный остаток. Слева полосы — ряды
   (перекрываются по высоте), снизу — столбцы (перекрываются по ширине). */
function cutTrimBands(sheet,axis){
 const a=cutTrimAxis(axis),parts=cutTaken(sheet),seen=new Set(),bands=[];
 parts.forEach(start=>{
  if(seen.has(start))return;
  const band=[start];seen.add(start);
  for(let i=0;i<band.length;i++)parts.forEach(p=>{
   if(!seen.has(p)&&p[a.cross]<band[i][a.cross]+band[i][a.crossLen]-1e-6&&band[i][a.cross]<p[a.cross]+p[a.crossLen]-1e-6){seen.add(p);band.push(p);}
  });
  bands.push({parts:band,left:Math.min(...band.map(p=>+p[a.pos])),lo:Math.min(...band.map(p=>+p[a.cross])),hi:Math.max(...band.map(p=>+p[a.cross]+p[a.crossLen]))});
 });
 return bands;
}
/* Запрет «не режется» — только для левого уступа. Снизу столбцы с уступом
   выравниваются, где можно (cutAlignTrim), но лист из-за уступа не
   бракуется: каждая полоска там не тоньше Min distance, а запрет на тесте
   владельца (102 × 144, 23 листа как у Perfect Cut) давал лишний лист. */
function cutTrimBandSlivers(sheet,params){
 const md=+params.minDist||0,trim=cutEffectiveTrimY(sheet,params);
 return cutTrimBands(sheet,'x').filter(b=>b.left-trim>1e-6&&b.left-trim<md-1e-6).map(b=>({reason:'minDist',width:cutRound(b.left-trim),required:md,x0:trim,x1:b.left,y0:b.lo,y1:b.hi}));
}
function cutAlignTrim(sheet,size,params){
 if(sheet.locked||(sheet.stock||[]).length)return false;
 const md=+params.minDist||0,u=cutUsable(size,params);
 if(md<=0)return false;
 let changed=false;
 ['x','y'].forEach(axis=>{
  const a=cutTrimAxis(axis),bands=cutTrimBands(sheet,axis);
  if(bands.length<2)return;
  const left=Math.min(...bands.map(b=>b.left)),target=Math.max(...bands.filter(b=>b.left-left<md-1e-6).map(b=>b.left));
  if(target-left<1e-6)return;
  const limit=axis==='x'?u.x1:u.y1;
  bands.forEach(b=>{
   const d=cutRound(target-b.left);
   if(d<1e-6||d>=md-1e-6||b.parts.some(p=>p.locked||p[a.pos]+p[a.len]+d>limit+1e-6))return;
   b.parts.forEach(p=>{p[a.pos]=cutRound(p[a.pos]+d);});changed=true;
  });
 });
 return changed;
}
/* Склад прогона: какие размеры листов берём и сколько их есть. «Иногда мы
   используем 10 листов 130 и 40 листов 144» (владелец, 18 сентября 2026):
   листы берутся по порядку списка, пока не кончится их количество. */
/* Куски со стеллажа (сток) этого стекла и толщины: такие же листы прогона,
   только штучные и уже оплаченные. «А где опция использовать тот сток —
   сейчас выглядит как накопление» (владелец, 20 сентября 2026). Сами они в
   рез не идут: пока человек не отметил кусок галочкой, его нет в прогоне. */
/* Кусок, уже отмеченный или уже лежащий в раскрое другого батча, занят:
   физически он один, и два батча его не поделят. */
function cutPlanStockKeys(p){
 const out=new Set();
 Object.keys(p.sheetPick||{}).forEach(glass=>((p.sheetPick[glass]||{}).sizes||[]).forEach(r=>{if(r&&/^S-/.test(r.key)&&r.off===false)out.add(r.key);}));
 (p.groups||[]).forEach(g=>g.sheets.forEach(s=>{if(s.size&&/^S-/.test(s.size.key||''))out.add(s.size.key);}));
 return out;
}
function cutStockClaims(exceptBatch){
 const out=new Map();
 (DB.cutPlan||[]).forEach(p=>{if(p&&p.batch!==exceptBatch)cutPlanStockKeys(p).forEach(k=>out.set(k,p.batch));});
 return out;
}
/* Как стекло лежало на листе: ширина и высота в осях листа. null — раскроя нет (порезано из стока). */
function cutPieceLaid(id){
 for(const p of DB.cutPlan||[])for(const g of p&&p.groups||[])for(const s of g.sheets||[]){const q=(s.pieces||[]).find(x=>x.piece===id);if(q&&+q.w>0&&+q.h>0)return {w:+q.w,h:+q.h};}
 return null;
}
function cutStockPieces(glassCode,mm,exceptBatch){
 /* Кусок узорного стекла не поворачивается: рисунок на нём идёт так же, как на листе, из которого он вырезан. */
 const busy=cutStockClaims(exceptBatch),keep=!!glassPatternOf(glassProductByCode(glassCode));
 const rows=(Array.isArray(DB.stockOffcut)?DB.stockOffcut:[]).filter(r=>r&&r.status==='stock'&&r.glass===glassCode&&(!mm||!r.mm||r.mm===mm)&&+r.w>0&&+r.h>0&&!busy.has(r.id));
 /* Порезан, лопнул или не найден (склад знает и из архива) — не предлагать. Порезанный этим же батчем остаётся в его раскрое. */
 const gone=rows.length?invOffcutGone():new Map();
 return rows.filter(r=>!gone.has(r.id)||!!exceptBatch&&gone.get(r.id)===exceptBatch)
  .map(r=>keep?{key:r.id,id:r.id,w:+r.w,h:+r.h,stock:true}:{key:r.id,id:r.id,w:Math.max(+r.w,+r.h),h:Math.min(+r.w,+r.h),stock:true})
  .sort((a,b)=>b.w*b.h-a.w*a.h||a.key.localeCompare(b.key));
}
function cutStockFor(glassCode,pick,mm,batch){
 const rows=cutSheetOptions(glassCode),own=pick&&Array.isArray(pick.sizes)?pick.sizes:null;
 /* Свои размеры батча (cutAddBatchSize) — только в этом прогоне. */
 const mine=(own||[]).filter(x=>x&&x.own&&+x.w>0&&+x.h>0);
 if(!rows.length&&!mine.length)return [];
 const out=rows.map(r=>{
  const set=own&&own.find(x=>x&&x.key===cutSheetKey(r));
  /* Лист со склада, которого нет в поставках: по умолчанию — сколько свободно
     этому батчу (его собственный раскрой не в счёт). Свободных нет — размер
     снят, пока человек сам не отметит его (on) или не впишет Qty. */
  const auto=r.fromStock&&!(set&&set.limit===0&&set.touched),free=auto?Math.max(0,Math.floor(+r.free||0)+((r.batches&&r.batches.get(batch))||0)):0;
  const limit=set&&+set.limit>0?Math.floor(+set.limit):auto?free:0;
  return cutInsetRow({key:cutSheetKey(r),w:r.w,h:r.h,supplier:r.supplier,limit,off:!!(set&&set.off)||auto&&!limit&&!(set&&set.on)},set);
 }).filter(r=>!r.off);
 mine.filter(x=>!x.off).forEach(x=>out.push(cutInsetRow({key:x.key,w:+x.w,h:+x.h,supplier:'',limit:+x.limit>0?Math.floor(+x.limit):0,off:false,own:true},x)));
 /* Строки «+ same size» этого прогона. */
 (own||[]).filter(x=>x&&x.base&&+x.w>0&&+x.h>0&&!x.off).forEach(x=>out.push(cutInsetRow({key:x.key,w:+x.w,h:+x.h,supplier:'',limit:+x.limit>0?Math.floor(+x.limit):0,off:false,base:x.base},x)));
 /* Отмеченные куски стока — штучные листы; площадь у них своя, поэтому
    укладчик берёт их, только если так уходит меньше квадратных футов. */
 (cutEstIs(batch)?[]:cutStockPieces(glassCode,mm,batch)).forEach(r=>{
  const set=own&&own.find(x=>x&&x.key===r.key);
  if(set&&set.off===false)out.push(cutInsetRow({key:r.key,w:r.w,h:r.h,supplier:'',limit:1,off:false,stock:true},set));
 });
 if(own&&own.length)out.sort((a,b)=>{
  const ia=own.findIndex(x=>x&&x.key===a.key),ib=own.findIndex(x=>x&&x.key===b.key);
  return (ia<0?99:ia)-(ib<0?99:ib);
 });
 return out;
}
/* Safety border формы уже входит в её Billable footprint (`p.w × p.h`).
   Оптимизатор работает с внешними границами готовых заготовок, поэтому между
   ними ничего больше не прибавляет: ни второй border, ни Min distance.
   Min distance ниже остаётся правилом для неломаемой полоски у линии реза. */
function cutGapBetween(){return 0;}
/* Полоска между деталью и линией реза: 0 или не меньше Min distance.
   «1/16 — это ошибка: сломать нельзя, слишком маленькое расстояние;
   отправлять на полировку — это время; а если это LowE — это брак, его
   нельзя полировать» (владелец, 18 сентября 2026). У краёв листа это
   держат линии Border, внутри полосы — это правило. */
function cutSliverOk(rest,params){return rest>=-1e-6&&(rest<=1e-6||rest>=(+params.minDist||0)-1e-6);}

/* ---------------------------- Раскладка ---------------------------- */
/* Гильотинные полосы: рез идёт через весь лист, как режет стол. У каждого
   листа свой размер из склада прогона и свои отступы от краёв. */
function cutPack(list,stock,paramsFor,strategy,fixed,mm){
 const sheets=(fixed||[]).map(s=>cutCloneSheet(s)),unplaced=[];
 const used=new Map();sheets.forEach(s=>used.set(s.size.key,(used.get(s.size.key)||0)+1));
 const room=size=>{const p=paramsFor(size),u=cutUsable(size,p);return {W:u.W,H:u.H,x0:u.x0,y0:u.y0,p};};
 const ways=(p,size)=>{
  const {W,H,p:pr}=room(size),a=[{w:p.w,h:p.h,turn:0,rot:false}];
  if(pr.rotate&&!p.norot&&p.w!==p.h)a.push({w:p.h,h:p.w,turn:1,rot:true});
  return a.filter(o=>o.w<=W+1e-6&&o.h<=H+1e-6);
 };
 /* Ориентация детали, открывающей полосу: больше штук в полосу, либо
    шире (полоса ниже), либо выше — у каждой стратегии своя. Разные стратегии
    дают разные раскладки, а лучшую выбирает cutScore. */
 const best=(list,W)=>list.slice().sort((a,b)=>strategy.prefer==='wide'?b.w-a.w||a.h-b.h:strategy.prefer==='tall'?b.h-a.h||a.w-b.w:Math.floor(W/b.w)-Math.floor(W/a.w)||a.h-b.h)[0];
 const order=list.slice().sort((a,b)=>cutPrioRank(a.priority)-cutPrioRank(b.priority)||strategy.order(a,b)||a.piece.localeCompare(b.piece));
 const push=(s,st,o,p)=>{
  const {x0,y0}=room(s.size),x=st.x;st.x=x+o.w;st.pieces.push(p);
  s.pieces.push({piece:p.piece,shape:!!p.shape,pad:+p.pad||0,x:cutRound(x0+x),y:cutRound(y0+st.y),w:cutRound(o.w),h:cutRound(o.h),turn:o.turn||0,rot:!!o.rot,locked:false});
 };
 /* Новый лист: первый размер склада, который ещё остался. */
 const open=p=>{
  for(const row of stock){
   if(row.limit&&(used.get(row.key)||0)>=row.limit)continue;
   if(!ways(p,row).length)continue;
   used.set(row.key,(used.get(row.key)||0)+1);
   const s={no:sheets.length+1,size:cutSizeOf(row),locked:false,stock:[],pieces:[],strips:[]};
   sheets.push(s);return s;
  }
  return null;
 };
 order.forEach(p=>{
  if(!stock.some(row=>ways(p,row).length)){unplaced.push({piece:p.piece,reason:'Larger than the sheet'});return;}
  for(const s of sheets){
   if(s.locked)continue;
   const {W,H}=room(s.size),list=ways(p,s.size);if(!list.length)continue;
   let done=false;
   for(const st of s.strips){
    const pr=paramsFor(s.size);
    const o=list.find(x=>cutSliverOk(st.h-x.h,pr)&&st.x+x.w<=W+1e-6);
    if(o){push(s,st,o,p);done=true;break;}
   }
   if(done)return;
   const usedH=s.strips.length?Math.max(...s.strips.map(x=>x.y+x.h)):0;
   const y=usedH;
   const o=best(list.filter(x=>y+x.h<=H+1e-6),W);
   if(o){const st={y,h:o.h,x:0,pieces:[]};s.strips.push(st);push(s,st,o,p);return;}
  }
  const s=open(p);
  if(!s){unplaced.push({piece:p.piece,reason:'No sheets left'});return;}
  const {W,H}=room(s.size),o=best(ways(p,s.size).filter(x=>x.h<=H+1e-6),W),st={y:0,h:o.h,x:0,pieces:[]};
  s.strips.push(st);push(s,st,o,p);
 });
 sheets.forEach(s=>{delete s.strips;});
 return {sheets,unplaced};
}
/* --------------------- Лист за листом: забить лист ---------------------
   Владелец, 18 сентября 2026: «в первую очередь максимально забить лист и
   оставить максимально мало вейстеджа»; «ложить стёкла близко друг к другу
   по горизонтали и вертикали, и если нужно поворачивать — поворачивать на
   90 градусов». Пример владельца: 144 × 102, девять стёкол 50 × 30 — шесть
   стоя в три столбика и три лёжа столбиком справа.
   Поэтому листы заполняются по одному. Для каждого листа пробуются сотни
   вариантов гильотинной укладки (каждый рез — сквозной, как режет стол):
   порядок стёкол, какой поворот пробовать первым, в какой свободный кусок
   класть, как резать остаток, рядами или столбиками. Берётся вариант, где на
   лист легло больше всего стекла; при равенстве — где больше срочных. */
const CUT_FILL_SORTS=[
 (a,b)=>b.w*b.h-a.w*a.h,
 (a,b)=>Math.max(b.w,b.h)-Math.max(a.w,a.h)||Math.min(b.w,b.h)-Math.min(a.w,a.h),
 (a,b)=>Math.min(b.w,b.h)-Math.min(a.w,a.h)||Math.max(b.w,b.h)-Math.max(a.w,a.h),
 (a,b)=>(b.w+b.h)-(a.w+a.h),
 (a,b)=>b.h-a.h||b.w-a.w,
 (a,b)=>b.w-a.w||b.h-a.h
];
/* Куда класть: меньше лишнего места, ближе по короткой или длинной стороне;
   последний — смотрит вперёд: сколько таких же стёкол ещё ляжет в этот кусок
   в этом повороте (не больше, чем их осталось). Так на листе 144 × 102
   девять стёкол 50 × 30 встают тремя столбиками стоя и столбиком лёжа. */
const CUT_FILL_PLACE=[
 (F,w,h)=>(F.w*F.h-w*h)+Math.min(F.w-w,F.h-h)*1e-6,
 (F,w,h)=>Math.min(F.w-w,F.h-h)+Math.max(F.w-w,F.h-h)*1e-6,
 (F,w,h)=>Math.max(F.w-w,F.h-h)+Math.min(F.w-w,F.h-h)*1e-6,
 (F,w,h,same)=>-Math.min(same,Math.floor((F.w+1e-6)/w)*Math.floor((F.h+1e-6)/h))*w*h+(F.w*F.h-w*h)*1e-6
];
/* Какой рез остатка: true — поперёк (верх на всю ширину куска). */
const CUT_FILL_SPLIT=[
 (rw,rh)=>rw<=rh,
 (rw,rh)=>rw>rh,
 (rw,rh,w,h)=>w*rh>rw*h,
 (rw,rh,w,h)=>w*rh<=rw*h
];
/* Один лист: u — поле между линиями, t — укладка столбиками (оси
   переставлены). Возвращает места стёкол в координатах листа и остаток. */
/* Что у стёкол листа не зависит от варианта — один раз на лист (cache):
   вид (тот же размер в любом повороте), сколько стёкол каждого вида, ранг
   срочности и место номера по алфавиту. В каждом из сотен вариантов это
   считалось заново: строка вида на каждое стекло и сравнение номеров
   localeCompare — четверть времени Build. Порядок и листы те же. */
function cutFillFacts(list,cache){
 const got=cache&&cache.get('#facts');if(got)return got;
 const ids=new Map(),kind=new Map();
 list.forEach(p=>{const k=Math.max(p.w,p.h)+'x'+Math.min(p.w,p.h);let i=ids.get(k);if(i===undefined)ids.set(k,i=ids.size);kind.set(p,i);});
 const count=new Int32Array(ids.size);kind.forEach(i=>{count[i]++;});
 const name=new Map();list.slice().sort((a,b)=>a.piece.localeCompare(b.piece)).forEach((p,i)=>name.set(p,i));
 const out={kind,count,name};if(cache)cache.set('#facts',out);return out;
}
/* Порядок стёкол варианта. cache — один на лист: у сотен вариантов всего
   несколько разных порядков, сортировать каждый раз незачем. */
function cutFillOrder(list,v,cache){
 const T=!!v.t,key=v.keys?null:(v.u?'u':'')+v.s+(T?'t':'');
 if(key&&cache&&cache.has(key))return cache.get(key);
 const F=cutFillFacts(list,cache);
 /* v.u — срочные первыми: приоритет тянет стекло на ранние листы, если лист
    от этого не хуже забит (выбор между вариантами решает площадь). */
 /* Копия стекла — только то, что читает укладка (t0 — само стекло). */
 const order=list.map(p=>({w:T?p.h:p.w,h:T?p.w:p.h,norot:p.norot,t0:p,fk:F.kind.get(p),fr:cutPrioRank(p.priority),fn:F.name.get(p),fv:v.keys?v.keys.get(p.piece):0}))
  .sort((a,b)=>(v.u?a.fr-b.fr:0)||(v.keys?a.fv-b.fv:CUT_FILL_SORTS[v.s](a,b))||a.fr-b.fr||a.fn-b.fn);
 if(key&&cache)cache.set(key,order);
 return order;
}
function cutFillSheet(list,u,params,v,cache){
 const T=!!v.t;
 const U=T?{x0:u.y0,y0:u.x0,x1:u.y1,y1:u.x1}:u;
 const free=[{x:U.x0,y:U.y0,w:cutRound(U.x1-U.x0),h:cutRound(U.y1-U.y0)}],placed=[],rest=[];
 const order=cutFillOrder(list,v,cache);
 let used=0,urgent=0;
 const left=cutFillFacts(list,cache).count.slice();
 for(let k=0;k<order.length;k++){
  const p=order[k];
  /* Лист забит — остальное сразу в остаток. */
  if(!free.length){for(;k<order.length;k++)rest.push(order[k].t0);break;}
  const same=left[p.fk]||1;
  const turn=params.rotate&&!p.norot&&p.w!==p.h,ways=[{w:p.w,h:p.h,turn:0,rot:false}].concat(turn?[{w:p.h,h:p.w,turn:1,rot:true}]:[]);
  if(v.r&&ways.length>1)ways.reverse();
  let best=null;
  for(let i=0;i<free.length;i++){
   const F=free[i];
   for(const o of ways){
    /* Внешняя коробка формы уже включает Safety border. Свободный кусок
       получает ровно её размер, без ещё одного зазора оптимизатора. */
    const W=o.w,H=o.h;
    if(W>F.w+1e-6||H>F.h+1e-6)continue;
    const rw=cutRound(F.w-W),rh=cutRound(F.h-H);
    /* Свободный прямоугольник ещё не линия реза: узкий остаток может
       слиться с соседним при другом направлении. Проверяет cutSheetCuts. */
    const sc=CUT_FILL_PLACE[v.p](F,W,H,same);
    if(!best||sc<best.sc-1e-9)best={sc,i,o,W,H,rw,rh};
   }
  }
  left[p.fk]=same-1;
  if(!best){rest.push(p.t0);continue;}
  const F=free[best.i];free.splice(best.i,1);
  const across=CUT_FILL_SPLIT[v.c](best.rw,best.rh,best.W,best.H);
  const right=across?{x:F.x+best.W,y:F.y,w:best.rw,h:best.H}:{x:F.x+best.W,y:F.y,w:best.rw,h:F.h};
  const top=across?{x:F.x,y:F.y+best.H,w:F.w,h:best.rh}:{x:F.x,y:F.y+best.H,w:best.W,h:best.rh};
  [right,top].forEach(r=>{if(r.w>1e-6&&r.h>1e-6)free.push({x:cutRound(r.x),y:cutRound(r.y),w:cutRound(r.w),h:cutRound(r.h)});});
  const x=cutRound(F.x),y=cutRound(F.y),q=p.t0;
  const w=T?best.o.h:best.o.w,h=T?best.o.w:best.o.h,quarter=w!==q.w?1:0;
  placed.push({piece:q.piece,shape:!!q.shape,pad:+q.pad||0,x:T?y:x,y:T?x:y,w,h,turn:quarter,rot:quarter===1,locked:false});
  used+=q.w*q.h;urgent+=cutPrioWeight(q.priority);
 }
 return {placed,rest,used,urgent};
}
const CUT_FILL_VARIANTS=(()=>{const out=[];for(let s=0;s<CUT_FILL_SORTS.length;s++)for(let r=0;r<2;r++)for(let p=0;p<CUT_FILL_PLACE.length;p++)for(let c=0;c<CUT_FILL_SPLIT.length;c++)for(let t=0;t<2;t++)out.push({s,r,p,c,t});return out;})();
/* ---------------- Полоса → столбик → стопка, как Perfect Cut ----------------
   Сравнение с Perfect Cut на 16 батчах владельца (5 октября 2026): там, где мы
   брали лишний лист, Perfect Cut резал лист полосами во всю ширину, полосу —
   на столбики, столбик — на стёкла одно над другим (уровни Y → Z → U в его
   схеме). Пример — 5 мм, лист 129 7/8 × 95 7/8: полоса 72″, в ней столбики
   «22 × 36 и над ним ещё 22 × 36» и «75 5/8 × 33 1/4 дважды»; так 16 стёкол
   ложатся на 2 листа, а не на 3. Владелец: «если укладка полоса — столбик —
   стопка лучше, чем то, что есть, и при любых тестах показывает себя лучше —
   бери». Поэтому это ещё один вариант листа: прогон выбирает его, только если
   так стекла на лист ложится больше.
   Полоса: высоту перебираем из высот стёкол и стопок по 2–3; столбики в
   полосе подбираются рюкзаком по ширине (шагами 1/16″: стекло вверх, полоса
   вниз — рюкзак не переполнит полосу; точный остаток проверяется после) — больше стекла в
   полосе; пустое место над столбиком добирается стёклами поуже. Каждая
   полоска отхода — 0 или не тоньше Min distance. Из полос берётся самая
   плотная (m=1 — самая высокая среди почти таких же плотных). t — полосы
   стоя, оси переставлены. */
const CUT_STACK_VARIANTS=[{stack:1,t:0,m:0},{stack:1,t:0,m:1},{stack:1,t:1,m:0},{stack:1,t:1,m:1}];
function cutStackSheet(list,u,params,v,cache){
 const T=!!v.t,E=1e-6,md=+params.minDist||0,ok=g=>cutSliverOk(g,params),q=x=>Math.ceil(x*16-E);
 const W=cutRound(T?u.y1-u.y0:u.x1-u.x0),H=cutRound(T?u.x1-u.x0:u.y1-u.y0),X0=T?u.y0:u.x0,Y0=T?u.x0:u.y0;
 /* Полоса у края листа отламывается вместе с Border: до края, не до линии. */
 const bR=+(T?params.borderX:params.borderY)||0,bT=+(T?params.borderY:params.borderX)||0;
 /* Типы стёкол и посчитанные полосы — одни на лист и сторону (cache):
    варианты m=0 и m=1 различаются только выбором полосы. */
 const shared=cache&&cache.get('#stack'+(T?'t':''));let all,memo;
 if(shared)({all,memo}=shared);
 else{
  /* Одинаковые стёкла — один тип; внутри типа срочные первыми. */
  const types=new Map();
  list.forEach(p=>{
   const w=T?p.h:p.w,h=T?p.w:p.h,turn=!!(params.rotate&&!p.norot&&p.w!==p.h),k=w+'x'+h+(turn?'':'n');
   if(!types.has(k))types.set(k,{ways:[{w,h,turn:0}].concat(turn?[{w:h,h:w,turn:1}]:[]).filter(o=>o.w<=W+E&&o.h<=H+E),items:[]});
   types.get(k).items.push(p);
  });
  all=[...types.values()].filter(t=>t.ways.length);
  all.forEach(t=>t.items.sort((a,b)=>cutPrioRank(a.priority)-cutPrioRank(b.priority)||a.piece.localeCompare(b.piece)));
  memo=new Map();if(cache)cache.set('#stack'+(T?'t':''),{all,memo});
 }
 const left=new Map(all.map(t=>[t,t.items.length]));
 /* Одна полоса высотой h из того, что осталось (left): столбики-стопки
    одного типа, рюкзак по ширине. */
 const strip=(h,left)=>{
  const cand=[];
  all.forEach(t=>{const n=left.get(t);if(!n)return;t.ways.forEach(o=>{
   if(o.h>h+E)return;
   let k=Math.min(n,Math.floor((h+E)/o.h));
   while(k>0&&!ok(cutRound(h-k*o.h)))k--;
   if(k>0)cand.push({t,o,k,w:q(o.w),area:k*o.w*o.h,max:Math.floor(n/k)});
  });});
  if(!cand.length)return null;
  /* Рюкзак ровно по ширине: dp[c] — наибольшая площадь при занятой ширине c.
     Кратные столбики — двоичным разложением. Оба поворота одного стекла
     делят одно количество: если рюкзак взял больше, чем есть, урезаем
     число таких столбиков и считаем заново. */
  const Wq=Math.floor(W*16+E);
  let pick=null;
  for(let round=0;round<12;round++){
   const items=[];
   cand.forEach(c=>{let m=Math.min(c.max,Math.floor(Wq/c.w));for(let s=1;m>0;s*=2){const n=Math.min(s,m);items.push({c,n,w:c.w*n,area:c.area*n});m-=n;}});
   const dp=new Float64Array(Wq+1).fill(-1);dp[0]=0;
   const take=new Uint8Array(items.length*(Wq+1));
   items.forEach((it,i)=>{for(let c=Wq;c>=it.w;c--){const a=dp[c-it.w];if(a>=0&&a+it.area>dp[c]+1e-9){dp[c]=a+it.area;take[i*(Wq+1)+c]=1;}}});
   /* Концы — от самого плотного; у стекла DXF ширина не на сетке, поэтому
      остаток полосы проверяем точной шириной взятых столбиков. У обычного
      стекла первый же конец проходит — как раньше. */
   const no=new Set();pick=null;
   for(;;){
    let end=-1;for(let c=Wq;c>=0;c--){if(dp[c]<0||no.has(c)||!ok(cutRound((Wq-c)/16+bR)))continue;if(end<0||dp[c]>dp[end]+1e-9)end=c;}
    if(end<=0)return null;
    const got=new Map();
    for(let i=items.length-1,c=end;i>=0&&c>0;i--)if(take[i*(Wq+1)+c]){got.set(items[i].c,(got.get(items[i].c)||0)+items[i].n);c-=items[i].w;}
    let width=0;got.forEach((n,c)=>{width+=n*c.o.w;});
    if(ok(cutRound(W-width+bR))){pick=got;break;}
    no.add(end);
   }
   const need=new Map();pick.forEach((n,c)=>need.set(c.t,(need.get(c.t)||0)+n*c.k));
   const over=[...need.keys()].find(t=>need.get(t)>left.get(t));
   if(!over)break;
   /* У перебравшего стекла урезаем столбик, который взят чаще всего. */
   const worst=[...pick.entries()].filter(([c])=>c.t===over).sort((a,b)=>b[1]-a[1])[0];
   worst[0].max=worst[1]-1;
  }
  const have=new Map(all.map(t=>[t,left.get(t)])),cols=[];
  [...pick.entries()].sort((a,b)=>b[0].w-a[0].w).forEach(([c,n])=>{
   for(let i=0;i<n;i++){const got=Math.min(c.k,have.get(c.t));if(got<1||!ok(cutRound(h-got*c.o.h)))break;have.set(c.t,have.get(c.t)-got);
    cols.push({w:c.o.w,stack:Array.from({length:got},()=>({t:c.t,o:c.o}))});}
  });
  if(!cols.length)return null;
  /* Пустое над столбиком — стёклами поуже, полоски вокруг 0 или ≥ Min distance. */
  cols.forEach(col=>{
   for(;;){
    const usedH=col.stack.reduce((a,s)=>a+s.o.h,0),gap=cutRound(h-usedH);if(gap<md-E)break;
    let best=null;
    all.forEach(t=>{if(!have.get(t))return;t.ways.forEach(o=>{
     if(o.w>col.w+E||o.h>gap+E||!ok(cutRound(col.w-o.w))||!ok(cutRound(gap-o.h)))return;
     if(!best||o.w*o.h>best.o.w*best.o.h+E)best={t,o};
    });});
    if(!best)break;
    have.set(best.t,have.get(best.t)-1);col.stack.push(best);
   }
  });
  const area=cols.reduce((a,col)=>a+col.stack.reduce((b,s)=>b+s.o.w*s.o.h,0),0);
  return {cols,area,h,have};
 };
 /* Полоса зависит только от высоты и того, что осталось: восемь первых
    полос, досчитанные до конца листа, проходят одни и те же полосы — рюкзак
    считается один раз. Полосу никто не меняет, она та же. */
 const stripOf=(h,lf)=>{const k=h+'|'+all.map(t=>lf.get(t)).join(',');let s=memo.get(k);if(s===undefined){s=strip(h,lf);memo.set(k,s);}return s;};
 /* Полосы, которые ещё помещаются в room. */
 const strips=(lf,room)=>{
  const hs=new Set();
  all.forEach(t=>{const n=lf.get(t);if(n)t.ways.forEach(o=>{for(let k=1;k<=Math.min(3,n);k++){const h=cutRound(o.h*k);if(h<=room+E&&ok(cutRound(room-h+bT)))hs.add(h);}});});
  return [...hs].sort((a,b)=>b-a).slice(0,48).map(h=>stripOf(h,lf)).filter(Boolean);
 };
 const dense=s=>s.area/(W*s.h);
 const choose=tries=>{
  const top=Math.max(...tries.map(dense));
  return tries.reduce((a,b)=>{
   if(v.m)return dense(b)>=top*0.97&&(dense(a)<top*0.97||b.h>a.h+E)?b:a;
   return dense(b)>dense(a)+1e-9||Math.abs(dense(b)-dense(a))<=1e-9&&b.area>a.area?b:a;
  });
 };
 /* Сколько стекла ляжет в room, если дальше брать полосы жадно. */
 const finish=(lf,room)=>{let area=0;for(;;){const tries=strips(lf,room);if(!tries.length)return area;const s=choose(tries);area+=s.area;lf=s.have;room=cutRound(room-s.h);}};
 const placed=[];let y=0,used=0,urgent=0;
 for(;;){
  const room=cutRound(H-y),tries=strips(left,room);
  if(!tries.length)break;
  /* Самая плотная полоса может съесть высоту, где легла бы ещё одна полоса
     (5 мм: полоса 75 5/8″ плотнее 72″, но над ней 18 3/4″ — пусто). Поэтому
     для 8 самых плотных первых полос досчитываем лист до конца. */
  let s=null,sum=-1;
  tries.slice().sort((a,b)=>dense(b)-dense(a)).slice(0,8).forEach(c=>{const t=c.area+finish(c.have,cutRound(room-c.h));if(t>sum+1e-9){sum=t;s=c;}});
  let x=0;
  s.cols.forEach(col=>{
   let yy=0;
   col.stack.forEach(({t,o})=>{
    const p=t.items[t.items.length-left.get(t)];left.set(t,left.get(t)-1);
    const w=T?o.h:o.w,h=T?o.w:o.h,quarter=w!==p.w?1:0,px=cutRound(X0+x),py=cutRound(Y0+y+yy);
    placed.push({piece:p.piece,shape:!!p.shape,pad:+p.pad||0,x:T?py:px,y:T?px:py,w,h,turn:quarter,rot:quarter===1,locked:false});
    used+=p.w*p.h;urgent+=cutPrioWeight(p.priority);yy+=o.h;
   });
   x+=col.w;
  });
  y=cutRound(y+s.h);
 }
 const rest=[];all.forEach(t=>{const n=left.get(t);rest.push(...t.items.slice(t.items.length-n));});
 return {placed,rest,used,urgent};
}
/* urgent — лист берёт срочные первыми, даже если так он чуть хуже забит;
   какой из вариантов лучше в целом, решает cutScore. */
/* Случайный, но повторяемый порядок: одно и то же зерно — одна и та же
   раскладка. mulberry32. */
function cutRandom(seed){let a=seed>>>0;return ()=>{a=a+0x6D2B79F5>>>0;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
/* К 384 вариантам листа — 64 случайных: 16 порядков стёкол (случайный и «по
   площади с шумом») × 4 способа укладки. Сравнение с Perfect Cut (владелец,
   19 сентября 2026: у нас 24 листа, у Perfect Cut 23) показало, что одних
   правильных порядков мало; случайные находят сочетания, которые ими не
   найти: на пробных батчах минус лист в четырёх из пяти. */
const CUT_FILL_RANDOM=[{r:0,p:3,c:0,t:0},{r:1,p:0,c:1,t:1},{r:0,p:1,c:2,t:0},{r:1,p:3,c:3,t:1}];
function cutFillRandom(fit,seed){
 const rnd=cutRandom(seed),out=[];
 for(let i=0;i<16;i++){
  const keys=new Map(fit.map(p=>[p.piece,i%2?-(p.w*p.h)*(1+0.3*rnd()):rnd()]));
  CUT_FILL_RANDOM.forEach(v=>out.push(Object.assign({s:0,keys},v)));
 }
 return out;
}
/* Лучшая укладка одного листа: все варианты, берётся тот, где на лист легло
   больше стекла (urgent — больше срочного). rseed — случайные варианты. */
/* Быстрая проба — какой размер листа брать: 64 варианта из 384. */
const CUT_FILL_QUICK=CUT_FILL_VARIANTS.filter(v=>v.s<2&&(v.p===0||v.p===3));
/* What if на тысячах деталей — предварительная оценка, не повтор полного
   Build пять раз подряд. Use всегда запускает обычный полный Build. */
const CUT_FILL_PREVIEW=CUT_FILL_VARIANTS.filter(v=>v.s===0&&(v.p===0||v.p===3)&&v.c<2);
/* need — лист «+ same size» без Trim и Border: годится только укладка, где
   есть стекло, которое не влезает в обычный лист. Нет такой — null. */
function cutFillBest(fit,u,pr,urgent,rseed,variants,need,size,stack){
 let best=null;const top=[];
 const base=(variants||CUT_FILL_VARIANTS).concat(stack?CUT_STACK_VARIANTS:[]),urgentOn=fit.some(p=>p.priority!==fit[0].priority);
 const tries=(urgentOn?base.concat(base.map(x=>Object.assign({u:1},x))):base).concat(rseed?cutFillRandom(fit,rseed):[]),cache=new Map();
 const better=(a,b)=>urgent?a.urgent>b.urgent||a.urgent===b.urgent&&a.used>b.used+1e-6:
  a.used>b.used+1e-6||Math.abs(a.used-b.used)<=1e-6&&a.urgent>b.urgent;
 for(const v of tries){
  const r=v.stack?cutStackSheet(fit,u,pr,v,cache):cutFillSheet(fit,u,pr,v,cache);
  if(need&&!r.placed.some(q=>need.has(q.piece)))continue;
  if(!best||better(r,best))best=r;
  if(size&&(!top.length||top.length<64||better(r,top[top.length-1]))){
   let at=top.findIndex(x=>better(r,x));if(at<0)at=top.length;
   top.splice(at,0,r);if(top.length>64)top.pop();
  }
  if(!size&&!r.rest.length&&best===r)break;
 }
 if(size){
  /* Максимум площади может давать узкую неотламываемую полоску. Сравниваем
     несколько лучших смешанных геометрий и берём плотнейшую безопасную. */
  for(const r of top){
   const sheet={pieces:r.placed,stock:[]};cutHealEdgeSlivers(sheet,size,pr);
   if(cutSheetCuts(sheet,size,pr).ok)return r;
  }
 }
 return best;
}
/* Лист за листом. Размеров листа несколько — каждый лист берётся того
   размера, где стекло займёт бо́льшую долю листа: «когда есть два варианта
   листов, оно выбирает только один, а должно выбирать и тот и тот… иногда
   выгодно взять 5 листов 130 и 25 листов 144» (владелец, 19 сентября 2026).
   Листы покупают за квадратный фут — доля листа и есть цена. mix выключен —
   листы по порядку склада, как раньше: жадный выбор по доле не всегда лучше
   в целом, поэтому считаются оба. Генератор: после каждого листа отдаёт долю
   разложенного стекла, 0…1. */
function* cutPackFillSteps(list,stock,paramsFor,fixed,urgent,seed,mix,variants,stack){
 const sheets=(fixed||[]).map(s=>cutCloneSheet(s)),unplaced=[],used=new Map();
 sheets.forEach(s=>used.set(s.size.key,(used.get(s.size.key)||0)+1));
 const fitsRow=(p,row)=>{const pr=paramsFor(row),u=cutUsable(row,pr),W=u.W,H=u.H;return p.w<=W+1e-6&&p.h<=H+1e-6||pr.rotate&&!p.norot&&p.h<=W+1e-6&&p.w<=H+1e-6;};
 let rest=[];
 list.forEach(p=>{if(stock.some(row=>fitsRow(p,row)))rest.push(p);else unplaced.push({piece:p.piece,reason:'Larger than the sheet'});});
 const total=rest.reduce((a,p)=>a+p.w*p.h,0)||1;
 /* Строка «+ same size» (base) — лист для стекла больше поля обычного листа
    (владелец, 18 сентября 2026: «специально для этого дела, потому что
    стекло овер»). Смешанный выбор берёт её только под такое стекло. */
 const regular=stock.filter(r=>!r.base),over=new Set(rest.filter(p=>!regular.some(r=>fitsRow(p,r))).map(p=>p.piece));
 while(rest.length){
  const rows=stock.filter(r=>(!r.limit||(used.get(r.key)||0)<r.limit)&&rest.some(p=>fitsRow(p,r)));
  if(!rows.length){rest.forEach(p=>unplaced.push({piece:p.piece,reason:'No sheets left'}));break;}
  /* Размер листа — по быстрой пробе каждого; полный перебор — на выбранном. */
  const rseed=seed?seed*7919+sheets.length:0,full=row=>{const pr=paramsFor(row),fit=rest.filter(p=>fitsRow(p,row));return {row,fit,best:cutFillBest(fit,cutUsable(row,pr),pr,urgent,rseed,variants,null,variants?null:row,stack)};};
  let pick=null;
  if(mix&&rows.length>1){
   const probe=strict=>{for(const row of rows){
    const need=strict&&row.base?over:null;if(need&&!rest.some(p=>need.has(p.piece)&&fitsRow(p,row)))continue;
    const pr=paramsFor(row),fit=rest.filter(p=>fitsRow(p,row));
    const q=cutFillBest(fit,cutUsable(row,pr),pr,urgent,0,CUT_FILL_QUICK,need);if(!q)continue;
    const share=q.used/(row.w*row.h);
    if(!pick||(urgent?q.urgent>pick.q.urgent||q.urgent===pick.q.urgent&&share>pick.share+1e-9:share>pick.share+1e-9))pick={row,q,share,need};
   }};
   probe(true);if(!pick)probe(false);
   const {row,need}=pick,pr=paramsFor(row),fit=rest.filter(p=>fitsRow(p,row));
   pick={row,fit,best:cutFillBest(fit,cutUsable(row,pr),pr,urgent,rseed,variants,need,variants?null:row,stack)||pick.q};
  }else pick=full(rows[0]);
  const {row,best,fit}=pick,other=rest.filter(p=>!fitsRow(p,row));
  if(!best.placed.length){unplaced.push({piece:fit[0].piece,reason:'Larger than the sheet'});rest=rest.filter(p=>p!==fit[0]);continue;}
  used.set(row.key,(used.get(row.key)||0)+1);
  sheets.push({no:sheets.length+1,size:cutSizeOf(row),locked:false,stock:[],pieces:best.placed.map(q=>Object.assign(q,{x:cutRound(q.x),y:cutRound(q.y)}))});
  rest=best.rest.concat(other);
  yield 1-rest.reduce((a,p)=>a+p.w*p.h,0)/total;
 }
 return {sheets,unplaced};
}
function cutDrain(it){let r=it.next();while(!r.done)r=it.next();return r.value;}
/* Лист крупнее, чем нужно его стеклу, — меньший размер склада прогона, если
   всё стекло листа на него ложится. Так полосы и столбики, которые берут
   листы по порядку склада, тоже доходят до смеси размеров. miss — какие
   наборы стёкол на какой размер уже не легли: у разных вариантов раскладки
   много одинаковых листов. */
function cutRightSize(packed,stock,paramsFor,src,miss){
 if(!packed||stock.length<2)return packed;
 const used=new Map();packed.sheets.forEach(s=>used.set(s.size.key,(used.get(s.size.key)||0)+1));
 packed.sheets.forEach(s=>{
  if(s.locked||(s.stock||[]).length||!s.pieces.length)return;
  const list=s.pieces.map(p=>src.get(p.piece));if(list.some(x=>!x))return;
  const load=list.reduce((a,p)=>a+p.w*p.h,0),area=s.size.w*s.size.h;
  /* Лист «+ same size» — не сюда: он только под стекло больше обычного поля. */
  const smaller=stock.filter(r=>!r.base&&r.w*r.h<area-1e-6&&(!r.limit||(used.get(r.key)||0)<r.limit)).sort((a,b)=>a.w*a.h-b.w*b.h);
  for(const row of smaller){
   const pr=paramsFor(row),u=cutUsable(row,pr);if(load>u.W*u.H+1e-6)continue;
   const key=row.key+'|'+list.map(p=>p.w+'x'+p.h+(p.shape?'s':'')+(p.norot?'n':'')).sort().join(',');
   if(miss&&miss.has(key))continue;
   let fit=null;const cache=new Map();
   for(const v of CUT_FILL_VARIANTS){const r=cutFillSheet(list,u,pr,v,cache);if(!r.rest.length){fit=r;break;}}
   if(!fit){if(miss)miss.add(key);continue;}
   used.set(s.size.key,used.get(s.size.key)-1);used.set(row.key,(used.get(row.key)||0)+1);
   s.size=cutSizeOf(row);
   s.pieces=fit.placed.map(q=>Object.assign(q,{x:cutRound(q.x),y:cutRound(q.y)}));
   break;
  }
 });
 return packed;
}
/* ------------------- Столбиками во всю высоту (X-резы) -------------------
   Владелец, 19 сентября 2026: «144 × 102, Trim 1, без Border; 20 1/4 × 100 1/4 —
   111, 60 1/4 × 50 1/4 — 30, 12 1/4 × 50 1/4 — 10: у нас 24 листа, у Perfect
   Cut 23». Жадный «забей лист» съедает удобные сочетания на первых листах.
   Здесь, как X-резы в Perfect Cut: сначала стёкла собираются в столбики во всю
   высоту поля (стёкла одной ширины — одно над другим), потом столбики
   раскладываются по листам, начиная с самых широких. rows — то же рядами во
   всю ширину. orient — как поворачивать стёкла: как есть, стоя или лёжа.
   Shape участвуют тем же внешним габаритом: их Safety border уже внутри. */
function cutPackColumns(list,stock,paramsFor,fixed,opt){
 if(!stock.length)return null;
 const sheets=(fixed||[]).map(s=>cutCloneSheet(s)),unplaced=[],used=new Map();
 sheets.forEach(s=>used.set(s.size.key,(used.get(s.size.key)||0)+1));
 const T=!!opt.rows,dims=row=>{const u=cutUsable(row,paramsFor(row));return {u,W:T?u.H:u.W,H:T?u.W:u.H};};
 const first=dims(stock[0]),pr0=paramsFor(stock[0]),md=+pr0.minDist||0;
 const items=[];
 /* У формы Safety border уже лежит внутри `p.w × p.h`: столбики работают с
    этой готовой внешней коробкой и не раздувают её повторно. */
 list.forEach(p=>{
  let w=T?p.h:p.w,h=T?p.w:p.h;const can=pr0.rotate&&!p.norot&&p.w!==p.h;
  if(can&&(opt.orient==='tall'&&w>h||opt.orient==='wide'&&h>w)){const x=w;w=h;h=x;}
  if((w>first.W+1e-6||h>first.H+1e-6)&&can&&h<=first.W+1e-6&&w<=first.H+1e-6){const x=w;w=h;h=x;}
  if(w>first.W+1e-6||h>first.H+1e-6){unplaced.push({piece:p.piece,reason:'Larger than the sheet'});return;}
  items.push({p,w,h});
 });
 items.sort((a,b)=>b.w-a.w||b.h-a.h||cutPrioRank(a.p.priority)-cutPrioRank(b.p.priority)||a.p.piece.localeCompare(b.p.piece));
 /* Столбик: ширина — у первого стекла; уже — только если полоска сбоку не
    тоньше Min distance. */
 const cols=[];
 items.forEach(it=>{
  let c=cols.find(c=>c.used+it.h<=first.H+1e-6&&(Math.abs(c.w-it.w)<1e-6||c.w-it.w>=md-1e-6));
  if(!c){c={w:it.w,used:0,items:[]};cols.push(c);}
  c.items.push({it,y:c.used});c.used=cutRound(c.used+it.h);
 });
 cols.sort((a,b)=>b.w-a.w||b.used-a.used);
 const bins=[];
 /* Верхние резы соседних колонок (у rows — торцы соседних рядов) не могут
    отличаться на полоску тоньше Min distance. Например, 80 1/4″ рядом с
    80 1/2″ оставляет 1/4″ стекла до общего реза — такую полоску не сломать.
    Нулевая разница разрешена; достаточно большая остаётся нормальным
    отдельным куском. Проверяем все уровни уже стоящих колонок листа: рез
    может пройти через любую из них, не только через ближайшую по X. */
 const levelOk=(b,c)=>{const pr=paramsFor(b.row);return b.cols.every(x=>cutSliverOk(Math.abs(x.c.used-c.used),pr));};
 const open=c=>{
  for(const row of stock){
   if(row.limit&&(used.get(row.key)||0)>=row.limit)continue;
   const d=dims(row);if(c.w>d.W+1e-6||c.used>d.H+1e-6)continue;
   used.set(row.key,(used.get(row.key)||0)+1);const b={row,d,x:0,cols:[]};bins.push(b);return b;
  }
  return null;
 };
 cols.forEach(c=>{
  let b=null;
  if(opt.fit==='bfd'){let left=Infinity;bins.forEach(x=>{const l=x.d.W-x.x-c.w;if(l>=-1e-6&&c.used<=x.d.H+1e-6&&levelOk(x,c)&&l<left){left=l;b=x;}});}
  else b=bins.find(x=>x.x+c.w<=x.d.W+1e-6&&c.used<=x.d.H+1e-6&&levelOk(x,c));
  if(!b)b=open(c);
  if(!b){c.items.forEach(({it})=>unplaced.push({piece:it.p.piece,reason:'No sheets left'}));return;}
  b.cols.push({c,x:b.x});b.x=cutRound(b.x+c.w);
 });
 bins.forEach(b=>{
  const u=b.d.u,pieces=[];
  b.cols.forEach(({c,x})=>c.items.forEach(({it,y})=>{
   const q=it.p,w=T?it.h:it.w,h=T?it.w:it.h;
   const quarter=w!==q.w?1:0;
   pieces.push({piece:q.piece,shape:!!q.shape,pad:+q.pad||0,x:cutRound(u.x0+(T?y:x)),y:cutRound(u.y0+(T?x:y)),w,h,turn:quarter,rot:quarter===1,locked:false});
  }));
  sheets.push({no:sheets.length+1,size:cutSizeOf(b.row),locked:false,stock:[],pieces});
 });
 return {sheets,unplaced};
}
function cutCloneSheet(s){return {no:s.no,size:Object.assign({},s.size),locked:!!s.locked,stock:(s.stock||[]).map(x=>Object.assign({},x)),pieces:s.pieces.map(p=>Object.assign({},p)),strips:[]};}
/* Что занято на листе: стёкла и забуканные в сток куски. */
function cutTaken(sheet){return sheet.pieces.concat((sheet.stock||[]).map(x=>({piece:x.id,x:x.x,y:x.y,w:x.w,h:x.h,shape:false,locked:true})));}
/* Самый большой свободный прямоугольник листа — тот кусок, который кладут
   на стеллаж. Остальной остаток — брак (NetScrap). */
/* Самый большой свободный кусок не меньше минимального. extra — уже
   найденные куски: так на одном листе находятся все хорошие остатки, а не
   один («показывать оба, конечно» — владелец, 18 сентября 2026). */
/* Полезен ли кусок: либо обе стороны не меньше минимальных, либо площадь не
   меньше минимальной. Второе правило и вытаскивает длинные полосы: 33 × 101″
   — 23 ft², резать есть что, хотя короткая сторона меньше 40. */
function cutOffcutOk(w,h,params){
 const minW=+params.minOffcutW||0,minH=+params.minOffcutH||0,ft2=+params.minOffcutFt2||0;
 const sides=Math.min(w,h)>=Math.min(minW,minH)-1e-6&&Math.max(w,h)>=Math.max(minW,minH)-1e-6;
 return sides||ft2>0&&w*h/144>=ft2-1e-6;
}
/* Куски листа, которые реально упадут со стола: пустые листья дерева резов.
   Раньше это был самый большой свободный прямоугольник — но он не обязан
   совпадать с резами, и подсказанный остаток стол мог разрезать надвое
   (аудит раскроя, 20 сентября 2026). На кусок вешают номер стока и стикер,
   поэтому обещать можно только то, что снимется одним куском. */
function cutFreeLeaves(sheet,size,params){
 /* Направления клика задаются ключами областей ФИЗИЧЕСКОГО листа. Повторный
    разбор только полезного поля создавал другие ключи и терял поворот реза. */
 const cuts=cutSheetCuts(sheet,size,params,sheet&&sheet.flip),u=cutUsable(size,params);
 const x0=cutEffectiveTrimY(sheet,params);
 return (cuts.free||[]).map(r=>({x0:Math.max(r.x0,x0),y0:Math.max(r.y0,u.y0),x1:Math.min(r.x1,u.x1),y1:Math.min(r.y1,u.y1)}))
  .filter(r=>r.x1-r.x0>1e-6&&r.y1-r.y0>1e-6);
}
function cutFreeRects(sheet,size,params){
 return cutFreeLeaves(sheet,size,params).map(r=>({x:cutRound(r.x0),y:cutRound(r.y0),w:cutRound(r.x1-r.x0),h:cutRound(r.y1-r.y0)}))
  .filter(r=>r.w>1e-6&&r.h>1e-6&&cutOffcutOk(r.w,r.h,params))
  .sort((a,b)=>b.w*b.h-a.w*a.h||a.x-b.x||a.y-b.y).slice(0,8);
}
/* Цифры листа: Used, Gross Scrap, NetScrap — как в Perfect Cut. Из брака
   вычитаются только куски, забуканные в сток (sheet.stock, номер S-…);
   подсказки (sheet.offcuts) — отход, пока их не взяли. */
/* ---------------------- Линии реза: как режет стол ----------------------
   Владелец, 20 сентября 2026: «у Perfect Cut есть направляющие полосы, как
   лезвие будет резать полосами стекло, у тебя такой истории нет в интерфейсе
   — значит при экспорте на стол у нас могут возникнуть проблемы».
   Стол режет сквозными проходами: рез делит поле надвое, каждая половина
   режется так же. Здесь этот разбор и считается: ступень 1 — рез через всё
   поле, 2 — внутри полосы, дальше мельче. Если в области больше одного
   стекла и сквозного реза нет (так бывает после правок руками), область
   попадает в stuck, а лист помечается «не режется».
   flips — области, где человек кликом по линии перевернул направление:
   «как выгоднее, но на них можно кликать, чтобы менять по горизонтали и
   вертикали» (владелец, 20 сентября 2026). Без клика берётся направление,
   где общая длина резов меньше. */
function cutCutKey(r){return [r.x0,r.y0,r.x1,r.y1].map(v=>cutRound(v)).join(',');}
const cutCutsCache=new Map();
function cutSheetCuts(sheet,size,params,flips,usableOnly){
 /* Рез идёт до физического края листа: Trim/Border входят в отламываемую
    полосу. Для подсказки полезного остатка отдельно разбираем поле между
    линиями Trim/Border, чтобы не обещать стоку обрезанную кромку. */
 const E=1e-6,u=usableOnly?Object.assign(cutUsable(size,params),{x0:cutEffectiveTrimY(sheet,params)}):{x0:0,y0:0,x1:size.w,y1:size.h},md=usableOnly?0:+params.minDist||0,
  all=cutTaken(sheet).map(p=>({x:+p.x,y:+p.y,w:+p.w,h:+p.h}));
 const set=new Set(Array.isArray(flips)?flips:[]),memo=new Map();
 const cacheKey=[cutCutKey(u),md,+params.trimY||0,+params.trimX||0,[...set].sort().join(';'),all.map(p=>[p.x,p.y,p.w,p.h].join(',')).sort().join(';')].join('|');
 if(cutCutsCache.has(cacheKey))return cutCutsCache.get(cacheKey);
 const inside=r=>all.filter(p=>p.x>=r.x0-E&&p.y>=r.y0-E&&p.x+p.w<=r.x1+E&&p.y+p.h<=r.y1+E);
 const better=(a,b)=>!b||a.stuck.length<b.stuck.length||a.stuck.length===b.stuck.length&&(a.lines.length<b.lines.length||a.lines.length===b.lines.length&&a.cost<b.cost-E);
 /* Где можно резать: по краю стекла, и ни одно стекло рез не пересекает. */
 const spots=(r,axis,list)=>{
  const lo=axis==='x'?r.x0:r.y0,hi=axis==='x'?r.x1:r.y1,seen=new Set(),out=[];
  list.forEach(p=>{const a=axis==='x'?p.x:p.y,b=axis==='x'?p.x+p.w:p.y+p.h;
   [a,b].forEach(c=>{if(c>lo+E&&c<hi-E&&!seen.has(c)){seen.add(c);out.push(c);}});});
  return out.filter(c=>!list.some(p=>{const a=axis==='x'?p.x:p.y,b=axis==='x'?p.x+p.w:p.y+p.h;return a<c-E&&b>c+E;})).sort((a,b)=>a-b);
 };
 const walk=(r,level)=>{
  const k=cutCutKey(r),mk=k+'|'+level;if(memo.has(mk))return memo.get(mk);
  const list=inside(r),one=list.length===1&&Math.abs(list[0].x-r.x0)<E&&Math.abs(list[0].y-r.y0)<E&&Math.abs(list[0].x+list[0].w-r.x1)<E&&Math.abs(list[0].y+list[0].h-r.y1)<E;
  let res={cost:0,lines:[],stuck:[],free:list.length?[]:[r]};
  if(list.length&&!one){
   /* Сначала отрезается целиком пустая полоса, и первой — бо́льшая: на снимке
      Perfect Cut (владелец, 20 сентября 2026) верхняя полоса отхода остаётся
      одним куском, а резы между стёклами заканчиваются на её границе. Без
      этого правила рез шёл через отход и крошил его — обещанный остаток на
      стеллаж физически не получался. */
    const edge=axis=>{
    const lo=axis==='x'?r.x0:r.y0,hi=axis==='x'?r.x1:r.y1,side=axis==='x'?r.y1-r.y0:r.x1-r.x0;
    const near=Math.min(...list.map(p=>axis==='x'?p.x:p.y)),far=Math.max(...list.map(p=>axis==='x'?p.x+p.w:p.y+p.h));
    const at=hi-far>E?far:near-lo>E?near:null;
    return {at,area:at===null?0:(at===far?hi-far:near-lo)*side};
   };
   const go=axis=>{
    const cs=spots(r,axis,list);if(!cs.length)return null;
    const near=edge(axis).at,ordered=near===null?cs:[near].concat(cs.filter(c=>Math.abs(c-near)>E));
    let chosen=null;
    for(const c of ordered){
     const a=axis==='x'?{x0:r.x0,y0:r.y0,x1:c,y1:r.y1}:{x0:r.x0,y0:r.y0,x1:r.x1,y1:c};
     const b=axis==='x'?{x0:c,y0:r.y0,x1:r.x1,y1:r.y1}:{x0:r.x0,y0:c,x1:r.x1,y1:r.y1};
     const part=q=>{
      if(inside(q).length)return walk(q,level+1);
      const width=axis==='x'?q.x1-q.x0:q.y1-q.y0;
      return {cost:0,lines:[],free:[q],stuck:width>0&&width<md-E?[Object.assign({reason:'minDist',width:cutRound(width),required:md},q)]:[]};
     };
     const pa=part(a),pb=part(b),len=axis==='x'?r.y1-r.y0:r.x1-r.x0;
     const candidate={cost:len+pa.cost+pb.cost,stuck:pa.stuck.concat(pb.stuck),free:pa.free.concat(pb.free),
      lines:[{axis,at:cutRound(c),x0:r.x0,y0:r.y0,x1:r.x1,y1:r.y1,level,key:k}].concat(pa.lines,pb.lines)};
     if(better(candidate,chosen))chosen=candidate;
     if(chosen&&!chosen.stuck.length)break;
    }
    return chosen;
   };
   const A=go('x'),B=go('y');
   if(!A&&!B)res={cost:0,lines:[],stuck:[r],free:[]};
   else{
    /* Целая полоса отхода важнее короткого реза: где отрезается больше
       отхода одним куском, туда и первый рез. Поровну — по длине резов. */
    const ea=edge('x').area,eb=edge('y').area;
    const win=!A?B:!B?A:A.stuck.length!==B.stuck.length?(A.stuck.length<B.stuck.length?A:B):ea>eb+E?A:eb>ea+E?B:A.cost<=B.cost+E?A:B;
    const best=win,other=A&&B?(best===A?B:A):null;
    res=set.has(k)&&other?other:best;
   }
  }
  memo.set(mk,res);return res;
 };
 const res=walk({x0:u.x0,y0:u.y0,x1:u.x1,y1:u.y1},1);
 const stuck=res.stuck.concat(usableOnly?[]:cutTrimBandSlivers(sheet,params));
 const result={lines:res.lines,stuck,free:res.free,ok:!stuck.length,breaks:res.lines.length};
 if(cutCutsCache.size>=1024)cutCutsCache.delete(cutCutsCache.keys().next().value);
 cutCutsCache.set(cacheKey,result);
 return result;
}
/* Сдвиг блока к краю устраняет узкий остаток, не меняя взаимное
   расположение деталей и не добавляя новый лист. */
function cutHealEdgeSlivers(sheet,size,params){
 if(sheet.locked||(sheet.stock||[]).length||!sheet.pieces.length)return false;
 const E=1e-6,u=cutUsable(size,params),md=+params.minDist||0,pieces=sheet.pieces;
 const fits=()=>pieces.every(p=>p.x>=u.x0-E&&p.y>=u.y0-E&&p.x+p.w<=u.x1+E&&p.y+p.h<=u.y1+E)&&
  pieces.every((p,i)=>pieces.slice(i+1).every(q=>p.x>=q.x+q.w-E||q.x>=p.x+p.w-E||p.y>=q.y+q.h-E||q.y>=p.y+p.h-E));
 let changed=cutAlignTrim(sheet,size,params);
 for(let pass=0;pass<6;pass++){
  const bad=cutSheetCuts(sheet,size,params).stuck.length;if(!bad)break;
  let healed=false;
  for(const r of cutSheetCuts(sheet,size,params).stuck){
   if(r.reason!=='minDist')continue;
   const edges=[['left',Math.abs(r.x0)<E,r.x1-r.x0],['right',Math.abs(r.x1-size.w)<E,r.x1-r.x0],
    ['bottom',Math.abs(r.y0)<E,r.y1-r.y0],['top',Math.abs(r.y1-size.h)<E,r.y1-r.y0]];
   for(const [edge,touches,width] of edges){
    if(!touches||Math.abs(width-r.width)>E)continue;
    const horizontal=edge==='left'||edge==='right';
    const projected=pieces.filter(p=>horizontal?p.y<r.y1-E&&p.y+p.h>r.y0+E:p.x<r.x1-E&&p.x+p.w>r.x0+E);
    const contact=projected.filter(p=>edge==='left'?Math.abs(p.x-r.x1)<E:edge==='right'?Math.abs(p.x+p.w-r.x0)<E:
     edge==='bottom'?Math.abs(p.y-r.y1)<E:Math.abs(p.y+p.h-r.y0)<E);
    if(!contact.length)continue;
    const limit=edge==='right'?Math.min(...contact.map(p=>p.x)):edge==='left'?Math.max(...contact.map(p=>p.x+p.w)):
     edge==='top'?Math.min(...contact.map(p=>p.y)):Math.max(...contact.map(p=>p.y+p.h));
    const slab=pieces.filter(p=>edge==='right'?p.x>=limit-E:edge==='left'?p.x+p.w<=limit+E:
     edge==='top'?p.y>=limit-E:p.y+p.h<=limit+E);
    const toward=(edge==='left'||edge==='bottom')?-width:width;
    /* Сперва сдвигаем весь лист: один увеличенный Trim Y для всех рядов
       лучше, чем разный край у верхней и нижней полосы. Если весь лист не
       влезает, остаются прежние локальные варианты. */
    for(const move of [pieces,projected,slab]){
     if(!move.length||move.some(p=>p.locked))continue;
     const original=move.map(p=>horizontal?p.x:p.y);
     for(const d of [toward,-Math.sign(toward)*(md-width)]){
      if(Math.abs(d)<E)continue;
      move.forEach((p,i)=>{if(horizontal)p.x=cutRound(original[i]+d);else p.y=cutRound(original[i]+d);});
      const next=fits()?cutSheetCuts(sheet,size,params):null;
      if(next&&next.stuck.length<bad){changed=healed=true;break;}
      move.forEach((p,i)=>{if(horizontal)p.x=original[i];else p.y=original[i];});
     }
     if(healed)break;
    }
    if(healed)break;
   }
   if(healed)break;
  }
  if(!healed)break;
 }
 return changed;
}
function cutSheetCutsFor(group,sheet,flips){
 const size=sheet.size||group.sheet;
 return cutSheetCuts(sheet,size,cutGroupParams(group,size),flips===undefined?sheet.flip:flips);
}
function cutCutIssue(cuts){
 const thin=(cuts.stuck||[]).find(r=>r.reason==='minDist');
 if(thin)return 'A '+frac16(thin.width)+'″ strip is narrower than Min distance '+frac16(thin.required)+'″ and cannot be broken off safely.';
 return 'No straight-through cutting sequence separates every glass on this sheet.';
}
/* Перевернуть рез кликом по линии: направление другое, если оно возможно. */
function cutFlipCut(number,glass,sheetNo,key){
 const at=cutSheetAt(number,glass,sheetNo);if(!at)return {error:'No such sheet.'};
 const {plan,g,s}=at,now=Array.isArray(s.flip)?s.flip.slice():[];
 const next=now.includes(key)?now.filter(k=>k!==key):now.concat([key]);
 const a=cutSheetCutsFor(g,s,now),b=cutSheetCutsFor(g,s,next);
 if(JSON.stringify(a.lines)===JSON.stringify(b.lines))return {error:'This cut can only go one way.'};
 if(next.length)s.flip=next;else delete s.flip;
 /* Остатки считаются по дереву резов — перевёрнутый рез меняет и их. */
 cutPlanRefresh(plan);cutSave(number);return {ok:true};
}
/* Перебрать один лист: стёкла складываются заново сквозными резами. */
function cutSheetRepack(number,glass,sheetNo){
 const at=cutSheetAt(number,glass,sheetNo);if(!at)return {error:'No such sheet.'};
 const {plan,g,s}=at;
 if(s.locked)return {error:'Sheet is locked.'};
 if((s.stock||[]).length)return {error:'Take the stock off this sheet first.'};
 if(s.pieces.some(p=>p.locked))return {error:'A locked piece is on this sheet.'};
 if(!s.pieces.length)return {error:'No glass on this sheet.'};
 const src=cutPiecesOf(number,plan.settings||{});
 const size=s.size||g.sheet,params=cutGroupParams(g,size);
 /* Узорное остаётся в том положении, в котором лежит на листе, — и повёрнутое руками. */
 const list=s.pieces.map(p=>{const x=src.find(q=>q.piece===p.piece);return cutFollows(x,params)?cutLaid(x,cutPieceTurn(p)%2):x;}).filter(Boolean);
 if(list.length!==s.pieces.length)return {error:'This glass is not in the cut any more.'};
 const u=cutUsable(size,params),cache=new Map();
 let best=null,breaks=Infinity;
 /* Try the current geometry first: a small edge shift may repair it without
    moving any glass to a different sheet. Work on a clone until validated. */
 const current={pieces:s.pieces.map(p=>Object.assign({},p)),stock:[]};
 if(cutHealEdgeSlivers(current,size,params)&&cutSheetCuts(current,size,params).ok){
  best={placed:current.pieces};breaks=cutSheetCuts(current,size,params).breaks;
 }
 const tries=CUT_FILL_VARIANTS.concat(cutFillRandom(list,0x5eed),cutFillRandom(list,0x5eef));
 for(const v of tries){
  const trial=cutFillSheet(list,u,params,v,cache);if(trial.rest.length)continue;
  const candidate={pieces:trial.placed,stock:[]};cutHealEdgeSlivers(candidate,size,params);
  const cuts=cutSheetCuts(candidate,size,params);
  if(cuts.ok&&cuts.breaks<breaks){best={placed:candidate.pieces,fresh:true};breaks=cuts.breaks;}
 }
 if(!best)return {error:cutCutIssue(cutSheetCutsFor(g,s))+' Re-pack cannot keep all these pieces on this same sheet; move one to another sheet.'};
 s.pieces=best.placed.map(q=>Object.assign(q,{x:cutRound(q.x),y:cutRound(q.y)}));
 if(best.fresh&&cutFollows(list[0],params))cutLaidBack([s],new Map(list.map(p=>[p.piece,p])));
 delete s.flip;
 cutPlanRefresh(plan);cutSave(number);return {ok:true};
}
function cutSheetNumbers(sheet,size,params){
 size=sheet.size||size;
 if(!Array.isArray(sheet.stock))sheet.stock=[];
 const used=sheet.pieces.reduce((a,p)=>a+cutArea(p.w,p.h),0),total=cutArea(size.w,size.h);
 const keep=sheet.stock.reduce((a,x)=>a+cutArea(x.w,x.h),0);
 sheet.offcuts=cutFreeRects(sheet,size,params);delete sheet.offcut;delete sheet.keepOffcut;
 sheet.used=cutFt2(used);sheet.gross=cutFt2(total-used);sheet.net=cutFt2(Math.max(0,total-used-keep));sheet.keep=cutFt2(keep);
 return sheet;
}
function cutGroupNumbers(group,paramsFor){group.sheets.forEach(s=>cutSheetNumbers(s,s.size||group.sheet,paramsFor(s.size||group.sheet)));return group;}
/* Очередь резки: листы одного физического размера идут цельным блоком.
   Меняются только номера/порядок листов, геометрия и состав не трогаются. */
function cutSizeId(size){return cutRound(size.w)+'x'+cutRound(size.h);}
function cutSizeOrder(group){
 const sizes=new Map();group.sheets.forEach(s=>{const z=s.size||group.sheet;sizes.set(cutSizeId(z),z);});
 const known=[...new Set((Array.isArray(group.sizeOrder)?group.sizeOrder:[]).filter(k=>typeof k==='string'&&sizes.has(k)))];
 const rest=[...sizes.keys()].filter(k=>!known.includes(k)).sort((a,b)=>{
  const A=sizes.get(a),B=sizes.get(b);return A.w*A.h-B.w*B.h||A.w-B.w||A.h-B.h;
 });
 return known.concat(rest);
}
function cutArrangeSheets(group,order){
 const keys=order||cutSizeOrder(group),rank=new Map(keys.map((k,i)=>[k,i]));
 group.sizeOrder=keys.slice();
 group.sheets=group.sheets.map((s,i)=>({s,i})).sort((a,b)=>
  (rank.get(cutSizeId(a.s.size||group.sheet))??999)-(rank.get(cutSizeId(b.s.size||group.sheet))??999)||a.i-b.i).map(x=>x.s);
 group.sheets.forEach((s,i)=>{s.no=i+1;});
 return group;
}
function cutSheetSizeGroup(number,glass){
 const plan=cutPlanFor(number),group=plan&&plan.groups.find(g=>g.glass===glass);
 if(!group)return {error:'No cutting layout for this glass.'};
 if(group.sheets.some(s=>s.locked||(s.stock||[]).length))return {error:'Unlock sheets and release booked stock before changing the cutting order.'};
 cutArrangeSheets(group);cutPlanRefresh(plan);cutSave(number);return {ok:true};
}
function cutSheetSizeMove(number,glass,key,direction){
 const plan=cutPlanFor(number),group=plan&&plan.groups.find(g=>g.glass===glass);
 if(!group)return {error:'No cutting layout for this glass.'};
 if(group.sheets.some(s=>s.locked||(s.stock||[]).length))return {error:'Unlock sheets and release booked stock before changing the cutting order.'};
 const order=cutSizeOrder(group),at=order.indexOf(key),to=at+direction;
 if(at<0||to<0||to>=order.length)return {error:'This sheet size cannot move farther.'};
 [order[at],order[to]]=[order[to],order[at]];
 cutArrangeSheets(group,order);cutPlanRefresh(plan);cutSave(number);return {ok:true};
}
function cutTotals(groups){
 const t={pieces:0,placed:0,sheets:0,used:0,gross:0,net:0,keep:0,area:0};
 groups.forEach(g=>g.sheets.forEach(s=>{
  const size=s.size||g.sheet;t.sheets++;t.placed+=s.pieces.length;t.used+=s.used;t.gross+=s.gross;t.net+=s.net;t.keep+=s.keep;t.area+=cutArea(size.w,size.h);
 }));
 ['used','gross','net','keep','area'].forEach(k=>{t[k]=cutFt2(t[k]);});
 /* Used % — сколько листа ушло в заказы: «главный процент — это сколько
    использовано, мы должны максимально использовать лист» (владелец,
    18 сентября 2026). Сток его не улучшает. */
 t.usedPct=cutPct(t.used,t.area);t.grossPct=cutPct(t.gross,t.area);t.netPct=cutPct(t.net,t.area);
 return t;
}
/* Потери по заказу: NetScrap делится по площади деталей заказа. По этой
   цифре владелец считает цену большого заказа. */
function cutByOrder(plan,pieces){
 const by=new Map(),source=new Map(pieces.map(p=>[p.piece,p]));
 plan.groups.forEach(g=>g.sheets.forEach(s=>s.pieces.forEach(p=>{
  const src=source.get(p.piece);if(!src)return;
  const row=by.get(src.order)||{order:src.order,customer:src.customer,pieces:0,used:0};
  row.pieces++;row.used+=cutArea(p.w,p.h);by.set(src.order,row);
 })));
 const total=plan.stats.used||0;
 return [...by.values()].map(r=>Object.assign(r,{used:cutFt2(r.used),
  net:cutFt2(total?plan.stats.net*r.used/total:0),
  pct:total?cutPct(plan.stats.net*r.used/total,r.used+plan.stats.net*r.used/total):0})).sort((a,b)=>b.used-a.used);
}

/* ------------------ Отход одним куском, а не полосками ------------------
   Владелец, 20 сентября 2026, про лист столбиками: «почему ты оптимизируешь
   так, чтобы люди лишний раз ломали кусок стекла по середине и не было
   возможности даже на маленький остаток». Столбики берут ширину по самому
   широкому стеклу колонки, поэтому 24″ стекло в колонке 34″ оставляло
   полоску 10″ — и так четыре раза подряд: четыре лишних разлома и ни одного
   куска на стеллаж. Рука это чинила (стекло подъезжает к соседу), Build —
   нет. Теперь то же уплотнение идёт после укладки, и остаток собирается в
   один кусок: на его листе 8 × 34×36 и 4 × 24×24 было 0 остатков, стало
   40 × 24″. Стекла на листе столько же — Used не меняется. */
function cutTidyGroup(g,paramsFor){
 let moved=0;
 g.sheets.forEach(s=>{
  if(s.locked||!s.pieces.length)return;
  const size=s.size||g.sheet,was=s.pieces.map(p=>p.x);
  cutCompactSheet(g,s);
  if(!s.pieces.some((p,i)=>Math.abs(p.x-was[i])>1e-6))return;
  /* Уплотнение не должно сделать лист нерезаемым сквозными резами. */
  if(cutSheetCuts(s,size,paramsFor(size),s.flip).ok)moved++;
  else s.pieces.forEach((p,i)=>{p.x=was[i];});
 });
 g.sheets.forEach(s=>{if(!s.locked&&s.pieces.length&&cutDropSheet(g,s,paramsFor(s.size||g.sheet)))moved++;});
 return moved;
}
/* То же вниз: стёкла не висят над пустой полосой (владелец, 22.12.2026, лист 4 рифлёного стекла: «не понравился оптимизация»). Сдвиг
   остаётся, только если лист режется сквозными резами и годного остатка не меньше. */
function cutDropSheet(g,s,params){
 const size=s.size||g.sheet,u=cutUsable(size,params),was=s.pieces.map(p=>p.y),keep=()=>cutFreeRects(s,size,params).reduce((n,o)=>n+o.w*o.h,0),before=keep();let any=false;
 s.pieces.slice().sort((a,b)=>a.y-b.y||a.x-b.x).forEach(p=>{
  if(p.locked)return;let y=u.y0;
  cutTaken(s).forEach(q=>{
   if(q===p||q.piece===p.piece)return;const gap=cutGapBetween(p,q,params);
   if(q.x<p.x+p.w+gap-1e-6&&p.x<q.x+q.w+gap-1e-6&&q.y+q.h<=p.y+1e-6)y=Math.max(y,cutRound(q.y+q.h+gap));
  });
  if(y<p.y-1e-6){p.y=y;any=true;}
 });
 if(!any)return false;
 if(cutSheetCuts(s,size,params,s.flip).ok&&keep()>=before-1e-6)return true;
 s.pieces.forEach((p,i)=>{p.y=was[i];});return false;
}

/* --------------------- Лишний лист после Build ---------------------
   Аудит раскроя (Codex, 20 сентября 2026) и проверка на 20 случайных батчах:
   укладчик «лист за листом» дробит свободное место и обратно его не
   склеивает, поэтому последний лист иногда держит стёкла, которым на ранних
   листах место ещё есть — ручной перенос это место находит, а Build нет.
   Здесь после выбора лучшей раскладки последний лист пробуют растащить: его
   стёкла раскладываются вместе со стёклами раннего листа тем же укладчиком.
   Тем же — потому что лист обязан остаться резаемым сквозными резами: своё
   размещение «куда влезет» дало бы минус лист, но два листа из пяти после
   него не резались. Не трогаем заблокированные листы, закреплённые стёкла и
   листы с забуканным стоком. На 20 случайных батчах (144 × 102, отступы 7/8):
   минус 5 листов в 5 батчах, Used +1,8…+3,6 пункта, резы у всех сходятся. */
function cutTightenGroup(g,paramsFor,src){
 const area=s=>{const size=s.size||g.sheet,u=cutUsable(size,paramsFor(size));
  return u.W*u.H-s.pieces.reduce((a,p)=>a+p.w*p.h,0)-(s.stock||[]).reduce((a,x)=>a+x.w*x.h,0);};
 const free=s=>!s.locked&&!(s.stock||[]).length&&!s.pieces.some(p=>p.locked)&&s.pieces.every(p=>src&&src.get(p.piece));
 let gone=0;
 for(let pass=0;pass<3;pass++){
  if(g.sheets.length<2)break;
  const last=g.sheets[g.sheets.length-1];
  if(!free(last)||!last.pieces.length)break;
  let left=last.pieces.map(p=>src.get(p.piece));
  const need=left.reduce((a,p)=>a+p.w*p.h,0),targets=g.sheets.slice(0,-1).filter(free);
  /* Свободного места на ранних листах меньше, чем стекла на последнем, —
     дальше считать нечего: на обычном батче проход стоит доли секунды. */
  if(targets.reduce((a,s)=>a+area(s),0)<need-1e-6)break;
  targets.sort((a,b)=>area(b)-area(a));
  const plans=[];
  for(const t of targets){
   if(!left.length)break;
   if(area(t)<Math.min(...left.map(p=>p.w*p.h))-1e-6)continue;
   const size=t.size||g.sheet,pr=paramsFor(size),own=t.pieces.map(p=>src.get(p.piece));
   const r=cutFillBest(own.concat(left),cutUsable(size,pr),pr,false,0,CUT_FILL_QUICK);
   if(!r)continue;
   const out=new Set(r.rest.map(p=>p.piece));
   /* Свои стёкла листа выпасть не должны — иначе это не уплотнение. */
   if(own.some(p=>out.has(p.piece))||left.every(p=>out.has(p.piece)))continue;
   plans.push([t,r.placed]);left=left.filter(p=>out.has(p.piece));
  }
  if(left.length)break;
  plans.forEach(([t,placed])=>{t.pieces=placed.map(q=>Object.assign(q,{x:cutRound(q.x),y:cutRound(q.y)}));});
  g.sheets.pop();g.sheets.forEach((s,i)=>{s.no=i+1;});gone++;
 }
 return gone;
}
/* Финальный перенос редких деталей между листами: пробуем оба направления
   и удаляем лист только после проверки всех новых сквозных резов. */
function cutConsolidateSheets(group,paramsFor,source){
 if(group.sheets.length<2)return 0;
 const area=s=>s.pieces.reduce((n,p)=>n+p.w*p.h,0),eligible=s=>!s.locked&&!(s.stock||[]).length&&!/^S-/.test((s.size||group.sheet).key||'')&&!s.pieces.some(p=>p.locked);
 let removed=0;
 for(let round=0;round<2;round++){
  const donors=group.sheets.map((s,i)=>({i,s,area:area(s)})).filter(x=>eligible(x.s)&&x.s.pieces.length&&x.s.pieces.length<=18)
   .sort((a,b)=>a.area-b.area||b.i-a.i).slice(0,15);
  let success=false;
  for(const choice of donors){
   const trial=group.sheets.map(s=>Object.assign({},s,{pieces:s.pieces.map(p=>Object.assign({},p))})),donor=trial[choice.i];
   let allMoved=true;
   for(const p of donor.pieces.slice().sort((a,b)=>b.w*b.h-a.w*a.h)){
    const src=source.get(p.piece);if(!src){allMoved=false;break;}
    const targets=trial.map((s,i)=>({s,i,free:(s.size||group.sheet).w*(s.size||group.sheet).h-area(s)}))
     .filter(x=>x.i!==choice.i&&eligible(x.s)&&x.free>=p.w*p.h-1e-6)
     .sort((a,b)=>b.free-a.free||a.i-b.i).slice(0,60);
    let moved=false;
    for(const {s} of targets){
     const size=s.size||group.sheet,params=paramsFor(size),list=s.pieces.map(q=>source.get(q.piece));
     if(list.some(q=>!q))continue;
     list.push(src);
     const cache=new Map();
     for(const v of CUT_FILL_VARIANTS){
      const fit=cutFillSheet(list,cutUsable(size,params),params,v,cache);
      if(fit.rest.length)continue;
      const next={pieces:fit.placed,stock:[]};cutHealEdgeSlivers(next,size,params);
      if(!cutSheetCuts(next,size,params).ok)continue;
      s.pieces=next.pieces;delete s.flip;donor.pieces=donor.pieces.filter(q=>q.piece!==p.piece);moved=true;break;
     }
     if(moved)break;
    }
    if(!moved){allMoved=false;break;}
   }
   if(!allMoved||donor.pieces.length)continue;
   trial.splice(choice.i,1);group.sheets=trial;group.sheets.forEach((s,i)=>{s.no=i+1;});removed++;success=true;break;
  }
  if(!success)break;
 }
 return removed;
}

/* ------------------------------ Прогон ------------------------------ */
function cutPlanFor(number){
 if(cutEstIs(number))return typeof cutEstPlan==='function'?cutEstPlan(number):null;
 if(readOn())return readMemo('cutPlanByBatch',[DB.cutPlan],()=>{const m=new Map();(DB.cutPlan||[]).forEach(p=>{if(p&&!m.has(p.batch))m.set(p.batch,p);});return m;}).get(number)||null;
 return (DB.cutPlan||[]).find(p=>p&&p.batch===number)||null;
}
/* The old stamp covered only the footprint. A raked Shape can change its cut
   contour without changing that footprint, leaving an old layout apparently
   fresh and allowing the new contour to be exported from it. Keep the legacy
   format only for read-only migration of existing rectangular plans below;
   every newly built plan records its production geometry and material. */
function cutLegacyStamp(pieces){return pieces.filter(p=>!p.off).map(p=>p.piece+':'+p.w+'x'+p.h).join('|');}
function cutStamp(pieces){
 return 'v2:'+JSON.stringify(pieces.filter(p=>!p.off).map(p=>[
  p.piece,p.w,p.h,p.glass,+p.mm,!!p.shape,!!p.norot,
  p.shape?p.pts||null:null,p.shape?p.machinePts||null:null,p.shape?+p.pad||0:0,
  p.shape?p.holes||[]:null,p.shape?p.cutouts||[]:null
 ].concat(p.lay!=null?[p.lay]:[])));
}
function cutSettingsOf(number){const p=cutPlanFor(number);return p&&p.settings&&typeof p.settings==='object'?p.settings:{};}
/* Build — по шагам: после каждого варианта раскладки (и после каждого листа
   в долгих проходах «лист за листом») отдаётся доля готового, 0…1; по ней
   экран рисует полоску. «Иногда оптимизация скидывается, я что-то жду, но
   не вижу визуально, что идёт процесс» (владелец, 19 сентября 2026).
   В базу пишется только в самом конце: прерванный Build ничего не меняет.
   cutPlanRun — то же разом. */
const CUT_FILL_WEIGHT=40;
/* restOnly — Build the rest (владелец, 18.11.2026): «то, что оптимизировано, в
   старый лист не положишь — не влезло при оптимизации; класть на стоковые и
   на новые листы, но стоковые нужно выбирать». Все листы собранного раскроя
   стоят как есть (на время прогона — как заблокированные), укладчик берёт
   только стёкла без листа и только отмеченные размеры и куски S-. */
function* cutPlanSteps(number,probe,quick,restOnly){
 if(!cutEstIs(number)&&!glassBatchFind(number))return {error:'Batch not found.'};
 const settings=cutSettingsOf(number),prev=cutPlanFor(number);
 if(restOnly){
  if(!prev||prev.reset)return {error:'Build the layout first.'};
  if(cutPlanStale(number))return {error:'Batch changed after the layout. Reset, then Build.'};
 }
 const all=cutPiecesOf(number,settings),live=all.filter(p=>!p.off);
 if(!live.length)return {error:'No glass to optimize.'};
 const sets=[],missing=[];
 const byGlass=new Map();live.forEach(p=>{const k=p.glass+'|'+p.mm;if(!byGlass.has(k))byGlass.set(k,[]);byGlass.get(k).push(p);});
 [...byGlass.entries()].sort((a,b)=>a[0].localeCompare(b[0])).forEach(([k,list])=>{
  /* probe — прикидка «а что если»: свои параметры, в базу ничего не пишется. */
  const glass=list[0].glass,mm=list[0].mm;
  const own=(prev&&prev.sheetPick&&prev.sheetPick[glass])||null,pick=probe?probe(glass,own):own,stock=cutStockFor(glass,pick,mm,number);
  const old=prev&&prev.groups.find(g=>g.glass===glass&&g.mm===mm);
  /* Build the rest: стёкла этого стекла все на листах — группа как была. */
  if(restOnly&&old&&list.every(p=>old.sheets.some(s=>s.pieces.some(x=>x.piece===p.piece)))){sets.push({keep:JSON.parse(JSON.stringify(old))});return;}
  if(!stock.length){missing.push(glass);return;}
  const paramsFor=size=>cutRunParams(mm,size,pick);
  /* Заблокированные листы прошлого прогона остаются как есть и идут первыми. */
  const keptSheets=[],keptIds=new Set();
  if(restOnly&&old)old.sheets.forEach(s=>{
   keptSheets.push(Object.assign(JSON.parse(JSON.stringify(s)),{no:keptSheets.length+1,locked:true}));
   s.pieces.forEach(p=>keptIds.add(p.piece));
  });
  else if(old)old.sheets.filter(s=>s.locked).forEach(s=>{
   const alive=s.pieces.filter(p=>list.some(x=>x.piece===p.piece));
   if(alive.length||(s.stock||[]).length){keptSheets.push({no:keptSheets.length+1,size:s.size||old.sheet,locked:true,stock:(s.stock||[]).map(x=>Object.assign({},x)),pieces:alive.map(p=>Object.assign({},p))});alive.forEach(p=>keptIds.add(p.piece));}
  });
  const kept=restOnly&&old?old.sheets.map(s=>JSON.parse(JSON.stringify(s))):null;
  const follow=paramsFor(stock[0]).follow,rest=list.filter(p=>!keptIds.has(p.piece)).map(p=>follow&&p.lay!=null?cutLaid(p,p.lay):p),jobs=[];
  /* Варианты раскладки; лучший выбирает cutScore. Полосы и столбики берут
     листы по порядку склада — при нескольких размерах каждый размер по
     очереди идёт первым. */
  const orders=[stock].concat(stock.filter((r,i)=>i>0&&!r.base&&!r.stock).map(r=>[r].concat(stock.filter(x=>x!==r))));
  const strips=(st,tag)=>CUT_STRATEGIES.forEach(strategy=>jobs.push({k:strategy.k+tag,w:1,run:()=>cutPack(rest,st,paramsFor,strategy,keptSheets,mm)}));
  /* Столбиками и рядами во всю высоту/ширину — как X-резы Perfect Cut. */
  const columns=(st,tag)=>[false,true].forEach(rows=>['asis','tall','wide'].forEach(orient=>['ffd','bfd'].forEach(fit=>
   jobs.push({k:(rows?'rows-':'cols-')+orient+'-'+fit+tag,w:1,run:()=>cutPackColumns(rest,st,paramsFor,keptSheets,{rows,orient,fit})}))));
  strips(stock,'');
  /* Проходы «лист за листом» с разными зёрнами случайности (результат
     повторяемый — зёрна постоянные); на больших батчах проходов меньше. */
  (quick?[0]:rest.length<=150?[1,2,3]:rest.length<=300?[1,2]:[1]).forEach(seed=>jobs.push({k:'fill'+seed,w:CUT_FILL_WEIGHT,steps:()=>cutPackFillSteps(rest,stock,paramsFor,keptSheets,false,seed,false,quick?CUT_FILL_PREVIEW:null)}));
  columns(stock,'');
  /* Полоса → столбик → стопка, как Perfect Cut: тот же «лист за листом», где
     к вариантам листа добавлены полосы со стопками. На любом числе стёкол
     (владелец, 29.10.2026: раз в год расчёт на 3–4 тысячи стёкол — укладка
     должна участвовать и там). Квота 2 788 стёкол: 245 → 240 листов, Build
     31 → 81 с на обычном ПК; до 600 стёкол раскрой тот же до байта (порог
     600 был до 29.10.2026). */
  if(!quick)jobs.push({k:'stack',w:CUT_FILL_WEIGHT,steps:()=>cutPackFillSteps(rest,stock,paramsFor,keptSheets,false,1,false,null,true)});
  /* Несколько размеров — ещё проход «каждый лист своего размера». */
  if(stock.filter(r=>!r.base).length>1||stock.some(r=>r.base))(quick?[0]:rest.length<=150?[1,2]:[1]).forEach(seed=>jobs.push({k:'fill-mix'+seed,w:CUT_FILL_WEIGHT*stock.length,steps:()=>cutPackFillSteps(rest,stock,paramsFor,keptSheets,false,seed,true,quick?CUT_FILL_PREVIEW:null)}));
  if(!quick&&rest.some(p=>p.priority>0))jobs.push({k:'fill-urgent',w:CUT_FILL_WEIGHT,steps:()=>cutPackFillSteps(rest,stock,paramsFor,keptSheets,true)});
  orders.slice(1).forEach(st=>{const tag='@'+st[0].key;strips(st,tag);columns(st,tag);});
  sets.push({glass,mm,pick,stock,paramsFor,rest,jobs,kept,follow:follow&&rest.some(p=>p.lay!=null),src:new Map(rest.map(p=>[p.piece,p])),miss:new Set(),sizeOrder:old&&old.sizeOrder});
 });
 const total=sets.reduce((a,x)=>a+(x.jobs||[]).reduce((n,j)=>n+j.w,0),0)||1;
 let done=0;const groups=[];
 for(const set of sets){
  if(set.keep){groups.push(set.keep);continue;}
  const prio=new Map(set.rest.map(p=>[p.piece,p.priority]));let win=null;
  for(const job of set.jobs){
   let packed;
   if(job.steps){const it=job.steps();let r=it.next();while(!r.done){yield (done+job.w*r.value)/total;r=it.next();}packed=r.value;}
   else packed=job.run();
   done+=job.w;
   if(packed){
    if(!quick)cutRightSize(packed,set.stock,set.paramsFor,set.src,set.miss);
    const first=packed.sheets[0]&&packed.sheets[0].size||set.stock[0];
    /* pick — правки прогона на экране: по ним же проверяются ручные правки и рисуется лист. */
    const g={glass:set.glass,mm:set.mm,sheet:first,stock:set.stock,pick:set.pick,params:set.paramsFor(first),sheets:packed.sheets,unplaced:packed.unplaced};
    if(!quick)g.sheets.forEach(s=>cutHealEdgeSlivers(s,s.size||g.sheet,set.paramsFor(s.size||g.sheet)));
    cutTidyGroup(g,set.paramsFor);cutGroupNumbers(g,set.paramsFor);
    const score=cutScore(g,prio);
    if(!win||cutScoreLess(score,win.score))win={g,score,strategy:job.k};
   }
   yield done/total;
  }
  win.g.strategy=win.strategy;
  if(!quick){
   const before=win.g.sheets.map(cutCloneSheet),safe=cutGroupCutQuality(win.g).bad===0;
   if(cutTightenGroup(win.g,set.paramsFor,set.src)){
    cutTidyGroup(win.g,set.paramsFor);
    win.g.sheets.forEach(s=>cutHealEdgeSlivers(s,s.size||win.g.sheet,set.paramsFor(s.size||win.g.sheet)));
    if(safe&&cutGroupCutQuality(win.g).bad)win.g.sheets=before;
    cutGroupNumbers(win.g,set.paramsFor);
   }
   if(cutGroupCutQuality(win.g).bad===0&&cutConsolidateSheets(win.g,set.paramsFor,set.src))cutGroupNumbers(win.g,set.paramsFor);
  }
  if(set.follow)cutLaidBack(win.g.sheets,set.src);
  if(!win.g.sheets.some(s=>s.locked||(s.stock||[]).length)){
   win.g.sizeOrder=set.sizeOrder||[];cutArrangeSheets(win.g);
  }
  /* Build the rest: прежние листы — те же байт в байт (Lock, Flip, сток), новые — за ними. */
  if(set.kept){
   win.g.sheets=set.kept.concat(win.g.sheets.filter(s=>!s.locked));
   win.g.sheets.forEach((s,i)=>{s.no=i+1;});
   win.g.sheet=set.kept[0]&&set.kept[0].size||win.g.sheet;win.g.sizeOrder=set.sizeOrder||win.g.sizeOrder;
   cutGroupNumbers(win.g,set.paramsFor);
  }
  groups.push(win.g);
  yield done/total;
 }
 if(!groups.length)return {error:missing.length?'No sheet size for '+missing.join(', ')+'. Add one below.':'No glass to optimize.'};
 const plan={batch:number,at:new Date().toISOString(),stamp:cutStamp(all),settings,sheetPick:(prev&&prev.sheetPick)||{},groups,missing,
  excluded:all.filter(p=>p.off).map(p=>p.piece),stats:{}};
 if(probe)return {plan:cutPlanRefresh(plan,all),probe:true};
 /* Незаблокированный лист пересобран — его куски в стоке больше не на месте:
    снимаем их со стока, номера не выдаются повторно. */
 const cancelled=[];
 if(prev&&!restOnly)prev.groups.forEach(g=>g.sheets.filter(s=>!s.locked).forEach(s=>(s.stock||[]).forEach(x=>{if(typeof stockOffcutCancel==='function')stockOffcutCancel(x.id);cancelled.push(x.id);})));
 cutPlanRefresh(plan,all);
 cutPlanPut(number,plan);
 return {plan,cancelled};
}
function cutPlanRun(number){return cutDrain(cutPlanSteps(number));}
function cutPlanRestSteps(number){return cutPlanSteps(number,null,false,true);}
/* --------------------------- А что если ---------------------------
   Владелец, 20 сентября 2026: на его тесте обрезка кромки 7/8 снизу стоила
   4 листа из 50 — но решать, резать ли кромку, ему. Поэтому программа не
   меняет ничего сама, а считает несколько прикидок и показывает цену: с
   нулевой кромкой, с ещё одним размером листа. В базу они не пишутся. */
function cutWhatIfCases(plan){
 const cases=[],g=plan.groups[0];if(!g)return cases;
 const pr=cutGroupParams(g,g.sheet),copy=pick=>JSON.parse(JSON.stringify(pick||{}));
 /* Обрезка кромки и Border — парами: «сделай Trim X & Y и Border X & Y, чтобы
    уменьшить нагрузку на глаза» (владелец, 20 сентября 2026). Если пара
    выигрывает, каждая сторона считается отдельно и показывается под ней. */
 const zero=fields=>(glass,own)=>{const x=copy(own);fields.forEach(f=>{x[f]=0;(x.sizes||[]).forEach(r=>{if(r)delete r[f];});});return x;};
 const pair=(fields,label)=>{
  const live=fields.filter(f=>+pr[f]>0);if(!live.length)return;
  cases.push({key:live.join('+'),label:(live.length>1?label:live[0]==='trimX'?'Trim X':live[0]==='trimY'?'Trim Y':live[0]==='borderX'?'Border X':'Border Y')+' 0',
   fields:live,pick:zero(live),parts:live.length>1?live.map(f=>({key:f,label:(f==='trimX'?'Trim X':f==='trimY'?'Trim Y':f==='borderX'?'Border X':'Border Y')+' 0 only',fields:[f],pick:zero([f])})):null});
 };
 pair(['trimX','trimY'],'Trim X & Y');pair(['borderX','borderY'],'Border X & Y');
 /* Куски стока, которые ещё не отмечены: что будет, если взять. */
 const on=new Set(g.stock.map(r=>r.key));
 const pickOn=key=>(glass,own)=>{const y=copy(own);if(!Array.isArray(y.sizes))y.sizes=cutSheetOptions(glass).map(r=>({key:cutSheetKey(r),limit:0,off:false}));
  const row=y.sizes.find(r=>r&&r.key===key);if(row)row.off=false;else y.sizes.push({key,limit:0,off:false});return y;};
 (cutEstIs(plan.batch)?[]:cutStockPieces(g.glass,g.mm,plan.batch)).filter(x=>!on.has(x.key)).slice(0,2)
  .forEach(x=>cases.push({key:'stock:'+x.key,label:'+ '+x.id+' · '+frac16(x.w)+' × '+frac16(x.h)+'″',pick:pickOn(x.key)}));
 cutSheetOptions(g.glass).map(x=>Object.assign({},x,{key:cutSheetKey(x)})).filter(x=>!on.has(x.key)).sort((a,b)=>b.w*b.h-a.w*a.h).slice(0,2)
  .forEach(x=>cases.push({key:'size:'+x.key,label:'+ '+frac16(x.w)+' × '+frac16(x.h)+'″',pick:pickOn(x.key)}));
 return cases.slice(0,5);
}
/* Прикидки идут по очереди; у выигравшей пары считаются ещё и стороны по
   отдельности — вдруг хватит убрать одну. */
function* cutWhatIfSteps(number){
 const plan=cutPlanFor(number);if(!plan||plan.reset)return {error:'Build first.'};
 const cases=cutWhatIfCases(plan);if(!cases.length)return {error:'Nothing to try: edges are already 0 and every sheet size is on.'};
 const now={label:'As built',sheets:plan.stats.sheets,area:plan.stats.area,used:plan.stats.usedPct,delta:0,now:true};
 const rows=[now];
 const queue=cases.slice(),quick=plan.stats.total>300;let done=0,total=cases.length;
 while(queue.length){
  const c=queue.shift(),it=cutPlanSteps(number,c.pick,quick);let r=it.next();
  while(!r.done){yield (done+r.value)/total;r=it.next();}
  done++;
  const out=r.value;
  if(out&&out.plan){
   const row={key:c.key,label:c.label,sheets:out.plan.stats.sheets,area:out.plan.stats.area,used:out.plan.stats.usedPct,estimated:quick,
    delta:cutFt2(out.plan.stats.area-now.area),sub:!!c.sub};
   rows.push(row);
   if(c.parts&&row.delta<-1e-6){c.parts.forEach(p=>{queue.push(Object.assign({sub:true},p));total++;});}
  }
  yield done/total;
 }
 return {rows};
}
/* Принять прикидку: сброс, новые параметры, Build его уже собирает. */
function cutWhatIfApply(number,key){
 const plan=cutPlanFor(number);if(!plan)return {error:'Build first.'};
 const list=cutWhatIfCases(plan),c=list.find(x=>x.key===key)||list.reduce((f,x)=>f||(x.parts||[]).find(p=>p.key===key),null);
 if(!c)return {error:'No such option.'};
 const glasses=plan.groups.map(g=>g.glass),picks={};
 glasses.forEach(glass=>{picks[glass]=c.pick(glass,plan.sheetPick&&plan.sheetPick[glass]||null);});
 const r=cutPlanReset(number);if(r.error)return r;
 const next=cutPlanFor(number);next.sheetPick=Object.assign({},next.sheetPick,picks);
 cutSave(number);return cutPlanRedraft(number);
}
/* ------------------------------ Reset ------------------------------
   Как в Perfect Cut: «Perfect Cut не даёт ничего изменить, если оптимизация
   не скинута»; «добавим кнопку полный сброс оптимизации (листов, заполненных
   оптимизацией, не будет), а Rebuild сменим на Build» (владелец, 19 сентября
   2026). Пока раскрой собран, параметры закрыты — правится только сама
   раскладка (руками). Reset убирает листы раскладки; остаются только
   заблокированные — их человек закрепил сам, на них бывает забуканный сток,
   и Build ставит их первыми. После Reset параметры правятся, Build собирает
   заново. Раскроя ещё нет — он такой же сброшенный: сначала параметры,
   потом Build. */
function cutPlanDraft(number){
 if(!cutEstIs(number)&&!glassBatchFind(number))return null;
 const prev=cutPlanFor(number),settings=prev&&prev.settings||{},sheetPick=prev&&prev.sheetPick||{};
 const all=cutPiecesOf(number,settings),live=all.filter(p=>!p.off),groups=[],missing=[];
 const byGlass=new Map();live.forEach(p=>{const k=p.glass+'|'+p.mm;if(!byGlass.has(k))byGlass.set(k,[]);byGlass.get(k).push(p);});
 [...byGlass.entries()].sort((a,b)=>a[0].localeCompare(b[0])).forEach(([k,list])=>{
  const glass=list[0].glass,mm=list[0].mm,pick=sheetPick[glass]||null,stock=cutStockFor(glass,pick,mm,number);
  /* Галочки сняты со всех размеров — группа всё равно нужна: иначе экран
     схлопывался в «No sheet size», таблица размеров исчезала вместе с
     галочками, и поставить их обратно было негде. Владелец, 21 сентября 2026:
     «убираю последнюю галочку — меня выбрасывает и не даёт пересобрать, пока
     не создам новый размер». Build по-прежнему откажется, пока размер не
     отмечен, — это говорит жёлтая строка сверху. */
  const known=stock.length?null:(cutSheetOptions(glass)[0]||null);
  if(!stock.length&&!known){missing.push(glass);return;}
  if(!stock.length)missing.push(glass);
  const old=prev&&prev.groups.find(g=>g.glass===glass&&g.mm===mm),sheets=[];
  if(old)old.sheets.filter(s=>s.locked).forEach(s=>{
   const alive=s.pieces.filter(p=>list.some(x=>x.piece===p.piece));
   if(alive.length||(s.stock||[]).length)sheets.push({no:sheets.length+1,size:s.size||old.sheet,locked:true,stock:(s.stock||[]).map(x=>Object.assign({},x)),pieces:alive.map(p=>Object.assign({},p))});
  });
  const first=sheets[0]&&sheets[0].size||stock[0]||known;
  groups.push({glass,mm,sheet:first,stock,pick,params:cutRunParams(mm,first,pick),sheets,unplaced:[],strategy:''});
 });
 const plan={batch:number,at:'',stamp:cutStamp(all),settings,sheetPick,groups,missing,excluded:all.filter(p=>p.off).map(p=>p.piece),stats:{},reset:true};
 return cutPlanRefresh(plan,all);
}
/* Что сделает Reset (проход 11.10.2026: на порезанном батче он молча стирал
   раскладку и снимал со стока остатки, которые уже лежат на стеллаже).
   Лист с порезанным стеклом — порезан: его остаток в стоке остаётся.
   cut / of — сколько стёкла батча уже порезано. */
function cutResetPreview(number){
 const prev=cutPlanFor(number),b=cutEstIs(number)?null:glassBatchFind(number);
 const live=b?b.items.filter(i=>!i.releasedAt):[],cutSet=new Set(live.filter(i=>i.cutStartedAt).map(i=>i.piece));
 const out={cancel:[],keep:[],sheets:0,pieces:0,cut:cutSet.size,of:live.length};
 if(prev&&!prev.reset)prev.groups.forEach(g=>g.sheets.filter(s=>!s.locked).forEach(s=>{
  const done=(s.pieces||[]).some(p=>cutSet.has(p.piece));out.sheets++;out.pieces+=(s.pieces||[]).length;
  (s.stock||[]).forEach(x=>(done?out.keep:out.cancel).push(x.id));
 }));
 return out;
}
function cutResetWarn(number){const r=cutResetPreview(number);return r.cut?' '+r.cut+' of '+r.of+' glass already cut.':'';}
/* Отменённое непорезанное стекло уходит с батча: при Reset и при Rebuild sheets. */
function cutPlanCancelledOff(b,now){
 const stops=glassStopMap(),ids=glassBatchActiveItems(b).filter(i=>!i.cutStartedAt&&stops.get(i.piece)==='Cancelled').map(i=>i.piece);
 if(ids.length)glassBatchCancelPieces(ids,now,'Cancelled');return ids.length;
}
/* Rebuild sheets (владелец, 22.12.2026: «отменить только листы, на которых этот [заказ], и предложить пересобрать, и при нажатии
   «пересобрать» отменённые автоматом уходят с оптимизации»). Лист с ушедшим стеклом, где ещё ничего не порезано, уходит целиком,
   со своими кусками в сток; на начатом ушедшее стекло пропадает с раскладки; остальные листы стоят как есть. Стёкла снятых
   листов кладёт Build the rest. Ответ: {sheets — снято листов, left — стёкол без листа}. */
function cutPlanDropGone(number){
 const out=storageCommand(()=>{
  const b=glassBatchFind(number),prev=cutPlanFor(number),stale=b&&prev&&!prev.reset?glassBatchStale(b):null;if(!stale)throw new Error('Nothing to rebuild.');
  const now=new Date().toISOString(),gone=new Set(stale.gone.keys());cutPlanCancelledOff(b,now);
  const cut=new Set(b.items.filter(i=>i.cutStartedAt).map(i=>i.piece)),plan=JSON.parse(JSON.stringify(prev));let sheets=0;
  plan.groups.forEach(g=>{
   g.sheets=g.sheets.filter(s=>{
    if(!s.pieces.some(p=>gone.has(p.piece)))return true;
    if(s.pieces.some(p=>cut.has(p.piece))){s.pieces=s.pieces.filter(p=>!gone.has(p.piece));return true;}
    sheets++;(s.stock||[]).forEach(x=>{if(typeof stockOffcutCancel==='function')stockOffcutCancel(x.id);});return false;
   });
   g.sheets.forEach((s,i)=>{s.no=i+1;});
  });
  plan.groups=plan.groups.filter(g=>g.sheets.length);
  const all=cutPiecesOf(number,plan.settings||{}),on=new Set(plan.groups.flatMap(g=>g.sheets.flatMap(s=>s.pieces.map(p=>p.piece))));
  plan.stamp=cutStamp(all);cutPlanRefresh(plan,all);
  b.history.push({at:now,action:'Sheets rebuilt · '+stale.text,pieces:[],qty:sheets});
  cutPlanPut(number,plan);return {sheets,left:all.filter(p=>!p.off&&!on.has(p.piece)).length};
 });
 return out.ok?out.value:{error:out.error};
}
function cutPlanReset(number){
 {const b=cutEstIs(number)?null:glassBatchFind(number),off=b&&glassBatchStale(b);if(off&&[...off.gone.values()].includes('Cancelled'))storageCommand(()=>cutPlanCancelledOff(b,new Date().toISOString())>0);}
 const prev=cutPlanFor(number),pre=cutResetPreview(number),plan=cutPlanDraft(number);if(!plan)return {error:'Batch not found.'};
 pre.cancel.forEach(id=>{if(typeof stockOffcutCancel==='function')stockOffcutCancel(id);});
 /* Reset построенного раскроя — в History батча. */
 const b=cutEstIs(number)?null:glassBatchFind(number);
 if(b&&prev&&!prev.reset)b.history.push({at:new Date().toISOString(),action:'Layout reset · '+pre.sheets+' sheet'+(pre.sheets===1?'':'s')+(pre.cut?' · '+pre.cut+' of '+pre.of+' already cut':''),pieces:[],qty:pre.pieces});
 cutPlanPut(number,plan);return {ok:true,plan,cancelled:pre.cancel,kept:pre.keep};
}
/* Раскладка есть — хоть один лист. По ней печать «By sheet». */
function cutPlanLaid(number){const p=cutPlanFor(number);return p&&p.groups.some(g=>g.sheets.length)?p:null;}
/* Параметры правятся только в сброшенном раскрое. */
function cutPlanEditable(number){
 const plan=cutPlanFor(number);
 if(!plan)return cutPlanReset(number);
 if(!plan.reset)return {error:'Reset the optimization to change settings.'};
 return {ok:true,plan};
}
/* После правки параметров сброшенный раскрой пересобирается как черновик:
   стёкла, размеры листов и линии — по новым значениям. */
function cutPlanRedraft(number){
 const plan=cutPlanDraft(number);if(!plan)return {error:'Batch not found.'};
 cutPlanPut(number,plan);return {ok:true,plan};
}
/* Вариант с неразламываемой полосой или застрявшим резом не должен побеждать
   пригодную для стола укладку даже при меньшем числе листов. */
function cutGroupCutQuality(g){
 let bad=0,breaks=0;
 g.sheets.forEach(s=>{const c=cutSheetCuts(s,s.size||g.sheet,cutGroupParams(g,s.size||g.sheet),s.flip);if(!c.ok)bad++;breaks+=c.breaks;});
 return {bad,breaks};
}
/* Цель: все детали и режущаяся схема → минимум ft² листов → минимум листов →
   минимум надломов. Срочность и компактность разрешают оставшееся равенство.
   ft² раньше числа листов (владелец 01.12.2026): «минимум фт2 более важно чем
   количество листов… меньше сквер фит лучше» — разные размеры листов для того
   и есть, чтобы выбрать лучшие и меньше отхода и стока. При одном размере
   листа ft² и число листов — одно и то же; разница только у смеси размеров. */
/* Срочность: срочное стекло (приоритет выше 5) на позднем листе — штраф.
   Срочность идёт после ft² и числа листов: «максимально дать приоритизацию к
   первым листам, но основной задачей является оптимизация под низший
   процент» (владелец, 17 сентября 2026).
   Дальше — компактность: при равных квадратных футах берём раскладку, где
   недобор собран на одном листе, а не размазан по нескольким. «Ни в коем
   случае не размазывай по листам стёкла — раскрой должен быть супер
   компактный на весь батч» (владелец, 20 сентября 2026). Процент по батчу
   от этого не меняется (он зависит только от ft² листов), но самый пустой
   лист можно не резать, а перенести в следующий батч. */
function cutScore(g,prio,quality){
 quality=quality||cutGroupCutQuality(g);
 const area=g.sheets.reduce((a,s)=>{const z=s.size||g.sheet;return a+cutArea(z.w,z.h);},0);
 const offcut=g.sheets.reduce((a,s)=>a+((s.offcuts||[])[0]?cutArea(s.offcuts[0].w,s.offcuts[0].h):0),0);
 const late=prio?g.sheets.reduce((a,s,i)=>a+s.pieces.reduce((b,p)=>b+cutPrioWeight(prio.get(p.piece))*i,0),0):0;
 const fills=g.sheets.filter(s=>!s.locked).map(s=>{const z=s.size||g.sheet;return s.pieces.reduce((a,p)=>a+p.w*p.h,0)/(z.w*z.h);});
 return [(g.unplaced||[]).length,quality.bad,area,g.sheets.length,late,-offcut,quality.breaks,fills.length?Math.min(...fills):0];
}
function cutScoreLess(a,b){for(let i=0;i<a.length;i++){if(a[i]<b[i]-1e-9)return true;if(a[i]>b[i]+1e-9)return false;}return false;}
/* ------------------------------ Остатки в сток ------------------------------
   Решает человек, не программа: подсказанный кусок (sheet.offcuts) идёт в сток
   кнопкой — получает номер S-…, запись в DB.stockOffcut и стикер. Лист при
   этом блокируется: кусок забукан с этого места, пересчёт его не сдвинет.
   Split — отрезать от подсказки кусок нужного размера (от угла ближе к нулю). */
function cutSheetAt(number,glass,sheetNo){
 const plan=cutPlanFor(number),g=plan&&plan.groups.find(x=>x.glass===glass),s=g&&g.sheets.find(x=>x.no===+sheetNo);
 return s?{plan,g,s}:null;
}
function cutStockBook(number,glass,sheetNo,rect){
 if(cutEstIs(number))return {error:'Preview only.'};
 const at=cutSheetAt(number,glass,sheetNo);if(!at)return {error:'No such sheet.'};
 const {plan,g,s}=at,params=cutGroupParams(g,s.size),u=cutUsable(s.size||g.sheet,params);
 const box={x:cutRound(+rect.x),y:cutRound(+rect.y),w:cutRound(+rect.w),h:cutRound(+rect.h)};
 if(!(box.w>0&&box.h>0))return {error:'Enter the size, for example 40 × 40.'};
 if(box.x<u.x0-1e-6||box.y<u.y0-1e-6||box.x+box.w>u.x1+1e-6||box.y+box.h>u.y1+1e-6)return {error:'Outside the sheet'};
 const hit=cutTaken(s).find(p=>box.x<p.x+p.w-1e-6&&p.x<box.x+box.w-1e-6&&box.y<p.y+p.h-1e-6&&p.y<box.y+box.h-1e-6);
 if(hit)return {error:'Overlaps '+hit.piece};
 const whole=cutSheetCutsFor(g,s).ok,rec=stockOffcutAdd({glass:g.glass,mm:g.mm,w:box.w,h:box.h,batch:number,sheet:s.no,x:box.x,y:box.y});
 s.stock.push(Object.assign({id:rec.id},box));s.locked=true;
 cutPlanRefresh(plan);cutSave(number);
 /* Кусок взят, а край стал тоньше Min dist — сказать сразу, не запрещая (аудит 22.12.2026, №33). */
 return Object.assign({ok:true,id:rec.id},!whole||cutSheetCutsFor(g,s).ok?{}:{warn:'Leaves a strip thinner than Min dist. Check the sheet before cutting.'});
}
function cutStockTake(number,glass,sheetNo,index){
 if(cutEstIs(number))return {error:'Preview only.'};
 const at=cutSheetAt(number,glass,sheetNo),o=at&&(at.s.offcuts||[])[+index];
 if(!o)return {error:'No such offcut.'};
 return cutStockBook(number,glass,sheetNo,o);
}
/* Split — один рез, как на столе: по длине (X) или по ширине (Y). Кусок в
   сток получает вторую сторону целиком — до линии Border: «40 × 40 — это
   минимальный размер, а не базовый; всё, что вне, можно использовать —
   экстендед размер прям до края бордера» (владелец, 18 сентября 2026).
   Кусок — от стороны нуля, у стёкол; остаток — к краю листа, он снова
   подсказка, если не меньше минимума. */
function cutStockSplit(number,glass,sheetNo,index,axis,size){
 if(cutEstIs(number))return {error:'Preview only.'};
 const at=cutSheetAt(number,glass,sheetNo),o=at&&(at.s.offcuts||[])[+index];
 if(!o)return {error:'No such offcut.'};
 if(axis!=='length'&&axis!=='width')return {error:'Cut along length or width.'};
 const v=typeof cutIn==='function'?cutIn(size,null):+size,full=axis==='length'?o.w:o.h;
 if(!(v>0))return {error:'Enter the size, for example 40.'};
 if(v>full+1e-6)return {error:'Longer than this offcut.'};
 const box=axis==='length'?{x:o.x,y:o.y,w:v,h:o.h}:{x:o.x,y:o.y,w:o.w,h:v};
 const params=cutGroupParams(at.g,at.s.size);
 if(!cutOffcutOk(box.w,box.h,params))
  return {error:'Smaller than the minimum offcut '+frac16(params.minOffcutW)+' × '+frac16(params.minOffcutH)+'″'+(+params.minOffcutFt2>0?' or '+frac16(params.minOffcutFt2)+' ft²':'')+'.'};
 return cutStockBook(number,glass,sheetNo,box);
}
/* Ещё одна строка того же размера в складе прогона — сразу без Trim и Border;
   поля правятся как у любой строки. */
/* Правка параметров прогона — только в сброшенном раскрое (cutPlanEditable),
   и черновик сразу пересобирается по новым значениям (cutPlanRedraft).
   Минимальный остаток стёкла не двигает — его можно менять и в собранном:
   меняются только подсказки остатков. */
/* Свой размер листа — только этого батча и этого стекла (владелец 17.11.2026:
   «создам выдуманный размер — он всегда подтягивается и везде, а касалось
   только этого батча»). Для всех батчей размер заводят в Master Data → Cutting. */
function cutAddBatchSize(number,glass,w,h){
 const a=typeof cutIn==='function'?cutIn(w,null):+w,b=typeof cutIn==='function'?cutIn(h,null):+h;
 if(!(a>0&&b>0))return {error:'Enter the sheet size, for example 130 × 96.'};
 if(a>400||b>400)return {error:'Sheet size is in inches, for example 130 × 96.'};
 const open=cutPlanAddable(number,glass);if(open.error)return open;const plan=open.plan,pick=cutRunPick(plan,glass);
 const size={w:Math.max(a,b),h:Math.min(a,b)},key=cutSheetKey(size);
 if(cutSheetOptions(glass).some(r=>cutSheetKey(r)===key)||(pick.sizes||[]).some(x=>x&&x.key===key))return {error:'This sheet size is already there.'};
 if(!Array.isArray(pick.sizes))pick.sizes=cutSheetOptions(glass).map(r=>({key:cutSheetKey(r),limit:0,off:false}));
 pick.sizes.push({key,own:true,w:size.w,h:size.h,limit:0,off:false});
 return Object.assign(cutPlanAdded(number,open),{key});
}
function cutRemoveBatchSize(number,glass,key){
 const open=cutPlanAddable(number,glass,key);if(open.error)return open;
 if(open.built&&open.plan.groups.some(g=>g.glass===glass&&g.sheets.some(s=>cutBaseKey(cutSheetKey(s.size||g.sheet))===key)))return {error:'Reset the optimization to change settings.'};
 const pick=cutRunPick(open.plan,glass);pick.sizes=(pick.sizes||[]).filter(x=>x&&x.key!==key&&cutBaseKey(x.key)!==key);
 return cutPlanAdded(number,open);
}
function cutAddSameSize(number,glass,key){
 const open=cutPlanEditable(number);if(open.error)return open;const plan=open.plan;
 const base=cutBaseKey(key),mine=((plan.sheetPick&&plan.sheetPick[glass]||{}).sizes||[]).find(x=>x&&x.own&&x.key===base);
 const opt=cutSheetOptions(glass).find(r=>cutSheetKey(r)===base)||mine;if(!opt)return {error:'No such sheet size.'};
 const pick=cutRunPick(plan,glass);
 if(!Array.isArray(pick.sizes))pick.sizes=cutSheetOptions(glass).map(r=>({key:cutSheetKey(r),limit:0,off:false}));
 let n=2;while(pick.sizes.some(x=>x&&x.key===base+'#'+n))n++;
 const row={key:base+'#'+n,base,w:opt.w,h:opt.h,limit:0,off:false,trimX:0,trimY:0,borderX:0,borderY:0};
 const at=pick.sizes.map(x=>x&&cutBaseKey(x.key)).lastIndexOf(base);
 pick.sizes.splice(at<0?pick.sizes.length:at+1,0,row);
 return Object.assign(cutPlanRedraft(number),{key:row.key});
}
function cutRemoveSameSize(number,glass,key){
 if(String(key).indexOf('#')<0)return {error:'No such sheet size.'};
 const open=cutPlanEditable(number);if(open.error)return open;
 const pick=cutRunPick(open.plan,glass);pick.sizes=(pick.sizes||[]).filter(x=>x&&x.key!==key);
 return cutPlanRedraft(number);
}
/* Удалить лист: его стёкла уходят в «Not on a sheet», сток с него — в отход
   («нет функции удаления листа… нужно добавить удаление любого листа, а если
   на нём были стёкла — скидывать их как не на листе»). */
function cutSheetDelete(number,glass,sheetNo){
 const at=cutSheetAt(number,glass,sheetNo);if(!at)return {error:'No such sheet.'};
 const {plan,g,s}=at;
 (s.stock||[]).forEach(x=>{if(typeof stockOffcutCancel==='function')stockOffcutCancel(x.id);});
 g.sheets=g.sheets.filter(x=>x!==s);g.sheets.forEach((x,i)=>{x.no=i+1;});
 cutPlanRefresh(plan);cutSave(number);
 return {ok:true,pieces:s.pieces.length,stock:(s.stock||[]).length};
}
/* Пустой лист: оператор собирает его руками, не сбрасывая готовый раскрой.
   Какой — выбирает человек в меню + Sheet (владелец, 18.11.2026: «+ решает,
   что я хочу добавить оффкат такого же размера»): размер из таблицы Sheets
   или отмеченный кусок S-. Без key — размер открытого листа; кусок S- со
   стеллажа один, второй такой же лист из него не сделать. */
function cutSheetAdd(number,glass,sheetNo,key){
 const at=cutSheetAt(number,glass,sheetNo);if(!at)return {error:'No such sheet.'};
 const {plan,g,s}=at,pick=plan.sheetPick&&plan.sheetPick[glass],rows=cutStockFor(glass,pick,g.mm,number);
 let size;
 if(key){const r=rows.find(x=>x.key===key);if(!r)return {error:'Tick this sheet in Sheets first.'};size=cutSizeOf(r);}
 else{size=Object.assign({},s.size||g.sheet);if(/^S-/.test(size.key||''))return {error:'A stock offcut cannot be duplicated.'};}
 if(!(size.w>0&&size.h>0))return {error:'This sheet has no size.'};
 const k=cutSheetKey(size),row=rows.find(x=>x.key===k);
 const used=g.sheets.filter(x=>cutSheetKey(x.size||g.sheet)===k).length;
 if(/^S-/.test(k)&&used)return {error:'This offcut is already on a sheet.'};
 if(row&&row.limit>0&&used>=row.limit)return {error:'No more sheets of this size.'};
 const sheet={no:g.sheets.length+1,size,locked:false,stock:[],pieces:[]};
 const last=g.sheets.findLastIndex(x=>cutSizeId(x.size||g.sheet)===cutSizeId(size));
 g.sheets.splice(last<0?g.sheets.length:last+1,0,sheet);g.sheets.forEach((x,i)=>{x.no=i+1;});
 cutPlanRefresh(plan);cutSave(number);return {ok:true,sheet:sheet.no};
}
/* Куда можно перенести лист: открытые батчи с тем же стеклом, где рез не начат. */
function cutMoveTargets(number,glass){
 if(cutEstIs(number))return [];
 return (DB.glassBatch||[]).filter(b=>b.number!==number).map(b=>{
  const live=b.items.filter(i=>!i.releasedAt);if(!live.length||live.some(i=>i.cutStartedAt))return null;
  const pieces=cutPieces(b,{});return pieces.length&&pieces.every(p=>p.glass===glass)?{number:b.number,pieces:pieces.length}:null;
 }).filter(Boolean).sort((a,b)=>b.number.localeCompare(a.number));
}
/* Не резать лист сейчас: его стёкла уходят в новый батч, раскладка листа — с
   ними (как владелец делает сейчас: «вырезая или копируя с прошлой
   оптимизации»), забуканный на листе сток — тоже. В новом батче лист без
   стока не заблокирован: придут новые заказы — пересчёт дозаполнит место. */
/* target — номер уже открытого батча с тем же стеклом; пусто — новый батч.
   «Процесс: идём в батч, где последний пустой лист, мув в новый проект,
   копируем 3–5 стёкол и вставляем в новый батч… если можно упростить — нужно
   упростить» (владелец, 18 сентября 2026). Лист встаёт в раскрой того батча
   последним листом, как есть. */
function cutMoveSheet(number,glass,sheetNo,target){
 if(cutEstIs(number))return {error:'Preview only.'};
 const at=cutSheetAt(number,glass,sheetNo);if(!at)return {error:'No such sheet.'};
 const {plan,g,s}=at,ids=s.pieces.map(p=>p.piece);if(!ids.length)return {error:'No glass on this sheet.'};
 if(target&&!cutMoveTargets(number,glass).some(x=>x.number===target))return {error:'Batch '+target+' cannot take this glass.'};
 const tplan=target?cutPlanFor(target):null,tStale=tplan?cutPlanStale(target):false;
 const wasStale=cutPlanStale(number),moved=glassBatchMove(number,ids,{deferTouch:true,to:target||''});if(moved.error)return moved;
 /* Со стоком лист остаётся заблокированным — иначе пересчёт в новом батче снял бы сток. */
 const to=moved.number,sheet=cutCloneSheet(s);delete sheet.strips;sheet.locked=!!(sheet.stock||[]).length;
 g.sheets=g.sheets.filter(x=>x!==s);g.sheets.forEach((x,i)=>{x.no=i+1;});
 if(!g.sheets.length)plan.groups=plan.groups.filter(x=>x!==g);
 const settings={};ids.forEach(id=>{if(plan.settings&&plan.settings[id])settings[id]=Object.assign({},plan.settings[id]);});
 const pick=plan.sheetPick&&plan.sheetPick[glass]?JSON.parse(JSON.stringify(plan.sheetPick[glass])):null;
 let np=tplan;
 if(np){
  np.settings=Object.assign({},np.settings||{},settings);
  let tg=np.groups.find(x=>x.glass===g.glass&&x.mm===g.mm);
  if(!tg){tg={glass:g.glass,mm:g.mm,sheet:Object.assign({},s.size||g.sheet),stock:g.stock,pick:np.sheetPick&&np.sheetPick[glass]||null,params:g.params,sheets:[],unplaced:[],strategy:'moved'};np.groups.push(tg);}
  /* Раскрой того батча сброшен — лист без стока не встаёт: его стёкла
     разложит Build вместе с остальными. */
  if(!np.reset||sheet.locked){sheet.no=tg.sheets.length+1;tg.sheets.push(sheet);}
 }else{
  sheet.no=1;
  np={batch:to,at:new Date().toISOString(),stamp:'',settings,sheetPick:pick?{[glass]:pick}:{},
   groups:[{glass:g.glass,mm:g.mm,sheet:Object.assign({},s.size||g.sheet),stock:g.stock,pick,params:g.params,sheets:[sheet],unplaced:[],strategy:'moved'}],missing:[],excluded:[],stats:{}};
  DB.cutPlan.push(np);
 }
 (s.stock||[]).forEach(x=>{const r=typeof stockOffcutFind==='function'&&stockOffcutFind(x.id);if(r){r.batch=to;r.sheet=sheet.no;}});
 if(!tStale)np.stamp=cutStamp(cutPieces(glassBatchFind(to),np.settings));
 cutPlanRefresh(np);
 if(!wasStale)plan.stamp=cutStamp(cutPieces(glassBatchFind(number),plan.settings||{}));
 cutPlanRefresh(plan);touch();
 return {ok:true,number:to,pieces:ids.length,sheet:sheet.no,added:!!target};
}
/* Полка «Not on a sheet»: стёкла батча, которых нет ни на одном листе
   раскроя. Владелец, 19.10.2026: «они висят в пендинге, и если мне нужно, то
   я их сам выделю и отправлю правым кликом в To batch или вообще в другой
   батч». Ничего само не уходит — решает человек. */
function cutLooseCheck(number,ids){
 if(cutEstIs(number))return {error:'Preview only.'};
 const b=glassBatchFind(number);if(!b)return {error:'Batch not found.'};
 ids=[...new Set(ids||[])];if(!ids.length)return {error:'Nothing selected.'};
 const plan=cutPlanFor(number),live=new Map(glassBatchActiveItems(b).map(i=>[i.piece,i]));
 if(ids.some(id=>!live.has(id)))return {error:'Glass is not in '+number+'.'};
 if(plan&&ids.some(id=>cutFind(plan,id)))return {error:'Only glass not on a sheet.'};
 if(ids.some(id=>live.get(id).cutStartedAt))return {error:'Cutting has started on this glass.'};
 return {b,plan,ids};
}
/* Раскрой батча после того, как стёкла ушли или пришли: если он не был
   устаревшим, метка обновляется — полка изменилась, листы те же. */
function cutLooseRestamp(number,wasStale){
 const plan=cutPlanFor(number),b=glassBatchFind(number);if(!plan||!b)return;
 if(!wasStale)plan.stamp=cutStamp(cutPieces(b,plan.settings||{}));
 cutPlanRefresh(plan);
}
/* В To batch: стёкла уходят из батча с тем же Glass ID и ждут следующий батч
   вместе с новыми заказами. Заказ не трогаем — это не Unbatch (тот
   возвращает заказ в To verify). */
function cutLooseBack(number,ids){
 const c=cutLooseCheck(number,ids);if(c.error)return c;
 const wasStale=c.plan?cutPlanStale(number):false;
 glassBatchCancelPieces(c.ids,new Date().toISOString(),'Back to To batch');
 cutLooseRestamp(number,wasStale);touch();
 return {ok:true,pieces:c.ids.length};
}
/* В другой батч: новый или открытый с тем же стеклом, где рез не начат
   (как Move sheet). Там стёкла ложатся на полку; приоритет 10 даёт пометка
   from (cutPieces). Настройки стёкол прогона — с ними. */
function cutLooseMove(number,ids,target){
 const c=cutLooseCheck(number,ids);if(c.error)return c;
 const pieces=cutPieces(c.b,c.plan&&c.plan.settings||{}).filter(p=>c.ids.includes(p.piece)),glass=[...new Set(pieces.map(p=>p.glass))];
 if(target&&(glass.length!==1||!cutMoveTargets(number,glass[0]).some(x=>x.number===target)))return {error:'Batch '+target+' cannot take this glass.'};
 const wasStale=c.plan?cutPlanStale(number):false,tplan=target?cutPlanFor(target):null,tStale=tplan?cutPlanStale(target):false;
 const moved=glassBatchMove(number,c.ids,{deferTouch:true,to:target||''});if(moved.error)return moved;
 if(tplan&&c.plan&&c.plan.settings){tplan.settings=tplan.settings||{};c.ids.forEach(id=>{if(c.plan.settings[id])tplan.settings[id]=Object.assign({},c.plan.settings[id]);});}
 cutLooseRestamp(number,wasStale);cutLooseRestamp(moved.number,tStale);touch();
 return {ok:true,number:moved.number,pieces:c.ids.length,added:!!target};
}
/* Снять со стока — обратно в отход. Номер остаётся за записью: стикер с ним
   мог уже уйти на стеллаж. */
function cutStockCancel(number,id){
 if(cutEstIs(number))return {error:'Preview only.'};
 const plan=cutPlanFor(number);if(!plan)return {error:'Optimize first.'};
 for(const g of plan.groups)for(const s of g.sheets){
  const i=(s.stock||[]).findIndex(x=>x.id===id);
  if(i>=0){s.stock.splice(i,1);if(typeof stockOffcutCancel==='function')stockOffcutCancel(id);cutPlanRefresh(plan);cutSave(number);return {ok:true};}
 }
 return {error:'Not in stock.'};
}
/* Пересчёт цифр после любой правки руками. */
function cutPlanRefresh(plan,pieces){
 pieces=pieces||cutPiecesOf(plan.batch,plan.settings||{});
 plan.groups.forEach(g=>cutGroupNumbers(g,size=>cutGroupParams(g,size)));
 const t=cutTotals(plan.groups),live=pieces.filter(p=>!p.off);
 plan.stats=Object.assign(t,{total:live.length,excluded:pieces.length-live.length,
  unplaced:plan.groups.reduce((n,g)=>n+(g.unplaced||[]).length,0)});
 plan.orders=cutByOrder(plan,pieces);
 return plan;
}
function cutPlanStale(number,pieces){
 const plan=cutPlanFor(number);
 if(!plan||!cutEstIs(number)&&!glassBatchFind(number))return false;
 const source=pieces||cutPiecesOf(number,plan.settings||{});
 if(plan.stamp===cutStamp(source))return false;
 if(plan.stamp!==cutLegacyStamp(source))return true;
 /* Existing rectangle-only plans remain usable after the upgrade. A legacy
    stamp cannot prove a Shape contour, so any such plan must be rebuilt. */
 if(source.some(p=>!p.off&&p.shape)||plan.groups.some(g=>g.sheets.some(s=>s.pieces.some(p=>p.shape))))return true;
 const groups=new Set(),placed=new Map();
 plan.groups.forEach(g=>{
  const material=g.glass+'|'+g.mm;groups.add(material);
  g.sheets.forEach(s=>s.pieces.forEach(p=>placed.set(p.piece,material)));
 });
 return source.some(p=>!p.off&&(!groups.has(p.glass+'|'+p.mm)||
  placed.has(p.piece)&&placed.get(p.piece)!==p.glass+'|'+p.mm));
}
function cutPlanIndex(number){
 const plan=cutPlanFor(number),m=new Map();if(!plan)return m;
 /* pos — номер стекла в батче, как на схеме листа; idx — место на листе,
    по нему идёт печать стикеров «по листу». */
 const nos=typeof glassBatchNumbers==='function'?glassBatchNumbers(glassBatchFind(number)):new Map();
 plan.groups.forEach(g=>g.sheets.forEach(s=>s.pieces.forEach((p,i)=>m.set(p.piece,{sheet:s.no,pos:nos.get(p.piece)||i+1,idx:i+1,glass:g.glass}))));
 return m;
}

/* --------------------------- Правки руками --------------------------- */
function cutFind(plan,pieceId){
 for(const g of plan.groups)for(const s of g.sheets){
  const i=s.pieces.findIndex(p=>p.piece===pieceId);
  if(i>=0)return {group:g,sheet:s,piece:s.pieces[i],index:i};
 }
 return null;
}
/* Всё, чем управляет владелец прямо на экране: склад листов прогона и
   параметры реза. «Чтобы в моменте никуда не нужно лезть в Master Data»
   (владелец, 18 сентября 2026) — Master Data остаётся значением по умолчанию. */
function cutRunPick(plan,glass){
 if(!plan.sheetPick||typeof plan.sheetPick!=='object')plan.sheetPick={};
 return plan.sheetPick[glass]||(plan.sheetPick[glass]={});
}
/* Собранный раскрой: «что уже лежит — не трогаем, новое — можно» (владелец,
   18.11.2026). Строку размера или кусок S-, на котором нет ни одного листа,
   можно отметить и поправить без Reset — для Build the rest; остальное — Reset. */
function cutStockRowFree(plan,glass,key){
 const g=plan.groups.find(x=>x.glass===glass);
 return !g||!g.sheets.some(s=>cutSheetKey(s.size||g.sheet)===key);
}
/* Правка строки листов: сброшенный раскрой — черновик заново; собранный —
   только строка без листов (key), раскладка не меняется. */
function cutPlanAddable(number,glass,key){
 const p=cutPlanFor(number);
 if(!p||p.reset)return cutPlanEditable(number);
 if(cutEstIs(number)||key&&!cutStockRowFree(p,glass,key))return {error:'Reset the optimization to change settings.'};
 return {ok:true,plan:p,built:true};
}
function cutPlanAdded(number,open){
 if(!open.built)return cutPlanRedraft(number);
 open.plan.groups.forEach(g=>{g.pick=open.plan.sheetPick&&open.plan.sheetPick[g.glass]||null;});
 cutPlanRefresh(open.plan);cutSave(number);return {ok:true,plan:open.plan};
}
function cutSetStock(number,glass,key,field,value){
 const open=field==='first'?cutPlanEditable(number):cutPlanAddable(number,glass,key);if(open.error)return open;const plan=open.plan;
 let edge=null;
 /* Min dist — тоже у каждой строки размера, как на макете владельца. */
 const rowField=CUT_EDGES.includes(field)||field==='minDist'||field==='inset';
 if(rowField&&String(value==null?'':value).trim()!==''){
  edge=typeof cutIn==='function'?cutIn(value,null):+value;
  if(edge==null||!Number.isFinite(edge))return {error:'Enter a size like 3/4 or 1 1/2.'};
  if(field==='inset'&&(edge<0||edge>1))return {error:'Offset: 0 to 1″, for example 1/16.'};
 }
 const pick=cutRunPick(plan,glass);
 if(!Array.isArray(pick.sizes))pick.sizes=cutSheetOptions(glass).map(r=>({key:cutSheetKey(r),limit:0,off:false}));
 let row=pick.sizes.find(x=>x&&x.key===key);if(!row){row={key,limit:0,off:false};pick.sizes.push(row);}
 if(field==='limit'){const n=Math.floor(+value);row.limit=Number.isFinite(n)&&n>0?n:0;row.touched=true;}
 /* Отметил руками — лист со склада без свободных тоже идёт (on). */
 if(field==='off'){row.off=!!value;if(value)delete row.on;else row.on=true;}
 if(field==='first')pick.sizes=[row].concat(pick.sizes.filter(x=>x!==row));
 /* Пусто — снова значение из Master Data. */
 if(rowField){if(edge==null)delete row[field];else row[field]=edge;}
 return cutPlanAdded(number,open);
}
const CUT_RUN_FIELDS=['trimX','trimY','borderX','borderY','minDist','minOffcutW','minOffcutH','minOffcutFt2','rotate','follow'];
function cutSetParam(number,glass,field,value){
 if(!CUT_RUN_FIELDS.includes(field))return {error:'Unknown cutting parameter.'};
 const soft=/^minOffcut/.test(field),built=cutPlanFor(number);
 const open=soft&&built&&!built.reset?{ok:true,plan:built}:cutPlanEditable(number);if(open.error)return open;
 const plan=open.plan,pick=cutRunPick(plan,glass);
 if(field==='rotate'||field==='follow')pick[field]=!!value;
 else{const v=typeof cutIn==='function'?cutIn(value,null):+value;if(v==null||!Number.isFinite(v))return {error:'Enter a size like 3/4 or 1 1/2.'};pick[field]=v;}
 if(plan.reset)return cutPlanRedraft(number);
 /* Собранный раскрой: стёкла стоят, пересчитываются подсказки остатков. */
 plan.groups.forEach(g=>{g.pick=plan.sheetPick[g.glass]||null;g.params=cutRunParams(g.mm,g.sheet,g.pick);});
 cutPlanRefresh(plan);cutSave(number);return {ok:true,plan};
}
function cutResetParams(number,glass){
 const open=cutPlanEditable(number);if(open.error)return open;
 if(open.plan.sheetPick)delete open.plan.sheetPick[glass];
 return cutPlanRedraft(number);
}
/* Стекло в раскрой или нет, приоритет, поворот — тоже параметры прогона. */
function cutSetting(number,pieceId,field,value){return cutSettingMany(number,[pieceId],field,value);}
/* Одна правка на много стёкол — и одна пересборка черновика: приоритет
   заказчику или выделенным строкам (владелец, 4 октября 2026: «на каждое
   стекло фокусированный клик и нет массовой логики»). */
function cutSettingMany(number,pieceIds,field,value){
 const open=cutPlanEditable(number);if(open.error)return open;const plan=open.plan;
 if(!plan.settings||typeof plan.settings!=='object')plan.settings={};
 [...new Set(pieceIds||[])].forEach(pieceId=>{
  const own=plan.settings[pieceId]||(plan.settings[pieceId]={});
  if(field==='off')own.off=!!value;
  if(field==='priority')own.priority=cutPriority(value);
  if(field==='norot')own.norot=!!value;
  if(field==='across'){if(value)own.across=true;else delete own.across;}
 });
 return cutPlanRedraft(number);
}
/* Rotate all — узорные стёкла того же размера повернуть поперёк рисунка или обратно (владелец, 22.12.2026: «заказ как правило
   массовый, то и правка массовая, а не по одному стеклу»). Листы под замком не трогаются; дальше — Build. */
function cutSameSize(number,pieceId){
 const plan=cutPlanFor(number);if(!plan)return [];
 const all=cutPiecesOf(number,plan.settings||{}),src=all.find(p=>p.piece===pieceId);if(!src||src.lay==null)return [];
 return all.filter(p=>{if(p.off||p.glass!==src.glass||p.mm!==src.mm||p.w!==src.w||p.h!==src.h||p.lay!==src.lay||p.shape!==src.shape)return false;const at=cutFind(plan,p.piece);return !at||!at.sheet.locked;}).map(p=>p.piece);
}
function cutAcrossSet(number,ids){
 const plan=cutPlanFor(number);if(!plan||!(ids||[]).length)return {error:'Optimize first.'};
 if(!plan.settings||typeof plan.settings!=='object')plan.settings={};
 const on=!(plan.settings[ids[0]]||{}).across;
 ids.forEach(id=>{const own=plan.settings[id]||(plan.settings[id]={});if(on)own.across=true;else delete own.across;});
 return {ok:true};
}
/* Лежит ли узорное стекло поперёк того, что задано в заказе. */
function cutIsAcross(p,placed){return !!p&&p.lay!=null&&(placed?cutPieceTurn(placed)%2!==(p.across?1-p.lay:p.lay):!!p.across);}
/* Помещается ли деталь: внутри листа и не задевает соседей с их зазором. */
function cutRoom(group,sheet,box,params,ignore,src){
 const u=cutUsable(sheet.size||group.sheet,params);
 if(box.x<u.x0-1e-6||box.y<u.y0-1e-6||box.x+box.w>u.x1+1e-6||box.y+box.h>u.y1+1e-6)return 'Outside the sheet';
 const hit=cutTaken(sheet).find(p=>{
  if(p.piece===ignore)return false;
  const gap=cutGapBetween(src,{shape:p.shape,pad:p.pad},params);
  return box.x<p.x+p.w+gap-1e-6&&p.x<box.x+box.w+gap-1e-6&&box.y<p.y+p.h+gap-1e-6&&p.y<box.y+box.h+gap-1e-6;
 });
 return hit?'Overlaps '+hit.piece:'';
}
/* После каждой правки руками стёкла листа сдвигаются к нулю — влево, пока не
   упрутся в линию Trim Y или во внешнюю границу соседней заготовки.
   «Нужно, чтобы второе стекло подвигалось к ближнему краю или бордеру другого
   стекла — мы же говорим про оптимизацию» (владелец, 18 сентября 2026).
   Только влево и только в своём ряду по высоте: ряд остаётся рядом, и лист
   по-прежнему режется сквозными резами. Закреплённые стёкла стоят. */
function cutCompactSheet(group,sheet){
 if(!sheet||sheet.locked)return;
 const params=cutGroupParams(group,sheet.size),u=cutUsable(sheet.size||group.sheet,params);
 sheet.pieces.slice().sort((a,b)=>a.x-b.x||a.y-b.y).forEach(p=>{
  if(p.locked)return;
  let x=u.x0;
  cutTaken(sheet).forEach(q=>{
   if(q===p||q.piece===p.piece)return;
   const gap=cutGapBetween(p,q,params);
   if(q.y<p.y+p.h+gap-1e-6&&p.y<q.y+q.h+gap-1e-6&&q.x+q.w<=p.x+1e-6)x=Math.max(x,cutRound(q.x+q.w+gap));
  });
  if(x<p.x-1e-6)p.x=x;
 });
}
/* Ручная правка не должна уничтожать безопасный общий трим. Например,
   шесть деталей шириной 142 11/16″ на листе 144″ с минимальным Trim Y 1″
   требуют фактического трима 1 5/16″ для обоих рядов, без отдельной полоски.
   Сначала пробуем уплотнить, затем вылечить край; если резы всё ещё плохие,
   возвращаем координаты после правки, но до автоматического уплотнения. */
function cutManualSettle(group,sheet){
 if(!sheet||sheet.locked)return true;
 const before=sheet.pieces.map(p=>[p.x,p.y]),size=sheet.size||group.sheet,params=cutGroupParams(group,size);
 cutCompactSheet(group,sheet);
 if(cutSheetCutsFor(group,sheet).ok)return true;
 cutHealEdgeSlivers(sheet,size,params);
 if(cutSheetCutsFor(group,sheet).ok)return true;
 sheet.pieces.forEach((p,i)=>{p.x=before[i][0];p.y=before[i][1];});
 return cutSheetCutsFor(group,sheet).ok;
}
function cutPieceTake(number,pieceId){
 const plan=cutPlanFor(number),at=plan&&cutFind(plan,pieceId);if(!at)return {error:'Piece is not on a sheet.'};
 if(at.sheet.locked)return {error:'Sheet is locked.'};
 const original=at.sheet.pieces.map(p=>Object.assign({},p)),wasSafe=cutSheetCutsFor(at.group,at.sheet).ok;
 at.sheet.pieces.splice(at.index,1);
 if(!cutManualSettle(at.group,at.sheet)&&wasSafe){at.sheet.pieces=original;return {error:'Taking this glass would leave a sheet that cannot be cut safely.'};}
 cutPlanRefresh(plan);cutSave(number);return {ok:true};
}
function cutPiecePlace(number,pieceId,sheetNo,x,y,turn){
 const plan=cutPlanFor(number);if(!plan)return {error:'Optimize first.'};
 const pieces=cutPiecesOf(number,plan.settings||{}),src=pieces.find(p=>p.piece===pieceId);
 if(!src||src.off)return {error:'Piece is not in this cut.'};
 const group=plan.groups.find(g=>g.glass===src.glass&&g.mm===src.mm);if(!group)return {error:'No layout for this glass.'};
 const at=cutFind(plan,pieceId);
 const sheet=group.sheets.find(s=>s.no===+sheetNo)||(at&&at.sheet);if(!sheet)return {error:'No such sheet.'};
 const params=cutGroupParams(group,sheet.size);
 if(sheet.locked||at&&at.sheet.locked)return {error:'Sheet is locked.'};
 let quarter=typeof turn==='boolean'?(turn?1:0):Number.isFinite(+turn)?cutTurnValue(turn,false):at?cutPieceTurn(at.piece):cutFollows(src,params)?src.lay:0;
 if(!src.shape)quarter%=2;
 const rot=quarter%2===1,w=rot?src.h:src.w,h=rot?src.w:src.h;
 const box={x:cutRound(+x),y:cutRound(+y),w,h},bad=cutRoom(group,sheet,box,params,pieceId,src);
 if(bad)return {error:bad};
 const affected=[...new Set([sheet,at&&at.sheet].filter(Boolean))],backups=affected.map(s=>({s,pieces:s.pieces.map(p=>Object.assign({},p)),safe:cutSheetCutsFor(group,s).ok}));
 if(at)at.sheet.pieces.splice(at.index,1);
 sheet.pieces.push({piece:pieceId,shape:!!src.shape,pad:+src.pad||0,x:box.x,y:box.y,w,h,turn:quarter,rot,locked:at?!!at.piece.locked:false});
 const failed=affected.some(s=>!cutManualSettle(group,s)&&backups.find(b=>b.s===s).safe);
 if(failed){backups.forEach(b=>{b.s.pieces=b.pieces;});return {error:'This move would leave a sheet that cannot be cut safely.'};}
 cutPlanRefresh(plan);cutSave(number);return {ok:true};
}
/* Положить деталь на лист самому: первое свободное место сверху вниз.
   Так работает бросок на вкладку листа — координаты человеку не нужны. */
function cutPieceAuto(number,pieceId,sheetNo){
 const plan=cutPlanFor(number);if(!plan)return {error:'Optimize first.'};
 const pieces=cutPiecesOf(number,plan.settings||{}),src=pieces.find(p=>p.piece===pieceId);
 if(!src||src.off)return {error:'Piece is not in this cut.'};
 const group=plan.groups.find(g=>g.glass===src.glass&&g.mm===src.mm);if(!group)return {error:'No layout for this glass.'};
 const sheet=group.sheets.find(x=>x.no===+sheetNo);if(!sheet)return {error:'No such sheet.'};
 const params=cutGroupParams(group,sheet.size),u=cutUsable(sheet.size||group.sheet,params),xs=[u.x0].concat(cutTaken(sheet).map(p=>cutRound(p.x+p.w))),ys=[u.y0].concat(cutTaken(sheet).map(p=>cutRound(p.y+p.h)));
 /* При переносе сначала сохраняем ручной четверть-оборот. Автоматика может
    попробовать только соседнюю ориентацию 90°; сама 180° не выбирает. */
 const at=cutFind(plan,pieceId),base=at?(src.shape?cutPieceTurn(at.piece):cutPieceTurn(at.piece)%2):cutFollows(src,params)?src.lay:0;
 const alternate=base%2?base-1:base+1;
 const turns=[base].concat(params.rotate&&!src.norot&&src.w!==src.h&&!cutFollows(src,params)?[alternate]:[]);
 for(const y of [...new Set(ys)].sort((a,b)=>a-b))for(const x of [...new Set(xs)].sort((a,b)=>a-b))for(const quarter of turns){
  const rot=quarter%2===1,box={x,y,w:rot?src.h:src.w,h:rot?src.w:src.h};
  if(!cutRoom(group,sheet,box,params,pieceId,src))return cutPiecePlace(number,pieceId,sheetNo,x,y,quarter);
 }
 return {error:cutFollows(src,params)?'No room along the pattern on this sheet.':'No room on this sheet.'};
}
function cutPieceRotate(number,pieceId,step){
 const plan=cutPlanFor(number),at=plan&&cutFind(plan,pieceId);if(!at)return {error:'Piece is not on a sheet.'};
 if(at.sheet.locked)return {error:'Sheet is locked.'};
 const original=at.sheet.pieces.map(p=>Object.assign({},p)),wasSafe=cutSheetCutsFor(at.group,at.sheet).ok;
 const params=cutGroupParams(at.group,at.sheet.size),p=at.piece;
 const src=cutPiecesOf(number,plan.settings||{}).find(x=>x.piece===pieceId)||{};
 const shaped=!!(p.shape||src.shape),now=cutPieceTurn(p),jump=shaped&&+step===2?2:1;
 const quarter=shaped?(now+jump)%4:(now%2?0:1),rot=quarter%2===1;
 const box={x:p.x,y:p.y,w:rot?(src.h||p.h):(src.w||p.h),h:rot?(src.w||p.w):(src.h||p.w)};
 /* Стала шире — стёкла справа в её ряду отодвигаются, если на листе есть
    место; стала уже — после поворота они сами подъедут. */
 const grow=cutRound(box.w-p.w),moved=[];
 if(grow>0)at.sheet.pieces.filter(q=>q!==p&&q.x>=p.x+p.w-1e-6&&q.y<box.y+box.h-1e-6&&box.y<q.y+q.h-1e-6).forEach(q=>{moved.push([q,q.x]);q.x=cutRound(q.x+grow);});
 const back=()=>moved.forEach(([q,x])=>{q.x=x;});
 if(moved.some(([q])=>q.locked)){back();return {error:'A locked piece is in the way.'};}
 const blocked=moved.map(([q])=>cutRoom(at.group,at.sheet,q,params,q.piece,q)).find(Boolean);
 if(blocked){back();return {error:blocked==='Outside the sheet'?'No room to rotate on this sheet.':blocked};}
 const bad=cutRoom(at.group,at.sheet,box,params,pieceId,src);if(bad){back();return {error:bad};}
 /* В ряду не должно остаться полоски тоньше Min distance — её не сломать. */
 const row=at.sheet.pieces.filter(q=>q!==p&&Math.abs(q.y-box.y)<1e-6).map(q=>q.h).concat([box.h]),top=Math.max(...row);
 if(row.some(h=>!cutSliverOk(top-h,params))){back();return {error:'Leaves a strip thinner than Min dist.'};}
 p.w=box.w;p.h=box.h;p.turn=quarter;p.rot=rot;
 if(!cutManualSettle(at.group,at.sheet)&&wasSafe){at.sheet.pieces=original;return {error:'Rotation would leave a sheet that cannot be cut safely.'};}
 cutPlanRefresh(plan);cutSave(number);return {ok:true};
}
function cutPieceLock(number,pieceId){
 const plan=cutPlanFor(number),at=plan&&cutFind(plan,pieceId);if(!at)return {error:'Piece is not on a sheet.'};
 at.piece.locked=!at.piece.locked;cutPlanRefresh(plan);cutSave(number);return {ok:true};
}
function cutSheetLock(number,glass,sheetNo){
 const plan=cutPlanFor(number);if(!plan)return {error:'Optimize first.'};
 const g=plan.groups.find(x=>x.glass===glass);const s=g&&g.sheets.find(x=>x.no===+sheetNo);
 if(!s)return {error:'No such sheet.'};
 s.locked=!s.locked;cutPlanRefresh(plan);cutSave(number);return {ok:true};
}

/* ------------------------------ Хранение ------------------------------ */
function normalizeCutPlans(){
 if(!Array.isArray(DB.cutPlan))DB.cutPlan=[];
 /* Старт (задание «База», F5): раскрой каждого батча пересчитывается, и
    каждый спрашивал заказ и батч перебором всей базы — указатели одной
    отрисовки (readScope) и батчи по номеру. */
 readScope(normalizeCutPlansRun);
}
function normalizeCutPlansRun(){
 const seen=new Set(),byNo=new Map((DB.glassBatch||[]).map(b=>[b.number,b])),batches=byNo;
 DB.cutPlan=DB.cutPlan.filter(p=>p&&typeof p==='object'&&typeof p.batch==='string'&&Array.isArray(p.groups)&&!seen.has(p.batch)&&(seen.add(p.batch),true)&&(typeof glassBatchFind!=='function'||batches.has(p.batch)))
  .map(p=>{
   const plan=Object.assign({},p,{reset:!!p.reset,settings:p.settings&&typeof p.settings==='object'&&!Array.isArray(p.settings)?p.settings:{},
    groups:p.groups.filter(g=>g&&Array.isArray(g.sheets)&&g.sheet).map(g=>Object.assign({},g,{
     sheets:g.sheets.filter(s=>s&&Array.isArray(s.pieces)).map((s,i)=>{
      /* flip — перевёрнутые человеком резы; пустой список не храним. */
      const out=Object.assign({},s,{no:i+1,locked:!!s.locked,
       flip:(Array.isArray(s.flip)?s.flip:[]).filter(k=>typeof k==='string'),
       stock:(Array.isArray(s.stock)?s.stock:[]).filter(x=>x&&typeof x.id==='string'&&+x.w>0&&+x.h>0).map(x=>({id:x.id,x:+x.x||0,y:+x.y||0,w:+x.w,h:+x.h})),
       pieces:s.pieces.filter(x=>x&&typeof x.piece==='string'&&+x.w>0&&+x.h>0).map(x=>{
        const turn=x.shape?cutPieceTurn(x):cutPieceTurn(x)%2;
        return Object.assign({},x,{turn,rot:turn%2===1});
       })});
      if(!out.flip.length)delete out.flip;
      return out;}),
     unplaced:Array.isArray(g.unplaced)?g.unplaced:[]}))});
   /* Отложенных правок больше нет: пока раскрой собран, параметры закрыты. */
   delete plan.pending;
   /* Цифры раскроя пересчитываются, когда их нет (старый файл) или данные
      пришли не из своей базы (Import, сервер, правки данных); на F5 — нет:
      раскрой такой, каким его сделал офис (после обновления программы —
      пересчёт в простое, storageRecount). Часть заказов батча ушла в архив
      — тоже нет: их стёкол в работе нет, и пересчёт вычеркнул бы их из
      Waste by order и из числа стёкол (на годе цеха — 1 323 раскроя из
      3 210, аудит 29.10.2026). */
   if(typeof cutParamsFor==='function'&&!(cutPlanCounted(plan)&&(typeof normalizeOwn!=='undefined'&&normalizeOwn||cutPlanPartArchived(byNo.get(plan.batch)))))try{cutPlanRefresh(plan);}catch(e){}
   return plan;
  });
}
function cutPlanPartArchived(b){return !!b&&typeof archiveKnown==='function'&&b.parts.some(p=>!salesRecord(p.orderId)&&!!archiveKnown(p.orderId));}
/* Цифры раскроя на месте: итоги, по заказам, остатки и площади каждого листа. */
function cutPlanCounted(plan){
 return !!plan.stats&&Number.isFinite(plan.stats.total)&&Array.isArray(plan.orders)&&plan.groups.every(g=>g.sheets.every(s=>Array.isArray(s.offcuts)&&Number.isFinite(s.used)&&Number.isFinite(s.net)));
}
function validateCutPlanPayload(src){
 if(src.cutPlan==null)return;
 if(!Array.isArray(src.cutPlan))throw new Error('Cut plans must be an array.');
 const seen=new Set();
 src.cutPlan.forEach(p=>{
  if(!p||typeof p!=='object'||typeof p.batch!=='string'||!p.batch||!Array.isArray(p.groups))throw new Error('Invalid cut plan.');
  if(seen.has(p.batch))throw new Error('Duplicate cut plan for '+p.batch+'.');seen.add(p.batch);
  if(p.settings!=null&&(typeof p.settings!=='object'||Array.isArray(p.settings)))throw new Error('Invalid cut plan settings.');
 });
}
