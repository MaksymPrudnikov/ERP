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
  /* Материалы обвязки с ценой: без неё себестоимость заказа неизвестна (Partial) и в деньги не идёт. */
  window.ocMats=()=>CONS_TABLES.forEach(([t])=>(DB[t]||[]).forEach(x=>{if(x&&x.purchasePrice==null)Object.assign(x,{purchasePrice:1,currency:'CAD'});}));
  window.ocCut=()=>{oqReset();ocPrice(2);ocMats();DB.masterDataEvent=[];const id=oqOrder(oqCustomer({}));oqThrough(id,'verified');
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

 eq('накладные на заказ не делятся: маржа заказа — покупка → продажа, цель — к ней; Sales: подсказка на итогах Margin $ и Margin % — после накладных за дни Created',await t.p.evaluate(()=>{
  const {id}=ocCut(),o=salesRecord(id),r0=orderCost(o);
  DB.costSetup=[{id:'main',lines:[{id:'a',name:'Rent',amount:1043.75},{id:'b',name:'Salaries',amount:2000}],targetPct:99}];
  const r1=orderCost(o);tab='sales';salesOrderEdit(id);salesCostToggle(String(id));render();
  const pop=(document.querySelector('[data-cost-pop]')||{}).textContent||'',tone=document.querySelector('[data-cost-pill]').className;salesCostToggle(String(id));salesDraftDrop();
  const nov=costPeriodOverheads('2026-11-01','2026-11-30'),today=salesListDay(new Date()),capped=costPeriodOverheads(today,'2999-01-01');
  const rows=[{n:null,a:{row:{cost:4000,profit:4000,margin:50,created:'2026-11-05'}},memo:{}},{n:null,a:{row:{cost:2000,profit:1000,margin:33.3,created:'2026-11-20'}},memo:{}}];
  const keep=window.salesListDateParts;window.salesListDateParts=()=>({simple:true,from:'2026-11-01',to:'2026-11-30'});
  const t=document.createElement('table');t.innerHTML='<tr>'+salesListCalcCell(salesListColumn('profit'),rows)+salesListCalcCell(salesListColumn('margin'),rows)+'</tr>';
  window.salesListDateParts=keep;DB.costSetup=[];const none=costListNet(rows);
  const txt=k=>{const td=t.querySelector('td[data-sum-net="'+k+'"]');return td?td.getAttribute('title').split(' · ')[0]+(td.querySelector('.sl-net')?' under':''):null;};
  return {same:r1.cost===r0.cost&&r1.margin===r0.margin,warn:/\bwarn\b/.test(tone),pop:/Margin.*Target 99%/.test(pop)&&!/Overheads/.test(pop),nov:Math.abs(nov.over-3000)<1e-9&&nov.days===30,capped:capped.days,
   gross:t.querySelector('[data-sum="margin"]').textContent,profit:txt('profit'),margin:txt('margin'),none};
 }),{same:true,warn:true,pop:true,nov:true,capped:1,gross:'45.5%',profit:'After overheads: $2,000.00',margin:'After overheads: 18.2%',none:null});

 eq('Data → Setup: карточка накладных только с Cost & margin; + Line, сумма в месяц — SUM под Amount, цель; ни дат, ни ft²',await t.p.evaluate(()=>{
  DB.costSetup=[];tab='masterdata';mdSetTab('setup');render();const shown=!!document.querySelector('[data-cost-setup]');
  costSetupLineAdd();const lid=DB.costSetup[0].lines[0].id;costSetupLineSet(lid,'amount','3000');costSetupLineSet(lid,'name','Rent');costSetupSet('targetPct','40');
  const total=(document.querySelector('[data-cost-setup] [data-sum="amount"]')||{}).textContent,inputs=document.querySelectorAll('[data-cost-setup] input[type=date],[data-cost-month-ft2]').length;
  const row=JSON.stringify(DB.costSetup[0]).replace(lid,'L');const hidden=ocDeny(()=>{render();return !document.querySelector('[data-cost-setup]');});
  costSetupLineRemove(lid);const left=DB.costSetup[0].lines.length;DB.costSetup=[];tab='dashboard';render();
  return {shown,row,total,inputs,hidden,left};
 }),{shown:true,row:'{"id":"main","lines":[{"id":"L","name":"Rent","amount":3000}],"targetPct":40}',total:'$3,000.00',inputs:0,hidden:true,left:0});

 eq('архив с сервером: ПК без Cost & margin день не берёт (маржу он посчитал бы без цен); без сервера — берёт',await t.p.evaluate(()=>{
  const on=cloudSync.on;cloudSync.on=true;const cloudDeny=ocDeny(()=>archiveCostOk()),cloudAllow=archiveCostOk();
  cloudSync.on=false;const local=ocDeny(()=>archiveCostOk());cloudSync.on=on;
  return {cloudDeny,cloudAllow,local};
 }),{cloudDeny:false,cloudAllow:true,local:true});
 /* ---------------- Аудиты Codex и Qwen 08.12.2026 (PR «деньги и доступ») ---------------- */
 eq('C1: себестоимость с «чего нет» неизвестна — колонки Sales, итог и архив null; ячейка Cost — известная часть с Partial, маржа — «—» с Partial',await t.p.evaluate(()=>{
  const {id}=ocCut(),o=salesRecord(id),gas=DB.gasProduct.find(x=>/argon/i.test(x.name||'')),keep=gas.purchasePrice;gas.purchasePrice=null;
  try{
   const r=orderCost(o),info=readScope(()=>salesListInfo(o)),vals=readScope(()=>['cost','profit','margin'].map(k=>salesListValue(info,k)));
   const tr=document.createElement('tr');tr.innerHTML=readScope(()=>salesListCell(info,salesListColumn('cost'))+salesListCell(info,salesListColumn('margin')));
   const row=readScope(()=>archiveRowOf(o,'2026-12-01',new Date().toISOString()).row),foot=document.createElement('tr');foot.innerHTML=readScope(()=>salesListCalcCell(salesListColumn('cost'),[info]));
   return {miss:r.miss.some(m=>/Argon/.test(m)),vals,cost:tr.cells[0].textContent.startsWith(finFmt(finMoney(r.cost))),partial:tr.querySelectorAll('.sl-partial').length,pct:tr.cells[1].textContent.startsWith('—'),
    row:[row.cost,row.profit,row.margin],foot:foot.querySelector('[data-sum="cost"]').textContent};
  }finally{gas.purchasePrice=keep;}
 }),{miss:true,vals:[null,null,null],cost:true,partial:2,pct:true,row:[null,null,null],foot:'$0.00'});

 eq('C2: заказ не в CAD — без маржи (выручки нет), пилюля «Cost …», в деньги Sales не входит',await t.p.evaluate(()=>{
  const {id}=ocCut(),o=salesRecord(id);o.currency='USD';
  const r=orderCost(o),info=readScope(()=>salesListInfo(o)),pill=(new DOMParser().parseFromString(salesCostPill(o),'text/html').querySelector('[data-cost-pill]')||{}).textContent||'';
  const v=readScope(()=>salesListValue(info,'profit'));o.currency='CAD';
  return {revenue:r.revenue,margin:r.margin,miss:r.miss.includes('USD order · no margin'),cost:r.cost>0,pill:/^Cost /.test(pill),v};
 }),{revenue:null,margin:null,miss:true,cost:true,pill:true,v:null});

 eq('C3: цена — точка поставщика листа (тот же размер, иначе любой); чужой поставщик — No price; план без поставщика — est.; удалённая точка — по журналу Data',await t.p.evaluate(()=>{
  ocPrice(2);const all=DB.glassSheet,keep=all.slice(),day='2026-12-01T10:00:00.000Z',sz={key:'130x96',w:130,h:96,supplier:'QA Glass'};
  const pt=o=>normalizeGlassSheet(Object.assign({productCode:'6CLEAR',purchaseUnit:'sqft',freightPct:0,currency:'CAD'},o));
  try{
   DB.glassSheet=all.filter(s=>s.productCode!=='6CLEAR').concat([pt({supplier:'Other',sheetWIn:130,sheetHIn:96,purchasePrice:9})]);
   const other=costGlassPrice('6CLEAR',sz,day);
   DB.glassSheet.push(pt({supplier:'QA Glass',sheetWIn:144,sheetHIn:96,purchasePrice:3}));
   const anySize=costGlassPrice('6CLEAR',sz,day),old=costGlassPrice('6CLEAR',{key:'130x96',w:130,h:96},day),oldAny=costGlassPrice('6CLEAR',{key:'120x80',w:120,h:80},day);
   /* Точку QA Glass 130×96 удалили 05.12 — заказ, порезанный 01.12, считается по ней. */
   DB.masterDataEvent=[{id:'MDE-gone',at:'2026-12-05T09:00:00.000Z',tbl:'glassSheet',rowId:'GS-gone',row:'6CLEAR',what:'Deleted',field:'',was:'',now:'',data:{productCode:'6CLEAR',supplier:'QA Glass',sheetWIn:130,sheetHIn:96,purchasePrice:2.5,purchaseUnit:'sqft',freightPct:0,currency:'CAD'}}];
   const gone=costGlassPrice('6CLEAR',sz,day),after=costGlassPrice('6CLEAR',sz,'2026-12-06T10:00:00.000Z');
   return {other:[other.ft2,other.miss],anySize:anySize.ft2,old:[old.ft2,!!old.guess],oldAny:[oldAny.ft2,!!oldAny.guess],gone:gone.ft2,after:after.ft2};
  }finally{DB.glassSheet=keep;DB.masterDataEvent=[];}
 }),{other:[null,'No price · 6CLEAR · QA Glass · 130×96'],anySize:3,old:[9,false],oldAny:[9,true],gone:2.5,after:3});

 eq('C3: удаление точки поставки пишет её строку в журнал Data (data), нормализация её хранит',await t.p.evaluate(()=>{
  const r={id:'GS-x',productCode:'6CLEAR',supplier:'QA Glass',sheetWIn:130,sheetHIn:96,purchasePrice:2,purchaseUnit:'sqft',freightPct:5,currency:'CAD',name:'x'};
  const keep=DB.masterDataEvent;DB.masterDataEvent=[];const had=storageBase.has('glassSheet');if(!had)storageBase.set('glassSheet',new Map());
  const base=storageBase.get('glassSheet'),was=base.get('GS-x');base.set('GS-x',{t:JSON.stringify(r)});
  try{mdLogCapture([{tbl:'glassSheet',id:'GS-x',del:true}]);const e=DB.masterDataEvent[0];normalizeMdLog();return {what:e.what,data:DB.masterDataEvent[0].data};}
  finally{if(was)base.set('GS-x',was);else base.delete('GS-x');if(!had)storageBase.delete('glassSheet');DB.masterDataEvent=keep;}
 }),{what:'Deleted',data:{productCode:'6CLEAR',supplier:'QA Glass',sheetWIn:130,sheetHIn:96,purchasePrice:2,purchaseUnit:'sqft',freightPct:5,currency:'CAD'}});

 eq('п. 21 «процент батча»: листы стекла батча складываются, делят все стёкла по площади (A 78 ft² $300.44, B 12 ft² $46.22); два заказа на листе 80 ft² с 10 ft² в сток — по $70; нет цены у листа — Partial у всех',await t.p.evaluate(()=>{
  ocPrice(2);const sz={key:'130x96',w:130,h:96,supplier:'QA Glass'},r2=v=>Math.round(v*100)/100;
  const plan={batch:'QA-none',at:'2026-12-01T10:00:00.000Z',groups:[{glass:'6CLEAR',sheet:sz,sheets:[{pieces:[{piece:'A',w:117,h:96}]},{pieces:[{piece:'B',w:48,h:36}]}]}]};
  const a=costPlanPieces(plan);
  /* Лист 80 ft² (120×96), 10 ft² в сток, два заказа поровну. */
  DB.glassSheet.push(normalizeGlassSheet({productCode:'6CLEAR',supplier:'QA Glass',sheetWIn:120,sheetHIn:96,purchasePrice:2,purchaseUnit:'sqft',freightPct:0,currency:'CAD'}));
  const one=costPlanPieces({batch:'QA-none',at:'2026-12-01T10:00:00.000Z',groups:[{glass:'6CLEAR',sheet:{key:'120x96',w:120,h:96,supplier:'QA Glass'},sheets:[{keep:10,pieces:[{piece:'C',w:60,h:60},{piece:'D',w:60,h:60}]}]}]});
  DB.glassSheet=DB.glassSheet.filter(s=>!(s.productCode==='6CLEAR'&&+s.sheetWIn===120));
  const bad=costPlanPieces({batch:'QA-none',at:'2026-12-01T10:00:00.000Z',groups:[{glass:'6CLEAR',sheet:sz,sheets:[{pieces:[{piece:'E',w:117,h:96}]},{size:{key:'100x80',w:100,h:80,supplier:'Nobody'},pieces:[{piece:'F',w:48,h:36}]}]}]});
  return {A:r2(a.get('A').cost),B:r2(a.get('B').cost),sheet:r2(a.get('A').sheet+a.get('B').sheet),C:r2(one.get('C').cost),D:r2(one.get('D').cost),bad:[bad.get('E').cost,bad.get('F').cost,!!bad.get('E').miss]};
 }),{A:300.44,B:46.22,sheet:173.33,C:70,D:70,bad:[null,null,true]});

 eq('C5: Used % прикидки — марка за 30 дней (от 10 листов), иначе цех за 30 дней, иначе марка за всё время',await t.p.evaluate(()=>{
  const keep=DB.cutPlan,now=new Date().toISOString(),old='2020-01-01T00:00:00.000Z',sh=(n,used)=>Array.from({length:n},()=>({size:{key:'100x72',w:100,h:72},used,pieces:[]}));
  /* 100×72 = 50 ft²: XQA свежий — 3 листа по 10 ft² (20 %), цех свежий — ещё 10 листов YQA по 40 ft² (80 %); XQA старый — 12 листов по 15 ft² (30 %). */
  DB.cutPlan=[{batch:'a',at:now,groups:[{glass:'XQA',sheets:sh(3,10)},{glass:'YQA',sheets:sh(10,40)}]},{batch:'b',at:old,groups:[{glass:'XQA',sheets:sh(12,15)}]}];
  try{const shop=(3*10+10*40)/(13*50);return {x:Math.abs(costUsed('XQA')-shop)<1e-9,y:costUsed('YQA')};}finally{DB.cutPlan=keep;}
 }),{x:true,y:.8});

 eq('C6: пустую норму обвязки заполнили в Data — себестоимость материалов меняется сразу, без правки заказа',await t.p.evaluate(()=>{
  const keep=JSON.stringify(DB.surroundRecipe),rec=DB.surroundRecipe.find(r=>r.id==='REC-BWE-1732'),row=rec&&rec.rows.find(x=>x.part==='secondary'&&x.amount!=null),norm=row&&row.amount;
  if(!row)return 'no secondary norm';
  try{
   row.amount=null;const {id}=ocCut(),o=salesRecord(id),a=orderCost(o);
   row.amount=norm;const b=orderCost(o);
   return {empty:a.miss.length>0||a.materials<b.materials,filled:b.materials>a.materials};
  }finally{DB.surroundRecipe=JSON.parse(keep);consPerFresh();}
 }),{empty:true,filled:true});

 eq('C7 и Qwen В1: After overheads — From без To до сегодня, To без From — от первого заказа; список сужен клиентом или быстрым видом — подсказки нет',await t.p.evaluate(()=>{
  DB.costSetup=[{id:'main',lines:[{id:'a',name:'Rent',amount:3043.75}],targetPct:null}];
  const rows=[{n:null,a:{row:{cost:4000,profit:4000,margin:50,created:'2026-11-05'}},memo:{}},{n:null,a:{row:{cost:2000,profit:1000,margin:33.3,created:'2026-11-20'}},memo:{}}];
  const keep=window.salesListDateParts,today=salesListDay(new Date()),p=salesListLoadPrefs(),fk=JSON.stringify(p.filters),qk=p.quick;
  const at=parts=>{window.salesListDateParts=()=>parts;const n=costListNet(rows);return n&&[n.from,n.to];};
  try{
   const from=at({simple:true,from:'2026-11-10',to:''}),to=at({simple:true,from:'',to:'2026-11-25'}),none=at({simple:true,from:'',to:''});
   window.salesListDateParts=()=>({simple:true,from:'2026-11-01',to:'2026-11-30'});
   p.filters.customer={mode:'include',values:['QA']};const cust=costListNet(rows);delete p.filters.customer;
   p.quick='attention';const quick=costListNet(rows);p.quick=qk;const plain=!!costListNet(rows);
   return {from:from[0]==='2026-11-10'&&from[1]===today,to,none,cust,quick,plain};
  }finally{window.salesListDateParts=keep;p.filters=JSON.parse(fk);p.quick=qk;DB.costSetup=[];}
 }),{from:true,to:['2026-11-05','2026-11-25'],none:['2026-11-05','2026-11-20'],cust:null,quick:null,plain:true});

 eq('C8: день архивной строки — из createdAt тем же salesListIsoDay, что у живого, а не снятый на ПК архивации',await t.p.evaluate(()=>{
  const at='2026-03-04T23:30:00.000Z',info={a:{row:{created:'1999-01-01'},createdAt:at},memo:{}};
  return salesListValue(info,'created')===salesListIsoDay(at);
 }),true);

 eq('C9: архивный заказ на просмотре — пилюля по строке архива на день ухода, не по сегодняшним ценам',await t.p.evaluate(()=>{
  const {id}=ocCut(),o=salesRecord(id),keepI=archiveIndex,keepV=archiveVisit,live=orderCost(o);
  archiveIndex=new Map([[id,{kind:'order',status:'closed',customerId:o.customerId,number:'SO-A',createdAt:o.createdAt,rep:true,day:'2026-11-30',row:{cost:111,profit:89,margin:44.5}}]]);archiveVisit={id,ids:new Set([id]),tables:new Map(),arrays:new Map()};
  try{
   const pill=(new DOMParser().parseFromString(salesCostPill(o),'text/html').querySelector('[data-cost-pill]')||{}).textContent||'',info=readScope(()=>salesListInfo(o));
   return {pill,cost:readScope(()=>salesListValue(info,'cost')),live:live.cost!==111};
  }finally{archiveIndex=keepI;archiveVisit=keepV;}
 }),{pill:'Margin 45%',cost:111,live:true});

 eq('Qwen Р4: материалы — по цене на день резки заказа; правка цены после резки их не двигает',await t.p.evaluate(()=>{
  /* Раскрой три дня назад, цену газа подняли вчера: себестоимость — по цене дня раскроя. */
  const {id,b}=ocCut(),o=salesRecord(id),plan=cutPlanFor(b);plan.at=new Date(Date.now()-3*864e5).toISOString();(glassBatchFind(b).items||[]).forEach(i=>{delete i.cutStartedAt;});
  const a=orderCost(o).materials,gas=DB.gasProduct.find(x=>/argon/i.test(x.name||'')),keep=gas.purchasePrice;
  gas.purchasePrice=keep*10;DB.masterDataEvent.push({id:'MDE-gas',at:new Date(Date.now()-864e5).toISOString(),tbl:'gasProduct',rowId:gas.id,row:'',what:'Edited',field:'purchasePrice',was:String(keep),now:String(keep*10)});
  try{const kept=orderCost(o).materials;DB.masterDataEvent=[];const now=orderCost(o).materials;return {kept:Math.abs(kept-a)<1e-9,now:now>a};}finally{gas.purchasePrice=keep;DB.masterDataEvent=[];}
 }),{kept:true,now:true});

 eq('C11: смена Cost & margin — версии строк архива заказов сброшены (опрос возьмёт их заново), копии L: — нет',await t.p.evaluate(()=>{
  const v=cloudSync.vers,keep=new Map(v);v.clear();v.set(cloudKey('_archive','SO-1'),5);v.set(cloudKey('_archive','L:receipt:R-1'),6);v.set(cloudKey('customer','C-1'),7);
  try{const ops=[];cloudPriceRetake(ops);return {so:v.has(cloudKey('_archive','SO-1')),l:v.has(cloudKey('_archive','L:receipt:R-1')),c:v.has(cloudKey('customer','C-1')),ops:ops.length};}
  finally{v.clear();keep.forEach((x,k)=>v.set(k,x));}
 }),{so:false,l:true,c:true,ops:1});

 eq('п. 17: доступ — USER_SECTIONS знает Cost & margin; человек без неё (настоящий accessCan) — false, с ней — true',await t.p.evaluate(()=>{
  const keepS=window.signinUser,keepN=window.GF_NO_SIGNIN;window.GF_NO_SIGNIN=false;
  try{window.signinUser=()=>({access:['sales','reports']});const no=[accessCan('cost'),accessCost(),costCan()];window.signinUser=()=>({access:['sales','cost']});const yes=accessCost();return {has:USER_SECTIONS.includes('cost'),no,yes};}
  finally{window.signinUser=keepS;window.GF_NO_SIGNIN=keepN;}
 }),{has:true,no:[false,false,false],yes:true});

 eq('п. 17: итог Margin % — маржа всех строк: выручка 100 и 300, маржа 40 и 60 → 25 %',await t.p.evaluate(()=>{
  const rows=[{n:null,a:{row:{cost:60,profit:40,margin:40}},memo:{}},{n:null,a:{row:{cost:240,profit:60,margin:20}},memo:{}}];
  const tr=document.createElement('tr');tr.innerHTML=salesListCalcCell(salesListColumn('margin'),rows);return tr.querySelector('[data-sum="margin"]').textContent;
 }),'25.0%');

 eq('аудит 10.12 (Codex №14): точка поставки, созданная после резки, цену того дня не меняет; точек тогда не было вовсе — нынешние',await t.p.evaluate(()=>{
  const keep=DB.glassSheet,all=keep.slice(),sz={key:'130x96',w:130,h:96,supplier:'QA Glass'},born=(id,at)=>({id:'MDE-b'+id,at,tbl:'glassSheet',rowId:id,row:'6CLEAR',what:'Created',field:'',was:'',now:''});
  const pt=o=>normalizeGlassSheet(Object.assign({productCode:'6CLEAR',supplier:'QA Glass',sheetWIn:130,sheetHIn:96,purchaseUnit:'sqft',freightPct:0,currency:'CAD'},o));
  try{
   DB.glassSheet=all.filter(s=>s.productCode!=='6CLEAR').concat(pt({id:'GS-new',purchasePrice:5,priceDate:'2026-12-06'}));
   DB.masterDataEvent=[{id:'MDE-gone',at:'2026-12-05T09:00:00.000Z',tbl:'glassSheet',rowId:'GS-gone',row:'6CLEAR',what:'Deleted',field:'',was:'',now:'',data:{productCode:'6CLEAR',supplier:'QA Glass',sheetWIn:130,sheetHIn:96,purchasePrice:2,purchaseUnit:'sqft',freightPct:0,currency:'CAD'}},born('GS-new','2026-12-06T09:00:00.000Z')];
   const cut=costGlassPrice('6CLEAR',sz,'2026-12-02T10:00:00.000Z').ft2,later=costGlassPrice('6CLEAR',sz,'2026-12-07T10:00:00.000Z').ft2;
   DB.masterDataEvent=[born('GS-new','2026-12-06T09:00:00.000Z')];const first=costGlassPrice('6CLEAR',sz,'2026-12-02T10:00:00.000Z').ft2;
   return [cut,later,first];
  }finally{DB.glassSheet=keep;DB.masterDataEvent=[];}
 }),[2,5,5]);
 eq('аудит 10.12 (Codex №15): размер упаковки — на день резки, как цена (80 → 40 после резки: 1 за единицу, а не 2)',await t.p.evaluate(()=>{
  const [tbl]=CONS_TABLES[0],x=(DB[tbl]||[])[0];if(!x)return 'no material';const keep=JSON.parse(JSON.stringify(x));
  try{Object.assign(x,{purchasePrice:80,purchaseUnit:'box',currency:'CAD',packs:[{unit:'box',qty:40}]});
   DB.masterDataEvent=[{id:'MDE-pack',at:'2026-12-08T09:00:00.000Z',tbl,rowId:x.id,row:'',what:'Edited',field:'packs',was:JSON.stringify([{unit:'box',qty:80}]),now:JSON.stringify([{unit:'box',qty:40}])}];
   return [costMatPrice(tbl,x.id,'2026-12-02T10:00:00.000Z').per,costMatPrice(tbl,x.id,'2026-12-09T10:00:00.000Z').per];
  }finally{Object.keys(x).forEach(k=>{if(!(k in keep))delete x[k];});Object.assign(x,keep);DB.masterDataEvent=[];}
 }),[1,2]);
 eq('аудит 10.12 (Codex №16): цены нет — маржи нет: пилюля «Cost … ?», в разбивке «Margin — · Partial», в строке «—»',await t.p.evaluate(()=>{
  const {id}=ocCut(),o=salesRecord(id);DB.glassSheet.filter(s=>s.productCode==='6CLEAR').forEach(s=>s.purchasePrice=null);readMemoReset();
  const r=orderCost(o),host=document.createElement('div');salesCostOpenId=String(o.id);host.innerHTML=salesCostPill(o);salesCostOpenId=null;
  const pill=host.querySelector('[data-cost-pill]').textContent,margin=[...host.querySelectorAll('.cost-row.cost-sum')].pop().textContent;
  const line=(o.lines||[])[0],cell=line?salesCostCell(line,{key:'margin'}):'';
  return {miss:r.miss.length>0,pill:/^Cost .*\?$/.test(pill)&&!/Margin/.test(pill),margin:/— · Partial/.test(margin)};
 }),{miss:true,pill:true,margin:true});
 eq('аудит 10.12 (Codex №17): сохранённый фильтр Sales «Cost > 1» — после F5 непосчитанный заказ считается и виден',await (async()=>{
  await t.p.evaluate(()=>{ocCut();tab='sales';salesDraftDrop();salesListClearAll();readMemoReset();const prefs=salesListLoadPrefs();prefs.createdRangeInitialized=true;prefs.cols.find(c=>c.k==='cost').on=true;salesListSavePrefs();render();salesListSetFilter('cost',{conds:[{op:'gt',v:'1'}]});touch();});
  const before=await t.p.evaluate(()=>salesListLastRows.sales.length);await t.p.waitForTimeout(1500);
  await t.p.reload();await t.p.evaluate(()=>window.storageReady);
  return [before,await t.p.evaluate(()=>{tab='sales';salesDraftDrop();render();return salesListLastRows.sales.length;})];
 })(),[1,1]);
};
