/* Работы как конструктор, этап 4, часть 2 плана Master Data: надбавки
   (минимальная площадь, Triple, большой юнит) — работы Works с правилом;
   округление количества и минимальная сумма работы; фрит и спандрел
   называют свою работу, и маршрут берёт станцию из неё. */
module.exports=async function({page,eq}){
 console.log('md-works');const t=await page();
 await require('./optimization-fixture')(t.p);
 await t.p.evaluate(()=>{
  window.mwOrder=function(){const id=oqOrder(oqCustomer());salesOrderEdit(id);return soDraft;};
  window.mwKeep=function(fn){const keep=JSON.stringify({sr:DB.serviceRate,fr:DB.fritProduct,sp:DB.spandrelProduct});
   try{return fn();}finally{const k=JSON.parse(keep);DB.serviceRate=k.sr;DB.fritProduct=k.fr;DB.spandrelProduct=k.sp;normalizeMasterData();}};
 });
 eq('старые Pricing rules переезжают в надбавки со своими числами; настройки больше нет',await t.p.evaluate(()=>mwKeep(()=>{
  DB.serviceRate=DB.serviceRate.filter(r=>!['minArea','triple','largeUnit'].includes(r.id));
  DB.salesMetricRules={minimumAreaFt2:6,triplePercent:40,largePercent:30,largeThresholdFt2:50,combination:'compound'};
  normalizeMasterData();
  const r=id=>DB.serviceRate.find(x=>x.id===id);
  return [r('minArea').tiers[0].price,r('triple').tiers[0].price,r('largeUnit').tiers[0].price,r('largeUnit').rule.areaOver,r('triple').rule.onTop,r('triple').unit,'salesMetricRules' in DB];
 })),[6,40,30,50,true,'%',false]);
 eq('фрит и спандрел без работы получают её по прежнему правилу маршрута; выбранная пустая — остаётся пустой',await t.p.evaluate(()=>mwKeep(()=>{
  DB.fritProduct.forEach(x=>{delete x.workId;});DB.spandrelProduct.forEach(x=>{delete x.workId;});
  const other=DB.fritProduct.find(x=>x.id!=='FRIT-DIGITAL');other.workId='';
  normalizeMasterData();
  return [mdById('fritProduct','FRIT-DIGITAL').workId,mdById('fritProduct',other.id).workId,[...new Set(DB.spandrelProduct.map(x=>x.workId))]];
 })),['digital_print','',['painting']]);
 eq('карточка работы: надбавка — процент, виды юнита, площадь, порядок; список пишет правило',await t.p.evaluate(()=>mwKeep(()=>{
  tab='masterdata';mdSetTab('works');mdCatKind='serviceRate';mdCatNew();render();
  document.getElementById('md_catName').value='Laminated';
  const k=document.getElementById('md_ruleKind');k.value='percent';k.dispatchEvent(new Event('change'));
  document.getElementById('md_catName').value='Laminated';document.getElementById('md_tierPrice0').value='15';
  document.getElementById('md_ruleT_laminated').checked=true;document.getElementById('md_ruleOver').value='20';document.getElementById('md_rulePriority').value='5';
  mdCatSave();
  const r=DB.serviceRate.find(x=>x.name==='Laminated'),row=document.querySelector(`[data-md-work="${r.id}"]`).textContent.replace(/\s+/g,' ');
  return [r.unit,r.tiers.map(x=>x.price),r.rule.unitTypes,r.rule.areaOver,r.rule.priority,row.includes('+15% · Laminated units, area > 20 ft²')];
 })),['%',[15],['laminated'],20,5,true]);
 eq('округление количества и минимальная сумма работы — на юнит; заметка в количестве',await t.p.evaluate(()=>mwKeep(()=>{
  const o=mwOrder(),l=o.lines[0];
  DB.serviceRate.push(normalizeServiceRate({id:'crate',name:'Crate',unit:'pc',tiers:[{id:'flat',price:10}],roundTo:1,minCharge:50}));
  l.extraServices=[normalizeSalesExtraService({rateId:'crate',qty:2.3})];
  const row=salesLineChargeRows(l).find(r=>r.svc==='crate'),q=salesPositiveInt(l.qty,1),sum=salesLinePricingSummary(l);
  const before=sum.total;l.extraServices[0].qty=6.2;const after=salesLinePricingSummary(l).total;
  return [row.basis,row.minCharge,+((after-before)/q).toFixed(2),salesChargeBasisText(row,l).includes('min 50.00 / unit')];
 })),[3,50,20,true]);
 eq('надбавки не в «+ Add service»; работа, уже начисленная строке сама, — предупреждение',await t.p.evaluate(()=>{
  const o=mwOrder(),l=o.lines[0],cat=salesExtraServiceCatalog().map(r=>r.id);
  salesExtraFormOpen('line:'+l.id);salesExtraFormSet('rateId','roughArris');const dup=salesExtraAutoDup(soExtraForm);
  salesExtraFormSet('rateId','sandblastFull');const other=salesExtraAutoDup(soExtraForm);salesExtraFormClose();
  return [cat.includes('triple'),cat.includes('minArea'),dup,other];
 }),[false,false,true,false]);
 eq('фрит: работа карточки — станция маршрута и строка счёта знает свою работу',await t.p.evaluate(()=>mwKeep(()=>{
  const o=mwOrder(),l=o.lines[0],m=salesMakeupById(o,l.makeupId),p=m.panes[0];
  p.category='vision';p.visionType='frit';p.frit=Object.assign({},p.frit||{},{enabled:true,productId:'FRIT-DIGITAL',surface:2});
  const route=()=>{const s=salesLineGeometryShape(l);return salesPrintRoute(l,o,s,ShapeModule.compute(s)).lites[0].stations.filter(x=>x.items.some(i=>/^Frit/.test(i))).map(x=>x.code).join();};
  const a=route(),glaze=salesLineChargeRows(l).find(r=>r.key.indexOf('GLAZE:frit')===0);
  mdById('fritProduct','FRIT-DIGITAL').workId='sandblastFull';const b=route();
  return [a===salesServiceRateRow('digital_print').station,glaze&&glaze.svc,b];
 })),[true,'digital_print','SAND']);
 /* Часть 3: станция — только из карточки работы; дерево станций. */
 eq('кромка без станции в карточке — «no station» в маршруте, на листе и в предупреждении Save; запасного словаря нет',await t.p.evaluate(()=>mwKeep(()=>{
  const o=mwOrder(),l=o.lines[0];DB.serviceRate.find(r=>r.id==='roughArris').station='';
  const s=salesLineGeometryShape(l),r=salesPrintRoute(l,o,s,ShapeModule.compute(s)),codes=r.lites[0].stations.map(x=>x.code);
  return [codes.includes('ARRIS'),salesRouteUnassigned(l,o),salesRouteUnassignedWarnings(o)[0],salesSheetRouteHTML(r).includes('<b>NO STATION</b> Rough Arris'),typeof SALES_ROUTE_EDGE_HOME];
 })),[false,['Rough Arris'],'Line 1 (Kitchen) · no station: Rough Arris',true,'undefined']);
 eq('станция отверстия — у строки его диаметра: до 1 3/4″ DRILL, 1 13/16–2″ CNC; старая строка 1-1/16–2″ делится один раз с ценами',await t.p.evaluate(()=>mwKeep(()=>{
  const now=[1,1.5,1.75,1.8125,2,2.5].map(salesRouteHoleStation);
  const h=DB.serviceRate.find(r=>r.id==='hole:1-2');h.appliesTo=2;h.name='Hole 1-1/16″–2″';h.tiers[0].price=9;
  DB.serviceRate=DB.serviceRate.filter(r=>r.id!=='hole:1.75-2');normalizeMasterData();
  const a=DB.serviceRate.find(r=>r.id==='hole:1-2'),b=DB.serviceRate.find(r=>r.id==='hole:1.75-2');
  return [now,[a.name,a.appliesTo],[b.name,b.appliesFrom,b.appliesTo,b.station,b.tiers[0].price,b.active]];
 })),[['DRILL','DRILL','DRILL','CNC','CNC','CNC'],['Hole 1-1/16″–1-3/4″',1.75],['Hole 1-13/16″–2″',1.8125,2,'CNC',9,false]]);
 eq('Data → Stations: дерево шагов; у станции её работы, фрит через работу, материалы через склейку и сборку; карточка плёнки показывает станцию',await t.p.evaluate(()=>{
  tab='masterdata';mdSetTab('stations');
  const node=c=>{const el=document.querySelector(`[data-md-st="${c}"]`);return el?el.textContent.replace(/\s+/g,' '):'';};
  const polish=node('POLISH'),cerp=node('CERP'),lam=node('LAM'),igu=node('IGU');
  const par=document.querySelector('[data-md-st="ARRIS"]').closest('.md-st-step').querySelectorAll('[data-md-st]').length;
  mdSetTab('materials');mdMatSwitch('lamination','interlayerProduct');mdCatEditRow(DB.interlayerProduct[0].id);render();
  const via=document.querySelector('[data-md-station-via]').textContent.replace(/\s+/g,' ').trim();mdCatEdit=null;mdCatDraft=null;tab='dashboard';render();
  return [polish.includes('Flat Polish'),cerp.includes('Frit · '),lam.includes('Interlayers'),igu.includes('Spacers')&&igu.includes('Gas'),par>1,via];
 }),[true,true,true,true,true,'StationLAMSet in Works → Lamination']);

 /* Этап 5, часть 1: Data → Setup — сборы заказа и умолчания фрита. */
 eq('Setup: ставки, карта и база сборов — снимок нового заказа; старый заказ держит свой; журнал пишет правку',await t.p.evaluate(()=>{
  const keep=JSON.stringify(DB.orderSetup);
  try{
   const old=newSalesOrderDraft();
   tab='masterdata';mdSetTab('setup');render();
   const set=(k,v)=>{const el=document.querySelector(`[data-setup="${k}"]`);if(el.type==='checkbox')el.checked=v;else el.value=v;el.dispatchEvent(new Event('change'));};
   /* Коды сборов (27.11.2026) вместо галочек базы: ES — только под картой, HST — ни под чем, доставка — под HST. */
   set('energyRate','10');set('hstRate','5');set('cardOn',true);
   orderSetupCodePick('energy','card');orderSetupCodePick('hst','none');orderSetupCodeAdd();const hc=DB.orderSetup.chargeCodes.length-1;orderSetupCodeToggle(hc,'hst',true);orderSetupCodePick('delivery',DB.orderSetup.chargeCodes[hc].id);
   const before=DB.masterDataEvent.length;touch();
   orderSetupCardAdd();orderSetupCardSet(3,'name','Debit fee');orderSetupCardSet(3,'rate','1');
   DB.orderSetup.cardNetworks.unshift(DB.orderSetup.cardNetworks.pop());normalizeOrderSetup();touch();
   const logged=DB.masterDataEvent.slice(before).some(e=>e.tbl==='orderSetup'&&e.field==='cardNetworks');
   const o=newSalesOrderDraft(),c=o.orderCharges;c.delivery.enabled=true;c.delivery.amount=100;
   const x=salesApplyOrderCharges(1000,c),y=salesApplyOrderCharges(1000,old.orderCharges);
   const card=[...document.querySelectorAll('[data-setup-cards] input[type=text]')].some(i=>i.value==='Debit fee');
   return [c.energy.rate,c.hst.rate,c.delivery.on,c.card.enabled,c.card.name,c.card.rate,c.energy.on,c.hst.on,[x.hstBase,x.hst,x.cardBase,x.card,x.grand],[y.energy,y.hst],card,logged];
  }finally{DB.orderSetup=JSON.parse(keep);normalizeOrderSetup();tab='dashboard';render();}
 }),[10,5,['hst'],true,'Debit fee',1,['card'],[],[1100,55,1100,11,1266],[97.5,142.68],true,true]);
 eq('Setup: карта, удалённая из списка, остаётся в старом заказе со своей ставкой; точка и отступ фрита — для нового лайта',await t.p.evaluate(()=>{
  const keep=JSON.stringify(DB.orderSetup);
  try{
   const o=newSalesOrderDraft();o.orderCharges.card=Object.assign(o.orderCharges.card,{network:'amex',name:'American Express fee',rate:3.15,enabled:true});
   DB.orderSetup.cardNetworks=DB.orderSetup.cardNetworks.filter(n=>n.id!=='amex');normalizeOrderSetup();
   const c=normalizeSalesOrderCharges(o.orderCharges).card;
   tab='masterdata';mdSetTab('setup');render();
   const set=(k,v)=>{const el=document.querySelector(`[data-setup="${k}"]`);el.value=v;el.dispatchEvent(new Event('change'));};
   set('fritDotMm','3');set('fritMargin16','0');set('fritCorner','Bottom left');
   const p=salesDefaultPane(0),lam=salesDefaultLaminatedFrit();
   return [c.network,c.name,c.rate,[p.frit.dotMm,p.frit.marginW16,p.frit.marginFrom],[lam.dotMm,lam.marginH16]];
  }finally{DB.orderSetup=JSON.parse(keep);normalizeOrderSetup();tab='dashboard';render();}
 }),['amex','American Express fee',3.15,[3,0,'Bottom left'],[3,0]]);

 /* Этап 5, часть 3: плёнка — слой, толщины и поставка в карточке; плотность стекла — норма веса; Hardware деревом. */
 eq('плёнка: толщины из карточки в заказе; сохранённый заказ держит свою толщину; строки поставки в карточке',await t.p.evaluate(()=>mwKeep(()=>{
  const keep=JSON.stringify(DB.interlayerProduct);
  try{
   tab='masterdata';mdSetTab('materials');mdMatSwitch('lamination','interlayerProduct');mdCatEditRow('INT-EVA-UC');render();
   document.getElementById('md_filmThick').value='0.76, 1.52';
   document.querySelector('[data-md-film-add]').click();
   const tr=document.querySelector('[data-md-film-supply]');tr.querySelector('[data-k=supplier]').value='Kuraray';tr.querySelector('[data-k=widthIn]').value='63';tr.querySelector('[data-k=thicknessMm]').value='0.76';tr.querySelector('[data-k=price]').value='120';
   mdCatSave();const card=mdById('interlayerProduct','INT-EVA-UC');
   const f=normalizeSalesInterlayer({productId:'INT-EVA-UC',layers:1,thicknessMm:0.38});
   salesInterlayerFit(f);
   const old=normalizeSalesInterlayer({productId:'INT-EVA-CL',layers:2,thicknessMm:0.76});mdById('interlayerProduct','INT-EVA-CL').plyMm=0.5;const kept=normalizeSalesInterlayer(old).thicknessMm;
   return [card.thicknessesMm,card.supply.map(x=>[x.supplier,x.widthIn,x.thicknessMm,x.price]),[f.layers,f.thicknessMm],kept,typeof SALES_INTERLAYER_LAYER_MM];
  }finally{DB.interlayerProduct=JSON.parse(keep);mdCatEdit=null;mdCatDraft=null;tab='dashboard';render();}
 })),[[0.76,1.52],[['Kuraray',63,0.76,120]],[2,0.76],0.76,'undefined']);
 eq('плотность стекла — норма «glass»: её правка меняет вес нового расчёта; без нормы веса нет',await t.p.evaluate(()=>{
  const keep=JSON.stringify(DB.materialWeightRates);
  try{
   const g=DB.glassProduct.find(x=>x.thicknessMm===6),a=glassWeightKg(g,10).kg;
   DB.materialWeightRates.find(r=>r.key==='glass').rate=2600;const b=glassWeightKg(g,10).kg;
   DB.materialWeightRates=DB.materialWeightRates.filter(r=>r.key!=='glass');const c=glassWeightKg(g,10);
   return [+(b/a).toFixed(3),c,typeof GLASS_DENSITY_KG_M3];
  }finally{DB.materialWeightRates=JSON.parse(keep);}
 }),[1.04,null,'undefined']);
 eq('Hardware: дерева над таблицей нет (владелец 12.12.2026) — модели в таблице, фильтр вида, модель открывается Edit строки',await t.p.evaluate(()=>{
  tab='masterdata';mdSetTab('hardware');render();const tree=!!document.querySelector('[data-md-hw-tree]');
  const k=DB.hardwareKind[0],n=DB.hardwareModel.filter(m=>m.kind===k.code).length;mdHwFilterSet(k.code);
  const rows=document.querySelectorAll('tr[data-md-row^="hardwareModel:"]').length,edit=document.querySelector('tr[data-md-row^="hardwareModel:"] button');
  if(edit)edit.click();const open=mdHwModelEdit!==null;mdHwModelEdit=null;mdHwFilterSet('');tab='dashboard';render();
  return [tree,rows===n,open];
 }),[false,true,true]);
 await t.c.close();
};
