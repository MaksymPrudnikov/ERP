/* =====================================================================
   views/col-widths  ·  col-widths-1.0
   Ширина и порядок колонок прямо в заголовке — один механизм для списка
   Sales и Order Lines (пункт 11 плана v1.16).
   IN : адаптер таблицы (cwRegister): ключи колонок и её настройки в браузере
   OUT: cwColgroup, cwGrip, cwTableAttrs, cwTableClass, cwFit — ширины, перенос колонок, «влезть в окно»;
        cwRecall, cwKeep — ширины, посчитанные раньше для той же таблицы
   Владелец, 30.10.2026: вид —
   вариант 1 («черта как в Excel»: тонкая черта между заголовками, при
   наведении и перетаскивании зелёная, через таблицу — линия); «чтобы колонки
   можно было ренжовать как в экселе: беру колонку за голову и переношу».
   - Граница заголовка (.cw-grip) — ширина колонки; заголовок — перенос.
   - Ширины — {ключ колонки: px} в настройках самой таблицы этого браузера
     (адаптер cwRegister): Sales и Order Lines хранят свои отдельно.
   - Пока ширин нет, таблица как раньше (авто). Первое перетаскивание
     запоминает ширины всех видимых колонок такими, как они на экране, и
     дальше таблица держит их (table-layout:fixed, <colgroup>); длинный
     текст — многоточие, полный — подсказкой при наведении.
   - Конец перетаскивания — отпускание где угодно (захват указателя);
     Escape — отмена. Ширина не трогает заказ, ввод и выделение строк.
   - Адаптер с fill (списки, владелец 2.11.2026): таблица всегда на ширинах и
     на всё окно. С 12.12.2026 остаток делит не одна колонка fill, а заголовки
     и ячейки, что режутся «…», потом текстовые колонки по долям (cwSpread).
     Ширины, которые не тянули руками, не запоминаются.
   ===================================================================== */

/* CW_MAX — защита от мусора в настройках; «резина» на широком экране бывает шире 1200 px (08.11.2026). */
const CW_MIN=40,CW_MAX=4000;
const CW_TABLES={};
/* id → {widths(), save(widths), def(key), min(key), move(from,to,after),
   lead: [px служебных колонок слева], trail: px кнопок справа, fill: ключ
   колонки, забирающей остаток; её def — наименьшая ширина} */
function cwRegister(id,adapter){CW_TABLES[id]=adapter;}
/* Ширины из настроек: ключ колонки → целые px; чужое и отрицательное — вон,
   слишком узкое и широкое — к границам. */
function cwClean(w){
 const out={};if(!w||typeof w!=='object'||Array.isArray(w))return out;
 Object.keys(w).forEach(k=>{const n=Math.round(Number(w[k]));if(/^[A-Za-z0-9_]{1,40}$/.test(k)&&Number.isFinite(n)&&n>0)out[k]=Math.min(CW_MAX,Math.max(CW_MIN,n));});
 return out;
}
function cwWidths(id){const a=CW_TABLES[id];return a?cwClean(a.widths()):{};}
function cwFixed(id){return Object.keys(cwWidths(id)).length>0;}
/* Сумма ширин: служебные колонки, колонки данных и кнопки в конце. Таблица
   не уже экрана и не уже суммы — лишнее берёт последняя колонка (кнопки),
   нехватка — прокрутка вбок, сохранённые ширины не сжимаются. */
function cwSum(a,keys,w){return a.lead.reduce((s,x)=>s+x,0)+keys.reduce((s,k)=>s+(w[k]||a.def(k)),0)+a.trail;}
function cwColgroupFor(id,keys,w){
 const a=CW_TABLES[id];if(!a||(!a.fill&&!Object.keys(w).length))return '';
 /* Типы колонок — на время отрисовки (у списка свой scope): их читает cwSpread. */
 if(a.type)a.types=Object.fromEntries(keys.map(k=>[k,a.type(k)]));
 const free=!!a.fill&&keys.includes(a.fill)&&!w[a.fill];
 return `<colgroup>${a.lead.map(x=>`<col style="width:${x}px">`).join('')}${keys.map(k=>`<col data-cw-col="${k}"${free&&k===a.fill?'':` style="width:${w[k]||a.def(k)}px"`}>`).join('')}<col${free?` style="width:${a.trail}px"`:''}></colgroup>`;
}
/* Разметка таблицы: метка, класс и ширина; без сохранённых ширин — как раньше. */
function cwTableAttrs(id,keys){
 const a=CW_TABLES[id],w=cwWidths(id);if(!a)return '';
 return ` data-cw-table="${id}"`+(a.fill||Object.keys(w).length?` style="width:max(100%,${cwSum(a,keys,w)}px)"`:'');
}
function cwTableClass(id){return CW_TABLES[id]&&(cwFixed(id)||CW_TABLES[id].fill)?' cw-fixed':'';}
function cwColgroup(id,keys){return cwColgroupFor(id,keys,cwWidths(id));}
function cwGrip(){return '<span class="cw-grip" data-cw-grip aria-hidden="true"></span>';}
/* Колонки по месту (владелец 12.12.2026, вариант Б). Таблица уже окна — лишнее
   место отдаётся по порядку: заголовку колонки, пока он режется «…»; ячейкам,
   которые режутся (до CW_GROW_MAX — длиннее остаётся «…» и подсказка); остаток —
   текстовым колонкам (text, list) по долям их ширин. Числа и даты остаются
   по своему размеру. Раньше весь остаток брала одна колонка fill: Customer
   в Optimize 654 px под имя в 150 px. Потянутые руками колонки держат свою
   ширину (правило Excel, 08.11.2026); все потянуты — место остаётся справа.
   Только адаптеры с fill (списки); тип колонки — adapter.type(k) на время
   отрисовки, без него число — колонка с классом n. */
const CW_GROW_MAX=360,CW_SHORT=125;
function cwLabelNeed(th){
 /* Сколько не хватает заголовку: текст режется «…» — ширина колонки плюс срезанное. */
 const l=th&&th.querySelector('[data-cw-label]');if(!l||l.scrollWidth<=l.clientWidth+1)return 0;
 return Math.ceil(th.getBoundingClientRect().width+l.scrollWidth-l.clientWidth)+2;
}
/* Длина содержимого ячейки по строкам текста: блок (div) на всю ширину ячейки
   не в счёт, поле ввода — до 140 px (у него ширина — сколько дадут). */
function cwTextWidth(td){
 const lines={},add=(top,w)=>{if(w>0){const k=Math.round(top);lines[k]=(lines[k]||0)+w;}},g=document.createRange(),walk=document.createTreeWalker(td,NodeFilter.SHOW_TEXT);let n;
 while((n=walk.nextNode())){if(!n.nodeValue.trim())continue;g.selectNodeContents(n);const r=g.getBoundingClientRect();add(r.top,r.width);}
 td.querySelectorAll('input:not([type=hidden]),select,svg,img').forEach(e=>{const r=e.getBoundingClientRect();add(r.top,e.matches('input,select')?Math.min(r.width,140):r.width);});
 return Object.values(lines).reduce((m,x)=>Math.max(m,x),0);
}
/* Сколько места занято в ячейке: от левого края самого левого куска (текст, поле, кнопка, значок) до правого края самого
   правого, с отступами ячейки. Поле на всю ширину занимает её целиком — такая колонка ничего не отдаёт. */
function cwUsed(td){
 const own=td.getBoundingClientRect(),cs=getComputedStyle(td);let l=Infinity,r=-Infinity;const add=b=>{if(b.width>0){l=Math.min(l,b.left);r=Math.max(r,b.right);}};
 const g=document.createRange(),walk=document.createTreeWalker(td,NodeFilter.SHOW_TEXT);let n;while((n=walk.nextNode())){if(!n.nodeValue.trim())continue;g.selectNodeContents(n);add(g.getBoundingClientRect());}
 td.querySelectorAll('*').forEach(e=>{if(e.matches('input,select,button,textarea,svg,img')||/^inline/.test(getComputedStyle(e).display))add(e.getBoundingClientRect());});
 return r<l?0:Math.ceil(Math.min(own.width,r-l)+(parseFloat(cs.paddingLeft)||0)+(parseFloat(cs.paddingRight)||0)+(parseFloat(cs.borderRightWidth)||0));
}
/* Ячейки колонки i: первые 40 строк и итог под ней — «$34,375…» в Due dates резался, хотя у Terms место было
   (аудит 22.12.2026, №39). */
function cwColCells(table,rows){
 const foot=[...(table.tFoot?table.tFoot.rows:[])].map(r=>{const at=[];let n=0;[...r.cells].forEach(td=>{if(td.colSpan===1)at[n]=td;n+=td.colSpan;});return at;});
 return i=>rows.map(r=>r.cells[i]).concat(foot.map(f=>f[i]).filter(Boolean));
}
function cwBodyRows(table,head){return [...((table.tBodies[0]||{}).rows||[])].filter(r=>r.cells.length===head.cells.length).slice(0,40);}
function cwSpread(table,a,box){
 if(!a.fill)return;
 const saved=cwWidths(table.dataset.cwTable),head=table.tHead&&table.tHead.rows[table.tHead.rows.length-1];if(!head)return;
 const rows=cwBodyRows(table,head),cells=cwColCells(table,rows);
 let fixed=a.lead.reduce((s,x)=>s+x,0)+a.trail;const cols=[];
 /* Колонка — по ключу заголовка (data-cw-key), ячейка — по месту заголовка в строке:
    у таблиц без кнопок справа последней <col> заголовка нет. */
 [...head.cells].forEach((th,i)=>{const k=th.dataset.cwKey,c=k&&table.querySelector(':scope>colgroup>col[data-cw-col="'+k+'"]');if(!c)return;
  if(saved[k]){fixed+=saved[k];return;}
  const w=parseFloat(c.style.width)||a.def(k);let cut=0;
  cells(i).forEach(td=>{if(td.scrollWidth>td.clientWidth+1)cut=Math.max(cut,td.scrollWidth+2);});
  const type=(a.types||{})[k]||(th.classList.contains('n')?'number':'text');
  /* Колонка из одних галочек (Active) не растёт: галочка в 800 px — пустота. */
  const tick=rows.length&&rows.every(r=>!!r.cells[i].querySelector('input[type=checkbox],input[type=radio]')&&!r.cells[i].textContent.trim());
  /* Длина самого текста колонки (Range не режется overflow) — доля в остатке и предел роста. */
  let text=0;cells(i).forEach(td=>{text=Math.max(text,cwTextWidth(td));});
  cols.push({c,k,w,w0:w,auto:!c.style.width,head:Math.max(0,cwLabelNeed(th)-w),cut:Math.min(cut,CW_GROW_MAX),text:Math.max(40,Math.ceil(text)+24),grow:(type==='text'||type==='list')&&!tick,i,labelW:cwUsed(th)});});
 let spare=box.clientWidth-fixed-cols.reduce((s,x)=>s+x.w,0);if(!cols.length)return;
 /* Места не хватает (окно 1280–1440): лишнее у колонок шире своего текста и заголовка отдаётся тем, что режутся, — Size в
    Shipping читался наполовину, а «1» в Lite стояла в 160 px (аудит 13.12.2026). Ширина таблицы та же. */
 /* Отдаёт колонка с пустым местом, получает та, что режется: сначала заголовки, потом — от меньшей нехватки (Size нужно
    25 px, а Makeup забрал бы всё). Сколько отдали, столько и роздано: таблица не растёт. adapter.floor — ниже не ужимать. */
 const want=x=>Math.max(0,Math.max(x.w0+x.head,Math.min(CW_GROW_MAX,Math.max(x.cut,x.text)))-x.w);
 const trade=()=>{
  const short=cols.filter(x=>want(x)>0).sort((p,q)=>want(p)-want(q));if(!short.length)return;
  const rich=cols.filter(x=>!short.includes(x)).map(x=>{let used=Math.max(x.labelW,(a.floor||{})[x.k]||0);cells(x.i).forEach(td=>{used=Math.max(used,cwUsed(td));});return {x,room:Math.max(0,Math.floor(x.w-used-4))};}).filter(x=>x.room>0);
  const have=rich.reduce((s,x)=>s+x.room,0),need=short.reduce((s,x)=>s+want(x),0);if(!have)return;
  let left=0;rich.forEach(p=>{const d=Math.floor(p.room*Math.min(1,need/have));p.x.w-=d;left+=d;});
  const give=(x,n)=>{const d=Math.min(left,Math.ceil(n));if(d>0){x.w+=d;left-=d;}};
  short.forEach(x=>give(x,x.w0+x.head-x.w));short.forEach(x=>give(x,want(x)));if(left>0)short[0].w+=left;
 };
 const apply=()=>cols.forEach(x=>{x.c.style.width=Math.round(x.w)+'px';});
 /* «Резиновой» колонке ширину не писать: она берёт остаток сама, а с шириной таблица распирала бы карточку за экран. */
 if(spare<=0){trade();cols.forEach(x=>{if(!x.auto)x.c.style.width=Math.round(x.w)+'px';});return;}
 const give=need=>{const tot=cols.reduce((s,x)=>s+need(x),0);if(tot<=0||spare<=0)return;const f=Math.min(1,spare/tot);cols.forEach(x=>{const d=Math.floor(need(x)*f);x.w+=d;spare-=d;});};
 /* Колонка «резины» (fill) мерилась широкой — у неё «режется» не видно: ей — по тексту. */
 give(x=>x.head);give(x=>Math.max(0,Math.min(CW_GROW_MAX,Math.max(x.cut,x.text))-x.w));
 if(spare<cols.length)trade();
 /* Текстовые — по долям своего текста, но не шире чем в 2,5 раза его (Part в 1046 px
    под «Spacer» — владелец 12.12.2026, №3); что осталось — всем колонкам по долям. */
 const share=(list,weight,cap)=>{let left=spare;list=list.slice();
  while(left>0&&list.length){const tot=list.reduce((s,x)=>s+weight(x),0),lim=[];let used=0;
   list.forEach(x=>{const d=Math.min(Math.floor(left*weight(x)/tot),cap?Math.max(0,cap(x)-x.w):Infinity);x.w+=d;used+=d;if(cap&&x.w>=cap(x))lim.push(x);});
   left-=used;if(!lim.length||!used){break;}list=list.filter(x=>!lim.includes(x));}
  spare=left;};
 share(cols.filter(x=>x.grow),x=>x.text,x=>Math.max(x.text*2.5,x.text+120));
 if(spare>0)share(cols,x=>x.w);
 if(spare>0&&cols.length){cols[cols.length-1].w+=spare;spare=0;}
 apply();
 const all=table.querySelectorAll(':scope>colgroup>col'),last=all[all.length-1];if(last&&!last.dataset.cwCol&&!spare)last.style.width=a.trail+'px';
 table.style.width='max(100%,'+Math.round(box.clientWidth-spare)+'px)';
}
/* Таблица шире своего окна (владелец 27.11.2026: «таблица ездит») —
   колонки, которые руками не тянули, ужимаются: первыми самые широкие
   (Email, Makeup), чтобы PO и телефон остались целы (25.12.2026), но не уже
   своего заголовка; длинный текст — многоточие. Потянутые руками держат свою
   ширину. Не влезает и так — таблица как была, с прокруткой. Все списки
   (adapter.fit), кроме Sales: у него на узком экране колонки прячутся. Своя нижняя граница колонки (adapter.floor,
   minW колонки slTable) — для ячеек, которые нельзя резать «…»: поле с
   пометкой, две строки размера станции (владелец 27.11.2026, Stations). */
function cwFit(table){
 /* Ширины уже стоят с прошлого раза (cwRecall) и место то же — мерить нечего. Место другое — с начала, от своих ширин. */
 const m=table.cwHint;table.cwHint=null;
 if(m){if(String(cwPlace(table))===m.place)return;const g=cwCols(table);m.was.forEach((w,i)=>{g[i].style.width=w;});table.style.width=m.wasWidth;}
 cwFitNow(table);
}
/* Подгонка меряет каждую ячейку первых 40 строк и раскладывает экран по нескольку раз. Она шла после каждой перерисовки:
   галочка в Sales на ПК цеха держала страницу вдвое дольше расчёта, «Last action» этого не видел (владелец 18.12.2026: «50 мс
   показывает, но как будто замораживает отклик»). Те же данные, колонки и окно — те же ширины: они помнятся по содержимому
   таблицы (cwKeyOf) и ставятся до первой раскладки экрана; место (cwPlace) сверяет cwFit. */
const CW_MEMO_MAX=40,cwMemo=new Map();
const cwCols=table=>[...table.querySelectorAll(':scope>colgroup>col')];
/* Окно списка — его обёртка: прокрутку (sl-wide) она получает только после подгонки, и до неё место не находилось —
   Shipping → Ready на 1440 не ужимался (25.12.2026). */
function cwWrap(table){const own=table.closest('.sales-table-wrap');if(own)return own;let w=table.parentElement;while(w&&w!==document.body&&!/auto|scroll|hidden/.test(getComputedStyle(w).overflowX))w=w.parentElement;return w&&w!==document.body?w:null;}
function cwPlace(table){const a=CW_TABLES[table.dataset.cwTable]||{},w=a.fit?cwWrap(table):null;return [table.parentElement?table.parentElement.clientWidth:0,w?w.clientWidth:0];}
/* Всё, от чего зависят ширины, кроме места: окно и масштаб, настройки колонок, текст и состав ячеек шапки и первых 40 строк.
   Отметка строки (галочка, подсветка) ширин не меняет и в ключ не входит. */
function cwKeyOf(table,extra){
 const id=table.dataset.cwTable,a=id&&CW_TABLES[id],head=table.tHead&&table.tHead.rows[table.tHead.rows.length-1];if(!a||!(a.fill||a.fit)||!head)return '';
 const cell=c=>{let s='\n'+c.className+'|'+c.textContent;const all=c.getElementsByTagName('*');for(let i=0;i<all.length;i++)s+='\t'+all[i].tagName+'.'+(all[i].getAttribute('class')||'')+(all[i].getAttribute('style')||'');return s;};
 let s=[id,tab,window.innerWidth,window.devicePixelRatio,table.className,table.style.width,cwCols(table).map(c=>c.style.width),JSON.stringify([a.widths(),a.types,a.lead,a.trail,a.floor,extra])].join('|');
 [...head.cells].forEach(c=>{s+=cell(c);});
 [...((table.tBodies[0]||{}).rows||[])].filter(r=>r.cells.length===head.cells.length).slice(0,40).forEach(r=>{s+='\r';[...r.cells].forEach(c=>{s+=cell(c);});});
 if(table.tFoot)[...table.tFoot.rows].forEach(r=>{s+='\r';[...r.cells].forEach(c=>{s+=cell(c);});});
 return s;
}
function cwRecall(table,extra){
 const key=cwKeyOf(table,extra),m=cwMemo.get(key);table.cwKey=key;if(!m)return null;
 const g=cwCols(table);table.cwHint={place:m.place,was:g.map(c=>c.style.width),wasWidth:table.style.width};
 m.cols.forEach((w,i)=>{g[i].style.width=w;});table.style.width=m.width;return m;
}
/* Запомнить — когда таблица готова: место меряется вместе с раскладкой, которая всё равно нужна кадру. */
function cwKeep(table,more){
 const key=table.cwKey;table.cwKey='';if(!key)return;
 cwMemo.delete(key);cwMemo.set(key,Object.assign({cols:cwCols(table).map(c=>c.style.width),width:table.style.width,place:String(cwPlace(table))},more));
 if(cwMemo.size>CW_MEMO_MAX)cwMemo.delete(cwMemo.keys().next().value);
}
/* Догрузился шрифт — текст другой ширины. */
if(document.fonts&&document.fonts.addEventListener)document.fonts.addEventListener('loadingdone',()=>cwMemo.clear());
function cwFitNow(table){
 const id=table.dataset.cwTable,a=id&&CW_TABLES[id];if(!a)return;
 /* Место — ширина того, в чём таблица стоит (у очередей Optimization обёртка не
    прокручивается: окно прокрутки — вся страница). */
 if(table.parentElement)cwSpread(table,a,table.parentElement);if(!a.fit)return;
 const wrap=cwWrap(table);if(!wrap)return;
 const over=table.offsetWidth-wrap.clientWidth;if(over<=1)return;
 const saved=cwWidths(id),cols=[...table.querySelectorAll('colgroup>col[data-cw-col]')].filter(c=>!saved[c.dataset.cwCol]);
 const head=c=>table.querySelector('thead th[data-cw-key="'+c.dataset.cwCol+'"]');
 /* Ширина текста заголовка — по самому тексту (Range), а не по ячейке. */
 const min=c=>{const th=head(c),l=th&&th.querySelector('[data-cw-label]');let t=0;if(l){const r=document.createRange();r.selectNodeContents(l);t=r.getBoundingClientRect().width;}return Math.max(CW_MIN+20,Math.ceil(t)+44);};
 /* Сначала целы и короткие ячейки (номер стекла, код — до CW_SHORT px), режется только длинный текст; не хватило — и
    они до заголовка, кроме чисел, денег и дат. Влезает только целиком — иначе как было, с прокруткой (каталог стекла: 12 колонок, владелец 27.11.2026:
    «оставить прокрутку»). */
 const floor=a.floor||{},top=table.tHead.rows[table.tHead.rows.length-1],cells=cwColCells(table,cwBodyRows(table,top));
 const room=cols.map(c=>{const h=head(c),w=parseFloat(c.style.width)||(h?h.getBoundingClientRect().width:0),low=Math.max(min(c),floor[c.dataset.cwCol]||0);
  const text=h?cells(h.cellIndex).reduce((m,td)=>Math.max(m,cwUsed(td)),0)+4:0,whole=['number','date'].includes((a.types||{})[c.dataset.cwCol]);
  return {c,w,m:Math.min(w,Math.max(low,Math.min(text,CW_SHORT))),low:Math.min(w,whole?Math.max(low,text):low)};});
 const spare=()=>room.reduce((s,r)=>s+r.w-r.m,0);
 if(spare()<over)room.forEach(r=>{r.m=r.low;});
 if(spare()<over)return;
 /* cap — до какой ширины режутся широкие; «резине» (без своей ширины) её не пишем: таблица уже — уже и она. */
 const w=(r,cap)=>Math.floor(Math.max(r.m,Math.min(r.w,cap)));
 let lo=0,hi=Math.max(...room.map(r=>r.w)),cut=0;for(let i=0;i<16;i++){const cap=(lo+hi)/2;if(room.reduce((s,r)=>s+r.w-w(r,cap),0)>=over)lo=cap;else hi=cap;}
 room.forEach(r=>{const n=w(r,lo);if(n<r.w){cut+=r.w-n;if(r.c.style.width)r.c.style.width=n+'px';}});
 if(cut)table.style.width='max(100%,'+(table.offsetWidth-cut)+'px)';
}

/* ------------------------------ Жесты ---------------------------------- */
let cwDrag=null;
function cwKeys(table){return [...table.querySelectorAll('thead th[data-cw-key]')];}
/* Ширины видимых колонок такими, как они на экране, — в начале каждого жеста, чтобы
   ничего не прыгнуло. Правило одно для всех таблиц, как в Excel (владелец 08.11.2026:
   «то, как двигает колонки Excel, — этого хватает, он логичный»): тянешь край — меняется
   только эта колонка, левее ничего не двигается, правее всё сдвигается целиком; ни одна
   колонка сама не сужается. Таблица шире экрана — прокрутка вбок, уже — пустое место в
   конце (пустая колонка без ширины). Колонка fill занимает остаток только до первого
   жеста; с ним её ширина, как у всех, — какая на экране. */
function cwSnapshot(table){
 const w={};
 cwKeys(table).forEach(th=>{w[th.dataset.cwKey]=Math.max(CW_MIN,Math.round(th.getBoundingClientRect().width));});
 return w;
}
/* Таблица на экране — в режим ширин без перерисовки (ввод и фокус на месте). */
function cwApply(table,id,w){
 const a=CW_TABLES[id],keys=cwKeys(table).map(th=>th.dataset.cwKey),tmp=document.createElement('table');
 tmp.innerHTML=cwColgroupFor(id,keys,w);const g=tmp.querySelector('colgroup'),old=table.querySelector(':scope>colgroup');
 if(old)old.replaceWith(g);else table.insertBefore(g,table.firstChild);
 table.classList.add('cw-fixed');table.style.width=`max(100%,${cwSum(a,keys,w)}px)`;
}
function cwGuide(x,table){
 let g=document.querySelector('.cw-guide');if(!g){g=document.createElement('div');g.className='cw-guide';document.body.appendChild(g);}
 const r=table.getBoundingClientRect(),wrap=table.parentElement.getBoundingClientRect(),top=Math.max(r.top,wrap.top,0),bottom=Math.min(r.bottom,wrap.bottom,innerHeight);
 g.style.left=Math.round(x-1)+'px';g.style.top=top+'px';g.style.height=Math.max(0,bottom-top)+'px';return g;
}
function cwClear(){document.querySelectorAll('.cw-guide,.cw-ghost,.cw-drop').forEach(e=>e.remove());document.body.classList.remove('cw-resizing','cw-moving');document.querySelectorAll('th.cw-active,th.cw-src').forEach(th=>th.classList.remove('cw-active','cw-src'));}
/* Клик после жеста не должен открыть фильтр, сортировку или заказ. Гасится ровно
   один настоящий клик мыши — тот, что браузер рождает отпусканием; не родился —
   перехват снимает следующий такт. Программный клик (кнопка, вызванная кодом) жестом
   не бывает и проходит. Раньше перехват держался весь такт и глотал любой клик за ним:
   проверка ширин Order Lines (Reset widths сразу после переноса колонки) падала
   и на main, в зависимости от нагрузки машины (05.11.2026). */
function cwSwallowClick(){
 const off=()=>document.removeEventListener('click',f,true),f=e=>{if(!e.isTrusted)return;off();e.stopPropagation();e.preventDefault();};
 document.addEventListener('click',f,true);setTimeout(off,0);
}

function cwDown(e){
 if(e.button!==0||cwDrag)return;
 const th=e.target.closest&&e.target.closest('th[data-cw-key]'),table=th&&th.closest('table[data-cw-table]');
 if(!table||!CW_TABLES[table.dataset.cwTable])return;
 const id=table.dataset.cwTable,key=th.dataset.cwKey;
 if(e.target.closest('[data-cw-grip]')){
  e.preventDefault();e.stopPropagation();
  const w=Object.assign(cwWidths(id),cwSnapshot(table));cwApply(table,id,w);
  cwDrag={kind:'resize',id,key,table,th,w,start:w[key]||th.getBoundingClientRect().width,x:e.clientX,pointer:e.pointerId};
  try{e.target.setPointerCapture(e.pointerId);}catch(x){}
  document.body.classList.add('cw-resizing');th.classList.add('cw-active');cwGuide(th.getBoundingClientRect().right,table);
  return;
 }
 if(e.target.closest('button,input,select,textarea,a,label'))return;
 e.preventDefault();
 cwDrag={kind:'move',id,key,table,th,x:e.clientX,y:e.clientY,pointer:e.pointerId,on:false};
 try{th.setPointerCapture(e.pointerId);}catch(x){}
}
function cwMoveTarget(d,x){
 const ths=cwKeys(d.table);let best=null;
 ths.forEach(th=>{const r=th.getBoundingClientRect();[[r.left,false],[r.right,true]].forEach(([edge,after])=>{const dist=Math.abs(x-edge);if(!best||dist<best.dist)best={th,after,edge,dist};});});
 return best;
}
function cwMove(e){
 const d=cwDrag;if(!d||e.pointerId!==d.pointer)return;
 if(d.kind==='resize'){
  const min=CW_TABLES[d.id].min(d.key),px=Math.min(CW_MAX,Math.max(min,Math.round(d.start+e.clientX-d.x)));d.w[d.key]=px;
  const col=d.table.querySelector(`col[data-cw-col="${d.key}"]`);if(col)col.style.width=px+'px';
  d.table.style.width=`max(100%,${cwSum(CW_TABLES[d.id],cwKeys(d.table).map(th=>th.dataset.cwKey),d.w)}px)`;cwGuide(d.th.getBoundingClientRect().right,d.table);
  return;
 }
 if(!d.on){if(Math.abs(e.clientX-d.x)<6)return;d.on=true;document.body.classList.add('cw-moving');d.th.classList.add('cw-src');
  const g=document.createElement('div');g.className='cw-ghost';g.textContent=(d.th.querySelector('[data-cw-label]')||d.th).textContent.trim();document.body.appendChild(g);}
 const g=document.querySelector('.cw-ghost');if(g){g.style.left=(e.clientX+12)+'px';g.style.top=(e.clientY+10)+'px';}
 const t=cwMoveTarget(d,e.clientX);d.target=t;
 let line=document.querySelector('.cw-drop');if(!line){line=document.createElement('div');line.className='cw-drop';document.body.appendChild(line);}
 const r=d.table.getBoundingClientRect(),wrap=d.table.parentElement.getBoundingClientRect(),top=Math.max(r.top,wrap.top,0),bottom=Math.min(r.bottom,wrap.bottom,innerHeight);
 line.style.left=Math.round(t.edge-1.5)+'px';line.style.top=top+'px';line.style.height=Math.max(0,bottom-top)+'px';
}
function cwUp(e){
 const d=cwDrag;if(!d||(e&&e.pointerId!==d.pointer))return;cwDrag=null;cwClear();
 if(d.kind==='resize'){const w=cwClean(d.w);CW_TABLES[d.id].save(w);cwApply(d.table,d.id,w);cwSwallowClick();if(typeof salesListFit==='function')salesListFit();return;}
 if(!d.on)return;cwSwallowClick();
 const t=d.target;if(!t||t.th===d.th)return;
 CW_TABLES[d.id].move(d.key,t.th.dataset.cwKey,t.after);
}
function cwCancel(){
 const d=cwDrag;if(!d)return;cwDrag=null;cwClear();
 /* Отмена: настройки не менялись — перерисовка вернёт прежние ширины. */
 if(d.kind==='resize')render();
}
document.addEventListener('pointerdown',cwDown,true);
document.addEventListener('pointermove',cwMove,true);
document.addEventListener('pointerup',cwUp,true);
document.addEventListener('pointercancel',e=>{if(cwDrag&&e.pointerId===cwDrag.pointer)cwUp(e);},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&cwDrag){e.stopPropagation();cwCancel();}},true);

/* Полный текст обрезанной ячейки — подсказкой при наведении (вариант 1:
   обычная подсказка браузера). Несколько признаков (Batched, On Hold) — через «·». */
function cwCellText(td){
 const out=[],walk=document.createTreeWalker(td,NodeFilter.SHOW_TEXT);let n;
 while((n=walk.nextNode())){const t=n.nodeValue.replace(/\s+/g,' ').trim();if(t)out.push(t);}
 return out.join(' · ');
}
document.addEventListener('mouseover',e=>{
 const td=e.target.closest&&e.target.closest('table.cw-fixed>tbody>tr>td');if(!td||td.hasAttribute('title'))return;
 const cut=[td,...td.querySelectorAll('*')].some(x=>x.clientWidth>0&&x.scrollWidth>x.clientWidth+1);
 if(cut){const t=cwCellText(td);if(t)td.title=t;}
},true);
