/* =====================================================================
   erp/views/shape-muntin-drawing-ui · раскладка Muntin на чертеже фигуры
   Бары на производственном чертеже, чёрная полоса зазора, размеры в свету (ряд ширин и столбец высот — с выбором
   свободного места), лесенка накопительных размеров снаружи стекла. Здесь же геометрия раскладки фигуры
   (shapeMuntinGeoFor): по ней считают и количество для цены. Поля секции «Muntin bar» — erp/views/shape-muntin-ui.
   Вынесено из view/sales/shape-ui 14.12.2026 без смены поведения.
   IN : раскладка фигуры (shape.muntin), расчёт баров (modules/muntin); рамка чертежа T и общий размер чертежа
        shapeDimChainSvg (view/sales/shape-ui); места чужих чисел (modules/shape/slope-outs)
   OUT: shapeMuntinGeoFor — геометрия раскладки (чертёж, erp/sales/line-metrics, erp/sales/orders);
        shapeMuntinBarsSvg — бары и размеры на чертеже; shapeMuntinBoxes — места баров, чтобы числа на них не вставали;
        shapeMuntinPruneDims — убрать оформление размеров, которых больше нет; SHAPE_MUNTIN_DIM — приставка их ключей
   ===================================================================== */

/* ---------- Раскладка на чертеже ----------
   Бар — часть юнита, а не отдельное изделие: он рисуется на том же
   производственном чертеже, что и стекло. Отдельного листа и отдельной кнопки
   печати у раскладки нет — печатается общий чертёж.

   Параметры приходят из формы изделия (профиль и число баров), геометрию по
   ним считает модуль: бар режется реальным контуром формы, поэтому позиции
   берутся из его сегментов, а не раскладываются здесь заново. */
function shapeMuntinGeoForDraft(){return shapeMuntinGeoFor(sDraft);}
/* Ступенчатый пакет: спейсер, герметик и бары — от края меньшего стекла камеры, иначе юнит не загерметизировать (владелец,
   23.10.2026 — вес, 23.12.2026 — чертёж и бары). На каждой кромке берётся больший отступ из двух стёкол камеры; ступеньки
   нет — null. Меньшее стекло со своей формой (не отступом) места на общей фигуре не имеет — по общей фигуре. */
function shapeMuntinSeal(shape){
  var m=shape&&shape.muntin,i=m&&m.cavityIndex===1?1:0;
  if(![i,i+1].some(function(k){return Object.keys(shapeLiteSpec(shape,k).inset||{}).length;}))return null;
  var base=salesStepBaseContour(shape);if(!base)return null;
  var D=base.ids.map(function(id){return Math.max(shapeLiteInsetFor(shape,i,id),shapeLiteInsetFor(shape,i+1,id));});
  if(!D.some(function(d){return d>0;}))return null;
  var inner=shapeInsetVariable(base.points,D);
  return inner.valid?inner.points:null;
}
/* Лист чертежа T с контуром меньшего стекла вместо общего; box — прежний: размеры снаружи стоят за большим стеклом. */
function shapeMuntinSheet(T){
  var P=T&&shapeMuntinSeal(sDraft);if(!P)return T;
  return Object.assign({},T,{P:P,b:fabEdgeBounds(P),px:P.map(function(p){return shapeAt(T,p);}),box:shapeBoxPx(T)});
}
function shapeMuntinGeoFor(shape){
  var cav=shape&&shape.muntin&&shape.muntin.enabled?shape.muntin:null;
  if(!cav||!(cav.verticalBars||cav.horizontalBars))return null;
  var def=newMuntinDef(shape.id||'draft');
  def.muntin=normalizeMuntinModel(def.muntin);
  def.muntin.productId=cav.productId;def.muntin.bar=cav.bar;
  def.muntin.layout.verticalBars=cav.verticalBars;
  def.muntin.layout.horizontalBars=cav.horizontalBars;
  def.flipped=!!cav.flipped;
  /* Посадка на стекле: зазор от кромки до первого бара (sightline), торцевой
     зазор и способ отсчёта. */
  ['edgeInsetX','edgeInsetY','endClearance'].forEach(function(k){
    var p=cav[k]?fabParseDimStrict(cav[k]):null;
    if(p&&p.ok&&p.v>=0)def.muntin.production[k]=p.v;
  });
  if(cav.edgeMode==='axis')def.muntin.production.edgeMode='axis';
  var seal=shapeMuntinSeal(shape);if(seal)def.outline=seal;
  var r=MuntinModule.compute(shape,def);
  /* Позиции, сдвинутые вручную, сильнее равномерной раскладки: «двигать бар не
     эквивалентно» делают здесь, на чертеже. Модуль в ручном режиме требует ось
     для КАЖДОГО бара, поэтому незаполненные подставляются из равномерного
     расчёта — иначе один сдвинутый бар уносил с чертежа все остальные. */
  var custom=cav;
  if(cav.fromEdge&&r&&r.valid){
    var d=fabParseDimStrict(cav.fromEdge).v;
    if(!(d<Math.min(r.geo.spanW,r.geo.spanH)/2))return null;
    custom={vertical:[d,r.geo.spanW-d].map(String),horizontal:[d,r.geo.spanH-d].map(String)};
  }
  var manual=(custom.vertical||[]).some(Boolean)||(custom.horizontal||[]).some(Boolean);
  if(manual&&r&&r.valid){
    var fill=function(list,auto,count){
      var out=[];
      for(var i=0;i<count;i++){
        var v=String((list||[])[i]==null?'':(list||[])[i]).trim();
        var p=v?fabParseDimStrict(v):null;
        out.push(p&&p.ok?p.v:(auto&&auto[i]!=null?auto[i]:0));
      }
      return out;
    };
    def.muntin.production.mode='custom';
    def.muntin.production.verticalPositions=fill(custom.vertical,r.geo.v||[],def.muntin.layout.verticalBars);
    def.muntin.production.horizontalPositions=fill(custom.horizontal,r.geo.h||[],def.muntin.layout.horizontalBars);
    var manualResult=MuntinModule.compute(shape,def);
    if(cav.fromEdge||manualResult&&manualResult.valid)r=manualResult;
  }
  return r&&r.valid?{geo:r.geo,M:r.M,def:def,result:r}:null;
}
/* Прямоугольник стекла на чертеже; у нарисованного скоса — по четырём углам:
   каждый едет со своим местом. */
function shapeBoxSvg(T,x1,y1,x2,y2,d,attrs){
  var a=shapeAt(T,[x1,y2]),c=shapeAt(T,[x2,y1]);
  if(!T.at){
    return `<rect x='${a[0].toFixed(d)}' y='${a[1].toFixed(d)}'`
      +` width='${(c[0]-a[0]).toFixed(d)}' height='${(c[1]-a[1]).toFixed(d)}' ${attrs}/>`;
  }
  var path=[a,shapeAt(T,[x2,y2]),c,shapeAt(T,[x1,y1])].map(function(p,i){
    return (i?'L ':'M ')+p[0].toFixed(d)+' '+p[1].toFixed(d);
  }).join(' ');
  return `<path d='${path} Z' ${attrs}/>`;
}
/* Место раскладки на листе. Бар стоит под 90°, как его режут и ставят: на скошенном
   стекле картинка не наклоняет его вместе с кромкой (владелец, 03.12.2026). */
function shapeMuntinAt(T){
  var mx=(T.b.minX+T.b.maxX)/2,my=(T.b.minY+T.b.maxY)/2;
  return {
    x:function(x){return shapeAt(T,[x,my])[0];},
    y:function(y){return shapeAt(T,[mx,y])[1];}
  };
}
function shapeMuntinBarsSvg(T){
  var got=shapeMuntinGeoForDraft();if(!got||!T)return '';
  var g=got.geo,bar=muntinProductOf(got.M),face=+g.face||0;
  if(!(face>0))return '';
  /* Чертёж — вид снаружи, поэтому берётся наружная сторона бара; у
     развёрнутого двухцветного профиля это вторая. */
  var flip=!!(got.def&&got.def.flipped);
  var fill=(flip?bar.interiorHex:bar.exteriorHex)||'#202020',half=face/2;
  var S=shapeMuntinSheet(T),out=shapeMuntinGapSvg(S,g);
  /* Концы бара — на кромке своей стороны. */
  shapeMuntinBoxes(T).forEach(function(r){
    if(!(r.w>0&&r.h>0))return;
    out+=`<rect x='${r.x.toFixed(2)}' y='${r.y.toFixed(2)}' width='${r.w.toFixed(2)}' height='${r.h.toFixed(2)}'`
      +` class='shape-muntin-bar' fill='${fill}' stroke='#101828' stroke-width='.6'/>`;
  });
  out+=shapeMuntinSightlineSvg(S,g,half);
  T.munLeft=S.munLeft;
  return out;
}
/* Герметик и спейсер между кромкой стекла и раскладкой — чёрная полоса шириной в GAP. Базово 7/16″: 3/16″ силикон или
   полисульфид + 1/4″ высота спейсера (владелец, 23.12.2026); меняют Gap X и Gap Y фигуры (владелец, 08.12.2026: «от
   края стекла до GAP сделай чёрную заливку; если GAP увеличивается, то и заполнение»). Идёт вдоль всей кромки — и по дуге,
   и по косой стороне, и вокруг выемки (владелец, 23.12.2026: «арка не имеет силикона»): обводка контура, обрезанная по
   стеклу; внутрь попадает половина обводки. scale — разный GAP X и Y. */
var SHAPE_MB_CLIP=0;
function shapeMuntinGapSvg(T,g){
  var ix=Math.max(0,+g.ix||0),iy=Math.max(0,+g.iy||0);
  if(!(ix>0||iy>0))return '';
  var rx=Math.max(.01,ix*T.sc),ry=Math.max(.01,iy*T.sc);
  var glass=(T.px||T.P.map(function(p){return shapeAt(T,p);}));
  var path=function(kx,ky,d){
    return 'M '+glass.map(function(p){return (p[0]/kx).toFixed(d)+' '+(p[1]/ky).toFixed(d);}).join(' L ')+' Z';
  };
  var id='shapeMbGap'+(++SHAPE_MB_CLIP);
  return `<defs><clipPath id='${id}'><path d='${path(1,1,1)}'/></clipPath></defs><g clip-path='url(#${id})'>`
    +`<path class='shape-muntin-gap' d='${path(rx,ry,3)}' transform='scale(${rx.toFixed(4)} ${ry.toFixed(4)})'`
    +` fill='none' stroke='#000' stroke-width='2' stroke-linejoin='round'/></g>`;
}
/* Sightline: расстояния в свету — от зазора до первого бара, между барами и до
   противоположной кромки. Это главное, что читает цех: бар ставят по этим
   размерам, а не по осям. Меряется по ЛИЦУ бара, поэтому от оси отнимается
   половина профиля.

   Каждый размер рисует общий shapeDimChainSvg (free): это подпись чертежа —
   мышь по осям, A− / A+ / ↻ / Hide / Reset (shapeMbDimItem, drawingLayout['mb:…'] и ['mb:…|line']);
   оформление в отпечаток формы не входит — подвинутая подпись не должна
   помечать строки заказов устаревшими. */
const SHAPE_MUNTIN_DIM='mb:',SHAPE_MUNTIN_COL_GAP=24;
/* Число размера раскладки — без знака дюйма (владелец, 08.12.2026: «и так ясно, что используем»); на листе в мм — мм. */
function shapeMbMm(T){return !!(T&&(T.metric||T.inchMark));}
function shapeMbText(T,v){return shapeMbMm(T)?shapeMetricFormat(v*SHAPE_MM_PER_INCH):dimPrint(v,frac64(v));}
/* Где стоят ряд и столбец размеров в свету: обычное место — 0.94 высоты и 0.86
   ширины; если там число встаёт на бар, на кромку или на линию другого размера —
   другое место той же ячейки или другая ячейка (у Prairie — средняя). Число
   остаётся в своей ячейке; шире её — повёрнуто. h / v — места чисел по ячейкам.

   Место выбирается по штрафу: каждое налезание добавляет к cost, берётся самое дешёвое.

   outX — место столбца высот снаружи стекла слева. Столбец — внутри, как всегда; наружу — только когда внутри числа налезли
   бы друг на друга (владелец, 08.12.2026: «всегда внутри», а наружу — «не в ту сторону, где размеры от отступа, а в другую»:
   лесенка — справа, столбец — слева). */
function shapeMuntinDimPlace(T,at,half,left,right,bottom,top,v,h,outX){
  /* Ячейки в свету между барами list: от края lo до края hi. */
  function cells(list,lo,hi){
    var out=[],from=lo;
    list.forEach(function(p){out.push([from,p-half]);from=p+half;});
    out.push([from,hi]);
    return out;
  }
  var V=v.length?cells(v,left,right):[],H=h.length?cells(h,bottom,top):[];
  var bars=shapeMuntinBoxes(T);
  /* Контур стекла на листе; у кривых хватает шестидесяти точек. */
  var glass=(T.px||T.P.map(function(p){return shapeAt(T,p);})).filter(function(p,i,all){
    return all.length<60||!(i%Math.ceil(all.length/60));
  });
  /* Числа размеров фурнитуры, вырезов и отверстий — число раскладки на них не встаёт (аудит подписей 08.12.2026:
     «27 11/16» Muntin лежал на «35 11/16» отверстия). Их места — тем же проходом вхолостую, что и у плана листа. */
  function otherNumbers(){
    if(T.collect)return [];
    var C=Object.assign({},T,{collect:[]});
    try{
      shapeManufacturingMarkersSvg(null,C);
      shapeCutoutDimsSvg(C);
      shapeAnnotationDimsSvg(C);
    }catch(e){return [];}
    return C.collect.map(function(o){return shapeSlopeChainBoxes(o)[0];}).filter(Boolean);
  }
  var others=otherNumbers();

  /* Точка листа px — обратно в дюймы фигуры на отрезке [a, b]. */
  function back(px,f,a,b){
    var p=f(a),q=f(b);
    return a+(b-a)*(px-p)/((q-p)||1);
  }
  function width(c){return dimPrintWide(shapeMbText(T,c[1]-c[0])).length*10.8;}
  /* Линия задевает рамку b: x — вертикальная, без x — горизонтальная y. */
  function on(b,x,y,gap){
    return x!=null?b.x<x+gap&&b.x+b.w>x-gap:b.y<y+gap&&b.y+b.h>y-gap;
  }
  function offGlass(b){
    var crosses=glass.some(function(g,i){return shapeSlopeSegHit(g,glass[(i+1)%glass.length],b);});
    return crosses||!fabPointInPoly([b.x+b.w/2,b.y+b.h/2],glass);
  }
  /* Штраф места: на баре 3, на чужом числе 2.5, на кромке или вне стекла 2. */
  function foul(b){
    var onBar=bars.some(function(c){return shapeSlopeBoxHit(b,c,0);});
    var onNumber=others.some(function(c){return shapeSlopeBoxHit(b,c,2);});
    return (onBar?3:0)+(onNumber?2.5:0)+(offGlass(b)?2:0);
  }
  /* Рамка числа: в ряду ширин (число над линией y) и в столбце высот (слева от линии x). tight — число шире ячейки и
     повёрнуто. pair — вторая строка у «in + mm». */
  var pair=shapeMbText(T,1).indexOf(DIM_ALT)>=0?15:0;
  function rowBox(m,tight,w,y){
    return tight?{x:m-8,y:y-12-w,w:16,h:w+14}:{x:m-w/2,y:y-28-pair,w:w,h:30+pair};
  }
  function colBox(m,tight,w,x){
    return tight?{x:x-8-w,y:m-8,w:w+10,h:15+pair}:{x:x-36-pair,y:m-w/2,w:38+pair,h:w};
  }
  /* Число ячейки [a, c]: по центру, а задевает линию line другого размера — по одну её сторону. */
  function spot(a,c,w,box,pos,line,vertical){
    var lo=Math.min(a,c),hi=Math.max(a,c),tight=w+6>hi-lo,mid=(lo+hi)/2,best=null;
    var tries=line>lo&&line<hi?[mid,(lo+line)/2,(line+hi)/2]:[mid];
    tries.forEach(function(m,n){
      var b=box(m,tight,w,pos);
      var near=function(gap){return line!=null&&on(b,vertical?null:line,vertical?line:null,gap);};
      var cost=foul(b)+(near(1)?2:near(4)?.4:0)+n*.01;
      if(!best||cost<best.cost)best={cost:cost,m:m,tight:tight,b:b};
    });
    return best;
  }
  /* Ряд на высоте y и столбец на x (точки листа): места всех чисел и общий штраф. */
  function plan(x,y){
    var out=outX!=null&&x===outX;
    var yv=back(y,at.y,bottom,top),xv=out?left:back(x,at.x,left,right);
    var lastV=V.length-1,lastH=H.length-1;
    var row=V.map(function(c,i){
      var from=i?at.x(c[0]):shapeAt(T,[left,yv])[0];
      var to=i<lastV?at.x(c[1]):shapeAt(T,[right,yv])[0];
      return spot(from,to,width(c),rowBox,y,H.length?x:null,false);
    });
    var col=H.map(function(c,i){
      var lo=i?at.y(c[0]):shapeAt(T,[xv,bottom])[1];
      var hi=i<lastH?at.y(c[1]):shapeAt(T,[xv,top])[1];
      /* Снаружи стекла число столбца ничему не мешает: по середине своей клетки. */
      if(out){
        var tall=Math.abs(hi-lo);
        return {cost:0,m:(lo+hi)/2,tight:width(c)+6>tall,b:{x:x,y:Math.min(lo,hi),w:24,h:tall},out:true};
      }
      return spot(lo,hi,width(c),colBox,x,V.length?y:null,true);
    });
    var cost=out?1.5:0;
    row.concat(col).forEach(function(q){cost+=q.cost;});
    row.forEach(function(q){
      col.forEach(function(z){if(shapeSlopeBoxHit(q.b,z.b,2))cost+=2;});
    });
    /* Линия столбца выходит за стекло. */
    var colLeaves=!out&&H.length&&[.03,.97].some(function(k){
      return !fabPointInPoly([x,at.y(bottom+(top-bottom)*k)],glass);
    });
    if(colLeaves)cost+=2;
    /* Линия размера идёт по самому бару. */
    bars.forEach(function(b){
      var colOnBar=!out&&b.h>b.w&&H.length&&on(b,x,null,4);
      var rowOnBar=b.w>b.h&&V.length&&on(b,null,y,4);
      if(colOnBar||rowOnBar)cost+=3;
    });
    return {cost:cost,x:xv,y:yv,h:row,v:col,outX:out?x:null};
  }

  var xs=[at.x(left+(right-left)*.86)],ys=[at.y(bottom+(top-bottom)*.94)];
  if(H.length)(V.length?V:[[left,right]]).slice().reverse().forEach(function(c){xs.push(at.x(c[1])-7,at.x(c[0])+40+pair);});
  if(outX!=null)xs.push(outX);
  if(V.length)(H.length?H:[[bottom,top]]).slice().reverse().forEach(function(c){ys.push(at.y(c[1])+36+pair,at.y(c[0])-10);});
  var best=null;
  ys.forEach(function(y,j){
    xs.forEach(function(x,i){
      /* Обычное место свободно — дальше не ищем. */
      if(best&&best.cost<1)return;
      var q=plan(x,y);
      q.cost+=(i+j)*.05;
      if(!best||q.cost<best.cost)best=q;
    });
  });
  return best;
}
/* Бары раскладки на чертеже — число на них не встаёт. */
function shapeMuntinBoxes(T){
  var got=shapeMuntinGeoForDraft();if(!got||!(+got.geo.face>0))return [];
  var g=got.geo,half=g.face/2,at=shapeMuntinAt(T);
  var box=function(l,t,r,d){return {x:l,y:t,w:r-l,h:d-t};};
  var vertical=(g.verticalSegments||[]).map(function(s){
    return box(at.x(s.x-half),shapeAt(T,[s.x,s.y2])[1],at.x(s.x+half),shapeAt(T,[s.x,s.y1])[1]);
  });
  var horizontal=(g.horizontalSegments||[]).map(function(s){
    return box(shapeAt(T,[s.x1,s.y])[0],at.y(s.y+half),shapeAt(T,[s.x2,s.y])[0],at.y(s.y-half));
  });
  return vertical.concat(horizontal);
}
function shapeMuntinSightlineSvg(T,g,half){
  var b=T.b,out='',at=shapeMuntinAt(T);
  var ix=Math.max(0,+g.ix||0),iy=Math.max(0,+g.iy||0);
  var left=b.minX+ix,right=b.maxX-ix,bottom=b.minY+iy,top=b.maxY-iy;
  if(!(right>left&&top>bottom))return '';
  /* Пунктира зазора нет: его край показывает чёрная полоса зазора (shapeMuntinGapSvg; владелец, 08.12.2026). */
  /* Конец размера: у бара — по бару, у края — по самой кромке. */
  function endX(x,y){return x>left+1e-6&&x<right-1e-6?at.x(x):shapeAt(T,[x,y])[0];}
  function endY(x,y){return y>bottom+1e-6&&y<top-1e-6?at.y(y):shapeAt(T,[x,y])[1];}
  /* Общее у всех размеров в свету; q — место числа в ячейке (shapeMuntinDimPlace). */
  function chain(id,value,cls,q,own){
    return shapeDimChainSvg(Object.assign({id:SHAPE_MUNTIN_DIM+id,cls:cls,selected:true,T:T,dir:-1,side:-1,
      text:shapeMbText(T,value),mid:q&&q.m,cell:true,free:true,raw:true},own));
  }
  function dimH(id,x1,x2,value,cls,q){
    if(!(value>1/64))return '';
    var yy=at.y(rowY),a=endX(x1,rowY),c=endX(x2,rowY);
    if(Math.abs(c-a)<6)return '';
    return chain(id,value,cls,q,{axis:'h',vertical:false,a:[a,yy],b:[c,yy],pos:yy,upright:!!(q&&q.tight)});
  }
  function dimV(id,y1,y2,value,cls,q){
    if(!(value>1/64))return '';
    var outside=place.outX!=null,x=outside?left:colX;
    var a=endY(x,y1),c=endY(x,y2),flat=!!(q&&q.tight);
    if(Math.abs(c-a)<6)return '';
    /* Столбец снаружи слева: линия за кромкой, выносные от кромки, число наружу. */
    if(outside)return chain(id,value,cls,q,{axis:'v',vertical:true,a:[box.left,a],b:[box.left,c],pos:place.outX,flat:flat,witness:true});
    var xx=at.x(x);
    return chain(id,value,cls,q,{axis:'v',vertical:true,a:[xx,a],b:[xx,c],pos:xx,flat:flat,side:q&&q.side||-1});
  }
  /* Места баров g.v, g.h — от края раскладки; на листе — точки фигуры: у Smart с уходом влево, Corner Offset, Custom не от
     нуля и меньшего стекла ступенчатого пакета край не в нуле. */
  function places(list,from){return (list||[]).map(function(p){return p+from;}).sort(function(a,c){return a-c;});}
  var v=places(g.v,g.minX||0),h=places(g.h,g.minY||0);
  var box=shapeBoxPx(T),outX=h.length?box.left-SHAPE_MUNTIN_COL_GAP:null;
  var place=shapeMuntinDimPlace(T,at,half,left,right,bottom,top,v,h,outX),rowY=place.y,colX=place.x;
  T.munLeft=place.outX!=null;
  /* Зазор подписан отдельно — по нему видно, откуда идёт отсчёт; число — за кромкой. */
  var off=shapeMbText(T,iy).indexOf(DIM_ALT)>=0?18:11; /* «in + mm» — две строки, дальше от кромки */
  out+=dimH('gx',b.minX,left,ix,'gap',{m:shapeAt(T,[b.minX,rowY])[0]-off,tight:true});
  /* Под серединой стекла стоит габарит (у круга — прямо под кромкой): число зазора — с другой стороны своей линии. */
  var gyX=at.x(colX),mid=(box.left+box.right)/2,clash=dimPrintWide(shapeDrawingDim(T.W)).length*5.4+6;
  var gyLeft=gyX-8-dimPrintWide(shapeMbText(T,iy)).length*10.8,gySide=gyX-8>mid-clash&&gyLeft<mid+clash&&gyX>=mid?1:-1;
  out+=dimV('gy',b.minY,bottom,iy,'gap',{m:shapeAt(T,[colX,b.minY])[1]+off,tight:true,side:gySide});
  var prev=left,n=0;
  v.forEach(function(x){
    n++;
    out+=dimH('cv'+n,prev,x-half,x-half-prev,'clear',place.h[n-1]);
    prev=x+half;
  });
  if(v.length){
    n++;
    out+=dimH('cv'+n,prev,right,right-prev,'clear',place.h[n-1]);
  }
  prev=bottom;n=0;
  h.forEach(function(y){
    n++;
    out+=dimV('ch'+n,prev,y-half,y-half-prev,'clear',place.v[n-1]);
    prev=y+half;
  });
  if(h.length){
    n++;
    out+=dimV('ch'+n,prev,top,top-prev,'clear',place.v[n-1]);
  }
  return out+shapeMuntinRunDimsSvg(T,g,half,{left:left,right:right,bottom:bottom,top:top,v:v,h:h,at:at,dimId:SHAPE_MUNTIN_DIM});
}
/* Накопительные размеры от зазора: до второго бара, до третьего и так далее.
   Первый повторил бы первый размер в свету, поэтому пропускается. Считается до
   БЛИЖНЕГО лица бара — 15 5/16 + 5/8 + 15 1/4 = 31 3/16, ровно как читает цех.

   Лесенка стоит снаружи стекла: габаритная ширина живёт снизу, высота слева,
   а поля сверху и справа свободны. Шаг полос зажимается по свободному полю —
   на печатном листе поля урезаны, и десяток баров иначе ушёл бы за лист. */
function shapeMuntinRunDimsSvg(T,g,half,ctx){
  var out='',v=ctx.v,h=ctx.h;
  var box=shapeBoxPx(T),glassTop=box.top,glassRight=box.right;
  var pitch=function(room,count){return count>0?Math.max(11,Math.min(SHAPE_MUNTIN_ROW,(room-34)/count)):0;};
  var pv=pitch(glassTop,Math.max(0,v.length-1)),ph=pitch(Math.max(0,T.vw-glassRight),Math.max(0,h.length-1));
  v.forEach(function(x,i){
    if(i===0||!(pv>0))return;
    var value=(x-half)-ctx.left;
    if(!(value>1/64))return;
    var y=glassTop-i*pv;
    out+=shapeDimChainSvg({id:ctx.dimId+'rv'+(i+1),axis:'h',vertical:false,cls:'run',selected:true,T:T,
      a:[shapeAt(T,[ctx.left,ctx.top])[0],y],b:[ctx.at.x(x-half),y],pos:y,dir:-1,side:-1,
      text:shapeMbText(T,value),free:true,raw:true});
  });
  h.forEach(function(y,i){
    if(i===0||!(ph>0))return;
    var value=(y-half)-ctx.bottom;
    if(!(value>1/64))return;
    var x=glassRight+i*ph;
    out+=shapeDimChainSvg({id:ctx.dimId+'rh'+(i+1),axis:'v',vertical:true,cls:'run',selected:true,T:T,
      a:[x,shapeAt(T,[ctx.right,ctx.bottom])[1]],b:[x,ctx.at.y(y-half)],pos:x,dir:1,side:1,
      text:shapeMbText(T,value),free:true,raw:true});
  });
  return out;
}
/* Баров стало меньше — оформление исчезнувших размеров осталось бы мусором в
   форме и вернулось бы, когда бар снова добавят. */
function shapeMuntinPruneDims(){
  if(!sDraft)return;
  var all=sDraft.dims||{},m=sDraft.muntin,live={};
  if(m&&m.enabled){
    var got=shapeMuntinGeoForDraft(),geo=got&&got.geo;
    var nv=geo?(geo.v||[]).length:0,nh=geo?(geo.h||[]).length:0,i;
    live[SHAPE_MUNTIN_DIM+'gx']=1;live[SHAPE_MUNTIN_DIM+'gy']=1;
    for(i=1;i<=nv+1;i++)live[SHAPE_MUNTIN_DIM+'cv'+i]=1;
    for(i=1;i<=nh+1;i++)live[SHAPE_MUNTIN_DIM+'ch'+i]=1;
    for(i=2;i<=nv;i++)live[SHAPE_MUNTIN_DIM+'rv'+i]=1;
    for(i=2;i<=nh;i++)live[SHAPE_MUNTIN_DIM+'rh'+i]=1;
  }
  Object.keys(all).forEach(function(id){
    if(String(id).indexOf(SHAPE_MUNTIN_DIM)===0&&!live[id])delete all[id];
  });
  var lay=sDraft.drawingLayout;
  if(!lay||typeof lay!=='object')return;
  Object.keys(lay).forEach(function(id){
    var key=String(id).replace(/^mm:/,'').replace(/\|line$/,'');
    if(key.indexOf(SHAPE_MUNTIN_DIM)===0&&!live[key])delete lay[id];
  });
}
