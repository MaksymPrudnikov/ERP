/* =====================================================================
   erp/views/shape-lay-edge-ui · Orientation фигуры из DXF и 2D sketch: As drawn / Auto · smallest / Pick edge
   Владелец 17.12.2026 (рейлинг): «для резки и чертежа мою фигуру нужно расположить так… бордеров меньше»,
   «когда кладу фигуру ничего не должно поехать», «Да, делай» к макету Рейлинг_отверстия_в_2D_sketch.png.
   Поворот жёсткий: отверстия едут вместе со стеклом, отсчёт отверстия — от двух ближних кромок под 90°,
   каждое отверстие отдельное («каждое выставляется отдельно»). Отверстие из 2D sketch идёт на CNC: на листе Ø и размеры,
   поставленные в окне (shape/sketch-notes, владелец 18.12.2026); свои размеры положения лист у него прячет.
   Где точно повернуть нельзя (модификаторы, метки не на кромке DXF) — фигура не поворачивается, причина в сообщении.
   Новая фигура — Auto; поворот только при выигрыше ≥ 5 % площади реза.
   IN : sDraft, shape/lay-edge, ShapeModule.compute, shapeHoleCenters, shapeManufacturingGeometry,
        shapeRefDatums (view/shape-mark-position-ui), shapeRefIsPick, shapeRefPickTransform (view/shape-ref-pick-ui), shapeSketchPreview (shape/sketch-source)
   OUT: shapeNotchCutSet, shapeNotchCutHTML (рез выреза в углу), shapeLayChords, sLayPick, shapeLaySet, shapeLayChoose, shapeLayRowHTML, shapeLayPickFromEvent, shapeLayPickOverlaySvg,
        shapeLaySketchKeep, shapeLaySketchHoles
   ===================================================================== */
let sLayPick=false;
function shapeLayOf(def){var s=def&&def.source;return s&&s.kind==='dxf'&&s.lay||null;}
function shapeLayFrom(def){var l=shapeLayOf(def);return (l?l.from:def.source.preview.points).map(function(p){return p.slice();});}
function shapeLayNow(def){var l=shapeLayOf(def);return l?{c:l.c,s:l.s,dx:l.dx,dy:l.dy}:shapeLayIdentity();}
function shapeLayModeOf(def){var l=shapeLayOf(def);return l?l.mode:'drawn';}
/* Что не повернуть точно. Пусто — можно. Метка на кромке DXF (edgeId + расстояние вдоль кромки) поворачивается сама. */
function shapeLayRefuse(def){
  if((def.features||[]).length)return 'geometry modifiers';
  if((def.manufacturingItems||[]).some(function(o){return o.type!=='hole'&&!o.edgeId;}))return 'marks that are not tied to an edge';
  return '';
}
function shapeLaySize(P){var b=fabEdgeBounds(P);return {width16:Math.round((b.maxX-b.minX)*16),height16:Math.round((b.maxY-b.minY)*16)};}
/* Стороны реза через вырез: прямые от вершины до вершины, которых у стекла нет. Auto кладёт на X и их (владелец 18.12.2026:
   «строить максимально с меньшим количеством вейстеджа»). Только у фигуры с резом от вершины до вершины. */
function shapeLayChords(def,from){
  if(def.notchCut!=='chord')return [];
  var C=shapePrepareCuttingContour(from,from.map(function(){return 0;}),ShapeModule.dxfPointEdgeIds(def),null,'chord'),Q=C.points,n=from.length;if(!C.reduced)return [];
  return Q.map(function(a,k){
    var b=Q[(k+1)%Q.length],i=from.findIndex(function(p){return p[0]===a[0]&&p[1]===a[1];}),q=from[(i+1)%n];
    return i<0||q[0]===b[0]&&q[1]===b[1]?null:{i:i,a:a,b:b,len:Math.hypot(b[0]-a[0],b[1]-a[1])};
  }).filter(function(e){return e&&e.len>=.5;}).sort(function(x,y){return y.len-x.len;}).slice(0,8);
}
/* Auto: прямоугольник реза с бордером меньше всего. Равные — как нарисовано, потом длинная кромка. */
function shapeLayBest(def,from){
  var cands=[{edge:0,m:shapeLayIdentity()}].concat(shapeLayEdges(from,def.source.preview.segments).filter(function(e){return e.len>=.5;}).slice(0,8).map(function(e){return {edge:e.i,m:shapeLayMatrix(from,e.i)};}),shapeLayChords(def,from).map(function(e){return {edge:e.i,m:shapeLayMatrixOn(from,e.a,e.b)};}));
  /* Мера одна для всех: рез (footprint), если он посчитан у каждого варианта, иначе габарит контура. */
  var all=cands.map(function(c){
    var P=shapeLayPoints(from,c.m),d=JSON.parse(JSON.stringify(def)),f=null;
    d.source.preview=Object.assign({},d.source.preview,{points:P},shapeLaySize(P));delete d.source.lay;
    /* Отверстия резу не нужны, а на примерке они остались бы на старом месте, вне стекла: рез не считался, и Auto мерил без бордера. */
    d.manufacturingItems=[];
    d.w=frac64(d.source.preview.width16/16);d.h=frac64(d.source.preview.height16/16);
    try{var r=ShapeModule.compute(d);f=r&&r.productionCutting&&r.productionCutting.footprint;}catch(e){f=null;}
    var b=fabEdgeBounds(P);return {c:c,f:f&&f.width>0&&f.height>0?f.width*f.height:0,b:(b.maxX-b.minX)*(b.maxY-b.minY)};
  }),useF=all.every(function(x){return x.f>0;}),best=null,was=useF?all[0].f:all[0].b;
  /* Равные по площади (у параллелограмма две длинные кромки) — меньший поворот от того, как нарисовано, при равном — против часовой.
     Иначе выбор зависел от того, с какой точки начат контур, и одна и та же фигура ложилась то так, то наоборот. */
  var turn=function(m){var t=Math.atan2(m.s,m.c);return Math.abs(t)+(t<-1e-9?1e-6:0);};
  /* Поворот — только с настоящим выигрышем: рез меньше хотя бы на 2 %, а у кромки почти по оси (до 2°: уклон пола, заваленный бок) — на 5 %,
     иначе уклон 1/8″ уезжал бы на чертеже с низа на бок. */
  var near=function(m){var d=Math.abs(Math.atan2(m.s,m.c)*180/Math.PI)%90;return Math.min(d,90-d)<2;};
  all.forEach(function(x,k){
    var a=useF?x.f:x.b,c=x.c;if(k&&a>was*(near(c.m)?.95:.98))return;
    var tie=best&&Math.abs(a-best.a)<=1e-6*Math.max(1,best.a);
    if(!best||(!tie&&a<best.a)||(tie&&turn(c.m)<turn(best.m)-1e-9))best={a:a,edge:c.edge,m:c.m};
  });
  return best;
}
/* Скрыть размеры положения отверстия (виден только Ø): h и v — как кнопка Hide у размера. */
function shapeLayHideDims(def,id,hide){
  ['h','v'].forEach(function(a){if(!hide||!hide[a])return;def.dims=def.dims||{};var e=def.dims[id]=def.dims[id]||{};e[a]=Object.assign({},e[a],{hide:true});});
}
function shapeLayDia(d){var n=Math.round(d*64);return Math.abs(d*64-n)<1e-6?frac64(n/64):String(+(+d).toFixed(6));}
/* Отверстия едут вместе со стеклом: центр → как нарисовано → новый поворот. Каждое — отдельно (владелец 17.12.2026:
   «каждое выставляется отдельно»); ряд, пара и тройка раскладываются на одиночные. Скрытые размеры остаются скрытыми. */
function shapeLayMoveHoles(def,old,nw,P){
  var keep=[],gone=[],singles=[];
  (def.manufacturingItems||[]).forEach(function(o){
    if(o.type!=='hole'){keep.push(o);return;}
    gone.push(o.id);
    var hide={h:shapeDimHidden(def,o.id,'h'),v:shapeDimHidden(def,o.id,'v')},C=shapeHoleCenters(o);
    C.forEach(function(c){
      var q=shapeLayMap(nw,shapeLayUnmap(old,c));
      singles.push({id:C.length===1?o.id:'',hide:hide,h:{type:'hole',x:shapeDxfCoord(q[0]),y:shapeDxfCoord(q[1]),diameter:o.diameter,note:o.note||'',fromFile:o.fromFile===true,ask:o.ask===true}});
    });
  });
  var made=singles;
  if(keep.length+made.length>SHAPE_MANUFACTURING_LIMIT)return false;
  if(def.dims)gone.forEach(function(id){delete def.dims[id];});
  def.manufacturingItems=keep.concat(made.map(function(s){
    var h=s.h,near=shapeLayNearEdges(P,def.source.preview.segments,[h.x,h.y]),raw=Object.assign({},h,{id:s.id||shapeNewEntityId('mi-'),hRef:near.h!=null?'e'+near.h:'left',vRef:near.v!=null?'e'+near.v:'bottom'});
    if(raw.fromFile)delete raw.exact;else{delete raw.fromFile;raw.exact=true;}
    /* Круг из файла ещё не добавлен человеком — после Auto тоже: рамка Found in the drawing спросит (аудит 28.12.2026, №6). */
    if(!raw.ask)delete raw.ask;
    shapeLayHideDims(def,raw.id,s.hide);
    return shapeNormalizeManufacturingItem(raw);
  }));
  return true;
}
/* Поворот заберёт то, что поставил человек: ряд, пару или тройку (станут одиночными) или отсчёт не от ближней стороны (Center,
   Pick, дальний край) — после поворота мерят от ближних кромок. Left / Bottom у отверстия из файла — не выбор, а начальное. */
function shapeLayTurnLoses(def){
  var pre=def.source.preview,g={P:pre.points,b:fabEdgeBounds(pre.points)};
  return (def.manufacturingItems||[]).some(function(o){
    if(o.type!=='hole')return false;if(shapeHoleCount(o)>1)return true;
    var near=shapeLayNearEdges(pre.points,pre.segments,[o.x,o.y]),d=shapeRefDatums(g,o.x,o.y);
    var chosen=function(ref,edge,lo,hi,gapLo,gapHi){
      if(ref==='center')return true;if(shapeRefIsPick(ref))return ref!=='e'+edge;
      return ref===hi?o.fromFile===true||gapHi>gapLo+1/16:o.fromFile!==true&&gapLo>gapHi+1/16;
    };
    return chosen(o.hRef||'left',near.h,'left','right',o.x-d.left,d.right-o.x)||chosen(o.vRef||'bottom',near.v,'bottom','top',o.y-d.bottom,d.top-o.y);
  });
}
/* Положить фигуру: mode drawn | auto | edge. Отверстия едут только при настоящем повороте. ask — вопрос, если поворот заберёт
   поставленное человеком (shapeLayTurnLoses): «нет» — фигура остаётся как лежала. */
function shapeLaySet(def,mode,edge,ask){
  var src=def&&def.source;if(!shapeIsDxfSource(def)||!src.preview||(src.preview.points||[]).length<3)return {ok:false,msg:''};
  var from=shapeLayFrom(def),old=shapeLayNow(def),pick;
  if(mode==='drawn')pick={edge:0,m:shapeLayIdentity()};
  else if(mode==='edge'){
    if(!shapeLayEdges(from,src.preview.segments).some(function(e){return e.i===edge;}))return {ok:false,msg:'Pick a straight edge.'};
    pick={edge:edge,m:shapeLayMatrix(from,edge)};
  }else{mode='auto';pick=shapeLayBest(def,from);}
  var changed=!shapeLaySame(old,pick.m),P=changed?shapeLayPoints(from,pick.m):src.preview.points,found=changed?shapeFoundMemo(def):[];
  if(changed){
    var why=changed?shapeLayRefuse(def):'';
    if(why)return {ok:false,msg:'This shape has '+why+'. They can’t turn with the glass exactly yet, so the shape stays as it is. Lay the shape on an edge before adding them.'};
    if(ask&&shapeLayTurnLoses(def)&&!confirm(ask))return {ok:true,changed:false};
    if(!shapeLayMoveHoles(def,old,pick.m,P))return {ok:false,msg:'Too many holes to turn the shape.'};
  }
  if(changed){src.preview=Object.assign({},src.preview,{points:P},shapeLaySize(P));def.w=frac64(src.preview.width16/16);def.h=frac64(src.preview.height16/16);}
  src.lay={mode:mode,edge:pick.edge,from:from,c:pick.m.c,s:pick.m.s,dx:pick.m.dx,dy:pick.m.dy};
  shapeFoundFollow(def,found);
  return {ok:true,changed:changed};
}
function shapeLayKeepTurn(def,mode,edge,was){
  var from=shapeLayFrom(def),m={c:was.c,s:was.s,dx:0,dy:0},R=from.map(function(p){return shapeLayMap(m,p);}),src=def.source;
  m.dx=-Math.min.apply(null,R.map(function(p){return p[0];}));m.dy=-Math.min.apply(null,R.map(function(p){return p[1];}));
  var P=shapeLayPoints(from,m);if(!shapeLayMoveHoles(def,shapeLayIdentity(),m,P))return false;
  src.preview=Object.assign({},src.preview,{points:P},shapeLaySize(P));def.w=frac64(src.preview.width16/16);def.h=frac64(src.preview.height16/16);
  src.lay={mode:mode,edge:edge,from:from,c:m.c,s:m.s,dx:m.dx,dy:m.dy};return true;
}
/* Новый контур (загрузка DXF, Save чертежа): если лечь не вышло — как нарисовано, с сообщением. */
/* was — как фигура лежала. Есть Stamp, Sandblast или Mirror — они стоят в осях лежащего стекла: контур ложится прежним поворотом, их не
   трогая. Раньше поворот с ними отказывал, и Save без единой правки возвращал фигуру «как нарисовано»: другой штамп, 12,2 → 20,9 ft²
   к оплате (аудит 22.12.2026, №11). */
function shapeLayAdopt(def,mode,edge,was){
  if(was&&(def.features||[]).length&&shapeLayKeepTurn(def,mode,edge,was))return '';
  var r=shapeLaySet(def,mode,edge);
  if(!r.ok){var d=shapeLaySet(def,'drawn',0);if(!d.ok)delete def.source.lay;}
  return r.ok?'':r.msg;
}

/* ---------- Рез выреза в углу ---------- */
/* Две кнопки-значка: от вершины до вершины | прямоугольник; слова — в подсказке. Стоят последней ячейкой полосы размеров под
   чертежом, у всех фигур справа; только на вкладке реза и у фигуры с вырезом в углу (владелец 18.12.2026: «аккуратным, без
   большого текста, и чтобы у всех фигур он был в одном месте»; в строке вкладок — нет: «в шапке он становится на уровень с
   главным, а это опция для реза»). */
function shapeNotchCutSet(v){
  if(!sDraft)return;
  if(v==='chord')sDraft.notchCut='chord';else delete sDraft.notchCut;
  var r=shapeLayModeOf(sDraft)==='auto'?shapeLaySet(sDraft,'auto',0,'Turn the shape for the smaller cut? Hole rows become single holes, and sizes go from the nearest edges.'):null;
  render();if(r&&!r.ok&&r.msg)alert(r.msg);
}
function shapeNotchCutHTML(cut){
  if(sView!=='cutting'||!cut||!cut.cornerNotch||!sDraft)return '';
  var on=sDraft.notchCut==='chord'?'chord':'';
  return `<div class='shape-notch-cell'><span>Notch</span><div class='shape-notch-cut'>${[['chord','Point to point','M2 12.5V1.5H9L16 8V12.5Z'],['','Rectangle','M2 12.5V1.5H16V12.5Z']].map(function(o){
    return `<button type='button' title='${o[1]}' aria-label='${o[1]}'${on===o[0]?" class='on'":''} ${onAct('click',shapeNotchCutSet,o[0])}><svg viewBox='0 0 18 14' aria-hidden='true'><path d='${o[2]}'/><path class='n' d='M9 1.5V8H16'/></svg></button>`;}).join('')}</div></div>`;
}

/* ---------- Строка Orientation ---------- */
function shapeLayChoose(mode){
  if(mode==='edge'){sLayPick=!sLayPick;sRefPick=null;sManufacturingPlace=null;render();return;}
  sLayPick=false;var r=shapeLaySet(sDraft,mode,0);render();if(!r.ok&&r.msg)alert(r.msg);
}
function shapeLayRowHTML(){
  /* Узорное стекло: вместо Orientation — Direction (views/sales-pattern-ui). */
  var ribs=shapePatternRowHTML();if(ribs)return ribs;
  if(!sDraft||!shapeIsDxfSource(sDraft))return '';
  var mode=sLayPick?'edge':shapeLayModeOf(sDraft);
  /* Вид как у полей и переключателей шестерёнки чертежа: подпись сверху, выбранный режим залит (владелец 18.12.2026, вариант A). */
  return `<div class='shape-lay-row'><label>Orientation</label><span class='shape-lay-seg'>${[['drawn','As drawn'],['auto','Auto · smallest'],['edge','Pick edge']].map(function(o){
    return `<button type='button'${mode===o[0]?" class='on'":''} ${onAct('click',shapeLayChoose,o[0])}>${o[1]}</button>`;}).join('')}</span>${sLayPick?`<small>Tap the edge that goes down on X</small>`:''}</div>`;
}

/* ---------- Pick edge на чертеже ---------- */
function shapeLayPickEdges(){var g=shapeManufacturingGeometry();return g&&g.P?shapeLayEdges(g.P,sDraft.source.preview.segments).map(function(e){return {i:e.i,a:g.P[e.i],b:g.P[(e.i+1)%g.P.length]};}):[];}
function shapeLayPickFromEvent(ev,svg){
  var T=shapeRefPickTransform(),M=svg.getScreenCTM();if(!T||!M)return;
  var pt=svg.createSVGPoint();pt.x=ev.clientX;pt.y=ev.clientY;pt=pt.matrixTransform(M.inverse());
  var vb=svg.viewBox&&svg.viewBox.baseVal,tol=Math.max(8,.03*Math.max(vb&&vb.width||0,vb&&vb.height||0)),best=null;
  shapeLayPickEdges().forEach(function(e){
    var a=shapeAt(T,e.a),b=shapeAt(T,e.b),vx=b[0]-a[0],vy=b[1]-a[1],L=vx*vx+vy*vy||1e-30;
    var u=Math.max(0,Math.min(1,((pt.x-a[0])*vx+(pt.y-a[1])*vy)/L)),d=Math.hypot(a[0]+u*vx-pt.x,a[1]+u*vy-pt.y);
    if(d<=tol&&(!best||d<best.d))best={i:e.i,d:d};
  });
  if(!best)return;
  /* Узорное стекло: рисунок идёт вдоль этой стороны. */
  sLayPick=false;var r=shapeLaySet(sDraft,'edge',best.i);if(r.ok)shapePatternPut(null,'h');render();if(!r.ok&&r.msg)alert(r.msg);
}
function shapeLayPickOverlaySvg(T){
  if(!sLayPick||!T)return '';
  return `<g class='shape-ref-pick-layer'>${shapeLayPickEdges().map(function(e){var a=shapeAt(T,e.a),b=shapeAt(T,e.b);
    return `<line class='shape-ref-pick-edge' x1='${a[0]}' y1='${a[1]}' x2='${b[0]}' y2='${b[1]}'/>`;}).join('')}</g>`;
}

/* ---------- 2D sketch ---------- */
/* Отверстия, поставленные в карточке, — в координаты чертежа (до Save), чтобы после Save встать на то же место стекла. */
/* Отверстия из карточки при новом Save чертежа. Фигура не была повёрнута — отверстие (и ряд) остаётся как есть, только
   сдвиг начала чертежа; была повёрнута — центры в координаты чертежа, потом поедут вместе со стеклом. */
function shapeLaySketchKeep(old){
  var turned=!!(old&&old.lay&&!shapeLaySame(old.lay,shapeLayIdentity())),m=turned?{c:old.lay.c,s:old.lay.s,dx:old.lay.dx,dy:old.lay.dy}:shapeLayIdentity();
  var pre=old&&old.sketch?shapeSketchPreview(old.sketch):null,o=pre&&pre.ok?pre.origin:[0,0],out=[];
  shapeManufacturingItems().forEach(function(it){
    if(it.type!=='hole'||it.fromFile)return;
    if(!turned){out.push({whole:JSON.parse(JSON.stringify(it)),o:o});return;}
    /* Одиночное — под своим id: за ним идут выбранные кромки (shapeRefPickFollow). */
    var C=shapeHoleCenters(it);C.forEach(function(c){var q=shapeLayUnmap(m,c);out.push({id:C.length===1?it.id:'',x:q[0]+o[0],y:q[1]+o[1],diameter:it.diameter,note:it.note||''});});
  });
  return out;
}
/* Отверстия чертежа (sketch.H) и сохранённые из карточки — в фигуру, в контур как нарисовано. Отверстие чертежа идёт на CNC:
   размеры положения листа скрыты (их можно показать) — на листе стоят размеры из окна (shape/sketch-notes), Finished DXF
   несёт точное место. Вернёт, сколько вне стекла. */
function shapeLaySketchHoles(sketch,made,keep){
  var o=made.origin,P=made.preview.points,list=[],outside=0,had={},at=function(x,y){return [shapeDxfCoord(x-o[0]),shapeDxfCoord(y-o[1])];};
  shapeManufacturingItems().forEach(function(it){had[it.id]=true;});
  (sketch.H||[]).forEach(function(h){var p=at(h.x,h.y),id='mi-sk-'+h.id;if(!fabPointInPoly(p,P)){outside++;return;}
    list.push({id:id,type:'hole',x:p[0],y:p[1],diameter:shapeLayDia(h.d),fromFile:true});if(!had[id])shapeLayHideDims(sDraft,id,{h:true,v:true});});
  (keep||[]).forEach(function(h){
    if(h.whole){var w=h.whole;w.x=shapeDxfCoord(+w.x+h.o[0]-o[0]);w.y=shapeDxfCoord(+w.y+h.o[1]-o[1]);list.push(w);return;}
    var p=at(h.x,h.y);list.push({id:h.id,type:'hole',x:p[0],y:p[1],diameter:h.diameter,note:h.note,exact:true});});
  var ids={};list.forEach(function(h){ids[h.id]=true;});
  if(sDraft.dims)Object.keys(had).forEach(function(id){if(!ids[id]&&/^mi-sk-/.test(id))delete sDraft.dims[id];});
  sDraft.manufacturingItems=shapeManufacturingItems().filter(function(it){return it.type!=='hole';}).concat(list.map(function(h){if(!h.id)h.id=shapeNewEntityId('mi-');return shapeNormalizeManufacturingItem(h);}));
  return outside;
}
