/* Finance: оплаты клиентов, депозит на счёте, баланс заказа, CSV для
   QuickBooks. Решения владельца 14 сентября 2026. Прогоняется и на src, и на
   собранном dist. */
module.exports=async function({page,eq,ok}){
 console.log('finance');
 const t=await page();
 await t.p.evaluate(()=>{
  /* Сохранённый заказ с известными ценами у своего клиента. */
  window.finFixture=function(customer,lines){
   const cust=normalizeCustomer(Object.assign({legalName:'QA Finance Ltd',code:'QAFIN'+(DB.customer.length+1)},customer||{}));DB.customer.push(cust);
   tab='sales';salesOrderNew();salesSetUnitType('double');
   const m=soDraft.makeups[0],g=glassProductByCode('6CLEAR');
   m.panes.forEach(p=>{p.glassProductId=g.id;p.thicknessMm=6;p.priceOverride=5.55;p.heatTreatmentId='HT-FT';p.heatSoak=false;});
   m.cavities.forEach(c=>{c.priceOverride=3.1;});
   soDraft.lines=[];
   (lines||[[37,71,2,'F-1']]).forEach(x=>{
    const l=normalizeSalesOrderLine({makeupId:m.id,width16:x[0]*16,height16:x[1]*16,qty:x[2],mark:x[3]});
    soDraft.lines.push(l);salesEnsureLineShape(l);
    salesLineChargeRows(l).forEach(r=>{salesEnsureChargePricing(l,r).orderRate=0.013;});
   });
   soDraft.customerId=cust.id;soDraft.businessNumber=String(80001+DB.salesOrder.length);
   const o=normalizeSalesOrder(JSON.parse(JSON.stringify(soDraft)));DB.salesOrder.push(o);
   soEdit=null;soDraft=null;
   return {cust,o,total:finOrderTotals(o).grand};
  };
  window.finCleanup=function(){
   DB.receipt=[];DB.salesOrder=DB.salesOrder.filter(o=>!/^8\d{4}$/.test(o.businessNumber));DB.customer=DB.customer.filter(c=>!/^QA/.test(c.code||''));
   soEdit=null;soDraft=null;finEdit=null;finDraft=null;finApply=null;finTab='receipts';
  };
 });

 eq('квитанции нормализуются: центы, разнесение не больше суммы, чужой и удалённый заказ возвращают деньги, номера по порядку',await t.p.evaluate(()=>{
  finCleanup();const a=finFixture({code:'QANORMA',legalName:'QA Norm A'}),b=finFixture({code:'QANORMB',legalName:'QA Norm B'});
  DB.receipt=[{customerId:a.cust.id,amount:'99.999',allocations:[{orderId:a.o.id,amount:80},{orderId:a.o.id,amount:50},{orderId:b.o.id,amount:10},{orderId:'SO-missing',amount:5}]},{number:'R-0007',customerId:a.cust.id,amount:10,method:'bitcoin'}];
  normalizeReceipts();
  const r=DB.receipt[0];
  return {amount:r.amount,alloc:r.allocations.map(x=>x.amount),onAccount:finReceiptOnAccount(r),numbers:DB.receipt.map(x=>x.number),method:DB.receipt[1].method};
 }),{amount:100,alloc:[100],onAccount:0,numbers:['R-0008','R-0007'],method:'cash'});

 eq('сумма сохранённого заказа не зависит от того, какой заказ открыт в редакторе (Heat Soak на месте)',await t.p.evaluate(()=>{
  finCleanup();const a=finFixture();
  const saved=DB.salesOrder.find(x=>x.id===a.o.id);saved.makeups[0].panes[0].heatSoak=true;
  salesOrderEdit(saved.id);const whenOpen=salesOrderCommercialTotals(soDraft).grand;
  salesOrderNew();const bare=salesOrderCommercialTotals(saved).grand,fin=finOrderTotals(saved).grand;
  soEdit=null;soDraft=null;
  /* Этап 4 «до 10»: расчёт берёт заказ из параметра — и без Finance сумма та же. */
  return {same:fin===whenOpen,bare:bare===whenOpen};
 }),{same:true,bare:true});

 eq('новая оплата: Max разносит её на долг заказа, остаток ложится депозитом, в списке строка с заказом',await t.p.evaluate(()=>{
  finCleanup();const {cust,o,total}=finFixture();
  tab='finance';finSetTab('receipts');finNewReceipt(cust.id);
  finDraft.amount='5000';finDraft.method='cheque';finDraft.reference='#1042';render();
  finApplyMax(o.id);finSaveReceipt();
  const r=DB.receipt[0],row=document.querySelector('[data-receipt="'+r.id+'"]');
  return {number:r.number,applied:r.allocations.length===1&&r.allocations[0].amount===total,onAccount:finReceiptOnAccount(r)===finMoney(5000-total),row:!!row&&row.textContent.includes(o.businessNumber)&&row.textContent.includes('#1042'),status:finOrderBalance(o).status,closed:finEdit===null};
 }),{number:'R-0001',applied:true,onAccount:true,row:true,status:'paid',closed:true});

 eq('Void: квитанция остаётся в списке с причиной и перестаёт считаться в балансе и депозите',await t.p.evaluate(()=>{
  const r=DB.receipt[0],o=DB.salesOrder.find(x=>x.id===r.allocations[0].orderId);
  finOpenReceipt(r.id);const old=window.prompt;window.prompt=()=>'Entered twice';finVoidCurrent();window.prompt=old;
  const row=document.querySelector('[data-receipt="'+r.id+'"]');
  return {voided:r.voided,reason:r.voidReason,rowVoid:!!row&&row.classList.contains('fin-void')&&/Void/.test(row.textContent),status:finOrderBalance(o).status,deposit:finCustomerDeposit(r.customerId)};
 }),{voided:true,reason:'Entered twice',rowVoid:true,status:'due',deposit:0});

 eq('Customer accounts: долг по заказам, условия клиента, депозит и превышение кредитного лимита',await t.p.evaluate(()=>{
  finCleanup();
  const a=finFixture({code:'QACREDIT',legalName:'QA Credit Ltd',paymentMode:'credit',creditDays:30,creditLimit:100});
  const b=finFixture({code:'QACASH',legalName:'QA Cash Ltd'});
  DB.receipt.push(normalizeReceipt({number:'R-0001',customerId:b.cust.id,amount:250}));
  tab='finance';finSetTab('accounts');
  const rowA=document.querySelector('[data-account="'+a.cust.id+'"]').textContent,rowB=document.querySelector('[data-account="'+b.cust.id+'"]').textContent;
  return {overLimit:finCustomerAccount(a.cust).overLimit,pill:/Over limit/.test(rowA),terms:/Net 30 days/.test(rowA),deposit:/\$250\.00/.test(rowB),applyButton:(finSelect(b.cust.id),/Apply deposit/.test(document.querySelector('.fin-card .sales-toolbar').textContent))};
 }),{overLimit:true,pill:true,terms:true,deposit:true,applyButton:true});

 eq('заказ: в шапке Paid и Balance, у cash-заказа с внесённым депозитом — «Due at pickup», после доплаты — «Paid»; в списке колонки Receipts и Balance',await t.p.evaluate(()=>{
  finCleanup();const {cust,o,total}=finFixture(),half=finMoney(total/2),rest=finMoney(total-half);
  DB.receipt.push(normalizeReceipt({number:'R-0001',customerId:cust.id,amount:half,allocations:[{orderId:o.id,amount:half}]}));
  salesOrderEdit(o.id);
  const strip=document.querySelector('.fin-strip').textContent,due=document.querySelector('.fin-strip .pill').textContent==='Due at pickup'&&strip.includes(finFmt(rest))&&strip.includes('Paid');
  DB.receipt.push(normalizeReceipt({number:'R-0002',customerId:cust.id,amount:rest,allocations:[{orderId:o.id,amount:rest}]}));
  render();const paid=document.querySelector('.fin-strip .pill').textContent==='Paid';
  soEdit=null;soDraft=null;render();
  const heads=[...document.querySelectorAll('.sales-list-card th')].map(x=>x.textContent.trim());
  const row=[...document.querySelectorAll('.sales-list-card tbody tr')].find(tr=>tr.textContent.includes(o.businessNumber));
  salesOrderNew();const fresh=document.querySelector('.fin-strip').textContent.trim();soEdit=null;soDraft=null;
  return {due,paid,heads:['Total','Receipts','Balance'].every(h=>heads.includes(h)),rowPaid:!!row&&/Paid/.test(row.textContent),fresh};
 }),{due:true,paid:true,heads:true,rowPaid:true,fresh:'Save the order to take payments'});

 eq('депозит клиента: подсказка в заказе и окно Apply deposit зачитывают его в долг заказа',await t.p.evaluate(()=>{
  finCleanup();const {cust,o}=finFixture();
  DB.receipt.push(normalizeReceipt({number:'R-0001',customerId:cust.id,amount:300}));
  salesOrderEdit(o.id);
  const hint=document.querySelector('.fin-hint'),hasHint=!!hint&&hint.textContent.includes('$300.00');
  hint.querySelector('button').click();
  const modal=!!document.querySelector('.fin-modal'),amount=document.getElementById('finApplyAmount').value;
  finConfirmApply();
  const r={hasHint,modal,amount,paid:finOrderBalance(o).paid,deposit:finCustomerDeposit(cust.id),hintGone:!document.querySelector('.fin-hint')};
  soEdit=null;soDraft=null;return r;
 }),{hasHint:true,modal:true,amount:'300.00',paid:300,deposit:0,hintGone:true});

 eq('удаление заказа с оплатами: деньги возвращаются на депозит клиента',await t.p.evaluate(()=>{
  finCleanup();const {cust,o}=finFixture();
  DB.receipt.push(normalizeReceipt({number:'R-0001',customerId:cust.id,amount:400,allocations:[{orderId:o.id,amount:400}]}));
  const old=window.confirm;let msg='';window.confirm=m=>{msg=m;return true;};
  tab='sales';subtab='orders';render();salesOrderDelete(o.id);window.confirm=old;
  return {message:/\$400\.00 go back to the customer deposit/.test(msg),gone:!DB.salesOrder.some(x=>x.id===o.id),deposit:finCustomerDeposit(cust.id),allocations:DB.receipt[0].allocations.length};
 }),{message:true,gone:true,deposit:400,allocations:0});

 eq('CSV для QuickBooks: оплаты и возвраты одной таблицей по дате, возврат — отрицательным числом, аннулированная — Void с причиной',await t.p.evaluate(()=>{
  finCleanup();DB.refund=[];const {cust,o}=finFixture({code:'QACSV',legalName:'QA CSV, Ltd'});
  DB.receipt.push(normalizeReceipt({id:'CSV-1',number:'R-0001',date:'2026-09-20',customerId:cust.id,method:'cheque',reference:'#1042',amount:500,allocations:[{orderId:o.id,amount:200}]}));
  DB.receipt.push(normalizeReceipt({number:'R-0002',date:'2026-09-21',customerId:cust.id,method:'cash',amount:50,voided:true,voidReason:'Duplicate'}));
  const refund=finCreateRefund({receiptId:'CSV-1',amount:25,date:'2026-09-22',method:'cheque',reason:'Returned'});
  const lines=finMovementsCSV(DB.receipt,DB.refund).split('\r\n');DB.refund=[];DB.financeEvent=[];
  return {head:lines[0],first:lines[1]===['2026-09-20','R-0001','Payment','"QA CSV, Ltd"','QACSV','Cheque','#1042','500.00','CAD',o.businessNumber+': 200.00','Active','',''].join(','),second:lines[2],third:lines[3]===['2026-09-22',refund.number,'Refund','"QA CSV, Ltd"','QACSV','Cheque','','-25.00','CAD','Payment R-0001','Active','Returned',''].join(',')};
 }),{head:'Date,Document,Type,Customer,Account,Method,Reference,Amount,Currency,Applied to orders,Status,Note,QuickBooks',first:true,second:'2026-09-21,R-0002,Payment,"QA CSV, Ltd",QACSV,Cash,,50.00,CAD,,Void,Duplicate,',third:true});
 eq('Proforma: каждая оплата строкой (Deposit · R-0001 · дата), Credits total и «Balance due» в итогах, депозит к оплате уменьшается на внесённое',await t.p.evaluate(()=>{
  finCleanup();const {cust,o,total}=finFixture(),part=finMoney(total*.2),dep=salesMoney(total*.5);
  DB.receipt.push(normalizeReceipt({number:'R-0001',customerId:cust.id,amount:part,allocations:[{orderId:o.id,amount:part}]}));
  salesOrderEdit(o.id);
  const m=docBuildModel('proforma',soDraft),paid=m.end.paid.map(x=>x.label+'='+x.value),deposit=m.end.deposit.map(x=>x.label+'='+x.value);
  const printed=docLayout(m).some(p=>p.items.some(x=>x.t==='text'&&x.s==='Balance due')),strip=(m.strip||[]).map(c=>c.label);
  DB.receipt[0]=normalizeReceipt({number:'R-0001',customerId:cust.id,amount:dep,allocations:[{orderId:o.id,amount:dep}]});
  const received=docBuildModel('proforma',soDraft).end.deposit.map(x=>x.label),off=docBuildModel('proforma',soDraft,{receipts:false}).end.paid;
  soEdit=null;soDraft=null;
  return {paid:/^Deposit · R-0001 · \w+ \d+, \d{4}=−/.test(paid[0])&&paid[0].endsWith(docMoney(part))&&paid[1]==='Credits total=−'+docMoney(part)&&paid[2]==='Balance due='+docMoney(salesMoney(total-part)),deposit:deposit[0]==='Deposit due now · 50%='+docMoney(salesMoney(dep-part)),printed,received,off,strip};
 }),{paid:true,deposit:true,printed:true,received:['Deposit received · 50%'],off:null,strip:['Total CAD','Paid','Balance due','Quantity','Weight','Area']});

 eq('Export/Import JSON несёт квитанции, не массив — понятная ошибка; клиента с оплатами не удалить',await t.p.evaluate(()=>{
  finCleanup();const {cust,o}=finFixture();
  DB.receipt.push(normalizeReceipt({number:'R-0001',customerId:cust.id,amount:120,allocations:[{orderId:o.id,amount:120}]}));
  const next=prepareImportedState(JSON.parse(JSON.stringify(DB)));
  let error='';try{prepareImportedState(Object.assign(JSON.parse(JSON.stringify(DB)),{receipt:{}}));}catch(e){error=e.message;}
  return {count:next.receipt.length,alloc:next.receipt[0].allocations[0].amount,error,blocked:customerHasReferences(cust.id)};
 }),{count:1,alloc:120,error:'The "receipt" field must be an array.',blocked:true});

 eq('экран Finance, форма оплаты и окно зачёта — без русского текста',await t.p.evaluate(()=>{
  finCleanup();const {cust,o}=finFixture();DB.receipt.push(normalizeReceipt({number:'R-0001',customerId:cust.id,amount:10}));
  tab='finance';finSetTab('receipts');let text=document.getElementById('app').innerText;
  finNewReceipt(cust.id);text+=document.getElementById('app').innerText;
  finSetTab('accounts');text+=document.getElementById('app').innerText;
  finOpenApply(cust.id,o.id);text+=document.querySelector('.fin-modal').innerText;finCloseApply();
  finCleanup();render();
  return /[А-яЁё]/.test(text);
 }),false);
 eq('Statement · Due now: выданные с остатком до даты — к оплате, галочка по счёту важнее даты; не выданные и оплаченные (и из архива) — нет; ушедший в архив, но на день выписки ещё не оплаченный — да',await t.p.evaluate(()=>{
  const x=(id,billed,bal,extra)=>Object.assign({o:{id},billed,f:{b:{status:bal>0?'due':'paid',balance:bal}}},extra||{}),due=(by,pick)=>({by,pick:pick||{}});
  return [finStatementDuePick(x('a','2026-10-01',10),due('2026-10-05')),finStatementDuePick(x('a','2026-10-06',10),due('2026-10-05')),finStatementDuePick(x('a','2026-10-06',10),due('2026-10-05',{a:true})),
   finStatementDuePick(x('a','2026-10-01',10),due('2026-10-05',{a:false})),finStatementDuePick(x('a','',10),due('2026-10-05')),finStatementDuePick(x('a','2026-10-01',0),due('2026-10-05')),
   finStatementDuePick(x('a','2026-10-01',0,{archived:true}),due('2026-10-05')),finStatementDuePick(x('a','2026-10-01',10,{archived:true}),due('2026-10-05')),finStatementDuePick(x('a','2026-10-01',10),null)];
 }),[true,false,true,false,false,false,false,true,false]);
 eq('Finance не дал ошибок страницы',t.errs,[]);
 await t.c.close();
};
