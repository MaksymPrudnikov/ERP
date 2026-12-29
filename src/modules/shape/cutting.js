/* =====================================================================
   shape/cutting · schema-v2
   Детерминированная Cutting Geometry. Невалидный offset блокируется.
   Generic DXF — нейтральный обменный файл, не постпроцессор конкретного CNC.
   IN : готовый контур и кромки фигуры (shape/features), core/poly
   OUT: shapeCuttingGeometry, shapeInsetVariable / shapeOffsetVariable,
        shapeMachinePayload, shapeFinishedDxf / shapeGenericDxf, shapeCheckDxf
   ===================================================================== */

/* Рез только растёт, поэтому здесь отрицательные значения гасятся. Внутрь
   контур уводит shapeInsetVariable — она нужна ступенчатому пакету, где второе
   стекло меньше первого на заданный отступ. */
function shapeOffsetVariable(points,distances){return shapeOffsetSigned(points,(distances||[]).map(function(d){return Math.max(0,+d||0);}),true);}
/* Отступ внутрь: каждая точка не ближе своего отступа к кромке и внутри детали. Пока углы простые, хватает
   пересечения соседних линий. У острого стыка с дугой её короткие отрезки уходят под соседа (проверка 192 фигур,
   04.12.2026), а у стыка кромок с разным отступом угол лайта подходит к чужой кромке ближе её отступа (аудит Codex
   04.12.2026: вогнутый угол, отступы 0 и 3″ — точка в 0.0007″ от кромки). Поэтому ответ пересечением принимается,
   только если отступ выдержан по всему отрезку (shapeInsetKeeps), иначе контур собирается из годных кусков, а не
   собрался — отказ словами. from[k] — какой кромке исходного контура принадлежит кромка k. */
const SHAPE_INSET_NOT_KEPT='the inset cannot be kept along every edge.';
function shapeInsetVariable(points,distances){
  var D=(distances||[]).map(function(d){return Math.max(0,+d||0);}),r=shapeOffsetSigned(points,D.map(function(d){return -d;}));
  if(r.valid&&(!D.some(function(d){return d>0;})||shapeInsetKeeps(r.points,points,D))){
    r.from=r.points.map(function(_,k){return k;});return r;
  }
  if(!(points&&points.length>=3&&points.every(function(p,i){var q=points[(i+1)%points.length];return Math.hypot(p[0]-q[0],p[1]-q[1])>=1e-9;})))
    return r.valid?{valid:false,error:SHAPE_INSET_NOT_KEPT}:r;
  return shapeInsetTrim(points,D);
}
function shapeInsetFits(q,P,D){
  var edge=false;
  for(var k=0;k<P.length;k++){var d=fabPointSegDistance(q,P[k],P[(k+1)%P.length]);if(d<D[k]-1e-6)return false;if(d<1e-6)edge=true;}
  return edge||fabPointInPoly(q,P);
}
/* Отступ выдержан по всему контуру Q: вершины и середины внутри детали, ни один отрезок Q не пересекает кромку и не
   подходит к кромке k ближе D[k]. Расстояние между двумя непересекающимися отрезками — наименьшее из четырёх
   расстояний от конца одного до другого, поэтому проверка точная, а не по точкам. */
function shapeInsetKeeps(Q,P,D){
  var n=P.length,m=Q.length,box=P.map(function(a,k){var b=P[(k+1)%n],d=D[k];return [Math.min(a[0],b[0])-d,Math.max(a[0],b[0])+d,Math.min(a[1],b[1])-d,Math.max(a[1],b[1])+d];});
  for(var i=0;i<m;i++){
    var a=Q[i],b=Q[(i+1)%m];
    if(!shapeInsetFits(a,P,D)||!shapeInsetFits([(a[0]+b[0])/2,(a[1]+b[1])/2],P,D))return false;
    var x0=Math.min(a[0],b[0]),x1=Math.max(a[0],b[0]),y0=Math.min(a[1],b[1]),y1=Math.max(a[1],b[1]);
    for(var k=0;k<n;k++){
      var w=box[k];if(x1<w[0]||x0>w[1]||y1<w[2]||y0>w[3])continue;
      var c=P[k],d=P[(k+1)%n];
      if(fabSegCross(a,b,c,d))return false;
      if(Math.min(fabPointSegDistance(a,c,d),fabPointSegDistance(b,c,d),fabPointSegDistance(c,a,b),fabPointSegDistance(d,a,b))<D[k]-1e-6)return false;
    }
  }
  return true;
}
/* Сборка из кусков. Граница годного места — сдвинутые кромки и дуги радиуса отступа вокруг концов кромок: у
   вершины со своим отступом у каждой из двух кромок точка у угла ближе всего к самой вершине. Все кандидаты идут
   одной ломаной, режутся в местах пересечения (и касания концом), куски не на своём отступе отсеиваются по
   середине, из оставшихся собирается контур. Дуга — описанными хордами: каждая точка не ближе радиуса. */
function shapeInsetTrim(P,D){
  var n=P.length,orient=fabSignedArea(P)<0?-1:1,L=P.map(function(a,i){
    var b=P[(i+1)%n],l=Math.hypot(b[0]-a[0],b[1]-a[1]),u=[(b[0]-a[0])/l,(b[1]-a[1])/l],x=-u[1]*orient*D[i],y=u[0]*orient*D[i];
    return {u:u,l:l,a:[a[0]+x,a[1]+y],b:[b[0]+x,b[1]+y]};
  });
  var raw=[],put=function(p,src){raw.push({p:p,src:src});};
  /* Дуга радиуса r вокруг c от угла a0 на sweep (по ходу обхода — внутрь угла), без начальной точки. */
  var arc=function(c,r,a0,sweep,src){
    if(!(r>1e-9)||!(sweep>1e-9))return false;
    var k=shapeDxfArcSteps(r,sweep),st=sweep/k,big=r/Math.cos(st/2),at=function(t,rr){var g=a0-orient*t;put([c[0]+rr*Math.cos(g),c[1]+rr*Math.sin(g)],src);};
    for(var s=0;s<k;s++)at(st*(s+.5),big);
    at(sweep,r);return true;
  };
  L.forEach(function(cur,i){
    var j=(i-1+n)%n,prev=L[j],turn=(prev.u[0]*cur.u[1]-prev.u[1]*cur.u[0])*orient,dot=prev.u[0]*cur.u[0]+prev.u[1]*cur.u[1];
    var hit=Math.abs(turn)<1e-9?null:fabLineIntersection(prev.a,prev.b,cur.a,cur.b),same=Math.abs(D[j]-D[i])<1e-9,one=false;
    if(hit){
      var along=function(s){return (hit[0]-s.a[0])*s.u[0]+(hit[1]-s.a[1])*s.u[1];},tp=along(prev),tc=along(cur);
      /* Выпуклый угол: линии встретились на обеих кромках. Вогнутый: только при одинаковом отступе — при разном
         вершина чужой кромки ближе её отступа. */
      one=turn>0?tp>=0&&tp<=prev.l&&tc>=0&&tc<=cur.l:same&&Math.hypot(hit[0]-P[i][0],hit[1]-P[i][1])<=Math.max(.25,D[i]*10);
    }else one=same;
    if(one){put(hit||cur.a,i);return;}
    /* Иначе вокруг вершины — граница отступа каждой из двух кромок у её конца: полуокружность радиуса отступа вокруг
       вершины (прежняя кромка — от своей нормали внутрь до нормали наружу, новая — наоборот). У вогнутого угла стекло
       обходит конец кромки, и граница идёт дальше линией отступа по другую сторону кромки — до её середины, вторую
       половину даёт другой конец. Углы — от направления прежней кромки, по ходу обхода. */
    var th=Math.atan2(turn,dot),ap=Math.atan2(prev.u[1],prev.u[0]),c=P[i],R=Math.PI/2;
    var dir=function(t,r){var g=ap+orient*t;return [c[0]+r*Math.cos(g),c[1]+r*Math.sin(g)];};
    put(prev.b,j);
    if(arc(c,D[j],ap+orient*R,Math.PI,j)){
      if(th<0){var q=dir(-R,D[j]);put([q[0]-prev.l/2*prev.u[0],q[1]-prev.l/2*prev.u[1]],j);}
      put(c,i);
    }
    if(D[i]>1e-9){
      var w=dir(3*R+th,D[i]);
      if(th<0)put([w[0]+cur.l/2*cur.u[0],w[1]+cur.l/2*cur.u[1]],i);
      put(w,i);arc(c,D[i],ap+orient*(3*R+th),Math.PI,i);
    }
    put(cur.a,i);
  });
  var m=raw.length,cuts=raw.map(function(){return [];}),nodes=raw.map(function(r){return r.p;}),i,j,E=1e-9;
  var box=raw.map(function(r,k){var a=r.p,b=raw[(k+1)%m].p;return [Math.min(a[0],b[0])-E,Math.max(a[0],b[0])+E,Math.min(a[1],b[1])-E,Math.max(a[1],b[1])+E];});
  for(i=0;i<m;i++)for(j=i+2;j<m;j++){
    if(!i&&j===m-1)continue;
    var u=box[i],w=box[j];if(u[1]<w[0]||w[1]<u[0]||u[3]<w[2]||w[3]<u[2])continue;
    var a=raw[i].p,b=raw[(i+1)%m].p,c=raw[j].p,d=raw[(j+1)%m].p,r=[b[0]-a[0],b[1]-a[1]],s=[d[0]-c[0],d[1]-c[1]],x=r[0]*s[1]-r[1]*s[0];
    if(Math.abs(x)<1e-14)continue;
    var t=((c[0]-a[0])*s[1]-(c[1]-a[1])*s[0])/x,v=((c[0]-a[0])*r[1]-(c[1]-a[1])*r[0])/x,inT=t>E&&t<1-E,inV=v>E&&v<1-E;
    if(t<-E||t>1+E||v<-E||v>1+E)continue;
    /* Касание концом: отрезок режется в той же точке, чтобы куски сошлись. */
    if(inT&&inV){nodes.push([a[0]+r[0]*t,a[1]+r[1]*t]);cuts[i].push([t,nodes.length-1]);cuts[j].push([v,nodes.length-1]);}
    else if(inT)cuts[i].push([t,v<.5?j:(j+1)%m]);
    else if(inV)cuts[j].push([v,t<.5?i:(i+1)%m]);
  }
  /* Одна точка — один узел: концы двух половин линии отступа и соседние точки сходятся. */
  var at={},same=nodes.map(function(q,k){var key=Math.round(q[0]*1e8)+','+Math.round(q[1]*1e8);return key in at?at[key]:(at[key]=k);});
  var pieces=[];
  for(i=0;i<m;i++){
    var row=[[0,i]].concat(cuts[i].sort(function(p,q){return p[0]-q[0];}),[[1,(i+1)%m]]);
    for(j=0;j+1<row.length;j++){
      var p=nodes[row[j][1]],q=nodes[row[j+1][1]],len=Math.hypot(p[0]-q[0],p[1]-q[1]);
      /* Нулевой кусок — переход, а не кромка. */
      var ea=same[row[j][1]],eb=same[row[j+1][1]];if(ea===eb)continue;
      pieces.push({a:ea,b:eb,src:raw[i].src,nil:len<1e-7,ok:len<1e-7||shapeInsetFits([(p[0]+q[0])/2,(p[1]+q[1])/2],P,D)});
    }
  }
  var out={};pieces.forEach(function(e){if(e.ok)(out[e.a]=out[e.a]||[]).push(e);});
  /* Развилка (касание кругов, кромки в одной точке): годное место слева, поэтому дальше — самый левый поворот. */
  var step=function(e,din){
    var c=(out[e.b]||[]).filter(function(f){return !f.used;}),best=null,bv=-9;
    c.forEach(function(f){if(f.nil)return;var a=nodes[f.a],b=nodes[f.b],d=[b[0]-a[0],b[1]-a[1]],v=Math.atan2((din[0]*d[1]-din[1]*d[0])*orient,din[0]*d[0]+din[1]*d[1]);if(v>bv){bv=v;best=f;}});
    return best||c[0];
  };
  var loops=[];
  pieces.forEach(function(start){
    if(!start.ok||start.nil||start.used)return;
    var path=[],e=start,din=[0,0];
    while(e&&!e.used&&path.length<=pieces.length){
      e.used=true;path.push(e);if(e.b===start.a)break;
      if(!e.nil){var a=nodes[e.a],b=nodes[e.b];din=[b[0]-a[0],b[1]-a[1]];}
      e=step(e,din);
    }
    /* Не замкнулся — куски свободны для другого обхода. */
    if(!e||e.b!==start.a){path.forEach(function(f){if(f!==start)f.used=false;});return;}
    var edges=path.filter(function(f){return !f.nil;}),pts=edges.map(function(f){return nodes[f.a];});
    if(pts.length>=3&&fabSignedArea(pts)*orient>1e-6&&!fabPolySelfIntersects(pts))loops.push({points:pts,from:edges.map(function(f){return f.src;})});
  });
  if(!loops.length)return {valid:false,error:'the inset is larger than the glass.'};
  if(loops.length>1)return {valid:false,error:'the inset splits the glass.'};
  if(!shapeInsetKeeps(loops[0].points,P,D))return {valid:false,error:SHAPE_INSET_NOT_KEPT};
  return {valid:true,points:loops[0].points,from:loops[0].from};
}
/* Петли отступа наружу. Дуга DXF разложена на сотни коротких отрезков; на
   вогнутом стыке «ус» продлевает соседей дальше их длины, и отрезок
   выворачивается назад — контур реза делает петлю. Так же выворачивается
   вогнутое скругление меньше припуска и щель уже двух припусков. У
   настоящего контура реза каждая точка не ближе своего припуска к готовому
   контуру; у петли такие точки есть — её срезаем по точке пересечения. Так
   выглядит настоящий отступ: вогнутый угол остаётся углом, узкая щель
   закрывается. Если меньшая часть — настоящий контур (точки на месте),
   это перекрытие, и ошибка остаётся. Микроскопическая петля (площадь меньше
   1e-6 кв. дюйма) срезается всегда. Отрезки после срезки — части прежних,
   поэтому поиск продолжается с той же точки. Прогон 1000 случайных фигур
   DXF, 16.10.2026. */
function shapeOffsetUnloop(P,src,dist){
  var m=src.length,tooClose=function(q){for(var k=0;k<m;k++)if(fabPointSegDistance(q,src[k],src[(k+1)%m])<(+dist[k]||0)-1e-7)return true;return false;};
  P=P.slice();
  var i=0,guard=0;
  while(i<P.length&&guard++<P.length*4){
    var n=P.length,cut=false;
    for(var j=i+2;j<n;j++){
      if(i===0&&j===n-1)continue;
      if(!fabSegCross(P[i],P[(i+1)%n],P[j],P[(j+1)%n]))continue;
      var x=fabLineIntersection(P[i],P[(i+1)%n],P[j],P[(j+1)%n]);if(!x)continue;
      var inner=P.slice(i+1,j+1),outer=P.slice(j+1).concat(P.slice(0,i+1)),small=inner.length<=outer.length?inner:outer;
      if(!(Math.abs(fabSignedArea([x].concat(small)))<1e-6||small.some(tooClose)))return null;
      P=small===inner?P.slice(0,i+1).concat([x]).concat(P.slice(j+1)):[x].concat(inner);
      if(small!==inner)i=0;
      cut=true;break;
    }
    if(!cut)i++;
  }
  return P.length>=3&&!fabPolySelfIntersects(P)?P:null;
}
/* Острый угол режут как в Perfect Cut (владелец и оптимизатор, 22.12.2026: «оставлять так, как у Perfect Cut»): припуск со всех сторон,
   стороны — до пересечения, кончик не срезан: 96 × 12 с припуском 1/8″ — рез 98,133 × 12,267. Докуда — 40 припусков, это угол 3°;
   острее — ошибка чертежа. Было 10 припусков: угол меньше 11,5° ERP не принимала. */
var SHAPE_SHARP_REACH=40;
function shapeOffsetSigned(points,distances,unloop){
  if(!points||points.length<3)return {valid:false,error:'Offset requires a closed contour.'};
  var n=points.length,orient=fabSignedArea(points),lines=[],i;
  for(i=0;i<n;i++){
    var a=points[i],b=points[(i+1)%n],dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy);if(L<1e-9)return {valid:false,error:'Offset source contains a degenerate edge.'};
    var d=+distances[i]||0,nx=orient<0?-dy/L:dy/L,ny=orient<0?dx/L:-dx/L;
    lines.push({a:[a[0]+nx*d,a[1]+ny*d],b:[b[0]+nx*d,b[1]+ny*d],d:d,sourceId:i});
  }
  var out=[];
  for(i=0;i<n;i++){
    var prev=lines[(i-1+n)%n],cur=lines[i],hit=fabLineIntersection(prev.a,prev.b,cur.a,cur.b),v=points[i],
      sharp=prev.d>=0&&cur.d>=0&&shapeSharpVertex(points,i,orient),lim=Math.max(.25,Math.max(Math.abs(prev.d),Math.abs(cur.d))*(sharp?SHAPE_SHARP_REACH:10));
    if(!hit)hit=[(prev.b[0]+cur.a[0])/2,(prev.b[1]+cur.a[1])/2];
    if(Math.hypot(hit[0]-v[0],hit[1]-v[1])>lim)return {valid:false,error:sharp?'Corner '+(i+1)+' is too sharp to cut.':'Cutting offset creates an excessive miter at contour vertex '+(i+1)+'.'};
    out.push(hit);
  }
  if(fabPolySelfIntersects(out)){
    var clean=unloop?shapeOffsetUnloop(out,points,distances):null;
    if(!clean)return {valid:false,error:'Cutting offset self-intersects. Change the contour or edge allowances.'};
    out=clean;
  }
  if(Math.abs(fabSignedArea(out))<1e-6)return {valid:false,error:'Cutting offset encloses no area.'};
  return {valid:true,points:out};
}
/* Острый угол стекла: выпуклый и меньше 90°. У почти прямого угла с разным припуском стороны тоже сходятся далеко — там предел прежний. */
function shapeSharpVertex(P,i,orient){
  var n=P.length,a=P[(i-1+n)%n],b=P[i],c=P[(i+1)%n];
  return !shapeConcaveVertex(P,i,orient)&&(b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1])<0;
}
function shapeConcaveVertex(P,i,orient){
  var n=P.length,a=P[(i-1+n)%n],b=P[i],c=P[(i+1)%n];
  return ((b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]))*orient<-1e-7;
}
/* Контур реза — одно правило для всех фигур: Smart, Custom, 2D sketch, DXF, пресеты (владелец 14.12.2026: «почему у нас для
   фигур разные правила реза, если резать будем на одном столе»). Стол режет снаружи, внутрь стекла не заходит (10.12.2026:
   «внешне можно, а вовнутрь нельзя»); вырезы делают после кромки:
   1. вырез в углу, между двумя разными сторонами, — по выбору у фигуры (def.notchCut, владелец 18.12.2026: «пусть стоит
      ректангл базово, а поинт-поинт — для DXF и 2D скетчей»): пусто — стороны идут до своего угла (shapeCornerNotches);
      'chord' — прямой от вершины до вершины, так у новых фигур из DXF и 2D sketch;
   2. выемка на одной стороне — сторона идёт прямо через неё;
   3. остальное вогнутое — прямой от выступа к выступу.
   Припуск стенок выреза в наружный контур не поднимается: их шлифуют от готового края, внутри выреза. Чертёж и Finished
   DXF — фигура как есть. До 14.12 Smart и пресеты заливались своим способом (shapeFillNotches).
   types — номер кромки → 'line', 'arc' и другие; без него дуга — три и больше отрезков с одним номером. Номера нет в
   types — то же правило по числу отрезков, а не прямая: иначе новый источник фигур, у которого номера точек и кромок
   разошлись, молча резал бы дугу с припуском прямой (аудит 15.12.2026).
   Ответ: points, dist, ids; corner — у фигуры есть вырез в углу, выбор на неё действует. */
function shapePrepareCuttingContour(points,dist,ids,types,notch){
  var P=(points||[]).map(function(p){return p.slice();}),D=(dist||[]).slice(),I=(ids||[]).slice(),c={points:P,dist:D,ids:I,reduced:false,removed:0,corner:false},n=P.length;if(n<4)return c;
  var orient=fabSignedArea(P)>=0?1:-1,concave=false,i;
  for(i=0;i<n;i++)if(shapeConcaveVertex(P,i,orient)){concave=true;break;}
  if(!concave)return c;
  /* Внешняя оболочка в порядке обхода фигуры. Точка уходит, если она внутри или лежит на отрезке между соседними: мерить
     только до прямой нельзя — шум координат на вертикальной стороне с тремя точками срезал угол стекла (14.12.2026). */
  var idx=P.map(function(_,k){return k;}).sort(function(a,b){return P[a][0]-P[b][0]||P[a][1]-P[b][1];});
  var spare=function(o,a,b){
    var dx=P[b][0]-P[o][0],dy=P[b][1]-P[o][1],ax=P[a][0]-P[o][0],ay=P[a][1]-P[o][1],cross=ax*dy-ay*dx,along=ax*dx+ay*dy,L2=dx*dx+dy*dy;
    return cross<=0||cross<=1e-6*Math.sqrt(L2)&&along>=0&&along<=L2;
  };
  var chain=function(list){
    var out=[];
    list.forEach(function(k){while(out.length>=2&&spare(out[out.length-2],out[out.length-1],k))out.pop();out.push(k);});
    return out;
  };
  var lo=chain(idx),up=chain(idx.slice().reverse());
  var on={};lo.slice(0,-1).concat(up.slice(0,-1)).forEach(function(k){on[k]=1;});
  var keep=[];for(i=0;i<n;i++)if(on[i])keep.push(i);
  if(keep.length<3)return c;
  var out={points:[],dist:[],ids:[],reduced:true,removed:n-keep.length};
  /* Номер и припуск — у кромок, которые лежат на этой линии. Линия от выступа к выступу своей кромки не имеет: номер первой
     снятой и наибольший припуск снятых — выемку доводят от края с запасом. */
  var side=function(a,b){
    var dx=P[b][0]-P[a][0],dy=P[b][1]-P[a][1],id=I[a],on=null,all=0,j=a,e;
    do{
      e=(j+1)%n;all=Math.max(all,+D[j]||0);
      var along=(P[e][0]-P[j][0])*dx+(P[e][1]-P[j][1])*dy>0;
      if(along&&shapeOnLine(P[a],P[b],P[j])&&shapeOnLine(P[a],P[b],P[e])){if(on==null)id=I[j];on=Math.max(on||0,+D[j]||0);}
      j=e;
    }while(j!==b);
    return {id:id,dist:on==null?all:on};
  };
  /* Вырез в углу: вместо точек от конца одной стороны до начала другой — их общий угол, дальше — сторона за ним. */
  var corner=shapeCornerNotches(P,I,keep,orient,types);out.corner=Object.keys(corner).length>0;
  if(notch==='chord')corner={};
  keep.forEach(function(a,k){
    if(corner[k]==='skip')return;
    var s=side(a,keep[(k+1)%keep.length]);
    out.points.push(corner[k]||P[a].slice());out.dist.push(s.dist);out.ids.push(s.id);
  });
  return out;
}
/* Точка на прямой a–b — с допуском контура. */
function shapeOnLine(a,b,q){
  var dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy)||1;
  return Math.abs((q[0]-a[0])*dy-(q[1]-a[1])*dx)/L<=1/256;
}
/* Вырезы в углах: две соседние прямые стороны оболочки, между которыми вынуто стекло, продолжаются до встречи. Скат, который
   поднимается к вырезу, выводит угол выше стекла — так и режут скошенное стекло до выреза; угол острее 60° за стеклом не
   продолжаем: линия от выступа к выступу. Стороне достаточно подойти к вырезу прямой: лишние точки на ней и выемка дальше
   по ней угол не отменяют (14.12.2026). Дугу не продолжаем. Ответ по номеру точки оболочки: общий угол или 'skip' — точка
   внутри выреза. */
function shapeCornerNotches(P,I,keep,orient,types){
  var n=P.length,m=keep.length,out={},count=Object.create(null),box=fabEdgeBounds(P);
  var start=function(k){return keep[k%m];},end=function(k){return keep[(k+1)%m];};
  var dot=function(a,b){return a[0]*b[0]+a[1]*b[1];};
  var dir=function(k){var a=P[start(k)],b=P[end(k)],L=Math.hypot(b[0]-a[0],b[1]-a[1])||1;return [(b[0]-a[0])/L,(b[1]-a[1])/L];};
  I.forEach(function(id){if(id!=null)count[id]=(count[id]||0)+1;});
  var arc=function(id){return types&&types[id]!=null?types[id]!=='line':count[id]>2;};
  /* Отрезок контура j лежит на стороне k оболочки. */
  var on=function(k,j){var a=P[start(k)],b=P[end(k)];return !arc(I[j])&&shapeOnLine(a,b,P[j])&&shapeOnLine(a,b,P[(j+1)%n]);};
  var leaves=function(k){return on(k,start(k));},arrives=function(k){return on(k,(end(k)-1+n)%n);};
  keep.forEach(function(_,k1){
    if(!arrives(k1))return;
    var k2=k1+1,a=end(k1),dent=false,j;
    while(k2<k1+m&&!leaves(k2)&&!arrives(k2))k2++;
    if(k2===k1+m||!leaves(k2))return;
    var b=start(k2),d1=dir(k1),d2=dir(k2);
    for(j=a;j!==b;j=(j+1)%n)if(shapeConcaveVertex(P,j,orient)){dent=true;break;}
    if(!dent||(d1[0]*d2[1]-d1[1]*d2[0])*orient<1e-6)return;
    var at=fabLineIntersection(P[start(k1)],P[a],P[b],P[end(k2)]);
    if(!at||dot([at[0]-P[a][0],at[1]-P[a][1]],d1)<-1e-9||dot([P[b][0]-at[0],P[b][1]-at[1]],d2)<-1e-9)return;
    var beyond=Math.max(box.minX-at[0],at[0]-box.maxX,box.minY-at[1],at[1]-box.maxY)>1/256;
    if(beyond&&Math.abs(dot(d1,d2))>.5+1e-9)return;
    for(j=k1+1;j<k2;j++)out[j%m]='skip';
    out[k2%m]=at;
  });
  return out;
}
function shapeCuttingGeometry(def,geo,fg){
  var points=(geo.points||[]).map(function(p){return p.slice();}),ids=geo.pointEdgeIds||[],dist=points.map(function(_,i){var e=(geo.edges||[])[i]||{id:ids[i]};return shapeEdgeAllowance(def,e);});
  var types={};(geo.edges||[]).forEach(function(e){if(e&&e.id!=null)types[e.id]=e.type;});
  var contour=shapePrepareCuttingContour(points,dist,ids,types,def.notchCut);
  var off=shapeOffsetVariable(contour.points,contour.dist);if(!off.valid)return {valid:false,error:off.error,finishedPoints:points,points:[],holes:[],cutouts:[],hardware:[],warnings:[]};
  var b=fabEdgeBounds(off.points),curves=(geo.edges||[]).some(function(e){return e.type!=='line';}),warnings=[];
  if(curves)warnings.push('Curved cutting contour is tessellated to the Shape sampling tolerance; verify the target machine postprocessor.');
  /* Порядок цеха: рез → кромка → отверстия, вырезы и подготовка под фурнитуру. Manufacturing features в cutting-файл не
     попадают; готовый чертёж показывает их из featureGeometry. */
  var holes=[],cutouts=[],hardware=[];
  var border=shapeSafetyBorderPlan(def,contour.points,contour.ids,types),footprint=shapeBorderFootprint(off.points,border);
  if(border.manualRequired)warnings.push('Safety Border has no automatic value for this thickness — set it manually before cutting.');
  if(contour.reduced)warnings.push('Notches and cutouts are excluded from the cutting contour — they are fabricated after edgework.');
  return {valid:true,points:off.points,finishedPoints:points,edgeIds:(contour.ids||[]).slice(),allowances:(contour.dist||[]).slice(),notchesRemoved:contour.removed,cornerNotch:contour.corner,holes:holes,cutouts:cutouts,hardware:hardware,minX:b.minX,maxX:b.maxX,minY:b.minY,maxY:b.maxY,width:b.maxX-b.minX,height:b.maxY-b.minY,safetyBorder:border,footprint:footprint,warnings:warnings,toleranceIn:1/256};
}
function shapeMachinePayload(result){
  if(!result||!result.valid||!result.cutting||!result.cutting.valid)return null;
  var c=result.cutting,round=function(v){return Math.round(v*1000000)/1000000;},pts=function(P){return P.map(function(p){return [round(p[0]),round(p[1])];});};
  /* Бордер уезжает в payload отдельным блоком, а не в геометрии outer:
     раскрою нужно знать требуемый отступ, но контур реза от него не меняется. */
  var brd=c.safetyBorder||{value:0,state:'AUTO',edgeIds:[],applies:false},fp=c.footprint||{width:c.width,height:c.height,sides:[]};
  return {schema:'glass-erp-cutting/v1',units:'inch',shapeId:result.definition.id,revision:result.definition.revision||0,type:result.definition.type,toleranceIn:c.toleranceIn,outer:{closed:true,points:pts(c.points)},safetyBorder:{value:round(brd.value),state:brd.state,applies:!!brd.applies,edgeIds:(brd.edgeIds||[]).slice()},billableFootprint:{width:round(fp.width),height:round(fp.height),sides:(fp.sides||[]).slice()},holes:c.holes.map(function(h){return {id:h.id,center:pts([h.center])[0],diameter:round(h.diameter)};}),cutouts:c.cutouts.map(function(x){return {id:x.id,closed:true,points:pts(x.points),cornerRadius:round(x.cornerRadius||0)};}),hardware:c.hardware.map(function(h){return {id:h.id,name:h.name,closed:true,points:pts(h.points),hole:{center:pts([h.hole.center])[0],diameter:round(h.hole.diameter)}};}),requirements:(result.requirements||[]).filter(function(q){return q.source!=='MANUFACTURING';})};
}
/* ---------- DXF ----------
   Три файла разного назначения (петли — прямыми и дугами, shape/dxf-arcs; POLYLINE точками — только если честно не сложить):
   · чертёж   — готовая деталь, что получает клиент;
   · резка    — ТОЛЬКО линия реза. Неизвестно, как станок отреагирует на
                постороннюю геометрию, поэтому её там нет вообще;
   · проверка — всё слоями в одном нуле, чтобы наложить и померить в Fusion.
                На станок не отдавать.
   Ноль: у чертежа и проверки — нижний левый угол ГОТОВОГО контура, тогда
   припуск читается прямо по координатам (рез уходит в минус). У файла резки —
   нижний левый угол самого реза, чтобы все координаты были в плюсе. */
function shapeDxfPolyline(P,layer){
  var o='0\nPOLYLINE\n8\n'+layer+'\n66\n1\n70\n1\n';
  (P||[]).forEach(function(p){o+='0\nVERTEX\n8\n'+layer+'\n10\n'+(+p[0]).toFixed(6)+'\n20\n'+(+p[1]).toFixed(6)+'\n30\n0\n';});return o+'0\nSEQEND\n';
}
function shapeDxfCircle(c,r,layer){
  return '0\nCIRCLE\n8\n'+layer+'\n10\n'+(+c[0]).toFixed(6)+'\n20\n'+(+c[1]).toFixed(6)+'\n30\n0\n40\n'+(+r).toFixed(6)+'\n';
}
function shapeDxfOpen(){return '0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n1\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n';}
function shapeDxfClose(){return '0\nENDSEC\n0\nEOF\n';}
function shapeDxfShift(P,d){return (P||[]).map(function(q){return [q[0]-d[0],q[1]-d[1]];});}
function shapeDxfFinishedOrigin(result){
  var c=result&&result.cutting,P=(c&&c.finishedPoints&&c.finishedPoints.length)?c.finishedPoints:((result&&result.points)||[]);
  if(!P.length)return [0,0];
  return shapeDxfLowLeft(P,shapeDxfCornerHints(result));
}
/* Зона раскроя: прямоугольник контура реза плюс бордер с тех сторон, где он
   стоит. Бордер меряется по прямой, под 90°, а не параллельно скосу. */
function shapeBorderZoneRect(c){
  var brd=c&&c.safetyBorder,fp=c&&c.footprint;
  if(!brd||!brd.applies||!fp||!fp.pad)return null;
  var b=fabEdgeBounds(c.points||[]),p=fp.pad;
  var x0=b.minX-(p.left||0),x1=b.maxX+(p.right||0),y0=b.minY-(p.bottom||0),y1=b.maxY+(p.top||0);
  return [[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
}
/* Чертёж: то, что получает клиент. Отверстия и вырезы делаются после кромки,
   но на чертеже они обязаны быть. hw — «With cutouts» (владелец, 09.12.2026): контур стекла уже без вырезов фурнитуры
   (outer — петли в координатах формы), её отверстия внутри стекла (holes: {c, r}) и окружности её вырезов (circles —
   числа точно для дуг DXF); ноль тот же, что без вырезов, — два файла накладываются. Cutting Shape от этого не меняется.
   Петли — прямыми и дугами (shape/dxf-arcs, 10.12.2026). */
function shapeFinishedDxf(result,hw){
  var c=result&&result.cutting;
  var P=(c&&c.finishedPoints)||(result&&result.points);
  if(!P||!P.length)return null;
  var d=shapeDxfFinishedOrigin(result),fg=(result&&result.featureGeometry)||{},o=shapeDxfOpen();
  var hints=shapeDxfShiftHints((hw&&hw.circles||[]).concat(shapeDxfWindowHints(fg.cutouts),shapeDxfCornerHints(result)),d);
  ((hw&&hw.outer&&hw.outer.length)?hw.outer:[P]).forEach(function(L){o+=shapeDxfContour(shapeDxfShift(L,d),'FINISHED_OUTER',hints);});
  /* Окна вместе с пазами меток на их сторонах — уже готовые петли hw.inner; отдельные окна тогда не пишутся второй раз. */
  (hw&&hw.inner||[]).forEach(function(L){o+=shapeDxfContour(shapeDxfShift(L,d),'CUTOUTS',hints);});
  (hw&&hw.holes||[]).forEach(function(h){o+=shapeDxfCircle([h.c[0]-d[0],h.c[1]-d[1]],h.r,'HOLES');});
  (fg.holes||[]).forEach(function(h){o+=shapeDxfCircle([h.center[0]-d[0],h.center[1]-d[1]],h.diameter/2,'HOLES');});
  if(hw&&hw.inner)fg={holes:[],cutouts:[]};
  (fg.cutouts||[]).forEach(function(x){o+=shapeDxfContour(shapeDxfShift(x.points,d),'CUTOUTS',hints);});
  return o+shapeDxfClose();
}
/* Скругления окон — их окружности точно (центр и радиус из чисел окна, в координатах формы). */
function shapeDxfWindowHints(cutouts){
  var out=[];(cutouts||[]).forEach(function(x){var r=+x.cornerRadius,X=+x.x,Y=+x.y,W=+x.width,H=+x.height;if(!(r>0)||!isFinite(X+Y+W+H))return;r=Math.min(r,W/2,H/2);
    [[X+r,Y+r],[X+W-r,Y+r],[X+W-r,Y+H-r],[X+r,Y+H-r]].forEach(function(q){out.push({cx:q[0],cy:q[1],r:r});});});
  return out;
}
function shapeDxfShiftHints(H,d){return (H||[]).map(function(h){return {cx:h.cx-d[0],cy:h.cy-d[1],r:h.r,spare:h.spare};});}
/* Файл для станка: одна линия реза и ничего больше. */
function shapeGenericDxf(result){
  var p=shapeMachinePayload(result);if(!p)return null;
  return shapeDxfOpen()+shapeDxfContour(shapeDxfShift(p.outer.points,shapeDxfLowLeft(p.outer.points)),'CUT_OUTER')+shapeDxfClose();
}
/* Файл зеркального стекла — тот же файл, отражённый слева направо: контур, отверстия, вырезы, как стекло лежит на столе (владелец,
   29.12.2026: «Dxf нужно тоже поправить, чтобы зеркалился»). Ноль — снова нижний левый угол: у готового файла — готового контура, у реза —
   реза. Дуги остаются дугами: центр отражён, углы — 180° минус свои. */
function shapeMirrorDxf(text){
  if(!text)return text;
  var L=text.split('\n'),ents=[],cur=null,i;
  for(i=0;i+1<L.length;i+=2){if(L[i]==='0'){cur=[];ents.push(cur);}if(cur)cur.push([L[i],L[i+1]]);}
  var get=function(e,c){var q=e.find(function(x){return x[0]===c;});return q?+q[1]:null;},layer=function(e){var q=e.find(function(x){return x[0]==='8';});return q?q[1]:'';};
  var base=ents.some(function(e){return layer(e)==='FINISHED_OUTER';})?'FINISHED_OUTER':'CUT_OUTER',W=-Infinity;
  ents.forEach(function(e){
    if(layer(e)!==base)return;var t=e[0][1],x=get(e,'10');if(x==null)return;
    if(t==='LINE'||t==='VERTEX')W=Math.max(W,x,t==='LINE'?get(e,'11'):x);
    else if(t==='CIRCLE')W=Math.max(W,x+get(e,'40'));
    else if(t==='ARC'){var r=get(e,'40'),a=get(e,'50'),b=get(e,'51'),rad=Math.PI/180;W=Math.max(W,x+r*Math.cos(a*rad),x+r*Math.cos(b*rad));if(((b-a)%360+360)%360>=((0-a)%360+360)%360)W=Math.max(W,x+r);}
  });
  if(!isFinite(W))return null;
  var num=function(v,like){var d=(String(like).split('.')[1]||'').length,s=(Math.abs(v)<Math.pow(10,-d)/2?0:v).toFixed(d);return s;},turn=function(v){return ((180-v)%360+360)%360;};
  return ents.map(function(e){
    var t=e[0][1],arc=t==='ARC'?[get(e,'50'),get(e,'51')]:null;
    return e.map(function(q){
      var c=q[0],v=q[1];
      if(['LINE','CIRCLE','ARC','VERTEX'].indexOf(t)>=0){
        if(c==='10'||c==='11')v=num(W-(+v),v);
        else if(arc&&c==='50')v=num(turn(arc[1]),v);
        else if(arc&&c==='51')v=num(turn(arc[0]),v);
        else if(t==='VERTEX'&&c==='42')v=num(-(+v),v);
      }
      return c+'\n'+v;
    }).join('\n');
  }).join('\n')+'\n';
}
/* Проверочный файл: готовый контур, рез, зона бордера и справочные фичи —
   слоями, в одном нуле. */
function shapeCheckDxf(result){
  var c=result&&result.cutting;
  if(!c||!c.valid)return null;
  var d=shapeDxfFinishedOrigin(result),fg=(result&&result.featureGeometry)||{},o=shapeDxfOpen();
  o+=shapeDxfContour(shapeDxfShift(c.finishedPoints,d),'FINISHED_OUTER',shapeDxfShiftHints(shapeDxfCornerHints(result),d));
  o+=shapeDxfContour(shapeDxfShift(c.points,d),'CUT_OUTER');
  var zone=shapeBorderZoneRect(c);
  if(zone)o+=shapeDxfContour(shapeDxfShift(zone,d),'SAFETY_BORDER');
  (fg.holes||[]).forEach(function(h){o+=shapeDxfCircle([h.center[0]-d[0],h.center[1]-d[1]],h.diameter/2,'REFERENCE');});
  var hints=shapeDxfShiftHints(shapeDxfWindowHints(fg.cutouts),d);
  (fg.cutouts||[]).forEach(function(x){o+=shapeDxfContour(shapeDxfShift(x.points,d),'REFERENCE',hints);});
  return o+shapeDxfClose();
}
