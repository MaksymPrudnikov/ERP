/* Finance: случайные оплаты, разнесения, возвраты, отмены и Delete — после каждой команды долг, депозит, выписка, отчёты и журнал
   сходятся между собой. */
module.exports=async({p,fixture,seed,steps})=>{
await fixture();
const r=await p.evaluate(([STEPS,SEED])=>{window.confirm=()=>true;window.alert=()=>{};window.prompt=()=>'x';let s=SEED;const rnd=()=>{s=(s*1103515245+12345)%2147483648;return s/2147483648;},ri=(a,b)=>a+Math.floor(rnd()*(b-a+1)),pick=a=>a[ri(0,a.length-1)],r2=v=>Math.round(+(v*100).toFixed(4))/100;
 oqReset();DB.receipt=[];DB.refund=[];DB.financeEvent=[];DB.financeTerms=[];DB.financeExport=[];DB.financeExportBatch=[];const g=glassProductByCode('6CLEAR');g.salePriceTempered=5.85;const cs=[oqCustomer({legalName:'F1'}),oqCustomer({legalName:'F2',paymentMode:'cash',depositPercent:50}),oqCustomer({legalName:'F3',creditDays:0})];
 const mk=()=>{const c=pick(cs);tab='sales';salesOrderNew('order');salesSetUnitType('single');const m=soDraft.makeups[0];Object.assign(m.panes[0],{glassProductId:g.id,thicknessMm:6,heatTreatmentId:'HT-FT',priceOverride:null});soDraft.lines=[normalizeSalesOrderLine({makeupId:m.id,width16:ri(100,1200),height16:ri(100,1200),qty:ri(1,4),priceManual:rnd()<.3?ri(0,50000)/100:null})];salesEnsureLineShape(soDraft.lines[0]);salesApplyCustomerDefaults(c.id);soDraft.customerPo='P';const ok=salesOrderSave();soDraft=null;soEdit=null;return ok;};
 for(let i=0;i<12;i++)mk();const st={},bad=[],err={};let step=0,what='';
 const day=()=>'2026-'+String(ri(9,12)).padStart(2,'0')+'-'+String(ri(1,28)).padStart(2,'0');
 const chk=()=>{const say=(k,x)=>{if(bad.length<15)bad.push([step,what,k,x]);};
  try{finValidatePayload(JSON.parse(JSON.stringify(DB)));}catch(e){say('validate',e.message);}
  DB.receipt.forEach(r=>{const a=r.allocations.reduce((n,x)=>n+x.amount,0),rf=finRefunded(r.id);if(!r.voided&&(r2(a+rf)>r.amount||finReceiptOnAccount(r)<0))say('over',[r.number,a,rf,r.amount]);r.allocations.forEach(x=>{const o=salesRecord(x.orderId);if(!o)say('ghost',[r.number,x]);else if(o.status==='cancelled')say('alloc on cancelled',[r.number,o.businessNumber]);});});
  cs.forEach(c=>{const act=DB.receipt.filter(r=>!r.voided&&r.customerId===c.id),inn=r2(act.reduce((n,r)=>n+r.amount,0)),out=r2(DB.refund.filter(x=>!x.voided&&x.customerId===c.id).reduce((n,x)=>n+x.amount,0)),app=r2(act.reduce((n,r)=>n+r.allocations.reduce((m,a)=>m+a.amount,0),0)),dep=finCustomerDeposit(c.id);
   if(r2(inn-out-app)!==dep)say('deposit',[c.legalName,inn,out,app,dep]);const sd=finStatementData(c.id,'',''),bill=r2(DB.salesOrder.filter(o=>o.customerId===c.id&&finOrderCounts(o)&&finBillingDate(o)).reduce((n,o)=>n+(finOrderBalance(o).total||0),0));if(sd.closing!==r2(bill-inn+out))say('statement',[sd.closing,bill,inn,out]);
   const a=finStatementData(c.id,'2026-10-01','2026-10-31'),b=finStatementData(c.id,'2026-11-01','');if(a.closing!==b.opening)say('stm split',[a.closing,b.opening]);});
  const all=finAllMoney(),sum=cs.reduce((n,c)=>n+finCustomerMoney(c.id).balance,0);if(r2(sum)!==all.balance)say('all',[sum,all.balance]);
  const seq=DB.financeEvent.map(e=>e.seq);if(new Set(seq).size!==seq.length)say('seq','dup');
  const rec=repReceiptFacts();const ro=r2(rec.reduce((n,x)=>n+x.onAccount,0));if(ro!==all.deposit&&!st.rep){st.rep=[step,what,'Reports on account',ro,'Finance',all.deposit];}
  const rb=r2(repBalanceFacts().reduce((n,x)=>n+Math.max(0,x.balance||0),0));if(rb!==all.balance)say('rep balance',[rb,all.balance]);};
 const ops={pay(){const c=pick(cs),os=DB.salesOrder.filter(o=>o.customerId===c.id&&finOrderCounts(o)),al=[];let left=ri(1,200000);const amt=left;os.sort(()=>rnd()-.5).slice(0,ri(0,3)).forEach(o=>{const v=Math.min(left,Math.round(Math.max(0,finOrderBalance(o).balance)*100),ri(1,90000));if(v>0){al.push({orderId:o.id,amount:v/100});left-=v;}});return finPersist(()=>finSaveReceiptRecord({customerId:c.id,date:day(),method:'cash',reference:'',note:'',amount:amt/100,allocations:al,currency:'CAD'},'','',true));},
  edit(){const r=pick(DB.receipt);if(!r)return;return finPersist(()=>finSaveReceiptRecord(Object.assign(finCopy(r),{amount:r2(Math.max(0.01,r.amount+ri(-20000,20000)/100)),note:'n'+step}),r.id,'fix',true));},
  apply(){const c=pick(cs);return finPersist(()=>finAllocate(c.id,DB.salesOrder.filter(o=>o.customerId===c.id).map(o=>o.id),DB.receipt.filter(r=>r.customerId===c.id).map(r=>r.id),rnd()<.5?null:ri(1,50000)/100));},
  un(){const r=pick(DB.receipt.filter(r=>r.allocations.length));if(!r)return;return finPersist(()=>finUnallocate(r.customerId,[{receiptId:r.id,orderId:pick(r.allocations).orderId}]));},
  void(){const r=pick(DB.receipt);if(!r)return;return finPersist(()=>finVoidReceipt(r.id,'bad'));},refund(){const r=pick(DB.receipt);if(!r)return;return finPersist(()=>finCreateRefund({receiptId:r.id,amount:r2(Math.max(.01,finReceiptOnAccount(r)*rnd())),date:finToday(),method:'cash',reason:'r'}));},
  vref(){const r=pick(DB.refund);if(!r)return;return finPersist(()=>finVoidRefund(r.id,'oops'));},
  price(){const o=pick(DB.salesOrder.filter(o=>['new','verified'].includes(o.status)));if(!o)return;tab='sales';salesOrderEdit(o.id);soDraft.lines[0].priceManual=ri(0,40000)/100;const k=salesOrderSave();soDraft=null;soEdit=null;return {ok:k};},
  rel(){const o=pick(DB.salesOrder);return finPersist(()=>finReleaseOverpayment(o));},ship(){const o=pick(DB.salesOrder.filter(o=>o.status==='new'));if(!o)return;return storageCommand(()=>{o.status='done';o.statusDates={done:day()+'T23:30:00.000Z'};o.updatedAt=new Date().toISOString();return true;});},
  cancel(){if(rnd()<.6)return;const o=pick(DB.salesOrder.filter(o=>o.status==='new'));if(!o)return;return {ok:salesSetRecordStatus(o.id,'cancelled',{})};},del(){if(rnd()<.6)return;const o=pick(DB.salesOrder);salesOrderDelete(o.id);return {ok:!salesRecord(o.id)};},
  qb(){const l=finExportPending();if(!l.length)return;const r=finPersist(()=>finExportMark(l));if(finExportPending().length)bad.push([step,'qb','pending after export',finExportPending().length]);return r;},mk(){if(DB.salesOrder.length<14)return {ok:mk()};}};
 for(step=1;step<=STEPS;step++){what=pick(Object.keys(ops));let r;try{r=ops[what]();}catch(e){r={ok:false,error:'THROW '+e.message};}if(!r)continue;const k=what+(r.ok?' ok':' no');st[k]=(st[k]||0)+1;if(!r.ok&&r.error)err[what+': '+r.error.slice(0,70)]=(err[what+': '+r.error.slice(0,70)]||0)+1;chk();}
 if(st.rep)bad.push(st.rep);return {st,bad,receipts:DB.receipt.length};},[steps||500,seed]);
r.bad.forEach(x=>console.log('### '+JSON.stringify(x)));return {bad:r.bad.length,text:JSON.stringify(r.st)};
};
