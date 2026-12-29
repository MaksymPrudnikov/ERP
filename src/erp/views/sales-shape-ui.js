/* =====================================================================
   view/sales/shape-ui · schema-v2
   Полный редактор finished geometry, features, edgework и cutting output.
   Геометрия и экспорт принадлежат modules/shape/*; экран только редактирует.
   Таблица сторон A B C D и углы Smart Shape — erp/views/shape-edge-matrix-ui; «Lites of the unit» — shape-lites-ui;
   секция «Muntin bar» — shape-muntin-ui, раскладка на чертеже — shape-muntin-drawing-ui; «Edge processing» — shape-edgework-ui;
   поля Parallelogram, Triangle, Polygon, Raked и Custom — shape-presets-ui; сдвиг подписей и штампа — shape-label-layout-ui;
   отсчёт меток Fabrication от кромок и отверстия — shape-mark-position-ui; размеры меток и
   Center — shape-mark-dims-ui; кромки для фурнитуры — shape-hw-edges-ui;
   размерные линии — shape-dim-chain-ui; метки на чертеже — shape-mark-drawing-ui;
   карточки Fabrication и сводка Services — shape-mark-cards-ui;
   вырез, радиус, штамп, Sandblast и категория Fabrication — shape-features-ui; правка размеров фигуры и
   обёртка shapeGeometryEdit — shape-geometry-ui.
   IN : фигура строки (DB.shapeDef), модули modules/shape/*
   OUT: окно Shape (viewShapeSkill, sEdit); сохранённая фигура — DB.shapeDef; refreshShapeEditor — пересборка чертежа
        (после клика мышью на чертеже — следующим кадром: shapeRefreshSoon, sShapeRefreshQueued)
   ===================================================================== */

/* sShapeOpenSeq — номер открытия редактора: прокрутка панели держится внутри одной фигуры и одной вкладки, а не между ними. */
let sShapeOpenSeq=0;
let sEdit=null,sDraft=null,sView='setup',sWorkspaceTab='designer',sEdgeworkOpen=false,sFeaturesOpen=false,sFeatureExpandedId=null,sSourceOpen=false,sManufacturingOpen=false,sManufacturingPlace=null,sManufacturingSelected=null;
/* Начатая форма: новая версия ERP не перезагружает вкладку сама (erp/storage). */
(window.STORAGE_UNSAVED=window.STORAGE_UNSAVED||[]).push(()=>sEdit!==null);
/* Карточка, у которой открыт ввод своей модели. Состояние экрана, а не
   данных: пока имя не вписано, «своя модель» и «модель не выбрана» выглядят
   в записи одинаково — у обеих пустые id и имя. */
let sManufacturingCustomId=null;
/* Размер, у которого открыта панель управления прямо на чертеже. */
let sDimEdit=null,sMetricDimEdit=null;
/* Редко используемый метрический слой: включён ли он — состояние экрана, а
   раскладка его подписей живёт в форме (drawingLayout, ключи mm:…), как у
   дюймов. Старые сдвиги −/+ этого браузера (sMetricOffsets) читаются только
   для дюймов — shapeLayoutAdoptLegacy переносит их в форму. */
var SHAPE_METRIC_STORAGE_KEY='glass_erp_shape_metric_detail',SHAPE_METRIC_OFFSETS_STORAGE_KEY='glass_erp_shape_metric_offsets_v1',sMetricDetail=false,sMetricOffsets={};
try{var metricStored=JSON.parse(localStorage.getItem(SHAPE_METRIC_OFFSETS_STORAGE_KEY)||'{}');if(metricStored&&typeof metricStored==='object')sMetricOffsets=metricStored;}catch(e){}
function setShapeMetricDetail(value){
  sMetricDetail=!!value;sMetricDimEdit=null;
  try{localStorage.setItem(SHAPE_METRIC_STORAGE_KEY,sMetricDetail?'1':'0');}catch(e){}
  render();
}
function toggleShapeMetricDetail(){setShapeMetricDetail(!sMetricDetail);}
/* Единицы на экране (⚙ → On screen; владелец, 23.12.2026: «оба вида, три положения на выбор» вместо кнопки Metric detail):
   in, mm или both — дюймы и под ними мм. Пусто — как у самого чертежа (строки Units и Second units). В фигуре не хранится: Shape
   открывается в единицах чертежа; этот компьютер печатает в выбранных, PDF клиенту — всегда в единицах чертежа. */
var sShapeUnits='',SHAPE_UNIT_VIEWS=[['in','in'],['mm','mm'],['both','in + mm']];
function shapeUnitsStyle(own){
  if(!sShapeUnits)return own;
  var mm=sShapeUnits==='mm';return Object.assign({},own||{},{units:mm?'mm':drawStyle().units==='in'?'in':'in16',alt:sShapeUnits==='both'?'mm':'none'});
}
function shapeUnitsNow(own){var st=drawStyle(undefined,shapeUnitsStyle(own)),mm=st.units==='mm';return mm?st.alt?'':'mm':st.alt==='mm'?'both':st.alt?'':'in';}
function setShapeUnits(v){sShapeUnits='';if(shapeUnitsNow(sDraft&&sDraft.drawingStyle)!==v)sShapeUnits=v;sMetricDimEdit=null;render();}
function shapeUnitsRow(disabled){
  var now=shapeUnitsNow(sDraft&&sDraft.drawingStyle);
  return `<div class="shape-draw-row"><span>Show in</span><div class="shape-draw-seg" data-shape-units>${SHAPE_UNIT_VIEWS.map(function(u){
    return `<button type="button" class="${now===u[0]?'on':''}" aria-pressed="${now===u[0]}" ${disabled?'disabled':''} ${onAct('click',setShapeUnits,u[0])}>${u[1]}</button>`;}).join('')}</div></div>`;
}

function shapeMetricSelectedLite(){
  var selected=sEdgeLite;
  if(selected==null&&typeof salesBridge!=='undefined'&&salesBridge&&salesBridge.kind==='shape'&&salesBridge.liteIndex!=null)selected=salesBridge.liteIndex;
  return selected;
}
function shapeMetricOffsetScope(result,selected,mode){
  var d=(result&&result.definition)||sDraft||{},id=d.id||d.name||'draft';
  return 'shape:'+String(id)+(mode==='inch'?'|inches':'|lite:'+(selected==null?'outer':selected));
}
function shapeCurrentDrawingOffsetScope(result){return sMetricDetail?shapeMetricOffsetScope(result,shapeMetricSelectedLite()):shapeMetricOffsetScope(result,null,'inch');}
function shapeMetricSaveOffsets(){try{localStorage.setItem(SHAPE_METRIC_OFFSETS_STORAGE_KEY,JSON.stringify(sMetricOffsets));}catch(e){}}
function shapeSelectMetricLabel(key){
  var r=shapeDraftResult(),scope=shapeCurrentDrawingOffsetScope(r),same=sMetricDimEdit&&sMetricDimEdit.scope===scope&&sMetricDimEdit.key===key;
  sDimEdit=null;sLayoutEdit=null;sMetricDimEdit=same?null:{scope:scope,key:key};refreshShapeEditor();
}
/* Кнопки −/+ сдвигают размер шагом; сдвиг лежит в форме — в дюймах и в мм
   одинаково (у мм свои ключи mm:…). */
function shapeNudgeMetricLabel(key,delta){
  if(!sDraft)return;
  shapeLayoutAdoptLegacy();var rec=shapeLayoutEntry(key),step=Math.max(-4,Math.min(8,(+rec.off||0)+(delta<0?-1:1)));
  if(step)rec.off=step;else delete rec.off;shapeLayoutPrune(key);
  if(!sLayoutEdit)sMetricDimEdit={scope:shapeCurrentDrawingOffsetScope(shapeDraftResult()),key:key};refreshShapeEditor();
}
/* Список скрытых подписей — свой у каждого режима: в мм только ключи mm:…,
   в дюймах — без них. */
function shapeMetricHiddenControlsHTML(result){
  if(sView==='cutting')return '';
  return shapeLayoutHiddenHTML(function(k){return (k.indexOf('mm:')===0)===!!sMetricDetail;});
}
function shapeMetricProductionOptions(result,interactive){
  var layout=(result&&result.definition&&result.definition.drawingLayout)||(sDraft&&sDraft.drawingLayout)||{};
  if(!sMetricDetail){
    var inchScope=shapeMetricOffsetScope(result,null,'inch');
    return {annotation:{offsets:Object.assign({},sMetricOffsets[inchScope]||{}),interactive:!!interactive,selectedKey:interactive&&sMetricDimEdit&&sMetricDimEdit.scope===inchScope?sMetricDimEdit.key:null,
      layout:layout,layoutSelected:interactive&&sLayoutEdit?sLayoutEdit.key:null}};
  }
  var metric={thicknessMm:shapeThicknessMm((result&&result.definition)||sDraft||{})};
  var selected=shapeMetricSelectedLite(),scope=shapeMetricOffsetScope(result,selected);
  metric.layout=layout;metric.keyPrefix='mm:';
  metric.interactive=!!interactive;
  metric.layoutSelected=metric.interactive&&sLayoutEdit?sLayoutEdit.key:null;
  metric.selectedKey=metric.interactive&&sMetricDimEdit&&sMetricDimEdit.scope===scope?sMetricDimEdit.key:null;
  if(selected!=null){
    var lites=shapeEditorLites(),lite=lites.find(function(l){return l.index===selected;});
    metric.liteLabel=(lite&&lite.label)||('Lite '+(selected+1));
    if(lite&&isFinite(+lite.mm)&&+lite.mm>0)metric.thicknessMm=+lite.mm;
    /* На общей форме выбранный лайт может иметь inset, зеркало или свою форму.
       Контур подменяется явно; сама метрическая функция остаётся чистой. */
    if(sEdgeLite!=null){
      var pts=shapeLiteContourPoints(selected);
      if(pts&&pts.length>=3){
        metric.points=pts;
        var line=shapeBridgeLine();
        var own=line?salesLineLiteShape(line,selected):null,source=own?ShapeModule.compute(own):result;
        metric.edgeIds=source&&source.geometry?(source.geometry.edges||[]).map(function(e){return e.id;}):[];
        /* У контура лайта свои подписи: раскладка формы его не двигает. */
        metric.keyPrefix='mm:lite'+selected+':';
      }
    }
  }
  return {metric:metric};
}

/* Формы, принадлежащие строкам заказа, в библиотеке не показываются: каждая
   вставленная строка заводит свой прямоугольник, и двести строк заказа сделали
   бы этот список нечитаемым. Открываются они из своей строки. */
function viewShapeSkill(){
  var rows=DB.shapeDef.map(function(s,i){return {s:s,i:i};}).filter(function(x){return !salesShapeIsLineOwned(x.s);}).map(function(x){
    var s=x.s,i=x.i;
    var r=ShapeModule.compute(s),p=shapePresetInfo(s.type),external=shapeIsDxfSource(s),featureCount=(s.features||[]).filter(function(f){return f.type!=='radius';}).length;
    var state=external?(r.sourceValid?'<span class="pill info">'+(shapeIsSketch(s)?'2D sketch':'DXF · external file')+'</span>':'<span class="pill bad">'+esc(String(r&&r.reason||''))+'</span>'):(r.valid?'<span class="pill ok">ready to export</span>':'<span class="pill bad">'+esc(String(r&&r.reason||''))+'</span>');
    return `<tr><td><div class='shape-name-line'><b>${raw(s.name)}</b>${external?'<span class="pill info shape-source-pill">'+shapeSourceName(s)+'</span>':''}</div><small class='shape-row-meta'>${esc(p.code+' · '+p.label)} · Rev ${s.revision||0}</small></td><td class='mono'>${external?(r.sourceValid?dimIn16(r.width)+' × '+dimIn16(r.height):'<span class="bad pill">invalid</span>'):(r.valid?dimIn16(r.width)+' × '+dimIn16(r.height):'<span class="bad pill">invalid</span>')}</td><td class='mono'>${external?'—':(r.valid?r.edges.length:'—')}</td><td class='mono'>${external?'—':featureCount}</td><td>${state}</td><td class='shape-actions'><button class='sm' ${onAct('click',openShapeEdit,i)}>Edit</button><button class='sm dl' ${onAct('click',delShape,i)}>×</button></td></tr>`;
  }).join('');
  var presetOptions=shapePresetChoices().map(function(p){return `<option value='${esc(p.id)}'>${esc(p.code+' · '+p.label)}</option>`;}).join('');
  return `${sEdit!==null?'':`<div class='real-module-note'><b>Shape schema v2</b><span>Finished Geometry, Production Drawing and Cutting Geometry come from one revision. For a Fusion 360 DXF, ERP stores metadata, a lightweight 2D preview contour and bounding dimensions; the original DXF contents are not stored in localStorage.</span></div>`}
    ${sEdit!==null?shapeForm():''}
    ${slFromTable('shapeList',`<table><thead><tr><th>Name / type</th><th>Size</th><th>Edges</th><th>Features</th><th>Status</th><th></th></tr></thead><tbody>${rows||'<tr><td colspan="6" class="empty">empty</td></tr>'}</tbody></table>`)}
    ${sEdit===null?`<div class='shape-new-row'><select id='s_new_type'>${presetOptions}</select><button class='pri' ${onAct('click',openShapeNewPicked)}>New Production Shape</button></div>`:''}`;
}

function openShapeNewPicked(){openShapeNew(document.getElementById('s_new_type').value);}
/* Shape всегда открывается с чистого (владелец 17.11.2026: «меню входа в шейп
   помнит прошлое окно, а зачем? лучше всегда новое»): вкладка Designer, все
   панели закрыты, место метки, правка размера, Muntin, Lite split, печать и
   Metric detail — заново. Зовут все входы: библиотека, Sales, NCR/Recut. */
function shapeFreshUi(){
 sPatternEdit=null;
 shapeResetMarkAnchors();sShapeCenterMigrate=true;sShapeOpenSeq++;sWorkspaceTab='designer';sEdgeLite=null;sEdgeworkOpen=false;sFeaturesOpen=false;sFeatureExpandedId=null;sSourceOpen=false;
 sManufacturingOpen=false;sManufacturingPlace=null;sManufacturingSelected=null;sManufacturingCustomId=null;sDimEdit=null;sMetricDimEdit=null;if(typeof sHwLib!=='undefined'){sHwLib=null;sHwModal=null;sHwFocus=null;sHwDxf=null;}
 sLayoutEdit=null;sLayoutDrag=null;shapeDimUi=true;sPrintMenu=false;sDrawSetOpen=false;sLiteSplitOpen=false;sMuntinOpen=false;sMetricDetail=false;sShapeUnits='';
 if(typeof shapeProdExceptionsOpen!=='undefined'){shapeProdExceptionsOpen=false;shapeProdSelectedEdgeId=null;}
}
function openShapeNew(type){shapeFreshUi();sEdit='new';sView='production';sDraft=newShapeDef(type||'smart');sDraft.name=shapePresetInfo(sDraft.type).label;if(typeof setSidebarCollapsed==='function')setSidebarCollapsed(true,false);render();}
function openShapeEdit(i){shapeFreshUi();sEdit=i;sView='production';sDraft=normalizeShapeDef(JSON.parse(JSON.stringify(DB.shapeDef[i])));if(typeof setSidebarCollapsed==='function')setSidebarCollapsed(true,false);render();}
function shapeFileSizeText(bytes){
  var n=Math.max(0,+bytes||0);if(n<1024)return Math.round(n)+' B';if(n<1024*1024)return (n/1024).toFixed(n<10240?1:0)+' KB';return (n/(1024*1024)).toFixed(1)+' MB';
}
function shapeAttachDxf(input){
  var file=input&&input.files&&input.files[0];if(!file)return;
  if(!/\.dxf$/i.test(String(file.name||''))){alert('Choose a DXF file.');input.value='';return;}
  if(!(file.size>0)){alert('DXF file is empty.');input.value='';return;}
  var reader=new FileReader();
  reader.onerror=function(){input.value='';alert('DXF file could not be read.');};
  reader.onload=function(){
    var parsed=shapeParseFusionDxf(String(reader.result||''));
    if(!parsed.ok){input.value='';alert(parsed.error||'DXF file could not be parsed.');return;}
    var note=sDraft&&sDraft.source?String(sDraft.source.note||''):'';
    sDraft.source={kind:'dxf',fileName:String(file.name),fileSize:Math.floor(file.size),uploadedAt:new Date().toISOString(),note:note,preview:parsed.preview};
    sDraft.w=frac64(parsed.preview.width16/16);sDraft.h=frac64(parsed.preview.height16/16);sView='production';sSourceOpen=false;render();
  };
  reader.readAsText(file);
}
function removeShapeDxf(){sDraft.source=shapeNormalizeSource(null);sView='setup';sSourceOpen=true;render();}
function setShapeSourceNote(v){if(!sDraft.source)sDraft.source=shapeNormalizeSource(null);sDraft.source.note=String(v==null?'':v);}
function toggleShapeSource(){sSourceOpen=!sSourceOpen;render();}
function shapeSourceEditor(){
  sDraft.source=shapeNormalizeSource(sDraft.source);var source=sDraft.source,external=source.kind==='dxf',valid=external&&shapeValidateSource(sDraft).errors.length===0;
  var state=external?(valid?'DXF · '+shapeFileSizeText(source.fileSize):'DXF · error'):'configurator geometry';
  var body=external?`<div class='shape-source-box dxf'><div class='shape-source-head'><div><b>DXF from Fusion 360</b><small>The original DXF is not stored in ERP. For reopening, ERP stores the file name, an exact derived 2D contour and bounding dimensions rounded to 1/16 inch.</small></div><span class='pill ${valid?'info':'bad'}'>${valid?'external cutting file':'file error'}</span></div><div class='shape-file-meta'><b class='shape-dxf-name'>${raw(source.fileName)}</b><span data-raw>${esc(shapeFileSizeText(source.fileSize))}</span><span data-raw>${esc(source.uploadedAt||'—')}</span></div><label>DXF note<input data-raw value='${esc(source.note)}' ${onAct('input',setShapeSourceNote,EL_VALUE)}></label><div class='row'><label class='shape-file-pick'><input id='shape_dxf_file' type='file' accept='.dxf,application/dxf' ${onAct('change',shapeAttachDxf,EL)}><span>Replace DXF</span></label><button type='button' ${onAct('click',removeShapeDxf)}>Remove file</button></div></div>`:
    `<div class='shape-source-box'><div><b>Cutting source</b><small>By default, Production Shape uses configurator geometry. A DXF from Fusion 360 can be attached as an external cutting file.</small></div><label class='shape-file-pick'><input id='shape_dxf_file' type='file' accept='.dxf,application/dxf' ${onAct('change',shapeAttachDxf,EL)}><span>Load DXF from Fusion 360</span></label></div>`;
  return `<div class='shape-subsection shape-accordion shape-source-accordion'><button type='button' class='shape-accordion-head' ${onAct('click',toggleShapeSource)}><span><b>Cutting source</b><small>Configurator geometry or an external DXF from Fusion 360</small></span><span class='shape-accordion-state'>${external?`<span class='shape-dxf-name'>${raw(source.fileName)}</span>`:esc(state)}<i>${sSourceOpen?'−':'+'}</i></span></button>${sSourceOpen?`<div class='shape-accordion-body'>${body}</div>`:''}</div>`;
}
function shapeDraftLine(){return shapeDefToLine(sDraft);}
function shapeDraftGeometry(){try{return shapeGeometry(shapeDraftLine());}catch(e){return {ok:false,error:e.message,points:[],edges:[],vertices:[]};}}
/* Рез открытой фигуры — с припусками плана строки (salesShapeCutDef); вне заказа — по самой фигуре. */
function shapeCutDef(){var line=shapeBridgeLine();return line?salesShapeCutDef(sDraft,line,salesSheetOrder(),salesBridge.liteIndex):sDraft;}
function shapeWithCut(r,compute){var d=r&&r.valid?shapeCutDef():sDraft;if(d===sDraft)return r;var c=compute(d);return c&&c.valid?Object.assign({},r,{cutting:c.cutting}):r;}
function shapeDraftResult(){try{return shapeWithCut(ShapeModule.compute(sDraft),ShapeModule.compute);}catch(e){return {valid:false,reason:e.message,errors:[e.message]};}}
function shapeDraftProduction(){return shapeWithCut(ShapeModule.dxfProductionResult(sDraft),ShapeModule.dxfProductionResult);}
function setShapeView(v){if(shapeIsDxfSource(sDraft)){if(v!=='production'&&v!=='cutting')return;sView=v;refreshShapeEditor();return;}sView=v;refreshShapeEditor();}
function setShapeWorkspaceTab(v){sWorkspaceTab=v==='cutout'?'cutout':'designer';sDimEdit=null;render();}
/* Раскладка живёт в форме и от строки заказа не зависит. Проверку «бар на
   одиночном стекле» делает salesLineMuntinMisapplied: makeup знает строка,
   а не форма — одну форму берут и в пакет, и в одиночное стекло. */

/* Fabrication — ОДНА секция. Раньше их было две («Manufacturing items» и
   «Geometry modifiers»), и одно и то же посадочное место можно было завести
   двумя разными способами. Флаг остался один: sFeaturesOpen сохранён только
   для старых вызовов и на разметку больше не влияет.

   До 10 сентября 2026 секция называлась Cutout и переросла своё имя: вырез —
   одна позиция из восьми, рядом с ней отверстия, фурнитура, штамп, пескоструй
   и радиусные углы. Имя Fabrication не выдумано: станция `FAB` в справочнике
   цеха уже называется по-английски Fabrication, и в её подписи перечислен
   ровно этот набор — «работа по телу стекла». Взято оно, а не Services:
   «Services» в приложении означает ДЕНЬГИ (окно Services / Processing, колонка
   Services, итог по заказу), и одно слово с двумя смыслами на одном экране
   уже однажды стоило нам разбора.

   Ключи и коды не тронуты: `toggleShapeSection('cutout')`, начисление
   `FEATURE:cutout` и кнопка «+ Cutout» остаются прежними — вырез как позиция
   никуда не делся, переименована только секция. */
function toggleShapeSection(section){if(section==='edgework')sEdgeworkOpen=!sEdgeworkOpen;if(section==='features'||section==='manufacturing'||section==='cutout')sManufacturingOpen=!sManufacturingOpen;render();}
/* Действия карточек и меток Fabrication (core/actions), общие с
   views/shape-production-ui: выбрать метку на чертеже, раскрыть или
   свернуть карточку (id или null), имя фигуры. */
function shapeMiSelect(id){sManufacturingSelected=id;sDimEdit=null;render();}
function shapeMiCardSet(id){sManufacturingSelected=id;render();}
function shapeDraftName(v){sDraft.name=v;}
function toggleShapeFeatureCard(id){sManufacturingSelected=null;sFeatureExpandedId=sFeatureExpandedId===id?null:id;render();}

function setShapeType(type){
  type=shapeType(type);if(type===sDraft.type)return;
  var linked=Object.keys(sDraft.edgeOps||{}).length||(sDraft.features||[]).some(function(f){return f.type==='radius'||f.type==='hardware';});
  if(linked&&!confirm('Changing the shape type will remove topology-bound radii, hardware prep and edgework. Continue?')){render();return;}
  sDraft.type=type;sDraft.params=shapeDefaultParams(type);sDraft.edgeOps={};sDraft.features=(sDraft.features||[]).filter(function(f){return f.type!=='radius'&&f.type!=='hardware';});
  shapeAnglesForget();shapeMiForgetEdges();
  if(type==='polygon'||type==='custom')sDraft.polygon=shapeNormalizePolygon(null);
  if(type==='circle')sDraft.h=sDraft.w;
  render();
}

function shapeDxfPreviewTransform(source){
  source=shapeNormalizeSource(source);var P=source.preview.points||[];if(P.length<3)return null;
  var b=fabEdgeBounds(P),W=Math.max(.001,b.maxX-b.minX),H=Math.max(.001,b.maxY-b.minY),vw=760,vh=390,padL=88,padR=88,padT=62,padB=72;
  var sc=Math.min((vw-padL-padR)/W,(vh-padT-padB)/H),dw=W*sc,dh=H*sc,x0=padL+(vw-padL-padR-dw)/2,y0=padT+(vh-padT-padB-dh)/2;
  return {P:P,b:b,W:W,H:H,vw:vw,vh:vh,sc:sc,dw:dw,dh:dh,x0:x0,y0:y0,X:function(x){return x0+(x-b.minX)*sc;},Y:function(y){return y0+dh-(y-b.minY)*sc;}};
}
/* Что стоит на стекле поверх чертежа (настоящие точки): фурнитура кромок,
   отверстия и размерные линии отверстий, вырезов и штампов. Уходы, углы и
   подписи скошенной фигуры их обходят. */
function shapeSheetBusy(P){
  if(!sDraft||!P||P.length<3)return null;
  var g={P:P,b:fabEdgeBounds(P)},busy={marks:[],holes:[]};
  shapeManufacturingItems().forEach(function(item){
    if(item.type==='hole'){if(shapeManufacturingHolePosition(item,g))busy.holes=busy.holes.concat(shapeHoleCenters(item).map(function(c){return {at:c,d:inch(item.diameter)||.75};}));return;}
    var pt=shapeManufacturingEdgePoint(item,g);if(!pt)return;var m=[pt.x,pt.y];
    /* Зажим стоит на стекле (B4): его место — внутрь от кромки, in — куда. */
    if(item.type==='clamp'&&!item.cutoutId&&pt.edge){var n=shapeMiInward(P,pt.x,pt.y,pt.edge.start,pt.edge.end,.25);if(n[0]||n[1])m.in=n;}
    busy.marks.push(m);
  });
  /* Размеры меток, как они встанут: накладка проходит вхолостую и отдаёт их. */
  busy.dims=function(F,points){
    var T=Object.assign({},F,{P:points,collect:[]});
    shapeManufacturingMarkersSvg(null,T);shapeCutoutDimsSvg(T);shapeAnnotationDimsSvg(T);if(!T.lite||T.unit)shapeMuntinBarsSvg(T);
    return T.collect;
  };
  /* Контур, вдоль которого нарисована полоса герметика ступенчатого пакета с Muntin. */
  busy.seal=function(){return shapeMuntinGeoForDraft()?shapeMuntinSeal(sDraft):null;};
  busy.bars=function(F,points){return shapeMuntinBoxes(Object.assign({},F,{P:points,b:fabEdgeBounds(points)}));};
  return busy;
}
/* Накладка меток считается ТЕМ ЖЕ полем, что и сам чертёж. На печатном листе
   поля канвы урезаны, и без общего расчёта метки уезжали за контур. */
function shapeDrawnPreviewTransform(result,extra){
  if(!result||!result.valid||!(result.points||[]).length)return null;
  var P=(extra&&extra.lite&&extra.lite.points)||result.points,F=shapeProductionDrawingFrame(result,Object.assign({busy:shapeSheetBusy(P)},shapeMetricProductionOptions(result),extra||{}));
  F.P=P;F.lite=!!(extra&&extra.lite);F.unit=!F.lite||extra.lite.index==='dxf';return F;
}
function shapePlaceManufacturingFromEvent(ev,svg){
  if(sRefPick)return shapeRefPickFromEvent(ev,svg);
  if(sLayPick)return shapeLayPickFromEvent(ev,svg);
  if(!sManufacturingPlace)return;
  var external=shapeIsDxfSource(sDraft),r=shapeDraftResult(),T=external?(typeof shapeProdDxfTransform==='function'?shapeProdDxfTransform():shapeDxfPreviewTransform(sDraft.source)):shapeDrawnPreviewTransform(r);if(!T)return;
  if(ev.target&&ev.target.closest&&ev.target.closest('.frit-pattern-sample'))return;
  /* Invert the actual SVG transform: pattern samples extend its viewBox and
     the preview may also have letterboxing. Neither changes glass coordinates. */
  var point=svg.createSVGPoint(),matrix=svg.getScreenCTM();if(!matrix)return;
  point.x=ev.clientX;point.y=ev.clientY;point=point.matrixTransform(matrix.inverse());
  var glass=shapeInv(T,[point.x,point.y]),x=glass[0],y=glass[1],gm=external?null:shapeManufacturingGeometry(),g={P:T.P,b:T.b,V:gm&&gm.V,ids:gm&&gm.ids};x=shapeSnapManufacturing16(x);y=shapeSnapManufacturing16(y);
  var type=sManufacturingPlace.type,data={};
  if(type==='hole'){
    if(!fabPointInPoly([x,y],T.P)){alert('Place the hole inside the glass contour.');return;}data.x=x;data.y=y;data.diameter=sManufacturingPlace.diameter||SHAPE_HOLE_DROP_DIAMETER;
    /* Ближняя сторона считается по самим кромкам, а не по середине габарита:
       у скошенной детали середина габарита стоит не там, где середина стекла,
       и отверстие у наклонного края получало привязку к дальней стороне. */
    var dropDat=shapeRefDatums(g,x,y);
    data.hRef=(x-dropDat.left)<=(dropDat.right-x)?'left':'right';data.vRef=(y-dropDat.bottom)<=(dropDat.top-y)?'bottom':'top';
    /* Горизонталь новой установки берётся из заготовки, а не из точки клика:
       отверстия сажают на стандартный отступ от края, а по высоте — по месту.
       Если на этой форме отступ уводит центр за контур, остаётся точка дропа. */
    if(!sManufacturingPlace.moveId){
      var inset=shapeSnapManufacturing16(data.hRef==='right'?dropDat.right-SHAPE_HOLE_DROP_INSET:dropDat.left+SHAPE_HOLE_DROP_INSET);
      if(fabPointInPoly([inset,data.y],T.P))data.x=inset;
    }
    /* Ряд (A5): при переносе все центры должны остаться на стекле. */
    if(sManufacturingPlace.row){data.count=+sManufacturingPlace.holeCount;data.row=true;data.spacing=+sManufacturingPlace.spacing;data.axis=sManufacturingPlace.axis==='vertical'?'vertical':'horizontal';var rowProblem=shapeHolePairProblem(data,g);if(rowProblem){alert(rowProblem);return;}}
    else if(+sManufacturingPlace.holeCount===2){data.count=2;data.spacing=isFinite(+sManufacturingPlace.spacing)?+sManufacturingPlace.spacing:SHAPE_HOLE_DROP_SPACING;data.axis=sManufacturingPlace.axis==='vertical'?'vertical':'horizontal';var pairProblem=shapeHolePairProblem(data,g);if(pairProblem&&data.axis==='horizontal'){data.axis='vertical';pairProblem=shapeHolePairProblem(data,g);}if(pairProblem){alert(pairProblem);return;}}
    else if(+sManufacturingPlace.holeCount===3){data.count=3;data.verticalSpacing=isFinite(+sManufacturingPlace.verticalSpacing)?+sManufacturingPlace.verticalSpacing:SHAPE_HOLE_DROP_VSPACING;data.horizontalSpacing=isFinite(+sManufacturingPlace.horizontalSpacing)?+sManufacturingPlace.horizontalSpacing:SHAPE_HOLE_DROP_HSPACING;data.horizontalDirection=sManufacturingPlace.horizontalDirection==='left'?'left':'right';var tripleProblem=shapeHolePairProblem(data,g);if(tripleProblem&&data.horizontalDirection==='right'){data.horizontalDirection='left';tripleProblem=shapeHolePairProblem(data,g);}if(tripleProblem){alert(tripleProblem);return;}}
  }else{
    var snap=shapeNearestManufacturingEdge(x,y,g);if(!snap){alert('No valid glass edge is available for this item.');return;}
    data.edge=snap.edge;data.distance=snap.distance;if(snap.cutoutId)data.cutoutId=snap.cutoutId;if(snap.onEdge)data.onEdge=snap.onEdge;
  }
  if(sManufacturingPlace.moveId){var moving=shapeManufacturingItems().find(function(v){return v.id===sManufacturingPlace.moveId;});if(moving){if(type==='hole'){moving.x=data.x;moving.y=data.y;}else{moving.edge=data.edge;moving.distance=data.distance;if(data.cutoutId)moving.cutoutId=data.cutoutId;else delete moving.cutoutId;var had=!!moving.onEdge;if(data.onEdge)moving.onEdge=data.onEdge;else delete moving.onEdge;shapeMiEdgeRef(moving,had);}}}
  else{var raw={id:shapeNewEntityId('mi-'),type:type,note:''};Object.keys(data).forEach(function(k){raw[k]=data[k];});var item=shapeNormalizeManufacturingItem(raw);
    /* Модель, выбранная в библиотеке: имя и вырез снимком; угловой вырез садится в угол. */
    var libRow=sManufacturingPlace.modelId&&hardwareModelById(sManufacturingPlace.modelId);if(libRow){shapeHwApplyModel(item,libRow);item=shapeNormalizeManufacturingItem(item);}
    shapeManufacturingItems().push(item);shapeHwSnapCorner(item);shapeMiEdgeRef(item);if(libRow)sHwLib=null;}
  if(!sManufacturingPlace.moveId)sMarksTop='';sManufacturingSelected=sManufacturingPlace.moveId||item&&item.id||null;sShapeFocusCard=sManufacturingSelected;sManufacturingPlace=null;render();
}
function shapeDxfPreviewSvg(source,includeMarks,still){
  source=shapeNormalizeSource(source);var T=shapeDxfPreviewTransform(source);if(!T)return '';
  var P=T.P,b=T.b,W=T.W,H=T.H,vw=T.vw,vh=T.vh,sc=T.sc,dw=T.dw,dh=T.dh,x0=T.x0,y0=T.y0,X=T.X,Y=T.Y;
  var path=P.map(function(p,i){return (i?'L':'M')+X(p[0]).toFixed(2)+' '+Y(p[1]).toFixed(2);}).join(' ')+' Z';
  var widthLabel=shapeDrawingDim(source.preview.width16/16),heightLabel=shapeDrawingDim(source.preview.height16/16),topY=Math.max(20,y0-24),leftX=Math.max(24,x0-26),markers=includeMarks?(shapeManufacturingMarkersSvg(source,T)+shapeAnnotationOverlaySvg(T)):'',placing=includeMarks&&!still&&sManufacturingPlace?' placing':'';
  return `<svg class='shape-dxf-svg${placing}' viewBox='0 0 ${vw} ${vh}' role='img' aria-label='DXF contour preview' ${includeMarks&&!still?onAct('click',shapePlaceManufacturingFromEvent,EVENT,EL):''}>
    <defs><marker id='shapeDxfArrow' viewBox='0 0 8 8' refX='8' refY='4' markerWidth='5' markerHeight='5' orient='auto-start-reverse'><path d='M0,0 L8,4 L0,8 Z' fill='${SHAPE_DIM_INK}'/></marker></defs>
    <path class='shape-sheet-glass' d='${path}' fill='rgba(46,144,250,.04)' stroke='#667085' stroke-width='1.5'/>
    ${markers}
    <line x1='${x0}' y1='${topY}' x2='${x0+dw}' y2='${topY}' class='shape-dxf-dim-line' marker-start='url(#shapeDxfArrow)' marker-end='url(#shapeDxfArrow)'/>
    <line x1='${x0}' y1='${topY-5}' x2='${x0}' y2='${topY+5}' class='shape-dxf-dim-line'/><line x1='${x0+dw}' y1='${topY-5}' x2='${x0+dw}' y2='${topY+5}' class='shape-dxf-dim-line'/>
    <text x='${x0+dw/2}' y='${topY-9}' class='shape-dxf-dim-text' text-anchor='middle'>${esc(widthLabel)}</text>
    <line x1='${leftX}' y1='${y0}' x2='${leftX}' y2='${y0+dh}' class='shape-dxf-dim-line' marker-start='url(#shapeDxfArrow)' marker-end='url(#shapeDxfArrow)'/>
    <line x1='${leftX-5}' y1='${y0}' x2='${leftX+5}' y2='${y0}' class='shape-dxf-dim-line'/><line x1='${leftX-5}' y1='${y0+dh}' x2='${leftX+5}' y2='${y0+dh}' class='shape-dxf-dim-line'/>
    <text x='${leftX-10}' y='${y0+dh/2}' class='shape-dxf-dim-text' text-anchor='middle' transform='rotate(-90 ${leftX-10} ${y0+dh/2})${shapeUpright(heightLabel,-90,leftX-10,y0+dh/2-5)}'>${esc(heightLabel)}</text>
  </svg>`;
}
function shapeDrawnProductionSvg(result,interactive,extra){
  /* Экран — с настройкой шестерёнки и Data, как лист (shape-screen-style-ui, владелец 17.12.2026). */
  if(interactive&&typeof shapeScreenStyleOn==='function'&&shapeScreenStyleOn(extra))return shapeScreenStyledSvg(result,extra);
  if(interactive)shapeRegisterLabelEdits();
  /* extra — режим печатного листа: он несёт свою шапку и свою подпись, поэтому
     чертёж рисуется без заголовка и в чёрно-белом варианте. */
  /* screen — чертёж в окне формы: шапка (вид, SO · Line) и Perimeter / Thickness уже есть в интерфейсе вокруг, на листе их нет
     (владелец, 10.12.2026: «зачем дубль»). Скачанный Production SVG и печать — как были. */
  var metricOpts=Object.assign({busy:shapeSheetBusy((extra&&extra.lite&&extra.lite.points)||result.points),screen:!!interactive},shapeMetricProductionOptions(result,interactive),extra||{});
  /* Ступенчатый юнит: меньший лайт пунктиром на чертеже юнита (sales/
     step-unit). На вкладке одного лайта и на листе стекла (noStep — лист
     стекла размером с форму) — без пунктира. */
  if((!metricOpts.lite||metricOpts.lite.index==='dxf')&&!metricOpts.noStep&&sEdgeLite==null&&typeof salesShapeStepInfo==='function'){
    var stepLine=shapeBridgeLine(),stepInfo=stepLine?salesShapeStepInfo(sDraft||result.definition,stepLine,salesSheetOrder()):null;
    if(stepInfo&&stepInfo.step)metricOpts.step=salesStepDrawingData(stepInfo,shapeEdgeNames(result.geometry));
  }
  /* Раскладка решает до листа, встанет ли столбец высот снаружи слева (тесно внутри): тогда длина левой стороны
     отодвигается за него (shapeEdgeSides, F.munLeft). */
  var T=shapeDrawnPreviewTransform(result,extra);
  if(T&&(!T.lite||T.unit)&&shapeMuntinDef()){shapeMuntinBarsSvg(T);if(T.munLeft)metricOpts.munLeft=true;}
  var svg=shapePatternRibs(ShapeModule.productionSvg(result,metricOpts),shapePatternDeg());if(!T)return svg;
  /* The footer remains in downloaded/printed production files. In the live
     workspace it only consumed drawing area and repeated information already
     represented by the active drawing tab. */
  if(interactive)svg=svg.replace(/<text x="24" y="[^"]+" font-size="10" fill="#667085">Finished (?:geometry|dimensions)[^<]*<\/text>/,'');
  var uiWas=shapeDimUi;if(!interactive)shapeDimUi=false;
  try{return salesFritDecorateSvg(shapeDrawnProductionBody(svg,T,interactive),sDraft,result,T);}finally{shapeDimUi=uiWas;}
}
function shapeDrawnProductionBody(svg,T,interactive){
  /* Стрелку размера объявляем один раз: метки объявляют её сами, а если меток
     нет — её объявляет блок выреза, иначе линии остались бы без наконечников. */
  var marks=shapeManufacturingMarkersSvg(null,T),cuts=shapeCutoutDimsSvg(T),annotations=shapeAnnotationDimsSvg(T),dims=cuts+annotations;
  /* Бары — в камере юнита: на листе одного стекла их нет. */
  /* Размерам раскладки стрелка нужна и без меток и вырезов (владелец, 09.12.2026: «нет штампа — нет стрелочек»). */
  var bars=T.lite&&!T.unit?'':shapeMuntinBarsSvg(T);
  var extra=bars+marks+((dims||bars)&&!marks?shapeDimArrowDefs():'')+dims+(interactive?shapeRefPickOverlaySvg(T)+shapeLayPickOverlaySvg(T):'');
  if(extra)svg=svg.replace('</svg>',extra+'</svg>');
  if(interactive)svg=svg.replace('<svg ','<svg class="shape-drawn-production-interactive'+(sManufacturingPlace||sRefPick||sLayPick?' placing':'')+(sRefPick||sLayPick?' ref-picking':'')+'" '+onAct('click',shapePlaceManufacturingFromEvent,EVENT,EL)+' '+onAct('pointerdown',shapeStampPointerDown,EVENT,EL)+' ');
  return svg;
}
function shapePreviewMarkup(r){
  if(r&&r.externalFile){
    var source=(r.definition&&r.definition.source)||shapeNormalizeSource(null),cutting=sView==='cutting',svg=r.sourceValid?shapeDxfPreviewSvg(source,!cutting):'';
    var title=cutting?'CUTTING DXF · source file':'Production Drawing · DXF';
    var note=cutting?'This is the clean contour of the external DXF used as the cutting source. Clamp / Hinge / Hole marks from ERP are intentionally NOT shown here.':(sManufacturingPlace?'Click inside the contour to place '+esc(shapeManufacturingItemTitle(sManufacturingPlace.type))+'.':'The contour is read from Fusion 360. Red lines show the maximum bounding size; colored marks are Manufacturing items and do not modify the Cutting DXF.');
    return `<div class='shape-dxf-preview visual ${cutting?'cutting-source-view':''}'><div class='shape-dxf-preview-title'><b>${esc(title)}</b><span>${esc(note)}</span></div>${svg||'<div class="module-invalid">DXF preview unavailable</div>'}${source.fileName?`<div class='shape-dxf-preview-file'><span data-raw>${raw(source.fileName)}</span><small data-raw>${esc(shapeFileSizeText(source.fileSize))}</small>${cutting?'<b>→ CUTTING SOURCE</b>':''}</div>`:''}</div>`;
  }
  if(sView==='production')return shapeDrawnProductionSvg(r,true);
  if(sView==='cutting')return ShapeModule.cuttingSvg(r);
  return shapeDrawnProductionSvg(r,true);
}
/* Требования производства одной строкой на одинаковую работу: 21 отверстие
   3/8″ — «Drill Hole Ø 3/8 × 21», а не 21 строка «Drill Hole» (владелец,
   18.10: «заспамило»). И у конструктора, и у DXF. */
function shapeRequirementRows(req){
  var out=[];
  req.forEach(function(q){
    var p=q.params||{},dia=+p.diameter>0?' Ø '+shapeDrawingDim(+p.diameter):'',label=(+p.count>1?String(q.operation||'').replace(/ × \d+$/,''):String(q.operation||''))+dia+(q.edgeIds?' · '+q.edgeIds.join(', '):''),n=+p.count>1?+p.count:1;
    var g=out.find(function(x){return x.stationClass===q.stationClass&&x.label===label;});
    if(g)g.n+=n;else out.push({stationClass:q.stationClass,label:label,n:n});
  });
  return out;
}
function shapeDerivedHTML(r){
  if(r&&r.externalFile){
    if(!r.sourceValid){var sourceErrors=(r.errors&&r.errors.length?r.errors:[r.reason||'Invalid DXF source']);return `<div class='validation-box badbox'><b>DXF file error</b>${sourceErrors.map(function(x){return '<div>'+esc(String(x||''))+'</div>';}).join('')}</div>`;}
    return `<div class='smart-kpis'><div><span>Width</span><b>${dimIn16(r.width)}</b></div><div><span>Height</span><b>${dimIn16(r.height)}</b></div><div><span>Billable area</span><b>${(r.billableArea/144).toFixed(2)} ft²</b></div><div><span>Grid</span><b>1/16″</b></div></div>
      <div class='validation-box okbox'><b>DXF validated and accepted</b><div>Dimensions are rounded to the nearest 1/16″. Billable area is calculated from the Width × Height bounding rectangle. The original DXF contents are not stored in localStorage.</div></div>`;
  }
  if(!r.valid){
    var errors=(r.errors&&r.errors.length?r.errors:[r.reason||'Invalid Shape']);
    return `<div class='validation-box badbox'><b>Geometry error</b>${errors.map(function(x){return '<div>'+esc(String(x||''))+'</div>';}).join('')}</div>`;
  }
  var req=r.requirements||[],warns=r.warns||[];
  return `<div class='smart-kpis'><div><span>Finished</span><b>${dimIn16(r.width)} × ${dimIn16(r.height)}</b></div><div><span>Net area</span><b>${(r.area/144).toFixed(2)} ft²</b></div><div><span>Perimeter</span><b>${dimIn16(r.perimeter)}</b></div><div><span>Cut size</span><b>${dimIn16(r.cutting.width)} × ${dimIn16(r.cutting.height)}</b></div>${r.cutting.safetyBorder&&r.cutting.safetyBorder.applies?`<div><span>Safety Border</span><b>${r.cutting.safetyBorder.manualRequired?'not set':dimIn16(r.cutting.safetyBorder.value)+' · '+esc(r.cutting.safetyBorder.state)}</b></div><div><span>Billable footprint</span><b>${dimIn16(r.cutting.footprint.width)} × ${dimIn16(r.cutting.footprint.height)}</b></div>`:''}${shapeNotchCutHTML(r.cutting)}</div>
    ${sView==='cutting'&&typeof shapeProdBorderField==='function'?shapeProdBorderField():''}
    ${sView==='cutting'&&typeof shapeProdAllowanceField==='function'?shapeProdAllowanceField():''}
    <div class='shape-requirements ${req.length?'':'empty'}'><b>Manufacturing requirements</b>${req.length?shapeRequirementRows(req).map(function(q){return `<span><i>${esc(q.stationClass)}</i> ${esc(q.label)}${q.n>1?' × '+q.n:''}</span>`;}).join(''):'<span>No additional operations</span>'}</div>
    ${warns.length?`<div class='validation-box warnbox'>${warns.map(function(w){return esc(String(w||''));}).join('<br>')}</div>`:`<div class='validation-box okbox'>Contour valid · Production Drawing and Cutting Geometry synchronized · ${esc(r.fingerprint)}</div>`}`;
}
/* Открытое меню подписи или размера — поверх всего листа на том же месте: размеры раскладки и фурнитуры рисуются позже
   и закрывали его кнопки (аудит подписей 08.12.2026). Узел меню переезжает в конец своего SVG в обёртке с прежним
   преобразованием родителей — место на экране то же, обработчики на атрибутах остаются. */
function shapeMenusOnTop(){
  if(typeof document==='undefined')return;
  var menus=document.querySelectorAll('#shapeLivePreview svg .shape-dim-menu');if(!menus.length)SHAPE_LAYOUT_MENU_SHEET={};
  menus.forEach(function(m){
    var svg=m.ownerSVGElement,par=m.parentNode;if(!svg||!par||par.hasAttribute&&par.hasAttribute('data-menu-top'))return;
    var a=par.getCTM&&par.getCTM(),s=svg.getCTM&&svg.getCTM();if(!a||!s)return;
    /* Меню всегда прямое (у цепочки на скосе — тоже) и для той же подписи стоит на листе там, где открылось: − / + / ↔ / ↕
       меняют линию, а кнопка остаётся под мышью (владелец 11.12.2026). */
    var x=s.inverse().multiply(a),g=document.createElementNS('http://www.w3.org/2000/svg','g'),b=m.getBBox?m.getBBox():{x:0,y:0,width:0,height:0},
        cx=b.x+b.width/2,cy=b.y+b.height/2,px=x.a*cx+x.c*cy+x.e,py=x.b*cx+x.d*cy+x.f,k=m.getAttribute('data-menu-key');
    if(k!=null){var pin=SHAPE_LAYOUT_MENU_SHEET[k];if(pin){px=pin[0];py=pin[1];}else{SHAPE_LAYOUT_MENU_SHEET={};SHAPE_LAYOUT_MENU_SHEET[k]=[px,py];}}
    /* Меню целиком на листе: у цепочки на скосе край проверялся в повёрнутых осях, и у левой кромки поле числа уходило за
       лист (владелец, 17.12.2026). Прижать внутрь со всех сторон — и запомненное место тоже. */
    var vb=svg.viewBox&&svg.viewBox.baseVal;
    if(vb&&vb.width>0&&vb.height>0){px=shapeMenuClamp(px,b.width,vb.x,vb.width);py=shapeMenuClamp(py,b.height,vb.y,vb.height);}
    g.setAttribute('data-menu-top','');g.setAttribute('transform','translate('+(px-cx)+' '+(py-cy)+')');svg.appendChild(g);g.appendChild(m);
  });
}
/* Середина меню шириной w — внутри [lo, lo + span] с отступом 4; меню шире листа — по середине листа. */
function shapeMenuClamp(c,w,lo,span){var h=w/2+4;return span<2*h?lo+span/2:Math.max(lo+h,Math.min(lo+span-h,c));}
/* ---------- Действие мышью на чертеже: отклик сразу, пересборка — следом ----------
   Владелец 15.12.2026: «кликнул, выбрал, двинул — и ничего не жду». Пересборка чертежа занимает целый кадр (на слабом ПК —
   сотни мс), и пока она идёт, экран стоит: ни нажатия, ни ответа. Поэтому отпускание мыши и клик на чертеже
   (#shapeLivePreview) его сразу не пересобирают: обработчик меняет фигуру и вид самой подписи (shapeLayoutLook), браузер
   рисует этот кадр, а refreshShapeEditor идёт следующим — одна на несколько быстрых действий подряд. Прямой вызов (тесты,
   поля, клавиши, карточки) пересобирает сразу, как раньше. */
var sShapeRefreshLater=false,sShapeRefreshQueued=false;
function shapeRefreshSoon(){
  if(sShapeRefreshQueued)return;sShapeRefreshQueued=true;
  requestAnimationFrame(function(){setTimeout(shapeRefreshFlush,0);});
}
function shapeRefreshFlush(){
  if(!sShapeRefreshQueued)return;sShapeRefreshQueued=false;
  /* Тянут подпись или штамп — чертёж под мышью не меняем: конец перетаскивания пересоберёт его сам. */
  if(!sDraft||sLayoutDrag||sStampDrag)return;
  refreshShapeEditor();shapeAfterRenderFocus();
}
if(typeof window!=='undefined')['pointerup','click'].forEach(function(type){
  window.addEventListener(type,function(ev){
    if(!ev.isTrusted||!ev.target||!ev.target.closest||!ev.target.closest('#shapeLivePreview'))return;
    sShapeRefreshLater=true;setTimeout(function(){sShapeRefreshLater=false;},0);
  },true);
});
function refreshShapeEditor(){
  if(!sDraft)return;
  if(sShapeRefreshLater){shapeRefreshSoon();return;}
  sShapeRefreshQueued=false;
  shapeCenterSync();var r=shapeDraftResult(),p=document.getElementById('shapeLivePreview'),d=document.getElementById('shapeLiveDerived');
  if(p){p.innerHTML=shapePreviewMarkup(r);shapeMenusOnTop();shapeLayoutKeepFocus();}if(d)d.innerHTML=shapeDerivedHTML(r);
  var hidden=document.getElementById('shapeHiddenMetricControls');
  if(!hidden&&p&&p.parentNode){hidden=document.createElement('div');hidden.id='shapeHiddenMetricControls';p.parentNode.insertBefore(hidden,p);}
  if(hidden)hidden.innerHTML=shapeMetricHiddenControlsHTML(r);
  /* Набор файлов зависит от открытого листа: на чертеже свои, на резке свои.
     Переключение вкладки идёт через refreshShapeEditor, а не через render(),
     поэтому блок надо обновлять здесь — иначе кнопки остаются от того листа,
     на котором редактор открыли. */
  var art=document.querySelector('.shape-artifacts');if(art)art.outerHTML=shapeArtifacts(r);
  /* Мини-превью живёт в ЛЕВОЙ колонке, которую этот обход не перерисовывает.
     Без явного обновления оно застывало на прошлом рендере и показывало
     «невалидна» уже после того, как фигуру починили. */
  var mp=document.getElementById('shapeMiniPreview');if(mp)mp.innerHTML=shapeMiniPreview();
  /* Topology inputs (especially a newly selected notch) can temporarily make
     the contour invalid. Keep Edge processing in the DOM and refresh its
     contents without rebuilding a field currently being edited inside it. */
  var ew=document.getElementById('shapeEdgeworkEditor'),actNow=document.activeElement;
  if(ew&&!(actNow&&ew.contains(actNow))){var ewBox=document.createElement('div');ewBox.innerHTML=shapeEdgeworkEditor();var ewNext=ewBox.firstElementChild;if(ewNext)ew.replaceWith(ewNext);}
  /* Перерисовываем только SVG-иконки и вычисляемые readonly-ячейки: полный
     ререндер левой колонки сбил бы фокус в поле, где сейчас печатают. */
  ['A','B','C','D'].forEach(function(e){var el=document.getElementById('oi_'+e);if(el)el.innerHTML=shapeOutageIcon(e);});
  /* Размер живёт сразу в двух местах — в шапке и в матрице, — а подсказка у C
     показывает фактическую высоту. Всё это надо подтягивать здесь, иначе поле,
     в котором сейчас НЕ печатают, остаётся со старым значением: набрали 50 в
     матрице, а в шапке всё ещё 36. Поле под кареткой не трогаем никогда. */
  var act=document.activeElement;
  function syncField(id,val,asPlaceholder){
    var el=document.getElementById(id);if(!el||el===act)return;
    if(asPlaceholder)el.setAttribute('placeholder',val);else el.value=val;
  }
  if(sDraft.type==='smart'){
    var bs=r.valid&&r.base;
    syncField('emDlen',bs?dimIn16(bs.Dlen):'AUTO');
    syncField('emDout',bs?dimIn16(bs.Dout):'0');
    syncField('emDpast',bs?dimIn16(bs.DpastOut):'—');
    syncField('emClen',shapeCEffective(),true);
    syncField('shapeCField',shapeCEffective(),true);
    syncField('emClen',sDraft.smart.C.len||'');
    syncField('shapeCField',sDraft.smart.C.len||'');
  }
  syncField('emAlen',sDraft.h);syncField('shapeHField',sDraft.h);
  syncField('emBlen',sDraft.w);syncField('shapeWField',sDraft.w);
  if(sDraft.type==='parallelogram')shapeParaRefresh();
  if(sDraft.type==='triangle')shapeTriRefresh();
  if(sDraft.type==='polygon')shapePolyRefresh();
  if(sDraft.type==='custom')shapeCustomApplyResolved();
  /* Hide / Show в карточках Fabrication — по фигуре: размер прячут и с чертежа (shape-mark-dims-ui). */
  shapeFabDimButtonsSync();
  shapeMarkFields();shapeFitPreview();
  document.querySelectorAll('[data-shape-view]').forEach(function(b){b.classList.toggle('on',b.getAttribute('data-shape-view')===sView);});
  /* У DXF мм есть с 25.11.2026 — кнопка гаснет только на вкладке реза. Раньше
     здесь стоял запрет для DXF: после Cutting DXF кнопка мм оставалась
     выключенной и на Production Drawing. */
  document.querySelectorAll('[data-shape-units] button').forEach(function(b){b.disabled=sView==='cutting';});

}

/* Чертёж подгоняется под то, что реально осталось от экрана. CSS этого не
   знает: сверху ещё шапка приложения и заголовок редактора, и фиксированная
   формула либо резала чертёж, либо уводила его под сгиб. Берём СТАТИЧЕСКОЕ
   смещение панели (не текущий скролл), поэтому размер не скачет при прокрутке. */
function shapeFitPreview(){
  var box=document.getElementById('shapeLivePreview');if(!box)return;
  var svg=box.querySelector('svg');if(!svg)return;
  var top=box.getBoundingClientRect().top+(window.scrollY||0);
  var avail=Math.max(340,(window.innerHeight||800)-top-28);
  svg.style.maxHeight=Math.round(avail)+'px';
}
/* Чертёж для печатного листа. Лист несёт свою шапку и маршрут, поэтому
   чертёж рисуется без собственного заголовка и в чёрно-белом варианте: цех
   печатает ч/б, и цветом стороны там не различить — их называет буква на
   кромке. DXF из Fusion 360 (владелец, 26.09.2026: «выдадим ему чертёж») —
   его контур, габарит и отметки ERP, как на вкладке Production Drawing ·
   DXF; внутренних размеров нет — исходный файл ERP не хранит. */
function shapeSheetOk(r){return !!r&&(r.valid||!!(r.externalFile&&r.sourceValid));}
/* Единицы, кегли и вторые единицы — из настройки чертежа (Data → Forms →
   Drawing), поверх — выбранные в ⚙ → On screen (shapeUnitsStyle). */
function shapeSheetSvg(r,cutting,extra){
  if(cutting||sMetricDetail)return shapeSheetSvgBody(r,cutting,extra);
  return drawWithStyle(function(){return dimPrintAltSvg(shapeSheetSvgBody(r,cutting,extra));},shapeUnitsStyle(r&&r.definition&&r.definition.drawingStyle));
}
function shapeSheetSvgBody(r,cutting,extra){
  /* Лист одного стекла ступенчатого юнита — по его контуру, у DXF тоже. */
  if(!cutting&&extra&&extra.lite)return shapeDrawnProductionSvg(r,false,Object.assign({sheet:true},extra));
  if(!cutting&&extra&&extra.noStep&&!r.externalFile)return shapeDrawnProductionSvg(r,false,{sheet:true,noStep:true});
  if(r.externalFile){
    /* Лист DXF — тот же чертёж, что на экране (shape-production-ui). */
    if(!cutting&&typeof shapeProdDxfDrawingSvg==='function'){var drawn=shapeProdDxfDrawingSvg(false,true,!!(extra&&extra.noStep));if(drawn)return drawn;}
    /* Frit на печатном листе DXF — тот же образец и та же точка, что на экране. */
    var src=(r.definition&&r.definition.source)||sDraft.source,svg=shapeDxfPreviewSvg(src,!cutting,true);
    return cutting?svg:salesFritDecorateSvg(svg,sDraft,r,shapeDxfPreviewTransform(src));
  }
  return cutting?ShapeModule.cuttingSvg(r):shapeDrawnProductionSvg(r,false,{sheet:true});
}
/* Печать активной вкладки чертежа. Setup показывает Production Drawing,
   поэтому печатается он же — печатаем ровно то, что человек видит.
   which — у ступенчатого юнита (есть оффсет лайта): 'unit', номер лайта или
   'all' — лист юнита и листы всех стёкол (владелец, 20.10.2026: «только если
   есть какой-то оффсет — вариант печати лайтов; если всё базовое — нет»). */
var sPrintMenu=false;
function shapePrintMenuToggle(){sPrintMenu=!sPrintMenu;render();}
function shapeStepPrintLites(){
  if(sView==='cutting'||typeof salesShapeStepInfo!=='function'||(typeof salesBridge!=='undefined'&&salesBridge&&salesBridge.liteIndex!=null))return [];
  var line=shapeBridgeLine(),info=line&&sDraft?salesShapeStepInfo(sDraft,line,salesSheetOrder()):null;
  return salesStepSheetLites(info);
}
function shapePrintButtonHTML(){
  var lites=shapeStepPrintLites();
  if(!lites.length)return `<button class='shape-print-btn' ${onAct('click',shapePrintDrawing)} title='Print drawing or save as PDF'>Print / PDF</button>`;
  return `<span class='doc-print-pick'><button class='shape-print-btn' data-shape-print-menu-btn ${onAct('click',shapePrintMenuToggle)} title='Print drawing or save as PDF'>Print / PDF ▾</button>${sPrintMenu?`<span class='doc-print-menu' data-shape-print-menu><button type='button' ${onAct('click',shapePrintDrawing,'unit')}>Unit</button>${lites.map(function(i){return `<button type='button' ${onAct('click',shapePrintDrawing,i)}>Lite ${i+1}</button>`;}).join('')}<button type='button' ${onAct('click',shapePrintDrawing,'all')}>All · ${lites.length+1}</button></span>`:''}</span>`;
}
function shapePrintDrawing(which){return mdWithPins(salesSheetOrder(),function(){return shapePrintDrawingOf(which);});}
function shapePrintDrawingOf(which){
  var r=shapeDraftResult(),e=document.getElementById('e_shape');
  if(sPrintMenu){sPrintMenu=false;render();}
  if(e)e.style.display='none';
  if(!shapeSheetOk(r)){if(e)fail(e,'Invalid geometry cannot be printed: '+(r.errors&&r.errors[0]||r.reason||''));return;}
  var cutting=sView==='cutting';
  var kind=cutting?(r.externalFile&&!shapeIsSketch(sDraft)?'CUTTING DXF':'CUTTING SHAPE'):'PRODUCTION DRAWING';
  var unit=salesShapeSheetHTML(sDraft,r,shapeSheetSvg(r,cutting),kind);
  if(which==null||which==='unit'||cutting){printSheet(unit,'',salesSheetFitDrawing);return;}
  var line=shapeBridgeLine(),step=line?salesShapeStepInfo(sDraft,line,salesSheetOrder()):null;
  var idx=which==='all'?shapeStepPrintLites():[+which];
  var sheets=idx.map(function(i){return salesStepLiteSheet(r,line,i,step);}).filter(function(x){return x&&x.html;}).map(function(x){return x.html;});
  printSheet((which==='all'?[unit]:[]).concat(sheets),'',salesSheetFitDrawing);
}
function shapeSmartControls(){
  var S=shapeDraftLine();ssSyncExtra(S);sDraft.smart=S.shape.smart;shapePruneExtraEdgeOps(sDraft.smart);var map=ssEdgeMap(S).all;
  return `${shapeSmartVisual()}
    ${shapeEdgeMatrix()}
    ${shapeCornerSectionsVisible()?`<div class='extra-edges'><div class='corner-title'><b>Corner edge dimensions</b><span>each notch edge can be skewed independently</span></div>${map.length?shapeNotchMatrix(map):`<div class='empty compact'>Values appear when the corner block has edges</div>`}</div>`:''}`;
}
function shapeGroups(){var g=shapeDraftGeometry();return g.ok?shapeEdgeGroups(g):[];}
function shapeGroupAt(i){return shapeGroups()[i]||null;}
function shapeOperationAt(groupIndex,type){var g=shapeGroupAt(groupIndex);if(!g)return null;return ((sDraft.edgeOps||{})[g.id]||[]).find(function(x){return x.type===type;})||null;}
/* Стёкла строки заказа под редактором: номер, подпись, толщина, ламинат ли. */
function shapeEditorLites(){
  var order=salesSheetOrder();
  if(!salesBridge||salesBridge.kind!=='shape'||!order)return [];
  var line=(order.lines||[]).find(function(l){return l.id===salesBridge.lineId;});
  return line?salesLineLites(line,order).map(function(l){return {index:l.index,label:l.label,mm:l.thicknessMm,laminated:l.laminated};}):[];
}
function shapeLiteOpsDraft(liteIndex,edgeId){
  if(!sDraft.lites)sDraft.lites={};
  var key=String(liteIndex);
  if(!sDraft.lites[key])sDraft.lites[key]={inset:{},edgeOps:{}};
  if(!sDraft.lites[key].edgeOps)sDraft.lites[key].edgeOps={};
  if(!sDraft.lites[key].inset)sDraft.lites[key].inset={};
  return sDraft.lites[key];
}
/* Строка заказа под редактором; у чертежа Recut — вид строки с его формами
   (erp/quality/recut). */
function shapeBridgeLine(){
  var order=salesSheetOrder();
  if(!order||typeof salesBridge==='undefined'||!salesBridge||salesBridge.kind!=='shape')return null;
  var line=(order.lines||[]).find(function(l){return l.id===salesBridge.lineId;})||null;
  var rc=line&&salesBridge.recutId&&typeof recutFind==='function'?recutFind(salesBridge.recutId):null;
  return rc?recutLine(rc,line):line;
}
/* Чертёж Recut: полоса «RECUT n · Line m · где · что · Was W × H» — размер
   строки заказа, по которому порезали с ошибкой. */
function shapeRecutBanner(){
  var rc=salesBridge&&salesBridge.kind==='shape'&&salesBridge.recutId&&typeof recutFind==='function'?recutFind(salesBridge.recutId):null;if(!rc)return '';
  var order=salesSheetOrder(),line=order?(order.lines||[]).find(function(l){return l.id===rc.lineId;}):null;
  var was=line?dimIn16(line.width16/16)+' × '+dimIn16(line.height16/16):'';
  return `<div class='shape-recut-band' data-shape-recut-band>${esc(['RECUT '+rc.no,'Line '+rc.line,ncrWhereLabel(rc),rc.reason,was?'Was '+was:''].filter(Boolean).join(' · '))}</div>`;
}
/* Открыта СВОЯ форма лайта — говорим об этом в шапке редактора, а не внутри
   свёрнутой секции кромок, иначе подсказку не видно. */
function shapeLiteBanner(){
  if(!salesBridge||salesBridge.kind!=='shape')return '';
  var recut=shapeRecutBanner();
  if(salesBridge.liteIndex==null)return recut;
  return recut+`<div class='shape-lite-note own'>This is the own Shape of <b>Lite ${salesBridge.liteIndex+1}</b> of this ${salesBridge.recutId?'recut':'order line'}. The other lites live on the shared Shape.</div>`;
}

function shapeArtifacts(r){
  if(r.externalFile)return `<div class='shape-artifacts dxf-source'><b>Current revision cutting file</b><span>The Fusion 360 DXF is used as an external cutting file. ERP stores metadata, the preview contour and dimensions, but does not store the original DXF contents and cannot download the file again.</span><small>ERP exports of Production SVG, Cutting SVG, Machine JSON and Generic DXF are disabled for this revision: they must not replace the external cutting file.</small></div>`;
  var disabled=r.valid?'':'disabled';
  /* На листе чертежа скачивается чертёж, на листе резки — файл резки.
     Файл для станка держим отдельно от проверочного: неизвестно, как станок
     отреагирует на посторонние слои, поэтому в нём только линия реза. */
  if(sView==='cutting')return `<div class='shape-artifacts'><b>Current revision files</b><button ${disabled} ${onAct('click',downloadShapeArtifact,'dxf')}>Cutting DXF</button>${shapeMirrorDxfButtons(downloadShapeArtifact,'dxf','Cutting DXF',disabled)}<button ${disabled} ${onAct('click',downloadShapeArtifact,'check')}>Check DXF</button><button ${disabled} ${onAct('click',downloadShapeArtifact,'json')}>Machine JSON</button><button ${disabled} ${onAct('click',downloadShapeArtifact,'cutting')}>Cutting SVG</button><small>Cutting DXF — the cut line only, layer CUT_OUTER, origin at the lower-left corner of the cut: this is the machine file. Check DXF — for verification, layers FINISHED_OUTER, CUT_OUTER, SAFETY_BORDER and REFERENCE in the finished-contour origin; do not send it to the machine.</small></div>`;
  return `<div class='shape-artifacts'><b>Current revision files</b><button ${disabled} ${onAct('click',downloadShapeArtifact,'finished')}>Finished DXF</button>${shapeMirrorDxfButtons(downloadShapeArtifact,'finished','Finished DXF',disabled)}<button ${disabled} ${onAct('click',downloadShapeArtifact,'production')}>Production SVG</button><small>Finished DXF — the finished part: contour, holes and cutouts, no allowance. Origin at the lower-left corner of the finished contour.</small></div>`;
}
function shapeForm(){
  /* Полный render() пересоздаёт DOM, поэтому подсветку полей ставим сразу
     после вставки разметки — иначе первый показ был бы без неё. */
  setTimeout(function(){shapeMarkFields();shapeFitPreview();},0);
  var r=shapeDraftResult(),external=shapeIsDxfSource(sDraft),geo=external?{ok:false,points:[],edges:[],vertices:[]}:shapeDraftGeometry(),presetOptions=shapePresetChoices(sDraft.type).map(function(p){return `<option value='${p.id}' ${p.id===sDraft.type?'selected':''}>${esc(p.code+' · '+p.label)}</option>`;}).join('');
  var master=external?`<div class='grid shape-master-fields'><div><label>Name *</label><input value='${esc(sDraft.name||'')}' ${onAct('input',shapeDraftName,EL_VALUE)}></div><div><label>Shape type</label><select ${onAct('change',setShapeType,EL_VALUE)}>${presetOptions}</select></div><div><label>Width</label><input class='ro' readonly value='${esc(frac64((sDraft.source.preview.width16||0)/16))}'></div><div><label>Height</label><input class='ro' readonly value='${esc(frac64((sDraft.source.preview.height16||0)/16))}'></div></div>`:`<div class='grid shape-master-fields'><div><label>Name *</label><input value='${esc(sDraft.name||'')}' ${onAct('input',shapeDraftName,EL_VALUE)}></div><div><label>Shape type</label><select ${onAct('change',setShapeType,EL_VALUE)}>${presetOptions}</select></div>${shapeMasterSizeFields()}</div>`;
  var controls=external?`<div class='validation-box infobox'>Configurator geometry is disabled for this revision: the contour and bounding dimensions were read from the external DXF.</div>${shapeCutoutEditor(geo)}`:`${sDraft.type==='smart'?shapeSmartControls():shapeGenericControls()}${shapeCutoutEditor(geo)}${shapeEdgeworkEditor()}`;
  var tabs=external?`<div class='shape-view-tabs'><button class='${sView!=='cutting'?'on':''}' ${onAct('click',setShapeView,'production')}>Production Drawing</button><button class='${sView==='cutting'?'on':''}' ${onAct('click',setShapeView,'cutting')}>Cutting DXF</button>${shapeDrawSetButton(true)}${shapePrintButtonHTML()}</div>`:`<div class='shape-view-tabs'><button data-shape-view='production' class='${sView!=='cutting'?'on':''}' ${onAct('click',setShapeView,'production')}>Production Drawing</button><button data-shape-view='cutting' class='${sView==='cutting'?'on':''}' ${onAct('click',setShapeView,'cutting')}>Cutting Shape</button>${shapeDrawSetButton(sView==='cutting')}${shapePrintButtonHTML()}</div>`;
  return `<div class='module-editor' id='shapeEditorRoot'><div class='module-editor-head'><div><h3>${sEdit==='new'?'New Production Shape':'Edit shape'}</h3><p>${external?'Cutting comes from a Fusion 360 DXF; ERP stores only the derived 2D contour and dimensions, not the original file contents.':'All dimensions are finished sizes in inches. Invalid geometry cannot be saved or exported.'}</p></div></div>
    <div class='shape-editor-layout'><div class='shape-controls' data-keep-scroll='shape-controls:${sShapeOpenSeq}:${sWorkspaceTab}'>
      ${master}${shapeSourceEditor()}${controls}
    </div><div class='shape-preview-side'>${tabs}<div id='shapeHiddenMetricControls'>${shapeMetricHiddenControlsHTML(r)}</div><div id='shapeLivePreview' class='shape-drawing-preview gf-light'>${shapePreviewMarkup(r)}</div><div id='shapeLiveDerived'>${shapeDerivedHTML(r)}</div>${shapeArtifacts(r)}</div></div>
    <div class='err' id='e_shape'></div><div class='row'><button class='pri' ${onAct('click',saveShape)}>Save revision</button><button ${onAct('click',cancelShapeEdit)}>Cancel</button></div></div>`;
}

/* asked — человек уже ответил в окне «Found in the drawing — not in Services» (views/shape-found-ui). */
function saveShape(asked){
  var e=document.getElementById('e_shape');e.style.display='none';sDraft.name=String(sDraft.name||'').trim();if(!sDraft.name)return fail(e,'Enter a name');
  var r=ShapeModule.compute(sDraft),external=r.externalFile&&r.sourceValid;if(!r.valid&&!external)return fail(e,(r.errors&&r.errors.length?r.errors:[r.reason]).map(function(x){return String(x||'');}).join(' · '));
  if(asked!==true&&shapeFoundAskSave())return;
  var prior=sEdit==='new'?null:DB.shapeDef[sEdit];
  var saved=r.definition||normalizeShapeDef(sDraft);saved.name=sDraft.name;saved.revision=prior?(prior.revision||0)+1:1;saved.status='draft';muntinSnap(saved.muntin);
  /* Чертёж Recut пишется одной записью вместе с Recut и батчем (erp/quality/recut). */
  if(typeof salesBridgeSaveRecut==='function'&&salesBridgeSaveRecut(saved,e))return;
  if(sEdit==='new')DB.shapeDef.push(saved);else DB.shapeDef[sEdit]=saved;var savedId=saved.id;touchScope({shapeDef:[savedId]});
  if(typeof salesBridgeOnShapeSaved==='function'&&salesBridgeOnShapeSaved(savedId,prior))return;
  sEdit=null;sDraft=null;render();
}
function cancelShapeEdit(){if(typeof salesBridgeCancel==='function'&&salesBridgeCancel('shape'))return;sEdit=null;sDraft=null;render();}
function shapeSafeFileName(s){return String(s||'shape').trim().replace(/[^A-Za-z0-9._-]+/g,'_').replace(/^_+|_+$/g,'')||'shape';}
function shapeDownload(textValue,mime,name){var b=new Blob([textValue],{type:mime}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=name;a.click();setTimeout(function(){URL.revokeObjectURL(a.href);},1000);}
/* cuts — для Finished DXF: 'with' / 'none'; не задано и на стекле есть вырез фурнитуры — сначала окно выбора. */
/* lite — номер зеркального стекла: файл отражённый. */
function downloadShapeArtifact(kind,cuts,lite){
  if(kind==='finished'&&!cuts&&typeof shapeHwDxfCuts==='function'&&shapeHwDxfCuts())return shapeHwDxfOpen('draft',lite);
  var r=shapeDraftResult();if(r.externalFile)return alert('ERP-generated artifacts are unavailable for an external DXF source.');if(!r.valid)return alert(String(r&&r.reason||''));var base=shapeSafeFileName(r.definition.name)+'_R'+(r.definition.revision||0);
  if(kind==='production')shapeDownload(shapeDrawnProductionSvg(r,false),'image/svg+xml',base+'_production.svg');
  if(kind==='cutting')shapeDownload(ShapeModule.cuttingSvg(r),'image/svg+xml',base+'_cutting.svg');
  if(kind==='json')shapeDownload(JSON.stringify(ShapeModule.machinePayload(r),null,2),'application/json',base+'_machine.json');
  if(kind==='dxf'){var cf=shapeMirrorDxfFile(ShapeModule.genericDxf(r),base,lite);shapeDownload(cf.text,'application/dxf',cf.base+'_cutting.dxf');}
  if(kind==='finished'){var hw=cuts==='with'?shapeHwGlassCuts((r.cutting&&r.cutting.finishedPoints)||r.points,((r.featureGeometry||{}).cutouts||[]).map(function(x){return x.points;})):null;if(hw&&hw.error)return alert(hw.error);(function(){var ff=shapeMirrorDxfFile(ShapeModule.finishedDxf(r,hw),base,lite);return shapeDownload(ff.text,'application/dxf',ff.base+(hw?'_finished_cutouts.dxf':'_finished.dxf'));})();}
  if(kind==='check')shapeDownload(ShapeModule.checkDxf(r),'application/dxf',base+'_check.dxf');
}
function delShape(i){var s=DB.shapeDef[i];if(typeof salesShapeHasReferences==='function'&&salesShapeHasReferences(s.id))return alert('Cannot delete — this Shape is used by a Sales Order');if(!confirm('Delete this shape?'))return;DB.shapeDef.splice(i,1);touch();render();}
