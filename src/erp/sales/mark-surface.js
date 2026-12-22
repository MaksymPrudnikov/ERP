/* =====================================================================
   sales/mark-surface · surface-1.0
   Sandblast и Mirror backer по поверхности стекла: #1–#6 говорит, какое стекло
   юнита делают и с какой стороны; Mirror sealant — по стеклу: он идёт по
   кромке, стороны у него нет.
   Владелец, 22.12.2026: «у сандбласта должно быть отображение серфейса — для
   сингл, юнита или любой другой истории»; «управление оставить в
   мануфактуринге»; вариант B: ставится в Fabrication, вместо Front / Back —
   поверхность, Makeup не меняется. До этого Sandblast общей формы шёл на все
   стёкла юнита и на обе плиты ламината, а в счёте стоял один раз. Зеркальные
   работы — «исправь так же» (22.12.2026).
   IN : форма (features), Makeup строки, свои формы лайтов
   OUT: salesShapeSurfaces — поверхности стёкол, живущих на форме;
        salesMarkFeatures — метки формы с их поверхностью;
        salesGlassMarks — форма с метками только этого стекла;
        salesApplyMarkSurfaces — поверхность в черновик редактора и листа;
        salesShapeGlasses, salesShapeBacks — стёкла формы: выбор у Mirror sealant и Mirror backer;
        salesSurfaceMarks — работы на поверхностях строки: схема стёкол на листе
   ===================================================================== */
/* Метки, которые делают на одном стекле; штамп ставит печь каждому. */
function salesMarkOneGlass(f){return !!f&&shapeIsPointMark(f)&&f.type!=='stamp';}
/* liteIndex — своя форма этого стекла; без него — общая форма: стёкла, у которых своей нет. */
function salesShapeSurfaces(line,liteIndex,order){
  return salesLineLites(line,order).filter(function(l){return liteIndex!=null?l.index===+liteIndex:!salesLineLiteShape(line,l.index);})
    .flatMap(function(l){return salesPaneSurfaces(l.index).map(function(n){return {n:n,lite:l.index};});});
}
/* Стёкла той же формы; у ламината — крайние плиты: n — их наружная поверхность. */
function salesShapeGlasses(line,liteIndex,order){
  var m=salesMakeupById(salesOrderArg(order),line&&line.makeupId),seen=[];
  return salesShapeSurfaces(line,liteIndex,order).filter(function(x){return seen.indexOf(x.lite)<0&&seen.push(x.lite);}).flatMap(function(x){
    var pane=m&&(m.panes||[])[x.lite],s=salesPaneSurfaces(x.lite),name='Lite '+(x.lite+1);if(!pane||pane.category!=='laminated')return [{n:s[0],also:s[1],label:name}];
    var sides=salesLamSides(pane);return [{n:s[0],label:name+salesLamLetter(pane,sides[0])},{n:s[1],label:name+salesLamLetter(pane,sides[sides.length-1])}];
  });
}
/* Стёкла формы для Mirror backer: n — задняя сторона стекла, она у подложки одна (владелец, 22.12.2026). */
function salesShapeBacks(line,liteIndex,order){
  return salesShapeSurfaces(line,liteIndex,order).filter(function(x){return x.n%2===0;}).map(function(x){return {n:x.n,label:'Lite '+(x.lite+1)};});
}
/* Поверхность не выбрана (старая запись) или такого стекла больше нет (Triple → Double): Front — первая, Back — последняя;
   у зеркальных работ — первое стекло. */
function salesMarkFeatures(features,list){
  return (Array.isArray(features)?features:[]).map(function(f){
    if(!salesMarkOneGlass(f)||!list.length)return f;
    var n=shapeMarkSurface(f);if(list.some(function(x){return x.n===n;}))return f;
    return Object.assign({},f,{surface:(f.side==='back'&&f.type==='sandblast'?list[list.length-1]:list[0]).n});
  });
}
/* Поверхности одного стекла; у плиты ламината — только наружная: средние закрыты плёнкой. */
function salesGlassSurfaces(pane,index,side){
  var s=salesPaneSurfaces(index);if(!side)return s;
  var sides=salesLamSides(pane),k=sides.indexOf(side);return (k===0?[s[0]]:[]).concat(k===sides.length-1?[s[1]]:[]);
}
function salesGlassMarks(shape,list,mine){
  if(!shape||!(shape.features||[]).some(salesMarkOneGlass))return shape;
  return Object.assign({},shape,{features:salesMarkFeatures(shape.features,list).filter(function(f){return !salesMarkOneGlass(f)||mine.indexOf(shapeMarkSurface(f))>=0;})});
}
function salesApplyMarkSurfaces(line,shape,liteIndex,order){
  if(line&&shape&&(shape.features||[]).some(salesMarkOneGlass))shape.features=salesMarkFeatures(shape.features,salesShapeSurfaces(line,liteIndex,order));
}
/* shared — общая форма строки (в редакторе — черновик). Работа на поверхности — один раз: [{n, type}] по порядку. */
function salesSurfaceMarks(line,shared,order){
  if(!line)return [];
  var out=[],lites=salesLineLites(line,order);
  function take(shape,index){
    salesMarkFeatures(shape&&shape.features,salesShapeSurfaces(line,index,order)).filter(salesMarkOneGlass).forEach(function(f){
      var n=shapeMarkSurface(f),seen=out.some(function(x){return x.n===n&&x.type===f.type;});
      if(n&&!seen)out.push({n:n,type:f.type,edges:f.type==='mirrorsealant'?shapeSealantSides(f,shapeResultEdges(ShapeModule.compute(shape))).text:''});
    });
  }
  if(lites.some(function(l){return !salesLineLiteShape(line,l.index);}))take(shared,null);
  lites.forEach(function(l){var own=salesLineLiteShape(line,l.index);if(own)take(own,l.index);});
  return out.sort(function(a,b){return a.n-b.n;});
}
/* Подпись стекла в схеме: «SAND #2», «BACKER + SEALANT»; сторону подложки показывает штриховка. */
function salesSurfaceMarkText(marks){
  return [['sandblast','SAND'],['mirrorbacker','BACKER'],['mirrorsealant','SEALANT']].map(function(k){
    var n=marks.filter(function(x){return x.type===k[0];}).map(function(x){return '#'+x.n;});return n.length?k[1]+(k[0]==='sandblast'?' '+n.join(', '):''):'';
  }).filter(Boolean).join(' + ');
}
