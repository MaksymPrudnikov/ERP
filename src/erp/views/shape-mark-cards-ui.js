/* =====================================================================
   erp/views/shape-mark-cards-ui · карточки Fabrication: фурнитура, отверстия, штамп, пескоструй, нотч, сводка Services
   Кнопки «+ Hole», «+ Hinge»… (виды — из справочника фурнитуры), карточка каждой метки: кромка, отсчёт, расстояние до центра,
   модель фурнитуры из справочника или своя, пара и тройка отверстий; карточки штампа и меток на теле стекла; способ нотча
   (Hand / CNC). Сводка Services — сколько каких работ даёт чертёж; цены считает заказ. Новая метка — первой в списке и
   открыта. Число размера, набранное прямо на чертеже, идёт той же дорогой (shapeFabDimEdit, shapeRegisterLabelEdits).
   Вынесено из view/sales/shape-ui 15.12.2026 без смены поведения; строки с несколькими командами разбиты по одной.
   В build/manifest.json файл стоит раньше shape-production-ui: та при загрузке оборачивает shapeMarksBodyHTML.
   IN : метки фигуры и их места (shape-mark-position-ui, shape-mark-dims-ui, shape-hw-edges-ui); справочник фурнитуры
        (erp/masterdata/hardware), библиотека и шаблон выреза (views/shape-hw-lib-ui); ценовые полосы отверстий (erp/sales)
   OUT: shapeMarksBodyHTML — тело Fabrication; shapeDerivedServices, shapeManufacturingServicesHTML — сводка работ;
        shapeNotchCorners, setShapeNotchMethod — нотч; shapeManufacturingItemById, shapeSetManufacturingModel… — модель;
        shapeFabDimEdit, shapeRegisterLabelEdits — числа, которые вводят с чертежа; shapeCutFlagHTML, shapeCardDeleteHTML
   ===================================================================== */

/* Удаление живёт в ШАПКЕ карточки. Владелец: «если я хочу удалить хардвеар,
   мне нужно открывать аккордеон» — лишний шаг ради одной кнопки. Разметка та
   же, что у карточек геометрии: заголовок-кнопка плюс «×» рядом. */
function shapeCardDeleteHTML(fn,arg){
  return `<button type='button' class='sm dl shape-card-del' title='Delete' aria-label='Delete' ${onActStop('click',fn,arg)}>×</button>`;
}
/* ---------- Нотч как оплачиваемая работа ----------
   Владелец 2 сентября 2026: «при нажатии на любой нотч пусть появляется сервис
   notch, от меня будет зависеть только решение hand or cnc — переменных очень
   много». Поэтому у нотча в Fabrication своя карточка: геометрия остаётся в Shape
   Designer, здесь выбирается только способ, и он попадает в список услуг. */
const SHAPE_NOTCH_CORNERS=[{k:'tl',label:'Top left'},{k:'tr',label:'Top right'},
  {k:'br',label:'Bottom right'},{k:'bl',label:'Bottom left'}];
function shapeNotchCorners(){
  if(!sDraft||shapeIsDxfSource(sDraft))return [];
  var names={};SHAPE_NOTCH_CORNERS.forEach(function(c){names[c.k]=c.label;});
  return ssNotchList(sDraft).map(function(n){return {k:n.corner,label:names[n.corner]||n.corner,mode:n.mode,pieces:n.pieces,method:n.method};});
}
function shapeNotchMethodLabel(method){return ssNotchLabel(method);}
function setShapeNotchMethod(k,v){
  if(!sDraft||!sDraft.smart)return;
  if(!sDraft.smart.notch)sDraft.smart.notch={};
  sDraft.smart.notch[k]=v==='cnc'?'cnc':'hand';
  render();
}
/* Одна строка на угол: значок, где нотч, сколько их там и способ. Размеры и
   скос правятся в Shape Designer, снимается нотч там же — подсказки об этом
   живут в коде, а не на экране. */
function shapeNotchCardsHTML(){
  var rows=shapeNotchCorners();if(!rows.length)return '';
  return `<div class='shape-notch-list'>${rows.map(function(n){
    return `<div class='shape-notch-row'><span class='shape-mi-kind notch'>NOTCH</span><b>${esc(n.label)}</b><span>${esc(String(n.mode))}${n.pieces>1?' · ×'+n.pieces:''}</span><select ${onAct('change',setShapeNotchMethod,String(n.k??''),EL_VALUE)}><option value='hand' ${n.method==='hand'?'selected':''}>Hand notch</option><option value='cnc' ${n.method==='cnc'?'selected':''}>CNC notch</option></select></div>`;
  }).join('')}</div>`;
}
function shapeManufacturingEdgeLabel(edge){return shapeRefIsPick(edge)?shapeRefPickLabel(edge):edge==='center'?'Center':edge==='left'?'Left':edge==='right'?'Right':edge==='top'?'Top':'Bottom';
}
/* ---------- Модель фурнитуры ----------
   Владелец: «у него есть заготовленные шаблоны петель, он видит например
   Vienna 180 и использует тот шаблон». Поэтому метка несёт название модели,
   а не размеры выреза: размеры знает шаблон в руках человека.
   `__custom` = модели нет в справочнике, имя вписывается руками. */
const SHAPE_MI_CUSTOM_MODEL='__custom';
function shapeFabDimManual(id,axis){var m=(sDraft&&sDraft.drawingLayout)||{},k=id+':'+axis,l=m[k+'|line'],n=m[k];
return shapeDimOffset(sDraft,id,axis)!==0||shapeDimHidden(sDraft,id,axis)||!!(l&&(l.dx||l.dy))||!!(n&&(n.hide===true||n.dx||n.dy));
}
function shapeFabDimEdit(id,axis,nudge){
  var out={nudge:nudge},g=sDraft&&shapeManufacturingGeometry();if(!g)return out;
  var it=shapeManufacturingItemById(id),put=function(v,fn){out.value=shapeFrac16(v);out.apply=fn;};
  if(it&&it.type==='hole'){var p=shapeManufacturingHolePosition(it,g);
  if(p&&(axis==='h'||axis==='v'))put(axis==='h'?p.hDistance:p.vDistance,function(v){shapeSetManufacturingHoleDistance(id,axis,v);});
    else if(axis==='c')put(shapeHoleSpacing(it),function(v){shapeSetHoleSpacing(id,v);});
    else if(axis==='cv'||axis==='ch')put(axis==='cv'?shapeHoleTripleVSpacing(it):shapeHoleTripleHSpacing(it),function(v){shapeSetHoleTripleSpacing(id,axis==='cv'?'v':'h',v);});
    return out;}
  if(it&&axis==='e'){
    var len=0,run=1;
    if(it.edgeId&&shapeIsDxfSource(sDraft)&&typeof shapeProdDxfEdgeById==='function'){var de=shapeProdDxfEdgeById(it.edgeId),me=de&&shapeProdDxfMiEdge(de);
    len=de?de.length:0;
    run=me?shapeMiRun(it,me):1;
    }
    else{var ed=shapeMiEdgeDefs(it,g)[it.edge];if(ed){len=ed.len;run=shapeMiRun(it,ed);}}
    if(len)put(shapeMiShownDistance(it,len,run),function(v){shapeSetManufacturingDistance(id,v);});
    return out;}
  var i=(sDraft.features||[]).findIndex(function(f){return f&&f.id===id;}),f=sDraft.features[i];
  if(f&&f.type==='cutout'&&(axis==='h'||axis==='v')){var cp=shapeCutoutCenterPosition(f,g);
  if(cp)put(axis==='h'?cp.hDistance:cp.vDistance,function(v){shapeSetCutoutCenter(i,axis,v);});
  }
  else if(f&&shapeIsPointMark(f)&&(axis==='h'||axis==='v')){var sp=shapeStampPosition(f,g);
  if(sp)put(axis==='h'?sp.hDistance:sp.vDistance,function(v){shapeSetPointAnnotationDistance(i,axis,v,f.type==='stamp'?'Stamp':'Sandblast');});
  }
  return out;
}
/* R радиуса и Ø отверстия — тоже число в меню своей подписи. */
function shapeRegisterLabelEdits(){
  if(!sDraft)return;
  (sDraft.features||[]).forEach(function(f,i){
    if(!(f&&f.type==='radius'&&f.vertexId))return;
    SHAPE_LAYOUT_EDIT['radius:R:'+f.vertexId]={value:String(f.radius||''),apply:function(v){
      var r=fabParseDimStrict(v);
      if(!r.ok||!(r.v>0)){
        alert('Enter a radius greater than zero.');
        refreshShapeEditor();
        return;
      }
      if(shapeRadiusRefuse(f,f.vertexId,v)){refreshShapeEditor();return;}
      f.radius=v;
      render();
    }};
  });
  /* CUTOUT 10 × 10: «ширина x высота» (одно число — квадрат); центр окна остаётся на месте. */
  (sDraft.features||[]).forEach(function(f,i){
    if(!f||f.type!=='cutout')return;
    SHAPE_LAYOUT_EDIT['cut:'+f.id]={value:String(f.width||'')+' x '+String(f.height||''),apply:function(v){
      var p=String(v||'').split(/\s*[x×X*]\s*/),w=fabParseDimStrict(p[0]),h=fabParseDimStrict(p.length>1?p[1]:p[0]);
      if(!w.ok||!h.ok||!(w.v>0)||!(h.v>0)){
        alert('Enter width x height in inches.');
        refreshShapeEditor();
        return;
      }
      var cx=inch(f.x)+inch(f.width)/2,cy=inch(f.y)+inch(f.height)/2,W=shapeSnapManufacturing16(w.v),H=shapeSnapManufacturing16(h.v);
      f.width=frac64(W);
      f.height=frac64(H);
      f.x=frac64(shapeSnapManufacturing16(cx-W/2));
      f.y=frac64(shapeSnapManufacturing16(cy-H/2));
      render();
    }};
  });
  shapeManufacturingItems().forEach(function(it){
    if(it.type!=='hole')return;
    SHAPE_LAYOUT_EDIT['feat:'+it.id+':dia']={value:String(it.diameter||''),apply:function(v){
      var r=fabParseDimStrict(v);
      if(!r.ok||!(r.v>0)){
        alert('Enter a diameter greater than zero.');
        refreshShapeEditor();
        return;
      }
      shapeSetManufacturingField(it.id,'diameter',v);
      render();
    }};
  });
  /* Радиус и вырез — в единицах чертежа (экран в мм — поле в мм); Ø отверстия остаётся в дюймах, как на листе. */
  if(typeof shapeEditUnits==='function')Object.keys(SHAPE_LAYOUT_EDIT).forEach(function(k){if(/^(radius:R:|cut:)/.test(k))shapeEditUnits(SHAPE_LAYOUT_EDIT[k]);});
}
function shapeManufacturingItemById(id){return shapeManufacturingItems().find(function(x){return x.id===id;})||null;}
function shapeSetManufacturingModel(id,value){
  var item=shapeManufacturingItemById(id);if(!item||item.type==='hole')return;
  if(value===SHAPE_MI_CUSTOM_MODEL){sManufacturingCustomId=id;item.modelId='';delete item.cut;render();return;}
  sManufacturingCustomId=null;
  if(!value){item.modelId='';item.model='';delete item.cut;render();return;}
  var row=hardwareModelById(value);
  if(!row){alert('This hardware model is no longer in the catalog.');render();return;}
  /* Имя кладётся снимком рядом с id: справочник переименуют, а принятый
     заказ обязан показывать то, что заказывали. */
  shapeHwApplyModel(item,row);shapeHwSnapCorner(item);render();
}
function shapeSetManufacturingModelText(id,value){
  var item=shapeManufacturingItemById(id);if(!item||item.type==='hole')return;
  item.modelId='';delete item.cut;item.model=String(value==null?'':value).trim().slice(0,60);
  /* refreshShapeEditor, а не render: иначе поле теряет фокус на каждой букве. */
  refreshShapeEditor();
}
function shapeManufacturingModelIsCustom(item){return hardwareItemIsCustomModel(item)||sManufacturingCustomId===(item&&item.id);}
function shapeHoleServiceBand(d){return salesPricingHoleBand(d);}
function shapeServiceEntries(){return shapeManufacturingItems().filter(function(item){return !item.ask;}).map(function(item){return {id:item.id,type:item.type,diameter:item.diameter||'',count:shapeHoleCount(item)};});
}
function shapeDerivedServices(){
  var groups=Object.create(null),invalid=[];
  shapeServiceEntries().forEach(function(item){
    var key=item.type,label=shapeManufacturingItemTitle(item.type),qty=1;
    if(item.type==='hole'){
      var d=fabParseDimStrict(item.diameter),hb=d.ok?shapeHoleServiceBand(d.v):null;
      qty=item.count;
      if(!hb){
        invalid.push(item.id);
        key='hole-invalid-'+item.id;
        label='Hole · invalid diameter';
      }else{
        key=hb.key;
        label=hb.label;
      }
    }
    if(!groups[key])groups[key]={label:label,qty:0};
    groups[key].qty+=qty;
  });
  /* Геометрия из той же категории тоже становится начислением, поэтому и в
     сводке она рядом: категория одна — итог по ней тоже один. У внешнего DXF
     своей геометрии в ERP нет, там этот блок пуст. */
  if(!shapeIsDxfSource(sDraft)){
    var feats=(sDraft&&sDraft.features)||[];
    var radius=feats.filter(function(f){return f.type==='radius'&&inch(f.radius)>0;}).length;
    if(radius)groups['feature:radius']={label:'Radius Corner',qty:radius};
    var cutout=feats.filter(function(f){return f.type==='cutout';}).length;
    if(cutout)groups['feature:cutout']={label:'Cutout',qty:cutout};
  }
  shapeSurfaceMarkFeatures().forEach(function(row){var f=row.f,key=shapeSurfaceMarkChargeKey(f);if(!groups[key])groups[key]={label:shapeSurfaceMarkLabel(f),qty:0};groups[key].qty++;});
  /* Нотч оплачивается как работа, а не как геометрия: контур раскроя от него не
     меняется, но вырезать и обработать угол цех обязан. */
  shapeNotchCorners().forEach(function(n){var key='notch:'+n.method;if(!groups[key])groups[key]={label:shapeNotchMethodLabel(n.method),qty:0};groups[key].qty+=n.pieces;});
  /* Найденное на чертеже клиента и добавленное в Services (shape/found-works) — теми же строками. */
  shapeFoundPicked(sDraft).forEach(function(w){var key='found:'+w.kind+':'+w.how+(w.kind==='half'?w.size:''),hw=SHAPE_FOUND_HARDWARE[w.how];if(!groups[key])groups[key]={label:hw||(w.kind==='notch'?ssNotchLabel(w.how):w.kind==='half'?w.name:'Cutout'),qty:0};groups[key].qty+=w.n;});
  return {rows:Object.keys(groups).map(function(k){return groups[k];}),invalid:invalid};
}
function shapeManufacturingServicesHTML(){
  var svc=shapeDerivedServices(),stamps=shapeStampFeatures().length;
  if(!svc.rows.length)return `<div class='shape-service-summary empty-service${stamps?' has-free-stamp':''}'><b>Services</b><span>${stamps?(stamps+(stamps===1?' stamp is':' stamps are')+' FREE drawing annotations. No charge is added.'):'Add an item in Fabrication — quantity and services appear here automatically.'}</span>${stamps?`<strong>FREE</strong>`:''}</div>`;
  return `<div class='shape-service-summary'><div class='shape-service-head'><div><b>Services · derived from the drawing</b><small>Pricing happens in the Sales Order. Stamps are always free.</small></div></div><div class='shape-service-table shape-service-table-qty'><div class='shape-service-row head'><span>Service</span><span>Qty</span></div>${svc.rows.map(function(r){return `<div class='shape-service-row'><span>${esc(r.label)}</span><b>${r.qty}</b></div>`;}).join('')}</div>${stamps?`<div class='shape-service-free-row'><span>Stamp × ${stamps}</span><b>FREE</b></div>`:''}</div>`;
}
/* ---------- Метки: Hole и фурнитура ----------
   Кнопки видов приходят из справочника фурнитуры, а не из кода: владелец
   добавляет пивот или что угодно ещё сам, и кнопка появляется сама. */
function shapeMarksToolbarHTML(hint){
  var kinds=hardwareKinds();
  return `<div class='shape-mi-toolbar'><button class='sm' ${onAct('click',shapeStartManufacturingPlacement,'hole',1)}>+ Hole</button>${kinds.map(function(k){
    /* Петля, клемма, патч — сначала библиотека моделей (shapeHwLibOpen), потом клик по кромке. */
    return `<button class='sm${sHwLib&&sHwLib.type===k.code?' on':''}' ${onAct('click',shapeHwLibOpen,String(k.code??''))}>+ ${raw(hardwareKindName(k.code))}</button>`;
  }).join('')}<button class='sm shape-add-stamp' ${onAct('click',addShapeFeature,'stamp')}>+ Stamp</button><button class='sm shape-add-sandblast' ${onAct('click',addShapeFeature,'sandblast')}>+ Sandblast</button><button class='sm shape-add-sandblast' ${onAct('click',addShapeFeature,'mirrorbacker')}>+ Mirror backer</button><button class='sm shape-add-sandblast' ${onAct('click',addShapeFeature,'mirrorsealant')}>+ Mirror sealant</button></div>`+shapeHwLibHTML();
}
/* Выбор модели. Владелец: «у него есть заготовленные шаблоны петель, он видит
   например Vienna 180 и использует тот шаблон» — значит цеху нужно название, а
   не размеры выреза.

   Выбранная модель показывается ВСЕГДА, даже если её выключили в справочнике
   или удалили оттуда: иначе принятый заказ молча потерял бы имя, по которому
   цех берёт шаблон. Выключенная и пропавшая — это разные случаи, и подпись
   под полем говорит, какой именно. */
function shapeMarkModelFieldHTML(item){
  if(item.type==='hole')return '';
  var models=hardwareModelsFor(item.type),custom=shapeManufacturingModelIsCustom(item);
  var current=custom?'':String(item.modelId||''),row=current?hardwareModelById(current):null;
  var listed=!!row&&models.some(function(m){return m.id===current;});
  var orphan=!!current&&!row,inactive=!!row&&!listed;
  var chosen=custom||!!current;
  var note=custom?'typed by hand':(orphan?'this model is not in the catalog':(inactive?'this model is switched off in the catalog':(models.length?'from the hardware catalog':'the catalog for this kind is empty — type the model by hand')));
  var options=`<option value='' ${chosen?'':'selected'}>— not selected —</option>`+
    (orphan||inactive?`<option value='${esc(current)}' selected data-raw>${esc(shapeManufacturingModelName(item)||current)}</option>`:'')+
    models.map(function(m){return `<option value='${esc(m.id)}' ${current===m.id?'selected':''} data-raw>${esc(m.name)}</option>`;}).join('')+
    `<option value='${SHAPE_MI_CUSTOM_MODEL}' ${custom?'selected':''}>Own model</option>`;
  /* ⧉ — копия выбранной модели в библиотеку под новым именем (окно shapeHwModalHTML). */
  var copy=row?`<button type='button' class='sm shape-hw-copybtn' title='Copy to a new model' ${onAct('click',shapeHwModalOpen,'copy',String(row.id))}>⧉ Copy</button>`:'';
  return `<label>Model<span class='shape-hw-modelrow'><select class='${chosen?'':'bad'}' ${onAct('change',shapeSetManufacturingModel,String(item.id??''),EL_VALUE)}>${options}</select>${copy}</span><small>${note}</small></label>`+shapeHwTemplateHTML(item)+
    (custom?`<label>Model name<input data-raw value='${esc(item.model||'')}' placeholder='Vienna 180' ${onAct('input',shapeSetManufacturingModelText,String(item.id??''),EL_VALUE)}></label>`:'');
}
/* Метка на карточке. Дублирует подпись группы намеренно: группа уезжает вверх
   при прокрутке, а ошибиться здесь стоит уехавшего файла раскроя. */
function shapeCutFlagHTML(changesCut){
  return changesCut?`<span class='shape-cut-flag cut'>changes the cut</span>`:`<span class='shape-cut-flag draw'>drawing only</span>`;
}
/* Номера у меток нет намеренно. Он был сквозным по всему списку, и вторая петля
   становилась «#2», патч за ней — «#3», зажим — «#4»: порядок ввода читался как
   номер изделия. Метку опознают по виду, модели и её собственному размеру. */
function shapeMarkTitleHTML(item){
  if(item&&item.type==='hole')return esc(shapeHoleName(item));
  var model=shapeManufacturingModelName(item);
  return `${raw(shapeManufacturingItemTitle(item.type))}${model?' · '+raw(model):''}`;
}
function shapeStampCardsHTML(g){
  var stamps=shapeStampFeatures();if(!stamps.length)return '';
  return `<div class='shape-mi-list shape-stamp-list'>${stamps.slice().reverse().map(function(row){
    var f=row.f,
        i=row.i,
        expanded=sFeatureExpandedId===f.id,
        pos=shapeStampPosition(f,g),
        summary=pos?shapeManufacturingEdgeLabel(pos.hRef)+' '+shapeDim16(pos.hDistance)+' · '+shapeManufacturingEdgeLabel(pos.vRef)+' '+shapeDim16(pos.vDistance):'position unavailable';
    return `<div class='shape-mi-card shape-stamp-card${expanded?' selected expanded':''}' data-mi-card='${esc(f.id)}'><div class='shape-mi-card-head'><button type='button' class='shape-mi-card-toggle' ${onAct('click',toggleShapeFeatureCard,String(f.id??''))}><span class='shape-mi-kind stamp'>STAMP</span><span><b>${esc(shapeStampText(f))}</b><small>${shapeCutFlagHTML(false)}<span class='shape-free-pill'>FREE</span><span data-raw>${esc(summary)}</span></small></span><i>${expanded?'−':'+'}</i></button>${shapeCardDeleteHTML(removeShapeFeature,i)}</div>${expanded?`<div class='shape-mi-card-body shape-stamp-card-body'>${shapeFeatureFields(f,i,{vertices:[]})}</div>`:''}</div>`;
  }).join('')}</div>`;
}
function shapeSandblastCardsHTML(g){
  var rows=shapeSurfaceMarkFeatures();if(!rows.length)return '';
  return `<div class='shape-mi-list shape-sandblast-list'>${rows.slice().reverse().map(function(row){
    var f=row.f,
        i=row.i,
        expanded=sFeatureExpandedId===f.id,
        pos=shapeStampPosition(f,g),
        summary=pos?shapeManufacturingEdgeLabel(pos.hRef)+' '+shapeDim16(pos.hDistance)+' · '+shapeManufacturingEdgeLabel(pos.vRef)+' '+shapeDim16(pos.vDistance):'position unavailable';
    return `<div class='shape-mi-card shape-stamp-card shape-sandblast-card${expanded?' selected expanded':''}' data-mi-card='${esc(f.id)}'><div class='shape-mi-card-head'><button type='button' class='shape-mi-card-toggle' ${onAct('click',toggleShapeFeatureCard,String(f.id??''))}><span class='shape-mi-kind sandblast'>${esc(f.type==='mirrorbacker'?'BACKER':f.type==='mirrorsealant'?'SEALANT':'SAND')}</span><span><b>${esc(shapeSurfaceMarkLabel(f))}</b><small>${shapeCutFlagHTML(false)}<span data-raw>${esc(summary)}</span></small></span><i>${expanded?'−':'+'}</i></button>${shapeCardDeleteHTML(removeShapeFeature,i)}</div>${expanded?`<div class='shape-mi-card-body shape-stamp-card-body'>${shapeFeatureFields(f,i,{vertices:[]})}</div>`:''}</div>`;
  }).join('')}</div>`;
}
/* Списки элементов Fabrication: первым — тот, куда добавили последним («новый айтем — наверху», 11.12.2026; штамп и
   пескоструй вставали под всеми отверстиями и фурнитурой, аудит 13.12.2026). */
var sMarksTop='';
function shapeMarkListsHTML(items,g){
  var stamp=shapeStampCardsHTML(g),surface=shapeSandblastCardsHTML(g);
  return sMarksTop==='stamp'?stamp+items+surface:sMarksTop==='surface'?surface+items+stamp:items+stamp+surface;
}
function shapeHolePairFieldsHTML(item){
  var count=shapeHoleCount(item),row=!!item.row,triple=shapeHoleIsTriple(item),
      fields=`<label>Hole type<select ${onAct('change',shapeSetHoleCount,String(item.id??''),EL_VALUE)}><option value='1' ${count===1?'selected':''}>Hole Single</option><option value='2' ${count===2&&!row?'selected':''}>Hole Double</option><option value='3' ${triple?'selected':''}>Hole Triple</option><option value='row' ${row?'selected':''}>Hole Row</option></select></label>`;
  /* Ряд (A5): сколько отверстий, направление и шаг — как у пары. */
  if(row)fields+=`<label>Holes in row<input type='number' min='2' max='${SHAPE_HOLE_ROW_MAX}' step='1' data-hole-row-count value='${count}' ${onAct('change',shapeSetHoleRowCount,String(item.id??''),EL_VALUE)}></label>`;
  if(shapeHoleIsRow(item))fields+=`<label>${row?'Row direction':'Pair direction'}<select ${onAct('change',shapeSetHoleAxis,String(item.id??''),EL_VALUE)}><option value='horizontal' ${shapeHoleAxis(item)==='horizontal'?'selected':''}>Horizontal →</option><option value='vertical' ${shapeHoleAxis(item)==='vertical'?'selected':''}>Vertical ↑</option></select></label><label>Center-to-center distance<input id='mi_s_${esc(item.id)}' value='${esc(shapeFrac16(shapeHoleSpacing(item)))}' ${onAct('change',shapeSetHoleSpacing,String(item.id??''),EL_VALUE)}></label>`;
  else if(triple)fields+=`<label>Third hole side<select ${onAct('change',shapeSetHoleTripleDirection,String(item.id??''),EL_VALUE)}><option value='right' ${shapeHoleTripleDirection(item)==='right'?'selected':''}>Right →</option><option value='left' ${shapeHoleTripleDirection(item)==='left'?'selected':''}>Left ←</option></select></label><label>Vertical C-C<input id='mi_sv_${esc(item.id)}' value='${esc(shapeFrac16(shapeHoleTripleVSpacing(item)))}' ${onAct('change',shapeSetHoleTripleSpacing,String(item.id??''),'v',EL_VALUE)}></label><label>Horizontal C-C<input id='mi_sh_${esc(item.id)}' value='${esc(shapeFrac16(shapeHoleTripleHSpacing(item)))}' ${onAct('change',shapeSetHoleTripleSpacing,String(item.id??''),'h',EL_VALUE)}></label><small class='shape-hole-row-hint'>Holes in a straight line — Hole Row.</small>`;
  return `<div class='shape-hole-library-fields'>${fields}</div>`;
}
function shapeMarksBodyHTML(){
  var items=shapeManufacturingItems(),placing=sManufacturingPlace;
  var body=shapeMarksToolbarHTML('Hole, Stamp and Sandblast use Left/Right plus Bottom/Top references on a 1/16″ grid. Hardware binds to an edge.');
  if(placing)body+=`<div class='shape-mi-place'><b><span>${placing.moveId?'Move':'Add'}</span>: ${placing.type==='hole'?esc(shapeHoleName({count:placing.holeCount,row:placing.row})):raw(shapeManufacturingItemTitle(placing.type))}</b><span>${placing.type==='hole'?'Click the first center inside the glass, then set Left/Right and Top/Bottom exactly.':'Click near the required edge.'}</span><button class='sm' ${onAct('click',shapeCancelManufacturingPlacement)}>Cancel</button></div>`;
  var g=shapeManufacturingGeometry(),defs=shapeManufacturingEdgeDefs(g);
  /* Новый айтем — первым и открыт (владелец 11.12.2026: «чтобы новый айтем был наверху и был полностью готов к
     взаимодействию, а не нужно было скролить»). Только показ: порядок в данных держит ряды размеров на чертеже. */
  var list=`<div class='shape-mi-list'>${items.length?items.slice().reverse().map(function(item){
    var expanded=item.id===sManufacturingSelected,d=item.type==='hole'?fabParseDimStrict(item.diameter):null,summary,fields;
    if(item.type==='hole'){
      var pos=shapeManufacturingHolePosition(item,g)||{hRef:'left',vRef:'bottom',hDistance:0,vDistance:0};
      var count=shapeHoleCount(item),
          pair=shapeHoleIsRow(item)?(count>2?' · '+count+' in a row':'')+' · C-C '+shapeDim16(shapeHoleSpacing(item))+' · '+(shapeHoleAxis(item)==='vertical'?'Vertical':'Horizontal'):shapeHoleIsTriple(item)?' · V C-C '+shapeDim16(shapeHoleTripleVSpacing(item))+' · H C-C '+shapeDim16(shapeHoleTripleHSpacing(item))+' · '+(shapeHoleTripleDirection(item)==='left'?'Left':'Right'):'';
      summary=`<span data-raw>${esc('Ø '+(d&&d.ok?dimIn16(d.v):item.diameter)+pair+' · '+shapeManufacturingEdgeLabel(pos.hRef)+' '+shapeDim16(pos.hDistance)+' · '+shapeManufacturingEdgeLabel(pos.vRef)+' '+shapeDim16(pos.vDistance))}</span>`;
      fields=shapeHolePairFieldsHTML(item)+`<div class='shape-mi-hole-position-grid'>
        <div class='shape-mi-axis-card'><label>Horizontal reference<select ${onAct('change',shapeSetManufacturingHoleReference,String(item.id??''),'h',EL_VALUE)}>${shapeRefOptionsHTML('h',pos.hRef)}</select></label><label>${count>1?'Distance to first center':'Distance to center'}<input data-mi-main value='${esc(shapeFrac16(pos.hDistance))}' ${onAct('change',shapeSetManufacturingHoleDistance,String(item.id??''),'h',EL_VALUE)}><small>${shapeRefHint('h',pos.hRef)}</small></label><div class='shape-ref-pick-row'>${shapeRefPickHTML(String(item.id??''),'h',pos)}</div></div>
        <div class='shape-mi-axis-card'><label>Vertical reference<select ${onAct('change',shapeSetManufacturingHoleReference,String(item.id??''),'v',EL_VALUE)}>${shapeRefOptionsHTML('v',pos.vRef)}</select></label><label>${count>1?'Distance to first center':'Distance to center'}<input value='${esc(shapeFrac16(pos.vDistance))}' ${onAct('change',shapeSetManufacturingHoleDistance,String(item.id??''),'v',EL_VALUE)}><small>${shapeRefHint('v',pos.vRef)}</small></label><div class='shape-ref-pick-row'>${shapeRefPickHTML(String(item.id??''),'v',pos)}</div></div>
      </div><label>Diameter<input id='mi_d_${esc(item.id)}' value='${esc(item.diameter)}' ${onAct('input',shapeSetManufacturingField,String(item.id??''),'diameter',EL_VALUE)} ${onAct('change',render)}></label>`+shapeDimControlsHTML(item.id,[{key:'h',label:'Horizontal'},{key:'v',label:'Vertical'}].concat(shapeHoleIsRow(item)?[{key:'c',label:'C-C'}]:shapeHoleIsTriple(item)?[{key:'cv',label:'Vertical C-C'},{key:'ch',label:'Horizontal C-C'}]:[]));
    }else{
      /* Навигация у фурнитуры теперь та же, что у отверстия: сначала край, затем
         привязка и расстояние ДО ЦЕНТРА. Раньше край всегда мерился от низа или
         слева, и патч у верхнего угла приходилось задавать длинным числом от
         противоположного конца. */
      var edge=item.edge||'left',
          cut=shapeMiCutout(item),
          ed=shapeMiEdgeDefs(item,g,defs)[edge],
          len=ed?ed.len:0,
          max=ed?shapeDim16(len*shapeMiRun(item,ed)):'—';
      var vertical=(edge==='left'||edge==='right'),
          fromEnd=shapeMiRefIsEnd(item.id),
          by=shapeMiBy(item,ed),
          run=shapeMiRun(item,ed),
          shown=shapeMiShownDistance(item,len,run);
      var refOpts=vertical?[['start','Bottom'],['mid','Center'],['end','Top']]:[['start','Left'],['mid','Center'],['end','Right']],
          mid=shapeMiRefIsMid(item.id);
      /* Кромки, на которой метка стояла, больше нет — первой строкой «Removed edge»: выбрать заново. */
      var all=shapeMiAllEdges(g),own=shapeMiOwnEdge(item,g),lost=!!item.onEdge&&!own&&!cut;
      var edgeVal=cut?'cut:'+cut.id+':'+edge:own?'on:'+own.id:lost?'':edge;
      var edgeOpts=(lost?[['','Removed edge — pick one']]:[])
        .concat(['left','right','bottom','top'].filter(function(k){return !defs[k]||defs[k].edge===k;}).map(function(k){return [k,shapeManufacturingEdgeLabel(k)];}))
        .concat(all.filter(function(e){return !e.outer||own&&e.id===own.id;}).map(function(e){return ['on:'+e.id,shapeMiEdgeName(e)];}))
        .concat(...shapeCutoutFeatures().map(function(f){return ['left','right','bottom','top'].map(function(k){return ['cut:'+f.id+':'+k,shapeCutoutTitle(f)+' · '+shapeManufacturingEdgeLabel(k)];});}));
      summary=`<span data-raw>${esc(shapeMiEdgeTitle(item))}</span> · ${mid?'<span>centered</span> · ':''}<span data-raw>${esc(shapeDim16(shown)+(by?by==='h'?' ↔':' ↕':''))}</span> <span>${esc(shapeMiOriginText(edge,fromEnd&&!mid,!!cut))}</span>`;
      var byHTML=!cut&&shapeMiEdgeSlanted(ed)?`<label>Measure<select ${onAct('change',shapeSetDimBy,String(item.id??''),EL_VALUE)}>${[['','Along the edge'],['h','Horizontal ↔'],['v','Vertical ↕']].map(function(o){return `<option value='${o[0]}' ${by===o[0]?'selected':''}>${o[1]}</option>`;}).join('')}</select></label>`:'';
      fields=`<div class='shape-mi-hole-position-grid'>
        <div class='shape-mi-axis-card'><label>Edge<select ${onAct('change',shapeSetManufacturingEdge,String(item.id??''),EL_VALUE)}>${edgeOpts.map(function(o){return `<option value='${esc(o[0])}' ${edgeVal===o[0]?'selected':''}>${esc(o[1])}</option>`;}).join('')}</select><small>glass edge or cutout edge</small></label></div>
        <div class='shape-mi-axis-card'><label>Reference<select ${onAct('change',shapeSetDimRef,String(item.id??''),'e',EL_VALUE)}>${refOpts.map(function(o){return `<option value='${o[0]}' ${shapeMiRef(item.id)===o[0]?'selected':''}>${o[1]}</option>`;}).join('')}</select></label>${byHTML}<label>Distance to center<input data-mi-main value='${esc(shapeFrac16(shown))}' ${onAct('change',shapeSetManufacturingDistance,String(item.id??''),EL_VALUE)}><small><span>${esc(shapeMiOriginText(edge,fromEnd,!!cut,mid))}</span> · <span>${by==='h'?'Edge width':by==='v'?'Edge height':'Edge length'}</span> <span data-raw>${esc(max)}</span></small></label></div>
      </div>`+shapeMiOnRadiusHTML(item,g)+shapeMarkModelFieldHTML(item)+shapeDimControlsHTML(item.id,[{key:'e',label:'Dimension on the drawing'}]);
    }
    return `<div class='shape-mi-card${expanded?' selected expanded':''}' data-mi-card='${esc(item.id)}'><div class='shape-mi-card-head'><button type='button' class='shape-mi-card-toggle' ${onAct('click',shapeMiCardSet,expanded?null:String(item.id??''))}><span class='shape-mi-kind ${esc(item.type)}'>${esc(shapeManufacturingShort(item.type,item))}</span><span><b>${shapeMarkTitleHTML(item)}</b><small>${shapeCutFlagHTML(false)}${summary}</small></span><i>${expanded?'−':'+'}</i></button>${shapeCardDeleteHTML(shapeRemoveManufacturingItem,String(item.id??''))}</div>${expanded?`<div class='shape-mi-card-body'>${fields}<label>Note<input data-raw value='${esc(item.note||'')}' ${onAct('input',shapeSetManufacturingField,String(item.id??''),'note',EL_VALUE)}></label><div class='shape-mi-actions'><button class='sm' ${onAct('click',shapeMoveManufacturingItem,String(item.id??''))}>Pick on drawing</button></div></div>`:''}</div>`;
  }).join(''):(shapeStampFeatures().length||shapeSurfaceMarkFeatures().length?'':'<div class="empty compact">No items yet</div>')}</div>`;
  body+=shapeMarkListsHTML(list+shapeNotchCardsHTML(),g);
  return body;
}
