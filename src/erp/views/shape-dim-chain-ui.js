/* =====================================================================
   erp/views/shape-dim-chain-ui · размерные линии чертежа: отверстия, фурнитура, вырез, штамп
   Одна размерная линия на все случаи (shapeDimChainSvg): стрелки с засечками, число вдоль, поперёк или прямо, выносные,
   поворот вдоль косой кромки. Пара размеров точки от двух кромок (shapePointDims), ряды размеров у отверстий на одной линии,
   C-C пары и тройки. Меню у числа размера: − / + / ↻ / hide, у фурнитуры на скосе — вдоль кромки / ↔ / ↕, у отверстия, окна и
   штампа от косой кромки — от кромки / ↔ / ↕ (размер под прямым углом — повёрнутой цепочкой: shapePointSlantDim). Старое оформление
   (sDraft.dims, до v5.378) переносится в sDraft.drawingLayout при первой правке. Только чертёж: рез и цену не трогает.
   Вынесено из view/sales/shape-ui 15.12.2026 без смены поведения.
   IN : рамка чертежа T (modules/shape/drawing), подписи и их места (modules/shape/annotate: shapeAnnItem, shapeAnnLineItem);
        выбор оператора — shape-mark-dims-ui; ввод числа с чертежа и закрытие меню без пересборки — shape-label-layout-ui
   OUT: shapeDimChainSvg — размерная линия (и modules/shape/slope-outs); shapePointDims, shapeHoleRows, shapeHoleLanes,
        shapeHoleInternalDimsSvg — размеры меток; shapeDimArrowDefs; shapeMbAdopt — перенос старого оформления;
        SHAPE_DIM_STEP, shapeDimUi — шаг сдвига и «рисуем для экрана» (на печать меню не идут)
   ===================================================================== */

/* ---------- Размерные цепочки на чертеже ----------
   Одна реализация на всё: у отверстия их две, у фурнитуры одна вдоль кромки, у
   внутреннего выреза снова две — до ЦЕНТРА, как у отверстия. Раньше эта разметка
   была переписана трижды подряд внутри одной функции, и любая правка касалась
   только той копии, до которой дошли руки.

   Размер можно убрать с листа и отодвинуть от детали: владелец, «иногда патч
   прямо от края и странно указывать 0», и «было бы неплохо спрятать измерения
   или немного двигать их вперёд-назад». Скрытый размер не пропадает насовсем:
   пока элемент выбран, на его месте стоит пунктирный след — по нему размер и
   возвращают. */
const SHAPE_DIM_STEP=14;
/* Панель управления размером и след скрытого размера — это ИНТЕРФЕЙС, а не
   чертёж. На печать и в скачиваемый SVG они уходить не должны: лист получает
   деталь, а не следы работы оператора. Флаг снимается на время сборки
   непечатной разметки. */
let shapeDimUi=true;
/* Меню закрывается кликом мимо него — так ведёт себя любое меню, и без этого
   оно оставалось раскрытым до повторного клика по самому размеру.
   Слушатель ставится ОДИН раз на документ: render() пересоздаёт разметку, и
   обработчик, повешенный на узел, пережил бы ровно одну перерисовку. */
if(typeof document!=='undefined'&&document.addEventListener)document.addEventListener('click',function(ev){
  if(!sDimEdit&&!sMetricDimEdit&&!sLayoutEdit)return;
  var t=ev&&ev.target;
  var inside='.shape-dim-menu,.shape-mi-prod-dims,.shape-dim-ghost,.shape-dim-controls,.shape-inch-primary-movable,.shape-layout-item,'
    +'.shape-hidden-layout';
  if(t&&t.closest&&t.closest(inside))return;
  /* Открыто только меню числа и в нём ничего не набрано — закрыть его на готовом чертеже, без render() (shapeLayoutMenuQuick). */
  var only=!sDimEdit&&!sMetricDimEdit&&!sShapeLayoutTyped,was=sLayoutEdit&&sLayoutEdit.key;
  sDimEdit=null;sMetricDimEdit=null;sLayoutEdit=null;
  if(only&&shapeLayoutMenuQuick(null,was))return;
  render();
});
function shapeDimArrowDefs(){
  /* Наконечник — графит размеров (SHAPE_DIM_INK), размер как у прежних красных при линии 1,8 (владелец 11.12.2026: «как красные
     по размеру, а не сменить тип»); в единицах листа — один и тот же у любой толщины линии. */
  return `<defs><marker id='shapeMiDimArrow' viewBox='0 0 8 8' refX='8' refY='4' markerUnits='userSpaceOnUse' markerWidth='9'`
    +` markerHeight='9' orient='auto-start-reverse'><path d='M0,0 L8,4 L0,8 Z' fill='${SHAPE_DIM_INK}'/></marker></defs>`;
}
function shapeDimIsActive(id,axis){return !!(sDimEdit&&sDimEdit.id===id&&sDimEdit.axis===axis);}
/* Панель шириной ~130 держим внутри листа: у размера, отодвинутого к самому
   краю, она иначе уезжает за границу картинки и становится некликабельной. */
function shapeDimMenuX(x,T,by){
  var half=by!=null?106:70,w=(T&&T.vw)||690;
  return Math.max(half,Math.min(w-half,x));
}
/* Панель у самого размера: владелец просил, чтобы опция появлялась по нажатию
   на измерение, а не пряталась в карточке. Те же кнопки есть и в карточке —
   скрытый размер иначе было бы нечем вернуть.
   У фурнитуры на скосе (by задан) — ещё три: вдоль кромки, ↔, ↕. */
function shapeDimMenuSvg(id,axis,cx,cy,by){
  var hidden=shapeDimHidden(sDraft,id,axis);
  /* Знаки вместо слов: цифры размеров выросли до 14 px, и «closer / further /
     hide» перестали помещаться в свои кнопки — слова налезали друг на друга.
     − двигает размер ближе, + дальше, как в карточке Fabrication. */
  /* ↻ — у видимого числа: спрятанное поворачивать незачем. */
  var btns=[{t:'−',a:shapeNudgeDim,v:-1},{t:'+',a:shapeNudgeDim,v:1}];
  var w=[24,24];
  if(!hidden){btns.push({t:'↻',a:shapeTurnDim,v:null});w.push(26);}
  btns.push({t:hidden?'show':'hide',a:shapeToggleDimHide,v:null});w.push(hidden?46:38);
  if(by!=null)[['edge','',40],['↔','h',26],['↕','v',26]].forEach(function(b){btns.push({t:b[0],by:b[1]});w.push(b[2]);});
  var total=w.reduce(function(n,x){return n+x;},0),h=20,x0=cx-total/2,run=0;
  var sid=String(id??''),sax=String(axis??'');
  var buttons=btns.map(function(b,i){
    var bx=x0+run;run+=w[i];
    var call=b.by!=null?onActStop('click',shapeSetDimBy,sid,b.by,sax):b.v==null?onActStop('click',b.a,sid,sax):onActStop('click',b.a,sid,sax,b.v);
    return `<g class='shape-dim-btn${b.by!=null&&b.by===by?' on':''}' ${call}><rect x='${bx}' y='${cy-h/2}' width='${w[i]}' height='${h}' rx='4'/>`
      +`<text x='${bx+w[i]/2}' y='${cy+4}' text-anchor='middle'>${b.t}</text></g>`;
  }).join('');
  /* Клик по самой панели дальше не идёт: она лежит ВНУТРИ группы метки, а у той
     свой обработчик — он сбрасывал выбор, и панель закрывалась от попадания по
     собственному фону. */
  return `<g class='shape-dim-menu' data-menu-key='dim:${esc(sid)}:${esc(sax)}' ${onAct('click',actStop,EVENT)}>`
    +`<rect x='${x0-4}' y='${cy-h/2-4}' width='${total+8}' height='${h+8}' rx='7'/>${buttons}</g>`;
}
/* Размеры раскладки (mb:…) — обычные размеры чертежа, тот же готовый механизм, что у габаритов листа в мм
   (shapeAnnLineItem + shapeAnnItem; владелец, 09.12.2026: «у нас есть уже готовый интерфейс с двигающимися линиями по осям —
   зачем выдумывать что-то новое»). За линию — весь размер поперёк себя (drawingLayout[id|line]), выноски до прежнего места;
   за число — вдоль линии или прямо от неё, одна ось за раз, с выноской (drawingLayout[id]: dx, dy, scale, turn, hide);
   A− / A+ / ↻ / Hide / Reset — меню числа, Hide / Reset — меню линии. Прежние −/+ / hide / ↻ (sDraft.dims, до v5.378)
   читаются, пока размер не тронули: сдвиг — линии, Hide и ↻ — числу; первая правка переносит их сюда (shapeMbAdopt).
   Оформление листа, в отпечаток ревизии не входит. */
var SHAPE_MB_SEEN={};
function shapeMbLegacy(id,axis,dir,dimsId,vertical){
  var m=sDraft&&sDraft.drawingLayout,none={num:null,line:null},did=dimsId||id;
  if(m&&(m[id]||m[id+'|line'])){SHAPE_MB_SEEN[id]=null;return none;}
  var mm=String(id).indexOf('mm:')===0,old=(!mm||/^mi-sk-/.test(did))&&sDraft&&sDraft.dims&&sDraft.dims[did]&&sDraft.dims[did][axis];
  /* У отверстия из 2D sketch размеры положения спрятаны и на листе в мм: там стоят размеры из окна (18.12.2026). */
  if(mm&&old)old={hide:old.hide};
  var hide=!!old&&old.hide===true&&!shapeSketchHoleOff(sDraft,did);
  if(!old||!(+old.off||hide||+old.turn)){SHAPE_MB_SEEN[id]=null;return none;}
  var num={},line={},sh=Math.round(+old.off||0)*SHAPE_DIM_STEP*(dir||1),vert=vertical!=null?vertical:axis!=='h';
  if(sh){if(!vert)line.dy=sh;else line.dx=sh;}
  if(hide)num.hide=true;
  if(+old.turn)num.turn=+old.turn;
  SHAPE_MB_SEEN[id]={axis:axis,num:num,line:line,dims:did};
  return {num:Object.keys(num).length?num:null,line:Object.keys(line).length?line:null};
}
function shapeMbAdopt(key){
  var id=String(key).replace(/\|line$/,''),seen=SHAPE_MB_SEEN[id];if(!seen||!sDraft)return;
  var m=shapeLayoutMap();
  if(!m[id]&&Object.keys(seen.num).length)m[id]=Object.assign({},seen.num);
  if(!m[id+'|line']&&Object.keys(seen.line).length)m[id+'|line']=Object.assign({},seen.line);
  var did=seen.dims||id,d=sDraft.dims&&sDraft.dims[did];
  if(d&&d[seen.axis]){
    var r=d[seen.axis];
    delete r.off;delete r.hide;delete r.turn;
    if(!Object.keys(r).length)delete d[seen.axis];
    if(!Object.keys(d).length)delete sDraft.dims[did];
  }
  SHAPE_MB_SEEN[id]=null;
}
/* c = {lines — линия размера с засечками, a, b — её концы вдоль, pos — место поперёк, dir 'h' / 'v', text {svg, x, y} — число и
   его середина, from — точка линии для выноски, feet — выносные до линии там, где она сейчас (shapeDimWitness)}. */
function shapeMbDimItem(o,key,c){
  var lg=shapeMbLegacy(key,o.axis,o.dir,o.fabDims,o.vertical!=null?!!o.vertical:undefined);
  var m=(sDraft&&sDraft.drawingLayout)||{},lk=key+'|line',t=c.text||{svg:'',x:0,y:0},layout={},vw=o.T&&o.T.vw,vh=o.T&&o.T.vh;
  /* Линия и число не уходят за лист: иначе их не достать мышью, а Reset — в их меню. */
  /* m — запас от края: у линии 12 px, у числа 28 — чтобы на листе было всё число, а не его половина (аудит 10.12.2026). */
  var lim=function(r,x,y,m){
    if(!r||!(vw>24&&vh>24)||o.turn)return r;
    m=m||12;
    var dx=+r.dx||0,dy=+r.dy||0;
    var ex=Math.max(m-x,Math.min(vw-m-x,dx)),ey=Math.max(m-y,Math.min(vh-m-y,dy));
    return ex===dx&&ey===dy?r:Object.assign({},r,{dx:ex,dy:ey});
  };
  var along=(c.a+c.b)/2,line=lim(m[lk]||lg.line,c.dir==='h'?along:c.pos,c.dir==='h'?c.pos:along);
  var lx=line&&+line.dx||0,ly=line&&+line.dy||0;
  layout[lk]=line;
  layout[key]=lim(m[key]||lg.num,t.x+lx,t.y+ly,28);
  var opts={layout:layout,interactive:!!shapeDimUi,layoutSelected:shapeDimUi&&sLayoutEdit?sLayoutEdit.key:null,vw:o.T&&o.T.vw};
  /* Цепочка вдоль косой кромки (o.turn): линия и число — в повёрнутых осях, тянутся вдоль и поперёк самой кромки; меню
     встаёт прямо (shapeMenusOnTop). */
  var wrap=function(svg,cls){
    if(svg&&o.turn)svg=`<g transform='translate(${o.turn.x} ${o.turn.y}) rotate(${o.turn.ang})'>${svg}</g>`;
    if(!svg)return '';
    return `<g class='${cls||'shape-mi-prod-dims'+(o.cls?' '+o.cls:'')}' data-mb-dim='${esc(key)}'>${svg}</g>`;
  };
  var label=`<g class='shape-mb-num'>${t.svg}</g>`,hid=shapeAnnDimHidden(opts,key);
  /* Скрытый — только кружок «+» в редакторе, на печати ничего; размером он не считается. */
  if(hid){
    if(o.fabDims&&!o.selected&&!(sLayoutEdit&&sLayoutEdit.key===hid))return '';
    return wrap(shapeAnnItem(opts,hid,label,t.x,t.y),'shape-mb-hidden');
  }
  var number=shapeAnnItem(opts,key,label,t.x,t.y,{from:c.from,axis:'dim',vw:opts.vw,shift:c.dir==='h'?[0,ly]:[lx,0]});
  return wrap(shapeAnnLineItem(opts,key,c.lines+number,c.a,c.b,c.pos,c.dir,null,c.feet));
}
/* o = {id, axis, a:[x,y], b:[x,y], pos, dir, text, side, selected}
   axis 'h' — линия горизонтальна на y=pos, 'v' и 'e' — вертикальна на x=pos.
   dir — в какую сторону «дальше от детали».
   turn = {x, y, ang} — цепочка вдоль наклонной кромки: a, b и pos заданы в
   повёрнутых осях (начало в x, y, ось X под ang°), чертится с тем же поворотом;
   панель и след скрытого размера остаются прямыми.
   mid, lift — место числа горизонтального размера, flat — число вертикального
   прямо: короткий размер, где ему иначе стоять на кромке (shapePointDims).
   На листе в мм размеры фурнитуры остаются в дюймах — число со знаком ″.
   witness — выносные от a и b до цепочки; by — панель с выбором «вдоль / ↔ / ↕». */
/* Выносные размера, который тянут мышью (G3 плана 15.12, полоса 7 × 57: столбец размеров увели внутрь стекла, а выносные
   остались торчать за левой кромкой). Они не едут вместе с линией, а идут от измеряемой точки (зазор 6 px) до того места, где
   линия стоит СЕЙЧАС — как у косых в B1. Линия внутри стекла — и выносные внутри. */
function shapeDimWitness(o){return o.witness?{pts:[o.a,o.b],gap:6,over:0,cls:'shape-dim-tick'}:null;}
function shapeDimChainShift(o){return shapeDimOffset(sDraft,o.id,o.axis)*SHAPE_DIM_STEP;}
function shapeDimChainSvg(o){
  /* Направление приходит ЯВНО, а не из ключа оси. Ключ `e` у фурнитуры говорит
     «цепочка вдоль кромки» и о направлении не знает ничего: на левой и правой
     кромке она вертикальная, на верхней и нижней — горизонтальная. Пока
     направление выводилось из ключа, зажим на нижней кромке получал
     вертикальную линию с повёрнутым текстом и координатой Y, поставленной
     вместо X. */
  /* Лист в мм — свой набор мест подписей (ключ mm:…), как у остальных подписей мм-листа. */
  /* Размеры Fabrication (отверстие, фурнитура, окно, штамп) — тот же механизм, что у габарита и Muntin: линия и число тянутся
     мышью, клик по числу — поле ввода прямо на чертеже (владелец 11.12.2026: «если могу двигать линии, почему не могу двигать
     для фабрикатион»). Ключ — id:ось: у отверстия два размера. */
  var fab=!o.free&&String(o.id).indexOf(SHAPE_MUNTIN_DIM)!==0;
  var vertical=o.vertical!=null?!!o.vertical:o.axis!=='h',free=!!o.free||fab;
  var fkey=free?(shapeMbMm(o.T)?'mm:':'')+o.id+(fab?':'+o.axis:''):'',hidden=!free&&shapeDimHidden(sDraft,o.id,o.axis);
  if(fab){
    o=Object.assign({},o,{fabDims:o.id});
    SHAPE_LAYOUT_EDIT[fkey]=shapeEditUnits(shapeFabDimEdit(o.id,o.axis,{vertical:vertical,dir:o.dir||1}));
    /* Фурнитура на скосе: «вдоль кромки / ↔ / ↕» (владелец 02.12.2026) — те же кнопки в меню числа. */
    /* Отверстие, окно, штамп от косой кромки — те же три: от кромки, ↔, ↕ (владелец 16.12.2026). */
    if(o.by!=null)SHAPE_LAYOUT_EDIT[fkey].extra=[['edge',''],['↔','h'],['↕','v']].map(function(b){
      return [b[0],[shapeSetDimBy,String(o.id),b[1],String(o.axis)],b[0]==='edge'?40:26,b[1]===o.by];
    });
  }
  var pos=o.pos+(free?0:o.dir*shapeDimChainShift(o));
  var active=shapeDimUi&&shapeDimIsActive(o.id,o.axis);
  var pick=`${onActStop('click',shapeSelectDim,String(o.id??''),String(o.axis??''))}`;
  var turn=o.turn,rad=turn?turn.ang*Math.PI/180:0;
  var at=function(x,y){
    if(!turn)return [x,y];
    return [turn.x+x*Math.cos(rad)-y*Math.sin(rad),turn.y+x*Math.sin(rad)+y*Math.cos(rad)];
  };
  if(hidden){
    /* След скрытого размера. Видно только когда элемент выбран — иначе лист
       остаётся чистым, ради чего размер и убирали. На печати следа нет вообще. */
    if(!o.selected||!shapeDimUi)return '';
    var ghost=at(vertical?pos:(o.a[0]+o.b[0])/2,vertical?(o.a[1]+o.b[1])/2:pos),gx=ghost[0],gy=ghost[1];
    var menu=active?shapeDimMenuSvg(o.id,o.axis,shapeDimMenuX(gx,o.T,o.by),gy+(vertical?0:22),o.by):'';
    return `<g class='shape-dim-ghost${o.cls?' '+o.cls:''}' ${pick}><circle cx='${gx}' cy='${gy}' r='7'/>`
      +`<text x='${gx}' y='${gy+3.5}' text-anchor='middle'>+</text></g>`+menu;
  }
  /* На скошенной фигуре место числа выбирает план листа (shapeSlopeChainSpot). */
  if(o.T&&o.T.collect){
    /* Спрятанный размер отверстия из 2D sketch места не держит: там стоят размеры из окна (shape/sketch-notes). */
    if(/^mi-sk-/.test(o.id)&&shapeFabDimHidden(o.id,o.axis))return '';
    o.T.collect.push(Object.assign({},o,{vertical:vertical,T:{metric:o.T.metric||o.T.inchMark}}));
    return '';
  }
  var spot=o.T&&o.T.plan&&o.T.plan.dim[o.id+':'+o.axis]||{d:0,side:o.side,flat:o.flat},side=spot.side;
  var body,menuX,menuY;
  /* Рыска на конце стрелки — короткая засечка поперёк размерной линии. По ней
     видно, до какой ТОЧКИ размер, а не примерно куда смотрит остриё; в цепочке
     из нескольких размеров засечки соседей сходятся в одну общую границу.
     trimA / trimB подрезают НАРИСОВАННЫЙ конец, когда он упирается в отверстие:
     окружность залита белым и рисуется поверх, так что стрелка в самом центре
     просто не видна. Замеряется всё равно от центра до центра. */
  /* Кегль приходит извне, когда подпись не влезает в свой промежуток: у
     раскладки просветы бывают узкие, и подпись наезжала на соседнюю. */
  var fs=o.fs?` font-size='${o.fs}'`:'',text=esc(shapeSlopeChainText(o));
  /* 6 и 9 на повороте стоят прямо (shapeUpright): поворот числа на листе — свой и группы turn; кегль листа 18. */
  var F18=+o.fs||18,tilt=(o.turn?+o.turn.ang||0:0)-90;
  /* ↻ чертёжника (dims.<id>.<axis>.turn): число поворачивается вокруг своей середины на листе. */
  /* Размер раскладки (free) поворачивает ↻ своего числа — turn в drawingLayout (shapeMbDimItem). */
  var own=(sDraft&&sDraft.dims&&sDraft.dims[o.id]&&sDraft.dims[o.id][o.axis])||{};
  var dturn=free?0:+own.turn||0,tw=dimPrintWide(text).length*F18*.6,tc=null;
  /* Число и его середина: tc нужен размеру, который тянут мышью (shapeMbDimItem). */
  var spin=function(svg,cx,cy){
    tc={svg:svg,x:cx,y:cy};
    return dturn?`<g transform='rotate(${dturn} ${cx} ${cy})'>${svg}</g>`:svg;
  };
  var TICK=5,trimA=+o.trimA||0,trimB=+o.trimB||0;
  if(!vertical){
    var mid=(o.mid!=null?o.mid:(o.a[0]+o.b[0])/2)+spot.d,lift=+o.lift||0,sx=o.b[0]>=o.a[0]?1:-1,ax=o.a[0],bx=o.b[0];
    var ty=pos+(side>0?Math.max(19,lift+15):-Math.max(11,lift+3));
    if(Math.abs(bx-ax)>trimA+trimB+6){ax+=sx*trimA;bx-=sx*trimB;}
    var hLines=`<line x1='${ax}' y1='${pos}' x2='${bx}' y2='${pos}' marker-start='url(#shapeMiDimArrow)' marker-end='url(#shapeMiDimArrow)'/>
      <line class='shape-dim-tick' x1='${ax}' y1='${pos-TICK}' x2='${ax}' y2='${pos+TICK}'/>
      <line class='shape-dim-tick' x1='${bx}' y1='${pos-TICK}' x2='${bx}' y2='${pos+TICK}'/>
      <line class='shape-dim-hit' x1='${ax}' y1='${pos}' x2='${bx}' y2='${pos}'/>
      `;
    /* upright — число поперёк линии: короткий размер, где вдоль ему не встать. */
    var hx=mid+6,hy=pos-12;
    var hText=o.upright
      ?spin(`<text x='${hx}' y='${hy}' text-anchor='start' transform='rotate(-90 ${hx} ${hy})${shapeUpright(text,tilt,hx+tw/2,hy-F18*.35)}'>${text}</text>`,hx-F18*.35,hy-tw/2)
      :spin(`<text x='${mid}' y='${ty}' text-anchor='middle'${fs}>${text}</text>`,mid,ty-F18*.35);
    body=`${hLines}${hText}`;
    /* Панель — за числом, не на нём: над числом над линией, под числом под линией (аудит 08.12.2026: размер отверстия). */
    menuX=mid;menuY=side>0?ty+22:ty-31;
    if(free){
      return shapeMbDimItem(o,fkey,{lines:hLines,a:ax,b:bx,pos:pos,dir:'h',text:tc,from:[mid,pos],feet:shapeDimWitness(o)});
    }
  }else{
    var midY=(o.mid!=null?o.mid:(o.a[1]+o.b[1])/2)+spot.d,tx=pos+(side>0?19:-19);
    var sy=o.b[1]>=o.a[1]?1:-1,ay=o.a[1],by=o.b[1];
    if(Math.abs(by-ay)>trimA+trimB+6){ay+=sy*trimA;by-=sy*trimB;}
    var vLines=`<line x1='${pos}' y1='${ay}' x2='${pos}' y2='${by}' marker-start='url(#shapeMiDimArrow)' marker-end='url(#shapeMiDimArrow)'/>
      <line class='shape-dim-tick' x1='${pos-TICK}' y1='${ay}' x2='${pos+TICK}' y2='${ay}'/>
      <line class='shape-dim-tick' x1='${pos-TICK}' y1='${by}' x2='${pos+TICK}' y2='${by}'/>
      <line class='shape-dim-hit' x1='${pos}' y1='${ay}' x2='${pos}' y2='${by}'/>
      `;
    /* flat — число вертикального размера прямо, сбоку от линии. */
    var flatX=pos+(side>0?8+tw/2:-8-tw/2);
    var vText=spot.flat
      ?spin(`<text x='${pos+(side>0?8:-8)}' y='${midY+6}' text-anchor='${side>0?'start':'end'}'${fs}>${text}</text>`,flatX,midY+6-F18*.35)
      :spin(`<text x='${tx}' y='${midY}' text-anchor='middle'${fs} transform='rotate(-90 ${tx} ${midY})${shapeUpright(text,tilt,tx,midY-F18*.35)}'>${text}</text>`,tx-F18*.35,midY);
    body=`${vLines}${vText}`;
    /* Панель — под числом и от стекла наружу, а не на числе: после ↻ видно, как оно повернулось. */
    menuX=(spot.flat?flatX:tx)+(side>0?46:-46);
    menuY=midY+(spot.flat?6:tw/2)+24;
    if(free){
      return shapeMbDimItem(o,fkey,{lines:vLines,a:ay,b:by,pos:pos,dir:'v',text:tc,from:[pos,midY],feet:shapeDimWitness(o)});
    }
  }
  /* Панель с выбором шире обычной: у прямого размера она встаёт мимо числа. */
  if(o.by&&vertical){menuX=pos;menuY=Math.max(o.a[1],o.b[1])+26;}
  else if(o.by&&!(o.side>0))menuY=Math.max(16,pos-44);
  /* Выносные от кромки до цепочки: без них не видно, от какого угла мерить. */
  if(o.witness)body=[o.a,o.b].map(function(p){
    return vertical
      ?`<line class='shape-dim-tick' x1='${p[0]+o.dir*6}' y1='${p[1]}' x2='${pos}' y2='${p[1]}'/>`
      :`<line class='shape-dim-tick' x1='${p[0]}' y1='${p[1]+o.dir*6}' x2='${p[0]}' y2='${pos}'/>`;
  }).join('')+body;
  if(turn){
    body=`<g transform='translate(${turn.x} ${turn.y}) rotate(${turn.ang})'>${body}</g>`;
    var menuAt=at(menuX,pos+o.dir*62);menuX=menuAt[0];menuY=menuAt[1];
  }
  var menu=active?shapeDimMenuSvg(o.id,o.axis,shapeDimMenuX(menuX,o.T,o.by),menuY,o.by):'';
  return `<g class='shape-mi-prod-dims${active?' active':''}${o.cls?' '+o.cls:''}' ${pick}>${body}</g>`+menu;
}

/* Пара размеров точки стекла — отверстия, центра выреза, штампа — от двух кромок.
   Оба идут по СВОИМ линиям точки: горизонтальный по её ряду, вертикальный по
   столбцу; линия не доходит до рисунка точки (trim). Число короче своей линии не
   ложится на кромку: встаёт внутрь стекла, у короткого вертикального — прямо.
   lane — ряд вертикального размера: у отверстий на одной вертикали линии
   расходятся внутрь стекла.
   o = {id, at:[x,y], h, v — кромки отсчёта, right, top, hText, vText, trim:[по
   ряду, по столбцу], lane, half, selected, T}. */
function shapePointDims(o){
  var x=o.at[0],y=o.at[1],trim=o.trim||[0,0],ch=10.8,hw=dimPrintWide(o.hText).length*ch,vw=dimPrintWide(o.vText).length*ch;
  var room=Math.abs(x-o.h),span=Math.abs(y-o.v),toward=o.right?1:-1,lane=+o.lane||0;
  /* Отверстия одного ряда с отсчётом от одной кромки: второе и дальше — своей строкой, иначе «10 30» читается цепочкой. */
  var row=+o.row||0;
  var up=o.top?1:-1;
  var h={id:o.id,axis:'h',a:[o.h,y],b:[x,y],pos:y+up*row*26,dir:up,side:up,trimB:row?0:trim[0],witness:!!row,
    text:o.hText,selected:o.selected,T:o.T};
  /* У выреза (half — полширины на листе) — за ним. */
  if(room<hw+8){
    h.mid=o.half?x-toward*(o.half+8+hw/2):o.h-toward*(8+hw/2);
    h.lift=o.rad!=null?o.rad:trim[1];
  }
  var v={id:o.id,axis:'v',vertical:true,a:[o.h,o.v],b:[x,y],pos:x-toward*shapeHoleLaneShift(lane,room),dir:lane?-toward:toward,
    side:toward,trimB:lane?0:trim[1],text:o.vText,selected:o.selected,T:o.T,witness:!!lane};
  if(lane){v.side=-toward;v.a=[x,o.v];}
  else if(span<vw+6){v.flat=true;if(room<vw+16)v.side=-toward;}
  else if(room<30)v.side=-toward;
  var pos=o.pos||{};
  if(pos.hBy!=null)h.by=pos.hBy;
  if(pos.vBy!=null)v.by=pos.vBy;
  return (shapePointSlantDim(o,'h')||shapeDimChainSvg(h))+(shapePointSlantDim(o,'v')||shapeDimChainSvg(v));
}
/* Размер от косой кромки не по своей оси (shapeRefDim: под прямым углом к кромке, ↕ у Left / Right, ↔ у Bottom / Top) —
   прямо от основания на кромке до точки; под прямым углом — повёрнутой цепочкой, как у фурнитуры на скосе. По своей оси
   ('' у прямой кромки, ↔ у Left, ↕ у Bottom) — обычная пара shapePointDims. */
function shapePointSlantDim(o,axis){
  var pos=o.pos||{},dim=axis==='h'?pos.hDim:pos.vDim;
  if(!dim||!dim.slant||dim.mode===axis)return '';
  var F=shapeAt(o.T,dim.foot),X=o.at,trim=(o.trim||[0,0])[axis==='h'?0:1];
  var c={id:o.id,axis:axis,text:axis==='h'?o.hText:o.vText,selected:o.selected,T:o.T,by:axis==='h'?pos.hBy:pos.vBy,trimB:trim};
  if(dim.mode!=='n'){
    var vert=dim.mode==='v';
    return shapeDimChainSvg(Object.assign(c,{vertical:vert,a:F,b:X,pos:vert?X[0]:X[1],dir:-1,side:-1}));
  }
  var dx=X[0]-F[0],dy=X[1]-F[1],len=Math.hypot(dx,dy);if(!(len>1))return '';
  var flip=dx<0||dx===0&&dy<0,from=flip?X:F,ang=Math.atan2(flip?-dy:dy,flip?-dx:dx)*180/Math.PI;
  return shapeDimChainSvg(Object.assign(c,{vertical:false,a:[0,0],b:[len,0],pos:0,dir:-1,side:-1,trimA:flip?trim:0,trimB:flip?0:trim,
    turn:{x:from[0],y:from[1],ang:ang}}));
}
function shapeHoleRows(T,g){
  var rows=shapeManufacturingItems().map(function(item){
    var pos=item.type==='hole'&&!shapeFabDimManual(item.id,'h')&&shapeManufacturingHolePosition(item,g);
    if(pos&&pos.hDim.mode!=='h')return null;
    return pos&&{id:item.id,y:shapeAt(T,[item.x,item.y])[1],ref:pos.hRef+pos.vRef+pos.hDatum,d:pos.hDistance};
  }).filter(Boolean).sort(function(a,b){return a.d-b.d;}),out={};
  rows.forEach(function(r,i){
    out[r.id]=rows.slice(0,i).filter(function(q){return q.ref===r.ref&&Math.abs(q.y-r.y)<20;}).length;
  });
  return out;
}
/* У края стекла число ближнего размера стоит внутри — дальний ряд уходит за него. */
function shapeHoleLaneShift(lane,room){return lane?lane*28+(room<30?20:0):0;}
/* Ряды вертикальных размеров отверстий: отверстия одной вертикали с отсчётом от
   одной кромки иначе ставят числа на одну линию («36 44»). Ближнее к кромке
   остаётся на своей линии; сдвинутый руками (− / +) размер не трогаем. */
function shapeHoleLanes(T,g){
  var rows=shapeManufacturingItems().map(function(item){
    var pos=item.type==='hole'&&!shapeFabDimManual(item.id,'v')&&shapeManufacturingHolePosition(item,g);
    if(pos&&pos.vDim.mode!=='v')return null;
    return pos&&{id:item.id,x:shapeAt(T,[item.x,item.y])[0],ref:pos.vRef+pos.hRef,d:pos.vDistance};
  }).filter(Boolean).sort(function(a,b){return a.d-b.d;}),out={};
  rows.forEach(function(r,i){
    out[r.id]=rows.slice(0,i).filter(function(q){return q.ref===r.ref&&Math.abs(q.x-r.x)<24;}).length;
  });
  return out;
}

/* Внутренний C-C идёт ПРЯМО от центра к центру: линия сама и есть измеряемое
   расстояние, поэтому выносные линии ей не нужны. Между центрами ничего нет,
   стрелки упираются точно в окружности. Сдвинуть линию с ряда, если она мешает,
   по-прежнему можно кнопками − / +. */
function shapeHoleInternalDimsSvg(item,centerPx,T,selected,sideRight,sideTop,alt){
  /* alt (B5) — другое место числа C-C, когда на своём оно садилось на число отступа: flip — другая сторона линии, t — доля
     линии, где стоит число (обычно середина). */
  alt=alt||{};var fl=alt.flip?-1:1,at=function(p,q,k){return alt.t==null?null:p[k]+(q[k]-p[k])*alt.t;};
  var count=shapeHoleCount(item);if(count===1||centerPx.length<count)return '';
  /* C-C — от центра до центра (11.12.2026): круг без заливки, линия видна внутри. */
  var r=0;
  if(shapeHoleIsRow(item)){
    /* Ряд (A5): один размер от первого центра до последнего, число — «шагов × шаг», как пишут в цеху (4 × 2). */
    var vertical=shapeHoleAxis(item)==='vertical',dir=fl*(vertical?(sideRight?-1:1):(sideTop?1:-1)),a=centerPx[0],b=centerPx[count-1];
    var pair=shapeDimChainSvg({id:item.id,axis:'c',vertical:vertical,a:a,b:b,pos:vertical?a[0]:a[1],dir:dir,side:dir,trimA:r,trimB:r,mid:at(a,b,vertical?1:0),
      text:(count>2?(count-1)+' × ':'')+shapeDrawingDim16(shapeHoleSpacing(item)),selected:selected,T:T});
    return `<g class='shape-hole-pair-dim'>${pair}</g>`;
  }
  /* Цифра вертикального C-C уходит в сторону ОТ базовой кромки — там же по ряду
     отверстия идёт размер положения, и две цифры садились друг на друга. */
  var lower=centerPx[0],upper=centerPx[1],third=centerPx[2],vDir=fl*(sideRight?-1:1),hDir=fl*(sideTop?1:-1);
  var verticalDim=shapeDimChainSvg({id:item.id,axis:'cv',vertical:true,a:lower,b:upper,pos:lower[0],dir:vDir,side:vDir,trimA:r,trimB:r,mid:at(lower,upper,1),
    text:shapeDrawingDim16(shapeHoleTripleVSpacing(item)),selected:selected,T:T});
  var horizontalDim=shapeDimChainSvg({id:item.id,axis:'ch',vertical:false,a:upper,b:third,pos:upper[1],dir:hDir,side:hDir,trimA:r,trimB:r,mid:at(upper,third,0),
    text:shapeDrawingDim16(shapeHoleTripleHSpacing(item)),selected:selected,T:T});
  return `<g class='shape-hole-pair-dim'>${verticalDim}${horizontalDim}</g>`;
}
