/* Заказ отменён кнопкой Cancel order, а его стекло уже в раскрое (аудит 22.12.2026, №14): батч красный, CUT предупреждён, Rebuild
   sheets снимает только непорезанные листы с ним; остальные листы — те же. И склад: лист не списывается за стекло из стока (№27),
   лопнувший кусок S- не возвращается (№28), скид с отменённым заказом грузится (№29), приёмка — целые листы (№41). */
module.exports=async function({page,eq,ok}){
 console.log('cancel order in batch');const t=await page(undefined,{width:1600,height:950});await require('./optimization-fixture')(t.p);
 await t.p.evaluate(()=>{
  window.confirm=()=>true;window.cbWho={id:'x',name:'Op'};
  window.cbOrder=(w,h,qty,n)=>{const id=oqOrder(oqCustomer({legalName:'CB '+n,code:'CB'+n}),{customerPo:'PO-CB'+n});salesOrderEdit(id);const m=soDraft.makeups[0];m.unitType='single';m.panes=[m.panes[0]];m.panes[0].heatTreatmentId='HT-AN';m.cavities=[];
   soDraft.lines=[soDraft.lines[0]];const l=soDraft.lines[0];l.width16=w*16;l.height16=h*16;l.qty=qty;l.shapeRef=null;salesEnsureLineShape(l);if(!salesOrderSave())throw Error('save');salesDraftDrop();return id;};
  window.cbSetup=()=>{oqReset();DB.glassSheet=[normalizeGlassSheet({productCode:'6CLEAR',supplier:'Vitro',sheetWIn:130,sheetHIn:96,availability:'stock'})];DB.cutting=cutSettingsDefault();DB.cutPlan=[];DB.stockOffcut=[];DB.sheetBreak=[];DB.stationScan=[];DB.stationScanSeq=0;
   const a=cbOrder(60,48,8,'A'),b=cbOrder(50,44,2,'B'),c=cbOrder(30,40,6,'C'),ids=[a,b,c];ids.forEach(id=>salesSetRecordStatus(id,'verified'));
   const n=glassBatchAssign(glassBatchRows(ids.map(salesRecord)),{}),no=(n&&n.number)||DB.glassBatch[DB.glassBatch.length-1].number;const r=cutPlanRun(no);if(r.error)throw Error(r.error);return {a,b,c,no};};
  window.cbPieces=id=>[...stationPieceIndex()].filter(([,h])=>h.orderId===id).map(([p])=>p).sort();
  window.cbOn=no=>cutPlanFor(no).groups.flatMap(g=>g.sheets.map(s=>s.pieces.map(p=>p.piece)));
 });
 const r=await t.p.evaluate(()=>{
  const {a,b,c,no}=cbSetup(),bat=()=>glassBatchFind(no),B=cbPieces(b),before=cutPlanFor(no).groups[0].sheets.map(s=>JSON.stringify([s.size,s.pieces.map(p=>[p.piece,p.x,p.y,p.w,p.h])])),hit=cbOn(no).filter(s=>s.some(p=>B.includes(p))).length;
  const out={sheets:before.length,hit,fresh:!glassBatchStale(bat())};
  salesSetRecordStatus(b,'cancelled');const st=glassBatchStale(bat());out.stale=st&&st.text;
  salesRestoreOrder(b);out.restore=[salesRecord(b).status,!!glassBatchStale(bat())];salesSetRecordStatus(b,'cancelled');
  tab='optimization';navGo('optimization');glassBatchOpen(no);glassBatchDetailTab='optimization';render();const btn=document.querySelector('[data-cut-rebuild]');out.button=btn&&btn.textContent.trim();
  const d=cutPlanDropGone(no);out.drop=[d.sheets===hit,d.left>0||hit===0];const rest=cutDrain(cutPlanRestSteps(no));out.rest=rest.error||'';
  const now=cutPlanFor(no).groups[0].sheets.map(s=>JSON.stringify([s.size,s.pieces.map(p=>[p.piece,p.x,p.y,p.w,p.h])])),on=cbOn(no).flat();
  out.kept=before.filter(x=>!B.some(p=>x.includes(p))).every(x=>now.includes(x));out.none=!on.some(p=>B.includes(p));out.all=cbPieces(a).concat(cbPieces(c)).every(p=>on.includes(p))&&new Set(on).size===on.length;
  out.done=!glassBatchStale(bat())&&!cutPlanStale(no);out.active=glassBatchActiveItems(bat()).length;out.no=cutPlanDropGone(no).error;
  salesRestoreOrder(b);out.back=[salesRecord(b).status];salesSetRecordStatus(b,'verified');out.back.push(glassBatchRows([salesRecord(b)]).filter(x=>!x.reason).length>0);return out;});
 ok('батч: несколько листов, отменённое — не на всех',r.sheets>=2&&r.hit>=1&&r.hit<r.sheets,r);
 eq('Cancel order: батч красный, Restore снимает подсветку, на экране — Rebuild sheets',[r.fresh,r.stale,r.restore,r.button],[true,'2 cancelled',['new',false],'Rebuild sheets']);
 eq('Rebuild sheets: сняты только листы с отменённым, остальные те же, стёкла других заказов на листах, отменённых нет',[r.drop,r.rest,r.kept,r.none,r.all,r.done,r.active,r.no],[[true,true],'',true,true,true,true,14,'Nothing to rebuild.']);
 eq('Restore после Rebuild: заказ снова ждёт батча',r.back,['new',true]);
 eq('Начатый лист не снимается: с него пропадает только отменённое',await t.p.evaluate(()=>{
  const {b,no}=cbSetup(),B=cbPieces(b),s=cbOn(no).find(s=>s.some(p=>B.includes(p))&&s.some(p=>!B.includes(p)));if(!s)return 'нет смешанного листа';const other=s.find(p=>!B.includes(p));stationMove('CUT',stationCheck('CUT',other),cbWho,{});
  salesSetRecordStatus(b,'cancelled');cutPlanDropGone(no);const left=cbOn(no).find(x=>x.includes(other));return [!!left,left.some(p=>B.includes(p)),s.filter(p=>!B.includes(p)).every(p=>left.includes(p)),!!glassBatchStale(glassBatchFind(no))];}),[true,false,true,false]);
 eq('Reset → Build тоже оставляет отменённое за бортом',await t.p.evaluate(()=>{const {b,no}=cbSetup(),B=cbPieces(b);salesSetRecordStatus(b,'cancelled');cutPlanReset(no);const r=cutPlanRun(no);return [r.error||'',cbOn(no).flat().some(p=>B.includes(p))];}),['',false]);
 eq('CUT не предлагает резать, пока не пересобрали',await t.p.evaluate(()=>{const {b,no}=cbSetup();salesSetRecordStatus(b,'cancelled');DB.user=DB.user.filter(u=>u.name!=='Op');DB.user.push({name:'Op',role:'Shop',station:'CUT',skills:[],pin:'0000'});normalizeUsers();stationCode='CUT';tab='station';stationLogin(DB.user[DB.user.length-1].viewProfileId);render();
  const x=document.body.innerText;tab='sales';return [/Don.t cut/i.test(x),/2 cancelled/.test(x)];}),[true,true]);
 eq('Склад: стекло сняли с батча и порезали из стока — лист не списан',await t.p.evaluate(()=>{const {a,no}=cbSetup(),cuts=()=>[...invCutSheets().values()].length,p=cbPieces(a)[0];
  glassBatchRelease(glassBatchEntries(a).filter(x=>!x.item.releasedAt),{confirmed:true});stationMove('CUT',stationCheck('CUT',p),cbWho,{});return [!!DB.stationScan.find(s=>s.piece===p&&s.station==='CUT'),cuts()];}),[true,0]);
 eq('Приёмка: 2.5 листа — отказ словами, 3 — да',await t.p.evaluate(()=>{const sup=purSupplierSave({name:'QA Glass Supply'}),sid=(sup.value&&sup.value.id)||(DB.supplier[DB.supplier.length-1]||{}).id,go=qty=>purFulfilSave('receipt',{supplierId:sid,supplierName:'QA Glass Supply',lines:[{id:'RL'+qty,kind:'glass',productCode:'6CLEAR',description:'6mm clear',qty,unit:'sheet',widthIn:130,heightIn:96}]}),a=go(2.5),b=go(3);return [a.error||'записано',!!b.ok];}),['Line 1: whole sheets only.',true]);
 eq('Лопнул кусок S-: после Reset раскроя он остаётся Broken',await t.p.evaluate(()=>{
  const {no}=cbSetup(),off=stockOffcutAdd({glass:'6CLEAR',mm:6,w:80,h:75,at:new Date().toISOString()}),id=off&&off.id||DB.stockOffcut[DB.stockOffcut.length-1].id,plan=cutPlanFor(no),s=plan.groups[0].sheets[0];
  s.size=Object.assign({},s.size,{key:id,w:80,h:75});const r=stationSheetBreak(no,'6CLEAR',s.no,cbWho,{});const at=()=>{storageInvalidate();return invBreaks(true).filter(b=>b.stock===id).length;},a=at();cutPlanReset(no);normalizeSheetBreaks();return [r.error||'',a,at()];}),['',1,1]);
 eq('Скид с отменённым заказом: скан его стикера на SHIP снимает стекло, скид грузится',await t.p.evaluate(()=>{
  oqReset();DB.cutPlan=[];DB.carrier=[];DB.carrierSeq={};carrierAdd('SL',2);const mk=n=>{const id=cbOrder(30,40,1,n);oqThrough(id,'batched');for(let k=0;k<12;k++)cbPieces(id).forEach(p=>{const pl=stationPlace(stationGlass(p));if(pl.waiting&&pl.waiting!==shippingStations().ship){const c=stationCheck(pl.waiting,p);if(c.kind==='ok')stationMove(pl.waiting,c,cbWho,{});}});return id;};
  const a=mk('S1'),b=mk('S2'),pa=cbPieces(a)[0],pb=cbPieces(b)[0];carrierMove([pa,pb],'SL-1',cbWho);shippingCreate({customerId:salesRecord(a).customerId,method:'pickup',date:finToday(),shipTo:{},items:shippingAvailable(salesRecord(a)).map(shippingItem)});salesSetRecordStatus(b,'cancelled');
  DB.user=DB.user.filter(u=>u.name!=='Op');DB.user.push({name:'Op',role:'Shop',station:'SHIP',skills:[],pin:'0000'});normalizeUsers();stationCode='SHIP';tab='station';stationLogin(DB.user[DB.user.length-1].viewProfileId);render();
  const one=stationSubmit('SL-1'),off=stationSubmit(pb),two=stationSubmit('SL-1');tab='sales';return [one,off,two];}),['shipNotReady','cancelled','shipLoaded']);
 eq('Собранный пакет: Unbatch и Delete не возвращают рамку и герметик на склад — расход навсегда, в журнале строка Used',await t.p.evaluate(()=>{
  const mk=n=>{oqReset();DB.stationScan=[];DB.stationScanSeq=0;DB.consumableEvent=[];const id=oqOrder(oqCustomer({legalName:'CU'+n,code:'CU'+n}),{customerPo:'PO-CU'+n});salesOrderEdit(id);soDraft.lines=soDraft.lines.slice(0,1);soDraft.lines[0].qty=2;salesOrderSave();salesDraftDrop();oqThrough(id,'batched');
   for(let k=0;k<14;k++)cbPieces(id).forEach(p=>{const pl=stationPlace(stationGlass(p));if(!pl||!pl.waiting||pl.waiting===shippingStations().ship)return;const c=stationCheck(pl.waiting,p);if(c&&c.kind==='ok')stationMove(pl.waiting,c,cbWho,{});});return id;};
  const used=()=>{storageInvalidate();return consRows().filter(r=>r.used).map(r=>[r.key,Math.round(r.used*100)/100]).sort();},out={};
  let id=mk(1);const a=used();const d=productionUnbatchDeleteDraft(salesRecord(id));const u=storageCommand(()=>productionUnbatchCommand(d,true));out.unbatch=[a.length>0,u.ok,JSON.stringify(used())===JSON.stringify(a)];
  id=mk(2);const b=used();salesOrderDelete(id);out.del=[!salesRecord(id),JSON.stringify(used())===JSON.stringify(b)];out.log=[...new Set(consCountMoves().map(m=>m.kind))];const ev=JSON.stringify(DB.consumableEvent);normalizeConsumables();out.keep=JSON.stringify(used())===JSON.stringify(b)&&JSON.stringify(DB.consumableEvent)===ev;out.rep=repCountFacts().length;return out;
 }),{unbatch:[true,true,true],del:[true,true],log:['Used'],keep:true,rep:0});
 eq('Cancel order in batch: ошибок страницы нет',t.errs,[]);await t.c.close();
};
