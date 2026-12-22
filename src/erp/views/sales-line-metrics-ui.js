/* Колонки строк заказа на экране и в печати по выбору человека; хранятся отдельно от заказов.
   IN : расчёт строки (erp/sales/line-metrics), себестоимость (erp/sales/order-cost),
        DB.user (выбор колонок), DB.materialWeightRates
   OUT: SALES_METRIC_COLUMNS, salesMetricAllowed, salesMetricsPanel, salesMetricCell, salesCostCell, salesOrderLinesFoot,
        salesCommercialOrderSummary; правка весов материалов пишет DB.materialWeightRates */
const SALES_METRIC_COLUMNS=[
 {key:'materials',label:'Materials',unit:'',screen:true,print:false},
 {key:'actual',label:'Actual Area',unit:'ft²',screen:true,print:true},
 {key:'rounded',label:'Rounded Area',unit:'ft²',screen:true,print:false},
 {key:'billable',label:'Billable Area',unit:'ft²',screen:false,print:false},
 {key:'unitWeight',label:'Unit Weight',unit:'kg',screen:false,print:false},
 {key:'lineWeight',label:'Line Weight',unit:'kg',screen:false,print:false},
 {key:'unitPrice',label:'Unit Price',unit:'',screen:true,print:true},
 {key:'lineTotal',label:'Line Total',unit:'',screen:true,print:true},
 /* Себестоимость и маржа строки (erp/sales/order-cost; владелец 07.12.2026:
    «колонка по каждому стеклу и линии и то, что учитывает»): только на
    экране и только с галочкой Cost & margin, в печать — никогда. */
 {key:'cost',label:'Cost',unit:'',screen:false,print:false,cost:true},
 {key:'margin',label:'Margin',unit:'',screen:false,print:false,cost:true}
];
function salesMetricAllowed(key){const c=SALES_METRIC_COLUMNS.find(x=>x.key===key);return !c||!c.cost||costCan();}
const SALES_ORDER_BASE_COLUMNS=[
 {key:'mu',label:'MU'},{key:'set',label:'Set'},{key:'qty',label:'Qty'},{key:'width',label:'Width'},{key:'height',label:'Height'},
 {key:'mark',label:'Mark'},{key:'direction',label:'Direction'},{key:'shape',label:'Shape'},{key:'services',label:'Services'},{key:'notes',label:'Notes'}
];
/* Cost и Margin — после Notes: скрытые колонки между Line Total и Notes сдвигали бы
   Notes «на одну влево» в невидимое место. На экране их ставят мышью. */
const SALES_ORDER_DEFAULT_COLUMN_ORDER=['mu','set','qty','width','height','mark','direction','shape','services'].concat(SALES_METRIC_COLUMNS.filter(c=>!c.cost).map(c=>c.key),['notes'],SALES_METRIC_COLUMNS.filter(c=>c.cost).map(c=>c.key));
let salesMetricsPanel=null,salesMetricsLineId=null,salesMetricsEditWeights=false;
let salesViewPrefs=null,salesViewSaveFailed=false,salesMetricDragKey=null;
function salesLoadViewPrefs(){
 if((DB.user||[]).some(u=>!u.viewProfileId)){normalizeUsers();touch();}
 if(salesViewPrefs)return salesViewPrefs;
 try{const p=JSON.parse(localStorage.getItem('glass_erp_line_columns_v1')||'{}');salesViewPrefs=p&&typeof p==='object'&&!Array.isArray(p)?p:{};}catch(e){salesViewPrefs={};}
 if(!salesViewPrefs.profiles||typeof salesViewPrefs.profiles!=='object'||Array.isArray(salesViewPrefs.profiles))salesViewPrefs.profiles={};
 if(salesViewPrefs.columnsVersion!==2){
  Object.keys(salesViewPrefs.profiles).forEach(id=>{const v=salesViewPrefs.profiles[id]||{};if(Array.isArray(v.order)&&!v.order.includes('materials')){const at=v.order.indexOf('services');v.order.splice(at<0?v.order.length:at+1,0,'materials');}if(Array.isArray(v.screen)&&!v.screen.includes('materials'))v.screen.unshift('materials');});
  salesViewPrefs.columnsVersion=2;try{localStorage.setItem('glass_erp_line_columns_v1',JSON.stringify(salesViewPrefs));}catch(e){salesViewSaveFailed=true;}
 }
 if(!(DB.user||[]).some(u=>u.viewProfileId===salesViewPrefs.active))salesViewPrefs.active='browser';
 Object.values(salesViewPrefs.profiles).forEach(v=>{if(!v||typeof v!=='object')return;const w=cwClean(v.widths);if(Object.keys(w).length)v.widths=w;else delete v.widths;});
 return salesViewPrefs;
}
function salesSaveViewPrefs(){
 try{localStorage.setItem('glass_erp_line_columns_v1',JSON.stringify(salesViewPrefs));salesViewSaveFailed=false;}
 catch(e){salesViewSaveFailed=true;}
}
function salesMetricColumnsFor(context){
 const p=salesLoadViewPrefs(),v=p.profiles[p.active]||{},keys=v[context];
 const order=salesMetricOrder(),visible=new Set(Array.isArray(keys)?keys:SALES_METRIC_COLUMNS.filter(c=>c[context]).map(c=>c.key));
 return order.map(key=>SALES_METRIC_COLUMNS.find(c=>c.key===key)).filter(c=>c&&visible.has(c.key)&&(!c.cost||context==='screen'&&costCan()));
}
function salesOrderColumnOrder(){
 const p=salesLoadViewPrefs(),v=p.profiles[p.active]||{},known=SALES_ORDER_DEFAULT_COLUMN_ORDER,saved=Array.isArray(v.order)?v.order.filter(k=>known.includes(k)):[];
 const metric=new Set(SALES_METRIC_COLUMNS.map(c=>c.key));
 if(saved.length&&saved.every(k=>metric.has(k))){const queue=saved.concat(SALES_METRIC_COLUMNS.map(c=>c.key).filter(k=>!saved.includes(k)));return known.map(k=>metric.has(k)?queue.shift():k);}
 /* Direction (22.12.2026) — в сохранённом порядке колонок перед Shape, а не в хвосте. */
 if(saved.length&&!saved.includes('direction')){const at=saved.indexOf('shape');saved.splice(at<0?saved.length:at,0,'direction');}
 return saved.concat(known.filter(k=>!saved.includes(k)));
}
function salesMetricOrder(){
 const metric=new Set(SALES_METRIC_COLUMNS.map(c=>c.key));return salesOrderColumnOrder().filter(k=>metric.has(k));
}
function salesSetOrderColumnOrder(order){const known=SALES_ORDER_DEFAULT_COLUMN_ORDER,next=order.filter((k,i)=>known.includes(k)&&order.indexOf(k)===i).concat(known.filter(k=>!order.includes(k))),p=salesLoadViewPrefs();if(!p.profiles[p.active])p.profiles[p.active]={};p.profiles[p.active].order=next;salesSaveViewPrefs();render();}
function salesMoveMetricColumn(key,delta){const order=salesOrderColumnOrder(),at=order.indexOf(key),to=Math.max(0,Math.min(order.length-1,at+delta));if(at<0||at===to)return;order.splice(at,1);order.splice(to,0,key);salesSetOrderColumnOrder(order);}
function salesMetricDragStart(e,key){salesMetricDragKey=key;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',key);e.currentTarget.classList.add('dragging');}
function salesMetricDragEnd(e){salesMetricDragKey=null;e.currentTarget.classList.remove('dragging');}
function salesMetricDrop(e,key){e.preventDefault();const from=salesMetricDragKey||e.dataTransfer.getData('text/plain'),order=salesOrderColumnOrder(),a=order.indexOf(from),b=order.indexOf(key);if(a<0||b<0||a===b)return;order.splice(a,1);order.splice(b,0,from);salesSetOrderColumnOrder(order);}
function salesSetMetricColumn(context,key,on){
 if(context!=='screen'||!SALES_METRIC_COLUMNS.some(c=>c.key===key)||!salesMetricAllowed(key))return;
 const p=salesLoadViewPrefs(),keys=salesMetricColumnsFor(context).map(c=>c.key),set=new Set(keys);
 on?set.add(key):set.delete(key);
 if(!p.profiles[p.active])p.profiles[p.active]={};
 p.profiles[p.active][context]=Array.from(set);salesSaveViewPrefs();render();
}
function salesSetViewProfile(id){
 if(id!=='browser'&&!(DB.user||[]).some(u=>u.viewProfileId===id))return;
 salesLoadViewPrefs().active=id;touch();salesSaveViewPrefs();render();
}
function salesResetMetricColumns(context){
 const p=salesLoadViewPrefs();if(p.profiles[p.active]){delete p.profiles[p.active][context];delete p.profiles[p.active].order;delete p.profiles[p.active].widths;}
 salesSaveViewPrefs();render();
}
/* Ширины Order Lines (views/col-widths) — в том же профиле, что видимость и
   порядок, отдельно от списка Sales. Reset widths — только ширины. */
function salesLineWidths(){const p=salesLoadViewPrefs(),v=p.profiles[p.active]||{};return v.widths||{};}
function salesSaveLineWidths(w){const p=salesLoadViewPrefs();if(!p.profiles[p.active])p.profiles[p.active]={};if(Object.keys(w).length)p.profiles[p.active].widths=w;else delete p.profiles[p.active].widths;salesSaveViewPrefs();}
function salesResetLineWidths(){salesSaveLineWidths({});render();}
function salesMoveOrderColumn(from,to,after){
 const order=salesOrderColumnOrder(),a=order.indexOf(from);if(a<0||from===to)return;
 order.splice(a,1);const b=order.indexOf(to);if(b<0)return;order.splice(after?b+1:b,0,from);salesSetOrderColumnOrder(order);
}
/* Поля ввода — не уже, чем можно в них попасть. */
const SALES_LINE_MIN_WIDTH={mu:52,qty:48,width:56,height:56,mark:48,notes:48,services:60};
cwRegister('lines',{widths:salesLineWidths,save:salesSaveLineWidths,def:k=>({mu:62,set:60,qty:62,width:100,height:100,mark:90,direction:112,shape:56,services:150,notes:100})[k]||103,
 min:k=>SALES_LINE_MIN_WIDTH[k]||CW_MIN,move:salesMoveOrderColumn,lead:[34,52],trail:44});
function salesOpenMetrics(panel,id){salesMetricsPanel=panel;salesMetricsLineId=id||null;salesMetricsEditWeights=false;render();}
function salesCloseMetrics(){salesMetricsPanel=null;salesSurchargeError=null;render();}
function salesMetricsTools(){const n=salesOrderSurchargeCount(soDraft);return `<button type="button" ${onAct('click',salesOpenMetrics,'columns')}>${'Columns'}</button><button type="button" data-surcharges-btn ${onAct('click',salesOpenMetrics,'rules')}>${'Surcharges'}${n?`<span class="metric-surcharge-badge" data-surcharge-badge>ORDER ${n}</span>`:''}</button>`;}
function salesMetricCells(line,context){
 const columns=salesMetricColumnsFor(context),price=salesLineCommercialPrice(line,soDraft),a=price.areas;
 const weight=columns.some(c=>/Weight/.test(c.key))?salesLineWeight(line,soDraft):null;
 return columns.map(c=>salesMetricCell(line,c,context,price,a,weight)).join('');
}
function salesMetricCell(line,c,context,price,a,weight){
 if(c.cost)return salesCostCell(line,c);
 price=price||salesLineCommercialPrice(line,soDraft);a=a||price.areas;
 if(!weight&&/Weight/.test(c.key))weight=salesLineWeight(line,soDraft);
  let value=null,panel='price';
  if(['actual','rounded','billable'].includes(c.key)){value=a[c.key];panel='area';}
  else if(c.key==='materials'||c.key==='unitPrice'||c.key==='lineTotal')value=c.key==='materials'?(!price.missingMaterials&&!price.unsupportedCurrency?price.materials:null):(c.key==='unitPrice'?price.unit:price.line);
  else{value=c.key==='unitWeight'?weight.kg:weight.lineKg;panel='weight';}
  /* Вес неполный (пункт 14): известное и Partial, а не «—». */
  const partial=panel==='weight'&&value==null&&weight.knownKg>0;
  if(partial)value=c.key==='unitWeight'?weight.knownKg:weight.knownKg*salesPositiveInt(line.qty,1);
  const text=(value==null?'—':value.toFixed(c.key==='actual'?4:['rounded','billable'].includes(c.key)?1:2))+(partial?'<span class="pill warn sl-partial">Partial</span>':'')+(c.key==='rounded'&&a.valid&&a.cut?`<small class="metric-cut" data-metric-cut>cut ${a.roundedWidth} × ${a.roundedHeight}</small>`:'');
  const hand=price.manual&&(c.key==='unitPrice'||c.key==='lineTotal');
  const body=`<b data-raw>${text}</b>${hand&&context==='screen'?'<i class="metric-hand" title="Price by hand">✎</i>':''}`;
  return `<td class="line-metric${value==null||partial?' metric-incomplete':''}" data-metric="${c.key}">${context==='screen'?`<button type="button" class="metric-cell-btn" data-line-id="${esc(line.id)}" ${onAct('click',salesOpenMetrics,String(panel),elData('lineId'))}>${body}</button>`:body}</td>`;
}
/* Итог под колонками Order Lines, как в Excel (владелец, 30.10.2026:
   «у каждой колонки есть переменная… внизу нет сумм, как в Excel — сделать
   сабтотал для всех таких переменных, а не только отдельно для веса»).
   Колонка «на юнит» — сумма × Qty: итог заказа. Деньги — за юниты без
   отменённых, как Line Total; площадь и вес — заказанное. Не у всех строк
   есть число — известное и Partial. Строки, скрытые фильтром, не входят. */
function salesMetricFootValue(key,lines){
 if(key==='cost'||key==='margin'){const r=orderCost(soDraft),ls=lines.map(l=>r&&r.lines.get(l.id)).filter(Boolean),cost=ls.reduce((n,l)=>n+l.cost,0),rev=ls.reduce((n,l)=>n+(l.revenue||0),0);
  const partial=ls.some(l=>l.miss.size>0);
  return {value:!ls.length?null:key==='cost'?cost:partial?null:rev>0?(rev-cost)/rev*100:null,partial};}
 let sum=0,any=false,miss=0;
 lines.forEach(l=>{
  let v=null;
  if(key==='unitWeight'||key==='lineWeight'){const w=salesLineWeight(l,soDraft);v=w.complete||w.knownKg>0?w.knownKg*salesPositiveInt(l.qty,1):null;if(!w.complete)miss++;}
  else{const p=salesLineCommercialPrice(l,soDraft),a=p.areas,q=salesPositiveInt(l.qty,1);
   if(['actual','rounded','billable'].includes(key))v=a.valid?a[key]*q:null;
   else if(key==='materials')v=!p.missingMaterials&&!p.unsupportedCurrency?p.materials*p.qty:null;
   else if(key==='unitPrice')v=p.unit==null?null:p.unit*p.qty;
   else if(key==='lineTotal')v=p.line;
   if(v==null)miss++;}
  if(v!=null){sum+=v;any=true;}
 });
 return {value:any?sum:null,partial:any&&miss>0};
}
function salesOrderLinesFoot(lines,columns){
 if(!lines.length)return '';
 const n=soDraft.lines.length,label=lines.length<n?`Total · ${lines.length} of ${n} lines`:'Total';
 const cells=columns.map(key=>{
  if(key==='qty')return `<td class="line-foot-n" data-foot="qty">${lines.reduce((s,l)=>s+salesPositiveInt(l.qty,1),0)}</td>`;
  const c=SALES_METRIC_COLUMNS.find(x=>x.key===key);if(!c)return '<td></td>';
  const f=salesMetricFootValue(key,lines),weight=/Weight/.test(key);
  const text=(f.value==null?'—':key==='margin'?costPctText(f.value):f.value.toFixed(['rounded','billable','margin'].includes(key)?1:2))+(f.partial?'<span class="pill warn sl-partial">Partial</span>':'');
  const w=weight&&f.partial?salesOrderWeight(soDraft):null;
  return `<td class="line-metric line-foot-n" data-foot="${key}">${w?`<button type="button" class="metric-cell-btn" title="${esc(salesWeightTip(w))}" ${onAct('click',salesOpenMetrics,'orderWeight')}><b data-raw>${text}</b></button>`:`<b data-raw>${text}</b>`}</td>`;
 }).join('');
 return `<tfoot><tr class="line-foot" data-lines-foot><td colspan="2" class="line-foot-label">${esc(label)}</td>${cells}<td></td></tr></tfoot>`;
}
/* Окно «чего нет в весе»: что, в каких строках, где внести, Open. */
function salesOrderWeightPanel(){
 const w=salesOrderWeight(soDraft),lines=n=>n.length?` <span class="mut">· line${n.length>1?'s':''} ${n.slice(0,12).join(', ')}${n.length>12?'…':''}</span>`:'';
 if(w.complete||!w.gaps.length)return '<p>Weight is complete.</p>';
 return `<p>Known weight ${esc(salesKgText(w.kg))} kg. Missing data:</p><div class="metric-weight-gaps" data-weight-gaps>${w.gaps.map((g,i)=>`<span class="metric-weight-gap">${esc(g.what)}${lines(g.lines)} → ${esc(g.where)}${g.go&&(g.go.line||accessCan('masterdata'))?` <button type="button" class="sm" ${onAct('click',salesWeightGapOpen,i)}>Open</button>`:''}</span>`).join('')}</div>`;
}
/* Open: норма строки — окно Weight этой строки; карточка Data — уход из
   заказа обычным путём (Save / Don't save), затем карточка. */
function salesWeightGapOpen(i){
 const g=soDraft&&salesOrderWeight(soDraft).gaps[i];if(!g||!g.go)return;
 if(g.go.line){const l=soDraft.lines[g.lines[0]-1];if(l)salesOpenMetrics('weight',l.id);return;}
 if(!accessCan('masterdata'))return;
 salesLeaveDraft(()=>{tab='masterdata';if(g.go.setup){mdSetTab('setup');render();}else mdCatalogOpen(g.go.t,g.go.id);});
}
function salesCommercialOrderSummary(interactive){
 const t=salesOrderCommercialTotals(soDraft),c=t.charges,cur=esc(soDraft.currency),money=v=>t.complete?v.toFixed(2):'—';
 const item=(key,label,rate,value,shown)=>`<span class="metric-order-charge-item charge-${key}${shown?'':' is-empty'}"><span class="metric-order-charge-label">${label}${rate!=null?` <small data-raw>${rate}%</small>`:''}</span><b data-raw>${shown?money(value):''}</b></span>`;
 const adj=(soDraft.adjustments||[]).reduce((n,a)=>salesMoney(n+(+a.amount||0)),0);
 const ex=k=>(t.extra||[]).filter(x=>x.kind===k).map(x=>item('extra',esc(x.name),x.rate,x.amount,x.enabled));
 const rows=[...((soDraft.adjustments||[]).length?[item('adjust','Adjustments',null,adj,true)]:[]),item('subtotal','Subtotal',null,t.subtotal,true),item('energy','ES',c.energy.rate,t.energy,c.energy.enabled),item('hst','HST',c.hst.rate,t.hst,c.hst.enabled),...ex('percent'),item('card',esc(c.card.name),c.card.rate,t.card,c.card.enabled),item('delivery','Delivery',null,t.delivery,c.delivery.enabled),item('skid','Skid Deposit',null,t.skidDeposit,c.skidDeposit.enabled),...ex('fixed')];
 rows.push(`<span class="metric-order-charge-item charge-total metric-grand-total"><span class="metric-order-charge-label">Total</span><b data-raw>${money(t.grand)}</b>${t.missing?`<small>${t.missing} ${'lines need pricing'}</small>`:''}</span>`);
 const serviceButton=interactive===false?'':`<button type="button" class="metric-order-service-add" ${onAct('click',salesOpenMetrics,'orderCharges')}>Charges</button>`;
 return salesOrderReviewHTML(soDraft,t)+`<div class="metric-order-total">${serviceButton}<div class="metric-order-total-main"><small>${'Entire order'} · ${t.qty} ${'units'} · <span class="metric-order-currency" data-raw>${cur}</span></small><div class="metric-order-charge-lines">${rows.join('')}</div>${t.complete?salesChargeBasesHTML(t):''}</div></div>`;
}
/* С какой суммы взят каждый процентный сбор и что ничем не облагается
   (коды сборов, 27.11.2026) — решение системы на виду. */
function salesChargeBasesHTML(t){
 const c=t.charges,on=[['energy','ES',c.energy.enabled],['hst','HST',c.hst.enabled],...c.extra.filter(x=>x.kind==='percent').map(x=>[x.id,x.name,x.enabled]),['card',c.card.name||'Card fee',c.card.enabled]].filter(x=>x[2]&&t.bases&&t.bases[x[0]]!=null);
 const parts=on.map(([k,n])=>esc(n)+' on '+t.bases[k].toFixed(2)),free=(t.uncharged||[]).map(x=>esc(x.name)+' '+x.amount.toFixed(2));
 if(free.length)parts.push('not charged: '+free.join(', '));
 return parts.length?`<small class="metric-order-bases" data-order-bases>${parts.join(' · ')}</small>`:'';
}
function salesOrderReviewHTML(o,t){
 t=t||finOrderTotals(o);if(!t.complete||t.grand>=0)return '';
 return `<div class="sales-pricing-warning" role="alert" data-order-review><b>Negative order total · Review required</b><span>Order ${esc(o.businessNumber)} · ${esc(salesCustomerDisplay(o.customerId))} · ${esc(t.grand.toFixed(2))} ${esc(o.currency||'CAD')} · Resolve with the customer</span></div>`;
}
/* Сбор заказа по ключу: встроенный или свой (extra). */
function salesOrderChargeAt(c,key){return ['energy','hst','card','delivery','skidDeposit'].includes(key)?c[key]:c.extra.find(x=>x.id===key)||null;}
function salesSetOrderChargeEnabled(key,enabled){
 if(!soDraft)return;soDraft.orderCharges=normalizeSalesOrderCharges(soDraft.orderCharges);const x=salesOrderChargeAt(soDraft.orderCharges,key);if(!x)return;
 x.enabled=!!enabled;touch();render();
}
function salesSetOrderChargeValue(key,field,value){
 if(!soDraft||!['rate','amount','value'].includes(field))return;
 const n=Number(value);if(!Number.isFinite(n)||n<0){alert('Enter a value of zero or greater.');render();return;}
 soDraft.orderCharges=normalizeSalesOrderCharges(soDraft.orderCharges);const x=salesOrderChargeAt(soDraft.orderCharges,key);if(!x)return;
 x[field]=n;touch();render();
}
/* Код сбора только в этом заказе (коды — снимок заказа). */
function salesSetOrderChargeCode(key,code){
 if(!soDraft||key==='card')return;soDraft.orderCharges=normalizeSalesOrderCharges(soDraft.orderCharges);
 const c=soDraft.orderCharges,x=salesOrderChargeAt(c,key),hit=c.codes.find(k=>k.id===code);if(!x||!hit)return;
 x.code=hit.id;x.on=hit.on.slice();touch();render();
}
/* Список кодов заказа; набор, которого нет среди кодов, — «Custom». */
function salesOrderCodeSelect(c,x,act){
 const opts=c.codes.map(k=>`<option value="${esc(k.id)}" ${k.id===x.code?'selected':''}>${esc(k.name)}</option>`).join('');
 return `<select class="metric-charge-code" ${act}>${x.code?'':`<option value="" selected>Custom · ${esc(orderChargeSetText(x.on,c.extra))}</option>`}${opts}</select>`;
}
/* Карты — список Data → Setup; карта старого заказа, которой в списке уже
   нет, остаётся со своим именем и ставкой. */
function salesSetCardNetwork(network){
 const n=orderSetupNetwork(network);if(!soDraft||!n)return;
 soDraft.orderCharges=normalizeSalesOrderCharges(soDraft.orderCharges);Object.assign(soDraft.orderCharges.card,{network:n.id,name:n.name||'Card fee',rate:n.rate});touch();render();
}
/* Поправки на заказ руками (normalizeSalesAdjustments): текст и сумма. */
function salesAddAdjustment(){if(!soDraft)return;soDraft.adjustments=(soDraft.adjustments||[]).concat([{id:salesUid('ADJ'),label:'',amount:0}]);render();}
function salesRemoveAdjustment(i){if(!soDraft||!soDraft.adjustments)return;soDraft.adjustments.splice(i,1);if(!soDraft.adjustments.length)delete soDraft.adjustments;touch();render();}
function salesSetAdjustment(i,key,value){
 const a=soDraft&&(soDraft.adjustments||[])[i];if(!a)return;
 if(key==='label'){a.label=String(value).slice(0,120);return;}
 const n=Number(value);if(!Number.isFinite(n)){alert('Enter an amount. Minus — less to pay.');render();return;}
 a.amount=Math.round(n*100)/100;touch();render();
}
/* Код поправки (28.11.2026): как стекло (пусто), код заказа или Custom… —
   галочки только для этой поправки. */
function salesSetAdjustmentCode(i,code){
 const a=soDraft&&(soDraft.adjustments||[])[i];if(!a)return;
 const c=normalizeSalesOrderCharges(soDraft.orderCharges),hit=c.codes.find(k=>k.id===code);
 if(code==='custom'){a.on=Array.isArray(a.on)?a.on.slice():c.items.on.slice();a.code='';}
 else if(hit){a.on=hit.on.slice();a.code=hit.id;}
 else{delete a.on;delete a.code;}
 touch();render();
}
function salesSetAdjustmentOn(i,k,on){const a=soDraft&&(soDraft.adjustments||[])[i];if(!a||!Array.isArray(a.on))return;a.on=on?a.on.concat([k]):a.on.filter(x=>x!==k);a.code='';touch();render();}
function salesAdjustmentCodeHTML(a,i){
 const c=normalizeSalesOrderCharges(soDraft.orderCharges),own=Array.isArray(a.on),custom=own&&!c.codes.some(k=>k.id===a.code);
 const opts=`<option value="" ${own?'':'selected'}>As glass · ${esc((c.codes.find(k=>k.id===c.items.code)||{name:'default'}).name)}</option>`+c.codes.map(k=>`<option value="${esc(k.id)}" ${own&&!custom&&a.code===k.id?'selected':''}>${esc(k.name)}</option>`).join('')+`<option value="custom" ${custom?'selected':''}>Custom…</option>`;
 const ticks=custom?`<span class="metric-adjustment-on">${orderChargePctIds(c.extra).map(k=>`<label><input type="checkbox" data-adjustment-on="${esc(k)}" ${a.on.includes(k)?'checked':''} ${onAct('change',salesSetAdjustmentOn,i,String(k),EL_CHECKED)}> ${esc(orderChargeLabel(k,c.extra))}</label>`).join('')}</span>`:'';
 return `<span class="metric-adjustment-codecell"><label class="metric-adjustment-code">Code<select data-adjustment-code ${onAct('change',salesSetAdjustmentCode,i,EL_VALUE)}>${opts}</select></label>${ticks}</span>`;
}
function salesAdjustmentsHTML(){
 const list=soDraft.adjustments||[];
 return `<div class="metric-adjustments" data-adjustments><b>Adjustments</b>${list.map((a,i)=>`<div class="metric-adjustment-row" data-adjustment="${i}"><input type="text" data-adjustment-label value="${esc(a.label)}" maxlength="120" placeholder="Price correction" ${onAct('input',salesSetAdjustment,i,'label',EL_VALUE)} ${onAct('change',touch)}><input type="number" step="0.01" data-adjustment-amount value="${esc(a.amount)}" ${onAct('change',salesSetAdjustment,i,'amount',EL_VALUE)}><span>${esc(soDraft.currency)}</span>${salesAdjustmentCodeHTML(a,i)}<button type="button" class="sm dl" aria-label="Remove adjustment" ${onAct('click',salesRemoveAdjustment,i)}>×</button></div>`).join('')}<button type="button" class="sm" data-adjustment-add ${onAct('click',salesAddAdjustment)}>+ Adjustment</button><small>Minus — less to pay. Goes to the subtotal. Code — what is charged on it.</small></div>`;
}
function salesOrderChargesPanel(){
 const c=normalizeSalesOrderCharges(soDraft.orderCharges),cur=esc(soDraft.currency);
 /* Строка сбора: галочка, ставка или сумма, код этого заказа (кроме Card fee —
    на него ничего не начисляется). */
 const row=(key,label,body,x)=>`<div class="metric-order-charge-row ${x.enabled?'on':''}" data-order-charge="${esc(key)}"><label><input type="checkbox" ${x.enabled?'checked':''} ${onAct('change',salesSetOrderChargeEnabled,String(key),EL_CHECKED)}><b>${label}</b></label><span class="metric-charge-body">${body}</span>${key==='card'?'<span></span>':`<label class="metric-charge-code-wrap">Code${salesOrderCodeSelect(c,x,onAct('change',salesSetOrderChargeCode,String(key),EL_VALUE))}</label>`}</div>`;
 const pct=(key,field,x)=>`<label>${'Rate'}<input type="number" min="0" step="0.01" value="${x[field]}" ${onAct('change',salesSetOrderChargeValue,String(key),String(field),EL_VALUE)}><span>%</span></label>`;
 const amt=(key,field,x)=>`<label>${'Fixed amount'}<input type="number" min="0" step="0.01" value="${x[field]}" ${onAct('change',salesSetOrderChargeValue,String(key),String(field),EL_VALUE)}><span>${cur}</span></label>`;
 const own=k=>c.extra.filter(x=>x.kind===k).map(x=>row(x.id,esc(x.name),k==='percent'?pct(x.id,'value',x):amt(x.id,'value',x),x)).join('');
 const card=`<label>${'Card'}<select ${onAct('change',salesSetCardNetwork,EL_VALUE)}>${(()=>{const list=orderSetup().cardNetworks.slice();if(c.card.network&&!list.some(n=>n.id===c.card.network))list.push({id:c.card.network,name:c.card.name});return list.map(n=>`<option value="${esc(n.id)}" ${c.card.network===n.id?'selected':''}>${esc(n.name||n.id)}</option>`).join('');})()}</select></label>${pct('card','rate',c.card)}`;
 return `<p class="mut">${'Charges apply from top to bottom. Code — what is charged on it in this order. Defaults: Data → Setup.'}</p><div class="metric-order-charge-editor">
  ${row('energy','Energy Surcharge',pct('energy','rate',c.energy),c.energy)}
  ${row('hst','HST',pct('hst','rate',c.hst),c.hst)}
  ${own('percent')}
  ${row('card','Card fee',card,c.card)}
  ${row('delivery','Delivery',amt('delivery','amount',c.delivery),c.delivery)}
  ${row('skidDeposit','Skid Deposit',amt('skidDeposit','amount',c.skidDeposit),c.skidDeposit)}
  ${own('fixed')}
 </div>${salesAdjustmentsHTML()}<div class="metric-order-charge-preview">${salesCommercialOrderSummary()}</div>`;
}
function salesColumnsPanel(){
 const p=salesLoadViewPrefs();
 const order=salesOrderColumnOrder().filter(salesMetricAllowed),rows=order.map((key,i)=>{const c=SALES_METRIC_COLUMNS.find(x=>x.key===key)||SALES_ORDER_BASE_COLUMNS.find(x=>x.key===key),metric=SALES_METRIC_COLUMNS.some(x=>x.key===key);return `<div class="metric-column-row" draggable="true" ${onAct('dragstart',salesMetricDragStart,EVENT,String(c.key))} ${onAct('dragend',salesMetricDragEnd,EVENT)} ${onAct('dragover',actPrevent,EVENT)} ${onAct('drop',salesMetricDrop,EVENT,String(c.key))}><span class="metric-drag" title="${'Drag column'}">⋮⋮</span><span data-raw>${c.label}</span><span class="metric-move"><button type="button" aria-label="Move ${c.label} left" ${i===0?'disabled':''} ${onAct('click',salesMoveMetricColumn,String(c.key),-1)}>←</button><button type="button" aria-label="Move ${c.label} right" ${i===order.length-1?'disabled':''} ${onAct('click',salesMoveMetricColumn,String(c.key),1)}>→</button></span>${metric?['screen'].map(ctx=>`<label><input type="checkbox" aria-label="${ctx} ${c.label}" ${salesMetricColumnsFor(ctx).some(x=>x.key===c.key)?'checked':''} ${onAct('change',salesSetMetricColumn,String(ctx),String(c.key),EL_CHECKED)}></label>`).join(''):`<span class="metric-required" title="${'Required order column'}">●</span>`}</div>`;}).join('');
 return `<label class="metric-profile">${'View preferences for'}<select ${onAct('change',salesSetViewProfile,EL_VALUE)}><option value="browser">${'This browser'}</option>${(DB.user||[]).map(u=>`<option data-raw value="${esc(u.viewProfileId)}" ${p.active===u.viewProfileId?'selected':''}>${esc(u.name)}</option>`).join('')}</select></label><p class="mut">${'Visibility, order and widths save automatically in this browser. Drag a row or use the arrows.'}</p><div class="metric-column-grid"><div class="metric-column-head"><span></span><span>${'Column'}</span><span>${'Order'}</span><b>${'Screen'}</b></div>${rows}</div><div class="sl-actions metric-column-actions"><button type="button" class="sl-btn" data-standard-view ${onAct('click',salesResetMetricColumns,'screen')}>Standard view</button><button type="button" class="sl-btn" data-reset-widths ${cwFixed('lines')?'':'disabled'} ${onAct('click',salesResetLineWidths)}>Reset widths</button></div>${salesViewSaveFailed?`<p class="metric-incomplete">${'Browser preferences could not be saved. Selections apply until this page closes.'}</p>`:''}`;
}
function salesAreaPanel(line){
 const a=salesLineAreas(line,soDraft);
 return `<div class="metric-explanation"><p>${'Areas are per unit. Qty does not change a single unit’s area.'}</p><dl><dt>Actual Area</dt><dd>${a.valid?a.actual.toFixed(4):'—'} ft²</dd>${a.valid&&a.cut?`<dt>Cutting rectangle</dt><dd data-area-cut>${esc(dimIn(a.cut.finished.w))} × ${esc(dimIn(a.cut.finished.h))}${['left','right','top','bottom'].filter(k=>a.cut.borders[k]>0).map(k=>' + '+k+' '+esc(dimIn(a.cut.borders[k]))).join('')} → ${esc(dimIn(a.cut.w))} × ${esc(dimIn(a.cut.h))}</dd>`:''}<dt>Rounded Area</dt><dd>${a.valid?`${a.roundedWidth} × ${a.roundedHeight}″ ÷ 144 → ${a.rounded.toFixed(1)} ft²`:'—'}</dd><dt>Billable Area</dt><dd>${a.valid?a.billable.toFixed(1):'—'} ft²${a.minArea?' · '+esc(a.minArea.name):''}</dd></dl><p>${'Actual Area is the finished contour area. Rounded Area uses bounding dimensions, each rounded up to a whole inch, then rounds the area to one decimal place. A shape uses its cutting rectangle: finished size plus the Safety Border of its shape. Billable Area applies the billing minimum.'}</p><p>${'Materials and Shape Unit use Billable Area. Edges use length, per-piece work uses quantity, and surface treatments retain their processing area. Weight uses actual geometry.'}</p></div>`;
}
/* Цена руками: своя цена юнита вместо расчёта, в любой строке, даже в батче
   и после выдачи. Clear возвращает расчёт. */
function salesSetLinePriceManual(lineId,value){
 const l=soDraft&&(soDraft.lines||[]).find(x=>x.id===lineId);if(!l)return;
 if(String(value).trim()===''){delete l.priceManual;}else{const n=salesNonNegOrNull(value);if(n==null){alert('Enter a price of zero or greater.');render();return;}l.priceManual=n;}
 touch();render();
}
function salesPriceManualHTML(line,p,cur){
 const on=line.priceManual!=null,calc=p.manual?p.computedUnit:p.unit;
 return `<div class="metric-manual${on?' on':''}" data-price-manual><label>Price by hand<input type="number" min="0" step="0.01" data-price-manual-input value="${on?esc(line.priceManual):''}" placeholder="${calc==null?'':calc.toFixed(2)}" ${onAct('change',salesSetLinePriceManual,String(line.id??''),EL_VALUE)}><span>${cur} / unit</span></label>${on?`<button type="button" class="sm" data-price-manual-clear ${onAct('click',salesSetLinePriceManual,String(line.id??''),'')}>Clear</button>`:''}<small>${on?'Calculated '+(calc==null?'—':calc.toFixed(2)+' '+cur):'Empty — calculated price'}</small></div>`;
}
/* Части материалов, когда у айтема своя единица продажи или минимум, и
   всегда — части обвязки по рецепту (этап 3 плана Master Data). */
function salesMaterialRowsHTML(p){
 if(!(p.materialRows||[]).some(r=>r.special||r.cavity!=null))return '';
 const unit=u=>{const x=mdUnit(u);return x?x.nameEn:u;},num=v=>v==null?'—':(Math.round(v*1000)/1000).toString();
 return `<div class="metric-material-rows mut" data-material-rows>${p.materialRows.map(r=>`<div class="metric-price-row"><span>${esc(r.label)} · ${r.price==null?'no price':esc(r.price.toFixed(2))+' / '+esc(unit(r.unit))+' × '+esc(num(r.qty))}${r.note?` <span class="pill warn">${esc(r.note)}</span>`:''}</span><b data-raw>${r.amount==null?'—':r.amount.toFixed(2)}</b></div>`).join('')}</div>`;
}
function salesPricePanel(line){
 const p=salesLineCommercialPrice(line,soDraft),cur=esc(soDraft.currency),row=(label,value)=>`<div class="metric-price-row"><span>${label}</span><b data-raw>${value==null?'—':value.toFixed(2)+' '+cur}</b></div>`;
 return salesPriceManualHTML(line,p,cur)+`<p class="mut">${'Calculation for one finished unit'}</p>${row('Materials'+((p.materialRows||[]).some(r=>r.special||r.cavity!=null)?'':` · ${p.materialRate.toFixed(2)} × ${p.areas.billable==null?'—':p.areas.billable.toFixed(1)} ft²`),p.missingMaterials||p.unsupportedCurrency?null:p.materials)}${salesMaterialRowsHTML(p)}${row('Services and processing',p.missingServices||p.unsupportedCurrency?null:p.services)}${row('Base unit price',p.missingMaterials||p.missingServices||p.unsupportedCurrency?null:p.base)}${p.adjustments.map(a=>row(`${esc(a.label)} · +${a.percent}% × ${a.base.toFixed(2)}`,p.complete?a.amount:null)).join('')}${row('Unit Price',p.unit)}${row('Line Total · Qty '+p.qty,p.line)}${p.unsupportedCurrency?`<p class="metric-incomplete">${'Catalog prices are in CAD. USD totals require a defined currency conversion; CAD amounts are not relabelled as USD.'}</p>`:''}${!p.complete?`<p class="metric-incomplete">${'Calculation incomplete: check dimensions and material / service prices.'}</p>`:''}<p class="mut">${'Surcharges from Data → Works. Before energy surcharge, tax and delivery.'}</p><button type="button" ${onAct('click',salesMetricsToServices,String(line.id??''))}>${'Open services'}</button>`;
}
/* Надбавки — работы Data → Works с правилом. Окно показывает каталог этого
   заказа (сохранённый — снимок на Save) и числа самого заказа: процент,
   минимальную площадь и порог площади меняют только для этого заказа
   (пункт 15 плана, владелец 29.10.2026; вид — вариант 1 с включателем из
   варианта 3). Data → Works, прайсы и другие заказы не меняются. Пустое поле
   или Reset — каталог; 0 или выключатель — надбавка не идёт в цену. */
let salesSurchargeError=null;
function salesOrderSurchargeCount(o){const own=o&&o.surchargeRates;return own?salesSurchargeCatalog(o).filter(x=>own[x.id]).length:0;}
function salesSurchargeLocked(){return !soDraft||salesOrderReadOnly(soDraft)||typeof salesSaveJob!=='undefined'&&!!salesSaveJob;}
function salesSurchargeEdit(id,fn){
 if(salesSurchargeLocked())return;
 const all=Object.assign({},soDraft.surchargeRates||{}),x=Object.assign({},all[id]||{});
 fn(x);
 if(Object.keys(x).length)all[id]=x;else delete all[id];
 if(Object.keys(all).length)soDraft.surchargeRates=all;else delete soDraft.surchargeRates;
 render();
}
function salesSetOrderSurcharge(id,field,value){
 if(!['value','areaOver','areaUnder'].includes(field))return;
 const txt=String(value==null?'':value).trim(),n=Number(txt);
 if(txt!==''&&(!Number.isFinite(n)||n<0||field!=='value'&&n===0)){salesSurchargeError={id,field,text:field==='value'?'Enter 0 or more':'Enter more than 0'};render();return;}
 salesSurchargeError=null;
 salesSurchargeEdit(id,x=>{
  if(txt===''){delete x[field];return;}
  if(field==='value'&&n===0){x.off=true;delete x.value;return;}
  x[field]=Math.round(n*10000)/10000;if(field==='value')delete x.off;
 });
}
function salesSetOrderSurchargeOn(id,on){salesSurchargeError=null;salesSurchargeEdit(id,x=>{if(on)delete x.off;else x.off=true;});}
function salesResetOrderSurcharge(id){salesSurchargeError=null;salesSurchargeEdit(id,x=>{Object.keys(x).forEach(k=>delete x[k]);});}
function salesSurchargeInput(x,field,own,locked){
 const err=salesSurchargeError&&salesSurchargeError.id===x.id&&salesSurchargeError.field===field?salesSurchargeError.text:'';
 const set=own&&own[field]!=null,catalog=field==='value'?x.value:x.rule[field];
 return `<input type="text" inputmode="decimal" class="${set?'own':''}${err?' bad':''}" data-surcharge-input="${esc(x.id)}:${field}" aria-label="${esc(x.name)} ${field==='value'?'order value':field==='areaOver'?'area over':'area under'}" value="${set?esc(own[field]):''}" placeholder="${esc(catalog)}" ${locked?'disabled':''} ${onAct('change',salesSetOrderSurcharge,String(x.id??''),String(field),EL_VALUE)}>${err?`<em class="metric-surcharge-error" data-surcharge-error>${esc(err)}</em>`:''}`;
}
/* Minimum area по макапам и по составу макапа (владелец, 08.11.2026): на
   виду общее число, «▸ By makeup» раскрывает макапы этого заказа, «▸» у
   макапа — стекло, плёнку и распорку. Пустое поле — число уровнем выше.
   Расчёт — salesMinAreaFor / salesMinAreaParts (erp/sales/line-metrics). */
let salesMinAreaOpen=false;const salesMinAreaOpenMk=new Set();
function salesMinAreaToggle(mid){if(mid){if(salesMinAreaOpenMk.has(mid))salesMinAreaOpenMk.delete(mid);else salesMinAreaOpenMk.add(mid);}else salesMinAreaOpen=!salesMinAreaOpen;render();}
function salesMinAreaMakeups(){const used=new Set((soDraft&&soDraft.lines||[]).map(l=>l.makeupId));return (soDraft&&soDraft.makeups||[]).filter(m=>used.has(m.id));}
/* Материалы макапа, у которых минимум имеет смысл: продаются за площадь или погонную длину. */
function salesMinAreaPartList(m){
 const out=new Map(),add=(table,item,kind,where)=>{if(!item)return;const k=table+':'+item.id;if(!out.has(k))out.set(k,{key:k,table,item,kind,where:[]});out.get(k).where.push(where);};
 (m.panes||[]).forEach((p,i)=>{
  if(p.category==='laminated'){const l=p.laminated||{},gaps=salesLamGaps(p);salesLamSides(p).forEach((k,j)=>{add('glassProduct',glassProductById(l[k]&&l[k].glassProductId),'Glass','Lite '+(i+1)+salesLamLetter(p,k));(gaps[j]||[]).forEach(f=>add('interlayerProduct',mdById('interlayerProduct',f.productId),'Interlayer','Lite '+(i+1)));});}
  else add('glassProduct',glassProductById(p.glassProductId),'Glass','Lite '+(i+1));
 });
 (m.cavities||[]).forEach((c,i)=>add('spacerVariant',mdById('spacerVariant',c.spacerVariantId),'Spacer','Cavity '+(i+1)));
 return [...out.values()].map(x=>{const r=salesItemSaleRules(x.table,x.item),calc=(mdUnit(r.unit)||{calc:'area'}).calc;return Object.assign(x,{unit:r.unit,calc,catalogMin:r.minArea});}).filter(x=>x.calc==='area'||x.calc==='linear');
}
function salesSetMinAreaOverride(id,mid,part,value){
 const txt=String(value==null?'':value).trim(),n=Number(txt),field='mk:'+mid+':'+(part||'');
 if(txt!==''&&(!Number.isFinite(n)||n<0)){salesSurchargeError={id,field,text:'Enter 0 or more'};render();return;}
 salesSurchargeError=null;
 salesSurchargeEdit(id,x=>{
  const bm=Object.assign({},x.byMakeup||{}),e=Object.assign({},bm[mid]||{});
  if(part){const ps=Object.assign({},e.parts||{});if(txt==='')delete ps[part];else ps[part]=Math.round(n*10000)/10000;if(Object.keys(ps).length)e.parts=ps;else delete e.parts;}
  else if(txt==='')delete e.value;else e.value=Math.round(n*10000)/10000;
  if(Object.keys(e).length)bm[mid]=e;else delete bm[mid];
  if(Object.keys(bm).length)x.byMakeup=bm;else delete x.byMakeup;
 });
}
function salesMinAreaInput(x,mid,part,own,placeholder,unit,locked){
 const field='mk:'+mid+':'+(part||''),err=salesSurchargeError&&salesSurchargeError.id===x.id&&salesSurchargeError.field===field?salesSurchargeError.text:'';
 return `<span class="metric-surcharge-rate"><span><input type="text" inputmode="decimal" class="${own!=null?'own':''}${err?' bad':''}" data-minarea-input="${esc(mid)}:${esc(part||'')}" aria-label="${esc(x.name)} ${part?'item':'makeup'} minimum" value="${own!=null?esc(own):''}" placeholder="${esc(placeholder)}" ${locked?'disabled':''} ${onAct('change',salesSetMinAreaOverride,String(x.id??''),String(mid??''),String((part||'')??''),EL_VALUE)}><i>${esc(unit)}</i></span>${own!=null?'<small class="sales-rate-origin order">ORDER</small>':''}${err?`<em class="metric-surcharge-error" data-surcharge-error>${esc(err)}</em>`:''}</span>`;
}
function salesMinAreaRows(x,eff,o,locked,mks){
 const plural=(n,w)=>n+' '+w+(n===1?'':'s'),bm=o&&o.byMakeup||{};
 return mks.map(m=>{
  const e=bm[m.id]||{},v=salesMinAreaFor(eff,m.id),ls=(soDraft.lines||[]).filter(l=>l.makeupId===m.id),open=salesMinAreaOpenMk.has(m.id);
  const raised=ls.filter(l=>{const a=salesLineAreas(l,soDraft);return a.minArea&&a.minArea.id===x.id;}).length;
  const head=`<div class="metric-surcharge-row minarea-mk" data-minarea-makeup="${esc(m.id)}"><span></span><span class="minarea-name"><button type="button" class="minarea-tog" ${onAct('click',salesMinAreaToggle,String(m.id??''))}>${open?'▾':'▸'}</button> <span class="mono">${esc(salesMakeupSummary(m))}</span> <small>· ${plural(ls.length,'line')}</small></span><span class="mut">${esc(eff.value)} ft²</span>${salesMinAreaInput(x,m.id,'',e.value,String(eff.value),'ft²',locked)}<span class="metric-surcharge-effect">${!(v>0)?'<span class="mut">No minimum</span>':raised?`${plural(raised,'line')} at ${esc(v)} ft²`:`<span class="mut">No lines under ${esc(v)} ft²</span>`}</span><button type="button" class="sm" ${e.value!=null&&!locked?'':'disabled'} ${onAct('click',salesSetMinAreaOverride,String(x.id??''),String(m.id??''),'','')}>Reset</button></div>`;
  if(!open)return head;
  const ps=e.parts||{};
  return head+salesMinAreaPartList(m).map(p=>{
   const own=ps[p.key],name=p.table==='glassProduct'?glassShortName(p.item)||p.item.name:p.table==='interlayerProduct'?p.item.code||p.item.name:p.item.name||p.item.code,unit=p.calc==='area'?'ft²':p.unit;
   const hit=own==null?0:ls.filter(l=>{const a=salesLineAreas(l,soDraft);if(!a.valid)return false;return p.calc==='area'?a.rounded<own:salesSaleQty({unit:p.unit},a,null)<own;}).length;
   const effect=own==null?`<span class="mut">${p.calc==='area'?'As makeup':'—'}</span>`:hit?`${plural(hit,'line')} at ${esc(own)} ${esc(unit)}`:`<span class="mut">No lines under ${esc(own)} ${esc(unit)}</span>`;
   return `<div class="metric-surcharge-row minarea-part" data-minarea-part="${esc(p.key)}"><span></span><span><span class="mono">${esc(name)}</span><em class="minarea-kind">${p.kind}</em></span><span>${esc(p.where.join(', '))}${p.calc==='linear'?' · sold by '+esc(p.unit):''}</span><span class="mut">${p.calc==='area'&&p.catalogMin!=null?'min '+esc(p.catalogMin)+' ft²':'—'}</span>${salesMinAreaInput(x,m.id,p.key,own,p.calc==='area'?String(v):'',unit,locked)}<span class="metric-surcharge-effect">${effect}</span>${own!=null?`<button type="button" class="sm" ${locked?'disabled':''} ${onAct('click',salesSetMinAreaOverride,String(x.id??''),String(m.id??''),String(p.key??''),'')}>Reset</button>`:'<span></span>'}</div>`;
  }).join('');
 }).join('');
}
/* Минимум площади этого заказа по макапам (владелец 17.11.2026): у каждого
   айтема и работы свой минимум из карточки; число заказа главнее — «написал 1,
   значит 1 ft², а не 4». На виду, без раскрытия. Хранение — order.minArea
   (sales/data normalizeSalesOrderMinArea), расчёт — salesOrderMinFor. */
function salesOrderMinParts(m){
 const out=salesMinAreaPartList(m).filter(p=>p.calc==='area').map(p=>Object.assign(p,{name:p.table==='glassProduct'?glassShortName(p.item)||p.item.name:p.table==='interlayerProduct'?p.item.code||p.item.name:p.item.name||p.item.code}));
 const add=(table,id,kind,where)=>{const x=mdById(table,id);if(!x)return;const key=table+':'+x.id,hit=out.find(p=>p.key===key);if(hit){if(!hit.where.includes(where))hit.where.push(where);return;}
  if(salesGlazeUnit(salesItemSaleRules(table,x,'sqft').unit)!=='sqft')return;out.push({key,table,item:x,kind,where:[where],name:x.name||x.code,catalogMin:x.minAreaFt2==null?null:x.minAreaFt2});};
 (m.panes||[]).forEach((p,i)=>{
  if(p.category==='spandrel')add('spandrelProduct',p.spandrel&&p.spandrel.productId,'Spandrel','Lite '+(i+1));
  if(p.category==='vision'&&p.visionType==='frit')add('fritProduct',p.frit&&p.frit.productId,'Frit','Lite '+(i+1));
  if(p.category==='laminated')salesLamSides(p).forEach(k=>{const ply=p.laminated[k];if(ply&&ply.frit&&ply.frit.enabled)add('fritProduct',ply.frit.productId,'Frit','Lite '+(i+1)+salesLamLetter(p,k));});
 });
 /* Работы Works за ft², которые есть в строках этого макапа. */
 const seen=new Set();
 (soDraft.lines||[]).filter(l=>l.makeupId===m.id).forEach(l=>{let rows=[];try{rows=salesLineChargeRowsRaw(l,undefined,soDraft)||[];}catch(e){rows=[];}
  rows.forEach(r=>{if(!r||r.unit!=='ft²'||!r.svc||String(r.key).indexOf('GLAZE:')===0||seen.has(r.svc))return;const w=salesServiceRateRow(r.svc);if(!w)return;seen.add(r.svc);
   out.push({key:'serviceRate:'+w.id,table:'serviceRate',item:w,kind:'Work',where:['Works'],name:w.name||w.id,catalogMin:w.minAreaFt2==null?null:w.minAreaFt2});});});
 return out;
}
function salesSetOrderMin(mid,key,value){
 if(salesSurchargeLocked())return;
 const txt=String(value==null?'':value).trim(),n=Number(txt);
 if(txt!==''&&(!Number.isFinite(n)||n<0)){salesSurchargeError={id:'min',field:mid+':'+key,text:'Enter 0 or more'};render();return;}
 salesSurchargeError=null;
 const all=Object.assign({},soDraft.minArea||{}),e=Object.assign({},all[mid]||{});
 if(txt==='')delete e[key];else e[key]=Math.round(n*10000)/10000;
 if(Object.keys(e).length)all[mid]=e;else delete all[mid];
 if(Object.keys(all).length)soDraft.minArea=all;else delete soDraft.minArea;
 render();
}
function salesOrderMinPanel(){
 const mks=salesMinAreaMakeups(),locked=salesSurchargeLocked(),own=soDraft.minArea||{};
 /* Заказ, сохранённый с общим минимумом (снимок надбавки Minimum area), считает
    по нему — у него прежняя строка «By makeup» ниже, без второй таблицы. */
 if(!mks.length||salesSurcharges(soDraft).some(x=>x.rule&&x.rule.kind==='minArea'))return '';
 const plural=(n,w)=>n+' '+w+(n===1?'':'s');
 const rows=mks.map(m=>{
  const ls=(soDraft.lines||[]).filter(l=>l.makeupId===m.id),mine=own[m.id]||{},parts=salesOrderMinParts(m);
  const head=`<div class="metric-surcharge-row minarea-mk" data-order-min-makeup="${esc(m.id)}"><span></span><span class="minarea-name"><span class="mono">${esc(salesMakeupSummary(m))}</span> <small>· ${plural(ls.length,'line')}</small></span><span></span><span></span><span></span><span></span></div>`;
  return head+parts.map(p=>{
   const v=mine[p.key],eff=v!=null?v:p.catalogMin,err=salesSurchargeError&&salesSurchargeError.id==='min'&&salesSurchargeError.field===m.id+':'+p.key?salesSurchargeError.text:'';
   const hit=eff==null?0:ls.filter(l=>{const a=salesLineAreas(l,soDraft);return a.valid&&a.rounded<eff;}).length;
   const effect=eff==null?'<span class="mut">By real area</span>':hit?`${plural(hit,'line')} at ${esc(eff)} ft²`:`<span class="mut">No lines under ${esc(eff)} ft²</span>`;
   return `<div class="metric-surcharge-row minarea-part" data-order-min="${esc(p.key)}"><span></span><span><span class="mono">${esc(p.name)}</span><em class="minarea-kind">${esc(p.kind)}</em></span><span>${esc(p.where.join(', '))}</span><span class="mut">${p.catalogMin!=null?esc(p.catalogMin)+' ft²':'—'}</span><span class="metric-surcharge-rate"><span><input type="text" inputmode="decimal" class="${v!=null?'own':''}${err?' bad':''}" data-order-min-input="${esc(m.id)}|${esc(p.key)}" aria-label="${esc(p.name)} minimum" value="${v!=null?esc(v):''}" placeholder="${p.catalogMin!=null?esc(p.catalogMin):'—'}" ${locked?'disabled':''} ${onAct('change',salesSetOrderMin,String(m.id??''),String(p.key??''),EL_VALUE)}><i>ft²</i></span>${v!=null?'<small class="sales-rate-origin order">ORDER</small>':''}${err?`<em class="metric-surcharge-error">${esc(err)}</em>`:''}</span><span class="metric-surcharge-effect">${effect}</span>${v!=null?`<button type="button" class="sm" ${locked?'disabled':''} ${onAct('click',salesSetOrderMin,String(m.id??''),String(p.key??''),'')}>Reset</button>`:'<span></span>'}</div>`;
  }).join('');
 }).join('');
 return `<div class="metric-surcharge-table metric-order-min" data-order-min-list><div class="metric-surcharge-row head"><span></span><span>Minimum area</span><span>Where</span><span>Card</span><span>This order</span><span>Lines</span><span></span></div>${rows}</div><div class="metric-surcharge-foot"><span><b>Empty</b> — card · <b>0</b> — by real area</span></div>`;
}
function salesRulePanel(){
 const rows=salesSurchargeCatalog(soDraft),own=soDraft.surchargeRates||{},cur=esc(soDraft.currency||'CAD'),locked=salesSurchargeLocked();
 const groups=new Map(salesOrderCommercialAdjustments(soDraft).map(g=>[g.key,g])),total=salesMoney([...groups.values()].reduce((n,g)=>n+g.total,0));
 const mks=salesMinAreaMakeups();
 const minLines=id=>(soDraft.lines||[]).filter(l=>{const a=salesLineAreas(l,soDraft);return a.minArea&&a.minArea.id===id;}).length;
 const plural=(n,w)=>n+' '+w+(n===1?'':'s');
 const row=x=>{
  const o=own[x.id]||null,eff=salesSurcharges(soDraft).find(y=>y.id===x.id)||null,on=!!eff,min=x.rule.kind==='minArea',unit=min?'ft²':'%';
  const types=x.rule.unitTypes&&x.rule.unitTypes.length?x.rule.unitTypes.map(t=>t[0].toUpperCase()+t.slice(1)).join(' / ')+' units':'Any unit';
  const applies=types+(x.rule.areaOver!=null?`, area &gt; ${salesSurchargeInput(x,'areaOver',o,locked)} ft²`:'')+(x.rule.areaUnder!=null?`, area &lt; ${salesSurchargeInput(x,'areaUnder',o,locked)} ft²`:'');
  const ownTop=o&&(o.value!=null||o.areaOver!=null||o.areaUnder!=null),tag=!on?['off','OFF']:ownTop?['order','ORDER']:x.from?['list','LIST']:['catalog','CATALOG'];
  const g=groups.get('svc:'+x.id),lines=min&&on?minLines(x.id):0;
  const effect=!on?'<span class="mut">Off · not charged</span>':min?(lines?(eff.byMakeup?`${plural(lines,'line')} raised`:`${plural(lines,'line')} at ${esc(eff.value)} ft²`):`<span class="mut">No lines under ${esc(eff.value)} ft²</span>`)
   :g?`<small>${plural(g.lines,'line')} · ${plural(g.qty,'unit')}</small><b data-raw>${g.incomplete?'—':'+'+g.total.toFixed(2)+' '+cur}</b>`:'<span class="mut">Not in this order</span>';
  return `<div class="metric-surcharge-row${on?'':' off'}" data-surcharge="${esc(x.id)}"><label class="ncr-switch" title="${on?'On':'Off'}"><input type="checkbox" role="switch" aria-label="${esc(x.name)} on" ${on?'checked':''} ${locked?'disabled':''} ${onAct('change',salesSetOrderSurchargeOn,String(x.id??''),EL_CHECKED)}><span></span></label><span><b>${esc(x.name)}</b><small>${min?'Billable area per unit':'% of unit price'}</small>${min&&on&&mks.length?`<button type="button" class="minarea-tog" data-minarea-toggle ${onAct('click',salesMinAreaToggle,'')}>${salesMinAreaOpen?'▾':'▸'} By makeup · ${mks.length}</button>`:''}</span><span class="metric-surcharge-applies">${applies}</span><span data-raw>${esc(salesSurchargeShown(x))}${x.from?`<small>${esc(priceListName(x.from))}</small>`:''}</span><span class="metric-surcharge-rate"><span>${salesSurchargeInput(x,'value',o,locked)}<i>${unit}</i></span><small class="sales-rate-origin ${tag[0]}">${tag[1]}</small></span><span class="metric-surcharge-effect">${effect}</span><button type="button" class="sm" ${o&&!locked?'':'disabled'} ${onAct('click',salesResetOrderSurcharge,String(x.id??''))}>Reset to Catalog</button></div>`+(min&&on&&salesMinAreaOpen?salesMinAreaRows(x,eff,o,locked,mks):'');
 };
 return `<div class="metric-surcharges" data-surcharge-list><p class="mut">${'This order only. Data → Works unchanged.'}</p>${salesOrderMinPanel()}${rows.length?`<div class="metric-surcharge-table"><div class="metric-surcharge-row head"><span></span><span>Surcharge</span><span>Applies to</span><span>Catalog</span><span>Order</span><span>This order</span><span></span></div>${rows.map(row).join('')}</div><div class="metric-surcharge-foot"><span><b>Off</b> — not charged · <b>Empty</b> — Catalog</span><span>Surcharges in this order <b data-raw>${total.toFixed(2)} ${cur}</b></span></div>`:`<p class="mut">No surcharges</p>`}</div>`;
}
function salesWeightNormDisplay(row){
 if(row.rate==null)return {value:'',unit:row.unit||'',factor:1};
 if(row.unit==='kg/ft²')return {value:String(Math.round(row.rate*1000000)/1000),unit:'g/ft²',factor:1000};
 if(row.unit==='kg/unit')return {value:String(Math.round(row.rate*1000000)/1000),unit:'g/unit',factor:1000};
 return {value:String(Math.round(row.rate*1000000)/1000000),unit:row.unit||'',factor:1};
}
function salesWeightBasisDisplay(row){
 if(row.basisText)return row.basisText;
 if(!row.key||row.basis==null)return '—';
 const unit={'kg/ft²':'ft²','kg/unit':'unit','kg/m³':'m³','kg/m':'m','kg/m²':'m²'}[row.unit]||'';
 const digits=row.unit==='kg/m³'?5:row.unit==='kg/unit'?0:3;
 return row.basis.toFixed(digits)+(unit?' '+unit:'');
}
function salesWeightRow(row,index,editable){
 const d=salesWeightNormDisplay(row),norm=row.key?(editable?`<input aria-label="Weight norm ${index+1}" type="number" min="0" step="any" value="${d.value}" data-row="${index}" data-factor="${d.factor}" ${onAct('change',salesWeightNormChange,EL)}>`:d.value||'—'):'—';
 return `<tr><td>${raw(row.label)}<small>${esc(row.note)}</small></td><td data-raw>${salesWeightBasisDisplay(row)}</td><td>${norm}<small>${d.unit}</small></td><td data-raw>${row.kg==null?'—':row.kg.toFixed(3)}</td></tr>`;
}
function salesWeightPanel(line){
 const w=salesLineWeight(line,soDraft);
 return `<p>${'Calculated weight of all components in one unit. An empty norm means missing data, not zero weight.'}</p><button type="button" ${onAct('click',salesMetricsWeightsToggle)}>${salesMetricsEditWeights?'Close weight norms':'Edit weight norms'}</button>${salesMetricsEditWeights?`<p class="mut">${'Norms apply across all orders. Area norms and connectors are entered in grams; calculation converts them to kg.'}</p>`:''}<div class="metric-detail-scroll">${slFromTable('lineWeight',`<table class="metric-weight-table"><thead><tr><th>${'Component'}</th><th>${'Basis'}</th><th>${'Norm'}</th><th>kg / unit</th></tr></thead><tbody>${w.rows.map((r,i)=>salesWeightRow(r,i,salesMetricsEditWeights)).join('')}</tbody></table>`)}</div><div class="metric-price-row"><span>Unit Weight</span><b data-raw>${w.complete?w.kg.toFixed(2)+' kg':'—'}</b></div><div class="metric-price-row"><span>Line Weight · Qty ${line.qty}</span><b data-raw>${w.complete?w.lineKg.toFixed(2)+' kg':'—'}</b></div>${!w.complete?`<p class="metric-incomplete">${'Weight incomplete. Known components'}: ${w.knownKg.toFixed(2)} kg/unit · ${w.missing} ${'items need data'}</p>${w.gaps.length?`<p class="metric-incomplete" data-weight-where>${w.gaps.map(g=>esc(g.what)+' → '+esc(g.where)).join('<br>')}</p>`:''}`:''}<h4>${'Additional components'}</h4><p class="mut">${'Supplied items only: hardware, fasteners and other components. A Clamp / Hinge processing mark does not itself mean hardware is supplied.'}</p>${(line.weightExtras||[]).map((x,i)=>`<div class="metric-extra"><input aria-label="Component name ${i+1}" value="${esc(x.label)}" placeholder="Component" ${onAct('input',salesSetWeightExtra,i,'label',EL_VALUE)}><input aria-label="Component kg ${i+1}" type="number" min="0" step="any" value="${x.kg==null?'':x.kg}" placeholder="kg / unit" ${onAct('change',salesSetWeightExtra,i,'kg',EL_VALUE)}><button type="button" ${onAct('click',salesRemoveWeightExtra,i)}>×</button></div>`).join('')}<button type="button" ${onAct('click',salesAddWeightExtra)}>+ ${'Component'}</button>`;
}
function salesMetricsLine(){return soDraft&&(soDraft.lines||[]).find(l=>l.id===salesMetricsLineId);}
/* Действия окна Metrics (core/actions). */
function salesMetricsToServices(lineId){salesMetricsPanel=null;salesOpenLineServices(lineId);}
function salesMetricsWeightsToggle(){salesMetricsEditWeights=!salesMetricsEditWeights;render();}
function salesWeightNormChange(el){salesSaveWeightNorm(+el.dataset.row,el.value,+el.dataset.factor);}
function salesSaveWeightNorm(index,value,factor){
 const line=salesMetricsLine();if(!line)return;
 const row=salesLineWeight(line,soDraft).rows[index];if(!row||!row.key)return;
 const shown=mdNonNeg(value),rate=shown==null?null:shown/(factor||1);if(value.trim()!==''&&shown==null){alert('Enter a non-negative weight norm.');render();return;}
 const old=(DB.materialWeightRates||[]).find(r=>r.key===row.key);
 if(old){old.rate=rate;old.derived=false;}else DB.materialWeightRates.push({key:row.key,rate:rate,note:'',derived:false});
 /* Норма, замороженная в этом заказе, меняется вместе с общей — как правила цены. */
 if(soDraft.priceBook&&Object.prototype.hasOwnProperty.call(soDraft.priceBook,'weight:'+row.key))soDraft.priceBook['weight:'+row.key]=rate;touch();render();
}
function salesAddWeightExtra(){const l=salesMetricsLine();if(!l)return;if(!l.weightExtras)l.weightExtras=[];l.weightExtras.push({label:'',kg:null});render();}
function salesRemoveWeightExtra(i){const l=salesMetricsLine();if(l){l.weightExtras.splice(i,1);render();}}
function salesSetWeightExtra(i,key,value){const l=salesMetricsLine(),x=l&&l.weightExtras[i];if(!x)return;if(key==='label')x.label=value;else{x.kg=mdNonNeg(value);render();}}
function salesMetricsModal(){
 if(!salesMetricsPanel||!soDraft)return '';
 const panel=salesMetricsPanel,line=salesMetricsLine(),titles={columns:'Order columns',rules:'Surcharges',orderCharges:'Order charges',area:'Unit area',weight:'Unit weight',orderWeight:'Order weight',price:'Unit price'};
 if(!titles[panel]||!line&&['area','weight','price'].includes(panel))return '';
 const content=panel==='columns'?salesColumnsPanel():panel==='rules'?salesRulePanel():panel==='orderCharges'?salesOrderChargesPanel():panel==='area'?salesAreaPanel(line):panel==='weight'?salesWeightPanel(line):panel==='orderWeight'?salesOrderWeightPanel():salesPricePanel(line);
 return `<div class="sales-service-modal-back metric-modal-back" ${onActSelf('click',salesCloseMetrics)}><div role="dialog" aria-modal="true" aria-label="${esc(titles[panel])}" class="sales-service-modal metric-modal${panel==='rules'?' metric-modal-wide':''}"><div class="sales-service-modal-head"><h3>${esc(titles[panel])}${line?' · '+(soDraft.lines.indexOf(line)+1):''}</h3><button type="button" aria-label="Close" ${onAct('click',salesCloseMetrics)}>×</button></div><div class="metric-modal-body">${content}</div></div></div>`;
}
/* Refresh computed cells without replacing the input currently receiving Tab. */
function salesRefreshLineMetrics(line){return readScope(()=>salesRefreshLineLive(line));}
function salesRefreshLineLive(line){
 const tr=document.querySelector(`tr[data-metrics-line-id="${CSS.escape(line.id)}"]`);
 if(tr){
  const holder=document.createElement('tr');holder.innerHTML=salesMetricCells(line,'screen');
  const next=Array.from(holder.children);tr.querySelectorAll('td[data-metric]').forEach((cell,i)=>{if(next[i])cell.replaceWith(next[i]);});
  const services=tr.querySelector('.line-services-cell');if(services)services.innerHTML=salesLineServicesSummary(line);
 }
 const foot=document.querySelector('.sales-lines-table>tfoot');if(foot)foot.outerHTML=salesOrderLinesFoot(salesServiceFilteredEntries().map(x=>x.line),salesOrderScreenColumns());
 const total=document.querySelector('.sales-lines-block>.metric-order-total');if(total){const warning=total.previousElementSibling;if(warning&&warning.matches('[data-order-review]'))warning.remove();total.outerHTML=salesCommercialOrderSummary();}
 const prices=document.querySelector('.sales-services-order-btn .sales-order-price-summary');
 if(prices){const p=salesOrderPricingSummary(),commercial=salesOrderCommercialAdjustments(soDraft),commercialLines=commercial.reduce((n,g)=>n+g.lines,0);prices.innerHTML=`<b>${p.total.toFixed(2)} ${esc(soDraft.currency)}</b>${p.unpriced?`<small>${p.unpriced} no rate</small>`:(commercial.length?`<small>${commercialLines} price adjustment${commercialLines===1?'':'s'}</small>`:'')}`;}

}

/* Ячейка Cost / Margin строки: стекло её листов, Recut, материалы обвязки
   (erp/sales/order-cost). Прикидка до резки — est., неполная цена — Partial. */
function salesCostCell(line,c){
 const r=orderCost(soDraft),l=r&&r.lines.get(line.id);
 if(!l)return `<td class="line-metric metric-incomplete" data-metric="${c.key}"><b data-raw>—</b></td>`;
 const part=l.miss.size?`<span class="pill warn sl-partial" title="${esc([...l.miss].join(' · '))}">Partial</span>`:'';
 /* Неизвестная себестоимость — маржи нет: «—» и Partial, как в Sales (аудит 10.12.2026: было «100.0% Partial»). */
 if(c.key==='margin')return `<td class="line-metric" data-metric="margin"><b data-raw class="cost-${l.margin!=null&&l.margin<0?'bad':'ok'}">${l.miss.size?'—':esc(costPctText(l.pct))}</b>${part}</td>`;
 const note=[l.recutN?'incl. Recut':'',l.est>0?'est.':''].filter(Boolean).join(' · ');
 return `<td class="line-metric" data-metric="cost"><b data-raw>${l.cost.toFixed(2)}</b>${part}${note?`<small class="cost-note">${esc(note)}</small>`:''}</td>`;
}
