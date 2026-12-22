/* =====================================================================
   view/ncr · ncr-ui-1.0
   Одна форма на основе сохранённого заказа в двух видах: Recut — до выдачи
   (кнопка Recut, блок Recuts над Notes), NCR — после выдачи (кнопка NCR,
   окно просмотра, полоса NCR, строки в Sales). Номера G-… здесь не видны.
   IN : DB.ncr, DB.ncrReason, сохранённый заказ
   OUT: окно NCR / Recut (ncrOpenForm, ncrModalHTML, recutOrderSection, ncrView);
        запись — ncrCreate (erp/quality/ncr) и erp/quality/recut
   ===================================================================== */
let ncrForm=null,ncrViewId='';
function ncrCanOpen(o){return soEdit!=='new'&&ncrCanCreate(o);}
function recutCanOpenHere(o){return soEdit!=='new'&&recutCanOpen(o);}
function ncrOpenForm(kind){
 kind=kind==='recut'?'recut':'ncr';
 if(!soDraft||!(kind==='recut'?recutCanOpenHere(soDraft):ncrCanOpen(soDraft)))return;
 if(salesDraftHasWork()){salesDialogOpen({title:'Save the order first',buttons:[{label:'Back'}]});return;}
 const o=salesRecord(soDraft.id);
 ncrForm={kind,orderId:o.id,where:'',reasonId:'',action:NCR_REMAKE,note:'',lines:{},stamp:ncrOrderStamp(o),error:''};
 render();
}
function ncrFormClose(){ncrForm=null;render();}
function ncrFormSet(key,value){
 if(!ncrForm)return;ncrForm[key]=value;ncrForm.error='';ncrForm.warning='';
 if(key==='where')ncrForm.reasonId='';
 render();
}
function ncrFormLine(lineId,key,value,redraw){
 if(!ncrForm)return;const x=ncrForm.lines[lineId]||(ncrForm.lines[lineId]={on:false,qty:'',which:'unit'});
 x[key]=value;if(key==='on'&&value&&!x.qty)x.qty=1;if(key==='which')x.glass=[];ncrForm.error='';ncrForm.warning='';if(redraw)render();
}
/* Which ones: отметить конкретные стёкла (erp/quality/recut, recutGlassChoices); Affected — сколько отмечено. */
function recutPickGlass(lineId,id,on){
 const x=ncrForm&&ncrForm.lines[lineId];if(!x)return;const s=new Set(x.glass||[]);if(on)s.add(id);else s.delete(id);
 x.glass=[...s];x.qty=x.glass.length||1;ncrForm.error='';render();
}
function recutPickHTML(f,o){
 return o.lines.map((l,i)=>{const x=f.lines[l.id];if(!x||!x.on)return '';const list=recutGlassChoices(o,l,x.which);if(!list.length)return '';const on=new Set(x.glass||[]);
  return `<div class="recut-pick" data-recut-pick="${esc(l.id)}"><div class="ncr-label">LINE ${i+1} · WHICH ONES</div><div class="recut-pick-list">${list.map(c=>`<label class="${on.has(c.id)?'on':''}"><input type="checkbox" data-recut-glass="${esc(c.id)}" ${on.has(c.id)?'checked':''} ${onAct('change',recutPickGlass,String(l.id),String(c.id),EL_CHECKED)}><b class="mono">${esc(c.id)}</b>${c.at?`<small>${esc(c.at)}</small>`:''}</label>`).join('')}</div>${on.size?'':'<small class="mut">Not marked — the order can ship without it.</small>'}</div>`;}).join('');
}
function ncrFormCreate(){
 if(!ncrForm)return;const lines={};Object.keys(ncrForm.lines).forEach(id=>{const x=ncrForm.lines[id];lines[id]=Object.assign({},x,{qty:String(x.qty).trim()===''?NaN:Number(x.qty)});});
 const recut=ncrForm.kind==='recut';
 /* NCR на место, до которого стекло ещё не дошло: сначала предупреждение, второе нажатие создаёт. */
 if(!recut&&!ncrForm.warning){const w=ncrStageWarning(salesRecord(ncrForm.orderId),Object.assign({},ncrForm,{lines}));if(w&&ncrReasonsFor(ncrForm.where,{activeOnly:true}).some(r=>r.id===ncrForm.reasonId)){ncrForm.warning=w;render();return;}}
 const res=recut?recutCreate(Object.assign({},ncrForm,{lines})):ncrCreate(Object.assign({},ncrForm,{lines,source:'Customer claim'}));
 if(res.error){ncrForm.error=res.error;render();return;}
 ncrForm=null;if(!recut)ncrViewId=res.ncr.id;render();
}
function ncrView(id){if(!ncrFind(id))return;ncrForm=null;ncrViewId=id;salesListMenu=null;render();}
function ncrViewClose(){ncrViewId='';render();}
function ncrOpenOrder(id){
 if(!salesRecord(id))return;
 if(soDraft&&soDraft.id===id){ncrViewId='';ncrForm=null;tab='sales';render();return;}
 salesLeaveDraft(()=>{ncrViewId='';ncrForm=null;tab='sales';salesOrderEdit(id);});
}
function ncrEffectText(f,o){
 const picked=o.lines.filter(l=>f.lines[l.id]&&f.lines[l.id].on);
 const remake=f.kind!=='recut'&&f.action===NCR_REMAKE;
 const n=picked.reduce((s,l)=>{const x=f.lines[l.id],q=Number(x.qty)||0;return s+(remake?q:q*ncrGlassKeys(o,l,x.which||'unit').length);},0);
 if(f.kind==='recut')return (n?n+' pcs':'Recut')+' → glass queue';
 if(f.action===NCR_REMAKE)return 'New order'+(n?' · '+n+' unit'+(n===1?'':'s'):'')+' · $0';
 return '';
}
function ncrFormHTML(){
 const f=ncrForm,o=salesRecord(f.orderId);if(!o){ncrForm=null;return '';}
 const recut=f.kind==='recut',places=ncrWhereList(),reasons=f.where?ncrReasonsFor(f.where,{activeOnly:true}):[],remake=!recut&&f.action===NCR_REMAKE;
 const glassCodes=l=>{const m=salesMakeupById(o,l.makeupId);return m?(m.panes||[]).map(ncrPaneCode).join(' / '):'—';};
 const rows=o.lines.map((l,i)=>{
  const x=f.lines[l.id]||{on:false,qty:'',which:'unit'},opts=ncrLiteOptions(o,l);
  return `<tr data-ncr-line="${esc(l.id)}" class="${x.on?'on':''}"><td><input type="checkbox" data-ncr-line-on ${x.on?'checked':''} aria-label="Line ${i+1} affected" ${onAct('change',ncrFormLine,String(l.id??''),'on',EL_CHECKED,true)}></td>
   <td>Line ${i+1}${l.mark?' · '+esc(l.mark):''}</td><td class="nowrap">${esc(dimIn16(l.width16/16))} × ${esc(dimIn16(l.height16/16))}</td><td>${esc(glassCodes(l))}</td><td class="n">${l.qty}</td>
   <td><input type="number" min="1" max="${l.qty}" step="1" inputmode="numeric" data-ncr-line-qty value="${esc(x.qty)}" ${x.on?'':'disabled'} aria-label="Affected on line ${i+1}" ${onAct('input',ncrFormLine,String(l.id??''),'qty',EL_VALUE)}></td>
   <td><select data-ncr-line-which ${x.on&&!remake&&opts.length>1?'':'disabled'} aria-label="Which glass on line ${i+1}" ${onAct('change',ncrFormLine,String(l.id??''),'which',EL_VALUE,true)}>${(remake?[opts[0]]:opts).map(v=>`<option value="${esc(v.value)}" ${String(x.which)===v.value?'selected':''}>${esc(v.label)}</option>`).join('')}</select></td></tr>`;
 }).join('');
 return `<div class="sales-service-modal-back sales-dialog-back" ${onActSelf('click',ncrFormClose)}><div class="sales-service-modal sales-dialog ncr-modal" role="dialog" aria-modal="true" aria-label="${recut?'Recut':'New NCR'}">
  <div class="sales-service-modal-head"><h3>${recut?'Recut':'New NCR'} · Order ${esc(o.businessNumber)}</h3><button type="button" aria-label="Close" ${onAct('click',ncrFormClose)}>×</button></div>
  <div class="sales-dialog-body ncr-form">
   <p class="mut">${esc([salesCustomerDisplay(o.customerId),o.customerPo,salesStatusLabel(o)].filter(Boolean).join(' · '))}</p>
   <div><div class="ncr-label">AFFECTED GLASS</div><div class="ncr-lines-wrap">${slFromTable('ncrLines',`<table class="ncr-lines"><thead><tr><th></th><th>Line</th><th>Size</th><th>Glass</th><th class="n">Qty</th><th>Affected</th><th>Which glass</th></tr></thead><tbody>${rows}</tbody></table>`)}</div></div>
   ${recut?recutPickHTML(f,o):''}
   <div class="ncr-pick${recut?' ncr-pick-two':''}">
    <label><span class="ncr-label">WHERE</span><select data-ncr-where-select ${onAct('change',ncrFormSet,'where',EL_VALUE)}><option value="">Choose…</option>${places.map(w=>`<option value="${esc(w.code)}" ${f.where===w.code?'selected':''}>${esc(w.code===NCR_OFFICE?'Office':w.code+' · '+w.name)}</option>`).join('')}</select></label>
    <label><span class="ncr-label">WHAT HAPPENED</span><select data-ncr-reason-select ${f.where?'':'disabled'} ${onAct('change',ncrFormSet,'reasonId',EL_VALUE)}><option value="">${f.where?'Choose…':'Choose where first'}</option>${reasons.map(r=>`<option value="${esc(r.id)}" ${f.reasonId===r.id?'selected':''}>${esc(r.name)}</option>`).join('')}</select></label>
    ${recut?'':`<label><span class="ncr-label">ACTION</span><select data-ncr-action-select ${onAct('change',ncrFormSet,'action',EL_VALUE)}>${ncrActionsActive().concat(ncrForm&&ncrForm.action&&!ncrActionsActive().includes(ncrForm.action)?[ncrForm.action]:[]).map(a=>`<option value="${esc(a)}" ${f.action===a?'selected':''}>${esc(a)}</option>`).join('')}</select></label>`}
   </div>
   <label><span class="ncr-label">NOTE</span><textarea rows="2" data-ncr-note maxlength="500" ${onAct('input',ncrFormNote,EL_VALUE)}>${esc(f.note)}</textarea></label>
   ${ncrEffectText(f,o)?`<div class="sales-quote-note ncr-effect" data-ncr-effect>${esc(ncrEffectText(f,o))}</div>`:''}
   ${f.warning?`<div class="ncr-warning" role="alert" data-ncr-warning>⚠ ${esc(f.warning)}</div>`:''}
   ${f.error?`<div class="ncr-error" role="alert" data-ncr-error>${esc(f.error)}</div>`:''}
  </div>
  <div class="sales-dialog-actions"><button type="button" ${onAct('click',ncrFormClose)}>Cancel</button><button type="button" class="pri" data-ncr-create ${onAct('click',ncrFormCreate)}>${recut?'Create recut':f.warning?'Create anyway':'Create NCR'}</button></div></div></div>`;
}
function ncrViewHTML(){
 const n=ncrFind(ncrViewId);if(!n){ncrViewId='';return '';}
 const o=salesRecord(n.orderId),r=salesRecord(n.remakeOrderId),status=ncrStatus(n);
 const row=(k,v)=>`<span>${esc(k)}</span><b>${esc(v)}</b>`;
 return `<div class="sales-service-modal-back sales-dialog-back" ${onActSelf('click',ncrViewClose)}><div class="sales-service-modal sales-dialog ncr-modal" role="dialog" aria-modal="true" aria-label="${esc(n.number)}">
  <div class="sales-service-modal-head"><h3>${esc(n.number)}${o?' · Order '+esc(o.businessNumber):''} <span class="pill ${status==='Open'?'ncr-st-open':'ncr-st-done'}" data-ncr-status>${esc(status)}</span></h3><button type="button" aria-label="Close" ${onAct('click',ncrViewClose)}>×</button></div>
  <div class="sales-dialog-body ncr-form">
   <div class="sales-dialog-rows">${row('Created',salesShortDate(n.createdAt))}${row('Customer',o?salesCustomerDisplay(o.customerId):'—')}${row('Source',n.source)}${row('Where',n.where===NCR_OFFICE?'Office':n.where+' · '+ncrWhereName(n.where))}${row('What happened',n.reason)}${row('Action',n.action)}</div>
   <div class="ncr-lines-wrap">${slFromTable('ncrAffected',`<table class="ncr-lines"><thead><tr><th>Line</th><th>Which glass</th><th class="n">Affected</th></tr></thead><tbody>${n.glass.map(g=>`<tr><td>Line ${g.line}${g.mark?' · '+esc(g.mark):''}</td><td>${esc(g.lite)}</td><td class="n">${g.qty}</td></tr>`).join('')}</tbody></table>`)}</div>
   ${n.note?`<p class="ncr-note">${esc(n.note)}</p>`:''}
   ${n.action===NCR_REMAKE?`<div class="sales-quote-note">${r?'Remake order '+esc(r.businessNumber)+' · '+esc(salesStatusLabel(r)):'Remake order deleted'}</div>`:''}
  </div>
  <div class="sales-dialog-actions"><button type="button" ${onAct('click',ncrViewClose)}>Close</button>${r?`<button type="button" data-ncr-open-remake ${onAct('click',ncrOpenOrder,String(r.id??''))}>Open order ${esc(r.businessNumber)}</button>`:''}${o&&(!soDraft||soDraft.id!==o.id)?`<button type="button" class="pri" data-ncr-open-order ${onAct('click',ncrOpenOrder,String(o.id??''))}>Open order ${esc(o.businessNumber)}</button>`:''}</div></div></div>`;
}
function ncrModalHTML(){return ncrForm?ncrFormHTML():ncrViewId?ncrViewHTML():'';}
/* Полоса в заказе: его NCR и отметка «Remake for …» с No charge. */
function ncrOrderStrip(o){
 if(!o||salesIsQuote(o)||soEdit==='new')return '';
 const list=ncrForOrder(o.id),src=o.remakeNcrId?ncrFind(o.remakeNcrId):null,parent=src&&salesRecord(src.orderId);
 const items=list.map(n=>{const s=ncrStatus(n);return `<div class="ncr-strip-row" data-ncr-strip="${esc(n.id)}"><b class="mono">${esc(n.number)}</b><span>${esc(ncrWhereLabel(n))} · ${esc(n.reason)} · ${esc(n.action)} · ${ncrPieces(n)} ${n.action===NCR_REMAKE?'unit':'pc'}${ncrPieces(n)===1?'':'s'}</span><span class="pill ${s==='Open'?'ncr-st-open':'ncr-st-done'}">${esc(s)}</span><button type="button" class="sm" ${onAct('click',ncrView,String(n.id??''))}>View</button></div>`;}).join('');
 const remake=src?`<div class="ncr-strip-row ncr-remake" data-ncr-remake><b>Remake for ${esc(src.number)}</b><span>${parent?'order '+esc(parent.businessNumber):''}</span><label class="chk"><input type="checkbox" data-no-charge ${o.noCharge?'checked':''} ${onAct('change',salesDraftSetRender,'noCharge',EL_CHECKED)}> No charge</label><button type="button" class="sm" ${onAct('click',ncrView,String(src.id??''))}>View NCR</button></div>`:'';
 return list.length||remake?`<div class="ncr-strip">${remake}${items}</div>`:'';
}
/* Блок Recuts над Notes: стёкла перереза этого заказа по позициям. Размер
   и кнопка Shape — чертёж этого Recut (erp/quality/recut): у Recut со своим
   чертежом они подсвечены. */
/* Shape у Recut с выбором чертежа: какой Lite — из списка слева от кнопки. */
function recutShapeOpenPicked(id,el){const v=el.previousElementSibling.value;salesOpenRecutShape(id,v===''?null:+v);}
function ncrFormNote(v){ncrForm.note=v;}
function recutOrderSection(o){
 if(!o||salesIsQuote(o)||soEdit==='new')return '';
 const list=recutForOrder(o.id);if(!list.length)return '';
 return `<div class="recut-section" data-recut-section><div class="recut-head">RECUTS</div>${list.map(r=>{const st=recutStatus(r),l=(o.lines||[]).find(x=>x.id===r.lineId),g=l&&recutLine(r,l),own=recutHasShape(r),lock=l?recutDrawingLock(r):'';
  const dim=k=>`<input class="line-dim recut-dim" data-recut-${k} value="${esc(salesDimFrom16(g[k==='w'?'width16':'height16']))}" aria-label="Recut ${r.no} ${k==='w'?'width':'height'}" ${onAct('change',recutSizeChange,String(r.id??''),String(k),EL)}>`;
  const lites=g?[...new Set(glassBatchComponents(o,l).filter(c=>(r.keys||[]).includes(c.key)).map(c=>c.index))].filter(i=>salesLineLiteShape(g,i)):[],selected=g?recutDrawingLite(r,g):null;
  const choice=lites.length?`<select class="sm" data-recut-drawing aria-label="Recut ${r.no} drawing" ${lock?'disabled':''}><option value="">Shared Shape</option>${lites.map(i=>`<option value="${i}" ${i===selected?'selected':''}>Lite ${i+1} · Own shape</option>`).join('')}</select>`:'';
  const size=g?`<span class="recut-size${own?' own':''}" data-recut-size>${!lock&&recutSizeEditable(r,l)?dim('w')+' × '+dim('h'):esc(dimIn16(g.width16/16))+' × '+esc(dimIn16(g.height16/16))}</span>${choice}<button type="button" class="sm recut-shape${own?' own':''}" data-recut-shape ${lock?`disabled title="${esc(lock)}"`:`title="${own?'Recut drawing':'Fix the drawing for this recut'}"`} ${choice?onAct('click',recutShapeOpenPicked,String(r.id??''),EL):onAct('click',salesOpenRecutShape,String(r.id??''))}>Shape</button>`:'';
  return `<div class="recut-row" data-recut-row="${esc(r.id)}"><b>Recut ${r.no}</b><span>Line ${r.line}${r.mark?' · '+esc(r.mark):''}</span>${size}<span>${esc(r.lite)}</span><span>${r.qty} pc${r.qty===1?'':'s'}</span><span>${esc(ncrWhereLabel(r))} · ${esc(r.reason)}</span><span class="pill ${st==='In queue'?'ncr-st-open':'ncr-st-done'}">${esc(st)}</span>${r.note?`<span class="mut" title="${esc(r.note)}">${esc(r.note)}</span>`:''}</div>`;}).join('')}</div>`;
}
/* Черновик заказа должен быть сохранён: запись чертежа Recut может снять его
   стекло с батча. updatedAt черновика после Recut отстаёт от базы — правкой
   это не считается. */
function recutDraftClean(o){
 if(!o||!soDraft||soDraft.id!==o.id||soEdit==='new')return false;
 const plain=x=>JSON.stringify(Object.assign({},x,{updatedAt:''}));
 if(plain(o)===plain(normalizeSalesOrder(soDraft)))return true;
 salesDialogOpen({title:'Save the order first',buttons:[{label:'Back'}]});return false;
}
/* W × H в строке Recut — сразу в чертёж Recut, одной записью. */
function recutSizeChange(id,key,el){
 const r=recutFind(id),o=r&&salesRecord(r.orderId),l=o&&(o.lines||[]).find(x=>x.id===r.lineId),n=salesDimTo16(el.value);
 if(!r||!l)return false;
 if(!n){el.classList.add('bad');return false;}
 const g=recutLine(r,l),w=key==='w'?n:g.width16,h=key==='h'?n:g.height16;
 if(w===g.width16&&h===g.height16){el.value=salesDimFrom16(n);el.classList.remove('bad');return false;}
 if(!recutDraftClean(o)){render();return false;}
 const out=storageCommand(()=>recutSizeCommand(id,w,h));
 if(!out.ok){alert(out.error);render();return false;}
 salesOrderEdit(o.id);return true;
}
/* Shape у строки Recut: тот же редактор формы, копия текущего чертежа Recut
   (или позиции), ничего не пишется до Save revision. */
function salesOpenRecutShape(id,liteIndex){
 const r=recutFind(id),o=r&&salesRecord(r.orderId),l=o&&(o.lines||[]).find(x=>x.id===r.lineId);
 if(!r||!o||!l||!recutDraftClean(o))return false;
 const lock=recutDrawingLock(r);if(lock){alert(lock);return false;}
 const view=recutLine(r,l),lite=liteIndex===undefined?recutDrawingLite(r,view):liteIndex,base=lite==null?salesLineGeometryShape(view):salesLineLiteShape(view,lite);
 if(!base){alert('Line needs Width and Height first.');return false;}
 const copy=normalizeShapeDef(JSON.parse(JSON.stringify(base)));copy.id=newShapeId();copy.ownerLineId=l.id;
 if(!recutHasShape(r))copy.name='Recut '+r.no+' · Line '+r.line+(lite==null?'':' · Lite '+(lite+1));
 salesBridge=Object.assign({kind:'shape',lineId:l.id,recutId:r.id},lite==null?{}:{liteIndex:lite});
 tab='configurators';subtab='shape';shapeFreshUi();sView='setup';
 sEdit='new';sDraft=copy;salesApplyLineGlassThicknessToShape(view,sDraft,lite);salesApplyMarkSurfaces(view,sDraft,lite);soEdgeworkLineId=null;
 render();return true;
}
/* Save revision чертежа Recut — одна запись: форма, Recut, батч, журнал. */
function salesBridgeSaveRecut(saved,errEl){
 if(typeof salesBridge==='undefined'||!salesBridge||salesBridge.kind!=='shape'||!salesBridge.recutId)return false;
 const b=salesBridge,out=storageCommand(()=>recutDrawingCommand(b.recutId,saved,b.liteIndex==null?null:b.liteIndex));
 if(!out.ok){fail(errEl,out.error);return true;}
 salesBridge=null;sEdit=null;sDraft=null;tab='sales';subtab='orders';
 if(soDraft&&soDraft.id===out.value.orderId)salesOrderEdit(soDraft.id);else render();
 return true;
}
/* Строки NCR в списке Sales: значения колонок заранее, без расчётов заказа. */
function ncrListInfos(){
 return (DB.ncr||[]).map(n=>{
  const o=salesRecord(n.orderId)||{},c=salesFindCustomer(o.customerId)||{},status=ncrStatus(n);
  const codes=[...new Set(n.glass.flatMap(g=>g.keys.map(k=>{const paneId=k.split('|')[2],m=(o.makeups||[]).find(m=>(m.panes||[]).some(p=>p.id===paneId)),p=m&&m.panes.find(p=>p.id===paneId);return p?ncrPaneCode(p):'';})).filter(Boolean))];
  return {o:{id:n.id,kind:'ncr',createdAt:n.createdAt,ncrStatus:status},q:false,n,c,memo:{type:'NCR',number:n.number,customer:c.displayName||c.legalName||'',po:o.customerPo||'',created:salesListIsoDay(n.createdAt),due:'',status,priority:'',glass:codes.join(' / '),
   units:null,area:null,total:null,receipts:null,balance:null,hold:'',delivery:'',rep:c.salesRep||'',terms:'',lines:n.glass.length,weight:null,unitType:'',shapes:null,validUntil:'',revisions:null,fromQuote:'',updated:salesListIsoDay(n.createdAt)}};
 });
}
function ncrListCell(info,col){
 const n=info.n,v=salesListValue(info,col.k),o=salesRecord(n.orderId);
 switch(col.k){
  case 'type':return '<td><span class="pill kind-ncr">NCR</span></td>';
  case 'number':return `<td><b class="mono">${esc(n.number)}</b>${o?` <span class="mut small">for ${esc(o.businessNumber)}</span>`:''}</td>`;
  case 'customer':return `<td><b>${esc(v||'—')}</b></td>`;
  case 'status':return `<td><span class="pill ${v==='Open'?'ncr-st-open':'ncr-st-done'}">${esc(v)}</span> <span class="mut small">${esc(n.action+' · '+ncrWhereLabel(n)+' · '+n.reason)}</span></td>`;
  case 'created':case 'updated':return `<td>${v?esc(salesListShortDay(v)):'<span class="mut">—</span>'}</td>`;
  case 'glass':return `<td><span class="sl-glass" title="${esc(v)}">${esc(v||'—')}</span></td>`;
 }
 return v==null||v===''?(col.type==='number'?'<td class="n"><span class="mut">—</span></td>':'<td><span class="mut">—</span></td>'):`<td class="${col.type==='number'?'n':''}">${esc(String(v))}</td>`;
}
function ncrListRow(r,cols){
 return `<tr data-ncr-row="${esc(r.n.id)}" class="sl-row-ncr${salesListSel.has(r.n.id)?' sl-row-sel':''}">${salesListSideCheck(r.n.id,r.n.number||'')}${cols.map(c=>ncrListCell(r,c)).join('')}<td></td></tr>`;
}
