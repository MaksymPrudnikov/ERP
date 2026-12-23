/* =====================================================================
   shape/drawing · schema-v2
   Production Drawing и Cutting Shape из одного Component/Shape revision.
   IN : фигура (shape/schema, shape/features), размеры (shape/metric),
        скос (shape/slope), контур реза (shape/cutting), пометки (shape/annotate)
   OUT: SVG чертежа — shapeProductionSvg, shapeProductionDrawingFrame,
        shapeLiteSheetSvg, shapeStampDrawingSpec, shapeSandblastDrawingSpec
   ===================================================================== */

function shapeXml(v){return String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function shapeSvgPath(P,X,Y){return (P||[]).map(function(p,i){return (i?'L ':'M ')+X(p[0])+' '+Y(p[1]);}).join(' ')+' Z';}
function shapeSvgPathAt(P,at){return (P||[]).map(function(p,i){var q=at(p);return (i?'L ':'M ')+q[0]+' '+q[1];}).join(' ')+' Z';}
/* На самом листе единицы уже объявлены один раз в примечании. Повторять знак
   дюйма у каждого числа — визуальный шум, особенно вокруг фурнитуры. */
function shapeDrawingDim(v){return dimPrint(v,String(dimIn16(v)).replace(/[″”"]/g,'').trim());}
/* Поля кадра задаёт вызывающий: производственному чертежу нужен запас под
   цепочки размеров и вид сверху, раскройному — нет. */
function shapeDrawingFrame(points,opts){
  opts=opts||{};
  var b=fabEdgeBounds(points),W=Math.max(.001,b.maxX-b.minX),H=Math.max(.001,b.maxY-b.minY),
      vw=opts.vw||960,vh=opts.vh||700,pL=opts.pL||150,pR=opts.pR||180,pT=opts.pT||95,pB=opts.pB||125,
      sc=Math.min((vw-pL-pR)/W,(vh-pT-pB)/H),dw=W*sc,dh=H*sc,x0=pL+(vw-pL-pR-dw)/2,y0=pT+(vh-pT-pB-dh)/2;
  return {vw:vw,vh:vh,b:b,W:W,H:H,sc:sc,x0:x0,y0:y0,X:function(x){return x0+(x-b.minX)*sc;},Y:function(y){return y0+dh-(y-b.minY)*sc;},dw:dw,dh:dh,margin:opts.margin||42};
}
/* Габаритный размер оформлен так же, как размеры на детали: стрелка и стоп-рыска
   на каждом конце, между ними ничего. */
/* Белая подложка под подписью стороны — как у подписи уклона (владелец,
   28.09.2026): пунктир габарита и контур уходят под число, подпись на месте.
   Класс shape-ann-bg печать не обводит. */
function shapeLabelBg(x,y,txt,size,transform){
  var w=dimPrintWide(txt).length*size*.6+6,h=size*1.15;
  return '<rect class="shape-ann-bg" x="'+(x-w/2).toFixed(1)+'" y="'+(y-size*.85).toFixed(1)+'" width="'+w.toFixed(1)+'" height="'+h.toFixed(1)+'" fill="#fff" stroke="none"'+(transform?' transform="'+transform+'"':'')+'/>';
}
function shapeDimH(x1,x2,y,label,color,opts,key){color=color||'#344054';var mid=(x1+x2)/2,text='<text x="'+mid+'" y="'+(y-8)+'" text-anchor="middle" font-size="'+SHAPE_DIM_FONT+'" font-weight="700" fill="'+color+'">'+shapeXml(label)+'</text>';var hid=shapeAnnDimHidden(opts,key);if(hid)return shapeAnnItem(opts,hid,text,mid,y-14);return shapeAnnLineItem(opts,key,'<line x1="'+x1+'" y1="'+y+'" x2="'+x2+'" y2="'+y+'" stroke="'+color+'"/><path d="M '+x1+' '+y+' l 7 -4 v 8 z M '+x2+' '+y+' l -7 -4 v 8 z" fill="'+color+'"/><line x1="'+x1+'" y1="'+(y-5)+'" x2="'+x1+'" y2="'+(y+5)+'" stroke="'+color+'"/><line x1="'+x2+'" y1="'+(y-5)+'" x2="'+x2+'" y2="'+(y+5)+'" stroke="'+color+'"/>'+shapeAnnItem(opts,key,text,mid,y-14,{from:[mid,y],axis:'dim'}),x1,x2,y,'h');}
function shapeDimV(x,y1,y2,label,color,opts,key){color=color||'#344054';var cy=(y1+y2)/2,text='<text x="'+(x-10)+'" y="'+cy+'" text-anchor="middle" font-size="'+SHAPE_DIM_FONT+'" font-weight="700" fill="'+color+'" transform="rotate(-90 '+(x-10)+' '+cy+')'+shapeUpright(label,-90,x-10,cy-SHAPE_DIM_FONT*.35)+'">'+shapeXml(label)+'</text>';var hid=shapeAnnDimHidden(opts,key);if(hid)return shapeAnnItem(opts,hid,text,x-16,cy);return shapeAnnLineItem(opts,key,'<line x1="'+x+'" y1="'+y1+'" x2="'+x+'" y2="'+y2+'" stroke="'+color+'"/><path d="M '+x+' '+y1+' l -4 7 h 8 z M '+x+' '+y2+' l -4 -7 h 8 z" fill="'+color+'"/><line x1="'+(x-5)+'" y1="'+y1+'" x2="'+(x+5)+'" y2="'+y1+'" stroke="'+color+'"/><line x1="'+(x-5)+'" y1="'+y2+'" x2="'+(x+5)+'" y2="'+y2+'" stroke="'+color+'"/>'+shapeAnnItem(opts,key,text,x-16,cy,{from:[x,cy],axis:'dim'}),y1,y2,x,'v');}
/* Parallelogram OOS is a production measurement, not only an editor input.
   Show it at both displaced ends, inset into the drawing frame so the marks do
   not hang outside the shape preview: Right = top-left + bottom-right, Left
   is mirrored; Up/Down use the same convention rotated through 90 degrees.
   The value remains engineering-true even when another drawing layer
   exaggerates a very small slope. */
function shapeParallelogramOosSvg(result,F,L,opts,metricMode){
  var d=result&&result.definition;
  if(!d||d.type!=='parallelogram'||!L||(F.outs||[]).length)return '';
  var q=shapeParallelogramValues(d.w,d.h,d.params||{});
  if(!q.ok||!(q.outOfSquare>1/64))return '';
  /* Rounded corners make the sampled contour longer than four points.  The
     OOS datum still belongs to the four construction vertices, which survive
     in geometry.vertices and are projected through the same display map. */
  var byId={},vertices=(result.geometry&&result.geometry.vertices)||[];
  vertices.forEach(function(v){byId[v.id]=L.DP([v.x,v.y]);});
  var P=[byId.BL,byId.TL,byId.TR,byId.BR];
  if(P.some(function(p){return !p;})){
    if(!L.points||L.points.length!==4)return '';
    P=L.points;
  }
  var box=L.box,sideways=q.direction==='left'||q.direction==='right';
  var label=metricMode?shapeMetricFormat(q.outOfSquare*SHAPE_MM_PER_INCH):shapeAnnDim(q.outOfSquare);
  /* В мм — та же раскладка, свои ключи (mm:…), чтобы мм и дюймы не двигали
     друг друга. */
  var units=metricMode?'mm':'in',ref='#98a2b3',out='',kp=metricMode?shapeMetricKeyPrefix(opts):'';
  function refV(x){return '<line class="shape-para-oos-reference" x1="'+x+'" y1="'+box.top+'" x2="'+x+'" y2="'+box.bottom+'" stroke="'+ref+'" stroke-width=".9" stroke-dasharray="7 5"/>';}
  function refH(y){return '<line class="shape-para-oos-reference" x1="'+box.left+'" y1="'+y+'" x2="'+box.right+'" y2="'+y+'" stroke="'+ref+'" stroke-width=".9" stroke-dasharray="7 5"/>';}
  /* Число шире своего зазора встаёт рядом с ним, за углом габарита. */
  var tw=dimPrintWide(label).length*9.4,beside=function(a,b,low){return Math.abs(b-a)>=tw+8?(a+b)/2:low?Math.min(a,b)-6-tw/2:Math.max(a,b)+6+tw/2;};
  function dimH(x1,x2,fromY,y,pos,key,sign){
    /* Keep the OOS datum on the corresponding top/bottom line.  A nudge may
       still move it forward/backward, but the default drawing reads directly
       on the extension line instead of floating in a second row. */
    y+=sign*shapeAnnUiShift(opts,key);y=Math.max(box.top,Math.min(box.bottom,y));var mid=(x1+x2)/2,span=Math.abs(x2-x1),dim='';
    if(span>=.5)dim='<line x1="'+x1+'" y1="'+y+'" x2="'+x2+'" y2="'+y+'" stroke="#101828" stroke-width="1" marker-start="url(#shpArr)" marker-end="url(#shpArr)"/>'+shapeAnnTickH(x1,y)+shapeAnnTickH(x2,y);
    else dim='<line x1="'+x1+'" y1="'+y+'" x2="'+x2+'" y2="'+y+'" stroke="#101828" stroke-width="1"/>'+shapeAnnTickH(mid,y);
    var tx=beside(x1,x2,/left$/.test(pos)),ty=tx!==mid&&/^bottom/.test(pos)?y+19:y-8;
    dim+=shapeAnnItem(opts,key+':label',shapeAnnText(tx,ty,label,{size:SHAPE_DIM_FONT,weight:700}),tx,ty-6,{from:[mid,y],vw:F&&F.vw});
    var body='<g class="shape-para-oos-dimension horizontal" data-oos-role="value" data-oos-position="'+pos+'" data-oos-value="'+shapeXml(q.outOfSquare)+'" data-units="'+units+'"><line x1="'+x1+'" y1="'+fromY+'" x2="'+x1+'" y2="'+y+'" stroke="'+ref+'" stroke-width=".8"/><line x1="'+x2+'" y1="'+fromY+'" x2="'+x2+'" y2="'+y+'" stroke="'+ref+'" stroke-width=".8"/>'+dim+'</g>';
    return shapeAnnUiWrap(opts,key,body,mid,y-28,F);
  }
  function dimV(y1,y2,fromX,x,pos,key,sign){
    x+=sign*shapeAnnUiShift(opts,key);x=Math.max(box.left,Math.min(box.right,x));var mid=(y1+y2)/2,span=Math.abs(y2-y1),dim='';
    if(span>=.5)dim='<line x1="'+x+'" y1="'+y1+'" x2="'+x+'" y2="'+y2+'" stroke="#101828" stroke-width="1" marker-start="url(#shpArr)" marker-end="url(#shpArr)"/>'+shapeAnnTickV(x,y1)+shapeAnnTickV(x,y2);
    else dim='<line x1="'+x+'" y1="'+y1+'" x2="'+x+'" y2="'+y2+'" stroke="#101828" stroke-width="1"/>'+shapeAnnTickV(x,mid);
    var ty=beside(y1,y2,/^top/.test(pos)),tx=ty!==mid&&/right$/.test(pos)?x+20:x-10;
    dim+=shapeAnnItem(opts,key+':label',shapeAnnText(tx,ty,label,{size:SHAPE_DIM_FONT,weight:700,rot:-90}),tx-6,ty,{from:[x,mid],vw:F&&F.vw});
    var body='<g class="shape-para-oos-dimension vertical" data-oos-role="value" data-oos-position="'+pos+'" data-oos-value="'+shapeXml(q.outOfSquare)+'" data-units="'+units+'"><line x1="'+fromX+'" y1="'+y1+'" x2="'+x+'" y2="'+y1+'" stroke="'+ref+'" stroke-width=".8"/><line x1="'+fromX+'" y1="'+y2+'" x2="'+x+'" y2="'+y2+'" stroke="'+ref+'" stroke-width=".8"/>'+dim+'</g>';
    return shapeAnnUiWrap(opts,key,body,x-28,mid,F);
  }
  if(sideways){
    out+=refV(box.left)+refV(box.right);
    if(q.direction==='right')out+=dimH(box.left,P[1][0],P[1][1],P[1][1],'top-left',kp+'inch:para:oos:top-left',1)+dimH(P[3][0],box.right,P[3][1],P[3][1],'bottom-right',kp+'inch:para:oos:bottom-right',-1);
    else out+=dimH(P[2][0],box.right,P[2][1],P[2][1],'top-right',kp+'inch:para:oos:top-right',1)+dimH(box.left,P[0][0],P[0][1],P[0][1],'bottom-left',kp+'inch:para:oos:bottom-left',-1);
  }else{
    out+=refH(box.top)+refH(box.bottom);
    if(q.direction==='up')out+=dimV(box.top,P[1][1],P[1][0],P[1][0],'top-left',kp+'inch:para:oos:top-left',1)+dimV(P[3][1],box.bottom,P[3][0],P[3][0],'bottom-right',kp+'inch:para:oos:bottom-right',-1);
    else out+=dimV(box.top,P[2][1],P[2][0],P[2][0],'top-right',kp+'inch:para:oos:top-right',-1)+dimV(P[0][1],box.bottom,P[0][0],P[0][0],'bottom-left',kp+'inch:para:oos:bottom-left',1);
  }
  return '<g class="shape-para-oos-layer" aria-label="Out of square '+shapeXml(label)+' '+units+'">'+out+'</g>';
}
/* Raked Rectangle has one intentional, useful difference: overall height or
   width minus the short side, according to the rake direction. Читается она
   там же, где у параллелограмма читается Out of
   square, — в углу, который рез забрал. Пунктир показывает продолжение
   длинной стороны; размер идёт от него до короткой вершины и не пересекает
   стекло, не спорит с подписью угла внутри того же угла и не выходит из кадра.
   Кнопки −/+ двигают его внутрь детали, как и остальные размеры. */
function shapeRakedDifferenceSvg(result,F,L,opts,metricMode){
  var d=result&&result.definition;
  /* Малый уход подписан, как у всех фигур (shape/slope-outs). */
  if(!d||d.type!=='raked'||!L||(F.outs||[]).length)return '';
  var q=shapeRakedValues(d.w,d.h,d.params||{}),sideways=q.rakeSide==='left'||q.rakeSide==='right',delta=(sideways?q.width:q.longHeight)-q.shortHeight;
  if(!q.ok||!(delta>1/64))return '';
  var byId={},vertices=(result.geometry&&result.geometry.vertices)||[];
  vertices.forEach(function(v){byId[v.id]=L.DP([v.x,v.y]);});
  var topo=shapeRakedVertices(q),plan={},fallback={};
  (topo.vertices||[]).forEach(function(v){plan[v.id]=[v.x,v.y];fallback[v.id]=L.DP([v.x,v.y]);});
  var ends={top:['TL','TR'],bottom:['BL','BR'],left:['TL','BL'],right:['TR','BR']}[q.rakeSide];
  if(!ends||!plan[ends[0]]||!plan[ends[1]])return '';
  /* Какой конец реза длинный, решает сама геометрия, а не пара флагов: у
     верхнего реза это более высокая вершина, у правого — та, что держит полную
     ширину. Так разница не переворачивается ни на одной из четырёх сторон. */
  var axis=(q.rakeSide==='top'||q.rakeSide==='bottom')?1:0,far=(q.rakeSide==='top'||q.rakeSide==='right')?1:-1,
      longId=(plan[ends[0]][axis]-plan[ends[1]][axis])*far>0?ends[0]:ends[1],shortId=longId===ends[0]?ends[1]:ends[0],
      LP=byId[longId]||fallback[longId],SP=byId[shortId]||fallback[shortId];
  if(!LP||!SP)return '';
  var kp=metricMode?shapeMetricKeyPrefix(opts):'',box=L.box,units=metricMode?'mm':'in',key=kp+'inch:raked:difference',ref='#98a2b3',ink='#101828',lead=26,
      label=metricMode?shapeMetricFormat(delta*SHAPE_MM_PER_INCH):shapeAnnDim(delta),shift=shapeAnnUiShift(opts,key),
      head='<g class="shape-raked-difference '+(axis?'vertical':'horizontal')+'" data-raked-role="difference" data-raked-value="'+shapeXml(delta)+'" data-units="'+units+'">',
      datum=axis
        ?'<line class="shape-raked-datum" x1="'+LP[0]+'" y1="'+LP[1]+'" x2="'+SP[0]+'" y2="'+LP[1]+'" stroke="'+ref+'" stroke-width=".9" stroke-dasharray="7 5"/>'
        :'<line class="shape-raked-datum" x1="'+LP[0]+'" y1="'+LP[1]+'" x2="'+LP[0]+'" y2="'+SP[1]+'" stroke="'+ref+'" stroke-width=".9" stroke-dasharray="7 5"/>',
      body,dim,cx,cy;
  function shapeRakedLabel(text,lx,ly,from){return shapeAnnItem(opts,kp+'raked:diff',text,lx,ly,{from:from,vw:F&&F.vw});}
  if(shapeLayoutHidden(opts,kp+'raked:diff')){var gx=(LP[0]+SP[0])/2,gy=(LP[1]+SP[1])/2;return shapeAnnItem(opts,kp+'raked:diff',shapeAnnText(gx,gy,label,{size:SHAPE_NOTE_FONT,weight:700}),gx,gy);}
  if(axis){
    var inX=SP[0]<=(box.left+box.right)/2?1:-1,x=Math.max(box.left,Math.min(box.right,SP[0]+inX*shift)),
        y1=Math.min(LP[1],SP[1]),y2=Math.max(LP[1],SP[1]),mid=(y1+y2)/2;
    if(y2-y1>=.5)dim='<line x1="'+x+'" y1="'+y1+'" x2="'+x+'" y2="'+y2+'" stroke="'+ink+'" stroke-width="1" marker-start="url(#shpArr)" marker-end="url(#shpArr)"/>'+shapeAnnTickV(x,y1)+shapeAnnTickV(x,y2);
    else dim='<line x1="'+x+'" y1="'+y1+'" x2="'+x+'" y2="'+y2+'" stroke="'+ink+'" stroke-width="1"/>'+shapeAnnTickV(x,mid);
    body=head+datum+'<line x1="'+(x+inX*lead)+'" y1="'+LP[1]+'" x2="'+x+'" y2="'+LP[1]+'" stroke="'+ref+'" stroke-width=".8"/><line x1="'+SP[0]+'" y1="'+SP[1]+'" x2="'+x+'" y2="'+SP[1]+'" stroke="'+ref+'" stroke-width=".8"/>'+dim+shapeRakedLabel(shapeAnnText(x+inX*11,mid,label,{size:SHAPE_NOTE_FONT,weight:700,rot:-90}),x+inX*5,mid,[x,mid])+'</g>';
    cx=x+inX*28;cy=mid;
  }else{
    var inY=SP[1]<=(box.top+box.bottom)/2?1:-1,y=Math.max(box.top,Math.min(box.bottom,SP[1]+inY*shift)),
        x1=Math.min(LP[0],SP[0]),x2=Math.max(LP[0],SP[0]),midX=(x1+x2)/2;
    if(x2-x1>=.5)dim='<line x1="'+x1+'" y1="'+y+'" x2="'+x2+'" y2="'+y+'" stroke="'+ink+'" stroke-width="1" marker-start="url(#shpArr)" marker-end="url(#shpArr)"/>'+shapeAnnTickH(x1,y)+shapeAnnTickH(x2,y);
    else dim='<line x1="'+x1+'" y1="'+y+'" x2="'+x2+'" y2="'+y+'" stroke="'+ink+'" stroke-width="1"/>'+shapeAnnTickH(midX,y);
    body=head+datum+'<line x1="'+LP[0]+'" y1="'+(y+inY*lead)+'" x2="'+LP[0]+'" y2="'+y+'" stroke="'+ref+'" stroke-width=".8"/><line x1="'+SP[0]+'" y1="'+SP[1]+'" x2="'+SP[0]+'" y2="'+y+'" stroke="'+ref+'" stroke-width=".8"/>'+dim+shapeRakedLabel(shapeAnnText(midX,y+(inY>0?15:-9),label,{size:SHAPE_NOTE_FONT,weight:700}),midX,y+(inY>0?9:-15),[midX,y])+'</g>';
    cx=midX;cy=y+inY*28;
  }
  return '<g class="shape-raked-difference-layer" aria-label="'+(sideways?'Width':'Height')+' difference '+shapeXml(label)+' '+units+'">'+shapeAnnUiWrap(opts,key,body,cx,cy,F)+'</g>';
}
/* У треугольника единственная величина, которой нет ни в габаритах, ни в
   подписях рёбер, — смещение вершины от левого нижнего угла. Показываем его
   тем же языком, что OOS у параллелограмма и разницу у Raked: в пустом углу
   габарита, на уровне вершины, с движением по −/+. */
function shapeTriangleOffsetSvg(result,F,L,opts,metricMode){
  var d=result&&result.definition;
  if(!d||d.type!=='triangle'||!L||(F.outs||[]).length)return '';
  var q=shapeTriangleValues(d.w,d.h,d.params||{});
  if(!q.ok||!(q.topOffset>1/64))return '';
  var byId={},vertices=(result.geometry&&result.geometry.vertices)||[];
  vertices.forEach(function(v){byId[v.id]=L.DP([v.x,v.y]);});
  var apex=byId.APEX,bl=byId.BL;
  if(!apex||!bl)return '';
  var kp=metricMode?shapeMetricKeyPrefix(opts):'',box=L.box,units=metricMode?'mm':'in',key=kp+'inch:tri:offset',ref='#98a2b3',ink='#101828',
      label=metricMode?shapeMetricFormat(q.topOffset*SHAPE_MM_PER_INCH):shapeAnnDim(q.topOffset),
      y=Math.max(box.top,Math.min(box.bottom,apex[1]+shapeAnnUiShift(opts,key))),
      x1=Math.min(bl[0],apex[0]),x2=Math.max(bl[0],apex[0]),mid=(x1+x2)/2,dim;
  if(x2-x1>=.5)dim='<line x1="'+x1+'" y1="'+y+'" x2="'+x2+'" y2="'+y+'" stroke="'+ink+'" stroke-width="1" marker-start="url(#shpArr)" marker-end="url(#shpArr)"/>'+shapeAnnTickH(x1,y)+shapeAnnTickH(x2,y);
  else dim='<line x1="'+x1+'" y1="'+y+'" x2="'+x2+'" y2="'+y+'" stroke="'+ink+'" stroke-width="1"/>'+shapeAnnTickH(mid,y);
  var body='<g class="shape-tri-offset" data-tri-role="offset" data-tri-value="'+shapeXml(q.topOffset)+'" data-units="'+units+'"><line x1="'+bl[0]+'" y1="'+bl[1]+'" x2="'+x1+'" y2="'+y+'" stroke="'+ref+'" stroke-width=".8" stroke-dasharray="6 4"/><line x1="'+apex[0]+'" y1="'+apex[1]+'" x2="'+apex[0]+'" y2="'+y+'" stroke="'+ref+'" stroke-width=".8"/>'+dim+shapeAnnItem(opts,kp+'tri:offset',shapeAnnText(mid,y+15,label,{size:SHAPE_NOTE_FONT,weight:700}),mid,y+9,{from:[mid,y],away:[0,1],vw:F&&F.vw});
  /* Вторая половина — справа от вершины: видно, посередине она или нет (14.12.2026). */
  var br=byId.BR,rest=fabEdgeBounds(result.points).maxX-fabEdgeBounds(result.points).minX-q.topOffset;
  if(br&&rest>1/64&&br[0]-apex[0]>=.5){var rm=(apex[0]+br[0])/2,rl=metricMode?shapeMetricFormat(rest*SHAPE_MM_PER_INCH):shapeAnnDim(rest);
    body+='<line x1="'+br[0]+'" y1="'+br[1]+'" x2="'+br[0]+'" y2="'+y+'" stroke="'+ref+'" stroke-width=".8" stroke-dasharray="6 4"/><line x1="'+apex[0]+'" y1="'+y+'" x2="'+br[0]+'" y2="'+y+'" stroke="'+ink+'" stroke-width="1" marker-start="url(#shpArr)" marker-end="url(#shpArr)"/>'+shapeAnnTickH(br[0],y)+shapeAnnItem(opts,kp+'tri:offset:right',shapeAnnText(rm,y+15,rl,{size:SHAPE_NOTE_FONT,weight:700}),rm,y+9,{from:[rm,y],away:[0,1],vw:F&&F.vw});}
  body+='</g>';
  return '<g class="shape-tri-offset-layer" aria-label="Top offset '+shapeXml(label)+' '+units+'">'+shapeAnnUiWrap(opts,key,body,mid,y+28,F)+'</g>';
}
/* Фигуры, у которых свои размеры рёбер стоят в том же коридоре, что и
   габаритная цепочка: дюймы идут компактной строкой рядом с мм и с
   разведёнными интервалами, иначе внизу собирается каша из четырёх чисел.
   У прямоугольника и круга ребро равно габариту и второй подписи не рождает. */
var SHAPE_METRIC_CLEAN_TYPES=['parallelogram','raked','triangle','polygon','custom'];
/* Подписи мм живут в той же ручной раскладке, что и дюймовые (владелец,
   20.10.2026: «как в смарт шейпе — и линию тянуть, и числа, и чтобы
   магнитилось», «увеличивать или уменьшать»): shapeAnnItem / shapeAnnLineItem,
   те же магниты, A−/A+, Hide, Reset, раскладка в форме. Ключи с префиксом
   opts.keyPrefix ('mm:', у выбранного лайта 'mm:lite<N>:'), чтобы мм и дюймы
   не двигали друг друга. Ключ ребра — его id, а не номер: добавили вершину —
   подписи остались у своих рёбер. */
function shapeMetricKeyPrefix(opts){return (opts&&opts.keyPrefix)||'mm:';}
function shapeMetricEdgeKeys(segments){
  var seen={};
  return segments.map(function(s){
    var id=String(s.edgeId).replace(/[^A-Za-z0-9_:.-]/g,'_'),n=seen[id]=(seen[id]||0)+1;
    return n>1?id+'.'+n:id;
  });
}
/* Серая дюймовая строка — часть мм-размера: стоит рядом с его числом и
   двигается, растёт и прячется вместе с ним. */
function shapeMetricInchText(x,y,label,size,cls,extra,rot){
  return '<text class="shape-inch-reference '+cls+'"'+(extra||'')+' x="'+x+'" y="'+y+'" text-anchor="middle" font-size="'+size+'" font-weight="600" fill="#98a2b3" stroke="#fff" stroke-width="3" paint-order="stroke fill"'+(rot!=null?' transform="rotate('+rot+' '+x+' '+(y-3.5)+')"':'')+'>'+shapeXml(label)+'″</text>';
}
/* Габарит стоит у той стороны, которую держит; выносные идут от крайних
   точек самого стекла (feet), а не от угла рамки: у косой детали в углу рамки
   стекла нет, и выносная висела в воздухе. */
function shapeMetricOverallSvg(mo,key,dir,a,b,pos,feet,mmText,inText,role,side){
  var c='#111827',mid=(a+b)/2,label,cx,cy,line,fs=mo&&mo.inchSheet?SHAPE_DIM_FONT+'" font-weight="700':'16" font-weight="600';
  if(dir==='h'){
    /* Узкая деталь: число шире своей линии — встаёт за её правым концом. */
    var tw=dimPrintWide(mmText).length*9.4;if(b-a<tw+6)mid=b+14+tw/2;
    label='<text data-metric-role="'+role+'" x="'+mid+'" y="'+(pos-9)+'" text-anchor="middle" font-size="'+fs+'" fill="'+c+'" stroke="#fff" stroke-width="5" paint-order="stroke fill">'+shapeXml(mmText)+'</text>'+
      (inText?'<g class="shape-inch-reference-layer shape-inch-overall" data-units="in">'+shapeMetricInchText(mid,pos+15,inText,15,'shape-inch-compact',' data-inch-role="'+role+'"')+'</g>':'');
    cx=mid;cy=pos+2;
    line='<line x1="'+a+'" y1="'+pos+'" x2="'+b+'" y2="'+pos+'" stroke="'+c+'" stroke-width="1.15" marker-start="url(#shapeMetricArrow)" marker-end="url(#shapeMetricArrow)"/>';
  }else{
    /* Повёрнутое число растёт от своей линии влево: справа от размерной линии
       ему нужен отступ на высоту цифр, иначе линия идёт сквозь него. */
    var tx=side>0?pos-11:pos+22,hx=side>0?pos+20:pos-11;
    label='<text data-metric-role="'+role+'" x="'+tx+'" y="'+mid+'" text-anchor="middle" font-size="'+fs+'" fill="'+c+'" stroke="#fff" stroke-width="5" paint-order="stroke fill" transform="rotate(-90 '+tx+' '+mid+')'+shapeUpright(mmText,-90,tx,mid-parseFloat(fs)*.35)+'">'+shapeXml(mmText)+'</text>'+
      (inText?'<g class="shape-inch-reference-layer shape-inch-overall" data-units="in"><text class="shape-inch-reference shape-inch-compact" data-inch-role="'+role+'" x="'+hx+'" y="'+mid+'" text-anchor="middle" font-size="15" font-weight="600" fill="#98a2b3" stroke="#fff" stroke-width="3" paint-order="stroke fill" transform="rotate(-90 '+hx+' '+mid+')">'+shapeXml(inText)+'″</text></g>':'');
    cx=pos;cy=mid;
    line='<line x1="'+pos+'" y1="'+a+'" x2="'+pos+'" y2="'+b+'" stroke="'+c+'" stroke-width="1.15" marker-start="url(#shapeMetricArrow)" marker-end="url(#shapeMetricArrow)"/>';
  }
  var hid=shapeAnnDimHidden(mo,key);
  if(hid)return shapeAnnItem(mo,hid,label,cx,cy);
  var num=shapeAnnItem(mo,key,label,cx,cy,{from:dir==='h'?[(a+b)/2,pos]:[pos,mid],axis:'dim',away:dir==='h'?[0,-1]:[side>0?-17:16,0],vw:mo.vw});
  return shapeAnnLineItem(mo,key,line+num,a,b,pos,dir,null,{pts:feet,over:8,color:c,width:1});
}
/* Ребро, стоящее по оси, подписывается настоящей размерной линией со
   стрелками и выносками — как габарит слева и снизу. У косого ребра линия под
   углом читается хуже самой цифры вдоль него, поэтому там линии нет. */
function shapeMetricEdgeDimSvg(a,b,nx,ny,off,c,inch){
  var e=5,w=inch?'.75':'1',lw=inch?'.8':'1.15',arrow=inch?'shapeInchArrow':'shapeMetricArrow';
  /* Почти ровная кромка: линия прямая, у дальнего её конца (shape/slope). */
  var x=nx>0?Math.max(a[0],b[0]):Math.min(a[0],b[0]),y=ny>0?Math.max(a[1],b[1]):Math.min(a[1],b[1]);
  var x1=nx?x+nx*off:a[0],y1=ny?y+ny*off:a[1],x2=nx?x1:b[0],y2=ny?y1:b[1];
  return '<line x1="'+a[0]+'" y1="'+a[1]+'" x2="'+(x1+nx*e)+'" y2="'+(y1+ny*e)+'" stroke="'+c+'" stroke-width="'+w+'"/>'+
    '<line x1="'+b[0]+'" y1="'+b[1]+'" x2="'+(x2+nx*e)+'" y2="'+(y2+ny*e)+'" stroke="'+c+'" stroke-width="'+w+'"/>'+
    '<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="'+c+'" stroke-width="'+lw+'" marker-start="url(#'+arrow+')" marker-end="url(#'+arrow+')"/>';
}
/* Размер стороны в дюймах — как габарит листа в мм (shapeMetricOverallSvg): за линию мышь ведёт весь размер поперёк себя
   (drawingLayout[<key>|line]), выносные тянутся от концов кромки (feet), число внутри — своё (владелец, 09.12.2026: «50 или 60
   я не могу отодвинуть, хотя мне нужно»). − / + сдвига — и в меню линии (chainKey). Без раскладки подписей — прежний рисунок. */
function shapeInchEdgeDimItem(opts,key,a,b,nx,ny,off,c,inner,chainKey){
  if(!opts||!key)return shapeMetricEdgeDimSvg(a,b,nx,ny,off,c,true)+inner;
  var x=nx>0?Math.max(a[0],b[0]):Math.min(a[0],b[0]),y=ny>0?Math.max(a[1],b[1]):Math.min(a[1],b[1]),h=!!ny;
  var x1=nx?x+nx*off:a[0],y1=ny?y+ny*off:a[1],x2=nx?x1:b[0],y2=ny?y1:b[1];
  var line='<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="'+c+'" stroke-width=".8" marker-start="url(#shapeInchArrow)" marker-end="url(#shapeInchArrow)"/>';
  return shapeAnnLineItem(opts,key,line+inner,h?Math.min(x1,x2):Math.min(y1,y2),h?Math.max(x1,x2):Math.max(y1,y2),h?y1:x1,h?'h':'v',chainKey,{pts:[a,b],over:5,color:c,width:.75});
}
function shapeMmText(v){return shapeMetricFormat(v*SHAPE_MM_PER_INCH);}
function shapeMetricPositiveAngle(v){while(v<0)v+=Math.PI*2;while(v>=Math.PI*2)v-=Math.PI*2;return v;}
/* Дуга в контуре разложена на сотни отрезков. Подписывать каждый нельзя: у
   круга в метрике выходило больше двух тысяч чисел друг на друге. Кривая
   получает ОДНУ подпись, и берётся она из самой геометрии, а не из типа
   фигуры: так же подписываются дуги, пришедшие из DXF.
   Через три точки группы строится окружность, и если ВСЯ группа ложится на
   неё, это настоящая дуга — у неё есть радиус. У эллипса радиус переменный,
   проверка не проходит, и подписи нет: обе оси уже стоят габаритами. */
function shapeMetricArcFit(pts){
  if(!pts||pts.length<4)return null;
  var a=pts[0],b=pts[Math.floor(pts.length/3)],c=pts[Math.floor(pts.length*2/3)];
  var d=2*(a[0]*(b[1]-c[1])+b[0]*(c[1]-a[1])+c[0]*(a[1]-b[1]));
  if(Math.abs(d)<1e-9)return null;
  var sa=a[0]*a[0]+a[1]*a[1],sb=b[0]*b[0]+b[1]*b[1],sc=c[0]*c[0]+c[1]*c[1];
  var cx=(sa*(b[1]-c[1])+sb*(c[1]-a[1])+sc*(a[1]-b[1]))/d;
  var cy=(sa*(c[0]-b[0])+sb*(a[0]-c[0])+sc*(b[0]-a[0]))/d;
  var r=Math.hypot(a[0]-cx,a[1]-cy);
  if(!(r>0))return null;
  var dev=0,step=Math.max(1,Math.floor(pts.length/16));
  for(var i=0;i<pts.length;i+=step)dev=Math.max(dev,Math.abs(Math.hypot(pts[i][0]-cx,pts[i][1]-cy)-r));
  if(dev>Math.max(r*.005,1e-4))return null;
  var ends=Math.hypot(pts[0][0]-pts[pts.length-1][0],pts[0][1]-pts[pts.length-1][1]);
  return {cx:cx,cy:cy,r:r,closed:ends<r*.1};
}
function shapeMetricCurvesSvg(metric,arcSeg,DP,c,mo,F){
  var groups={},order=[],out='',kp=shapeMetricKeyPrefix(mo),inUnits=mo&&mo.units==='in',fmt=function(mm){return inUnits?shapeDrawingDim(mm/SHAPE_MM_PER_INCH):shapeMetricFormat(mm);};
  metric.segments.forEach(function(seg,i){
    if(!arcSeg[i])return;
    if(!groups[seg.edgeId]){groups[seg.edgeId]=[];order.push(seg.edgeId);}
    groups[seg.edgeId].push(seg);
  });
  order.forEach(function(id){
    var segs=groups[id],pts=segs.map(function(s){return s.p1;});
    pts.push(segs[segs.length-1].p2);
    var fit=shapeMetricArcFit(pts);
    if(!fit)return;
    var spot=F&&F.plan&&F.plan.arc&&F.plan.arc[id];
    if(spot&&!fit.closed){
      var sr='<text class="shape-metric-length" data-edge-id="'+shapeXml(id)+'" x="'+spot.x+'" y="'+(spot.y+5)+'" text-anchor="middle" font-size="14" font-weight="600" fill="'+c+'" stroke="#fff" stroke-width="5" paint-order="stroke fill">'+shapeXml(spot.text)+'</text>';
      out+='<g class="shape-metric-radius" data-edge-id="'+shapeXml(id)+'" data-radius-mm="'+shapeMetricFormat(fit.r*SHAPE_MM_PER_INCH)+'"><line x1="'+spot.from[0]+'" y1="'+spot.from[1]+'" x2="'+spot.to[0]+'" y2="'+spot.to[1]+'" stroke="'+c+'" stroke-width="1.15" marker-end="url(#shapeMetricArrow)"/>'+shapeAnnItem(mo,kp+'radius:'+String(id).replace(/[^A-Za-z0-9_:.-]/g,'_'),sr,spot.x,spot.y,{from:spot.from,vw:F.vw})+'</g>';
      return;
    }
    var C=DP([fit.cx,fit.cy]),rim=DP([fit.cx+fit.r,fit.cy]),rd=Math.hypot(rim[0]-C[0],rim[1]-C[1]);
    var rMm=shapeMetricRound(fit.r*SHAPE_MM_PER_INCH),safe=String(id).replace(/[^A-Za-z0-9_:.-]/g,'_');
    if(fit.closed){
      /* Круг меряют диаметром через центр — так его и подписываем. */
      var dText='<text class="shape-metric-length" data-edge-id="'+shapeXml(id)+'" x="'+C[0]+'" y="'+(C[1]-9)+'" text-anchor="middle" font-size="15" font-weight="600" fill="'+c+'" stroke="#fff" stroke-width="5" paint-order="stroke fill">Ø '+fmt(rMm*2)+'</text>';
      out+='<g class="shape-metric-diameter" data-edge-id="'+shapeXml(id)+'" data-diameter-mm="'+shapeMetricFormat(rMm*2)+'"><line x1="'+(C[0]-rd)+'" y1="'+C[1]+'" x2="'+(C[0]+rd)+'" y2="'+C[1]+'" stroke="'+c+'" stroke-width="1.15" marker-start="url(#shapeMetricArrow)" marker-end="url(#shapeMetricArrow)"/>'+shapeAnnItem(mo,kp+'diameter:'+safe,dText,C[0],C[1]-14,{from:[C[0],C[1]],vw:F&&F.vw})+'</g>';
    }else{
      var mid=segs[Math.floor(segs.length/2)].p1,M=DP(mid),tx=(C[0]+M[0])/2,ty=(C[1]+M[1])/2;
      /* Малый радиус: число в дуге не помещается и ложится на контур — снаружи, за
         стрелкой, как R на дюймовом чертеже. */
      if(rd<90){var ux=(M[0]-C[0])/(rd||1),uy=(M[1]-C[1])/(rd||1);tx=M[0]+ux*62;ty=M[1]+uy*34+8;C=[M[0]+ux*26,M[1]+uy*26];}
      /* Число — рядом с линией радиуса, не на ней. */
      else{var rx=-(M[1]-C[1])/rd,ry=(M[0]-C[0])/rd,rs=rx<0?-1:1,rw=dimPrintWide('R '+fmt(rMm)).length*4+8;tx+=rs*rx*(Math.abs(rx)*rw+Math.abs(ry)*12);ty+=rs*ry*(Math.abs(rx)*rw+Math.abs(ry)*12)+13;}
      var rText='<text class="shape-metric-length" data-edge-id="'+shapeXml(id)+'" x="'+tx+'" y="'+(ty-8)+'" text-anchor="middle" font-size="14" font-weight="600" fill="'+c+'" stroke="#fff" stroke-width="5" paint-order="stroke fill">R '+fmt(rMm)+'</text>';
      out+='<g class="shape-metric-radius" data-edge-id="'+shapeXml(id)+'" data-radius-mm="'+shapeMetricFormat(rMm)+'"><line x1="'+C[0]+'" y1="'+C[1]+'" x2="'+M[0]+'" y2="'+M[1]+'" stroke="'+c+'" stroke-width="1.15" marker-end="url(#shapeMetricArrow)"/>'+shapeAnnItem(mo,kp+'radius:'+safe,rText,tx,ty-13,{from:[tx,ty],vw:F&&F.vw})+'</g>';
    }
  });
  return out;
}
function shapeMetricLayerSvg(result,F,L,metric,opts){
  if(!metric||metric.vertices.length<3)return '';
  opts=opts||{};
  /* На экране — как на печати: дюймы компактной строкой у своего мм-числа.
     Отдельная серая дюймовая цепочка на экране вставала в тот же коридор, что
     габарит, и налезала на размер нижнего ребра (владелец, 20.10.2026). */
  /* units 'in' — лист одного стекла ступенчатого юнита в дюймах (у лайта с
     отступом формы нет, только контур): те же размеры, без мм и без эха. */
  var cleanMetric=!!opts.cleanParallelogram,kp=shapeMetricKeyPrefix(opts),P=metric.vertices.map(function(v){return v.point;}),DP=opts.points?function(p){return shapeAt(F,p);}:L.DP;
  var mb=fabEdgeBounds(P),msize=Math.max(mb.maxX-mb.minX,mb.maxY-mb.minY);
  /* Размер почти ровной кромки — прямо, от точки до точки (shape/slope). */
  var near=metric.segments.map(function(seg){return shapeNearAxisOf(seg.p1,seg.p2,msize);});
  /* Прямая между радиусами — до угла (shapeSharpEnds, A4 плана 15.12.2026): число и концы размера; tangent в меню числа —
     прямой участок. sharp[i] — {p, q, ext} или null. */
  var sharpSegs=shapeSharpSegs(P,metric.segments.map(function(seg){return seg.edgeId;}),result&&result.definition),def0=result&&result.definition;
  var sharpCan=metric.segments.map(function(seg,i){
    var k=sharpSegs.at[i],s=sharpSegs.segs[k];if(!s||!s.line||s.pts.length!==2)return null;
    var r=shapeSharpEnds(sharpSegs.segs,k);return r.ext[0]||r.ext[1]?r:null;
  }),sharp=sharpCan.map(function(r,i){return r&&shapeSharpWanted(def0,metric.segments[i].edgeId)?r:null;});
  function runMm(seg,i){
    var p=sharp[i]?sharp[i].p:seg.p1,q=sharp[i]?sharp[i].q:seg.p2;
    return near[i]?shapeMetricRound(shapeNearAxisRun(p,q)*SHAPE_MM_PER_INCH):sharp[i]?shapeMetricRound(Math.hypot(q[0]-p[0],q[1]-p[1])*SHAPE_MM_PER_INCH):seg.lengthMm;
  }
  /* Прямой размер наклонной кромки — за размерами её фурнитуры. */
  var sides=shapeEdgeSides(result&&result.definition,F);
  /* Размер, отодвинутый подписью ухода, отодвигает и общий габарит. */
  var pushed={L:0,R:0},rows={L:0,R:0,T:0,B:0};
  /* Габарит скрыт — число остаётся у наклонной кромки: раньше стояли оба. */
  function repeats(seg,i,axis,full){
    return near[i]===axis&&Math.abs(runMm(seg,i)-full)<(!opts.points?.015:opts.units==='in'?.4:.1)&&!(shapeSlopeLean(seg.p1,seg.p2)&&shapeLayoutHidden(opts,kp+'overall:'+(axis==='h'?'width':'height')));
  }
  /* Длина вдоль почти ровной кромки — на стекле, у самой кромки (shapeSlopeDiag). */
  function diagonal(seg,i,a,b,text){
    var dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)||1,mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2,nx=-dy/len,ny=dx/len,ang=Math.atan2(dy,dx)*180/Math.PI;
    if(!fabPointInPoly([mx+nx*2,my+ny*2],Q)){nx=-nx;ny=-ny;}
    if(ang>90)ang-=180;if(ang<-90)ang+=180;
    var ready=(F.plan?F.plan.diag:[]).filter(function(d){return Math.hypot(d.from[0]-mx,d.from[1]-my)<.5;})[0],at=ready?ready.spot:[mx+nx*15,my+ny*15];
    if(at.lead)ang=0;
    return (at.lead&&!shapeLayoutMoved(mo,kp+'diag:'+ek[i])?shapeSlopeLeader([mx,my],at.lead):'')+shapeAnnItem(mo,kp+'diag:'+ek[i],'<text class="shape-metric-diagonal" data-edge-id="'+shapeXml(seg.edgeId)+'" x="'+at[0]+'" y="'+(at[1]+4.5)+'" text-anchor="middle" font-size="14.5" font-weight="600" fill="'+c+'" stroke="#fff" stroke-width="5" paint-order="stroke fill" transform="rotate('+ang+' '+at[0]+' '+at[1]+')">'+text+'</text>',at[0],at[1],{from:[mx,my],vw:mo.vw});
  }
  var inUnits=opts.units==='in',fmt=function(mm){return inUnits?shapeDrawingDim(mm/SHAPE_MM_PER_INCH):shapeMetricFormat(mm);},echo=function(mm){return inUnits?null:shapeDrawingDim(mm/SHAPE_MM_PER_INCH);};
  var Q=P.map(DP),orient=fabSignedArea(Q)>=0?1:-1,c='#111827',ek=shapeMetricEdgeKeys(metric.segments),n=Q.length;
  var mo=Object.assign({},opts,{vw:opts.vw||F.vw});
  var path=Q.map(function(p,i){return (i?'L ':'M ')+p[0]+' '+p[1];}).join(' ')+' Z';
  var o='<g class="shape-metric-layer" data-units="mm"><defs>'+shapeArrowMarker('shapeMetricArrow',c)+'</defs>';
  o+=opts.inchSheet?'<path class="shape-metric-contour" d="'+path+'" fill="none" stroke="#101828" stroke-width="1.9"/>'
                   :'<path class="shape-metric-contour" d="'+path+'" fill="#f2f4f7" fill-opacity=".72" stroke="#344054" stroke-width="1.2"/>';
  /* Дюймовый лист: размер — кеглем чертежа (SHAPE_DIM_FONT, владелец 28.09.2026). */
  var lenFont=opts.inchSheet?SHAPE_DIM_FONT:14.5,lenWeight=opts.inchSheet?700:600,corners=[];
  /* Отрезки одной дуги идут подряд под общим id ребра. Если их набралось
     много, это тесселяция кривой, а не настоящие рёбра: подписи по отрезкам
     не рисуем вовсе, кривая получит одну свою ниже. */
  var arcCount={};
  metric.segments.forEach(function(seg){arcCount[seg.edgeId]=(arcCount[seg.edgeId]||0)+1;});
  var arcSeg=metric.segments.map(function(seg){return arcCount[seg.edgeId]>=8;});
  metric.segments.forEach(function(seg,i){
    if(arcSeg[i])return;
    var a=Q[i],b=Q[(i+1)%n],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)||1,sh=sharp[i],sa=sh?DP(sh.p):a,sb=sh?DP(sh.q):b;
    /* До угла — тонкий пунктир от конца кромки до угла. */
    if(sh)o+=[[a,sa,0],[b,sb,1]].filter(function(x){return sh.ext[x[2]];}).map(function(x){
      return '<line class="shape-sharp-ext" x1="'+x[0][0]+'" y1="'+x[0][1]+'" x2="'+x[1][0]+'" y2="'+x[1][1]+'" stroke="#98a2b3" stroke-width=".9" stroke-dasharray="7 5"/>';}).join('');
    var diag=inUnits||!near[i]?'':shapeSlopeDiag(seg.lengthMm,runMm(seg,i));
    if(diag)o+=diagonal(seg,i,a,b,diag);
    /* Горизонтальное/вертикальное ребро, равное полному W/H, уже подписано
       габаритной цепочкой. Вторую такую же цифру возле кромки не рисуем. */
    if(repeats(seg,i,'h',metric.bbox.widthMm)||repeats(seg,i,'v',metric.bbox.heightMm))return;
    var value=runMm(seg,i);
    var nx=orient>0?-dy/len:dy/len,ny=orient>0?dx/len:-dx/len;
    var mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2;
    if(fabPointInPoly([mx+nx*2,my+ny*2],Q)){nx=-nx;ny=-ny;}
    /* Ребро по оси получает размерную линию, и число отходит от неё дальше;
       у косого ребра число по-прежнему лежит вдоль самого ребра. Почти ровное
       ребро меряют прямо: линия — у дальнего его конца, по оси. */
    var horiz=near[i]==='h',axis=!!near[i]&&(!shapeSlopeLean(seg.p1,seg.p2)||!F.px||shapeSlopeFree(F.px,a,b,horiz?[0,ny>0?1:-1]:[nx>0?1:-1,0],SHAPE_SLOPE_MM_ROW)),af=a,bf=b;
    if(axis){
      nx=horiz?0:nx>0?1:-1;ny=horiz?(ny>0?1:-1):0;
      if(horiz){af=[sa[0],ny>0?Math.max(sa[1],sb[1]):Math.min(sa[1],sb[1])];bf=[sb[0],af[1]];}
      else{af=[nx>0?Math.max(sa[0],sb[0]):Math.min(sa[0],sb[0]),sa[1]];bf=[af[0],sb[1]];}
      mx=(af[0]+bf[0])/2;my=(af[1]+bf[1])/2;dx=bf[0]-af[0];dy=bf[1]-af[1];
    }
    var key=kp+'edge:'+ek[i];shapeSharpMenu(key,seg.edgeId,!!sharpCan[i],!!sh,!!sharpCan[i]&&sharpCan[i].mid);
    var base=cleanMetric?50:44,off=axis?Math.max(base,horiz?0:shapeSlopeRoom(F,seg.edgeId),sides.base(horiz?(ny>0?'B':'T'):(nx>0?'R':'L'))-(F.px?0:8)):(cleanMetric?23:15);
    if(axis&&!horiz)pushed[nx>0?'R':'L']=Math.max(pushed[nx>0?'R':'L'],off-base);
    if(axis){var rk=horiz?(ny>0?'B':'T'):(nx>0?'R':'L');rows[rk]=Math.max(rows[rk],off);}
    var lead=axis?off+(opts.inchSheet?13:11):off,inchLead=axis?off+27:lead+16;
    var slide=F.plan&&(axis?F.plan.slide:F.plan.num)[seg.edgeId]||[0,0],sx=!axis?slide[0]:horiz?slide[0]:nx*slide[1],sy=!axis?slide[1]:horiz?ny*slide[1]:slide[0];
    var x=mx+nx*lead+sx,y=my+ny*lead+sy,ix=mx+nx*inchLead+sx,iy=my+ny*inchLead+sy,ang=Math.atan2(dy,dx)*180/Math.PI;
    if(ang>90)ang-=180;if(ang<-90)ang+=180;
    /* Слева число читают снизу вверх, справа — сверху вниз, как бы ни шёл контур. */
    if(axis&&!horiz)ang=nx>0?90:-90;
    var lenShown=(inUnits?fmt(value):'('+fmt(value)+')')+(F.plan&&F.plan.legs&&F.plan.legs[seg.edgeId]||'');
    var short=!axis&&F.plan&&F.plan.short&&F.plan.short[seg.edgeId];
    if(short){o+=shapeSlopeLeader(short.from,short.to)+shapeAnnItem(mo,key,shapeAnnText(short.x,short.y+SHAPE_DIM_FONT*.35,lenShown,{size:SHAPE_DIM_FONT,weight:700}),short.x,short.y,{from:short.from,vw:mo.vw});return;}
    var slant=!axis&&shapeSlantDim(F,a,b,[nx,ny],mo,key,c,'shapeMetricArrow');
    if(slant){var far=slant.off+13-off,keepS=slant.base<20;x=mx+nx*(off+far)+(keepS?sx:0);y=my+ny*(off+far)+(keepS?sy:0);ix=x+nx*16;iy=y+ny*16;}
    var label='<text class="shape-metric-length" data-edge-id="'+shapeXml(seg.edgeId)+'" data-length-mm="'+shapeMetricFormat(seg.lengthMm)+'" x="'+x+'" y="'+(y+(opts.inchSheet?SHAPE_DIM_FONT*.35:4.5))+'" text-anchor="middle" font-size="'+lenFont+'" font-weight="'+lenWeight+'" fill="'+c+'" stroke="#fff" stroke-width="5" paint-order="stroke fill" transform="rotate('+ang+' '+x+' '+y+')'+shapeUpright(lenShown,ang,x,y)+'">'+lenShown+'</text>'+
      (inUnits?'':shapeMetricInchText(ix,iy+3.5,echo(value),13.5,'shape-inch-edge-reference shape-inch-compact',' data-edge-id="'+shapeXml(seg.edgeId)+'"',ang));
    var cx=(x+ix)/2,cy=(y+iy)/2;
    if(!axis){o+=(slant?slant.svg:'')+shapeAnnItem(mo,key,label,cx,cy,{from:slant?slant.mid:[mx,my],away:[nx,ny],vw:mo.vw});return;}
    var hid=shapeAnnDimHidden(mo,key);
    if(hid){o+=shapeAnnItem(mo,hid,label,cx,cy);return;}
    var lx1=af[0]+nx*off,ly1=af[1]+ny*off,lx2=bf[0]+nx*off,ly2=bf[1]+ny*off;
    var line='<line x1="'+lx1+'" y1="'+ly1+'" x2="'+lx2+'" y2="'+ly2+'" stroke="'+c+'" stroke-width="1.15" marker-start="url(#shapeMetricArrow)" marker-end="url(#shapeMetricArrow)"/>';
    var num=(axis&&slide[1]?shapeSlopeLeader([(lx1+lx2)/2,(ly1+ly2)/2],[x-nx*9,y-ny*9]):'')+shapeAnnItem(mo,key,label,cx,cy,{from:[(lx1+lx2)/2,(ly1+ly2)/2],axis:'dim',vw:mo.vw});
    o+=shapeAnnLineItem(mo,key,line+num,horiz?Math.min(lx1,lx2):Math.min(ly1,ly2),horiz?Math.max(lx1,lx2):Math.max(ly1,ly2),horiz?ly1:lx1,horiz?'h':'v',null,{pts:[sa,sb],over:5,color:c,width:1});
  });
  metric.vertices.forEach(function(v,i){
    /* Точка внутри дуги — не угол, и касательный стык двух рёбер тоже: 180°
     подписывать нечем. */
    if(arcSeg[i]&&arcSeg[(i-1+arcSeg.length)%arcSeg.length])return;
    if(Math.abs(v.angleDeg-180)<.5)return;
    /* Касательный стык дуги с прямой: на ломаной дуге он недобирает полшага. */
    if(arcSeg[i]!==arcSeg[(i-1+n)%n]){var nb=metric.vertices[arcSeg[i]?(i+1)%n:(i-1+n)%n];if(Math.abs(v.angleDeg-180)<=Math.abs(nb.angleDeg-180)*.6+.05)return;}
    var b=Q[i],prev=Q[(i-1+n)%n],next=Q[(i+1)%n];
    /* Угол ставит только сам владелец — и на дюймовом листе, и в мм (08.12.2026: «спрячь, как в других чертежах: при
       нажатии они появляются»): ∠ у вершины, клик — угол на листе (shapeAnnAngleSvg). */
    corners.push([kp+'angle:'+ek[(i-1+n)%n]+'~'+ek[i],prev,b,next,v.angleDeg]);
  });
  o+=shapeAnnAnglesSvg(mo,corners,orient,arcSeg.some(Boolean));
  o+=shapeMetricCurvesSvg(metric,arcSeg,DP,c,mo,F);
  var xs=Q.map(function(p){return p[0];}),ys=Q.map(function(p){return p[1];});
  var box={left:Math.min.apply(null,xs),right:Math.max.apply(null,xs),top:Math.min.apply(null,ys),bottom:Math.max.apply(null,ys)};
  /* Габариты держим рядом с деталью: большой пустой коридор создавал ложное
     ощущение, будто сам контур растянут до размерной линии. */
  /* Габаритную цепочку ставим у той стороны, которая габарит и держит. У
     smart-shape высокая сторона бывает справа — цепочка слева тогда наезжала
     на собственный размер короткой левой кромки. Если полной стороны нет ни
     слева, ни справа (обе кромки косые), цепочку уносим за их ряд. Ширина —
     так же: стекло во всю ширину сверху, а снизу короче — габарит сверху
     (владелец, 20.10.2026: «она там должна быть базово»). */
  var fullLeft=false,fullRight=false,fullBottom=false,fullTop=false;
  metric.segments.forEach(function(seg,i){
    var a=Q[i],b=Q[(i+1)%n];
    if(repeats(seg,i,'v',metric.bbox.heightMm)){
      if(Math.abs(Math.min(a[0],b[0])-box.left)<.5){fullLeft=true;pushed.L=Math.max(pushed.L,shapeSlopeRoom(F,seg.edgeId)-48);}else if(Math.abs(Math.max(a[0],b[0])-box.right)<.5){fullRight=true;pushed.R=Math.max(pushed.R,shapeSlopeRoom(F,seg.edgeId)-48);}
    }
    if(repeats(seg,i,'h',metric.bbox.widthMm)){
      if(Math.abs(Math.max(a[1],b[1])-box.bottom)<.5)fullBottom=true;else if(Math.abs(Math.min(a[1],b[1])-box.top)<.5)fullTop=true;
    }
  });
  var heightRight=!fullLeft&&fullRight,widthTop=!fullBottom&&fullTop;
  /* Крайние точки стекла с нужной стороны — все равные: выносная пойдёт от
     той, что ближе к линии там, где линия стоит (shapeAnnLineItem). */
  function extreme(axis,max){
    var v=max?Math.max.apply(null,Q.map(function(p){return p[axis];})):Math.min.apply(null,Q.map(function(p){return p[axis];}));
    return Q.filter(function(p){return Math.abs(p[axis]-v)<=.01;});
  }
  /* On a parallelogram the physical bottom edge has its own 1219.20 mm
     dimension.  Put the overall bounding width (for example 1752.60 mm)
     on a clearly separate next row, so the two readings have an unambiguous
     order.  The compact print sheet keeps the shorter offset to stay in frame. */
  var overallWidthGap=shapeOverallGap(F,sides,cleanMetric,rows,pushed,widthTop?'T':'B',fullBottom||fullTop);
  var overallWidthY=widthTop?box.top-overallWidthGap:box.bottom+overallWidthGap;
  o+=shapeMetricOverallSvg(mo,kp+'overall:width','h',box.left,box.right,overallWidthY,[extreme(0,false),extreme(0,true)],
    fmt(metric.bbox.widthMm),echo(metric.bbox.widthMm),'width',1);
  /* Up/Down puts the OOS dimension on a vertical end of the piece.  Keep the
     overall height beyond the edge-length dimension so labels never share the
     same side corridor. */
  var overallHeightGap=shapeOverallGap(F,sides,cleanMetric,rows,pushed,heightRight?'R':'L',fullLeft||fullRight);
  var heightEdge=heightRight?box.right:box.left,hSide=heightRight?-1:1;
  var overallHeightX=heightRight?heightEdge+overallHeightGap:heightEdge-overallHeightGap;
  o+=shapeMetricOverallSvg(mo,kp+'overall:height','v',box.top,box.bottom,overallHeightX,[extreme(1,false),extreme(1,true)],
    fmt(metric.bbox.heightMm),echo(metric.bbox.heightMm),'height',hSide);
  /* Прямоугольник — ширина и высота со всех четырёх сторон, как у дюймового листа Rectangle (владелец, 04.12.2026: «пусть
     показывает ширину и высоту со всех 4 сторон»): в мм и у прямоугольника 2D sketch / DXF они стояли только снизу и слева.
     Габарит, который убрали (hide) или заменили размером из 2D sketch, второй раз не ставится. */
  if(n===4&&metric.segments.every(function(seg,i){return !!near[i]&&!shapeSlopeLean(seg.p1,seg.p2);})){
    if(!shapeLayoutHidden(mo,kp+'overall:width'))o+=shapeMetricOverallSvg(mo,kp+'overall:width2','h',box.left,box.right,widthTop?box.bottom+shapeOverallGap(F,sides,cleanMetric,rows,pushed,'B',true):box.top-shapeOverallGap(F,sides,cleanMetric,rows,pushed,'T',true),
      [extreme(0,false),extreme(0,true)],fmt(metric.bbox.widthMm),echo(metric.bbox.widthMm),'width',1);
    if(!shapeLayoutHidden(mo,kp+'overall:height'))o+=shapeMetricOverallSvg(mo,kp+'overall:height2','v',box.top,box.bottom,heightRight?box.left-shapeOverallGap(F,sides,cleanMetric,rows,pushed,'L',true):box.right+shapeOverallGap(F,sides,cleanMetric,rows,pushed,'R',true),
      [extreme(1,false),extreme(1,true)],fmt(metric.bbox.heightMm),echo(metric.bbox.heightMm),'height',heightRight?1:-1);
  }
  /* На печатном листе своя шапка: периметр и толщина там уже есть, а сводка
     садилась поверх чертежа вторым набором тех же чисел. В окне формы периметр и толщина — в полосе под чертежом, остаётся
     только имя лайта (10.12.2026). */
  if(opts.sheet)return o+'</g>';
  var summary=[];
  if(opts.liteLabel)summary.push(String(opts.liteLabel));
  /* W/H уже стоят на габаритных линиях; в сводке оставляем только то, чего
     больше нигде на листе нет. */
  if(!opts.screen){summary.push('Perimeter '+fmt(metric.perimeterMm)+(inUnits?'″':' mm'));
  summary.push('Thickness '+shapeMetricFormat(opts.thicknessMm==null?shapeThicknessMm(result.definition):opts.thicknessMm)+' mm');}
  if(!summary.length)return o+'</g>';
  o+='<g class="shape-metric-summary" font-family="Arial,sans-serif" text-anchor="end" fill="'+c+'">'+summary.map(function(s,i){return '<text x="'+(F.vw-24)+'" y="'+(68+i*17)+'" font-size="'+(i===0&&opts.liteLabel?'13':'12')+'" font-weight="600">'+shapeXml(s)+'</text>';}).join('')+'</g>';
  return o+'</g>';
}
/* Ступенчатый юнит на листе юнита (владелец, 20.10.2026): меньший лайт
   пунктиром внутри контура, его номер («Lite 1» — размеры стоят на его
   линиях, второй раз их не пишем) и «STEP n» на каждой ступеньке.
   Пунктир строится отступом от ОТОБРАЖАЕМОГО контура (L.points): у
   Smart-Shape уклон на чертеже усилен, и точки лайта мимо него не совпали бы.
   step — готовые данные заказа (sales/step-unit): отступы и точки лайта,
   ступеньки по рёбрам. Подписи двигаются, как остальные. */
/* Где ищут свободное место подписи ступенчатого юнита: у фигуры из точек — на плане листа; у остальных с Muntin — среди
   баров, их размеров и полосы герметика (бары стоят по середине меньшего стекла — там же, где его размеры и «Lite 1»,
   23.12.2026); без Muntin подписи на обычных местах — null. */
/* Рамка числа с двумя единицами («in + mm»): вторая строка — от линии наружу. */
function shapeStepPair(o,boxes){
  if(String(o.text||'').indexOf(DIM_ALT)<0)return boxes;
  return boxes.map(function(b){return o.vertical?{x:b.x-(o.side>0?0:14),y:b.y,w:b.w+14,h:b.h}:{x:b.x,y:b.y-(o.side>0?0:14),w:b.w,h:b.h+14};});
}
function shapeStepRoom(F,busy,points,inner){
  var dxf=F.plan&&F.plan.dxf,bars=busy&&busy.bars&&points?busy.bars(F,points):[];
  if(!bars.length)return dxf?F:null;
  var Z=dxf?F:{lines:[],bars:bars,blocks:bars.concat([].concat.apply([],(busy.dims?busy.dims(F,points):[]).map(function(o){return shapeStepPair(o,shapeSlopeChainBoxes(o));})))};
  inner.forEach(function(Q){Z.lines=Z.lines.concat(Q.map(function(p,i){return {p:p,q:Q[(i+1)%Q.length]};}));});
  return Z;
}
function shapeStepSealed(points,busy){
  var S=busy&&busy.seal&&busy.seal();
  return !!(S&&points&&S.length===points.length&&S.every(function(p,k){return Math.abs(p[0]-points[k][0])<1e-6&&Math.abs(p[1]-points[k][1])<1e-6;}));
}
function shapeStepOverlaySvg(result,F,L,step,ann,metricMode,busy){
  if(!step||!L||!L.points||(!step.lites.length&&!step.edges.length))return '';
  var P=L.points,ids=((result.geometry&&result.geometry.edges)||[]).map(function(e){return e.id;}),out='',kp=metricMode?shapeMetricKeyPrefix(ann):'';
  var fmt=function(v){return metricMode?shapeMetricFormat(v*SHAPE_MM_PER_INCH):shapeDrawingDim(v);},size=metricMode?13.5:SHAPE_NOTE_FONT;
  var insets=step.lites.map(function(l){
    var q=l.perPoint&&l.perPoint.length===P.length?shapeInsetVariable(P,l.perPoint.map(function(v){return v*F.sc;})):null;return q&&q.valid?q:null;
  });
  var Z=shapeStepRoom(F,busy,result.points,insets.filter(Boolean).map(function(q){return q.points;}));
  step.lites.forEach(function(l,at){
    var inner=insets[at];if(!inner)return;
    var Q=inner.points,path=Q.map(function(p,i){return (i?'L ':'M ')+p[0]+' '+p[1];}).join(' ')+' Z';
    /* Край, от которого идёт полоса герметика, показывает она сама — пунктир под ней лишний (владелец, 23.12.2026). */
    if(!shapeStepSealed(l.points,busy))out+='<path class="shape-step-lite" data-lite-index="'+l.index+'" d="'+path+'" fill="none" stroke="#101828" stroke-width="1.3" stroke-dasharray="8 5"/>';
    var cx=Q.reduce(function(a,p){return a+p[0];},0)/Q.length,cy=Q.reduce(function(a,p){return a+p[1];},0)/Q.length;
    /* У дуги точек много — номер лайта посередине стекла, а не у дуги. */
    if(ids.length>new Set(ids).size){var qb=fabEdgeBounds(Q);cx=qb.minX+(qb.maxX-qb.minX)*.3;cy=qb.minY+(qb.maxY-qb.minY)*.6;}
    var dims=shapeStepLiteDimsSvg(F,P,Q,inner.from.map(function(k){return ids[k];}),l,step.lites.length>1?'L'+(l.index+1)+' ':'',ann,kp,fmt,size,metricMode,Z);
    if(Z)shapeStepSpot(Z,l.label,size,[[0,0],[30,0],[-30,0],[60,0],[-60,0],[0,30],[0,-30],[30,40],[-30,40],[60,-40],[-60,-40],[100,0],[-100,0]].map(function(v){return [cx+v[0],cy+v[1],0];}),function(p){cx=p[0];cy=p[1];});
    out+=shapeAnnItem(ann,kp+'step:lite'+l.index,shapeAnnText(cx,cy+5,l.label,{size:size,weight:700}),cx,cy,{vw:F.vw})+dims;
  });
  var area=fabSignedArea(P),edges=step.edges;
  /* Одна ступенька на всех рёбрах — одна подпись «STEP n» / «ALL SIDES» в две строки у верхнего ребра (план правок 15.12, A3). */
  if(step.allSides){
    var midY=function(e){var ys=[];ids.forEach(function(id,k){if(id===e.id)ys.push((P[k][1]+P[(k+1)%P.length][1])/2);});return ys.length?ys.reduce(function(a,b){return a+b;},0)/ys.length:Infinity;};
    edges=[edges.reduce(function(a,b){return midY(b)<midY(a)-1e-6?b:a;})];
  }
  edges.forEach(function(e){
    var ks=[];ids.forEach(function(id,k){if(id===e.id)ks.push(k);});if(!ks.length)return;
    var seg=function(f){
      var k=ks[Math.floor(ks.length*f)],a=P[k],b=P[(k+1)%P.length],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)||1,nx=area>0?-dy/len:dy/len,ny=area>0?dx/len:-dx/len,mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2,ang=Math.atan2(dy,dx)*180/Math.PI;
      if(!fabPointInPoly([mx+nx*2,my+ny*2],P)){nx=-nx;ny=-ny;}
      return {dx:dx,dy:dy,len:len,nx:nx,ny:ny,mx:mx,my:my,ang:ang>90?ang-180:ang<-90?ang+180:ang};
    };
    var arc=ks.length>2,g=seg(arc?.3:.5),dx=g.dx,dy=g.dy,len=g.len,nx=g.nx,ny=g.ny,mx=g.mx,my=g.my,ang=g.ang,d=((e.min||0)+e.step/2)*F.sc;
    /* Узкая ступенька: подпись не помещается между кромками и закрыла бы их —
       она на стекле, рядом с размером меньшего лайта (владелец, 03.12.2026). */
    /* ALL SIDES — второй строкой под STEP n: подпись короче и не тянется к краям (владелец, 16.12.2026). */
    var t='STEP '+fmt(e.step),two=!!step.allSides,gap=two?size+4:0;
    /* Строкой глубже размера лайта, по середине ребра — на каждом ребре в одном месте (A3; раньше на длинном ребре
       подпись уезжала вдоль него, и на сторонах юнита стояла по-разному). */
    if(e.step*F.sc<size+3+gap)d=((e.min||0)+e.step)*F.sc+25+size+8+(two?8:0);else d-=gap/2;
    var x=mx+nx*d,y=my+ny*d;
    if(Z)shapeStepSpot(Z,t,size,[0,1,2,3,4,5].map(function(k){return k*(size+6);}).reduce(function(list,deep){
      return list.concat(arc?[.3,.7,.2,.8,.12,.88].map(function(f){var q=seg(f);return [q.mx+q.nx*(d+deep),q.my+q.ny*(d+deep),q.ang];}):[0,.12,-.12,.24,-.24,.36].map(function(k){return [x+nx*deep+dx*k,y+ny*deep+dy*k,ang];}));
    },[]),function(p){x=p[0];y=p[1];ang=p[2];},two?'ALL SIDES':'',gap);
    var r=ang*Math.PI/180,x2=x-Math.sin(r)*gap,y2=y+Math.cos(r)*gap;
    out+=shapeAnnItem(ann,kp+'step:'+String(e.id).replace(/[^A-Za-z0-9_:.-]/g,'_'),shapeStepText(x,y,t,size,ang)+(two?shapeStepText(x2,y2,'ALL SIDES',size,ang):''),x,y,{from:[mx,my],vw:F.vw});
  });
  return out?'<g class="shape-step-layer" aria-label="Step unit">'+out+'</g>':'';
}
/* Первое место строки [x, y, наклон], где она никого не закрывает; оно же занято для следующих. below — вторая строка
   («ALL SIDES») на gap ниже: место нужно обеим. */
function shapeStepSpot(F,text,size,spots,take,below,gap){
  var at=function(p){
    var r=p[2]*Math.PI/180,box=function(t,d){return shapeSlopeTurned(p[0]-Math.sin(r)*d,p[1]+Math.cos(r)*d,shapeSlopeWide(t,size),size+(String(t).indexOf(DIM_ALT)<0?2:16),r);};
    return below?box(text,0).concat(box(below,gap)):box(text,0);
  },find=function(ok){return spots.filter(function(p){return at(p).every(ok);})[0];};
  /* Свободного места нет — хотя бы не на чужой подписи (линия под числом терпима), а нет и такого — не под баром: он сплошной. */
  var off=function(list){return find(function(b){return !(list||[]).some(function(c){return shapeSlopeBoxHit(b,c,1);});});};
  var hit=find(function(b){return shapeSlopeClear(F,b);})||off(F.blocks)||off(F.bars)||spots[0];
  take(hit);F.blocks=F.blocks.concat(at(hit));
}
/* Середина строки — в точке, как бы она ни была повёрнута: вертикальное число
   вставало на свою размерную линию. */
function shapeStepText(x,y,text,size,ang){
  var r=ang*Math.PI/180;return shapeAnnText(x-Math.sin(r)*4,y+Math.cos(r)*4,text,{size:size,weight:700,rot:ang});
}
/* Размеры меньшего лайта на чертеже юнита (владелец, 20.10.2026: «вижу
   чёрточку маленького стекла, а какой размер по ширине, по высоте и по
   диагонали — не понял»; «не делай дубликат размеров»): сплошная размерная
   линия у каждого ребра лайта, кроме совпавших с ребром юнита (их размер уже
   стоит снаружи) и повторов — у параллельного ребра той же длины размер один.
   Линия — внутри лайта; если там она вылезла бы за контур юнита (острый
   угол), а ступенька у ребра широкая (от 60 точек — иначе размер ляжет на
   «STEP n»), — с другой стороны ребра, на ступеньке. Длина — по истинным точкам лайта: на чертеже Smart-Shape уклон
   усилен. */
function shapeStepLiteDimsSvg(F,P,Q,ids,l,pre,ann,kp,fmt,size,metricMode,Z){
  var T=l.points&&l.points.length===Q.length?l.points:null;if(!T)return '';
  var n=Q.length,same=function(a,b){return Math.abs(a[0]-b[0])<.5&&Math.abs(a[1]-b[1])<.5;},mark=metricMode?'shapeMetricArrow':'shpArr',out='',done=[],g0=14;
  Q.forEach(function(a,k){
    var b=Q[(k+1)%n];
    if(P.length===n&&same(a,P[k])&&same(b,P[(k+1)%n]))return;
    var dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);if(len<24)return;
    var ta=T[k],tb=T[(k+1)%n],tl=Math.hypot(tb[0]-ta[0],tb[1]-ta[1]),ux=(tb[0]-ta[0])/tl,uy=(tb[1]-ta[1])/tl;
    if(done.some(function(d){return Math.abs(d.ux*uy-d.uy*ux)<.01&&Math.abs(d.len-tl)<1/32;}))return;
    var nx=-dy/len,ny=dx/len,mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2;
    if(!fabPointInPoly([mx+nx*3,my+ny*3],Q)){nx=-nx;ny=-ny;}
    /* Обработка кромки фигуры из точек стоит у неё внутри — линия за ней. */
    var dxf=F.plan&&F.plan.dxf,g=dxf&&F.plan.op[ids[k]]?28:g0;
    var fits=function(s){return fabPointInPoly([a[0]+nx*s*(g+4),a[1]+ny*s*(g+4)],P)&&fabPointInPoly([b[0]+nx*s*(g+4),b[1]+ny*s*(g+4)],P);};
    if(!fits(1)&&fabPointInPoly([mx-nx*60,my-ny*60],P)&&fits(-1)){nx=-nx;ny=-ny;}
    done.push({ux:ux,uy:uy,len:tl});
    var lx=mx+nx*(g+11),ly=my+ny*(g+11);
    var ang=Math.atan2(dy,dx)*180/Math.PI;if(ang>90)ang-=180;if(ang<-90)ang+=180;
    if(Z){
      shapeStepSpot(Z,pre+fmt(tl),size,[0,.1,-.1,.2,-.2,.3,-.3,.05,-.05,.15,-.15,.25,-.25,.35,-.35,.4,-.4].map(function(t){return [lx+dx*t,ly+dy*t,ang];}),function(p){lx=p[0];ly=p[1];});
      Z.lines=Z.lines.concat([{p:[a[0]+nx*g,a[1]+ny*g],q:[b[0]+nx*g,b[1]+ny*g],dim:true}]);
    }
    var id=ids.length===n?ids[k]:'',key=kp+'step:lite'+l.index+':'+(id&&ids.indexOf(id)===ids.lastIndexOf(id)?id:k);
    out+='<g class="shape-step-dim" data-lite-index="'+l.index+'">'+shapeStepDimSvg(ann,key,a,b,nx,ny,g,shapeStepText(lx,ly,pre+fmt(tl),size,ang),lx,ly,mark,F)+'</g>';
  });
  return out;
}
/* Размер меньшего лайта двигается как внешний (владелец, 21.10.2026: «у
   внутренней линии при увеличении увеличивается линия и размер, и её можно
   сдвинуть не по траектории»): линия — только поперёк себя и не растёт
   (ключ +'|line'), число — само по себе, A−/A+ меняют только его. Выносные
   идут от точек лайта до того места, где линия стоит сейчас. */
function shapeStepDimSvg(ann,key,a,b,nx,ny,g,text,lx,ly,mark,F){
  var hid=shapeAnnDimHidden(ann,key);if(hid)return shapeAnnItem(ann,hid,text,lx,ly);
  var lo={axis:Math.abs(nx)<1e-9?'y':Math.abs(ny)<1e-9?'x':'n',nx:Math.round(nx*1e4)/1e4,ny:Math.round(ny*1e4)/1e4,out:[Math.round(nx*1e4)/1e4,Math.round(ny*1e4)/1e4],noScale:true,menuGap:Math.abs(nx)<1e-9?26:0,vw:F.vw};
  var r=shapeLayoutRec(ann,key+'|line'),sh=shapeAnnAxisShift(lo,+r.dx||0,+r.dy||0),e=g+sh[0]*nx+sh[1]*ny,over=e>=0?4:-4;
  var x1=a[0]+nx*g,y1=a[1]+ny*g,x2=b[0]+nx*g,y2=b[1]+ny*g;
  var ext='<line x1="'+a[0]+'" y1="'+a[1]+'" x2="'+(a[0]+nx*(e+over))+'" y2="'+(a[1]+ny*(e+over))+'" stroke="#101828" stroke-width=".7"/>'+
    '<line x1="'+b[0]+'" y1="'+b[1]+'" x2="'+(b[0]+nx*(e+over))+'" y2="'+(b[1]+ny*(e+over))+'" stroke="#101828" stroke-width=".7"/>';
  var hit=ann&&ann.interactive?'<line class="shape-layout-hit" x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="transparent" stroke-width="10"/>':'';
  var num=shapeAnnItem(ann,key,text,lx,ly,{from:[(x1+x2)/2,(y1+y2)/2],axis:'dim',vw:F.vw});
  return ext+shapeAnnItem(ann,key+'|line',hit+'<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="#101828" stroke-width="1" marker-start="url(#'+mark+')" marker-end="url(#'+mark+')"/>'+num,(x1+x2)/2,(y1+y2)/2,lo);
}
/* Лист одного стекла ступенчатого юнита («у каждого стекла свой лист»). У
   лайта с отступом формы нет — только контур, поэтому его рисует тот же
   контурный слой, что и мм-чертёж: в дюймах, а с Metric detail — в мм.
   Рамка — по контуру лайта, отверстия и прочее — в той же системе координат. */
/* Лист меньшего стекла только печатается, кружков ∠ на нём нет: угол, включённый
   у формы, стоит и на нём. Ключ там — пара кромок у вершины. */
function shapeLiteAngles(result,layout,kp){
  var geo=result&&result.geometry||{},V=geo.vertices||[],ids=geo.pointEdgeIds||[],more={};
  Object.keys(layout).forEach(function(key){
    var m=/^(?:in:litedxf:)?angle:(.+)$/.exec(key),i,pair;if(!m||!layout[key]||layout[key].show!==true)return;
    i=V.findIndex(function(v){return v.id===m[1];});
    if(i>=0)pair=V[(i-1+V.length)%V.length].outEdge+'~'+V[i].outEdge;
    else if(/^p\d+$/.test(m[1])){i=+m[1].slice(1);pair=ids[(i-1+ids.length)%ids.length]+'~'+ids[i];}
    else pair=m[1];
    if(!layout[kp+'angle:'+pair])more[kp+'angle:'+pair]={show:true};
  });
  return Object.assign({},layout,more);
}
function shapeLiteSheetSvg(result,opts){
  var lite=opts.lite,pts=lite.points,units=lite.units==='mm'?'mm':'in';
  var F=shapeProductionDrawingFrame(result,{lite:lite,busy:opts.busy});
  var metric=shapeMetricAnnotations(result,{points:pts,edgeIds:lite.edgeIds});
  var disp=pts.map(function(p){return shapeAt(F,p);}),path=disp.map(function(p,i){return (i?'L ':'M ')+p[0]+' '+p[1];}).join(' ')+' Z';
  var xs=disp.map(function(p){return p[0];}),ys=disp.map(function(p){return p[1];});
  /* В дюймах редактор шлёт опции подписей в annotation, в мм — в metric: без
     annotation подписи дюймового листа не тянулись мышкой и не открывали меню
     (владелец, 25.11.2026: «мм можно тянуть, а инчи нельзя»). */
  var src=opts.metric||opts.annotation||{};
  var mo=Object.assign({},src,{keyPrefix:units+':lite'+lite.index+':',layout:src.layout||(result.definition&&result.definition.drawingLayout)||{},vw:F.vw,plan:F,sheet:!!opts.sheet,screen:!!opts.screen,units:units,points:pts,cleanParallelogram:true});
  /* В дюймах — оформление обычного дюймового чертежа (пункт 1 плана v1.16,
     листы 4/7/15 контрольного заказа): белое стекло с чёрным контуром, без
     заливки, знака стекла и подписей прямых углов — их нет и у листа
     большего стекла. Углы — те, что включены. Metric detail — как был. */
  mo.inchSheet=units==='in';
  /* Размер из 2D sketch, равный числу листа, стоит сам — число листа прячется (свою запись владельца не трогаем): повтор
     размера Size — с кружком «+», число вдоль косой стороны — совсем (auto). */
  (lite.notes||[]).forEach(function(n){var k=n.hide&&mo.keyPrefix+n.hide;if(k&&!mo.layout[k]){mo.layout=Object.assign({},mo.layout);mo.layout[k]=n.slant?{hide:true,auto:true}:{hide:true};}});
  if(result.definition)shapeFoundInnerEdges(result.definition).forEach(function(id){var k=mo.keyPrefix+'edge:'+id;if(!mo.layout[k]){mo.layout=Object.assign({},mo.layout);mo.layout[k]={hide:true,auto:true};}});
  if(mo.inchSheet)mo.layout=shapeLiteAngles(result,mo.layout,mo.keyPrefix);
  var o='<rect width="'+F.vw+'" height="'+F.vh+'" fill="#fff"/>'+shapeAnnotationDefs()+(opts.sheet||opts.screen?'':shapeTitleBlock(result,'PRODUCTION DRAWING'+(lite.label?' · '+lite.label:''),F));
  o+='<path class="shape-sheet-glass" d="'+path+'" fill="#fff" stroke="none"/>';
  o+=shapeMetricLayerSvg(result,F,null,metric,mo)+(mo.inchSheet?'':shapeGlassHatchSvg({path:path,points:disp,box:{left:Math.min.apply(null,xs),right:Math.max.apply(null,xs),top:Math.min.apply(null,ys),bottom:Math.max.apply(null,ys)}}));
  o+=shapeStepOverlaySvg({points:pts,geometry:{edges:(lite.edgeIds||[]).map(function(id){return {id:id};})}},F,{points:disp},opts.step,mo,units==='mm',opts.busy);
  if(lite.apex)o+=shapeApexOffsetSvg(F,pts,lite.edgeIds||[],units,mo,lite.notes);
  o+=shapeSlopeOutsSvg(F.outs,mo,mo.keyPrefix,F.vw)+shapeSketchNotesSvg(lite.notes,F,mo,units==='mm');
  if(result.featureGeometry)o+=shapeProductionFeaturesSvg(result,F);
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+F.vw+' '+F.vh+'" aria-label="Production Drawing">'+o+'</svg>';
}
/* Место вершины у Custom, 2D sketch и DXF — обе части, от вершины до каждого края: видно, посередине она или нет (владелец
   14.12.2026 про «домик»: «не понятно, они эквивалентные или нет»). Вершина — точка, которая одна держит свою сторону габарита
   (верх, низ, бок) и не стоит в его углу, на стыке двух прямых кромок: у дуги крайняя точка не вершина, и размер к ней ничего
   не говорит цеху. Ответ — [{side, i — номер точки, k — ось размера (0 — по ширине, 1 — по высоте), off — отступ линии}]. */
function shapeApexSides(F,pts,ids,notes){
  var n=pts.length,b=F.b,eps=1/64,out=[];if(n<3)return out;
  var straight=ids.length===n?shapeSlopeStraight(pts,ids):null;
  [['top',1,b.maxY],['bottom',1,b.minY],['left',0,b.minX],['right',0,b.maxX]].forEach(function(s){
    var c=s[1],k=1-c,lo=k?b.minY:b.minX,hi=k?b.maxY:b.maxX,at=[],i;for(i=0;i<n;i++)if(Math.abs(pts[i][c]-s[2])<eps)at.push(i);
    if(at.length!==1)return;
    var i0=at[0],p=pts[i0],prev=(i0-1+n)%n,next=(i0+1)%n,sides=[[i0,next],[prev,prev]],same=function(x,y){return Math.abs(x-y)<eps;};
    if(same(p[k],lo)||same(p[k],hi)||ids.length===n&&String(ids[i0])===String(ids[prev]))return;
    /* Вершина — стык двух косых сторон. Рядом почти ровная или отвесная — это угол: его место дают размеры сторон. */
    if(straight&&[prev,i0].some(function(e){return straight[e]&&shapeNearAxis(pts[e],pts[(e+1)%n]);}))return;
    /* То же число уже стоит: уход этого угла или размер, поставленный в 2D sketch. */
    if(sides.some(function(e){var x=pts[e[1]][k];return (same(x,lo)||same(x,hi))&&(F.outs||[]).some(function(o){return o.axis===(c?'v':'h')&&o.id===String(ids[e[0]]);});}))return;
    if((notes||[]).some(function(d){return d.k===(c?'dx':'dy')&&[[d.p,d.q],[d.q,d.p]].some(function(v){return same(v[0][0],p[0])&&same(v[0][1],p[1])&&(same(v[1][k],lo)||same(v[1][k],hi));});}))return;
    /* Размеры скатов с петлями подходят к вершине — место вершины за ними. */
    var off=34;[[i0,next],[prev,i0]].forEach(function(e){
      var A=shapeAt(F,pts[e[0]]),B=shapeAt(F,pts[e[1]]),L=Math.hypot(B[0]-A[0],B[1]-A[1])||1,m=(F.marks||[]).filter(function(q){q=shapeAt(F,q);return Math.abs((q[0]-A[0])*(B[1]-A[1])-(q[1]-A[1])*(B[0]-A[0]))/L<3;}).length;
      if(m)off=Math.max(off,(68+(m-1)*SHAPE_MARK_ROW)*Math.abs(B[k]-A[k])/L+20);});
    out.push({side:s[0],i:i0,k:k,off:off});
  });
  return out;
}
function shapeApexOffsetSvg(F,pts,ids,units,mo,notes){
  var b=F.b,eps=1/64,kp=(mo&&mo.keyPrefix)||'',fmt=function(v){return units==='mm'?shapeMetricFormat(v*SHAPE_MM_PER_INCH):shapeDrawingDim(v);};
  return shapeApexSides(F,pts,ids,notes).map(function(x){
    var k=x.k,p=pts[x.i],c=1-k,sg=x.side==='top'||x.side==='left'?-1:1,ap=shapeAt(F,p),line=ap[c]+sg*x.off,key=kp+'apex:'+x.side,lo=k?b.minY:b.minX,hi=k?b.maxY:b.maxX,
      foot=function(q,from,dash){var u=k?[from,q[1],line+sg*6,q[1]]:[q[0],from,q[0],line+sg*6];return '<line x1="'+u[0]+'" y1="'+u[1]+'" x2="'+u[2]+'" y2="'+u[3]+'" stroke="#98a2b3" stroke-width="1"'+(dash?' stroke-dasharray="4 4"':'')+'/>';},
      /* Крайняя точка — та, что ближе к вершине: пунктир к ней не идёт через стекло. */
      end=function(v){return shapeAt(F,pts.filter(function(q){return Math.abs(q[k]-v)<eps;}).sort(function(q,r){return Math.abs(q[c]-p[c])-Math.abs(r[c]-p[c]);})[0]);},
      /* Высота меньше самой цифры: число прямо, за линией, — поперёк оно закрывало соседнее (22.12.2026). */
      tiny=function(y,h,text,id){var tx=line+sg*9;return '<line x1="'+line+'" y1="'+(y-h)+'" x2="'+line+'" y2="'+(y+h)+'" stroke="#101828" stroke-width="1.15"/>'+shapeAnnItem(mo,id,shapeAnnText(tx,y+SHAPE_DIM_FONT*.35,text,{size:SHAPE_DIM_FONT,weight:700,anchor:sg>0?'start':'end'}),tx+sg*shapeSlopeWide(text,SHAPE_DIM_FONT)/2,y,{vw:mo&&mo.vw});},
      A=end(lo),B=end(hi),dim=function(u,v,text,id){return k&&Math.abs(u[1]-v[1])<24?tiny((u[1]+v[1])/2,Math.abs(u[1]-v[1])/2,text,id):k?shapeDimV(line,Math.min(u[1],v[1]),Math.max(u[1],v[1]),text,'#101828',mo,id):shapeDimH(u[0],v[0],line,text,'#101828',mo,id);};
    return foot(A,A[c],true)+foot(B,B[c],true)+foot(ap,ap[c]+sg*4)+dim(A,ap,fmt(p[k]-lo),key)+dim(ap,B,fmt(hi-p[k]),key+':right');
  }).join('');
}
/* Архитектурное обозначение стекла: три параллельных диагональных штриха
   short / long / short. Clip-path гарантирует, что знак не выйдет за контур. */
function shapeGlassHatchSvg(layer){
  if(!layer||!layer.path||(layer.points||[]).length<3)return '';
  var P=layer.points,b=layer.box,w=Math.max(1,b.right-b.left),h=Math.max(1,b.bottom-b.top);
  var cx=P.reduce(function(s,p){return s+p[0];},0)/P.length,cy=P.reduce(function(s,p){return s+p[1];},0)/P.length;
  if(typeof fabPointInPoly==='function'&&!fabPointInPoly([cx,cy],P)){cx=(b.left+b.right)/2;cy=(b.top+b.bottom)/2;}
  var unit=Math.max(16,Math.min(30,Math.min(w,h)*.07)),lens=[unit,unit*1.85,unit],g='';
  lens.forEach(function(len,i){
    var off=(i-1)*12,x=cx+off*.7071,y=cy+off*.7071,dx=len*.35355,dy=len*.35355;
    g+='<line x1="'+(x-dx)+'" y1="'+(y+dy)+'" x2="'+(x+dx)+'" y2="'+(y-dy)+'"/>';
  });
  return '<g class="shape-glass-hatch" aria-label="Glass" stroke="#667085" stroke-width="1.15" stroke-linecap="round" opacity=".72"><defs><clipPath id="shapeGlassHatchClip"><path d="'+layer.path+'"/></clipPath></defs><g clip-path="url(#shapeGlassHatchClip)">'+g+'</g></g>';
}
function shapeEdgeGroups(geo){
  var g={},order=[];(geo.edges||[]).forEach(function(e){if(!g[e.id]){g[e.id]={id:e.id,length:0,segments:[]};order.push(e.id);}g[e.id].length+=e.length||0;g[e.id].segments.push(e);});return order.map(function(id){return g[id];});
}
/* Короткая цеховая запись обработки: 45° Back Mitre · FP · Bevel 1 (Front). */
function shapeOpText(o){
  if(o.type==='Mitering')return (o.angle||45)+'° '+((o.side||'back')==='front'?'Front':'Back')+' Mitre';
  if(o.type==='Beveling')return 'Bevel '+shapeDrawingDim(inch(o.width||'1'))+' ('+((o.side||'front')==='back'?'Back':'Front')+')';
  if(o.type==='Flat Polish')return 'FP';
  if(o.type==='Rough Arris')return 'RA';
  if(o.type==='CNC Shape Polish')return 'CNC';
  if(o.type==='Lami Polish')return 'LP';
  if(o.type==='CNC Lami Polish')return 'CNC LP';
  return o.type;
}
/* Сколько рядов размеров фурнитуры и раскладки стоит у каждой стороны; base —
   где за ними встаёт длина стороны (wide — на скошенной фигуре чуть дальше). */
/* Шаг рядов размеров фурнитуры у одной стороны: число ряда не ложится на соседнюю
   линию (владелец, 03.12.2026: «число затмило линию»). */
var SHAPE_MARK_ROW=36,SHAPE_MUNTIN_ROW=28;
/* F.munLeft — столбец высот раскладки встал снаружи слева (тесно внутри; ERP решает до листа): длина левой стороны — за ним. */
function shapeEdgeSides(def,F){
  var mfg={L:0,R:0,T:0,B:0},keys={left:'L',right:'R',top:'T',bottom:'B'},mun={T:0,R:0,L:F&&F.munLeft?1:0},m=def&&def.muntin;
  ((def&&def.manufacturingItems)||[]).forEach(function(it){var k=it&&it.type!=='hole'&&!it.cutoutId&&keys[it.edge||it.edgeId&&shapeDxfItemSide(it,def)];if(k)mfg[k]=Math.min(4,mfg[k]+1);});
  /* Раскладка ставит «лесенку» накопительных размеров над стеклом (ряд на
     каждый вертикальный бар со второго) и справа (горизонтальные), шаг до
     SHAPE_MUNTIN_ROW и подпись над линией. Размер стороны — снаружи лесенки. */
  if(m&&m.enabled){mun.T=Math.max(0,(+m.verticalBars||0)-1);mun.R=Math.max(0,(+m.horizontalBars||0)-1);}
  return {mfg:mfg,mun:mun,base:function(key){var base=32;if(mfg[key])base=Math.max(base,74+(mfg[key]-1)*SHAPE_MARK_ROW);if(mun[key])base=Math.max(base,mun[key]*SHAPE_MUNTIN_ROW+31);return base;}};
}
/* Длина наклонной стороны — размером от края до края, со стрелками, у всех фигур (владелец 04.12.2026 про 2D sketch: «нет
   отображения от края до края»; 14.12.2026: «странное, нет стрелок»). Линия — вдоль стороны снаружи, число за ней; стоят петли
   или клемы — за их размерами, как у прямой стороны. a, b — концы в px, n — наружу. Ответ {off, svg} или null: сторона
   короткая, подпись скрыта или на плотном листе места нет — число вдоль стороны, как раньше. Число двигают мышью; линию — тоже,
   поперёк стороны (B1, shapeAnnSlantLine): off — где она стоит сейчас, base — её место по умолчанию. */
function shapeSlantDim(F,a,b,n,opts,key,color,mark){
  var L=Math.hypot(b[0]-a[0],b[1]-a[1]);if(L<60||shapeLayoutHidden(opts,key)||shapeLayoutHidden(opts,key+'|line'))return null;
  var u=[(b[0]-a[0])/L,(b[1]-a[1])/L],k=(F.marks||[]).filter(function(m){var q=shapeAt(F,m),x=q[0]-a[0],y=q[1]-a[1],t=x*u[0]+y*u[1];return Math.abs(x*u[1]-y*u[0])<3&&t>-3&&t<L+3;}).length;
  var off=k?68+(k-1)*SHAPE_MARK_ROW:F.plan?10:18,at=function(p,d){return [Math.round((p[0]+n[0]*d)*10)/10,Math.round((p[1]+n[1]*d)*10)/10];},p=at(a,off),q=at(b,off);
  if(k&&F.plan&&(F.blocks||[]).some(function(r){return !r.mark&&shapeSlopeSegHit(p,q,r);}))return null;
  var d=shapeAnnSlantLine(opts,key,a,b,n,off,function(v,w){return '<line x1="'+v[0]+'" y1="'+v[1]+'" x2="'+w[0]+'" y2="'+w[1]+'" stroke="'+color+'" stroke-width=".8" marker-start="url(#'+mark+')" marker-end="url(#'+mark+')"/>';},'',{gap:3,over:5,color:'#98a2b3',width:.8});
  return {off:d.off,base:off,mid:d.mid,svg:'<g class="shape-slant-dimension">'+d.svg+'</g>'};
}
function shapeEdgeLabelsSvg(result,F,layer,metricMode,layoutOpts,metricClean,ext){
  /* ext — насколько подписи сторон, размеры фурнитуры и «лесенка» раскладки
     выходят за деталь с каждой стороны: по нему общий габарит встаёт сразу
     за ними, а не на запасе в 120 px (владелец, 28.09.2026). */
  ext=ext||{};['L','R','T','B'].forEach(function(k){ext[k]=ext[k]||0;});
  var bx=layer&&layer.box;
  var track=function(cx,cy,txt,angDeg,size){if(!bx)return;
    var hl=dimPrintWide(txt).length*size*.31+3,hh=size*.62,r=(angDeg||0)*Math.PI/180,ex=Math.abs(Math.cos(r))*hl+Math.abs(Math.sin(r))*hh,ey=Math.abs(Math.sin(r))*hl+Math.abs(Math.cos(r))*hh;
    ext.L=Math.max(ext.L,bx.left-(cx-ex));ext.R=Math.max(ext.R,(cx+ex)-bx.right);ext.T=Math.max(ext.T,bx.top-(cy-ey));ext.B=Math.max(ext.B,(cy+ey)-bx.bottom);};
  /* Размеры позиций фурнитуры по кромке (петля, патч, клэмп) стоят у своей
     стороны: ряд 34 px + SHAPE_MARK_ROW на следующий, подпись ещё на 19 px наружу. Длина
     стороны — общий размер — уходит за них: крупная подпись иначе ложилась
     на их подписи (28.09.2026, кегль 18). */
  var sides=shapeEdgeSides(result.definition,F),mfgSide=sides.mfg,munRows=sides.mun,sideBase=sides.base;
  ['L','R','T','B'].forEach(function(k){if(mfgSide[k])ext[k]=Math.max(ext[k],62+(mfgSide[k]-1)*SHAPE_MARK_ROW);if(munRows[k])ext[k]=Math.max(ext[k],munRows[k]*22+25);});
  /* Габарит — за местом вершины слева и снизу (shapeApexOffsetSvg). */
  if(['custom','polygon'].indexOf(result.definition.type)>=0)shapeApexSides(F,result.points,result.geometry&&result.geometry.pointEdgeIds||[]).forEach(function(x){var k=x.side.charAt(0).toUpperCase();ext[k]=Math.max(ext[k],x.off+(x.k?26:10));});
  var orient=fabSignedArea(result.points),lanes={},out='',DP=(layer&&layer.DP)||function(p){return shapeAt(F,p);};
  /* Кромки для «стороны до угла» (shapeSharpEnds): дуга и радиус — не прямая. */
  var edgeGroups=shapeEdgeGroups(result.geometry),edgeSegs=edgeGroups.map(function(x){var s=x.segments;
    return {p:s[0].p1,q:s[s.length-1].p2,line:s.length===1&&s[0].type!=='arc'&&String(x.id).indexOf('R:')!==0};});
  edgeSegs.mids=shapeFoundMids(result.definition);
  edgeGroups.forEach(function(g,gi){
    var total=g.length/2,walk=0,seg=g.segments[0],t=.5;for(var i=0;i<g.segments.length;i++){var L=g.segments[i].length||0;if(walk+L>=total){seg=g.segments[i];t=L?(total-walk)/L:.5;break;}walk+=L;}
    var dx=seg.p2[0]-seg.p1[0],dy=seg.p2[1]-seg.p1[1],L=Math.hypot(dx,dy)||1,n=orient<0?[-dy/L,dx/L]:[dy/L,-dx/L],key=Math.abs(n[0])>Math.abs(n[1])?(n[0]>0?'R':'L'):(n[1]>0?'T':'B'),lane=lanes[key]||0;lanes[key]=lane+1;
    /* якорь берётся по отображаемым точкам, иначе подпись отрывается от усиленного края */
    var a=DP(seg.p1),b=DP(seg.p2),ax=a[0]+(b[0]-a[0])*t,ay=a[1]+(b[1]-a[1])*t;
    var ops=shapeEdgeOps(result.definition,g.id).map(shapeOpText);
    /* Smart-Shape уже подписывает длины своими цепочками. Для обычных форм
       оставляем короткую запись без символов единиц и декоративных разделителей. */
    /* Smart dimensions come from its construction chains.  The fillet adds
       enough arc samples to change how the contour is painted, but must not
       turn the separate edge-length labels back on.  Arc length is not a
       corner radius and must never be presented as one. */
    var operationsOnly=!!(layer&&layer.smart)||g.id.indexOf('R:')===0;
    /* На чертеже оставляем размер и обработку; id и буквенное имя ребра
       нужны только в редакторе, где ими выбирают сторону. */
    var named='';
    /* Почти ровная кромка — прямой размер; в тесном вырезе (напротив своя стена
       со своим размером) число лежит вдоль кромки, как у косой. */
    var near=g.segments.length===1?shapeNearAxisOf(seg.p1,seg.p2,Math.max(F.W,F.H)):'',lean=!!near&&shapeSlopeLean(seg.p1,seg.p2),length=lean?shapeNearAxisRun(seg.p1,seg.p2):g.length,
        axisEdge=!!near&&(!lean||!F.px||shapeSlopeFree(F.px,a,b,near==='h'?[0,n[1]>0?-1:1]:[n[0]>0?1:-1,0],sideBase(key)));
    /* Прямая между радиусами — до угла: число, концы размера и тонкий пунктир от конца кромки до угла (tangent в меню числа —
       прямой участок, как было). */
    var sharp=!operationsOnly&&edgeSegs[gi].line?shapeSharpEnds(edgeSegs,gi):null;
    if(sharp&&!(sharp.ext[0]||sharp.ext[1]))sharp=null;
    if(!metricMode&&!operationsOnly)shapeSharpMenu('edge:'+g.id,g.id,!!sharp,!!sharp&&shapeSharpWanted(result.definition,g.id),!!sharp&&sharp.mid);
    if(sharp&&!shapeSharpWanted(result.definition,g.id))sharp=null;
    var sa=sharp?DP(sharp.p):a,sb=sharp?DP(sharp.q):b;
    if(sharp)length=lean?shapeNearAxisRun(sharp.p,sharp.q):Math.hypot(sharp.q[0]-sharp.p[0],sharp.q[1]-sharp.p[1]);
    if(sharp&&!metricMode)out+=[[a,sa,0],[b,sb,1]].filter(function(x){return sharp.ext[x[2]];}).map(function(x){
      return '<line class="shape-sharp-ext" x1="'+x[0][0]+'" y1="'+x[0][1]+'" x2="'+x[1][0]+'" y2="'+x[1][1]+'" stroke="#98a2b3" stroke-width=".9" stroke-dasharray="7 5"/>';}).join('');
    var txt=metricMode?ops.join(' + '):(operationsOnly?ops.join(' + '):((named+shapeDrawingDim(length)).split(' ').filter(Boolean).concat(ops).join(' ')));
    if(!txt)return;
    /* Размер и обработка всегда стоят СНАРУЖИ контура. Короткая подпись
       поворачивается вдоль ребра и не отнимает место у отверстий и петель. */
    /* В метрике возле ребра уже стоит его длина в мм, и обработка кромки
       должна разойтись с ней. У ребра по оси число уносит далеко (50 и дальше),
       поэтому обработке хватает обычного места у кромки. У косого ребра число
       стоит в 23 — обработку уводим за него, иначе FP садится прямо на
       (304.80). Дорожки lane здесь не нужны: подписи и так стоят каждая у
       своего ребра, а сдвиг по дорожкам уводил их в габаритную цепочку. */
    var moveKey='inch:edge:'+g.id;
    if(!metricMode&&!operationsOnly&&axisEdge){
      /* В дюймовом режиме осевое ребро получает такую же CAD-размерную линию,
         как в метрике. Буква и длина стоят у стрелки, операция — отдельной
         короткой меткой ближе к кромке. */
      var dn=near==='h'?[0,n[1]>0?-1:1]:[n[0]>0?1:-1,0],shift=shapeAnnUiShift(layoutOpts,moveKey),outRoom=near==='v'?shapeSlopeRoom(F,g.id):0,dimOff=Math.max(18,Math.max(sideBase(key),outRoom)+lane*16+shift);
      /* Линия — по оси, у дальнего конца кромки; обработка — вдоль самой кромки. */
      var mx=(sa[0]+sb[0])/2,my=(sa[1]+sb[1])/2,fx=dn[0]?(dn[0]>0?Math.max(sa[0],sb[0]):Math.min(sa[0],sb[0])):mx,fy=dn[1]?(dn[1]>0?Math.max(sa[1],sb[1]):Math.min(sa[1],sb[1])):my,dimLead=dimOff+14,dimX=fx+dn[0]*dimLead,dimY=fy+dn[1]*dimLead,slide=F.plan&&F.plan.slide[g.id]||[0,0],lead='';
      dimX+=near==='h'?slide[0]:dn[0]*slide[1];dimY+=near==='h'?dn[1]*slide[1]:slide[0];
      if(slide[1])lead=shapeSlopeLeader([fx+dn[0]*dimOff,fy+dn[1]*dimOff],[dimX-dn[0]*8,dimY-dn[1]*8]);
      var opAng=Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI;if(opAng>90)opAng-=180;if(opAng<-90)opAng+=180;
      var dimAng=near==='h'?0:dn[0]>0?90:-90;
      var lenTx=named+shapeDrawingDim(length),lenRot='rotate('+dimAng+' '+dimX+' '+dimY+')'+shapeUpright(lenTx,dimAng,dimX,dimY),lenKey='edge:'+g.id,lenText=shapeLabelBg(dimX,dimY+6,lenTx,SHAPE_DIM_FONT,lenRot)+'<text class="shape-inch-edge-length" data-edge-id="'+shapeXml(g.id)+'" x="'+dimX+'" y="'+(dimY+6)+'" text-anchor="middle" font-size="'+SHAPE_DIM_FONT+'" font-weight="700" fill="#344054" stroke="#fff" stroke-width="4" paint-order="stroke fill" transform="'+lenRot+'">'+shapeXml(lenTx)+'</text>';
      var lenHid=shapeAnnDimHidden(layoutOpts,lenKey),lenNum=lead+shapeAnnItem(layoutOpts,lenKey,lenText,dimX,dimY,{from:[fx+dn[0]*dimOff,fy+dn[1]*dimOff],axis:'dim',vw:F.vw});
      /* Линия габарита (с числом над ней — запас 30 px) не уходит за лист: иначе её не достать мышью, а Reset — в её меню (аудит 10.12.2026, Codex №13). */
      var lineOpts=layoutOpts,lrec=layoutOpts&&layoutOpts.layout&&layoutOpts.layout[lenKey+'|line'];
      if(lrec&&F.vw>24&&F.vh>24){var lx0=fx+dn[0]*dimOff,ly0=fy+dn[1]*dimOff,ldx=+lrec.dx||0,ldy=+lrec.dy||0,cdx=dn[0]?Math.max(30-lx0,Math.min(F.vw-30-lx0,ldx)):ldx,cdy=dn[1]?Math.max(30-ly0,Math.min(F.vh-30-ly0,ldy)):ldy;
        if(cdx!==ldx||cdy!==ldy){var lmap=Object.assign({},layoutOpts.layout);lmap[lenKey+'|line']=Object.assign({},lrec,{dx:cdx,dy:cdy});lineOpts=Object.assign({},layoutOpts,{layout:lmap});}}
      var dimBody=lenHid?shapeAnnItem(layoutOpts,lenHid,lenText,dimX,dimY):'<g class="shape-inch-edge-dimension" data-edge-id="'+shapeXml(g.id)+'">'+shapeInchEdgeDimItem(lineOpts,lenKey,sa,sb,dn[0],dn[1],dimOff,'#344054',lenNum,moveKey)+'</g>';
      /* Осевая сторона во всю ширину или высоту детали уже даёт габарит:
         общий размер рядом повторял бы её («A 48» и «48»). */
      var gone=lean&&shapeLayoutHidden(layoutOpts,lenKey);
      if(near==='h'&&!gone&&Math.abs(length-F.W)<1/32)ext.fullW=true;
      if(near==='v'&&!gone&&Math.abs(length-F.H)<1/32)ext.fullH=true;
      out+=shapeAnnUiWrap(layoutOpts,moveKey,dimBody,dimX,dimY+27,F);track(dimX,dimY,named+shapeDrawingDim(length),dimAng,SHAPE_DIM_FONT);
      if(ops.length){
        var opOff=14,spot=F.plan&&F.plan.op[g.id],opX=spot?spot[0]:mx+dn[0]*opOff,opY=spot?spot[1]:my+dn[1]*opOff;
        out+=shapeAnnItem(layoutOpts,'op:'+g.id,'<text class="shape-edge-label-outside shape-edge-operation-label" data-edge-id="'+shapeXml(g.id)+'" x="'+opX+'" y="'+(opY+4.5)+'" text-anchor="middle" font-size="12" font-weight="700" fill="#344054" stroke="#fff" stroke-width="4" paint-order="stroke fill" transform="rotate('+opAng+' '+opX+' '+opY+')">'+shapeXml(ops.join(' + '))+'</text>',opX,opY,{from:[mx,my],vw:F.vw});
      }
      return;
    }
    var metricOff=axisEdge?18:(metricClean?40:52);
    var off=metricMode?metricOff:Math.max(6,20+lane*20+(operationsOnly?0:shapeAnnUiShift(layoutOpts,moveKey))),x=ax+n[0]*off,y=ay-n[1]*off,opSpot=(metricMode||operationsOnly)&&F.plan&&F.plan.op[g.id];
    var numShift=!metricMode&&!operationsOnly&&F.plan&&F.plan.num[g.id];
    if(numShift){x+=numShift[0];y+=numShift[1];}
    var rx=x,ry=y;
    if(opSpot){x=rx=opSpot[0];ry=opSpot[1];y=ry+(metricMode?3:SHAPE_DIM_FONT*.35);}
    var ang=Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI;
    if(ang>90)ang-=180;if(ang<-90)ang+=180;
    /* У параллелограмма снаружи стоит пунктир: число — посередине между кромкой и ним, не помещается — за ним. */
    if(!metricMode&&!operationsOnly&&bx&&result.definition&&result.definition.type==='parallelogram'&&!(F.outs||[]).length){
      var gap=key==='L'?ax-bx.left:key==='R'?bx.right-ax:key==='T'?ay-bx.top:bx.bottom-ay,skew=dimPrintWide(txt).length*5*Math.min(Math.abs(n[0]),Math.abs(n[1])),c=gap/2>=9.5+skew?gap/2:gap+skew+12,ra=ang*Math.PI/180;
      c+=shapeAnnUiShift(layoutOpts,moveKey);
      x=rx=ax+n[0]*c-Math.sin(ra)*SHAPE_DIM_FONT*.35;y=ry=ay-n[1]*c+Math.cos(ra)*SHAPE_DIM_FONT*.35;
    }
    var slant=!metricMode&&!operationsOnly&&g.segments.length===1&&!(result.definition&&result.definition.type==='parallelogram')&&shapeSlantDim(F,a,b,[n[0],-n[1]],layoutOpts,'edge:'+g.id,'#344054','shapeInchArrow');
    if(slant){
      var sa=ang*Math.PI/180,sc=slant.off+13+shapeAnnUiShift(layoutOpts,moveKey);
      x=rx=ax+n[0]*sc-Math.sin(sa)*SHAPE_DIM_FONT*.35+(slant.base<20&&numShift?numShift[0]:0);y=ry=ay-n[1]*sc+Math.cos(sa)*SHAPE_DIM_FONT*.35+(slant.base<20&&numShift?numShift[1]:0);
      out+=slant.svg;[a,b].forEach(function(p){track(p[0]+n[0]*slant.off,p[1]-n[1]*slant.off,'',0,SHAPE_DIM_FONT);});
    }
    var txRot='rotate('+ang+' '+rx+' '+ry+')'+shapeUpright(txt,ang,x,y-(metricMode?9:SHAPE_DIM_FONT)*.35);
    var body=(metricMode?'':shapeLabelBg(x,y,txt,SHAPE_DIM_FONT,txRot))+'<text class="shape-edge-label-outside" data-edge-id="'+shapeXml(g.id)+'" x="'+x+'" y="'+y+'" text-anchor="middle" font-size="'+(metricMode?9:SHAPE_DIM_FONT)+'" font-weight="700" fill="#344054" stroke="#fff" stroke-width="4" paint-order="stroke fill" transform="'+txRot+'">'+shapeXml(txt)+'</text>';
    /* Подпись ребра (FP, длина с обработкой) двигается мышью; старый сдвиг
       −/+ остаётся в расчёте места. */
    /* В мм подпись обработки двигается так же, своим ключом mm:op:… */
    out+=metricMode?shapeAnnItem(layoutOpts,shapeMetricKeyPrefix(layoutOpts)+'op:'+g.id,body,x,y-3,{from:[ax,ay],vw:F.vw}):shapeAnnItem(layoutOpts,(operationsOnly?'op:':'edge:')+g.id,body,x,y-SHAPE_DIM_FONT*.35,{from:slant?slant.mid:[ax,ay],away:slant?[n[0],-n[1]]:null,vw:F.vw});if(!metricMode)track(x,y-SHAPE_DIM_FONT*.35,txt,ang,SHAPE_DIM_FONT);
  });return out;
}
function shapeCutoutText(c,F){
  var inch=F.metric||F.inchMark?'″':'',say=function(f){return f(c.width)+inch+' × '+f(c.height)+inch;},size=say(frac16);
  return dimPrintSize('CUTOUT '+size,size,say);
}
function shapeProductionFeaturesSvg(result,F,ann){
  var fg=result.featureGeometry,out='',inch=F.metric||F.inchMark?'″':'';
  fg.holes.forEach(function(h,i){var at=shapeAt(F,h.center),x=at[0],y=at[1],r=Math.max(3,h.diameter/2*F.sc),right=h.center[0]<(F.b.minX+F.b.maxX)/2,lx=x+(right?55:-55),anchor=right?'start':'end';out+='<circle class="shape-feature" cx="'+x+'" cy="'+y+'" r="'+r+'" fill="#fff" stroke="#101828" stroke-width="1.5"/><line x1="'+(x+(right?r:-r))+'" y1="'+(y-r)+'" x2="'+lx+'" y2="'+(y-28-i*4)+'" stroke="#667085"/><text x="'+(lx+(right?4:-4))+'" y="'+(y-30-i*4)+'" class="shape-feature-text" text-anchor="'+anchor+'" font-size="13" fill="#101828">Ø '+shapeXml(shapeDrawingDim(h.diameter))+' · X '+shapeXml(shapeDrawingDim(h.center[0]))+' · Y '+shapeXml(shapeDrawingDim(h.center[1]))+'</text>';});
  /* Подпись окна не под его размером (владелец 11.12.2026: число 13 легло на «CUTOUT 10 × 10»): размер от центра окна идёт
     вверх (отсчёт Top или Center выше середины) — подпись под окном. В окне формы подпись — подпись раскладки: клик — ширина ×
     высота прямо на чертеже. */
  /* Вырез из файла DXF подписывает рамка Found (views/shape-found-ui): имя одно с Services. */
  fg.cutouts.filter(function(c){return !c.fromFile;}).forEach(function(c,i){var R=shapeCutoutAt(F,c),spot=F.plan&&F.plan.cut[c.id],cy=c.y+c.height/2,mid=F.b?(F.b.minY+F.b.maxY)/2:cy,
    vr=typeof shapeDimRef==='function'?shapeDimRef(result.definition,c.id,'v',''):'',up=vr?(vr==='top'||vr==='center'&&cy<mid):!!(F.b&&(cy-F.b.minY)>(F.b.maxY-cy)),
    below=!spot&&up,top=spot?[spot[0],spot[1]+8+i*3]:below?R([c.x+c.width/2,c.y]):R([c.x+c.width/2,c.y+c.height]);out+='<path class="shape-feature" d="'+shapeSvgPathAt(c.points,R)+'" fill="#fff" stroke="#101828" stroke-width="1.5"/>'+(function(){var ty=below?top[1]+18+i*3:top[1]-8-i*3,t='<text x="'+top[0]+'" y="'+ty+'" class="shape-feature-text" text-anchor="middle" font-size="13" fill="#101828">'+shapeXml(shapeCutoutText(c,F))+'</text>';
      return ann&&typeof shapeAnnItem==='function'?shapeAnnItem(ann,'cut:'+c.id,t,top[0],ty-4,{axis:'free',vw:F.vw}):t;})()+shapeCutoutRadiusSvg(c,F);});
  fg.hardware.forEach(function(h,i){if(h.invalid)return;var R=shapeRigidAt(F,h.center),c=R(h.center);out+='<path class="shape-feature" d="'+shapeSvgPathAt(h.points,R)+'" fill="#fff" stroke="#7f56d9" stroke-width="1.7"/><circle cx="'+c[0]+'" cy="'+c[1]+'" r="'+Math.max(2,h.holeDia/2*F.sc)+'" fill="#fff" stroke="#7f56d9"/><text x="'+(c[0]+12)+'" y="'+(c[1]-12-i*3)+'" class="shape-feature-text" font-size="13" fill="#6941c6">'+shapeXml(h.name)+' · '+shapeXml(h.edgeId)+'</text>';});
  /* Штамп — только надпись: рамки вокруг нет (владелец, 25.11.2026: «штампу
     не нужна обводка»). Белая подложка без линии прячет контур под буквами. */
  fg.stamps.forEach(function(s){var at=shapeAt(F,s.point),x=at[0],y=at[1],spec=shapeStampDrawingSpec(s.source);out+='<g class="shape-temper-stamp" data-stamp-id="'+shapeXml(s.id)+'"><rect x="'+(x-spec.w/2)+'" y="'+(y-spec.h/2)+'" width="'+spec.w+'" height="'+spec.h+'" rx="2" fill="#fff" stroke="none"/><text x="'+x+'" y="'+(y+spec.font*.4)+'" text-anchor="middle" font-size="'+spec.font+'" font-weight="700" fill="#101828">'+shapeXml(s.text)+'</text></g>';});
  var sealed=(fg.sandblasts||[]).filter(function(s){return s.type==='mirrorsealant';}),edges=sealed.length?shapeResultEdges(result):[];
  sealed.forEach(function(s){out+=shapeEdgeSealantSvg(F,s.source,edges);});
  (fg.sandblasts||[]).forEach(function(s){var at=shapeAt(F,s.point),x=at[0],y=at[1],spec=shapeSandblastDrawingSpec(s.source,F.W*F.sc,edges);out+='<g class="shape-sandblast-mark" data-sandblast-id="'+shapeXml(s.id)+'"><rect x="'+(x-spec.w/2)+'" y="'+(y-spec.h/2)+'" width="'+spec.w+'" height="'+spec.h+'" rx="2" fill="#fff" stroke="#087e8b" stroke-width="1"/>'+shapeMarkTextSvg(spec,x,y,' fill="#075e68"')+'</g>';});return out;
}
/* The radius is a feature of the finished contour, not the length of its
   sampled arc.  Place one R callout at the displayed arc for every fillet. */
/* Радиус углов выреза — выноской «R 4» от середины дуги верхнего правого угла
   наружу, как у скруглённого угла стекла (владелец, 26.11.2026: «задал
   радиус, а на чертеже его не видно»). Углы выреза одинаковые — подпись одна. */
function shapeCutoutRadiusSpot(c,F){
  var r=+c.cornerRadius,k=Math.SQRT1_2;if(!(r>0))return null;
  return {at:shapeCutoutAt(F,c)([c.x+c.width-r+r*k,c.y+c.height-r+r*k]),text:'R '+shapeDrawingDim(r)+(F.metric?'″':'')};
}
function shapeCutoutRadiusSvg(c,F){
  var R=shapeCutoutRadiusSpot(c,F);if(!R)return '';
  var px=R.at[0],py=R.at[1];
  return '<g class="shape-cutout-radius" data-cutout-radius="'+shapeXml(c.id)+'"><line class="shape-feature" x1="'+px+'" y1="'+py+'" x2="'+(px+16)+'" y2="'+(py-16)+'" stroke="#344054" stroke-width="1"/>'+
    '<text x="'+(px+19)+'" y="'+(py-19)+'" class="shape-feature-text" font-size="13" font-weight="700" fill="#101828">'+shapeXml(R.text)+'</text></g>';
}
function shapeRadiusCalloutsSvg(result,L,opts){
  var meta=result.geometry&&result.geometry.radiusMeta||{},edges=result.geometry&&result.geometry.edges||[],out='',box=L.box,cx=(box.left+box.right)/2,cy=(box.top+box.bottom)/2;
  Object.keys(meta).forEach(function(id){
    var arc=edges.filter(function(e){return e.id===id;}),m=meta[id];if(!arc.length)return;
    var e=arc[Math.floor(arc.length/2)],a=L.DP(e.p1),b=L.DP(e.p2),px=(a[0]+b[0])/2,py=(a[1]+b[1])/2,dx=px-cx,dy=py-cy,len=Math.hypot(dx,dy)||1;
    var tx=px+dx/len*43,ty=py+dy/len*43,label='R '+shapeDrawingDim(m.r);
    /* The lower-left Smart corner also carries the short bottom-skew note.
       Give the radius its own space below that note and its white halo. */
    if(L.smart&&px<cx&&py>cy){tx-=18;ty+=18;}
    /* Отодвинутое R тянет выноску за собой: от дуги к новому месту. */
    var rKey='radius:'+id,moved=shapeLayoutMoved(opts,rKey);
    out+='<g class="shape-radius-callout" data-radius-vertex="'+shapeXml(m.vertexId)+'">'+(moved||shapeLayoutHidden(opts,rKey)?'':'<line x1="'+px+'" y1="'+py+'" x2="'+(tx-dx/len*8)+'" y2="'+(ty-dy/len*8)+'" stroke="#344054" stroke-width="1"/>')+shapeAnnItem(opts,rKey,shapeAnnText(tx,ty-4,label,{size:SHAPE_NOTE_FONT,weight:700,halo:4}),tx,ty-10,{from:moved?[px,py]:null})+'</g>';
  });
  return out;
}
/* Надпись работы на теле стекла — вариант A владельца (22.12.2026: «отображение текста убогое, тяжело читаемое»): первая строка — работа и
   поверхность, 15, жирно; вторая — покрытие Sandblast, 12; тонкая рамка. Не помещается на узкое стекло — уменьшается вместе с рамкой.
   Множитель Text size — руками, поверх. */
function shapePointMarkLines(f,edges){
  var t=shapePlainObject(f).type,at=(shapeMarkSurface(f)?' ':' · ')+shapeSandblastFace(f).toUpperCase();
  if(t==='mirrorbacker')return ['MIRROR BACKER','BACK SIDE'];
  if(t==='mirrorsealant')return ['EDGE SEALANT',shapeSealantSides(f,edges).text.toUpperCase()];
  return ['SANDBLAST'+at,shapeSandblastCoverage(f)==='pattern'?'PATTERN':'FULL COVERED'];
}
/* Герметик зеркала — полосой по выбранным сторонам: его кладут по краям, а не там, где стоит надпись (владелец, 22.12.2026). */
function shapeEdgeSealantSvg(F,f,edges){
  var d=shapeSealantSides(f,edges).on.map(function(s){
    var pts=[];s.segments.forEach(function(e){(e.points||[e.p1,e.p2]).forEach(function(p,i){if(i||!pts.length)pts.push(p);});});
    return 'M'+pts.map(function(p){return shapeAt(F,p).join(' ');}).join('L');
  }).join('');
  return '<path class="shape-edge-sealant" d="'+d+'" fill="none" stroke="#101828" stroke-opacity=".4" stroke-width="9" stroke-linejoin="round" stroke-linecap="square" pointer-events="none"/>';
}
function shapeMarkTextSvg(spec,x,y,attrs){
  var at=y-spec.h/2+3*spec.fit;
  return spec.lines.map(function(line,i){at+=spec.sizes[i];var out='<text x="'+x+'" y="'+(Math.round(at*10)/10)+'" text-anchor="middle" font-size="'+spec.sizes[i]+'" font-weight="'+(i?400:700)+'"'+(attrs||'')+'>'+shapeXml(line)+'</text>';at+=4*spec.fit;return out;}).join('');
}
function shapeStampDrawingSpec(f){
  var k=shapeMarkTextScale(f),font=9*k,w=Math.max(62,Math.min(164*k,(String(shapeStampText(f)||'').length*6+18)*k));
  return {w:Math.round(w*10)/10,h:Math.round((font+11)*10)/10,font:Math.round(font*10)/10};
}
function shapeSandblastDrawingSpec(f,glassPixelWidth,edges){
  var lines=shapePointMarkLines(f,edges),k=shapeMarkTextScale(f),base=[15,12],round=function(v){return Math.round(v*10)/10;};
  var w=Math.max.apply(null,lines.map(function(t,i){return t.length*base[i]*.67;}))+16,h=lines.reduce(function(sum,t,i){return sum+base[i]+4;},0)+8;
  var room=Math.max(44,(+glassPixelWidth||0)*.9),fit=Math.min(1,room/w)*k;
  return {lines:lines,sizes:lines.map(function(t,i){return round(base[i]*fit);}),font:round(base[0]*fit),w:round(w*fit),h:round(h*fit),fit:fit,scale:k};
}
function shapeTitleBlock(result,kind,F){
  /* У формы из файла пресета нет: в шапке «DXF» (или «2D sketch»), а не «RECT / Rectangle», с
     которого форма начиналась. Имя файла — данные клиента, оно в панели слева. Номер фигуры, ревизия и площадь
     чертёжнику не нужны (владелец, 09.12.2026); площадь — в полосе Net area под чертежом. */
  var d=result.definition,p=shapePresetInfo(d.type),dxf=typeof shapeIsDxfSource==='function'&&shapeIsDxfSource(d);
  var kindText=dxf?shapeSourceName(d):p.code+' / '+p.label;
  return '<g font-family="Arial,sans-serif"><text x="24" y="28" font-size="19" font-weight="700" fill="#101828">'+shapeXml(kind)+'</text><text x="24" y="50" font-size="12" fill="#475467">'+shapeXml(d.name||'(unnamed)')+' · '+shapeXml(kindText)+'</text></g>';
}
/* Рамка листа одного стекла с планом мест — одна на перерисовку. Её просят сам лист
   (shapeLiteSheetSvg) и накладка меток экрана (дважды): без памяти план строился трижды,
   и у фигуры 2D sketch с размерами Size щелчок по подписи стоял 0,2–0,3 с на слабом ПК
   (аудит 04.12.2026). Память живёт до конца текущей задачи браузера: между её вызовами
   ничего не меняется; ключ — контур, единицы, размеры 2D sketch и сама фигура. Каждый
   берёт свою копию: подписи, вставая, дописывают занятые места. */
var shapeLiteFrames=null;
function shapeLiteFrame(result,opts){
  var lite=opts.lite,key=null;
  try{key=JSON.stringify([lite.points,lite.edgeIds||[],lite.units,lite.notes||[],!!lite.stepped,lite.index,!!opts.busy,result&&result.definition||null]);}catch(e){}
  if(key&&shapeLiteFrames&&shapeLiteFrames[key])return shapeFrameCopy(shapeLiteFrames[key]);
  var F=shapeProductionDrawingFrame({points:lite.points,definition:result&&result.definition,geometry:{pointEdgeIds:lite.edgeIds||[]}},{sheetLite:true,dxf:lite.index==='dxf',units:lite.units,notes:lite.notes,stepped:lite.stepped,busy:opts.busy,anglesKey:(lite.units==='mm'?'mm':'in')+':lite'+lite.index+':'});
  if(key){
    if(!shapeLiteFrames){shapeLiteFrames={};Promise.resolve().then(function(){shapeLiteFrames=null;});}
    shapeLiteFrames[key]=shapeFrameCopy(F);
  }
  return F;
}
/* Копия рамки: свои списки занятых мест и свой план, общие только неизменные точки. */
function shapeFrameCopy(F){
  var c=Object.assign({},F);
  Object.keys(c).forEach(function(k){if(Array.isArray(c[k]))c[k]=c[k].slice();});
  if(F.plan){c.plan={};Object.keys(F.plan).forEach(function(k){var v=F.plan[k];c.plan[k]=Array.isArray(v)?v.slice():v&&typeof v==='object'?Object.assign({},v):v;});}
  return c;
}
/* Производственный чертёж. Контур берётся из слоя аннотаций: скошенные края
   показываются с усиленным уклоном, чтобы читались в цеху, но ВСЕ подписанные
   размеры остаются истинными. Раскрой (shapeCuttingSvg) усиления не использует. */
function shapeProductionDrawingFrame(result,opts){
  opts=opts||{};
  /* Лист одного стекла — рамка по его контуру (shapeLiteSheetSvg). */
  if(opts.lite&&opts.lite.points&&opts.lite.points.length>=3)return shapeLiteFrame(result,opts);
  var metric=opts.metric?shapeMetricAnnotations(result,opts.metric):null;
  var framePoints=(result.points||[]).slice();
  if(metric)metric.vertices.forEach(function(v){framePoints.push(v.point);});
  var pT=(shapeAnnNeedsOverhead(result)?210:150)+(+opts.padT||0),pB=170+(+opts.padB||0),pL=170+(+opts.padL||0),pR=190+(+opts.padR||0);
  /* Лист в мм: габарит ширины (мм и дюймы под ним) — над лесенкой раскладки, не на ней и не под шапкой листа. */
  var munDef=result&&result.definition&&result.definition.muntin;if((metric||opts.units==='mm')&&munDef&&munDef.enabled&&(+munDef.verticalBars||0)>1)pT+=60;
  /* Скос (shape/slope): рамка вмещает и увеличенный контур, а габариты F.b,
     F.W, F.H остаются настоящими. Одно для всех фигур, Smart тоже (14.12.2026). */
  var smart=shapeIsSmartResult(result),points=result.points||[],geo=result.geometry||{},ids=geo.pointEdgeIds||(geo.edges||[]).map(function(e){return e.id;}),
      disp=shapeSlopeDisplay(points,ids,!!(metric||opts.units==='mm')),trueB=fabEdgeBounds(framePoints);
  if(disp)framePoints=framePoints.concat(disp);
  var pb=fabEdgeBounds(framePoints),pw=Math.max(.001,pb.maxX-pb.minX),ph=Math.max(.001,pb.maxY-pb.minY),ar=pw/ph;
  /* Экран и печать используют один кадр. Печатный лист масштабирует готовый
     SVG целиком, поэтому ручная расстановка не сжимается повторно. */
  var LONG=SHAPE_SLOPE_LONG,SHORT=260;
  var aw=ar>=1?LONG:Math.max(SHORT,LONG*ar),ah=ar>=1?Math.max(SHORT,LONG/ar):LONG;
  var F=shapeDrawingFrame(framePoints,{vw:Math.round(aw+pL+pR),vh:Math.round(ah+pT+pB),pL:pL,pR:pR,pT:pT,pB:pB});F.munLeft=!!opts.munLeft;
  if(disp){
    F.b=trueB;F.W=Math.max(.001,trueB.maxX-trueB.minX);F.H=Math.max(.001,trueB.maxY-trueB.minY);
    F.x0=F.X(trueB.minX);F.y0=F.Y(trueB.maxY);F.dw=F.W*F.sc;F.dh=F.H*F.sc;
    shapeSlopeFrame(F,points,disp.map(function(p){return [F.X(p[0]),F.Y(p[1])];}));
  }
  F.metric=metric;F.marks=opts.busy&&opts.busy.marks||[];
  /* Уходы — у всех, у кого нет своей подписи разницы. */
  var def=result.definition||{},own=opts.metric&&opts.metric.points?opts.metric:null,mm=metric||opts.units==='mm',pts=own?own.points:points,eids=own?own.edgeIds:ids,
      ctx={def:def,result:result,mm:!!mm,smart:smart&&!mm,clean:!!opts.sheetLite||SHAPE_METRIC_CLEAN_TYPES.indexOf(def.type)>=0,busy:opts.busy,notes:opts.notes};
  F.outs=[];
  ctx.lite=!!opts.sheetLite;ctx.dxf=!!opts.dxf;ctx.stepped=!!opts.stepped;F.inchMark=!!mm;ctx.noOuts=!F.px&&!opts.sheetLite&&['raked','parallelogram','triangle'].indexOf(def.type)>=0;ctx.angles=opts.anglesKey||null;
  if(eids&&eids.length===pts.length)shapeSlopePlan(pts,eids,F,mm?shapeMmText:shapeDrawingDim,own?null:geo,ctx);
  /* Размеры фурнитуры или уход за ними отодвинули габарит — поле листа с этой
     стороны шире, иначе он не помещается (shapeSlopePads). */
  if(opts.padL==null){
    var pad=eids&&eids.length===pts.length?shapeSlopePads(pts,eids,F,ctx):{L:0,R:0,T:0,B:0};
    F.outs.forEach(function(o){var k=o.box.x<o.a[0]&&o.axis==='v'?'L':'R';if(o.room>80)pad[k]=Math.max(pad[k],Math.ceil(o.room-70));});
    if(pad.L||pad.R||pad.T||pad.B)return shapeProductionDrawingFrame(result,Object.assign({},opts,{padL:pad.L,padR:pad.R,padT:pad.T,padB:pad.B}));
  }
  return F;
}
function shapeIsSmartResult(result){var s=result&&result.line&&result.line.shape;return !!(s&&s.type==='smart');}
function shapeProductionSvg(result,opts){
  /* Лист одного стекла рисуется по его контуру — у DXF-формы тоже. */
  if(result&&opts&&opts.lite&&opts.lite.points&&opts.lite.points.length>=3)return shapeLiteSheetSvg(result,opts);
  if(!result||!result.valid)return '<svg viewBox="0 0 960 780"><text x="480" y="390" text-anchor="middle" fill="#b42318">Invalid Shape</text></svg>';
  opts=opts||{};
  /* Вид сверху получает отдельное верхнее поле; выбранный лайт тоже входит в
     рамку, чтобы его метрический контур не обрезался собственной формой. */
  var F=shapeProductionDrawingFrame(result,opts);
  /* Лист печати несёт СВОЮ шапку и свою подпись внизу: заголовок и сноска
     внутри чертежа стали бы вторым набором тех же сведений. */
  var sheet=!!opts.sheet,ann=Object.assign({},opts.annotation||{},{mono:sheet||!!opts.mono});
  /* Ручная раскладка подписей приходит из самой формы — печать, станции и
     другой компьютер видят то же, что редактор. */
  if(!ann.layout)ann.layout=(result.definition&&result.definition.drawingLayout)||{};ann.vw=F.vw;ann.plan=F;
  var L=shapeAnnotationLayer(result,F,null,ann);
  var o='<rect width="'+F.vw+'" height="'+F.vh+'" fill="#fff"/>'+shapeAnnotationDefs()+(sheet||opts.screen?'':shapeTitleBlock(result,'PRODUCTION DRAWING',F));
  /* Белое поле и цветные рёбра — производственная договорённость чертежа:
     цвет опознаёт ребро, поэтому подписи несут только обработку. */
  o+=L.contour?('<path class="shape-sheet-glass" d="'+L.path+'" fill="#fff" stroke="none"/>'+L.contour)
             :('<path class="shape-sheet-glass" d="'+L.path+'" fill="#f9fafb" stroke="#101828" stroke-width="2"/>');
  /* Метрический режим — отдельный чистый лист, а не два чертежа друг поверх
     друга. Полные дюймовые цепочки скрываем, оставляя компактные значения;
     отверстия и прочие производственные
     обозначения ниже остаются в исходных единицах согласно спецификации. */
  if(!F.metric)o+=L.annotations;
  var metricClean=SHAPE_METRIC_CLEAN_TYPES.indexOf(result.definition.type)>=0;
  /* Опции мм-слоя: та же раскладка формы, что у дюймов, но свои ключи. */
  var metricOpts=F.metric?Object.assign({keyPrefix:'mm:'},opts.metric,{sheet:sheet,screen:!!opts.screen,cleanParallelogram:metricClean,vw:F.vw,plan:F}):null;
  if(metricOpts&&!metricOpts.layout)metricOpts.layout=ann.layout;
  if(F.metric)o+=shapeMetricLayerSvg(result,F,L,F.metric,metricOpts)+shapeGlassHatchSvg(L);
  o+=shapeStepOverlaySvg(result,F,L,opts.step,metricOpts||ann,!!F.metric,opts.busy);
  o+=shapeParallelogramOosSvg(result,F,L,metricOpts||ann,!!F.metric);
  o+=shapeRakedDifferenceSvg(result,F,L,metricOpts||ann,!!F.metric);
  o+=shapeTriangleOffsetSvg(result,F,L,metricOpts||ann,!!F.metric);
  if(['custom','polygon'].indexOf(result.definition.type)>=0)o+=shapeApexOffsetSvg(F,result.points,(result.geometry&&result.geometry.pointEdgeIds)||[],F.metric?'mm':'in',metricOpts||ann);
  o+=shapeSlopeOutsSvg(F.outs,metricOpts||ann,F.metric?shapeMetricKeyPrefix(metricOpts):'',F.vw);
  /* Габаритная пара нужна только там, где нет цепочек по сторонам. У Smart-Shape
     каждая сторона уже расписана по участкам, и общий размер вставал вторым
     числом рядом с той же цепочкой: снизу читалось «48» и тут же «48″», слева
     «1/4 + 36» и тут же «36 1/4″». Эталон общий габарит на чертеже не рисует
     вовсе — он читается из карточек Finished и Cut size под чертежом. */
  var edgeExt={},edgeSvg=shapeEdgeLabelsSvg(result,F,L,!!F.metric,metricOpts||ann,metricClean,edgeExt);
  if(!L.smart&&result.definition.type!=='rectangle'&&!F.metric){
    var annOpts=ann,wKey='inch:overall:width',hKey='inch:overall:height';
    /* Габарит — сразу за подписями сторон этой стороны (подпись ширины стоит
       над линией, между деталью и линией; подпись высоты — снаружи линии).
       Раньше 118 и 128 px запаса: деталь на листе выходила мелкой. */
    var pair=shapeDrawingDim(F.W).indexOf(DIM_ALT)>=0?16:0; /* «in + mm» — две строки между деталью и линией */
    var wy=L.box.bottom+Math.max(34,edgeExt.B+36)+pair+shapeAnnUiShift(annOpts,wKey),hx=L.box.left-Math.max(24,edgeExt.L+14)-pair-shapeAnnUiShift(annOpts,hKey);
    if(!edgeExt.fullW)o+=shapeAnnUiWrap(annOpts,wKey,shapeDimH(L.box.left,L.box.right,wy,shapeDrawingDim(F.W),null,annOpts,'overall:width'),(L.box.left+L.box.right)/2,wy+28,F);
    if(!edgeExt.fullH)o+=shapeAnnUiWrap(annOpts,hKey,shapeDimV(hx,L.box.top,L.box.bottom,shapeDrawingDim(F.H),null,annOpts,'overall:height'),hx-58,(L.box.top+L.box.bottom)/2,F);
  }
  /* Feature callouts go down first; edgework labels remain the top layer and
     can never be hidden by a centered Sandblast note. */
  /* Metric detail already owns its R-in-mm callout. */
  o+=shapeProductionFeaturesSvg(result,F,F.metric?null:ann)+edgeSvg+(F.metric?'':shapeRadiusCalloutsSvg(result,L,ann));
  if(!sheet)o+='<text x="24" y="'+(F.vh-16)+'" font-size="10" fill="#667085">'+(F.metric?'Finished dimensions in mm and inches · feature callouts in inches':'Finished geometry · dimensions in inches · skew shown exaggerated for readability, printed dimensions are true')+'</text>';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+F.vw+' '+F.vh+'" aria-label="Production Drawing">'+o+'</svg>';
}
/* ---------- Safety Border overlay ----------
   Рисуется ВДОЛЬ той кромки, которая его получила: видно, от какой стороны и
   на сколько отступает раскрой. Общая рамка вокруг детали этого не показывала.
   Сегменты одной кромки сшиваются в одну ломаную — у круга контур
   тесселирован сотнями отрезков, и рисовать их по отдельности незачем. */
function shapeBorderZone(c){
  var brd=c&&c.safetyBorder,fp=c&&c.footprint;
  if(!brd||!brd.applies||!fp||!fp.pad)return null;
  var b=fabEdgeBounds(c.points||[]),p=fp.pad;
  return {b:b,pad:p,x0:b.minX-(p.left||0),x1:b.maxX+(p.right||0),y0:b.minY-(p.bottom||0),y1:b.maxY+(p.top||0)};
}
function shapeBorderFramePoints(c){
  var z=shapeBorderZone(c);
  return z?[[z.x0,z.y0],[z.x1,z.y0],[z.x1,z.y1],[z.x0,z.y1]]:[];
}
function shapeBorderOverlaySvg(c,X,Y){
  var z=shapeBorderZone(c);if(!z)return '';
  var col='#f79009',o='',cx=(z.b.minX+z.b.maxX)/2,cy=(z.b.minY+z.b.maxY)/2;
  var seg=function(x1,y1,x2,y2){return '<line x1="'+x1.toFixed(2)+'" y1="'+y1.toFixed(2)+'" x2="'+x2.toFixed(2)+'" y2="'+y2.toFixed(2)+'" stroke="'+col+'" stroke-width="1"/>';};
  var txt=function(x,y,s2,a){return '<text x="'+x.toFixed(2)+'" y="'+y.toFixed(2)+'" text-anchor="'+a+'" font-size="10" font-weight="700" fill="'+col+'">'+shapeXml(s2)+'</text>';};
  o+='<rect x="'+X(z.x0).toFixed(2)+'" y="'+Y(z.y1).toFixed(2)+'" width="'+(X(z.x1)-X(z.x0)).toFixed(2)+'" height="'+(Y(z.y0)-Y(z.y1)).toFixed(2)+'" fill="none" stroke="'+col+'" stroke-width="1.4" stroke-dasharray="8 5"/>';
  if(z.pad.left>0)o+=seg(X(z.x0),Y(cy),X(z.b.minX),Y(cy))+txt((X(z.x0)+X(z.b.minX))/2,Y(cy)-5,shapeDrawingDim(z.pad.left),'middle');
  if(z.pad.right>0)o+=seg(X(z.b.maxX),Y(cy),X(z.x1),Y(cy))+txt((X(z.b.maxX)+X(z.x1))/2,Y(cy)-5,shapeDrawingDim(z.pad.right),'middle');
  if(z.pad.top>0)o+=seg(X(cx),Y(z.b.maxY),X(cx),Y(z.y1))+txt(X(cx)+5,(Y(z.b.maxY)+Y(z.y1))/2+3,shapeDrawingDim(z.pad.top),'start');
  if(z.pad.bottom>0)o+=seg(X(cx),Y(z.b.minY),X(cx),Y(z.y0))+txt(X(cx)+5,(Y(z.b.minY)+Y(z.y0))/2+3,shapeDrawingDim(z.pad.bottom),'start');
  return o+txt(X(z.x1),Y(z.y1)-6,'SAFETY BORDER','end');
}
function shapeCuttingSvg(result){
  if(!result||!result.valid||!result.cutting.valid)return '<svg viewBox="0 0 960 700"><text x="480" y="350" text-anchor="middle" fill="#b42318">'+shapeXml(result&&result.cutting&&result.cutting.error||'Invalid Cutting Geometry')+'</text></svg>';
  var c=result.cutting,cb=fabEdgeBounds(c.points),cw=Math.max(.001,cb.maxX-cb.minX),ch=Math.max(.001,cb.maxY-cb.minY),car=cw/ch;
  var cL=620,cS=250,caw=car>=1?cL:Math.max(cS,cL*car),cah=car>=1?Math.max(cS,cL/car):cL;
  var F=shapeDrawingFrame(c.points.concat(shapeBorderFramePoints(c)),{vw:Math.round(caw+330),vh:Math.round(cah+220),pL:150,pR:180,pT:95,pB:125});
  var o='<rect width="'+F.vw+'" height="'+F.vh+'" fill="#fff"/>'+shapeTitleBlock(result,'CUTTING SHAPE',F);
  o+='<path d="'+shapeSvgPath(c.finishedPoints,F.X,F.Y)+'" fill="none" stroke="#98a2b3" stroke-width="1" stroke-dasharray="7 6"/><path d="'+shapeSvgPath(c.points,F.X,F.Y)+'" fill="none" stroke="#101828" stroke-width="2.2"/>';
  c.holes.forEach(function(h){o+='<circle cx="'+F.X(h.center[0])+'" cy="'+F.Y(h.center[1])+'" r="'+Math.max(2,h.diameter/2*F.sc)+'" fill="none" stroke="#101828" stroke-width="1.5"/>';});
  c.cutouts.forEach(function(x){o+='<path d="'+shapeSvgPath(x.points,F.X,F.Y)+'" fill="none" stroke="#101828" stroke-width="1.5"/>';});
  c.hardware.forEach(function(h){o+='<path d="'+shapeSvgPath(h.points,F.X,F.Y)+'" fill="none" stroke="#101828" stroke-width="1.5"/><circle cx="'+F.X(h.hole.center[0])+'" cy="'+F.Y(h.hole.center[1])+'" r="'+Math.max(2,h.hole.diameter/2*F.sc)+'" fill="none" stroke="#101828"/>';});
  /* Safety Border — оранжевый пунктир: зона, в которую раскрой не имеет права
     положить соседнюю деталь или подвести край листа. Сам контур реза внутри
     неё не меняется. */
  o+=shapeBorderOverlaySvg(c,F.X,F.Y);
  /* Размер реза — по самому резу: линия тянулась по рамке вместе с бордером, «50» стояло на 51 1/2″ (14.12.2026). */
  o+=shapeDimH(F.X(cb.minX),F.X(cb.maxX),F.y0+F.dh+58,shapeDrawingDim(c.width));o+=shapeDimV(F.x0-62,F.Y(cb.maxY),F.Y(cb.minY),shapeDrawingDim(c.height));
  o+='<g font-size="10" fill="#667085"><text x="24" y="'+(F.vh-50)+'">Solid = cutting contour · dashed = finished contour · orange = safety border (nesting clearance, never cut)</text><text x="24" y="'+(F.vh-32)+'">Generic geometry tolerance '+shapeXml(c.toleranceIn.toFixed(4))+' in · verify machine-specific postprocessor before production</text></g>';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+F.vw+' '+F.vh+'" aria-label="Cutting Shape">'+o+'</svg>';
}
