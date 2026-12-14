/* =====================================================================
   shape/hw-cutout · вырезы фурнитуры по числам: что вырезать и чертёж как на листе CRL
   Модель петли, клеммы или патча хранит вид выреза и его числа (владелец, 09.12.2026:
   «как в Smart glass» — шаблон с размерами; рез при этом не меняется). Здесь — только
   геометрия и рисунок: из чисел — контур выреза в своих осях (u — вдоль кромки, v —
   внутрь стекла) и картинка с размерами, как на листе производителя.
   IN : вырез {type, числа в дюймах}; для рисунка — размер картинки, подсвеченное поле,
        упрощённый вид (плитка библиотеки)
   OUT: shapeHwCutNormalize (вырез или null), shapeHwCutFields (поля вида по порядку),
        shapeHwCutShapes (фигуры «убрать стекло», у дуг — их окружности arcs), shapeHwArcPts (дуга точками, прогиб
        хорды до 1/2048″), shapeHwCutSvgOnGlass (контур на
        чертеже по своей точке кромки), shapeHwCutPictureSvg (картинка с размерами),
        shapeHwCutOwnFromSketch (свой вырез из контура 2D sketch), shapeHwOwnDims / shapeHwOwnSetDim (размеры с его
        2D-чертежа и их правка тем же решателем), shapeHwOwnArcs (R дуг контура), shapeHwCutSizes (ширина, глубина, R, Ø —
        для «Sizes» на чертеже), shapeHwCutShapesAt
        (фигуры в координатах формы), shapeHwIn (точка в многоугольнике), shapeHwGlassMinus (контур стекла без вырезов — для
        DXF; {ok, loops})
   Решения владельца: числа — как на листе CRL (глубина, длина, Ø отверстий, от кромки
   до центров, между центрами), непонятных смещений нет; в плитке — упрощённо; поле,
   где курсор, подсвечено на картинке; угол выреза — Square / Radius / Holes (у
   углового — Relief hole); патч PH20 — верхний угол. Свой вырез (Own drawing) — контур из 2D sketch: левая
   сторона чертежа ложится на кромку, к нему одно круглое отверстие по желанию (PR C, 09.12.2026).
   ===================================================================== */
var SHAPE_HW_CUT_TYPES=['notch','corner','slot','holes','patch','own'];
var SHAPE_HW_CUT_NAMES={notch:'Edge notch',corner:'Corner notch',slot:'Slot from edge',holes:'Holes from edge',patch:'Patch notch',own:'Own drawing (2D)'};
/* Поля вида: [ключ, подпись]. Угол паза выбирают кнопками, он не число. */
function shapeHwCutFields(cut){
  var t=cut&&cut.type;
  if(t==='notch')return [['depth','Depth'],['length','Length']].concat(cut.corners==='holes'?[['hole','Hole Ø'],['toCentre','Edge to hole centre'],['centres','Hole centres']]:cut.corners==='radius'?[['r','Radius']]:[]);
  if(t==='corner')return [['along','Along edge'],['up','Up the side']].concat(cut.corners==='hole'?[['hole','Relief hole Ø'],['over','Hole past lines']]:cut.corners==='radius'?[['r','Radius']]:[]);
  if(t==='slot')return [['opening','Opening at edge'],['hole','End Ø'],['toCentre','Edge to centre']];
  if(t==='holes')return [['hole','Hole Ø'],['toCentre','Edge to hole centre']].concat(cut.count===2?[['centres','Hole centres']]:[]);
  if(t==='patch')return [['depth','Depth'],['flat','Flat'],['r1','Curve R 1'],['r2','Curve R 2'],['hole','Hole Ø'],['holeAlong','Hole along'],['holeIn','Hole in']];
  /* Свой вырез: контур — из чертежа, числами только отверстие (пустое Hole Ø — без отверстия). */
  if(t==='own')return [['hole','Hole Ø'],['holeAlong','Hole along'],['holeIn','Hole in']];
  return [];
}
function shapeHwNum(v){var n=+v;return isFinite(n)&&n>0?Math.round(n*1024)/1024:0;}
/* Вырез из данных: вид известен и все его числа больше нуля, иначе null (модель — только имя). keepSketch — модель
   справочника хранит и сам чертёж своего выреза (открыть снова); метке на стекле нужен только контур. */
function shapeHwCutNormalize(raw,keepSketch){
  if(!raw||typeof raw!=='object'||SHAPE_HW_CUT_TYPES.indexOf(raw.type)<0)return null;
  if(raw.type==='own')return shapeHwOwnNormalize(raw,keepSketch);
  var out={type:raw.type};
  if(raw.type==='notch')out.corners=['square','radius','holes'].indexOf(raw.corners)>=0?raw.corners:'holes';
  if(raw.type==='corner')out.corners=['square','radius','hole'].indexOf(raw.corners)>=0?raw.corners:'hole';
  if(raw.type==='holes')out.count=+raw.count===2?2:1;
  var ok=true;
  shapeHwCutFields(out).forEach(function(f){var n=shapeHwNum(raw[f[0]]);if(!n&&!(f[0]==='over'&&+raw.over===0))ok=false;out[f[0]]=n;});
  return ok?out:null;
}
/* Свой вырез: pts — контур [u, v] в дюймах, u — вдоль кромки от нижнего конца, v — внутрь стекла от кромки. */
function shapeHwOwnNormalize(raw,keepSketch){
  var pts=(Array.isArray(raw.pts)?raw.pts:[]).filter(function(q){return Array.isArray(q)&&isFinite(+q[0])&&isFinite(+q[1]);}).map(function(q){return [Math.round(+q[0]*1e6)/1e6,Math.max(0,Math.round(+q[1]*1e6)/1e6)];});
  if(pts.length<3||pts.length>1000)return null;
  /* «Негатив от стекла»: хотя бы одна сторона лежит на кромке (две соседние точки на v = 0), иначе выреза нет — касание
     кромки одной точкой давало петлю-восьмёрку (аудит 10.12.2026). */
  if(!pts.some(function(q,k){var nx=pts[(k+1)%pts.length];return q[1]<1e-6&&nx[1]<1e-6&&Math.abs(nx[0]-q[0])>1e-6;}))return null;
  /* Числа отверстия хранятся по одному (в Template их вводят по очереди); отверстие есть, когда заполнены все три. */
  var out={type:'own',pts:pts};out.hole=shapeHwNum(raw.hole);out.holeAlong=shapeHwNum(raw.holeAlong);out.holeIn=shapeHwNum(raw.holeIn);
  if(keepSketch&&raw.sketch&&typeof raw.sketch==='object')out.sketch=JSON.parse(JSON.stringify(raw.sketch));
  return out;
}
/* Контур 2D sketch → свой вырез: левая сторона чертежа — кромка стекла, низ — начало u. points — preview чертежа
   (от нижнего левого угла, дюймы). */
function shapeHwCutOwnFromSketch(points,sketch,old){
  var pts=(points||[]).map(function(p){return [p[1],p[0]];}),o=old||{};
  return shapeHwOwnNormalize({type:'own',pts:pts,hole:o.hole,holeAlong:o.holeAlong,holeIn:o.holeIn,sketch:sketch},true);
}
/* Размеры своего выреза — те, что поставили на его 2D-чертеже (владелец 11.12.2026: «если самих переменных на чертеже нет,
   то их и не должно быть в настройке»): длины, ширины / высоты, R и фаски углов, углы, R дуг. Справочные и служебные (скрытые)
   не в счёт. Ответ: [{key, label, v, deg}] по порядку сторон чертежа; без чертежа — []. */
var SHAPE_HW_OWN_DIM_KINDS=['len','run','dist','dx','dy','pl','pm','ov','out','ang','inc','rad','rise'];
function shapeHwOwnDims(c){
  var s=c&&c.type==='own'&&c.sketch;if(!s||typeof ShapeSketch==='undefined')return [];
  var L=[];try{L=ShapeSketch.loop(s)||[];}catch(e){L=[];}
  var side=function(id){var i=L.findIndex(function(o){return o.e&&o.e.id===id;});return i>=0?'Side '+(i+1):'Side';};
  var corner=function(pid){var i=L.findIndex(function(o){return o.from===pid;});return i>=0?'Corner '+(i+1):'Corner';};
  var out=[],seen={};
  (s.D||[]).forEach(function(d){
    if(!d||d.hid||SHAPE_HW_OWN_DIM_KINDS.indexOf(d.k)<0||!isFinite(+d.v))return;
    /* Ноль — не размер: прямая сторона (out 0 — level / plumb в 2D), концы на одной линии. */
    if(d.k!=='ang'&&d.k!=='inc'&&Math.abs(+d.v)<1/64)return;
    if(d.g){if(seen[d.g])return;seen[d.g]=1;}
    var deg=d.k==='ang'||d.k==='inc',v=deg?(d.k==='ang'?Math.min(+d.v,360-d.v):+d.v):Math.abs(+d.v);
    var label=d.k==='len'?side(d.e)+' · length':d.k==='run'?side(d.e)+(d.ax==='v'?' · height':' · width'):d.k==='dx'?'Width ↔':d.k==='dy'?'Height ↕':
      d.k==='dist'?'Distance':d.k==='ang'?side(d.e)+' / '+side(d.f).toLowerCase()+' · angle':d.k==='inc'?side(d.e)+' · slope':d.k==='rad'?side(d.e)+' · radius':
      d.k==='rise'?side(d.e)+' · rise':d.k==='ov'?side(d.f)+' · to its top':d.k==='out'?side(d.e)+' · out':side(d.e)+' · offset';
    out.push({key:'d:'+d.id,label:label,v:v,deg:deg});
  });
  Object.keys(s.V||{}).forEach(function(pid){var f=s.V[pid]||{};
    if(+f.r>0)out.push({key:'r:'+pid,label:corner(pid)+' · R',v:+f.r});
    if(+f.c1>0)out.push({key:'c1:'+pid,label:corner(pid)+' · chamfer',v:+f.c1});
    if(+f.c2>0&&Math.abs(f.c2-f.c1)>1e-9)out.push({key:'c2:'+pid,label:corner(pid)+' · chamfer 2',v:+f.c2});
  });
  return out;
}
/* Поменять размер своего выреза — тем же решателем, что 2D sketch: контур строится заново по чертежу. Отверстие остаётся.
   Ответ: новый вырез или {error}. */
function shapeHwOwnSetDim(c,key,v){
  if(!c||c.type!=='own'||!c.sketch||typeof ShapeSketch==='undefined'||!(isFinite(v)&&v>0))return {error:'Enter a size greater than zero.'};
  var SK=ShapeSketch,s=SK.clone(c.sketch),k=String(key),m=/^(d|r|c1|c2):(.+)$/.exec(k);if(!m)return {error:'Unknown size.'};
  if(m[1]==='d'){var d=(s.D||[]).find(function(x){return x.id===m[2];});if(!d)return {error:'Unknown size.'};
    var to=(d.k==='dx'||d.k==='dy'||d.k==='out'||d.k==='pl'||d.k==='ov')&&+d.v<0?-v:d.k==='ang'&&+d.v>180?360-v:v;
    var res=SK.set(s,d,to);if(!res||!res.ok)return {error:'The drawing cannot take this size.'};}
  else{var f=s.V&&s.V[m[2]];if(!f)return {error:'Unknown size.'};f[m[1]]=v;if(m[1]==='c1'&&!(f.c2>0&&Math.abs(f.c2-c.sketch.V[m[2]].c1)>1e-9))f.c2=v;}
  var made=typeof shapeSketchPreview==='function'?shapeSketchPreview(s):null;if(!made||!made.ok)return {error:'The drawing cannot take this size.'};
  /* Радиус или фаска не помещаются — решатель молча оставляет угол острым (аудит 13.12.2026): убрать их у этого угла, и
     если контур тот же, значит, их и не было. */
  var line=function(x){var p=shapeSketchPreview(x);return p&&p.ok?JSON.stringify(p.preview.points):'';},now=line(s);
  var lost=Object.keys(s.V||{}).find(function(pid){var v=s.V[pid]||{};if(!(+v.r>0)&&!(+v.c1>0))return false;var bare=SK.clone(s);delete bare.V[pid];return line(bare)===now;});
  if(lost)return {error:(+s.V[lost].r>0?'R '+frac64(+s.V[lost].r):'The chamfer')+' does not fit this outline.'};
  var n=shapeHwCutOwnFromSketch(made.preview.points,s,c);return n||{error:'The outline is not usable.'};
}
/* Дуги своего выреза — их R не вводили в 2D (полукруг ARC выходит из сторон), поэтому они берутся из самого контура тем же
   складыванием, что DXF (shapeDxfFold): одинаковые R — одной записью с числом n. Ответ — в осях выреза на стекле (u от
   середины, v внутрь): [{r, n, mid:[u, v] — точка на трети первой такой дуги (середина полукруга — под размером ширины),
   dir:[du, dv] — от центра дуги наружу}]. */
function shapeHwOwnArcs(c){
  if(!c||c.type!=='own'||typeof shapeDxfFold!=='function')return [];
  var m=shapeHwOwnSpan(c).len/2,F=shapeDxfFold(c.pts.map(function(q){return [q[0]-m,q[1]];}))||[],by={},order=[];
  F.forEach(function(a){if(a.type!=='arc')return;var r=Math.round(a.r*1024)/1024;if(!(r>0))return;
    var d=a.ccw?a.a1-a.a0:a.a0-a.a1;while(d<=0)d+=2*Math.PI;while(d>2*Math.PI)d-=2*Math.PI;var t=a.ccw?a.a0+d/3:a.a0-d/3,dir=[Math.cos(t),Math.sin(t)];
    var k=String(r);if(!by[k]){by[k]={r:r,n:0,mid:[a.cx+r*dir[0],a.cy+r*dir[1]],dir:dir};order.push(k);}by[k].n++;});
  return order.map(function(k){return by[k];});
}
/* Размеры выреза для чертежа (метка «On the drawing: Sizes», владелец 11.12.2026: «показать ширину, глубину и радиус — или
   диаметр»): u0…u1 — вдоль кромки, d — глубина, radii — R дуг, holes — Ø отверстий; всё в осях выреза (shapeHwCutShapes). У
   отверстий от кромки (вид Holes) ширины и глубины нет — только Ø. */
function shapeHwCutSizes(c){
  if(!c)return null;
  var shapes=shapeHwCutShapes(c),polys=shapes.filter(function(x){return x.k==='poly';}),us=[],vs=[];
  polys.forEach(function(p){p.pts.forEach(function(q){if(q[1]>=-1e-9){us.push(q[0]);vs.push(q[1]);}});});
  var out={u0:null,u1:null,d:null,radii:[],holes:[]};
  if(us.length){out.u0=shapeHwCutAtCorner(c)?Math.max(0,Math.min.apply(null,us)):Math.min.apply(null,us);out.u1=Math.max.apply(null,us);out.d=Math.max.apply(null,vs);}
  if(c.type==='own')out.radii=shapeHwOwnArcs(c);
  else{var by={},order=[],cu=out.u0!=null?(out.u0+out.u1)/2:0,cv=out.d!=null?out.d/2:0;
    /* Точка подписи — на самой дуге (точки контура на её окружности), на трети её длины; направление — от центра наружу. */
    polys.forEach(function(p){(p.arcs||[]).forEach(function(a){var r=Math.round(a.r*1024)/1024;if(!(r>0))return;
      var on=p.pts.filter(function(q){return q[1]>=-1e-9&&Math.abs(Math.hypot(q[0]-a.u,q[1]-a.v)-a.r)<1e-3;}),q=on.length?on[Math.floor(on.length/3)]:[a.u,a.v+a.r];
      var L=Math.hypot(q[0]-a.u,q[1]-a.v)||1,dir=[(q[0]-a.u)/L,(q[1]-a.v)/L];
      var k=String(r);if(!by[k]){by[k]={r:r,n:0,mid:q.slice(),dir:dir};order.push(k);}by[k].n++;});});
    out.radii=order.map(function(k){return by[k];});}
  var hb={},ho=[];shapes.filter(function(x){return x.k==='circle';}).forEach(function(h){var r=Math.round(h.r*1024)/1024,k=String(r);if(!hb[k]){hb[k]={r:r,n:0,at:[h.u,h.v]};ho.push(k);}hb[k].n++;});
  out.holes=ho.map(function(k){return hb[k];});
  /* Патч — ширина, глубина и Ø отверстия, без R изгибов (владелец: «патчи — ширина, глубина и диаметр»); паз клемы — Ø конца,
     как на листе CRL (End Ø), а не R. */
  if(c.type==='patch')out.radii=[];
  if(c.type==='slot'){out.radii=[];out.holes=[{r:c.hole/2,n:1,at:[0,c.toCentre]}];}
  return out;
}
/* Длина вдоль кромки, глубина и отрезок кромки, который вырез открывает (точки на v = 0). */
function shapeHwOwnSpan(c){
  var len=0,deep=0,lo=Infinity,hi=-Infinity;
  c.pts.forEach(function(q){len=Math.max(len,q[0]);deep=Math.max(deep,q[1]);if(q[1]<1e-6){lo=Math.min(lo,q[0]);hi=Math.max(hi,q[0]);}});
  return {len:len,deep:deep,lo:lo,hi:hi};
}
/* Дуга точками от a0 до a1 (оба конца), шаг — прогиб хорды не больше 1/2048″, как у всех кривых ERP: по таким точкам
   DXF узнаёт дугу (shape/dxf-arcs; было 8 шагов на четверть круга и 24 на кривую патча — 11°, дугой не узнать). */
function shapeHwArcPts(C,r,a0,a1){
  var n=Math.max(2,Math.ceil(Math.abs(a1-a0)/Math.acos(Math.max(-1,1-(1/2048)/Math.max(r,1/2048))))),out=[];
  for(var i=0;i<=n;i++){var a=a0+(a1-a0)*i/n;out.push([C[0]+r*Math.cos(a),C[1]+r*Math.sin(a)]);}
  return out;
}
/* Патч: полка flat на глубине depth, затем две дуги (r1 у полки, r2 у кромки) касаются друг друга; длина вдоль кромки
   выходит из них сама. */
function shapeHwPatchGeo(c){
  var C1=[c.flat,c.depth-c.r1],dy=c.r1+c.r2-c.depth,L=c.flat+Math.sqrt(Math.max(0,(c.r1+c.r2)*(c.r1+c.r2)-dy*dy)),C2=[L,c.r2],k=c.r1/(c.r1+c.r2),T=[C1[0]+(C2[0]-C1[0])*k,C1[1]+(C2[1]-C1[1])*k];
  return {length:L,C1:C1,C2:C2,curve:shapeHwArcPts(C1,c.r1,Math.PI/2,Math.atan2(T[1]-C1[1],T[0]-C1[0])).concat(shapeHwArcPts(C2,c.r2,Math.atan2(T[1]-C2[1],T[0]-C2[0]),-Math.PI/2).slice(1))};
}
/* Угловые виды стоят в углу (u от угла вдоль кромки), остальные — серединой на точке кромки. */
function shapeHwCutAtCorner(c){return !!c&&(c.type==='corner'||c.type==='patch');}
/* Фигуры «убрать стекло» в своих осях: poly — многоугольник, circle — круг. Объединение рисуется обводкой. arcs у poly — его
   окружности ({u, v, r}): DXF пишет эти дуги их числами точно. */
function shapeHwCutShapes(c,opt){
  /* off — угловой вид стоит не в самом углу (Distance от угла): за u = 0 стекло не трогаем (владелец 10.12.2026: расстояние
     оставить — тогда это уже не угловой, а паз от этой точки). */
  var B=4,out=[],U0=opt&&opt.off?0:-B;if(!c)return out;
  if(c.type==='notch'){
    var h=c.length/2,D=c.depth;
    if(c.corners==='radius'){var r=Math.min(c.r,h,D);out.push({k:'poly',pts:[[-h,-B]].concat(shapeHwArcPts([-h+r,D-r],r,Math.PI,Math.PI/2),shapeHwArcPts([h-r,D-r],r,Math.PI/2,0),[[h,-B]]),arcs:[{u:-h+r,v:D-r,r:r},{u:h-r,v:D-r,r:r}]});}
    else out.push({k:'poly',pts:[[-h,-B],[-h,D],[h,D],[h,-B]]});
    if(c.corners==='holes')[-c.centres/2,c.centres/2].forEach(function(u){out.push({k:'circle',u:u,v:c.toCentre,r:c.hole/2});});
  }else if(c.type==='corner'){
    var A=c.along,U=c.up;
    if(c.corners==='radius'){var rr=Math.min(c.r,A,U);out.push({k:'poly',pts:[[U0,-B],[U0,U]].concat(shapeHwArcPts([A-rr,U-rr],rr,Math.PI/2,0),[[A,-B]]),arcs:[{u:A-rr,v:U-rr,r:rr}]});}
    else out.push({k:'poly',pts:[[U0,-B],[U0,U],[A,U],[A,-B]]});
    if(c.corners==='hole')out.push({k:'circle',u:A+(c.over||0)-c.hole/2,v:U+(c.over||0)-c.hole/2,r:c.hole/2});
  }else if(c.type==='slot'){
    /* Вход у кромки — как введён: уже конца (замочная скважина) или шире (раструб) (аудит 10.12.2026: был max). */
    var o=c.opening,rs=c.hole/2,tan=function(s){var P=[s*o/2,0],dx=P[0],dy=P[1]-c.toCentre,L=Math.hypot(dx,dy),a=Math.atan2(dy,dx),b=Math.acos(Math.min(1,rs/L)),t1=[rs*Math.cos(a+b),c.toCentre+rs*Math.sin(a+b)],t2=[rs*Math.cos(a-b),c.toCentre+rs*Math.sin(a-b)];return s<0?(t1[0]<t2[0]?t1:t2):(t1[0]>t2[0]?t1:t2);};
    /* Одна фигура: вход и дуга конца от касания до касания через дальнюю сторону (было: многоугольник + круг — на стыке
       ступенька 0,0004″, а на скошенной кромке «With cutouts» не собирался, проверка 10.12.2026). */
    var A1=tan(-1),Z=tan(1),a0=Math.atan2(A1[1]-c.toCentre,A1[0]),a1=Math.atan2(Z[1]-c.toCentre,Z[0]);while(a0<a1)a0+=2*Math.PI;
    out.push({k:'poly',pts:[[-o/2,-B],[-o/2,0]].concat(shapeHwArcPts([0,c.toCentre],rs,a0,a1),[[o/2,0],[o/2,-B]]),arcs:[{u:0,v:c.toCentre,r:rs}]});
  }else if(c.type==='holes'){
    (c.count===2?[-c.centres/2,c.centres/2]:[0]).forEach(function(u){out.push({k:'circle',u:u,v:c.toCentre,r:c.hole/2,hole:true});});
  }else if(c.type==='patch'){
    var g=shapeHwPatchGeo(c);out.push({k:'poly',pts:[[U0,-B],[U0,c.depth]].concat(g.curve,[[g.length,-B]]),arcs:[{u:g.C1[0],v:g.C1[1],r:c.r1},{u:g.C2[0],v:g.C2[1],r:c.r2}]},{k:'circle',u:c.holeAlong,v:c.holeIn,r:c.hole/2,hole:true});
  }else if(c.type==='own'){
    /* Стороны на самой кромке уводим наружу на B: контур режет кромку, а не ложится на неё. */
    var sp=shapeHwOwnSpan(c),m=sp.len/2,own=[],n=c.pts.length;
    c.pts.forEach(function(q,i){var nx=c.pts[(i+1)%n];own.push([q[0]-m,q[1]]);if(q[1]<1e-6&&nx[1]<1e-6)own.push([q[0]-m,-B],[nx[0]-m,-B]);});
    out.push({k:'poly',pts:own});
    if(c.hole&&c.holeAlong&&c.holeIn)out.push({k:'circle',u:c.holeAlong-m,v:c.holeIn,r:c.hole/2,hole:true});
  }
  return out;
}
var SHAPE_HW_SVG_ID=0;
/* Объединение фигур: сначала все жирной обводкой, поверх те же — белым; остаётся контур. Обрезано по стеклу (v ≥ 0). */
function shapeHwUnionSvg(shapes,P,sc,sw,ink,corner,clipD){
  var id='hwc'+(++SHAPE_HW_SVG_ID),f=function(n){return Math.round(n*10)/10;},pt=function(q){var p=P(q[0],q[1]);return f(p[0])+','+f(p[1]);};
  var clip=(corner?[[0,0],[40,0],[40,40],[0,40]]:[[-40,0],[40,0],[40,40],[-40,40]]).map(pt).join(' ');
  /* На чертеже — обрезка по самому стеклу (контур и окна), а не по своей кромке: у угла паз не вылезает за соседнюю кромку. */
  if(clipD)return '<defs><clipPath id="'+id+'"><path d="'+clipD+'" clip-rule="evenodd"/></clipPath></defs><g class="shape-hw-cut" clip-path="url(#'+id+')">'+shapes.map(function(s){return shUnion(s,ink,true);}).join('')+shapes.map(function(s){return shUnion(s,'#fff',false);}).join('')+'</g>';
  /* Цвет — в style: стили метки чертежа (.shape-mi-marker circle …) иначе перекрасили бы оба прохода. */
  function shUnion(s,fill,stroke){var st=' style="fill:'+fill+';'+(stroke?'stroke:'+ink+';stroke-width:'+(sw*2):'stroke:none')+'"';
    if(s.k==='poly')return '<polygon points="'+s.pts.map(pt).join(' ')+'"'+st+'/>';
    var c=P(s.u,s.v);return '<circle cx="'+f(c[0])+'" cy="'+f(c[1])+'" r="'+f(s.r*sc)+'"'+st+'/>';}
  var sh=shUnion;
  return '<defs><clipPath id="'+id+'"><polygon points="'+clip+'"/></clipPath></defs><g class="shape-hw-cut" clip-path="url(#'+id+')">'+shapes.map(function(s){return sh(s,ink,true);}).join('')+shapes.map(function(s){return sh(s,'#fff',false);}).join('')+'</g>';
}
/* Контур выреза на чертеже: o = {x, y} — точка кромки в px, (tx, ty) — вдоль кромки, (nx, ny) — внутрь стекла, sc — px на дюйм. */
function shapeHwCutSvgOnGlass(c,o){
  if(!c)return '';var P=function(u,v){return [o.x+o.tx*u*o.sc+o.nx*v*o.sc,o.y+o.ty*u*o.sc+o.ny*v*o.sc];};
  return shapeHwUnionSvg(shapeHwCutShapes(c,{off:!!o.off}),P,o.sc,o.sw||1.1,o.ink||'#101828',shapeHwCutAtCorner(c),o.clipD);
}
/* Картинка выреза с размерами, как на листе производителя. Кромка — слева (у углового — сверху, угол слева).
   opt = {w, h, hl — ключ подсвеченного поля, simple — только два главных размера}. */
function shapeHwCutPictureSvg(c,opt){
  opt=opt||{};var W=opt.w||380,H=opt.h||340,DIM=(typeof SHAPE_DIM_INK!=='undefined'?SHAPE_DIM_INK:'#2f3a45'),HL='#0e9384',INK='#101828',GL='#eaf2f7',id='hwp'+(++SHAPE_HW_SVG_ID),fr=typeof frac64==='function'?frac64:function(v){return String(v);},fr16=function(v){return fr(Math.round(v*16)/16);};
  if(!c)return '<svg viewBox="0 0 '+W+' '+H+'" width="'+W+'" height="'+H+'"><text x="'+W/2+'" y="'+H/2+'" text-anchor="middle" font-size="24" fill="#d0d5dd">—</text></svg>';
  var corner=shapeHwCutAtCorner(c),pg=c.type==='patch'?shapeHwPatchGeo(c):null;
  /* Протяжённость выреза: вдоль кромки (span) и внутрь (deep). */
  var os=c.type==='own'?shapeHwOwnSpan(c):null;
  var span=c.type==='notch'?c.length:c.type==='corner'?c.along:c.type==='slot'?Math.max(c.opening,c.hole):c.type==='holes'?(c.count===2?c.centres:0)+c.hole:os?os.len:pg.length;
  var deep=c.type==='notch'?Math.max(c.depth,c.corners==='holes'?c.toCentre+c.hole/2:0):c.type==='corner'?c.up:c.type==='slot'?c.toCentre+c.hole/2:c.type==='holes'?c.toCentre+c.hole/2:os?Math.max(os.deep,c.hole?c.holeIn+c.hole/2:0):Math.max(c.depth,c.holeIn+c.hole/2);
  var sc,P,x0,y0;
  /* Поля под размеры: в плитке узкие, на большой картинке — под две цепочки слева и подписи. */
  var sm=!!opt.simple;
  if(corner){x0=sm?36:62;y0=sm?30:62;sc=Math.min((W-x0-12)/(span*1.2),(H-y0-10)/(deep*1.55));P=function(u,v){return [x0+u*sc,y0+v*sc];};}
  else{x0=sm?34:Math.round(108*Math.max(1,Math.min(1.8,W/400)));y0=H/2+(sm?2:8);sc=Math.min((W-x0-(sm?12:46))/(deep*1.3),(H-(sm?34:70))/(span*1.3+(sm?.2:.6)));P=function(u,v){return [x0+v*sc,y0-u*sc];};}
  /* Большая картинка (лист шаблона) — крупнее числа и отступы размеров. */
  var K=sm?1:Math.max(1,Math.min(1.8,W/400)),f=function(n){return Math.round(n*10)/10;},on=function(q){return opt.hl===q;};
  var mk=function(col,n){return '<marker id="'+id+n+'" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto-start-reverse"><path d="M0,0 L7,3.5 L0,7 Z" fill="'+col+'"/></marker>';};
  var lbl=function(q,x,y,s,rot){var hl=on(q),fs=(hl?17:14)*K;return '<text x="'+f(x)+'" y="'+f(y)+'" text-anchor="middle" font-size="'+fs+'" font-weight="700" fill="'+(hl?HL:DIM)+'"'+(hl?' stroke="#ccfbef" stroke-width="7" paint-order="stroke"':'')+(rot?' transform="rotate(-90 '+f(x)+' '+f(y)+')"':'')+'>'+s+'</text>';};
  /* Размер между точками a и b (в своих осях), линия сдвинута на off px поперёк; выносные — пунктиром от самих точек. */
  var dim=function(k,a,b,off,label,ext){
    var A=P(a[0],a[1]),B=P(b[0],b[1]),dx=B[0]-A[0],dy=B[1]-A[1],L=Math.hypot(dx,dy)||1,nx=-dy/L,ny=dx/L,ax=A[0]+nx*off,ay=A[1]+ny*off,bx=B[0]+nx*off,by=B[1]+ny*off,hl=on(k),col=hl?HL:DIM,s='';
    if(ext)s+='<line x1="'+f(A[0])+'" y1="'+f(A[1])+'" x2="'+f(ax+nx*5*Math.sign(off||1))+'" y2="'+f(ay+ny*5*Math.sign(off||1))+'" stroke="#98a2b3" stroke-width=".8" stroke-dasharray="4 3"/><line x1="'+f(B[0])+'" y1="'+f(B[1])+'" x2="'+f(bx+nx*5*Math.sign(off||1))+'" y2="'+f(by+ny*5*Math.sign(off||1))+'" stroke="#98a2b3" stroke-width=".8" stroke-dasharray="4 3"/>';
    s+='<line x1="'+f(ax)+'" y1="'+f(ay)+'" x2="'+f(bx)+'" y2="'+f(by)+'" stroke="'+col+'" stroke-width="'+(hl?2.4:1)+'" marker-start="url(#'+id+(hl?'h':'a')+')" marker-end="url(#'+id+(hl?'h':'a')+')"/>';
    var vert=Math.abs(dy)>Math.abs(dx),mx=(ax+bx)/2,my=(ay+by)/2,so=Math.sign(off||-1);
    return s+(vert?lbl(k,mx+so*10,my,label,true):lbl(k,mx,my+(so<0?-7:17),label));
  };
  var note=function(k,at,label,to){var A=P(at[0],at[1]),hl=on(k),col=hl?HL:DIM,s='';if(to){var Tp=P(to[0],to[1]);s='<line x1="'+f(A[0])+'" y1="'+f(A[1])+'" x2="'+f(Tp[0])+'" y2="'+f(Tp[1])+'" stroke="'+col+'" stroke-width="'+(hl?2:1)+'"/>';}
    return s+'<text x="'+f(A[0]+3)+'" y="'+f(A[1]-4)+'" font-size="'+(hl?17:14)*K+'" font-weight="700" fill="'+col+'"'+(hl?' stroke="#ccfbef" stroke-width="7" paint-order="stroke"':'')+'>'+label+'</text>';};
  var cross=function(u,v){var C=P(u,v);return '<path d="M '+f(C[0]-6)+' '+f(C[1])+' H '+f(C[0]+6)+' M '+f(C[0])+' '+f(C[1]-6)+' V '+f(C[1]+6)+'" stroke="'+INK+'" stroke-width=".8"/>';};
  var glass,edges,ds='';
  if(corner){
    var Wu=(W-x0-8)/sc,Hv=(H-y0-8)/sc;glass=[[0,0],[Wu,0],[Wu,Hv],[0,Hv]];
    var endU=c.type==='corner'?c.along:pg.length,endV=c.type==='corner'?c.up:c.depth;
    edges=[[endU,0,Wu,0],[0,endV,0,Hv]];
    ds+=dim(c.type==='corner'?'along':'length',[0,0],[endU,0],-(sm?14:24),c.type==='patch'?fr16(endU):fr(endU))+dim(c.type==='corner'?'up':'depth',[0,0],[0,endV],sm?14:24,fr(endV));
    if(!opt.simple){
      if(c.type==='corner'&&c.corners==='radius')ds+=note('r',[c.along+.1,c.up+.35],'R '+fr(c.r));
      if(c.type==='corner'&&c.corners==='hole'){ds+=note('hole',[c.along+.25,c.up+.6],'Ø '+fr(c.hole),[c.along+(c.over||0)-c.hole/2,c.up+(c.over||0)-c.hole/2]);
        /* Насколько отверстие выходит за линии паза (Hole past lines) — тоже размером: без него отверстие на шаблоне не
           разметить (аудит 10.12.2026). */
        if(c.over)ds+=dim('over',[c.along,c.up+(c.over||0)-c.hole/2],[c.along+c.over,c.up+(c.over||0)-c.hole/2],-(c.hole/2*sc+16*K),fr(c.over),true);}
      if(c.type==='patch')ds+=dim('flat',[0,c.depth],[c.flat,c.depth],14,fr(c.flat))+note('r1',[c.flat+.3,c.depth+.55],'R '+fr(c.r1))+note('r2',[pg.length-2.1,.3],'R '+fr(c.r2))+
        cross(c.holeAlong,c.holeIn)+note('hole',[c.holeAlong+c.hole/2+.12,c.holeIn+c.hole/2+.45],'Ø '+fr(c.hole))+
        dim('holeAlong',[0,c.holeIn+c.hole/2+.9],[c.holeAlong,c.holeIn+c.hole/2+.9],0,fr(c.holeAlong))+'<line x1="'+f(P(c.holeAlong,c.holeIn)[0])+'" y1="'+f(P(c.holeAlong,c.holeIn)[1])+'" x2="'+f(P(c.holeAlong,c.holeIn+c.hole/2+.95)[0])+'" y2="'+f(P(c.holeAlong,c.holeIn+c.hole/2+.95)[1])+'" stroke="#98a2b3" stroke-width=".8" stroke-dasharray="4 3"/>'+
        dim('holeIn',[c.holeAlong+c.hole/2+.7,0],[c.holeAlong+c.hole/2+.7,c.holeIn],0,fr(c.holeIn));
    }
  }else{
    var Hu=(y0-8)/sc,Wv=(W-x0-8)/sc;glass=[[-Hu,0],[Hu,0],[Hu,Wv],[-Hu,Wv]];
    var half=span/2;
    edges=c.type==='holes'?[[-Hu,0,Hu,0]]:os?(os.lo<=os.hi?[[-Hu,0,os.lo-half,0],[os.hi-half,0,Hu,0]]:[[-Hu,0,Hu,0]]):[[-Hu,0,-half,0],[half,0,Hu,0]];
    if(c.type==='notch'){
      ds+=dim('depth',[half,0],[half,c.depth],-(opt.simple?12:52*K),fr(c.depth),!opt.simple)+dim('length',[-half,0],[half,0],-(opt.simple?14:58*K),fr(c.length));
      /* От кромки до центров — над пазом, под глубиной, как на листе CRL; к нему — пунктир от центра отверстия. */
      if(!opt.simple&&c.corners==='holes')ds+=dim('toCentre',[half,0],[half,c.toCentre],-26*K,fr(c.toCentre))+(function(){var C0=P(c.centres/2,c.toCentre),T0=P(half,c.toCentre),y=T0[1]-26*K-5;return '<line x1="'+f(C0[0])+'" y1="'+f(C0[1])+'" x2="'+f(C0[0])+'" y2="'+f(y)+'" stroke="#98a2b3" stroke-width=".8" stroke-dasharray="4 3"/>';})()+dim('centres',[-c.centres/2,c.toCentre],[c.centres/2,c.toCentre],-(c.toCentre*sc+30*K),fr(c.centres),true)+note('hole',[c.centres/2+c.hole*.9,c.toCentre+c.hole*.95],'Ø '+fr(c.hole),[c.centres/2+c.hole*.35,c.toCentre+c.hole*.35])+cross(-c.centres/2,c.toCentre)+cross(c.centres/2,c.toCentre);
      if(!opt.simple&&c.corners==='radius')ds+=note('r',[half+.15,c.depth+.3],'R '+fr(c.r));
    }else if(c.type==='slot'){
      ds+=dim('opening',[-c.opening/2,0],[c.opening/2,0],-(opt.simple?14:34),fr(c.opening))+dim('toCentre',[c.hole/2+.05,0],[c.hole/2+.05,c.toCentre],-(opt.simple?18:40),fr(c.toCentre),!opt.simple)+cross(0,c.toCentre);
      if(!opt.simple)ds+=note('hole',[c.hole*.9,c.toCentre+c.hole*.8],'Ø '+fr(c.hole),[c.hole*.35,c.toCentre+c.hole*.35]);
    }else if(os){
      /* Свой вырез: общая длина вдоль кромки и глубина; отверстие — Ø и от кромки. */
      ds+=dim('length',[-half,0],[half,0],-(opt.simple?14:58*K),fr16(os.len))+dim('depth',[half,0],[half,os.deep],-(opt.simple?12:52*K),fr16(os.deep),!opt.simple);
      /* R дуг — на картинке тоже (владелец 11.12.2026: «на шаблоне радиус не появился»); подпись — снаружи дуги, выноска к ней. */
      if(!opt.simple)shapeHwOwnArcs(c).forEach(function(a,i){var at=[a.mid[0]+a.dir[0]*.55*(1+i*.4),a.mid[1]+a.dir[1]*.55*(1+i*.4)];ds+=note('arc'+i,at,(a.n>1?a.n+' × ':'')+'R '+fr16(a.r),a.mid);});
      if(c.hole&&c.holeAlong&&c.holeIn){var hu=c.holeAlong-half;ds+=cross(hu,c.holeIn);if(!opt.simple)ds+=note('hole',[hu+c.hole*.9,c.holeIn+c.hole*.95],'Ø '+fr(c.hole),[hu+c.hole*.35,c.holeIn+c.hole*.35])+dim('holeIn',[hu,0],[hu,c.holeIn],-(c.hole/2*sc+22),fr(c.holeIn),true)+dim('holeAlong',[-half,c.holeIn],[hu,c.holeIn],c.holeIn*sc+(os.deep-c.holeIn)*sc+30*K,fr(c.holeAlong),true);}
    }else if(c.type==='holes'){
      var us=c.count===2?[-c.centres/2,c.centres/2]:[0];
      ds+=us.map(function(u){return cross(u,c.toCentre);}).join('')+dim('toCentre',[us[us.length-1],0],[us[us.length-1],c.toCentre],-(c.hole/2*sc+22),fr(c.toCentre),true);
      if(c.count===2)ds+=dim('centres',[-c.centres/2,c.toCentre],[c.centres/2,c.toCentre],-(c.toCentre*sc+(opt.simple?14:30)),fr(c.centres),true);
      if(!opt.simple)ds+=note('hole',[us[0]+c.hole*.9,c.toCentre-c.hole*.95],'Ø '+fr(c.hole),[us[0]+c.hole*.35,c.toCentre-c.hole*.35]);
    }
  }
  var pt=function(q){var p=P(q[0],q[1]);return f(p[0])+','+f(p[1]);};
  var edgeSvg=edges.map(function(e){var a=P(e[0],e[1]),b=P(e[2],e[3]);return '<line x1="'+f(a[0])+'" y1="'+f(a[1])+'" x2="'+f(b[0])+'" y2="'+f(b[1])+'" stroke="'+INK+'" stroke-width="1.6"/>';}).join('');
  var label=corner?'<text x="'+(x0+4)+'" y="'+(y0-40)+'" font-size="11" fill="#667085">'+(c.type==='patch'?'Top edge':'Edge')+'</text>':'<text x="'+(x0-6)+'" y="16" font-size="11" fill="#667085" text-anchor="end">Edge</text>';
  return '<svg class="shape-hw-picture" viewBox="0 0 '+W+' '+H+'" width="'+W+'" height="'+H+'" font-family="Arial"><defs>'+mk(DIM,'a')+mk(HL,'h')+'</defs><polygon points="'+glass.map(pt).join(' ')+'" fill="'+GL+'"/>'+
    shapeHwUnionSvg(shapeHwCutShapes(c),P,sc,1.6,INK,corner)+edgeSvg+ds+(opt.simple?'':label)+'</svg>';
}
/* ---------- DXF «With cutouts»: стекло без вырезов фурнитуры ----------
   Фигуры выреза в координатах формы (дюймы): o — как в shapeHwCutSvgOnGlass, без sc. Круг — многоугольником (прогиб хорды
   до 1/2048″); отверстие внутри стекла (hole) остаётся кругом — в DXF оно CIRCLE на слое HOLES. arcs — окружности дуг
   ({cx, cy, r}) для точных чисел в DXF. */
function shapeHwCutShapesAt(c,o){
  var P=function(u,v){return [o.x+o.tx*u+o.nx*v,o.y+o.ty*u+o.ny*v];};
  return shapeHwCutShapes(c,{off:!!o.off}).map(function(s){
    if(s.k==='poly')return {k:'poly',pts:s.pts.map(function(q){return P(q[0],q[1]);}),arcs:(s.arcs||[]).map(function(a){var C=P(a.u,a.v);return {cx:C[0],cy:C[1],r:a.r};})};
    var C=P(s.u,s.v),pts=shapeHwArcPts(C,s.r,0,2*Math.PI);pts.pop();if(pts.length<72){pts=[];for(var i=0;i<72;i++){var a=i/72*Math.PI*2;pts.push([C[0]+s.r*Math.cos(a),C[1]+s.r*Math.sin(a)]);}}
    return {k:'circle',c:C,r:s.r,hole:!!s.hole,pts:pts};
  });
}
/* Точка внутри многоугольника (луч). */
function shapeHwIn(p,P){var c=false;for(var i=0,j=P.length-1;i<P.length;j=i++){var a=P[i],b=P[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;}
/* Контур стекла G минус многоугольники cuts (пазы, окна, отверстия контуром). Стороны режутся во всех точках пересечения и
   на концах совпадающих (коллинеарных) отрезков; кусок остаётся, если по одну его сторону — стекло без вырезов, а по другую —
   нет (проба на 1e-5″ слева и справа). Так совпадающие стороны, две одинаковые метки и паз вровень с углом не ломают контур
   (аудит 10.12.2026: снималось 60 вместо 6, 3000 вместо 2992). Ответ: {ok, loops} — петли по убыванию площади, внешняя против
   часовой, окна по часовой; ok = false — петля не замкнулась, файл не давать. */
function shapeHwGlassMinus(G,cuts){
  var area=function(P){var a=0;for(var i=0;i<P.length;i++){var p=P[i],q=P[(i+1)%P.length];a+=p[0]*q[1]-q[0]*p[1];}return a/2;};
  var polys=[G].concat((cuts||[]).filter(function(P){return P&&P.length>2;})),E=1e-5;
  var region=function(x){if(!shapeHwIn(x,G))return false;for(var k=1;k<polys.length;k++)if(shapeHwIn(x,polys[k]))return false;return true;};
  var all=polys.map(function(P){return P.map(function(p,i){return [p,P[(i+1)%P.length]];});}),pieces=[],seen={};
  all.forEach(function(S,pi){S.forEach(function(s){
    var a=s[0],b=s[1],dx=b[0]-a[0],dy=b[1]-a[1],L2=dx*dx+dy*dy;if(L2<1e-18)return;var ts=[0,1];
    all.forEach(function(T,qi){if(qi===pi)return;T.forEach(function(t){
      var ex=t[1][0]-t[0][0],ey=t[1][1]-t[0][1],den=dx*ey-dy*ex,wx=t[0][0]-a[0],wy=t[0][1]-a[1];
      if(Math.abs(den)<1e-12){
        /* Параллельные: если на одной прямой — режем по концам чужого отрезка. */
        if(Math.abs(wx*dy-wy*dx)/Math.sqrt(L2)>1e-7)return;
        [t[0],t[1]].forEach(function(q){var u=((q[0]-a[0])*dx+(q[1]-a[1])*dy)/L2;if(u>1e-9&&u<1-1e-9)ts.push(u);});return;}
      var u=(wx*ey-wy*ex)/den,v=(wx*dy-wy*dx)/den;
      if(u>1e-9&&u<1-1e-9&&v>=-1e-9&&v<=1+1e-9)ts.push(u);});});
    ts.sort(function(x,y){return x-y;});
    var L=Math.sqrt(L2),nx=-dy/L,ny=dx/L;
    for(var k=0;k<ts.length-1;k++){if(ts[k+1]-ts[k]<1e-9)continue;
      var p=[a[0]+dx*ts[k],a[1]+dy*ts[k]],q=[a[0]+dx*ts[k+1],a[1]+dy*ts[k+1]],m=[(p[0]+q[0])/2,(p[1]+q[1])/2];
      var fl=region([m[0]+nx*E,m[1]+ny*E]),fr=region([m[0]-nx*E,m[1]-ny*E]),pc=fl&&!fr?[p,q]:fr&&!fl?[q,p]:null;if(!pc)continue;
      var key=pc.map(function(z){return Math.round(z[0]*1e6)+','+Math.round(z[1]*1e6);}).join('>');if(seen[key])continue;seen[key]=1;pieces.push(pc);}
  });});
  var used=pieces.map(function(){return false;}),loops=[],ok=true,near=function(p,q){return Math.abs(p[0]-q[0])<1e-6&&Math.abs(p[1]-q[1])<1e-6;};
  for(var i=0;i<pieces.length;i++){if(used[i])continue;
    var loop=[pieces[i][0]],cur=pieces[i],closed=false;used[i]=true;
    for(var guard=0;guard<=pieces.length;guard++){
      if(near(cur[1],loop[0])){closed=true;break;}
      var nx=-1;for(var j=0;j<pieces.length;j++)if(!used[j]&&near(pieces[j][0],cur[1])){nx=j;break;}
      if(nx<0)break;loop.push(pieces[nx][0]);used[nx]=true;cur=pieces[nx];}
    if(!closed)ok=false;
    if(loop.length>2)loops.push(loop);}
  return {ok:ok&&loops.length>0,loops:loops.sort(function(x,y){return Math.abs(area(y))-Math.abs(area(x));})};
}
