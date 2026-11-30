/* Таблицы на телефоне — строками, как в почте: кружок с инициалами, имя и сумма,
   под ними статус и срок, номер справа. Тап раскрывает строку: остальные колонки
   парами «название — значение» и кнопки Open и ⋯. Владелец 30.11.2026, вариант A
   («Hidden isn't deleted»): спрятанное на телефоне не пропадает, а открывается тапом.
   Разметку таблиц не трогает: после отрисовки размечает ячейки ролью (data-m) и
   названием колонки (data-label) по заголовку th[data-col]; вид строки — в
   styles/mobile.css. Кружок — та же ячейка с галочкой: тап по нему отмечает строку.
   Пустой срок не показывается; строка без названия берёт его из первой заполненной
   колонки; нет статуса и срока (Shipping → Ready) — под именем линия, размер, готово.
   Строки заказа (владелец 30.11.2026: «максимально проще»): № · MU · Qty · Width ·
   Height · Shape, нажатие на № раскрывает строку целиком (mobileLineToggle).
   На ПК (шире 600 px) ничего не делает.
   IN : таблицы .sl-table и .sales-lines-table после render и дорисовки (list-window)
   OUT: mobilePhone(), mobileListFit(root), mobileFindHTML() — поиск и сортировка
        над таблицей на телефоне */

/* Телефон — узкий экран или телефон боком (низкий и не шире 1000); тот же запрос — в styles/mobile.css. */
const MOBILE_QUERY='(max-width:600px),(max-height:500px) and (max-width:1000px)';
function mobilePhone(){return !!(typeof window!=='undefined'&&window.matchMedia&&window.matchMedia(MOBILE_QUERY).matches);}
/* Повернули телефон (или сузили окно) через 600 px — экран рисуется заново: строки
   или таблица, поиск телефона — по новой ширине. */
if(typeof window!=='undefined'&&window.matchMedia){const mq=window.matchMedia(MOBILE_QUERY);const re=()=>{if(typeof render==='function')render();};if(mq.addEventListener)mq.addEventListener('change',re);else if(mq.addListener)mq.addListener(re);}

/* Какая колонка чем стоит в строке. Первое совпадение по порядку. */
const MOBILE_ROLES=[
 ['title',['customer','name','supplierName','supplier','product','item','glass','station','who','account']],
 ['amount',['total','amount','balance','toPay','value','paid']],
 ['status',['status','state']],
 ['date',['due','date','payDue','when','built','created','since','day']],
 ['id',['number','order','ps','batch','code','po','sheet']]
];
/* Вторая строчка, когда у таблицы нет ни статуса, ни даты (Shipping → Ready: строки
   одного заказа различались только скрытым) — линия, размер, сколько готово
   (владелец 30.11.2026). Пустые части пропускаются. */
const MOBILE_SUB=[['line','Line ',''],['size','',''],['ready','',' ready']];

/* Раскрытая строка переживает перерисовку: ключ — её data-…-row, иначе текст её
   ячеек: номер строки после сортировки указывал бы на чужую (аудит Qwen 30.11.2026). */
let mobileOpen=null;
function mobileRowKey(tr){
 for(const a of tr.attributes)if(/^data-[a-z-]+-row$/.test(a.name)&&a.value)return a.name+'='+a.value;
 return 't='+[...tr.cells].filter(td=>!td.classList.contains('m-acts')).map(td=>td.textContent.trim()).join('|');
}
function mobileInitials(text){
 const s=String(text||'').trim();if(!s||s==='—')return '';
 const w=s.split(/[\s·,/&-]+/).filter(x=>/[A-Za-z0-9]/.test(x));
 return (w.length>1?w[0][0]+w[1][0]:s.replace(/[^A-Za-z0-9]/g,'').slice(0,2)).toUpperCase();
}
function mobileLabel(th){const l=th.querySelector('[data-cw-label]');return (l?l.textContent:th.textContent).trim();}

/* Разметка одной таблицы: роль и название у каждой ячейки, инициалы у строки. */
function mobileListTable(table){
 const head=table.tHead&&table.tHead.rows[0];if(!head||!table.tBodies[0])return;
 /* Ключ колонки — data-col; у таблиц без него (батчи) — её название. */
 const ths=[...head.cells],keys=ths.map(th=>th.dataset.col||th.dataset.cwKey||(th.classList.contains('sl-check')?'':mobileLabel(th).toLowerCase())),cols=keys.filter(Boolean);
 const roles={},used=new Set();
 MOBILE_ROLES.forEach(([role,list])=>{const k=list.find(x=>cols.includes(x)&&!used.has(x));if(k){roles[k]=role;used.add(k);}});
 if(!Object.values(roles).includes('title')){const k=cols.find(x=>!used.has(x)&&roles[x]!=='id')||cols.find(x=>roles[x]==='id');if(k)roles[k]='title';}
 table.classList.add('m-table');
 const hasSub={date:Object.values(roles).includes('date'),status:Object.values(roles).includes('status')};
 [...table.tBodies[0].rows].forEach(tr=>{
  if(tr.dataset.m)return;tr.dataset.m='1';
  if(tr.cells.length!==ths.length||tr.hasAttribute('data-list-rest')){tr.classList.add('m-wide');return;}
  tr.classList.add('m-row');
  let title='';const byKey={};
  [...tr.cells].forEach((td,i)=>{
   const k=keys[i];if(!k)return;
   td.dataset.label=mobileLabel(ths[i]);byKey[k]=td;
   if(roles[k]){td.dataset.m=roles[k];if(roles[k]==='title')title=td.textContent;}
   /* Пустая дата — без подписи «Due» и без пустой строчки (Production, строки линий). */
   if(roles[k]==='date'&&!td.textContent.trim())td.classList.add('m-empty');
  });
  /* Строка без своего названия (второе стекло линии в Production) — название по
     первой непустой колонке: его стекло, а не пустое место. */
  const t=tr.querySelector('td[data-m="title"]');
  if(t&&!t.textContent.trim()){const f=[...tr.cells].find(td=>!td.dataset.m&&td.dataset.label&&td.textContent.trim());if(f)t.dataset.fill=f.textContent.trim();}
  if(t&&!hasSub.date&&!hasSub.status){const sub=MOBILE_SUB.map(([k,a,b])=>{const v=byKey[k]&&byKey[k].textContent.trim();return v&&v!=='–'&&v!=='—'?a+v+b:'';}).filter(Boolean);
   if(sub.length>1){const s=document.createElement('span');s.className='m-sub';s.textContent=sub.join(' · ');t.appendChild(s);}}
  const check=tr.cells[0];if(check&&check.classList.contains('sl-check'))check.dataset.ini=mobileInitials(title)||'•';else tr.classList.add('m-noav');
  if(mobileOpen&&mobileOpen===tab+'|'+mobileRowKey(tr))mobileRowOpen(tr);
 });
}
function mobileListFit(root){
 if(!mobilePhone())return;
 if(!root)mobileBackArm();
 const box=root||document.getElementById('app');if(!box)return;
 (box.matches&&box.matches('table.sl-table')?[box]:[...box.querySelectorAll('table.sl-table')]).forEach(mobileListTable);
 if(mobileLineOpen){const tr=box.querySelector&&box.querySelector(`.sales-lines-table tr[data-metrics-line-id="${CSS.escape(mobileLineOpen)}"]`);if(tr)mobileLineShow(tr);}
}

/* Строка заказа на телефоне — № · MU · Qty · Width · Height · Shape (владелец 30.11.2026:
   «максимально проще»). Нажатие на № раскрывает строку целиком: Mark, услуги,
   цены, Notes, удалить — с подписями колонок; ещё нажатие сворачивает. */
let mobileLineOpen=null;
function mobileLineShow(tr){
 const head=tr.closest('table').tHead;if(!head)return;
 const ths=[...head.rows[0].cells];
 [...tr.cells].forEach((td,i)=>{if(ths[i]&&!td.dataset.label)td.dataset.label=mobileLabel(ths[i]);});
 tr.classList.add('m-line-open');
}
function mobileLineToggle(tr){
 const id=tr.dataset.metricsLineId,was=tr.classList.contains('m-line-open');
 tr.closest('tbody').querySelectorAll('tr.m-line-open').forEach(x=>x.classList.remove('m-line-open'));
 mobileLineOpen=was?null:id;if(!was)mobileLineShow(tr);
}

/* Раскрыть: кнопки Open (то же, что двойной клик на ПК) и ⋯ (правое меню). */
function mobileRowOpen(tr){
 tr.classList.add('m-open');
 if(tr.querySelector('.m-acts'))return;
 const canOpen=tr.hasAttribute('data-on-dblclick')||(tr.dataset.orderRow&&typeof salesOrderEdit==='function'),canMore=tr.hasAttribute('data-on-contextmenu');
 if(!canOpen&&!canMore)return;
 const td=document.createElement('td');td.className='m-acts';
 td.innerHTML=(canOpen?'<button type="button" class="pri" data-m-open>Open</button>':'')+(canMore?'<button type="button" data-m-more aria-label="More actions">⋯</button>':'');
 tr.appendChild(td);
}
function mobileRowToggle(tr){
 const was=tr.classList.contains('m-open');
 tr.closest('tbody').querySelectorAll('tr.m-open').forEach(x=>x.classList.remove('m-open'));
 if(was){mobileOpen=null;return;}
 mobileOpen=tab+'|'+mobileRowKey(tr);mobileRowOpen(tr);
}
document.addEventListener('click',e=>{
 if(!mobilePhone())return;
 const t=e.target&&e.target.closest?e.target:null;if(!t)return;
 /* № строки заказа — по месту нажатия: у строки в батче и у заказа только для
    просмотра ячейки inert, и нажатие приходит не им, а тому, что вокруг. */
 if(t.closest('#app .sales-order-editor')){
  const num=[...document.querySelectorAll('#app .sales-lines-table td[data-line-col="num"]')].find(c=>{const r=c.getBoundingClientRect();return r.width&&e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;});
  if(num){mobileLineToggle(num.closest('tr'));return;}
  if(t.closest('.sales-lines-table'))return;
 }
 const tr=t.closest('#app tr.m-row');if(!tr)return;
 if(t.closest('[data-m-open]')){
  e.stopPropagation();
  if(tr.hasAttribute('data-on-dblclick'))tr.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
  else if(tr.dataset.orderRow)salesOrderEdit(tr.dataset.orderRow);
  return;
 }
 if(t.closest('[data-m-more]')){
  e.stopPropagation();const r=t.getBoundingClientRect();
  tr.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left,clientY:r.bottom}));
  return;
 }
 /* Поле, кнопка, ссылка или ячейка со своим действием (Notes) — их нажатие, не раскрытие. */
 if(t.closest('input,button,a,select,textarea,label,[data-on-click]'))return;
 mobileRowToggle(tr);
});

/* Поиск, сортировка и фильтр над таблицей: заголовков колонок на телефоне нет.
   Поиск — по всем видимым колонкам, только на этом телефоне и до перезагрузки
   (salesListFind в views/sales-list-ui): на ПК таблица его не видит. */
/* Ищет по кнопке Search клавиатуры или уходу из поля (change), очистка — сразу:
   перерисовка на каждой букве заменяла поле, и Safari на iPhone прятал клавиатуру. */
function mobileFindSet(el){salesListFind[salesListScope()]=el.value;render();}
function mobileFindInput(el){if(!el.value&&salesListFind[salesListScope()])mobileFindSet(el);}
/* Новая колонка: текст — от А, числа и даты — от больших и поздних; ↑↓ — обратный порядок. */
function mobileSortPick(k){if(k)salesListSort(k,(salesListColumn(k)||{}).type==='text'?'asc':'desc');}
function mobileSortFlip(){const p=salesListLoadPrefs(),s=p.sort||salesListDefaultSort();if(s.k)salesListSort(s.k,s.dir==='asc'?'desc':'asc');}
function mobileFilterPick(ev,k){if(k)salesListOpenFilter(ev,k);}
function mobileFindHTML(){
 if(!mobilePhone())return '';
 const cols=salesListColumns(),p=salesListLoadPrefs(),s=p.sort||salesListDefaultSort();
 const opt=(k,l,on)=>`<option value="${esc(k)}"${on?' selected':''}>${esc(l)}</option>`;
 return `<div class="m-find"><input type="search" class="m-find-input" placeholder="Search" enterkeyhint="search" autocomplete="off" value="${esc(salesListFind[salesListScope()]||'')}" ${onAct('input',mobileFindInput,EL)} ${onAct('change',mobileFindSet,EL)}>`+
  `<span class="m-find-row"><select class="m-find-sort" aria-label="Sort by" ${onAct('change',mobileSortPick,EL_VALUE)}>${cols.some(c=>c.k===s.k)?'':opt('','Sort','')}${cols.map(c=>opt(c.k,'⇅ '+c.label,c.k===s.k)).join('')}</select>`+
  `<button type="button" class="m-find-dir" aria-label="Reverse order" ${onAct('click',mobileSortFlip)}>${s.dir==='asc'?'↑':'↓'}</button>`+
  `<select class="m-find-filter" aria-label="Filter by" ${onAct('change',mobileFilterPick,EVENT,EL_VALUE)}>${opt('','Filter','')}${cols.map(c=>opt(c.k,c.label,false)).join('')}</select>`+
  `<button type="button" class="m-find-cols" aria-label="Columns" ${onAct('click',salesListOpenColumns,EVENT)}>${ico('settings')}</button></span></div>`;
}

/* Системный «назад» (жест iPhone) в открытом заказе — как кнопка Close: спросит
   «сохранить?», а не уйдёт со страницы (аудит Codex 30.11.2026). Открытый заказ
   кладёт в историю свою запись; «назад» снимает её и закрывает заказ. Отменили
   выход — запись ставится снова. Заказ закрыт (Close, Save, Don't save) — его запись
   снимается: иначе следующий «назад» в списке ничего не делал (аудит Qwen 30.11.2026).
   Шаг назад — только по записи, поставленной этой загрузкой страницы: запись,
   оставшаяся с прошлой загрузки (F5), уводила бы со страницы — её лишь гасим. */
let mobileBackOwn=false;
function mobileBackArm(){
 const open=typeof soEdit!=='undefined'&&!!soEdit&&tab==='sales',mine=!!(history.state&&history.state.gfOrder);
 try{
  if(open&&!mine){history.pushState({gfOrder:1},'');mobileBackOwn=true;}
  else if(!open&&mine){if(mobileBackOwn)history.back();else history.replaceState(null,'');mobileBackOwn=false;}
 }catch(e){}
}
window.addEventListener('popstate',()=>{
 if(!(history.state&&history.state.gfOrder))mobileBackOwn=false;
 if(!mobilePhone()||typeof soEdit==='undefined'||!soEdit||tab!=='sales')return;
 if(typeof salesCloseClick==='function')salesCloseClick();
 setTimeout(mobileBackArm,0);
});
