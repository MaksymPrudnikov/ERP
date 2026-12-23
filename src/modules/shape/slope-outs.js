/* =====================================================================
   shape/slope-outs · уходы и место подписей на чертеже цеха
   Подписывает уход кромки (1/8): пунктир отвеса или уровня снаружи стекла и число
   в конце скоса, у угла, — там, где оно ничего не закрывает. На скошенной фигуре
   раскладывает и остальные подписи листа так, чтобы число не стояло на линии и на
   другом числе; у фигуры из точек (DXF, 2D sketch) — всегда, с радиусами и катетами
   срезов.
   IN : контур и id рёбер, рамка чертежа F (shape/slope — shapeAt), метки и
        их размерные линии (busy), обработки, вырезы и углы фигуры
   OUT: план листа (shapeSlopePlan): F.outs — уходы, F.lines и F.blocks — занятые
        линии и места, F.plan — куда встали числа, обработка, углы, CUTOUT;
        место ухода снаружи стороны (shapeSlopeRoom), слой чертежа
        (shapeSlopeOutsSvg), место угла (shapeAngleSpot)

   Владелец, 03.12.2026: отвес у одной кромки стоял снаружи, у другой — внутри
   стекла, «это может путать: производство привыкло видеть отображение снаружи
   стекла» — теперь всегда снаружи, как у Smart-Shape; так же в мм и у всех фигур.
   «Отображение такое же, как у Smart-Shape: размер скоса — именно в конце скоса»,
   «почему вынесены вне?» — число у угла, в зазоре; «стрелочку показывать не нужно,
   направление фигура и так показывает, достаточно размера и пунктирной линии».
   «Его можно будет двигать туда, где удобно»; «число затмило линию — чего тоже быть
   не должно». «В мм пропал размер по диагонали» — в мм рядом с прямым размером стоит
   длина вдоль скоса, когда её сотые другие (shapeSlopeDiag).
   ===================================================================== */
function shapeSlopeTextWidth(text,size){return dimPrintWide(text).length*(size||SHAPE_NOTE_FONT)*.56;}
/* Сколько места снаружи отвесной кромки занимает подпись ухода: размер стороны
   встаёт за ней. */
function shapeSlopeRoom(F,id){
  var o=(F.outs||[]).filter(function(x){return x.id===String(id);})[0];
  return o&&o.room||0;
}
function shapeSlopeBoxHit(a,b,pad){return a.x-pad<b.x+b.w&&a.x+a.w+pad>b.x&&a.y-pad<b.y+b.h&&a.y+a.h+pad>b.y;}
/* Отрезок задевает рамку. */
function shapeSlopeSegHit(p,q,r){
  var t0=0,t1=1,d=[q[0]-p[0],q[1]-p[1]],lo=[r.x,r.y],hi=[r.x+r.w,r.y+r.h];
  for(var k=0;k<2;k++){
    if(Math.abs(d[k])<1e-9){if(p[k]<lo[k]||p[k]>hi[k])return false;continue;}
    var u=(lo[k]-p[k])/d[k],v=(hi[k]-p[k])/d[k];
    t0=Math.max(t0,Math.min(u,v));t1=Math.min(t1,Math.max(u,v));if(t0>t1)return false;
  }
  return true;
}
/* Ряд прямого размера в мм: линия 44 px и серые дюймы за числом. */
var SHAPE_SLOPE_MM_ROW=56;
function shapeSlopeLean(p,q){return Math.min(Math.abs(p[0]-q[0]),Math.abs(p[1]-q[1]))>1e-7;}
/* Прямому размеру наклонной стены хватает места: напротив (Q — контур на листе)
   не стоит стена со своим размером. */
function shapeSlopeFree(Q,a,b,n,off){
  /* Размерная линия стоит от дальнего конца стены. */
  var end=function(k){return n[k]>0?Math.max(a[k],b[k]):n[k]<0?Math.min(a[k],b[k]):(a[k]+b[k])/2;},m=[end(0),end(1)],from=[m[0]+n[0],m[1]+n[1]],far=[m[0]+n[0]*2*(off+26),m[1]+n[1]*2*(off+26)];
  return !Q.some(function(c,i){return shapeSlopeCross(from,far,c,Q[(i+1)%Q.length]);});
}
/* Рёбра на листе: куда смотрит, ряд размера, прямой ли он (тот же расчёт, что у
   подписей сторон в shape/drawing). ctx — {def, result, mm, smart, clean, busy}. */
function shapeSlopeEdges(points,ids,F,straight,ctx){
  var n=points.length,Q=points.map(function(p){return shapeAt(F,p);}),cw=fabSignedArea(points)<0,sides=shapeEdgeSides(ctx.def,F),lanes={},count={},lane={};
  /* Прямая между радиусами — размер до угла, как на листе (shapeSharpEnds): sp, sq — концы в дюймах, sa, sb — на листе. */
  var SS=shapeSharpSegs(points,ids,ctx.def),sharp=function(e){
    var k=SS.at[e.i],s=SS.segs[k];if(!straight[e.i]||!s||!s.line||s.pts.length!==2||!shapeSharpWanted(ctx.def,e.id))return e;
    var r=shapeSharpEnds(SS.segs,k);if(!(r.ext[0]||r.ext[1]))return e;
    return Object.assign(e,{sp:r.p,sq:r.q,sa:shapeAt(F,r.p),sb:shapeAt(F,r.q)});
  };
  var side=function(i){
    var a=Q[i],b=Q[(i+1)%n],L=Math.hypot(b[0]-a[0],b[1]-a[1])||1,nx=(b[1]-a[1])/L*(cw?1:-1),ny=-(b[0]-a[0])/L*(cw?1:-1);
    return {nx:nx,ny:ny,key:Math.abs(nx)>Math.abs(ny)?(nx>0?'R':'L'):(ny>0?'B':'T')};
  };
  ids.forEach(function(id){count[id]=(count[id]||0)+1;});
  return points.map(function(p,i){
    var k=(i+1)%n,a=Q[i],b=Q[k],s=side(i),flat=Math.abs(b[0]-a[0])>Math.abs(b[1]-a[1]),lean=shapeSlopeLean(p,points[k]),near=straight[i]?shapeNearAxisOf(p,points[k],Math.max(F.W,F.H)):'';
    if(lane[ids[i]]==null){var g=side((i+Math.floor(count[ids[i]]/2))%n).key;lane[ids[i]]=ctx.mm||ctx.lite||ctx.smart?0:lanes[g]||0;lanes[g]=(lanes[g]||0)+1;}
    var e={i:i,id:String(ids[i]),p:p,q:points[k],a:a,b:b,mx:(a[0]+b[0])/2,my:(a[1]+b[1])/2,nx:s.nx,ny:s.ny,key:s.key,flat:flat,lane:lane[ids[i]],near:near,base:sides.base(s.key),
      ops:shapeEdgeOps(ctx.def,ids[i]).map(shapeOpText).join(' + '),side:flat?(s.ny>0?1:-1):(s.nx>0?1:-1)};
    e.dim=!!near&&straight[i]&&!(!ctx.smart&&lean&&F.px&&!shapeSlopeFree(Q,a,b,flat?[0,e.side]:[e.side,0],ctx.mm||ctx.lite?SHAPE_SLOPE_MM_ROW:e.base));
    return sharp(e);
  });
}
/* Размер стороны на листе: линия, выносные, середина числа. У Smart-Shape цепочка
   стороны — от габарита листа (shapeAnnChains). full — сторона во всю фигуру: в мм
   её число — общий габарит. */
function shapeSlopeDim(e,F,ctx){
  var A=e.sa||e.a,B=e.sb||e.b,run=shapeNearAxisRun(e.sp||e.p,e.sq||e.q),full=(ctx.mm||ctx.lite)&&Math.abs(run-(e.flat?F.W:F.H))<1/1600,room=e.flat?0:shapeSlopeRoom(F,e.id),c=e.flat?1:0,
      off=full?112:ctx.mm||ctx.lite?Math.max(ctx.clean?50:44,room,e.base-(F.px?0:8)):Math.max(18,Math.max(e.base,room)+e.lane*16),
      from=e.side>0?Math.max(A[c],B[c]):Math.min(A[c],B[c]),at=from+e.side*off,
      put=function(v,w){return e.flat?[v,w]:[w,v];},x1=A[1-c],x2=B[1-c],text=ctx.mm?'('+shapeMmText(run)+')':shapeDrawingDim(run),
      w=dimPrintWide(text).length*(ctx.mm?14.5:SHAPE_DIM_FONT)*.56+6,h=ctx.mm?28:14,lead=at+e.side*(ctx.mm?19:ctx.lite?13:14),mid=(x1+x2)/2;
  if(ctx.smart){
    /* Цепочка Smart-Shape: число левее или выше своей линии. */
    var bx=shapeBoxPx(F),C=shapeAnnChainOff(ctx.def,bx,F.outs,1);
    at=e.flat?(e.side>0?bx.bottom+C.B:bx.top-C.T):(e.side>0?bx.right+C.R:bx.left-C.L);lead=at-14;
  }
  return {full:full,flat:e.flat,line:[put(x1,at),put(x2,at)],feet:ctx.smart?[]:[[A,put(x1,at+e.side*5)],[B,put(x2,at+e.side*5)]],at:mid,lead:lead,span:Math.abs(x2-x1),w:w,h:h,
    box:function(d,ex){var v=mid+d,l=lead+e.side*(ex||0);return e.flat?{x:v-w/2,y:l-h/2,w:w,h:h,own:e.i}:{x:l-h/2,y:v-w/2,w:h,h:w,own:e.i};}};
}
/* Линии листа, которые число не закрывает: контур, размеры сторон с выносными. */
function shapeSlopeLines(E,F,ctx){
  var out=E.map(function(e){return {p:e.a,q:e.b,glass:true,own:e.i};}),ends={};
  E.forEach(function(e){
    if(!e.dim||(ctx.inner||[]).indexOf(e.id)>=0)return;
    var d=shapeSlopeDim(e,F,ctx);
    if(!d.full)out.push({p:d.line[0],q:d.line[1],own:e.i,dim:true});
    d.feet.forEach(function(f){out.push({p:f[0],q:f[1],own:e.i,foot:true});});
    if(d.full)ends[e.flat?'h':'v']=true;
  });
  /* Размеры меток — те самые, что нарисует экран (F.dims). */
  (F.dims||[]).forEach(function(o){
    shapeSlopeChainLines(o).forEach(function(l,k){
      /* Чужое число у самой стрелки читается как её размер: линия занята и чуть дальше концов. */
      var L=Math.hypot(l[1][0]-l[0][0],l[1][1]-l[0][1])||1,ux=ctx.dxf&&!k?(l[1][0]-l[0][0])/L*18:0,uy=ctx.dxf&&!k?(l[1][1]-l[0][1])/L*18:0;
      out.push({p:[l[0][0]-ux,l[0][1]-uy],q:[l[1][0]+ux,l[1][1]+uy],own:shapeSlopeChainKey(o),dim:true});
    });
  });
  ((ctx.result&&ctx.result.featureGeometry||{}).cutouts||[]).forEach(function(c){var r=shapeCutoutRadiusSpot(c,F);if(r)out.push({p:r.at,q:[r.at[0]+16,r.at[1]-16]});});
  /* Выносные общего габарита в мм — от крайних точек стекла влево и вниз. */
  if(ctx.mm||ctx.lite)out=out.concat(shapeSlopeOverallFeet(E,F,ends));
  return out;
}
function shapeSlopeOverallFeet(E,F,ends){
  var out=[];
  ['v','h'].forEach(function(axis){
    if(ends[axis])return;
    var k=axis==='v'?1:0,P=E.map(function(e){return e.a;});
    [1,-1].forEach(function(s){
      var m=Math.max.apply(null,P.map(function(p){return s*p[k];})),near=P.filter(function(p){return s*p[k]>m-.01;}).reduce(function(x,y){return axis==='v'?(y[0]<x[0]?y:x):(y[1]>x[1]?y:x);});
      out.push({p:near,q:axis==='v'?[shapeBoxPx(F).left-118,near[1]]:[near[0],shapeBoxPx(F).bottom+118],foot:true});
    });
  });
  return out;
}
/* Отступ общего габарита от стекла: за рядом размеров своей стороны и за
   размерами её фурнитуры. full — сторона во всю фигуру есть, её число — габарит. */
function shapeOverallGap(F,sides,clean,rows,pushed,key,full){
  var v=key==='L'||key==='R',gap=clean||!full?104:v?48:44,base=sides.base(key),row=rows[key];
  if(F.px)return Math.max(v&&full?48:gap,base,row&&row+66,v?48+pushed[key]:0);
  /* Лист в мм: габарит — за лесенкой и столбцом раскладки (shapeEdgeSides mun), а не поверх них. */
  return Math.max(gap,base>110?base:0,row>52?row+66:0,sides.mun&&sides.mun[key]?base+30:0);
}
/* Под шапкой листа (PRODUCTION DRAWING и строка под ней). */
var SHAPE_TITLE_ROOM=64;
/* Габарит за лесенкой раскладки: отступ от неё и само число. */
var SHAPE_MUN_OVERALL=64;
/* Сколько полю листа не хватает: габарит за размерами двух-трёх петель уходил за
   край листа. Дюймовый чертёж с пресетом вмещает две, дальше — по ряду на метку. */
function shapeSlopePads(points,ids,F,ctx){
  /* Лесенка раскладки (shapeEdgeSides mun) тоже: габарит встаёт за ней, а сверху ещё шапка листа — иначе на большой сетке
     габарит уходил за край листа (владелец, 09.12.2026: «даты могут выгнать основные размеры из чертежа»). */
  if(!ctx.mm&&!ctx.lite){var S=shapeEdgeSides(ctx.def),m=S.mfg,bx=shapeBoxPx(F),has={L:bx.left,R:F.vw-bx.right,T:bx.top,B:F.vh-bx.bottom},p={};Object.keys(m).forEach(function(k){p[k]=m[k]>2?(m[k]-2)*SHAPE_MARK_ROW+(k==='T'?SHAPE_TITLE_ROOM:0):0;
    if(S.mun[k]){var need=S.base(k)+SHAPE_MUN_OVERALL+(k==='T'?SHAPE_TITLE_ROOM:0);p[k]=Math.max(p[k],Math.ceil(need-has[k]));}});return p;}
  var E=shapeSlopeEdges(points,ids,F,shapeSlopeStraight(points,ids),ctx),box=shapeBoxPx(F),sides=shapeEdgeSides(ctx.def,F),rows={L:0,R:0,T:0,B:0},pushed={L:0,R:0},full={},row=ctx.clean?50:44;
  E.forEach(function(e){
    if(!e.near)return;
    var room=e.flat?0:shapeSlopeRoom(F,e.id);
    if(Math.abs(shapeNearAxisRun(e.sp||e.p,e.sq||e.q)-(e.flat?F.W:F.H))<1/1600){full[e.key]=true;if(!e.flat)pushed[e.key]=Math.max(pushed[e.key],room-48);return;}
    if(!e.dim)return;
    var off=Math.max(row,room,e.base-(F.px?0:8));
    rows[e.key]=Math.max(rows[e.key],off);if(!e.flat)pushed[e.key]=Math.max(pushed[e.key],off-row);
  });
  var rect=E.length===4&&E.every(function(e){return e.near&&!shapeSlopeLean(e.p,e.q);});
  var h=!full.L&&full.R?'R':'L',w=!full.B&&full.T?'T':'B',has={L:box.left,R:F.vw-box.right,T:box.top,B:F.vh-box.bottom},num={L:30,R:34,T:28,B:ctx.mm?28:12},pad={};
  ['L','R','T','B'].forEach(function(k){
    /* У прямоугольника габарит — с четырёх сторон (shapeMetricLayerSvg): место нужно и сверху, и справа. */
    var need=k===h||k===w||rect?shapeOverallGap(F,sides,ctx.clean,rows,pushed,k,k===h||k===w?(k===h?full.L||full.R:full.B||full.T):true)+num[k]:rows[k]+(ctx.mm?42:26);
    pad[k]=need>has[k]?Math.ceil(need-has[k])+(k==='T'?SHAPE_TITLE_ROOM:0):0;
  });
  /* Узкая высокая фигура: верхний размер ложился на шапку листа. */
  if(ctx.dxf){
    var heads=[[0,340,66],[F.vw-320,320,44],[F.vw-180,180,112]],gap=w==='T'?shapeOverallGap(F,sides,ctx.clean,rows,pushed,'T',true):0;
    E.forEach(function(e){
      if(!e.dim||e.key!=='T')return;
      var d=shapeSlopeDim(e,F,ctx),s=F.plan&&F.plan.slide[e.id]||[0,0],b=d.full?{x:d.at-d.w/2,y:box.top-gap-30,w:d.w}:d.box(s[0],s[1]);
      heads.forEach(function(q){if(b.x<q[0]+q[1]&&b.x+b.w>q[0]&&b.y<q[2])pad.T=Math.max(pad.T,Math.ceil(q[2]-b.y)+4);});
    });
  }
  return pad;
}
/* Что уже занято на листе: числа размеров на своих местах, метки и числа их
   размеров, отверстия, вырезы, штампы. */
/* Число стороны на листе не стоит: его заменил размер 2D sketch или подпись выемки (shape/found-works). */
function shapeSlopeNoted(e,ctx){return (ctx.notes||[]).some(function(n){return n.hide==='edge:'+e.id;})||(ctx.inner||[]).indexOf(e.id)>=0;}
function shapeSlopeBlocks(E,F,ctx){
  /* Число стороны, которое заменил размер 2D sketch, места не держит. */
  var noted=function(e){return shapeSlopeNoted(e,ctx);};
  var boxes=[],busy=ctx.busy||{},fg=ctx.result&&ctx.result.featureGeometry||{},
      at=function(x,y,w,h,own){boxes.push({x:x-w/2,y:y-h/2,w:w,h:h,own:own});};
  E.forEach(function(e){
    /* Числа сторон выемки нет вовсе — ни оно, ни его линия места не держат: «9 1/4» петли стоит на своей линии. */
    if((ctx.inner||[]).indexOf(e.id)>=0)return;
    if(e.dim){
      var d=shapeSlopeDim(e,F,ctx);if(!d.full)boxes.push(Object.assign(d.box(0),{num:true}));
    }else if(!noted(e)&&(e.near||shapeNearAxisRun(e.p,e.q)>Math.max(F.W,F.H)*.03)){
      at(e.mx+e.nx*22,e.my+e.ny*22,e.flat?70:34,e.flat?34:70,e.i);if(e.near)boxes[boxes.length-1].num=true;
    }
  });
  (busy.marks||[]).forEach(function(p){var c=shapeAt(F,p);
    /* Зажим — внутри стекла у кромки (B4): место занято там, где он нарисован. */
    if(p.in){var q=shapeAt(F,[p[0]+p.in[0],p[1]+p.in[1]]),L=Math.hypot(q[0]-c[0],q[1]-c[1])||1;c=[c[0]+(q[0]-c[0])/L*13,c[1]+(q[1]-c[1])/L*13];}
    boxes.push({x:c[0]-16,y:c[1]-16,w:32,h:32,mark:true});});
  (F.dims||[]).forEach(function(o){shapeSlopeChainBoxes(o).forEach(function(x){boxes.push(Object.assign(x,{own:shapeSlopeChainKey(o),num:true}));});});
  (busy.holes||[]).forEach(function(h){var c=shapeAt(F,h.at),d=Math.max(8,Math.min(28,h.d*F.sc))+2;at(c[0],c[1],d,d);});
  boxes=boxes.concat(F.bars||[]);
  (fg.holes||[]).forEach(function(h){var c=shapeAt(F,h.center);at(c[0],c[1],h.diameter*F.sc+6,h.diameter*F.sc+6);});
  (fg.cutouts||[]).forEach(function(c){
    var R=shapeCutoutAt(F,c),q=[[0,0],[1,0],[1,1],[0,1]].map(function(u){return R([c.x+c.width*u[0],c.y+c.height*u[1]]);}),b=fabEdgeBounds(q);
    boxes.push({x:b.minX,y:b.minY,w:b.maxX-b.minX,h:b.maxY-b.minY});
    var r=shapeCutoutRadiusSpot(c,F);if(r)boxes.push({x:r.at[0]+18,y:r.at[1]-31,w:dimPrintWide(r.text).length*7.4+2,h:13});
  });
  (fg.stamps||[]).forEach(function(s){var c=shapeAt(F,s.point);boxes.push({x:c[0]-42,y:c[1]-9,w:84,h:18,mark:true});});
  return boxes;
}
/* Размер метки (shapeDimChainSvg на экране): линия с выносными, рамка числа —
   на обычном месте или сдвинутого на d вдоль линии, по сторону side. У размера
   вдоль наклонной кромки число повёрнуто — рамок несколько, по его длине. */
function shapeSlopeChainKey(o){return 'd:'+o.id+':'+o.axis;}
function shapeSlopeChainAt(o,p){
  var t=o.turn,r=t?t.ang*Math.PI/180:0;
  return t?[t.x+p[0]*Math.cos(r)-p[1]*Math.sin(r),t.y+p[0]*Math.sin(r)+p[1]*Math.cos(r)]:p;
}
function shapeSlopeChainPos(o){return o.pos+o.dir*shapeDimChainShift(o);}
/* В мм у дюймового числа — знак дюйма. */
/* raw — число уже в единицах листа (размеры раскладки: мм на листе в мм, без знака дюйма). */
function shapeSlopeChainText(o){return o.text+(!o.raw&&o.T&&(o.T.metric||o.T.inchMark)&&!/″$/.test(o.text)?'″':'');}
function shapeSlopeChainLines(o){
  var pos=shapeSlopeChainPos(o),put=function(p,far){return shapeSlopeChainAt(o,o.vertical?[far?p[0]:pos,p[1]]:[p[0],far?p[1]:pos]);},out=[[put(o.a),put(o.b)]];
  if(o.witness)[o.a,o.b].forEach(function(p){out.push([put(p,true),put(p)]);});
  return out;
}
function shapeSlopeChainBoxes(o,d,side,flat){
  var pos=shapeSlopeChainPos(o),w=dimPrintWide(shapeSlopeChainText(o)).length*10.8,mid,l,n,i,c,out=[];
  side=side||o.side;d=d||0;flat=flat==null?o.flat:flat;
  if(o.vertical){
    mid=(o.mid!=null?o.mid:(o.a[1]+o.b[1])/2)+d;
    return [flat?{x:side>0?pos+8:pos-8-w,y:mid-8,w:w,h:15}:{x:pos+(side>0?5:-33),y:mid-w/2,w:15,h:w}];
  }
  mid=(o.mid!=null?o.mid:(o.a[0]+o.b[0])/2)+d;l=pos+(side>0?Math.max(19,(+o.lift||0)+15):-Math.max(11,(+o.lift||0)+3))-6;
  if(o.upright)return [{x:mid-8,y:pos-12-w,w:16,h:w}];
  if(!o.turn)return [{x:mid-w/2,y:l-8,w:w,h:15}];
  for(n=Math.max(2,Math.round(w/12)),i=0;i<n;i++){c=shapeSlopeChainAt(o,[mid-w/2+w*(i+.5)/n,l]);out.push({x:c[0]-8,y:c[1]-8,w:16,h:16});}
  return out;
}
/* Число размера метки: на своём месте, вдоль линии, по другую её сторону, за её
   концом; короткое вертикальное — ещё и прямо. */
function shapeSlopeChainSpot(o,F,glass){
  var key=shapeSlopeChainKey(o),own=F.blocks.filter(function(b){return b.own===key;}),hit=null;
  if(o.turn||shapeSlopeClear(F,own[0],key))return;
  var span=o.vertical?Math.abs(o.b[1]-o.a[1]):Math.abs(o.b[0]-o.a[0]),w=own[0][o.vertical&&!o.flat?'h':'w'],inside=Math.max(0,(span-w)/2);
  /* Размер на стекле — число тоже на стекле; нет там места — снаружи. */
  [true,false].some(function(within){
    if(within&&o.axis==='e')return false;
    /* Просвет раскладки подписан в своей ячейке: рядом — уже чужой. */
    return (o.cell?[[0,inside]]:[[0,inside],[inside,span/2+w/2+60]]).some(function(range){
      return [o.side,-o.side].some(function(side){
        return (o.vertical?[!!o.flat,!o.flat]:[false]).some(function(flat){
          for(var d=range[0];d<=range[1]&&!hit;d+=3)[1,-1].forEach(function(s){
            var box=shapeSlopeChainBoxes(o,s*d,side,flat)[0];
            if(!hit&&(!within||fabPointInPoly([box.x+box.w/2,box.y+box.h/2],glass))&&shapeSlopeClear(F,box,key)){hit={d:s*d,side:side,flat:flat};Object.assign(own[0],box);}
          });
          return !!hit;
        });
      });
    });
  });
  if(hit)F.plan.dim[o.id+':'+o.axis]=hit;
}
/* Рамка не задевает ни линий листа, ни занятых мест. */
function shapeSlopeClear(F,box,own){
  var r={x:box.x-2.5,y:box.y-2,w:box.w+5,h:box.h+4};
  return !(F.lines||[]).some(function(l){return !(own!=null&&l.own===own&&l.dim)&&shapeSlopeSegHit(l.p,l.q,r);})&&!(F.blocks||[]).some(function(b){return !(own!=null&&b.own===own&&b.num)&&shapeSlopeBoxHit(box,b,1);});
}
/* План листа. Порядок: уходы → числа размеров → обработка → углы → CUTOUT; каждая
   подпись обходит стоящие раньше, первое место каждой — обычное. */
function shapeSlopePlan(points,ids,F,fmt,geo,ctx){
  ctx.ids=ids;ctx.inner=ctx.dxf&&ctx.def?shapeFoundInnerEdges(ctx.def):[];
  var straight=shapeSlopeStraight(points,ids),own=points.map(function(p,i){return straight[i]&&!!shapeSlopeOut(p,points[(i+1)%points.length]);});
  /* Фигура без малого ухода — как раньше; угол, включённый на ней, тоже обходит занятое. */
  var layout=ctx.def&&ctx.def.drawingLayout||{},angle=!ctx.mm&&!ctx.angles&&Object.keys(layout).some(function(k){return k.indexOf('angle:')===0&&layout[k].show===true;});
  if(!ctx.dxf&&!F.px&&(ctx.noOuts||!own.some(Boolean))&&!angle&&!(ctx.notes||[]).length)return;
  var E=shapeSlopeEdges(points,ids,F,straight,ctx),plan={dxf:!!ctx.dxf,slide:{},num:{},diag:[],short:{},op:{},angle:[],cut:{},dim:{},arc:{},legs:{}};
  F.dims=ctx.busy&&ctx.busy.dims?ctx.busy.dims(F,points):[];F.bars=ctx.busy&&ctx.busy.bars?ctx.busy.bars(F,points):[];
  F.blocks=shapeSlopeBlocks(E,F,ctx);F.lines=shapeSlopeLines(E,F,ctx);F.plan=plan;
  if(!ctx.noOuts)F.outs=shapeSlopeOuts(points,ids,F,fmt,geo,straight,ctx.mm);
  F.blocks=shapeSlopeBlocks(E,F,ctx);F.lines=shapeSlopeLines(E,F,ctx);
  F.outs.forEach(function(o){F.blocks.push(Object.assign({mark:true},o.box));F.lines.push({p:o.a,q:o.corner});if(o.lead)F.lines.push({p:o.at,q:o.lead});});
  /* Число размера скользит вдоль своей линии, встаёт за её концом, а негде и там —
     дальше от стекла с тонкой выноской. Число вдоль кромки — с другой её стороны. */
  /* Короткая прямая между большими сторонами — настоящий срез, а не кусочек кривой из мелких отрезков. */
  var many={},n=E.length;E.forEach(function(e){many[e.id]=(many[e.id]||0)+1;});
  var lone=function(e){return many[e.id]===1&&[E[(e.i-1+n)%n],E[(e.i+1)%n]].every(function(o){return straight[o.i]||o.near||many[o.id]>=8;});};
  E.forEach(function(e){
    if(ctx.smart||!e.near&&!(ctx.dxf&&(straight[e.i]||lone(e))))return;
    if(ctx.inner&&ctx.inner.indexOf(e.id)>=0)return;
    if(ctx.dxf&&!ctx.mm&&!e.near&&!straight[e.i]&&lone(e)){shapeSlopeShort(e,F,ctx);return;}
    if(!e.near){if(!shapeSlopeNoted(e,ctx))shapeSlopeSlantSpot(e,F,ctx,E);return;}
    var own=F.blocks.filter(function(b){return b.own===e.i&&b.num;})[0],hit=null;
    if(!e.dim){plan.num[e.id]=shapeSlopeNumSpot(e,F,ctx);return;}
    var d=shapeSlopeDim(e,F,ctx),lim=d.span/2+d.w/2+14;if(d.full)return;
    /* У фигуры из точек число сперва ищет место вне стекла: внутри ещё встанут обработка и углы. */
    var glass=E.map(function(x){return x.a;}),off=function(b){return !fabPointInPoly([b.x+b.w/2,b.y+b.h/2],glass);};
    [!!ctx.dxf,false].some(function(outside){
      return [0,16,32,50].some(function(ex){
        for(var k=0;k*4<=lim+(ex?24:0)&&!hit;k++)[1,-1].forEach(function(s){var b=d.box(s*k*4,ex);if(!hit&&(!outside||off(b))&&shapeSlopeClear(F,b,e.i))hit=[s*k*4,ex];});
        return !!hit;
      });
    });
    plan.slide[e.id]=hit||[0,0];
    if(own&&hit)Object.assign(own,d.box(hit[0],hit[1]));
  });
  if(ctx.mm)E.forEach(function(e){if(e.near)shapeSlopeDiagSpot(e,F);});
  F.dims.forEach(function(o){shapeSlopeChainSpot(o,F,E.map(function(e){return e.a;}));});
  /* Размеры 2D sketch: прямая между точками — раньше углов, остальные — последними. */
  var notes=ctx.notes||[];if(notes.length)shapeSketchNotePlan(notes.filter(function(x){return x.k==='dist';}),F,ctx.mm);
  if(ctx.dxf){shapeSlopeRadii(E,F,ctx);shapeSlopeDxfOps(E,F,ctx);}else E.forEach(function(e){if(e.ops)shapeSlopeOpSpot(e,F,ctx);});
  shapeSlopeAngles(points,F,ctx);
  ((ctx.result&&ctx.result.featureGeometry||{}).cutouts||[]).forEach(function(c,i){shapeSlopeCutSpot(c,i,F,ctx);});
  if(notes.length)shapeSketchNotePlan(notes.filter(function(x){return x.k!=='dist';}),F,ctx.mm);
}
/* Число вдоль почти ровной кромки (тесный вырез): на обычном месте, дальше по
   кромке или с её другой стороны, на стекле. Место — сдвиг от обычного. */
function shapeSlopeNumSpot(e,F,ctx){
  var len=Math.hypot(e.b[0]-e.a[0],e.b[1]-e.a[1])||1,ux=(e.b[0]-e.a[0])/len,uy=(e.b[1]-e.a[1])/len,ang=Math.atan2(uy,ux),off=ctx.mm?(ctx.clean?23:15)+8:ctx.lite?23:20+e.lane*20,
      w=ctx.mm?('('+shapeMmText(shapeNearAxisRun(e.sp||e.p,e.sq||e.q))+')').length*14.5*.56+4:dimPrintWide(shapeDrawingDim(shapeNearAxisRun(e.sp||e.p,e.sq||e.q))+(e.ops?' '+e.ops:'')).length*SHAPE_DIM_FONT*.56+4,h=ctx.mm?28:15,own=F.blocks.filter(function(b){return b.own===e.i&&b.num;})[0],hit=null;
  /* Повёрнутый текст растёт от базовой линии: его середина — в стороне от точки. */
  if(ang>Math.PI/2)ang-=Math.PI;if(ang<-Math.PI/2)ang+=Math.PI;
  var up=ctx.mm||ctx.lite?0:SHAPE_DIM_FONT*.35,cx=e.mx+e.nx*off+Math.sin(ang)*up,cy=e.my+e.ny*off-Math.cos(ang)*up,dist=(cx-e.mx)*e.nx+(cy-e.my)*e.ny;
  [0,-2*dist,16,-2*dist-16].some(function(d){
    for(var k=0;k*4<=Math.max(16,len/2)&&!hit;k++)[1,-1].forEach(function(s){
      if(hit)return;
      var dx=e.nx*d+ux*s*k*4,dy=e.ny*d+uy*s*k*4,x=cx+dx,y=cy+dy,box=e.flat?{x:x-w/2,y:y-h/2,w:w,h:h,own:e.i,num:true}:{x:x-h/2,y:y-w/2,w:h,h:w,own:e.i,num:true};
      if(shapeSlopeClear(F,box,e.i)){hit=[dx,dy];if(own)Object.assign(own,box);}
    });
    return !!hit;
  });
  return hit||[0,0];
}
/* Повёрнутая строка: рамки по её длине — одна рамка на наклонную занимала бы лист. */
function shapeSlopeTurned(x,y,w,h,ang){
  var n=Math.max(1,Math.ceil(w/h)),c=Math.cos(ang),s=Math.sin(ang),k=h*(1+Math.min(Math.abs(c),Math.abs(s))*.3),out=[],i,t;
  if(Math.abs(s)<.02)return [{x:x-w/2,y:y-h/2,w:w,h:h}];
  if(Math.abs(c)<.02)return [{x:x-h/2,y:y-w/2,w:h,h:w}];
  for(i=0;i<n;i++){t=(i+.5)/n*w-w/2;out.push({x:x+c*t-k/2,y:y+s*t-k/2,w:k,h:k});}
  return out;
}
function shapeSlopeWide(text,size){var w=0;dimPrintWide(text).split('').forEach(function(ch){w+=/[0-9A-Za-z×]/.test(ch)?.57:.33;});return w*size+4;}
function shapeSlopeReadable(dx,dy){var a=Math.atan2(dy,dx);if(a>Math.PI/2)a-=Math.PI;if(a<-Math.PI/2)a+=Math.PI;return a;}
/* Длина косой кромки фигуры из точек — вдоль неё: занято (пунктир отвеса, чужое число) — дальше по кромке, дальше от неё,
   по другую сторону (проверка 192 фигур, 04.12.2026: «60» стояло на отвесе). */
function shapeSlopeSlantSpot(e,F,ctx,E){
  var len=Math.hypot(e.b[0]-e.a[0],e.b[1]-e.a[1])||1;if(len<14)return shapeSlopeShort(e,F,ctx);
  var ux=(e.b[0]-e.a[0])/len,uy=(e.b[1]-e.a[1])/len,ang=shapeSlopeReadable(ux,uy),off=23+(ctx.mm?8:0),real=Math.hypot(e.q[0]-e.p[0],e.q[1]-e.p[1]),
      legs=F.plan.legs[e.id]=shapeSlopeLegs(e,E,F,ctx),w=ctx.mm?shapeSlopeWide('('+shapeMmText(real)+')'+legs,14.5):shapeSlopeWide(shapeDrawingDim(real)+legs,SHAPE_DIM_FONT),h=ctx.mm?30:17,hit=null;
  F.blocks=F.blocks.filter(function(b){return b.own!==e.i;});
  /* У ступенчатого юнита внутри — меньший лайт со своими размерами: число только снаружи. */
  (ctx.stepped?[0,14,28,44,60]:[0,14,28,-2*off,-2*off-14]).some(function(d){
    for(var k=0;k*4<=Math.max(12,len/2)&&!hit;k++)[1,-1].forEach(function(s){
      if(hit)return;
      var x=e.mx+e.nx*(off+d)+ux*s*k*4,y=e.my+e.ny*(off+d)+uy*s*k*4,boxes=shapeSlopeTurned(x,y,w,h,ang);
      if(boxes.every(function(b){return shapeSlopeClear(F,b);}))hit={d:[x-e.mx-e.nx*off,y-e.my-e.ny*off],boxes:boxes};
    });
    return !!hit;
  });
  if(!hit&&len<60&&shapeSlopeShort(e,F,ctx))return;
  F.plan.num[e.id]=hit?hit.d:[0,0];
  (hit?hit.boxes:shapeSlopeTurned(e.mx+e.nx*off,e.my+e.ny*off,w,h,ang)).forEach(function(b){F.blocks.push(Object.assign({own:e.i},b));});
}
/* Сторона короче своего числа (срез угла 1 3/4 на листе 97″): число — рядом, прямо, с тонкой выноской. Вдоль кромки оно ложилось
   на соседнее — не прочитать (владелец, 22.12.2026, рейлинг клиента). */
function shapeSlopeShort(e,F,ctx){
  if(ctx.mm||!ctx.dxf)return false;
  var w=shapeSlopeWide(shapeDrawingDim(Math.hypot(e.q[0]-e.p[0],e.q[1]-e.p[1])),SHAPE_DIM_FONT)+4,h=17,hit=null,base=Math.atan2(e.ny,e.nx);
  F.blocks=F.blocks.filter(function(b){return b.own!==e.i;});
  [26,36,48,62,80,100].some(function(d){return [0,25,-25,50,-50,75,-75,100,-100].some(function(g){
    var t=base+g*Math.PI/180,u=[Math.cos(t),Math.sin(t)],x=e.mx+u[0]*(d+Math.abs(u[0])*w/2),y=e.my+u[1]*(d+h/2*Math.abs(u[1])),box={x:x-w/2,y:y-h/2,w:w,h:h,own:e.i};
    if(box.x<4||box.y<4||box.x+w>F.vw-4||box.y+h>F.vh-4||!shapeSlopeClear(F,box))return false;
    hit={x:x,y:y,from:[e.mx+u[0]*4,e.my+u[1]*4],to:[Math.max(box.x,Math.min(box.x+w,e.mx+u[0]*(d-2))),Math.max(box.y,Math.min(box.y+h,e.my+u[1]*(d-2)))]};F.blocks.push(box);F.lines.push({p:hit.from,q:hit.to});return true;
  });});
  if(hit)F.plan.short[e.id]=hit;return !!hit;
}
/* Катеты среза угла, которых нет среди размеров листа: «9 7/16 (8 × 5)» — срез размечают по катетам. */
function shapeSlopeLegs(e,E,F,ctx){
  var n=E.length,a=E[(e.i-1+n)%n],b=E[(e.i+1)%n],dx=Math.abs(e.q[0]-e.p[0]),dy=Math.abs(e.q[1]-e.p[1]);
  if(!a.near||!b.near||a.near===b.near||Math.min(dx,dy)<1/16||Math.max(dx,dy)>Math.max(F.W,F.H)*.45)return '';
  var seen=function(v){return [F.W,F.H].concat(E.filter(function(x){return x.near;}).map(function(x){return shapeNearAxisRun(x.p,x.q);})).some(function(z){return Math.abs(z-v)<1/32;});};
  if(seen(dx)&&seen(dy))return '';
  var f=ctx.mm?shapeMmText:shapeDrawingDim;return ' ('+f(dx)+' × '+f(dy)+')';
}
/* Радиус дуги: короткая выноска на стекле (малый — снаружи), мимо чисел. Линия через весь лист от центра и радиус за краем
   листа у вогнутой дуги ничего не говорили цеху (04.12.2026). Дуга не касается соседей и её хорды нет среди размеров —
   хорда рядом: по радиусу и хорде её строят. */
function shapeSlopeRadii(E,F,ctx){
  /* Полуотверстие зовётся одним именем и на чертеже, и в Services (владелец, 23.12.2026: «система нашла chord, а сервис half hole»). */
  if(!ctx.mm&&ctx.result&&ctx.result.definition)ctx.halves=shapeFoundWorks(ctx.result.definition).filter(function(w){return w.kind==='half';});
  var groups={},order=[];E.forEach(function(e){if(!groups[e.id]){groups[e.id]=[];order.push(e.id);}groups[e.id].push(e);});
  order.forEach(function(id){
    var g=groups[id];if(g.length<8)return;
    var pts=g.map(function(e){return e.p;}).concat([g[g.length-1].q]),fit=shapeMetricArcFit(pts);if(!fit||fit.closed)return;
    var f=ctx.mm?function(v){return shapeMetricFormat(v*SHAPE_MM_PER_INCH);}:shapeDrawingDim,m=g[Math.floor(g.length/2)],M=m.a,n=E.length,C=shapeAt(F,[fit.cx,fit.cy]),rd=Math.hypot(C[0]-M[0],C[1]-M[1]),
        len=g.reduce(function(s,e){return s+Math.hypot(e.q[0]-e.p[0],e.q[1]-e.p[1]);},0),before=E[(g[0].i-1+n)%n],after=E[(g[g.length-1].i+1)%n],dir=function(e){return Math.atan2(e.q[1]-e.p[1],e.q[0]-e.p[0]);},
        turn=Math.abs(shapeMetricAngleDelta((dir(after)-dir(before))*180/Math.PI)),touch=Math.abs(turn-len/fit.r*180/Math.PI)<1.5,chord=Math.hypot(pts[0][0]-pts[pts.length-1][0],pts[0][1]-pts[pts.length-1][1]),
        seen=[F.W,F.H].concat(E.filter(function(x){return x.near&&groups[x.id].length<8;}).map(function(x){return shapeNearAxisRun(x.p,x.q);})).some(function(z){return Math.abs(z-chord)<1/32;}),
        half=ctx.halves&&ctx.halves.find(function(h){return Math.hypot(h.centre[0]-fit.cx,h.centre[1]-fit.cy)<1/32;}),
        text=half?shapeFoundDrawText(half,half.name.toUpperCase()):'R '+f(fit.r)+(touch||seen?'':' · chord '+f(chord)),w=dimPrintWide(text).length*14*.56+4,small=rd<90&&!fabPointInPoly([M[0]+m.nx*3,M[1]+m.ny*3],E.map(function(e){return e.a;})),hit=null,
        /* Полуотверстие подписано на стекле, как нотч: снаружи подпись ложилась на общий размер. */
        out=half?[-1,1]:[1,-1].map(function(s){return small?s:-s;});
    /* Сначала — на прямой из центра дуги через её середину (B2, заметка 88642: у вогнутой R 3 выноска шла ломаной вбок),
       с той стороны, где место есть; вбок от этой прямой — только если на ней всё занято. */
    /* Место числа общего размера — под серединой стекла и слева от неё. */
    var bx=shapeBoxPx(F),over=function(q){return [{x:(bx.left+bx.right)/2-52,y:bx.bottom+64,w:104,h:80},{x:bx.left-150,y:(bx.top+bx.bottom)/2-52,w:88,h:104}].some(function(o){return shapeSlopeBoxHit(q,o,0);});};
    var spot=function(ks){return out.some(function(s){return [30,46,64,86,112,150].some(function(d){return ks.some(function(k){
      var ux=m.nx*s,uy=m.ny*s,x=M[0]+ux*(d+Math.abs(ux)*w/2)-uy*k,y=M[1]+uy*(d+Math.abs(uy)*9)+ux*k,box={x:x-w/2,y:y-9,w:w,h:18};
      if(box.x<4||box.x+w>F.vw-4||box.y<4||box.y+18>F.vh-4||!shapeSlopeClear(F,box)||half&&over(box))return false;
      var ax=Math.abs(M[0]-x)-w/2,ay=Math.abs(M[1]-y)-9,from=!k?[M[0]+ux*(d-3),M[1]+uy*(d-3)]:ax>ay?[x+Math.sign(M[0]-x)*(w/2+3),y]:[x,y+Math.sign(M[1]-y)*11];
      if(F.blocks.some(function(b){return shapeSlopeSegHit(from,[M[0]+(from[0]-M[0])*.2,M[1]+(from[1]-M[1])*.2],b);}))return false;
      /* Выноска по радиусу не перечёркивает размерные линии. */
      if(!k&&F.lines.some(function(l){return l.dim&&fabSegCross(from,[M[0]+(from[0]-M[0])*.1,M[1]+(from[1]-M[1])*.1],l.p,l.q);}))return false;
      hit={x:x,y:y,from:from,to:M,text:text};F.blocks.push(box);F.lines.push({p:from,q:M});return true;
    });});});};
    spot([0])||spot([24,-24,52,-52,90,-90]);
    if(!hit){var ix=-m.nx,iy=-m.ny;hit={x:M[0]+ix*(40+Math.abs(ix)*w/2),y:M[1]+iy*49,from:[M[0]+ix*30,M[1]+iy*30],to:M,text:text};}
    F.plan.arc[id]=hit;
  });
}
/* Обработка кромки фигуры из точек: вдоль кромки внутри стекла, у середины; занято числом, меткой, углом — дальше по
   кромке, глубже, снаружи. Дуга — одна кромка из многих отрезков. */
function shapeSlopeDxfOps(E,F,ctx){
  var groups={},order=[];E.forEach(function(e){if(!groups[e.id]){groups[e.id]=[];order.push(e.id);}groups[e.id].push(e);});
  order.forEach(function(id){
    var g=groups[id],ops=g[0].ops;if(!ops)return;
    var L=g.map(function(e){return Math.hypot(e.b[0]-e.a[0],e.b[1]-e.a[1]);}),total=L.reduce(function(s,v){return s+v;},0)||1,w=ops.length*11*.6+4,h=12,hit=null;
    var at=function(t,off){
      var left=t*total,i=0;while(i<g.length-1&&left>L[i]){left-=L[i];i++;}
      var e=g[i],k=L[i]?left/L[i]:0,x=e.a[0]+(e.b[0]-e.a[0])*k-e.nx*off,y=e.a[1]+(e.b[1]-e.a[1])*k-e.ny*off;
      return {x:x,y:y,ang:shapeSlopeReadable(e.b[0]-e.a[0],e.b[1]-e.a[1])};
    };
    /* Кромка короче подписи: подпись — рядом, а не поверх неё. */
    var tiny=total<w+14;
    (tiny?[18,32,46,60,76,94,-16,-30,-44]:[18,32,46,-14,-28]).some(function(off){return (tiny?[.5,1,0,1.6,-.6,2.4,-1.4]:[.5,.42,.58,.34,.66,.26,.74,.18,.82]).some(function(t){
      var c=at(t,off);if(!shapeSlopeTurned(c.x,c.y,w,h,c.ang).every(function(b){return shapeSlopeClear(F,b);}))return false;
      hit=c;return true;
    });});
    hit=hit||at(.5,18);
    shapeSlopeTurned(hit.x,hit.y,w,h,hit.ang).forEach(function(b){F.blocks.push(b);});
    F.plan.op[id]=hit;
  });
}
/* Длина почти ровной кромки вдоль скоса, мм: лист показывает сотые, и у неё бывает
   своё число рядом с прямым (владелец, 03.12.2026: «в мм пропал размер по диагонали»).
   Не отличается — пусто. */
function shapeSlopeDiag(lengthMm,runMm){
  var text=shapeMetricFormat(lengthMm);return text!==shapeMetricFormat(runMm)?'('+text+')':'';
}
/* Место этого числа: вдоль кромки, на стекле; занято — дальше по ней, глубже, снаружи;
   у короткой кромки — в стороне, прямо, с тонкой выноской. */
function shapeSlopeDiagSpot(e,F){
  var text=shapeSlopeDiag(Math.hypot(e.q[0]-e.p[0],e.q[1]-e.p[1])*SHAPE_MM_PER_INCH,shapeNearAxisRun(e.p,e.q)*SHAPE_MM_PER_INCH);if(!text)return;
  var len=Math.hypot(e.b[0]-e.a[0],e.b[1]-e.a[1])||1,w=text.length*14.5*.56+4,hit=null;
  [-15,-30,16,-46].some(function(off){
    for(var k=0;k*6<=Math.max(0,len/2-w/2-8)&&!hit;k++)[1,-1].forEach(function(s){
      var x=e.mx+e.nx*off+(e.b[0]-e.a[0])/len*s*k*6,y=e.my+e.ny*off+(e.b[1]-e.a[1])/len*s*k*6,box=e.flat?{x:x-w/2,y:y-8,w:w,h:16}:{x:x-8,y:y-w/2,w:16,h:w};
      if(!hit&&shapeSlopeClear(F,box)){hit=[x,y];F.blocks.push(box);}
    });
    return !!hit;
  });
  if(!hit)[true,false].some(function(within){return [40,60,80,105,130].some(function(d){
    [0,.35,-.35,.7,-.7,1.05,-1.05,Math.PI,Math.PI-.5,Math.PI+.5].some(function(t){
      var c=Math.cos(t),s=Math.sin(t),ux=-e.nx*c+e.ny*s,uy=-e.ny*c-e.nx*s,x=e.mx+ux*(d+Math.abs(ux)*w/2),y=e.my+uy*d,box={x:x-w/2,y:y-8,w:w,h:16},lead=[x-(Math.abs(ux)>.5?Math.sign(ux)*(w/2+2):0),y-(Math.abs(ux)>.5?0:Math.sign(uy)*9)];
      if(within&&!fabPointInPoly([x,y],F.px)||!shapeSlopeClear(F,box)||F.blocks.some(function(b){return shapeSlopeSegHit([e.mx,e.my],lead,b);}))return false;
      hit=[x,y];hit.lead=lead;F.blocks.push(box);F.lines.push({p:[e.mx,e.my],q:lead});return true;
    });
    return !!hit;
  });});
  if(hit)F.plan.diag.push({from:[e.mx,e.my],spot:hit});
}
/* Тонкая выноска: число стоит не у своей линии или вершины. */
function shapeSlopeLeader(p,q){return '<line class="shape-slope-leader" x1="'+p[0]+'" y1="'+p[1]+'" x2="'+q[0]+'" y2="'+q[1]+'" stroke="#98a2b3" stroke-width=".8"/>';}
/* Обработка кромки (FP): на обычном месте у середины, а если там пунктир, число или
   метка — вдоль кромки, за отвесом, внутри стекла. */
function shapeSlopeOpSpot(e,F,ctx){
  var font=ctx.mm?9:ctx.smart?SHAPE_DIM_FONT:12,w=e.ops.length*font*.62+2,h=font,out=F.outs.filter(function(o){return o.id===e.id;})[0],
      first=ctx.smart?20+e.lane*20:ctx.mm?(e.dim?18:ctx.clean?40:52):14,up=ctx.mm?3:ctx.smart?font*.35:0;
  if(!e.dim&&!ctx.mm&&!ctx.smart)return;
  var axis=!ctx.mm&&!ctx.smart,nx=axis?(e.flat?0:e.side):e.nx,ny=axis?(e.flat?e.side:0):e.ny,spots=[[.5,first]];
  var ts=[.42,.58,.34,.66,.26,.74,.18,.82];
  ts.forEach(function(t){spots.push([t,first]);});
  if(out)[.5].concat(ts).forEach(function(t){spots.push([t,'out']);});
  [.5].concat(ts).forEach(function(t){spots.push([t,-12]);});
  var at=function(s){
    var x=e.a[0]+(e.b[0]-e.a[0])*s[0],y=e.a[1]+(e.b[1]-e.a[1])*s[0],off=s[1];
    if(off==='out')return e.flat?[x,out.a[1]+e.side*(font/2+5)]:[out.a[0]+e.side*(font/2+5),y];
    return [x+nx*off,y+ny*off-(off===first?up:0)];
  };
  var hit=null;
  spots.some(function(s){
    var c=at(s),box=e.flat?{x:c[0]-w/2,y:c[1]-h/2,w:w,h:h}:{x:c[0]-h/2,y:c[1]-w/2,w:h,h:w};
    if(!shapeSlopeClear(F,box))return false;
    hit=c;F.blocks.push(box);return true;
  });
  F.plan.op[e.id]=hit||at(spots[0]);
}
/* Углы, которые будут на листе: в мм — все, в дюймах — включённые. */
function shapeSlopeAngles(points,F,ctx){
  var n=points.length,Q=points.map(function(p){return shapeAt(F,p);}),area=fabSignedArea(Q)>=0?1:-1,layout=ctx.def&&ctx.def.drawingLayout||{},V=ctx.result&&ctx.result.geometry&&ctx.result.geometry.vertices||[];
  var arcs=[],put=[],ek=ctx.angles?shapeMetricEdgeKeys(points.map(function(p,i){return {edgeId:ctx.ids[i]};})):null;
  if(ctx.angles&&!ctx.mm)layout=shapeLiteAngles(ctx.result,layout,ctx.angles);
  points.forEach(function(p,i){
    var prev=Q[(i-1+n)%n],b=Q[i],next=Q[(i+1)%n],P=points[(i-1+n)%n],N=points[(i+1)%n],key='angle:p'+i;
    var deg=shapeMetricPositiveAngle(Math.atan2(P[1]-p[1],P[0]-p[0])-Math.atan2(N[1]-p[1],N[0]-p[0]))*180/Math.PI;if(fabSignedArea(points)<0)deg=360-deg;
    if(Math.abs(deg-180)<.5||ctx.dxf&&ctx.ids[i]===ctx.ids[(i-1+n)%n])return;
    if(!ctx.mm){
      if(ek)key=ctx.angles+'angle:'+ek[(i-1+n)%n]+'~'+ek[i];
      else V.forEach(function(v){if(Math.hypot(v.x-p[0],v.y-p[1])<1e-6)key='angle:'+v.id;});
      if(!layout[key]||layout[key].show!==true||Math.abs(deg-90)<.005||Math.abs(deg-270)<.005)return;
    }
    var a0=Math.atan2(next[1]-b[1],next[0]-b[0]),a1=Math.atan2(prev[1]-b[1],prev[0]-b[0]),span=area>0?shapeMetricPositiveAngle(a1-a0):shapeMetricPositiveAngle(a0-a1),
        l=Math.min(Math.hypot(prev[0]-b[0],prev[1]-b[1]),Math.hypot(next[0]-b[0],next[1]-b[1])),r=Math.max(12,Math.min(30,l*.24)),text=shapeMetricFormat(deg)+(ctx.mm?'(°)':'°');
    put.push([b,a0+area*span/2,r,ctx.mm?25:22,dimPrintWide(text).length*(ctx.mm?13.5:SHAPE_NOTE_FONT)*.56,span]);
    for(var j=0;j<6;j++)arcs.push({p:[b[0]+Math.cos(a0+area*span*j/6)*r,b[1]+Math.sin(a0+area*span*j/6)*r],q:[b[0]+Math.cos(a0+area*span*(j+1)/6)*r,b[1]+Math.sin(a0+area*span*(j+1)/6)*r],arc:true});
  });
  /* Сначала все дуги, потом числа: число не стоит и на чужой дуге. */
  F.lines=F.lines.concat(arcs);
  put.forEach(function(a){shapeAngleSpot({plan:F},a[0],a[1],a[2],a[3],a[4],a[5]);});
}
/* Надпись CUTOUT: над вырезом; задевает кромку или метку — сдвигается вбок, под
   вырез. Место — [x, базовая линия]. */
function shapeSlopeCutSpot(c,i,F,ctx){
  var R=shapeCutoutAt(F,c),top=R([c.x+c.width/2,c.y+c.height]),bottom=R([c.x+c.width/2,c.y]),text=shapeCutoutText(c,F),w=dimPrintWide(text).length*7.4+4,k=Math.max(w/2-Math.abs(c.width*F.sc)/2,0)+6,best=null;
  [top[1]-8-i*3,top[1]-24,bottom[1]+18,bottom[1]+34].forEach(function(y,yi){
    [0,k,-k,k+14,-k-14,k+30,-k-30,k+46,-k-46].forEach(function(dx){
      if(best)return;
      var x=(yi<2?top:bottom)[0]+dx,box={x:x-w/2,y:y-11,w:w,h:14};
      if(shapeSlopeClear(F,box)){best=[x,y];F.blocks.push(box);}
    });
  });
  F.plan.cut[c.id]=best||[top[0],top[1]-8-i*3];
}
/* Место числа угла: у дуги (r, зазор gap) по биссектрисе; занято — дальше по ней, а в узком
   стекле — снаружи у той же вершины. План (opts.plan — рамка F) считает место один
   раз, чертёж берёт готовое по вершине. Без скоса — обычное. */
function shapeAngleSpot(opts,b,mid,r,gap,w,span){
  var F=opts&&opts.plan,x=Math.cos(mid),y=Math.sin(mid),from=r+(F&&F.plan?Math.max(gap,Math.abs(x)*w/2+Math.abs(y)*8+5):gap);
  /* Острый угол: число встаёт там, где помещается между его сторонами. */
  if(span<(F&&F.plan?Math.PI:Math.PI/2-.01))[mid-span/2,mid+span/2].forEach(function(t){from=Math.max(from,Math.min(r+150,(Math.abs(Math.sin(t))*w/2+Math.abs(Math.cos(t))*8+4)/Math.sin(span/2)));});
  var at=function(k){return [b[0]+x*(from+k*14),b[1]+y*(from+k*14)];};
  if(!F||!F.plan)return at(0);
  var ready=F.plan.angle.filter(function(a){return Math.hypot(a.b[0]-b[0],a.b[1]-b[1])<.5;})[0];if(ready)return ready.spot;
  var spots=[0,1,2,3].map(at),sx=x<0?1:-1;
  /* Рядом с дугой, вдоль стороны угла. */
  [0,1,2,3].forEach(function(k){[mid-span/2,mid+span/2].forEach(function(t,i){
    var c=Math.cos(t),s=Math.sin(t),n=i?-1:1,d=r+6+Math.abs(c)*w/2+Math.abs(s)*8+k*14,o=Math.abs(s)*w/2+Math.abs(c)*8+6;
    spots.push([b[0]+c*d-s*o*n,b[1]+s*d+c*o*n]);
  });});
  /* Внутри не встало — рядом снаружи, за вершиной по той же биссектрисе (B3, заметки 88666, 88667: 50.80° уходило
     за размеры с длинной выноской). */
  var near=spots.length;[0,1,2].forEach(function(k){var d=Math.abs(x)*w/2+Math.abs(y)*8+12+k*16;spots.push([b[0]-x*d,b[1]-y*d]);});spots.push(at(4),at(5));
  [sx,-sx].forEach(function(side){[12,40,70,100].forEach(function(gap){[0,1,2,3,4].forEach(function(k){spots.push([b[0]+side*(w/2+gap),b[1]+(y<0?-1:1)*(16+k*18)]);});});});
  spots.push(at(6),at(8));
  /* Число ушло от вершины — тонкая выноска к её дуге, мимо других чисел. */
  var arc=[b[0]+x*r,b[1]+y*r],lead=function(p){return [p[0]+(p[0]>b[0]?-1:1)*(w/2+2),p[1]];},
      cross=function(p){return F.lines.some(function(l){return l.dim&&fabSegCross(arc,lead(p),l.p,l.q);});},
      fit=function(G){return spots.filter(function(p,i){return shapeSlopeClear(G,{x:p[0]-w/2,y:p[1]-8,w:w,h:16})&&(i<near||!F.blocks.some(function(c){return shapeSlopeSegHit(arc,lead(p),c);})&&(G!==F||!cross(p)));})[0];},
      hit=fit(F)||fit({lines:F.lines.filter(function(l){return !l.arc;}),blocks:F.blocks})||at(0);
  if(spots.indexOf(hit)>=near){hit.lead=lead(hit);F.lines.push({p:arc,q:hit.lead});}
  F.plan.angle.push({b:b,spot:hit});F.blocks.push({x:hit[0]-w/2,y:hit[1]-8,w:w,h:16});
  return hit;
}
/* Отступ числа от конца скоса, px: в самом конце — дальше, только если там занято. */
var SHAPE_SLOPE_END=[3,12,24,40,60,90,130];
/* Уходы фигуры: у каждой почти ровной или отвесной кромки. Отвес (уровень) —
   СНАРУЖИ стекла, через самую выступающую точку кромки, как у Smart-Shape
   (shapeAnnRefLines); уход — в КОНЦЕ скоса, у вершины, которая отошла: число в
   зазоре между отвесом и стеклом, не помещается — вплотную к отвесу или к самому
   углу. Из мест берётся первое, где число не задевает контур, отвес, размеры,
   метки, обработку и другие уходы; дальше от угла (с тонкой выноской) и на стекло —
   только если у угла его негде поставить. У скруглённого угла уход — от вершины
   до вершины. */
function shapeSlopeOuts(points,ids,F,fmt,geo,straight,mm){
  var n=points.length;if(n<3||!ids||ids.length!==n)return [];
  /* В мм число ухода — кеглем длин сторон в мм (14.5): «15.88» шире «5/8», и только так оно встаёт в зазор у отвесной
     стены, как в дюймах (аудит 04.12.2026, фигура владельца). Скос в мм показан чуть круче — shapeSlopeDisplay. */
  var V=geo&&geo.radiusMeta&&Object.keys(geo.radiusMeta).length?geo.vertices||[]:[],out=[],cw=fabSignedArea(points)<0,size=mm?14.5:SHAPE_NOTE_FONT,
      rows=points.map(function(p,i){
        if(!straight[i])return null;
        var q=points[(i+1)%n],vi=V.findIndex(function(v){return v.outEdge===ids[i];}),w=vi>=0?V[(vi+1)%V.length]:null,o=w?shapeSlopeOut([V[vi].x,V[vi].y],[w.x,w.y]):shapeSlopeOut(p,q);
        return o&&{i:i,o:o,q:q};
      }).filter(Boolean);
  if(!rows.length)return out;
  var Q=points.map(function(p){return shapeAt(F,p);});
  rows.forEach(function(row){
    var i=row.i,p=points[i],q=row.q,v=row.o.axis==='v',c=v?0:1,k=1-c,a=Q[i],b=Q[(i+1)%n],best=null,
        side=(v?q[1]-p[1]:p[0]-q[0])*(cw?-1:1)>0?1:-1,sign=v?side:-side,
        ref=sign>0?Math.max(a[c],b[c]):Math.min(a[c],b[c]),near=Math.abs(a[c]-ref)<=Math.abs(b[c]-ref)?a:b,far=near===a?b:a,
        text=fmt(Math.abs(row.o.off)),tw=shapeSlopeTextWidth(text,size),ink=shapeSlopeInk(text,size),end=far[k]>near[k]?1:-1,run=Math.abs(far[k]-near[k])||1,
        /* Размер числа вдоль кромки и поперёк неё. */
        A=v?size:tw,C=v?tw:size,
        put=function(along,cross){return v?[cross,along]:[along,cross];},
        glass=function(along){return near[c]+(far[c]-near[c])*(along-near[k])/((far[k]-near[k])||1);},
        corner=put(far[k],ref),lines=[[put(near[k],ref),corner]];
    Q.forEach(function(z,j){lines.push([z,Q[(j+1)%n]]);});
    SHAPE_SLOPE_END.forEach(function(e,ti){
      var mid=far[k]-end*(Math.min(e,run*.6)+A/2),tip=glass(mid+end*A/2),spots=[],add=function(along,cross,cost,lead){spots.push({along:along,cross:cross,cost:cost,lead:lead});};
      /* Между стеклом и пунктиром — посередине зазора там, где он у самого числа уже всего. */
      add(mid,(ref+glass(mid-end*(v?ink.h:ink.w)/2))/2,0);
      add(mid,ref+sign*(C/2+(v?5:4)),2);
      if(!ti)add(far[k]+end*(A/2+4),far[c]+sign*Math.max(Math.abs(far[c]-ref)/2,C/2+4),4);
      [26,48,76,110,150].forEach(function(L,li){add(mid,ref+sign*(L+C/2),30+li*5,true);});
      add(mid,tip-sign*(C/2+10),120,true);
      spots.forEach(function(s,si){
        var m=put(s.along,s.cross),box={x:m[0]-tw/2,y:m[1]-size/2,w:tw,h:size},past=sign>0?box.x+tw-ref:ref-box.x,room=v&&past>0?past+10:0,cost=ti*9+s.cost,
            from=s.lead?put(s.along,(ref+glass(s.along))/2):null;
        lines.forEach(function(l){if(shapeSlopeSegHit(l[0],l[1],{x:m[0]-ink.w/2-1.5,y:m[1]-ink.h/2-1.5,w:ink.w+3,h:ink.h+3}))cost+=60;});
        /* Размер этой стороны встанет за подписью: коридор до него пуст. */
        Q.forEach(function(z,j){if(j!==i&&room&&shapeSlopeSegHit(z,Q[(j+1)%n],{x:sign>0?ref+4:ref-room-30,y:Math.min(a[1],b[1])+6,w:room+26,h:Math.max(1,Math.abs(a[1]-b[1])-12)}))cost+=30;});
        F.blocks.forEach(function(x){if(x.own===i&&v)return;if(shapeSlopeBoxHit(box,x,2))cost+=40;if(from&&shapeSlopeSegHit(from,m,x))cost+=15;});
        /* Сторона короче числа: выносные её же размера не мешают — иначе число уходило к соседнему скосу (14.12.2026). */
        F.lines.forEach(function(l){if(!l.glass&&!(l.dim&&l.own===i&&v)&&!(l.foot&&run<A+16&&(l.own===i||Math.abs(l.p[k]-far[k])<.5||Math.abs(l.p[k]-near[k])<.5))&&shapeSlopeSegHit(l.p,l.q,{x:box.x-2,y:box.y,w:tw+4,h:size}))cost+=45;});
        out.forEach(function(x){if(shapeSlopeBoxHit(box,x.box,6))cost+=200;if(shapeSlopeSegHit(x.a,x.corner,{x:box.x-2,y:box.y-1,w:tw+4,h:size+2}))cost+=60;});
        if(box.x<4||box.x+tw>F.vw-4||box.y<4||box.y+size>F.vh-4)cost+=500;
        if(!best||cost<best.cost)best={cost:cost,id:String(ids[i]),p:p,axis:row.o.axis,off:row.o.off,a:put(near[k],ref),corner:corner,at:from||put(far[k],(ref+far[c])/2),lead:from?put(s.along,s.cross-(s.cross>from[c]?1:-1)*(C/2+2)):null,text:text,size:size,cx:m[0],cy:m[1],tw:tw,room:room,box:box};
      });
    });
    out.push(best);
  });
  return out;
}
/* Пунктир отвеса или уровня снаружи кромки и число у конца скоса: направление видно
   по самой фигуре (владелец, 03.12.2026: «стрелочку показывать не нужно, достаточно
   размера и пунктирной линии»). Подпись двигается и скрывается, как остальные;
   унесли — к ней тонкая выноска. kp — приставка её ключа. */
function shapeSlopeOutsSvg(outs,ann,kp,vw){
  var out=(outs||[]).map(function(o){
    var key=kp+'out:'+o.id.replace(/[^A-Za-z0-9_:.-]/g,'_'),label=shapeAnnText(o.cx,o.cy+o.size*.35,o.text,{size:o.size,weight:700}),item=shapeAnnItem(ann,key,label,o.cx,o.cy,{from:o.at,vw:vw});
    if(shapeLayoutHidden(ann,key))return item;
    return '<g class="shape-slope-out" data-edge-id="'+shapeXml(o.id)+'" data-out="'+o.off+'">'+
      '<line class="shape-slope-ref" x1="'+o.a[0]+'" y1="'+o.a[1]+'" x2="'+o.corner[0]+'" y2="'+o.corner[1]+'" stroke="#667085" stroke-width=".9" stroke-dasharray="6 4"/>'+
      (o.lead&&!shapeLayoutMoved(ann,key)?shapeSlopeLeader(o.at,o.lead):'')+item+'</g>';
  }).join('');
  return out?'<g class="shape-slope-layer">'+out+'</g>':'';
}
