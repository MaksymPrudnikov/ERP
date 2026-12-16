/* =====================================================================
   erp/views/shape-hw-edges-ui · кромки, на которых стоит фурнитура
   Петля, клема или патч стоит на левой, правой, верхней или нижней кромке стекла, на любой другой прямой кромке фигуры
   (внутренняя у L, второй скат — item.onEdge) или на стороне внутреннего выреза (item.cutoutId). Кромки считаются по углам
   стекла без радиусов. Здесь же ближайшая кромка к нажатию, смена кромки и расстояния в карточке, постановка и удаление
   метки. На рез и цену не влияет.
   Вынесено из view/sales/shape-ui 15.12.2026 без смены поведения.
   В build/manifest.json файл стоит раньше shape-production-ui: та при загрузке оборачивает shapeManufacturingEdgePoint и
   shapeSetManufacturingDistance (кромки DXF и 2D sketch).
   IN : фигура в редакторе (sDraft.manufacturingItems, features); геометрия и числа — shape-mark-position-ui; отсчёт —
        shape-mark-dims-ui
   OUT: shapeManufacturingEdgeDefs, shapeMiEdgeDefs, shapeMiAllEdges, shapeMiEdgeTitle, shapeCutoutFeatures — кромки и их
        имена; shapeManufacturingEdgePoint, shapeNearestManufacturingEdge — точка на кромке; shapeMiSyncEdges,
        shapeMiForgetEdges — фигуру изменили; shapeSetManufacturingEdge, shapeSetManufacturingDistance,
        shapeStartManufacturingPlacement, shapeMoveManufacturingItem, shapeRemoveManufacturingItem — действия карточек
   ===================================================================== */

/* ---------- Кромки стекла ----------
   Кромки для фурнитуры — по углам стекла без радиусов (g.V): радиус на углу не двигает петлю и не укорачивает кромку
   (владелец 11.12.2026: «система сдвинула петли вверх, решив, что крайняя точка — это и есть отступ, хотя отступ не от
   радиуса, а от самого низа»). Без радиусов V совпадает с контуром. */
function shapeManufacturingEdgeDefs(g){
  if(!g||!Array.isArray(g.P)||g.P.length<3)return {};
  var Q=Array.isArray(g.V)&&g.V.length>=3?g.V:g.P;
  var segs=Q.map(function(a,i){
    var b=Q[(i+1)%Q.length],dx=b[0]-a[0],dy=b[1]-a[1];
    return {a:a,b:b,len:Math.hypot(dx,dy),mx:(a[0]+b[0])/2,my:(a[1]+b[1])/2,h:Math.abs(dx)>=Math.abs(dy)};
  }).filter(function(e){return e.len>1e-9;});
  var hs=segs.filter(function(e){return e.h;}),vs=segs.filter(function(e){return !e.h;});
  if(!hs.length)hs=segs.slice();
  if(!vs.length)vs=segs.slice();
  /* Крайний отрезок: dir −1 — с наименьшей серединой key, +1 — с наибольшей. */
  function extreme(arr,key,dir,edge){
    var seg=arr.reduce(function(best,e){
      return !best||(dir<0?e[key]<best[key]:e[key]>best[key])?e:best;
    },null);
    return seg?shapeMiOrient(seg.a,seg.b,edge):null;
  }
  var d={left:extreme(vs,'mx',-1,'left'),right:extreme(vs,'mx',1,'right'),
    bottom:extreme(hs,'my',-1,'bottom'),top:extreme(hs,'my',1,'top')};
  /* Стороны может не быть: у треугольника и крутого «домика» нет верха — «Top» попадал на нижнюю кромку, а размер петли рисовался
     сверху (14.12.2026). Тогда обе стороны — одна кромка, и называется она как есть (edge). */
  [['left','right',0],['bottom','top',1]].forEach(function(pair){
    var lowKey=pair[0],highKey=pair[1],axis=pair[2],a=d[lowKey],b=d[highKey];
    if(!a||!b||!(a.start===b.start&&a.end===b.end))return;
    var at=Q.map(function(p){return p[axis];}),lo=Math.min.apply(null,at),hi=Math.max.apply(null,at);
    d[lowKey]=d[highKey]=(a.start[axis]+a.end[axis])/2<=(lo+hi)/2?a:b;
  });
  return d;
}
/* Начало кромки — нижний угол у боковых, левый у верхней и нижней. */
function shapeMiOrient(a,b,edge){
  var flip=edge==='top'||edge==='bottom'?a[0]>b[0]:a[1]>b[1];
  return {edge:edge,start:flip?b:a,end:flip?a:b,len:Math.hypot(b[0]-a[0],b[1]-a[1])};
}
/* Все прямые кромки фигуры: id — номер (shapeVertexEdgeKeys), edge — куда смотрит, outer — одна из четырёх крайних. Метка на
   остальных (внутренняя у L, второй скат, колено Smart) помнит номер — item.onEdge; владелец 14.12.2026: «а почему нельзя на
   L внутреннюю кромку?». У DXF и 2D sketch свои номера — edgeId. */
function shapeMiAllEdges(g){
  if(shapeIsDxfSource(sDraft))return [];
  if(!g||!g.ids)g=shapeManufacturingGeometry();
  if(!g||!g.V||!g.ids)return [];
  var defs=shapeManufacturingEdgeDefs(g),four=Object.keys(defs).map(function(k){return defs[k];}).filter(Boolean);
  var turn=fabSignedArea(g.V)>0?1:-1,count=g.V.length;
  return g.V.map(function(a,i){
    var next=(i+1)%count,b=g.V[next];
    /* Нормаль наружу говорит, куда кромка смотрит. */
    var nx=(b[1]-a[1])*turn,ny=(a[0]-b[0])*turn;
    var side=Math.abs(nx)>Math.abs(ny)?(nx>0?'right':'left'):(ny>0?'top':'bottom');
    var e=shapeMiOrient(a,b,side);
    e.id=g.ids[i];
    e.name=(g.names||{})[e.id.replace(/#\d+$/,'')]||e.id;
    e.outer=four.some(function(q){return q.start===a&&q.end===b||q.start===b&&q.end===a;});
    var innerA=shapeConcaveVertex(g.V,i,turn),innerB=shapeConcaveVertex(g.V,next,turn);
    e.fromEnd=e.start===a?innerA&&!innerB:innerB&&!innerA;
    return e;
  }).filter(function(e){return e.len>1e-9;});
}
function shapeMiOwnEdge(item,g){
  if(!item||!item.onEdge||item.cutoutId)return null;
  return shapeMiAllEdges(g).find(function(e){return e.id===item.onEdge;})||null;
}
/* Отсчёт по умолчанию на такой кромке — от наружного угла: из внутреннего угла L размеры двух кромок шли навстречу, и числа
   ложились друг на друга. Ушла на крайнюю — снова от начала. */
function shapeMiEdgeRef(item,had){
  var e=shapeMiOwnEdge(item);if(!e&&!had||shapeMiRefIsMid(item.id))return;
  var rec=shapeDimEntry(item.id,'e');
  if(e&&e.fromEnd)rec.ref='end';else delete rec.ref;
  shapeDimPrune(item.id,'e');
}
function shapeMiEdgeName(e){return 'Edge '+e.name+' ('+e.edge+', '+shapeDim16(e.len)+')';}
/* Фигуру изменили, и кромка смотрит в другую сторону: отсчёт остаётся от того же угла. */
function shapeMiSyncEdges(g){
  var defs=shapeManufacturingEdgeDefs(g);
  shapeManufacturingItems().forEach(function(item){
    if(item.type==='hole'||item.edgeId||item.cutoutId)return;
    if(!item.onEdge){
      var d=defs[item.edge];
      if(d&&d.edge!==item.edge)item.edge=d.edge;
      return;
    }
    var e=shapeMiOwnEdge(item,g);if(!e||e.edge===item.edge)return;
    /* Начало кромки переехало на другой угол. */
    if(shapeMiOrient(e.start,e.end,item.edge).start!==e.start){
      item.distance=Math.max(0,shapeSnapManufacturing16(e.len-(+item.distance||0)));
      var ref=shapeMiRef(item.id);
      if(ref!=='mid'){
        var rec=shapeDimEntry(item.id,'e');
        if(ref==='end')delete rec.ref;else rec.ref='end';
        shapeDimPrune(item.id,'e');
      }
    }
    item.edge=e.edge;
  });
}
/* Кромку убрали (ids) или сменили форму (без ids): новая кромка может получить тот же номер. */
function shapeMiForgetEdges(ids){
  ((sDraft&&sDraft.manufacturingItems)||[]).forEach(function(it){
    if(it.onEdge&&(!ids||ids.indexOf(it.onEdge)>=0))it.onEdge='removed';
  });
}

/* ---------- Стороны внутреннего выреза ----------
   Фурнитура на краю внутреннего выреза (владелец, 27.11.2026: «внутри выреза
   нужно разместить петли, иногда клемы»; вариант A — расстояние от угла
   выреза). У метки cutoutId, край — сторона выреза; начало у боковых сторон —
   нижний угол, у верхней и нижней — левый, как у краёв стекла. Вырез двигают
   или меняют — фурнитура едет вместе с ним. */
function shapeCutoutEdgeDefs(f){
  var x=inch(f&&f.x),y=inch(f&&f.y),w=inch(f&&f.width),h=inch(f&&f.height);
  if(![x,y,w,h].every(isFinite)||!(w>0)||!(h>0))return {};
  var side=function(edge,a,b){return {edge:edge,start:a,end:b,len:Math.hypot(b[0]-a[0],b[1]-a[1]),cutout:f};};
  return {left:side('left',[x,y],[x,y+h]),right:side('right',[x+w,y],[x+w,y+h]),
    bottom:side('bottom',[x,y],[x+w,y]),top:side('top',[x,y+h],[x+w,y+h])};
}
function shapeCutoutFeatures(){return ((sDraft&&sDraft.features)||[]).filter(function(f){return f.type==='cutout';});}
function shapeMiCutout(item){
  var id=item&&item.cutoutId;if(!id)return null;
  return shapeCutoutFeatures().find(function(f){return f.id===id;})||null;
}
/* Кромки, среди которых стоит эта метка: стороны её выреза, её своя кромка или четыре крайние. */
function shapeMiEdgeDefs(item,g,outer){
  if(item&&item.cutoutId){
    var f=shapeMiCutout(item);
    return f?shapeCutoutEdgeDefs(f):{};
  }
  var own=shapeMiOwnEdge(item,g);
  if(own)return {[item.edge]:shapeMiOrient(own.start,own.end,item.edge)};
  return outer||shapeManufacturingEdgeDefs(g);
}
function shapeCutoutTitle(f){return 'Cutout '+shapeDim16(inch(f.width))+' × '+shapeDim16(inch(f.height));}
function shapeMiEdgeTitle(item){
  var f=shapeMiCutout(item),own=shapeMiOwnEdge(item);if(own)return shapeMiEdgeName(own);
  var side=item.edge||'left',ed=!f&&!item.edgeId&&shapeMiEdgeDefs(item,shapeManufacturingGeometry())[side];
  return (f?shapeCutoutTitle(f)+' · ':'')+shapeManufacturingEdgeLabel(ed&&ed.edge||side);
}

/* ---------- Точка на кромке ---------- */
function shapeManufacturingEdgePoint(item,g){
  var e=shapeMiEdgeDefs(item,g)[item.edge];if(!e||!e.len)return null;
  var d=Math.max(0,Math.min(e.len,shapeSnapManufacturing16(item.distance||0))),t=d/e.len;
  return {x:e.start[0]+(e.end[0]-e.start[0])*t,y:e.start[1]+(e.end[1]-e.start[1])*t,edge:e,distance:d};
}
function shapeNearestManufacturingEdge(x,y,g){
  var best=null;
  function near(e,cutoutId,onEdge){
    if(!e||!e.len)return;
    var dx=e.end[0]-e.start[0],dy=e.end[1]-e.start[1];
    var t=Math.max(0,Math.min(1,((x-e.start[0])*dx+(y-e.start[1])*dy)/(e.len*e.len)));
    var px=e.start[0]+dx*t,py=e.start[1]+dy*t,dist=Math.hypot(x-px,y-py);
    if(best&&!(dist<best.error-1e-9))return;
    best={edge:e.edge,cutoutId:cutoutId,onEdge:onEdge,distance:shapeSnapManufacturing16(t*e.len),x:px,y:py,error:dist};
  }
  function scan(defs,cutoutId){['left','right','bottom','top'].forEach(function(k){near(defs[k],cutoutId,'');});}
  /* Ближайший край — стекла или выреза: клик у края выреза ставит туда. */
  scan(shapeManufacturingEdgeDefs(g),'');
  shapeMiAllEdges(g).forEach(function(e){if(!e.outer)near(e,'',e.id);});
  shapeCutoutFeatures().forEach(function(f){scan(shapeCutoutEdgeDefs(f),f.id);});
  return best;
}

/* ---------- Действия карточки ---------- */
/* Значение списка: «left» — край стекла, «cut:<id>:left» — сторона выреза, «on:<номер>» — другая кромка фигуры. */
function shapeSetManufacturingEdge(id,edge){
  var item=shapeManufacturingItems().find(function(x){return x.id===id;});if(!item||item.type==='hole')return;
  /* Длиннее новой кромки метка не уезжает. */
  function keepOn(len){if((+item.distance||0)>len)item.distance=shapeSnapManufacturing16(len);}
  if(String(edge).indexOf('on:')===0){
    var own=shapeMiAllEdges().find(function(e){return 'on:'+e.id===edge;});
    if(!own){alert('The selected edge is not available.');render();return;}
    item.edge=own.edge;item.onEdge=own.id;delete item.cutoutId;
    keepOn(own.len);
    shapeMiEdgeRef(item);
    render();
    return;
  }
  var m=/^cut:(.+):(left|right|bottom|top)$/.exec(String(edge)),cutId=m?m[1]:'',side=m?m[2]:edge;
  var e=shapeMiEdgeDefs({cutoutId:cutId},shapeManufacturingGeometry())[side];
  if(!e){alert('The selected edge is not available.');render();return;}
  var had=!!item.onEdge;
  item.edge=side;delete item.onEdge;
  shapeMiEdgeRef(item,had);
  if(cutId)item.cutoutId=cutId;else delete item.cutoutId;
  keepOn(e.len);
  render();
}
function shapeSetManufacturingDistance(id,v){
  var item=shapeManufacturingItems().find(function(x){return x.id===id;});if(!item||item.type==='hole')return;
  var parsed=fabParseDimStrict(v),g=shapeManufacturingGeometry(),e=shapeMiEdgeDefs(item,g)[item.edge];
  if(!parsed.ok||!e){alert('Enter a valid distance in inches.');render();return;}
  var run=shapeMiRun(item,e),mid=shapeMiRefIsMid(id),d=shapeSnapManufacturing16(parsed.v)/run;
  if(!isFinite(d)||d<-1e-9||d>e.len+(run<1?1/32/run:1e-9)){
    alert('The distance must stay on the selected glass edge.');
    render();
    return;
  }
  /* Введено ОТ ПРИВЯЗКИ, хранится от начала кромки: у величины остаётся один
     смысл, как бы её ни показывали. */
  /* Center и введённое число: метка уже не посередине — отсчёт от начала кромки (Bottom / Left) с этим числом. */
  if(mid){
    delete shapeDimEntry(id,'e').ref;
    shapeDimPrune(id,'e');
  }
  if(!mid&&shapeMiRefIsEnd(id))item.distance=Math.max(0,shapeSnapManufacturing16(e.len-d));
  else item.distance=shapeSnapManufacturing16(Math.max(0,Math.min(e.len,d)));
  render();
}

/* ---------- Постановка метки ----------
   Заготовка отверстия при первом дропе — числа владельца. По горизонтали центр
   встаёт на 3″ от ближнего вертикального края, вертикаль остаётся там, куда
   положили. Пара расходится на 6″, тройка — 6″ по вертикали и 12″ по горизонтали.
   Это только стартовые значения: каждое поле правится в карточке после установки,
   а перенос уже поставленного отверстия заготовку не применяет.
   Диаметр по умолчанию — 1/2″: 3/4″ идёт редко и только под Serenity. */
var SHAPE_HOLE_DROP_INSET=3,SHAPE_HOLE_DROP_SPACING=6,SHAPE_HOLE_DROP_VSPACING=6,SHAPE_HOLE_DROP_HSPACING=12,SHAPE_HOLE_DROP_DIAMETER='1/2';
function shapeStartManufacturingPlacement(type,holeCount){
  if(type!=='hole'&&!hardwareKindIsKnown(type))return;
  var r=shapeDraftResult();
  if(!shapeIsDxfSource(sDraft)&&!r.valid){alert('Fix the Shape geometry before placing a manufacturing item.');return;}
  var count=type==='hole'&&(+holeCount===2||+holeCount===3)?+holeCount:1;
  sManufacturingOpen=true;
  sManufacturingPlace={type:type,diameter:type==='hole'?SHAPE_HOLE_DROP_DIAMETER:'',holeCount:count,
    spacing:SHAPE_HOLE_DROP_SPACING,axis:'horizontal',
    verticalSpacing:SHAPE_HOLE_DROP_VSPACING,horizontalSpacing:SHAPE_HOLE_DROP_HSPACING,horizontalDirection:'right'};
  sManufacturingSelected=null;sView='production';
  render();
}
function shapeCancelManufacturingPlacement(){sManufacturingPlace=null;render();}
function shapeMoveManufacturingItem(id){
  var item=shapeManufacturingItems().find(function(x){return x.id===id;});if(!item)return;
  sManufacturingPlace={type:item.type,diameter:item.diameter||'',holeCount:shapeHoleCount(item),row:item.row===true,
    spacing:shapeHoleSpacing(item),axis:shapeHoleAxis(item),
    verticalSpacing:shapeHoleTripleVSpacing(item),horizontalSpacing:shapeHoleTripleHSpacing(item),
    horizontalDirection:shapeHoleTripleDirection(item),moveId:id};
  sManufacturingSelected=id;
  render();
}
function shapeRemoveManufacturingItem(id){
  sDraft.manufacturingItems=shapeManufacturingItems().filter(function(x){return x.id!==id;});
  if(sManufacturingSelected===id)sManufacturingSelected=null;
  if(sManufacturingPlace&&sManufacturingPlace.moveId===id)sManufacturingPlace=null;
  render();
}
function shapeSetManufacturingField(id,k,v){
  var item=shapeManufacturingItems().find(function(x){return x.id===id;});if(!item)return;
  if(k==='diameter'){
    var d=fabParseDimStrict(v),field=document.getElementById('mi_d_'+id);
    item.diameter=String(v);
    if(field)field.classList.toggle('bad',!(d.ok&&d.v>=0.5));
  }else item[k]=String(v==null?'':v);
  refreshShapeEditor();
}
