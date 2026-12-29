/* =====================================================================
   erp/sales/order-cancel  ·  Cancel order с оплатой за сделанное
   Клиент отменил весь заказ, а часть стекла уже порезана: клиент платит за сделанное.
   IN : заказ в цеху · план отмены юнитов (erp/sales/unit-cancel)
   OUT: orderCancelPlan, orderCancelTotal, orderCancel — команда; orderCancelOpen — окно
   Владелец, 29.12.2026 («Согласен»): правило отмены юнитов от 05.10 действует
   и для Cancel order — не порезано $0; порезано — стекло и сделанные работы;
   закалено — весь путь; IGU не собран — без распорки. С 6 октября Cancel order
   отменял за $0 и о порезанном молчал. Ничего не сделано — прежний путь
   (salesSetRecordStatus): заказ Cancelled, оплаты на депозит.
   Надбавки (Adjustments, доставка, Skid Deposit): порезано — остаются, в окне
   снимаются галочкой; доставки не было — она снята сразу. Не порезано — платить
   не за что. Оплачено больше, чем сделано, — лишнее на депозит (shippingSyncOrder).
   Наша ошибка — сумма $0 руками.
   ===================================================================== */
/* Что сделано по заказу: юниты всех строк со стадией и суммой. done — есть хоть одно начатое стекло. */
function orderCancelPlan(o,now){
 const lines=(o.lines||[]).map((l,i)=>({l,no:i+1,plan:unitCancelPlan(o,l,Infinity,now||new Date().toISOString())})).filter(x=>x.plan.units.length);
 const units=lines.flatMap(x=>x.plan.units.map(u=>Object.assign({no:x.no},u))),done=units.filter(u=>u.now!=='uncut'),known=done.every(u=>u.charge!=null);
 const c=normalizeSalesOrderCharges(o.orderCharges),fees=(o.adjustments||[]).filter(a=>+a.amount).map((a,i)=>({k:'adj:'+(a.id||i),i,label:a.label||'Adjustment',amount:+a.amount,on:true}));
 [['delivery','Delivery'],['skidDeposit','Skid Deposit']].forEach(([k,label])=>{if(c[k].enabled&&c[k].amount>0)fees.push({k,label,amount:c[k].amount,on:false});});
 return {lines,units,done,uncut:units.length-done.length,charge:known?salesMoney(done.reduce((n,u)=>n+u.charge,0)):null,fees};
}
/* Надбавки, которые не оставили, и складские позиции (они не едут) уходят из заказа. */
function orderCancelStrip(o,plan,keep){
 const off=plan.fees.filter(f=>!keep.has(f.k)),adj=new Set(off.filter(f=>f.i!=null).map(f=>f.i));let n=-1;
 o.adjustments=(o.adjustments||[]).filter(a=>{if(!+a.amount)return true;n++;return !adj.has(n);});
 off.filter(f=>f.i==null).forEach(f=>{o.orderCharges=normalizeSalesOrderCharges(o.orderCharges);o.orderCharges[f.k].enabled=false;});
 const extras=o.extraItems||[];o.extraItems=[];return {off,extras};
}
/* Сколько клиент заплатит с налогами — той же суммой заказа, на копии. */
function orderCancelTotal(o,plan,charge,keep){
 const x=JSON.parse(JSON.stringify(o));orderCancelStrip(x,plan,keep);x.lines.forEach(l=>{l.cancelledUnits=l.qty;});
 x.cancellations=(x.cancellations||[]).concat({id:'preview',lineId:'',reason:'',units:[],charge,chargeOverride:null});
 return salesOrderCommercialTotals(x).grand;
}
/* opts: reason, glass (scrap | customer | stock), charge — сумма руками или '', keep — ключи надбавок, которые остаются. */
function orderCancel(orderId,opts){return storageCommand(()=>{
 opts=opts||{};const o=salesRecord(orderId),now=new Date().toISOString();unitAssert(o&&salesRecordTransitionAllowed(o,'cancelled'),'This order cannot be cancelled.');
 const plan=orderCancelPlan(o,now),why=String(opts.reason||'').trim().slice(0,200),glass=UNIT_GLASS.includes(opts.glass)?opts.glass:'scrap';unitAssert(plan.done.length,'Nothing is cut. Cancel the order.');unitAssert(why,'Enter a reason.');
 const typed=opts.charge===''||opts.charge==null?null:salesNonNegOrNull(opts.charge);unitAssert(opts.charge===''||opts.charge==null||typed!=null,'Check the charge.');unitAssert(typed!=null||plan.charge!=null,'Pricing is not complete. Enter the charge.');
 unitAssert(glass!=='stock'||!plan.done.some(u=>['tempered','assembled'].includes(u.now)),'Tempered glass cannot go to stock.');
 const strip=orderCancelStrip(o,plan,new Set(opts.keep||[]));
 /* Сумма руками — на весь заказ: по строкам долей от расчёта, остаток последней; расчёта нет — первой строке. */
 let left=typed;const rows=plan.lines.filter(x=>x.plan.units.some(u=>u.now!=='uncut'));
 plan.lines.forEach(x=>{
  const mine=rows.indexOf(x),own=x.plan.units.reduce((n,u)=>n+(u.charge||0),0);let v=null;
  if(typed!=null){v=mine<0?0:mine===rows.length-1?left:plan.charge>0?salesMoney(typed*own/plan.charge):mine===0?typed:0;left=salesMoney(left-v);}
  unitCancelApply(o,x.l,x.plan.units,{glass,override:v,why,now});
 });
 orderLogPush(o,'Order cancelled',shippingCount(plan.done.length,'unit')+' made · '+why);
 if(strip.off.length)orderLogPush(o,'Adjustments','removed: '+strip.off.map(f=>f.label+' '+finFmt(f.amount)).join(', '));
 if(strip.extras.length)orderLogPush(o,'Stock items','removed: '+strip.extras.map(x=>salesExtraItemName(x)+' × '+x.qty).join(', '));
 o.updatedAt=now;shippingSyncOrder(o,now);salesSyncRecordLifecycle(o);return o.status;
});}

/* ------------------------------ Окно --------------------------------- */
/* Что сделано и на сколько; стекло; надбавки; сумма и сколько выйдет с налогами. Поля — в d.cancel (salesDialog). */
function orderCancelOpen(id){
 const o=salesRecord(id),plan=orderCancelPlan(o),paid=finOrderPaid(id).paid;
 const st={id,reason:'Customer cancelled',glass:'scrap',charge:'',keep:new Set(plan.fees.filter(f=>f.on).map(f=>f.k)),error:''};
 salesDialogOpen({title:'Cancel order '+o.businessNumber+'?',sub:salesCustomerDisplay(o.customerId)+' · '+shippingCount(plan.done.length,'unit')+' already made'+(plan.uncut?', '+plan.uncut+' not cut':''),cancel:st,body:()=>orderCancelBody(st,plan,paid),
  buttons:[{label:'Back'},{label:'Cancel order',kind:'dl',run:d=>{const out=orderCancel(id,{reason:st.reason,glass:st.glass,charge:st.charge,keep:[...st.keep]});if(!out.ok){st.error=out.error;salesDialogOpen(d);return;}if(typeof optimizationSel!=='undefined')optimizationSel.delete(id);render();}}]});
}
function orderCancelField(k,v){const st=salesDialog&&salesDialog.cancel;if(!st)return;st[k]=v;if(k!=='reason')render();}
function orderCancelFee(k,on){const st=salesDialog&&salesDialog.cancel;if(!st)return;if(on)st.keep.add(k);else st.keep.delete(k);render();}
function orderCancelBody(st,plan,paid){
 const o=salesRecord(st.id);if(!o)return '';
 const by=new Map();plan.done.forEach(u=>{const k=u.no+'|'+u.now+'|'+(u.after?1:0),x=by.get(k)||{no:u.no,now:u.now,after:u.after,n:0,sum:0};x.n++;x.sum=u.charge==null||x.sum==null?null:salesMoney(x.sum+u.charge);by.set(k,x);});
 const typed=st.charge===''?null:salesNonNegOrNull(st.charge),charge=typed!=null?typed:plan.charge,total=charge==null?null:orderCancelTotal(o,plan,charge,st.keep),hot=plan.done.some(u=>['tempered','assembled'].includes(u.now));
 const pick=(k,text,off)=>`<label class="chk"><input type="radio" name="orderCancelGlass" ${st.glass===k?'checked':''} ${off?'disabled':''} ${onAct('change',orderCancelField,'glass',String(k))}> ${text}</label>`;
 return `<div class="sales-table-wrap"><table class="sl-table line-units-plan" data-order-cancel-plan><thead><tr><th>Line</th><th>Where</th><th class="n">Units</th><th class="n">Charge</th></tr></thead><tbody>${[...by.values()].map(x=>`<tr><td>${x.no}</td><td>${UNIT_STAGE_LABEL[x.now]}${x.after?'<span class="line-units-after"> · after hold — not charged</span>':''}</td><td class="n">${x.n}</td><td class="n">${x.sum==null?'—':esc(finFmt(x.sum))}</td></tr>`).join('')}</tbody></table></div>`+
  `<div class="line-units-glass"><span class="mut">Glass</span>${pick('scrap','Scrap')}${pick('customer','Customer takes')}${pick('stock','To stock',hot)}</div>`+
  (plan.fees.length?`<div class="line-units-glass" data-order-cancel-fees><span class="mut">Keep</span>${plan.fees.map(f=>`<label class="chk"><input type="checkbox" ${st.keep.has(f.k)?'checked':''} ${onAct('change',orderCancelFee,String(f.k),EL_CHECKED)}> ${esc(f.label)} ${esc(finFmt(f.amount))}</label>`).join('')}</div>`:'')+
  `<div class="line-units-fields"><label class="line-units-reason">Reason<input type="text" maxlength="200" data-order-cancel-reason value="${esc(st.reason)}" ${onAct('input',orderCancelField,'reason',EL_VALUE)}></label></div>`+
  `<div class="line-units-total"><span>Charge for the work done</span><b data-order-cancel-charge>${charge==null?'—':esc(finFmt(charge))}</b><input type="number" min="0" step="0.01" aria-label="Charge" placeholder="Change" value="${esc(st.charge)}" ${onAct('change',orderCancelField,'charge',EL_VALUE)}></div>`+
  `<div class="sales-dialog-rows"><span>Customer pays, with tax</span><b data-order-cancel-total>${total==null?'—':esc(finFmt(total))}</b><span>Paid</span><b>${esc(finFmt(paid))}</b>${total==null?'':paid>total?`<span>Back to deposit</span><b>${esc(finFmt(finMoney(paid-total)))}</b>`:`<span>Balance due</span><b>${esc(finFmt(finMoney(total-paid)))}</b>`}</div>`+
  (st.error?`<p class="sl-range-error" role="alert">${esc(st.error)}</p>`:'');
}
