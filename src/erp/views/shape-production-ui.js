/* =====================================================================
   erp/views/shape-production-ui · production workflow extension
   Производственная часть окна Shape: готовая геометрия → обработка кромки →
   изготовление → рез. Экран Shape остаётся отдельным от Sales / Service Set.
   IN : фигура в редакторе (view/sales/shape-ui), правила modules/shape/dxf-production
   OUT: shapeProdAllowanceField, shapeProdBorderField, shapeProdToggleOps — поля
        припуска, бордера и операций в окне Shape; shapeProdDxfDrawingSvg,
        shapeProdDxfTransform — чертёж формы из DXF и его рамка (экран и печать)
   ===================================================================== */

let shapeProdExceptionsOpen=false,shapeProdSelectedEdgeId=null;

/* Действия экрана (core/actions): переход в Sales, раскрыть блоки, толщина. */
function shapeProdGoSales(){tab='sales';subtab=null;render();}
function shapeProdEdgeworkToggle(){sEdgeworkOpen=!sEdgeworkOpen;render();}
function shapeProdExceptionsToggle(){shapeProdExceptionsOpen=!shapeProdExceptionsOpen;render();}
function shapeProdResetUi(){
  shapeProdExceptionsOpen=false;shapeProdSelectedEdgeId=null;
  sEdgeworkOpen=false;sFeaturesOpen=false;sManufacturingOpen=false;
  sManufacturingPlace=null;sManufacturingSelected=null;sSourceOpen=false;
  sManufacturingCustomId=null;sDimEdit=null;
}
function shapeProdHasGeometryBoundData(){
  return !!(Object.keys((sDraft&&sDraft.edgeOps)||{}).length||
    ((sDraft&&sDraft.manufacturingItems)||[]).length||
    ((sDraft&&sDraft.features)||[]).length);
}
function shapeProdClearGeometryBoundData(){
  if(!sDraft)return;
  sDraft.edgeOps={};delete sDraft.edgeClean;delete sDraft.foundWorks;sDraft.manufacturingItems=[];sDraft.features=[];
  sManufacturingPlace=null;sManufacturingSelected=null;
  shapeProdSelectedEdgeId=null;shapeProdExceptionsOpen=false;
}
function shapeProdStripStaleSegments(){
  if(!sDraft||shapeIsDxfSource(sDraft)||!sDraft.edgeOps)return;
  Object.keys(sDraft.edgeOps).forEach(function(id){if(/^seg\d+$/i.test(id))delete sDraft.edgeOps[id];});
  if(sDraft.edgeClean){sDraft.edgeClean=sDraft.edgeClean.filter(function(id){return !/^seg\d+$/i.test(id);});if(!sDraft.edgeClean.length)delete sDraft.edgeClean;}
  (sDraft.manufacturingItems||[]).forEach(function(item){if(item&&item.edgeId&&/^seg\d+$/i.test(item.edgeId))delete item.edgeId;});
}

/* ---------- Safety Border ----------
   Отступ для безопасной резки и ломки вдоль скошенных и дуговых кромок.
   В контур реза не входит — только сообщает раскрою, сколько места оставить.
   Пустое поле = AUTO по толщине, введённое число = OVERRIDE. */
function shapeProdBorderPlan(){
  if(!sDraft)return null;
  /* У DXF-источника своя ветка расчёта — обычный compute для него закрыт. */
  var r=shapeIsDxfSource(sDraft)?shapeDraftProduction():shapeDraftResult();
  if(!(r&&r.cutting&&r.cutting.valid))return null;
  return {plan:r.cutting.safetyBorder,cut:r.cutting,fw:r.width,fh:r.height};
}
function setShapeSafetyBorder(v){if(sDraft)sDraft.safetyBorder=String(v==null?'':v);render();}
function setShapeSafetyBorderEdge(id,v){
  if(!sDraft)return;
  if(!sDraft.safetyBorderEdges)sDraft.safetyBorderEdges={};
  var t=String(v==null?'':v).trim();
  if(t)sDraft.safetyBorderEdges[id]=t;else delete sDraft.safetyBorderEdges[id];
  render();
}
function resetShapeSafetyBorder(){if(sDraft){sDraft.safetyBorder='';sDraft.safetyBorderEdges={};}render();}
function shapeBorderEdgeLabel(id){
  var d=typeof salesSetSideDescription==='function'?salesSetSideDescription(id):'';
  return d||'Physical edge';
}
/* ---------- Cutting allowance ----------
   Съём на сторону: насколько лист больше готового размера. Значение живёт в
   ФОРМЕ (shape.edgeAllowances) — то же самое поле, что правится в строке
   заказа, поэтому правка видна с обеих сторон и попадает в отпечаток формы.

   Устроено как Safety Border рядом: Base пишет одно значение во все стороны,
   поля ниже правят каждую отдельно, пустое поле = как предлагает таблица. */
function shapeProdAllowanceScope(){
  var lites=typeof shapeEditorLites==='function'?shapeEditorLites():[];
  return lites.length&&lites.some(function(l){return l.laminated;})?'lami':'mono';
}
/* base — припуски плана строки без ручных правок: базовая кромка стекла видна и здесь. */
function shapeProdAllowanceBase(){
  var line=shapeBridgeLine();return line?salesShapeCutAllowances(Object.assign({},sDraft,{edgeAllowances:{}}),line,salesSheetOrder(),salesBridge.liteIndex):null;
}
function shapeProdAllowanceAuto(edgeId,base){
  if(base&&base[edgeId]!=null)return {ok:true,value:base[edgeId]};
  var ops=shapeEdgeOps(sDraft,edgeId).map(shapeNormalizeOp).filter(Boolean);
  if(!ops.length)return {ok:true,value:0};
  return ShapeModule.productionAllowanceForOps(ops,shapeThicknessMm(sDraft),shapeProdAllowanceScope());
}
function shapeProdAllowanceField(){
  if(!sDraft)return '';
  var groups=typeof shapeGroups==='function'?shapeGroups():[];
  if(shapeIsDxfSource(sDraft)&&typeof ShapeModule.dxfEdges==='function')groups=ShapeModule.dxfEdges(sDraft)||[];
  if(!groups.length)return '';
  var ov=(sDraft&&sDraft.edgeAllowances)||{},edgeNames=shapeEdgeNames(shapeDraftGeometry());
  var lam=shapeProdAllowanceScope()==='lami',any=Object.keys(ov).length>0,base=shapeProdAllowanceBase();
  var rows=groups.slice().sort(function(a,b){return String(edgeNames[a.id]||a.id).localeCompare(String(edgeNames[b.id]||b.id));}).map(function(g){
    var id=String(g.id),auto=shapeProdAllowanceAuto(id,base),v=ov[id]==null?'':String(ov[id]);
    var manual=v!=='';
    var state=manual?'manual':(auto.ok?'auto':'norule');
    var tag=`<span class='shape-state-word'>${state==='manual'?'OVERRIDE':state==='auto'?'AUTO':'NO RULE'}</span>`;
    var shown=manual?fabParseDimStrict(v):null;
    var eff=manual?(shown&&shown.ok?shown.v:null):(auto.ok?auto.value:null);
    return `<div class='shape-allow-row is-${state}'><div class='shape-allow-edge'><b>${esc(edgeNames[id]||id)}</b><span>${esc(dimIn16(g.length||0))}</span>${tag}</div>`+
      `<input value='${esc(v)}' placeholder='${esc(auto.ok?dimIn16(auto.value):'—')}' ${onAct('change',setShapeEdgeAllowanceEdge,String(id??''),EL_VALUE)}>`+
      `</div>`;
  }).join('');
  return `<div class='shape-prod-cutallow'>
    <div class='shape-allow-summary'><div class='shape-allow-head'><b>Cutting allowance</b><label>Base<input value='' placeholder='${esc(lam?'per ply':'per glass')}' ${onAct('change',setShapeEdgeAllowanceAll,EL_VALUE)}></label>${any?`<button type='button' class='sm' ${onAct('click',resetShapeEdgeAllowances)}>Reset</button>`:`<span class='pill ok'>AUTO</span>`}<span class='shape-hint' tabindex='0' aria-label='${esc((lam?'Laminate: removal is measured on the laminated PLY':'Cutting allowance'))}' data-hint='${esc((lam
      ? 'Laminated: stock removal is measured by the PLY of the make-up — at cutting every sheet is a separate panel. An empty field takes the value from the reference table, Base writes one value into every side.'
      : 'An empty field takes the value from the allowance reference table. Base writes one value into every side, the fields below correct them one by one.'))}'>?</span></div></div>
    <div class='shape-allow-rows'>${rows}</div>
  </div>`;
}
/* Правка сразу поднимает ревизию формы: размер реза меняться молча не имеет
   права — строки заказа обязаны увидеть, что форма стала другой. */
function shapeAllowanceTouched(){
  sDraft.revision=Math.max(0,Math.floor(+sDraft.revision||0))+1;
  render();
}
function setShapeEdgeAllowanceEdge(id,value){
  var t=String(value==null?'':value).trim(),map=Object.assign({},sDraft.edgeAllowances||{});
  if(t){
    var p=fabParseDimStrict(t);
    if(!p.ok||!(p.v>=0)||p.v>SHAPE_ALLOWANCE_MAX_IN)return render();
    map[id]=t;
  }else delete map[id];
  sDraft.edgeAllowances=map;shapeAllowanceTouched();
}
function setShapeEdgeAllowanceAll(value){
  var t=String(value==null?'':value).trim();
  if(!t)return resetShapeEdgeAllowances();
  var p=fabParseDimStrict(t);
  if(!p.ok||!(p.v>=0)||p.v>SHAPE_ALLOWANCE_MAX_IN)return render();
  var groups=typeof shapeGroups==='function'?shapeGroups():[],map={};
  if(shapeIsDxfSource(sDraft)&&typeof ShapeModule.dxfEdges==='function')groups=ShapeModule.dxfEdges(sDraft)||[];
  groups.forEach(function(g){map[String(g.id)]=t;});
  sDraft.edgeAllowances=map;shapeAllowanceTouched();
}
function resetShapeEdgeAllowances(){
  sDraft.edgeAllowances={};shapeAllowanceTouched();
}
function shapeProdBorderField(){
  var ctx=shapeProdBorderPlan();
  if(!ctx)return '';
  var plan=ctx.plan;
  var ov=(sDraft&&sDraft.safetyBorderEdges)||{};
  /* The cutting hull may omit notch edges because they are fabricated after
     glass cutting. Keep every physical edge visible in the A–F strip anyway;
     omitted edges are explicit N/A cells instead of silently disappearing. */
  var shownEdges=plan.edges.slice(),shownBy={};
  shownEdges.forEach(function(e){shownBy[String(e.id)]=true;});
  if(!shapeIsDxfSource(sDraft)&&typeof shapeGroups==='function')shapeGroups().forEach(function(g){
    var id=String(g.id);if(!shownBy[id]){shownEdges.push({id:id,excluded:true,value:0,state:'OFF'});shownBy[id]=true;}
  });
  /* Порядок карточек — порядок обхода контура: буква стороны и сортировка
     теперь совпадают, а машинный id E:PV12 сортировался между PV1 и PV2. */
  var edgeNames=shapeEdgeNames(shapeDraftGeometry());
  var rows=shownEdges.sort(function(a,b){return String(edgeNames[a.id]||a.id).localeCompare(String(edgeNames[b.id]||b.id));}).map(function(e){
    var id=String(e.id),v=ov[id]==null?'':ov[id];
    /* Состояние — просто слово в строке с буквой, а цвет несёт сама карточка:
       пилюля со своим фоном рядом с зелёной подсветкой читалась как второй
       элемент управления. */
    var state=e.excluded?'post':e.state==='OVERRIDE'?'manual':e.angled?'auto':'off';
    var tag=`<span class='shape-state-word'>${state==='post'?'POST':state==='manual'?'MANUAL':state==='auto'?'AUTO':'—'}</span>`;
    var label=shapeBorderEdgeLabel(id);
    /* Состояние стоит рядом с буквой стороны: отдельной строкой под полем оно
       занимало треть карточки, а применяемое значение и так видно в поле. */
    return `<div class='shape-border-row is-${state}'><div class='shape-border-edge'><b>${esc(edgeNames[id]||id)}</b><span title='${esc(label)}'>${esc(label)}</span>${tag}</div>`+
      (e.excluded?`<input value='' placeholder='N/A' disabled title='Fabricated after glass cutting'>`:`<input value='${esc(v)}' placeholder='${esc(e.value>0?dimIn16(e.value):(e.angled?dimIn16(plan.base):'—'))}' ${onAct('change',setShapeSafetyBorderEdge,String(id??''),EL_VALUE)}>`)+
      `</div>`;
  }).join('');
  return `<div class='shape-prod-border'>
    <div class='shape-border-summary'><div class='shape-border-head'><b>Safety Border</b><label>Base<input value='${esc(sDraft.safetyBorder||'')}' placeholder='${esc(dimIn16(plan.autoValue))}' ${onAct('change',setShapeSafetyBorder,EL_VALUE)}></label>${plan.state==='OVERRIDE'?`<button type='button' class='sm' ${onAct('click',resetShapeSafetyBorder)}>Reset</button>`:`<span class='pill ok'>AUTO</span>`}<span class='shape-hint' tabindex='0' aria-label='${esc(plan.manualRequired
      ? 'No automatic value for this thickness — enter the border manually.'
      : 'Automatic on angled/curved edges · override any physical edge.')}' data-hint='${esc(plan.manualRequired
      ? 'No automatic value for this thickness — enter the border manually.'
      : 'Automatic on angled/curved edges · override any physical edge.')}'>?</span></div></div>
    <div class='shape-border-rows'>${rows}</div>
  </div>`;
}

/* Configurators — только редактор фигуры строки заказа. Библиотеки фигур нет:
   фигура живёт внутри заказа (решение владельца 31 августа и 14 сентября 2026),
   а фигура, на которую не ссылается ни одна строка, убирается уборкой
   (salesPruneOrphanShapes). Без открытого редактора экран только говорит,
   откуда фигура берётся; пункта меню у него больше нет — сюда ведёт «+ Shape». */
viewShapeSkill=function(){
  if(sEdit!==null)return shapeForm();
  return `<div class='shape-workspace-empty'><div><b>Shapes live inside order lines</b><span>Open a Sales Order and use + Shape on its line. A Shape that no order line refers to is not kept.</span></div><div class='shape-new-row'><button class='pri' ${onAct('click',shapeProdGoSales)}>Go to Sales</button></div></div>`;
};

const __shapeProdOpenNew=openShapeNew;
openShapeNew=function(type){shapeProdResetUi();return __shapeProdOpenNew(type);};
const __shapeProdOpenEdit=openShapeEdit;
openShapeEdit=function(i){shapeProdResetUi();return __shapeProdOpenEdit(i);};
const __shapeProdSalesConfigureShape=salesOrderConfigureShape;
salesOrderConfigureShape=function(i){shapeProdResetUi();return __shapeProdSalesConfigureShape(i);};

/* ---------- Geometry/source safety ---------- */
setShapeType=function(type){
  type=shapeType(type);if(!sDraft||type===sDraft.type&&!shapeIsDxfSource(sDraft))return;
  var changing=shapeIsDxfSource(sDraft)||type!==sDraft.type;
  if(changing&&shapeProdHasGeometryBoundData()&&!confirm('Changing the physical geometry will clear edge processing, Manufacturing Items and geometry modifiers. Continue?')){render();return;}
  if(changing)shapeProdClearGeometryBoundData();
  if(shapeIsDxfSource(sDraft)){sDraft.source=shapeNormalizeSource(null);delete sDraft.notchCut;}
  sDraft.type=type;sDraft.params=shapeDefaultParams(type);
  if(type==='polygon'||type==='custom')sDraft.polygon=shapeNormalizePolygon(null);
  if(type==='circle')sDraft.h=sDraft.w;
  render();
};

shapeAttachDxf=function(input){
  var file=input&&input.files&&input.files[0];if(!file)return;
  if(!/\.dxf$/i.test(String(file.name||''))){alert('Choose a DXF file.');input.value='';return;}
  if(!(file.size>0)){alert('DXF file is empty.');input.value='';return;}
  var reader=new FileReader();
  /* После отказа — render(): иначе выбор типа так и стоит на «DXF», а на
     чертеже прежняя фигура. */
  reader.onerror=function(){input.value='';alert('DXF file could not be read.');render();};
  reader.onload=function(){
    var parsed;try{parsed=shapeParseFusionDxf(String(reader.result||''));}catch(e){console.warn('DXF:',e);parsed={ok:false,error:'DXF file could not be read. Export it again as lines and arcs.'};}
    if(!parsed.ok){input.value='';alert(parsed.error||'DXF file could not be parsed.');render();return;}
    var oldLay=shapeIsDxfSource(sDraft)?shapeNormalizeSource(sDraft.source).lay:null,oldTopology=shapeIsDxfSource(sDraft)?ShapeModule.dxfTopologyFingerprint(shapeLayDrawnPreview(shapeNormalizeSource(sDraft.source))):'',newTopology=ShapeModule.dxfTopologyFingerprint(parsed.preview),geometryChanged=!oldTopology||oldTopology!==newTopology;
    /* Круги внутри стекла — отверстия этой фигуры (владелец, 16.10); в счёт и маршрут — по кнопке рамки Found in the drawing
       (ask, 23.12.2026). Ставим их как обычный Hole, без обработки и без условий, центр и диаметр —
       точно из файла (дробь, только если диаметр ровно кратен 1/64″). Тот
       же центр и диаметр второй раз не добавляем. Больше предела фигуры
       (200) файл не грузим: лишние молча отрезались бы при сохранении.
       Replace с тем же контуром: отверстия фигуры — ровно отверстия нового
       файла (владелец, 19.10.2026: «при Replace фигура становится ровно
       новым файлом, ручные отверстия убрать»). Прежние отверстия — и
       прошлого файла, и поставленные руками — уходят; кромки и фурнитура
       остаются, как раньше. */
    var old=geometryChanged?[]:shapeManufacturingItems(),keep=old.filter(function(o){return o.type!=='hole';}),fresh=[];
    var holeCount=function(list){return list.reduce(function(n,o){return n+(o.type==='hole'?shapeHoleCount(o):0);},0);};
    (parsed.holes||[]).forEach(function(h){
      var n64=Math.round(h.diameter*64),dia=Math.abs(h.diameter*64-n64)<1e-6?frac64(n64/64):String(+h.diameter.toFixed(6));
      var item=shapeNormalizeManufacturingItem({type:'hole',x:h.x,y:h.y,diameter:dia,fromFile:true,ask:true}),d=inch(item.diameter);
      if(fresh.some(function(o){return Math.abs(o.x-item.x)<1e-9&&Math.abs(o.y-item.y)<1e-9&&Math.abs(inch(o.diameter)-d)<1e-9;}))return;
      fresh.push(item);
    });
    if(keep.length+fresh.length>SHAPE_MANUFACTURING_LIMIT){input.value='';alert('DXF has '+fresh.length+' holes. A shape keeps up to '+SHAPE_MANUFACTURING_LIMIT+' items, so the file was not loaded.');render();return;}
    if(geometryChanged&&shapeProdHasGeometryBoundData()&&!confirm('This DXF changes the physical contour. Existing edge processing, Manufacturing Items and geometry modifiers will be cleared. Continue?')){input.value='';render();return;}
    /* Новый контур: вырез в углу режется от вершины до вершины (shape/cutting); Replace того же — выбор прежний. */
    if(geometryChanged){shapeProdClearGeometryBoundData();sDraft.notchCut='chord';}
    var note=sDraft&&sDraft.source?String(sDraft.source.note||''):'';
    sDraft.source={kind:'dxf',fileName:String(file.name),fileSize:Math.floor(file.size),uploadedAt:new Date().toISOString(),note:note,preview:parsed.preview};
    sDraft.w=frac64(parsed.preview.width16/16);sDraft.h=frac64(parsed.preview.height16/16);
    var replaced=!geometryChanged,was=holeCount(old),added=fresh.length;
    if(replaced){
      sDraft.manufacturingItems=keep.slice();
      if(sManufacturingSelected&&!keep.some(function(o){return o.id===sManufacturingSelected;}))sManufacturingSelected=null;
      if(sManufacturingPlace&&sManufacturingPlace.moveId)sManufacturingPlace=null;
    }
    var items=shapeManufacturingItems();
    fresh.forEach(function(item){items.push(item);});
    /* Новый контур ложится на кромку сам (Auto); Replace того же контура — как было (shape-lay-edge-ui). */
    var layMsg=shapeLayAdopt(sDraft,geometryChanged?(shapePatternDeg()!=null?'drawn':'auto'):oldLay?oldLay.mode:'drawn',oldLay?oldLay.edge:0,geometryChanged?null:oldLay);
    /* Что стало с отверстиями — на виду: при Replace без сообщения старые
       отверстия молча оставались (аудит 19.10.2026, F14). */
    var notes=(replaced?(was||added?['Holes: '+was+' → '+added+'.']:[]):added?[added+(added>1?' holes were':' hole was')+' found in the file.']:[]).concat(parsed.notes||[],layMsg?[layMsg]:[]);
    /* E2: толщина только из Makeup строки — как у Smart; своего значения DXF не подставляет. */
    sView='production';sSourceOpen=false;delete sDraft.foundWorks;shapeFoundOpen();render();
    if(notes.length)alert((replaced?'DXF replaced. ':'DXF loaded. ')+notes.join(' '));
  };
  reader.readAsText(file);
};
removeShapeDxf=function(){
  if(!sDraft||!shapeIsDxfSource(sDraft))return;
  if(shapeProdHasGeometryBoundData()&&!confirm('Removing the '+shapeSourceName(sDraft)+' will clear edge processing, Manufacturing Items and geometry modifiers tied to this contour. Continue?')){render();return;}
  shapeProdClearGeometryBoundData();sDraft.source=shapeNormalizeSource(null);delete sDraft.notchCut;sView='setup';render();
};

/* ---------- Compact master/source ---------- */
function shapeProdTypeOptions(){
  if(shapeSketchHere())shapeSketchWarmSoon();
  return shapePresetChoices(sDraft.type).map(function(p){return `<option value='${esc(p.id)}' ${!shapeIsDxfSource(sDraft)&&p.id===sDraft.type?'selected':''}>${esc(p.code+' · '+p.label)}</option>`;}).join('')+
    /* На телефоне 2D sketch не чертят (владелец, 04.12.2026: «каждое касание сразу создавало линию… пальцем мало вероятно,
       что удобно»): нового нет, готовый — только виден. */
    (shapeSketchHere()||shapeIsSketch(sDraft)?`<option value='__SKETCH__' ${shapeIsSketch(sDraft)?'selected':''}>2D sketch</option>`:'')+`<option value='__DXF__' ${shapeIsDxfSource(sDraft)&&!shapeIsSketch(sDraft)?'selected':''}>DXF file</option>`;
}
function shapeProdChooseType(value){
  if(value==='__SKETCH__'){if(shapeSketchHere())shapeSketchOpen();else render();return;}
  if(value==='__DXF__'){
    if(shapeIsDxfSource(sDraft)&&!shapeIsSketch(sDraft))return;
    var input=document.getElementById('shape_prod_dxf_pick');if(input)input.click();return;
  }
  setShapeType(value);
}
function shapeProdDxfFileRow(){
  if(!shapeIsDxfSource(sDraft))return `<input id='shape_prod_dxf_pick' type='file' accept='.dxf,application/dxf' hidden ${onAct('change',shapeAttachDxf,EL)}>`;
  if(shapeIsSketch(sDraft))return shapeSketchFileRow();
  var src=shapeNormalizeSource(sDraft.source);
  return `<div class='shape-prod-source-line'><span>DXF</span><b class='shape-dxf-name'>${raw(src.fileName||'—')}</b><span>${esc(shapeFileSizeText(src.fileSize))}</span><span class='sp'></span><label class='shape-file-pick'><input id='shape_prod_dxf_pick' type='file' accept='.dxf,application/dxf' ${onAct('change',shapeAttachDxf,EL)}><span>Replace</span></label><button type='button' ${onAct('click',removeShapeDxf)}>Remove</button></div>`;
}
function shapeProdMasterFields(){
  var external=shapeIsDxfSource(sDraft),common=`<div><label>Name *</label><input value='${esc(sDraft.name||'')}' ${onAct('input',shapeDraftName,EL_VALUE)}></div><div><label>Shape type</label><select ${onAct('change',shapeProdChooseType,EL_VALUE)}>${shapeProdTypeOptions()}</select>${external?'':shapeProdDxfFileRow()}</div>`;
  if(external)return `<div class='grid shape-master-fields shape-prod-master'>${common}<div><label>Width</label><input class='ro' readonly value='${esc(frac64((sDraft.source.preview.width16||0)/16))}'></div><div><label>Height</label><input class='ro' readonly value='${esc(frac64((sDraft.source.preview.height16||0)/16))}'></div></div>${shapeProdDxfFileRow()}${shapeLayRowHTML()}`;
  return `<div class='grid shape-master-fields shape-prod-master'>${common}${shapeMasterSizeFields()}</div>${shapePatternRowHTML()}`;
}

/* ---------- Edge processing: shared invariant ---------- */
function shapeProdDefaultOp(type){
  if(type==='Mitering')return shapeNormalizeOp({type:type,angle:45,side:'back'});
  if(type==='Beveling')return shapeNormalizeOp({type:type,width:'1',side:'front'});
  return shapeNormalizeOp({type:type});
}
function shapeProdToggleOps(list,type,on){
  list=(Array.isArray(list)?list:[]).map(shapeNormalizeOp).filter(Boolean).filter(function(op){return op.type!==type;});
  if(on){
    var grp=shapeFinishGroup(type);if(grp)list=list.filter(function(op){return shapeFinishGroup(op.type)!==grp;});
    list.push(shapeProdDefaultOp(type));
  }
  return list;
}

/* Переопределения toggleShapeEdgeOp здесь больше нет: оно игнорировало выбранный
   лайт и молча перебивало правку в shape-edgework-ui.js. Логика значений по
   умолчанию осталась в shapeProdToggleOps выше, её и зовёт единственная
   реализация переключателя. */
function shapeProdConfiguredUniform(type){
  var groups=shapeGroups();return !!groups.length&&groups.every(function(g){return shapeEdgeHasFinish(shapeEdgeOps(sDraft,g.id),type);});
}
/* AR · ALL AROUND — решение по всей форме, а значит и по всем её лайтам:
   собственная обработка лайтов снимается. Иначе кнопка отрабатывала молча:
   форма получала полировку, а лайт со своей старой обработкой продолжал
   уходить в производство и в счёт арисом. */
function shapeProdClearLiteFinishes(){
  if(!sDraft||!sDraft.lites)return;
  Object.keys(sDraft.lites).forEach(function(key){
    var spec=sDraft.lites[key];if(!spec||!spec.edgeOps)return;
    Object.keys(spec.edgeOps).forEach(function(id){delete spec.edgeOps[id];});
  });
}
/* Clean cut — кромка без обработки (владелец, 26.11.2026: «нажимаю Clear — и
   остаётся арис»). Метка в sDraft.edgeClean; выбор обработки на кромке её
   снимает, иначе кромка была бы и «чистой», и с арисом. */
function shapeSetEdgeClean(ids,on){
  var list=(sDraft.edgeClean||[]).filter(function(id){return ids.indexOf(id)<0;});
  if(on)list=list.concat(ids);
  if(list.length)sDraft.edgeClean=list;else delete sDraft.edgeClean;
}
/* Жёлтая строка в панели кромки: стекло строки калёное, а у формы есть кромки
   Clean cut. Сохранить можно — это только предупреждение. */
function shapeCleanCutNote(ids){
  var order=salesSheetOrder();if(!order||!salesBridge||salesBridge.kind!=='shape')return '';
  var line=(order.lines||[]).find(function(l){return l.id===salesBridge.lineId;}),m=line&&salesMakeupById(order,line.makeupId);if(!m)return '';
  var fired=(m.panes||[]).some(function(p){var specs=p.category==='laminated'?['outer','m1','m2','inner'].map(function(k){return p.laminated&&p.laminated[k];}).filter(Boolean):[p];return specs.some(function(x){return x.heatTreatmentId==='HT-FT'||x.heatTreatmentId==='HT-HS';});});
  var n=ids.filter(function(id){return (sDraft.edgeClean||[]).indexOf(id)>=0&&!shapeEdgeOps(sDraft,id).some(function(op){return SHAPE_PRIMARY_FINISHES.indexOf(op.type)>=0;});}).length;
  return fired&&n?`<div class='ss-line-warning warn' data-clean-cut-note><b>Heat-treated</b> · ${n} ${n===1?'edge':'edges'} without edgework</div>`:'';
}
function shapeEdgesAllClean(ids){return !!ids.length&&ids.every(function(id){return (sDraft.edgeClean||[]).indexOf(id)>=0;});}
function shapeProdApplyConfiguredAR(type){
  if(!sDraft.edgeOps)sDraft.edgeOps={};shapeGroups().forEach(function(g){var list=shapeTogglePrimaryFinish(sDraft.edgeOps[g.id]||[],type,true);if(list.length)sDraft.edgeOps[g.id]=list;else delete sDraft.edgeOps[g.id];});
  shapeSetEdgeClean(shapeGroups().map(function(g){return g.id;}),false);shapeProdClearLiteFinishes();render();
}
/* AR · Clean cut (было Clear AR): основная обработка снимается со всех кромок,
   и кромки помечаются чистым резом — базовая кромка стекла на них не встаёт. */
function shapeProdClearConfiguredAR(){
  shapeGroups().forEach(function(g){var list=(sDraft.edgeOps[g.id]||[]).filter(function(op){return SHAPE_PRIMARY_FINISHES.indexOf(op.type)<0;});if(list.length)sDraft.edgeOps[g.id]=list;else delete sDraft.edgeOps[g.id];});
  shapeSetEdgeClean(shapeGroups().map(function(g){return g.id;}),true);shapeProdClearLiteFinishes();render();
}
function shapeProdConfiguredArBar(){
  var groups=shapeGroups();if(!groups.length)return'';
  return `<div class='shape-prod-ar'><div class='shape-prod-ar-head'><b>AR · ALL AROUND</b><span>Primary finish · ${groups.length} physical edges</span></div><div class='shape-prod-ar-actions'><button class='${shapeProdConfiguredUniform('Rough Arris')?'on':''}' ${onAct('click',shapeProdApplyConfiguredAR,'Rough Arris')}>AR · Arris</button><button class='${shapeProdConfiguredUniform('Flat Polish')?'on':''}' ${onAct('click',shapeProdApplyConfiguredAR,'Flat Polish')}>AR · Polish</button><button class='${shapeProdConfiguredUniform('CNC Shape Polish')?'on':''}' ${onAct('click',shapeProdApplyConfiguredAR,'CNC Shape Polish')}>AR · CNC</button><button data-ar-clean class='${shapeEdgesAllClean(groups.map(function(g){return g.id;}))?'on':''}' ${onAct('click',shapeProdClearConfiguredAR)}>AR · Clean cut</button></div>${shapeCleanCutNote(groups.map(function(g){return g.id;}))}</div>`;
}
const __shapeProdEdgeworkEditor=shapeEdgeworkEditor;
shapeEdgeworkEditor=function(){
  var html=__shapeProdEdgeworkEditor();if(!sDraft||shapeIsDxfSource(sDraft)||!sEdgeworkOpen)return html;
  var bar=shapeProdConfiguredArBar(),needle="<div class='shape-edgework-scroll'>";
  return bar&&html.indexOf(needle)>=0?html.replace(needle,bar+needle):html;
};

function shapeProdDxfGroups(){
  if(!sDraft||!shapeIsDxfSource(sDraft))return[];
  var th=shapeThicknessMm(sDraft);
  return ShapeModule.dxfEdges(sDraft).map(function(edge){
    var ops=shapeEdgeOps(sDraft,edge.id).map(shapeNormalizeOp).filter(Boolean),a=ShapeModule.productionAllowanceForOps(ops,th);
    return Object.assign({},edge,{ops:ops,allowance:a.ok?a.value:null,allowanceError:a.ok?'':a.reason});
  });
}
function shapeProdSelectedDxfGroup(){
  var groups=shapeProdDxfGroups();if(!groups.length)return null;
  if(!groups.some(function(g){return g.id===shapeProdSelectedEdgeId;}))shapeProdSelectedEdgeId=groups[0].id;
  return groups.find(function(g){return g.id===shapeProdSelectedEdgeId;})||groups[0];
}
function shapeProdSetDxfEdge(id){shapeProdSelectedEdgeId=id;render();}
function shapeProdToggleDxfOp(edgeId,type,on){
  if(!sDraft.edgeOps)sDraft.edgeOps={};var list=shapeProdToggleOps(sDraft.edgeOps[edgeId]||[],type,on);if(on)shapeSetEdgeClean([edgeId],false);
  if(list.length)sDraft.edgeOps[edgeId]=list;else delete sDraft.edgeOps[edgeId];render();
}
function shapeProdSetDxfOpParam(edgeId,type,key,value){
  var op=((sDraft.edgeOps&&sDraft.edgeOps[edgeId])||[]).find(function(x){return x.type===type;});if(!op)return;
  if(type==='Mitering'){
    if(key==='angle'){var a=salesMiterAngleIn(value);if(a==null){render();return;}op.angle=a;}
    if(key==='side')op.side=value==='front'?'front':'back';
  }else if(type==='Beveling'){
    if(key==='width'){if(!(inch(value)>0)){alert('Bevel width must be greater than zero.');render();return;}op.width=String(value);}
    if(key==='side')op.side=value==='back'?'back':'front';
  }
  render();
}
function shapeProdDxfUniform(type){
  var groups=shapeProdDxfGroups();return !!groups.length&&groups.every(function(g){return shapeEdgeHasFinish(g.ops,type);});
}
function shapeProdApplyDxfAR(type){
  if(!sDraft.edgeOps)sDraft.edgeOps={};ShapeModule.dxfEdges(sDraft).forEach(function(edge){var list=shapeTogglePrimaryFinish(sDraft.edgeOps[edge.id]||[],type,true);if(list.length)sDraft.edgeOps[edge.id]=list;else delete sDraft.edgeOps[edge.id];});
  shapeSetEdgeClean(ShapeModule.dxfEdges(sDraft).map(function(e){return e.id;}),false);shapeProdExceptionsOpen=false;render();
}
function shapeProdClearDxfAR(){
  ShapeModule.dxfEdges(sDraft).forEach(function(edge){var list=(sDraft.edgeOps[edge.id]||[]).filter(function(op){return SHAPE_PRIMARY_FINISHES.indexOf(op.type)<0;});if(list.length)sDraft.edgeOps[edge.id]=list;else delete sDraft.edgeOps[edge.id];});
  shapeSetEdgeClean(ShapeModule.dxfEdges(sDraft).map(function(e){return e.id;}),true);shapeProdExceptionsOpen=false;render();
}
function shapeProdDxfParams(edge){
  var m=edge.ops.find(function(op){return op.type==='Mitering';}),b=edge.ops.find(function(op){return op.type==='Beveling';});if(!m&&!b)return'';
  return `<div class='shape-prod-op-params'>${m?`<label>Miter angle${salesMiterAngleField(m.angle,`${onAct('change',shapeProdSetDxfOpParam,String(edge.id??''),'Mitering','angle',EL_VALUE)}`)}</label><label>Miter side<select ${onAct('change',shapeProdSetDxfOpParam,String(edge.id??''),'Mitering','side',EL_VALUE)}><option value='back' ${(m.side||'back')==='back'?'selected':''}>Back mitre</option><option value='front' ${m.side==='front'?'selected':''}>Front mitre</option></select></label>`:''}${b?`<label>Bevel width<input value='${esc(b.width||'1')}' ${onAct('change',shapeProdSetDxfOpParam,String(edge.id??''),'Beveling','width',EL_VALUE)}></label><label>Bevel side<select ${onAct('change',shapeProdSetDxfOpParam,String(edge.id??''),'Beveling','side',EL_VALUE)}><option value='front' ${(b.side||'front')==='front'?'selected':''}>Front bevel</option><option value='back' ${b.side==='back'?'selected':''}>Back bevel</option></select></label>`:''}</div>`;
}
function shapeProdDxfEdgeProcessing(){
  var groups=shapeProdDxfGroups(),selected=shapeProdSelectedDxfGroup(),th=shapeThicknessMm(sDraft),count=groups.reduce(function(n,g){return n+g.ops.length;},0);
  return `<div class='shape-subsection shape-accordion shape-prod-edge'>
    <button type='button' class='shape-accordion-head' ${onAct('click',shapeProdEdgeworkToggle)}><span><b>Edge processing</b><small>Shape-owned processing · finished ${shapeSourceName(sDraft)} → derived cutting allowance</small></span><span class='shape-accordion-state'>${count?count+' operations':'no processing'}<i>${sEdgeworkOpen?'−':'+'}</i></span></button>
    ${sEdgeworkOpen?`<div class='shape-accordion-body'>
      <div class='shape-prod-ar'><div class='shape-prod-ar-head'><b>AR · ALL AROUND</b><span>${groups.length} physical segments</span></div><div class='shape-prod-ar-actions'><button class='${shapeProdDxfUniform('Rough Arris')?'on':''}' ${onAct('click',shapeProdApplyDxfAR,'Rough Arris')}>AR · Arris</button><button class='${shapeProdDxfUniform('Flat Polish')?'on':''}' ${onAct('click',shapeProdApplyDxfAR,'Flat Polish')}>AR · Polish</button><button class='${shapeProdDxfUniform('CNC Shape Polish')?'on':''}' ${onAct('click',shapeProdApplyDxfAR,'CNC Shape Polish')}>AR · CNC</button><button data-ar-clean class='${shapeEdgesAllClean(groups.map(function(g){return g.id;}))?'on':''}' ${onAct('click',shapeProdClearDxfAR)}>AR · Clean cut</button></div>${shapeCleanCutNote(groups.map(function(g){return g.id;}))}</div>
      ${selected?`<div class='shape-prod-selected'><span>Selected</span><b>${esc(selected.id.toUpperCase())} · ${esc(dimIn16(selected.length))}</b><span>${selected.allowance==null?'BLOCKED':selected.allowance?'+'+esc(dimIn16(selected.allowance)):'0″'}</span></div>`:''}
      <div class='shape-prod-exceptions'><button type='button' ${onAct('click',shapeProdExceptionsToggle)}><span><b>Per-edge exceptions</b> · open only when a physical edge differs</span><i>${shapeProdExceptionsOpen?'−':'+'}</i></button>${shapeProdExceptionsOpen?`<div class='shape-prod-seg-head'><span>Edge</span><span>Processing</span><span>Allowance</span></div>${groups.map(function(edge){return `<div class='shape-prod-seg-row ${edge.id===shapeProdSelectedEdgeId?'on':''}' ${onAct('click',shapeProdSetDxfEdge,String(edge.id??''))}><div><b>${esc(edge.id.toUpperCase())}</b><small>${esc(dimIn16(edge.length))}</small></div><div class='shape-prod-opset'>${SHAPE_EDGE_OPS.map(function(type){var on=edge.ops.some(function(op){return op.type===type;});return `<label class='${on?'on':''}' ${onAct('click',actStop,EVENT)}><input type='checkbox' ${on?'checked':''} ${onAct('change',shapeProdToggleDxfOp,String(edge.id??''),String(type??''),EL_CHECKED)}><span>${esc(shapeEdgeOpShort(type))}</span></label>`;}).join('')}${shapeProdDxfParams(edge)}</div><div class='shape-prod-allow ${edge.allowance==null?'bad':''}'><b>${edge.allowance==null?'BLOCKED':edge.allowance?'+'+esc(dimIn16(edge.allowance)):'0″'}</b><small>${esc(edge.allowanceError||edge.ops.map(function(op){return op.type;}).join(' + ')||'No processing')}</small></div></div>`;}).join('')}`:''}</div>
    </div>`:''}
  </div>`;
}

/* ---------- Exact DXF Manufacturing Items ---------- */
function shapeProdDxfEdgeById(id){return ShapeModule.dxfEdges(sDraft).find(function(e){return e.id===id;})||null;}
/* Прямой сегмент как край метки: размер на скосе — вдоль или по прямой ↔ ↕, как у обычной фигуры (shapeMiBy; владелец,
   04.12.2026: «делали разные направления по горизонтали и вертикали, а для сегментов такое не работает»). Дуга — только вдоль. */
function shapeProdDxfMiEdge(edge){return edge&&edge.type==='line'&&edge.p1&&edge.p2?{start:edge.p1,end:edge.p2,len:edge.length}:null;}
function shapeProdNearestDxfEdge(x,y){
  /* По точкам кромки: у дуги расстояние идёт вдоль неё, а не по хорде. */
  var best=null;ShapeModule.dxfEdges(sDraft).forEach(function(e){var P=e.points||[e.p1,e.p2],run=0;for(var i=1;i<P.length;i++){var a=P[i-1],dx=P[i][0]-a[0],dy=P[i][1]-a[1],L2=dx*dx+dy*dy;if(!(L2>1e-12))continue;var t=((x-a[0])*dx+(y-a[1])*dy)/L2;t=Math.max(0,Math.min(1,t));var err=Math.hypot(x-(a[0]+dx*t),y-(a[1]+dy*t)),L=Math.sqrt(L2);if(!best||err<best.error)best={edgeId:e.id,distance:shapeSnapManufacturing16(Math.min(e.length,run+t*L)),error:err};run+=L;}});return best;
}
const __shapeProdManufacturingEdgePoint=shapeManufacturingEdgePoint;
shapeManufacturingEdgePoint=function(item,g){
  if(sDraft&&shapeIsDxfSource(sDraft)&&item&&item.edgeId){var p=ShapeModule.dxfManufacturingPoint(item,sDraft);if(!p)return null;return {x:p.point[0],y:p.point[1],edge:{edgeId:p.edge.id,start:p.edge.p1,end:p.edge.p2,len:p.edge.length},distance:p.distance};}
  return __shapeProdManufacturingEdgePoint(item,g);
};
const __shapeProdPlaceManufacturing=shapePlaceManufacturingFromEvent;
shapePlaceManufacturingFromEvent=function(ev,svg){
  if(!sManufacturingPlace||!sDraft||!shapeIsDxfSource(sDraft)||sManufacturingPlace.type==='hole')return __shapeProdPlaceManufacturing(ev,svg);
  var T=shapeProdDxfTransform();if(!T)return;var pt=svg.createSVGPoint(),M=svg.getScreenCTM();if(!M)return;pt.x=ev.clientX;pt.y=ev.clientY;pt=pt.matrixTransform(M.inverse());var glass=shapeInv(T,[pt.x,pt.y]),snap=shapeProdNearestDxfEdge(glass[0],glass[1]);if(!snap){alert('No valid DXF segment is available for this item.');return;}
  if(sManufacturingPlace.moveId){var moving=shapeManufacturingItems().find(function(v){return v.id===sManufacturingPlace.moveId;});if(moving){moving.edgeId=snap.edgeId;delete moving.edge;moving.distance=snap.distance;}}
  else{
    /* Модель из библиотеки — как у обычной формы: снимок имени и выреза, угловой — в ближний угол, библиотека закрывается
       (аудит 10.12.2026: у формы из DXF и 2D sketch метка вставала без модели). */
    var made=shapeNormalizeManufacturingItem({id:shapeNewEntityId('mi-'),type:sManufacturingPlace.type,note:'',edgeId:snap.edgeId,distance:snap.distance}),libRow=sManufacturingPlace.modelId&&typeof hardwareModelById==='function'&&hardwareModelById(sManufacturingPlace.modelId);
    shapeManufacturingItems().push(made);
    if(libRow){shapeHwApplyModel(made,libRow);shapeHwSnapCorner(made);sHwLib=null;}
  }
  if(!sManufacturingPlace.moveId)sMarksTop='';sManufacturingSelected=sManufacturingPlace.moveId||made&&made.id||null;sShapeFocusCard=sManufacturingSelected;sManufacturingPlace=null;render();
};
function shapeProdSetManufacturingSegment(id,edgeId){
  var item=shapeManufacturingItems().find(function(x){return x.id===id;}),edge=shapeProdDxfEdgeById(edgeId);if(!item||item.type==='hole'||!edge)return;item.edgeId=edgeId;delete item.edge;if((+item.distance||0)>edge.length)item.distance=shapeSnapManufacturing16(edge.length);render();
}
const __shapeProdSetManufacturingDistance=shapeSetManufacturingDistance;
shapeSetManufacturingDistance=function(id,value){
  var item=shapeManufacturingItems().find(function(x){return x.id===id;});
  if(item&&item.type!=='hole'&&item.edgeId&&sDraft&&shapeIsDxfSource(sDraft)){
    var parsed=fabParseDimStrict(value),edge=shapeProdDxfEdgeById(item.edgeId),me=shapeProdDxfMiEdge(edge),run=me?shapeMiRun(item,me):1;if(!parsed.ok||!edge){alert('Enter a valid distance in inches.');render();return;}var d=shapeSnapManufacturing16(parsed.v)/run;if(!isFinite(d)||d<-1e-9||d>edge.length+(run<1?1/32/run:1e-9)){alert('The distance must stay on the selected physical segment.');render();return;}
    /* Center и введённое число — отсчёт от начала отрезка (как в карточке у формы, shapeSetManufacturingDistance). */
    if(shapeMiRefIsMid(id)){var rec=shapeDimEntry(id,'e');delete rec.ref;shapeDimPrune(id,'e');}
    item.distance=shapeMiRefIsEnd(id)?Math.max(0,shapeSnapManufacturing16(edge.length-d)):shapeSnapManufacturing16(Math.max(0,Math.min(edge.length,d)));render();return;
  }
  return __shapeProdSetManufacturingDistance(id,value);
};
/* Отверстия DXF на чертеже (владелец, 18.10.2026). До 6 отверстий — как у
   обычной фигуры: у каждого своя цепочка от кромки и высоты. Больше — цепочки
   ложатся друг на друга («просто хлам»), «после 6 не показывай вообще размеры,
   чтобы никого не запутать»: кружки на своих местах, диаметр — одной строкой
   «12 × Ø 7/8» внутри стекла, как у обычной фигуры (shapeHoleLegendSvg). Раньше
   строка стояла в углу листа и ложилась на «1 unit» (22.12.2026).
   Размеры одного отверстия видны, когда оно выбрано («нажимаю на отверстие,
   хочу видеть размеры»), и на печати — если в карточке нажали Show. */
const SHAPE_DXF_HOLES_AS_SHAPE=6;
function shapeDxfQuietHoles(){
  if(!sDraft||!shapeIsDxfSource(sDraft))return [];
  var holes=(sDraft.manufacturingItems||[]).filter(function(x){return x.type==='hole';});
  return holes.reduce(function(n,h){return n+shapeHoleCenters(h).length;},0)>SHAPE_DXF_HOLES_AS_SHAPE?holes:[];
}
function shapeDxfQuietHole(id){return shapeDxfQuietHoles().some(function(h){return String(h.id)===String(id);});}
function shapeDxfHoleShown(id,axis){var r=((sDraft&&sDraft.drawingLayout)||{})[id+':'+axis];return !!(r&&r.show===true);}
const __shapeProdDimHidden=shapeFabDimHidden,__shapeProdDimToggle=shapeFabDimToggle;
shapeFabDimHidden=function(id,axis){return shapeDxfQuietHole(id)?!shapeDxfHoleShown(id,axis):__shapeProdDimHidden(id,axis);};
shapeFabDimToggle=function(id,axis){
  if(!shapeDxfQuietHole(id))return __shapeProdDimToggle(id,axis);
  var key=id+':'+axis,rec=shapeLayoutEntry(key);if(rec.show===true)delete rec.show;else{rec.show=true;delete rec.hide;}
  shapeLayoutPrune(key);refreshShapeEditor();
};
function shapeProdDxfHolesSvg(holes,T){
  if(!holes.length)return '';
  var plan=shapeHoleLabelPlan(holes),out='';
  holes.forEach(function(item){
    var d=fabParseDimStrict(item.diameter),dia=d.ok&&d.v>0?d.v:.75,px=shapeHoleCenters(item),r=Math.max(4,Math.min(14,dia*T.sc/2)),sel=item.id===sManufacturingSelected?' selected':'',letter=(plan.ids[item.id]||{}).letter;
    /* Подпись у каждого (Hole Ø labels → Each hole) и у одиночного диаметра — у самого отверстия. */
    var own=letter||(plan.ids[item.id]?'':(px.length>1?px.length+' × ':'')+'Ø '+shapeDrawingDim(dia)+(T.metric||T.inchMark?'″':''));
    out+=`<g class='shape-mi-marker hole${sel}' ${onActStop('click',shapeMiSelect,String(item.id??''))}>${px.map(function(c,i){var q=shapeAt(T,c);return `${sel&&shapeDimUi?`<circle class='pick' cx='${q[0]}' cy='${q[1]}' r='${r+4.5}'/>`:''}<circle cx='${q[0]}' cy='${q[1]}' r='${r}'/>`+(own&&!i?shapeAnnText(q[0]+r+4,q[1]-r-1,own,{size:13,weight:700,anchor:'start'}):'');}).join('')}</g>`;
  });
  var lines=(T.lines||[]).map(function(l){return `<line x1='${l.p[0]}' y1='${l.p[1]}' x2='${l.q[0]}' y2='${l.q[1]}'/>`;}).join('');
  var lay={layout:sDraft.drawingLayout||{},interactive:shapeDimUi,layoutSelected:shapeDimUi&&sLayoutEdit?sLayoutEdit.key:null,vw:T.vw},outline=T.px||(T.P||[]).map(function(p){return shapeAt(T,p);});
  return out+shapeHoleLegendSvg(plan,T,lay,out+lines,outline,T.blocks);
}
/* Размеры одного отверстия рисует обычная фигура: выбранного — на экране, с Show — и на печати. */
function shapeProdDxfHoleDims(source,T){
  var quiet=shapeDxfQuietHoles(),on={},pick=quiet.filter(function(h){
    var see=['h','v'].filter(function(a){return shapeDxfHoleShown(h.id,a)||shapeDimUi&&h.id===sManufacturingSelected;});on[h.id]=see;return see.length;});
  if(!pick.length)return '';
  var items=sDraft.manufacturingItems,layout=sDraft.drawingLayout,own=Object.assign({},layout);
  pick.forEach(function(h){['h','v'].forEach(function(a){var k=h.id+':'+a;if(on[h.id].indexOf(a)<0)own[k]=Object.assign({},own[k],{hide:true,auto:true});});});
  try{sDraft.manufacturingItems=pick;sDraft.drawingLayout=own;return __shapeProdManufacturingMarkers(source,Object.assign({},T,{quietHoles:true}));}finally{sDraft.manufacturingItems=items;if(layout)sDraft.drawingLayout=layout;else delete sDraft.drawingLayout;}
}
const __shapeProdManufacturingMarkers=shapeManufacturingMarkersSvg;
shapeManufacturingMarkersSvg=function(source,T){
  if(!sDraft||!shapeIsDxfSource(sDraft))return __shapeProdManufacturingMarkers(source,T);
  var items=shapeManufacturingItems();if(!items.length)return'';
  /* До 6 отверстий — рисунок обычной фигуры (владелец, 18.10: «как в обычной
     нашей фигуре с отверстиями»), больше — без размеров (shapeProdDxfHolesSvg).
     Фурнитура на прямой кромке — тоже как у обычной: размер стрелкой от угла до
     центра (03.12.2026: «куда делись отступы от края до центра клемы?»); на дуге
     угла нет — подпись с отрезком. */
  var holes=items.filter(function(item){return item.type==='hole';}),holesSvg='',centers=holes.reduce(function(n,item){return n+shapeHoleCenters(item).length;},0),
      onEdge=items.filter(function(item){return item.type!=='hole'&&shapeDxfItemSide(item,sDraft);}),drawn=(centers>SHAPE_DXF_HOLES_AS_SHAPE?[]:holes).concat(onEdge.map(function(item){return Object.assign({},item,{edge:shapeDxfItemSide(item,sDraft)});}));
  if(centers>SHAPE_DXF_HOLES_AS_SHAPE)holesSvg=shapeProdDxfHolesSvg(holes,T)+shapeProdDxfHoleDims(source,T);
  if(drawn.length){var all=sDraft.manufacturingItems;try{sDraft.manufacturingItems=drawn;holesSvg+=__shapeProdManufacturingMarkers(source,T);}finally{sDraft.manufacturingItems=all;}}
  return shapeDimArrowDefs()+holesSvg+items.filter(function(item){return item.type!=='hole'&&onEdge.indexOf(item)<0;}).map(function(item,i){
    var chosen=item.id===sManufacturingSelected,selected=chosen?' selected':'',label=shapeMarkDrawingLabel(item);
    var pt=shapeManufacturingEdgePoint(item,{P:T.P,b:T.b});if(!pt)return'';var e=pt.edge,q=shapeAt(T,[pt.x,pt.y]),x=q[0],y=q[1],q1=shapeAt(T,e.start),q2=shapeAt(T,e.end),ang=Math.atan2(q2[1]-q1[1],q2[0]-q1[0])*180/Math.PI,inw=item.type==='clamp'&&!item.cutoutId?shapeMiInward((T.P||[]).map(function(p){return shapeAt(T,p);}),x,y,q1,q2):[0,0],mark=item.type==='clamp'?`<g transform='translate(${x} ${y}) translate(${inw[0]*13} ${inw[1]*13}) rotate(${ang})'><rect x='-13' y='-13' width='26' height='26' rx='3'/><path d='M -5 -10 V 10 M 5 -10 V 10'/></g>`:`<g transform='translate(${x} ${y}) rotate(${ang})'><rect x='-16' y='-10' width='32' height='20' rx='3'/><line x1='0' y1='-10' x2='0' y2='10'/></g>`;return `<g class='shape-mi-marker ${item.type}${selected}' ${onActStop('click',shapeMiCardSet,String(item.id??''))}>${item.cut?shapeHwItemCutSvg(item,T,pt,function(q){return shapeAt(T,q);}):mark}<text data-raw x='${x+20}' y='${y-16}'>${esc(label+' · '+item.edgeId+' @ '+shapeDrawingDim16(shapeMiShownDistance(item,pt.edge&&pt.edge.len)))}</text></g>`;
  }).join('');
};
/* Список меток для фигуры из DXF. Отличие одно: метка привязана к конкретному
   физическому сегменту файла (SEG), а не к стороне габарита. Оболочка категории
   Cutout общая — она живёт в sales-shape-ui и здесь не дублируется. */
const __shapeProdMarksBody=shapeMarksBodyHTML;
shapeMarksBodyHTML=function(){
  if(!sDraft||!shapeIsDxfSource(sDraft))return __shapeProdMarksBody();
  /* Неподтверждённые отверстия — строкой рамки Found in the drawing; карточка — только у выбранного на чертеже. */
  var asked=shapeManufacturingItems().some(function(o){return o.ask;}),items=shapeManufacturingItems().filter(function(o){return !o.ask||o.id===sManufacturingSelected;}),placing=sManufacturingPlace,edges=ShapeModule.dxfEdges(sDraft);
  var body=shapeMarksToolbarHTML('Hardware binds to an exact physical SEG. Hole keeps coordinate references.');
  if(placing)body+=`<div class='shape-mi-place'><b>${placing.moveId?'Move':'Add'}: ${placing.type==='hole'?esc(shapeHoleName({count:placing.holeCount,row:placing.row})):raw(shapeManufacturingItemTitle(placing.type))}</b><span>${placing.type==='hole'?'Click the first center inside the glass.':'Click near the exact DXF segment.'}</span><button class='sm' ${onAct('click',shapeCancelManufacturingPlacement)}>Cancel</button></div>`;
  /* Новый — первым и открыт, как у обычной формы (11.12.2026); только показ. */
  var list=`<div class='shape-mi-list'>${items.length?items.slice().reverse().map(function(item){
    var expanded=item.id===sManufacturingSelected,summary='',fields='';
    if(item.type==='hole'){
      var d=fabParseDimStrict(item.diameter),pos=shapeManufacturingHolePosition(item,shapeManufacturingGeometry())||{hRef:'left',vRef:'bottom',hDistance:0,vDistance:0},count=shapeHoleCount(item);
      var pair=shapeHoleIsRow(item)?(count>2?' · '+count+' in a row':'')+' · C-C '+shapeDim16(shapeHoleSpacing(item))+' · '+(shapeHoleAxis(item)==='vertical'?'Vertical':'Horizontal'):shapeHoleIsTriple(item)?' · V C-C '+shapeDim16(shapeHoleTripleVSpacing(item))+' · H C-C '+shapeDim16(shapeHoleTripleHSpacing(item))+' · '+(shapeHoleTripleDirection(item)==='left'?'Left':'Right'):'';
      summary='Ø '+(d&&d.ok?dimIn16(d.v):item.diameter)+pair+' · '+shapeManufacturingEdgeLabel(pos.hRef)+' '+shapeDim16(pos.hDistance)+' · '+shapeManufacturingEdgeLabel(pos.vRef)+' '+shapeDim16(pos.vDistance);
      fields=shapeHolePairFieldsHTML(item)+`<div class='shape-mi-hole-position-grid'><div class='shape-mi-axis-card'><label>Horizontal reference<select ${onAct('change',shapeSetManufacturingHoleReference,String(item.id??''),'h',EL_VALUE)}>${shapeRefOptionsHTML('h',pos.hRef)}</select></label><label>${count>1?'Distance to first center':'Distance to center'}<input value='${esc(shapeFrac16(pos.hDistance))}' ${onAct('change',shapeSetManufacturingHoleDistance,String(item.id??''),'h',EL_VALUE)}></label><div class='shape-ref-pick-row'>${shapeRefPickHTML(String(item.id??''),'h',pos)}</div></div><div class='shape-mi-axis-card'><label>Vertical reference<select ${onAct('change',shapeSetManufacturingHoleReference,String(item.id??''),'v',EL_VALUE)}>${shapeRefOptionsHTML('v',pos.vRef)}</select></label><label>${count>1?'Distance to first center':'Distance to center'}<input value='${esc(shapeFrac16(pos.vDistance))}' ${onAct('change',shapeSetManufacturingHoleDistance,String(item.id??''),'v',EL_VALUE)}></label><div class='shape-ref-pick-row'>${shapeRefPickHTML(String(item.id??''),'v',pos)}</div></div></div><label>Diameter<input id='mi_d_${esc(item.id)}' value='${esc(item.diameter)}' ${onAct('input',shapeSetManufacturingField,String(item.id??''),'diameter',EL_VALUE)} ${onAct('change',render)}></label>`+shapeDimControlsHTML(item.id,[{key:'h',label:'Horizontal'},{key:'v',label:'Vertical'}].concat(shapeHoleIsRow(item)?[{key:'c',label:'C-C'}]:shapeHoleIsTriple(item)?[{key:'cv',label:'Vertical C-C'},{key:'ch',label:'Horizontal C-C'}]:[]));
    }else{
      var edge=shapeProdDxfEdgeById(item.edgeId),len=edge?edge.length:0,me=shapeProdDxfMiEdge(edge),by=me?shapeMiBy(item,me):'',run=me?shapeMiRun(item,me):1,max=edge?shapeDim16(len*run):'—';
      var fromEnd=shapeMiRefIsEnd(item.id),shown=shapeMiShownDistance(item,len,run);
      summary=(item.edgeId||'Missing SEG')+' · '+shapeDim16(shown)+(by?by==='h'?' ↔':' ↕':'')+(shapeMiRefIsMid(item.id)?' centered · from segment start':' to center from segment '+(fromEnd?'end':'start'));
      var byHTML=me&&shapeMiEdgeSlanted(me)?`<label>Measure<select ${onAct('change',shapeSetDimBy,String(item.id??''),EL_VALUE)}>${[['','Along the edge'],['h','Horizontal ↔'],['v','Vertical ↕']].map(function(o){return `<option value='${o[0]}' ${by===o[0]?'selected':''}>${o[1]}</option>`;}).join('')}</select></label>`:'';
      fields=shapeMarkModelFieldHTML(item)+`<div class='shape-mi-hole-position-grid'>
        <div class='shape-mi-axis-card'><label>Physical segment<select ${onAct('change',shapeProdSetManufacturingSegment,String(item.id??''),EL_VALUE)}>${edges.map(function(x){return `<option value='${esc(x.id)}' ${item.edgeId===x.id?'selected':''}>${esc(x.id.toUpperCase())} · ${esc(dimIn16(x.length))}</option>`;}).join('')}</select><small>Exact finished DXF segment</small></label></div>
        <div class='shape-mi-axis-card'><label>Measured from<select ${onAct('change',shapeSetDimRef,String(item.id??''),'e',EL_VALUE)}><option value='start' ${shapeMiRef(item.id)==='start'?'selected':''}>Segment start</option><option value='mid' ${shapeMiRef(item.id)==='mid'?'selected':''}>Segment middle</option><option value='end' ${shapeMiRef(item.id)==='end'?'selected':''}>Segment end</option></select></label>${byHTML}<label>Distance to center<input value='${esc(shapeFrac16(shown))}' ${onAct('change',shapeSetManufacturingDistance,String(item.id??''),EL_VALUE)}><small>Segment length ${esc(max)} · 1/16″</small></label></div>
      </div>`;
    }
    return `<div class='shape-mi-card${expanded?' selected expanded':''}' data-mi-card='${esc(item.id)}'><div class='shape-mi-card-head'><button type='button' class='shape-mi-card-toggle' ${onAct('click',shapeMiCardSet,expanded?null:String(item.id??''))}><span class='shape-mi-kind ${esc(item.type)}'>${esc(shapeManufacturingShort(item.type,item))}</span><span><b>${shapeMarkTitleHTML(item)}</b><small>${shapeCutFlagHTML(false)}<span data-raw>${esc(summary)}</span></small></span><i>${expanded?'−':'+'}</i></button>${shapeCardDeleteHTML(shapeRemoveManufacturingItem,String(item.id??''))}</div>${expanded?`<div class='shape-mi-card-body'>${fields}<label>Note<input data-raw value='${esc(item.note||'')}' ${onAct('input',shapeSetManufacturingField,String(item.id??''),'note',EL_VALUE)}></label><div class='shape-mi-actions'><button class='sm' ${onAct('click',shapeMoveManufacturingItem,String(item.id??''))}>Pick on drawing</button></div></div>`:''}</div>`;
  }).join(''):(asked||shapeStampFeatures().length||shapeSurfaceMarkFeatures().length?'':'<div class="empty compact">No manufacturing items yet</div>')}</div>`;
  body+=shapeMarkListsHTML(list,shapeManufacturingGeometry());
  return body;
};

/* ---------- DXF Cutting preview ----------
   Рамка вкладки Cutting DXF — по объединению готового контура, контура реза
   и safety border, чтобы бордер не обрезался. Production Drawing рисуется
   ниже своим чертежом, как у обычной формы. */
function shapeProdDxfFrame(){
  var T=shapeDxfPreviewTransform(sDraft&&sDraft.source);if(!T)return null;
  var all=T.P.slice(),plan=ShapeModule.dxfCuttingPlan(shapeCutDef());
  if(plan&&plan.valid)all=all.concat(plan.points||[]).concat(shapeBorderFramePoints(plan)||[]);
  var ub=fabEdgeBounds(all),UW=Math.max(.001,ub.maxX-ub.minX),UH=Math.max(.001,ub.maxY-ub.minY);
  var vw=T.vw,vh=T.vh,padL=88,padR=88,padT=62,padB=72;
  var sc=Math.min((vw-padL-padR)/UW,(vh-padT-padB)/UH),uw=UW*sc,uh=UH*sc;
  var ux=padL+(vw-padL-padR-uw)/2,uy=padT+(vh-padT-padB-uh)/2;
  var X=function(x){return ux+(x-ub.minX)*sc;},Y=function(y){return uy+uh-(y-ub.minY)*sc;};
  return {P:T.P,b:T.b,W:T.W,H:T.H,vw:vw,vh:vh,sc:sc,X:X,Y:Y,plan:plan,
    x0:X(T.b.minX),y0:Y(T.b.maxY),dw:T.W*sc,dh:T.H*sc};
}
/* Production Drawing формы из DXF — тот же чертёж, что у обычной формы
   (владелец, 25.11.2026: «для DXF строило такой же чертёж, как для обычного,
   и опция с мм работала»). Рисует его контурный слой листа стекла
   (shapeLiteSheetSvg): длина каждой кромки файла, углы, габарит, отступ
   вершины; в мм — мм и дюймы серым. Метки, штамп, фрит и клик для
   установки — поверх, в той же рамке: раньше экран рисовал в одном
   масштабе, а клик пересчитывался по другому, и метки «плыли». */
function shapeProdDxfDrawExtra(){
  if(!sDraft||!shapeIsDxfSource(sDraft))return null;
  var source=shapeNormalizeSource(sDraft.source),pts=source.preview.points||[];if(pts.length<3)return null;
  var line=sEdgeLite==null?shapeBridgeLine():null,step=line?salesShapeStepInfo(sDraft,line,salesSheetOrder()):null;
  return {lite:{points:pts,stepped:!!(step&&step.step),notes:source.sketch?shapeLayNotes(shapeSketchNotes(source.sketch,sDraft),source):[],edgeIds:ShapeModule.dxfPointEdgeIds(sDraft),units:sMetricDetail?'mm':'in',index:'dxf',label:'',apex:true}};
}
/* Чертёж нужен и тогда, когда рез заблокирован (например, кромка без
   правила припуска): готовая форма от этого не меняется. */
function shapeProdDxfDrawResult(){
  var pr=shapeDraftProduction();
  if(!pr||!pr.sourceValid||!(pr.points||[]).length)return null;
  return pr.valid?pr:Object.assign({},pr,{valid:true});
}
function shapeProdDxfTransform(){
  var r=shapeProdDxfDrawResult(),x=shapeProdDxfDrawExtra();
  return r&&x?shapeDrawnPreviewTransform(r,x):null;
}
/* Обработка кромки подписью внутри контура (снаружи стоит длина кромки) и,
   на экране, клик по кромке — выбрать её в Edge processing. */
function shapeProdDxfEdgesSvg(T,interactive){
  var P=T.P,ccw=fabSignedArea(P)>=0,out='';
  shapeProdDxfGroups().forEach(function(g){
    var pts=g.points||[g.p1,g.p2],px=pts.map(function(p){return shapeAt(T,p);}),d=px.map(function(q,i){return (i?'L':'M')+q[0].toFixed(2)+' '+q[1].toFixed(2);}).join(' ');
    if(interactive){
      if(g.id===shapeProdSelectedEdgeId)out+=`<path class='shape-prod-edge-line selected' d='${d}'/>`;
      /* Идёт установка метки — клик по самой линии ставит её, а не выбирает кромку. */
      if(!sManufacturingPlace)out+=`<path class='shape-prod-edge-hit' d='${d}' ${onActStop('click',shapeProdSetDxfEdge,String(g.id??''))}><title>${esc(g.id.toUpperCase())}</title></path>`;
    }
    if(!g.ops.length)return;
    var m=shapeAt(T,ShapeModule.dxfEdgePointAt(g,g.length/2)),a=px[0],b=px[px.length-1],dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy)||1;
    var nx=(ccw?dy:-dy)/L,ny=(ccw?-dx:dx)/L,x=m[0]+nx*18,y=m[1]+ny*18;
    var ang=Math.atan2(dy,dx)*180/Math.PI;if(ang>90)ang-=180;if(ang<=-90)ang+=180;
    /* Место — из плана листа: обработка не закрывает чисел, углов и меток (shapeSlopeDxfOps). */
    var spot=T.plan&&T.plan.op[g.id];if(spot){x=spot.x;y=spot.y;ang=spot.ang*180/Math.PI;}
    out+=`<text class='shape-prod-edge-ops' x='${x.toFixed(1)}' y='${y.toFixed(1)}' text-anchor='middle' dominant-baseline='middle' font-size='11' font-weight='700' fill='#344054' stroke='#fff' stroke-width='4' paint-order='stroke fill' transform='rotate(${ang.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})'>${esc(g.ops.map(shapeOpText).join(' + '))}</text>`;
  });
  return out;
}
function shapeProdDxfDrawingSvg(interactive,sheet,noStep){
  var r=shapeProdDxfDrawResult(),x=shapeProdDxfDrawExtra();if(!r||!x)return '';
  if(sheet)x.sheet=true;
  if(noStep)x.noStep=true;
  var svg=shapeDrawnProductionSvg(r,interactive,x),T=shapeDrawnPreviewTransform(r,x);if(!T)return svg;
  var at=svg.lastIndexOf('</svg>');
  return at<0?svg:svg.slice(0,at)+shapeProdDxfEdgesSvg(T,interactive)+svg.slice(at);
}
function shapeProdDxfProductionSvg(){
  var svg=shapeProdDxfDrawingSvg(true,false);if(!svg)return `<div class='module-invalid'>DXF preview unavailable</div>`;
  /* Без своей карточки: окно подгоняет чертёж так же, как у обычной формы
     (shapeFitPreview). */
  /* Подсказка постановки — в панели слева («Add: Hinge · Click near …»); здесь она вставала перед чертежом и сдвигала его
     (владелец, 10.12.2026: «экран как-то прыгнул»). */
  return svg;
}
function shapeProdDxfCuttingSvg(){
  var plan=ShapeModule.dxfCuttingPlan(shapeCutDef());if(!plan.valid)return `<div class='shape-prod-cut-block'><b>CUTTING BLOCKED</b><span>${esc(plan.error||'Invalid cutting input.')}</span></div>`;
  var T=shapeProdDxfFrame();if(!T)return `<div class='module-invalid'>DXF preview unavailable</div>`;
  var finished=plan.finishedPoints,cut=plan.points,vw=T.vw,vh=T.vh,X=T.X,Y=T.Y,path=function(P){return P.map(function(q,i){return (i?'L':'M')+X(q[0]).toFixed(2)+' '+Y(q[1]).toFixed(2);}).join(' ')+' Z';},cb=fabEdgeBounds(cut);
  return `<div class='shape-prod-machine-card'><div class='shape-prod-machine-head'><b>MACHINE CUTTING CONTOUR</b><span>Orange = exported cutting geometry · gray dashed = finished reference · amber dashed = safety border (nesting clearance, never cut)</span></div><svg viewBox='0 0 ${vw} ${vh}'><path d='${path(finished)}' class='shape-prod-finished-ref'/><path d='${path(cut)}' class='shape-prod-cutting-main'/>${shapeBorderOverlaySvg(plan,X,Y)}</svg><div class='shape-prod-machine-kpi'><span>CUT WIDTH <b>${esc(dimIn16(cb.maxX-cb.minX))}</b></span><span>CUT HEIGHT <b>${esc(dimIn16(cb.maxY-cb.minY))}</b></span></div></div>`;
}
const __shapeProdPreviewMarkup=shapePreviewMarkup;
shapePreviewMarkup=function(r){if(sDraft&&shapeIsDxfSource(sDraft))return sView==='cutting'?shapeProdDxfCuttingSvg():shapeProdDxfProductionSvg();return __shapeProdPreviewMarkup(r);};
const __shapeProdDerivedHTML=shapeDerivedHTML;
shapeDerivedHTML=function(r){
  if(!sDraft||!shapeIsDxfSource(sDraft))return __shapeProdDerivedHTML(r);
  var pr=shapeDraftProduction();
  if(!pr.sourceValid){var errors=pr.errors&&pr.errors.length?pr.errors:[pr.reason||'Invalid DXF source'];return `<div class='validation-box badbox'><b>Invalid ${shapeSourceName(sDraft)}</b>${errors.map(function(x){return `<div>${esc(x)}</div>`;}).join('')}</div>`;}
  if(!pr.valid){var errs=pr.errors&&pr.errors.length?pr.errors:[pr.reason||'Invalid production input'];return `<div class='smart-kpis'><div><span>Finished</span><b>${esc(dimIn16(pr.width))} × ${esc(dimIn16(pr.height))}</b></div><div><span>Thickness</span><b>${esc(String(shapeThicknessMm(sDraft)))} mm</b></div></div><div class='validation-box badbox'><b>Cutting blocked</b>${errs.map(function(x){return `<div>${esc(x)}</div>`;}).join('')}</div>`;}
  var req=pr.requirements||[],cutFields=sView==='cutting'?shapeProdBorderField()+shapeProdAllowanceField():'',warns=(pr.warns||[]).concat(pr.cutting.warnings||[]);return (warns.length?`<div class='validation-box warnbox'>${warns.map(function(x){return `<div>${esc(x)}</div>`;}).join('')}</div>`:'')+`<div class='smart-kpis'><div><span>Finished</span><b>${esc(dimIn16(pr.width))} × ${esc(dimIn16(pr.height))}</b></div><div><span>Thickness</span><b>${esc(String(shapeThicknessMm(sDraft)))} mm</b></div><div><span>Cut size</span><b>${esc(dimIn16(pr.cutting.width))} × ${esc(dimIn16(pr.cutting.height))}</b></div><div><span>Perimeter</span><b>${esc(dimIn16(pr.perimeter))}</b></div>${pr.cutting.safetyBorder&&pr.cutting.safetyBorder.applies?`<div><span>Safety Border</span><b>${esc(dimIn16(pr.cutting.safetyBorder.value))} · ${esc(pr.cutting.safetyBorder.state)}</b></div>`:''}${shapeNotchCutHTML(pr.cutting)}</div>${cutFields}<div class='shape-requirements ${req.length?'':'empty'}'><b>Production requirements</b>${req.length?shapeRequirementRows(req).map(function(q){return `<span><i>${esc(q.stationClass)}</i> ${esc(q.label)}${q.n>1?' × '+q.n:''}</span>`;}).join(''):'<span>No additional operations</span>'}</div><div class='validation-box okbox'>Finished DXF, edge processing and Cutting geometry are synchronized · ${esc(pr.fingerprint)}</div>`;
};

function shapeProdDownloadDxf(kind,cuts,lite){
  if(kind==='finished'&&!cuts&&typeof shapeHwDxfCuts==='function'&&shapeHwDxfCuts())return shapeHwDxfOpen('prod',lite);
  var pr=shapeDraftProduction();if(!pr.valid)return alert(pr.reason||'Cutting is blocked.');var base=shapeSafeFileName((sDraft.name||'Shape')+'_R'+(sDraft.revision||0));
  if(kind==='dxf'){var cf=shapeMirrorDxfFile(ShapeModule.genericDxf(pr),base,lite);return shapeDownload(cf.text,'application/dxf',cf.base+'_cutting.dxf');}
  if(kind==='finished'){var hw=cuts==='with'?shapeHwGlassCuts((pr.cutting&&pr.cutting.finishedPoints)||pr.points,((pr.featureGeometry||{}).cutouts||[]).map(function(x){return x.points;})):null;if(hw&&hw.error)return alert(hw.error);return (function(){var ff=shapeMirrorDxfFile(ShapeModule.finishedDxf(pr,hw),base,lite);return shapeDownload(ff.text,'application/dxf',ff.base+(hw?'_finished_cutouts.dxf':'_finished.dxf'));})();}
  if(kind==='check')return shapeDownload(ShapeModule.checkDxf(pr),'application/dxf',base+'_check.dxf');
  if(kind==='json')return shapeDownload(JSON.stringify(ShapeModule.machinePayload(pr),null,2),'application/json',base+'_machine.json');
  var plan=pr.cutting,P=plan.points,b=fabEdgeBounds(P),pad=Math.max(.25,Math.max(plan.width,plan.height)*.03),pts=P.map(function(p){return (p[0]-b.minX+pad)+','+(b.maxY-p[1]+pad);}).join(' '),svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${plan.width+2*pad} ${plan.height+2*pad}"><polygon points="${pts}" fill="none" stroke="black"/></svg>`;shapeDownload(svg,'image/svg+xml',base+'_cutting.svg');
}
const __shapeProdArtifacts=shapeArtifacts;
shapeArtifacts=function(r){
  if(!sDraft||!shapeIsDxfSource(sDraft))return __shapeProdArtifacts(r);
  var pr=shapeDraftProduction();
  if(!pr.valid)return `<div class='shape-artifacts dxf-source'><b>Machine export blocked</b><span>${esc(pr.reason||'Fix the production input first.')}</span></div>`;
  if(sView!=='cutting')return `<div class='shape-artifacts'><b>Finished drawing</b><button ${onAct('click',shapeProdDownloadDxf,'finished')}>Finished DXF</button>${shapeMirrorDxfButtons(shapeProdDownloadDxf,'finished','Finished DXF')}<small>Finished DXF — the finished part: contour, holes and cutouts, no allowance. Origin at the lower-left corner of the finished contour.</small></div>`;
  return `<div class='shape-artifacts'><b>Machine cutting files</b><button ${onAct('click',shapeProdDownloadDxf,'dxf')}>Cutting DXF</button>${shapeMirrorDxfButtons(shapeProdDownloadDxf,'dxf','Cutting DXF')}<button ${onAct('click',shapeProdDownloadDxf,'check')}>Check DXF</button><button ${onAct('click',shapeProdDownloadDxf,'json')}>Machine JSON</button><button ${onAct('click',shapeProdDownloadDxf,'svg')}>Cutting SVG</button><small>Cutting DXF — the cut line only, layer CUT_OUTER: this is the machine file. Check DXF — for verification, layers FINISHED_OUTER, CUT_OUTER, SAFETY_BORDER and REFERENCE in one origin; do not send it to the machine.</small></div>`;
};

/* ---------- Final approved editor order ---------- */
shapeForm=function(){
  /* Полный render() строит окно из фигуры как она есть: отложенная пересборка чертежа (shapeRefreshSoon) больше не нужна —
     иначе она пришла бы после и заменила чертёж уже под следующим действием. */
  sShapeRefreshQueued=false;
  shapeProdStripStaleSegments();shapeCenterSync();setTimeout(function(){shapeMarkFields();shapeFitPreview();},0);
  var r=shapeDraftResult(),external=shapeIsDxfSource(sDraft),geo=external?{ok:false,points:[],edges:[],vertices:[]}:shapeDraftGeometry();
  var designer=external
    ? `<div class='shape-prod-external-note'>${shapeIsSketch(sDraft)?'2D sketch is the <b>FINISHED</b> contour.':'DXF is the <b>FINISHED</b> contour. Geometry is read-only; processing remains editable.'}</div>${shapeLiteSplitEditor()}${shapeProdDxfEdgeProcessing()}`
    : `${sDraft.type==='smart'?shapeSmartControls():shapeGenericControls()}${shapeLiteSplitEditor()}${shapeEdgeworkEditor()}`;
  /* Раскладка — изготовление, а не геометрия: живёт во Fabrication
     (владелец, 27.09.2026: «ему в дизайне шейпа не место»). */
  var muntinOn=!!(sDraft.muntin&&sDraft.muntin.enabled);
  var controls=sWorkspaceTab==='cutout'?shapeCutoutEditor(geo,true)+(typeof shapeMuntinEditor==='function'?shapeMuntinEditor():''):shapeProdMasterFields()+designer;
  var cutoutCount=shapeCutoutItemCount()+(muntinOn?1:0);
  var workspaceTabs=`<div class='shape-workspace-tabs' role='tablist' aria-label='Shape workflow'><button type='button' role='tab' aria-selected='${sWorkspaceTab==='designer'}' class='${sWorkspaceTab==='designer'?'on':''}' ${onAct('click',setShapeWorkspaceTab,'designer')}><span>1</span><b>Shape Designer</b><small>Geometry · Lites · Edge processing</small></button><button type='button' role='tab' aria-selected='${sWorkspaceTab==='cutout'}' class='${sWorkspaceTab==='cutout'?'on':''}' ${onAct('click',setShapeWorkspaceTab,'cutout')}><span>2</span><b>Fabrication</b><small>Hole · Hardware · Muntin · Stamp · Sandblast · Cut shape</small>${cutoutCount?`<i>${cutoutCount}</i>`:''}</button></div>`;
  var tabs=external
    ? `<div class='shape-view-tabs'><button data-shape-view='production' class='${sView!=='cutting'?'on':''}' ${onAct('click',setShapeView,'production')}>Production Drawing</button><button data-shape-view='cutting' class='${sView==='cutting'?'on':''}' ${onAct('click',setShapeView,'cutting')}>${shapeIsSketch(sDraft)?'Cutting Shape':'Cutting DXF'}</button>${shapeDrawSetButton(sView==='cutting')}${shapePrintButtonHTML()}</div>`
    : `<div class='shape-view-tabs'><button data-shape-view='production' class='${sView!=='cutting'?'on':''}' ${onAct('click',setShapeView,'production')}>Production Drawing</button><button data-shape-view='cutting' class='${sView==='cutting'?'on':''}' ${onAct('click',setShapeView,'cutting')}>Cutting Shape</button>${shapeDrawSetButton(sView==='cutting')}${shapePrintButtonHTML()}</div>`;
  return `<div class='module-editor shape-workspace-editor' id='shapeEditorRoot'>${shapeLiteBanner()}<div class='shape-workspace-toolbar'><div class='shape-workspace-identity'><b>${typeof salesBridge!=='undefined'&&salesBridge&&salesBridge.recutId?'Recut drawing':sEdit==='new'?'New Production Shape':'Edit Production Shape'}</b><span data-raw>${esc(sDraft.name||shapePresetInfo(sDraft.type).label)}</span></div><span class='sp'></span><div class='shape-workspace-actions'><button ${onAct('click',cancelShapeEdit)}>Cancel</button><button class='pri' ${onAct('click',saveShape)}>Save revision</button></div></div><div class='err' id='e_shape'></div><div class='shape-editor-layout'><div class='shape-workspace-left'>${workspaceTabs}<div class='shape-controls' data-keep-scroll='shape-controls:${sShapeOpenSeq}:${sWorkspaceTab}'>${controls}</div></div><div class='shape-preview-side'>${tabs}<div id='shapeHiddenMetricControls'>${shapeMetricHiddenControlsHTML(r)}</div><div id='shapeLivePreview' class='shape-drawing-preview gf-light'>${shapePreviewMarkup(r)}</div><div id='shapeLiveDerived'>${shapeDerivedHTML(r)}</div>${shapeArtifacts(r)}</div></div>${shapeHwModalHTML()}</div>`;
};
