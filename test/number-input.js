/* Запятая и минус в числовых полях (core/number-input) и скидка заказа — аудит 22.12.2026, пункты 6, 7, 9, 36. Набор — настоящими
   клавишами: поле type=number выбрасывало запятую до кода, и «12,50» в Data становилось ценой 1250. */
module.exports=async function({page,eq,ok}){
 console.log('number input');
 const t=await page(undefined,{width:1500,height:900});await require('./optimization-fixture')(t.p);
 await t.p.evaluate(()=>{const d=document.createElement('div');d.id='qa';d.style.cssText='position:fixed;top:0;left:0;z-index:99999;background:#fff';
  d.innerHTML='<input id="money" type="number" step="0.01" min="0"><input id="size" type="number" step="any"><input id="count" type="number">';document.body.append(d);
  window.qaGot=[];d.addEventListener('change',e=>qaGot.push([e.target.id,e.target.value]));});
 const type=async(id,text)=>{await t.p.click('#'+id,{clickCount:3});await t.p.keyboard.press('Backspace');await t.p.keyboard.type(text,{delay:5});await t.p.keyboard.press('Tab');return t.p.evaluate(id=>{const g=qaGot.splice(0).filter(x=>x[0]===id).pop();return [document.getElementById(id).value,g?g[1]:''];},id);};
 const rows=[];for(const [id,s] of [['money','12,50'],['money','592,40'],['money','1,234.50'],['money','1,234,567.5'],['money','1,234'],['money','12.50'],['money','-5'],['size','6,125'],['size','-3,5'],['count','1,200']])rows.push([id,s,...await type(id,s)]);
 eq('запятая и минус: что в поле и что получил экран',rows,[['money','12,50','12.50','12.50'],['money','592,40','592.40','592.40'],['money','1,234.50','1234.50','1234.50'],['money','1,234,567.5','1234567.5','1234567.5'],['money','1,234','1234','1234'],['money','12.50','12.50','12.50'],['money','-5','5','5'],['size','6,125','6.125','6.125'],['size','-3,5','-3.5','-3.5'],['count','1,200','1200','1200']]);
 const paste=(id,s)=>t.p.evaluate(([id,s])=>{const el=document.getElementById(id);el.value='';el.focus();const d=new DataTransfer();d.setData('text',s);el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}));return el.value;},[id,s]);
 eq('вставка из таблицы',[await paste('money','$1,234.50'),await paste('money','12,50'),await paste('money','1.234,50'),await paste('money','abc-1'),await paste('size','6,125')],['1234.50','12.50','1234.50','','6.125']);
 /* Data: цена стекла пишется сразу, без Save. */
 await t.p.evaluate(()=>{document.getElementById('qa').remove();navGo('masterdata');mdCatalogGo('glassProduct');});await t.p.waitForTimeout(300);
 const f=t.p.locator('#app input[type=number]').first();const id=JSON.parse(await f.getAttribute('data-args-change'));await f.click({clickCount:3});await t.p.keyboard.type('12,50',{delay:5});await t.p.keyboard.press('Tab');
 eq('Data: цена «12,50» — 12.5, а не 1250',await t.p.evaluate(([id,k])=>DB.glassProduct.find(g=>g.id===id)[k],id),12.5);

 /* №6: скидка в отправленной квоте — новая ревизия, Convert её не теряет. */
 const q=await t.p.evaluate(()=>{
  const c=oqCustomer({legalName:'Discount Ltd',code:'DS-1'}),id=oqOrder(c,{kind:'quote'});salesDraftDrop();const r=salesRecord(id);r.status='sent';r.sentAt=new Date().toISOString();touch();
  salesOrderEdit(id);const was=finOrderTotals(soDraft).grand;soDraft.adjustments=normalizeSalesAdjustments([{label:'Discount',amount:-100}]);const now=finOrderTotals(soDraft).grand,work=salesDraftHasWork();
  const rev=salesQuoteSettle(),saved=rev&&salesRecord(rev);salesConvertQuoteRecord(rev,'PO-DS');const o=DB.salesOrder.find(x=>x.fromQuoteId===rev);salesDraftDrop();
  return {less:now<was,work,rev:!!saved&&saved.id!==id&&(saved.adjustments||[]).length,same:!!o&&finOrderTotals(o).grand===now,first:(salesRecord(id).adjustments||[]).length};});
 eq('№6: скидка в отправленной квоте записана ревизией и дошла до заказа',q,{less:true,work:true,rev:1,same:true,first:0});

 /* №7: скидку (минимум площади) убрали на другом компьютере — Update здесь её не возвращает; правка обеих сторон — отказ. */
 const r=await t.p.evaluate(()=>{
  const c=oqCustomer({legalName:'Two PCs',code:'TP-1'}),out={};window.alert=m=>{out.said=String(m);};
  const run=(set,drop,mine)=>{const id=oqOrder(c,{customerPo:'PO-'+Math.random().toString(36).slice(2,8)});salesDraftDrop();set(salesRecord(id));touch();salesOrderEdit(id);soDraft.notes='call first';if(mine)mine(soDraft);
   const live=salesRecord(id);drop(live);touch();const ok=salesOrderSave();const o=salesRecord(id);if(!ok)out.said=storageCommandError;const res=[!!ok,(o.adjustments||[]).length,!!o.minArea,o.notes||''];salesDraftDrop(true);return res;};
  const adj=o=>{o.adjustments=normalizeSalesAdjustments([{label:'Discount',amount:-100}]);},no=o=>{delete o.adjustments;};
  out.adj=run(adj,no);out.min=run(o=>{o.minArea={kind:'makeup'};},o=>{delete o.minArea;});out.both=run(adj,no,o=>{o.adjustments[0].amount=-50;});return out;});
 eq('№7: убранная на другом компьютере скидка не вернулась, заметка записана',r.adj,[true,0,false,'call first']);
 eq('№7: … и минимум площади заказа',r.min,[true,0,false,'call first']);
 ok('№7: скидку меняли оба — отказ словами',r.both[0]===false&&/adjustments/.test(r.said||''),r);
 await t.c.close();
};
