/* Shipping PR 1: physical units, atomic office PS, print boundary and Net.
   Actual station scans and assemblies, not fabricated Ready statuses. */
module.exports=async function({page,eq,ok}){
 console.log('shipping');const t=await page();await require('./optimization-fixture')(t.p);
 await t.p.evaluate(()=>{
  window.shSeed=function(n){oqReset();DB.carrier=[];DB.carrierSeq={};carrierAdd('SL',2);const c=oqCustomer(),ids=[];for(let k=0;k<(n||1);k++){const id=oqOrder(c);salesDraftDrop();oqThrough(id,'ready');ids.push(id);}return ids;};
  /* method 'delivery' — там, где проверяется скид на бумаге: у стойки (pickup) клиенту выдают юниты, а не скид. */
  window.shCreate=function(ids,count,method){const os=ids.map(salesRecord),all=os.flatMap(shippingAvailable);return shippingCreate({customerId:os[0].customerId,method:method||'pickup',shipTo:method==='delivery'?{address1:'1 Main St'}:{},date:finToday(),items:(count==null?all:all.slice(0,count)).map(shippingItem),extras:[]});};
  window.shFail=fn=>testFailWrite(fn,new Error('Disk full'));
  window.print=()=>{window.shPrints=(window.shPrints||0)+1;};
 });
 eq('Ready is derived from all assembled glass; undo moves the entire unit back atomically',await t.p.evaluate(()=>{
  const [id]=shSeed(),o=salesRecord(id),u=shippingAvailable(o)[0],rec=stationScansFor(u.pieces[0]).find(s=>s.station===shippingStations().ready),ready=shippingSummary(o).ready;
  const undo=stationUndo(rec.id,{name:'QA'});const q=shippingSummary(o);return {ready,before:u.pieces.length,undone:undo.pieces.length,status:o.status,left:q.ready,wait:u.pieces.map(p=>stationPlace(stationGlass(p)).waiting)};
 }),{ready:3,before:2,undone:2,status:'batched',left:2,wait:['SHIPR','SHIPR']});
 eq('One PS reserves units across three orders and releases them on cancellation',await t.p.evaluate(()=>{
  const ids=shSeed(3),made=shCreate(ids),s=made.value;const second=shCreate(ids),duplicate=shippingCreate({...s,id:undefined});
  const reserved=ids.map(id=>shippingAvailable(salesRecord(id)).length);shippingRevert(s.id,'cancel');return {ok:made.ok,orders:shippingOrderIds(s).length,reserved,duplicate:duplicate.ok,empty:second.ok,restored:ids.map(id=>shippingAvailable(salesRecord(id)).length)};
 }),{ok:true,orders:3,reserved:[0,0,0],duplicate:false,empty:true,restored:[3,3,3]});
 eq('Partial dispatch, out-of-order receipts and last Net date; Before survives later PS',await t.p.evaluate(()=>{
  const [id]=shSeed(),o=salesRecord(id),a=shCreate([id],1).value;shippingMarkShipped(a.id);const partial={status:o.status,back:shippingSummary(o).back,bill:finBillingDate(o)};
  const b=shCreate([id]).value;shippingMarkShipped(b.id);const doc=JSON.stringify(shippingDocument(a));shippingMarkDelivered(b.id);const pending={status:o.status,bill:finBillingDate(o)};
  shippingScanSigned(a.number,'Receiver');const complete={status:o.status,bill:finBillingDate(o)===finToday(),due:finPaymentDue(o)===finAddDays(finToday(),30),back:shippingSummary(o).back,via:o.fulfilledVia};
  return {partial,pending,complete,same:doc===JSON.stringify(shippingDocument(a)),again:shippingScanSigned(a.number).ok};
 }),{partial:{status:'shipping',back:2,bill:''},pending:{status:'shipping',bill:''},complete:{status:'done',bill:true,due:true,back:0,via:'pickup'},same:true,again:true});
 eq('Undo receipt and dispatch remove only PS-owned scans, restore availability after cancel',await t.p.evaluate(()=>{
  const [id]=shSeed(),o=salesRecord(id),s=shCreate([id]).value;shippingMarkShipped(s.id);shippingMarkDelivered(s.id);salesSetRecordStatus(id,'closed');const before=DB.stationScan.filter(s=>!s.undoneAt).length;
  const receipt=shippingRevert(s.id,'receipt'),noDate=!finBillingDate(o),dispatch=shippingRevert(s.id,'dispatch'),reserved=shippingAvailable(o).length;shippingRevert(s.id,'cancel');return {receipt:receipt.ok,noDate,dispatch:dispatch.ok,reserved,available:shippingAvailable(o).length,status:o.status,removed:before-DB.stationScan.filter(s=>!s.undoneAt).length};
 }),{receipt:true,noDate:true,dispatch:true,reserved:0,available:3,status:'ready',removed:6});
 eq('Storage failure rolls back PS, reservations, status, scan IDs and log together',await t.p.evaluate(()=>{
  const [id]=shSeed();let before=JSON.stringify(DB);const failed=shFail(()=>shCreate([id]));const createSame=before===JSON.stringify(DB);const s=shCreate([id]).value;before=JSON.stringify(DB);const dispatch=shFail(()=>shippingMarkShipped(s.id));return {create:failed.ok,createSame,dispatch:dispatch.ok,same:before===JSON.stringify(DB)};
 }),{create:false,createSame:true,dispatch:false,same:true});
 eq('Printed planned PS is the NCR boundary, printing does not deliver or start Net',await t.p.evaluate(()=>{
  const [id]=shSeed(),o=salesRecord(id),s=shCreate([id],1).value,unit=s.items[0];shippingPrint(s.id);const blocked=stationBreak('SHIPR',{kind:'peek',g:stationGlass(unit.pieces[0])},{name:'QA'},ncrReasonsFor('SHIPR',{activeOnly:true})[0].id);
  const warning=ncrStageWarning(o,{where:'SHIP',lines:{[unit.lineId]:{on:true}}});return {printed:!!s.printedAt,status:s.status,order:o.status,bill:finBillingDate(o),recut:/NCR/.test(blocked.error||''),ncr:warning,ps:DB.shipment.length};
 }),{printed:true,status:'planned',order:'ready',bill:'',recut:true,ncr:'',ps:1});
 eq('Recut replaces a broken unshipped assembly after a partial shipment',await t.p.evaluate(()=>{
  const [id]=shSeed(),o=salesRecord(id),first=shCreate([id],1).value;shippingMarkShipped(first.id);shippingMarkDelivered(first.id);
  const broken=shippingAvailable(o)[0],g=stationGlass(broken.pieces[0]),r=stationBreak('SHIPR',{kind:'peek',g},{name:'QA'},ncrReasonsFor('SHIPR',{activeOnly:true})[0].id);
  const b=glassBatchAssign(glassBatchRows([o]),{}),kept=o.status;oqReady(id);const last=shCreate([id]).value;
  const includes=last.items.some(i=>i.pieces.some(p=>r.allNew.includes(p)));shippingMarkShipped(last.id);shippingMarkDelivered(last.id);return {recut:r.ok,batch:!!b,kept,includes,status:o.status,back:shippingSummary(o).back,qty:o.lines[0].qty};
 }),{recut:true,batch:true,kept:'shipping',includes:true,status:'done',back:0,qty:2});
 eq('Stock-only Verify is Ready; the final stock receipt also gates Net',await t.p.evaluate(()=>{
  oqReset();const c=oqCustomer(),o=normalizeSalesOrder({id:'SO-STOCK',businessNumber:'ST1',customerId:c.id,status:'new',lines:[],extraItems:[{id:'EXT-1',table:'stockItem',itemId:'X',qty:2,priceOverride:20}]});DB.salesOrder.push(o);salesSetRecordStatus(o.id,'verified');const ready=o.status;
  const make=()=>shippingCreate({customerId:c.id,method:'pickup',shipTo:{},date:finToday(),items:[],extras:[{orderId:o.id,extraId:'EXT-1',qty:1}]}).value;
  const a=make();shippingMarkShipped(a.id);shippingMarkDelivered(a.id);const partial=[o.status,finBillingDate(o),shippingSummary(o).back];const b=make();shippingMarkShipped(b.id);shippingMarkDelivered(b.id);return {ready,partial,done:o.status,billed:finBillingDate(o)===finToday()};
 }),{ready:'ready',partial:['shipping','',1],done:'done',billed:true});
 eq('Cash debt is checked separately at create and every print; Back writes nothing',await t.p.evaluate(()=>{
  const [id]=shSeed(),o=salesRecord(id);finSaveTerms(id,{paymentMode:'cash',depositPercent:50,creditDays:null,issuedOn:'',dueOn:''},'');tab='shipping';shippingOpen(o.customerId);shippingDraft.method='pickup';shippingSave();const create=salesDialog.buttons.map(b=>b.label);oqChoose('Back');const none=DB.shipment.length;
  shippingSave();oqChoose('Create anyway');const s=DB.shipment[0];shippingPrint(s.id);const print=salesDialog.buttons.map(b=>b.label);oqChoose('Back');const noPrint=!s.printedAt;shippingPrint(s.id);oqChoose('Print anyway');const once=!!s.printedAt;shippingPrint(s.id);const again=!!salesDialog;oqChoose('Back');return {create,none,print,noPrint,once,again};
 }),{create:['Back','Create anyway','Take payment'],none:0,print:['Back','Print anyway','Take payment'],noPrint:true,once:true,again:true});
 eq('Credit Hold checks and stale confirmation prevent the entire PS',await t.p.evaluate(()=>{
  const ids=shSeed(2),o=salesRecord(ids[0]);salesFindCustomer(o.customerId).onHold=true;shippingOpen(o.customerId);shippingDraft.method='pickup';shippingSave();const title=salesDialog.title;DB.salesOrder[1].customerPo='Changed elsewhere';oqChoose('Create anyway');return {hold:title.includes('On Hold'),ps:DB.shipment.length,error:shippingNotice.error};
 }),{hold:true,ps:0,error:true});
 eq('A sent order cannot be cancelled; stale Sales cannot change customer or stock quantities on PS',await t.p.evaluate(()=>{
  const [id]=shSeed(),o=salesRecord(id),s=shCreate([id],1).value;shippingMarkShipped(s.id);const cancelled=salesSetRecordStatus(id,'cancelled'),d=shippingClone(o);d.customerId='other';const customer=shippingSaveGuard(d,o);return {cancelled,status:o.status,guard:!!customer};
 }),{cancelled:false,status:'shipping',guard:true});
 eq('Historical done/closed without PS remains fulfilled; manual Ready recalculates from scans',await t.p.evaluate(()=>{
  oqReset();const c=oqCustomer(),id=oqOrder(c),o=salesRecord(id);o.status='done';o.fulfilledVia='delivery';o.statusDates.done='2026-09-01T12:00:00.000Z';const before=finBillingDate(o);normalizeShipments();const q=shippingSummary(o);const a={back:q.back,shipped:q.shipped,status:o.status,date:finBillingDate(o)===before};
  o.status='ready';normalizeShipments();return {a,ready:o.status,ps:DB.shipment.length};
 }),{a:{back:0,shipped:3,status:'done',date:true},ready:'verified',ps:0});
 eq('Ready stations come from always sequence, not SHIPR/SHIP literals',await t.p.evaluate(()=>{
  oqReset();const old=shippingClone(DB.station);DB.station.forEach(s=>{if(s.code==='SHIPR')s.code='PACK';if(s.code==='SHIP')s.code='DISPATCH';});stationRouteCache.clear();const id=oqOrder(oqCustomer());salesDraftDrop();oqThrough(id,'ready');const o=salesRecord(id),out={codes:shippingStations(),ready:shippingSummary(o).ready};DB.station=old;return out;
 }),{codes:{ready:'PACK',ship:'DISPATCH'},ready:3});
 eq('Import roundtrip preserves PS, duplicate units and malformed shipments are rejected',await t.p.evaluate(()=>{
  const [id]=shSeed(),s=shCreate([id],1).value;shippingMarkShipped(s.id);const source=shippingClone(DB),round=prepareImportedState(source);let duplicate=false,invalid=false;
  const clone=shippingClone(s);clone.id='PS-OTHER';clone.number='PS-0999';source.shipment.push(clone);try{validateShipmentPayload(source);}catch(e){duplicate=true;}
  try{validateShipmentPayload({shipment:[{number:'oops'}]});}catch(e){invalid=true;}return {number:round.shipment[0].number,status:round.salesOrder.find(o=>o.id===id).status,duplicate,invalid};
 }),{number:'PS-0001',status:'shipping',duplicate:true,invalid:true});
 eq('Address is a snapshot, PS has quantities/barcode/signature and one Letter page per skid',await t.p.evaluate(()=>{
  const [id]=shSeed(),o=salesRecord(id);shippingAvailable(o).forEach(i=>i.pieces.forEach(p=>{stationScansFor(p).at(-1).on='SL-1';}));const s=shCreate([id],null,'delivery').value;s.shipTo=shippingAddress({address1:'10 Glass St',city:'Toronto',postalCode:'A1A1A1',contact:'Pat'});const c=salesFindCustomer(o.customerId);c.addresses=[{type:'delivery',address1:'Changed address'}];
  const d=shippingDocument(s),pages=shippingPages(d),text=pages.flatMap(p=>p.items.filter(i=>i.t==='text').map(i=>i.s)).join(' '),skid=pages.at(-1).items.find(i=>i.t==='text'&&i.s==='SL-1');return {pages:pages.length,skid:skid.size,address:text.includes('10 Glass St'),unchanged:!text.includes('Changed address'),columns:['Ordered','Before','Now','Back order'].every(x=>text.includes(x)),signature:text.includes('Signature'),money:/\$|Subtotal|Tax|Balance due/.test(text),barcode:pages[0].items.some(i=>i.t==='rect'&&i.fill==='#000000')};
 }),{pages:2,skid:52,address:true,unchanged:true,columns:true,signature:true,money:false,barcode:true});
 eq('Skid sheet (owner 05.11): QR place in the corner, the code with units beside it, From / To; orders in the order they went on, lines by place # — counted from scans at print time, not stored in the PS',await t.p.evaluate(()=>{
  const ids=shSeed(2),os=ids.map(salesRecord);let k=0;
  /* Второй заказ положили на скид первым. */
  [os[1],os[0]].forEach(o=>shippingAvailable(o).forEach(i=>i.pieces.forEach(p=>{const sc=stationScansFor(p).at(-1);sc.on='SL-1';sc.at='2026-01-01T10:00:'+String(10+k++).padStart(2,'0')+'.000Z';})));
  const s=shCreate(ids,null,'delivery').value,d=shippingDocument(s),before=JSON.stringify(d),pages=shippingPages(d),sheet=pages.at(-1).items,txt=sheet.filter(i=>i.t==='text');
  const code=txt.find(i=>i.s==='SL-1'),units=txt.find(i=>/^\d+ units? · /.test(i.s)),heads=txt.filter(i=>/^Order /.test(i.s)).map(i=>i.s.split(' ')[1]);
  const qr=sheet.find(i=>i.t==='rect'&&i.w===72&&i.h===72),places=txt.filter(i=>/^#\d/.test(i.s)).map(i=>i.s);
  return {title:txt.some(i=>i.s==='SKID CONTENTS · '+s.number),size:code.size,beside:units.x>code.x+docTextWidth('SL-1',52,true)&&units.y===code.y,qr:qr&&[qr.x+qr.w,qr.y],fromTo:['FROM','TO'].every(x=>txt.some(i=>i.s===x)),
   first:heads[0]===String(os[1].businessNumber),orders:heads.length,places:places[0]==='#1'||/^#1–/.test(places[0]),total:txt.some(i=>i.s==='Total'),note:txt.some(i=>i.s==='#1 went on first.'),same:JSON.stringify(shippingDocument(s))===before};
 }),{title:true,size:52,beside:true,qr:[576,30],fromTo:true,first:true,orders:2,places:true,total:true,note:true,same:true});
 eq('Editing a printed planned PS requires reprint and empty dispatch is refused',await t.p.evaluate(()=>{
  const [id]=shSeed(),s=shCreate([id],1).value;shippingPrint(s.id);const d=shippingClone(s);d.items=shippingAvailable(salesRecord(id),s.id).map(shippingItem);shippingUpdate(s.id,d);const reprint=shippingNeedsReprint(s),empty=shippingCreate({customerId:s.customerId,method:'pickup',date:finToday(),shipTo:{},items:[],extras:[]}).value;return {reprint,empty:shippingMarkShipped(empty.id).ok};
 }),{reprint:true,empty:false});
 eq('IGU and laminate use the actual cross-index assembly, not matching G indices',await t.p.evaluate(()=>{
  return ['double','laminated'].map(type=>{
   oqReset();const id=oqOrder(oqCustomer());salesOrderEdit(id);const l=soDraft.lines[0],m=salesMakeupById(soDraft,l.makeupId);soDraft.lines=[l];
   if(type==='laminated'){const pn=salesDefaultPane(0);pn.category='laminated';['outer','inner'].forEach(k=>Object.assign(pn.laminated[k],{glassProductId:glassProductByCode('6CLEAR').id,thicknessMm:6,heatTreatmentId:'HT-FT'}));m.unitType='single';m.panes=[normalizeSalesPane(pn,0)];m.cavities=[];}
   salesOrderSave();salesDraftDrop();oqThrough(id,'batched');const o=salesRecord(id),line=o.lines[0],merge=stationUnitMerge(o,line),keys=stationLineKeys(o,line),pm=glassPieceMap(id),parts=keys.map(k=>pm.get(k).ids);
   const pair=[parts[0][1],parts[1][0]],who={name:'QA'};
   for(const piece of parts.flat()){for(let n=0;n<15;n++){const pl=stationPlace(stationGlass(piece));if(pl.waiting===merge)break;stationMove(pl.waiting,stationCheck(pl.waiting,piece),who,{});}}
   pair.forEach(piece=>stationMove(merge,stationCheck(merge,piece),who,{}));oqReady(id);
   const u=shippingAvailable(o).find(i=>i.unit===1),correct=pair.every(p=>u.pieces.includes(p)),s=shCreate([id]).value;shippingMarkShipped(s.id);shippingMarkDelivered(s.id);return {correct,qty:s.items.length,done:o.status};
  });
 }),[{correct:true,qty:2,done:'done'},{correct:true,qty:2,done:'done'}]);
 eq('A single-lite recut fills only the remaining slot after the first shipment',await t.p.evaluate(()=>{
  oqReset();const id=oqOrder(oqCustomer());salesOrderEdit(id);const m=soDraft.makeups[0];m.unitType='single';m.panes=[m.panes[0]];m.cavities=[];soDraft.lines=[soDraft.lines[0]];salesOrderSave();salesDraftDrop();oqThrough(id,'ready');const o=salesRecord(id),a=shCreate([id],1).value;shippingMarkShipped(a.id);shippingMarkDelivered(a.id);
  const old=shippingAvailable(o)[0],r=stationBreak(shippingStations().ready,{kind:'peek',g:stationGlass(old.label)},{name:'QA'},ncrReasonsFor('SHIPR',{activeOnly:true})[0].id);glassBatchAssign(glassBatchRows([o]),{});oqReady(id);const b=shCreate([id]).value;shippingMarkShipped(b.id);shippingMarkDelivered(b.id);return {recut:r.ok,replaced:b.items[0].label!==old.label,unique:a.items[0].unit!==b.items[0].unit,total:shippingSummary(o).delivered,status:o.status};
 }),{recut:true,replaced:true,unique:true,total:2,status:'done'});
 eq('Mixed-customer skid selection includes only that customer in the PS',await t.p.evaluate(()=>{
  const [id]=shSeed(),o=salesRecord(id),other=oqOrder(oqCustomer({legalName:'Other customer'}));salesDraftDrop();oqThrough(other,'ready');[o,salesRecord(other)].flatMap(shippingAvailable).forEach(i=>i.pieces.forEach(p=>stationScansFor(p).at(-1).on='SL-1'));
  shippingSelectSkid(o.customerId,'SL-1',true);shippingOpen(o.customerId);return {qty:shippingDraft.items.length,own:shippingDraft.items.every(i=>i.orderId===id),selected:shippingSelection.size};
 }),{qty:3,own:true,selected:3});
 eq('Ticked orders only: the PS takes their units and their stock, nothing from the other orders; a stock-only order can be ticked; nothing ticked takes everything ready',await t.p.evaluate(()=>{
  const [a,b]=shSeed(2),c=salesRecord(a).customerId,ob=salesRecord(b);ob.extraItems.push({id:'EXT-B',table:'stockItem',itemId:'X',qty:2,priceOverride:20});
  const st=normalizeSalesOrder({id:'SO-STOCK3',businessNumber:'ST3',customerId:c,status:'new',lines:[],extraItems:[{id:'EXT-S',table:'stockItem',itemId:'X',qty:1,priceOverride:20}]});DB.salesOrder.push(st);salesSetRecordStatus(st.id,'verified');
  tab='shipping';shippingTab='ready';render();
  const draft=()=>{shippingOpen(c);const d=shippingDraft,out=[d.items.length,[...new Set(d.items.map(i=>i.orderId))].map(id=>salesRecord(id).businessNumber).join(),d.extras.map(x=>x.extraId+'×'+x.qty).join()];shippingDraft=null;return out;};
  /* Ready — плоский список (вариант Б владельца, 07.11.2026): заказ «отмечен», когда отмечены все его строки. */
  const boxes=()=>[a,b,st.id].map(id=>{const on=[...document.querySelectorAll(`[data-sl-scope="shippingReady"] tr[data-ready-order="${id}"] td.sl-check input`)].filter(e=>!e.disabled);return (on.length?'on':'off')+(on.length&&on.every(e=>e.checked)?'+':'');}),A=salesRecord(a).businessNumber,B=ob.businessNumber,out={enabled:boxes()};
  out.all=draft();shippingSelectOrder(a,true);out.a=draft();shippingSelectOrder(st.id,true);out.aStock=draft();out.ticked=boxes();
  shippingSelectOrder(a,false);out.stockOnly=draft();shippingSelectOrder(st.id,false);shippingSelectQty(b,ob.lines[0].id,1);out.bOne=draft();
  return [out,A,B].map((x,n)=>n?undefined:Object.assign(x,{all:x.all.join('|')===[6,A+','+B,'EXT-B×2,EXT-S×1'].join('|'),a:x.a.join('|')===[3,A,''].join('|'),aStock:x.aStock.join('|')===[3,A,'EXT-S×1'].join('|'),stockOnly:x.stockOnly.join('|')===[0,'','EXT-S×1'].join('|'),bOne:x.bOne.join('|')===[1,B,'EXT-B×2'].join('|')}))[0];
 }),{enabled:['on','on','on'],all:true,a:true,aStock:true,ticked:['on+','on','on+'],stockOnly:true,bOne:true});
 eq('Customer warning is asked once with the balance of all its orders in the PS; a cash balance is still asked per order',await t.p.evaluate(()=>{
  const sum=ids=>finFmt(finMoney(ids.reduce((s,id)=>s+finOrderBalance(salesRecord(id)).balance,0))),open=ids=>{const c=salesFindCustomer(salesRecord(ids[0]).customerId);tab='shipping';shippingOpen(c.id);shippingDraft.method='pickup';return c;};
  let ids=shSeed(1),c=open(ids);c.onHold=true;c.holdReason='Late';shippingSave();const one=salesDialog.rows.map(r=>r[0]).join('|')==='Hold reason|Order '+salesRecord(ids[0]).businessNumber;oqChoose('Back');
  ids=shSeed(3);c=open(ids);c.onHold=true;shippingSave();const d=salesDialog,row=d.rows.at(-1);oqChoose('Create anyway');const once={hold:d.title.includes('On Hold'),label:row[0],sum:row[1]===sum(ids)&&row[1]!==sum(ids.slice(0,1)),again:!!salesDialog,ps:DB.shipment.length,orders:DB.shipment.length&&shippingOrderIds(DB.shipment[0]).length};
  ids=shSeed(2);ids.forEach(id=>finSaveTerms(id,{paymentMode:'cash',depositPercent:50,creditDays:null,issuedOn:'',dueOn:''},''));open(ids);shippingSave();const titles=[salesDialog.title];oqChoose('Create anyway');titles.push(salesDialog&&salesDialog.title);oqChoose('Create anyway');
  return {one,once,cash:titles.join('|')===ids.map(id=>'Order '+salesRecord(id).businessNumber+' has a balance due').join('|'),ps:DB.shipment.length,dialog:!!salesDialog};
 }),{one:true,once:{hold:true,label:'These 3 orders',sum:true,again:false,ps:1,orders:3},cash:true,ps:1,dialog:false});
 eq('Shipments look like the Sales list: short date, status pill, PS contents as a table with the main action highlighted',await t.p.evaluate(()=>{
  const [id]=shSeed(),s=shCreate([id],null,'delivery').value;tab='shipping';shippingTab='shipments';shippingOpenId=s.id;render();
  const row=document.querySelector('[data-ps="'+s.number+'"]'),card=document.querySelector('.shipping-detail');
  return {date:row.cells[3].textContent===salesListShortDay(finToday()),pill:row.querySelector('.pill.st-new').textContent,card:card.querySelector('.shipping-customer-head .pill').textContent,head:[...card.querySelectorAll('th')].map(e=>e.textContent).filter(Boolean).join('|'),main:card.querySelector('button.pri').textContent,toolbar:!!document.querySelector('.shipping-list-card [data-order-lookup]')};
 }),{date:true,pill:'Planned',card:'Planned',head:'Line / Mark|Size|Makeup|Skids|Qty|Before|Back order',main:'Ship',toolbar:true});
 eq('Shipments: no days column (owner, 05.11.2026), the day is the Date filter, a quick view looks past the day, a status narrows the day',await t.p.evaluate(()=>{
  const ids=shSeed(2),a=shCreate([ids[0]],null,'delivery').value,b=shCreate([ids[1]],null,'delivery').value,old=salesListDay(new Date(Date.now()-3*864e5));
  DB.shipment.find(s=>s.id===b.id).date=old;tab='shipping';shippingTab='shipments';shippingOpenId='';shippingStatusKey='';render();
  const rows=()=>[...document.querySelectorAll('tr[data-ps]')].map(r=>r.dataset.ps).join(','),foot=()=>document.querySelector('.sl-foot [data-foot-count] b').textContent,date=()=>document.querySelector('[data-created-range]').textContent.replace('▾','');
  const out={first:[rows()===a.number,date()==='Date: '+salesListShortDay(finToday()),!document.querySelector('[data-day],.ship-days')]};
  shippingSetDay(old);out.day=[rows()===b.number,date()==='Date: '+salesListShortDay(old)];
  shippingQuickPick('attention');out.attention=[rows()===b.number,document.querySelector('[data-quick=attention]').textContent.includes('1')];
  shippingQuickPick('today');out.today=rows()===a.number;
  shippingQuickPick('all');shippingSetDay('');out.all=[rows().split(',').length,foot(),date()==='Date: All time'];
  shippingStatusPick('Shipped');out.shipped=[rows(),!document.querySelector('.sl-foot')];shippingStatusPick('Shipped');
  shippingSetDay(finToday());shippingOpenId=b.id;render();out.reveal=[rows()===b.number,date()==='Date: '+salesListShortDay(old)];
  return out;
 }),{first:[true,true,true],day:[true,true],attention:[true,true],today:true,all:[2,'2 packing slips',true],shipped:['',true],reveal:[true,true]});
 eq('Signed PS accepts a bare number: 1, ps 1 and PS-0001 are the same slip; text and an unknown number are refused',await t.p.evaluate(()=>{
  const [id]=shSeed(),s=shCreate([id],null,'pickup').value,bad=shippingScanSigned('abc','',finToday()),miss=shippingScanSigned('9999','',finToday()),out=shippingScanSigned(' ps 1 ','Ann',finToday());
  return {number:s.number,bad:bad.ok,miss:miss.ok,out:out.ok&&out.value.number,status:shippingFind(s.id).status};
 }),{number:'PS-0001',bad:false,miss:false,out:'PS-0001',status:'delivered'});
 eq('Create packing slip: только отмеченное; без выбора — все заказы с готовым, без пустых заголовков',await t.p.evaluate(()=>{
  const ids=shSeed(3),o=salesRecord(ids[1]),u=shippingAvailable(o)[0];tab='shipping';shippingTab='ready';render();
  shippingCustomer=o.customerId;shippingSelection.clear();shippingSelection.add(u.label);shippingOpen(o.customerId);render();
  const heads=()=>[...document.querySelectorAll('.shipping-modal h4')].map(h=>h.textContent.includes(o.businessNumber)),picked={heads:heads(),rows:document.querySelectorAll('.shipping-modal .shipping-pick').length};
  shippingDraft=null;shippingSelection.clear();shippingOpen(o.customerId);render();const all=heads().length,edit=shCreate([ids[0]]).value;
  shippingDraft=null;shippingOpen(o.customerId,edit.id);render();const empty=[...document.querySelectorAll('.shipping-modal h4')].filter(h=>!h.nextElementSibling||!h.nextElementSibling.matches('.shipping-pick')).length;
  shippingDraft=null;render();return {picked,all,empty};
 }),{picked:{heads:[true],rows:1},all:3,empty:0});
 eq('Штрихкод Packing slip: у правого края листа, полоса 0.02″',await t.p.evaluate(()=>{
  const [id]=shSeed(),s=shCreate([id]).value,bars=shippingPages(shippingDocument(s))[0].items.filter(i=>i.t==='rect'&&i.fill==='#000000');
  return {right:Math.round(Math.max(...bars.map(b=>b.x+b.w))),thin:Math.min(...bars.map(b=>b.w))};
 }),{right:576,thin:1.44});
 eq('Просмотр PS: окно поверх списка, страница на месте; × закрывает',await t.p.evaluate(()=>{
  const [id]=shSeed(),s=shCreate([id]).value;tab='shipping';shippingTab='shipments';shippingOpenId='';render();const y=scrollY;shippingShow(s.id);
  const win=document.querySelector('.sales-service-modal-back .shipping-detail-window .shipping-detail'),over=getComputedStyle(document.querySelector('.shipping-detail-back')).position,list=!!document.querySelector('[data-ps="'+s.number+'"]');
  document.querySelector('.shipping-detail-close').click();return {win:!!win,over,list,same:scrollY===y,closed:!document.querySelector('.shipping-detail'),id:shippingOpenId};
 }),{win:true,over:'fixed',list:true,same:true,closed:true,id:''});
 eq('Старый PS с заказом в архиве печатается, Order not found только у пропавшего заказа',await t.p.evaluate(()=>{
  const [id]=shSeed(),s=shCreate([id],null,'delivery').value;shippingMarkShipped(s.id);shippingMarkDelivered(s.id);
  const o=salesRecord(id);DB.salesOrder=DB.salesOrder.filter(x=>x.id!==id);storageInvalidate();archiveIndex.set(id,{customerId:o.customerId,day:finToday()});
  const before=window.shPrints||0;shippingNotice=null;shippingPrint(s.id);const printed=(window.shPrints||0)-before,notice=shippingNotice;
  archiveIndex.delete(id);shippingNotice=null;shippingPrint(s.id);const gone=shippingNotice&&shippingNotice.text;shippingNotice=null;return {printed,notice,gone};
 }),{printed:1,notice:null,gone:'Order not found.'});
 eq('PS includes unselected order lines with Now zero and the remaining backorder',await t.p.evaluate(()=>{
  const [id]=shSeed(),s=shCreate([id],1).value,d=shippingDocument(s);return d.orders[0].rows.map(r=>[r.ordered,r.before,r.now,r.back]);
 }),[[2,0,1,1],[1,0,0,1]]);
 eq('Cancelled PS keeps its document and roundtrips after the order line is removed',await t.p.evaluate(()=>{
  const [id]=shSeed(),s=shCreate([id],1).value;shippingRevert(s.id,'cancel');const old=JSON.stringify(shippingDocument(s));salesRecord(id).lines=[];let valid=true;try{validateShipmentPayload(DB);}catch(e){valid=false;}return {valid,frozen:JSON.stringify(shippingDocument(s))===old};
 }),{valid:true,frozen:true});
 eq('Moving reserved glass to another skid requires reprint and refreshes the printed snapshot',await t.p.evaluate(()=>{
  const [id]=shSeed(),s=shCreate([id],1,'delivery').value;shippingPrint(s.id);s.items[0].pieces.forEach(p=>stationScansFor(p).at(-1).on='SL-2');const reprint=shippingNeedsReprint(s);shippingPrint(s.id);return {reprint,skid:s.items[0].skid,current:!shippingNeedsReprint(s)};
 }),{reprint:true,skid:'SL-2',current:true});
 /* Доработка Claude 05.10.2026: ошибка сохранения заказа со складской
    позицией в PS, вкладка Ready без пустых строк, самовывоз одним сканом,
    слова на PS, счётчики вкладок и индексы один раз на экран. */
 eq('Order with stock items on a PS saves unchanged; reducing below the PS quantity is refused',await t.p.evaluate(()=>{
  oqReset();const c=oqCustomer(),o=normalizeSalesOrder({id:'SO-STOCK2',businessNumber:'ST2',customerId:c.id,customerPo:'PO-ST2',dueDate:'2026-12-01',status:'new',lines:[],extraItems:[{id:'EXT-1',table:'stockItem',itemId:'X',qty:3,priceOverride:20}]});DB.salesOrder.push(o);salesSetRecordStatus(o.id,'verified');
  const made=shippingCreate({customerId:c.id,method:'pickup',shipTo:{},date:finToday(),items:[],extras:[{orderId:o.id,extraId:'EXT-1',qty:2}]}).ok;
  const same=shippingSaveGuard(shippingClone(o),o),less=shippingClone(o);less.extraItems[0].qty=1;const refused=shippingSaveGuard(less,o);
  tab='sales';salesOrderEdit(o.id);const ui=!!salesOrderSave();salesDraftDrop();return {made,same,refused,ui};
 }),{made:true,same:'',refused:'Stock items on a packing slip cannot be removed or reduced below its quantity.',ui:true});
 eq('Ready lists only lines with ready units; Back order shows only after the first shipment',await t.p.evaluate(()=>{
  const [id]=shSeed(),o=salesRecord(id),second=o.lines[1].id,u=shippingAvailable(o).find(i=>i.lineId===second);
  const rec=stationScansFor(u.pieces[0]).find(s=>s.station===shippingStations().ready);stationUndo(rec.id,{name:'QA'});
  tab='shipping';shippingTab='ready';render();
  /* Back order — ячейка строки (плоский список, вариант Б). */
  const back=()=>{const w=document.querySelector('[data-sl-scope="shippingReady"]'),i=[...w.querySelectorAll('thead th')].findIndex(x=>x.dataset.col==='back'),tr=w.querySelector('tr[data-ready-line]');return tr?tr.children[i].textContent.trim():'';};
  const lines=[...document.querySelectorAll('[data-ready-line]')].map(r=>r.getAttribute('data-ready-line')),before=back();
  const s=shCreate([id],1).value;shippingMarkShipped(s.id);render();const after=back(),want=String(shippingSummary(o).lines[0].back);
  return {lines:lines.length===1&&lines[0]===o.lines[0].id,before,after:after===want};
 }),{lines:true,before:'–',after:true});
 eq('Pickup: one scan of the signed PS ships and picks up; a failure rolls back both; delivery still needs Loaded',await t.p.evaluate(()=>{
  let [id]=shSeed(),s=shCreate([id]).value;const ship=shippingStations().ship;
  const bad=shippingScanSigned(s.number,'Front desk','2999-01-01'),rolled={ok:bad.ok,status:shippingFind(s.id).status,scans:DB.stationScan.filter(x=>x.station===ship&&!x.undoneAt).length};
  const out=shippingScanSigned(s.number,'Front desk');s=shippingFind(s.id);
  const one={ok:out.ok,status:s.status,order:salesRecord(id).status,by:s.receivedBy,scanned:s.items.every(i=>i.pieces.every(p=>stationScansFor(p).some(x=>x.station===ship)))};
  [id]=shSeed();const o=salesRecord(id),d=shippingCreate({customerId:o.customerId,method:'delivery',shipTo:{address1:'1 Site Rd'},date:finToday(),items:shippingAvailable(o).map(shippingItem),extras:[]}).value,refused=shippingScanSigned(d.number);
  return {rolled,one,delivery:{ok:refused.ok,error:refused.error,status:shippingFind(d.id).status}};
 }),{rolled:{ok:false,status:'planned',scans:0},one:{ok:true,status:'delivered',order:'done',by:'Front desk',scanned:true},delivery:{ok:false,error:'Mark this packing slip Loaded first.',status:'planned'}});
 eq('PS wording: one unit and one skid in singular; no skid line on a PS without skids',await t.p.evaluate(()=>{
  const text=s=>shippingPages(shippingDocument(s)).flatMap(p=>p.items.filter(i=>i.t==='text').map(i=>i.s)).join(' | ');
  let [id]=shSeed(),o=salesRecord(id);shippingAvailable(o)[0].pieces.forEach(p=>{stationScansFor(p).at(-1).on='SL-1';});const one=text(shCreate([id],1,'delivery').value);
  [id]=shSeed();const none=text(shCreate([id]).value);
  return {unit:one.includes('SL-1 · 1 unit ·'),skid:one.includes('1 skid left on site remains property'),noSkid:!/left on site|0 skid/.test(none)};
 }),{unit:true,skid:true,noSkid:true});
 eq('Shipping tabs show counts again: ready orders, open packing slips',await t.p.evaluate(()=>{
  const ids=shSeed(2),counts=()=>{render();return Object.fromEntries([...document.querySelectorAll('[data-shipping-tab]')].map(b=>[b.dataset.shippingTab,+b.querySelector('b').textContent]));};
  tab='shipping';shippingTab='ready';const before=counts();shCreate(ids);const after=counts();return {before:[before.ready,before.shipments],after:[after.ready,after.shipments]};
 }),{before:[2,0],after:[0,1]});
 eq('Ready screen builds piece and scan indices once, not per order or per glass',await t.p.evaluate(()=>{
  shSeed(3);tab='shipping';shippingTab='ready';const pi=stationPieceIndex,sf=stationScansFor;let nPi=0,nSf=0;
  stationPieceIndex=function(){nPi++;return pi.apply(this,arguments);};stationScansFor=function(){nSf++;return sf.apply(this,arguments);};
  try{render();}finally{stationPieceIndex=pi;stationScansFor=sf;}return {index:nPi,scans:nSf};
 }),{index:1,scans:0});
 // Real controls: create, dispatch, receipt scan, column filter, compact viewport.
 await t.p.evaluate(()=>{const [id]=shSeed();shippingTab='ready';tab='shipping';window.shCustomer=salesRecord(id).customerId;render();});
 /* Ready — плоский список: отметить все строки клиента. */
 for(let i=0,n=await t.p.locator('[data-ready-customer] td.sl-check input').count();i<n;i++)await t.p.locator('[data-ready-customer] td.sl-check input').nth(i).check();
 await t.p.locator('[data-create-ps]').click();await t.p.getByLabel('Method',{exact:true}).selectOption('pickup');await t.p.locator('[data-save-ps]').click();
 await t.p.getByRole('button',{name:'Ship',exact:true}).click();await t.p.getByRole('button',{name:'Ship all',exact:true}).click();await t.p.locator('[data-signed-ps]').fill('PS-0001');await t.p.locator('[data-signed-ps]').press('Enter');
 eq('Office controls create, ship and scan the signed PS; scan focus returns',await t.p.evaluate(()=>({status:DB.shipment[0].status,order:DB.salesOrder[0].status,focus:document.activeElement.id})),{status:'delivered',order:'done',focus:'shippingSigned'});
  await t.p.evaluate(()=>{shippingOpenId='';render();});
 await t.p.getByRole('button',{name:'Filter and sort Customer',exact:true}).click();ok('Shipment column filter opens',await t.p.locator('.sl-menu').count()>0);await t.p.evaluate(()=>{salesListMenu=null;render();});
 await t.p.setViewportSize({width:390,height:844});eq('Shipping fits the narrow viewport',await t.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 // Both order lists share the class of the small Queue input in Ready.
 // A width intended for that input must never collapse the whole list.
 await t.p.evaluate(()=>{const id=oqOrder(oqCustomer());salesDraftDrop();salesSetRecordStatus(id,'verified');tab='shipping';render();});
 const queueWidths=[];
 for(const width of [1440,768,390]){
  await t.p.setViewportSize({width,height:900});
  for(const key of ['awaiting','done']){
   await t.p.locator('[data-shipping-tab="'+key+'"]').click();
   queueWidths.push(await t.p.evaluate(()=>{
    const queue=document.querySelector('section.shipping-queue'),workspace=document.querySelector('.shipping-workspace');
    return !!queue&&Math.abs(queue.getBoundingClientRect().width-workspace.getBoundingClientRect().width)<2&&queue.querySelectorAll('[data-queue-order]').length>0&&document.documentElement.scrollWidth<=innerWidth+1;
   }));
  }
 }
 await t.p.evaluate(()=>{shSeed();tab='shipping';shippingTab='ready';render();});
 /* Телефон (views/mobile-list, 30.11.2026): Queue — в раскрытой строке; раскрыть тапом и мерить там. */
 await t.p.evaluate(()=>{const r=document.querySelector('tr.m-row:has(input.shipping-queue) td[data-m="title"]');if(r)r.click();});
 const compactQueue=await t.p.locator('input.shipping-queue').first().evaluate(e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().width<=80);
 eq('Awaiting readiness and Done fill the available width at desktop, tablet and phone sizes; Queue input stays compact',{queues:queueWidths,input:compactQueue},{queues:[true,true,true,true,true,true],input:true});
 eq('Shipping browser errors',t.errs,[]);await t.c.close();
};
