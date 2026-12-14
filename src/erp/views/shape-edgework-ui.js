/* =====================================================================
   erp/views/shape-edgework-ui · секция «Edge processing» в окне Shape
   Работы по кромкам галочками: строка — кромка, столбец — работа; у митры угол и сторона, у бевела ширина и сторона.
   Вкладки стёкол: All lites правит общую обработку фигуры, вкладка стекла — только его. Подсказка «from glass» —
   какая обработка уйдёт в производство, если галочку не ставить.
   Вынесено из view/sales/shape-ui 14.12.2026 без смены поведения.
   В build/manifest.json файл стоит раньше shape-production-ui: та при загрузке оборачивает shapeEdgeworkEditor
   (полоса AR · All around). Поставить позже — страница не запустится.
   IN : фигура в редакторе (sDraft.edgeOps, sDraft.lites, shapeGroups, shapeEditorLites, shapeLiteOpsDraft —
        view/sales/shape-ui); правила взаимного исключения работ (shapeProdToggleOps — views/shape-production-ui);
        обработка стекла строки (erp/sales)
   OUT: shapeEdgeworkEditor — секция; toggleShapeEdgeOp, setShapeOpParam — запись в фигуру;
        sEdgeLite — выбранная вкладка стекла (её сбрасывают входы в редактор и erp/sales/orders)
   ===================================================================== */

/* Rough Arris, Flat Polish и CNC Shape Polish — взаимоисключающие базовые
   обработки: на кромке может быть ровно одна. Выбор новой ПОДМЕНЯЕТ прежнюю,
   а не добавляется к ней. Раньше кнопка просто дописывала операцию, и выбор
   CNC поверх уже стоявшей полировки давал ошибку «mutually exclusive
   finishes» и блокировал рез — вместо того, чтобы сделать очевидное. */
/* Переключатель обработки кромки ОДИН на проект: раньше рядом жило второе
   определение в shape-production-ui.js, и правки в этом расходились с тем, что
   реально работало. Логика значений по умолчанию и взаимного исключения
   базовых обработок — в shapeProdToggleOps. */
function toggleShapeEdgeOp(groupIndex,opIndex,on){
  var g=shapeGroupAt(groupIndex),type=SHAPE_EDGE_OPS[opIndex];if(!g||!type)return;
  /* Выбран конкретный лайт — пишем в его обработку, она перекрывает общую. */
  var store=sEdgeLite==null?(sDraft.edgeOps||(sDraft.edgeOps={})):shapeLiteOpsDraft(sEdgeLite,g.id).edgeOps;
  var list=shapeProdToggleOps(store[g.id]||[],type,on);
  if(list.length)store[g.id]=list;else delete store[g.id];
  if(on&&sEdgeLite==null)shapeSetEdgeClean([g.id],false);
  /* «Все лайты» означает ВСЕ: правка на этой вкладке снимает собственную
     обработку лайтов по этой кромке, иначе выбор молча не срабатывал бы —
     у лайта своя обработка сильнее общей. Отступ лайта не трогаем: это
     геометрия, а не кромка. */
  if(sEdgeLite==null&&sDraft.lites)Object.keys(sDraft.lites).forEach(function(key){
    var spec=sDraft.lites[key];
    if(spec&&spec.edgeOps&&spec.edgeOps[g.id])delete spec.edgeOps[g.id];
  });
  render();
}
function setShapeOpParam(groupIndex,type,k,v){
  var op=shapeOperationAt(groupIndex,type);
  if(op&&type==='Mitering'&&k==='angle'){
    v=salesMiterAngleIn(v);
    if(v==null){refreshShapeEditor();return;}
  }
  if(op)op[k]=v;
  refreshShapeEditor();
}
/* Раскладка формы по лайтам. Ступенчатый пакет: у первого стекла контур формы,
   а второе меньше на отступ — поэтому у лайта есть свой inset по кромкам и своя
   обработка. Пока выбран «Все лайты», правится общая обработка формы. */
/* объявлено var, а не let: sales/orders.js загружается раньше и сбрасывает
   вкладку при открытии формы из строки заказа. */
var sEdgeLite=null;
/* Есть ли под этой вкладкой склейка. Полировка склеенной кромки предлагается
   только там, где склеивать есть что: на вкладке конкретного лайта — по нему,
   на «All lites» — только когда ламинированы ВСЕ (иначе операция уехала бы на
   обычное стекло вместе с общей обработкой формы). Библиотечная форма про
   makeup ничего не знает — там гейтить не по чему, показываем всё. */
function shapeEditorLamiAllowed(){
  var lites=shapeEditorLites();
  if(!lites.length)return true;
  if(sEdgeLite==null)return lites.every(function(l){return l.laminated;});
  var one=lites.find(function(l){return l.index===sEdgeLite;});
  return !!(one&&one.laminated);
}
function setShapeEdgeLite(v){sEdgeLite=v===''||v==null?null:+v;render();}
/* Кромка без базовой обработки уйдёт в производство с той, что задана на
   стекле строки (арис до 8 mm, полировка от 10 mm). Всё, что задано ЗДЕСЬ, —
   база номер один и её перекрывает; подсказка показывает, что применится,
   если тут не трогать ничего. */
function shapeBaseEdgeworkHint(has,edgeId){
  var order=salesSheetOrder();
  if(!salesBridge||salesBridge.kind!=='shape'||!order)return '';
  if(SHAPE_PRIMARY_FINISHES.some(function(t){return has(t);}))return '';
  if(edgeId!=null&&(sDraft.edgeClean||[]).indexOf(edgeId)>=0){
    return `<small class='shape-edge-base' title='No edgework'><span>clean cut</span></small>`;
  }
  var line=(order.lines||[]).find(function(l){return l.id===salesBridge.lineId;});
  var kind=line?salesLineBaseEdgeworkKind(line,order):'';
  if(!kind)return '';
  return `<small class='shape-edge-base' title='${esc(glassBaseEdgeworkLabel(kind))}'>`
    +`<span>from glass</span> <span data-raw>${esc(kind==='polish'?'Flat':'Rough')}</span></small>`;
}
/* Вкладки лайтов: «Все лайты» правит общую обработку формы, вкладка лайта —
   его отступ и его кромку. Показываем только когда лайтов больше одного. */
function shapeEdgeLiteTabs(){
  if(salesBridge&&salesBridge.kind==='shape'&&salesBridge.liteIndex!=null)return '';
  var lites=shapeEditorLites();
  if(lites.length<2)return '';
  function tab(on,value,html){
    return `<button type='button' class='${on?'on':''}' ${onAct('click',setShapeEdgeLite,value)}>${html}</button>`;
  }
  var tabs=lites.map(function(l){
    var spec=(sDraft.lites||{})[String(l.index)]||{};
    var marks=Object.keys(spec.inset||{}).length+Object.keys(spec.edgeOps||{}).length;
    return tab(sEdgeLite===l.index,l.index,`${esc(l.label)}${l.mm?' · '+esc(l.mm)+' mm':''}${marks?' <i>'+marks+'</i>':''}`);
  }).join('');
  var note=sEdgeLite==null
    ?'Shape-wide edgework: applies to every lite unless the lite has its own.'
    :'Edgework of this glass. Empty = the Shape-wide one, or the base edgework of the glass.'
      +' Lite geometry lives in the “Lites of the unit” section.';
  if(shapeEditorLamiAllowed()&&lites.some(function(l){return l.laminated;})){
    note+=' Laminate: ordinary polish runs on each ply BEFORE lamination, Lami Polish on the laminated edge AFTER.';
  }
  return `<div class='shape-lite-tabs'>${tab(sEdgeLite==null,'','All lites')}${tabs}</div><div class='shape-lite-note'>${note}</div>`;
}
/* Какие операции показывать колонками. Индекс чекбокса берётся из ГЛОБАЛЬНОГО
   SHAPE_EDGE_OPS, поэтому сокращение этого списка не сдвигает toggle. */
function shapeEditorEdgeOps(){
  return shapeEditorLamiAllowed()?SHAPE_EDGE_OPS:SHAPE_EDGE_OPS.filter(function(t){return !shapeIsLamiOnlyOp(t);});
}
function shapeEdgeworkEditor(){
  var groups=shapeGroups(),edgeNames=shapeEdgeNames(shapeDraftGeometry());
  function section(cls,hint,state,body){
    return `<div class='shape-subsection shape-accordion${cls}' id='shapeEdgeworkEditor'>`
      +`<button type='button' class='shape-accordion-head' ${onAct('click',toggleShapeSection,'edgework')}>`
      +`<span><b>Edge processing</b><small>${hint}</small></span>`
      +`<span class='shape-accordion-state'>${state}<i>${sEdgeworkOpen?'−':'+'}</i></span></button>${sEdgeworkOpen?body():''}</div>`;
  }
  if(!groups.length)return section(' shape-edgework-disabled','Waiting for a valid physical contour','finish shape dimensions',function(){
    return `<div class='shape-accordion-body'><div class='validation-box badbox'>Finish the main contour first —`
      +` Edge processing will appear automatically when all physical edges are defined.</div></div>`;
  });

  /* Обработка открытой вкладки: общая или одного стекла. */
  function storeOfTab(){
    if(sEdgeLite==null)return sDraft.edgeOps||{};
    var spec=sDraft.lites&&sDraft.lites[String(sEdgeLite)];
    return spec&&spec.edgeOps||{};
  }
  function option(value,on,text){return `<option value='${value}' ${on?'selected':''}>${text}</option>`;}
  function sidePick(gi,type,options){
    return `<label>Side<select ${onAct('change',setShapeOpParam,gi,type,'side',EL_VALUE)}>${options}</select></label>`;
  }
  function miterFields(gi,miter){
    var side=miter.side||'back',angle=onAct('change',setShapeOpParam,gi,'Mitering','angle',EL_VALUE);
    return `<label>Miter${salesMiterAngleField(miter.angle,angle)}</label>`
      +sidePick(gi,'Mitering',option('back',side==='back','Back mitre')+option('front',side==='front','Front mitre'));
  }
  function bevelFields(gi,bevel){
    var side=bevel.side||'front';
    return `<label>Bevel width<input value='${esc(bevel.width)}' ${onAct('input',setShapeOpParam,gi,'Beveling','width',EL_VALUE)}></label>`
      +sidePick(gi,'Beveling',option('front',side==='front','Front bevel')+option('back',side==='back','Back bevel'));
  }
  function edgeRow(g,gi){
    var ops=storeOfTab()[g.id]||[];
    var opOf=function(type){return ops.find(function(o){return o.type===type;});};
    var has=function(type){return !!opOf(type);};
    var miter=opOf('Mitering'),bevel=opOf('Beveling');
    var checks=shapeEditorEdgeOps().map(function(t){
      var toggle=onAct('change',toggleShapeEdgeOp,gi,SHAPE_EDGE_OPS.indexOf(t),EL_CHECKED);
      return `<label class='shape-op-compact ${has(t)?'on':''}' title='${esc(t)}'>`
        +`<input type='checkbox' ${has(t)?'checked':''} ${toggle}><span>${esc(shapeEdgeOpShort(t))}</span></label>`;
    }).join('');
    var params=miter||bevel
      ?`<div class='shape-edge-params'>${miter?miterFields(gi,miter):''}${bevel?bevelFields(gi,bevel):''}</div>`:'';
    var hint=sEdgeLite==null?shapeBaseEdgeworkHint(has,g.id):'';
    return `<div class='shape-edgework-row'><span class='shape-edge-code'><b>${esc(edgeNames[g.id]||g.id)}</b>`
      +`<small>${dimIn16(g.length)}</small>${hint}</span>${checks}${params}</div>`;
  }
  var count=Object.keys(sDraft.edgeOps||{}).reduce(function(n,id){return n+(sDraft.edgeOps[id]||[]).length;},0);
  return section('',`${groups.length} physical edges · allowance and routing`,count?count+' operations':'no processing',function(){
    var shown=shapeEditorEdgeOps();
    var labels=shown.map(function(t){return '<span>'+esc(shapeEdgeOpShort(t))+'</span>';}).join('');
    return `<div class='shape-edgework-scroll'>`
      +`<div class='shape-edgework-matrix${shown.length>5?' compact':''}' style='--edge-ops:${shown.length}'>${shapeEdgeLiteTabs()}`
      +`<div class='shape-edgework-row shape-edgework-labels'><span>Edge work</span>${labels}</div>`
      +`${groups.map(edgeRow).join('')}</div></div>`;
  });
}
