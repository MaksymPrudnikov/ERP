/* =====================================================================
   views/sl-generic  ·  любая таблица — вид Sales
   Владелец 07.11.2026: «все таблицы должны быть одинакового формата, все до
   одной» — фильтр, сортировка, ширина, перетаскивание столбцов, ⚙ Columns.
   Таблица экрана подключается к движку Sales (sales-list-ui) своим scope:
   колонки — {k, label, type, v(x), cell(x,v)?, def?}, значения — из v(x),
   строку рисует cell или вид по типу. Две таблицы на одном экране не мешают:
   scope — на время отрисовки (slScopeNow) и по нажатию внутри обёртки
   [data-sl-scope] (slScopePin) — фильтр, ширина, Columns попадают в свою.
   IN : строки экрана, колонки
   OUT: HTML таблицы с шапкой движка Sales
   ===================================================================== */

const SL_GENERIC={};
let slScopeNow='',slScopePin='',slScopePinTab='';
/* Закреплённая таблица — только в том разделе, где её закрепили: переход
   ссылкой или кодом (tab=…) мимо меню оставлял чужие колонки (F04). */
function slGenericScope(){return slScopeNow||(slScopePinTab===tab?slScopePin:'')||'';}
/* Клавиатура — как мышь: Enter в меню слева после клика в таблице станций
   оставлял Sales с колонками станций (аудит Codex 09.11.2026, F04). */
function slScopePinAt(e){const w=e.target&&e.target.closest?e.target.closest('[data-sl-scope]'):null;slScopePin=w?w.dataset.slScope:'';slScopePinTab=tab;}
document.addEventListener('pointerdown',slScopePinAt,true);
document.addEventListener('keydown',slScopePinAt,true);

/* Строки: memo — значения всех колонок (фильтр и сортировка читают их). */
function slInfos(list,id,cols){
 /* tokens — колонка со списком через « · »: фильтр по каждому значению отдельно. */
 return (list||[]).map((x,i)=>{const memo={},tokens={};cols.forEach(c=>{let v;try{v=c.v(x,i);}catch(e){v='';}memo[c.k]=v==null?'':v;if(c.tokens)tokens[c.k]=String(memo[c.k]).split(' · ').filter(Boolean);});return {o:{id:String(id(x,i)),createdAt:''},x,i,memo,tokens};});
}
/* Готовая строка экрана (rowHTML) → её <tr> и ячейки: колонка с td:N берёт N-ю
   ячейку как есть — вид строки не меняется, движок только ставит порядок колонок. */
function slParseRow(html){
 const t=document.createElement('template');t.innerHTML='<table><tbody>'+html+'</tbody></table>';
 const tr=t.content.querySelector('tr'),at=el=>[...el.attributes].map(a=>` ${a.name}="${esc(a.value)}"`).join('');
 return tr?{attrs:at(tr),tds:[...tr.children].map(td=>({attrs:at(td),html:td.innerHTML})),after:[...t.content.querySelectorAll('tbody > tr')].slice(1).map(x=>x.outerHTML).join('')}:{attrs:'',tds:[],after:''};
}
/* Ячейка по типу колонки, если у колонки нет своей. */
function slCell(info,c){
 const v=info.memo[c.k];
 if(c.td!=null&&info.row){const d=info.row.tds[c.td];return d?`<td${d.attrs}>${d.html}</td>`:'<td></td>';}
 if(c.cell)return `<td${c.type==='number'?' class="n"':''}>${c.cell(info.x,v,info)}</td>`;
 if(v===''||v==null)return `<td${c.type==='number'?' class="n"':''}><span class="mut">—</span></td>`;
 if(c.type==='date')return `<td>${esc(salesListShortDay(v))}</td>`;
 if(c.type==='number')return `<td class="n">${c.money?esc(finFmt(v)):esc(typeof v==='number'?v.toLocaleString('en-US',{maximumFractionDigits:c.digits==null?2:c.digits}):String(v))}</td>`;
 return `<td>${esc(String(v))}</td>`;
}
/* o: {columns:()=>[...], list, id(x), sort:{k,dir}, fill — колонка во всю ширину, acts — ширина колонки кнопок справа (px), lead — ширина первой (галочка), c.w — ширина колонки, row(info)→{attrs, first, last, after(colspan) — строка под строкой},
   rowHTML(x) — готовая строка экрана: колонки берут её ячейки (td:N), firstTd/lastTd — галочка и кнопки,
   tail(cols) — строки после списка (итог «All»), их фильтр не трогает, noun(rows), empty, widths, cls,
   limit — сколько строк рисовать, pin — id строки, видной и за limit, found(rows) — все строки после фильтра}.
   Колонки без def видны сразу; def:false — только в ⚙ Columns. Ключ 'type' не брать: в движке он
   прячется, когда в Sales один вид (заказы без квот). */
function slTable(scope,o){
 const cols0=o.columns().map(c=>Object.assign({def:true},c));
 SL_GENERIC[scope]={columns:()=>cols0,sort:o.sort||null};
 const was=slScopeNow;slScopeNow=scope;let html='';
 try{
  /* Колонка появилась или пропала (Server — пока подключён сервер): настройки
     перечитываются и чистятся с новым набором колонок. */
  const p=salesListLoadPrefs(),keys=new Set(cols0.map(c=>c.k));
  if(cols0.some(c=>!p.cols.some(x=>x.k===c.k))||p.cols.some(x=>!keys.has(x.k)))delete salesQueuePrefs[scope];
  const cols=salesListColumns(),infos=slInfos(o.list,o.id||((x,i)=>i),cols0);
  const defs=Object.assign({},...cols0.filter(c=>c.w).map(c=>({[c.k]:c.w})),o.widths||{});
  salesListCwTable(cols.map(c=>c.k),[o.lead||44],o.acts||20,defs);
  /* Колонка, что забирает остаток ширины (как Customer в Sales): своя или первая текстовая. */
  const reg=CW_TABLES[scope];if(reg){reg.fill=o.fill||(cols0.find(c=>c.type==='text')||cols0[0]||{}).k||'';reg.trail=o.acts||20;reg.lead=[o.lead||44];reg.floor=Object.assign({},...cols0.filter(c=>c.minW).map(c=>({[c.k]:c.minW})));}
  /* limit — сколько строк рисовать (длинный список стёкол раскроя рисуется
     частями); found(rows) — все строки после фильтра и сортировки. */
  const all=salesListRows(infos),rows=o.limit!=null?all.slice(0,o.limit):all;if(o.found)o.found(all);
  /* pin — отмеченная строка видна, даже если она за пределом limit. */
  if(o.pin&&o.limit!=null&&!rows.some(i=>i.o.id===o.pin)){const p=all.find(i=>i.o.id===String(o.pin));if(p){if(rows.length>=o.limit)rows.pop();rows.unshift(p);}}
  if(o.rowHTML)rows.forEach(i=>{i.row=slParseRow(o.rowHTML(i.x,i.i));});
  html=salesListTableHTML({infos,rows,cls:o.cls,tail:o.tail,firstTh:o.firstTh,
   cell:(i,c)=>slCell(i,c),
   row:info=>{const r=o.row?o.row(info)||{}:{},R=info.row;
    if(R){/* rowHTML: атрибуты строки, первая (галочка) и последняя (кнопки) ячейки — из неё. */
     const cell=n=>n==null?undefined:R.tds[n<0?R.tds.length+n:n];
     const f=cell(o.firstTd),l=cell(o.lastTd);
     /* Галочка — ячейка sl-check: стоит под ⚙, как во всех таблицах. */
     const fa=f?(/ class="/.test(f.attrs)?f.attrs.replace(/ class="/,' class="sl-check '):f.attrs+' class="sl-check"'):'';
     return {attrs:R.attrs+(r.attrs||'')+` data-sl-row="${esc(info.o.id)}"`,first:f?`<td${fa}>${f.html}</td>`:r.first,last:l?l.html:r.last,after:R.after?()=>R.after:r.after};}
    return {attrs:(r.attrs||'')+` data-sl-row="${esc(info.o.id)}"`,first:r.first,last:r.last,after:r.after};},
   noun:rows=>o.noun?o.noun(rows):rows.length+' row'+(rows.length===1?'':'s'),empty:infos.length?'Nothing matches the filters.':(o.empty||'Nothing here yet.')});
 }finally{slScopeNow=was;}
 return `<div class="sl-generic" data-sl-scope="${esc(scope)}">${html}</div>`;
}
/* Число ячейки для фильтра, сортировки и Excel. Дюймовая дробь — дробью: «1/2″» было 12, «5/8″» — 58 (аудит 28.12.2026, №16). */
function slCellNum(s){
 const t=String(s),minus=/^\s*[−-]/.test(t),f=/(?:(\d+)[ \u00a0-])?(\d+)\/(\d+)/.exec(t);
 const n=f&&+f[3]?(+f[1]||0)+f[2]/f[3]:parseFloat(t.replace(/[^\d.\-]/g,''));return Number.isFinite(n)?(minus?-Math.abs(n):n):'';
}
/* Готовая таблица экрана — заголовки [[ключ, подпись, класс]] и строки HTML —
   на движок Sales без переписывания строк: значения для фильтра и сортировки —
   текст ячеек (у колонок с классом n — число). Колонка без подписи в конце —
   кнопки строки. Строка с одной ячейкой на всю ширину — надпись «пусто». */
function slHtmlTable(scope,head,body,o){
 o=o||{};
 const t=document.createElement('template');t.innerHTML='<table><tbody>'+(body||'')+'</tbody></table>';
 const trs=[...t.content.querySelectorAll('tbody > tr')],data=trs.filter(tr=>!(tr.children.length===1&&tr.children[0].colSpan>1));
 const empty=trs.length&&!data.length?trs[0].textContent.trim():o.empty;
 const acts=head.length&&!head[head.length-1][1];
 const list=data.map(tr=>({html:tr.outerHTML,tds:[...tr.children].map(td=>td.textContent.replace(/\s+/g,' ').trim())}));
 const num=slCellNum;
 return slTable(scope,Object.assign({list,rowHTML:x=>x.html,lastTd:acts?-1:undefined,empty},o,{
  columns:()=>head.slice(0,acts?-1:head.length).map(([k,label,cls],i)=>{const n=/\bn\b/.test(cls||'');return {k,label,type:n?'number':'text',td:i,v:x=>n?num(x.tds[i]):x.tds[i]};})}));
}
/* Готовая таблица экрана целиком (<table>…</table>) — на движок Sales:
   заголовки и строки как есть. Пустой заголовок первой колонки — галочка
   строки, пустой последней — кнопки строки. Строки с классом o.sub
   (подстроки связей) идут под своей строкой, фильтр их не считает; строки
   tfoot — под списком. Класс и data-атрибуты таблицы — у обёртки; data-w
   у заголовка — ширина колонки (px). */
function slFromTable(scope,html,o){
 o=o||{};
 const t=document.createElement('template');t.innerHTML=html;const tb=t.content.querySelector('table');if(!tb)return html;
 let ths=[...tb.querySelectorAll('thead th')];const lab=th=>th.textContent.replace(/\s+/g,' ').trim();
 /* Несколько пустых колонок слева (галочка и ▸) — одна первая ячейка. */
 let lead=0;while(lead<ths.length-1&&!lab(ths[lead])&&!ths[lead].querySelector('input'))lead++;
 if(lead>1){tb.querySelectorAll('tr').forEach(tr=>{const c=[...tr.children];if(c.length<lead||c[0].colSpan>1)return;for(let i=1;i<lead;i++){c[0].insertAdjacentHTML('beforeend',' '+c[i].innerHTML);c[i].remove();}});ths=[...tb.querySelectorAll('thead th')];}
 const first=ths.length>1&&!lab(ths[0]),last=ths.length>2&&!lab(ths[ths.length-1])&&!ths[ths.length-1].querySelector('input');
 const from=first?1:0,to=last?ths.length-1:ths.length;
 const slug=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'')||'c';
 const head=ths.slice(from,to).map((th,i)=>({k:slug(lab(th))+'_'+(i+from),label:lab(th),n:th.classList.contains('n')||th.classList.contains('cs-n'),td:i+from,w:+th.dataset.w||undefined}));
 const rows=[...tb.querySelectorAll(':scope > tbody > tr')],list=[];
 rows.forEach(tr=>{
  /* Строка с одной ячейкой на всю ширину: до данных — «пусто», после — пояснение под своей строкой. */
  if(tr.children.length===1&&tr.children[0].colSpan>1){if(list.length)list[list.length-1].sub.push(tr.outerHTML);return;}
  if(o.sub&&tr.matches(o.sub)&&list.length){list[list.length-1].sub.push(tr.outerHTML);return;}
  list.push({html:tr.outerHTML,sub:[],tds:[...tr.children].map(td=>td.textContent.replace(/\s+/g,' ').trim())});
 });
 const emptyRow=rows.find(tr=>tr.children.length===1&&tr.children[0].colSpan>1);
 const foot=[...tb.querySelectorAll('tfoot tr')].map(tr=>tr.outerHTML).join('');
 const num=slCellNum;
 const attrs=[...tb.attributes].filter(a=>a.name!=='class'&&a.name!=='style').map(a=>` ${a.name}="${esc(a.value)}"`).join('');
 const cls=[...tb.classList].filter(c=>c!=='sl-table').join(' ');
 /* Галочка «все» в заголовке первой колонки — рядом с ⚙. */
 const firstTh=first&&ths[0].querySelector('input')?ths[0].innerHTML:undefined;
 const out=slTable(scope,Object.assign({list,firstTh,rowHTML:x=>x.html+x.sub.join(''),firstTd:first?0:undefined,lastTd:last?-1:undefined,
  empty:emptyRow?emptyRow.textContent.trim():undefined,cls,acts:last?90:20,tail:foot?()=>foot:undefined,noun:l=>l.length+' row'+(l.length===1?'':'s'),
  columns:()=>head.map(h=>({k:h.k,label:h.label,type:h.n?'number':'text',td:h.td,w:h.w,v:x=>h.n?num(x.tds[h.td]):x.tds[h.td]}))},o));
 return attrs?`<div${attrs}>${out}</div>`:out;
}
