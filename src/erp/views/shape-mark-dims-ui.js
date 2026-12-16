/* =====================================================================
   erp/views/shape-mark-dims-ui · размеры меток Fabrication: от какого края, Center, скрыть, сдвинуть, повернуть
   Фурнитура меряется вдоль кромки (от начала, от конца, Center или по прямой — Horizontal / Vertical), вырез и штамп — до
   центра от ближней стороны. Center держится сам: стекло, окно или кромку поменяли — метка снова посередине
   (shapeCenterSync, перед каждой отрисовкой). Выбор оператора — sDraft.dims[метка][ось]: ref, by, hide, off, turn. Здесь же
   свободное место для новой метки в центре стекла и для штампа у кромки. На рез и цену не влияет.
   Вынесено из view/sales/shape-ui 15.12.2026 без смены поведения.
   IN : фигура в редакторе (sDraft.dims, features, manufacturingItems); отсчёт и числа — shape-mark-position-ui; кромки
        фурнитуры — shape-hw-edges-ui; сдвиг линии размера — shape-label-layout-ui
   OUT: shapeMiRef…, shapeMiShownDistance, shapeMiRun — размер фурнитуры; shapeCutoutCenterPosition, shapeStampPosition,
        shapeSetCutoutCenter, shapeSetStampDistance, shapeSetSandblastDistance — вырез и метки; shapeDimEntry, shapeDimPrune,
        shapeSetDimRef, shapeSetDimBy, shapeSelectDim, shapeDimControlsHTML — выбор и кнопки; shapeFabDimButtonsSync — надпись
        Hide / Show в карточках после перерисовки чертежа; shapeCenterSync, shapeCenterPlace;
        shapeDefaultStampPoint, shapeDefaultSandblastPoint, shapeFreeMarkPoint — место новой метки
   ===================================================================== */

/* ---------- Привязка размера и его оформление ----------
   У отверстия привязку задают его собственные hRef/vRef. У фурнитуры и выреза
   она живёт в карте оформления фигуры: сама величина всегда каноническая
   (`distance` от начала кромки, `x`/`y` у выреза), а привязка отвечает только
   на вопрос «от какого края мерить». Так у одного факта остаётся один хозяин. */
function shapeMiRefIsEnd(id){return shapeDimRef(sDraft,id,'e','start')==='end';}
/* Center у фурнитуры (11.12.2026) — посередине кромки или стороны окна (живая привязка, shapeCenterSync); размер — от начала
   кромки, как у Bottom / Left. */
function shapeMiRefIsMid(id){return shapeDimRef(sDraft,id,'e','start')==='mid';}
function shapeMiRef(id){return shapeMiRefIsMid(id)?'mid':shapeMiRefIsEnd(id)?'end':'start';}
/* Наклон заметен, когда длина кромки больше её проекции на 1/32″: до этого
   размер вдоль кромки и по прямой — одно число в 1/16″. */
function shapeMiEdgeSlanted(e){
  if(!e)return false;
  var straight=Math.max(Math.abs(e.end[0]-e.start[0]),Math.abs(e.end[1]-e.start[1]));
  return e.len-straight>1/32;
}
/* Фурнитура на скосе (владелец, 02.12.2026): размер — вдоль кромки, по желанию
   по прямой — горизонтально или вертикально. Хранится всегда вдоль кромки;
   shapeMiRun — сколько прямого размера в дюйме кромки (вдоль — 1). */
function shapeMiBy(item,e){return e&&!e.cutout&&shapeMiEdgeSlanted(e)?shapeDimBy(sDraft,item.id):'';}
function shapeMiRun(item,e){
  var by=shapeMiBy(item,e);if(!by)return 1;
  var k=Math.abs(by==='h'?e.end[0]-e.start[0]:e.end[1]-e.start[1])/e.len;
  return k>1e-6?k:1;
}
function shapeMiEdgeDistance(item,edgeLen){
  var d=shapeSnapManufacturing16(+item.distance||0),len=+edgeLen;
  return isFinite(len)&&len>0&&shapeMiRefIsEnd(item.id)?Math.max(0,len-d):d;
}
function shapeMiShownDistance(item,edgeLen,run){
  return shapeSnapManufacturing16(shapeMiEdgeDistance(item,edgeLen)*(run||1));
}
function shapeMiOriginText(edge,fromEnd,cutout){
  var side=edge==='left'||edge==='right'?(fromEnd?'top':'bottom'):(fromEnd?'right':'left');
  return 'from the '+(cutout?'cutout ':'')+side+' corner to the center';
}

/* ---------- Вырез и метки на теле стекла ---------- */
/* Отсчёт точки (x, y): выбранная сторона или ближняя — так цифра меньше и её
   труднее прочитать не с того края. */
function shapePointRefs(id,g,x,y){
  var dat=shapeRefDatums(g,x,y);
  var hRef=shapeRefNorm('h',shapeDimRef(sDraft,id,'h','')||((x-dat.left)<=(dat.right-x)?'left':'right'));
  var vRef=shapeRefNorm('v',shapeDimRef(sDraft,id,'v','')||((y-dat.bottom)<=(dat.top-y)?'bottom':'top'));
  return {hRef:hRef,vRef:vRef,hDistance:shapeRefDist(g,dat,'h',hRef,x),vDistance:shapeRefDist(g,dat,'v',vRef,y),
    hDatum:shapeRefDatum(g,dat,'h',hRef),vDatum:shapeRefDatum(g,dat,'v',vRef),hExt:shapeRefExt(dat,hRef)};
}
/* Точка (x, y) после правки одной оси — вторая держит число, которое человек видел (shapeRefHold). */
function shapePointHold(g,pos,axis,x,y){
  var other=axis==='h'?'v':'h',oref=other==='h'?pos.hRef:pos.vRef,hold=other==='h'?pos.hDistance:pos.vDistance;
  return other==='v'?[x,shapeRefHold(g,x,y,'v',oref,hold)]:[shapeRefHold(g,x,y,'h',oref,hold),y];
}
/* Центр внутреннего выреза и расстояния до него — та же величина, что показывает отверстие. */
function shapeCutoutCenterPosition(f,g){
  if(!f||!g||!g.b)return null;
  var cx=inch(f.x)+inch(f.width)/2,cy=inch(f.y)+inch(f.height)/2;
  if(!isFinite(cx)||!isFinite(cy))return null;
  return Object.assign(shapePointRefs(f.id,g,cx,cy),{center:[cx,cy]});
}
/* Stamp position is stored as one canonical point. Left/Right and Bottom/Top
   only choose which finished bound the operator measures from, exactly like a
   cutout center. This keeps reference changes out of production geometry. */
function shapeStampPosition(f,g){
  if(!f||!g||!g.b)return null;
  var x=inch(f.x),y=inch(f.y);if(!isFinite(x)||!isFinite(y))return null;
  return Object.assign(shapePointRefs(f.id,g,x,y),{point:[x,y]});
}
function shapeFeaturesWithIndex(test){
  return ((sDraft&&sDraft.features)||[]).map(function(f,i){return {f:f,i:i};}).filter(function(x){return test(x.f);});
}
function shapeStampFeatures(){return shapeFeaturesWithIndex(function(f){return f.type==='stamp';});}
/* Метки на теле стекла, кроме штампа: пескоструй, подложка зеркала и герметик
   кромки. Штамп идёт отдельным списком — он бесплатен и в услуги не попадает. */
function shapeSurfaceMarkFeatures(){return shapeFeaturesWithIndex(function(f){return shapeIsPointMark(f)&&f.type!=='stamp';});}
/* Центр выреза задаётся так же, как центр отверстия: расстоянием от выбранной
   стороны. Хранится по-прежнему нижний левый угол — от него считается контур. */
function shapeSetCutoutCenter(i,axis,v){
  var f=sDraft.features[i];if(!f||f.type!=='cutout')return;
  var parsed=fabParseDimStrict(v),g=shapeManufacturingGeometry();
  if(!parsed.ok||!g){alert('Enter a valid distance in inches.');render();return;}
  var pos=shapeCutoutCenterPosition(f,g);if(!pos)return;
  var ref0=axis==='h'?pos.hRef:pos.vRef,ref=shapeRefMeasure(axis,ref0),d=shapeSnapManufacturing16(parsed.v);
  if(!isFinite(d)||d<0){alert('The distance must be zero or greater.');render();return;}
  var dat=shapeRefDatums(g,pos.center[0],pos.center[1]),cx=pos.center[0],cy=pos.center[1];
  if(axis==='h')cx=shapeRefCoord(g,dat,'h',ref,d);else cy=shapeRefCoord(g,dat,'v',ref,d);
  var c=shapePointHold(g,pos,axis,cx,cy);
  if(axis==='h'||Math.abs(c[0]-pos.center[0])>1e-9)f.x=frac64(shapeSnapManufacturing16(c[0]-inch(f.width)/2));
  if(axis==='v'||Math.abs(c[1]-pos.center[1])>1e-9)f.y=frac64(shapeSnapManufacturing16(c[1]-inch(f.height)/2));
  if(ref0==='center')shapeDimEntry(f.id,axis).ref=ref;else shapePinRef(f.id,axis,ref);
  render();
}
function shapeSetPointAnnotationDistance(index,axis,value,noun){
  var f=sDraft&&sDraft.features&&sDraft.features[index],g=shapeManufacturingGeometry(),parsed=fabParseDimStrict(value);
  if(!f||!shapeIsPointMark(f))return;
  noun=noun||'Drawing mark';
  if(!g||!parsed.ok){alert('Enter a valid '+noun.toLowerCase()+' position in inches.');render();return;}
  var pos=shapeStampPosition(f,g),x=inch(f.x),y=inch(f.y);if(!pos)return;
  var ref0=axis==='h'?pos.hRef:pos.vRef,ref=shapeRefMeasure(axis,ref0),d=shapeSnapManufacturing16(parsed.v);
  if(!isFinite(d)||d<0){alert(noun+' position must be zero or greater.');render();return;}
  var dat=shapeRefDatums(g,x,y);
  if(axis==='h')x=shapeRefCoord(g,dat,'h',ref,d);
  else if(axis==='v')y=shapeRefCoord(g,dat,'v',ref,d);
  else return;
  var kept=shapePointHold(g,pos,axis,x,y);x=kept[0];y=kept[1];
  x=shapeSnapManufacturing16(x);y=shapeSnapManufacturing16(y);
  if(!fabPointInPoly([x,y],g.P)){
    alert('The '+noun.toLowerCase()+' center must stay inside the finished glass contour.');
    render();
    return;
  }
  if(ref0==='center')shapeDimEntry(f.id,axis).ref=ref;else shapePinRef(f.id,axis,ref);
  f.x=shapeFrac16(x);f.y=shapeFrac16(y);
  render();
}
function shapeSetStampDistance(index,axis,value){shapeSetPointAnnotationDistance(index,axis,value,'Stamp');}
function shapeSetSandblastDistance(index,axis,value){shapeSetPointAnnotationDistance(index,axis,value,'Sandblast');}
/* Размер подписи метки. Меняет ТОЛЬКО чертёж: ни контур реза, ни machine
   payload, ни цена от него не зависят. */
function shapeStepMarkTextScale(i,delta){
  var f=sDraft&&sDraft.features&&sDraft.features[i];
  if(!shapeIsPointMark(f))return;
  var next=Math.round((shapeMarkTextScale(f)+(delta>0?.1:-.1))*100)/100;
  f.textScale=Math.max(.6,Math.min(3,next));
  refreshShapeEditor();
}
function shapeMarkTextSizeHTML(f,i){
  var button=function(delta,text){return `<button type='button' class='sm' ${onAct('click',shapeStepMarkTextScale,i,delta)}>${text}</button>`;};
  return `<label>Text size<span class='shape-mark-text-size'>${button(-1,'−')}<b data-raw>${Math.round(shapeMarkTextScale(f)*100)}%</b>${button(1,'+')}</span>`
    +`<small>Drawing mark only — the cut, the machine payload and the price are untouched.</small></label>`;
}

/* ---------- Место новой метки ---------- */
/* Метка ставится в центр стекла. Вторая в тот же центр встала бы поверх первой,
   и на листе вышла бы каша из наложенных подписей — владелец 10 сентября 2026:
   «чтобы не накладывалась на другие». Поэтому занятая точка расходится по
   вертикали с шагом, пока не найдётся свободная ВНУТРИ контура: у фигурной
   детали центр бывает вне стекла, и слепой сдвиг вынес бы подпись наружу. */
function shapeFreeMarkPoint(g,point){
  var step=2.5;
  var taken=((sDraft&&sDraft.features)||[]).filter(shapeIsPointMark)
    .map(function(f){return [inch(f.x),inch(f.y)];})
    .filter(function(p){return isFinite(p[0])&&isFinite(p[1]);});
  var free=function(p){
    if(g&&g.P&&!fabPointInPoly(p,g.P))return false;
    return !taken.some(function(t){return Math.abs(t[0]-p[0])<step&&Math.abs(t[1]-p[1])<step;});
  };
  if(free(point))return point;
  for(var n=1;n<=12;n++){
    var down=[point[0],point[1]-step*n],up=[point[0],point[1]+step*n];
    if(free(down))return [shapeSnapManufacturing16(down[0]),shapeSnapManufacturing16(down[1])];
    if(free(up))return [shapeSnapManufacturing16(up[0]),shapeSnapManufacturing16(up[1])];
  }
  return point;
}
/* Штамп встаёт так, чтобы ВСЯ его надпись была на стекле, а не только
   центр: в остром углу треугольника центр внутри, а надпись висела за
   кромкой (владелец, 25.11.2026: «почему штамп поплыл»). Размер надписи — в
   пикселях чертежа, поэтому переводим его в дюймы масштабом того же кадра. */
function shapeDefaultStampPoint(g,f){
  if(!g||!g.b||!(g.P||[]).length)return [3,1];
  var b=g.b,w=Math.max(0,b.maxX-b.minX),h=Math.max(0,b.maxY-b.minY),dx=Math.min(2,w/2),dy=Math.min(2,h/2);
  var hw=0,hh=0;
  if(f){
    var sc=shapeProductionDrawingFrame({points:g.P,definition:sDraft},{}).sc,spec=shapeStampDrawingSpec(f);
    if(sc>0){hw=spec.w/2/sc;hh=spec.h/2/sc;}
  }
  /* Запас 1″ вокруг надписи: в остром углу её иначе накрывает подпись угла. */
  var mw=hw?hw+1:0,mh=hh?hh+1:0;
  var onGlass=function(p){return fabPointInPoly(p,g.P);};
  var fits=function(p){
    return onGlass(p)&&[[-mw,-mh],[mw,-mh],[mw,mh],[-mw,mh]].every(function(d){return onGlass([p[0]+d[0],p[1]+d[1]]);});
  };
  var right=b.maxX-dx-hw,leftX=b.minX+dx+hw,low=b.minY+dy+hh,high=b.maxY-dy-hh;
  var candidates=[[right,low],[right,high],[leftX,low],[leftX,high],[(b.minX+b.maxX)/2,(b.minY+b.maxY)/2]]
    .map(function(p){return p.map(shapeSnapManufacturing16);});
  var corner=candidates.slice(0,4).find(fits);
  if(corner)return corner;
  /* Углы габарита не подошли (треугольник, скос, вогнутый контур) — ищем от
     нижнего правого угла внутрь, к центру только в самом конце. */
  for(var gy=1;gy<32;gy++)for(var gx=31;gx>0;gx--){
    var q=[shapeSnapManufacturing16(b.minX+w*gx/32),shapeSnapManufacturing16(b.minY+h*gy/32)];
    if(fits(q))return q;
  }
  return candidates.find(onGlass)||candidates[4];
}
function shapeDefaultSandblastPoint(g){
  if(!g||!g.b||!(g.P||[]).length)return [3,1];
  var b=g.b,c=[shapeSnapManufacturing16((b.minX+b.maxX)/2),shapeSnapManufacturing16((b.minY+b.maxY)/2)];
  if(fabPointInPoly(c,g.P))return c;
  /* Центр габарита вне стекла — ближайшая к нему точка на стекле. */
  var best=null,w=b.maxX-b.minX,h=b.maxY-b.minY;
  for(var gy=1;gy<32;gy++)for(var gx=1;gx<32;gx++){
    var q=[shapeSnapManufacturing16(b.minX+w*gx/32),shapeSnapManufacturing16(b.minY+h*gy/32)];
    if(!fabPointInPoly(q,g.P))continue;
    var d=Math.hypot(q[0]-c[0],q[1]-c[1]);
    if(!best||d<best.d)best={p:q,d:d};
  }
  return best?best.p:shapeDefaultStampPoint(g);
}

/* ---------- Выбор оператора: sDraft.dims ---------- */
function shapeDimsMap(){
  if(!sDraft.dims||typeof sDraft.dims!=='object')sDraft.dims={};
  return sDraft.dims;
}
function shapeDimEntry(id,axis){
  var m=shapeDimsMap(),e=m[id]||(m[id]={});
  return e[axis]||(e[axis]={});
}
/* Пустая запись оформления не хранится: карта должна показывать только то, что
   оператор действительно поменял, иначе экспорт заказа обрастает шумом. */
function shapeDimPrune(id,axis){
  var m=shapeDimsMap(),e=m[id];if(!e)return;
  var rec=e[axis];
  if(rec&&rec.hide!==true&&!rec.off&&!rec.ref&&!rec.by&&!rec.turn)delete e[axis];
  if(!Object.keys(e).length)delete m[id];
}
function shapeSelectDim(id,axis){
  var same=sDimEdit&&sDimEdit.id===id&&sDimEdit.axis===axis;
  sMetricDimEdit=null;sLayoutEdit=null;sDimEdit=same?null:{id:id,axis:axis};
  /* Размер и его карточка — одно и то же: выбрали на чертеже, открылась карточка. */
  /* Размер раскладки не принадлежит ни элементу, ни фиче: раскрывать по нему
     карточку нечего, а на чужом id разворачивалась пустая. */
  if(!same&&String(id).indexOf(SHAPE_MUNTIN_DIM)!==0){
    if(shapeManufacturingItemById(id))sManufacturingSelected=id;
    else sFeatureExpandedId=id;
  }
  render();
}
function shapeToggleDimHide(id,axis){
  var rec=shapeDimEntry(id,axis);
  if(rec.hide===true)delete rec.hide;else rec.hide=true;
  shapeDimPrune(id,axis);render();
}
/* ↻ — число размера поворачивает чертёжник, 90° за нажатие (владелец, 07.12.2026). */
function shapeTurnDim(id,axis){
  var rec=shapeDimEntry(id,axis),turn=((+rec.turn||0)+90)%360;
  if(turn)rec.turn=turn;else delete rec.turn;
  shapeDimPrune(id,axis);render();
}
function shapeNudgeDim(id,axis,step){
  var rec=shapeDimEntry(id,axis),v=Math.max(SHAPE_DIM_OFF_MIN,Math.min(SHAPE_DIM_OFF_MAX,(+rec.off||0)+step));
  if(v)rec.off=v;else delete rec.off;
  shapeDimPrune(id,axis);render();
}
function shapeSetDimRef(id,axis,ref){
  var rec=shapeDimEntry(id,axis),prev=rec.ref;
  if(ref)rec.ref=String(ref);else delete rec.ref;
  shapeDimPrune(id,axis);
  /* Center — сразу посередине (дальше держит shapeCenterSync); не встал (середина вне стекла) — отсчёт прежний. */
  if((ref==='center'||ref==='mid')&&!shapeCenterPlace(id,axis)){
    var back=shapeDimEntry(id,axis);
    if(prev)back.ref=prev;else delete back.ref;
    shapeDimPrune(id,axis);
    alert('The center is outside the finished glass contour.');
  }
  render();
}
function shapeSetDimBy(id,by){
  var rec=shapeDimEntry(id,'e');
  if(by)rec.by=String(by);else delete rec.by;
  shapeDimPrune(id,'e');render();
}

/* ---------- Center ---------- */
/* Длина кромки, на которой стоит фурнитура: у DXF и 2D sketch — по номеру кромки. */
function shapeMiEdgeLength(it,g){
  if(it.edgeId&&shapeIsDxfSource(sDraft)&&typeof shapeProdDxfEdgeById==='function'){
    var de=shapeProdDxfEdgeById(it.edgeId);
    return de?de.length:0;
  }
  var ed=shapeMiEdgeDefs(it,g)[it.edge||'left'];
  return ed?ed.len:0;
}
/* Поставить посередине: фурнитуру — в середину своей кромки или стороны окна, окно и метку (Stamp, Sandblast…) — в середину
   габарита стекла по оси. Отверстие ставит shapeSetManufacturingHoleReference / shapeCenterSync. false — середина вне стекла. */
function shapeCenterPlace(id,axis,g){
  g=g||shapeManufacturingGeometry();if(!g||!sDraft)return false;
  var it=shapeManufacturingItemById(id);
  if(it&&it.type!=='hole'){
    var len=shapeMiEdgeLength(it,g);if(!(len>0))return false;
    var d=shapeSnapManufacturing16(len/2);
    if(Math.abs(d-(+it.distance||0))>1e-9)it.distance=d;
    return true;
  }
  var f=((sDraft.features)||[]).find(function(x){return x&&x.id===id;});
  if(!f||(axis!=='h'&&axis!=='v'))return false;
  var m=shapeSnapManufacturing16(shapeRefMid(g,axis)),key=axis==='h'?'x':'y',value;
  if(f.type==='cutout'){
    var w=inch(f.width),h=inch(f.height),c=axis==='h'?[m,inch(f.y)+h/2]:[inch(f.x)+w/2,m];
    if(!fabPointInPoly(c,g.P))return false;
    value=frac64(shapeSnapManufacturing16(m-(axis==='h'?w:h)/2));
  }else if(shapeIsPointMark(f)){
    if(!fabPointInPoly(axis==='h'?[m,inch(f.y)]:[inch(f.x),m],g.P))return false;
    value=shapeFrac16(m);
  }else return false;
  if(String(f[key])!==value)f[key]=value;
  return true;
}
/* Center держится сам: перед каждой отрисовкой элементы с Center снова встают посередине — стекло, окно или кромку поменяли
   (владелец 11.12.2026: «стекло поменяли — посередине»). Первая отрисовка открытой фигуры переводит Center версий 5.388–5.389
   (число от середины со знаком): стоял не посередине — становится Left / Bottom на том же месте. */
var sShapeCenterMigrate=false;
function shapeCenterSync(){
  if(!sDraft)return;
  var g=shapeManufacturingGeometry();if(!g)return;
  shapeMiSyncEdges(g);
  var migrate=sShapeCenterMigrate;sShapeCenterMigrate=false;
  var off=function(a,b){return Math.abs(a-b)>1/32;};
  function syncHole(it){
    var sh=shapeHoleGroupShift(it),q={x:it.x,y:it.y};
    [['h','hRef','x',0,'left'],['v','vRef','y',1,'bottom']].forEach(function(a){
      var ref=a[1],key=a[2],shift=sh[a[3]];if(it[ref]!=='center')return;
      var m=shapeRefMid(g,a[0]);
      if(migrate&&off(it[key]+shift,m)){it[ref]=a[4];return;}
      q[key]=shapeSnapManufacturing16(m-shift);
    });
    var moved=q.x!==it.x||q.y!==it.y;
    if(moved&&fabPointInPoly([q.x,q.y],g.P)&&!shapeHolePairProblem(Object.assign({},it,q),g)){it.x=q.x;it.y=q.y;}
  }
  shapeManufacturingItems().forEach(function(it){
    if(it.type==='hole'){syncHole(it);return;}
    if(!shapeMiRefIsMid(it.id))return;
    if(migrate){
      var len=shapeMiEdgeLength(it,g);
      if(len>0&&off(+it.distance||0,len/2)){
        delete shapeDimEntry(it.id,'e').ref;
        shapeDimPrune(it.id,'e');
        return;
      }
    }
    shapeCenterPlace(it.id,'e',g);
  });
  ((sDraft.features)||[]).forEach(function(f){
    if(!f||(f.type!=='cutout'&&!shapeIsPointMark(f)))return;
    ['h','v'].forEach(function(axis){
      if(shapeDimRef(sDraft,f.id,axis,'')!=='center')return;
      if(migrate){
        var at=inch(axis==='h'?f.x:f.y)+(f.type==='cutout'?inch(axis==='h'?f.width:f.height)/2:0);
        if(off(at,shapeRefMid(g,axis))){shapeDimEntry(f.id,axis).ref=axis==='h'?'left':'bottom';return;}
      }
      shapeCenterPlace(f.id,axis,g);
    });
  });
}

/* ---------- Кнопки размера в карточке ----------
   Те же кнопки, что и в панели на чертеже. Нужны обе: скрытый размер иначе
   было бы нечем вернуть, если элемент не выбран. */
function shapeFabDimHidden(id,axis){
  var r=((sDraft&&sDraft.drawingLayout)||{})[id+':'+axis];
  return r?r.hide===true:shapeDimHidden(sDraft,id,axis);
}
/* Hide / Show и − / + в карточке перерисовывают только чертёж (refreshShapeEditor), без render() всего экрана: «+» был двумя
   перерисовками подряд — сдвиг из меню чертежа и render() (замер 15.12.2026: 104 мс против 48–64 при CPU ×4). Надпись кнопки
   подтягивает shapeFabDimButtonsSync — и когда размер спрятали с чертежа. */
function shapeFabDimToggle(id,axis){
  if(!sDraft)return;
  var key=id+':'+axis,rec=shapeLayoutEntry(key);
  if(rec.hide===true)delete rec.hide;else rec.hide=true;
  shapeLayoutPrune(key);refreshShapeEditor();
}
function shapeFabDimStep(id,axis,step){
  if(shapeFabDimShift(id+':'+axis,step))refreshShapeEditor();
}
function shapeFabDimButtonsSync(){
  document.querySelectorAll('[data-on-click="shapeFabDimToggle"]').forEach(function(b){
    var a;try{a=JSON.parse(b.getAttribute('data-args-click')||'[]');}catch(e){return;}
    var hidden=shapeFabDimHidden(a[0],a[1]),text=hidden?'Show':'Hide';
    b.classList.toggle('off',hidden);if(b.textContent!==text)b.textContent=text;
  });
}
function shapeDimControlsHTML(id,axes){
  var rows=axes.map(function(a){
    var key=String(a.key??''),hidden=shapeFabDimHidden(id,a.key);
    var button=function(cls,action,text){return `<button type='button' class='sm${cls}' ${action}>${text}</button>`;};
    return `<div class='shape-dim-control'><span>${a.label}</span>`
      +button(hidden?' off':'',onAct('click',shapeFabDimToggle,String(id??''),key),hidden?'Show':'Hide')
      +button('',onAct('click',shapeFabDimStep,String(id??''),key,-1),'−')
      +button('',onAct('click',shapeFabDimStep,String(id??''),key,1),'+')+`</div>`;
  }).join('');
  return `<div class='shape-dim-controls'>${rows}</div>`;
}
