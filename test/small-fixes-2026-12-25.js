/* Мелочи проверки 23.12 (25.12.2026): «$1,200» в прайсе из Excel, «914 mm» в строке,
   вопросы про PO, просроченную квоту и срок в прошлом, заметка строки и длинные имена
   в Work order, To batch, Units после отмены, дата после 19:00, столбцы на ноутбуке. */
module.exports=async function({page,eq}){
 console.log('small fixes 2026-12-25');
 const t=await page(undefined,{width:1440,height:900}),p=t.p;await require('./optimization-fixture')(p);
 const run=fn=>p.evaluate(fn).catch(e=>({error:String(e.message).split('\n')[0]}));
 /* Вопросы вместо окон: что спросили и что ответили. */
 await p.evaluate(()=>{
  window.sfAsk=(answer,fn)=>{const keep=[window.confirm,window.alert],said=[];window.confirm=m=>{said.push(m);return answer;};window.alert=m=>said.push('!'+m);try{fn();}finally{[window.confirm,window.alert]=keep;}return said;};
  window.sfDay=n=>{const d=new Date();d.setDate(d.getDate()+n);return salesListDay(d);};
 });

 eq('прайс из Excel: запятая перед тремя цифрами — тысячи, иначе дробь; непонятное — ошибка, а не догадка',await run(()=>
  ['$1,200','1,234','1,234,567.5','1,234.50','2,5','0,125','12.75','','1.200,50','12,34.5','-5'].map(v=>{const n=priceFileParseNum(v);return Number.isNaN(n)?'error':n;})),
  [1200,1234,1234567.5,1234.5,2.5,0.125,12.75,null,'error','error','error']);

 eq('размер «914 mm» в строке заказа: до 1/16″, поле не краснеет; без mm — дюймы',await run(()=>{
  oqReset();const id=oqOrder(oqCustomer({legalName:'Metric Co'}));salesOrderEdit(id);render();
  const el=document.querySelector('[data-so-width]');el.value='914 mm';el.dispatchEvent(new Event('change',{bubbles:true}));
  const r={line:soDraft.lines[0].width16,shown:document.querySelector('[data-so-width]').value,bad:document.querySelector('[data-so-width]').classList.contains('bad'),parse:['1,042mm','914.4 MM','36 1/2','mm','abc mm'].map(salesDimTo16)};
  salesDraftDrop();return r;
 }),{line:576,shown:'36',bad:false,parse:[656,576,584,null,null]});

 eq('PO уже у другого заказа: сохранённый заказ спрашивает, только когда PO поменяли; «нет» — не записан',await run(()=>{
  oqReset();const c=oqCustomer({legalName:'Twin PO Co'});oqOrder(c,{customerPo:'PO-1'});const id=oqOrder(c,{customerPo:'PO-2'});
  salesOrderEdit(id);soDraft.notes='x';const same=sfAsk(true,()=>salesOrderSave());
  soDraft.customerPo='po-1 ';const no=sfAsk(false,()=>salesOrderSave()),kept=salesRecord(id).customerPo;
  soDraft.customerPo='po-1 ';const yes=sfAsk(true,()=>salesOrderSave()),now=salesRecord(id).customerPo;salesDraftDrop();
  return {same,no:no.map(m=>m.split('\n')[0].replace(/order \S+/,'order N')),kept,yes:yes.length,now};
 }),{same:[],no:['PO po-1 is already on order N of this customer.'],kept:'PO-2',yes:1,now:'po-1'});

 eq('Convert to order: просроченная квота и занятый PO — один вопрос; «нет» — заказа нет; свежая квота со своим PO — без вопроса',await run(()=>{
  oqReset();const c=oqCustomer({legalName:'Old Quote Co'});oqOrder(c,{customerPo:'PO-1'});
  const q=oqOrder(c,{kind:'quote'}),r=salesRecord(q);r.status='sent';r.sentAt='2026-01-10T15:00:00.000Z';r.validUntil='2026-07-09';touch();salesDraftDrop();
  const n=DB.salesOrder.length,no=sfAsk(false,()=>salesConvertQuoteRecord(q,'PO-1')),stay=DB.salesOrder.length===n;
  const yes=sfAsk(true,()=>salesConvertQuoteRecord(q,'PO-1')),made=DB.salesOrder.length===n+1;salesDraftDrop();
  const f=oqOrder(c,{kind:'quote'});salesDraftDrop();const fresh=sfAsk(false,()=>salesConvertQuoteRecord(f,'PO-3')),ok=!!DB.salesOrder.find(o=>o.fromQuoteId===f);salesDraftDrop();
  return {no:no.map(m=>m.replace(/(quote|order) (?=[A-Z0-9])\S+/g,'$1 N')),stay,yes:yes.length,made,fresh,ok};
 }),{no:['Prices on quote N were valid until Jul 9, 2026.\nPO PO-1 is already on order N of this customer.\n\nConvert to order anyway?'],stay:true,yes:1,made:true,fresh:[],ok:true});

 eq('Due date в прошлом: вопрос у нового срока; тот же срок у опоздавшего заказа и сегодняшний — без вопроса',await run(()=>{
  oqReset();const id=oqOrder(oqCustomer({legalName:'Late Co'}));salesOrderEdit(id);
  soDraft.dueDate='2026-11-02';const no=sfAsk(false,()=>salesOrderSave()),kept=salesRecord(id).dueDate!=='2026-11-02';
  soDraft.dueDate='2026-11-02';const yes=sfAsk(true,()=>salesOrderSave()).length;
  soDraft.notes='late';const again=sfAsk(false,()=>salesOrderSave()).length,saved=salesRecord(id).notes;
  soDraft.dueDate=finToday();const today=sfAsk(false,()=>salesOrderSave()).length;salesDraftDrop();
  return {no,kept,yes,again,saved,today};
 }),{no:['Due date Nov 2, 2026 is in the past.\n\nSave this order anyway?'],kept:true,yes:1,again:0,saved:'late',today:0});

 eq('Work order: Notes строки печатаются цеху (галочка Line notes), клиенту — нет; длинная Mark своей строкой, год у Required цел',await run(()=>{
  oqReset();const id=oqOrder(oqCustomer({legalName:'Paper Co'}),{customerPo:'PO-2026-12-23/TOWER-B/LEVEL-14/CURTAINWALL-REV-C-FINAL-2/EAST-SIDE-BUILDING',dueDate:'2027-01-05'}),o=salesRecord(id);salesDraftDrop();
  o.lines[0].notes='Do not stack flat';o.lines[0].mark='Level 14 north elevation corner window beside elevator W-14';touch();
  const page=(k,extra)=>docLayout(docBuildModel(k,salesRecord(id),Object.assign(docDefaultOptions(k),extra)))[0].items.filter(x=>x.t==='text');
  const wo=page('workOrder'),has=(l,s)=>l.some(x=>String(x.s).includes(s));
  const box=x=>{const w=docTextWidth(x.s,x.size,x.bold),l=x.align==='right'?x.x-w:x.x;return [l,l+w];};
  const mark=wo.find(x=>String(x.s).startsWith('Level 14')),row=wo.filter(x=>Math.abs(x.y-mark.y)<3),hit=row.flatMap((x,i)=>row.slice(i+1).filter(y=>{const [a,b]=box(x),[c,d]=box(y);return a<d-1&&c<b-1;}).map(y=>x.s+' | '+y.s));
  return {shop:has(wo,'Note: Do not stack flat'),off:has(page('workOrder',{lineNotes:false}),'Do not stack'),client:DOC_SALE.filter(k=>has(page(k),'Do not stack')),hit,required:has(wo.filter(x=>x.y<200),'Tue, Jan 5, 2027')};
 }),{shop:true,off:false,client:[],hit:[],required:true});

 eq('To batch: плитка Production — то же число, что на Overview',await run(()=>{
  oqReset();const id=oqOrder(oqCustomer({legalName:'Queue Co'}));salesDraftDrop();oqThrough(id,'verified');
  const n=glassBatchRows([salesRecord(id)]).length;navGo('production');render();
  return {waiting:n>0,tile:+document.querySelector('.pb-tile.q span').textContent===n,overview:prodQueueAll()===n};
 }),{waiting:true,tile:true,overview:true});

 eq('Units, Glass pcs и Area в списках — без отменённых юнитов',await run(()=>{
  oqReset();const id=oqOrder(oqCustomer({legalName:'Less Co'}));salesDraftDrop();oqThrough(id,'verified');
  const see=()=>{const i={o:salesRecord(id),q:false,c:{},memo:{}};return ['units','pcs','area'].map(k=>salesListValue(i,k));},was=see(),o=salesRecord(id),one=salesLineAreas(o.lines[0],o).actual;
  unitCancel(id,o.lines[0].id,1,'x');const now=see();
  return {was:was.slice(0,2),now:now.slice(0,2),area:Math.abs(was[2]-now[2]-one)<0.11};
 }),{was:[3,6],now:[2,4],area:true});

 eq('Shipping → Ready на 1440: таблица без прокрутки вбок, Select qty на экране; длинный состав режется, размер и номера целы',await run(()=>{
  oqReset();const id=oqOrder(oqCustomer({legalName:'Pinewood Windows And Doors Of Ontario'}),{customerPo:'PO-75087'});salesDraftDrop();oqReady(id);
  navGo('shipping');shippingSetTab('ready');render();
  const tb=document.querySelector('.shipping-ready-table'),w=tb.closest('.sales-table-wrap'),edge=w.getBoundingClientRect().right,th=k=>tb.querySelector('th[data-col="'+k+'"]'),cut=k=>[...tb.tBodies[0].rows].some(r=>{const c=r.cells[th(k).cellIndex];return c.scrollWidth>c.clientWidth+1;});
  return {rows:tb.tBodies[0].rows.length>0,fits:w.scrollWidth<=w.clientWidth+1,qty:th('qty').getBoundingClientRect().right<=edge+1,cut:['order','po','size','ready'].filter(cut)};
 }),{rows:true,fits:true,qty:true,cut:[]});
 await p.setViewportSize({width:1280,height:900});
 eq('ноутбук 1280: Customers без прокрутки — Balance и Status видно, ужат Email, телефон и суммы целы; Ready прячет только Not ready',await run(()=>{
  ['Downtown Furniture Gallery','Premier Glass Railings'].forEach((n,i)=>{const c=oqCustomer({legalName:n,creditLimit:190000});c.contacts=[{id:'CT'+i,name:'Rob Martin',phone:'905-555-3309',email:'orders@'+n.toLowerCase().replace(/ /g,'')+'.example',isPrimary:true}];});touch();
  navGo('customers');render();const tb=document.querySelector('table[data-cw-table="customers"]'),w=tb.closest('.sales-table-wrap'),edge=w.getBoundingClientRect().right,th=k=>tb.querySelector('th[data-col="'+k+'"]'),cut=k=>[...tb.tBodies[0].rows].some(r=>{const c=r.cells[th(k).cellIndex];return c&&c.scrollWidth>c.clientWidth+1;});
  const out={fits:w.scrollWidth<=w.clientWidth+1,seen:['balance','status'].every(k=>th(k).getBoundingClientRect().right<=edge+1),email:cut('email'),cut:['code','phone','credit','balance','lastOrder'].filter(cut)};
  navGo('shipping');shippingSetTab('ready');render();out.hidden=['left','back','qty'].filter(k=>!document.querySelector('.shipping-ready-table th[data-col="'+k+'"]'));return out;
 }),{fits:true,seen:true,email:true,cut:[],hidden:['left']});

 /* 24.12 в 01:30 по Гринвичу — в Торонто ещё 23.12, 20:30. */
 const cdp=await t.c.newCDPSession(p);await cdp.send('Emulation.setTimezoneOverride',{timezoneId:'America/Toronto'});await t.c.clock.setFixedTime(new Date('2026-12-24T01:30:00Z'));
 eq('после 19:00: Order date стикера, поле Date бланка и поля Custom text — сегодняшние; срок квоты «сегодня» при Convert остаётся',await run(()=>{
  oqReset();const c=oqCustomer({legalName:'Eve Co'}),id=oqOrder(c,{dueDate:'2027-01-05'}),o=salesRecord(id);salesDraftDrop();
  const q=oqOrder(c,{kind:'quote',dueDate:'2026-12-23'});salesDraftDrop();salesConvertQuoteRecord(q,'PO-E');const due=DB.salesOrder.find(x=>x.fromQuoteId===q).dueDate;salesDraftDrop();
  return {sticker:stkOrderData(o,o.lines[0],0).created,field:docBuildModel('confirmation',o,docDefaultOptions('confirmation')).data.date,custom:stkVars(o,o.lines[0],0)['Order: Created at'],due};
 }),{sticker:'Dec 23',field:'2026-12-23',custom:'Wed Dec 23',due:'2026-12-23'});

 eq('мелочи 25.12: без ошибок страницы',t.errs,[]);
 await t.c.close();
};
