/* =====================================================================
   shape/found-works · found-1.0
   Работы, которые видно из контура: нотч, полуотверстие на кромке, вырез внутри
   стекла из файла DXF. Находит их и меряет; добавляет в счёт человек.
   Владелец, 22–23.12.2026: «если система понимает, где нотч, а где полуотверстие,
   то пусть предлагает этот сервис, и если всё отлично, я нажму да»; «клиент
   заплатить за такое должен». Стол режет только снаружи (10.12.2026), поэтому
   каждая выемка — работа после кромки: без неё цеху о ней не сказано.
   Smart считает свои нотчи сам (ssNotchList), здесь его нет.
   IN : форма (контур DXF, 2D sketch, Custom), выбор человека def.foundWorks
   OUT: shapeDxfCutouts — вырезы файла в координатах лежащей фигуры;
        shapeFoundWorks — найденное: [{key, kind, name, where, w, h, dia, n, points, at, marked}]; marked — на выемке уже стоит
        петля, клемма или патч, поставленные руками: работа посчитана меткой; shapeFoundPick — выбор человека для неё;
        shapeFoundPicked — то, что человек добавил, с выбранным способом; shapeFoundAs — найденное с этим способом;
        shapeFoundName — имя работы с выбором: «Hinge 2 1/2 × 1 3/4»; shapeFoundHardware — выемка может быть под фурнитуру;
        shapeFoundMids — середины выемок на кромке: размеры сторон файла DXF идут до них (shape/slope, shapeSharpEnds);
        shapeFoundLayoutKey — ключ подписи на чертеже: по нему её двигают, меняют размер и прячут;
        shapeFoundInnerEdges — стороны простой выемки: её размер уже в подписи;
        shapeNormalizeFoundWorks — выбор человека из сохранённой формы;
        shapeFoundMemo / shapeFoundFollow — до и после правки чертежа или поворота: работа остаётся за своей выемкой
   ===================================================================== */
/* Выемка на кромке бывает нотчем и местом под петлю, клемму, патч — работы разные, рисунок один. Вид выбирает человек; программа
   предлагает по размеру из библиотеки фурнитуры (sales/found-charges, владелец 23.12.2026). */
var SHAPE_FOUND_HARDWARE={hinge:'Hinge',clamp:'Clamp',patch:'Patch'},SHAPE_FOUND_HOWS=['cnc','hand','drill','skip'].concat(Object.keys(SHAPE_FOUND_HARDWARE));
/* До 12″ вдоль кромки — выемка: меряется до середины. Шире — это форма самого стекла (П-образное), размеры до краёв. */
var SHAPE_FOUND_WIDE=12;
/* Метка фурнитуры на стенке выемки или до 1″ от неё — про эту выемку. */
var SHAPE_FOUND_NEAR=1;
function shapeFoundHardware(w){return w.kind==='notch'&&w.n===1&&!w.step&&w.w<=SHAPE_FOUND_WIDE;}
/* Имя и размер работы — всегда в дюймах: их же печатают Services, счёт и маршрут. Единицы чертежа — только у подписи на нём. */
function shapeFoundIn(v){return frac16(v);}
function shapeFoundDrawText(w,text){
  var R=w.kind==='cutout'&&w.box&&w.box.cornerRadius;
  return dimPrintSize(text,w.size,function(f){return w.kind==='half'?'Ø '+f(w.dia):f(w.w)+' × '+f(w.h)+(R>0?' · R '+f(R):'');});
}
function shapeFoundName(w,how){var h=w.kind==='notch'&&SHAPE_FOUND_HARDWARE[how];return h?h+' '+w.size:w.name;}
/* [{a, b, m}] — концы выемки на кромке и её середина. Только файл клиента: в 2D sketch размеры ставит сам чертёжник. */
function shapeFoundMids(def){
  if(!def||!shapeIsDxfSource(def)||shapeIsSketch(def))return [];
  return shapeFoundWorks(def).filter(function(w){return w.ends&&(w.kind==='half'||!w.corner&&shapeFoundHardware(w));}).map(function(w){return {a:w.ends[0],b:w.ends[1],m:w.mouth};});
}
function shapeNormalizeFoundWorks(raw){
  var out={};raw=shapePlainObject(raw);
  Object.keys(raw).forEach(function(k){if(/^[nhc]:-?\d+(,-?\d+)?$/.test(k)&&SHAPE_FOUND_HOWS.indexOf(raw[k])>=0)out[k]=raw[k];});
  return out;
}
/* Углы выреза без скруглений: размеры и расстояния — до угла, как у стекла с радиусами. Дуга больше трети выреза — не скругление,
   а кривая сторона: тогда точки как есть. */
function shapeCutoutSharp(pts,segs){
  var L=segs.filter(function(s){return s.type==='line';}),b=fabEdgeBounds(pts),small=Math.min(b.maxX-b.minX,b.maxY-b.minY)*.34;
  if(!segs.length)return null;
  if(L.length===segs.length)return segs.map(function(s){return [s.x0,s.y0];});
  if(L.length<3||L.length*2!==segs.length||segs.some(function(s,k){return s.type===segs[(k+1)%segs.length].type||s.type==='arc'&&s.r>small;}))return null;
  var out=L.map(function(s,k){var p=L[(k-1+L.length)%L.length];return fabLineIntersection([p.x0,p.y0],[p.x1,p.y1],[s.x0,s.y0],[s.x1,s.y1]);});
  return out.every(Boolean)?out:null;
}
/* Размер выреза, как его назовёт человек, — по чертежу клиента: есть ровная сторона — ширина × высота, весь повёрнут — вдоль самой
   длинной стороны и поперёк неё (12 × 6 под 30° — это 12 × 6, а не 13 3/8 × 11 3/16). Третьим — центр этого размера: от него меряют
   расстояния до сторон стекла, как у отверстия (владелец, 23.12.2026: «до центра выреза, а не до краёв»). */
function shapeCutoutSize(pts){
  var segs=shapeDxfFold(pts)||[],P=shapeCutoutSharp(pts,segs)||pts,b=fabEdgeBounds(P),w=b.maxX-b.minX,h=b.maxY-b.minY,L=segs.filter(function(s){return s.type==='line';}).map(function(s){var x=s.x1-s.x0,y=s.y1-s.y0;return {x:x,y:y,len:Math.hypot(x,y)};});
  if(!L.length||L.some(function(s){return s.len>Math.max(w,h)*.2&&Math.min(Math.abs(s.x),Math.abs(s.y))<s.len*.002;}))return [w,h,[(b.minX+b.maxX)/2,(b.minY+b.maxY)/2]];
  var m=L.sort(function(p,q){return q.len-p.len;})[0],ux=m.x/m.len,uy=m.y/m.len,span=function(kx,ky){var v=P.map(function(p){return p[0]*kx+p[1]*ky;}),lo=Math.min.apply(null,v),hi=Math.max.apply(null,v);return [hi-lo,(hi+lo)/2];},A=span(ux,uy),B=span(-uy,ux);
  return [A[0],B[0],[A[1]*ux-B[1]*uy,A[1]*uy+B[1]*ux]];
}
/* Вырезы хранятся как в файле; фигуру положили на кромку — едут вместе с контуром. */
function shapeDxfCutouts(def){
  var src=def&&def.source,pv=src&&src.kind==='dxf'?src.preview:null,lay=src&&src.lay;
  return (pv&&pv.cutouts||[]).map(function(pts,i){
    var P=pts.map(function(p){var q=lay?shapeLayMap(lay,p):p;return [shapeDxfCoord(q[0]),shapeDxfCoord(q[1])];}),b=fabEdgeBounds(P),segs=shapeDxfFold(P)||[],sharp=shapeCutoutSharp(P,segs);
    var size=shapeCutoutSize(pts),at=lay?shapeLayMap(lay,size[2]):size[2];
    var arcs=segs.filter(function(s){return s.type==='arc';}),r=arcs.length&&arcs.every(function(a){return Math.abs(a.r-arcs[0].r)<1/256;})?arcs[0].r:0;
    return {id:'file-cut-'+i,index:i,type:'cutout',fromFile:true,size:size,centre:at,corners:sharp||P,
      sides:sharp?sharp.map(function(p,k){return {a:p,b:sharp[(k+1)%sharp.length]};}):segs.filter(function(s){return s.type==='line';}).map(function(s){return {a:[s.x0,s.y0],b:[s.x1,s.y1]};}),
      x:b.minX,y:b.minY,width:b.maxX-b.minX,height:b.maxY-b.minY,cornerRadius:r,points:P};
  });
}
function shapeFoundWhere(p,b,corner,a,z,orient){
  if(corner)return (p[1]>(b.minY+b.maxY)/2?'Top ':'Bottom ')+(p[0]>(b.minX+b.maxX)/2?'right':'left')+' corner';
  var nx=(z[1]-a[1])*orient,ny=(a[0]-z[0])*orient;return Math.abs(nx)>=Math.abs(ny)?(nx>0?'Right side':'Left side'):(ny>0?'Top side':'Bottom side');
}
/* Имя места — ключ выбора: середина выемки на контуре как нарисовано, до 1/8″. Поворот фигуры и новая обработка его не меняют. */
function shapeFoundKey(kind,p,lay){var q=lay?shapeLayUnmap(lay,p):p;return kind+':'+Math.round(q[0]*8)+','+Math.round(q[1]*8);}
function shapeFoundSweep(s){var t=2*Math.PI,d=(s.ccw?s.a1-s.a0:s.a0-s.a1)%t;return d<=0?d+t:d;}
function shapeFoundSegs(P){
  var segs=shapeDxfFold(P);if(!segs||segs.length<2)return null;
  return segs.map(function(s){return {arc:s.type==='arc',cx:s.cx,cy:s.cy,r:s.r,ccw:s.ccw,sweep:s.type==='arc'?shapeFoundSweep(s):0,a:[s.x0,s.y0],b:[s.x1,s.y1]};});
}
/* Полуотверстие: вогнутая дуга, оба конца которой лежат на соседней кромке — прямой или дуге круглого стекла. Глубже или чуть
   мельче половины круга — тоже оно. */
function shapeFoundHalfHoles(S,orient){
  var n=S.length,out=[];
  S.forEach(function(s,i){
    if(!s.arc||(s.ccw?1:-1)===orient||s.sweep<Math.PI*.8||s.r>4)return;
    var p=S[(i-1+n)%n],q=S[(i+1)%n],L=Math.hypot(s.b[0]-s.a[0],s.b[1]-s.a[1]);if(L<1/32)return;
    var ux=(s.b[0]-s.a[0])/L,uy=(s.b[1]-s.a[1])/L,on=function(e){
      if(e.arc)return (e.ccw?1:-1)===orient&&e.r>s.r&&[s.a,s.b].every(function(p){return Math.abs(Math.hypot(p[0]-e.cx,p[1]-e.cy)-e.r)<1/64;});
      return Math.abs((e.a[0]-s.a[0])*uy-(e.a[1]-s.a[1])*ux)<1/32&&Math.abs((e.b[0]-s.a[0])*uy-(e.b[1]-s.a[1])*ux)<1/32;};
    if(on(p)||on(q))out.push(i);
  });
  return out;
}
function shapeFoundArcPts(s){
  var out=[],k=Math.max(6,Math.ceil(s.sweep/(Math.PI/24))),a0=Math.atan2(s.a[1]-s.cy,s.a[0]-s.cx);
  for(var i=0;i<=k;i++){var g=a0+(s.ccw?1:-1)*s.sweep*i/k;out.push([s.cx+s.r*Math.cos(g),s.cy+s.r*Math.sin(g)]);}
  out[0]=s.a.slice();out[k]=s.b.slice();return out;
}
/* Выемки контура без полуотверстий: точки между соседними выступами оболочки; точка на самой линии стороны делит их на разные. */
function shapeFoundPockets(P,orient){
  var c=shapePrepareCuttingContour(P,P.map(function(){return 0;}),P.map(function(_,i){return i;}),null,'chord');if(!c.reduced)return [];
  var n=P.length,at=c.points.map(function(q){return P.findIndex(function(p){return p[0]===q[0]&&p[1]===q[1];});}),out=[];
  at.forEach(function(a,k){
    var b=at[(k+1)%at.length],run=[a],j=a;
    while(j!==b){j=(j+1)%n;run.push(j);if(j===b||shapeOnLine(P[a],P[b],P[j])){if(run.length>2)out.push({run:run,side:[a,b]});run=[j];}}
  });
  return out;
}
/* Поворот контура в точке i: меньше нуля — внутрь стекла. */
function shapeFoundTurn(P,i,orient){
  var n=P.length,p=P[(i-1+n)%n],c=P[i],q=P[(i+1)%n];
  return ((c[0]-p[0])*(q[1]-c[1])-(c[1]-p[1])*(q[0]-c[0]))*orient/(Math.hypot(c[0]-p[0],c[1]-p[1])*Math.hypot(q[0]-c[0],q[1]-c[1]));
}
/* Сцепленные вырезы — каждый сам по себе (владелец, 27.12.2026: «их там 2 и с разными размерами»): зубец между ними не достал до
   линии края на 1/4″, и оба шли одной выемкой «17 3/16 × 5 3/4 · × 2». Их столько, сколько раз контур уходит внутрь («дабл — это
   два, клиент платит за каждую», 02.09.2026); закругление и сверловка угла выемку не делят. */
function shapeFoundSplit(P,k,orient){
  var out=[],from=0,end=null,last=null,inside=false,put=function(to){out.push({run:k.run.slice(from,to+1),side:k.side,step:true,linkA:from>0||k.linkA,linkB:to<k.run.length-1||k.linkB});};
  k.run.forEach(function(i,j){
    if(!j||j===k.run.length-1)return;var t=shapeFoundTurn(P,i,orient);
    if(t<-1e-6){if(!inside&&end!=null){put(end);from=last;end=null;}inside=true;}
    else if(t>.35&&!P[i].round){if(inside){inside=false;end=j;}last=j;}
  });
  put(k.run.length-1);return out;
}
/* Выбор человека для выемки. До v5.446 сцепленные вырезы добавляли одной работой, под местом всей выемки (was): без неё они молча уходили
   из счёта и маршрута при первом же Save (27.12.2026). */
function shapeFoundPick(pick,w){return pick&&(pick[w.key]||w.was&&pick[w.was])||'';}
function shapeFoundWorks(def){
  def=normalizeShapeDef(def||{});if(def.type==='smart'&&!shapeIsDxfSource(def))return [];
  var dxf=shapeIsDxfSource(def),lay=dxf?def.source.lay:null,P=null,out=[];
  if(dxf)P=def.source.preview&&def.source.preview.points;else{var G=shapeGeometry(shapeDefToLine(def));P=G&&G.ok?G.points:null;}
  if(!P||P.length<3)return out;
  var box=fabEdgeBounds(P),orient=fabSignedArea(P)>=0?1:-1,S=shapeFoundSegs(P),f=shapeFoundIn;
  if(S){
    var half=shapeFoundHalfHoles(S,orient);
    half.forEach(function(i){
      var s=S[i],m=[(s.a[0]+s.b[0])/2,(s.a[1]+s.b[1])/2],pts=shapeFoundArcPts(s);
      out.push({key:shapeFoundKey('h',m,lay),kind:'half',name:'Half hole Ø '+f(2*s.r),size:'Ø '+f(2*s.r),ends:[s.a,s.b],where:shapeFoundWhere(m,box,false,s.a,s.b,orient),dia:2*s.r,n:1,points:pts,at:pts[Math.floor(pts.length/2)],mouth:m,centre:[s.cx,s.cy]});
    });
    /* Дальше — контур без них: сторона идёт прямо. */
    var V=[],round=function(p){p.round=true;return p;};
    S.forEach(function(s,i){var was=S[(i-1+S.length)%S.length].arc;if(s.arc&&half.indexOf(i)<0)V=V.concat(shapeFoundArcPts(s).slice(0,-1).map(round));else V.push(was?round(s.a.slice()):s.a.slice());});
    V=V.filter(function(p,i){var a=V[(i-1+V.length)%V.length],b=V[(i+1)%V.length];return !half.length||!half.some(function(h){return S[h].a[0]===p[0]&&S[h].a[1]===p[1]||S[h].b[0]===p[0]&&S[h].b[1]===p[1];})||!shapeOnLine(a,b,p);});
    var pockets=shapeFoundPockets(V,orient),make=function(k){return shapeFoundPocket(V,k,orient,box,lay,S);};
    pockets.forEach(function(k){
      k.linkA=pockets.some(function(o){return o!==k&&o.run[o.run.length-1]===k.run[0];});k.linkB=pockets.some(function(o){return o!==k&&o.run[0]===k.run[k.run.length-1];});
      var parts=shapeFoundSplit(V,k,orient),whole=make(k),works=parts.length>1&&whole?parts.map(make):[];if(!whole)return;
      /* Место у частей общее; часть не меряется (щель, дуга) — выемка целиком, со счётом ступеней. */
      if(works.length&&works.every(function(w){return w&&w.kind==='notch';}))works.forEach(function(w){w.where=whole.where;w.was=whole.key;out.push(w);});
      else{if(whole.kind==='notch')whole.n=parts.length;out.push(whole);}
    });
  }
  shapeDxfCutouts(def).forEach(function(c){
    var m=[c.x+c.width/2,c.y+c.height/2],size=f(c.size[0])+' × '+f(c.size[1])+(c.cornerRadius>0?' · R '+f(c.cornerRadius):'');
    out.push({key:'c:'+c.index,kind:'cutout',name:'Cutout '+size,size:size,where:'Inside the glass',box:c,w:c.size[0],h:c.size[1],n:1,points:c.points,at:[m[0],c.y+c.height],mouth:m});
  });
  if(dxf)shapeFoundMark(def,out);
  return out;
}
/* Петлю на DXF ставили руками, а выемка под неё нашлась в контуре: Add считал её второй раз (аудит 23.12.2026, №8). Одна метка —
   одна выемка, ближайшая. */
function shapeFoundMark(def,works){
  (def.manufacturingItems||[]).forEach(function(item){
    if(!SHAPE_FOUND_HARDWARE[item.type])return;var p=shapeDxfManufacturingPoint(item,def),best=null;if(!p)return;
    works.forEach(function(w){if(w.marked||!shapeFoundHardware(w))return;var d=fabPointInPoly(p.point,w.points)?0:fabPointPolyDistance(p.point,w.points);if(d<=SHAPE_FOUND_NEAR&&(!best||d<best.d))best={d:d,w:w};});
    if(best)best.w.marked=item.type;
  });
}
/* Считает метка, а не найденное: вид не выбран или выбрана фурнитура. Нотч, добавленный человеком, остаётся своей работой. */
function shapeFoundByMark(w,how){return !!w.marked&&(!how||!!SHAPE_FOUND_HARDWARE[how]);}
/* Размер выемки — длина × глубина, как её назовёт человек: у нотча с ровным дном сверловка углов размера не меняет (6 × 3, а не
   6 1/4 × 3 1/8), у «ключа» и круглого паза длина — самое широкое место. Рядом с другим вырезом угла стекла нет — размер по двум
   стенкам, эти числа стоят и на чертеже (27.12.2026: 7 3/8 × 7 1/16 и 8 × 7). */
/* Радиус, нарисованный мелкими отрезками, дугой не складывается: выемка по окружности — то же полуотверстие. */
function shapeFoundRound(R){
  var n=R.length,a=R[0],m=R[Math.floor(n/2)],b=R[n-1],d=2*(a[0]*(m[1]-b[1])+m[0]*(b[1]-a[1])+b[0]*(a[1]-m[1]));if(n<7||Math.abs(d)<1e-9)return null;
  var q=function(p){return p[0]*p[0]+p[1]*p[1];},cx=(q(a)*(m[1]-b[1])+q(m)*(b[1]-a[1])+q(b)*(a[1]-m[1]))/d,cy=(q(a)*(b[0]-m[0])+q(m)*(a[0]-b[0])+q(b)*(m[0]-a[0]))/d,r=Math.hypot(a[0]-cx,a[1]-cy);
  return r<=4&&R.every(function(p,i){var o=R[i+1];return Math.abs(Math.hypot(p[0]-cx,p[1]-cy)-r)<Math.max(1/128,r*.01)&&(!o||Math.hypot(o[0]-p[0],o[1]-p[1])<r*.7);})?{cx:cx,cy:cy,r:r}:null;
}
/* Вход выемки скруглён наружу (вырез с внешним радиусом, патч PH20): её край — где кончается прямая сторона стекла (edge), а между
   двумя прямыми размер идёт до угла без радиуса (p). from — дальний конец этой стороны, p0 и p1 — край выемки и точка за ним. Точки
   дуги из polyline округлены, поэтому сверка — до 1/64″. */
function shapeFoundTip(p0,p1,first,S,orient){
  var n=(S||[]).length,on=function(s,p){return Math.abs(Math.hypot(p[0]-s.cx,p[1]-s.cy)-s.r)<1/64&&Math.min(Math.hypot(p[0]-s.a[0],p[1]-s.a[1]),Math.hypot(p[0]-s.b[0],p[1]-s.b[1]))<=Math.hypot(s.a[0]-s.b[0],s.a[1]-s.b[1]);};
  var i=(S||[]).findIndex(function(s){return s.arc&&(s.ccw?1:-1)===orient&&on(s,p0)&&on(s,p1);});if(i<0)return null;
  var s=S[i],prev=S[(i-1+n)%n],next=S[(i+1)%n],side=first?prev:next,wall=first?next:prev,edge=first?s.a:s.b;if(side.arc)return null;
  return {p:(!wall.arc&&fabLineIntersection(side.a,side.b,wall.a,wall.b))||edge,edge:edge,from:first?side.a:side.b};
}
function shapeFoundPocket(P,k,orient,box,lay,S){
  var n=P.length,R=k.run.map(function(i){return P[i];}),a=R[0],b=R[R.length-1],L=Math.hypot(b[0]-a[0],b[1]-a[1]);if(L<1/16)return null;
  var ux=(b[0]-a[0])/L,uy=(b[1]-a[1])/L,off=function(p){return Math.abs((p[0]-a[0])*uy-(p[1]-a[1])*ux);},deep=Math.max.apply(null,R.map(off));if(deep<1/16)return null;
  var ring=shapeFoundRound(R);
  if(ring&&deep>ring.r*.65){var mid=[(a[0]+b[0])/2,(a[1]+b[1])/2];return {key:shapeFoundKey('h',mid,lay),kind:'half',drawn:true,name:'Half hole Ø '+shapeFoundIn(2*ring.r),size:'Ø '+shapeFoundIn(2*ring.r),ends:[a,b],where:shapeFoundWhere(mid,box,false,a,b,orient),dia:2*ring.r,n:1,points:R,at:R[Math.floor(R.length/2)],mouth:mid,centre:[ring.cx,ring.cy]};}
  var i0=k.run[0],i1=k.run[k.run.length-1],ta=shapeFoundTip(a,R[1],true,S,orient),tb=shapeFoundTip(b,R[R.length-2],false,S,orient),a0=a,b0=b;
  if(ta)a=ta.p;if(tb)b=tb.p;
  var pre=ta?ta.from:P[(i0-1+n)%n],post=tb?tb.from:P[(i1+1)%n],x=fabLineIntersection(pre,a,b,post),w=L,h=deep,corner=false;
  if(x){
    var da=Math.hypot(x[0]-a[0],x[1]-a[1]),db=Math.hypot(x[0]-b[0],x[1]-b[1]),ahead=(x[0]-a[0])*(a[0]-pre[0])+(x[1]-a[1])*(a[1]-pre[1])>0&&(x[0]-b[0])*(b[0]-post[0])+(x[1]-b[1])*(b[1]-post[1])>0;
    var ca=((a[0]-pre[0])*(post[0]-b[0])+(a[1]-pre[1])*(post[1]-b[1]))/(Math.hypot(a[0]-pre[0],a[1]-pre[1])*Math.hypot(post[0]-b[0],post[1]-b[1]));
    corner=ahead&&Math.abs(ca)<.9&&da>1/32&&db>1/32;if(corner){
      /* Длина — вдоль длинной стороны, глубина — поперёк неё: у косого угла так стоят числа и на чертеже. */
      var s0=da>=db?pre:post,s1=da>=db?a:b,sl=Math.hypot(s1[0]-s0[0],s1[1]-s0[1]);w=Math.max(da,db);
      var e=da>=db?b:a;h=Math.abs((e[0]-s0[0])*(s1[1]-s0[1])-(e[1]-s0[1])*(s1[0]-s0[0]))/sl;
      var inner=R.slice(1,-1),v=!(k.linkA||k.linkB)?null:inner.length===1?inner[0]:inner.every(function(p){return p.round;})?fabLineIntersection(R[0],R[1],R[R.length-2],R[R.length-1]):null;
      if(v){var wa=Math.hypot(v[0]-a[0],v[1]-a[1]),wb=Math.hypot(v[0]-b[0],v[1]-b[1]);w=Math.max(wa,wb);h=Math.min(wa,wb);}
    }
  }
  if(!corner){
    a=a0;b=b0;var flat=0,along=R.map(function(p){return (p[0]-a[0])*ux+(p[1]-a[1])*uy;});
    R.forEach(function(p,i){var q=R[i+1];if(q&&Math.abs(along[i+1]-along[i])>L*.25&&Math.abs(off(p)-off(q))<1/64&&off(p)>deep*.5)flat=Math.max(flat,off(p));});
    /* На круглом стекле глубина — от самой кромки, а не от хорды. */
    var arc=(S||[]).find(function(s){return s.arc&&s.r>L/2&&(s.ccw?1:-1)===orient&&[a,b].every(function(p){return Math.abs(Math.hypot(p[0]-s.cx,p[1]-s.cy)-s.r)<1/64;});});
    if(arc){flat=0;h=arc.r-Math.min.apply(null,R.slice(1).map(function(p,i){return fabPointSegDistance([arc.cx,arc.cy],R[i],p);}));}
    else if(flat){h=flat;if(ta||tb){var la=ta?ta.p:a,lb=tb?tb.p:b;w=Math.hypot(lb[0]-la[0],lb[1]-la[1]);}
    }else w=Math.max.apply(null,along)-Math.min.apply(null,along);
  }
  var m=corner?x:[(a[0]+b[0])/2,(a[1]+b[1])/2],far=R.slice().sort(function(p,q){return off(q)-off(p);})[0];
  return {key:shapeFoundKey('n',[(a0[0]+b0[0])/2,(a0[1]+b0[1])/2],lay),kind:'notch',name:'Notch '+shapeFoundIn(w)+' × '+shapeFoundIn(h),size:shapeFoundIn(w)+' × '+shapeFoundIn(h),ends:corner?[a,b]:[ta?ta.edge:a,tb?tb.edge:b],where:shapeFoundWhere(m,box,corner,a,b,orient),corner:corner,w:w,h:h,n:1,step:!!k.step,points:corner?(ta?[a]:[]).concat(R,tb?[b]:[],[x]):R,at:far,mouth:m};
}
/* Ключ выбора — место, а место меняется: нотч сдвинули на 1/16″, стекло стало шире, фигуру положили на другую кромку (середина на
   1/16″ округлялась в соседнюю клетку) — и добавленная работа молча уходила из счёта и маршрута (аудит 23.12.2026, №9). Выемку
   узнают по её стенкам: линии 2D sketch держат имя (source.keys), у файла при повороте те же номера кромок. */
function shapeFoundWalls(def,w){
  if(w.kind==='cutout')return [w.key];
  var keys=def.source&&def.source.keys||[],on=function(p){return w.points.some(function(q){return Math.hypot(p[0]-q[0],p[1]-q[1])<1/64;});};
  return shapeDxfPhysicalEdges(def).filter(function(e){return on(e.p1)&&on(e.p2);}).map(function(e){return keys[+e.id.slice(3)-1]||e.id;});
}
/* Подпись держится за первую стенку выемки: её номер живёт при правке 2D sketch (sketch-source) и при повороте; у Custom и выреза
   внутри стекла — место. */
function shapeFoundLayoutKey(def,w){
  var on=function(p){return w.points.some(function(q){return Math.hypot(p[0]-q[0],p[1]-q[1])<1/64;});},e=w.kind==='cutout'||!shapeIsDxfSource(def)?null:shapeDxfPhysicalEdges(def).find(function(e){return on(e.p1)&&on(e.p2);});
  return 'found:'+(e?e.id:String(w.key).replace(/,/g,'_'));
}
function shapeFoundMemo(def){
  var pick=def&&def.foundWorks;if(!pick||!shapeIsDxfSource(def))return [];
  return shapeFoundWorks(def).filter(function(w){return shapeFoundPick(pick,w);}).map(function(w){return {how:shapeFoundPick(pick,w),kind:w.kind,walls:shapeFoundWalls(def,w)};});
}
/* Сколько добавленных работ осталось без выемки: линию удалили. */
function shapeFoundFollow(def,was){
  if(!was.length)return 0;
  var left=shapeFoundWorks(def).map(function(w){return {w:w,walls:shapeFoundWalls(def,w)};}),out={},lost=0;
  was.forEach(function(x){
    var best=null;left.forEach(function(y){var n=y.w.kind===x.kind?y.walls.filter(function(k){return x.walls.indexOf(k)>=0;}).length:0;if(n&&(!best||n>best.n))best={n:n,y:y};});
    if(!best){if(x.how!=='skip')lost++;return;}
    left.splice(left.indexOf(best.y),1);out[best.y.w.key]=SHAPE_FOUND_HARDWARE[x.how]&&!shapeFoundHardware(best.y.w)?'cnc':x.how;
  });
  if(Object.keys(out).length)def.foundWorks=out;else delete def.foundWorks;
  return lost;
}
/* Способ по умолчанию: полуотверстие рядом с нотчем — на том же CNC, одиночное — сверлят (владелец, 22.12.2026: «и так и так
   можно, в зависимости от фигуры»). */
function shapeFoundHow(w,all){
  if(w.kind!=='half')return 'cnc';
  return all.some(function(o){return o.kind==='notch'&&Math.min.apply(null,w.points.map(function(p){return fabPointPolyDistance(p,o.points);}))<1;})?'cnc':'drill';
}
/* Стороны мелкой простой выемки (одна ступень, прямые стенки, глубина до 4 % фигуры): их числа повторяли бы подпись
   «NOTCH 9 7/16 × 1 1/8» и ложились друг на друга. У сложной и у большой (L-стекло) — остаются. */
function shapeFoundInnerEdges(def){
  var ids=[];if(!shapeIsDxfSource(def))return ids;
  var E=shapeDxfPhysicalEdges(def),size=Math.max(def.source.preview.width16,def.source.preview.height16)/16;
  shapeFoundWorks(def).forEach(function(w){
    if(w.kind!=='notch'||w.n>1||w.h>size*.04)return;
    var R=w.corner?w.points.slice(0,-1):w.points,on=function(p){return R.some(function(q){return Math.hypot(p[0]-q[0],p[1]-q[1])<1/64;});},mine=E.filter(function(e){return on(e.p1)&&on(e.p2);});
    if(mine.filter(function(e){return e.type==='line';}).length<=(w.corner?2:3))mine.forEach(function(e){if(e.type==='line')ids.push(String(e.id));});
  });
  return ids;
}
function shapeFoundPicked(def){
  var pick=def&&def.foundWorks;if(!pick||!Object.keys(pick).length)return [];
  return shapeFoundWorks(def).filter(function(w){var how=shapeFoundPick(pick,w);return how&&how!=='skip'&&!shapeFoundByMark(w,how);}).map(function(w){return shapeFoundAs(w,shapeFoundPick(pick,w));});
}
function shapeFoundAs(w,how){return Object.assign({},w,{how:how,name:shapeFoundName(w,how),n:SHAPE_FOUND_HARDWARE[how]?1:w.n});}
