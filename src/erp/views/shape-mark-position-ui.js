/* =====================================================================
   erp/views/shape-mark-position-ui · место метки Fabrication: от какой кромки меряют и как метка держится за край
   Имена и короткие коды меток, числа с шагом 1/16″, отсчёт Left / Center / Right и Bottom / Center / Top, положение
   отверстий, пар и троек. От косой кромки размер — под прямым углом к ней, по выбору ↔ или ↕ (dims.<id>.<ось>.by). Размер
   стекла поменяли — метка остаётся на том же расстоянии от своей кромки: расстояния снимаются до правки
   (shapeCaptureMarkAnchors) и возвращаются после неё (shapeApplyMarkAnchors). Метка на рез не влияет.
   Вынесено из view/sales/shape-ui 15.12.2026 без смены поведения.
   IN : фигура в редакторе (sDraft.manufacturingItems, features, dims; shapeDraftResult — view/sales/shape-ui); справочник
        фурнитуры (erp/masterdata/hardware); кромки для фурнитуры (shapeMiEdgeDefs, shapeMiShownDistance…)
   OUT: shapeManufacturingItems, shapeManufacturingGeometry, shapeFrac16, shapeDrawingDim16, shapeMarkDrawingLabel — метки и
        их подписи; shapeRef…, shapePinRef — отсчёт (Left / Right — от вертикальной кромки, продолженной: shapeRefSideEdge;
        как мерить от косой: shapeRefBy, shapeRefDim; место и оба числа: shapeRefPosition; точка по двум числам при вводе и
        при правке стекла: shapeRefPlace, shapeRefInput, shapeRefGrid); shapeGeometryEdit — одна дверь для правки размеров фигуры;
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
  return shapeHoleIsTriple(item)?'Hole Triple':count>2?'Hole Row':count===2?'Hole Double':'Hole Single';
}
function shapeManufacturingShort(type,item){
  var count=shapeHoleCount(item);
  if(type!=='hole')return hardwareKindShort(type);
  return shapeHoleIsTriple(item)?'HOL3':count>2?'HROW':count===2?'HOL2':'HOLE';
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
   габаритного прямоугольника, который у скошенной детали стоит на дальнем углу.
   seg — сами отрезки кромок: от косой меряют «от кромки» (shapeRefDim). */
function shapeRefDatums(g,x,y){
  var b=(g&&g.b)||{minX:0,maxX:0,minY:0,maxY:0},P=(g&&g.P)||[],p=[x,y];
  var left=shapeRefSideEdge(P,p,'left'),right=shapeRefSideEdge(P,p,'right');
  var bottom=shapeRaySeg(P,p,'v','bottom'),top=shapeRaySeg(P,p,'v','top');
  return {left:left.x==null?b.minX:left.x,right:right.x==null?b.maxX:right.x,bottom:bottom?bottom.c:b.minY,top:top?top.c:b.maxY,
    leftExt:left.ext,rightExt:right.ext,seg:{left:left.seg,right:right.seg,bottom:bottom&&bottom.seg,top:top&&top.seg}};
}
/* Отрезок контура, в который упирается луч из p по оси ('h' — горизонтальный, 'v' — вертикальный): то же место, что
   fabAxisEdgeCoord, и ещё сам отрезок. */
function shapeRaySeg(P,p,axis,side){
  if(!P||P.length<3||!p)return null;
  var horiz=axis==='h',li=horiz?1:0,ci=horiz?0:1,lv=p[li],at=p[ci],before=side==='left'||side==='bottom',eps=1e-9,best=null;
  for(var i=0,n=P.length;i<n;i++){
    var a=P[i],b=P[(i+1)%n],av=a[li],bv=b[li];if((av>lv)===(bv>lv))continue;
    var t=(lv-av)/((bv-av)||1e-30),c=a[ci]+t*(b[ci]-a[ci]);if(!isFinite(c))continue;
    if(before?c>at+eps:c<at-eps)continue;
    if(!best||(before?c>best.c:c<best.c))best={c:c,seg:[a,b]};
  }
  return best;
}
/* Left / Right от кромки, а не от того, во что упёрся луч (владелец 15.12.2026, заметки 88668 и 88669: «Right 23 7/16
   отсчитано от соседнего отверстия», «Left 41 3/8 ломается»). Отверстие ниже правой или выше левой вертикальной кромки
   параллелограмма: луч на его уровне упирается в скос, и размер шёл от скоса. Теперь: луч упёрся в вертикальную кромку —
   как было; в косую, а с этой стороны у стекла есть вертикальная кромка — от неё, продолженной (ближайшей по высоте),
   ext — её конец, от которого на чертеже тянется выносная. Вертикальной с этой стороны нет — от косой кромки, в которую
   упёрся луч (seg). Сторона короче 1/4″ кромкой не считается. */
function shapeRefSideEdge(P,p,side){
  var ray=shapeRaySeg(P,p,'h',side),hit=ray?ray.c:null,left=side==='left',best=null,eps=1e-6;
  for(var i=0,n=(P||[]).length;i<n;i++){
    var a=P[i],c=P[(i+1)%n];if(Math.abs(a[0]-c[0])>eps||Math.abs(a[1]-c[1])<.25)continue;
    var lo=Math.min(a[1],c[1]),hi=Math.max(a[1],c[1]),sx=(a[0]+c[0])/2;
    if(left?sx>p[0]+eps:sx<p[0]-eps)continue;
    if(hit!=null&&Math.abs(sx-hit)<eps&&p[1]>=lo-eps&&p[1]<=hi+eps)return {x:hit,ext:null,seg:[a,c]};
    var gap=p[1]<lo?lo-p[1]:p[1]>hi?p[1]-hi:0;
    if(!best||gap<best.gap-eps||(Math.abs(gap-best.gap)<=eps&&(left?sx<best.x:sx>best.x)))best={x:sx,gap:gap,end:[sx,p[1]<lo?lo:p[1]>hi?hi:p[1]],seg:[a,c]};
  }
  if(!best)return {x:hit,ext:null,seg:ray&&ray.seg};
  return {x:best.x,ext:best.gap>eps?best.end:null,seg:best.seg};
}
/* Как мерить размер метки от её кромки (владелец 16.12.2026: «пусть будут все 3 опции — вертикаль, горизонтально, по
   кромке», «пусть базово будет от кромки»): '' — от кромки, под прямым углом к ней; 'h' — ↔ по горизонтали; 'v' — ↕ по
   вертикали. Хранится как у фурнитуры на скосе: dims.<id>.<ось>.by. Выбор есть только у косой кромки. */
function shapeRefBy(id,axis){
  var by=shapeDimRec(sDraft,id,axis).by;
  return by==='h'||by==='v'?by:'';
}
/* Косая кромка — прямой отрезок от 1″ под углом к осям больше полуградуса. Короткие хорды радиуса и почти прямые кромки
   из DXF меряются по оси, как всегда. */
function shapeRefSlanted(s){
  if(!s)return false;
  var dx=Math.abs(s[1][0]-s[0][0]),dy=Math.abs(s[1][1]-s[0][1]),len=Math.hypot(dx,dy);
  return len>=1&&Math.min(dx,dy)>len*.0087;
}
/* Размер метки до её кромки. Кромка — отрезок, от которого меряют по оси (shapeRefDatums: Left / Right по A1, Bottom / Top —
   что под / над точкой). От прямой кромки — по оси, как всегда. От косой (slant) — по by: под прямым углом (mode 'n'),
   ↔ ('h') или ↕ ('v'). d — число, плюс — внутрь стекла; foot — основание размера на линии кромки; ext — конец кромки,
   если основание на её продолжении (на чертеже — тонкая выносная от него). */
function shapeRefDim(g,dat,axis,ref,by,p){
  /* Отсчёт от кромки или угла, выбранных на чертеже (shape-ref-pick-ui). Нет такой у фигуры — от Left / Bottom. */
  if(shapeRefIsPick(ref)){var pk=shapeRefPickDim(g,axis,ref,by,p);if(pk)return pk;ref=shapeRefMeasure(axis,'center');}
  ref=shapeRefMeasure(axis,ref);
  var into=ref==='left'||ref==='bottom'?1:-1,k=axis==='h'?0:1,s=dat.seg&&dat.seg[ref];
  if(shapeRefSlanted(s)){
    var a=s[0],b=s[1],dx=b[0]-a[0],dy=b[1]-a[1],mode=by==='h'||by==='v'?by:'n';
    var t=mode==='n'?((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy):mode==='h'?(p[1]-a[1])/dy:(p[0]-a[0])/dx;
    var foot=[a[0]+t*dx,a[1]+t*dy],nk=k?dx:-dy,side=((p[0]-a[0])*-dy+(p[1]-a[1])*dx)*nk*into<0?-1:1;
    return {d:side*Math.hypot(p[0]-foot[0],p[1]-foot[1]),foot:foot,ext:t<0?a.slice():t>1?b.slice():null,mode:mode,slant:true};
  }
  var c=dat[ref];
  return {d:into*(p[k]-c),foot:k?[p[0],c]:[c,p[1]],ext:k?null:dat[ref+'Ext']||null,mode:axis,slant:false};
}
/* Место метки и оба её числа — одна дверь для отверстия, выреза, штампа и Sandblast. hDim / vDim — shapeRefDim, hBy / vBy —
   выбор у косой кромки (null — кромка прямая), hDatum / vDatum — от какой линии идёт размер по оси. */
function shapeRefPosition(g,id,x,y,hRef,vRef){
  var dat=shapeRefDatums(g,x,y),p=[x,y],hBy=shapeRefBy(id,'h'),vBy=shapeRefBy(id,'v');
  var hd=shapeRefDim(g,dat,'h',hRef,hBy,p),vd=shapeRefDim(g,dat,'v',vRef,vBy,p);
  return {hRef:hRef,vRef:vRef,hDistance:shapeSnapManufacturing16(hd.d),vDistance:shapeSnapManufacturing16(vd.d),
    hDatum:hd.foot[0],vDatum:vd.foot[1],hExt:hd.ext,hDim:hd,vDim:vd,hBy:hd.slant?hBy:null,vBy:vd.slant?vBy:null,
    hSide:hd.side||shapeRefMeasure('h',hRef),vSide:vd.side||shapeRefMeasure('v',vRef)};
}
/* Точка метки по двум её числам — так, как их видит человек (shapeRefDim). A — {ref, by, d}; у Center — fix, координата,
   которую держим (по умолчанию — середина габарита). Одна дверь для ввода числа (второе остаётся тем, что видели: над скосом
   сдвиг по Left двигал Bottom — 88669, 16.12.2026) и для «метка держится за свой край», когда стекло поменяли. Внутри
   одной пары кромок числа линейны — сходится за шаг-два. null — не сошлось. */
function shapeRefPlace(g,p0,H,V){
  var p=[p0[0],p0[1]];
  var res=function(q){
    var dat=shapeRefDatums(g,q[0],q[1]);
    return [H.ref==='center'?q[0]-(H.fix!=null?H.fix:shapeRefMid(g,'h')):shapeRefDim(g,dat,'h',H.ref,H.by,q).d-H.d,
      V.ref==='center'?q[1]-(V.fix!=null?V.fix:shapeRefMid(g,'v')):shapeRefDim(g,dat,'v',V.ref,V.by,q).d-V.d];
  };
  for(var it=0;it<12;it++){
    var r=res(p);if(Math.abs(r[0])<1e-7&&Math.abs(r[1])<1e-7)return p;
    var e=1e-4,rx=res([p[0]+e,p[1]]),ry=res([p[0],p[1]+e]);
    var a=(rx[0]-r[0])/e,b=(ry[0]-r[0])/e,c=(rx[1]-r[1])/e,d=(ry[1]-r[1])/e,det=a*d-b*c;
    if(!(Math.abs(det)>1e-9))return null;
    p=[p[0]-(r[0]*d-b*r[1])/det,p[1]-(a*r[1]-c*r[0])/det];
    if(!isFinite(p[0])||!isFinite(p[1]))return null;
  }
  return null;
}
/* Точка на сетку 1/16″ так, чтобы оба числа остались теми же. От косой кромки ближайший узел сетки сдвигает число «от
   кромки» до 1/32·√2 — 7 1/4 показывалось бы 7 5/16: тогда берётся ближайший узел вокруг, где оба числа те же. off — от
   измеряемой точки до хранимой (у выреза хранится угол, у пары с Center — первое отверстие). */
function shapeRefGrid(g,p,H,V,off){
  off=off||[0,0];
  var s=[shapeSnapManufacturing16(p[0]-off[0]),shapeSnapManufacturing16(p[1]-off[1])],list=[];
  for(var i=-2;i<=2;i++)for(var j=-2;j<=2;j++){
    if(i&&H.ref==='center'||j&&V.ref==='center')continue;
    var q=[s[0]+i/16,s[1]+j/16];list.push({q:q,dist:Math.hypot(q[0]+off[0]-p[0],q[1]+off[1]-p[1])});
  }
  list.sort(function(u,w){return u.dist-w.dist;});
  var same=function(A,axis,dat,c){
    return A.ref==='center'||shapeSnapManufacturing16(shapeRefDim(g,dat,axis,A.ref,A.by,c).d)===shapeSnapManufacturing16(A.d);
  };
  for(var n=0;n<list.length;n++){
    var c=[list[n].q[0]+off[0],list[n].q[1]+off[1]],dat=shapeRefDatums(g,c[0],c[1]);
    if(same(H,'h',dat,c)&&same(V,'v',dat,c))return list[n].q;
  }
  return s;
}
/* Ввели число одной оси (axis, d): хранимая точка, у которой это число — введённое, а второе — то, что было. pos — место до
   ввода (shapeRefPosition), c — измеряемая точка, off — как у shapeRefGrid. Center на этой оси становится Left / Bottom
   с этим числом. Внутри ли стекла — проверяет тот, кто зовёт. null — места с такими числами нет. */
function shapeRefInput(g,pos,c,axis,d,off){
  var H={ref:pos.hRef,by:pos.hBy||'',d:pos.hDim.d,fix:c[0]},V={ref:pos.vRef,by:pos.vBy||'',d:pos.vDim.d,fix:c[1]},A=axis==='h'?H:V;
  A.ref=shapeRefMeasure(axis,A.ref);A.d=d;
  var p=shapeRefPlace(g,c,H,V);
  return p?shapeRefGrid(g,p,H,V,off):null;
}
/* Отсчёт от стороны или Center (владелец 11.12.2026: «везде есть лево, право, верх, низ, но нет по центру стекла»; второй заход
   того же дня: «опция центр должна располагать по центру стекла, и размеры идут от края — верха или низа»; «посередине» и «от
   низа»). Center — элемент ровно посередине габарита стекла, живая привязка: стекло поменяли — снова посередине
   (shapeCenterSync). Размер у него обычный — от левой кромки / от низа (shapeRefMeasure), без знака ℄ и минуса. Остальные —
   от кромки на линии точки (shapeRefDatums), как было. Одна дверь для окна, отверстия, штампа, Sandblast и привязок. */
function shapeRefNorm(axis,ref){
  if(ref==='center'||shapeRefIsPick(ref))return ref;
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
/* Выбор отсчёта в карточке и подсказка под числом. */
function shapeRefOptionsHTML(axis,cur){
  var list=axis==='h'
    ?[['left','Left'],['center','Center'],['right','Right']]
    :[['bottom','Bottom'],['center','Center'],['top','Top']];
  var picked=shapeRefIsPick(cur)?`<option value='${cur}' selected>${esc(shapeRefPickLabel(cur))}</option>`:'';
  return picked+list.map(function(o){return `<option value='${o[0]}' ${cur===o[0]?'selected':''}>${o[1]}</option>`;}).join('');
}
function shapeRefHint(axis,ref){
  if(ref==='center')return 'centered · from the '+(axis==='h'?'left':'bottom')+' edge · 1/16″';
  if(shapeRefIsPick(ref))return 'from the '+shapeRefPickLabel(ref).toLowerCase()+' · 1/16″';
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
  /* Числа — без округления, как их меряет shapeRefDim: стекло не поменялось — метка не сдвинется ни на волос (у отверстий из
     DXF место не на сетке 1/16″). */
  function anchorOf(id,pos){return held[id]?Object.assign({},held[id]):shapeMarkAnchor(pos);}
  /* Выбранные кромки и углы — по именам: номера после правки будут другие (shapeMarkPicks). */
  snap.picks=shapeRefPickMark();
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
function shapeMarkAnchor(pos){return pos?{hRef:pos.hRef,vRef:pos.vRef,h:pos.hDim.d,v:pos.vDim.d,hBy:pos.hBy||'',vBy:pos.vBy||''}:null;}
/* Углов стало больше или меньше (вырез в углу Smart): Pick — за своей кромкой, иначе отверстие уезжало за чужим номером (20 × 10 →
   20 × 51, проверка 18.12.2026). Кромки или угла нет — Left / Bottom, место то же. Фигура ещё не набрана — ждём следующей правки. */
function shapeMarkPicks(snap){
  var g=snap&&snap.picks&&shapeManufacturingGeometry(),out={changed:false,lost:0};if(!g)return out;
  out.lost=shapeRefPickFollow(snap.picks);
  shapeManufacturingItems().forEach(function(o){
    var was=snap.picks[o.id],a=snap.holes[o.id];if(!was||!a||a.hRef===o.hRef&&a.vRef===o.vRef)return;
    out.changed=true;
    if(['hRef','vRef'].some(function(k){return was[k]&&!shapeRefIsPick(o[k]);}))snap.holes[o.id]=shapeMarkAnchor(shapeManufacturingHolePosition(o,g));
    else{a.hRef=o.hRef;a.vRef=o.vRef;}
  });
  return out;
}
/* Датумы зависят от точки, а точка — от датумов: у скошенной кромки левый край на новой высоте стоит уже в другом месте.
   Решает shapeRefPlace от старого положения; на прямых сторонах — с первого шага. */
function shapeAnchorSides(a){
  return {H:{ref:shapeRefNorm('h',a.hRef),by:a.hBy||'',d:a.h},V:{ref:shapeRefNorm('v',a.vRef),by:a.vBy||'',d:a.v}};
}
function shapeSolveAnchorPoint(g,a,x0,y0){
  var s=shapeAnchorSides(a),p=shapeRefPlace(g,[x0,y0],s.H,s.V);
  return p&&fabPointInPoly(p,g.P)?p:null;
}
function shapeApplyMarkAnchors(snap){
  if(!snap)return false;
  var g=shapeManufacturingGeometry();if(!g)return false;
  var moved=false,defs=shapeManufacturingEdgeDefs(g);
  /* Сдвинутая метка встаёт на сетку 1/16″ так, чтобы её числа остались теми же (shapeRefGrid). off — от измеряемой точки
     до хранимой. */
  function place(id,anchor,x0,y0,off,commit){
    var p=shapeSolveAnchorPoint(g,anchor,x0,y0);
    if(!p){sMarkAnchorHold[id]=anchor;return;}
    delete sMarkAnchorHold[id];
    var shifted=Math.abs(p[0]-x0)>1e-9||Math.abs(p[1]-y0)>1e-9,s=shapeAnchorSides(anchor);
    if(shifted&&commit(shapeRefGrid(g,p,s.H,s.V,off)))moved=true;
  }
  function applyHole(item,a){
    var sh=shapeHoleGroupShift(item),ox=a.hRef==='center'?sh[0]:0,oy=a.vRef==='center'?sh[1]:0;
    place(item.id,a,item.x+ox,item.y+oy,[ox,oy],function(q){
      var x=q[0],y=q[1];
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
      place(f.id,a,inch(f.x),inch(f.y),[0,0],function(q){
        f.x=shapeFrac16(q[0]);f.y=shapeFrac16(q[1]);
        return true;
      });
      return;
    }
    var c=snap.cutouts[f.id];
    if(!c||f.type!=='cutout')return;
    /* Вырез держится за край центром, а записан нижним левым углом. */
    var cw=inch(f.width)/2,ch=inch(f.height)/2;
    place(f.id,c,inch(f.x)+cw,inch(f.y)+ch,[cw,ch],function(q){
      f.x=frac64(q[0]);
      f.y=frac64(q[1]);
      return true;
    });
  });
  return moved;
}
function shapeGeometryEdit(fn){
  if(!sDraft)return fn();
  var snap=shapeCaptureMarkAnchors()||sMarkAnchorLast;
  var out=fn(),picks=shapeMarkPicks(snap);
  if(shapeApplyMarkAnchors(snap)&&!picks.changed)refreshShapeEditor();
  if(picks.changed)render();
  shapeRefPickSay(picks.lost);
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
  return shapeRefPosition(g,item.id,item.x,item.y,shapeRefPickLive(g,'h',shapeRefNorm('h',item.hRef)),shapeRefPickLive(g,'v',shapeRefNorm('v',item.vRef)));
}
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
  if(axis==='h'&&(ref==='left'||ref==='right'||ref==='center'||shapeRefIsPick(ref)))item.hRef=ref;
  if(axis==='v'&&(ref==='bottom'||ref==='top'||ref==='center'||shapeRefIsPick(ref)))item.vRef=ref;
  render();
}
function shapeSetManufacturingHoleDistance(id,axis,v){
  var item=shapeManufacturingItems().find(function(x){return x.id===id;});if(!item||item.type!=='hole')return;
  var parsed=fabParseDimStrict(v),g=shapeManufacturingGeometry();
  if(!parsed.ok||!g){alert('Enter a valid hole position in inches.');render();return;}
  /* Center и введённое число: отверстие уже не посередине — привязка становится Left / Bottom с этим числом. */
  var ref=shapeRefMeasure(axis,shapeRefNorm(axis,axis==='h'?item.hRef:item.vRef)),d=shapeSnapManufacturing16(parsed.v);
  if(!isFinite(d)||d<0){alert('Hole position must be zero or greater.');render();return;}
  if(axis!=='h'&&axis!=='v')return;
  var q=shapeRefInput(g,shapeManufacturingHolePosition(item,g),[item.x,item.y],axis,d),x=q?q[0]:NaN,y=q?q[1]:NaN;
  var problem=q&&shapeHolePairProblem(Object.assign({},item,{x:x,y:y}),g);
  if(!q||!fabPointInPoly([x,y],g.P)||problem){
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
  var problem=shapeHoleIsRow(item)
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
  count=count==='row'?'row':+count;
  var g=shapeManufacturingGeometry(),next,problem;
  function drop(keys){keys.forEach(function(k){delete item[k];});}
  if(count==='row'){
    /* Ряд (A5): число отверстий и шаг; не помещается рядом — пробуем столбиком. */
    var n=Math.max(3,shapeHoleCount(item));
    next=Object.assign({},item,{count:n,row:true,axis:shapeHoleAxis(item),
      spacing:shapeHoleFirstSpacing([shapeHoleSpacing(item),shapeHoleTripleHSpacing(item),SHAPE_HOLE_DROP_SPACING])});
    problem=shapeHolePairProblem(next,g);
    if(problem&&next.axis==='horizontal'){next.axis='vertical';problem=shapeHolePairProblem(next,g);}
    if(problem){alert(problem);render();return;}
    item.count=n;item.row=true;item.spacing=next.spacing;item.axis=next.axis;
    drop(['verticalSpacing','horizontalSpacing','horizontalDirection']);
    shapePruneHoleInternalDimState(id,['c']);
  }else if(count===2){
    next=Object.assign({},item,{count:2,axis:shapeHoleAxis(item),
      spacing:shapeHoleFirstSpacing([shapeHoleSpacing(item),shapeHoleTripleVSpacing(item),SHAPE_HOLE_DROP_SPACING])});
    problem=shapeHolePairProblem(next,g);
    /* Рядом не помещается — пробуем друг над другом. */
    if(problem&&next.axis==='horizontal'){next.axis='vertical';problem=shapeHolePairProblem(next,g);}
    if(problem){alert(problem);render();return;}
    item.count=2;item.spacing=next.spacing;item.axis=next.axis;
    drop(['verticalSpacing','horizontalSpacing','horizontalDirection','row']);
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
    drop(['spacing','axis','row']);
    shapePruneHoleInternalDimState(id,['cv','ch']);
  }else{
    drop(['count','row','spacing','axis','verticalSpacing','horizontalSpacing','horizontalDirection']);
    shapePruneHoleInternalDimState(id,[]);
  }
  render();
}
function shapeSetHoleSpacing(id,value){
  var item=shapeManufacturingItemById(id),p=fabParseDimStrict(value);
  if(!item||item.type!=='hole'||!shapeHoleIsRow(item))return;
  var spacing=p.ok?shapeSnapManufacturing16(p.v):NaN;
  var problem=shapeHolePairProblem(Object.assign({},item,{spacing:spacing}),shapeManufacturingGeometry());
  if(problem){alert(problem);render();return;}
  item.spacing=spacing;
  render();
}
/* Сколько отверстий в ряду (A5): от 2 до SHAPE_HOLE_ROW_MAX; все центры — на стекле. */
function shapeSetHoleRowCount(id,value){
  var item=shapeManufacturingItemById(id),n=Math.round(+value);
  if(!item||item.type!=='hole'||!shapeHoleIsRow(item))return;
  if(!isFinite(n)||n<2||n>SHAPE_HOLE_ROW_MAX){alert('A hole row has 2 to '+SHAPE_HOLE_ROW_MAX+' holes.');render();return;}
  var problem=shapeHolePairProblem(Object.assign({},item,{count:n,row:true}),shapeManufacturingGeometry());
  if(problem){alert(problem);render();return;}
  item.count=n;item.row=true;
  render();
}
function shapeSetHoleAxis(id,value){
  var item=shapeManufacturingItemById(id);if(!item||item.type!=='hole'||!shapeHoleIsRow(item))return;
  var axis=value==='vertical'?'vertical':'horizontal';
  var problem=shapeHolePairProblem(Object.assign({},item,{axis:axis}),shapeManufacturingGeometry());
  if(problem){alert(problem);render();return;}
  item.axis=axis;
  render();
}
function shapeSetHoleTripleSpacing(id,axis,value){
  var item=shapeManufacturingItemById(id),p=fabParseDimStrict(value);
  if(!item||item.type!=='hole'||!shapeHoleIsTriple(item))return;
  var key=axis==='h'?'horizontalSpacing':'verticalSpacing',spacing=p.ok?shapeSnapManufacturing16(p.v):NaN;
  var problem=shapeHolePairProblem(Object.assign({},item,{[key]:spacing}),shapeManufacturingGeometry());
  if(problem){alert(problem);render();return;}
  item[key]=spacing;
  render();
}
function shapeSetHoleTripleDirection(id,value){
  var item=shapeManufacturingItemById(id);if(!item||item.type!=='hole'||!shapeHoleIsTriple(item))return;
  var direction=value==='left'?'left':'right';
  var problem=shapeHolePairProblem(Object.assign({},item,{horizontalDirection:direction}),shapeManufacturingGeometry());
  if(problem){alert(problem);render();return;}
  item.horizontalDirection=direction;
  render();
}
