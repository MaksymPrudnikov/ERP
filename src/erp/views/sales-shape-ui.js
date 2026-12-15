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
   карточки Fabrication и сводка Services — shape-mark-cards-ui.
   IN : фигура строки (DB.shapeDef), модули modules/shape/*
   OUT: окно Shape (viewShapeSkill, sEdit); сохранённая фигура — DB.shapeDef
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
function shapeMetricToggleButton(disabled){
  var off=!!disabled;
  return `<button type='button' class='shape-metric-toggle ${sMetricDetail&&!off?'on':''}' ${off?'disabled':''} ${onAct('click',toggleShapeMetricDetail)} title='Metric detail · mm and angles' aria-label='Metric detail · mm and angles' aria-pressed='${sMetricDetail&&!off?'true':'false'}'><svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'><path d='M4 19h16M6 19v-3m4 3v-2m4 2v-3m4 3v-2'/><path d='M5 13l5-7 5 7M10 6v7h7'/></svg></button>`;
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
 shapeResetMarkAnchors();sShapeCenterMigrate=true;sShapeOpenSeq++;sWorkspaceTab='designer';sEdgeLite=null;sEdgeworkOpen=false;sFeaturesOpen=false;sFeatureExpandedId=null;sSourceOpen=false;
 sManufacturingOpen=false;sManufacturingPlace=null;sManufacturingSelected=null;sManufacturingCustomId=null;sDimEdit=null;sMetricDimEdit=null;if(typeof sHwLib!=='undefined'){sHwLib=null;sHwModal=null;sHwFocus=null;sHwDxf=null;}
 sLayoutEdit=null;sLayoutDrag=null;shapeDimUi=true;sPrintMenu=false;sLiteSplitOpen=false;sMuntinOpen=false;sMetricDetail=false;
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
function shapeDraftResult(){try{return ShapeModule.compute(sDraft);}catch(e){return {valid:false,reason:e.message,errors:[e.message]};}}
function setShapeField(k,v){sDraft[k]=v;if(sDraft.type==='circle'&&(k==='w'||k==='h')){sDraft.w=v;sDraft.h=v;}if(sDraft.type==='parallelogram')shapeParaApplyResolved();if(sDraft.type==='triangle')shapeTriApplyResolved();refreshShapeEditor();}
function setShapeParam(k,v){sDraft.params[k]=v;if(sDraft.type==='parallelogram')shapeParaApplyResolved();if(sDraft.type==='triangle')shapeTriApplyResolved();if(sDraft.type==='polygon')shapePolyApplyResolved();if(sDraft.type==='raked'&&k==='rakeSide')render();else refreshShapeEditor();}
function setShapeC(v){var S=shapeDraftLine();S.shape.smart.C.len=v;sDraft.smart=S.shape.smart;refreshShapeEditor();}
function setShapeElbows(v){sDraft.smart.elbowsOn=!!v;render();}
function setShapeSimple(edge,k,v){sDraft.smart[edge][k]=v||null;refreshShapeEditor();}
function setShapeElbow(edge,k,v){sDraft.smart[edge].elbow[k]=v||null;refreshShapeEditor();}
/* Чистка идёт ДО render(): панель ошибок рисуется раньше блока Smart-полей, и
   уборка только в нём оставляла бы красный «missing edge» висеть ещё один кадр. */
function setShapeCorner(c,v){var S=shapeDraftLine();S.shape.smart.corners[c]=v;ssSyncExtra(S);sDraft.smart=S.shape.smart;shapePruneExtraEdgeOps(sDraft.smart);shapeForgetDeadRadii();render();}
function setShapeCornerOffset(c,k,v){sDraft.smart.cornerOffsets[c][k]=v||(k.indexOf('Dir')>=0?null:'');refreshShapeEditor();}
function setShapeExtra(id,v){if(!sDraft.smart.extraEdges[id])sDraft.smart.extraEdges[id]={len:'',out:'0',dir:null};sDraft.smart.extraEdges[id].len=v;refreshShapeEditor();}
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
   бы фокус в поле, где сейчас печатают размер. */
['setShapeField','setShapeParam','setShapeC','setShapeElbows','setShapeSimple','setShapeElbow',
 'setShapeCorner','setShapeCornerOffset','setShapeExtra','setShapeExtraOut'].forEach(function(name){
  var original=typeof window!=='undefined'?window[name]:null;
  if(typeof original!=='function')return;
  window[name]=function(){var args=arguments;return shapeGeometryEdit(function(){return original.apply(null,args);});};
  /* Обёртка носит имя своей функции: по нему её находит действие экрана (core/actions, onAct). */
  Object.defineProperty(window[name],'name',{value:name});
});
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
    var pt=shapeManufacturingEdgePoint(item,g);if(pt)busy.marks.push([pt.x,pt.y]);
  });
  /* Размеры меток, как они встанут: накладка проходит вхолостую и отдаёт их. */
  busy.dims=function(F,points){
    var T=Object.assign({},F,{P:points,collect:[]});
    shapeManufacturingMarkersSvg(null,T);shapeCutoutDimsSvg(T);shapeAnnotationDimsSvg(T);if(!T.lite||T.unit)shapeMuntinBarsSvg(T);
    return T.collect;
  };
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
    if(+sManufacturingPlace.holeCount===2){data.count=2;data.spacing=isFinite(+sManufacturingPlace.spacing)?+sManufacturingPlace.spacing:SHAPE_HOLE_DROP_SPACING;data.axis=sManufacturingPlace.axis==='vertical'?'vertical':'horizontal';var pairProblem=shapeHolePairProblem(data,g);if(pairProblem&&data.axis==='horizontal'){data.axis='vertical';pairProblem=shapeHolePairProblem(data,g);}if(pairProblem){alert(pairProblem);return;}}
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
  var svg=ShapeModule.productionSvg(result,metricOpts);if(!T)return svg;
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
  var extra=bars+marks+((dims||bars)&&!marks?shapeDimArrowDefs():'')+dims;
  if(extra)svg=svg.replace('</svg>',extra+'</svg>');
  if(interactive)svg=svg.replace('<svg ','<svg class="shape-drawn-production-interactive'+(sManufacturingPlace?' placing':'')+'" '+onAct('click',shapePlaceManufacturingFromEvent,EVENT,EL)+' '+onAct('pointerdown',shapeStampPointerDown,EVENT,EL)+' ');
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
    var p=q.params||{},dia=+p.diameter>0?' Ø '+shapeDrawingDim(+p.diameter):'',label=String(q.operation||'').replace(/ × \d+$/,'')+dia+(q.edgeIds?' · '+q.edgeIds.join(', '):''),n=+p.count>1?+p.count:1;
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
  return `<div class='smart-kpis'><div><span>Finished</span><b>${dimIn16(r.width)} × ${dimIn16(r.height)}</b></div><div><span>Net area</span><b>${(r.area/144).toFixed(2)} ft²</b></div><div><span>Perimeter</span><b>${dimIn16(r.perimeter)}</b></div><div><span>Cut size</span><b>${dimIn16(r.cutting.width)} × ${dimIn16(r.cutting.height)}</b></div>${r.cutting.safetyBorder&&r.cutting.safetyBorder.applies?`<div><span>Safety Border</span><b>${r.cutting.safetyBorder.manualRequired?'not set':dimIn16(r.cutting.safetyBorder.value)+' · '+esc(r.cutting.safetyBorder.state)}</b></div><div><span>Billable footprint</span><b>${dimIn16(r.cutting.footprint.width)} × ${dimIn16(r.cutting.footprint.height)}</b></div>`:''}</div>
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
    g.setAttribute('data-menu-top','');g.setAttribute('transform','translate('+(px-cx)+' '+(py-cy)+')');svg.appendChild(g);g.appendChild(m);
  });
}
function refreshShapeEditor(){
  if(!sDraft)return;shapeCenterSync();var r=shapeDraftResult(),p=document.getElementById('shapeLivePreview'),d=document.getElementById('shapeLiveDerived');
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
  shapeMarkFields();shapeFitPreview();
  document.querySelectorAll('[data-shape-view]').forEach(function(b){b.classList.toggle('on',b.getAttribute('data-shape-view')===sView);});
  /* У DXF мм есть с 25.11.2026 — кнопка гаснет только на вкладке реза. Раньше
     здесь стоял запрет для DXF: после Cutting DXF кнопка мм оставалась
     выключенной и на Production Drawing. */
  var metricButton=document.querySelector('.shape-metric-toggle'),metricOff=sView==='cutting';
  if(metricButton){metricButton.disabled=metricOff;metricButton.classList.toggle('on',sMetricDetail&&!metricOff);metricButton.setAttribute('aria-pressed',sMetricDetail&&!metricOff?'true':'false');}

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
   Drawing). Включённый на компьютере Metric detail печатает, как раньше,
   свой подробный мм-вид (возможность не снимаем, test/step-unit). */
function shapeSheetSvg(r,cutting,extra){
  if(cutting||sMetricDetail)return shapeSheetSvgBody(r,cutting,extra);
  return drawWithStyle(function(){return dimPrintAltSvg(shapeSheetSvgBody(r,cutting,extra));});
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
  return info&&info.step?info.lites.map(function(l){return l.index;}):[];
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
/* Снятый угловой блок уносит с собой свои рёбра E/F/G…, но обработка кромки по
   ним оставалась в edgeOps и навсегда роняла форму в «Edge processing references
   missing edge». Убрать её из интерфейса было нечем: строки такого ребра больше
   нет. Основные стороны A/B/C/D существуют всегда и не трогаются. */
/* Кромка ушла вместе с радиусом, вершиной или угловым блоком — уходит и всё, что к ней привязано: обработка, припуск,
   Safety border, Clean cut, лайты (обработка, отступ, припуск) и подписи её на листе (владелец 11.12.2026: удалил радиус
   крестиком — фигура «Invalid Shape: Edge processing references missing edge R:BR»). Только по явному действию: пока число
   радиуса стирают, чтобы ввести новое, кромки временно нет — её обработка не трогается. */
function shapeForgetEdges(ids){
  if(!sDraft||!ids||!ids.length)return;
  var gone={};ids.forEach(function(id){if(id)gone[String(id)]=1;});
  var drop=function(map){if(map&&typeof map==='object')Object.keys(map).forEach(function(id){if(gone[id])delete map[id];});};
  drop(sDraft.edgeOps);drop(sDraft.edgeAllowances);drop(sDraft.safetyBorderEdges);shapeMiForgetEdges(Object.keys(gone));
  if(Array.isArray(sDraft.edgeClean))sDraft.edgeClean=sDraft.edgeClean.filter(function(id){return !gone[id];});
  Object.keys(sDraft.lites||{}).forEach(function(k){var l=sDraft.lites[k]||{};drop(l.edgeOps);drop(l.inset);drop(l.edgeAllowances);});
  var m=sDraft.drawingLayout;if(m)Object.keys(m).forEach(function(key){var id=key.replace(/\|line$/,'').replace(/^(edge|op|radius|mm:edge):/,'');if(id!==key.replace(/\|line$/,'')&&gone[id])delete m[key];});
}
/* Новый радиус после AR · All around — та же основная обработка на его дуге: у всех остальных кромок она одна (раньше
   AR ставился только на кромки, которые уже были, и дуга оставалась без обработки — проверка 11.12.2026). Clean cut — так же. */
function shapeRadiusInheritAR(vertexId){
  if(!sDraft||!vertexId||typeof shapeGroups!=='function')return;
  var rid='R:'+vertexId,others=shapeGroups().filter(function(g){return String(g.id).indexOf('R:')!==0;});if(!others.length)return;
  var prim=function(id){var op=shapeEdgeOps(sDraft,id).find(function(o){return SHAPE_PRIMARY_FINISHES.indexOf(o.type)>=0;});return op?op.type:'';};
  var t=prim(others[0].id);
  if(t&&others.every(function(g){return prim(g.id)===t;})&&!prim(rid)){if(!sDraft.edgeOps)sDraft.edgeOps={};sDraft.edgeOps[rid]=shapeTogglePrimaryFinish(sDraft.edgeOps[rid]||[],t,true);}
  if(typeof shapeEdgesAllClean==='function'&&shapeEdgesAllClean(others.map(function(g){return g.id;}))&&typeof shapeSetEdgeClean==='function')shapeSetEdgeClean([rid],true);
}
/* Радиус на вершине, которой больше нет (удалили вершину Custom, сменили угловой блок Smart), уходит со своей кромкой. */
function shapeForgetDeadRadii(){
  if(!sDraft||!Array.isArray(sDraft.features))return;
  var geo=shapeDraftGeometry(),live={};(geo.vertices||[]).forEach(function(v){live[v.id]=1;});if(!(geo.vertices||[]).length)return;
  var dead=sDraft.features.filter(function(f){return f.type==='radius'&&f.vertexId&&!live[f.vertexId];});if(!dead.length)return;
  shapeForgetEdges(dead.map(function(f){return 'R:'+f.vertexId;}));
  sDraft.features=sDraft.features.filter(function(f){return dead.indexOf(f)<0;});
}
function shapePruneExtraEdgeOps(model){
  if(!model||!model.extraEdges)return;
  var live={A:1,B:1,C:1,D:1};Object.keys(model.extraEdges).forEach(function(id){live[id]=1;});
  /* Дуга живого радиуса — тоже кромка: CNC на ней снимался при каждой отрисовке (проверка 11.12.2026). */
  (sDraft.features||[]).forEach(function(f){if(f&&f.type==='radius'&&f.vertexId)live['R:'+f.vertexId]=1;});
  var drop=function(ops){if(ops)Object.keys(ops).forEach(function(id){if(!live[id])delete ops[id];});};
  drop(sDraft.edgeOps);
  Object.keys(sDraft.lites||{}).forEach(function(key){drop((sDraft.lites[key]||{}).edgeOps);});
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

function addShapeFeature(type){
  var geo=shapeDraftGeometry(),f=newShapeFeature(type,geo);
  /* Второй радиус — на первый свободный угол: на тот же вставал сразу Invalid Shape (аудит 13.12.2026). */
  if(type==='radius'){
    var taken=(sDraft.features||[]).filter(function(x){return x&&x.type==='radius';}).map(function(x){return x.vertexId;}),free=(geo.vertices||[]).find(function(v){return taken.indexOf(v.id)<0;});
    if(taken.length&&!free){alert('Every corner already has a radius.');return;}
    if(free)f.vertexId=free.id;
  }
  sManufacturingOpen=true;sManufacturingSelected=null;
  if(shapeIsPointMark(f)){
    /* Все метки, кроме штампа, встают в центр стекла и расходятся, если центр
       уже занят. Штамп сохраняет своё историческое место у нижней кромки. */
    var g=shapeManufacturingGeometry(),centred=type!=='stamp';
    var point=centred?shapeFreeMarkPoint(g,shapeDefaultSandblastPoint(g)):shapeDefaultStampPoint(g,f);
    f.x=shapeFrac16(point[0]);f.y=shapeFrac16(point[1]);
    shapeDimEntry(f.id,'h').ref=centred&&g?(point[0]<=(g.b.minX+g.b.maxX)/2?'left':'right'):'right';
    shapeDimEntry(f.id,'v').ref=centred&&g?(point[1]<=(g.b.minY+g.b.maxY)/2?'bottom':'top'):'bottom';
  }
  /* Новое окно, радиус, штамп — открыто и с курсором в числе (11.12.2026). */
  sFeatureExpandedId=f.id;sShapeFocusCard=f.id;if(shapeIsPointMark(f))sMarksTop=f.type==='stamp'?'stamp':'surface';
  sDraft.features.push(f);if(f.type==='radius')shapeRadiusInheritAR(f.vertexId);render();
}
function setShapeFeature(i,k,v){if(sDraft.features[i])sDraft.features[i][k]=v;refreshShapeEditor();}
function setShapeFeatureAndRender(i,k,v){var f=sDraft.features[i];if(f&&f.type==='radius'&&k==='vertexId'&&f.vertexId&&f.vertexId!==v)shapeForgetEdges(['R:'+f.vertexId]);if(f)f[k]=v;if(f&&f.type==='radius'&&k==='vertexId')shapeRadiusInheritAR(v);render();}
function setShapeStampType(i,v){
  var f=sDraft.features[i];if(!f||f.type!=='stamp'||SHAPE_STAMP_TYPES.indexOf(v)<0)return;
  f.stampType=v;f.text=v==='OWN Stamp'?'':v;render();
}
function removeShapeFeature(i){var f=sDraft.features[i];if(f&&f.type==='radius'&&f.vertexId)shapeForgetEdges(['R:'+f.vertexId]);
  /* Вырез удалили — его фурнитура остаётся на той же стороне, но уже края стекла:
     видно в карточке, ничего не пропадает молча. */
  if(f&&f.type==='cutout')shapeManufacturingItems().forEach(function(it){if(it.cutoutId===f.id)delete it.cutoutId;});if(f&&sDraft.dims)delete sDraft.dims[f.id];if(f&&sFeatureExpandedId===f.id)sFeatureExpandedId=null;sDraft.features.splice(i,1);render();}
function shapeFeatureFields(f,i,geo){
  function input(label,k){return `<label>${label}<input value='${esc(f[k])}' ${onAct('input',setShapeFeature,i,String(k),EL_VALUE)}></label>`;}
  if(f.type==='hole')return input('Diameter','diameter')+input('X from origin','x')+input('Y from origin','y')+input('Min edge clearance','minEdge');
  if(f.type==='cutout'){
    /* Вырез позиционируется ДО ЦЕНТРА, как отверстие: владелец разбирал их
       рядом и просил одинаковую привязку. В записи по-прежнему лежит нижний
       левый угол — от него строится контур реза. */
    var g=shapeManufacturingGeometry(),pos=g?shapeCutoutCenterPosition(f,g):null;
    var geoFields=pos?`<div class='shape-mi-hole-position-grid'>
      <div class='shape-mi-axis-card'><label>Horizontal reference<select ${onAct('change',shapeSetDimRef,String(f.id??''),'h',EL_VALUE)}>${shapeRefOptionsHTML('h',pos.hRef)}</select></label><label>Distance to center<input value='${esc(shapeFrac16(pos.hDistance))}' ${onAct('change',shapeSetCutoutCenter,i,'h',EL_VALUE)}><small>${shapeRefHint('h',pos.hRef)}</small></label></div>
      <div class='shape-mi-axis-card'><label>Vertical reference<select ${onAct('change',shapeSetDimRef,String(f.id??''),'v',EL_VALUE)}>${shapeRefOptionsHTML('v',pos.vRef)}</select></label><label>Distance to center<input value='${esc(shapeFrac16(pos.vDistance))}' ${onAct('change',shapeSetCutoutCenter,i,'v',EL_VALUE)}><small>${shapeRefHint('v',pos.vRef)}</small></label></div>
    </div>`:input('X from origin','x')+input('Y from origin','y');
    return geoFields+input('Width','width')+input('Height','height')+input('Corner radius','cornerRadius')+shapeDimControlsHTML(f.id,[{key:'h',label:'Horizontal'},{key:'v',label:'Vertical'}]);
  }
  if(f.type==='stamp'){
    var sg=shapeManufacturingGeometry(),sp=sg?shapeStampPosition(f,sg):null,current=shapeStampType(f);
    var options=SHAPE_STAMP_TYPES.map(function(t){return `<option value='${esc(t)}' ${current===t?'selected':''}>${esc(t)}</option>`;}).join('');
    var placement=sp?`<div class='shape-mi-hole-position-grid'>
      <div class='shape-mi-axis-card'><label>Horizontal reference<select ${onAct('change',shapeSetDimRef,String(f.id??''),'h',EL_VALUE)}>${shapeRefOptionsHTML('h',sp.hRef)}</select></label><label>Distance to center<input value='${esc(shapeFrac16(sp.hDistance))}' ${onAct('change',shapeSetStampDistance,i,'h',EL_VALUE)}><small>${shapeRefHint('h',sp.hRef)}</small></label></div>
      <div class='shape-mi-axis-card'><label>Vertical reference<select ${onAct('change',shapeSetDimRef,String(f.id??''),'v',EL_VALUE)}>${shapeRefOptionsHTML('v',sp.vRef)}</select></label><label>Distance to center<input value='${esc(shapeFrac16(sp.vDistance))}' ${onAct('change',shapeSetStampDistance,i,'v',EL_VALUE)}><small>${shapeRefHint('v',sp.vRef)}</small></label></div>
    </div>`:input('X from origin','x')+input('Y from origin','y');
    var own=current==='OWN Stamp'?`<label>Custom stamp text<input maxlength='24' value='${esc(f.text)}' placeholder='Enter stamp text' ${onAct('input',setShapeFeature,i,'text',EL_VALUE)}><small>Up to 24 characters · shown on the production drawing</small></label>`:'';
    return `<label>Stamp type<select ${onAct('change',setShapeStampType,i,EL_VALUE)}>${options}</select><small class='shape-stamp-free-note'>FREE · production drawing only</small></label>`+own+placement+shapeMarkTextSizeHTML(f,i)+shapeDimControlsHTML(f.id,[{key:'h',label:'Horizontal'},{key:'v',label:'Vertical'}]);
  }
  if(shapeIsPointMark(f)&&f.type!=='stamp'){
    var bg=shapeManufacturingGeometry(),bp=bg?shapeStampPosition(f,bg):null;
    var bPlacement=bp?`<div class='shape-mi-hole-position-grid'>
      <div class='shape-mi-axis-card'><label>Horizontal reference<select ${onAct('change',shapeSetDimRef,String(f.id??''),'h',EL_VALUE)}>${shapeRefOptionsHTML('h',bp.hRef)}</select></label><label>Distance to center<input value='${esc(shapeFrac16(bp.hDistance))}' ${onAct('change',shapeSetSandblastDistance,i,'h',EL_VALUE)}><small>${shapeRefHint('h',bp.hRef)}</small></label></div>
      <div class='shape-mi-axis-card'><label>Vertical reference<select ${onAct('change',shapeSetDimRef,String(f.id??''),'v',EL_VALUE)}>${shapeRefOptionsHTML('v',bp.vRef)}</select></label><label>Distance to center<input value='${esc(shapeFrac16(bp.vDistance))}' ${onAct('change',shapeSetSandblastDistance,i,'v',EL_VALUE)}><small>${shapeRefHint('v',bp.vRef)}</small></label></div>
    </div>`:input('X from origin','x')+input('Y from origin','y');
    /* Пескоструй спрашивает покрытие и сторону, подложка зеркала — только
       сторону, герметик кромки — ничего: он идёт по периметру, стороны у него
       нет. Спрашивать её значило бы требовать от цеха ответ, которого не
       существует, а пустое поле в наряде читается как «забыли заполнить». */
    var side=f.type==='sandblast'?shapeSandblastSide(f):shapeMirrorSide(f);
    var coverageField=f.type==='sandblast'?`<label>Coverage<select ${onAct('change',setShapeFeatureAndRender,i,'coverage',EL_VALUE)}><option value='full' ${shapeSandblastCoverage(f)==='full'?'selected':''}>Full covered</option><option value='pattern' ${shapeSandblastCoverage(f)==='pattern'?'selected':''}>Pattern</option></select></label>`:'';
    var sideField=f.type==='mirrorsealant'?'':`<label>Glass side<select ${onAct('change',setShapeFeatureAndRender,i,'side',EL_VALUE)}><option value='front' ${side==='front'?'selected':''}>Front</option><option value='back' ${side==='back'?'selected':''}>Back</option></select><small>Printed explicitly on the production drawing</small></label>`;
    return coverageField+sideField+shapeMarkTextSizeHTML(f,i)+
      bPlacement+shapeDimControlsHTML(f.id,[{key:'h',label:'Horizontal'},{key:'v',label:'Vertical'}]);
  }
  if(f.type==='radius')return `<label>Physical vertex<select ${onAct('change',setShapeFeatureAndRender,i,'vertexId',EL_VALUE)}>${(geo.vertices||[]).map(function(v){return `<option value='${esc(v.id)}' ${v.id===f.vertexId?'selected':''}>${esc(v.id+' · '+v.label)}</option>`;}).join('')}</select></label>`+input('Radius','radius');
  if(f.type==='hardware')return input('Template / name','name')+`<label>Physical edge<select ${onAct('change',setShapeFeatureAndRender,i,'edgeId',EL_VALUE)}>${(function(names){return shapeEdgeGroups(geo).map(function(e){return `<option value='${esc(e.id)}' ${e.id===f.edgeId?'selected':''}>${esc((names[e.id]||e.id)+' · '+dimIn16(e.length))}</option>`;}).join('');})(shapeEdgeNames(geo))}</select></label>`+input('Distance along edge','distance')+input('Inset','inset')+input('Prep width','prepWidth')+input('Prep height','prepHeight')+input('Hole diameter','holeDia');
  return '';
}

function shapeFeatureSummary(f,geo){
  if(f.type==='hole')return 'Ø '+f.diameter+' · X '+f.x+' · Y '+f.y;
  if(f.type==='cutout')return f.width+' × '+f.height+' · X '+f.x+' · Y '+f.y;
  if(f.type==='radius')return (f.vertexId||'—')+' · R '+f.radius;
  if(f.type==='hardware')return (f.name||'Hardware')+' · '+(f.edgeId||'—')+' @ '+f.distance;
  if(f.type==='stamp')return shapeStampText(f);
  if(shapeIsPointMark(f)&&f.type!=='stamp')return shapeSurfaceMarkLabel(f);return '';
}
/* Геометрия, которая ДЕЙСТВИТЕЛЬНО меняет контур реза: внутренний вырез и
   радиусный угол. Всё остальное в этой категории — метки на чертёж. */
function shapeGeometryBodyHTML(geo){
  var titles={hole:'Legacy cutting hole',cutout:'Internal cutout',radius:'Radius corner',hardware:'Legacy hardware prep'};
  var rows=sDraft.features.map(function(f,i){return {f:f,i:i};}).filter(function(x){return !shapeIsPointMark(x.f);}),legacy=rows.filter(function(x){return x.f.type==='hole'||x.f.type==='hardware';}).length;
  return `<div class='shape-feature-add'><button class='sm' ${onAct('click',addShapeFeature,'cutout')}>+ Internal cutout</button>${(geo.vertices||[]).length?`<button class='sm' ${onAct('click',addShapeFeature,'radius')}>+ Radius corner</button>`:''}<span>These items are fabricated from the finished drawing after edgework.</span></div>${legacy?`<div class='validation-box warnbox compact-warning'><b>Legacy geometry items: ${legacy}</b><span>These older Hole / Hardware features are geometry-bound. Delete them unless that finished geometry is intentional.</span></div>`:''}<div class='shape-feature-list'>${rows.length?rows.slice().reverse().map(function(row){
    var f=row.f,i=row.i;
    var expanded=sFeatureExpandedId===f.id;
    return `<div class='shape-feature-card collapsed-card${expanded?' expanded':''}' data-mi-card='${esc(f.id)}'><div class='shape-feature-card-head'><button type='button' class='shape-feature-card-toggle' ${onAct('click',toggleShapeFeatureCard,String(f.id??''))}><span><b>${esc(titles[f.type]||f.type)}</b><small>${shapeCutFlagHTML(true)}<span data-raw>${esc(shapeFeatureSummary(f,geo))}</span></small></span><i>${expanded?'−':'+'}</i></button><button class='sm dl' ${onAct('click',removeShapeFeature,i)}>×</button></div>${expanded?`<div class='shape-feature-fields'>${shapeFeatureFields(f,i,geo)}</div>`:''}</div>`;
  }).join(''):'<div class="empty compact">No contour changes</div>'}</div>`;
}
/* ---------- Cutout — ОДНА категория ----------
   Решение владельца 31 августа 2026: «давай сделаем это одной категорией
   Cutout — там будут hinge clamp patch cutout radius corner», и следом «hole
   тоже туда». Цех уже считает их одной семьёй: станция FAB описана как работа
   по ТЕЛУ стекла (hole · notch · cutout · radius · hinge · clamp), в отличие
   от EDGE — работы по периметру (erp/shopfloor/data).

   Плоским списком свести нельзя, и это не оформление: половина элементов
   меняет файл раскроя, а половина нет. Перепутанная кнопка означала бы молча
   уехавший рез — деталь приедет с вырезом, которого никто не заказывал.
   Поэтому внутри категории две подписанные группы плюс метка на карточке.

   Редактор ОДИН на оба источника. У фигуры из DXF своей геометрии в ERP нет —
   контур принадлежит файлу из Fusion 360, — поэтому вторая группа там просто
   не показывается; список меток для DXF подменяет shape-production-ui. */
function shapeCutoutItemCount(){
  var external=shapeIsDxfSource(sDraft),annotations=shapeStampFeatures().length+shapeSurfaceMarkFeatures().length,marks=shapeManufacturingItems().length+annotations,cuts=external?0:(sDraft.features||[]).filter(function(f){return !shapeIsPointMark(f);}).length;
  return marks+cuts+shapeNotchCorners().length;
}
function shapeCutoutEditor(geo,workspace){
  var external=shapeIsDxfSource(sDraft),total=shapeCutoutItemCount();
  var body=`<div class='shape-cut-group marks'><div class='shape-cut-group-head'><b>Does not change the cut</b><small>drawing marks · paid services shown below · never enters the cutting file</small></div>${shapeMarksBodyHTML()}</div>
    ${external?'':`<div class='shape-cut-group cuts'><div class='shape-cut-group-head'><b>Changes the cutting shape</b><small>goes into cutting and to the machine</small></div>${shapeGeometryBodyHTML(geo)}</div>`}
    ${shapeManufacturingServicesHTML()}`;
  if(workspace)return `<div class='shape-cutout-workspace'>${body}</div>`;
  return `<div class='shape-subsection shape-accordion shape-cutout'><button type='button' class='shape-accordion-head' ${onAct('click',toggleShapeSection,'cutout')}><span><b>Fabrication</b><small>Hole · hardware · stamp · sandblast · cutout · radius corner</small></span><span class='shape-accordion-state'>${total?esc(total+(total===1?' item':' items')):'no items'}<i>${sManufacturingOpen?'−':'+'}</i></span></button>${sManufacturingOpen?`<div class='shape-accordion-body'>
    ${body}</div>`:''}</div>`;
}
function shapeArtifacts(r){
  if(r.externalFile)return `<div class='shape-artifacts dxf-source'><b>Current revision cutting file</b><span>The Fusion 360 DXF is used as an external cutting file. ERP stores metadata, the preview contour and dimensions, but does not store the original DXF contents and cannot download the file again.</span><small>ERP exports of Production SVG, Cutting SVG, Machine JSON and Generic DXF are disabled for this revision: they must not replace the external cutting file.</small></div>`;
  var disabled=r.valid?'':'disabled';
  /* На листе чертежа скачивается чертёж, на листе резки — файл резки.
     Файл для станка держим отдельно от проверочного: неизвестно, как станок
     отреагирует на посторонние слои, поэтому в нём только линия реза. */
  if(sView==='cutting')return `<div class='shape-artifacts'><b>Current revision files</b><button ${disabled} ${onAct('click',downloadShapeArtifact,'dxf')}>Cutting DXF</button><button ${disabled} ${onAct('click',downloadShapeArtifact,'check')}>Check DXF</button><button ${disabled} ${onAct('click',downloadShapeArtifact,'json')}>Machine JSON</button><button ${disabled} ${onAct('click',downloadShapeArtifact,'cutting')}>Cutting SVG</button><small>Cutting DXF — the cut line only, layer CUT_OUTER, origin at the lower-left corner of the cut: this is the machine file. Check DXF — for verification, layers FINISHED_OUTER, CUT_OUTER, SAFETY_BORDER and REFERENCE in the finished-contour origin; do not send it to the machine.</small></div>`;
  return `<div class='shape-artifacts'><b>Current revision files</b><button ${disabled} ${onAct('click',downloadShapeArtifact,'finished')}>Finished DXF</button><button ${disabled} ${onAct('click',downloadShapeArtifact,'production')}>Production SVG</button><small>Finished DXF — the finished part: contour, holes and cutouts, no allowance. Origin at the lower-left corner of the finished contour.</small></div>`;
}
function shapeForm(){
  /* Полный render() пересоздаёт DOM, поэтому подсветку полей ставим сразу
     после вставки разметки — иначе первый показ был бы без неё. */
  setTimeout(function(){shapeMarkFields();shapeFitPreview();},0);
  var r=shapeDraftResult(),external=shapeIsDxfSource(sDraft),geo=external?{ok:false,points:[],edges:[],vertices:[]}:shapeDraftGeometry(),presetOptions=shapePresetChoices(sDraft.type).map(function(p){return `<option value='${p.id}' ${p.id===sDraft.type?'selected':''}>${esc(p.code+' · '+p.label)}</option>`;}).join('');
  var master=external?`<div class='grid shape-master-fields'><div><label>Name *</label><input value='${esc(sDraft.name||'')}' ${onAct('input',shapeDraftName,EL_VALUE)}></div><div><label>Shape type</label><select ${onAct('change',setShapeType,EL_VALUE)}>${presetOptions}</select></div><div><label>Width</label><input class='ro' readonly value='${esc(frac64((sDraft.source.preview.width16||0)/16))}'></div><div><label>Height</label><input class='ro' readonly value='${esc(frac64((sDraft.source.preview.height16||0)/16))}'></div></div>`:`<div class='grid shape-master-fields'><div><label>Name *</label><input value='${esc(sDraft.name||'')}' ${onAct('input',shapeDraftName,EL_VALUE)}></div><div><label>Shape type</label><select ${onAct('change',setShapeType,EL_VALUE)}>${presetOptions}</select></div>${shapeMasterSizeFields()}</div>`;
  var controls=external?`<div class='validation-box infobox'>Configurator geometry is disabled for this revision: the contour and bounding dimensions were read from the external DXF.</div>${shapeCutoutEditor(geo)}`:`${sDraft.type==='smart'?shapeSmartControls():shapeGenericControls()}${shapeCutoutEditor(geo)}${shapeEdgeworkEditor()}`;
  var tabs=external?`<div class='shape-view-tabs'><button class='${sView!=='cutting'?'on':''}' ${onAct('click',setShapeView,'production')}>Production Drawing</button><button class='${sView==='cutting'?'on':''}' ${onAct('click',setShapeView,'cutting')}>Cutting DXF</button>${shapeMetricToggleButton(true)}${shapePrintButtonHTML()}</div>`:`<div class='shape-view-tabs'><button data-shape-view='production' class='${sView!=='cutting'?'on':''}' ${onAct('click',setShapeView,'production')}>Production Drawing</button><button data-shape-view='cutting' class='${sView==='cutting'?'on':''}' ${onAct('click',setShapeView,'cutting')}>Cutting Shape</button>${shapeMetricToggleButton(sView==='cutting')}${shapePrintButtonHTML()}</div>`;
  return `<div class='module-editor' id='shapeEditorRoot'><div class='module-editor-head'><div><h3>${sEdit==='new'?'New Production Shape':'Edit shape'}</h3><p>${external?'Cutting comes from a Fusion 360 DXF; ERP stores only the derived 2D contour and dimensions, not the original file contents.':'All dimensions are finished sizes in inches. Invalid geometry cannot be saved or exported.'}</p></div></div>
    <div class='shape-editor-layout'><div class='shape-controls' data-keep-scroll='shape-controls:${sShapeOpenSeq}:${sWorkspaceTab}'>
      ${master}${shapeSourceEditor()}${controls}
    </div><div class='shape-preview-side'>${tabs}<div id='shapeHiddenMetricControls'>${shapeMetricHiddenControlsHTML(r)}</div><div id='shapeLivePreview' class='shape-drawing-preview gf-light'>${shapePreviewMarkup(r)}</div><div id='shapeLiveDerived'>${shapeDerivedHTML(r)}</div>${shapeArtifacts(r)}</div></div>
    <div class='err' id='e_shape'></div><div class='row'><button class='pri' ${onAct('click',saveShape)}>Save revision</button><button ${onAct('click',cancelShapeEdit)}>Cancel</button></div></div>`;
}

function saveShape(){
  var e=document.getElementById('e_shape');e.style.display='none';sDraft.name=String(sDraft.name||'').trim();if(!sDraft.name)return fail(e,'Enter a name');
  var r=ShapeModule.compute(sDraft),external=r.externalFile&&r.sourceValid;if(!r.valid&&!external)return fail(e,(r.errors&&r.errors.length?r.errors:[r.reason]).map(function(x){return String(x||'');}).join(' · '));
  var prior=sEdit==='new'?null:DB.shapeDef[sEdit];
  var saved=r.definition||normalizeShapeDef(sDraft);saved.name=sDraft.name;saved.revision=prior?(prior.revision||0)+1:1;saved.status='draft';muntinSnap(saved.muntin);
  /* Чертёж Recut пишется одной записью вместе с Recut и батчем (erp/quality/recut). */
  if(typeof salesBridgeSaveRecut==='function'&&salesBridgeSaveRecut(saved,e))return;
  if(sEdit==='new')DB.shapeDef.push(saved);else DB.shapeDef[sEdit]=saved;var savedId=saved.id;touch();
  if(typeof salesBridgeOnShapeSaved==='function'&&salesBridgeOnShapeSaved(savedId))return;
  sEdit=null;sDraft=null;render();
}
function cancelShapeEdit(){if(typeof salesBridgeCancel==='function'&&salesBridgeCancel('shape'))return;sEdit=null;sDraft=null;render();}
function shapeSafeFileName(s){return String(s||'shape').trim().replace(/[^A-Za-z0-9._-]+/g,'_').replace(/^_+|_+$/g,'')||'shape';}
function shapeDownload(textValue,mime,name){var b=new Blob([textValue],{type:mime}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=name;a.click();setTimeout(function(){URL.revokeObjectURL(a.href);},1000);}
/* cuts — для Finished DXF: 'with' / 'none'; не задано и на стекле есть вырез фурнитуры — сначала окно выбора. */
function downloadShapeArtifact(kind,cuts){
  if(kind==='finished'&&!cuts&&typeof shapeHwDxfCuts==='function'&&shapeHwDxfCuts())return shapeHwDxfOpen('draft');
  var r=shapeDraftResult();if(r.externalFile)return alert('ERP-generated artifacts are unavailable for an external DXF source.');if(!r.valid)return alert(String(r&&r.reason||''));var base=shapeSafeFileName(r.definition.name)+'_R'+(r.definition.revision||0);
  if(kind==='production')shapeDownload(shapeDrawnProductionSvg(r,false),'image/svg+xml',base+'_production.svg');
  if(kind==='cutting')shapeDownload(ShapeModule.cuttingSvg(r),'image/svg+xml',base+'_cutting.svg');
  if(kind==='json')shapeDownload(JSON.stringify(ShapeModule.machinePayload(r),null,2),'application/json',base+'_machine.json');
  if(kind==='dxf')shapeDownload(ShapeModule.genericDxf(r),'application/dxf',base+'_cutting.dxf');
  if(kind==='finished'){var hw=cuts==='with'?shapeHwGlassCuts((r.cutting&&r.cutting.finishedPoints)||r.points,((r.featureGeometry||{}).cutouts||[]).map(function(x){return x.points;})):null;if(hw&&hw.error)return alert(hw.error);shapeDownload(ShapeModule.finishedDxf(r,hw),'application/dxf',base+(hw?'_finished_cutouts.dxf':'_finished.dxf'));}
  if(kind==='check')shapeDownload(ShapeModule.checkDxf(r),'application/dxf',base+'_check.dxf');
}
function delShape(i){var s=DB.shapeDef[i];if(typeof salesShapeHasReferences==='function'&&salesShapeHasReferences(s.id))return alert('Cannot delete — this Shape is used by a Sales Order');if(!confirm('Delete this shape?'))return;DB.shapeDef.splice(i,1);touch();render();}
