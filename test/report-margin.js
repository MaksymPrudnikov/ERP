/* Reports · маржа заказов (reports/facts-margin, источник Sales margin, готовый
   отчёт «Sales · margin by month»; 08.12.2026): числа заказа — те же, что в
   колонках Sales Cost и Margin $ (живой — salesListValue, ушедший в архив —
   строка архива), Sales до HST = Cost + Margin $, Margin % — взвешенный;
   отменённые и квоты — не продажа; накладные Data → Setup — строкой на день,
   за месяц — сумма в месяц × дни / 30.4375 (365.25 / 12), не дальше сегодня; источник и
   отчёт — только с галочкой Cost & margin. */
module.exports=async function({page,eq}){
 console.log('reports · sales margin');const t=await page(undefined,{width:1440,height:1000});
 await require('./optimization-fixture')(t.p);
 await t.p.evaluate(()=>{
  window.rmDeny=fn=>{const keep=window.accessCan;window.accessCan=k=>!['cost',ACCESS_ADMIN].includes(k);try{return fn();}finally{window.accessCan=keep;}};
  window.rmCut=()=>{
   if(!(DB.glassSheet||[]).some(s=>s.productCode==='6CLEAR'))DB.glassSheet.push(normalizeGlassSheet({productCode:'6CLEAR',supplier:'QA Glass',sheetWIn:130,sheetHIn:96}));
   DB.glassSheet.filter(s=>s.productCode==='6CLEAR').forEach(s=>Object.assign(s,{purchasePrice:2,purchaseUnit:'sqft',freightPct:0,currency:'CAD'}));DB.masterDataEvent=[];
   CONS_TABLES.forEach(([t])=>(DB[t]||[]).forEach(x=>{if(x&&x.purchasePrice==null)Object.assign(x,{purchasePrice:1,currency:'CAD'});}));
   const id=oqOrder(oqCustomer({}));oqThrough(id,'verified');const b=glassBatchAssign(glassBatchRows([salesRecord(id)]),{}),plan=cutPlanRun(b.number);if(plan&&plan.error)throw new Error(plan.error);return id;
  };
  window.rmQuery=(metrics,dims,date)=>readScope(()=>repQuery(repCleanQuery({source:'margin',date:Object.assign({f:'created'},date||{preset:'all'}),dims:dims||[],metrics}),{}));
 });

 eq('строка заказа — числа колонок Sales Cost и Margin $; Sales до HST = Cost + Margin $; квота и отменённый — не продажа',await t.p.evaluate(()=>{
  oqReset();DB.costSetup=[];const id=rmCut(),o=salesRecord(id),c=oqCustomer({});
  const q=oqOrder(c,{kind:'quote'}),x=oqOrder(c);salesRecord(x).status='cancelled';
  const rows=readScope(()=>repMarginFacts({range:['','']})),r=rows.find(z=>z.id===id),info=readScope(()=>salesListInfo(o));
  const cost=readScope(()=>salesListValue(info,'cost')),profit=readScope(()=>salesListValue(info,'profit'));
  return {only:rows.map(z=>z.id).join()===id,cost:r.cost===cost,profit:r.profit===profit,sales:r.sales===finMoney(cost+profit),
   revenue:Math.abs(r.sales-orderCost(o).revenue)<0.005,quote:!rows.some(z=>z.id===q)};
 }),{only:true,cost:true,profit:true,sales:true,revenue:true,quote:true});

 eq('архив — строка Sales на день ухода; живой не считается дважды; заказ без цены в деньги не входит, но в Orders — да',await t.p.evaluate(()=>{
  oqReset();DB.costSetup=[];const id=rmCut(),keep=archiveIndex;
  archiveIndex=new Map([['A-1',{kind:'order',status:'done',customerId:'',number:'SO-A1',createdAt:'2026-03-04T15:00:00Z',rep:true,row:{created:'2026-03-04',cost:600,profit:400,margin:40}}],
   ['A-2',{kind:'order',status:'cancelled',customerId:'',number:'SO-A2',createdAt:'2026-03-05T15:00:00Z',rep:true,row:{created:'2026-03-05',cost:10,profit:10}}],
   ['A-3',{kind:'order',status:'done',customerId:'',number:'SO-A3',createdAt:'2026-03-06T15:00:00Z',rep:true,row:{created:'2026-03-06',cost:null,profit:null}}],
   ['A-4',{kind:'quote',status:'sent',customerId:'',number:'Q-A4',createdAt:'2026-03-06T15:00:00Z',rep:true,row:{created:'2026-03-06',cost:5,profit:5}}],
   [id,{kind:'order',status:'done',customerId:'',number:'dup',createdAt:'2026-03-06T15:00:00Z',rep:true,row:{created:'2026-03-06',cost:1,profit:1}}]]);
  try{
   const rows=readScope(()=>repMarginFacts({range:['','']})),a=rows.find(z=>z.id==='A-1'),n=rows.find(z=>z.id==='A-3');
   const mar=rmQuery(['orders','sales','cost','profit','margin'],[],{from:'2026-03-01',to:'2026-03-31'}).total;
   return {ids:rows.map(z=>z.id===id?'live':z.id).sort().join(),a:[a.created,a.sales,a.cost,a.profit].join(),none:[n.sales,n.cost,n.profit].join(),mar};
  }finally{archiveIndex=keep;}
 }),{ids:'A-1,A-3,live',a:'2026-03-04,1000,600,400',none:',,',mar:[2,1000,600,400,40]});

 eq('накладные — строка на день: месяц = сумма в месяц × дни / 30.44, не дальше сегодня; After overheads = Margin $ − Overheads; клиентский фильтр их отсекает',await t.p.evaluate(()=>{
  oqReset();const keep=archiveIndex,c=oqCustomer({});
  DB.costSetup=[{id:'main',lines:[{id:'a',name:'Rent',amount:1043.75},{id:'b',name:'Salaries',amount:2000}],targetPct:null}];
  archiveIndex=new Map([['A-1',{kind:'order',status:'done',customerId:c.id,number:'SO-A1',createdAt:'2026-03-04T15:00:00Z',rep:true,row:{created:'2026-03-04',cost:6000,profit:4000}}],
   ['A-2',{kind:'order',status:'done',customerId:c.id,number:'SO-A2',createdAt:'2026-04-10T15:00:00Z',rep:true,row:{created:'2026-04-10',cost:1000,profit:3000}}]]);
  try{
   const r=x=>Math.round(x*100)/100,today=finToday();
   const m=rmQuery(['sales','profit','over','net','netPct','margin'],['created:month'],{from:'2026-03-01',to:'2026-04-30'});
   const row=k=>m.rowTotals.get(k).map(r);
   const capped=rmQuery(['over'],[],{from:today,to:'2999-01-01'}).total[0];
   const byCust=readScope(()=>repQuery(repCleanQuery({source:'margin',date:{f:'created',from:'2026-03-01',to:'2026-03-31'},metrics:['profit','over','net'],filters:[{f:'customer',op:'in',v:[repCustomer(c.id)]}]}),{})).total;
   const all=readScope(()=>repMarginFacts({range:null})).filter(x=>x.kind==='Overheads');
   DB.costSetup=[];const none=readScope(()=>repMarginFacts({range:['2026-03-01','2026-03-31']})).filter(x=>x.kind==='Overheads').length;
   return {keys:m.keys,mar:row('2026-03'),apr:row('2026-04'),total:m.total.map(r),capped:r(capped),byCust,first:all[0].created,last:all[all.length-1].created===today,none};
  }finally{archiveIndex=keep;DB.costSetup=[];}
 }),{keys:['2026-03','2026-04'],mar:[10000,4000,3100,900,9,40],apr:[4000,3000,3000,0,0,75],total:[14000,7000,6100,900,6.43,50],capped:100,byCust:[4000,0,4000],first:'2026-03-04',last:true,none:0});

 eq('доступ: без Cost & margin источника нет, отчёт только из маржи не виден в каталоге, график маржи в смешанном — «Needs Cost & margin access.»; администратор видит',await t.p.evaluate(()=>{
  oqReset();const start=repClean(REP_STARTERS().find(x=>x.id==='RP-start-margin'));
  const mixed=repClean({id:'RP-qa-mixed',name:'QA mixed',share:'all',pages:[{id:'PG-qa',name:'Page 1',widgets:[repW('number','orders',{metrics:['count']}),repW('number','margin',{metrics:['profit']})]}]});
  DB.report=(DB.report||[]).filter(r=>r.id!=='RP-qa-mixed').concat([mixed]);
  const see=()=>({source:repSourceAllowed('margin'),list:repSrcOptions('orders').includes('value="margin"'),start:repVisible(start),mixed:repVisible(mixed)});
  const shown=see(),hidden=rmDeny(see);
  const keep=window.accessCan;window.accessCan=k=>k!=='cost';const admin=repSourceAllowed('margin');window.accessCan=keep;
  const text=rmDeny(()=>{tab='reports';repOpen('RP-qa-mixed');render();return [...document.querySelectorAll('[data-rep-widget]')].map(w=>w.textContent.includes('Needs Cost & margin access.'));});
  DB.report=DB.report.filter(r=>r.id!=='RP-qa-mixed');repOpenId='';tab='dashboard';render();
  return {shown,hidden,admin,text};
 }),{shown:{source:true,list:true,start:true,mixed:true},hidden:{source:false,list:false,start:false,mixed:true},admin:true,text:[false,true]});

 eq('готовый отчёт «Sales · margin by month» (вариант A владельца): папка Sales, This year; итог, таблица по месяцам, колонки Margin $; на экране — числа источника',await t.p.evaluate(()=>{
  oqReset();DB.costSetup=[];const id=rmCut(),r=REP_STARTERS().find(x=>x.id==='RP-start-margin'),ws=r.pages[0].widgets;
  DB.report=(DB.report||[]).filter(x=>x.id!==r.id).concat([repClean(r)]);tab='reports';repOpen(r.id);render();
  const want=rmQuery(['profit'],[],{preset:'thisYear'}).total[0],cards=document.querySelectorAll('[data-rep-widget]').length,text=document.querySelector('.rep-ws').textContent;
  repOpenId='';tab='dashboard';render();
  return {folder:r.folder,date:r.date.preset,seed:r.seed===REP_SEED_VERSION,ws:ws.map(w=>w.type+':'+w.q.dims.join('+')+':'+w.q.metrics.join('+')),cards,
   shown:want>0&&text.includes(repFmt({money:true},want))};
 }),{folder:'Sales',date:'thisYear',seed:true,ws:['number::sales+cost+profit+margin+net+netPct','table:created:month:sales+cost+profit+margin+over+net+netPct','columns:created:month:profit'],cards:3,shown:true});
 /* ---------------- Аудиты Codex и Qwen 08.12.2026 (PR «деньги и доступ») ---------------- */
 eq('C10: без Cost & margin у графика маржи нет выгрузки Excel и repExportRows — null; у открытого графика смешанного отчёта — есть',await t.p.evaluate(()=>{
  oqReset();DB.costSetup=[];rmCut();
  const mixed=repClean({id:'RP-qa-x',name:'QA x',share:'all',pages:[{id:'PG-x',name:'Page 1',widgets:[repW('table','orders',{metrics:['count']}),repW('table','margin',{dims:['created:month'],metrics:['profit']})]}]});
  DB.report=(DB.report||[]).filter(r=>r.id!=='RP-qa-x').concat([mixed]);const ws=mixed.pages[0].widgets;
  const run=()=>{tab='reports';repOpen('RP-qa-x');render();const btns=[...document.querySelectorAll('[data-rep-widget]')].map(w=>!!w.querySelector('[data-rep-excel]'));
   return {btns,rows:ws.map(w=>!!readScope(()=>repExportRows(mixed,w)))};};
  const denied=rmDeny(run),open=run();
  DB.report=DB.report.filter(r=>r.id!=='RP-qa-x');repOpenId='';tab='dashboard';render();
  return {denied,open};
 }),{denied:{btns:[true,false],rows:[true,false]},open:{btns:[true,true],rows:[true,true]}});

 eq('C1 и п. 17: живой заказ без цены материала — в Orders +1, деньги пусты; итоги списка Sales = строка месяца отчёта',await t.p.evaluate(()=>{
  oqReset();DB.costSetup=[];const a=rmCut(),b=rmCut(),gas=DB.gasProduct.find(x=>/argon/i.test(x.name||'')),keep=gas.purchasePrice;
  const month=salesListIsoDay(salesRecord(a).createdAt).slice(0,7),q=()=>{const m=rmQuery(['orders','sales','cost','profit'],['created:month'],{preset:'all'});return m.rowTotals.get(month);};
  const full=q(),infos=readScope(()=>[a,b].map(id=>salesListInfo(salesRecord(id))));
  const sum=k=>readScope(()=>infos.reduce((n,i)=>n+(+salesListValue(i,k)||0),0));
  const list=[2,finMoney(sum('cost')+sum('profit')),finMoney(sum('cost')),finMoney(sum('profit'))];
  /* У заказа b газ без цены: себестоимость неизвестна. */
  gas.purchasePrice=null;storageInvalidate();
  try{
   const rows=readScope(()=>repMarginFacts({range:['','']})),r=rows.find(z=>z.id===b),part=q();
   return {same:JSON.stringify(full.map(v=>Math.round(v*100)/100))===JSON.stringify(list),orders:part[0],money:[r.sales,r.cost,r.profit],fewer:part[2]<full[2]};
  }finally{gas.purchasePrice=keep;storageInvalidate();}
 }),{same:true,orders:2,money:[null,null,null],fewer:true});

 eq('C8 и C9: архивный заказ — день из createdAt; на просмотре — строкой архива, не по сегодняшним ценам',await t.p.evaluate(()=>{
  oqReset();DB.costSetup=[];const id=rmCut(),o=salesRecord(id),keepI=archiveIndex,keepV=archiveVisit,at='2026-03-04T23:30:00.000Z';
  archiveIndex=new Map([[id,{kind:'order',status:'closed',customerId:'',number:'SO-V',createdAt:o.createdAt,rep:true,row:{created:'1999-01-01',cost:111,profit:89,margin:44.5}}],
   ['A-9',{kind:'order',status:'done',customerId:'',number:'SO-A9',createdAt:at,rep:true,row:{created:'1999-01-01',cost:10,profit:10}}]]);
  archiveVisit={id,ids:new Set([id]),tables:new Map(),arrays:new Map()};
  try{const rows=readScope(()=>repMarginFacts({range:['','']})),v=rows.find(z=>z.id===id),a=rows.find(z=>z.id==='A-9');
   return {view:[v.cost,v.profit],day:a.created===salesListIsoDay(at),n:rows.filter(z=>z.id===id).length};}
  finally{archiveIndex=keepI;archiveVisit=keepV;}
 }),{view:[111,89],day:true,n:1});
 /* ---------------- PR 2 «скорость и показ» (аудит Codex 08.12.2026) ---------------- */
 eq('C12: прошлый период — с тем же фильтром по показателю: Margin % ≥ 30 оставляет и в сравнении только такие строки',await t.p.evaluate(()=>{
  oqReset();DB.costSetup=[];const keep=archiveIndex,mk=(id,num,at,cost,profit)=>[id,{kind:'order',status:'done',customerId:'',number:num,createdAt:at,rep:true,row:{cost,profit}}];
  archiveIndex=new Map([mk('N1','SO-N1','2026-03-05T15:00:00Z',60,40),mk('N2','SO-N2','2026-03-06T15:00:00Z',90,10),mk('P1','SO-P1','2025-03-05T15:00:00Z',70,30),mk('P2','SO-P2','2025-03-06T15:00:00Z',80,20)]);
  try{const q=readScope(()=>repQuery(repCleanQuery({source:'margin',date:{f:'created',from:'2026-03-01',to:'2026-03-31'},dims:['order'],metrics:['profit'],having:[{m:'margin',op:'gte',v:['30','']}],compare:'year'}),{}));
   return {keys:q.keys,now:q.total[0],prev:q.compare.total[0]};}finally{archiveIndex=keep;}
 }),{keys:['SO-N1'],now:40,prev:30});

 eq('C14: список значений Customer у источника маржи себестоимость не считает',await t.p.evaluate(()=>{
  oqReset();DB.costSetup=[];rmCut();rmCut();storageInvalidate();const keep=window.orderCost;let n=0;window.orderCost=o=>{n++;return keep(o);};
  try{const v=readScope(()=>repFieldValues(REP_SRC.margin,'customer'));return {values:v.length>0,costs:n};}finally{window.orderCost=keep;}
 }),{values:true,costs:0});

 eq('C13: себестоимость заказов периода — заранее кусками (costWarm): после него запрос себестоимость не считает; Sales — «…» и процент, потом числа',await (async()=>{
  const r=await t.p.evaluate(async()=>{
   oqReset();DB.costSetup=[];const ids=[rmCut(),rmCut(),rmCut()];storageInvalidate();
   const before=readScope(()=>repMarginWarm(['',''])).length;
   await new Promise(res=>costWarm('qa',readScope(()=>repMarginWarm(['',''])),null,res));
   const keep=window.orderCostLive;let n=0;window.orderCostLive=o=>{n++;return keep(o);};
   let after,calls;try{after=readScope(()=>repMarginWarm(['',''])).length;readScope(()=>repQuery(repCleanQuery({source:'margin',date:{f:'created',preset:'all'},metrics:['profit']}),{}));calls=n;}finally{window.orderCostLive=keep;}
   /* Sales: список больше порога — ячейки «…», итог с процентом; посчитали — числа. */
   storageInvalidate();const sync=SALES_COST_SYNC;SALES_COST_SYNC=1;
   const pr=salesListLoadPrefs();pr.filters={};pr.quick='all';['cost','profit','margin'].forEach(k=>{const c=pr.cols.find(x=>x.k===k);if(c)c.on=true;});
   soDraft=null;soEdit=null;tab='sales';render();const dbg='';const wait=!!document.querySelector('[data-sales-cost-wait]'),dots=[...document.querySelectorAll('td')].filter(td=>td.textContent.trim()==='…').length;
   await new Promise(res=>{const tick=()=>document.querySelector('[data-sales-cost-wait]')?setTimeout(tick,30):res();setTimeout(tick,30);});
   SALES_COST_SYNC=sync;const done=(document.querySelector('[data-sum="cost"]')||{textContent:''}).textContent;tab='dashboard';render();
   return {before,after,calls,wait,dots:dots>0,done:/\$\d/.test(done),ids:ids.length};
  });return r;
 })(),{before:3,after:0,calls:0,wait:true,dots:true,done:true,ids:3});
 eq('C15: столбики ниже нуля — вниз от оси нуля, со знаком и подписью; все ≥ 0 — как было; плотная гистограмма — тоже',await t.p.evaluate(()=>{
  const d=html=>{const x=document.createElement('div');x.innerHTML=html;return x;};
  const neg=d(chartColumns([{label:'Jan',value:400},{label:'Feb',value:-120},{label:'Mar',value:0},{label:'Apr',value:-45}],{fmt:v=>String(v),all:true}));
  const pos=d(chartColumns([{label:'Jan',value:400},{label:'Feb',value:120}],{fmt:v=>String(v),all:true}));
  const dense=d(chartColumns(Array.from({length:130},(_,i)=>({label:'d'+i,value:i===5?-50:i})),{fmt:v=>String(v)}));
  const top=e=>parseFloat(e.style.top),axis=neg.querySelector('.ch-axis');
  return {bars:neg.querySelectorAll('.ch-neg').length,labels:[...neg.querySelectorAll('b.ch-nb')].map(b=>b.textContent),below:[...neg.querySelectorAll('i.ch-neg')].every(i=>top(i)===top(axis)),
   pos:[pos.querySelectorAll('.ch-split,.ch-axis').length,pos.querySelectorAll('.ch-col-bar>i').length],dense:[dense.querySelectorAll('rect.ch-neg').length,(dense.querySelector('.ch-dense-min')||{}).textContent]};
 }),{bars:2,labels:['-120','-45'],below:true,pos:[0,2],dense:[1,'-50']});
};
