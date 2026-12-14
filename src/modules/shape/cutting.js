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
    var prev=lines[(i-1+n)%n],cur=lines[i],hit=fabLineIntersection(prev.a,prev.b,cur.a,cur.b),v=points[i],lim=Math.max(.25,Math.max(Math.abs(prev.d),Math.abs(cur.d))*10);
    if(!hit)hit=[(prev.b[0]+cur.a[0])/2,(prev.b[1]+cur.a[1])/2];
    if(Math.hypot(hit[0]-v[0],hit[1]-v[1])>lim)return {valid:false,error:'Cutting offset creates an excessive miter at contour vertex '+(i+1)+'.'};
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
/* ---------- Подготовка исторических post-edge notch ----------
   Параметрические legacy notch-пресеты режутся только по внешней оболочке:
   сам notch выполняется после edgework. Это отдельный исторический контракт;
   Custom Shape и внешний DXF проходят через shapePrepareCuttingContour() без
   выпуклого схлопывания и сохраняют точный пользовательский контур. */
function shapeConcaveVertex(P,i,orient){
  var n=P.length,a=P[(i-1+n)%n],b=P[i],c=P[(i+1)%n];
  return ((b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]))*orient<-1e-7;
}
/* Вогнутый участок заполняется ПРОДОЛЖЕНИЕМ соседних кромок до их
   пересечения, а не хордой от точки до точки: заготовка под нотчем в углу
   должна остаться прямоугольной, а не срезанной по диагонали. */
/* Скругление рядом с вырезом — снова острый угол (владелец, 03.12.2026): продлевают
   сами кромки, а не последний отрезок дуги, иначе заготовка выходила в доли дюйма.
   corner — {at, edges:[до, после], dist:[до, после]}. */
function shapeFillSharpCorner(P,D,I,rid,corner){
  var n=P.length,s=I.indexOf(rid),i,e;while(I[(s-1+n)%n]===rid)s=(s-1+n)%n;
  for(e=s;I[(e+1)%n]===rid;)e=(e+1)%n;
  var arc=function(id){return /^R:/.test(String(id));},from=(e+1)%n,out={P:[],D:[],I:[]},put=function(p,d,id){out.P.push(p);out.D.push(d);out.I.push(id);};
  put(corner.at.slice(),corner.dist[1],corner.edges[1]);
  /* За дугой сразу другая дуга — точка касания остаётся. */
  for(i=arc(I[from])?from:(from+1)%n;i!==s;i=(i+1)%n)put(P[i],+D[i]||0,I[i]);
  if(arc(I[(s-1+n)%n]))put(P[s],corner.dist[0],corner.edges[0]);
  return out;
}
function shapeFillNotches(points,dist,ids,corners){
  var P=points.map(function(p){return p.slice();}),D=(dist||[]).slice(),I=(ids||[]).slice();
  if(P.length<4)return {points:P,dist:D,ids:I,reduced:false,removed:0};
  var orient=fabSignedArea(P)>=0?1:-1,guard=0,removed=0,i,n;
  while(guard++<400){
    n=P.length;if(n<4)break;
    var found=-1;
    for(i=0;i<n;i++)if(shapeConcaveVertex(P,i,orient)){found=i;break;}
    if(found<0)break;
    var pm2=(found-2+n)%n,pm=(found-1+n)%n,pp=(found+1)%n,pp2=(found+2)%n;
    var round=[I[pm2],I[pp]].filter(function(id){return corners&&corners[id];})[0];
    if(round){var sharp=shapeFillSharpCorner(P,D,I,round,corners[round]);P=sharp.P;D=sharp.D;I=sharp.I;continue;}
    if(pm2===pp||pm2===pp2||pm===pp2)break;
    var hit=fabLineIntersection(P[pm2],P[pm],P[pp],P[pp2]);
    if(!hit)break;
    /* Припуск снятых кромок НЕ поднимается в оставшиеся. Нотч выпиливают уже
       после реза и после кромки, от обработанного края: шлифовка его рёбер
       снимает материал внутри самого выреза, а не с наружного контура. Пока
       припуск поднимался, CNC на рёбрах нотча раздувал всю заготовку и
       заставлял обрабатывать по CNC-припуску целые стороны фигуры. */
    var keepP=[],keepD=[],keepI=[],j=pp2;
    while(true){
      keepP.push(P[j]);
      keepD.push(+D[j]||0);
      keepI.push(I[j]);
      if(j===pm2)break;
      j=(j+1)%n;
    }
    /* Ребро, которое начинается в hit, — это ПРОДОЛЖЕНИЕ кромки pp: она дала
       вторую линию пересечения, её же припуск взят строкой выше. Раньше сюда
       попадал id снятой кромки нотча, и в Safety Border реальная сторона
       (например нижняя B) исчезала как «N/A», а её строку занимало ребро
       нотча, которого на контуре реза нет вовсе. */
    keepP.push(hit);keepD.push(+D[pp]||0);keepI.push(I[pp]!=null?I[pp]:I[pm]);
    P=keepP;D=keepD;I=keepI;removed+=2;
  }
  /* Точки, оказавшиеся на одной прямой, схлопываем — они ничего не задают. */
  if(removed){
    var cp=[],cd=[],ci=[],m=P.length;
    for(i=0;i<m;i++){
      var a=P[(i-1+m)%m],b=P[i],c=P[(i+1)%m];
      var cr=(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);
      if(Math.abs(cr)<1e-7&&Math.abs((+D[(i-1+m)%m]||0)-(+D[i]||0))<1e-9)continue;
      cp.push(b);cd.push(D[i]);ci.push(I[i]);
    }
    if(cp.length>=3){P=cp;D=cd;I=ci;}
  }
  return {points:P,dist:D,ids:I,reduced:removed>0,removed:removed};
}
/* Стол режет только внешнюю оболочку — у любой фигуры: Custom Shape, DXF, 2D sketch, Smart shape, пресеты (владелец,
   10.12.2026: «никаких внутренних в cutting table, потому что это может угробить стекло»; «на стол не уходит никаких
   контуров, только линии, по которым резать»; «внешне можно, а вовнутрь нельзя»). Пресеты с пазом сперва заливаются
   продолжением кромок (shapeFillNotches); что осталось вогнутым — оболочкой. Внутренние углы делают после кромки (CNC,
   waterjet). Чертёж и Finished DXF — фигура как есть. Раньше (03.09) Custom и DXF резались «как файл» с вогнутыми участками.
   Прямой вырез в углу — прямоугольником у любой фигуры, а не линией наискосок (владелец 14.12.2026 про L из Custom: «эта
   фигура по факту топ райт нотч») — shapeCornerNotches. */
function shapePrepareCuttingContour(points,dist,ids,preserveConcave,corners){
  var c=preserveConcave?{points:(points||[]).map(function(p){return p.slice();}),dist:(dist||[]).slice(),ids:(ids||[]).slice(),reduced:false,removed:0}:shapeFillNotches(points,dist,ids,corners);
  return shapeHullContour(c);
}
/* Прямые вырезы в углах: две стороны оболочки сходятся под прямым углом (±10°), а между ними — стенки, параллельные этим
   сторонам: ступень, лесенка, стенки со скруглением. Ответ по номеру точки оболочки: {at — общий угол, next — сторона за ним}
   или 'skip' — точка внутри выреза. Дуга — несколько точек с одним номером кромки; продолжают прямую сторону, а не дугу. */
function shapeCornerNotches(P,I,keep,orient){
  var n=P.length,m=keep.length,out={},dir=function(i){var a=P[i],b=P[(i+1)%n],L=Math.hypot(b[0]-a[0],b[1]-a[1])||1;return [(b[0]-a[0])/L,(b[1]-a[1])/L];};
  var line=function(i){return I[i]==null||I[i]!==I[(i+1)%n]&&I[i]!==I[(i-1+n)%n];},dot=function(a,b){return a[0]*b[0]+a[1]*b[1];},SQ=Math.sin(Math.PI/18);
  var real=[];keep.forEach(function(a,k){if(keep[(k+1)%m]===(a+1)%n&&line(a))real.push(k);});
  if(real.length<2)return out;
  real.forEach(function(k1,r){
    var k2=real[(r+1)%real.length],e1=keep[k1],e2=keep[k2],d1=dir(e1),d2=dir(e2),a=(e1+1)%n,walls=0,square=true,j;
    if((k1+1)%m===k2||Math.abs(dot(d1,d2))>SQ||(d1[0]*d2[1]-d1[1]*d2[0])*orient<=0)return;
    for(j=a;j!==e2;j=(j+1)%n){if(!line(j))continue;var w=dir(j),par=Math.max(Math.abs(dot(w,d1)),Math.abs(dot(w,d2)));walls++;if(par<Math.cos(Math.PI/18))square=false;}
    var at=walls>1&&square?fabLineIntersection(P[e1],P[a],P[e2],P[(e2+1)%n]):null;
    if(!at||dot([at[0]-P[a][0],at[1]-P[a][1]],d1)<-1e-9||dot([P[e2][0]-at[0],P[e2][1]-at[1]],d2)<-1e-9)return;
    for(j=(k1+1)%m;j!==k2;j=(j+1)%m)out[j]='skip';
    out[k2]={at:at,next:e2};
  });
  return out;
}
/* Выпуклая оболочка контура в его же порядке обхода. Кромка между соседними точками оболочки — своя; линия через выемку
   получает id первой снятой кромки и наибольший припуск снятых (CNC доводит выемку от края с запасом). */
function shapeHullContour(c){
  var P=c.points,n=P.length;if(n<4)return c;
  var orient=fabSignedArea(P)>=0?1:-1,concave=false,i;
  for(i=0;i<n;i++)if(shapeConcaveVertex(P,i,orient)){concave=true;break;}
  if(!concave)return c;
  var idx=P.map(function(_,k){return k;}).sort(function(a,b){return P[a][0]-P[b][0]||P[a][1]-P[b][1];});
  var cross=function(o,a,b){return (P[a][0]-P[o][0])*(P[b][1]-P[o][1])-(P[a][1]-P[o][1])*(P[b][0]-P[o][0]);},lo=[],up=[];
  idx.forEach(function(k){while(lo.length>=2&&cross(lo[lo.length-2],lo[lo.length-1],k)<=1e-9)lo.pop();lo.push(k);});
  idx.slice().reverse().forEach(function(k){while(up.length>=2&&cross(up[up.length-2],up[up.length-1],k)<=1e-9)up.pop();up.push(k);});
  var on={};lo.slice(0,-1).concat(up.slice(0,-1)).forEach(function(k){on[k]=1;});
  var keep=[];for(i=0;i<n;i++)if(on[i])keep.push(i);
  if(keep.length<3)return c;
  var D=c.dist||[],I=c.ids||[],out={points:[],dist:[],ids:[],reduced:true,removed:(c.removed||0)+(n-keep.length)},notch=shapeCornerNotches(P,I,keep,orient);
  keep.forEach(function(a,k){
    /* Вырез в углу: вместо точек от конца одной стороны до начала другой — их общий угол, дальше — сторона за ним. */
    var h=notch[k];if(h==='skip')return;
    if(h){out.points.push(h.at);out.dist.push(+D[h.next]||0);out.ids.push(I[h.next]);return;}
    var b=keep[(k+1)%keep.length],m=0,j=a;
    do{m=Math.max(m,+D[j]||0);j=(j+1)%n;}while(j!==b);
    out.points.push(P[a].slice());out.dist.push(m);out.ids.push(I[a]);
  });
  return out;
}
function shapeRadiusCorners(def,geo){
  var out={};Object.keys(geo.radiusMeta||{}).forEach(function(rid){
    var m=geo.radiusMeta[rid],v=(geo.vertices||[]).filter(function(x){return x.id===m.vertexId;})[0];
    if(v)out[rid]={at:[v.x,v.y],edges:m.parentEdges.slice(),dist:m.parentEdges.map(function(id){return shapeEdgeAllowance(def,{id:id});})};
  });
  return out;
}
function shapeCuttingGeometry(def,geo,fg){
  var points=(geo.points||[]).map(function(p){return p.slice();}),ids=geo.pointEdgeIds||[],dist=points.map(function(_,i){var e=(geo.edges||[])[i]||{id:ids[i]};return shapeEdgeAllowance(def,e);});
  var contour=shapePrepareCuttingContour(points,dist,ids,def&&def.type==='custom',shapeRadiusCorners(def,geo));
  var off=shapeOffsetVariable(contour.points,contour.dist);if(!off.valid)return {valid:false,error:off.error,finishedPoints:points,points:[],holes:[],cutouts:[],hardware:[],warnings:[]};
  var b=fabEdgeBounds(off.points),curves=(geo.edges||[]).some(function(e){return e.type!=='line';}),warnings=[];
  if(curves)warnings.push('Curved cutting contour is tessellated to the Shape sampling tolerance; verify the target machine postprocessor.');
  /* Первичная резка — подготовленный внешний контур: точный для Custom Shape,
     оболочка для исторического post-edge notch. Порядок цеха остаётся
     рез → кромка → отверстия/отдельные cutout и подготовка под фурнитуру.
     Отдельные manufacturing features в cutting-файл не попадают; готовый
     чертёж по-прежнему показывает их из featureGeometry. */
  var holes=[],cutouts=[],hardware=[];
  var types={};(geo.edges||[]).forEach(function(e){if(e&&e.id!=null)types[e.id]=e.type;});
  var border=shapeSafetyBorderPlan(def,contour.points,contour.ids,types),footprint=shapeBorderFootprint(off.points,border);
  if(border.manualRequired)warnings.push('Safety Border has no automatic value for this thickness — set it manually before cutting.');
  if(contour.reduced)warnings.push('Notches and cutouts are excluded from the cutting contour — they are fabricated after edgework.');
  return {valid:true,points:off.points,finishedPoints:points,edgeIds:(contour.ids||[]).slice(),allowances:(contour.dist||[]).slice(),notchesRemoved:contour.removed,holes:holes,cutouts:cutouts,hardware:hardware,minX:b.minX,maxX:b.maxX,minY:b.minY,maxY:b.maxY,width:b.maxX-b.minX,height:b.maxY-b.minY,safetyBorder:border,footprint:footprint,warnings:warnings,toleranceIn:1/256};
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
  return shapeDxfLowLeft(P);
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
  var hints=shapeDxfShiftHints((hw&&hw.circles||[]).concat(shapeDxfWindowHints(fg.cutouts)),d);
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
function shapeDxfShiftHints(H,d){return (H||[]).map(function(h){return {cx:h.cx-d[0],cy:h.cy-d[1],r:h.r};});}
/* Файл для станка: одна линия реза и ничего больше. */
function shapeGenericDxf(result){
  var p=shapeMachinePayload(result);if(!p)return null;
  return shapeDxfOpen()+shapeDxfContour(shapeDxfShift(p.outer.points,shapeDxfLowLeft(p.outer.points)),'CUT_OUTER')+shapeDxfClose();
}
/* Проверочный файл: готовый контур, рез, зона бордера и справочные фичи —
   слоями, в одном нуле. */
function shapeCheckDxf(result){
  var c=result&&result.cutting;
  if(!c||!c.valid)return null;
  var d=shapeDxfFinishedOrigin(result),fg=(result&&result.featureGeometry)||{},o=shapeDxfOpen();
  o+=shapeDxfContour(shapeDxfShift(c.finishedPoints,d),'FINISHED_OUTER');
  o+=shapeDxfContour(shapeDxfShift(c.points,d),'CUT_OUTER');
  var zone=shapeBorderZoneRect(c);
  if(zone)o+=shapeDxfContour(shapeDxfShift(zone,d),'SAFETY_BORDER');
  (fg.holes||[]).forEach(function(h){o+=shapeDxfCircle([h.center[0]-d[0],h.center[1]-d[1]],h.diameter/2,'REFERENCE');});
  var hints=shapeDxfShiftHints(shapeDxfWindowHints(fg.cutouts),d);
  (fg.cutouts||[]).forEach(function(x){o+=shapeDxfContour(shapeDxfShift(x.points,d),'REFERENCE',hints);});
  return o+shapeDxfClose();
}
