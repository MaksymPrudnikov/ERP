/* =====================================================================
   view/sales-due-cal  ·  due-cal-1.0
   Окно календаря Due date в шапке заказа и квоты: загрузка цеха прямо в
   днях месяца.
   IN : открытый заказ soDraft, загрузка shopLoadFor (erp/production/shop-load),
        salesOrderReadOnly
   OUT: salesDueField(o) — поле Due date с окном; salesDueCalShow,
        salesDueCalPick, salesDueCalMonth

   Владелец, 07.12.2026: подсказка под полем — нет («таких подсказок извне
   интерфейса и так много»), «в самом окне календаря»: розовые дни уже
   заняты объёмом загрузки, зелёные доступны, срок на занятом дне —
   красный («значит, очень туго»); день готовности по загрузке обведён и
   подписан load, внизу окна — «Ready by load». Дату можно и вписать с
   клавиатуры; окно браузера вместо нашего не открывается.
   ===================================================================== */
let salesDueCalOpen=false,salesDueCalAt='';
function salesDueIso(d){const p=x=>String(x).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());}
/* Клик по полю открывает окно (второй клик — курсор для ввода, окно не прячется). */
function salesDueCalShow(){
 if(!soDraft||salesDueCalOpen||salesOrderReadOnly(soDraft))return;
 salesDueCalOpen=true;salesDueCalAt=String(soDraft.dueDate||salesDueIso(new Date())).slice(0,7);render();
}
function salesDueCalMonth(step){
 const [y,m]=salesDueCalAt.split('-').map(Number),d=new Date(y,m-1+step,1);
 salesDueCalAt=salesDueIso(d).slice(0,7);render();
}
function salesDueCalPick(iso){if(!soDraft)return;soDraft.dueDate=iso;salesDueCalOpen=false;render();}
/* Поле Due date: обычное поле даты (ввод с клавиатуры), клик — окно ERP. */
function salesDueField(o){
 return `<span class="due-wrap"><input type="date" data-so-due value="${esc(o.dueDate)}" ${onAct('change',salesDraftSet,'dueDate',EL_VALUE)} ${onAct('click',salesDueCalShow)}>${salesDueCalOpen&&o===soDraft?salesDueCal(o):''}</span>`;
}
function salesDueCal(o){
 const load=shopLoadFor(o),today=salesDueIso(new Date()),due=o.dueDate||'',[y,m]=salesDueCalAt.split('-').map(Number);
 const first=new Date(y,m-1,1),days=new Date(y,m,0).getDate(),lead=(first.getDay()+6)%7,cells=[];
 for(let i=0;i<lead;i++)cells.push('<span class="due-day out"></span>');
 for(let d=1;d<=days;d++){
  const iso=salesDueIso(new Date(y,m-1,d)),wd=new Date(y,m-1,d).getDay(),we=wd===0||wd===6,c=['due-day'];
  if(we)c.push('we');if(iso<today)c.push('past');if(iso===today)c.push('today');
  if(load&&!we&&iso>=today){if(iso<load.date)c.push('busy');else if(iso>load.date)c.push('free');}
  if(load&&iso===load.date)c.push('load');
  if(iso===due){c.push('pick');if(load&&due<load.date)c.push('late');}
  cells.push(`<button type="button" class="${c.join(' ')}" data-due-day="${iso}" ${onAct('click',salesDueCalPick,iso)}>${d}${load&&iso===load.date&&iso!==due?'<small>load</small>':''}</button>`);
 }
 const late=load&&due&&due<load.date;
 const foot=load?`<div class="due-cal-foot" title="${esc(load.at+' · '+load.days.toFixed(1)+' days of queue')}"><span>Ready by load</span><b class="${late?'due-late':'due-ok'}" data-due-load>${esc(salesListShortDay(load.date))}${late?' · late':''}</b></div>`:'<div class="due-cal-foot"><span>No load data yet</span></div>';
 return `<div class="due-cal" role="dialog" aria-label="Due date" data-due-cal><div class="due-cal-head"><button type="button" aria-label="Previous month" ${onAct('click',salesDueCalMonth,-1)}>‹</button><b>${esc(first.toLocaleString('en-US',{month:'long',year:'numeric'}))}</b><button type="button" aria-label="Next month" ${onAct('click',salesDueCalMonth,1)}>›</button></div><div class="due-cal-grid">${['Mo','Tu','We','Th','Fr','Sa','Su'].map(x=>`<span class="due-wd">${x}</span>`).join('')}${cells.join('')}</div>${foot}</div>`;
}
/* Клик мимо окна и Escape закрывают его. */
document.addEventListener('pointerdown',e=>{if(salesDueCalOpen&&e.target&&e.target.closest&&!e.target.closest('.due-wrap')){salesDueCalOpen=false;render();}},true);
document.addEventListener('keydown',e=>{if(salesDueCalOpen&&e.key==='Escape'){salesDueCalOpen=false;render();}});
