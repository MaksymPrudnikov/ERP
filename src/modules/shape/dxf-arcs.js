/* =====================================================================
   shape/dxf-arcs · DXF из точек ERP: прямые и дуги вместо ломаной
   Внутри ERP любая кривая — точки с прогибом хорды не больше 1/2048″ (пресеты, DXF, 2D sketch, вырезы фурнитуры). В DXF
   такая петля пишется прямыми LINE и дугами ARC, круг целиком — CIRCLE, как в файле Smart glass (владелец 10.12.2026:
   «если это радиус, то почему в нём столько точек? точка должна быть по началу радиуса и по концу, которые стыкуют прямые
   линии»).
   IN : петля точек в дюймах (координаты файла), слой; известные окружности — вырезы фурнитуры и скругления окон, их числа
        точные (hints: {cx, cy, r}; у известной окружности прогиб хорды не ограничен — дуга пишется её числами)
   OUT: shapeDxfFold (петля → прямые и дуги или null), shapeDxfCornerHints (окружности скруглений углов), shapeDxfContour (текст DXF петли: LINE / ARC / CIRCLE, не
        сложилось — POLYLINE точками, как раньше), shapeDxfLowLeft (ноль файла — нижний левый угол самой фигуры)
   Решения (10.12.2026, проверка 582 случаев: все виды фигур, вырезы, модели CRL, DXF, 185 фигур 2D sketch):
   · дуга — только если её внутренние точки лежат на одной окружности до 0,000005″, концы (точка пересечения на хорде) — до
     1/2048″, каждая хорда отходит от дуги не больше 1/1024″; станочный сборщик (cutShapeFit, допуск 0,1 мм) не годится —
     склеивал слот и соседнее отверстие в одну окружность;
   · окружность выреза или окна, если точки на ней, — её числа точно; куски одной окружности — одним кругом; радиус и центр,
     почти попавшие на 1/1024″, — на сетку (точки DXF и 2D sketch хранятся до 0,000001″: короткий кусок дуги давал 3.001152);
   · стык прямой и дуги — их пересечение (по касательной — точка касания), двух дуг — пересечение окружностей: конец LINE и
     конец ARC в CAD совпадают;
   · самопроверка: любая точка ERP дальше 1/2048″ от записанного — петля пишется точками, как раньше. Эллипс и сплайн —
     точками: радиуса у них нет.
   ===================================================================== */
var SHAPE_DXF_ARC_SAG=1/2048,SHAPE_DXF_ARC_TIGHT=5e-6,SHAPE_DXF_ARC_CHORD=1/1024,SHAPE_DXF_ARC_TAU=2*Math.PI;
/* Окружность по точкам — алгебраический МНК (Kåsa) от центра тяжести точек. */
function shapeDxfArcFit(P){
  var n=P.length;if(n<3)return null;
  var mx=0,my=0,i;for(i=0;i<n;i++){mx+=P[i][0];my+=P[i][1];}mx/=n;my/=n;
  var suu=0,svv=0,suv=0,suuu=0,svvv=0,suvv=0,svuu=0;
  for(i=0;i<n;i++){var u=P[i][0]-mx,v=P[i][1]-my;suu+=u*u;svv+=v*v;suv+=u*v;suuu+=u*u*u;svvv+=v*v*v;suvv+=u*v*v;svuu+=v*u*u;}
  var det=suu*svv-suv*suv;if(!(Math.abs(det)>1e-24))return null;
  var d=(suuu+suvv)/2,e=(svvv+svuu)/2,uc=(d*svv-suv*e)/det,vc=(suu*e-suv*d)/det,r=Math.sqrt(uc*uc+vc*vc+(suu+svv)/n);
  return isFinite(r)?{cx:uc+mx,cy:vc+my,r:r}:null;
}
function shapeDxfArcOff(q,C){return Math.abs(Math.hypot(q[0]-C.cx,q[1]-C.cy)-C.r);}
function shapeDxfArcAng(C,q){return Math.atan2(q[1]-C.cy,q[0]-C.cx);}
function shapeDxfArcWrap(a){a=(a+Math.PI)%SHAPE_DXF_ARC_TAU;if(a<0)a+=SHAPE_DXF_ARC_TAU;return a-Math.PI;}
/* Точки S по порядку идут по окружности C: каждая до tol, прогиб хорды до 1/1024″, в одну сторону, меньше полного круга.
   Ответ — направление (1 против часовой, −1 по часовой) или 0. */
function shapeDxfArcRun(S,C,tol){
  var dir=0,sum=0;
  for(var k=0;k<S.length;k++){
    if(shapeDxfArcOff(S[k],C)>tol)return 0;if(!k)continue;
    var a=S[k-1],b=S[k],L=Math.hypot(b[0]-a[0],b[1]-a[1]);if(!C.exact&&C.r-Math.sqrt(Math.max(0,C.r*C.r-L*L/4))>SHAPE_DXF_ARC_CHORD)return 0;
    var t=shapeDxfArcWrap(shapeDxfArcAng(C,b)-shapeDxfArcAng(C,a));if(Math.abs(t)<1e-12)return 0;
    var s=t>0?1:-1;if(dir&&s!==dir)return 0;dir=s;sum+=t;
  }
  return Math.abs(sum)<SHAPE_DXF_ARC_TAU-1e-6?dir:0;
}
/* Кусок дуги: внутренние точки — до 0,000005″, концы (пересечение на хорде) — до 1/2048″. */
function shapeDxfArcPiece(S,C){
  for(var k=1;k<S.length-1;k++)if(shapeDxfArcOff(S[k],C)>SHAPE_DXF_ARC_TIGHT)return 0;
  if(shapeDxfArcOff(S[0],C)>SHAPE_DXF_ARC_SAG||shapeDxfArcOff(S[S.length-1],C)>SHAPE_DXF_ARC_SAG)return 0;
  return shapeDxfArcRun(S,C,SHAPE_DXF_ARC_SAG);
}
/* Расстояние от точки до записанного: прямая — до отрезка; дуга — до окружности, если точка в её пролёте (у края — запас
   1/128″ по дуге: точка у стыка лежит чуть за концом), иначе до ближнего конца. */
function shapeDxfArcDist(q,p){
  if(p.type==='line'){var dx=p.x1-p.x0,dy=p.y1-p.y0,L2=dx*dx+dy*dy,t=L2?Math.max(0,Math.min(1,((q[0]-p.x0)*dx+(q[1]-p.y0)*dy)/L2)):0;return Math.hypot(q[0]-p.x0-t*dx,q[1]-p.y0-t*dy);}
  if(p.type==='circle')return shapeDxfArcOff(q,p);
  var T=SHAPE_DXF_ARC_TAU,s=p.ccw?p.a0:p.a1,sw=((p.ccw?p.a1-p.a0:p.a0-p.a1)%T+T)%T,a=((shapeDxfArcAng(p,q)-s)%T+T)%T,m=(1/128)/p.r;
  return (a<=sw+m||a>=T-m)?shapeDxfArcOff(q,p):Math.min(Math.hypot(q[0]-p.x0,q[1]-p.y0),Math.hypot(q[0]-p.x1,q[1]-p.y1));
}
/* Петля точек → [{type:'line', x0,y0,x1,y1} | {type:'arc', cx,cy,r, ccw, a0,a1 (радианы), x0,y0,x1,y1} | {type:'circle'}]
   или null, если честно сложить нельзя (эллипс, сплайн, точка дальше 1/2048″). */
function shapeDxfFold(Pin,hints){
  var SAG=SHAPE_DXF_ARC_SAG,TIGHT=SHAPE_DXF_ARC_TIGHT,H=(hints||[]).filter(function(h){return h&&h.r>0&&isFinite(h.cx)&&isFinite(h.cy);}).map(function(h){return {cx:h.cx,cy:h.cy,r:h.r,exact:true};});
  var Q=[];(Pin||[]).forEach(function(p){var x=+p[0],y=+p[1],l=Q[Q.length-1];if(isFinite(x)&&isFinite(y)&&(!l||Math.hypot(x-l[0],y-l[1])>1e-7))Q.push([x,y]);});
  while(Q.length>3&&Math.hypot(Q[0][0]-Q[Q.length-1][0],Q[0][1]-Q[Q.length-1][1])<=1e-7)Q.pop();
  var n=Q.length,i,k;if(n<3)return null;
  var chordOk=function(C){for(var t=0;t<n;t++){var w=Q[(t+1)%n],L=Math.hypot(w[0]-Q[t][0],w[1]-Q[t][1]);if(C.r-Math.sqrt(Math.max(0,C.r*C.r-L*L/4))>SHAPE_DXF_ARC_CHORD)return false;}return true;};
  /* Круг целиком. */
  var C0=null;for(k=0;k<H.length&&!C0;k++)if(Q.every(function(q){return shapeDxfArcOff(q,H[k])<=TIGHT;}))C0=H[k];
  if(!C0)C0=shapeDxfArcFit(Q);
  if(C0&&Q.every(function(q){return shapeDxfArcOff(q,C0)<=TIGHT;})&&chordOk(C0)){
    var g0=function(v){var q=Math.round(v*1024)/1024;return Math.abs(q-v)<=1e-5?q:v;};
    return [{type:'circle',cx:g0(C0.cx),cy:g0(C0.cy),r:g0(C0.r)}];
  }
  /* Начало — настоящий угол (больше 25°); у гладкой петли — самая длинная хорда (прямая, если она есть). */
  var turn=function(t){var a=Q[(t+n-1)%n],p=Q[t],b=Q[(t+1)%n];return Math.abs(shapeDxfArcWrap(Math.atan2(b[1]-p[1],b[0]-p[0])-Math.atan2(p[1]-a[1],p[0]-a[0])));};
  var s0=0,best=-1;for(i=0;i<n;i++){var tt=turn(i);if(tt>best){best=tt;s0=i;}}
  if(best<25*Math.PI/180){best=-1;for(i=0;i<n;i++){var w=Q[(i+1)%n],L=Math.hypot(w[0]-Q[i][0],w[1]-Q[i][1]);if(L>best){best=L;s0=i;}}}
  var R=Q.slice(s0).concat(Q.slice(0,s0),[Q[s0]]),m=R.length-1,runs=[];
  /* Жадно: самая длинная дуга от точки i (по известной окружности — от 2 хорд, по точкам — от 4), иначе прямая на хорду. */
  for(i=0;i<m;){
    var got=null;
    for(var j=i+2;j<=m;j++){
      var S=R.slice(i,j+1),I=S.slice(1,-1),C=null,hint=false;
      for(k=0;k<H.length;k++)if(shapeDxfArcPiece(S,H[k])){C=H[k];hint=true;break;}
      if(!C&&I.length>=3){C=shapeDxfArcFit(I);if(C&&!shapeDxfArcPiece(S,C))C=null;}
      if(!C){if(I.length>=3)break;continue;}
      got={i:i,j:j,C:C,hint:hint};
    }
    if(got&&(got.hint||got.j-got.i>=4)){runs.push({type:'arc',i:got.i,j:got.j,C:got.C,hint:got.hint});i=got.j;}
    else{runs.push({type:'line',i:i,j:i+1});i++;}
  }
  /* Остаток хорды у дуги — одна прямая на хорду, оба конца у окружности до 1/2048″ — часть этой дуги. */
  for(k=0;k<runs.length;k++){
    var r=runs[k];if(r.type!=='line'||r.j-r.i!==1)continue;
    var prev=runs[k-1],next=runs[k+1],ok=function(A,S2){return A&&A.type==='arc'&&shapeDxfArcRun(S2,A.C,SAG)&&shapeDxfArcOff(S2[0],A.C)<=SAG&&shapeDxfArcOff(S2[S2.length-1],A.C)<=SAG;};
    if(prev&&ok(prev,R.slice(prev.i,r.j+1))){prev.j=r.j;runs.splice(k,1);k--;continue;}
    if(next&&ok(next,R.slice(r.i,next.j+1))){next.i=r.i;runs.splice(k,1);k--;}
  }
  /* Куски одной окружности — один круг по всем их внутренним точкам. */
  var own=runs.filter(function(x){return x.type==='arc'&&!x.hint;});
  own.forEach(function(a){
    if(a.joint)return;var tol=1e-3*Math.max(1,a.C.r);
    var grp=own.filter(function(b){return Math.hypot(b.C.cx-a.C.cx,b.C.cy-a.C.cy)<=tol&&Math.abs(b.C.r-a.C.r)<=tol;});if(grp.length<2)return;
    var pts=[];grp.forEach(function(b){for(var t=b.i+1;t<b.j;t++)pts.push(R[t]);});var Cj=shapeDxfArcFit(pts);
    if(Cj&&grp.every(function(b){return shapeDxfArcPiece(R.slice(b.i,b.j+1),Cj);}))grp.forEach(function(b){b.C=Cj;b.joint=true;});
  });
  /* Радиус и центр в шаге от 1/1024″ — на сетку: допуск по длине дуги, у короткого куска по округлённым точкам шире
     (2e-6 / (1 − cos(дуга/2))), не больше 1/8192″. */
  runs.forEach(function(x){
    if(x.type!=='arc'||x.hint)return;var S=R.slice(x.i,x.j+1),sw=0;for(var t=1;t<S.length;t++)sw+=shapeDxfArcWrap(shapeDxfArcAng(x.C,S[t])-shapeDxfArcAng(x.C,S[t-1]));
    var tol=Math.min(1/8192,Math.max(1e-5,2e-7*x.C.r,2e-6/Math.max(1e-9,1-Math.cos(Math.abs(sw)/2))));
    var g=function(v){var q=Math.round(v*1024)/1024;return Math.abs(q-v)<=tol?q:v;};
    x.C={cx:g(x.C.cx),cy:g(x.C.cy),r:g(x.C.r)};
  });
  /* Соседние куски одной окружности — одна дуга (и через начало петли). */
  var same=function(a,b){if(a.type!=='arc'||b.type!=='arc')return false;var t=1e-6*Math.max(1,a.C.r);return Math.hypot(a.C.cx-b.C.cx,a.C.cy-b.C.cy)<=t&&Math.abs(a.C.r-b.C.r)<=t;};
  for(k=0;k+1<runs.length;k++)if(same(runs[k],runs[k+1])){runs[k].j=runs[k+1].j;runs.splice(k+1,1);k--;}
  if(runs.length>1&&same(runs[runs.length-1],runs[0]))runs[0].from=runs.pop().i;
  /* Прямые на одной прямой — одна (и через начало петли). */
  var straight=function(A,B,C2){var L=Math.hypot(C2[0]-A[0],C2[1]-A[1]);return L>0&&Math.abs((C2[0]-A[0])*(A[1]-B[1])-(A[0]-B[0])*(C2[1]-A[1]))/L<=1e-7&&((B[0]-A[0])*(C2[0]-B[0])+(B[1]-A[1])*(C2[1]-B[1]))>0;};
  for(k=0;k+1<runs.length;k++){var a1=runs[k],b1=runs[k+1];if(a1.type==='line'&&b1.type==='line'&&straight(R[a1.i],R[a1.j],R[b1.j])){a1.j=b1.j;runs.splice(k+1,1);k--;}}
  if(runs.length>1){var la=runs[runs.length-1],fb=runs[0];if(la.type==='line'&&fb.type==='line'&&straight(R[la.i],R[la.j],R[fb.j])){fb.from=la.i;runs.pop();}}
  var N=runs.length;if(N===1&&runs[0].type==='arc')return null;
  var start=function(x){return R[x.from!=null?x.from:x.i];},end=function(x){return R[x.j];};
  /* Стыки: прямая–дуга — пересечение с окружностью (по касательной — основание перпендикуляра), дуга–дуга — пересечение
     окружностей; точка — на окружности, конец LINE и ARC в CAD один. */
  var J=[];
  for(k=0;k<N;k++){
    var A=runs[k],B=runs[(k+1)%N],V=end(A),pt=V;
    var lineArc=function(F,Cc){var dx=V[0]-F[0],dy=V[1]-F[1],len=Math.hypot(dx,dy);if(!(len>0))return V;var ux=dx/len,uy=dy/len,t0=(Cc.cx-F[0])*ux+(Cc.cy-F[1])*uy,fx=F[0]+t0*ux,fy=F[1]+t0*uy,d=Math.hypot(fx-Cc.cx,fy-Cc.cy),X=[fx,fy];
      if(d<Cc.r){var h=Math.sqrt(Cc.r*Cc.r-d*d);if(h>SAG){var c1=[fx+h*ux,fy+h*uy],c2=[fx-h*ux,fy-h*uy];X=Math.hypot(c1[0]-V[0],c1[1]-V[1])<Math.hypot(c2[0]-V[0],c2[1]-V[1])?c1:c2;}}
      var gg=Math.hypot(X[0]-Cc.cx,X[1]-Cc.cy);return gg>0?[Cc.cx+(X[0]-Cc.cx)*Cc.r/gg,Cc.cy+(X[1]-Cc.cy)*Cc.r/gg]:V;};
    if(A.type==='line'&&B.type==='arc')pt=lineArc(start(A),B.C);
    else if(A.type==='arc'&&B.type==='line')pt=lineArc(end(B),A.C);
    else if(A.type==='arc'&&B.type==='arc'){
      var P1=A.C,P2=B.C,ddx=P2.cx-P1.cx,ddy=P2.cy-P1.cy,dd=Math.hypot(ddx,ddy);if(!(dd>0))return null;
      var x=(dd*dd+P1.r*P1.r-P2.r*P2.r)/(2*dd),h2=P1.r*P1.r-x*x,mx=P1.cx+ddx*x/dd,my=P1.cy+ddy*x/dd;
      if(h2<=SAG*SAG)pt=[mx,my];else{var hh=Math.sqrt(h2),q1=[mx-ddy*hh/dd,my+ddx*hh/dd],q2=[mx+ddy*hh/dd,my-ddx*hh/dd];pt=Math.hypot(q1[0]-V[0],q1[1]-V[1])<Math.hypot(q2[0]-V[0],q2[1]-V[1])?q1:q2;}
    }
    if(!(Math.hypot(pt[0]-V[0],pt[1]-V[1])<=1/64))return null;
    J.push(pt);
  }
  var out=runs.map(function(x,t){
    var s=J[(t+N-1)%N],e=J[t];if(x.type==='line')return {type:'line',x0:s[0],y0:s[1],x1:e[0],y1:e[1]};
    var dir=shapeDxfArcRun(R.slice(x.from!=null?x.from:x.i,x.j+1),x.C,SAG)||shapeDxfArcRun(R.slice(x.i,x.j+1),x.C,SAG)||1;
    return {type:'arc',cx:x.C.cx,cy:x.C.cy,r:x.C.r,ccw:dir>0,a0:shapeDxfArcAng(x.C,s),a1:shapeDxfArcAng(x.C,e),x0:s[0],y0:s[1],x1:e[0],y1:e[1]};
  }).filter(function(p){return p.type!=='line'||Math.hypot(p.x1-p.x0,p.y1-p.y0)>1e-9;});
  if(out.some(function(p){return [p.x0,p.y0,p.x1,p.y1,p.cx,p.cy,p.r].some(function(v){return v!=null&&!isFinite(v);});}))return null;
  /* Самопроверка: каждая точка ERP — на записанном не дальше 1/2048″. */
  for(i=0;i<n;i++){var dm=Infinity;for(k=0;k<out.length;k++)dm=Math.min(dm,shapeDxfArcDist(Q[i],out[k]));if(dm>SAG*1.01)return null;}
  return out;
}
/* Сначала — как всегда; не сложилось — ещё раз с запасными окружностями кромок (shapeDxfCornerHints, spare). */
function shapeDxfFoldAny(P,hints){
  var known=(hints||[]).filter(function(h){return h&&!h.spare;}),F=shapeDxfFold(P,known);
  return F||known.length===(hints||[]).length?F:shapeDxfFold(P,hints);
}
/* Нижний левый угол петли по самой фигуре: у дуги — её крайняя точка, а не ближняя точка выборки (у овала она недотягивала
   на 0.000122″ — и все числа файла выходили 17.999878 вместо 18). Не сложилась — по точкам, как раньше. */
function shapeDxfLowLeft(P,hints){
  var F=shapeDxfFoldAny(P,hints),x=Infinity,y=Infinity,see=function(q){x=Math.min(x,q[0]);y=Math.min(y,q[1]);};
  if(!F){(P||[]).forEach(see);return [x,y];}
  F.forEach(function(p){
    if(p.type==='circle'){see([p.cx-p.r,p.cy-p.r]);return;}
    see([p.x0,p.y0]);see([p.x1,p.y1]);if(p.type!=='arc')return;
    var T=SHAPE_DXF_ARC_TAU,s=p.ccw?p.a0:p.a1,sw=((p.ccw?p.a1-p.a0:p.a0-p.a1)%T+T)%T;
    [Math.PI,-Math.PI/2].forEach(function(a){if((((a-s)%T)+T)%T<=sw)see([p.cx+p.r*Math.cos(a),p.cy+p.r*Math.sin(a)]);});
  });
  return [x,y];
}
/* Число в файл: до 10 знаков без хвостовых нулей (4, 0.1875, 23.3339470...). */
function shapeDxfArcNum(v){var s=(+v).toFixed(10).replace(/0+$/,'').replace(/\.$/,'');return s==='-0'?'0':s;}
function shapeDxfArcDeg(a){var d=(a*180/Math.PI)%360;if(d<0)d+=360;return shapeDxfArcNum(d);}
/* Скругления углов фигуры (radiusMeta) — их окружности точно, для готового контура. Доделка 10.12 (#541, владелец
   17.12.2026): R 1/2 и R 1 шли 8 и 16 прямыми — точки скругления редкие, прогиб хорды больше 1/1024″; с точной окружностью —
   одна ARC. Контур реза (с припуском) — без них: его дуга не окружность скругления, файл реза не меняется. */
function shapeDxfCornerHints(result){
  var M=(result&&result.geometry&&result.geometry.radiusMeta)||{},out=[];
  Object.keys(M).forEach(function(k){var c=M[k];if(!c||!c.center)return;var cx=+c.center[0],cy=+c.center[1],r=+c.r;if(r>0&&isFinite(cx+cy+r))out.push({cx:cx,cy:cy,r:r});});
  /* Дуги загруженного DXF и 2D sketch: какие точки — дуга, знает кромка. Запасная подсказка (spare): берётся, только когда контур без неё
     не сложился. Без окружности радиус на тупом углу (от 150°) не узнавался, и
     весь контур шёл точками (аудит 22.12.2026, №26). */
  var g=function(v){var q=Math.round(v*1024)/1024;return Math.abs(q-v)<=1e-5?q:v;};
  (result&&result.geometry&&result.geometry.edges||[]).forEach(function(e){
    if(!e||e.type!=='arc'||!e.points||e.points.length<3)return;
    var fits=function(c){return c&&c.r>0&&e.points.every(function(q){return shapeDxfArcOff(q,c)<=SHAPE_DXF_ARC_TIGHT;});};
    var C=shapeDxfArcFit(e.points),S=C&&{cx:g(C.cx),cy:g(C.cy),r:g(C.r)};if(!fits(S))S=C;
    if(fits(S))out.push({cx:S.cx,cy:S.cy,r:S.r,spare:true});
  });
  return out;
}
/* Петля в DXF: прямые и дуги, не сложилась — POLYLINE точками, как раньше. */
function shapeDxfContour(P,layer,hints){
  var F=shapeDxfFoldAny(P,hints);if(!F)return shapeDxfPolyline(P,layer);
  var N=shapeDxfArcNum,o='';
  F.forEach(function(p){
    if(p.type==='line')o+='0\nLINE\n8\n'+layer+'\n10\n'+N(p.x0)+'\n20\n'+N(p.y0)+'\n30\n0\n11\n'+N(p.x1)+'\n21\n'+N(p.y1)+'\n31\n0\n';
    else if(p.type==='circle')o+='0\nCIRCLE\n8\n'+layer+'\n10\n'+N(p.cx)+'\n20\n'+N(p.cy)+'\n30\n0\n40\n'+N(p.r)+'\n';
    else o+='0\nARC\n8\n'+layer+'\n10\n'+N(p.cx)+'\n20\n'+N(p.cy)+'\n30\n0\n40\n'+N(p.r)+'\n50\n'+shapeDxfArcDeg(p.ccw?p.a0:p.a1)+'\n51\n'+shapeDxfArcDeg(p.ccw?p.a1:p.a0)+'\n';
  });
  return o;
}
