/* =====================================================================
   sales/step-unit · step-unit-1.0
   Ступенчатый юнит (step / offset): лайты одного юнита разного размера —
   отступ лайта по кромкам (Inset per edge) или своя форма лайта.
   Владелец, 20.10.2026: деньги — по площади юнита, как раньше; Step Unit —
   строка прайса с ценой 0 («в будущем цена возможна — заложим загодя»); вид
   шва — из офиса, не выбран — Flat seal, поле появляется только при
   ступеньке; на чертеже юнита меньший лайт пунктиром и ступенька, у каждого
   стекла свой лист, в шапке видно, какой лайт больше. Отличие step-юнита в
   цеху — только доп. силикон по ступеньке (PDF «TYPE SEAL»).
   IN : форма строки, makeup, лайты формы (inset / mirror), свои формы лайтов
   OUT: salesShapeStepInfo / salesLineStepInfo · подписи · данные чертежа
   ===================================================================== */
var SALES_STEP_SEALS={flat:'Flat seal',edge:'Edge to edge seal',buttered:'Flat seal + buttered fill'};
function salesStepSealKey(shape){var k=shape&&shape.stepSeal;return Object.prototype.hasOwnProperty.call(SALES_STEP_SEALS,k)?k:'flat';}
function salesStepSealLabel(shape){return SALES_STEP_SEALS[salesStepSealKey(shape)];}
/* Готовый контур формы с id ребра у каждого отрезка — тот же, от которого
   отступ лайта считает рез (service-sets). */
function salesStepBaseContour(shape){
  if(!shape)return null;
  if(shapeIsDxfSource(shape)){
    var src=shapeNormalizeSource(shape.source),pts=(src.preview.points||[]).map(function(p){return p.slice();}),ids=ShapeModule.dxfPointEdgeIds(shape);
    return pts.length>=3&&ids.length===pts.length?{points:pts,ids:ids}:null;
  }
  var r=ShapeModule.compute(shape);
  if(!r||!r.valid||!r.cutting||!r.cutting.finishedPoints)return null;
  var edges=(r.geometry&&r.geometry.edges)||[],fin=r.cutting.finishedPoints;
  return edges.length===fin.length?{points:fin.map(function(p){return p.slice();}),ids:edges.map(function(e){return e.id;})}:null;
}
function salesStepMetrics(pts){
  var b=fabEdgeBounds(pts);
  return {w:b.maxX-b.minX,h:b.maxY-b.minY,area:Math.abs(fabSignedArea(pts)),perimeter:fabPolylineLength(pts,true)};
}
/* Зеркальное стекло: на столе и на стикере оно перевёрнуто, а чертёж об этом молчал (аудит 28.12.2026, №5). Симметричное — прямоугольник без
   отверстий и меток, левая и правая стороны обработаны одинаково — в зеркале то же самое. */
function salesStepMirrored(shape,own,index){
  if(!shapeLiteMirrored(shape,index)&&!(own&&shapeLiteMirrored(own,index)))return false;
  var s=own||shape,side=function(v){return JSON.stringify(v||null,function(k,x){return k==='id'?undefined:x;});},same=function(o){o=o||{};return side(o.A)===side(o.C);},spec=shapeLiteSpec(s,index);
  return !(s.type==='rectangle'&&!shapeIsDxfSource(s)&&!(s.features||[]).length&&!(s.manufacturingItems||[]).length&&!(s.muntin&&s.muntin.enabled)&&[s.edgeOps,s.edgeAllowances,s.safetyBorderEdges,spec.edgeOps,spec.edgeAllowances,spec.inset].every(same));
}
/* Лайт юнита: своя форма или общая с отступом. Зеркало размера не меняет и ступеньки не даёт — оно отдельно (mirror). */
function salesStepLite(shape,line,index,base){
  var own=typeof salesLineLiteShape==='function'?salesLineLiteShape(line,index):null,pts=base.points,insets={},per=null;
  if(own){var ob=salesStepBaseContour(own);if(!ob)return null;pts=ob.points;}
  else{
    per=base.ids.map(function(id){return shapeLiteInsetFor(shape,index,id);});
    if(per.some(function(v){return v>0;})){var inner=shapeInsetVariable(base.points,per);if(!inner.valid)return null;pts=inner.points;}
    base.ids.forEach(function(id,k){if(per[k]>0)insets[id]=Math.max(insets[id]||0,per[k]);});
  }
  return Object.assign({index:index,own:!!own,mirror:salesStepMirrored(shape,own,index),points:pts,insets:insets,perPoint:per},salesStepMetrics(pts));
}
function salesStepSameLite(a,b){
  if(a.own||b.own)return Math.abs(a.w-b.w)<1/64&&Math.abs(a.h-b.h)<1/64&&Math.abs(a.area-b.area)<1e-3;
  return a.points.length===b.points.length&&a.points.every(function(p,k){return Math.abs(p[0]-b.points[k][0])<1e-6&&Math.abs(p[1]-b.points[k][1])<1e-6;});
}
/* Ступенька = у СУЩЕСТВУЮЩИХ лайтов makeup строки разные контуры (между
   собой, не с формой): настройка Lite 3, оставшаяся после Triple → Double, и
   одинаковый отступ у всех лайтов ступеньки не дают. Только Double / Triple. */
function salesShapeStepInfo(shape,line,order){
  order=salesOrderArg(order);
  var m=line&&order&&typeof salesMakeupById==='function'?salesMakeupById(order,line.makeupId):null;
  if(!shape||!m||(m.unitType!=='double'&&m.unitType!=='triple'))return null;
  var base=salesStepBaseContour(shape);if(!base)return null;
  var lites=(m.panes||[]).map(function(p,i){return salesStepLite(shape,line,i,base);});
  if(lites.length<2||lites.some(function(l){return !l;}))return null;
  var shapeLite=Object.assign({own:false,points:base.points},salesStepMetrics(base.points));
  lites.forEach(function(l){l.asShape=l.own?salesStepSameLite(l,Object.assign({},shapeLite,{own:true})):!Object.keys(l.insets).length;});
  var big=lites.reduce(function(a,b){return b.area>a.area+1e-6?b:a;});
  var info={step:lites.some(function(l){return !salesStepSameLite(l,lites[0]);}),lites:lites,big:big.index,seal:salesStepSealKey(shape),ids:base.ids,edges:[],stepLength:0};
  if(!info.step)return info;
  /* Ступенька на ребре — разница отступов лайтов на нём. У своей формы лайта
     рёбра с общей формой не сопоставить: тогда длина ступеньки — периметр
     большего лайта. */
  if(!lites.some(function(l){return l.own;})){
    var seen={};
    base.ids.forEach(function(id){
      if(seen[id])return;seen[id]=true;
      var vals=lites.map(function(l){return l.insets[id]||0;}),st=Math.max.apply(null,vals)-Math.min.apply(null,vals);
      if(!(st>1e-6))return;
      var len=0;base.ids.forEach(function(x,k){if(x!==id)return;var a=big.points[k],b=big.points[(k+1)%big.points.length];len+=Math.hypot(b[0]-a[0],b[1]-a[1]);});
      info.edges.push({id:id,step:st,length:len});
    });
  }
  info.stepLength=info.edges.length?info.edges.reduce(function(s,e){return s+e.length;},0):big.perimeter;
  return info;
}
function salesLineStepInfo(line,order){return salesShapeStepInfo(line&&salesLineGeometryShape(line),line,order);}
/* Лайты строки со своим листом: у ступенчатого юнита — каждое стекло
   (владелец, 20.10.2026: «для производства каждому стеклу нужен
   персональный чертёж» — «только для такого сложного варианта»); у юнита
   одного размера — стекло со своей формой (22.12.2026: Sandblast задан
   одному стеклу, на общем листе его не видно) и зеркальное стекло (владелец,
   28.12.2026: «показывать так, как оно будет резать мирроред»). Обычный юнит
   печатается одним листом строки. */
function salesStepSheetLites(info){
  return info?info.lites.filter(function(l){return info.step||l.own||l.mirror;}).map(function(l){return l.index;}):[];
}
function salesLineStepSheets(line,order){return salesStepSheetLites(salesLineStepInfo(line,order));}
/* Количество строки Step Unit — по единице строки прайса, чтобы владелец мог
   сменить её в Master Data без кода: pc — юнит, in — ступенька, ft² — площадь. */
function salesStepUnitQty(info,line,order,unit){
  if(unit==='ft²'){var a=salesLineAreas(line,order);return a.valid?a.billable:0;}
  if(unit==='in')return info.stepLength;
  return 1;
}
/* Подпись лайта в шапке листа: размер и ступенька по рёбрам (план правок
   15.12, A3: строка короче). «smaller / larger» нет — меньший лайт и так
   видно по цифрам. Ступенька одна на всех рёбрах — «step n all sides»;
   разная — рёбра с одним числом вместе: «step A,C 1 1/16 · B 1/2». */
function salesStepLiteText(info,index,names){
  var l=info&&info.step&&info.lites[index];if(!l)return '';
  var parts=[dimIn16(l.w)+' × '+dimIn16(l.h)];
  if(!l.own&&info.edges.length){
    var groups=[],by={};
    info.edges.forEach(function(e){
      var min=Math.min.apply(null,info.lites.map(function(x){return x.insets[e.id]||0;})),v=(l.insets[e.id]||0)-min;if(!(v>1e-6))return;
      var t=shapeDrawingDim(v);if(!by[t]){by[t]={v:t,names:[]};groups.push(by[t]);}by[t].names.push((names&&names[e.id])||e.id);
    });
    var all=salesStepUniqueIds(info.ids).length;
    if(groups.length===1&&all>1&&groups[0].names.length===all)parts.push('step '+groups[0].v+' all sides');
    else if(groups.length)parts.push('step '+groups.map(function(g){return g.names.join(',')+' '+g.v;}).join(' · '));
  }
  return parts.join(' · ');
}
function salesStepUniqueIds(ids){var seen={};return (ids||[]).filter(function(id){if(seen[id])return false;seen[id]=true;return true;});}
/* Данные пунктира для чертежа юнита (modules/shape ничего не знает про
   заказы — получает готовые отступы по точкам контура). */
function salesStepDrawingData(info,names){
  if(!info||!info.step)return null;
  /* Одна ступенька на всех рёбрах — на чертеже одна подпись «STEP n» / «ALL SIDES» в две строки (A3). */
  var all=salesStepUniqueIds(info.ids).length,allSides=all>1&&info.edges.length===all&&info.edges.every(function(e){return Math.abs(e.step-info.edges[0].step)<1e-6;});
  return {seal:SALES_STEP_SEALS[info.seal],allSides:allSides,lites:info.lites.filter(function(l){return !l.own&&!l.asShape;}).map(function(l){return {index:l.index,label:'Lite '+(l.index+1),perPoint:l.perPoint,points:l.points};}),
    edges:info.edges.map(function(e){return {id:e.id,name:(names&&names[e.id])||e.id,step:e.step,min:Math.min.apply(null,info.lites.map(function(x){return x.insets[e.id]||0;}))};})};
}
