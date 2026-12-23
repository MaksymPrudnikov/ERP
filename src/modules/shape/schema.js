/* =====================================================================
   shape/schema · schema-v2
   Нормализация определения Shape. Старый Smart-Shape остаётся совместимым.
   IN : сырое определение фигуры (из заказа, DXF, старого Smart-Shape);
        shape/model, shape/presets, shape/features
   OUT: normalizeShapeDef, shapeNormalizeSource, shapeIsDxfSource,
        SHAPE_EDGE_OPS, shapeHoleCount, shapeHoleIsRow, shapeHoleIsTriple, shapeNormalizeDrawStyle, метки поверхности — для всех shape/* и Sales
   ===================================================================== */

/* Лами-операции стоят в КОНЦЕ: индекс операции уходит в обработчик чекбокса и
   в сохранённые формы, поэтому вставка в середину сдвинула бы и то, и другое.
   Словарь ОДИН на все виды кромки — импорт (storage.validateImportedState)
   сверяет типы именно по нему, и отдельный список лами-операций уронил бы
   загрузку файла с уже проставленной лами-полировкой. */
var SHAPE_EDGE_OPS=['Rough Arris','Flat Polish','CNC Shape Polish','Mitering','Beveling','Lami Polish','CNC Lami Polish'];
/* Полировка склеенной кромки: делается ПОСЛЕ ламинации и только на ламинате.
   Прямая идёт на обычном полировочном станке (его настраивают под толщину
   пакета и направление), фигурная — на ЧПУ. */
var SHAPE_LAMI_ONLY_OPS=['Lami Polish','CNC Lami Polish'];
function shapeIsLamiOnlyOp(type){return SHAPE_LAMI_ONLY_OPS.indexOf(type)>=0;}
/* Короткий ярлык колонки — по ТИПУ, а не по позиции. Позиционные массивы
   ярлыков лежали в двух экранах, и любой список операций, отличный от полного,
   молча сдвигал подписи: под «Flat» оказывалась галочка другой операции. */
var SHAPE_EDGE_OP_SHORT={'Rough Arris':'Rough','Flat Polish':'Flat','CNC Shape Polish':'CNC','Mitering':'Miter','Beveling':'Bevel','Lami Polish':'LamiP','CNC Lami Polish':'CNC Lami'};
function shapeEdgeOpShort(type){return SHAPE_EDGE_OP_SHORT[type]||String(type||'');}
var SHAPE_FEATURE_TYPES=['hole','cutout','radius','hardware','stamp','sandblast','mirrorbacker','mirrorsealant'];
/* Метки на теле стекла: штамп, пескоструй и две зеркальные позиции. Все они
   ставятся точкой в центр стекла, двигаются заданием расстояния от кромки и
   печатаются подписью в две строки. Признак один общий, потому что проверка
   `type==='stamp'||type==='sandblast'` стояла в семи местах, и третья метка
   означала бы семь одинаковых правок — а четвёртая ещё семь. */
var SHAPE_POINT_MARK_TYPES=['stamp','sandblast','mirrorbacker','mirrorsealant'];
function shapeIsPointMark(f){return SHAPE_POINT_MARK_TYPES.indexOf(shapePlainObject(f).type)>=0;}
/* Размер подписи правится руками: владелец 10 сентября 2026 — «я бы хотел
   увеличивать и уменьшать текст мануально». Хранится МНОЖИТЕЛЕМ, а не готовым
   кеглем: базовый размер выводится из ширины стекла на листе, и множитель
   переживает и смену масштаба чертежа, и смену размеров детали. */
function shapeMarkTextScale(f){
  var v=+shapePlainObject(f).textScale;
  if(!isFinite(v)||v<=0)return 1;
  return Math.max(.6,Math.min(3,Math.round(v*100)/100));
}
/* Зеркальные позиции (владелец, 22.12.2026): подложку клеят только на заднюю
   сторону зеркала, на отражающую — никогда, поэтому сторону не спрашивают;
   герметик идёт только по краям — чтобы вода не попала под напыление. */
function shapeMirrorSide(){return 'back';}
/* Подпись и ключ начисления для меток на теле стекла. Держим их рядом со
   схемой, а не в экране: по ним считается счёт, и второй разбор в другом месте
   уже однажды разошёлся с первым. */
function shapeSurfaceMarkLabel(f,edges){
  var t=shapePlainObject(f).type,sides=t==='mirrorsealant'&&edges?shapeSealantSides(f,edges):null;
  if(sides&&!sides.all)return shapeMirrorServiceLabel(f)+' · '+sides.text;
  if(t==='sandblast')return shapeSandblastServiceLabel(f);
  if(t==='mirrorbacker'||t==='mirrorsealant')return shapeMirrorServiceLabel(f);
  return '';
}
function shapeSurfaceMarkChargeKey(f){
  var t=shapePlainObject(f).type;
  if(t==='sandblast')return 'feature:sandblast:'+shapeSandblastCoverage(f)+':'+shapeSandblastSide(f);
  if(t==='mirrorbacker')return 'feature:mirrorbacker:'+shapeMirrorSide(f);
  return 'feature:'+t;
}
/* Стороны герметика (владелец, 22.12.2026: «вдруг заказчик попросит только по ширине, или высоте, или только по низу»):
   f.edges — id выбранных сторон, пусто — все. Сторона зовётся словом (буквы на чертеже не печатают); две стороны с одним словом —
   с длиной. Выбранных сторон у фигуры больше нет — снова все. */
function shapeSealantSides(f,edges){
  var groups=shapeEdgeGroups({edges:edges||[]}),X=[],Y=[],seen={};
  groups.forEach(function(g){g.segments.forEach(function(e){(e.points||[e.p1,e.p2]).forEach(function(p){X.push(p[0]);Y.push(p[1]);});});});
  var cx=(Math.min.apply(null,X)+Math.max.apply(null,X))/2,cy=(Math.min.apply(null,Y)+Math.max.apply(null,Y))/2;
  var sides=groups.map(function(g){
    var a=g.segments[0].p1,b=g.segments[g.segments.length-1].p2,wide=Math.abs(b[0]-a[0])>=Math.abs(b[1]-a[1]);
    var name=wide?((a[1]+b[1])/2>cy?'Top':'Bottom'):((a[0]+b[0])/2>cx?'Right':'Left');seen[name]=(seen[name]||0)+1;
    return {id:g.id,length:g.length,along:wide?'w':'h',name:name,segments:g.segments};
  });
  sides.forEach(function(s){if(seen[s.name]>1)s.name+=' '+shapeDrawingDim(s.length);});
  var want=shapePlainObject(f).edges||[],on=sides.filter(function(s){return want.indexOf(s.id)>=0;}),all=!on.length||on.length===sides.length;
  if(all)on=sides;
  return {all:all,sides:sides,on:on,length:on.reduce(function(n,s){return n+s.length;},0),text:all?'All edges':on.length>4?on.length+' edges':on.map(function(s){return s.name;}).join(' + ')};
}
/* Стороны контура из расчёта; у фигуры из файла — её физические кромки. */
function shapeResultEdges(result){
  var own=result&&result.geometry&&result.geometry.edges;return own&&own.length?own:result&&result.definition?shapeDxfPhysicalEdges(result.definition):[];
}
function shapeMirrorServiceLabel(f){
  return shapePlainObject(f).type==='mirrorsealant'
    ? 'Mirror Edge Sealant'
    : 'Mirror Safety Backer';
}
/* A stamp is a free annotation on the production drawing. The selected text is
   intentionally short: it must remain readable inside the glass contour. Keep
   accepting older/custom text so saved revisions never lose their marking. */
var SHAPE_STAMP_TYPES=['Temp Stamp','HS Stamp','Lami Stamp','OWN Stamp'];
function shapeStampType(f){
  f=shapePlainObject(f);var explicit=shapeTextValue(f.stampType,''),text=shapeTextValue(f.text,'');
  if(SHAPE_STAMP_TYPES.indexOf(explicit)>=0)return explicit;
  return SHAPE_STAMP_TYPES.indexOf(text)>=0?text:(text?'OWN Stamp':SHAPE_STAMP_TYPES[0]);
}
function shapeStampText(f){
  var type=shapeStampType(f),text=shapeTextValue(shapePlainObject(f).text,'');
  return type==='OWN Stamp'?(text||'OWN Stamp'):type;
}
function shapeSandblastCoverage(f){return shapePlainObject(f).coverage==='pattern'?'pattern':'full';}
function shapeSandblastSide(f){return shapePlainObject(f).side==='back'?'back':'front';}
/* Поверхность стекла #1–#6 ставит заказ (erp/sales/mark-surface); у фигуры без заказа её нет — остаётся сторона. */
function shapeMarkSurface(f){
  f=shapePlainObject(f);var n=Math.floor(+f.surface);if(!(n>=1&&n<=6))return 0;
  return f.type==='mirrorbacker'?n+n%2:n; /* задняя сторона стекла — #2, #4, #6 */
}
function shapeSandblastFace(f){var n=shapeMarkSurface(f);return n?'#'+n:shapeSandblastSide(f)==='back'?'Back':'Front';}
function shapeSandblastServiceLabel(f){return 'Sandblast · '+(shapeSandblastCoverage(f)==='pattern'?'Pattern':'Full covered')+' · '+shapeSandblastFace(f);}
function shapeNewEntityId(prefix){
  if(typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function')return prefix+crypto.randomUUID();
  return prefix+Date.now().toString(36)+Math.random().toString(36).slice(2,10);
}
function shapePlainObject(x){return x&&typeof x==='object'&&!Array.isArray(x)?x:{};}
function shapeTextValue(v,d){return String(v==null?(d==null?'':d):v);}
/* Номер элемента: свой — как есть, новый — только когда его нет. Раньше
   новый создавался на каждой нормализации и выбрасывался: Finance на базе
   3 мес. тратил на это треть экрана (задание «База», П2). */
function shapeIdValue(v,prefix){return v==null?shapeNewEntityId(prefix):String(v);}
/* Угол митры — любое число больше 0° и меньше 90°, до десятой градуса
   (владелец 27.11.2026: «от 10 до 45… вдруг можно выше 45», «до десятой —
   23.1»). Пределы цеха (10°–45°) — в карточке работы Mitering, это вопрос
   при Save, а не правило фигуры. Не число — null. */
function shapeMiterAngle(v){var n=Math.round(+v*10)/10;return v!==''&&v!=null&&isFinite(n)&&n>0&&n<90?n:null;}
function shapeNormalizeOp(op){
  op=shapePlainObject(op);var type=SHAPE_EDGE_OPS.indexOf(op.type)>=0?op.type:null;if(!type)return null;
  var out={id:shapeIdValue(op.id,'eo-'),type:type};
  /* Сторона обработки — производственный параметр, а не оформление:
     Front Mitre оставляет длинной ЛИЦЕВУЮ грань и подрезает тыльную,
     Back Mitre — наоборот. От неё зависит вид сверху и тип машинной линии. */
  if(type==='Mitering'){out.angle=shapeMiterAngle(op.angle)||45;out.side=op.side==='front'?'front':'back';}
  if(type==='Beveling'){out.width=shapeTextValue(op.width,'1');out.side=op.side==='back'?'back':'front';}
  return out;
}
function shapeNormalizeFeature(f){
  f=shapePlainObject(f);var type=SHAPE_FEATURE_TYPES.indexOf(f.type)>=0?f.type:'hole';
  var out={id:shapeIdValue(f.id,'sf-'),type:type};
  if(type==='hole')Object.assign(out,{diameter:shapeTextValue(f.diameter,'1/2'),x:shapeTextValue(f.x,'3'),y:shapeTextValue(f.y,'3'),minEdge:shapeTextValue(f.minEdge,'1/2')});
  if(type==='cutout')Object.assign(out,{width:shapeTextValue(f.width,'4'),height:shapeTextValue(f.height,'4'),x:shapeTextValue(f.x,'8'),y:shapeTextValue(f.y,'8'),cornerRadius:shapeTextValue(f.cornerRadius,'0')});
  if(type==='radius')Object.assign(out,{vertexId:shapeTextValue(f.vertexId,''),radius:shapeTextValue(f.radius,'1/2')});
  if(type==='hardware')Object.assign(out,{name:shapeTextValue(f.name,'Custom Hardware'),edgeId:shapeTextValue(f.edgeId,''),distance:shapeTextValue(f.distance,'12'),inset:shapeTextValue(f.inset,'0'),prepWidth:shapeTextValue(f.prepWidth,'2'),prepHeight:shapeTextValue(f.prepHeight,'2'),holeDia:shapeTextValue(f.holeDia,'1/2')});
  if(type==='stamp'){
    var stampType=shapeStampType(f),stampText=stampType==='OWN Stamp'?shapeTextValue(f.text,''):stampType;
    Object.assign(out,{x:shapeTextValue(f.x,'3'),y:shapeTextValue(f.y,'1'),stampType:stampType,text:stampText});
  }
  if(type==='sandblast')Object.assign(out,{x:shapeTextValue(f.x,'3'),y:shapeTextValue(f.y,'1'),coverage:shapeSandblastCoverage(f),side:shapeSandblastSide(f)},shapeMarkSurface(f)?{surface:shapeMarkSurface(f)}:{});
  if(type==='mirrorbacker')Object.assign(out,{x:shapeTextValue(f.x,'3'),y:shapeTextValue(f.y,'1'),side:shapeMirrorSide(f)},shapeMarkSurface(f)?{surface:shapeMarkSurface(f)}:{});
  if(type==='mirrorsealant')Object.assign(out,{x:shapeTextValue(f.x,'3'),y:shapeTextValue(f.y,'1')},shapeMarkSurface(f)?{surface:shapeMarkSurface(f)}:{},Array.isArray(f.edges)&&f.edges.length?{edges:f.edges.map(String)}:{});
  if(shapeIsPointMark(out))out.textScale=shapeMarkTextScale(f);
  return out;
}
function shapeNormalizePolygon(raw){
  if(!Array.isArray(raw)||raw.length<3)return [{id:'PV1',x:'0',y:'0'},{id:'PV2',x:'0',y:'36'},{id:'PV3',x:'48',y:'36'},{id:'PV4',x:'48',y:'0'}];
  var seen=Object.create(null);return raw.map(function(v,i){v=shapePlainObject(v);var id=shapeTextValue(v.id,'PV'+(i+1));if(seen[id])id='PV'+(i+1);seen[id]=true;return {id:id,x:shapeTextValue(v.x,'0'),y:shapeTextValue(v.y,'0')};});
}
function shapeDxfCoord(v){var n=+v;return isFinite(n)?Math.round(n*1000000)/1000000:NaN;}
/* segments — где начинается каждая физическая кромка (линия, дуга, сплайн
   файла): дуга разложена на много точек, но кромка у неё одна. Старый
   импорт без segments — каждая точка своя кромка; ключ пишется только когда
   он есть, иначе сдвинулись бы отпечатки всех сохранённых DXF. */
const SHAPE_DXF_PREVIEW_MAX_POINTS=4096;
function shapeNormalizeDxfSegments(raw,n){
  if(!Array.isArray(raw)||!raw.length||!(n>=3))return null;
  var out=[];
  for(var i=0;i<raw.length;i++){
    var s=shapePlainObject(raw[i]),at=Math.floor(+s.at);
    if(!isFinite(at)||at<0||at>=n||(out.length?at<=out[out.length-1].at:at!==0))return null;
    out.push({at:at,kind:s.kind==='arc'?'arc':'line'});
  }
  return out;
}
function shapeNormalizeDxfPreview(raw){
  raw=shapePlainObject(raw);var pts=Array.isArray(raw.points)?raw.points:[],clean=[];
  if(pts.length>=3&&pts.length<=SHAPE_DXF_PREVIEW_MAX_POINTS)for(var i=0;i<pts.length;i++){
    var p=Array.isArray(pts[i])?pts[i]:[],x=shapeDxfCoord(p[0]),y=shapeDxfCoord(p[1]);if(!isFinite(x)||!isFinite(y)){clean=[];break;}clean.push([x,y]);
  }
  var width16=Math.max(0,Math.floor(+raw.width16||0)),height16=Math.max(0,Math.floor(+raw.height16||0));
  var out={units:raw.units==='in'?'in':'',points:clean,width16:width16,height16:height16},segments=shapeNormalizeDxfSegments(raw.segments,clean.length);
  if(segments)out.segments=segments;
  /* Вырезы внутри стекла — часть контура файла: в его координатах, точно (владелец, 22.12.2026). */
  var cuts=(Array.isArray(raw.cutouts)?raw.cutouts:[]).map(function(c){return (Array.isArray(c)?c:[]).map(function(p){return [shapeDxfCoord((p||[])[0]),shapeDxfCoord((p||[])[1])];});}).filter(function(c){return c.length>=3&&c.every(function(p){return isFinite(p[0])&&isFinite(p[1]);});});
  if(cuts.length)out.cutouts=cuts;
  return out;
}
function shapeNormalizeSource(raw){
  raw=shapePlainObject(raw);var kind=raw.kind==='dxf'?'dxf':'drawn',out={kind:kind,fileName:kind==='dxf'?shapeTextValue(raw.fileName,''):'',fileSize:kind==='dxf'?Math.max(0,Math.floor(+raw.fileSize||0)):0,uploadedAt:kind==='dxf'?shapeTextValue(raw.uploadedAt,''):'',note:shapeTextValue(raw.note,'')};
  if(kind==='dxf'){
    out.preview=shapeNormalizeDxfPreview(raw.preview);
    var sketch=raw.sketch?shapeNormalizeSketch(raw.sketch):null;
    if(sketch){out.sketch=sketch;out.keys=(Array.isArray(raw.keys)?raw.keys:[]).map(function(k){return shapeTextValue(k,'').slice(0,24);});}
    /* Фигура, положенная кромкой на X (shape/lay-edge). Пишется только когда есть. */
    var lay=raw.lay&&out.preview&&Array.isArray(out.preview.points)?shapeLayNormalize(raw.lay,out.preview.points.length):null;if(lay)out.lay=lay;
  }
  return out;
}
function shapeIsDxfSource(def){return !!(def&&def.source&&def.source.kind==='dxf');}

/* Manufacturing marks are annotations tied to a Shape revision.
   They do NOT modify cutting geometry or the original DXF. Services and pricing
   are derived from these marks elsewhere; the Shape stores only what/where. */
/* Вид метки — ОТКРЫТЫЙ список. Справочник фурнитуры живёт в базе, а не
   в коде: владелец добавляет пивоты и прочее сам, без правки кода.
   Закрытый список здесь означал бы тихую потерю данных: старая нормализация
   отдавала 'hole' на любой незнакомый тип, и патч на кромке при первой же
   загрузке становился бы отверстием в нулевой точке. Проверка идёт по формату кода. */
const SHAPE_MI_TYPE_RE=/^[a-z][a-z0-9_-]{0,23}$/;
function shapeManufacturingItemType(v){var t=shapeTextValue(v,'').trim().toLowerCase();return SHAPE_MI_TYPE_RE.test(t)?t:'hole';}
/* Ряд отверстий (A5 плана 15.12, заметка 88697): row — N центров по оси с шагом spacing, как пара, только их больше.
   Пара — тоже ряд из двух; тройка «Г» остаётся тройкой. */
var SHAPE_HOLE_ROW_MAX=24;
function shapeHoleIsRowRaw(item){return !!item&&item.row===true;}
function shapeHoleCount(item){var n=item&&+item.count;if(shapeHoleIsRowRaw(item))return isFinite(n)?Math.max(2,Math.min(SHAPE_HOLE_ROW_MAX,Math.round(n))):2;return n===2||n===3?n:1;}
function shapeHoleIsRow(item){return shapeHoleIsRowRaw(item)||shapeHoleCount(item)===2;}
function shapeHoleIsTriple(item){return !shapeHoleIsRowRaw(item)&&shapeHoleCount(item)===3;}
function shapeHoleAxis(item){return item&&item.axis==='vertical'?'vertical':'horizontal';}
function shapeHoleSpacing(item){var p=fabParseDimStrict(item&&item.spacing);return p.ok?Math.round(p.v*16)/16:NaN;}
function shapeHoleTripleVSpacing(item){var p=fabParseDimStrict(item&&item.verticalSpacing);return p.ok?Math.round(p.v*16)/16:NaN;}
function shapeHoleTripleHSpacing(item){var p=fabParseDimStrict(item&&item.horizontalSpacing);return p.ok?Math.round(p.v*16)/16:NaN;}
function shapeHoleTripleDirection(item){return item&&item.horizontalDirection==='left'?'left':'right';}
function shapeHoleCenters(item){
  var x=+item.x||0,y=+item.y||0,count=shapeHoleCount(item),out=[[x,y]];if(count===1)return out;
  if(shapeHoleIsRow(item)){var spacing=shapeHoleSpacing(item),v=shapeHoleAxis(item)==='vertical';if(!isFinite(spacing))spacing=0;
    for(var i=1;i<count;i++)out.push(v?[x,y+spacing*i]:[x+spacing*i,y]);return out;}
  var vs=shapeHoleTripleVSpacing(item),hs=shapeHoleTripleHSpacing(item);if(!isFinite(vs))vs=0;if(!isFinite(hs))hs=0;
  out.push([x,y+vs]);out.push([x+(shapeHoleTripleDirection(item)==='left'?-hs:hs),y+vs]);return out;
}
/* Порог ручного сверла. Владелец 11 сентября 2026: «сделай 1 3/4 на дрил, всё
   после 1 3/4 на CNC» — свёрл крупнее в цеху просто нет.

   Правило живёт ОДНОЙ функцией, потому что до этого оно стояло двумя разными
   проверками и они расходились: у отверстий-фич порог был 1.5, а у отверстий,
   размещённых оператором, порога не было вовсе — крупное отверстие молча
   уезжало на сверловку, которой оно не по силам. */
var SHAPE_HAND_DRILL_MAX=1.75;
function shapeHoleIsHandDrilled(diameter){
  var d=+diameter;
  return isFinite(d)&&d>=.375&&d<=SHAPE_HAND_DRILL_MAX;
}
function shapeHoleStationClass(diameter){return shapeHoleIsHandDrilled(diameter)?'DRILLING':'CNC';}
/* Диаметр приходит ЯВНО: без него функция не может отличить сверловку от ЧПУ,
   а «по умолчанию сверловка» — это ровно тот молчаливый ответ, который уже
   один раз отправил крупное отверстие не на ту станцию. */
function shapeHoleOperation(item,diameter){
  var count=shapeHoleCount(item),name=shapeHoleIsHandDrilled(diameter)?'Drill Hole':'Machine Hole';
  return count>1?name+' × '+count:name;
}
function shapeHoleRequirementParams(item,diameter){
  var count=shapeHoleCount(item),out={diameter:diameter,count:count,centers:shapeHoleCenters(item)};
  if(shapeHoleIsRow(item)){out.spacing=shapeHoleSpacing(item);out.axis=shapeHoleAxis(item);if(shapeHoleIsRowRaw(item))out.row=true;}
  else if(count===3){out.verticalSpacing=shapeHoleTripleVSpacing(item);out.horizontalSpacing=shapeHoleTripleHSpacing(item);out.horizontalDirection=shapeHoleTripleDirection(item);}
  return out;
}
/* Номера кромок по углам фигуры (без дуг радиусов). Колено Smart — два отрезка с одним номером: второй — «A#2». */
function shapeVertexEdgeKeys(vertices){
  var n=Object.create(null);
  return (vertices||[]).map(function(v,i){var id=String(v&&v.outEdge||'E'+(i+1));n[id]=(n[id]||0)+1;return n[id]>1?id+'#'+n[id]:id;});
}
function shapeNormalizeManufacturingItem(raw){
  raw=shapePlainObject(raw);var type=shapeManufacturingItemType(raw.type);
  var out={id:shapeIdValue(raw.id,'mi-'),type:type,note:shapeTextValue(raw.note,'')};
  if(type==='hole'){
    var x=shapeDxfCoord(raw.x),y=shapeDxfCoord(raw.y);if(!isFinite(x))x=0;if(!isFinite(y))y=0;
    /* Отверстие из DXF стоит ТОЧНО там, где в файле (владелец, 16.10:
       загрузка DXF идентична файлу; у ламината отверстия плит должны
       совпасть). Поставленное руками — по сетке 1/16″, как раньше. */
    var fromFile=raw.fromFile===true,exact=!fromFile&&raw.exact===true;
    /* exact — отверстие, повёрнутое вместе с фигурой (shape/lay-edge): стоит там, где было на стекле, не по сетке. */
    out.x=fromFile||exact?x:Math.round(x*16)/16;out.y=fromFile||exact?y:Math.round(y*16)/16;out.diameter=shapeTextValue(raw.diameter,'1/2');
    if(fromFile)out.fromFile=true;if(exact)out.exact=true;
    /* ask — круг файла клиента, который человек ещё не подтвердил рамкой Found in the drawing (владелец, 23.12.2026: «да, всё
       вместе»): на чертеже и в DXF он стоит, в счёт и в маршрут не идёт. Пишется только когда есть. */
    if(fromFile&&raw.ask===true)out.ask=true;
    var pickRef=function(v){return typeof v==='string'&&/^[ec]\d+$/.test(v);};
    out.hRef=raw.hRef==='right'||raw.hRef==='center'||pickRef(raw.hRef)?raw.hRef:'left';out.vRef=raw.vRef==='top'||raw.vRef==='center'||pickRef(raw.vRef)?raw.vRef:'bottom';
    var count=shapeHoleCount(raw);
    if(shapeHoleIsRowRaw(raw)){var rs=shapeHoleSpacing(raw);out.count=count;out.row=true;out.spacing=isFinite(rs)&&rs>0?rs:2;out.axis=shapeHoleAxis(raw);}
    else if(count===2){var spacing=shapeHoleSpacing(raw);out.count=2;out.spacing=isFinite(spacing)&&spacing>0?spacing:2;out.axis=shapeHoleAxis(raw);}
    else if(count===3){var vs=shapeHoleTripleVSpacing(raw),hs=shapeHoleTripleHSpacing(raw);out.count=3;out.verticalSpacing=isFinite(vs)&&vs>0?vs:2;out.horizontalSpacing=isFinite(hs)&&hs>0?hs:2;out.horizontalDirection=shapeHoleTripleDirection(raw);}
  }else{
    var edges=['left','right','bottom','top'],edge=edges.indexOf(raw.edge)>=0?raw.edge:'left',distance=shapeDxfCoord(raw.distance);
    if(!isFinite(distance)||distance<0)distance=0;out.edge=edge;out.distance=Math.round(distance*16)/16;
    /* Модель фурнитуры: id справочника и ИМЯ снимком. Имя не украшение —
       по нему человек в цеху находит свой шаблон, а справочник могли
       переименовать уже после того, как заказ приняли. Пустой id при
       заполненном имени = «своя модель», вписанная руками.
       Оба поля пишутся ТОЛЬКО когда заполнены: отпечаток ревизии считается
       по JSON меток, и пустые ключи сдвинули бы его у всех старых фигур —
       привязанная раскладка Muntin решила бы, что геометрия изменилась. */
    var modelId=shapeTextValue(raw.modelId,'').trim().slice(0,64),model=shapeTextValue(raw.model,'').trim().slice(0,60);
    if(modelId)out.modelId=modelId;
    if(model)out.model=model;
    /* На краю внутреннего выреза (27.11.2026): id выреза, край — его сторона,
       расстояние — от его угла. Пишется только когда есть. */
    var cutoutId=shapeTextValue(raw.cutoutId,'').trim().slice(0,64);if(cutoutId)out.cutoutId=cutoutId;
    /* Кромка не из четырёх крайних (внутренняя у L, второй скат; владелец 14.12.2026): onEdge — её номер в фигуре
       (shapeVertexEdgeKeys), edge — куда она смотрит. Пишется только когда есть. */
    var onEdge=shapeTextValue(raw.onEdge,'').trim().slice(0,64);if(onEdge&&!cutoutId)out.onEdge=onEdge;
    /* Вырез модели снимком (09.12.2026): числа на момент выбора, правка — только этого заказа. Пишется только когда есть. */
    var hwCut=typeof shapeHwCutNormalize==='function'?shapeHwCutNormalize(raw.cut,true):null;if(hwCut)out.cut=hwCut;
    /* Числа модели на момент постановки (libCut) и её короткое имя (modelShort) — снимком: правка модели в библиотеке и
       переименование не трогают поставленную метку и её чертёж (аудит 10.12.2026). */
    var hwLib=typeof shapeHwCutNormalize==='function'?shapeHwCutNormalize(raw.libCut,true):null;if(hwLib)out.libCut=hwLib;
    var modelShort=shapeTextValue(raw.modelShort,'').trim().slice(0,40);if(modelShort)out.modelShort=modelShort;
    /* На чертеже — имя модели (по умолчанию) или размеры выреза: ширина, глубина, R, Ø (11.12.2026). */
    if(raw.onDrawing==='sizes')out.onDrawing='sizes';
  }
  return out;
}
/* ---------- Оформление размерных цепочек ----------
   Как размер ПОКАЗАН на чертеже: от какого края меряем, отодвинут ли он от
   детали, показан ли вообще. Это не геометрия и не производственный факт,
   поэтому оно живёт отдельной картой `dims` на уровне фигуры, а не внутри
   элемента, и НЕ входит в отпечаток ревизии (см. shapeFingerprint): решение
   «этот размер мешает, убери его с листа» не должно выглядеть как новая
   геометрия и поднимать тревогу у привязанной раскладки Muntin.

   Ключи осей: `h` — горизонтальная цепочка, `v` — вертикальная, `e` — цепочка
   вдоль кромки (у фурнитуры она одна, и её направление зависит от выбранной
   кромки, поэтому осью h/v её называть нельзя). `c` — C-C у Double, `cv` и
   `ch` — вертикальный и горизонтальный C-C у Triple.

   `ref` — от какого конца меряем. У отверстия эту роль играют его собственные
   `hRef`/`vRef`: они там были с самого начала и переносить их сюда значило бы
   тронуть отпечатки всех сохранённых фигур.

   `by` — фурнитура на наклонной кромке: пусто — вдоль кромки, `h` и `v` — по
   прямой (владелец, 02.12.2026: «опция и так и так»). */
const SHAPE_DIM_AXES=['h','v','e','c','cv','ch'];
const SHAPE_DIM_OFF_MIN=-4,SHAPE_DIM_OFF_MAX=12;
function shapeNormalizeDims(raw){
  var out={};
  if(raw&&typeof raw==='object')Object.keys(raw).forEach(function(id){
    var src=shapePlainObject(raw[id]),entry={};
    SHAPE_DIM_AXES.forEach(function(axis){
      var a=shapePlainObject(src[axis]),rec={};
      if(a.hide===true)rec.hide=true;
      var off=Math.round(+a.off||0);
      if(off)rec.off=Math.max(SHAPE_DIM_OFF_MIN,Math.min(SHAPE_DIM_OFF_MAX,off));
      var ref=shapeTextValue(a.ref,'').trim();
      if(ref)rec.ref=ref.slice(0,8);
      if(a.by==='h'||a.by==='v')rec.by=a.by;
      var turn=((Math.round((+a.turn||0)/90)*90)%360+360)%360;if(turn)rec.turn=turn;
      if(Object.keys(rec).length)entry[axis]=rec;
    });
    if(Object.keys(entry).length)out[String(id)]=entry;
  });
  return out;
}
/* ---------- Ручная раскладка подписей ----------
   Владелец, 1 октября 2026: любую подпись чертежа можно сдвинуть, увеличить,
   уменьшить и скрыть. Как и `dims`, это оформление листа, а не геометрия, и
   в отпечаток ревизии не входит. Ключ — подпись (`chain:bottom:A`, `op:B`,
   `radius:R:BL`, `feat:<id>`…), запись — {dx, dy, scale, hide, show, off, turn}: dx/dy —
   сдвиг подписи в точках листа от автоматического места, scale — её размер,
   off — прежний шаг −/+ для целой цепочки, show — угол, включённый на
   дюймовом чертеже (сам по себе угол не ставится), turn — поворот подписи руками,
   90 / 180 / 270 (↻, владелец 07.12.2026). */
const SHAPE_LAYOUT_OFF_MAX=1200,SHAPE_LAYOUT_SCALE_MIN=.6,SHAPE_LAYOUT_SCALE_MAX=2,SHAPE_LAYOUT_KEY_RE=/^[A-Za-z0-9_:.~|-]{1,120}$/;
/* Вид печатного листа этого чертежа (шестерёнка, план правок 15.12, D2): только то, что
   поменяли против Data → Forms → Drawing. Пусто — не хранится, старые формы не меняются;
   в отпечаток ревизии не входит. alt 'none' — вторых единиц нет, хотя в Data они есть. */
var SHAPE_DRAW_UNITS=['in16','in','mm'],SHAPE_DRAW_SCALES={textScale:[.3,3],lineScale:[.1,8]},SHAPE_DRAW_NUMS={dimSize:[6,40],noteSize:[6,40],labelSize:[6,40],serviceSize:[6,40],edgeW:[.2,12],lineW:[.2,12],featureW:[.2,12]};
function shapeNormalizeDrawStyle(raw){
  var src=shapePlainObject(raw),out={};
  if(SHAPE_DRAW_UNITS.indexOf(src.units)>=0)out.units=src.units;
  if(src.alt==='none'||SHAPE_DRAW_UNITS.indexOf(src.alt)>=0)out.alt=src.alt;
  if(src.bold===true||src.bold===false)out.bold=src.bold;
  if(src.holeLabels==='group'||src.holeLabels==='each')out.holeLabels=src.holeLabels;
  /* Множитель: S / M / L или Custom (число в ячейке шестерёнки), 1 — как в Data, не хранится. */
  ['textScale','lineScale'].forEach(function(k){var v=Number(src[k]),r=SHAPE_DRAW_SCALES[k];
    if(src[k]!==''&&src[k]!=null&&isFinite(v)&&v>0&&v!==1)out[k]=Math.round(Math.min(r[1],Math.max(r[0],v))*1000)/1000;});
  Object.keys(SHAPE_DRAW_NUMS).forEach(function(k){
    var v=Number(src[k]),r=SHAPE_DRAW_NUMS[k];
    if(src[k]!==''&&src[k]!=null&&isFinite(v)&&v>0)out[k]=Math.round(Math.min(r[1],Math.max(r[0],v))*10)/10;
  });
  return Object.keys(out).length?out:null;
}
function shapeNormalizeDrawingLayout(raw){
  var out={},src=shapePlainObject(raw);
  Object.keys(src).slice(0,500).forEach(function(key){
    if(!SHAPE_LAYOUT_KEY_RE.test(key))return;
    var a=shapePlainObject(src[key]),rec={},dx=Math.round(+a.dx||0),dy=Math.round(+a.dy||0),sc=Math.round((+a.scale||1)*10)/10,off=Math.round(+a.off||0);
    if(isFinite(dx)&&dx)rec.dx=Math.max(-SHAPE_LAYOUT_OFF_MAX,Math.min(SHAPE_LAYOUT_OFF_MAX,dx));
    if(isFinite(dy)&&dy)rec.dy=Math.max(-SHAPE_LAYOUT_OFF_MAX,Math.min(SHAPE_LAYOUT_OFF_MAX,dy));
    if(isFinite(sc)&&sc!==1)rec.scale=Math.max(SHAPE_LAYOUT_SCALE_MIN,Math.min(SHAPE_LAYOUT_SCALE_MAX,sc));
    if(a.hide===true)rec.hide=true;
    if(a.show===true)rec.show=true;
    if(isFinite(off)&&off)rec.off=Math.max(-4,Math.min(8,off));
    var turn=((Math.round((+a.turn||0)/90)*90)%360+360)%360;if(turn)rec.turn=turn;
    /* Сторона между радиусами — прямой участок, а не до угла (shapeSharpWanted, A4 плана 15.12.2026). */
    if(a.to==='tangent')rec.to='tangent';
    if(Object.keys(rec).length)out[key]=rec;
  });
  return out;
}
function shapeDimRec(def,id,axis){
  var all=(def&&def.dims)||{},entry=all[String(id)]||{};
  return entry[axis]||{};
}
function shapeDimHidden(def,id,axis){return shapeDimRec(def,id,axis).hide===true&&!shapeSketchHoleOff(def,id);}
function shapeDimOffset(def,id,axis){return Math.round(+shapeDimRec(def,id,axis).off||0);}
function shapeDimRef(def,id,axis,fallback){var r=shapeDimRec(def,id,axis).ref;return r||fallback||'';}
function shapeDimBy(def,id){return shapeDimRec(def,id,'e').by||'';}
var SHAPE_MANUFACTURING_LIMIT=200;
function shapeNormalizeManufacturingItems(raw){
  return (Array.isArray(raw)?raw:[]).map(shapeNormalizeManufacturingItem).slice(0,SHAPE_MANUFACTURING_LIMIT);
}
/* Отступ лайта задаётся по кромкам той же строкой, что и Width/Height, и
   читается тем же строгим парсером. Обработка лайта перекрывает общую. */
function shapeNormalizeLiteSpecs(raw){
  var out={};
  if(raw&&typeof raw==='object')Object.keys(raw).forEach(function(key){
    if(!/^\d+$/.test(String(key)))return;
    var spec=raw[key]&&typeof raw[key]==='object'?raw[key]:{},inset={},ops={};
    var rawInset=spec.inset&&typeof spec.inset==='object'?spec.inset:{};
    Object.keys(rawInset).forEach(function(id){
      var t=String(rawInset[id]==null?'':rawInset[id]).trim();
      if(t)inset[String(id)]=t;
    });
    var rawOps=spec.edgeOps&&typeof spec.edgeOps==='object'?spec.edgeOps:{};
    Object.keys(rawOps).forEach(function(id){
      var list=(Array.isArray(rawOps[id])?rawOps[id]:[]).map(shapeNormalizeOp).filter(Boolean);
      if(list.length)ops[String(id)]=list;
    });
    /* Зеркало: то же стекло, перевёрнутое. Нужно, когда Low-E оказывается на
       поверхности №2 — фигура та же, но её надо показать зеркально. */
    var mirror=spec.mirror===true;
    /* Ручной припуск лайта: у ламината 6+10 стороны доводят по-разному, и
       правка принадлежит конкретному стеклу, а не всей строке. */
    var allow=shapeNormalizeAllowanceEdges(spec.edgeAllowances);
    if(mirror||Object.keys(inset).length||Object.keys(ops).length||Object.keys(allow).length)out[String(key)]={inset:inset,edgeOps:ops,mirror:mirror,edgeAllowances:allow};
  });
  return out;
}
var SHAPE_STEP_SEALS=['flat','edge','buttered'];
function shapeNormalizeCleanEdges(v){var out=[];(Array.isArray(v)?v:[]).forEach(function(id){id=String(id==null?'':id).trim();if(id&&out.indexOf(id)<0)out.push(id);});return out;}
function shapeEdgeIsClean(def,ids){var c=def&&def.edgeClean;return !!(c&&c.length&&ids.some(function(id){return c.indexOf(id)>=0;}));}
function shapeLiteSpec(def,liteIndex){var l=(def&&def.lites)||{};return l[String(liteIndex)]||{inset:{},edgeOps:{},mirror:false};}
function shapeLiteMirrored(def,liteIndex){return !!shapeLiteSpec(def,liteIndex).mirror;}
function shapeLiteInsetFor(def,liteIndex,edgeId){
  var spec=shapeLiteSpec(def,liteIndex),raw=spec.inset[String(edgeId)];
  if(raw==null||raw==='')return 0;
  var p=fabParseDimStrict(raw);
  return p.ok&&p.v>0?p.v:0;
}
function normalizeShapeDef(s){
  s=shapePlainObject(s);var type=s.type==null||s.type===''?'smart':String(s.type),defaults=shapeDefaultParams(type),rawParams=shapePlainObject(s.params),params=Object.assign({},rawParams),edgeOps=shapePlainObject(s.edgeOps),ops={};
  var normalizedW=shapeTextValue(s.w,type==='circle'?'36':'48'),normalizedH=shapeTextValue(s.h,type==='circle'?(s.w||'36'):'36');
  /* Raked Rectangle used to store two top drops.  Convert that legacy pair to
     the new long/short-height vocabulary once, while retaining the same top
     contour and avoiding stale legacy fields overriding later edits. */
  if(type==='raked'&&params.shortHeight==null&&(params.leftDrop!=null||params.rightDrop!=null)){
    var rh=fabParseDimStrict(normalizedH),rld=fabParseDimStrict(params.leftDrop),rrd=fabParseDimStrict(params.rightDrop);
    if(rh.ok&&rld.ok&&rrd.ok){var lh=rh.v-rld.v,rrh=rh.v-rrd.v;params.shortHeight=shapeParaDimText(Math.min(lh,rrh));params.rakeSide='top';params.shortSide=lh<=rrh?'left':'right';}
    delete params.leftDrop;delete params.rightDrop;
  }
  /* Before short width existed, a side rake stored H minus its horizontal
     inset in shortHeight. Convert saved shapes once so their contours and
     released revisions keep the same geometry after the field is corrected. */
  if(type==='raked'&&params.rakeMeasure!=='axis'){
    if(params.rakeSide==='left'||params.rakeSide==='right'){
      var rw=fabParseDimStrict(normalizedW),rhSide=fabParseDimStrict(normalizedH),oldShort=fabParseDimStrict(params.shortHeight);
      if(rw.ok&&rhSide.ok&&oldShort.ok){var shortWidth=rw.v-(rhSide.v-oldShort.v);if(shortWidth>0&&shortWidth<=rw.v)params.shortHeight=shapeParaDimText(shortWidth);}
    }
    params.rakeMeasure='axis';
  }
  /* Polygon раньше означал свободный контур по точкам. Теперь это правильный
     многоугольник, а свободный контур — отдельный тип Custom Shape. Всё, что
     сохранено списком точек и без числа сторон, уезжает в Custom вместе со
     своими координатами: ни одна сохранённая форма не меняется.
     Сюда же приходят старые импорты DXF: они тоже сохранялись как polygon. */
  if(type==='polygon'&&rawParams.sides==null&&Array.isArray(s.polygon)&&s.polygon.length>=3){
    type='custom';defaults=shapeDefaultParams(type);
  }
  /* Треугольник хранил apexX — то же смещение вершины под старым именем.
     Переносим значение и убираем ключ, чтобы старое поле не спорило с новым. */
  if(type==='triangle'&&params.apexX!=null){
    if(params.topOffset==null)params.topOffset=shapeTextValue(params.apexX,'');
    delete params.apexX;
  }
  /* Legacy Parallelogram stored Width as its complete bounding box and `skew`
     as a single positive offset.  Convert to the physical-edge Width used by
     the measurement modes while keeping the old contour in exactly the same
     place (up to translation for a negative legacy skew). */
  if(type==='parallelogram'&&params.measureMode==null&&params.outOfSquare==null&&params.skew!=null){
    var oldSkew=fabParseDimStrict(params.skew),oldWidth=fabParseDimStrict(normalizedW),legacyDirection=oldSkew.ok&&oldSkew.v<0?'left':'right';
    params={measureMode:'height-oos',outOfSquare:oldSkew.ok?shapeParaDimText(Math.abs(oldSkew.v)):shapeTextValue(params.skew,''),diagonal:'',angle:'',slopeDirection:legacyDirection};
    if(oldSkew.ok&&oldWidth.ok&&oldWidth.v-oldSkew.v>0)normalizedW=shapeParaDimText(oldWidth.v-oldSkew.v);
  }
  Object.keys(defaults).forEach(function(k){if(params[k]==null)params[k]=defaults[k];else params[k]=shapeTextValue(params[k]);});
  Object.keys(edgeOps).forEach(function(id){var list=Array.isArray(edgeOps[id])?edgeOps[id]:[],clean=list.map(shapeNormalizeOp).filter(Boolean);if(clean.length)ops[id]=clean;});
  var source=shapeNormalizeSource(s.source),out={
    id:shapeIdValue(s.id,'s'),name:shapeTextValue(s.name,''),type:type,
    w:normalizedW,h:normalizedH,
    thickness:shapeTextValue(s.thickness,'6'),params:params,polygon:shapeNormalizePolygon(s.polygon),
    /* Safety Border: базовое значение (пусто = AUTO по толщине) плюс ручной
       ввод по конкретным кромкам, как обработка в Edge Set. */
    safetyBorder:shapeTextValue(s.safetyBorder,''),
    safetyBorderEdges:shapeNormalizeBorderEdges(s.safetyBorderEdges),
    edgeAllowances:shapeNormalizeAllowanceEdges(s.edgeAllowances),
    /* Раскладка этого изделия целиком: включение, профиль, бары и посадка. */
    muntin:shapeNormalizeMuntin(s.muntin),
    /* Форма, заведённая автоматически по Width × Height строки заказа,
       принадлежит этой строке: в библиотеке форм её не показывают и живёт она
       ровно столько, сколько живёт строка. */
    ownerLineId:shapeTextValue(s.ownerLineId,''),
    /* Раскладка по лайтам. Ступенчатый пакет: у первого стекла контур формы, а
       второе меньше на отступ — поэтому у лайта есть свой inset по кромкам и
       своя обработка. Пусто = лайт повторяет форму строки. */
    lites:shapeNormalizeLiteSpecs(s.lites),
    /* Оформление размеров на чертеже. В отпечаток ревизии не входит. */
    dims:shapeNormalizeDims(s.dims),
    drawingLayout:shapeNormalizeDrawingLayout(s.drawingLayout),
    smart:ssNormalize(s.smart||{}),features:(Array.isArray(s.features)?s.features:[]).map(shapeNormalizeFeature),edgeOps:ops,
    manufacturingItems:shapeNormalizeManufacturingItems(s.manufacturingItems),
    source:source,schemaVersion:2,revision:Math.max(0,Math.floor(+s.revision||0)),status:s.status==='released'?'released':'draft'
  };
  /* Вид шва ступенчатого юнита (sales/step-unit). Выбор офиса; Flat seal —
     по умолчанию и не хранится, поэтому старые формы не меняются. На рез не
     влияет — в отпечаток не входит. */
  if(SHAPE_STEP_SEALS.indexOf(s.stepSeal)>0)out.stepSeal=s.stepSeal;
  var drawStyleOwn=shapeNormalizeDrawStyle(s.drawingStyle);if(drawStyleOwn)out.drawingStyle=drawStyleOwn;
  /* Clean cut — кромка без обработки (владелец, 26.11.2026): на ней не встаёт
     базовая кромка стекла (арис до 8 mm, полировка от 10 mm). Список id кромок;
     пустой не хранится — старые формы не меняются. */
  var clean=shapeNormalizeCleanEdges(s.edgeClean);if(clean.length)out.edgeClean=clean;
  /* Рез выреза в углу (shape/cutting): 'chord' — от вершины до вершины, ставится новой фигуре из DXF и 2D sketch. Пусто —
     прямоугольник: Smart, пресеты, Custom и всё, что сохранено до 18.12.2026 (рез и площадь к оплате сами не меняются). */
  if(s.notchCut==='chord')out.notchCut='chord';
  /* Работы с чертежа, которые человек добавил или убрал (shape/found-works). Пишутся только когда есть. */
  var picked=shapeNormalizeFoundWorks(s.foundWorks);if(Object.keys(picked).length)out.foundWorks=picked;
  if(source.kind==='dxf'&&source.preview.width16>0&&source.preview.height16>0){out.w=frac64(source.preview.width16/16);out.h=frac64(source.preview.height16/16);}
  else if(type==='circle'&&s.h==null)out.h=out.w;
  if(type==='parallelogram'){
    out.params.measureMode=shapeParaMeasure(out.params.measureMode);out.params.slopeDirection=shapeParaDirection(out.params.slopeDirection);
    var para=shapeParallelogramValues(out.w,out.h,out.params);
    if(para.ok){
      /* Persist calculated companions so switching Measure mode preserves the
         visible shape.  Only the projection derived by Diagonal + Angle is
         allowed to replace a master Width/Height field. */
      if(para.mode==='diagonal-angle'){
        if(para.sideways)out.h=shapeParaDimText(para.height);else out.w=shapeParaDimText(para.width);
      }
      if(para.mode!=='height-oos')out.params.outOfSquare=shapeParaDimText(para.outOfSquare);
      if(para.mode!=='height-diagonal'&&para.mode!=='diagonal-angle')out.params.diagonal=shapeParaDimText(para.diagonal);
      if(para.mode!=='diagonal-angle'&&para.mode!=='height-angle')out.params.angle=shapeParaAngleText(para.angle);
    }
  }
  /* Тот же приём, что и у параллелограмма: посчитанный набор сохраняется рядом
     с введённым, поэтому смена Measure у треугольника не двигает контур. */
  if(type==='triangle'){
    out.params.measureMode=shapeTriMeasure(out.params.measureMode);
    var tri=shapeTriangleValues(out.w,out.h,out.params);
    if(tri.ok){
      if(tri.mode==='diagonal'){out.h=shapeParaDimText(tri.height);out.params.topOffset=shapeParaDimText(tri.topOffset);}
      else{out.params.leftEdge=shapeParaDimText(tri.leftEdge);out.params.rightEdge=shapeParaDimText(tri.rightEdge);}
    }
  }
  /* У Custom Shape габарит тоже не вводится: он следует за точками контура,
     поэтому Finished, Cut size и раскрой читают его из тех же координат. */
  if(type==='custom'){
    var cb=shapeCustomBounds(out.polygon);
    if(cb){out.w=shapeParaDimText(cb.width);out.h=shapeParaDimText(cb.height);}
  }
  /* У правильного многоугольника габарит целиком выводится из числа сторон и
     длины стороны. Записываем его в w/h: карточки Finished и Cut size, раскрой
     и печать читают габарит оттуда же, откуда у остальных фигур. */
  if(type==='polygon'){
    var poly=shapeRegularPolygonValues(out.params);
    if(poly.ok){out.w=shapeParaDimText(poly.width);out.h=shapeParaDimText(poly.height);}
  }
  return out;
}
function newShapeDef(type){
  /* Smart-Shape открывается нейтральным шаблоном 1×1, без сохранённого примера
     геометрии: реальные размеры приходят из заказа, а не из заготовки в коде.
     У остальных пресетов размер связан с их собственными параметрами (глубина
     выреза, апекс и т.д.), поэтому им 1×1 не навязываем — иначе шаблон родится
     невалидным. */
  type=shapeType(type||'smart');
  var W=type==='smart'?'1':(type==='circle'?'36':'48'),H=type==='smart'?'1':(type==='circle'?'36':'36');
  var out=normalizeShapeDef({id:shapeNewEntityId('s'),name:'',type:type,w:W,h:H,params:shapeDefaultParams(type),smart:defaultSmartModel(),features:[],edgeOps:{}});
  if(type==='polygon'||type==='custom')out.polygon=shapeNormalizePolygon(null);return out;
}
function newShapeFeature(type,context){
  var f=shapeNormalizeFeature({id:shapeNewEntityId('sf-'),type:type}),r=context&&context.edges&&context.edges[0];
  if(type==='radius'&&context&&context.vertices&&context.vertices[0])f.vertexId=context.vertices[0].id;
  if(type==='hardware'&&r)f.edgeId=r.id;
  return f;
}
function shapeParamSpecsFor(type){
  if(type==='parallelogram')return [];
  if(type==='raked')return [{key:'shortHeight',label:'Short Height'}];
  if(type==='triangle')return [];
  if(type==='polygon'||type==='custom')return [];
  var labels={skew:'Skew',leftDrop:'Left top drop',rightDrop:'Right top drop',apexX:'Apex X',tlx:'TL X',tly:'TL Y',trx:'TR X',try:'TR Y',brx:'BR X',bry:'BR Y',blx:'BL X',bly:'BL Y',depth:'Notch depth',height:'Notch height',fromBottom:'From bottom',width:'Notch width',fromLeft:'From left',depth1:'Depth 1',height1:'Height 1',gap:'Gap',depth2:'Depth 2',height2:'Height 2'};
  return Object.keys(shapeDefaultParams(type)).map(function(k){return {key:k,label:labels[k]||k};});
}
