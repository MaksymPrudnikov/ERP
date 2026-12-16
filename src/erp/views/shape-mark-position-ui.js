/* =====================================================================
   erp/views/shape-mark-position-ui · место метки Fabrication: от какой кромки меряют и как метка держится за край
   Имена и короткие коды меток, числа с шагом 1/16″, отсчёт Left / Center / Right и Bottom / Center / Top, положение
   отверстий, пар и троек. Размер стекла поменяли — метка остаётся на том же расстоянии от своей кромки: расстояния
   снимаются до правки (shapeCaptureMarkAnchors) и возвращаются после неё (shapeApplyMarkAnchors). Метка на рез не влияет.
   Вынесено из view/sales/shape-ui 15.12.2026 без смены поведения.
   IN : фигура в редакторе (sDraft.manufacturingItems, features, dims; shapeDraftResult — view/sales/shape-ui); справочник
        фурнитуры (erp/masterdata/hardware); кромки для фурнитуры (shapeMiEdgeDefs, shapeMiShownDistance…)
   OUT: shapeManufacturingItems, shapeManufacturingGeometry, shapeFrac16, shapeDrawingDim16, shapeMarkDrawingLabel — метки и
        их подписи; shapeRef…, shapePinRef — отсчёт (Left / Right — от вертикальной кромки, продолженной: shapeRefSideEdge;
        второе число держится при вводе первого: shapeRefHold); shapeGeometryEdit — одна дверь для правки размеров фигуры;
        shapeManufacturingHolePosition, shapeSetManufacturingHole…, shapeSetHole… — отверстия; shapeAfterRenderFocus — курсор
        в карточке или поле меню после отрисовки
   ===================================================================== */

/* ---------- Manufacturing items / derived Services ----------
   One click in the editor creates one production mark. The mark belongs to the
   Shape revision and is visible on the Production Drawing, but it never changes
   the DXF/cutting contour. Commercial Services are calculated from the marks. */
function shapeManufacturingItems(){
  if(!sDraft.manufacturingItems)sDraft.manufacturingItems=[];
  return sDraft.manufacturingItems;
}
/* Имя и короткий код вида приходят из справочника фурнитуры: там владелец
   заводит пивоты и всё остальное сам. Hole в справочнике нет намеренно —
   отверстие не фурнитура, у него своя единица и свой прайс по диаметру. */
function shapeManufacturingItemTitle(type){
  if(type==='hole')return 'Hole';
  return hardwareKindIsKnown(type)?hardwareKindName(type):shapeMiOperationName(type);
}
function shapeHoleName(item){
  var count=shapeHoleCount(item);
  return count===3?'Hole Triple':count===2?'Hole Double':'Hole Single';
}
function shapeManufacturingShort(type,item){
  var count=shapeHoleCount(item);
  if(type!=='hole')return hardwareKindShort(type);
  return count===3?'HOL3':count===2?'HOL2':'HOLE';
}
/* Модель, как её видит цех. Пусто = модель ещё не выбрана: это не ошибка
   расчёта, но по чертежу тогда непонятно, какой шаблон брать. */
function shapeManufacturingModelName(item){return hardwareItemModelName(item);}
/* Подпись метки на чертеже. Модель выводится КОРОТКИМ именем: `GEN37` читается
   и с экрана, и с бумаги, а `HNG · Geneva 37` в ту же строку не влезает. Кода
   вида рядом с моделью нет намеренно — `GEN37` уже говорит, что это петля. Без
   модели остаётся код вида: `CLMP` лучше, чем пустое место. */
function shapeMarkDrawingLabel(item){
  if(item&&item.type==='hole')return shapeHoleName(item).toUpperCase();
  return hardwareItemModelShort(item)||shapeManufacturingShort(item.type);
}

/* ---------- Числа с шагом 1/16″ ---------- */
function shapeSnapManufacturing16(v){
  var n=+v;
  return isFinite(n)?Math.round(n*16)/16:NaN;
}
function shapeFrac16(v){
  var n=shapeSnapManufacturing16(v);if(!isFinite(n))return '';
  var sign=n<0?'-':'';
  n=Math.abs(n);
  var whole=Math.floor(n+1e-9),num=Math.round((n-whole)*16);
  if(num===16){whole++;num=0;}
  if(!num)return sign+String(whole);
  /* Сократить дробь: 8/16 → 1/2. */
  var a=num,b=16;
  while(b){var t=a%b;a=b;b=t;}
  return sign+(whole?whole+' ':'')+(num/a)+'/'+(16/a);
}
function shapeDim16(v){return shapeFrac16(v)+'″';}
/* Короткое число для листа: единицы указаны в примечании чертежа. */
function shapeDrawingDim16(v){return dimPrint(+v,shapeFrac16(v));}

/* ---------- Стекло и кромки, от которых меряют ---------- */
function shapeManufacturingGeometry(){
  if(shapeIsDxfSource(sDraft)){
    var source=shapeNormalizeSource(sDraft.source),P=source.preview.points||[];
    return P.length<3?null:{P:P,b:fabEdgeBounds(P)};
  }
  var r=shapeDraftResult();if(!r||!r.valid||!(r.points||[]).length)return null;
  /* V — углы стекла без радиусов: от них меряется фурнитура (shapeManufacturingEdgeDefs). */
  var V=(r.vertices||[]).map(function(v){return [+v.x,+v.y];}).filter(function(q){return isFinite(q[0])&&isFinite(q[1]);});
  var ids=V.length===(r.vertices||[]).length?shapeVertexEdgeKeys(r.vertices):null,corners=V.length>=3;
  /* ids — номера кромок V, names — их буквы, как в Edge processing (shapeMiAllEdges). */
  return {P:r.points,b:fabEdgeBounds(r.points),V:corners?V:null,ids:corners?ids:null,names:shapeEdgeNames(r.geometry)};
}
/* Датумы размера для точки: где проходит кромка слева, справа, снизу и сверху
   НА УРОВНЕ самой точки. У прямой стороны это совпадает с габаритом и цифра не
   меняется; у скошенной, у нотча и у выреза берётся сама кромка. Владелец:
   «кладу на левый край, а меряет от правого» — так и было, пока отсчёт шёл от
   габаритного прямоугольника, который у скошенной детали стоит на дальнем углу. */
function shapeRefDatums(g,x,y){
  var b=(g&&g.b)||{minX:0,maxX:0,minY:0,maxY:0},P=(g&&g.P)||[],p=[x,y];
  var left=shapeRefSideEdge(P,p,'left'),right=shapeRefSideEdge(P,p,'right');
  var bottom=fabAxisEdgeCoord(P,p,'v','bottom'),top=fabAxisEdgeCoord(P,p,'v','top');
  return {left:left.x==null?b.minX:left.x,right:right.x==null?b.maxX:right.x,bottom:bottom==null?b.minY:bottom,top:top==null?b.maxY:top,
    leftExt:left.ext,rightExt:right.ext};
}
/* Left / Right от кромки, а не от того, во что упёрся луч (владелец 15.12.2026, заметки 88668 и 88669: «Right 23 7/16
   отсчитано от соседнего отверстия», «Left 41 3/8 ломается»). Отверстие ниже правой или выше левой вертикальной кромки
   параллелограмма: луч на его уровне упирается в скос, и размер шёл от скоса. Теперь: луч упёрся в вертикальную кромку —
   как было; в косую, а с этой стороны у стекла есть вертикальная кромка — от неё, продолженной (ближайшей по высоте),
   ext — её конец, от которого на чертеже тянется выносная. Вертикальной с этой стороны нет — как было: от косой кромки
   на уровне точки («под углом пока не трогаем», 16.12.2026). Сторона короче 1/4″ кромкой не считается. */
function shapeRefSideEdge(P,p,side){
  var hit=fabAxisEdgeCoord(P,p,'h',side),left=side==='left',best=null,eps=1e-6;
  for(var i=0,n=(P||[]).length;i<n;i++){
    var a=P[i],c=P[(i+1)%n];if(Math.abs(a[0]-c[0])>eps||Math.abs(a[1]-c[1])<.25)continue;
    var lo=Math.min(a[1],c[1]),hi=Math.max(a[1],c[1]),sx=(a[0]+c[0])/2;
    if(left?sx>p[0]+eps:sx<p[0]-eps)continue;
    if(hit!=null&&Math.abs(sx-hit)<eps&&p[1]>=lo-eps&&p[1]<=hi+eps)return {x:hit,ext:null};
    var gap=p[1]<lo?lo-p[1]:p[1]>hi?p[1]-hi:0;
    if(!best||gap<best.gap-eps||(Math.abs(gap-best.gap)<=eps&&(left?sx<best.x:sx>best.x)))best={x:sx,gap:gap,end:[sx,p[1]<lo?lo:p[1]>hi?hi:p[1]]};
  }
  if(!best)return {x:hit,ext:null};
  return {x:best.x,ext:best.gap>eps?best.end:null};
}
/* Ввели одно из двух чисел — второе остаётся тем, что человек видел. Над скосом Bottom меряется до кромки под точкой, и сдвиг
   по Left сдвигал бы и Bottom (88669: ввели Bottom 14 1/4, после Left стало 12 3/8 — проверка 16.12.2026). axis — ось, чьё
   число d от ref держим; (x, y) — точка после правки другой оси, может быть и вне стекла: кромку снизу / сверху берём на
   ближнем к ней отрезке вертикали внутри стекла (shapeRefSpan). Center держит сам себя (shapeCenterSync). */
function shapeRefHold(g,x,y,axis,ref,d){
  if(ref==='center')return axis==='h'?x:y;
  ref=shapeRefMeasure(axis,ref);
  if(axis==='h')return shapeRefCoord(g,shapeRefDatums(g,x,y),'h',ref,d);
  var s=shapeRefSpan(g.P,x,y);if(!s)return y;
  return ref==='top'?s.hi-d:s.lo+d;
}
function shapeRefSpan(P,x,y){
  var c=[],best=null;
  for(var i=0,n=(P||[]).length;i<n;i++){
    var a=P[i],b=P[(i+1)%n];if((a[0]>x)===(b[0]>x))continue;
    c.push(a[1]+(x-a[0])/(b[0]-a[0])*(b[1]-a[1]));
  }
  c.sort(function(p,q){return p-q;});
  for(var k=0;k+1<c.length;k+=2){var lo=c[k],hi=c[k+1],gap=y<lo?lo-y:y>hi?y-hi:0;if(!best||gap<best.gap)best={lo:lo,hi:hi,gap:gap};}
  return best;
}
/* Отсчёт от стороны или Center (владелец 11.12.2026: «везде есть лево, право, верх, низ, но нет по центру стекла»; второй заход
   того же дня: «опция центр должна располагать по центру стекла, и размеры идут от края — верха или низа»; «посередине» и «от
   низа»). Center — элемент ровно посередине габарита стекла, живая привязка: стекло поменяли — снова посередине
   (shapeCenterSync). Размер у него обычный — от левой кромки / от низа (shapeRefMeasure), без знака ℄ и минуса. Остальные —
   от кромки на линии точки (shapeRefDatums), как было. Одна дверь для окна, отверстия, штампа, Sandblast и привязок. */
function shapeRefNorm(axis,ref){
  if(ref==='center')return 'center';
  if(axis==='h')return ref==='right'?'right':'left';
  return ref==='top'?'top':'bottom';
}
function shapeRefMeasure(axis,ref){
  if(ref!=='center')return ref;
  return axis==='h'?'left':'bottom';
}
function shapeRefMid(g,axis){
  var b=(g&&g.b)||{minX:0,maxX:0,minY:0,maxY:0};
  return axis==='h'?(b.minX+b.maxX)/2:(b.minY+b.maxY)/2;
}
function shapeRefDatum(g,dat,axis,ref){
  ref=shapeRefMeasure(axis,ref);
  if(axis==='h')return ref==='right'?dat.right:dat.left;
  return ref==='top'?dat.top:dat.bottom;
}
function shapeRefDist(g,dat,axis,ref,c){
  var o=shapeRefDatum(g,dat,axis,ref);
  return shapeSnapManufacturing16(ref==='right'||ref==='top'?o-c:c-o);
}
function shapeRefCoord(g,dat,axis,ref,d){
  if(ref==='center')return shapeRefMid(g,axis);
  var o=shapeRefDatum(g,dat,axis,ref);
  return ref==='right'||ref==='top'?o-d:o+d;
}
/* Выбор отсчёта в карточке и подсказка под числом. */
function shapeRefOptionsHTML(axis,cur){
  var list=axis==='h'
    ?[['left','Left'],['center','Center'],['right','Right']]
    :[['bottom','Bottom'],['center','Center'],['top','Top']];
  return list.map(function(o){return `<option value='${o[0]}' ${cur===o[0]?'selected':''}>${o[1]}</option>`;}).join('');
}
function shapeRefHint(axis,ref){
  if(ref==='center')return 'centered · from the '+(axis==='h'?'left':'bottom')+' edge · 1/16″';
  return 'from the '+ref+' edge · 1/16″';
}
/* Число ввели — отсчёт, который человек видел, записывается: иначе после ввода ERP сам брал ближнюю сторону и «20 снизу»
   становилось «16 сверху» (владелец 11.12.2026). Записанный не трогается. */
function shapePinRef(id,axis,ref){
  var rec=shapeDimEntry(id,axis);
  if(!rec.ref)rec.ref=ref;
}

/* ---------- Метка держится за свой край ----------
   Владелец 2 сентября 2026: «если изменить высоту фигуры с учётом отверстия, то
   метка пусть следует расстоянию, указанному от края». В записи по-прежнему
   лежат абсолютные координаты — они нужны раскрою, чертежу и DXF, — поэтому
   перед правкой геометрии снимаются расстояния до привязанных кромок, а после
   правки координаты восстанавливаются по ним.

   sMarkAnchorHold — метки, которым новое место не подошло: при уменьшении
   фигуры центр вышел бы за контур. Такая метка остаётся на месте, но её
   расстояние помнится «в долг» и возвращается, как только фигура снова
   вырастет. Без этого набранная в поле высота «36» после промежуточного «3»
   возвращала метку не туда, откуда её увели. */
var sMarkAnchorHold={},sMarkAnchorLast=null;
/* Новая или перенесённая карточка: после отрисовки — в поле зрения и курсор в её главном числе (11.12.2026). */
var sShapeFocusCard=null;
function shapeAfterRenderFocus(){
  if(typeof sShapeLayoutFocus!=='undefined'&&sShapeLayoutFocus){
    sShapeLayoutFocus=false;
    var field=document.querySelector('input[data-layout-edit]');
    if(field){field.focus();field.select();}
  }else if(typeof sShapeLayoutTyped!=='undefined'&&sShapeLayoutTyped)shapeLayoutEditRestore();
  var id=sShapeFocusCard;if(!id)return;
  sShapeFocusCard=null;
  var card=document.querySelector("[data-mi-card='"+String(id).replace(/'/g,"\\'")+"']");if(!card)return;
  if(card.scrollIntoView)card.scrollIntoView({block:'nearest'});
  var main=card.querySelector('[data-mi-main]')||card.querySelector('input:not([type=checkbox]):not([type=radio])');
  if(!main)return;
  main.focus();
  if(main.select)main.select();
}
function shapeResetMarkAnchors(){sMarkAnchorHold={};sMarkAnchorLast=null;}
function shapeCaptureMarkAnchors(){
  /* Мерить не по чему: контур сейчас невалиден. Отдаём последнюю снятую
     привязку — по ней метка и вернётся, когда фигуру починят. Набранная в поле
     высота проходит через невалидные промежуточные состояния постоянно. */
  var g=shapeManufacturingGeometry();if(!g)return null;
  var snap={holes:{},points:{},cutouts:{},edges:{}},held=sMarkAnchorHold;
  var defs=shapeManufacturingEdgeDefs(g);
  /* Долг записан уже в виде привязки, свежий замер — в виде позиции: у них
     разные имена полей, и читать их надо по-разному. */
  function anchorOf(id,pos){
    if(held[id])return {hRef:held[id].hRef,vRef:held[id].vRef,h:held[id].h,v:held[id].v};
    return pos?{hRef:pos.hRef,vRef:pos.vRef,h:pos.hDistance,v:pos.vDistance}:null;
  }
  shapeManufacturingItems().forEach(function(item){
    if(item.type==='hole'){
      var a=anchorOf(item.id,shapeManufacturingHolePosition(item,g));
      if(a)snap.holes[item.id]=a;
      return;
    }
    var edge=item.edge||'left',ed=shapeMiEdgeDefs(item,g,defs)[edge];
    if(!ed)return;
    /* По прямой — без округления: на пологом скосе 1/32″ проекции сдвинула бы
       фурнитуру на дюйм вдоль кромки. */
    var shown=shapeMiBy(item,ed)
      ?shapeMiEdgeDistance(item,ed.len)*shapeMiRun(item,ed)
      :shapeMiShownDistance(item,ed.len);
    snap.edges[item.id]={edge:edge,shown:shown};
  });
  ((sDraft&&sDraft.features)||[]).forEach(function(f){
    if(shapeIsPointMark(f)){
      var sp=anchorOf(f.id,shapeStampPosition(f,g));
      if(sp)snap.points[f.id]=sp;
    }else if(f.type==='cutout'){
      var cp=anchorOf(f.id,shapeCutoutCenterPosition(f,g));
      if(cp)snap.cutouts[f.id]=cp;
    }
  });
  sMarkAnchorLast=snap;
  return snap;
}
/* Датумы зависят от точки, а точка — от датумов: у скошенной кромки левый край
   на новой высоте стоит уже в другом месте. Решается парой итераций от старого
   положения; на прямых сторонах сходится с первого раза. */
function shapeSolveAnchorPoint(g,a,x0,y0){
  var x=x0,y=y0;
  for(var i=0;i<5;i++){
    var d=shapeRefDatums(g,x,y);
    var nx=shapeSnapManufacturing16(shapeRefCoord(g,d,'h',shapeRefNorm('h',a.hRef),a.h));
    var ny=shapeSnapManufacturing16(shapeRefCoord(g,d,'v',shapeRefNorm('v',a.vRef),a.v));
    if(!isFinite(nx)||!isFinite(ny))return null;
    var settled=Math.abs(nx-x)<1/64&&Math.abs(ny-y)<1/64;
    x=nx;y=ny;
    if(settled)break;
  }
  return fabPointInPoly([x,y],g.P)?[x,y]:null;
}
function shapeApplyMarkAnchors(snap){
  if(!snap)return false;
  var g=shapeManufacturingGeometry();if(!g)return false;
  var moved=false,defs=shapeManufacturingEdgeDefs(g);
  function place(id,anchor,x0,y0,commit){
    var p=shapeSolveAnchorPoint(g,anchor,x0,y0);
    if(!p){sMarkAnchorHold[id]=anchor;return;}
    delete sMarkAnchorHold[id];
    var shifted=Math.abs(p[0]-x0)>1e-9||Math.abs(p[1]-y0)>1e-9;
    if(shifted&&commit(p))moved=true;
  }
  function applyHole(item,a){
    var sh=shapeHoleGroupShift(item),ox=a.hRef==='center'?sh[0]:0,oy=a.vRef==='center'?sh[1]:0;
    place(item.id,a,item.x+ox,item.y+oy,function(p){
      var x=shapeSnapManufacturing16(p[0]-ox),y=shapeSnapManufacturing16(p[1]-oy);
      if(shapeHolePairProblem(Object.assign({},item,{x:x,y:y}),g))return false;
      item.x=x;item.y=y;
      return true;
    });
  }
  function applyEdge(item,e){
    var ed=shapeMiEdgeDefs(item,g,defs)[e.edge];if(!ed)return;
    var along=e.shown/shapeMiRun(item,ed);
    var d=shapeMiRefIsMid(item.id)?ed.len/2:shapeMiRefIsEnd(item.id)?ed.len-along:along;
    d=shapeSnapManufacturing16(Math.max(0,Math.min(ed.len,d)));
    if(isFinite(d)&&Math.abs(d-(+item.distance||0))>1e-9){item.distance=d;moved=true;}
  }
  shapeManufacturingItems().forEach(function(item){
    var a=snap.holes[item.id];
    if(a&&item.type==='hole'){applyHole(item,a);return;}
    var e=snap.edges[item.id];
    if(e)applyEdge(item,e);
  });
  ((sDraft&&sDraft.features)||[]).forEach(function(f){
    var a=snap.points[f.id];
    if(a&&shapeIsPointMark(f)){
      place(f.id,a,inch(f.x),inch(f.y),function(p){
        f.x=shapeFrac16(p[0]);f.y=shapeFrac16(p[1]);
        return true;
      });
      return;
    }
    var c=snap.cutouts[f.id];
    if(!c||f.type!=='cutout')return;
    /* Вырез держится за край центром, а записан нижним левым углом. */
    var cw=inch(f.width)/2,ch=inch(f.height)/2;
    place(f.id,c,inch(f.x)+cw,inch(f.y)+ch,function(p){
      f.x=frac64(shapeSnapManufacturing16(p[0]-cw));
      f.y=frac64(shapeSnapManufacturing16(p[1]-ch));
      return true;
    });
  });
  return moved;
}
function shapeGeometryEdit(fn){
  if(!sDraft)return fn();
  var snap=shapeCaptureMarkAnchors()||sMarkAnchorLast;
  var out=fn();
  if(shapeApplyMarkAnchors(snap))refreshShapeEditor();
  return out;
}

/* ---------- Отверстия: место, пара, тройка ---------- */
/* У пары и тройки Center ставит посередине середину группы; размер — от кромки до первого центра, как у Left / Bottom. */
function shapeHoleGroupShift(item){
  var C=shapeHoleCenters(item),xs=C.map(function(c){return c[0];}),ys=C.map(function(c){return c[1];});
  var mid=function(list){return (Math.min.apply(null,list)+Math.max.apply(null,list))/2;};
  return [mid(xs)-item.x,mid(ys)-item.y];
}
function shapeManufacturingHolePosition(item,g){
  g=g||shapeManufacturingGeometry();if(!g||!item||item.type!=='hole')return null;
  var hRef=shapeRefNorm('h',item.hRef),vRef=shapeRefNorm('v',item.vRef),dat=shapeRefDatums(g,item.x,item.y);
  return {hRef:hRef,vRef:vRef,
    hDistance:shapeRefDist(g,dat,'h',hRef,item.x),vDistance:shapeRefDist(g,dat,'v',vRef,item.y),
    left:shapeSnapManufacturing16(item.x-dat.left),right:shapeSnapManufacturing16(dat.right-item.x),
    bottom:shapeSnapManufacturing16(item.y-dat.bottom),top:shapeSnapManufacturing16(dat.top-item.y),
    hDatum:shapeRefDatum(g,dat,'h',hRef),vDatum:shapeRefDatum(g,dat,'v',vRef),hExt:shapeRefExt(dat,hRef)};
}
/* Конец продолженной вертикальной кромки для выносной на чертеже (shapeRefSideEdge) — или null. */
function shapeRefExt(dat,hRef){return (shapeRefMeasure('h',hRef)==='right'?dat.rightExt:dat.leftExt)||null;}
function shapeSetManufacturingHoleReference(id,axis,ref){
  var item=shapeManufacturingItems().find(function(x){return x.id===id;});if(!item||item.type!=='hole')return;
  if(ref==='center'&&(axis==='h'||axis==='v')){
    var g=shapeManufacturingGeometry(),sh=shapeHoleGroupShift(item),q=Object.assign({},item);if(!g)return;
    if(axis==='h')q.x=shapeSnapManufacturing16(shapeRefMid(g,'h')-sh[0]);
    else q.y=shapeSnapManufacturing16(shapeRefMid(g,'v')-sh[1]);
    var problem=shapeHolePairProblem(q,g);
    if(!fabPointInPoly([q.x,q.y],g.P)||problem){
      alert(problem||'The glass center is outside the finished glass contour.');
      render();
      return;
    }
    item.x=q.x;item.y=q.y;
  }
  if(axis==='h'&&(ref==='left'||ref==='right'||ref==='center'))item.hRef=ref;
  if(axis==='v'&&(ref==='bottom'||ref==='top'||ref==='center'))item.vRef=ref;
  render();
}
function shapeSetManufacturingHoleDistance(id,axis,v){
  var item=shapeManufacturingItems().find(function(x){return x.id===id;});if(!item||item.type!=='hole')return;
  var parsed=fabParseDimStrict(v),g=shapeManufacturingGeometry();
  if(!parsed.ok||!g){alert('Enter a valid hole position in inches.');render();return;}
  /* Center и введённое число: отверстие уже не посередине — привязка становится Left / Bottom с этим числом. */
  var ref=shapeRefMeasure(axis,shapeRefNorm(axis,axis==='h'?item.hRef:item.vRef)),d=shapeSnapManufacturing16(parsed.v);
  if(!isFinite(d)||d<0){alert('Hole position must be zero or greater.');render();return;}
  var x=item.x,y=item.y,dat=shapeRefDatums(g,item.x,item.y);
  var other=axis==='h'?'v':'h',oref=shapeRefNorm(other,other==='h'?item.hRef:item.vRef),hold=shapeRefDist(g,dat,other,oref,other==='h'?item.x:item.y);
  if(axis==='h')x=shapeRefCoord(g,dat,'h',ref,d);
  else if(axis==='v')y=shapeRefCoord(g,dat,'v',ref,d);
  else return;
  if(other==='v')y=shapeRefHold(g,x,y,'v',oref,hold);else x=shapeRefHold(g,x,y,'h',oref,hold);
  x=shapeSnapManufacturing16(x);y=shapeSnapManufacturing16(y);
  var moved=Object.assign({},item,{x:x,y:y}),problem=shapeHolePairProblem(moved,g);
  if(!fabPointInPoly([x,y],g.P)||problem){
    alert(problem||'The hole center must stay inside the finished glass contour.');
    render();
    return;
  }
  item.x=x;item.y=y;
  if(axis==='h')item.hRef=ref;else item.vRef=ref;
  render();
}
/* Пустая строка — пара или тройка стоит как надо. */
function shapeHolePairProblem(item,g){
  var count=shapeHoleCount(item);if(count===1)return '';
  var d=fabParseDimStrict(item.diameter),centers=shapeHoleCenters(item);
  function spacingProblem(value,name){
    if(!isFinite(value)||!(value>0))return name+' distance must be greater than zero.';
    if(d.ok&&value<d.v-1e-9)return name+' distance cannot be smaller than the hole diameter.';
    return '';
  }
  var problem=count===2
    ?spacingProblem(shapeHoleSpacing(item),'Center-to-center')
    :spacingProblem(shapeHoleTripleVSpacing(item),'Vertical center-to-center')
      ||spacingProblem(shapeHoleTripleHSpacing(item),'Horizontal center-to-center');
  if(problem)return problem;
  if(!g||!centers.every(function(c){return fabPointInPoly(c,g.P);}))return 'All hole centers must stay inside the finished glass contour.';
  return '';
}
function shapePruneHoleInternalDimState(id,keep){
  var all=sDraft&&sDraft.dims,entry=all&&all[id];if(!entry)return;
  ['c','cv','ch'].forEach(function(axis){if(keep.indexOf(axis)<0)delete entry[axis];});
  if(!Object.keys(entry).length)delete all[id];
}
/* Первое годное расстояние из списка: у пары и тройки они переходят друг в друга. */
function shapeHoleFirstSpacing(list){
  return list.find(function(v){return isFinite(v);});
}
function shapeSetHoleCount(id,count){
  var item=shapeManufacturingItemById(id);if(!item||item.type!=='hole')return;
  count=+count;
  var g=shapeManufacturingGeometry(),next,problem;
  function drop(keys){keys.forEach(function(k){delete item[k];});}
  if(count===2){
    next=Object.assign({},item,{count:2,axis:shapeHoleAxis(item),
      spacing:shapeHoleFirstSpacing([shapeHoleSpacing(item),shapeHoleTripleVSpacing(item),SHAPE_HOLE_DROP_SPACING])});
    problem=shapeHolePairProblem(next,g);
    /* Рядом не помещается — пробуем друг над другом. */
    if(problem&&next.axis==='horizontal'){next.axis='vertical';problem=shapeHolePairProblem(next,g);}
    if(problem){alert(problem);render();return;}
    item.count=2;item.spacing=next.spacing;item.axis=next.axis;
    drop(['verticalSpacing','horizontalSpacing','horizontalDirection']);
    shapePruneHoleInternalDimState(id,['c']);
  }else if(count===3){
    next=Object.assign({},item,{count:3,
      verticalSpacing:shapeHoleFirstSpacing([shapeHoleTripleVSpacing(item),shapeHoleSpacing(item),SHAPE_HOLE_DROP_VSPACING]),
      horizontalSpacing:shapeHoleFirstSpacing([shapeHoleTripleHSpacing(item),SHAPE_HOLE_DROP_HSPACING]),
      horizontalDirection:shapeHoleTripleDirection(item)});
    problem=shapeHolePairProblem(next,g);
    if(problem&&next.horizontalDirection==='right'){next.horizontalDirection='left';problem=shapeHolePairProblem(next,g);}
    if(problem){alert(problem);render();return;}
    item.count=3;item.verticalSpacing=next.verticalSpacing;
    item.horizontalSpacing=next.horizontalSpacing;item.horizontalDirection=next.horizontalDirection;
    drop(['spacing','axis']);
    shapePruneHoleInternalDimState(id,['cv','ch']);
  }else{
    drop(['count','spacing','axis','verticalSpacing','horizontalSpacing','horizontalDirection']);
    shapePruneHoleInternalDimState(id,[]);
  }
  render();
}
function shapeSetHoleSpacing(id,value){
  var item=shapeManufacturingItemById(id),p=fabParseDimStrict(value);
  if(!item||item.type!=='hole'||shapeHoleCount(item)!==2)return;
  var spacing=p.ok?shapeSnapManufacturing16(p.v):NaN;
  var problem=shapeHolePairProblem(Object.assign({},item,{spacing:spacing}),shapeManufacturingGeometry());
  if(problem){alert(problem);render();return;}
  item.spacing=spacing;
  render();
}
function shapeSetHoleAxis(id,value){
  var item=shapeManufacturingItemById(id);if(!item||item.type!=='hole'||shapeHoleCount(item)!==2)return;
  var axis=value==='vertical'?'vertical':'horizontal';
  var problem=shapeHolePairProblem(Object.assign({},item,{axis:axis}),shapeManufacturingGeometry());
  if(problem){alert(problem);render();return;}
  item.axis=axis;
  render();
}
function shapeSetHoleTripleSpacing(id,axis,value){
  var item=shapeManufacturingItemById(id),p=fabParseDimStrict(value);
  if(!item||item.type!=='hole'||shapeHoleCount(item)!==3)return;
  var key=axis==='h'?'horizontalSpacing':'verticalSpacing',spacing=p.ok?shapeSnapManufacturing16(p.v):NaN;
  var problem=shapeHolePairProblem(Object.assign({},item,{[key]:spacing}),shapeManufacturingGeometry());
  if(problem){alert(problem);render();return;}
  item[key]=spacing;
  render();
}
function shapeSetHoleTripleDirection(id,value){
  var item=shapeManufacturingItemById(id);if(!item||item.type!=='hole'||shapeHoleCount(item)!==3)return;
  var direction=value==='left'?'left':'right';
  var problem=shapeHolePairProblem(Object.assign({},item,{horizontalDirection:direction}),shapeManufacturingGeometry());
  if(problem){alert(problem);render();return;}
  item.horizontalDirection=direction;
  render();
}
