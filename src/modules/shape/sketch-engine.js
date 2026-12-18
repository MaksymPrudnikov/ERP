/* =====================================================================
   shape/sketch-engine
   Движок 2D sketch: точки, стороны и размеры → точный контур. Без экрана.
   IN : чертёж {P: точки, E: стороны, D: размеры, V: углы, R: справочные
        размеры, L: места подписей, n: счётчик id} — простой JSON
   OUT: ShapeSketch — решатель размеров (set, solve, conflict), правка
        (trim, extend, offset, merge, mirror), контур (graph, contour, facts)

   Размер — условие на точки; решатель (Левенберг–Марквардт) двигает
   свободные точки так, чтобы все условия сошлись. Введённый размер, который
   уже задан другими, не принимается молча: conflict() говорит, какими.
   Точка, поставленная на середину стороны, держится на ней: условие mid вместе с on
   (как во Fusion, владелец 18.12.2026); Break стороны его снимает.
   ===================================================================== */
const ShapeSketch=(function(){
 var SK={};
var TAU=Math.PI*2;
 SK.empty=function(){return {P:[],E:[],D:[],V:{},n:1};};
 SK.clone=function(s){return JSON.parse(JSON.stringify(s));};
 SK.pt=function(s,id){for(var i=0;i<s.P.length;i++)if(s.P[i].id===id)return s.P[i];return null;};
 SK.side=function(s,id){for(var i=0;i<s.E.length;i++)if(s.E[i].id===id)return s.E[i];return null;};
 SK.addPt=function(s,x,y){var p={id:'p'+(s.n++),x:x,y:y};s.P.push(p);return p;};
 SK.addSide=function(s,a,b,o){var e=Object.assign({id:'e'+(s.n++),a:a,b:b,t:'line'},o||{});s.E.push(e);return e;};
 SK.at=function(s,pid){return s.E.filter(function(e){return e.a===pid||e.b===pid;});};
 SK.uses=function(s,pid){return s.E.filter(function(e){return e.a===pid||e.b===pid||(e.via&&e.via.indexOf(pid)>=0);});};
 /* ---- curve of a side: at(t), t 0…1 from a to b ---- */
 SK.geo=function(s,e,plain){
  var a=SK.pt(s,e.a),b=SK.pt(s,e.b);
  if(e.t==='arc'){var c=Math.hypot(b.x-a.x,b.y-a.y);
   if(c>1e-9&&Math.abs(e.h)>1e-7){var h=e.h,R=(c*c/4+h*h)/(2*Math.abs(h)),sg=h>0?1:-1,nx=-(b.y-a.y)/c,ny=(b.x-a.x)/c,k=sg*(Math.abs(h)-R),cx=(a.x+b.x)/2+nx*k,cy=(a.y+b.y)/2+ny*k,t0=Math.atan2(a.y-cy,a.x-cx),sw=2*Math.asin(Math.min(1,c/2/R));if(Math.abs(h)>R)sw=TAU-sw;sw*=-sg;
    return {t:'arc',cx:cx,cy:cy,R:R,sg:sg,t0:t0,sw:sw,at:function(t){return [cx+R*Math.cos(t0+sw*t),cy+R*Math.sin(t0+sw*t)];}};}}
  if(e.t==='spl')return spline(s,e,plain);
  return {t:'line',at:function(t){return [a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t];}};
 };
 function tangentOf(s,e,w,skip){ /* direction a neighbour arrives with at point w */
  var f=SK.at(s,w).filter(function(x){return x!==e&&!x.c;})[0];if(!f)return null;var g=SK.geo(s,f,true),p,q;if(f.b===w){p=g.at(.999);q=g.at(1);}else{p=g.at(.001);q=g.at(0);}var l=Math.hypot(q[0]-p[0],q[1]-p[1])||1;return [(q[0]-p[0])/l,(q[1]-p[1])/l];
 }
 function cubic(u,v,d0,d1){ /* second derivatives; d0,d1 = end slopes or null (natural) */
  var n=u.length,A=[],B=[],C=[],D=[],i;for(i=0;i<n;i++){A.push(0);B.push(1);C.push(0);D.push(0);}
  for(i=1;i<n-1;i++){var h0=u[i]-u[i-1],h1=u[i+1]-u[i];A[i]=h0;B[i]=2*(h0+h1);C[i]=h1;D[i]=6*((v[i+1]-v[i])/h1-(v[i]-v[i-1])/h0);}
  if(d0!=null){var h=u[1]-u[0];B[0]=2*h;C[0]=h;D[0]=6*((v[1]-v[0])/h-d0);}
  if(d1!=null){var z=n-1,g=u[z]-u[z-1];A[z]=g;B[z]=2*g;D[z]=6*(d1-(v[z]-v[z-1])/g);}
  for(i=1;i<n;i++){var m=A[i]/B[i-1];B[i]-=m*C[i-1];D[i]-=m*D[i-1];}
  var M=[];M[n-1]=D[n-1]/B[n-1];for(i=n-2;i>=0;i--)M[i]=(D[i]-C[i]*M[i+1])/B[i];return M;
 }
 function spline(s,e,plain){
  var ids=[e.a].concat(e.via||[],[e.b]),P=ids.map(function(i){var p=SK.pt(s,i);return [p.x,p.y];}),closed=e.a===e.b,off=0;
  if(closed&&P.length>3){var core=P.slice(0,-1);off=core.length;P=core.concat(core,core,[core[0]]);}
  var u=[0],i;for(i=1;i<P.length;i++)u.push(u[i-1]+Math.max(1e-6,Math.sqrt(Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]))));
  var ta=null,tb=null;if(!closed&&!plain){if(e.sa&&(ta=tangentOf(s,e,e.a))){var q0=u[1]-u[0];ta=[ta[0]*q0,ta[1]*q0];}if(e.sb&&(tb=tangentOf(s,e,e.b))){var q1=u[u.length-1]-u[u.length-2];tb=[-tb[0]*q1,-tb[1]*q1];}}
  var xs=P.map(function(p){return p[0];}),ys=P.map(function(p){return p[1];}),Mx=cubic(u,xs,ta&&ta[0],tb&&tb[0]),My=cubic(u,ys,ta&&ta[1],tb&&tb[1]),U0=closed&&off?u[off]:0,U1=closed&&off?u[off*2]:u[u.length-1];
  function ev(v,M,x){var k=0;while(k<u.length-2&&x>u[k+1])k++;var h=u[k+1]-u[k],A=(u[k+1]-x)/h,B=(x-u[k])/h;return A*v[k]+B*v[k+1]+((A*A*A-A)*M[k]+(B*B*B-B)*M[k+1])*h*h/6;}
  return {t:'spl',n:ids.length,at:function(t){var x=U0+(U1-U0)*t;return [ev(xs,Mx,x),ev(ys,My,x)];}};
 }
 /* nearest place on a side: t (line and arc may run past the ends) and signed distance, + on the left of a→b */
 SK.project=function(s,e,x,y){
  var g=SK.geo(s,e),a=SK.pt(s,e.a),b=SK.pt(s,e.b);
  if(g.t==='line'){var dx=b.x-a.x,dy=b.y-a.y,L=Math.hypot(dx,dy)||1e-9;return {t:((x-a.x)*dx+(y-a.y)*dy)/(L*L),d:(dx*(y-a.y)-dy*(x-a.x))/L};}
  if(g.t==='arc'){var r=Math.hypot(x-g.cx,y-g.cy),th=wrap(Math.atan2(y-g.cy,x-g.cx)-g.t0);if(g.sw<0)th=-th;var W=Math.abs(g.sw);if(th<0&&TAU+th-W<-th)th+=TAU;return {t:th/W,d:g.sg>0?r-g.R:g.R-r};}
  var N=24*g.n,bt=0,bd=1e18,i,p,z;for(i=0;i<=N;i++){p=g.at(i/N);z=(p[0]-x)*(p[0]-x)+(p[1]-y)*(p[1]-y);if(z<bd){bd=z;bt=i/N;}}
  var lo=Math.max(0,bt-1/N),hi=Math.min(1,bt+1/N);for(i=0;i<40;i++){var m1=lo+(hi-lo)*.382,m2=lo+(hi-lo)*.618,p1=g.at(m1),p2=g.at(m2);if(Math.hypot(p1[0]-x,p1[1]-y)<Math.hypot(p2[0]-x,p2[1]-y))hi=m2;else lo=m1;}
  bt=(lo+hi)/2;p=g.at(bt);var q0=g.at(Math.max(0,bt-.002)),q1=g.at(Math.min(1,bt+.002)),tl=Math.hypot(q1[0]-q0[0],q1[1]-q0[1])||1;return {t:bt,d:((q1[0]-q0[0])*(y-p[1])-(q1[1]-q0[1])*(x-p[0]))/tl};
 };
 SK.other=function(e,pid){return e.a===pid?e.b:e.a;};
 /* numbers: 88 1/8 · 88-1/8 · 88.125 · 2238.4mm · -1/16 */
 SK.parse=function(t){
  t=String(t==null?'':t).trim().toLowerCase().replace(/[½¼¾⅛⅜⅝⅞]/g,function(c){return ' '+{'½':'1/2','¼':'1/4','¾':'3/4','⅛':'1/8','⅜':'3/8','⅝':'5/8','⅞':'7/8'}[c];}).replace(/[″”"°()→←↑↓]/g,'').trim();if(!t)return NaN;
  var ft=t.match(/^(\d+)\s*['’′]\s*(.*)$/);if(ft){var rest=ft[2]===''?0:SK.parse(ft[2]);return ft[1]*12+rest;}
  var sg=1;if(t[0]==='-'){sg=-1;t=t.slice(1).trim();}else if(t[0]==='+')t=t.slice(1).trim();
  var mm=/mm$/.test(t);if(mm)t=t.replace(/mm$/,'').trim();t=t.replace(',','.');
  var m=t.match(/^(\d+(?:\.\d+)?)[\s-]+(\d+)\s*\/\s*(\d+)$/),v;
  if(m&&!/^(2|4|8|16|32|64)$/.test(m[3]))return NaN;if(m)v=+m[1]+m[2]/m[3];else if((m=t.match(/^(\d+)\s*\/\s*(2|4|8|16|32|64)$/)))v=m[1]/m[2];else if(/^\d*\.?\d+$/.test(t)||/^\d+\.$/.test(t))v=parseFloat(t);else return NaN;
  if(!isFinite(v))return NaN;return sg*(mm?v/25.4:v);
 };
 /* a size as it is: sixteenths, 1/32 and 1/64 when it falls on them; a set size off them — to 1/10000 */
 SK.num=function(v,set){
  var a=Math.abs(v),i,d;for(i=0;i<3;i++){d=[16,32,64][i];var n=Math.round(a*d);if(Math.abs(n/d-a)<1e-4){if(d===16)return SK.frac(v);var w=Math.floor(n/d),r=n-w*d;while(r%2===0&&r){r/=2;d/=2;}return (v<0?'-':'')+(w?w+' ':'')+r+'/'+d;}}
  return set?(v<0?'-':'')+String(+a.toFixed(4)):SK.frac(v);
 };
 SK.frac=function(v){var neg=v<0;v=Math.abs(v);var w=Math.floor(v+1e-9),n=Math.round((v-w)*16);if(n===16){w++;n=0;}var d=16;while(n&&n%2===0){n/=2;d/=2;}var t=n?(w?w+' ':'')+n+'/'+d:String(w);return (neg&&t!=='0'?'-':'')+t;};
 function wrap(a){while(a>Math.PI)a-=TAU;while(a<=-Math.PI)a+=TAU;return a;}
 /* direction of side e leaving point w (straight chord) */
 SK.dir=function(s,e,w){var p=SK.pt(s,w===e.b?e.b:e.a),q=SK.pt(s,w===e.b?e.a:e.b);return Math.atan2(q.y-p.y,q.x-p.x);};
 /* ---- measured value of a dimension ---- */
 SK.measure=function(s,d){
  var e,a,b;
  switch(d.k){
   case 'len':e=SK.side(s,d.e);a=SK.pt(s,e.a);b=SK.pt(s,e.b);return Math.hypot(b.x-a.x,b.y-a.y);
   case 'run':e=SK.side(s,d.e);a=SK.pt(s,e.a);b=SK.pt(s,e.b);return Math.abs(d.ax==='h'?b.x-a.x:b.y-a.y);
   case 'out':e=SK.side(s,d.e);a=SK.pt(s,e.a);b=SK.pt(s,e.b);return d.ax==='h'?b.y-a.y:b.x-a.x;
   case 'dx':return SK.pt(s,d.q).x-SK.pt(s,d.p).x;
   case 'dy':return SK.pt(s,d.q).y-SK.pt(s,d.p).y;
   case 'dist':a=SK.pt(s,d.p);b=SK.pt(s,d.q);return Math.hypot(b.x-a.x,b.y-a.y);
   case 'pl':case 'on':var p=SK.pt(s,d.p);return SK.project(s,SK.side(s,d.e),p.x,p.y).d;
   /* mid: точка на середине стороны (как во Fusion, 18.12.2026): у прямой — сдвиг вдоль неё от середины; «на линии» держит 'on' */
   case 'mid':e=SK.side(s,d.e);var mq=SK.pt(s,d.p),mg=SK.geo(s,e);if(mg.t==='line'){a=SK.pt(s,e.a);b=SK.pt(s,e.b);var ml=Math.hypot(b.x-a.x,b.y-a.y)||1;return ((mq.x-(a.x+b.x)/2)*(b.x-a.x)+(mq.y-(a.y+b.y)/2)*(b.y-a.y))/ml;}var mm=mg.at(.5);return Math.hypot(mq.x-mm[0],mq.y-mm[1]);
   case 'pm':var mp=SK.geo(s,SK.side(s,d.f)).at(.5);return SK.project(s,SK.side(s,d.e),mp[0],mp[1]).d;
   case 'ang':var t=(SK.dir(s,SK.side(s,d.f),d.w)+(d.rf?Math.PI:0)-SK.dir(s,SK.side(s,d.e),d.w)-(d.re?Math.PI:0))%TAU;t=(t+TAU*2)%TAU;return t*180/Math.PI;
   case 'inc':return ((SK.dir(s,SK.side(s,d.e),'')*180/Math.PI)%360+360)%360;
   case 'ov':var og=SK.geo(s,SK.side(s,d.f));if(og.t!=='arc')return NaN;var oe=SK.side(s,d.e),c0=SK.project(s,oe,og.cx,og.cy).d,om=og.at(.5),c1=SK.project(s,oe,om[0],om[1]).d;return c0+(c1<c0?-1:1)*og.R;
   case 'par':return Math.sin(SK.dir(s,SK.side(s,d.f),'')-SK.dir(s,SK.side(s,d.e),''))*24;
   case 'rise':return Math.abs(SK.side(s,d.e).h);
   case 'rad':e=SK.side(s,d.e);a=SK.pt(s,e.a);b=SK.pt(s,e.b);var c=Math.hypot(b.x-a.x,b.y-a.y),h=Math.abs(e.h)||1e-9;return (c*c/4+h*h)/(2*h);
  }
 };
 function residual(s,d,v){
  if(d.k==='ang'||d.k==='inc')return wrap((SK.measure(s,d)-v)*Math.PI/180)*24;
  return SK.measure(s,d)-v;
 }
 /* ---- variables; a locked side keeps its place whatever else changes ---- */
 SK.lockedPts=function(s){var o={};s.E.forEach(function(e){if(e.lock)[e.a,e.b].concat(e.via||[]).forEach(function(i){o[i]=1;});});return o;};
 function vars(s,fixed){
  var out=[],lk=SK.lockedPts(s);s.P.forEach(function(p,i){if((i===0&&!fixed)||lk[p.id])return;if(fixed&&p.id===fixed)return;out.push([p,'x'],[p,'y']);});
  s.E.forEach(function(e){if(e.t==='arc'&&!e.lock)out.push([e,'h']);});return out;
 }
 /* what a size stands on; the rest of the row is zero. A smooth spline end looks at its neighbour */
 function holds(s,d){
  var o={},all=false;[d.e,d.f].forEach(function(id){var e=id&&SK.side(s,id);if(!e)return;if(e.sa||e.sb)all=true;[e.id,e.a,e.b].concat(e.via||[]).forEach(function(i){o[i]=1;});});
  if(d.p)o[d.p]=1;if(d.q)o[d.q]=1;return all?null:o;
 }
 function jac(s,D,X){
  return D.map(function(d){var on=holds(s,d);return X.map(function(v){
   if(on&&!on[v[0].id])return 0;
   var o=v[0][v[1]],h=1e-5;v[0][v[1]]=o+h;var a=residual(s,d,d.v);v[0][v[1]]=o-h;var b=residual(s,d,d.v);v[0][v[1]]=o;return (a-b)/(2*h);
  });});
 }
 function norm2(f){return f.reduce(function(q,v){return q+v*v;},0);}
 /* Levenberg–Marquardt; minimum-norm step, so what is free moves the least */
 SK.lm=function(s,D,X,maxIt){
  var n=X.length;if(!n||!D.length)return Math.sqrt(norm2(D.map(function(d){return residual(s,d,d.v);})));
  var J=null,lam=1e-6,f=D.map(function(d){return residual(s,d,d.v);}),c=norm2(f);
  for(var it=0;it<(maxIt||80)&&c>1e-22;it++){
   if(!J)J=jac(s,D,X);var m=D.length,A=[],i,j,k,r,q;
   /* (J Jt + lam I) y = -f ; dx = Jt y */
   for(r=0;r<m;r++){A.push([]);for(q=0;q<m;q++){var t=0;for(k=0;k<n;k++)t+=J[r][k]*J[q][k];A[r].push(t+(r===q?lam:0));}A[r].push(-f[r]);}
   for(i=0;i<m;i++){var mx=i;for(r=i+1;r<m;r++)if(Math.abs(A[r][i])>Math.abs(A[mx][i]))mx=r;var tmp=A[i];A[i]=A[mx];A[mx]=tmp;if(Math.abs(A[i][i])<1e-18)continue;
    for(r=0;r<m;r++)if(r!==i){var z=A[r][i]/A[i][i];if(z)for(q=i;q<=m;q++)A[r][q]-=z*A[i][q];}}
   var y=A.map(function(row,i){return Math.abs(row[i])<1e-18?0:row[m]/row[i];}),dx=X.map(function(_,k){var t=0;for(var r=0;r<m;r++)t+=J[r][k]*y[r];return t;});
   var sv=X.map(function(v){return v[0][v[1]];});X.forEach(function(v,k){v[0][v[1]]+=dx[k];});
   var f2=D.map(function(d){return residual(s,d,d.v);}),c2=norm2(f2);
   if(c2<c){f=f2;c=c2;J=null;lam=Math.max(lam/8,1e-12);}else{X.forEach(function(v,k){v[0][v[1]]=sv[k];});lam*=10;if(lam>1e8)break;}
  }
  return Math.sqrt(c);
 };
 SK.solve=function(s){return SK.lm(s,s.D,vars(s));};
 /* rank, what may still move */
 SK.state=function(s){
  var X=vars(s),J=jac(s,s.D,X),n=X.length,M=J.map(function(r){return r.slice();}),piv=[],rank=0,q,r,z;
  for(q=0;q<n&&rank<M.length;q++){var mx=rank;for(r=rank;r<M.length;r++)if(Math.abs(M[r][q])>Math.abs(M[mx][q]))mx=r;if(!M[mx]||Math.abs(M[mx][q])<1e-6)continue;
   var t=M[rank];M[rank]=M[mx];M[mx]=t;var k=M[rank][q];for(z=0;z<n;z++)M[rank][z]/=k;
   for(r=0;r<M.length;r++)if(r!==rank&&Math.abs(M[r][q])>1e-12){var g=M[r][q];for(z=0;z<n;z++)M[r][z]-=g*M[rank][z];}
   piv.push(q);rank++;}
  var free={};for(q=0;q<n;q++)if(piv.indexOf(q)<0){mark(q);for(r=0;r<rank;r++)if(Math.abs(M[r][q])>1e-6)mark(piv[r]);}
  function mark(i){free[X[i][0].id]=1;}
  return {dof:n-rank,free:free};
 };
 /* which existing dimensions already decide candidate d (empty = it is free to add) */
 SK.conflict=function(s,d){
  var X=vars(s),n=X.length,row=jac(s,[Object.assign({},d,{v:SK.measure(s,d)})],X)[0],J=jac(s,s.D,X),m=J.length;
  if(!m)return [];
  /* least squares  Jt y = row */
  var A=[],i,j,k,r,q;for(i=0;i<m;i++){A.push([]);for(j=0;j<m;j++){var t=0;for(k=0;k<n;k++)t+=J[i][k]*J[j][k];A[i].push(t+(i===j?1e-11:0));}var u=0;for(k=0;k<n;k++)u+=J[i][k]*row[k];A[i].push(u);}
  for(i=0;i<m;i++){var mx=i;for(r=i+1;r<m;r++)if(Math.abs(A[r][i])>Math.abs(A[mx][i]))mx=r;var tmp=A[i];A[i]=A[mx];A[mx]=tmp;for(r=0;r<m;r++)if(r!==i){var z=A[r][i]/A[i][i];for(q=i;q<=m;q++)A[r][q]-=z*A[i][q];}}
  var y=A.map(function(w,i){return w[m]/w[i];}),err=0,ln=0;for(k=0;k<n;k++){var s2=0;for(i=0;i<m;i++)s2+=J[i][k]*y[i];err+=(s2-row[k])*(s2-row[k]);ln+=row[k]*row[k];}
  if(ln<1e-14)return s.D.slice(0,0);
  if(err/ln>1e-7)return [];
  return s.D.filter(function(_,i){return Math.abs(y[i])>1e-4;});
 };
 SK.same=function(a,b){return a.k===b.k&&(a.k!=='run'||a.ax===b.ax)&&(a.e||'')===(b.e||'')&&(a.f||'')===(b.f||'')&&(a.w||'')===(b.w||'')&&(a.p||'')===(b.p||'')&&(a.q||'')===(b.q||'');};
 SK.find=function(s,d){for(var i=0;i<s.D.length;i++)if(SK.same(s.D[i],d))return s.D[i];return null;};
 /* set a dimension. Returns {ok} | {conflict:[…]} | {fail:true}; geometry untouched unless ok */
 SK.set=function(s,d,v){
  var keep=SK.clone(s),ex=SK.find(s,d);
  if(!ex){var c=SK.conflict(s,d);if(c.length&&Math.abs(SK.measure(s,d)-v)>1e-6)return {conflict:c};if(c.length)return {same:true};
   ex=Object.assign({},d,{v:SK.measure(s,d)});if(!ex.id)ex.id='d'+(s.n++);s.D.push(ex);}
  if(ex.ax!=null&&d.ax)ex.ax=d.ax;
  var grp=ex.g?s.D.filter(function(q){return q.g===ex.g;}):[ex],fr=grp.map(function(q){return q.v;}),sgn=grp.map(function(q){return q.v<0?-1:1;}),err=0;
  if(d.k==='inc'){fr[0]=v-((v-SK.measure(s,ex)+540)%360+360)%360+180;}
  var to=grp.map(function(q,j){return q===ex?v:sgn[j]*Math.abs(v);}),xs=s.P.map(function(p){return p.x;}),ys=s.P.map(function(p){return p.y;});
  function put(k){grp.forEach(function(q,j){q.v=fr[j]+(to[j]-fr[j])*k;});}
  /* small steps keep the figure on the side it was drawn on: each within 4 % of the figure or 5°, up to 12 */
  var one=d.k==='ang'||d.k==='inc'?5:.04*Math.max(1,Math.max.apply(null,xs)-Math.min.apply(null,xs),Math.max.apply(null,ys)-Math.min.apply(null,ys)),
   N=Math.max(1,Math.min(12,Math.ceil(Math.max.apply(null,to.map(function(t,j){return Math.abs(t-fr[j]);}))/one)));
  for(var i=1;i<=N;i++){put(i/N);err=SK.solve(s);}
  put(1);err=SK.solve(s);
  if(err>1e-6){restore(s,keep);return {fail:true};}
  return {ok:true};
 };
 function restore(s,k){s.R=k.R;s.L=k.L;s.P=k.P;s.E=k.E;s.D=k.D;s.V=k.V;s.n=k.n;}
 SK.restore=restore;
/* move several points at once: {id:[x,y]}; what is fixed by sizes stays */
 SK.drag=function(s,to){
  var keep=SK.clone(s),lk=SK.lockedPts(s),ids=Object.keys(to).filter(function(i){return !lk[i];});ids.forEach(function(i){var p=SK.pt(s,i);p.x=to[i][0];p.y=to[i][1];});
  var X=vars(s).filter(function(v){return ids.indexOf(v[0].id)<0;}),err=SK.lm(s,s.D,X,20);
  if(err>1e-7)err=SK.lm(s,s.D,vars(s),40);
  if(err>1e-6){restore(s,keep);return false;}return true;
 };
 /* a constraint kept even when the sizes already give it */
 SK.put=function(s,d){if(!SK.find(s,d))s.D.push(Object.assign({id:'d'+(s.n++),v:0},d));};
 /* point p becomes point q (they already stand together) */
 SK.merge=function(s,p,q){
  if(s.P[0].id===p||(s.P[0].id!==q&&SK.lockedPts(s)[p])){var z=p;p=q;q=z;}
  s.E.forEach(function(e){if(e.a===p)e.a=q;if(e.b===p)e.b=q;if(e.via)e.via=e.via.map(function(i){return i===p?q:i;}).filter(function(i){return i!==e.a&&i!==e.b;});if(e.off)e.off=e.off.map(function(o){return o.map(function(i){return i===p?q:i;});}).filter(function(o){return o[0]!==o[1];});});
  s.D.concat(s.R||[]).forEach(function(d){['p','q','w'].forEach(function(k){if(d[k]===p)d[k]=q;});});
  if(s.V[p]&&!s.V[q])s.V[q]=s.V[p];delete s.V[p];
  s.P=s.P.filter(function(x){return x.id!==p;});
  s.E=s.E.filter(function(e){return e.a!==e.b||(e.t==='spl'&&e.via&&e.via.length>1);});
  var seen=[];s.D=s.D.filter(function(d){if(d.p&&d.q&&d.p===d.q)return false;if(d.k==='on'||d.k==='mid'){var e=SK.side(s,d.e);if(!e||e.a===d.p||e.b===d.p)return false;}if(seen.some(function(z){return SK.same(z,d);}))return false;seen.push(d);return true;});
  SK.tidy(s);
 };
 /* ---- removing ---- */
 function dimUses(d,id){return d.e===id||d.f===id||d.p===id||d.q===id||d.w===id;}
 SK.dropSide=function(s,id){s.E=s.E.filter(function(e){return e.id!==id;});s.D=s.D.filter(function(d){return !dimUses(d,id);});tidy(s);};
 SK.dropPt=function(s,id){
  if(!SK.pt(s,id))return;s.E.forEach(function(e){if(e.via)e.via=e.via.filter(function(i){return i!==id;});});
  var es=SK.at(s,id).filter(function(e){return e.a!==e.b;});SK.at(s,id).filter(function(e){return e.a===e.b;}).forEach(function(e){SK.dropSide(s,e.id);});
  if(es.length===2){var a=SK.other(es[0],id),b=SK.other(es[1],id);es.forEach(function(e){s.E=s.E.filter(function(x){return x!==e;});s.D=s.D.filter(function(d){return !dimUses(d,e.id);});});
   if(a!==b&&!s.E.some(function(e){return (e.a===a&&e.b===b)||(e.a===b&&e.b===a);}))SK.addSide(s,a,b);}
  else es.forEach(function(e){SK.dropSide(s,e.id);});
  s.D=s.D.filter(function(d){return !dimUses(d,id);});s.P=s.P.filter(function(p){return p.id!==id;});delete s.V[id];tidy(s);
 };
 function tidy(s){
  var eid={};s.E.forEach(function(e){eid[e.id]=1;});
  s.D=s.D.filter(function(d){return (!d.e||eid[d.e])&&(!d.f||eid[d.f]);});
  s.P=s.P.filter(function(p){return SK.uses(s,p.id).length||s.D.filter(function(d){return d.k==='on'&&d.p===p.id;}).length>1;});
  var ids={};s.P.forEach(function(p){ids[p.id]=1;});
  s.D=s.D.filter(function(d){return (!d.p||ids[d.p])&&(!d.q||ids[d.q])&&(!d.w||ids[d.w]);});
  s.E.forEach(function(e){if(e.off){e.off=e.off.filter(function(o){return ids[o[0]]&&ids[o[1]];});if(!e.off.length)delete e.off;}});
  if(s.R)s.R=s.R.filter(function(d){return (!d.e||eid[d.e])&&(!d.p||ids[d.p])&&(!d.q||ids[d.q])&&!(d.p&&d.p===d.q);});
  Object.keys(s.V).forEach(function(k){if(!ids[k])delete s.V[k];});}
 SK.tidy=tidy;
 SK.split=function(s,id,t){
  var e=SK.side(s,id);if(!e||e.t!=='line')return null;var a=SK.pt(s,e.a),b=SK.pt(s,e.b),m=SK.addPt(s,a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t);
  var L=s.D.filter(function(d){return d.k==='len'&&d.e===id;})[0],O=s.D.filter(function(d){return d.k==='out'&&d.e===id;})[0],bid=e.b;
  var i=s.E.indexOf(e),f={id:'e'+(s.n++),a:m.id,b:bid,t:'line'};e.b=m.id;s.E.splice(i+1,0,f);
  var gs=SK.geo(s,{t:'line',a:e.a,b:bid});s.D=s.D.filter(function(d){return d!==L&&d!==O&&!(d.k==='mid'&&d.e===id);});s.D.forEach(function(d){if(d.k==='on'&&d.e===id&&d.p!==m.id){var pp=SK.pt(s,d.p),aa=a,bb=b,ll=Math.pow(bb.x-aa.x,2)+Math.pow(bb.y-aa.y,2),tt=((pp.x-aa.x)*(bb.x-aa.x)+(pp.y-aa.y)*(bb.y-aa.y))/ll;if(tt>t)d.e=f.id;}});delete e.off;
  s.D.forEach(function(d){if(d.k==='ang'&&d.w===bid){if(d.e===id)d.e=f.id;if(d.f===id)d.f=f.id;}});
  if(L)s.D.push({id:'d'+(s.n++),k:'dist',p:e.a,q:bid,v:L.v});
  s.D=s.D.filter(function(d){return !(d.k==='inc'&&d.e===id);});if(O)s.D.push(Object.assign({id:'d'+(s.n++),k:O.ax==='h'?'dy':'dx',p:e.a,q:bid,v:O.v},Math.abs(O.v)<1e-9?{hid:1}:null));
  return m;
 };
 SK.mirror=function(s){
  if(!s.P.length)return;var x0=Math.min.apply(null,s.P.map(function(p){return p.x;})),x1=Math.max.apply(null,s.P.map(function(p){return p.x;}));
  s.P.forEach(function(p){p.x=x0+x1-p.x;});s.E.forEach(function(e){if(e.t==='arc')e.h=-e.h;});
  s.D.forEach(function(d){if(d.k==='dx'||(d.k==='out'&&d.ax==='v')||d.k==='pl'||d.k==='pm')d.v=-d.v;if(d.k==='ov')d.v=-d.v;if(d.k==='ang')d.v=360-d.v;if(d.k==='inc')d.v=(540-d.v)%360;});Object.keys(s.V).forEach(function(k){var f=s.V[k];if(f.c1&&!f.e1){var z=f.c1;f.c1=f.c2;f.c2=z;}});SK.solve(s);
 };
 /* ---- contour ---- */
 /* a side is whole; points that touch it divide it into pieces, trimmed pieces are 'off' */
 SK.nodes=function(s,e){var N=s.D.filter(function(d){return d.k==='on'&&d.e===e.id;}).map(function(d){var p=SK.pt(s,d.p);return {id:d.p,t:SK.project(s,e,p.x,p.y).t};}).filter(function(n){return n.t>1e-6&&n.t<1-1e-6;}).sort(function(a,b){return a.t-b.t;});return [{id:e.a,t:0}].concat(N,[{id:e.b,t:1}]);};
 SK.segs=function(s,e){
  var N=SK.nodes(s,e),off=(e.off||[]).map(function(o){var r=o.map(function(i,k){var n=N.filter(function(z){return z.id===i;});return n.length?n[k?n.length-1:0].t:null;});return r[0]==null||r[1]==null?null:[Math.min(r[0],r[1]),Math.max(r[0],r[1])];}).filter(Boolean),out=[];
  for(var i=0;i<N.length-1;i++){var m=(N[i].t+N[i+1].t)/2;out.push({e:e,from:N[i].id,to:N[i+1].id,t0:N[i].t,t1:N[i+1].t,off:off.some(function(o){return m>o[0]&&m<o[1];}),whole:N.length===2});}
  return out;
 };
 function rev(o){return Object.assign({},o,{from:o.to,to:o.from,t0:o.t1,t1:o.t0});}
 SK.graph=function(s){
  var all=[],deg={};s.E.forEach(function(e){if(e.c)return;SK.segs(s,e).forEach(function(g){if(!g.off)all.push(g);});});
  function count(L){var d={};L.forEach(function(g){d[g.from]=(d[g.from]||0)+1;d[g.to]=(d[g.to]||0)+1;});return d;}
  deg=count(all);var ends=Object.keys(deg).filter(function(k){return deg[k]===1;}),live=all.slice(),tails=[],cut;
  do{cut=false;var d=count(live);live=live.filter(function(g){if(d[g.from]===1||d[g.to]===1){tails.push(g);cut=true;return false;}return true;});}while(cut);
  var dl=count(live),branch=Object.keys(dl).some(function(k){return dl[k]>2;}),loops=[];
  if(!branch){var used=[];live.forEach(function(g0){if(used.indexOf(g0)>=0)return;var L=[g0],cur=g0.to;used.push(g0);while(cur!==g0.from){var nx=live.filter(function(g){return used.indexOf(g)<0&&(g.from===cur||g.to===cur);})[0];if(!nx)break;used.push(nx);var o=nx.from===cur?nx:rev(nx);L.push(o);cur=o.to;}
   if(cur!==g0.from)return;var pts=[],ar=0;L.forEach(function(o){pts=pts.concat(SK.segPts(s,o,24).slice(0,-1));});pts.forEach(function(p,i){var q=pts[(i+1)%pts.length];ar+=p[0]*q[1]-q[0]*p[1];});
   if(ar<0)L=L.slice().reverse().map(rev);if(Math.abs(ar)>1e-6)loops.push({L:L,area:Math.abs(ar)});});}
  loops.forEach(function(z){var Q=[];z.L.forEach(function(o){var l=Q[Q.length-1];if(l&&l.e===o.e&&Math.abs(l.t1-o.t0)<1e-9)Q[Q.length-1]=Object.assign({},l,{to:o.to,t1:o.t1});else Q.push(o);});if(Q.length>1&&Q[0].e===Q[Q.length-1].e&&Math.abs(Q[Q.length-1].t1-Q[0].t0)<1e-9){var la=Q.pop();Q[0]=Object.assign({},Q[0],{from:la.from,t0:la.t0});}z.L=Q;});
  loops.sort(function(a,b){return b.area-a.area;});var L=loops.length?loops[0].L:null;
  if(L){var i0=0;L.forEach(function(o,i){if(o.from===s.P[0].id)i0=i;});L=L.slice(i0).concat(L.slice(0,i0));}
  return {all:all,live:live,tails:tails,ends:ends,branch:branch,loops:loops,loop:L};
 };
 SK.loop=function(s){return SK.graph(s).loop;};
 /* outside outline while extra lines still divide the figure */
 SK.outer=function(s,G){
  G=G||SK.graph(s);if(G.loop)return G.loop;if(!G.live.length)return null;
  var H=[];G.live.forEach(function(g){[g,rev(g)].forEach(function(o){var c=SK.geo(s,o.e),p=c.at(o.t0),q=c.at(o.t0+(o.t1-o.t0)*.002);H.push({o:o,a:Math.atan2(q[1]-p[1],q[0]-p[0])});});});
  var st=H[0].o.from;H.forEach(function(h){var a=SK.pt(s,h.o.from),b=SK.pt(s,st);if(a.y<b.y-1e-9||(Math.abs(a.y-b.y)<1e-9&&a.x<b.x))st=h.o.from;});
  function pick(node,al,not){var best=null,bv=9e9;H.forEach(function(h){if(h.o.from!==node||(not&&h.o.e===not.e&&h.o.t0===not.t1&&h.o.t1===not.t0))return;var v=((h.a-al)%TAU+TAU)%TAU;if(v<1e-9)v=TAU;if(v<bv){bv=v;best=h;}});return best;}
  var cur=pick(st,-Math.PI/2,null),L=[],n=0;while(cur&&n++<H.length+2){L.push(cur.o);if(cur.o.to===st)break;var e=cur.o,c=SK.geo(s,e.e),p=c.at(e.t1),q=c.at(e.t1+(e.t0-e.t1)*.002);cur=pick(e.to,Math.atan2(q[1]-p[1],q[0]-p[0]),e);}
  return L.length&&L[L.length-1].to===st?L:null;
 };
 SK.segPts=function(s,o,n){var g=SK.geo(s,o.e),N=g.t==='line'?1:g.t==='spl'?(n||48)*2:(n||48),out=[];for(var i=0;i<=N;i++)out.push(g.at(o.t0+(o.t1-o.t0)*i/N));return out;};
 function segDir(s,o,back){var p=SK.pt(s,back?o.to:o.from),q=SK.pt(s,back?o.from:o.to);return Math.atan2(q.y-p.y,q.x-p.x);}
 /* arc of side: centre, radius, sampled points from → to */
 SK.arcPts=function(a,b,h,n){
  var c=Math.hypot(b.x-a.x,b.y-a.y);if(c<1e-9||Math.abs(h)<1e-7)return [[a.x,a.y],[b.x,b.y]];
  var R=(c*c/4+h*h)/(2*Math.abs(h)),sg=h>0?1:-1,nx=-(b.y-a.y)/c,ny=(b.x-a.x)/c,mx=(a.x+b.x)/2,my=(a.y+b.y)/2,k=sg*(Math.abs(h)-R),cx=mx+nx*k,cy=my+ny*k;
  var t0=Math.atan2(a.y-cy,a.x-cx),sw=2*Math.asin(Math.min(1,c/2/R));if(Math.abs(h)>R)sw=TAU-sw;sw*=-sg;
  var N=n||48,out=[];for(var i=0;i<=N;i++){var t=t0+sw*i/N;out.push([cx+R*Math.cos(t),cy+R*Math.sin(t)]);}return out;
 };
 SK.sidePts=function(s,e,from,n){var o={e:e,t0:0,t1:1};if(from!==e.a)o={e:e,t0:1,t1:0};return SK.segPts(s,o,n);};
 /* corner treatments on straight–straight corners. Returns cut points or null if it does not fit */
 SK.corner=function(s,o1,o2){
  var f=s.V[o1.to];if(!f||o1.e===o2.e||o1.e.t!=='line'||o2.e.t!=='line')return null;if(f.c1&&f.e1&&f.e1===o2.e.id)f={c1:f.c2,c2:f.c1};
  var w=SK.pt(s,o1.to),a=SK.pt(s,o1.from),b=SK.pt(s,o2.to),la=Math.hypot(a.x-w.x,a.y-w.y),lb=Math.hypot(b.x-w.x,b.y-w.y),ua=[(a.x-w.x)/la,(a.y-w.y)/la],ub=[(b.x-w.x)/lb,(b.y-w.y)/lb];
  var th=Math.acos(Math.max(-1,Math.min(1,ua[0]*ub[0]+ua[1]*ub[1])));if(th<1e-3||Math.PI-th<1e-3)return null;
  if(f.r){var t=f.r/Math.tan(th/2);if(t>la||t>lb)return null;var p=[w.x+ua[0]*t,w.y+ua[1]*t],q=[w.x+ub[0]*t,w.y+ub[1]*t],bi=[ua[0]+ub[0],ua[1]+ub[1]],bl=Math.hypot(bi[0],bi[1]),dc=f.r/Math.sin(th/2),cx=w.x+bi[0]/bl*dc,cy=w.y+bi[1]/bl*dc,t0=Math.atan2(p[1]-cy,p[0]-cx),d=wrap(Math.atan2(q[1]-cy,q[0]-cx)-t0),out=[];for(var i=0;i<=96;i++)out.push([cx+f.r*Math.cos(t0+d*i/96),cy+f.r*Math.sin(t0+d*i/96)]);return {pts:out,ta:t,tb:t};}
  if(f.c1>la||f.c2>lb)return null;return {pts:[[w.x+ua[0]*f.c1,w.y+ua[1]*f.c1],[w.x+ub[0]*f.c2,w.y+ub[1]*f.c2]],ta:f.c1,tb:f.c2};
 };
 SK.contour=function(s){
  var L=SK.loop(s);if(!L)return null;var pts=[],bad=[];
  L.forEach(function(o,i){var nx=L[(i+1)%L.length],P=SK.segPts(s,o,64);P.slice(0,-1).forEach(function(p,j){if(j===0){var pv=L[(i-1+L.length)%L.length],c=SK.corner(s,pv,o);if(c){c.pts.forEach(function(q){pts.push(q);});return;}if(s.V[o.from])bad.push(o.from);}pts.push(p);});});
  /* two corners may not take more than the side has */
  L.forEach(function(o,i){if(o.e.t!=='line')return;var a=SK.corner(s,L[(i-1+L.length)%L.length],o),b=SK.corner(s,o,L[(i+1)%L.length]),p=SK.pt(s,o.from),q=SK.pt(s,o.to);if(a&&b&&a.tb+b.ta>Math.hypot(q.x-p.x,q.y-p.y)+1e-6&&bad.indexOf(o.to)<0)bad.push(o.to);});
  return {pts:pts,bad:bad,loop:L};
 };
 SK.facts=function(s){
  var c=SK.contour(s);if(!c)return null;var P=c.pts,ar=0,per=0,xs=P.map(function(p){return p[0];}),ys=P.map(function(p){return p[1];});
  P.forEach(function(p,i){var q=P[(i+1)%P.length];ar+=p[0]*q[1]-q[0]*p[1];per+=Math.hypot(q[0]-p[0],q[1]-p[1]);});
  return {w:Math.max.apply(null,xs)-Math.min.apply(null,xs),h:Math.max.apply(null,ys)-Math.min.apply(null,ys),area:Math.abs(ar)/288,per:per,cross:crosses(P),bad:c.bad};
 };
 function crosses(P){function o(a,b,c){return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);}
  for(var i=0;i<P.length;i++)for(var j=i+2;j<P.length;j++){if(i===0&&j===P.length-1)continue;var a=P[i],b=P[(i+1)%P.length],c=P[j],d=P[(j+1)%P.length],e=1e-9;if(o(a,b,c)*o(a,b,d)<-e&&o(c,d,a)*o(c,d,b)<-e)return true;}return false;}
 /* interior angle at loop index i (corner at start of side i) */
 SK.cornerAngle=function(s,L,i){var o=L[i],pv=L[(i-1+L.length)%L.length],t=(segDir(s,pv,true)-segDir(s,o))%TAU;if(t<0)t+=TAU;return t*180/Math.PI;};
 SK.segDir=segDir;
 /* ---- crossings, trim, offset ---- */
 SK.cross=function(s,e,f){
  function poly(x){var g=SK.geo(s,x),N=g.t==='line'?1:g.t==='spl'?24*g.n:96,P=[];for(var i=0;i<=N;i++)P.push(g.at(i/N));return P;}
  var A=poly(e),B=poly(f),out=[];
  for(var i=0;i<A.length-1;i++)for(var j=0;j<B.length-1;j++){var p=A[i],r=[A[i+1][0]-p[0],A[i+1][1]-p[1]],q=B[j],w=[B[j+1][0]-q[0],B[j+1][1]-q[1]],d=r[0]*w[1]-r[1]*w[0];if(Math.abs(d)<1e-12)continue;var t=((q[0]-p[0])*w[1]-(q[1]-p[1])*w[0])/d,u=((q[0]-p[0])*r[1]-(q[1]-p[1])*r[0])/d;if(t<-1e-9||t>1+1e-9||u<-1e-9||u>1+1e-9)continue;out.push({x:p[0]+r[0]*t,y:p[1]+r[1]*t,t:(i+t)/(A.length-1),f:f});}
  return out;
 };
 /* the piece of side e around t: between touching points and crossings */
 SK.piece=function(s,e,t){
  var N=SK.nodes(s,e).map(function(n){return {t:n.t,id:n.id};}),near=function(x,y){return N.some(function(n){var p=n.id?SK.pt(s,n.id):n;return Math.hypot(p.x-x,p.y-y)<1e-3;});};
  s.E.forEach(function(f){if(f===e)return;SK.cross(s,e,f).forEach(function(c){if(!near(c.x,c.y))N.push({t:SK.project(s,e,c.x,c.y).t,x:c.x,y:c.y,f:f});});});
  N.sort(function(a,b){return a.t-b.t;});var lo=N[0],hi=N[N.length-1];N.forEach(function(n){if(n.t<=t&&n.t>=lo.t)lo=n;});N.slice().reverse().forEach(function(n){if(n.t>=t&&n.t<=hi.t)hi=n;});
  return {lo:lo,hi:hi,whole:lo===N[0]&&hi===N[N.length-1]};
 };
 SK.trim=function(s,eid,t){
  var e=SK.side(s,eid),cur=SK.segs(s,e).filter(function(g){return t>=g.t0&&t<=g.t1;})[0],pc;
  if(cur&&cur.off){e.off=e.off.filter(function(o){var T=o.map(function(i){var p=SK.pt(s,i);return SK.project(s,e,p.x,p.y).t;});return !(Math.min(T[0],T[1])<t&&Math.max(T[0],T[1])>t);});if(!e.off.length)delete e.off;return 'back';}
  pc=SK.piece(s,e,t);if(pc.whole){SK.dropSide(s,eid);return 'drop';}
  var id=[pc.lo,pc.hi].map(function(n){if(n.id)return n.id;var p=SK.addPt(s,n.x,n.y);SK.put(s,{k:'on',e:eid,p:p.id});SK.put(s,{k:'on',e:n.f.id,p:p.id});return p.id;});
  SK.solve(s);e.off=(e.off||[]).concat([id]);return 'trim';
 };
 /* ---- extend ---- */
 /* where the end of side e next to t would arrive: the nearest side ahead of it */
 SK.reach=function(s,eid,t){
  var e=SK.side(s,eid);if(!e||e.t==='spl'||e.a===e.b)return null;
  var G=SK.segs(s,e),k=-1;G.forEach(function(g,i){if(t>=g.t0&&t<=g.t1)k=i;});if(k<0||G[k].off)return null;
  var i0=k,i1=k;while(i0>0&&!G[i0-1].off)i0--;while(i1<G.length-1&&!G[i1+1].off)i1++;
  var end=Math.abs(t-G[i1].t1)<=Math.abs(t-G[i0].t0)?1:0,nb=end?G[i1+1]:G[i0-1],g=SK.geo(s,e),ray=[],i;
  if(nb){for(i=0;i<=24;i++)ray.push(g.at(end?nb.t0+(nb.t1-nb.t0)*i/24:nb.t1-(nb.t1-nb.t0)*i/24));}
  else if(g.t==='line'){var p=g.at(end),q=g.at(1-end),l=Math.hypot(p[0]-q[0],p[1]-q[1])||1;ray=[p,[p[0]+(p[0]-q[0])/l*1e5,p[1]+(p[1]-q[1])/l*1e5]];}
  else{var W=Math.abs(g.sw),room=(TAU-W)/W*.995;for(i=0;i<=360;i++)ray.push(g.at(end?1+room*i/360:-room*i/360));}
  var best=null;
  s.E.forEach(function(f){if(f===e)return;SK.segs(s,f).forEach(function(o){if(o.off)return;var P=SK.segPts(s,o,64),run=0;
   for(var m=0;m<ray.length-1;m++){var a=ray[m],r=[ray[m+1][0]-a[0],ray[m+1][1]-a[1]],rl=Math.hypot(r[0],r[1]);
    for(var j=0;j<P.length-1;j++){var b=P[j],w=[P[j+1][0]-b[0],P[j+1][1]-b[1]],d=r[0]*w[1]-r[1]*w[0];if(Math.abs(d)<1e-12)continue;var u=((b[0]-a[0])*w[1]-(b[1]-a[1])*w[0])/d,v=((b[0]-a[0])*r[1]-(b[1]-a[1])*r[0])/d;if(u<-1e-12||u>1+1e-9||v<-1e-9||v>1+1e-9)continue;var z=run+u*rl;if(z>1e-3&&(!best||z<best.z-1e-9))best={z:z,x:a[0]+r[0]*u,y:a[1]+r[1]*u,f:f,m:m};}
    run+=rl;}});});
  var R={e:e,end:end,f:best&&best.f,x:best&&best.x,y:best&&best.y,back:!!nb,nb:nb,mid:nb&&(nb.t0+nb.t1)/2};
  if(best)R.pts=ray.slice(0,best.m+1).concat([[best.x,best.y]]);else if(nb)R.pts=ray;else return null;
  if(best)[best.f.a,best.f.b].concat(SK.nodes(s,best.f).map(function(n){return n.id;})).forEach(function(id){var z=SK.pt(s,id);if(Math.hypot(z.x-best.x,z.y-best.y)<1e-3)R.p=id;});
  return R;
 };
 /* moves that end there; a joined end stays as a point of the side with its sizes */
 SK.extend=function(s,eid,t){
  var r=SK.reach(s,eid,t);if(!r)return null;var keep=SK.clone(s),e=r.e,drop=0;
  if(r.back){
   SK.trim(s,eid,r.mid);if(!r.f)return {back:1};
   /* something new crosses the cut-off piece: stop there, cut the rest again */
   for(var n=0;n<20;n++){var tc=SK.project(s,e,r.x,r.y).t,far=r.end?r.nb.t1:r.nb.t0;if(Math.abs(far-tc)<1e-4)break;var pc=SK.piece(s,e,tc+(far-tc)*1e-3),nx=r.end?pc.hi.t:pc.lo.t;SK.trim(s,eid,(tc+nx)/2);if(Math.abs(nx-far)<1e-4)break;var q=SK.geo(s,e).at(nx);r.x=q[0];r.y=q[1];}
   return {back:1};
  }
  var p=r.end?e.b:e.a,o=SK.other(e,p),P=SK.pt(s,p),g=SK.geo(s,e),joined=SK.at(s,p).length>1||s.E.some(function(f){return f.via&&f.via.indexOf(p)>=0;})||s.D.some(function(d){return d.k==='on'&&d.p===p;}),id=p;
  if(joined){
   s.D.slice().forEach(function(d){
    if(d.e===eid&&(d.k==='len'||d.k==='run'||d.k==='out'||d.k==='rise')){var i=s.D.indexOf(d),A=e.a,B=e.b;
     if(d.k==='len')s.D[i]=Object.assign({},d,{k:'dist',p:A,q:B});else if(d.k==='rise'){s.D.splice(i,1);return;}
     else{var ax=d.k==='out'?(d.ax==='h'?'dy':'dx'):(d.ax==='h'?'dx':'dy'),nd={id:d.id,k:ax,p:A,q:B};nd.v=SK.measure(s,nd);if(d.k==='out'&&Math.abs(nd.v)<1e-9){nd.v=0;nd.hid=1;}s.D[i]=nd;}
     if(s.D[i])delete s.D[i].e;}
    if(d.k==='ang'&&d.w===p&&r.end){if(d.e===eid){if(d.re)delete d.re;else d.re=1;}if(d.f===eid){if(d.rf)delete d.rf;else d.rf=1;}}
   });
   id=SK.addPt(s,r.x,r.y).id;if(r.end)e.b=id;else e.a=id;
  }else{P.x=r.x;P.y=r.y;}
  if(g.t==='arc'){var th=Math.atan2(r.y-g.cy,r.x-g.cx),sg=g.sw<0?-1:1,from=r.end?g.t0:th,to=r.end?th:g.t0+g.sw,sw=((sg*(to-from))%TAU+TAU)%TAU;e.h=g.sg*g.R*(1-Math.cos(sw/2));}
  if(joined)SK.put(s,{k:'on',e:eid,p:p});
  s.D=s.D.filter(function(d){if(!dimUses(d,eid)&&!dimUses(d,id))return true;if(Math.abs(residual(s,d,d.v))<1e-5)return true;if(d.k==='on')return true;if(d.k==='out'&&d.e===eid){d.v=SK.measure(s,d);return true;}if(d.k==='ang'||d.k==='inc'||d.k==='par'||d.k==='pl'||d.k==='pm')return true;drop++;return false;});
  if(r.p&&r.p!==id&&r.p!==o)SK.merge(s,id,r.p);else SK.put(s,{k:'on',e:r.f.id,p:id});
  if(SK.solve(s)>1e-6){restore(s,keep);return null;}
  SK.tidy(s);return {drop:drop};
 };
 /* one side at distance d (+ left of a→b); its ends go onto the neighbours */
 SK.offset=function(s,eid,d){
  var e=SK.side(s,eid);if(e.t==='spl')return null;
  var g=SK.geo(s,e),L=SK.outer(s),g0=g.at(0),g1=g.at(1),ends=[null,null];
  function nrm(t){var p=g.at(Math.max(0,t-1e-4)),q=g.at(Math.min(1,t+1e-4)),l=Math.hypot(q[0]-p[0],q[1]-p[1])||1;return [-(q[1]-p[1])/l,(q[0]-p[0])/l];}
  if(L&&L.some(function(o){return o.e===e;})){
   [[e.a,0],[e.b,1]].forEach(function(z){
    var w=z[0],n=L.length,i,k=-1,dir=0;L.forEach(function(o,j){if(o.e!==e&&o.from===w){k=j;dir=1;}});if(k<0)L.forEach(function(o,j){if(o.e!==e&&o.to===w){k=j;dir=-1;}});if(k<0)return;
    for(i=0;i<n;i++){var o=L[((k+dir*i)%n+n)%n];if(o.e===e)break;var ge=SK.geo(s,o.e),ta=dir>0?o.t0:o.t1,tb=dir>0?o.t1:o.t0,M=60,pv=ta,ok=false;
     for(var m=1;m<=M;m++){var t=ta+(tb-ta)*m/M,q=ge.at(t),v=SK.project(s,e,q[0],q[1]).d;if(d>0?v>=d-1e-9:v<=d+1e-9){var lo=pv,hi=t;for(var h=0;h<50;h++){var md=(lo+hi)/2,qq=ge.at(md),vv=SK.project(s,e,qq[0],qq[1]).d;if(d>0?vv>=d:vv<=d)hi=md;else lo=md;}var r=ge.at(hi);ends[z[1]]={x:r[0],y:r[1],f:o.e.id};ok=true;break;}pv=t;}
     if(ok)break;}
   });}
  var n0=nrm(0),n1=nrm(1),A=ends[0]||{x:g0[0]+n0[0]*d,y:g0[1]+n0[1]*d},B=ends[1]||{x:g1[0]+n1[0]*d,y:g1[1]+n1[1]*d};
  var pa=SK.addPt(s,A.x,A.y),pb=SK.addPt(s,B.x,B.y),grp='g'+(s.n++),c=Math.hypot(B.x-A.x,B.y-A.y),o2={};
  if(g.t==='arc'){var R=g.R+(g.sg>0?d:-d);if(R<=c/2)R=c/2+.001;o2={t:'arc',h:g.sg*(R-Math.sqrt(R*R-c*c/4))};}
  var f=SK.addSide(s,pa.id,pb.id,o2);
  s.D.push({id:'d'+(s.n++),k:'pl',e:eid,p:pa.id,v:d,g:grp,end:1},{id:'d'+(s.n++),k:'pl',e:eid,p:pb.id,v:d,g:grp,hid:1});
  if(f.t==='arc')s.D.push({id:'d'+(s.n++),k:'pm',e:eid,f:f.id,v:d,g:grp,hid:1});
  [[pa,ends[0]],[pb,ends[1]]].forEach(function(z){if(z[1])SK.put(s,{k:'on',e:z[1].f,p:z[0].id});});
  return SK.solve(s)<1e-6?f:null;
 };
 /* the whole outline at distance d inside (+) or outside (−), as helper lines */
 SK.offsetAll=function(s,d){
  var L=SK.loop(s);if(!L)return null;var Q=[];L.forEach(function(o){if(Q.length&&Q[Q.length-1].e===o.e)Q[Q.length-1]=Object.assign({},Q[Q.length-1],{to:o.to,t1:o.t1});else Q.push(o);});
  if(Q.length>1&&Q[0].e===Q[Q.length-1].e){Q[0]=Object.assign({},Q[0],{from:Q[Q.length-1].from,t0:Q[Q.length-1].t0});Q.pop();}
  if(Q.length<2||Q.some(function(o){return o.e.t==='spl';}))return null;
  var grp='g'+(s.n++),sd=Q.map(function(o){return o.t1>o.t0?d:-d;}),P=Q.map(function(o,i){var pv=Q[(i-1+Q.length)%Q.length],w=SK.pt(s,o.from),a0=segDir(s,o),a1=segDir(s,pv,true)+Math.PI,n=[-Math.sin(a0)-Math.sin(a1),Math.cos(a0)+Math.cos(a1)],l=Math.hypot(n[0],n[1])||1,k=2*d/l;return SK.addPt(s,w.x+n[0]/l*k,w.y+n[1]/l*k);}),first=true;
  var E=Q.map(function(o,i){var p=P[i],q=P[(i+1)%P.length],fw=o.t1>o.t0,a=fw?p:q,b=fw?q:p,x={c:1};if(o.e.t==='arc'){var g=SK.geo(s,o.e),c=Math.hypot(a.x-b.x,a.y-b.y),R=Math.max(c/2+.001,g.R+(g.sg>0?sd[i]:-sd[i]));x.t='arc';x.h=g.sg*(R-Math.sqrt(R*R-c*c/4));}return SK.addSide(s,a.id,b.id,x);});
  Q.forEach(function(o,i){[P[i],P[(i+1)%P.length]].forEach(function(p){var z={id:'d'+(s.n++),k:'pl',e:o.e.id,p:p.id,v:sd[i],g:grp};if(!first)z.hid=1;else{z.end=1;first=false;}s.D.push(z);});if(E[i].t==='arc')s.D.push({id:'d'+(s.n++),k:'pm',e:o.e.id,f:E[i].id,v:sd[i],g:grp,hid:1});});
  return SK.solve(s)<1e-6?E:null;
 };
 /* the side is read from its other end */
 SK.turn=function(s,id){var e=SK.side(s,id);if(!e||e.t==='spl')return;var a=e.a;e.a=e.b;e.b=a;if(e.t==='arc')e.h=-e.h;s.D.concat(s.R||[]).forEach(function(d){if(d.e!==id)return;if(d.v!=null&&/^(out|pl|pm|on|ov)$/.test(d.k))d.v=-d.v;if(d.k==='inc'&&d.v!=null)d.v=(d.v+180)%360;});};
 /* all the sizes of the figure as one orthonormal basis: made once for the many questions about it */
 SK.basis=function(s){
  var X=vars(s),Q=[];
  jac(s,s.D,X).forEach(function(r){
   var l=norm2(r);if(l<1e-14)return;
   for(var n=0;n<2;n++)Q.forEach(function(q){var t=0,k;for(k=0;k<r.length;k++)t+=r[k]*q[k];if(t)for(k=0;k<r.length;k++)r[k]-=t*q[k];});
   var z=norm2(r);if(z<l*1e-12)return;z=Math.sqrt(z);Q.push(r.map(function(v){return v/z;}));
  });
  return {X:X,Q:Q};
 };
 /* is a size still undecided (not set and not given by the others) */
 SK.open=function(s,d,B){
  if(SK.find(s,d))return false;
  B=B||SK.basis(s);var r=jac(s,[Object.assign({},d,{v:SK.measure(s,d)})],B.X)[0],l=norm2(r),z=l;if(l<1e-10)return false;
  B.Q.forEach(function(q){var t=0,k;for(k=0;k<r.length;k++)t+=r[k]*q[k];z-=t*t;});
  return z/l>1e-7;
 };
 SK.axis=function(s,e){var a=SK.pt(s,e.a),b=SK.pt(s,e.b);return Math.abs(b.x-a.x)>=Math.abs(b.y-a.y)?'h':'v';};
return SK;
})();
