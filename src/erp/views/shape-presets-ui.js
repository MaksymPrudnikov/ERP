/* =====================================================================
   erp/views/shape-presets-ui · поля форм Parallelogram, Triangle, Polygon, Raked, Custom
   Левая колонка окна Shape для форм с разными способами замера: выбор замера (Measure), поля, маленькая схема и строка
   посчитанных чисел. Один ввод пересчитывает остальные числа фигуры — они лежат в sDraft (w, h, params). Custom — точки
   X, Y. Остальные формы (Corner Offset, Oval, выемки) — простые поля из списка параметров.
   Вынесено из view/sales/shape-ui 15.12.2026 без смены поведения.
   IN : фигура в редакторе (sDraft, shapeDraftGeometry, setShapeField, setShapeParam — view/sales/shape-ui);
        расчёт форм (modules/shape/presets)
   OUT: shapeGenericControls — поля формы; shapeParaMasterSizeFields, shapeTriMasterSizeFields, shapePolyMasterSizeFields,
        shapeCustomMasterSizeFields — габарит (shape-edge-matrix-ui); shapeParaApplyResolved, shapeTriApplyResolved,
        shapePolyApplyResolved, shapeCustomApplyResolved — пересчёт после ввода; shapeParaRefresh, shapeTriRefresh,
        shapePolyRefresh — обновить числа и схему без полной перерисовки (refreshShapeEditor)
   ===================================================================== */

/* ---------- Общее для замеров ----------
   Parallelogram, Triangle и Polygon стоят на одной раскладке: схема, поля ввода, строка расчёта. Одна и та же сетка —
   оператор не переучивается, переходя с фигуры на фигуру. */
function shapeMeasureInput(id,label,key,value,kind){
  return `<label>${label}<input id='${id}' data-vfield='${kind}' value='${esc(value)}' ${onAct('input',setShapeParam,String(key),EL_VALUE)}></label>`;
}
function shapeMeasureOptions(list,current){
  return list.map(function(x){return `<option value='${x.id}' ${current===x.id?'selected':''}>${x.label}</option>`;}).join('');
}
/* Строка посчитанных чисел: [подпись, id числа, текст]. */
function shapeMeasureReadout(items){
  var cells=items.map(function(x){return `<span><small>${x[0]}</small><b id='${x[1]}'>${esc(x[2])}</b></span>`;}).join('');
  return `<div class='shape-para-readout'>${cells}</div>`;
}
/* Габарит, который можно ввести; derived — посчитан из замера, только для чтения. */
function shapeMeasureSizeField(id,key,label,derived,value){
  return `<div><label>${label}${derived?' · calculated':''}</label><input id='${id}' data-vfield='len' class='${derived?'ro':''}'`
    +` ${derived?'readonly':''} value='${esc(value)}' ${onAct('input',setShapeField,key,EL_VALUE)}></div>`;
}
/* Габарит, который вводить нечем: он всегда из сторон или точек. */
function shapeMeasureFixedField(id,label,value){
  return `<div><label>${label}</label><input id='${id}' data-vfield='len' class='ro' readonly value='${esc(value)}'></div>`;
}
/* Поле, в котором сейчас печатают, не трогаем. */
function shapeMeasureSetValue(id,value){
  var el=document.getElementById(id);
  if(el&&el!==document.activeElement)el.value=value;
}
function shapeMeasureSetText(id,value){
  var el=document.getElementById(id);
  if(el)el.textContent=value;
}
/* Схема 230 × 150: контур фигуры, подписи низа и высоты, note — справа вверху. extra(X, Y) — своё поверх контура. */
function shapeMeasureDiagram(points,name,bottom,height,note,extra,tail){
  var b=fabEdgeBounds(points),bw=Math.max(.001,b.maxX-b.minX),bh=Math.max(.001,b.maxY-b.minY);
  var vw=230,vh=150,pad=23,sc=Math.min((vw-pad*2)/bw,(vh-pad*2)/bh);
  var x0=(vw-bw*sc)/2,y0=(vh-bh*sc)/2;
  function X(x){return x0+(x-b.minX)*sc;}
  function Y(y){return y0+bh*sc-(y-b.minY)*sc;}
  var d=points.map(function(p,i){return (i?'L':'M')+X(p[0]).toFixed(1)+' '+Y(p[1]).toFixed(1);}).join(' ')+' Z';
  return `<svg viewBox='0 0 ${vw} ${vh}' aria-label='${name} measurement preview'>`
    +`<path d='${d}' fill='#fff' stroke='#101828' stroke-width='1.8'/>${extra?extra(X,Y):''}`
    +`<text x='${vw/2}' y='${vh-5}' text-anchor='middle'>${bottom}″</text>`
    +`<text x='7' y='${vh/2}' text-anchor='middle' transform='rotate(-90 7 ${vh/2})'>Height ${height}″</text>`
    +`<text class='oos' x='${vw-8}' y='16' text-anchor='end'>${note}″</text>`
    +`${tail?`<text class='dir' x='${vw/2}' y='16' text-anchor='middle'>${tail}</text>`:''}</svg>`;
}
const SHAPE_MEASURE_INVALID=`<div class='shape-para-invalid'>Enter a valid measurement set</div>`;

/* ---------- Parallelogram ---------- */
function shapeParaDraftValues(){return shapeParallelogramValues(sDraft.w,sDraft.h,sDraft.params||{});}
function shapeParaRemember(q){
  if(!q||!q.ok)return q;
  if(!sDraft.params)sDraft.params={};
  sDraft.params.outOfSquare=shapeParaDimText(q.outOfSquare);
  sDraft.params.diagonal=shapeParaDimText(q.diagonal);
  sDraft.params.angle=shapeParaAngleText(q.angle);
  if(q.mode==='diagonal-angle'){
    if(q.sideways)sDraft.h=shapeParaDimText(q.height);else sDraft.w=shapeParaDimText(q.width);
  }
  return q;
}
function shapeParaApplyResolved(){return shapeParaRemember(shapeParaDraftValues());}
function setShapeParaMeasure(v){
  shapeParaRemember(shapeParaDraftValues());
  sDraft.params.measureMode=shapeParaMeasure(v);
  shapeParaApplyResolved();
  render();
}
function setShapeParaDirection(v){
  shapeParaRemember(shapeParaDraftValues());
  sDraft.params.slopeDirection=shapeParaDirection(v);
  shapeParaApplyResolved();
  render();
}
function shapeParaMasterSizeFields(){
  var q=shapeParaDraftValues(),derived=q.mode==='diagonal-angle';
  var wDerived=derived&&!q.sideways,hDerived=derived&&q.sideways;
  return `${shapeMeasureSizeField('shapeWField','w','B · Width',wDerived,wDerived&&q.ok?shapeParaDimText(q.width):sDraft.w)}
    ${shapeMeasureSizeField('shapeHField','h','A · Height',hDerived,hDerived&&q.ok?shapeParaDimText(q.height):sDraft.h)}`;
}
function shapeParaDiagram(){
  var q=shapeParaDraftValues(),g=shapeDraftGeometry();
  if(!q.ok||!g.ok)return SHAPE_MEASURE_INVALID;
  var arrow=SHAPE_PARA_DIRECTIONS.find(function(x){return x.id===q.direction;});
  return shapeMeasureDiagram(g.points,'Parallelogram','Width '+esc(shapeParaDimText(q.width)),esc(shapeParaDimText(q.height)),
    'OOS '+esc(shapeParaDimText(q.outOfSquare)),null,esc(arrow.arrow+' '+arrow.label));
}
function shapeParaReadout(q){
  if(!q||!q.ok)return {oos:'—',diagonal:'—',angle:'—'};
  return {oos:shapeParaDimText(q.outOfSquare)+'″',diagonal:shapeParaDimText(q.diagonal)+'″',angle:shapeParaAngleText(q.angle)+'°'};
}
function shapeParaRefresh(){
  var q=shapeParaApplyResolved(),v=shapeParaReadout(q);
  if(q&&q.ok){
    if(q.mode!=='height-oos')shapeMeasureSetValue('shapeParaOosField',v.oos);
    if(q.mode!=='height-diagonal'&&q.mode!=='diagonal-angle')shapeMeasureSetValue('shapeParaDiagonalField',v.diagonal);
    if(q.mode!=='diagonal-angle'&&q.mode!=='height-angle')shapeMeasureSetValue('shapeParaAngleField',shapeParaAngleText(q.angle));
    if(q.mode==='diagonal-angle'){
      if(q.sideways)shapeMeasureSetValue('shapeHField',shapeParaDimText(q.height));
      else shapeMeasureSetValue('shapeWField',shapeParaDimText(q.width));
    }
  }
  shapeMeasureSetText('shapeParaReadOos',v.oos);
  shapeMeasureSetText('shapeParaReadDiagonal',v.diagonal);
  shapeMeasureSetText('shapeParaReadAngle',v.angle);
  var visual=document.getElementById('shapeParaVisual');if(visual)visual.innerHTML=shapeParaDiagram();
}
function shapeParaControls(){
  var q=shapeParaDraftValues(),mode=q.mode,read=shapeParaReadout(q),p=sDraft.params;
  var diagonal=function(){return shapeMeasureInput('shapeParaDiagonalField','Diagonal Length','diagonal',p.diagonal,'len');};
  var angle=function(){return shapeMeasureInput('shapeParaAngleField','OOS Angle','angle',p.angle,'angle');};
  var fields='';
  if(mode==='height-oos')fields=shapeMeasureInput('shapeParaOosField','Out of square','outOfSquare',p.outOfSquare,'num');
  if(mode==='height-diagonal')fields=diagonal();
  if(mode==='diagonal-angle')fields=diagonal()+angle();
  if(mode==='height-angle')fields=angle();
  var directions=SHAPE_PARA_DIRECTIONS.map(function(x){
    return `<button type='button' class='${q.direction===x.id?'on':''}' ${onAct('click',setShapeParaDirection,String(x.id))}><i>${x.arrow}</i>${x.label}</button>`;
  }).join('');
  var readout=shapeMeasureReadout([
    ['Out of square','shapeParaReadOos',read.oos],
    ['Diagonal','shapeParaReadDiagonal',read.diagonal],
    ['OOS Angle','shapeParaReadAngle',read.angle]]);
  return `<div class='shape-subsection shape-para-editor'><div class='corner-title'><b>Parallelogram measurements</b><span>finished size · fractions supported</span></div>
    <label>Measure<select ${onAct('change',setShapeParaMeasure,EL_VALUE)}>${shapeMeasureOptions(SHAPE_PARA_MEASURES,mode)}</select></label>
    <div class='shape-para-main'><div id='shapeParaVisual' class='shape-para-visual'>${shapeParaDiagram()}</div><div class='shape-para-entry'>${fields}<label>Slope Direction<div class='shape-para-directions'>${directions}</div></label></div></div>
    ${readout}</div>`;
}

/* ---------- Triangle ---------- */
function shapeTriDraftValues(){return shapeTriangleValues(sDraft.w,sDraft.h,sDraft.params||{});}
/* Второй набор измерений пересчитывается на каждом вводе. Поэтому переключение
   Measure не двигает уже построенный треугольник: режим берёт готовые числа,
   а не строит фигуру заново из того, что осталось в полях. */
function shapeTriRemember(q){
  if(!q||!q.ok)return q;
  if(!sDraft.params)sDraft.params={};
  if(q.mode==='diagonal'){
    sDraft.h=shapeParaDimText(q.height);
    sDraft.params.topOffset=shapeParaDimText(q.topOffset);
  }else{
    sDraft.params.leftEdge=shapeParaDimText(q.leftEdge);
    sDraft.params.rightEdge=shapeParaDimText(q.rightEdge);
  }
  return q;
}
function shapeTriApplyResolved(){return shapeTriRemember(shapeTriDraftValues());}
function setShapeTriMeasure(v){
  shapeTriRemember(shapeTriDraftValues());
  sDraft.params.measureMode=shapeTriMeasure(v);
  shapeTriApplyResolved();
  render();
}
function shapeTriMasterSizeFields(){
  var q=shapeTriDraftValues(),derived=q.mode==='diagonal';
  return `<div><label>B · Bottom</label><input id='shapeWField' data-vfield='len' value='${esc(sDraft.w)}' ${onAct('input',setShapeField,'w',EL_VALUE)}></div>
    ${shapeMeasureSizeField('shapeHField','h','A · Height',derived,derived&&q.ok?shapeParaDimText(q.height):sDraft.h)}`;
}
function shapeTriReadout(q){
  if(!q||!q.ok)return {offset:'—',left:'—',right:'—'};
  return {offset:shapeParaDimText(q.topOffset)+'″',left:shapeParaDimText(q.leftEdge)+'″',right:shapeParaDimText(q.rightEdge)+'″'};
}
function shapeTriDiagram(){
  var q=shapeTriDraftValues(),g=shapeDraftGeometry();
  if(!q.ok||!g.ok)return SHAPE_MEASURE_INVALID;
  /* Пунктир от вершины вниз: от него меряют Top Offset. */
  var plumb=function(X,Y){
    var x=X(q.topOffset).toFixed(1);
    return `<line x1='${x}' y1='${Y(q.height).toFixed(1)}' x2='${x}' y2='${Y(0).toFixed(1)}' stroke='#b42318' stroke-width='1' stroke-dasharray='4 3'/>`;
  };
  return shapeMeasureDiagram(g.points,'Triangle','Bottom '+esc(shapeParaDimText(q.bottom)),esc(shapeParaDimText(q.height)),
    'Offset '+esc(shapeParaDimText(q.topOffset)),plumb);
}
function shapeTriRefresh(){
  var q=shapeTriApplyResolved(),v=shapeTriReadout(q);
  if(q&&q.ok){
    if(q.mode!=='square')shapeMeasureSetValue('shapeTriOffsetField',shapeParaDimText(q.topOffset));
    if(q.mode!=='diagonal'){
      shapeMeasureSetValue('shapeTriLeftField',shapeParaDimText(q.leftEdge));
      shapeMeasureSetValue('shapeTriRightField',shapeParaDimText(q.rightEdge));
    }
  }
  shapeMeasureSetText('shapeTriReadOffset',v.offset);
  shapeMeasureSetText('shapeTriReadLeft',v.left);
  shapeMeasureSetText('shapeTriReadRight',v.right);
  var visual=document.getElementById('shapeTriVisual');if(visual)visual.innerHTML=shapeTriDiagram();
}
function shapeTriangleControls(){
  var q=shapeTriDraftValues(),mode=q.mode,read=shapeTriReadout(q),p=sDraft.params||{};
  var fields=mode==='diagonal'
    ?shapeMeasureInput('shapeTriLeftField','Left Edge','leftEdge',p.leftEdge,'len')
      +shapeMeasureInput('shapeTriRightField','Right Edge','rightEdge',p.rightEdge,'len')
    :shapeMeasureInput('shapeTriOffsetField','Top Offset','topOffset',p.topOffset,'len');
  var readout=shapeMeasureReadout([
    ['Top offset','shapeTriReadOffset',read.offset],
    ['Left edge','shapeTriReadLeft',read.left],
    ['Right edge','shapeTriReadRight',read.right]]);
  return `<div class='shape-subsection shape-para-editor shape-tri-editor'><div class='corner-title'><b>Triangle measurements</b><span>finished size · fractions supported</span></div>
    <label>Measure<select ${onAct('change',setShapeTriMeasure,EL_VALUE)}>${shapeMeasureOptions(SHAPE_TRI_MEASURES,mode)}</select></label>
    <div class='shape-para-main'><div id='shapeTriVisual' class='shape-para-visual'>${shapeTriDiagram()}</div><div class='shape-para-entry'>${fields}</div></div>
    ${readout}</div>`;
}

/* ---------- Polygon: правильный многоугольник ---------- */
function shapePolyDraftValues(){return shapeRegularPolygonValues(sDraft.params||{});}
/* Габарит правильного многоугольника задан числом сторон и стороной, поэтому
   W и H живут в черновике как посчитанные значения: карточки Finished и Cut
   size, раскрой и печать читают их оттуда же, откуда у остальных фигур. */
function shapePolyRemember(q){
  if(!q||!q.ok)return q;
  sDraft.w=shapeParaDimText(q.width);sDraft.h=shapeParaDimText(q.height);
  return q;
}
function shapePolyApplyResolved(){return shapePolyRemember(shapePolyDraftValues());}
function shapePolyReadout(q){
  if(!q||!q.ok)return {width:'—',height:'—',perimeter:'—'};
  return {width:shapeParaDimText(q.width)+'″',height:shapeParaDimText(q.height)+'″',perimeter:shapeParaDimText(q.perimeter)+'″'};
}
function shapePolyMasterSizeFields(){
  var q=shapePolyDraftValues();
  return `${shapeMeasureFixedField('shapeWField','B · Width · calculated',q.ok?shapeParaDimText(q.width):sDraft.w)}
    ${shapeMeasureFixedField('shapeHField','A · Height · calculated',q.ok?shapeParaDimText(q.height):sDraft.h)}`;
}
function shapePolyDiagram(){
  var q=shapePolyDraftValues(),g=shapeDraftGeometry();
  if(!q.ok||!g.ok)return SHAPE_MEASURE_INVALID;
  return shapeMeasureDiagram(g.points,'Polygon','Width '+esc(shapeParaDimText(q.width)),esc(shapeParaDimText(q.height)),
    q.sides+' × '+esc(shapeParaDimText(q.sideLength)));
}
function shapePolyRefresh(){
  var q=shapePolyApplyResolved(),v=shapePolyReadout(q);
  shapeMeasureSetText('shapePolyReadWidth',v.width);
  shapeMeasureSetText('shapePolyReadHeight',v.height);
  shapeMeasureSetText('shapePolyReadPerimeter',v.perimeter);
  var visual=document.getElementById('shapePolyVisual');if(visual)visual.innerHTML=shapePolyDiagram();
}
function shapePolygonControls(){
  var q=shapePolyDraftValues(),p=sDraft.params||{},read=shapePolyReadout(q);
  var sides=`<label>Number of Sides<input id='shapePolySidesField' type='number' min='${SHAPE_POLYGON_MIN_SIDES}' max='${SHAPE_POLYGON_MAX_SIDES}'`
    +` step='1' inputmode='numeric' data-vfield='num' value='${esc(p.sides)}' ${onAct('input',setShapeParam,'sides',EL_VALUE)}></label>`;
  var readout=shapeMeasureReadout([
    ['Width','shapePolyReadWidth',read.width],
    ['Height','shapePolyReadHeight',read.height],
    ['Perimeter','shapePolyReadPerimeter',read.perimeter]]);
  return `<div class='shape-subsection shape-para-editor shape-poly-editor'><div class='corner-title'><b>Polygon measurements</b><span>regular polygon · 3–${SHAPE_POLYGON_MAX_SIDES} equal sides</span></div>
    <div class='shape-para-main'><div id='shapePolyVisual' class='shape-para-visual'>${shapePolyDiagram()}</div><div class='shape-para-entry'>${sides}${shapeMeasureInput('shapePolySideField','Side Length','sideLength',p.sideLength,'len')}</div></div>
    ${readout}</div>`;
}

/* ---------- Custom: свободный контур по точкам ----------
   Пришёл из старого Polygon и остаётся здесь без изменений — те же ID вершин,
   те же радиусы и та же обработка кромки. */
function shapeCustomApplyResolved(){
  var b=shapeCustomBounds(sDraft.polygon);
  if(b){sDraft.w=shapeParaDimText(b.width);sDraft.h=shapeParaDimText(b.height);}
  return b;
}
function shapeCustomMasterSizeFields(){
  var b=shapeCustomBounds(sDraft.polygon);
  return `${shapeMeasureFixedField('shapeWField','B · Width · from points',b?shapeParaDimText(b.width):sDraft.w)}
    ${shapeMeasureFixedField('shapeHField','A · Height · from points',b?shapeParaDimText(b.height):sDraft.h)}`;
}
function shapeCustomControls(){
  var last=sDraft.polygon.length<=3;
  var rows=sDraft.polygon.map(function(v,i){
    return `<div class='shape-vertex-row'><b>${esc(v.id)}</b>`
      +`<label>X<input value='${esc(v.x)}' ${onAct('input',setPolygonCoord,i,'x',EL_VALUE)}></label>`
      +`<label>Y<input value='${esc(v.y)}' ${onAct('input',setPolygonCoord,i,'y',EL_VALUE)}></label>`
      +`<button class='sm dl' ${last?'disabled':''} ${onAct('click',removePolygonVertex,i)}>×</button></div>`;
  }).join('');
  return `<div class='shape-subsection'><div class='corner-title'><b>Custom Shape points</b>`
    +`<span>order sets the outline · last point closes back to the first · minimum three</span></div>`
    +`<div class='shape-vertex-grid'>${rows}</div><button class='sm' ${onAct('click',addPolygonVertex)}>Add point</button></div>`;
}
function setPolygonCoord(i,k,v){
  if(sDraft.polygon[i])sDraft.polygon[i][k]=v;
  shapeCustomApplyResolved();
  refreshShapeEditor();
}
/* Номер точки должен читаться человеком: он стоит и в таблице, и в коде
   ребра (E:PV5). Берём следующий свободный номер, а не UUID. */
function addPolygonVertex(){
  var last=sDraft.polygon[sDraft.polygon.length-1]||{x:'0',y:'0'};
  var used=sDraft.polygon.map(function(v){return Math.max(0,parseInt(String(v.id||'').replace(/[^0-9]/g,''),10)||0);});
  var next=Math.max.apply(null,used.concat([sDraft.polygon.length]))+1,picks=shapeRefPickMark();
  sDraft.polygon.push({id:'PV'+next,x:String(inch(last.x)+4),y:String(inch(last.y))});
  shapeCustomApplyResolved();
  shapeCustomPicks(picks);
}
/* Точек стало больше или меньше: Pick у отверстий — за своими кромками (view/shape-ref-pick-ui). */
function shapeCustomPicks(picks){
  var lost=shapeRefPickFollow(picks);
  render();if(lost)alert(shapeRefPickLost(lost));
}
function removePolygonVertex(i){
  if(sDraft.polygon.length<=3)return;
  var vid=sDraft.polygon[i].id,picks=shapeRefPickMark();
  shapeAnglesForget(vid);
  sDraft.polygon.splice(i,1);
  shapeCustomApplyResolved();
  shapeForgetEdges(['E:'+vid]);
  shapeForgetDeadRadii();
  shapeCustomPicks(picks);
}

/* Правка точки держит отступы меток от своих сторон, как и размер остальных фигур (владелец, 28.12.2026: «держать от той стороны 4, к которой
   присвоили отступ от края, даже если стекло изменило форму»). */
shapeGeometryWrap('setPolygonCoord');

/* ---------- Raked Rectangle и простые параметры ---------- */
function shapeRakedControls(){
  var p=sDraft.params||{},side=shapeRakeSide(p.rakeSide),shortSide=shapeRakeShortSide(p.shortSide);
  var sideways=side==='left'||side==='right';
  function pick(label,key,options){
    return `<div><label>${label}</label><select ${onAct('change',setShapeParam,key,EL_VALUE)}>${options}</select></div>`;
  }
  /* У скоса слева и справа короткая кромка — верхняя или нижняя, а не левая или правая. */
  var shortSides=SHAPE_RAKE_SHORT_SIDES.map(function(x){
    var top=side==='left'?x.id==='left':x.id==='right';
    return {id:x.id,label:sideways?(top?'Top':'Bottom'):x.label};
  });
  return `<div class='shape-subsection shape-raked-editor'><div class='corner-title'><b>Raked Rectangle measurements</b>`
    +`<span>finished size · fractions supported</span></div><div class='grid'>`
    +`<div><label>${sideways?'Short Width':'Short Height'}</label>`
    +`<input data-vfield='len' value='${esc(p.shortHeight)}' ${onAct('input',setShapeParam,'shortHeight',EL_VALUE)}></div>`
    +pick('Rake Side','rakeSide',shapeMeasureOptions(SHAPE_RAKE_SIDES,side))
    +pick(sideways?'Short Edge':'Short Side','shortSide',shapeMeasureOptions(shortSides,shortSide))
    +`</div></div>`;
}
function shapeGenericControls(){
  if(sDraft.type==='parallelogram')return shapeParaControls();
  if(sDraft.type==='raked')return shapeRakedControls();
  if(sDraft.type==='triangle')return shapeTriangleControls();
  if(sDraft.type==='polygon')return shapePolygonControls();
  var fields=shapeParamSpecsFor(sDraft.type).map(function(s){
    return `<div><label>${esc(s.label)}</label><input value='${esc(sDraft.params[s.key])}' ${onAct('input',setShapeParam,String(s.key),EL_VALUE)}></div>`;
  }).join('');
  var params=fields
    ?`<div class='shape-subsection'><div class='corner-title'><b>Shape parameters</b><span>inches · fractions supported</span></div><div class='grid'>${fields}</div></div>`
    :'';
  return params+(sDraft.type==='custom'?shapeCustomControls():'');
}
