/* =====================================================================
   erp/views/shape-geometry-ui · правка размеров фигуры в окне Shape
   Поля размеров и параметров, сторона C, стороны и колена Smart Shape, углы и рёбра нотча. Каждая правка идёт
   через shapeGeometryEdit: метки Fabrication держат свой отступ от кромок. Нет одной из функций списка — ошибка
   при загрузке, а не тихий пропуск (аудит 15.12.2026).
   Вынесено из view/sales/shape-ui 15.12.2026 без смены поведения.
   IN : фигура в редакторе (sDraft, shapeDraftLine, refreshShapeEditor — view/sales/shape-ui); shapeGeometryEdit
        (shape-mark-position-ui); пересчёт Parallelogram, Triangle, Polygon (shape-presets-ui); ssSyncExtra
        (modules/shape/model); shapePruneExtraEdgeOps, shapeForgetDeadRadii (shape-features-ui)
   OUT: setShapeField, setShapeParam, setShapeC, setShapeElbows, setShapeSimple, setShapeElbow, setShapeCorner,
        setShapeCornerOffset, setShapeExtra, setShapeExtraOut — действия полей окна Shape
   ===================================================================== */

function setShapeField(k,v){
  sDraft[k]=v;
  if(sDraft.type==='circle'&&(k==='w'||k==='h')){
    sDraft.w=v;
    sDraft.h=v;
  }
  if(sDraft.type==='parallelogram')shapeParaApplyResolved();
  if(sDraft.type==='triangle')shapeTriApplyResolved();
  refreshShapeEditor();
}
function setShapeParam(k,v){
  sDraft.params[k]=v;
  if(sDraft.type==='parallelogram')shapeParaApplyResolved();
  if(sDraft.type==='triangle')shapeTriApplyResolved();
  if(sDraft.type==='polygon')shapePolyApplyResolved();
  if(sDraft.type==='raked'&&k==='rakeSide')render();
  else refreshShapeEditor();
}
function setShapeC(v){
  var S=shapeDraftLine();
  S.shape.smart.C.len=v;
  sDraft.smart=S.shape.smart;
  refreshShapeEditor();
}
function setShapeElbows(v){sDraft.smart.elbowsOn=!!v;render();}
function setShapeSimple(edge,k,v){sDraft.smart[edge][k]=v||null;refreshShapeEditor();}
function setShapeElbow(edge,k,v){sDraft.smart[edge].elbow[k]=v||null;refreshShapeEditor();}
/* Чистка идёт ДО render(): панель ошибок рисуется раньше блока Smart-полей, и
   уборка только в нём оставляла бы красный «missing edge» висеть ещё один кадр. */
/* Кромки вырезов сменили буквы — размеры, обработка, припуск, бордер и лайты идут за своей кромкой (угол, направление, ступень). */
function shapeMoveEdgeLetters(model,was,now){
  var key=function(e){return e.corner+'|'+e.axis+'|'+e.step;},to={},old={},moved=false;
  now.forEach(function(e){to[key(e)]=e.id;});was.forEach(function(e){old[e.id]=to[key(e)]||'';if(old[e.id]!==e.id)moved=true;});
  if(!moved)return;
  var keyed=function(o){if(!o||typeof o!=='object')return o;var out={};Object.keys(o).forEach(function(id){if(!(id in old))out[id]=o[id];else if(old[id])out[old[id]]=o[id];});return out;};
  model.extraEdges=keyed(model.extraEdges);
  ['edgeOps','edgeAllowances','safetyBorderEdges'].forEach(function(k){if(sDraft[k])sDraft[k]=keyed(sDraft[k]);});
  Object.keys(sDraft.lites||{}).forEach(function(l){var spec=sDraft.lites[l];['inset','edgeOps','edgeAllowances'].forEach(function(k){if(spec&&spec[k])spec[k]=keyed(spec[k]);});});
  if(sDraft.edgeClean)sDraft.edgeClean=sDraft.edgeClean.map(function(id){return id in old?old[id]:id;}).filter(Boolean);
}
function setShapeCorner(c,v){
  var S=shapeDraftLine(),was=ssEdgeMap(S).all;
  S.shape.smart.corners[c]=v;
  /* Буквы раздаются по порядку углов: вырез слева вверху забирал E, F у выреза справа внизу вместе с размерами и CNC (аудит 28.12.2026, №13). */
  shapeMoveEdgeLetters(S.shape.smart,was,ssEdgeMap(S).all);
  ssSyncExtra(S);
  sDraft.smart=S.shape.smart;
  shapePruneExtraEdgeOps(sDraft.smart);
  shapeForgetDeadRadii();
  render();
}
function setShapeCornerOffset(c,k,v){sDraft.smart.cornerOffsets[c][k]=v||(k.indexOf('Dir')>=0?null:'');refreshShapeEditor();}
function setShapeExtra(id,v){
  if(!sDraft.smart.extraEdges[id])sDraft.smart.extraEdges[id]={len:'',out:'0',dir:null};
  sDraft.smart.extraEdges[id].len=v;
  refreshShapeEditor();
}
/* Скос ребра нотча: out — величина ухода, dir — направление. */
function setShapeExtraOut(id,k,v){
  if(!sDraft.smart.extraEdges[id])sDraft.smart.extraEdges[id]={len:'',out:'0',dir:null};
  sDraft.smart.extraEdges[id][k]=(k==='dir')?(v||null):v;
  refreshShapeEditor();
}
/* Правка геометрии всегда идёт через одну дверь: перед ней снимаются привязки
   меток, после — восстанавливаются. Список закрытый и явный, чтобы случайная
   функция не начала двигать метки за спиной у оператора. Обёртка не зовёт
   render(): расстояния в карточках как раз не меняются, а полный ререндер сбил
   бы фокус в поле, где сейчас печатают размер.
   Функции из списка нет (переименовали, перенесли в файл ниже) — ошибка при загрузке: тихий пропуск выключал сдвиг
   меток за размером, и ни один экран этого не показывал (аудит 15.12.2026). */
function shapeGeometryWrap(name){
  var original=typeof window!=='undefined'?window[name]:null;
  if(typeof original!=='function')throw new Error('Shape geometry edit: '+name+' is not defined');
  window[name]=function(){
    var args=arguments;
    return shapeGeometryEdit(function(){return original.apply(null,args);});
  };
  /* Обёртка носит имя своей функции: по нему её находит действие экрана (core/actions, onAct). */
  Object.defineProperty(window[name],'name',{value:name});
}
['setShapeField','setShapeParam','setShapeC','setShapeElbows','setShapeSimple','setShapeElbow',
 'setShapeCorner','setShapeCornerOffset','setShapeExtra','setShapeExtraOut'].forEach(shapeGeometryWrap);
