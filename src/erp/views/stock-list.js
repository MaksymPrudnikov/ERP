/* =====================================================================
   views/stock-list  ·  stock-1.0
   Optimization → Stock: журнал стёкол, забуканных в сток из раскроя.
   IN : DB.stockOffcut (erp/production/stock-offcuts)
   OUT: экран списка, печать стикера, возврат в отход

   Владелец, 20 сентября 2026: остатки как «бесплатные листы» в раскрое —
   «идея хорошая, но не рабочая пока на производстве, потом к ней придём;
   сейчас пусть будет учёт тех стёкол, которые попали в сток, не только
   стикеры». Поэтому здесь только учёт: что лежит, какого размера, откуда,
   когда и стикер. Ничего сам не двигает.
   ===================================================================== */
let stockShowOff=false,stockInfo=null;
function stockUiShowOff(on){stockShowOff=!!on;render();}
function stockUiPrint(id){if(typeof stkPrintStock==='function')stkPrintStock([id]);}
function stockUiDrop(id){
 const r=stockOffcutFind(id);if(!r)return;
 if(!confirm('Put '+id+' back to waste? The sticker on the rack becomes invalid.'))return;
 const out=stockOffcutDrop(id);cutNotice=out.error||'';render();
}
/* Куда кусок уже обещан: отмечен в батче (picked) или уже лежит в его
   раскрое (laid). Физически он один — второй батч его не увидит. */
function stockUiWhere(id){return stockUiWhereMap().get(id)||null;}
/* Один проход по раскроям на отрисовку: искали заново для каждого куска (1246 кусков × 1171 раскрой — 0,33 с, процессор ×2,
   18.12.2026). Первый раскрой по порядку; в одном раскрое лежащий важнее отмеченного. */
function stockUiWhereMap(){
 return readMemo('stockUiWhere',[DB.cutPlan],()=>{
  const m=new Map(),put=(id,batch,laid)=>{if(!m.has(id))m.set(id,{batch,laid});};
  (DB.cutPlan||[]).forEach(p=>{
   if(!p)return;
   if(!p.reset)(p.groups||[]).forEach(g=>g.sheets.forEach(s=>{if(s.size)put(s.size.key,p.batch,true);}));
   Object.keys(p.sheetPick||{}).forEach(glass=>((p.sheetPick[glass]||{}).sizes||[]).forEach(r=>{if(r&&r.off===false)put(r.key,p.batch,false);}));
  });
  return m;
 });
}
/* Открытые батчи с тем же стеклом, где рез ещё не начат. */
function stockUiBatches(rec){
 return (DB.glassBatch||[]).filter(b=>{
  /* Батч, из которого кусок вырезан, — не предлагаем: пока его не порежут,
     куска физически нет. */
  if(b.number===rec.batch)return false;
  const live=b.items.filter(i=>!i.releasedAt);
  if(!live.length||live.some(i=>i.cutStartedAt))return false;
  return cutPieces(b,cutSettingsOf(b.number)).some(p=>!p.off&&p.glass===rec.glass&&(!rec.mm||!p.mm||p.mm===rec.mm));
 }).map(b=>({number:b.number,pieces:cutPieces(b,cutSettingsOf(b.number)).filter(p=>!p.off).length}))
  .sort((a,b)=>b.number.localeCompare(a.number));
}
/* Выбрать кусок для батча прямо со стеллажа: отметка встаёт в его таблице
   SHEETS, дальше человек жмёт Build. «Я могу выбрать стоковый лист для
   какого-то из батчей?» (владелец, 20 сентября 2026). */
function stockUiUse(id,number){
 const rec=stockOffcutFind(id);if(!rec)return;
 /* Собранный раскрой не сбрасывается: кусок встаёт отмеченным, его берёт
    Build the rest (владелец, 18.11.2026). */
 const plan=cutPlanFor(number),built=!!(plan&&!plan.reset);
 const r=cutSetStock(number,rec.glass,id,'off',false);
 cutNotice=r.error||'';stockInfo=r.error?null:{id,batch:number,used:true,rest:built};render();
}
function stockUiRelease(id,number){
 const rec=stockOffcutFind(id);if(!rec)return;
 if(!confirm('Take '+id+' out of '+number+'?'))return;
 /* Кусок только отмечен — снять без Reset; лежит в раскрое — Reset. */
 const plan=cutPlanFor(number),w=stockUiWhere(id);
 if(plan&&!plan.reset&&w&&w.laid)cutPlanReset(number);
 const r=cutSetStock(number,rec.glass,id,'off',true);
 cutNotice=r.error||'';stockInfo=r.error?null:{id,batch:number,used:false};render();
}
function stockUiUseMenu(e,id){
 e.preventDefault();e.stopPropagation();cutUiMenuClose();
 const rec=stockOffcutFind(id);if(!rec)return;
 const rows=[],act=cutMenuAct(rows),list=stockUiBatches(rec);
 rows.push(`<div class="cut-menu-head">${esc(id)} · ${esc(frac16(rec.w))} × ${esc(frac16(rec.h))}″</div>`);
 if(!list.length)rows.push('<div class="cut-menu-sub">No open batch with this glass</div>');
 list.slice(0,8).forEach(x=>act('Use in '+x.number+' · '+x.pieces+' glass','',()=>stockUiUse(id,x.number),'data-stock-use="'+esc(x.number)+'"'));
 const r=e.currentTarget.getBoundingClientRect();cutUiMenuShow(rows,r.left,r.bottom+4);
}
function stockUiOpenBatch(number){stockInfo=null;optimizationSetTab('production');glassBatchOpen(number);glassBatchDetailTab='optimization';render();}
/* Действия над отмеченным куском — над таблицей, как в Sales (владелец, 03.11.2026). */
let stockSel='';
function stockUiSelect(id,on){stockSel=on?id:'';render();}
function stockUiContext(e,id){
 e.preventDefault();e.stopPropagation();stockSel=id;render();
 const rec=stockOffcutFind(id);if(!rec)return;
 const rows=[],act=cutMenuAct(rows),w=rec.status==='stock'?stockUiWhere(id):null;
 if(w){act('Open '+w.batch,'',()=>stockUiOpenBatch(w.batch));act('Release','',()=>stockUiRelease(id,w.batch));}
 else if(rec.status==='stock'){stockUiBatches(rec).slice(0,8).forEach(x=>act('Use in '+x.number+' · '+x.pieces+' glass','',()=>stockUiUse(id,x.number)));act('Sticker','',()=>stockUiPrint(id));act('Back to waste','',()=>stockUiDrop(id));}
 if(rows.length)cutUiMenuShow(rows,e.clientX,e.clientY);
}
function stockUiBar(rows){
 const r=rows.find(x=>x.id===stockSel),w=r&&r.status==='stock'?stockUiWhere(r.id):null,id=r?String(r.id):'';
 const b=(attr,label,fn,on,cls)=>`<button type="button" class="sl-quiet${cls?' '+cls:''}" ${attr} ${on?'':'disabled'} ${fn?onAct('click',...fn):''}>${label}</button>`;
 return b('data-stock-open',w?'Open '+esc(w.batch):'Open batch',w?[stockUiOpenBatch,String(w.batch)]:null,!!w)+b('data-stock-release','Release',w?[stockUiRelease,id,String(w.batch)]:null,!!w)
  +b('data-stock-use-menu','Use in batch ▾',[stockUiUseMenu,EVENT,id],!!r&&r.status==='stock'&&!w)+b('data-stock-print','Sticker',[stockUiPrint,id],!!r&&r.status==='stock'&&!w)
  +b('data-stock-drop','Back to waste',[stockUiDrop,id],!!r&&r.status==='stock'&&!w,'sl-delete-quiet');
}
function stockListColumns(){return [{k:'id',label:'Stock',type:'text'},{k:'glass',label:'Glass',type:'list'},{k:'mm',label:'Thickness',type:'list'},{k:'size',label:'Size',type:'text'},{k:'area',label:'ft²',type:'number',sum:true,digits:2},{k:'from',label:'From',type:'text'},{k:'booked',label:'Booked',type:'date'},{k:'status',label:'Status',type:'list'}].map(c=>Object.assign({def:true},c));}
function viewStockList(){
 const rows=stockOffcutRows(),live=rows.filter(r=>r.status==='stock'),off=rows.filter(r=>r.status!=='stock');
 const shown=stockShowOff?rows:live;
 /* Список вида Sales: Columns, фильтры, ширина и порядок, итог (этап 6). */
 const where=r=>r.status!=='stock'?'Back to waste':(w=>w?(w.laid?'In ':'Picked for ')+w.batch:'On the rack')(stockUiWhere(r.id));
 const infos=shown.map(r=>({o:{id:r.id},r,memo:{id:r.id,glass:r.glass,mm:r.mm?r.mm+' mm':'',size:frac16(r.w)+' × '+frac16(r.h)+'″',area:r.area,from:r.batch+(r.sheet?' · sheet '+r.sheet:''),booked:finLocalDate(r.at),status:where(r)}})),list=salesListRows(infos);
 const cell=(i,c)=>{const r=i.r,v=i.memo[c.k];switch(c.k){
  case 'id':return `<td><span class="pill ${r.status==='stock'?'ok':''}">${esc(v)}</span></td>`;
  case 'size':return `<td class="nowrap"><b>${esc(v)}</b></td>`;
  case 'booked':return `<td>${esc(salesShortDate(r.at))}</td>`;
  case 'status':return `<td>${r.status!=='stock'?'<span class="mut">Back to waste</span>':(w=>w?`<span class="pill" data-stock-in>${w.laid?'In':'Picked for'} ${esc(w.batch)}</span>`:'<span class="mut">On the rack</span>')(stockUiWhere(r.id))}</td>`;
  default:return `<td${c.type==='number'?' class="n"':''}>${v===''||v==null?'<span class="mut">—</span>':esc(String(v))}</td>`;}};
 const row=i=>{const r=i.r;return {attrs:` data-stock-row="${esc(r.id)}" class="${r.status==='stock'?'':'off'}${stockSel===r.id?' oq-selected':''}" ${onAct('contextmenu',stockUiContext,EVENT,String(r.id??''))}`,first:`<td class="sl-check"><input type="checkbox" data-stock-check aria-label="Select ${esc(r.id)}" ${stockSel===r.id?'checked':''} ${onAct('change',stockUiSelect,String(r.id??''),EL_CHECKED)}></td>`};};
 const table=salesListTableHTML({infos,rows:list,cell,row,part:'.optimization-queue .sl-table',noun:r=>r.length+' offcut'+(r.length===1?'':'s'),empty:shown.length?'Nothing matches the filters.':'<span data-stock-empty>Nothing in stock yet. Offcuts get here from a batch layout: right-click an offcut → To stock.</span>'});
 return `<section class="optimization-queue">
  <div class="card oq-card sales-list-card sl-foot-pin"><div class="oq-toolbar sales-toolbar">${stockUiBar(shown)}<b class="oq-sel" data-stock-total title="Offcuts booked from cut layouts. To cut one, tick its S-… row in the batch layout: Reset → SHEETS → Build.">${live.length} in stock · ${stockOffcutTotal()} ft\u00b2</b><span class="sales-toolbar-sp"></span>
   ${off.length?`<label class="chk"><input type="checkbox" data-stock-show-off ${stockShowOff?'checked':''} ${onAct('change',stockUiShowOff,EL_CHECKED)}> Show ${off.length} back to waste</label>`:''}</div>
   ${glassBatchTabs()}
   ${cutNotice?`<div class="ncr-error" role="alert" data-stock-error>${esc(cutNotice)}</div>`:''}
   ${stockInfo?`<div class="cut-info" data-stock-info>${esc(stockInfo.id)} ${stockInfo.used?'→':'✕'} ${esc(stockInfo.batch)}${stockInfo.used?(stockInfo.rest?' · press Build the rest there':' · press Build there'):''}
    <button type="button" class="gb-link" data-stock-info-open ${onAct('click',stockUiOpenBatch,String(stockInfo.batch??''))}>Open ${esc(stockInfo.batch)}</button></div>`:''}
   ${table}
  </div>${typeof stkDialogHTML==='function'?stkDialogHTML():''}</section>`;
}
