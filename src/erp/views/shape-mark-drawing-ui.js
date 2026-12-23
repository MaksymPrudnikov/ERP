/* =====================================================================
   erp/views/shape-mark-drawing-ui · метки Fabrication на чертеже: фурнитура, отверстия, вырез, штамп, пескоструй
   Рисунок каждой метки на производственном чертеже и её размеры: петля, клема, патч у кромки (с вырезом шаблона, его шириной,
   глубиной, R и Ø), отверстие, пара и тройка с C-C, внутренний вырез до центра, штамп и метки на теле стекла. У угла с
   радиусом — пунктир до угла без радиуса, от которого меряют. Пустой проход (T.collect) отдаёт места чисел плану листа. Только
   чертёж: рез и цену не трогает.
   Вынесено из view/sales/shape-ui 15.12.2026 без смены поведения; строки с несколькими командами разбиты по одной.
   В build/manifest.json файл стоит раньше shape-production-ui: та при загрузке оборачивает shapeManufacturingMarkersSvg.
   IN : рамка чертежа T; метки и их места (shape-mark-position-ui, shape-mark-dims-ui, shape-hw-edges-ui); размерные линии
        (shape-dim-chain-ui); вырез шаблона фурнитуры (views/shape-hw-lib-ui)
   OUT: shapeManufacturingMarkersSvg — фурнитура и отверстия; shapeCutoutDimsSvg — вырез; shapeAnnotationDimsSvg,
        shapeAnnotationOverlaySvg, shapeStampMarkerSvg, shapeSandblastMarkerSvg — штамп и метки на теле; shapeMarkAt,
        shapeMiOnRadiusHTML; shapeRefExtSvg — выносная от продолженной кромки; shapeMiInward — куда внутрь стекла от кромки;
        shapeSvgNumBoxes — места чисел в готовом SVG;
        shapeHoleLabelPlan, shapeHoleLegendSvg — одна подпись Ø на диаметр, строкой у центра стекла (D3)
   ===================================================================== */

/* Размер от продолжения кромки — Left / Right от вертикальной (shapeRefSideEdge, A1 плана 15.12) или «от кромки» косой, когда
   основание за её концом (shapeRefDim): тонкая выносная от конца кромки до начала размера, как в чертежах Fusion — видно,
   от какой кромки мерили. */
/* G1: выносная принадлежит своему размеру — скрыли размер (Hide, ключ id:h / id:v), ушла и она, на экране и на печати. */
function shapeRefExtSvg(T,pos,id){
  if(!pos)return '';
  return [pos.hDim,pos.vDim].map(function(d,i){
    if(!d||!d.ext||(id!=null&&shapeFabDimHidden(id,i?'v':'h')))return '';
    var a=shapeAt(T,d.ext),b=shapeAt(T,d.foot);
    return `<line class='shape-dim-tick shape-ref-ext' x1='${a[0]}' y1='${a[1]}' x2='${b[0]}' y2='${b[1]}'/>`;
  }).join('');
}

/* Место метки на чертеже: на краю выреза — вместе с вырезом. */
function shapeMarkAt(T,pt){
  var f=pt.edge&&pt.edge.cutout,c=f&&{x:inch(f.x),y:inch(f.y),width:inch(f.width),height:inch(f.height)};
  return c&&isFinite(c.x+c.y+c.width+c.height)?shapeCutoutAt(T,c):function(p){return shapeAt(T,p);};
}
/* Угол с радиусом: размер фурнитуры — от угла стекла без радиуса, а этой точки на стекле нет. Соседняя кромка продолжается до
   неё и до линии размера тонким пунктиром (как на эскизе владельца 11.12.2026). Угол настоящий — ничего не рисуется.
   c — угол в дюймах; vertical — размер вертикальный (кромка слева / справа), to — где стоит линия размера (px). Линию размера
   отвели мышью — пунктир идёт до неё. */
function shapeMiCornerExtSvg(item,g,c,vertical,to,AT){
  if(!g||!g.V||!c||!(g.P||[]).length||fabPointPolyDistance(c,g.P)<1e-4)return '';
  var k=g.V.findIndex(function(q){return Math.abs(q[0]-c[0])<1e-6&&Math.abs(q[1]-c[1])<1e-6;});if(k<0)return '';
  /* Соседняя кромка — та, что идёт поперёк размера; её прямой кусок кончается там, где начинается радиус. */
  var nb=[g.V[(k-1+g.V.length)%g.V.length],g.V[(k+1)%g.V.length]].map(function(q){var dx=q[0]-c[0],dy=q[1]-c[1],L=Math.hypot(dx,dy)||1;return [dx/L,dy/L];});
  var u=nb.sort(function(a,b){return Math.abs(vertical?b[0]:b[1])-Math.abs(vertical?a[0]:a[1]);})[0],t=Infinity;
  g.P.forEach(function(q){var wx=q[0]-c[0],wy=q[1]-c[1],along=wx*u[0]+wy*u[1],off=Math.abs(wx*u[1]-wy*u[0]);if(along>1e-6&&off<1e-5&&along<t)t=along;});
  if(!isFinite(t))return '';
  var A=AT([c[0]+u[0]*t,c[1]+u[1]*t]),
      C=AT(c),
      rec=((sDraft&&sDraft.drawingLayout)||{})[item.id+':e|line']||{},
      end=to+(vertical?+rec.dx||0:+rec.dy||0);
  var B=vertical?[end,C[1]]:[C[0],end];
  return `<line class='shape-mi-corner-ext' x1='${A[0]}' y1='${A[1]}' x2='${B[0]}' y2='${B[1]}'/>`;
}
/* Размеры выреза метки на чертеже (владелец 11.12.2026: «кнопку — показать размеры, а не название шаблона»): ширина вдоль
   кромки и глубина — размерами в осях выреза (на косой кромке — вдоль неё), тянутся мышью и прячутся, как остальные
   размеры Fabrication (ключи id:sw, id:sd); R дуг и Ø отверстий — подписью с выноской (ключи hws:id:r…, hws:id:h…). */
function shapeMiSizesSvg(item,g,T,AT,selected,lay){
  var sz=typeof shapeHwCutSizes==='function'?shapeHwCutSizes(item.cut):null;if(!sz)return '';
  var o=shapeHwItemFrame(item,{P:T.P,b:T.b,V:g&&g.V},shapeHwWindows());if(!o)return '';
  var P=function(u,v){return AT([o.x+o.tx*u+o.nx*v,o.y+o.ty*u+o.ny*v]);},O=P(0,0),U=P(1,0),N=P(0,1);
  var sc=Math.hypot(U[0]-O[0],U[1]-O[1])||1,
      ra=Math.atan2(U[1]-O[1],U[0]-O[0]),
      out='',
      upright=Math.abs(Math.cos(ra))<1e-6,
      level=Math.abs(Math.sin(ra))<1e-6,
      ends=null;
  if(sz.d!=null&&sz.u1>sz.u0){
    var A0=P(sz.u0,sz.d),
        A1=P(sz.u1,sz.d),
        B0=P(sz.u0,0),
        B1=P(sz.u1,0),
        nx=N[0]-O[0],
        ny=N[1]-O[1],
        w=shapeDrawingDim16(sz.u1-sz.u0),
        dp=shapeDrawingDim16(sz.d);
    var xs=[A0[0],A1[0],B0[0],B1[0]],ys=[A0[1],A1[1],B0[1],B1[1]],xMax=Math.max.apply(null,xs),yMin=Math.min.apply(null,ys);
    ends={x:Math.min.apply(null,xs),y:Math.max.apply(null,ys)};
    if(Math.abs(Math.sin(ra))<1e-6){
      /* Кромка сверху или снизу: ширина — по горизонтали за вырезом, глубина — по вертикали справа. */
      var sy=ny>0?1:-1;
      out+=shapeDimChainSvg({id:item.id,axis:'sw',vertical:false,a:[Math.min(A0[0],A1[0]),A0[1]],b:[Math.max(A0[0],A1[0]),A0[1]],pos:A0[1]+sy*24,dir:sy,side:sy,text:w,selected:selected,T:T,witness:true});
      out+=shapeDimChainSvg({id:item.id,axis:'sd',vertical:true,a:[xMax,B0[1]],b:[xMax,A0[1]],pos:xMax+24,dir:1,side:1,text:dp,selected:selected,T:T,witness:true});
    }else if(Math.abs(Math.cos(ra))<1e-6){
      /* Кромка слева или справа: ширина — по вертикали за вырезом, глубина — по горизонтали над ним. */
      var sx=nx>0?1:-1;
      out+=shapeDimChainSvg({id:item.id,axis:'sw',vertical:true,a:[A0[0],Math.min(A0[1],A1[1])],b:[A0[0],Math.max(A0[1],A1[1])],pos:A0[0]+sx*24,dir:sx,side:sx,text:w,selected:selected,T:T,witness:true});
      out+=shapeDimChainSvg({id:item.id,axis:'sd',vertical:false,a:[B0[0],yMin],b:[A0[0],yMin],pos:yMin-24,dir:-1,side:-1,text:dp,selected:selected,T:T,witness:true});
    }else{
      /* Косая кромка: размеры в осях кромки (как у фурнитуры на скосе), ось — вправо или вверх, чтобы числа не вверх ногами. */
      var fl=1;if(Math.cos(ra)<0){ra+=Math.PI;fl=-1;}
      var s=(nx*-Math.sin(ra)+ny*Math.cos(ra))>0?1:-1,turn={x:O[0],y:O[1],ang:ra*180/Math.PI},X=function(u){return fl*u*sc;
      },Y=function(v){return s*v*sc;
      };
      var xa=Math.min(X(sz.u0),X(sz.u1)),xb=Math.max(X(sz.u0),X(sz.u1));
      out+=shapeDimChainSvg({id:item.id,axis:'sw',vertical:false,a:[xa,Y(sz.d)],b:[xb,Y(sz.d)],pos:Y(sz.d)+s*24,dir:s,side:s,text:w,selected:selected,T:T,turn:turn,witness:true});
      out+=shapeDimChainSvg({id:item.id,axis:'sd',vertical:true,a:[xb,0],b:[xb,Y(sz.d)],pos:xb+24,dir:1,side:1,text:dp,selected:selected,T:T,turn:turn,witness:true});
    }
  }
  /* Подпись — наружу от дуги и вбок (на 18 px): прямо наружу она садилась на размер ширины за вырезом. */
  var note=function(key,at,dir,text){var A=P(at[0],at[1]),D=P(at[0]+dir[0],at[1]+dir[1]),dx=D[0]-A[0],dy=D[1]-A[1],L=Math.hypot(dx,dy)||1,tx=A[0]+dx/L*24+(dx<0?-18:18),ty=A[1]+dy/L*24;
    /* Выноска от дуги к подписи — пока подпись на своём месте; отвели мышью — выноску ведёт сама подпись (как у Ø отверстия). */
    var rec=shapeLayoutRec(lay,key),moved=Math.hypot(+rec.dx||0,+rec.dy||0)>12||rec.hide===true;
    return (moved?'':`<line class='shape-mi-hole-leader' x1='${A[0]}' y1='${A[1]}' x2='${tx}' y2='${ty}'/>`)+
      shapeAnnItem(lay,key,`<text class='shape-mi-size-note' x='${tx}' y='${ty+5}' text-anchor='${dx<-.2*L?'end':dx>.2*L?'start':'middle'}'>${esc(text)}</text>`,tx,ty,{from:[Math.round(A[0]*10)/10,Math.round(A[1]*10)/10],inline:true});
      };
  sz.radii.forEach(function(a,i){out+=note('hws:'+item.id+':r'+i,a.mid,a.dir,(a.n>1?a.n+' × ':'')+'R '+shapeDrawingDim16(a.r));});
  sz.holes.forEach(function(h,i){
    var key='hws:'+item.id+':h'+i,text=(h.n>1?h.n+' × ':'')+'Ø '+shapeDrawingDim16(2*h.r);
    /* Ø — за концом выреза, с той стороны, где нет ни числа ширины (середина), ни глубины: внутри стекла подпись ложилась на
       ширину, и «2 1/2» на печати не читалось (аудит 13.12.2026). */
    if(ends&&(upright||level)){
      var at=[h.at].concat(h.n>1?[[sz.u0+sz.u1-h.at[0],h.at[1]]]:[]).map(function(q){return P(q[0],q[1]);}).sort(function(a,b){return upright?b[1]-a[1]:a[0]-b[0];})[0],
          R=h.r*sc,
          s=upright?(N[0]>O[0]?1:-1):(N[1]>O[1]?1:-1);
      var A=upright?[at[0]+s*R*.5,at[1]+R*.87]:[at[0]-R*.87,at[1]+s*R*.5],
          tx=upright?A[0]+s*10:Math.min(ends.x,A[0])-12,
          ty=upright?Math.max(ends.y,A[1])+30:A[1]+s*6,
          rec=shapeLayoutRec(lay,key),
          moved=Math.hypot(+rec.dx||0,+rec.dy||0)>12||rec.hide===true;
      out+=(moved?'':`<line class='shape-mi-hole-leader' x1='${A[0]}' y1='${A[1]}' x2='${tx}' y2='${ty}'/>`)+shapeAnnItem(lay,key,`<text class='shape-mi-size-note' x='${tx}' y='${ty+5}' text-anchor='${upright&&s>0?'start':'end'}'>${esc(text)}</text>`,tx,ty,{from:[Math.round(A[0]*10)/10,Math.round(A[1]*10)/10],inline:true});
      return;
    }
    var dir=[.7,.7];
    out+=note('hws:'+item.id+':h'+i,[h.at[0]+h.r*dir[0],h.at[1]+h.r*dir[1]],dir,(h.n>1?h.n+' × ':'')+'Ø '+shapeDrawingDim16(2*h.r));
    });
  return out;
}
/* Метка встала на сам радиус угла (ближе к углу, чем кончается радиус): точки на стекле нет — сказать в карточке. */
function shapeMiOnRadiusHTML(item,g){
  if(!item||item.cutoutId||!g||!g.V)return '';var pt=shapeManufacturingEdgePoint(item,g);if(!pt)return '';
  var p=[pt.x,pt.y];if(fabPointInPoly(p,g.P)||fabPointPolyDistance(p,g.P)<1/64)return '';
  return `<div class='validation-box warnbox compact-warning'><b>On the corner radius</b></div>`;
}
/* D3 (план правок 15.12; вид согласован с владельцем 16.12, рисунок D3_центр_4x1-2_2x3-4): Ø одного диаметра подписан
   один раз — строкой по центру стекла, как STEP у юнита. Самая частая группа — «6 × Ø 1/2» без подписи у отверстий;
   другая группа из двух и больше — буква у каждого отверстия и строка «A: 2 × Ø 3/4» под первой; одиночное отверстие —
   «Ø 5/8» у самого отверстия, как раньше. Hole Ø labels → Each hole (Data или шестерёнка) — подпись у каждого, как было.
   Возвращает {ids: id → {hide} | {letter}, legend: [{letter, n, dia}]}. */
function shapeHoleLabelPlan(items){
  var holes=items.filter(function(i){return i&&i.type==='hole';}),out={ids:{},legend:[]};
  var style=typeof drawStyle==='function'?drawStyle(undefined,sDraft&&sDraft.drawingStyle):{};
  if(holes.length<2||style.holeLabels==='each')return out;
  var groups=[],by={};
  holes.forEach(function(h){var d=fabParseDimStrict(h.diameter),k=d.ok&&d.v>0?Math.round(d.v*64):'?';
    if(!by[k]){by[k]={key:k,dia:d.ok&&d.v>0?d.v:.75,items:[],n:0};groups.push(by[k]);}by[k].items.push(h);by[k].n+=shapeHoleCount(h);});
  var sorted=groups.slice().sort(function(a,b){return b.n-a.n;}),main=sorted[0].n>1?sorted[0]:null,
      lettered=sorted.slice(1).filter(function(g){return g.n>1;});
  if(main){out.legend.push({letter:'',n:main.n,dia:main.dia});main.items.forEach(function(h){out.ids[h.id]={hide:true};});}
  lettered.forEach(function(g,li){var letter=String.fromCharCode(65+li);
    out.legend.push({letter:letter,n:g.n,dia:g.dia});g.items.forEach(function(h){out.ids[h.id]={letter:letter};});});
  return out;
}
/* Строки D3 — у центра стекла; занято (линия, число, отверстие, подпись) — ближайшее свободное место ниже или выше,
   потом в сторону. Подпись двигается и прячется мышью, как любая подпись чертежа (ключ holes:legend). */
function shapeHoleLegendSvg(plan,T,lay,svg,outline,placed){
  if(!plan.legend.length||!outline.length)return '';
  var SIZE=16,LH=SIZE+6,inch=T.metric||T.inchMark?'″':'',
      lines=plan.legend.map(function(g){return (g.letter?g.letter+': ':'')+g.n+' × Ø '+shapeDrawingDim(g.dia)+inch;}),
      w=Math.max.apply(null,lines.map(function(t){return shapeSlopeWide(t,SIZE);})),h=lines.length*LH,
      xs=outline.map(function(p){return p[0];}),ys=outline.map(function(p){return p[1];}),
      cx=(Math.min.apply(null,xs)+Math.max.apply(null,xs))/2,cy=(Math.min.apply(null,ys)+Math.max.apply(null,ys))/2,
      segs=[],boxes=(placed||[]).slice();
  String(svg).replace(/<line\b[^>]*>/g,function(m){var at=function(k){var r=m.match(new RegExp('\\b'+k+"=['\"]([-\\d.]+)"));return r?+r[1]:NaN;};
    var q=[at('x1'),at('y1'),at('x2'),at('y2')];if(q.every(isFinite))segs.push(q);return m;});
  String(svg).replace(/<circle\b[^>]*>/g,function(m){var at=function(k){var r=m.match(new RegExp('\\b'+k+"=['\"]([-\\d.]+)"));return r?+r[1]:NaN;};
    var x=at('cx'),y=at('cy'),r=at('r');if([x,y,r].every(isFinite))boxes.push({x:x-r-3,y:y-r-3,w:2*r+6,h:2*r+6});return m;});
  var clear=function(x,y){var box={x:x-w/2-4,y:y-h/2-3,w:w+8,h:h+6};
    if(![[box.x,box.y],[box.x+box.w,box.y],[box.x,box.y+box.h],[box.x+box.w,box.y+box.h]].every(function(c){return fabPointInPoly(c,outline);}))return false;
    /* Зазор 8 px: подпись, прижатая к размерной линии вплотную, читается как её число. */
    var near={x:box.x-8,y:box.y-8,w:box.w+16,h:box.h+16};
    return !segs.some(function(q){return shapeSlopeSegHit([q[0],q[1]],[q[2],q[3]],near);})&&!boxes.some(function(b){return shapeSlopeBoxHit(near,b,0);});};
  var spot=[cx,cy];
  [0,40,-40,80,-80,140,-140].some(function(dx){
    for(var k=0;k<=Math.max(ys.length?Math.max.apply(null,ys)-cy:0,0);k+=8){
      if(clear(cx+dx,cy+k)){spot=[cx+dx,cy+k];return true;}
      if(k&&clear(cx+dx,cy-k)){spot=[cx+dx,cy-k];return true;}
    }
    return false;
  });
  var top=spot[1]-h/2+SIZE*.8,text=lines.map(function(t,i){return shapeAnnText(spot[0],top+i*LH,t,{size:SIZE,weight:700});}).join('');
  return shapeAnnItem(lay,'holes:legend','<g class="shape-hole-legend">'+text+'</g>',spot[0],spot[1]);
}
function shapeManufacturingMarkersSvg(source,T){
  var items=shapeManufacturingItems();
  if(!items.length)return '';
  var gm=shapeIsDxfSource(sDraft)?null:shapeManufacturingGeometry(),g={P:T.P,b:T.b,V:gm&&gm.V,ids:gm&&gm.ids};
  /* Коридоры размерных линий считаются ОБЩИМ счётчиком на сторону. Отверстие и
     фурнитура выносят размер в одно и то же место слева от детали, и пока у
     каждого семейства был свой отсчёт, их подписи налезали друг на друга —
     с крупными подписями это стало видно сразу. */
  var corridor={left:0,right:0,top:0,bottom:0},CORRIDOR=SHAPE_MARK_ROW;
  function lane(side){corridor[side]=corridor[side]||0;return corridor[side]++;}
  /* Подписи меток не должны затирать друг друга. Метки стоят там, где их
     поставил оператор, и две соседние — патч на кромке и отверстие рядом с ней —
     легко оказываются на одной высоте. Подпись, наехавшая на соседнюю, для цеха
     то же самое, что её отсутствие, поэтому вторая уходит выше первой.
     Ширина считается по моноширинному шрифту: 18 px даёт ~10.8 px на знак. */
  var placedLabels=[],LABEL_H=18,LABEL_CH=10.8;
  function labelBaseline(x,y,text,anchor){
    var w=dimPrintWide(text).length*LABEL_CH;
    var left=anchor==='end'?x-w:(anchor==='middle'?x-w/2:x);
    /* Зазор в рамке: две подписи, сошедшиеся вплотную, читаются как одна строка. */
    var box={x:left-6,y:y-LABEL_H-2,w:w+12,h:LABEL_H+8};
    for(var guard=0;guard<12;guard++){
      var clash=null;
      for(var k=0;k<placedLabels.length;k++){
        var p=placedLabels[k];
        if(!(box.x+box.w<p.x||p.x+p.w<box.x||box.y+box.h<p.y||p.y+p.h<box.y)){clash=p;break;}
      }
      if(!clash)break;
      /* Зажим на стекле (B4): подпись под ним уходит ниже него, а не через него наверх, за кромку. */
      box.y=clash.mark&&box.y+box.h/2>clash.y+clash.h/2?clash.y+clash.h+2:clash.y-box.h-2;
    }
    placedLabels.push(box);
    return box.y+LABEL_H+2;
  }
  /* На скошенной фигуре подпись ищет место сама: из мест у метки (spots —
     [x, базовая линия, якорь], первое — обычное) берётся то, где она не задевает
     контур, метки, уходы, углы, размеры и другие подписи. */
  function labelSpot(spots,text,free,from){
    if(!T.at&&!free){var s=spots[0].slice();s[1]=labelBaseline(s[0],s[1],text,s[2]);return s;}
    var w=dimPrintWide(text).length*LABEL_CH,best=null;
    spots.forEach(function(s,i){
      var box={x:(s[2]==='end'?s[0]-w:s[2]==='middle'?s[0]-w/2:s[0])-2,y:s[1]-LABEL_H+3,w:w+4,h:LABEL_H},cost=i*3;
      if(s[3])box={x:s[4]-6,y:s[1]-w/2-2,w:12,h:w+4};
      if(!fabPointInPoly([box.x+box.w/2,box.y+box.h/2],outline))cost+=from?30:70;
      outline.forEach(function(c,j){if(shapeSlopeSegHit(c,outline[(j+1)%outline.length],box))cost+=60;});
      (T.lines||[]).forEach(function(l){if(!l.glass&&shapeSlopeSegHit(l.p,l.q,box))cost+=50;});
      (T.blocks||[]).forEach(function(b){if(shapeSlopeBoxHit(box,b,1))cost+=b.mark?80:50;});
      placedLabels.forEach(function(p){if(shapeSlopeBoxHit(box,p,2))cost+=100;});
      if(from)(T.blocks||[]).concat(placedLabels).forEach(function(b){if(b.num&&shapeSlopeSegHit(from,[s[6],s[7]],{x:b.x-2,y:b.y-2,w:b.w+4,h:b.h+4}))cost+=40;});
      if(!best||cost<best.cost)best={cost:cost,s:s,box:box};
    });
    placedLabels.push(best.box);
    return best.s;
  }
  /* Подпись метки — на стекле, по центру метки (владелец, 03.12.2026: «почему не по
     центру петли и почему где-то внутри, а где-то снаружи?»): отступает от неё в
     сторону (nx, ny) — внутрь стекла. Занято — рядом вдоль кромки, потом глубже; в
     узком стекле — повёрнута. Место — [x, базовая линия, якорь, повёрнута, её середина]. */
  function markSpots(x,y,nx,ny,text){
    var w=dimPrintWide(text).length*LABEL_CH,side=Math.abs(nx)>Math.abs(ny),anchor=Math.abs(ny)<.2?(nx>0?'start':'end'):'middle',out=[];
    var deeper=function(list){list.forEach(function(deep){
      var d=(side?16:17)+deep+(anchor==='middle'?Math.abs(nx)*w/2+Math.abs(ny)*9:8);out.push([x+nx*d,y+ny*d+6,anchor]);
    });},aside=function(list){list.forEach(function(k){out.push(side?[out[0][0],out[0][1]+k,anchor]:[x+Math.sign(k)*(Math.abs(k)>30?64:22),out[0][1],k>0?'start':'end']);
    });};
    deeper([0,18]);
    if(side&&Math.abs(ny)<.2)out.push([x+(nx>0?28:-15),y,'middle',true,x+nx*23]);
    aside([26,-26]);deeper([36,56]);aside([48,-48]);deeper([80,110]);
    return out;
  }
  function markLabel(item,label,spot,x,y){
    var w=dimPrintWide(label).length*LABEL_CH;
    /* Подпись ушла далеко — тонкая выноска к её метке. */
    var cx=spot[0]+(spot[3]?0:spot[2]==='end'?-w/2:spot[2]==='start'?w/2:0),cy=spot[1]-6,ax=Math.abs(cx-x)-w/2,ay=Math.abs(cy-y)-9,lead='';
    if(!spot[3]&&Math.max(ax,ay)>38&&!shapeLayoutMoved(lay,'feat:'+item.id)&&!shapeLayoutHidden(lay,'feat:'+item.id)){
      var to=ax>ay?[cx-Math.sign(cx-x)*(w/2+3),cy]:[cx,cy-Math.sign(cy-y)*12],L=Math.hypot(to[0]-x,to[1]-y);
      if(!(T.blocks||[]).concat(placedLabels).some(function(b){return !b.mark&&!shapeSlopeBoxHit(b,{x:cx-1,y:cy-1,w:2,h:2},0)&&shapeSlopeSegHit([x,y],to,b);}))lead=shapeSlopeLeader([x+(to[0]-x)/L*17,y+(to[1]-y)/L*17],to);
    }
    if(spot[3])return shapeAnnItem(lay,'feat:'+item.id,`<text data-raw x='${spot[0]}' y='${spot[1]}' text-anchor='middle' transform='rotate(-90 ${spot[0]} ${spot[1]})'>${esc(label)}</text>`,spot[0]-6,spot[1],{from:[x,y]});
    return lead+shapeAnnItem(lay,'feat:'+item.id,`<text data-raw x='${spot[0]}' y='${spot[1]}' text-anchor='${spot[2]}'>${esc(label)}</text>`,spot[0]+(spot[2]==='end'?-w/2:spot[2]==='start'?w/2:0),spot[1]-6,{from:[x,y],inline:true});
  }
  /* Подписи фурнитуры и отверстий двигаются так же, как подписи чертежа. */
  var lay={layout:(sDraft&&sDraft.drawingLayout)||{},interactive:shapeDimUi,layoutSelected:shapeDimUi&&sLayoutEdit?sLayoutEdit.key:null,vw:T&&T.vw},
      lanes=shapeHoleLanes(T,g),
      hrows=shapeHoleRows(T,g);
  /* Числа вертикальных размеров отверстий — тоже занятое место. */
  var free=!!(T.plan&&!T.at)||items.some(function(q){return lanes[q.id];}),angles=!!(T.plan&&!T.at);
  /* Углы фигуры без скоса стоят на обычных местах — подпись их обходит. */
  if(!T.plan&&T.P&&!T.lite){
    var FA=Object.assign({},T,{plan:{angle:[]},lines:[],blocks:[]});
    shapeSlopeAngles(T.P,FA,{def:{drawingLayout:lay.layout},result:shapeIsDxfSource(sDraft)?null:shapeDraftResult(),mm:!!T.metric});
    if(FA.blocks.length){free=angles=true;placedLabels=FA.blocks;}
  }
  var outline=T.px||(T.P?T.P.map(function(p){return shapeAt(T,p);}):[]);
  items.forEach(function(item){
    if(!lanes[item.id]){
      if(item.type!=='hole'||T.plan||!free)return;
      var p0=shapeManufacturingHolePosition(item,g),c0=p0&&shapeAt(T,[item.x,item.y]);if(!p0)return;
      var h0=shapeAt(T,[p0.hDatum,item.y])[0],
          v0=shapeAt(T,[item.x,p0.vDatum])[1],
          s0=(p0.hSide||p0.hRef)==='right'&&Math.abs(h0-c0[0])>=30||(p0.hSide||p0.hRef)!=='right'&&Math.abs(h0-c0[0])<30?1:-1;
      placedLabels.push({x:c0[0]+s0*19-9,y:(c0[1]+v0)/2-22,w:18,h:44});
      return;
    }
    if(T.plan)return;
    var pos=shapeManufacturingHolePosition(item,g),
        c=shapeAt(T,[item.x,item.y]),
        v=shapeAt(T,[item.x,pos.vDatum])[1],
        s=(pos.hSide||pos.hRef)==='right'?-1:1,
        lx=c[0]+s*shapeHoleLaneShift(lanes[item.id],Math.abs(c[0]-shapeAt(T,[pos.hDatum,item.y])[0]));
    placedLabels.push({x:lx-3,y:Math.min(c[1],v),w:6,h:Math.abs(c[1]-v)},{x:lx+s*19-9,y:(c[1]+v)/2-26,w:18,h:52});
  });
  /* Размеры положения отверстия (выносная от продолженной кромки и пара до центра). B5: считаются заранее для всех отверстий —
     подписи Ø обходят числа и своих, и чужих размеров. */
  var holeDims=function(item){
    var pos=shapeManufacturingHolePosition(item,g);if(!pos)return '';
    var d=fabParseDimStrict(item.diameter),r=Math.max(4,(d.ok&&d.v>0?d.v:.75)*T.sc/2),gat=shapeAt(T,[item.x,item.y]);
    return shapeRefExtSvg(T,pos,item.id)+shapePointDims({id:item.id,at:[gat[0],gat[1]],pos:pos,h:shapeAt(T,[pos.hDatum,item.y])[0],v:shapeAt(T,[item.x,pos.vDatum])[1],right:(pos.hSide||pos.hRef)==='right',top:(pos.vSide||pos.vRef)==='top',hText:shapeDrawingDim16(Math.abs(pos.hDistance)),vText:shapeDrawingDim16(Math.abs(pos.vDistance)),rad:r,lane:lanes[item.id],row:hrows[item.id],selected:item.id===sManufacturingSelected,T:T});
  };
  if(!T.collect)items.forEach(function(item){if(item.type==='hole')placedLabels.push.apply(placedLabels,shapeSvgNumBoxes(holeDims(item)));});
  /* Чертёж DXF (T.plan) строку D3 не ставит, своего контура в рамке нет — подписи Ø остаются у отверстий, как раньше. */
  var holePlan=outline.length&&!T.plan?shapeHoleLabelPlan(items):{ids:{},legend:[]};
  /* Размеры выбранного отверстия у DXF с рядом отверстий: Ø уже назван общей строкой. */
  if(T.quietHoles)items.forEach(function(h){holePlan.ids[h.id]={hide:true};});
  var markers=shapeDimArrowDefs()+items.map(function(item,i){
    var pt=item.type==='hole'?{x:item.x,y:item.y}:shapeManufacturingEdgePoint(item,g);if(!pt)return '';
    var AT=shapeMarkAt(T,pt),
        px=AT([pt.x,pt.y]),
        x=px[0],
        y=px[1],
        box=shapeBoxPx(T),
        chosen=item.id===sManufacturingSelected,
        selected=chosen?' selected':'',
        label=shapeMarkDrawingLabel(item),
        side=item.cut&&typeof shapeHwCornerSide==='function'?shapeHwCornerSide(item,{P:T.P,b:T.b},shapeHwWindows()):null;
    /* Угловой в непрямом углу — настоящая длина по боковой кромке прямо в подписи метки (владелец 10.12.2026). */
    if(side)label+=' · side '+shapeDrawingDim16(side.len);
    if(item.type==='hole'){
      /* Отверстие — в настоящем размере (мелкое — не меньше 4 px), размеры — до центра, в центре «+» (владелец 11.12.2026:
         «отображение происходит по краю отверстия, хотя должно по центру»; Ø 5 был не в масштабе — круг до 14 px). */
      var d=fabParseDimStrict(item.diameter),
          dia=d.ok&&d.v>0?d.v:.75,
          r=Math.max(4,dia*T.sc/2),
          pos=shapeManufacturingHolePosition(item,g),
          centers=shapeHoleCenters(item),
          centerPx=centers.map(function(c){return shapeAt(T,c);});
      if(!pos)return '';
      /* Выноска начинается ОТ ТОЙ ЖЕ кромки, по которой посчитана цифра. */
      var hRefX=shapeAt(T,[pos.hDatum,pt.y])[0],vRefY=shapeAt(T,[pt.x,pos.vDatum])[1];
      var sideRight=(pos.hSide||pos.hRef)==='right',sideTop=(pos.vSide||pos.vRef)==='top';
      var diamDirX=sideRight?-1:1,diamDirY=sideTop?-1:1;
      /* У пары и тройки внутренние C-C занимают промежуток МЕЖДУ центрами, и
         выноска диаметра ложилась прямо на размерную линию. Уводим её в сторону
         от остальных отверстий. */
      if(centerPx.length>1){
        var restY=centerPx.slice(1).reduce(function(s,c){return s+c[1];},0)/(centerPx.length-1);
        diamDirY=restY<y?1:-1;
      }
      /* B5 (16.12.2026): сначала размеры, потом подпись Ø — она обходит их числа. C-C, севший на число отступа, уходит на другую
         сторону своей линии или ближе к концу; сдвинутый руками C-C не трогаем. */
      var dims=holeDims(item);
      var nums=shapeSvgNumBoxes(dims),pairDim=shapeHoleInternalDimsSvg(item,centerPx,T,chosen,sideRight,sideTop),pairNums=shapeSvgNumBoxes(pairDim);
      var clash=function(A,B){return A.some(function(a){return B.some(function(b){return shapeSlopeBoxHit(a,b,1);});});};
      if(clash(pairNums,nums)&&!['c','cv','ch'].some(function(k){return shapeFabDimManual(item.id,k);})){
        [{flip:true},{t:.25},{t:.75},{flip:true,t:.25},{flip:true,t:.75}].some(function(alt){
          var other=shapeHoleInternalDimsSvg(item,centerPx,T,chosen,sideRight,sideTop,alt),on=shapeSvgNumBoxes(other);
          if(clash(on,nums))return false;pairDim=other;pairNums=on;return true;
        });
      }
      placedLabels.push.apply(placedLabels,pairNums);
      var diameterText=(centerPx.length>1?centerPx.length+' × Ø ':'Ø ')+shapeDrawingDim(dia)+(T.metric||T.inchMark?'″':'');
      var plan=holePlan.ids[item.id];
      if(plan)diameterText=plan.hide?'':plan.letter;
      var quads=(T.at||free||nums.length?[[1,1],[1,-1],[-1,1],[-1,-1],[1,1,2],[1,-1,2],[-1,1,2],[-1,-1,2],[1,.3,2],[1,-.3,2],[-1,.3,2],[-1,-.3,2]]:[[1,1]]).map(function(q){
        var qx=diamDirX*q[0],qy=diamDirY*q[1],dx=x+qx*(r+24*(q[2]||1)),dy=y+qy*22*(q[2]||1);
        return [dx+qx*4,dy+(qy<0?-5:13),qx<0?'end':'start',false,qx,qy,dx,dy];
      });
      var diamSpot=diameterText?labelSpot(quads,diameterText,free||nums.length>0,[x,y]):[x,y,'start',false,1,1,x,y],diamX=diamSpot[6],diamY=diamSpot[7],diamAnchor=diamSpot[2];
      diamDirX=diamSpot[4];
      diamDirY=diamSpot[5];
      return `<g class='shape-mi-marker hole${selected}' ${onActStop('click',shapeMiSelect,String(item.id??''))}>
        ${dims}${pairDim}
        ${centerPx.map(function(c){var k=Math.min(7,Math.max(3,r*.55));return `<circle class='shape-feature' cx='${c[0]}' cy='${c[1]}' r='${r}'/><path class='shape-hole-center' d='M${c[0]-k} ${c[1]}H${c[0]+k}M${c[0]} ${c[1]-k}V${c[1]+k}'/>`;}).join('')}
        ${(function(){
          /* Подпись отвели мышью — короткого отвода нет: выноска идёт прямо от края отверстия к подписи, а не ломаной
             от его конца (09.12.2026). */
          if(!diameterText)return '';
          var by=diamSpot[1],tx=diamSpot[0],w=dimPrintWide(diameterText).length*LABEL_CH,key='feat:'+item.id+':dia',ax=tx+(diamAnchor==='end'?-w/2:w/2),ay=by-6,
              rec=shapeLayoutRec(lay,key),mx=ax+(+rec.dx||0)-x,my=ay+(+rec.dy||0)-y,L=Math.hypot(mx,my)||1,moved=Math.hypot(+rec.dx||0,+rec.dy||0)>12,
              from=moved?[Math.round((x+mx/L*r)*10)/10,Math.round((y+my/L*r)*10)/10]:[diamX,diamY];
          /* Выноска — от самой окружности (по диагонали r·√½): у отверстия в настоящем размере угол квадрата r × r висел в стороне. */
          /* G1: подпись скрыта (Hide) — отвод уходит вместе с ней. */
          return (moved||rec.hide===true?'':`<line x1='${x+diamDirX*r*Math.SQRT1_2}' y1='${y+diamDirY*r*Math.SQRT1_2}' x2='${diamX}' y2='${diamY}' class='shape-mi-hole-leader'/>`)+
            shapeAnnItem(lay,key,`<text x='${tx}' y='${by}' text-anchor='${diamAnchor}'>${esc(diameterText)}</text>`,ax,ay,{from:from,inline:true});
            })()}
      </g>`;
    }
    var e=pt.edge,e1=AT(e.start),e2=AT(e.end),ex1=e1[0],ey1=e1[1],ex2=e2[0],ey2=e2[1],ang=Math.atan2(ey2-ey1,ex2-ex1)*180/Math.PI,mark,sx=x,sy=y;
    /* Свой значок нарисован только у зажима: у него другая посадка. Остальная
       фурнитура, включая виды, добавленные владельцем, берёт общий значок —
       что именно стоит, говорит подпись с кодом вида и именем модели. */
    /* Модель с вырезом — сам вырез на стекле (shape/hw-cutout), рез от него не меняется; без чисел — значок, как было. */
    if(item.cut)mark=shapeHwItemCutSvg(item,T,pt,AT);
    else if(item.type==='clamp'){
      /* B4 (16.12.2026): зажим стоит на стекле, прижат к кромке, а не поперёк неё; размер — по-прежнему до точки на кромке. */
      var inw=item.cutoutId?[0,0]:shapeMiInward(outline.length?outline:(T.P||[]).map(function(p){return shapeAt(T,p);}),x,y,e1,e2),cx0=x+inw[0]*13,cy0=y+inw[1]*13;
      mark=`<g class='shape-feature' transform='translate(${x} ${y}) translate(${inw[0]*13} ${inw[1]*13}) rotate(${ang})'><rect x='-13' y='-13' width='26' height='26' rx='3'/><path d='M -5 -10 V 10 M 5 -10 V 10'/></g>`;
      if(inw[0]||inw[1]){sx=cx0;sy=cy0;placedLabels.push({x:cx0-15,y:cy0-15,w:30,h:30,mark:true});}
    }
    else mark=`<g class='shape-feature' transform='translate(${x} ${y}) rotate(${ang})'><rect x='-16' y='-10' width='32' height='20' rx='3'/><line x1='0' y1='-10' x2='0' y2='10'/><circle cx='-7' cy='0' r='2.4'/><circle cx='7' cy='0' r='2.4'/></g>`;
    var edge=e.edge||item.edge,by=shapeMiBy(item,e),
      /* Кромка выреза стоит не по габариту: размер — у неё самой, а не у края листа (04.12.2026). */
      own=(shapeIsDxfSource(sDraft)||item.onEdge)&&!item.cutoutId?(edge==='left'||edge==='right'?(ex1+ex2)/2:(ey1+ey2)/2):null,inner=own!=null&&Math.abs(own-box[edge])>24,
      edgeAt=function(side){return inner?own:box[side];
      },band=item.cutoutId||by?0:lane(inner?'in:'+(item.edgeId||item.onEdge):edge)%4;
    /* Откуда меряем — выбор оператора, как Left/Right у отверстия. Хранится в
       карте оформления: сама величина `distance` всегда считается от начала
       кромки и от привязки не зависит. */
    var fromEnd=shapeMiRefIsEnd(item.id),origin=fromEnd?e2:e1,shown=Math.abs(shapeMiShownDistance(item,e.len,shapeMiRun(item,e)));
    var dimSvg='',labelTextSvg='';
    if(item.cutoutId&&e.cutout){
      /* На краю выреза: размер — внутри проёма вдоль края от угла выреза, подпись —
         снаружи, на стекле. */
      if(edge==='left'||edge==='right'){
        var cin=edge==='left'?1:-1,cdx=x+cin*16,clx=x-cin*22,cla=edge==='left'?'end':'start';
        dimSvg=shapeDimChainSvg({id:item.id,axis:'e',vertical:true,a:origin,b:[x,y],pos:cdx,dir:cin,side:cin,text:shapeDrawingDim16(shown),selected:chosen,T:T});
        labelTextSvg=markLabel(item,label,[clx,labelBaseline(clx,y+6,label,cla),cla],x,y);
      }else{
        var cdn=edge==='bottom'?-1:1,cdy=y+cdn*16,cly=edge==='bottom'?y+28:y-18;
        dimSvg=shapeDimChainSvg({id:item.id,axis:'e',vertical:false,a:origin,b:[x,y],pos:cdy,dir:cdn,side:cdn,text:shapeDrawingDim16(shown),selected:chosen,T:T});
        labelTextSvg=markLabel(item,label,[x,labelBaseline(x,cly,label,'middle'),'middle'],x,y);
      }
    }else if(shapeMiEdgeSlanted(e)){
      /* Наклонная кромка: размер — вдоль неё от угла (владелец, 02.12.2026:
         «вдоль кромки»). Раньше число шло вдоль скоса, а стрелка — по
         горизонтали или вертикали: у Raked 48 × 72 / 36 стрелка в 24″ была
         подписана 30. Цепочка снаружи, за подписью длины кромки. По выбору
         (by) — прямая стрелка за габаритом, число — по прямой. */
      var ox=origin[0],oy=origin[1],flip=x<ox||x===ox&&y<oy,lx=flip?x:ox,ly=flip?y:oy,run=Math.hypot(x-ox,y-oy);
      var tang=Math.atan2(flip?oy-y:y-oy,flip?ox-x:x-ox)*180/Math.PI,
          tr=tang*Math.PI/180,
          mx=(box.left+box.right)/2,
          my=(box.top+box.bottom)/2;
      var out=((mx-lx)*-Math.sin(tr)+(my-ly)*Math.cos(tr))>0?-1:1;
      var chain={id:item.id,axis:'e',vertical:by==='v',text:shapeDrawingDim16(shown),selected:chosen,T:T,by:by,witness:true};
      if(by){
        chain.a=[ox,oy];chain.b=[x,y];chain.dir=chain.side=(by==='h'?Math.cos(tr):-Math.sin(tr))*out>0?1:-1;
        var bside=by==='h'?(chain.dir>0?'bottom':'top'):(chain.dir>0?'right':'left'),bgap=34+lane(bside)%4*CORRIDOR;
        chain.pos=by==='h'?(chain.dir>0?box.bottom:box.top)+chain.dir*bgap:(chain.dir>0?box.right:box.left)+chain.dir*bgap;
      }else Object.assign(chain,{a:[0,0],b:[run,0],pos:out*(42+band*CORRIDOR),dir:out,side:out,turn:{x:lx,y:ly,ang:tang}});
      dimSvg=shapeDimChainSvg(chain);
      labelTextSvg=markLabel(item,label,labelSpot(markSpots(sx,sy,Math.sin(tr)*out,-Math.cos(tr)*out,label),label,angles),x,y);
    }else if(edge==='left'||edge==='right'){
      var dimX=edge==='left'?edgeAt('left')-(34+band*CORRIDOR):edgeAt('right')+(34+band*CORRIDOR);
      dimSvg=shapeDimChainSvg({id:item.id,axis:'e',vertical:true,a:origin,b:[x,y],pos:dimX,dir:edge==='left'?-1:1,side:edge==='left'?-1:1,text:shapeDrawingDim16(shown),selected:chosen,T:T});
      if(dimSvg)dimSvg=shapeMiCornerExtSvg(item,g,fromEnd?e.end:e.start,true,dimX+(edge==='left'?-6:6),AT)+dimSvg;
      labelTextSvg=markLabel(item,label,labelSpot(markSpots(sx,sy,edge==='left'?1:-1,0,label),label,angles),x,y);
    } else {
      var dimY=edge==='top'?edgeAt('top')-(30+band*CORRIDOR):edgeAt('bottom')+(30+band*CORRIDOR);
      dimSvg=shapeDimChainSvg({id:item.id,axis:'e',vertical:false,a:origin,b:[x,y],pos:dimY,dir:edge==='top'?-1:1,side:edge==='top'?-1:1,text:shapeDrawingDim16(shown),selected:chosen,T:T});
      if(dimSvg)dimSvg=shapeMiCornerExtSvg(item,g,fromEnd?e.end:e.start,false,dimY+(edge==='top'?-6:6),AT)+dimSvg;
      labelTextSvg=markLabel(item,label,labelSpot(markSpots(sx,sy,0,edge==='top'?1:-1,label),label,angles),x,y);
    }
    /* Угловой вырез в самом углу — размера до центра нет: у патча снизу был «0», справа — второй раз высота стекла (владелец
       10.12.2026). Сдвинут по Distance — размер есть. */
    if(item.cut&&shapeHwCutAtCorner(item.cut)&&Math.min(+item.distance||0,e.len-(+item.distance||0))<1/32)dimSvg='';
    /* «On the drawing: Sizes» — вместо имени модели размеры выреза (ширина, глубина, R, Ø). */
    if(item.cut&&item.onDrawing==='sizes')labelTextSvg=shapeMiSizesSvg(item,g,T,AT,chosen,lay);
    return `<g class='shape-mi-marker ${esc(item.type)}${selected}' ${onActStop('click',shapeMiSelect,String(item.id??''))}>${dimSvg}${mark}${labelTextSvg}</g>`;
  }).join('');
  return markers+(T.plan||T.collect?'':shapeHoleLegendSvg(holePlan,T,lay,markers,outline,placedLabels));
}
/* B5: места чисел в готовом SVG размеров — прямые и повёрнутые на 90°, кегль листа 18 (моноширинный, 0.6 кегля на знак).
   Числа внутри повёрнутой группы (косой размер) пропускаем: их места здесь не вычислить. */
function shapeSvgNumBoxes(svg){
  /* Меню выбранной линии (− / + / Hide, поле ввода) — не числа: иначе полная пересборка ставит подписи иначе, чем быстрый путь меню. */
  svg=String(svg||'').replace(/<g class=['"]shape-dim-btn[^>]*>[\s\S]*?<\/g>/g,'').replace(/<foreignObject[\s\S]*?<\/foreignObject>/g,'');
  var out=[];if(!svg||/<g[^>]*transform=['"](translate|rotate)/.test(svg))return out;
  svg.replace(/<text\b([^>]*)>([^<]*)<\/text>/g,function(m,attr,txt){
    var at=function(k){var r=attr.match(new RegExp('\\b'+k+"=['\"]([^'\"]*)['\"]"));return r?r[1]:'';},x=+at('x'),y=+at('y'),a=at('text-anchor')||'start',w=dimPrintWide(txt.trim()).length*10.8;
    if(!txt.trim()||!isFinite(x)||!isFinite(y))return m;
    /* Середина числа и поворот: rotate(a cx cy) применяются справа налево (6 и 9 стоят прямо двумя поворотами). */
    var c=[a==='middle'?x:a==='end'?x-w/2:x+w/2,y-5],turn=0,rs=[],re=/rotate\(([-\d.]+)[ ,]+([-\d.]+)[ ,]+([-\d.]+)\)/g,k;
    while((k=re.exec(at('transform'))))rs.push(k.slice(1).map(Number));
    rs.reverse().forEach(function(q){var t=q[0]*Math.PI/180,dx=c[0]-q[1],dy=c[1]-q[2];c=[q[1]+dx*Math.cos(t)-dy*Math.sin(t),q[2]+dx*Math.sin(t)+dy*Math.cos(t)];turn+=q[0];});
    var up=Math.abs(((turn%180)+180)%180-90)<1;
    out.push(up?{x:c[0]-9,y:c[1]-w/2,w:18,h:w,num:true}:{x:c[0]-w/2,y:c[1]-9,w:w,h:18,num:true});
    return m;
  });
  return out;
}
/* Куда внутрь стекла от точки (x, y) на кромке e1 → e2 (всё в пикселях чертежа): единичная нормаль, которая смотрит в
   контур (d — шаг пробы, в тех же единицах). Не вышло понять (контура нет, кромка нулевая) — [0, 0], значок остаётся на кромке, как было. */
function shapeMiInward(outline,x,y,e1,e2,d){
  var dx=e2[0]-e1[0],dy=e2[1]-e1[1],L=Math.hypot(dx,dy);d=d||6;
  if(!L||!outline||outline.length<3)return [0,0];
  var n=[-dy/L,dx/L];
  if(fabPointInPoly([x+n[0]*d,y+n[1]*d],outline))return n;
  if(fabPointInPoly([x-n[0]*d,y-n[1]*d],outline))return [-n[0],-n[1]];
  return [0,0];
}
/* Размеры внутреннего выреза — до его ЦЕНТРА, ровно как у отверстия: владелец
   разбирал их рядом и просил одинаковую привязку. Рисуются здесь, а не в модуле
   чертежа: привязка и оформление — вопрос экрана, модуль остаётся чистой
   геометрией. */
function shapeCutoutDimsSvg(T){
  var feats=(sDraft&&sDraft.features)||[],cutouts=feats.filter(function(f){return f.type==='cutout';});
  if(!cutouts.length)return '';
  return cutouts.map(function(f,i){
    var cx=inch(f.x)+inch(f.width)/2,cy=inch(f.y)+inch(f.height)/2;
    if(!isFinite(cx)||!isFinite(cy))return '';
    var pos=shapeCutoutCenterPosition(f,{P:T.P,b:T.b});if(!pos)return '';
    var px=shapeAt(T,[cx,cy]),x=px[0],y=px[1],chosen=sFeatureExpandedId===f.id;
    var sideRight=(pos.hSide||pos.hRef)==='right',sideTop=(pos.vSide||pos.vRef)==='top';
    var hRefX=shapeAt(T,[pos.hDatum,cy])[0],vRefY=shapeAt(T,[cx,pos.vDatum])[1];
    return `<g class='shape-cut-dims${chosen?' selected':''}'>`+shapeRefExtSvg(T,pos,f.id)+
      shapePointDims({id:f.id,at:[x,y],pos:pos,h:hRefX,v:vRefY,right:sideRight,top:sideTop,hText:shapeDrawingDim16(Math.abs(pos.hDistance)),vText:shapeDrawingDim16(Math.abs(pos.vDistance)),half:inch(f.width)*T.sc/2,selected:chosen,T:T})+
      `<circle class='shape-cut-center' cx='${x}' cy='${y}' r='3'/></g>`;
  }).join('');
}
function shapeStampMarkerSvg(T){
  return shapeStampFeatures().map(function(row){
    var f=row.f,
        px=shapeAt(T,[inch(f.x),inch(f.y)]),
        x=px[0],
        y=px[1],
        label=shapeStampText(f),
        spec=shapeStampDrawingSpec(f),
        selected=sFeatureExpandedId===f.id?' selected':'';
    if(!isFinite(x)||!isFinite(y))return '';
    return `<g class='shape-temper-stamp external${selected}' data-stamp-id='${esc(f.id)}' ${onActStop('click',toggleShapeFeatureCard,String(f.id??''))}><rect x='${x-spec.w/2}' y='${y-spec.h/2}' width='${spec.w}' height='${spec.h}' rx='2'/><text data-raw x='${x}' y='${y+spec.font*.4}' text-anchor='middle' style='font-size:${spec.font}px'>${esc(label)}</text></g>`;
  }).join('');
}
function shapeSandblastMarkerSvg(T){
  var edges=shapeDraftEdges();
  return shapeSurfaceMarkFeatures().map(function(row){
    var f=row.f,
        px=shapeAt(T,[inch(f.x),inch(f.y)]),
        x=px[0],
        y=px[1],
        spec=shapeSandblastDrawingSpec(f,T.W*T.sc,edges),
        selected=sFeatureExpandedId===f.id?' selected':'';
    if(!isFinite(x)||!isFinite(y))return '';
    return `<g class='shape-sandblast-mark external${selected}' data-sandblast-id='${esc(f.id)}' ${onActStop('click',toggleShapeFeatureCard,String(f.id??''))}><rect x='${x-spec.w/2}' y='${y-spec.h/2}' width='${spec.w}' height='${spec.h}' rx='2'/>${shapeMarkTextSvg(spec,x,y,' data-raw')}</g>`;
  }).join('');
}
function shapePointAnnotationDimsSvg(rows,T){
  if(!rows.length)return '';
  var edges=shapeDraftEdges();
  return rows.map(function(row,i){
    var f=row.f,pos=shapeStampPosition(f,{P:T.P,b:T.b});if(!pos)return '';
    /* Оба размера надписи работы спрятаны — без кружков «+»: они ложились на буквы, вернуть — Show в карточке. */
    if(f.type!=='stamp'&&shapeFabDimHidden(f.id,'h')&&shapeFabDimHidden(f.id,'v'))return '';
    var px=shapeAt(T,pos.point),x=px[0],y=px[1],chosen=sFeatureExpandedId===f.id,sideRight=(pos.hSide||pos.hRef)==='right',sideTop=(pos.vSide||pos.vRef)==='top';
    var hRefX=shapeAt(T,[pos.hDatum,pos.point[1]])[0],vRefY=shapeAt(T,[pos.point[0],pos.vDatum])[1];
    var spec=f.type==='stamp'?shapeStampDrawingSpec(f):shapeSandblastDrawingSpec(f,T.W*T.sc,edges);
    return `<g class='shape-stamp-dims${chosen?' selected':''}'>`+shapeRefExtSvg(T,pos,f.id)+
      shapePointDims({id:f.id,at:[x,y],pos:pos,h:hRefX,v:vRefY,right:sideRight,top:sideTop,hText:shapeDrawingDim16(Math.abs(pos.hDistance)),vText:shapeDrawingDim16(Math.abs(pos.vDistance)),trim:[spec.w/2+3,spec.h/2+3],selected:chosen,T:T})+
      `</g>`;
  }).join('');
}
function shapeAnnotationDimsSvg(T){return shapePointAnnotationDimsSvg(shapeStampFeatures().concat(shapeSurfaceMarkFeatures()),T);
}
function shapeAnnotationOverlaySvg(T){var marker=shapeStampMarkerSvg(T)+shapeSandblastMarkerSvg(T),dims=shapeAnnotationDimsSvg(T);
return marker+(dims?shapeDimArrowDefs()+dims:'');
}
/* Та же работа, что в цене (salesPricingHoleBand): диапазон диаметра в карточке отверстия. */
