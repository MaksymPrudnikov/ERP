/* =====================================================================
   erp/sales/service-sets · service-set-v1
   Наборы кромки на весь заказ и один снимок Effective Production строки.
   Shape остаётся независимой; цены и заказы живут в ERP.
   IN : строки заказа (erp/sales/data), фигуры и рез (modules/shape/*)
   OUT: salesLineGeometryShape, salesEffectiveCuttingPlan,
        salesEffectiveProductionSnapshot, salesServiceOps, SALES_SERVICE_SET_OPS
   ===================================================================== */

/* Набор — рецепт на много строк, и makeup он не знает. Лами-полировка в нём
   есть, но при применении она ложится ТОЛЬКО на строки со склейкой: на
   обычном стекле её выполнить нечем. Пропуск не молчаливый — он виден в
   предпросмотре массового применения. */
const SALES_SERVICE_SET_OPS=SHAPE_EDGE_OPS;
function salesSetOpLists(set){
  if(!set)return [];
  var s=set.sides||{};
  return set.mode==='perimeter'?[set.perimeter]:[s.A,s.B,s.C,s.D,s.other];
}
function salesSetHasLamiOps(set){
  return salesSetOpLists(set).some(function(list){
    return salesServiceOps(list).some(function(o){return shapeIsLamiOnlyOp(o.type);});
  });
}
function salesLineIsLaminated(line,order){
  return salesLineLites(line,order).some(function(l){return l.laminated;});
}

function salesServiceClone(x){return JSON.parse(JSON.stringify(x==null?null:x));}
function salesServicePlain(x){return x&&typeof x==='object'&&!Array.isArray(x)?x:{};}
function salesServiceOps(raw){return (Array.isArray(raw)?raw:[]).map(shapeNormalizeOp).filter(Boolean);}
function salesServiceOpSignature(op){return [op.type,op.angle||'',op.width||'',op.side||''].join('|');}
function salesServiceOpsSignature(raw){return salesServiceOps(raw).map(salesServiceOpSignature).sort().join('||');}
function salesServiceSameOps(a,b){return salesServiceOpsSignature(a)===salesServiceOpsSignature(b);}

function salesNormalizeServiceSet(raw,index){
  raw=salesServicePlain(raw);
  var mode=raw.mode==='perimeter'?'perimeter':'sides',sides=salesServicePlain(raw.sides),code=salesString(raw.code).toUpperCase();
  return {
    id:salesEntityId(raw.id,'SVC'),
    code:code||('S'+((index||0)+1)),
    name:salesString(raw.name),
    mode:mode,
    sides:{A:salesServiceOps(sides.A),B:salesServiceOps(sides.B),C:salesServiceOps(sides.C),D:salesServiceOps(sides.D),other:salesServiceOps(sides.other)},
    perimeter:salesServiceOps(raw.perimeter),
    createdAt:salesString(raw.createdAt),updatedAt:salesString(raw.updatedAt)
  };
}

function salesNormalizeServiceOverrides(raw){
  raw=salesServicePlain(raw);var edges=salesServicePlain(raw.edges),out={};
  Object.keys(edges).forEach(function(id){if(/^[A-Za-z0-9:_-]{1,96}$/.test(id))out[id]=salesServiceOps(edges[id]);});
  return {pinnedTopology:salesString(raw.pinnedTopology),edges:out};
}

function salesNormalizeSideMap(raw){
  raw=salesServicePlain(raw);var out={A:[],B:[],C:[],D:[],other:[]},seen=Object.create(null);
  ['A','B','C','D','other'].forEach(function(k){
    (Array.isArray(raw[k])?raw[k]:[]).forEach(function(id){id=salesString(id);if(id&&!seen[id]){seen[id]=true;out[k].push(id);}});
  });
  return Object.keys(out).some(function(k){return out[k].length;})?out:null;
}

/* Нормализация включается до storage.boot(), поэтому старые заказы мигрируют на лету. */
const __salesServiceNormalizeLine=normalizeSalesOrderLine;
normalizeSalesOrderLine=function(line){
  var src=salesServicePlain(line),out=__salesServiceNormalizeLine(src);
  out.serviceSetId=salesRefId(src.serviceSetId);
  out.liteShapes=normalizeSalesLiteShapes(src.liteShapes);
  out.serviceOverrides=salesNormalizeServiceOverrides(src.serviceOverrides);
  out.sideMap=salesNormalizeSideMap(src.sideMap);
  out.sideMapTopology=salesString(src.sideMapTopology);
  return out;
};

const __salesServiceNormalizeOrder=normalizeSalesOrder;
normalizeSalesOrder=function(order){
  var src=salesServicePlain(order),out=__salesServiceNormalizeOrder(src),usedIds=Object.create(null),usedCodes=Object.create(null);
  out.serviceSets=(Array.isArray(src.serviceSets)?src.serviceSets:[]).map(salesNormalizeServiceSet).map(function(set,i){
    while(usedIds[set.id])set.id=salesUid('SVC');usedIds[set.id]=true;
    if(!set.code||usedCodes[set.code]){var n=i+1;do{set.code='S'+n++;}while(usedCodes[set.code]);}
    usedCodes[set.code]=true;return set;
  });
  /* Base normalizer recreates line objects, so restore service fields from raw rows. */
  var rawLines=Array.isArray(src.lines)?src.lines:[];
  out.lines=(out.lines||[]).map(function(line,i){
    var raw=salesServicePlain(rawLines[i]);
    line.serviceSetId=salesRefId(raw.serviceSetId);
    line.liteShapes=normalizeSalesLiteShapes(raw.liteShapes);
    line.serviceOverrides=salesNormalizeServiceOverrides(raw.serviceOverrides);
    line.sideMap=salesNormalizeSideMap(raw.sideMap);
    line.sideMapTopology=salesString(raw.sideMapTopology);
    return line;
  });
  return out;
};

function salesServiceSetById(order,id){return (order&&order.serviceSets||[]).find(function(set){return set.id===id;})||null;}
function salesServiceSetUsage(order,id){return (order&&order.lines||[]).filter(function(line){return line.serviceSetId===id;}).length;}
function salesNextServiceSetCode(order){var used=new Set((order&&order.serviceSets||[]).map(function(s){return s.code;})),n=1,code;do{code='S'+n++;}while(used.has(code));return code;}
function salesServiceSetFormula(set){
  if(!set)return '—';
  function txt(ops){var a=salesServiceOps(ops);return a.length?a.map(function(o){return o.type==='Rough Arris'?'Rough':o.type==='Flat Polish'?'Flat':o.type==='CNC Shape Polish'?'CNC':o.type==='Mitering'?'Miter '+(o.angle||45)+'°':'Bevel '+(o.width||'1');}).join(' + '):'—';}
  if(set.mode==='perimeter')return 'ALL = '+txt(set.perimeter);
  return ['A','B','C','D','other'].map(function(k){return (k==='other'?'OTHER':k)+' = '+txt(set.sides[k]);}).join(' · ');
}

function salesLineHasRectGeometry(line){return !!(line&&(+line.width16||0)>0&&(+line.height16||0)>0);}
function salesImplicitRectShape(line){
  if(!salesLineHasRectGeometry(line))return null;
  var w=(+line.width16||0)/16,h=(+line.height16||0)/16;
  return {id:'IMPLICIT-RECT-'+(line.id||'LINE'),name:'Order-line rectangle',type:'rectangle',w:String(w),h:String(h),thickness:'6',edgeOps:{},features:[],manufacturingItems:[],source:{kind:'drawn'}};
}
function salesLineGeometryShape(line){return salesShapeByRef(line&&line.shapeRef)||salesImplicitRectShape(line);}

function salesShapePhysicalEdges(shape){
  if(!shape)return [];
  if(String(shape.id||'').indexOf('IMPLICIT-RECT-')===0){
    var w=+shape.w||0,h=+shape.h||0;
    /* Canonical order follows the physical boundary: A left, B bottom, C right, D top. */
    return [
      {id:'A',type:'line',length:h,p1:[0,h],p2:[0,0],parentEdges:[]},
      {id:'B',type:'line',length:w,p1:[0,0],p2:[w,0],parentEdges:[]},
      {id:'C',type:'line',length:h,p1:[w,0],p2:[w,h],parentEdges:[]},
      {id:'D',type:'line',length:w,p1:[w,h],p2:[0,h],parentEdges:[]}
    ];
  }
  if(shapeIsDxfSource(shape))return ShapeModule.dxfEdges(shape);
  try{
    var geo=shapeGeometry(shapeDefToLine(shape));if(!geo||!geo.ok)return [];
    return shapeEdgeGroups(geo).map(function(group){
      var parents=[];(group.segments||[]).forEach(function(seg){(seg.parentEdges||[]).forEach(function(id){if(parents.indexOf(id)<0)parents.push(id);});});
      (group.parentEdges||[]).forEach(function(id){if(parents.indexOf(id)<0)parents.push(id);});
      var seg=group.segments&&group.segments[0];
      return Object.assign({},group,{p1:seg&&seg.p1,p2:seg&&seg.p2,parentEdges:parents,length:+group.length||0});
    });
  }catch(e){return [];}
}

function salesShapeEdgeClean(shape,edge){
  if(!shape||String(shape.id||'').indexOf('IMPLICIT-RECT-')===0)return false;
  return shapeEdgeIsClean(shape,[edge.id].concat(Array.isArray(edge.parentEdges)?edge.parentEdges:[]));
}
function salesShapeOpsForPhysicalEdge(shape,edge){
  if(!shape||String(shape.id||'').indexOf('IMPLICIT-RECT-')===0)return [];
  var all=[],ids=[edge.id].concat(Array.isArray(edge.parentEdges)?edge.parentEdges:[]),seen=Object.create(null);
  ids.forEach(function(id){shapeEdgeOps(shape,id).forEach(function(op){op=shapeNormalizeOp(op);if(!op)return;var key=salesServiceOpSignature(op);if(!seen[key]){seen[key]=true;all.push(op);}});});
  return all;
}

function salesMappedSide(line,edgeId){
  var map=line&&line.sideMap;if(!map)return '';
  for(var i=0;i<5;i++){var k=['A','B','C','D','other'][i];if((map[k]||[]).indexOf(edgeId)>=0)return k;}
  return '';
}

function salesSideForPhysicalEdge(line,edge){
  var id=edge&&edge.id||'';
  if(['A','B','C','D'].indexOf(id)>=0)return id;
  for(var i=0;i<4;i++){var k=['A','B','C','D'][i];if(new RegExp('^'+k+'\\d+$').test(id))return k;}
  var mapped=salesMappedSide(line,id);if(mapped)return mapped;
  if(/^seg\d+$/i.test(id))return 'unmapped';
  var parents=Array.isArray(edge&&edge.parentEdges)?edge.parentEdges:[];
  for(i=0;i<parents.length;i++)if(['A','B','C','D'].indexOf(parents[i])>=0)return parents[i];
  return 'other';
}

function salesDxfSideMapClassified(line,shape){
  var edges=shape&&shapeIsDxfSource(shape)?ShapeModule.dxfEdges(shape):[];
  return !!(edges.length&&line&&line.sideMap&&edges.every(function(edge){return !!salesMappedSide(line,edge.id);}));
}
function salesDxfSideMapCurrent(line,shape){
  var key=shape&&shapeIsDxfSource(shape)?ShapeModule.dxfTopologyFingerprint(shape):'';
  return !!(key&&line&&line.sideMapTopology===key);
}
function salesDxfMappingComplete(line,shape){return !!(salesDxfSideMapClassified(line,shape)&&salesDxfSideMapCurrent(line,shape));}

function salesHasLineEdgeOverrides(line){return !!Object.keys((line&&line.serviceOverrides&&line.serviceOverrides.edges)||{}).length;}
function salesDxfOverrideStale(line,shape){
  if(!shape||!shapeIsDxfSource(shape)||!salesHasLineEdgeOverrides(line))return false;
  var key=ShapeModule.dxfTopologyFingerprint(shape),pinned=line.serviceOverrides&&line.serviceOverrides.pinnedTopology;
  return !pinned||pinned!==key;
}

/* Единый snapshot. Он не занимается машинным offset — поэтому известные Services
   не исчезают только из-за того, что Cutting сейчас blocked. */
function salesEffectiveProductionSnapshot(line,shape,order){
  order=salesOrderArg(order);shape=shape||salesLineGeometryShape(line);
  if(!shape)return {valid:false,reason:'Line needs Width and Height or a Shape.',groups:[]};
  var set=salesServiceSetById(order,line&&line.serviceSetId);
  if(line&&line.serviceSetId&&!set)return {valid:false,reason:'Referenced Bulk Service Set is missing.',groups:[],shape:shape};
  if(salesDxfOverrideStale(line,shape))return {valid:false,reason:'DXF line override belongs to another physical contour. Review or clear it before production.',groups:[],shape:shape,overrideStale:true};
  /* Источник кромки ровно один — форма строки. Если на кромке формы ничего не
     задано, действует базовая кромка её стекла (арис до 8 mm, полировка от
     10 mm — правило владельца, переопределяется на самом продукте).
     Edgework Set больше НЕ участвует в расчёте: он был третьим источником,
     молча затирал обработку формы и переживал её смену. Ручных правок кромки
     на строке тоже нет — хранить нечего, значит устаревать нечему. */
  var lites=salesLineLites(line,order),baseOps=salesLineBaseEdgeworkOps(line,order),physical=salesShapePhysicalEdges(shape),mappingPending=false,groups=[];
  for(var i=0;i<physical.length;i++){
    var edge=physical[i],shapeOps=salesShapeOpsForPhysicalEdge(shape,edge),side=salesSideForPhysicalEdge(line,edge),setOps=[],ops=shapeOps,source='Shape';
    /* Clean cut (владелец, 26.11.2026): кромка без обработки — базовая кромка
       стекла на неё не встаёт, строки в счёте и станции кромки нет. */
    var clean=!shapeOps.length&&salesShapeEdgeClean(shape,edge);
    if(clean)source='Clean cut';
    else if(!ops.length&&baseOps.length){ops=baseOps;source='Glass';}
    var v=ShapeModule.validateEdgeOperations(ops,edge.id);
    if(!v.ok)return {valid:false,reason:v.reason,groups:groups,shape:shape,set:set,operationConflict:true,mappingPending:mappingPending};
    groups.push({id:edge.id,length:+edge.length||0,side:side,source:source,clean:clean,p1:edge.p1,p2:edge.p2,parentEdges:edge.parentEdges||[],shapeOps:salesServiceOps(shapeOps),setOps:salesServiceOps(setOps),ops:salesServiceOps(ops),allowance:null});
  }
  /* Пакет 10 + 6 — это два разных стекла: у каждого своя базовая кромка, свой
     припуск и свой размер реза. Поэтому кроме общей геометрии снимок несёт
     раскладку ПО ЛАЙТАМ; обработка, заданная на форме, одинакова для всех
     лайтов (контур один), а различаются они базовой кромкой и толщиной. */
  var liteViews=lites.map(function(lite){
    /* У лайта может быть СВОЯ форма — тогда и кромки у него свои, а общий
       контур строки к нему отношения не имеет. */
    var ownShape=salesLineLiteShape(line,lite.index);
    if(ownShape){
      var ownEdges=salesShapePhysicalEdges(ownShape);
      return Object.assign({},lite,{shape:ownShape,ownShape:true,groups:ownEdges.map(function(edge){
        var ops=salesShapeOpsForPhysicalEdge(ownShape,edge);
        var src='Shape · lite';
        if(!ops.length&&salesShapeEdgeClean(ownShape,edge))src='Clean cut';
        else if(!ops.length&&lite.baseOps.length){ops=lite.baseOps;src='Glass';}
        return {id:edge.id,length:+edge.length||0,side:salesSideForPhysicalEdge(line,edge),ops:salesServiceOps(ops),source:src,allowance:null,p1:edge.p1,p2:edge.p2};
      })});
    }
    return Object.assign({},lite,{shape:shape,ownShape:false,groups:groups.map(function(g){
      /* Порядок источников на кромке лайта: своя обработка лайта на форме →
         общая обработка формы → базовая кромка стекла этого лайта. */
      var own=salesServiceOps((shapeLiteSpec(shape,lite.index).edgeOps||{})[g.id]||[]);
      var liteOps=own.length?own:(g.shapeOps.length?g.shapeOps:g.clean?[]:lite.baseOps);
      var src=own.length?'Shape · lite':(g.shapeOps.length?'Shape':g.clean?'Clean cut':'Glass');
      return {id:g.id,length:g.length,side:g.side,ops:salesServiceOps(liteOps),source:src,allowance:null};
    })});
  });
  /* Полировка склеенной кромки на обычном стекле — не опечатка в данных, а
     работа, которую цех физически не выполнит: склеивать нечего. Молча выбросить
     её нельзя (операция оплачиваемая), поэтому строка встаёт на проверку с
     конкретной причиной: какой лайт и почему. */
  for(var li=0;li<liteViews.length;li++){
    var lv=liteViews[li];
    if(lv.laminated)continue;
    for(var lg2=0;lg2<lv.groups.length;lg2++){
      var bad=lv.groups[lg2].ops.find(function(o){return shapeIsLamiOnlyOp(o.type);});
      if(bad)return {valid:false,reason:bad.type+' applies to a laminated lite only. '+lv.label+' is a single glass.',
                     groups:groups,shape:shape,set:set,lamiMisapplied:true,mappingPending:mappingPending};
    }
  }
  /* Если у лайтов кромка разная, карточка кромки не должна выдавать одну из них
     за общую: помечаем такие кромки, а раскладка по лайтам показана ниже. */
  groups.forEach(function(g){
    var sigs={},first=null;
    liteViews.forEach(function(lv){
      var lg=lv.groups.find(function(x){return x.id===g.id;});
      if(lg&&!first)first=lg;
      sigs[lg?salesServiceOpsSignature(lg.ops):'']=true;
    });
    g.liteVaries=Object.keys(sigs).length>1;
    /* Карточка кромки обязана показывать то, что реально уйдёт в производство:
       обработка лайта сильнее общей, и если показать общую, экран соврёт. */
    g.effectiveOps=first?salesServiceOps(first.ops):salesServiceOps(g.ops);
    if(first&&first.source&&!g.liteVaries)g.source=first.source;
  });
  return {valid:true,shape:shape,set:set,groups:groups,lites:liteViews,mappingPending:mappingPending,mappingClassified:shapeIsDxfSource(shape)?salesDxfSideMapClassified(line,shape):true,mappingCurrent:shapeIsDxfSource(shape)?salesDxfSideMapCurrent(line,shape):true};
}

/* Safety Border — зона, в которую раскрой не имеет права зайти вдоль скошенной
   или дуговой кромки. В контур реза она не входит НИКОГДА, но стол обязан её
   знать: это отступ до соседней детали. И она входит в оплачиваемый габарит —
   лист расходуется из-за скоса, который заказал клиент. До этой правки бордер
   считался только внутри Shape и в заказной payload не попадал вовсе. */
/* Бордер ламината — по толщине плиты: «каждое стекло ломается отдельно», юнитом оно становится только на склейке
   (владелец, 04.12.2026). Плиты разные — по толстой, как припуск. */
function salesBorderMm(lite,mm){return lite&&lite.laminated&&+lite.allowanceMm>0?+lite.allowanceMm:mm;}
function salesEffectiveBorderPlan(shape,mm,finishedPoints,edgeIds,edgeTypes,cuttingPoints){
  var def=Object.assign({},shape||{},{thickness:String(mm)});
  var plan=shapeSafetyBorderPlan(def,finishedPoints||[],edgeIds||[],edgeTypes||{});
  return {border:plan,footprint:shapeBorderFootprint(cuttingPoints||[],plan)};
}
/* Припуск кромки лайта. Считается по СТЕКЛУ, которое лежит под инструментом:
   у ламината это плита — и когда её полируют по одной до склейки, и когда
   доводят составную кромку после. Суммарные 12.76 мм у 6+6 давали 3/16 вместо
   1/16, то есть рез на четверть дюйма крупнее по каждой оси.

   Плиты разной толщины (6+10) дают разные припуски — берём БОЛЬШИЙ: недорез
   необратим, лишнее снимается. Расхождение видно в карточке кромки, и там же
   его правят руками по стороне. */
function salesLiteAllowanceForOps(lite,ops,mm){
  var list=salesServiceOps(ops);
  if(!list.length)return {ok:true,value:0};
  var lam=!!(lite&&lite.laminated),th=lam&&lite.allowanceMm!=null?lite.allowanceMm:mm,best=0,r;
  for(var i=0;i<list.length;i++){
    r=ShapeModule.productionAllowanceRule(list[i],th,lam?'lami':'mono');
    if(!r.ok)return r;
    best=Math.max(best,+r.value||0);
  }
  return {ok:true,value:best};
}
/* Контур одного лайта: та же геометрия, свои припуски. Три ветки — простой
   прямоугольник строки, внешний DXF и рассчитанная форма. */
/* Порядок припуска на кромке: правка ЛАЙТА → правка формы → таблица. У
   ламината 6+10 стороны доводят по-разному, и правка принадлежит конкретному
   стеклу, а не всей строке. */
/* parents — стороны, между которыми стоит дуга: без своего числа она берёт их, как и окно фигуры (аудит 28.12.2026, №11: 1/2 на A, B, C, D и
   радиус на углу — окно показывало 41 × 61, а строка не резалась). */
function salesLiteEdgeAllowanceOverride(shape,liteIndex,edgeId,parents){
  if(liteIndex!=null){
    var spec=shapeLiteSpec(shape,liteIndex),own=spec&&spec.edgeAllowances;
    if(own){
      var v=ShapeModule.edgeAllowanceOverride({edgeAllowances:own},edgeId,parents);
      if(v!=null)return v;
    }
  }
  return ShapeModule.edgeAllowanceOverride(shape,edgeId,parents);
}
function salesEffectiveLiteContour(line,shape,groups,mm,liteIndex,lite){
  var i,ar,manual,edges=null;
  function arcSides(id){
    if(String(id).indexOf('R:')!==0)return null;
    edges=edges||salesShapePhysicalEdges(shape);var e=edges.find(function(x){return x.id===id;});return e&&e.parentEdges||null;
  }
  for(i=0;i<groups.length;i++){
    ar=salesLiteAllowanceForOps(lite,groups[i].ops,mm);
    manual=salesLiteEdgeAllowanceOverride(shape,liteIndex,groups[i].id,arcSides(groups[i].id));
    /* Предложение таблицы показываем рядом с полем ввода даже когда его
       перебили — иначе не видно, от чего цех отступил. */
    groups[i].allowanceAuto=ar.ok?ar.value:null;
    groups[i].allowanceManual=manual!=null;
    if(manual!=null){groups[i].allowance=manual;continue;}
    if(!ar.ok)return {valid:false,reason:ar.reason,allowanceRuleMissing:true};
    groups[i].allowance=ar.value;
  }
  /* Ступенчатый пакет: у лайта свой отступ внутрь от контура формы, и дальше
     припуск кромки считается уже от ЕГО контура, а не от общего. */
  var insets=groups.map(function(g){return liteIndex==null?0:shapeLiteInsetFor(shape,liteIndex,g.id);});
  var bmm=salesBorderMm(lite,mm);
  if(insets.some(function(v){return v>0;}))return salesEffectiveInsetContour(line,shape,groups,mm,insets,bmm);
  var byId=function(id){return groups.find(function(g){return g.id===id;})||{allowance:0};};
  if(String(shape.id||'').indexOf('IMPLICIT-RECT-')===0){
    var w=(+line.width16||0)/16,h=(+line.height16||0)/16;
    var a=byId('A').allowance||0,b=byId('B').allowance||0,c=byId('C').allowance||0,d=byId('D').allowance||0;
    var rectFinished=[[0,0],[w,0],[w,h],[0,h]],rectCut=[[-a,-b],[w+c,-b],[w+c,h+d],[-a,h+d]];
    var rectB=salesEffectiveBorderPlan(shape,bmm,rectFinished,['B','C','D','A'],{A:'line',B:'line',C:'line',D:'line'},rectCut);
    return {valid:true,implicitRect:true,finishedPoints:rectFinished,cuttingPoints:rectCut,finishedW:w,finishedH:h,cutW:w+a+c,cutH:h+b+d,perimeter:2*(w+h),safetyBorder:rectB.border,footprint:rectB.footprint};
  }
  if(shapeIsDxfSource(shape)){
    /* Припуск стоит на кромке, а контур — точки: у дуги их много, и все
       получают припуск своей кромки. Точки берём из самого DXF, в снимке
       строки их нет. */
    var points=shapeNormalizeSource(shape.source).preview.points.map(function(p){return p.slice();}),pointIds=ShapeModule.dxfPointEdgeIds(shape),allowById={};
    groups.forEach(function(g){allowById[g.id]=g.allowance||0;});
    if(points.length<3||pointIds.length!==points.length||!groups.length)return {valid:false,reason:'DXF physical contour is unavailable.'};
    var tangent=shapeDxfTangentAllowanceIssue(ShapeModule.dxfEdges(shape).map(function(e){return Object.assign({},e,{allowance:allowById[e.id]||0});}));if(tangent)return {valid:false,reason:tangent.reason,tangentAllowanceConflict:true};
    /* На стол — внешняя оболочка, та же, что на Cutting Shape (владелец, 10.12.2026: «внешне можно, а вовнутрь нельзя»;
       аудит 13.12.2026: батч и файлы станка резали по самой фигуре). */
    var dxfTypes={};ShapeModule.dxfEdges(shape).forEach(function(e){if(e&&e.id!=null)dxfTypes[e.id]=e.type;});
    var contour=shapePrepareCuttingContour(points,pointIds.map(function(id){return allowById[id]||0;}),pointIds,dxfTypes,shape.notchCut);
    var off=shapeOffsetVariable(contour.points,contour.dist);
    if(!off.valid)return {valid:false,reason:'Effective cutting offset failed: '+off.error};
    var fb=fabEdgeBounds(points),cb=fabEdgeBounds(off.points);
    var dxfB=salesEffectiveBorderPlan(shape,bmm,contour.points,contour.ids,dxfTypes,off.points);
    return {valid:true,external:true,fileCutouts:shapeDxfCutouts(shape),finishedPoints:points,cuttingPoints:off.points,finishedW:fb.maxX-fb.minX,finishedH:fb.maxY-fb.minY,cutW:cb.maxX-cb.minX,cutH:cb.maxY-cb.minY,perimeter:fabPolylineLength(points,true),safetyBorder:dxfB.border,footprint:dxfB.footprint};
  }
  /* Толщина формы здесь даёт только бордер: припуск каждой кромки задан ниже по плите. */
  var effective=normalizeShapeDef(salesServiceClone(shape));effective.thickness=String(bmm);effective.edgeOps={};
  groups.forEach(function(group){if(group.ops.length)effective.edgeOps[group.id]=salesServiceOps(group.ops);});
  /* ShapeModule считает контур реза сам и берёт припуск от ОДНОЙ скалярной
     толщины — посчитанные выше значения по плите иначе никуда бы не доехали.
     Отдаём их полем формы: нотчи, дуги и подготовка контура при этом работают
     прежним путём, без второго механизма переменного офсета. */
  effective.edgeAllowances={};
  groups.forEach(function(group){effective.edgeAllowances[group.id]=String(group.allowance||0);});
  var result=ShapeModule.compute(effective);
  if(!result||!result.valid)return {valid:false,reason:(result&&((result.errors&&result.errors[0])||result.reason))||'Effective Shape cutting failed.'};
  return {valid:true,external:false,effective:effective,result:result,finishedPoints:result.cutting.finishedPoints,cuttingPoints:result.cutting.points,finishedW:result.width,finishedH:result.height,cutW:result.cutting.width,cutH:result.cutting.height,perimeter:result.cutting.perimeter||fabPolylineLength(result.cutting.finishedPoints,true),safetyBorder:result.cutting.safetyBorder,footprint:result.cutting.footprint};
}
/* Зеркальный лайт: то же стекло, перевёрнутое. Отражаем контур по вертикальной
   оси его габарита и разворачиваем обход, чтобы обход остался прежним. Кромки
   сохраняют свои имена — это тот же кусок, просто повёрнутый другой стороной. */
function salesMirrorFootprint(f){
  if(!f||!f.pad)return f;
  return Object.assign({},f,{pad:Object.assign({},f.pad,{left:f.pad.right||0,right:f.pad.left||0})});
}
function salesMirrorContour(points){
  var b=fabEdgeBounds(points),sum=b.minX+b.maxX;
  return points.map(function(p){return [sum-p[0],p[1]];});
}
/* Контур лайта со ступенькой: сначала уводим готовый контур внутрь на отступ
   этого лайта, потом раздуваем на припуск его кромки. Обе операции — тот же
   переменный офсет, которым считается рез. */
function salesEffectiveInsetContour(line,shape,groups,mm,insets,bmm){
  var base=salesEffectiveLiteContour(line,shape,groups.map(function(g){return {id:g.id,length:g.length,side:g.side,ops:[],source:g.source,allowance:0};}),mm,null);
  if(!base.valid)return base;
  /* Дуга (DXF, 2D sketch, радиус, овал) — много точек одной кромки: отступ и
     припуск кромки — у каждой её точки. */
  var geo=base.result&&base.result.geometry,ids=shapeIsDxfSource(shape)?ShapeModule.dxfPointEdgeIds(shape):geo?geo.pointEdgeIds.slice():groups.map(function(g){return g.id;}),per=function(values){var by={};groups.forEach(function(g,i){by[g.id]=values[i];});return ids.map(function(id){return by[id]||0;});};
  var inner=shapeInsetVariable(base.finishedPoints,per(insets));
  if(!inner.valid)return {valid:false,reason:'Lite inset failed: '+inner.error};
  ids=inner.from.map(function(k){return ids[k];});
  /* Рез — по тому же правилу, что у всех (shapePrepareCuttingContour). */
  var types={};groups.forEach(function(g){types[g.id]='line';});
  (shapeIsDxfSource(shape)?ShapeModule.dxfEdges(shape):geo&&geo.edges||[]).forEach(function(e){types[e.id]=e.type;});
  var contour=shapePrepareCuttingContour(inner.points,per(groups.map(function(g){return g.allowance||0;})),ids,types,shape.notchCut);
  var cut=shapeOffsetVariable(contour.points,contour.dist);
  if(!cut.valid)return {valid:false,reason:'Effective cutting offset failed: '+cut.error};
  /* У сдвинутого внутрь контура кромки КОРОЧЕ — по ним и считается счёт, иначе
     клиент платил бы за длину кромки соседнего стекла. */
  groups.forEach(function(g){
    var sum=0;inner.points.forEach(function(pt,i){var next=inner.points[(i+1)%inner.points.length];if(ids[i]===g.id)sum+=Math.hypot(next[0]-pt[0],next[1]-pt[1]);});
    g.length=sum;
  });
  var fb=fabEdgeBounds(inner.points),cb=fabEdgeBounds(cut.points);
  var border=salesEffectiveBorderPlan(shape,bmm==null?mm:bmm,contour.points,contour.ids,types,cut.points);
  /* Вырезы внутри стекла отступ не двигает: они остаются на месте, и на стикере меньшего стекла — тоже (аудит 23.12.2026, №17). */
  var fg=base.result&&base.result.featureGeometry||{};
  return {valid:true,inset:true,fileCutouts:base.fileCutouts||[].concat(fg.cutouts||[],fg.hardware||[]),finishedPoints:inner.points,cuttingPoints:cut.points,
    finishedW:fb.maxX-fb.minX,finishedH:fb.maxY-fb.minY,cutW:cb.maxX-cb.minX,cutH:cb.maxY-cb.minY,
    perimeter:fabPolylineLength(inner.points,true),safetyBorder:border.border,footprint:border.footprint};
}
/* Рез считается ПО ЛАЙТАМ: у пакета 10 + 6 стёкла режутся по-разному, поэтому
   каждый лайт получает свой припуск и свой размер. Верхний уровень плана — это
   лайт с самым большим резом (по нему подбирается лист), а полная раскладка
   лежит в plan.lites. Раньше строка считалась одним куском, и любая комбинация
   разных толщин упиралась в «Exact Makeup thickness is unresolved». */
/* Припуски, с которыми фигуру строки режут на столе: обработка фигуры, а где её нет — базовая кромка стекла (от 10 мм — полировка,
   1/8″ на сторону), у ламината — по плите. liteIndex — своя форма этого стекла; без него — общая, по самому большому припуску её стёкол.
   null — плана нет. */
function salesShapeCutAllowances(shape,line,order,liteIndex){
  var own=liteIndex!=null,keep=salesLiteDraft,snap;
  if(own)salesLiteDraft={lineId:line.id,liteIndex:+liteIndex,shape:shape};
  try{snap=salesEffectiveProductionSnapshot(line,own?salesLineGeometryShape(line):shape,order);}finally{salesLiteDraft=keep;}
  if(!snap.valid)return null;
  var lites=(snap.lites||[]).filter(function(l){return own?l.index===+liteIndex:!l.ownShape;}),out={};
  for(var i=0;i<lites.length;i++)for(var j=0;j<lites[i].groups.length;j++){
    var g=lites[i].groups[j],manual=salesLiteEdgeAllowanceOverride(shape,own?null:lites[i].index,g.id),r=manual!=null?{ok:true,value:manual}:salesLiteAllowanceForOps(lites[i],g.ops,lites[i].thicknessMm);
    if(!r.ok)return null;
    out[g.id]=Math.max(out[g.id]||0,+r.value||0);
  }
  return lites.length?out:null;
}
/* Фигура для реза в окне, в файлах станка и на листе CUTTING SHAPE. Они считали припуск по самой фигуре и базовой полировки не знали:
   у 10 мм рез выходил 40 вместо 40 1/4 (аудит 28.12.2026; владелец: «полировка добавляет 1/8 на сторону»). Стол считал верно. */
function salesShapeCutDef(shape,line,order,liteIndex){
  var a=line&&order?salesShapeCutAllowances(shape,line,order,liteIndex):null;if(!a)return shape;
  return Object.assign({},shape,{edgeAllowances:Object.keys(a).reduce(function(o,id){o[id]=String(a[id]);return o;},{})});
}
function salesEffectiveCuttingPlan(line,shape,order){
  var snap=salesEffectiveProductionSnapshot(line,shape,order);if(!snap.valid)return {valid:false,blocked:true,reason:snap.reason,groups:snap.groups||[],snapshot:snap};
  shape=snap.shape;
  var fallbackMm=Number(shape.thickness)||6;
  var liteViews=(snap.lites||[]).length?snap.lites:[{index:0,label:'Lite 1',thicknessMm:fallbackMm,baseEdgework:'',groups:snap.groups.map(function(g){return {id:g.id,length:g.length,side:g.side,ops:g.ops,source:g.source,allowance:null};})}];
  var built=[],i;
  for(i=0;i<liteViews.length;i++){
    var lite=liteViews[i],mm=Number.isFinite(+lite.thicknessMm)&&+lite.thicknessMm>0?+lite.thicknessMm:null;
    var hasProcessing=lite.groups.some(function(g){return g.ops.length>0;});
    if(hasProcessing&&mm==null)return {valid:false,blocked:true,reason:'Glass thickness of '+lite.label+' is unresolved. Effective cutting is blocked.',groups:snap.groups,snapshot:snap};
    /* Своя форма лайта считается сама по себе; отступ применяется только к
       лайтам, живущим на общей форме. */
    var liteShape=lite.shape||shape;
    var contour=salesEffectiveLiteContour(line,liteShape,lite.groups,mm==null?fallbackMm:mm,lite.ownShape?null:lite.index,lite);
    if(!contour.valid)return {valid:false,blocked:true,reason:lite.label+': '+contour.reason,groups:snap.groups,snapshot:snap,allowanceRuleMissing:contour.allowanceRuleMissing,tangentAllowanceConflict:contour.tangentAllowanceConflict};
    /* Зеркало не меняет ни размеры, ни припуски — только сторону, с которой
       стекло приходит на стол. */
    /* Флаг зеркала описывает лайт ЮНИТА, поэтому живёт на общей форме строки —
       даже когда у лайта своя геометрия. */
    if(shapeLiteMirrored(shape,lite.index)||(lite.ownShape&&shapeLiteMirrored(liteShape,lite.index))){
      contour=Object.assign({},contour,{mirrored:true,
        finishedPoints:salesMirrorContour(contour.finishedPoints),
        cuttingPoints:salesMirrorContour(contour.cuttingPoints),
        /* Место под Safety Border — у той же стороны стекла: контур отражался, а бордер оставался, и скос резался впритык
           (аудит 22.12.2026, №10). Размер заготовки и ft² те же. */
        footprint:salesMirrorFootprint(contour.footprint)});
    }
    built.push(Object.assign({index:lite.index,label:lite.label,thickness:mm==null?fallbackMm:mm,plies:lite.plies,laminated:!!lite.laminated,allowanceMm:lite.allowanceMm,pliesVary:!!lite.pliesVary,baseEdgework:lite.baseEdgework,ownShape:!!lite.ownShape,shapeName:lite.ownShape?(liteShape.name||''):'',mirrored:!!contour.mirrored,groups:lite.groups},contour));
  }
  /* Лист подбирается по самому большому резу пакета. */
  var lead=built[0];
  built.forEach(function(x){if(x.cutW*x.cutH>lead.cutW*lead.cutH)lead=x;});
  var sameCut=built.every(function(x){return x.cutW===lead.cutW&&x.cutH===lead.cutH;});
  snap.groups.forEach(function(g){var lg=lead.groups.find(function(x){return x.id===g.id;});if(lg){g.allowance=lg.allowance;g.allowanceAuto=lg.allowanceAuto;g.allowanceManual=!!lg.allowanceManual;}});
  return Object.assign({},lead,{valid:true,blocked:false,groups:snap.groups,snapshot:snap,lites:built,uniformCut:sameCut,setPendingMapping:snap.mappingPending});
}

/* По каким стёклам фактически идёт операция кромки.

   Лами-полировка работает по СКЛЕЕННОЙ кромке: один проход, а ставка за дюйм —
   за каждую панель (руководство, владелец 04.12.2026: «0.28 за панель, для
   тройного 0.28 × 3 = 84 цента за инч»): panels. Ставка панели — по толщине её
   стекла из Data, ставки складываются (владелец 15.12.2026: «для стекла 10 мм
   ставка будет 0.38, для 12 — 0.42», «каждое по своей цене базово, если нужно —
   в Sales изменю»): plyMm. Дюймы — настоящие, их же засчитывает станция. Всё остальное на
   ламинате делается ДО склейки — по каждой плите отдельно, банд по толщине
   ПЛИТЫ: «аррисинг и полировка плиты — по отдельности».

   У обычного лайта список из одной цели с прежней толщиной, поэтому в расчёте
   начислений нет ветки «если ламинат»: сегодняшний счёт — её частный случай. */
function salesEdgeOpThicknessTargets(lite,op){
  var packMm=lite&&lite.thicknessMm!=null?lite.thicknessMm:null;
  if(!lite)return [{thicknessMm:null,count:1}];
  var plies=(Array.isArray(lite.plies)?lite.plies:[]).filter(function(p){return Number.isFinite(p.mm)&&p.mm>0;});
  if(shapeIsLamiOnlyOp(op&&op.type)){
    return [{thicknessMm:packMm,count:1,panels:Math.max(1,plies.length),plyMm:plies.map(function(p){return p.mm;})}];
  }
  if(!plies.length)return [{thicknessMm:packMm,count:1}];
  var seen={},out=[];
  plies.forEach(function(p){
    if(seen[p.mm]){seen[p.mm].count++;return;}
    seen[p.mm]={thicknessMm:p.mm,count:1};out.push(seen[p.mm]);
  });
  return out;
}
/* Угол митры в окнах кромки (владелец 27.11.2026): любое число до десятой,
   больше 0° и меньше 90° (shapeMiterAngle). Пределы цеха — карточка работы
   Mitering (angleMin / angleMax, заводские 10°–45°): угол за ними заказ
   сохраняет, спросив при Save (salesMiterWarnings), — «без кирпичей». */
function salesMiterLimits(){var w=salesServiceRateRow('miter');return {min:w&&w.angleMin!=null?+w.angleMin:null,max:w&&w.angleMax!=null?+w.angleMax:null};}
function salesMiterAngleIn(value){var a=shapeMiterAngle(typeof value==='string'?value.replace(',','.'):value);if(a==null)alert('Enter a miter angle above 0° and below 90°.');return a;}
function salesMiterAngleField(angle,act){
  var l=salesMiterLimits();
  return `<span class='miter-angle'><input type='number' step='0.1' min='${l.min!=null?l.min:0.1}' max='${l.max!=null?l.max:89.9}' value='${esc(String(angle==null?45:angle))}' data-miter-angle ${act}><span>°</span></span>`;
}
function salesMiterOutside(a,l){return l.min!=null&&a<l.min||l.max!=null&&a>l.max;}
/* Митры вне пределов — строкой на позицию: фигура строки и фигуры лайтов
   (обработка кромки живёт только в фигуре). */
function salesMiterWarnings(order){
  var l=salesMiterLimits(),out=[];if(l.min==null&&l.max==null)return out;
  var range=(l.min!=null?l.min:0)+'°–'+(l.max!=null?l.max:90)+'°';
  var opsOf=function(s){var list=[],add=function(m){Object.keys(m||{}).forEach(function(k){(m[k]||[]).forEach(function(o){if(o&&o.type==='Mitering')list.push(+o.angle);});});};if(!s)return list;add(s.edgeOps);Object.keys(s.lites||{}).forEach(function(k){add(s.lites[k]&&s.lites[k].edgeOps);});return list;};
  (order&&order.lines||[]).forEach(function(line,li){
    var refs=[line.shapeRef].concat(Object.keys(line.liteShapes||{}).map(function(k){return line.liteShapes[k];})),seen={},bad=[];
    refs.forEach(function(r){opsOf(r&&r.id?salesShapeByRef(r):null).forEach(function(a){if(salesMiterOutside(a,l)&&!seen[a]){seen[a]=1;bad.push(a+'°');}});});
    if(bad.length)out.push('Line '+(li+1)+': miter '+bad.join(', ')+' is outside '+range+' (Data → Works → Mitering).');
  });
  return out;
}
function salesEdgeChargeMetaForServiceSet(op,ctx){
  var id='',label=op.type,rate=null;salesRateFrom=null;
  if(op.type==='Rough Arris'){id='roughArris';rate=salesCatalogRate(id,ctx);}
  else if(op.type==='Flat Polish'){id='flatPolish';rate=salesCatalogRate(id,ctx);}
  else if(op.type==='CNC Shape Polish'){id='cncShapePolish';rate=salesCatalogRate(id,ctx);}
  else if(op.type==='Lami Polish'){id='lamiPolish';rate=salesCatalogRate(id,ctx);}
  else if(op.type==='CNC Lami Polish'){id='cncLamiPolish';rate=salesCatalogRate(id,ctx);}
  /* Митра — одна работа за одни деньги при любом угле (владелец 27.11.2026:
     «не отдельный сервис, а тот же самый за те же деньги»): в счёте одна
     строка Mitering на все углы, угол — на чертеже и стикере. */
  else if(op.type==='Mitering'){id='miter';label='Mitering';rate=salesCatalogRate('miter',ctx);}
  /* Фацет тарифицируется с 11 сентября 2026. Полосы у него свои — 3-8 / 9-15 /
     16-19, — и ни одна не ложится на банды 6 / 8-10 / 12-19, поэтому строка
     ищется ДИАПАЗОНОМ по толщине, а не ключом полосы. Ширина фацета остаётся в
     подписи и в ключе начисления: по нему сохранённый заказ находит свою
     ручную правку ставки. */
  else if(op.type==='Beveling'){
    id='bevel:'+String(op.width||'');label='Beveling '+String(op.width||'');rate=salesCatalogRate('bevel',ctx);
  }
  else return null;
  var svc=salesRateFrom?salesRateFrom.svc||'':'';
  return {id:id,label:label,rate:rate,from:salesRateFrom?salesRateFrom.list||'':'',svc:svc,bandKey:salesRateBandKey(svc||id,ctx)};
}

/* Billing and Cutting read the SAME effective snapshot. Округление и
   минимум работы накладывает salesLineChargeRows (sales/orders). */
/* draft — форма вместо формы строки: salesRemoveShapeCharge (sales/orders)
   пробует чертёж без элемента, не трогая базу. Записанное при Save тогда не
   берётся — оно про настоящую форму. */
salesLineChargeRowsRaw=function(line,draft,order){
  order=salesOrderArg(order);
  /* Записано при Save (sales/line-measure) — без расчёта фигуры. */
  var kept=draft?null:salesMeasureFor(line,order);if(kept)return kept.rows.map(function(r){return Object.assign({},r);});
  var rows=[];
  /* Остекление (фрит, спандрел) приходит из makeup, а не из геометрии, и
     считается до выхода по отсутствию контура: наносят его и на прямоугольник. */
  salesGlazingChargeRows(line,salesLineAreaFt2(line,order),order).forEach(function(row){rows.push(row);});
  /* Раскладка не зависит от геометрии кромки и считается до выхода по
     отсутствию контура — как и остекление выше. */
  if(typeof salesMuntinChargeRows==='function')salesMuntinChargeRows(line,order).forEach(function(row){rows.push(row);});
  var saved=draft||(line&&line.shapeRef?salesShapeByRef(line.shapeRef):null);
  salesUnitSurchargeRows(line,saved,order).forEach(function(row){rows.push(row);});
  /* Сервисы, добавленные руками (sales/extra-services), от контура не
     зависят — до выхода по его отсутствию. */
  if(typeof salesExtraServiceRows==='function')salesExtraServiceRows(line,order).forEach(function(row){rows.push(row);});
  var shape=draft||salesLineGeometryShape(line),ctx=salesPricingThickness(line,order);if(!shape)return salesWorkMinArea(line,rows,order).filter(function(x){return x.basis>0;});
  /* Работы Fabrication — с формы, на которой живёт стекло: общей или своей (Own shape). Одна работа с двух форм — одна строка
     счёта, количество складывается. */
  var parts=salesLineShapeParts(line,saved,order),add=function(row){
    var twin=rows.find(function(r){return r.key===row.key;});
    if(twin){twin.basis=+(twin.basis+row.basis).toFixed(4);if(twin.label!==row.label)twin.label+=', '+row.label.split(' · ').pop();if(twin.source!==row.source)twin.source=twin.source.split(' · ')[0];}else rows.push(row);
  },put=function(part,list){list.forEach(function(row){add(part.label?Object.assign({},row,{source:row.source+' · '+part.label}):row);});};
  /* Разбор меток общий с обычной веткой расчёта — см. salesManufacturingChargeRows.
     Считается ПО СТЁКЛАМ: отверстие и петля делаются на каждом физическом
     стекле юнита, каждое по своей толщине. */
  parts.forEach(function(part){
    var items=part.shape&&Array.isArray(part.shape.manufacturingItems)?part.shape.manufacturingItems:[];
    put(part,salesPerGlassRows(line,function(c){return salesManufacturingChargeRows(items,c);},order,part.on));
  });
  /* Метки на поверхности живут на ОДНОМ стекле, поэтому не множатся: см.
     salesThickestGlassCtx. */
  parts.forEach(function(part){
    var glass=salesMarkGeometry(part.shape);
    put(part,salesSurfaceMarkChargeRows(salesMarkFeatures(part.shape&&part.shape.features,salesShapeSurfaces(line,part.lite,order)),salesThickestGlassCtx(line,order,part.on),glass?glass.area:0,glass?glass.perimeter:0,glass?glass.edges:null));
  });
  /* Кромка тарифицируется ПО ЛАЙТАМ: у пакета 10 + 6 обрабатываются два разных
     стекла, каждое по своей ставке. Раньше строка считалась одним куском, и на
     любой комбинации толщин ставка не находилась вовсе. */
  var snap=salesEffectiveProductionSnapshot(line,shape,order);
  if(snap.valid){
    /* Берём раскладку из ПЛАНА, если он посчитался: там длины кромок уже с
       учётом ступеньки лайта. Если рез заблокирован, счёт всё равно должен
       показывать работу — тогда работаем по снимку. */
    var plan=salesEffectiveCuttingPlan(line,shape,order);
    var liteViews=(plan.valid&&(plan.lites||[]).length)?plan.lites.map(function(l){return {index:l.index,label:l.label,thicknessMm:l.thickness,plies:l.plies,laminated:l.laminated,groups:l.groups};})
      :((snap.lites||[]).length?snap.lites:[{label:'',thicknessMm:null,groups:snap.groups}]);
    /* Одинаковые операции с одинаковой ставкой складываются в одну строку счёта:
       у пакета 10 + 10 это 256″ ариса, а не две строки по 128″. Разные толщины
       остаются разными строками — у них разные ставки. */
    var acc=Object.create(null),seq=[];
    liteViews.forEach(function(lite){
      /* Своя форма (Own shape) — по себе: метка на поверхности (Sandblast) контур не меняет. */
      var own=lite.index!=null?salesLineLiteShape(line,lite.index):null,rect=salesPlainRect(own?Object.assign({},own,{features:(own.features||[]).filter(function(f){return !shapeIsPointMark(f);})}):saved);
      lite.groups.forEach(function(group){group.ops.forEach(function(op){
        if(!(group.length>0))return;
        salesEdgeOpThicknessTargets(lite,op).forEach(function(target){
          var tCtx=target.thicknessMm==null?ctx:salesPricingBandFor(target.thicknessMm,order);
          var meta=salesEdgeChargeMetaForServiceSet(op,tCtx);
          if(!meta)return;
          var panels=target.panels||1,rate=meta.rate==null?null:meta.rate*panels,bandKey=meta.bandKey;
          /* Лами-полировка: ставка каждой панели — по толщине её стекла, за дюйм их сумма. Хвост ключа — полоса
             стёкол: одна на все («flat», «6») — как прежде, разные — через «+» (6+10 мм → «6+8-10»), чтобы пакеты
             с разной суммой не слились в одну строку. Нет цены у одного стекла — нет и у строки. */
          if(target.plyMm&&target.plyMm.length){
            var plies=target.plyMm.map(function(mm){return salesEdgeChargeMetaForServiceSet(op,salesPricingBandFor(mm,order));});
            var bands=plies.map(function(m){return m.bandKey;});
            bandKey=bands.every(function(b){return b===bands[0];})?bands[0]:bands.join('+');
            rate=plies.some(function(m){return m.rate==null;})?null:plies.reduce(function(sum,m){return sum+m.rate;},0);
          }
          var band=bandKey+(panels>1?'x'+panels:''),key=meta.id+':'+band;
          if(!acc[key]){
            acc[key]={id:meta.id,label:meta.label+(panels>1?' · '+panels+' panels':''),band:band,mm:target.thicknessMm,
              rate:rate==null?null:Math.round(rate*1e6)/1e6,from:meta.from,svc:meta.svc,length:0};
            seq.push(key);
          }
          /* Как в Spiel: у прямоугольника каждая сторона вверх до целого
             дюйма; у фигуры контур целиком — ниже, при записи строки. Форма — та, на которой живёт это стекло: у Own shape
             спрашивали форму строки, и каждая её кромка округлялась отдельно (аудит 28.12.2026, №9). */
          acc[key].length+=(rect?salesSoldInches(group.length):group.length)*(target.count||1);
        });
      });});
    });
    /* Уточнение толщины в ярлыке нужно, только когда строк с разной толщиной
       больше одной. Считаем по СОБРАННЫМ строкам, а не по лайтам: у ламината
       6+6 толщина лайта 12.76, а работа идёт по двум шестёркам. */
    var manyThickness=new Set(seq.map(function(k){return acc[k].mm;})).size>1;
    seq.forEach(function(key){
      var x=acc[key];
      rows.push(salesChargeRow('EDGE:'+x.id+':'+x.band,x.label+(manyThickness&&x.mm?' · '+Math.round(x.mm*100)/100+' mm':''),salesSoldInches(x.length),'in',x.rate,'Effective Edge Processing',x.from,x.svc));
    });
  }
  parts.forEach(function(part){
    var own=part.shape;if(!own)return;
    put(part,salesPerGlassRows(line,function(c){return salesFoundChargeRows(own,c);},order,part.on));
    if(shapeIsDxfSource(own))return;
    /* Радиус, вырез и нотч меняют форму КАЖДОГО стекла юнита, поэтому считаются
       по стёклам — так же, как отверстия и фурнитура. */
    var radius=(own.features||[]).filter(function(f){return f.type==='radius'&&inch(f.radius)>0;}).length;
    if(radius)put(part,salesPerGlassRows(line,function(c){return [salesChargeRow('FEATURE:radius:'+salesRateBandKey('radiusCorner',c),'Radius Corner',radius,'pc',salesCatalogRate('radiusCorner',c),'Shape feature')];},order,part.on));
    var cutout=(own.features||[]).filter(function(f){return f.type==='cutout';}).length;
    if(cutout)put(part,salesPerGlassRows(line,function(c){return [salesChargeRow('FEATURE:cutout:'+salesRateBandKey('cutout',c),'Cutout',cutout,'pc',salesCatalogRate('cutout',c),'Shape feature')];},order,part.on));
    put(part,salesPerGlassRows(line,function(c){return salesNotchChargeRows(own,c);},order,part.on));
  });
  return salesWorkMinArea(line,rows,order).filter(function(row){return row.basis>0;});
};
/* Готовое стекло для работ по поверхности: ft², периметр, кромки. У DXF и 2D sketch ShapeModule.compute() всегда отвечает
   valid:false (их контур — не геометрия ERP), и Sandblast, Mirror backer и sealant на них шли в счёт за 0 (аудит 23.12.2026, №1). */
function salesMarkGeometry(shape){
  if(!shape)return null;
  var dxf=shapeIsDxfSource(shape),r=dxf?ShapeModule.dxfProductionResult(shape):ShapeModule.compute(shape);
  if(!r||!(dxf?r.sourceValid:r.valid))return null;
  /* Вырез внутри файла — не стекло: у остальных фигур compute() его уже вычел. */
  var cut=dxf?shapeDxfCutouts(shape).reduce(function(n,c){return n+Math.abs(fabSignedArea(c.points));},0):0;
  return {area:(r.area-cut)/144,perimeter:salesShapePerimeterIn(r),edges:shapeResultEdges(r)};
}
/* Формы строки и стёкла, которые на них живут: своя форма (Own shape) — у своего стекла, общая — у остальных. До 22.12.2026 счёт
   читал только общую: Sandblast, отверстия и вырезы своей формы клиенту не ставились (владелец: «я выбрал сандбласт для
   определённого стекла»). Своих форм нет — одна часть на все стёкла, счёт прежний. */
function salesLineShapeParts(line,saved,order){
  var lites=salesLineLites(line,order),own=lites.map(function(l){return {shape:salesLineLiteShape(line,l.index),lite:l.index,label:l.label,on:function(i){return i===l.index;}};});
  if(!own.some(function(x){return x.shape;}))return [{shape:saved,label:'',on:null}];
  var shared=lites.some(function(l,k){return !own[k].shape;})?[{shape:saved,label:'',on:function(i){return !own.some(function(x){return x.shape&&x.on(i);});}}]:[];
  return shared.concat(own.filter(function(x){return x.shape;}));
}
/* Минимум площади работы Works за ft² (владелец 17.11.2026): своя карточка
   работы или число заказа по макапу, от стекла не зависит. Фрит и спандрел
   (GLAZE) считают свой минимум сами. Пустая карточка — по настоящей площади. */
function salesWorkMinArea(line,rows,order){
  return rows.map(function(row){
    if(!row||row.unit!=='ft²'||!row.svc||!(row.basis>0)||String(row.key).indexOf('GLAZE:')===0)return row;
    var w=salesServiceRateRow(row.svc);if(!w)return row;
    var min=salesOrderMinFor(order,line&&line.makeupId,'serviceRate:'+w.id,function(){return w.minAreaFt2==null?null:w.minAreaFt2;}).value;
    return min!=null&&min>row.basis?Object.assign({},row,{basis:min,min:min}):row;
  });
}

/* Массовое изменение теперь ПИШЕТ обработку в формы выбранных строк, а не
   вешает на строку ссылку на набор. Набор стал рецептом: применили — операции
   легли в геометрию, и дальше правятся там же, где вся форма. Ничего, что
   могло бы устареть или заспорить с формой, на строке не остаётся. */
function salesApplySetOpsToShape(line,set){
  if(!line||!set)return false;
  var shape=salesEnsureLineShape(line)||salesShapeByRef(line.shapeRef);
  if(!shape)return false;
  /* Правило владельца: всё, что задано внутри формы, — это база номер один.
     Массовое изменение идёт МОДИФИКАЦИЕЙ и не имеет права встать выше: оно
     заполняет только те кромки, где на форме ничего не задано. Раньше оно
     переписывало форму целиком и сносило поставленный вручную CNC. */
  /* Стекло со своей формой — тоже: набор один на строку (22.12.2026; раньше Lite 2 полировали, а Lite 1 оставался с Rough Arris). */
  var wrote=salesSetOpsIntoShape(line,shape,set,salesLineIsLaminated(line));
  line.shapeRef=normalizeShapeRef({id:shape.id,revision:shape.revision});
  salesLineLites(line).forEach(function(l){
    var own=salesLineLiteShape(line,l.index);if(!own)return;
    if(salesSetOpsIntoShape(line,own,set,l.laminated))wrote=true;
    line.liteShapes[String(l.index)]=normalizeShapeRef({id:own.id,revision:own.revision});
  });
  return wrote;
}
function salesSetOpsIntoShape(line,shape,set,lam){
  var edges=salesShapePhysicalEdges(shape),ops=salesServicePlain(shape.edgeOps),wrote=false;
  edges.forEach(function(edge){
    if((ops[edge.id]||[]).length)return;
    var list=set.mode==='perimeter'?salesServiceOps(set.perimeter):salesServiceOps((set.sides&&set.sides[salesSideForPhysicalEdge(line,edge)])||[]);
    /* Полировать склейку там, где её нет, цех не может — такую операцию из
       рецепта отбрасываем, вместо того чтобы завести строку в непроходное
       состояние. Остальное из набора ложится как обычно. */
    if(!lam)list=list.filter(function(o){return !shapeIsLamiOnlyOp(o.type);});
    if(list.length){ops[edge.id]=salesServiceClone(list);wrote=true;}
  });
  shape.edgeOps=ops;
  shape.revision=Math.max(0,Math.floor(+shape.revision||0))+1;
  return wrote;
}

/* Ручной припуск по стороне. Живёт в ФОРМЕ, а не на строке заказа: форма
   входит в отпечаток, поэтому правка честно помечает строку «форма
   изменилась». На строке она поменяла бы размер реза молча — а это уже брак,
   который никто не заметит. */
function salesSetEdgeAllowance(lineId,edgeId,v){
  var line=soDraft.lines.find(function(l){return l.id===lineId;});if(!line)return;
  var shape=salesEnsureLineShape(line)||salesShapeByRef(line.shapeRef);if(!shape)return;
  var t=String(v==null?'':v).trim(),map=Object.assign({},shape.edgeAllowances||{});
  if(t){
    var p=fabParseDimStrict(t);
    /* Мусор и заведомо невозможный съём не принимаем: на экране остаётся
       прежнее значение, молчаливого нуля не будет. */
    if(!p.ok||!(p.v>=0)||p.v>SHAPE_ALLOWANCE_MAX_IN){render();return;}
    map[edgeId]=t;
  }else delete map[edgeId];
  shape.edgeAllowances=map;
  shape.revision=Math.max(0,Math.floor(+shape.revision||0))+1;
  line.shapeRef=normalizeShapeRef({id:shape.id,revision:shape.revision});
  touch();render();
}
function salesResetEdgeAllowances(lineId){
  var line=soDraft.lines.find(function(l){return l.id===lineId;});if(!line)return;
  var shape=salesShapeByRef(line.shapeRef);if(!shape)return;
  if(!shape.edgeAllowances||!Object.keys(shape.edgeAllowances).length)return;
  shape.edgeAllowances={};
  shape.revision=Math.max(0,Math.floor(+shape.revision||0))+1;
  line.shapeRef=normalizeShapeRef({id:shape.id,revision:shape.revision});
  touch();render();
}
function salesHasEdgeAllowanceOverrides(line){
  var shape=line&&salesShapeByRef(line.shapeRef);
  return !!(shape&&shape.edgeAllowances&&Object.keys(shape.edgeAllowances).length);
}
/* Полировка склейки, оставшаяся на строке без ламината. Возвращает, сколько
   операций снято. Правит и общую форму, и обработку по лайтам. */
function salesShapeDropLamiOps(shape){
  if(!shape)return 0;
  var dropped=0;
  function clean(map){
    var src=salesServicePlain(map),out={};
    Object.keys(src).forEach(function(id){
      var list=salesServiceOps(src[id]).filter(function(o){
        if(shapeIsLamiOnlyOp(o.type)){dropped++;return false;}
        return true;
      });
      if(list.length)out[id]=list;
    });
    return out;
  }
  shape.edgeOps=clean(shape.edgeOps);
  var lites=salesServicePlain(shape.lites);
  Object.keys(lites).forEach(function(k){
    var spec=lites[k];if(spec&&typeof spec==='object')spec.edgeOps=clean(spec.edgeOps);
  });
  if(dropped)shape.revision=Math.max(0,Math.floor(+shape.revision||0))+1;
  return dropped;
}
/* Смена типа лайта или состава юнита убирает полировку склейки: склеивать
   больше нечего. Без этого операция оставалась в форме и держала строку в
   непроходном состоянии «Lami op on plain lite» — выйти можно было только сняв
   её вручную с каждой кромки, а причина при этом уже не была видна. */
function salesSyncLamiOpsForMakeup(makeupId){
  if(!soDraft||!makeupId)return 0;
  var dropped=0;
  (soDraft.lines||[]).forEach(function(line){
    if(line.makeupId!==makeupId||salesLineIsLaminated(line))return;
    var shapes=[salesShapeByRef(line.shapeRef)];
    (salesLineLites(line)||[]).forEach(function(l){
      var own=salesLineLiteShape(line,l.index);if(own)shapes.push(own);
    });
    var n=0;
    shapes.forEach(function(s){if(s)n+=salesShapeDropLamiOps(s);});
    if(n){
      dropped+=n;
      var main=salesShapeByRef(line.shapeRef);
      if(main)line.shapeRef=normalizeShapeRef({id:main.id,revision:main.revision});
    }
  });
  return dropped;
}
/* Статус — по фигуре: один раз на отпечаток строки (sales/line-measure). */
function salesLineServiceStatus(line,order){order=salesOrderArg(order);return readLine('status',line,order,function(){
  if(!readOn())return salesLineStatusLive(line,order);
  var keep=readMemo('salesLineStatus',[],function(){return new Map();}),sig=salesLineSig(line,order),hit=keep.get(sig);
  if(!hit){hit=salesLineStatusLive(line,order);keep.set(sig,hit);}
  return hit;
});}
function salesLineStatusLive(line,order){
  order=salesOrderArg(order);
  var shape=salesLineGeometryShape(line);if(!shape)return {key:'geometry',label:'Needs geometry',cls:'warn'};
  var set=salesServiceSetById(order,line.serviceSetId);if(line.serviceSetId&&!set)return {key:'missing',label:'Missing set',cls:'bad'};
  if(salesDxfOverrideStale(line,shape))return {key:'lost',label:'Override needs review',cls:'bad'};
  var snap=salesEffectiveProductionSnapshot(line,shape,order);
  if(!snap.valid&&snap.lamiMisapplied)return {key:'lami',label:'Lami op on plain lite',cls:'bad'};
  if(typeof salesLineMuntinMisapplied==='function'&&salesLineMuntinMisapplied(line,order))return {key:'muntin',label:'Muntin on single lite',cls:'bad'};
  if(!snap.valid)return {key:'effective',label:'Needs review',cls:'bad'};
  if(snap.mappingPending){var own=snap.groups.some(function(g){return g.shapeOps.length>0;});return {key:'mapping',label:own?'Set pending mapping':'Needs side mapping',cls:'warn'};}
  var cut=salesEffectiveCuttingPlan(line,shape,order);if(!cut.valid)return {key:'cutting',label:'Cutting blocked',cls:'bad'};
  /* Габарит станции — предупреждение, не блок реза: пока габариты засеяны, а не
     замерены, строка остаётся рабочей, но подсвечена (sales/station-size). */
  var big=typeof salesStationSizeProblems==='function'?salesStationSizeProblems(line,order):[];if(big.length)return {key:'size',label:salesStationSizeLabel(big),cls:'warn'};
  var itemSize=salesItemSizeProblems(line,order);if(itemSize.length)return {key:'itemsize',label:'Item size · '+itemSize[0].split(':')[0],cls:'warn'};
  if(salesHasLineEdgeOverrides(line))return {key:'override',label:'Line override',cls:'info'};
  if(line.serviceSetId)return {key:'ready',label:'Set applied',cls:'ok'};
  if(snap.groups.some(function(g){return g.shapeOps.length>0;}))return {key:'shape',label:'Ready · custom edge',cls:'ok'};
  if(snap.groups.some(function(g){return g.source==='Glass'&&g.ops.length>0;}))return {key:'ready',label:'Ready · default edge',cls:'ok'};
  if(!line.shapeRef&&salesLineHasRectGeometry(line))return {key:'ready',label:'Rectangle',cls:'ok'};
  return {key:'ready',label:'No processing',cls:'ok'};
}
function salesLineNeedsServiceAttention(line,order){return ['geometry','missing','lost','effective','lami','muntin','mapping','cutting','size'].indexOf(salesLineServiceStatus(line,order).key)>=0;}

function salesLostOverrideEdges(line){
  var shape=salesLineGeometryShape(line),current=salesShapePhysicalEdges(shape).map(function(e){return e.id;}),edges=Object.keys((line&&line.serviceOverrides&&line.serviceOverrides.edges)||{});
  if(salesDxfOverrideStale(line,shape))return edges;
  return edges.filter(function(id){return current.indexOf(id)<0;});
}

function salesApplyLineEdgeOperation(line,edgeId,type,on){
  var shape=salesLineGeometryShape(line);if(!shape)return {ok:false,reason:'Line has no geometry.'};
  /* Ставить полировку склейки некуда, если склейки нет. Отказ с причиной —
     вызывающий её показывает; молчаливое согласие увело бы в производство
     операцию, которую не выполнить. */
  if(on&&shapeIsLamiOnlyOp(type)&&!salesLineLites(line).some(function(l){return l.laminated;}))
    return {ok:false,reason:type+' applies to a laminated lite only. This line has no laminated glass.'};
  if(!line.serviceOverrides)line.serviceOverrides={pinnedTopology:'',edges:{}};
  var base=salesServiceClone(line);base.serviceOverrides={pinnedTopology:'',edges:{}};
  var baseSnap=salesEffectiveProductionSnapshot(base,shape,soDraft),curSnap=salesEffectiveProductionSnapshot(line,shape,soDraft);if(!baseSnap.valid||!curSnap.valid)return {ok:false,reason:curSnap.reason||baseSnap.reason};
  var baseGroup=baseSnap.groups.find(function(g){return g.id===edgeId;})||{ops:[]},curGroup=curSnap.groups.find(function(g){return g.id===edgeId;})||baseGroup,current=Object.prototype.hasOwnProperty.call(line.serviceOverrides.edges,edgeId)?line.serviceOverrides.edges[edgeId]:curGroup.ops;
  var list=shapeTogglePrimaryFinish(current,type,on);
  if(salesServiceSameOps(list,baseGroup.ops))delete line.serviceOverrides.edges[edgeId];else line.serviceOverrides.edges[edgeId]=list;
  line.serviceOverrides.pinnedTopology=Object.keys(line.serviceOverrides.edges).length&&shapeIsDxfSource(shape)?ShapeModule.dxfTopologyFingerprint(shape):'';
  return {ok:true};
}

/* Machine export is intentionally line-specific. Standalone Shape export remains separate. */
function salesEffectiveMachineIssue(line,shape,plan,order){
  plan=plan||salesEffectiveCuttingPlan(line,shape,salesOrderArg(order));if(!plan.valid)return plan.reason||'Effective cutting is unresolved.';
  if(plan.setPendingMapping)return 'Bulk Service Set is assigned but DXF side mapping is not confirmed. Review mapping before releasing a machine file.';
  return '';
}
function salesEffectiveProductionFingerprint(line,shape,plan,order){
  plan=plan||salesEffectiveCuttingPlan(line,shape,salesOrderArg(order));if(!plan.valid)return '';
  var snap=plan.snapshot,src=JSON.stringify({lineId:line&&line.id||'',topology:shape&&shapeIsDxfSource(shape)?ShapeModule.dxfTopologyFingerprint(shape):'',dimensions:{w:+line.width16||0,h:+line.height16||0},thickness:plan.thickness,border:{v:(plan.safetyBorder&&plan.safetyBorder.value)||0,a:!!(plan.safetyBorder&&plan.safetyBorder.applies)},groups:(snap.groups||[]).map(function(g){return {id:g.id,ops:salesServiceOps(g.ops),allowance:g.allowance};}),cuttingPoints:(plan.cuttingPoints||[]).map(function(p){return [+p[0],+p[1]];})}),h=2166136261;
  for(var i=0;i<src.length;i++){h^=src.charCodeAt(i);h=Math.imul(h,16777619);}return 'eff-'+(h>>>0).toString(16).padStart(8,'0');
}
function salesEffectiveMachinePayload(line,order){
  order=salesOrderArg(order);
  var shape=salesLineGeometryShape(line),plan=salesEffectiveCuttingPlan(line,shape,order),issue=salesEffectiveMachineIssue(line,shape,plan,order);if(issue)return {ok:false,reason:issue};
  var round=function(v){return Math.round((+v||0)*1000000)/1000000;};
  var brd=plan.safetyBorder||{value:0,state:'AUTO',edgeIds:[],applies:false};
  var fp=plan.footprint||{width:plan.cutW,height:plan.cutH,sides:[]};
  /* Бордер уезжает отдельным блоком, а не в геометрии outer: столу нужен
     отступ до соседней детали, но контур реза от бордера не меняется. */
  return {ok:true,fingerprint:salesEffectiveProductionFingerprint(line,shape,plan),schema:'glass-erp-order-effective/v1',units:'inch',lineId:line.id,safetyBorder:{value:round(brd.value),state:brd.state,applies:!!brd.applies,edgeIds:(brd.edgeIds||[]).slice()},billableFootprint:{width:round(fp.width),height:round(fp.height),sides:(fp.sides||[]).slice(),pad:{left:round((fp.pad||{}).left),right:round((fp.pad||{}).right),top:round((fp.pad||{}).top),bottom:round((fp.pad||{}).bottom)}},lites:(plan.lites||[]).map(function(l){return {index:l.index,label:l.label,thicknessMm:l.thickness,outer:{closed:true,points:(l.cuttingPoints||[]).map(function(p){return [round(p[0]),round(p[1])];})},width:round(l.cutW),height:round(l.cutH)};}),outer:{closed:true,points:plan.cuttingPoints.map(function(p){return [Math.round(p[0]*1000000)/1000000,Math.round(p[1]*1000000)/1000000];})},snapshot:plan.snapshot};
}
