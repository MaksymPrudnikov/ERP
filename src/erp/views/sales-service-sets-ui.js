/* =====================================================================
   erp/views/sales-service-sets-ui · service-set-v1
   Экран наборов кромки заказа (Edgework Sets) и Effective Production строки.
   Решения по данным — в erp/sales/service-sets.js.
   IN : открытый заказ (soEdit), наборы и снимки erp/sales/service-sets
   OUT: salesOrderLines, salesOrderScreenColumns, salesLineAppend — таблица строк
        заказа с наборами кромки
   ===================================================================== */

let soServiceSetOpen=false,soServiceSetEditingId=null,soServiceSetDraft=null;
/* Начатая форма: новая версия ERP не перезагружает вкладку сама (erp/storage). */
(window.STORAGE_UNSAVED=window.STORAGE_UNSAVED||[]).push(()=>!!soServiceSetDraft);
let soEdgeworkLineId=null,soServiceFilter='all',soBulkServiceSetId='',soBulkServicePolicy='keep',soServiceBulkPreview=null;

/* Ярлык берётся из общей карты: это была третья копия перечисления, и на
   лами-операциях она бы отдала полное английское имя вместо короткого кода. */
function salesServiceShort(type){return shapeEdgeOpShort(type);}
function salesServiceOpsText(ops){var a=salesServiceOps(ops);return a.length?a.map(function(o){return o.type==='Mitering'?(o.angle||45)+'° '+((o.side||'back')==='front'?'Front':'Back')+' Mitre':o.type==='Beveling'?'Bevel '+(o.width||'1')+'″ ('+((o.side||'front')==='back'?'Back':'Front')+')':salesServiceShort(o.type);}).join(' + '):'None';}

function salesServiceFilteredEntries(){
  if(!soDraft)return [];
  return soDraft.lines.map(function(line,index){return {line:line,index:index};}).filter(function(entry){
    var line=entry.line;
    if(soServiceFilter==='hold')return !!line.onHold;
    if(soServiceFilter==='unset')return !line.serviceSetId;
    if(soServiceFilter==='attention')return salesLineNeedsServiceAttention(line);
    if(soServiceFilter==='override')return salesHasLineEdgeOverrides(line);
    if(soServiceFilter==='dxf'){var s=salesShapeByRef(line.shapeRef);return !!(s&&shapeIsDxfSource(s));}
    return true;
  });
}
function salesServiceFilterCount(key){var old=soServiceFilter;soServiceFilter=key;var n=salesServiceFilteredEntries().length;soServiceFilter=old;return n;}
function salesServiceVisibleSelected(){var ids=new Set(salesServiceFilteredEntries().map(function(x){return x.line.id;}));return (soDraft&&soDraft.lines||[]).filter(function(line){return soSelectedLines.has(line.id)&&ids.has(line.id);});}
function salesServiceAvailableFilters(){
  return [['hold','On Hold'],['unset','No set'],['attention','Needs attention'],['override','Has overrides'],['dxf','DXF']].map(function(d){return {key:d[0],label:d[1],count:salesServiceFilterCount(d[0])};}).filter(function(d){return d.count>0;});
}
function salesNormalizeVisibleServiceFilter(){var a=salesServiceAvailableFilters();if(soServiceFilter!=='all'&&!a.some(function(d){return d.key===soServiceFilter;}))soServiceFilter='all';}
function salesSetServiceFilter(key){var a=salesServiceAvailableFilters();soServiceFilter=key==='all'||a.some(function(d){return d.key===key;})?key:'all';soServiceBulkPreview=null;soShiftAnchor=null;render();}
function salesServiceFiltersHtml(){
  salesNormalizeVisibleServiceFilter();var a=salesServiceAvailableFilters();if(!a.length)return '';
  return `<div class='ss-filters'><button class='ss-filter ${soServiceFilter==='all'?'on':''}' ${onAct('click',salesSetServiceFilter,'all')}>All <span>${salesServiceFilterCount('all')}</span></button>${a.map(function(d){return `<button class='ss-filter ${soServiceFilter===d.key?'on':''} ${d.key==='attention'?'attn':''}' ${onAct('click',salesSetServiceFilter,String(d.key))}>${esc(d.label)} <span>${d.count}</span></button>`;}).join('')}</div>`;
}

/* ---------- Makeup по номерам строк (пункт 13) ----------
   Вариант 1 владельца (30.10.2026): полоса «Makeup · Lines [2] to [16] →
   [B] · Apply» всегда над строками заказа. Номера — колонка #, границы
   включены; верный диапазон заменяет прежние галочки (и строки, скрытые
   фильтром, — их число видно). Shift+клик по флажку — то же намерение
   (выбрать или снять), что у последнего обычного клика, на всех видимых
   строках между. Makeup меняется только по Apply: строки в батче не
   меняются и показаны; Apply заказ не сохраняет — Save, как обычно.
   Выбор, поля и итог — только на экране, в заказ не пишутся. */
let soRangeFrom='',soRangeTo='',soRangeSig='',soBulkMakeupId='',soShiftAnchor=null,soShiftOn=true,soBulkNote=null,soBulkOwner=null;
function salesLinesSig(){return soDraft?soDraft.lines.map(function(l){return l.id;}).join(','):'';}
function salesRangeClear(){soRangeFrom='';soRangeTo='';soRangeSig='';}
/* Пусто — диапазона нет; неверно — {error}; иначе {from,to}. Ничего не исправляется молча. */
function salesRangeParse(){
  var a=String(soRangeFrom).trim(),b=String(soRangeTo).trim(),n=soDraft?soDraft.lines.length:0;
  if(!a&&!b)return null;
  if(!/^\d+$/.test(a)||!/^\d+$/.test(b)||+a<1||+b>n||+a>+b)return {error:'Use lines 1–'+n};
  return {from:+a,to:+b};
}
/* Поля показывают выбор, только если это один сплошной ряд номеров. */
function salesRangeFromSelection(){
  var at=[];soDraft.lines.forEach(function(l,i){if(soSelectedLines.has(l.id))at.push(i+1);});
  if(at.length&&at[at.length-1]-at[0]+1===at.length){soRangeFrom=String(at[0]);soRangeTo=String(at[at.length-1]);soRangeSig=salesLinesSig();}else salesRangeClear();
}
/* Действия строки заказа и полосы Bulk (core/actions). Поле строки пишет прямо
   в черновик: i — номер строки, k — имя поля; …Render — ещё и перерисовать.
   Qty — целое от 1, не больше max (уже раскроенное: только меньше). */
function salesLineSet(i,k,v){soDraft.lines[i][k]=v;}
function salesLineSetRender(i,k,v){soDraft.lines[i][k]=v;render();}
function salesLineQtyInput(i,v,max){const n=salesPositiveInt(v,1);soDraft.lines[i].qty=max?Math.min(max,n):n;}
function salesRangeKey(ev){if(ev.key==='Enter')salesBulkApply();}
function salesBulkPreviewClose(){soServiceBulkPreview=null;render();}
function salesBulkSetPick(v){soBulkServiceSetId=v;soServiceBulkPreview=null;render();}
function salesBulkPolicyPick(v){soBulkServicePolicy=v;soServiceBulkPreview=null;render();}
function salesBulkAddService(){salesOpenOrderServices();salesExtraFormOpen('order');}
function salesRangeInput(which,value){
  if(which==='from')soRangeFrom=value;else soRangeTo=value;soBulkNote=null;soShiftAnchor=null;
  var r=salesRangeParse();
  if(r&&!r.error){soSelectedLines=new Set(soDraft.lines.slice(r.from-1,r.to).map(function(l){return l.id;}));soRangeSig=salesLinesSig();soServiceBulkPreview=null;}
  salesBulkSync(which);
}
function salesBulkPickMakeup(id){soBulkMakeupId=id;soBulkNote=null;salesBulkSync();}
function salesMakeupApplyLocked(){return !soDraft||salesOrderReadOnly(soDraft)||typeof salesSaveJob!=='undefined'&&!!salesSaveJob;}
function salesBulkPicked(){return soDraft?soDraft.lines.filter(function(l){return soSelectedLines.has(l.id);}):[];}
/* Кнопка Apply и счётчик: сколько выбрано, сколько в батче, сколько скрыто фильтром. */
function salesBulkLiveHTML(){
  var r=salesRangeParse(),picked=salesBulkPicked(),locked=picked.filter(salesLineLocked).length,shown=new Set(salesServiceFilteredEntries().map(function(x){return x.line.id;})),hidden=picked.filter(function(l){return !shown.has(l.id);}).length;
  var why=salesMakeupApplyLocked()?'Saving…':r&&r.error?r.error:!picked.length?'Choose lines':!soBulkMakeupId?'Choose Makeup':'';
  var note=soBulkNote?`<span class='mk-applied' data-mk-note>${soBulkNote.ok?'✓ Applied '+esc(soBulkNote.code)+' to '+soBulkNote.ok+' line'+(soBulkNote.ok===1?'':'s'):'Not applied'}${soBulkNote.locked.length?' · '+soBulkNote.locked.length+' locked (line'+(soBulkNote.locked.length===1?' ':'s ')+soBulkNote.locked.join(', ')+')':''}</span>`:'';
  var count=r&&r.error?`<span class='mk-error' data-mk-error>${esc(r.error)}</span>`:`<span class='mk-count' data-mk-count><b>${picked.length} selected</b>${locked?` · <span class='mk-warn'>${locked} locked</span>`:''}${hidden?` · ${hidden} hidden by filter`:''}</span>`;
  if(soDraft&&soDraft.makeups.length<2)return count;
  return `<button type='button' class='pri sm' data-mk-apply ${why?'disabled':''} title='${esc(why||'Apply Makeup')}' ${onAct('click',salesBulkApply)}>Apply</button>${note||count}`;
}
/* Без перерисовки: курсор остаётся в поле номера (typing — поле, в котором
   печатают). Перерисовка — только если появляется или уходит полоса Edgework. */
function salesBulkSync(typing){
  var bar=document.querySelector('[data-mk-bar]');
  if(!!document.querySelector('.sales-lines-block .ss-bulk')!==salesServiceVisibleSelected().length>0&&(typing||!salesLinesBarsRefresh())){
    var f=typing&&document.querySelector('[data-mk-field="'+typing+'"]'),key=f&&typing,pos=f&&f.selectionStart;render();
    if(key)requestAnimationFrame(function(){var e=document.querySelector('[data-mk-field="'+key+'"]');if(e){e.focus();try{e.setSelectionRange(pos,pos);}catch(x){}}});
    return;
  }
  bar=document.querySelector('[data-mk-bar]');
  document.querySelectorAll('.sales-lines-table tr[data-metrics-line-id]').forEach(function(tr){var on=soSelectedLines.has(tr.dataset.metricsLineId),cb=tr.querySelector('td.line-check input');tr.toggleAttribute('data-picked',on);if(cb)cb.checked=on;});
  var all=document.querySelector('.sales-lines-table thead .line-check input'),visible=salesServiceFilteredEntries();if(all)all.checked=visible.length>0&&visible.every(function(x){return soSelectedLines.has(x.line.id);});
  if(!bar)return;
  ['from','to'].forEach(function(k){var e=bar.querySelector('[data-mk-field="'+k+'"]'),v=k==='from'?soRangeFrom:soRangeTo;if(e&&k!==typing&&e.value!==v)e.value=v;});
  bar.querySelector('[data-mk-live]').innerHTML=salesBulkLiveHTML();
}
salesRefreshBulkBar=salesBulkSync;
/* Флажок строки: обычный клик — эта строка и намерение; Shift — то же
   намерение на видимых строках от прежней до этой. */
function salesLineCheck(e,id){
  var on=!!(e&&e.target&&e.target.checked),ids=salesServiceFilteredEntries().map(function(x){return x.line.id;});
  if(e&&e.shiftKey&&soShiftAnchor&&soShiftAnchor!==id&&ids.indexOf(soShiftAnchor)>=0&&ids.indexOf(id)>=0){
    var a=ids.indexOf(soShiftAnchor),b=ids.indexOf(id);ids.slice(Math.min(a,b),Math.max(a,b)+1).forEach(function(x){if(soShiftOn)soSelectedLines.add(x);else soSelectedLines.delete(x);});
  }else{if(on)soSelectedLines.add(id);else soSelectedLines.delete(id);soShiftAnchor=id;soShiftOn=on;}
  salesRangeFromSelection();soServiceBulkPreview=null;soBulkNote=null;salesBulkSync();
}
/* Shift+клик по самой строке или по её номеру # — как по флажку (владелец,
   30.10.2026: «шифт клик по полосе (линии)»). В поле ввода Shift+клик
   остаётся полю (выделение текста); кнопки строки при Shift не срабатывают —
   строка выделяется (Shift по × не удалит строку). Слушатель — один на
   документ: render() пересоздаёт таблицу. Ячейки строки в батче inert —
   клик по ним приходит таблице, строку находим по высоте клика. */
function salesLineRowShift(ev){
  var t=ev.shiftKey&&soDraft&&ev.target&&ev.target.closest?ev.target:null,tr=t&&t.closest('.sales-lines-table tbody tr[data-metrics-line-id]');
  if(!tr&&t&&t.matches('.sales-lines-table'))tr=[...t.querySelectorAll('tbody tr[data-metrics-line-id]')].find(function(r){var b=r.getBoundingClientRect();return ev.clientY>=b.top&&ev.clientY<b.bottom;});
  if(!tr||t.closest('input,select,textarea,[contenteditable="true"]'))return;
  ev.preventDefault();ev.stopPropagation();
  if(ev.type!=='click')return;
  var id=tr.dataset.metricsLineId;salesLineCheck({shiftKey:true,target:{checked:!soSelectedLines.has(id)}},id);
}
if(typeof document!=='undefined'&&document.addEventListener){document.addEventListener('click',salesLineRowShift,true);document.addEventListener('mousedown',salesLineRowShift,true);}
salesToggleLine=function(id,on){if(on)soSelectedLines.add(id);else soSelectedLines.delete(id);salesRangeFromSelection();soServiceBulkPreview=null;soBulkNote=null;render();};
salesToggleAllLines=function(on){salesServiceFilteredEntries().forEach(function(x){if(on)soSelectedLines.add(x.line.id);else soSelectedLines.delete(x.line.id);});if(!soSelectedLines.size)soShiftAnchor=null;salesRangeFromSelection();soServiceBulkPreview=null;soBulkNote=null;render();};
function salesBulkClear(){soSelectedLines=new Set();soShiftAnchor=null;salesRangeClear();soServiceBulkPreview=null;soBulkNote=null;render();}
/* Apply: выбранный Makeup — выбранным строкам; в батче — пропуск с номерами. */
salesAssignSelected=function(makeupId){
  var m=makeupId&&salesMakeupById(soDraft,makeupId),r=salesRangeParse();if(!m||salesMakeupApplyLocked()||r&&r.error)return null;
  var picked=[];soDraft.lines.forEach(function(l,i){if(soSelectedLines.has(l.id))picked.push({l:l,n:i+1});});if(!picked.length)return null;
  var ok=picked.filter(function(x){return !salesLineLocked(x.l);});ok.forEach(function(x){x.l.makeupId=m.id;});
  soBulkNote={code:m.code,ok:ok.length,locked:picked.filter(function(x){return salesLineLocked(x.l);}).map(function(x){return x.n;})};soServiceBulkPreview=null;render();return soBulkNote;
};
function salesBulkApply(){return salesAssignSelected(soBulkMakeupId);}
function salesMakeupGlassText(m){
  return (m.panes||[]).map(function(p){var n=function(id){var g=glassProductById(id);return g?glassShortName(g):'?';};return p.category==='laminated'?salesLamSides(p).map(function(k){return n(p.laminated[k]&&p.laminated[k].glassProductId);}).join('+'):n(p.glassProductId);}).join(' / ');
}
function salesMakeupBarHTML(){
  if(!soDraft||!soDraft.lines.length||salesOrderReadOnly(soDraft))return '';
  /* Другой заказ (открыли, Copy, новый) — всё временное заново; строки
     удалили или переставили — номера устарели, диапазон вводят снова. */
  if(soBulkOwner!==soDraft.id){soBulkOwner=soDraft.id;salesRangeClear();soBulkMakeupId='';soShiftAnchor=null;soBulkNote=null;}
  var ids=new Set(soDraft.lines.map(function(l){return l.id;}));soSelectedLines=new Set([...soSelectedLines].filter(function(id){return ids.has(id);}));
  if(soRangeSig&&soRangeSig!==salesLinesSig()){salesRangeClear();soBulkNote=null;}
  if(soBulkMakeupId&&!salesMakeupById(soDraft,soBulkMakeupId))soBulkMakeupId='';
  /* Один Makeup — менять не на что (владелец, 30.10.2026: «какой смысл от
     окна Makeup, если сейчас только 1 мейкап, она ещё и визуально большая»):
     полосы нет; выбрали строки — узкая полоса с числом и Edgework. */
  if(soDraft.makeups.length<2)return salesServiceVisibleSelected().length?`<div class='mk-bar mk-bar-one' data-mk-bar><span class='mk-live' data-mk-live>${salesBulkLiveHTML()}</span><span class='mk-grow'></span>${salesBulkServiceControls()}</div>${salesServiceBulkPreviewHtml()}`:'';
  var n=soDraft.lines.length,field=function(k,v,ph){return `<input class='mk-num' data-mk-field='${k}' inputmode='numeric' value='${esc(v)}' placeholder='${ph}' aria-label='${k==='from'?'From line':'To line'}' ${onAct('input',salesRangeInput,String(k),EL_VALUE)} ${onAct('keydown',salesRangeKey,EVENT)}>`;};
  return `<div class='mk-bar' data-mk-bar><b class='mk-title'>Makeup</b><span>Lines</span>${field('from',soRangeFrom,'1')}<span>to</span>${field('to',soRangeTo,String(n))}<span class='mk-arrow'>→</span><select class='mk-sel' data-mk-makeup aria-label='Makeup' ${onAct('change',salesBulkPickMakeup,EL_VALUE)}><option value=''>—</option>${soDraft.makeups.map(function(m){return `<option value='${esc(m.id)}' ${soBulkMakeupId===m.id?'selected':''}>${esc(m.code)}${salesMakeupGlassText(m)?' · '+esc(salesMakeupGlassText(m)):''}</option>`;}).join('')}</select><span class='mk-live' data-mk-live>${salesBulkLiveHTML()}</span><span class='mk-grow'></span>${salesBulkServiceControls()}</div>${salesServiceBulkPreviewHtml()}`;
}

/* Ссылки на набор у строки больше нет — бейдж показывает, ОТКУДА пришла
   кромка: от формы или базовая от стекла. Клик открывает разбор по кромкам. */
function salesSetBadge(line){
  var shape=salesLineGeometryShape(line),status=salesLineServiceStatus(line),attention=salesLineNeedsServiceAttention(line),state=attention?' issue':'';
  if(!shape)return `<button type='button' class='ss-badge issue' title='${esc(status.label)} · click for details' ${onAct('click',salesOpenLineEdgework,String(line.id??''))}>!</button>`;
  var own=salesShapePhysicalEdges(shape).some(function(edge){return salesShapeOpsForPhysicalEdge(shape,edge).length>0;});
  if(own)return `<button type='button' class='ss-badge override${state}' title='${esc(attention?status.label+' · click for details':'Edgework is set on the Shape of this line')}' ${onAct('click',salesOpenLineEdgework,String(line.id??''))}>Shape</button>`;
  var kind=salesLineBaseEdgeworkKind(line);
  var source=salesShapeIsLineRect(shape)?'Rectangle has no saved Shape edgework. This is the glass default: ':'Base edgework from the glass of this Makeup: ';
  return `<button type='button' class='ss-badge${state}' title='${esc(attention?status.label+' · click for details':source+glassBaseEdgeworkLabel(kind))}' ${onAct('click',salesOpenLineEdgework,String(line.id??''))}>${esc(kind==='polish'?'Polish':kind==='arris'?'Arris':'—')}</button>`;
}

function salesAssignmentWarning(line,set){
  var test=salesServiceClone(line);test.serviceSetId=set.id;var shape=salesLineGeometryShape(test);if(!shape)return 'Needs geometry';
  if(shapeIsDxfSource(shape)&&set.mode==='sides'&&!salesDxfMappingComplete(test,shape))return 'DXF Set will wait for confirmed side mapping';
  if(salesDxfOverrideStale(test,shape))return 'DXF line override belongs to another physical contour';
  if(salesSetHasLamiOps(set)&&!salesLineIsLaminated(line))return 'Lami polishing from the set is skipped: this line has no laminated lite';
  var cut=salesEffectiveCuttingPlan(test,shape,soDraft);return cut.valid?'':cut.reason;
}
function salesPlanServiceAssignment(setId,policy){
  var set=salesServiceSetById(soDraft,setId),rows=salesServiceVisibleSelected();policy=policy||'keep';if(!set||!rows.length)return null;
  var affected=rows.filter(function(l){return !(policy==='empty'&&l.serviceSetId);}),warnings=[],preserved=policy==='keep'?affected.reduce(function(n,l){return n+Object.keys((l.serviceOverrides&&l.serviceOverrides.edges)||{}).length;},0):0,edges=0;
  affected.forEach(function(line){var shape=salesLineGeometryShape(line);edges+=shape?salesShapePhysicalEdges(shape).length:0;var w=salesAssignmentWarning(line,set);if(w)warnings.push({mark:line.mark||line.id,text:w});});
  return {setId:set.id,policy:policy,lineIds:affected.map(function(l){return l.id;}),lineCount:affected.length,edgeCount:edges,preserved:preserved,warnings:warnings};
}
function salesPreviewServiceAssignment(){soServiceBulkPreview=salesPlanServiceAssignment(soBulkServiceSetId,soBulkServicePolicy);if(!soServiceBulkPreview)alert('Select visible rows and choose a Bulk Service Set.');render();}
function salesApplyServiceAssignment(){
  var p=soServiceBulkPreview;if(!p)return;var ids=new Set(p.lineIds);
  var set=salesServiceSetById(soDraft,p.setId);
  soDraft.lines.forEach(function(line){if(!ids.has(line.id)||salesLineLocked(line))return;line.serviceSetId='';salesApplySetOpsToShape(line,set);});
  touch();
  soServiceBulkPreview=null;soSelectedLines=new Set();render();
}
function salesServiceBulkPreviewHtml(){
  var p=soServiceBulkPreview;if(!p)return '';
  return `<div class='ss-preview'><strong>Will change ${p.lineCount} line(s) · ${p.edgeCount} physical edge(s) · ${p.preserved} manual override(s) preserved</strong>${p.warnings.length?`<ul>${p.warnings.map(function(w){return `<li>${esc(w.mark)} — ${esc(w.text)}</li>`;}).join('')}</ul>`:`<div class='mut'>No production warnings detected.</div>`}<div class='ss-preview-actions'><button class='pri sm' ${onAct('click',salesApplyServiceAssignment)}>Apply</button><button class='sm' ${onAct('click',salesBulkPreviewClose)}>Cancel</button></div></div>`;
}
function salesBulkServiceControls(){
  var selected=salesServiceVisibleSelected();if(!selected.length)return '';
  /* Edgework — отдельно от Makeup (пункт 13): те же Bulk Set, Policy, Preview, + Service. */
  return `<span class='ss-bulk mk-edge'><span class='mk-vsep'></span><span class='mk-sub'>Edgework</span><span>Bulk Set</span><select ${onAct('change',salesBulkSetPick,EL_VALUE)}><option value=''>—</option>${(soDraft.serviceSets||[]).map(function(s){return `<option value='${esc(s.id)}' ${soBulkServiceSetId===s.id?'selected':''}>${esc(s.code)} · ${esc(salesServiceSetFormula(s))}</option>`;}).join('')}</select><span>Policy</span><select ${onAct('change',salesBulkPolicyPick,EL_VALUE)}><option value='keep' ${soBulkServicePolicy==='keep'?'selected':''}>Keep overrides</option><option value='overwrite' ${soBulkServicePolicy==='overwrite'?'selected':''}>Overwrite overrides</option><option value='empty' ${soBulkServicePolicy==='empty'?'selected':''}>Only empty</option></select><button class='sm' ${onAct('click',salesPreviewServiceAssignment)}>Preview</button><button class='sm' data-extra-bulk ${onAct('click',salesBulkAddService)}>+ Service</button><button class='sm' ${onAct('click',salesBulkClear)}>Clear</button></span>`;
}

/* Approved Sales line layout: Set column immediately after MU. */
function salesOrderScreenColumns(){
  var metrics=new Set(salesMetricColumnsFor('screen').map(function(c){return c.key;})),base=new Set(SALES_ORDER_BASE_COLUMNS.map(function(c){return c.key;}));
  return salesOrderColumnOrder().filter(function(key){return base.has(key)||metrics.has(key);});
}
function salesOrderColumnHeader(key){
  var metric=SALES_METRIC_COLUMNS.find(function(c){return c.key===key;});
  /* Граница — ширина, сам заголовок — перенос (views/col-widths, как в Sales). */
  if(metric)return `<th class="line-metric" data-metric="${metric.key}" data-cw-key="${metric.key}"><span data-raw data-cw-label>${metric.label}</span>${cwGrip()}</th>`;
  var base=SALES_ORDER_BASE_COLUMNS.find(function(c){return c.key===key;});return `<th data-column="${esc(key)}" data-cw-key="${esc(key)}"><span data-cw-label>${esc(base?base.label:key)}</span>${cwGrip()}</th>`;
}
function salesOrderColumnCell(key,l,i,linked,st){
  var metric=SALES_METRIC_COLUMNS.find(function(c){return c.key===key;});if(metric)return salesMetricCell(l,metric,'screen');
  if(key==='mu')return `<td><select class='line-mu' ${onAct('change',salesLineSetRender,i,'makeupId',EL_VALUE)}>${soDraft.makeups.map(function(m){return `<option value='${esc(m.id)}' ${l.makeupId===m.id?'selected':''}>${esc(m.code)}</option>`;}).join('')}</select>${salesLineLocked(l)?"<span class='line-locked-pill'>Locked</span>":''}</td>`;
  if(key==='set')return `<td class='ss-cell'>${salesSetBadge(l)}</td>`;
  if(key==='qty'){
   /* Строка в батче, стекло не порезано: количество только вниз (salesLineShrinkable). */
   var max=salesLineLocked(l)&&salesLineShrinkableInDraft(l)?((salesRecord(soDraft.id).lines||[]).find(function(x){return x.id===l.id;})||{}).qty:0;
   return `<td><input class='line-qty' type='number' ${onAct('keydown',salesLineTab,i,EVENT)} min='1' step='1' inputmode='numeric'${max?` max='${max}' title='Not cut yet — fewer units only'`:''} value='${esc(l.qty)}' ${onAct('input',salesLineQtyInput,i,EL_VALUE,max)} ${onAct('change',salesLineQtyChange,i)}></td>`;
  }
  if(key==='width')return `<td><input data-so-width class='line-dim' ${onAct('keydown',salesLineTab,i,EVENT)} ${linked?'disabled title="Dimensions come from Shape geometry"':''} value='${esc(salesDimFrom16(l.width16))}' placeholder='34 13/16' ${onAct('change',salesLineDimChange,i,'width',EL)}></td>`;
  if(key==='height')return `<td><input class='line-dim' ${onAct('keydown',salesLineTab,i,EVENT)} ${linked?'disabled title="Dimensions come from Shape geometry"':''} value='${esc(salesDimFrom16(l.height16))}' placeholder='15 5/16' ${onAct('change',salesLineDimChange,i,'height',EL)}></td>`;
  if(key==='mark')return `<td><input class='line-mark' value='${esc(l.mark)}' ${onAct('input',salesLineSet,i,'mark',EL_VALUE)} ${onAct('keydown',salesLineTab,i,EVENT)}></td>`;
  if(key==='shape')return `<td>${salesLineShapeCell(l,i)}</td>`;
  if(key==='services')return `<td class='line-services-cell'>${salesLineServicesSummary(l)}</td>`;
  if(key==='notes')return `<td><input class='line-notes line-notes-compact' value='${esc(l.notes)}' ${onAct('keydown',salesLineTab,i,EVENT)} ${onAct('input',salesLineSet,i,'notes',EL_VALUE)}></td>`;
  return '<td></td>';
}
/* Ячейка знает свою колонку (data-line-col): на телефоне строка — № · MU · Qty ·
   Width · Height · Shape, остальное — по нажатию на № (styles/mobile.css, views/mobile-list). */
function salesLineColTag(html,key){return String(html).replace(/^<td\b/,'<td data-line-col="'+key+'"');}
/* Строка таблицы заказа: и в таблице, и новая внизу (salesLineAppend). */
function salesOrderLineRow(x,columns){
  var l=x.line,i=x.index,linked=!salesLineOwnsDimensions(l),st=salesLineServiceStatus(l);return `<tr data-metrics-line-id="${esc(l.id)}"${soSelectedLines.has(l.id)?' data-picked':''}${salesLineRowAttrs(l)}>${salesLockedCell(l,`<td data-line-col='check' class='line-check'><input type='checkbox' ${soSelectedLines.has(l.id)?'checked':''} ${onAct('click',salesLineCheck,EVENT,String(l.id??''))}></td>`)}${salesLockedCell(l,`<td data-line-col='num' class='mono line-num'>${i+1}${salesLineBadge(l)}</td>`)}${columns.map(function(key){return salesLockedCell(l,salesLineColTag(salesOrderColumnCell(key,l,i,linked,st),key),key);}).join('')}${salesLockedCell(l,`<td data-line-col='delete'><button class='sm dl line-delete' ${onAct('click',salesOrderRemoveLine,i)}>×</button></td>`,'delete')}</tr>${salesLineUnitsRow(l,columns.length+3)}${typeof purSalesLinksHTML==='function'?purSalesLinksHTML(soDraft.id,l,columns.length+3):''}`;
}
/* Полосы над таблицей меняются с выбором и числом строк, сама таблица — нет:
   в заказе на 521 строку перерисовка всех строк стоила 250 мс на первую галочку. */
function salesLinesBarsHTML(){return salesServiceFiltersHtml()+salesMakeupBarHTML();}
function salesLinesBarsRefresh(){
  var slot=document.querySelector('[data-lines-bars]');if(!slot)return false;
  slot.innerHTML=readScope(salesLinesBarsHTML);storageLockButtons();return true;
}
/* Новая строка внизу — на месте. Таблица дорисована не до конца или под
   фильтром — false, и строку покажет обычная перерисовка. */
function salesLineAppend(line){
  var body=document.querySelector('.sales-lines-table>tbody'),columns=salesOrderScreenColumns();
  if(!body||listWindowTail()||soServiceFilter!=='all'||!body.querySelector('tr[data-metrics-line-id]'))return false;
  body.insertAdjacentHTML('beforeend',readScope(function(){return salesOrderLineRow({line:line,index:soDraft.lines.indexOf(line)},columns);}));
  salesLinesBarsRefresh();salesRefreshLineMetrics(line);return true;
}
const SALES_LINE_ROW_PX=45;
function salesOrderLines(){
  var entries=salesServiceFilteredEntries(),visible=entries.map(function(x){return x.line;}),allSelected=visible.length>0&&visible.every(function(l){return soSelectedLines.has(l.id);}),currency=soDraft.currency||'CAD',pricing=salesOrderPricingSummary(),commercial=salesOrderCommercialAdjustments(soDraft),commercialLines=commercial.reduce(function(n,g){return n+g.lines;},0),hasServices=pricing.charges>0||commercial.length>0,columns=salesOrderScreenColumns();
  return `<section class='sales-block sales-lines-block'><div class='sales-lines-head'><div><b>ORDER LINES</b><span>Drag a header to move or resize</span></div><div class='sales-line-tools'>${salesMetricsTools()}<button class='sales-services-order-btn ${hasServices?'has-services':''}${pricing.unpriced?' incomplete':''}' ${onAct('click',salesOpenOrderServices)}><span>Services & prices</span><span class='sales-order-price-summary'><b>${pricing.total.toFixed(2)} ${esc(currency)}</b>${pricing.unpriced?`<small>${pricing.unpriced} no rate</small>`:(commercial.length?`<small>${commercialLines} price adjustment${commercialLines===1?'':'s'}</small>`:'')}</span></button><button class='ss-order-btn' ${onAct('click',salesOpenServiceSets)}>Edgework Sets <span>${(soDraft.serviceSets||[]).length}</span></button><button ${onAct('click',salesExcelOpen)}>Paste Excel</button><button ${onAct('click',salesOrderAddTen)}>+10</button><button class='pri' ${onAct('click',salesOrderAddLine,null,true)}>+ Line</button></div></div><div class='sales-lines-bars' data-lines-bars>${salesLinesBarsHTML()}</div><div class='sales-table-wrap'><table class='sales-lines-table sales-lines-with-services${cwTableClass('lines')}'${cwTableAttrs('lines',columns)}>${cwColgroup('lines',columns)}<thead><tr><th class='line-check'><input type='checkbox' ${allSelected?'checked':''} ${onAct('change',salesToggleAllLines,EL_CHECKED)}></th><th>#</th>${columns.map(salesOrderColumnHeader).join('')}<th></th></tr></thead><tbody>${listWindowBody(entries,function(x){return salesOrderLineRow(x,columns);},columns.length+3,{table:'.sales-lines-table',rowPx:SALES_LINE_ROW_PX})||`<tr><td colspan='${columns.length+3}' class='empty'>No lines in this filter.</td></tr>`}</tbody>${salesOrderLinesFoot(entries.map(function(x){return x.line;}),columns)}</table></div>${salesCommercialOrderSummary()}</section>`;
}

/* ---------- Edgework Set editor ---------- */
function salesOpenServiceSets(id){soServiceSetOpen=true;soEdgeworkLineId=null;if(id)salesSelectServiceSet(id);else if((soDraft.serviceSets||[]).length)salesSelectServiceSet(soDraft.serviceSets[0].id);else salesNewServiceSet();render();}
function salesCloseServiceSets(){soServiceSetOpen=false;soServiceSetEditingId=null;soServiceSetDraft=null;render();}
function salesSelectServiceSet(id){var s=salesServiceSetById(soDraft,id);if(!s)return;soServiceSetEditingId=id;soServiceSetDraft=salesServiceClone(s);render();}
function salesNewServiceSet(){var now=new Date().toISOString();soServiceSetEditingId='new';soServiceSetDraft=salesNormalizeServiceSet({id:salesUid('SVC'),code:salesNextServiceSetCode(soDraft),name:'',mode:'sides',sides:{A:[],B:[],C:[],D:[],other:[]},createdAt:now,updatedAt:now},(soDraft.serviceSets||[]).length);render();}
function salesSetSetField(key,value){if(!soServiceSetDraft)return;if(key==='code')soServiceSetDraft.code=salesString(value).toUpperCase();else soServiceSetDraft[key]=value;}
function salesSetSetMode(mode){if(!soServiceSetDraft)return;soServiceSetDraft.mode=mode==='perimeter'?'perimeter':'sides';render();}
function salesSetBucket(row){return row==='ALL'?soServiceSetDraft.perimeter:soServiceSetDraft.sides[row==='OTHER'?'other':row];}
function salesToggleSetOp(row,type,on){
  if(!soServiceSetDraft)return;var key=row==='OTHER'?'other':row,current=row==='ALL'?soServiceSetDraft.perimeter:soServiceSetDraft.sides[key],list=shapeTogglePrimaryFinish(current,type,on);
  if(row==='ALL')soServiceSetDraft.perimeter=list;else soServiceSetDraft.sides[key]=list;render();
}
function salesSetOpParam(row,type,key,value){
  var bucket=salesSetBucket(row),op=bucket.find(function(o){return o.type===type;});if(!op)return;
  if(type==='Mitering'){if(key==='angle'){var a=salesMiterAngleIn(value);if(a==null){render();return;}op.angle=a;}if(key==='side')op.side=value==='front'?'front':'back';}
  if(type==='Beveling'){if(key==='width'){if(!(inch(value)>0)){alert('Bevel width must be greater than zero.');render();return;}op.width=String(value);}if(key==='side')op.side=value==='back'?'back':'front';}render();
}
function salesValidateSetDraft(){
  if(!soServiceSetDraft)return 'No Service Set draft.';if(!/^[A-Za-z0-9_-]{1,20}$/.test(soServiceSetDraft.code||''))return 'Set code must contain letters, numbers, _ or -.';
  var rows=soServiceSetDraft.mode==='perimeter'?['ALL']:['A','B','C','D','OTHER'];
  for(var i=0;i<rows.length;i++){var v=ShapeModule.validateEdgeOperations(salesSetBucket(rows[i]),rows[i]);if(!v.ok)return v.reason;}
  var dup=(soDraft.serviceSets||[]).find(function(s){return s.code===soServiceSetDraft.code&&s.id!==soServiceSetDraft.id;});if(dup)return 'Another Service Set already uses code '+soServiceSetDraft.code+'.';return '';
}
function salesSaveServiceSet(){
  var error=salesValidateSetDraft();if(error)return alert(error);var now=new Date().toISOString(),draft=salesNormalizeServiceSet(soServiceSetDraft);draft.updatedAt=now;if(!draft.createdAt)draft.createdAt=now;
  if(soServiceSetEditingId==='new'){soDraft.serviceSets.push(draft);soServiceSetEditingId=draft.id;}else{var i=soDraft.serviceSets.findIndex(function(s){return s.id===soServiceSetEditingId;});if(i>=0)soDraft.serviceSets[i]=draft;}
  soServiceSetDraft=salesServiceClone(draft);render();
}
function salesDeleteServiceSet(){
  if(!soServiceSetDraft||soServiceSetEditingId==='new'){salesNewServiceSet();return;}var used=salesServiceSetUsage(soDraft,soServiceSetDraft.id);if(used&&!confirm('This Set is assigned to '+used+' line(s). Delete it and leave those lines needing review?'))return;if(!used&&!confirm('Delete '+soServiceSetDraft.code+'?'))return;
  soDraft.serviceSets=soDraft.serviceSets.filter(function(s){return s.id!==soServiceSetDraft.id;});if(soDraft.serviceSets.length)salesSelectServiceSet(soDraft.serviceSets[0].id);else salesNewServiceSet();render();
}
function salesSetSideDescription(row){return {A:'Left · Height',B:'Bottom · Width',C:'Right · Height',D:'Top · Width',OTHER:'Custom / extra edge',ALL:'All physical edges'}[row]||'';}
function salesSetSideGuide(){
  return `<div class='ss-side-guide'><div class='ss-side-guide-copy'><b>Rectangle side reference</b><span>A and C follow Height. B and D follow Width.</span><small>OTHER is used for custom or extra edges that do not belong to the four rectangle sides.</small></div><div class='ss-side-map' role='img' aria-label='Rectangle side reference: A is left and follows height; B is bottom and follows width; C is right and follows height; D is top and follows width.'><span class='ss-side-map-label top'><b>D</b> Top · Width</span><span class='ss-side-map-label left'><b>A</b> Left · Height</span><span class='ss-side-map-glass'>Finished lite</span><span class='ss-side-map-label right'><b>C</b> Right · Height</span><span class='ss-side-map-label bottom'><b>B</b> Bottom · Width</span></div></div>`;
}
function salesSetMatrixRow(row){
  var ops=salesSetBucket(row);return `<div class='ss-set-row'><div class='ss-set-side'><b>${esc(row)}</b><small>${esc(salesSetSideDescription(row))}</small></div><div class='ss-set-op-list'>${SALES_SERVICE_SET_OPS.map(function(type){var on=ops.some(function(o){return o.type===type;});return `<label class='ss-op ${on?'on':''}'><input type='checkbox' ${on?'checked':''} ${onAct('change',salesToggleSetOp,String(row),String(type),EL_CHECKED)}><span>${esc(salesServiceShort(type))}</span></label>`;}).join('')}</div><span class='ss-set-result'>${esc(salesServiceOpsText(ops))}</span></div>${ops.map(function(op){if(op.type==='Mitering')return `<div class='ss-param-row'><span>${row} · Miter</span><label>Angle${salesMiterAngleField(op.angle,`${onAct('change',salesSetOpParam,String(row),'Mitering','angle',EL_VALUE)}`)}</label><label>Side<select ${onAct('change',salesSetOpParam,String(row),'Mitering','side',EL_VALUE)}><option value='back' ${(op.side||'back')==='back'?'selected':''}>Back</option><option value='front' ${op.side==='front'?'selected':''}>Front</option></select></label></div>`;if(op.type==='Beveling')return `<div class='ss-param-row'><span>${row} · Bevel</span><label>Width<input value='${esc(op.width||'1')}' ${onAct('change',salesSetOpParam,String(row),'Beveling','width',EL_VALUE)}></label><label>Side<select ${onAct('change',salesSetOpParam,String(row),'Beveling','side',EL_VALUE)}><option value='front' ${(op.side||'front')==='front'?'selected':''}>Front</option><option value='back' ${op.side==='back'?'selected':''}>Back</option></select></label></div>`;return '';}).join('')}`;
}
function salesServiceSetsModal(){
  if(!soServiceSetOpen||!soServiceSetDraft)return '';
  return `<div class='sales-service-modal-back' ${onActSelf('click',salesCloseServiceSets)}><div class='sales-service-modal ss-set-modal'><div class='sales-service-modal-head'><div><span>Sales Order ${esc(soDraft.businessNumber||'Draft')}</span><h3>Edgework Sets</h3><small>Reusable bulk edgework recipe inside this order.</small></div><button ${onAct('click',salesCloseServiceSets)}>×</button></div><div class='ss-set-workspace'><aside class='ss-set-list'><button class='pri sm' ${onAct('click',salesNewServiceSet)}>+ New Set</button>${(soDraft.serviceSets||[]).map(function(s){return `<button class='ss-set-list-item ${soServiceSetEditingId===s.id?'on':''}' ${onAct('click',salesSelectServiceSet,String(s.id??''))}><b>${esc(s.code)}</b><span>${esc(s.name||salesServiceSetFormula(s))}</span><small>${salesServiceSetUsage(soDraft,s.id)} line(s)</small></button>`;}).join('')}</aside><div class='ss-set-editor'><div class='ss-set-fields'><label>Code<input value='${esc(soServiceSetDraft.code)}' ${onAct('input',salesSetSetField,'code',EL_VALUE)}></label><label>Name<input value='${esc(soServiceSetDraft.name)}' ${onAct('input',salesSetSetField,'name',EL_VALUE)}></label><label>Mode<select ${onAct('change',salesSetSetMode,EL_VALUE)}><option value='sides' ${soServiceSetDraft.mode==='sides'?'selected':''}>Sides A/B/C/D/OTHER</option><option value='perimeter' ${soServiceSetDraft.mode==='perimeter'?'selected':''}>Whole perimeter</option></select></label></div>${salesSetSideGuide()}<div class='ss-set-matrix'><div class='ss-set-row head'><b>Side / reference</b><span>Operations</span><span>Resolved</span></div>${(soServiceSetDraft.mode==='perimeter'?['ALL']:['A','B','C','D','OTHER']).map(salesSetMatrixRow).join('')}</div><div class='ss-set-actions'><button class='dl' ${onAct('click',salesDeleteServiceSet)}>Delete</button><span class='sp'></span><button ${onAct('click',salesCloseServiceSets)}>Close</button><button class='pri' ${onAct('click',salesSaveServiceSet)}>Save Set</button></div></div></div></div></div>`;
}

/* ---------- Line Effective Production ---------- */
function salesOpenLineEdgework(id){soEdgeworkLineId=id;soServiceSetOpen=false;render();}
function salesCloseLineEdgework(){soEdgeworkLineId=null;render();}
function salesSetDxfSegmentSide(lineId,segId,side){
  var line=soDraft.lines.find(function(l){return l.id===lineId;});if(!line)return;var map=salesNormalizeSideMap(line.sideMap)||{A:[],B:[],C:[],D:[],other:[]};
  ['A','B','C','D','other'].forEach(function(k){map[k]=map[k].filter(function(id){return id!==segId;});});if(['A','B','C','D','other'].indexOf(side)>=0)map[side].push(segId);line.sideMap=salesNormalizeSideMap(map);line.sideMapTopology='';render();
}
function salesConfirmDxfMapping(lineId){var line=soDraft.lines.find(function(l){return l.id===lineId;}),shape=line&&salesShapeByRef(line.shapeRef);if(!line||!shape||!shapeIsDxfSource(shape))return;if(!salesDxfSideMapClassified(line,shape))return alert('Classify every DXF segment before confirming the mapping.');line.sideMapTopology=ShapeModule.dxfTopologyFingerprint(shape);render();}
function salesDxfMappingHtml(line,shape){
  var edges=ShapeModule.dxfEdges(shape),classified=salesDxfSideMapClassified(line,shape),current=salesDxfSideMapCurrent(line,shape),unmapped=edges.filter(function(e){return !salesMappedSide(line,e.id);}).length,key=ShapeModule.dxfTopologyFingerprint(shape);
  return `<div class='ss-dxf-map'><div class='ss-map-state'>${current?`<span class='ok'><b>Confirmed for this physical DXF contour</b></span>`:classified?`<span class='warn'><b>Review required.</b> Classification is complete but not confirmed.</span>`:`<span class='warn'><b>${unmapped} unmapped segment(s).</b> Unmapped is not OTHER.</span>`}<span class='sp'></span>${classified&&!current?`<button ${onAct('click',salesConfirmDxfMapping,String(line.id??''))}>Confirm mapping</button>`:''}<code>${esc(key)}</code></div><div class='ss-dxf-map-head'><b>Physical segment</b><b>Class</b><b>Length</b></div>${edges.map(function(edge){var side=salesMappedSide(line,edge.id);return `<div class='ss-dxf-map-row'><b class='mono'>${esc(edge.id.toUpperCase())}</b><select ${onAct('change',salesSetDxfSegmentSide,String(line.id??''),String(edge.id??''),EL_VALUE)}><option value='' ${!side?'selected':''}>Unmapped</option><option value='A' ${side==='A'?'selected':''}>A · Left / height</option><option value='B' ${side==='B'?'selected':''}>B · Bottom / width</option><option value='C' ${side==='C'?'selected':''}>C · Right / height</option><option value='D' ${side==='D'?'selected':''}>D · Top / width</option><option value='other' ${side==='other'?'selected':''}>OTHER · custom edge</option></select><span class='mono'>${esc(dimIn(edge.length))}</span></div>`;}).join('')}</div>`;
}
function salesSetLineEdgeOp(lineId,edgeId,type,on){var line=soDraft.lines.find(function(l){return l.id===lineId;});if(!line||salesLockedLineGuard(line))return;var r=salesApplyLineEdgeOperation(line,edgeId,type,on);if(!r.ok)alert(r.reason);render();}
function salesRevertEdge(lineId,edgeId){var line=soDraft.lines.find(function(l){return l.id===lineId;});if(!line)return;delete line.serviceOverrides.edges[edgeId];if(!Object.keys(line.serviceOverrides.edges).length)line.serviceOverrides.pinnedTopology='';render();}
function salesRevertAllEdges(lineId){var line=soDraft.lines.find(function(l){return l.id===lineId;});if(line)line.serviceOverrides={pinnedTopology:'',edges:{}};render();}
function salesRemoveLostEdges(lineId){var line=soDraft.lines.find(function(l){return l.id===lineId;});if(!line)return;salesLostOverrideEdges(line).forEach(function(id){delete line.serviceOverrides.edges[id];});if(!Object.keys(line.serviceOverrides.edges).length)line.serviceOverrides.pinnedTopology='';render();}
function salesSetLineOpParam(lineId,edgeId,type,key,value){
  var line=soDraft.lines.find(function(l){return l.id===lineId;}),shape=line&&salesLineGeometryShape(line);if(!line||!shape||salesLockedLineGuard(line))return;if(!line.serviceOverrides)line.serviceOverrides={pinnedTopology:'',edges:{}};
  var snap=salesEffectiveProductionSnapshot(line,shape,soDraft),group=snap.valid&&snap.groups.find(function(g){return g.id===edgeId;});if(!group)return alert(snap.reason||'Edge is unavailable.');
  if(!Object.prototype.hasOwnProperty.call(line.serviceOverrides.edges,edgeId))line.serviceOverrides.edges[edgeId]=salesServiceClone(group.ops);
  var op=line.serviceOverrides.edges[edgeId].find(function(o){return o.type===type;});if(!op)return;
  if(type==='Mitering'){if(key==='angle'){var a=salesMiterAngleIn(value);if(a==null)return render();op.angle=a;}if(key==='side')op.side=value==='front'?'front':'back';}
  if(type==='Beveling'){if(key==='width'){if(!(inch(value)>0)){alert('Bevel width must be greater than zero.');return render();}op.width=String(value);}if(key==='side')op.side=value==='back'?'back':'front';}
  if(shapeIsDxfSource(shape))line.serviceOverrides.pinnedTopology=ShapeModule.dxfTopologyFingerprint(shape);render();
}
function salesLineParamEditor(line,group){
  var m=group.ops.find(function(o){return o.type==='Mitering';}),b=group.ops.find(function(o){return o.type==='Beveling';});if(!m&&!b)return '';
  return `<div class='ss-edge-params'>${m?`<label>Miter angle${salesMiterAngleField(m.angle,`${onAct('change',salesSetLineOpParam,String(line.id??''),String(group.id??''),'Mitering','angle',EL_VALUE)}`)}</label><label>Miter side<select ${onAct('change',salesSetLineOpParam,String(line.id??''),String(group.id??''),'Mitering','side',EL_VALUE)}><option value='back' ${(m.side||'back')==='back'?'selected':''}>Back</option><option value='front' ${m.side==='front'?'selected':''}>Front</option></select></label>`:''}${b?`<label>Bevel width<input value='${esc(b.width||'1')}' ${onAct('change',salesSetLineOpParam,String(line.id??''),String(group.id??''),'Beveling','width',EL_VALUE)}></label><label>Bevel side<select ${onAct('change',salesSetLineOpParam,String(line.id??''),String(group.id??''),'Beveling','side',EL_VALUE)}><option value='front' ${(b.side||'front')==='front'?'selected':''}>Front</option><option value='back' ${b.side==='back'?'selected':''}>Back</option></select></label>`:''}</div>`;
}
/* Превью показывает три вещи разом: готовую деталь, контур реза (больше на
   припуск кромки) и зону Safety Border вокруг реза. Раньше оба контура рисовались
   без стилей, а у SVG заливка по умолчанию чёрная — окно показывало чёрный
   прямоугольник вместо чертежа. */
function salesEffectivePreviewSvg(plan){
  if(!plan||!plan.valid||!(plan.finishedPoints||[]).length)return '';
  /* Бордер лежит НЕ вокруг всей детали, а только со стороны скошенной или
     дуговой кромки — рисуем его по тем же per-side отступам, по которым
     считается оплачиваемый габарит, иначе картинка врёт. */
  var pad=(plan.footprint&&plan.footprint.pad)||{left:0,right:0,top:0,bottom:0};
  var applies=!!(plan.safetyBorder&&plan.safetyBorder.applies);
  var all=(plan.finishedPoints||[]).concat(plan.cuttingPoints||[]),cb=fabEdgeBounds(plan.cuttingPoints||all);
  var b=fabEdgeBounds(all);
  if(applies)b={minX:Math.min(b.minX,cb.minX-(+pad.left||0)),maxX:Math.max(b.maxX,cb.maxX+(+pad.right||0)),minY:Math.min(b.minY,cb.minY-(+pad.bottom||0)),maxY:Math.max(b.maxY,cb.maxY+(+pad.top||0))};
  var W=Math.max(.01,b.maxX-b.minX),H=Math.max(.01,b.maxY-b.minY),vw=640,vh=420,p=45,sc=Math.min((vw-p*2)/W,(vh-p*2)/H);
  var X=function(x){return p+(x-b.minX)*sc;},Y=function(y){return vh-p-(y-b.minY)*sc;};
  var path=function(P){return P.map(function(q,i){return (i?'L ':'M ')+X(q[0])+' '+Y(q[1]);}).join(' ')+' Z';};
  var border=applies?`<rect class='border-zone' x='${X(cb.minX-(+pad.left||0))}' y='${Y(cb.maxY+(+pad.top||0))}' width='${(cb.maxX-cb.minX+(+pad.left||0)+(+pad.right||0))*sc}' height='${(cb.maxY-cb.minY+(+pad.top||0)+(+pad.bottom||0))*sc}'/>`:'';
  return `<svg class='ss-effective-svg' viewBox='0 0 ${vw} ${vh}'>${border}<path d='${path(plan.cuttingPoints)}' class='cutting'/><path d='${path(plan.finishedPoints)}' class='finished'/></svg>`;
}
/* Размеры словами: припуск кромки и бордер на глаз по картинке не читаются. */
function salesEffectiveSizesHtml(plan,line){
  if(!plan||!plan.valid)return '';
  var fp=plan.footprint||{},brd=plan.safetyBorder||{},applies=!!brd.applies&&(+brd.value||0)>0;
  return `<div class='ss-effective-sizes'>`
   +`<div><span>Finished</span><b>${esc(dimIn(plan.finishedW)+' × '+dimIn(plan.finishedH))}</b></div>`
   +`<div><span>Cutting</span><b>${esc(dimIn(plan.cutW)+' × '+dimIn(plan.cutH))}</b><small>edgework allowance</small></div>`
   +`<div class='${applies?'':'mut'}'><span>Billable footprint</span><b>${esc(dimIn(+fp.width||plan.cutW)+' × '+dimIn(+fp.height||plan.cutH))}</b><small>${applies?'safety border '+esc(dimIn(+brd.value||0))+' · client pays for it':'no safety border on straight edges'}</small></div>`
   +`<div><span>Thickness</span><b>${esc(String(plan.thickness))} mm</b><small>from Makeup, not from Shape</small></div></div>`
   +salesEffectiveLitesHtml(plan,line);
}
/* Пакет — это несколько стёкол, и у каждого своя кромка, свой припуск и свой
   размер реза. Показываем раскладку по лайтам: без неё комбинация 10 + 6
   выглядела бы одним куском, как раньше и считалось. */
function salesEffectiveLitesHtml(plan,line){
 var lites=plan&&plan.lites||[];
 if(!lites.length)return '';
 var m=line&&soDraft?salesMakeupById(soDraft,line.makeupId):null;
 return `<div class='ss-effective-lites'><span class='ss-lites-title'>Lites · edgework of each glass</span>`
  +lites.map(function(l){
    var ops=[],pane=m&&m.panes[l.index],auto=pane?salesPaneAutoEdgework(pane,m.unitType):'';
    (l.groups||[]).forEach(function(g){g.ops.forEach(function(o){if(ops.indexOf(o.type)<0)ops.push(o.type);});});
    /* Выбор кромки лайта живёт здесь же: именно тут видно, что у одного стекла
       полировка, а у другого арис, и здесь же это меняется. */
    /* Управление кромкой и отступом лайта живёт в форме строки — здесь только
       результат, чтобы окно не стало вторым местом правки. */
    /* Правится всё в форме — здесь только видно, чья геометрия у лайта, и есть
       короткий путь к ней. */
    var picker=line?`<span class='ss-lite-shape'>${l.ownShape?`<b data-raw>${esc(l.shapeName||'own shape')}</b>`:'<i>shared shape</i>'}${l.mirrored?`<b class='ss-lite-mirror'>mirrored</b>`:''}<button class='sm' ${onAct('click',salesOpenLiteShape,String(line.id??''),l.index)}>${l.ownShape?'Open':'Own shape'}</button></span>`:'';
    return `<div class='ss-lite-row'>${shapeMiniContourSvg(l.finishedPoints,l.mirrored?'mirrored':'')}<b>${esc(l.label)}</b><span class='mm'>${esc(l.thickness)} mm</span>${picker}<span class='ops'>${esc(ops.join(' · ')||'no edgework')}</span><span class='cut'>cut ${esc(dimIn(l.cutW)+' × '+dimIn(l.cutH))}</span></div>`;
   }).join('')
  +`<small>${lites.length<2?'Single lite — edgework comes from its own glass.':(plan.uniformCut?'Both lites cut to the same size.':'Lites are cut to different sizes — each has its own allowance.')} Edgework set on the Shape stays above this choice.</small></div>`;
}
function salesDownloadBlob(text,type,name){var blob=new Blob([text],{type:type}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(function(){URL.revokeObjectURL(a.href);},1000);}
function salesEffectiveFileBase(line){return String((soDraft.businessNumber||'SO')+'_'+(line.mark||line.id||'line')+'_EFFECTIVE_CUTTING').replace(/[^A-Za-z0-9_.-]+/g,'_');}
function salesDownloadEffectiveCutting(lineId,kind,liteIndex){
  var line=soDraft.lines.find(function(l){return l.id===lineId;}),payload=line&&salesEffectiveMachinePayload(line);if(!payload)return;if(!payload.ok)return alert(payload.reason);
  var base=salesEffectiveFileBase(line),points=payload.outer.points;
  if(liteIndex!=null){
    var lite=(payload.lites||[]).find(function(x){return x.index===liteIndex;});
    if(!lite)return alert('Lite is unavailable.');
    points=lite.outer.points;base=base+'_LITE'+(liteIndex+1);
  }
  if(kind==='dxf'){var dxf='0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n1\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n'+shapeDxfPolyline(points,'CUT_OUTER')+'0\nENDSEC\n0\nEOF\n';salesDownloadBlob(dxf,'application/dxf',base+'.dxf');return;}
  var b=fabEdgeBounds(points),w=Math.max(.001,b.maxX-b.minX),h=Math.max(.001,b.maxY-b.minY),pad=Math.max(.25,Math.max(w,h)*.03),pts=points.map(function(p){return (p[0]-b.minX+pad)+','+(b.maxY-p[1]+pad);}).join(' ');salesDownloadBlob(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w+pad*2} ${h+pad*2}'><polygon points='${pts}' fill='none' stroke='black'/></svg>`,'image/svg+xml',base+'.svg');
}
function salesEffectiveMachineCard(line,shape,plan){var issue=salesEffectiveMachineIssue(line,shape,plan);if(issue)return `<div class='ss-machine blocked'><b>ORDER EFFECTIVE · machine cutting</b><span>BLOCKED · ${esc(issue)}</span></div>`;return `<div class='ss-machine ok'><div><b>ORDER EFFECTIVE · machine cutting</b><small>Same Effective edge map as Services & prices.</small></div><code>${esc(salesEffectiveProductionFingerprint(line,shape,plan))}</code><div>${salesEffectiveCuttingButtons(line,plan)}</div></div>`;}
/* Когда лайты режутся по-разному, один файл на строку — это неправда: у каждого
   стекла свой контур. Тогда даём по паре файлов на лайт. */
function salesEffectiveCuttingButtons(line,plan){
  var lites=(plan&&plan.lites)||[];
  if(lites.length<2||plan.uniformCut)return `<button ${onAct('click',salesDownloadEffectiveCutting,String(line.id??''),'svg')}>Effective Cutting SVG</button><button ${onAct('click',salesDownloadEffectiveCutting,String(line.id??''),'dxf')}>Effective Generic DXF</button>`;
  return lites.map(function(l){
    return `<span class='ss-machine-lite'><b>${esc(l.label)} · ${esc(l.thickness)} mm</b><button ${onAct('click',salesDownloadEffectiveCutting,String(line.id??''),'svg',l.index)}>SVG</button><button ${onAct('click',salesDownloadEffectiveCutting,String(line.id??''),'dxf',l.index)}>DXF</button></span>`;
  }).join('');}
/* Припуск стороны: показываем, что предложила таблица, и даём поменять.
   Пустое поле = «как предлагает таблица». Владелец просил именно это: у
   склейки 6+10 плиты доводят по-разному, и «этот припуск мы обсуждаем каждый
   раз» — теперь обсуждение заканчивается в строке заказа, а не на словах. */
function salesEdgeAllowanceCell(line,g){
  if(g.allowance==null&&g.allowanceAuto==null)return '';
  var shape=salesLineGeometryShape(line),cur=((shape&&shape.edgeAllowances)||{})[g.id];
  var auto=g.allowanceAuto==null?null:(g.allowanceAuto?dimIn(g.allowanceAuto):'0″');
  /* Состояние показывает ЦВЕТ поля — зелёный на авто, жёлтый на ручной правке,
     как в редакторе формы. Подпись под полем занимала отдельную строку в каждой
     карточке кромки и повторяла то, что и так видно. */
  return `<span class='ss-allow ${g.allowanceManual?'manual':'auto'}' title='${esc('Cutting allowance per side. An empty field falls back to the reference table.')}${auto==null?'':' · '+esc(auto)}'>`
    +`<input value='${esc(cur==null?'':String(cur))}' placeholder='${esc(auto==null?'auto':auto)}' ${onAct('change',salesSetEdgeAllowance,String(line.id??''),String(g.id??''),EL_VALUE)}></span>`;
}
/* Плиты разной толщины дают разные припуски, а рез у склейки один. Предлагаем
   по толстой — недорез необратим, лишнее снимается — и говорим об этом вслух:
   решение за цехом, и правится оно тут же, по сторонам. */
function salesLiteAllowanceNote(plan){
  var vary=(plan&&plan.lites||[]).filter(function(l){return l.pliesVary;});
  if(!vary.length)return '';
  var text=vary.map(function(l){
    var mm=(l.plies||[]).map(function(p){return p.mm;}).join(' / ');
    return l.label+': plies '+mm+' mm';
  }).join(' · ');
  /* Каждая фраза — свой текстовый узел: перевод накладывается на готовый DOM
     по узлам, и склеенная строка с подставленными толщинами в словарь не
     попадёт никогда. */
  return `<div class='ss-line-warning info'><b>The plies of this laminate differ in thickness</b><span>${esc(text)}</span><small>The allowance is proposed from the thicker ply — check it side by side and correct it if the thinner one loses too much.</small></div>`;
}
function salesLineEdgeworkModal(){
  var line=soDraft.lines.find(function(l){return l.id===soEdgeworkLineId;});if(!line)return '';var shape=salesLineGeometryShape(line),set=salesServiceSetById(soDraft,line.serviceSetId),snap=salesEffectiveProductionSnapshot(line,shape,soDraft),plan=salesEffectiveCuttingPlan(line,shape,soDraft),lost=salesLostOverrideEdges(line),dxf=shape&&shapeIsDxfSource(shape);
  var warning=!snap.valid?`<div class='ss-line-warning bad'>${esc(snap.reason)}</div>`:snap.mappingPending?`<div class='ss-line-warning warn'><b>${esc(set&&set.code||'Bulk Set')} is pending mapping.</b> Shape-owned processing remains active in Services; machine release is blocked until mapping is confirmed.</div>`:!plan.valid?`<div class='ss-line-warning bad'>${esc(plan.reason)}</div>`:lost.length?`<div class='ss-line-warning bad'>Lost override edge(s): ${esc(lost.join(', '))}</div>`:`<div class='ss-line-warning info'><b>Order Effective</b> = edgework of this line's Shape, base <b>Rough Arris / Flat Polish</b> from the glass of its Makeup where the Shape says nothing, and Makeup thickness for the cutting allowance. Nothing is stored on the line, so nothing can go stale.<button class='sm' ${onAct('click',salesOpenShapeFromEdgework,String(line.id??''))}>Open Shape</button></div>`;
  /* Габарит станции — поверх обычного пояснения, а не вместо него: рез при этом
     не заблокирован, работа идёт, но деталь не влезет в станцию маршрута. */
  var sizeProblems=plan.valid&&typeof salesStationSizeProblems==='function'?salesStationSizeProblems(line,soDraft):[];
  if(sizeProblems.length)warning=`<div class='ss-line-warning warn'><b>Does not fit a station of its route</b>${salesStationSizeTexts(sizeProblems).map(function(t){return `<div>${esc(t)}</div>`;}).join('')}<small>A station limit never reroutes the work: it only warns before cutting. Station sizes are edited in Production → Stations, a work's own limit in Master Data → Works.</small></div>`+warning;
  /* Припуск проставляется при расчёте реза, поэтому карточки берут группы из
     ПЛАНА: у снимка это поле ещё пустое, и колонка припуска не показывалась
     вовсе. Снимок остаётся запасным вариантом, когда рез заблокирован. */
  var groups=(plan&&plan.valid&&plan.groups&&plan.groups.length?plan.groups:snap.groups)||[];
  return `<div class='sales-service-modal-back' ${onActSelf('click',salesCloseLineEdgework)}><div class='sales-service-modal line-modal'><div class='sales-service-modal-head'><div><span>Sales Order line ${esc(line.mark||line.id)}</span><h3>Effective Production</h3><small>${line.shapeRef&&line.shapeRef.id?esc(shape.name):'Width × Height rectangle'}${set?' · '+esc(set.code):''}</small></div><button ${onAct('click',salesCloseLineEdgework)}>×</button></div>${warning}${salesLiteAllowanceNote(plan)}<div class='ss-effective-workspace'><div class='ss-effective-visual'>${plan.valid?salesEffectivePreviewSvg(plan):`<div class='ss-cut-block'><b>CUTTING BLOCKED</b><span>${esc(plan.reason||snap.reason||'Unresolved')}</span></div>`}<div class='ss-effective-legend'><span class='lg-finished'>Finished</span><span class='lg-cutting'>Cutting</span><span class='lg-border'>Safety border</span></div>${plan.valid?salesEffectiveSizesHtml(plan,line):''}</div><div class='ss-effective-edges'>${groups.map(function(g){var ov=Object.prototype.hasOwnProperty.call((line.serviceOverrides&&line.serviceOverrides.edges)||{},g.id);return `<div class='ss-effective-edge'><div class='ss-effective-edge-head'><div><b>${esc(g.id.toUpperCase())}</b><small>${esc(dimIn(g.length))} · ${esc(g.side==='other'?'OTHER':g.side)}</small></div><div><span class='ss-source${g.liteVaries?' varies':''}'>${esc(g.liteVaries?g.source+' · varies by lite':g.source)}</span>${salesEdgeAllowanceCell(line,g)}</div></div><div class='ss-effective-opset read-only'>${(function(){var picked=SHAPE_EDGE_OPS.filter(function(type){return (g.effectiveOps||g.ops).some(function(o){return o.type===type;});});
      /* Полоса только читается, поэтому невыбранные операции здесь ничего не
         сообщают — семь серых чипов на одну активную разносили карточку на две
         строки. Показываем то, что реально уйдёт в цех. */
      return picked.length?picked.map(function(type){return `<span class='ss-op on'>${esc(salesServiceShort(type))}</span>`;}).join(''):`<span class='ss-op none'>no edgework</span>`;})()}</div></div>`;}).join('')||`<div class='empty compact'>No physical edges available.</div>`}</div></div>${dxf&&set&&set.mode==='sides'?salesDxfMappingHtml(line,shape):''}${salesEffectiveMachineCard(line,shape,plan)}<div class='ss-line-actions'>${salesHasLineEdgeOverrides(line)?`<button ${onAct('click',salesRevertAllEdges,String(line.id??''))}>Clear all line overrides</button>`:''}${salesHasEdgeAllowanceOverrides(line)?`<button ${onAct('click',salesResetEdgeAllowances,String(line.id??''))}>Reset allowances</button>`:''}${lost.length?`<button class='dl' ${onAct('click',salesRemoveLostEdges,String(line.id??''))}>Remove lost overrides</button>`:''}${line.shapeRef&&line.shapeRef.id?`<button ${onAct('click',salesOpenShapeFromEdgework,String(line.id??''))}>Open Shape · standalone</button>`:''}<button class='pri' ${onAct('click',salesOpenLineServices,String(line.id??''))}>Open Services · same snapshot</button></div></div></div>`;
}
function salesOpenShapeFromEdgework(lineId){var i=soDraft.lines.findIndex(function(l){return l.id===lineId;});soEdgeworkLineId=null;if(i>=0)salesOrderConfigureShape(i);}

/* Existing Services modal remains authoritative for prices; dispatcher gains 2 new modal types. */
const __salesServiceServicesModal=salesServicesModal;
salesServicesModal=function(){if(soServiceSetOpen)return salesServiceSetsModal();if(soEdgeworkLineId)return salesLineEdgeworkModal();return __salesServiceServicesModal();};

/* Excel paste знает про Edgework Sets сам (sales/orders.js): колонка Set —
   такая же необязательная, как MU, и разбирается общим кодом. Отдельного
   переопределения окна здесь больше нет — именно из-за него подсказка и
   placeholder показывали разные наборы колонок. */

/* Clear transient Service Set UI whenever the operator changes order. */
function salesResetServiceSetUi(){soServiceSetOpen=false;soServiceSetEditingId=null;soServiceSetDraft=null;soEdgeworkLineId=null;soServiceFilter='all';soBulkServiceSetId='';soBulkServicePolicy='keep';soServiceBulkPreview=null;}
const __salesServiceOrderNew=salesOrderNew,__salesServiceOrderEdit=salesOrderEdit,__salesServiceOrderClose=salesOrderClose;
salesOrderNew=function(kind){salesResetServiceSetUi();return __salesServiceOrderNew(kind);};
salesOrderEdit=function(id){salesResetServiceSetUi();return __salesServiceOrderEdit(id);};
salesOrderClose=function(){salesResetServiceSetUi();return __salesServiceOrderClose();};
