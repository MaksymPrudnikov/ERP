/* =====================================================================
   shape/slope · скос на чертеже цеха
   Показывает малый уход кромки (1/16″ на 72″) крупнее настоящего, чтобы цех
   видел, какая кромка скошена и в какую сторону.
   IN : контур фигуры в дюймах и id его рёбер
   OUT: место каждой точки на чертеже (shapeSlopeDisplay), поле сдвига для
        всего, что стоит на стекле (shapeSlopeField; через рамку чертежа —
        shapeAt, shapeInv, shapeBoxPx), прямой размер почти ровной кромки
        (shapeNearAxis), сторона между радиусами до угла (shapeSharpEnds, shapeSharpSegs, shapeSharpWanted,
        shapeSharpMenu — кнопки corner / straight). Уходы — shape/slope-outs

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
/* Сторона до угла (A4 плана 15.12.2026: «так мерит заказчик и так проверяют в цеху»): у прямой кромки, которая уходит в
   радиус, конец — точка, где она встретила бы прямую за радиусом, если радиус убрать. Так считает 2D sketch: L 60 × 60 с R2
   и R3 — 40 · 44 · 20 · 16, а не 38 · 39 · 15 · 14. segs — кромки контура [{p, q, line}] в любом порядке (дуга — line
   false), i — номер прямой. Ответ {p, q, ext: [у p, у q]} — продолжен ли конец. Нет прямой за радиусом, прямые почти
   параллельны или угол дальше трёх хорд радиуса — конец как есть.
   segs.mids — выемки на кромке файла DXF (shapeFoundMids): сторона, упёршаяся в выемку, меряется до её середины, как отверстие и
   клемма, поставленная в программе (владелец, 23.12.2026: «до центра, а не до краёв»); mid — такой конец есть. */
function shapeSharpEnds(segs,i){
  var s=segs[i],end=[s.p,s.q],ext=[false,false],eps=1e-6;
  var same=function(a,b){return Math.abs(a[0]-b[0])<eps&&Math.abs(a[1]-b[1])<eps;};
  [0,1].forEach(function(k){
    var at=end[k],arc=null,far=null,other=null;
    segs.forEach(function(r,j){if(!arc&&j!==i&&!r.line){far=same(r.p,at)?r.q:same(r.q,at)?r.p:null;if(far)arc=r;}});
    if(!arc)return;
    segs.forEach(function(o,m){if(!other&&m!==i&&o!==arc&&o.line&&(same(o.p,far)||same(o.q,far)))other=o;});
    var c=other&&fabLineIntersection(s.p,s.q,other.p,other.q);if(!c)return;
    var dx=s.q[0]-s.p[0],dy=s.q[1]-s.p[1],along=((c[0]-at[0])*dx+(c[1]-at[1])*dy)*(k?1:-1),d=Math.hypot(c[0]-at[0],c[1]-at[1]);
    if(d>eps&&along>0&&d<=3*Math.hypot(far[0]-at[0],far[1]-at[1])){end[k]=c;ext[k]=true;}
  });
  var mid=false,D=[s.q[0]-s.p[0],s.q[1]-s.p[1]],L=Math.hypot(D[0],D[1])||1;
  [0,1].forEach(function(k){
    var own=k?s.q:s.p,m=(segs.mids||[]).find(function(c){return [c.a,c.b].some(function(e){return Math.hypot(e[0]-own[0],e[1]-own[1])<1/64;});});if(!m)return;
    var x=m.m[0]-own[0],y=m.m[1]-own[1];if(Math.abs(x*D[1]-y*D[0])/L>1/64||(x*D[0]+y*D[1])*(k?1:-1)<=0)return;
    end[k]=m.m;ext[k]=mid=true;
  });
  return {p:end[0],q:end[1],ext:ext,mid:mid};
}
/* Кромки для shapeSharpEnds из точек контура и id рёбер (у дуги точек много — одна кромка): segs и at — номер кромки у
   отрезка i. Прямая, разбитая на куски (все точки на одной линии), остаётся прямой. */
function shapeSharpSegs(points,ids,def){
  var n=(points||[]).length,segs=[],at=[];
  for(var i=0;i<n;i++){
    var id=String(ids[i]),last=segs[segs.length-1];
    if(last&&last.id===id){last.q=points[(i+1)%n];last.pts.push(points[(i+1)%n]);}
    else segs.push({id:id,p:points[i],q:points[(i+1)%n],pts:[points[i],points[(i+1)%n]]});
    at.push(segs.length-1);
  }
  if(segs.length>1&&segs[0].id===segs[segs.length-1].id){
    var tail=segs.pop();segs[0].p=tail.p;segs[0].pts=tail.pts.slice(0,-1).concat(segs[0].pts);
    at=at.map(function(k){return k===segs.length?0:k;});
  }
  segs.forEach(function(s){
    var dx=s.q[0]-s.p[0],dy=s.q[1]-s.p[1],L=Math.hypot(dx,dy)||1;
    s.line=s.pts.every(function(q){return Math.abs((q[0]-s.p[0])*dy-(q[1]-s.p[1])*dx)/L<1e-6;});
  });
  segs.mids=shapeFoundMids(def);
  return {segs:segs,at:at};
}
/* Размер стороны — до угла, если в меню числа не выбрали tangent (drawingLayout['edge:<id>'].to). */
function shapeSharpWanted(def,id){
  var m=def&&def.drawingLayout,r=m&&m['edge:'+id];
  return !(r&&r.to==='tangent');
}
/* Меню числа такой стороны: corner — до угла (по умолчанию), straight — прямой участок (shapeSetEdgeTo). can — сторона
   уходит в радиус; нет — кнопок нет. mid — сторона меряется до середины выемки: centre и edge. */
function shapeSharpMenu(key,id,can,on,mid){
  if(!can){if(SHAPE_LAYOUT_EDIT[key]&&SHAPE_LAYOUT_EDIT[key].sharp)delete SHAPE_LAYOUT_EDIT[key];return;}
  SHAPE_LAYOUT_EDIT[key]={sharp:true,extra:[[mid?'centre':'corner',[shapeSetEdgeTo,String(id),''],54,on],[mid?'edge':'straight',[shapeSetEdgeTo,String(id),'tangent'],62,!on]]};
}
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
/* Прямые рёбра: у дуги под одним id идут много отрезков подряд (два — колено Smart, обе его части прямые). Короткий
   отрезок с уходом (меньше 3% фигуры) — кусочек кривой, а не стена. */
function shapeSlopeStraight(points,ids){
  var n=points.length,count={},b=fabEdgeBounds(points),size=Math.max(b.maxX-b.minX,b.maxY-b.minY),curve=shapeSlopeCurve(points);
  ids.forEach(function(id){count[id]=(count[id]||0)+1;});
  return points.map(function(p,i){
    var q=points[(i+1)%n],dx=Math.abs(q[0]-p[0]),dy=Math.abs(q[1]-p[1]);
    return count[ids[i]]<3&&!curve[i]&&Math.max(dx,dy)>1e-9&&(Math.min(dx,dy)<1e-6||Math.hypot(dx,dy)>=size*.03);
  });
}
function shapeSlopeCross(a,b,c,d){
  function side(p,q,r){return (q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);}
  return side(a,b,c)*side(a,b,d)<0&&side(c,d,a)*side(c,d,b)<0;
}
/* Где увеличенный контур испортил фигуру (номера рёбер; пусто — годится): ребро повёрнуто больше чем на 16° или вдоль себя
   сжалось либо вытянулось больше чем в 1,6 раза (короткая полка остаётся полкой), контур пересёк сам себя. 16° — в дюймах и мм
   одинаково (14.12.2026): при 12° число «3/16» у стороны в 120 точек не входило между стеклом и пунктиром. */
function shapeSlopeBad(points,disp,straight){
  var turn=Math.cos(16*Math.PI/180),n=points.length,i,j,a,b,da,db,len,dl,dot,bad=[];
  for(i=0;i<n;i++){
    a=points[i];b=points[(i+1)%n];da=disp[i];db=disp[(i+1)%n];
    len=Math.hypot(b[0]-a[0],b[1]-a[1]);dl=Math.hypot(db[0]-da[0],db[1]-da[1]);dot=(b[0]-a[0])*(db[0]-da[0])+(b[1]-a[1])*(db[1]-da[1]);
    if(len>1e-6&&(dot<len*len/1.6||dot>len*len*1.6||dot<len*dl*turn))bad.push(i);
  }
  for(i=0;i<n;i++)if(straight[i])for(j=0;j<n;j++)if(j!==i&&(j+1)%n!==i&&(i+1)%n!==j&&shapeSlopeCross(disp[i],disp[(i+1)%n],disp[j],disp[(j+1)%n]))bad.push(i,j);
  return bad;
}
/* Место точек на чертеже, дюймы; null — показывать крупнее нечего. Одно для всех фигур: Custom, 2D sketch, DXF, Raked и Smart
   (владелец, 04.12.2026: «размеры скосов должны быть между солид и доттед линией»; 14.12.2026: «почему все скосы вне скоса, а за
   ним» — у Smart была своя формула, и соседние скосы росли одним коэффициентом: на 1/16 рядом с 1/8 места не хватало).
   Каждый скос растёт сам: зазор у его угла — под его число (shapeSlopeNeed), больший уход показан шире, потолок — 10% фигуры.
   Скосы подряд складываются. Стоит на месте конец стены, у которого сосед короче: иначе стена съедала короткую полку и
   переставала расти. Скос, который портит фигуру (shapeSlopeBad), растёт меньше — только он. */
/* Чертёж листа — 660 точек по длинной стороне (shapeProductionDrawingFrame). */
var SHAPE_SLOPE_LONG=660;
/* Размер самих цифр числа ухода, точки — без полей строки. */
function shapeSlopeInk(text,size){var w=0;String(text).split('').forEach(function(c){w+=/[0-9]/.test(c)?.556:.278;});return {w:w*size,h:size*.74};}
/* Зазор у угла скоса, точки: число ухода off входит между стеклом и пунктиром вплотную, по 3 точки с каждой стороны — шире
   фигуру «как будто очень ломает» (владелец 14.12.2026). v — у отвесной стены (число поперёк зазора), иначе по высоте цифр;
   L — длина стороны на листе: зазор к её другому концу сходит на нет. Сторона короче числа его не вместит — обычный зазор. */
function shapeSlopeNeed(off,v,L,mm){
  var k=shapeSlopeInk(mm?shapeMmText(off):shapeDrawingDim(off),mm?14.5:SHAPE_NOTE_FONT),part=1-(5+(v?k.h:k.w))/L;
  return part>.4?((v?k.w:k.h)+7)/part:v?30:19;
}
function shapeSlopeDisplay(points,ids,mm){
  var n=(points||[]).length;if(n<3||n>4096||!ids||ids.length!==n)return null;
  var straight=shapeSlopeStraight(points,ids),b=fabEdgeBounds(points),size=Math.max(b.maxX-b.minX,b.maxY-b.minY),px=SHAPE_SLOPE_LONG/size*.94,
      used=points.map(function(){return false;}),held=[used.slice(),used.slice()],link=[{},{}],seen=false;
  points.forEach(function(p,i){
    if(!straight[i])return;
    /* Стена — та же, у которой лист подписывает уход (shapeSlopeOut): 5/8 на стене 15 3/8 (2.3°) раньше рисовалась в масштабе и
       выходила меньше увеличенного 1/8 (владелец, 04.12.2026: «скос 5/8 выглядит меньше 1/8»). */
    var k=(i+1)%n,q=points[k],dx=Math.abs(q[0]-p[0]),dy=Math.abs(q[1]-p[1]),na=shapeNearAxis(p,q),axis=dx<dy*.04||na==='v'?0:dy<dx*.04||na==='h'?1:-1;
    used[i]=used[k]=true;if(axis<0)return;
    var d=q[axis]-p[axis],v=Math.abs(d),to=v;held[axis][i]=held[axis][k]=true;
    if(shapeSlopeSeen(v)){seen=true;to=Math.max(v,Math.min(shapeSlopeNeed(v,!axis,Math.hypot(dx,dy)*px,mm)/px+3*v,size*.1));}
    link[axis][i]={to:k,d:d,more:(d<0?-1:1)*(to-v),gain:1};
  });
  if(!seen)return null;
  /* Стены подряд — одна цепочка: вершины по обходу и связи между ними. */
  var chains=[];[0,1].forEach(function(axis){
    var into={};Object.keys(link[axis]).forEach(function(i){into[link[axis][i].to]=true;});
    Object.keys(link[axis]).map(Number).filter(function(i){return !into[i];}).forEach(function(i){
      var at=[i],links=[];while(link[axis][i]&&links.length<n){links.push(link[axis][i]);i=link[axis][i].to;at.push(i);}
      if(links.some(function(l){return l.more;}))chains.push({axis:axis,at:at,links:links});
    });
  });
  function place(c,fixed){
    var run=[0],at=0;c.links.forEach(function(l){at+=l.more*l.gain;run.push(at);});
    return run.map(function(v){return v-run[fixed];});
  }
  /* Стена у выреза, которая клонится над его полкой, не закрывает её: нависает не больше чем на треть — у полки остаются свой
     размер и число. */
  var turn=fabSignedArea(points)>0?1:-1;
  chains.forEach(function(c){
    var m=c.at.length-1,run=place(c,0),lean=points[c.at[m]][c.axis]-points[c.at[0]][c.axis]+run[m];
    [0,m].forEach(function(k){
      var i=c.at[k],a=points[(i-1+n)%n],b=points[(i+1)%n],p=points[i],shelf=k?b:a,L=shelf[c.axis]-p[c.axis],over=(k?-1:1)*lean;
      if(((p[0]-a[0])*(b[1]-p[1])-(p[1]-a[1])*(b[0]-p[0]))*turn>=0||!(over*L>0)||Math.abs(over)<=Math.abs(L)/3)return;
      c.links.forEach(function(l){l.gain=Math.min(l.gain,Math.abs(L)/3/Math.abs(over));});
    });
  });
  for(var tries=0;tries<80;tries++){
    var shift=points.map(function(){return [0,0];});
    chains.forEach(function(c){
      /* Обычно стоит нижний конец отвесной стены и левый — ровной. */
      var m=c.at.length-1,first=points[c.at[0]],last=points[c.at[m]],o=1-c.axis,base=first[o]<=last[o]?0:m,move=m-base,
          next=function(k){var i=c.at[k],j=k?(i+1)%n:(i-1+n)%n;return Math.abs(points[j][c.axis]-points[i][c.axis])||1e-6;},total=Math.abs(place(c,base)[move]);
      if(total/next(move)>.2&&next(base)>next(move)*1.5)base=move;
      place(c,base).forEach(function(v,k){shift[c.at[k]][c.axis]=v;});
    });
    if(used.some(function(u){return !u;}))shapeSlopeArcs(points,used,held,shift);
    var disp=points.map(function(p,i){return [p[0]+shift[i][0],p[1]+shift[i][1]];}),bad=shapeSlopeBad(points,disp,straight);
    if(!bad.length)return disp.some(function(q,i){return Math.hypot(q[0]-points[i][0],q[1]-points[i][1])>1/64;})?disp:null;
    var cut=[],take=function(l){if(l&&l.more&&l.gain>0&&cut.indexOf(l)<0)cut.push(l);};
    bad.forEach(function(i){
      /* Сама повёрнута слишком — растёт меньше она; сжата соседями — цепочки у её концов. */
      var own=[link[0][i],link[1][i]].filter(function(l){return l&&l.more&&l.gain>0;});
      if(own.length)own.forEach(take);else chains.forEach(function(c){if(c.at.indexOf(i)>=0||c.at.indexOf((i+1)%n)>=0)c.links.forEach(take);});
    });
    /* Испорчен кусок дуги — своей стены у него нет, уменьшаются все. */
    if(!cut.length)chains.forEach(function(c){c.links.forEach(take);});
    if(!cut.length)return null;
    cut.forEach(function(l){l.gain=l.gain>.03?l.gain*.8:0;});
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
