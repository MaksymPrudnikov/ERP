/* =====================================================================
   shape/slope · скос на чертеже цеха
   Показывает малый уход кромки (1/16″ на 72″) крупнее настоящего, чтобы цех
   видел, какая кромка скошена и в какую сторону.
   IN : контур фигуры в дюймах и id его рёбер
   OUT: место каждой точки на чертеже (shapeSlopeDisplay), поле сдвига для
        всего, что стоит на стекле (shapeSlopeField; через рамку чертежа —
        shapeAt, shapeInv, shapeBoxPx), прямой размер почти ровной кромки
        (shapeNearAxis). Уходы — shape/slope-outs

   Владелец, 02–03.12.2026: «самая важная проблема: на производственном чертеже
   не вижу скоса от слова совсем»; «мне нравится, что появились скосы и их
   видно». Увеличение — только картинка: размеры, рез, площадь, цена и файлы
   станка считаются по настоящим точкам. Прямая фигура не меняется вовсе.
   ===================================================================== */

/* Кромка почти по отвесу или уровню: длина больше своего прямого хода не
   больше чем на 1/32″ — оба размера одно число в 1/16″. Такой размер ставится
   прямо, от точки до точки («люди измеряют от точки»). Граница та же, что у
   фурнитуры на скосе (shapeMiEdgeSlanted). 'h' / 'v' / ''. */
var SHAPE_SLOPE_STRAIGHT=1/32;
/* Меньше 1/32″ — не уход: в шаге 1/16″ это ноль. */
function shapeSlopeSeen(off){return Math.abs(off)>1/32-1e-9;}
function shapeNearAxis(p1,p2){
  var dx=Math.abs(p2[0]-p1[0]),dy=Math.abs(p2[1]-p1[1]),big=Math.max(dx,dy),small=Math.min(dx,dy);
  if(!(big>0)||small>big*.2||Math.hypot(dx,dy)-big>SHAPE_SLOPE_STRAIGHT)return '';
  return dx>dy?'h':'v';
}
/* Кусочек кривой (меньше 3% фигуры size) — не стена: размер вдоль него, если
   он не ровно по оси. */
function shapeNearAxisOf(p1,p2,size){
  var axis=shapeNearAxis(p1,p2);
  return axis&&Math.min(Math.abs(p2[0]-p1[0]),Math.abs(p2[1]-p1[1]))>1e-7&&shapeNearAxisRun(p1,p2)<size*.03?'':axis;
}
/* Прямой ход такой кромки — число, которое меряют от точки до точки. */
function shapeNearAxisRun(p1,p2){return Math.max(Math.abs(p2[0]-p1[0]),Math.abs(p2[1]-p1[1]));}
/* Уход кромки: сколько она отходит от отвеса ('v') или уровня ('h'). База —
   нижняя точка: отвес и уровень ведут от неё. Крутой наклон (больше 4%) виден
   сам, у него подписана длина. */
function shapeSlopeOut(p1,p2){
  var dx=Math.abs(p2[0]-p1[0]),dy=Math.abs(p2[1]-p1[1]),axis=shapeNearAxis(p1,p2)||(dx<dy*.04?'v':dy<dx*.04?'h':'');if(!axis)return null;
  var base=p1[1]<=p2[1]?p1:p2,tip=base===p1?p2:p1,off=axis==='v'?tip[0]-base[0]:tip[1]-base[1];
  return shapeSlopeSeen(off)?{axis:axis,base:base,tip:tip,off:off}:null;
}
/* Кривая из прямых отрезков (DXF без дуг): четыре и больше плавных поворота
   подряд в одну сторону. Крайний отрезок — её кусок, пока он не вдвое длиннее
   соседнего: стена, входящая в арку, остаётся стеной. */
function shapeSlopeCurve(points){
  var n=points.length,len=[],turn=points.map(function(p,i){
    var a=points[(i-1+n)%n],c=points[(i+1)%n],x=[p[0]-a[0],p[1]-a[1]],y=[c[0]-p[0],c[1]-p[1]];
    len.push(Math.hypot(y[0],y[1]));
    var t=Math.atan2(x[0]*y[1]-x[1]*y[0],x[0]*y[0]+x[1]*y[1])*180/Math.PI;return Math.abs(t)>.5&&Math.abs(t)<16?t:0;
  }),on=points.map(function(){return false;});
  points.forEach(function(p,i){
    var run=[0,1,2,3].map(function(j){return (i+j)%n;});
    if(n>4&&run.every(function(j){return turn[j]*turn[i]>0;}))run.forEach(function(j){on[j]=true;});
  });
  return points.map(function(p,i){
    var k=(i+1)%n,s=on[i],e=on[k];
    return s&&len[i]<2*len[(i-1+n)%n]||e&&len[i]<2*len[k];
  });
}
/* Прямые рёбра: у дуги под одним id идут много отрезков подряд. Короткий
   отрезок с уходом (меньше 3% фигуры) — кусочек кривой, а не стена. */
function shapeSlopeStraight(points,ids){
  var n=points.length,count={},b=fabEdgeBounds(points),size=Math.max(b.maxX-b.minX,b.maxY-b.minY),curve=shapeSlopeCurve(points);
  ids.forEach(function(id){count[id]=(count[id]||0)+1;});
  return points.map(function(p,i){
    var q=points[(i+1)%n],dx=Math.abs(q[0]-p[0]),dy=Math.abs(q[1]-p[1]);
    return count[ids[i]]===1&&!curve[i]&&Math.max(dx,dy)>1e-9&&(Math.min(dx,dy)<1e-6||Math.hypot(dx,dy)>=size*.03);
  });
}
function shapeSlopeCross(a,b,c,d){
  function side(p,q,r){return (q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);}
  return side(a,b,c)*side(a,b,d)<0&&side(c,d,a)*side(c,d,b)<0;
}
/* Где увеличенный контур испортил фигуру (номера рёбер; пусто — годится): ребро
   повёрнуто больше чем на 12° или вдоль себя сжалось либо вытянулось больше чем
   в 1,4 раза (короткая полка остаётся полкой), контур пересёк сам себя. turn — косинус
   предельного поворота: 12°, в мм — 16° (число ухода «15.88» шире «5/8» и иначе не входит в
   зазор; аудит 04.12.2026, фигура владельца). */
function shapeSlopeBad(points,disp,straight,turn){
  var n=points.length,i,j,a,b,da,db,len,dl,dot,bad=[];
  for(i=0;i<n;i++){
    a=points[i];b=points[(i+1)%n];da=disp[i];db=disp[(i+1)%n];
    len=Math.hypot(b[0]-a[0],b[1]-a[1]);dl=Math.hypot(db[0]-da[0],db[1]-da[1]);dot=(b[0]-a[0])*(db[0]-da[0])+(b[1]-a[1])*(db[1]-da[1]);
    if(len>1e-6&&(dot<len*len/1.4||dot>len*len*1.4||dot<len*dl*turn))bad.push(i);
  }
  for(i=0;i<n;i++)if(straight[i])for(j=0;j<n;j++)if(j!==i&&(j+1)%n!==i&&(i+1)%n!==j&&shapeSlopeCross(disp[i],disp[(i+1)%n],disp[j],disp[(j+1)%n]))bad.push(i,j);
  return bad;
}
/* Место точек на чертеже, дюймы; null — показывать крупнее нечего.
   Вершины одной почти отвесной стены сравниваются с её нижней точкой, почти
   ровной — с её левой. Уход растёт так, чтобы его число встало между стеклом и
   пунктиром: у отвесной стены зазор шире строки «1/16», у ровной — выше неё, и
   не уже, чем у Smart-Shape (владелец, 04.12.2026: «скосы как будто уменьшил…
   размеры скосов должны быть между солид и доттед линией»; ×20 давало 1/16″ на
   80″ всего 10 точек). Больший уход и показан шире — доли и направление
   сохраняются; потолок — 10% фигуры. Уход, который портит короткую соседнюю
   кромку, растёт меньше — только он. */
/* Чертёж листа — 660 точек по длинной стороне (shapeProductionDrawingFrame). Зазор у угла скоса, точки: у отвесной
   стены вмещает «1/16» шириной, у ровной — высотой строки. */
var SHAPE_SLOPE_LONG=660,SHAPE_SLOPE_GAP={v:40,h:26};
function shapeSlopeDisplay(points,ids,mm){
  var n=(points||[]).length;if(n<3||n>4096||!ids||ids.length!==n)return null;
  var straight=shapeSlopeStraight(points,ids),gx=points.map(function(p,i){return i;}),gy=gx.slice(),used=gx.map(function(){return false;}),held=[used.slice(),used.slice()];
  function root(g,i){while(g[i]!==i)i=g[i];return i;}
  points.forEach(function(p,i){
    if(!straight[i])return;
    /* Стена — та же, у которой лист подписывает уход (shapeSlopeOut): 5/8 на стене 15 3/8 (2.3°) раньше рисовалась в масштабе и
       выходила меньше увеличенного 1/8 (владелец, 04.12.2026: «скос 5/8 выглядит меньше 1/8»). */
    var k=(i+1)%n,q=points[k],dx=Math.abs(q[0]-p[0]),dy=Math.abs(q[1]-p[1]),na=shapeNearAxis(p,q),axis=dx<dy*.04||na==='v'?0:dy<dx*.04||na==='h'?1:-1,g=axis?gy:gx;
    used[i]=used[k]=true;if(axis>=0){g[root(g,i)]=root(g,k);held[axis][i]=held[axis][k]=true;}
  });
  if(!used.some(Boolean))return null;
  var bx={},by={};
  points.forEach(function(p,i){
    var x=root(gx,i),y=root(gy,i);
    if(!bx[x]||p[1]<bx[x][1])bx[x]=p;
    if(!by[y]||p[0]<by[y][0])by[y]=p;
  });
  var b=fabEdgeBounds(points),most={},gain={},max=0,keys=points.map(function(p,i){return ['0:'+root(gx,i),'1:'+root(gy,i)];});
  function dev(i,axis){return points[i][axis]-(axis?by[root(gy,i)][1]:bx[root(gx,i)][0]);}
  points.forEach(function(p,i){[0,1].forEach(function(axis){
    var v=Math.abs(dev(i,axis));most[keys[i][axis]]=Math.max(most[keys[i][axis]]||0,v);max=Math.max(max,v);
  });});
  if(!shapeSlopeSeen(max))return null;
  var size=Math.max(b.maxX-b.minX,b.maxY-b.minY),px=SHAPE_SLOPE_LONG/size,top=Math.min(20,size*.07/max),live=0;
  Object.keys(most).forEach(function(key){
    var v=most[key],room=key.charAt(0)==='0'?SHAPE_SLOPE_GAP.v:SHAPE_SLOPE_GAP.h;
    gain[key]=shapeSlopeSeen(v)?Math.max(1,top,Math.min(room/(v*px)+8,size*.1/v)):1;if(gain[key]>1)live++;
  });
  for(var tries=0;live&&tries<60;tries++){
    var shift=points.map(function(p,i){return [0,1].map(function(axis){return dev(i,axis)*(gain[keys[i][axis]]-1);});});
    if(used.some(function(u){return !u;}))shapeSlopeArcs(points,used,held,shift);
    var disp=points.map(function(p,i){return [p[0]+shift[i][0],p[1]+shift[i][1]];}),bad=shapeSlopeBad(points,disp,straight,mm?Math.cos(16*Math.PI/180):.978);
    if(!bad.length)return disp.some(function(q,i){return Math.hypot(q[0]-points[i][0],q[1]-points[i][1])>1/64;})?disp:null;
    var cut={};
    bad.forEach(function(i){[i,(i+1)%n].forEach(function(p){keys[p].forEach(function(key){if(gain[key]>1)cut[key]=true;});});});
    /* Испорчен кусок дуги — своей стены у него нет, уменьшаются все. */
    if(!Object.keys(cut).length)cut=Object.assign({},gain);
    Object.keys(cut).forEach(function(key){if(gain[key]>1)gain[key]=gain[key]>1.02?1+(gain[key]-1)*.8:1;});
    live=Object.keys(gain).filter(function(key){return gain[key]>1;}).length;
  }
  return null;
}
/* Дуга едет с тем, к чему пришла. Скругление угла: одну координату держит стена,
   другую — полка, дуга едет целиком и остаётся собой. Арка между двумя стенами —
   по доле её хорды. */
function shapeSlopeArcs(points,used,held,shift){
  var n=points.length,s0=used.indexOf(true);
  for(var i=0;i<n;i++){
    var A=(s0+i)%n;if(!used[A]||used[(A+1)%n])continue;
    var run=[A],B=A;
    do{B=(B+1)%n;run.push(B);}while(!used[B]);
    var p=points[A],dx=points[B][0]-p[0],dy=points[B][1]-p[1],L2=dx*dx+dy*dy,from=shift[A].slice(),to=shift[B].slice();
    [0,1].forEach(function(axis){
      var a=held[axis][A],b=held[axis][B];
      if(a&&!b)to[axis]=from[axis];else if(b&&!a)from[axis]=to[axis];
    });
    run.forEach(function(j){
      var t=j===A?0:j===B?1:L2>0?Math.max(0,Math.min(1,((points[j][0]-p[0])*dx+(points[j][1]-p[1])*dy)/L2)):0;
      shift[j]=[from[0]+(to[0]-from[0])*t,from[1]+(to[1]-from[1])*t];
    });
  }
}
/* Поле сдвига: куда на чертеже попадает ЛЮБАЯ точка стекла. На кромке — вместе
   с кромкой; внутри — среднее сдвигов всех кромок, ближние весят больше:
   отверстие у скоса остаётся у скоса, скачков у выреза нет. Короткие кусочки
   кривой весят мало — мелкая разбивка дуги ничего не меняет. */
function shapeSlopeField(points,disp){
  var n=points.length,known={},sh=points.map(function(p,i){known[p[0]+','+p[1]]=disp[i];return [disp[i][0]-p[0],disp[i][1]-p[1]];});
  function shiftOf(p){
    var x=0,y=0,W=0;
    for(var i=0;i<n;i++){
      var a=points[i],k=(i+1)%n,b=points[k],dx=b[0]-a[0],dy=b[1]-a[1],L2=dx*dx+dy*dy,L=Math.sqrt(L2);
      if(!(L>0))continue;
      var t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/L2)),d=Math.hypot(p[0]-a[0]-dx*t,p[1]-a[1]-dy*t),
          sx=sh[i][0]+(sh[k][0]-sh[i][0])*t,sy=sh[i][1]+(sh[k][1]-sh[i][1])*t,w=L/((L+d)*d*d);
      if(d<1e-6)return [sx,sy];
      x+=sx*w;y+=sy*w;W+=w;
    }
    return [x/W,y/W];
  }
  return {
    to:function(p){var k=known[p[0]+','+p[1]];if(k)return k.slice();var s=shiftOf(p);return [p[0]+s[0],p[1]+s[1]];},
    /* Обратно — касательными (Ньютон): в узкой полосе сдвиг меняется круто. */
    back:function(q){
      var p=q.slice(),h=1e-4;
      for(var i=0;i<20;i++){
        var s=shiftOf(p),x=shiftOf([p[0]+h,p[1]]),y=shiftOf([p[0],p[1]+h]),ex=q[0]-p[0]-s[0],ey=q[1]-p[1]-s[1],
            a=1+(x[0]-s[0])/h,b=(y[0]-s[0])/h,c=(x[1]-s[1])/h,d=1+(y[1]-s[1])/h,det=a*d-b*c;
        if(Math.hypot(ex,ey)<1e-7)break;
        if(!(det>.05)){p=[p[0]+ex*.5,p[1]+ey*.5];continue;}
        p=[p[0]+(d*ex-b*ey)/det,p[1]+(a*ey-c*ex)/det];
      }
      return p;
    }
  };
}
/* Рамка чертежа T: место точки стекла на листе, точка стекла под курсором и
   габарит нарисованного контура. Без скоса — обычный масштаб. */
function shapeAt(T,p){return T.at?T.at(p):[T.X(p[0]),T.Y(p[1])];}
function shapeInv(T,v){return T.inv?T.inv(v):[T.b.minX+(v[0]-T.x0)/T.sc,T.b.minY+(T.y0+T.dh-v[1])/T.sc];}
function shapeBoxPx(T){return T.box||{left:T.X(T.b.minX),right:T.X(T.b.maxX),top:T.Y(T.b.maxY),bottom:T.Y(T.b.minY)};}
/* Вырез и деталь в стекле не перекашиваются: едут целиком вместе со своим
   центром c. */
function shapeRigidAt(T,c){
  var q=shapeAt(T,c),dx=q[0]-T.X(c[0]),dy=q[1]-T.Y(c[1]);
  return function(p){return [T.X(p[0])+dx,T.Y(p[1])+dy];};
}
/* Вырез c {x, y, width, height}: целиком, а упёрся в нарисованную кромку — его
   точки едут вместе с ней, чтобы зазор до кромки остался. */
function shapeCutoutAt(T,c){
  var x=+c.x,y=+c.y,w=+c.width,h=+c.height,R=shapeRigidAt(T,[x+w/2,y+h/2]);
  if(!T.px)return R;
  var inside=[0,.25,.5,.75,1].every(function(u){return [[x+w*u,y],[x+w*u,y+h],[x,y+h*u],[x+w,y+h*u]].every(function(p){
    var q=R(p);return fabPointInPoly(q,T.px)&&fabPointPolyDistance(q,T.px)>=fabPointPolyDistance(p,T.glass)*T.sc*.5;
  });});
  return inside?R:function(p){return shapeAt(T,p);};
}
/* Рамка получает отображение: points — настоящий контур, px — он же на листе. */
function shapeSlopeFrame(F,points,px){
  var lin=function(v){return [F.b.minX+(v[0]-F.x0)/F.sc,F.b.minY+(F.y0+F.dh-v[1])/F.sc];},field=shapeSlopeField(points,px.map(lin)),b=fabEdgeBounds(px);
  F.at=function(p){var q=field.to(p);return [F.X(q[0]),F.Y(q[1])];};
  F.inv=function(v){return field.back(lin(v));};
  F.box={left:b.minX,right:b.maxX,top:b.minY,bottom:b.maxY};F.px=px;F.glass=points;
}
