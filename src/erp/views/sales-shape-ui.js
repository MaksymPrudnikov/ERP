/* =====================================================================
   view/sales/shape-ui · schema-v2
   Полный редактор finished geometry, features, edgework и cutting output.
   Геометрия и экспорт принадлежат modules/shape/*; экран только редактирует.
   IN : фигура строки (DB.shapeDef), модули modules/shape/*
   OUT: окно Shape (viewShapeSkill, sEdit); сохранённая фигура — DB.shapeDef
   ===================================================================== */

/* sShapeOpenSeq — номер открытия редактора: прокрутка панели держится внутри одной фигуры и одной вкладки, а не между ними. */
let sShapeOpenSeq=0;
let sEdit=null,sDraft=null,sView='setup',sWorkspaceTab='designer',sEdgeworkOpen=false,sFeaturesOpen=false,sFeatureExpandedId=null,sSourceOpen=false,sManufacturingOpen=false,sManufacturingPlace=null,sManufacturingSelected=null;
/* Начатая форма: новая версия ERP не перезагружает вкладку сама (erp/storage). */
(window.STORAGE_UNSAVED=window.STORAGE_UNSAVED||[]).push(()=>sEdit!==null);
/* Карточка, у которой открыт ввод своей модели. Состояние экрана, а не
   данных: пока имя не вписано, «своя модель» и «модель не выбрана» выглядят
   в записи одинаково — у обеих пустые id и имя. */
let sManufacturingCustomId=null;
/* Размер, у которого открыта панель управления прямо на чертеже. */
let sDimEdit=null,sMetricDimEdit=null;
/* Редко используемый метрический слой: включён ли он — состояние экрана, а
   раскладка его подписей живёт в форме (drawingLayout, ключи mm:…), как у
   дюймов. Старые сдвиги −/+ этого браузера (sMetricOffsets) читаются только
   для дюймов — shapeLayoutAdoptLegacy переносит их в форму. */
var SHAPE_METRIC_STORAGE_KEY='glass_erp_shape_metric_detail',SHAPE_METRIC_OFFSETS_STORAGE_KEY='glass_erp_shape_metric_offsets_v1',sMetricDetail=false,sMetricOffsets={};
try{var metricStored=JSON.parse(localStorage.getItem(SHAPE_METRIC_OFFSETS_STORAGE_KEY)||'{}');if(metricStored&&typeof metricStored==='object')sMetricOffsets=metricStored;}catch(e){}
function setShapeMetricDetail(value){
  sMetricDetail=!!value;sMetricDimEdit=null;
  try{localStorage.setItem(SHAPE_METRIC_STORAGE_KEY,sMetricDetail?'1':'0');}catch(e){}
  render();
}
function toggleShapeMetricDetail(){setShapeMetricDetail(!sMetricDetail);}
function shapeMetricToggleButton(disabled){
  var off=!!disabled;
  return `<button type='button' class='shape-metric-toggle ${sMetricDetail&&!off?'on':''}' ${off?'disabled':''} ${onAct('click',toggleShapeMetricDetail)} title='Metric detail · mm and angles' aria-label='Metric detail · mm and angles' aria-pressed='${sMetricDetail&&!off?'true':'false'}'><svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'><path d='M4 19h16M6 19v-3m4 3v-2m4 2v-3m4 3v-2'/><path d='M5 13l5-7 5 7M10 6v7h7'/></svg></button>`;
}
function shapeMetricSelectedLite(){
  var selected=sEdgeLite;
  if(selected==null&&typeof salesBridge!=='undefined'&&salesBridge&&salesBridge.kind==='shape'&&salesBridge.liteIndex!=null)selected=salesBridge.liteIndex;
  return selected;
}
function shapeMetricOffsetScope(result,selected,mode){
  var d=(result&&result.definition)||sDraft||{},id=d.id||d.name||'draft';
  return 'shape:'+String(id)+(mode==='inch'?'|inches':'|lite:'+(selected==null?'outer':selected));
}
function shapeCurrentDrawingOffsetScope(result){return sMetricDetail?shapeMetricOffsetScope(result,shapeMetricSelectedLite()):shapeMetricOffsetScope(result,null,'inch');}
function shapeMetricSaveOffsets(){try{localStorage.setItem(SHAPE_METRIC_OFFSETS_STORAGE_KEY,JSON.stringify(sMetricOffsets));}catch(e){}}
function shapeSelectMetricLabel(key){
  var r=shapeDraftResult(),scope=shapeCurrentDrawingOffsetScope(r),same=sMetricDimEdit&&sMetricDimEdit.scope===scope&&sMetricDimEdit.key===key;
  sDimEdit=null;sLayoutEdit=null;sMetricDimEdit=same?null:{scope:scope,key:key};refreshShapeEditor();
}
/* Кнопки −/+ сдвигают размер шагом; сдвиг лежит в форме — в дюймах и в мм
   одинаково (у мм свои ключи mm:…). */
function shapeNudgeMetricLabel(key,delta){
  if(!sDraft)return;
  shapeLayoutAdoptLegacy();var rec=shapeLayoutEntry(key),step=Math.max(-4,Math.min(8,(+rec.off||0)+(delta<0?-1:1)));
  if(step)rec.off=step;else delete rec.off;shapeLayoutPrune(key);
  if(!sLayoutEdit)sMetricDimEdit={scope:shapeCurrentDrawingOffsetScope(shapeDraftResult()),key:key};refreshShapeEditor();
}
/* Список скрытых подписей — свой у каждого режима: в мм только ключи mm:…,
   в дюймах — без них. */
function shapeMetricHiddenControlsHTML(result){
  if(sView==='cutting')return '';
  return shapeLayoutHiddenHTML(function(k){return (k.indexOf('mm:')===0)===!!sMetricDetail;});
}
function shapeMetricProductionOptions(result,interactive){
  var layout=(result&&result.definition&&result.definition.drawingLayout)||(sDraft&&sDraft.drawingLayout)||{};
  if(!sMetricDetail){
    var inchScope=shapeMetricOffsetScope(result,null,'inch');
    return {annotation:{offsets:Object.assign({},sMetricOffsets[inchScope]||{}),interactive:!!interactive,selectedKey:interactive&&sMetricDimEdit&&sMetricDimEdit.scope===inchScope?sMetricDimEdit.key:null,
      layout:layout,layoutSelected:interactive&&sLayoutEdit?sLayoutEdit.key:null}};
  }
  var metric={thicknessMm:shapeThicknessMm((result&&result.definition)||sDraft||{})};
  var selected=shapeMetricSelectedLite(),scope=shapeMetricOffsetScope(result,selected);
  metric.layout=layout;metric.keyPrefix='mm:';
  metric.interactive=!!interactive;
  metric.layoutSelected=metric.interactive&&sLayoutEdit?sLayoutEdit.key:null;
  metric.selectedKey=metric.interactive&&sMetricDimEdit&&sMetricDimEdit.scope===scope?sMetricDimEdit.key:null;
  if(selected!=null){
    var lites=shapeEditorLites(),lite=lites.find(function(l){return l.index===selected;});
    metric.liteLabel=(lite&&lite.label)||('Lite '+(selected+1));
    if(lite&&isFinite(+lite.mm)&&+lite.mm>0)metric.thicknessMm=+lite.mm;
    /* На общей форме выбранный лайт может иметь inset, зеркало или свою форму.
       Контур подменяется явно; сама метрическая функция остаётся чистой. */
    if(sEdgeLite!=null){
      var pts=shapeLiteContourPoints(selected);
      if(pts&&pts.length>=3){
        metric.points=pts;
        var line=shapeBridgeLine();
        var own=line?salesLineLiteShape(line,selected):null,source=own?ShapeModule.compute(own):result;
        metric.edgeIds=source&&source.geometry?(source.geometry.edges||[]).map(function(e){return e.id;}):[];
        /* У контура лайта свои подписи: раскладка формы его не двигает. */
        metric.keyPrefix='mm:lite'+selected+':';
      }
    }
  }
  return {metric:metric};
}

/* ---------- Ручная раскладка подписей (владелец, 1 октября 2026) ----------
   Подпись чертежа выделяется кликом и тянется мышью; меню у подписи меняет
   размер, скрывает и возвращает на место. Чтобы мышью не поставить криво:
   число размера ведётся только вдоль или поперёк своей линии, любая подпись
   прилипает к исходной горизонтали и вертикали, шаг — 4 точки листа.
   Стрелки клавиатуры двигают выделенную подпись на 4, с Shift — на 16. */
let sLayoutEdit=null,sLayoutDrag=null;
var SHAPE_LAYOUT_GRID=4,SHAPE_LAYOUT_STICK=6,SHAPE_LAYOUT_MAX=1200;
function shapeLayoutMap(){if(!sDraft.drawingLayout||typeof sDraft.drawingLayout!=='object'||Array.isArray(sDraft.drawingLayout))sDraft.drawingLayout={};return sDraft.drawingLayout;}
function shapeLayoutEntry(key){var m=shapeLayoutMap();if(!m[key])shapeMbAdopt(key);return m[key]||(m[key]={});}
function shapeLayoutPrune(key){var m=shapeLayoutMap(),r=m[key];if(r&&!r.dx&&!r.dy&&(!r.scale||r.scale===1)&&r.hide!==true&&r.show!==true&&!r.off&&!r.turn)delete m[key];}
/* Сдвиги цепочек кнопками −/+ раньше жили только в этом браузере. При первой
   правке формы они переезжают в саму форму и дальше идут с заказом. */
function shapeLayoutAdoptLegacy(){
  if(!sDraft)return;var scope=shapeMetricOffsetScope(shapeDraftResult(),null,'inch'),old=sMetricOffsets[scope];if(!old)return;
  Object.keys(old).forEach(function(k){var n=Math.round(+old[k]||0);if(!n)return;var rec=shapeLayoutEntry(k);if(rec.off==null)rec.off=Math.max(-4,Math.min(8,n));});
  delete sMetricOffsets[scope];shapeMetricSaveOffsets();
}
function shapeLayoutClamp(v){v=Math.round(+v||0);return Math.max(-SHAPE_LAYOUT_MAX,Math.min(SHAPE_LAYOUT_MAX,v));}
function shapeLayoutSet(key,dx,dy){var rec=shapeLayoutEntry(key);dx=shapeLayoutClamp(dx);dy=shapeLayoutClamp(dy);if(dx)rec.dx=dx;else delete rec.dx;if(dy)rec.dy=dy;else delete rec.dy;shapeLayoutPrune(key);}
function shapeLayoutSelect(key){if(!sDraft)return;if(!sLayoutEdit||sLayoutEdit.key!==key)SHAPE_LAYOUT_MENU_AT={};sDimEdit=null;sMetricDimEdit=null;sLayoutEdit=key?{key:key}:null;
  sShapeLayoutFocus=!!(key&&SHAPE_LAYOUT_EDIT[key]&&SHAPE_LAYOUT_EDIT[key].apply);sShapeLayoutTyped=null;
  sShapeLayoutStart=sShapeLayoutFocus?{key:key,value:String(SHAPE_LAYOUT_EDIT[key].value==null?'':SHAPE_LAYOUT_EDIT[key].value)}:null;
  refreshShapeEditor();if(sShapeLayoutFocus)shapeAfterRenderFocus();}
/* Число в поле меню (владелец 11.12.2026: «открыл окно, ввёл цифру — оно сместилось; клик вне блока, Enter или Tab —
   закрыл»): число записывается при наборе — тем же путём, что карточка, — как только оно целое («8 1/» ждёт, «8 1/2» —
   сразу); в поле остаётся то, что набрано. Enter, Tab, клик мимо — закрыть с новым числом; Esc — вернуть число, с которым
   поле открыли, и закрыть. Пока набирают, предупреждения молчат: неверное число не пишется, поле красное; на Enter / Tab /
   клике мимо — запись как раньше, с предупреждением. */
var sShapeLayoutFocus=false,sShapeLayoutTyped=null,sShapeLayoutStart=null,sShapeLayoutMenuPress=false;
function shapeLayoutEditReady(key,text){
  var t=String(text||'').trim();if(!t)return false;
  if(/^cut:/.test(key)){var p=t.split(/\s*[x×X*]\s*/);return p.every(function(s){var r=fabParseDimStrict(s);return r.ok&&r.v>0;});}
  var r=fabParseDimStrict(t);return r.ok&&r.v>=0;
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
  var raw=String(el.value||''),s0=el.selectionStart,s1=el.selectionEnd,ok=shapeLayoutEditReady(key,raw);
  sShapeLayoutTyped={key:key,text:raw,s0:s0,s1:s1,bad:!ok};
  if(ok)ok=shapeLayoutApplyQuiet(ed,raw.trim());
  sShapeLayoutTyped.bad=!ok;sLayoutEdit={key:key};
  if(ok)refreshShapeEditor();
  shapeLayoutEditRestore();
}
/* После перерисовки — то же поле, тот же набранный текст и курсор на месте. */
function shapeLayoutEditRestore(){
  var t=sShapeLayoutTyped;if(!t)return;
  var n=document.querySelector('input[data-layout-edit="'+String(t.key).replace(/"/g,'\\"')+'"]');if(!n)return;
  if(n.value!==t.text)n.value=t.text;n.classList.toggle('bad',!!t.bad);
  if(document.activeElement!==n)n.focus();
  try{n.setSelectionRange(t.s0,t.s1);}catch(e){}
}
/* Закрыть с набранным числом. Набранное, но не записанное (неверное) — записать как раньше: предупреждение скажет, что не так. */
function shapeLayoutEditCommit(key,el){
  var ed=SHAPE_LAYOUT_EDIT[key],t=sShapeLayoutTyped;
  sShapeLayoutTyped=null;sShapeLayoutStart=null;sLayoutEdit=null;SHAPE_LAYOUT_MENU_AT={};
  if(ed&&ed.apply&&t&&t.key===key&&t.bad&&String(t.text).trim()){
    var snap=JSON.stringify(sDraft),fits=shapeDraftFits();ed.apply(String(t.text).trim());
    var r=shapeDraftResult();if(fits&&!shapeSheetOk(r)){var why=String(r.errors&&r.errors[0]||r.reason||'It does not fit this glass.');sDraft=JSON.parse(snap);refreshShapeEditor();alert('This number does not fit: '+why);return;}
  }
  refreshShapeEditor();
}
function shapeLayoutEditKey(key,ev,el){
  if(ev.key==='Escape'){ev.preventDefault();var st=sShapeLayoutStart,ed=SHAPE_LAYOUT_EDIT[key];
    if(st&&st.key===key&&sShapeLayoutTyped&&ed&&ed.apply&&shapeLayoutEditReady(key,st.value))shapeLayoutApplyQuiet(ed,st.value);
    sShapeLayoutTyped=null;sShapeLayoutStart=null;sLayoutEdit=null;SHAPE_LAYOUT_MENU_AT={};refreshShapeEditor();return;}
  if(ev.key!=='Enter'&&ev.key!=='Tab')return;ev.preventDefault();
  shapeLayoutEditCommit(key,el);
}
/* Клик мимо меню: поле теряет фокус — закрыть с новым числом. Нажатие на кнопку самого меню (− + A± …) поле не закрывает. */
/* Нажали в меню: отметка живёт до отпускания мыши, а не по таймеру — на занятом ПК перерисовка дольше 400 мс, и поле закрывалось
   от нажатия на кнопку самого меню. Потеря фокуса случается на нажатии — после отметки. */
function shapeLayoutMenuPress(){
  var a=document.activeElement;sShapeLayoutMenuPress=true;sShapeLayoutKeepFocus=!!(a&&a.getAttribute&&a.getAttribute('data-layout-edit'));
  document.addEventListener('pointerup',function(){setTimeout(function(){sShapeLayoutMenuPress=false;},0);},{once:true,capture:true});
}
/* После кнопки меню (− + A± ↻) курсор — снова в поле: Enter, Tab и набор числа работают дальше. */
var sShapeLayoutKeepFocus=false;
function shapeLayoutKeepFocus(){
  if(!sShapeLayoutKeepFocus)return;sShapeLayoutKeepFocus=false;
  if(sShapeLayoutTyped){shapeLayoutEditRestore();return;}
  var n=document.querySelector('input[data-layout-edit]');if(n){n.focus();try{var L=n.value.length;n.setSelectionRange(L,L);}catch(e){}}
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
/* − / + у размера Fabrication — линия размера на шаг дальше от стекла / ближе (как прежние кнопки). */
function shapeFabDimNudge(key,step){
  var ed=SHAPE_LAYOUT_EDIT[key],n=ed&&ed.nudge;if(!sDraft||!n)return;
  var lk=key+'|line',rec=shapeLayoutEntry(lk),d=n.dir*step*SHAPE_DIM_STEP;
  if(n.vertical)shapeLayoutSet(lk,(+rec.dx||0)+d,+rec.dy||0);else shapeLayoutSet(lk,+rec.dx||0,(+rec.dy||0)+d);
  sLayoutEdit={key:key};refreshShapeEditor();
}
function shapeLayoutScale(key,step){
  if(!sDraft)return;shapeLayoutAdoptLegacy();var rec=shapeLayoutEntry(key),sc=Math.round(((+rec.scale||1)+(step<0?-.1:.1))*10)/10;
  sc=Math.max(.6,Math.min(2,sc));if(sc===1)delete rec.scale;else rec.scale=sc;shapeLayoutPrune(key);sLayoutEdit={key:key};refreshShapeEditor();
}
/* ↻ — подпись поворачивает чертёжник: 90° за нажатие, четвёртое возвращает (владелец, 07.12.2026: «для всех цифр»). */
function shapeLayoutTurn(key){if(!sDraft)return;var rec=shapeLayoutEntry(key),t=((+rec.turn||0)+90)%360;if(t)rec.turn=t;else delete rec.turn;shapeLayoutPrune(key);sLayoutEdit={key:key};refreshShapeEditor();}
/* Угол дюймового чертежа не скрывается, а включается (shapeAngleByChoice). */
function shapeLayoutHide(key){if(!sDraft)return;shapeLayoutAdoptLegacy();if(shapeAngleByChoice(key)){delete shapeLayoutMap()[key];sLayoutEdit=null;}else{shapeLayoutEntry(key).hide=true;sLayoutEdit={key:key};}refreshShapeEditor();}
/* Вершины другие — включённые углы уходят: номер вершины достаётся новой. */
function shapeAnglesForget(id){var m=sDraft.drawingLayout||{};Object.keys(m).forEach(function(k){if(shapeAngleByChoice(k)&&(id==null||k==='angle:'+id))delete m[k];});}
/* Записи «скрыто» нет — число спрятал размер Size из 2D sketch (повтор, shapeLiteSheetSvg): «показать» запоминается,
   иначе лист спрячет его снова. */
function shapeLayoutShow(key){if(!sDraft)return;var rec=shapeLayoutEntry(key);if(shapeAngleByChoice(key)||rec.hide!==true)rec.show=true;delete rec.hide;shapeLayoutPrune(key);sLayoutEdit={key:key};refreshShapeEditor();}
function shapeLayoutReset(key){if(!sDraft)return;var rec=shapeLayoutEntry(key);delete rec.dx;delete rec.dy;delete rec.scale;delete rec.hide;delete rec.turn;shapeLayoutPrune(key);sLayoutEdit={key:key};refreshShapeEditor();}
/* Стрелки клавиатуры ведут подпись по той же оси, что и мышь: линия размера
   — только поперёк себя. */
function shapeLayoutAxisOf(key){
  var el=typeof document!=='undefined'&&document.querySelector('#shapeLivePreview [data-layout-key="'+key+'"]');
  return el?{axis:el.getAttribute('data-layout-axis')||'free',nx:+el.getAttribute('data-layout-nx')||0,ny:+el.getAttribute('data-layout-ny')||0}:{axis:'free'};
}
function shapeLayoutAxisMove(a,dx,dy){
  if(a.axis==='x')return [dx,0];if(a.axis==='y')return [0,dy];
  if(a.axis==='n'){var t=dx*a.nx+dy*a.ny;return [t*a.nx,t*a.ny];}
  return [dx,dy];
}
function shapeLayoutNudge(key,dx,dy){if(!sDraft)return;shapeLayoutAdoptLegacy();var rec=shapeLayoutEntry(key),m=shapeLayoutAxisMove(shapeLayoutAxisOf(key),dx,dy);shapeLayoutSet(key,(+rec.dx||0)+m[0],(+rec.dy||0)+m[1]);sLayoutEdit={key:key};refreshShapeEditor();}
/* Понятное имя скрытой подписи — её собственный текст с последнего чертежа. */
function shapeLayoutKeyText(key){
  var t=typeof SHAPE_LAYOUT_TEXT!=='undefined'&&SHAPE_LAYOUT_TEXT[key];if(t)return t;
  var p=String(key).split(':');return p.slice(1).join(' ')||key;
}
function shapeLayoutHiddenHTML(only){
  var m=sDraft&&sDraft.drawingLayout;if(!m)return '';
  var keys=Object.keys(m).filter(function(k){return m[k]&&m[k].hide===true&&!shapeAngleByChoice(k)&&(!only||only(k));});if(!keys.length)return '';
  return `<div class='shape-hidden-angles shape-hidden-layout'><span>Hidden</span>${keys.map(function(k){return `<button type='button' ${onAct('click',shapeLayoutShow,String(k??''))}>Show ${esc(shapeLayoutKeyText(k))}</button>`;}).join('')}</div>`;
}
/* Магниты: линия размера ходит только поперёк себя (оси x/y), число размера —
   по одной оси (какую мышь тянет сильнее), любая подпись прилипает к исходным
   линиям, всё ложится на сетку. Shift — строго по одной оси и для свободной
   подписи. */
function shapeLayoutSnap(d,dx,dy,shift){
  /* Косая линия размера — по нормали: магнит и сетка по самому сдвигу. */
  if(d.axis==='n'){var t=dx*d.nx+dy*d.ny;if(Math.abs(t)<SHAPE_LAYOUT_STICK)t=0;t=Math.round(t/SHAPE_LAYOUT_GRID)*SHAPE_LAYOUT_GRID;return [shapeLayoutClamp(t*d.nx),shapeLayoutClamp(t*d.ny)];}
  if(d.axis==='y')dx=d.dx0;else if(d.axis==='x')dy=d.dy0;
  else if(d.axis==='dim'||shift){
    /* Ось выбирается один раз за тягу: раньше на каждом шаге — какая сильнее, и при косом движении число скакало с оси на ось
       рывками 16–36 точек (владелец 11.12.2026: «проскок, гэп откидывает»). */
    var mx=Math.abs(dx-d.dx0),my=Math.abs(dy-d.dy0);if(!d.lock&&Math.max(mx,my)>=8)d.lock=mx>=my?'x':'y';
    if((d.lock||(mx>=my?'x':'y'))==='x')dy=d.dy0;else dx=d.dx0;}
  if(Math.abs(dx)<SHAPE_LAYOUT_STICK)dx=0;if(Math.abs(dy)<SHAPE_LAYOUT_STICK)dy=0;
  return [shapeLayoutClamp(Math.round(dx/SHAPE_LAYOUT_GRID)*SHAPE_LAYOUT_GRID),shapeLayoutClamp(Math.round(dy/SHAPE_LAYOUT_GRID)*SHAPE_LAYOUT_GRID)];
}
/* Полоса ловли линии шире самой линии и ложится на чужие числа: нажали на число — берётся число (аудит 13.12.2026: клик по
   «20 1/8» открывал меню линии соседнего окна). */
function shapeLayoutNumberAt(ev,el){
  if(!/\|line$/.test(el.getAttribute('data-layout-key')||'')||!document.elementsFromPoint)return el;
  var hit=document.elementsFromPoint(ev.clientX,ev.clientY).map(function(n){return n.closest&&n.tagName.toLowerCase()==='text'?n.closest('[data-layout-key]'):null;}).find(function(n){return n&&!/\|line$/.test(n.getAttribute('data-layout-key'))&&n.ownerSVGElement===el.ownerSVGElement;});
  return hit||el;
}
function shapeLayoutPointerDown(ev,el){
  if(!sDraft||ev.button>0)return;
  /* Меню числа лежит внутри его линии размера: нажатие на A− / A+ / Hide /
     Reset линию не берёт, иначе клик уходил линии и выделял её — в мм число
     габарита не увеличивалось. */
  if(ev.target&&ev.target.closest&&ev.target.closest('.shape-dim-menu'))return;
  ev.stopPropagation();el=shapeLayoutNumberAt(ev,el);
  var svg=el.ownerSVGElement,m=svg&&svg.getScreenCTM&&svg.getScreenCTM();if(!m)return;
  /* Подпись в повёрнутой цепочке (косая кромка): мышь считается в осях цепочки. */
  var pm=el.parentNode&&el.parentNode.getScreenCTM&&el.parentNode.getScreenCTM(),turned=!!pm&&Math.abs(pm.b*m.a-pm.a*m.b)>1e-6*Math.abs(m.a*m.a||1);if(turned)m=pm;
  var inv=m.inverse(),at=function(e){var p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;return p.matrixTransform(inv);},start=at(ev),num=function(k){var v=+el.getAttribute('data-layout-'+k);return isFinite(v)?v:0;};
  sLayoutDrag={turned:turned,key:el.getAttribute('data-layout-key'),el:el,at:at,start:start,dx0:num('dx'),dy0:num('dy'),dx:num('dx'),dy:num('dy'),s:num('s')||1,turn:num('turn'),ax:num('ax'),ay:num('ay'),axis:el.getAttribute('data-layout-axis')||'free',nx:num('nx'),ny:num('ny'),moved:false};
  try{el.setPointerCapture(ev.pointerId);}catch(e){}
  el.addEventListener('pointermove',shapeLayoutPointerMove);el.addEventListener('pointerup',shapeLayoutPointerUp);el.addEventListener('pointercancel',shapeLayoutPointerUp);
  ev.preventDefault();
}
function shapeLayoutPointerMove(ev){
  var d=sLayoutDrag;if(!d)return;var p=d.at(ev),rx=p.x-d.start.x,ry=p.y-d.start.y;
  if(!d.moved&&Math.hypot(rx,ry)<3)return;d.moved=true;
  var q=shapeLayoutSnap(d,d.dx0+rx,d.dy0+ry,ev.shiftKey);d.dx=q[0];d.dy=q[1];
  /* Лист держит подпись и линию у края сразу, а не после отпускания: иначе отпустил — и линия отскакивала. */
  var vb=d.el.ownerSVGElement&&d.el.ownerSVGElement.viewBox&&d.el.ownerSVGElement.viewBox.baseVal;
  if(vb&&vb.width>60&&vb.height>60&&!d.turned){var mg=d.axis==='x'||d.axis==='y'?30:28;d.dx=Math.max(vb.x+mg-d.ax,Math.min(vb.x+vb.width-mg-d.ax,d.dx));d.dy=Math.max(vb.y+mg-d.ay,Math.min(vb.y+vb.height-mg-d.ay,d.dy));}
  d.el.setAttribute('transform',shapeLayoutTransform(d.dx,d.dy,d.s,d.ax,d.ay,d.turn));d.el.classList.add('dragging');
}
function shapeLayoutPointerUp(ev){
  var d=sLayoutDrag;sLayoutDrag=null;if(!d)return;
  d.el.removeEventListener('pointermove',shapeLayoutPointerMove);d.el.removeEventListener('pointerup',shapeLayoutPointerUp);d.el.removeEventListener('pointercancel',shapeLayoutPointerUp);
  try{d.el.releasePointerCapture(ev.pointerId);}catch(e){}
  if(!d.moved||ev.type==='pointercancel'){if(ev.type!=='pointercancel')shapeLayoutSelect(d.key);else refreshShapeEditor();return;}
  shapeLayoutAdoptLegacy();shapeLayoutSet(d.key,d.dx,d.dy);sDimEdit=null;sMetricDimEdit=null;sLayoutEdit={key:d.key};SHAPE_LAYOUT_MENU_AT={};refreshShapeEditor();
}
/* Штамп двигается мышкой прямо на чертеже (владелец, 25.11.2026). Пока
   тянем — двигается только картинка; при отпускании новое место пишется в
   штамп с шагом 1/16″. Вне стекла штамп не кладётся — остаётся где был. */
var sStampDrag=null;
function shapeStampPointerDown(ev,svg){
  if(!sDraft||ev.button>0||sManufacturingPlace)return;
  var el=ev.target&&ev.target.closest&&ev.target.closest('.shape-temper-stamp[data-stamp-id]');if(!el)return;
  var id=el.getAttribute('data-stamp-id'),f=(sDraft.features||[]).find(function(x){return x&&x.id===id&&x.type==='stamp';});if(!f)return;
  var m=svg.getScreenCTM&&svg.getScreenCTM();if(!m)return;
  var inv=m.inverse(),at=function(e){var p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;return p.matrixTransform(inv);};
  sStampDrag={f:f,el:el,at:at,start:at(ev),dx:0,dy:0,moved:false};
  try{el.setPointerCapture(ev.pointerId);}catch(e){}
  el.addEventListener('pointermove',shapeStampPointerMove);el.addEventListener('pointerup',shapeStampPointerUp);el.addEventListener('pointercancel',shapeStampPointerUp);
  ev.stopPropagation();ev.preventDefault();
}
function shapeStampPointerMove(ev){
  var d=sStampDrag;if(!d)return;var p=d.at(ev);d.dx=p.x-d.start.x;d.dy=p.y-d.start.y;
  if(!d.moved&&Math.hypot(d.dx,d.dy)<3)return;d.moved=true;
  d.el.setAttribute('transform','translate('+d.dx.toFixed(1)+' '+d.dy.toFixed(1)+')');d.el.classList.add('dragging');
}
function shapeStampPointerUp(ev){
  var d=sStampDrag;sStampDrag=null;if(!d)return;
  d.el.removeEventListener('pointermove',shapeStampPointerMove);d.el.removeEventListener('pointerup',shapeStampPointerUp);d.el.removeEventListener('pointercancel',shapeStampPointerUp);
  try{d.el.releasePointerCapture(ev.pointerId);}catch(e){}
  if(!d.moved||ev.type==='pointercancel'){d.el.removeAttribute('transform');d.el.classList.remove('dragging');if(!d.moved)toggleShapeFeatureCard(d.f.id);return;}
  var T=shapeIsDxfSource(sDraft)&&typeof shapeProdDxfTransform==='function'?shapeProdDxfTransform():shapeDrawnPreviewTransform(shapeDraftResult());
  var from=T&&shapeAt(T,[inch(d.f.x),inch(d.f.y)]),to=T&&shapeInv(T,[from[0]+d.dx,from[1]+d.dy]),x=T?shapeSnapManufacturing16(to[0]):NaN,y=T?shapeSnapManufacturing16(to[1]):NaN;
  if(T&&T.sc>0&&isFinite(x)&&isFinite(y)&&fabPointInPoly([x,y],T.P)){
    var g0=shapeManufacturingGeometry(),p0=g0&&shapeStampPosition(d.f,g0);if(p0){shapePinRef(d.f.id,'h',p0.hRef);shapePinRef(d.f.id,'v',p0.vRef);}
    d.f.x=shapeFrac16(x);d.f.y=shapeFrac16(y);}
  render();
}
if(typeof document!=='undefined'&&document.addEventListener)document.addEventListener('keydown',function(ev){
  if(!sLayoutEdit||!sDraft)return;var t=ev.target;
  if(t&&(/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)||t.isContentEditable))return;
  if(ev.key==='Escape'){sLayoutEdit=null;refreshShapeEditor();return;}
  var step=ev.shiftKey?16:SHAPE_LAYOUT_GRID,move={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[ev.key];
  if(!move)return;ev.preventDefault();shapeLayoutNudge(sLayoutEdit.key,move[0],move[1]);
});

/* Формы, принадлежащие строкам заказа, в библиотеке не показываются: каждая
   вставленная строка заводит свой прямоугольник, и двести строк заказа сделали
   бы этот список нечитаемым. Открываются они из своей строки. */
function viewShapeSkill(){
  var rows=DB.shapeDef.map(function(s,i){return {s:s,i:i};}).filter(function(x){return !salesShapeIsLineOwned(x.s);}).map(function(x){
    var s=x.s,i=x.i;
    var r=ShapeModule.compute(s),p=shapePresetInfo(s.type),external=shapeIsDxfSource(s),featureCount=(s.features||[]).filter(function(f){return f.type!=='radius';}).length;
    var state=external?(r.sourceValid?'<span class="pill info">'+(shapeIsSketch(s)?'2D sketch':'DXF · external file')+'</span>':'<span class="pill bad">'+esc(String(r&&r.reason||''))+'</span>'):(r.valid?'<span class="pill ok">ready to export</span>':'<span class="pill bad">'+esc(String(r&&r.reason||''))+'</span>');
    return `<tr><td><div class='shape-name-line'><b>${raw(s.name)}</b>${external?'<span class="pill info shape-source-pill">'+shapeSourceName(s)+'</span>':''}</div><small class='shape-row-meta'>${esc(p.code+' · '+p.label)} · Rev ${s.revision||0}</small></td><td class='mono'>${external?(r.sourceValid?dimIn16(r.width)+' × '+dimIn16(r.height):'<span class="bad pill">invalid</span>'):(r.valid?dimIn16(r.width)+' × '+dimIn16(r.height):'<span class="bad pill">invalid</span>')}</td><td class='mono'>${external?'—':(r.valid?r.edges.length:'—')}</td><td class='mono'>${external?'—':featureCount}</td><td>${state}</td><td class='shape-actions'><button class='sm' ${onAct('click',openShapeEdit,i)}>Edit</button><button class='sm dl' ${onAct('click',delShape,i)}>×</button></td></tr>`;
  }).join('');
  var presetOptions=shapePresetChoices().map(function(p){return `<option value='${esc(p.id)}'>${esc(p.code+' · '+p.label)}</option>`;}).join('');
  return `${sEdit!==null?'':`<div class='real-module-note'><b>Shape schema v2</b><span>Finished Geometry, Production Drawing and Cutting Geometry come from one revision. For a Fusion 360 DXF, ERP stores metadata, a lightweight 2D preview contour and bounding dimensions; the original DXF contents are not stored in localStorage.</span></div>`}
    ${sEdit!==null?shapeForm():''}
    ${slFromTable('shapeList',`<table><thead><tr><th>Name / type</th><th>Size</th><th>Edges</th><th>Features</th><th>Status</th><th></th></tr></thead><tbody>${rows||'<tr><td colspan="6" class="empty">empty</td></tr>'}</tbody></table>`)}
    ${sEdit===null?`<div class='shape-new-row'><select id='s_new_type'>${presetOptions}</select><button class='pri' ${onAct('click',openShapeNewPicked)}>New Production Shape</button></div>`:''}`;
}

function openShapeNewPicked(){openShapeNew(document.getElementById('s_new_type').value);}
/* Shape всегда открывается с чистого (владелец 17.11.2026: «меню входа в шейп
   помнит прошлое окно, а зачем? лучше всегда новое»): вкладка Designer, все
   панели закрыты, место метки, правка размера, Muntin, Lite split, печать и
   Metric detail — заново. Зовут все входы: библиотека, Sales, NCR/Recut. */
function shapeFreshUi(){
 shapeResetMarkAnchors();sShapeCenterMigrate=true;sShapeOpenSeq++;sWorkspaceTab='designer';sEdgeLite=null;sEdgeworkOpen=false;sFeaturesOpen=false;sFeatureExpandedId=null;sSourceOpen=false;
 sManufacturingOpen=false;sManufacturingPlace=null;sManufacturingSelected=null;sManufacturingCustomId=null;sDimEdit=null;sMetricDimEdit=null;if(typeof sHwLib!=='undefined'){sHwLib=null;sHwModal=null;sHwFocus=null;sHwDxf=null;}
 sLayoutEdit=null;sLayoutDrag=null;shapeDimUi=true;sPrintMenu=false;sLiteSplitOpen=false;sMuntinOpen=false;sMetricDetail=false;
 if(typeof shapeProdExceptionsOpen!=='undefined'){shapeProdExceptionsOpen=false;shapeProdSelectedEdgeId=null;}
}
function openShapeNew(type){shapeFreshUi();sEdit='new';sView='production';sDraft=newShapeDef(type||'smart');sDraft.name=shapePresetInfo(sDraft.type).label;if(typeof setSidebarCollapsed==='function')setSidebarCollapsed(true,false);render();}
function openShapeEdit(i){shapeFreshUi();sEdit=i;sView='production';sDraft=normalizeShapeDef(JSON.parse(JSON.stringify(DB.shapeDef[i])));if(typeof setSidebarCollapsed==='function')setSidebarCollapsed(true,false);render();}
function shapeFileSizeText(bytes){
  var n=Math.max(0,+bytes||0);if(n<1024)return Math.round(n)+' B';if(n<1024*1024)return (n/1024).toFixed(n<10240?1:0)+' KB';return (n/(1024*1024)).toFixed(1)+' MB';
}
function shapeAttachDxf(input){
  var file=input&&input.files&&input.files[0];if(!file)return;
  if(!/\.dxf$/i.test(String(file.name||''))){alert('Choose a DXF file.');input.value='';return;}
  if(!(file.size>0)){alert('DXF file is empty.');input.value='';return;}
  var reader=new FileReader();
  reader.onerror=function(){input.value='';alert('DXF file could not be read.');};
  reader.onload=function(){
    var parsed=shapeParseFusionDxf(String(reader.result||''));
    if(!parsed.ok){input.value='';alert(parsed.error||'DXF file could not be parsed.');return;}
    var note=sDraft&&sDraft.source?String(sDraft.source.note||''):'';
    sDraft.source={kind:'dxf',fileName:String(file.name),fileSize:Math.floor(file.size),uploadedAt:new Date().toISOString(),note:note,preview:parsed.preview};
    sDraft.w=frac64(parsed.preview.width16/16);sDraft.h=frac64(parsed.preview.height16/16);sView='production';sSourceOpen=false;render();
  };
  reader.readAsText(file);
}
function removeShapeDxf(){sDraft.source=shapeNormalizeSource(null);sView='setup';sSourceOpen=true;render();}
function setShapeSourceNote(v){if(!sDraft.source)sDraft.source=shapeNormalizeSource(null);sDraft.source.note=String(v==null?'':v);}
function toggleShapeSource(){sSourceOpen=!sSourceOpen;render();}
function shapeSourceEditor(){
  sDraft.source=shapeNormalizeSource(sDraft.source);var source=sDraft.source,external=source.kind==='dxf',valid=external&&shapeValidateSource(sDraft).errors.length===0;
  var state=external?(valid?'DXF · '+shapeFileSizeText(source.fileSize):'DXF · error'):'configurator geometry';
  var body=external?`<div class='shape-source-box dxf'><div class='shape-source-head'><div><b>DXF from Fusion 360</b><small>The original DXF is not stored in ERP. For reopening, ERP stores the file name, an exact derived 2D contour and bounding dimensions rounded to 1/16 inch.</small></div><span class='pill ${valid?'info':'bad'}'>${valid?'external cutting file':'file error'}</span></div><div class='shape-file-meta'><b class='shape-dxf-name'>${raw(source.fileName)}</b><span data-raw>${esc(shapeFileSizeText(source.fileSize))}</span><span data-raw>${esc(source.uploadedAt||'—')}</span></div><label>DXF note<input data-raw value='${esc(source.note)}' ${onAct('input',setShapeSourceNote,EL_VALUE)}></label><div class='row'><label class='shape-file-pick'><input id='shape_dxf_file' type='file' accept='.dxf,application/dxf' ${onAct('change',shapeAttachDxf,EL)}><span>Replace DXF</span></label><button type='button' ${onAct('click',removeShapeDxf)}>Remove file</button></div></div>`:
    `<div class='shape-source-box'><div><b>Cutting source</b><small>By default, Production Shape uses configurator geometry. A DXF from Fusion 360 can be attached as an external cutting file.</small></div><label class='shape-file-pick'><input id='shape_dxf_file' type='file' accept='.dxf,application/dxf' ${onAct('change',shapeAttachDxf,EL)}><span>Load DXF from Fusion 360</span></label></div>`;
  return `<div class='shape-subsection shape-accordion shape-source-accordion'><button type='button' class='shape-accordion-head' ${onAct('click',toggleShapeSource)}><span><b>Cutting source</b><small>Configurator geometry or an external DXF from Fusion 360</small></span><span class='shape-accordion-state'>${external?`<span class='shape-dxf-name'>${raw(source.fileName)}</span>`:esc(state)}<i>${sSourceOpen?'−':'+'}</i></span></button>${sSourceOpen?`<div class='shape-accordion-body'>${body}</div>`:''}</div>`;
}
function shapeDraftLine(){return shapeDefToLine(sDraft);}
function shapeDraftGeometry(){try{return shapeGeometry(shapeDraftLine());}catch(e){return {ok:false,error:e.message,points:[],edges:[],vertices:[]};}}
function shapeDraftResult(){try{return ShapeModule.compute(sDraft);}catch(e){return {valid:false,reason:e.message,errors:[e.message]};}}
function shapeParaDraftValues(){return shapeParallelogramValues(sDraft.w,sDraft.h,sDraft.params||{});}
function shapeParaRemember(q){
  if(!q||!q.ok)return q;if(!sDraft.params)sDraft.params={};
  sDraft.params.outOfSquare=shapeParaDimText(q.outOfSquare);
  sDraft.params.diagonal=shapeParaDimText(q.diagonal);
  sDraft.params.angle=shapeParaAngleText(q.angle);
  if(q.mode==='diagonal-angle'){
    if(q.sideways)sDraft.h=shapeParaDimText(q.height);else sDraft.w=shapeParaDimText(q.width);
  }
  return q;
}
function shapeParaApplyResolved(){return shapeParaRemember(shapeParaDraftValues());}
function setShapeParaMeasure(v){
  shapeParaRemember(shapeParaDraftValues());sDraft.params.measureMode=shapeParaMeasure(v);shapeParaApplyResolved();render();
}
function setShapeParaDirection(v){
  shapeParaRemember(shapeParaDraftValues());sDraft.params.slopeDirection=shapeParaDirection(v);shapeParaApplyResolved();render();
}
function shapeTriDraftValues(){return shapeTriangleValues(sDraft.w,sDraft.h,sDraft.params||{});}
/* Второй набор измерений пересчитывается на каждом вводе. Поэтому переключение
   Measure не двигает уже построенный треугольник: режим берёт готовые числа,
   а не строит фигуру заново из того, что осталось в полях. */
function shapeTriRemember(q){
  if(!q||!q.ok)return q;if(!sDraft.params)sDraft.params={};
  if(q.mode==='diagonal'){sDraft.h=shapeParaDimText(q.height);sDraft.params.topOffset=shapeParaDimText(q.topOffset);}
  else{sDraft.params.leftEdge=shapeParaDimText(q.leftEdge);sDraft.params.rightEdge=shapeParaDimText(q.rightEdge);}
  return q;
}
function shapeTriApplyResolved(){return shapeTriRemember(shapeTriDraftValues());}
function setShapeTriMeasure(v){
  shapeTriRemember(shapeTriDraftValues());sDraft.params.measureMode=shapeTriMeasure(v);shapeTriApplyResolved();render();
}
function setShapeField(k,v){sDraft[k]=v;if(sDraft.type==='circle'&&(k==='w'||k==='h')){sDraft.w=v;sDraft.h=v;}if(sDraft.type==='parallelogram')shapeParaApplyResolved();if(sDraft.type==='triangle')shapeTriApplyResolved();refreshShapeEditor();}
function setShapeParam(k,v){sDraft.params[k]=v;if(sDraft.type==='parallelogram')shapeParaApplyResolved();if(sDraft.type==='triangle')shapeTriApplyResolved();if(sDraft.type==='polygon')shapePolyApplyResolved();if(sDraft.type==='raked'&&k==='rakeSide')render();else refreshShapeEditor();}
function setShapeC(v){var S=shapeDraftLine();S.shape.smart.C.len=v;sDraft.smart=S.shape.smart;refreshShapeEditor();}
function setShapeElbows(v){sDraft.smart.elbowsOn=!!v;render();}
function setShapeSimple(edge,k,v){sDraft.smart[edge][k]=v||null;refreshShapeEditor();}
function setShapeElbow(edge,k,v){sDraft.smart[edge].elbow[k]=v||null;refreshShapeEditor();}
/* Чистка идёт ДО render(): панель ошибок рисуется раньше блока Smart-полей, и
   уборка только в нём оставляла бы красный «missing edge» висеть ещё один кадр. */
function setShapeCorner(c,v){var S=shapeDraftLine();S.shape.smart.corners[c]=v;ssSyncExtra(S);sDraft.smart=S.shape.smart;shapePruneExtraEdgeOps(sDraft.smart);shapeForgetDeadRadii();render();}
function setShapeCornerOffset(c,k,v){sDraft.smart.cornerOffsets[c][k]=v||(k.indexOf('Dir')>=0?null:'');refreshShapeEditor();}
function setShapeExtra(id,v){if(!sDraft.smart.extraEdges[id])sDraft.smart.extraEdges[id]={len:'',out:'0',dir:null};sDraft.smart.extraEdges[id].len=v;refreshShapeEditor();}
/* Скос ребра нотча: out — величина ухода, dir — направление. */
function setShapeExtraOut(id,k,v){
  if(!sDraft.smart.extraEdges[id])sDraft.smart.extraEdges[id]={len:'',out:'0',dir:null};
  sDraft.smart.extraEdges[id][k]=(k==='dir')?(v||null):v;
  refreshShapeEditor();
}
/* Правка геометрии всегда идёт через одну дверь: перед ней снимаются привязки
   меток, после — восстанавливаются. Список закрытый и явный, чтобы случайная
   функция не начала двигать метки за спиной у оператора. Обёртка не зовёт
   render(): расстояния в карточках как раз не меняются, а полный ререндер сбил
   бы фокус в поле, где сейчас печатают размер. */
['setShapeField','setShapeParam','setShapeC','setShapeElbows','setShapeSimple','setShapeElbow',
 'setShapeCorner','setShapeCornerOffset','setShapeExtra','setShapeExtraOut'].forEach(function(name){
  var original=typeof window!=='undefined'?window[name]:null;
  if(typeof original!=='function')return;
  window[name]=function(){var args=arguments;return shapeGeometryEdit(function(){return original.apply(null,args);});};
  /* Обёртка носит имя своей функции: по нему её находит действие экрана (core/actions, onAct). */
  Object.defineProperty(window[name],'name',{value:name});
});
function setShapeView(v){if(shapeIsDxfSource(sDraft)){if(v!=='production'&&v!=='cutting')return;sView=v;refreshShapeEditor();return;}sView=v;refreshShapeEditor();}
function setShapeWorkspaceTab(v){sWorkspaceTab=v==='cutout'?'cutout':'designer';sDimEdit=null;render();}
/* Раскладка живёт в форме и от строки заказа не зависит. Проверку «бар на
   одиночном стекле» делает salesLineMuntinMisapplied: makeup знает строка,
   а не форма — одну форму берут и в пакет, и в одиночное стекло. */

/* Fabrication — ОДНА секция. Раньше их было две («Manufacturing items» и
   «Geometry modifiers»), и одно и то же посадочное место можно было завести
   двумя разными способами. Флаг остался один: sFeaturesOpen сохранён только
   для старых вызовов и на разметку больше не влияет.

   До 10 сентября 2026 секция называлась Cutout и переросла своё имя: вырез —
   одна позиция из восьми, рядом с ней отверстия, фурнитура, штамп, пескоструй
   и радиусные углы. Имя Fabrication не выдумано: станция `FAB` в справочнике
   цеха уже называется по-английски Fabrication, и в её подписи перечислен
   ровно этот набор — «работа по телу стекла». Взято оно, а не Services:
   «Services» в приложении означает ДЕНЬГИ (окно Services / Processing, колонка
   Services, итог по заказу), и одно слово с двумя смыслами на одном экране
   уже однажды стоило нам разбора.

   Ключи и коды не тронуты: `toggleShapeSection('cutout')`, начисление
   `FEATURE:cutout` и кнопка «+ Cutout» остаются прежними — вырез как позиция
   никуда не делся, переименована только секция. */
function toggleShapeSection(section){if(section==='edgework')sEdgeworkOpen=!sEdgeworkOpen;if(section==='features'||section==='manufacturing'||section==='cutout')sManufacturingOpen=!sManufacturingOpen;render();}
/* Действия карточек и меток Fabrication (core/actions), общие с
   views/shape-production-ui: выбрать метку на чертеже, раскрыть или
   свернуть карточку (id или null), имя фигуры. */
function shapeMiSelect(id){sManufacturingSelected=id;sDimEdit=null;render();}
function shapeMiCardSet(id){sManufacturingSelected=id;render();}
function shapeDraftName(v){sDraft.name=v;}
function toggleShapeFeatureCard(id){sManufacturingSelected=null;sFeatureExpandedId=sFeatureExpandedId===id?null:id;render();}

function setShapeType(type){
  type=shapeType(type);if(type===sDraft.type)return;
  var linked=Object.keys(sDraft.edgeOps||{}).length||(sDraft.features||[]).some(function(f){return f.type==='radius'||f.type==='hardware';});
  if(linked&&!confirm('Changing the shape type will remove topology-bound radii, hardware prep and edgework. Continue?')){render();return;}
  sDraft.type=type;sDraft.params=shapeDefaultParams(type);sDraft.edgeOps={};sDraft.features=(sDraft.features||[]).filter(function(f){return f.type!=='radius'&&f.type!=='hardware';});
  shapeAnglesForget();shapeMiForgetEdges();
  if(type==='polygon'||type==='custom')sDraft.polygon=shapeNormalizePolygon(null);
  if(type==='circle')sDraft.h=sDraft.w;
  render();
}

/* ---------- Manufacturing items / derived Services ----------
   One click in the editor creates one production mark. The mark belongs to the
   Shape revision and is visible on the Production Drawing, but it never changes
   the DXF/cutting contour. Commercial Services are calculated from the marks. */
function shapeManufacturingItems(){if(!sDraft.manufacturingItems)sDraft.manufacturingItems=[];return sDraft.manufacturingItems;}
/* Имя и короткий код вида приходят из справочника фурнитуры: там владелец
   заводит пивоты и всё остальное сам. Hole в справочнике нет намеренно —
   отверстие не фурнитура, у него своя единица и свой прайс по диаметру. */
function shapeManufacturingItemTitle(type){
  if(type==='hole')return 'Hole';
  return hardwareKindIsKnown(type)?hardwareKindName(type):shapeMiOperationName(type);
}
function shapeHoleName(item){var count=shapeHoleCount(item);return count===3?'Hole Triple':count===2?'Hole Double':'Hole Single';}
function shapeManufacturingShort(type,item){var count=shapeHoleCount(item);return type==='hole'?(count===3?'HOL3':count===2?'HOL2':'HOLE'):hardwareKindShort(type);}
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
function shapeSnapManufacturing16(v){var n=+v;return isFinite(n)?Math.round(n*16)/16:NaN;}
function shapeFrac16(v){
  var n=shapeSnapManufacturing16(v);if(!isFinite(n))return '';var sign=n<0?'-':'';n=Math.abs(n);var whole=Math.floor(n+1e-9),num=Math.round((n-whole)*16);if(num===16){whole++;num=0;}if(!num)return sign+String(whole);var a=num,b=16;while(b){var t=a%b;a=b;b=t;}num/=a;var den=16/a;return sign+(whole?whole+' ':'')+num+'/'+den;
}
function shapeDim16(v){return shapeFrac16(v)+'″';}
/* Короткое число для листа: единицы указаны в примечании чертежа. */
function shapeDrawingDim16(v){return dimPrint(+v,shapeFrac16(v));}
function shapeManufacturingGeometry(){
  if(shapeIsDxfSource(sDraft)){var source=shapeNormalizeSource(sDraft.source),P=source.preview.points||[];if(P.length<3)return null;return {P:P,b:fabEdgeBounds(P)};}
  var r=shapeDraftResult();if(!r||!r.valid||!(r.points||[]).length)return null;
  /* V — углы стекла без радиусов: от них меряется фурнитура (shapeManufacturingEdgeDefs). */
  var V=(r.vertices||[]).map(function(v){return [+v.x,+v.y];}).filter(function(q){return isFinite(q[0])&&isFinite(q[1]);}),ids=V.length===(r.vertices||[]).length?shapeVertexEdgeKeys(r.vertices):null;
  /* ids — номера кромок V, names — их буквы, как в Edge processing (shapeMiAllEdges). */
  return {P:r.points,b:fabEdgeBounds(r.points),V:V.length>=3?V:null,ids:V.length>=3?ids:null,names:shapeEdgeNames(r.geometry)};
}
/* Датумы размера для точки: где проходит кромка слева, справа, снизу и сверху
   НА УРОВНЕ самой точки. У прямой стороны это совпадает с габаритом и цифра не
   меняется; у скошенной, у нотча и у выреза берётся сама кромка. Владелец:
   «кладу на левый край, а меряет от правого» — так и было, пока отсчёт шёл от
   габаритного прямоугольника, который у скошенной детали стоит на дальнем углу. */
function shapeRefDatums(g,x,y){
  var b=(g&&g.b)||{minX:0,maxX:0,minY:0,maxY:0},P=(g&&g.P)||[],p=[x,y];
  var l=fabAxisEdgeCoord(P,p,'h','left'),r=fabAxisEdgeCoord(P,p,'h','right'),
      bo=fabAxisEdgeCoord(P,p,'v','bottom'),t=fabAxisEdgeCoord(P,p,'v','top');
  return {left:l==null?b.minX:l,right:r==null?b.maxX:r,bottom:bo==null?b.minY:bo,top:t==null?b.maxY:t};
}
/* Отсчёт от стороны или Center (владелец 11.12.2026: «везде есть лево, право, верх, низ, но нет по центру стекла»; второй заход
   того же дня: «опция центр должна располагать по центру стекла, и размеры идут от края — верха или низа»; «посередине» и «от
   низа»). Center — элемент ровно посередине габарита стекла, живая привязка: стекло поменяли — снова посередине
   (shapeCenterSync). Размер у него обычный — от левой кромки / от низа (shapeRefMeasure), без знака ℄ и минуса. Остальные —
   от кромки на линии точки (shapeRefDatums), как было. Одна дверь для окна, отверстия, штампа, Sandblast и привязок. */
function shapeRefNorm(axis,ref){return ref==='center'?'center':axis==='h'?(ref==='right'?'right':'left'):(ref==='top'?'top':'bottom');}
function shapeRefMeasure(axis,ref){return ref==='center'?(axis==='h'?'left':'bottom'):ref;}
function shapeRefMid(g,axis){var b=(g&&g.b)||{minX:0,maxX:0,minY:0,maxY:0};return axis==='h'?(b.minX+b.maxX)/2:(b.minY+b.maxY)/2;}
function shapeRefDatum(g,dat,axis,ref){ref=shapeRefMeasure(axis,ref);return axis==='h'?(ref==='right'?dat.right:dat.left):(ref==='top'?dat.top:dat.bottom);}
function shapeRefDist(g,dat,axis,ref,c){var o=shapeRefDatum(g,dat,axis,ref);return shapeSnapManufacturing16(ref==='right'||ref==='top'?o-c:c-o);}
function shapeRefCoord(g,dat,axis,ref,d){if(ref==='center')return shapeRefMid(g,axis);var o=shapeRefDatum(g,dat,axis,ref);return ref==='right'||ref==='top'?o-d:o+d;}
/* Выбор отсчёта в карточке и подсказка под числом. */
function shapeRefOptionsHTML(axis,cur){
  var list=axis==='h'?[['left','Left'],['center','Center'],['right','Right']]:[['bottom','Bottom'],['center','Center'],['top','Top']];
  return list.map(function(o){return `<option value='${o[0]}' ${cur===o[0]?'selected':''}>${o[1]}</option>`;}).join('');
}
function shapeRefHint(axis,ref){return ref==='center'?'centered · from the '+(axis==='h'?'left':'bottom')+' edge · 1/16″':'from the '+ref+' edge · 1/16″';}
/* Число ввели — отсчёт, который человек видел, записывается: иначе после ввода ERP сам брал ближнюю сторону и «20 снизу»
   становилось «16 сверху» (владелец 11.12.2026). Записанный не трогается. */
function shapePinRef(id,axis,ref){var rec=shapeDimEntry(id,axis);if(!rec.ref)rec.ref=ref;}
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
  if(typeof sShapeLayoutFocus!=='undefined'&&sShapeLayoutFocus){sShapeLayoutFocus=false;var le=document.querySelector('input[data-layout-edit]');if(le){le.focus();le.select();}}
  else if(typeof sShapeLayoutTyped!=='undefined'&&sShapeLayoutTyped)shapeLayoutEditRestore();
  var id=sShapeFocusCard;if(!id)return;sShapeFocusCard=null;
  var card=document.querySelector("[data-mi-card='"+String(id).replace(/'/g,"\\'")+"']");if(!card)return;
  if(card.scrollIntoView)card.scrollIntoView({block:'nearest'});
  var inp=card.querySelector('[data-mi-main]')||card.querySelector('input:not([type=checkbox]):not([type=radio])');if(inp){inp.focus();if(inp.select)inp.select();}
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
    var ed=shapeMiEdgeDefs(item,g,defs)[item.edge||'left'];
    /* По прямой — без округления: на пологом скосе 1/32″ проекции сдвинула бы
       фурнитуру на дюйм вдоль кромки. */
    if(ed)snap.edges[item.id]={edge:item.edge||'left',shown:shapeMiBy(item,ed)?shapeMiEdgeDistance(item,ed.len)*shapeMiRun(item,ed):shapeMiShownDistance(item,ed.len)};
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
  var x=x0,y=y0,i,d,nx,ny;
  for(i=0;i<5;i++){
    d=shapeRefDatums(g,x,y);
    nx=shapeSnapManufacturing16(shapeRefCoord(g,d,'h',shapeRefNorm('h',a.hRef),a.h));
    ny=shapeSnapManufacturing16(shapeRefCoord(g,d,'v',shapeRefNorm('v',a.vRef),a.v));
    if(!isFinite(nx)||!isFinite(ny))return null;
    if(Math.abs(nx-x)<1/64&&Math.abs(ny-y)<1/64){x=nx;y=ny;break;}
    x=nx;y=ny;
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
    if(Math.abs(p[0]-x0)>1e-9||Math.abs(p[1]-y0)>1e-9){if(commit(p))moved=true;}
  }
  shapeManufacturingItems().forEach(function(item){
    var a=snap.holes[item.id];
    if(a&&item.type==='hole'){
      var sh=shapeHoleGroupShift(item),ox=a.hRef==='center'?sh[0]:0,oy=a.vRef==='center'?sh[1]:0;
      place(item.id,a,item.x+ox,item.y+oy,function(p){
        var q=[shapeSnapManufacturing16(p[0]-ox),shapeSnapManufacturing16(p[1]-oy)];
        if(shapeHolePairProblem(Object.assign({},item,{x:q[0],y:q[1]}),g))return false;
        item.x=q[0];item.y=q[1];return true;
      });
      return;
    }
    var e=snap.edges[item.id],ed=e&&shapeMiEdgeDefs(item,g,defs)[e.edge];
    if(!ed)return;
    var along=e.shown/shapeMiRun(item,ed),d=shapeMiRefIsMid(item.id)?ed.len/2:shapeMiRefIsEnd(item.id)?ed.len-along:along;
    d=shapeSnapManufacturing16(Math.max(0,Math.min(ed.len,d)));
    if(isFinite(d)&&Math.abs(d-(+item.distance||0))>1e-9){item.distance=d;moved=true;}
  });
  ((sDraft&&sDraft.features)||[]).forEach(function(f){
    var a=snap.points[f.id];
    if(a&&shapeIsPointMark(f)){
      place(f.id,a,inch(f.x),inch(f.y),function(p){f.x=shapeFrac16(p[0]);f.y=shapeFrac16(p[1]);return true;});
      return;
    }
    var c=snap.cutouts[f.id];
    if(c&&f.type==='cutout'){
      var cw=inch(f.width)/2,ch=inch(f.height)/2;
      place(f.id,c,inch(f.x)+cw,inch(f.y)+ch,function(p){
        f.x=frac64(shapeSnapManufacturing16(p[0]-cw));f.y=frac64(shapeSnapManufacturing16(p[1]-ch));return true;
      });
    }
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
/* У пары и тройки Center ставит посередине середину группы; размер — от кромки до первого центра, как у Left / Bottom. */
function shapeHoleGroupShift(item){
  var C=shapeHoleCenters(item),xs=C.map(function(c){return c[0];}),ys=C.map(function(c){return c[1];});
  return [(Math.min.apply(null,xs)+Math.max.apply(null,xs))/2-item.x,(Math.min.apply(null,ys)+Math.max.apply(null,ys))/2-item.y];
}
function shapeManufacturingHolePosition(item,g){
  g=g||shapeManufacturingGeometry();if(!g||!item||item.type!=='hole')return null;
  var hRef=shapeRefNorm('h',item.hRef),vRef=shapeRefNorm('v',item.vRef),dat=shapeRefDatums(g,item.x,item.y),hx=item.x,vy=item.y;
  var left=shapeSnapManufacturing16(item.x-dat.left),right=shapeSnapManufacturing16(dat.right-item.x),bottom=shapeSnapManufacturing16(item.y-dat.bottom),top=shapeSnapManufacturing16(dat.top-item.y);
  return {hRef:hRef,vRef:vRef,hDistance:shapeRefDist(g,dat,'h',hRef,hx),vDistance:shapeRefDist(g,dat,'v',vRef,vy),left:left,right:right,bottom:bottom,top:top,
    hDatum:shapeRefDatum(g,dat,'h',hRef),vDatum:shapeRefDatum(g,dat,'v',vRef)};
}
function shapeSetManufacturingHoleReference(id,axis,ref){
  var item=shapeManufacturingItems().find(function(x){return x.id===id;});if(!item||item.type!=='hole')return;
  if(ref==='center'&&(axis==='h'||axis==='v')){
    var g=shapeManufacturingGeometry(),sh=shapeHoleGroupShift(item),q=Object.assign({},item);if(!g)return;
    if(axis==='h')q.x=shapeSnapManufacturing16(shapeRefMid(g,'h')-sh[0]);else q.y=shapeSnapManufacturing16(shapeRefMid(g,'v')-sh[1]);
    var problem=shapeHolePairProblem(q,g);
    if(!fabPointInPoly([q.x,q.y],g.P)||problem){alert(problem||'The glass center is outside the finished glass contour.');render();return;}
    item.x=q.x;item.y=q.y;
  }
  if(axis==='h'&&(ref==='left'||ref==='right'||ref==='center'))item.hRef=ref;
  if(axis==='v'&&(ref==='bottom'||ref==='top'||ref==='center'))item.vRef=ref;
  render();
}
function shapeSetManufacturingHoleDistance(id,axis,v){
  var item=shapeManufacturingItems().find(function(x){return x.id===id;});if(!item||item.type!=='hole')return;
  var parsed=fabParseDimStrict(v),g=shapeManufacturingGeometry();if(!parsed.ok||!g){alert('Enter a valid hole position in inches.');render();return;}
  /* Center и введённое число: отверстие уже не посередине — привязка становится Left / Bottom с этим числом. */
  var ref=shapeRefMeasure(axis,shapeRefNorm(axis,axis==='h'?item.hRef:item.vRef)),d=shapeSnapManufacturing16(parsed.v);if(!isFinite(d)||d<0){alert('Hole position must be zero or greater.');render();return;}
  var x=item.x,y=item.y,dat=shapeRefDatums(g,item.x,item.y);
  if(axis==='h')x=shapeRefCoord(g,dat,'h',ref,d);
  else if(axis==='v')y=shapeRefCoord(g,dat,'v',ref,d);
  else return;
  x=shapeSnapManufacturing16(x);y=shapeSnapManufacturing16(y);
  var moved=Object.assign({},item,{x:x,y:y}),problem=shapeHolePairProblem(moved,g);
  if(!fabPointInPoly([x,y],g.P)||problem){alert(problem||'The hole center must stay inside the finished glass contour.');render();return;}
  item.x=x;item.y=y;if(axis==='h')item.hRef=ref;else item.vRef=ref;render();
}
function shapeHolePairProblem(item,g){
  var count=shapeHoleCount(item);if(count===1)return '';
  var d=fabParseDimStrict(item.diameter),centers=shapeHoleCenters(item);
  if(count===2){var spacing=shapeHoleSpacing(item);if(!isFinite(spacing)||!(spacing>0))return 'Center-to-center distance must be greater than zero.';if(d.ok&&spacing<d.v-1e-9)return 'Center-to-center distance cannot be smaller than the hole diameter.';}
  else{var vs=shapeHoleTripleVSpacing(item),hs=shapeHoleTripleHSpacing(item);if(!isFinite(vs)||!(vs>0))return 'Vertical center-to-center distance must be greater than zero.';if(d.ok&&vs<d.v-1e-9)return 'Vertical center-to-center distance cannot be smaller than the hole diameter.';if(!isFinite(hs)||!(hs>0))return 'Horizontal center-to-center distance must be greater than zero.';if(d.ok&&hs<d.v-1e-9)return 'Horizontal center-to-center distance cannot be smaller than the hole diameter.';}
  if(!g||!centers.every(function(c){return fabPointInPoly(c,g.P);}))return 'All hole centers must stay inside the finished glass contour.';
  return '';
}
function shapePruneHoleInternalDimState(id,keep){
  var all=sDraft&&sDraft.dims,entry=all&&all[id];if(!entry)return;
  ['c','cv','ch'].forEach(function(axis){if(keep.indexOf(axis)<0)delete entry[axis];});
  if(!Object.keys(entry).length)delete all[id];
}
function shapeSetHoleCount(id,count){
  var item=shapeManufacturingItemById(id);if(!item||item.type!=='hole')return;
  count=+count;var g=shapeManufacturingGeometry(),next,problem;
  if(count===2){next=Object.assign({},item,{count:2,spacing:isFinite(shapeHoleSpacing(item))?shapeHoleSpacing(item):(isFinite(shapeHoleTripleVSpacing(item))?shapeHoleTripleVSpacing(item):SHAPE_HOLE_DROP_SPACING),axis:shapeHoleAxis(item)});problem=shapeHolePairProblem(next,g);if(problem&&next.axis==='horizontal'){next.axis='vertical';problem=shapeHolePairProblem(next,g);}if(problem){alert(problem);render();return;}item.count=2;item.spacing=next.spacing;item.axis=next.axis;delete item.verticalSpacing;delete item.horizontalSpacing;delete item.horizontalDirection;shapePruneHoleInternalDimState(id,['c']);}
  else if(count===3){next=Object.assign({},item,{count:3,verticalSpacing:isFinite(shapeHoleTripleVSpacing(item))?shapeHoleTripleVSpacing(item):(isFinite(shapeHoleSpacing(item))?shapeHoleSpacing(item):SHAPE_HOLE_DROP_VSPACING),horizontalSpacing:isFinite(shapeHoleTripleHSpacing(item))?shapeHoleTripleHSpacing(item):SHAPE_HOLE_DROP_HSPACING,horizontalDirection:shapeHoleTripleDirection(item)});problem=shapeHolePairProblem(next,g);if(problem&&next.horizontalDirection==='right'){next.horizontalDirection='left';problem=shapeHolePairProblem(next,g);}if(problem){alert(problem);render();return;}item.count=3;item.verticalSpacing=next.verticalSpacing;item.horizontalSpacing=next.horizontalSpacing;item.horizontalDirection=next.horizontalDirection;delete item.spacing;delete item.axis;shapePruneHoleInternalDimState(id,['cv','ch']);}
  else{delete item.count;delete item.spacing;delete item.axis;delete item.verticalSpacing;delete item.horizontalSpacing;delete item.horizontalDirection;shapePruneHoleInternalDimState(id,[]);}
  render();
}
function shapeSetHoleSpacing(id,value){
  var item=shapeManufacturingItemById(id),p=fabParseDimStrict(value);if(!item||item.type!=='hole'||shapeHoleCount(item)!==2)return;
  var spacing=p.ok?shapeSnapManufacturing16(p.v):NaN,next=Object.assign({},item,{spacing:spacing}),problem=shapeHolePairProblem(next,shapeManufacturingGeometry());
  if(problem){alert(problem);render();return;}item.spacing=spacing;render();
}
function shapeSetHoleAxis(id,value){
  var item=shapeManufacturingItemById(id);if(!item||item.type!=='hole'||shapeHoleCount(item)!==2)return;
  var next=Object.assign({},item,{axis:value==='vertical'?'vertical':'horizontal'}),problem=shapeHolePairProblem(next,shapeManufacturingGeometry());if(problem){alert(problem);render();return;}item.axis=next.axis;render();
}
function shapeSetHoleTripleSpacing(id,axis,value){
  var item=shapeManufacturingItemById(id),p=fabParseDimStrict(value);if(!item||item.type!=='hole'||shapeHoleCount(item)!==3)return;
  var key=axis==='h'?'horizontalSpacing':'verticalSpacing',spacing=p.ok?shapeSnapManufacturing16(p.v):NaN,next=Object.assign({},item);next[key]=spacing;
  var problem=shapeHolePairProblem(next,shapeManufacturingGeometry());if(problem){alert(problem);render();return;}item[key]=spacing;render();
}
function shapeSetHoleTripleDirection(id,value){
  var item=shapeManufacturingItemById(id);if(!item||item.type!=='hole'||shapeHoleCount(item)!==3)return;
  var next=Object.assign({},item,{horizontalDirection:value==='left'?'left':'right'}),problem=shapeHolePairProblem(next,shapeManufacturingGeometry());if(problem){alert(problem);render();return;}item.horizontalDirection=next.horizontalDirection;render();
}
/* Удаление живёт в ШАПКЕ карточки. Владелец: «если я хочу удалить хардвеар,
   мне нужно открывать аккордеон» — лишний шаг ради одной кнопки. Разметка та
   же, что у карточек геометрии: заголовок-кнопка плюс «×» рядом. */
function shapeCardDeleteHTML(fn,arg){
  return `<button type='button' class='sm dl shape-card-del' title='Delete' aria-label='Delete' ${onActStop('click',fn,arg)}>×</button>`;
}
/* ---------- Нотч как оплачиваемая работа ----------
   Владелец 2 сентября 2026: «при нажатии на любой нотч пусть появляется сервис
   notch, от меня будет зависеть только решение hand or cnc — переменных очень
   много». Поэтому у нотча в Fabrication своя карточка: геометрия остаётся в Shape
   Designer, здесь выбирается только способ, и он попадает в список услуг. */
const SHAPE_NOTCH_CORNERS=[{k:'tl',label:'Top left'},{k:'tr',label:'Top right'},
  {k:'br',label:'Bottom right'},{k:'bl',label:'Bottom left'}];
function shapeNotchCorners(){
  if(!sDraft||shapeIsDxfSource(sDraft))return [];
  var names={};SHAPE_NOTCH_CORNERS.forEach(function(c){names[c.k]=c.label;});
  return ssNotchList(sDraft).map(function(n){return {k:n.corner,label:names[n.corner]||n.corner,mode:n.mode,pieces:n.pieces,method:n.method};});
}
function shapeNotchMethodLabel(method){return ssNotchLabel(method);}
function setShapeNotchMethod(k,v){
  if(!sDraft||!sDraft.smart)return;
  if(!sDraft.smart.notch)sDraft.smart.notch={};
  sDraft.smart.notch[k]=v==='cnc'?'cnc':'hand';
  render();
}
/* Одна строка на угол: значок, где нотч, сколько их там и способ. Размеры и
   скос правятся в Shape Designer, снимается нотч там же — подсказки об этом
   живут в коде, а не на экране. */
function shapeNotchCardsHTML(){
  var rows=shapeNotchCorners();if(!rows.length)return '';
  return `<div class='shape-notch-list'>${rows.map(function(n){
    return `<div class='shape-notch-row'><span class='shape-mi-kind notch'>NOTCH</span><b>${esc(n.label)}</b><span>${esc(String(n.mode))}${n.pieces>1?' · ×'+n.pieces:''}</span><select ${onAct('change',setShapeNotchMethod,String(n.k??''),EL_VALUE)}><option value='hand' ${n.method==='hand'?'selected':''}>Hand notch</option><option value='cnc' ${n.method==='cnc'?'selected':''}>CNC notch</option></select></div>`;
  }).join('')}</div>`;
}
function shapeManufacturingEdgeLabel(edge){return edge==='center'?'Center':edge==='left'?'Left':edge==='right'?'Right':edge==='top'?'Top':'Bottom';}
/* ---------- Привязка размера и его оформление ----------
   У отверстия привязку задают его собственные hRef/vRef. У фурнитуры и выреза
   она живёт в карте оформления фигуры: сама величина всегда каноническая
   (`distance` от начала кромки, `x`/`y` у выреза), а привязка отвечает только
   на вопрос «от какого края мерить». Так у одного факта остаётся один хозяин. */
function shapeMiRefIsEnd(id){return shapeDimRef(sDraft,id,'e','start')==='end';}
/* Center у фурнитуры (11.12.2026) — посередине кромки или стороны окна (живая привязка, shapeCenterSync); размер — от начала
   кромки, как у Bottom / Left. */
function shapeMiRefIsMid(id){return shapeDimRef(sDraft,id,'e','start')==='mid';}
function shapeMiRef(id){return shapeMiRefIsMid(id)?'mid':shapeMiRefIsEnd(id)?'end':'start';}
/* Наклон заметен, когда длина кромки больше её проекции на 1/32″: до этого
   размер вдоль кромки и по прямой — одно число в 1/16″. */
function shapeMiEdgeSlanted(e){return !!e&&e.len-Math.max(Math.abs(e.end[0]-e.start[0]),Math.abs(e.end[1]-e.start[1]))>1/32;}
/* Фурнитура на скосе (владелец, 02.12.2026): размер — вдоль кромки, по желанию
   по прямой — горизонтально или вертикально. Хранится всегда вдоль кромки;
   shapeMiRun — сколько прямого размера в дюйме кромки (вдоль — 1). */
function shapeMiBy(item,e){return e&&!e.cutout&&shapeMiEdgeSlanted(e)?shapeDimBy(sDraft,item.id):'';}
function shapeMiRun(item,e){
  var by=shapeMiBy(item,e),k=by?Math.abs(by==='h'?e.end[0]-e.start[0]:e.end[1]-e.start[1])/e.len:1;
  return k>1e-6?k:1;
}
function shapeMiEdgeDistance(item,edgeLen){
  var d=shapeSnapManufacturing16(+item.distance||0),len=+edgeLen;
  return isFinite(len)&&len>0&&shapeMiRefIsEnd(item.id)?Math.max(0,len-d):d;
}
function shapeMiShownDistance(item,edgeLen,run){
  return shapeSnapManufacturing16(shapeMiEdgeDistance(item,edgeLen)*(run||1));
}
function shapeMiOriginText(edge,fromEnd,cutout){
  if(cutout)return (edge==='left'||edge==='right'?(fromEnd?'from the cutout top corner':'from the cutout bottom corner'):(fromEnd?'from the cutout right corner':'from the cutout left corner'))+' to the center';
  if(edge==='left'||edge==='right')return fromEnd?'from the top corner to the center':'from the bottom corner to the center';
  return fromEnd?'from the right corner to the center':'from the left corner to the center';
}
/* Центр внутреннего выреза и расстояния до него — та же величина, что показывает
   отверстие. По умолчанию меряем от БЛИЖНЕЙ стороны: так цифра меньше и её
   труднее прочитать не с того края. */
function shapeCutoutCenterPosition(f,g){
  if(!f||!g||!g.b)return null;
  var cx=inch(f.x)+inch(f.width)/2,cy=inch(f.y)+inch(f.height)/2;
  if(!isFinite(cx)||!isFinite(cy))return null;
  var dat=shapeRefDatums(g,cx,cy);
  var hRef=shapeRefNorm('h',shapeDimRef(sDraft,f.id,'h','')||((cx-dat.left)<=(dat.right-cx)?'left':'right'));
  var vRef=shapeRefNorm('v',shapeDimRef(sDraft,f.id,'v','')||((cy-dat.bottom)<=(dat.top-cy)?'bottom':'top'));
  return {hRef:hRef,vRef:vRef,hDistance:shapeRefDist(g,dat,'h',hRef,cx),vDistance:shapeRefDist(g,dat,'v',vRef,cy),center:[cx,cy],
    hDatum:shapeRefDatum(g,dat,'h',hRef),vDatum:shapeRefDatum(g,dat,'v',vRef)};
}
/* Stamp position is stored as one canonical point. Left/Right and Bottom/Top
   only choose which finished bound the operator measures from, exactly like a
   cutout center. This keeps reference changes out of production geometry. */
function shapeStampFeatures(){return ((sDraft&&sDraft.features)||[]).map(function(f,i){return {f:f,i:i};}).filter(function(x){return x.f.type==='stamp';});}
/* Метки на теле стекла, кроме штампа: пескоструй, подложка зеркала и герметик
   кромки. Штамп идёт отдельным списком — он бесплатен и в услуги не попадает. */
function shapeSurfaceMarkFeatures(){return ((sDraft&&sDraft.features)||[]).map(function(f,i){return {f:f,i:i};}).filter(function(x){return shapeIsPointMark(x.f)&&x.f.type!=='stamp';});}
/* Метка ставится в центр стекла. Вторая в тот же центр встала бы поверх первой,
   и на листе вышла бы каша из наложенных подписей — владелец 10 сентября 2026:
   «чтобы не накладывалась на другие». Поэтому занятая точка расходится по
   вертикали с шагом, пока не найдётся свободная ВНУТРИ контура: у фигурной
   детали центр бывает вне стекла, и слепой сдвиг вынес бы подпись наружу. */
function shapeFreeMarkPoint(g,point){
  var step=2.5;
  var taken=((sDraft&&sDraft.features)||[]).filter(shapeIsPointMark)
    .map(function(f){return [inch(f.x),inch(f.y)];})
    .filter(function(p){return isFinite(p[0])&&isFinite(p[1]);});
  var free=function(p){
    if(g&&g.P&&!fabPointInPoly(p,g.P))return false;
    return !taken.some(function(t){return Math.abs(t[0]-p[0])<step&&Math.abs(t[1]-p[1])<step;});
  };
  if(free(point))return point;
  for(var n=1;n<=12;n++){
    var down=[point[0],point[1]-step*n],up=[point[0],point[1]+step*n];
    if(free(down))return [shapeSnapManufacturing16(down[0]),shapeSnapManufacturing16(down[1])];
    if(free(up))return [shapeSnapManufacturing16(up[0]),shapeSnapManufacturing16(up[1])];
  }
  return point;
}
/* Размер подписи метки. Меняет ТОЛЬКО чертёж: ни контур реза, ни machine
   payload, ни цена от него не зависят. */
function shapeStepMarkTextScale(i,delta){
  var f=sDraft&&sDraft.features&&sDraft.features[i];
  if(!shapeIsPointMark(f))return;
  var next=Math.round((shapeMarkTextScale(f)+(delta>0?.1:-.1))*100)/100;
  f.textScale=Math.max(.6,Math.min(3,next));
  refreshShapeEditor();
}
function shapeMarkTextSizeHTML(f,i){
  var k=shapeMarkTextScale(f);
  return `<label>Text size<span class='shape-mark-text-size'><button type='button' class='sm' ${onAct('click',shapeStepMarkTextScale,i,-1)}>−</button><b data-raw>${Math.round(k*100)}%</b><button type='button' class='sm' ${onAct('click',shapeStepMarkTextScale,i,1)}>+</button></span><small>Drawing mark only — the cut, the machine payload and the price are untouched.</small></label>`;
}
function shapeStampPosition(f,g){
  if(!f||!g||!g.b)return null;
  var x=inch(f.x),y=inch(f.y);if(!isFinite(x)||!isFinite(y))return null;
  var dat=shapeRefDatums(g,x,y);
  var hRef=shapeRefNorm('h',shapeDimRef(sDraft,f.id,'h','')||((x-dat.left)<=(dat.right-x)?'left':'right'));
  var vRef=shapeRefNorm('v',shapeDimRef(sDraft,f.id,'v','')||((y-dat.bottom)<=(dat.top-y)?'bottom':'top'));
  return {hRef:hRef,vRef:vRef,hDistance:shapeRefDist(g,dat,'h',hRef,x),vDistance:shapeRefDist(g,dat,'v',vRef,y),point:[x,y],
    hDatum:shapeRefDatum(g,dat,'h',hRef),vDatum:shapeRefDatum(g,dat,'v',vRef)};
}
/* Штамп встаёт так, чтобы ВСЯ его надпись была на стекле, а не только
   центр: в остром углу треугольника центр внутри, а надпись висела за
   кромкой (владелец, 25.11.2026: «почему штамп поплыл»). Размер надписи — в
   пикселях чертежа, поэтому переводим его в дюймы масштабом того же кадра. */
function shapeDefaultStampPoint(g,f){
  if(!g||!g.b||!(g.P||[]).length)return [3,1];
  var b=g.b,w=Math.max(0,b.maxX-b.minX),h=Math.max(0,b.maxY-b.minY),dx=Math.min(2,w/2),dy=Math.min(2,h/2);
  var hw=0,hh=0;
  if(f){var sc=shapeProductionDrawingFrame({points:g.P,definition:sDraft},{}).sc,spec=shapeStampDrawingSpec(f);if(sc>0){hw=spec.w/2/sc;hh=spec.h/2/sc;}}
  /* Запас 1″ вокруг надписи: в остром углу её иначе накрывает подпись угла. */
  var mw=hw?hw+1:0,mh=hh?hh+1:0;
  var fits=function(p){return fabPointInPoly(p,g.P)&&[[-mw,-mh],[mw,-mh],[mw,mh],[-mw,mh]].every(function(d){return fabPointInPoly([p[0]+d[0],p[1]+d[1]],g.P);});};
  var candidates=[[b.maxX-dx-hw,b.minY+dy+hh],[b.maxX-dx-hw,b.maxY-dy-hh],[b.minX+dx+hw,b.minY+dy+hh],[b.minX+dx+hw,b.maxY-dy-hh],[(b.minX+b.maxX)/2,(b.minY+b.maxY)/2]];
  for(var i=0;i<4;i++){var p=candidates[i].map(shapeSnapManufacturing16);if(fits(p))return p;}
  /* Углы габарита не подошли (треугольник, скос, вогнутый контур) — ищем от
     нижнего правого угла внутрь, к центру только в самом конце. */
  for(var gy=1;gy<32;gy++)for(var gx=31;gx>0;gx--){
    var q=[shapeSnapManufacturing16(b.minX+w*gx/32),shapeSnapManufacturing16(b.minY+h*gy/32)];if(fits(q))return q;
  }
  for(i=0;i<candidates.length;i++){p=candidates[i].map(shapeSnapManufacturing16);if(fabPointInPoly(p,g.P))return p;}
  return candidates[4].map(shapeSnapManufacturing16);
}
function shapeDefaultSandblastPoint(g){
  if(!g||!g.b||!(g.P||[]).length)return [3,1];
  var b=g.b,c=[shapeSnapManufacturing16((b.minX+b.maxX)/2),shapeSnapManufacturing16((b.minY+b.maxY)/2)];if(fabPointInPoly(c,g.P))return c;
  var best=null,w=b.maxX-b.minX,h=b.maxY-b.minY;
  for(var gy=1;gy<32;gy++)for(var gx=1;gx<32;gx++){
    var q=[shapeSnapManufacturing16(b.minX+w*gx/32),shapeSnapManufacturing16(b.minY+h*gy/32)];if(!fabPointInPoly(q,g.P))continue;
    var d=Math.hypot(q[0]-c[0],q[1]-c[1]);if(!best||d<best.d)best={p:q,d:d};
  }
  return best?best.p:shapeDefaultStampPoint(g);
}
function shapeSetPointAnnotationDistance(index,axis,value,noun){
  var f=sDraft&&sDraft.features&&sDraft.features[index],g=shapeManufacturingGeometry(),parsed=fabParseDimStrict(value);if(!f||!shapeIsPointMark(f))return;
  noun=noun||'Drawing mark';
  if(!g||!parsed.ok){alert('Enter a valid '+noun.toLowerCase()+' position in inches.');render();return;}
  var pos=shapeStampPosition(f,g),x=inch(f.x),y=inch(f.y);if(!pos)return;
  var ref0=axis==='h'?pos.hRef:pos.vRef,ref=shapeRefMeasure(axis,ref0),d=shapeSnapManufacturing16(parsed.v);if(!isFinite(d)||d<0){alert(noun+' position must be zero or greater.');render();return;}
  var dat=shapeRefDatums(g,x,y);
  if(axis==='h')x=shapeRefCoord(g,dat,'h',ref,d);
  else if(axis==='v')y=shapeRefCoord(g,dat,'v',ref,d);
  else return;
  x=shapeSnapManufacturing16(x);y=shapeSnapManufacturing16(y);
  if(!fabPointInPoly([x,y],g.P)){alert('The '+noun.toLowerCase()+' center must stay inside the finished glass contour.');render();return;}
  if(ref0==='center')shapeDimEntry(f.id,axis).ref=ref;else shapePinRef(f.id,axis,ref);
  f.x=shapeFrac16(x);f.y=shapeFrac16(y);render();
}
function shapeSetStampDistance(index,axis,value){shapeSetPointAnnotationDistance(index,axis,value,'Stamp');}
function shapeSetSandblastDistance(index,axis,value){shapeSetPointAnnotationDistance(index,axis,value,'Sandblast');}
function shapeDimsMap(){if(!sDraft.dims||typeof sDraft.dims!=='object')sDraft.dims={};return sDraft.dims;}
function shapeDimEntry(id,axis){var m=shapeDimsMap(),e=m[id]||(m[id]={});return e[axis]||(e[axis]={});}
/* Пустая запись оформления не хранится: карта должна показывать только то, что
   оператор действительно поменял, иначе экспорт заказа обрастает шумом. */
function shapeDimPrune(id,axis){
  var m=shapeDimsMap(),e=m[id];if(!e)return;
  var rec=e[axis];
  if(rec&&rec.hide!==true&&!rec.off&&!rec.ref&&!rec.by&&!rec.turn)delete e[axis];
  if(!Object.keys(e).length)delete m[id];
}
function shapeSelectDim(id,axis){
  var same=sDimEdit&&sDimEdit.id===id&&sDimEdit.axis===axis;
  sMetricDimEdit=null;sLayoutEdit=null;sDimEdit=same?null:{id:id,axis:axis};
  /* Размер и его карточка — одно и то же: выбрали на чертеже, открылась карточка. */
  /* Размер раскладки не принадлежит ни элементу, ни фиче: раскрывать по нему
     карточку нечего, а на чужом id разворачивалась пустая. */
  if(!same&&String(id).indexOf(SHAPE_MUNTIN_DIM)!==0){
    if(shapeManufacturingItemById(id))sManufacturingSelected=id;
    else sFeatureExpandedId=id;
  }
  render();
}
function shapeToggleDimHide(id,axis){
  var rec=shapeDimEntry(id,axis);
  if(rec.hide===true)delete rec.hide;else rec.hide=true;
  shapeDimPrune(id,axis);render();
}
/* ↻ — число размера поворачивает чертёжник, 90° за нажатие (владелец, 07.12.2026). */
function shapeTurnDim(id,axis){
  var rec=shapeDimEntry(id,axis),t=((+rec.turn||0)+90)%360;
  if(t)rec.turn=t;else delete rec.turn;
  shapeDimPrune(id,axis);render();
}
function shapeNudgeDim(id,axis,step){
  var rec=shapeDimEntry(id,axis),v=Math.max(SHAPE_DIM_OFF_MIN,Math.min(SHAPE_DIM_OFF_MAX,(+rec.off||0)+step));
  if(v)rec.off=v;else delete rec.off;
  shapeDimPrune(id,axis);render();
}
function shapeSetDimRef(id,axis,ref){
  var rec=shapeDimEntry(id,axis),prev=rec.ref;
  if(ref)rec.ref=String(ref);else delete rec.ref;
  shapeDimPrune(id,axis);
  /* Center — сразу посередине (дальше держит shapeCenterSync); не встал (середина вне стекла) — отсчёт прежний. */
  if((ref==='center'||ref==='mid')&&!shapeCenterPlace(id,axis)){var back=shapeDimEntry(id,axis);if(prev)back.ref=prev;else delete back.ref;shapeDimPrune(id,axis);alert('The center is outside the finished glass contour.');}
  render();
}
/* Поставить посередине: фурнитуру — в середину своей кромки или стороны окна, окно и метку (Stamp, Sandblast…) — в середину
   габарита стекла по оси. Отверстие ставит shapeSetManufacturingHoleReference / shapeCenterSync. false — середина вне стекла. */
function shapeCenterPlace(id,axis,g){
  g=g||shapeManufacturingGeometry();if(!g||!sDraft)return false;
  var it=shapeManufacturingItemById(id);
  if(it&&it.type!=='hole'){
    var len=0;
    if(it.edgeId&&shapeIsDxfSource(sDraft)&&typeof shapeProdDxfEdgeById==='function'){var de=shapeProdDxfEdgeById(it.edgeId);len=de?de.length:0;}
    else{var ed=shapeMiEdgeDefs(it,g)[it.edge||'left'];len=ed?ed.len:0;}
    if(!(len>0))return false;
    var d=shapeSnapManufacturing16(len/2);if(Math.abs(d-(+it.distance||0))>1e-9)it.distance=d;return true;
  }
  var f=((sDraft.features)||[]).find(function(x){return x&&x.id===id;});if(!f||(axis!=='h'&&axis!=='v'))return false;
  var m=shapeSnapManufacturing16(shapeRefMid(g,axis));
  if(f.type==='cutout'){
    var w=inch(f.width),h=inch(f.height),cx=inch(f.x)+w/2,cy=inch(f.y)+h/2,c=axis==='h'?[m,cy]:[cx,m];
    if(!fabPointInPoly(c,g.P))return false;
    var nx=frac64(shapeSnapManufacturing16(c[0]-w/2)),ny=frac64(shapeSnapManufacturing16(c[1]-h/2));
    if(axis==='h'&&String(f.x)!==nx)f.x=nx;if(axis==='v'&&String(f.y)!==ny)f.y=ny;return true;
  }
  if(shapeIsPointMark(f)){
    var p=axis==='h'?[m,inch(f.y)]:[inch(f.x),m];if(!fabPointInPoly(p,g.P))return false;
    var v=shapeFrac16(m);if(axis==='h'&&String(f.x)!==v)f.x=v;if(axis==='v'&&String(f.y)!==v)f.y=v;return true;
  }
  return false;
}
/* Center держится сам: перед каждой отрисовкой элементы с Center снова встают посередине — стекло, окно или кромку поменяли
   (владелец 11.12.2026: «стекло поменяли — посередине»). Первая отрисовка открытой фигуры переводит Center версий 5.388–5.389
   (число от середины со знаком): стоял не посередине — становится Left / Bottom на том же месте. */
var sShapeCenterMigrate=false;
function shapeCenterSync(){
  if(!sDraft)return;var g=shapeManufacturingGeometry();if(!g)return;shapeMiSyncEdges(g);
  var migrate=sShapeCenterMigrate;sShapeCenterMigrate=false;
  var off=function(a,b){return Math.abs(a-b)>1/32;};
  shapeManufacturingItems().forEach(function(it){
    if(it.type==='hole'){
      var sh=shapeHoleGroupShift(it),q={x:it.x,y:it.y};
      ['h','v'].forEach(function(axis){
        var key=axis==='h'?'hRef':'vRef';if(it[key]!=='center')return;
        var m=shapeRefMid(g,axis),at=(axis==='h'?it.x+sh[0]:it.y+sh[1]);
        if(migrate&&off(at,m)){it[key]=axis==='h'?'left':'bottom';return;}
        q[axis==='h'?'x':'y']=shapeSnapManufacturing16(m-(axis==='h'?sh[0]:sh[1]));
      });
      if((q.x!==it.x||q.y!==it.y)&&fabPointInPoly([q.x,q.y],g.P)&&!shapeHolePairProblem(Object.assign({},it,q),g)){it.x=q.x;it.y=q.y;}
      return;
    }
    if(!shapeMiRefIsMid(it.id))return;
    if(migrate){var len=0;if(it.edgeId&&shapeIsDxfSource(sDraft)&&typeof shapeProdDxfEdgeById==='function'){var de=shapeProdDxfEdgeById(it.edgeId);len=de?de.length:0;}
      else{var ed=shapeMiEdgeDefs(it,g)[it.edge||'left'];len=ed?ed.len:0;}
      if(len>0&&off(+it.distance||0,len/2)){var rec=shapeDimEntry(it.id,'e');delete rec.ref;shapeDimPrune(it.id,'e');return;}}
    shapeCenterPlace(it.id,'e',g);
  });
  ((sDraft.features)||[]).forEach(function(f){
    if(!f||(f.type!=='cutout'&&!shapeIsPointMark(f)))return;
    ['h','v'].forEach(function(axis){
      if(shapeDimRef(sDraft,f.id,axis,'')!=='center')return;
      if(migrate){var c=f.type==='cutout'?(axis==='h'?inch(f.x)+inch(f.width)/2:inch(f.y)+inch(f.height)/2):inch(axis==='h'?f.x:f.y);
        if(off(c,shapeRefMid(g,axis))){shapeDimEntry(f.id,axis).ref=axis==='h'?'left':'bottom';return;}}
      shapeCenterPlace(f.id,axis,g);
    });
  });
}
function shapeSetDimBy(id,by){
  var rec=shapeDimEntry(id,'e');
  if(by)rec.by=String(by);else delete rec.by;
  shapeDimPrune(id,'e');render();
}
/* Те же кнопки, что и в панели на чертеже. Нужны обе: скрытый размер иначе
   было бы нечем вернуть, если элемент не выбран. */
function shapeFabDimHidden(id,axis){var m=(sDraft&&sDraft.drawingLayout)||{},r=m[id+':'+axis];return r?r.hide===true:shapeDimHidden(sDraft,id,axis);}
function shapeFabDimToggle(id,axis){if(!sDraft)return;var k=id+':'+axis,rec=shapeLayoutEntry(k);if(rec.hide===true)delete rec.hide;else rec.hide=true;shapeLayoutPrune(k);render();}
function shapeFabDimStep(id,axis,step){var k=id+':'+axis,keep=sLayoutEdit;shapeFabDimNudge(k,step);sLayoutEdit=keep;render();}
function shapeDimControlsHTML(id,axes){
  return `<div class='shape-dim-controls'>${axes.map(function(a){
    var hidden=shapeFabDimHidden(id,a.key),off=0;
    return `<div class='shape-dim-control'><span>${a.label}</span><button type='button' class='sm${hidden?' off':''}' ${onAct('click',shapeFabDimToggle,String(id??''),String(a.key??''))}>${hidden?'Show':'Hide'}</button><button type='button' class='sm' ${onAct('click',shapeFabDimStep,String(id??''),String(a.key??''),-1)}>−</button><button type='button' class='sm' ${onAct('click',shapeFabDimStep,String(id??''),String(a.key??''),1)}>+</button>${off?`<i data-raw>${off>0?'+':''}${off}</i>`:''}</div>`;
  }).join('')}</div>`;
}
/* Кромки для фурнитуры — по углам стекла без радиусов (g.V): радиус на углу не двигает петлю и не укорачивает кромку
   (владелец 11.12.2026: «система сдвинула петли вверх, решив, что крайняя точка — это и есть отступ, хотя отступ не от
   радиуса, а от самого низа»). Без радиусов V совпадает с контуром. */
function shapeManufacturingEdgeDefs(g){
  if(!g||!Array.isArray(g.P)||g.P.length<3)return {};
  var Q=Array.isArray(g.V)&&g.V.length>=3?g.V:g.P;
  var segs=Q.map(function(a,i){var b=Q[(i+1)%Q.length],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);return {a:a,b:b,dx:dx,dy:dy,len:len,mx:(a[0]+b[0])/2,my:(a[1]+b[1])/2,h:Math.abs(dx)>=Math.abs(dy)};}).filter(function(e){return e.len>1e-9;});
  var hs=segs.filter(function(e){return e.h;}),vs=segs.filter(function(e){return !e.h;});if(!hs.length)hs=segs.slice();if(!vs.length)vs=segs.slice();
  function pick(arr,key,dir){return arr.reduce(function(best,e){return !best||(dir<0?e[key]<best[key]:e[key]>best[key])?e:best;},null);}
  function orient(seg,edge){return seg?shapeMiOrient(seg.a,seg.b,edge):null;}
  var d={left:orient(pick(vs,'mx',-1),'left'),right:orient(pick(vs,'mx',1),'right'),bottom:orient(pick(hs,'my',-1),'bottom'),top:orient(pick(hs,'my',1),'top')};
  /* Стороны может не быть: у треугольника и крутого «домика» нет верха — «Top» попадал на нижнюю кромку, а размер петли рисовался
     сверху (14.12.2026). Тогда обе стороны — одна кромка, и называется она как есть (edge). */
  [['left','right',0],['bottom','top',1]].forEach(function(q){
    var a=d[q[0]],b=d[q[1]];if(!a||!b||!(a.start===b.start&&a.end===b.end))return;
    var lo=Math.min.apply(null,Q.map(function(p){return p[q[2]];})),hi=Math.max.apply(null,Q.map(function(p){return p[q[2]];}));
    d[q[0]]=d[q[1]]=(a.start[q[2]]+a.end[q[2]])/2<=(lo+hi)/2?a:b;
  });
  return d;
}
/* Начало кромки — нижний угол у боковых, левый у верхней и нижней. */
function shapeMiOrient(a,b,edge){
  var flip=edge==='top'||edge==='bottom'?a[0]>b[0]:a[1]>b[1];
  return {edge:edge,start:flip?b:a,end:flip?a:b,len:Math.hypot(b[0]-a[0],b[1]-a[1])};
}
/* Все прямые кромки фигуры: id — номер (shapeVertexEdgeKeys), edge — куда смотрит, outer — одна из четырёх крайних. Метка на
   остальных (внутренняя у L, второй скат, колено Smart) помнит номер — item.onEdge; владелец 14.12.2026: «а почему нельзя на
   L внутреннюю кромку?». У DXF и 2D sketch свои номера — edgeId. */
function shapeMiAllEdges(g){
  if(shapeIsDxfSource(sDraft))return [];
  if(!g||!g.ids)g=shapeManufacturingGeometry();if(!g||!g.V||!g.ids)return [];
  var defs=shapeManufacturingEdgeDefs(g),four=Object.keys(defs).map(function(k){return defs[k];}).filter(Boolean),k=fabSignedArea(g.V)>0?1:-1;
  return g.V.map(function(a,i){
    var b=g.V[(i+1)%g.V.length],nx=(b[1]-a[1])*k,ny=(a[0]-b[0])*k,e=shapeMiOrient(a,b,Math.abs(nx)>Math.abs(ny)?(nx>0?'right':'left'):(ny>0?'top':'bottom'));
    e.id=g.ids[i];e.name=(g.names||{})[e.id.replace(/#\d+$/,'')]||e.id;
    e.outer=four.some(function(q){return q.start===a&&q.end===b||q.start===b&&q.end===a;});
    var inA=shapeConcaveVertex(g.V,i,k),inB=shapeConcaveVertex(g.V,(i+1)%g.V.length,k);e.fromEnd=e.start===a?inA&&!inB:inB&&!inA;return e;
  }).filter(function(e){return e.len>1e-9;});
}
function shapeMiOwnEdge(item,g){return item&&item.onEdge&&!item.cutoutId?shapeMiAllEdges(g).find(function(e){return e.id===item.onEdge;})||null:null;}
/* Отсчёт по умолчанию на такой кромке — от наружного угла: из внутреннего угла L размеры двух кромок шли навстречу, и числа
   ложились друг на друга. Ушла на крайнюю — снова от начала. */
function shapeMiEdgeRef(item,had){
  var e=shapeMiOwnEdge(item);if(!e&&!had||shapeMiRefIsMid(item.id))return;
  var rec=shapeDimEntry(item.id,'e');if(e&&e.fromEnd)rec.ref='end';else delete rec.ref;shapeDimPrune(item.id,'e');
}
function shapeMiEdgeName(e){return 'Edge '+e.name+' ('+e.edge+', '+shapeDim16(e.len)+')';}
/* Фигуру изменили, и кромка смотрит в другую сторону: отсчёт остаётся от того же угла. */
function shapeMiSyncEdges(g){
  var defs=shapeManufacturingEdgeDefs(g);
  shapeManufacturingItems().forEach(function(item){
    if(item.type==='hole'||item.edgeId||item.cutoutId)return;
    if(!item.onEdge){var d=defs[item.edge];if(d&&d.edge!==item.edge)item.edge=d.edge;return;}
    var e=shapeMiOwnEdge(item,g);if(!e||e.edge===item.edge)return;
    if(shapeMiOrient(e.start,e.end,item.edge).start!==e.start){
      item.distance=Math.max(0,shapeSnapManufacturing16(e.len-(+item.distance||0)));
      var ref=shapeMiRef(item.id);if(ref!=='mid'){var rec=shapeDimEntry(item.id,'e');if(ref==='end')delete rec.ref;else rec.ref='end';shapeDimPrune(item.id,'e');}
    }
    item.edge=e.edge;
  });
}
/* Кромку убрали (ids) или сменили форму (без ids): новая кромка может получить тот же номер. */
function shapeMiForgetEdges(ids){((sDraft&&sDraft.manufacturingItems)||[]).forEach(function(it){if(it.onEdge&&(!ids||ids.indexOf(it.onEdge)>=0))it.onEdge='removed';});}
/* Фурнитура на краю внутреннего выреза (владелец, 27.11.2026: «внутри выреза
   нужно разместить петли, иногда клемы»; вариант A — расстояние от угла
   выреза). У метки cutoutId, край — сторона выреза; начало у боковых сторон —
   нижний угол, у верхней и нижней — левый, как у краёв стекла. Вырез двигают
   или меняют — фурнитура едет вместе с ним. */
function shapeCutoutEdgeDefs(f){
  var x=inch(f&&f.x),y=inch(f&&f.y),w=inch(f&&f.width),h=inch(f&&f.height);
  if(![x,y,w,h].every(isFinite)||!(w>0)||!(h>0))return {};
  var mk=function(edge,a,b){return {edge:edge,start:a,end:b,len:Math.hypot(b[0]-a[0],b[1]-a[1]),cutout:f};};
  return {left:mk('left',[x,y],[x,y+h]),right:mk('right',[x+w,y],[x+w,y+h]),bottom:mk('bottom',[x,y],[x+w,y]),top:mk('top',[x,y+h],[x+w,y+h])};
}
function shapeCutoutFeatures(){return ((sDraft&&sDraft.features)||[]).filter(function(f){return f.type==='cutout';});}
function shapeMiCutout(item){var id=item&&item.cutoutId;return id?shapeCutoutFeatures().find(function(f){return f.id===id;})||null:null;}
function shapeMiEdgeDefs(item,g,outer){
  if(item&&item.cutoutId){var f=shapeMiCutout(item);return f?shapeCutoutEdgeDefs(f):{};}
  var own=shapeMiOwnEdge(item,g);if(own){var o={};o[item.edge]=shapeMiOrient(own.start,own.end,item.edge);return o;}
  return outer||shapeManufacturingEdgeDefs(g);
}
function shapeCutoutTitle(f){return 'Cutout '+shapeDim16(inch(f.width))+' × '+shapeDim16(inch(f.height));}
function shapeMiEdgeTitle(item){
  var f=shapeMiCutout(item),own=shapeMiOwnEdge(item);if(own)return shapeMiEdgeName(own);
  var side=item.edge||'left',ed=!f&&!item.edgeId&&shapeMiEdgeDefs(item,shapeManufacturingGeometry())[side];
  return (f?shapeCutoutTitle(f)+' · ':'')+shapeManufacturingEdgeLabel(ed&&ed.edge||side);
}
function shapeManufacturingEdgePoint(item,g){var e=shapeMiEdgeDefs(item,g)[item.edge];if(!e||!e.len)return null;var d=Math.max(0,Math.min(e.len,shapeSnapManufacturing16(item.distance||0))),t=d/e.len;return {x:e.start[0]+(e.end[0]-e.start[0])*t,y:e.start[1]+(e.end[1]-e.start[1])*t,edge:e,distance:d};}
function shapeNearestManufacturingEdge(x,y,g){
  var best=null,near=function(e,cutoutId,onEdge){
    if(!e||!e.len)return;var dx=e.end[0]-e.start[0],dy=e.end[1]-e.start[1],t=Math.max(0,Math.min(1,((x-e.start[0])*dx+(y-e.start[1])*dy)/(e.len*e.len)));
    var px=e.start[0]+dx*t,py=e.start[1]+dy*t,dist=Math.hypot(x-px,y-py);
    if(!best||dist<best.error-1e-9)best={edge:e.edge,cutoutId:cutoutId,onEdge:onEdge,distance:shapeSnapManufacturing16(t*e.len),x:px,y:py,error:dist};
  },scan=function(defs,cutoutId){['left','right','bottom','top'].forEach(function(k){near(defs[k],cutoutId,'');});};
  /* Ближайший край — стекла или выреза: клик у края выреза ставит туда. */
  scan(shapeManufacturingEdgeDefs(g),'');shapeMiAllEdges(g).forEach(function(e){if(!e.outer)near(e,'',e.id);});
  shapeCutoutFeatures().forEach(function(f){scan(shapeCutoutEdgeDefs(f),f.id);});return best;
}
function shapeSetManufacturingEdge(id,edge){
  var item=shapeManufacturingItems().find(function(x){return x.id===id;});if(!item||item.type==='hole')return;
  /* Значение списка: «left» — край стекла, «cut:<id>:left» — сторона выреза, «on:<номер>» — другая кромка фигуры. */
  if(String(edge).indexOf('on:')===0){
    var own=shapeMiAllEdges().find(function(e){return 'on:'+e.id===edge;});if(!own){alert('The selected edge is not available.');render();return;}
    item.edge=own.edge;item.onEdge=own.id;delete item.cutoutId;if((+item.distance||0)>own.len)item.distance=shapeSnapManufacturing16(own.len);shapeMiEdgeRef(item);render();return;
  }
  var m=/^cut:(.+):(left|right|bottom|top)$/.exec(String(edge)),cutId=m?m[1]:'',side=m?m[2]:edge;
  var g=shapeManufacturingGeometry(),e=shapeMiEdgeDefs({cutoutId:cutId},g)[side];if(!e){alert('The selected edge is not available.');render();return;}
  var had=!!item.onEdge;item.edge=side;delete item.onEdge;shapeMiEdgeRef(item,had);if(cutId)item.cutoutId=cutId;else delete item.cutoutId;if((+item.distance||0)>e.len)item.distance=shapeSnapManufacturing16(e.len);render();
}
function shapeSetManufacturingDistance(id,v){
  var item=shapeManufacturingItems().find(function(x){return x.id===id;});if(!item||item.type==='hole')return;var parsed=fabParseDimStrict(v),g=shapeManufacturingGeometry(),e=shapeMiEdgeDefs(item,g)[item.edge];if(!parsed.ok||!e){alert('Enter a valid distance in inches.');render();return;}var run=shapeMiRun(item,e),mid=shapeMiRefIsMid(id),d=shapeSnapManufacturing16(parsed.v)/run;if(!isFinite(d)||d<-1e-9||d>e.len+(run<1?1/32/run:1e-9)){alert('The distance must stay on the selected glass edge.');render();return;}
  /* Введено ОТ ПРИВЯЗКИ, хранится от начала кромки: у величины остаётся один
     смысл, как бы её ни показывали. */
  /* Center и введённое число: метка уже не посередине — отсчёт от начала кромки (Bottom / Left) с этим числом. */
  if(mid){var rec=shapeDimEntry(id,'e');delete rec.ref;shapeDimPrune(id,'e');}
  item.distance=!mid&&shapeMiRefIsEnd(id)?Math.max(0,shapeSnapManufacturing16(e.len-d)):shapeSnapManufacturing16(Math.max(0,Math.min(e.len,d)));render();
}
/* Центр выреза задаётся так же, как центр отверстия: расстоянием от выбранной
   стороны. Хранится по-прежнему нижний левый угол — от него считается контур. */
function shapeSetCutoutCenter(i,axis,v){
  var f=sDraft.features[i];if(!f||f.type!=='cutout')return;
  var parsed=fabParseDimStrict(v),g=shapeManufacturingGeometry();
  if(!parsed.ok||!g){alert('Enter a valid distance in inches.');render();return;}
  var pos=shapeCutoutCenterPosition(f,g);if(!pos)return;
  var ref0=axis==='h'?pos.hRef:pos.vRef,ref=shapeRefMeasure(axis,ref0),d=shapeSnapManufacturing16(parsed.v);
  if(!isFinite(d)||d<0){alert('The distance must be zero or greater.');render();return;}
  var dat=shapeRefDatums(g,pos.center[0],pos.center[1]);
  if(axis==='h'){var cx=shapeRefCoord(g,dat,'h',ref,d);f.x=frac64(shapeSnapManufacturing16(cx-inch(f.width)/2));}
  else{var cy=shapeRefCoord(g,dat,'v',ref,d);f.y=frac64(shapeSnapManufacturing16(cy-inch(f.height)/2));}
  if(ref0==='center')shapeDimEntry(f.id,axis).ref=ref;else shapePinRef(f.id,axis,ref);
  render();
}
/* Заготовка отверстия при первом дропе — числа владельца. По горизонтали центр
   встаёт на 3″ от ближнего вертикального края, вертикаль остаётся там, куда
   положили. Пара расходится на 6″, тройка — 6″ по вертикали и 12″ по горизонтали.
   Это только стартовые значения: каждое поле правится в карточке после установки,
   а перенос уже поставленного отверстия заготовку не применяет.
   Диаметр по умолчанию — 1/2″: 3/4″ идёт редко и только под Serenity. */
var SHAPE_HOLE_DROP_INSET=3,SHAPE_HOLE_DROP_SPACING=6,SHAPE_HOLE_DROP_VSPACING=6,SHAPE_HOLE_DROP_HSPACING=12,SHAPE_HOLE_DROP_DIAMETER='1/2';
function shapeStartManufacturingPlacement(type,holeCount){
  if(type!=='hole'&&!hardwareKindIsKnown(type))return;
  var r=shapeDraftResult();
  if(!shapeIsDxfSource(sDraft)&&!r.valid){alert('Fix the Shape geometry before placing a manufacturing item.');return;}
  var count=type==='hole'&&(+holeCount===2||+holeCount===3)?+holeCount:1;
  sManufacturingOpen=true;sManufacturingPlace={type:type,diameter:type==='hole'?SHAPE_HOLE_DROP_DIAMETER:'',holeCount:count,spacing:SHAPE_HOLE_DROP_SPACING,axis:'horizontal',verticalSpacing:SHAPE_HOLE_DROP_VSPACING,horizontalSpacing:SHAPE_HOLE_DROP_HSPACING,horizontalDirection:'right'};sManufacturingSelected=null;sView='production';render();
}
function shapeCancelManufacturingPlacement(){sManufacturingPlace=null;render();}
function shapeMoveManufacturingItem(id){var item=shapeManufacturingItems().find(function(x){return x.id===id;});if(!item)return;sManufacturingPlace={type:item.type,diameter:item.diameter||'',holeCount:shapeHoleCount(item),spacing:shapeHoleSpacing(item),axis:shapeHoleAxis(item),verticalSpacing:shapeHoleTripleVSpacing(item),horizontalSpacing:shapeHoleTripleHSpacing(item),horizontalDirection:shapeHoleTripleDirection(item),moveId:id};sManufacturingSelected=id;render();}
function shapeRemoveManufacturingItem(id){sDraft.manufacturingItems=shapeManufacturingItems().filter(function(x){return x.id!==id;});if(sManufacturingSelected===id)sManufacturingSelected=null;if(sManufacturingPlace&&sManufacturingPlace.moveId===id)sManufacturingPlace=null;render();}
function shapeSetManufacturingField(id,k,v){
  var item=shapeManufacturingItems().find(function(x){return x.id===id;});if(!item)return;
  if(k==='diameter'){var d=fabParseDimStrict(v);item.diameter=String(v);var el=document.getElementById('mi_d_'+id);if(el)el.classList.toggle('bad',!(d.ok&&d.v>=0.5));}
  else item[k]=String(v==null?'':v);
  refreshShapeEditor();
}
/* ---------- Модель фурнитуры ----------
   Владелец: «у него есть заготовленные шаблоны петель, он видит например
   Vienna 180 и использует тот шаблон». Поэтому метка несёт название модели,
   а не размеры выреза: размеры знает шаблон в руках человека.
   `__custom` = модели нет в справочнике, имя вписывается руками. */
const SHAPE_MI_CUSTOM_MODEL='__custom';
function shapeFabDimManual(id,axis){var m=(sDraft&&sDraft.drawingLayout)||{},k=id+':'+axis,l=m[k+'|line'],n=m[k];return shapeDimOffset(sDraft,id,axis)!==0||shapeDimHidden(sDraft,id,axis)||!!(l&&(l.dx||l.dy))||!!(n&&(n.hide===true||n.dx||n.dy));}
function shapeFabDimEdit(id,axis,nudge){
  var out={nudge:nudge},g=sDraft&&shapeManufacturingGeometry();if(!g)return out;
  var it=shapeManufacturingItemById(id),put=function(v,fn){out.value=shapeFrac16(v);out.apply=fn;};
  if(it&&it.type==='hole'){var p=shapeManufacturingHolePosition(it,g);if(p&&(axis==='h'||axis==='v'))put(axis==='h'?p.hDistance:p.vDistance,function(v){shapeSetManufacturingHoleDistance(id,axis,v);});
    else if(axis==='c')put(shapeHoleSpacing(it),function(v){shapeSetHoleSpacing(id,v);});
    else if(axis==='cv'||axis==='ch')put(axis==='cv'?shapeHoleTripleVSpacing(it):shapeHoleTripleHSpacing(it),function(v){shapeSetHoleTripleSpacing(id,axis==='cv'?'v':'h',v);});
    return out;}
  if(it&&axis==='e'){
    var len=0,run=1;
    if(it.edgeId&&shapeIsDxfSource(sDraft)&&typeof shapeProdDxfEdgeById==='function'){var de=shapeProdDxfEdgeById(it.edgeId),me=de&&shapeProdDxfMiEdge(de);len=de?de.length:0;run=me?shapeMiRun(it,me):1;}
    else{var ed=shapeMiEdgeDefs(it,g)[it.edge];if(ed){len=ed.len;run=shapeMiRun(it,ed);}}
    if(len)put(shapeMiShownDistance(it,len,run),function(v){shapeSetManufacturingDistance(id,v);});
    return out;}
  var i=(sDraft.features||[]).findIndex(function(f){return f&&f.id===id;}),f=sDraft.features[i];
  if(f&&f.type==='cutout'&&(axis==='h'||axis==='v')){var cp=shapeCutoutCenterPosition(f,g);if(cp)put(axis==='h'?cp.hDistance:cp.vDistance,function(v){shapeSetCutoutCenter(i,axis,v);});}
  else if(f&&shapeIsPointMark(f)&&(axis==='h'||axis==='v')){var sp=shapeStampPosition(f,g);if(sp)put(axis==='h'?sp.hDistance:sp.vDistance,function(v){shapeSetPointAnnotationDistance(i,axis,v,f.type==='stamp'?'Stamp':'Sandblast');});}
  return out;
}
/* R радиуса и Ø отверстия — тоже число в меню своей подписи. */
function shapeRegisterLabelEdits(){
  if(!sDraft)return;
  (sDraft.features||[]).forEach(function(f,i){if(f&&f.type==='radius'&&f.vertexId)SHAPE_LAYOUT_EDIT['radius:R:'+f.vertexId]={value:String(f.radius||''),apply:function(v){var r=fabParseDimStrict(v);if(!r.ok||!(r.v>0)){alert('Enter a radius greater than zero.');refreshShapeEditor();return;}f.radius=v;render();}};});
  /* CUTOUT 10 × 10: «ширина x высота» (одно число — квадрат); центр окна остаётся на месте. */
  (sDraft.features||[]).forEach(function(f,i){if(!f||f.type!=='cutout')return;SHAPE_LAYOUT_EDIT['cut:'+f.id]={value:String(f.width||'')+' x '+String(f.height||''),apply:function(v){
    var p=String(v||'').split(/\s*[x×X*]\s*/),w=fabParseDimStrict(p[0]),h=fabParseDimStrict(p.length>1?p[1]:p[0]);
    if(!w.ok||!h.ok||!(w.v>0)||!(h.v>0)){alert('Enter width x height in inches.');refreshShapeEditor();return;}
    var cx=inch(f.x)+inch(f.width)/2,cy=inch(f.y)+inch(f.height)/2,W=shapeSnapManufacturing16(w.v),H=shapeSnapManufacturing16(h.v);
    f.width=frac64(W);f.height=frac64(H);f.x=frac64(shapeSnapManufacturing16(cx-W/2));f.y=frac64(shapeSnapManufacturing16(cy-H/2));render();}};});
  shapeManufacturingItems().forEach(function(it){if(it.type==='hole')SHAPE_LAYOUT_EDIT['feat:'+it.id+':dia']={value:String(it.diameter||''),apply:function(v){var r=fabParseDimStrict(v);if(!r.ok||!(r.v>0)){alert('Enter a diameter greater than zero.');refreshShapeEditor();return;}shapeSetManufacturingField(it.id,'diameter',v);render();}};});
}
function shapeManufacturingItemById(id){return shapeManufacturingItems().find(function(x){return x.id===id;})||null;}
function shapeSetManufacturingModel(id,value){
  var item=shapeManufacturingItemById(id);if(!item||item.type==='hole')return;
  if(value===SHAPE_MI_CUSTOM_MODEL){sManufacturingCustomId=id;item.modelId='';delete item.cut;render();return;}
  sManufacturingCustomId=null;
  if(!value){item.modelId='';item.model='';delete item.cut;render();return;}
  var row=hardwareModelById(value);
  if(!row){alert('This hardware model is no longer in the catalog.');render();return;}
  /* Имя кладётся снимком рядом с id: справочник переименуют, а принятый
     заказ обязан показывать то, что заказывали. */
  shapeHwApplyModel(item,row);shapeHwSnapCorner(item);render();
}
function shapeSetManufacturingModelText(id,value){
  var item=shapeManufacturingItemById(id);if(!item||item.type==='hole')return;
  item.modelId='';delete item.cut;item.model=String(value==null?'':value).trim().slice(0,60);
  /* refreshShapeEditor, а не render: иначе поле теряет фокус на каждой букве. */
  refreshShapeEditor();
}
function shapeManufacturingModelIsCustom(item){return hardwareItemIsCustomModel(item)||sManufacturingCustomId===(item&&item.id);}
function shapeDxfPreviewTransform(source){
  source=shapeNormalizeSource(source);var P=source.preview.points||[];if(P.length<3)return null;
  var b=fabEdgeBounds(P),W=Math.max(.001,b.maxX-b.minX),H=Math.max(.001,b.maxY-b.minY),vw=760,vh=390,padL=88,padR=88,padT=62,padB=72;
  var sc=Math.min((vw-padL-padR)/W,(vh-padT-padB)/H),dw=W*sc,dh=H*sc,x0=padL+(vw-padL-padR-dw)/2,y0=padT+(vh-padT-padB-dh)/2;
  return {P:P,b:b,W:W,H:H,vw:vw,vh:vh,sc:sc,dw:dw,dh:dh,x0:x0,y0:y0,X:function(x){return x0+(x-b.minX)*sc;},Y:function(y){return y0+dh-(y-b.minY)*sc;}};
}
/* Что стоит на стекле поверх чертежа (настоящие точки): фурнитура кромок,
   отверстия и размерные линии отверстий, вырезов и штампов. Уходы, углы и
   подписи скошенной фигуры их обходят. */
function shapeSheetBusy(P){
  if(!sDraft||!P||P.length<3)return null;
  var g={P:P,b:fabEdgeBounds(P)},busy={marks:[],holes:[]};
  shapeManufacturingItems().forEach(function(item){
    if(item.type==='hole'){if(shapeManufacturingHolePosition(item,g))busy.holes=busy.holes.concat(shapeHoleCenters(item).map(function(c){return {at:c,d:inch(item.diameter)||.75};}));return;}
    var pt=shapeManufacturingEdgePoint(item,g);if(pt)busy.marks.push([pt.x,pt.y]);
  });
  /* Размеры меток, как они встанут: накладка проходит вхолостую и отдаёт их. */
  busy.dims=function(F,points){
    var T=Object.assign({},F,{P:points,collect:[]});
    shapeManufacturingMarkersSvg(null,T);shapeCutoutDimsSvg(T);shapeAnnotationDimsSvg(T);if(!T.lite||T.unit)shapeMuntinBarsSvg(T);
    return T.collect;
  };
  busy.bars=function(F,points){return shapeMuntinBoxes(Object.assign({},F,{P:points,b:fabEdgeBounds(points)}));};
  return busy;
}
/* Накладка меток считается ТЕМ ЖЕ полем, что и сам чертёж. На печатном листе
   поля канвы урезаны, и без общего расчёта метки уезжали за контур. */
function shapeDrawnPreviewTransform(result,extra){
  if(!result||!result.valid||!(result.points||[]).length)return null;
  var P=(extra&&extra.lite&&extra.lite.points)||result.points,F=shapeProductionDrawingFrame(result,Object.assign({busy:shapeSheetBusy(P)},shapeMetricProductionOptions(result),extra||{}));
  F.P=P;F.lite=!!(extra&&extra.lite);F.unit=!F.lite||extra.lite.index==='dxf';return F;
}
function shapePlaceManufacturingFromEvent(ev,svg){
  if(!sManufacturingPlace)return;
  var external=shapeIsDxfSource(sDraft),r=shapeDraftResult(),T=external?(typeof shapeProdDxfTransform==='function'?shapeProdDxfTransform():shapeDxfPreviewTransform(sDraft.source)):shapeDrawnPreviewTransform(r);if(!T)return;
  if(ev.target&&ev.target.closest&&ev.target.closest('.frit-pattern-sample'))return;
  /* Invert the actual SVG transform: pattern samples extend its viewBox and
     the preview may also have letterboxing. Neither changes glass coordinates. */
  var point=svg.createSVGPoint(),matrix=svg.getScreenCTM();if(!matrix)return;
  point.x=ev.clientX;point.y=ev.clientY;point=point.matrixTransform(matrix.inverse());
  var glass=shapeInv(T,[point.x,point.y]),x=glass[0],y=glass[1],gm=external?null:shapeManufacturingGeometry(),g={P:T.P,b:T.b,V:gm&&gm.V,ids:gm&&gm.ids};x=shapeSnapManufacturing16(x);y=shapeSnapManufacturing16(y);
  var type=sManufacturingPlace.type,data={};
  if(type==='hole'){
    if(!fabPointInPoly([x,y],T.P)){alert('Place the hole inside the glass contour.');return;}data.x=x;data.y=y;data.diameter=sManufacturingPlace.diameter||SHAPE_HOLE_DROP_DIAMETER;
    /* Ближняя сторона считается по самим кромкам, а не по середине габарита:
       у скошенной детали середина габарита стоит не там, где середина стекла,
       и отверстие у наклонного края получало привязку к дальней стороне. */
    var dropDat=shapeRefDatums(g,x,y);
    data.hRef=(x-dropDat.left)<=(dropDat.right-x)?'left':'right';data.vRef=(y-dropDat.bottom)<=(dropDat.top-y)?'bottom':'top';
    /* Горизонталь новой установки берётся из заготовки, а не из точки клика:
       отверстия сажают на стандартный отступ от края, а по высоте — по месту.
       Если на этой форме отступ уводит центр за контур, остаётся точка дропа. */
    if(!sManufacturingPlace.moveId){
      var inset=shapeSnapManufacturing16(data.hRef==='right'?dropDat.right-SHAPE_HOLE_DROP_INSET:dropDat.left+SHAPE_HOLE_DROP_INSET);
      if(fabPointInPoly([inset,data.y],T.P))data.x=inset;
    }
    if(+sManufacturingPlace.holeCount===2){data.count=2;data.spacing=isFinite(+sManufacturingPlace.spacing)?+sManufacturingPlace.spacing:SHAPE_HOLE_DROP_SPACING;data.axis=sManufacturingPlace.axis==='vertical'?'vertical':'horizontal';var pairProblem=shapeHolePairProblem(data,g);if(pairProblem&&data.axis==='horizontal'){data.axis='vertical';pairProblem=shapeHolePairProblem(data,g);}if(pairProblem){alert(pairProblem);return;}}
    else if(+sManufacturingPlace.holeCount===3){data.count=3;data.verticalSpacing=isFinite(+sManufacturingPlace.verticalSpacing)?+sManufacturingPlace.verticalSpacing:SHAPE_HOLE_DROP_VSPACING;data.horizontalSpacing=isFinite(+sManufacturingPlace.horizontalSpacing)?+sManufacturingPlace.horizontalSpacing:SHAPE_HOLE_DROP_HSPACING;data.horizontalDirection=sManufacturingPlace.horizontalDirection==='left'?'left':'right';var tripleProblem=shapeHolePairProblem(data,g);if(tripleProblem&&data.horizontalDirection==='right'){data.horizontalDirection='left';tripleProblem=shapeHolePairProblem(data,g);}if(tripleProblem){alert(tripleProblem);return;}}
  }else{
    var snap=shapeNearestManufacturingEdge(x,y,g);if(!snap){alert('No valid glass edge is available for this item.');return;}
    data.edge=snap.edge;data.distance=snap.distance;if(snap.cutoutId)data.cutoutId=snap.cutoutId;if(snap.onEdge)data.onEdge=snap.onEdge;
  }
  if(sManufacturingPlace.moveId){var moving=shapeManufacturingItems().find(function(v){return v.id===sManufacturingPlace.moveId;});if(moving){if(type==='hole'){moving.x=data.x;moving.y=data.y;}else{moving.edge=data.edge;moving.distance=data.distance;if(data.cutoutId)moving.cutoutId=data.cutoutId;else delete moving.cutoutId;var had=!!moving.onEdge;if(data.onEdge)moving.onEdge=data.onEdge;else delete moving.onEdge;shapeMiEdgeRef(moving,had);}}}
  else{var raw={id:shapeNewEntityId('mi-'),type:type,note:''};Object.keys(data).forEach(function(k){raw[k]=data[k];});var item=shapeNormalizeManufacturingItem(raw);
    /* Модель, выбранная в библиотеке: имя и вырез снимком; угловой вырез садится в угол. */
    var libRow=sManufacturingPlace.modelId&&hardwareModelById(sManufacturingPlace.modelId);if(libRow){shapeHwApplyModel(item,libRow);item=shapeNormalizeManufacturingItem(item);}
    shapeManufacturingItems().push(item);shapeHwSnapCorner(item);shapeMiEdgeRef(item);if(libRow)sHwLib=null;}
  if(!sManufacturingPlace.moveId)sMarksTop='';sManufacturingSelected=sManufacturingPlace.moveId||item&&item.id||null;sShapeFocusCard=sManufacturingSelected;sManufacturingPlace=null;render();
}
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
  if(t&&t.closest&&t.closest('.shape-dim-menu,.shape-mi-prod-dims,.shape-dim-ghost,.shape-dim-controls,.shape-inch-primary-movable,.shape-layout-item,.shape-hidden-layout'))return;
  sDimEdit=null;sMetricDimEdit=null;sLayoutEdit=null;render();
});
function shapeDimArrowDefs(){
  /* Наконечник — графит размеров (SHAPE_DIM_INK), размер как у прежних красных при линии 1,8 (владелец 11.12.2026: «как красные
     по размеру, а не сменить тип»); в единицах листа — один и тот же у любой толщины линии. */
  return `<defs><marker id='shapeMiDimArrow' viewBox='0 0 8 8' refX='8' refY='4' markerUnits='userSpaceOnUse' markerWidth='9' markerHeight='9' orient='auto-start-reverse'><path d='M0,0 L8,4 L0,8 Z' fill='${SHAPE_DIM_INK}'/></marker></defs>`;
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
  var btns=[{t:'−',a:shapeNudgeDim,v:-1},{t:'+',a:shapeNudgeDim,v:1}].concat(hidden?[]:[{t:'↻',a:shapeTurnDim,v:null}],[{t:hidden?'show':'hide',a:shapeToggleDimHide,v:null}]);
  var w=[24,24].concat(hidden?[]:[26],[hidden?46:38]);
  if(by!=null)[['edge','',40],['↔','h',26],['↕','v',26]].forEach(function(b){btns.push({t:b[0],by:b[1]});w.push(b[2]);});
  var total=w.reduce(function(n,x){return n+x;},0),h=20,x0=cx-total/2,run=0;
  /* Клик по самой панели дальше не идёт: она лежит ВНУТРИ группы метки, а у той
     свой обработчик — он сбрасывал выбор, и панель закрывалась от попадания по
     собственному фону. */
  return `<g class='shape-dim-menu' data-menu-key='dim:${esc(String(id??''))}:${esc(String(axis??''))}' ${onAct('click',actStop,EVENT)}><rect x='${x0-4}' y='${cy-h/2-4}' width='${total+8}' height='${h+8}' rx='7'/>${btns.map(function(b,i){
    var bx=x0+run;run+=w[i];
    var call=b.by!=null?onActStop('click',shapeSetDimBy,String(id??''),b.by):b.v==null?onActStop('click',b.a,String(id??''),String(axis??'')):onActStop('click',b.a,String(id??''),String(axis??''),b.v);
    return `<g class='shape-dim-btn${b.by!=null&&b.by===by?' on':''}' ${call}><rect x='${bx}' y='${cy-h/2}' width='${w[i]}' height='${h}' rx='4'/><text x='${bx+w[i]/2}' y='${cy+4}' text-anchor='middle'>${b.t}</text></g>`;
  }).join('')}</g>`;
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
  var old=String(id).indexOf('mm:')!==0&&sDraft&&sDraft.dims&&sDraft.dims[did]&&sDraft.dims[did][axis];
  if(!old||!(+old.off||old.hide===true||+old.turn)){SHAPE_MB_SEEN[id]=null;return none;}
  var num={},line={},sh=Math.round(+old.off||0)*SHAPE_DIM_STEP*(dir||1),vert=vertical!=null?vertical:axis!=='h';
  if(sh){if(!vert)line.dy=sh;else line.dx=sh;}
  if(old.hide===true)num.hide=true;if(+old.turn)num.turn=+old.turn;
  SHAPE_MB_SEEN[id]={axis:axis,num:num,line:line,dims:did};
  return {num:Object.keys(num).length?num:null,line:Object.keys(line).length?line:null};
}
function shapeMbAdopt(key){
  var id=String(key).replace(/\|line$/,''),seen=SHAPE_MB_SEEN[id];if(!seen||!sDraft)return;
  var m=shapeLayoutMap();
  if(!m[id]&&Object.keys(seen.num).length)m[id]=Object.assign({},seen.num);
  if(!m[id+'|line']&&Object.keys(seen.line).length)m[id+'|line']=Object.assign({},seen.line);
  var did=seen.dims||id,d=sDraft.dims&&sDraft.dims[did];
  if(d&&d[seen.axis]){var r=d[seen.axis];delete r.off;delete r.hide;delete r.turn;if(!Object.keys(r).length)delete d[seen.axis];if(!Object.keys(d).length)delete sDraft.dims[did];}
  SHAPE_MB_SEEN[id]=null;
}
/* c = {lines — линия размера с засечками, a, b — её концы вдоль, pos — место поперёк, dir 'h' / 'v', text {svg, x, y} — число и
   его середина, from — точка линии для выноски}. */
function shapeMbDimItem(o,key,c){
  var lg=shapeMbLegacy(key,o.axis,o.dir,o.fabDims,o.vertical!=null?!!o.vertical:undefined),m=(sDraft&&sDraft.drawingLayout)||{},lk=key+'|line',t=c.text||{svg:'',x:0,y:0},layout={},vw=o.T&&o.T.vw,vh=o.T&&o.T.vh;
  /* Линия и число не уходят за лист: иначе их не достать мышью, а Reset — в их меню. */
  /* m — запас от края: у линии 12 px, у числа 28 — чтобы на листе было всё число, а не его половина (аудит 10.12.2026). */
  var lim=function(r,x,y,m){if(!r||!(vw>24&&vh>24)||o.turn)return r;m=m||12;var dx=+r.dx||0,dy=+r.dy||0,ex=Math.max(m-x,Math.min(vw-m-x,dx)),ey=Math.max(m-y,Math.min(vh-m-y,dy));return ex===dx&&ey===dy?r:Object.assign({},r,{dx:ex,dy:ey});};
  var line=lim(m[lk]||lg.line,c.dir==='h'?(c.a+c.b)/2:c.pos,c.dir==='h'?c.pos:(c.a+c.b)/2),lx=line&&+line.dx||0,ly=line&&+line.dy||0;
  layout[lk]=line;layout[key]=lim(m[key]||lg.num,t.x+lx,t.y+ly,28);
  var opts={layout:layout,interactive:!!shapeDimUi,layoutSelected:shapeDimUi&&sLayoutEdit?sLayoutEdit.key:null,vw:o.T&&o.T.vw};
  /* Цепочка вдоль косой кромки (o.turn): линия и число — в повёрнутых осях, тянутся вдоль и поперёк самой кромки; меню
     встаёт прямо (shapeMenusOnTop). */
  var wrap=function(svg,cls){if(svg&&o.turn)svg=`<g transform='translate(${o.turn.x} ${o.turn.y}) rotate(${o.turn.ang})'>${svg}</g>`;return svg?`<g class='${cls||'shape-mi-prod-dims'+(o.cls?' '+o.cls:'')}' data-mb-dim='${esc(key)}'>${svg}</g>`:'';};
  var label=`<g class='shape-mb-num'>${t.svg}</g>`,hid=shapeAnnDimHidden(opts,key);
  /* Скрытый — только кружок «+» в редакторе, на печати ничего; размером он не считается. */
  if(hid){if(o.fabDims&&!o.selected&&!(sLayoutEdit&&sLayoutEdit.key===hid))return '';return wrap(shapeAnnItem(opts,hid,label,t.x,t.y),'shape-mb-hidden');}
  return wrap(shapeAnnLineItem(opts,key,c.lines+shapeAnnItem(opts,key,label,t.x,t.y,{from:c.from,axis:'dim',vw:opts.vw,shift:c.dir==='h'?[0,ly]:[lx,0]}),c.a,c.b,c.pos,c.dir));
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
  var vertical=o.vertical!=null?!!o.vertical:o.axis!=='h',free=!!o.free||fab,fkey=free?(shapeMbMm(o.T)?'mm:':'')+o.id+(fab?':'+o.axis:''):'',hidden=!free&&shapeDimHidden(sDraft,o.id,o.axis);
  if(fab){o=Object.assign({},o,{fabDims:o.id});SHAPE_LAYOUT_EDIT[fkey]=shapeFabDimEdit(o.id,o.axis,{vertical:vertical,dir:o.dir||1});
    /* Фурнитура на скосе: «вдоль кромки / ↔ / ↕» (владелец 02.12.2026) — те же кнопки в меню числа. */
    if(o.by!=null)SHAPE_LAYOUT_EDIT[fkey].extra=[['edge',''],['↔','h'],['↕','v']].map(function(b){return [b[0],[shapeSetDimBy,String(o.id),b[1]],b[0]==='edge'?40:26,b[1]===o.by];});}
  var pos=o.pos+(free?0:o.dir*shapeDimChainShift(o));
  var active=shapeDimUi&&shapeDimIsActive(o.id,o.axis);
  var pick=`${onActStop('click',shapeSelectDim,String(o.id??''),String(o.axis??''))}`;
  var turn=o.turn,rad=turn?turn.ang*Math.PI/180:0,at=function(x,y){return turn?[turn.x+x*Math.cos(rad)-y*Math.sin(rad),turn.y+x*Math.sin(rad)+y*Math.cos(rad)]:[x,y];};
  if(hidden){
    /* След скрытого размера. Видно только когда элемент выбран — иначе лист
       остаётся чистым, ради чего размер и убирали. На печати следа нет вообще. */
    if(!o.selected||!shapeDimUi)return '';
    var ghost=at(vertical?pos:(o.a[0]+o.b[0])/2,vertical?(o.a[1]+o.b[1])/2:pos),gx=ghost[0],gy=ghost[1];
    return `<g class='shape-dim-ghost${o.cls?' '+o.cls:''}' ${pick}><circle cx='${gx}' cy='${gy}' r='7'/><text x='${gx}' y='${gy+3.5}' text-anchor='middle'>+</text></g>`+
      (active?shapeDimMenuSvg(o.id,o.axis,shapeDimMenuX(gx,o.T,o.by),gy+(vertical?0:22),o.by):'');
  }
  /* На скошенной фигуре место числа выбирает план листа (shapeSlopeChainSpot). */
  if(o.T&&o.T.collect){o.T.collect.push(Object.assign({},o,{vertical:vertical,T:{metric:o.T.metric||o.T.inchMark}}));return '';}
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
  var dturn=free?0:+((sDraft&&sDraft.dims&&sDraft.dims[o.id]&&sDraft.dims[o.id][o.axis])||{}).turn||0,tw=text.length*F18*.6,tc=null,
      spin=function(svg,cx,cy){tc={svg:svg,x:cx,y:cy};return dturn?`<g transform='rotate(${dturn} ${cx} ${cy})'>${svg}</g>`:svg;};
  var TICK=5,trimA=+o.trimA||0,trimB=+o.trimB||0;
  if(!vertical){
    var mid=(o.mid!=null?o.mid:(o.a[0]+o.b[0])/2)+spot.d,lift=+o.lift||0,sx=o.b[0]>=o.a[0]?1:-1,ax=o.a[0],bx=o.b[0],ty=pos+(side>0?Math.max(19,lift+15):-Math.max(11,lift+3));
    if(Math.abs(bx-ax)>trimA+trimB+6){ax+=sx*trimA;bx-=sx*trimB;}
    var hLines=`<line x1='${ax}' y1='${pos}' x2='${bx}' y2='${pos}' marker-start='url(#shapeMiDimArrow)' marker-end='url(#shapeMiDimArrow)'/>
      <line class='shape-dim-tick' x1='${ax}' y1='${pos-TICK}' x2='${ax}' y2='${pos+TICK}'/>
      <line class='shape-dim-tick' x1='${bx}' y1='${pos-TICK}' x2='${bx}' y2='${pos+TICK}'/>
      <line class='shape-dim-hit' x1='${ax}' y1='${pos}' x2='${bx}' y2='${pos}'/>
      `;
    body=`${hLines}${o.upright?spin(`<text x='${mid+6}' y='${pos-12}' text-anchor='start' transform='rotate(-90 ${mid+6} ${pos-12})${shapeUpright(text,tilt,mid+6+tw/2,pos-12-F18*.35)}'>${text}</text>`,mid+6-F18*.35,pos-12-tw/2):spin(`<text x='${mid}' y='${ty}' text-anchor='middle'${fs}>${text}</text>`,mid,ty-F18*.35)}`;
    /* Панель — за числом, не на нём: над числом над линией, под числом под линией (аудит 08.12.2026: размер отверстия). */
    menuX=mid;menuY=side>0?ty+22:ty-31;
    if(free){
      var hwit=o.witness?[o.a,o.b].map(function(p){return `<line class='shape-dim-tick' x1='${p[0]}' y1='${p[1]+o.dir*6}' x2='${p[0]}' y2='${pos}'/>`;}).join(''):'';
      return shapeMbDimItem(o,fkey,{lines:hwit+hLines,a:ax,b:bx,pos:pos,dir:'h',text:tc,from:[mid,pos]});
    }
  }else{
    var midY=(o.mid!=null?o.mid:(o.a[1]+o.b[1])/2)+spot.d,tx=pos+(side>0?19:-19),sy=o.b[1]>=o.a[1]?1:-1,ay=o.a[1],by=o.b[1];
    if(Math.abs(by-ay)>trimA+trimB+6){ay+=sy*trimA;by-=sy*trimB;}
    var vLines=`<line x1='${pos}' y1='${ay}' x2='${pos}' y2='${by}' marker-start='url(#shapeMiDimArrow)' marker-end='url(#shapeMiDimArrow)'/>
      <line class='shape-dim-tick' x1='${pos-TICK}' y1='${ay}' x2='${pos+TICK}' y2='${ay}'/>
      <line class='shape-dim-tick' x1='${pos-TICK}' y1='${by}' x2='${pos+TICK}' y2='${by}'/>
      <line class='shape-dim-hit' x1='${pos}' y1='${ay}' x2='${pos}' y2='${by}'/>
      `;
    body=`${vLines}${spot.flat?spin(`<text x='${pos+(side>0?8:-8)}' y='${midY+6}' text-anchor='${side>0?'start':'end'}'${fs}>${text}</text>`,pos+(side>0?8+tw/2:-8-tw/2),midY+6-F18*.35):spin(`<text x='${tx}' y='${midY}' text-anchor='middle'${fs} transform='rotate(-90 ${tx} ${midY})${shapeUpright(text,tilt,tx,midY-F18*.35)}'>${text}</text>`,tx-F18*.35,midY)}`;
    /* Панель — под числом и от стекла наружу, а не на числе: после ↻ видно, как оно повернулось. */
    menuX=(spot.flat?pos+(side>0?8+tw/2:-8-tw/2):tx)+(side>0?46:-46);menuY=midY+(spot.flat?6:tw/2)+24;
    if(free){
      var wit=o.witness?[o.a,o.b].map(function(p){return `<line class='shape-dim-tick' x1='${p[0]+o.dir*6}' y1='${p[1]}' x2='${pos}' y2='${p[1]}'/>`;}).join(''):'';
      return shapeMbDimItem(o,fkey,{lines:wit+vLines,a:ay,b:by,pos:pos,dir:'v',text:tc,from:[pos,midY]});
    }
  }
  /* Панель с выбором шире обычной: у прямого размера она встаёт мимо числа. */
  if(o.by&&vertical){menuX=pos;menuY=Math.max(o.a[1],o.b[1])+26;}
  else if(o.by&&!(o.side>0))menuY=Math.max(16,pos-44);
  /* Выносные от кромки до цепочки: без них не видно, от какого угла мерить. */
  if(o.witness)body=[o.a,o.b].map(function(p){return vertical?`<line class='shape-dim-tick' x1='${p[0]+o.dir*6}' y1='${p[1]}' x2='${pos}' y2='${p[1]}'/>`:`<line class='shape-dim-tick' x1='${p[0]}' y1='${p[1]+o.dir*6}' x2='${p[0]}' y2='${pos}'/>`;}).join('')+body;
  if(turn){
    body=`<g transform='translate(${turn.x} ${turn.y}) rotate(${turn.ang})'>${body}</g>`;
    var menuAt=at(menuX,pos+o.dir*62);menuX=menuAt[0];menuY=menuAt[1];
  }
  return `<g class='shape-mi-prod-dims${active?' active':''}${o.cls?' '+o.cls:''}' ${pick}>${body}</g>`+(active?shapeDimMenuSvg(o.id,o.axis,shapeDimMenuX(menuX,o.T,o.by),menuY,o.by):'');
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
  var x=o.at[0],y=o.at[1],trim=o.trim||[0,0],ch=10.8,hw=o.hText.length*ch,vw=o.vText.length*ch,room=Math.abs(x-o.h),span=Math.abs(y-o.v),toward=o.right?1:-1,lane=+o.lane||0;
  /* Отверстия одного ряда с отсчётом от одной кромки: второе и дальше — своей строкой, иначе «10 30» читается цепочкой. */
  var row=+o.row||0;
  var h={id:o.id,axis:'h',a:[o.h,y],b:[x,y],pos:y+(o.top?1:-1)*row*26,dir:o.top?1:-1,side:o.top?1:-1,trimB:row?0:trim[0],witness:!!row,text:o.hText,selected:o.selected,T:o.T};
  /* У выреза (half — полширины на листе) — за ним. */
  if(room<hw+8){h.mid=o.half?x-toward*(o.half+8+hw/2):o.h-toward*(8+hw/2);h.lift=o.rad!=null?o.rad:trim[1];}
  var v={id:o.id,axis:'v',vertical:true,a:[o.h,o.v],b:[x,y],pos:x-toward*shapeHoleLaneShift(lane,room),dir:lane?-toward:toward,side:toward,trimB:lane?0:trim[1],text:o.vText,selected:o.selected,T:o.T,witness:!!lane};
  if(lane){v.side=-toward;v.a=[x,o.v];}
  else if(span<vw+6){v.flat=true;if(room<vw+16)v.side=-toward;}
  else if(room<30)v.side=-toward;
  return shapeDimChainSvg(h)+shapeDimChainSvg(v);
}
function shapeHoleRows(T,g){
  var rows=shapeManufacturingItems().map(function(item){
    var pos=item.type==='hole'&&!shapeFabDimManual(item.id,'h')&&shapeManufacturingHolePosition(item,g);
    return pos&&{id:item.id,y:shapeAt(T,[item.x,item.y])[1],ref:pos.hRef+pos.vRef+pos.hDatum,d:pos.hDistance};
  }).filter(Boolean).sort(function(a,b){return a.d-b.d;}),out={};
  rows.forEach(function(r,i){out[r.id]=rows.slice(0,i).filter(function(q){return q.ref===r.ref&&Math.abs(q.y-r.y)<20;}).length;});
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
    return pos&&{id:item.id,x:shapeAt(T,[item.x,item.y])[0],ref:pos.vRef+pos.hRef,d:pos.vDistance};
  }).filter(Boolean).sort(function(a,b){return a.d-b.d;}),out={};
  rows.forEach(function(r,i){out[r.id]=rows.slice(0,i).filter(function(q){return q.ref===r.ref&&Math.abs(q.x-r.x)<24;}).length;});
  return out;
}

/* Внутренний C-C идёт ПРЯМО от центра к центру: линия сама и есть измеряемое
   расстояние, поэтому выносные линии ей не нужны. Между центрами ничего нет,
   стрелки упираются точно в окружности. Сдвинуть линию с ряда, если она мешает,
   по-прежнему можно кнопками − / +. */
function shapeHoleInternalDimsSvg(item,centerPx,T,selected,sideRight,sideTop){
  var count=shapeHoleCount(item);if(count===1||centerPx.length<count)return '';
  /* C-C — от центра до центра (11.12.2026): круг без заливки, линия видна внутри. */
  var r=0;
  if(count===2){
    var vertical=shapeHoleAxis(item)==='vertical',dir=vertical?(sideRight?-1:1):(sideTop?1:-1),a=centerPx[0],b=centerPx[1];
    return `<g class='shape-hole-pair-dim'>${shapeDimChainSvg({id:item.id,axis:'c',vertical:vertical,a:a,b:b,pos:vertical?a[0]:a[1],dir:dir,side:dir,trimA:r,trimB:r,text:shapeDrawingDim16(shapeHoleSpacing(item)),selected:selected,T:T})}</g>`;
  }
  /* Цифра вертикального C-C уходит в сторону ОТ базовой кромки — там же по ряду
     отверстия идёт размер положения, и две цифры садились друг на друга. */
  var lower=centerPx[0],upper=centerPx[1],third=centerPx[2],vDir=sideRight?-1:1,hDir=sideTop?1:-1;
  var verticalDim=shapeDimChainSvg({id:item.id,axis:'cv',vertical:true,a:lower,b:upper,pos:lower[0],dir:vDir,side:vDir,trimA:r,trimB:r,text:shapeDrawingDim16(shapeHoleTripleVSpacing(item)),selected:selected,T:T});
  var horizontalDim=shapeDimChainSvg({id:item.id,axis:'ch',vertical:false,a:upper,b:third,pos:upper[1],dir:hDir,side:hDir,trimA:r,trimB:r,text:shapeDrawingDim16(shapeHoleTripleHSpacing(item)),selected:selected,T:T});
  return `<g class='shape-hole-pair-dim'>${verticalDim}${horizontalDim}</g>`;
}

/* Место метки на чертеже: на краю выреза — вместе с вырезом. */
function shapeMarkAt(T,pt){
  var f=pt.edge&&pt.edge.cutout,c=f&&{x:inch(f.x),y:inch(f.y),width:inch(f.width),height:inch(f.height)};
  return c&&isFinite(c.x+c.y+c.width+c.height)?shapeCutoutAt(T,c):function(p){return shapeAt(T,p);};
}
/* Угол с радиусом: размер фурнитуры — от угла стекла без радиуса, а этой точки на стекле нет. Соседняя кромка продолжается до
   неё и до линии размера тонким пунктиром (как на эскизе владельца 11.12.2026). Угол настоящий — ничего не рисуется.
   c — угол в дюймах; vertical — размер вертикальный (кромка слева / справа), to — где стоит линия размера (px). Линию размера
   отвели мышью — пунктир идёт до неё. */
function shapeMiCornerExtSvg(item,g,c,vertical,to,AT){
  if(!g||!g.V||!c||!(g.P||[]).length||fabPointPolyDistance(c,g.P)<1e-4)return '';
  var k=g.V.findIndex(function(q){return Math.abs(q[0]-c[0])<1e-6&&Math.abs(q[1]-c[1])<1e-6;});if(k<0)return '';
  /* Соседняя кромка — та, что идёт поперёк размера; её прямой кусок кончается там, где начинается радиус. */
  var nb=[g.V[(k-1+g.V.length)%g.V.length],g.V[(k+1)%g.V.length]].map(function(q){var dx=q[0]-c[0],dy=q[1]-c[1],L=Math.hypot(dx,dy)||1;return [dx/L,dy/L];});
  var u=nb.sort(function(a,b){return Math.abs(vertical?b[0]:b[1])-Math.abs(vertical?a[0]:a[1]);})[0],t=Infinity;
  g.P.forEach(function(q){var wx=q[0]-c[0],wy=q[1]-c[1],along=wx*u[0]+wy*u[1],off=Math.abs(wx*u[1]-wy*u[0]);if(along>1e-6&&off<1e-5&&along<t)t=along;});
  if(!isFinite(t))return '';
  var A=AT([c[0]+u[0]*t,c[1]+u[1]*t]),C=AT(c),rec=((sDraft&&sDraft.drawingLayout)||{})[item.id+':e|line']||{},end=to+(vertical?+rec.dx||0:+rec.dy||0);
  var B=vertical?[end,C[1]]:[C[0],end];
  return `<line class='shape-mi-corner-ext' x1='${A[0]}' y1='${A[1]}' x2='${B[0]}' y2='${B[1]}'/>`;
}
/* Размеры выреза метки на чертеже (владелец 11.12.2026: «кнопку — показать размеры, а не название шаблона»): ширина вдоль
   кромки и глубина — размерами в осях выреза (на косой кромке — вдоль неё), тянутся мышью и прячутся, как остальные
   размеры Fabrication (ключи id:sw, id:sd); R дуг и Ø отверстий — подписью с выноской (ключи hws:id:r…, hws:id:h…). */
function shapeMiSizesSvg(item,g,T,AT,selected,lay){
  var sz=typeof shapeHwCutSizes==='function'?shapeHwCutSizes(item.cut):null;if(!sz)return '';
  var o=shapeHwItemFrame(item,{P:T.P,b:T.b,V:g&&g.V},shapeHwWindows());if(!o)return '';
  var P=function(u,v){return AT([o.x+o.tx*u+o.nx*v,o.y+o.ty*u+o.ny*v]);},O=P(0,0),U=P(1,0),N=P(0,1);
  var sc=Math.hypot(U[0]-O[0],U[1]-O[1])||1,ra=Math.atan2(U[1]-O[1],U[0]-O[0]),out='',upright=Math.abs(Math.cos(ra))<1e-6,level=Math.abs(Math.sin(ra))<1e-6,ends=null;
  if(sz.d!=null&&sz.u1>sz.u0){
    var A0=P(sz.u0,sz.d),A1=P(sz.u1,sz.d),B0=P(sz.u0,0),B1=P(sz.u1,0),nx=N[0]-O[0],ny=N[1]-O[1],w=shapeDrawingDim16(sz.u1-sz.u0),dp=shapeDrawingDim16(sz.d);
    var xs=[A0[0],A1[0],B0[0],B1[0]],ys=[A0[1],A1[1],B0[1],B1[1]],xMax=Math.max.apply(null,xs),yMin=Math.min.apply(null,ys);ends={x:Math.min.apply(null,xs),y:Math.max.apply(null,ys)};
    if(Math.abs(Math.sin(ra))<1e-6){
      /* Кромка сверху или снизу: ширина — по горизонтали за вырезом, глубина — по вертикали справа. */
      var sy=ny>0?1:-1;
      out+=shapeDimChainSvg({id:item.id,axis:'sw',vertical:false,a:[Math.min(A0[0],A1[0]),A0[1]],b:[Math.max(A0[0],A1[0]),A0[1]],pos:A0[1]+sy*24,dir:sy,side:sy,text:w,selected:selected,T:T,witness:true});
      out+=shapeDimChainSvg({id:item.id,axis:'sd',vertical:true,a:[xMax,B0[1]],b:[xMax,A0[1]],pos:xMax+24,dir:1,side:1,text:dp,selected:selected,T:T,witness:true});
    }else if(Math.abs(Math.cos(ra))<1e-6){
      /* Кромка слева или справа: ширина — по вертикали за вырезом, глубина — по горизонтали над ним. */
      var sx=nx>0?1:-1;
      out+=shapeDimChainSvg({id:item.id,axis:'sw',vertical:true,a:[A0[0],Math.min(A0[1],A1[1])],b:[A0[0],Math.max(A0[1],A1[1])],pos:A0[0]+sx*24,dir:sx,side:sx,text:w,selected:selected,T:T,witness:true});
      out+=shapeDimChainSvg({id:item.id,axis:'sd',vertical:false,a:[B0[0],yMin],b:[A0[0],yMin],pos:yMin-24,dir:-1,side:-1,text:dp,selected:selected,T:T,witness:true});
    }else{
      /* Косая кромка: размеры в осях кромки (как у фурнитуры на скосе), ось — вправо или вверх, чтобы числа не вверх ногами. */
      var fl=1;if(Math.cos(ra)<0){ra+=Math.PI;fl=-1;}
      var s=(nx*-Math.sin(ra)+ny*Math.cos(ra))>0?1:-1,turn={x:O[0],y:O[1],ang:ra*180/Math.PI},X=function(u){return fl*u*sc;},Y=function(v){return s*v*sc;};
      var xa=Math.min(X(sz.u0),X(sz.u1)),xb=Math.max(X(sz.u0),X(sz.u1));
      out+=shapeDimChainSvg({id:item.id,axis:'sw',vertical:false,a:[xa,Y(sz.d)],b:[xb,Y(sz.d)],pos:Y(sz.d)+s*24,dir:s,side:s,text:w,selected:selected,T:T,turn:turn,witness:true});
      out+=shapeDimChainSvg({id:item.id,axis:'sd',vertical:true,a:[xb,0],b:[xb,Y(sz.d)],pos:xb+24,dir:1,side:1,text:dp,selected:selected,T:T,turn:turn,witness:true});
    }
  }
  /* Подпись — наружу от дуги и вбок (на 18 px): прямо наружу она садилась на размер ширины за вырезом. */
  var note=function(key,at,dir,text){var A=P(at[0],at[1]),D=P(at[0]+dir[0],at[1]+dir[1]),dx=D[0]-A[0],dy=D[1]-A[1],L=Math.hypot(dx,dy)||1,tx=A[0]+dx/L*24+(dx<0?-18:18),ty=A[1]+dy/L*24;
    /* Выноска от дуги к подписи — пока подпись на своём месте; отвели мышью — выноску ведёт сама подпись (как у Ø отверстия). */
    var rec=shapeLayoutRec(lay,key),moved=Math.hypot(+rec.dx||0,+rec.dy||0)>12;
    return (moved?'':`<line class='shape-mi-hole-leader' x1='${A[0]}' y1='${A[1]}' x2='${tx}' y2='${ty}'/>`)+
      shapeAnnItem(lay,key,`<text class='shape-mi-size-note' x='${tx}' y='${ty+5}' text-anchor='${dx<-.2*L?'end':dx>.2*L?'start':'middle'}'>${esc(text)}</text>`,tx,ty,{from:[Math.round(A[0]*10)/10,Math.round(A[1]*10)/10],inline:true});};
  sz.radii.forEach(function(a,i){out+=note('hws:'+item.id+':r'+i,a.mid,a.dir,(a.n>1?a.n+' × ':'')+'R '+shapeDrawingDim16(a.r));});
  sz.holes.forEach(function(h,i){
    var key='hws:'+item.id+':h'+i,text=(h.n>1?h.n+' × ':'')+'Ø '+shapeDrawingDim16(2*h.r);
    /* Ø — за концом выреза, с той стороны, где нет ни числа ширины (середина), ни глубины: внутри стекла подпись ложилась на
       ширину, и «2 1/2» на печати не читалось (аудит 13.12.2026). */
    if(ends&&(upright||level)){
      var at=[h.at].concat(h.n>1?[[sz.u0+sz.u1-h.at[0],h.at[1]]]:[]).map(function(q){return P(q[0],q[1]);}).sort(function(a,b){return upright?b[1]-a[1]:a[0]-b[0];})[0],R=h.r*sc,s=upright?(N[0]>O[0]?1:-1):(N[1]>O[1]?1:-1);
      var A=upright?[at[0]+s*R*.5,at[1]+R*.87]:[at[0]-R*.87,at[1]+s*R*.5],tx=upright?A[0]+s*10:Math.min(ends.x,A[0])-12,ty=upright?Math.max(ends.y,A[1])+30:A[1]+s*6,rec=shapeLayoutRec(lay,key),moved=Math.hypot(+rec.dx||0,+rec.dy||0)>12;
      out+=(moved?'':`<line class='shape-mi-hole-leader' x1='${A[0]}' y1='${A[1]}' x2='${tx}' y2='${ty}'/>`)+shapeAnnItem(lay,key,`<text class='shape-mi-size-note' x='${tx}' y='${ty+5}' text-anchor='${upright&&s>0?'start':'end'}'>${esc(text)}</text>`,tx,ty,{from:[Math.round(A[0]*10)/10,Math.round(A[1]*10)/10],inline:true});
      return;
    }
    var dir=[.7,.7];out+=note('hws:'+item.id+':h'+i,[h.at[0]+h.r*dir[0],h.at[1]+h.r*dir[1]],dir,(h.n>1?h.n+' × ':'')+'Ø '+shapeDrawingDim16(2*h.r));});
  return out;
}
/* Метка встала на сам радиус угла (ближе к углу, чем кончается радиус): точки на стекле нет — сказать в карточке. */
function shapeMiOnRadiusHTML(item,g){
  if(!item||item.cutoutId||!g||!g.V)return '';var pt=shapeManufacturingEdgePoint(item,g);if(!pt)return '';
  var p=[pt.x,pt.y];if(fabPointInPoly(p,g.P)||fabPointPolyDistance(p,g.P)<1/64)return '';
  return `<div class='validation-box warnbox compact-warning'><b>On the corner radius</b></div>`;
}
function shapeManufacturingMarkersSvg(source,T){
  var items=shapeManufacturingItems();if(!items.length)return '';var gm=shapeIsDxfSource(sDraft)?null:shapeManufacturingGeometry(),g={P:T.P,b:T.b,V:gm&&gm.V,ids:gm&&gm.ids};
  /* Коридоры размерных линий считаются ОБЩИМ счётчиком на сторону. Отверстие и
     фурнитура выносят размер в одно и то же место слева от детали, и пока у
     каждого семейства был свой отсчёт, их подписи налезали друг на друга —
     с крупными подписями это стало видно сразу. */
  var corridor={left:0,right:0,top:0,bottom:0},CORRIDOR=SHAPE_MARK_ROW;
  function lane(side){corridor[side]=corridor[side]||0;return corridor[side]++;}
  /* Подписи меток не должны затирать друг друга. Метки стоят там, где их
     поставил оператор, и две соседние — патч на кромке и отверстие рядом с ней —
     легко оказываются на одной высоте. Подпись, наехавшая на соседнюю, для цеха
     то же самое, что её отсутствие, поэтому вторая уходит выше первой.
     Ширина считается по моноширинному шрифту: 18 px даёт ~10.8 px на знак. */
  var placedLabels=[],LABEL_H=18,LABEL_CH=10.8;
  function labelBaseline(x,y,text,anchor){
    var w=String(text).length*LABEL_CH;
    var left=anchor==='end'?x-w:(anchor==='middle'?x-w/2:x);
    /* Зазор в рамке: две подписи, сошедшиеся вплотную, читаются как одна строка. */
    var box={x:left-6,y:y-LABEL_H-2,w:w+12,h:LABEL_H+8};
    for(var guard=0;guard<12;guard++){
      var clash=null;
      for(var k=0;k<placedLabels.length;k++){
        var p=placedLabels[k];
        if(!(box.x+box.w<p.x||p.x+p.w<box.x||box.y+box.h<p.y||p.y+p.h<box.y)){clash=p;break;}
      }
      if(!clash)break;
      box.y=clash.y-box.h-2;
    }
    placedLabels.push(box);
    return box.y+LABEL_H+2;
  }
  /* На скошенной фигуре подпись ищет место сама: из мест у метки (spots —
     [x, базовая линия, якорь], первое — обычное) берётся то, где она не задевает
     контур, метки, уходы, углы, размеры и другие подписи. */
  function labelSpot(spots,text,free,from){
    if(!T.at&&!free){var s=spots[0].slice();s[1]=labelBaseline(s[0],s[1],text,s[2]);return s;}
    var w=String(text).length*LABEL_CH,best=null;
    spots.forEach(function(s,i){
      var box={x:(s[2]==='end'?s[0]-w:s[2]==='middle'?s[0]-w/2:s[0])-2,y:s[1]-LABEL_H+3,w:w+4,h:LABEL_H},cost=i*3;
      if(s[3])box={x:s[4]-6,y:s[1]-w/2-2,w:12,h:w+4};
      if(!fabPointInPoly([box.x+box.w/2,box.y+box.h/2],outline))cost+=from?30:70;
      outline.forEach(function(c,j){if(shapeSlopeSegHit(c,outline[(j+1)%outline.length],box))cost+=60;});
      (T.lines||[]).forEach(function(l){if(!l.glass&&shapeSlopeSegHit(l.p,l.q,box))cost+=50;});
      (T.blocks||[]).forEach(function(b){if(shapeSlopeBoxHit(box,b,1))cost+=b.mark?80:50;});
      placedLabels.forEach(function(p){if(shapeSlopeBoxHit(box,p,2))cost+=100;});
      if(from)(T.blocks||[]).forEach(function(b){if(b.num&&shapeSlopeSegHit(from,[s[6],s[7]],{x:b.x-2,y:b.y-2,w:b.w+4,h:b.h+4}))cost+=40;});
      if(!best||cost<best.cost)best={cost:cost,s:s,box:box};
    });
    placedLabels.push(best.box);
    return best.s;
  }
  /* Подпись метки — на стекле, по центру метки (владелец, 03.12.2026: «почему не по
     центру петли и почему где-то внутри, а где-то снаружи?»): отступает от неё в
     сторону (nx, ny) — внутрь стекла. Занято — рядом вдоль кромки, потом глубже; в
     узком стекле — повёрнута. Место — [x, базовая линия, якорь, повёрнута, её середина]. */
  function markSpots(x,y,nx,ny,text){
    var w=String(text).length*LABEL_CH,side=Math.abs(nx)>Math.abs(ny),anchor=Math.abs(ny)<.2?(nx>0?'start':'end'):'middle',out=[];
    var deeper=function(list){list.forEach(function(deep){
      var d=(side?16:17)+deep+(anchor==='middle'?Math.abs(nx)*w/2+Math.abs(ny)*9:8);out.push([x+nx*d,y+ny*d+6,anchor]);
    });},aside=function(list){list.forEach(function(k){out.push(side?[out[0][0],out[0][1]+k,anchor]:[x+Math.sign(k)*(Math.abs(k)>30?64:22),out[0][1],k>0?'start':'end']);});};
    deeper([0,18]);
    if(side&&Math.abs(ny)<.2)out.push([x+(nx>0?28:-15),y,'middle',true,x+nx*23]);
    aside([26,-26]);deeper([36,56]);aside([48,-48]);deeper([80,110]);
    return out;
  }
  function markLabel(item,label,spot,x,y){
    var w=String(label).length*LABEL_CH;
    /* Подпись ушла далеко — тонкая выноска к её метке. */
    var cx=spot[0]+(spot[3]?0:spot[2]==='end'?-w/2:spot[2]==='start'?w/2:0),cy=spot[1]-6,ax=Math.abs(cx-x)-w/2,ay=Math.abs(cy-y)-9,lead='';
    if(!spot[3]&&Math.max(ax,ay)>38&&!shapeLayoutMoved(lay,'feat:'+item.id)&&!shapeLayoutHidden(lay,'feat:'+item.id)){
      var to=ax>ay?[cx-Math.sign(cx-x)*(w/2+3),cy]:[cx,cy-Math.sign(cy-y)*12],L=Math.hypot(to[0]-x,to[1]-y);
      if(!(T.blocks||[]).concat(placedLabels).some(function(b){return !b.mark&&!shapeSlopeBoxHit(b,{x:cx-1,y:cy-1,w:2,h:2},0)&&shapeSlopeSegHit([x,y],to,b);}))lead=shapeSlopeLeader([x+(to[0]-x)/L*17,y+(to[1]-y)/L*17],to);
    }
    if(spot[3])return shapeAnnItem(lay,'feat:'+item.id,`<text data-raw x='${spot[0]}' y='${spot[1]}' text-anchor='middle' transform='rotate(-90 ${spot[0]} ${spot[1]})'>${esc(label)}</text>`,spot[0]-6,spot[1],{from:[x,y]});
    return lead+shapeAnnItem(lay,'feat:'+item.id,`<text data-raw x='${spot[0]}' y='${spot[1]}' text-anchor='${spot[2]}'>${esc(label)}</text>`,spot[0]+(spot[2]==='end'?-w/2:spot[2]==='start'?w/2:0),spot[1]-6,{from:[x,y],inline:true});
  }
  /* Подписи фурнитуры и отверстий двигаются так же, как подписи чертежа. */
  var lay={layout:(sDraft&&sDraft.drawingLayout)||{},interactive:shapeDimUi,layoutSelected:shapeDimUi&&sLayoutEdit?sLayoutEdit.key:null,vw:T&&T.vw},lanes=shapeHoleLanes(T,g),hrows=shapeHoleRows(T,g);
  /* Числа вертикальных размеров отверстий — тоже занятое место. */
  var free=!!(T.plan&&!T.at)||items.some(function(q){return lanes[q.id];}),angles=!!(T.plan&&!T.at);
  /* Углы фигуры без скоса стоят на обычных местах — подпись их обходит. */
  if(!T.plan&&T.P&&!T.lite){
    var FA=Object.assign({},T,{plan:{angle:[]},lines:[],blocks:[]});
    shapeSlopeAngles(T.P,FA,{def:{drawingLayout:lay.layout},result:shapeIsDxfSource(sDraft)?null:shapeDraftResult(),mm:!!T.metric});
    if(FA.blocks.length){free=angles=true;placedLabels=FA.blocks;}
  }
  var outline=T.px||(free?T.P.map(function(p){return shapeAt(T,p);}):[]);
  items.forEach(function(item){
    if(!lanes[item.id]){
      if(item.type!=='hole'||T.plan||!free)return;
      var p0=shapeManufacturingHolePosition(item,g),c0=p0&&shapeAt(T,[item.x,item.y]);if(!p0)return;
      var h0=shapeAt(T,[p0.hDatum,item.y])[0],v0=shapeAt(T,[item.x,p0.vDatum])[1],s0=p0.hRef==='right'&&Math.abs(h0-c0[0])>=30||p0.hRef!=='right'&&Math.abs(h0-c0[0])<30?1:-1;
      placedLabels.push({x:c0[0]+s0*19-9,y:(c0[1]+v0)/2-22,w:18,h:44});
      return;
    }
    if(T.plan)return;
    var pos=shapeManufacturingHolePosition(item,g),c=shapeAt(T,[item.x,item.y]),v=shapeAt(T,[item.x,pos.vDatum])[1],s=pos.hRef==='right'?-1:1,lx=c[0]+s*shapeHoleLaneShift(lanes[item.id],Math.abs(c[0]-shapeAt(T,[pos.hDatum,item.y])[0]));
    placedLabels.push({x:lx-3,y:Math.min(c[1],v),w:6,h:Math.abs(c[1]-v)},{x:lx+s*19-9,y:(c[1]+v)/2-26,w:18,h:52});
  });
  return shapeDimArrowDefs()+items.map(function(item,i){
    var pt=item.type==='hole'?{x:item.x,y:item.y}:shapeManufacturingEdgePoint(item,g);if(!pt)return '';
    var AT=shapeMarkAt(T,pt),px=AT([pt.x,pt.y]),x=px[0],y=px[1],box=shapeBoxPx(T),chosen=item.id===sManufacturingSelected,selected=chosen?' selected':'',label=shapeMarkDrawingLabel(item),side=item.cut&&typeof shapeHwCornerSide==='function'?shapeHwCornerSide(item,{P:T.P,b:T.b},shapeHwWindows()):null;
    /* Угловой в непрямом углу — настоящая длина по боковой кромке прямо в подписи метки (владелец 10.12.2026). */
    if(side)label+=' · side '+shapeDrawingDim16(side.len);
    if(item.type==='hole'){
      /* Отверстие — в настоящем размере (мелкое — не меньше 4 px), размеры — до центра, в центре «+» (владелец 11.12.2026:
         «отображение происходит по краю отверстия, хотя должно по центру»; Ø 5 был не в масштабе — круг до 14 px). */
      var d=fabParseDimStrict(item.diameter),dia=d.ok&&d.v>0?d.v:.75,r=Math.max(4,dia*T.sc/2),pos=shapeManufacturingHolePosition(item,g),centers=shapeHoleCenters(item),centerPx=centers.map(function(c){return shapeAt(T,c);});if(!pos)return '';
      /* Выноска начинается ОТ ТОЙ ЖЕ кромки, по которой посчитана цифра. */
      var hRefX=shapeAt(T,[pos.hDatum,pt.y])[0],vRefY=shapeAt(T,[pt.x,pos.vDatum])[1];
      var sideRight=pos.hRef==='right',sideTop=pos.vRef==='top';
      var diamDirX=sideRight?-1:1,diamDirY=sideTop?-1:1;
      /* У пары и тройки внутренние C-C занимают промежуток МЕЖДУ центрами, и
         выноска диаметра ложилась прямо на размерную линию. Уводим её в сторону
         от остальных отверстий. */
      if(centerPx.length>1){var restY=centerPx.slice(1).reduce(function(s,c){return s+c[1];},0)/(centerPx.length-1);diamDirY=restY<y?1:-1;}
      var diameterText=(centerPx.length>1?centerPx.length+' × Ø ':'Ø ')+shapeDrawingDim(dia)+(T.metric||T.inchMark?'″':''),quads=(T.at||free?[[1,1],[1,-1],[-1,1],[-1,-1],[1,1,2],[1,-1,2],[-1,1,2],[-1,-1,2],[1,.3,2],[1,-.3,2],[-1,.3,2],[-1,-.3,2]]:[[1,1]]).map(function(q){var qx=diamDirX*q[0],qy=diamDirY*q[1],dx=x+qx*(r+24*(q[2]||1)),dy=y+qy*22*(q[2]||1);return [dx+qx*4,dy+(qy<0?-5:13),qx<0?'end':'start',false,qx,qy,dx,dy];}),
          diamSpot=labelSpot(quads,diameterText,free,[x,y]),diamX=diamSpot[6],diamY=diamSpot[7],diamAnchor=diamSpot[2];
      diamDirX=diamSpot[4];diamDirY=diamSpot[5];
      var gat=shapeAt(T,[item.x,item.y]);
      var dims=shapePointDims({id:item.id,at:[gat[0],gat[1]],h:hRefX,v:vRefY,right:sideRight,top:sideTop,hText:shapeDrawingDim16(Math.abs(pos.hDistance)),vText:shapeDrawingDim16(Math.abs(pos.vDistance)),rad:r,lane:lanes[item.id],row:hrows[item.id],selected:chosen,T:T});
      var pairDim=shapeHoleInternalDimsSvg(item,centerPx,T,chosen,sideRight,sideTop);
      return `<g class='shape-mi-marker hole${selected}' ${onActStop('click',shapeMiSelect,String(item.id??''))}>
        ${dims}${pairDim}
        ${centerPx.map(function(c){var k=Math.min(7,Math.max(3,r*.55));return `<circle class='shape-feature' cx='${c[0]}' cy='${c[1]}' r='${r}'/><path class='shape-hole-center' d='M${c[0]-k} ${c[1]}H${c[0]+k}M${c[0]} ${c[1]-k}V${c[1]+k}'/>`;}).join('')}
        ${(function(){
          /* Подпись отвели мышью — короткого отвода нет: выноска идёт прямо от края отверстия к подписи, а не ломаной
             от его конца (09.12.2026). */
          var by=diamSpot[1],tx=diamSpot[0],w=String(diameterText).length*LABEL_CH,key='feat:'+item.id+':dia',ax=tx+(diamAnchor==='end'?-w/2:w/2),ay=by-6,
              rec=shapeLayoutRec(lay,key),mx=ax+(+rec.dx||0)-x,my=ay+(+rec.dy||0)-y,L=Math.hypot(mx,my)||1,moved=Math.hypot(+rec.dx||0,+rec.dy||0)>12,
              from=moved?[Math.round((x+mx/L*r)*10)/10,Math.round((y+my/L*r)*10)/10]:[diamX,diamY];
          /* Выноска — от самой окружности (по диагонали r·√½): у отверстия в настоящем размере угол квадрата r × r висел в стороне. */
          return (moved?'':`<line x1='${x+diamDirX*r*Math.SQRT1_2}' y1='${y+diamDirY*r*Math.SQRT1_2}' x2='${diamX}' y2='${diamY}' class='shape-mi-hole-leader'/>`)+
            shapeAnnItem(lay,key,`<text x='${tx}' y='${by}' text-anchor='${diamAnchor}'>${esc(diameterText)}</text>`,ax,ay,{from:from,inline:true});})()}
      </g>`;
    }
    var e=pt.edge,e1=AT(e.start),e2=AT(e.end),ex1=e1[0],ey1=e1[1],ex2=e2[0],ey2=e2[1],ang=Math.atan2(ey2-ey1,ex2-ex1)*180/Math.PI,mark;
    /* Свой значок нарисован только у зажима: у него другая посадка. Остальная
       фурнитура, включая виды, добавленные владельцем, берёт общий значок —
       что именно стоит, говорит подпись с кодом вида и именем модели. */
    /* Модель с вырезом — сам вырез на стекле (shape/hw-cutout), рез от него не меняется; без чисел — значок, как было. */
    if(item.cut)mark=shapeHwItemCutSvg(item,T,pt,AT);
    else if(item.type==='clamp')mark=`<g class='shape-feature' transform='translate(${x} ${y}) rotate(${ang})'><rect x='-13' y='-13' width='26' height='26' rx='3'/><path d='M -5 -10 V 10 M 5 -10 V 10'/></g>`;
    else mark=`<g class='shape-feature' transform='translate(${x} ${y}) rotate(${ang})'><rect x='-16' y='-10' width='32' height='20' rx='3'/><line x1='0' y1='-10' x2='0' y2='10'/><circle cx='-7' cy='0' r='2.4'/><circle cx='7' cy='0' r='2.4'/></g>`;
    var edge=e.edge||item.edge,by=shapeMiBy(item,e),
      /* Кромка выреза стоит не по габариту: размер — у неё самой, а не у края листа (04.12.2026). */
      own=(shapeIsDxfSource(sDraft)||item.onEdge)&&!item.cutoutId?(edge==='left'||edge==='right'?(ex1+ex2)/2:(ey1+ey2)/2):null,inner=own!=null&&Math.abs(own-box[edge])>24,
      edgeAt=function(side){return inner?own:box[side];},band=item.cutoutId||by?0:lane(inner?'in:'+(item.edgeId||item.onEdge):edge)%4;
    /* Откуда меряем — выбор оператора, как Left/Right у отверстия. Хранится в
       карте оформления: сама величина `distance` всегда считается от начала
       кромки и от привязки не зависит. */
    var fromEnd=shapeMiRefIsEnd(item.id),origin=fromEnd?e2:e1,shown=Math.abs(shapeMiShownDistance(item,e.len,shapeMiRun(item,e)));
    var dimSvg='',labelTextSvg='';
    if(item.cutoutId&&e.cutout){
      /* На краю выреза: размер — внутри проёма вдоль края от угла выреза, подпись —
         снаружи, на стекле. */
      if(edge==='left'||edge==='right'){
        var cin=edge==='left'?1:-1,cdx=x+cin*16,clx=x-cin*22,cla=edge==='left'?'end':'start';
        dimSvg=shapeDimChainSvg({id:item.id,axis:'e',vertical:true,a:origin,b:[x,y],pos:cdx,dir:cin,side:cin,text:shapeDrawingDim16(shown),selected:chosen,T:T});
        labelTextSvg=markLabel(item,label,[clx,labelBaseline(clx,y+6,label,cla),cla],x,y);
      }else{
        var cdn=edge==='bottom'?-1:1,cdy=y+cdn*16,cly=edge==='bottom'?y+28:y-18;
        dimSvg=shapeDimChainSvg({id:item.id,axis:'e',vertical:false,a:origin,b:[x,y],pos:cdy,dir:cdn,side:cdn,text:shapeDrawingDim16(shown),selected:chosen,T:T});
        labelTextSvg=markLabel(item,label,[x,labelBaseline(x,cly,label,'middle'),'middle'],x,y);
      }
    }else if(shapeMiEdgeSlanted(e)){
      /* Наклонная кромка: размер — вдоль неё от угла (владелец, 02.12.2026:
         «вдоль кромки»). Раньше число шло вдоль скоса, а стрелка — по
         горизонтали или вертикали: у Raked 48 × 72 / 36 стрелка в 24″ была
         подписана 30. Цепочка снаружи, за подписью длины кромки. По выбору
         (by) — прямая стрелка за габаритом, число — по прямой. */
      var ox=origin[0],oy=origin[1],flip=x<ox||x===ox&&y<oy,lx=flip?x:ox,ly=flip?y:oy,run=Math.hypot(x-ox,y-oy);
      var tang=Math.atan2(flip?oy-y:y-oy,flip?ox-x:x-ox)*180/Math.PI,tr=tang*Math.PI/180,mx=(box.left+box.right)/2,my=(box.top+box.bottom)/2;
      var out=((mx-lx)*-Math.sin(tr)+(my-ly)*Math.cos(tr))>0?-1:1;
      var chain={id:item.id,axis:'e',vertical:by==='v',text:shapeDrawingDim16(shown),selected:chosen,T:T,by:by,witness:true};
      if(by){
        chain.a=[ox,oy];chain.b=[x,y];chain.dir=chain.side=(by==='h'?Math.cos(tr):-Math.sin(tr))*out>0?1:-1;
        var bside=by==='h'?(chain.dir>0?'bottom':'top'):(chain.dir>0?'right':'left'),bgap=34+lane(bside)%4*CORRIDOR;
        chain.pos=by==='h'?(chain.dir>0?box.bottom:box.top)+chain.dir*bgap:(chain.dir>0?box.right:box.left)+chain.dir*bgap;
      }else Object.assign(chain,{a:[0,0],b:[run,0],pos:out*(42+band*CORRIDOR),dir:out,side:out,turn:{x:lx,y:ly,ang:tang}});
      dimSvg=shapeDimChainSvg(chain);
      labelTextSvg=markLabel(item,label,labelSpot(markSpots(x,y,Math.sin(tr)*out,-Math.cos(tr)*out,label),label,angles),x,y);
    }else if(edge==='left'||edge==='right'){
      var dimX=edge==='left'?edgeAt('left')-(34+band*CORRIDOR):edgeAt('right')+(34+band*CORRIDOR);
      dimSvg=shapeDimChainSvg({id:item.id,axis:'e',vertical:true,a:origin,b:[x,y],pos:dimX,dir:edge==='left'?-1:1,side:edge==='left'?-1:1,text:shapeDrawingDim16(shown),selected:chosen,T:T});
      if(dimSvg)dimSvg=shapeMiCornerExtSvg(item,g,fromEnd?e.end:e.start,true,dimX+(edge==='left'?-6:6),AT)+dimSvg;
      labelTextSvg=markLabel(item,label,labelSpot(markSpots(x,y,edge==='left'?1:-1,0,label),label,angles),x,y);
    } else {
      var dimY=edge==='top'?edgeAt('top')-(30+band*CORRIDOR):edgeAt('bottom')+(30+band*CORRIDOR);
      dimSvg=shapeDimChainSvg({id:item.id,axis:'e',vertical:false,a:origin,b:[x,y],pos:dimY,dir:edge==='top'?-1:1,side:edge==='top'?-1:1,text:shapeDrawingDim16(shown),selected:chosen,T:T});
      if(dimSvg)dimSvg=shapeMiCornerExtSvg(item,g,fromEnd?e.end:e.start,false,dimY+(edge==='top'?-6:6),AT)+dimSvg;
      labelTextSvg=markLabel(item,label,labelSpot(markSpots(x,y,0,edge==='top'?1:-1,label),label,angles),x,y);
    }
    /* Угловой вырез в самом углу — размера до центра нет: у патча снизу был «0», справа — второй раз высота стекла (владелец
       10.12.2026). Сдвинут по Distance — размер есть. */
    if(item.cut&&shapeHwCutAtCorner(item.cut)&&Math.min(+item.distance||0,e.len-(+item.distance||0))<1/32)dimSvg='';
    /* «On the drawing: Sizes» — вместо имени модели размеры выреза (ширина, глубина, R, Ø). */
    if(item.cut&&item.onDrawing==='sizes')labelTextSvg=shapeMiSizesSvg(item,g,T,AT,chosen,lay);
    return `<g class='shape-mi-marker ${esc(item.type)}${selected}' ${onActStop('click',shapeMiSelect,String(item.id??''))}>${dimSvg}${mark}${labelTextSvg}</g>`;
  }).join('');
}
/* Размеры внутреннего выреза — до его ЦЕНТРА, ровно как у отверстия: владелец
   разбирал их рядом и просил одинаковую привязку. Рисуются здесь, а не в модуле
   чертежа: привязка и оформление — вопрос экрана, модуль остаётся чистой
   геометрией. */
function shapeCutoutDimsSvg(T){
  var feats=(sDraft&&sDraft.features)||[],cutouts=feats.filter(function(f){return f.type==='cutout';});
  if(!cutouts.length)return '';
  return cutouts.map(function(f,i){
    var cx=inch(f.x)+inch(f.width)/2,cy=inch(f.y)+inch(f.height)/2;
    if(!isFinite(cx)||!isFinite(cy))return '';
    var pos=shapeCutoutCenterPosition(f,{P:T.P,b:T.b});if(!pos)return '';
    var px=shapeAt(T,[cx,cy]),x=px[0],y=px[1],chosen=sFeatureExpandedId===f.id;
    var sideRight=pos.hRef==='right',sideTop=pos.vRef==='top';
    var hRefX=shapeAt(T,[pos.hDatum,cy])[0],vRefY=shapeAt(T,[cx,pos.vDatum])[1];
    return `<g class='shape-cut-dims${chosen?' selected':''}'>`+
      shapePointDims({id:f.id,at:[x,y],h:hRefX,v:vRefY,right:sideRight,top:sideTop,hText:shapeDrawingDim16(Math.abs(pos.hDistance)),vText:shapeDrawingDim16(Math.abs(pos.vDistance)),half:inch(f.width)*T.sc/2,selected:chosen,T:T})+
      `<circle class='shape-cut-center' cx='${x}' cy='${y}' r='3'/></g>`;
  }).join('');
}
function shapeStampMarkerSvg(T){
  return shapeStampFeatures().map(function(row){
    var f=row.f,px=shapeAt(T,[inch(f.x),inch(f.y)]),x=px[0],y=px[1],label=shapeStampText(f),spec=shapeStampDrawingSpec(f),selected=sFeatureExpandedId===f.id?' selected':'';
    if(!isFinite(x)||!isFinite(y))return '';
    return `<g class='shape-temper-stamp external${selected}' data-stamp-id='${esc(f.id)}' ${onActStop('click',toggleShapeFeatureCard,String(f.id??''))}><rect x='${x-spec.w/2}' y='${y-spec.h/2}' width='${spec.w}' height='${spec.h}' rx='2'/><text data-raw x='${x}' y='${y+spec.font*.4}' text-anchor='middle' style='font-size:${spec.font}px'>${esc(label)}</text></g>`;
  }).join('');
}
function shapeSandblastMarkerSvg(T){
  return shapeSurfaceMarkFeatures().map(function(row){
    var f=row.f,px=shapeAt(T,[inch(f.x),inch(f.y)]),x=px[0],y=px[1],spec=shapeSandblastDrawingSpec(f,T.W*T.sc),selected=sFeatureExpandedId===f.id?' selected':'';
    if(!isFinite(x)||!isFinite(y))return '';
    return `<g class='shape-sandblast-mark external${selected}' data-sandblast-id='${esc(f.id)}' ${onActStop('click',toggleShapeFeatureCard,String(f.id??''))}><rect x='${x-spec.w/2}' y='${y-spec.h/2}' width='${spec.w}' height='${spec.h}' rx='2'/><text data-raw x='${x}' y='${y-2}' text-anchor='middle' style='font-size:${spec.font}px'><tspan x='${x}'>${esc(spec.lines[0])}</tspan><tspan x='${x}' dy='${spec.font+2}'>${esc(spec.lines[1])}</tspan></text></g>`;
  }).join('');
}
function shapePointAnnotationDimsSvg(rows,T){
  if(!rows.length)return '';
  return rows.map(function(row,i){
    var f=row.f,pos=shapeStampPosition(f,{P:T.P,b:T.b});if(!pos)return '';
    var px=shapeAt(T,pos.point),x=px[0],y=px[1],chosen=sFeatureExpandedId===f.id,sideRight=pos.hRef==='right',sideTop=pos.vRef==='top';
    var hRefX=shapeAt(T,[pos.hDatum,pos.point[1]])[0],vRefY=shapeAt(T,[pos.point[0],pos.vDatum])[1];
    var spec=f.type==='stamp'?shapeStampDrawingSpec(f):shapeSandblastDrawingSpec(f,T.W*T.sc);
    return `<g class='shape-stamp-dims${chosen?' selected':''}'>`+
      shapePointDims({id:f.id,at:[x,y],h:hRefX,v:vRefY,right:sideRight,top:sideTop,hText:shapeDrawingDim16(Math.abs(pos.hDistance)),vText:shapeDrawingDim16(Math.abs(pos.vDistance)),trim:[spec.w/2+3,spec.h/2+3],selected:chosen,T:T})+
      `</g>`;
  }).join('');
}
function shapeAnnotationDimsSvg(T){return shapePointAnnotationDimsSvg(shapeStampFeatures().concat(shapeSurfaceMarkFeatures()),T);}
function shapeAnnotationOverlaySvg(T){var marker=shapeStampMarkerSvg(T)+shapeSandblastMarkerSvg(T),dims=shapeAnnotationDimsSvg(T);return marker+(dims?shapeDimArrowDefs()+dims:'');}
/* Та же работа, что в цене (salesPricingHoleBand): диапазон диаметра в карточке отверстия. */
function shapeHoleServiceBand(d){return salesPricingHoleBand(d);}
function shapeServiceEntries(){return shapeManufacturingItems().map(function(item){return {id:item.id,type:item.type,diameter:item.diameter||'',count:shapeHoleCount(item)};});}
function shapeDerivedServices(){
  var groups=Object.create(null),invalid=[];
  shapeServiceEntries().forEach(function(item){var key=item.type,label=shapeManufacturingItemTitle(item.type),qty=1;if(item.type==='hole'){var d=fabParseDimStrict(item.diameter),hb=d.ok?shapeHoleServiceBand(d.v):null;qty=item.count;if(!hb){invalid.push(item.id);key='hole-invalid-'+item.id;label='Hole · invalid diameter';}else{key=hb.key;label=hb.label;}}if(!groups[key])groups[key]={label:label,qty:0};groups[key].qty+=qty;});
  /* Геометрия из той же категории тоже становится начислением, поэтому и в
     сводке она рядом: категория одна — итог по ней тоже один. У внешнего DXF
     своей геометрии в ERP нет, там этот блок пуст. */
  if(!shapeIsDxfSource(sDraft)){
    var feats=(sDraft&&sDraft.features)||[];
    var radius=feats.filter(function(f){return f.type==='radius'&&inch(f.radius)>0;}).length;
    if(radius)groups['feature:radius']={label:'Radius Corner',qty:radius};
    var cutout=feats.filter(function(f){return f.type==='cutout';}).length;
    if(cutout)groups['feature:cutout']={label:'Cutout',qty:cutout};
  }
  shapeSurfaceMarkFeatures().forEach(function(row){var f=row.f,key=shapeSurfaceMarkChargeKey(f);if(!groups[key])groups[key]={label:shapeSurfaceMarkLabel(f),qty:0};groups[key].qty++;});
  /* Нотч оплачивается как работа, а не как геометрия: контур раскроя от него не
     меняется, но вырезать и обработать угол цех обязан. */
  shapeNotchCorners().forEach(function(n){var key='notch:'+n.method;if(!groups[key])groups[key]={label:shapeNotchMethodLabel(n.method),qty:0};groups[key].qty+=n.pieces;});
  return {rows:Object.keys(groups).map(function(k){return groups[k];}),invalid:invalid};
}
function shapeManufacturingServicesHTML(){
  var svc=shapeDerivedServices(),stamps=shapeStampFeatures().length;
  if(!svc.rows.length)return `<div class='shape-service-summary empty-service${stamps?' has-free-stamp':''}'><b>Services</b><span>${stamps?(stamps+(stamps===1?' stamp is':' stamps are')+' FREE drawing annotations. No charge is added.'):'Add an item in Fabrication — quantity and services appear here automatically.'}</span>${stamps?`<strong>FREE</strong>`:''}</div>`;
  return `<div class='shape-service-summary'><div class='shape-service-head'><div><b>Services · derived from the drawing</b><small>Pricing happens in the Sales Order. Stamps are always free.</small></div></div><div class='shape-service-table shape-service-table-qty'><div class='shape-service-row head'><span>Service</span><span>Qty</span></div>${svc.rows.map(function(r){return `<div class='shape-service-row'><span>${esc(r.label)}</span><b>${r.qty}</b></div>`;}).join('')}</div>${stamps?`<div class='shape-service-free-row'><span>Stamp × ${stamps}</span><b>FREE</b></div>`:''}</div>`;
}
/* ---------- Метки: Hole и фурнитура ----------
   Кнопки видов приходят из справочника фурнитуры, а не из кода: владелец
   добавляет пивот или что угодно ещё сам, и кнопка появляется сама. */
function shapeMarksToolbarHTML(hint){
  var kinds=hardwareKinds();
  return `<div class='shape-mi-toolbar'><button class='sm' ${onAct('click',shapeStartManufacturingPlacement,'hole',1)}>+ Hole</button>${kinds.map(function(k){
    /* Петля, клемма, патч — сначала библиотека моделей (shapeHwLibOpen), потом клик по кромке. */
    return `<button class='sm${sHwLib&&sHwLib.type===k.code?' on':''}' ${onAct('click',shapeHwLibOpen,String(k.code??''))}>+ ${raw(hardwareKindName(k.code))}</button>`;
  }).join('')}<button class='sm shape-add-stamp' ${onAct('click',addShapeFeature,'stamp')}>+ Stamp</button><button class='sm shape-add-sandblast' ${onAct('click',addShapeFeature,'sandblast')}>+ Sandblast</button><button class='sm shape-add-sandblast' ${onAct('click',addShapeFeature,'mirrorbacker')}>+ Mirror backer</button><button class='sm shape-add-sandblast' ${onAct('click',addShapeFeature,'mirrorsealant')}>+ Mirror sealant</button></div>`+shapeHwLibHTML();
}
/* Выбор модели. Владелец: «у него есть заготовленные шаблоны петель, он видит
   например Vienna 180 и использует тот шаблон» — значит цеху нужно название, а
   не размеры выреза.

   Выбранная модель показывается ВСЕГДА, даже если её выключили в справочнике
   или удалили оттуда: иначе принятый заказ молча потерял бы имя, по которому
   цех берёт шаблон. Выключенная и пропавшая — это разные случаи, и подпись
   под полем говорит, какой именно. */
function shapeMarkModelFieldHTML(item){
  if(item.type==='hole')return '';
  var models=hardwareModelsFor(item.type),custom=shapeManufacturingModelIsCustom(item);
  var current=custom?'':String(item.modelId||''),row=current?hardwareModelById(current):null;
  var listed=!!row&&models.some(function(m){return m.id===current;});
  var orphan=!!current&&!row,inactive=!!row&&!listed;
  var chosen=custom||!!current;
  var note=custom?'typed by hand':(orphan?'this model is not in the catalog':(inactive?'this model is switched off in the catalog':(models.length?'from the hardware catalog':'the catalog for this kind is empty — type the model by hand')));
  var options=`<option value='' ${chosen?'':'selected'}>— not selected —</option>`+
    (orphan||inactive?`<option value='${esc(current)}' selected data-raw>${esc(shapeManufacturingModelName(item)||current)}</option>`:'')+
    models.map(function(m){return `<option value='${esc(m.id)}' ${current===m.id?'selected':''} data-raw>${esc(m.name)}</option>`;}).join('')+
    `<option value='${SHAPE_MI_CUSTOM_MODEL}' ${custom?'selected':''}>Own model</option>`;
  /* ⧉ — копия выбранной модели в библиотеку под новым именем (окно shapeHwModalHTML). */
  var copy=row?`<button type='button' class='sm shape-hw-copybtn' title='Copy to a new model' ${onAct('click',shapeHwModalOpen,'copy',String(row.id))}>⧉ Copy</button>`:'';
  return `<label>Model<span class='shape-hw-modelrow'><select class='${chosen?'':'bad'}' ${onAct('change',shapeSetManufacturingModel,String(item.id??''),EL_VALUE)}>${options}</select>${copy}</span><small>${note}</small></label>`+shapeHwTemplateHTML(item)+
    (custom?`<label>Model name<input data-raw value='${esc(item.model||'')}' placeholder='Vienna 180' ${onAct('input',shapeSetManufacturingModelText,String(item.id??''),EL_VALUE)}></label>`:'');
}
/* Метка на карточке. Дублирует подпись группы намеренно: группа уезжает вверх
   при прокрутке, а ошибиться здесь стоит уехавшего файла раскроя. */
function shapeCutFlagHTML(changesCut){
  return changesCut?`<span class='shape-cut-flag cut'>changes the cut</span>`:`<span class='shape-cut-flag draw'>drawing only</span>`;
}
/* Номера у меток нет намеренно. Он был сквозным по всему списку, и вторая петля
   становилась «#2», патч за ней — «#3», зажим — «#4»: порядок ввода читался как
   номер изделия. Метку опознают по виду, модели и её собственному размеру. */
function shapeMarkTitleHTML(item){
  if(item&&item.type==='hole')return esc(shapeHoleName(item));
  var model=shapeManufacturingModelName(item);
  return `${raw(shapeManufacturingItemTitle(item.type))}${model?' · '+raw(model):''}`;
}
function shapeStampCardsHTML(g){
  var stamps=shapeStampFeatures();if(!stamps.length)return '';
  return `<div class='shape-mi-list shape-stamp-list'>${stamps.slice().reverse().map(function(row){
    var f=row.f,i=row.i,expanded=sFeatureExpandedId===f.id,pos=shapeStampPosition(f,g),summary=pos?shapeManufacturingEdgeLabel(pos.hRef)+' '+shapeDim16(pos.hDistance)+' · '+shapeManufacturingEdgeLabel(pos.vRef)+' '+shapeDim16(pos.vDistance):'position unavailable';
    return `<div class='shape-mi-card shape-stamp-card${expanded?' selected expanded':''}' data-mi-card='${esc(f.id)}'><div class='shape-mi-card-head'><button type='button' class='shape-mi-card-toggle' ${onAct('click',toggleShapeFeatureCard,String(f.id??''))}><span class='shape-mi-kind stamp'>STAMP</span><span><b>${esc(shapeStampText(f))}</b><small>${shapeCutFlagHTML(false)}<span class='shape-free-pill'>FREE</span><span data-raw>${esc(summary)}</span></small></span><i>${expanded?'−':'+'}</i></button>${shapeCardDeleteHTML(removeShapeFeature,i)}</div>${expanded?`<div class='shape-mi-card-body shape-stamp-card-body'>${shapeFeatureFields(f,i,{vertices:[]})}</div>`:''}</div>`;
  }).join('')}</div>`;
}
function shapeSandblastCardsHTML(g){
  var rows=shapeSurfaceMarkFeatures();if(!rows.length)return '';
  return `<div class='shape-mi-list shape-sandblast-list'>${rows.slice().reverse().map(function(row){
    var f=row.f,i=row.i,expanded=sFeatureExpandedId===f.id,pos=shapeStampPosition(f,g),summary=pos?shapeManufacturingEdgeLabel(pos.hRef)+' '+shapeDim16(pos.hDistance)+' · '+shapeManufacturingEdgeLabel(pos.vRef)+' '+shapeDim16(pos.vDistance):'position unavailable';
    return `<div class='shape-mi-card shape-stamp-card shape-sandblast-card${expanded?' selected expanded':''}' data-mi-card='${esc(f.id)}'><div class='shape-mi-card-head'><button type='button' class='shape-mi-card-toggle' ${onAct('click',toggleShapeFeatureCard,String(f.id??''))}><span class='shape-mi-kind sandblast'>${esc(f.type==='mirrorbacker'?'BACKER':f.type==='mirrorsealant'?'SEALANT':'SAND')}</span><span><b>${esc(shapeSurfaceMarkLabel(f))}</b><small>${shapeCutFlagHTML(false)}<span data-raw>${esc(summary)}</span></small></span><i>${expanded?'−':'+'}</i></button>${shapeCardDeleteHTML(removeShapeFeature,i)}</div>${expanded?`<div class='shape-mi-card-body shape-stamp-card-body'>${shapeFeatureFields(f,i,{vertices:[]})}</div>`:''}</div>`;
  }).join('')}</div>`;
}
/* Списки элементов Fabrication: первым — тот, куда добавили последним («новый айтем — наверху», 11.12.2026; штамп и
   пескоструй вставали под всеми отверстиями и фурнитурой, аудит 13.12.2026). */
var sMarksTop='';
function shapeMarkListsHTML(items,g){
  var stamp=shapeStampCardsHTML(g),surface=shapeSandblastCardsHTML(g);
  return sMarksTop==='stamp'?stamp+items+surface:sMarksTop==='surface'?surface+items+stamp:items+stamp+surface;
}
function shapeHolePairFieldsHTML(item){
  var count=shapeHoleCount(item),fields=`<label>Hole type<select ${onAct('change',shapeSetHoleCount,String(item.id??''),EL_VALUE)}><option value='1' ${count===1?'selected':''}>Hole Single</option><option value='2' ${count===2?'selected':''}>Hole Double</option><option value='3' ${count===3?'selected':''}>Hole Triple</option></select></label>`;
  if(count===2)fields+=`<label>Pair direction<select ${onAct('change',shapeSetHoleAxis,String(item.id??''),EL_VALUE)}><option value='horizontal' ${shapeHoleAxis(item)==='horizontal'?'selected':''}>Horizontal →</option><option value='vertical' ${shapeHoleAxis(item)==='vertical'?'selected':''}>Vertical ↑</option></select></label><label>Center-to-center distance<input id='mi_s_${esc(item.id)}' value='${esc(shapeFrac16(shapeHoleSpacing(item)))}' ${onAct('change',shapeSetHoleSpacing,String(item.id??''),EL_VALUE)}></label>`;
  else if(count===3)fields+=`<label>Third hole side<select ${onAct('change',shapeSetHoleTripleDirection,String(item.id??''),EL_VALUE)}><option value='right' ${shapeHoleTripleDirection(item)==='right'?'selected':''}>Right →</option><option value='left' ${shapeHoleTripleDirection(item)==='left'?'selected':''}>Left ←</option></select></label><label>Vertical C-C<input id='mi_sv_${esc(item.id)}' value='${esc(shapeFrac16(shapeHoleTripleVSpacing(item)))}' ${onAct('change',shapeSetHoleTripleSpacing,String(item.id??''),'v',EL_VALUE)}></label><label>Horizontal C-C<input id='mi_sh_${esc(item.id)}' value='${esc(shapeFrac16(shapeHoleTripleHSpacing(item)))}' ${onAct('change',shapeSetHoleTripleSpacing,String(item.id??''),'h',EL_VALUE)}></label>`;
  return `<div class='shape-hole-library-fields'>${fields}</div>`;
}
function shapeMarksBodyHTML(){
  var items=shapeManufacturingItems(),placing=sManufacturingPlace;
  var body=shapeMarksToolbarHTML('Hole, Stamp and Sandblast use Left/Right plus Bottom/Top references on a 1/16″ grid. Hardware binds to an edge.');
  if(placing)body+=`<div class='shape-mi-place'><b><span>${placing.moveId?'Move':'Add'}</span>: ${placing.type==='hole'?esc(shapeHoleName({count:placing.holeCount})):raw(shapeManufacturingItemTitle(placing.type))}</b><span>${placing.type==='hole'?'Click the first center inside the glass, then set Left/Right and Top/Bottom exactly.':'Click near the required edge.'}</span><button class='sm' ${onAct('click',shapeCancelManufacturingPlacement)}>Cancel</button></div>`;
  var g=shapeManufacturingGeometry(),defs=shapeManufacturingEdgeDefs(g);
  /* Новый айтем — первым и открыт (владелец 11.12.2026: «чтобы новый айтем был наверху и был полностью готов к
     взаимодействию, а не нужно было скролить»). Только показ: порядок в данных держит ряды размеров на чертеже. */
  var list=`<div class='shape-mi-list'>${items.length?items.slice().reverse().map(function(item){
    var expanded=item.id===sManufacturingSelected,d=item.type==='hole'?fabParseDimStrict(item.diameter):null,summary,fields;
    if(item.type==='hole'){
      var pos=shapeManufacturingHolePosition(item,g)||{hRef:'left',vRef:'bottom',hDistance:0,vDistance:0};
      var count=shapeHoleCount(item),pair=count===2?' · C-C '+shapeDim16(shapeHoleSpacing(item))+' · '+(shapeHoleAxis(item)==='vertical'?'Vertical':'Horizontal'):count===3?' · V C-C '+shapeDim16(shapeHoleTripleVSpacing(item))+' · H C-C '+shapeDim16(shapeHoleTripleHSpacing(item))+' · '+(shapeHoleTripleDirection(item)==='left'?'Left':'Right'):'';
      summary=`<span data-raw>${esc('Ø '+(d&&d.ok?dimIn16(d.v):item.diameter)+pair+' · '+shapeManufacturingEdgeLabel(pos.hRef)+' '+shapeDim16(pos.hDistance)+' · '+shapeManufacturingEdgeLabel(pos.vRef)+' '+shapeDim16(pos.vDistance))}</span>`;
      fields=shapeHolePairFieldsHTML(item)+`<div class='shape-mi-hole-position-grid'>
        <div class='shape-mi-axis-card'><label>Horizontal reference<select ${onAct('change',shapeSetManufacturingHoleReference,String(item.id??''),'h',EL_VALUE)}>${shapeRefOptionsHTML('h',pos.hRef)}</select></label><label>${count>1?'Distance to first center':'Distance to center'}<input data-mi-main value='${esc(shapeFrac16(pos.hDistance))}' ${onAct('change',shapeSetManufacturingHoleDistance,String(item.id??''),'h',EL_VALUE)}><small>${shapeRefHint('h',pos.hRef)}</small></label></div>
        <div class='shape-mi-axis-card'><label>Vertical reference<select ${onAct('change',shapeSetManufacturingHoleReference,String(item.id??''),'v',EL_VALUE)}>${shapeRefOptionsHTML('v',pos.vRef)}</select></label><label>${count>1?'Distance to first center':'Distance to center'}<input value='${esc(shapeFrac16(pos.vDistance))}' ${onAct('change',shapeSetManufacturingHoleDistance,String(item.id??''),'v',EL_VALUE)}><small>${shapeRefHint('v',pos.vRef)}</small></label></div>
      </div><label>Diameter<input id='mi_d_${esc(item.id)}' value='${esc(item.diameter)}' ${onAct('input',shapeSetManufacturingField,String(item.id??''),'diameter',EL_VALUE)} ${onAct('change',render)}></label>`+shapeDimControlsHTML(item.id,[{key:'h',label:'Horizontal'},{key:'v',label:'Vertical'}].concat(count===2?[{key:'c',label:'C-C'}]:count===3?[{key:'cv',label:'Vertical C-C'},{key:'ch',label:'Horizontal C-C'}]:[]));
    }else{
      /* Навигация у фурнитуры теперь та же, что у отверстия: сначала край, затем
         привязка и расстояние ДО ЦЕНТРА. Раньше край всегда мерился от низа или
         слева, и патч у верхнего угла приходилось задавать длинным числом от
         противоположного конца. */
      var edge=item.edge||'left',cut=shapeMiCutout(item),ed=shapeMiEdgeDefs(item,g,defs)[edge],len=ed?ed.len:0,max=ed?shapeDim16(len*shapeMiRun(item,ed)):'—';
      var vertical=(edge==='left'||edge==='right'),fromEnd=shapeMiRefIsEnd(item.id),by=shapeMiBy(item,ed),run=shapeMiRun(item,ed),shown=shapeMiShownDistance(item,len,run);
      var refOpts=vertical?[['start','Bottom'],['mid','Center'],['end','Top']]:[['start','Left'],['mid','Center'],['end','Right']],mid=shapeMiRefIsMid(item.id);
      /* Кромки, на которой метка стояла, больше нет — первой строкой «Removed edge»: выбрать заново. */
      var all=shapeMiAllEdges(g),own=shapeMiOwnEdge(item,g),lost=!!item.onEdge&&!own&&!cut;
      var edgeVal=cut?'cut:'+cut.id+':'+edge:own?'on:'+own.id:lost?'':edge,edgeOpts=(lost?[['','Removed edge — pick one']]:[]).concat(['left','right','bottom','top'].filter(function(k){return !defs[k]||defs[k].edge===k;}).map(function(k){return [k,shapeManufacturingEdgeLabel(k)];}))
        .concat(all.filter(function(e){return !e.outer||own&&e.id===own.id;}).map(function(e){return ['on:'+e.id,shapeMiEdgeName(e)];}))
        .concat(...shapeCutoutFeatures().map(function(f){return ['left','right','bottom','top'].map(function(k){return ['cut:'+f.id+':'+k,shapeCutoutTitle(f)+' · '+shapeManufacturingEdgeLabel(k)];});}));
      summary=`<span data-raw>${esc(shapeMiEdgeTitle(item))}</span> · ${mid?'<span>centered</span> · ':''}<span data-raw>${esc(shapeDim16(shown)+(by?by==='h'?' ↔':' ↕':''))}</span> <span>${esc(shapeMiOriginText(edge,fromEnd&&!mid,!!cut))}</span>`;
      var byHTML=!cut&&shapeMiEdgeSlanted(ed)?`<label>Measure<select ${onAct('change',shapeSetDimBy,String(item.id??''),EL_VALUE)}>${[['','Along the edge'],['h','Horizontal ↔'],['v','Vertical ↕']].map(function(o){return `<option value='${o[0]}' ${by===o[0]?'selected':''}>${o[1]}</option>`;}).join('')}</select></label>`:'';
      fields=`<div class='shape-mi-hole-position-grid'>
        <div class='shape-mi-axis-card'><label>Edge<select ${onAct('change',shapeSetManufacturingEdge,String(item.id??''),EL_VALUE)}>${edgeOpts.map(function(o){return `<option value='${esc(o[0])}' ${edgeVal===o[0]?'selected':''}>${esc(o[1])}</option>`;}).join('')}</select><small>glass edge or cutout edge</small></label></div>
        <div class='shape-mi-axis-card'><label>Reference<select ${onAct('change',shapeSetDimRef,String(item.id??''),'e',EL_VALUE)}>${refOpts.map(function(o){return `<option value='${o[0]}' ${shapeMiRef(item.id)===o[0]?'selected':''}>${o[1]}</option>`;}).join('')}</select></label>${byHTML}<label>Distance to center<input data-mi-main value='${esc(shapeFrac16(shown))}' ${onAct('change',shapeSetManufacturingDistance,String(item.id??''),EL_VALUE)}><small><span>${esc(shapeMiOriginText(edge,fromEnd,!!cut,mid))}</span> · <span>${by==='h'?'Edge width':by==='v'?'Edge height':'Edge length'}</span> <span data-raw>${esc(max)}</span></small></label></div>
      </div>`+shapeMiOnRadiusHTML(item,g)+shapeMarkModelFieldHTML(item)+shapeDimControlsHTML(item.id,[{key:'e',label:'Dimension on the drawing'}]);
    }
    return `<div class='shape-mi-card${expanded?' selected expanded':''}' data-mi-card='${esc(item.id)}'><div class='shape-mi-card-head'><button type='button' class='shape-mi-card-toggle' ${onAct('click',shapeMiCardSet,expanded?null:String(item.id??''))}><span class='shape-mi-kind ${esc(item.type)}'>${esc(shapeManufacturingShort(item.type,item))}</span><span><b>${shapeMarkTitleHTML(item)}</b><small>${shapeCutFlagHTML(false)}${summary}</small></span><i>${expanded?'−':'+'}</i></button>${shapeCardDeleteHTML(shapeRemoveManufacturingItem,String(item.id??''))}</div>${expanded?`<div class='shape-mi-card-body'>${fields}<label>Note<input data-raw value='${esc(item.note||'')}' ${onAct('input',shapeSetManufacturingField,String(item.id??''),'note',EL_VALUE)}></label><div class='shape-mi-actions'><button class='sm' ${onAct('click',shapeMoveManufacturingItem,String(item.id??''))}>Pick on drawing</button></div></div>`:''}</div>`;
  }).join(''):(shapeStampFeatures().length||shapeSurfaceMarkFeatures().length?'':'<div class="empty compact">No items yet</div>')}</div>`;
  body+=shapeMarkListsHTML(list+shapeNotchCardsHTML(),g);
  return body;
}
function shapeDxfPreviewSvg(source,includeMarks,still){
  source=shapeNormalizeSource(source);var T=shapeDxfPreviewTransform(source);if(!T)return '';
  var P=T.P,b=T.b,W=T.W,H=T.H,vw=T.vw,vh=T.vh,sc=T.sc,dw=T.dw,dh=T.dh,x0=T.x0,y0=T.y0,X=T.X,Y=T.Y;
  var path=P.map(function(p,i){return (i?'L':'M')+X(p[0]).toFixed(2)+' '+Y(p[1]).toFixed(2);}).join(' ')+' Z';
  var widthLabel=shapeDrawingDim(source.preview.width16/16),heightLabel=shapeDrawingDim(source.preview.height16/16),topY=Math.max(20,y0-24),leftX=Math.max(24,x0-26),markers=includeMarks?(shapeManufacturingMarkersSvg(source,T)+shapeAnnotationOverlaySvg(T)):'',placing=includeMarks&&!still&&sManufacturingPlace?' placing':'';
  return `<svg class='shape-dxf-svg${placing}' viewBox='0 0 ${vw} ${vh}' role='img' aria-label='DXF contour preview' ${includeMarks&&!still?onAct('click',shapePlaceManufacturingFromEvent,EVENT,EL):''}>
    <defs><marker id='shapeDxfArrow' viewBox='0 0 8 8' refX='8' refY='4' markerWidth='5' markerHeight='5' orient='auto-start-reverse'><path d='M0,0 L8,4 L0,8 Z' fill='${SHAPE_DIM_INK}'/></marker></defs>
    <path class='shape-sheet-glass' d='${path}' fill='rgba(46,144,250,.04)' stroke='#667085' stroke-width='1.5'/>
    ${markers}
    <line x1='${x0}' y1='${topY}' x2='${x0+dw}' y2='${topY}' class='shape-dxf-dim-line' marker-start='url(#shapeDxfArrow)' marker-end='url(#shapeDxfArrow)'/>
    <line x1='${x0}' y1='${topY-5}' x2='${x0}' y2='${topY+5}' class='shape-dxf-dim-line'/><line x1='${x0+dw}' y1='${topY-5}' x2='${x0+dw}' y2='${topY+5}' class='shape-dxf-dim-line'/>
    <text x='${x0+dw/2}' y='${topY-9}' class='shape-dxf-dim-text' text-anchor='middle'>${esc(widthLabel)}</text>
    <line x1='${leftX}' y1='${y0}' x2='${leftX}' y2='${y0+dh}' class='shape-dxf-dim-line' marker-start='url(#shapeDxfArrow)' marker-end='url(#shapeDxfArrow)'/>
    <line x1='${leftX-5}' y1='${y0}' x2='${leftX+5}' y2='${y0}' class='shape-dxf-dim-line'/><line x1='${leftX-5}' y1='${y0+dh}' x2='${leftX+5}' y2='${y0+dh}' class='shape-dxf-dim-line'/>
    <text x='${leftX-10}' y='${y0+dh/2}' class='shape-dxf-dim-text' text-anchor='middle' transform='rotate(-90 ${leftX-10} ${y0+dh/2})${shapeUpright(heightLabel,-90,leftX-10,y0+dh/2-5)}'>${esc(heightLabel)}</text>
  </svg>`;
}
function shapeDrawnProductionSvg(result,interactive,extra){
  if(interactive)shapeRegisterLabelEdits();
  /* extra — режим печатного листа: он несёт свою шапку и свою подпись, поэтому
     чертёж рисуется без заголовка и в чёрно-белом варианте. */
  /* screen — чертёж в окне формы: шапка (вид, SO · Line) и Perimeter / Thickness уже есть в интерфейсе вокруг, на листе их нет
     (владелец, 10.12.2026: «зачем дубль»). Скачанный Production SVG и печать — как были. */
  var metricOpts=Object.assign({busy:shapeSheetBusy((extra&&extra.lite&&extra.lite.points)||result.points),screen:!!interactive},shapeMetricProductionOptions(result,interactive),extra||{});
  /* Ступенчатый юнит: меньший лайт пунктиром на чертеже юнита (sales/
     step-unit). На вкладке одного лайта и на листе стекла (noStep — лист
     стекла размером с форму) — без пунктира. */
  if((!metricOpts.lite||metricOpts.lite.index==='dxf')&&!metricOpts.noStep&&sEdgeLite==null&&typeof salesShapeStepInfo==='function'){
    var stepLine=shapeBridgeLine(),stepInfo=stepLine?salesShapeStepInfo(sDraft||result.definition,stepLine,salesSheetOrder()):null;
    if(stepInfo&&stepInfo.step)metricOpts.step=salesStepDrawingData(stepInfo,shapeEdgeNames(result.geometry));
  }
  /* Раскладка решает до листа, встанет ли столбец высот снаружи слева (тесно внутри): тогда длина левой стороны
     отодвигается за него (shapeEdgeSides, F.munLeft). */
  var T=shapeDrawnPreviewTransform(result,extra);
  if(T&&(!T.lite||T.unit)&&shapeMuntinDef()){shapeMuntinBarsSvg(T);if(T.munLeft)metricOpts.munLeft=true;}
  var svg=ShapeModule.productionSvg(result,metricOpts);if(!T)return svg;
  /* The footer remains in downloaded/printed production files. In the live
     workspace it only consumed drawing area and repeated information already
     represented by the active drawing tab. */
  if(interactive)svg=svg.replace(/<text x="24" y="[^"]+" font-size="10" fill="#667085">Finished (?:geometry|dimensions)[^<]*<\/text>/,'');
  var uiWas=shapeDimUi;if(!interactive)shapeDimUi=false;
  try{return salesFritDecorateSvg(shapeDrawnProductionBody(svg,T,interactive),sDraft,result,T);}finally{shapeDimUi=uiWas;}
}
/* ---------- Раскладка на чертеже ----------
   Бар — часть юнита, а не отдельное изделие: он рисуется на том же
   производственном чертеже, что и стекло. Отдельного листа и отдельной кнопки
   печати у раскладки нет — печатается общий чертёж.

   Параметры приходят из формы изделия (профиль и число баров), геометрию по
   ним считает модуль: бар режется реальным контуром формы, поэтому позиции
   берутся из его сегментов, а не раскладываются здесь заново. */
function shapeMuntinGeoForDraft(){return shapeMuntinGeoFor(sDraft);}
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
  if(!T.at)return `<rect x='${a[0].toFixed(d)}' y='${a[1].toFixed(d)}' width='${(c[0]-a[0]).toFixed(d)}' height='${(c[1]-a[1]).toFixed(d)}' ${attrs}/>`;
  return `<path d='${[a,shapeAt(T,[x2,y2]),c,shapeAt(T,[x1,y1])].map((p,i)=>(i?'L ':'M ')+p[0].toFixed(d)+' '+p[1].toFixed(d)).join(' ')} Z' ${attrs}/>`;
}
/* Место раскладки на листе. Бар стоит под 90°, как его режут и ставят: на скошенном
   стекле картинка не наклоняет его вместе с кромкой (владелец, 03.12.2026). */
function shapeMuntinAt(T){
  var mx=(T.b.minX+T.b.maxX)/2,my=(T.b.minY+T.b.maxY)/2;
  return {x:function(x){return shapeAt(T,[x,my])[0];},y:function(y){return shapeAt(T,[mx,y])[1];}};
}
function shapeMuntinBarsSvg(T){
  var got=shapeMuntinGeoForDraft();if(!got||!T)return '';
  var g=got.geo,bar=muntinProductOf(got.M),face=+g.face||0;
  if(!(face>0))return '';
  /* Чертёж — вид снаружи, поэтому берётся наружная сторона бара; у
     развёрнутого двухцветного профиля это вторая. */
  var flip=!!(got.def&&got.def.flipped);
  var fill=(flip?bar.interiorHex:bar.exteriorHex)||'#202020',half=face/2,out='';
  out+=shapeMuntinGapSvg(T,g);
  /* Концы бара — на кромке своей стороны. */
  shapeMuntinBoxes(T).forEach(function(r){
    if(r.w>0&&r.h>0)out+=`<rect x='${r.x.toFixed(2)}' y='${r.y.toFixed(2)}' width='${r.w.toFixed(2)}' height='${r.h.toFixed(2)}' class='shape-muntin-bar' fill='${fill}' stroke='#101828' stroke-width='.6'/>`;
  });
  return out+shapeMuntinSightlineSvg(T,g,half);
}
/* Зазор от кромки стекла до пунктира раскладки — чёрная полоса (владелец, 08.12.2026: «от края стекла до GAP сделай
   чёрную заливку; если GAP увеличивается, то и заполнение»). Контур стекла минус прямоугольник зазора; на скошенной
   фигуре заливка обрезана по стеклу. */
var SHAPE_MB_CLIP=0;
function shapeMuntinGapSvg(T,g){
  var b=T.b,ix=Math.max(0,+g.ix||0),iy=Math.max(0,+g.iy||0);if(!(ix>0||iy>0))return '';
  var left=b.minX+ix,right=b.maxX-ix,bottom=b.minY+iy,top=b.maxY-iy;if(!(right>left&&top>bottom))return '';
  var Q=(T.px||T.P.map(function(p){return shapeAt(T,p);})),pt=function(p){return p[0].toFixed(1)+' '+p[1].toFixed(1);};
  var outer='M '+Q.map(pt).join(' L ')+' Z',inner='M '+[[left,bottom],[left,top],[right,top],[right,bottom]].map(function(p){return pt(shapeAt(T,p));}).join(' L ')+' Z',id='shapeMbGap'+(++SHAPE_MB_CLIP);
  return `<defs><clipPath id='${id}'><path d='${outer}'/></clipPath></defs><path class='shape-muntin-gap' d='${outer} ${inner}' fill='#000' fill-rule='evenodd' clip-path='url(#${id})'/>`;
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
/* Где стоят ряд и столбец размеров в свету: обычное место — 0.94 высоты и 0.86
   ширины; если там число встаёт на бар, на кромку или на линию другого размера —
   другое место той же ячейки или другая ячейка (у Prairie — средняя). Число
   остаётся в своей ячейке; шире её — повёрнуто. h / v — места чисел по ячейкам. */
/* Число размера раскладки — без знака дюйма (владелец, 08.12.2026: «и так ясно, что используем»); на листе в мм — мм. */
function shapeMbMm(T){return !!(T&&(T.metric||T.inchMark));}
function shapeMbText(T,v){return shapeMbMm(T)?shapeMetricFormat(v*SHAPE_MM_PER_INCH):frac64(v);}
/* outX — место столбца высот снаружи стекла слева. Столбец — внутри, как всегда; наружу — только когда внутри числа налезли
   бы друг на друга (владелец, 08.12.2026: «всегда внутри», а наружу — «не в ту сторону, где размеры от отступа, а в другую»:
   лесенка — справа, столбец — слева). */
function shapeMuntinDimPlace(T,at,half,left,right,bottom,top,v,h,outX){
  var cells=function(list,lo,hi){var out=[],from=lo;list.forEach(function(p){out.push([from,p-half]);from=p+half;});out.push([from,hi]);return out;},
      V=v.length?cells(v,left,right):[],H=h.length?cells(h,bottom,top):[],bars=shapeMuntinBoxes(T),glass=(T.px||T.P.map(function(p){return shapeAt(T,p);})).filter(function(p,i,all){return all.length<60||!(i%Math.ceil(all.length/60));}),
      back=function(px,f,a,b){var p=f(a),q=f(b);return a+(b-a)*(px-p)/((q-p)||1);},
      width=function(c){return shapeMbText(T,c[1]-c[0]).length*10.8;},
      on=function(b,x,y,gap){return x!=null?b.x<x+gap&&b.x+b.w>x-gap:b.y<y+gap&&b.y+b.h>y-gap;},
      /* Числа размеров фурнитуры, вырезов и отверстий — число раскладки на них не встаёт (аудит подписей 08.12.2026:
         «27 11/16» Muntin лежал на «35 11/16» отверстия). Их места — тем же проходом вхолостую, что и у плана листа. */
      others=(function(){if(T.collect)return [];var C=Object.assign({},T,{collect:[]});try{shapeManufacturingMarkersSvg(null,C);shapeCutoutDimsSvg(C);shapeAnnotationDimsSvg(C);}catch(e){return [];}
        return C.collect.map(function(o){return shapeSlopeChainBoxes(o)[0];}).filter(Boolean);})(),
      foul=function(b){
        return (bars.some(function(c){return shapeSlopeBoxHit(b,c,0);})?3:0)+(others.some(function(c){return shapeSlopeBoxHit(b,c,2);})?2.5:0)+
          (glass.some(function(g,i){return shapeSlopeSegHit(g,glass[(i+1)%glass.length],b);})||!fabPointInPoly([b.x+b.w/2,b.y+b.h/2],glass)?2:0);
      },
      /* Число ячейки [a, c]: по центру, а задевает линию line — по одну её сторону. */
      spot=function(a,c,w,box,line){
        var lo=Math.min(a,c),hi=Math.max(a,c),tight=w+6>hi-lo,mid=(lo+hi)/2,best=null;
        (line>lo&&line<hi?[mid,(lo+line)/2,(line+hi)/2]:[mid]).forEach(function(m,n){
          var b=box(m,tight),near=function(gap){return line!=null&&on(b,box.h?null:line,box.h?line:null,gap);},cost=foul(b)+(near(1)?2:near(4)?.4:0)+n*.01;
          if(!best||cost<best.cost)best={cost:cost,m:m,tight:tight,b:b};
        });
        return best;
      },
      plan=function(x,y){
        var out=outX!=null&&x===outX;
        var yv=back(y,at.y,bottom,top),xv=out?left:back(x,at.x,left,right),nh=V.length-1,nv=H.length-1,
            boxH=function(w){return function(m,t){return t?{x:m-8,y:y-12-w,w:16,h:w+14}:{x:m-w/2,y:y-28,w:w,h:30};};},
            boxV=function(w){var f=function(m,t){return t?{x:x-8-w,y:m-8,w:w+10,h:15}:{x:x-36,y:m-w/2,w:38,h:w};};f.h=true;return f;},
            row=V.map(function(c,i){return spot(i?at.x(c[0]):shapeAt(T,[left,yv])[0],i<nh?at.x(c[1]):shapeAt(T,[right,yv])[0],width(c),boxH(width(c)),H.length?x:null);}),
            col=H.map(function(c,i){
              var lo=i?at.y(c[0]):shapeAt(T,[xv,bottom])[1],hi=i<nv?at.y(c[1]):shapeAt(T,[xv,top])[1];
              /* Снаружи стекла число столбца ничему не мешает: по середине своей клетки. */
              if(out)return {cost:0,m:(lo+hi)/2,tight:width(c)+6>Math.abs(hi-lo),b:{x:x,y:Math.min(lo,hi),w:24,h:Math.abs(hi-lo)},out:true};
              return spot(lo,hi,width(c),boxV(width(c)),V.length?y:null);}),cost=out?1.5:0;
        row.concat(col).forEach(function(q){cost+=q.cost;});
        row.forEach(function(q){col.forEach(function(z){if(shapeSlopeBoxHit(q.b,z.b,2))cost+=2;});});
        if(!out&&H.length&&[.03,.97].some(function(k){return !fabPointInPoly([x,at.y(bottom+(top-bottom)*k)],glass);}))cost+=2;
        bars.forEach(function(b){if(!out&&b.h>b.w&&H.length&&on(b,x,null,4)||b.w>b.h&&V.length&&on(b,null,y,4))cost+=3;});
        return {cost:cost,x:xv,y:yv,h:row,v:col,outX:out?x:null};
      },best=null,
      xs=[at.x(left+(right-left)*.86)],ys=[at.y(bottom+(top-bottom)*.94)];
  if(H.length)(V.length?V:[[left,right]]).slice().reverse().forEach(function(c){xs.push(at.x(c[1])-7,at.x(c[0])+40);});
  if(outX!=null)xs.push(outX);
  if(V.length)(H.length?H:[[bottom,top]]).slice().reverse().forEach(function(c){ys.push(at.y(c[1])+36,at.y(c[0])-10);});
  /* Обычное место свободно — дальше не ищем. */
  ys.forEach(function(y,j){xs.forEach(function(x,i){if(best&&best.cost<1)return;var q=plan(x,y);q.cost+=(i+j)*.05;if(!best||q.cost<best.cost)best=q;});});
  return best;
}
/* Бары раскладки на чертеже — число на них не встаёт. */
function shapeMuntinBoxes(T){
  var got=shapeMuntinGeoForDraft();if(!got||!(+got.geo.face>0))return [];
  var g=got.geo,half=g.face/2,at=shapeMuntinAt(T),box=function(l,t,r,d){return {x:l,y:t,w:r-l,h:d-t};};
  return (g.verticalSegments||[]).map(function(s){return box(at.x(s.x-half),shapeAt(T,[s.x,s.y2])[1],at.x(s.x+half),shapeAt(T,[s.x,s.y1])[1]);})
    .concat((g.horizontalSegments||[]).map(function(s){return box(shapeAt(T,[s.x1,s.y])[0],at.y(s.y+half),shapeAt(T,[s.x2,s.y])[0],at.y(s.y-half));}));
}
function shapeMuntinSightlineSvg(T,g,half){
  var b=T.b,out='',at=shapeMuntinAt(T);
  var ix=Math.max(0,+g.ix||0),iy=Math.max(0,+g.iy||0);
  var left=b.minX+ix,right=b.maxX-ix,bottom=b.minY+iy,top=b.maxY-iy;
  if(!(right>left&&top>bottom))return '';
  /* Пунктира зазора нет: его край показывает чёрная полоса зазора (shapeMuntinGapSvg; владелец, 08.12.2026). */
  /* Конец размера: у бара — по бару, у края — по самой кромке. */
  var end=function(x,y,lo,hi,k){var v=k?y:x;return v>lo+1e-6&&v<hi-1e-6?(k?at.y(y):at.x(x)):shapeAt(T,[x,y])[k];};
  var dimH=function(id,x1,x2,y,value,cls,q){
    if(!(value>1/64))return '';
    var yy=at.y(y),a=end(x1,y,left,right,0),c=end(x2,y,left,right,0),text=shapeMbText(T,value);
    if(Math.abs(c-a)<6)return '';
    return shapeDimChainSvg({id:SHAPE_MUNTIN_DIM+id,axis:'h',vertical:false,cls:cls,selected:true,T:T,
      a:[a,yy],b:[c,yy],pos:yy,dir:-1,side:-1,text:text,mid:q&&q.m,upright:!!(q&&q.tight),cell:true,free:true,raw:true});
  };
  var dimV=function(id,y1,y2,x,value,cls,q){
    if(!(value>1/64))return '';
    var xx=at.x(x),a=end(x,y1,bottom,top,1),c=end(x,y2,bottom,top,1),text=shapeMbText(T,value);
    if(Math.abs(c-a)<6)return '';
    return shapeDimChainSvg({id:SHAPE_MUNTIN_DIM+id,axis:'v',vertical:true,cls:cls,selected:true,T:T,
      a:[xx,a],b:[xx,c],pos:xx,dir:-1,side:-1,text:text,mid:q&&q.m,flat:!!(q&&q.tight),cell:true,free:true,raw:true});
  };
  var v=(g.v||[]).slice().sort(function(a,c){return a-c;});
  var h=(g.h||[]).slice().sort(function(a,c){return a-c;});
  var box=shapeBoxPx(T),outX=h.length?box.left-SHAPE_MUNTIN_COL_GAP:null;
  var place=shapeMuntinDimPlace(T,at,half,left,right,bottom,top,v,h,outX),rowY=place.y,colX=place.x;
  /* Столбец снаружи слева: линия за кромкой, выносные от кромки, число наружу. */
  T.munLeft=place.outX!=null;
  if(place.outX!=null){
    var oX=place.outX,edge=box.left;
    dimV=function(id,y1,y2,x,value,cls,q){
      if(!(value>1/64))return '';
      var a=end(left,y1,bottom,top,1),c=end(left,y2,bottom,top,1),text=shapeMbText(T,value);
      if(Math.abs(c-a)<6)return '';
      return shapeDimChainSvg({id:SHAPE_MUNTIN_DIM+id,axis:'v',vertical:true,cls:cls,selected:true,T:T,
        a:[edge,a],b:[edge,c],pos:oX,dir:-1,side:-1,text:text,mid:q&&q.m,flat:!!(q&&q.tight),witness:true,cell:true,free:true,raw:true});
    };
  }
  /* Зазор подписан отдельно — по нему видно, откуда идёт отсчёт; число — за кромкой. */
  out+=dimH('gx',b.minX,left,rowY,ix,'gap',{m:shapeAt(T,[b.minX,rowY])[0]-11,tight:true});
  out+=dimV('gy',b.minY,bottom,colX,iy,'gap',{m:shapeAt(T,[colX,b.minY])[1]+11,tight:true});
  var prev=left,n=0;
  v.forEach(function(x){out+=dimH('cv'+(++n),prev,x-half,rowY,x-half-prev,'clear',place.h[n-1]);prev=x+half;});
  if(v.length)out+=dimH('cv'+(++n),prev,right,rowY,right-prev,'clear',place.h[n-1]);
  prev=bottom;n=0;
  h.forEach(function(y){out+=dimV('ch'+(++n),prev,y-half,colX,y-half-prev,'clear',place.v[n-1]);prev=y+half;});
  if(h.length)out+=dimV('ch'+(++n),prev,top,colX,top-prev,'clear',place.v[n-1]);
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
      a:[shapeAt(T,[ctx.left,ctx.top])[0],y],b:[ctx.at.x(x-half),y],pos:y,dir:-1,side:-1,text:shapeMbText(T,value),free:true,raw:true});
  });
  h.forEach(function(y,i){
    if(i===0||!(ph>0))return;
    var value=(y-half)-ctx.bottom;
    if(!(value>1/64))return;
    var x=glassRight+i*ph;
    out+=shapeDimChainSvg({id:ctx.dimId+'rh'+(i+1),axis:'v',vertical:true,cls:'run',selected:true,T:T,
      a:[x,shapeAt(T,[ctx.right,ctx.bottom])[1]],b:[x,ctx.at.y(y-half)],pos:x,dir:1,side:1,text:shapeMbText(T,value),free:true,raw:true});
  });
  return out;
}
/* Баров стало меньше — оформление исчезнувших размеров осталось бы мусором в
   форме и вернулось бы, когда бар снова добавят. */
function shapeMuntinPruneDims(){
  if(!sDraft)return;var all=sDraft.dims||{};
  var m=sDraft.muntin,live={};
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
  if(lay&&typeof lay==='object')Object.keys(lay).forEach(function(id){var k=String(id).replace(/^mm:/,'').replace(/\|line$/,'');if(k.indexOf(SHAPE_MUNTIN_DIM)===0&&!live[k])delete lay[id];});
}
function shapeDrawnProductionBody(svg,T,interactive){
  /* Стрелку размера объявляем один раз: метки объявляют её сами, а если меток
     нет — её объявляет блок выреза, иначе линии остались бы без наконечников. */
  var marks=shapeManufacturingMarkersSvg(null,T),cuts=shapeCutoutDimsSvg(T),annotations=shapeAnnotationDimsSvg(T),dims=cuts+annotations;
  /* Бары — в камере юнита: на листе одного стекла их нет. */
  /* Размерам раскладки стрелка нужна и без меток и вырезов (владелец, 09.12.2026: «нет штампа — нет стрелочек»). */
  var bars=T.lite&&!T.unit?'':shapeMuntinBarsSvg(T);
  var extra=bars+marks+((dims||bars)&&!marks?shapeDimArrowDefs():'')+dims;
  if(extra)svg=svg.replace('</svg>',extra+'</svg>');
  if(interactive)svg=svg.replace('<svg ','<svg class="shape-drawn-production-interactive'+(sManufacturingPlace?' placing':'')+'" '+onAct('click',shapePlaceManufacturingFromEvent,EVENT,EL)+' '+onAct('pointerdown',shapeStampPointerDown,EVENT,EL)+' ');
  return svg;
}
function shapePreviewMarkup(r){
  if(r&&r.externalFile){
    var source=(r.definition&&r.definition.source)||shapeNormalizeSource(null),cutting=sView==='cutting',svg=r.sourceValid?shapeDxfPreviewSvg(source,!cutting):'';
    var title=cutting?'CUTTING DXF · source file':'Production Drawing · DXF';
    var note=cutting?'This is the clean contour of the external DXF used as the cutting source. Clamp / Hinge / Hole marks from ERP are intentionally NOT shown here.':(sManufacturingPlace?'Click inside the contour to place '+esc(shapeManufacturingItemTitle(sManufacturingPlace.type))+'.':'The contour is read from Fusion 360. Red lines show the maximum bounding size; colored marks are Manufacturing items and do not modify the Cutting DXF.');
    return `<div class='shape-dxf-preview visual ${cutting?'cutting-source-view':''}'><div class='shape-dxf-preview-title'><b>${esc(title)}</b><span>${esc(note)}</span></div>${svg||'<div class="module-invalid">DXF preview unavailable</div>'}${source.fileName?`<div class='shape-dxf-preview-file'><span data-raw>${raw(source.fileName)}</span><small data-raw>${esc(shapeFileSizeText(source.fileSize))}</small>${cutting?'<b>→ CUTTING SOURCE</b>':''}</div>`:''}</div>`;
  }
  if(sView==='production')return shapeDrawnProductionSvg(r,true);
  if(sView==='cutting')return ShapeModule.cuttingSvg(r);
  return shapeDrawnProductionSvg(r,true);
}
/* Требования производства одной строкой на одинаковую работу: 21 отверстие
   3/8″ — «Drill Hole Ø 3/8 × 21», а не 21 строка «Drill Hole» (владелец,
   18.10: «заспамило»). И у конструктора, и у DXF. */
function shapeRequirementRows(req){
  var out=[];
  req.forEach(function(q){
    var p=q.params||{},dia=+p.diameter>0?' Ø '+shapeDrawingDim(+p.diameter):'',label=String(q.operation||'').replace(/ × \d+$/,'')+dia+(q.edgeIds?' · '+q.edgeIds.join(', '):''),n=+p.count>1?+p.count:1;
    var g=out.find(function(x){return x.stationClass===q.stationClass&&x.label===label;});
    if(g)g.n+=n;else out.push({stationClass:q.stationClass,label:label,n:n});
  });
  return out;
}
function shapeDerivedHTML(r){
  if(r&&r.externalFile){
    if(!r.sourceValid){var sourceErrors=(r.errors&&r.errors.length?r.errors:[r.reason||'Invalid DXF source']);return `<div class='validation-box badbox'><b>DXF file error</b>${sourceErrors.map(function(x){return '<div>'+esc(String(x||''))+'</div>';}).join('')}</div>`;}
    return `<div class='smart-kpis'><div><span>Width</span><b>${dimIn16(r.width)}</b></div><div><span>Height</span><b>${dimIn16(r.height)}</b></div><div><span>Billable area</span><b>${(r.billableArea/144).toFixed(2)} ft²</b></div><div><span>Grid</span><b>1/16″</b></div></div>
      <div class='validation-box okbox'><b>DXF validated and accepted</b><div>Dimensions are rounded to the nearest 1/16″. Billable area is calculated from the Width × Height bounding rectangle. The original DXF contents are not stored in localStorage.</div></div>`;
  }
  if(!r.valid){
    var errors=(r.errors&&r.errors.length?r.errors:[r.reason||'Invalid Shape']);
    return `<div class='validation-box badbox'><b>Geometry error</b>${errors.map(function(x){return '<div>'+esc(String(x||''))+'</div>';}).join('')}</div>`;
  }
  var req=r.requirements||[],warns=r.warns||[];
  return `<div class='smart-kpis'><div><span>Finished</span><b>${dimIn16(r.width)} × ${dimIn16(r.height)}</b></div><div><span>Net area</span><b>${(r.area/144).toFixed(2)} ft²</b></div><div><span>Perimeter</span><b>${dimIn16(r.perimeter)}</b></div><div><span>Cut size</span><b>${dimIn16(r.cutting.width)} × ${dimIn16(r.cutting.height)}</b></div>${r.cutting.safetyBorder&&r.cutting.safetyBorder.applies?`<div><span>Safety Border</span><b>${r.cutting.safetyBorder.manualRequired?'not set':dimIn16(r.cutting.safetyBorder.value)+' · '+esc(r.cutting.safetyBorder.state)}</b></div><div><span>Billable footprint</span><b>${dimIn16(r.cutting.footprint.width)} × ${dimIn16(r.cutting.footprint.height)}</b></div>`:''}</div>
    ${sView==='cutting'&&typeof shapeProdBorderField==='function'?shapeProdBorderField():''}
    ${sView==='cutting'&&typeof shapeProdAllowanceField==='function'?shapeProdAllowanceField():''}
    <div class='shape-requirements ${req.length?'':'empty'}'><b>Manufacturing requirements</b>${req.length?shapeRequirementRows(req).map(function(q){return `<span><i>${esc(q.stationClass)}</i> ${esc(q.label)}${q.n>1?' × '+q.n:''}</span>`;}).join(''):'<span>No additional operations</span>'}</div>
    ${warns.length?`<div class='validation-box warnbox'>${warns.map(function(w){return esc(String(w||''));}).join('<br>')}</div>`:`<div class='validation-box okbox'>Contour valid · Production Drawing and Cutting Geometry synchronized · ${esc(r.fingerprint)}</div>`}`;
}
/* Открытое меню подписи или размера — поверх всего листа на том же месте: размеры раскладки и фурнитуры рисуются позже
   и закрывали его кнопки (аудит подписей 08.12.2026). Узел меню переезжает в конец своего SVG в обёртке с прежним
   преобразованием родителей — место на экране то же, обработчики на атрибутах остаются. */
function shapeMenusOnTop(){
  if(typeof document==='undefined')return;
  var menus=document.querySelectorAll('#shapeLivePreview svg .shape-dim-menu');if(!menus.length)SHAPE_LAYOUT_MENU_SHEET={};
  menus.forEach(function(m){
    var svg=m.ownerSVGElement,par=m.parentNode;if(!svg||!par||par.hasAttribute&&par.hasAttribute('data-menu-top'))return;
    var a=par.getCTM&&par.getCTM(),s=svg.getCTM&&svg.getCTM();if(!a||!s)return;
    /* Меню всегда прямое (у цепочки на скосе — тоже) и для той же подписи стоит на листе там, где открылось: − / + / ↔ / ↕
       меняют линию, а кнопка остаётся под мышью (владелец 11.12.2026). */
    var x=s.inverse().multiply(a),g=document.createElementNS('http://www.w3.org/2000/svg','g'),b=m.getBBox?m.getBBox():{x:0,y:0,width:0,height:0},
        cx=b.x+b.width/2,cy=b.y+b.height/2,px=x.a*cx+x.c*cy+x.e,py=x.b*cx+x.d*cy+x.f,k=m.getAttribute('data-menu-key');
    if(k!=null){var pin=SHAPE_LAYOUT_MENU_SHEET[k];if(pin){px=pin[0];py=pin[1];}else{SHAPE_LAYOUT_MENU_SHEET={};SHAPE_LAYOUT_MENU_SHEET[k]=[px,py];}}
    g.setAttribute('data-menu-top','');g.setAttribute('transform','translate('+(px-cx)+' '+(py-cy)+')');svg.appendChild(g);g.appendChild(m);
  });
}
function refreshShapeEditor(){
  if(!sDraft)return;shapeCenterSync();var r=shapeDraftResult(),p=document.getElementById('shapeLivePreview'),d=document.getElementById('shapeLiveDerived');
  if(p){p.innerHTML=shapePreviewMarkup(r);shapeMenusOnTop();shapeLayoutKeepFocus();}if(d)d.innerHTML=shapeDerivedHTML(r);
  var hidden=document.getElementById('shapeHiddenMetricControls');
  if(!hidden&&p&&p.parentNode){hidden=document.createElement('div');hidden.id='shapeHiddenMetricControls';p.parentNode.insertBefore(hidden,p);}
  if(hidden)hidden.innerHTML=shapeMetricHiddenControlsHTML(r);
  /* Набор файлов зависит от открытого листа: на чертеже свои, на резке свои.
     Переключение вкладки идёт через refreshShapeEditor, а не через render(),
     поэтому блок надо обновлять здесь — иначе кнопки остаются от того листа,
     на котором редактор открыли. */
  var art=document.querySelector('.shape-artifacts');if(art)art.outerHTML=shapeArtifacts(r);
  /* Мини-превью живёт в ЛЕВОЙ колонке, которую этот обход не перерисовывает.
     Без явного обновления оно застывало на прошлом рендере и показывало
     «невалидна» уже после того, как фигуру починили. */
  var mp=document.getElementById('shapeMiniPreview');if(mp)mp.innerHTML=shapeMiniPreview();
  /* Topology inputs (especially a newly selected notch) can temporarily make
     the contour invalid. Keep Edge processing in the DOM and refresh its
     contents without rebuilding a field currently being edited inside it. */
  var ew=document.getElementById('shapeEdgeworkEditor'),actNow=document.activeElement;
  if(ew&&!(actNow&&ew.contains(actNow))){var ewBox=document.createElement('div');ewBox.innerHTML=shapeEdgeworkEditor();var ewNext=ewBox.firstElementChild;if(ewNext)ew.replaceWith(ewNext);}
  /* Перерисовываем только SVG-иконки и вычисляемые readonly-ячейки: полный
     ререндер левой колонки сбил бы фокус в поле, где сейчас печатают. */
  ['A','B','C','D'].forEach(function(e){var el=document.getElementById('oi_'+e);if(el)el.innerHTML=shapeOutageIcon(e);});
  /* Размер живёт сразу в двух местах — в шапке и в матрице, — а подсказка у C
     показывает фактическую высоту. Всё это надо подтягивать здесь, иначе поле,
     в котором сейчас НЕ печатают, остаётся со старым значением: набрали 50 в
     матрице, а в шапке всё ещё 36. Поле под кареткой не трогаем никогда. */
  var act=document.activeElement;
  function syncField(id,val,asPlaceholder){
    var el=document.getElementById(id);if(!el||el===act)return;
    if(asPlaceholder)el.setAttribute('placeholder',val);else el.value=val;
  }
  if(sDraft.type==='smart'){
    var bs=r.valid&&r.base;
    syncField('emDlen',bs?dimIn16(bs.Dlen):'AUTO');
    syncField('emDout',bs?dimIn16(bs.Dout):'0');
    syncField('emDpast',bs?dimIn16(bs.DpastOut):'—');
    syncField('emClen',shapeCEffective(),true);
    syncField('shapeCField',shapeCEffective(),true);
    syncField('emClen',sDraft.smart.C.len||'');
    syncField('shapeCField',sDraft.smart.C.len||'');
  }
  syncField('emAlen',sDraft.h);syncField('shapeHField',sDraft.h);
  syncField('emBlen',sDraft.w);syncField('shapeWField',sDraft.w);
  if(sDraft.type==='parallelogram')shapeParaRefresh();
  if(sDraft.type==='triangle')shapeTriRefresh();
  if(sDraft.type==='polygon')shapePolyRefresh();
  if(sDraft.type==='custom')shapeCustomApplyResolved();
  shapeMarkFields();shapeFitPreview();
  document.querySelectorAll('[data-shape-view]').forEach(function(b){b.classList.toggle('on',b.getAttribute('data-shape-view')===sView);});
  /* У DXF мм есть с 25.11.2026 — кнопка гаснет только на вкладке реза. Раньше
     здесь стоял запрет для DXF: после Cutting DXF кнопка мм оставалась
     выключенной и на Production Drawing. */
  var metricButton=document.querySelector('.shape-metric-toggle'),metricOff=sView==='cutting';
  if(metricButton){metricButton.disabled=metricOff;metricButton.classList.toggle('on',sMetricDetail&&!metricOff);metricButton.setAttribute('aria-pressed',sMetricDetail&&!metricOff?'true':'false');}

}

/* ---------- Матрица Edge ----------
   Одна таблица на все стороны: колонка = ребро, строка = параметр. Так видно
   всю фигуру разом, а не четыре отдельные карточки. Цвет буквы совпадает
   с цветом ребра на чертеже — опознание идёт по цвету, а не по подписи. */
function shapeEdgeIsVert(e){return e==='A'||e==='C';}
/* Цвет стороны на экране редактора. Цвета сторон подобраны для белой бумаги;
   в тёмной теме к ним подмешан светлый текст (--edge-mix), иначе синюю A и
   лиловую D не видно на тёмном. Чертёж и печать берут shapeEdgeColor как есть. */
function shapeEdgeInk(e){return 'color-mix(in srgb,'+shapeEdgeColor(e)+' var(--edge-mix),var(--text))';}
/* Превью формы выноса: прямое ребро, простой уклон или локоть. */
function shapeOutageIcon(edge){
  var m=sDraft.smart,s=m[edge]||{},vert=shapeEdgeIsVert(edge),W=44,H=30,pad=5,col=shapeEdgeInk(edge),d;
  function seg(x1,y1,x2,y2){return '<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" style="stroke:'+col+'" stroke-width="1.8" stroke-linecap="round"/>';}
  /* Простого уклона у D нет: без локтей её форма целиком задана концами, и
     выбирать нечего — рисуем прямую. С локтями показываем заданный излом;
     уход второго отрезка выводится, поэтому в превью он идёт ровно. */
  if(edge==='D'&&!m.elbowsOn){d=seg(pad,H/2,W-pad,H/2);return `<svg viewBox='0 0 ${W} ${H}' class='outage-icon'>${d}</svg>`;}
  var o=ssNN(s.out),lean=o>0?7:0;
  if(m.elbowsOn){
    var E=s.elbow||{},M=ssMode(E.mode)||{s1:0,s2:0},h=ssNN(E.elbowLen),to=ssNN(E.to),past=ssNN(E.past);
    var a=to>0?M.s1*6:0,b=a+(past>0?M.s2*6:0),mid=h>0?0.45:1;
    if(vert)d=seg(W/2+a,pad,W/2+(h>0?a:b),pad+(H-2*pad)*mid)+(h>0?seg(W/2+a,pad+(H-2*pad)*mid,W/2+b,H-pad):'');
    else d=seg(pad,H/2-a,pad+(W-2*pad)*mid,H/2-(h>0?a:b))+(h>0?seg(pad+(W-2*pad)*mid,H/2-a,W-pad,H/2-b):'');
  }else{
    var sgn=vert?(s.dir==='right'?1:s.dir==='left'?-1:0):(s.dir==='up'?-1:s.dir==='down'?1:0);
    if(vert)d=seg(W/2,pad,W/2+sgn*lean,H-pad);
    else d=seg(pad,H/2,W-pad,H/2+sgn*lean);
  }
  return `<svg viewBox='0 0 ${W} ${H}' class='outage-icon'>${d}</svg>`;
}
/* Пустое C означает «правая сторона как A» — это подстановка, а не расчёт.
   Раньше в поле стояло слово AUTO, и фактический размер правой стороны не был
   виден нигде: оператор должен был держать в голове, чему он равен. Показываем
   само число. Связь с A сохраняется — поменяли высоту, подсказка поехала за ней.
   Автоматически считается только D, у неё и поля длины нет. */
function shapeCEffective(){
  var r=fabParseDimStrict(sDraft.h);
  return r.ok&&r.v>0?dimIn16(r.v):'= A';
}
/* Размеры в шапке нужны только тем типам, у которых НЕТ матрицы рёбер.
   У Smart-Shape матрица уже содержит A, B и C — шапка повторяла те же три числа
   вторым набором полей, и одно и то же приходилось вводить дважды. Круг,
   прямоугольник и остальные пресеты матрицы не имеют, им шапка остаётся. */
function shapeMasterSizeFields(){
  if(sDraft.type==='smart')return '';
  if(sDraft.type==='parallelogram')return shapeParaMasterSizeFields();
  if(sDraft.type==='triangle')return shapeTriMasterSizeFields();
  if(sDraft.type==='polygon')return shapePolyMasterSizeFields();
  if(sDraft.type==='custom')return shapeCustomMasterSizeFields();
  var w=`<div><label>${sDraft.type==='circle'?'Diameter':'B · Width'}</label><input id='shapeWField' value='${esc(sDraft.w)}' ${onAct('input',setShapeField,'w',EL_VALUE)}></div>`;
  var h=sDraft.type==='circle'?'':`<div><label>${sDraft.type==='raked'?'Long Height':'A · Height'}</label><input id='shapeHField' value='${esc(sDraft.h)}' ${onAct('input',setShapeField,'h',EL_VALUE)}></div>`;
  return w+h;
}
function shapeEdgeMatrix(){
  var m=sDraft.smart,cols=['A','B','C','D'],r=shapeDraftResult(),base=(r.valid&&r.base)||null;
  var head=cols.map(function(e){return `<span class='em-col' style='color:${shapeEdgeInk(e)}'>${e}</span>`;}).join('');
  function cell(e,html){return `<span class='em-cell'>${html}</span>`;}
  function lengthCell(e){
    if(e==='A')return cell(e,`<input id='emAlen' data-vfield='len' value='${esc(sDraft.h)}' ${onAct('input',setShapeField,'h',EL_VALUE)}>`);
    if(e==='B')return cell(e,`<input id='emBlen' data-vfield='len' value='${esc(sDraft.w)}' ${onAct('input',setShapeField,'w',EL_VALUE)}>`);
    if(e==='C')return cell(e,`<input id='emClen' data-vfield='num' data-live-placeholder value='${esc(m.C.len||'')}' placeholder='${esc(shapeCEffective())}' ${onAct('input',setShapeC,EL_VALUE)}>`);
    return cell(e,`<input class='ro' id='emDlen' readonly value='${base?esc(dimIn16(base.Dlen)):'AUTO'}'>`);
  }
  var rows=[{k:'Length',cells:cols.map(lengthCell).join('')}];
  if(!m.elbowsOn){
    rows.push({k:'Out of plumb / level',cells:cols.map(function(e){
      return e==='D'?cell(e,`<input class='ro' id='emDout' readonly value='${base?esc(dimIn16(base.Dout)):'0'}'>`)
        :cell(e,`<input data-vfield='num' value='${esc(m[e].out||'0')}' ${onAct('input',setShapeSimple,String(e),'out',EL_VALUE)} ${onAct('blur',shapeZeroIfEmpty,EL)}>`);
    }).join('')});
    rows.push({k:'Define Outage',cells:cols.map(function(e){
      if(e==='D')return cell(e,`<div class='outage-pick ro'>${shapeOutageIcon(e)}</div>`);
      var vert=shapeEdgeIsVert(e),opts=vert?[['','—'],['left','← Left'],['right','→ Right']]:[['','—'],['up','↑ Up'],['down','↓ Down']];
      return cell(e,`<div class='outage-pick'><span class='oi' id='oi_${e}'>${shapeOutageIcon(e)}</span><select ${onAct('change',setShapeSimple,String(e),'dir',EL_VALUE)}>${opts.map(function(x){return `<option value='${x[0]}' ${(m[e].dir||'')===x[0]?'selected':''}>${x[1]}</option>`;}).join('')}</select></div>`);
    }).join('')});
  }else{
    /* У D вводятся только положение излома и уход ПЕРВОГО отрезка. Уход второго
       выводится из замыкания контура — концы стороны заданы верхом A и верхом C,
       поэтому ячейка «Outage past elbow» у неё остаётся показывающей. */
    [['to','Outage to elbow'],['elbowLen','Elbow length'],['past','Outage past elbow']].forEach(function(f){
      rows.push({k:f[1],cells:cols.map(function(e){
        if(e==='D'&&f[0]==='past')return cell(e,`<input id='emDpast' class='ro' readonly value='${base?esc(dimIn16(base.DpastOut)):'—'}'>`);
        return cell(e,`<input data-vfield='num' value='${esc(m[e].elbow[f[0]]||'0')}' ${onAct('input',setShapeElbow,String(e),String(f[0]),EL_VALUE)} ${onAct('blur',shapeZeroIfEmpty,EL)}>`);
      }).join('')});
    });
    rows.push({k:'Elbow form',cells:cols.map(function(e){
      /* Для D значим только знак первого отрезка: второй досчитывается. Поэтому
         вместо четырёх режимов даём два и называем их по смыслу — вверх/вниз
         от уровня, как спрашивают на замере. */
      var opts=e==='D'?[['','—'],['m1','↑ Up'],['m3','↓ Down']]
        :[['','—']].concat(SS_MODES.map(function(x){return [x.id,x.id.toUpperCase()+' · '+(x.s1>0?'+':'−')+'/'+(x.s2>0?'+':'−')];}));
      return cell(e,`<div class='outage-pick'><span class='oi' id='oi_${e}'>${shapeOutageIcon(e)}</span><select ${onAct('change',setShapeElbow,String(e),'mode',EL_VALUE)}>${opts.map(function(x){return `<option value='${x[0]}' ${(m[e].elbow.mode||'')===x[0]?'selected':''}>${x[1]}</option>`;}).join('')}</select></div>`);
    }).join('')});
  }
  return `<div class='edge-matrix'>
    <div class='em-row em-head'><span class='em-key'>Edge</span>${head}</div>
    ${rows.map(function(x){return `<div class='em-row'><span class='em-key'>${esc(x.k)}</span>${x.cells}</div>`;}).join('')}
    <div class='em-row em-foot'><span class='em-key'><button class='${m.elbowsOn?'on':''}' ${onAct('click',setShapeElbows,!m.elbowsOn)}>${m.elbowsOn?'Hide Elbows':'Show Elbows'}</button></span><span class='em-note'>${m.elbowsOn?'compound edge break · on D the length and the outage past the elbow are calculated automatically':'simple edge slope · D is calculated automatically'}</span></div>
  </div>`;
}
/* Визуальная область: угловые блоки иконками вокруг превью фигуры. */
function shapeCornerTile(c){
  var t=sDraft.smart.corners[c],on=t!=='none';
  var g={tl:'M6 26 L6 6 L26 6',tr:'M6 6 L26 6 L26 26',bl:'M6 6 L6 26 L26 26',br:'M26 6 L26 26 L6 26'}[c];
  return `<div class='corner-tile ${on?'on':''}'><svg viewBox='0 0 32 32'><path d='${g}' fill='none' stroke='currentColor' stroke-width='2.4'/></svg>
    <select ${onAct('change',setShapeCorner,String(c),EL_VALUE)}>${SS_CORNERS.map(function(x){return `<option value='${x[0]}' ${t===x[0]?'selected':''}>${x[1]}</option>`;}).join('')}</select></div>`;
}
function shapeMiniPreview(){
  var r=shapeDraftResult();
  if(!r.valid)return `<div class='mini-shape bad'>invalid</div>`;
  var b=fabEdgeBounds(r.points),W=Math.max(.001,b.maxX-b.minX),H=Math.max(.001,b.maxY-b.minY),vw=150,vh=150,pad=12;
  var sc=Math.min((vw-2*pad)/W,(vh-2*pad)/H),dw=W*sc,dh=H*sc,x0=(vw-dw)/2,y0=(vh-dh)/2;
  function X(x){return x0+(x-b.minX)*sc;}function Y(y){return y0+dh-(y-b.minY)*sc;}
  var lines=(r.geometry.edges||[]).map(function(e){
    return '<line x1="'+X(e.p1[0])+'" y1="'+Y(e.p1[1])+'" x2="'+X(e.p2[0])+'" y2="'+Y(e.p2[1])+'" style="stroke:'+shapeEdgeInk(e.id)+'" stroke-width="1.8"/>';
  }).join('');
  return `<svg class='mini-shape' viewBox='0 0 ${vw} ${vh}'>${lines}</svg>`;
}
function shapeSmartVisual(){
  return `<div class='smart-visual'>
    <div class='cv tl'>${shapeCornerTile('tl')}</div><div class='cv top' id='shapeMiniPreview'>${shapeMiniPreview()}</div><div class='cv tr'>${shapeCornerTile('tr')}</div>
    <div class='cv bl'>${shapeCornerTile('bl')}</div><div class='cv bot'></div><div class='cv br'>${shapeCornerTile('br')}</div>
  </div>`;
}
/* Матрица рёбер нотча: строка = ребро, колонки = длина / скос / направление.
   Одна раскладка на все углы — так видно, какое ребро куда уходит, без
   переключения между четырьмя разными карточками. */
function shapeNotchMatrix(map){
  var byCorner={};
  map.forEach(function(e){(byCorner[e.corner]=byCorner[e.corner]||[]).push(e);});
  return SS_ORDER.filter(function(c){return byCorner[c];}).map(function(c){
    return `<div class='notch-block'><div class='notch-head'><b>${c.toUpperCase()}</b><span>${byCorner[c].length} edges</span></div>
      <div class='notch-row notch-head-row'><span>Edge</span><span>Length</span><span>Skew</span><span>Direction</span></div>
      ${byCorner[c].map(function(e){
        var x=sDraft.smart.extraEdges[e.id]||{},vert=e.axis==='v';
        var dirs=vert?[['left','← left'],['right','→ right']]:[['up','↑ up'],['down','↓ down']];
        var skewed=ssNN(x.out)>0&&x.dir;
        return `<div class='notch-row${skewed?' skewed':''}'>
          <span class='notch-id'>${e.id}<small>${vert?'vertical':'horizontal'}</small></span>
          <input data-vfield='len' value='${esc(x.len||'')}' placeholder='0' ${onAct('input',setShapeExtra,String(e.id),EL_VALUE)}>
          <input data-vfield='num' value='${esc(x.out||'0')}' placeholder='0' ${onAct('input',setShapeExtraOut,String(e.id),'out',EL_VALUE)} ${onAct('blur',shapeZeroIfEmpty,EL)} data-i18n-title='${vert?'out of plumb':'out of level'}'>
          <select ${onAct('change',setShapeExtraOut,String(e.id),'dir',EL_VALUE)}><option value=''>—</option>${dirs.map(function(d){return `<option value='${d[0]}' ${x.dir===d[0]?'selected':''}>${d[1]}</option>`;}).join('')}</select>
        </div>`;
      }).join('')}</div>`;
  }).join('');
}
/* Оба угловых блока — размеры рёбер нотча и координаты углов — принадлежат
   одному состоянию: угловой блок выбран или нет. Пока ни один угол не выбран,
   оба скрыты целиком, без заглушек. Если значения уже введены, блоки остаются
   видимыми, чтобы данные нельзя было потерять из виду. */
function shapeCornerSectionsVisible(){
  var m=sDraft.smart;
  return SS_ORDER.some(function(c){return m.corners[c]!=='none';});
}
/* Пустое поле там, где ноль осмысленный (уклон, вынос, координата угла),
   само становится нулём при уходе из поля: иначе фигура «ломается» на пустом
   месте и приходится искать, где именно не хватает нуля. */
function shapeZeroIfEmpty(el){
  if(String(el.value).trim()!=='')return;
  el.value='0';
  el.dispatchEvent(new Event('input',{bubbles:true}));
}
/* Подсветка проблемных полей. Работает без ререндера левой колонки, поэтому
   не сбивает фокус: пересчитываем только классы по текущим значениям. */
function shapeMarkFields(){
  document.querySelectorAll('#shapeEditorRoot [data-vfield]').forEach(function(el){
    var kind=el.getAttribute('data-vfield'),v=String(el.value==null?'':el.value).trim(),bad;
    if(kind==='len')bad=!(inch(v)>0);
    else if(kind==='angle')bad=!(v!==''&&isFinite(+v)&&+v>=0&&+v<90);
    else bad=(v!==''&&!fabParseDimStrict(v).ok);
    el.classList.toggle('bad',!!bad);
  });
}
/* Чертёж подгоняется под то, что реально осталось от экрана. CSS этого не
   знает: сверху ещё шапка приложения и заголовок редактора, и фиксированная
   формула либо резала чертёж, либо уводила его под сгиб. Берём СТАТИЧЕСКОЕ
   смещение панели (не текущий скролл), поэтому размер не скачет при прокрутке. */
function shapeFitPreview(){
  var box=document.getElementById('shapeLivePreview');if(!box)return;
  var svg=box.querySelector('svg');if(!svg)return;
  var top=box.getBoundingClientRect().top+(window.scrollY||0);
  var avail=Math.max(340,(window.innerHeight||800)-top-28);
  svg.style.maxHeight=Math.round(avail)+'px';
}
/* Чертёж для печатного листа. Лист несёт свою шапку и маршрут, поэтому
   чертёж рисуется без собственного заголовка и в чёрно-белом варианте: цех
   печатает ч/б, и цветом стороны там не различить — их называет буква на
   кромке. DXF из Fusion 360 (владелец, 26.09.2026: «выдадим ему чертёж») —
   его контур, габарит и отметки ERP, как на вкладке Production Drawing ·
   DXF; внутренних размеров нет — исходный файл ERP не хранит. */
function shapeSheetOk(r){return !!r&&(r.valid||!!(r.externalFile&&r.sourceValid));}
/* Единицы, кегли и вторые единицы — из настройки чертежа (Data → Forms →
   Drawing). Включённый на компьютере Metric detail печатает, как раньше,
   свой подробный мм-вид (возможность не снимаем, test/step-unit). */
function shapeSheetSvg(r,cutting,extra){
  if(cutting||sMetricDetail)return shapeSheetSvgBody(r,cutting,extra);
  return drawWithStyle(function(){return dimPrintAltSvg(shapeSheetSvgBody(r,cutting,extra));});
}
function shapeSheetSvgBody(r,cutting,extra){
  /* Лист одного стекла ступенчатого юнита — по его контуру, у DXF тоже. */
  if(!cutting&&extra&&extra.lite)return shapeDrawnProductionSvg(r,false,Object.assign({sheet:true},extra));
  if(!cutting&&extra&&extra.noStep&&!r.externalFile)return shapeDrawnProductionSvg(r,false,{sheet:true,noStep:true});
  if(r.externalFile){
    /* Лист DXF — тот же чертёж, что на экране (shape-production-ui). */
    if(!cutting&&typeof shapeProdDxfDrawingSvg==='function'){var drawn=shapeProdDxfDrawingSvg(false,true,!!(extra&&extra.noStep));if(drawn)return drawn;}
    /* Frit на печатном листе DXF — тот же образец и та же точка, что на экране. */
    var src=(r.definition&&r.definition.source)||sDraft.source,svg=shapeDxfPreviewSvg(src,!cutting,true);
    return cutting?svg:salesFritDecorateSvg(svg,sDraft,r,shapeDxfPreviewTransform(src));
  }
  return cutting?ShapeModule.cuttingSvg(r):shapeDrawnProductionSvg(r,false,{sheet:true});
}
/* Печать активной вкладки чертежа. Setup показывает Production Drawing,
   поэтому печатается он же — печатаем ровно то, что человек видит.
   which — у ступенчатого юнита (есть оффсет лайта): 'unit', номер лайта или
   'all' — лист юнита и листы всех стёкол (владелец, 20.10.2026: «только если
   есть какой-то оффсет — вариант печати лайтов; если всё базовое — нет»). */
var sPrintMenu=false;
function shapePrintMenuToggle(){sPrintMenu=!sPrintMenu;render();}
function shapeStepPrintLites(){
  if(sView==='cutting'||typeof salesShapeStepInfo!=='function'||(typeof salesBridge!=='undefined'&&salesBridge&&salesBridge.liteIndex!=null))return [];
  var line=shapeBridgeLine(),info=line&&sDraft?salesShapeStepInfo(sDraft,line,salesSheetOrder()):null;
  return info&&info.step?info.lites.map(function(l){return l.index;}):[];
}
function shapePrintButtonHTML(){
  var lites=shapeStepPrintLites();
  if(!lites.length)return `<button class='shape-print-btn' ${onAct('click',shapePrintDrawing)} title='Print drawing or save as PDF'>Print / PDF</button>`;
  return `<span class='doc-print-pick'><button class='shape-print-btn' data-shape-print-menu-btn ${onAct('click',shapePrintMenuToggle)} title='Print drawing or save as PDF'>Print / PDF ▾</button>${sPrintMenu?`<span class='doc-print-menu' data-shape-print-menu><button type='button' ${onAct('click',shapePrintDrawing,'unit')}>Unit</button>${lites.map(function(i){return `<button type='button' ${onAct('click',shapePrintDrawing,i)}>Lite ${i+1}</button>`;}).join('')}<button type='button' ${onAct('click',shapePrintDrawing,'all')}>All · ${lites.length+1}</button></span>`:''}</span>`;
}
function shapePrintDrawing(which){return mdWithPins(salesSheetOrder(),function(){return shapePrintDrawingOf(which);});}
function shapePrintDrawingOf(which){
  var r=shapeDraftResult(),e=document.getElementById('e_shape');
  if(sPrintMenu){sPrintMenu=false;render();}
  if(e)e.style.display='none';
  if(!shapeSheetOk(r)){if(e)fail(e,'Invalid geometry cannot be printed: '+(r.errors&&r.errors[0]||r.reason||''));return;}
  var cutting=sView==='cutting';
  var kind=cutting?(r.externalFile&&!shapeIsSketch(sDraft)?'CUTTING DXF':'CUTTING SHAPE'):'PRODUCTION DRAWING';
  var unit=salesShapeSheetHTML(sDraft,r,shapeSheetSvg(r,cutting),kind);
  if(which==null||which==='unit'||cutting){printSheet(unit,'',salesSheetFitDrawing);return;}
  var line=shapeBridgeLine(),step=line?salesShapeStepInfo(sDraft,line,salesSheetOrder()):null;
  var idx=which==='all'?shapeStepPrintLites():[+which];
  var sheets=idx.map(function(i){return salesStepLiteSheet(r,line,i,step);}).filter(function(x){return x&&x.html;}).map(function(x){return x.html;});
  printSheet((which==='all'?[unit]:[]).concat(sheets),'',salesSheetFitDrawing);
}
/* Снятый угловой блок уносит с собой свои рёбра E/F/G…, но обработка кромки по
   ним оставалась в edgeOps и навсегда роняла форму в «Edge processing references
   missing edge». Убрать её из интерфейса было нечем: строки такого ребра больше
   нет. Основные стороны A/B/C/D существуют всегда и не трогаются. */
/* Кромка ушла вместе с радиусом, вершиной или угловым блоком — уходит и всё, что к ней привязано: обработка, припуск,
   Safety border, Clean cut, лайты (обработка, отступ, припуск) и подписи её на листе (владелец 11.12.2026: удалил радиус
   крестиком — фигура «Invalid Shape: Edge processing references missing edge R:BR»). Только по явному действию: пока число
   радиуса стирают, чтобы ввести новое, кромки временно нет — её обработка не трогается. */
function shapeForgetEdges(ids){
  if(!sDraft||!ids||!ids.length)return;
  var gone={};ids.forEach(function(id){if(id)gone[String(id)]=1;});
  var drop=function(map){if(map&&typeof map==='object')Object.keys(map).forEach(function(id){if(gone[id])delete map[id];});};
  drop(sDraft.edgeOps);drop(sDraft.edgeAllowances);drop(sDraft.safetyBorderEdges);shapeMiForgetEdges(Object.keys(gone));
  if(Array.isArray(sDraft.edgeClean))sDraft.edgeClean=sDraft.edgeClean.filter(function(id){return !gone[id];});
  Object.keys(sDraft.lites||{}).forEach(function(k){var l=sDraft.lites[k]||{};drop(l.edgeOps);drop(l.inset);drop(l.edgeAllowances);});
  var m=sDraft.drawingLayout;if(m)Object.keys(m).forEach(function(key){var id=key.replace(/\|line$/,'').replace(/^(edge|op|radius|mm:edge):/,'');if(id!==key.replace(/\|line$/,'')&&gone[id])delete m[key];});
}
/* Новый радиус после AR · All around — та же основная обработка на его дуге: у всех остальных кромок она одна (раньше
   AR ставился только на кромки, которые уже были, и дуга оставалась без обработки — проверка 11.12.2026). Clean cut — так же. */
function shapeRadiusInheritAR(vertexId){
  if(!sDraft||!vertexId||typeof shapeGroups!=='function')return;
  var rid='R:'+vertexId,others=shapeGroups().filter(function(g){return String(g.id).indexOf('R:')!==0;});if(!others.length)return;
  var prim=function(id){var op=shapeEdgeOps(sDraft,id).find(function(o){return SHAPE_PRIMARY_FINISHES.indexOf(o.type)>=0;});return op?op.type:'';};
  var t=prim(others[0].id);
  if(t&&others.every(function(g){return prim(g.id)===t;})&&!prim(rid)){if(!sDraft.edgeOps)sDraft.edgeOps={};sDraft.edgeOps[rid]=shapeTogglePrimaryFinish(sDraft.edgeOps[rid]||[],t,true);}
  if(typeof shapeEdgesAllClean==='function'&&shapeEdgesAllClean(others.map(function(g){return g.id;}))&&typeof shapeSetEdgeClean==='function')shapeSetEdgeClean([rid],true);
}
/* Радиус на вершине, которой больше нет (удалили вершину Custom, сменили угловой блок Smart), уходит со своей кромкой. */
function shapeForgetDeadRadii(){
  if(!sDraft||!Array.isArray(sDraft.features))return;
  var geo=shapeDraftGeometry(),live={};(geo.vertices||[]).forEach(function(v){live[v.id]=1;});if(!(geo.vertices||[]).length)return;
  var dead=sDraft.features.filter(function(f){return f.type==='radius'&&f.vertexId&&!live[f.vertexId];});if(!dead.length)return;
  shapeForgetEdges(dead.map(function(f){return 'R:'+f.vertexId;}));
  sDraft.features=sDraft.features.filter(function(f){return dead.indexOf(f)<0;});
}
function shapePruneExtraEdgeOps(model){
  if(!model||!model.extraEdges)return;
  var live={A:1,B:1,C:1,D:1};Object.keys(model.extraEdges).forEach(function(id){live[id]=1;});
  /* Дуга живого радиуса — тоже кромка: CNC на ней снимался при каждой отрисовке (проверка 11.12.2026). */
  (sDraft.features||[]).forEach(function(f){if(f&&f.type==='radius'&&f.vertexId)live['R:'+f.vertexId]=1;});
  var drop=function(ops){if(ops)Object.keys(ops).forEach(function(id){if(!live[id])delete ops[id];});};
  drop(sDraft.edgeOps);
  Object.keys(sDraft.lites||{}).forEach(function(key){drop((sDraft.lites[key]||{}).edgeOps);});
}
function shapeSmartControls(){
  var S=shapeDraftLine();ssSyncExtra(S);sDraft.smart=S.shape.smart;shapePruneExtraEdgeOps(sDraft.smart);var map=ssEdgeMap(S).all;
  return `${shapeSmartVisual()}
    ${shapeEdgeMatrix()}
    ${shapeCornerSectionsVisible()?`<div class='extra-edges'><div class='corner-title'><b>Corner edge dimensions</b><span>each notch edge can be skewed independently</span></div>${map.length?shapeNotchMatrix(map):`<div class='empty compact'>Values appear when the corner block has edges</div>`}</div>`:''}`;
}
function shapeParaMasterSizeFields(){
  var q=shapeParaDraftValues(),derived=q.mode==='diagonal-angle';
  var wDerived=derived&&!q.sideways,hDerived=derived&&q.sideways;
  return `<div><label>B · Width${wDerived?' · calculated':''}</label><input id='shapeWField' data-vfield='len' class='${wDerived?'ro':''}' ${wDerived?'readonly':''} value='${esc(wDerived&&q.ok?shapeParaDimText(q.width):sDraft.w)}' ${onAct('input',setShapeField,'w',EL_VALUE)}></div>
    <div><label>A · Height${hDerived?' · calculated':''}</label><input id='shapeHField' data-vfield='len' class='${hDerived?'ro':''}' ${hDerived?'readonly':''} value='${esc(hDerived&&q.ok?shapeParaDimText(q.height):sDraft.h)}' ${onAct('input',setShapeField,'h',EL_VALUE)}></div>`;
}
function shapeParaDiagram(){
  var q=shapeParaDraftValues(),g=shapeDraftGeometry();
  if(!q.ok||!g.ok)return `<div class='shape-para-invalid'>Enter a valid measurement set</div>`;
  var b=fabEdgeBounds(g.points),bw=Math.max(.001,b.maxX-b.minX),bh=Math.max(.001,b.maxY-b.minY),vw=230,vh=150,pad=23,sc=Math.min((vw-pad*2)/bw,(vh-pad*2)/bh),x0=(vw-bw*sc)/2,y0=(vh-bh*sc)/2;
  function X(x){return x0+(x-b.minX)*sc;}function Y(y){return y0+bh*sc-(y-b.minY)*sc;}
  var d=g.points.map(function(p,i){return (i?'L':'M')+X(p[0]).toFixed(1)+' '+Y(p[1]).toFixed(1);}).join(' ')+' Z';
  var arrow=SHAPE_PARA_DIRECTIONS.find(function(x){return x.id===q.direction;});
  return `<svg viewBox='0 0 ${vw} ${vh}' aria-label='Parallelogram measurement preview'><path d='${d}' fill='#fff' stroke='#101828' stroke-width='1.8'/><text x='${vw/2}' y='${vh-5}' text-anchor='middle'>Width ${esc(shapeParaDimText(q.width))}″</text><text x='7' y='${vh/2}' text-anchor='middle' transform='rotate(-90 7 ${vh/2})'>Height ${esc(shapeParaDimText(q.height))}″</text><text class='oos' x='${vw-8}' y='16' text-anchor='end'>OOS ${esc(shapeParaDimText(q.outOfSquare))}″</text><text class='dir' x='${vw/2}' y='16' text-anchor='middle'>${esc(arrow.arrow+' '+arrow.label)}</text></svg>`;
}
function shapeParaReadout(q){return q&&q.ok?{oos:shapeParaDimText(q.outOfSquare)+'″',diagonal:shapeParaDimText(q.diagonal)+'″',angle:shapeParaAngleText(q.angle)+'°'}:{oos:'—',diagonal:'—',angle:'—'};}
function shapeParaRefresh(){
  var q=shapeParaApplyResolved(),v=shapeParaReadout(q),act=document.activeElement;
  function val(id,value){var el=document.getElementById(id);if(el&&el!==act)el.value=value;}
  function txt(id,value){var el=document.getElementById(id);if(el)el.textContent=value;}
  if(q&&q.ok){
    if(q.mode!=='height-oos')val('shapeParaOosField',v.oos);
    if(q.mode!=='height-diagonal'&&q.mode!=='diagonal-angle')val('shapeParaDiagonalField',v.diagonal);
    if(q.mode!=='diagonal-angle'&&q.mode!=='height-angle')val('shapeParaAngleField',shapeParaAngleText(q.angle));
    if(q.mode==='diagonal-angle'){if(q.sideways)val('shapeHField',shapeParaDimText(q.height));else val('shapeWField',shapeParaDimText(q.width));}
  }
  txt('shapeParaReadOos',v.oos);txt('shapeParaReadDiagonal',v.diagonal);txt('shapeParaReadAngle',v.angle);
  var visual=document.getElementById('shapeParaVisual');if(visual)visual.innerHTML=shapeParaDiagram();
}
function shapeParaControls(){
  var q=shapeParaDraftValues(),mode=q.mode,read=shapeParaReadout(q);
  function input(id,label,key,value,kind){return `<label>${label}<input id='${id}' data-vfield='${kind||'num'}' value='${esc(value)}' ${onAct('input',setShapeParam,String(key),EL_VALUE)}></label>`;}
  var fields='';
  if(mode==='height-oos')fields=input('shapeParaOosField','Out of square','outOfSquare',sDraft.params.outOfSquare,'num');
  if(mode==='height-diagonal')fields=input('shapeParaDiagonalField','Diagonal Length','diagonal',sDraft.params.diagonal,'len');
  if(mode==='diagonal-angle')fields=input('shapeParaDiagonalField','Diagonal Length','diagonal',sDraft.params.diagonal,'len')+input('shapeParaAngleField','OOS Angle','angle',sDraft.params.angle,'angle');
  if(mode==='height-angle')fields=input('shapeParaAngleField','OOS Angle','angle',sDraft.params.angle,'angle');
  return `<div class='shape-subsection shape-para-editor'><div class='corner-title'><b>Parallelogram measurements</b><span>finished size · fractions supported</span></div>
    <label>Measure<select ${onAct('change',setShapeParaMeasure,EL_VALUE)}>${SHAPE_PARA_MEASURES.map(function(x){return `<option value='${x.id}' ${mode===x.id?'selected':''}>${x.label}</option>`;}).join('')}</select></label>
    <div class='shape-para-main'><div id='shapeParaVisual' class='shape-para-visual'>${shapeParaDiagram()}</div><div class='shape-para-entry'>${fields}<label>Slope Direction<div class='shape-para-directions'>${SHAPE_PARA_DIRECTIONS.map(function(x){return `<button type='button' class='${q.direction===x.id?'on':''}' ${onAct('click',setShapeParaDirection,String(x.id))}><i>${x.arrow}</i>${x.label}</button>`;}).join('')}</div></label></div></div>
    <div class='shape-para-readout'><span><small>Out of square</small><b id='shapeParaReadOos'>${esc(read.oos)}</b></span><span><small>Diagonal</small><b id='shapeParaReadDiagonal'>${esc(read.diagonal)}</b></span><span><small>OOS Angle</small><b id='shapeParaReadAngle'>${esc(read.angle)}</b></span></div></div>`;
}
/* Треугольник переиспользует раскладку измерений параллелограмма — схема,
   поля ввода и строка расчёта. Одна и та же сетка на всех фигурах с режимами
   ввода: оператор не переучивается, переходя с фигуры на фигуру. */
function shapeTriMasterSizeFields(){
  var q=shapeTriDraftValues(),derived=q.mode==='diagonal';
  return `<div><label>B · Bottom</label><input id='shapeWField' data-vfield='len' value='${esc(sDraft.w)}' ${onAct('input',setShapeField,'w',EL_VALUE)}></div>
    <div><label>A · Height${derived?' · calculated':''}</label><input id='shapeHField' data-vfield='len' class='${derived?'ro':''}' ${derived?'readonly':''} value='${esc(derived&&q.ok?shapeParaDimText(q.height):sDraft.h)}' ${onAct('input',setShapeField,'h',EL_VALUE)}></div>`;
}
function shapeTriReadout(q){
  return q&&q.ok?{offset:shapeParaDimText(q.topOffset)+'″',left:shapeParaDimText(q.leftEdge)+'″',right:shapeParaDimText(q.rightEdge)+'″'}:{offset:'—',left:'—',right:'—'};
}
function shapeTriDiagram(){
  var q=shapeTriDraftValues(),g=shapeDraftGeometry();
  if(!q.ok||!g.ok)return `<div class='shape-para-invalid'>Enter a valid measurement set</div>`;
  var b=fabEdgeBounds(g.points),bw=Math.max(.001,b.maxX-b.minX),bh=Math.max(.001,b.maxY-b.minY),vw=230,vh=150,pad=23,sc=Math.min((vw-pad*2)/bw,(vh-pad*2)/bh),x0=(vw-bw*sc)/2,y0=(vh-bh*sc)/2;
  function X(x){return x0+(x-b.minX)*sc;}function Y(y){return y0+bh*sc-(y-b.minY)*sc;}
  var d=g.points.map(function(p,i){return (i?'L':'M')+X(p[0]).toFixed(1)+' '+Y(p[1]).toFixed(1);}).join(' ')+' Z';
  var ax=X(q.topOffset).toFixed(1),ay=Y(q.height).toFixed(1),base=Y(0).toFixed(1);
  return `<svg viewBox='0 0 ${vw} ${vh}' aria-label='Triangle measurement preview'><path d='${d}' fill='#fff' stroke='#101828' stroke-width='1.8'/><line x1='${ax}' y1='${ay}' x2='${ax}' y2='${base}' stroke='#b42318' stroke-width='1' stroke-dasharray='4 3'/><text x='${vw/2}' y='${vh-5}' text-anchor='middle'>Bottom ${esc(shapeParaDimText(q.bottom))}″</text><text x='7' y='${vh/2}' text-anchor='middle' transform='rotate(-90 7 ${vh/2})'>Height ${esc(shapeParaDimText(q.height))}″</text><text class='oos' x='${vw-8}' y='16' text-anchor='end'>Offset ${esc(shapeParaDimText(q.topOffset))}″</text></svg>`;
}
function shapeTriRefresh(){
  var q=shapeTriApplyResolved(),v=shapeTriReadout(q),act=document.activeElement;
  function val(id,value){var el=document.getElementById(id);if(el&&el!==act)el.value=value;}
  function txt(id,value){var el=document.getElementById(id);if(el)el.textContent=value;}
  if(q&&q.ok){
    if(q.mode!=='square')val('shapeTriOffsetField',shapeParaDimText(q.topOffset));
    if(q.mode!=='diagonal'){val('shapeTriLeftField',shapeParaDimText(q.leftEdge));val('shapeTriRightField',shapeParaDimText(q.rightEdge));}
  }
  txt('shapeTriReadOffset',v.offset);txt('shapeTriReadLeft',v.left);txt('shapeTriReadRight',v.right);
  var visual=document.getElementById('shapeTriVisual');if(visual)visual.innerHTML=shapeTriDiagram();
}
function shapeTriangleControls(){
  var q=shapeTriDraftValues(),mode=q.mode,read=shapeTriReadout(q),p=sDraft.params||{};
  function input(id,label,key,value,kind){return `<label>${label}<input id='${id}' data-vfield='${kind||'num'}' value='${esc(value)}' ${onAct('input',setShapeParam,String(key),EL_VALUE)}></label>`;}
  var fields=mode==='diagonal'
    ?input('shapeTriLeftField','Left Edge','leftEdge',p.leftEdge,'len')+input('shapeTriRightField','Right Edge','rightEdge',p.rightEdge,'len')
    :input('shapeTriOffsetField','Top Offset','topOffset',p.topOffset,'len');
  return `<div class='shape-subsection shape-para-editor shape-tri-editor'><div class='corner-title'><b>Triangle measurements</b><span>finished size · fractions supported</span></div>
    <label>Measure<select ${onAct('change',setShapeTriMeasure,EL_VALUE)}>${SHAPE_TRI_MEASURES.map(function(x){return `<option value='${x.id}' ${mode===x.id?'selected':''}>${x.label}</option>`;}).join('')}</select></label>
    <div class='shape-para-main'><div id='shapeTriVisual' class='shape-para-visual'>${shapeTriDiagram()}</div><div class='shape-para-entry'>${fields}</div></div>
    <div class='shape-para-readout'><span><small>Top offset</small><b id='shapeTriReadOffset'>${esc(read.offset)}</b></span><span><small>Left edge</small><b id='shapeTriReadLeft'>${esc(read.left)}</b></span><span><small>Right edge</small><b id='shapeTriReadRight'>${esc(read.right)}</b></span></div></div>`;
}
function shapeCustomApplyResolved(){
  var b=shapeCustomBounds(sDraft.polygon);
  if(b){sDraft.w=shapeParaDimText(b.width);sDraft.h=shapeParaDimText(b.height);}
  return b;
}
function shapeCustomMasterSizeFields(){
  var b=shapeCustomBounds(sDraft.polygon);
  return `<div><label>B · Width · from points</label><input id='shapeWField' data-vfield='len' class='ro' readonly value='${esc(b?shapeParaDimText(b.width):sDraft.w)}'></div>
    <div><label>A · Height · from points</label><input id='shapeHField' data-vfield='len' class='ro' readonly value='${esc(b?shapeParaDimText(b.height):sDraft.h)}'></div>`;
}
function shapePolyDraftValues(){return shapeRegularPolygonValues(sDraft.params||{});}
/* Габарит правильного многоугольника задан числом сторон и стороной, поэтому
   W и H живут в черновике как посчитанные значения: карточки Finished и Cut
   size, раскрой и печать читают их оттуда же, откуда у остальных фигур. */
function shapePolyRemember(q){
  if(!q||!q.ok)return q;
  sDraft.w=shapeParaDimText(q.width);sDraft.h=shapeParaDimText(q.height);
  return q;
}
function shapePolyApplyResolved(){return shapePolyRemember(shapePolyDraftValues());}
function shapePolyReadout(q){
  return q&&q.ok?{width:shapeParaDimText(q.width)+'″',height:shapeParaDimText(q.height)+'″',perimeter:shapeParaDimText(q.perimeter)+'″'}:{width:'—',height:'—',perimeter:'—'};
}
function shapePolyMasterSizeFields(){
  var q=shapePolyDraftValues();
  return `<div><label>B · Width · calculated</label><input id='shapeWField' data-vfield='len' class='ro' readonly value='${esc(q.ok?shapeParaDimText(q.width):sDraft.w)}'></div>
    <div><label>A · Height · calculated</label><input id='shapeHField' data-vfield='len' class='ro' readonly value='${esc(q.ok?shapeParaDimText(q.height):sDraft.h)}'></div>`;
}
function shapePolyDiagram(){
  var q=shapePolyDraftValues(),g=shapeDraftGeometry();
  if(!q.ok||!g.ok)return `<div class='shape-para-invalid'>Enter a valid measurement set</div>`;
  var b=fabEdgeBounds(g.points),bw=Math.max(.001,b.maxX-b.minX),bh=Math.max(.001,b.maxY-b.minY),vw=230,vh=150,pad=23,sc=Math.min((vw-pad*2)/bw,(vh-pad*2)/bh),x0=(vw-bw*sc)/2,y0=(vh-bh*sc)/2;
  function X(x){return x0+(x-b.minX)*sc;}function Y(y){return y0+bh*sc-(y-b.minY)*sc;}
  var d=g.points.map(function(p,i){return (i?'L':'M')+X(p[0]).toFixed(1)+' '+Y(p[1]).toFixed(1);}).join(' ')+' Z';
  return `<svg viewBox='0 0 ${vw} ${vh}' aria-label='Polygon measurement preview'><path d='${d}' fill='#fff' stroke='#101828' stroke-width='1.8'/><text x='${vw/2}' y='${vh-5}' text-anchor='middle'>Width ${esc(shapeParaDimText(q.width))}″</text><text x='7' y='${vh/2}' text-anchor='middle' transform='rotate(-90 7 ${vh/2})'>Height ${esc(shapeParaDimText(q.height))}″</text><text class='oos' x='${vw-8}' y='16' text-anchor='end'>${q.sides} × ${esc(shapeParaDimText(q.sideLength))}″</text></svg>`;
}
function shapePolyRefresh(){
  var q=shapePolyApplyResolved(),v=shapePolyReadout(q);
  function txt(id,value){var el=document.getElementById(id);if(el)el.textContent=value;}
  txt('shapePolyReadWidth',v.width);txt('shapePolyReadHeight',v.height);txt('shapePolyReadPerimeter',v.perimeter);
  var visual=document.getElementById('shapePolyVisual');if(visual)visual.innerHTML=shapePolyDiagram();
}
function shapePolygonControls(){
  var q=shapePolyDraftValues(),p=sDraft.params||{},read=shapePolyReadout(q);
  return `<div class='shape-subsection shape-para-editor shape-poly-editor'><div class='corner-title'><b>Polygon measurements</b><span>regular polygon · 3–${SHAPE_POLYGON_MAX_SIDES} equal sides</span></div>
    <div class='shape-para-main'><div id='shapePolyVisual' class='shape-para-visual'>${shapePolyDiagram()}</div><div class='shape-para-entry'><label>Number of Sides<input id='shapePolySidesField' type='number' min='${SHAPE_POLYGON_MIN_SIDES}' max='${SHAPE_POLYGON_MAX_SIDES}' step='1' inputmode='numeric' data-vfield='num' value='${esc(p.sides)}' ${onAct('input',setShapeParam,'sides',EL_VALUE)}></label><label>Side Length<input id='shapePolySideField' data-vfield='len' value='${esc(p.sideLength)}' ${onAct('input',setShapeParam,'sideLength',EL_VALUE)}></label></div></div>
    <div class='shape-para-readout'><span><small>Width</small><b id='shapePolyReadWidth'>${esc(read.width)}</b></span><span><small>Height</small><b id='shapePolyReadHeight'>${esc(read.height)}</b></span><span><small>Perimeter</small><b id='shapePolyReadPerimeter'>${esc(read.perimeter)}</b></span></div></div>`;
}
/* Свободный контур по точкам: пришёл из старого Polygon и остаётся здесь без
   изменений — те же ID вершин, те же радиусы и та же обработка кромки. */
function shapeCustomControls(){
  return `<div class='shape-subsection'><div class='corner-title'><b>Custom Shape points</b><span>order sets the outline · last point closes back to the first · minimum three</span></div><div class='shape-vertex-grid'>${sDraft.polygon.map(function(v,i){return `<div class='shape-vertex-row'><b>${esc(v.id)}</b><label>X<input value='${esc(v.x)}' ${onAct('input',setPolygonCoord,i,'x',EL_VALUE)}></label><label>Y<input value='${esc(v.y)}' ${onAct('input',setPolygonCoord,i,'y',EL_VALUE)}></label><button class='sm dl' ${sDraft.polygon.length<=3?'disabled':''} ${onAct('click',removePolygonVertex,i)}>×</button></div>`;}).join('')}</div><button class='sm' ${onAct('click',addPolygonVertex)}>Add point</button></div>`;
}
function shapeRakedControls(){
  var p=sDraft.params||{},side=shapeRakeSide(p.rakeSide),shortSide=shapeRakeShortSide(p.shortSide);
  var sideways=side==='left'||side==='right';
  return `<div class='shape-subsection shape-raked-editor'><div class='corner-title'><b>Raked Rectangle measurements</b><span>finished size · fractions supported</span></div><div class='grid'><div><label>${sideways?'Short Width':'Short Height'}</label><input data-vfield='len' value='${esc(p.shortHeight)}' ${onAct('input',setShapeParam,'shortHeight',EL_VALUE)}></div><div><label>Rake Side</label><select ${onAct('change',setShapeParam,'rakeSide',EL_VALUE)}>${SHAPE_RAKE_SIDES.map(function(x){return `<option value='${x.id}' ${side===x.id?'selected':''}>${x.label}</option>`;}).join('')}</select></div><div><label>${sideways?'Short Edge':'Short Side'}</label><select ${onAct('change',setShapeParam,'shortSide',EL_VALUE)}>${SHAPE_RAKE_SHORT_SIDES.map(function(x){var label=sideways?((side==='left'?x.id==='left':x.id==='right')?'Top':'Bottom'):x.label;return `<option value='${x.id}' ${shortSide===x.id?'selected':''}>${label}</option>`;}).join('')}</select></div></div></div>`;
}
function setPolygonCoord(i,k,v){if(sDraft.polygon[i])sDraft.polygon[i][k]=v;shapeCustomApplyResolved();refreshShapeEditor();}
/* Номер точки должен читаться человеком: он стоит и в таблице, и в коде
   ребра (E:PV5). Берём следующий свободный номер, а не UUID. */
function addPolygonVertex(){
  var last=sDraft.polygon[sDraft.polygon.length-1]||{x:'0',y:'0'};
  var used=sDraft.polygon.map(function(v){return Math.max(0,parseInt(String(v.id||'').replace(/[^0-9]/g,''),10)||0);});
  var next=Math.max.apply(null,used.concat([sDraft.polygon.length]))+1;
  sDraft.polygon.push({id:'PV'+next,x:String(inch(last.x)+4),y:String(inch(last.y))});shapeCustomApplyResolved();render();
}
function removePolygonVertex(i){if(sDraft.polygon.length<=3)return;var vid=sDraft.polygon[i].id;shapeAnglesForget(vid);sDraft.polygon.splice(i,1);shapeCustomApplyResolved();shapeForgetEdges(['E:'+vid]);shapeForgetDeadRadii();render();}
function shapeGenericControls(){
  if(sDraft.type==='parallelogram')return shapeParaControls();
  if(sDraft.type==='raked')return shapeRakedControls();
  if(sDraft.type==='triangle')return shapeTriangleControls();
  if(sDraft.type==='polygon')return shapePolygonControls();
  var specs=shapeParamSpecsFor(sDraft.type);
  return `${specs.length?`<div class='shape-subsection'><div class='corner-title'><b>Shape parameters</b><span>inches · fractions supported</span></div><div class='grid'>${specs.map(function(s){return `<div><label>${esc(s.label)}</label><input value='${esc(sDraft.params[s.key])}' ${onAct('input',setShapeParam,String(s.key),EL_VALUE)}></div>`;}).join('')}</div></div>`:''}${sDraft.type==='custom'?shapeCustomControls():''}`;
}

function shapeGroups(){var g=shapeDraftGeometry();return g.ok?shapeEdgeGroups(g):[];}
function shapeGroupAt(i){return shapeGroups()[i]||null;}
function shapeOperationAt(groupIndex,type){var g=shapeGroupAt(groupIndex);if(!g)return null;return ((sDraft.edgeOps||{})[g.id]||[]).find(function(x){return x.type===type;})||null;}
/* Rough Arris, Flat Polish и CNC Shape Polish — взаимоисключающие базовые
   обработки: на кромке может быть ровно одна. Выбор новой ПОДМЕНЯЕТ прежнюю,
   а не добавляется к ней. Раньше кнопка просто дописывала операцию, и выбор
   CNC поверх уже стоявшей полировки давал ошибку «mutually exclusive
   finishes» и блокировал рез — вместо того, чтобы сделать очевидное. */
/* Переключатель обработки кромки ОДИН на проект: раньше рядом жило второе
   определение в shape-production-ui.js, и правки в этом расходились с тем, что
   реально работало. Логика значений по умолчанию и взаимного исключения
   базовых обработок — в shapeProdToggleOps. */
function toggleShapeEdgeOp(groupIndex,opIndex,on){
  var g=shapeGroupAt(groupIndex),type=SHAPE_EDGE_OPS[opIndex];if(!g||!type)return;
  /* Выбран конкретный лайт — пишем в его обработку, она перекрывает общую. */
  var store=sEdgeLite==null?(sDraft.edgeOps||(sDraft.edgeOps={})):shapeLiteOpsDraft(sEdgeLite,g.id).edgeOps;
  var list=shapeProdToggleOps(store[g.id]||[],type,on);
  if(list.length)store[g.id]=list;else delete store[g.id];
  if(on&&sEdgeLite==null)shapeSetEdgeClean([g.id],false);
  /* «Все лайты» означает ВСЕ: правка на этой вкладке снимает собственную
     обработку лайтов по этой кромке, иначе выбор молча не срабатывал бы —
     у лайта своя обработка сильнее общей. Отступ лайта не трогаем: это
     геометрия, а не кромка. */
  if(sEdgeLite==null&&sDraft.lites)Object.keys(sDraft.lites).forEach(function(key){
    var spec=sDraft.lites[key];
    if(spec&&spec.edgeOps&&spec.edgeOps[g.id])delete spec.edgeOps[g.id];
  });
  render();
}
function setShapeOpParam(groupIndex,type,k,v){var op=shapeOperationAt(groupIndex,type);if(op&&type==='Mitering'&&k==='angle'){v=salesMiterAngleIn(v);if(v==null){refreshShapeEditor();return;}}if(op)op[k]=v;refreshShapeEditor();}
/* Раскладка формы по лайтам. Ступенчатый пакет: у первого стекла контур формы,
   а второе меньше на отступ — поэтому у лайта есть свой inset по кромкам и своя
   обработка. Пока выбран «Все лайты», правится общая обработка формы. */
/* объявлено var, а не let: sales/orders.js загружается раньше и сбрасывает
   вкладку при открытии формы из строки заказа. */
var sEdgeLite=null;
function shapeEditorLites(){
  var order=salesSheetOrder();
  if(!salesBridge||salesBridge.kind!=='shape'||!order)return [];
  var line=(order.lines||[]).find(function(l){return l.id===salesBridge.lineId;});
  return line?salesLineLites(line,order).map(function(l){return {index:l.index,label:l.label,mm:l.thicknessMm,laminated:l.laminated};}):[];
}
/* Есть ли под этой вкладкой склейка. Полировка склеенной кромки предлагается
   только там, где склеивать есть что: на вкладке конкретного лайта — по нему,
   на «All lites» — только когда ламинированы ВСЕ (иначе операция уехала бы на
   обычное стекло вместе с общей обработкой формы). Библиотечная форма про
   makeup ничего не знает — там гейтить не по чему, показываем всё. */
function shapeEditorLamiAllowed(){
  var lites=shapeEditorLites();
  if(!lites.length)return true;
  if(sEdgeLite==null)return lites.every(function(l){return l.laminated;});
  var one=lites.find(function(l){return l.index===sEdgeLite;});
  return !!(one&&one.laminated);
}
function setShapeEdgeLite(v){sEdgeLite=v===''||v==null?null:+v;render();}
function shapeLiteOpsDraft(liteIndex,edgeId){
  if(!sDraft.lites)sDraft.lites={};
  var key=String(liteIndex);
  if(!sDraft.lites[key])sDraft.lites[key]={inset:{},edgeOps:{}};
  if(!sDraft.lites[key].edgeOps)sDraft.lites[key].edgeOps={};
  if(!sDraft.lites[key].inset)sDraft.lites[key].inset={};
  return sDraft.lites[key];
}
/* Кромка без базовой обработки уйдёт в производство с той, что задана на
   стекле строки (арис до 8 mm, полировка от 10 mm). Всё, что задано ЗДЕСЬ, —
   база номер один и её перекрывает; подсказка показывает, что применится,
   если тут не трогать ничего. */
function shapeBaseEdgeworkHint(has,edgeId){
  var order=salesSheetOrder();
  if(!salesBridge||salesBridge.kind!=='shape'||!order)return '';
  if(SHAPE_PRIMARY_FINISHES.some(function(t){return has(t);}))return '';
  if(edgeId!=null&&(sDraft.edgeClean||[]).indexOf(edgeId)>=0)return `<small class='shape-edge-base' title='No edgework'><span>clean cut</span></small>`;
  var line=(order.lines||[]).find(function(l){return l.id===salesBridge.lineId;});
  var kind=line?salesLineBaseEdgeworkKind(line,order):'';
  return kind?`<small class='shape-edge-base' title='${esc(glassBaseEdgeworkLabel(kind))}'><span>from glass</span> <span data-raw>${esc(kind==='polish'?'Flat':'Rough')}</span></small>`:'';
}
/* Вкладки лайтов: «Все лайты» правит общую обработку формы, вкладка лайта —
   его отступ и его кромку. Показываем только когда лайтов больше одного. */
/* Открыта СВОЯ форма лайта — говорим об этом в шапке редактора, а не внутри
   свёрнутой секции кромок, иначе подсказку не видно. */
/* Строка заказа под редактором; у чертежа Recut — вид строки с его формами
   (erp/quality/recut). */
function shapeBridgeLine(){
  var order=salesSheetOrder();
  if(!order||typeof salesBridge==='undefined'||!salesBridge||salesBridge.kind!=='shape')return null;
  var line=(order.lines||[]).find(function(l){return l.id===salesBridge.lineId;})||null;
  var rc=line&&salesBridge.recutId&&typeof recutFind==='function'?recutFind(salesBridge.recutId):null;
  return rc?recutLine(rc,line):line;
}
/* Чертёж Recut: полоса «RECUT n · Line m · где · что · Was W × H» — размер
   строки заказа, по которому порезали с ошибкой. */
function shapeRecutBanner(){
  var rc=salesBridge&&salesBridge.kind==='shape'&&salesBridge.recutId&&typeof recutFind==='function'?recutFind(salesBridge.recutId):null;if(!rc)return '';
  var order=salesSheetOrder(),line=order?(order.lines||[]).find(function(l){return l.id===rc.lineId;}):null;
  var was=line?dimIn16(line.width16/16)+' × '+dimIn16(line.height16/16):'';
  return `<div class='shape-recut-band' data-shape-recut-band>${esc(['RECUT '+rc.no,'Line '+rc.line,ncrWhereLabel(rc),rc.reason,was?'Was '+was:''].filter(Boolean).join(' · '))}</div>`;
}
function shapeLiteBanner(){
  if(!salesBridge||salesBridge.kind!=='shape')return '';
  var recut=shapeRecutBanner();
  if(salesBridge.liteIndex==null)return recut;
  return recut+`<div class='shape-lite-note own'>This is the own Shape of <b>Lite ${salesBridge.liteIndex+1}</b> of this ${salesBridge.recutId?'recut':'order line'}. The other lites live on the shared Shape.</div>`;
}
function shapeEdgeLiteTabs(){
  if(salesBridge&&salesBridge.kind==='shape'&&salesBridge.liteIndex!=null)return '';
  var lites=shapeEditorLites();
  if(lites.length<2)return '';
  return `<div class='shape-lite-tabs'><button type='button' class='${sEdgeLite==null?'on':''}' ${onAct('click',setShapeEdgeLite,'')}>All lites</button>`
   +lites.map(function(l){
     var spec=(sDraft.lites||{})[String(l.index)]||{},marks=Object.keys(spec.inset||{}).length+Object.keys(spec.edgeOps||{}).length;
     return `<button type='button' class='${sEdgeLite===l.index?'on':''}' ${onAct('click',setShapeEdgeLite,l.index)}>${esc(l.label)}${l.mm?' · '+esc(l.mm)+' mm':''}${marks?' <i>'+marks+'</i>':''}</button>`;
    }).join('')
   +`</div><div class='shape-lite-note'>${sEdgeLite==null?'Shape-wide edgework: applies to every lite unless the lite has its own.':'Edgework of this glass. Empty = the Shape-wide one, or the base edgework of the glass. Lite geometry lives in the “Lites of the unit” section.'}${shapeEditorLamiAllowed()&&shapeEditorLites().some(function(l){return l.laminated;})?' Laminate: ordinary polish runs on each ply BEFORE lamination, Lami Polish on the laminated edge AFTER.':''}</div>`;
}
/* ---------- Лайты: разделение юнита ----------
   Стекла в юните почти всегда повторяют одну фигуру, поэтому раздельная
   геометрия — исключение, и место ему на виду, а не внутри обработки кромок.
   Здесь три ответа на вопрос «чем это стекло отличается»:
   · зеркало — та же фигура, перевёрнутая (Low-E на #2 и любой другой случай);
   · отступ — тот же контур, но стекло уже на заданную величину по кромкам;
   · своя форма — контур, который отступом не описывается. */
var sLiteSplitOpen=false;
function toggleShapeLiteSplit(){sLiteSplitOpen=!sLiteSplitOpen;render();}
function setShapeLiteMirror(liteIndex,on){
  var spec=shapeLiteOpsDraft(liteIndex,null);
  spec.mirror=!!on;
  if(!spec.mirror&&!Object.keys(spec.inset).length&&!Object.keys(spec.edgeOps).length)delete sDraft.lites[String(liteIndex)];
  render();
}
/* Маленький контур для карточки лайта и для строки в окне кромки: без него
   зеркало и отступ никак не проверить — на общем чертеже формы они не видны,
   потому что описывают отдельное стекло, а не саму форму. */
function shapeMiniContourSvg(points,cls){
  var P=(points||[]).filter(function(p){return p&&isFinite(p[0])&&isFinite(p[1]);});
  if(P.length<3)return '';
  var b=fabEdgeBounds(P),W=Math.max(.01,b.maxX-b.minX),H=Math.max(.01,b.maxY-b.minY);
  var vw=88,vh=64,pad=6,sc=Math.min((vw-pad*2)/W,(vh-pad*2)/H);
  var ox=(vw-W*sc)/2,oy=(vh-H*sc)/2;
  var d=P.map(function(p,i){return (i?'L ':'M ')+(ox+(p[0]-b.minX)*sc).toFixed(2)+' '+(vh-oy-(p[1]-b.minY)*sc).toFixed(2);}).join(' ')+' Z';
  return `<svg class='shape-mini ${cls||''}' viewBox='0 0 ${vw} ${vh}' aria-hidden='true'><path d='${d}'/></svg>`;
}
/* Контур конкретного лайта прямо из редактора: своя форма → её контур, иначе
   контур формы с отступом лайта; зеркало применяется последним. */
function shapeLiteContourPoints(liteIndex){
  var line=shapeBridgeLine();
  var own=line?salesLineLiteShape(line,liteIndex):null;
  var base=salesStepBaseContour(own||sDraft);if(!base)return null;
  var pts=base.points;
  if(!own){
    var insets=base.ids.map(function(id){return shapeLiteInsetFor(sDraft,liteIndex,id);});
    if(insets.some(function(v){return v>0;})){
      var inner=shapeInsetVariable(pts,insets);
      if(inner.valid)pts=inner.points;
    }
  }
  if(shapeLiteMirrored(sDraft,liteIndex)){
    var bb=fabEdgeBounds(pts),sum=bb.minX+bb.maxX;
    pts=pts.map(function(p){return [sum-p[0],p[1]];});
  }
  return pts;
}
/* Кромки для отступа лайта: у контура из точек (DXF, 2D sketch) — его кромки. */
function shapeLiteGroups(){return shapeIsDxfSource(sDraft)?shapeProdDxfGroups():shapeGroups();}
function shapeLiteSplitEditor(){
  if(salesBridge&&salesBridge.kind==='shape'&&salesBridge.liteIndex!=null)return '';
  var lites=shapeEditorLites();
  if(lites.length<2)return '';
  /* У чертежа Recut свои формы лайтов позиции не отделяются и не
     возвращаются: эти кнопки правят строку заказа. */
  var line=shapeBridgeLine(),act=line&&!salesBridge.recutId;
  var groups=shapeLiteGroups(),changed=0;
  var rows=lites.map(function(l){
    var spec=(sDraft.lites||{})[String(l.index)]||{},own=line?salesLineLiteShape(line,l.index):null;
    var insetCount=Object.keys(spec.inset||{}).length;
    if(own||spec.mirror||insetCount)changed++;
    var state=own?`<span class='pill info' data-raw>${esc(own.name)}</span>`
      :(spec.mirror?`<span class='pill info'>Mirror</span>`:'')+(insetCount?`<span class='pill info'>Inset</span>`:'')||`<span class='pill'>Same as Shape</span>`;
    var actions=own
      ? (act?`<button type='button' class='sm' ${onAct('click',salesOpenLiteShape,String(line.id??''),l.index)}>Open</button><button type='button' class='sm dl' ${onAct('click',salesReattachLiteShape,String(line.id??''),l.index)}>Back to shared</button>`:'')
      : `<label class='shape-lite-mirror'><input type='checkbox' ${spec.mirror?'checked':''} ${onAct('change',setShapeLiteMirror,l.index,EL_CHECKED)}><span>Mirror</span></label>`
        +(act?`<button type='button' class='sm' ${onAct('click',salesOpenLiteShape,String(line.id??''),l.index)}>Own shape</button>`:'');
    var insets=own?'':`<div class='shape-lite-insets'><span>Inset per edge</span>${groups.map(function(g,gi){
      var v=(spec.inset||{})[g.id]||'';
      return `<label title='${esc(dimIn16(g.length))}'><b>${esc(shapeIsDxfSource(sDraft)?g.id.toUpperCase():g.id)}</b><input value='${esc(v)}' placeholder='0' ${onAct('change',setShapeLiteInsetFor,l.index,gi,EL_VALUE)}></label>`;
     }).join('')}</div>`;
    var thumb=shapeMiniContourSvg(shapeLiteContourPoints(l.index),(spec.mirror?'mirrored':''));
    return `<div class='shape-lite-card'><div class='shape-lite-card-head'>${thumb}<b>${esc(l.label)}</b><small>${l.mm?esc(l.mm)+' mm':''}</small>${state}<span class='sp'></span>${actions}</div>${insets}</div>`;
  }).join('');
  /* Если все стёкла отделены в свои формы, общая не обслуживает никого — и
     правки в ней молча ни на что не влияют. Такое надо говорить вслух. */
  var orphan=line&&lites.length&&lites.every(function(l){return !!salesLineLiteShape(line,l.index);});
  var warn=orphan?`<div class='shape-lite-note own'>No lite lives on this Shape — each has its own. Changes here affect nothing until a lite is sent back with “Back to shared”.</div>`:'';
  /* Вид шва ступенчатого юнита — выбор офиса; поле только при ступеньке, по
     умолчанию Flat seal (владелец, 20.10.2026). */
  var step=line&&typeof salesShapeStepInfo==='function'?salesShapeStepInfo(sDraft,line,salesSheetOrder()):null;
  var seal=step&&step.step?`<label class='shape-lite-seal'><span>Step seal</span><select ${onAct('change',setShapeStepSeal,EL_VALUE)}>${Object.keys(SALES_STEP_SEALS).map(function(k){return `<option value='${k}' ${salesStepSealKey(sDraft)===k?'selected':''}>${esc(SALES_STEP_SEALS[k])}</option>`;}).join('')}</select></label>`:'';
  return `<div class='shape-subsection shape-accordion'><button type='button' class='shape-accordion-head' ${onAct('click',toggleShapeLiteSplit)}><span><b>Lites of the unit</b><small>mirror · inset · own shape</small></span><span class='shape-accordion-state'>${changed?`<span data-raw>${changed}</span> differ`:'all on the shared shape'}${step&&step.step?' · Step unit':''}<i>${sLiteSplitOpen?'−':'+'}</i></span></button>${sLiteSplitOpen?`<div class='shape-lite-cards'>${warn}${rows}${seal}</div>`:''}</div>`;
}
function setShapeStepSeal(v){if(!sDraft)return;if(v&&v!=='flat'&&Object.prototype.hasOwnProperty.call(SALES_STEP_SEALS,v))sDraft.stepSeal=v;else delete sDraft.stepSeal;render();}
/* Отступ конкретного лайта: тот же ввод, что и в колонке кромок, но заданный
   явно для лайта — вкладку переключать не нужно. */
function setShapeLiteInsetFor(liteIndex,groupIndex,value){
  var g=shapeLiteGroups()[groupIndex];if(!g)return;
  var spec=shapeLiteOpsDraft(liteIndex,g.id),t=String(value==null?'':value).trim();
  if(t)spec.inset[g.id]=t;else delete spec.inset[g.id];
  render();
}
/* Раскладка изделия: включение, профиль, стороны, бары, посадка на стекле и
   раскрой. Живёт в форме, потому что makeup стоит в десятке строк, а бар — на
   одном стекле; цена при этом обычная услуга строки. */
function shapeMuntinDef(){
  var m=sDraft&&sDraft.muntin;
  return m&&m.enabled?m:null;
}
function shapeMuntinEditor(){
  if(!sDraft)return '';
  var m=shapeMuntinDef();
  var state,body='';
  if(!m){
    state=esc('none');
  }else{
    var bar=muntinProductOf(m),got=shapeMuntinGeoForDraft(),g=got&&got.geo;
    var two=bar.exteriorColor!==bar.interiorColor;
    var chooseCavity=shapeEditorLites().length>2;
    var cavityLabel=m.cavityIndex===0?'Cavity 1 — exterior':m.cavityIndex===1?'Cavity 2 — interior':'Select cavity';
    var cavity=chooseCavity?`<label class='shape-muntin-field pick'><span>${esc('Muntin cavity')}</span><select class='shape-muntin-cavity' ${onAct('change',setShapeMuntinSetup,'cavityIndex',EL_VALUE)}><option value='' ${m.cavityIndex==null?'selected':''}>${esc('Select cavity')}</option><option value='0' ${m.cavityIndex===0?'selected':''}>${esc('Cavity 1 — exterior')}</option><option value='1' ${m.cavityIndex===1?'selected':''}>${esc('Cavity 2 — interior')}</option></select></label>`:'';
    var bars=function(n){return Array.from({length:13},function(_,i){return i;}).map(function(i){return `<option value='${i}' ${i===n?'selected':''}>${i}</option>`;}).join('');};
    var P=got?normalizeMuntinModel(got.def.muntin).production:null;
    var field=function(key,label,auto){
      var v=m[key]==null?'':String(m[key]);
      return `<label class='shape-muntin-field num'><span>${esc(label)}</span><input value='${esc(v)}' placeholder='${esc(auto==null?'—':dimIn(auto))}' ${onAct('change',setShapeMuntinSetup,String(key),EL_VALUE)}></label>`;
    };
    /* Стороны выбирают списком, как профиль: галочка «развернуть» не говорит,
       что окажется снаружи, а список называет обе стороны прямо. */
    var sides=two?`<label class='shape-muntin-field pick'><span>${esc('Sides')}</span><select ${onAct('change',setShapeMuntinSetup,'flipped',EL_VALUE)}><option value='0' ${m.flipped?'':'selected'}>${esc(bar.exteriorColor)} ext · ${esc(bar.interiorColor)} int</option><option value='1' ${m.flipped?'selected':''}>${esc(bar.interiorColor)} ext · ${esc(bar.exteriorColor)} int</option></select></label>`:'';
    var cut='';
    if(got&&got.result&&got.result.valid){
      var segs=(g.verticalSegments||[]).map(function(s){return {id:muntinSegId('V',s),len:s.cut};})
        .concat((g.horizontalSegments||[]).map(function(s){return {id:muntinSegId('H',s),len:s.cut};}));
      cut=`<div class='shape-muntin-cut'><b>${esc('Bar cut list')}</b>${segs.map(function(s){
        return `<span><i>${esc(s.id)}</i>${esc(dimIn(s.len))}</span>`;}).join('')||`<span>${esc('no segments')}</span>`}
        <small>${esc('Total')} ${esc(dimIn(got.result.totalLengthIn))} · ${got.result.count} ${esc('pcs')}</small></div>`;
    }
    var axes=function(kind,count,current,auto){
      if(!count)return '';
      var rows='';
      for(var i=0;i<count;i++){
        var v=(current||[])[i]==null?'':String((current||[])[i]);
        var ph=auto&&auto[i]!=null?dimIn(auto[i]):'—';
        rows+=`<label><span>${kind==='vertical'?'V':'H'}${i+1}</span><input value='${esc(v)}' placeholder='${esc(ph)}' ${onAct('change',setShapeMuntinPosition,String(kind),i,EL_VALUE)}></label>`;
      }
      return `<div class='shape-muntin-axis'><b>${esc(kind==='vertical'?'Vertical axes':'Horizontal axes')}</b>${rows}</div>`;
    };
    var manual=(m.vertical||[]).concat(m.horizontal||[]).some(function(x){return String(x||'').trim();})||m.edgeInsetX||m.edgeInsetY||m.endClearance||m.edgeMode;
    /* Цена считается из делений. Здесь она прайсовая: скидку дают в строке
       заказа, а форма общая на много заказов и своей цены не имеет. */
    var money=shapeMuntinPriceText(m);
    state=`<span data-raw>${esc(m.fromEdge?'Prairie '+dimIn(fabParseDimStrict(m.fromEdge).v):m.verticalBars+'×'+m.horizontalBars)}</span> · <span data-raw>${esc(money.sections)}</span> ${esc('sections')} · <span data-raw>${esc(money.price)}</span>`;
    if(chooseCavity)state+=' · '+esc(cavityLabel);
    body=`<div class='shape-muntin-row'>
      <label class='shape-muntin-field pick'><span>${esc('Profile / colour')}</span><select ${onAct('change',setShapeMuntinSetup,'productId',EL_VALUE)}>${muntinChoices(m).map(function(x){return `<option value='${esc(x.id)}' ${x.id===m.productId?'selected':''}>${esc(x.label)}</option>`;}).join('')}</select></label>
      ${sides}${cavity}
      <label class='shape-muntin-field num'><span>${esc('Layout')}</span><select ${onAct('change',setShapeMuntinSetup,'layout',EL_VALUE)}><option value='grid' ${m.fromEdge?'':'selected'}>Grid</option><option value='prairie' ${m.fromEdge?'selected':''}>Prairie</option></select></label>
      ${m.fromEdge?field('fromEdge','From edge',null):`<label class='shape-muntin-field num'><span>${esc('Vertical')}</span><select ${onAct('change',setShapeMuntinSetup,'verticalBars',EL_VALUE)}>${bars(m.verticalBars)}</select></label>
      <label class='shape-muntin-field num'><span>${esc('Horizontal')}</span><select ${onAct('change',setShapeMuntinSetup,'horizontalBars',EL_VALUE)}>${bars(m.horizontalBars)}</select></label>`}
      <div class='shape-muntin-field out'><span>${esc('Sections')}</span><b>${money.sections}</b></div>
      <div class='shape-muntin-field out price'><span>${esc('Price')}</span><b>${esc(money.price)}</b></div>
    </div>
    ${m.fromEdge&&!got?`<small class='shape-muntin-note' style='color:var(--danger)'>${esc('From edge does not fit this glass')}</small>`:''}
    <small class='shape-muntin-note'>${esc('drawing dimensions are clear sizes, measured from the gap')}${money.hint?' · '+esc(money.hint):''}</small>
    <div class='shape-muntin-tune'>
      <div class='shape-muntin-axis gaps'><b>${esc('Gaps')}</b>
        ${field('edgeInsetX','Gap X',P?P.edgeInsetX:null)}
        ${field('edgeInsetY','Gap Y',P?P.edgeInsetY:null)}
        ${field('endClearance','End clr',P?P.endClearance:null)}</div>
      ${m.fromEdge?'':axes('vertical',m.verticalBars,m.vertical,g?(g.v||[]):[])+axes('horizontal',m.horizontalBars,m.horizontal,g?(g.h||[]):[])}
      ${manual?`<button type='button' class='sm shape-muntin-reset' ${onAct('click',resetShapeMuntinPositions)}>${esc('Back to defaults')}</button>`:''}
    </div>
    ${cut}`;
  }
  /* Секция сворачивается, как «Lites of the unit» и «Edge processing»: в левой
     колонке 406 px, и развёрнутая настройка занимала бы её целиком. */
  var title=`<span><b>${esc('Muntin bar')}</b><small>${esc('bar inside the sealed unit')}</small></span>`;
  var head=m?`<button type='button' class='shape-accordion-head' aria-expanded='${sMuntinOpen}' aria-controls='shapeMuntinBody' ${onAct('click',toggleShapeMuntinSection)}>${title}<span class='shape-accordion-state'>${state}</span><span class='shape-muntin-chevron' aria-hidden='true'>${sMuntinOpen?'⌃':'⌄'}</span></button>`:`<div class='shape-accordion-head'>${title}</div>`;
  var action=m?'Remove muntin bar':'Add muntin bar';
  var toggle=`<button type='button' class='shape-muntin-action${m?' remove':''}' title='${esc(action)}' aria-label='${esc(action)}' ${onAct('click',setShapeMuntinEnabled,!m)}>${m?'−':'+'}</button>`;
  return `<div class='shape-subsection shape-accordion shape-muntin-editor${m?' on':''}'><div class='shape-muntin-heading'>${head}${toggle}</div>${m&&sMuntinOpen?`<div id='shapeMuntinBody' class='shape-accordion-body'>${body}</div>`:''}</div>`;
}
/* Деления и цена нужны и в шапке секции, и в самой строке — считаем один раз. */
/* Цена раскладки на форме — по «Count by» работы Muntin и цене профиля (12.12.2026). */
function shapeMuntinPriceText(m){
  var sections=(m.verticalBars+1)*(m.horizontalBars+1);
  /* В заказе — способ этой строки: сохранённая держит свой (salesMuntinLineBy). */
  var line=typeof salesSheetLineOf==='function'?salesSheetLineOf(sDraft):null;
  var by=line?salesMuntinLineBy(line):typeof salesMuntinCountBy==='function'?salesMuntinCountBy():'sections';
  var qty=typeof salesMuntinQtyOf==='function'?salesMuntinQtyOf(Object.assign({enabled:true},m),sDraft,by):sections;
  /* Ставка — та же, что у строки заказа: прайс клиента → профиль → Works, у сохранённой — записанная. */
  var order=salesSheetOrder(),rate=salesMuntinCatalogRate(order,line,m),from=salesRateFrom&&salesRateFrom.list||'';salesRateFrom=null;
  if(line)rate=salesChargePricingState(line,{key:'MUNTIN:section',catalogRate:rate,from:from},order).effectiveRate;
  var cur=(typeof soDraft!=='undefined'&&soDraft&&soDraft.currency)||'CAD';
  return {sections:sections,
    price:rate==null?'—':(qty*rate).toFixed(2)+' '+cur,
    hint:rate==null?'':qty+(by==='length'?' ft':'')+' × '+Number(rate).toFixed(2)+' '+cur};
}
var sMuntinOpen=false;
function toggleShapeMuntinSection(){if(!shapeMuntinDef())return;sMuntinOpen=!sMuntinOpen;render();}
function setShapeMuntinEnabled(on){
  sDraft.muntin=shapeNormalizeMuntin(on?Object.assign({},sDraft.muntin||{},{enabled:true}):{});
  sMuntinOpen=!!on;
  shapeMuntinPruneDims();
  render();
}
function setShapeMuntinSetup(key,value){
  var m=Object.assign({},sDraft.muntin||{});
  if(!m.enabled)return render();
  var t=String(value==null?'':value).trim();
  if(key==='cavityIndex'){if(t==='0'||t==='1')m.cavityIndex=+t;else delete m.cavityIndex;}
  else if(key==='flipped')m.flipped=t==='1'||t==='true';
  else if(key==='productId'||key==='verticalBars'||key==='horizontalBars')m[key]=t;
  else if(key==='layout'){if(t==='prairie')m.fromEdge=m.fromEdge||'8';else delete m.fromEdge;}
  else if(key==='edgeMode'){if(t==='axis')m.edgeMode='axis';else delete m.edgeMode;}
  else{
    /* Мусор не принимаем: пустое поле возвращает заводское значение. */
    if(t&&!fabParseDimStrict(t).ok)return render();
    if(t)m[key]=t;else if(key==='fromEdge')return render();else delete m[key];
  }
  sDraft.muntin=shapeNormalizeMuntin(m);
  shapeMuntinPruneDims();
  render();
}
function setShapeMuntinPosition(kind,i,value){
  var m=Object.assign({},sDraft.muntin||{});
  if(!m.enabled)return render();
  var key=kind==='vertical'?'vertical':'horizontal';
  var list=(m[key]||[]).slice(),t=String(value==null?'':value).trim();
  if(t&&!fabParseDimStrict(t).ok)return render();
  list[i]=t;
  while(list.length&&!String(list[list.length-1]||'').trim())list.pop();
  m[key]=list;
  sDraft.muntin=shapeNormalizeMuntin(m);
  render();
}
function resetShapeMuntinPositions(){
  var m=sDraft.muntin;if(!m||!m.enabled)return;
  sDraft.muntin=shapeNormalizeMuntin({enabled:true,productId:m.productId,bar:m.bar,verticalBars:m.verticalBars,horizontalBars:m.horizontalBars,flipped:m.flipped,cavityIndex:m.cavityIndex,fromEdge:m.fromEdge});
  render();
}
/* Какие операции показывать колонками. Индекс чекбокса берётся из ГЛОБАЛЬНОГО
   SHAPE_EDGE_OPS, поэтому сокращение этого списка не сдвигает toggle. */
function shapeEditorEdgeOps(){
  return shapeEditorLamiAllowed()?SHAPE_EDGE_OPS:SHAPE_EDGE_OPS.filter(function(t){return !shapeIsLamiOnlyOp(t);});
}
function shapeEdgeworkEditor(){
  var groups=shapeGroups(),edgeNames=shapeEdgeNames(shapeDraftGeometry());
  if(!groups.length)return `<div class='shape-subsection shape-accordion shape-edgework-disabled' id='shapeEdgeworkEditor'><button type='button' class='shape-accordion-head' ${onAct('click',toggleShapeSection,'edgework')}><span><b>Edge processing</b><small>Waiting for a valid physical contour</small></span><span class='shape-accordion-state'>finish shape dimensions<i>${sEdgeworkOpen?'−':'+'}</i></span></button>${sEdgeworkOpen?`<div class='shape-accordion-body'><div class='validation-box badbox'>Finish the main contour first — Edge processing will appear automatically when all physical edges are defined.</div></div>`:''}</div>`;
  var operationCount=Object.keys(sDraft.edgeOps||{}).reduce(function(n,id){return n+(sDraft.edgeOps[id]||[]).length;},0);
  return `<div class='shape-subsection shape-accordion' id='shapeEdgeworkEditor'><button type='button' class='shape-accordion-head' ${onAct('click',toggleShapeSection,'edgework')}><span><b>Edge processing</b><small>${groups.length} physical edges · allowance and routing</small></span><span class='shape-accordion-state'>${operationCount?operationCount+' operations':'no processing'}<i>${sEdgeworkOpen?'−':'+'}</i></span></button>${sEdgeworkOpen?`<div class='shape-edgework-scroll'><div class='shape-edgework-matrix${shapeEditorEdgeOps().length>5?' compact':''}' style='--edge-ops:${shapeEditorEdgeOps().length}'>${shapeEdgeLiteTabs()}<div class='shape-edgework-row shape-edgework-labels'><span>Edge work</span>${shapeEditorEdgeOps().map(function(t){return '<span>'+esc(shapeEdgeOpShort(t))+'</span>';}).join('')}</div>${groups.map(function(g,gi){
    var ops=(sEdgeLite==null?(sDraft.edgeOps||{}):((sDraft.lites&&sDraft.lites[String(sEdgeLite)]&&sDraft.lites[String(sEdgeLite)].edgeOps)||{}))[g.id]||[],has=function(t){return ops.some(function(o){return o.type===t;});},miter=ops.find(function(o){return o.type==='Mitering';}),bevel=ops.find(function(o){return o.type==='Beveling';});
    return `<div class='shape-edgework-row'><span class='shape-edge-code'><b>${esc(edgeNames[g.id]||g.id)}</b><small>${dimIn16(g.length)}</small>${sEdgeLite==null?shapeBaseEdgeworkHint(has,g.id):''}</span>${shapeEditorEdgeOps().map(function(t){return `<label class='shape-op-compact ${has(t)?'on':''}' title='${esc(t)}'><input type='checkbox' ${has(t)?'checked':''} ${onAct('change',toggleShapeEdgeOp,gi,SHAPE_EDGE_OPS.indexOf(t),EL_CHECKED)}><span>${esc(shapeEdgeOpShort(t))}</span></label>`;}).join('')}${miter||bevel?`<div class='shape-edge-params'>${miter?`<label>Miter${salesMiterAngleField(miter.angle,`${onAct('change',setShapeOpParam,gi,'Mitering','angle',EL_VALUE)}`)}</label><label>Side<select ${onAct('change',setShapeOpParam,gi,'Mitering','side',EL_VALUE)}><option value='back' ${(miter.side||'back')==='back'?'selected':''}>Back mitre</option><option value='front' ${miter.side==='front'?'selected':''}>Front mitre</option></select></label>`:''}${bevel?`<label>Bevel width<input value='${esc(bevel.width)}' ${onAct('input',setShapeOpParam,gi,'Beveling','width',EL_VALUE)}></label><label>Side<select ${onAct('change',setShapeOpParam,gi,'Beveling','side',EL_VALUE)}><option value='front' ${(bevel.side||'front')==='front'?'selected':''}>Front bevel</option><option value='back' ${bevel.side==='back'?'selected':''}>Back bevel</option></select></label>`:''}</div>`:''}</div>`;
  }).join('')}</div></div>`:''}</div>`;
}

function addShapeFeature(type){
  var geo=shapeDraftGeometry(),f=newShapeFeature(type,geo);
  /* Второй радиус — на первый свободный угол: на тот же вставал сразу Invalid Shape (аудит 13.12.2026). */
  if(type==='radius'){
    var taken=(sDraft.features||[]).filter(function(x){return x&&x.type==='radius';}).map(function(x){return x.vertexId;}),free=(geo.vertices||[]).find(function(v){return taken.indexOf(v.id)<0;});
    if(taken.length&&!free){alert('Every corner already has a radius.');return;}
    if(free)f.vertexId=free.id;
  }
  sManufacturingOpen=true;sManufacturingSelected=null;
  if(shapeIsPointMark(f)){
    /* Все метки, кроме штампа, встают в центр стекла и расходятся, если центр
       уже занят. Штамп сохраняет своё историческое место у нижней кромки. */
    var g=shapeManufacturingGeometry(),centred=type!=='stamp';
    var point=centred?shapeFreeMarkPoint(g,shapeDefaultSandblastPoint(g)):shapeDefaultStampPoint(g,f);
    f.x=shapeFrac16(point[0]);f.y=shapeFrac16(point[1]);
    shapeDimEntry(f.id,'h').ref=centred&&g?(point[0]<=(g.b.minX+g.b.maxX)/2?'left':'right'):'right';
    shapeDimEntry(f.id,'v').ref=centred&&g?(point[1]<=(g.b.minY+g.b.maxY)/2?'bottom':'top'):'bottom';
  }
  /* Новое окно, радиус, штамп — открыто и с курсором в числе (11.12.2026). */
  sFeatureExpandedId=f.id;sShapeFocusCard=f.id;if(shapeIsPointMark(f))sMarksTop=f.type==='stamp'?'stamp':'surface';
  sDraft.features.push(f);if(f.type==='radius')shapeRadiusInheritAR(f.vertexId);render();
}
function setShapeFeature(i,k,v){if(sDraft.features[i])sDraft.features[i][k]=v;refreshShapeEditor();}
function setShapeFeatureAndRender(i,k,v){var f=sDraft.features[i];if(f&&f.type==='radius'&&k==='vertexId'&&f.vertexId&&f.vertexId!==v)shapeForgetEdges(['R:'+f.vertexId]);if(f)f[k]=v;if(f&&f.type==='radius'&&k==='vertexId')shapeRadiusInheritAR(v);render();}
function setShapeStampType(i,v){
  var f=sDraft.features[i];if(!f||f.type!=='stamp'||SHAPE_STAMP_TYPES.indexOf(v)<0)return;
  f.stampType=v;f.text=v==='OWN Stamp'?'':v;render();
}
function removeShapeFeature(i){var f=sDraft.features[i];if(f&&f.type==='radius'&&f.vertexId)shapeForgetEdges(['R:'+f.vertexId]);
  /* Вырез удалили — его фурнитура остаётся на той же стороне, но уже края стекла:
     видно в карточке, ничего не пропадает молча. */
  if(f&&f.type==='cutout')shapeManufacturingItems().forEach(function(it){if(it.cutoutId===f.id)delete it.cutoutId;});if(f&&sDraft.dims)delete sDraft.dims[f.id];if(f&&sFeatureExpandedId===f.id)sFeatureExpandedId=null;sDraft.features.splice(i,1);render();}
function shapeFeatureFields(f,i,geo){
  function input(label,k){return `<label>${label}<input value='${esc(f[k])}' ${onAct('input',setShapeFeature,i,String(k),EL_VALUE)}></label>`;}
  if(f.type==='hole')return input('Diameter','diameter')+input('X from origin','x')+input('Y from origin','y')+input('Min edge clearance','minEdge');
  if(f.type==='cutout'){
    /* Вырез позиционируется ДО ЦЕНТРА, как отверстие: владелец разбирал их
       рядом и просил одинаковую привязку. В записи по-прежнему лежит нижний
       левый угол — от него строится контур реза. */
    var g=shapeManufacturingGeometry(),pos=g?shapeCutoutCenterPosition(f,g):null;
    var geoFields=pos?`<div class='shape-mi-hole-position-grid'>
      <div class='shape-mi-axis-card'><label>Horizontal reference<select ${onAct('change',shapeSetDimRef,String(f.id??''),'h',EL_VALUE)}>${shapeRefOptionsHTML('h',pos.hRef)}</select></label><label>Distance to center<input value='${esc(shapeFrac16(pos.hDistance))}' ${onAct('change',shapeSetCutoutCenter,i,'h',EL_VALUE)}><small>${shapeRefHint('h',pos.hRef)}</small></label></div>
      <div class='shape-mi-axis-card'><label>Vertical reference<select ${onAct('change',shapeSetDimRef,String(f.id??''),'v',EL_VALUE)}>${shapeRefOptionsHTML('v',pos.vRef)}</select></label><label>Distance to center<input value='${esc(shapeFrac16(pos.vDistance))}' ${onAct('change',shapeSetCutoutCenter,i,'v',EL_VALUE)}><small>${shapeRefHint('v',pos.vRef)}</small></label></div>
    </div>`:input('X from origin','x')+input('Y from origin','y');
    return geoFields+input('Width','width')+input('Height','height')+input('Corner radius','cornerRadius')+shapeDimControlsHTML(f.id,[{key:'h',label:'Horizontal'},{key:'v',label:'Vertical'}]);
  }
  if(f.type==='stamp'){
    var sg=shapeManufacturingGeometry(),sp=sg?shapeStampPosition(f,sg):null,current=shapeStampType(f);
    var options=SHAPE_STAMP_TYPES.map(function(t){return `<option value='${esc(t)}' ${current===t?'selected':''}>${esc(t)}</option>`;}).join('');
    var placement=sp?`<div class='shape-mi-hole-position-grid'>
      <div class='shape-mi-axis-card'><label>Horizontal reference<select ${onAct('change',shapeSetDimRef,String(f.id??''),'h',EL_VALUE)}>${shapeRefOptionsHTML('h',sp.hRef)}</select></label><label>Distance to center<input value='${esc(shapeFrac16(sp.hDistance))}' ${onAct('change',shapeSetStampDistance,i,'h',EL_VALUE)}><small>${shapeRefHint('h',sp.hRef)}</small></label></div>
      <div class='shape-mi-axis-card'><label>Vertical reference<select ${onAct('change',shapeSetDimRef,String(f.id??''),'v',EL_VALUE)}>${shapeRefOptionsHTML('v',sp.vRef)}</select></label><label>Distance to center<input value='${esc(shapeFrac16(sp.vDistance))}' ${onAct('change',shapeSetStampDistance,i,'v',EL_VALUE)}><small>${shapeRefHint('v',sp.vRef)}</small></label></div>
    </div>`:input('X from origin','x')+input('Y from origin','y');
    var own=current==='OWN Stamp'?`<label>Custom stamp text<input maxlength='24' value='${esc(f.text)}' placeholder='Enter stamp text' ${onAct('input',setShapeFeature,i,'text',EL_VALUE)}><small>Up to 24 characters · shown on the production drawing</small></label>`:'';
    return `<label>Stamp type<select ${onAct('change',setShapeStampType,i,EL_VALUE)}>${options}</select><small class='shape-stamp-free-note'>FREE · production drawing only</small></label>`+own+placement+shapeMarkTextSizeHTML(f,i)+shapeDimControlsHTML(f.id,[{key:'h',label:'Horizontal'},{key:'v',label:'Vertical'}]);
  }
  if(shapeIsPointMark(f)&&f.type!=='stamp'){
    var bg=shapeManufacturingGeometry(),bp=bg?shapeStampPosition(f,bg):null;
    var bPlacement=bp?`<div class='shape-mi-hole-position-grid'>
      <div class='shape-mi-axis-card'><label>Horizontal reference<select ${onAct('change',shapeSetDimRef,String(f.id??''),'h',EL_VALUE)}>${shapeRefOptionsHTML('h',bp.hRef)}</select></label><label>Distance to center<input value='${esc(shapeFrac16(bp.hDistance))}' ${onAct('change',shapeSetSandblastDistance,i,'h',EL_VALUE)}><small>${shapeRefHint('h',bp.hRef)}</small></label></div>
      <div class='shape-mi-axis-card'><label>Vertical reference<select ${onAct('change',shapeSetDimRef,String(f.id??''),'v',EL_VALUE)}>${shapeRefOptionsHTML('v',bp.vRef)}</select></label><label>Distance to center<input value='${esc(shapeFrac16(bp.vDistance))}' ${onAct('change',shapeSetSandblastDistance,i,'v',EL_VALUE)}><small>${shapeRefHint('v',bp.vRef)}</small></label></div>
    </div>`:input('X from origin','x')+input('Y from origin','y');
    /* Пескоструй спрашивает покрытие и сторону, подложка зеркала — только
       сторону, герметик кромки — ничего: он идёт по периметру, стороны у него
       нет. Спрашивать её значило бы требовать от цеха ответ, которого не
       существует, а пустое поле в наряде читается как «забыли заполнить». */
    var side=f.type==='sandblast'?shapeSandblastSide(f):shapeMirrorSide(f);
    var coverageField=f.type==='sandblast'?`<label>Coverage<select ${onAct('change',setShapeFeatureAndRender,i,'coverage',EL_VALUE)}><option value='full' ${shapeSandblastCoverage(f)==='full'?'selected':''}>Full covered</option><option value='pattern' ${shapeSandblastCoverage(f)==='pattern'?'selected':''}>Pattern</option></select></label>`:'';
    var sideField=f.type==='mirrorsealant'?'':`<label>Glass side<select ${onAct('change',setShapeFeatureAndRender,i,'side',EL_VALUE)}><option value='front' ${side==='front'?'selected':''}>Front</option><option value='back' ${side==='back'?'selected':''}>Back</option></select><small>Printed explicitly on the production drawing</small></label>`;
    return coverageField+sideField+shapeMarkTextSizeHTML(f,i)+
      bPlacement+shapeDimControlsHTML(f.id,[{key:'h',label:'Horizontal'},{key:'v',label:'Vertical'}]);
  }
  if(f.type==='radius')return `<label>Physical vertex<select ${onAct('change',setShapeFeatureAndRender,i,'vertexId',EL_VALUE)}>${(geo.vertices||[]).map(function(v){return `<option value='${esc(v.id)}' ${v.id===f.vertexId?'selected':''}>${esc(v.id+' · '+v.label)}</option>`;}).join('')}</select></label>`+input('Radius','radius');
  if(f.type==='hardware')return input('Template / name','name')+`<label>Physical edge<select ${onAct('change',setShapeFeatureAndRender,i,'edgeId',EL_VALUE)}>${(function(names){return shapeEdgeGroups(geo).map(function(e){return `<option value='${esc(e.id)}' ${e.id===f.edgeId?'selected':''}>${esc((names[e.id]||e.id)+' · '+dimIn16(e.length))}</option>`;}).join('');})(shapeEdgeNames(geo))}</select></label>`+input('Distance along edge','distance')+input('Inset','inset')+input('Prep width','prepWidth')+input('Prep height','prepHeight')+input('Hole diameter','holeDia');
  return '';
}

function shapeFeatureSummary(f,geo){
  if(f.type==='hole')return 'Ø '+f.diameter+' · X '+f.x+' · Y '+f.y;
  if(f.type==='cutout')return f.width+' × '+f.height+' · X '+f.x+' · Y '+f.y;
  if(f.type==='radius')return (f.vertexId||'—')+' · R '+f.radius;
  if(f.type==='hardware')return (f.name||'Hardware')+' · '+(f.edgeId||'—')+' @ '+f.distance;
  if(f.type==='stamp')return shapeStampText(f);
  if(shapeIsPointMark(f)&&f.type!=='stamp')return shapeSurfaceMarkLabel(f);return '';
}
/* Геометрия, которая ДЕЙСТВИТЕЛЬНО меняет контур реза: внутренний вырез и
   радиусный угол. Всё остальное в этой категории — метки на чертёж. */
function shapeGeometryBodyHTML(geo){
  var titles={hole:'Legacy cutting hole',cutout:'Internal cutout',radius:'Radius corner',hardware:'Legacy hardware prep'};
  var rows=sDraft.features.map(function(f,i){return {f:f,i:i};}).filter(function(x){return !shapeIsPointMark(x.f);}),legacy=rows.filter(function(x){return x.f.type==='hole'||x.f.type==='hardware';}).length;
  return `<div class='shape-feature-add'><button class='sm' ${onAct('click',addShapeFeature,'cutout')}>+ Internal cutout</button>${(geo.vertices||[]).length?`<button class='sm' ${onAct('click',addShapeFeature,'radius')}>+ Radius corner</button>`:''}<span>These items are fabricated from the finished drawing after edgework.</span></div>${legacy?`<div class='validation-box warnbox compact-warning'><b>Legacy geometry items: ${legacy}</b><span>These older Hole / Hardware features are geometry-bound. Delete them unless that finished geometry is intentional.</span></div>`:''}<div class='shape-feature-list'>${rows.length?rows.slice().reverse().map(function(row){
    var f=row.f,i=row.i;
    var expanded=sFeatureExpandedId===f.id;
    return `<div class='shape-feature-card collapsed-card${expanded?' expanded':''}' data-mi-card='${esc(f.id)}'><div class='shape-feature-card-head'><button type='button' class='shape-feature-card-toggle' ${onAct('click',toggleShapeFeatureCard,String(f.id??''))}><span><b>${esc(titles[f.type]||f.type)}</b><small>${shapeCutFlagHTML(true)}<span data-raw>${esc(shapeFeatureSummary(f,geo))}</span></small></span><i>${expanded?'−':'+'}</i></button><button class='sm dl' ${onAct('click',removeShapeFeature,i)}>×</button></div>${expanded?`<div class='shape-feature-fields'>${shapeFeatureFields(f,i,geo)}</div>`:''}</div>`;
  }).join(''):'<div class="empty compact">No contour changes</div>'}</div>`;
}
/* ---------- Cutout — ОДНА категория ----------
   Решение владельца 31 августа 2026: «давай сделаем это одной категорией
   Cutout — там будут hinge clamp patch cutout radius corner», и следом «hole
   тоже туда». Цех уже считает их одной семьёй: станция FAB описана как работа
   по ТЕЛУ стекла (hole · notch · cutout · radius · hinge · clamp), в отличие
   от EDGE — работы по периметру (erp/shopfloor/data).

   Плоским списком свести нельзя, и это не оформление: половина элементов
   меняет файл раскроя, а половина нет. Перепутанная кнопка означала бы молча
   уехавший рез — деталь приедет с вырезом, которого никто не заказывал.
   Поэтому внутри категории две подписанные группы плюс метка на карточке.

   Редактор ОДИН на оба источника. У фигуры из DXF своей геометрии в ERP нет —
   контур принадлежит файлу из Fusion 360, — поэтому вторая группа там просто
   не показывается; список меток для DXF подменяет shape-production-ui. */
function shapeCutoutItemCount(){
  var external=shapeIsDxfSource(sDraft),annotations=shapeStampFeatures().length+shapeSurfaceMarkFeatures().length,marks=shapeManufacturingItems().length+annotations,cuts=external?0:(sDraft.features||[]).filter(function(f){return !shapeIsPointMark(f);}).length;
  return marks+cuts+shapeNotchCorners().length;
}
function shapeCutoutEditor(geo,workspace){
  var external=shapeIsDxfSource(sDraft),total=shapeCutoutItemCount();
  var body=`<div class='shape-cut-group marks'><div class='shape-cut-group-head'><b>Does not change the cut</b><small>drawing marks · paid services shown below · never enters the cutting file</small></div>${shapeMarksBodyHTML()}</div>
    ${external?'':`<div class='shape-cut-group cuts'><div class='shape-cut-group-head'><b>Changes the cutting shape</b><small>goes into cutting and to the machine</small></div>${shapeGeometryBodyHTML(geo)}</div>`}
    ${shapeManufacturingServicesHTML()}`;
  if(workspace)return `<div class='shape-cutout-workspace'>${body}</div>`;
  return `<div class='shape-subsection shape-accordion shape-cutout'><button type='button' class='shape-accordion-head' ${onAct('click',toggleShapeSection,'cutout')}><span><b>Fabrication</b><small>Hole · hardware · stamp · sandblast · cutout · radius corner</small></span><span class='shape-accordion-state'>${total?esc(total+(total===1?' item':' items')):'no items'}<i>${sManufacturingOpen?'−':'+'}</i></span></button>${sManufacturingOpen?`<div class='shape-accordion-body'>
    ${body}</div>`:''}</div>`;
}
function shapeArtifacts(r){
  if(r.externalFile)return `<div class='shape-artifacts dxf-source'><b>Current revision cutting file</b><span>The Fusion 360 DXF is used as an external cutting file. ERP stores metadata, the preview contour and dimensions, but does not store the original DXF contents and cannot download the file again.</span><small>ERP exports of Production SVG, Cutting SVG, Machine JSON and Generic DXF are disabled for this revision: they must not replace the external cutting file.</small></div>`;
  var disabled=r.valid?'':'disabled';
  /* На листе чертежа скачивается чертёж, на листе резки — файл резки.
     Файл для станка держим отдельно от проверочного: неизвестно, как станок
     отреагирует на посторонние слои, поэтому в нём только линия реза. */
  if(sView==='cutting')return `<div class='shape-artifacts'><b>Current revision files</b><button ${disabled} ${onAct('click',downloadShapeArtifact,'dxf')}>Cutting DXF</button><button ${disabled} ${onAct('click',downloadShapeArtifact,'check')}>Check DXF</button><button ${disabled} ${onAct('click',downloadShapeArtifact,'json')}>Machine JSON</button><button ${disabled} ${onAct('click',downloadShapeArtifact,'cutting')}>Cutting SVG</button><small>Cutting DXF — the cut line only, layer CUT_OUTER, origin at the lower-left corner of the cut: this is the machine file. Check DXF — for verification, layers FINISHED_OUTER, CUT_OUTER, SAFETY_BORDER and REFERENCE in the finished-contour origin; do not send it to the machine.</small></div>`;
  return `<div class='shape-artifacts'><b>Current revision files</b><button ${disabled} ${onAct('click',downloadShapeArtifact,'finished')}>Finished DXF</button><button ${disabled} ${onAct('click',downloadShapeArtifact,'production')}>Production SVG</button><small>Finished DXF — the finished part: contour, holes and cutouts, no allowance. Origin at the lower-left corner of the finished contour.</small></div>`;
}
function shapeForm(){
  /* Полный render() пересоздаёт DOM, поэтому подсветку полей ставим сразу
     после вставки разметки — иначе первый показ был бы без неё. */
  setTimeout(function(){shapeMarkFields();shapeFitPreview();},0);
  var r=shapeDraftResult(),external=shapeIsDxfSource(sDraft),geo=external?{ok:false,points:[],edges:[],vertices:[]}:shapeDraftGeometry(),presetOptions=shapePresetChoices(sDraft.type).map(function(p){return `<option value='${p.id}' ${p.id===sDraft.type?'selected':''}>${esc(p.code+' · '+p.label)}</option>`;}).join('');
  var master=external?`<div class='grid shape-master-fields'><div><label>Name *</label><input value='${esc(sDraft.name||'')}' ${onAct('input',shapeDraftName,EL_VALUE)}></div><div><label>Shape type</label><select ${onAct('change',setShapeType,EL_VALUE)}>${presetOptions}</select></div><div><label>Width</label><input class='ro' readonly value='${esc(frac64((sDraft.source.preview.width16||0)/16))}'></div><div><label>Height</label><input class='ro' readonly value='${esc(frac64((sDraft.source.preview.height16||0)/16))}'></div></div>`:`<div class='grid shape-master-fields'><div><label>Name *</label><input value='${esc(sDraft.name||'')}' ${onAct('input',shapeDraftName,EL_VALUE)}></div><div><label>Shape type</label><select ${onAct('change',setShapeType,EL_VALUE)}>${presetOptions}</select></div>${shapeMasterSizeFields()}</div>`;
  var controls=external?`<div class='validation-box infobox'>Configurator geometry is disabled for this revision: the contour and bounding dimensions were read from the external DXF.</div>${shapeCutoutEditor(geo)}`:`${sDraft.type==='smart'?shapeSmartControls():shapeGenericControls()}${shapeCutoutEditor(geo)}${shapeEdgeworkEditor()}`;
  var tabs=external?`<div class='shape-view-tabs'><button class='${sView!=='cutting'?'on':''}' ${onAct('click',setShapeView,'production')}>Production Drawing</button><button class='${sView==='cutting'?'on':''}' ${onAct('click',setShapeView,'cutting')}>Cutting DXF</button>${shapeMetricToggleButton(true)}${shapePrintButtonHTML()}</div>`:`<div class='shape-view-tabs'><button data-shape-view='production' class='${sView!=='cutting'?'on':''}' ${onAct('click',setShapeView,'production')}>Production Drawing</button><button data-shape-view='cutting' class='${sView==='cutting'?'on':''}' ${onAct('click',setShapeView,'cutting')}>Cutting Shape</button>${shapeMetricToggleButton(sView==='cutting')}${shapePrintButtonHTML()}</div>`;
  return `<div class='module-editor' id='shapeEditorRoot'><div class='module-editor-head'><div><h3>${sEdit==='new'?'New Production Shape':'Edit shape'}</h3><p>${external?'Cutting comes from a Fusion 360 DXF; ERP stores only the derived 2D contour and dimensions, not the original file contents.':'All dimensions are finished sizes in inches. Invalid geometry cannot be saved or exported.'}</p></div></div>
    <div class='shape-editor-layout'><div class='shape-controls' data-keep-scroll='shape-controls:${sShapeOpenSeq}:${sWorkspaceTab}'>
      ${master}${shapeSourceEditor()}${controls}
    </div><div class='shape-preview-side'>${tabs}<div id='shapeHiddenMetricControls'>${shapeMetricHiddenControlsHTML(r)}</div><div id='shapeLivePreview' class='shape-drawing-preview gf-light'>${shapePreviewMarkup(r)}</div><div id='shapeLiveDerived'>${shapeDerivedHTML(r)}</div>${shapeArtifacts(r)}</div></div>
    <div class='err' id='e_shape'></div><div class='row'><button class='pri' ${onAct('click',saveShape)}>Save revision</button><button ${onAct('click',cancelShapeEdit)}>Cancel</button></div></div>`;
}

function saveShape(){
  var e=document.getElementById('e_shape');e.style.display='none';sDraft.name=String(sDraft.name||'').trim();if(!sDraft.name)return fail(e,'Enter a name');
  var r=ShapeModule.compute(sDraft),external=r.externalFile&&r.sourceValid;if(!r.valid&&!external)return fail(e,(r.errors&&r.errors.length?r.errors:[r.reason]).map(function(x){return String(x||'');}).join(' · '));
  var prior=sEdit==='new'?null:DB.shapeDef[sEdit];
  var saved=r.definition||normalizeShapeDef(sDraft);saved.name=sDraft.name;saved.revision=prior?(prior.revision||0)+1:1;saved.status='draft';muntinSnap(saved.muntin);
  /* Чертёж Recut пишется одной записью вместе с Recut и батчем (erp/quality/recut). */
  if(typeof salesBridgeSaveRecut==='function'&&salesBridgeSaveRecut(saved,e))return;
  if(sEdit==='new')DB.shapeDef.push(saved);else DB.shapeDef[sEdit]=saved;var savedId=saved.id;touch();
  if(typeof salesBridgeOnShapeSaved==='function'&&salesBridgeOnShapeSaved(savedId))return;
  sEdit=null;sDraft=null;render();
}
function cancelShapeEdit(){if(typeof salesBridgeCancel==='function'&&salesBridgeCancel('shape'))return;sEdit=null;sDraft=null;render();}
function shapeSafeFileName(s){return String(s||'shape').trim().replace(/[^A-Za-z0-9._-]+/g,'_').replace(/^_+|_+$/g,'')||'shape';}
function shapeDownload(textValue,mime,name){var b=new Blob([textValue],{type:mime}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=name;a.click();setTimeout(function(){URL.revokeObjectURL(a.href);},1000);}
/* cuts — для Finished DXF: 'with' / 'none'; не задано и на стекле есть вырез фурнитуры — сначала окно выбора. */
function downloadShapeArtifact(kind,cuts){
  if(kind==='finished'&&!cuts&&typeof shapeHwDxfCuts==='function'&&shapeHwDxfCuts())return shapeHwDxfOpen('draft');
  var r=shapeDraftResult();if(r.externalFile)return alert('ERP-generated artifacts are unavailable for an external DXF source.');if(!r.valid)return alert(String(r&&r.reason||''));var base=shapeSafeFileName(r.definition.name)+'_R'+(r.definition.revision||0);
  if(kind==='production')shapeDownload(shapeDrawnProductionSvg(r,false),'image/svg+xml',base+'_production.svg');
  if(kind==='cutting')shapeDownload(ShapeModule.cuttingSvg(r),'image/svg+xml',base+'_cutting.svg');
  if(kind==='json')shapeDownload(JSON.stringify(ShapeModule.machinePayload(r),null,2),'application/json',base+'_machine.json');
  if(kind==='dxf')shapeDownload(ShapeModule.genericDxf(r),'application/dxf',base+'_cutting.dxf');
  if(kind==='finished'){var hw=cuts==='with'?shapeHwGlassCuts((r.cutting&&r.cutting.finishedPoints)||r.points,((r.featureGeometry||{}).cutouts||[]).map(function(x){return x.points;})):null;if(hw&&hw.error)return alert(hw.error);shapeDownload(ShapeModule.finishedDxf(r,hw),'application/dxf',base+(hw?'_finished_cutouts.dxf':'_finished.dxf'));}
  if(kind==='check')shapeDownload(ShapeModule.checkDxf(r),'application/dxf',base+'_check.dxf');
}
function delShape(i){var s=DB.shapeDef[i];if(typeof salesShapeHasReferences==='function'&&salesShapeHasReferences(s.id))return alert('Cannot delete — this Shape is used by a Sales Order');if(!confirm('Delete this shape?'))return;DB.shapeDef.splice(i,1);touch();render();}
