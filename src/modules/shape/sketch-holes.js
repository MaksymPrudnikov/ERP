/* =====================================================================
   shape/sketch-holes
   Место отверстия в 2D sketch: «бросил примерно, потом размер», как во Fusion
   (17.12.2026, «Давай попробуем так»). У отверстия до двух размеров; каждый
   идёт к стороне, углу, другому отверстию, середине стороны или центру стекла.
   IN : чертёж s (P, E, H), движок ShapeSketch (только для центра стекла)
   OUT: shapeHoleDims(h) — размеры отверстия; shapeHoleMeasure — число сейчас;
        shapeHoleDimAdd — новый размер (или текст отказа); shapeHolesSolve —
        ставит отверстия по размерам, отверстие от отверстия — по порядку;
        shapeHoleCopies — копии шагом, каждая своё отверстие; shapeHoleRefs, shapeHoleRefAdd —
        справочные размеры; shapeHoleDimEnds, shapeHoleFoot, shapeHoleOnEdge — линия
        размера и её выносная (окно чертежа и лист цеха).
   Размер: {t:'e' сторона|'p' угол|'h' отверстие|'m' середина стороны|'c' центр,
   r: id, w:'n' под 90°|'x' ↔|'y' ↕|'s' по прямой|'a' вдоль стороны a, v ≥ 0, g ±1}.
   Ссылка пропала (сторону удалили) — размер «плохой»: отверстие стоит, где было.
   Ставят размер инструментом D, как во Fusion (владелец 18.12.2026): отверстие → сторона, угол
   или другое отверстие → место числа. Лишний размер (третий, второй в ту же сторону, по кругу) —
   справочный, как Driven во Fusion: h.refs, число меряется, отверстие не двигает (shapeHoleRefAdd).
   ===================================================================== */
function shapeHoleDims(h){return Array.isArray(h&&h.dims)?h.dims:[];}
function shapeHoleRefs(h){return Array.isArray(h&&h.refs)?h.refs:[];}
function shapeHoleLine(s,id){var e=(s.E||[]).filter(function(q){return q.id===id;})[0];if(!e||e.t!=='line')return null;
  var A=ShapeSketch.pt(s,e.a),B=ShapeSketch.pt(s,e.b);if(!A||!B)return null;var L=Math.hypot(B.x-A.x,B.y-A.y);if(L<1e-9)return null;
  return {A:A,B:B,u:{x:(B.x-A.x)/L,y:(B.y-A.y)/L}};}
function shapeHoleCentre(s){var C=ShapeSketch.contour(s),P=C&&C.pts;if(!P||P.length<3)return null;var a=0,x=0,y=0;
  for(var i=0;i<P.length;i++){var p=P[i],q=P[(i+1)%P.length],c=p[0]*q[1]-q[0]*p[1];a+=c;x+=(p[0]+q[0])*c;y+=(p[1]+q[1])*c;}
  return Math.abs(a)<1e-12?null:{x:x/(3*a),y:y/(3*a)};}
/* точка, от которой меряют (для стороны — null) */
function shapeHoleRefPt(s,d){
  if(d.t==='p'){var p=ShapeSketch.pt(s,d.r);return p?{x:p.x,y:p.y}:null;}
  if(d.t==='h'){var h=(s.H||[]).filter(function(q){return q.id===d.r;})[0];return h?{x:h.x,y:h.y}:null;}
  if(d.t==='m'){var l=shapeHoleLine(s,d.r);return l?{x:(l.A.x+l.B.x)/2,y:(l.A.y+l.B.y)/2}:null;}
  if(d.t==='c')return shapeHoleCentre(s);return null;}
/* условие: прямая a·P=c0+g·v и куда двигать (k), или круг вокруг Q */
function shapeHoleCon(s,d){
  if(d.t==='e'){var l=shapeHoleLine(s,d.r);if(!l)return null;var A=l.A,B=l.B;
    if(d.w==='n'){var n={x:-l.u.y,y:l.u.x};return {a:n,c0:n.x*A.x+n.y*A.y,k:n};}
    if(d.w==='x'){if(Math.abs(B.y-A.y)<1e-9)return null;var kx=(B.x-A.x)/(B.y-A.y);return {a:{x:1,y:-kx},c0:A.x-A.y*kx,k:{x:1,y:0}};}
    if(d.w==='y'){if(Math.abs(B.x-A.x)<1e-9)return null;var ky=(B.y-A.y)/(B.x-A.x);return {a:{x:-ky,y:1},c0:A.y-A.x*ky,k:{x:0,y:1}};}
    return null;}
  var Q=shapeHoleRefPt(s,d);if(!Q)return null;
  if(d.w==='x')return {a:{x:1,y:0},c0:Q.x,k:{x:1,y:0}};
  if(d.w==='y')return {a:{x:0,y:1},c0:Q.y,k:{x:0,y:1}};
  if(d.w==='a'){var la=shapeHoleLine(s,d.a);if(!la)return null;return {a:la.u,c0:la.u.x*Q.x+la.u.y*Q.y,k:la.u};}
  if(d.w==='s')return {Q:Q};return null;}
/* число от ссылки до точки P, со знаком стороны */
function shapeHoleMeasure(s,d,P){var c=shapeHoleCon(s,d);if(!c)return NaN;
  return c.Q?Math.hypot(P.x-c.Q.x,P.y-c.Q.y):c.a.x*P.x+c.a.y*P.y-c.c0;}
function shapeHoleBad(s,d){return !shapeHoleCon(s,d);}
/* Линия размера: a — центр отверстия, b — её конец (на стороне или по ходу размера от точки), s — отрезок, от которого идёт
   выносная: сама сторона или точка. Где линию ни поставь, выносная начинается у ближнего к ней места стороны, а не в пустоте на
   её продолжении (shapeHoleFoot; владелец 18.12.2026: «(30 7/16) из чудного места»). null — ссылки нет. */
function shapeHoleDimEnds(s,d,h){var k=shapeHoleCon(s,d);if(!k)return null;var a={x:h.x,y:h.y};if(k.Q)return {a:a,b:k.Q,s:[k.Q,k.Q]};
  var m=k.a.x*h.x+k.a.y*h.y-k.c0,den=k.a.x*k.k.x+k.a.y*k.k.y;if(Math.abs(den)<1e-12)return null;
  var b={x:h.x-k.k.x*m/den,y:h.y-k.k.y*m/den},l=d.t==='e'&&shapeHoleLine(s,d.r),q=l?null:shapeHoleRefPt(s,d)||b;
  return {a:a,b:b,s:l?[{x:l.A.x,y:l.A.y},{x:l.B.x,y:l.B.y}]:[q,q]};}
/* ближнее к P место отрезка s — [[x, y], [x, y]] */
function shapeHoleFoot(s,P){var x=s[1][0]-s[0][0],y=s[1][1]-s[0][1],L=x*x+y*y,t=L?Math.max(0,Math.min(1,((P[0]-s[0][0])*x+(P[1]-s[0][1])*y)/L)):0;return [s[0][0]+x*t,s[0][1]+y*t];}
/* выносная a—b лежит на кромке стекла (отрезки segs, точки экрана) — рисовать её поверх кромки незачем */
function shapeHoleOnEdge(segs,a,b){return (segs||[]).some(function(s){return [a,b].every(function(z){var f=shapeHoleFoot(s,z);return Math.hypot(f[0]-z[0],f[1]-z[1])<1;});});}
function shapeHoleById(s,id){return (s.H||[]).filter(function(q){return q.id===id;})[0]||null;}
function shapeHoleNeeds(s,h,id,seen){seen=seen||{};if(!h||seen[h.id])return false;seen[h.id]=1;
  return shapeHoleDims(h).some(function(d){return d.t==='h'&&(d.r===id||shapeHoleNeeds(s,shapeHoleById(s,d.r),id,seen));});}
/* Новый размер к отверстию h от его места сейчас: отверстие не двигается. */
function shapeHoleDimAdd(s,h,ref){
  var d={t:ref.t,r:ref.r||'',w:ref.w,v:0,g:1};if(ref.a)d.a=ref.a;
  if(d.t==='h'&&d.r===h.id)return {err:'Pick another point'};
  if(d.t==='h'&&shapeHoleNeeds(s,shapeHoleById(s,d.r),h.id))return {err:'That hole is measured from this one',over:true};
  var c=shapeHoleCon(s,d);if(!c)return {err:d.t==='e'?'Pick a straight side':'Pick another point'};
  var ds=shapeHoleDims(h),bad=ds.filter(function(q){return shapeHoleBad(s,q);});
  if(ds.length>=2&&!bad.length)return {err:'This hole has 2 sizes, remove one first',over:true};
  var keep=ds.filter(function(q){return bad.indexOf(q)<0||q!==bad[0];}).slice(0,1);if(ds.length<2)keep=ds.slice();
  if(c.a&&keep.some(function(q){var o=shapeHoleCon(s,q);return o&&o.a&&Math.abs(o.a.x*c.a.y-o.a.y*c.a.x)<1e-6*Math.hypot(o.a.x,o.a.y)*Math.hypot(c.a.x,c.a.y);}))
    return {err:'Both sizes go the same way, pick another side or direction',over:true};
  var m=shapeHoleMeasure(s,d,h);d.v=Math.abs(m);d.g=m<0?-1:1;h.dims=keep.concat([d]);return {dim:d};}
/* Справочный размер (Driven во Fusion): показывает число, отверстие не двигает. До 6 у отверстия. */
function shapeHoleRefAdd(s,h,ref){
  var d={t:ref.t,r:ref.r||'',w:ref.w};if(ref.a)d.a=ref.a;
  if(!shapeHoleCon(s,d)||(d.t==='h'&&d.r===h.id))return {err:d.t==='e'?'Pick a straight side':'Pick another point'};
  var key=function(q){return [q.t,q.r,q.w,q.a||''].join('|');};
  if(shapeHoleRefs(h).concat(shapeHoleDims(h)).some(function(q){return key(q)===key(d);}))return {err:'This size is already there'};
  if(shapeHoleRefs(h).length>=6)return {err:'Too many sizes'};
  h.refs=shapeHoleRefs(h).concat([d]);return {dim:d};}
function shapeHoleCross(a1,c1,a2,c2){var den=a1.x*a2.y-a1.y*a2.x;if(Math.abs(den)<1e-12)return null;return {x:(c1*a2.y-c2*a1.y)/den,y:(a1.x*c2-a2.x*c1)/den};}
function shapeHoleLineCircle(c,Q,r,P){var a=c.a,n=Math.hypot(a.x,a.y),dd=(c.c-(a.x*Q.x+a.y*Q.y))/n,u={x:a.x/n,y:a.y/n},t={x:-u.y,y:u.x};
  if(Math.abs(dd)>r+1e-9)return null;var h=Math.sqrt(Math.max(0,r*r-dd*dd)),b={x:Q.x+u.x*dd,y:Q.y+u.y*dd},p1={x:b.x+t.x*h,y:b.y+t.y*h},p2={x:b.x-t.x*h,y:b.y-t.y*h};
  return Math.hypot(p1.x-P.x,p1.y-P.y)<=Math.hypot(p2.x-P.x,p2.y-P.y)?p1:p2;}
function shapeHoleCircles(Q1,r1,Q2,r2,P){var dx=Q2.x-Q1.x,dy=Q2.y-Q1.y,D=Math.hypot(dx,dy);if(D<1e-9||D>r1+r2+1e-9||D<Math.abs(r1-r2)-1e-9)return null;
  var a=(r1*r1-r2*r2+D*D)/(2*D),h=Math.sqrt(Math.max(0,r1*r1-a*a)),b={x:Q1.x+dx*a/D,y:Q1.y+dy*a/D},p1={x:b.x-dy*h/D,y:b.y+dx*h/D},p2={x:b.x+dy*h/D,y:b.y-dx*h/D};
  return Math.hypot(p1.x-P.x,p1.y-P.y)<=Math.hypot(p2.x-P.x,p2.y-P.y)?p1:p2;}
function shapeHolePlace(s,h){
  var C=shapeHoleDims(h).map(function(d){var c=shapeHoleCon(s,d);if(c&&c.a)c.c=c.c0+d.g*d.v;if(c&&c.Q)c.r=d.v;return c;}).filter(Boolean),P={x:h.x,y:h.y},q=null;
  var L=C.filter(function(c){return c.a;}),R=C.filter(function(c){return c.Q;});
  if(L.length===2)q=shapeHoleCross(L[0].a,L[0].c,L[1].a,L[1].c);
  else if(L.length===1&&R.length===1)q=shapeHoleLineCircle(L[0],R[0].Q,R[0].r,P);
  else if(R.length===2)q=shapeHoleCircles(R[0].Q,R[0].r,R[1].Q,R[1].r,P);
  if(!q&&L.length){var c=L[0],t=(c.c-(c.a.x*P.x+c.a.y*P.y))/(c.a.x*c.k.x+c.a.y*c.k.y);q={x:P.x+c.k.x*t,y:P.y+c.k.y*t};}
  else if(!q&&R.length){var o=R[0],z=Math.hypot(P.x-o.Q.x,P.y-o.Q.y)||1,ux=z>1e-9?(P.x-o.Q.x)/z:1,uy=z>1e-9?(P.y-o.Q.y)/z:0;q={x:o.Q.x+ux*o.r,y:o.Q.y+uy*o.r};}
  if(q&&isFinite(q.x)&&isFinite(q.y)){h.x=+q.x.toFixed(6);h.y=+q.y.toFixed(6);}}
/* Все отверстия по размерам: сначала те, что не мерят от других отверстий. */
function shapeHolesSolve(s){var H=s.H||[],done={},left=H.slice(),n=0;
  while(left.length&&n++<=H.length){left=left.filter(function(h){
    if(shapeHoleDims(h).some(function(d){return d.t==='h'&&!done[d.r]&&shapeHoleById(s,d.r);}))return true;
    shapeHolePlace(s,h);done[h.id]=1;return false;});}
  return s;}
/* Копии шагом: dir {w:'a', a: сторона} | {w:'x'} | {w:'y'}; step со знаком. */
function shapeHoleCopies(s,h,step,count,dir,newId){
  var D=dir.w==='x'?{x:1,y:0}:dir.w==='y'?{x:0,y:1}:(shapeHoleLine(s,dir.a)||{}).u;if(!D||!(count>=1&&count<=50)||!(Math.abs(step)>=1/64))return {err:'Nothing to copy'};
  var across=shapeHoleDims(h).filter(function(d){var c=shapeHoleCon(s,d);return c&&c.a&&Math.abs(c.a.x*D.x+c.a.y*D.y)<1e-9*Math.hypot(c.a.x,c.a.y);})[0];
  var out=[],prev=h;
  for(var k=1;k<=count;k++){var n={id:newId(),x:+(prev.x+D.x*step).toFixed(6),y:+(prev.y+D.y*step).toFixed(6),d:h.d,dims:[]};
    var along={t:'h',r:prev.id,w:dir.w==='a'?'a':dir.w,v:Math.abs(step),g:step<0?-1:1};if(dir.a)along.a=dir.a;
    var keep=across?JSON.parse(JSON.stringify(across)):dir.w==='a'?{t:'e',r:dir.a,w:'n',v:0,g:1}:{t:'h',r:prev.id,w:dir.w==='x'?'y':'x',v:0,g:1};
    if(keep.t==='e'){var m=shapeHoleMeasure(s,keep,n);keep.v=Math.abs(m);keep.g=m<0?-1:1;}
    n.dims=[keep,along];out.push(n);prev=n;}
  return {holes:out};}
