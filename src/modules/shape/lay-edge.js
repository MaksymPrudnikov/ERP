/* =====================================================================
   shape/lay-edge
   Фигура из 2D sketch или DXF ложится кромкой на X от 0 (владелец, 17.12.2026:
   «для резки и чертежа мою фигуру нужно расположить так… бордеров меньше»,
   «когда кладу фигуру ничего не должно поехать»). Поворот жёсткий: стекло и
   отверстия поворачиваются как одно целое, порядок точек контура тот же,
   поэтому номера кромок (eN, edgeOps по segN) остаются за теми же кромками.
   IN : точки контура как нарисовано (source.lay.from или preview.points),
        segments превью, shapeDxfCoord, shapeHoleCenters (shape/schema)
   OUT: SHAPE_LAY_MODES, shapeLayNormalize, shapeLayMap, shapeLayUnmap,
        shapeLayIdentity, shapeLayEdges, shapeLayMatrix, shapeLayMatrixOn, shapeLayPoints,
        shapeLaySame, shapeLayNearEdges, shapeLayDrawnPreview, shapeLayNotes

   source.lay = {mode, edge, from, c, s, dx, dy}: from — контур как нарисовано
   (тот же порядок точек), точка превью = R·from + (dx, dy). Нет lay — фигура
   как нарисована (старые фигуры не меняются).
   ===================================================================== */
var SHAPE_LAY_MODES=['drawn','auto','edge'];
function shapeLayNormalize(raw,n){
  if(!raw||typeof raw!=='object')return null;
  var mode=SHAPE_LAY_MODES.indexOf(raw.mode)>=0?raw.mode:null;if(!mode)return null;
  var from=Array.isArray(raw.from)?raw.from.map(function(p){return Array.isArray(p)?[shapeDxfCoord(p[0]),shapeDxfCoord(p[1])]:[NaN,NaN];}):[];
  if(from.length!==n||from.some(function(p){return !isFinite(p[0])||!isFinite(p[1]);}))return null;
  var m={mode:mode,edge:Math.max(0,Math.floor(+raw.edge||0)),from:from,c:+raw.c,s:+raw.s,dx:+raw.dx,dy:+raw.dy};
  if(![m.c,m.s,m.dx,m.dy].every(isFinite)||Math.abs(m.c*m.c+m.s*m.s-1)>1e-9)return null;
  if(m.edge>=n)m.edge=0;
  return m;
}
function shapeLayMap(m,p){return [m.c*p[0]-m.s*p[1]+m.dx,m.s*p[0]+m.c*p[1]+m.dy];}
function shapeLayUnmap(m,p){var x=p[0]-m.dx,y=p[1]-m.dy;return [m.c*x+m.s*y,-m.s*x+m.c*y];}
function shapeLayIdentity(){return {c:1,s:0,dx:0,dy:0};}
/* Прямые кромки контура: i — начало кромки в точках, len — длина. Дуга и сплайн кромкой «на X» не бывают. */
function shapeLayEdges(points,segments){
  var n=(points||[]).length,out=[],line={};if(n<3)return out;
  var seg=(segments||[]).slice().sort(function(a,b){return a.at-b.at;});
  if(!seg.length)for(var k=0;k<n;k++)line[k]=true;
  seg.forEach(function(s,j){var next=j+1<seg.length?seg[j+1].at:n;if(s.kind==='line'&&next-s.at===1)line[s.at]=true;});
  Object.keys(line).forEach(function(k){
    var i=+k,a=points[i],b=points[(i+1)%n],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
    if(len>1e-6)out.push({i:i,len:len});
  });
  return out.sort(function(x,y){return y.len-x.len||x.i-y.i;});
}
function shapeLayArea(P){var s=0;for(var i=0,n=P.length;i<n;i++){var a=P[i],b=P[(i+1)%n];s+=a[0]*b[1]-b[0]*a[1];}return s/2;}
/* Поворот, при котором кромка i лежит на X, стекло над ней, нижний левый угол габарита в 0,0. */
function shapeLayMatrix(from,i){return shapeLayMatrixOn(from,from[i],from[(i+1)%from.length]);}
/* То же для любой прямой a → b по обходу контура: сторона реза через вырез. */
function shapeLayMatrixOn(from,a,b){
  var t=-Math.atan2(b[1]-a[1],b[0]-a[0]);
  if(shapeLayArea(from)<0)t+=Math.PI;
  var c=Math.cos(t),s=Math.sin(t);
  /* Кратный 90° поворот — точные 0 и ±1: шум 1e-17 не должен сдвигать отверстия. */
  [[1,0],[0,1],[-1,0],[0,-1]].forEach(function(q){if(Math.abs(c-q[0])<1e-12&&Math.abs(s-q[1])<1e-12){c=q[0];s=q[1];}});
  var m={c:c,s:s,dx:0,dy:0},R=from.map(function(p){return shapeLayMap(m,p);});
  m.dx=-Math.min.apply(null,R.map(function(p){return p[0];}));m.dy=-Math.min.apply(null,R.map(function(p){return p[1];}));
  return m;
}
function shapeLayPoints(from,m){
  var P=from.map(function(p){var q=shapeLayMap(m,p);return [shapeDxfCoord(q[0]),shapeDxfCoord(q[1])];});
  var mx=Math.min.apply(null,P.map(function(p){return p[0];})),my=Math.min.apply(null,P.map(function(p){return p[1];}));
  /* Округление до 1e-6 может дать -0.000001: габарит начинается ровно в 0. */
  return P.map(function(p){return [shapeDxfCoord(p[0]-mx)||0,shapeDxfCoord(p[1]-my)||0];});
}
function shapeLaySame(a,b){return Math.abs(a.c-b.c)<1e-12&&Math.abs(a.s-b.s)<1e-12&&Math.abs(a.dx-b.dx)<1e-9&&Math.abs(a.dy-b.dy)<1e-9;}
/* Две ближние прямые кромки для точки p: h — та, от которой меряют по горизонтали (не лежит вдоль X),
   v — по вертикали (не лежит вдоль Y), обе под 90° к кромке (владелец, 17.12.2026: «Да, делай» к макету). */
function shapeLayNearEdges(P,segments,p){
  var E=shapeLayEdges(P,segments).map(function(e){
    var a=P[e.i],b=P[(e.i+1)%P.length],dx=b[0]-a[0],dy=b[1]-a[1],L2=dx*dx+dy*dy,u=((p[0]-a[0])*dx+(p[1]-a[1])*dy)/L2;
    var q=[a[0]+Math.max(0,Math.min(1,u))*dx,a[1]+Math.max(0,Math.min(1,u))*dy];
    var flatX=Math.abs(dy)<1e-9,flatY=Math.abs(dx)<1e-9;
    return {i:e.i,d:Math.hypot(p[0]-q[0],p[1]-q[1]),dir:[dx,dy],h:!flatX,v:!flatY};
  }).sort(function(x,y){return x.d-y.d||x.i-y.i;});
  var par=function(x,y){return Math.abs(x.dir[0]*y.dir[1]-x.dir[1]*y.dir[0])<1e-9*Math.hypot(x.dir[0],x.dir[1])*Math.hypot(y.dir[0],y.dir[1]);};
  var first=E[0];if(!first)return {h:null,v:null};
  /* Первая кромка — по своей оси: более вертикальная меряет по горизонтали. */
  /* Косая кромка годится на обе оси: если по своей оси второй кромки нет — берёт другую. */
  var nat=first.h&&(!first.v||Math.abs(first.dir[1])>=Math.abs(first.dir[0]))?'h':'v',axes=[nat].concat(first[nat==='h'?'v':'h']?[nat==='h'?'v':'h']:[]);
  for(var k=0;k<axes.length;k++){
    var ax=axes[k],ot=ax==='h'?'v':'h',other=E.filter(function(e){return e!==first&&!par(e,first)&&e[ot];})[0];
    if(other){var r={h:null,v:null};r[ax]=first.i;r[ot]=other.i;return r;}
  }
  var out={h:null,v:null};out[nat]=first.i;
  return out;
}
/* Превью контура как нарисовано: с ним сравнивают топологию при Replace DXF и Save чертежа. */
function shapeLayDrawnPreview(src){
  var pv=src&&src.preview;if(!pv)return null;
  return src.lay?Object.assign({},pv,{points:src.lay.from.map(function(p){return p.slice();})}):pv;
}
/* Размеры чертежа (shapeSketchNotes) — в координатах как нарисовано; на повёрнутой фигуре едут вместе с ней.
   Размер по X или Y клиента (dx, dy) после поворота уже не по оси: остаётся, только если это сама линия между точками. */
function shapeLayNotes(notes,src){
  var L=src&&src.lay;if(!L||shapeLaySame(L,shapeLayIdentity()))return notes||[];
  return (notes||[]).filter(function(n){if(n.k==='dist')return true;var i=n.k==='dx'?1:0;return Math.abs(n.p[i]-n.q[i])<1/128;})
    .map(function(n){return Object.assign({},n,{k:'dist',p:shapeLayMap(L,n.p),q:shapeLayMap(L,n.q)},n.from?{from:n.from.map(function(z){return shapeLayMap(L,z);})}:null);});
}
