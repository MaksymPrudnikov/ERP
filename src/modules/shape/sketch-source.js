/* =====================================================================
   shape/sketch-source
   2D sketch в фигуре: контур чертежа для реза, сам чертёж для правки,
   перенос обработки кромок и фурнитуры при правке чертежа.
   IN : чертёж ShapeSketch (shape/sketch-engine), нормализация источника
        (shape/schema), раскладка дуги (shape/dxf-import)
   OUT: shapeIsSketch, shapeSourceName, shapeNormalizeSketch, shapeSketchPreview,
        shapeSketchEdgeMap, shapeSketchMoveEdges

   Контур фигуры из чертежа хранится так же, как у DXF: точный, дуга — одна
   кромка (source.preview). Сам чертёж — source.sketch, keys — какой линии
   чертежа принадлежит каждая кромка. В отпечаток ревизии чертёж не входит:
   подпись отодвинули — геометрия та же.
   ===================================================================== */
const SHAPE_SKETCH_NAME='2D sketch';
function shapeIsSketch(def){return !!(shapeIsDxfSource(def)&&def.source.sketch);}
function shapeSourceName(def){return shapeIsSketch(def)?SHAPE_SKETCH_NAME:'DXF';}
function shapeSketchNum(v){var n=+v;return isFinite(n)?n:0;}
/* Размеры места отверстия (shape/sketch-holes): не больше двух (справочных — до шести), только известные поля. */
function shapeSketchHoleDims(raw,max){return (Array.isArray(raw)?raw:[]).filter(function(d){return d&&/^[ephmc]$/.test(d.t)&&/^[nxysa]$/.test(d.w)&&(d.t==='c'||shapeSketchId(d.r))&&isFinite(+d.v)&&+d.v>=0&&+d.v<1e5&&(d.w!=='a'||shapeSketchId(d.a));}).slice(0,max||2).map(function(d){var o={t:d.t,r:d.t==='c'?'':String(d.r),w:d.w,v:+d.v,g:+d.g<0?-1:1};if(d.w==='a')o.a=String(d.a);return o;});}
function shapeSketchId(v){return /^[a-z]\d{1,6}$/.test(String(v))?String(v):'';}
/* Чертёж из базы или файла: только известные поля, битые ссылки уходят. */
function shapeNormalizeSketch(raw){
  raw=shapePlainObject(raw);if(!Array.isArray(raw.P)||!Array.isArray(raw.E)||raw.P.length<2||raw.P.length>1000||raw.E.length>1000)return null;
  var out=JSON.parse(JSON.stringify({P:raw.P,E:raw.E,D:Array.isArray(raw.D)?raw.D:[],V:shapePlainObject(raw.V),n:Math.max(1,Math.floor(shapeSketchNum(raw.n)))}));
  if(Array.isArray(raw.R))out.R=JSON.parse(JSON.stringify(raw.R));
  if(raw.L&&typeof raw.L==='object')out.L=JSON.parse(JSON.stringify(raw.L));
  if(raw.X===1)out.X=1;
  if(raw.u==='mm')out.u='mm';
  /* Отверстия чертежа (инструмент Hole, 17.12.2026): центр в координатах чертежа и Ø в дюймах. */
  var holes=(Array.isArray(raw.H)?raw.H:[]).filter(function(h){return h&&shapeSketchId(h.id)&&isFinite(+h.x)&&isFinite(+h.y)&&+h.d>0&&+h.d<100;}).slice(0,200).map(function(h){var o={id:String(h.id),x:+h.x,y:+h.y,d:+h.d},ds=shapeSketchHoleDims(h.dims),rs=shapeSketchHoleDims((Array.isArray(h.refs)?h.refs:[]).map(function(d){return Object.assign({v:0},d);}),6).map(function(d){delete d.v;delete d.g;return d;});if(ds.length)o.dims=ds;if(rs.length)o.refs=rs;return o;});
  if(holes.length)out.H=holes;
  var angles=shapePlainObject(raw.A);if(Object.keys(angles).length)out.A=JSON.parse(JSON.stringify(angles));
  var pts={},sides={};
  out.P=out.P.filter(function(p){if(!p||!shapeSketchId(p.id)||!isFinite(+p.x)||!isFinite(+p.y)||pts[p.id])return false;return pts[p.id]=true;});
  out.E=out.E.filter(function(e){
    if(!e||!shapeSketchId(e.id)||!pts[e.a]||!pts[e.b]||sides[e.id]||['line','arc','spl'].indexOf(e.t)<0||(e.via||[]).some(function(i){return !pts[i];}))return false;
    return sides[e.id]=true;
  });
  var known=function(d){return d&&typeof d.k==='string'&&(!d.e||sides[d.e])&&(!d.f||sides[d.f])&&(!d.p||pts[d.p])&&(!d.q||pts[d.q])&&(!d.w||pts[d.w]);};
  out.D=out.D.filter(function(d){return known(d)&&isFinite(+d.v);});
  if(out.R)out.R=out.R.filter(known);
  Object.keys(out.V).forEach(function(k){if(!pts[k])delete out.V[k];});
  Object.keys(out.A||{}).forEach(function(k){if(!pts[k])delete out.A[k];else out.A[k]=out.A[k]?1:0;});
  /* Полукруг — две точки и две стороны, замкнутый сплайн — одна сторона. */
  return out.P.length>=2&&out.E.length>=1?out:null;
}

/* Точки куска стороны: дуга — по стрелке прогиба раскладки DXF, сплайн —
   шагом около 1/4″. */
function shapeSketchPiecePoints(s,o){
  var g=ShapeSketch.geo(s,o.e);
  if(g.t==='line')return [g.at(o.t0),g.at(o.t1)];
  if(g.t==='arc'){
    var pts=shapeDxfArcPoints(g.cx,g.cy,g.R,g.t0+g.sw*o.t0,g.sw*(o.t1-o.t0));
    pts[0]=g.at(o.t0);pts[pts.length-1]=g.at(o.t1);return pts;
  }
  var L=0,i,n=96,a=g.at(o.t0),b;for(i=1;i<=n;i++){b=g.at(o.t0+(o.t1-o.t0)*i/n);L+=Math.hypot(b[0]-a[0],b[1]-a[1]);a=b;}
  var N=Math.max(24,Math.min(400,Math.ceil(L*4))),out=[];for(i=0;i<=N;i++)out.push(g.at(o.t0+(o.t1-o.t0)*i/N));
  return out;
}
/* Кромки контура по порядку обхода: сторона целиком, радиус и срез угла —
   своя кромка. key: сторона (второй кусок той же стороны — с номером), угол
   — 'c:' и точка. */
function shapeSketchEdges(s){
  var loop=ShapeSketch.loop(s);if(!loop)return null;
  var corner=loop.map(function(o,i){return ShapeSketch.corner(s,loop[(i-1+loop.length)%loop.length],o);}),seen={},out=[];
  loop.forEach(function(o,i){
    var pts=shapeSketchPiecePoints(s,o),c=corner[i],d=corner[(i+1)%loop.length];
    if(c){out.push({key:'c:'+o.from,kind:c.pts.length>2?'arc':'line',pts:c.pts});pts[0]=c.pts[c.pts.length-1];}
    if(d)pts[pts.length-1]=d.pts[0];
    seen[o.e.id]=(seen[o.e.id]||0)+1;
    if(Math.hypot(pts[pts.length-1][0]-pts[0][0],pts[pts.length-1][1]-pts[0][1])>1e-7||pts.length>2)out.push({key:o.e.id+(seen[o.e.id]>1?'.'+seen[o.e.id]:''),kind:o.e.t==='line'?'line':'arc',pts:pts});
  });
  return out;
}
/* Контур чертежа в виде предпросмотра DXF. {ok, preview, keys} | {ok:false, error} */
function shapeSketchPreview(s){
  var edges=shapeSketchEdges(s);if(!edges)return {ok:false,error:'The outline is not closed.'};
  var points=[],segments=[],keys=[];
  edges.forEach(function(e){
    segments.push({at:points.length,kind:e.kind});keys.push(e.key);
    /* Экстремум дуги, попавший на её конец, второй раз не ставится: кромка нулевой длины рез не проходит. */
    var last=e.pts[e.pts.length-1],far=function(a,b){return Math.hypot(a[0]-b[0],a[1]-b[1])>1e-5;};
    for(var j=0;j<e.pts.length-1;j++)if(!j||far(e.pts[j],points[points.length-1])&&far(e.pts[j],last))points.push(e.pts[j]);
  });
  if(points.length>SHAPE_DXF_PREVIEW_MAX_POINTS)return {ok:false,error:'The outline has too many points.'};
  var b=fabEdgeBounds(points);
  points=points.map(function(p){return [shapeDxfCoord(p[0]-b.minX),shapeDxfCoord(p[1]-b.minY)];});
  if(points.length<3||fabPolySelfIntersects(points))return {ok:false,error:'The outline crosses itself.'};
  if(Math.abs(fabSignedArea(points))<1e-8)return {ok:false,error:'The outline encloses no area.'};
  var k=fabEdgeBounds(points),w16=Math.floor((k.maxX-k.minX)*16+0.5+1e-7),h16=Math.floor((k.maxY-k.minY)*16+0.5+1e-7);
  if(!(w16>0&&h16>0))return {ok:false,error:'Width and Height must be greater than zero.'};
  return {ok:true,preview:{units:'in',points:points,width16:w16,height16:h16,segments:segments},keys:keys,origin:[b.minX,b.minY]};
}
/* Старая кромка → новая по линии чертежа: {seg1:'seg2', …}; пропавшей нет. */
function shapeSketchEdgeMap(oldKeys,newKeys){
  var map={};(oldKeys||[]).forEach(function(k,i){var j=(newKeys||[]).indexOf(k);if(j>=0)map['seg'+(i+1)]='seg'+(j+1);});
  return map;
}
/* Обработка, припуски, бордер и фурнитура остаются на своей линии, даже
   когда номера кромок сдвинулись. Возвращает, сколько меток и кромок
   потеряли линию. */
function shapeSketchMoveEdges(def,map){
  var lost=0,keyed=function(o){
    if(!o||typeof o!=='object')return o;var out={};
    Object.keys(o).forEach(function(id){if(!/^seg\d+$/i.test(id)){out[id]=o[id];return;}if(map[id])out[map[id]]=o[id];else lost++;});
    return out;
  };
  ['edgeOps','edgeAllowances','safetyBorderEdges'].forEach(function(k){if(def[k])def[k]=keyed(def[k]);});
  Object.keys(def.lites||{}).forEach(function(l){var spec=def.lites[l];['inset','edgeOps','edgeAllowances'].forEach(function(k){if(spec&&spec[k])spec[k]=keyed(spec[k]);});});
  /* Место подписи на чертеже — тоже у своей кромки. */
  if(def.drawingLayout){
    var layout={};Object.keys(def.drawingLayout).forEach(function(k){var gone=false,key=k.replace(/seg\d+/g,function(id){if(!map[id])gone=true;return map[id];});if(!gone)layout[key]=def.drawingLayout[k];});
    def.drawingLayout=layout;
  }
  if(def.edgeClean){def.edgeClean=def.edgeClean.map(function(id){return /^seg\d+$/i.test(id)?map[id]:id;}).filter(Boolean);if(!def.edgeClean.length)delete def.edgeClean;}
  /* Герметик зеркала — на своих сторонах: номера сдвинулись, и он переезжал на соседнюю дугу (аудит 28.12.2026, №7). Всех его сторон больше
     нет — метка уходит: пустой список значил бы «все стороны». */
  if(Array.isArray(def.features))def.features=def.features.filter(function(f){
    if(!f||!Array.isArray(f.edges)||!f.edges.length)return true;
    var on=f.edges.map(function(id){if(!/^seg\d+$/i.test(id))return id;if(!map[id])lost++;return map[id];}).filter(Boolean);
    f.edges=on;return on.length>0;
  });
  def.manufacturingItems=(def.manufacturingItems||[]).filter(function(item){
    if(!item.edgeId)return true;if(!map[item.edgeId]){lost++;return false;}
    item.edgeId=map[item.edgeId];return true;
  });
  return lost;
}
