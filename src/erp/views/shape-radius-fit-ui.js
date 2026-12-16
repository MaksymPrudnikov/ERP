/* =====================================================================
   erp/views/shape-radius-fit-ui · радиус, который ломает фигуру, не принимается
   Владелец 16.12.2026 (план правок 15.12, A2): «радиус который ломает фигуру нам не нужен, просто не давать его».
   Радиус угла проверяется до того, как встанет в фигуру: с ним фигура не строится, а без него строится — значение не
   принимается, остаётся прежнее, а при вводе (Enter, уход из поля, число на чертеже, смена вершины) — окно с самым
   большим радиусом, который в этот угол встаёт. Фигура, сломанная чем-то другим, ввод не держит: виноват не радиус.
   IN : sDraft (фигура в редакторе), ShapeModule.compute, normalizeShapeDef, fabParseDimStrict, shapeDrawingDim
   OUT: shapeRadiusBreaks, shapeRadiusMaxFit, shapeRadiusRefuse — проверка; setShapeRadius, setShapeRadiusLive — поле Radius
   ===================================================================== */
/* Фигура с радиусом v у вершины vertexId вместо f; null — без радиуса f. */
function shapeRadiusTrial(f,vertexId,v){
  var d=JSON.parse(JSON.stringify(sDraft));
  d.features=(d.features||[]).filter(function(x){return !(x&&x.id===f.id);});
  if(v!=null)d.features.push(Object.assign({},f,{vertexId:vertexId,radius:String(v)}));
  try{return ShapeModule.compute(normalizeShapeDef(d)).valid;}catch(e){return false;}
}
function shapeRadiusBreaks(f,vertexId,v){
  var r=fabParseDimStrict(String(v));if(!r.ok||!(r.v>0)||!f||!vertexId)return false;
  return !shapeRadiusTrial(f,vertexId,v)&&shapeRadiusTrial(f,vertexId,null);
}
/* Самый большой радиус, который встаёт в угол, с точностью 1/16″; 0 — угол радиуса не принимает. */
function shapeRadiusMaxFit(f,vertexId){
  var lo=0,hi=4096;
  while(hi-lo>1){var mid=(lo+hi)>>1;if(shapeRadiusTrial(f,vertexId,mid/16))lo=mid;else hi=mid;}
  return lo/16;
}
function shapeRadiusRefuse(f,vertexId,v){
  if(!shapeRadiusBreaks(f,vertexId,v))return false;
  var m=shapeRadiusMaxFit(f,vertexId);
  alert(m>0?'R '+String(v).trim()+' does not fit corner '+vertexId+'. The largest radius that fits is R '+shapeDrawingDim(m)+'.':'Corner '+vertexId+' cannot take a radius.');
  return true;
}
/* Поле Radius: пока набирают — встаёт только радиус, который не ломает фигуру; Enter или уход из поля с таким, который
   ломает, — окно, и в поле возвращается прежнее число. */
function setShapeRadiusLive(i,v){var f=sDraft.features[i];if(!f||shapeRadiusBreaks(f,f.vertexId,v))return;f.radius=v;refreshShapeEditor();}
function setShapeRadius(i,v){var f=sDraft.features[i];if(!f)return;if(!shapeRadiusRefuse(f,f.vertexId,v))f.radius=v;render();}
