/* Sales на годе (10.12.2026, замер на годе симулятора при ×4): первая отрисовка
   таблицы на заданных ширинах — сколько видно; :has() правила колонки галочек — у
   шапки, а не у таблицы (смена текста в таблице не пересчитывает стили всех
   ячеек); суммы заказов после F5 — сразу и для Sales без Finance; цена, площадь
   и отпечаток строки заказа из базы — до записи, черновика — на отрисовку;
   Notes в списке — запись с областью; запись только заказов (Notes, On Hold) не
   забывает себестоимость других. */
module.exports=async function({page,eq}){
 console.log('sales · speed on a year');const t=await page(undefined,{width:1440,height:1000});
 await require('./optimization-fixture')(t.p);

 eq('первая отрисовка: таблица на заданных ширинах — видимые строки и распорка; без них — 400 строк, чтобы запомнить ширины',await t.p.evaluate(()=>{
  const was=[tab,subtab,listRest,listDraw],rows=Array.from({length:500},(_,i)=>i),row=i=>`<tr><td>${i}</td></tr>`,n=h=>(h.match(/<tr><td>/g)||[]).length;
  try{
   tab='qa-list';subtab=null;listSizes.delete('qa-list:null.qa-a');listSizes.delete('qa-list:null.qa-b');
   const free=listWindowBody(rows,row,1,{table:'.qa-a'}),fixed=listWindowBody(rows,row,1,{table:'.qa-b',fixed:true});
   return {free:n(free),fixed:n(fixed)<400&&n(fixed)>=60,rest:/data-list-rest/.test(fixed)};
  }finally{[tab,subtab,listRest,listDraw]=was;}
 }),{free:400,fixed:true,rest:true});

 eq(':has() колонки галочек — у шапки: правила у самой таблицы нет; без галочки «все» ⚙ и галочки строк по центру с полями 4 px, с ней — как было',await (async()=>{
  const css=require('fs').readFileSync(require('path').join(__dirname,'..','src','styles','sales-list.css'),'utf8');
  const onTable=/\.sl-table(?:\.[\w-]+)*:(?:not\()?has\(/.test(css);
  const look=await t.p.evaluate(()=>{
   const box=document.createElement('div');
   box.innerHTML=['','<input type="checkbox">'].map(x=>`<table class="sl-table"><thead><tr><th class="sl-check"><span class="sl-header-tools">${x}<button type="button" class="sl-settings"></button></span></th></tr></thead><tbody><tr><td class="sl-check"></td></tr></tbody><tfoot><tr><td class="sl-check"></td></tr></tfoot></table>`).join('');
   document.getElementById('app').appendChild(box);
   const s=(t,q)=>{const c=getComputedStyle(box.querySelectorAll('table')[t].querySelector(q));return [c.paddingLeft,c.textAlign,c.justifyContent].join(' ');};
   try{return {gear:s(0,'thead th.sl-check'),tools:s(0,'.sl-header-tools'),body:s(0,'tbody td.sl-check'),foot:s(0,'tfoot td.sl-check'),sales:s(1,'tbody td.sl-check')!==s(0,'tbody td.sl-check')};}
   finally{box.remove();}
  });
  return {onTable,gear:look.gear.startsWith('4px'),tools:/ center$/.test(look.tools),body:/^4px center/.test(look.body),foot:/^4px center/.test(look.foot),sales:look.sales};
 })(),{onTable:false,gear:true,tools:true,body:true,foot:true,sales:true});

 eq('суммы заказов после F5 — с первого кадра (без паузы 3 с) и у того, кто видит Sales без Finance; на станции — нет',await t.p.evaluate(async()=>{
  oqReset();const c=oqCustomer({});[oqOrder(c),oqOrder(c)];
  const was=[window.GF_NO_ARCHIVE,window.accessCan,tab,archiveInputAt],wait=()=>new Promise(r=>{const c=()=>finTotalsWarmTimer?setTimeout(c,20):r();c();});
  window.GF_NO_ARCHIVE=false;archiveInputAt=0;window.accessCan=k=>k!=='finance';
  try{
   tab='station';finTotalsKeep=new Map();finTotalsWarm(0);await wait();const station=finTotalsKeep.size;
   tab='sales';finTotalsWarm(0);await wait();const sales=finTotalsKeep.size===DB.salesOrder.length;
   return {station,sales,boot:/finTotalsWarm\(0\)/.test(String(storageStart))};
  }finally{[window.GF_NO_ARCHIVE,window.accessCan,tab,archiveInputAt]=was;}
 }),{station:0,sales:true,boot:true});

 eq('цена и отпечаток строки заказа из базы — один расчёт на все отрисовки до записи; черновик — заново каждую отрисовку; запись — заново',await t.p.evaluate(()=>{
  oqReset();const id=oqOrder(oqCustomer({})),o=salesRecord(id),l=o.lines[0];
  let price=0,sig=0;const kp=window.salesLinePriceLive,ks=window.salesMeasureSig;
  window.salesLinePriceLive=function(){price++;return kp.apply(this,arguments);};window.salesMeasureSig=function(){sig++;return ks.apply(this,arguments);};
  const was=window.GF_SCOPE_CHECK;window.GF_SCOPE_CHECK=false;
  try{
   /* Сколько расчётов в первой и во второй отрисовке. */
   const two=x=>{price=sig=0;readScope(()=>salesLineCommercialPrice(x.lines[0],x));const first=[price,sig];price=sig=0;readScope(()=>salesLineCommercialPrice(x.lines[0],x));return {first:first[0]>0&&first[1]>0,second:[price,sig]};};
   soDraft=null;soEdit=null;storageInvalidate();const db=two(o);
   salesOrderEdit(id);const d=soDraft,draft=two(d);soDraft=null;soEdit=null;
   storageCommand(()=>{o.notes='qa '+Date.now();});price=0;readScope(()=>salesLineCommercialPrice(l,o));const write=price>0;
   return {db:{first:db.first,second:db.second},draft:{first:draft.first,again:draft.second[0]>0&&draft.second[1]>0},write};
  }finally{window.salesLinePriceLive=kp;window.salesMeasureSig=ks;window.GF_SCOPE_CHECK=was;}
 }),{db:{first:true,second:[0,0]},draft:{first:true,again:true},write:true});

 eq('Notes в списке — запись с областью (не вся база); после Notes и On Hold себестоимость других заказов остаётся, записанного — заново; другая запись — забывает всю',await t.p.evaluate(()=>{
  oqReset();DB.costSetup=[];const c=oqCustomer({}),[a,b,x]=[oqOrder(c),oqOrder(c),oqOrder(c)].map(salesRecord);
  /* Запись без области — touch() без storageScope (touchScope ставит его перед touch). */
  const keep=window.touch;let full=0;window.touch=function(){if(!storageScope)full++;return keep.apply(this,arguments);};
  try{
   storageInvalidate();readScope(()=>[a,b,x].forEach(orderCost));
   salesNoteDialog={id:a.id,text:'qa note'};salesNoteSave();const note={a:costReady(a),b:costReady(b),text:salesRecord(a.id).notes,full};
   /* On Hold — полная запись, как было (вместе с ним пишется всё незаписанное); записаны только заказы — память та же. */
   salesHoldApply([x.id],'Credit check');const hold={x:costReady(x),b:costReady(b),on:salesRecord(x.id).onHold};
   storageCommand(()=>{DB.customer[0].notes='qa '+Date.now();});const other=costReady(b);
   return {note,hold,other};
  }finally{window.touch=keep;}
 }),{note:{a:false,b:true,text:'qa note',full:0},hold:{x:false,b:true,on:true},other:false});
};
