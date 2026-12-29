/* =====================================================================
   views/stickers-ui  ·  stickers-1.0
   Печать стикеров и конструктор шаблонов (Master Data → Stickers).
   IN : DB.salesOrder, DB.glassBatch, DB.recut, DB.stickerTemplate
   OUT: страницы печати; сохранённые шаблоны

   Владелец, 17 сентября 2026:
   - сток: выбрать заказ в Sales → Stickers → стекло или весь юнит;
   - батч печатают по порядку (по листу — когда будет своя раскладка);
   4 октября 2026: печать батча — из окна оптимизации: весь батч, листы или
   отдельные стёкла; стикеры, чертежи и схемы листов — одно окно;
   - размер рулона выбирается при печати и запоминается на компьютере;
   - конструктор «как конструктор документов»: размер в pt, детали внутри
     блока, блоки двигаются мышкой — в списке и прямо на стикере.
   Glass ID в окнах Sales не показывается — только на бумаге.
   ===================================================================== */
let stkDialog=null,stkBuilder=null,stkPrintEdit=null,stkDrag='',stkPointer=null,stkClickUntil=0;
const STK_SIZE_PREF='glass_erp_sticker_size_v1',STK_PX=1.3;
function stkPrefSize(){try{const v=localStorage.getItem(STK_SIZE_PREF);return STK_SIZES.some(s=>s.k===v)?v:'4x6';}catch(e){return '4x6';}}
function stkSetPrefSize(v){try{localStorage.setItem(STK_SIZE_PREF,v);}catch(e){}}
/* «1-5, 8» → [1,2,3,4,5,8]; пусто — все; ошибка — null. */
function stkParseUnits(text,max){
 const s=String(text==null?'':text).trim();if(!s)return Array.from({length:max},(_,i)=>i+1);
 const out=new Set();
 for(const part of s.split(/[,;\s]+/).filter(Boolean)){
  const m=/^(\d+)(?:-(\d+))?$/.exec(part);if(!m)return null;let a=+m[1],b=m[2]?+m[2]:a;if(a>b)[a,b]=[b,a];
  if(a<1||b>max)return null;for(let u=a;u<=b;u++)out.add(u);
 }
 return [...out].sort((a,b)=>a-b);
}
function stkBatchOf(o,c,unit){const x=glassBatchActive(o.id).get(c.key+'|'+unit);return x?x.batch.number:'';}

/* ------------------------------ Печать ------------------------------ */
/* override — шаблон «только для этой печати» из ✎ Customize. */
function stkPages(jobs,size,override){
 const tpls={};
 return jobs.map(j=>{
  const tpl=tpls[j.type]||(tpls[j.type]=j.type==='stock'?stkTemplate('stock',size):override||stkTemplate(j.type,size));
  const d=stkJobData(j);
  return stkLayout(tpl,size,d);
 });
}
function stkPrintHost(){let h=document.getElementById('stkPrintHost');if(!h){h=document.createElement('div');h.id='stkPrintHost';document.body.appendChild(h);}return h;}
function stkPrintPrepare(pages){
 if(!pages.length)return 0;
 if(typeof printOthersCleanup==='function')printOthersCleanup();
 const win=pages[0].w/72,hin=pages[0].h/72;
 let st=document.getElementById('stkPageStyle');if(!st){st=document.createElement('style');st.id='stkPageStyle';document.head.appendChild(st);}
 st.textContent='@page stk{size:'+win+'in '+hin+'in;margin:0}';
 stkPrintHost().innerHTML=pages.map(pg=>`<div class="stk-print-page" style="width:${win}in;height:${hin}in">${stkPageSVG(pg,win+'in',hin+'in')}</div>`).join('');
 document.body.classList.add('stk-printing');
 return pages.length;
}
function stkPrintCleanup(){document.body.classList.remove('stk-printing');const h=document.getElementById('stkPrintHost');if(h)h.innerHTML='';}
/* Стикеры остатков в сток — по номерам S-…, текущим шаблоном Stock offcut. */
function stkPrintStock(ids){
 const size=stkPrefSize(),tpl=stkTemplate('stock',size);
 const pages=(ids||[]).map(stockOffcutFind).filter(r=>r&&r.status==='stock').map(r=>stkLayout(tpl,size,stkStockData(r)));
 return pages.length?stkPrint(pages):false;
}
function stkPrint(pages){
 if(!stkPrintPrepare(pages))return false;
 window.addEventListener('afterprint',stkPrintCleanup,{once:true});
 setTimeout(stkPrintCleanup,60000);
 try{window.print();}catch(e){stkPrintCleanup();return false;}
 return true;
}

/* ---------------------------- Окно печати ---------------------------- */
function stkOrderRows(o){
 const rows=(o.lines||[]).map((l,li)=>({key:'L:'+l.id,kind:'line',l,li,comps:glassBatchComponents(o,l).filter(c=>!c.missing)}));
 (DB.recut||[]).filter(r=>r.orderId===o.id).forEach(r=>{const l=o.lines.find(x=>x.id===r.lineId);if(l)rows.push({key:'R:'+r.id,kind:'recut',r,l,li:o.lines.indexOf(l),comps:glassBatchComponents(o,l).filter(c=>(r.keys||[]).includes(c.key))});});
 return rows;
}
function stkCanPrintOrder(o){return !!o&&!salesIsQuote(o)&&o.status!=='cancelled';}
function stkOpenForOrder(orderId){
 const o=salesRecord(orderId);if(!stkCanPrintOrder(o))return;
 salesListMenu=null;if(glassPieceEnsure(o))touch();
 const rows={};stkOrderRows(o).forEach(r=>{rows[r.key]={on:r.kind==='line',which:'all',units:''};});
 stkDialog={mode:'order',orderId,type:'production',size:stkPrefSize(),rows,warning:'',error:''};render();
}
/* Окно батча: off — снятые галочки (Glass ID или S-…), sheets — поле листов.
   Открывается поверх экрана оптимизации без его перерисовки: в батче на
   240 листов экран рисуется ~1,5 с. */
function stkOpenForBatch(number){
 if(!glassBatchFind(number))return;
 stkDialog={mode:'batch',batchNo:number,type:'production',size:stkPrefSize(),sheets:'',off:new Set(),warning:'',error:'',notice:''};
 const host=document.querySelector('section.glass-batches');if(host)host.insertAdjacentHTML('beforeend',stkDialogHTML());else render();
}
function stkDialogType(v){stkDialogSet('type',v);}
function stkDialogSize(v){stkDialogSet('size',v);}
function stkDialogClose(){
 const el=stkDialog&&stkDialog.mode==='batch'&&!stkPrintEdit&&document.querySelector('[data-stk-batch-list]');
 stkDialog=null;stkPrintEdit=null;if(el)el.closest('.sales-dialog-back').remove();else render();
}
function stkDialogSet(k,v){if(!stkDialog)return;if(stkDialog[k]!==v&&(k==='type'||k==='size'))stkDialog.tpl=null;stkDialog[k]=v;stkDialog.warning='';stkDialog.error='';stkDialog.notice='';if(k==='size')stkSetPrefSize(v);if(stkDialog.mode==='batch')stkBatchRender();else render();}
function stkDialogRow(key,k,v,rerender){
 const d=stkDialog;if(!d||!d.rows[key])return;d.rows[key][k]=v;d.warning='';d.error='';
 if(rerender)render();else stkDialogRefresh();
}
function stkDialogRefresh(){
 const r=stkDialogJobs(),c=document.querySelector('[data-stk-count]'),p=document.querySelector('[data-stk-print]');
 if(c){c.textContent=r.error||r.jobs.length+' sticker'+(r.jobs.length===1?'':'s');c.classList.toggle('bad',!!r.error);}
 if(p)p.disabled=!!r.error||!r.jobs.length;
}
/* Порядок печати: «по порядку» — заказ, позиция, изделие, лайт; «по листу» —
   как стёкла лежат на листах раскроя: «будем печатать из нашей оптимизации». */
/* Номера листов свои у каждого стекла батча (6CLEAR 1–3, 6E272 1–2): лист —
   стекло и номер (stkSheetKey), порядок — стекло в порядке плана, лист,
   место на листе. Раньше «лист 1» двух стёкол печатался вперемешку. */
function stkSheetKey(glass,no){return glass+':'+no;}
function stkBatchJobs(b,pieces,order){
 const pick=pieces&&pieces.length?new Set(pieces):null,jobs=[];
 const sheets=order==='sheet'&&typeof cutPlanIndex==='function'?cutPlanIndex(b.number):null;
 const plan=sheets&&typeof cutPlanFor==='function'?cutPlanFor(b.number):null,group=glass=>plan?Math.max(0,plan.groups.findIndex(g=>g.glass===glass)):0;
 glassBatchActiveItems(b).forEach(item=>{
  if(pick&&!pick.has(item.piece))return;
  const part=b.parts[item.part],o=salesRecord(part.orderId),l=o&&(o.lines||[]).find(x=>x.id===part.lineId),cs=o&&l?glassBatchComponents(o,l):[],c=cs.find(x=>x.key===part.key);
  if(!c)return;
  const at=sheets&&sheets.get(item.piece);
  jobs.push({type:'production',o,l,c,unit:item.unit,piece:item.piece,sheet:at?at.sheet:0,glass:at?at.glass:'',sheetKey:at?stkSheetKey(at.glass,at.sheet):'',group:at?group(at.glass):0,
   sort:at?[0,at.sheet,at.idx,0]:[+String(o.businessNumber).replace(/\D/g,'')||0,o.lines.indexOf(l),typeof item.unit==='string'?1e6+(+item.unit.split('.')[1]||0):item.unit,cs.indexOf(c)]});
 });
 /* По листу: после стёкол листа — его куски в стоке. Стикер стока не
    печатается кнопкой «в сток» — «он будет печататься, следуя листам»
    (владелец, 18 сентября 2026). */
 if(plan&&!pick)plan.groups.forEach((g,k)=>g.sheets.forEach(s=>(s.stock||[]).forEach((x,i)=>{const rec=typeof stockOffcutFind==='function'&&stockOffcutFind(x.id);if(rec&&rec.status==='stock')jobs.push({type:'stock',rec,sheet:s.no,glass:g.glass,sheetKey:stkSheetKey(g.glass,s.no),group:k,sort:[0,s.no,1e6+i,0]});})));
 return jobs.sort((a,b)=>a.sort[0]-b.sort[0]||a.group-b.group||a.sort[1]-b.sort[1]||a.sort[2]-b.sort[2]||a.sort[3]-b.sort[3]);
}
/* Окно печати батча (владелец, 4 октября 2026): «весь батч, определённый
   оптимизированный лист или определённое выбранное стекло». Раскрой собран —
   стёкла его листов в порядке листа, куски в сток — за стёклами своего листа;
   стёкла не на листе не печатаются. Не собран — все стёкла по порядку. */
function stkJobKey(j){return j.type==='stock'?j.rec.id:j.piece;}
/* d.sheetKey — ровно один лист (This, лист станции CUT); иначе поле «2, 5-7»
   — эти номера у каждого стекла, пусто — все листы. */
function stkBatchView(d){
 const b=glassBatchFind(d.batchNo);if(!b)return null;
 const laid=typeof cutPlanLaid==='function'?cutPlanLaid(b.number):null,all=stkBatchJobs(b,null,laid?'sheet':'in');
 const keys=laid?laid.groups.flatMap(g=>g.sheets.map(s=>stkSheetKey(g.glass,s.no))):[],max=laid?Math.max(0,...laid.groups.flatMap(g=>g.sheets.map(s=>s.no))):0;
 const nums=laid&&!d.sheetKey?stkParseUnits(d.sheets,max):null,error=laid&&!d.sheetKey&&!nums?'Sheets 1 to '+max:'';
 const pick=new Set(d.sheetKey?keys.filter(k=>k===d.sheetKey):keys.filter(k=>nums&&nums.includes(+k.slice(k.lastIndexOf(':')+1))));
 const scope=laid?all.filter(j=>j.sheetKey&&pick.has(j.sheetKey)):all;
 const selected=scope.filter(j=>!d.off.has(stkJobKey(j)));
 return {b,laid,all,scope,selected,error,max,keys,multi:!!laid&&laid.groups.length>1,
  away:laid?all.filter(j=>!j.sheet).length:0,
  sheets:[...new Set(selected.map(j=>j.sheetKey))].filter(Boolean)};
}
/* Подпись листа: у батча из нескольких стёкол — со стеклом. */
function stkSheetLabel(glass,no,multi){return (multi?glassCodeLabel(glass)+' · ':'')+'Sheet '+no;}
/* Перерисовывается только окно, прокрутка списка сохраняется: галочка в
   конце длинного батча не отбрасывает список к началу. */
function stkBatchRender(){
 const el=document.querySelector('[data-stk-batch-list]'),top=el?el.scrollTop:0,back=el&&el.closest('.sales-dialog-back'),html=back&&stkDialog&&!stkPrintEdit?stkDialogHTML():'';
 if(html)back.outerHTML=html;else render();
 const next=document.querySelector('[data-stk-batch-list]');if(next)next.scrollTop=top;
}
function stkBatchSheetsKey(ev,v){if(ev.key==='Enter'){ev.preventDefault();stkBatchSheets(v);}}
function stkBatchSheets(v){const d=stkDialog;if(!d)return;d.sheets=String(v==null?'':v).trim();d.sheetKey='';d.warning='';d.error='';d.notice='';stkBatchRender();}
function stkBatchThis(key){const d=stkDialog;if(!d)return;d.sheets='';d.sheetKey=String(key||'');d.warning='';d.error='';d.notice='';stkBatchRender();}
function stkBatchCheck(kind,v,on){
 const d=stkDialog,x=d&&stkBatchView(d);if(!x)return;
 const keys=kind==='all'?x.scope.map(stkJobKey):kind==='sheet'?x.scope.filter(j=>j.sheetKey===String(v)).map(stkJobKey):[String(v)];
 keys.forEach(k=>{if(on)d.off.delete(k);else d.off.add(k);});d.warning='';d.error='';d.notice='';stkBatchRender();
}
function stkLogPrinted(jobs,what,batchNo){
 if(typeof orderLogAdd!=='function')return;
 const by=new Map();jobs.forEach(j=>{if(j.o&&j.o.id)by.set(j.o.id,(by.get(j.o.id)||0)+1);});
 by.forEach((n,id)=>orderLogAdd(id,'Printed',what+' · '+n+(batchNo?' · '+batchNo:'')));
}
/* Правая кнопка по стеклу на листе: один стикер сразу, размер и шаблон —
   последние выбранные на этом компьютере. */
function stkPrintPieces(number,pieces){
 const b=glassBatchFind(number);if(!b)return false;
 const jobs=stkBatchJobs(b,pieces,'sheet').filter(j=>j.type==='production');if(!jobs.length)return false;
 let pages;try{pages=stkPages(jobs,stkPrefSize(),null);}catch(e){return false;}
 const ok=stkPrint(pages);if(ok)stkLogPrinted(jobs,'Stickers',number);return ok;
}
function stkBatchDrawings(){
 const d=stkDialog,x=d&&stkBatchView(d);if(!x||x.error||!x.selected.length)return;
 const n=x.selected.filter(j=>j.type!=='stock').length;if(n>100&&!confirm('Print '+n+' drawings?'))return;
 const r=batchDrawingsPrint(d.batchNo,x.selected);
 d.notice=r.printed?r.printed+' drawing'+(r.printed===1?'':'s')+' sent':'';
 d.error=r.bad.length?'No drawing: '+r.bad.slice(0,5).join(', ')+(r.bad.length>5?' …':''):'';stkBatchRender();
}
function stkBatchLayouts(){
 const d=stkDialog,x=d&&stkBatchView(d);if(!x||!x.laid||!x.sheets.length)return;
 if(typeof cutPrintLayouts==='function'&&cutPrintLayouts(d.batchNo,x.sheets)){d.notice=x.sheets.length+' layout'+(x.sheets.length===1?'':'s')+' sent';stkBatchRender();}
}
/* Отменённые юниты стикеров не получают: по стикеру режут из стока (аудит 28.12.2026, Ц13). Номер юнита — у собранного свой, у остальных — место
   его стёкол. */
function stkUnitsGone(o,l,comps){
 const gone=unitCancelledSet(o),out=new Set();if(!gone.size)return out;
 const map=glassPieceMap(o.id),mu=stationUnitMerge(o,l),asms=mu?stationAsms(o,l,mu).filter(a=>a.unit&&!a.broken):[],built=new Set(asms.flatMap(a=>[...a.lites.values()]));
 asms.forEach(a=>{if([...a.lites.values()].every(p=>gone.has(p)))out.add(a.unit);});const live=new Set(asms.filter(a=>!out.has(a.unit)).map(a=>a.unit));
 for(let n=1;n<=l.qty;n++){const ps=comps.map(c=>{const r=map.get(c.key);return r&&r.ids[n-1];}).filter(p=>p&&!built.has(p));if(!live.has(n)&&ps.length&&ps.every(p=>gone.has(p)))out.add(n);}
 return out;
}
function stkDialogJobs(){
 const d=stkDialog;if(!d)return {jobs:[],error:''};
 if(d.mode==='batch'){const x=stkBatchView(d);return {jobs:x?x.selected:[],error:x?x.error:''};}
 const o=salesRecord(d.orderId);if(!o)return {jobs:[],error:''};
 const jobs=[],gone=unitCancelledSet(o),pieces=glassPieceMap(o.id),live=(c,unit)=>!gone.has(glassPieceAt(pieces.get(c.key),unit));
 for(const row of stkOrderRows(o)){
  const x=d.rows[row.key];if(!x||!x.on)continue;
  const label=row.kind==='recut'?'Recut '+row.r.no:'Line '+(row.li+1);
  if(d.type==='unit'){
   if(row.kind!=='line'||row.comps.length<2)continue;
   const units=stkParseUnits(x.units,row.l.qty);if(!units)return {jobs,error:label+': units 1 to '+row.l.qty};
   const off=stkUnitsGone(o,row.l,row.comps);units.filter(u=>!off.has(u)).forEach(unit=>jobs.push({type:'unit',o,l:row.l,unit}));continue;
  }
  const comps=x.which==='all'?row.comps:row.comps.filter(c=>c.key===x.which);
  if(row.kind==='recut'){
   const ks=stkParseUnits(x.units,row.r.qty);if(!ks)return {jobs,error:label+': pieces 1 to '+row.r.qty};
   ks.forEach(k=>comps.filter(c=>live(c,'R'+row.r.no+'.'+k)).forEach(c=>jobs.push({type:d.type,o,l:row.l,c,unit:'R'+row.r.no+'.'+k})));continue;
  }
  const units=stkParseUnits(x.units,row.l.qty);if(!units)return {jobs,error:label+': units 1 to '+row.l.qty};
  units.forEach(unit=>comps.filter(c=>live(c,unit)).forEach(c=>jobs.push({type:d.type,o,l:row.l,c,unit})));
 }
 return {jobs,error:''};
}
function stkDialogPrint(){
 const d=stkDialog;if(!d)return;
 const r=stkDialogJobs();if(r.error){d.error=r.error;render();return;}
 if(!r.jobs.length)return;
 let pages;try{pages=stkPages(r.jobs,d.size,d.tpl);}catch(e){d.error='Stickers could not be prepared: '+(e&&e.message||e);render();return;}
 const over=[...new Set(pages.flatMap(p=>p.overflow))];
 if(over.length&&!d.warning){d.warning="Doesn't fit: "+over.join(', ');if(d.mode==='batch')stkBatchRender();else render();return;}
 /* Батч: окно остаётся — следом печатают чертежи и схемы. */
 if(d.mode==='batch'){d.warning='';d.notice=pages.length+' sticker'+(pages.length===1?'':'s')+' sent';stkBatchRender();}else{stkDialog=null;render();}
 if(stkPrint(pages))stkLogPrinted(r.jobs,'Stickers',d.mode==='batch'?d.batchNo:'');
}
/* Трудный заказ правится на месте, а не шаблон для всех: «не проще дать
   отредактировать точечно заказ на момент сложного стикера» (владелец,
   17 сентября 2026). Тот же редактор, образцы — стикеры этой печати. */
function stkPrintCustomize(){
 const d=stkDialog;if(!d)return;const r=stkDialogJobs();if(r.error||!r.jobs.length){d.error=r.error||'Nothing to print.';render();return;}
 const key=stkKey(d.type,d.size);
 stkPrintEdit={type:d.type,size:d.size,drafts:{[key]:{tpl:JSON.parse(JSON.stringify(d.tpl||stkTemplate(d.type,d.size))),dirty:false}},sample:'0',sel:'',open:'',notice:'',print:true,jobs:r.jobs.filter(j=>j.type!=='stock').slice(0,60),count:r.jobs.filter(j=>j.type!=='stock').length};
 render();
}
function stkPrintEditDone(){const d=stkDialog,e=stkPrintEdit;if(d&&e){d.tpl=JSON.parse(JSON.stringify(e.drafts[stkKey(e.type,e.size)].tpl));d.warning='';}stkPrintEdit=null;render();}
function stkPrintEditCancel(){stkPrintEdit=null;render();}
function stkPrintEditSave(){
 const e=stkPrintEdit;if(!e)return;const k=stkKey(e.type,e.size),tpl=stkCleanTemplate(e.type,e.size,e.drafts[k].tpl);
 DB.stickerTemplate=Object.assign({},DB.stickerTemplate,{[k]:tpl});if(stkBuilder&&stkBuilder.drafts)delete stkBuilder.drafts[k];touch();stkPrintEditDone();
}
function stkDialogUndoLayout(){if(stkDialog){stkDialog.tpl=null;stkDialog.warning='';render();}}
function stkDialogHTML(){
 const d=stkDialog;if(!d)return '';
 if(stkPrintEdit)return `<div class="sales-service-modal-back sales-dialog-back"><div class="sales-service-modal sales-dialog stk-edit-modal" role="dialog" aria-modal="true" aria-label="Customize this print">
  <div class="sales-service-modal-head"><h3>Customize this print · ${esc(stkTypeLabel(stkPrintEdit.type))} · ${esc(stkSizeDef(stkPrintEdit.size).label)}</h3><button type="button" aria-label="Close" ${onAct('click',stkPrintEditCancel)}>×</button></div>
  <div class="sales-dialog-body">${stkEditorHTML()}</div></div></div>`;
 const seg=(list,cur,fn,dis)=>`<div class="stk-seg">${list.map(x=>`<button type="button" class="${x.k===cur?'on':''}" ${dis&&dis(x)?'disabled':''} ${onAct('click',fn,String(x.k))}>${esc(x.label)}</button>`).join('')}</div>`;
 if(d.mode==='batch')return stkBatchDialogHTML(d,seg);
 const r=stkDialogJobs(),count=r.error||r.jobs.length+' sticker'+(r.jobs.length===1?'':'s');
 const o=salesRecord(d.orderId);if(!o){stkDialog=null;return '';}
 const title='Print stickers · Order '+(o.businessNumber||''),sub=[salesCustomerDisplay(o.customerId),o.customerPo,salesStatusLabel(o)].filter(Boolean).join(' · ');
 const rows=stkOrderRows(o).map(row=>{
  const x=d.rows[row.key]||{on:false,which:'all',units:''},unitType=d.type==='unit',usable=unitType?row.kind==='line'&&row.comps.length>1:row.comps.length>0,on=x.on&&usable;
  const opts=unitType?[{v:'all',t:'Whole unit'}]:[{v:'all',t:row.comps.length>1?'All glass':'Lite '+(row.comps[0]?row.comps[0].lite+' · '+glassCodeLabel(row.comps[0].glass):'')}].concat(row.comps.length>1?row.comps.map(c=>({v:c.key,t:'Lite '+c.lite+' · '+glassCodeLabel(c.glass)})):[]);
  const max=row.kind==='recut'?row.r.qty:row.l.qty,name=row.kind==='recut'?`<b class="stk-recut">Recut ${row.r.no}</b> · Line ${row.li+1}`:'Line '+(row.li+1)+(row.l.mark?' · '+esc(row.l.mark):'');
  return `<tr data-stk-row="${esc(row.key)}" class="${on?'on':''}${usable?'':' off'}"><td><input type="checkbox" data-stk-row-on ${on?'checked':''} ${usable?'':'disabled'} aria-label="Print ${row.kind==='recut'?'recut '+row.r.no:'line '+(row.li+1)}" ${onAct('change',stkDialogRow,String(row.key??''),'on',EL_CHECKED,true)}></td>
   <td>${name}</td><td class="nowrap">${(g=>`${esc(dimIn16(g.width16/16))} × ${esc(dimIn16(g.height16/16))}`)(row.kind==='recut'?recutLine(row.r,row.l):row.l)}</td><td class="n">${max}</td>
   <td>${usable?`<select data-stk-which ${on&&opts.length>1?'':'disabled'} aria-label="Which glass" ${onAct('change',stkDialogRow,String(row.key??''),'which',EL_VALUE,true)}>${opts.map(v=>`<option value="${esc(v.v)}" ${x.which===v.v?'selected':''}>${esc(v.t)}</option>`).join('')}</select>`:`<span class="mut">${unitType?'Single glass':'No glass'}</span>`}</td>
   <td><input type="text" data-stk-units value="${esc(x.units)}" placeholder="1-${max}" ${on?'':'disabled'} aria-label="Units" ${onAct('input',stkDialogRow,String(row.key??''),'units',EL_VALUE)}></td></tr>`;
 }).join('');
 const body=`<div class="ncr-lines-wrap">${slFromTable('stickerLines',`<table class="ncr-lines stk-lines"><thead><tr><th></th><th>Line</th><th>Size</th><th class="n">Qty</th><th>Which glass</th><th>Units</th></tr></thead><tbody>${rows}</tbody></table>`)}</div>`;
 const types=`<div><div class="ncr-label">STICKER</div>${seg(STK_TYPES,d.type,stkDialogType)}</div>`;
 return `<div class="sales-service-modal-back sales-dialog-back" ${onActSelf('click',stkDialogClose)}><div class="sales-service-modal sales-dialog stk-modal" role="dialog" aria-modal="true" aria-label="Print stickers">
  <div class="sales-service-modal-head"><h3>${esc(title)}</h3><button type="button" aria-label="Close" ${onAct('click',stkDialogClose)}>×</button></div>
  <div class="sales-dialog-body stk-dialog"><p class="mut">${esc(sub)}</p>
   <div class="stk-dialog-pick">${types}<div><div class="ncr-label">SIZE</div>${seg(STK_SIZES,d.size,stkDialogSize)}</div></div>
   ${body}
   <div class="sales-quote-note stk-count${r.error?' bad':''}" data-stk-count>${esc(count)}</div>
   ${d.tpl?`<div class="stk-custom" data-stk-custom>Custom layout · this print <button type="button" class="gb-link" ${onAct('click',stkDialogUndoLayout)}>Undo</button></div>`:''}
   ${d.warning?`<div class="ncr-warning" role="alert" data-stk-warning>⚠ ${esc(d.warning)}</div>`:''}
   ${d.error?`<div class="ncr-error" role="alert">${esc(d.error)}</div>`:''}
  </div>
  <div class="sales-dialog-actions"><button type="button" class="stk-customize" data-stk-customize ${r.error||!r.jobs.length?'disabled':''} ${onAct('click',stkPrintCustomize)}>✎ Customize</button><span class="sp"></span><button type="button" ${onAct('click',stkDialogClose)}>Cancel</button><button type="button" class="pri" data-stk-print ${r.error||!r.jobs.length?'disabled':''} ${onAct('click',stkDialogPrint)}>${d.warning?'Print anyway':'Print'}</button></div></div></div>`;
}

/* Окно батча: листы — All / This / поле «2, 5-7»; список стёкол по листам
   с галочками; три печати — стикеры (рулон), чертежи и схемы (Letter): одна
   печать браузера идёт на один принтер. */
function stkBatchDialogHTML(d,seg){
 const x=stkBatchView(d);if(!x){stkDialog=null;return '';}
 const b=x.b,glass=[...new Set(b.parts.map(p=>p.snapshot.glass))].map(glassCodeLabel).join(' / ');
 const plural=(n,w)=>n+' '+w+(n===1?'':'s'),glassN=x.selected.filter(j=>j.type!=='stock').length,stockN=x.selected.length-glassN;
 const sub=[glass,x.all.filter(j=>j.type!=='stock').length+' glass',x.laid?plural(x.keys.length,'sheet'):'Not built · in order'].join(' · ');
 /* This — лист, открытый в Optimization: стекло и номер. */
 const ui=typeof cutUi!=='undefined'&&cutUi&&cutUi.batch===b.number?stkSheetKey(cutUi.glass,+cutUi.sheet||1):'',cur=x.keys.includes(ui)?ui:x.keys[0]||'',curAt=cur.lastIndexOf(':');
 const sheets=x.laid?`<div><div class="ncr-label">SHEETS</div><div class="stk-sheets"><div class="stk-seg"><button type="button" class="${d.sheets===''&&!d.sheetKey?'on':''}" data-stk-sheets-all ${onAct('click',stkBatchSheets,'')}>All</button><button type="button" class="${d.sheetKey&&d.sheetKey===cur?'on':''}" data-stk-sheets-this ${onAct('click',stkBatchThis,String(cur??''))}>This · ${esc((x.multi?glassCodeLabel(cur.slice(0,curAt))+' ':'')+cur.slice(curAt+1))}</button></div><input type="text" data-stk-sheets value="${esc(d.sheets)}" placeholder="1-${x.max}" aria-label="Sheets" ${onAct('change',stkBatchSheets,EL_VALUE)} ${onAct('keydown',stkBatchSheetsKey,EVENT,EL_VALUE)}></div></div>`:'';
 /* Стекло Recut со своим чертежом — его форма и размер (erp/quality/recut). */
 const lines=new Map(),info=j=>{const g=glassRecutLine(j.o,j.l,j.unit),k=j.o.id+'|'+j.l.id+'|'+(g===j.l?'':String(j.unit).split('.')[0]);if(!lines.has(k))lines.set(k,{g,shape:!salesShapeIsLineRect(salesLineGeometryShape(g)),many:glassBatchComponents(j.o,j.l).length>1});return lines.get(k);};
 const row=j=>{
  const k=stkJobKey(j),on=!d.off.has(k);
  if(j.type==='stock')return `<tr data-stk-item="${esc(k)}" class="${on?'':'off'}"><td><input type="checkbox" data-stk-check ${on?'checked':''} aria-label="Print ${esc(k)}" ${onAct('change',stkBatchCheck,'item',String(k??''),EL_CHECKED)}></td><td class="gb-piece">${esc(k)}</td><td class="mut">Stock offcut</td><td></td><td class="nowrap">${esc(frac16(j.rec.w))} × ${esc(frac16(j.rec.h))}″</td><td></td></tr>`;
  const f=info(j),li=j.o.lines.indexOf(j.l)+1;
  return `<tr data-stk-item="${esc(k)}" class="${on?'':'off'}"><td><input type="checkbox" data-stk-check ${on?'checked':''} aria-label="Print ${esc(k)}" ${onAct('change',stkBatchCheck,'item',String(k??''),EL_CHECKED)}></td><td class="gb-piece">${esc(k)}</td><td>${esc(j.o.businessNumber||'')} / ${li}${f.many?' · Lite '+esc(j.c.lite):''}${j.l.mark?' · '+esc(j.l.mark):''}</td><td>${esc(salesCustomerDisplay(j.o.customerId))}</td><td class="nowrap">${esc(dimIn16(f.g.width16/16))} × ${esc(dimIn16(f.g.height16/16))}</td><td>${f.shape?'<span class="pill">shape</span>':''}</td></tr>`;
 };
 const groups=[];x.scope.forEach(j=>{const g=groups[groups.length-1];if(g&&g.key===j.sheetKey)g.jobs.push(j);else groups.push({key:j.sheetKey,no:j.sheet,glass:j.glass,jobs:[j]});});
 const body=groups.map(g=>{
  const on=g.jobs.filter(j=>!d.off.has(stkJobKey(j))).length,n=g.jobs.filter(j=>j.type!=='stock').length,st=g.jobs.length-n;
  const head=x.laid?`<tr class="stk-sheet-row" data-stk-sheet="${esc(g.key)}"><td><input type="checkbox" data-stk-sheet-check ${on===g.jobs.length?'checked':''} aria-label="Print sheet ${g.no}" ${onAct('change',stkBatchCheck,'sheet',String(g.key??''),EL_CHECKED)}></td><td colspan="5"><b>${esc(stkSheetLabel(g.glass,g.no,x.multi))}</b> · ${n+' glass'}${st?' · '+st+' stock':''}</td></tr>`:'';
  return head+g.jobs.map(row).join('');
 }).join('');
 const allOn=x.scope.length&&x.scope.every(j=>!d.off.has(stkJobKey(j)));
 const list=`<div class="ncr-lines-wrap stk-batch-list" data-stk-batch-list><table class="ncr-lines stk-lines"><thead><tr><th><input type="checkbox" data-stk-check-all ${allOn?'checked':''} ${x.scope.length?'':'disabled'} aria-label="Print all" ${onAct('change',stkBatchCheck,'all','',EL_CHECKED)}></th><th>Glass</th><th>Order / Line</th><th>Customer</th><th>Size</th><th></th></tr></thead><tbody>${body||'<tr><td colspan="6" class="empty">No glass on these sheets.</td></tr>'}</tbody></table></div>`;
 const count=x.error||[glassN+' glass',stockN?stockN+' stock':'',x.laid?plural(x.sheets.length,'sheet'):'',x.away?x.away+' not on a sheet':''].filter(Boolean).join(' · ');
 const none=!!x.error||!x.selected.length;
 return `<div class="sales-service-modal-back sales-dialog-back" ${onActSelf('click',stkDialogClose)}><div class="sales-service-modal sales-dialog stk-modal" role="dialog" aria-modal="true" aria-label="Print batch">
  <div class="sales-service-modal-head"><h3>${esc('Print · Batch '+b.number)}</h3><button type="button" aria-label="Close" ${onAct('click',stkDialogClose)}>×</button></div>
  <div class="sales-dialog-body stk-dialog"><p class="mut">${esc(sub)}</p>
   <div class="stk-dialog-pick">${sheets}<div><div class="ncr-label">STICKER SIZE</div>${seg(STK_SIZES,d.size,stkDialogSize)}</div></div>
   ${list}
   <div class="sales-quote-note stk-count${x.error?' bad':''}" data-stk-count>${esc(count)}</div>
   ${d.tpl?`<div class="stk-custom" data-stk-custom>Custom layout · this print <button type="button" class="gb-link" ${onAct('click',stkDialogUndoLayout)}>Undo</button></div>`:''}
   ${d.notice?`<div class="stk-sent" data-stk-notice>✓ ${esc(d.notice)}</div>`:''}
   ${d.warning?`<div class="ncr-warning" role="alert" data-stk-warning>⚠ ${esc(d.warning)}</div>`:''}
   ${d.error?`<div class="ncr-error" role="alert">${esc(d.error)}</div>`:''}
  </div>
  <div class="sales-dialog-actions"><button type="button" class="stk-customize" data-stk-customize ${none||!glassN?'disabled':''} ${onAct('click',stkPrintCustomize)}>✎ Customize</button><span class="sp"></span>
   <button type="button" class="stk-print-btn" data-stk-print ${none?'disabled':''} ${onAct('click',stkDialogPrint)}>${ico('printer')}${d.warning?'Stickers anyway':'Stickers · '+x.selected.length}</button>
   <button type="button" class="stk-print-btn" data-stk-print-drawings ${none||!glassN?'disabled':''} ${onAct('click',stkBatchDrawings)}>${ico('printer')}Drawings · ${glassN}</button>
   <button type="button" class="stk-print-btn" data-stk-print-layouts ${none||!x.laid||!x.sheets.length?'disabled':''} ${onAct('click',stkBatchLayouts)}>${ico('printer')}Layouts · ${x.laid?x.sheets.length:0}</button></div></div></div>`;
}
/* ---------------------------- Конструктор ---------------------------- */
function stkBuilderState(){
 if(stkPrintEdit)return stkPrintEdit;
 if(!stkBuilder)stkBuilder={type:'production',size:'4x6',drafts:{},sample:'',sel:'',open:'',notice:''};
 const k=stkKey(stkBuilder.type,stkBuilder.size);
 if(!stkBuilder.drafts[k])stkBuilder.drafts[k]={tpl:stkTemplate(stkBuilder.type,stkBuilder.size),dirty:false};
 return stkBuilder;
}
function stkDraft(){const s=stkBuilderState(),d=s.drafts[stkKey(s.type,s.size)];if(!d.undo){d.undo=[];d.redo=[];d.saved=JSON.stringify(d.tpl);}return d;}
function stkClone(v){return JSON.parse(JSON.stringify(v));}
function stkHistoryRecord(d,before){if(JSON.stringify(before)===JSON.stringify(d.tpl))return false;d.undo.push(before);if(d.undo.length>60)d.undo.shift();d.redo=[];d.dirty=JSON.stringify(d.tpl)!==d.saved;stkBuilderState().notice='';return true;}
function stkSeedEditorFrames(tpl){const s=stkBuilderState();if(tpl.layout==='free')stkSeedFrames(tpl,s.size,stkSampleData(s.type).data);}
function stkEditTpl(fn){const d=stkDraft(),before=stkClone(d.tpl);fn(d.tpl);stkSeedEditorFrames(d.tpl);stkHistoryRecord(d,before);render();}
function stkBUndo(){const d=stkDraft();if(!d.undo.length)return;d.redo.push(stkClone(d.tpl));d.tpl=d.undo.pop();d.dirty=JSON.stringify(d.tpl)!==d.saved;stkBuilderState().notice='';render();}
function stkBRedo(){const d=stkDraft();if(!d.redo.length)return;d.undo.push(stkClone(d.tpl));d.tpl=d.redo.pop();d.dirty=JSON.stringify(d.tpl)!==d.saved;stkBuilderState().notice='';render();}
function stkBLayout(v){if(v!=='free'&&v!=='auto'||(stkDraft().tpl.layout||'auto')===v)return;stkEditTpl(t=>{t.layout=v;});}
function stkBSet(k,v){const s=stkBuilderState();if(k==='type'&&s.type!==v){s.sample='';s.sel='';s.open='';}s[k]=v;s.notice='';stkBuilderState();render();}
function stkBType(v){stkBSet('type',v);}
function stkBSizeKey(v){stkBSet('size',v);}
/* Ориентации хранят свои макеты. Новый вариант начинается с его базы. */
function stkBOrient(v){
 const s=stkBuilderState(),orient=v==='landscape'?'landscape':'portrait';if(stkDraft().tpl.orient===orient)return;
 stkEditTpl(t=>{stkSwitchOrientation(t,s.type,s.size,orient);});
}
function stkBToggle(id,on){stkEditTpl(t=>{const b=t.blocks.find(x=>x.id===id);if(b)b.on=!!on;});}
function stkBPlace(id,at){stkEditTpl(t=>{const b=t.blocks.find(x=>x.id===id);if(!b||!STK_PLACES.some(p=>p.k===at))return;b.at=at;t.blocks=t.blocks.filter(x=>x.at!=='bottom').concat(t.blocks.filter(x=>x.at==='bottom'));});}
function stkSizeStep(def){return def.k==='divider'?0.5:def.k==='shape'?5:def.k==='barcode'?2:1;}
function stkBSize(id,v,delta){
 stkEditTpl(t=>{const b=t.blocks.find(x=>x.id===id),def=b&&stkBlockDef(b.k);if(!def)return;
  let n=delta?(+b.size||def.size[0])+delta*stkSizeStep(def):Number(v);if(!Number.isFinite(n))n=def.size[0];
  b.size=Math.min(def.size[2],Math.max(def.size[1],Math.round(n*2)/2));});
}
function stkBBold(id){stkEditTpl(t=>{const b=t.blocks.find(x=>x.id===id);if(b)b.bold=!b.bold;});}
function stkBAlign(id,a){stkEditTpl(t=>{const b=t.blocks.find(x=>x.id===id);if(b&&STK_ALIGNS.some(x=>x.k===a))b.align=a;});}
function stkBValign(id,a){stkEditTpl(t=>{const b=t.blocks.find(x=>x.id===id);if(b&&['top','middle','bottom'].includes(a))b.valign=a;});}
function stkFrameValue(key,v){return Math.round(Math.max(key==='w'||key==='h'?1:-10000,Math.min(10000,v))*100)/100;}
function stkFontValue(b,key,v){if(!b.fonts)b.fonts={};if(v==='')delete b.fonts[key];else if(Number.isFinite(Number(v)))b.fonts[key]=Math.max(6,Math.min(144,Math.round(Number(v)*2)/2));if(!Object.keys(b.fonts).length)delete b.fonts;}
function stkFontFields(b){return ({shape:[['dims','Side lengths'],['label','SHAPE']],barcode:[['number','Barcode number']],size:[['cut','CUT line']],order:[['recut','RECUT']],makeup:[['heading','Makeup heading']],route:[['route','Route text']]})[b.k]||[];}
/* Numeric edits keep focus and update only the preview until the edit commits. */
function stkNumberBegin(input){if(!input._stkBefore)input._stkBefore=stkClone(stkDraft().tpl);}
function stkBNumber(id,kind,key,input,commit){
 const d=stkDraft(),b=d.tpl.blocks.find(x=>x.id===id);if(!b)return;stkNumberBegin(input);
 const raw=input.value,n=Number(raw);if(kind==='frame'&&raw!==''&&Number.isFinite(n)&&b.frame)b.frame[key]=stkFrameValue(key,n*72/25.4);
 if(kind==='font'&&(raw===''||Number.isFinite(n)))stkFontValue(b,key,raw);
 if(kind==='size'&&raw!==''&&Number.isFinite(n)){const def=stkBlockDef(b.k);b.size=Math.min(def.size[2],Math.max(def.size[1],Math.round(n*2)/2));}
 d.dirty=JSON.stringify(d.tpl)!==d.saved;stkBuilderState().notice='';
 if(commit){stkHistoryRecord(d,input._stkBefore);input._stkBefore=null;input.value=kind==='frame'?stkMM(b.frame[key]):kind==='font'?(b.fonts&&b.fonts[key]||''):b.size;}
 stkPreviewRefresh();stkHistoryRefresh();
}
function stkMM(pt){return Math.round(pt*25.4/72*100)/100;}
function stkHistoryRefresh(){const d=stkDraft(),builder=document.querySelector('[data-stk-builder]');if(!builder)return;const undo=builder.querySelector('[data-stk-undo]'),redo=builder.querySelector('[data-stk-redo]'),save=builder.querySelector('[data-stk-save]');if(undo)undo.disabled=!d.undo.length;if(redo)redo.disabled=!d.redo.length;if(save)save.disabled=!d.dirty;const mark=builder.querySelector('[data-stk-dirty]');if(mark&&!d.dirty)mark.remove();else if(!mark&&d.dirty&&save)save.insertAdjacentHTML('beforebegin','<span class="stk-dirty" data-stk-dirty>Unsaved changes</span>');const saved=builder.querySelector('.stk-saved');if(saved)saved.textContent='';}
function stkBField(id,label){if(!label)return;stkEditTpl(t=>{const b=t.blocks.find(x=>x.id===id);if(b)b.text=((b.text||'').trim()+' {'+label+'}').trim().slice(0,STK_TEXT_MAX);});}
function stkBAddField(label){if(!label)return;const s=stkBuilderState();stkEditTpl(t=>{const b=stkBlock('text','full',null,{text:'{'+label+'}',bold:false}),j=t.blocks.findIndex(x=>x.at==='bottom');t.blocks.splice(j<0?t.blocks.length:j,0,b);s.sel=s.open=b.id;});}
function stkBDetail(id,key,on){stkEditTpl(t=>{const b=t.blocks.find(x=>x.id===id);if(b&&b.details)b.details[key]=!!on;});}
function stkBText(id,v){stkEditTpl(t=>{const b=t.blocks.find(x=>x.id===id);if(b)b.text=String(v||'').slice(0,STK_TEXT_MAX);});}
function stkBAdd(k){
 const s=stkBuilderState();
 stkEditTpl(t=>{const b=stkBlock(k,'full',null,k==='text'?{text:'TEXT'}:{}),j=t.blocks.findIndex(x=>x.at==='bottom');t.blocks.splice(j<0?t.blocks.length:j,0,b);s.sel=s.open=b.id;});
}
function stkBRemove(id){stkEditTpl(t=>{const b=t.blocks.find(x=>x.id===id),def=b&&stkBlockDef(b.k);if(def&&def.multi)t.blocks=t.blocks.filter(x=>x.id!==id);});}
/* Клик по блоку в списке или на стикере выделяет его и открывает настройки. */
function stkBSelect(id){
 const s=stkBuilderState();s.sel=s.open=s.open===id?'':id;render();
 const r=s.sel&&document.querySelector('[data-stk-block="'+s.sel+'"]');if(r&&r.scrollIntoView)r.scrollIntoView({block:'nearest'});
}
function stkBReset(){const s=stkBuilderState();s.sel='';s.open='';stkEditTpl(t=>{const orient=t.orient,variants=t.variants,base=s.print?stkTemplate(s.type,s.size):stkBase(s.type,s.size,orient);if(s.print)stkSwitchOrientation(base,s.type,s.size,orient);Object.keys(t).forEach(k=>delete t[k]);Object.assign(t,base);if(variants)t.variants=variants;});}
function stkBSave(){
 const s=stkBuilderState(),d=stkDraft(),k=stkKey(s.type,s.size);
 DB.stickerTemplate=Object.assign({},DB.stickerTemplate,{[k]:stkCleanTemplate(s.type,s.size,d.tpl)});
 d.tpl=stkTemplate(s.type,s.size);d.saved=JSON.stringify(d.tpl);d.dirty=false;s.notice='Saved';touch();render();
}
/* Перемещение: в списке блок сохраняет свою колонку; на стикере — берёт
   колонку того блока, на который его бросили. Bottom всегда в конце. */
function stkMoveBlock(from,to,where,adopt){
 stkEditTpl(t=>{
  const i=t.blocks.findIndex(b=>b.id===from),target=t.blocks.find(b=>b.id===to);if(i<0||!target||from===to)return;
  const [b]=t.blocks.splice(i,1);
  if(target.at==='bottom')b.at='bottom';else if(adopt)b.at=target.at;else if(b.at==='bottom')b.at='full';
  const j=t.blocks.indexOf(target);t.blocks.splice(where==='after'?j+1:j,0,b);
  t.blocks=t.blocks.filter(x=>x.at!=='bottom').concat(t.blocks.filter(x=>x.at==='bottom'));
  const st=stkBuilderState();st.sel=st.open=b.id;
 });
}
function stkMoveToZone(from,zone){
 stkEditTpl(t=>{const i=t.blocks.findIndex(b=>b.id===from);if(i<0)return;const [b]=t.blocks.splice(i,1);
  if(zone==='bottom')b.at='bottom';else if(b.at==='bottom')b.at='full';
  const top=t.blocks.filter(x=>x.at!=='bottom'),bot=t.blocks.filter(x=>x.at==='bottom');
  t.blocks=zone==='bottom'?top.concat(bot,[b]):top.concat([b],bot);const st=stkBuilderState();st.sel=st.open=b.id;});
}
function stkDragStart(e,id){stkDrag=id;try{e.dataTransfer.setData('text/plain',id);e.dataTransfer.effectAllowed='move';}catch(x){}}
function stkDragOver(e){if(!stkDrag)return;e.preventDefault();e.stopPropagation();const r=e.currentTarget.getBoundingClientRect(),after=e.clientY>r.top+r.height/2;e.currentTarget.classList.toggle('drop-before',!after);e.currentTarget.classList.toggle('drop-after',after);}
function stkDragLeave(e){e.currentTarget.classList.remove('drop-before','drop-after');}
function stkDrop(e,id,adopt){
 e.preventDefault();e.stopPropagation();e.currentTarget.classList.remove('drop-before','drop-after');
 const r=e.currentTarget.getBoundingClientRect(),after=e.clientY>r.top+r.height/2,from=stkDrag;stkDrag='';
 if(from&&from!==id)stkMoveBlock(from,id,after?'after':'before',adopt);
}
function stkDropZone(e,zone){e.preventDefault();const from=stkDrag;stkDrag='';if(from)stkMoveToZone(from,zone);}
function stkHitsHTML(pg,tpl,s){
 const free=tpl.layout==='free',pc=(v,of)=>(v/of*100).toFixed(4)+'%';
 return pg.boxes.map(x=>{const b=tpl.blocks.find(y=>y.id===x.id);if(!b)return '';const sel=s.sel===x.id,bad=x.bad||(pg.issues||[]).some(i=>i.id===x.id);
  const handles=free&&sel?['nw','n','ne','e','se','s','sw','w'].map(k=>`<span class="stk-resize stk-resize-${k}" data-stk-resize="${k}" title="Resize ${k.toUpperCase()}" aria-hidden="true"></span>`).join(''):'';
  const drag=free?`draggable="false" ${onAct('pointerdown',stkPointerStart,EVENT,String(x.id))} ${onAct('click',stkHitClick,EVENT,String(x.id))}`:`draggable="true" ${onAct('dragstart',stkDragStart,EVENT,String(x.id))} ${onAct('dragover',stkDragOver,EVENT)} ${onAct('dragleave',stkDragLeave,EVENT)} ${onAct('drop',stkDrop,EVENT,String(x.id),true)} ${onAct('click',stkBSelect,String(x.id))}`;
  return `<div class="stk-hit${free?' free':''}${sel?' sel':''}${bad?' bad':''}" data-stk-hit="${x.id}" title="${esc(stkBlockLabel(b))}" style="left:${pc(x.x,pg.w)};top:${pc(x.y,pg.h)};width:${pc(x.w,pg.w)};height:${pc(free?x.h:Math.max(6/STK_PX,x.h),pg.h)}" ${drag}>${handles}</div>`;
 }).join('');
}
function stkFitHTML(pg){
 const issues=pg.issues||[],messages=[...new Set((pg.overflow||[]).concat(issues.map(i=>i.message)))];
 return messages.length?`<span class="pill warn" data-stk-fit="no">Doesn't fit</span><ul class="stk-issues" data-stk-issues>${messages.map(m=>`<li>${esc(m)}</li>`).join('')}</ul>`:'<span class="pill ok" data-stk-fit="yes">Fits</span>';
}
function stkPreviewRefresh(){
 const s=stkBuilderState(),tpl=stkDraft().tpl,pg=stkLayout(tpl,s.size,stkSampleData(s.type).data),paper=document.querySelector('[data-stk-paper]');if(!paper)return;
 paper.innerHTML=stkPageSVG(pg,'100%','100%')+stkHitsHTML(pg,tpl,s);paper.dataset.stkWidth=pg.w;paper.dataset.stkHeight=pg.h;
 const fit=document.querySelector('[data-stk-fit-wrap]');if(fit)fit.innerHTML=stkFitHTML(pg);
 const b=tpl.blocks.find(x=>x.id===s.sel);if(b&&b.frame)document.querySelectorAll('[data-stk-details-panel="'+b.id+'"] [data-stk-frame]').forEach(input=>{if(input!==document.activeElement)input.value=stkMM(b.frame[input.dataset.stkFrame]);});
 document.querySelectorAll('[data-stk-block]').forEach(el=>el.classList.toggle('sel',el.dataset.stkBlock===s.sel));
}
function stkHitClick(e,id){if(Date.now()<stkClickUntil){e.preventDefault();e.stopPropagation();return;}stkBSelect(id);}
/* Pointer capture stays on the paper while its SVG and hit areas update. */
function stkPointerStart(e,id){
 if(e.button!==0||stkPointer||stkDraft().tpl.layout!=='free')return;
 const d=stkDraft(),b=d.tpl.blocks.find(x=>x.id===id),paper=e.currentTarget.closest('[data-stk-paper]');if(!b||!b.frame||!paper)return;
 e.preventDefault();e.stopPropagation();const r=paper.getBoundingClientRect(),s=stkBuilderState();s.sel=s.open=id;
 const handle=e.target.closest('[data-stk-resize]');stkPointer={id,pid:e.pointerId,paper,draft:d,before:stkClone(d.tpl),dirty:d.dirty,frame:Object.assign({},b.frame),handle:handle?handle.dataset.stkResize:'move',x:e.clientX,y:e.clientY,sx:Number(paper.dataset.stkWidth)/r.width,sy:Number(paper.dataset.stkHeight)/r.height};
 try{paper.setPointerCapture(e.pointerId);}catch(x){}paper.classList.add('stk-moving');stkPreviewRefresh();
}
function stkPointerMove(e){
 const p=stkPointer;if(!p||e.pointerId!==p.pid)return;e.preventDefault();const b=p.draft.tpl.blocks.find(x=>x.id===p.id);if(!b)return;
 const dx=(e.clientX-p.x)*p.sx,dy=(e.clientY-p.y)*p.sy,f=p.frame,next=Object.assign({},f),h=p.handle;
 if(h==='move'){next.x=f.x+dx;next.y=f.y+dy;}else{
  if(h.includes('e'))next.w=f.w+dx;if(h.includes('s'))next.h=f.h+dy;
  if(h.includes('w')){next.w=Math.max(1,Math.min(10000,f.w-dx));next.x=f.x+f.w-next.w;}
  if(h.includes('n')){next.h=Math.max(1,Math.min(10000,f.h-dy));next.y=f.y+f.h-next.h;}
 }
 ['x','y','w','h'].forEach(k=>next[k]=stkFrameValue(k,next[k]));b.frame=next;stkPreviewRefresh();
}
function stkPointerEnd(e,cancel){
 const p=stkPointer;if(!p||e.pointerId!==p.pid)return;stkPointer=null;stkClickUntil=Date.now()+350;
 if(cancel){p.draft.tpl=p.before;p.draft.dirty=p.dirty;}else stkHistoryRecord(p.draft,p.before);
 try{p.paper.releasePointerCapture(p.pid);}catch(x){}p.paper.classList.remove('stk-moving');render();
}
function stkSamples(type){
 const out=[];
 (DB.salesOrder||[]).filter(o=>!salesIsQuote(o)&&o.status!=='cancelled').slice().sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||''))).slice(0,15).forEach(o=>(o.lines||[]).forEach((l,li)=>{
  const comps=glassBatchComponents(o,l).filter(c=>!c.missing),shape=salesShapeIsLineRect(salesLineGeometryShape(l))?'':' · shape';
  if(type==='unit'){if(comps.length>1)out.push({key:o.id+'|'+l.id,label:o.businessNumber+' · Line '+(li+1)+' · Unit 1'+shape,o,l});return;}
  comps.forEach(c=>out.push({key:c.key,label:o.businessNumber+' · Line '+(li+1)+' · Lite '+c.lite+' · '+glassCodeLabel(c.glass)+shape,o,l,c}));
 }));
 return out.slice(0,80);
}
function stkJobData(j){return j.type==='stock'?stkStockData(j.rec):j.type==='unit'?stkUnitData(j.o,j.l,j.unit,j.from):stkGlassData(j.type,j.o,j.l,j.c,j.unit,{batch:stkBatchOf(j.o,j.c,j.unit)});}
function stkSampleData(type){
 const st=stkBuilderState();
 if(type==='stock'&&!st.print){
  const list=(DB.stockOffcut||[]).filter(r=>r.status==='stock').slice(-30).reverse().map(r=>({key:r.id,label:r.id+' · '+frac16(r.w)+' × '+frac16(r.h)+'″',r}));
  const s=list.find(x=>x.key===st.sample)||list[0];
  return {data:s?stkStockData(s.r):stkDemoData('stock'),list,key:s?s.key:''};
 }
 if(st.print){
  const list=st.jobs.map((j,i)=>({key:String(i),label:(i+1)+' of '+st.count+' · Line '+(j.o.lines.indexOf(j.l)+1)+(j.type==='unit'?' · Unit '+j.unit:typeof j.unit==='string'?' · '+recutUnitText(j.unit,'?').replace(/ · \d+ of \?$/,''):' · Unit '+j.unit+' · Lite '+j.c.lite)}));
  const i=Math.max(0,list.findIndex(x=>x.key===st.sample));return {data:stkJobData(st.jobs[i]),list,key:String(i)};
 }
 const list=stkSamples(type),s=list.find(x=>x.key===st.sample)||list[0];let data=null;
 if(s)try{data=type==='unit'?stkUnitData(s.o,s.l,1):stkGlassData(type,s.o,s.l,s.c,1,{batch:stkBatchOf(s.o,s.c,1)});}catch(e){data=null;}
 if(!data)return {data:stkDemoData(type),list,key:''};
 if(!data.id)data.id=type==='unit'?'U-0000000':'G-0000000';
 return {data,list,key:s.key};
}
/* Строка блока: выбрать по клику на фон строки или на имя, не на поля внутри. */
function stkBRowClick(ev,el,id){if(ev.target===el||ev.target.classList.contains('stk-name'))stkBSelect(id);}
/* Ушёл из поля числа — записать, если начинал править (stkNumberBegin). */
function stkBNumberBlur(id,kind,key,el){if(el._stkBefore)stkBNumber(id,kind,key,el,true);}
function stkBSample(value){stkBuilderState().sample=value;render();}
function viewMdStickers(){return stkEditorHTML();}
function stkEditorHTML(){
 const s=stkBuilderState(),dr=stkDraft(),tpl=dr.tpl,{data,list,key}=stkSampleData(s.type),pg=stkLayout(tpl,s.size,data),free=tpl.layout==='free';
 const seg=(items,cur,fn,mark)=>`<div class="stk-seg">${items.map(x=>`<button type="button" class="${x.k===cur?'on':''}" data-stk-seg="${x.k}" ${onAct('click',fn,String(x.k))}>${esc(x.label)}${mark&&mark(x)?' •':''}</button>`).join('')}</div>`;
 const dirtyType=t=>STK_SIZES.some(z=>(s.drafts[stkKey(t.k,z.k)]||{}).dirty),dirtySize=z=>!!(s.drafts[stkKey(s.type,z.k)]||{}).dirty;
 const usable=tpl.blocks.filter(b=>(stkBlockDef(b.k)||{types:[]}).types.includes(s.type));
 const fields=Object.keys(data.vars||{}).filter(k=>data.vars[k]!=='');
 const fieldSelect=(attr,fn,...args)=>`<select ${attr} aria-label="Insert field" ${onAct('change',fn,...args,EL_VALUE)}><option value="">+ Field…</option>${fields.map(k=>`<option value="${esc(k)}">${esc(k)} — ${esc(String(data.vars[k]).slice(0,28))}</option>`).join('')}</select>`;
 const row=b=>{
  const def=stkBlockDef(b.k),sel=s.sel===b.id,open=s.open===b.id,A=free&&b.k==='route'&&!STK_ALIGNS.some(a=>a.k===b.align)?'center':stkAlignOf(b,b.at==='right'?'right':'full');
  const numbers=(kind,key,label,value,unit,min,max)=>`<label class="stk-number-label">${label}<span><input type="number" data-stk-${kind}="${key}" value="${value}" ${min!=null?'min="'+min+'"':''} ${max!=null?'max="'+max+'"':''} step="${kind==='frame'?'0.1':'0.5'}" placeholder="Auto" aria-label="${label} ${unit}" ${onAct('focus',stkNumberBegin,EL)} ${onAct('input',stkBNumber,String(b.id),String(kind),String(key),EL,false)} ${onAct('change',stkBNumber,String(b.id),String(kind),String(key),EL,true)} ${onAct('blur',stkBNumberBlur,String(b.id),String(kind),String(key),EL)}>${unit}</span></label>`;
  const frame=free&&b.frame?`<div class="stk-frame-fields">${[['x','X'],['y','Y'],['w','Width'],['h','Height']].map(([k,label])=>numbers('frame',k,label,stkMM(b.frame[k]),'mm',k==='w'||k==='h'?0.36:null,null)).join('')}</div>`:'';
  const fonts=stkFontFields(b),fontPanel=fonts.length?`<div class="stk-font-fields">${fonts.map(([k,label])=>numbers('font',k,label,b.fonts&&b.fonts[k]||'','pt',6,144)).join('')}</div>`:'';
  const panel=open?`<div class="stk-details" data-stk-details-panel="${b.id}">
    ${frame}
    ${!free&&(b.k==='divider'||b.k==='route')?'':`<span class="stk-seg stk-seg-sm" aria-label="Horizontal alignment">${STK_ALIGNS.map(a=>`<button type="button" class="${A===a.k?'on':''}" data-stk-align="${a.k}" ${onAct('click',stkBAlign,String(b.id),String(a.k))}>${a.label}</button>`).join('')}</span>`}
    ${free?`<span class="stk-seg stk-seg-sm" aria-label="Vertical alignment">${[['top','Top'],['middle','Middle'],['bottom','Bottom']].map(([k,label])=>`<button type="button" class="${(b.valign||(b.k==='route'?'middle':'top'))===k?'on':''}" data-stk-valign="${k}" ${onAct('click',stkBValign,String(b.id),String(k))}>${label}</button>`).join('')}</span>`:''}
    ${def.graphic?'':`<label><input type="checkbox" data-stk-bold ${b.bold?'checked':''} ${onAct('change',stkBBold,String(b.id))}> Bold</label>`}
    ${def.details.map(x=>`<label><input type="checkbox" data-stk-detail="${x[0]}" ${b.details[x[0]]?'checked':''} ${onAct('change',stkBDetail,String(b.id),String(x[0]),EL_CHECKED)}> ${esc(x[1])}</label>`).join('')}
    ${b.k==='text'?fieldSelect('data-stk-field',stkBField,String(b.id)):''}${fontPanel}</div>`:'';
  return `<div class="stk-row${b.on?'':' off'}${sel?' sel':''}" data-stk-block="${b.id}" data-stk-kind="${b.k}" draggable="true" ${onAct('dragstart',stkDragStart,EVENT,String(b.id))} ${onAct('dragover',stkDragOver,EVENT)} ${onAct('dragleave',stkDragLeave,EVENT)} ${onAct('drop',stkDrop,EVENT,String(b.id),false)} ${onAct('click',stkBRowClick,EVENT,EL,String(b.id))}>
   <span class="stk-grip" title="Drag">⋮⋮</span><input type="checkbox" data-stk-on ${b.on?'checked':''} aria-label="Print ${esc(def.label)}" ${onAct('change',stkBToggle,String(b.id),EL_CHECKED)}>
   <span class="stk-name">${b.k==='text'?`<input type="text" class="stk-text" data-stk-text value="${esc(b.text)}" maxlength="${STK_TEXT_MAX}" aria-label="Text" placeholder="Text or {field}" ${onAct('change',stkBText,String(b.id),EL_VALUE)}>`:esc(def.label)}</span>
   <select data-stk-place aria-label="Place" ${free?'disabled title="Position uses frame coordinates"':''} ${onAct('change',stkBPlace,String(b.id),EL_VALUE)}>${STK_PLACES.map(p=>`<option value="${p.k}" ${b.at===p.k?'selected':''}>${p.label}</option>`).join('')}</select>
   ${free&&['shape','barcode','route'].includes(b.k)?'<span class="stk-frame-size">Frame · mm</span>':`<span class="stk-step"><button type="button" aria-label="Smaller" data-stk-minus ${onAct('click',stkBSize,String(b.id),0,-1)}>−</button><input type="number" data-stk-size value="${b.size}" min="${def.size[1]}" max="${def.size[2]}" step="${stkSizeStep(def)}" aria-label="Size pt" ${free?`${onAct('focus',stkNumberBegin,EL)} ${onAct('input',stkBNumber,String(b.id),'size','',EL,false)} ${onAct('change',stkBNumber,String(b.id),'size','',EL,true)} ${onAct('blur',stkBNumberBlur,String(b.id),'size','',EL)}`:`${onAct('change',stkBSize,String(b.id),EL_VALUE)}`}><button type="button" aria-label="Larger" data-stk-plus ${onAct('click',stkBSize,String(b.id),0,1)}>+</button></span>`}
   <button type="button" class="stk-icon${open?' on':''}" data-stk-gear title="Settings" aria-expanded="${open}" ${onAct('click',stkBSelect,String(b.id))}>⚙</button>
   ${def.multi?`<button type="button" class="stk-icon" data-stk-remove title="Remove" ${onAct('click',stkBRemove,String(b.id))}>×</button>`:'<span class="stk-icon-sp"></span>'}
  </div>${panel}`;
 };
 const zone=(name,list,z)=>`<div class="stk-zone" data-stk-zone="${z}" ${onAct('dragover',actPrevent,EVENT)} ${onAct('drop',stkDropZone,EVENT,String(z))}><div class="stk-zone-head">${name}</div>${list.map(row).join('')||'<div class="stk-zone-empty">Drop here</div>'}</div>`;
 const W=pg.w*STK_PX,H=pg.h*STK_PX;
 const hits=stkHitsHTML(pg,tpl,s),fit=stkFitHTML(pg);
 const samples=list.length?`<select data-stk-sample aria-label="Sample" ${onAct('change',stkBSample,EL_VALUE)}>${list.map(x=>`<option value="${esc(x.key)}" ${x.key===key?'selected':''}>${esc(x.label)}</option>`).join('')}</select>`:'<span class="mut">Demo glass</span>';
 return `<div class="stk-builder" data-stk-builder>
  <div class="stk-head">
   ${s.print?'':`<div class="stk-ctl"><span class="ncr-label">STICKER</span>${seg(STK_TYPES,s.type,stkBType,dirtyType)}</div>
   <div class="stk-ctl"><span class="ncr-label">SIZE</span>${seg(STK_SIZES,s.size,stkBSizeKey,dirtySize)}</div>`}
   <div class="stk-ctl"><span class="ncr-label">ORIENTATION</span>${seg([{k:'portrait',label:'Portrait'},{k:'landscape',label:'Landscape'}],tpl.orient,stkBOrient)}</div>
   <div class="stk-ctl"><span class="ncr-label">LAYOUT</span><div class="stk-seg">${[['auto','Automatic'],['free','Free layout']].map(([k,label])=>`<button type="button" class="${(tpl.layout||'auto')===k?'on':''}" data-stk-layout="${k}" ${onAct('click',stkBLayout,String(k))}>${label}</button>`).join('')}</div></div>
   <div class="stk-ctl stk-sample"><span class="ncr-label">SAMPLE</span>${samples}</div>
  </div>
  <div class="stk-edit-tools"><button type="button" data-stk-undo ${dr.undo.length?'':'disabled'} ${onAct('click',stkBUndo)}>↶ Undo</button><button type="button" data-stk-redo ${dr.redo.length?'':'disabled'} ${onAct('click',stkBRedo)}>↷ Redo</button>${free?'<span class="mut">Drag blocks or resize their frames. Text sizes use pt.</span>':''}</div>
  <div class="stk-grid">
   <div class="stk-side">${zone('TOP',usable.filter(b=>b.at!=='bottom'),'top')}${zone('BOTTOM',usable.filter(b=>b.at==='bottom'),'bottom')}
    <div class="stk-add"><button type="button" data-stk-add="text" ${onAct('click',stkBAdd,'text')}>+ Custom text</button>${fieldSelect('data-stk-add-field',stkBAddField)}<button type="button" data-stk-add="divider" ${onAct('click',stkBAdd,'divider')}>+ Divider</button></div></div>
   <div class="stk-preview"><div class="stk-paper${free?' stk-free-paper':''}" data-stk-paper data-stk-width="${pg.w}" data-stk-height="${pg.h}" ${onAct('pointermove',stkPointerMove,EVENT)} ${onAct('pointerup',stkPointerEnd,EVENT,false)} ${onAct('pointercancel',stkPointerEnd,EVENT,true)} style="width:${W.toFixed(0)}px;max-width:100%;aspect-ratio:${pg.w}/${pg.h}">${stkPageSVG(pg,'100%','100%')}${hits}</div><div class="stk-fit" data-stk-fit-wrap>${fit}</div></div>
  </div>
  ${s.print?`<div class="stk-foot"><button type="button" data-stk-reset ${onAct('click',stkBReset)}>Reset to template</button><span class="sp"></span><button type="button" ${onAct('click',stkPrintEditCancel)}>Cancel</button><button type="button" data-stk-save-template ${onAct('click',stkPrintEditSave)}>Save as template</button><button type="button" class="pri" data-stk-done ${onAct('click',stkPrintEditDone)}>Done</button></div>`
  :`<div class="stk-foot"><button type="button" data-stk-reset ${onAct('click',stkBReset)}>Reset to base</button><span class="sp"></span>${dr.dirty?'<span class="stk-dirty" data-stk-dirty>Unsaved changes</span>':s.notice?`<span class="stk-saved">${esc(s.notice)}</span>`:''}<button type="button" class="pri" data-stk-save ${dr.dirty?'':'disabled'} ${onAct('click',stkBSave)}>Save template</button></div>`}
 </div>`;
}
