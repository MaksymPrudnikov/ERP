/* =====================================================================
   erp/nav  ·  erp-1.0
   Меню по доменам + маршрутизация вкладок + render().
   IN : tab / subtab
   OUT: DOM
   Правило: файл не знает про цены, клиентов и заказы. Только вход→выход.
   ===================================================================== */

/* Меню Glass Farm (владелец, 1 октября 2026): узкая полоса иконок с
   подписями, как в Figma. Сверху — работа офиса по ходу заказа, внизу —
   редкое. Заглушек «planned» нет. Раздел виден только по подсвеченной иконке:
   шапки и заголовка-повтора нет. На узком экране (планшет станции, телефон)
   то же меню — нижний таб-бар: первые пять пунктов и «More». */
/* Окно вопроса браузера запрещено (панель приложения, встроенный браузер):
   confirm молча отвечает «нет», и кнопка кажется мёртвой (владелец,
   02.11.2026: Reset и Save). Человек не отвечает за 20 мс — экран говорит. */
function confirmWatch(native){
 return function(m){const t=performance.now(),r=native.call(window,m);if(!r&&performance.now()-t<20)confirmBlocked();return r;};
}
function confirmBlocked(){
 let el=document.getElementById('confirmBlocked');
 if(!el){el=document.createElement('div');el.id='confirmBlocked';el.className='confirm-blocked';el.setAttribute('role','alert');el.onclick=()=>el.remove();document.body.appendChild(el);}
 el.textContent='This window cannot show the question, so nothing was done. Open Glass Farm in Chrome.';
}
if(typeof window!=='undefined'&&typeof window.confirm==='function')window.confirm=confirmWatch(window.confirm);
const NAV=[
 {k:'sales', label:'Sales', icon:'sales'},
 {k:'optimization', label:'Optimize', title:'Optimization', icon:'optimize'},
 {k:'production', label:'Production', icon:'factory'},
 {k:'shipping', label:'Shipping', icon:'shipping'},
 {k:'finance', label:'Finance', icon:'finance'},
 {k:'purchasing', label:'Purchasing', icon:'purchase'},
 {k:'inventory', label:'Inventory', icon:'inventory'},
 {k:'customers', label:'Customers', icon:'users'},
 {k:'reports', label:'Reports', icon:'report'},
 {k:'commissions', label:'Agents', icon:'link'},
 {k:'masterdata', label:'Data', title:'Master Data', icon:'database', bottom:1},
 {k:'users', label:'Users', icon:'users', bottom:1},
 {k:'dashboard', label:'Overview', icon:'home', bottom:1}
];
const NAV_TABBAR=5;
let tab='dashboard';
let navMoreOpen=false;
/* Светлая и тёмная тема (владелец, 1 октября 2026): переключает клик по
   логотипу, выбор помнит этот браузер. Чертежи и печать остаются светлыми. */
const THEME_KEY='glass_farm_theme';
function themeApply(dark){document.documentElement.setAttribute('data-theme',dark?'dark':'light');}
function toggleTheme(){const dark=document.documentElement.getAttribute('data-theme')!=='dark';themeApply(dark);try{localStorage.setItem(THEME_KEY,dark?'dark':'light');}catch(e){}}
try{themeApply(localStorage.getItem(THEME_KEY)==='dark');}catch(e){themeApply(false);}

function navItemHTML(n,i){
 const on=tab===n.k||(n.k==='sales'&&tab==='configurators');
 return `<button type="button" class="nav-item${on?' on':''}${i>=NAV_TABBAR?' nav-extra':''}" aria-current="${on?'page':'false'}" title="${n.title||n.label}" ${onAct('click',navGo,String(n.k))}>${ico(n.icon)}<span>${n.label}</span></button>`;
}
function navToggleMore(){navMoreOpen=!navMoreOpen;renderNav();}
/* Доступ — галочки разделов в Users (владелец, 3 октября 2026: «видит / не
   видит»): раздела без галочки нет в меню, и он не открывается. Проверка
   одна — accessCan (erp/access). */
function renderNav(){
 const main=NAV.filter(n=>!n.bottom&&accessCan(n.k)),low=NAV.filter(n=>n.bottom&&accessCan(n.k));
 document.getElementById('side').innerHTML =
  `<button type="button" class="brand-mark" title="Glass Farm · light / dark" aria-label="Switch light or dark theme" ${onAct('click',toggleTheme)}>GF</button>` +
  main.map((n,i)=>navItemHTML(n,i)).join('') +
  `<span class="nav-sp"></span>` +
  low.map((n,i)=>navItemHTML(n,main.length+i)).join('') +
  (typeof signinNavHTML==='function'?signinNavHTML():'') +
  navMoreHTML(main.concat(low));
}
/* Телефон (меню внизу): разделы после пятого — в панели More над вкладками.
   Открыт раздел оттуда — кнопка More подсвечена и подписана им (аудит Codex
   30.11.2026: вкладки сжимались до нуля, текущий раздел пропадал из меню). */
function navMoreHTML(list){
 const extra=list.slice(NAV_TABBAR),cur=extra.find(n=>tab===n.k||(n.k==='sales'&&tab==='configurators'));
 const sheet=navMoreOpen?`<div class="nav-sheet" role="menu">${extra.map(n=>`<button type="button" role="menuitem" class="nav-sheet-item${n===cur?' on':''}" ${onAct('click',navGo,String(n.k))}>${ico(n.icon)}<span>${n.title||n.label}</span></button>`).join('')}${typeof signinNavHTML==='function'?signinNavHTML().replace('nav-item nav-extra nav-user','nav-sheet-item nav-user'):''}</div>`:'';
 return `<button type="button" class="nav-item nav-more${navMoreOpen?' open':''}${cur?' on':''}" aria-expanded="${navMoreOpen}" ${onAct('click',navToggleMore)}>${ico(cur&&!navMoreOpen?cur.icon:'more')}<span>${cur&&!navMoreOpen?esc(cur.label):'More'}</span></button>${sheet}`;
}
/* Тап мимо панели More закрывает её. */
document.addEventListener('pointerdown',e=>{if(navMoreOpen&&e.target&&e.target.closest&&!e.target.closest('#side')){navMoreOpen=false;renderNav();}},true);

/* Переход по меню. Модуль может придержать уход (заказ с несохранёнными
   правками спрашивает «сохранить?») — стражи в window.NAV_GUARDS; этот файл
   про заказы по-прежнему не знает. */
/* then — вид раздела (плитки Overview: вкладка, фильтр): экран рисуется один
   раз, уже с ним. Раньше раздел рисовался, потом ещё раз с видом — To batch
   и Due this week дважды (0,5–0,8 с лишних на слабом ПК, 24.11.2026). Уход
   придержали (несохранённый заказ) — вид не ставится, как и раньше. */
function navGo(k,then){
 if(!accessCan(k))return;
 let now=true;
 /* Вид упал с ошибкой — раздел всё равно рисуется (ошибка уходит дальше, в
    полосу «Something went wrong»), иначе на экране остался бы прежний. */
 const go=()=>{tab=k;subtab=null;navMoreOpen=false;if(!then||!now){render();return;}const n=renderCount;try{then();}finally{if(renderCount===n)render();}};
 if((window.NAV_GUARDS||[]).some(g=>g(k,go))){now=false;return;}
 go();
}
let subtab=null;
/* И апостроф: атрибуты в шаблонах — и в '…', и в "…". Без него Mark
   O'Brien обрезался до «O», а текст после ' становился атрибутом
   (аудит Codex 09.11.2026, F01). */
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* ИСПРАВЛЕНО (авг 2026): данные, которые ввёл пользователь, переводчику не отдаём.
   applyLang ходит по ВСЕМ текстовым узлам, поэтому станция с названием «Закалка»
   в EN превращалась в «Tempering» — то есть RU/EN менял сами данные, а не интерфейс.
   raw() помечает узел атрибутом data-raw, и переводчик его пропускает.
   Для <option> тот же смысл даёт атрибут data-raw прямо на теге.

   Исключение — строки, которые засеяли МЫ (примечания к справочникам цеха):
   их перевод остаётся, иначе в EN каталог по умолчанию был бы русским. Как только
   пользователь перепишет примечание — значение перестаёт совпадать с засеянным
   и дальше не переводится никогда. */
/* Имён станций и рабочих мест здесь БОЛЬШЕ НЕТ, и это не пропуск. У них
   появилось поле nameEn: пользователь заполнил в CSV обе колонки, поэтому
   язык выбирает нужную, а не переводит содержимое базы словарём. В словаре
   остались только примечания — их пользователь написал в одном языке. */
const SEED_TEXT=new Set([].concat(
 (DEFAULT.station||[]).map(s=>s.note),
 (DEFAULT.serviceRate||[]).map(w=>w.note)
).filter(Boolean));
const raw=s=>{s=String(s??'');
 /* засеянное значение оборачиваем в свой <span>: так оно становится отдельным
    текстовым узлом и попадает в словарь целиком, а не куском чужой фразы */
 return SEED_TEXT.has(s)?`<span>${esc(s)}</span>`:`<span data-raw>${esc(s)}</span>`;};
const fail=(el,m)=>{el.textContent=m;el.style.display='block';};
/* Количество стёкол, юнитов и листов — только целое число (владелец,
   20.10.2026): в полях inputmode="numeric" точку, запятую, минус и «e» не
   набрать. Деньги, проценты и дни этого признака не имеют. */
document.addEventListener('keydown',e=>{const t=e.target;if(t&&t.matches&&t.matches('input[inputmode="numeric"]')&&['.',',','-','+','e','E'].includes(e.key))e.preventDefault();},true);

/* Отрисовка — одна область указателей (erp/read-scope): экран строит «где
   стёкла заказа» и подобное один раз, а не на каждый заказ. */
let renderCount=0;
function render(){renderCount++;return readScope(renderScreen);}
function renderScreen(){
 document.body.classList.toggle('shape-workspace-mode',tab==='configurators'&&typeof sEdit!=='undefined'&&sEdit!==null&&typeof sDraft!=='undefined'&&!!sDraft);
 /* Экран станции — без меню и шапки ERP (view/station). */
 document.body.classList.toggle('station-mode',tab==='station');
 /* Раздел — у body: телефону нужен свой вид кнопок раздела (styles/mobile.css). */
 document.body.dataset.tab=tab;
 /* Ушли со станции — камера скана выключается сразу (erp/production/scan-camera),
    и тогда, когда доступ к камере запрещён и окно ещё стоит (аудит Qwen 30.11.2026). */
 if(tab!=='station'&&typeof scanCamClose==='function')scanCamClose();
 /* Офис без входа — только экран «Who is working?» (erp/signin). */
 const gate=typeof signinNeeded==='function'&&signinNeeded();
 document.body.classList.toggle('signin-mode',gate);
 if(gate){document.getElementById('app').innerHTML=signinView();document.title='Sign in · Glass Farm';return;}
 if(typeof signinMarkOwner==='function'&&signinMarkOwner()===false)return;
 if(typeof authLogFlush==='function')authLogFlush();
 /* Ни одного своего раздела (снял с себя последний) — пустой Overview, как
    при входе, а не прежний экран (аудит 19.10.2026, F12). */
 if(tab!=='station'&&!accessCan(tab)){const open=NAV.find(n=>accessCan(n.k)),next=open?open.k:'dashboard';if(next!==tab){tab=next;subtab=null;}}
 /* Export / Import JSON — вся база целиком, это дело администратора (Users). */
 document.body.classList.toggle('no-admin',!accessCan(ACCESS_ADMIN));
 renderNav();
 document.getElementById('dirty').style.display=dirty&&!(typeof cloudSync!=='undefined'&&cloudSync.on)?'inline-flex':'none';
 const meta={
  dashboard:['Overview','Orders, shop and shipping now'],
  reports:['Reports','Report builder'],
  commissions:['Agents','People who bring customers · commission'],
  users:['Users','Office and station sign-in'],
  customers:['Customers','Customer master, contacts and commercial terms'],
  sales:['Sales','Orders and commercial configuration'],
  configurators:['Configurators','Engineering Shape configurator'],
  optimization:['Optimization','Verification · batches · uncut lines'],
  shipping:['Shipping','Readiness · pickup · delivery · closeout'],
  production:['Production','Stations · work positions · operations · terminals'],
  masterdata:['Master Data','Glass catalog · supply points · hardware · database overview'],finance:['Finance','Customer receipts · deposits on account · order balances'],
  purchasing:['Purchasing','Suppliers · purchases'],
  inventory:['Inventory','Glass sheets on the rack'],
  /* Вкладка станции — «ARRIS · Glass Farm», а не «Glass Farm · Glass Farm». */
  station:[typeof stationCode==='string'&&stationCode?stationCode:'Station','Station screen']
 }[tab]||['Glass Farm','Production system'];
 document.getElementById('hdr').textContent=meta[0];
 document.title=meta[0]+' · Glass Farm';
 document.getElementById('hdrSub').textContent=meta[1];
 document.getElementById('phaseChip').innerHTML=ico('activity','icon-inline')+'Phase 1 · foundation';
 const V={dashboard:viewDashboard,reports:typeof viewReports==='function'?viewReports:null,commissions:typeof viewCommissions==='function'?viewCommissions:null,users:viewUsers,customers:viewCustomers,sales:viewSales,configurators:viewConfigurators,optimization:viewOptimization,shipping:viewShipping,production:viewProduction,masterdata:viewMasterData,finance:viewFinance,purchasing:typeof viewPurchasing==='function'?viewPurchasing:null,inventory:typeof viewInventory==='function'?viewInventory:null,station:typeof viewStation==='function'?viewStation:null}[tab];
 /* Окна модулей (window.APP_OVERLAYS) — поверх любого раздела: вопрос
    «сохранить заказ?» может прийти и из редактора формы строки. */
 const focus=renderFocusKey(),hadWindow=motionHasWindow(document.getElementById('app'));
 /* Прокрутка панели с data-keep-scroll переживает перерисовку: левая панель Shape сбрасывалась наверх при каждом действии,
    и открытую карточку приходилось искать глазами (владелец 11.12.2026). */
 const keepScroll=[...document.querySelectorAll('#app [data-keep-scroll]')].map(e=>[e.getAttribute('data-keep-scroll'),e.scrollTop]);
 document.getElementById('app').innerHTML = (V ? V() : '<div class="empty">module planned</div>')+(window.APP_OVERLAYS||[]).map(f=>f()).join('');
 keepScroll.forEach(([k,y])=>{const e=document.querySelector('#app [data-keep-scroll="'+k+'"]');if(e)e.scrollTop=y;});
 navHideRepeatedTitle(meta[0]);
 if(typeof salesListSplitNav==='function')salesListSplitNav();
 if(typeof salesListFitFirst==='function')salesListFitFirst();
 afterRender();
 renderFocusBack(focus);
 listWindowAfter();
 if(typeof salesListFit==='function')salesListFit();
 if(typeof mobileListFit==='function')mobileListFit();
 if(tab==='reports'&&typeof repSheetFit==='function')repSheetFit();
 motionAfterRender(document.getElementById('app'),hadWindow);
}
/* Курсор переживает перерисовку: поле, где он стоял (или куда только что
   кликнули), ищется в новом #app по тому же виду и порядковому номеру и
   получает фокус обратно с той же кареткой. Атрибуты действий (data-on-…,
   core/actions) в «вид» не входят: встроенные обработчики в него не входили. Не нашлось или поле было в
   окне, а окно закрылось, — фокус не трогаем. Проход 7.10.2026: после
   выбора клиента Tab из PO не попадал в дату. */
function renderFocusKey(){
 const a=document.activeElement,app=document.getElementById('app');
 if(!a||!app||!app.contains(a)||!/^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName))return null;
 const tag=a.tagName.toLowerCase(),data=[...a.attributes].map(x=>x.name).filter(n=>/^data-/.test(n)&&!/^data-(on|args|stop|self)-/.test(n)).map(n=>'['+n+']').join('');
 const css=el=>el.tagName.toLowerCase()+(el.id?'#'+CSS.escape(el.id):'')+[...el.classList].map(c=>'.'+CSS.escape(c)).join('');
 let sel=css(a)+(a.name?'[name="'+CSS.escape(a.name)+'"]':'')+data;
 /* Поле без класса и имени (Customer, PO) — по ближайшему блоку с классом. */
 if(sel===tag){const box=a.parentElement&&a.parentElement.closest('[class]');if(!box||box===app||!app.contains(box))return null;sel=css(box)+' '+tag;}
 const i=[...app.querySelectorAll(sel)].indexOf(a);if(i<0)return null;
 let start=null,end=null;try{start=a.selectionStart;end=a.selectionEnd;}catch(e){}
 return {sel,i,start,end,dialog:!!a.closest('[role="dialog"]')};
}
function renderFocusBack(k){
 if(!k)return;const app=document.getElementById('app'),el=app&&app.querySelectorAll(k.sel)[k.i];
 if(!el||el.disabled||document.activeElement===el||!!el.closest('[role="dialog"]')!==k.dialog)return;
 if(document.activeElement&&document.activeElement!==document.body&&app.contains(document.activeElement))return;
 el.focus({preventScroll:true});
 try{if(k.start!=null&&el.setSelectionRange)el.setSelectionRange(k.start,k.end);}catch(e){}
}
/* Заголовок раздела, который повторяет пункт меню («Sales» под иконкой Sales),
   не показываем. Конкретные заголовки — «Batch B-0001», «Sales Order 76002» —
   и кнопки в шапке страницы остаются. */
function navHideRepeatedTitle(section){
 const names=new Set([section].concat(NAV.map(n=>n.title||n.label),NAV.map(n=>n.label)).map(x=>String(x).trim().toLowerCase()));
 document.querySelectorAll('#app .page-head').forEach(head=>{
  const h=head.querySelector('h2');if(!h||!names.has(h.textContent.trim().toLowerCase()))return;
  head.classList.add('gf-title-repeat');
  const kids=[...head.children].filter(el=>!el.contains(h)&&!el.matches('.pill.info'));
  if(!kids.some(el=>el.textContent.trim()||el.querySelector('button,input,select')))head.classList.add('gf-head-empty');
 });
}
