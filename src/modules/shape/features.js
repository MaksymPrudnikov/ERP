/* =====================================================================
   shape/features · schema-v2
   Радиусы, отверстия, cutout, hardware prep и производные требования.
   IN : нормализованная фигура (shape/schema), геометрия core/poly
   OUT: shapeEdgeOps, shapeThicknessMm, shapeEdgeAllowance,
        shapeSafetyBorderPlan, shapeBorderFootprint, shapeFeatureGeometry
   ===================================================================== */

function shapeRadiusMap(def){var out={};(def.features||[]).forEach(function(f){if(f.type==='radius'&&f.vertexId)out[f.vertexId]=Math.max(0,inch(f.radius));});return out;}
function shapeApplyCornerRadii(topo,def){
  var V=topo.vertices||[],rmap=shapeRadiusMap(def),keys=Object.keys(rmap).filter(function(k){return rmap[k]>1e-9;});
  if(!keys.length||V.length<3)return Object.assign({radiusErrors:[],radiusWarns:[]},topo);
  var orient=fabSignedArea(V.map(function(v){return [v.x,v.y];})),corners=[],errors=[],warns=[],i;
  for(i=0;i<V.length;i++){
    var v=V[i],r=rmap[v.id]||0;if(!(r>0)){corners.push(null);continue;}
    var prev=V[(i-1+V.length)%V.length],next=V[(i+1)%V.length],u1=[prev.x-v.x,prev.y-v.y],u2=[next.x-v.x,next.y-v.y],l1=Math.hypot(u1[0],u1[1]),l2=Math.hypot(u2[0],u2[1]);
    if(l1<1e-8||l2<1e-8){errors.push('Radius '+v.id+': adjacent edge is degenerate.');corners.push(null);continue;}
    u1=[u1[0]/l1,u1[1]/l1];u2=[u2[0]/l2,u2[1]/l2];
    var cross=u1[0]*u2[1]-u1[1]*u2[0],convex=cross*orient<0;
    var dot=Math.max(-1,Math.min(1,u1[0]*u2[0]+u1[1]*u2[1])),theta=Math.acos(dot),tan=Math.tan(theta/2),sin=Math.sin(theta/2);
    if(theta<.02||Math.PI-theta<.02||Math.abs(tan)<1e-8||Math.abs(sin)<1e-8){errors.push('Radius '+v.id+': corner angle cannot be filleted.');corners.push(null);continue;}
    var tangent=r/tan;if(tangent>=l1-1e-7||tangent>=l2-1e-7){errors.push('Radius '+v.id+' does not fit adjacent edges.');corners.push(null);continue;}
    if(!convex&&(r>l1/2+1e-7||r>l2/2+1e-7))warns.push('Radius '+v.id+': the inside radius is more than half of an adjacent edge.');
    var bis=[u1[0]+u2[0],u1[1]+u2[1]],bl=Math.hypot(bis[0],bis[1]);bis=[bis[0]/bl,bis[1]/bl];
    /* Внутренний (вогнутый) угол — то же скругление, что 2D sketch: центр на биссектрисе снаружи стекла, дуга
       короткая (план правок 15.12, A2: раньше запрет «concave corner fillets require a hardware/CNC template»). */
    corners.push({vertexId:v.id,r:r,t:tangent,concave:!convex,prev:[v.x+u1[0]*tangent,v.y+u1[1]*tangent],next:[v.x+u2[0]*tangent,v.y+u2[1]*tangent],center:[v.x+bis[0]*(r/sin),v.y+bis[1]*(r/sin)],parentEdges:[prev.outEdge,v.outEdge]});
  }
  for(i=0;i<V.length;i++){
    var a=corners[i],b=corners[(i+1)%V.length],L=Math.hypot(V[(i+1)%V.length].x-V[i].x,V[(i+1)%V.length].y-V[i].y);
    /* Равенство — допустимое касание: два R10 на ребре 20 образуют одну
       непрерывную полукруглую арку. Ошибка нужна только при пересечении. */
    if((a?a.t:0)+(b?b.t:0)>L+1e-7)errors.push('Corner radii overlap on edge '+(V[i].outEdge||('E'+(i+1)))+'.');
  }
  if(errors.length)return Object.assign({radiusErrors:errors,radiusWarns:warns},topo);
  var points=[],ids=[],arcMeta={},dir=orient<0?-1:1;
  function same(a,b){return a&&b&&Math.hypot(a[0]-b[0],a[1]-b[1])<1e-7;}
  function pushSegment(id,end){if(!points.length)points.push(end.slice());else if(!same(points[points.length-1],end)){ids.push(id);points.push(end.slice());}}
  var first=corners[0]?corners[0].next:[V[0].x,V[0].y];points.push(first.slice());
  for(i=0;i<V.length;i++){
    var ni=(i+1)%V.length,edgeId=V[i].outEdge||('E'+(i+1)),end=corners[ni]?corners[ni].prev:[V[ni].x,V[ni].y];pushSegment(edgeId,end);
    var c=corners[ni];if(c){
      var a0=Math.atan2(c.prev[1]-c.center[1],c.prev[0]-c.center[0]),a1=Math.atan2(c.next[1]-c.center[1],c.next[0]-c.center[0]);
      if(c.concave){while(a1-a0>Math.PI)a1-=Math.PI*2;while(a0-a1>Math.PI)a1+=Math.PI*2;}
      else if(dir<0){while(a1>=a0)a1-=Math.PI*2;if(a0-a1>Math.PI)a1+=Math.PI*2;}else{while(a1<=a0)a1+=Math.PI*2;if(a1-a0>Math.PI)a1-=Math.PI*2;}
      var delta=a1-a0,n=Math.max(4,Math.min(64,Math.ceil(Math.abs(delta)*Math.max(5,c.r*10)))),rid='R:'+c.vertexId;arcMeta[rid]=c;
      for(var k=1;k<=n;k++){var ang=a0+delta*k/n;pushSegment(rid,[c.center[0]+c.r*Math.cos(ang),c.center[1]+c.r*Math.sin(ang)]);}
    }
  }
  if(points.length>1&&same(points[0],points[points.length-1]))points.pop();
  while(ids.length<points.length)ids.push(ids[ids.length-1]||'EDGE');
  var edges=[];for(i=0;i<points.length;i++){var p1=points[i],p2=points[(i+1)%points.length],id=ids[i],meta=arcMeta[id];edges.push({id:id,segmentId:id+':'+i,type:meta?'arc-sample':'line',p1:p1,p2:p2,length:Math.hypot(p2[0]-p1[0],p2[1]-p1[1]),parentEdges:meta?meta.parentEdges:null});}
  return {vertices:V,points:points,pointEdgeIds:ids,edges:edges,analytic:topo.analytic,radiusErrors:[],radiusWarns:warns,radiusMeta:arcMeta};
}

function shapeEdgePath(geo,id){return (geo.edges||[]).filter(function(e){return e.id===id||e.segmentId===id;});}
function shapePointAlongPhysicalEdge(geo,id,distance){
  var path=shapeEdgePath(geo,id),left=Math.max(0,+distance||0);if(!path.length)return null;
  for(var i=0;i<path.length;i++){var e=path[i],L=e.length||Math.hypot(e.p2[0]-e.p1[0],e.p2[1]-e.p1[1]);if(left<=L+1e-8){var t=L?Math.max(0,Math.min(1,left/L)):0,dx=e.p2[0]-e.p1[0],dy=e.p2[1]-e.p1[1],ll=Math.hypot(dx,dy)||1;return {point:[e.p1[0]+dx*t,e.p1[1]+dy*t],tangent:[dx/ll,dy/ll],edge:e};}left-=L;}
  e=path[path.length-1];var dx2=e.p2[0]-e.p1[0],dy2=e.p2[1]-e.p1[1],l2=Math.hypot(dx2,dy2)||1;return {point:e.p2.slice(),tangent:[dx2/l2,dy2/l2],edge:e,clamped:true};
}
function shapeHardwarePolygon(anchor,def,orientation){
  var w=inch(def.prepWidth),h=inch(def.prepHeight),ins=inch(def.inset),t=anchor.tangent,n=orientation<0?[t[1],-t[0]]:[-t[1],t[0]],c=[anchor.point[0]+n[0]*(ins+h/2),anchor.point[1]+n[1]*(ins+h/2)],hw=w/2,hh=h/2;
  function p(a,b){return [c[0]+t[0]*a+n[0]*b,c[1]+t[1]*a+n[1]*b];}
  return {center:c,points:[p(-hw,-hh),p(-hw,hh),p(hw,hh),p(hw,-hh)],normal:n,tangent:t};
}
function shapeFeatureGeometry(def,geo){
  var out={holes:[],cutouts:[],hardware:[],stamps:[],sandblasts:[],radii:[],all:[]},orientation=fabSignedArea(geo.points||[]);
  (def.features||[]).forEach(function(f){
    if(f.type==='radius'){out.radii.push({id:f.id,vertexId:f.vertexId,radius:inch(f.radius),source:f});return;}
    if(f.type==='hole'){var h={id:f.id,type:'hole',center:[inch(f.x),inch(f.y)],diameter:inch(f.diameter),minEdge:inch(f.minEdge),source:f};out.holes.push(h);out.all.push(h);return;}
    if(f.type==='cutout'){var x=inch(f.x),y=inch(f.y),w=inch(f.width),hh=inch(f.height),cr=inch(f.cornerRadius),c={id:f.id,type:'cutout',x:x,y:y,width:w,height:hh,cornerRadius:cr,points:shapeRoundedRectPoints(x,y,w,hh,cr),source:f};out.cutouts.push(c);out.all.push(c);return;}
    if(f.type==='hardware'){
      var a=shapePointAlongPhysicalEdge(geo,f.edgeId,inch(f.distance));if(!a){var bad={id:f.id,type:'hardware',invalid:true,source:f};out.hardware.push(bad);out.all.push(bad);return;}
      var pg=shapeHardwarePolygon(a,f,orientation),hw={id:f.id,type:'hardware',name:f.name,edgeId:f.edgeId,anchor:a,center:pg.center,points:pg.points,holeDia:inch(f.holeDia),source:f};out.hardware.push(hw);out.all.push(hw);return;
    }
    if(f.type==='stamp'){var s={id:f.id,type:'stamp',point:[inch(f.x),inch(f.y)],text:shapeStampText(f),source:f};out.stamps.push(s);out.all.push(s);}
    /* Пескоструй и обе зеркальные позиции — метки по ТЕЛУ стекла: одна точка,
       одна рамка в две строки, один участок в цеху. Список общий, потому что из
       него рисует подпись shapeProductionFeaturesSvg и из него же берутся
       требования цеха. Пока сюда попадал только пескоструй, зеркальные позиции
       заводились в карточке и считались в деньгах, но на чертеже не появлялись:
       рисовать было нечего. */
    if(shapeIsPointMark(f)&&f.type!=='stamp'){
      var mirror=f.type!=='sandblast';
      var sb={id:f.id,type:f.type,point:[inch(f.x),inch(f.y)],
        coverage:mirror?'':shapeSandblastCoverage(f),
        /* У герметика стороны нет вовсе — он идёт по кромке. */
        side:f.type==='mirrorsealant'?'':(mirror?shapeMirrorSide(f):shapeSandblastSide(f)),
        text:shapeSurfaceMarkLabel(f,geo.edges).toUpperCase(),source:f};
      out.sandblasts.push(sb);out.all.push(sb);
    }
  });
  return out;
}

function shapeRoundedRectPoints(x,y,w,h,r){
  r=Math.max(0,Math.min(+r||0,Math.max(0,w/2),Math.max(0,h/2)));if(!(r>0))return [[x,y],[x,y+h],[x+w,y+h],[x+w,y]];
  var target=1/2048,n=Math.max(6,Math.ceil((Math.PI/2)/Math.acos(Math.max(-1,1-target/Math.max(r,target))))),P=[],centers=[[x+r,y+h-r],[x+w-r,y+h-r],[x+w-r,y+r],[x+r,y+r]],starts=[Math.PI,Math.PI/2,0,-Math.PI/2];
  /* Каждая дуга — с обоими концами: стороны окна ровно прямые (было: конец дуги терялся, сторона шла косо на 0,0005″ у
     R 3/16, в DXF — 8.000263 вместо 8, проверка 10.12.2026). Совпавшие точки (r = половине стороны) — одной. */
  for(var q=0;q<4;q++)for(var i=0;i<=n;i++){var a=starts[q]-Math.PI*i/(2*n),p=[centers[q][0]+r*Math.cos(a),centers[q][1]+r*Math.sin(a)],l=P[P.length-1];if(!l||Math.hypot(p[0]-l[0],p[1]-l[1])>1e-9)P.push(p);}
  if(P.length>1&&Math.hypot(P[0][0]-P[P.length-1][0],P[0][1]-P[P.length-1][1])<=1e-9)P.pop();
  return P;
}
function shapeThicknessMm(def){var v=Number(String(def&&def.thickness==null?'':def.thickness).trim());return isFinite(v)?v:NaN;}
/* Таблица припуска в проекте ОДНА — shapeProductionAllowanceRule. Здесь она
   только переспрашивается: раньше значения были продублированы, и после
   правки цеховых цифр рассчитанная геометрия продолжала блокировать рез на
   16–19 mm, пока производственный путь уже считал 1/2". Ноль здесь означает
   «правила нет» — этот случай ловит validate и блокирует рез. */
function shapeOperationAllowance(type,th){var r=shapeProductionAllowanceRule(type,th);return r.ok?(+r.value||0):0;}
function shapeEdgeOps(def,id){return (def.edgeOps&&def.edgeOps[id])||[];}
/* Ручной припуск на кромке. Строка в дюймах по id кромки — то же хранение и
   тот же строгий парсер, что у safetyBorderEdges: это тоже цеховое число,
   принадлежащее форме.

   Читается ПЕРВЫМ и ПО НАЛИЧИЮ КЛЮЧА, а не по значению: ноль здесь законен
   (арис контур не съедает), и проверка «больше нуля» молча вернула бы кромку
   к табличному припуску. Через это поле ERP передаёт и припуск по ПЛИТЕ
   ламината: у склейки 6+6 на столе лежат две шестёрки, а не один кусок
   12.76 мм, и таблица по суммарной толщине дала бы втрое больший съём. */
function shapeEdgeAllowanceOverride(def,edgeId,parentEdges){
  var raw=(def&&def.edgeAllowances)||{},ids=[edgeId].concat(parentEdges||[]);
  for(var i=0;i<ids.length;i++){
    if(!Object.prototype.hasOwnProperty.call(raw,ids[i]))continue;
    var p=fabParseDimStrict(raw[ids[i]]==null?'':raw[ids[i]]);
    if(p.ok&&p.v>=0&&p.v<=SHAPE_ALLOWANCE_MAX_IN)return p.v;
  }
  return null;
}
function shapeEdgeAllowance(def,edge){
  var ov=shapeEdgeAllowanceOverride(def,edge.id,edge.parentEdges);
  if(ov!=null)return ov;
  var th=shapeThicknessMm(def),ops=shapeEdgeOps(def,edge.id).slice();
  if(edge.parentEdges)edge.parentEdges.forEach(function(id){ops=ops.concat(shapeEdgeOps(def,id));});
  var vals=ops.map(function(op){return shapeOperationAllowance(op.type,th);});return vals.length?Math.max.apply(null,vals):0;
}
/* ---------- Safety Border ----------
   Защитный отступ при резке и ломке на столе. В контур реза НЕ входит:
   деталь режется по finished + припуск кромки. Бордер сообщает раскрою,
   сколько пустого места оставить вдоль скошенной или дуговой кромки — и до
   соседней детали, и до края листа. Прямые кромки под 90° его не требуют:
   детали и так разделены собственными припусками.
   Клиент за бордер платит (лист расходуется из-за его скоса), поэтому он
   входит в оплачиваемый габарит, но никогда — в вырезаемый контур. */
/* Авто-значение бордера по толщине. 16–19 mm добавлены 31 августа 2026 по
   словам владельца: это очень редкие типы стекла, и 1/2" бордера там хватает,
   чтобы избежать проблем при резке и ломке. Меньше, чем у 8–15 mm, — так и
   задумано. Вне таблицы значение обязан ввести оператор. */
/* Запас по косой стороне — таблица цеха (владелец, 17 сентября 2026,
   базовый сетап Perfect Cut): 3–6 мм → 1″, 8–12 → 1 1/2″, 15–19 → 3″. Раньше
   в коде стояло 16–19 → 1/2″, и на толстом стекле программа считала запас
   в шесть раз меньше, чем режет цех. */
function shapeSafetyBorderAuto(th){if(th>=3&&th<8)return 1;if(th>=8&&th<15)return 1.5;if(th>=15)return 3;return 0;}
function shapeBorderStep(v){return Math.round((+v||0)*16)/16;}
const SHAPE_BORDER_FLAT=1/256;
function shapeEdgeNeedsBorder(edge,a,b){
  if(edge&&edge.type&&edge.type!=='line')return true;
  /* Скос — любое отклонение от вертикали/горизонтали больше 1/256″: та же
     величина, что и геометрический допуск контура (toleranceIn). На детали
     140″ это ловит уклон, вчетверо более мелкий, чем 1/64″.
     Угловой допуск здесь не годится: уклон 1/8″ на высоте 40″ — всего 0.18°,
     но ломать вдоль такой кромки уже небезопасно. */
  var dx=Math.abs(b[0]-a[0]),dy=Math.abs(b[1]-a[1]);
  return Math.min(dx,dy)>SHAPE_BORDER_FLAT;
}
/* Бордер задаётся по кромкам, как обработка в Edge Set: базовое значение
   ставится автоматически на скосы и дуги, а любую кромку — включая прямую —
   оператор может переопределить вручную. Ввод читается тем же строгим
   парсером, что Width/Height: «1 1/2», «1-1/2», «1/2», «1.5».
   Считается по подготовленному контуру резки; у legacy post-edge notch это
   контур после его снятия, а у Custom Shape — точный пользовательский контур. */
/* Тот же нормализатор, что у бордера: строка как есть, парсится при чтении.
   Пустая строка means «правки нет» и в объект не попадает — иначе очищенное
   поле навсегда прибивало бы припуск к нулю. */
/* Раскладка принадлежит ИЗДЕЛИЮ, а не составу пакета: один makeup стоит в
   десятке строк, и бар на одном стекле не должен заводить отдельный состав.
   Здесь и включение, и профиль, и количество баров, и посадка на стекле:
   зазор от кромки (sightline), торцевой зазор, отсчёт и сдвинутые оси. */
var SHAPE_MUNTIN_DEFAULT_PRODUCT='mb058_black';
function shapeNormalizeMuntin(raw){
  raw=raw&&typeof raw==='object'?raw:{};
  if(!raw.enabled)return {};
  var bar=function(n){var v=Math.round(+n);return Number.isFinite(v)&&v>=0?Math.min(12,v):0;};
  /* Записанный профиль остаётся, даже если в списке его нет: при загрузке фигуры читаются раньше Data → Muntin bars, и
     свой профиль после F5 становился чёрным 5/8″ (аудит 13.12.2026). */
  var out={enabled:true,
    productId:String(raw.productId||'').trim()||SHAPE_MUNTIN_DEFAULT_PRODUCT,
    verticalBars:raw.verticalBars==null?1:bar(raw.verticalBars),
    horizontalBars:raw.horizontalBars==null?1:bar(raw.horizontalBars),
    flipped:raw.flipped===true};
  if(raw.bar&&raw.bar.id===out.productId&&typeof normalizeMuntinProduct==='function')out.bar=normalizeMuntinProduct(raw.bar);
  /* Камеру выбирают только у Triple. Пустое значение не превращаем в первую
     камеру: старые записи не содержат подтверждённого положения бара. */
  if(raw.cavityIndex===0||raw.cavityIndex===1||raw.cavityIndex==='0'||raw.cavityIndex==='1')out.cavityIndex=+raw.cavityIndex;
  var setup=shapeNormalizeMuntinPositions(raw);
  Object.keys(setup).forEach(function(k){out[k]=setup[k];});
  return out;
}
function shapeNormalizeMuntinPositions(raw){
  raw=raw&&typeof raw==='object'?raw:{};
  var take=function(list){
    return (Array.isArray(list)?list:[]).map(function(v){return String(v==null?'':v).trim();});
  };
  var trim=function(list){var a=take(list);while(a.length&&!a[a.length-1])a.pop();return a;};
  var dim=function(v){var t=String(v==null?'':v).trim();return t&&fabParseDimStrict(t).ok?t:'';};
  var out={},v=trim(raw.vertical),h=trim(raw.horizontal);
  if(v.length)out.vertical=v;
  if(h.length)out.horizontal=h;
  ['edgeInsetX','edgeInsetY','endClearance'].forEach(function(k){
    var t=dim(raw[k]);if(t)out[k]=t;
  });
  if(raw.edgeMode==='axis')out.edgeMode='axis';
  /* Prairie (владелец, 03.12.2026) — рамка 2 × 2 на fromEdge от края стекла до
     середины бара: места осей считаются по размеру, а не хранятся. */
  var edge=dim(raw.fromEdge);if(edge&&fabParseDimStrict(edge).v>0){out.fromEdge=edge;out.verticalBars=out.horizontalBars=2;delete out.vertical;delete out.horizontal;}
  return out;
}
function shapeNormalizeAllowanceEdges(raw){
  var out={};
  if(raw&&typeof raw==='object')Object.keys(raw).forEach(function(id){
    var t=String(raw[id]==null?'':raw[id]).trim();
    if(t)out[String(id)]=t;
  });
  return out;
}
function shapeNormalizeBorderEdges(raw){
  var out={};
  if(raw&&typeof raw==='object')Object.keys(raw).forEach(function(id){
    var t=String(raw[id]==null?'':raw[id]).trim();
    if(t)out[String(id)]=t;
  });
  return out;
}
function shapeBorderOverrides(def){
  var raw=(def&&def.safetyBorderEdges)||{},out={};
  Object.keys(raw).forEach(function(id){
    var p=fabParseDimStrict(raw[id]==null?'':raw[id]);
    if(p.ok&&p.v>=0)out[id]=shapeBorderStep(p.v);
  });
  return out;
}
function shapeSafetyBorderPlan(def,pts,ids,edgeTypes){
  var th=shapeThicknessMm(def),auto=shapeSafetyBorderAuto(th);
  var parsed=fabParseDimStrict(def&&def.safetyBorder==null?'':def&&def.safetyBorder),baseOver=parsed.ok&&parsed.v>=0;
  var base=shapeBorderStep(baseOver?parsed.v:auto),over=shapeBorderOverrides(def);
  pts=pts||[];ids=ids||[];edgeTypes=edgeTypes||{};
  /* Строка на КРОМКУ, а не на сегмент: у круга контур тесселирован сотнями
     отрезков, но кромка одна («ARC»), и в списке она должна быть одной
     строкой. Сегментные значения нужны отдельно — по ним считается габарит. */
  var n=pts.length,byId={},order=[],segValues=new Array(n),i,id,angled,value,state,max=0,anyAngled=false;
  for(i=0;i<n;i++){
    id=String(ids[i]!=null?ids[i]:i);
    angled=shapeEdgeNeedsBorder({type:edgeTypes[id]},pts[i],pts[(i+1)%n]);
    if(!byId[id]){byId[id]={id:id,angled:false,segments:0};order.push(id);}
    byId[id].angled=byId[id].angled||angled;
    byId[id].segments++;
  }
  var list=order.map(function(key){
    var e=byId[key];
    if(e.angled)anyAngled=true;
    if(Object.prototype.hasOwnProperty.call(over,key)){e.value=over[key];e.state='OVERRIDE';}
    else if(e.angled){e.value=base;e.state='AUTO';}
    else {e.value=0;e.state='OFF';}
    if(e.value>max)max=e.value;
    return e;
  });
  /* autoLine — прямая кромка с бордером от программы, не введённым руками. */
  var autoLine=new Array(n);
  for(i=0;i<n;i++){id=String(ids[i]!=null?ids[i]:i);segValues[i]=byId[id].value;autoLine[i]=byId[id].state==='AUTO'&&(!edgeTypes[id]||edgeTypes[id]==='line');}
  return {edges:list,segValues:segValues,autoLine:autoLine,base:base,autoValue:shapeBorderStep(auto),
    baseState:baseOver?'OVERRIDE':'AUTO',
    state:list.some(function(e){return e.state==='OVERRIDE';})||baseOver?'OVERRIDE':'AUTO',
    value:max,applies:max>0,
    edgeIds:list.filter(function(e){return e.value>0;}).map(function(e){return e.id;}),
    manualRequired:!baseOver&&auto===0&&anyAngled&&max===0};
}
/* Оплачиваемый габарит: прямоугольник контура реза плюс бордер с тех сторон,
   где он реально стоит. У стороны берётся наибольший бордер её кромок.
   Округление 1/16". */
function shapeBorderFootprint(points,plan){
  var b=fabEdgeBounds(points),w=b.maxX-b.minX,h=b.maxY-b.minY;
  if(!plan||!plan.applies)return {width:shapeBorderStep(w),height:shapeBorderStep(h),sides:[]};
  var cx=(b.minX+b.maxX)/2,cy=(b.minY+b.maxY)/2,n=points.length,sides={left:0,right:0,top:0,bottom:0},asks=[],tips={},i,v,key;
  var turn=points.reduce(function(s,p,j){var q=points[(j+1)%n];return s+p[0]*q[1]-q[0]*p[1];},0)>0?1:-1;
  for(i=0;i<n;i++){
    v=(plan.segValues||[])[i]||0;if(!(v>0))continue;
    var a=points[i],c=points[(i+1)%n],mx=(a[0]+c[0])/2,my=(a[1]+c[1])/2;
    /* Кромка ровно 45° — боковая: у симметричной детали верх и низ не решает шум (04.12.2026). */
    if(Math.abs(c[1]-a[1])>=Math.abs(c[0]-a[0])-SHAPE_BORDER_FLAT)key=mx>=cx?'right':'left';
    else key=my>=cy?'top':'bottom';
    if(v>sides[key])sides[key]=v;
    var ex=c[0]-a[0],ey=c[1]-a[1],flat=key==='top'||key==='bottom';
    asks.push({side:key,v:v,other:flat?(turn*ey>0?'right':'left'):(turn*ex<0?'top':'bottom'),
      auto:!!(plan.autoLine&&plan.autoLine[i])&&shapeEdgeNeedsBorder(null,a,c),rise:Math.abs(flat?ey:ex)});
    /* Конец скошенной кромки на стороне габарита отодвигает и эту сторону,
       если кромка уходит за неё: у треугольника вершина — это верх, хотя обе
       боковые кромки по направлению «левая» и «правая» (владелец, 25.11.2026:
       «где сверху бордер?»). Прямую кромку это не касается — её конец лежит
       вдоль стороны, а не выходит за неё. Если у конца соседняя кромка прямая
       и лежит на этой же стороне (скос 40 × 60: конец скоса на правой
       стороне), прямой рез по стороне уже отсекает выход — бордера нет. */
    if(!shapeEdgeNeedsBorder(null,a,c))continue;
    [[a,a[0]-c[0],a[1]-c[1],points[(i-1+n)%n]],[c,c[0]-a[0],c[1]-a[1],points[(i+2)%n]]].forEach(function(e){
      var p=e[0],dx=e[1],dy=e[2],q=e[3],on=function(k,val){return Math.abs(p[k]-val)<SHAPE_BORDER_FLAT;},
          along=function(k,val){return Math.abs(q[k]-val)<SHAPE_BORDER_FLAT;},
          hit=function(side){tips[side]=true;if(v>sides[side])sides[side]=v;};
      if(on(0,b.minX)&&dx<0&&!along(0,b.minX))hit('left');
      if(on(0,b.maxX)&&dx>0&&!along(0,b.maxX))hit('right');
      if(on(1,b.minY)&&dy<0&&!along(1,b.minY))hit('bottom');
      if(on(1,b.maxY)&&dy>0&&!along(1,b.maxY))hit('top');
    });
  }
  /* Прямая сторона во всю длину габарита — уже внешняя линия реза: скошенная
     кромка, пришедшая в её угол, второй полосы за ней не добавляет. Но число,
     введённое на САМУ эту сторону, остаётся (владелец, 25.11.2026: «я
     самостоятельно ввожу» — 20 на основание треугольника пропадало). */
  /* Прямая — с тем же допуском, что и косая: сторона с уходом 0.00005″ не была ни той, ни другой и получала бордер. */
  var eps=SHAPE_BORDER_FLAT,straight={left:null,right:null,top:null,bottom:null},own=function(side,k){var t=(plan.segValues||[])[k]||0;straight[side]=Math.max(straight[side]||0,t);};
  for(i=0;i<n;i++){
    var from=points[i],to=points[(i+1)%n];
    if(Math.abs(from[0]-to[0])<eps&&Math.min(from[1],to[1])<=b.minY+eps&&Math.max(from[1],to[1])>=b.maxY-eps){
      if(Math.abs(from[0]-b.minX)<eps)own('left',i);
      if(Math.abs(from[0]-b.maxX)<eps)own('right',i);
    }
    if(Math.abs(from[1]-to[1])<eps&&Math.min(from[0],to[0])<=b.minX+eps&&Math.max(from[0],to[0])>=b.maxX-eps){
      if(Math.abs(from[1]-b.minY)<eps)own('bottom',i);
      if(Math.abs(from[1]-b.maxY)<eps)own('top',i);
    }
  }
  Object.keys(straight).forEach(function(side){if(straight[side]!=null)sides[side]=straight[side];});
  /* Фигура ЛЕЖИТ на стороне прямой кромкой — там 0 (владелец, 18.12.2026: «если я положил фигуру вниз, значит у неё там 0, зачем
     бордер внизу?»), если каждому косому краю, который просил бордер сюда, его даёт другая сторона того же угла. Остаётся: у дуги,
     у введённого руками, у вершины на этой стороне и у края, который поднимается меньше бордера, — такую полоску не отломить.
     Первой убирается сторона, которая экономит больше листа. */
  var at={left:[0,b.minX],right:[0,b.maxX],bottom:[1,b.minY],top:[1,b.maxY]},saves=function(side){return Math.round((at[side][0]?w:h)*256);};
  ['bottom','top','left','right'].filter(function(side){
    var k=at[side][0],val=at[side][1];
    return sides[side]>0&&!tips[side]&&points.some(function(p,j){var q=points[(j+1)%n];return Math.abs(p[k]-val)<eps&&Math.abs(q[k]-val)<eps&&Math.abs(p[1-k]-q[1-k])>eps;});
  }).sort(function(x,y){return saves(y)-saves(x);}).forEach(function(side){
    if(asks.every(function(e){return e.side!==side||e.auto&&sides[e.other]>=e.v&&e.rise>=e.v-eps;}))sides[side]=0;
  });
  /* pad — отступ по каждой стороне габарита. Бордер меряется по прямой, под
     90°, а не параллельно скосу: стол режет прямыми и зазор до соседней
     детали тоже прямой. Скошенная кромка отодвигает границу от САМОЙ ДАЛЬНЕЙ
     своей точки, поэтому величина ложится на сторону габарита. */
  return {width:shapeBorderStep(w+sides.left+sides.right),
    height:shapeBorderStep(h+sides.top+sides.bottom),
    pad:sides,
    sides:Object.keys(sides).filter(function(k){return sides[k]>0;}).sort()};
}
/* Название операции из кода вида: 'hinge' → 'Hinge', 'bottom_pivot' → 'Bottom
   Pivot'. Словаря видов здесь намеренно нет: справочник фурнитуры живёт в базе,
   а этот модуль — чистая геометрия и в базу не ходит. Имя конкретной модели
   («Vienna 180») приезжает снимком в самой метке. */
function shapeMiOperationName(type){
  return String(type==null?'':type).split(/[-_\s]+/).filter(Boolean)
    .map(function(w){return w.charAt(0).toUpperCase()+w.slice(1);}).join(' ')||'Hardware';
}
function shapeDerivedRequirements(def,geo,fg){
  var req=[],groups={};
  (geo.edges||[]).forEach(function(e){shapeEdgeOps(def,e.id).forEach(function(op){var key=op.type+'|'+(op.angle||'')+'|'+(op.width||'');if(!groups[key])groups[key]={operation:op.type,edgeIds:[],params:{}};if(groups[key].edgeIds.indexOf(e.id)<0)groups[key].edgeIds.push(e.id);if(op.angle)groups[key].params.angle=op.angle;if(op.width)groups[key].params.width=op.width;});});
  Object.keys(groups).forEach(function(k){var g=groups[k],station=g.operation==='Rough Arris'?'ARRISING':g.operation==='Flat Polish'?'POLISHING':g.operation==='Mitering'?'MITERING':g.operation==='Beveling'?'BEVELING':'CNC';req.push({id:'EDGE:'+k,source:'EDGE',operation:g.operation,stationClass:station,edgeIds:g.edgeIds,params:g.params});});
  (fg.holes||[]).forEach(function(h){var drill=shapeHoleIsHandDrilled(h.diameter);req.push({id:'FEATURE:'+h.id,source:'FEATURE',operation:drill?'Drill Hole':'Machine Hole',stationClass:shapeHoleStationClass(h.diameter),featureId:h.id,params:{diameter:h.diameter}});});
  (fg.cutouts||[]).forEach(function(c){req.push({id:'FEATURE:'+c.id,source:'FEATURE',operation:'Machine Cutout',stationClass:'CNC',featureId:c.id,params:{width:c.width,height:c.height}});});
  (fg.hardware||[]).forEach(function(h){req.push({id:'FEATURE:'+h.id,source:'FEATURE',operation:'Hardware Preparation',stationClass:'CNC',featureId:h.id,params:{template:h.name}});});
  /* Зеркальные позиции идут на тот же участок, что и пескоструй: это работа по
     поверхности, отдельной станции у цеха под них нет. Подпись берём общую,
     иначе подложка зеркала называлась бы в требованиях пескоструем. */
  (fg.sandblasts||[]).forEach(function(s){req.push({id:'SURFACE:'+s.id,source:'MANUFACTURING',operation:shapeSurfaceMarkLabel(s.source,geo.edges),stationClass:'SAND',featureId:s.id,params:{coverage:s.coverage,side:s.side}});});
  if((fg.radii||[]).some(function(r){return r.radius>0;}))req.push({id:'CONTOUR:RADIUS',source:'CONTOUR',operation:'Radius / Fillet Machining',stationClass:'CNC',featureIds:fg.radii.map(function(r){return r.id;})});
  /* Нотч в контур реза не входит — его выпиливают после кромки, от обработанного
     края. Но работа существует и станцию требует: рукой или на станке. Без этой
     строки требования показывали одну полировку, и цех не видел выреза вовсе. */
  ssNotchList(def).forEach(function(n){
    req.push({id:'NOTCH:'+n.corner,source:'CONTOUR',operation:ssNotchLabel(n.method),
      stationClass:n.method==='cnc'?'CNC':'SERVICE',params:{corner:n.corner,mode:n.mode,pieces:n.pieces}});
  });
  /* Manufacturing items belong to the production drawing, not cutting geometry.
     They still create production requirements so the shop does not lose the
     requested manipulation. A generic Hole is the only drilled station here;
     every hardware mark stays a SERVICE requirement, because its seat is made
     by hand from a named template. The mark therefore carries what and where,
     never a machined shape. */
  (def.manufacturingItems||[]).forEach(function(item){
    if(item.ask)return;
    if(item.type==='hole'){
      var d=fabParseDimStrict(item.diameter),dia=d.ok?d.v:0;
      req.push({id:'MANUFACTURING:'+item.id,source:'MANUFACTURING',operation:shapeHoleOperation(item,dia),stationClass:shapeHoleStationClass(dia),manufacturingItemId:item.id,params:shapeHoleRequirementParams(item,dia)});
    }else{
      /* Любая фурнитура на кромке, включая виды, добавленные владельцем.
         Станция SERVICE, а не CNC: посадочное место делает человек по
         своему шаблону, и станка, который его режет, у цеха нет. */
      req.push({id:'MANUFACTURING:'+item.id,source:'MANUFACTURING',operation:shapeMiOperationName(item.type),stationClass:'SERVICE',manufacturingItemId:item.id,params:Object.assign({edge:item.edge,distance:item.distance,model:item.model||''},item.cutoutId?{cutoutId:item.cutoutId}:{},item.onEdge?{onEdge:item.onEdge}:{})});
    }
  });
  return req;
}
