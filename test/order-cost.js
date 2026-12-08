/* Себестоимость товара заказа и маржа (erp/sales/order-cost; владелец
   07.12.2026 по каталогу Optima): стекло — по листам раскроя (кусок в сток
   не оплачивает заказ), цена — на день резки по журналу Master Data, Recut —
   потеря производства в своей строке, до резки — прикидка est.; видят только
   с галочкой Cost & margin, в печать не идёт; в строку архива — вместе с
   колонками Sales; в шапке заказа нет служебного SO-…uuid. 08.12.2026 —
   плёнка ламината (цена ft² слоя × площадь × слои), архив с сервером — только
   ПК с Cost & margin (сервер прячет цены, erp_redact). */
module.exports=async function({page,eq}){
 console.log('order cost & margin');const t=await page(undefined,{width:1440,height:1000});
 await require('./optimization-fixture')(t.p);
 await t.p.evaluate(()=>{
  window.ocDeny=fn=>{const keep=window.accessCan;window.accessCan=k=>!['cost',ACCESS_ADMIN].includes(k);try{return fn();}finally{window.accessCan=keep;}};
  window.ocPrice=v=>{if(!(DB.glassSheet||[]).some(s=>s.productCode==='6CLEAR'))DB.glassSheet.push(normalizeGlassSheet({productCode:'6CLEAR',supplier:'QA Glass',sheetWIn:130,sheetHIn:96}));
   DB.glassSheet.filter(s=>s.productCode==='6CLEAR').forEach(s=>Object.assign(s,{purchasePrice:v,purchaseUnit:'sqft',freightPct:0,currency:'CAD'}));};
  window.ocCut=()=>{oqReset();ocPrice(2);DB.masterDataEvent=[];const id=oqOrder(oqCustomer({}));oqThrough(id,'verified');
   const b=glassBatchAssign(glassBatchRows([salesRecord(id)]),{}),plan=cutPlanRun(b.number);if(plan&&plan.error)throw new Error(plan.error);return {id,b:b.number};};
  /* Ожидание без модуля: каждый лист — 2 $/ft² × (площадь листа − кусок в сток). */
  window.ocSheets=n=>cutPlanFor(n).groups.flatMap(g=>g.sheets.map(s=>{const z=s.size||g.sheet,m=String(z.key).match(/^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/),w=m?+m[1]:z.w,h=m?+m[2]:z.h;return w*h/144-(+s.keep||0);})).reduce((a,b)=>a+b,0);
 });

 eq('стекло — по листам своего батча за вычетом куска в сток; выручка — до HST; маржа = выручка − себестоимость',await t.p.evaluate(()=>{
  const {id,b}=ocCut(),o=salesRecord(id),r=orderCost(o),tt=finOrderTotals(o),want=2*ocSheets(b);
  return {glass:Math.abs(r.glass-want)<0.01,est:r.est,revenue:r.revenue===salesMoney(tt.grand-tt.hst-(tt.skidDeposit||0)),margin:Math.abs(r.margin-(r.revenue-r.cost))<1e-9,lines:[...r.lines.values()].every(l=>l.revenue!=null&&l.cost>0)};
 }),{glass:true,est:0,revenue:true,margin:true,lines:true});

 eq('цена — на день резки: правка цены после резки (журнал Master Data) старый заказ не двигает',await t.p.evaluate(()=>{
  const {id,b}=ocCut(),s=DB.glassSheet.find(x=>x.productCode==='6CLEAR'&&x.purchasePrice===2),before=orderCost(salesRecord(id)).glass;
  const later=new Date(Date.now()+864e5).toISOString();s.purchasePrice=5;DB.masterDataEvent.push({id:'MDE-oc',at:later,tbl:'glassSheet',rowId:s.id,row:'',what:'Edited',field:'purchasePrice',was:'2',now:'5'});
  const kept=orderCost(salesRecord(id)).glass;DB.masterDataEvent=[];const now=orderCost(salesRecord(id)).glass;
  return {kept:Math.abs(kept-before)<1e-9,now:now>before};
 }),{kept:true,now:true});

 eq('Recut — потеря производства: его стекло уходит в recut своей строки, себестоимость строки без прикидки та же, выручки за него нет',await t.p.evaluate(()=>{
  const {id,b}=ocCut(),o=salesRecord(id),r0=orderCost(o),bt=glassBatchFind(b),it=glassBatchActiveItems(bt)[0],line=bt.parts[it.part].lineId;
  it.unit='R1.1';const r1=orderCost(salesRecord(id)),l0=r0.lines.get(line),l1=r1.lines.get(line);
  /* Изделие стало местом Recut — его юнит снова ждёт резки (прикидка est.). */
  return {recut:r1.recutN===1&&r1.recut>0,same:Math.abs(l1.cost-l1.est-l0.cost)<0.01,glass:Math.abs(r1.glass+r1.recut-r0.glass)<0.01,revenue:r1.revenue===r0.revenue};
 }),{recut:true,same:true,glass:true,revenue:true});

 eq('квота до резки — прикидка est. по ft² и Used %; пилюля «Margin ≈…»',await t.p.evaluate(()=>{
  oqReset();ocPrice(2);const q=salesRecord(oqOrder(oqCustomer({}),{kind:'quote'})),r=orderCost(q);
  return {est:r.est>0&&r.glass===0,pill:/^Margin ≈-?\d+%/.test((new DOMParser().parseFromString(salesCostPill(q),'text/html').querySelector('[data-cost-pill]')||{}).textContent||'')};
 }),{est:true,pill:true});

 eq('без галочки Cost & margin: нет пилюли, колонок Sales и строк заказа; в печать Cost / Margin не идут никогда',await t.p.evaluate(()=>{
  const {id}=ocCut(),o=salesRecord(id);salesSetMetricColumn('screen','cost',true);salesSetMetricColumn('screen','margin',true);
  const p=salesLoadViewPrefs();if(!p.profiles[p.active])p.profiles[p.active]={};p.profiles[p.active].print=['lineTotal','cost','margin'];
  const shown={pill:!!salesCostPill(o),list:salesListCatalog().filter(c=>c.cost).length,line:salesMetricColumnsFor('screen').filter(c=>c.cost).length};
  const hidden=ocDeny(()=>({pill:!!salesCostPill(o),list:salesListCatalog().filter(c=>c.cost).length,line:salesMetricColumnsFor('screen').filter(c=>c.cost).length,panel:salesOrderColumnOrder().filter(salesMetricAllowed).filter(k=>['cost','margin'].includes(k)).length}));
  const print=salesMetricColumnsFor('print').map(c=>c.key);
  return {shown,hidden,print};
 }),{shown:{pill:true,list:3,line:2},hidden:{pill:false,list:0,line:0,panel:0},print:['lineTotal']});

 eq('строка архива хранит Cost, Margin $ и Margin %; итог Margin % в Sales — маржа всех строк, а не среднее процентов',await t.p.evaluate(()=>{
  const {id}=ocCut(),o=salesRecord(id),r=orderCost(o),row=readScope(()=>archiveRowOf(o,'2026-12-01',new Date().toISOString()).row);
  const rows=[{n:null,a:{row:{cost:100,profit:100,margin:50}},memo:{}},{n:null,a:{row:{cost:300,profit:-100,margin:-50}},memo:{}}];
  const cell=document.createElement('table');cell.innerHTML='<tr>'+salesListCalcCell(salesListColumn('margin'),rows)+'</tr>';
  return {row:row.cost===finMoney(r.cost)&&row.profit===finMoney(r.margin)&&row.margin===Math.round(r.pct*10)/10,total:cell.querySelector('[data-sum="margin"]').textContent};
 }),{row:true,total:'0.0%'});

 eq('шапка заказа: пилюля Margin у статуса, окошко по клику; служебного SO-…uuid нет',await t.p.evaluate(()=>{
  const {id}=ocCut();tab='sales';salesOrderEdit(id);render();
  const pill=document.querySelector('.sales-order-title [data-cost-pill]');pill.click();
  const pop=document.querySelector('[data-cost-pop]'),text=pop?pop.textContent:'';salesCostToggle(String(id));const closed=!document.querySelector('[data-cost-pop]');salesDraftDrop();
  return {pill:/^Margin \d+%/.test(pill.textContent),pop:/Cost & margin.*Glass.*Cost.*Sales.*Margin/.test(text),closed,uuid:!document.querySelector('[data-record-id]')&&!text.includes(id)};
 }),{pill:true,pop:true,closed:true,uuid:true});

 eq('плёнка ламината: закупочная цена ft² слоя × площадь юнита × слои × юниты; рулон — через «в упаковке»; другая единица — Price unit',await t.p.evaluate(()=>{
  oqReset();const c=oqCustomer();tab='sales';salesOrderNew('order');salesSetUnitType('single');const m=soDraft.makeups[0];
  m.panes=[normalizeSalesPane({category:'laminated',laminated:{outerGlassProductId:'GL-6CLEAR',innerGlassProductId:'GL-6CLEAR',interlayerProductId:'INT-PVB030'}},0)];m.cavities=[];m.panes[0].priceOverride=9;
  soDraft.lines=[];const l=normalizeSalesOrderLine({makeupId:m.id,width16:640,height16:480,qty:3,mark:'Lami'});soDraft.lines.push(l);salesEnsureLineShape(l);
  salesApplyCustomerDefaults(c.id);soDraft.customerPo='PO-QA';salesOrderSave();const id=soDraft.id;soDraft=null;soEdit=null;
  const film=mdById('interlayerProduct','INT-EVA-CL'),keep=JSON.stringify(film),o=salesRecord(id),ft2=salesLineAreas(o.lines[0],o).actual;
  Object.assign(film,{purchasePrice:0.8,purchaseUnit:'sqft',currency:'CAD'});const a=orderCost(o);
  Object.assign(film,{purchasePrice:160,purchaseUnit:'roll',packs:[{unit:'roll',qty:200}]});const b=orderCost(o);
  Object.assign(film,{purchaseUnit:'each',packs:[]});const x=orderCost(o);
  Object.assign(film,{purchasePrice:0.8,purchaseUnit:'sqft'});tab='sales';salesOrderEdit(id);salesCostToggle(String(id));render();const pop=(document.querySelector('[data-cost-pop]')||{}).textContent||'';salesCostToggle(String(id));salesDraftDrop();
  Object.keys(film).forEach(k=>delete film[k]);Object.assign(film,JSON.parse(keep));
  return {sqft:Math.abs(a.film-0.8*ft2*2*3)<1e-6,ft2:Math.abs(a.filmFt2-ft2*6)<1e-9,inCost:Math.abs(a.cost-(a.glass+a.bought+a.est+a.recut+a.film+a.materials))<1e-9,roll:Math.abs(b.film-a.film)<1e-6,unit:x.film===0&&x.miss.includes('Price unit · EVA Clear'),pop:/Laminate film/.test(pop)};
 }),{sqft:true,ft2:true,inCost:true,roll:true,unit:true,pop:true});

 eq('накладные (вариант A): ставка = накладные в месяц / ft² в месяц (вводит владелец, постоянная); заказ — свои ft² × ставка; цель — к марже после накладных',await t.p.evaluate(()=>{
  const {id}=ocCut(),o=salesRecord(id),dec=costRateMonths('2026-12-08T12:00:00');
  DB.costSetup=[{id:'main',lines:[{id:'a',name:'Rent',amount:3000},{id:'b',name:'Salaries',amount:9000}],monthFt2:400000,targetPct:99}];
  const r=orderCost(o),rate=12000/400000;
  tab='sales';salesOrderEdit(id);salesCostToggle(String(id));render();const pop=(document.querySelector('[data-cost-pop]')||{}).textContent||'',tone=document.querySelector('[data-cost-pill]').className;
  salesCostToggle(String(id));salesDraftDrop();
  DB.costSetup[0].targetPct=1;const low=costTone(orderCost(o));DB.costSetup[0].monthFt2=null;const none=orderCost(o);DB.costSetup=[];
  return {months:[dec.from,dec.to,dec.label],rate:Math.abs(r.rate-rate)<1e-12,over:Math.abs(r.over-r.unitFt2*rate)<1e-9,cost:Math.abs(r.cost-r.goods-r.over)<1e-9,net:Math.abs(r.margin-(r.revenue-r.cost))<1e-9,gross:Math.abs(r.grossMargin-(r.revenue-r.goods))<1e-9,
   pop:/Cost of goods.*Gross margin.*Overheads.*Net margin.*Target 99%/.test(pop),warn:/\bwarn\b/.test(tone),low,none:none.rate===null&&none.over===0&&Math.abs(none.cost-none.goods)<1e-9};
 }),{months:['2026-09-01','2026-11-30','Sep – Nov 2026'],rate:true,over:true,cost:true,net:true,gross:true,pop:true,warn:true,low:'ok',none:true});

 eq('Data → Setup: карточка накладных только с Cost & margin; + Line, сумма в месяц, ft² в месяц, цель; дат нет, подсказка — 3 полных месяца',await t.p.evaluate(()=>{
  DB.costSetup=[];tab='masterdata';mdSetTab('setup');render();const shown=!!document.querySelector('[data-cost-setup]');
  costSetupLineAdd();const lid=DB.costSetup[0].lines[0].id;costSetupLineSet(lid,'amount','3000');costSetupLineSet(lid,'name','Rent');costSetupSet('targetPct','40');costSetupSet('monthFt2','20000');
  const rate=(document.querySelector('[data-cost-rate]')||{}).textContent,dates=document.querySelectorAll('[data-cost-setup] input[type=date]').length,hint=!!document.querySelector('[data-cost-hint]');
  const row=JSON.stringify(DB.costSetup[0]).replace(lid,'L');const hidden=ocDeny(()=>{render();return !document.querySelector('[data-cost-setup]');});
  costSetupLineRemove(lid);const left=DB.costSetup[0].lines.length;DB.costSetup=[];tab='dashboard';render();
  return {shown,row,rate,dates,hint,hidden,left};
 }),{shown:true,row:'{"id":"main","lines":[{"id":"L","name":"Rent","amount":3000}],"targetPct":40,"monthFt2":20000}',rate:'$0.15',dates:0,hint:true,hidden:true,left:0});

 eq('архив с сервером: ПК без Cost & margin день не берёт (маржу он посчитал бы без цен); без сервера — берёт',await t.p.evaluate(()=>{
  const on=cloudSync.on;cloudSync.on=true;const cloudDeny=ocDeny(()=>archiveCostOk()),cloudAllow=archiveCostOk();
  cloudSync.on=false;const local=ocDeny(()=>archiveCostOk());cloudSync.on=on;
  return {cloudDeny,cloudAllow,local};
 }),{cloudDeny:false,cloudAllow:true,local:true});
};
