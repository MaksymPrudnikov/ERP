/* =====================================================================
   sales/found-charges · found-charges-1.0
   Работы, найденные на чертеже (shape/found-works), в счёте и маршруте: только
   те, что человек добавил кнопкой в Fabrication.
   Владелец, 22–23.12.2026: «пусть система предлагает этот сервис… я нажму да, и
   оно добавит в сервисы»; полуотверстие делают и на CNC, и на сверлилке — «в
   зависимости от фигуры»; имя у работы одно — на чертеже, в списке и в счёте.
   Петля, клемма или нотч — в файле это одни и те же линии. Программа сверяет размер с вырезами библиотеки фурнитуры и предлагает
   вид; не совпало — нотч; решает человек (владелец, 23.12.2026). Цена — работы Hinge, Clamp, Patch.
   IN : форма с выбором def.foundWorks, полоса толщины, строка заказа
   OUT: salesFoundSuggest — вид или способ, который программа предлагает; salesFoundModels — модели с таким вырезом;
        salesFoundWorkId — работа прайса у найденного с выбранным способом;
        salesFoundChargeRows — строки счёта на одно стекло; salesFoundRowsOf — они же для списка найденного (рамка);
        salesFoundWorkOfKey — работа прайса по ключу строки (станция, отчёты);
        salesFoundRoute — [{station, text, work}] для маршрута;
        salesFoundLeft — найденное на строке, о чём человек ещё не решил;
        salesFoundHoles — неподтверждённые круги файла по диаметрам;
        salesFoundWarnings — вопрос Save о таком
   ===================================================================== */
function salesFoundModels(w){
  if(!shapeFoundHardware(w))return [];
  var big=function(a,b){return w.corner&&a<b?[b,a]:[a,b];},own=big(w.w,w.h);
  return (DB.hardwareModel||[]).filter(function(m){
    if(m.active===false||!m.cutout||!SHAPE_FOUND_HARDWARE[m.kind]||shapeHwCutAtCorner(m.cutout)!==!!w.corner)return false;
    var z=shapeHwCutSizes(m.cutout);if(!z||!z.d||!(z.u1>z.u0))return false;
    var s=big(z.u1-z.u0,z.d);return Math.abs(s[0]-own[0])<=1/32&&Math.abs(s[1]-own[1])<=1/32;
  });
}
function salesFoundSuggest(w,all){var m=salesFoundModels(w)[0];return m?m.kind:shapeFoundHow(w,all);}
function salesFoundWorkId(w,how){
  if(SHAPE_FOUND_HARDWARE[how])return how;
  if(w.kind==='cutout')return 'cutout';
  if(w.kind==='half'&&how==='drill'){var b=salesPricingHoleBand(w.dia);return b?b.key:'';}
  return how==='hand'?'notchHand':'notchCnc';
}
/* Полуотверстие — своей строкой: «Half hole Ø 7/8», с ценой отверстия или нотча. */
function salesFoundChargeRows(def,ctx){return salesFoundRowsOf(shapeFoundPicked(def),ctx);}
function salesFoundRowsOf(works,ctx){
  var by={},order=[];
  works.forEach(function(w){
    var work=salesFoundWorkId(w,w.how),hw=SHAPE_FOUND_HARDWARE[w.how],kind=hw?'hw-'+w.how:w.kind==='cutout'?'cutout':w.kind==='notch'?'notch-'+(w.how==='hand'?'hand':'cnc'):'half-'+(w.how==='drill'?String(work).replace('hole:',''):'cnc')+'@'+shapeDrawingDim(w.dia).replace(/\s+/g,'-');
    if(!by[kind]){by[kind]={work:work,n:0,label:hw?hw:w.kind==='cutout'?'Cutout':w.kind==='notch'?ssNotchLabel(w.how):w.name};order.push(kind);}by[kind].n+=w.n;
  });
  return order.map(function(k){var g=by[k];return salesChargeRow('FEATURE:'+k+':'+(g.work?salesRateBandKey(g.work,ctx):'unpriced'),g.label,g.n,'pc',g.work?salesCatalogRate(g.work,ctx):null,'Shape feature');});
}
function salesFoundWorkOfKey(k){
  var hw=/^hw-(\w+)$/.exec(String(k||''));if(hw)return hw[1];
  var m=/^half-(.+?)@/.exec(String(k||''));return m?(m[1]==='cnc'?'notchCnc':'hole:'+m[1]):'';
}
/* Одинаковые — одной записью с числом, как отверстия: «2 × HINGE 2 1/2 × 1 3/4». */
function salesFoundRoute(def){
  var by={},out=[];
  shapeFoundPicked(def).forEach(function(w){
    var work=salesFoundWorkId(w,w.how),k=w.how+'|'+w.name;if(by[k]){by[k].count++;return;}
    out.push(by[k]={count:1,station:w.kind==='half'&&w.how==='drill'?salesRouteHoleStation(w.dia):salesFeatureStation(work),text:(w.kind==='cutout'?'INTERNAL ':'')+w.name.toUpperCase(),work:work});
  });
  return out.map(function(x){return {station:x.station,text:(x.count>1?x.count+' × ':'')+x.text,work:x.work};});
}
/* Круги файла клиента, которые человек ещё не подтвердил (item.ask), — по диаметрам. */
function salesFoundHoles(def){
  var by={},out=[];
  (def&&def.manufacturingItems||[]).forEach(function(o){
    if(!o.ask)return;var d=fabParseDimStrict(o.diameter),k='hole:'+o.diameter;
    if(!by[k])out.push(by[k]={kind:'hole',key:k,dia:d.ok?d.v:0,size:'Ø '+(d.ok?shapeDrawingDim(d.v):o.diameter),name:'Hole Ø '+(d.ok?shapeDrawingDim(d.v):o.diameter),n:0});by[k].n+=shapeHoleCount(o);
  });
  return out.sort(function(a,b){return a.dia-b.dia;});
}
/* Формы строки — общая и свои у стёкол; у каждой своё найденное. */
function salesFoundLeft(line,order){
  var out=[];
  salesLineShapeParts(line,salesShapeByRef(line&&line.shapeRef),order).forEach(function(p){
    var pick=p.shape&&p.shape.foundWorks||{},all=p.shape?shapeFoundWorks(p.shape):[];all.forEach(function(w){if(!shapeFoundPick(pick,w)&&!shapeFoundByMark(w))out.push(Object.assign({glass:p.label},w,{name:shapeFoundName(w,salesFoundSuggest(w,all))}));});
    salesFoundHoles(p.shape).forEach(function(h){out.push(Object.assign({glass:p.label},h));});
  });
  return out;
}
function salesFoundWarnings(order){
  var out=[];
  (order&&order.lines||[]).forEach(function(line,i){
    /* Строку в батче не открыть: спрашивать о ней при каждом Save нечего (аудит 23.12.2026, №6). */
    if(!line.shapeRef||salesLineLocked(line))return;
    var left=salesFoundLeft(line,order);if(left.length)out.push('Line '+(i+1)+(line.mark?' · '+line.mark:'')+': '+left.map(function(w){return w.name+(w.n>1?' × '+w.n:'')+(w.glass?' ('+w.glass+')':'');}).join(', '));
  });
  return out;
}
