/* =====================================================================
   erp/views/shape-label-layout-ui · подписи чертежа: сдвиг мышкой, меню числа, стрелки клавиатуры
   Подпись или линию размера тянут мышкой или стрелками; меню у числа — размер A− / A+, поворот ↻, Hide / Show, Reset и
   ввод самого числа (пишется при наборе, Enter / Tab / клик мимо закрывают, Esc возвращает). Так же мышкой двигается
   штамп. Рисует подписи чертёж (modules/shape/annotate), место каждой лежит в фигуре — sDraft.drawingLayout, ключ подписи;
   ключ|line — линия размера, mm:… — подписи в мм. На рез, цену и отпечаток ревизии не влияет.
   Вынесено из view/sales/shape-ui 15.12.2026 без смены поведения.
   IN : фигура в редакторе и refreshShapeEditor, sShapeRefreshQueued — пересборка отложена до следующего кадра
        (view/sales/shape-ui); SHAPE_LAYOUT_EDIT — числа, которые можно ввести с чертежа, SHAPE_LAYOUT_MENU_AT,
        SHAPE_LAYOUT_TEXT, shapeLayoutTransform, shapeAnnAxisShift (modules/shape/annotate)
   OUT: shapeLayoutSelect, shapeLayoutLineStep, shapeLayoutScale, shapeLayoutTurn, shapeLayoutHide, shapeLayoutShow, shapeLayoutShowAll, shapeLayoutHint, shapeLayoutReset,
        shapeLayoutEdit…, shapeLayoutMenuPress, shapeLayoutPointerDown, shapeLayoutNearestLine, shapeLayoutSegDist — действия с чертежа и ближайшая линия под мышью; shapeLayoutEntry, shapeLayoutSet,
        shapeLayoutPrune, shapeLayoutAdoptLegacy — запись места; shapeLayoutHiddenHTML — список скрытых; shapeAnglesForget;
        shapeStampPointerDown — штамп; sLayoutEdit — выделенная подпись; shapeFabDimShift — сдвиг линии размера Fabrication
        без перерисовки (меню чертежа и карточка); shapeLayoutMenuQuick — меню числа открыть / закрыть без пересборки чертежа;
        shapeSetEdgeTo — сторона между радиусами до угла или прямой участок (corner / straight в меню числа)
   ===================================================================== */

/* ---------- Ручная раскладка подписей (владелец, 1 октября 2026) ----------
   Подпись чертежа выделяется кликом и тянется мышью; меню у подписи меняет
   размер, скрывает и возвращает на место. Чтобы мышью не поставить криво:
   число размера ведётся только вдоль или поперёк своей линии, любая подпись
   прилипает к исходной горизонтали и вертикали, шаг — 4 точки листа.
   Стрелки клавиатуры двигают выделенную подпись на 4, с Shift — на 16. */
let sLayoutEdit=null,sLayoutDrag=null;
var SHAPE_LAYOUT_GRID=4,SHAPE_LAYOUT_STICK=6,SHAPE_LAYOUT_MAX=1200;
/* Сторона между радиусами: '' — до угла, 'tangent' — прямой участок (shapeSharpWanted, A4 плана 15.12.2026). Хранится в
   drawingLayout['edge:<id>'].to — для всех листов фигуры. */
function shapeSetEdgeTo(id,to){
  if(!sDraft)return;
  var m=shapeLayoutMap(),k='edge:'+id,r=m[k]||{};
  if(to==='tangent')r.to='tangent';else delete r.to;
  if(Object.keys(r).length)m[k]=r;else delete m[k];
  render();
}
function shapeLayoutMap(){
  var m=sDraft.drawingLayout;
  if(!m||typeof m!=='object'||Array.isArray(m))sDraft.drawingLayout={};
  return sDraft.drawingLayout;
}
function shapeLayoutEntry(key){
  var m=shapeLayoutMap();
  if(!m[key])shapeMbAdopt(key);
  return m[key]||(m[key]={});
}
/* Пустая запись не хранится. */
function shapeLayoutPrune(key){
  var m=shapeLayoutMap(),r=m[key];if(!r)return;
  var plain=!r.dx&&!r.dy&&(!r.scale||r.scale===1)&&r.hide!==true&&r.show!==true&&!r.off&&!r.turn;
  if(plain)delete m[key];
}
/* Сдвиги цепочек кнопками −/+ раньше жили только в этом браузере. При первой
   правке формы они переезжают в саму форму и дальше идут с заказом. */
function shapeLayoutAdoptLegacy(){
  if(!sDraft)return;
  var scope=shapeMetricOffsetScope(shapeDraftResult(),null,'inch'),old=sMetricOffsets[scope];if(!old)return;
  Object.keys(old).forEach(function(k){
    var n=Math.round(+old[k]||0);if(!n)return;
    var rec=shapeLayoutEntry(k);
    if(rec.off==null)rec.off=Math.max(-4,Math.min(8,n));
  });
  delete sMetricOffsets[scope];
  shapeMetricSaveOffsets();
}
function shapeLayoutClamp(v){
  v=Math.round(+v||0);
  return Math.max(-SHAPE_LAYOUT_MAX,Math.min(SHAPE_LAYOUT_MAX,v));
}
function shapeLayoutSet(key,dx,dy){
  var rec=shapeLayoutEntry(key);
  dx=shapeLayoutClamp(dx);dy=shapeLayoutClamp(dy);
  if(dx)rec.dx=dx;else delete rec.dx;
  if(dy)rec.dy=dy;else delete rec.dy;
  shapeLayoutPrune(key);
}
function shapeLayoutSelect(key){
  if(!sDraft)return;
  var was=sLayoutEdit&&sLayoutEdit.key,panel=!!(sDimEdit||sMetricDimEdit);
  if(!sLayoutEdit||sLayoutEdit.key!==key)SHAPE_LAYOUT_MENU_AT={};
  sDimEdit=null;sMetricDimEdit=null;sLayoutEdit=key?{key:key}:null;
  var ed=key&&SHAPE_LAYOUT_EDIT[key];
  sShapeLayoutFocus=!!(ed&&ed.apply);
  sShapeLayoutTyped=null;
  sShapeLayoutStart=sShapeLayoutFocus?{key:key,value:String(ed.value==null?'':ed.value)}:null;
  if(!panel&&shapeLayoutMenuQuick(key,was)){if(sShapeLayoutFocus)shapeAfterRenderFocus();return;}
  refreshShapeEditor();shapeLayoutLook(key,'select');
  /* Пересборка отложена (клик мышью, shapeRefreshSoon) — поле числа получит фокус после неё (shapeRefreshFlush). */
  if(sShapeLayoutFocus&&!sShapeRefreshQueued)shapeAfterRenderFocus();
}
/* Меню числа — открыть (key) или закрыть (null) на готовом чертеже, без его пересборки. Выбор подписи меняет на чертеже только
   класс active и само меню, а меню — то же shapeLayoutMenuSvg с теми же числами, что запомнил чертёж (SHAPE_LAYOUT_MENU_ARGS),
   на том же месте (за подписью) и так же поднятое наверх (shapeMenusOnTop). Нельзя — false, и чертёж пересобирается:
   подписи нет на чертеже или она там не одна, меню для неё не известно, прежнее меню стояло у скрытого размера Fabrication
   (его след виден, только пока он выбран, shape-dim-chain-ui). Владелец 15.12.2026: «кликнул, выбрал, двинул — и ничего не жду». */
function shapeLayoutMenuQuick(key,was){
  var box=document.getElementById('shapeLivePreview');if(!box||!shapeDimUi)return false;
  var at=function(k){return box.querySelectorAll('[data-layout-key="'+CSS.escape(String(k))+'"]');};
  if(was&&was!==key){var w=at(was);if(w.length&&w[0].closest('.shape-mb-hidden'))return false;}
  var el=null,a=key&&SHAPE_LAYOUT_MENU_ARGS[key];
  if(key){
    var all=at(key);if(!a||all.length!==1)return false;
    el=all[0];if(!el.classList.contains('shape-layout-item')&&!el.classList.contains('shape-layout-ghost'))return false;
  }
  box.querySelectorAll('.shape-dim-menu').forEach(function(m){
    var top=m.parentNode;m.remove();
    if(top&&top.hasAttribute&&top.hasAttribute('data-menu-top')&&!top.firstChild)top.remove();
  });
  box.querySelectorAll('.shape-layout-item.active').forEach(function(x){x.classList.remove('active');});
  if(el){
    if(el.classList.contains('shape-layout-item'))el.classList.add('active');
    el.insertAdjacentHTML('afterend',shapeLayoutMenuSvg(key,a[0],a[1],a[2],a[3]));
  }
  shapeMenusOnTop();shapeLayoutKeepFocus();
  return true;
}
/* Вид подписи до отложенной пересборки чертежа (shapeRefreshSoon): выбрана, спрятана или на новом месте, в новом размере
   и повороте — видно в первом же кадре. Место берётся из записи фигуры, тем же shapeAnnAxisShift и shapeLayoutTransform,
   что у чертежа: несколько A− и ↻ подряд до пересборки складываются, а пересборка рисует то же начисто.
   Пересборка сразу (тесты, клавиши, поля) — ничего не делает. */
function shapeLayoutLook(key,how){
  var box=sShapeRefreshQueued&&document.getElementById('shapeLivePreview');if(!box)return;
  var keys=[String(key)];if(how==='hide')keys.push(key+'|line');
  if(how==='select')box.querySelectorAll('.shape-layout-item.active').forEach(function(el){el.classList.remove('active');});
  var rec=(sDraft.drawingLayout||{})[key]||{};
  keys.forEach(function(k){box.querySelectorAll('[data-layout-key="'+CSS.escape(k)+'"]').forEach(function(el){
    if(how==='select'){el.classList.add('active');return;}
    if(how==='hide'){el.style.opacity='.3';return;}
    var n=function(a){var x=+el.getAttribute('data-layout-'+a);return isFinite(x)?x:0;};
    var sh=shapeAnnAxisShift({axis:el.getAttribute('data-layout-axis'),nx:n('nx'),ny:n('ny')},+rec.dx||0,+rec.dy||0);
    el.setAttribute('transform',shapeLayoutTransform(sh[0],sh[1],+rec.scale||1,n('ax'),n('ay'),+rec.turn||0));
  });});
}
/* Клик, который браузер шлёт за отпусканием мыши на подписи. Пересборка сразу убирала из-под него подпись, и он не доходил
   ни до чего; с отложенной он попал бы в то, что под ней (след скрытого угла, метку отверстия) — гасим его так же. */
function shapeLayoutSwallowClick(){
  var stop=function(ev){ev.stopPropagation();ev.preventDefault();};
  window.addEventListener('click',stop,{capture:true,once:true});
  setTimeout(function(){window.removeEventListener('click',stop,true);},0);
}

/* ---------- Число в поле меню ----------
   Владелец 11.12.2026: «открыл окно, ввёл цифру — оно сместилось; клик вне блока, Enter или Tab —
   закрыл»: число записывается при наборе — тем же путём, что карточка, — как только оно целое («8 1/» ждёт, «8 1/2» —
   сразу); в поле остаётся то, что набрано. Enter, Tab, клик мимо — закрыть с новым числом; Esc — вернуть число, с которым
   поле открыли, и закрыть. Пока набирают, предупреждения молчат: неверное число не пишется, поле красное; на Enter / Tab /
   клике мимо — запись как раньше, с предупреждением. */
var sShapeLayoutFocus=false,sShapeLayoutTyped=null,sShapeLayoutStart=null,sShapeLayoutMenuPress=false;
function shapeLayoutEditReady(key,text){
  var t=String(text||'').trim();if(!t)return false;
  if(/^cut:/.test(key)){
    return t.split(/\s*[x×X*]\s*/).every(function(s){
      var size=fabParseDimStrict(s);
      return size.ok&&size.v>0;
    });
  }
  var r=fabParseDimStrict(t);
  return r.ok&&r.v>=0;
}
/* Записать молча: что не прошло (предупреждение) — откатить к тому, что было до этой буквы. */
function shapeLayoutApplyQuiet(ed,text){
  var snap=JSON.stringify(sDraft),said=false,alertWas=window.alert;
  window.alert=function(){said=true;};
  var fits=shapeDraftFits();
  try{ed.apply(text);}finally{window.alert=alertWas;}
  if(said){sDraft=JSON.parse(snap);return false;}
  /* Экран уже перерисован без чертежа — вернуть и его. */
  if(fits&&!shapeDraftFits()){sDraft=JSON.parse(snap);render();return false;}
  return true;
}
/* Фигура строится. Первая цифра «20» ставила окно на край стекла, и чертёж пропадал вместе с полем (аудит 13.12.2026). */
function shapeDraftFits(){return shapeSheetOk(shapeDraftResult());}
function shapeLayoutEditInput(key,el){
  var ed=SHAPE_LAYOUT_EDIT[key];if(!ed||!ed.apply||!el)return;
  var raw=String(el.value||''),ok=shapeLayoutEditReady(key,raw);
  sShapeLayoutTyped={key:key,text:raw,s0:el.selectionStart,s1:el.selectionEnd,bad:!ok};
  if(ok)ok=shapeLayoutApplyQuiet(ed,raw.trim());
  sShapeLayoutTyped.bad=!ok;sLayoutEdit={key:key};
  if(ok)refreshShapeEditor();
  shapeLayoutEditRestore();
}
/* После перерисовки — то же поле, тот же набранный текст и курсор на месте. */
function shapeLayoutEditRestore(){
  var t=sShapeLayoutTyped;if(!t)return;
  var n=document.querySelector('input[data-layout-edit="'+String(t.key).replace(/"/g,'\\"')+'"]');if(!n)return;
  if(n.value!==t.text)n.value=t.text;
  n.classList.toggle('bad',!!t.bad);
  if(document.activeElement!==n)n.focus();
  try{n.setSelectionRange(t.s0,t.s1);}catch(e){}
}
/* Закрыть с набранным числом. Набранное, но не записанное (неверное) — записать как раньше: предупреждение скажет, что не так. */
function shapeLayoutEditCommit(key,el){
  var ed=SHAPE_LAYOUT_EDIT[key],t=sShapeLayoutTyped;
  sShapeLayoutTyped=null;sShapeLayoutStart=null;sLayoutEdit=null;SHAPE_LAYOUT_MENU_AT={};
  if(ed&&ed.apply&&t&&t.key===key&&t.bad&&String(t.text).trim()){
    var snap=JSON.stringify(sDraft),fits=shapeDraftFits();
    ed.apply(String(t.text).trim());
    var r=shapeDraftResult();
    if(fits&&!shapeSheetOk(r)){
      var why=String(r.errors&&r.errors[0]||r.reason||'It does not fit this glass.');
      sDraft=JSON.parse(snap);
      refreshShapeEditor();
      alert('This number does not fit: '+why);
      return;
    }
  }
  /* Ничего не записали сейчас (набранное уже на чертеже) — только закрыть меню, без пересборки. */
  else if(shapeLayoutMenuQuick(null,key))return;
  refreshShapeEditor();
}
function shapeLayoutEditKey(key,ev,el){
  if(ev.key==='Escape'){
    ev.preventDefault();
    var st=sShapeLayoutStart,ed=SHAPE_LAYOUT_EDIT[key],back=!!(st&&st.key===key&&sShapeLayoutTyped&&ed&&ed.apply&&shapeLayoutEditReady(key,st.value));
    if(back)shapeLayoutApplyQuiet(ed,st.value);
    sShapeLayoutTyped=null;sShapeLayoutStart=null;sLayoutEdit=null;SHAPE_LAYOUT_MENU_AT={};
    if(!back&&shapeLayoutMenuQuick(null,key))return;
    refreshShapeEditor();
    return;
  }
  if(ev.key!=='Enter'&&ev.key!=='Tab')return;
  ev.preventDefault();
  shapeLayoutEditCommit(key,el);
}
/* Клик мимо меню: поле теряет фокус — закрыть с новым числом. Нажатие на кнопку самого меню (− + A± …) поле не закрывает. */
/* Нажали в меню: отметка живёт до отпускания мыши, а не по таймеру — на занятом ПК перерисовка дольше 400 мс, и поле закрывалось
   от нажатия на кнопку самого меню. Потеря фокуса случается на нажатии — после отметки. */
function shapeLayoutMenuPress(){
  var a=document.activeElement;
  sShapeLayoutMenuPress=true;
  sShapeLayoutKeepFocus=!!(a&&a.getAttribute&&a.getAttribute('data-layout-edit'));
  document.addEventListener('pointerup',function(){
    setTimeout(function(){sShapeLayoutMenuPress=false;},0);
  },{once:true,capture:true});
}
/* После кнопки меню (− + A± ↻) курсор — снова в поле: Enter, Tab и набор числа работают дальше. */
var sShapeLayoutKeepFocus=false;
function shapeLayoutKeepFocus(){
  if(!sShapeLayoutKeepFocus)return;
  sShapeLayoutKeepFocus=false;
  if(sShapeLayoutTyped){shapeLayoutEditRestore();return;}
  var n=document.querySelector('input[data-layout-edit]');if(!n)return;
  n.focus();
  try{var end=n.value.length;n.setSelectionRange(end,end);}catch(e){}
}
function shapeLayoutEditBlur(key,el){
  var inMenu=sShapeLayoutMenuPress;
  setTimeout(function(){
    if(inMenu||sShapeLayoutMenuPress||!sLayoutEdit||sLayoutEdit.key!==key)return;
    var a=document.activeElement;if(a&&a.getAttribute&&a.getAttribute('data-layout-edit')===key)return;
    /* Мимо — это начало перетаскивания другой подписи: перерисовка сейчас оборвала бы его; меню закроет конец перетаскивания. */
    if(sLayoutDrag){sShapeLayoutTyped=null;sShapeLayoutStart=null;return;}
    shapeLayoutEditCommit(key,el);
  },0);
}

/* ---------- Кнопки меню ---------- */
/* − / + у размера Fabrication — линия размера на шаг дальше от стекла / ближе (как прежние кнопки). Сдвиг без перерисовки:
   меню на чертеже оставляет открытым своё меню, карточка — своё (shapeFabDimStep), и каждая перерисовывает чертёж один раз. */
function shapeFabDimShift(key,step){
  var ed=SHAPE_LAYOUT_EDIT[key],n=ed&&ed.nudge;if(!sDraft||!n)return false;
  var lineKey=key+'|line',rec=shapeLayoutEntry(lineKey),d=n.dir*step*SHAPE_DIM_STEP;
  if(n.vertical)shapeLayoutSet(lineKey,(+rec.dx||0)+d,+rec.dy||0);
  else shapeLayoutSet(lineKey,+rec.dx||0,(+rec.dy||0)+d);
  return true;
}
function shapeFabDimNudge(key,step){
  if(!shapeFabDimShift(key,step))return;
  sLayoutEdit={key:key};refreshShapeEditor();
  shapeLayoutLook(key+'|line','place');
}
function shapeLayoutScale(key,step){
  if(!sDraft)return;
  shapeLayoutAdoptLegacy();
  var rec=shapeLayoutEntry(key),sc=Math.round(((+rec.scale||1)+(step<0?-.1:.1))*10)/10;
  sc=Math.max(.6,Math.min(2,sc));
  if(sc===1)delete rec.scale;else rec.scale=sc;
  shapeLayoutPrune(key);sLayoutEdit={key:key};refreshShapeEditor();shapeLayoutLook(key,'place');
}
/* ↻ — подпись поворачивает чертёжник: 90° за нажатие, четвёртое возвращает (владелец, 07.12.2026: «для всех цифр»). */
function shapeLayoutTurn(key){
  if(!sDraft)return;
  var rec=shapeLayoutEntry(key),turn=((+rec.turn||0)+90)%360;
  if(turn)rec.turn=turn;else delete rec.turn;
  shapeLayoutPrune(key);sLayoutEdit={key:key};refreshShapeEditor();shapeLayoutLook(key,'place');
}
/* Угол дюймового чертежа не скрывается, а включается (shapeAngleByChoice). */
function shapeLayoutHide(key){
  if(!sDraft)return;
  shapeLayoutAdoptLegacy();
  if(shapeAngleByChoice(key)){
    delete shapeLayoutMap()[key];
    sLayoutEdit=null;
  }else{
    shapeLayoutEntry(key).hide=true;
    sLayoutEdit={key:key};
  }
  refreshShapeEditor();shapeLayoutLook(key,'hide');
}
/* Вершины другие — включённые углы уходят: номер вершины достаётся новой. */
function shapeAnglesForget(id){
  var m=sDraft.drawingLayout||{};
  Object.keys(m).forEach(function(k){
    if(shapeAngleByChoice(k)&&(id==null||k==='angle:'+id))delete m[k];
  });
}
/* Записи «скрыто» нет — число спрятал размер Size из 2D sketch (повтор, shapeLiteSheetSvg): «показать» запоминается,
   иначе лист спрячет его снова. */
function shapeLayoutUnhide(key){
  var rec=shapeLayoutEntry(key);
  if(shapeAngleByChoice(key)||rec.hide!==true)rec.show=true;
  delete rec.hide;
  shapeLayoutPrune(key);
}
function shapeLayoutShow(key){
  if(!sDraft)return;
  shapeLayoutUnhide(key);sLayoutEdit={key:key};refreshShapeEditor();
}
/* B6 плана 15.12 (заметка 88690): Show all — все скрытые из этого списка разом. */
function shapeLayoutShowAll(keys){
  if(!sDraft||!Array.isArray(keys))return;
  keys.forEach(function(k){shapeLayoutUnhide(String(k));});
  sLayoutEdit=null;refreshShapeEditor();
}
/* Наведение на «Show …» подсвечивает кружок скрытого размера на чертеже — видно, какая кнопка к какому. */
function shapeLayoutHint(key,on){
  if(typeof document==='undefined')return;
  document.querySelectorAll('#shapeLivePreview [data-layout-key]').forEach(function(el){
    if(el.getAttribute('data-layout-key')===key)el.classList.toggle('hint',!!on);
  });
}
function shapeLayoutReset(key){
  if(!sDraft)return;
  var rec=shapeLayoutEntry(key);
  ['dx','dy','scale','hide','turn'].forEach(function(k){delete rec[k];});
  shapeLayoutPrune(key);sLayoutEdit={key:key};refreshShapeEditor();
}
/* Стрелки клавиатуры ведут подпись по той же оси, что и мышь: линия размера
   — только поперёк себя. */
function shapeLayoutAxisOf(key){
  var el=typeof document!=='undefined'&&document.querySelector('#shapeLivePreview [data-layout-key="'+key+'"]');
  if(!el)return {axis:'free'};
  return {axis:el.getAttribute('data-layout-axis')||'free',nx:+el.getAttribute('data-layout-nx')||0,ny:+el.getAttribute('data-layout-ny')||0};
}
function shapeLayoutAxisMove(a,dx,dy){
  if(a.axis==='x')return [dx,0];
  if(a.axis==='y')return [0,dy];
  if(a.axis==='n'){var t=dx*a.nx+dy*a.ny;return [t*a.nx,t*a.ny];}
  return [dx,dy];
}
function shapeLayoutNudge(key,dx,dy){
  if(!sDraft)return;
  shapeLayoutAdoptLegacy();
  var rec=shapeLayoutEntry(key),m=shapeLayoutAxisMove(shapeLayoutAxisOf(key),dx,dy);
  shapeLayoutSet(key,(+rec.dx||0)+m[0],(+rec.dy||0)+m[1]);
  sLayoutEdit={key:key};refreshShapeEditor();
}

/* − / + в меню линии размера: шаг SHAPE_LAYOUT_LINE_STEP точек от фигуры (+) или к ней (−); (nx, ny) — нормаль наружу (B1). */
var SHAPE_LAYOUT_LINE_STEP=8;
function shapeLayoutLineStep(key,sign,nx,ny){shapeLayoutNudge(key,sign*SHAPE_LAYOUT_LINE_STEP*(+nx||0),sign*SHAPE_LAYOUT_LINE_STEP*(+ny||0));}

/* ---------- Скрытые подписи ---------- */
/* Понятное имя скрытой подписи — её собственный текст с последнего чертежа. */
function shapeLayoutKeyText(key){
  var t=typeof SHAPE_LAYOUT_TEXT!=='undefined'&&SHAPE_LAYOUT_TEXT[key];if(t)return t;
  var p=String(key).split(':');
  return p.slice(1).join(' ')||key;
}
function shapeLayoutHiddenHTML(only){
  var m=sDraft&&sDraft.drawingLayout;if(!m)return '';
  var marks=(sDraft.features||[]).filter(function(f){return shapeIsPointMark(f)&&f.type!=='stamp';}).map(function(f){return f.id;});
  var keys=Object.keys(m).filter(function(k){
    /* Размеры до надписи работы спрятаны всегда (вариант A, 22.12.2026) — в полосе не перечисляются, вернуть — Show в карточке. */
    return m[k]&&m[k].hide===true&&!shapeAngleByChoice(k)&&!marks.some(function(id){return k===id+':h'||k===id+':v';})&&(!only||only(k));
  });
  if(!keys.length)return '';
  var buttons=keys.map(function(k){
    var key=String(k??'');
    return `<button type='button' data-layout-show='${esc(key)}' ${onAct('click',shapeLayoutShow,key)} ${onAct('mouseenter',shapeLayoutHint,key,true)} ${onAct('mouseleave',shapeLayoutHint,key,false)} ${onAct('focus',shapeLayoutHint,key,true)} ${onAct('blur',shapeLayoutHint,key,false)}>Show ${esc(shapeLayoutKeyText(k))}</button>`;
  }).join('');
  var all=keys.length>1?`<button type='button' class='shape-hidden-all' data-layout-show-all ${onAct('click',shapeLayoutShowAll,keys)}>Show all</button>`:'';
  return `<div class='shape-hidden-angles shape-hidden-layout'><span>Hidden</span>${all}${buttons}</div>`;
}

/* ---------- Мышь: подпись и линия размера ---------- */
/* Магниты: линия размера ходит только поперёк себя (оси x/y), число размера —
   по одной оси (какую мышь тянет сильнее), любая подпись прилипает к исходным
   линиям, всё ложится на сетку. Shift — строго по одной оси и для свободной
   подписи. */
function shapeLayoutSnap(d,dx,dy,shift){
  var toGrid=function(v){return Math.round(v/SHAPE_LAYOUT_GRID)*SHAPE_LAYOUT_GRID;};
  /* Косая линия размера — по нормали: магнит и сетка по самому сдвигу. */
  if(d.axis==='n'){
    var t=dx*d.nx+dy*d.ny;
    if(Math.abs(t)<SHAPE_LAYOUT_STICK)t=0;
    t=toGrid(t);
    return [shapeLayoutClamp(t*d.nx),shapeLayoutClamp(t*d.ny)];
  }
  if(d.axis==='y')dx=d.dx0;
  else if(d.axis==='x')dy=d.dy0;
  else if(d.axis==='dim'||shift){
    /* Ось выбирается один раз за тягу: раньше на каждом шаге — какая сильнее, и при косом движении число скакало с оси на ось
       рывками 16–36 точек (владелец 11.12.2026: «проскок, гэп откидывает»). */
    var mx=Math.abs(dx-d.dx0),my=Math.abs(dy-d.dy0),stronger=mx>=my?'x':'y';
    if(!d.lock&&Math.max(mx,my)>=8)d.lock=stronger;
    if((d.lock||stronger)==='x')dy=d.dy0;else dx=d.dx0;
  }
  if(Math.abs(dx)<SHAPE_LAYOUT_STICK)dx=0;
  if(Math.abs(dy)<SHAPE_LAYOUT_STICK)dy=0;
  return [shapeLayoutClamp(toGrid(dx)),shapeLayoutClamp(toGrid(dy))];
}
/* Полоса ловли линии шире самой линии и ложится на чужие числа: нажали на число — берётся число (аудит 13.12.2026: клик по
   «20 1/8» открывал меню линии соседнего окна). */
function shapeLayoutNumberAt(ev,el){
  var isLine=function(n){return /\|line$/.test(n.getAttribute('data-layout-key')||'');};
  if(!isLine(el)||!document.elementsFromPoint)return el;
  var hit=document.elementsFromPoint(ev.clientX,ev.clientY).map(function(n){
    return n.closest&&n.tagName.toLowerCase()==='text'?n.closest('[data-layout-key]'):null;
  }).find(function(n){return n&&!isLine(n)&&n.ownerSVGElement===el.ownerSVGElement;});
  return hit||shapeLayoutNearestLine(ev,el)||el;
}
/* Расстояние от точки p до отрезка a–b. */
function shapeLayoutSegDist(p,a,b){
  var vx=b[0]-a[0],vy=b[1]-a[1],l=vx*vx+vy*vy,t=l?Math.max(0,Math.min(1,((p[0]-a[0])*vx+(p[1]-a[1])*vy)/l)):0;
  return Math.hypot(p[0]-a[0]-t*vx,p[1]-a[1]-t*vy);
}
/* Размеры стоят тесно (G2 плана 15.12, полоса 7 × 57: столбец 10 3/4 / 10 11/16 у лесенки): полоса ловли шире, и под мышью
   их бывает несколько. Берётся та линия, что ближе всего к мыши, а не та, что нарисована последней. */
function shapeLayoutNearestLine(ev,el){
  if(!document.elementsFromPoint)return null;
  var best=null,bd=Infinity,p=[ev.clientX,ev.clientY];
  document.elementsFromPoint(ev.clientX,ev.clientY).forEach(function(n){
    if(!n.classList||!n.classList.contains('shape-layout-hit')||!n.getScreenCTM)return;
    var item=n.closest('[data-layout-key]'),m=n.getScreenCTM();
    if(!item||!/\|line$/.test(item.getAttribute('data-layout-key')||'')||(el&&item.ownerSVGElement!==el.ownerSVGElement)||!m)return;
    var at=function(x,y){return [m.a*x+m.c*y+m.e,m.b*x+m.d*y+m.f];};
    var g=function(k){return +n.getAttribute(k)||0;};
    var d=shapeLayoutSegDist(p,at(g('x1'),g('y1')),at(g('x2'),g('y2')));
    if(d<bd){bd=d;best=item;}
  });
  return best;
}
/* Подсветка под мышью — у той же ближайшей линии, что возьмёт нажатие. */
function shapeLayoutHover(ev){
  if(sLayoutDrag||typeof document==='undefined')return;
  var t=ev.target,box=t&&t.closest&&t.closest('#shapeLivePreview');
  var near=box&&t.closest('.shape-layout-hit')?shapeLayoutNearestLine(ev,null):null;
  document.querySelectorAll('#shapeLivePreview .shape-layout-item.near').forEach(function(n){if(n!==near)n.classList.remove('near');});
  if(near)near.classList.add('near');
}
if(typeof document!=='undefined'&&document.addEventListener)document.addEventListener('pointermove',shapeLayoutHover);
function shapeLayoutPointerDown(ev,el){
  if(!sDraft||ev.button>0)return;
  /* Меню числа лежит внутри его линии размера: нажатие на A− / A+ / Hide /
     Reset линию не берёт, иначе клик уходил линии и выделял её — в мм число
     габарита не увеличивалось. */
  if(ev.target&&ev.target.closest&&ev.target.closest('.shape-dim-menu'))return;
  ev.stopPropagation();
  el=shapeLayoutNumberAt(ev,el);
  var svg=el.ownerSVGElement,m=svg&&svg.getScreenCTM&&svg.getScreenCTM();if(!m)return;
  /* Подпись в повёрнутой цепочке (косая кромка): мышь считается в осях цепочки. */
  var pm=el.parentNode&&el.parentNode.getScreenCTM&&el.parentNode.getScreenCTM();
  var turned=!!pm&&Math.abs(pm.b*m.a-pm.a*m.b)>1e-6*Math.abs(m.a*m.a||1);
  if(turned)m=pm;
  var inv=m.inverse(),at=function(e){
    var p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;
    return p.matrixTransform(inv);
  };
  var num=function(k){var v=+el.getAttribute('data-layout-'+k);return isFinite(v)?v:0;};
  sLayoutDrag={turned:turned,key:el.getAttribute('data-layout-key'),el:el,at:at,start:at(ev),
    dx0:num('dx'),dy0:num('dy'),dx:num('dx'),dy:num('dy'),s:num('s')||1,turn:num('turn'),ax:num('ax'),ay:num('ay'),
    axis:el.getAttribute('data-layout-axis')||'free',nx:num('nx'),ny:num('ny'),moved:false};
  try{el.setPointerCapture(ev.pointerId);}catch(e){}
  el.addEventListener('pointermove',shapeLayoutPointerMove);
  el.addEventListener('pointerup',shapeLayoutPointerUp);
  el.addEventListener('pointercancel',shapeLayoutPointerUp);
  ev.preventDefault();
}
function shapeLayoutPointerMove(ev){
  var d=sLayoutDrag;if(!d)return;
  var p=d.at(ev),rx=p.x-d.start.x,ry=p.y-d.start.y;
  if(!d.moved&&Math.hypot(rx,ry)<3)return;
  d.moved=true;
  var q=shapeLayoutSnap(d,d.dx0+rx,d.dy0+ry,ev.shiftKey);d.dx=q[0];d.dy=q[1];
  /* Лист держит подпись и линию у края сразу, а не после отпускания: иначе отпустил — и линия отскакивала. */
  var svg=d.el.ownerSVGElement,vb=svg&&svg.viewBox&&svg.viewBox.baseVal;
  if(vb&&vb.width>60&&vb.height>60&&!d.turned){
    var edge=d.axis==='x'||d.axis==='y'?30:28;
    d.dx=Math.max(vb.x+edge-d.ax,Math.min(vb.x+vb.width-edge-d.ax,d.dx));
    d.dy=Math.max(vb.y+edge-d.ay,Math.min(vb.y+vb.height-edge-d.ay,d.dy));
  }
  d.el.setAttribute('transform',shapeLayoutTransform(d.dx,d.dy,d.s,d.ax,d.ay,d.turn));
  d.el.classList.add('dragging');
}
function shapeLayoutPointerUp(ev){
  var d=sLayoutDrag;sLayoutDrag=null;if(!d)return;
  d.el.removeEventListener('pointermove',shapeLayoutPointerMove);
  d.el.removeEventListener('pointerup',shapeLayoutPointerUp);
  d.el.removeEventListener('pointercancel',shapeLayoutPointerUp);
  try{d.el.releasePointerCapture(ev.pointerId);}catch(e){}
  if(ev.type==='pointercancel'){refreshShapeEditor();return;}
  /* Не сдвинули — это клик: открыть меню подписи. */
  if(!d.moved){shapeLayoutSelect(d.key);if(sShapeRefreshQueued)shapeLayoutSwallowClick();return;}
  shapeLayoutAdoptLegacy();
  shapeLayoutSet(d.key,d.dx,d.dy);
  sDimEdit=null;sMetricDimEdit=null;sLayoutEdit={key:d.key};SHAPE_LAYOUT_MENU_AT={};
  /* Подпись уже стоит на новом месте (transform при перетаскивании) — пересборка чертежа может идти следом. */
  refreshShapeEditor();
  if(sShapeRefreshQueued)shapeLayoutSwallowClick();
}

/* ---------- Мышь: штамп ----------
   Штамп двигается мышкой прямо на чертеже (владелец, 25.11.2026). Пока
   тянем — двигается только картинка; при отпускании новое место пишется в
   штамп с шагом 1/16″. Вне стекла штамп не кладётся — остаётся где был. */
var sStampDrag=null;
function shapeStampPointerDown(ev,svg){
  if(!sDraft||ev.button>0||sManufacturingPlace)return;
  var el=ev.target&&ev.target.closest&&ev.target.closest('.shape-temper-stamp[data-stamp-id]');if(!el)return;
  var id=el.getAttribute('data-stamp-id');
  var f=(sDraft.features||[]).find(function(x){return x&&x.id===id&&x.type==='stamp';});if(!f)return;
  var m=svg.getScreenCTM&&svg.getScreenCTM();if(!m)return;
  var inv=m.inverse(),at=function(e){
    var p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;
    return p.matrixTransform(inv);
  };
  sStampDrag={f:f,el:el,at:at,start:at(ev),dx:0,dy:0,moved:false};
  try{el.setPointerCapture(ev.pointerId);}catch(e){}
  el.addEventListener('pointermove',shapeStampPointerMove);
  el.addEventListener('pointerup',shapeStampPointerUp);
  el.addEventListener('pointercancel',shapeStampPointerUp);
  ev.stopPropagation();ev.preventDefault();
}
function shapeStampPointerMove(ev){
  var d=sStampDrag;if(!d)return;
  var p=d.at(ev);d.dx=p.x-d.start.x;d.dy=p.y-d.start.y;
  if(!d.moved&&Math.hypot(d.dx,d.dy)<3)return;
  d.moved=true;
  d.el.setAttribute('transform','translate('+d.dx.toFixed(1)+' '+d.dy.toFixed(1)+')');
  d.el.classList.add('dragging');
}
function shapeStampPointerUp(ev){
  var d=sStampDrag;sStampDrag=null;if(!d)return;
  d.el.removeEventListener('pointermove',shapeStampPointerMove);
  d.el.removeEventListener('pointerup',shapeStampPointerUp);
  d.el.removeEventListener('pointercancel',shapeStampPointerUp);
  try{d.el.releasePointerCapture(ev.pointerId);}catch(e){}
  if(!d.moved||ev.type==='pointercancel'){
    d.el.removeAttribute('transform');d.el.classList.remove('dragging');
    if(!d.moved)toggleShapeFeatureCard(d.f.id);
    return;
  }
  var external=shapeIsDxfSource(sDraft)&&typeof shapeProdDxfTransform==='function';
  var T=external?shapeProdDxfTransform():shapeDrawnPreviewTransform(shapeDraftResult());
  var from=T&&shapeAt(T,[inch(d.f.x),inch(d.f.y)]),to=T&&shapeInv(T,[from[0]+d.dx,from[1]+d.dy]);
  var x=T?shapeSnapManufacturing16(to[0]):NaN,y=T?shapeSnapManufacturing16(to[1]):NaN;
  if(T&&T.sc>0&&isFinite(x)&&isFinite(y)&&fabPointInPoly([x,y],T.P)){
    var g0=shapeManufacturingGeometry(),p0=g0&&shapeStampPosition(d.f,g0);
    if(p0){shapePinRef(d.f.id,'h',p0.hRef);shapePinRef(d.f.id,'v',p0.vRef);}
    d.f.x=shapeFrac16(x);d.f.y=shapeFrac16(y);
  }
  render();
}

/* ---------- Клавиатура: стрелки и Esc у выделенной подписи ---------- */
if(typeof document!=='undefined'&&document.addEventListener)document.addEventListener('keydown',function(ev){
  if(!sLayoutEdit||!sDraft)return;
  var t=ev.target;
  if(t&&(/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)||t.isContentEditable))return;
  if(ev.key==='Escape'){sLayoutEdit=null;refreshShapeEditor();return;}
  var step=ev.shiftKey?16:SHAPE_LAYOUT_GRID;
  var move={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[ev.key];
  if(!move)return;
  ev.preventDefault();
  shapeLayoutNudge(sLayoutEdit.key,move[0],move[1]);
});
