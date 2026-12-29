/* =====================================================================
   erp/views/shape-lites-ui · секция «Lites of the unit» в окне Shape
   Чем одно стекло юнита отличается от общей фигуры: зеркало, отступ по кромкам, своя форма; у каждого стекла —
   маленький контур. При ступеньке — вид шва (Step seal). Секция видна, когда в строке два стекла и больше.
   Вынесено из view/sales/shape-ui 14.12.2026 без смены поведения.
   IN : фигура и строка заказа в редакторе (sDraft, shapeEditorLites, shapeBridgeLine, shapeLiteOpsDraft —
        view/sales/shape-ui); ступенька юнита (erp/sales/step-unit)
   OUT: shapeLiteSplitEditor — секция; shapeLiteContourPoints — контур стекла для чертежа в мм;
        shapeMiniContourSvg — маленький контур (и в Service Sets); sLiteSplitOpen — раскрыта ли секция
   ===================================================================== */

/* ---------- Лайты: разделение юнита ----------
   Стекла в юните почти всегда повторяют одну фигуру, поэтому раздельная
   геометрия — исключение, и место ему на виду, а не внутри обработки кромок.
   Здесь три ответа на вопрос «чем это стекло отличается»:
   · зеркало — та же фигура, перевёрнутая (Low-E на #2 и любой другой случай);
   · отступ — тот же контур, но стекло уже на заданную величину по кромкам;
   · своя форма — контур, который отступом не описывается. */
var sLiteSplitOpen=false;
function toggleShapeLiteSplit(){sLiteSplitOpen=!sLiteSplitOpen;render();}
function setShapeLiteMirror(liteIndex,on){
  var spec=shapeLiteOpsDraft(liteIndex,null);
  spec.mirror=!!on;
  if(!spec.mirror&&!Object.keys(spec.inset).length&&!Object.keys(spec.edgeOps).length)delete sDraft.lites[String(liteIndex)];
  render();
}
/* Маленький контур для карточки лайта и для строки в окне кромки: без него
   зеркало и отступ никак не проверить — на общем чертеже формы они не видны,
   потому что описывают отдельное стекло, а не саму форму. */
function shapeMiniContourSvg(points,cls){
  var P=(points||[]).filter(function(p){return p&&isFinite(p[0])&&isFinite(p[1]);});
  if(P.length<3)return '';
  var b=fabEdgeBounds(P),W=Math.max(.01,b.maxX-b.minX),H=Math.max(.01,b.maxY-b.minY);
  var vw=88,vh=64,pad=6,sc=Math.min((vw-pad*2)/W,(vh-pad*2)/H);
  var ox=(vw-W*sc)/2,oy=(vh-H*sc)/2;
  var d=P.map(function(p,i){
    var x=ox+(p[0]-b.minX)*sc,y=vh-oy-(p[1]-b.minY)*sc;
    return (i?'L ':'M ')+x.toFixed(2)+' '+y.toFixed(2);
  }).join(' ')+' Z';
  return `<svg class='shape-mini ${cls||''}' viewBox='0 0 ${vw} ${vh}' aria-hidden='true'><path d='${d}'/></svg>`;
}
/* Контур конкретного лайта прямо из редактора: своя форма → её контур, иначе
   контур формы с отступом лайта; зеркало применяется последним. */
function shapeLiteContourPoints(liteIndex){
  var line=shapeBridgeLine();
  var own=line?salesLineLiteShape(line,liteIndex):null;
  var base=salesStepBaseContour(own||sDraft);if(!base)return null;
  var pts=base.points;
  if(!own){
    var insets=base.ids.map(function(id){return shapeLiteInsetFor(sDraft,liteIndex,id);});
    if(insets.some(function(v){return v>0;})){
      var inner=shapeInsetVariable(pts,insets);
      if(inner.valid)pts=inner.points;
    }
  }
  if(shapeLiteMirrored(sDraft,liteIndex)){
    var bb=fabEdgeBounds(pts),sum=bb.minX+bb.maxX;
    pts=pts.map(function(p){return [sum-p[0],p[1]];});
  }
  return pts;
}
/* Кромки для отступа лайта: у контура из точек (DXF, 2D sketch) — его кромки. */
function shapeLiteGroups(){return shapeIsDxfSource(sDraft)?shapeProdDxfGroups():shapeGroups();}
function shapeLiteSplitEditor(){
  if(salesBridge&&salesBridge.kind==='shape'&&salesBridge.liteIndex!=null){
    /* Зеркало — свойство стекла в юните, оно живёт на общей форме: своя режется зеркально, и раньше здесь об этом не говорилось. */
    var unit=shapeBridgeLine()&&salesLineGeometryShape(shapeBridgeLine());
    return unit&&shapeLiteMirrored(unit,salesBridge.liteIndex)?`<div class='shape-lite-note own'><b>Mirror.</b> Cut as a mirror image of this drawing.</div>`:'';
  }
  var lites=shapeEditorLites();
  if(lites.length<2)return '';
  /* У чертежа Recut свои формы лайтов позиции не отделяются и не
     возвращаются: эти кнопки правят строку заказа. */
  var line=shapeBridgeLine(),act=line&&!salesBridge.recutId;
  var groups=shapeLiteGroups(),changed=0;
  /* Чем стекло отличается: имя своей формы, Mirror, Inset — или ничем. */
  function statePills(own,spec,insetCount){
    if(own)return `<span class='pill info' data-raw>${esc(own.name)}</span>`+(spec.mirror?`<span class='pill info'>Mirror</span>`:'');
    var pills=(spec.mirror?`<span class='pill info'>Mirror</span>`:'')+(insetCount?`<span class='pill info'>Inset</span>`:'');
    return pills||`<span class='pill'>Same as Shape</span>`;
  }
  function button(cls,fn,liteIndex,label){
    return `<button type='button' class='${cls}' ${onAct('click',fn,String(line.id??''),liteIndex)}>${label}</button>`;
  }
  function actionButtons(own,spec,liteIndex){
    if(own&&!act)return '';
    var mirror=`<label class='shape-lite-mirror'><input type='checkbox' ${spec.mirror?'checked':''} ${onAct('change',setShapeLiteMirror,liteIndex,EL_CHECKED)}><span>Mirror</span></label>`;
    if(own)return mirror+button('sm',salesOpenLiteShape,liteIndex,'Open')+button('sm dl',salesReattachLiteShape,liteIndex,'Back to shared');
    return mirror+(act?button('sm',salesOpenLiteShape,liteIndex,'Own shape'):'');
  }
  function insetFields(spec,liteIndex){
    var fields=groups.map(function(g,gi){
      var value=(spec.inset||{})[g.id]||'',name=shapeIsDxfSource(sDraft)?g.id.toUpperCase():g.id;
      return `<label title='${esc(dimIn16(g.length))}'><b>${esc(name)}</b>`
        +`<input value='${esc(value)}' placeholder='0' ${onAct('change',setShapeLiteInsetFor,liteIndex,gi,EL_VALUE)}></label>`;
    }).join('');
    return `<div class='shape-lite-insets'><span>Inset per edge</span>${fields}</div>`;
  }
  var rows=lites.map(function(l){
    var spec=(sDraft.lites||{})[String(l.index)]||{},own=line?salesLineLiteShape(line,l.index):null;
    var insetCount=Object.keys(spec.inset||{}).length;
    if(own||spec.mirror||insetCount)changed++;
    var state=statePills(own,spec,insetCount),actions=actionButtons(own,spec,l.index);
    var insets=own?'':insetFields(spec,l.index);
    var thumb=shapeMiniContourSvg(shapeLiteContourPoints(l.index),(spec.mirror?'mirrored':''));
    var head=`${thumb}<b>${esc(l.label)}</b><small>${l.mm?esc(l.mm)+' mm':''}</small>${state}<span class='sp'></span>${actions}`;
    return `<div class='shape-lite-card'><div class='shape-lite-card-head'>${head}</div>${insets}</div>`;
  }).join('');
  /* Если все стёкла отделены в свои формы, общая не обслуживает никого — и
     правки в ней молча ни на что не влияют. Такое надо говорить вслух. */
  var orphan=line&&lites.length&&lites.every(function(l){return !!salesLineLiteShape(line,l.index);});
  var warn=orphan
    ?`<div class='shape-lite-note own'>No lite lives on this Shape — each has its own.`
      +` Changes here affect nothing until a lite is sent back with “Back to shared”.</div>`
    :'';
  /* Вид шва ступенчатого юнита — выбор офиса; поле только при ступеньке, по
     умолчанию Flat seal (владелец, 20.10.2026). */
  var step=line&&typeof salesShapeStepInfo==='function'?salesShapeStepInfo(sDraft,line,salesSheetOrder()):null;
  var hasStep=!!(step&&step.step),seal='';
  if(hasStep){
    var sealOptions=Object.keys(SALES_STEP_SEALS).map(function(k){
      return `<option value='${k}' ${salesStepSealKey(sDraft)===k?'selected':''}>${esc(SALES_STEP_SEALS[k])}</option>`;
    }).join('');
    seal=`<label class='shape-lite-seal'><span>Step seal</span>`
      +`<select ${onAct('change',setShapeStepSeal,EL_VALUE)}>${sealOptions}</select></label>`;
  }
  var summary=(changed?`<span data-raw>${changed}</span> differ`:'all on the shared shape')+(hasStep?' · Step unit':'');
  var body=sLiteSplitOpen?`<div class='shape-lite-cards'>${warn}${rows}${seal}</div>`:'';
  return `<div class='shape-subsection shape-accordion'>`
    +`<button type='button' class='shape-accordion-head' ${onAct('click',toggleShapeLiteSplit)}>`
    +`<span><b>Lites of the unit</b><small>mirror · inset · own shape</small></span>`
    +`<span class='shape-accordion-state'>${summary}<i>${sLiteSplitOpen?'−':'+'}</i></span></button>${body}</div>`;
}
/* Зеркальные стёкла открытой фигуры, которым нужен свой DXF: на общей форме — все с Mirror, у своей формы — это стекло. Лайт с отступом (Inset) —
   другого размера, файла по нему нет ни прямого, ни зеркального. */
function shapeMirrorLites(){
  var line=shapeBridgeLine(),own=salesBridge&&salesBridge.kind==='shape'&&salesBridge.liteIndex!=null?+salesBridge.liteIndex:null;
  if(own!=null){var unit=line&&salesLineGeometryShape(line);return unit&&shapeLiteMirrored(unit,own)?[own]:[];}
  return shapeEditorLites().map(function(l){return l.index;}).filter(function(i){return shapeLiteMirrored(sDraft,i)&&!(line&&salesLineLiteShape(line,i))&&!Object.keys(shapeLiteSpec(sDraft,i).inset||{}).length;});
}
/* Кнопки файлов зеркального стекла — рядом с обычными. */
function shapeMirrorDxfButtons(fn,kind,name,disabled){
  return shapeMirrorLites().map(function(i){return `<button data-mirror-dxf="${i}" ${disabled||''} ${onAct('click',fn,kind,'',i)}>${name} · Lite ${i+1} MIRRORED</button>`;}).join('');
}
/* Отразить файл и подписать имя: «…_Lite2_MIRRORED_finished.dxf». */
function shapeMirrorDxfFile(text,base,lite){return lite==null||lite===''?{text:text,base:base}:{text:ShapeModule.mirrorDxf(text),base:base+'_Lite'+(+lite+1)+'_MIRRORED'};}
function setShapeStepSeal(v){
  if(!sDraft)return;
  if(v&&v!=='flat'&&Object.prototype.hasOwnProperty.call(SALES_STEP_SEALS,v))sDraft.stepSeal=v;
  else delete sDraft.stepSeal;
  render();
}
/* Отступ конкретного лайта: тот же ввод, что и в колонке кромок, но заданный
   явно для лайта — вкладку переключать не нужно. */
function setShapeLiteInsetFor(liteIndex,groupIndex,value){
  var g=shapeLiteGroups()[groupIndex];if(!g)return;
  var spec=shapeLiteOpsDraft(liteIndex,g.id),t=String(value==null?'':value).trim();
  if(t)spec.inset[g.id]=t;else delete spec.inset[g.id];
  render();
}
