/* =====================================================================
   shape/annotate  ·  designer-port
   Производственные аннотации чертежа Shape: цепочки размеров по сторонам
   (включая скошенные края), базовые линии отвеса/уровня, локальные выноски
   уклона, машинные линии митры/фацета и вид сверху Front/Back Mitre.

   Перенесено из утверждённого автономного Designer
   (reference_shapes/01_SMART_SHAPE_APPROVED.html) БЕЗ изменения геометрии:
   контур по-прежнему строит shape/contour, здесь только отображение.

   ГЛАВНОЕ ОТЛИЧИЕ ОТ ПРОСТОГО ЧЕРТЕЖА:
   реальный уклон в 1/16″ на детали 72″ физически неразличим на экране, но
   для цеха это ключевой размер. Поэтому контур показывается с локальным
   усилением отклонения от отвеса/уровня, а размеры при этом печатаются
   ИСТИННЫЕ. Усиление — только визуальное, в раскрой и BOM не попадает.

   IN : result из ShapeModule.compute + рамка кадра F
   OUT: строка SVG
   Правило: файл не знает про цены, клиентов и заказы. Только вход→выход.
   Число, которое вверх ногами читается другим числом (6 и 9, 16 и 91), почти
   вертикально стоит прямо — shapeUpright, для всех подписей листа; любую подпись
   чертёжник поворачивает сам — ↻ в её меню, 90° за нажатие (владелец, 07.12.2026:
   на F92 «9» выреза читалась как «6»; «для всех цифр, не только для 6 и 9»).
   ===================================================================== */

/* ---------- формат размера: 9 15/16 → 9-15/16, как на чертежах цеха ---------- */
function shapeAnnDim(v){
  try{var a=Math.abs(+v||0);return dimPrint(a,String(dimIn16(a)).replace(/[″”"]/g,'').trim().replace(/^(\d+)\s+(\d+\/\d+)$/,'$1-$2'));}
  catch(e){return String(v==null?'':v);}
}
/* Кегль чертежа (владелец, 28.09.2026: «размеры чуточку увеличить», выбран
   18 для всех типов чертежей): цифры размеров и — ступенью меньше — подписи
   уклона, смещения, буквы сторон. */
var SHAPE_DIM_FONT=18,SHAPE_NOTE_FONT=16;
/* Белая подложка под подписью, которая садится на линии чертежа: пунктир
   габарита уходит под число, подпись не двигается (владелец, 28.09.2026). У
   каждой строки своя и по ширине числа: общая стирала и контур стекла рядом. */
function shapeAnnBg(boxes){
  return boxes.filter(Boolean).map(function(q){
    var w=(q.x2-q.x1)*.8-4;
    return '<rect class="shape-ann-bg" x="'+((q.x1+q.x2-w)/2).toFixed(1)+'" y="'+(q.y1+1).toFixed(1)+'" width="'+w.toFixed(1)+'" height="'+(q.y2-q.y1-2).toFixed(1)+'" fill="#fff" stroke="none"/>';
  }).join('');
}
/* Число, которое вверх ногами читается другим числом: 6 и 9, 16 и 91, 18 и 81, «(9)». Повёрнутым его не пишут —
   на F92 одинокая «9» выреза читалась как «6» (владелец, 07.12.2026, вариант B: «6 и 9 стоят прямо»). */
function shapeTurnsInto(txt){
  var s=String(txt).trim().replace(/^\((.*)\)$/,'$1');if(!/^[01689]+$/.test(s))return false;
  var t=s.split('').reverse().map(function(c){return c==='6'?'9':c==='9'?'6':c;}).join('');
  return t!==s&&t[0]!=='0';
}
/* Добавка в конец transform подписи txt, повёрнутой на ang°: такое число почти вертикально (90° ± 15°) встаёт
   прямо вокруг своей середины (cx, cy) в своих координатах — место на листе то же. Иначе пусто. Вдоль косой стороны
   (45–60°) число читается по стороне и остаётся как было; повернуть руками — ↻ в меню подписи. */
function shapeUpright(txt,ang,cx,cy){
  var a=((+ang||0)%180+180)%180;
  return a>=75&&a<=105&&shapeTurnsInto(txt)?' rotate('+(-ang)+' '+cx+' '+cy+')':'';
}
function shapeAnnText(x,y,txt,o){
  o=o||{};var rot=o.rot?' transform="rotate('+o.rot+' '+x+' '+y+')'+((o.anchor||'middle')==='middle'?shapeUpright(txt,o.rot,x,y-(o.size||11)*.35):'')+'"':'';
  return '<text x="'+x+'" y="'+y+'" text-anchor="'+(o.anchor||'middle')+'" font-size="'+(o.size||11)+'" fill="'+(o.color||'#101828')+'" font-family="Arial,sans-serif"'+(o.weight?' font-weight="'+o.weight+'"':'')+' stroke="#fff" stroke-width="'+(o.halo==null?3.2:o.halo)+'" stroke-linejoin="round" paint-order="stroke fill"'+rot+'>'+shapeXml(txt)+'</text>';
}
/* Экранное оформление дюймовых размеров. Смещение хранится отдельно от
   Shape definition и в машинные данные не попадает; в печать приходит только
   итоговая позиция, без кнопок интерфейса. */
function shapeAnnUiShift(opts,key){var rec=shapeLayoutRec(opts,key),n=rec.off!=null?+rec.off:(opts&&opts.offsets?+(opts.offsets[key]||0):0);return Math.max(-4,Math.min(8,isFinite(n)?n:0))*8;}
function shapeAnnUiMenu(opts,key,cx,cy,F){
  if(!opts||!opts.interactive||opts.selectedKey!==key)return '';
  var x=Math.max(34,Math.min((F&&F.vw||960)-34,cx)),w=24,h=20,x0=x-w;
  return '<g class="shape-dim-menu shape-inch-primary-menu" data-menu-key="ui:'+shapeXml(key)+'" '+onAct('click',actStop,EVENT)+'><rect x="'+(x0-4)+'" y="'+(cy-h/2-4)+'" width="'+(w*2+8)+'" height="'+(h+8)+'" rx="7"/><g class="shape-dim-btn" '+onActStop('click',shapeNudgeMetricLabel,String(key??''),-1)+'><rect x="'+x0+'" y="'+(cy-h/2)+'" width="'+w+'" height="'+h+'" rx="4"/><text x="'+(x0+w/2)+'" y="'+(cy+4)+'" text-anchor="middle">−</text></g><g class="shape-dim-btn" '+onActStop('click',shapeNudgeMetricLabel,String(key??''),1)+'><rect x="'+(x0+w)+'" y="'+(cy-h/2)+'" width="'+w+'" height="'+h+'" rx="4"/><text x="'+(x0+w+w/2)+'" y="'+(cy+4)+'" text-anchor="middle">+</text></g></g>';
}
function shapeAnnUiWrap(opts,key,body,cx,cy,F){
  if(!opts||!opts.interactive)return body;
  return '<g class="shape-inch-primary-movable'+(opts.selectedKey===key?' active':'')+'" data-inch-primary-key="'+shapeXml(key)+'" '+onActStop('click',shapeSelectMetricLabel,String(key??''))+'><title>Move inch dimension · − / +</title>'+body+'</g>'+shapeAnnUiMenu(opts,key,cx,cy,F);
}
/* ---------- ручная раскладка подписей ----------
   Владелец, 1 октября 2026: любую подпись чертежа — число цепочки, обработку
   кромки, R, уклон, название фурнитуры — можно сдвинуть мышью, увеличить,
   уменьшить и скрыть. Раскладка живёт в def.drawingLayout и в отпечаток формы
   не входит: подвинутое число не делает строки заказов устаревшими.
   Сдвиг считается от автоматического места, поэтому печатный лист и
   пересчитанный контур сохраняют ручную поправку. Двигается подпись, линия
   размера остаётся на своём месте; отведённая далеко подпись получает тонкую
   выноску к своей линии. Скрытое число убирает и сам размер. */
var SHAPE_LAYOUT_TEXT={};
/* Ввод числа прямо на чертеже (владелец 11.12.2026: «нажав на размер, сразу вводить нужный размер, а не падать в
   карточку»): ключ подписи → {value, apply(текст), nudge {vertical, dir}} — заполняет чертёж при отрисовке; меню числа
   показывает поле, у размеров Fabrication ещё − / + (двигают линию размера). */
var SHAPE_LAYOUT_EDIT={};
/* Меню стоит там, где открылось, пока выбрана та же подпись: после A+, ↻, − / +, Hide под мышью та же кнопка (владелец:
   «нажимаешь +, и следующий клик попадёт на −»). */
var SHAPE_LAYOUT_MENU_AT={},SHAPE_LAYOUT_MENU_SHEET={};
function shapeLayoutRec(opts,key){var m=opts&&opts.layout;return (key&&m&&m[key])||{};}
function shapeLayoutMoved(opts,key){var r=shapeLayoutRec(opts,key);return !!(r.dx||r.dy);}
function shapeLayoutHidden(opts,key){return shapeLayoutRec(opts,key).hide===true;}
/* turn — поворот подписи руками (↻ в меню, 90° за нажатие) вокруг её середины (ax, ay). */
function shapeLayoutTransform(dx,dy,s,ax,ay,turn){
  var t=(dx||dy)?'translate('+dx+' '+dy+')':'';
  if((s&&s!==1)||turn)t+=(t?' ':'')+'translate('+ax+' '+ay+')'+(turn?' rotate('+turn+')':'')+(s&&s!==1?' scale('+s+')':'')+' translate('+(-ax)+' '+(-ay)+')';
  return t;
}
function shapeLayoutPlain(svg){return String(svg).replace(/<title>[\s\S]*?<\/title>/g,'').replace(/<[^>]+>/g,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();}
function shapeLayoutMenuSvg(key,cx,cy,vw,o){
  /* Кнопка меню: [подпись, [действие, аргументы…], ширина] — действие уходит в onActStop. Линия размера и уголок
     (noScale) не растут и не поворачиваются: линия меряет своё направление. */
  o=o||{};var k=String(key==null?'':key),ed=SHAPE_LAYOUT_EDIT[k],btn=(ed&&ed.nudge?[['−',[shapeFabDimNudge,k,-1],24],['+',[shapeFabDimNudge,k,1],24]]:[]).concat(o.noScale?[]:[['A−',[shapeLayoutScale,k,-1],28],['A+',[shapeLayoutScale,k,1],28],['↻',[shapeLayoutTurn,k],28]]).concat([o.hidden?['Show',[shapeLayoutShow,k],40]:['Hide',[shapeLayoutHide,k],40],['Reset',[shapeLayoutReset,k],44]]);
  /* Линия цепочки: −/+ по-прежнему двигают всю цепочку разом. */
  if(o.chainKey){var ck=String(o.chainKey);btn.push(['Chain −',[shapeNudgeMetricLabel,ck,-1],56],['Chain +',[shapeNudgeMetricLabel,ck,1],56]);}
  if(ed&&ed.extra)btn=btn.concat(ed.extra);
  /* o.shift — сдвиг группы линии размера, внутри которой лежит число: место меню хранится на листе, а не в группе, иначе
     − / + (двигают линию) уводили меню из-под мыши. */
  var sx=o.shift?+o.shift[0]||0:0,sy=o.shift?+o.shift[1]||0:0,inW=ed&&ed.apply?82:0,at=SHAPE_LAYOUT_MENU_AT[k];
  if(at){cx=at[0]-sx;cy=at[1]-sy;}else{SHAPE_LAYOUT_MENU_AT={};SHAPE_LAYOUT_MENU_SHEET={};SHAPE_LAYOUT_MENU_AT[k]=[cx+sx,cy+sy];}
  var total=btn.reduce(function(n,b){return n+b[2];},inW),h=20,x=Math.max(total/2+6,Math.min((vw||960)-total/2-6,cx+sx))-sx,x0=x-total/2,run=inW;
  var field=inW?'<foreignObject x="'+(x0+2)+'" y="'+(cy-h/2)+'" width="'+(inW-6)+'" height="'+h+'"><input xmlns="http://www.w3.org/1999/xhtml" class="shape-layout-edit" data-layout-edit="'+shapeXml(k)+'" value="'+shapeXml(ed.value)+'" autocomplete="off" spellcheck="false" '+onAct('keydown',shapeLayoutEditKey,k,EVENT,EL)+' '+onAct('input',shapeLayoutEditInput,k,EL)+' '+onAct('blur',shapeLayoutEditBlur,k,EL)+'/></foreignObject>':'';
  return '<g class="shape-dim-menu shape-layout-menu" data-menu-key="'+shapeXml(k)+'" '+onAct('click',actStop,EVENT)+' '+onAct('pointerdown',shapeLayoutMenuPress)+'><rect x="'+(x0-4)+'" y="'+(cy-h/2-4)+'" width="'+(total+8)+'" height="'+(h+8)+'" rx="7"/>'+field+btn.map(function(b){
    var bx=x0+run;run+=b[2];
    return '<g class="shape-dim-btn'+(b[3]?' on':'')+'" '+onActStop.apply(null,['click'].concat(b[1]))+'><rect x="'+bx+'" y="'+(cy-h/2)+'" width="'+b[2]+'" height="'+h+'" rx="4"/><text x="'+(bx+b[2]/2)+'" y="'+(cy+4)+'" text-anchor="middle">'+b[0]+'</text></g>';
  }).join('')+'</g>';
}
/* label — SVG подписи; (ax, ay) — её центр; o.from — точка линии, к которой
   подпись относится (для выноски); o.axis 'dim' — число размера: мышь ведёт
   его только вдоль или поперёк линии. Линия размера ходит только поперёк
   себя: o.axis 'x' / 'y' — по оси, 'n' — по нормали (o.nx, o.ny) косой
   линии. Сдвиг вбок от оси не рисуется, откуда бы он ни пришёл: от
   стрелок клавиатуры линия съезжала с детали, а выносные оставались. */
function shapeAnnAxisShift(o,dx,dy){
  if(o.axis==='x')return [dx,0];
  if(o.axis==='y')return [0,dy];
  if(o.axis==='n'){var t=dx*o.nx+dy*o.ny;return [Math.round(t*o.nx*10)/10,Math.round(t*o.ny*10)/10];}
  return [dx,dy];
}
function shapeAnnItem(opts,key,label,ax,ay,o){
  o=o||{};if(!label)return '';
  if(!key||!opts)return label;
  var rec=shapeLayoutRec(opts,key),ui=!!opts.interactive,k=shapeXml(key);
  SHAPE_LAYOUT_TEXT[key]=shapeLayoutPlain(label).slice(0,40);
  ax=Math.round(ax*10)/10;ay=Math.round(ay*10)/10;
  if(rec.hide===true){
    /* auto — число вдоль косой стороны 2D sketch: лист ставит её размером от края до края, кружка «вернуть» нет. Повтор,
       спрятанный из-за размера Size, кружок имеет, как любая скрытая подпись (журнал v5.367; аудит 04.12.2026). */
    if(!ui||rec.auto)return '';
    var gsel=opts.layoutSelected===key;
    return '<g class="shape-dim-ghost shape-layout-ghost" data-layout-key="'+k+'" '+onActStop('click',shapeLayoutShow,String(k))+'><title>Show '+shapeXml(SHAPE_LAYOUT_TEXT[key])+'</title><circle cx="'+ax+'" cy="'+ay+'" r="7"/><text x="'+ax+'" y="'+(ay+3.5)+'" text-anchor="middle">+</text></g>'+
      (gsel?shapeLayoutMenuSvg(key,ax,ay+30,o.vw||opts.vw,Object.assign({},o,{hidden:true})):'');
  }
  var sh=shapeAnnAxisShift(o,+rec.dx||0,+rec.dy||0),dx=sh[0],dy=sh[1],sc=o.noScale?1:(+rec.scale||1),turn=o.noScale?0:(+rec.turn||0),tf=shapeLayoutTransform(dx,dy,sc,ax,ay,turn),out='';
  if(o.from&&Math.hypot(dx,dy)>12){
    /* Выноска доходит до края подписи, а не до её середины: линия не под числом. */
    var ex=ax+dx,ey=ay+dy,lx=o.from[0]-ex,ly=o.from[1]-ey,hw=SHAPE_LAYOUT_TEXT[key].length*5+5,hh=11,side=/rotate\(-?90[ )]/.test(label),
        edge=Math.min((side?hh:hw)/(Math.abs(lx)||1e-9),(side?hw:hh)/(Math.abs(ly)||1e-9))*sc;
    if(edge<1)out+='<line class="shape-layout-leader" x1="'+o.from[0]+'" y1="'+o.from[1]+'" x2="'+Math.round((ex+lx*edge)*10)/10+'" y2="'+Math.round((ey+ly*edge)*10)/10+'" stroke="#98a2b3" stroke-width=".8"/>';
  }
  var sel=ui&&opts.layoutSelected===key;
  var attrs='class="shape-layout-item'+(sel?' active':'')+'" data-layout-key="'+k+'"'+(tf?' transform="'+tf+'"':'')+
    (ui?' data-layout-ax="'+ax+'" data-layout-ay="'+ay+'" data-layout-dx="'+dx+'" data-layout-dy="'+dy+'" data-layout-s="'+sc+'"'+(turn?' data-layout-turn="'+turn+'"':'')+' data-layout-axis="'+(o.axis||'free')+'"'+(o.axis==='n'?' data-layout-nx="'+o.nx+'" data-layout-ny="'+o.ny+'"':'')+' '+onAct('pointerdown',shapeLayoutPointerDown,EVENT,EL)+' '+onAct('click',actStop,EVENT)+'':'');
  /* Одиночная подпись без своего transform и class получает атрибуты прямо на
     <text>: так подпись фурнитуры остаётся прямым потомком метки, и её стили
     (кегль отверстия) не меняются. */
  var head=label.slice(0,label.indexOf('>'));
  if(o.inline&&/^<text\b/.test(label)&&!/\b(?:transform|class)=/.test(head)&&label.indexOf('<text',1)<0)out+=label.replace(/^<text\b/,'<text '+attrs);
  else out+='<g '+attrs+'>'+label+'</g>';
  /* Вертикальная подпись (обработка левой и правой кромки, повёрнутая ↻) — меню под её нижним концом, а не на ней
     (аудит подписей 08.12.2026: меню ложилось на подпись). */
  var vert=/rotate\(-?90[ )]/.test(label)!==!!(turn%180),gap=o.menuGap||(vert?Math.max(30,SHAPE_LAYOUT_TEXT[key].length*5+22):30);
  if(sel)out+=shapeLayoutMenuSvg(key,ax+dx,ay+dy+gap*sc,o.vw||opts.vw,o);
  return out;
}
/* ---------- раскладка подписей без наложений ----------
   Подпись рисуется с белой обводкой, поэтому наложение не «сливается», а
   ЗАТИРАЕТ то, что под ним: соседнее число пропадает целиком, и на чертеже
   вместо двух размеров остаётся один. Держим список занятых прямоугольников и
   отодвигаем новую подпись по заданному направлению, пока не найдётся место.
   Направление всегда «наружу от фигуры», чтобы подпись не уезжала на геометрию. */
var SS_ANN_BOXES=[];
function shapeAnnResetBoxes(){SS_ANN_BOXES=[];}
/* Место занимают не только подписи, но и САМ КОНТУР. Пока реестр знал лишь про
   соседние числа, подпись честно обходила их — и садилась на линию или
   прижималась к углу. Засеваем реестр точками контура, и раскладка обходит
   геометрию сама, без отдельных правил на каждый случай. */
function shapeAnnSeedContour(pts){
  for(var i=0;i<pts.length;i++){
    var a=pts[i],b=pts[(i+1)%pts.length],
        L=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.max(1,Math.ceil(L/14));
    for(var k=0;k<=n;k++){
      var t=k/n,x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t;
      SS_ANN_BOXES.push({x1:x-5,y1:y-5,x2:x+5,y2:y+5,c:1});
    }
  }
}
function shapeAnnBoxOf(x,y,txt,o){
  var size=o.size||11,w=String(txt).length*size*.62,h=size*1.15;
  if(o.rot){var q=w;w=h;h=q;}
  var ax=o.anchor==='start'?0:(o.anchor==='end'?-w:-w/2);
  return {x1:x+ax-1.5,y1:y-h,x2:x+ax+w+1.5,y2:y+3};
}
function shapeAnnFree(b,skipContour){
  for(var i=0;i<SS_ANN_BOXES.length;i++){var o=SS_ANN_BOXES[i];
    if(skipContour&&o.c)continue;
    if(b.x1<o.x2&&b.x2>o.x1&&b.y1<o.y2&&b.y2>o.y1)return false;}
  return true;
}
function shapeAnnPlaceAt(x,y,txt,o,step){
  o=o||{};step=step||[0,-1];
  var d=(o.size||11)+2;
  for(var k=0;k<16;k++){
    var px=x+step[0]*k*d,py=y+step[1]*k*d,b=shapeAnnBoxOf(px,py,txt,o);
    if(shapeAnnFree(b)){SS_ANN_BOXES.push(b);return {svg:shapeAnnText(px,py,txt,o),x:px,y:py};}
  }
  return {svg:shapeAnnText(x,y,txt,o),x:x,y:y};
}
/* Выноска уклона — единый блок из двух строк: величина и под ней угол. Место
   ищется сразу под обе, иначе угол уезжал от своего числа и приклеивался
   к чужому. */
function shapeAnnPlace2At(x,y,l1,l2,o,step){
  o=o||{};step=step||[0,-1];
  var d=(o.size||11)+2,gap=(o.size||11)+6;
  /* Блок из двух строк растёт ВНИЗ. Вынесенный вверх, он возвращался бы к линии
     нижней строкой — угол ложился на контур. Сдвигаем блок целиком, чтобы
     наружу уходил он весь, а не только первая строка. */
  if(l2&&step[1]<0)y-=gap;
  /* Выноска уклона стоит в СВОЁМ зазоре, и контур ей не помеха: зазор им и
     ограничен. Узкий зазор подпись не вмещает — реестр выталкивал её за пунктир,
     и число уходило от того места, которое описывает. Поэтому контур для неё
     прозрачен, а отодвигают её только другие числа. */
  var skip=!!o.overContour;
  for(var k=0;k<16;k++){
    var px=x+step[0]*k*d,py=y+step[1]*k*d,
        b1=shapeAnnBoxOf(px,py,l1,o),b2=l2?shapeAnnBoxOf(px,py+gap,l2,o):null;
    if(shapeAnnFree(b1,skip)&&(!b2||shapeAnnFree(b2,skip))){
      SS_ANN_BOXES.push(b1);if(b2)SS_ANN_BOXES.push(b2);
      return {svg:(skip?shapeAnnBg([b1,b2]):'')+shapeAnnText(px,py,l1,o)+(l2?shapeAnnText(px,py+gap,l2,o):''),x:px,y:py,gap:l2?gap:0};
    }
  }
  return {svg:(skip?shapeAnnBg([shapeAnnBoxOf(x,y,l1,o),l2?shapeAnnBoxOf(x,y+gap,l2,o):null]):'')+shapeAnnText(x,y,l1,o)+(l2?shapeAnnText(x,y+gap,l2,o):''),x:x,y:y,gap:l2?gap:0};
}
/* Стоп-рыска на концах — то же оформление, что у размеров Cutout: видно, до
   какой ТОЧКИ размер, а не примерно куда смотрит остриё. Smart-Shape рисует свои
   цепочки здесь, поэтому без этих двух засечек он оставался со старыми
   «голыми» стрелками, когда весь остальной лист уже перешёл на новые. */
function shapeAnnTickH(x,y){return '<line x1="'+x+'" y1="'+(y-5)+'" x2="'+x+'" y2="'+(y+5)+'" stroke="#101828" stroke-width="1"/>';}
function shapeAnnTickV(x,y){return '<line x1="'+(x-5)+'" y1="'+y+'" x2="'+(x+5)+'" y2="'+y+'" stroke="#101828" stroke-width="1"/>';}
/* Линия размера двигается целиком (с числом) и только поперёк себя: так её
   нельзя поставить криво. От старого места к новому идут тонкие выносные
   линии — видно, что размер меряет. Ключ линии — ключ числа + '|line'.
   feet ({pts,over,color,width}) — точки стекла, которые размер меряет:
   выносные тогда идут от них до линии там, где она стоит сейчас, и линию
   можно увести на другую сторону детали (мм-чертёж, владелец 20.10.2026).
   Вместо точки можно дать список равных кандидатов (правый верхний и правый
   нижний угол): берётся ближний к линии, и выносная не тянется вдоль кромки. */
function shapeAnnLineItem(opts,key,body,a,b,pos,dir,chainKey,feet){
  if(!key||!opts)return body;
  var lk=key+'|line',r=shapeLayoutRec(opts,lk),off=dir==='h'?(+r.dy||0):(+r.dx||0),ext='',hit='';
  if(feet)ext=feet.pts.map(function(f){
    var to=pos+off,c=dir==='h'?1:0;
    if(Array.isArray(f[0]))f=f.reduce(function(best,p){return Math.abs(p[c]-to)<Math.abs(best[c]-to)?p:best;});
    var from=f[c],end=to+(to>=from?1:-1)*feet.over;
    var tag='<line class="shape-dim-foot" data-foot-of="'+shapeXml(key)+'" ';
    return dir==='h'?tag+'x1="'+f[0]+'" y1="'+from+'" x2="'+f[0]+'" y2="'+end+'" stroke="'+feet.color+'" stroke-width="'+feet.width+'"/>'
      :tag+'x1="'+from+'" y1="'+f[1]+'" x2="'+end+'" y2="'+f[1]+'" stroke="'+feet.color+'" stroke-width="'+feet.width+'"/>';
  }).join('');
  else if(off){var ref='#98a2b3';ext=dir==='h'
    ?'<line class="shape-layout-leader" x1="'+a+'" y1="'+pos+'" x2="'+a+'" y2="'+(pos+off)+'" stroke="'+ref+'" stroke-width=".8"/><line class="shape-layout-leader" x1="'+b+'" y1="'+pos+'" x2="'+b+'" y2="'+(pos+off)+'" stroke="'+ref+'" stroke-width=".8"/>'
    :'<line class="shape-layout-leader" x1="'+pos+'" y1="'+a+'" x2="'+(pos+off)+'" y2="'+a+'" stroke="'+ref+'" stroke-width=".8"/><line class="shape-layout-leader" x1="'+pos+'" y1="'+b+'" x2="'+(pos+off)+'" y2="'+b+'" stroke="'+ref+'" stroke-width=".8"/>';}
  if(opts.interactive)hit=dir==='h'?'<line class="shape-layout-hit" x1="'+a+'" y1="'+pos+'" x2="'+b+'" y2="'+pos+'" stroke="transparent" stroke-width="10"/>':'<line class="shape-layout-hit" x1="'+pos+'" y1="'+a+'" x2="'+pos+'" y2="'+b+'" stroke="transparent" stroke-width="10"/>';
  var cx=dir==='h'?(a+b)/2:pos,cy=dir==='h'?pos:(a+b)/2;
  return ext+shapeAnnItem(opts,lk,hit+body,cx,cy,{axis:dir==='h'?'y':'x',noScale:true,menuGap:dir==='h'?26:0,chainKey:chainKey,vw:opts.vw});
}
function shapeAnnDimHidden(opts,key){return shapeLayoutHidden(opts,key)?key:shapeLayoutHidden(opts,key&&key+'|line')?key+'|line':'';}
function shapeAnnDimH(x1,x2,y,label,opts,key,chainKey){
  if(Math.abs(x2-x1)<0.5)return '';
  var mid=(x1+x2)/2,hid=shapeAnnDimHidden(opts,key);
  if(hid)return shapeAnnItem(opts,hid,shapeAnnText(mid,y-8,label,{size:SHAPE_DIM_FONT,weight:700}),mid,y-14);
  var p=shapeAnnPlaceAt(mid,y-8,label,{size:SHAPE_DIM_FONT,weight:700},[0,-1]);
  return shapeAnnLineItem(opts,key,'<line x1="'+x1+'" y1="'+y+'" x2="'+x2+'" y2="'+y+'" stroke="#101828" stroke-width="1" marker-start="url(#shpArr)" marker-end="url(#shpArr)"/>'+shapeAnnTickH(x1,y)+shapeAnnTickH(x2,y)+shapeAnnItem(opts,key,p.svg,p.x,p.y-SHAPE_DIM_FONT*.35,{from:[mid,y],axis:'dim'}),x1,x2,y,'h',chainKey);
}
function shapeAnnDimV(x,y1,y2,label,opts,key,chainKey){
  if(Math.abs(y2-y1)<0.5)return '';
  var cy=(y1+y2)/2,hid=shapeAnnDimHidden(opts,key);
  if(hid)return shapeAnnItem(opts,hid,shapeAnnText(x-11,cy,label,{size:SHAPE_DIM_FONT,weight:700,rot:-90}),x-17,cy);
  var p=shapeAnnPlaceAt(x-11,cy,label,{size:SHAPE_DIM_FONT,weight:700,rot:-90},[-1,0]);
  return shapeAnnLineItem(opts,key,'<line x1="'+x+'" y1="'+y1+'" x2="'+x+'" y2="'+y2+'" stroke="#101828" stroke-width="1" marker-start="url(#shpArr)" marker-end="url(#shpArr)"/>'+shapeAnnTickV(x,y1)+shapeAnnTickV(x,y2)+shapeAnnItem(opts,key,p.svg,p.x-SHAPE_DIM_FONT*.35,p.y,{from:[x,cy],axis:'dim'}),y1,y2,x,'v',chainKey);
}
function shapeAnnEqP(a,b){return Math.abs(a[0]-b[0])<1e-7&&Math.abs(a[1]-b[1])<1e-7;}

/* ---------- топология: к какой стороне и оси принадлежит ребро ---------- */
function shapeAnnExtraInfo(S,id){
  try{var all=ssEdgeMap(S).all;for(var i=0;i<all.length;i++)if(all[i].id===id)return all[i];}catch(e){}
  return null;
}
function shapeAnnAxis(S,id){
  if(id==='A'||id==='C')return 'v';
  if(id==='B'||id==='D')return 'h';
  var e=shapeAnnExtraInfo(S,id);return e&&e.axis==='v'?'v':'h';
}
function shapeAnnSide(S,id){
  if(id==='A')return 'left';if(id==='B')return 'bottom';if(id==='C')return 'right';if(id==='D')return 'top';
  var e=shapeAnnExtraInfo(S,id);if(!e)return null;
  if(e.axis==='h')return (e.corner==='tl'||e.corner==='tr')?'top':'bottom';
  return (e.corner==='tl'||e.corner==='bl')?'left':'right';
}
function shapeAnnSideAxis(side){return (side==='top'||side==='bottom')?'x':'y';}
/* Для цепочки размеров нужен ВЕСЬ участок границы этой стороны, включая
   ПОПЕРЕЧНЫЕ рёбра нотча: скошенное вертикальное ребро нотча даёт горизонтальный
   ход, и без него верхняя цепочка не сходится с общим размером. */
var SHAPE_SIDE_CORNERS={top:['tl','tr'],bottom:['bl','br'],left:['tl','bl'],right:['tr','br']};
var SHAPE_SIDE_MAIN={top:'D',bottom:'B',left:'A',right:'C'};
function shapeAnnChainSegments(r,S,side){
  var idx=shapeAnnSideAxis(side)==='x'?0:1,cs=SHAPE_SIDE_CORNERS[side]||[],main=SHAPE_SIDE_MAIN[side];
  /* A radius shortens the physical straight edge, but the Smart Shape chain
     still measures its construction side.  Use the same unsplit segments as
     the slope callouts, before and after a corner is rounded. */
  var edges=r.geometry.smartSegs||r.geometry.edges||[];
  return edges.filter(function(e){
    if(e.id===main)return true;
    var inf=shapeAnnExtraInfo(S,e.id);
    return !!(inf&&cs.indexOf(inf.corner)>=0);
  }).slice().sort(function(a,b){return (a.p1[idx]+a.p2[idx])/2-(b.p1[idx]+b.p2[idx])/2;});
}
function shapeAnnGroupPoints(g){
  if(!g||!g.segments||!g.segments.length)return [];
  var P=[g.segments[0].p1];g.segments.forEach(function(e){P.push(e.p2);});return P;
}

/* ---------- нейтральный контур: та же топология, нулевой уклон ----------
   Это производственная база отвеса/уровня, от которой считается отклонение.
   Длины рёбер и угловые блоки сохраняются, обнуляются только перпендикулярные
   выносы, поэтому число и порядок сегментов совпадают с реальным контуром. */
function shapeAnnNeutralGeometry(S){
  if(!S||!S.shape||S.shape.type!=='smart')return null;
  try{
    var m=JSON.parse(JSON.stringify(ssNormalize(S.shape.smart)));
    /* D обнуляется наравне с остальными: её излом — такое же отклонение от
       уровня. Длина излома НЕ трогается, иначе у нейтрального контура пропало бы
       звено и сегменты перестали бы сходиться с реальным один в один. */
    ['A','B','C','D'].forEach(function(e){
      m[e].out='0';m[e].dir=null;
      m[e].elbow.to='0';m[e].elbow.past='0';
    });
    /* База обязана быть ОРТОГОНАЛЬНОЙ, иначе усиление считается от кривой
       отсчёта. C нельзя просто приравнять к A: вертикальные рёбра угловых
       лесенок тоже входят в полную высоту стороны. Например, A=36, нижний
       правый notch=1 и C=35 дают настоящий ровный верх 36; база с C=36
       поднимала правую вершину до 37 и сама рисовала ложный скос.

       Поэтому после обнуления скосов длина C выводится из баланса вертикальных
       рёбер: A + TL + BL = C + TR + BR. Координаты углов и скосы рёбер нотча
       обнуляются, но их длины и состав сохраняются — топология не меняется. */
    ['tl','tr','br','bl'].forEach(function(k){
      var c=m.cornerOffsets[k];if(!c)return;
      c.plumb='0';c.plumbDir=null;c.level='0';c.levelDir=null;
    });
    Object.keys(m.extraEdges).forEach(function(k){
      m.extraEdges[k].out='0';m.extraEdges[k].dir=null;
    });
    var N={w:S.w,h:S.h,shape:{type:'smart',smart:m}},cv={};
    ['tl','tr','br','bl'].forEach(function(k){cv[k]=ssCornerTotals(N,k).v;});
    var levelC=ssEdgeLen(N,'A')+cv.tl+cv.bl-cv.tr-cv.br;
    /* Если ортогональная C выродилась бы в ноль, оставляем исходную C: такая
       экстремальная форма уже имеет крупный видимый уклон и усиление ей не
       требуется. Главное — не терять сегмент и соответствие вершин. */
    if(levelC>1e-9)m.C.len=String(Math.round(levelC*1e9)/1e9);
    var q=ssContour(N);
    if(!q||q.pts.length<3)return null;
    return {points:q.pts,edges:q.segs.map(function(e,i){
      return {id:e.id,segmentId:e.id+':'+i,p1:e.p1.slice(),p2:e.p2.slice(),length:Math.hypot(e.p2[0]-e.p1[0],e.p2[1]-e.p1[1])};
    })};
  }catch(e){return null;}
}

/* ---------- усиление отклонения ----------
   Малый уклон растягивается до различимой величины, настоящий — остаётся собой.
   Рёбра угловых блоков поднимаются слабее (0.55), иначе короткая ступенька
   визуально забивает основной уклон стороны.

   Величина приходит в ПИКСЕЛЯХ, уже умноженная на масштаб чертежа. Прежняя
   формула не усиливала, а подменяла: результат не зависел от входа и упирался
   в потолок 46 px. При ширине чертежа ~660 px перепад верха в 40″ — это 660 px,
   и он рисовался как 46. Клин 50 → 10 выходил почти прямоугольником, а размерные
   линии ставились по искажённой форме и налезали друг на друга.

   Правило простое: показанное отклонение НИКОГДА не меньше настоящего. */
function shapeAnnMag(v,damp){
  var a=Math.abs(v);if(a<.12)return 0;
  var sg=v<0?-1:1,d=(damp==null?1:damp);
  var minVisible=Math.min(46,20+0.2*a)*d;
  return sg*Math.max(a,minVisible);
}
/* Возвращает функцию DP: точка инженерная → точка экранная (с усилением). */
function shapeAnnDisplay(r,S,F){
  var ident=function(p){return shapeAt(F,p);};
  var N=shapeAnnNeutralGeometry(S);
  if(!N)return ident;
  var AE=r.geometry.edges||[],NE=N.edges||[],map={},k;

  /* Отображение ПО ВЕРШИНАМ: каждая точка сдвигается от своего места на
     нейтральном контуре на усиленное отклонение. Многоугольник замыкается сам
     собой, невязки не возникает.

     Прежний путь складывал усиленные ВЕКТОРА рёбер, они не сходились, и всю
     накопленную невязку сваливали в верхнюю сторону. Уклон низа в 13/16
     раздувался до двух десятков пикселей, эта разница падала в верх, чей
     собственный перепад был всего 1-3/16 — и знак переворачивался: на чертеже
     верх задирался вправо, хотя в изделии и в DXF он опускался. */
  if(N.points.length===r.points.length&&r.points.length){
    for(var z=0;z<r.points.length;z++){
      var pa=r.points[z],pn=N.points[z],nx=F.X(pn[0]),ny=F.Y(pn[1]);
      map[pa[0].toFixed(8)+','+pa[1].toFixed(8)]=[nx+shapeAnnMag(F.X(pa[0])-nx),ny+shapeAnnMag(F.Y(pa[1])-ny)];
    }
  }else if(r.geometry.vertices&&r.geometry.vertices.length===N.points.length&&Object.keys(r.geometry.radiusMeta||{}).length){
    /* Fillets add sampled arc points, so neither the point count nor the edge
       count matches the neutral Smart contour.  Amplify the original corner
       positions, then carry each arc with its own corner.  Dimensions use the
       same mapped construction vertices; the cut geometry stays exact. */
    var V=r.geometry.vertices,ids=r.geometry.pointEdgeIds||[],shift={};
    V.forEach(function(v,i){
      var p=[v.x,v.y],q=N.points[i],nx=F.X(q[0]),ny=F.Y(q[1]),tx=F.X(p[0]),ty=F.Y(p[1]),amp=[nx+shapeAnnMag(tx-nx),ny+shapeAnnMag(ty-ny)];
      shift[v.id]=[amp[0]-tx,amp[1]-ty];map[p[0].toFixed(8)+','+p[1].toFixed(8)]=amp;
    });
    r.points.forEach(function(p,i){
      var out=ids[i]||'',incoming=ids[(i-1+ids.length)%ids.length]||'',arc=out.indexOf('R:')===0?out:incoming.indexOf('R:')===0?incoming:'',delta=shift[arc.slice(2)];
      if(delta)map[p[0].toFixed(8)+','+p[1].toFixed(8)]=[F.X(p[0])+delta[0],F.Y(p[1])+delta[1]];
    });
  }else if(NE.length===AE.length&&AE.length){
    var vecs=[],i,a,n,nv,av;
    for(i=0;i<AE.length;i++){
      a=AE[i];n=NE[i];
      nv=[(n.p2[0]-n.p1[0])*F.sc,-(n.p2[1]-n.p1[1])*F.sc];
      av=[(a.p2[0]-a.p1[0])*F.sc,-(a.p2[1]-a.p1[1])*F.sc];
      var damp=shapeAnnExtraInfo(S,a.id)?0.55:1;
      vecs.push([nv[0]+shapeAnnMag(av[0]-nv[0],damp),nv[1]+shapeAnnMag(av[1]-nv[1],damp)]);
    }
    /* D — замыкающее ребро Smart-Shape. Остаточную невязку усиления гасим в нём,
       иначе отображаемый многоугольник перестанет быть замкнутым. */
    var sxv=0,syv=0,lastD=-1;
    vecs.forEach(function(v,j){sxv+=v[0];syv+=v[1];if(AE[j].id==='D')lastD=j;});
    if(lastD>=0){vecs[lastD][0]-=sxv;vecs[lastD][1]-=syv;}
    var cur=[0,0],raw=[[0,0]];
    for(i=0;i<AE.length;i++){
      a=AE[i];
      map[a.p1[0].toFixed(8)+','+a.p1[1].toFixed(8)]=cur.slice();
      cur=[cur[0]+vecs[i][0],cur[1]+vecs[i][1]];
      map[a.p2[0].toFixed(8)+','+a.p2[1].toFixed(8)]=cur.slice();
      raw.push(cur.slice());
    }
    var xs=raw.map(function(p){return p[0];}),ys=raw.map(function(p){return p[1];});
    var cx=(Math.min.apply(null,xs)+Math.max.apply(null,xs))/2,cy=(Math.min.apply(null,ys)+Math.max.apply(null,ys))/2;
    var tx=F.x0+F.dw/2-cx,ty=F.y0+F.dh/2-cy;
    for(k in map)if(Object.prototype.hasOwnProperty.call(map,k))map[k]=[map[k][0]+tx,map[k][1]+ty];
  }else return ident;

  return function(p){
    var v=map[p[0].toFixed(8)+','+p[1].toFixed(8)];
    return v?v:shapeAt(F,p);
  };
}

/* Малый уход участка уже подписан стрелкой (shape/slope-outs). */
function shapeAnnOutOf(outs,id,sg){return (outs||[]).some(function(o){return o.id===String(id)&&(shapeAnnEqP(o.p,sg.p1)||shapeAnnEqP(o.p,sg.p2));});}
/* ---------- пунктирная база отвеса / уровня ----------
   Линия ложится на ВНЕШНЮЮ огибающую стороны (слева min X, справа max X,
   сверху min Y, снизу max Y). Именно поэтому малый размер уклона сам
   переезжает на нужный конец, когда направление наклона меняется. */
function shapeAnnRefLines(r,S,DP,outs){
  var out='';
  (r.edges||[]).forEach(function(g){
    if(!g.segments||!g.segments.length)return;
    var side=shapeAnnSide(S,g.id);if(!side)return;
    var vert=shapeAnnAxis(S,g.id)==='v',sp=shapeAnnGroupPoints(g).map(DP);
    if(sp.length<2)return;
    var ref,vals,lo,hi,dev;
    if(vert){
      ref=side==='left'?Math.min.apply(null,sp.map(function(q){return q[0];})):Math.max.apply(null,sp.map(function(q){return q[0];}));
      vals=sp.map(function(q){return q[1];});
    }else{
      ref=side==='top'?Math.min.apply(null,sp.map(function(q){return q[1];})):Math.max.apply(null,sp.map(function(q){return q[1];}));
      vals=sp.map(function(q){return q[0];});
    }
    lo=Math.min.apply(null,vals);hi=Math.max.apply(null,vals);
    dev=Math.max.apply(null,sp.map(function(q){return Math.abs((vert?q[0]:q[1])-ref);}));
    if(dev<1.2||g.segments.every(function(sg){return shapeAnnOutOf(outs,g.id,sg);}))return;
    out+=vert
      ? '<line x1="'+ref+'" y1="'+lo+'" x2="'+ref+'" y2="'+hi+'" stroke="#101828" stroke-width=".8" stroke-dasharray="8 5"/>'
      : '<line x1="'+lo+'" y1="'+ref+'" x2="'+hi+'" y2="'+ref+'" stroke="#101828" stroke-width=".8" stroke-dasharray="8 5"/>';
  });
  return out;
}

/* ---------- машинные линии обработки ----------
   Производственная договорённость цеха:
   Front Mitre — сплошная параллельная линия внутри стекла,
   Back  Mitre — штриховая,
   Bevel       — пунктир точками.
   Это индикаторы обработки, а НЕ дополнительные физические рёбра. */
function shapeAnnOpOf(def,id,type){
  var l=shapeEdgeOps(def,id);
  for(var i=0;i<l.length;i++)if(l[i].type===type)return l[i];
  return null;
}
function shapeAnnWitness(r,S,DP){
  var def=r.definition,pts=r.points.map(DP),out='';
  if(!pts.length)return '';
  var cxx=0,cyy=0;pts.forEach(function(p){cxx+=p[0]/pts.length;cyy+=p[1]/pts.length;});
  (r.edges||[]).forEach(function(g){
    var mit=shapeAnnOpOf(def,g.id,'Mitering'),bev=shapeAnnOpOf(def,g.id,'Beveling');
    if(!mit&&!bev)return;
    var side=mit?(mit.side||'back'):(bev.side||'front'),style;
    if(mit)style=side==='front'?'stroke-dasharray:none':'stroke-dasharray:10 6';
    else style='stroke-dasharray:1 6;stroke-linecap:round';
    (g.segments||[]).forEach(function(seg){
      var a=DP(seg.p1),b=DP(seg.p2),dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy);
      if(L<1e-6)return;
      var tx=dx/L,ty=dy/L,nx=-ty,ny=tx,mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2;
      if(nx*(cxx-mx)+ny*(cyy-my)<0){nx=-nx;ny=-ny;}
      var cut=Math.min(6,L*.18),o=8;
      out+='<line x1="'+(a[0]+tx*cut+nx*o)+'" y1="'+(a[1]+ty*cut+ny*o)+'" x2="'+(b[0]-tx*cut+nx*o)+'" y2="'+(b[1]-ty*cut+ny*o)+'" stroke="#101828" stroke-width="1.05" style="'+style+'"/>';
    });
  });
  return out;
}

/* ---------- вид сверху для митры ----------
   Реальная схема направления обработки, не декорация.
   Верхняя линия — ЛИЦЕВАЯ грань стекла, нижняя — ТЫЛЬНАЯ.
   Front Mitre оставляет лицевую грань длинной и подрезает тыльную, Back — наоборот. */
function shapeAnnNeedsOverhead(r){
  var def=r&&r.definition;if(!def)return false;
  return !!(shapeAnnOpOf(def,'A','Mitering')||shapeAnnOpOf(def,'C','Mitering'));
}
function shapeAnnOverhead(r,F,left,right){
  var def=r.definition,lm=shapeAnnOpOf(def,'A','Mitering'),rm=shapeAnnOpOf(def,'C','Mitering');
  if(!lm&&!rm)return '';
  var yF=96,yB=112,bl=Math.max(120,left-34),br=Math.min(F.vw-120,right+34);
  function shift(op){
    if(!op)return 0;
    var ang=Math.max(1,Math.min(75,Math.abs(+op.angle||45)));
    return Math.max(5,Math.min(34,(yB-yF)*Math.tan(ang*Math.PI/180)));
  }
  var ld=shift(lm),rd=shift(rm),lf=bl,lb=bl,rf=br,rb=br;
  if(lm){if((lm.side||'back')==='front')lb+=ld;else lf+=ld;}
  if(rm){if((rm.side||'back')==='front')rb-=rd;else rf-=rd;}
  return '<path d="M'+lf+' '+yF+' L'+rf+' '+yF+' L'+rb+' '+yB+' L'+lb+' '+yB+' Z" fill="none" stroke="#101828" stroke-width="1"/>'
    +shapeAnnText((bl+br)/2,yB+14,'Overhead View',{size:11,weight:700});
}

/* ---------- углы — только по выбору ----------
   Владелец, 03.12.2026: «чтобы я решал, когда нужно видеть углы внутри фигуры,
   а не система их выставляла автоматически». На дюймовом чертеже угол стоит,
   только если его включили: клик по кружку ∠ у вершины (в редакторе, под
   мышью), убрать — Hide в меню угла. Лежит в раскладке формы (show:true),
   печать и станции видят то же. Прямой угол — уголок, остальные — дуга и
   градусы; углы берутся из настоящих точек. У фигуры, где все углы прямые
   и нет скруглённых, отмечать нечего. Лист в мм — так же (08.12.2026; раньше углы в мм стояли всегда).
   Уголок ставится, только когда угол прямой до сотой градуса: метка утверждает
   «этот угол прямой», и уход даже в 1/16″ делает её ложной. */
function shapeAngleByChoice(key){return /(^|:)angle:/.test(key);}
/* corners — [ключ, соседняя, вершина, соседняя (точки листа), градусы]. */
function shapeAnnAnglesSvg(opts,corners,orient,rounded){
  var skewed=rounded||corners.some(function(c){return Math.abs(c[4]-90)>=.005&&Math.abs(c[4]-270)>=.005;});
  return skewed?corners.map(function(c){return shapeAnnAngleSvg(opts,c[0],c[1],c[2],c[3],c[4],orient);}).join(''):'';
}
function shapeAnnAngleSvg(opts,key,prev,b,next,deg,orient){
  var l0=Math.hypot(next[0]-b[0],next[1]-b[1]),l1=Math.hypot(prev[0]-b[0],prev[1]-b[1]);if(l0<1e-6||l1<1e-6)return '';
  var a0=Math.atan2(next[1]-b[1],next[0]-b[0]),a1=Math.atan2(prev[1]-b[1],prev[0]-b[0]),
      span=shapeMetricPositiveAngle(orient>0?a1-a0:a0-a1),delta=orient*span,mid=a0+delta/2,
      right=Math.abs(deg-90)<.005||Math.abs(deg-270)<.005,text=shapeMetricFormat(deg)+'°';
  if(shapeLayoutRec(opts,key).show!==true){
    if(!opts||!opts.interactive)return '';
    var k=shapeXml(key),gx=Math.round((b[0]+Math.cos(mid)*14)*10)/10,gy=Math.round((b[1]+Math.sin(mid)*14)*10)/10;
    return '<g class="shape-dim-ghost shape-angle-spot" data-layout-key="'+k+'" '+onActStop('click',shapeLayoutShow,String(key))+'><title>'+text+'</title><circle cx="'+gx+'" cy="'+gy+'" r="8"/><text x="'+gx+'" y="'+(gy+3.5)+'" text-anchor="middle">∠</text></g>';
  }
  var u0=[(next[0]-b[0])/l0,(next[1]-b[1])/l0],u1=[(prev[0]-b[0])/l1,(prev[1]-b[1])/l1],mark,r;
  if(right){
    r=8;mark='<path class="shape-right-angle" d="M'+(b[0]+u1[0]*r)+' '+(b[1]+u1[1]*r)+' L'+(b[0]+(u1[0]+u0[0])*r)+' '+(b[1]+(u1[1]+u0[1])*r)+' L'+(b[0]+u0[0]*r)+' '+(b[1]+u0[1]*r)+'" fill="none" stroke="#101828" stroke-width=".7"/>';
    return shapeAnnItem(opts,key,mark,b[0],b[1],{noScale:true,vw:opts.vw});
  }
  r=Math.max(12,Math.min(30,Math.min(l0,l1)*.24));
  var steps=Math.max(5,Math.ceil(span/(Math.PI/12))),arc='',w=text.length*SHAPE_NOTE_FONT*.56,spot=shapeAngleSpot(opts,b,mid,r,Math.max(22,Math.abs(Math.cos(mid))*w/2+Math.abs(Math.sin(mid))*8+5),w,span),lx=spot[0],ly=spot[1];
  for(var j=0;j<=steps;j++){var t=a0+delta*j/steps;arc+=(j?' L ':'M ')+(b[0]+Math.cos(t)*r)+' '+(b[1]+Math.sin(t)*r);}
  return (spot.lead?shapeSlopeLeader([b[0]+Math.cos(mid)*r,b[1]+Math.sin(mid)*r],spot.lead):'')+'<path class="shape-angle-arc" d="'+arc+'" fill="none" stroke="#101828" stroke-width="1"/>'+
    shapeAnnItem(opts,key,'<g class="shape-angle-label">'+shapeAnnText(lx,ly+5,text,{size:SHAPE_NOTE_FONT,weight:700,halo:4})+'</g>',lx,ly,{from:[b[0],b[1]],vw:opts.vw});
}
/* Вершины дюймового чертежа: у скруглённого угла и внутри дуги угла нет. */
function shapeAnnCornersSvg(r,DP,opts){
  var geo=r.geometry||{},radii=geo.radiusMeta||{},ids=geo.pointEdgeIds||[],V=(geo.vertices||[]).length>=3?geo.vertices:null,
      P=V?V.map(function(v){return [v.x,v.y];}):r.points,n=P.length,ccw=fabSignedArea(P)>=0?1:-1,corners=[];
  P.forEach(function(p,i){
    var prev=P[(i-1+n)%n],next=P[(i+1)%n];
    if(V?radii['R:'+V[i].id]:ids[i]!=null&&ids[i]===ids[(i-1+n)%n])return;
    var turn=shapeMetricAngleDelta((Math.atan2(next[1]-p[1],next[0]-p[0])-Math.atan2(p[1]-prev[1],p[0]-prev[0]))*180/Math.PI),deg=180-ccw*turn;
    if(Math.abs(turn)<.5)return;
    corners.push(['angle:'+(V?V[i].id:'p'+i),DP(prev),DP(p),DP(next),deg]);
  });
  /* Ось Y листа смотрит вниз — обход на листе обратный. */
  return shapeAnnAnglesSvg(opts,corners,-ccw,Object.keys(radii).length>0);
}

/* ---------- цепочки размеров по сторонам ----------
   ЭТО ГЛАВНОЕ: каждая сторона разбивается на реальные производственные
   участки, и скошенный край получает свой размер, а не растворяется
   в общем габарите. Малые (≤2″) расхождения с огибающей выносятся
   отдельными размерами уклона; большие — это геометрия выреза. */
function shapeAnnChainItems(r,S,side){
  var idx=shapeAnnSideAxis(side)==='x'?0:1,out=[];
  shapeAnnChainSegments(r,S,side).forEach(function(e){
    var v=Math.abs(e.p2[idx]-e.p1[idx]);
    /* Ступенька верхнего левого угла, завалившаяся внутрь, укорачивает
       предыдущий горизонтальный участок — так размер читается в цеху. */
    var inf=shapeAnnExtraInfo(S,e.id);
    if(side==='top'&&inf&&inf.corner==='tl'&&inf.axis==='h'){
      var next=(r.geometry.edges||[]).filter(function(n){
        var ni=shapeAnnExtraInfo(S,n.id);
        return ni&&ni.corner==='tl'&&ni.axis==='v'&&shapeAnnEqP(n.p1,e.p2);
      })[0];
      if(next){var d=next.p2[0]-next.p1[0];if(d<0)v=Math.max(0,v+d);}
    }
    if(v>1/64)out.push({id:e.id,v:v});
  });
  return out;
}
function shapeAnnExtent(r,S,side,DP){
  var es=shapeAnnChainSegments(r,S,side),pts=[];
  es.forEach(function(e){pts.push(DP(e.p1),DP(e.p2));});
  if(!pts.length)return null;
  if(shapeAnnSideAxis(side)==='x'){var xs=pts.map(function(p){return p[0];});return {min:Math.min.apply(null,xs),max:Math.max.apply(null,xs)};}
  var ys=pts.map(function(p){return p[1];});return {min:Math.min.apply(null,ys),max:Math.max.apply(null,ys)};
}
/* Отступ цепочки от стекла: за рядами размеров фурнитуры своей стороны (справа и
   снизу число цепочки стоит перед линией) и за подписью ухода. */
function shapeAnnChainOff(def,box,outs,near){
  var n=shapeEdgeSides(def).mfg,rows=function(k,first){return n[k]?first+(n[k]-1)*SHAPE_MARK_ROW:0;},
      past=function(dir){return Math.max.apply(null,[78*near].concat((outs||[]).map(function(o){return o.axis==='v'&&dir*(o.cx-(dir<0?box.left:box.right))>0?dir*((dir<0?o.box.x:o.box.x+o.box.w)-(dir<0?box.left:box.right))+(dir<0?10:34):0;})));};
  return {L:Math.max(past(-1),rows('L',74)),R:Math.max(past(1),rows('R',94)),T:Math.max(66*near,rows('T',62)),B:Math.max(66*near,rows('B',78))};
}
function shapeAnnChains(r,S,DP,box,opts,F){
  var out='';
  /* Своё место у каждого числа цепочки: ключ по id участка, а не по номеру —
     вставленный нотч не перепутает, какое число владелец отодвинул. */
  function itemKeys(side,items){var seen={};return items.map(function(q){var base='chain:'+side+':'+q.id,n=seen[base]=(seen[base]||0)+1;return n>1?base+'~'+(n-1):base;});}
  function hChain(side,y){
    var ex=shapeAnnExtent(r,S,side,DP);if(!ex)return;
    var key='inch:chain:'+side,dir=side==='top'?-1:1;y+=dir*shapeAnnUiShift(opts,key);var chain='';
    var items=shapeAnnChainItems(r,S,side),total=items.reduce(function(a,q){return a+q.v;},0);
    if(total<1e-9)return;
    var allX=r.points.map(function(p){return p[0];}),engMin=Math.min.apply(null,allX),engMax=Math.max.apply(null,allX);
    var sideXs=[];shapeAnnChainSegments(r,S,side).forEach(function(e){sideXs.push(e.p1[0],e.p2[0]);});
    var lp=Math.max(0,Math.min.apply(null,sideXs)-engMin),rp=Math.max(0,engMax-Math.max.apply(null,sideXs));
    var minSmall=22,cursor=ex.min,width=Math.max(1,ex.max-ex.min),keys=itemKeys(side,items);
    if(lp>1/64&&lp<=2+1e-8){var g1=Math.max(ex.min-box.left,minSmall);chain+=shapeAnnDimH(ex.min-g1,ex.min,y,shapeAnnDim(lp),opts,'chain:'+side+':lead',key);}
    items.forEach(function(q,i){
      var w=(i===items.length-1)?(ex.max-cursor):width*q.v/total,nx=cursor+w;
      chain+=shapeAnnDimH(cursor,nx,y,shapeAnnDim(q.v),opts,keys[i],key);cursor=nx;
    });
    if(rp>1/64&&rp<=2+1e-8){var g2=Math.max(box.right-ex.max,minSmall);chain+=shapeAnnDimH(ex.max,ex.max+g2,y,shapeAnnDim(rp),opts,'chain:'+side+':tail',key);}
    out+=shapeAnnUiWrap(opts,key,chain,(ex.min+ex.max)/2,y+dir*30,F);
  }
  function vChain(side,x){
    var ex=shapeAnnExtent(r,S,side,DP);if(!ex)return;
    var key='inch:chain:'+side,dir=side==='left'?-1:1;x+=dir*shapeAnnUiShift(opts,key);var chain='';
    var items=shapeAnnChainItems(r,S,side),total=items.reduce(function(a,q){return a+q.v;},0);
    if(total<1e-9)return;
    var allY=r.points.map(function(p){return p[1];}),engMin=Math.min.apply(null,allY),engMax=Math.max.apply(null,allY);
    var sideYs=[];shapeAnnChainSegments(r,S,side).forEach(function(e){sideYs.push(e.p1[1],e.p2[1]);});
    var bp=Math.max(0,Math.min.apply(null,sideYs)-engMin),tp=Math.max(0,engMax-Math.max.apply(null,sideYs));
    /* экранный Y перевёрнут: цепочка идёт снизу вверх */
    var minSmall=22,cursor=ex.max,height=Math.max(1,ex.max-ex.min),keys=itemKeys(side,items);
    if(bp>1/64&&bp<=2+1e-8){var g1=Math.max(box.bottom-ex.max,minSmall);chain+=shapeAnnDimV(x,ex.max,ex.max+g1,shapeAnnDim(bp),opts,'chain:'+side+':lead',key);}
    items.forEach(function(q,i){
      var h=(i===items.length-1)?(cursor-ex.min):height*q.v/total,ny=cursor-h;
      chain+=shapeAnnDimV(x,ny,cursor,shapeAnnDim(q.v),opts,keys[i],key);cursor=ny;
    });
    if(tp>1/64&&tp<=2+1e-8){var g2=Math.max(ex.min-box.top,minSmall);chain+=shapeAnnDimV(x,ex.min-g2,ex.min,shapeAnnDim(tp),opts,'chain:'+side+':tail',key);}
    out+=shapeAnnUiWrap(opts,key,chain,x+dir*62,(ex.min+ex.max)/2,F);
  }
  /* На печатном листе цепочки стоят ближе к детали: поле там одно, и пустые
     поля вокруг фигуры съедают её размер. На экране расстояния прежние. */
  var near=(opts&&opts.tight)?.5:1;
  var off=shapeAnnChainOff(r.definition,box,F&&F.outs,near);
  hChain('top',box.top-off.T);hChain('bottom',box.bottom+off.B);
  vChain('left',box.left-off.L);vChain('right',box.right+off.R);
  return out;
}

/* ---------- локальные выноски уклона ----------
   У КАЖДОГО скошенного участка своя подпись: величина ухода, под ней угол.

   Угол считается по СОБСТВЕННОМУ пробегу участка. У стороны свои две точки, и
   всё, что откусили нотч или наклон соседней стороны, её пробег уменьшает:
   верх шириной 48 при нотче 10 и отвесе 4 имеет пробег 34, и угол берётся от
   него, а не от габарита. Считаем по ИНЖЕНЕРНЫМ координатам — на экранных угол
   вышел бы от усиленной картинки, а не от изделия.

   Раньше выноски строились по полям модели, поэтому верхняя сторона D не
   получала подписи вообще: у неё нет своих полей ввода. Теперь источник —
   геометрия, и подписывается всё нарисованное, включая D и рёбра нотча. */
function shapeAnnSkewOf(p1,p2,vert){
  var run=Math.abs(vert?(p2[1]-p1[1]):(p2[0]-p1[0])),
      off=Math.abs(vert?(p2[0]-p1[0]):(p2[1]-p1[1]));
  return {off:off,run:run,deg:run>1e-9?Math.atan2(off,run)*180/Math.PI:0};
}
function shapeAnnCallouts(r,S,DP,opts,F){
  var out='';
  (r.edges||[]).forEach(function(g){
    if(!g.segments||!g.segments.length)return;
    var side=shapeAnnSide(S,g.id);if(!side)return;
    var vert=shapeAnnAxis(S,g.id)==='v',sp=shapeAnnGroupPoints(g).map(DP);
    if(sp.length<2)return;
    /* База стороны — её внешняя огибающая, ровно та же линия, что рисует пунктир. */
    var ax=vert?0:1,
        ref=(side==='left'||side==='top')
          ? Math.min.apply(null,sp.map(function(q){return q[ax];}))
          : Math.max.apply(null,sp.map(function(q){return q[ax];}));
    g.segments.forEach(function(sg,si){
      var k=shapeAnnSkewOf(sg.p1,sg.p2,vert);
      if(!(k.off>1/64)||shapeAnnOutOf(F&&F.outs,g.id,sg))return;
      /* Подпись садится на СЕРЕДИНУ своего участка и выносится наружу. У конца
         она наезжала на вершину и на соседние размеры — особенно на крутом
         скосе, где оба конца заняты. Середина принадлежит только этому участку,
         поэтому и читается однозначно, к какому ребру относится число. */
      /* Подпись садится в ЦЕНТР ЗАЗОРА между пунктирной базой и ребром, на
         уровне того КОНЦА, где зазор шире всего. Это и есть место, где уход
         физически виден: между отвесом/уровнем и стеклом.
         Ни центр линии, ни сам конец не подходят — по центру число повисает
         вдоль ребра, у конца садится на угол. Если зазор узкий, подпись
         отодвинет реестр: он знает про контур и не даст сесть на линию. */
      var d1=DP(sg.p1),d2=DP(sg.p2),
          far=Math.abs(d1[ax]-ref)>=Math.abs(d2[ax]-ref)?d1:d2,
          gap=ref-far[ax],sg0=gap<0?-1:1,
          x=ax===0?(ref+far[0])/2:far[0],
          y=ax===0?far[1]:(ref+far[1])/2,
          anchor='middle',step=ax===0?[sg0,0]:[0,sg0];
      /* Подложка подписи не закрывает вершину: число — у конца, но мимо него. */
      if(ax===0)y+=(far===d1?d2[1]>d1[1]:d1[1]>d2[1])?SHAPE_NOTE_FONT+4:-SHAPE_NOTE_FONT;
      /* A short horizontal skew is labelled beside its end.  Centering the
         white label on that end erased the first inches of the colored edge. */
      if(ax===1){
        x+=far[0]<(F.x0+F.dw/2)?-26:26;
        /* At a rounded lower-left corner the arc takes the outside space.
           Put the bottom-skew note just inside the glass so its white halo
           cannot erase the short straight edge after the arc. */
        if(side==='bottom'&&far[0]<(F.x0+F.dw/2)&&r.geometry.radiusMeta&&r.geometry.radiusMeta['R:BL']){y-=28;step=[0,-1];}
      }
      /* Угол печатается, только когда его есть смысл читать: при долях градуса
         скобки — шум, эталон их тоже не ставит. */
      /* Старый сдвиг −/+ ещё читается; мышью уклон двигается свободно. */
      var key='inch:callout:'+g.id+':'+si,shift=shapeAnnUiShift(opts,key);x+=step[0]*shift;y+=step[1]*shift;
      var p=shapeAnnPlace2At(x,y,shapeAnnDim(k.off),k.deg>=2?'('+k.deg.toFixed(1)+'°)':'',
        {size:SHAPE_NOTE_FONT,anchor:anchor,weight:600,overContour:true},step);
      out+=shapeAnnItem(opts,key,p.svg,p.x,p.y+p.gap/2-SHAPE_NOTE_FONT*.35,{from:far,vw:F&&F.vw});
    });
  });
  return out;
}

/* ---------- цвет физического ребра ----------
   Та же палитра, что в матрице Edge: опознание ребра идёт по цвету, поэтому
   на чертеже не нужны подписи «A · 48″» — размеры несут цепочки. */
/* Цвета кромок — своя палитра ERP (владелец 11.12.2026: «свой стиль, а не как у Smart glass»; «глубже, серьёзные цвета, не
   разукрашка» — выбрана палитра 1: тёмно-синий, бронза, баклажан, тёмно-зелёный…). Соседние кромки различимы и при протанопии /
   дейтеранопии (расчёт ΔE по Machado 2009 в OKLab, test/drawing-palette.js); прежняя палитра это не проходила (зелёная и
   оранжевая сливались). Размеры Fabrication — графит SHAPE_DIM_INK. */
var SHAPE_EDGE_HEX={A:'#153470',B:'#6e4a19',C:'#4e274b',D:'#034a2e',E:'#156d8b',F:'#434e07',G:'#62345f',H:'#2c6992',I:'#6e351a',J:'#2e663c',K:'#4f3b71',L:'#6b3909'};
var SHAPE_DIM_INK='#2f3a45';
function shapeEdgeColor(id){return SHAPE_EDGE_HEX[id]||'#555';}
/* Свободный контур и правильный многоугольник нумеруют рёбра машинными id:
   E:PV3, E:V7. Оператору нужна буква стороны, как у остальных фигур, и она
   выдаётся по порядку обхода контура. Сам id не меняется — по нему привязаны
   обработка кромки, радиусы и фурнитура, и старые формы не ломаются. */
function shapeEdgeDisplayName(id,index){
  var s=String(id==null?'':id);
  if(/^[A-Z]+[0-9]*$/.test(s))return s;
  var n=index|0,out='';
  do{out=String.fromCharCode(65+n%26)+out;n=Math.floor(n/26)-1;}while(n>=0);
  return out;
}
function shapeEdgeNames(geo){
  var map=Object.create(null),order=[];
  ((geo&&geo.edges)||[]).forEach(function(e){if(map[e.id]===undefined){map[e.id]=null;order.push(e.id);}});
  /* Дуга радиуса — «R · BR» (угол), а не следующая буква: у прямоугольника с радиусом в Edge processing было две «D»
     (владелец 11.12.2026). Буквы сторон идут по порядку без дуг. */
  var n=0;order.forEach(function(id){map[id]=String(id).indexOf('R:')===0?'R · '+String(id).slice(2):shapeEdgeDisplayName(id,n++);});
  return map;
}
/* Контур рёбрами, а не одним путём: каждое ребро своим цветом. */
function shapeAnnContour(r,DP,active,mono){
  var edges=r.geometry.edges||[],out='',names=shapeEdgeNames(r.geometry);
  /* На печати контур остаётся чёрным; буквенные обозначения сторон на самой
     детали больше не нужны. Они сохраняются в редакторе обработок. */
  edges.forEach(function(e){
    var a=DP(e.p1),b=DP(e.p2),sel=active&&active===e.id;
    var col=mono?'#101828':e.id.indexOf('R:')===0?'#101828':shapeEdgeColor(names[e.id]||e.id),w=mono?(sel?4.6:1.9):(sel?4.6:2.4);
    out+='<line class="shape-edge" x1="'+a[0]+'" y1="'+a[1]+'" x2="'+b[0]+'" y2="'+b[1]+'" stroke="'+col+'" stroke-width="'+w+'"'+(sel?' stroke-linecap="square"':'')+'/>';
  });
  return out;
}

/* ---------- сборка ---------- */
/* Наконечник размера — один на весь чертёж: сплошной, как у габарита и петли. У размеров сторон стояла тонкая серая галочка, и
   на листе её не было видно (владелец 14.12.2026: «странное, нет стрелок»). В единицах листа: у любой толщины линии одинаковый. */
function shapeArrowMarker(id,color){return '<marker id="'+id+'" viewBox="0 0 8 8" refX="8" refY="4" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M0 0 L8 4 L0 8 Z" fill="'+color+'"/></marker>';}
function shapeAnnotationDefs(){return '<defs>'+shapeArrowMarker('shpArr','#101828')+shapeArrowMarker('shapeInchArrow','#344054')+'</defs>';}
/* Возвращает {contour, annotations, box} — контур считается по отображаемым
   точкам, чтобы усиленный уклон и его размеры совпадали друг с другом. */
function shapeAnnotationLayer(result,F,active,opts){
  var S=result.line,DP=shapeAnnDisplay(result,S,F),disp=result.points.map(DP);
  var xs=disp.map(function(p){return p[0];}),ys=disp.map(function(p){return p[1];});
  var box={left:Math.min.apply(null,xs),right:Math.max.apply(null,xs),top:Math.min.apply(null,ys),bottom:Math.max.apply(null,ys)};
  var smart=S&&S.shape&&S.shape.type==='smart';
  /* Реестр занятых мест живёт ровно один чертёж: иначе второй чертёж считал бы
     занятыми места первого и разгонял бы подписи в пустоту. Контур засевается
     сразу, чтобы ни одна подпись не села на линию. */
  shapeAnnResetBoxes();shapeAnnSeedContour(disp);
  var ann='';
  if(smart){
    ann+=shapeAnnRefLines(result,S,DP,F.outs);
    ann+=shapeAnnChains(result,S,DP,box,opts,F);
    ann+=shapeAnnCallouts(result,S,DP,opts,F);
  }
  ann+=shapeAnnWitness(result,S,DP);
  ann+=shapeAnnCornersSvg(result,DP,opts);
  ann+=shapeAnnOverhead(result,F,box.left,box.right);
  /* Рёбер немного — рисуем цветной контур по рёбрам (как в Designer);
     у круга/многоугольника рёбер много, там цветная россыпь читается хуже. */
  var byEdge=((result.geometry.edges||[]).length<=512)?shapeAnnContour(result,DP,active,!!(opts&&opts.mono)):'';
  return {DP:DP,points:disp,box:box,annotations:ann,contour:byEdge,smart:smart,
    path:disp.map(function(p,i){return (i?'L ':'M ')+p[0]+' '+p[1];}).join(' ')+' Z'};
}
